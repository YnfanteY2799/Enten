//! Where a special or an OVA goes (D-93): "after E12". It comes next once that one is done, and never blocks what comes after it.

use std::collections::HashMap;

use serde::Serialize;
use sqlx::{Row, SqliteConnection};

use super::items::NextUnit;
use crate::db::{Db, Priority};
use crate::error::IpcError;

/// The series something that comes next is of, when that is another one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Guest {
    pub series_id: i64,
    pub title: String,
}

/// Something in its place that is here and not done.
#[derive(Debug, Clone)]
pub(crate) struct Waiting {
    /// The place.
    pub id: i64,
    pub after: f64,
    pub next: NextUnit,
}

impl Waiting {
    /// `done` is the last number that is done in the series it goes in.
    pub fn has_its_turn(&self, done: f64) -> bool {
        self.after.floor() <= done && done <= self.after
    }
}

/// What waits in its place, by the series it goes in, the first place first.
pub(crate) async fn waiting(
    conn: &mut SqliteConnection,
    only: Option<i64>,
    hide18: bool,
) -> Result<HashMap<i64, Vec<Waiting>>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT pl.id AS place, pl.series_id AS host, pl.after, pl.guest_id, \
           COALESCE(NULLIF(g.title_user, ''), NULLIF(g.title_english, ''), g.title_romaji) AS series_title, \
           u.id, u.kind, u.number, u.title, u.duration_s, COALESCE(p.fraction, 0.0) AS fraction, p.position_s, MIN(f.id) AS file_id \
         FROM placements pl JOIN units u ON (u.id = pl.unit_id AND u.series_id = pl.series_id) OR u.series_id = pl.guest_id \
         JOIN series g ON g.id = u.series_id JOIN files f ON f.unit_id = u.id AND f.missing_at IS NULL AND f.superseded_by IS NULL \
         LEFT JOIN progress p ON p.unit_id = u.id \
         WHERE (?1 IS NULL OR pl.series_id = ?1) AND COALESCE(p.completed, 0) = 0 \
           AND (pl.guest_id IS NULL OR ( \
             EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = g.id AND li.deleted_at IS NULL AND li.list_status <> 'dropped') \
             AND NOT (?2 AND COALESCE(json_extract(g.metadata_json, '$.adult'), 0)) AND g.id NOT IN (SELECT series_id FROM veiled))) \
         GROUP BY pl.id, u.id ORDER BY pl.series_id, pl.after, pl.id, u.kind = 'special', u.kind, u.number",
    )
    .bind(only)
    .bind(hide18)
    .fetch_all(&mut *conn)
    .await?;
    let mut out: HashMap<i64, Vec<Waiting>> = HashMap::new();
    let mut last = None;
    for row in &rows {
        // Only the first one of each place.
        let place: i64 = row.try_get("place")?;
        if last.replace(place) == Some(place) {
            continue;
        }
        let guest: Option<i64> = row.try_get("guest_id")?;
        let of = guest
            .map(|series_id| {
                row.try_get("series_title")
                    .map(|title| Guest { series_id, title })
            })
            .transpose()?;
        out.entry(row.try_get("host")?).or_default().push(Waiting {
            id: place,
            after: row.try_get("after")?,
            next: NextUnit {
                unit_id: row.try_get("id")?,
                kind: row.try_get("kind")?,
                number: row.try_get("number")?,
                title: row.try_get("title")?,
                file_id: row.try_get("file_id")?,
                fraction: row.try_get("fraction")?,
                position_s: row.try_get("position_s")?,
                duration_s: row.try_get("duration_s")?,
                of,
            },
        });
    }
    Ok(out)
}

/// The one whose turn it is, when `done` is the last whole number that is done. Once something after the place is done, its turn is over.
pub(super) fn turn(waiting: Vec<Waiting>, done: f64) -> Option<NextUnit> {
    waiting
        .into_iter()
        .find(|one| one.has_its_turn(done))
        .map(|one| one.next)
}

/// `Placed` in `ipc.md`: something in its place in this series.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Placed {
    pub id: i64,
    pub after: f64,
    /// A special of this series, by its unit.
    pub unit_id: Option<i64>,
    /// Another series.
    pub series: Option<Guest>,
    /// All of it is done.
    pub done: bool,
    /// What of it waits here to be watched. `None`: it is done, or not on this computer.
    pub next: Option<NextUnit>,
}

