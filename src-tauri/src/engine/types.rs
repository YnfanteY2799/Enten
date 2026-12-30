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
    /// From a private tracker, which counts how much each user shares. A magnet never says so.
    #[serde(default)]
    pub private: bool,
}

/// Who goes first (F82). Matches the `torrents.priority` CHECK in migration 0009.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TransferPriority {
    High,
    #[default]
    Normal,
    Low,
}

impl TransferPriority {
    pub fn as_str(self) -> &'static str {
        match self {
            TransferPriority::High => "high",
            TransferPriority::Normal => "normal",
            TransferPriority::Low => "low",
        }
    }

    pub fn parse(s: &str) -> Result<Self, IpcError> {
        match s {
            "high" => Ok(TransferPriority::High),
            "normal" => Ok(TransferPriority::Normal),
            "low" => Ok(TransferPriority::Low),
            other => Err(IpcError::new("db", format!("bad priority `{other}`"))),
        }
    }
}

/// How long one finished transfer keeps sharing (F82).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SeedUntil {
    /// The goal in Settings.
    #[default]
    Default,
    Ratio1,
    Ratio2,
    Hours48,
    Never,
}

/// When a seed stops. A limit of 0 never stops it.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SeedGoal {
    pub ratio: f64,
    pub hours: f64,
}

impl SeedUntil {
    /// `None` is the goal in Settings. The same two numbers are in `torrents.seed_ratio` and `seed_hours`.
    pub fn goal(self) -> Option<SeedGoal> {
        let goal = |ratio, hours| Some(SeedGoal { ratio, hours });
        match self {
            SeedUntil::Default => None,
            SeedUntil::Ratio1 => goal(1.0, 0.0),
            SeedUntil::Ratio2 => goal(2.0, 0.0),
            SeedUntil::Hours48 => goal(0.0, 48.0),
            SeedUntil::Never => goal(0.0, 0.0),
        }
    }

    pub fn from_goal(goal: Option<SeedGoal>) -> Self {
        [
            SeedUntil::Ratio1,
            SeedUntil::Ratio2,
            SeedUntil::Hours48,
            SeedUntil::Never,
        ]
        .into_iter()
        .find(|until| until.goal() == goal)
        .unwrap_or_default()
    }
}

/// What the user can set for one transfer (F82).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferOptions {
    /// Download limit in KiB/s, under the global one. `None` is no limit of its own.
    pub limit_kbps: Option<u32>,
    pub priority: TransferPriority,
    pub seed_until: SeedUntil,
    /// Share it once it is in the library. `None` follows `downloads.shareWhenDone`.
    #[serde(default)]
    pub share: Option<bool>,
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
    /// Shared with others until now, in every session. Up to 30 s behind while it runs.
    pub uploaded_bytes: i64,
    pub error: Option<String>,
    pub added_at: i64,
    pub completed_at: Option<i64>,
    pub options: TransferOptions,
    /// What's next of its series, with more of that series behind it (F166).
    pub boosted: bool,
    pub files: Vec<MetaFile>,
}

/// What the detail sheet shows beyond [`Torrent`] and its stats. Asked for once a second while the sheet is open.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TorrentDetails {
    /// The magnet it was added with, or one made from its infohash.
    pub magnet: String,
    /// Where its files can be opened. `None` until they passed the Safety Check.
    pub folder: Option<String>,
    /// `None` while the torrent is not in the session, or its files are still being checked.
    pub pieces: Option<PieceMap>,
    pub peers: Vec<PeerInfo>,
    pub trackers: Vec<String>,
    /// Nodes the DHT knows. `None` when it is off, or the torrent is private and may not use it.
    pub dht_nodes: Option<u32>,
    pub private: bool,
    /// Files, by their place in it, that it brought already.
    pub here: Vec<u32>,
    /// Files the Safety Check keeps out, whatever the user picks.
    pub refused: Vec<u32>,
}

/// Which parts are on disk. Long torrents are folded: one cell then stands for several pieces.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PieceMap {
    pub total: u32,
    pub have: u32,
    pub piece_bytes: u32,
    pub pieces_per_cell: u32,
    /// How much of each cell is here, in percent.
    pub cells: Vec<u8>,
    pub files: Vec<PieceFile>,
}

/// The pieces of one file. Neighbours can share a piece.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PieceFile {
    pub index: u32,
    pub first_piece: u32,
    /// One past the last.
    pub end_piece: u32,
    /// Bytes from the start of the file with no gap: what a player could already read.
    pub ready_bytes: i64,
}

/// A connected peer. The totals count from when it connected.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PeerInfo {
    pub address: String,
    /// The program it runs, once it said so.
    pub client: Option<String>,
    pub down_bytes: i64,
    pub up_bytes: i64,
    /// It connected to us, not we to it.
    pub incoming: bool,
}

/// One row of the 1 Hz `enten:torrent-stats` event.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TorrentStats {
    pub id: i64,
    pub state: TorrentState,
    pub progress_bytes: i64,
    pub total_bytes: i64,
    /// The total, not only of this session.
    pub uploaded_bytes: i64,
    pub done_fraction: f64,
    pub download_bps: i64,
    pub upload_bps: i64,
    pub peers: u32,
    pub seeds: u32,
    pub eta_secs: Option<i64>,
    pub file_progress: Vec<i64>,
    /// The start of its video is here and is what its name says (F166).
    pub watchable: bool,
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
    /// Since it last started in this session.
    pub uploaded_bytes: i64,
    pub download_bps: i64,
    pub upload_bps: i64,
    pub peers: u32,
    pub seeds: u32,
    pub finished: bool,
    /// Its files are still being read back from disk, so `progress_bytes` says how far that is.
    pub checking: bool,
    pub file_progress: Vec<i64>,
}
