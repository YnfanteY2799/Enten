mod adapters;
mod aggregate;
mod fail;
mod health;
mod http;
pub mod manifest;
#[cfg(windows)]
mod names;
mod package;
mod persist;
pub(crate) mod redact;
pub mod repo;
mod request;
mod secrets;
mod share;
mod titles;
pub mod torrent_file;
mod types;
mod watch;

pub(crate) use aggregate::{audio_matches as has_audio, has_quality, subs_matches as has_subs};
pub use package::{InstallEntry, InstallKind, InstallPreview};
pub use titles::{MoveTitlesResult, TitleMatch};
pub use types::{
    AvailablePlugin, ExportedSources, Health, ImportApplyResult, ImportRead, PendingUpdate, Repo,
    RepoPreview, SearchFilters, SearchHandle, SearchHit, SearchUse, Source, SourceCheckResult,
    SourceHealthSnapshot, SourceMode, SourcePermissions, SourcePrefs, SourceType, TestResult,
    TrySearchItem, TrySearchResult, UpdateAllResult,
};

use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{mpsc, oneshot, watch as live_watch};
use uuid::Uuid;

/// Per-source search timeout default (SPEC §6.5); manifests may raise via `limits.timeoutMs`.
const SEARCH_SOURCE_DEFAULT_MS: u64 = 4_000;
/// Wall-clock budget before the UI should show what it has; late sources still stream.
const SEARCH_OVERALL_BUDGET_MS: u64 = 6_000;
/// The shortest time between two updates of a search that is not over: what answers within it goes out together.
const SEARCH_UPDATE_GAP: Duration = Duration::from_millis(150);
/// Source checks that run at once. Requests to one host still wait for its rate limit.
const MAX_PARALLEL_CHECKS: usize = 6;
/// Releases a tried search shows by name.
const TRY_ITEMS: usize = 5;
/// Where a feed added in Enten keeps its key.
const FEED_KEY: &str = "apikey";
const FEED_KEY_LABEL: &str = "API key";
/// How often the check schedule looks at the clock and at `sources.checkEvery`.
const SCHEDULE_TICK: Duration = Duration::from_secs(60);
/// F85: a repository that updates by itself is fetched again once its index is this old.
const REPO_INDEX_MAX_AGE: Duration = Duration::from_secs(24 * 60 * 60);
/// How often the schedule looks for such repositories, so one that does not answer is tried hourly.
const REPO_LOOK_EVERY: Duration = Duration::from_secs(60 * 60);

use self::aggregate::SourceRules;
pub use self::http::Bind;
use self::http::{SourceHttp, host_key};
use self::manifest::{Manifest, parse_manifest};
use self::types::RawRelease;
use self::watch::LocalWatch;
use crate::db::Db;
use crate::error::IpcError;
use crate::quiet;
use crate::safety::ReleaseHints;
use crate::settings::{Mode, SettingsStore, SourcesSettings};

#[derive(Clone)]
pub struct SourceEngine {
    http: SourceHttp,
    watch: Arc<LocalWatch>,
    /// `true` while the search is live; `send(false)` cancels workers without polling.
    searches: Arc<Mutex<HashMap<String, live_watch::Sender<bool>>>>,
    hints: ReleaseHints,
    /// `sources.rate` and `sources.lang`, for sources whose sheet leaves them to the Sources settings.
    defaults: Arc<Mutex<SourceDefaults>>,
}

/// A source that may be asked now, with its sheet. It is read once for the whole search.
#[derive(Clone)]
pub(crate) struct Searchable {
    source: Source,
    manifest: Manifest,
    prefs: SourcePrefs,
}

impl Searchable {
    pub(crate) fn id(&self) -> &str {
        &self.source.id
    }

    pub(crate) fn name(&self) -> &str {
        &self.source.name
    }

    /// The language its releases are in when their names say none.
    pub(crate) fn lang(&self) -> &str {
        &self.manifest.lang
    }
}

/// What a source without its own rate or language follows (`sources.rate`, `sources.lang`).
#[derive(Debug, Clone)]
struct SourceDefaults {
    rate: u32,
    lang: &'static str,
}

impl Default for SourceDefaults {
    fn default() -> Self {
        let settings = SourcesSettings::default();
        Self {
            rate: settings.rate,
            lang: settings.lang.as_str(),
        }
    }
}

impl SourceEngine {
    pub fn new() -> Result<Self, IpcError> {
        Self::with_hints(ReleaseHints::new())
    }

    pub fn with_hints(hints: ReleaseHints) -> Result<Self, IpcError> {
        Ok(Self {
            http: SourceHttp::new()?,
            watch: Arc::new(LocalWatch::new()),
            searches: Arc::new(Mutex::new(HashMap::new())),
            hints,
            defaults: Arc::new(Mutex::new(SourceDefaults::default())),
        })
    }

    pub fn http(&self) -> &SourceHttp {
        &self.http
    }

    /// The same engine for what Enten asks by itself, like the looks of the rules: at every site its requests wait
    /// while one of the user waits.
    pub(crate) fn behind_the_user(&self) -> Self {
        Self {
            http: self.http.behind_the_user(),
            ..self.clone()
        }
    }

    /// F100: routes source/metadata HTTP through the configured proxy (or clears it).
    pub fn apply_proxy(&self, proxy_url: Option<&str>) -> Result<(), IpcError> {
        self.http.apply_proxy(proxy_url)
    }

    /// F86: `sources.rate` and `sources.lang` for sources whose sheet does not set their own.
    /// Called at launch and whenever a settings patch touches `sources`.
    pub fn apply_defaults(&self, sources: &SourcesSettings) {
        *self.defaults.lock() = SourceDefaults {
            rate: sources.rate,
            lang: sources.lang.as_str(),
        };
    }

    /// The source's manifest and settings, slowed to `sources.rate` when its sheet sets no rate.
    async fn load_for_request(
        &self,
        db: &Db,
        id: &str,
    ) -> Result<(Manifest, serde_json::Value), IpcError> {
        let rate = self.defaults.lock().rate;
        persist::load_for_request(db, id, rate).await
    }

    pub async fn sources_list(&self, db: &Db, mode: Option<Mode>) -> Result<Vec<Source>, IpcError> {
        persist::list_sources(db, mode).await
    }

    /// Same as `sources_list`, without the 18+ sources the global hide18 / allow18 chain rejects. `all` keeps those and
    /// says why in `Source.ineligible`: only for the Sources page, where every installed source has to be reachable.
    pub async fn sources_list_for(
        &self,
        db: &Db,
        mode: Option<Mode>,
        hide18: bool,
        all: bool,
    ) -> Result<Vec<Source>, IpcError> {
        let mut list = self.sources_list(db, mode).await?;
        for source in &mut list {
            source.ineligible = types::ineligible(source, hide18);
        }
        if !all {
            list.retain(|source| source.ineligible.is_none());
        }
        Ok(list)
    }

    /// The sources *Check all* asks, of both modes: switched on, and not kept out by the 18+ filter.
    pub async fn checkable_ids(&self, db: &Db, hide18: bool) -> Result<Vec<String>, IpcError> {
        let list = self.sources_list_for(db, None, hide18, false).await?;
        Ok(list
            .into_iter()
            .filter(|source| source.enabled)
            .map(|source| source.id)
            .collect())
    }

    /// Refuses a source the 18+ filter keeps out of Search, so no other search shows what it lists.
    pub async fn require_eligible(&self, db: &Db, id: &str, hide18: bool) -> Result<(), IpcError> {
        let source = persist::get_source(db, id).await?;
        match types::ineligible(&source, hide18) {
            None => Ok(()),
            Some(_) => Err(IpcError::new(
                "source_ineligible",
                "this source is marked 18+ and the 18+ filter keeps it out of searches",
            )),
        }
    }

    pub async fn repos_list(&self, db: &Db) -> Result<Vec<Repo>, IpcError> {
        persist::list_repos(db).await
    }

    pub async fn get_source(&self, db: &Db, id: &str) -> Result<Source, IpcError> {
        persist::get_source(db, id).await
    }

    pub async fn import_manifest(
        &self,
        db: &Db,
        path: &str,
        _mode: Option<Mode>,
    ) -> Result<Source, IpcError> {
        let path_buf = PathBuf::from(path);
        let file_name = path_buf
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        // Picking a repo index as "manifest" → treat as local folder install.
        if file_name == "index.min.json" || file_name == "index.json" {
            let parent = path_buf
                .parent()
                .filter(|p| !p.as_os_str().is_empty())
                .ok_or_else(|| IpcError::new("repo_invalid", "index file has no parent folder"))?;
            let repo = repo::add_local_folder(db, parent, true).await?;
            let list = self.sources_list(db, None).await?;
            return list
                .into_iter()
                .find(|s| s.repo_url.as_deref() == Some(repo.url.as_str()))
                .ok_or_else(|| {
                    IpcError::new(
                        "repo_invalid",
                        "local folder was added but no plugins installed",
                    )
                });
        }
        let text = std::fs::read_to_string(path).map_err(|e| IpcError::new("io", e.to_string()))?;
        let manifest = parse_manifest(&text)?;
        package::refuse_reserved_id(&manifest.id)?;
        persist::replace_source_manifest(db, &manifest, &text, None).await
    }

    pub async fn add_feed(
        &self,
        db: &Db,
        url: &str,
        type_: &str,
        api_key: Option<String>,
        mode: Mode,
        display_name: Option<String>,
    ) -> Result<Source, IpcError> {
        let id = feed_id(type_, url);
        let parsed = url::Url::parse(url).map_err(|e| IpcError::new("bad_url", e.to_string()))?;
        let mut settings = serde_json::Map::new();
        let (url, api_key) = feed_address(url, type_, api_key);
        // A shared list has `{apikey}` where the key was: it cannot work until the user types theirs.
        let left_out = api_key.is_none() && url.contains("{apikey}");
        if let Some(k) = api_key {
            settings.insert(FEED_KEY.into(), serde_json::Value::String(k));
        }
        let name = display_name
            .map(|n| n.trim().to_string())
            .filter(|n| !n.is_empty())
            .unwrap_or_else(|| format!("Feed {}", host_key(&parsed)));
        let mut manifest_json = feed_manifest(&id, &name, mode, type_, &parsed, &url);
        manifest_json["capabilities"] =
            serde_json::json!(["search", "rss", "infohash", "magnet", "seeders", "size"]);
        manifest_json["limits"] =
            serde_json::json!({ "rps": 1.0, "timeoutMs": 4000, "cacheSec": 60 });
        if settings.contains_key(FEED_KEY) || left_out {
            manifest_json["settings"] = feed_key_settings(left_out);
        }
        let text = manifest_json.to_string();
        let manifest = parse_manifest(&text)?;
        persist::insert_source(
            db,
            &manifest,
            &text,
            None,
            serde_json::Value::Object(settings),
        )
        .await
    }

    pub async fn add_local_repo(
        &self,
        db: &Db,
        path: &str,
        confirm_unsigned: bool,
    ) -> Result<Repo, IpcError> {
        repo::add_local_folder(db, PathBuf::from(path).as_path(), confirm_unsigned).await
    }

    pub async fn add_remote_repo(
        &self,
        db: &Db,
        url: &str,
        confirm_unsigned: bool,
    ) -> Result<Repo, IpcError> {
        repo::add_remote_url(&self.http, db, url, confirm_unsigned).await
    }

    /// F85 *Trust the new key*: pins exactly the key the user was shown (`None`: trust it unsigned), then, for a
    /// repository that updates by itself (its own *Auto-update*, else `auto_default`), applies the updates that
    /// waited for it.
    pub async fn trust_repo_key(
        &self,
        db: &Db,
        url: &str,
        public_key: Option<&str>,
        auto_default: bool,
    ) -> Result<Repo, IpcError> {
        let repo = repo::trust_key(&self.http, db, url, public_key).await?;
        if repo.auto_update.unwrap_or(auto_default) {
            self.apply_updates(db, &repo.url, &mut UpdateAllResult::default())
                .await;
        }
        persist::get_repo(db, &repo.url).await
    }

    /// F85 Look-before-you-trust (read-only).
    pub async fn preview_remote_repo(&self, db: &Db, url: &str) -> Result<RepoPreview, IpcError> {
        repo::preview_remote_url(&self.http, db, url).await
    }

    /// Install from a file (§4a): what the file holds. Installs nothing, contacts nothing.
    pub async fn read_file(&self, db: &Db, path: &str) -> Result<InstallPreview, IpcError> {
        package::read_file(db, path).await
    }

    /// Install from a file (§4a): Tier 1 only; reads the file again rather than trusting the preview.
    pub async fn install_package(
        &self,
        db: &Db,
        path: &str,
        pick: Option<Vec<String>>,
        accept_unsigned: bool,
    ) -> Result<Vec<Source>, IpcError> {
        package::install(self, db, path, pick, accept_unsigned).await
    }

    /// F88 export (no secrets).
    pub async fn export_sources(&self, db: &Db) -> Result<ExportedSources, IpcError> {
        share::export_list(db).await
    }

    /// F88 *Save as file*: the list as the user ticked it, at the path they chose.
    pub async fn save_export(&self, data: &ExportedSources, path: &str) -> Result<(), IpcError> {
        share::save_list(data, Path::new(path)).await
    }

    /// F88 import preview.
    pub async fn import_sources_read(&self, db: &Db, text: &str) -> Result<ImportRead, IpcError> {
        share::import_read(db, text).await
    }

    /// F88 import apply (feeds only; repos need Look inside).
    pub async fn import_sources_apply(
        &self,
        db: &Db,
        data: ExportedSources,
        pick: Vec<String>,
        replace: bool,
    ) -> Result<ImportApplyResult, IpcError> {
        share::import_apply(self, db, data, &pick, replace).await
    }

    /// Probe one source (rss/json/html latest, or torznab caps), append to the ring, emit.
    pub async fn check_source(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        source_id: &str,
        timeout_sec: u32,
    ) -> Result<SourceCheckResult, IpcError> {
        let timeout_sec = timeout_sec.clamp(2, 30);
        let start = Instant::now();
        let (manifest, settings) = self.load_for_request(db, source_id).await?;
        let timeout = Duration::from_secs(u64::from(timeout_sec));
        let probe = async {
            if manifest.type_ == SourceType::Torznab {
                adapters::fetch_caps(&self.http, &manifest, &settings)
                    .await
                    .map(|_| ())
            } else {
                adapters::latest(&self.http, &manifest, &settings, &[])
                    .await
                    .map(|_| ())
            }
        };
        let (ok, error) = match tokio::time::timeout(timeout, probe).await {
            Ok(Ok(())) => (true, None),
            // Nothing was asked: it says nothing of the source.
            Ok(Err(e)) if e.code == "vpn_down" => return Err(e),
            Ok(Err(e)) => (false, Some(e.message)),
            Err(_) => (false, Some(format!("timed out after {timeout_sec} s"))),
        };
        let ms = start.elapsed().as_millis() as u32;
        health::record_probe(db, source_id, ok, Some(ms), None, error.as_deref()).await?;
        let row = SourceCheckResult {
            id: source_id.to_string(),
            ok,
            latency_ms: Some(ms),
            reason: error.as_deref().map(fail::reason),
            error,
        };
        if let Some(app) = app {
            let _ = app.emit("enten:source-health", &row);
        }
        Ok(row)
    }

    /// Check the given ids (F83). Empty `ids` checks every enabled source.
    pub async fn check_sources(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        ids: &[String],
        timeout_sec: u32,
    ) -> Result<Vec<SourceCheckResult>, IpcError> {
        let slots = Arc::new(tokio::sync::Semaphore::new(MAX_PARALLEL_CHECKS));
        let mut running = tokio::task::JoinSet::new();
        for (index, id) in ids.iter().cloned().enumerate() {
            let (engine, app, db) = (self.clone(), app.cloned(), db.clone());
            let slots = Arc::clone(&slots);
            running.spawn(async move {
                let _slot = slots.acquire().await;
                let checked = engine
                    .check_source(app.as_ref(), &db, &id, timeout_sec)
                    .await;
                let row = checked.unwrap_or_else(|e| {
                    let row = SourceCheckResult {
                        id,
                        ok: false,
                        latency_ms: None,
                        reason: Some(fail::reason(&e.message)),
                        error: Some(e.message),
                    };
                    if let Some(app) = &app {
                        let _ = app.emit("enten:source-health", &row);
                    }
                    row
                });
                (index, row)
            });
        }
        Ok(in_order(running).await)
    }

    pub async fn health_snapshots(
        &self,
        db: &Db,
        mode: Mode,
    ) -> Result<Vec<SourceHealthSnapshot>, IpcError> {
        let sources = persist::list_sources(db, Some(mode)).await?;
        health::snapshots(db, sources.into_iter().map(|src| src.id)).await
    }

    /// F83 schedule: every `sources.checkEvery` (never at launch), enabled sources only, never while battery
    /// saver or Gaming mode is on (the daily repository look waits too). On battery with the saver off, checks run.
    ///
    /// Why a one-minute tick and not a timer of the chosen length: a change on the gear sheet applies
    /// within a minute without restarting anything, and the first tick after the saver goes off runs.
    /// Trap: only Windows reports the saver; elsewhere it reads as off, so the schedule always runs.
    pub fn start_health_loop(&self, app: AppHandle, db: Db) {
        let engine = self.clone();
        tauri::async_runtime::spawn(async move {
            let mut last = Instant::now();
            let mut repos_looked: Option<Instant> = None;
            loop {
                tokio::time::sleep(SCHEDULE_TICK).await;
                let Some(store) = app.try_state::<SettingsStore>() else {
                    continue;
                };
                let Ok(settings) = store.get().await else {
                    continue;
                };
                // While the adapter that everything leaves through is down, or the computer has no network at all, no
                // source and no repository is asked: every one would be written down as failing.
                if quiet::is_on()
                    || engine.http.is_down()
                    || crate::engine::offline()
                    || crate::engine::TorrentEngine::power_status(&settings).battery_saver
                {
                    continue;
                }
                if repos_looked.is_none_or(|at| at.elapsed() >= REPO_LOOK_EVERY) {
                    repos_looked = Some(Instant::now());
                    let done = engine
                        .refresh_stale_repos(&db, settings.sources.auto_update)
                        .await;
                    // Updating by itself is quiet; the page says so in a toast.
                    if !done.sources.is_empty() {
                        let event = types::SourcesUpdated {
                            waiting: done.waiting_for_approval.len() as u32,
                            updated: done.sources,
                        };
                        let _ = app.emit("enten:sources-updated", event);
                    }
                }
                let Some(period) = settings.sources.check_every.period() else {
                    continue;
                };
                if last.elapsed() < period {
                    continue;
                }
                last = Instant::now();
                let timeout = settings.sources.timeout;
                // Out of sight, so a source that stops answering says so in a toast, once.
                let (stopped, back) = engine
                    .scheduled_checks(Some(&app), &db, timeout, settings.hide18())
                    .await;
                if !stopped.is_empty() {
                    let _ = app.emit("enten:sources-stopped", types::SourcesStopped { stopped });
                }
                if !back.is_empty() {
                    let _ = app.emit("enten:sources-back", types::SourcesBack { back });
                }
            }
        });
    }

