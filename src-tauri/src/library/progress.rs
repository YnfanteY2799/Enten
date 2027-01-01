//! How far along an episode, chapter or volume is, and what that means for its series (`docs/reference/library.md` §4).

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use super::again;
use super::items::counted_kind;
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

/// `Progress` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub unit_id: i64,
    pub position_s: Option<f64>,
    pub page: Option<i64>,
    pub pages: Option<i64>,
    pub fraction: f64,
    pub completed: bool,
    pub completed_at: Option<i64>,
    pub updated_at: i64,
}

impl Progress {
    pub(super) fn of(unit_id: i64, row: &SqliteRow) -> Result<Self, sqlx::Error> {
        Ok(Self {
            unit_id,
            position_s: row.try_get("position_s")?,
            page: row.try_get("page")?,
            pages: row.try_get("pages")?,
            fraction: row.try_get("fraction")?,
            completed: row.try_get("completed")?,
            completed_at: row.try_get("completed_at")?,
            updated_at: row.try_get("updated_at")?,
        })
    }
}

/// `progress_set`.
#[derive(Debug, Clone, Copy, Default)]
pub struct Step {
    pub position_s: Option<f64>,
    pub page: Option<i64>,
    /// How many pages there are. `None` keeps what was known.
    pub pages: Option<i64>,
    pub fraction: f64,
    /// `None` keeps what it was. `Some(false)` with a fraction of 0 marks it unwatched.
    pub completed: Option<bool>,
    /// The first of a sitting: the history says when each one started.
    pub begins: bool,
    /// What it was seen with, for the history.
    pub player: Option<&'static str>,
}

/// One of `progress_set_many`.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnitStep {
    pub unit_id: i64,
    pub fraction: f64,
    /// Like [`Step::completed`].
    pub completed: Option<bool>,
}

/// Every unit in a file: a file with two episodes counts for both. The first one comes first.
pub async fn units_in(db: &Db, file_id: i64) -> Result<Vec<i64>, IpcError> {
    let units = sqlx::query_scalar(
        "SELECT u.id FROM files f JOIN units first ON first.id = f.unit_id \
         JOIN units u ON u.series_id = first.series_id AND u.kind = first.kind \
           AND u.number BETWEEN first.number AND COALESCE(f.unit_to, first.number) \
         WHERE f.id = ?1 AND (u.id = first.id OR u.number = CAST(u.number AS INTEGER)) ORDER BY u.number",
    )
    .bind(file_id)
    .fetch_all(&db.reader)
    .await?;
    Ok(units)
}

/// What a player tells while it plays. It comes every few seconds, so it says nothing to the page; the player does, when
/// it matters.
pub async fn keep_progress(db: &Db, unit_id: i64, step: Step) -> Result<Progress, IpcError> {
    let (series_id, _) = series_of(db, unit_id).await?;
    set(db, series_id, unit_id, step).await
}

/// The series of a unit and its mode, or `not_found`.
pub(super) async fn series_of(db: &Db, unit_id: i64) -> Result<(i64, Mode), IpcError> {
    let row: Option<(i64, String)> = sqlx::query_as(
        "SELECT s.id, s.mode FROM units u JOIN series s ON s.id = u.series_id WHERE u.id = ?1",
    )
    .bind(unit_id)
    .fetch_optional(&db.reader)
    .await?;
    row.map(|(id, mode)| (id, Mode::from_label(&mode)))
        .ok_or_else(|| IpcError::new("not_found", "that episode or chapter is not known"))
}

pub(super) async fn set(
    db: &Db,
    series_id: i64,
    unit_id: i64,
    step: Step,
) -> Result<Progress, IpcError> {
    check(&step)?;
    let progress = db
        .write(Priority::User, move |conn| {
            Box::pin(async move { write(conn, series_id, unit_id, step, now_ms()).await })
        })
        .await?;
    Ok(progress)
}

fn check(step: &Step) -> Result<(), IpcError> {
    let whole =
        |number: Option<f64>| number.is_none_or(|number| number.is_finite() && number >= 0.0);
    if !(0.0..=1.0).contains(&step.fraction)
        || !whole(step.position_s)
        || step.page.is_some_and(|page| page < 0)
    {
        return Err(IpcError::new(
            "invalid_args",
            "a fraction goes from 0 to 1, and a position is not negative",
        ));
    }
    Ok(())
}

