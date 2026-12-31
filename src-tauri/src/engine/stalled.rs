//! F95 stalled release swap. Offers live in memory (D-52). A swap is two normal torrent rows.

use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};

use super::TorrentEngine;
use super::persist;
use super::types::TorrentState;
use crate::clock::now_ms;
use crate::error::IpcError;
use crate::lock::library_events_allowed;
use crate::parse::{self, NumRange, ParsedRelease, normalize_title};
use crate::safety::{self, SafetyReport};
use crate::settings::{Mode, SafetyLevel, SettingsStore, StalledAction};
use crate::sources::{SearchFilters, SearchHit, SearchUse, SourceEngine};

/// Metadata fetches per stall. Later hits are left for a future stall.
///
/// ponytail: the candidate is the first same-episode hit that passes Safety, in search order.
/// That is not F25 group / resolution / codec order. Ceiling: three inspects.
/// Upgrade: rank with the F25 preference table, then inspect.
const INSPECT_CAP: usize = 3;

/// Wire shape of `stalled_list` / `enten:stalled`. `seeders` is the stalled torrent, always 0.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StalledOffer {
    pub torrent_id: i64,
    pub since: i64,
    pub seeders: u32,
    pub candidate: Option<StalledCandidate>,
}

/// `SearchHit` plus the Safety report that let this hit through.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StalledCandidate {
    #[serde(flatten)]
    pub hit: SearchHit,
    pub safety: SafetyReport,
}

#[derive(Default)]
pub(super) struct StalledBook {
    tracks: HashMap<i64, Track>,
    kept: HashSet<i64>,
    /// Replacement torrent id → stalled torrent id. Survives the stalled row leaving `downloading`.
    pending: HashMap<i64, i64>,
}

struct Track {
    last_progress: i64,
    since: Instant,
    since_ms: i64,
    offer: Option<StalledOffer>,
    searching: bool,
    search_gen: u64,
    swapping: bool,
}

struct Launch {
    id: i64,
    generation: u64,
    since_ms: i64,
}

// Lives for one call, so boxing the candidate would gain nothing.
#[allow(clippy::large_enum_variant)]
enum Lookup {
    Gone,
    Offer(Option<StalledCandidate>),
}

impl Track {
    fn fresh(progress: i64) -> Self {
        Self {
            last_progress: progress,
            since: Instant::now(),
            since_ms: now_ms(),
            offer: None,
            searching: false,
            search_gen: 0,
            swapping: false,
        }
    }
}

impl TorrentEngine {
    /// Notes progress for downloading torrents and starts a candidate search once the stall window elapses.
    pub(super) async fn observe_stalls(
        &self,
        app: &AppHandle,
        db: &crate::db::Db,
        samples: &[(i64, i64, u32)],
    ) {
        let Some((action, minutes)) = stall_policy(app).await else {
            return;
        };
        let wait = Duration::from_secs(u64::from(minutes).saturating_mul(60));
        let mut launch = Vec::new();
        {
            let mut book = self.stalled.lock().await;
            if action == StalledAction::Off {
                for track in book.tracks.values_mut() {
                    track.offer = None;
                    track.searching = false;
                    track.search_gen = track.search_gen.wrapping_add(1);
                }
                return;
            }
            let seen: HashSet<i64> = samples.iter().map(|(id, _, _)| *id).collect();
            book.tracks.retain(|id, _| seen.contains(id));
            let now = Instant::now();
            for (id, progress, seeds) in samples {
                let kept = book.kept.contains(id);
                let mut drop_kept = false;
                {
                    let track = book
                        .tracks
                        .entry(*id)
                        .or_insert_with(|| Track::fresh(*progress));
                    let moved = *seeds > 0 || *progress != track.last_progress;
                    if moved {
                        track.last_progress = *progress;
                        track.since = now;
                        track.since_ms = now_ms();
                        track.offer = None;
                        track.searching = false;
                        track.search_gen = track.search_gen.wrapping_add(1);
                        drop_kept = true;
                    } else if !kept
                        && track.offer.is_none()
                        && !track.searching
                        && !track.swapping
                        && track.since.elapsed() >= wait
                    {
                        track.searching = true;
                        track.search_gen = track.search_gen.wrapping_add(1);
                        launch.push(Launch {
                            id: *id,
                            generation: track.search_gen,
                            since_ms: track.since_ms,
                        });
                    }
                }
                if drop_kept {
                    book.kept.remove(id);
                }
            }
        }
        for job in launch {
            let engine = self.clone();
            let app = app.clone();
            let db = db.clone();
            tauri::async_runtime::spawn(async move {
                engine.finish_search(app, db, job).await;
            });
        }
    }

