//! The play queue (D-93): what to watch tonight, across series. Apart from *Plan to Watch*, which is a list of series.

use serde::Serialize;
use sqlx::FromRow;

use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::series::covers::{cover_color_sql, cover_sql};

/// More than anyone watches in a night, and in a week.
const MOST: i64 = 500;

/// `Queued` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Queued {
    pub unit_id: i64,
    pub series_id: i64,
    pub series: String,
    pub cover: Option<String>,
    pub cover_color: Option<String>,
    pub kind: String,
    pub number: f64,
    pub title: Option<String>,
    /// `None`: not on this computer yet, or not any more.
    pub file_id: Option<i64>,
    pub fraction: f64,
    pub position_s: Option<f64>,
    pub duration_s: Option<i64>,
}

/// `queue_list`, in order. Only anime: a chapter has no player.
pub async fn list(db: &Db, hide18: bool) -> Result<Vec<Queued>, IpcError> {
    let mut rows: Vec<Queued> = sqlx::query_as(concat!(
        "SELECT q.unit_id, u.series_id, COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS series, \
           ",
        cover_sql!(),
        " AS cover, ",
        cover_color_sql!(),
        " AS cover_color, u.kind, u.number, u.title, \
           (SELECT MIN(f.id) FROM files f JOIN units v ON v.id = f.unit_id \
            WHERE v.series_id = u.series_id AND v.kind = u.kind AND u.number BETWEEN v.number AND COALESCE(f.unit_to, v.number) \
              AND f.missing_at IS NULL AND f.superseded_by IS NULL) AS file_id, \
           COALESCE(p.fraction, 0.0) AS fraction, p.position_s, u.duration_s \
         FROM play_queue q JOIN units u ON u.id = q.unit_id JOIN series s ON s.id = u.series_id LEFT JOIN progress p ON p.unit_id = u.id \
         WHERE NOT (?1 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled) \
         ORDER BY q.position, q.added_at, q.unit_id",
    ))
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    for row in &mut rows {
        row.cover = db.main().shown(row.cover.take());
    }
    Ok(rows)
}

/// `queue_add`: at the end, or `first`. One that is in it goes to its new place.
pub(super) async fn add(db: &Db, unit_ids: &[i64], first: bool) -> Result<(), IpcError> {
    let ids = json_ids(unit_ids);
    let count = unit_ids.len() as i64;
    let fits: bool = sqlx::query_scalar(
        "SELECT COUNT(DISTINCT u.id) = ?2 AND ?2 > 0 FROM units u JOIN series s ON s.id = u.series_id \
         WHERE s.mode = 'anime' AND u.id IN (SELECT value FROM json_each(?1))",
    )
    .bind(&ids)
    .bind(count)
    .fetch_one(&db.reader)
    .await?;
    if !fits {
        return Err(IpcError::new("not_found", "that episode is not known"));
    }
    let full = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let others: i64 = sqlx::query_scalar(
                    "SELECT COUNT(*) FROM play_queue WHERE unit_id NOT IN (SELECT value FROM json_each(?1))",
                )
                .bind(&ids)
                .fetch_one(&mut *conn)
                .await?;
                if others + count > MOST {
                    return Ok(true);
                }
                let from: i64 = if first {
                    sqlx::query_scalar("SELECT COALESCE(MIN(position), 0) - ?1 FROM play_queue")
                        .bind(count)
                        .fetch_one(&mut *conn)
                        .await?
                } else {
                    sqlx::query_scalar("SELECT COALESCE(MAX(position), 0) + 1 FROM play_queue")
                        .fetch_one(&mut *conn)
                        .await?
                };
                sqlx::query(
                    "INSERT INTO play_queue (unit_id, position, added_at) SELECT value, ?2 + key, ?3 FROM json_each(?1) WHERE true \
                     ON CONFLICT (unit_id) DO UPDATE SET position = excluded.position",
                )
                .bind(&ids)
                .bind(from)
                .bind(now_ms())
                .execute(&mut *conn)
                .await?;
                Ok(false)
            })
        })
        .await?;
    if full {
        return Err(IpcError::new("queue_full", "the queue is full"));
    }
    Ok(())
}

