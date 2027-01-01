//! Files that come straight from a host over HTTPS, next to the torrents (F64).
//!
//! They follow the same rules: one download limit for both, Pause all, the VPN guard, battery and metered holds, the
//! disk reserve, "boost what's next", and the Safety Check before a file counts as done. What is their own is the
//! queue, because hosts allow only so many files at once.
//!
//! Where the links come from is not this module's business: today the user pastes them, later sources bring them (M17).

mod fetch;
mod link;
mod store;
#[cfg(test)]
mod tests;
mod types;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};
use tokio::sync::{Mutex, watch};
use tokio::task::JoinHandle;

use self::fetch::{End, Job, Live};
use self::store::NewTransfer;
use self::types::{DirectStats, Hold};
use super::boost::Plan;
use super::power::PowerReason;
use super::types::{MetaFile, TorrentMetadata, TorrentState};
use super::{TorrentEngine, WAITING_SPACE, disk, filed, guard, net};
use crate::db::Db;
use crate::error::IpcError;
use crate::library;
use crate::lock::library_events_allowed;
use crate::quiet;
use crate::safety::{self, FileReport, PreDecision, ScanTarget, TrustFlags};
use crate::settings::{Mode, Safety, Settings};
use crate::sources::Bind;

pub use self::types::{DirectList, DirectTransfer};

/// Added to the name while a file is on its way, so nothing mistakes half a video for a whole one.
const PART: &str = "part";

/// `error` of a download whose host cannot be reached right now. It is still downloading: the next try comes by itself.
const WAITING_CONNECTION: &str = "waiting_connection";

/// How much the newest second counts in the speed that is shown. Hosts send in bursts.
const SPEED_WEIGHT: f64 = 0.4;

/// A download that has a connection.
struct Running {
    host: String,
    live: Arc<Live>,
    stop: watch::Sender<bool>,
    task: JoinHandle<Result<End, IpcError>>,
    /// Bytes at the last tick, and the speed since then.
    seen: (Instant, u64),
    bps: f64,
    /// What its row says about the connection.
    offline: bool,
}

/// Where a download was when its connection closed.
struct Reached {
    end: Result<End, IpcError>,
    done: i64,
    total: Option<i64>,
}

impl Running {
    /// Waits for the last bytes to be on the disk.
    async fn finish(self) -> Reached {
        let _ = self.stop.send(true);
        let end = self
            .task
            .await
            .unwrap_or_else(|e| Err(IpcError::new("direct", e.to_string())));
        Reached {
            end,
            done: self.live.done.load(Ordering::Relaxed) as i64,
            total: self.live.total(),
        }
    }

    fn measure(&mut self, now: Instant) {
        let done = self.live.done.load(Ordering::Relaxed);
        let (at, before) = self.seen;
        let secs = now.duration_since(at).as_secs_f64();
        if secs < 0.2 {
            return;
        }
        // A host that cannot continue a file starts it over. Then there are fewer bytes than before.
        let fresh = done.saturating_sub(before) as f64 / secs;
        self.bps = if self.bps == 0.0 {
            fresh
        } else {
            self.bps + (fresh - self.bps) * SPEED_WEIGHT
        };
        self.seen = (now, done);
    }

    fn stats(&self, id: i64) -> DirectStats {
        let done = self.live.done.load(Ordering::Relaxed) as i64;
        let total = self.live.total();
        let bps = self.bps as i64;
        DirectStats {
            id,
            done_bytes: done,
            total_bytes: total,
            download_bps: bps,
            eta_secs: total
                .filter(|_| bps > 0)
                .map(|total| (total - done).max(0) / bps),
        }
    }
}

#[derive(Default)]
struct Queue {
    running: HashMap<i64, Running>,
    hold: Option<Hold>,
}

/// Facade managed by Tauri, next to [`TorrentEngine`]. Clone-cheap.
#[derive(Clone)]
pub struct DirectEngine {
    torrents: TorrentEngine,
    app_data: PathBuf,
    /// Everything that starts, stops or moves a download holds this.
    queue: Arc<Mutex<Queue>>,
    /// For the tray, like the pair in `TorrentEngine`.
    active: Arc<AtomicUsize>,
    down_bps: Arc<AtomicU64>,
}