/// `PlacedIn` in `ipc.md`: the place this series has in another.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PlacedIn {
    pub after: f64,
    pub series: Guest,
}

pub(super) async fn of_series(
    db: &Db,
    series_id: i64,
    hide18: bool,
) -> Result<(Vec<Placed>, Option<PlacedIn>), IpcError> {
    let rows = sqlx::query_as::<_, (i64, f64, Option<i64>, Option<i64>, Option<String>, bool)>(
        "SELECT pl.id, pl.after, pl.unit_id, g.id, COALESCE(NULLIF(g.title_user, ''), NULLIF(g.title_english, ''), g.title_romaji), \
           CASE WHEN pl.unit_id IS NOT NULL THEN EXISTS (SELECT 1 FROM progress p WHERE p.unit_id = pl.unit_id AND p.completed = 1) \
             ELSE EXISTS (SELECT 1 FROM units u JOIN progress p ON p.unit_id = u.id WHERE u.series_id = g.id AND p.completed = 1) \
               AND NOT EXISTS (SELECT 1 FROM units u LEFT JOIN progress p ON p.unit_id = u.id \
                               WHERE u.series_id = g.id AND u.kind <> 'special' AND COALESCE(p.completed, 0) = 0) END \
         FROM placements pl LEFT JOIN series g ON g.id = pl.guest_id LEFT JOIN units mine ON mine.id = pl.unit_id \
         WHERE pl.series_id = ?1 AND (mine.series_id = ?1 OR g.id NOT IN (SELECT series_id FROM veiled)) ORDER BY pl.after, pl.id",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    let mut waits: HashMap<i64, NextUnit> =
        waiting(&mut *db.reader.acquire().await?, Some(series_id), hide18)
            .await?
            .remove(&series_id)
            .unwrap_or_default()
            .into_iter()
            .map(|one| (one.id, one.next))
            .collect();
    let placed = rows
        .into_iter()
        .map(|(id, after, unit_id, guest, title, done)| Placed {
            id,
            after,
            unit_id,
            series: guest
                .zip(title)
                .map(|(series_id, title)| Guest { series_id, title }),
            done,
            next: waits.remove(&id),
        })
        .collect();
    let host: Option<(f64, i64, String)> = sqlx::query_as(
        "SELECT pl.after, s.id, COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) \
         FROM placements pl JOIN series s ON s.id = pl.series_id \
         WHERE pl.guest_id = ?1 AND s.id NOT IN (SELECT series_id FROM veiled)",
    )
    .bind(series_id)
    .fetch_optional(&db.reader)
    .await?;
    let host = host.map(|(after, series_id, title)| PlacedIn {
        after,
        series: Guest { series_id, title },
    });
    Ok((placed, host))
}

/// What gets a place.
#[derive(Debug, Clone, Copy)]
pub enum Piece {
    /// A special of the series itself.
    Unit(i64),
    /// Another series.
    Series(i64),
}

/// `placement_set`. `after`: `None` takes it out of its place. A thing has one place.
pub(super) async fn put(
    db: &Db,
    host: i64,
    piece: Piece,
    after: Option<f64>,
) -> Result<(), IpcError> {
    let wrong = |message: &str| Err(IpcError::new("invalid_args", message));
    if after.is_some_and(|after| !after.is_finite() || !(0.0..=99_999.0).contains(&after)) {
        return wrong("a place is after 0 to 99999");
    }
    let (unit, guest) = match piece {
        Piece::Unit(id) => (Some(id), None),
        Piece::Series(id) => (None, Some(id)),
    };
    if guest == Some(host) {
        return wrong("a series does not go in itself");
    }
    let fits: bool = sqlx::query_scalar(
        "SELECT CASE WHEN ?2 IS NOT NULL THEN EXISTS (SELECT 1 FROM units WHERE id = ?2 AND series_id = ?1 AND kind = 'special') \
           ELSE EXISTS (SELECT 1 FROM series a JOIN series b ON b.mode = a.mode WHERE a.id = ?1 AND b.id = ?3) END",
    )
    .bind(host)
    .bind(unit)
    .bind(guest)
    .fetch_one(&db.reader)
    .await?;
    if !fits {
        return Err(IpcError::new(
            "not_found",
            "that special or series is not known",
        ));
    }
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM placements WHERE unit_id = ?1 OR guest_id = ?2")
                .bind(unit)
                .bind(guest)
                .execute(&mut *conn)
                .await?;
            if let Some(after) = after {
                sqlx::query("INSERT INTO placements (series_id, after, unit_id, guest_id) VALUES (?1, ?2, ?3, ?4)")
                    .bind(host)
                    .bind(after)
                    .bind(unit)
                    .bind(guest)
                    .execute(&mut *conn)
                    .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::items::one;
    use super::super::progress::{Step, set as see};
    use super::*;
    use crate::db;

    async fn rig() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, total_units, status, created_at, updated_at) VALUES \
             (1, 'anime', 'Host', 3, 'FINISHED', 0, 0), (2, 'anime', 'OVA', 1, 'FINISHED', 0, 0), (3, 'manga', 'Book', 1, 'FINISHED', 0, 0)",
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (1, 'current', 0, 0), (2, 'planning', 0, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2), (3, 1, 'episode', 3), \
             (4, 1, 'special', 1), (5, 2, 'episode', 1)",
            "INSERT INTO files (path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES \
             ('1', 1, 0, 1, 1, 0), ('2', 1, 0, 1, 2, 0), ('3', 1, 0, 1, 3, 0), ('s', 1, 0, 1, 4, 0), ('o', 1, 0, 2, 5, 0)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        (dir, db)
    }

    async fn seen(db: &Db, series: i64, unit: i64) {
        let step = Step {
            fraction: 1.0,
            completed: Some(true),
            ..Default::default()
        };
        see(db, series, unit, step).await.unwrap();
    }

    async fn next(db: &Db) -> Option<(i64, Option<String>)> {
        let next = one(db, 1).await.unwrap().unwrap().next?;
        Some((next.unit_id, next.of.map(|of| of.title)))
    }

    #[tokio::test]
    async fn they_come_next_in_their_place() {
        let (_dir, db) = rig().await;
        put(&db, 1, Piece::Unit(4), Some(1.0)).await.unwrap();
        put(&db, 1, Piece::Series(2), Some(3.0)).await.unwrap();
        assert_eq!(next(&db).await, Some((1, None)));
        seen(&db, 1, 1).await;
        assert_eq!(next(&db).await, Some((4, None)));
        seen(&db, 1, 4).await;
        assert_eq!(next(&db).await, Some((2, None)));
        seen(&db, 1, 2).await;
        seen(&db, 1, 3).await;
        // Finished, and there is something after it.
        assert_eq!(next(&db).await, Some((5, Some("OVA".into()))));
        let (placed, _) = of_series(&db, 1, true).await.unwrap();
        let done: Vec<bool> = placed.iter().map(|one| one.done).collect();
        assert_eq!(done, [true, false]);
        seen(&db, 2, 5).await;
        assert_eq!(next(&db).await, None);
        let host = of_series(&db, 2, true).await.unwrap().1.unwrap();
        assert_eq!((host.after, host.series.series_id), (3.0, 1));
    }

    #[tokio::test]
    async fn passed_over_or_not_here_it_is_not_asked_for() {
        let (_dir, db) = rig().await;
        put(&db, 1, Piece::Unit(4), Some(1.0)).await.unwrap();
        seen(&db, 1, 1).await;
        seen(&db, 1, 2).await;
        assert_eq!(next(&db).await, Some((3, None)));
        // One place each.
        put(&db, 1, Piece::Unit(4), Some(2.0)).await.unwrap();
        assert_eq!(next(&db).await, Some((4, None)));
        db.execute(
            Priority::User,
            sqlx::query("UPDATE files SET missing_at = 1 WHERE unit_id = 4"),
        )
        .await
        .unwrap();
        assert_eq!(next(&db).await, Some((3, None)));
        put(&db, 1, Piece::Unit(4), None).await.unwrap();
        assert!(of_series(&db, 1, true).await.unwrap().0.is_empty());
        for (piece, code) in [
            (Piece::Unit(2), "not_found"),
            (Piece::Series(3), "not_found"),
            (Piece::Series(1), "invalid_args"),
        ] {
            assert_eq!(put(&db, 1, piece, Some(1.0)).await.unwrap_err().code, code);
        }
    }
}
