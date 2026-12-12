//! M04 torrent engine: a librqbit session behind a small facade that owns the
//! download queue, persists state to SQLite and streams stats to the UI.
//!
//! Open-in-Enten and the drop folder enter through `intake` and then `add`.
//! `add` runs Safety Check before anything is downloaded.

mod disk;
mod intake;
mod live;
mod magnet;
#[cfg(test)]
mod mock;
mod persist;
mod types;

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Mutex;

use crate::db::Db;
use crate::error::IpcError;
use crate::safety::{self, ReleaseHints, SafetyReport};
use crate::settings::{Downloads, Mode, Safety, SafetyLevel, SettingsStore};

use self::live::LiveBackend;
use self::types::{AddSource, BackendStats};

pub use self::intake::IntakeItem;
pub use self::types::{MetaFile, Torrent, TorrentMetadata, TorrentState, TorrentStats};

/// Fallback when settings cannot be read inside the stats loop.
const DEFAULT_MAX_ACTIVE: u32 = 3;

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

    fn stats(&self, infohash: &str) -> Option<BackendStats> {
        match self {
            Backend::Live(b) => b.stats(infohash),
            #[cfg(test)]
            Backend::Mock(b) => b.stats(infohash),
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

    async fn apply_listen(&self, downloads: &Downloads) -> Result<bool, IpcError> {
        match self {
            Backend::Live(b) => b.apply_listen(downloads).await,
            #[cfg(test)]
            Backend::Mock(_) => Ok(false),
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
}

impl TorrentEngine {
    /// Starts the librqbit session and prepares the download/staging folders.
    pub async fn new(
        app_data: PathBuf,
        downloads: &Downloads,
        hints: ReleaseHints,
    ) -> Result<Self, IpcError> {
        disk::ensure_dirs(&app_data)?;
        let backend = Backend::Live(LiveBackend::new(&app_data, downloads).await?);
        Ok(Self {
            backend,
            app_data,
            gate: Arc::new(Mutex::new(())),
            intake: Arc::new(intake::Intake::new()),
            hints,
        })
    }

    /// Drops session torrents SQLite no longer wants and re-adds rows the session lost.
    /// Called once at startup, after librqbit has loaded its own JSON persistence.
    pub async fn reconcile(&self, db: &Db) -> Result<(), IpcError> {
        let wanted = persist::session_slots(db).await?;
        let wanted_keys: HashSet<String> = wanted
            .iter()
            .map(|row| row.infohash.to_ascii_lowercase())
            .collect();
        let live = self.backend.infohashes();
        for hash in &live {
            if wanted_keys.contains(&hash.to_ascii_lowercase()) {
                continue;
            }
            if let Err(e) = self.backend.remove(hash, false).await {
                tracing::warn!(infohash = %hash, error = %e.message, "dropping a session torrent failed");
            }
        }
        let live_keys: HashSet<String> = live.iter().map(|hash| hash.to_ascii_lowercase()).collect();
        for row in wanted {
            let key = row.infohash.to_ascii_lowercase();
            if live_keys.contains(&key) {
                continue;
            }
            // ponytail: a .torrent add stores no magnet, so it cannot be rebuilt. Ceiling: persist the torrent bytes.
            let Some(magnet) = row.magnet else {
                tracing::warn!(infohash = %row.infohash, "session is missing a torrent-file add and it cannot be re-added");
                continue;
            };
            let paused = !matches!(
                row.state,
                TorrentState::Downloading | TorrentState::Seeding
            );
            let selected: Vec<usize> = row
                .files
                .iter()
                .filter(|f| f.selected)
                .map(|f| f.index as usize)
                .collect();
            let only_files = if row.files.is_empty() || selected.len() == row.files.len() {
                None
            } else {
                Some(selected)
            };
            let meta = TorrentMetadata {
                infohash: row.infohash.clone(),
                name: row.name.clone(),
                total_bytes: row.files.iter().map(|f| f.size_bytes).sum(),
                files: row.files,
            };
            let output = PathBuf::from(&row.save_path);
            if let Err(e) = self
                .backend
                .add(&AddSource::Magnet(magnet), &meta, &output, only_files, paused)
                .await
            {
                tracing::warn!(infohash = %row.infohash, error = %e.message, "re-adding a torrent failed");
            }
        }
        Ok(())
    }

    /// Pushes download settings into the running session: rate limits immediately,
    /// a new listen socket when the port, UPnP, or bind interface changed, and the
    /// active-download cap by pausing the newest extras or starting queued ones.
    pub async fn apply_downloads(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        downloads: &Downloads,
    ) -> Result<(), IpcError> {
        let restarted = self.backend.apply_listen(downloads).await?;
        self.backend.set_rate_limits(downloads);
        if restarted {
            self.reconcile(db).await?;
        }
        let max_active = downloads.max_active.get();
        let _gate = self.gate.lock().await;
        self.demote_locked(app, db, max_active).await?;
        self.promote_locked(app, db, max_active).await?;
        Ok(())
    }

    /// Metadata-only inspect (librqbit list-only). Writes no payload and persists nothing.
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
    ) -> Result<Torrent, IpcError> {
        let (mode, level) = match app {
            Some(app) => {
                let store = app.try_state::<SettingsStore>().ok_or_else(|| {
                    IpcError::new("settings_io", "settings are not loaded")
                })?;
                let settings = store.get().await?;
                (settings.mode, settings.safety.level)
            }
            // Unit tests call add without a Tauri app. A live window always has one.
            None => (Mode::Anime, SafetyLevel::Balanced),
        };
        let source = AddSource::from_args(magnet, torrent_path)?;
        if let AddSource::Magnet(m) = &source {
            let hash = magnet::infohash_from_magnet(m)?;
            if let Some(existing) = persist::get_by_infohash(db, &hash).await? {
                return reuse_existing(self, &source, existing).await;
            }
        }
        let mut meta = self.backend.inspect(&source).await?;

        // Policy and file selection do not take the queue lock. The lock only
        // covers the slot count and the insert, so a metadata fetch or a scan
        // event cannot stall pause and promotion.
        let trust = self.hints.get(&meta.infohash);
        let report = safety::evaluate(&meta, mode, level, trust);
        if let Some(app) = app {
            let _ = app.emit("enten:safety-status", &report);
        }
        // A file list narrows the policy selection. It does not waive a strict block.
        if report.blocked {
            for f in &report.files {
                if f.decision == safety::PreDecision::Block {
                    let _ = safety::record_event(
                        db,
                        Some(&meta.infohash),
                        None,
                        None,
                        Some(&f.path),
                        "pre_download",
                        "block",
                        f.reason.as_deref(),
                        None,
                    )
                    .await;
                }
            }
            return Err(IpcError::new(
                "safety_blocked",
                "torrent blocked by Safety Check",
            ));
        }

        let effective_indexes = apply_selection(&mut meta, &report, file_indexes.as_deref());
        let needed = MetaFile::selected_bytes(&meta.files);
        disk::check_space(&self.app_data, needed)?;
        let save_path = disk::quarantine_dir(&self.app_data, &meta.infohash);

        let (id, state, paused) = {
            let _gate = self.gate.lock().await;
            if let Some(existing) = persist::get_by_infohash(db, &meta.infohash).await? {
                drop(_gate);
                return reuse_existing(self, &source, existing).await;
            }
            let active = persist::count_active(db).await?;
            let (state, paused, queue_pos) = if active < max_active {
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
                db, &meta, magnet_str, save_path_str.as_ref(), state, queue_pos, mode_label(mode),
            )
            .await?;
            persist::insert_files(db, id, &meta.files).await?;
            safety::save_file_decisions(db, id, &report.files).await?;
            (id, state, paused)
        };

        for f in &report.files {
            if f.decision != safety::PreDecision::Allow {
                let _ = safety::record_event(
                    db,
                    Some(&meta.infohash),
                    Some(id),
                    None,
                    Some(&f.path),
                    "pre_download",
                    f.decision.as_str(),
                    f.reason.as_deref(),
                    None,
                )
                .await;
            }
        }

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

        let torrent = persist::get(db, id).await?;
        let kind = if state == TorrentState::Queued {
            "queued"
        } else {
            "state"
        };
        self.emit_event(app, &torrent, kind);
        Ok(torrent)
    }

    pub async fn list(&self, db: &Db, mode: Option<Mode>) -> Result<Vec<Torrent>, IpcError> {
        persist::list(db, mode.map(mode_label)).await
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
        // A queued torrent is already paused in the backend; only stop a running one.
        if matches!(
            current.state,
            TorrentState::Downloading | TorrentState::Seeding
        ) {
            self.backend.pause(&current.infohash).await?;
        }
        persist::update_state(db, id, TorrentState::Paused, None).await?;
        persist::update_queue_pos(db, id, None).await?;
        self.promote_locked(app, db, max_active).await?;
        let torrent = persist::get(db, id).await?;
        self.emit_event(app, &torrent, "state");
        Ok(torrent)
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
        if current.state == TorrentState::Scanning {
            return Ok(current);
        }
        let active = persist::count_active(db).await?;
        if active < max_active {
            self.backend.resume(&current.infohash).await?;
            persist::update_state(db, id, TorrentState::Downloading, None).await?;
            persist::update_queue_pos(db, id, None).await?;
        } else {
            // No free slot: keep it paused in the backend and park it in the queue.
            let pos = persist::next_queue_pos(db).await?;
            persist::update_state(db, id, TorrentState::Queued, None).await?;
            persist::update_queue_pos(db, id, Some(pos)).await?;
        }
        let torrent = persist::get(db, id).await?;
        let kind = if torrent.state == TorrentState::Queued {
            "queued"
        } else {
            "state"
        };
        self.emit_event(app, &torrent, kind);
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
        // Best-effort: the torrent may already be gone from the backend.
        let _ = self.backend.remove(&current.infohash, delete_files).await;
        if delete_files {
            disk::remove_incomplete(&self.app_data, &current.infohash);
        }
        persist::remove(db, id).await?;
        self.promote_locked(app, db, max_active).await?;
        self.emit_event(app, &current, "state");
        Ok(())
    }

    pub async fn reorder(
        &self,
        _app: Option<&AppHandle>,
        db: &Db,
        ids: Vec<i64>,
    ) -> Result<Vec<Torrent>, IpcError> {
        let _gate = self.gate.lock().await;
        persist::set_queue_order(db, &ids).await?;
        persist::list(db, None).await
    }

    pub async fn set_files(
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
        let torrent = persist::get(db, id).await?;
        self.emit_event(app, &torrent, "state");
        Ok(torrent)
    }

    /// Emits `enten:torrent-stats` once a second while any torrent is active,
    /// and stages finished torrents out of `.incomplete`.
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
        });

        let engine = self.clone();
        tauri::async_runtime::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(1));
            interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
            loop {
                interval.tick().await;
                if let Err(e) = engine.tick(&app, &db).await {
                    tracing::warn!(error = %e.message, "torrent stats tick failed");
                }
            }
        });
    }

    async fn tick(&self, app: &AppHandle, db: &Db) -> Result<(), IpcError> {
        let active = persist::list_active(db).await?;
        if active.is_empty() {
            return Ok(());
        }
        let mut items = Vec::new();
        let mut finished = Vec::new();
        for t in &active {
            let Some(stats) = self.backend.stats(&t.infohash) else {
                continue;
            };
            items.push(stats_item(t.id, t.state, &stats));
            if stats.finished && t.state == TorrentState::Downloading {
                finished.push((t.id, stats.total_bytes));
            }
        }
        if !items.is_empty() {
            let _ = app.emit("enten:torrent-stats", json!({ "items": items }));
        }
        if !finished.is_empty() {
            let max_active = app
                .state::<SettingsStore>()
                .get()
                .await
                .map(|s| s.downloads.max_active.get())
                .unwrap_or(DEFAULT_MAX_ACTIVE);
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
        Ok(())
    }

    /// Runs post-download Safety Check (magic bytes + OS scan) on a torrent's
    /// quarantined files. On pass, stages to `completed` and emits
    /// `enten:download-completed`; on fail, the row goes to `error` as `safety: <reason>`.
    pub async fn scan_torrent(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        torrent_id: i64,
        mode: Mode,
        safety_cfg: &Safety,
    ) -> Result<SafetyReport, IpcError> {
        let torrent = persist::get(db, torrent_id).await?;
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
        let Some(root) = download_files_dir(&self.app_data, &torrent.infohash) else {
            if torrent.state == TorrentState::Completed {
                return Ok(safety::passed_report(&torrent.infohash, mode, safety_cfg.level));
            }
            return Err(IpcError::new(
                "safety_missing",
                "downloaded files are not on disk",
            ));
        };
        let already_completed = torrent.state == TorrentState::Completed;
        let (fail_reason, report) =
            safety::scan_torrent_files(db, &torrent, &root, mode, safety_cfg).await?;

        if let Some(app) = app {
            let _ = app.emit("enten:safety-status", &report);
        }

        match fail_reason {
            None if already_completed => {}
            None => {
                disk::stage_completed(&self.app_data, &torrent.infohash)?;
                let done = if torrent.done_bytes > 0 {
                    torrent.done_bytes
                } else {
                    torrent.size_bytes.unwrap_or(0)
                };
                persist::set_completed(db, torrent.id, done).await?;
                if let Some(app) = app {
                    let _ = app.emit(
                        "enten:download-completed",
                        json!({ "id": torrent.id, "unitIds": Vec::<i64>::new() }),
                    );
                }
            }
            Some(reason) => {
                // A sibling that passed stays in quarantine with the one that failed.
                let error = format!("safety: {reason}");
                persist::update_state(db, torrent.id, TorrentState::Error, Some(error)).await?;
            }
        }

        let done = persist::get(db, torrent.id).await?;
        self.emit_event(app, &done, if report.blocked { "error" } else { "completed" });
        Ok(report)
    }

    /// ponytail: M04/M05 stop seeding on completion. The row stays `scanning`
    /// until the scan passes, so a crash or a failed scan cannot look finished.
    /// The scan itself runs in the background so the stats loop does not wait
    /// on Defender. Seed ratio/hours and the real library move are M08.
    async fn complete(&self, app: &AppHandle, db: &Db, torrent: &Torrent, total: i64) -> Result<(), IpcError> {
        persist::update_state(db, torrent.id, TorrentState::Scanning, None).await?;
        persist::set_done_bytes(db, torrent.id, total).await?;
        let _ = self.backend.remove(&torrent.infohash, false).await;
        if let Ok(updated) = persist::get(db, torrent.id).await {
            self.emit_event(Some(app), &updated, "state");
        }
        let engine = self.clone();
        let (app, db, id) = (app.clone(), db.clone(), torrent.id);
        tauri::async_runtime::spawn(async move {
            let (mode, safety_cfg) = safety_settings(&app).await;
            if let Err(e) = engine.scan_torrent(Some(&app), &db, id, mode, &safety_cfg).await {
                tracing::warn!(error = %e.message, "safety scan failed");
                let _ = persist::update_state(
                    &db,
                    id,
                    TorrentState::Error,
                    Some(format!("safety: {}", e.message)),
                )
                .await;
            }
        });
        Ok(())
    }

    /// Re-runs Safety Check for rows left in `scanning` by a crash or a restart.
    async fn resume_safety_scans(&self, app: &AppHandle, db: &Db) -> Result<(), IpcError> {
        let ids = persist::ids_in_state(db, TorrentState::Scanning).await?;
        for id in ids {
            let (mode, safety_cfg) = safety_settings(app).await;
            if let Err(e) = self.scan_torrent(Some(app), db, id, mode, &safety_cfg).await {
                tracing::warn!(error = %e.message, "safety scan resume failed");
                let _ = persist::update_state(
                    db,
                    id,
                    TorrentState::Error,
                    Some(format!("safety: {}", e.message)),
                )
                .await;
            }
        }
        Ok(())
    }

    /// Pauses the newest downloads until the active count fits `max_active`.
    /// Caller holds `gate`.
    async fn demote_locked(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
    ) -> Result<(), IpcError> {
        loop {
            if persist::count_active(db).await? <= max_active {
                return Ok(());
            }
            let Some((id, infohash)) = persist::latest_downloading(db).await? else {
                return Ok(());
            };
            self.backend.pause(&infohash).await?;
            let pos = persist::next_queue_pos(db).await?;
            if let Err(e) = persist::update_state(db, id, TorrentState::Queued, None).await {
                let _ = self.backend.resume(&infohash).await;
                return Err(e);
            }
            if let Err(e) = persist::update_queue_pos(db, id, Some(pos)).await {
                let _ = persist::update_state(db, id, TorrentState::Downloading, None).await;
                let _ = self.backend.resume(&infohash).await;
                return Err(e);
            }
            let torrent = persist::get(db, id).await?;
            self.emit_event(app, &torrent, "queued");
        }
    }

    /// Promotes queued torrents into free download slots, lowest `queue_pos` first.
    /// Caller holds `gate` — this is the same lock `add` uses for the slot decision.
    async fn promote_locked(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
    ) -> Result<(), IpcError> {
        loop {
            if persist::count_active(db).await? >= max_active {
                break;
            }
            let Some(next) = persist::next_queued(db).await? else {
                break;
            };
            self.backend.resume(&next.infohash).await?;
            persist::update_state(db, next.id, TorrentState::Downloading, None).await?;
            persist::update_queue_pos(db, next.id, None).await?;
            let torrent = persist::get(db, next.id).await?;
            self.emit_event(app, &torrent, "state");
        }
        Ok(())
    }

    fn emit_event(&self, app: Option<&AppHandle>, torrent: &Torrent, kind: &str) {
        if let Some(app) = app {
            let _ = app.emit(
                "enten:torrent-event",
                json!({ "id": torrent.id, "kind": kind, "torrent": torrent }),
            );
        }
    }

    #[cfg(test)]
    fn with_mock(mock: mock::MockBackend, app_data: PathBuf) -> Self {
        Self {
            backend: Backend::Mock(mock),
            app_data,
            gate: Arc::new(Mutex::new(())),
            intake: Arc::new(intake::Intake::new()),
            hints: ReleaseHints::new(),
        }
    }
}