impl DirectEngine {
    pub fn new(app_data: PathBuf, torrents: TorrentEngine) -> Self {
        Self {
            torrents,
            app_data,
            queue: Arc::default(),
            active: Arc::default(),
            down_bps: Arc::default(),
        }
    }

    /// Puts back in line what a quit or a crash interrupted, then follows the queue once a second.
    pub fn start(&self, app: AppHandle, db: Db) {
        let engine = self.clone();
        tauri::async_runtime::spawn(async move {
            match engine.recover(&db).await {
                Ok(unchecked) => {
                    for id in unchecked {
                        engine.spawn_scan(Some(&app), &db, id);
                    }
                }
                Err(e) => {
                    tracing::warn!(error = %e.message, "direct downloads were not restored");
                }
            }
            let mut interval = tokio::time::interval(Duration::from_secs(1));
            interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
            let mut seconds = 0;
            let mut news = db.written();
            loop {
                interval.tick().await;
                if quiet::leaves_out(&mut seconds) {
                    continue;
                }
                // Before the reads: what is written while they run is news for the next turn.
                news.borrow_and_update();
                let Some(settings) = net::load_settings(&app).await else {
                    continue;
                };
                match engine.tick(Some(&app), &db, &settings).await {
                    Ok(true) => crate::engine::rest(&mut news).await,
                    Ok(false) => {}
                    Err(e) => tracing::warn!(error = %e.message, "direct download tick failed"),
                }
            }
        });
    }

    /// Returns the files that still have to pass the Safety Check.
    async fn recover(&self, db: &Db) -> Result<Vec<i64>, IpcError> {
        let mut unchecked = Vec::new();
        for row in store::list(db, None).await? {
            match row.state {
                TorrentState::Completed => continue,
                TorrentState::Scanning => unchecked.push(row.id),
                TorrentState::Error if is_held(&row) => continue,
                _ => {
                    let done = fetch::file_len(&self.part_path(&row)).await as i64;
                    if done != row.done_bytes {
                        store::set_progress(db, row.id, done, None).await?;
                    }
                    if row.state == TorrentState::Downloading {
                        store::enqueue(db, row.id, true).await?;
                    }
                }
            }
        }
        Ok(unchecked)
    }

    /// What is behind a link, in the shape the Safety Check reads. Nothing is saved.
    pub async fn inspect(
        &self,
        settings: &Settings,
        mode: Mode,
        raw_url: &str,
    ) -> Result<TorrentMetadata, IpcError> {
        let url = link::parse(raw_url)?;
        let remote = fetch::probe(&self.client(settings).await?, &url).await?;
        Ok(metadata(
            key_of(mode, url.as_str()),
            remote.name,
            remote.size,
        ))
    }

    /// Checks the file's name and size, and puts it in line. A link that is already here is not added twice.
    pub async fn add(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
        mode: Mode,
        raw_url: &str,
        series_id: Option<i64>,
    ) -> Result<DirectTransfer, IpcError> {
        let url = link::parse(raw_url)?;
        let key = key_of(mode, url.as_str());
        if let Some(existing) = store::by_key(db, &key).await? {
            return Ok(self.with_folder(existing));
        }
        let remote = fetch::probe(&self.client(settings).await?, &url).await?;
        let meta = metadata(key.clone(), remote.name.clone(), remote.size);
        self.check_before(db, settings, mode, &meta).await?;
        if settings.storage.preflight {
            disk::check_space(&self.app_data, meta.total_bytes, &settings.storage)?;
        }

        let mut queue = self.queue.lock().await;
        // A second click while the host was still answering.
        if let Some(existing) = store::by_key(db, &key).await? {
            return Ok(self.with_folder(existing));
        }
        let id = store::insert(
            db,
            NewTransfer {
                mode: mode.as_str(),
                key,
                host: host_label(&url),
                url: url.into(),
                name: remote.name,
                size_bytes: remote.size.map(|size| size as i64),
                validator: remote.validator,
                resumable: remote.resumable,
                series_id,
            },
        )
        .await?;
        self.fill(&mut queue, app, db, settings).await?;
        self.emit_changed(app, id);
        self.row(db, &queue, id).await
    }

