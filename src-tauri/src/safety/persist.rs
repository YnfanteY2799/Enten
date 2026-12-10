use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sqlx::{Row, sqlite::SqliteRow};

use crate::db::{Db, Priority};
use crate::error::IpcError;

use super::policy::FileReport;

/// One row from `safety_events`, returned by `safety_events` IPC.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SafetyEvent {
    pub id: i64,
    pub infohash: Option<String>,
    pub torrent_id: Option<i64>,
    pub torrent_file_id: Option<i64>,
    pub file_path: Option<String>,
    pub stage: String,
    pub decision: String,
    pub reason: Option<String>,
    pub scanner: Option<String>,
    pub at: i64,
}

/// Persists `safety_decision` and `safety_reason` on `torrent_files` for a torrent.
pub async fn save_file_decisions(
    db: &Db,
    torrent_id: i64,
    files: &[FileReport],
) -> Result<(), IpcError> {
    let files = files.to_vec();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            for f in &files {
                sqlx::query(
                    "UPDATE torrent_files \
                     SET safety_decision = ?1, safety_reason = ?2 \
                     WHERE torrent_id = ?3 AND index_in_torrent = ?4",
                )
                .bind(f.decision.as_str())
                .bind(f.reason.as_deref())
                .bind(torrent_id)
                .bind(i64::from(f.index))
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// One `safety_events` insert. A scan records the whole torrent in one write.
pub struct SafetyEventDraft {
    pub infohash: Option<String>,
    pub torrent_id: Option<i64>,
    pub torrent_file_id: Option<i64>,
    pub file_path: Option<String>,
    pub stage: String,
    pub decision: String,
    pub reason: Option<String>,
    pub scanner: Option<String>,
}

pub async fn record_events(db: &Db, events: Vec<SafetyEventDraft>) -> Result<(), IpcError> {
    if events.is_empty() {
        return Ok(());
    }
    let at = now_ms();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            for event in &events {
                sqlx::query(
                    "INSERT INTO safety_events \
                     (infohash, torrent_id, torrent_file_id, file_path, stage, decision, reason, scanner, at) \
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                )
                .bind(event.infohash.as_deref())
                .bind(event.torrent_id)
                .bind(event.torrent_file_id)
                .bind(event.file_path.as_deref())
                .bind(&event.stage)
                .bind(&event.decision)
                .bind(event.reason.as_deref())
                .bind(event.scanner.as_deref())
                .bind(at)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// Records a single row in `safety_events`.
#[allow(clippy::too_many_arguments)]
pub async fn record_event(
    db: &Db,
    infohash: Option<&str>,
    torrent_id: Option<i64>,
    torrent_file_id: Option<i64>,
    file_path: Option<&str>,
    stage: &str,
    decision: &str,
    reason: Option<&str>,
    scanner: Option<&str>,
) -> Result<(), IpcError> {
    let infohash = infohash.map(str::to_string);
    let file_path = file_path.map(str::to_string);
    let stage = stage.to_string();
    let decision = decision.to_string();
    let reason = reason.map(str::to_string);
    let scanner = scanner.map(str::to_string);
    let at = now_ms();

    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "INSERT INTO safety_events \
                 (infohash, torrent_id, torrent_file_id, file_path, stage, decision, reason, scanner, at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            )
            .bind(infohash.as_deref())
            .bind(torrent_id)
            .bind(torrent_file_id)
            .bind(file_path.as_deref())
            .bind(&stage)
            .bind(&decision)
            .bind(reason.as_deref())
            .bind(scanner.as_deref())
            .bind(at)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// Lists recent `safety_events`, optionally filtered by `torrent_id`.
pub async fn list_events(
    db: &Db,
    torrent_id: Option<i64>,
    limit: u32,
) -> Result<Vec<SafetyEvent>, IpcError> {
    let cap = i64::from(limit.clamp(1, 500));
    let rows = match torrent_id {
        Some(tid) => {
            sqlx::query(
                "SELECT id, infohash, torrent_id, torrent_file_id, file_path, stage, decision, reason, scanner, at \
                 FROM safety_events WHERE torrent_id = ?1 ORDER BY at DESC, id DESC LIMIT ?2",
            )
            .bind(tid)
            .bind(cap)
            .fetch_all(&db.reader)
            .await
            .map_err(db_err)?
        }
        None => {
            sqlx::query(
                "SELECT id, infohash, torrent_id, torrent_file_id, file_path, stage, decision, reason, scanner, at \
                 FROM safety_events ORDER BY at DESC, id DESC LIMIT ?1",
            )
            .bind(cap)
            .fetch_all(&db.reader)
            .await
            .map_err(db_err)?
        }
    };
    rows.iter().map(row_to_event).collect()
}

fn row_to_event(row: &SqliteRow) -> Result<SafetyEvent, IpcError> {
    Ok(SafetyEvent {
        id: row.try_get("id").map_err(db_err)?,
        infohash: row.try_get("infohash").map_err(db_err)?,
        torrent_id: row.try_get("torrent_id").map_err(db_err)?,
        torrent_file_id: row.try_get("torrent_file_id").map_err(db_err)?,
        file_path: row.try_get("file_path").map_err(db_err)?,
        stage: row.try_get("stage").map_err(db_err)?,
        decision: row.try_get("decision").map_err(db_err)?,
        reason: row.try_get("reason").map_err(db_err)?,
        scanner: row.try_get("scanner").map_err(db_err)?,
        at: row.try_get("at").map_err(db_err)?,
    })
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64)
}

fn db_err(e: impl std::fmt::Display) -> IpcError {
    IpcError::new("db", e.to_string())
}
