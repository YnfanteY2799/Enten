use serde::Serialize;

use crate::engine::types::TorrentState;

/// Why nothing direct may run right now. The rows stay queued and start again on their own.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Hold {
    PauseAll,
    /// The VPN guard holds, or the adapter everything is bound to is gone.
    Vpn,
    /// Battery or a metered connection (F101).
    Power,
    /// Gaming mode is set to pause (F82).
    Gaming,
    /// *Only download while idle*, and someone is using the computer (F82).
    Away,
    /// A paused hour of the week (F29).
    Week,
}

/// One file that comes straight from a host.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectTransfer {
    pub id: i64,
    pub url: String,
    pub host: String,
    /// The file name, as the host gave it.
    pub name: String,
    /// Never `metadata` or `seeding`.
    pub state: TorrentState,
    pub queue_pos: Option<i64>,
    /// `None` when the host does not say.
    pub size_bytes: Option<i64>,
    pub done_bytes: i64,
    /// False starts over after a pause: the host only sends whole files.
    pub resumable: bool,
    pub error: Option<String>,
    pub added_at: i64,
    pub completed_at: Option<i64>,
    /// What's next of its series, with more of that series behind it (F166).
    pub boosted: bool,
    /// Where the file can be opened. `None` until it passed the Safety Check.
    pub folder: Option<String>,
    #[serde(skip)]
    pub key: String,
    #[serde(skip)]
    pub validator: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectList {
    pub hold: Option<Hold>,
    pub transfers: Vec<DirectTransfer>,
}

/// One row of the 1 Hz `enten:direct-stats` event. Only what is downloading.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectStats {
    pub id: i64,
    pub done_bytes: i64,
    pub total_bytes: Option<i64>,
    pub download_bps: i64,
    pub eta_secs: Option<i64>,
}