    /// The same rules a torrent's files go through. There is only one file, so a skipped file is a refused link.
    async fn check_before(
        &self,
        db: &Db,
        settings: &Settings,
        mode: Mode,
        meta: &TorrentMetadata,
    ) -> Result<(), IpcError> {
        let mut report = safety::evaluate(meta, mode, settings.safety.level, TrustFlags::default());
        safety::recall(db, &settings.safety, &mut report, false).await?;
        let Some(file) = report.files.first() else {
            return Ok(());
        };
        if !report.blocked && file.selected {
            return Ok(());
        }
        let refused = FileReport {
            decision: PreDecision::Block,
            ..file.clone()
        };
        let _ = safety::record_decisions(db, &meta.infohash, None, &[refused], |_| true).await;
        Err(IpcError::new(
            "safety_blocked",
            "The Safety Check does not let this kind of file in.",
        ))
    }

    pub async fn list(&self, db: &Db, mode: Option<Mode>) -> Result<DirectList, IpcError> {
        let queue = self.queue.lock().await;
        let rows = store::list(db, mode.map(Mode::as_str)).await?;
        Ok(DirectList {
            hold: queue.hold,
            transfers: rows
                .into_iter()
                .map(|row| self.with_live(&queue, row))
                .collect(),
        })
    }

    pub async fn pause(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
        id: i64,
    ) -> Result<DirectTransfer, IpcError> {
        let mut queue = self.queue.lock().await;
        let row = store::get(db, id).await?;
        if matches!(row.state, TorrentState::Queued | TorrentState::Downloading) {
            self.stop(&mut queue, db, id).await?;
            store::set_state(db, id, TorrentState::Paused, None).await?;
            self.fill(&mut queue, app, db, settings).await?;
            self.emit_changed(app, id);
        }
        self.row(db, &queue, id).await
    }

    /// Back in line. One that stopped on an error gets another chance, but not one the Safety Check holds.
    pub async fn resume(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
        id: i64,
    ) -> Result<DirectTransfer, IpcError> {
        let mut queue = self.queue.lock().await;
        let row = store::get(db, id).await?;
        match row.state {
            TorrentState::Error if is_held(&row) => {
                return Err(IpcError::new(
                    "safety_blocked",
                    "The Safety Check holds this file.",
                ));
            }
            // The file is here and fine. Only its way into the library failed.
            TorrentState::Error if filed::is_unfiled(row.state, row.error.as_deref()) => {
                store::set_state(db, id, TorrentState::Scanning, None).await?;
                self.spawn_scan(app, db, id);
                self.emit_changed(app, id);
            }
            TorrentState::Paused | TorrentState::Error => {
                store::enqueue(db, id, false).await?;
                self.fill(&mut queue, app, db, settings).await?;
                self.emit_changed(app, id);
            }
            _ => {}
        }
        self.row(db, &queue, id).await
    }

    /// First in line. It starts as soon as its host has room.
    pub async fn move_first(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
        id: i64,
    ) -> Result<DirectTransfer, IpcError> {
        let mut queue = self.queue.lock().await;
        store::place_first(db, id).await?;
        self.fill(&mut queue, app, db, settings).await?;
        self.emit_changed(app, id);
        self.row(db, &queue, id).await
    }

    /// Half a file is of no use to anyone, so only a finished one can stay behind.
    pub async fn remove(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
        id: i64,
        delete_file: bool,
    ) -> Result<(), IpcError> {
        let mut queue = self.queue.lock().await;
        let row = store::get(db, id).await?;
        self.stop(&mut queue, db, id).await?;
        if delete_file || row.state != TorrentState::Completed {
            library::delete_files(app, db, &self.app_data, library::Brought::ByDirect(id)).await?;
            disk::remove_files(&self.app_data, &row.key).await;
        }
        store::remove(db, id).await?;
        self.fill(&mut queue, app, db, settings).await?;
        self.emit_changed(app, id);
        Ok(())
    }

    pub async fn get(&self, db: &Db, id: i64) -> Result<DirectTransfer, IpcError> {
        store::get(db, id).await
    }

    /// *Check again*, for one the Safety Check holds.
    pub async fn check_again(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        id: i64,
    ) -> Result<(), IpcError> {
        let _queue = self.queue.lock().await;
        let row = store::get(db, id).await?;
        if row.state != TorrentState::Error || !is_held(&row) {
            return Err(IpcError::new("safety_busy", "nothing holds this download"));
        }
        store::set_state(db, id, TorrentState::Scanning, None).await?;
        self.spawn_scan(app, db, id);
        self.emit_changed(app, id);
        Ok(())
    }

