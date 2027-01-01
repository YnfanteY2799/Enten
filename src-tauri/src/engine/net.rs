//! Runtime wiring for F93 VPN guard, F96 blocklists, F100 proxy, F101 power, F102 disk
//! reserve and F103 seeding limits. Pure rules live in `guard`, `power`, `blocklist`, `proxy`
//! and `disk`; this file applies them to the queue and the librqbit session.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::Duration;

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

use super::blocklist::{BlocklistStats, BlocklistStore};
use super::power::{AppliedPower, PowerReason};

use super::persist::ActiveRef;
use super::types::{SeedGoal, Torrent, TorrentState};
use super::{
    DiskStatus, GuardStatus, NetInterface, PowerStatus, ProxyTestResult, TorrentEngine, disk,
    guard, persist, power, proxy, readd_source,
};
use crate::db::Db;
use crate::error::IpcError;
use crate::quiet;
use crate::settings::{Downloads, SeedAction, Settings, SettingsStore, Storage};
use crate::sources::SourceEngine;

const GUARD_POLL: Duration = Duration::from_secs(1);
/// The power loop never looks more often than this.
const POWER_POLL: Duration = Duration::from_secs(2);
/// How often a session that could not open is tried again.
const SESSION_RETRY: Duration = Duration::from_secs(10);

/// ponytail: with no speed limit set there is no base to scale, so throttling assumes a 100 Mbit/s link.
/// Ceiling: wrong on slower or faster links. Upgrade path: scale the recent measured download speed.
const ASSUMED_LINK_KIB: i64 = 12_500;

const MS_PER_HOUR: f64 = 3_600_000.0;

/// How long a seeding re-add may wait for peers to hand over the magnet's metadata.
const RESEED_TIMEOUT: Duration = Duration::from_secs(30);

/// Peer proxy URL (with its keychain password) and the merged blocklist file for a new session.
pub(super) async fn session_inputs(
    blocklists: &BlocklistStore,
    settings: &Settings,
) -> Result<(Option<String>, Option<PathBuf>), IpcError> {
    let proxy_settings = &settings.network.proxy;
    let proxy_url = if proxy::peer_proxy_url(proxy_settings, None).is_some() {
        let password = proxy::load_password().await.unwrap_or_else(|e| {
            tracing::warn!(error = %e.message, "proxy password could not be read");
            None
        });
        proxy::peer_proxy_url(proxy_settings, password.as_deref())
    } else {
        None
    };
    let merged = blocklists
        .merged_cache_path(&settings.network.blocklists)
        .await?;
    Ok((proxy_url, merged))
}

pub(super) async fn load_settings(app: &AppHandle) -> Option<Arc<Settings>> {
    let store = app.try_state::<SettingsStore>()?;
    store.get().await.ok()
}

/// The lower of a limit (`None` or 0 is none) and a ceiling.
fn capped_kbps(limit: Option<i64>, cap: u64) -> Option<i64> {
    let cap = i64::try_from(cap).unwrap_or(i64::MAX);
    Some(
        limit
            .filter(|kbps| *kbps > 0)
            .map_or(cap, |kbps| kbps.min(cap)),
    )
}

fn throttled_kbps(limit: Option<i64>, pct: u8) -> Option<i64> {
    let base = limit.filter(|kbps| *kbps > 0).unwrap_or(ASSUMED_LINK_KIB);
    Some((base * i64::from(pct) / 100).max(1))
}

impl TorrentEngine {
    pub fn blocklists(&self) -> &BlocklistStore {
        &self.blocklists
    }

    pub fn blocklist_stats(
        &self,
        settings: &crate::settings::BlocklistsSettings,
    ) -> BlocklistStats {
        self.blocklists
            .stats(settings, self.backend.blocked_peers())
    }

    pub fn net_interfaces() -> Vec<NetInterface> {
        guard::list_interfaces()
    }

    pub async fn guard_status(&self, downloads: &Downloads) -> GuardStatus {
        self.guard.lock().await.status(downloads)
    }

    pub fn power_status(settings: &Settings) -> PowerStatus {
        power::status(settings)
    }

