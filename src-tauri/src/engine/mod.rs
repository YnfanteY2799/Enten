//! M04 torrent engine: a librqbit session behind a small facade that owns the
//! download queue, persists state to SQLite and streams stats to the UI.
//!
//! Open-in-Enten and the drop folder enter through `intake` and then `add`.
//! `add` runs Safety Check before anything is downloaded.

mod again;
pub mod arriving;
mod blocklist;
mod boost;
mod check;
mod direct;
pub(crate) mod disk;
pub mod early;
mod filed;
mod games;
mod guard;
mod intake;
mod live;
pub(crate) mod magnet;
#[cfg(test)]
pub(crate) mod mock;
mod net;
mod persist;
mod power;
mod proxy;
mod qb;
mod sent;
mod shared;
mod stalled;
mod types;
mod week;
mod whole;

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Mutex;

use crate::db::Db;
use crate::error::IpcError;
use crate::library::{self, Filed};
use crate::lock::library_events_allowed;
use crate::quiet;
use crate::rules::PickedBy;
use crate::safety::{self, ReleaseHints, SafetyReport};
use crate::settings::{
    Downloads, Mode, QueueOrders, Safety, SafetyLevel, Settings, SettingsStore, Storage,
};

use self::boost::{LineRow, Plan};
use self::live::LiveBackend;
use self::persist::{ActiveRef, SessionSlot};
use self::shared::SharedFiles;
use self::types::{AddSource, BackendStats};

pub use self::again::Wanted;
pub use self::blocklist::{Blocklist, BlocklistStats, BlocklistStore};
pub use self::direct::{DirectEngine, DirectList, DirectTransfer};
pub use self::disk::DiskStatus;
pub use self::filed::ShareLink;
pub use self::games::SUPPORTED as GAMES_SUPPORTED;
pub use self::guard::{GuardStatus, NetInterface};
pub use self::intake::IntakeItem;
pub use self::power::{PowerStatus, metered, offline, on_battery};
pub use self::proxy::ProxyTestResult;
pub use self::qb::{
    QbDetect, QbImportResult, QbItem, QbSkip, detect as qb_detect_backup,
    resolve_backup as qb_resolve_backup, scan as qb_scan_backup,
};
pub use self::stalled::StalledOffer;
pub(crate) use self::stalled::magnet_for as stalled_magnet;
pub use self::types::{
    MetaFile, Torrent, TorrentDetails, TorrentMetadata, TorrentState, TorrentStats, TransferOptions,
};

/// What a download is for, when the page that adds it knows.
#[derive(Debug, Clone, Copy, Default)]
pub struct Purpose {
    /// The series it is filed under. Without one, the release name decides.
    pub series_id: Option<i64>,
    /// See [`TransferOptions::share`].
    pub share: Option<bool>,
    /// Nobody asked for it by hand.
    pub by: Option<PickedBy>,
}

/// Fallback when settings cannot be read inside a loop.
const DEFAULT_MAX_ACTIVE: u32 = 3;

/// How often what was shared goes to disk. A crash loses no more than this.
const WRITE_SENT: Duration = Duration::from_secs(30);
/// How long a loop with nothing to do rests when nothing is written either. The free space and the settings are looked
/// at again then.
const RESTS: Duration = Duration::from_secs(30);

/// Waits for the next write to the database. Nothing is added, started or stopped without one, so a loop that found
/// nothing to do has nothing to do until then.
pub(crate) async fn rest(written: &mut tokio::sync::watch::Receiver<u64>) {
    let _ = tokio::time::timeout(RESTS, written.changed()).await;
}

/// How long an inbound-connection delta stays visible to the port check (F94, D-56).
const INBOUND_HOUR: Duration = Duration::from_secs(60 * 60);
/// The inbound connections are counted on one of this many seconds.
const INBOUND_EVERY: u32 = 10;

/// Positive jumps in the summed inbound counter. `last_total` follows the counter
/// downward so a later arrival still counts after peers leave.
#[derive(Default)]
struct InboundWindow {
    samples: VecDeque<(Instant, u64)>,
    last_total: u64,
}

impl InboundWindow {
    fn note(&mut self, total: u64, now: Instant) {
        if total > self.last_total {
            self.samples.push_back((now, total - self.last_total));
        }
        self.last_total = total;
        self.prune(now);
    }

    fn prune(&mut self, now: Instant) {
        let Some(cutoff) = now.checked_sub(INBOUND_HOUR) else {
            return;
        };
        while self.samples.front().is_some_and(|(at, _)| *at < cutoff) {
            self.samples.pop_front();
        }
    }

    fn sum(&mut self, now: Instant) -> u64 {
        self.prune(now);
        self.samples.iter().map(|(_, count)| *count).sum()
    }
}

/// `torrents.error` marker for a queued row parked by the disk reserve.
const WAITING_SPACE: &str = "waiting_space";

/// The backend that actually talks to torrents. `Mock` only exists in tests.
#[derive(Clone)]
enum Backend {
    Live(LiveBackend),
    #[cfg(test)]
    Mock(mock::MockBackend),
}

impl Backend {
    async fn inspect(&self, src: &AddSource) -> Result<TorrentMetadata, IpcError> {
        match self {
            Backend::Live(b) => b.inspect(src).await,
            #[cfg(test)]
            Backend::Mock(b) => b.inspect(src).await,
        }
    }

    async fn add(
        &self,
        src: &AddSource,
        meta: &TorrentMetadata,
        output: &Path,
        only_files: Option<Vec<usize>>,
        paused: bool,
    ) -> Result<(), IpcError> {
        match self {
            Backend::Live(b) => b.add(src, meta, output, only_files, paused).await,
            #[cfg(test)]
            Backend::Mock(b) => b.add(src, meta, output, only_files, paused).await,
        }
    }

    async fn pause(&self, infohash: &str) -> Result<(), IpcError> {
        match self {
            Backend::Live(b) => b.pause(infohash).await,
            #[cfg(test)]
            Backend::Mock(b) => b.pause(infohash).await,
        }
    }

    async fn resume(&self, infohash: &str) -> Result<(), IpcError> {
        match self {
            Backend::Live(b) => b.resume(infohash).await,
            #[cfg(test)]
            Backend::Mock(b) => b.resume(infohash).await,
        }
    }

    async fn remove(&self, infohash: &str, delete_files: bool) -> Result<(), IpcError> {
        match self {
            Backend::Live(b) => b.remove(infohash, delete_files).await,
            #[cfg(test)]
            Backend::Mock(b) => b.remove(infohash, delete_files).await,
        }
    }

    async fn set_files(&self, infohash: &str, selected: &[usize]) -> Result<(), IpcError> {
        match self {
            Backend::Live(b) => b.set_files(infohash, selected).await,
            #[cfg(test)]
            Backend::Mock(b) => b.set_files(infohash, selected).await,
        }
    }

    fn restore_limits(&self, limits: Vec<(String, u32)>) {
        match self {
            Backend::Live(b) => b.restore_limits(limits),
            #[cfg(test)]
            Backend::Mock(b) => {
                for (hash, kbps) in limits {
                    b.set_limit(&hash, Some(kbps));
                }
            }
        }
    }

    async fn set_limit(&self, infohash: &str, kbps: Option<u32>) -> Result<(), IpcError> {
        match self {
            Backend::Live(b) => b.set_limit(infohash, kbps).await,
            #[cfg(test)]
            Backend::Mock(b) => {
                b.set_limit(infohash, kbps);
                Ok(())
            }
        }
    }

    async fn stream(
        &self,
        infohash: &str,
        index: usize,
    ) -> Result<Box<dyn arriving::Stream>, IpcError> {
        match self {
            Backend::Live(b) => b.stream(infohash, index).await,
            #[cfg(test)]
            Backend::Mock(_) => Err(IpcError::new("not_found", infohash)),
        }
    }

    /// Which parts of a file are here, both ends 0 to 1.
    fn parts_of(&self, infohash: &str, index: usize) -> Vec<(f64, f64)> {
        match self {
            Backend::Live(b) => b.parts_of(infohash, index),
            #[cfg(test)]
            Backend::Mock(_) => Vec::new(),
        }
    }

    fn details(&self, infohash: &str) -> TorrentDetails {
        match self {
            Backend::Live(b) => b.details(infohash),
            #[cfg(test)]
            Backend::Mock(_) => TorrentDetails::default(),
        }
    }

    fn stats(&self, infohash: &str) -> Option<BackendStats> {
        match self {
            Backend::Live(b) => b.stats(infohash),
            #[cfg(test)]
            Backend::Mock(b) => b.stats(infohash),
        }
    }

    fn is_private(&self, infohash: &str) -> bool {
        match self {
            Backend::Live(b) => b.is_private(infohash),
            #[cfg(test)]
            Backend::Mock(_) => false,
        }
    }

    /// The next `add` of this torrent does not read all of its files first: Enten just did.
    fn trust(&self, infohash: &str, pieces: usize) {
        match self {
            Backend::Live(b) => b.trust(infohash, pieces),
            #[cfg(test)]
            Backend::Mock(_) => {}
        }
    }

    fn blocked_peers(&self) -> u64 {
        match self {
            Backend::Live(b) => b.blocked_peers(),
            #[cfg(test)]
            Backend::Mock(_) => 0,
        }
    }

    fn torrent_file(&self, infohash: &str) -> Option<Vec<u8>> {
        match self {
            Backend::Live(b) => b.torrent_file(infohash),
            #[cfg(test)]
            Backend::Mock(_) => None,
        }
    }

    fn failure(&self, infohash: &str) -> Option<String> {
        match self {
            Backend::Live(b) => b.failure(infohash),
            #[cfg(test)]
            Backend::Mock(_) => None,
        }
    }

    fn inbound_connections(&self) -> u64 {
        match self {
            Backend::Live(b) => b.inbound_connections(),
            #[cfg(test)]
            Backend::Mock(_) => 0,
        }
    }

    fn contains(&self, infohash: &str) -> bool {
        match self {
            Backend::Live(b) => b.contains(infohash),
            #[cfg(test)]
            Backend::Mock(b) => b.contains(infohash),
        }
    }

    fn infohashes(&self) -> Vec<String> {
        match self {
            Backend::Live(b) => b.infohashes(),
            #[cfg(test)]
            Backend::Mock(_) => Vec::new(),
        }
    }

    /// False while the librqbit session could not be opened.
    fn is_open(&self) -> bool {
        match self {
            Backend::Live(b) => b.is_open(),
            #[cfg(test)]
            Backend::Mock(_) => true,
        }
    }

    async fn close_if_adapter_lost(&self) -> bool {
        match self {
            Backend::Live(b) => b.close_if_adapter_lost().await,
            #[cfg(test)]
            Backend::Mock(_) => false,
        }
    }

    fn adapter_changed(&self) -> bool {
        match self {
            Backend::Live(b) => b.adapter_changed(),
            #[cfg(test)]
            Backend::Mock(_) => false,
        }
    }

    async fn apply_listen(
        &self,
        downloads: &Downloads,
        proxy_url: Option<String>,
        blocklist: Option<&Path>,
    ) -> Result<bool, IpcError> {
        match self {
            Backend::Live(b) => b.apply_listen(downloads, proxy_url, blocklist).await,
            #[cfg(test)]
            Backend::Mock(_) => Ok(false),
        }
    }

    async fn apply_blocklist(
        &self,
        downloads: &Downloads,
        path: Option<&Path>,
    ) -> Result<bool, IpcError> {
        match self {
            Backend::Live(b) => b.apply_blocklist(downloads, path).await,
            #[cfg(test)]
            Backend::Mock(_) => Ok(false),
        }
    }

    /// Waits until the download limit has room for this many bytes.
    async fn take_download(&self, bytes: usize) {
        match self {
            Backend::Live(b) => b.take_download(bytes).await,
            #[cfg(test)]
            Backend::Mock(_) => {}
        }
    }

    fn set_rate_limits(&self, downloads: &Downloads) {
        match self {
            Backend::Live(b) => b.set_rate_limits(downloads),
            #[cfg(test)]
            Backend::Mock(_) => {}
        }
    }
}

/// Facade managed by Tauri. Clone-cheap; the stats loop owns a clone.
#[derive(Clone)]
pub struct TorrentEngine {
    backend: Backend,
    app_data: PathBuf,
    /// Serialises queue decisions so two adds cannot both claim the last slot.
    /// ponytail: one global lock. Ceiling: fine for a single user's queue.
    gate: Arc<Mutex<()>>,
    /// F3 open-in-Enten + drop folder state (drop-folder watcher + pending map).
    intake: Arc<intake::Intake>,
    /// Trust flags recorded by search. Shared with `SourceEngine`.
    hints: ReleaseHints,
    /// F93 VPN guard. Lock order is always `gate` then `guard`; never await `gate` while holding it.
    guard: Arc<Mutex<guard::VpnGuard>>,
    /// F96 peer blocklists (cached lists under app data).
    blocklists: Arc<blocklist::BlocklistStore>,
    /// F101 what the power loop applied, so a later poll can undo it.
    power: Arc<parking_lot::Mutex<power::PowerRuntime>>,
    /// Whether the last `enten:disk-guard` tick was relevant (low disk or rows waiting).
    disk_alert: Arc<std::sync::atomic::AtomicBool>,
    /// Downloading + seeding count and summed download bps. The 1 Hz stats tick writes
    /// these; the tray menu reads them instead of querying again.
    tray_active: Arc<AtomicUsize>,
    tray_down_bps: Arc<AtomicU64>,
    /// Ids Pause all actually paused. Resume all wakes these and leaves a torrent the user paused alone.
    /// Lock order: never take `gate` while holding this.
    paused_all: Arc<Mutex<HashSet<i64>>>,
    /// F95 offers. Never take `gate` while holding this.
    stalled: Arc<Mutex<stalled::StalledBook>>,
    /// Session hold. While set, the queue does not fill slots that Pause all freed.
    session_paused_all: Arc<AtomicBool>,
    /// How much of each torrent was shared, ever.
    sent: Arc<sent::SentBook>,
    /// `downloads.autoPriorityNext`, kept here so every queue decision can read it.
    boost: Arc<AtomicBool>,
    /// `downloads.queueOrder`, for the same reason.
    queue_order: Arc<parking_lot::Mutex<QueueOrders>>,
    /// Inbound peer arrivals over the last hour. One lock: the baseline and the window move together.
    inbound: Arc<parking_lot::Mutex<InboundWindow>>,
    /// Library files of filed torrents, for sharing from the library.
    shared: SharedFiles,
    /// One release is filed at a time, so two cannot pick the same name.
    filing: Arc<Mutex<()>>,
    /// Links for a whole series that are being made.
    making: whole::Making,
    /// Downloads that are watched while they arrive (F120).
    phases: arriving::Phases,
    /// Downloads whose video can begin already (F166).
    watchable: Arc<parking_lot::Mutex<HashMap<i64, arriving::Start>>>,
}

impl TorrentEngine {
    /// Starts the librqbit session and prepares the download/staging folders.
    /// The peer proxy and merged blocklist are applied before the first connection.
    /// The app still starts when the session cannot open; `start_network_loops` retries it.
    pub async fn new(
        app_data: PathBuf,
        settings: &Settings,
        hints: ReleaseHints,
        db: &Db,
    ) -> Result<Self, IpcError> {
        disk::ensure_dirs(&app_data)?;
        let shared = SharedFiles::default();
        shared.load(db).await?;
        let blocklists = Arc::new(blocklist::BlocklistStore::new(&app_data));
        let (proxy_url, merged) = net::session_inputs(&blocklists, settings).await?;
        let live = LiveBackend::new(
            &app_data,
            &settings.downloads,
            proxy_url,
            merged.as_deref(),
            shared.clone(),
        )
        .await;
        Ok(Self::with_backend(
            Backend::Live(live),
            app_data,
            hints,
            blocklists,
            settings.downloads.auto_priority_next,
            settings.downloads.queue_order,
            shared,
        ))
    }

    fn with_backend(
        backend: Backend,
        app_data: PathBuf,
        hints: ReleaseHints,
        blocklists: Arc<blocklist::BlocklistStore>,
        boost: bool,
        queue_order: QueueOrders,
        shared: SharedFiles,
    ) -> Self {
        Self {
            backend,
            app_data,
            gate: Arc::new(Mutex::new(())),
            intake: Arc::new(intake::Intake::new()),
            hints,
            guard: Arc::default(),
            blocklists,
            power: Arc::default(),
            disk_alert: Arc::default(),
            tray_active: Arc::default(),
            tray_down_bps: Arc::default(),
            paused_all: Arc::default(),
            session_paused_all: Arc::default(),
            stalled: Arc::default(),
            sent: Arc::default(),
            boost: Arc::new(AtomicBool::new(boost)),
            queue_order: Arc::new(parking_lot::Mutex::new(queue_order)),
            inbound: Arc::default(),
            shared,
            filing: Arc::default(),
            making: whole::Making::default(),
            phases: arriving::Phases::default(),
            watchable: Arc::default(),
        }
    }

    /// Drops session torrents SQLite no longer wants and re-adds rows the session lost.
    /// Called once at startup, after librqbit has loaded its own JSON persistence.
    ///
    /// Re-adding a magnet waits for peers, so the missing rows come back on a background task.
    pub async fn reconcile(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
    ) -> Result<(), IpcError> {
        if !self.backend.is_open() {
            return Ok(());
        }
        // A new session forgot the speed limits of single transfers.
        self.backend.restore_limits(persist::limits(db).await?);
        // Read the session first: `add` writes the row before the session gets the torrent, so
        // every torrent in this list already has its row in the next one.
        let live = self.backend.infohashes();
        let wanted = persist::session_slots(db).await?;
        let wanted_keys: HashSet<String> = wanted
            .iter()
            .map(|row| row.infohash.to_ascii_lowercase())
            .collect();
        for hash in &live {
            let key = hash.to_ascii_lowercase();
            if wanted_keys.contains(&key) {
                continue;
            }
            // A scanned torrent re-enters the session just before its row turns to seeding.
            if let Some(row) = persist::get_by_infohash(db, &key).await?
                && row.state == TorrentState::Scanning
            {
                continue;
            }
            if let Err(e) = self.backend.remove(hash, false).await {
                tracing::warn!(infohash = %hash, error = %e.message, "dropping a session torrent failed");
            }
        }
        let live_keys: HashSet<String> =
            live.iter().map(|hash| hash.to_ascii_lowercase()).collect();
        let missing: Vec<SessionSlot> = wanted
            .into_iter()
            .filter(|row| !live_keys.contains(&row.infohash.to_ascii_lowercase()))
            .collect();
        if !missing.is_empty() {
            let (engine, app, db) = (self.clone(), app.cloned(), db.clone());
            tauri::async_runtime::spawn(async move {
                for row in missing {
                    engine.readd(app.as_ref(), &db, max_active, row).await;
                }
            });
        }
        Ok(())
    }

    /// Puts one row back into the session. The row may have changed since `reconcile` read it.
    async fn readd(&self, app: Option<&AppHandle>, db: &Db, max_active: u32, row: SessionSlot) {
        let torrent = match persist::get(db, row.id).await {
            Ok(current) if state_needs_backend(current.state) => current,
            _ => return,
        };
        let Some(source) = readd_source(&self.app_data, &row.infohash, row.magnet) else {
            tracing::warn!(infohash = %row.infohash, "session is missing a torrent-file add and it cannot be re-added");
            return;
        };
        if let Err(e) = self
            .rejoin(app, db, max_active, &source, &torrent, true)
            .await
        {
            tracing::warn!(infohash = %row.infohash, error = %e.message, "re-adding a torrent failed");
            // A library file that is gone or changed: this one cannot be shared any more.
            if self.shared.holds(&row.infohash)
                && let Err(e) = self.stop_sharing(app, db, row.id).await
            {
                tracing::warn!(infohash = %row.infohash, error = %e.message, "ending a share failed");
            }
        }
    }