    /// No replacement of a stalled torrent is on its way.
    pub(super) async fn no_swap_waits(&self) -> bool {
        self.stalled.lock().await.pending.is_empty()
    }

    /// Removes a stalled torrent once its replacement has finished Safety and is seeding or done.
    ///
    /// ponytail: files of the old torrent stay, even when it was incomplete.
    /// Ceiling: `delete_files` when `done_bytes < size`. Upgrade once a partial delete is safe.
    pub(super) async fn retire_swaps(&self, app: &AppHandle, db: &crate::db::Db) {
        let pending: Vec<(i64, i64)> = {
            let book = self.stalled.lock().await;
            book.pending
                .iter()
                .map(|(repl, stalled)| (*repl, *stalled))
                .collect()
        };
        if pending.is_empty() {
            return;
        }
        let max_active = super::max_active(app).await;
        for (repl, stalled) in pending {
            let state = match persist::get(db, repl).await {
                Ok(torrent) => torrent.state,
                Err(e) if e.code == "not_found" => {
                    self.stalled.lock().await.pending.remove(&repl);
                    continue;
                }
                Err(e) => {
                    tracing::warn!(error = %e.message, "stalled swap status failed");
                    continue;
                }
            };
            if state == TorrentState::Error {
                self.stalled.lock().await.pending.remove(&repl);
                continue;
            }
            if !matches!(state, TorrentState::Seeding | TorrentState::Completed) {
                continue;
            }
            match self.remove(Some(app), db, max_active, stalled, false).await {
                Ok(()) => {
                    let mut book = self.stalled.lock().await;
                    book.pending.remove(&repl);
                    book.tracks.remove(&stalled);
                    book.kept.remove(&stalled);
                }
                Err(e) if e.code == "not_found" => {
                    self.stalled.lock().await.pending.remove(&repl);
                }
                Err(e) => {
                    tracing::warn!(error = %e.message, stalled, "removing the stalled torrent failed")
                }
            }
        }
    }

    pub async fn stalled_list(&self) -> Vec<StalledOffer> {
        let book = self.stalled.lock().await;
        let mut offers: Vec<StalledOffer> = book
            .tracks
            .values()
            .filter_map(|track| track.offer.clone())
            .collect();
        offers.sort_by_key(|offer| offer.torrent_id);
        offers
    }

    /// Hides the offer for this stall. A later stall (progress, then freeze again) can offer once more.
    pub async fn stalled_keep(&self, id: i64) -> Result<(), IpcError> {
        let mut book = self.stalled.lock().await;
        book.kept.insert(id);
        if let Some(track) = book.tracks.get_mut(&id) {
            track.offer = None;
            track.searching = false;
            track.search_gen = track.search_gen.wrapping_add(1);
        }
        Ok(())
    }

    /// Pauses the stalled torrent and adds the candidate. A second call returns the replacement already added.
    pub async fn stalled_swap(
        &self,
        app: &AppHandle,
        db: &crate::db::Db,
        id: i64,
    ) -> Result<super::types::Torrent, IpcError> {
        let magnet = {
            let mut book = self.stalled.lock().await;
            if let Some(repl) = replacement_for(&book, id) {
                drop(book);
                return persist::get(db, repl).await;
            }
            let Some(track) = book.tracks.get_mut(&id) else {
                return Err(IpcError::new(
                    "not_stalled",
                    "this download has no stalled offer",
                ));
            };
            if track.swapping {
                return Err(IpcError::new(
                    "swap_busy",
                    "a swap is already running for this download",
                ));
            }
            let magnet = track
                .offer
                .as_ref()
                .and_then(|offer| offer.candidate.as_ref())
                .and_then(|candidate| magnet_for(&candidate.hit))
                .ok_or_else(|| IpcError::new("no_candidate", "no safer release found yet"))?;
            track.swapping = true;
            magnet
        };
        // The safer release is for the same series, and shared or not like this one.
        let purpose = super::Purpose {
            series_id: persist::series_id(db, id).await?,
            share: persist::get(db, id).await?.options.share,
            by: persist::picked_by(db, id).await?,
        };
        let max_active = super::max_active(app).await;
        if let Err(e) = self.pause(Some(app), db, max_active, id).await {
            self.clear_swapping(id).await;
            return Err(e);
        }
        match self
            .add(Some(app), db, max_active, Some(magnet), None, None, purpose)
            .await
        {
            Ok(added) => {
                let mut book = self.stalled.lock().await;
                book.pending.insert(added.id, id);
                if let Some(track) = book.tracks.get_mut(&id) {
                    track.offer = None;
                    track.swapping = false;
                    track.searching = false;
                }
                book.kept.remove(&id);
                Ok(added)
            }
            Err(e) => {
                self.clear_swapping(id).await;
                if let Err(resume) = self.resume(Some(app), db, max_active, id).await {
                    tracing::warn!(error = %resume.message, id, "resuming the stalled torrent after a failed swap failed");
                }
                Err(e)
            }
        }
    }