    /// One scheduled round of checks: the sources it found had just stopped answering, and the resting ones that answer
    /// again and are back on.
    async fn scheduled_checks(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        timeout_sec: u32,
        hide18: bool,
    ) -> (Vec<types::StoppedSource>, Vec<types::BackSource>) {
        let Ok(sources) = persist::list_sources(db, None).await else {
            return (Vec::new(), Vec::new());
        };
        // A source that rests until it answers is asked too: that is how Enten finds out.
        let (on, waiting): (Vec<&Source>, Vec<&Source>) = sources
            .iter()
            .filter(|source| source.enabled || source.waits_to_answer)
            // One the 18+ filter keeps out serves nothing now, and its toast would name it on any page.
            .filter(|source| types::source_visible(source, hide18))
            .partition(|source| source.enabled);
        let asked: Vec<String> = on.iter().chain(&waiting).map(|s| s.id.clone()).collect();
        if asked.is_empty() {
            return (Vec::new(), Vec::new());
        }
        let before = health::statuses(db).await.unwrap_or_default();
        let Ok(rows) = self.check_sources(app, db, &asked, timeout_sec).await else {
            return (Vec::new(), Vec::new());
        };
        let after = health::statuses(db).await.unwrap_or_default();

        let mut back = Vec::new();
        for source in waiting {
            let steady = health::answers_again(db, &source.id).await.unwrap_or(false);
            if steady && persist::wake(db, &source.id).await.unwrap_or(false) {
                back.push(types::BackSource {
                    id: source.id.clone(),
                    name: source.name.clone(),
                    mode: source.mode,
                });
            }
        }

        let ids = newly_failing(&before, &after, &rows);
        let stopped = rows
            .into_iter()
            .filter(|row| ids.contains(&row.id) && on.iter().any(|source| source.id == row.id))
            .filter_map(|row| {
                let source = sources.iter().find(|source| source.id == row.id)?;
                Some(types::StoppedSource {
                    id: row.id,
                    name: source.name.clone(),
                    mode: source.mode,
                    error: row.error,
                    reason: row.reason,
                })
            })
            .collect();
        (stopped, back)
    }

    pub async fn watch_local(&self, db: &Db, path: &str, enabled: bool) -> Result<(), IpcError> {
        self.watch.set(db.clone(), PathBuf::from(path), enabled)
    }

    /// Notes that `torrent_id` was added from a search result of `source_id` (see [`persist::record_found`]).
    pub async fn record_found(
        &self,
        db: &Db,
        source_id: &str,
        torrent_id: i64,
    ) -> Result<bool, IpcError> {
        persist::record_found(db, source_id, torrent_id).await
    }

    pub async fn remove_source(&self, db: &Db, id: &str) -> Result<(), IpcError> {
        persist::remove_source(db, id).await
    }

    /// `until_it_answers`: rests it only until the schedule finds it answering again (see [`persist::set_enabled`]).
    pub async fn set_enabled(
        &self,
        db: &Db,
        id: &str,
        enabled: bool,
        until_it_answers: bool,
    ) -> Result<Source, IpcError> {
        persist::set_enabled(db, id, enabled, until_it_answers).await
    }

    pub async fn set_key(
        &self,
        db: &Db,
        id: &str,
        key: &str,
        value: &str,
    ) -> Result<Source, IpcError> {
        persist::set_key(db, id, key, value).await
    }

    pub async fn reorder(
        &self,
        db: &Db,
        mode: Mode,
        ids: Vec<String>,
    ) -> Result<Vec<Source>, IpcError> {
        persist::reorder(db, mode, &ids).await
    }

    pub async fn update_settings(
        &self,
        db: &Db,
        id: &str,
        settings: serde_json::Value,
    ) -> Result<Source, IpcError> {
        persist::update_settings(db, id, settings).await
    }

    pub async fn get_prefs(&self, db: &Db, id: &str) -> Result<SourcePrefs, IpcError> {
        persist::get_prefs(db, id).await
    }

    /// *What it may do* (F86): tier, hosts and signer of one source.
    pub async fn permissions(&self, db: &Db, id: &str) -> Result<SourcePermissions, IpcError> {
        persist::permissions(db, id).await
    }

    pub async fn set_prefs(
        &self,
        db: &Db,
        id: &str,
        prefs: SourcePrefs,
    ) -> Result<SourcePrefs, IpcError> {
        persist::set_prefs(db, id, prefs).await
    }

    /// Real one-source search for the sheet (F83). Not stored; up to five preview rows.
    pub async fn try_search(
        &self,
        db: &Db,
        id: &str,
        query: &str,
        timeout_sec: u32,
    ) -> Result<TrySearchResult, IpcError> {
        let q = query.trim();
        if q.is_empty() {
            return Ok(TrySearchResult::failed(0, "Type a title to try."));
        }
        let timeout_sec = timeout_sec.clamp(2, 30);
        let start = Instant::now();
        let (manifest, settings) = self.load_for_request(db, id).await?;
        let mode = match manifest.mode {
            types::SourceMode::Manga => Mode::Manga,
            _ => Mode::Anime,
        };
        let timeout = Duration::from_secs(u64::from(timeout_sec));
        // The categories Search would ask, so the sheet's try matches it.
        let (_, categories) =
            request::plan(&manifest, mode, q, &SearchFilters::default(), &settings);
        let search = adapters::search(&self.http, &manifest, &settings, q, &categories);
        let result = match tokio::time::timeout(timeout, search).await {
            Ok(inner) => inner,
            Err(_) => {
                let ms = start.elapsed().as_millis() as u32;
                let error = format!("timed out after {timeout_sec} s");
                return Ok(TrySearchResult::failed(ms, error));
            }
        };
        let ms = start.elapsed().as_millis() as u32;
        match result {
            Ok(mut raw) => {
                let newest_only = !adapters::can_search(&manifest);
                if newest_only {
                    raw.retain(|r| aggregate::has_words(&r.title, q));
                }
                let mut resolutions = Vec::new();
                let mut items = Vec::new();
                for r in &raw {
                    let parsed = crate::parse::parse(&r.title, mode);
                    let quality = parsed.resolution.unwrap_or_default();
                    if !quality.is_empty() && !resolutions.contains(&quality) {
                        resolutions.push(quality.clone());
                    }
                    if items.len() < TRY_ITEMS {
                        items.push(TrySearchItem {
                            name: r.title.clone(),
                            group: parsed.group.unwrap_or_default(),
                            quality,
                            size_bytes: r.size_bytes,
                        });
                    }
                }
                resolutions.sort_by_key(|name| std::cmp::Reverse(lines_of(name)));
                Ok(TrySearchResult {
                    ok: true,
                    ms,
                    total: raw.len() as u32,
                    items,
                    error: None,
                    reason: None,
                    releases: raw.iter().map(aggregate::release_ids).collect(),
                    resolutions,
                    newest_only,
                })
            }
            Err(e) => Ok(TrySearchResult::failed(ms, e.message)),
        }
    }

    /// Catalogue rows from every added repo for the current mode (F85 Available). 18+ ones too, marked `nsfw`: the filter
    /// keeps a source out of Search, not from being installed.
    pub async fn list_available(
        &self,
        db: &Db,
        mode: Mode,
    ) -> Result<Vec<AvailablePlugin>, IpcError> {
        let repos = persist::list_repos(db).await?;
        let installed: HashMap<String, (Source, Manifest)> = persist::list_loaded(db, None)
            .await?
            .into_iter()
            .map(|loaded| (loaded.0.id.clone(), loaded))
            .collect();

        let mut out = Vec::new();
        for repo in repos {
            let Some(index) = stored_index(db, &repo.url).await else {
                continue;
            };
            for plugin in index.plugins {
                let plugin_mode = plugin.mode.to_lowercase();
                if plugin_mode != "both" && plugin_mode != mode.as_str() {
                    continue;
                }
                let installed_row = installed.get(&plugin.id);
                // What an update of a source installed from here would change, from the index.
                let update = installed_row.filter(|(s, _)| {
                    s.repo_url.as_deref() == Some(repo.url.as_str())
                        && repo::is_newer(&plugin.version, s.version.as_deref())
                });
                let new_hosts = match update.map(|(_, manifest)| manifest.allow_hosts()) {
                    Some(known) => plugin
                        .hosts
                        .iter()
                        .filter(|h| !known.contains(h))
                        .cloned()
                        .collect(),
                    None => Vec::new(),
                };
                let next_type = serde_json::from_value::<SourceType>(serde_json::Value::String(
                    plugin.type_.to_lowercase(),
                ))
                .ok();
                let was_type = update
                    .map(|(s, _)| s.type_)
                    .filter(|t| next_type.is_some_and(|next| next != *t));
                out.push(AvailablePlugin {
                    id: plugin.id,
                    name: plugin.name,
                    version: plugin.version,
                    mode: plugin.mode,
                    lang: plugin.lang,
                    type_: plugin.type_,
                    nsfw: plugin.nsfw,
                    repo_url: repo.url.clone(),
                    repo_name: repo.name.clone(),
                    installed: installed_row.is_some(),
                    installed_version: installed_row.and_then(|(s, _)| s.version.clone()),
                    deprecated: plugin.deprecated,
                    update: update.is_some(),
                    new_hosts,
                    was_type,
                });
            }
        }
        // What is not installed yet comes first, each part by name.
        out.sort_by_cached_key(|plugin| (plugin.installed, plugin.name.to_lowercase()));
        Ok(out)
    }

    pub async fn repos_remove(&self, db: &Db, url: &str) -> Result<(), IpcError> {
        persist::remove_repo(db, url).await
    }

    pub async fn test_url(
        &self,
        url: &str,
        type_: &str,
        api_key: Option<String>,
    ) -> Result<TestResult, IpcError> {
        let start = Instant::now();
        let parsed = url::Url::parse(url).map_err(|e| IpcError::new("bad_url", e.to_string()))?;
        let mut settings = serde_json::Map::new();
        // As `add_feed` will ask it. The key goes in here, where the address is only used once.
        let (url, api_key) = feed_address(url, type_, api_key);
        if let Some(k) = api_key {
            settings.insert(FEED_KEY.into(), serde_json::Value::String(k));
        }
        let mut manifest_json = feed_manifest(
            "user.test.ephemeral",
            "Test",
            Mode::Anime,
            type_,
            &parsed,
            &url,
        );
        manifest_json["limits"] =
            serde_json::json!({ "rps": 1.0, "timeoutMs": 8000, "cacheSec": 0 });
        let manifest = parse_manifest(&manifest_json.to_string())?;
        let settings_v = serde_json::Value::Object(settings);
        self.run_test(&manifest, &settings_v, start).await
    }

    pub async fn test_source(&self, db: &Db, source_id: &str) -> Result<TestResult, IpcError> {
        let start = Instant::now();
        let (manifest, settings) = self.load_for_request(db, source_id).await?;
        self.run_test(&manifest, &settings, start).await
    }

    async fn run_test(
        &self,
        manifest: &Manifest,
        settings: &serde_json::Value,
        start: Instant,
    ) -> Result<TestResult, IpcError> {
        let mut capabilities = manifest.capabilities.clone();
        let mut note: Option<String> = None;
        if manifest.type_ == SourceType::Torznab {
            let caps = adapters::fetch_caps(&self.http, manifest, settings).await?;
            for s in &caps.searching {
                if !capabilities.iter().any(|c| c == s) {
                    capabilities.push(s.clone());
                }
            }
            if !caps.categories.is_empty() {
                note = Some(format!("categories: {}", caps.categories.join(", ")));
            }
        }
        let items = adapters::latest(&self.http, manifest, settings, &[]).await?;
        Ok(TestResult {
            ok: true,
            item_count: items.len() as u32,
            latency_ms: start.elapsed().as_millis() as u32,
            capabilities,
            note,
        })
    }

    /// Fan-out search that waits for every source (each capped by its timeout).
    pub async fn search_collect(
        &self,
        db: &Db,
        mode: Mode,
        query: &str,
        filters: &SearchFilters,
        hide18: bool,
        purpose: SearchUse,
    ) -> Result<Vec<SearchHit>, IpcError> {
        let handle = format!("collect-{}", Uuid::new_v4());
        let (alive_tx, _) = live_watch::channel(true);
        self.searches.lock().insert(handle.clone(), alive_tx);
        let (tx, mut rx) = mpsc::unbounded_channel();
        self.spawn_search_workers(
            db.clone(),
            mode,
            query.to_string(),
            filters.clone(),
            handle.clone(),
            tx,
            hide18,
            purpose,
            Asks::All,
            None,
        );
        let mut last = Vec::new();
        while let Some(update) = rx.recv().await {
            last = update.items;
            if update.status == "done" || update.status == "error" {
                break;
            }
        }
        self.searches.lock().remove(&handle);
        Ok(last)
    }

    /// The source with this id when it may be asked in `mode`: installed, on, and not hidden as 18+.
    pub(crate) async fn searchable_one(
        &self,
        db: &Db,
        mode: Mode,
        id: &str,
        hide18: bool,
    ) -> Result<Option<Searchable>, IpcError> {
        let all = searchable(db, mode, hide18, SearchUse::Search).await?;
        Ok(all.into_iter().find(|asked| asked.source.id == id))
    }

    /// The sources that Enten may ask by itself.
    pub(crate) async fn automatic(
        &self,
        db: &Db,
        mode: Mode,
        hide18: bool,
    ) -> Result<Vec<Searchable>, IpcError> {
        searchable(db, mode, hide18, SearchUse::Auto).await
    }