    /// Hands a saved torrent back to the session and brings it in line with its row.
    async fn rejoin(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        source: &AddSource,
        torrent: &Torrent,
        block_start: bool,
    ) -> Result<Torrent, IpcError> {
        let paused = !matches!(
            torrent.state,
            TorrentState::Downloading | TorrentState::Seeding
        ) || self.start_is_held(block_start).await;
        self.add_saved(source, torrent, Path::new(&torrent.save_path), paused)
            .await?;
        self.settle_added(
            app,
            db,
            max_active,
            torrent.id,
            &torrent.infohash,
            block_start,
        )
        .await
    }

    /// Adds a torrent that already has a row to the session, with the files that row selected.
    async fn add_saved(
        &self,
        source: &AddSource,
        torrent: &Torrent,
        output: &Path,
        paused: bool,
    ) -> Result<(), IpcError> {
        // Sharing a finished torrent never downloads again what the library lost or the user deleted since.
        let here = self
            .shared
            .here(&torrent.infohash)
            .filter(|_| torrent.completed_at.is_some());
        // Named even when it is every file: a magnet can carry a selection of its own.
        let only_files = (!torrent.files.is_empty()).then(|| {
            torrent
                .files
                .iter()
                .filter(|f| f.selected)
                .map(|f| f.index as usize)
                .filter(|index| here.as_ref().is_none_or(|here| here.contains(index)))
                .collect()
        });
        let meta = TorrentMetadata {
            infohash: torrent.infohash.clone(),
            name: torrent.name.clone(),
            total_bytes: torrent.size_bytes.unwrap_or(0),
            files: torrent.files.clone(),
            private: false,
        };
        self.backend
            .add(source, &meta, output, only_files, paused)
            .await
    }

    /// True while nothing new may start. `block_start` is `downloads.guardBlockStart`.
    async fn start_is_held(&self, block_start: bool) -> bool {
        (block_start && self.guard.lock().await.is_holding())
            || self.power_paused()
            || self.pause_all_status()
    }

    /// Brings a torrent the session just received in line with its row. Fetching a magnet's
    /// metadata takes a while, and the row can be paused, removed or held during that time.
    async fn settle_added(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        id: i64,
        infohash: &str,
        block_start: bool,
    ) -> Result<Torrent, IpcError> {
        let _gate = self.gate.lock().await;
        let row = match persist::get(db, id).await {
            Ok(row) => row,
            Err(e) => {
                let _ = self.backend.remove(infohash, false).await;
                return Err(e);
            }
        };
        match row.state {
            TorrentState::Downloading | TorrentState::Seeding => {
                // Pause all is not checked: it turns the rows it covers to paused.
                let guarded = block_start && self.guard.lock().await.is_holding();
                if self.power_paused() {
                    self.backend.pause(infohash).await?;
                    self.power.lock().held.insert(id);
                } else if guarded {
                    self.backend.pause(infohash).await?;
                    self.guard.lock().await.remember_held(id);
                } else {
                    self.backend.resume(infohash).await?;
                }
                // The newcomer can change what's next of its series.
                self.promote_locked(app, db, max_active).await?;
                persist::get(db, id).await
            }
            TorrentState::Paused => {
                self.backend.pause(infohash).await?;
                Ok(row)
            }
            TorrentState::Queued => {
                self.backend.pause(infohash).await?;
                self.promote_locked(app, db, max_active).await?;
                persist::get(db, id).await
            }
            _ => Ok(row),
        }
    }

    /// Pushes settings into the running session: rate limits immediately (scaled while the
    /// power loop is throttling), a new session when the port, UPnP, DHT, peer limit, bind interface, peer
    /// proxy or blocklist changed, and the active-download cap by pausing the newest extras
    /// or starting queued ones.
    pub async fn apply_settings(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
    ) -> Result<(), IpcError> {
        let downloads = &settings.downloads;
        self.boost
            .store(downloads.auto_priority_next, Ordering::Relaxed);
        self.set_queue_order(downloads.queue_order);
        let (proxy_url, merged) = net::session_inputs(&self.blocklists, settings).await?;
        let restarted = self
            .backend
            .apply_listen(downloads, proxy_url, merged.as_deref())
            .await?;
        self.apply_rates(settings);
        self.stop_unwanted(app, db, downloads).await?;
        if restarted {
            self.reconcile(app, db, downloads.max_active.get()).await?;
            self.reapply_holds(db).await;
        }
        let max_active = downloads.max_active.get();
        let _gate = self.gate.lock().await;
        self.demote_locked(app, db, max_active).await?;
        self.promote_locked(app, db, max_active).await?;
        Ok(())
    }

    /// Metadata-only inspect (librqbit list-only). Writes no payload and persists nothing.
    /// What the source says of a release, for the Safety Check.
    pub(crate) fn hint(&self, infohash: &str, trusted: bool, remake: bool) {
        self.hints.record(infohash, trusted, remake);
    }

    pub async fn inspect(
        &self,
        magnet: Option<String>,
        torrent_path: Option<String>,
    ) -> Result<TorrentMetadata, IpcError> {
        let source = AddSource::from_args(magnet, torrent_path)?;
        if let AddSource::Magnet(m) = &source {
            magnet::validate_magnet(m)?;
        }
        self.backend.inspect(&source).await
    }

    /// Adds a torrent: runs pre-download Safety Check, persists it, then either starts it or queues it.
    #[allow(clippy::too_many_arguments)]
    pub async fn add(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        magnet: Option<String>,
        torrent_path: Option<String>,
        file_indexes: Option<Vec<usize>>,
        purpose: Purpose,
    ) -> Result<Torrent, IpcError> {
        let (mode, safety_cfg, storage, block_start) = match app {
            Some(app) => {
                let store = app
                    .try_state::<SettingsStore>()
                    .ok_or_else(|| IpcError::new("settings_io", "settings are not loaded"))?;
                let settings = store.get().await?;
                (
                    // What a rule fetches is of the mode of its series, whichever one is open.
                    match purpose.series_id.filter(|_| purpose.by.is_some()) {
                        Some(series) => persist::mode_of_series(db, series).await?,
                        None => settings.mode,
                    },
                    settings.safety.clone(),
                    settings.storage.clone(),
                    settings.downloads.guard_block_start,
                )
            }
            // Unit tests call add without a Tauri app. A live window always has one.
            // The smallest legal reserve keeps tests off the 15 GB default, which a nearly full dev disk fails.
            None => (
                match purpose.series_id {
                    Some(series) => persist::mode_of_series(db, series).await?,
                    None => Mode::Anime,
                },
                default_safety(),
                Storage {
                    reserve_gb: 5,
                    ..Storage::default()
                },
                true,
            ),
        };
        let safety_cfg = if purpose.by.is_some() {
            safety_cfg.unattended()
        } else {
            safety_cfg
        };
        let source = AddSource::from_args(magnet, torrent_path)?;
        if let AddSource::Magnet(m) = &source {
            let hash = magnet::infohash_from_magnet(m)?;
            if let Some(existing) = persist::get_by_infohash(db, &hash).await? {
                return reuse_existing(self, app, db, max_active, &source, existing, block_start)
                    .await;
            }
        }
        let mut meta = self.backend.inspect(&source).await?;

        // Policy and file selection do not take the queue lock. The lock only
        // covers the slot count and the insert, so a metadata fetch or a scan
        // event cannot stall pause and promotion.
        let trust = self.hints.get(&meta.infohash);
        let mut report = safety::evaluate(&meta, mode, safety_cfg.level, trust);
        // By hand it can be fetched again. The confirm dialog said that it was held back before.
        safety::recall(db, &safety_cfg, &mut report, purpose.by.is_some()).await?;
        report.blocked |= purpose.by.is_some() && report.has_program();
        if let Some(app) = app {
            let _ = app.emit("enten:safety-status", &report);
        }
        // A file list narrows the policy selection. It does not waive a strict block. With every file kept out there is
        // nothing left to fetch.
        let has_none = !report.files.is_empty() && report.files.iter().all(|file| !file.selected);
        if report.blocked || has_none {
            let _ = safety::record_decisions(db, &meta.infohash, None, &report.files, |decision| {
                decision == safety::PreDecision::Block
            })
            .await;
            return Err(IpcError::new(
                "safety_blocked",
                "torrent blocked by Safety Check",
            ));
        }

        let effective_indexes = apply_selection(&mut meta, &report, file_indexes.as_deref());
        let needed = MetaFile::selected_bytes(&meta.files);
        // Preflight on: a short disk is a hard `disk_reserve` error. Off: the torrent waits for space.
        let waiting_space = match disk::check_space(&self.app_data, needed, &storage) {
            Ok(()) => false,
            Err(e) if e.code == "disk_reserve" && !storage.preflight => true,
            Err(e) => return Err(e),
        };
        let save_path = disk::quarantine_dir(&self.app_data, &meta.infohash);

        let (id, paused) = {
            let _gate = self.gate.lock().await;
            // A dropped VPN (guardBlockStart) or a power pause must not start anything new.
            let hold_start = self.start_is_held(block_start).await;
            if let Some(existing) = persist::get_by_infohash(db, &meta.infohash).await? {
                drop(_gate);
                return reuse_existing(self, app, db, max_active, &source, existing, block_start)
                    .await;
            }
            let active = persist::count_active(db).await?;
            let (state, paused, queue_pos) = if !waiting_space && !hold_start && active < max_active
            {
                (TorrentState::Downloading, false, None)
            } else {
                (
                    TorrentState::Queued,
                    true,
                    Some(persist::next_queue_pos(db).await?),
                )
            };
            let magnet_str = match &source {
                AddSource::Magnet(m) => Some(m.as_str()),
                AddSource::TorrentFile(_) => None,
            };
            let save_path_str = save_path.to_string_lossy();
            let id = persist::insert(
                db,
                &meta,
                magnet_str,
                save_path_str.as_ref(),
                state,
                queue_pos,
                mode.as_str(),
            )
            .await?;
            persist::insert_files(db, id, &meta.files).await?;
            persist::set_purpose(db, id, purpose).await?;
            safety::save_file_decisions(db, id, &report.files).await?;
            // A .torrent add has no magnet to come back from: keep the file, so a restart can re-add it.
            if let AddSource::TorrentFile(path) = &source
                && let Err(e) = qb::store_torrent_copy(&self.app_data, &meta.infohash, path)
            {
                tracing::warn!(infohash = %meta.infohash, error = %e.message, "could not keep a copy of the torrent file");
            }
            if waiting_space {
                persist::update_state(db, id, state, Some(WAITING_SPACE.to_owned())).await?;
            }
            (id, paused)
        };

        let _ = safety::record_decisions(db, &meta.infohash, Some(id), &report.files, |decision| {
            decision != safety::PreDecision::Allow
        })
        .await;

        if let Err(e) = self
            .backend
            .add(&source, &meta, &save_path, effective_indexes, paused)
            .await
        {
            let _gate = self.gate.lock().await;
            let _ = persist::remove(db, id).await;
            let _ = self.promote_locked(app, db, max_active).await;
            return Err(e);
        }
        // Sharing it later, or after a restart, then needs no peer to send the file list again.
        if let Some(bytes) = self.backend.torrent_file(&meta.infohash)
            && let Err(e) = qb::store_torrent_bytes(&self.app_data, &meta.infohash, &bytes)
        {
            tracing::warn!(infohash = %meta.infohash, error = %e.message, "could not keep the torrent file of a magnet");
        }

        let torrent = self
            .settle_added(app, db, max_active, id, &meta.infohash, block_start)
            .await?;
        self.emit_event(app, &torrent, placed_kind(&torrent));
        Ok(torrent)
    }

    pub async fn list(&self, db: &Db, mode: Option<Mode>) -> Result<Vec<Torrent>, IpcError> {
        persist::list(db, mode.map(Mode::as_str)).await
    }

    /// Active transfer count + aggregate download bps written by the stats tick (F97).
    pub fn tray_rates(&self) -> (usize, u64) {
        (
            self.tray_active.load(Ordering::Relaxed),
            self.tray_down_bps.load(Ordering::Relaxed),
        )
    }

