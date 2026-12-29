//! Seen again (D-93): a series that is begun again starts from nothing, and what was done before is kept for the way back.

use std::collections::HashMap;

use serde::Serialize;
use sqlx::{FromRow, SqliteConnection};

use super::items::ListStatus;
use crate::db::Db;
use crate::error::IpcError;

/// Taking back *Watched* within this time goes on with the same rewatch.
const JUST_NOW: i64 = 60_000;

/// The one that is going on.
async fn open(conn: &mut SqliteConnection, series_id: i64) -> Result<Option<i64>, sqlx::Error> {
    sqlx::query_scalar("SELECT id FROM rewatches WHERE series_id = ?1 AND finished_at IS NULL")
        .bind(series_id)
        .fetch_optional(&mut *conn)
        .await
}

/// The status was `was` and is *Watching again* now. The progress goes to the side, and the history stays.
pub(super) async fn start(
    conn: &mut SqliteConnection,
    series_id: i64,
    was: &str,
    now: i64,
) -> Result<(), sqlx::Error> {
    if open(conn, series_id).await?.is_some() || resume(conn, series_id, now - JUST_NOW).await? {
        return Ok(());
    }
    sqlx::query(
        "INSERT INTO rewatches (series_id, started_at, before) \
         SELECT ?1, ?3, json_object('status', ?2, 'units', json(COALESCE(( \
           SELECT json_group_array(json_object('unit', p.unit_id, 'positionS', p.position_s, 'page', p.page, 'pages', p.pages, \
             'fraction', p.fraction, 'completed', p.completed, 'completedAt', p.completed_at, 'updatedAt', p.updated_at)) \
           FROM progress p JOIN units u ON u.id = p.unit_id WHERE u.series_id = ?1), '[]')))",
    )
    .bind(series_id)
    .bind(was)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    sqlx::query(
        "DELETE FROM progress WHERE unit_id IN (SELECT id FROM units WHERE series_id = ?1)",
    )
    .bind(series_id)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// The status is something else now. Paused or dropped, the rewatch waits. As it was before, or finished, it is over: it counts
/// when everything was seen again, and otherwise what was done before is done again and nothing is counted.
pub(super) async fn leave(
    conn: &mut SqliteConnection,
    series_id: i64,
    status: ListStatus,
    now: i64,
) -> Result<(), sqlx::Error> {
    let Some(id) = open(conn, series_id).await? else {
        return Ok(());
    };
    let (over, seen, left): (bool, i64, i64) = sqlx::query_as(
        "SELECT ?2 = 'completed' OR r.before ->> 'status' = ?2, \
           (SELECT COUNT(*) FROM progress p JOIN units u ON u.id = p.unit_id WHERE u.series_id = r.series_id AND p.completed = 1), \
           (SELECT COUNT(*) FROM done_before d LEFT JOIN progress p ON p.unit_id = d.unit_id \
            WHERE d.series_id = r.series_id AND COALESCE(p.completed, 0) = 0) \
         FROM rewatches r WHERE r.id = ?1",
    )
    .bind(id)
    .bind(status.as_str())
    .fetch_one(&mut *conn)
    .await?;
    if !over {
        return Ok(());
    }
    if seen > 0 && left == 0 {
        return count(conn, series_id, now).await;
    }
    // What was seen of it meanwhile is done too, with the date of the first time.
    sqlx::query(
        "INSERT INTO progress (unit_id, position_s, page, pages, fraction, completed, completed_at, updated_at) \
         SELECT u.id, j.value ->> 'positionS', j.value ->> 'page', j.value ->> 'pages', j.value ->> 'fraction', j.value ->> 'completed', \
           j.value ->> 'completedAt', j.value ->> 'updatedAt' \
         FROM rewatches r, json_each(r.before, '$.units') j JOIN units u ON u.id = j.value ->> 'unit' WHERE r.id = ?1 \
         ON CONFLICT (unit_id) DO UPDATE SET position_s = excluded.position_s, page = excluded.page, fraction = excluded.fraction, \
           completed = excluded.completed, completed_at = excluded.completed_at WHERE excluded.completed = 1",
    )
    .bind(id)
    .execute(&mut *conn)
    .await?;
    sqlx::query("DELETE FROM rewatches WHERE id = ?1")
        .bind(id)
        .execute(&mut *conn)
        .await?;
    Ok(())
}

/// Everything was seen again: one more time.
pub(super) async fn count(
    conn: &mut SqliteConnection,
    series_id: i64,
    now: i64,
) -> Result<(), sqlx::Error> {
    if open(conn, series_id).await?.is_none() {
        // The user said it was being watched again before Enten kept when.
        sqlx::query(
            "INSERT INTO rewatches (series_id, started_at, before) VALUES (?1, ?2, '{\"status\":\"completed\",\"units\":[]}')",
        )
        .bind(series_id)
        .bind(now)
        .execute(&mut *conn)
        .await?;
    }
    sqlx::query(
        "UPDATE rewatches SET finished_at = ?2 WHERE series_id = ?1 AND finished_at IS NULL",
    )
    .bind(series_id)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    sqlx::query("UPDATE library_items SET repeat_count = repeat_count + 1 WHERE series_id = ?1")
        .bind(series_id)
        .execute(&mut *conn)
        .await?;
    Ok(())
}

/// The last rewatch is not over after all, when it was finished after `since`. `false`: there is none.
pub(super) async fn resume(
    conn: &mut SqliteConnection,
    series_id: i64,
    since: i64,
) -> Result<bool, sqlx::Error> {
    let changed = sqlx::query(
        "UPDATE rewatches SET finished_at = NULL WHERE finished_at >= ?2 \
           AND id = (SELECT id FROM rewatches WHERE series_id = ?1 ORDER BY started_at DESC, id DESC LIMIT 1)",
    )
    .bind(series_id)
    .bind(since)
    .execute(&mut *conn)
    .await?
    .rows_affected();
    if changed > 0 {
        sqlx::query(
            "UPDATE library_items SET repeat_count = MAX(repeat_count - 1, 0) WHERE series_id = ?1",
        )
        .bind(series_id)
        .execute(&mut *conn)
        .await?;
    }
    Ok(changed > 0)
}

/// `Rewatch` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Rewatch {
    pub started_at: i64,
    pub finished_at: Option<i64>,
}