/// `progress_set_many`: several units of one series, all of them or none. History has them in the order given.
pub(super) async fn set_many(db: &Db, steps: &[UnitStep]) -> Result<(i64, Mode), IpcError> {
    let Some(first) = steps.first() else {
        return Err(IpcError::new("invalid_args", "no episode or chapter given"));
    };
    let (series_id, mode) = series_of(db, first.unit_id).await?;
    let known: HashSet<i64> = sqlx::query_scalar("SELECT id FROM units WHERE series_id = ?1")
        .bind(series_id)
        .fetch_all(&db.reader)
        .await?
        .into_iter()
        .collect();
    let mut todo = Vec::with_capacity(steps.len());
    for one in steps {
        if !known.contains(&one.unit_id) {
            return Err(IpcError::new(
                "not_found",
                "that episode or chapter is not one of this series",
            ));
        }
        let step = Step {
            fraction: one.fraction,
            completed: one.completed,
            ..Step::default()
        };
        check(&step)?;
        todo.push((one.unit_id, step));
    }
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            // A time of its own for each: some of what reads the history sorts by nothing else.
            for ((unit_id, step), now) in todo.into_iter().zip(now_ms()..) {
                write(conn, series_id, unit_id, step, now).await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok((series_id, mode))
}

async fn write(
    conn: &mut SqliteConnection,
    series_id: i64,
    unit_id: i64,
    step: Step,
    now: i64,
) -> Result<Progress, sqlx::Error> {
    let before: Option<(f64, bool)> =
        sqlx::query_as("SELECT fraction, completed FROM progress WHERE unit_id = ?1")
            .bind(unit_id)
            .fetch_optional(&mut *conn)
            .await?;
    let was_done = before.is_some_and(|(_, done)| done);
    let was_begun = before.is_some_and(|(fraction, done)| done || fraction > 0.0);
    let done = step.completed.unwrap_or(was_done);

    if !done && step.fraction == 0.0 && step.completed == Some(false) {
        // Never seen: no row, so it does not count as something you did today either.
        sqlx::query("DELETE FROM progress WHERE unit_id = ?1")
            .bind(unit_id)
            .execute(&mut *conn)
            .await?;
        if was_done {
            sqlx::query(
                // Not the ones of before it was begun again.
                "UPDATE history SET deleted_at = ?2 WHERE unit_id = ?1 AND event = 'completed' AND deleted_at IS NULL \
                   AND at >= COALESCE((SELECT started_at FROM rewatches WHERE series_id = ?3 ORDER BY started_at DESC, id DESC LIMIT 1), 0)",
            )
            .bind(unit_id)
            .bind(now)
            .bind(series_id)
            .execute(&mut *conn)
            .await?;
            reopen(conn, series_id, now).await?;
        }
        return Ok(Progress {
            unit_id,
            position_s: None,
            page: None,
            pages: None,
            fraction: 0.0,
            completed: false,
            completed_at: None,
            updated_at: now,
        });
    }

    let row = sqlx::query(
        "INSERT INTO progress (unit_id, position_s, page, fraction, completed, completed_at, updated_at, pages) \
         VALUES (?1, ?2, ?3, ?4, ?5, CASE WHEN ?5 THEN ?6 END, ?6, ?7) \
         ON CONFLICT (unit_id) DO UPDATE SET position_s = excluded.position_s, page = excluded.page, fraction = excluded.fraction, \
           completed = excluded.completed, completed_at = CASE WHEN excluded.completed THEN COALESCE(completed_at, ?6) END, \
           updated_at = ?6, pages = COALESCE(excluded.pages, pages) \
         RETURNING position_s, page, pages, fraction, completed, completed_at, updated_at",
    )
    .bind(unit_id)
    .bind(step.position_s)
    .bind(step.page)
    .bind(step.fraction)
    .bind(done)
    .bind(now)
    .bind(step.pages)
    .fetch_one(&mut *conn)
    .await?;
    let progress = Progress::of(unit_id, &row)?;
    let again = !(done && !was_done)
        && step.completed == Some(true)
        && step.player.is_some()
        && was_begun_again(conn, unit_id).await?;
    if (done && !was_done) || again {
        note(conn, series_id, unit_id, "completed", step.player, now).await?;
    } else if step.begins || (!was_begun && step.fraction > 0.0) {
        note(conn, series_id, unit_id, "started", step.player, now).await?;
    }
    if done || step.fraction > 0.0 {
        begin(conn, series_id, now).await?;
    }
    if done && !was_done {
        finish(conn, series_id, now).await?;
    }
    Ok(progress)
}

/// It was done before, and played since: a player that says it is done says so for the second time.
async fn was_begun_again(conn: &mut SqliteConnection, unit_id: i64) -> Result<bool, sqlx::Error> {
    let last: Option<String> = sqlx::query_scalar(
        "SELECT event FROM history WHERE unit_id = ?1 AND event IN ('started','completed') AND deleted_at IS NULL \
         ORDER BY at DESC, id DESC LIMIT 1",
    )
    .bind(unit_id)
    .fetch_optional(&mut *conn)
    .await?;
    Ok(last.is_some_and(|event| event == "started"))
}

async fn note(
    conn: &mut SqliteConnection,
    series_id: i64,
    unit_id: i64,
    event: &str,
    player: Option<&str>,
    now: i64,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO history (unit_id, series_id, event, at, player) VALUES (?1, ?2, ?3, ?4, ?5)",
    )
    .bind(unit_id)
    .bind(series_id)
    .bind(event)
    .bind(now)
    .bind(player)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// *Mark watched / read up to here*: this unit and every earlier one of its kind. History hears nothing of it: they were
/// not watched today. Returns how many changed.
pub(super) async fn mark_upto(db: &Db, series_id: i64, unit_id: i64) -> Result<u64, IpcError> {
    let changed = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let now = now_ms();
                // Earlier ones that have no row yet, a manga whose length nobody knows for example.
                sqlx::query(
                    "WITH RECURSIVE last(kind, number) AS (SELECT kind, number FROM units WHERE id = ?1), \
                       n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i + 1 < (SELECT min(number, 5000) FROM last)) \
                     INSERT INTO units (series_id, kind, number) SELECT ?2, last.kind, n.i FROM n, last WHERE n.i < last.number \
                     ON CONFLICT (series_id, kind, number) DO NOTHING",
                )
                .bind(unit_id)
                .bind(series_id)
                .execute(&mut *conn)
                .await?;
                let changed = sqlx::query(
                    "INSERT INTO progress (unit_id, fraction, completed, completed_at, updated_at) \
                     SELECT u.id, 1, 1, ?3, ?3 FROM units u JOIN units last ON last.id = ?1 \
                     WHERE u.series_id = ?2 AND u.kind = last.kind AND u.number <= last.number \
                     ON CONFLICT (unit_id) DO UPDATE SET fraction = 1, completed = 1, completed_at = excluded.completed_at, \
                       position_s = NULL, page = NULL, updated_at = excluded.updated_at WHERE completed = 0",
                )
                .bind(unit_id)
                .bind(series_id)
                .bind(now)
                .execute(&mut *conn)
                .await?
                .rows_affected();
                begin(conn, series_id, now).await?;
                finish(conn, series_id, now).await?;
                Ok(changed)
            })
        })
        .await?;
    Ok(changed)
}