    pub async fn proxy_test(settings: &Settings) -> ProxyTestResult {
        let password = proxy::load_password().await.ok().flatten();
        let bind = guard::bind_of(&settings.downloads);
        proxy::test(&settings.network.proxy, password.as_deref(), bind).await
    }

    pub async fn store_proxy_password(password: Option<&str>) -> Result<(), IpcError> {
        proxy::store_password(password).await
    }

    /// HTTP proxy URL for sources / metadata clients when `network.proxy.sources` is on.
    /// Through which adapter the requests to sources and trackers leave (F93). The guard keeps it up to date while
    /// Enten runs; this is for the start, before anything is asked.
    pub fn source_bind(settings: &Settings) -> crate::sources::Bind {
        guard::bind_of(&settings.downloads)
    }

    pub async fn http_proxy_url(settings: &Settings) -> Option<String> {
        let password = proxy::load_password().await.ok().flatten();
        proxy::http_proxy_url(&settings.network.proxy, password.as_deref())
    }

    /// The drive of Enten's own folder, or of `path`.
    pub async fn disk_status(
        &self,
        db: &Db,
        storage: &Storage,
        path: Option<&std::path::Path>,
    ) -> Result<DiskStatus, IpcError> {
        let waiting = persist::waiting_space(db)
            .await?
            .into_iter()
            .map(|(id, _)| id)
            .collect();
        disk::status(path.unwrap_or(&self.app_data), storage, waiting)
    }

    /// Reloads the merged blocklist after a list was added, removed, toggled or refreshed.
    pub async fn reload_blocklists(&self, db: &Db, settings: &Settings) -> Result<(), IpcError> {
        let merged = self
            .blocklists
            .merged_cache_path(&settings.network.blocklists)
            .await?;
        if self
            .backend
            .apply_blocklist(&settings.downloads, merged.as_deref())
            .await?
        {
            self.apply_rates(settings);
            self.reconcile(None, db, settings.downloads.max_active.get())
                .await?;
            self.reapply_holds(db).await;
        }
        Ok(())
    }