    /// What one source lists for `query` (its newest page when empty), through its own sheet, newest first. The answer
    /// counts in its health like any other. For Home's *Latest from a source* (F32).
    pub(crate) async fn latest_of(
        &self,
        db: &Db,
        mode: Mode,
        asked: Searchable,
        query: &str,
        filters: &SearchFilters,
    ) -> Result<Vec<SearchHit>, IpcError> {
        // Held until the answer is in: dropping it cancels the ask.
        let (_alive, cancel) = live_watch::channel(true);
        let (tx, mut rx) = mpsc::unbounded_channel::<SourceResult>();
        SourceAsk {
            db: db.clone(),
            http: self.http.clone(),
            mode,
            query: query.to_owned(),
            filters: filters.clone(),
            cap: None,
            defaults: self.defaults.lock().clone(),
            is_more: false,
        }
        .spawn(0, asked, tx, cancel);
        let (rules, raw) = match rx.recv().await {
            Some((_, answer)) => answer?,
            None => return Err(IpcError::new("source", "the source gave no answer")),
        };
        let mut by_hash = HashMap::new();
        let mut no_hash = Vec::new();
        aggregate::fold_into(&mut by_hash, &mut no_hash, raw, filters, mode, &rules);
        let mut hits = hits_so_far(&by_hash, &no_hash, &self.hints);
        hits.sort_by_key(|hit| std::cmp::Reverse(hit.published_unix));
        Ok(hits)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn search_query(
        &self,
        app: AppHandle,
        db: Db,
        mode: Mode,
        query: String,
        filters: SearchFilters,
        hide18: bool,
        asks: Asks,
        also: Option<Also>,
    ) -> SearchHandle {
        let handle = Uuid::new_v4().to_string();
        let (alive_tx, _) = live_watch::channel(true);
        self.searches.lock().insert(handle.clone(), alive_tx);
        let (tx, mut rx) = mpsc::unbounded_channel::<SearchUpdate>();
        self.spawn_search_workers(
            db,
            mode,
            query,
            filters,
            handle.clone(),
            tx,
            hide18,
            SearchUse::Search,
            asks,
            also,
        );
        let engine = self.clone();
        let handle_bg = handle.clone();
        tauri::async_runtime::spawn(async move {
            while let Some(update) = rx.recv().await {
                let alive = engine
                    .searches
                    .lock()
                    .get(&handle_bg)
                    .is_some_and(|tx| *tx.borrow());
                if !alive {
                    break;
                }
                let _ = app.emit(
                    "enten:search-results",
                    SearchEvent {
                        handle: &handle_bg,
                        status: update.status,
                        items: &update.items,
                        sources: &update.sources,
                        errors: &update.errors,
                        also: &update.also,
                    },
                );
                if update.status == "done" || update.status == "error" {
                    break;
                }
            }
            engine.searches.lock().remove(&handle_bg);
        });
        SearchHandle { handle }
    }

    #[allow(clippy::too_many_arguments)]
    fn spawn_search_workers(
        &self,
        db: Db,
        mode: Mode,
        query: String,
        filters: SearchFilters,
        handle: String,
        tx: mpsc::UnboundedSender<SearchUpdate>,
        hide18: bool,
        purpose: SearchUse,
        asks: Asks,
        mut also: Option<Also>,
    ) {
        // A search that Enten makes by itself lets the searches of the user go first at every site.
        let http = match purpose {
            SearchUse::Search => self.http.clone(),
            SearchUse::Auto => self.http.behind_the_user(),
        };
        let hints = self.hints.clone();
        let defaults = self.defaults.lock().clone();
        let searches = Arc::clone(&self.searches);
        let cancel_rx = searches.lock().get(&handle).map(|tx| tx.subscribe());
        tauri::async_runtime::spawn(async move {
            let Some(mut cancel_rx) = cancel_rx else {
                return;
            };
            let sources = match searchable(&db, mode, hide18, purpose).await {
                Ok(mut s) => {
                    s.retain(|asked| filters.asks_source(&asked.source.id));
                    s
                }
                Err(e) => {
                    let _ = tx.send(SearchUpdate {
                        status: "error",
                        items: Vec::new(),
                        errors: vec![e],
                        sources: Vec::new(),
                        also: Vec::new(),
                    });
                    return;
                }
            };

            if sources.is_empty() {
                let _ = tx.send(SearchUpdate {
                    status: "done",
                    items: Vec::new(),
                    errors: Vec::new(),
                    sources: Vec::new(),
                    also: Vec::new(),
                });
                return;
            }

            let cap = match asks {
                Asks::All => None,
                Asks::InOrder { timeout } => Some(timeout),
            };
            // In order, the sources outside *Always ask* form a line: one is out at a time.
            let in_line: Vec<bool> = sources
                .iter()
                .map(|asked| cap.is_some() && !asked.prefs.pin)
                .collect();
            let first_in_line = in_line.iter().position(|&queued| queued);

            // Who is being asked goes out first, so the page can show every source before any answers.
            let mut answers: Vec<SourceAnswer> = sources
                .iter()
                .enumerate()
                .map(|(index, asked)| SourceAnswer {
                    id: asked.source.id.clone(),
                    state: if in_line[index] && Some(index) != first_in_line {
                        "waiting"
                    } else {
                        "asking"
                    },
                    ms: None,
                })
                .collect();
            let _ = tx.send(SearchUpdate {
                status: "partial",
                items: Vec::new(),
                errors: Vec::new(),
                sources: answers.clone(),
                also: Vec::new(),
            });

            let started = Instant::now();
            let (raw_tx, mut raw_rx) = mpsc::unbounded_channel::<SourceResult>();
            let ask = SourceAsk {
                db: db.clone(),
                http,
                mode,
                query,
                filters: filters.clone(),
                cap,
                defaults,
                is_more: false,
            };
            // What else to ask, once it is known. Only who answered what was typed is asked that too.
            let everybody = if also.is_some() {
                sources.clone()
            } else {
                Vec::new()
            };
            let mut more: Vec<String> = Vec::new();
            let mut heard: Vec<usize> = Vec::new();
            let mut line: VecDeque<(usize, Searchable)> = VecDeque::new();
            for (index, asked) in sources.into_iter().enumerate() {
                if in_line[index] {
                    line.push_back((index, asked));
                } else {
                    ask.spawn(index, asked, raw_tx.clone(), cancel_rx.clone());
                }
            }
            if let Some((index, asked)) = line.pop_front() {
                ask.spawn(index, asked, raw_tx.clone(), cancel_rx.clone());
            }
            // Kept only while someone can still be asked, so the channel closes when the last answer is in.
            let mut feed = (!line.is_empty() || also.is_some()).then_some(raw_tx);
            // The loop below holds `cancel_rx` mutably while it waits; the line hands out clones of this one.
            let line_cancel = cancel_rx.clone();

            let mut by_hash: HashMap<String, types::SearchHit> = HashMap::new();
            let mut no_hash: Vec<types::SearchHit> = Vec::new();
            let mut errors: Vec<IpcError> = Vec::new();
            let mut finished = 0usize;
            // Answers that will come: one of every source, less those the line never reaches, and those to what else is asked.
            let mut expected = answers.len();
            let budget = tokio::time::sleep(Duration::from_millis(SEARCH_OVERALL_BUDGET_MS));
            tokio::pin!(budget);
            let mut budget_hit = false;
            // Every update carries the whole list, sorted again. Answers that come in the same moment go out as one
            // update, and the last one is never held back.
            let mut told_at = Instant::now();
            let mut untold = false;

            loop {
                if !*cancel_rx.borrow() {
                    break;
                }
                tokio::select! {
                    biased;
                    _ = cancel_rx.wait_for(|alive| !*alive) => {
                        break;
                    }
                    told = async {
                        match also.as_mut() {
                            Some(also) => also.await.unwrap_or_default(),
                            None => std::future::pending().await,
                        }
                    } => {
                        also = None;
                        more = told;
                        if let Some(raw_tx) = &feed {
                            for &index in &heard {
                                expected += ask.spawn_more(&more, answers.len(), &everybody[index], raw_tx, &line_cancel);
                            }
                        }
                        if line.is_empty() && finished >= answers.len() {
                            feed = None;
                        }
                        let is_done = finished >= expected;
                        if !is_done && told_at.elapsed() < SEARCH_UPDATE_GAP {
                            untold = true;
                            continue;
                        }
                        (told_at, untold) = (Instant::now(), false);
                        let _ = tx.send(SearchUpdate {
                            status: if is_done { "done" } else { "partial" },
                            items: hits_so_far(&by_hash, &no_hash, &hints),
                            errors: errors.clone(),
                            sources: answers.clone(),
                            also: more.clone(),
                        });
                        if is_done {
                            break;
                        }
                    }
                    msg = raw_rx.recv() => {
                        let Some((index, result)) = msg else {
                            let _ = tx.send(SearchUpdate {
                                status: "done",
                                items: hits_so_far(&by_hash, &no_hash, &hints),
                                errors,
                                sources: answers.clone(),
                                also: more.clone(),
                            });
                            break;
                        };
                        let ms = u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX);
                        let mut found = false;
                        let state = match result {
                            Ok((rules, items)) => {
                                found = aggregate::fold_into(
                                    &mut by_hash,
                                    &mut no_hash,
                                    items,
                                    &filters,
                                    mode,
                                    &rules,
                                ) > 0;
                                "answered"
                            }
                            // It answered what was typed: that one of the other questions failed changes nothing.
                            Err(_) if index >= answers.len() => "failed",
                            Err(e) => {
                                let state = if e.code == "timeout" { "timeout" } else { "failed" };
                                errors.push(e);
                                state
                            }
                        };
                        finished += 1;
                        if let Some(answer) = answers.get_mut(index) {
                            answer.state = state;
                            answer.ms = Some(ms);
                            if state == "answered" {
                                heard.push(index);
                                if let Some(raw_tx) = feed.as_ref().filter(|_| !more.is_empty()) {
                                    expected += ask.spawn_more(&more, answers.len(), &everybody[index], raw_tx, &line_cancel);
                                }
                            }
                        }
                        if in_line.get(index) == Some(&true) {
                            if found {
                                // The title is found: the rest of the line is not asked.
                                for (later, _) in line.drain(..) {
                                    answers[later].state = "skipped";
                                    expected -= 1;
                                }
                            } else if let (Some((next, asked)), Some(raw_tx)) = (line.pop_front(), &feed) {
                                answers[next].state = "asking";
                                ask.spawn(next, asked, raw_tx.clone(), line_cancel.clone());
                            }
                        }
                        let still_asks = answers
                            .iter()
                            .any(|answer| matches!(answer.state, "asking" | "waiting"));
                        if line.is_empty() && also.is_none() && (more.is_empty() || !still_asks) {
                            feed = None;
                        }
                        let is_done = finished >= expected && also.is_none();
                        if !is_done && told_at.elapsed() < SEARCH_UPDATE_GAP {
                            untold = true;
                            continue;
                        }
                        (told_at, untold) = (Instant::now(), false);
                        let _ = tx.send(SearchUpdate {
                            status: if is_done { "done" } else { "partial" },
                            items: hits_so_far(&by_hash, &no_hash, &hints),
                            errors: errors.clone(),
                            sources: answers.clone(),
                            also: more.clone(),
                        });
                        if is_done {
                            break;
                        }
                    }
                    _ = &mut budget, if !budget_hit => {
                        budget_hit = true;
                        // Show what we have; keep waiting for late sources (they still emit partial/done).
                        (told_at, untold) = (Instant::now(), false);
                        let _ = tx.send(SearchUpdate {
                            status: "partial",
                            items: hits_so_far(&by_hash, &no_hash, &hints),
                            errors: errors.clone(),
                            sources: answers.clone(),
                            also: more.clone(),
                        });
                    }
                    () = tokio::time::sleep(SEARCH_UPDATE_GAP.saturating_sub(told_at.elapsed())), if untold => {
                        (told_at, untold) = (Instant::now(), false);
                        let _ = tx.send(SearchUpdate {
                            status: "partial",
                            items: hits_so_far(&by_hash, &no_hash, &hints),
                            errors: errors.clone(),
                            sources: answers.clone(),
                            also: more.clone(),
                        });
                    }
                }
            }

            // A finished search the user ran says which sources added something the others did not.
            if purpose == SearchUse::Search && *cancel_rx.borrow() {
                let answered: Vec<&str> = answers
                    .iter()
                    .filter(|answer| answer.state == "answered")
                    .map(|answer| answer.id.as_str())
                    .collect();
                let outcomes = compared_outcomes(&answered, &by_hash, &no_hash);
                if !outcomes.is_empty()
                    && let Err(e) = persist::record_compared(&db, outcomes).await
                {
                    tracing::warn!(error = %e.message, "counting what each source added failed");
                }
            }
        });
    }

    pub fn search_cancel(&self, handle: &str) -> Result<(), IpcError> {
        if let Some(tx) = self.searches.lock().get(handle) {
            let _ = tx.send(false);
        }
        Ok(())
    }

    /// Stop every in-flight search so hits stop arriving after the window locks.
    pub fn cancel_searches(&self) {
        for tx in self.searches.lock().values() {
            let _ = tx.send(false);
        }
    }

    /// F85: the repository's own *Auto-update*.
    pub async fn repos_set_auto_update(
        &self,
        db: &Db,
        url: &str,
        auto: bool,
    ) -> Result<Repo, IpcError> {
        persist::set_repo_auto_update(db, url, auto).await
    }

    /// Reads the index of every repository (or just `url`) again, a local folder's from the folder; one that
    /// updates by itself (its own *Auto-update*, else `auto_default`, `sources.autoUpdate`) then installs the
    /// newer versions it lists for the sources installed from it.
    pub async fn refresh_repos(
        &self,
        db: &Db,
        url: Option<&str>,
        auto_default: bool,
    ) -> Result<Vec<Repo>, IpcError> {
        self.refresh_repos_into(db, url, auto_default, &mut UpdateAllResult::default())
            .await
    }

    /// `refresh_repos`, adding what the updates did to `done`.
    async fn refresh_repos_into(
        &self,
        db: &Db,
        url: Option<&str>,
        auto_default: bool,
        done: &mut UpdateAllResult,
    ) -> Result<Vec<Repo>, IpcError> {
        let repos = persist::list_repos(db).await?;
        let mut failed = None;
        for repo in repos
            .iter()
            .filter(|r| url.map(|u| u == r.url).unwrap_or(true))
        {
            // A failure must not stop the rest, but it is reported once they are done: it can be
            // a changed signing key.
            let refreshed = if repo.local {
                repo::refresh_local_folder(db, &repo.url).await
            } else {
                repo::refresh_remote_url(&self.http, db, &repo.url).await
            };
            match refreshed {
                // A local folder has no Auto-update: its sources change when the user installs or the watcher does.
                Ok(_) if !repo.local && repo.auto_update.unwrap_or(auto_default) => {
                    self.apply_updates(db, &repo.url, done).await;
                }
                Ok(_) => {}
                Err(e) => {
                    tracing::warn!(repo = %repo.name, error = %e.message, "refreshing a repository failed");
                    failed.get_or_insert(IpcError {
                        message: format!("{}: {}", repo.name, e.message),
                        ..e
                    });
                }
            }
        }
        if let Some(e) = failed {
            return Err(e);
        }
        persist::list_repos(db).await
    }

    /// F85 schedule: refreshes each remote repository that updates by itself and whose index is a
    /// day old, which applies its updates, and returns what they did. Failures are logged; the next
    /// look is in an hour.
    async fn refresh_stale_repos(&self, db: &Db, auto_default: bool) -> UpdateAllResult {
        let mut done = UpdateAllResult::default();
        let Ok(stale) = persist::remote_repos_older_than(db, REPO_INDEX_MAX_AGE).await else {
            return done;
        };
        for repo in stale {
            if repo.auto_update.unwrap_or(auto_default) {
                let _ = self
                    .refresh_repos_into(db, Some(&repo.url), auto_default, &mut done)
                    .await;
            }
        }
        done
    }

    /// F85: installs the newer version the repository's stored index lists for each source installed
    /// from it, adding what came of each to `done`. An update that may reach a new host is left for
    /// the user in Available.
    async fn apply_updates(&self, db: &Db, repo_url: &str, done: &mut UpdateAllResult) {
        let Ok(repo) = persist::get_repo(db, repo_url).await else {
            return;
        };
        let Ok(installed) = persist::list_sources(db, None).await else {
            return;
        };
        self.update_from_repo(db, &repo, &installed, done).await;
    }

    /// F85 *Update all*: every source of `mode` whose repository's stored index lists a later
    /// version, by the same rule as auto-update (one that reaches further waits in Available).
    pub async fn update_all(&self, db: &Db, mode: Mode) -> Result<UpdateAllResult, IpcError> {
        let installed = persist::list_sources(db, Some(mode)).await?;
        let mut done = UpdateAllResult::default();
        for repo in persist::list_repos(db).await? {
            self.update_from_repo(db, &repo, &installed, &mut done)
                .await;
        }
        Ok(done)
    }

    /// F87: the followed titles of `mode` that use `from`, each with whether a search on `to` finds
    /// it (at least one release for one of its first two search terms, within `timeout_sec`).
    pub async fn match_titles(
        &self,
        db: &Db,
        mode: Mode,
        from: &str,
        to: &str,
        timeout_sec: u32,
    ) -> Result<Vec<TitleMatch>, IpcError> {
        if from == to {
            return Err(IpcError::new(
                "bad_request",
                "pick another source to move to",
            ));
        }
        let titles = titles::titles_using(db, mode, from).await?;
        if titles.is_empty() {
            return Ok(Vec::new());
        }
        let (manifest, settings) = self.load_for_request(db, to).await?;
        let timeout = Duration::from_secs(u64::from(timeout_sec.clamp(2, 30)));
        let mut running = tokio::task::JoinSet::new();
        for (index, title) in titles.into_iter().enumerate() {
            let http = self.http.clone();
            let manifest = manifest.clone();
            let settings = settings.clone();
            running.spawn(async move {
                let mut found = false;
                for term in title
                    .search_terms
                    .iter()
                    .filter(|t| !t.trim().is_empty())
                    .take(2)
                {
                    let search = adapters::search(&http, &manifest, &settings, term.trim(), &[]);
                    if let Ok(Ok(hits)) = tokio::time::timeout(timeout, search).await
                        && !hits.is_empty()
                    {
                        found = true;
                        break;
                    }
                }
                let matched = TitleMatch {
                    series_id: title.series_id,
                    title: title.title,
                    found,
                };
                (index, matched)
            });
        }
        Ok(in_order(running).await)
    }

    /// F87: the rules of `series_ids` ask `to` where they asked `from`. Both must be sources of `mode`.
    pub async fn move_titles(
        &self,
        db: &Db,
        mode: Mode,
        from: &str,
        to: &str,
        series_ids: &[i64],
    ) -> Result<MoveTitlesResult, IpcError> {
        if from == to {
            return Err(IpcError::new(
                "bad_request",
                "pick another source to move to",
            ));
        }
        for id in [from, to] {
            if !persist::get_source(db, id).await?.mode.matches(mode) {
                return Err(IpcError::new(
                    "bad_request",
                    format!("`{id}` is not a source of this mode"),
                ));
            }
        }
        titles::move_titles(db, from, to, series_ids).await
    }

    /// F85 `repos_check_updates`: every installed source whose own repository's stored index lists
    /// another version, once per mode it serves. Reads the stored indexes only (`repos_refresh`
    /// fetches them).
    pub async fn check_updates(&self, db: &Db) -> Result<Vec<PendingUpdate>, IpcError> {
        let installed = persist::list_sources(db, None).await?;
        let mut out = Vec::new();
        for repo in persist::list_repos(db).await? {
            let Some(index) = stored_index(db, &repo.url).await else {
                continue;
            };
            for (source, plugin) in pending_in(&index, &repo, &installed) {
                let modes: &[Mode] = match source.mode {
                    SourceMode::Anime => &[Mode::Anime],
                    SourceMode::Manga => &[Mode::Manga],
                    SourceMode::Both => &[Mode::Anime, Mode::Manga],
                };
                for mode in modes {
                    out.push(PendingUpdate {
                        mode: *mode,
                        id: source.id.clone(),
                        from: source.version.clone().unwrap_or_default(),
                        to: plugin.version.clone(),
                    });
                }
            }
        }
        Ok(out)
    }

    /// Updates the sources of `installed` that came from `repo` and whose version its stored index
    /// does not match, adding each outcome to `done`.
    async fn update_from_repo(
        &self,
        db: &Db,
        repo: &Repo,
        installed: &[Source],
        done: &mut UpdateAllResult,
    ) {
        // A folder may have changed since it was last read; a failure is noted on the repository.
        if repo.local {
            let _ = repo::refresh_local_folder(db, &repo.url).await;
        }
        let Some(index) = stored_index(db, &repo.url).await else {
            return;
        };
        for (source, plugin) in pending_in(&index, repo, installed) {
            let outcome = if repo.local {
                repo::update_from_local(db, &PathBuf::from(&repo.url), &source.id).await
            } else {
                repo::update_from_remote(&self.http, db, &repo.url, &source.id).await
            };
            match outcome {
                Ok(true) => {
                    done.updated += 1;
                    done.sources.push(types::UpdatedSource {
                        id: source.id.clone(),
                        name: source.name.clone(),
                        mode: source.mode,
                        from: source.version.clone(),
                        to: plugin.version.clone(),
                    });
                }
                Ok(false) => {
                    tracing::info!(source = %source.id, "an update that reaches further waits for the user");
                    done.waiting_for_approval.push(source.id.clone());
                }
                Err(e) => {
                    tracing::warn!(source = %source.id, error = %e.message, "updating a source failed");
                    done.failed.push(source.id.clone());
                }
            }
        }
    }
}

/// The repository's stored index, if it has one that parses.
async fn stored_index(db: &Db, repo_url: &str) -> Option<repo::RepoIndex> {
    persist::get_repo_pin(db, repo_url)
        .await
        .ok()
        .and_then(|pin| pin.index_json)
        .and_then(|json| repo::parse_index_text(&json).ok())
}

/// The sources of `installed` that came from `repo` and that `index` lists a later version of, each
/// with that index row. An index behind what is installed (a folder edited after it was read) offers nothing.
fn pending_in<'a>(
    index: &'a repo::RepoIndex,
    repo: &'a Repo,
    installed: &'a [Source],
) -> impl Iterator<Item = (&'a Source, &'a repo::RepoPlugin)> {
    installed
        .iter()
        .filter(move |s| s.repo_url.as_deref() == Some(repo.url.as_str()))
        .filter_map(move |source| {
            let plugin = index.plugins.iter().find(|p| p.id == source.id)?;
            repo::is_newer(&plugin.version, source.version.as_deref()).then_some((source, plugin))
        })
}