/// The most that can be marked in a series whose length nobody knows.
const MOST_UNITS: u32 = 5000;

/// `units_set_done`: the first `done` of what the series is counted in are watched or read, and the later ones are not.
/// Like the other bulk mark, history hears nothing of it. What is half seen stays half seen. Returns how many changed.
pub(super) async fn set_done(db: &Db, series_id: i64, done: u32) -> Result<u64, IpcError> {
    let mode = super::edit::mode_of(db, series_id).await?;
    let units: Vec<(String, bool)> = sqlx::query_as(
        "SELECT u.kind, COALESCE(p.completed OR p.fraction > 0, 0) OR EXISTS (SELECT 1 FROM files f \
             WHERE f.unit_id = u.id AND f.missing_at IS NULL AND f.superseded_by IS NULL) \
         FROM units u LEFT JOIN progress p ON p.unit_id = u.id WHERE u.series_id = ?1",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    let kind = counted_kind(
        mode,
        units.iter().map(|(kind, used)| (kind.as_str(), *used)),
    );
    let known = units.iter().filter(|(one, _)| one == kind).count();
    let total: Option<u32> = sqlx::query_scalar(if kind == "volume" {
        "SELECT total_volumes FROM series WHERE id = ?1"
    } else {
        "SELECT total_units FROM series WHERE id = ?1"
    })
    .bind(series_id)
    .fetch_one(&db.reader)
    .await?;
    let most = total
        .filter(|&total| total > 0)
        .unwrap_or(MOST_UNITS)
        .max(u32::try_from(known).unwrap_or(u32::MAX));
    if done > most {
        return Err(IpcError::new(
            "invalid_args",
            format!("this series has {most} at most"),
        ));
    }
    let changed = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let now = now_ms();
                // The ones that have no row yet, never past the end of the series.
                sqlx::query(
                    "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?3) \
                     INSERT INTO units (series_id, kind, number) SELECT ?1, ?2, i FROM n WHERE i <= ?3 \
                     ON CONFLICT (series_id, kind, number) DO NOTHING",
                )
                .bind(series_id)
                .bind(kind)
                .bind(total.filter(|&total| total > 0).map_or(done, |total| done.min(total)))
                .execute(&mut *conn)
                .await?;
                let seen = sqlx::query(
                    "INSERT INTO progress (unit_id, fraction, completed, completed_at, updated_at) \
                     SELECT id, 1, 1, ?4, ?4 FROM (SELECT id FROM units WHERE series_id = ?1 AND kind = ?2 ORDER BY number LIMIT ?3) \
                     WHERE true \
                     ON CONFLICT (unit_id) DO UPDATE SET fraction = 1, completed = 1, completed_at = excluded.completed_at, \
                       position_s = NULL, page = NULL, updated_at = excluded.updated_at WHERE completed = 0",
                )
                .bind(series_id)
                .bind(kind)
                .bind(done)
                .bind(now)
                .execute(&mut *conn)
                .await?
                .rows_affected();
                let unseen = sqlx::query(
                    "DELETE FROM progress WHERE completed = 1 AND unit_id IN ( \
                       SELECT id FROM units WHERE series_id = ?1 AND kind = ?2 ORDER BY number LIMIT -1 OFFSET ?3)",
                )
                .bind(series_id)
                .bind(kind)
                .bind(done)
                .execute(&mut *conn)
                .await?
                .rows_affected();
                if unseen > 0 {
                    reopen(conn, series_id, now).await?;
                }
                if seen > 0 {
                    begin(conn, series_id, now).await?;
                }
                if done > 0 && seen + unseen > 0 {
                    finish(conn, series_id, now).await?;
                }
                Ok(seen + unseen)
            })
        })
        .await?;
    Ok(changed)
}