    /// Tray phrase for the VPN guard. `enabled` is the cached kill-switch + bind flag.
    pub async fn guard_tray_label(&self, enabled: bool) -> &'static str {
        if !enabled {
            return "VPN guard · off";
        }
        let guard = self.guard.lock().await;
        if guard.is_holding() {
            "VPN guard · holding"
        } else if guard.link_up() {
            "VPN guard · up"
        } else {
            "VPN guard · down"
        }
    }

    /// The download limit counts for everything that arrives: direct downloads take their share of it here.
    pub(crate) async fn take_download(&self, bytes: usize) {
        self.backend.take_download(bytes).await;
    }

    /// True while metadata, the queue, a download, or a safety scan still has work.
    pub async fn queue_busy(&self, db: &Db) -> Result<bool, IpcError> {
        persist::has_busy_queue(db).await
    }

    pub async fn pause(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        id: i64,
    ) -> Result<Torrent, IpcError> {
        let _gate = self.gate.lock().await;
        let current = persist::get(db, id).await?;
        let live = matches!(
            current.state,
            TorrentState::Downloading | TorrentState::Seeding
        );
        let torrent = self
            .mark_paused(app, db, id, &current.infohash, live)
            .await?;
        self.promote_locked(app, db, max_active).await?;
        Ok(torrent)
    }

    /// Pauses every downloading or seeding torrent and does not fill the freed slots.
    /// Returns whether anything was live, including when a single row failed to pause.
    pub async fn pause_active(&self, app: Option<&AppHandle>, db: &Db) -> Result<bool, IpcError> {
        let _gate = self.gate.lock().await;
        let active = persist::list_active(db).await?;
        if active.is_empty() {
            return Ok(false);
        }
        for t in active {
            if let Err(e) = self.mark_paused(app, db, t.id, &t.infohash, true).await {
                tracing::warn!(id = t.id, error = %e.message, "pause active failed");
            }
        }
        Ok(true)
    }

    /// True while Pause all is holding the session.
    pub fn pause_all_status(&self) -> bool {
        self.session_paused_all.load(Ordering::Relaxed)
    }

    /// Pauses every downloading or seeding torrent, remembers those ids, and holds the queue.
    /// A second call keeps the remembered set and stays held.
    pub async fn pause_all(&self, app: Option<&AppHandle>, db: &Db) -> Result<(), IpcError> {
        {
            // The hold starts under `gate`, so nothing can start between the pauses and the hold.
            let _gate = self.gate.lock().await;
            let active = persist::list_active(db).await?;
            self.session_paused_all.store(true, Ordering::Relaxed);
            for t in active {
                if let Err(e) = self.mark_paused(app, db, t.id, &t.infohash, true).await {
                    tracing::warn!(id = t.id, error = %e.message, "pause all failed");
                } else {
                    self.paused_all.lock().await.insert(t.id);
                }
            }
        }
        self.emit_pause_all(app, true);
        Ok(())
    }

    /// The tray item: Pause all while anything runs, otherwise Resume all. Uses the same hold as
    /// the Downloads page, so either side can undo the other.
    pub async fn toggle_pause_all(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
    ) -> Result<(), IpcError> {
        if !persist::list_active(db).await?.is_empty() {
            return self.pause_all(app, db).await;
        }
        if self.pause_all_status() {
            return self.resume_all(app, db, max_active).await;
        }
        // No hold: every row was paused one by one, or by when-done.
        for id in self.paused_or_queued_ids(db).await? {
            if let Err(e) = self.resume(app, db, max_active, id).await {
                tracing::warn!(id, error = %e.message, "tray resume failed");
            }
        }
        Ok(())
    }

    /// Resumes ids Pause all remembered. An empty set while the hold is on resumes paused and queued
    /// rows (the tray fallback). A second call with the hold already clear does nothing.
    pub async fn resume_all(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
    ) -> Result<(), IpcError> {
        let owned = self.paused_ids().await;
        let session = self.pause_all_status();
        if owned.is_empty() && !session {
            self.emit_pause_all(app, false);
            return Ok(());
        }
        let targets = if owned.is_empty() {
            self.paused_or_queued_ids(db).await?
        } else {
            owned.clone()
        };
        let mut failed = HashSet::new();
        for id in &targets {
            let Ok(current) = persist::get(db, *id).await else {
                continue;
            };
            if !matches!(current.state, TorrentState::Paused | TorrentState::Queued) {
                continue;
            }
            if let Err(e) = self.resume(app, db, max_active, *id).await {
                tracing::warn!(id = *id, error = %e.message, "resume all failed");
                failed.insert(*id);
            }
        }
        {
            let mut set = self.paused_all.lock().await;
            if owned.is_empty() {
                for id in &failed {
                    set.insert(*id);
                }
            } else {
                for id in &owned {
                    if !failed.contains(id) {
                        set.remove(id);
                    }
                }
            }
            let paused = !set.is_empty();
            self.session_paused_all.store(paused, Ordering::Relaxed);
            self.emit_pause_all(app, paused);
        }
        // Slots that emptied during the hold have nobody else to fill them.
        let _gate = self.gate.lock().await;
        self.promote_locked(app, db, max_active).await
    }

    pub async fn resume(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        id: i64,
    ) -> Result<Torrent, IpcError> {
        let _gate = self.gate.lock().await;
        let current = persist::get(db, id).await?;
        // Moving a file needs no network, so the VPN guard has no say.
        if filed::is_unfiled(current.state, current.error.as_deref()) {
            return self.refile_locked(app, db, &current).await;
        }
        if self.guard.lock().await.is_holding() {
            return Err(IpcError::new(
                "guard_holding",
                "the VPN guard is holding transfers until the bound interface is back",
            ));
        }
        match current.state {
            TorrentState::Paused | TorrentState::Queued => {}
            // Already running, or past the point where a slot means anything.
            TorrentState::Metadata
            | TorrentState::Downloading
            | TorrentState::Seeding
            | TorrentState::Scanning
            | TorrentState::Completed => return Ok(current),
            // A failed Safety Check took the torrent out of the session: nothing to queue.
            TorrentState::Error if !self.backend.contains(&current.infohash) => {
                return Err(IpcError::new(
                    "not_found",
                    "this torrent stopped with an error and is no longer in the session",
                ));
            }
            TorrentState::Error => {}
        }
        // Only a torrent that finished and passed Safety Check has a completion time.
        if current.state == TorrentState::Paused && current.completed_at.is_some() {
            return self.resume_seed(app, db, &current).await;
        }
        let active = persist::count_active(db).await?;
        if active < max_active && !self.power_paused() {
            self.backend.resume(&current.infohash).await?;
            persist::move_to(db, id, TorrentState::Downloading, None).await?;
        } else {
            // No free slot: keep it paused in the backend and park it in the queue.
            let pos = persist::next_queue_pos(db).await?;
            persist::move_to(db, id, TorrentState::Queued, Some(pos)).await?;
        }
        self.promote_locked(app, db, max_active).await?;
        let torrent = persist::get(db, id).await?;
        self.emit_event(app, &torrent, placed_kind(&torrent));
        Ok(torrent)
    }

    /// Caller holds `gate`. Puts a paused seed back to seeding. It takes no download slot. The hours of its goal count
    /// from now, and so does the ratio when it was reached, so a seed that stopped at its goal can run again.
    async fn resume_seed(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        current: &Torrent,
    ) -> Result<Torrent, IpcError> {
        self.note_again(db, &current.infohash).await?;
        if self.power_paused() {
            // The power loop starts it when it lifts its own pause.
            self.power.lock().held.insert(current.id);
        } else {
            self.backend.resume(&current.infohash).await?;
        }
        persist::set_seeding(db, current.id, current.done_bytes, &current.save_path).await?;
        let torrent = persist::get(db, current.id).await?;
        self.emit_event(app, &torrent, "state");
        Ok(torrent)
    }

    pub async fn remove(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        id: i64,
        delete_files: bool,
    ) -> Result<(), IpcError> {
        let _gate = self.gate.lock().await;
        let current = persist::get(db, id).await?;
        self.forget_held(id).await;
        self.sent.forget(&current.infohash);
        // Best-effort: the torrent may already be gone from the backend.
        self.phases.set(id, arriving::Phase::Gone);
        self.watchable.lock().remove(&id);
        crate::player::watch::removed(db, &current).await;
        let _ = self.backend.remove(&current.infohash, delete_files).await;
        // The session has let go of it, so its row goes too, whatever fails on the way: a row that stayed would be
        // added again at the next start, and downloaded from zero.
        let files = if delete_files {
            self.delete_brought(app, db, &current).await
        } else {
            Ok(())
        };
        let _ = tokio::fs::remove_dir_all(disk::rest_dir(&self.app_data, &current.infohash)).await;
        qb::remove_torrent_copy(&self.app_data, &current.infohash);
        persist::remove(db, id).await?;
        self.shared.load(db).await?;
        self.promote_locked(app, db, max_active).await?;
        self.emit_event(app, &current, "state");
        files
    }

    /// Deletes what a torrent that is removed brought: its files in the library, and what Enten keeps for it.
    async fn delete_brought(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        torrent: &Torrent,
    ) -> Result<(), IpcError> {
        let library = async {
            if !self.only_fetches_lost(db, torrent).await? {
                self.stop_links_with(app, db, torrent.id).await?;
                let brought = library::Brought::ByTorrent(torrent.id);
                library::delete_files(app, db, &self.app_data, brought).await?;
            }
            Ok(())
        };
        let library = library.await;
        disk::remove_files(&self.app_data, &torrent.infohash).await;
        library
    }

    /// Takes a new queue order at once. The line follows it on the next settle.
    pub fn set_queue_order(&self, orders: QueueOrders) {
        *self.queue_order.lock() = orders;
    }

    /// The modes these torrents belong to.
    pub async fn modes_of(&self, db: &Db, ids: &[i64]) -> Result<Vec<Mode>, IpcError> {
        persist::modes_of(db, ids).await
    }

    /// Puts queued torrents in the order the user gave them. The ones that moved stay there:
    /// neither boost nor a priority moves them again.
    pub async fn reorder(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        ids: Vec<i64>,
    ) -> Result<Vec<Torrent>, IpcError> {
        let _gate = self.gate.lock().await;
        let before = self.line_locked(db, &[]).await?.1.line;
        let given: HashSet<i64> = ids.iter().copied().collect();
        let mut in_order = ids.into_iter().filter(|id| before.contains(id));
        // The other mode waits in the same line. Its rows keep their places.
        let after: Vec<i64> = before
            .iter()
            .map(|id| match given.contains(id) {
                true => in_order.next().unwrap_or(*id),
                false => *id,
            })
            .collect();
        persist::set_queue_order(db, &after).await?;
        persist::set_hand_placed(db, &boost::moved_by_hand(&before, &after)).await?;
        self.promote_locked(app, db, max_active).await?;
        persist::list(db, None).await
    }

    /// Starts a queued or paused torrent right away. With every slot taken, the least wanted download
    /// goes back to the front of the line.
    pub async fn start_now(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        id: i64,
    ) -> Result<Torrent, IpcError> {
        {
            let _gate = self.gate.lock().await;
            let current = persist::get(db, id).await?;
            let waits = matches!(current.state, TorrentState::Paused | TorrentState::Queued)
                && current.completed_at.is_none();
            if waits {
                persist::set_hand_placed(db, &[id]).await?;
            }
            if waits
                && !self.start_is_held(true).await
                && persist::count_active(db).await? >= max_active
            {
                let (rows, _) = self.line_locked(db, &[]).await?;
                if let Some(row) = boost::first_to_yield(&rows, self.boost.load(Ordering::Relaxed))
                {
                    self.yield_slot_locked(app, db, row.id, &row.infohash)
                        .await?;
                }
            }
        }
        self.resume(app, db, max_active, id).await
    }

    /// Saves the options of one transfer and applies them: the limit at once, the priority to the line.
    pub async fn set_options(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        id: i64,
        options: TransferOptions,
    ) -> Result<Torrent, IpcError> {
        let options = TransferOptions {
            limit_kbps: options.limit_kbps.filter(|kbps| *kbps > 0),
            ..options
        };
        let _gate = self.gate.lock().await;
        let current = persist::get(db, id).await?;
        if options.limit_kbps != current.options.limit_kbps {
            // The session counts from 0 after it.
            self.keep_sent(db, &current.infohash).await?;
            self.backend
                .set_limit(&current.infohash, options.limit_kbps)
                .await?;
            self.counted_stats(&current.infohash, current.uploaded_bytes);
        }
        persist::set_options(db, id, options).await?;
        self.promote_locked(app, db, max_active).await?;
        drop(_gate);
        self.follow_share_option(app, db, &current).await?;
        let torrent = persist::get(db, id).await?;
        self.emit_event(app, &torrent, "state");
        Ok(torrent)
    }

    /// What to show for "Open the quarantine folder": its first entry, so the file manager opens inside it,
    /// or the folder itself while nothing is waiting.
    pub fn quarantine_folder(&self) -> PathBuf {
        let root = disk::quarantine_root(&self.app_data);
        disk::first_entry(&root).unwrap_or(root)
    }

    /// Pieces, peers and trackers for the detail sheet.
    pub async fn details(
        &self,
        db: &Db,
        id: i64,
        level: SafetyLevel,
    ) -> Result<TorrentDetails, IpcError> {
        let torrent = persist::get(db, id).await?;
        let magnet = persist::magnet(db, id).await?.filter(|m| !m.is_empty());
        let staged = disk::completed_root(&self.app_data).join(&torrent.infohash);
        let saved = PathBuf::from(&torrent.save_path);
        let quarantine = disk::quarantine_dir(&self.app_data, &torrent.infohash);
        let folder = [staged, saved]
            .into_iter()
            .find(|dir| *dir != quarantine && dir.is_dir())
            .filter(|_| torrent.completed_at.is_some())
            .map(|dir| disk::first_entry(&dir).unwrap_or(dir))
            .map(|dir| dir.to_string_lossy().into_owned());
        let folder = library::first_file(db, id).await?.or(folder);
        Ok(TorrentDetails {
            magnet: magnet
                .unwrap_or_else(|| filed::magnet_of(&torrent.infohash, &torrent.name, &[])),
            folder,
            here: self.files_here(db, &torrent).await?,
            refused: again::refused(&torrent, persist::torrent_mode(db, id).await?, level),
            ..self.backend.details(&torrent.infohash)
        })
    }

    /// For a torrent that has not finished. [`Self::choose_files`] is what a tick in the list does.
    async fn set_files(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        id: i64,
        selected: Vec<usize>,
    ) -> Result<Torrent, IpcError> {
        let _gate = self.gate.lock().await;
        let current = persist::get(db, id).await?;
        self.backend.set_files(&current.infohash, &selected).await?;
        persist::set_files_selected(db, id, &selected).await?;
        // Another video can be the first one now.
        self.watchable.lock().remove(&id);
        let torrent = persist::get(db, id).await?;
        self.emit_event(app, &torrent, "state");
        Ok(torrent)
    }

    /// Emits `enten:torrent-stats` once a second while any torrent is active, and hands finished ones
    /// to the Safety Check and the library.
    ///
    /// Rows left in `scanning` resume on a separate task. Awaiting them here
    /// would hold the first stats ticks until every resumed Defender pass finished.
    pub fn start_stats_loop(&self, app: AppHandle, db: Db) {
        let resume = self.clone();
        let (resume_app, resume_db) = (app.clone(), db.clone());
        tauri::async_runtime::spawn(async move {
            if let Err(e) = resume.resume_safety_scans(&resume_app, &resume_db).await {
                tracing::warn!(error = %e.message, "safety scan resume failed");
            }
            resume.adopt_completed(Some(&resume_app), &resume_db).await;
        });

        let engine = self.clone();
        tauri::async_runtime::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(1));
            interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
            let mut written = Instant::now();
            let mut seconds = 0;
            let mut news = db.written();
            loop {
                interval.tick().await;
                if quiet::leaves_out(&mut seconds) {
                    continue;
                }
                // Before the reads: what is written while they run is news for the next turn.
                news.borrow_and_update();
                // It walks every peer of every torrent, and the answer is read as "in the last hour".
                if seconds.is_multiple_of(INBOUND_EVERY) {
                    engine.sample_inbound();
                }
                if written.elapsed() >= WRITE_SENT {
                    written = Instant::now();
                    if let Err(e) = engine.write_sent(&db).await {
                        tracing::warn!(error = %e.message, "keeping how much was shared failed");
                    }
                }
                engine.retire_swaps(&app, &db).await;
                let active = match persist::list_active(&db).await {
                    Ok(active) => active,
                    Err(e) => {
                        tracing::warn!(error = %e.message, "reading the active torrents failed");
                        continue;
                    }
                };
                let mut idle = active.is_empty();
                if let Err(e) = engine.tick(&app, &db, &active).await {
                    tracing::warn!(error = %e.message, "torrent stats tick failed");
                    idle = false;
                }
                if let Err(e) = engine.housekeeping_tick(&app, &db, &active).await {
                    tracing::warn!(error = %e.message, "disk / seeding tick failed");
                    idle = false;
                }
                // Nothing downloads or is shared, nothing waits for room, and no swap is on its way.
                if idle
                    && !engine.disk_alert.load(Ordering::Relaxed)
                    && engine.no_swap_waits().await
                {
                    rest(&mut news).await;
                }
            }
        });
    }

    /// Folds the current inbound total into the one-hour window and returns that window.
    fn sample_inbound(&self) -> u64 {
        let total = self.backend.inbound_connections();
        let mut window = self.inbound.lock();
        let now = Instant::now();
        window.note(total, now);
        window.sum(now)
    }

    /// Peers that connected to us in the last hour. Does not sample.
    pub fn inbound_peers_last_hour(&self) -> u64 {
        self.inbound.lock().sum(Instant::now())
    }

    async fn tick(&self, app: &AppHandle, db: &Db, active: &[ActiveRef]) -> Result<(), IpcError> {
        if active.is_empty() {
            self.publish_tray(0, 0);
            return Ok(());
        }
        let mut items = Vec::new();
        let mut finished = Vec::new();
        let mut stall_samples = Vec::new();
        let mut down_bps = 0u64;
        for t in active {
            let Some(stats) = self.counted_stats(&t.infohash, t.uploaded_bytes) else {
                continue;
            };
            down_bps = down_bps.saturating_add(stats.download_bps.max(0) as u64);
            if stats.finished && t.state == TorrentState::Downloading {
                finished.push((t.id, stats.total_bytes));
            } else if t.state == TorrentState::Downloading {
                stall_samples.push((t.id, stats.progress_bytes, stats.seeds));
            }
            let watchable = t.state == TorrentState::Downloading
                && self.is_watchable(db, t.id, stats.progress_bytes).await;
            items.push(TorrentStats {
                watchable,
                ..stats_item(t.id, t.state, stats)
            });
        }
        self.publish_tray(active.len(), down_bps);
        if !items.is_empty() && library_events_allowed(app) {
            let _ = app.emit("enten:torrent-stats", StatsEvent { items: &items });
        }
        if !finished.is_empty() {
            let max_active = max_active(app).await;
            let _gate = self.gate.lock().await;
            for (id, total) in finished {
                let torrent = persist::get(db, id).await?;
                if torrent.state != TorrentState::Downloading {
                    continue;
                }
                self.complete(app, db, &torrent, total).await?;
            }
            self.promote_locked(Some(app), db, max_active).await?;
        }
        self.observe_stalls(app, db, &stall_samples).await;
        Ok(())
    }

    /// Runs post-download Safety Check (magic bytes + OS scan) on a torrent's
    /// quarantined files. On pass, files them in the library, emits `enten:download-completed` and
    /// the row becomes `seeding` when it is shared, else `completed`. On fail the row goes to `error` as
    /// `safety: <reason>` or `safety: <reason>: <file>`, and as `filing: <reason>` when the files could not be moved.
    pub async fn scan_torrent(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        torrent_id: i64,
        safety_cfg: &Safety,
    ) -> Result<SafetyReport, IpcError> {
        let torrent = persist::get(db, torrent_id).await?;
        let mode = persist::torrent_mode(db, torrent_id).await?;
        let picked = persist::picked_by(db, torrent_id).await?;
        let unattended = picked.map(|_| safety_cfg.unattended());
        let safety_cfg = unattended.as_ref().unwrap_or(safety_cfg);
        if matches!(
            torrent.state,
            TorrentState::Metadata
                | TorrentState::Queued
                | TorrentState::Downloading
                | TorrentState::Paused
                | TorrentState::Seeding
        ) {
            return Err(IpcError::new(
                "safety_busy",
                "torrent is not ready for a safety scan",
            ));
        }
        let Some(root) = download_files_dir(&self.app_data, &torrent.infohash).or_else(|| {
            let saved = PathBuf::from(&torrent.save_path);
            (saved.is_dir() || self.shared.holds(&torrent.infohash)).then_some(saved)
        }) else {
            if torrent.state == TorrentState::Completed {
                return Ok(safety::passed_report(
                    &torrent.infohash,
                    mode,
                    safety_cfg.level,
                ));
            }
            return Err(IpcError::new(
                "safety_missing",
                "downloaded files are not on disk",
            ));
        };
        let already_completed = torrent.state == TorrentState::Completed;
        let to_check = self.unfiled(db, &torrent, &root).await?;
        let (fail_reason, report) = if to_check.is_empty() {
            let report = safety::passed_report(&torrent.infohash, mode, safety_cfg.level);
            (None, report)
        } else {
            let target = safety::ScanTarget {
                infohash: &torrent.infohash,
                name: &torrent.name,
                torrent_id: Some(torrent.id),
                files: &to_check,
                // An import from qBittorrent stays where it is.
                is_fetched: root.starts_with(&self.app_data),
            };
            safety::scan_files(db, &target, &root, mode, safety_cfg).await?
        };

        if let Some(app) = app {
            let _ = app.emit("enten:safety-status", &report);
        }

        match fail_reason {
            None if already_completed => {}
            None => {
                // A scan takes a while, and so does a copy to another drive. The user may have removed or changed
                // the torrent meanwhile.
                let torrent = persist::get(db, torrent.id).await?;
                // An import stays where qBittorrent had it.
                let filed = if root.starts_with(&self.app_data) {
                    match self.file_torrent(app, db, &torrent, &root, false).await {
                        Ok(filed) => filed,
                        Err(e) => {
                            persist::get(db, torrent.id).await?;
                            tracing::warn!(id = torrent.id, error = %e.message, "filing a download failed");
                            let error = Some(format!("filing: {}", e.message));
                            persist::update_state(db, torrent.id, TorrentState::Error, error)
                                .await?;
                            let row = persist::get(db, torrent.id).await?;
                            self.emit_event(app, &row, "error");
                            return Ok(report);
                        }
                    }
                } else {
                    let linked = self.link_import(app, db, &torrent).await;
                    linked.unwrap_or_else(|e| {
                        tracing::warn!(id = torrent.id, error = %e.message, "listing an import in the library failed");
                        Filed::default()
                    })
                };
                crate::player::watch::filed(app, db, &torrent, &root).await;
                crate::reader::arriving::filed(app, db, &torrent).await;
                self.phases.set(torrent.id, arriving::Phase::Filed);
                let done = if let Some(whole) = persist::whole_again(db, torrent.id).await? {
                    whole
                } else if torrent.done_bytes > 0 {
                    torrent.done_bytes
                } else {
                    torrent.size_bytes.unwrap_or(0)
                };
                let settings = match app {
                    Some(app) => net::load_settings(app).await,
                    None => None,
                };
                let downloads = settings.as_ref().map(|settings| &settings.downloads);
                let torrent = persist::get(db, torrent.id).await?;
                self.keep_or_drop_leftovers(
                    &torrent.infohash,
                    Self::wants_share(&torrent, downloads),
                );
                if !self.start_seeding(db, &torrent, done, downloads).await {
                    persist::set_completed(db, torrent.id, done).await?;
                }
                persist::get(db, torrent.id).await?;
                if let Some(app) = app {
                    // Only now is it known which chapters are shared.
                    crate::library::volumes_came(app, db, filed.unit_ids.clone());
                    let _ = app.emit(
                        "enten:download-completed",
                        json!({ "id": torrent.id, "seriesId": filed.series_id, "unitIds": filed.unit_ids }),
                    );
                    crate::desktop::notify_finished(app, &torrent.name, filed.series_id).await;
                }
            }
            Some(reason) => {
                // A sibling that passed stays in quarantine with the one that failed.
                let error = format!("safety: {reason}");
                persist::update_state(db, torrent.id, TorrentState::Error, Some(error)).await?;
                self.phases.set(torrent.id, arriving::Phase::Failed(reason));
            }
        }

        if let Some(app) = app {
            crate::rules::arrived(app, picked.is_some());
        }
        let done = persist::get(db, torrent.id).await?;
        self.emit_event(
            app,
            &done,
            if report.blocked { "error" } else { "completed" },
        );
        Ok(report)
    }

    /// The torrent leaves the session while its files are scanned and filed. The row stays
    /// `scanning` until the scan passes, so a crash or a failed scan cannot look finished;
    /// `scan_torrent` then re-adds it to seed (F103) or marks it `completed`.
    /// The scan itself runs in the background so the stats loop does not wait
    /// on Defender.
    async fn complete(
        &self,
        app: &AppHandle,
        db: &Db,
        torrent: &Torrent,
        total: i64,
    ) -> Result<(), IpcError> {
        self.leave_session(Some(app), db, torrent, total).await?;
        let engine = self.clone();
        let (app, db, id) = (app.clone(), db.clone(), torrent.id);
        tauri::async_runtime::spawn(async move {
            engine.scan_or_fail(&app, &db, id).await;
        });
        Ok(())
    }

    async fn leave_session(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        torrent: &Torrent,
        total: i64,
    ) -> Result<(), IpcError> {
        persist::set_scanning(db, torrent.id, total).await?;
        // Before it leaves the session: whoever reads it goes on with the file itself.
        self.phases.set(torrent.id, arriving::Phase::Checking);
        self.keep_sent(db, &torrent.infohash).await?;
        let _ = self.backend.remove(&torrent.infohash, false).await;
        if let Ok(updated) = persist::get(db, torrent.id).await {
            self.emit_event(app, &updated, "state");
        }
        Ok(())
    }

    /// Runs the Safety Check with the saved settings. One that could not run fails the torrent.
    async fn scan_or_fail(&self, app: &AppHandle, db: &Db, id: i64) {
        let safety_cfg = safety_settings(app).await;
        if let Err(e) = self.scan_torrent(Some(app), db, id, &safety_cfg).await {
            tracing::warn!(id, error = %e.message, "safety scan failed");
            let error = Some(format!("safety: {}", e.message));
            let _ = persist::update_state(db, id, TorrentState::Error, error).await;
            self.phases.set(id, arriving::Phase::Failed(e.message));
        }
    }

    /// Re-runs Safety Check for rows left in `scanning` by a crash or a restart.
    async fn resume_safety_scans(&self, app: &AppHandle, db: &Db) -> Result<(), IpcError> {
        for id in persist::ids_in_state(db, TorrentState::Scanning).await? {
            self.scan_or_fail(app, db, id).await;
        }
        Ok(())
    }

    fn publish_tray(&self, active: usize, down_bps: u64) {
        let was = (
            self.tray_active.swap(active, Ordering::Relaxed),
            self.tray_down_bps.swap(down_bps, Ordering::Relaxed),
        );
        if was != (active, down_bps) {
            crate::desktop::menu_changed();
        }
    }

    /// Pauses in the backend. A row the session does not hold has nothing running to pause.
    async fn pause_if_live(&self, infohash: &str) -> Result<(), IpcError> {
        match self.backend.pause(infohash).await {
            Err(e) if e.code == "not_found" => Ok(()),
            other => other,
        }
    }

    /// Caller holds `gate`. Marks the row paused. Does not promote a queued torrent into the slot.
    async fn mark_paused(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        id: i64,
        infohash: &str,
        live: bool,
    ) -> Result<Torrent, IpcError> {
        // A guard- or power-held torrent is already paused in the backend.
        let held = self.forget_held(id).await;
        self.save_progress(db, id, infohash).await?;
        if live && !held {
            self.pause_if_live(infohash).await?;
        }
        persist::move_to(db, id, TorrentState::Paused, None).await?;
        let torrent = persist::get(db, id).await?;
        self.emit_event(app, &torrent, "state");
        Ok(torrent)
    }

    /// A row that stops has no stats of its own any more: from here on it shows this number.
    async fn save_progress(&self, db: &Db, id: i64, infohash: &str) -> Result<(), IpcError> {
        self.keep_sent(db, infohash).await?;
        match self.backend.stats(infohash) {
            Some(stats) if !stats.checking => {
                persist::set_done_bytes(db, id, stats.progress_bytes).await
            }
            _ => Ok(()),
        }
    }

    /// Caller holds `gate`. Stops a download and puts it back at the front of the line.
    async fn yield_slot_locked(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        id: i64,
        infohash: &str,
    ) -> Result<(), IpcError> {
        self.save_progress(db, id, infohash).await?;
        self.pause_if_live(infohash).await?;
        let pos = persist::front_queue_pos(db).await?;
        if let Err(e) = persist::move_to(db, id, TorrentState::Queued, Some(pos)).await {
            let _ = self.backend.resume(infohash).await;
            return Err(e);
        }
        let torrent = persist::get(db, id).await?;
        self.emit_event(app, &torrent, "queued");
        Ok(())
    }

    /// Caller holds `gate`. Everything downloading or waiting, and where it should be.
    /// `failed` are rows that could not start just now.
    async fn line_locked(&self, db: &Db, failed: &[i64]) -> Result<(Vec<LineRow>, Plan), IpcError> {
        let mut rows = persist::line_rows(db).await?;
        for row in &mut rows {
            row.can_start &= !failed.contains(&row.id);
            if row.state == TorrentState::Downloading
                && let Some(stats) = self.backend.stats(&row.infohash)
                && !stats.checking
                && stats.total_bytes > 0
            {
                row.fraction = stats.progress_bytes as f64 / stats.total_bytes as f64;
            }
        }
        let plan = Plan::new(
            &rows,
            self.boost.load(Ordering::Relaxed),
            *self.queue_order.lock(),
        );
        Ok((rows, plan))
    }

    /// Caller holds `gate`. Saves the order boost and priorities ask for, so the line the user sees is
    /// the line that runs.
    async fn settle_line_locked(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        failed: &[i64],
    ) -> Result<(Vec<LineRow>, Plan), IpcError> {
        let (rows, plan) = self.line_locked(db, failed).await?;
        let mut line: Vec<(Option<i64>, i64)> = rows
            .iter()
            .filter(|row| row.state == TorrentState::Queued)
            .map(|row| (row.queue_pos, row.id))
            .collect();
        line.sort_unstable();
        let moved = !line.iter().map(|(_, id)| id).eq(&plan.line);
        if moved {
            persist::set_queue_order(db, &plan.line).await?;
        }
        let changed = rows
            .iter()
            .find(|row| row.boosted != plan.boosted.contains(&row.id))
            .map(|row| row.id);
        if changed.is_some() {
            let boosted: Vec<i64> = plan.boosted.iter().copied().collect();
            persist::set_boosted(db, &boosted).await?;
        }
        if let Some(id) = changed.or(plan.line.first().copied().filter(|_| moved)) {
            self.emit_event(app, &persist::get(db, id).await?, "queued");
        }
        Ok((rows, plan))
    }

    /// Puts downloads back in line until the active count fits `max_active`: the least wanted first.
    /// Caller holds `gate`.
    async fn demote_locked(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
    ) -> Result<(), IpcError> {
        loop {
            let (rows, _) = self.line_locked(db, &[]).await?;
            if downloading(&rows) <= max_active {
                return Ok(());
            }
            let Some(row) = boost::first_to_yield(&rows, self.boost.load(Ordering::Relaxed)) else {
                return Ok(());
            };
            self.yield_slot_locked(app, db, row.id, &row.infohash)
                .await?;
        }
    }

    /// Puts the line in order, then starts queued torrents in the free download slots, front first.
    /// What's next or high in priority also takes the slot of a download that is neither (F82, F166).
    /// Caller holds `gate` — this is the same lock `add` uses for the slot decision.
    /// A row the session cannot start stays queued and does not block the ones behind it.
    async fn promote_locked(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
    ) -> Result<(), IpcError> {
        // No new starts while the VPN guard holds or the power loop has paused everything.
        let held = self.start_is_held(true).await;
        let mut skip = Vec::new();
        loop {
            let (rows, plan) = self.settle_line_locked(app, db, &skip).await?;
            if held {
                break;
            }
            let row = |id: i64| rows.iter().find(|row| row.id == id);
            if downloading(&rows) >= max_active {
                let Some(running) = plan.yields.and_then(row) else {
                    break;
                };
                self.yield_slot_locked(app, db, running.id, &running.infohash)
                    .await?;
                continue;
            }
            // `can_start` leaves out what waits for disk space and what failed to start above.
            let mut waiting = plan.line.iter().filter_map(|id| row(*id));
            let Some(next) = waiting.find(|row| row.can_start) else {
                break;
            };
            if let Err(e) = self.backend.resume(&next.infohash).await {
                tracing::warn!(id = next.id, error = %e.message, "starting a queued torrent failed");
                skip.push(next.id);
                continue;
            }
            persist::move_to(db, next.id, TorrentState::Downloading, None).await?;
            let torrent = persist::get(db, next.id).await?;
            self.emit_event(app, &torrent, "state");
        }
        Ok(())
    }

    async fn paused_ids(&self) -> Vec<i64> {
        let set = self.paused_all.lock().await;
        let mut ids: Vec<i64> = set.iter().copied().collect();
        ids.sort_unstable();
        ids
    }

    async fn paused_or_queued_ids(&self, db: &Db) -> Result<Vec<i64>, IpcError> {
        let mut ids = persist::ids_in_state(db, TorrentState::Paused).await?;
        ids.extend(persist::ids_in_state(db, TorrentState::Queued).await?);
        ids.sort_unstable();
        Ok(ids)
    }

    fn emit_pause_all(&self, app: Option<&AppHandle>, paused: bool) {
        if let Some(app) = app
            && library_events_allowed(app)
        {
            let _ = app.emit("enten:pause-all", json!({ "paused": paused }));
        }
    }

    fn emit_event(&self, app: Option<&AppHandle>, torrent: &Torrent, kind: &str) {
        if let Some(app) = app
            && library_events_allowed(app)
        {
            let _ = app.emit(
                "enten:torrent-event",
                TorrentEvent {
                    id: torrent.id,
                    kind,
                    torrent,
                },
            );
        }
    }

    /// For tests of what is around the engine.
    #[cfg(test)]
    pub fn quiet(app_data: PathBuf) -> Self {
        Self::with_mock(mock::MockBackend::default(), app_data)
    }

    /// Every file of a download is there, with these bytes in it, and the Safety Check runs.
    #[cfg(test)]
    pub(crate) async fn finish(&self, db: &Db, id: i64, bytes: &[u8]) {
        let row = persist::get(db, id).await.unwrap();
        let folder = disk::quarantine_dir(&self.app_data, &row.infohash);
        for file in row.files.iter().filter(|file| file.selected) {
            let path = folder.join(&file.path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, bytes).unwrap();
        }
        persist::set_scanning(db, id, 10).await.unwrap();
        let checks = Safety {
            level: SafetyLevel::Off,
            scan_enabled: false,
            ..default_safety()
        };
        self.scan_torrent(None, db, id, &checks).await.unwrap();
    }

    #[cfg(test)]
    pub(crate) fn with_mock(mock: mock::MockBackend, app_data: PathBuf) -> Self {
        let blocklists = Arc::new(blocklist::BlocklistStore::new(&app_data));
        Self::with_backend(
            Backend::Mock(mock),
            app_data,
            ReleaseHints::new(),
            blocklists,
            true,
            QueueOrders::default(),
            SharedFiles::default(),
        )
    }
}