/// Enabled, visible sources that answer `purpose`, each with the preferences of its sheet.
async fn searchable(
    db: &Db,
    mode: Mode,
    hide18: bool,
    purpose: SearchUse,
) -> Result<Vec<Searchable>, IpcError> {
    let saved = persist::prefs_rows(db).await?;
    let mut out = Vec::new();
    for (source, manifest) in persist::list_loaded(db, Some(mode)).await? {
        if !source.enabled || !types::source_visible(&source, hide18) {
            continue;
        }
        let prefs = persist::row_to_prefs(saved.get(&source.id), &source, &manifest);
        if purpose.accepts(&prefs.use_for) {
            out.push(Searchable {
                source,
                manifest,
                prefs,
            });
        }
    }
    Ok(out)
}

/// The ids of the sources that Enten may ask by itself.
pub(crate) async fn automatic_ids(
    db: &Db,
    mode: Mode,
    hide18: bool,
) -> Result<Vec<String>, IpcError> {
    let sources = searchable(db, mode, hide18, SearchUse::Auto).await?;
    Ok(sources.into_iter().map(|one| one.source.id).collect())
}

/// How every source that was ever checked does, by id.
pub(crate) async fn health_by_source(db: &Db) -> Result<HashMap<String, Health>, IpcError> {
    health::statuses(db).await
}

/// How a search asks the sources (F84, `sources.searchMode`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Asks {
    /// Every source at once, each for as long as its manifest allows.
    All,
    /// One after another in the user's order, each for at most `timeout`, until one finds the title.
    /// Sources set to *Always ask* go out at the start and are asked whatever the others find.
    InOrder { timeout: Duration },
}

/// What else to ask the sources, when somebody knows it.
pub(crate) type Also = oneshot::Receiver<Vec<String>>;

/// What one source sent back: its index in the search, then its rules and releases or the error.
type SourceResult = (usize, Result<(SourceRules, Vec<RawRelease>), IpcError>);

/// What every source of one search is asked.
#[derive(Clone)]
struct SourceAsk {
    db: Db,
    http: SourceHttp,
    mode: Mode,
    query: String,
    filters: SearchFilters,
    /// In order: how long one source may take. `None` uses the manifest's own timeout.
    cap: Option<Duration>,
    defaults: SourceDefaults,
    /// One more question to a source that answered already. It says nothing of how the source does: three of them that fail would make a
    /// source that answers one that does not.
    is_more: bool,
}

impl SourceAsk {
    /// Asks one source these questions too. Their answers come with an index that no source has. Says how many were sent.
    fn spawn_more(
        &self,
        queries: &[String],
        index: usize,
        asked: &Searchable,
        raw_tx: &mpsc::UnboundedSender<SourceResult>,
        cancel: &live_watch::Receiver<bool>,
    ) -> usize {
        for query in queries {
            let ask = Self {
                query: query.clone(),
                is_more: true,
                ..self.clone()
            };
            ask.spawn(index, asked.clone(), raw_tx.clone(), cancel.clone());
        }
        queries.len()
    }

    /// Asks one source on its own task, records the answer in its health, and sends it to `raw_tx`.
    /// Sends nothing once the search is cancelled.
    fn spawn(
        &self,
        index: usize,
        asked: Searchable,
        raw_tx: mpsc::UnboundedSender<SourceResult>,
        mut cancel: live_watch::Receiver<bool>,
    ) {
        let Searchable {
            source: src,
            manifest,
            mut prefs,
        } = asked;
        // A sheet left at *Any* follows `sources.lang`.
        if prefs.lang == "any" {
            prefs.lang = self.defaults.lang.into();
        }
        let (rate, is_more) = (self.defaults.rate, self.is_more);
        let (db, http, mode, query, filters, cap) = (
            self.db.clone(),
            self.http.clone(),
            self.mode,
            self.query.clone(),
            self.filters.clone(),
            self.cap,
        );
        tauri::async_runtime::spawn(async move {
            let start = Instant::now();
            let result = tokio::select! {
                biased;
                _ = cancel.wait_for(|alive| !*alive) => {
                    return;
                }
                result = async {
                    let (manifest, settings) =
                        persist::for_request(manifest, &src.settings, prefs.rate_rps, rate).await?;
                    let timeout = cap.unwrap_or_else(|| {
                        Duration::from_millis(if manifest.limits.timeout_ms > 0 {
                            manifest.limits.timeout_ms
                        } else {
                            SEARCH_SOURCE_DEFAULT_MS
                        })
                    });
                    let (query, categories) =
                        request::plan(&manifest, mode, &query, &filters, &settings);
                    match tokio::time::timeout(
                        timeout,
                        adapters::search(&http, &manifest, &settings, &query, &categories),
                    )
                    .await
                    {
                        Ok(inner) => inner.map(|items| {
                            let lang = manifest.lang.clone();
                            (SourceRules { prefs, lang }, items)
                        }),
                        Err(_) => Err(IpcError::new(
                            "timeout",
                            format!(
                                "source `{}` timed out after {}ms",
                                src.id,
                                timeout.as_millis()
                            ),
                        )),
                    }
                } => result,
            };
            if !*cancel.borrow() {
                return;
            }
            let ms = start.elapsed().as_millis() as u32;
            // A source that was not asked, because the adapter for it is down, did not fail.
            let asked = !result.as_ref().is_err_and(|e| e.code == "vpn_down");
            if !is_more && asked {
                let error = result.as_ref().err().map(|e| e.message.as_str());
                let _ = health::record_probe(&db, &src.id, error.is_none(), Some(ms), None, error)
                    .await;
            }
            let _ = raw_tx.send((index, result));
        });
    }
}

/// The checked sources that did not answer and are failing now but were not before the round: the moment a source
/// stops answering, reported once however long it stays down.
fn newly_failing(
    before: &HashMap<String, Health>,
    after: &HashMap<String, Health>,
    rows: &[SourceCheckResult],
) -> Vec<String> {
    rows.iter()
        .filter(|row| !row.ok)
        .filter(|row| after.get(&row.id) == Some(&Health::Failing))
        .filter(|row| before.get(&row.id) != Some(&Health::Failing))
        .map(|row| row.id.clone())
        .collect()
}

/// The manifest of a feed that is only a URL. The caller adds its limits.
fn feed_manifest(
    id: &str,
    name: &str,
    mode: Mode,
    type_: &str,
    parsed: &url::Url,
    url: &str,
) -> serde_json::Value {
    let host = host_key(parsed);
    serde_json::json!({
        "schema": 1,
        "id": id,
        "name": name,
        "version": "1.0.0",
        "mode": mode.as_str(),
        "lang": "multi",
        "type": type_,
        "endpoints": {
            "base": format!("{}://{host}", parsed.scheme()),
            "search": url,
            "rss": url
        },
        "permissions": { "hosts": [host] },
    })
}

/// Waits for every task and puts the answers back in the order the tasks were started in.
async fn in_order<T: 'static>(running: tokio::task::JoinSet<(usize, T)>) -> Vec<T> {
    let mut rows = running.join_all().await;
    rows.sort_by_key(|(index, _)| *index);
    rows.into_iter().map(|(_, row)| row).collect()
}

/// How a feed's address is asked, and its key: the one the user typed, else the one written in a Torznab address.
fn feed_address(url: &str, type_: &str, typed: Option<String>) -> (String, Option<String>) {
    let typed = typed.filter(|key| !key.trim().is_empty());
    if type_ != "torznab" {
        return (url.to_string(), typed);
    }
    let (template, written) = adapters::torznab_template(url, typed.is_some());
    (template, typed.or(written))
}

/// The field a feed keeps its key in. `required`: it cannot work before the user types one.
fn feed_key_settings(required: bool) -> serde_json::Value {
    serde_json::json!([
        { "key": FEED_KEY, "label": FEED_KEY_LABEL, "type": "secret", "required": required }
    ])
}

/// The manifest of a Torznab feed with a place for the key in its addresses and a field to keep it in.
fn with_feed_key(manifest: &str) -> Result<String, IpcError> {
    let mut manifest: serde_json::Value = serde_json::from_str(manifest)
        .map_err(|e| IpcError::new("manifest_invalid", e.to_string()))?;
    for endpoint in ["search", "rss"] {
        if let Some(url) = manifest["endpoints"][endpoint].as_str() {
            manifest["endpoints"][endpoint] = adapters::torznab_template(url, true).0.into();
        }
    }
    if !manifest["settings"].is_array() {
        manifest["settings"] = feed_key_settings(false);
    }
    Ok(manifest.to_string())
}

/// `1080p` as 1080, to put the sharpest first; `4K` stands above them.
fn lines_of(resolution: &str) -> u32 {
    let digits: String = resolution
        .chars()
        .take_while(char::is_ascii_digit)
        .collect();
    let number = digits.parse().unwrap_or(0);
    if resolution.to_ascii_lowercase().ends_with('k') {
        number * 540
    } else {
        number
    }
}

/// Id of a source the user added by URL. The same URL always gives the same source.
fn feed_id(type_: &str, url: &str) -> String {
    let hash = persist::sha256_hex(url.as_bytes());
    format!("user.{type_}.{}", &hash[..12])
}

/// The merged hits, best first. Their trust flags are kept for the Safety Check of a later add.
/// For a finished search, each source that answered with whether it had a release no other source had (a merged release
/// lists the others in `also_on`; one without an infohash cannot be matched, so it counts as its own). Empty unless at least
/// two sources answered and something was found: with one, or with nothing at all, there is nothing to compare.
fn compared_outcomes(
    answered: &[&str],
    by_hash: &HashMap<String, types::SearchHit>,
    no_hash: &[types::SearchHit],
) -> Vec<(String, bool)> {
    if answered.len() < 2 || (by_hash.is_empty() && no_hash.is_empty()) {
        return Vec::new();
    }
    answered
        .iter()
        .map(|id| {
            let own = by_hash
                .values()
                .any(|hit| hit.source_id == *id && hit.also_on.is_empty())
                || no_hash.iter().any(|hit| hit.source_id == *id);
            (id.to_string(), own)
        })
        .collect()
}

fn hits_so_far(
    by_hash: &HashMap<String, SearchHit>,
    no_hash: &[SearchHit],
    hints: &ReleaseHints,
) -> Vec<SearchHit> {
    let items = aggregate::sorted_snapshot(by_hash, no_hash);
    for hit in &items {
        if let Some(hash) = hit.infohash.as_deref() {
            hints.record(hash, hit.trusted, hit.remake);
        }
    }
    items
}

struct SearchUpdate {
    status: &'static str,
    items: Vec<SearchHit>,
    errors: Vec<IpcError>,
    /// Every source this search asked, in the order they were asked, with how each one did so far.
    sources: Vec<SourceAnswer>,
    /// What they were asked besides what was typed.
    also: Vec<String>,
}

/// `enten:search-results`.
#[derive(Clone, serde::Serialize)]
struct SearchEvent<'a> {
    handle: &'a str,
    status: &'a str,
    items: &'a [SearchHit],
    sources: &'a [SourceAnswer],
    #[serde(skip_serializing_if = "<[_]>::is_empty")]
    errors: &'a [IpcError],
    #[serde(skip_serializing_if = "<[_]>::is_empty")]
    also: &'a [String],
}

/// How one source answered a search: `asking`, `answered`, `failed` or `timeout`; in order also `waiting`
/// (its turn has not come) and `skipped` (an earlier source found the title).
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SourceAnswer {
    id: String,
    state: &'static str,
    /// Milliseconds from the start of the search to its answer. `None` while it is still being asked.
    ms: Option<u32>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, Priority};

    const NYAA_RSS: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:nyaa="https://nyaa.si/xmlns/nyaa">
  <channel>
    <title>Nyaa</title>
    <item>
      <title>[SubsPlease] Sousou no Frieren - 28 (1080p)</title>
      <link>https://nyaa.si/view/1</link>
      <guid>https://nyaa.si/view/1</guid>
      <pubDate>Fri, 28 Nov 2025 12:00:00 -0000</pubDate>
      <nyaa:seeders>120</nyaa:seeders>
      <nyaa:leechers>4</nyaa:leechers>
      <nyaa:infoHash>ABCDEF0123456789ABCDEF0123456789ABCDEF01</nyaa:infoHash>
      <nyaa:size>1.4 GiB</nyaa:size>
      <nyaa:trusted>Yes</nyaa:trusted>
      <nyaa:remake>No</nyaa:remake>
      <nyaa:categoryId>1_2</nyaa:categoryId>
      <nyaa:category>Anime - English-translated</nyaa:category>
    </item>
  </channel>