    pub async fn mode(&self, db: &Db, id: i64) -> Result<Mode, IpcError> {
        store::mode(db, id).await
    }

    pub async fn busy(&self, db: &Db) -> Result<bool, IpcError> {
        store::has_busy(db).await
    }

    /// How many are downloading, and how fast together. From the last tick.
    pub fn rates(&self) -> (usize, u64) {
        (
            self.active.load(Ordering::Relaxed),
            self.down_bps.load(Ordering::Relaxed),
        )
    }

    /// True when nothing runs and nothing waits in line: the next one is a write to the database.
    async fn tick(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
    ) -> Result<bool, IpcError> {
        let mut queue = self.queue.lock().await;
        self.reap(&mut queue, app, db).await?;
        let waits = self.fill(&mut queue, app, db, settings).await?;

        let now = Instant::now();
        let mut items = Vec::with_capacity(queue.running.len());
        let mut turned = Vec::new();
        for (id, running) in &mut queue.running {
            running.measure(now);
            items.push(running.stats(*id));
            let offline = running.live.offline.load(Ordering::Relaxed);
            if std::mem::replace(&mut running.offline, offline) != offline {
                turned.push((*id, offline));
            }
        }
        for (id, offline) in turned {
            let waiting = offline.then(|| WAITING_CONNECTION.to_string());
            store::set_state(db, id, TorrentState::Downloading, waiting).await?;
            self.emit_changed(app, id);
        }
        let down_bps: i64 = items.iter().map(|item| item.download_bps).sum();
        let down_bps = down_bps.max(0) as u64;
        let was = (
            self.active.swap(items.len(), Ordering::Relaxed),
            self.down_bps.swap(down_bps, Ordering::Relaxed),
        );
        if was != (items.len(), down_bps) {
            crate::desktop::menu_changed();
        }
        let was_active = was.0 > 0;
        // Once more when the last one stops, so nothing keeps showing its speed.
        if (was_active || !items.is_empty())
            && let Some(app) = app
            && library_events_allowed(app)
        {
            let _ = app.emit("enten:direct-stats", StatsEvent { items: &items });
        }
        Ok(items.is_empty() && !waits)
    }

    /// Takes the downloads whose task ended out of the queue. Complete ones go to the Safety Check.
    async fn reap(
        &self,
        queue: &mut Queue,
        app: Option<&AppHandle>,
        db: &Db,
    ) -> Result<(), IpcError> {
        let ended: Vec<i64> = queue
            .running
            .iter()
            .filter(|(_, running)| running.task.is_finished())
            .map(|(id, _)| *id)
            .collect();
        for id in ended {
            let Some(running) = queue.running.remove(&id) else {
                continue;
            };
            let Reached { end, done, total } = running.finish().await;
            let complete = matches!(end, Ok(End::Complete));
            // Now its size is known for certain, whatever the host said before.
            store::set_progress(db, id, done, if complete { Some(done) } else { total }).await?;
            let moved = match end {
                Ok(_) => store::get(db, id)
                    .await
                    .and_then(|row| self.quarantine(&row)),
                Err(e) => Err(e),
            };
            match moved {
                Ok(()) => {
                    store::set_state(db, id, TorrentState::Scanning, None).await?;
                    self.spawn_scan(app, db, id);
                }
                Err(e) => {
                    store::set_state(db, id, TorrentState::Error, Some(e.message)).await?;
                }
            }
            self.emit_changed(app, id);
        }
        Ok(())
    }