/// `queue_set`: these, in this order. The ones that are out of sight stay at the end: whoever orders the others does not know of them.
pub(super) async fn set(db: &Db, unit_ids: &[i64], hide18: bool) -> Result<(), IpcError> {
    let seen: Vec<i64> = list(db, hide18)
        .await?
        .into_iter()
        .map(|one| one.unit_id)
        .collect();
    let (ids, seen) = (json_ids(unit_ids), json_ids(&seen));
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM play_queue WHERE unit_id IN (SELECT value FROM json_each(?1))")
                .bind(&seen)
                .execute(&mut *conn)
                .await?;
            sqlx::query("UPDATE play_queue SET position = position + 1000000 - (SELECT MIN(position) FROM play_queue)")
                .execute(&mut *conn)
                .await?;
            // One whose series is gone meanwhile is left out.
            sqlx::query(
                "INSERT INTO play_queue (unit_id, position, added_at) SELECT j.value, j.key, ?2 FROM json_each(?1) j \
                 JOIN units u ON u.id = j.value JOIN series s ON s.id = u.series_id AND s.mode = 'anime' WHERE j.key < ?3 \
                 ON CONFLICT (unit_id) DO UPDATE SET position = excluded.position",
            )
            .bind(&ids)
            .bind(now_ms())
            .bind(MOST)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::progress::{Step, set as see};
    use super::*;
    use crate::db;

    #[tokio::test]
    async fn next_last_and_out_once_it_is_watched() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, metadata_json, created_at, updated_at) VALUES (1, 'anime', 'One', NULL, 0, 0), \
             (2, 'anime', 'Two', '{\"adult\":true}', 0, 0), (3, 'manga', 'Book', NULL, 0, 0)",
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (1, 'current', 0, 0), (2, 'current', 0, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (11, 1, 'episode', 1), (12, 1, 'episode', 2), (13, 1, 'episode', 3), \
             (21, 2, 'episode', 1), (31, 3, 'chapter', 1)",
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, unit_to, seen_at, missing_at) VALUES \
             (5, 'a', 1, 0, 1, 11, 2, 0, NULL), (6, 'b', 1, 0, 1, 13, NULL, 0, 1)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        let ids = async |hide18| -> Vec<i64> {
            let found = list(&db, hide18).await.unwrap();
            found.into_iter().map(|one| one.unit_id).collect()
        };
        add(&db, &[11, 21], false).await.unwrap();
        add(&db, &[13], false).await.unwrap();
        add(&db, &[12], true).await.unwrap();
        assert_eq!(ids(false).await, [12, 11, 21, 13]);
        // Again: to its new place.
        add(&db, &[13, 11], true).await.unwrap();
        assert_eq!(ids(false).await, [13, 11, 12, 21]);
        // Two episodes in one file, and one that is gone.
        let files: Vec<Option<i64>> = list(&db, false)
            .await
            .unwrap()
            .into_iter()
            .map(|one| one.file_id)
            .collect();
        assert_eq!(files, [None, Some(5), Some(5), None]);
        // Ordered without the one that is out of sight: it stays.
        assert_eq!(ids(true).await, [13, 11, 12]);
        set(&db, &[12, 13], true).await.unwrap();
        assert_eq!(ids(false).await, [12, 13, 21]);

        let done = |fraction| Step {
            fraction,
            completed: Some(true),
            player: Some("enten"),
            ..Default::default()
        };
        see(&db, 1, 12, done(1.0)).await.unwrap();
        assert_eq!(ids(false).await, [13, 21]);
        for wrong in [vec![31], vec![99], vec![]] {
            let error = add(&db, &wrong, false).await.unwrap_err();
            assert_eq!(error.code, "not_found");
        }
    }
}