</rss>"#;

    fn fixture_manifest(id: &str, base: &str) -> String {
        serde_json::json!({
            "schema": 1,
            "id": id,
            "name": id,
            "version": "1.0.0",
            "mode": "anime",
            "lang": "en",
            "type": "rss",
            "endpoints": {
                "base": base,
                "search": format!("{base}/?page=rss&q={{query}}"),
                "rss": format!("{base}/?page=rss")
            },
            "permissions": { "hosts": [url::Url::parse(base).unwrap().host_str().unwrap()] },
            "capabilities": ["search", "rss", "infohash", "seeders", "size", "trusted"],
            "limits": { "rps": 5.0, "timeoutMs": 2000, "cacheSec": 0 }
        })
        .to_string()
    }

    async fn temp_db() -> (Db, tempfile::TempDir) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        (db, dir)
    }

    #[tokio::test]
    async fn fresh_profile_has_no_sources() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let list = engine.sources_list(&db, None).await.unwrap();
        assert!(list.is_empty());
    }

    #[tokio::test]
    async fn invalid_manifest_rejected() {
        let err = parse_manifest(r#"{"schema":1,"id":"x"}"#).unwrap_err();
        assert_eq!(err.code, "manifest_invalid");
    }

    #[tokio::test]
    async fn rss_nyaa_fields_and_magnet() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let man_path = dir.path().join("nyaa.json");
        let base = "https://nyaa.si";
        std::fs::write(&man_path, fixture_manifest("test.nyaa", base)).unwrap();
        engine
            .import_manifest(&db, man_path.to_str().unwrap(), None)
            .await
            .unwrap();

        let search_url = "https://nyaa.si/?page=rss&q=frieren";
        engine.http().set_fixture(search_url, NYAA_RSS.as_bytes());

        let hits = engine
            .search_collect(
                &db,
                Mode::Anime,
                "frieren",
                &SearchFilters::default(),
                false,
                SearchUse::Search,
            )
            .await
            .unwrap();
        assert_eq!(hits.len(), 1);
        let hit = &hits[0];
        assert_eq!(
            hit.infohash.as_deref(),
            Some("abcdef0123456789abcdef0123456789abcdef01")
        );
        assert!(hit.trusted);
        assert_eq!(
            hit.magnet.as_deref(),
            Some("magnet:?xt=urn:btih:abcdef0123456789abcdef0123456789abcdef01")
        );
        assert_eq!(hit.seeders, Some(120));
    }

    #[tokio::test]
    async fn merge_same_infohash_across_sources() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        for (id, host) in [("test.a", "a.example"), ("test.b", "b.example")] {
            let base = format!("https://{host}");
            let path = dir.path().join(format!("{id}.json"));
            std::fs::write(&path, fixture_manifest(id, &base)).unwrap();
            engine
                .import_manifest(&db, path.to_str().unwrap(), None)
                .await
                .unwrap();
            let url = format!("{base}/?page=rss&q=frieren");
            engine.http().set_fixture(&url, NYAA_RSS.as_bytes());
        }
        let hits = engine
            .search_collect(
                &db,
                Mode::Anime,
                "frieren",
                &SearchFilters::default(),
                false,
                SearchUse::Search,
            )
            .await
            .unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].source_count, 2);
        assert_eq!(hits[0].also_on.len(), 1);
    }

    #[tokio::test]
    async fn allowlist_blocks_other_hosts() {
        let man = fixture_manifest("test.allow", "https://allowed.example");
        let manifest = parse_manifest(&man).unwrap();
        let http = SourceHttp::new().unwrap();
        http.set_fixture("https://evil.example/x", b"<rss/>");
        let err = http
            .get(
                "https://evil.example/x",
                &manifest.allow_hosts(),
                1.0,
                1000,
                0,
            )
            .await
            .unwrap_err();
        assert_eq!(err.code, "network_denied");
    }

    #[tokio::test]
    async fn local_repo_requires_confirm_when_unsigned() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let repo_dir = dir.path().join("repo");
        std::fs::create_dir_all(repo_dir.join("plugins")).unwrap();
        let index = serde_json::json!({
            "schema": 1,
            "name": "Local",
            "updated": "2026-12-03T00:00:00Z",
            "plugins": []
        });
        std::fs::write(repo_dir.join("index.min.json"), index.to_string()).unwrap();
        let err = engine
            .add_local_repo(&db, repo_dir.to_str().unwrap(), false)
            .await
            .unwrap_err();
        assert_eq!(err.code, "unsigned_repo");
        let repo = engine
            .add_local_repo(&db, repo_dir.to_str().unwrap(), true)
            .await
            .unwrap();
        assert!(!repo.signed);
        assert!(repo.local);
    }

    #[tokio::test]
    async fn a_source_counts_each_download_it_found_once_and_keeps_the_count() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let man_path = dir.path().join("found.json");
        std::fs::write(
            &man_path,
            fixture_manifest("test.found", "https://found.example"),
        )
        .unwrap();
        engine
            .import_manifest(&db, man_path.to_str().unwrap(), None)
            .await
            .unwrap();
        let mut torrents = Vec::new();
        for hash in ["a", "b"] {
            let query = sqlx::query(
                "INSERT INTO torrents (infohash, name, save_path, state, added_at, mode) \
                 VALUES (?1, ?1, 'x', 'queued', 0, 'anime')",
            )
            .bind(hash.repeat(40));
            torrents.push(
                db.execute(Priority::User, query)
                    .await
                    .unwrap()
                    .last_insert_rowid(),
            );
        }
        async fn found(engine: &SourceEngine, db: &Db) -> (u32, bool) {
            let source = engine.get_source(db, "test.found").await.unwrap();
            (source.found_count, source.found_at.is_some())
        }
        assert_eq!(found(&engine, &db).await, (0, false));

        // The same download added again counts once; a source that is not installed counts nothing.
        assert!(
            engine
                .record_found(&db, "test.found", torrents[0])
                .await
                .unwrap()
        );
        assert!(
            !engine
                .record_found(&db, "test.found", torrents[0])
                .await
                .unwrap()
        );
        assert!(
            !engine
                .record_found(&db, "gone.source", torrents[1])
                .await
                .unwrap()
        );
        assert!(
            engine
                .record_found(&db, "test.found", torrents[1])
                .await
                .unwrap()
        );
        assert_eq!(found(&engine, &db).await, (2, true));

        // Removing a download, or saving the sheet's prefs, keeps the count.
        let query = sqlx::query("DELETE FROM torrents WHERE id = ?1").bind(torrents[0]);
        db.execute(Priority::User, query).await.unwrap();
        let prefs = engine.get_prefs(&db, "test.found").await.unwrap();
        engine.set_prefs(&db, "test.found", prefs).await.unwrap();
        assert_eq!(found(&engine, &db).await, (2, true));
    }

    #[tokio::test]
    async fn sources_list_includes_health() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let man_path = dir.path().join("health.json");
        let base = "https://health.example";
        std::fs::write(&man_path, fixture_manifest("test.health", base)).unwrap();
        engine
            .import_manifest(&db, man_path.to_str().unwrap(), None)
            .await
            .unwrap();
        engine.http().set_fixture(
            "https://health.example/?page=rss&q=frieren",
            NYAA_RSS.as_bytes(),
        );
        let _ = engine
            .search_collect(
                &db,
                Mode::Anime,
                "frieren",
                &SearchFilters::default(),
                false,
                SearchUse::Search,
            )
            .await
            .unwrap();

        let list = engine.sources_list(&db, None).await.unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].health, Health::Ok);
    }

    /// An index signed by `key` (`None`: unsigned), naming `named` as its key.
    fn repo_index(
        key: Option<&ed25519_dalek::SigningKey>,
        named: Option<&ed25519_dalek::SigningKey>,
    ) -> String {
        use base64::Engine;
        use ed25519_dalek::Signer;
        let b64 = base64::engine::general_purpose::STANDARD;
        let mut index = serde_json::json!({ "schema": 1, "name": "Keyed", "updated": "2026-12-25T00:00:00Z", "plugins": [] });
        if let Some(named) = named {
            index["publicKey"] =
                format!("ed25519:{}", b64.encode(named.verifying_key().as_bytes())).into();
        }
        if let Some(key) = key {
            let canonical = serde_json_canonicalizer::to_vec(&index).unwrap();
            index["signature"] =
                format!("ed25519:{}", b64.encode(key.sign(&canonical).to_bytes())).into();
        }
        index.to_string()
    }

    fn public_key(key: &ed25519_dalek::SigningKey) -> String {
        use base64::Engine;
        format!(
            "ed25519:{}",
            base64::engine::general_purpose::STANDARD.encode(key.verifying_key().as_bytes())
        )
    }

    #[test]
    fn only_a_source_that_just_tipped_into_failing_is_reported() {
        let row = |id: &str, ok: bool| SourceCheckResult {
            id: id.into(),
            ok,
            latency_ms: None,
            error: None,
            reason: None,
        };
        let map = |pairs: &[(&str, Health)]| -> HashMap<String, Health> {
            pairs.iter().map(|(id, h)| (id.to_string(), *h)).collect()
        };
        let before = map(&[
            ("tipped", Health::Slow),
            ("down", Health::Failing),
            ("missed", Health::Ok),
        ]);
        let after = map(&[
            ("tipped", Health::Failing),
            ("down", Health::Failing),
            ("missed", Health::Slow),
            ("new", Health::Failing),
            ("back", Health::Ok),
        ]);
        let rows = [
            row("tipped", false),
            row("down", false),
            row("missed", false),
            row("new", false),
            row("back", true),
        ];
        // `down` was already failing; `missed` missed once but is not failing yet; `new` was never checked before.
        assert_eq!(newly_failing(&before, &after, &rows), ["tipped", "new"]);
    }

    async fn the_repo(engine: &SourceEngine, db: &Db) -> Repo {
        engine.repos_list(db).await.unwrap().remove(0)
    }

    #[tokio::test]
    async fn a_changed_key_is_noted_shown_and_trusted_only_as_it_was_shown() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let url = "https://keys.example/index.min.json";
        let [old, new, other] =
            [7u8, 8, 9].map(|b| ed25519_dalek::SigningKey::from_bytes(&[b; 32]));
        engine
            .http()
            .set_fixture(url, repo_index(Some(&old), Some(&old)).into_bytes());
        engine.add_remote_repo(&db, url, false).await.unwrap();
        assert!(the_repo(&engine, &db).await.problem.is_none());

        // Signed with a new key that verifies its own index: refused, noted, and offered.
        engine
            .http()
            .set_fixture(url, repo_index(Some(&new), Some(&new)).into_bytes());
        assert_eq!(
            engine
                .refresh_repos(&db, Some(url), false)
                .await
                .unwrap_err()
                .code,
            "repo_signature"
        );
        let problem = the_repo(&engine, &db)
            .await
            .problem
            .expect("the refusal is noted");
        assert_eq!(problem.kind, types::RepoProblemKind::KeyChanged);
        assert_eq!(
            problem.fingerprint,
            repo::fingerprint_hex16(&public_key(&new))
        );
        assert!(problem.since > 0);
        let preview = engine.preview_remote_repo(&db, url).await.unwrap();
        assert!(preview.signed && preview.already_added);
        assert_eq!(
            preview.public_key.as_deref(),
            Some(public_key(&new).as_str())
        );
        let pinned = preview
            .pinned
            .expect("an added repository says what is pinned");
        assert!(pinned.signed);
        assert_eq!(
            pinned.fingerprint,
            repo::fingerprint_hex16(&public_key(&old))
        );

        // Trusting a key the index does not name, or trusting it unsigned, is refused.
        let moved = engine
            .trust_repo_key(&db, url, Some(&public_key(&other)), false)
            .await
            .unwrap_err();
        assert_eq!(moved.code, "repo_key_moved");
        assert_eq!(
            engine
                .trust_repo_key(&db, url, None, false)
                .await
                .unwrap_err()
                .code,
            "repo_key_moved"
        );

        // Trusting the key it showed pins it and clears the note; the next refresh is good.
        let repo = engine
            .trust_repo_key(&db, url, Some(&public_key(&new)), false)
            .await
            .unwrap();
        assert_eq!(repo.public_key.as_deref(), Some(public_key(&new).as_str()));
        assert!(repo.problem.is_none());
        engine.refresh_repos(&db, Some(url), false).await.unwrap();
    }

    #[tokio::test]
    async fn an_index_no_longer_signed_or_badly_signed_or_unreadable_says_which() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let url = "https://keys.example/index.min.json";
        let (old, stranger) = (
            ed25519_dalek::SigningKey::from_bytes(&[7u8; 32]),
            ed25519_dalek::SigningKey::from_bytes(&[5u8; 32]),
        );
        engine
            .http()
            .set_fixture(url, repo_index(Some(&old), Some(&old)).into_bytes());
        engine.add_remote_repo(&db, url, false).await.unwrap();

        // Names the pinned key but another one signed it: nothing to offer.
        engine
            .http()
            .set_fixture(url, repo_index(Some(&stranger), Some(&old)).into_bytes());
        let _ = engine.refresh_repos(&db, Some(url), false).await;
        let first = the_repo(&engine, &db).await.problem.unwrap();
        assert_eq!(first.kind, types::RepoProblemKind::BadSignature);
        assert!(first.fingerprint.is_none());

        // Not an index: failing, in plain words, and the run keeps its first time.
        engine
            .http()
            .set_fixture(url, b"<html>moved</html>".to_vec());
        let _ = engine.refresh_repos(&db, Some(url), false).await;
        let failing = the_repo(&engine, &db).await.problem.unwrap();
        assert_eq!(failing.kind, types::RepoProblemKind::Failing);
        assert!(failing.reason.is_some());
        assert_eq!(failing.since, first.since);

        // No longer signed: the user may trust it unsigned, which clears the note.
        engine
            .http()
            .set_fixture(url, repo_index(None, None).into_bytes());
        assert_eq!(
            engine
                .refresh_repos(&db, Some(url), false)
                .await
                .unwrap_err()
                .code,
            "repo_downgrade"
        );
        assert_eq!(
            the_repo(&engine, &db).await.problem.unwrap().kind,
            types::RepoProblemKind::UnsignedNow
        );
        let repo = engine.trust_repo_key(&db, url, None, false).await.unwrap();
        assert!(!repo.signed && repo.public_key.is_none() && repo.problem.is_none());

        // Removing and adding again forgets an old note.
        engine.http().set_fixture(url, b"not json".to_vec());
        let _ = engine.refresh_repos(&db, Some(url), false).await;
        persist::remove_repo(&db, url).await.unwrap();
        engine
            .http()
            .set_fixture(url, repo_index(None, None).into_bytes());
        engine.add_remote_repo(&db, url, true).await.unwrap();
        assert!(the_repo(&engine, &db).await.problem.is_none());
    }

    #[tokio::test]
    async fn remote_repo_install_fetches_manifest() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let repo_url = "https://repo.example/index.min.json";
        let manifest_json = fixture_manifest("remote.demo", "https://demo.example");
        let manifest_sha = persist::sha256_hex(manifest_json.as_bytes());
        let index = serde_json::json!({
            "schema": 1,
            "name": "Remote",
            "updated": "2026-12-04T00:00:00Z",
            "plugins": [{
                "id": "remote.demo",
                "name": "Remote Demo",
                "version": "1.0.0",
                "mode": "anime",
                "lang": "en",
                "type": "rss",
                "manifest": "plugins/remote.demo.json",
                "sha256": manifest_sha
            }]
        });
        engine
            .http()
            .set_fixture(repo_url, index.to_string().into_bytes());
        engine.http().set_fixture(
            "https://repo.example/plugins/remote.demo.json",
            manifest_json.as_bytes(),
        );

        let repo = engine.add_remote_repo(&db, repo_url, true).await.unwrap();
        assert_eq!(repo.url, repo_url);
        crate::sources::repo::install_plugin_from_remote(
            engine.http(),
            &db,
            repo_url,
            "remote.demo",
        )
        .await
        .unwrap();

        let source = engine.get_source(&db, "remote.demo").await.unwrap();
        assert_eq!(source.repo_url.as_deref(), Some(repo_url));
    }

    /// Serves an unsigned repository at `https://repo.example/index.min.json` listing these
    /// `(id, version, hosts)` plugins; each manifest is `fixture_manifest` at that version.
    fn publish(engine: &SourceEngine, plugins: &[(&str, &str, &[&str])]) {
        let typed: Vec<_> = plugins
            .iter()
            .map(|&(id, version, hosts)| (id, version, hosts, "rss"))
            .collect();
        publish_typed(engine, &typed);
    }

    /// `publish` with the way each plugin runs as its index lists it (`type`).
    fn publish_typed(engine: &SourceEngine, plugins: &[(&str, &str, &[&str], &str)]) {
        let mut rows = Vec::new();
        for &(id, version, hosts, type_) in plugins {
            let mut manifest: serde_json::Value =
                serde_json::from_str(&fixture_manifest(id, "https://demo.example")).unwrap();
            manifest["version"] = version.into();
            manifest["permissions"]["hosts"] = serde_json::json!(hosts);
            let json = manifest.to_string();
            rows.push(serde_json::json!({
                "id": id, "name": id, "version": version, "mode": "anime", "lang": "en",
                "type": type_, "hosts": hosts, "manifest": format!("plugins/{id}.json"),
                "sha256": persist::sha256_hex(json.as_bytes())
            }));
            engine.http().set_fixture(
                &format!("https://repo.example/plugins/{id}.json"),
                json.into_bytes(),
            );
        }
        let index = serde_json::json!({
            "schema": 1, "name": "Remote", "updated": "2026-12-23T00:00:00Z", "plugins": rows
        });
        engine.http().set_fixture(
            "https://repo.example/index.min.json",
            index.to_string().into_bytes(),
        );
    }

    async fn version(engine: &SourceEngine, db: &Db, id: &str) -> String {
        engine.get_source(db, id).await.unwrap().version.unwrap()
    }

    #[tokio::test]
    async fn a_repository_that_updates_by_itself_installs_new_versions_but_not_new_hosts() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let repo_url = "https://repo.example/index.min.json";
        let demo: &[&str] = &["demo.example"];
        let wider: &[&str] = &["demo.example", "extra.example"];
        publish(
            &engine,
            &[("remote.a", "1.0.0", demo), ("remote.b", "1.0.0", demo)],
        );
        let repo = engine.add_remote_repo(&db, repo_url, true).await.unwrap();
        assert_eq!(repo.auto_update, None);
        for id in ["remote.a", "remote.b"] {
            repo::install_plugin_from_remote(engine.http(), &db, repo_url, id)
                .await
                .unwrap();
        }

        // Off in Source settings, nothing changes.
        publish(
            &engine,
            &[("remote.a", "1.1.0", demo), ("remote.b", "1.1.0", wider)],
        );
        engine.refresh_repos(&db, None, false).await.unwrap();
        assert_eq!(version(&engine, &db, "remote.a").await, "1.0.0");

        // On: the same hosts update; a new host waits for the user.
        engine.refresh_repos(&db, None, true).await.unwrap();
        assert_eq!(version(&engine, &db, "remote.a").await, "1.1.0");
        assert_eq!(version(&engine, &db, "remote.b").await, "1.0.0");
        // It is a good manifest: the user's own Update in Available installs it.
        repo::install_plugin_from_remote(engine.http(), &db, repo_url, "remote.b")
            .await
            .unwrap();
        assert_eq!(version(&engine, &db, "remote.b").await, "1.1.0");

        // The repository's own switch wins over Source settings.
        let repo = engine
            .repos_set_auto_update(&db, repo_url, false)
            .await
            .unwrap();
        assert_eq!(repo.auto_update, Some(false));
        publish(
            &engine,
            &[("remote.a", "1.2.0", demo), ("remote.b", "1.1.0", wider)],
        );
        engine.refresh_repos(&db, None, true).await.unwrap();
        assert_eq!(version(&engine, &db, "remote.a").await, "1.1.0");
    }

    #[tokio::test]
    async fn the_daily_look_says_what_it_updated_by_itself_and_what_waits() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let repo_url = "https://repo.example/index.min.json";
        let demo: &[&str] = &["demo.example"];
        let wider: &[&str] = &["demo.example", "extra.example"];
        publish(
            &engine,
            &[("remote.a", "1.0.0", demo), ("remote.b", "1.0.0", demo)],
        );
        engine.add_remote_repo(&db, repo_url, true).await.unwrap();
        for id in ["remote.a", "remote.b"] {
            repo::install_plugin_from_remote(engine.http(), &db, repo_url, id)
                .await
                .unwrap();
        }
        publish(
            &engine,
            &[("remote.a", "1.1.0", demo), ("remote.b", "1.1.0", wider)],
        );

        // An index fetched today is not looked at again.
        assert_eq!(
            engine.refresh_stale_repos(&db, true).await,
            UpdateAllResult::default()
        );

        // A day old: the same hosts update and are named; a new host waits.
        let query = sqlx::query("UPDATE repos SET fetched_at = 0 WHERE url = ?1").bind(repo_url);
        db.execute(crate::db::Priority::User, query).await.unwrap();
        let done = engine.refresh_stale_repos(&db, true).await;
        assert_eq!(done.updated, 1);
        assert_eq!(done.waiting_for_approval, ["remote.b"]);
        let updated = &done.sources[0];
        assert_eq!(
            (
                updated.id.as_str(),
                updated.from.as_deref(),
                updated.to.as_str()
            ),
            ("remote.a", Some("1.0.0"), "1.1.0")
        );
        assert_eq!(version(&engine, &db, "remote.a").await, "1.1.0");
    }

    #[tokio::test]
    async fn update_all_applies_the_mode_s_updates_and_says_which_wait_or_failed() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let repo_url = "https://repo.example/index.min.json";
        let demo: &[&str] = &["demo.example"];
        let wider: &[&str] = &["demo.example", "extra.example"];
        let ids = ["remote.a", "remote.b", "remote.c"];
        publish(&engine, &ids.map(|id| (id, "1.0.0", demo)));
        engine.add_remote_repo(&db, repo_url, true).await.unwrap();
        for id in ids {
            repo::install_plugin_from_remote(engine.http(), &db, repo_url, id)
                .await
                .unwrap();
        }
        engine
            .set_enabled(&db, "remote.a", false, false)
            .await
            .unwrap();

        // The index now lists new versions (auto-update off): one as before, one that reaches a
        // new host, one whose manifest no longer matches the index.
        publish(
            &engine,
            &[
                ("remote.a", "1.1.0", demo),
                ("remote.b", "1.1.0", wider),
                ("remote.c", "1.1.0", demo),
            ],
        );
        engine.refresh_repos(&db, None, false).await.unwrap();
        engine
            .http()
            .set_fixture("https://repo.example/plugins/remote.c.json", b"{}".to_vec());

        let manga = engine.update_all(&db, Mode::Manga).await.unwrap();
        assert_eq!(manga, UpdateAllResult::default());

        let anime = engine.update_all(&db, Mode::Anime).await.unwrap();
        assert_eq!(anime.updated, 1);
        assert_eq!(anime.waiting_for_approval, vec!["remote.b".to_string()]);
        assert_eq!(anime.failed, vec!["remote.c".to_string()]);
        assert_eq!(version(&engine, &db, "remote.a").await, "1.1.0");
        assert!(!engine.get_source(&db, "remote.a").await.unwrap().enabled);
        assert_eq!(version(&engine, &db, "remote.b").await, "1.0.0");
        assert_eq!(version(&engine, &db, "remote.c").await, "1.0.0");

        // Nothing is pending twice.
        let again = engine.update_all(&db, Mode::Anime).await.unwrap();
        assert_eq!(again.updated, 0);
    }

    #[tokio::test]
    async fn check_updates_and_available_say_what_an_update_would_change() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let repo_url = "https://repo.example/index.min.json";
        let demo: &[&str] = &["demo.example"];
        let wider: &[&str] = &["demo.example", "extra.example"];
        let ids = ["remote.a", "remote.b", "remote.c"];
        publish(&engine, &ids.map(|id| (id, "1.0.0", demo)));
        let repo = engine.add_remote_repo(&db, repo_url, true).await.unwrap();
        assert!(repo.fetched_at.is_some());
        for id in ids {
            repo::install_plugin_from_remote(engine.http(), &db, repo_url, id)
                .await
                .unwrap();
        }
        assert!(engine.check_updates(&db).await.unwrap().is_empty());

        // The index lists new versions: one as before, one that reaches a new host, one that
        // runs another way. Nothing installs (auto-update off).
        publish_typed(
            &engine,
            &[
                ("remote.a", "1.1.0", demo, "rss"),
                ("remote.b", "1.1.0", wider, "rss"),
                ("remote.c", "2.0.0", demo, "torznab"),
            ],
        );
        engine.refresh_repos(&db, None, false).await.unwrap();

        let mut pending = engine.check_updates(&db).await.unwrap();
        pending.sort_by(|a, b| a.id.cmp(&b.id));
        let pending: Vec<_> = pending
            .iter()
            .map(|p| (p.mode, p.id.as_str(), p.from.as_str(), p.to.as_str()))
            .collect();
        assert_eq!(
            pending,
            vec![
                (Mode::Anime, "remote.a", "1.0.0", "1.1.0"),
                (Mode::Anime, "remote.b", "1.0.0", "1.1.0"),
                (Mode::Anime, "remote.c", "1.0.0", "2.0.0"),
            ]
        );
        assert_eq!(version(&engine, &db, "remote.a").await, "1.0.0");

        let available = engine.list_available(&db, Mode::Anime).await.unwrap();
        let row = |id: &str| available.iter().find(|p| p.id == id).unwrap();
        assert!(row("remote.a").new_hosts.is_empty());
        assert_eq!(row("remote.a").was_type, None);
        assert_eq!(row("remote.b").new_hosts, vec!["extra.example".to_string()]);
        assert_eq!(row("remote.c").was_type, Some(SourceType::Rss));

        // Once installed, an update is no longer pending; the one with a new host still is.
        engine.update_all(&db, Mode::Anime).await.unwrap();
        let pending = engine.check_updates(&db).await.unwrap();
        let ids: Vec<_> = pending.iter().map(|p| p.id.as_str()).collect();
        assert_eq!(ids, vec!["remote.b"]);
        let available = engine.list_available(&db, Mode::Anime).await.unwrap();
        let row = |id: &str| available.iter().find(|p| p.id == id).unwrap();
        assert_eq!(row("remote.c").was_type, None);
        assert_eq!(row("remote.b").new_hosts, vec!["extra.example".to_string()]);

        // An 18+ source is offered its update like any other, whatever the filter.
        let mut index: serde_json::Value = serde_json::from_str(
            &persist::get_repo_pin(&db, repo_url)
                .await
                .unwrap()
                .index_json
                .unwrap(),
        )
        .unwrap();
        index["plugins"][1]["nsfw"] = true.into();
        engine
            .http()
            .set_fixture(repo_url, index.to_string().into_bytes());
        engine.refresh_repos(&db, None, false).await.unwrap();
        assert_eq!(engine.check_updates(&db).await.unwrap().len(), 1);
        let offered = engine.list_available(&db, Mode::Anime).await.unwrap();
        assert!(offered.iter().any(|plugin| plugin.nsfw));
    }

    /// Writes `local.a` at `manifest` into `folder`'s plugins, and an unsigned index listing it at `listed`.
    fn write_folder(folder: &std::path::Path, manifest: &str, listed: &str) {
        let mut man: serde_json::Value =
            serde_json::from_str(&fixture_manifest("local.a", "https://local.example")).unwrap();
        man["version"] = manifest.into();
        std::fs::create_dir_all(folder.join("plugins")).unwrap();
        std::fs::write(folder.join("plugins/local.a.json"), man.to_string()).unwrap();
        let index = serde_json::json!({
            "schema": 1, "name": "Folder", "updated": "2026-12-25T00:00:00Z",
            "plugins": [{ "id": "local.a", "name": "A", "version": listed, "mode": "anime", "lang": "en",
                          "type": "rss", "manifest": "plugins/local.a.json", "sha256": "" }]
        });
        std::fs::write(folder.join("index.min.json"), index.to_string()).unwrap();
    }

    #[tokio::test]
    async fn a_local_folder_is_read_again_and_never_offers_an_older_version() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let folder = dir.path().join("folder");
        write_folder(&folder, "1.0.0", "1.0.0");
        let url = engine
            .add_local_repo(&db, folder.to_str().unwrap(), true)
            .await
            .unwrap()
            .url;

        // The manifest is edited before its index (what the folder watcher installs): the stored index is now
        // behind what is installed, which is no update.
        write_folder(&folder, "1.0.1", "1.0.0");
        repo::install_plugin_from_local(&db, &folder, "local.a")
            .await
            .unwrap();
        assert_eq!(version(&engine, &db, "local.a").await, "1.0.1");
        assert!(engine.check_updates(&db).await.unwrap().is_empty());
        let available = engine.list_available(&db, Mode::Anime).await.unwrap();
        assert!(!available[0].update);

        // A later version in the folder shows once the folder is read again (Check for updates), and
        // Update all takes it and leaves nothing pending.
        write_folder(&folder, "1.2.0", "1.2.0");
        assert!(engine.check_updates(&db).await.unwrap().is_empty());
        engine.refresh_repos(&db, Some(&url), false).await.unwrap();
        let pending = engine.check_updates(&db).await.unwrap();
        assert_eq!(
            (pending[0].from.as_str(), pending[0].to.as_str()),
            ("1.0.1", "1.2.0")
        );
        assert!(engine.list_available(&db, Mode::Anime).await.unwrap()[0].update);
        engine.update_all(&db, Mode::Anime).await.unwrap();
        assert_eq!(version(&engine, &db, "local.a").await, "1.2.0");
        assert!(engine.check_updates(&db).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn watch_local_reloads_manifest() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let man_path = dir.path().join("watched.json");
        let base = "https://watch.example";
        let v1 = fixture_manifest("test.watch", base);
        std::fs::write(&man_path, &v1).unwrap();
        engine
            .import_manifest(&db, man_path.to_str().unwrap(), None)
            .await
            .unwrap();
        engine
            .watch_local(&db, man_path.to_str().unwrap(), true)
            .await
            .unwrap();

        // Simulate a file change the watcher would apply.
        let mut v2: serde_json::Value = serde_json::from_str(&v1).unwrap();
        v2["name"] = serde_json::json!("Watched Reloaded");
        let text = v2.to_string();
        let manifest = parse_manifest(&text).unwrap();
        persist::replace_source_manifest(&db, &manifest, &text, None)
            .await
            .unwrap();
        let list = engine.sources_list(&db, None).await.unwrap();
        assert_eq!(list[0].name, "Watched Reloaded");
    }

    #[tokio::test]
    async fn json_adapter_fixture() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let base = "https://api.hikari.example";
        let man = serde_json::json!({
            "schema": 1,
            "id": "test.hikari",
            "name": "Hikari",
            "version": "1.0.0",
            "mode": "anime",
            "lang": "en",
            "type": "json",
            "endpoints": {
                "base": base,
                "search": format!("{base}/v2/search?q={{query}}&cat={{category}}&page={{page}}")
            },
            "categories": [{ "id": "episodes", "label": "Episodes", "default": true }],
            "fields": {
                "items": "$.results[*]",
                "title": "$.name",
                "infohash": { "path": "$.hash", "transform": ["lower"] },
                "magnet": "$.links.magnet",
                "size": { "path": "$.size_bytes", "transform": ["int"] },
                "seeders": { "path": "$.stats.seeders", "transform": ["int"] },
                "trusted": { "path": "$.uploader.trusted", "transform": ["bool"] }
            },
            "permissions": { "hosts": ["api.hikari.example"] },
            "limits": { "rps": 5.0, "timeoutMs": 2000, "cacheSec": 0 }
        });
        let path = dir.path().join("hikari.json");
        std::fs::write(&path, man.to_string()).unwrap();
        engine
            .import_manifest(&db, path.to_str().unwrap(), None)
            .await
            .unwrap();
        let body = include_str!("fixtures/hikari-sample.json");
        engine.http().set_fixture(
            "https://api.hikari.example/v2/search?q=frieren&cat=episodes&page=1",
            body.as_bytes(),
        );
        let hits = engine
            .search_collect(
                &db,
                Mode::Anime,
                "frieren",
                &SearchFilters::default(),
                false,
                SearchUse::Search,
            )
            .await
            .unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(
            hits[0].infohash.as_deref(),
            Some("abcdef0123456789abcdef0123456789abcdef01")
        );
        assert!(hits[0].trusted);
        assert_eq!(hits[0].seeders, Some(88));
    }

    #[tokio::test]
    async fn html_adapter_fixture() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let base = "https://tankobon.example";
        let man = serde_json::json!({
            "schema": 1,
            "id": "test.tankobon",
            "name": "Tankobon",
            "version": "1.0.0",
            "mode": "manga",
            "lang": "en",
            "type": "html",
            "endpoints": {
                "base": base,
                "search": format!("{base}/search?q={{query}}&cat={{category}}&p={{page}}")
            },
            "categories": [{ "id": "lit-en", "label": "EN", "default": true }],
            "fields": {
                "items": "table.results > tbody > tr",
                "title": { "selector": "td.name a:not(.comments)", "attr": "title", "transform": ["trim"] },
                "magnet": { "selector": "td.links a[href^='magnet:']", "attr": "href" },
                "infohash": { "selector": "td.links a[href^='magnet:']", "attr": "href", "transform": ["magnet_to_infohash"] },
                "size": { "selector": "td.size", "transform": ["size"] },
                "seeders": { "selector": "td.seeders", "transform": ["int"] },
                "trusted": { "selector": ":scope", "attr": "class", "regex": "\\b(trusted)\\b", "transform": ["bool"], "truthy": ["trusted"] }
            },
            "permissions": { "hosts": ["tankobon.example"] },
            "limits": { "rps": 5.0, "timeoutMs": 2000, "cacheSec": 0 }
        });
        let path = dir.path().join("tankobon.json");
        std::fs::write(&path, man.to_string()).unwrap();
        engine
            .import_manifest(&db, path.to_str().unwrap(), None)
            .await
            .unwrap();
        let body = include_str!("fixtures/tankobon-sample.html");
        engine.http().set_fixture(
            "https://tankobon.example/search?q=dandadan&cat=lit-en&p=1",
            body.as_bytes(),
        );
        let hits = engine
            .search_collect(
                &db,
                Mode::Manga,
                "dandadan",
                &SearchFilters::default(),
                false,
                SearchUse::Search,
            )
            .await
            .unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(
            hits[0].infohash.as_deref(),
            Some("fedcba9876543210fedcba9876543210fedcba98")
        );
        assert!(hits[0].trusted);
        assert_eq!(hits[0].seeders, Some(15));
    }

    #[tokio::test]
    async fn torznab_test_reads_caps() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let base = "http://192.168.1.20:9696/2";
        let man = serde_json::json!({
            "schema": 1,
            "id": "test.prowlarr",
            "name": "Prowlarr",
            "version": "1.0.0",
            "mode": "both",
            "lang": "multi",
            "type": "torznab",
            "endpoints": {
                "base": base,
                "search": format!("{base}/api?t=search&q={{query}}&cat={{categories}}&apikey={{apikey}}"),
                "rss": format!("{base}/api?t=search&cat={{categories}}&apikey={{apikey}}"),
                "caps": format!("{base}/api?t=caps&apikey={{apikey}}")
            },
            "categories": [{ "id": "5070", "label": "TV/Anime", "mode": "anime", "default": true }],
            "settings": [{ "key": "apikey", "label": "API key", "type": "secret", "default": "secret" }],
            "permissions": { "hosts": ["192.168.1.20:9696"] },
            "capabilities": ["search", "rss"],
            "limits": { "rps": 5.0, "timeoutMs": 2000, "cacheSec": 0 }
        });
        let path = dir.path().join("prowlarr.json");
        std::fs::write(&path, man.to_string()).unwrap();
        engine
            .import_manifest(&db, path.to_str().unwrap(), None)
            .await
            .unwrap();
        engine.http().set_fixture(
            "http://192.168.1.20:9696/2/api?t=caps&apikey=secret",
            include_str!("fixtures/torznab-caps.xml").as_bytes(),
        );
        engine.http().set_fixture(
            "http://192.168.1.20:9696/2/api?t=search&cat=5070&apikey=secret",
            NYAA_RSS.as_bytes(),
        );
        let result = engine.test_source(&db, "test.prowlarr").await.unwrap();
        assert!(result.ok);
        assert!(result.capabilities.iter().any(|c| c == "search"));
        assert!(result.capabilities.iter().any(|c| c == "tv-search"));
        assert!(
            result
                .note
                .as_deref()
                .is_some_and(|n| n.contains("5070") && n.contains("7030"))
        );
        assert!(result.item_count >= 1);
    }

    #[tokio::test]
    async fn answers_of_the_same_moment_go_out_as_one_update() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let asked = 8;
        for n in 0..asked {
            let (id, base) = (format!("test.s{n}"), format!("https://s{n}.example"));
            let path = dir.path().join(format!("{id}.json"));
            std::fs::write(&path, fixture_manifest(&id, &base)).unwrap();
            engine
                .import_manifest(&db, path.to_str().unwrap(), None)
                .await
                .unwrap();
            let url = format!("{base}/?page=rss&q=frieren");
            engine.http().set_fixture(&url, NYAA_RSS.as_bytes());
        }

        let handle = format!("stream-{}", Uuid::new_v4());
        let (alive_tx, _) = live_watch::channel(true);
        engine.searches.lock().insert(handle.clone(), alive_tx);
        let (tx, mut rx) = mpsc::unbounded_channel();
        let began = Instant::now();
        engine.spawn_search_workers(
            db.clone(),
            Mode::Anime,
            "frieren".into(),
            SearchFilters::default(),
            handle.clone(),
            tx,
            false,
            SearchUse::Search,
            Asks::All,
            None,
        );
        let mut updates = 0u128;
        let mut last = None;
        while let Some(update) = rx.recv().await {
            updates += 1;
            let is_over = update.status == "done" || update.status == "error";
            last = Some(update);
            if is_over {
                break;
            }
        }
        engine.searches.lock().remove(&handle);
        // Who is asked, what is found at the end, and between them no more than one update for each gap that passed.
        let gaps = began.elapsed().as_millis() / SEARCH_UPDATE_GAP.as_millis();
        assert!(updates <= 2 + gaps, "{updates} updates in {gaps} gaps");
        // The last one is whole: every source answered, and each gave the release.
        let last = last.unwrap();
        assert_eq!(last.status, "done");
        assert!(last.sources.iter().all(|a| a.state == "answered"));
        assert_eq!(last.items.first().map(|hit| hit.source_count), Some(asked));
    }

    #[tokio::test]
    async fn search_streams_partial_then_done() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        for (id, host) in [("test.fast", "fast.example"), ("test.slow", "slow.example")] {
            let base = format!("https://{host}");
            let path = dir.path().join(format!("{id}.json"));
            std::fs::write(&path, fixture_manifest(id, &base)).unwrap();
            engine
                .import_manifest(&db, path.to_str().unwrap(), None)
                .await
                .unwrap();
            let url = format!("{base}/?page=rss&q=frieren");
            engine.http().set_fixture(&url, NYAA_RSS.as_bytes());
        }

        let handle = format!("stream-{}", Uuid::new_v4());
        let (alive_tx, _) = live_watch::channel(true);
        engine.searches.lock().insert(handle.clone(), alive_tx);
        let (tx, mut rx) = mpsc::unbounded_channel();
        engine.spawn_search_workers(
            db.clone(),
            Mode::Anime,
            "frieren".into(),
            SearchFilters::default(),
            handle.clone(),
            tx,
            false,
            SearchUse::Search,
            Asks::All,
            None,
        );

        let mut saw_partial = false;
        let mut first_sources: Option<Vec<SourceAnswer>> = None;
        let mut last_sources = Vec::new();
        let mut last_status = "";
        let mut last_count = 0u32;
        while let Some(update) = rx.recv().await {
            if update.status == "partial" {
                saw_partial = true;
            }
            first_sources.get_or_insert_with(|| update.sources.clone());
            last_sources = update.sources;
            last_status = update.status;
            last_count = update.items.first().map(|h| h.source_count).unwrap_or(0);
            if update.status == "done" || update.status == "error" {
                break;
            }
        }
        engine.searches.lock().remove(&handle);
        assert_eq!(last_status, "done");
        assert!(saw_partial, "expected at least one partial before done");
        assert_eq!(last_count, 2);

        // The first update names every asked source before any of them answers.
        let first = first_sources.unwrap_or_default();
        assert_eq!(first.len(), 2);
        assert!(first.iter().all(|a| a.state == "asking" && a.ms.is_none()));
        // The last one has every answer, with its time.
        assert_eq!(last_sources.len(), 2);
        assert!(
            last_sources
                .iter()
                .all(|a| a.state == "answered" && a.ms.is_some())
        );
    }

    const EMPTY_RSS: &str = r#"<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>none</title></channel></rss>"#;

    /// Sources `test.a`, `test.b`, `test.c` in that order; only `test.a` has nothing for "frieren".
    async fn line_of_three(engine: &SourceEngine, db: &Db, dir: &tempfile::TempDir) {
        for (id, host, body) in [
            ("test.a", "a.example", EMPTY_RSS),
            ("test.b", "b.example", NYAA_RSS),
            ("test.c", "c.example", NYAA_RSS),
        ] {
            let base = format!("https://{host}");
            let path = dir.path().join(format!("{id}.json"));
            std::fs::write(&path, fixture_manifest(id, &base)).unwrap();
            engine
                .import_manifest(db, path.to_str().unwrap(), None)
                .await
                .unwrap();
            engine
                .http()
                .set_fixture(&format!("{base}/?page=rss&q=frieren"), body.as_bytes());
        }
        engine
            .reorder(
                db,
                Mode::Anime,
                vec!["test.a".into(), "test.b".into(), "test.c".into()],
            )
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn moving_titles_takes_only_rules_that_name_the_source_and_checks_the_target() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        line_of_three(&engine, &db, &dir).await;
        db.write(crate::db::Priority::User, |conn| {
            Box::pin(async move {
                for (id, title, terms, sources) in [
                    (1, "Frieren", r#"["frieren"]"#, r#"["test.a"]"#),
                    (2, "Dandadan", r#"["dandadan"]"#, r#"["test.a","test.b"]"#),
                    (3, "Kusuriya", r#"["kusuriya"]"#, "[]"),
                ] {
                    sqlx::query(
                        "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) \
                         VALUES (?1, 'anime', ?2, 0, 0)",
                    )
                    .bind(id)
                    .bind(title)
                    .execute(&mut *conn)
                    .await?;
                    sqlx::query(
                        "INSERT INTO follow_rules (series_id, search_terms, source_ids, created_at, updated_at) \
                         VALUES (?1, ?2, ?3, 0, 0)",
                    )
                    .bind(id)
                    .bind(terms)
                    .bind(sources)
                    .execute(&mut *conn)
                    .await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let counts = |list: Vec<Source>| {
            list.into_iter()
                .map(|s| (s.id, s.title_count))
                .collect::<Vec<_>>()
        };
        assert_eq!(
            counts(engine.sources_list(&db, Some(Mode::Anime)).await.unwrap()),
            [
                ("test.a".to_string(), 2),
                ("test.b".to_string(), 1),
                ("test.c".to_string(), 0)
            ]
        );

        // `test.c` answers Frieren only; a rule that asks every source is not listed.
        let matched = engine
            .match_titles(&db, Mode::Anime, "test.a", "test.c", 5)
            .await
            .unwrap();
        let rows: Vec<_> = matched
            .iter()
            .map(|m| (m.series_id, m.title.as_str(), m.found))
            .collect();
        assert_eq!(rows, [(2, "Dandadan", false), (1, "Frieren", true)]);
        assert!(
            engine
                .match_titles(&db, Mode::Manga, "test.a", "test.c", 5)
                .await
                .unwrap()
                .is_empty()
        );
        assert!(
            engine
                .match_titles(&db, Mode::Anime, "test.a", "test.a", 5)
                .await
                .is_err()
        );

        // Onto a source one of them already asks: it is named once.
        let moved = engine
            .move_titles(&db, Mode::Anime, "test.a", "test.b", &[1, 2])
            .await
            .unwrap();
        assert_eq!(moved.moved, 2);
        assert!(moved.skipped.is_empty());
        let rules: Vec<String> =
            sqlx::query_scalar("SELECT source_ids FROM follow_rules ORDER BY series_id")
                .fetch_all(&db.reader)
                .await
                .unwrap();
        assert_eq!(rules, [r#"["test.b"]"#, r#"["test.b"]"#, "[]"]);
        let again = engine
            .move_titles(&db, Mode::Anime, "test.a", "test.b", &[1, 3, 9])
            .await
            .unwrap();
        assert_eq!(
            again,
            MoveTitlesResult {
                moved: 0,
                skipped: vec![1, 3, 9]
            }
        );
    }

    /// Runs one search in order and returns its first and last updates.
    async fn search_in_order(engine: &SourceEngine, db: &Db) -> (SearchUpdate, SearchUpdate) {
        search_with(
            engine,
            db,
            Asks::InOrder {
                timeout: Duration::from_secs(2),
            },
        )
        .await
    }

    async fn search_with(
        engine: &SourceEngine,
        db: &Db,
        asks: Asks,
    ) -> (SearchUpdate, SearchUpdate) {
        search_filtered(engine, db, asks, SearchFilters::default()).await
    }

    async fn search_filtered(
        engine: &SourceEngine,
        db: &Db,
        asks: Asks,
        filters: SearchFilters,
    ) -> (SearchUpdate, SearchUpdate) {
        search_also(engine, db, asks, filters, None).await
    }

    async fn search_also(
        engine: &SourceEngine,
        db: &Db,
        asks: Asks,
        filters: SearchFilters,
        also: Option<Also>,
    ) -> (SearchUpdate, SearchUpdate) {
        let handle = format!("line-{}", Uuid::new_v4());
        let (alive_tx, _) = live_watch::channel(true);
        engine.searches.lock().insert(handle.clone(), alive_tx);
        let (tx, mut rx) = mpsc::unbounded_channel();
        engine.spawn_search_workers(
            db.clone(),
            Mode::Anime,
            "frieren".into(),
            filters,
            handle.clone(),
            tx,
            false,
            SearchUse::Search,
            asks,
            also,
        );
        let first = rx.recv().await.unwrap();
        let mut last = None;
        while let Some(update) = rx.recv().await {
            let done = update.status == "done";
            last = Some(update);
            if done {
                break;
            }
        }
        engine.searches.lock().remove(&handle);
        (first, last.unwrap())
    }

    fn other_rss(title: &str) -> String {
        format!(
            r#"<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:nyaa="https://nyaa.si/xmlns/nyaa"><channel><title>x</title>
               <item><title>{title}</title><guid>https://x.example/view/9</guid><nyaa:infoHash>{:040}</nyaa:infoHash></item></channel></rss>"#,
            title.len()
        )
    }

    #[tokio::test]
    async fn the_other_questions_go_to_who_answered_and_their_answers_are_added() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        line_of_three(&engine, &db, &dir).await;
        // `test.a` has only the other name, and `test.c` does not answer what was typed.
        for (host, body) in [("a", "Kage no Post - 05"), ("b", "Kage no Post - 06 END")] {
            let url = format!("https://{host}.example/?page=rss&q=sousou");
            engine.http().set_fixture(&url, other_rss(body));
        }
        engine
            .http()
            .set_fixture_broken("https://c.example/?page=rss&q=frieren");
        let filters = SearchFilters::default;
        let (_, plain) = search_filtered(&engine, &db, Asks::All, filters()).await;
        for asks in [
            Asks::All,
            Asks::InOrder {
                timeout: Duration::from_secs(2),
            },
        ] {
            // Known before the sources answer, and long after.
            for late in [false, true] {
                let (tx, rx) = oneshot::channel();
                tokio::spawn(async move {
                    if late {
                        tokio::time::sleep(Duration::from_millis(300)).await;
                    }
                    let _ = tx.send(vec!["sousou".to_string()]);
                });
                let (first, last) = search_also(&engine, &db, asks, filters(), Some(rx)).await;
                assert!(first.also.is_empty());
                assert_eq!(last.also, ["sousou"]);
                let has = |title: &str| last.items.iter().any(|hit| hit.title == title);
                assert!(has("Kage no Post - 05") && has("Kage no Post - 06 END"));
                assert_eq!(last.items.len(), plain.items.len() + 2);
                assert_eq!(last.sources.len(), 3, "a question is not a source");
                let states: Vec<&str> = last.sources.iter().map(|one| one.state).collect();
                let third = if asks == Asks::All {
                    "failed"
                } else {
                    "skipped"
                };
                assert_eq!(states, ["answered", "answered", third]);
            }
        }
    }

    #[tokio::test]
    async fn a_source_that_fails_the_other_questions_still_answers() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        line_of_three(&engine, &db, &dir).await;
        let more: Vec<String> = ["one", "two", "three"].map(String::from).into();
        for (host, q) in [("a", "one"), ("a", "two"), ("a", "three")] {
            let url = format!("https://{host}.example/?page=rss&q={q}");
            engine.http().set_fixture_broken(&url);
        }
        let (tx, rx) = oneshot::channel();
        tx.send(more).unwrap();
        let (_, last) =
            search_also(&engine, &db, Asks::All, SearchFilters::default(), Some(rx)).await;
        assert_eq!(last.sources[0].state, "answered");
        let checks: Vec<bool> =
            sqlx::query_scalar("SELECT ok FROM source_health WHERE source_id = 'test.a'")
                .fetch_all(&db.reader)
                .await
                .unwrap();
        assert_eq!(checks, [true]);
    }

    #[tokio::test]
    async fn a_search_ends_also_when_nobody_knows_what_else_to_ask() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        line_of_three(&engine, &db, &dir).await;
        let (tx, rx) = oneshot::channel::<Vec<String>>();
        drop(tx);
        let (_, last) =
            search_also(&engine, &db, Asks::All, SearchFilters::default(), Some(rx)).await;
        assert_eq!(last.status, "done");
        assert!(last.also.is_empty() && !last.items.is_empty());
    }

    #[tokio::test]
    async fn a_search_for_some_sources_asks_no_other() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        for (id, host) in [
            ("test.a", "a.example"),
            ("test.b", "b.example"),
            ("test.c", "c.example"),
        ] {
            let base = format!("https://{host}");
            let path = dir.path().join(format!("{id}.json"));
            std::fs::write(&path, fixture_manifest(id, &base)).unwrap();
            engine
                .import_manifest(&db, path.to_str().unwrap(), None)
                .await
                .unwrap();
            let url = format!("{base}/?page=rss&q=frieren");
            engine.http().set_fixture(&url, NYAA_RSS.as_bytes());
        }
        let only = |ids: &[&str]| SearchFilters {
            only_sources: Some(ids.iter().map(|id| (*id).to_string()).collect()),
            ..SearchFilters::default()
        };

        // Who is asked is in the first update, before any answer: the others are not in it at all.
        let (first, last) = search_filtered(&engine, &db, Asks::All, only(&["test.b"])).await;
        assert_eq!(states(&first), [("test.b", "asking")]);
        assert_eq!(states(&last), [("test.b", "answered")]);
        assert_eq!(last.items[0].source_id, "test.b");
        assert_eq!(last.items[0].source_count, 1);

        // One that is gone is passed over; an empty list is every source.
        let (first, _) =
            search_filtered(&engine, &db, Asks::All, only(&["test.gone", "test.c"])).await;
        assert_eq!(states(&first), [("test.c", "asking")]);
        let (first, _) = search_filtered(&engine, &db, Asks::All, only(&[])).await;
        assert_eq!(first.sources.len(), 3);

        // In order, the line is made of the picked ones.
        let line = Asks::InOrder {
            timeout: Duration::from_secs(2),
        };
        let (first, last) = search_filtered(&engine, &db, line, only(&["test.b", "test.c"])).await;
        assert_eq!(
            states(&first),
            [("test.b", "asking"), ("test.c", "waiting")]
        );
        assert_eq!(
            states(&last),
            [("test.b", "answered"), ("test.c", "skipped")]
        );
    }

    fn states(update: &SearchUpdate) -> Vec<(&str, &str)> {
        update
            .sources
            .iter()
            .map(|a| (a.id.as_str(), a.state))
            .collect()
    }

    /// Each source's (compared, added) once `want` searches were counted (the count lands just after the search is done).
    async fn compared(engine: &SourceEngine, db: &Db, want: u32) -> Vec<(String, u32, u32)> {
        for _ in 0..100 {
            let list = engine.sources_list(db, Some(Mode::Anime)).await.unwrap();
            if list.iter().all(|s| s.searches_compared >= want) {
                return list
                    .into_iter()
                    .map(|s| (s.id, s.searches_compared, s.searches_added))
                    .collect();
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        panic!("the search was not counted");
    }

    #[tokio::test]
    async fn a_search_counts_which_sources_had_a_release_no_other_had() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        line_of_three(&engine, &db, &dir).await;
        let row = |id: &str, n: u32, added: u32| (id.to_string(), n, added);

        // B and C list the same release and A finds nothing: none of them added anything.
        search_with(&engine, &db, Asks::All).await;
        assert_eq!(
            compared(&engine, &db, 1).await,
            [
                row("test.a", 1, 0),
                row("test.b", 1, 0),
                row("test.c", 1, 0)
            ]
        );

        // C now lists another release: B and C each had one the others did not.
        let other = NYAA_RSS.replace("ABCDEF0123456789", "1234567890FEDCBA");
        engine
            .http()
            .set_fixture("https://c.example/?page=rss&q=frieren", other.as_bytes());
        search_with(&engine, &db, Asks::All).await;
        assert_eq!(
            compared(&engine, &db, 2).await,
            [
                row("test.a", 2, 0),
                row("test.b", 2, 1),
                row("test.c", 2, 1)
            ]
        );
    }

    #[tokio::test]
    async fn in_order_stops_at_the_first_source_that_has_the_title() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        line_of_three(&engine, &db, &dir).await;

        let (first, last) = search_in_order(&engine, &db).await;
        assert_eq!(
            states(&first),
            [
                ("test.a", "asking"),
                ("test.b", "waiting"),
                ("test.c", "waiting")
            ]
        );
        assert_eq!(last.status, "done");
        assert_eq!(
            states(&last),
            [
                ("test.a", "answered"),
                ("test.b", "answered"),
                ("test.c", "skipped")
            ]
        );
        assert!(!last.items.is_empty());
        assert!(
            last.items
                .iter()
                .all(|hit| hit.source_id == "test.b" && hit.also_on.is_empty())
        );
    }

    #[tokio::test]
    async fn in_order_still_asks_a_source_set_to_always_ask() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        line_of_three(&engine, &db, &dir).await;
        let mut prefs = engine.get_prefs(&db, "test.c").await.unwrap();
        prefs.pin = true;
        engine.set_prefs(&db, "test.c", prefs).await.unwrap();

        let (first, last) = search_in_order(&engine, &db).await;
        // Always ask does not wait for its turn.
        assert_eq!(
            states(&first),
            [
                ("test.a", "asking"),
                ("test.b", "waiting"),
                ("test.c", "asking")
            ]
        );
        assert_eq!(
            states(&last),
            [
                ("test.a", "answered"),
                ("test.b", "answered"),
                ("test.c", "answered")
            ]
        );
        assert!(last.items.iter().any(|hit| hit.source_count == 2));
    }

    #[tokio::test]
    async fn reinstalling_a_source_keeps_the_user_settings() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let path = dir.path().join("m.json");
        let file = path.to_str().unwrap();
        std::fs::write(&path, fixture_manifest("test.r", "https://x.example")).unwrap();
        let source = engine.import_manifest(&db, file, None).await.unwrap();
        // Stored as a reference, like a sealed key. Nothing touches the keychain here.
        let kept = serde_json::json!({ "minSeeders": 5, "key": { "secretRef": "enten:test" } });
        engine
            .update_settings(&db, &source.id, kept.clone())
            .await
            .unwrap();

        let again = engine.import_manifest(&db, file, None).await.unwrap();
        assert_eq!(again.settings, kept);

        // Another host must not receive the stored key.
        std::fs::write(&path, fixture_manifest("test.r", "https://evil.example")).unwrap();
        let moved = engine.import_manifest(&db, file, None).await.unwrap();
        assert_eq!(moved.settings, serde_json::json!({ "minSeeders": 5 }));
    }

    /// An empty column is no repo, not a repo called "": the database refuses that one, and an edited
    /// file in a watched folder was never picked up.
    #[tokio::test]
    async fn a_source_without_a_repo_can_be_saved_again() {
        let (db, _dir) = temp_db().await;
        let text = fixture_manifest("test.own", "https://x.example");
        let mut manifest = parse_manifest(&text).unwrap();
        persist::replace_source_manifest(&db, &manifest, &text, None)
            .await
            .unwrap();
        let source = persist::get_source(&db, "test.own").await.unwrap();
        assert_eq!(source.repo_url, None);

        // What the folder watcher does when the file changes.
        manifest.name = "Edited".into();
        persist::replace_source_manifest(&db, &manifest, &text, source.repo_url.as_deref())
            .await
            .unwrap();
        let source = persist::get_source(&db, "test.own").await.unwrap();
        assert_eq!(source.name, "Edited");

        persist::upsert_repo(
            &db,
            "https://r.example/index.json",
            "Unsigned",
            None,
            false,
            "{}",
        )
        .await
        .unwrap();
        let repos = persist::list_repos(&db).await.unwrap();
        assert_eq!(repos[0].public_key, None);
    }

    #[tokio::test]
    async fn replacing_the_list_keeps_what_the_file_cannot_recreate() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let path = dir.path().join("m.json");
        let mut html: serde_json::Value =
            serde_json::from_str(&fixture_manifest("test.repo", "https://x.example")).unwrap();
        html["type"] = "torznab".into();
        std::fs::write(&path, html.to_string()).unwrap();
        let repo = engine
            .import_manifest(&db, path.to_str().unwrap(), None)
            .await
            .unwrap();
        let feed = engine
            .add_feed(&db, "https://x.example/rss", "rss", None, Mode::Anime, None)
            .await
            .unwrap();
        let mut data = engine.export_sources(&db).await.unwrap();
        // A source this machine has never seen, and that has no feed URL to rebuild it from.
        let mut unknown = data.sources[0].clone();
        (unknown.id, unknown.type_) = ("test.unknown".into(), "json".into());
        data.sources.push(unknown);

        let err = engine
            .import_sources_apply(&db, data.clone(), vec!["test.unknown".into()], true)
            .await
            .unwrap_err();
        assert_eq!(err.code, "import_empty");
        assert_eq!(engine.sources_list(&db, None).await.unwrap().len(), 2);

        let result = engine
            .import_sources_apply(
                &db,
                data,
                vec!["test.unknown".into(), repo.id.clone()],
                true,
            )
            .await
            .unwrap();
        assert_eq!((result.added, result.updated, result.skipped), (0, 1, 1));
        let left = engine.sources_list(&db, None).await.unwrap();
        assert_eq!(left.len(), 1);
        assert_eq!(left[0].id, repo.id);
        assert_ne!(left[0].id, feed.id);
    }

    /// Imports one fixture source whose manifest allows 5 requests per second and answers `frieren`.
    async fn one_source(engine: &SourceEngine, db: &Db, dir: &tempfile::TempDir) {
        let base = "https://a.example";
        let path = dir.path().join("test.a.json");
        std::fs::write(&path, fixture_manifest("test.a", base)).unwrap();
        engine
            .import_manifest(db, path.to_str().unwrap(), None)
            .await
            .unwrap();
        engine
            .http()
            .set_fixture(&format!("{base}/?page=rss&q=frieren"), NYAA_RSS.as_bytes());
    }

    #[tokio::test]
    async fn the_sources_rate_slows_a_source_without_its_own_and_never_speeds_one_up() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        one_source(&engine, &db, &dir).await;
        let rps = async |engine: &SourceEngine| {
            let (manifest, _) = engine.load_for_request(&db, "test.a").await.unwrap();
            manifest.limits.rps
        };
        assert_eq!(rps(&engine).await, 2.0);

        engine.apply_defaults(&SourcesSettings {
            rate: 9,
            ..SourcesSettings::default()
        });
        assert_eq!(rps(&engine).await, 5.0);

        let prefs = SourcePrefs {
            rate_rps: Some(7),
            ..SourcePrefs::default()
        };
        engine.set_prefs(&db, "test.a", prefs).await.unwrap();
        assert_eq!(rps(&engine).await, 7.0);
    }

    #[tokio::test]
    async fn a_source_left_at_any_language_follows_the_sources_language() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        one_source(&engine, &db, &dir).await;
        let ranks = async |engine: &SourceEngine| {
            engine
                .search_collect(
                    &db,
                    Mode::Anime,
                    "frieren",
                    &SearchFilters::default(),
                    false,
                    SearchUse::Search,
                )
                .await
                .unwrap()
                .into_iter()
                .map(|hit| hit.rank)
                .collect::<Vec<_>>()
        };
        let first = ranks(&engine).await;
        assert!(!first.is_empty() && first.iter().all(|&rank| rank == 0));

        // The source's manifest says English, so its results sink for a Spanish profile.
        engine.apply_defaults(&SourcesSettings {
            lang: crate::settings::SourcesLang::Es,
            ..SourcesSettings::default()
        });
        let spanish = ranks(&engine).await;
        assert_eq!(spanish.len(), first.len());
        assert!(spanish.iter().any(|&rank| rank < 0));

        // A language set on the source's own sheet wins.
        let prefs = SourcePrefs {
            lang: "en".into(),
            ..SourcePrefs::default()
        };
        engine.set_prefs(&db, "test.a", prefs).await.unwrap();
        assert!(ranks(&engine).await.iter().all(|&rank| rank >= 0));
    }

    #[tokio::test]
    async fn search_skips_a_source_set_to_auto_download_only() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let url = "https://nyaa.si/?page=rss&q=frieren";
        let source = engine
            .add_feed(&db, url, "rss", None, Mode::Anime, None)
            .await
            .unwrap();
        engine.http().set_fixture(url, NYAA_RSS.as_bytes());
        let prefs = SourcePrefs {
            use_for: "auto".into(),
            rate_rps: Some(7),
            ..SourcePrefs::default()
        };
        engine.set_prefs(&db, &source.id, prefs).await.unwrap();
        let (manifest, _) = persist::load_for_request(&db, &source.id, 2).await.unwrap();
        assert_eq!(manifest.limits.rps, 7.0);

        for (purpose, count) in [(SearchUse::Search, 0), (SearchUse::Auto, 1)] {
            let hits = engine
                .search_collect(
                    &db,
                    Mode::Anime,
                    "frieren",
                    &SearchFilters::default(),
                    false,
                    purpose,
                )
                .await
                .unwrap();
            assert_eq!(hits.len(), count);
        }
    }

    #[tokio::test]
    async fn one_invalid_manifest_does_not_hide_the_other_sources() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let mut ids = Vec::new();
        for path in ["a", "b"] {
            let url = format!("https://x.example/{path}");
            let source = engine
                .add_feed(&db, &url, "rss", None, Mode::Anime, None)
                .await
                .unwrap();
            ids.push(source.id);
        }
        let broken = ids[0].clone();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                sqlx::query("UPDATE sources SET manifest_json = '{}' WHERE id = ?1")
                    .bind(&broken)
                    .execute(&mut *conn)
                    .await
                    .map(drop)
            })
        })
        .await
        .unwrap();
        let list = engine.sources_list(&db, None).await.unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, ids[1]);
    }

    #[tokio::test]
    async fn checks_come_back_in_the_order_asked() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let mut ids = vec!["missing".to_string()];
        for n in 0..8 {
            let url = format!("https://x.example/{n}");
            engine.http().set_fixture(&url, NYAA_RSS.as_bytes());
            let source = engine
                .add_feed(&db, &url, "rss", None, Mode::Anime, None)
                .await
                .unwrap();
            ids.push(source.id);
        }
        let rows = engine.check_sources(None, &db, &ids, 2).await.unwrap();
        let got: Vec<&String> = rows.iter().map(|row| &row.id).collect();
        assert_eq!(got, ids.iter().collect::<Vec<_>>());
        assert!(!rows[0].ok && rows[1..].iter().all(|row| row.ok));
    }

    /// Jackett and Prowlarr give out the bare endpoint: the key typed beside it has to reach the server.
    #[tokio::test]
    async fn a_key_typed_for_a_bare_torznab_address_is_sent() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let url = "http://127.0.0.1:9117/results/torznab";
        engine.http().set_fixture(
            "http://127.0.0.1:9117/results/torznab?t=search&q=frieren&apikey=first",
            NYAA_RSS.as_bytes(),
        );
        engine.http().set_fixture(
            "http://127.0.0.1:9117/results/torznab?t=search&q=frieren&apikey=second",
            NYAA_RSS.as_bytes(),
        );
        let key = Some("first".to_string());
        let source = engine
            .add_feed(&db, url, "torznab", key, Mode::Anime, None)
            .await
            .unwrap();
        assert!(source.keys[0].set);
        assert!(!source.settings.to_string().contains("first"));
        let found = engine
            .try_search(&db, &source.id, "frieren", 5)
            .await
            .unwrap();
        assert!(found.ok, "{:?}", found.error);

        let source = engine
            .set_key(&db, &source.id, "apikey", " second ")
            .await
            .unwrap();
        assert!(source.keys[0].set);
        let found = engine
            .try_search(&db, &source.id, "frieren", 5)
            .await
            .unwrap();
        assert!(found.ok, "{:?}", found.error);
        // Taken away: nothing is left to send.
        let source = engine.set_key(&db, &source.id, "apikey", "").await.unwrap();
        assert!(!source.keys[0].set);
    }

    #[tokio::test]
    async fn a_shared_source_asks_for_its_key_and_keeps_its_settings() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let url = "https://t.example/api?t=search&apikey={apikey}&q={query}";
        let source = engine
            .add_feed(&db, url, "torznab", None, Mode::Anime, None)
            .await
            .unwrap();
        assert!(source.keys[0].required && !source.keys[0].set);
        let mut prefs = engine.get_prefs(&db, &source.id).await.unwrap();
        prefs.min_seeders = 5;
        engine.set_prefs(&db, &source.id, prefs).await.unwrap();

        let source = engine
            .set_key(&db, &source.id, "apikey", "s3cret")
            .await
            .unwrap();
        assert!(source.keys[0].set);
        assert_eq!(source.settings["minSeeders"], 5);
        let (_, settings) = engine.load_for_request(&db, &source.id).await.unwrap();
        assert_eq!(settings["apikey"], "s3cret");
        let other = engine.set_key(&db, &source.id, "cookie", "x").await;
        assert_eq!(other.unwrap_err().code, "no_such_key");
    }

    /// Added as it was before Enten kept keys apart: the key still stands in the stored address.
    #[tokio::test]
    async fn an_old_torznab_feed_can_be_given_another_key() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let url = "https://t.example/api?t=search&q={query}&apikey=old";
        let parsed = url::Url::parse(url).unwrap();
        let mut json = feed_manifest(
            "user.torznab.old",
            "Old",
            Mode::Anime,
            "torznab",
            &parsed,
            url,
        );
        json["limits"] = serde_json::json!({ "rps": 5.0, "timeoutMs": 2000, "cacheSec": 0 });
        let text = json.to_string();
        let manifest = parse_manifest(&text).unwrap();
        let source = persist::insert_source(&db, &manifest, &text, None, serde_json::json!({}))
            .await
            .unwrap();
        assert!(source.keys[0].set);
        engine
            .set_key(&db, &source.id, "apikey", "new")
            .await
            .unwrap();
        let stored: String = sqlx::query_scalar("SELECT manifest_json FROM sources")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert!(
            !stored.contains("old&") && !stored.contains("apikey=old"),
            "{stored}"
        );
        engine.http().set_fixture(
            "https://t.example/api?t=search&q=frieren&apikey=new",
            NYAA_RSS.as_bytes(),
        );
        let found = engine
            .try_search(&db, &source.id, "frieren", 5)
            .await
            .unwrap();
        assert!(found.ok, "{:?}", found.error);
    }

    #[tokio::test]
    async fn a_torznab_server_that_refuses_the_key_is_not_an_answer() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let url = "https://t.example/api?t=search&q={query}&apikey=wrong";
        let refused = r#"<?xml version="1.0"?><error code="100" description="Invalid API Key" />"#;
        for asked in ["?t=caps&apikey=wrong", "?t=search&q=frieren&apikey=wrong"] {
            engine
                .http()
                .set_fixture(&format!("https://t.example/api{asked}"), refused.as_bytes());
        }
        let source = engine
            .add_feed(&db, url, "torznab", None, Mode::Anime, None)
            .await
            .unwrap();
        let row = engine.check_source(None, &db, &source.id, 5).await.unwrap();
        assert!(!row.ok);
        assert_eq!(row.reason.unwrap().kind, fail::FailKind::BadKey);
        let found = engine
            .try_search(&db, &source.id, "frieren", 5)
            .await
            .unwrap();
        assert_eq!(found.reason.unwrap().kind, fail::FailKind::BadKey);
    }

    #[tokio::test]
    async fn a_source_that_rests_until_it_answers_comes_back_by_itself() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let mut latest = Vec::new();
        for id in ["test.waits", "test.rests", "test.on"] {
            let base = format!("https://{id}.example");
            let path = dir.path().join(format!("{id}.json"));
            std::fs::write(&path, fixture_manifest(id, &base)).unwrap();
            engine
                .import_manifest(&db, path.to_str().unwrap(), None)
                .await
                .unwrap();
            latest.push(format!("{base}/?page=rss"));
            for _ in 0..2 {
                health::record_probe(&db, id, false, None, None, Some("HTTP 503"))
                    .await
                    .unwrap();
            }
        }
        let answer = |body: &str| {
            for url in &latest {
                engine.http().set_fixture(url, body.as_bytes());
            }
        };
        let source = engine
            .set_enabled(&db, "test.waits", false, true)
            .await
            .unwrap();
        assert!(source.waits_to_answer && !source.enabled);
        engine
            .set_enabled(&db, "test.rests", false, false)
            .await
            .unwrap();

        // The third miss in a row: only the one that is on has stopped answering.
        answer("<a></b>");
        let (stopped, back) = engine.scheduled_checks(None, &db, 5, true).await;
        assert_eq!(
            stopped.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
            ["test.on"]
        );
        assert!(back.is_empty());

        answer(NYAA_RSS);
        for _ in 0..2 {
            let (_, back) = engine.scheduled_checks(None, &db, 5, true).await;
            assert!(back.is_empty(), "two answers could be luck");
        }
        let (_, back) = engine.scheduled_checks(None, &db, 5, true).await;
        assert_eq!(
            back.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
            ["test.waits"]
        );
        let source = engine.get_source(&db, "test.waits").await.unwrap();
        assert!(source.enabled && !source.waits_to_answer);
        // The one the user simply rested was never asked.
        assert!(!engine.get_source(&db, "test.rests").await.unwrap().enabled);
        let asked = health::snapshots(&db, ["test.rests".to_string()])
            .await
            .unwrap();
        assert_eq!(asked[0].checks.len(), 2);
    }

    #[tokio::test]
    async fn a_source_that_was_not_asked_because_the_adapter_is_down_did_not_fail() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let path = dir.path().join("m.json");
        std::fs::write(&path, fixture_manifest("test.v", "https://v.example")).unwrap();
        engine
            .import_manifest(&db, path.to_str().unwrap(), None)
            .await
            .unwrap();
        let url = "https://v.example/?page=rss&q=frieren";
        engine.http().set_fixture(url, NYAA_RSS.as_bytes());
        engine.http().bind(Bind::Down).unwrap();

        let filters = SearchFilters::default();
        let search =
            |purpose| engine.search_collect(&db, Mode::Anime, "frieren", &filters, false, purpose);
        assert!(search(SearchUse::Search).await.unwrap().is_empty());
        assert!(search(SearchUse::Auto).await.unwrap().is_empty());
        let check = engine.check_source(None, &db, "test.v", 5).await;
        assert_eq!(check.unwrap_err().code, "vpn_down");
        // None of it counts against the source.
        let health = health::snapshots(&db, ["test.v".to_string()])
            .await
            .unwrap();
        assert_eq!(health[0].check_count, 0);

        engine.http().bind(Bind::Free).unwrap();
        assert!(!search(SearchUse::Search).await.unwrap().is_empty());
        let health = health::snapshots(&db, ["test.v".to_string()])
            .await
            .unwrap();
        assert_eq!((health[0].check_count, health[0].answered_pct), (1, 100));
    }

    #[tokio::test]
    async fn a_source_the_user_switched_meanwhile_is_left_alone() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let path = dir.path().join("m.json");
        std::fs::write(&path, fixture_manifest("test.w", "https://w.example")).unwrap();
        engine
            .import_manifest(&db, path.to_str().unwrap(), None)
            .await
            .unwrap();
        engine
            .set_enabled(&db, "test.w", false, true)
            .await
            .unwrap();
        // Rested for good: the wish to come back is gone.
        engine
            .set_enabled(&db, "test.w", false, false)
            .await
            .unwrap();
        assert!(!persist::wake(&db, "test.w").await.unwrap());
        assert!(!engine.get_source(&db, "test.w").await.unwrap().enabled);
        // Asking for both at once is asking for it to be on.
        let source = engine.set_enabled(&db, "test.w", true, true).await.unwrap();
        assert!(source.enabled && !source.waits_to_answer);
    }

    #[tokio::test]
    async fn a_tried_search_says_what_it_found_and_how() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        line_of_three(&engine, &db, &dir).await;
        let feed = engine
            .add_feed(
                &db,
                "https://feed.example/rss",
                "rss",
                None,
                Mode::Anime,
                None,
            )
            .await
            .unwrap();
        engine
            .http()
            .set_fixture("https://feed.example/rss", NYAA_RSS.as_bytes());
        engine
            .http()
            .set_fixture("https://b.example/?page=rss&q=frieren", NYAA_RSS.as_bytes());

        let searched = engine
            .try_search(&db, "test.b", "frieren", 5)
            .await
            .unwrap();
        assert!(!searched.newest_only);
        assert_eq!(searched.releases.len(), searched.total as usize);
        assert_eq!(searched.resolutions, ["1080p"]);

        // A feed that cannot be searched only counts what has the title, and lists it under the same ids.
        let listed = engine
            .try_search(&db, &feed.id, "Frieren sousou", 5)
            .await
            .unwrap();
        assert!(listed.newest_only);
        assert_eq!(listed.releases, searched.releases);
        let other = engine.try_search(&db, &feed.id, "bocchi", 5).await.unwrap();
        assert!(other.ok);
        assert_eq!((other.total, other.items.len()), (0, 0));
    }

    /// F33: the filter keeps an 18+ source out of everything but the Sources page, which says why.
    #[tokio::test]
    async fn an_18_plus_source_can_be_installed_and_is_ineligible_until_allowed() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        for (id, nsfw) in [("test.adult", true), ("test.plain", false)] {
            let base = format!("https://{id}.example");
            let mut json: serde_json::Value =
                serde_json::from_str(&fixture_manifest(id, &base)).unwrap();
            json["nsfw"] = nsfw.into();
            let path = dir.path().join(format!("{id}.json"));
            std::fs::write(&path, json.to_string()).unwrap();
            engine
                .import_manifest(&db, path.to_str().unwrap(), None)
                .await
                .unwrap();
            engine
                .http()
                .set_fixture(&format!("{base}/?page=rss"), NYAA_RSS.as_bytes());
        }
        let why = |list: Vec<Source>| {
            let mut rows: Vec<_> = list.into_iter().map(|s| (s.id, s.ineligible)).collect();
            rows.sort_by(|a, b| a.0.cmp(&b.0));
            rows
        };
        let list = |hide18, all| engine.sources_list_for(&db, Some(Mode::Anime), hide18, all);
        let plain = ("test.plain".to_string(), None);

        for (hide18, reason) in [
            (true, types::Ineligible::Hide18),
            (false, types::Ineligible::NotAllowed),
        ] {
            let adult = ("test.adult".to_string(), Some(reason));
            assert_eq!(
                why(list(hide18, true).await.unwrap()),
                [adult, plain.clone()]
            );
            assert_eq!(
                why(list(hide18, false).await.unwrap()),
                std::slice::from_ref(&plain)
            );
            assert_eq!(
                engine.checkable_ids(&db, hide18).await.unwrap(),
                ["test.plain"]
            );
            let refused = engine.require_eligible(&db, "test.adult", hide18).await;
            assert_eq!(refused.unwrap_err().code, "source_ineligible");
        }
        // The schedule leaves it alone, so no toast names it.
        engine.scheduled_checks(None, &db, 5, true).await;
        let asked = health::snapshots(&db, ["test.adult".to_string()])
            .await
            .unwrap();
        assert!(asked.iter().all(|row| row.checks.is_empty()));

        let mut prefs = engine.get_prefs(&db, "test.adult").await.unwrap();
        prefs.allow_nsfw = true;
        engine.set_prefs(&db, "test.adult", prefs).await.unwrap();
        assert_eq!(list(false, false).await.unwrap().len(), 2);
        engine
            .require_eligible(&db, "test.adult", false)
            .await
            .unwrap();
        // Its own switch never beats the filter.
        assert_eq!(why(list(true, false).await.unwrap()), [plain]);
    }

    #[test]
    fn a_torznab_address_becomes_a_template() {
        let cases = [
            (
                "http://h/torznab",
                true,
                "http://h/torznab?t=search&q={query}&apikey={apikey}",
                None,
            ),
            (
                "http://h/torznab",
                false,
                "http://h/torznab?t=search&q={query}",
                None,
            ),
            (
                "https://h/api?t=search&cat=5070&q=&APIKEY=a%2Bb",
                false,
                "https://h/api?t=search&cat=5070&q={query}&APIKEY={apikey}",
                Some("a+b"),
            ),
            (
                "https://h/api?t=tvsearch&apikey={apikey}&q={query}",
                true,
                "https://h/api?t=tvsearch&apikey={apikey}&q={query}",
                None,
            ),
        ];
        for (url, with_key, want, key) in cases {
            let (template, inline) = adapters::torznab_template(url, with_key);
            assert_eq!((template.as_str(), inline.as_deref()), (want, key));
            assert_eq!(adapters::torznab_template(&template, with_key).0, template);
        }
    }

    #[test]
    fn the_sharpest_resolution_comes_first() {
        let mut names = ["720p", "4K", "1080p", "480p"];
        names.sort_by_key(|name| std::cmp::Reverse(lines_of(name)));
        assert_eq!(names, ["4K", "1080p", "720p", "480p"]);
    }
}