    /// Puts the line in order and starts what may start, or stops everything while something holds the app.
    /// True while somebody is in the line, or may be.
    async fn fill(
        &self,
        queue: &mut Queue,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
    ) -> Result<bool, IpcError> {
        let hold = self.hold(settings).await;
        if hold != queue.hold {
            queue.hold = hold;
            self.emit_changed(app, 0);
        }
        if hold.is_some() {
            let ids: Vec<i64> = queue.running.keys().copied().collect();
            for id in ids {
                self.stop(queue, db, id).await?;
                store::enqueue(db, id, true).await?;
                self.emit_changed(app, id);
            }
            // Held: the line is not read, and what lifts the hold is not a write.
            return Ok(true);
        }

        let limits = &settings.direct_sources;
        let line = self.settle_line(app, db, settings).await?;
        let waits = !line.is_empty();
        for id in line {
            if queue.running.len() >= limits.max_parallel {
                break;
            }
            let row = store::get(db, id).await?;
            let same_host = queue.running.values().filter(|it| it.host == row.host);
            if same_host.count() >= limits.per_host
                || !self.has_room(app, db, settings, &row).await?
            {
                continue;
            }
            let state = match self.launch(settings, &row).await {
                Ok(running) => {
                    queue.running.insert(id, running);
                    (TorrentState::Downloading, None)
                }
                Err(e) => (TorrentState::Error, Some(e.message)),
            };
            store::set_state(db, id, state.0, state.1).await?;
            self.emit_changed(app, id);
        }
        Ok(waits)
    }

    /// Who is next, front first, with "boost what's next" applied. Saves the order when it is a new one.
    async fn settle_line(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
    ) -> Result<Vec<i64>, IpcError> {
        let rows = store::line_rows(db).await?;
        let mut waiting: Vec<_> = rows
            .iter()
            .filter(|row| row.state == TorrentState::Queued)
            .collect();
        waiting.sort_by_key(|row| (row.queue_pos, row.id));
        let plan = Plan::new(
            &rows,
            settings.downloads.auto_priority_next,
            settings.downloads.queue_order,
        );
        let moved = waiting
            .iter()
            .map(|row| row.id)
            .ne(plan.line.iter().copied());
        let marked = rows
            .iter()
            .any(|row| row.boosted != plan.boosted.contains(&row.id));
        if moved || marked {
            let boosted: Vec<i64> = plan.boosted.iter().copied().collect();
            store::save_line(db, &plan.line, &boosted).await?;
            self.emit_changed(app, 0);
        }
        Ok(plan.line)
    }

    /// Marks a file the disk has no room for. It stays in line and starts once there is.
    async fn has_room(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
        row: &DirectTransfer,
    ) -> Result<bool, IpcError> {
        let left = row.size_bytes.unwrap_or(0) - row.done_bytes;
        let fits = disk::check_space(&self.app_data, left, &settings.storage).is_ok();
        let marked = row.error.as_deref() == Some(WAITING_SPACE);
        if fits == marked {
            let error = (!fits).then(|| WAITING_SPACE.to_string());
            store::set_state(db, row.id, TorrentState::Queued, error).await?;
            self.emit_changed(app, row.id);
        }
        Ok(fits)
    }

    async fn launch(&self, settings: &Settings, row: &DirectTransfer) -> Result<Running, IpcError> {
        let client = self.client(settings).await?;
        let part = self.part_path(row);
        if let Some(folder) = part.parent() {
            tokio::fs::create_dir_all(folder).await.map_err(io)?;
        }
        let job = Job {
            url: link::parse(&row.url)?,
            part,
            size: row.size_bytes.map(|size| size.max(0) as u64),
            resumable: row.resumable,
            validator: row.validator.clone(),
        };
        let done = row.done_bytes.max(0) as u64;
        let live = Arc::new(Live::default());
        live.done.store(done, Ordering::Relaxed);
        live.total.store(job.size.unwrap_or(0), Ordering::Relaxed);
        let (stop, stopped) = watch::channel(false);
        let task = tokio::spawn({
            let (live, torrents) = (live.clone(), self.torrents.clone());
            async move { fetch::download(&client, &job, &live, &torrents, stopped).await }
        });
        Ok(Running {
            host: row.host.clone(),
            live,
            stop,
            task,
            seen: (Instant::now(), done),
            bps: 0.0,
            offline: false,
        })
    }

    /// Ends the connection and writes down how far it got. The caller decides what the row becomes.
    async fn stop(&self, queue: &mut Queue, db: &Db, id: i64) -> Result<(), IpcError> {
        if let Some(running) = queue.running.remove(&id) {
            let reached = running.finish().await;
            store::set_progress(db, id, reached.done, reached.total).await?;
        }
        Ok(())
    }