/// What a saved torrent can be added from again: the copy under `torrents/<infohash>.torrent`, which needs no
/// peers, else its magnet.
fn readd_source(app_data: &Path, infohash: &str, magnet: Option<String>) -> Option<AddSource> {
    let copy = qb::torrent_copy_path(app_data, infohash);
    if copy.is_file() {
        return Some(AddSource::TorrentFile(copy));
    }
    magnet
        .filter(|value| !value.is_empty())
        .map(AddSource::Magnet)
}

/// Download slots in use.
fn downloading(rows: &[LineRow]) -> u32 {
    rows.iter()
        .filter(|row| row.state == TorrentState::Downloading)
        .count() as u32
}

fn download_files_dir(app_data: &Path, infohash: &str) -> Option<PathBuf> {
    let quarantine = disk::quarantine_dir(app_data, infohash);
    if quarantine.exists() {
        return Some(quarantine);
    }
    let completed = disk::completed_root(app_data).join(infohash);
    completed.exists().then_some(completed)
}

fn default_safety() -> Safety {
    Safety {
        level: SafetyLevel::Balanced,
        scan_enabled: true,
        blocklist_urls: Vec::new(),
        mark_of_the_web: true,
        hash_list: true,
    }
}

async fn safety_settings(app: &AppHandle) -> Safety {
    match net::load_settings(app).await {
        Some(settings) => settings.safety.clone(),
        None => default_safety(),
    }
}

/// `downloads.maxActive`, for code no command handed it to.
async fn max_active(app: &AppHandle) -> u32 {
    net::load_settings(app)
        .await
        .map_or(DEFAULT_MAX_ACTIVE, |settings| {
            settings.downloads.max_active.get()
        })
}

async fn reuse_existing(
    engine: &TorrentEngine,
    app: Option<&AppHandle>,
    db: &Db,
    max_active: u32,
    source: &AddSource,
    existing: Torrent,
    block_start: bool,
) -> Result<Torrent, IpcError> {
    if engine.backend.contains(&existing.infohash) || !state_needs_backend(existing.state) {
        return Ok(existing);
    }
    engine
        .rejoin(app, db, max_active, source, &existing, block_start)
        .await
}

/// The kind of `enten:torrent-event` for a torrent that was just given its place.
fn placed_kind(torrent: &Torrent) -> &'static str {
    if torrent.state == TorrentState::Queued {
        "queued"
    } else {
        "state"
    }
}

fn state_needs_backend(state: TorrentState) -> bool {
    matches!(
        state,
        TorrentState::Downloading
            | TorrentState::Queued
            | TorrentState::Paused
            | TorrentState::Seeding
    )
}

fn apply_selection(
    meta: &mut TorrentMetadata,
    report: &SafetyReport,
    file_indexes: Option<&[usize]>,
) -> Option<Vec<usize>> {
    let allowed: HashSet<u32> = report
        .files
        .iter()
        .filter(|f| f.selected && f.decision != safety::PreDecision::Block)
        .map(|f| f.index)
        .collect();
    let narrowed = file_indexes.map(|indexes| {
        indexes
            .iter()
            .copied()
            .filter(|index| allowed.contains(&(*index as u32)))
            .collect::<HashSet<usize>>()
    });
    let mut chosen = Vec::new();
    for f in &mut meta.files {
        let policy_ok = allowed.contains(&f.index);
        f.selected = match &narrowed {
            Some(wanted) => policy_ok && wanted.contains(&(f.index as usize)),
            None => policy_ok,
        };
        if f.selected {
            chosen.push(f.index as usize);
        }
    }
    Some(chosen)
}

/// `enten:torrent-stats`.
#[derive(Clone, Serialize)]
struct StatsEvent<'a> {
    items: &'a [TorrentStats],
}

/// `enten:torrent-event`.
#[derive(Clone, Serialize)]
struct TorrentEvent<'a> {
    id: i64,
    kind: &'a str,
    torrent: &'a Torrent,
}

fn stats_item(id: i64, state: TorrentState, stats: BackendStats) -> TorrentStats {
    let done_fraction = if stats.total_bytes > 0 {
        (stats.progress_bytes as f64 / stats.total_bytes as f64).clamp(0.0, 1.0)
    } else {
        0.0
    };
    let remaining = stats.total_bytes - stats.progress_bytes;
    let eta_secs = if stats.download_bps > 0 && remaining > 0 {
        Some(remaining / stats.download_bps)
    } else {
        None
    };
    TorrentStats {
        id,
        state,
        progress_bytes: stats.progress_bytes,
        total_bytes: stats.total_bytes,
        uploaded_bytes: stats.uploaded_bytes,
        done_fraction,
        download_bps: stats.download_bps,
        upload_bps: stats.upload_bps,
        peers: stats.peers,
        seeds: stats.seeds,
        eta_secs,
        file_progress: stats.file_progress,
        watchable: false,
    }
}

#[cfg(test)]
mod tests {
    use super::mock::MockBackend;
    use super::types::AddSource;
    use super::*;
    use crate::db;

    const MAX_ONE: u32 = 1;
    const MAX_THREE: u32 = 3;

    fn magnet_for(infohash: &str) -> String {
        format!("magnet:?xt=urn:btih:{infohash}")
    }

    fn meta(infohash: &str, files: &[(&str, i64)]) -> TorrentMetadata {
        let total = files.iter().map(|(_, size)| *size).sum();
        TorrentMetadata {
            infohash: infohash.to_string(),
            name: format!("torrent-{infohash}"),
            total_bytes: total,
            files: files
                .iter()
                .enumerate()
                .map(|(index, (path, size))| MetaFile {
                    index: index as u32,
                    path: (*path).to_string(),
                    size_bytes: *size,
                    selected: true,
                })
                .collect(),
            private: false,
        }
    }

