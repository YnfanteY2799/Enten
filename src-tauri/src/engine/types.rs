use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::error::IpcError;

/// Lifecycle of a torrent. Matches the `torrents.state` CHECK in migration 0001.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TorrentState {
    /// Resolving magnet metadata (no payload yet).
    Metadata,
    /// Waiting for a free active-download slot (FIFO + manual order).
    Queued,
    /// Actively downloading.
    Downloading,
    /// Paused by the user.
    Paused,
    /// Finished, still sharing. (M04 goes straight to `completed`; see mod.rs.)
    Seeding,
    /// Payload is on disk. Safety Check has not passed, so this is not done.
    Scanning,
    /// Finished and staged out of quarantine.
    Completed,
    /// Stopped on an error; `error` holds the message.
    Error,
}

impl TorrentState {
    pub fn as_str(self) -> &'static str {
        match self {
            TorrentState::Metadata => "metadata",
            TorrentState::Queued => "queued",
            TorrentState::Downloading => "downloading",
            TorrentState::Paused => "paused",
            TorrentState::Seeding => "seeding",
            TorrentState::Scanning => "scanning",
            TorrentState::Completed => "completed",
            TorrentState::Error => "error",
        }
    }

    pub fn parse(s: &str) -> Result<Self, IpcError> {
        match s {
            "metadata" => Ok(TorrentState::Metadata),
            "queued" => Ok(TorrentState::Queued),
            "downloading" => Ok(TorrentState::Downloading),
            "paused" => Ok(TorrentState::Paused),
            "seeding" => Ok(TorrentState::Seeding),
            "scanning" => Ok(TorrentState::Scanning),
            "completed" => Ok(TorrentState::Completed),
            "error" => Ok(TorrentState::Error),
            other => Err(IpcError::new("db", format!("bad torrent state `{other}`"))),
        }
    }
}

/// One file inside a torrent. `selected` is whether it will be written to disk.
/// For `torrent_inspect` every file is reported `selected = true`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaFile {
    pub index: u32,
    pub path: String,
    pub size_bytes: i64,
    pub selected: bool,
}

impl MetaFile {
    /// Bytes that the selected files add up to; used for the low-disk check.
    pub fn selected_bytes(files: &[MetaFile]) -> i64 {
        files
            .iter()
            .filter(|f| f.selected)
            .map(|f| f.size_bytes)
            .sum()
    }
}

/// Result of `torrent_inspect` (librqbit list-only). Payload is never written.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TorrentMetadata {
    pub infohash: String,
    pub name: String,
    pub total_bytes: i64,
    pub files: Vec<MetaFile>,
}

/// A persisted torrent plus its files, as returned by the torrent commands.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Torrent {
    pub id: i64,
    pub infohash: String,
    pub name: String,
    pub state: TorrentState,
    pub save_path: String,
    pub queue_pos: Option<i64>,
    pub size_bytes: Option<i64>,
    pub done_bytes: i64,
    pub error: Option<String>,
    pub added_at: i64,
    pub completed_at: Option<i64>,
    pub files: Vec<MetaFile>,
}

/// One row of the 1 Hz `enten:torrent-stats` event.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TorrentStats {
    pub id: i64,
    pub state: TorrentState,
    pub progress_bytes: i64,
    pub total_bytes: i64,
    pub uploaded_bytes: i64,
    pub done_fraction: f64,
    pub download_bps: i64,
    pub upload_bps: i64,
    pub peers: u32,
    pub seeds: u32,
    pub eta_secs: Option<i64>,
    pub file_progress: Vec<i64>,
}

/// Where a torrent comes from. Built from the `torrent_add` / `torrent_inspect` args.
#[derive(Debug, Clone)]
pub enum AddSource {
    Magnet(String),
    TorrentFile(PathBuf),
}

impl AddSource {
    pub fn from_args(
        magnet: Option<String>,
        torrent_path: Option<String>,
    ) -> Result<Self, IpcError> {
        if let Some(m) = magnet.filter(|m| !m.trim().is_empty()) {
            return Ok(AddSource::Magnet(m));
        }
        if let Some(p) = torrent_path.filter(|p| !p.trim().is_empty()) {
            return Ok(AddSource::TorrentFile(PathBuf::from(p)));
        }
        Err(IpcError::new(
            "invalid_args",
            "torrent needs a magnet or a torrentPath",
        ))
    }
}

/// Raw per-torrent numbers from a backend, mapped into `TorrentStats` by the facade.
#[derive(Debug, Clone, Default)]
pub struct BackendStats {
    pub progress_bytes: i64,
    pub total_bytes: i64,
    pub uploaded_bytes: i64,
    pub download_bps: i64,
    pub upload_bps: i64,
    pub peers: u32,
    pub seeds: u32,
    pub finished: bool,
    pub file_progress: Vec<i64>,
}