    async fn clear_swapping(&self, id: i64) {
        if let Some(track) = self.stalled.lock().await.tracks.get_mut(&id) {
            track.swapping = false;
        }
    }

    async fn finish_search(&self, app: AppHandle, db: crate::db::Db, job: Launch) {
        let lookup = self.lookup_candidate(&app, &db, job.id).await;
        if matches!(lookup, Lookup::Gone) {
            let mut book = self.stalled.lock().await;
            if let Some(track) = book.tracks.get_mut(&job.id)
                && track.search_gen == job.generation
            {
                track.searching = false;
            }
            return;
        }
        let Lookup::Offer(candidate) = lookup else {
            return;
        };
        let action = stall_policy(&app)
            .await
            .map(|(action, _)| action)
            .unwrap_or(StalledAction::Offer);
        let offer = StalledOffer {
            torrent_id: job.id,
            since: job.since_ms,
            seeders: 0,
            candidate,
        };
        let auto = {
            let mut book = self.stalled.lock().await;
            let kept = book.kept.contains(&job.id);
            let Some(track) = book.tracks.get_mut(&job.id) else {
                return;
            };
            if track.search_gen != job.generation {
                return;
            }
            track.searching = false;
            if kept || action == StalledAction::Off {
                track.offer = None;
                return;
            }
            let auto = action == StalledAction::Auto && offer.candidate.is_some();
            track.offer = Some(offer);
            auto
        };
        if auto && self.stalled_swap(&app, &db, job.id).await.is_ok() {
            return;
        }
        let current = {
            let book = self.stalled.lock().await;
            if book.kept.contains(&job.id) {
                None
            } else {
                book.tracks
                    .get(&job.id)
                    .and_then(|track| track.offer.clone())
            }
        };
        if let Some(offer) = current
            && library_events_allowed(&app)
        {
            let _ = app.emit("enten:stalled", &offer);
        }
    }

    async fn lookup_candidate(&self, app: &AppHandle, db: &crate::db::Db, id: i64) -> Lookup {
        let torrent = match persist::get(db, id).await {
            Ok(torrent) => torrent,
            Err(e) if e.code == "not_found" => return Lookup::Gone,
            Err(e) => {
                tracing::warn!(error = %e.message, id, "stalled lookup failed");
                return Lookup::Offer(None);
            }
        };
        let mode = match persist::torrent_mode(db, id).await {
            Ok(mode) => mode,
            Err(e) if e.code == "not_found" => return Lookup::Gone,
            Err(e) => {
                tracing::warn!(error = %e.message, id, "stalled mode lookup failed");
                return Lookup::Offer(None);
            }
        };
        let parsed = parse::parse(&torrent.name, mode);
        let Some(query) = stall_query(&parsed) else {
            return Lookup::Offer(None);
        };
        let Some(sources) = app.try_state::<SourceEngine>() else {
            return Lookup::Offer(None);
        };
        let (level, hide18) = safety_policy(app).await;
        let checks = super::safety_settings(app).await;
        let hits = match sources
            .search_collect(
                db,
                mode,
                &query,
                &SearchFilters::default(),
                hide18,
                SearchUse::Auto,
            )
            .await
        {
            Ok(hits) => hits,
            Err(e) => {
                tracing::warn!(error = %e.message, id, "stalled search failed");
                return Lookup::Offer(None);
            }
        };
        let mut attempts = 0usize;
        for hit in hits {
            if !candidate_hit(&parsed, &torrent.infohash, &hit) {
                continue;
            }
            if attempts >= INSPECT_CAP {
                break;
            }
            attempts += 1;
            let Some(magnet) = magnet_for(&hit) else {
                continue;
            };
            if let Some(hash) = hit.infohash.as_deref() {
                self.hints.record(hash, hit.trusted, hit.remake);
            }
            let meta = match self.inspect(Some(magnet), None).await {
                Ok(meta) => meta,
                Err(e) => {
                    tracing::debug!(error = %e.message, "stalled inspect skipped a hit");
                    continue;
                }
            };
            if meta.infohash.eq_ignore_ascii_case(&torrent.infohash) {
                continue;
            }
            self.hints.record(&meta.infohash, hit.trusted, hit.remake);
            let mut report = safety::evaluate(&meta, mode, level, self.hints.get(&meta.infohash));
            // Nobody picked this one, so one that failed before does not come.
            if safety::recall(db, &checks, &mut report, true)
                .await
                .is_err()
                || report.blocked
            {
                continue;
            }
            return Lookup::Offer(Some(StalledCandidate {
                hit,
                safety: report,
            }));
        }
        Lookup::Offer(None)
    }
}

