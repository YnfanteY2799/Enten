use serde::{Deserialize, Serialize};
use sqlx::{Row, sqlite::SqliteRow};

use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;

use super::policy::{FileReport, PreDecision};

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
    .await?;
    Ok(())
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
    .await?;
    Ok(())
}

/// Records what the check before the download decided about the files `keep` picks.
pub async fn record_decisions(
    db: &Db,
    infohash: &str,
    torrent_id: Option<i64>,
    files: &[FileReport],
    keep: impl Fn(PreDecision) -> bool,
) -> Result<(), IpcError> {
    let events = files
        .iter()
        .filter(|file| keep(file.decision))
        .map(|file| SafetyEventDraft {
            infohash: Some(infohash.to_string()),
            torrent_id,
            torrent_file_id: None,
            file_path: Some(file.path.clone()),
            stage: "pre_download".to_string(),
            decision: file.decision.as_str().to_string(),
            reason: file.reason.clone(),
            scanner: None,
        })
        .collect();
    record_events(db, events).await
}

/// Lists recent `safety_events`, optionally filtered by `torrent_id`.
pub async fn list_events(
    db: &Db,
    torrent_id: Option<i64>,
    limit: u32,
) -> Result<Vec<SafetyEvent>, IpcError> {
    /// The columns `row_to_event` reads, and the end of the statement.
    macro_rules! select_events {
        ($rest:literal) => {
            concat!(
                "SELECT id, infohash, torrent_id, torrent_file_id, file_path, stage, decision, reason, scanner, at \
                 FROM safety_events ",
                $rest
            )
        };
    }
    let cap = i64::from(limit.clamp(1, 500));
    let rows = match torrent_id {
        Some(tid) => {
            sqlx::query(select_events!(
                "WHERE torrent_id = ?1 ORDER BY at DESC, id DESC LIMIT ?2"
            ))
            .bind(tid)
            .bind(cap)
            .fetch_all(&db.reader)
            .await?
        }
        None => {
            sqlx::query(select_events!("ORDER BY at DESC, id DESC LIMIT ?1"))
                .bind(cap)
                .fetch_all(&db.reader)
                .await?
        }
    };
    rows.iter().map(row_to_event).collect()
}

fn row_to_event(row: &SqliteRow) -> Result<SafetyEvent, IpcError> {
    Ok(SafetyEvent {
        id: row.try_get("id")?,
        infohash: row.try_get("infohash")?,
        torrent_id: row.try_get("torrent_id")?,
        torrent_file_id: row.try_get("torrent_file_id")?,
        file_path: row.try_get("file_path")?,
        stage: row.try_get("stage")?,
        decision: row.try_get("decision")?,
        reason: row.try_get("reason")?,
        scanner: row.try_get("scanner")?,
        at: row.try_get("at")?,
    })
}
