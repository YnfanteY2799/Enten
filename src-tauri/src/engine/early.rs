//! What has to be sure before a download is watched or read while it still arrives (F120, D-64), and what its page hears
//! until then.

use std::path::Path;
use std::time::Duration;

use serde::Serialize;
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Emitter};
use tokio::sync::watch;

use super::arriving::{Arrival, Phase};
use crate::db::Db;
use crate::error::IpcError;
use crate::lock::library_events_allowed;
use crate::safety::{Os, ScanDecision, scan_file};
use crate::settings::{SafetyLevel, Settings};

/// How often the page hears how far it is.
const TELLS: Duration = Duration::from_millis(500);

/// What is waited for before the first picture.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Waits {
    Start,
    Check,
}

/// Says under `event` how far it is, until the task is aborted.
pub fn tell_while_waiting(
    app: AppHandle,
    event: &'static str,
    arrival: Arrival,
) -> (JoinHandle<()>, watch::Sender<Waits>) {
    let (sender, stage) = watch::channel(Waits::Start);
    let task = tauri::async_runtime::spawn(async move {
        let mut turns = tokio::time::interval(TELLS);
        loop {
            turns.tick().await;
            if library_events_allowed(&app) {
                let arrived = arrival.arrived();
                let told = serde_json::json!({
                    "waits": *stage.borrow(), "fraction": arrived.fraction, "bps": arrived.bps, "peers": arrived.peers,
                });
                let _ = app.emit(event, told);
            }
        }
    });
    (task, sender)
}

/// Ends when `turn` changes: the page was left, or something else is started.
pub async fn unless_left<T>(
    turn: &mut watch::Receiver<u64>,
    work: impl Future<Output = Result<T, IpcError>>,
) -> Result<T, IpcError> {
    tokio::select! {
        done = work => done,
        _ = turn.changed() => Err(left()),
    }
}

pub fn left() -> IpcError {
    IpcError::new("cancelled", "it was left before it began")
}

/// Why nothing more of it can be read.
pub fn gone(arrival: &Arrival, e: &std::io::Error) -> IpcError {
    match &*arrival.phase.borrow() {
        Phase::Failed(reason) => IpcError::new("file_threat", reason.clone()),
        Phase::Gone => IpcError::new("download_gone", "the download was removed"),
        _ => IpcError::new("file_missing", e.to_string()),
    }
}

/// It belongs to a series that *Hide 18+* hides.
pub async fn is_hidden(db: &Db, series_id: Option<i64>, hide18: bool) -> Result<bool, IpcError> {
    let Some(series) = series_id.filter(|_| hide18) else {
        return Ok(false);
    };
    let adult: Option<bool> = sqlx::query_scalar(
        "SELECT COALESCE(json_extract(metadata_json, '$.adult'), 0) FROM series WHERE id = ?1",
    )
    .bind(series)
    .fetch_optional(&db.reader)
    .await?;
    Ok(adult.unwrap_or(false))
}

/// The antivirus looks at what has arrived, unless `player.streamSafety` is `balanced`.
pub async fn scanned(
    path: &Path,
    settings: &Settings,
    stage: &watch::Sender<Waits>,
) -> Result<(), IpcError> {
    let safety = &settings.safety;
    let scans = safety.scan_enabled && safety.level != SafetyLevel::Off;
    let how = settings.player.get("streamSafety");
    if !scans || how.and_then(|how| how.as_str()) == Some("balanced") {
        return Ok(());
    }
    stage.send_replace(Waits::Check);
    let scan = scan_file(path, Os::current()).await;
    let refused = match scan.decision {
        ScanDecision::Fail => Some("file_threat"),
        ScanDecision::ScanUnavailable if safety.level == SafetyLevel::Strict => {
            Some("scan_missing")
        }
        _ => None,
    };
    match refused {
        Some(code) => Err(IpcError::new(code, scan.reason.unwrap_or_default())),
        None => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn leaving_ends_the_wait() {
        let turns = watch::Sender::new(0_u64);
        let mut turn = turns.subscribe();
        let waits = unless_left(&mut turn, std::future::pending::<Result<(), IpcError>>());
        let (ended, ()) = tokio::join!(waits, async {
            turns.send_modify(|turn| *turn += 1);
        });
        assert_eq!(ended.unwrap_err().code, "cancelled");
        let done = unless_left(&mut turn, async { Ok(7) }).await;
        assert_eq!(done.unwrap(), 7);
    }
}