    async fn temp() -> (Db, tempfile::TempDir) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        (db, dir)
    }

    fn engine_with(mock: MockBackend, dir: &tempfile::TempDir) -> TorrentEngine {
        TorrentEngine::with_mock(mock, dir.path().to_path_buf())
    }

    #[tokio::test]
    async fn inspect_returns_files_and_downloads_nothing() {
        let (db, dir) = temp().await;
        let mock = MockBackend::default();
        let infohash = "abcdef0123456789abcdef0123456789abcdef01";
        let magnet = magnet_for(infohash);
        mock.add_fixture(
            &AddSource::Magnet(magnet.clone()),
            meta(infohash, &[("a.mkv", 1024), ("b.mkv", 2048)]),
        );
        let engine = engine_with(mock, &dir);

        let md = engine.inspect(Some(magnet), None).await.unwrap();
        assert_eq!(md.infohash, infohash);
        assert_eq!(md.files.len(), 2);
        assert_eq!(md.total_bytes, 3072);

        // Metadata-only: nothing is persisted and nothing is downloading.
        assert!(engine.list(&db, None).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn add_pause_resume_and_queue_with_max_active_one() {
        let (db, dir) = temp().await;
        let mock = MockBackend::default();
        let ih_a = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
        let ih_b = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
        let mag_a = magnet_for(ih_a);
        let mag_b = magnet_for(ih_b);
        mock.add_fixture(
            &AddSource::Magnet(mag_a.clone()),
            meta(ih_a, &[("a.mkv", 4096)]),
        );
        mock.add_fixture(
            &AddSource::Magnet(mag_b.clone()),
            meta(ih_b, &[("b.mkv", 4096)]),
        );
        let engine = engine_with(mock.clone(), &dir);

        // First add fills the single slot; second is queued.
        let a = engine
            .add(
                None,
                &db,
                MAX_ONE,
                Some(mag_a),
                None,
                None,
                Purpose::default(),
            )
            .await
            .unwrap();
        assert_eq!(a.state, TorrentState::Downloading);
        let b = engine
            .add(
                None,
                &db,
                MAX_ONE,
                Some(mag_b),
                None,
                None,
                Purpose::default(),
            )
            .await
            .unwrap();
        assert_eq!(b.state, TorrentState::Queued);
        assert_eq!(b.queue_pos, Some(0));

        // Pausing A frees the slot; B is promoted and started in the backend.
        let a = engine.pause(None, &db, MAX_ONE, a.id).await.unwrap();
        assert_eq!(a.state, TorrentState::Paused);
        assert_eq!(mock.is_paused(ih_a), Some(true));
        let b_after = engine
            .list(&db, None)
            .await
            .unwrap()
            .into_iter()
            .find(|t| t.infohash == ih_b)
            .unwrap();
        assert_eq!(b_after.state, TorrentState::Downloading);
        assert_eq!(mock.is_paused(ih_b), Some(false));

        // Resuming A while B holds the only slot parks A back in the queue.
        let a = engine.resume(None, &db, MAX_ONE, a.id).await.unwrap();
        assert_eq!(a.state, TorrentState::Queued);
        assert_eq!(mock.is_paused(ih_a), Some(true));
    }

    fn kill_switch_on(bind: &str) -> Downloads {
        serde_json::from_value(json!({
            "maxActive": 3, "seedRatio": 1.0, "seedHours": 48, "upnp": true,
            "bindInterface": bind, "killSwitch": true,
        }))
        .expect("downloads literal")
    }

    #[tokio::test]
    async fn guard_hold_rejects_resume_and_queues_new_adds() {
        let (db, dir) = temp().await;
        let mock = MockBackend::default();
        let (ih_a, ih_b) = (
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        );
        let (mag_a, mag_b) = (magnet_for(ih_a), magnet_for(ih_b));
        mock.add_fixture(
            &AddSource::Magnet(mag_a.clone()),
            meta(ih_a, &[("a.mkv", 10)]),
        );
        mock.add_fixture(
            &AddSource::Magnet(mag_b.clone()),
            meta(ih_b, &[("b.mkv", 10)]),
        );
        let engine = engine_with(mock, &dir);

        let a = engine
            .add(
                None,
                &db,
                MAX_THREE,
                Some(mag_a),
                None,
                None,
                Purpose::default(),
            )
            .await
            .unwrap();
        assert_eq!(a.state, TorrentState::Downloading);
        // The bound interface drops: the guard flips to holding.
        let flipped = engine
            .guard
            .lock()
            .await
            .observe(&kill_switch_on("wg0"), false);
        assert_eq!(flipped, Some(true));

        let err = engine.resume(None, &db, MAX_THREE, a.id).await.unwrap_err();
        assert_eq!(err.code, "guard_holding");
        let b = engine
            .add(
                None,
                &db,
                MAX_THREE,
                Some(mag_b),
                None,
                None,
                Purpose::default(),
            )
            .await
            .unwrap();
        assert_eq!(b.state, TorrentState::Queued);
    }

    #[tokio::test]
    async fn power_pause_blocks_promotion_until_restored() {
        let (db, dir) = temp().await;
        let mock = MockBackend::default();
        let ih = "cccccccccccccccccccccccccccccccccccccccc";
        let mag = magnet_for(ih);
        mock.add_fixture(&AddSource::Magnet(mag.clone()), meta(ih, &[("c.mkv", 10)]));
        let engine = engine_with(mock.clone(), &dir);

        engine.power.lock().applied = power::AppliedPower::Pause;
        let t = engine
            .add(
                None,
                &db,
                MAX_THREE,
                Some(mag),
                None,
                None,
                Purpose::default(),
            )
            .await
            .unwrap();
        assert_eq!(t.state, TorrentState::Queued);
        assert_eq!(mock.is_paused(ih), Some(true));

        {
            let _gate = engine.gate.lock().await;
            engine.promote_locked(None, &db, MAX_THREE).await.unwrap();
        }
        assert_eq!(
            persist::get(&db, t.id).await.unwrap().state,
            TorrentState::Queued
        );

        engine.power.lock().applied = power::AppliedPower::None;
        {
            let _gate = engine.gate.lock().await;
            engine.promote_locked(None, &db, MAX_THREE).await.unwrap();
        }
        assert_eq!(
            persist::get(&db, t.id).await.unwrap().state,
            TorrentState::Downloading
        );
        assert_eq!(mock.is_paused(ih), Some(false));
    }

    #[tokio::test]
    async fn a_paused_half_hour_stops_what_runs_and_start_now_does_not_get_past_it() {
        let (db, _dir, mock, engine, rows) = added(1, "a").await;
        let (id, infohash) = (rows[0].id, rows[0].infohash.as_str());
        let mut settings = crate::settings::Settings::fresh();
        settings
            .bandwidth
            .insert("week".into(), "p".repeat(336).into());
        let status = engine.power_step(None, &db, &settings).await;
        assert_eq!(status.reason, Some(power::PowerReason::Week));
        assert_eq!(mock.is_paused(infohash), Some(true));

        let _ = engine.start_now(None, &db, MAX_THREE, id).await;
        engine.power_step(None, &db, &settings).await;
        assert_eq!(mock.is_paused(infohash), Some(true));

        settings
            .bandwidth
            .insert("week".into(), "s".repeat(336).into());
        let status = engine.power_step(None, &db, &settings).await;
        assert_eq!(
            (status.cap_kbps, status.cap_up_kbps),
            (Some(1024), Some(256))
        );
        assert_eq!(mock.is_paused(infohash), Some(false));
        assert_eq!(state_of(&db, &rows[0]).await, TorrentState::Downloading);
    }

    #[tokio::test]
    async fn add_rejects_a_torrent_the_disk_reserve_cannot_hold() {
        let (db, dir) = temp().await;
        let mock = MockBackend::default();
        let ih = "dddddddddddddddddddddddddddddddddddddddd";
        let mag = magnet_for(ih);
        // 1 PiB cannot fit on any test volume.
        mock.add_fixture(
            &AddSource::Magnet(mag.clone()),
            meta(ih, &[("huge.mkv", 1 << 50)]),
        );
        let engine = engine_with(mock, &dir);

        let err = engine
            .add(
                None,
                &db,
                MAX_THREE,
                Some(mag),
                None,
                None,
                Purpose::default(),
            )
            .await
            .unwrap_err();
        assert_eq!(err.code, "disk_reserve");
        assert!(engine.list(&db, None).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn a_remove_that_fails_on_the_way_does_not_leave_its_row() {
        let (db, dir) = temp().await;
        let mock = MockBackend::default();
        let hash = "3333333333333333333333333333333333333333";
        let magnet = magnet_for(hash);
        mock.add_fixture(
            &AddSource::Magnet(magnet.clone()),
            meta(hash, &[("a.mkv", 10)]),
        );
        let engine = engine_with(mock.clone(), &dir);
        let purpose = Purpose::default();
        let added = engine.add(None, &db, MAX_THREE, Some(magnet), None, None, purpose);
        let row = added.await.unwrap();
        // The question about who shares its files cannot be answered.
        let broken = sqlx::query("ALTER TABLE shared_files RENAME TO elsewhere");
        db.execute(crate::db::Priority::User, broken).await.unwrap();

        let removed = engine.remove(None, &db, MAX_THREE, row.id, true).await;
        assert!(removed.is_err());
        // The session has let go of it. With its row, the next start would add it and download it again.
        assert_eq!(mock.removals(), vec![(hash.to_string(), true)]);
        assert_eq!(
            persist::get(&db, row.id).await.unwrap_err().code,
            "not_found"
        );
    }

    #[tokio::test]
    async fn remove_forwards_delete_files_flag_both_ways() {
        let (db, dir) = temp().await;
        let mock = MockBackend::default();
        let ih_keep = "1111111111111111111111111111111111111111";
        let ih_wipe = "2222222222222222222222222222222222222222";
        let mag_keep = magnet_for(ih_keep);
        let mag_wipe = magnet_for(ih_wipe);
        mock.add_fixture(
            &AddSource::Magnet(mag_keep.clone()),
            meta(ih_keep, &[("k.mkv", 10)]),
        );
        mock.add_fixture(
            &AddSource::Magnet(mag_wipe.clone()),
            meta(ih_wipe, &[("w.mkv", 10)]),
        );
        let engine = engine_with(mock.clone(), &dir);

        let keep = engine
            .add(
                None,
                &db,
                MAX_THREE,
                Some(mag_keep),
                None,
                None,
                Purpose::default(),
            )
            .await
            .unwrap();
        let wipe = engine
            .add(
                None,
                &db,
                MAX_THREE,
                Some(mag_wipe),
                None,
                None,
                Purpose::default(),
            )
            .await
            .unwrap();

        engine
            .remove(None, &db, MAX_THREE, keep.id, false)
            .await
            .unwrap();
        engine
            .remove(None, &db, MAX_THREE, wipe.id, true)
            .await
            .unwrap();

        assert_eq!(
            mock.removals(),
            vec![(ih_keep.to_string(), false), (ih_wipe.to_string(), true)]
        );
        assert!(engine.list(&db, None).await.unwrap().is_empty());
    }

    /// Adds one 10-byte torrent per letter. The first `max` start, the rest queue.
    async fn added(
        max: u32,
        letters: &str,
    ) -> (
        Db,
        tempfile::TempDir,
        MockBackend,
        TorrentEngine,
        Vec<Torrent>,
    ) {
        let (db, dir) = temp().await;
        let mock = MockBackend::default();
        let engine = engine_with(mock.clone(), &dir);
        let mut rows = Vec::new();
        for letter in letters.chars() {
            let ih = letter.to_string().repeat(40);
            let magnet = magnet_for(&ih);
            mock.add_fixture(
                &AddSource::Magnet(magnet.clone()),
                meta(&ih, &[("x.mkv", 10)]),
            );
            rows.push(
                engine
                    .add(None, &db, max, Some(magnet), None, None, Purpose::default())
                    .await
                    .unwrap(),
            );
        }
        (db, dir, mock, engine, rows)
    }

    /// A Matroska header, so the type check passes.
    const MKV: &[u8] = &[0x1A, 0x45, 0xDF, 0xA3, 1, 2, 3, 4, 5, 6];

    fn unscanned() -> Safety {
        Safety {
            scan_enabled: false,
            ..default_safety()
        }
    }

    /// The files of `row` are complete: they are in quarantine, and the Safety Check runs.
    async fn arrive(engine: &TorrentEngine, db: &Db, row: &Torrent, dir: &tempfile::TempDir) {
        let folder = disk::quarantine_dir(dir.path(), &row.infohash);
        for file in &row.files {
            let path = folder.join(&file.path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, MKV).unwrap();
        }
        persist::set_scanning(db, row.id, 10).await.unwrap();
        engine
            .scan_torrent(None, db, row.id, &unscanned())
            .await
            .unwrap();
    }

    async fn new_series(db: &Db, title: &str) -> i64 {
        let query = sqlx::query(
            "INSERT INTO series (mode, title_romaji, created_at, updated_at) VALUES ('anime', ?1, 0, 0)",
        )
        .bind(title.to_string());
        db.execute(crate::db::Priority::User, query)
            .await
            .unwrap()
            .last_insert_rowid()
    }

    /// One torrent with these files, got for `series`.
    async fn added_for(
        series: &str,
        name: &str,
        files: &[(&str, i64)],
    ) -> (Db, tempfile::TempDir, MockBackend, TorrentEngine, Torrent) {
        let (db, dir) = temp().await;
        let mock = MockBackend::default();
        let engine = engine_with(mock.clone(), &dir);
        let ih = "c".repeat(40);
        let magnet = magnet_for(&ih);
        let fixture = TorrentMetadata {
            name: name.into(),
            ..meta(&ih, files)
        };
        mock.add_fixture(&AddSource::Magnet(magnet.clone()), fixture);
        let purpose = Purpose {
            series_id: Some(new_series(&db, series).await),
            ..Purpose::default()
        };
        let row = engine
            .add(None, &db, 3, Some(magnet), None, None, purpose)
            .await
            .unwrap();
        (db, dir, mock, engine, row)
    }

    #[tokio::test]
    async fn a_finished_torrent_is_filed_under_its_series_and_not_shared() {
        let (db, dir, mock, engine, row) = added_for(
            "Frieren",
            "[Kira] Sousou no Frieren - 01-02 (1080p)",
            &[("Frieren - 01.mkv", 10), ("Frieren - 02.mkv", 10)],
        )
        .await;
        mock.remove(&row.infohash, false).await.unwrap();
        arrive(&engine, &db, &row, &dir).await;

        let season = dir.path().join("Anime/Frieren/Season 01");
        assert!(season.join("Frieren - S01E01 [Kira][1080p].mkv").is_file());
        assert!(season.join("Frieren - S01E02 [Kira][1080p].mkv").is_file());
        assert_eq!(state_of(&db, &row).await, TorrentState::Completed);
        assert!(!mock.contains(&row.infohash), "sharing is off");
        assert!(!disk::quarantine_dir(dir.path(), &row.infohash).exists());
        assert!(engine.shared.holds(&row.infohash));
        let (status, units, bytes): (String, i64, i64) =
            sqlx::query_as("SELECT list_status, on_disk_units, on_disk_bytes FROM library_items")
                .fetch_one(&db.reader)
                .await
                .unwrap();
        assert_eq!((status.as_str(), units, bytes), ("current", 2, 20));
        let folder = engine
            .details(&db, row.id, SafetyLevel::Balanced)
            .await
            .unwrap()
            .folder
            .unwrap();
        assert!(folder.ends_with("Frieren - S01E01 [Kira][1080p].mkv"));
    }

    /// The info file of somebody else's library, with a series of its own. The ones who share it still need its piece.
    #[tokio::test]
    async fn an_info_file_inside_a_torrent_does_not_reach_the_library() {
        for shared in [false, true] {
            let files = [("Frieren - 01.mkv", 10), (".enten/series.json", 10)];
            let (db, dir, mock, engine, row) = added_for("Frieren", "Frieren - 01", &files).await;
            mock.remove(&row.infohash, false).await.unwrap();
            let series = sqlx::query_scalar("SELECT id FROM series")
                .fetch_one(&db.reader)
                .await
                .unwrap();
            persist::set_purpose(
                &db,
                row.id,
                Purpose {
                    series_id: Some(series),
                    share: Some(shared),
                    ..Default::default()
                },
            )
            .await
            .unwrap();
            arrive(&engine, &db, &row, &dir).await;

            let expected = if shared {
                TorrentState::Seeding
            } else {
                TorrentState::Completed
            };
            assert_eq!(state_of(&db, &row).await, expected);
            assert_eq!(mock.contains(&row.infohash), shared);
            let home = dir.path().join("Anime/Frieren");
            assert!(home.join("Season 01").is_dir());
            for folder in [home.clone(), home.join("Season 01")] {
                assert!(!folder.join(".enten").exists());
            }
            let paths: Vec<String> = sqlx::query_scalar("SELECT path FROM files")
                .fetch_all(&db.reader)
                .await
                .unwrap();
            assert_eq!(paths.len(), 1, "{paths:?}");
            let rest = disk::rest_dir(dir.path(), &row.infohash);
            assert_eq!(rest.join(".enten/series.json").is_file(), shared);
        }
    }

    /// What qBittorrent had joins the library where it lies, whether it was whole or finishes here.
    #[tokio::test]
    async fn an_import_with_a_series_is_listed_and_never_moved() {
        let (db, dir, mock, engine, row) = added_for(
            "Frieren",
            "[Kira] Sousou no Frieren - 01-02 (1080p)",
            &[
                ("S1/Frieren - 01.mkv", 10),
                ("S1/Frieren - 02.mkv", 10),
                ("info.nfo", 3),
            ],
        )
        .await;
        let mine = dir.path().join("mine");
        std::fs::create_dir_all(mine.join("S1")).unwrap();
        for (path, size) in [
            ("S1/Frieren - 01.mkv", 10),
            ("S1/Frieren - 02.mkv", 10),
            ("info.nfo", 3),
        ] {
            std::fs::write(mine.join(path), vec![7u8; size]).unwrap();
        }
        let _ = std::fs::remove_dir_all(disk::quarantine_dir(dir.path(), &row.infohash));
        let query =
            sqlx::query("UPDATE torrents SET save_path = ?1, done_bytes = 23, size_bytes = 23")
                .bind(mine.to_string_lossy().into_owned());
        db.execute(crate::db::Priority::User, query).await.unwrap();
        mock.remove(&row.infohash, false).await.unwrap();

        // While it downloads, a file can be there in full size and still be full of holes.
        let running = persist::get(&db, row.id).await.unwrap();
        assert_eq!(running.state, TorrentState::Downloading);
        let nothing = engine.link_import(None, &db, &running).await.unwrap();
        assert_eq!(nothing, Filed::default());

        persist::update_state(&db, row.id, TorrentState::Paused, None)
            .await
            .unwrap();
        let whole = persist::get(&db, row.id).await.unwrap();
        let linked = engine.link_import(None, &db, &whole).await.unwrap();
        assert_eq!(linked.unit_ids.len(), 2);
        // Asking twice changes nothing.
        engine.link_import(None, &db, &whole).await.unwrap();

        assert!(mine.join("S1/Frieren - 01.mkv").is_file());
        assert!(!dir.path().join("Anime").exists());
        let files: Vec<(String, Option<f64>, bool)> = sqlx::query_as(
            "SELECT f.origin, u.number, f.torrent_file_id IS NOT NULL FROM files f LEFT JOIN units u ON u.id = f.unit_id ORDER BY u.number IS NULL, u.number",
        )
        .fetch_all(&db.reader)
        .await
        .unwrap();
        let import = |number| ("import".to_string(), number, true);
        // Every file of it has a row, or sharing would look for the rest somewhere else.
        assert_eq!(files, [import(Some(1.0)), import(Some(2.0)), import(None)]);
        assert!(engine.shared.holds(&row.infohash));
        let shelf: (i64, i64) =
            sqlx::query_as("SELECT on_disk_units, on_disk_bytes FROM library_items")
                .fetch_one(&db.reader)
                .await
                .unwrap();
        assert_eq!(shelf, (2, 23));
    }

    #[tokio::test]
    async fn sharing_starts_only_for_the_torrent_that_asks_and_ends_when_it_stops_asking() {
        let (db, dir, mock, engine, row) =
            added_for("Frieren", "Frieren - 01", &[("Frieren - 01.mkv", 10)]).await;
        mock.remove(&row.infohash, false).await.unwrap();
        persist::set_purpose(
            &db,
            row.id,
            Purpose {
                share: Some(true),
                ..Default::default()
            },
        )
        .await
        .unwrap();
        arrive(&engine, &db, &row, &dir).await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Seeding);
        assert!(mock.contains(&row.infohash));

        // The switch in Settings is off. This one has its own answer.
        engine
            .stop_unwanted(None, &db, &kill_switch_on(""))
            .await
            .unwrap();
        assert_eq!(state_of(&db, &row).await, TorrentState::Seeding);

        let share = |share| TransferOptions {
            share,
            ..TransferOptions::default()
        };
        let off = engine.set_options(None, &db, 3, row.id, share(Some(false)));
        assert_eq!(off.await.unwrap().state, TorrentState::Completed);
        assert!(!mock.contains(&row.infohash));
        let on = engine.set_options(None, &db, 3, row.id, share(Some(true)));
        assert_eq!(on.await.unwrap().state, TorrentState::Seeding);
        let follow = engine.set_options(None, &db, 3, row.id, share(None));
        assert_eq!(follow.await.unwrap().state, TorrentState::Completed);
    }

    #[tokio::test]
    async fn a_lost_library_file_ends_the_sharing_of_its_torrent_and_a_moved_one_does_not() {
        let (db, dir, mock, engine, row) =
            added_for("Frieren", "Frieren - 01", &[("Frieren - 01.mkv", 10)]).await;
        mock.remove(&row.infohash, false).await.unwrap();
        persist::set_purpose(
            &db,
            row.id,
            Purpose {
                share: Some(true),
                ..Default::default()
            },
        )
        .await
        .unwrap();
        arrive(&engine, &db, &row, &dir).await;
        engine.library_changed(None, &db, &[]).await.unwrap();
        assert_eq!(state_of(&db, &row).await, TorrentState::Seeding);

        let lost: i64 = sqlx::query_scalar("SELECT id FROM files")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        let gone = sqlx::query("UPDATE files SET missing_at = 1");
        db.execute(crate::db::Priority::User, gone).await.unwrap();
        engine.library_changed(None, &db, &[lost]).await.unwrap();
        assert_eq!(state_of(&db, &row).await, TorrentState::Completed);
        assert!(!mock.contains(&row.infohash));
        assert!(!engine.shared.holds(&row.infohash));
    }

    /// A pack of three episodes that was filed, and lost the second one.
    async fn pack_without_the_second()
    -> (Db, tempfile::TempDir, MockBackend, TorrentEngine, Torrent) {
        let files = [
            ("Frieren - 01.mkv", 10),
            ("Frieren - 02.mkv", 10),
            ("Frieren - 03.mkv", 10),
        ];
        let (db, dir, mock, engine, row) = added_for("Frieren", "Frieren - 01-03", &files).await;
        mock.remove(&row.infohash, false).await.unwrap();
        arrive(&engine, &db, &row, &dir).await;
        // The torrent file, so that it joins again at once.
        let copy = qb::torrent_copy_path(dir.path(), &row.infohash);
        std::fs::create_dir_all(copy.parent().unwrap()).unwrap();
        std::fs::write(&copy, b"d").unwrap();
        // Whatever the user did with the others since then: it has to stay.
        for number in [1, 3] {
            std::fs::write(episode(&dir, number), format!("mine {number}")).unwrap();
        }
        lose(&engine, &db, &dir, 2).await;
        (db, dir, mock, engine, row)
    }

    fn episode(dir: &tempfile::TempDir, number: u32) -> PathBuf {
        let season = dir.path().join("Anime/Frieren/Season 01");
        season.join(format!("Frieren - S01E0{number}.mkv"))
    }

    /// As when a scan finds it gone.
    async fn lose(engine: &TorrentEngine, db: &Db, dir: &tempfile::TempDir, number: u32) {
        std::fs::remove_file(episode(dir, number)).unwrap();
        let name = format!("%E0{number}.mkv");
        let lost: i64 = sqlx::query_scalar("SELECT id FROM files WHERE path LIKE ?1")
            .bind(&name)
            .fetch_one(&db.reader)
            .await
            .unwrap();
        let gone = sqlx::query("UPDATE files SET missing_at = 1 WHERE path LIKE ?1").bind(name);
        db.execute(crate::db::Priority::User, gone).await.unwrap();
        engine.library_changed(None, db, &[lost]).await.unwrap();
    }

    async fn again(
        engine: &TorrentEngine,
        db: &Db,
        max: u32,
        id: i64,
        files: &[u32],
    ) -> Result<Vec<i64>, IpcError> {
        let wanted = Wanted {
            torrent_id: id,
            files: files.to_vec(),
        };
        engine.fetch_again(None, db, max, vec![wanted]).await
    }

    fn selected(torrent: &Torrent) -> Vec<u32> {
        let files = torrent.files.iter().filter(|file| file.selected);
        files.map(|file| file.index).collect()
    }

    /// The lost file is in quarantine, with the bits of its neighbours its pieces have.
    async fn comes_back(engine: &TorrentEngine, db: &Db, row: &Torrent, dir: &tempfile::TempDir) {
        let folder = disk::quarantine_dir(dir.path(), &row.infohash);
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join("Frieren - 02.mkv"), MKV).unwrap();
        std::fs::write(folder.join("Frieren - 01.mkv"), b"bits").unwrap();
        std::fs::write(folder.join("Frieren - 03.mkv"), b"bits").unwrap();
        persist::set_scanning(db, row.id, 14).await.unwrap();
        engine
            .scan_torrent(None, db, row.id, &unscanned())
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn a_lost_file_comes_back_where_it_was_without_touching_the_others() {
        let (db, dir, mock, engine, row) = pack_without_the_second().await;
        let started = again(&engine, &db, 3, row.id, &[1]).await.unwrap();
        assert_eq!(started, vec![row.id]);
        let now = persist::get(&db, row.id).await.unwrap();
        assert_eq!((now.state, now.done_bytes), (TorrentState::Downloading, 0));
        assert_eq!(selected(&now), vec![1]);
        assert_eq!(mock.only_files(&row.infohash), Some(vec![1]));
        assert_eq!(mock.is_paused(&row.infohash), Some(false));
        assert!(!engine.shared.holds(&row.infohash), "it reads the library");

        // After a restart it goes on with that file only.
        mock.remove(&row.infohash, false).await.unwrap();
        let slot = SessionSlot {
            id: row.id,
            infohash: row.infohash.clone(),
            magnet: None,
        };
        engine.readd(None, &db, 3, slot).await;
        assert_eq!(mock.only_files(&row.infohash), Some(vec![1]));

        mock.remove(&row.infohash, false).await.unwrap();
        comes_back(&engine, &db, &row, &dir).await;
        assert_eq!(std::fs::read(episode(&dir, 2)).unwrap(), MKV);
        for number in [1, 3] {
            let mine = std::fs::read_to_string(episode(&dir, number)).unwrap();
            assert_eq!(mine, format!("mine {number}"));
        }
        let now = persist::get(&db, row.id).await.unwrap();
        assert_eq!(now.state, TorrentState::Completed);
        assert_eq!((selected(&now), now.done_bytes), (vec![0, 1, 2], 30));
        assert!(!disk::quarantine_dir(dir.path(), &row.infohash).exists());
        assert!(engine.shared.holds(&row.infohash));
        let rows: (i64, i64) = sqlx::query_as("SELECT COUNT(*), COUNT(missing_at) FROM files")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(rows, (3, 0));
    }

    #[tokio::test]
    async fn a_torrent_that_was_shared_is_shared_again_once_the_lost_file_is_back() {
        let (db, dir, mock, engine, row) = pack_without_the_second().await;
        persist::set_purpose(
            &db,
            row.id,
            Purpose {
                share: Some(true),
                ..Default::default()
            },
        )
        .await
        .unwrap();
        again(&engine, &db, 3, row.id, &[1]).await.unwrap();
        mock.remove(&row.infohash, false).await.unwrap();
        comes_back(&engine, &db, &row, &dir).await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Seeding);
        assert_eq!(mock.only_files(&row.infohash), Some(vec![0, 1, 2]));
    }

    #[tokio::test]
    async fn deleting_a_download_that_gets_a_file_back_leaves_the_library_alone() {
        // While it downloads, while it is paused, and after the Safety Check said no.
        for stop in ["downloading", "paused", "error"] {
            let (db, dir, _mock, engine, row) = pack_without_the_second().await;
            again(&engine, &db, 3, row.id, &[1]).await.unwrap();
            match stop {
                "paused" => drop(engine.pause(None, &db, 3, row.id).await.unwrap()),
                "error" => {
                    let why = Some("safety: no".to_string());
                    persist::update_state(&db, row.id, TorrentState::Error, why)
                        .await
                        .unwrap();
                }
                _ => {}
            }
            engine.remove(None, &db, 3, row.id, true).await.unwrap();
            assert!(episode(&dir, 1).is_file(), "{stop}");
            assert!(episode(&dir, 3).is_file(), "{stop}");
            let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM files")
                .fetch_one(&db.reader)
                .await
                .unwrap();
            assert_eq!(rows, 3, "{stop}");
        }
    }

    /// Two were lost and one is back. *Delete with files* means what it says again.
    #[tokio::test]
    async fn deleting_it_once_the_lost_file_is_back_deletes_from_the_library() {
        let (db, dir, mock, engine, row) = pack_without_the_second().await;
        lose(&engine, &db, &dir, 3).await;
        again(&engine, &db, 3, row.id, &[1]).await.unwrap();
        mock.remove(&row.infohash, false).await.unwrap();
        comes_back(&engine, &db, &row, &dir).await;
        let now = persist::get(&db, row.id).await.unwrap();
        assert_eq!(selected(&now), vec![0, 1], "the third is still lost");
        engine.remove(None, &db, 3, row.id, true).await.unwrap();
        assert!(!episode(&dir, 1).exists() && !episode(&dir, 2).exists());
    }

    #[tokio::test]
    async fn more_lost_files_join_the_ones_that_are_on_their_way() {
        let (db, dir, mock, engine, row) = pack_without_the_second().await;
        lose(&engine, &db, &dir, 3).await;
        again(&engine, &db, 3, row.id, &[1]).await.unwrap();
        engine.pause(None, &db, 3, row.id).await.unwrap();
        again(&engine, &db, 3, row.id, &[2]).await.unwrap();
        assert_eq!(mock.only_files(&row.infohash), Some(vec![1, 2]));
        let now = persist::get(&db, row.id).await.unwrap();
        assert_eq!(selected(&now), vec![1, 2]);
        assert_eq!(now.state, TorrentState::Downloading, "it goes on");

        persist::set_scanning(&db, row.id, 10).await.unwrap();
        let busy = again(&engine, &db, 3, row.id, &[1]).await;
        assert_eq!(busy.err().unwrap().code, "restore_busy");
    }

    #[tokio::test]
    async fn a_lost_file_waits_in_line_and_a_refused_one_changes_nothing() {
        let (db, _dir, mock, engine, row) = pack_without_the_second().await;
        again(&engine, &db, 0, row.id, &[1]).await.unwrap();
        let now = persist::get(&db, row.id).await.unwrap();
        assert_eq!((now.state, now.queue_pos), (TorrentState::Queued, Some(0)));
        assert_eq!(mock.is_paused(&row.infohash), Some(true));

        let (db, _dir, mock, engine, row) = pack_without_the_second().await;
        let before = persist::get(&db, row.id).await.unwrap();
        mock.refuse_adds();
        let refused = again(&engine, &db, 3, row.id, &[1]).await;
        assert_eq!(refused.err().unwrap().code, "torrent_add");
        let now = persist::get(&db, row.id).await.unwrap();
        assert_eq!(
            serde_json::to_value(&now).unwrap(),
            serde_json::to_value(&before).unwrap()
        );
        assert!(engine.shared.holds(&row.infohash));
    }

    /// The drive is full or the folder is in the way: it stays lost, and *Try again* files it.
    #[tokio::test]
    async fn a_lost_file_that_cannot_be_filed_is_still_known() {
        let (db, dir, mock, engine, row) = pack_without_the_second().await;
        again(&engine, &db, 3, row.id, &[1]).await.unwrap();
        mock.remove(&row.infohash, false).await.unwrap();
        std::fs::create_dir_all(episode(&dir, 2).join("in the way")).unwrap();
        comes_back(&engine, &db, &row, &dir).await;
        let now = persist::get(&db, row.id).await.unwrap();
        assert!(
            filed::is_unfiled(now.state, now.error.as_deref()),
            "{:?}",
            now.error
        );
        let known: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM files WHERE missing_at NOT NULL")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(known, 1);

        std::fs::remove_dir_all(episode(&dir, 2)).unwrap();
        engine.resume(None, &db, 3, row.id).await.unwrap();
        engine
            .scan_torrent(None, &db, row.id, &unscanned())
            .await
            .unwrap();
        assert_eq!(std::fs::read(episode(&dir, 2)).unwrap(), MKV);
        let now = persist::get(&db, row.id).await.unwrap();
        assert_eq!(now.state, TorrentState::Completed);
        assert_eq!(selected(&now), vec![0, 1, 2]);
    }

    /// A torrent of three episodes and a program. The user wanted only the first episode, and has it.
    async fn only_the_first() -> (Db, tempfile::TempDir, MockBackend, TorrentEngine, Torrent) {
        let files = [
            ("Frieren - 01.mkv", 10),
            ("Frieren - 02.mkv", 10),
            ("Frieren - 03.mkv", 10),
            ("setup.exe", 10),
        ];
        let (db, dir, mock, engine, row) = added_for("Frieren", "Frieren - 01-03", &files).await;
        let now = tick(&engine, &db, row.id, &[0]).await;
        assert_eq!((now.state, selected(&now)), (row.state, vec![0]));
        assert_eq!(mock.only_files(&row.infohash), Some(vec![0]));
        // Nothing left to fetch would be the end of it.
        let now = tick(&engine, &db, row.id, &[]).await;
        assert_eq!((now.state, selected(&now)), (row.state, vec![0]));
        comes(&engine, &db, &dir, &mock, &now).await;
        let copy = qb::torrent_copy_path(dir.path(), &row.infohash);
        std::fs::create_dir_all(copy.parent().unwrap()).unwrap();
        std::fs::write(&copy, b"d").unwrap();
        std::fs::write(episode(&dir, 1), "mine 1").unwrap();
        (db, dir, mock, engine, row)
    }

    async fn tick(engine: &TorrentEngine, db: &Db, id: i64, files: &[usize]) -> Torrent {
        let chosen = engine.choose_files(None, db, 3, id, files.to_vec());
        chosen.await.unwrap()
    }

    /// Everything it was asked for has arrived.
    async fn comes(
        engine: &TorrentEngine,
        db: &Db,
        dir: &tempfile::TempDir,
        mock: &MockBackend,
        row: &Torrent,
    ) {
        mock.remove(&row.infohash, false).await.unwrap();
        let wanted = Torrent {
            files: (row.files.iter().filter(|file| file.selected).cloned()).collect(),
            ..row.clone()
        };
        arrive(engine, db, &wanted, dir).await;
    }

    async fn here(engine: &TorrentEngine, db: &Db, id: i64) -> Vec<u32> {
        let details = engine.details(db, id, SafetyLevel::Balanced).await.unwrap();
        assert!(details.refused == [3] || details.refused.is_empty());
        details.here
    }

    #[tokio::test]
    async fn a_finished_download_goes_on_with_the_files_that_were_left_out() {
        let (db, dir, mock, engine, row) = only_the_first().await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Completed);
        assert_eq!(here(&engine, &db, row.id).await, vec![0]);

        // Nothing new, and a file that is never let in.
        for ticked in [vec![0], vec![0, 3]] {
            let now = tick(&engine, &db, row.id, &ticked).await;
            assert_eq!(now.state, TorrentState::Completed);
            assert!(!mock.contains(&row.infohash));
        }

        let now = tick(&engine, &db, row.id, &[0, 1]).await;
        assert_eq!(
            (now.state, now.completed_at),
            (TorrentState::Downloading, None)
        );
        assert_eq!(mock.only_files(&row.infohash), Some(vec![1]));
        assert_eq!(here(&engine, &db, row.id).await, vec![0]);
        assert!(!engine.shared.holds(&row.infohash), "it reads the library");
        let now = tick(&engine, &db, row.id, &[0, 1, 2]).await;
        assert_eq!(mock.only_files(&row.infohash), Some(vec![1, 2]));

        comes(&engine, &db, &dir, &mock, &now).await;
        let now = persist::get(&db, row.id).await.unwrap();
        assert_eq!(now.state, TorrentState::Completed);
        assert_eq!((selected(&now), now.done_bytes), (vec![0, 1, 2], 30));
        assert_eq!(here(&engine, &db, row.id).await, vec![0, 1, 2]);
        assert_eq!(std::fs::read_to_string(episode(&dir, 1)).unwrap(), "mine 1");
        assert!(episode(&dir, 2).is_file() && episode(&dir, 3).is_file());
        assert!(engine.shared.holds(&row.infohash));
    }

    #[tokio::test]
    async fn files_that_are_not_wanted_after_all_leave_the_download_as_it_was() {
        for shares in [false, true] {
            let (db, dir, mock, engine, row) = only_the_first().await;
            persist::set_purpose(
                &db,
                row.id,
                Purpose {
                    share: Some(shares),
                    ..Default::default()
                },
            )
            .await
            .unwrap();
            tick(&engine, &db, row.id, &[0, 1]).await;
            let folder = disk::quarantine_dir(dir.path(), &row.infohash);
            std::fs::create_dir_all(&folder).unwrap();
            std::fs::write(folder.join("Frieren - 02.mkv"), b"half").unwrap();

            let now = tick(&engine, &db, row.id, &[0]).await;
            assert!(now.completed_at.is_some());
            assert_eq!((selected(&now), now.done_bytes), (vec![0], 10));
            assert!(!folder.exists());
            assert!(episode(&dir, 1).is_file() && !episode(&dir, 2).exists());
            assert_eq!(now.state == TorrentState::Seeding, shares);
            assert_eq!(mock.contains(&row.infohash), shares);
        }
    }

    #[tokio::test]
    async fn a_download_that_gets_more_files_can_go_without_the_ones_it_had() {
        let (db, dir, _mock, engine, row) = only_the_first().await;
        tick(&engine, &db, row.id, &[0, 1]).await;
        engine.remove(None, &db, 3, row.id, true).await.unwrap();
        assert!(episode(&dir, 1).is_file());
    }

    /// The user deleted the episode since then: it can be ticked again.
    #[tokio::test]
    async fn an_episode_that_left_the_library_can_be_picked_again() {
        let (db, dir, mock, engine, row) = only_the_first().await;
        lose(&engine, &db, &dir, 1).await;
        let gone = sqlx::query("DELETE FROM files");
        db.execute(crate::db::Priority::User, gone).await.unwrap();
        assert!(here(&engine, &db, row.id).await.is_empty());
        let now = tick(&engine, &db, row.id, &[0]).await;
        assert_eq!(now.state, TorrentState::Downloading);
        assert_eq!(mock.only_files(&row.infohash), Some(vec![0]));
    }

    /// An import from qBittorrent gets them next to what it has.
    #[tokio::test]
    async fn an_import_gets_more_files_where_it_is() {
        let (db, dir, mock, engine, row) = only_the_first().await;
        let mine = dir.path().parent().unwrap().join("qbittorrent");
        let gone = sqlx::query("DELETE FROM files");
        db.execute(crate::db::Priority::User, gone).await.unwrap();
        let moved = sqlx::query("UPDATE torrents SET save_path = ?1")
            .bind(mine.to_string_lossy().into_owned());
        db.execute(crate::db::Priority::User, moved).await.unwrap();
        assert_eq!(here(&engine, &db, row.id).await, vec![0]);

        let now = tick(&engine, &db, row.id, &[0, 1]).await;
        assert_eq!(now.state, TorrentState::Downloading);
        assert_eq!(Path::new(&now.save_path), mine);
        assert_eq!(mock.only_files(&row.infohash), Some(vec![0, 1]));
    }

    async fn file_id(db: &Db) -> i64 {
        sqlx::query_scalar("SELECT id FROM files")
            .fetch_one(&db.reader)
            .await
            .unwrap()
    }

    fn sharing(dht: bool) -> Downloads {
        Downloads {
            dht,
            ..kill_switch_on("")
        }
    }

    #[tokio::test]
    async fn share_gives_the_torrent_the_file_came_from() {
        let (db, dir, mock, engine, row) =
            added_for("Frieren", "Frieren - 01", &[("Frieren - 01.mkv", 10)]).await;
        mock.remove(&row.infohash, false).await.unwrap();
        arrive(&engine, &db, &row, &dir).await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Completed);

        let link = engine
            .share_file(None, &db, &sharing(false), file_id(&db).await)
            .await
            .unwrap();
        assert_eq!(link.torrent_id, row.id);
        assert!(link.magnet.contains(&row.infohash), "{}", link.magnet);
        assert_eq!(state_of(&db, &row).await, TorrentState::Seeding);
        assert_eq!(
            persist::get(&db, row.id).await.unwrap().options.share,
            Some(true)
        );
    }

    #[tokio::test]
    async fn a_file_of_a_private_tracker_is_not_shared() {
        let (db, dir, mock, engine, row) =
            added_for("Frieren", "Frieren - 01", &[("Frieren - 01.mkv", 10)]).await;
        mock.remove(&row.infohash, false).await.unwrap();
        arrive(&engine, &db, &row, &dir).await;
        let copy = qb::torrent_copy_path(dir.path(), &row.infohash);
        std::fs::create_dir_all(copy.parent().unwrap()).unwrap();
        std::fs::write(&copy, b"d").unwrap();
        let private = TorrentMetadata {
            private: true,
            ..meta(&row.infohash, &[("Frieren - 01.mkv", 10)])
        };
        mock.add_fixture(&AddSource::TorrentFile(copy), private);

        let refused = engine
            .share_file(None, &db, &sharing(true), file_id(&db).await)
            .await;
        assert_eq!(refused.err().unwrap().code, "share_private");
        assert_eq!(state_of(&db, &row).await, TorrentState::Completed);
        assert!(!mock.contains(&row.infohash));
    }

    #[tokio::test]
    async fn a_file_whose_torrent_is_gone_gets_a_new_one_that_never_takes_the_file_along() {
        let (db, dir, mock, engine, row) =
            added_for("Frieren", "Frieren - 01", &[("Frieren - 01.mkv", 10)]).await;
        mock.remove(&row.infohash, false).await.unwrap();
        arrive(&engine, &db, &row, &dir).await;
        engine
            .remove(None, &db, MAX_THREE, row.id, false)
            .await
            .unwrap();
        let file = dir
            .path()
            .join("Anime/Frieren/Season 01/Frieren - S01E01.mkv");
        assert!(file.is_file());
        let id = file_id(&db).await;

        let refused = engine.share_file(None, &db, &sharing(false), id).await;
        assert_eq!(refused.err().unwrap().code, "share_needs_dht");

        // The mock only reads torrents it knows, so make the same one first.
        let made = librqbit::create_torrent(
            &file,
            librqbit::CreateTorrentOptions::default(),
            &librqbit::spawn_utils::BlockingSpawner::new(1),
        )
        .await
        .unwrap();
        let infohash = made.info_hash().as_string();
        let copy = qb::torrent_copy_path(dir.path(), &infohash);
        mock.add_fixture(
            &AddSource::TorrentFile(copy.clone()),
            meta(&infohash, &[("Frieren - S01E01.mkv", 10)]),
        );
        let link = engine
            .share_file(None, &db, &sharing(true), id)
            .await
            .unwrap();
        assert!(link.magnet.contains(&infohash), "{}", link.magnet);
        assert!(copy.is_file() && mock.contains(&infohash));

        // Shared again while nothing may run: it is refused, and the first share stays in the list.
        engine
            .pause(None, &db, MAX_THREE, link.torrent_id)
            .await
            .unwrap();
        for up in [true, false] {
            let bound = kill_switch_on("wg0");
            engine.guard.lock().await.observe(&bound, up);
        }
        let held = engine.share_file(None, &db, &sharing(true), id).await;
        assert_eq!(held.err().unwrap().code, "guard_holding");
        assert_eq!(engine.list(&db, None).await.unwrap().len(), 1);

        engine
            .remove(None, &db, MAX_THREE, link.torrent_id, true)
            .await
            .unwrap();
        assert!(file.is_file(), "a new torrent did not bring the file");
        assert_eq!(file_id(&db).await, id);
    }

    /// Three episodes of one torrent, in the library.
    async fn pack() -> (Db, tempfile::TempDir, MockBackend, TorrentEngine, Torrent) {
        let files = [
            ("Frieren - 01.mkv", 10),
            ("Frieren - 02.mkv", 10),
            ("Frieren - 03.mkv", 10),
        ];
        let (db, dir, mock, engine, row) = added_for("Frieren", "Frieren - 01-03", &files).await;
        mock.remove(&row.infohash, false).await.unwrap();
        arrive(&engine, &db, &row, &dir).await;
        (db, dir, mock, engine, row)
    }

    async fn share_all(
        engine: &TorrentEngine,
        db: &Db,
        dht: bool,
        files: &[i64],
    ) -> Result<ShareLink, IpcError> {
        engine.share_series(None, db, &sharing(dht), 1, files).await
    }

    /// The mock only reads torrents it knows, so make the same one first.
    async fn expect_link(mock: &MockBackend, db: &Db, dir: &tempfile::TempDir, files: &[i64]) {
        let whole = library::whole(None, db, dir.path(), 1, files)
            .await
            .unwrap();
        let entry = |file: &library::WholeFile| whole::Part {
            path: file.path.clone(),
            inside: file.inside.clone(),
        };
        let entries: Vec<whole::Part> = whole.files.iter().map(entry).collect();
        let made = whole::make(&whole.name, &entries, &AtomicBool::new(false), |_, _| {}).unwrap();
        let inside: Vec<String> = whole.files.iter().map(|f| f.inside.join("/")).collect();
        let sizes: Vec<(&str, i64)> = inside.iter().map(|path| (path.as_str(), 10)).collect();
        mock.add_fixture(
            &AddSource::TorrentFile(qb::torrent_copy_path(dir.path(), &made.infohash)),
            meta(&made.infohash, &sizes),
        );
    }

    #[tokio::test]
    async fn a_series_of_one_torrent_is_shared_with_its_own_link() {
        let (db, dir, mock, engine, row) = pack().await;
        let link = share_all(&engine, &db, false, &[1, 2, 3]).await.unwrap();
        assert_eq!(
            (link.torrent_id, link.kind),
            (row.id, filed::ShareKind::Original)
        );
        assert!(link.magnet.contains(&row.infohash) && link.left_out == 0);

        // One is gone: the rest can still be shared, and the lost one is not downloaded in secret.
        lose(&engine, &db, &dir, 2).await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Completed);
        let link = share_all(&engine, &db, false, &[1, 3]).await.unwrap();
        assert_eq!(link.torrent_id, row.id);
        assert_eq!(mock.only_files(&row.infohash), Some(vec![0, 2]));
        let gone = share_all(&engine, &db, false, &[1, 2, 3]).await;
        assert_eq!(gone.err().unwrap().code, "file_missing");
    }

    #[tokio::test]
    async fn some_of_a_torrent_get_a_new_link_and_keep_the_old_one() {
        let (db, dir, mock, engine, row) = pack().await;
        let refused = share_all(&engine, &db, false, &[1, 2]).await;
        assert_eq!(refused.err().unwrap().code, "share_needs_dht");
        expect_link(&mock, &db, &dir, &[1, 2]).await;
        let link = share_all(&engine, &db, true, &[1, 2]).await.unwrap();
        assert_eq!(link.kind, filed::ShareKind::New);
        let made = persist::get(&db, link.torrent_id).await.unwrap();
        assert_ne!(made.id, row.id);
        assert_eq!(made.state, TorrentState::Seeding);
        assert_eq!(mock.only_files(&made.infohash), Some(vec![0, 1]));
        assert_eq!(state_of(&db, &row).await, TorrentState::Completed);
        // Episode 1 still knows where it came from.
        let own = engine.share_file(None, &db, &sharing(false), 1).await;
        assert_eq!(own.unwrap().torrent_id, row.id);

        // Asked for again, it is the same one: nothing is read or made.
        engine
            .stop_sharing(None, &db, link.torrent_id)
            .await
            .unwrap();
        let again = share_all(&engine, &db, true, &[2, 1]).await.unwrap();
        assert_eq!(again.torrent_id, link.torrent_id);

        // A lost file ends it, and it does not start without that file.
        lose(&engine, &db, &dir, 2).await;
        assert_eq!(state_of(&db, &made).await, TorrentState::Completed);
        let options = TransferOptions {
            share: Some(false),
            ..again_options(&db, made.id).await
        };
        engine
            .set_options(None, &db, 3, made.id, options)
            .await
            .unwrap();
        let options = TransferOptions {
            share: Some(true),
            ..options
        };
        let refused = engine.set_options(None, &db, 3, made.id, options).await;
        assert_eq!(refused.err().unwrap().code, "share_failed");
    }

    async fn again_options(db: &Db, id: i64) -> TransferOptions {
        persist::get(db, id).await.unwrap().options
    }

    #[tokio::test]
    async fn removing_a_download_with_its_files_ends_the_link_that_has_them() {
        let (db, dir, mock, engine, row) = pack().await;
        expect_link(&mock, &db, &dir, &[1, 2]).await;
        let link = share_all(&engine, &db, true, &[1, 2]).await.unwrap();
        let made = persist::get(&db, link.torrent_id).await.unwrap();
        engine.remove(None, &db, 3, row.id, true).await.unwrap();
        assert!(!episode(&dir, 1).exists() && !episode(&dir, 3).exists());
        assert_eq!(state_of(&db, &made).await, TorrentState::Completed);
        assert!(!mock.contains(&made.infohash));
    }

    #[tokio::test]
    async fn removing_the_link_with_files_leaves_the_library_alone() {
        let (db, dir, mock, engine, _row) = pack().await;
        expect_link(&mock, &db, &dir, &[1, 3]).await;
        let link = share_all(&engine, &db, true, &[1, 3]).await.unwrap();
        engine
            .remove(None, &db, 3, link.torrent_id, true)
            .await
            .unwrap();
        assert!((1..=3).all(|number| episode(&dir, number).is_file()));
        let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM shared_files")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(left, 0);
    }

    #[tokio::test]
    async fn files_of_a_private_tracker_are_left_out_and_counted() {
        let (db, dir, mock, engine, row) = pack().await;
        let copy = qb::torrent_copy_path(dir.path(), &row.infohash);
        std::fs::create_dir_all(copy.parent().unwrap()).unwrap();
        std::fs::write(&copy, b"d").unwrap();
        let private = TorrentMetadata {
            private: true,
            ..meta(&row.infohash, &[])
        };
        mock.add_fixture(&AddSource::TorrentFile(copy), private);
        let refused = share_all(&engine, &db, true, &[1, 2, 3]).await;
        assert_eq!(refused.err().unwrap().code, "share_private");

        // Two that were put there by hand.
        for number in [4, 5] {
            std::fs::write(episode(&dir, number), format!("by hand {number}!")).unwrap();
            let add = sqlx::query(
                "INSERT INTO files (id, path, size_bytes, mtime, series_id, origin, seen_at) VALUES (?1, ?2, 10, 0, 1, 'manual', 0)",
            )
            .bind(i64::from(number))
            .bind(episode(&dir, number).to_string_lossy().into_owned());
            db.execute(crate::db::Priority::User, add).await.unwrap();
        }
        expect_link(&mock, &db, &dir, &[4, 5]).await;
        let link = share_all(&engine, &db, true, &[1, 2, 3, 4, 5])
            .await
            .unwrap();
        assert_eq!((link.kind, link.left_out), (filed::ShareKind::New, 3));
        let made = persist::get(&db, link.torrent_id).await.unwrap();
        assert_eq!(made.files.len(), 2);
        assert_eq!(state_of(&db, &row).await, TorrentState::Completed);
        assert!(!mock.contains(&row.infohash));
    }

    /// F120: the position of a video that was left while it arrived belongs to its episode once it is one.
    #[tokio::test]
    async fn what_was_watched_while_it_arrived_counts_for_the_episode() {
        let (db, dir, mock, engine, row) = added_for(
            "Frieren",
            "Frieren - 01-03",
            &[
                ("Frieren - 01.mkv", 10),
                ("Frieren - 02.mkv", 10),
                ("Frieren - 03.mkv", 10),
            ],
        )
        .await;
        let folder = disk::quarantine_dir(dir.path(), &row.infohash);
        for (name, position_s) in [("Frieren - 01.mkv", 300.0), ("Frieren - 02.mkv", 1390.0)] {
            crate::player::watch::left_at(&db, &folder.join(name), position_s, 1400.0).await;
        }
        mock.remove(&row.infohash, false).await.unwrap();
        arrive(&engine, &db, &row, &dir).await;
        let kept: Vec<(f64, Option<f64>, bool)> = sqlx::query_as(
            "SELECT u.number, p.position_s, p.completed FROM progress p JOIN units u ON u.id = p.unit_id \
             ORDER BY u.number",
        )
        .fetch_all(&db.reader)
        .await
        .unwrap();
        assert_eq!(kept, [(1.0, Some(300.0), false), (2.0, None, true)]);
        let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM opened_videos")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(left, 0);
    }

    #[tokio::test]
    async fn a_removed_download_does_not_remember_where_it_was_left() {
        let (db, dir, _mock, engine, row) =
            added_for("Frieren", "Frieren - 01", &[("Frieren - 01.mkv", 10)]).await;
        let path = disk::quarantine_dir(dir.path(), &row.infohash).join("Frieren - 01.mkv");
        let elsewhere = dir.path().join("Holiday.mkv");
        for path in [&path, &elsewhere] {
            crate::player::watch::left_at(&db, path, 300.0, 1400.0).await;
        }
        engine.remove(None, &db, 3, row.id, true).await.unwrap();
        let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM opened_videos")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(left, 1);
    }

    #[tokio::test]
    async fn a_download_to_watch_is_found_until_it_is_filed_or_gone() {
        use arriving::{Found, Phase};
        let (db, dir, mock, engine, row) = added_for(
            "Frieren",
            "Frieren - 01-02",
            &[("Frieren - 02.mkv", 10), ("Frieren - 01.mkv", 10)],
        )
        .await;
        let Found::Arriving(arrival) = engine.arrival(&db, row.id, None).await.unwrap() else {
            panic!("it is not filed yet");
        };
        assert_eq!((arrival.index, arrival.size), (1, 10));
        assert!(arrival.path.ends_with("Frieren - 01.mkv") && arrival.series_id.is_some());
        assert_eq!(*arrival.phase.borrow(), Phase::Arriving);

        mock.remove(&row.infohash, false).await.unwrap();
        arrive(&engine, &db, &row, &dir).await;
        assert_eq!(*arrival.phase.borrow(), Phase::Filed);
        assert_eq!(arrival.arrived().fraction, 1.0);
        let Found::Filed(id) = engine.arrival(&db, row.id, Some(0)).await.unwrap() else {
            panic!("it is in the library");
        };
        let path: String = sqlx::query_scalar("SELECT path FROM files WHERE id = ?1")
            .bind(id)
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert!(path.contains("S01E02"), "{path}");

        engine.remove(None, &db, 3, row.id, false).await.unwrap();
        assert_eq!(*arrival.phase.borrow(), Phase::Gone);
        assert!(engine.arrival(&db, row.id, None).await.is_err());
    }

    #[tokio::test]
    async fn a_download_the_safety_check_refuses_tells_who_watches_it() {
        let (db, dir, mock, engine, row) =
            added_for("Frieren", "Frieren - 01", &[("Frieren - 01.mkv", 10)]).await;
        let found = engine.arrival(&db, row.id, None).await.unwrap();
        let arriving::Found::Arriving(arrival) = found else {
            panic!("it is not filed yet");
        };
        let folder = disk::quarantine_dir(dir.path(), &row.infohash);
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join("Frieren - 01.mkv"), b"MZ a program").unwrap();
        mock.remove(&row.infohash, false).await.unwrap();
        persist::set_scanning(&db, row.id, 10).await.unwrap();
        engine
            .scan_torrent(None, &db, row.id, &unscanned())
            .await
            .unwrap();
        assert!(matches!(
            &*arrival.phase.borrow(),
            arriving::Phase::Failed(_)
        ));
        let again = engine.arrival(&db, row.id, None).await;
        assert_eq!(again.err().unwrap().code, "download_failed");
    }

    #[tokio::test]
    async fn filing_that_fails_keeps_the_files_and_says_why() {
        let (db, dir, _mock, engine, row) =
            added_for("Frieren", "Frieren - 01", &[("Frieren - 01.mkv", 10)]).await;
        // A file where the folder belongs.
        std::fs::write(dir.path().join("Anime"), b"").unwrap();
        arrive(&engine, &db, &row, &dir).await;
        let now = persist::get(&db, row.id).await.unwrap();
        assert!(
            filed::is_unfiled(now.state, now.error.as_deref()),
            "{:?}",
            now.error
        );
        let waiting = disk::quarantine_dir(dir.path(), &row.infohash).join("Frieren - 01.mkv");
        assert!(waiting.is_file());
        let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM files")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(rows, 0);

        std::fs::remove_file(dir.path().join("Anime")).unwrap();
        // Resume is *Try again*. Nothing is downloaded, so the row goes straight to the check.
        let again = engine.resume(None, &db, MAX_THREE, row.id).await.unwrap();
        assert_eq!((again.state, again.error), (TorrentState::Scanning, None));
        engine
            .scan_torrent(None, &db, row.id, &unscanned())
            .await
            .unwrap();
        assert_eq!(state_of(&db, &row).await, TorrentState::Completed);
        assert!(!waiting.exists());
    }

    #[tokio::test]
    async fn a_crash_between_two_files_is_picked_up_again() {
        let (db, dir, _mock, engine, row) = added_for(
            "Frieren",
            "Frieren",
            &[("Frieren - 01.mkv", 10), ("Frieren - 02.mkv", 10)],
        )
        .await;
        arrive(&engine, &db, &row, &dir).await;
        let season = dir.path().join("Anime/Frieren/Season 01");
        // As if Enten closed right after moving the first file, and before moving the second.
        let quarantine = disk::quarantine_dir(dir.path(), &row.infohash);
        std::fs::create_dir_all(&quarantine).unwrap();
        std::fs::rename(
            season.join("Frieren - S01E02.mkv"),
            quarantine.join("Frieren - 02.mkv"),
        )
        .unwrap();
        db.execute(
            crate::db::Priority::User,
            sqlx::query("UPDATE files SET missing_at = 1"),
        )
        .await
        .unwrap();
        persist::set_scanning(&db, row.id, 10).await.unwrap();
        engine
            .scan_torrent(None, &db, row.id, &unscanned())
            .await
            .unwrap();
        assert!(season.join("Frieren - S01E01.mkv").is_file());
        assert!(season.join("Frieren - S01E02.mkv").is_file());
        let there: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM files WHERE missing_at IS NULL")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(there, 2);
        assert_eq!(state_of(&db, &row).await, TorrentState::Completed);
    }

    #[tokio::test]
    async fn what_an_older_version_finished_is_filed_once() {
        let (db, dir, mock, engine, row) =
            added_for("Frieren", "Frieren - 01", &[("Frieren - 01.mkv", 10)]).await;
        let root = disk::completed_root(dir.path());
        let old = root.join(&row.infohash);
        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("Frieren - 01.mkv"), MKV).unwrap();
        persist::set_seeding(&db, row.id, 10, &old.to_string_lossy())
            .await
            .unwrap();
        // A download that is gone from the list, but whose file the user kept.
        let kept = root.join("d".repeat(40));
        std::fs::create_dir_all(&kept).unwrap();
        std::fs::write(kept.join("Berserk v01.cbz"), b"PK").unwrap();

        engine
            .settle_sharing(&db, &kill_switch_on(""))
            .await
            .unwrap();
        assert_eq!(state_of(&db, &row).await, TorrentState::Completed);
        assert!(!mock.contains(&row.infohash));
        engine.adopt_completed(None, &db).await;
        assert!(
            dir.path()
                .join("Anime/Frieren/Season 01/Frieren - S01E01.mkv")
                .is_file()
        );
        assert!(
            dir.path()
                .join("Manga/Unsorted/Berserk v01/Berserk v01.cbz")
                .is_file()
        );
        assert!(!root.exists());
    }

    async fn state_of(db: &Db, row: &Torrent) -> TorrentState {
        persist::get(db, row.id).await.unwrap().state
    }

    #[tokio::test]
    async fn a_queued_row_the_session_lost_does_not_block_the_queue() {
        let (db, _dir, mock, engine, rows) = added(1, "abc").await;
        mock.remove(&rows[1].infohash, false).await.unwrap();

        engine.pause(None, &db, 1, rows[0].id).await.unwrap();
        assert_eq!(state_of(&db, &rows[1]).await, TorrentState::Queued);
        assert_eq!(state_of(&db, &rows[2]).await, TorrentState::Downloading);
    }

    #[tokio::test]
    async fn resuming_a_running_download_changes_nothing() {
        let (db, _dir, mock, engine, rows) = added(1, "ab").await;
        let after = engine.resume(None, &db, 1, rows[0].id).await.unwrap();
        assert_eq!(after.state, TorrentState::Downloading);
        assert_eq!(after.queue_pos, None);
        assert_eq!(mock.is_paused(&rows[0].infohash), Some(false));
    }

    #[tokio::test]
    async fn a_failed_row_is_not_queued_by_resume() {
        let (db, _dir, mock, engine, rows) = added(1, "ab").await;
        mock.remove(&rows[1].infohash, false).await.unwrap();
        persist::update_state(
            &db,
            rows[1].id,
            TorrentState::Error,
            Some("safety: x".into()),
        )
        .await
        .unwrap();
        let err = engine.resume(None, &db, 1, rows[1].id).await.unwrap_err();
        assert_eq!(err.code, "not_found");
        assert_eq!(state_of(&db, &rows[1]).await, TorrentState::Error);
    }

    #[tokio::test]
    async fn a_paused_seed_resumes_as_a_seed_without_a_slot() {
        let (db, _dir, mock, engine, rows) = added(2, "ab").await;
        persist::set_seeding(&db, rows[0].id, 10, &rows[0].save_path)
            .await
            .unwrap();
        engine.pause(None, &db, 1, rows[0].id).await.unwrap();
        let after = engine.resume(None, &db, 1, rows[0].id).await.unwrap();
        assert_eq!(after.state, TorrentState::Seeding);
        assert_eq!(mock.is_paused(&rows[0].infohash), Some(false));
    }

    /// One torrent of 10 bytes that is shared, with `ratio` as its goal in Settings.
    async fn shared_until(
        ratio: f64,
        action: &str,
    ) -> (
        Db,
        tempfile::TempDir,
        MockBackend,
        TorrentEngine,
        Torrent,
        Downloads,
    ) {
        let (db, dir, mock, engine, mut rows) = added(1, "a").await;
        let row = rows.remove(0);
        persist::set_seeding(&db, row.id, 10, &row.save_path)
            .await
            .unwrap();
        let downloads = serde_json::from_value(json!({
            "maxActive": 1, "seedRatio": ratio, "seedHours": 0, "seedAction": action, "upnp": true,
            "bindInterface": "", "killSwitch": true, "shareWhenDone": true,
        }))
        .expect("downloads literal");
        (db, dir, mock, engine, row, downloads)
    }

    /// One second of the stats loop, for the seed goals.
    async fn second(engine: &TorrentEngine, db: &Db, downloads: &Downloads) {
        let active = persist::list_active(db).await.unwrap();
        engine.seeding_tick(None, db, downloads, &active).await;
    }

    #[tokio::test]
    async fn what_was_shared_goes_on_after_a_restart_and_the_goal_counts_all_of_it() {
        let (db, dir, mock, engine, row, downloads) = shared_until(1.0, "pause").await;
        mock.set_sent(&row.infohash, 6);
        second(&engine, &db, &downloads).await;
        engine.close(&db).await.unwrap();
        assert_eq!(persist::uploaded(&db, &row.infohash).await.unwrap(), 6);

        // The same torrent in the next session, which counts from zero.
        mock.set_sent(&row.infohash, 0);
        let next = engine_with(mock.clone(), &dir);
        second(&next, &db, &downloads).await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Seeding);
        mock.set_sent(&row.infohash, 4);
        second(&next, &db, &downloads).await;
        let after = persist::get(&db, row.id).await.unwrap();
        assert_eq!(
            (after.state, after.uploaded_bytes),
            (TorrentState::Paused, 10)
        );
    }

    #[tokio::test]
    async fn shared_again_after_its_goal_it_counts_from_there_also_after_a_restart() {
        let (db, dir, mock, engine, row, downloads) = shared_until(1.0, "pause").await;
        mock.set_sent(&row.infohash, 12);
        second(&engine, &db, &downloads).await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Paused);

        engine.resume(None, &db, 1, row.id).await.unwrap();
        mock.set_sent(&row.infohash, 7);
        second(&engine, &db, &downloads).await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Seeding);
        engine.close(&db).await.unwrap();

        mock.set_sent(&row.infohash, 2);
        let next = engine_with(mock.clone(), &dir);
        second(&next, &db, &downloads).await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Seeding);
        mock.set_sent(&row.infohash, 3);
        second(&next, &db, &downloads).await;
        let after = persist::get(&db, row.id).await.unwrap();
        assert_eq!(
            (after.state, after.uploaded_bytes),
            (TorrentState::Paused, 22)
        );
    }

    #[tokio::test]
    async fn a_pause_by_hand_does_not_start_the_goal_again_but_a_lower_goal_does_not_end_it_at_once()
     {
        let (db, _dir, mock, engine, row, mut downloads) = shared_until(1.0, "pause").await;
        mock.set_sent(&row.infohash, 6);
        engine.pause(None, &db, 1, row.id).await.unwrap();
        assert_eq!(persist::uploaded(&db, &row.infohash).await.unwrap(), 6);
        engine.resume(None, &db, 1, row.id).await.unwrap();
        second(&engine, &db, &downloads).await;
        mock.set_sent(&row.infohash, 4);
        second(&engine, &db, &downloads).await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Paused);

        // Past the new goal already when it is shared again: it counts from here.
        let from = sqlx::query("UPDATE torrents SET seed_from = 0");
        db.execute(crate::db::Priority::User, from).await.unwrap();
        downloads.seed_ratio = 0.5;
        engine.resume(None, &db, 1, row.id).await.unwrap();
        second(&engine, &db, &downloads).await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Seeding);
        mock.set_sent(&row.infohash, 5);
        second(&engine, &db, &downloads).await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Paused);
    }

    #[tokio::test]
    async fn a_torrent_with_the_number_of_a_removed_one_starts_from_zero() {
        let (db, _dir, mock, engine, row, _) = shared_until(1.0, "pause").await;
        let late = persist::list_active(&db).await.unwrap();
        mock.set_sent(&row.infohash, 6);
        engine.keep_sent(&db, &row.infohash).await.unwrap();
        engine.remove(None, &db, 1, row.id, false).await.unwrap();
        // The stats loop still had the old list.
        engine.counted_stats(&late[0].infohash, 6);

        let magnet = magnet_for(&"b".repeat(40));
        mock.add_fixture(
            &AddSource::Magnet(magnet.clone()),
            meta(&"b".repeat(40), &[("x.mkv", 10)]),
        );
        let next = engine
            .add(None, &db, 1, Some(magnet), None, None, Purpose::default())
            .await
            .unwrap();
        assert_eq!(next.id, row.id);
        mock.set_sent(&next.infohash, 2);
        engine.close(&db).await.unwrap();
        assert_eq!(persist::uploaded(&db, &next.infohash).await.unwrap(), 2);
    }

    #[tokio::test]
    async fn a_new_limit_and_the_end_of_a_share_keep_what_was_shared() {
        let (db, _dir, mock, engine, row, downloads) = shared_until(1.0, "remove").await;
        mock.set_sent(&row.infohash, 3);
        let limited = TransferOptions {
            limit_kbps: Some(100),
            ..row.options
        };
        engine
            .set_options(None, &db, 1, row.id, limited)
            .await
            .unwrap();
        assert_eq!(persist::uploaded(&db, &row.infohash).await.unwrap(), 3);
        // More than the count before the limit, so only a count that was read in between adds up.
        mock.set_sent(&row.infohash, 8);
        second(&engine, &db, &downloads).await;
        let after = persist::get(&db, row.id).await.unwrap();
        assert_eq!(
            (after.state, after.uploaded_bytes),
            (TorrentState::Completed, 11)
        );
        assert!(!mock.contains(&row.infohash));
    }

    #[tokio::test]
    async fn resume_all_starts_the_queue_when_its_own_rows_are_gone() {
        let (db, _dir, mock, engine, rows) = added(1, "ab").await;
        engine.pause_all(None, &db).await.unwrap();
        engine
            .remove(None, &db, 1, rows[0].id, false)
            .await
            .unwrap();
        assert_eq!(state_of(&db, &rows[1]).await, TorrentState::Queued);

        engine.resume_all(None, &db, 1).await.unwrap();
        assert!(!engine.pause_all_status());
        assert_eq!(state_of(&db, &rows[1]).await, TorrentState::Downloading);
        assert_eq!(mock.is_paused(&rows[1].infohash), Some(false));
    }

    #[tokio::test]
    async fn the_tray_undoes_a_pause_all_from_the_page() {
        let (db, _dir, _mock, engine, rows) = added(1, "ab").await;
        engine.pause_all(None, &db).await.unwrap();
        engine.toggle_pause_all(None, &db, 1).await.unwrap();
        assert!(!engine.pause_all_status());
        assert_eq!(state_of(&db, &rows[0]).await, TorrentState::Downloading);

        engine.toggle_pause_all(None, &db, 1).await.unwrap();
        assert!(engine.pause_all_status());
        assert_eq!(state_of(&db, &rows[0]).await, TorrentState::Paused);
        // The hold keeps the freed slot empty.
        assert_eq!(state_of(&db, &rows[1]).await, TorrentState::Queued);
    }

    #[tokio::test]
    async fn deleting_files_also_deletes_a_finished_download() {
        let (db, dir, _mock, engine, rows) = added(2, "ab").await;
        for row in &rows {
            arrive(&engine, &db, row, &dir).await;
        }
        let unsorted = |row: &Torrent| {
            dir.path()
                .join("Anime/Unsorted")
                .join(format!("torrent-{}", row.infohash))
        };
        assert!(rows.iter().all(|row| unsorted(row).join("x.mkv").is_file()));
        engine.remove(None, &db, 2, rows[0].id, true).await.unwrap();
        engine
            .remove(None, &db, 2, rows[1].id, false)
            .await
            .unwrap();
        assert!(!unsorted(&rows[0]).exists());
        assert!(unsorted(&rows[1]).join("x.mkv").is_file());
        // The one that stays is no longer tied to a download.
        let left: Vec<Option<i64>> = sqlx::query_scalar("SELECT torrent_id FROM files")
            .fetch_all(&db.reader)
            .await
            .unwrap();
        assert_eq!(left, [None]);
    }

    /// Starts an add whose metadata has not arrived, runs `meanwhile` on its row, then lets it finish.
    async fn add_interrupted<F, Fut>(
        meanwhile: F,
    ) -> (Db, tempfile::TempDir, MockBackend, TorrentEngine, Torrent)
    where
        F: FnOnce(TorrentEngine, Db, i64) -> Fut,
        Fut: Future<Output = ()>,
    {
        let (db, dir, mock, engine, _) = added(3, "").await;
        let ih = "a".repeat(40);
        let magnet = magnet_for(&ih);
        mock.add_fixture(
            &AddSource::Magnet(magnet.clone()),
            meta(&ih, &[("x.mkv", 10)]),
        );
        let go = mock.hold_adds();
        let adding = {
            let (engine, db) = (engine.clone(), db.clone());
            tokio::spawn(async move {
                engine
                    .add(None, &db, 3, Some(magnet), None, None, Purpose::default())
                    .await
            })
        };
        let row = loop {
            if let Some(row) = persist::get_by_infohash(&db, &ih).await.unwrap() {
                break row;
            }
            tokio::task::yield_now().await;
        };
        meanwhile(engine.clone(), db.clone(), row.id).await;
        go.notify_one();
        let _ = adding.await.unwrap();
        (db, dir, mock, engine, row)
    }

    #[tokio::test]
    async fn pause_all_during_an_add_keeps_the_new_torrent_paused() {
        let (db, _dir, mock, _engine, row) = add_interrupted(|engine, db, _| async move {
            engine.pause_all(None, &db).await.unwrap();
        })
        .await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Paused);
        assert_eq!(mock.is_paused(&row.infohash), Some(true));
    }

    #[tokio::test]
    async fn a_torrent_removed_during_its_add_does_not_stay_in_the_session() {
        let (_db, _dir, mock, _engine, row) = add_interrupted(|engine, db, id| async move {
            engine.remove(None, &db, 3, id, false).await.unwrap();
        })
        .await;
        assert!(!mock.contains(&row.infohash));
    }

    #[tokio::test]
    async fn a_guard_hold_during_an_add_covers_the_new_torrent() {
        let (db, _dir, mock, engine, row) = add_interrupted(|engine, _, _| async move {
            let mut guard = engine.guard.lock().await;
            guard.observe(&kill_switch_on("wg0"), false);
        })
        .await;
        assert_eq!(state_of(&db, &row).await, TorrentState::Downloading);
        assert_eq!(mock.is_paused(&row.infohash), Some(true));
        assert!(engine.guard.lock().await.held_ids().contains(&row.id));
    }

    #[tokio::test]
    async fn a_holding_guard_pauses_what_an_earlier_step_missed() {
        let (db, dir, mock, engine, rows) = added(1, "a").await;
        let store = SettingsStore::new(
            dir.path().join("settings.json"),
            crate::settings::Folders {
                anime: "a".into(),
                manga: "m".into(),
                more: Default::default(),
            },
        );
        let mut settings = Arc::unwrap_or_clone(store.get().await.unwrap());
        settings.downloads = kill_switch_on("no-such-adapter");
        engine.guard_step(None, &db, &settings).await;
        assert_eq!(mock.is_paused(&rows[0].infohash), Some(true));

        // Running again behind the guard's back, like a pause that failed.
        engine.guard.lock().await.forget_held(rows[0].id);
        mock.resume(&rows[0].infohash).await.unwrap();
        engine.guard_step(None, &db, &settings).await;
        assert_eq!(mock.is_paused(&rows[0].infohash), Some(true));
        assert!(engine.guard.lock().await.held_ids().contains(&rows[0].id));
    }

    #[tokio::test]
    async fn a_torrent_removed_while_it_joins_as_a_seed_leaves_the_session() {
        let (db, dir, mock, engine, rows) = added(1, "a").await;
        let row = persist::get(&db, rows[0].id).await.unwrap();
        mock.remove(&row.infohash, false).await.unwrap();
        arrive(&engine, &db, &row, &dir).await;
        let go = mock.hold_adds();
        let seeding = {
            let (engine, db, row) = (engine.clone(), db.clone(), row.clone());
            let downloads = Downloads {
                share_when_done: true,
                ..kill_switch_on("")
            };
            tokio::spawn(async move { engine.start_seeding(&db, &row, 10, Some(&downloads)).await })
        };
        tokio::time::sleep(Duration::from_millis(100)).await;
        engine.remove(None, &db, 1, row.id, false).await.unwrap();
        go.notify_one();
        assert!(!seeding.await.unwrap());
        assert!(!mock.contains(&row.infohash));
    }

    /// Adds `[Group] Dandadan - NN` for every number, in that order.
    async fn added_episodes(
        max: u32,
        episodes: &[u32],
    ) -> (
        Db,
        tempfile::TempDir,
        MockBackend,
        TorrentEngine,
        Vec<Torrent>,
    ) {
        let (db, dir, mock, engine, _) = added(max, "").await;
        let mut rows = Vec::new();
        for episode in episodes {
            let ih = format!("{episode:040}");
            let magnet = magnet_for(&ih);
            let name = format!("[SubsPlease] Dandadan - {episode:02} (1080p)");
            mock.add_fixture(
                &AddSource::Magnet(magnet.clone()),
                TorrentMetadata {
                    name,
                    ..meta(&ih, &[("x.mkv", 100)])
                },
            );
            let row = engine
                .add(None, &db, max, Some(magnet), None, None, Purpose::default())
                .await;
            rows.push(row.unwrap());
        }
        (db, dir, mock, engine, rows)
    }

    /// Queued ids, front first.
    async fn line_of(db: &Db) -> Vec<i64> {
        let mut rows = persist::list(db, None).await.unwrap();
        rows.retain(|row| row.state == TorrentState::Queued);
        rows.sort_by_key(|row| row.queue_pos);
        rows.iter().map(|row| row.id).collect()
    }

    #[tokio::test]
    async fn an_earlier_episode_takes_the_slot_of_a_later_one() {
        let (db, _dir, mock, _engine, rows) = added_episodes(1, &[21, 20, 19]).await;
        // Episode 19 came last and runs. The others wait in episode order.
        assert_eq!(state_of(&db, &rows[2]).await, TorrentState::Downloading);
        assert!(persist::get(&db, rows[2].id).await.unwrap().boosted);
        assert_eq!(line_of(&db).await, vec![rows[1].id, rows[0].id]);
        assert_eq!(mock.is_paused(&rows[0].infohash), Some(true));
        assert_eq!(mock.is_paused(&rows[2].infohash), Some(false));
    }

    #[tokio::test]
    async fn a_finished_episode_passes_the_boost_on() {
        let (db, _dir, _mock, engine, rows) = added_episodes(1, &[19, 20, 21]).await;
        engine.pause(None, &db, 1, rows[0].id).await.unwrap();
        let next = persist::get(&db, rows[1].id).await.unwrap();
        assert!(next.boosted && next.state == TorrentState::Downloading);
        assert!(!persist::get(&db, rows[0].id).await.unwrap().boosted);
    }

    #[tokio::test]
    async fn a_download_that_is_nearly_done_keeps_its_slot() {
        let (db, _dir, mock, engine, rows) = added_episodes(1, &[20]).await;
        mock.set_done(&rows[0].infohash, 95);
        let ih = format!("{:040}", 19);
        let mag = magnet_for(&ih);
        mock.add_fixture(
            &AddSource::Magnet(mag.clone()),
            TorrentMetadata {
                name: "[SubsPlease] Dandadan - 19 (1080p)".into(),
                ..meta(&ih, &[("x.mkv", 100)])
            },
        );
        let early = engine
            .add(None, &db, 1, Some(mag), None, None, Purpose::default())
            .await
            .unwrap();
        assert_eq!(early.state, TorrentState::Queued);
        assert!(early.boosted);
        assert_eq!(state_of(&db, &rows[0]).await, TorrentState::Downloading);
    }

    #[tokio::test]
    async fn boost_never_moves_what_the_user_moved() {
        let (db, _dir, _mock, engine, rows) = added_episodes(1, &[18, 19, 20, 21]).await;
        let ids: Vec<i64> = rows.iter().map(|row| row.id).collect();
        let order = vec![ids[3], ids[1], ids[2]];
        engine.reorder(None, &db, 1, order.clone()).await.unwrap();
        assert_eq!(line_of(&db).await, order);

        // Episode 21 is first in line, so it starts first.
        engine.pause(None, &db, 1, ids[0]).await.unwrap();
        assert_eq!(state_of(&db, &rows[3]).await, TorrentState::Downloading);
        // And what's next does not take that slot away.
        assert_eq!(line_of(&db).await, vec![ids[1], ids[2]]);
    }

    #[tokio::test]
    async fn newest_first_sorts_the_waiting_line_and_mine_keeps_it() {
        let (db, _dir, _mock, engine, rows) = added_episodes(1, &[18, 19, 20, 21]).await;
        let ids: Vec<i64> = rows.iter().map(|row| row.id).collect();
        engine.boost.store(false, Ordering::Relaxed);
        let settle = async |orders| {
            engine.set_queue_order(orders);
            let _gate = engine.gate.lock().await;
            engine.promote_locked(None, &db, 1).await.unwrap();
        };
        settle(QueueOrders {
            anime: crate::settings::QueueOrder::Newest,
            manga: crate::settings::QueueOrder::Manual,
        })
        .await;
        assert_eq!(line_of(&db).await, vec![ids[3], ids[2], ids[1]]);
        // Back to Mine: the line stays as it was last shown.
        settle(QueueOrders::default()).await;
        assert_eq!(line_of(&db).await, vec![ids[3], ids[2], ids[1]]);
    }

    #[tokio::test]
    async fn starting_now_sends_the_least_wanted_download_back() {
        let (db, _dir, mock, engine, rows) = added_episodes(2, &[19, 20, 21, 22]).await;
        mock.set_done(&rows[1].infohash, 40);
        let started = engine.start_now(None, &db, 2, rows[3].id).await.unwrap();
        assert_eq!(started.state, TorrentState::Downloading);
        assert_eq!(state_of(&db, &rows[0]).await, TorrentState::Downloading);
        assert_eq!(line_of(&db).await, vec![rows[1].id, rows[2].id]);
        // What it already had is still there to show.
        assert_eq!(persist::get(&db, rows[1].id).await.unwrap().done_bytes, 40);
    }

    #[tokio::test]
    async fn options_are_saved_and_applied() {
        let (db, _dir, mock, engine, rows) = added(1, "abc").await;
        let options: TransferOptions = serde_json::from_value(json!({
            "limitKbps": 2048, "priority": "high", "seedUntil": "hours48",
        }))
        .unwrap();
        let row = engine
            .set_options(None, &db, 1, rows[2].id, options)
            .await
            .unwrap();
        assert_eq!(row.options, options);
        assert_eq!(mock.limit(&row.infohash), Some(2048));
        // High priority takes the slot.
        assert_eq!(row.state, TorrentState::Downloading);
        assert_eq!(line_of(&db).await, vec![rows[0].id, rows[1].id]);

        let low = TransferOptions {
            priority: types::TransferPriority::Low,
            ..Default::default()
        };
        let row = engine
            .set_options(None, &db, 1, rows[2].id, low)
            .await
            .unwrap();
        assert_eq!((row.options, row.state), (low, TorrentState::Queued));
        assert_eq!(mock.limit(&row.infohash), None);
        assert_eq!(line_of(&db).await, vec![rows[1].id, rows[2].id]);
        // Unknown words never reach the database.
        assert!(serde_json::from_value::<TransferOptions>(json!({"priority": "urgent"})).is_err());
    }

    #[tokio::test]
    async fn a_torrent_keeps_its_own_seed_goal() {
        use types::{SeedGoal, SeedUntil};
        let (db, _dir, _mock, engine, rows) = added(1, "a").await;
        let goal_with = async |seed_until| {
            let options = TransferOptions {
                seed_until,
                ..Default::default()
            };
            engine
                .set_options(None, &db, 1, rows[0].id, options)
                .await
                .unwrap();
            persist::list_active(&db).await.unwrap()[0].seed_goal
        };
        assert_eq!(goal_with(SeedUntil::Default).await, None);
        let never = SeedGoal {
            ratio: 0.0,
            hours: 0.0,
        };
        assert_eq!(goal_with(SeedUntil::Never).await, Some(never));
        assert_eq!(goal_with(SeedUntil::Ratio2).await.unwrap().ratio, 2.0);
    }

    #[tokio::test]
    async fn waiting_for_space_counts_only_the_selected_files() {
        let (db, _dir, _mock, _engine, _) = added(1, "").await;
        let ih = "a".repeat(40);
        let mut two = meta(&ih, &[("a.mkv", 10), ("b.mkv", 1000)]);
        two.files[1].selected = false;
        let id = persist::insert(&db, &two, None, "x", TorrentState::Queued, Some(0), "anime")
            .await
            .unwrap();
        persist::insert_files(&db, id, &two.files).await.unwrap();
        persist::update_state(&db, id, TorrentState::Queued, Some(WAITING_SPACE.into()))
            .await
            .unwrap();
        assert_eq!(persist::waiting_space(&db).await.unwrap(), vec![(id, 10)]);
    }
}