fn download_files_dir(app_data: &Path, infohash: &str) -> Option<PathBuf> {
    let quarantine = disk::quarantine_dir(app_data, infohash);
    if quarantine.exists() {
        return Some(quarantine);
    }
    let completed = disk::completed_root(app_data).join(infohash);
    completed.exists().then_some(completed)
}

fn mode_label(mode: Mode) -> &'static str {
    match mode {
        Mode::Anime => "anime",
        Mode::Manga => "manga",
    }
}

fn default_safety() -> (Mode, Safety) {
    (
        Mode::Anime,
        Safety {
            level: SafetyLevel::Balanced,
            scan_enabled: true,
            blocklist_urls: Vec::new(),
        },
    )
}

async fn safety_settings(app: &AppHandle) -> (Mode, Safety) {
    match app.try_state::<SettingsStore>() {
        Some(store) => store.get().await.ok().map_or_else(default_safety, |s| (s.mode, s.safety)),
        None => default_safety(),
    }
}

async fn reuse_existing(
    engine: &TorrentEngine,
    source: &AddSource,
    existing: Torrent,
) -> Result<Torrent, IpcError> {
    let _gate = engine.gate.lock().await;
    if engine.backend.contains(&existing.infohash) || !state_needs_backend(existing.state) {
        return Ok(existing);
    }
    let paused = !matches!(existing.state, TorrentState::Downloading | TorrentState::Seeding);
    let indexes: Vec<usize> = existing
        .files
        .iter()
        .filter(|file| file.selected)
        .map(|file| file.index as usize)
        .collect();
    let output = PathBuf::from(&existing.save_path);
    let meta = TorrentMetadata {
        infohash: existing.infohash.clone(),
        name: existing.name.clone(),
        total_bytes: existing.size_bytes.unwrap_or(0),
        files: existing.files.clone(),
    };
    drop(_gate);
    engine
        .backend
        .add(source, &meta, &output, Some(indexes), paused)
        .await?;
    Ok(existing)
}

