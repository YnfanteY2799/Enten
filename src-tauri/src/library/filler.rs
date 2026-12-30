//! Canon, filler and recaps (F27, F76): what the user marked, and whether filler and recaps are passed over. The view `skipped` says which
//! ones are. No list comes with Enten, and none is fetched.

use serde::{Deserialize, Serialize};
use sqlx::Type;

use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;

/// `UnitMarker` in `ipc.md`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
#[sqlx(rename_all = "lowercase")]
pub enum Marker {
    Canon,
    /// Some of it is in the manga.
    Mixed,
    Filler,
    Recap,
}

fn not_found() -> IpcError {
    IpcError::new("not_found", "that episode is not known")
}

/// `units_set_marker`: what these episodes are, or nothing any more. Answers with their series.
pub(super) async fn mark(
    db: &Db,
    unit_ids: &[i64],
    marker: Option<Marker>,
) -> Result<Vec<i64>, IpcError> {
    let ids = json_ids(unit_ids);
    let count = unit_ids.len() as i64;
    let fits: bool = sqlx::query_scalar(
        "SELECT COUNT(DISTINCT u.id) = ?2 AND ?2 > 0 FROM units u JOIN series s ON s.id = u.series_id \
         WHERE s.mode = 'anime' AND u.kind = 'episode' AND s.id NOT IN (SELECT series_id FROM veiled) \
           AND u.id IN (SELECT value FROM json_each(?1))",
    )
    .bind(&ids)
    .bind(count)
    .fetch_one(&db.reader)
    .await?;
    if !fits {
        return Err(not_found());
    }
    let mut series: Vec<i64> = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                sqlx::query_scalar(
                    "UPDATE units SET marker = ?2, marker_src = CASE WHEN ?2 IS NULL THEN NULL ELSE 'user' END \
                     WHERE id IN (SELECT value FROM json_each(?1)) RETURNING series_id",
                )
                .bind(ids)
                .bind(marker)
                .fetch_all(&mut *conn)
                .await
            })
        })
        .await?;
    series.sort_unstable();
    series.dedup();
    Ok(series)
}

/// `series_set_skip`: this series passes them over, does not, or does as in the settings.
pub(super) async fn set_skip(db: &Db, series_id: i64, skip: Option<bool>) -> Result<(), IpcError> {
    let written = db
        .execute(
            Priority::User,
            sqlx::query(
                "INSERT INTO series_prefs (series_id, canon_only, updated_at) SELECT id, ?2, ?3 FROM series \
                 WHERE id = ?1 AND mode = 'anime' AND id NOT IN (SELECT series_id FROM veiled) \
                 ON CONFLICT (series_id) DO UPDATE SET canon_only = excluded.canon_only, updated_at = excluded.updated_at",
            )
            .bind(series_id)
            .bind(skip)
            .bind(now_ms()),
        )
        .await?;
    if written.rows_affected() == 0 {
        return Err(IpcError::new("not_found", "that series is not known"));
    }
    Ok(())
}

/// The setting `filler.skip` where the queries can read it. `true` when it was another one.
pub async fn follow_setting(db: &Db, on: bool) -> Result<bool, IpcError> {
    let written = db
        .execute(
            Priority::User,
            sqlx::query(
                "INSERT INTO app_state (key, value, updated_at) VALUES ('filler.skip', ?1, ?2) \
                 ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at WHERE value <> excluded.value",
            )
            .bind(if on { "1" } else { "0" })
            .bind(now_ms()),
        )
        .await?;
    Ok(written.rows_affected() > 0)
}

#[cfg(test)]
mod tests {
    use super::super::items::one;
    use super::super::progress;
    use super::*;
    use crate::db;

    async fn run(db: &Db, sql: &'static str) {
        db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
    }