/// A series someone started is being watched: it joins the library, and leaves the plan.
async fn begin(conn: &mut SqliteConnection, series_id: i64, now: i64) -> Result<(), sqlx::Error> {
    super::filing::join_library(conn, series_id).await?;
    sqlx::query(
        "UPDATE library_items SET list_status = CASE list_status WHEN 'planning' THEN 'current' ELSE list_status END, \
           started_at = COALESCE(started_at, ?2) WHERE series_id = ?1",
    )
    .bind(series_id)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// The last one of a series that has ended: the series is finished. What is passed over does not keep it open.
pub(super) async fn finish(
    conn: &mut SqliteConnection,
    series_id: i64,
    now: i64,
) -> Result<(), sqlx::Error> {
    let again: Option<bool> = sqlx::query_scalar(
        "SELECT list_status = 'repeating' OR EXISTS (SELECT 1 FROM rewatches WHERE series_id = ?1 AND finished_at IS NULL) \
         FROM library_items WHERE series_id = ?1",
    )
    .bind(series_id)
    .fetch_optional(&mut *conn)
    .await?;
    let finished = sqlx::query(
        "UPDATE library_items SET list_status = 'completed', completed_at = COALESCE(completed_at, ?2) \
         WHERE series_id = ?1 AND list_status IN ('current', 'repeating') AND EXISTS ( \
           SELECT 1 FROM series s WHERE s.id = ?1 AND s.status = 'FINISHED' AND ( \
             (s.total_units > 0 AND s.total_units <= (SELECT COUNT(*) FROM units u LEFT JOIN progress p ON p.unit_id = u.id \
                WHERE u.series_id = ?1 AND (p.completed = 1 OR u.id IN (SELECT unit_id FROM skipped)) AND u.number = CAST(u.number AS INTEGER) AND u.kind IN ('episode', 'chapter'))) \
             OR (s.total_volumes > 0 AND s.total_volumes <= (SELECT COUNT(*) FROM units u JOIN progress p ON p.unit_id = u.id \
                WHERE u.series_id = ?1 AND p.completed = 1 AND u.kind = 'volume'))))",
    )
    .bind(series_id)
    .bind(now)
    .execute(&mut *conn)
    .await?
    .rows_affected();
    if finished > 0 && again == Some(true) {
        again::count(conn, series_id, now).await?;
    }
    Ok(())
}

/// One was marked unwatched: a finished series is not any more, and neither is the last time it was seen again.
async fn reopen(conn: &mut SqliteConnection, series_id: i64, now: i64) -> Result<(), sqlx::Error> {
    let finished: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM library_items WHERE series_id = ?1 AND list_status = 'completed' AND deleted_at IS NULL)",
    )
    .bind(series_id)
    .fetch_one(&mut *conn)
    .await?;
    if !finished {
        return Ok(());
    }
    if again::resume(conn, series_id, 0).await? {
        sqlx::query("UPDATE library_items SET list_status = 'repeating', updated_at = ?2 WHERE series_id = ?1")
            .bind(series_id)
            .bind(now)
            .execute(&mut *conn)
            .await?;
        return Ok(());
    }
    sqlx::query(
        "UPDATE library_items SET list_status = 'current', completed_at = NULL, updated_at = ?2 \
         WHERE series_id = ?1 AND list_status = 'completed' AND deleted_at IS NULL",
    )
    .bind(series_id)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::items::one;
    use super::*;
    use crate::db;

    async fn rig() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, total_units, status, created_at, updated_at) VALUES \
             (1, 'anime', 'Ended', 3, 'FINISHED', 0, 0), (2, 'manga', 'Unknown length', NULL, 'RELEASING', 0, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2), (3, 1, 'episode', 3), \
             (4, 2, 'chapter', 4.5), (5, 2, 'volume', 1)",
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (1, 'planning', 0, 0)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        (dir, db)
    }

    async fn events(db: &Db) -> Vec<(i64, String)> {
        sqlx::query_as("SELECT unit_id, event FROM history WHERE deleted_at IS NULL ORDER BY id")
            .fetch_all(&db.reader)
            .await
            .unwrap()
    }

    fn step(fraction: f64, completed: Option<bool>) -> Step {
        Step {
            fraction,
            completed,
            ..Step::default()
        }
    }

    #[tokio::test]
    async fn starting_leaves_the_plan_and_finishing_the_last_one_finishes_the_series() {
        let (_dir, db) = rig().await;
        set(&db, 1, 1, step(0.2, None)).await.unwrap();
        set(&db, 1, 1, step(0.6, None)).await.unwrap();
        assert_eq!(one(&db, 1).await.unwrap().unwrap().status, "current");
        let done = set(&db, 1, 1, step(1.0, Some(true))).await.unwrap();
        assert!(done.completed && done.completed_at.is_some());
        // Watching it again does not take the mark away, nor write another event.
        assert!(set(&db, 1, 1, step(0.1, None)).await.unwrap().completed);
        let wrote = [(1, "started".to_string()), (1, "completed".to_string())];
        assert_eq!(events(&db).await, wrote);

        assert_eq!(mark_upto(&db, 1, 3).await.unwrap(), 2);
        assert_eq!(events(&db).await, wrote, "a bulk mark is not history");
        assert_eq!(one(&db, 1).await.unwrap().unwrap().status, "completed");

        let undone = set(&db, 1, 1, step(0.0, Some(false))).await.unwrap();
        assert!(!undone.completed);
        let item = one(&db, 1).await.unwrap().unwrap();
        assert_eq!((item.status.as_str(), item.done), ("current", 2));
        assert_eq!(events(&db).await, wrote[..1]);
    }

    #[tokio::test]
    async fn marking_up_to_a_chapter_makes_the_ones_before_it() {
        let (_dir, db) = rig().await;
        assert_eq!(mark_upto(&db, 2, 4).await.unwrap(), 5);
        let numbers: Vec<f64> = sqlx::query_scalar(
            "SELECT u.number FROM units u JOIN progress p ON p.unit_id = u.id WHERE u.series_id = 2 ORDER BY u.number",
        )
        .fetch_all(&db.reader)
        .await
        .unwrap();
        assert_eq!(numbers, [1.0, 2.0, 3.0, 4.0, 4.5]);
        let item = one(&db, 2).await.unwrap().unwrap();
        assert_eq!((item.status.as_str(), item.done), ("current", 5));
        assert_eq!(mark_upto(&db, 2, 4).await.unwrap(), 0);
    }

    #[tokio::test]
    async fn how_far_along_goes_both_ways() {
        let (_dir, db) = rig().await;
        set(&db, 1, 3, step(0.4, None)).await.unwrap();
        let wrote = events(&db).await;
        assert_eq!(set_done(&db, 1, 2).await.unwrap(), 2);
        let state = async |id| {
            let item = one(&db, id).await.unwrap().unwrap();
            (item.status, item.done)
        };
        assert_eq!(state(1).await, ("current".into(), 2));
        assert_eq!(set_done(&db, 1, 1).await.unwrap(), 1);
        let half: f64 = sqlx::query_scalar("SELECT fraction FROM progress WHERE unit_id = 3")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(half, 0.4, "what is half seen stays");

        assert_eq!(set_done(&db, 1, 3).await.unwrap(), 2);
        assert_eq!(state(1).await, ("completed".into(), 3));
        assert_eq!(set_done(&db, 1, 3).await.unwrap(), 0);
        assert_eq!(set_done(&db, 1, 0).await.unwrap(), 3);
        assert_eq!(state(1).await, ("current".into(), 0));
        assert_eq!(events(&db).await, wrote, "a bulk mark is not history");

        assert_eq!(set_done(&db, 1, 4).await.unwrap_err().code, "invalid_args");
        assert_eq!(set_done(&db, 9, 1).await.unwrap_err().code, "not_found");
    }

    #[tokio::test]
    async fn chapters_nobody_listed_are_made_and_counted_in_order() {
        let (_dir, db) = rig().await;
        assert_eq!(set_done(&db, 2, 5).await.unwrap(), 5);
        let read = async || -> Vec<f64> {
            sqlx::query_scalar(
                "SELECT u.number FROM units u JOIN progress p ON p.unit_id = u.id WHERE u.series_id = 2 ORDER BY u.number",
            )
            .fetch_all(&db.reader)
            .await
            .unwrap()
        };
        // Five are read, and 4.5 is one of them.
        assert_eq!(read().await, [1.0, 2.0, 3.0, 4.0, 4.5]);
        assert_eq!(one(&db, 2).await.unwrap().unwrap().done, 5);
        assert_eq!(set_done(&db, 2, 2).await.unwrap(), 3);
        assert_eq!(read().await, [1.0, 2.0]);
        assert_eq!(
            set_done(&db, 2, 5001).await.unwrap_err().code,
            "invalid_args"
        );
    }

    #[tokio::test]
    async fn wrong_numbers_are_refused() {
        let (_dir, db) = rig().await;
        for bad in [step(1.5, None), step(f64::NAN, None)] {
            let error = set(&db, 1, 1, bad).await.unwrap_err();
            assert_eq!(error.code, "invalid_args");
        }
        assert_eq!(series_of(&db, 99).await.unwrap_err().code, "not_found");
    }
}