    async fn hold(&self, settings: &Settings) -> Option<Hold> {
        if self.torrents.pause_all_status() {
            return Some(Hold::PauseAll);
        }
        let adapter_gone = settings
            .downloads
            .bound_interface()
            .is_some_and(|name| !guard::interface_up(name));
        if adapter_gone || self.torrents.guard.lock().await.is_holding() {
            return Some(Hold::Vpn);
        }
        if !self.torrents.power_paused() {
            return None;
        }
        Some(match self.torrents.power_reason() {
            Some(PowerReason::Gaming) => Hold::Gaming,
            Some(PowerReason::Away) => Hold::Away,
            Some(PowerReason::Week) => Hold::Week,
            _ => Hold::Power,
        })
    }

    /// Made for each download, so it always has the proxy and the adapter of this moment.
    async fn client(&self, settings: &Settings) -> Result<reqwest::Client, IpcError> {
        let bind = guard::bind_of(&settings.downloads);
        if bind == Bind::Down {
            return Err(IpcError::new(
                "vpn_down",
                "The network adapter that downloads use is not connected.",
            ));
        }
        let proxy = TorrentEngine::http_proxy_url(settings).await;
        fetch::client(proxy.as_deref(), bind)
    }

    fn part_path(&self, row: &DirectTransfer) -> PathBuf {
        disk::incomplete_dir(&self.app_data, &row.key).join(format!("{}.{PART}", row.name))
    }

    /// Gives a complete file its real name, in the folder where nothing is trusted yet.
    fn quarantine(&self, row: &DirectTransfer) -> Result<(), IpcError> {
        let folder = disk::quarantine_dir(&self.app_data, &row.key);
        std::fs::create_dir_all(&folder).map_err(io)?;
        std::fs::rename(self.part_path(row), folder.join(&row.name)).map_err(io)?;
        let _ = std::fs::remove_dir(disk::incomplete_dir(&self.app_data, &row.key));
        Ok(())
    }

    /// In the background: Defender can take a while, and the others should not wait for it.
    fn spawn_scan(&self, app: Option<&AppHandle>, db: &Db, id: i64) {
        let (engine, app, db) = (self.clone(), app.cloned(), db.clone());
        tokio::spawn(async move {
            let safety = match &app {
                Some(app) => super::safety_settings(app).await,
                None => super::default_safety(),
            };
            if let Err(e) = engine.scan(app.as_ref(), &db, id, &safety).await {
                tracing::warn!(error = %e.message, "safety check of a direct download failed");
                let error = Some(format!("safety: {}", e.message));
                let _ = store::set_state(&db, id, TorrentState::Error, error).await;
            }
            engine.emit_changed(app.as_ref(), id);
            // A failed check, or a download removed meanwhile, is not news to announce.
            if let Some(app) = &app
                && let Ok(row) = store::get(&db, id).await
                && row.state == TorrentState::Completed
            {
                let series = store::series_id(&db, id).await.ok().flatten();
                crate::desktop::notify_finished(app, &row.name, series).await;
            }
        });
    }

    async fn scan(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        id: i64,
        safety: &Safety,
    ) -> Result<(), IpcError> {
        let row = store::get(db, id).await?;
        let mode = store::mode(db, id).await?;
        let size = row.size_bytes.map(|size| size as u64);
        let meta = metadata(row.key.clone(), row.name.clone(), size);
        let target = ScanTarget {
            infohash: &row.key,
            name: &row.name,
            torrent_id: None,
            files: &meta.files,
            is_fetched: true,
        };
        let root = disk::quarantine_dir(&self.app_data, &row.key);
        // Enten closed while it was moving: it passed the check before that.
        let moved = !root.join(&row.name).is_file() && store::has_place(db, id).await?;
        let failed = if moved {
            None
        } else {
            safety::scan_files(db, &target, &root, mode, safety)
                .await?
                .0
        };
        if store::by_key(db, &row.key).await?.is_none() {
            // Removed while it was checked.
            return Ok(());
        }
        if let Some(reason) = failed {
            let error = Some(format!("safety: {reason}"));
            return store::set_state(db, id, TorrentState::Error, error).await;
        }
        let release = library::Release {
            mode,
            name: &row.name,
            from: library::From::Direct(id),
            folder: &root,
            files: vec![library::Incoming {
                path: row.name.clone(),
                torrent_file_id: None,
            }],
            pack: false,
        };
        let series = store::series_id(db, id).await?;
        let filed = {
            let _filing = self.torrents.filing.lock().await;
            // Its turn can come late, behind a season that is copied to another drive. Removed meanwhile: what is
            // filed now would stay in the library with no download that it belongs to.
            if store::by_key(db, &row.key).await?.is_none() {
                let _ = tokio::fs::remove_dir_all(&root).await;
                return Ok(());
            }
            library::file_release(app, db, &self.app_data, series, release).await
        };
        match filed {
            Ok(filed) => {
                let _ = tokio::fs::remove_dir_all(&root).await;
                if let Some(app) = app {
                    library::volumes_came(app, db, filed.unit_ids);
                }
                store::set_completed(db, id).await
            }
            Err(e) => {
                tracing::warn!(id, error = %e.message, "filing a direct download failed");
                let error = Some(format!("filing: {}", e.message));
                store::set_state(db, id, TorrentState::Error, error).await
            }
        }
    }