fn state_needs_backend(state: TorrentState) -> bool {
    matches!(
        state,
        TorrentState::Downloading | TorrentState::Queued | TorrentState::Paused | TorrentState::Seeding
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

fn stats_item(id: i64, state: TorrentState, stats: &BackendStats) -> TorrentStats {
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
        file_progress: stats.file_progress.clone(),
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
        mock.add_fixture(&AddSource::Magnet(mag_a.clone()), meta(ih_a, &[("a.mkv", 4096)]));
        mock.add_fixture(&AddSource::Magnet(mag_b.clone()), meta(ih_b, &[("b.mkv", 4096)]));
        let engine = engine_with(mock.clone(), &dir);

        // First add fills the single slot; second is queued.
        let a = engine
            .add(None, &db, MAX_ONE, Some(mag_a), None, None)
            .await
            .unwrap();
        assert_eq!(a.state, TorrentState::Downloading);
        let b = engine
            .add(None, &db, MAX_ONE, Some(mag_b), None, None)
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

    #[tokio::test]
    async fn remove_forwards_delete_files_flag_both_ways() {
        let (db, dir) = temp().await;
        let mock = MockBackend::default();
        let ih_keep = "1111111111111111111111111111111111111111";
        let ih_wipe = "2222222222222222222222222222222222222222";
        let mag_keep = magnet_for(ih_keep);
        let mag_wipe = magnet_for(ih_wipe);
        mock.add_fixture(&AddSource::Magnet(mag_keep.clone()), meta(ih_keep, &[("k.mkv", 10)]));
        mock.add_fixture(&AddSource::Magnet(mag_wipe.clone()), meta(ih_wipe, &[("w.mkv", 10)]));
        let engine = engine_with(mock.clone(), &dir);

        let keep = engine
            .add(None, &db, MAX_THREE, Some(mag_keep), None, None)
            .await
            .unwrap();
        let wipe = engine
            .add(None, &db, MAX_THREE, Some(mag_wipe), None, None)
            .await
            .unwrap();

        engine.remove(None, &db, MAX_THREE, keep.id, false).await.unwrap();
        engine.remove(None, &db, MAX_THREE, wipe.id, true).await.unwrap();

        assert_eq!(
            mock.removals(),
            vec![(ih_keep.to_string(), false), (ih_wipe.to_string(), true)]
        );
        assert!(engine.list(&db, None).await.unwrap().is_empty());
    }
}