    /// Starts the two loops of the VPN guard, the power loop and the session retry.
    ///
    /// The guard looks every second while downloads are bound to an adapter, and not at all while they are not.
    pub fn start_network_loops(&self, app: AppHandle, db: Db) {
        // Its own task: the guard loop can wait on the queue lock, and this must not.
        #[cfg(windows)]
        {
            let engine = self.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = guard::watch_routes() {
                    tracing::warn!(error = %e, "no route events; the adapter is only polled");
                }
                loop {
                    guard::bound().await;
                    // The timeout is a fallback for an event that came before the adapter went.
                    let _ = tokio::time::timeout(GUARD_POLL, guard::ROUTE_CHANGED.notified()).await;
                    if engine.backend.close_if_adapter_lost().await {
                        tracing::warn!("bound adapter lost; torrent session closed");
                    }
                }
            });
        }

        let engine = self.clone();
        let (retry_app, retry_db) = (app.clone(), db.clone());
        tauri::async_runtime::spawn(async move {
            loop {
                tokio::time::sleep(SESSION_RETRY).await;
                if engine.backend.is_open() {
                    continue;
                }
                let _lists_guard = engine.blocklists.lock_edits().await;
                let Some(settings) = load_settings(&retry_app).await else {
                    continue;
                };
                match engine
                    .apply_settings(Some(&retry_app), &retry_db, &settings)
                    .await
                {
                    Ok(()) if !engine.backend.is_open() => {}
                    Ok(()) => tracing::info!("torrent session opened"),
                    Err(e) => tracing::debug!(error = %e.message, "torrent session still closed"),
                }
            }
        });

        let engine = self.clone();
        let (guard_app, guard_db) = (app.clone(), db.clone());
        tauri::async_runtime::spawn(async move {
            let mut interval = tokio::time::interval(GUARD_POLL);
            interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
            loop {
                guard::bound().await;
                interval.tick().await;
                if engine.backend.adapter_changed() {
                    // Before the guard step, which resumes torrents on this session.
                    let _lists_guard = engine.blocklists.lock_edits().await;
                    if let Some(settings) = load_settings(&guard_app).await {
                        match engine
                            .apply_settings(Some(&guard_app), &guard_db, &settings)
                            .await
                        {
                            Ok(()) => tracing::info!("torrent session moved to the new adapter"),
                            Err(e) => {
                                tracing::warn!(error = %e.message, "torrent session did not reopen")
                            }
                        }
                    }
                }
                if let Some(settings) = load_settings(&guard_app).await {
                    engine
                        .guard_step(Some(&guard_app), &guard_db, &settings)
                        .await;
                }
            }
        });

        // Looks every 2 s only while it has to ask (`power::rests`). Otherwise it waits until the system, the rules or
        // the clock have something new.
        let engine = self.clone();
        tauri::async_runtime::spawn(async move {
            let told = power::watch_system();
            if !told {
                tracing::debug!(
                    "the system does not say when the battery or the network changes; it is asked"
                );
            }
            let mut written = db.written();
            let mut last: Option<PowerStatus> = None;
            loop {
                // Before the look: what is written while it runs is news for the next one.
                written.borrow_and_update();
                let mut until = None;
                let mut paused = false;
                if let Some(settings) = load_settings(&app).await {
                    let status = engine.power_step(Some(&app), &db, &settings).await;
                    let rules = settings.bandwidth_rules();
                    let rests = power::rests(&status, &rules, crate::clock::now_ms());
                    until = rests
                        .filter(|_| told)
                        .map(|rests| tokio::time::Instant::now() + rests);
                    paused = status.applied == AppliedPower::Pause;
                    if last.as_ref() != Some(&status) {
                        let _ = app.emit("enten:power", &status);
                        last = Some(status);
                    }
                }
                tokio::time::sleep(POWER_POLL).await;
                let Some(until) = until else {
                    continue;
                };
                tokio::select! {
                    () = power::news() => {}
                    // A torrent that starts while everything is paused is paused at the next look. It starts with a
                    // write.
                    _ = written.changed(), if paused => {}
                    () = tokio::time::sleep_until(until) => {}
                }
            }
        });
    }

    /// Observes the bound interface once. On a flip, pauses every running torrent (hold) or
    /// resumes the ones the guard paused (release). Also called right after settings change.
    pub async fn guard_step(&self, app: Option<&AppHandle>, db: &Db, settings: &Settings) {
        let downloads = &settings.downloads;
        // Before the look: the loops that wait for a bound adapter go on from here.
        guard::set_bound(downloads.bound_interface().is_some());
        // Searches and the looks of the rules leave through the same adapter, or do not leave.
        if let Some(sources) = app.and_then(|app| app.try_state::<SourceEngine>())
            && let Err(e) = sources.http().bind(guard::bind_of(downloads))
        {
            tracing::warn!(error = %e.message, "binding the searches to the adapter failed");
        }
        let iface_up = downloads.bound_interface().is_none_or(guard::interface_up);
        let (flip, status) = {
            let mut guard = self.guard.lock().await;
            let was_up = guard.link_up();
            let flip = guard.observe(downloads, iface_up);
            if flip.is_some() || was_up != iface_up {
                // The tray menu says what the guard does.
                crate::desktop::menu_changed();
            }
            (flip, guard.status(downloads))
        };
        let Some(holding) = flip else {
            // A pause can fail or miss a torrent that was still being added: sweep again.
            if status.holding
                && downloads.guard_block_start
                && let Err(e) = self.guard_hold(db).await
            {
                tracing::warn!(error = %e.message, "VPN guard sweep failed");
            }
            return;
        };
        let result = if holding {
            self.guard_hold(db).await
        } else {
            self.guard_release(app, db, settings).await
        };
        if let Err(e) = result {
            tracing::warn!(error = %e.message, holding, "VPN guard transition failed");
        }
        if let Some(app) = app {
            let _ = app.emit("enten:vpn-guard", &status);
        }
    }

    async fn guard_hold(&self, db: &Db) -> Result<(), IpcError> {
        let mut already_paused = self.power.lock().held.clone();
        already_paused.extend(self.guard.lock().await.held_ids());
        let paused = self.suspend_running(db, &already_paused).await?;
        let mut guard = self.guard.lock().await;
        for id in paused {
            guard.remember_held(id);
        }
        Ok(())
    }

    async fn guard_release(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
    ) -> Result<(), IpcError> {
        let ids = self.guard.lock().await.take_held();
        if self.power_paused() {
            // Power still wants everything paused: hand the torrents over instead of resuming.
            self.power.lock().held.extend(ids);
            return Ok(());
        }
        let max_active = settings.downloads.max_active.get();
        self.release(
            app,
            db,
            max_active,
            ids,
            settings.downloads.guard_auto_resume,
        )
        .await
    }

    /// Polls battery, metered and idle state, reads Gaming mode, scales or pauses transfers to match, and
    /// returns the status.
    pub async fn power_step(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
    ) -> PowerStatus {
        let status = power::status(settings);
        if let Some(app) = app {
            quiet::settle(app, status.gaming);
        }
        // Set before the work so `promote_locked` and `add` already see the new decision.
        let before = {
            let mut runtime = self.power.lock();
            runtime.reason = status.reason;
            runtime.cap_kbps = status.cap_kbps;
            runtime.cap_up_kbps = status.cap_up_kbps;
            if status.applied == AppliedPower::Pause {
                runtime.resume = status.resume;
            }
            std::mem::replace(&mut runtime.applied, status.applied)
        };
        self.apply_rates(settings);
        let was_paused = before == AppliedPower::Pause;
        let now_paused = status.applied == AppliedPower::Pause;
        let result = if now_paused {
            // Every poll, so a torrent the last one could not pause is caught by the next.
            self.power_hold(db).await
        } else if was_paused {
            self.power_release(app, db, settings).await
        } else {
            Ok(())
        };
        if let Err(e) = result {
            tracing::warn!(error = %e.message, "power transition failed");
        }
        status
    }

    /// The rules changed: they are applied now, the page is told, and the loop decides anew how long it rests.
    pub async fn power_now(&self, app: &AppHandle, db: &Db, settings: &Settings) {
        let status = self.power_step(Some(app), db, settings).await;
        let _ = app.emit("enten:power", &status);
        power::look_again();
    }

    async fn power_hold(&self, db: &Db) -> Result<(), IpcError> {
        let mut already_paused = self.guard.lock().await.held_ids().clone();
        already_paused.extend(&self.power.lock().held);
        let paused = self.suspend_running(db, &already_paused).await?;
        self.power.lock().held.extend(paused);
        Ok(())
    }

    async fn power_release(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        settings: &Settings,
    ) -> Result<(), IpcError> {
        let ids = std::mem::take(&mut self.power.lock().held);
        let mut guard = self.guard.lock().await;
        if guard.is_holding() {
            // The VPN guard still holds: it owns resuming these now.
            for id in ids {
                guard.remember_held(id);
            }
            return Ok(());
        }
        drop(guard);
        let max_active = settings.downloads.max_active.get();
        // Gaming mode and idle pauses always end on their own; battery and metered ones follow `resumeOnPower`.
        let resume = self.power.lock().resume;
        self.release(app, db, max_active, ids, resume).await
    }

    /// Applies the speed limits, scaled by `throttlePct` while the power loop is throttling and kept under the limits
    /// of Gaming mode and of the hour while they slow things down.
    pub(super) fn apply_rates(&self, settings: &Settings) {
        let mut downloads = settings.downloads.clone();
        let (applied, cap, cap_up) = {
            let runtime = self.power.lock();
            (runtime.applied, runtime.cap_kbps, runtime.cap_up_kbps)
        };
        if applied == AppliedPower::Throttle {
            let pct = settings.power.throttle_pct;
            downloads.limit_down_kbps = throttled_kbps(downloads.limit_down_kbps, pct);
            downloads.limit_up_kbps = throttled_kbps(downloads.limit_up_kbps, pct);
        }
        if let Some(cap) = cap {
            downloads.limit_down_kbps = capped_kbps(downloads.limit_down_kbps, cap);
        }
        if let Some(cap) = cap_up {
            downloads.limit_up_kbps = capped_kbps(downloads.limit_up_kbps, cap);
        }
        self.backend.set_rate_limits(&downloads);
    }

    pub(super) fn power_paused(&self) -> bool {
        self.power.lock().applied == AppliedPower::Pause
    }

    /// Why the power loop pauses or slows transfers now, if it does.
    pub(super) fn power_reason(&self) -> Option<PowerReason> {
        self.power.lock().reason
    }

    /// Drops `id` from the guard and power held sets. True when either held it.
    pub(super) async fn forget_held(&self, id: i64) -> bool {
        let guarded = {
            let mut guard = self.guard.lock().await;
            let was_held = guard.held_ids().contains(&id);
            guard.forget_held(id);
            was_held
        };
        let powered = self.power.lock().held.remove(&id);
        guarded || powered
    }

    /// A restarted session re-adds torrents running; pause the ones a hold still covers.
    pub(super) async fn reapply_holds(&self, db: &Db) {
        let mut ids = self.power.lock().held.clone();
        ids.extend(self.guard.lock().await.held_ids().iter().copied());
        if ids.is_empty() {
            return;
        }
        let _gate = self.gate.lock().await;
        for id in ids {
            if let Ok(torrent) = persist::get(db, id).await
                && matches!(
                    torrent.state,
                    TorrentState::Downloading | TorrentState::Seeding
                )
                && let Err(e) = self.backend.pause(&torrent.infohash).await
            {
                tracing::warn!(error = %e.message, "re-pausing a held torrent failed");
            }
        }
    }

    /// Pauses every running torrent in the backend except `skip` (DB state untouched).
    /// Returns the ids it paused.
    async fn suspend_running(&self, db: &Db, skip: &HashSet<i64>) -> Result<Vec<i64>, IpcError> {
        let _gate = self.gate.lock().await;
        let mut paused = Vec::new();
        let open = self.backend.is_open();
        for torrent in persist::list_active(db).await? {
            if skip.contains(&torrent.id) {
                continue;
            }
            if !open {
                // Nothing runs now, and the hold must cover it when the session opens again.
                paused.push(torrent.id);
                continue;
            }
            self.counted_stats(&torrent.infohash, torrent.uploaded_bytes);
            match self.backend.pause(&torrent.infohash).await {
                Ok(()) => paused.push(torrent.id),
                // Still being added: `settle_added` applies the hold.
                Err(e) if e.code == "not_found" => {}
                Err(e) => {
                    tracing::warn!(error = %e.message, id = torrent.id, "holding a torrent failed")
                }
            }
        }
        Ok(paused)
    }

    /// Resumes (or, when `resume` is off, parks as paused) torrents a hold covered, then
    /// refills the slots.
    async fn release(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        ids: HashSet<i64>,
        resume: bool,
    ) -> Result<(), IpcError> {
        let _gate = self.gate.lock().await;
        for id in ids {
            let Ok(torrent) = persist::get(db, id).await else {
                continue;
            };
            if !matches!(
                torrent.state,
                TorrentState::Downloading | TorrentState::Seeding
            ) {
                continue;
            }
            if resume {
                if let Err(e) = self.backend.resume(&torrent.infohash).await {
                    tracing::warn!(error = %e.message, id, "resuming a held torrent failed");
                }
            } else {
                persist::update_state(db, id, TorrentState::Paused, None).await?;
                let parked = persist::get(db, id).await?;
                self.emit_event(app, &parked, "state");
            }
        }
        self.promote_locked(app, db, max_active).await
    }

    /// Runs on the 1 Hz stats tick: disk-reserve waiting queue, then seeding limits.
    pub(super) async fn housekeeping_tick(
        &self,
        app: &AppHandle,
        db: &Db,
        active: &[ActiveRef],
    ) -> Result<(), IpcError> {
        let Some(settings) = load_settings(app).await else {
            return Ok(());
        };
        self.disk_tick(app, db, &settings).await?;
        self.seeding_tick(Some(app), db, &settings.downloads, active)
            .await;
        Ok(())
    }

    /// Releases queued rows parked as `waiting_space` once the volume has room again and
    /// emits `enten:disk-guard` while the alert floor is crossed or anything is waiting.
    ///
    /// ponytail: each row is checked alone against free space, so two waiting rows that fit
    /// one at a time can still start together. Upgrade path: subtract the earlier rows' bytes.
    async fn disk_tick(
        &self,
        app: &AppHandle,
        db: &Db,
        settings: &Settings,
    ) -> Result<(), IpcError> {
        let storage = &settings.storage;
        let free = disk::free_space(&self.app_data)?;
        let reserve = disk::reserve_bytes(storage);
        let mut waiting = Vec::new();
        let mut released = false;
        for (id, remaining) in persist::waiting_space(db).await? {
            if disk::disk_ok(free, remaining.max(0) as u64, reserve) {
                persist::update_state(db, id, TorrentState::Queued, None).await?;
                released = true;
            } else {
                waiting.push(id);
            }
        }
        if released {
            let _gate = self.gate.lock().await;
            self.promote_locked(Some(app), db, settings.downloads.max_active.get())
                .await?;
        }

        let low = disk::below_alert(free, storage);
        let relevant = low || !waiting.is_empty();
        // Emit while relevant, plus once more when it clears so the UI can drop its banner.
        let was_relevant = self.disk_alert.swap(relevant, Ordering::Relaxed);
        if relevant || was_relevant {
            let _ = app.emit(
                "enten:disk-guard",
                json!({
                    "low": low,
                    "freeGb": free as f64 / (1024.0 * 1024.0 * 1024.0),
                    "reserveGb": Storage::clamp_reserve(storage.reserve_gb),
                    "waiting": waiting,
                }),
            );
        }
        Ok(())
    }

    /// F103: a filed torrent re-enters the session when it is to be shared, and its row becomes `seeding`. Returns false when it is not seeding; the
    /// caller then marks it `completed`. A failed re-add never fails the download.
    ///
    /// The `seedHours` clock starts now. The ratio counts everything shared before, also while it was downloading; one that
    /// is shared again after it stopped gets past a ratio it had reached (see `seeding_tick`).
    ///
    /// ponytail: a row finishing under a guard or power hold stays `completed`. Upgrade: add paused under a hold so release resumes it.
    pub(super) async fn start_seeding(
        &self,
        db: &Db,
        torrent: &Torrent,
        done_bytes: i64,
        downloads: Option<&Downloads>,
    ) -> bool {
        if !Self::wants_share(torrent, downloads) {
            return false;
        }
        if self.guard.lock().await.is_holding() || self.power_paused() {
            return false;
        }
        if persist::lacks_a_file(db, torrent.id).await.unwrap_or(true)
            || persist::is_packed(db, torrent.id).await.unwrap_or(true)
        {
            return false;
        }
        let saved = PathBuf::from(&torrent.save_path);
        // The files are in the library, and the folder is only for what the library does not have. An import never
        // moved: it shares from where qBittorrent had it.
        let output = if self.shared.holds(&torrent.infohash) {
            disk::rest_dir(&self.app_data, &torrent.infohash)
        } else if !saved.starts_with(&self.app_data) && saved.is_dir() {
            saved
        } else {
            return false;
        };
        if torrent.state == TorrentState::Completed
            && let Err(e) = self.note_again(db, &torrent.infohash).await
        {
            tracing::warn!(error = %e.message, id = torrent.id, "noting a new share failed");
        }
        let magnet = persist::magnet(db, torrent.id).await.unwrap_or_default();
        let Some(source) = readd_source(&self.app_data, &torrent.infohash, magnet) else {
            return false;
        };
        let added = tokio::time::timeout(
            RESEED_TIMEOUT,
            self.add_saved(&source, torrent, &output, false),
        )
        .await;
        let seeding = match added {
            Ok(Ok(())) => {
                let _gate = self.gate.lock().await;
                if let Err(e) = persist::get(db, torrent.id).await {
                    // Removed while it was joining the session again.
                    let _ = self.backend.remove(&torrent.infohash, false).await;
                    tracing::debug!(error = %e.message, id = torrent.id, "not seeding a removed torrent");
                    return false;
                }
                persist::set_seeding(db, torrent.id, done_bytes, &output.to_string_lossy())
                    .await
                    .map_err(|e| e.message)
            }
            Ok(Err(e)) => Err(e.message),
            Err(_) => Err("timed out waiting for metadata".to_string()),
        };
        if let Err(reason) = seeding {
            tracing::warn!(error = %reason, id = torrent.id, "could not start seeding; leaving it completed");
            if self.backend.contains(&torrent.infohash) {
                let _ = self.backend.remove(&torrent.infohash, false).await;
            }
            return false;
        }
        true
    }

    /// F103: stops seeding at `seedRatio` or `seedHours` with `seedAction`.
    /// A limit of 0 means "no limit" for that rule. Private torrents skip the limits when
    /// `seedPrivate` is on (read live from the info dict). A torrent with a goal of its own (F82)
    /// follows that one instead, private or not. The ratio is of everything it ever shared since it last reached a goal.
    pub(super) async fn seeding_tick(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        downloads: &Downloads,
        active: &[ActiveRef],
    ) {
        let max_active = downloads.max_active.get();
        for row in active
            .iter()
            .filter(|row| row.state == TorrentState::Seeding)
        {
            if let Some(reason) = self.backend.failure(&row.infohash) {
                tracing::warn!(error = %reason, id = row.id, "a shared torrent stopped");
                if let Err(e) = self.stop_sharing(app, db, row.id).await {
                    tracing::warn!(error = %e.message, id = row.id, "ending a share failed");
                }
                continue;
            }
            let again = self.sent.take_again(&row.infohash);
            let goal = row.seed_goal.unwrap_or(SeedGoal {
                ratio: downloads.seed_ratio,
                hours: downloads.seed_hours,
            });
            if goal.ratio <= 0.0 && goal.hours <= 0.0 {
                continue;
            }
            let private = || downloads.seed_private && self.backend.is_private(&row.infohash);
            if row.seed_goal.is_none() && private() {
                continue;
            }
            let Some(stats) = self.counted_stats(&row.infohash, row.uploaded_bytes) else {
                continue;
            };
            let uploaded = (stats.uploaded_bytes - row.seed_from).max(0);
            let ratio_met = goal.ratio > 0.0
                && stats.total_bytes > 0
                && uploaded as f64 / stats.total_bytes as f64 >= goal.ratio;
            let hours_met = !ratio_met
                && goal.hours > 0.0
                && row.completed_at.is_some_and(|at| {
                    (crate::clock::now_ms() - at) as f64 / MS_PER_HOUR >= goal.hours
                });
            if !ratio_met && !hours_met {
                continue;
            }
            if let Err(e) = self.keep_sent(db, &row.infohash).await {
                tracing::warn!(error = %e.message, id = row.id, "keeping how much was shared failed");
            }
            // Past this ratio already when the user shared it again: that goal starts here.
            if again && ratio_met {
                if let Err(e) = persist::set_seed_from(db, row.id).await {
                    tracing::warn!(error = %e.message, id = row.id, "starting a new goal failed");
                }
                continue;
            }
            let result = match downloads.seed_action {
                SeedAction::Pause => self.pause(app, db, max_active, row.id).await.map(drop),
                // Keep the files and the row; only drop the session torrent.
                SeedAction::Remove => {
                    let _gate = self.gate.lock().await;
                    let _ = self.backend.remove(&row.infohash, false).await;
                    let done_bytes = persist::get(db, row.id)
                        .await
                        .map(|t| t.done_bytes.max(stats.total_bytes))
                        .unwrap_or(stats.total_bytes);
                    match persist::set_completed(db, row.id, done_bytes).await {
                        Ok(()) => {
                            if let Ok(done) = persist::get(db, row.id).await {
                                self.emit_event(app, &done, "completed");
                            }
                            self.promote_locked(app, db, max_active).await
                        }
                        Err(e) => Err(e),
                    }
                }
            };
            // Shared again, the goal counts from here.
            let result = match result {
                Ok(()) => persist::set_seed_from(db, row.id).await,
                failed => failed,
            };
            if let Err(e) = result {
                tracing::warn!(error = %e.message, id = row.id, "ending a seed failed");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::capped_kbps;

    #[test]
    fn gaming_limit_keeps_a_lower_limit_of_the_user() {
        assert_eq!(capped_kbps(None, 1024), Some(1024));
        assert_eq!(capped_kbps(Some(0), 1024), Some(1024));
        assert_eq!(capped_kbps(Some(5120), 1024), Some(1024));
        assert_eq!(capped_kbps(Some(512), 1024), Some(512));
    }
}