    async fn row(&self, db: &Db, queue: &Queue, id: i64) -> Result<DirectTransfer, IpcError> {
        Ok(self.with_live(queue, store::get(db, id).await?))
    }

    /// The database hears about the bytes when a download stops. Until then they are in memory.
    fn with_live(&self, queue: &Queue, mut row: DirectTransfer) -> DirectTransfer {
        if let Some(running) = queue.running.get(&row.id) {
            row.done_bytes = running.live.done.load(Ordering::Relaxed) as i64;
            row.size_bytes = running.live.total().or(row.size_bytes);
        }
        self.with_folder(row)
    }

    fn with_folder(&self, mut row: DirectTransfer) -> DirectTransfer {
        // A file moved or deleted outside Enten has nothing to show.
        row.folder = row
            .folder
            .filter(|path| row.state == TorrentState::Completed && Path::new(path).is_file());
        row
    }

    /// Something about the list is different. `id` is 0 when it is not about one row.
    fn emit_changed(&self, app: Option<&AppHandle>, id: i64) {
        if let Some(app) = app
            && library_events_allowed(app)
        {
            let _ = app.emit("enten:direct-event", json!({ "id": id }));
        }
    }
}

/// A download an older version left in `<app data>/completed`.
pub(super) struct Old {
    pub id: i64,
    pub mode: Mode,
    pub name: String,
    pub series_id: Option<i64>,
}

pub(super) async fn by_key(db: &Db, key: &str) -> Result<Option<Old>, IpcError> {
    let Some(row) = store::by_key(db, key).await? else {
        return Ok(None);
    };
    Ok(Some(Old {
        id: row.id,
        mode: store::mode(db, row.id).await?,
        series_id: store::series_id(db, row.id).await?,
        name: row.name,
    }))
}

/// `enten:direct-stats`.
#[derive(Clone, Serialize)]
struct StatsEvent<'a> {
    items: &'a [DirectStats],
}

/// The same link in the other mode is another download: nothing is ever shared between modes.
fn key_of(mode: Mode, url: &str) -> String {
    let digest = Sha256::digest(format!("{}|{url}", mode.as_str()));
    hex::encode(&digest[..20])
}

/// `www.` says nothing. The rest is how people know a host.
fn host_label(url: &url::Url) -> String {
    let host = url.host_str().unwrap_or_default();
    host.strip_prefix("www.").unwrap_or(host).to_string()
}

/// One file, in the shape torrents have, so the Safety Check does not need to know the difference.
fn metadata(key: String, name: String, size: Option<u64>) -> TorrentMetadata {
    let size_bytes = size.unwrap_or(0) as i64;
    TorrentMetadata {
        infohash: key,
        name: name.clone(),
        total_bytes: size_bytes,
        files: vec![MetaFile {
            index: 0,
            path: name,
            size_bytes,
            selected: true,
        }],
        private: false,
    }
}

/// In quarantine. Its file stays locked, and trying again would end the same way.
fn is_held(row: &DirectTransfer) -> bool {
    row.error
        .as_deref()
        .is_some_and(|error| error.starts_with("safety:"))
}

fn io(e: std::io::Error) -> IpcError {
    IpcError::new("disk_io", e.to_string())
}