/// One time an episode, chapter or volume was done.
#[derive(Debug, Clone, PartialEq, Serialize, FromRow)]
pub struct SeenAt {
    pub kind: String,
    pub number: f64,
    pub at: i64,
    /// Marked by hand, with others: that is when it was marked and maybe not when it was seen.
    pub marked: bool,
    pub player: Option<String>,
}

/// `SeriesHistory` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SeriesHistory {
    /// The first one is the second time.
    pub rewatches: Vec<Rewatch>,
    /// The last one first.
    pub seen: Vec<SeenAt>,
}

/// `series_history`.
pub async fn history(db: &Db, series_id: i64) -> Result<SeriesHistory, IpcError> {
    let rewatches = sqlx::query_as(
        "SELECT started_at, finished_at FROM rewatches WHERE series_id = ?1 ORDER BY started_at, id",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    // What was marked by hand has no line in the history, only its date in the progress of then.
    let seen = sqlx::query_as(
        "WITH told AS (SELECT unit_id, at, player FROM history WHERE series_id = ?1 AND event = 'completed' AND deleted_at IS NULL), \
         done(unit_id, at) AS ( \
           SELECT p.unit_id, p.completed_at FROM progress p WHERE p.completed = 1 AND p.completed_at IS NOT NULL \
           UNION SELECT j.value ->> 'unit', j.value ->> 'completedAt' FROM rewatches r, json_each(r.before, '$.units') j \
           WHERE r.series_id = ?1 AND j.value ->> 'completed' = 1 AND j.value ->> 'completedAt' IS NOT NULL) \
         SELECT u.kind, u.number, told.at, 0 AS marked, told.player FROM told JOIN units u ON u.id = told.unit_id \
         UNION ALL SELECT u.kind, u.number, done.at, 1, NULL FROM done JOIN units u ON u.id = done.unit_id \
         WHERE u.series_id = ?1 AND NOT EXISTS (SELECT 1 FROM told WHERE told.unit_id = done.unit_id AND told.at = done.at) \
         ORDER BY 3 DESC, 1, 2",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    Ok(SeriesHistory { rewatches, seen })
}

/// Every time something of these modes was done, by series, for a list as a file.
pub(super) async fn moments(
    db: &Db,
) -> Result<HashMap<i64, Vec<(String, f64, Option<i64>)>>, IpcError> {
    let rows: Vec<(i64, String, f64, i64)> = sqlx::query_as(
        "SELECT h.series_id, u.kind, u.number, h.at FROM history h JOIN units u ON u.id = h.unit_id \
         WHERE h.event = 'completed' AND h.deleted_at IS NULL ORDER BY h.at",
    )
    .fetch_all(&db.reader)
    .await?;
    let mut out: HashMap<i64, Vec<(String, f64, Option<i64>)>> = HashMap::new();
    for (series_id, kind, number, at) in rows {
        out.entry(series_id)
            .or_default()
            .push((kind, number, Some(at)));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::super::edit::{Change, set};
    use super::super::items::one;
    use super::super::progress::{Step, set as see, set_done};
    use super::*;
    use crate::db::{self, Priority};

    async fn rig() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, total_units, status, created_at, updated_at) VALUES (1, 'anime', 'Ended', 2, 'FINISHED', 0, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2)",
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (1, 'planning', 0, 0)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        (dir, db)
    }

    async fn seen(db: &Db, unit: i64, completed: bool) {
        let step = Step {
            fraction: if completed { 1.0 } else { 0.0 },
            completed: Some(completed),
            ..Default::default()
        };
        see(db, 1, unit, step).await.unwrap();
    }

    async fn status(db: &Db, status: ListStatus) {
        let change = Change {
            status: Some(status),
            ..Default::default()
        };
        set(db, 1, change).await.unwrap();
    }

    /// Its status, how many are done, how often it was seen again, and whether that is going on.
    async fn now(db: &Db) -> (String, u32, i64, bool) {
        let item = one(db, 1).await.unwrap().unwrap();
        (
            item.status.clone(),
            item.done,
            item.repeats,
            item.again_since.is_some(),
        )
    }

    fn is(status: &str, done: u32, repeats: i64, again: bool) -> (String, u32, i64, bool) {
        (status.into(), done, repeats, again)
    }

    #[tokio::test]
    async fn begun_again_it_starts_from_nothing_and_is_counted_at_the_end() {
        let (_dir, db) = rig().await;
        seen(&db, 1, true).await;
        seen(&db, 2, true).await;
        assert_eq!(now(&db).await, is("completed", 2, 0, false));
        status(&db, ListStatus::Repeating).await;
        assert_eq!(now(&db).await, is("repeating", 0, 0, true));
        seen(&db, 1, true).await;
        // One that is taken back loses only the date of this time.
        seen(&db, 1, false).await;
        assert_eq!(history(&db, 1).await.unwrap().seen.len(), 2);
        seen(&db, 1, true).await;
        seen(&db, 2, true).await;
        assert_eq!(now(&db).await, is("completed", 2, 1, false));
        let kept = history(&db, 1).await.unwrap();
        assert_eq!((kept.rewatches.len(), kept.seen.len()), (1, 4));
        assert!(kept.rewatches[0].finished_at.is_some());
        assert!(kept.seen.iter().all(|one| !one.marked));
        // The last one was a slip: the rewatch goes on.
        seen(&db, 2, false).await;
        assert_eq!(now(&db).await, is("repeating", 1, 0, true));
    }

    #[tokio::test]
    async fn left_before_the_end_everything_is_as_it_was() {
        let (_dir, db) = rig().await;
        set_done(&db, 1, 2).await.unwrap();
        let first = history(&db, 1).await.unwrap().seen;
        assert!(first.len() == 2 && first.iter().all(|one| one.marked));
        status(&db, ListStatus::Repeating).await;
        seen(&db, 1, true).await;
        // Paused it waits.
        status(&db, ListStatus::Paused).await;
        assert_eq!(now(&db).await, is("paused", 1, 0, true));
        status(&db, ListStatus::Repeating).await;
        assert_eq!(now(&db).await, is("repeating", 1, 0, true));
        status(&db, ListStatus::Completed).await;
        assert_eq!(now(&db).await, is("completed", 2, 0, false));
        // The dates of the first time, and the one that was seen again.
        assert_eq!(history(&db, 1).await.unwrap().seen.len(), 3);
    }

    #[tokio::test]
    async fn finished_by_hand_it_counts_when_all_was_seen_and_undo_takes_it_back() {
        let (_dir, db) = rig().await;
        set_done(&db, 1, 1).await.unwrap();
        status(&db, ListStatus::Repeating).await;
        seen(&db, 1, true).await;
        status(&db, ListStatus::Completed).await;
        assert_eq!(now(&db).await, is("completed", 1, 1, false));
        status(&db, ListStatus::Repeating).await;
        assert_eq!(now(&db).await, is("repeating", 1, 0, true));
    }
}