fn replacement_for(book: &StalledBook, stalled_id: i64) -> Option<i64> {
    book.pending
        .iter()
        .find(|(_, stalled)| **stalled == stalled_id)
        .map(|(id, _)| *id)
}

async fn stall_policy(app: &AppHandle) -> Option<(StalledAction, u32)> {
    let store = app.try_state::<SettingsStore>()?;
    let settings = store.get().await.ok()?;
    Some((
        settings.downloads.stalled_action,
        settings.downloads.stalled_after_min.clamp(5, 720),
    ))
}

async fn safety_policy(app: &AppHandle) -> (SafetyLevel, bool) {
    let Some(store) = app.try_state::<SettingsStore>() else {
        return (SafetyLevel::Balanced, true);
    };
    store
        .get()
        .await
        .map(|settings| (settings.safety.level, settings.hide18()))
        .unwrap_or((SafetyLevel::Balanced, true))
}

/// Search string for a single episode or chapter. A batch, a range, or a title we cannot parse does not search.
fn stall_query(parsed: &ParsedRelease) -> Option<String> {
    let span = single_span(parsed)?;
    let title = parsed.title.trim();
    if title.is_empty() {
        return None;
    }
    Some(format!("{title} {}", unit_label(span.start)))
}

fn single_span(parsed: &ParsedRelease) -> Option<NumRange> {
    if parsed.is_batch {
        return None;
    }
    let range = match parsed.kind {
        Mode::Anime => parsed.episodes?,
        Mode::Manga => parsed.chapters.or(parsed.volumes)?,
    };
    if (range.start - range.end).abs() > 1e-3 {
        return None;
    }
    Some(range)
}

fn candidate_hit(current: &ParsedRelease, infohash: &str, hit: &SearchHit) -> bool {
    if hit.seeders.unwrap_or(0) == 0 || magnet_for(hit).is_none() || same_infohash(hit, infohash) {
        return false;
    }
    let parsed = parse::parse(&hit.title, current.kind);
    same_release(current, &parsed)
}

fn same_release(current: &ParsedRelease, hit: &ParsedRelease) -> bool {
    if current.kind != hit.kind {
        return false;
    }
    if let (Some(left), Some(right)) = (current.season, hit.season)
        && left != right
    {
        return false;
    }
    let (Some(left), Some(right)) = (single_span(current), single_span(hit)) else {
        return false;
    };
    if (left.start - right.start).abs() > 1e-3 {
        return false;
    }
    let title = normalize_title(&current.title);
    !title.is_empty() && title == normalize_title(&hit.title)
}

fn same_infohash(hit: &SearchHit, infohash: &str) -> bool {
    hit.infohash
        .as_deref()
        .is_some_and(|hash| hash.eq_ignore_ascii_case(infohash))
}

pub(crate) fn magnet_for(hit: &SearchHit) -> Option<String> {
    if let Some(magnet) = hit
        .magnet
        .as_deref()
        .map(str::trim)
        .filter(|magnet| !magnet.is_empty())
        && super::magnet::validate_magnet(magnet).is_ok()
    {
        return Some(magnet.to_string());
    }
    let hash = hit.infohash.as_deref()?.trim();
    if hash.is_empty() {
        return None;
    }
    let magnet = format!("magnet:?xt=urn:btih:{hash}");
    super::magnet::validate_magnet(&magnet).ok()?;
    Some(magnet)
}

fn unit_label(n: f64) -> String {
    if (n - n.round()).abs() < 1e-3 {
        format!("{}", n.round() as i64)
    } else {
        format!("{n}")
    }
}