    /// Six episodes, the first one watched, 1 to 4 here.
    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, status, total_units, created_at, updated_at) VALUES \
             (1, 'anime', 'One', 'FINISHED', 6, 0, 0), (2, 'manga', 'Two', 'FINISHED', 1, 0, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2), (3, 1, 'episode', 3), \
             (4, 1, 'episode', 4), (5, 1, 'episode', 5), (6, 1, 'episode', 6), (7, 2, 'chapter', 1)",
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (1, 'current', 0, 0)",
            "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (1, 1, 1, 1)",
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES \
             (1, 'a', 1, 0, 1, 1, 0), (3, 'c', 1, 0, 1, 3, 0), (4, 'd', 1, 0, 1, 6, 0)",
        ] {
            run(&db, sql).await;
        }
        (dir, db)
    }

    async fn state(db: &Db) -> (Option<f64>, Vec<i64>, u32, u32) {
        let item = one(db, 1).await.unwrap().unwrap();
        (
            item.next.map(|next| next.number),
            item.gaps,
            item.waiting,
            item.skipped,
        )
    }

    #[tokio::test]
    async fn filler_is_passed_over_only_when_the_user_wants_it() {
        let (_dir, db) = open().await;
        assert_eq!(mark(&db, &[2, 3], Some(Marker::Filler)).await.unwrap(), [1]);
        mark(&db, &[5], Some(Marker::Recap)).await.unwrap();
        mark(&db, &[4], Some(Marker::Mixed)).await.unwrap();
        assert_eq!(state(&db).await, (Some(2.0), vec![2, 4, 5], 2, 0));

        // The setting, and a series that goes its own way.
        assert!(follow_setting(&db, true).await.unwrap());
        assert!(!follow_setting(&db, true).await.unwrap());
        assert_eq!(state(&db).await, (Some(4.0), vec![4], 1, 3));
        set_skip(&db, 1, Some(false)).await.unwrap();
        assert_eq!(state(&db).await, (Some(2.0), vec![2, 4, 5], 2, 0));
        follow_setting(&db, false).await.unwrap();
        set_skip(&db, 1, Some(true)).await.unwrap();
        assert_eq!(state(&db).await, (Some(4.0), vec![4], 1, 3));

        // One that was begun goes on all the same.
        run(
            &db,
            "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (3, 0.4, 0, 2)",
        )
        .await;
        assert_eq!(state(&db).await, (Some(3.0), vec![4], 2, 2));

        // Without a mark it is an episode like the others.
        mark(&db, &[2, 3, 5], None).await.unwrap();
        assert_eq!(state(&db).await.3, 0);
        let left: i64 = sqlx::query_scalar("SELECT COUNT(marker_src) FROM units")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(left, 1);
    }

    #[tokio::test]
    async fn the_last_one_that_counts_finishes_the_series() {
        let (_dir, db) = open().await;
        mark(&db, &[3, 6], Some(Marker::Filler)).await.unwrap();
        set_skip(&db, 1, Some(true)).await.unwrap();
        let done = progress::Step {
            fraction: 1.0,
            completed: Some(true),
            ..progress::Step::default()
        };
        for unit in [2, 4] {
            progress::set(&db, 1, unit, done).await.unwrap();
        }
        assert_eq!(one(&db, 1).await.unwrap().unwrap().status, "current");
        progress::set(&db, 1, 5, done).await.unwrap();
        let item = one(&db, 1).await.unwrap().unwrap();
        assert_eq!((item.status.as_str(), item.done), ("completed", 4));
        assert_eq!(item.next, None);
    }

    #[tokio::test]
    async fn only_episodes_of_an_anime_have_a_mark() {
        let (_dir, db) = open().await;
        for wrong in [&[7][..], &[1, 99], &[]] {
            let error = mark(&db, wrong, Some(Marker::Canon)).await.unwrap_err();
            assert_eq!(error.code, "not_found");
        }
        assert!(set_skip(&db, 2, Some(true)).await.is_err());
        assert!(set_skip(&db, 9, None).await.is_err());
    }
}
