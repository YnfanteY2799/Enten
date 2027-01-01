use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use serde_json::Value;
use tauri::{AppHandle, Manager, State};
use tokio::sync::oneshot;

use crate::backup::auto::{Backup, Trouble, Troubles};
use crate::backup::{self, ExportResult, ImportResult};
use crate::db::Db;
use crate::engine::{
    Blocklist, BlocklistStats, DirectEngine, DirectList, DirectTransfer, DiskStatus, GuardStatus,
    IntakeItem, NetInterface, PowerStatus, ProxyTestResult, Purpose, QbDetect, QbImportResult,
    QbItem, ShareLink, StalledOffer, Torrent, TorrentDetails, TorrentEngine, TorrentMetadata,
    TransferOptions, qb_detect_backup, qb_resolve_backup, qb_scan_backup,
};
use crate::error::IpcError;
use crate::home::{self, Allowed, HomeBlock, HomeBlockPayload, HomeBuilder, TonightPick};
use crate::library::{
    self, Bad, Library, LibraryItem, ListExported, ListFormat, ListImported, ListLook, ListStatus,
    Matched, NamePreview, Parted, Progress, Range, ScanSummary, SeriesDetail, Step, UnitStep,
    UnsortedFile,
};
use crate::lock::LockService;
use crate::parse::{self, ParsedRelease};
use crate::platform::{self, PlatformInfo};
use crate::player::watch::{self, PlayerAction, WatchState, Watching};
use crate::player::{self, Capture, CaptureKind, Launched, PlayerFound, PlayerKind, Players};
use crate::reader::sitting::{Look, LookChange, ReaderSession, Reading, Target, set_look};
use crate::reader::{self, Block, Mark, ReaderFound, ReaderOpened, Spot};
use crate::safety::{self, ReleaseHints, SafetyEvent, SafetyReport};
use crate::saved_searches::{self, SavedSearch};
use crate::series::people::{self, FavoriteKind, Person, PersonDetail, PersonKind, SeriesCredit};
use crate::series::pictures::Pictures;
use crate::series::{GenreShelf, SeasonSeries, SeriesMatch, SeriesMatcher, covers};
use crate::settings::{
    BlocklistEntry, BlocklistSourceKind, LibraryNames, Mode, QueueOrder, SearchMode, Settings,
    SettingsStore,
};
use crate::sources::{
    Asks, AvailablePlugin, ExportedSources, ImportApplyResult, ImportRead, Repo, RepoPreview,
    SearchFilters, SearchHandle, Source, SourceCheckResult, SourceEngine, SourceHealthSnapshot,
    SourcePermissions, SourcePrefs, TestResult, TrySearchResult,
};
use crate::trackers::map::{self, MapStatus};
use crate::trackers::media::Season;
use crate::trackers::service::{self as trackers, TrackersStatus};
use crate::trackers::{Main, Provider, SeriesRef};

#[tauri::command]
pub async fn settings_get(store: State<'_, SettingsStore>) -> Result<Arc<Settings>, IpcError> {
    store.get().await
}

#[tauri::command]
pub async fn settings_set(
    app: AppHandle,
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    patch: Value,
) -> Result<Arc<Settings>, IpcError> {
    lock.require_unlocked()?;
    let touches_intake = patch.get("intake").is_some();
    let touches_downloads = patch.get("downloads").is_some();
    let touches_network = patch.get("network").is_some();
    // `bandwidth` holds Gaming mode and *Only download while idle*, which the power loop applies.
    let touches_power = patch.get("power").is_some() || patch.get("bandwidth").is_some();
    let touches_desktop = patch.get("desktop").is_some();
    let touches_player = patch.get("player").is_some();
    let touches_sources = patch.get("sources").is_some();
    let touches_folders = patch.get("folders").is_some();
    let touches_library = patch.get("library").is_some();
    let touches_filler = patch.get("filler").is_some();
    let touches_trackers = patch.get("trackers").is_some();
    // Waits for a running blocklist edit: the session must not load lists older than the saved ones.
    let lists_guard = if touches_downloads || touches_network {
        Some(engine.blocklists().lock_edits().await)
    } else {
        None
    };
    let settings = store.set(patch).await?;
    // F3: restart the drop folder / re-sync handlers when intake settings change.
    if touches_intake {
        engine.apply_intake_settings(&app, &db, &settings);
    }
    // Downloads and network feed the session (limits, bind, proxy, merged blocklist).
    // The patch is already saved, so a session that cannot open must not skip the steps below.
    let mut session = Ok(());
    if touches_downloads || touches_network {
        session = engine.apply_settings(Some(&app), &db, &settings).await;
        drop(lists_guard);
        // F93: a changed bind interface or kill switch takes effect now, not on the next 1 s poll.
        engine.guard_step(Some(&app), &db, &settings).await;
    }
    if touches_network {
        // F100: sources/AniList HTTP follows network.proxy.sources (SOCKS5 or HTTP).
        let sources = app.state::<crate::sources::SourceEngine>();
        let url = TorrentEngine::http_proxy_url(&settings).await;
        sources.apply_proxy(url.as_deref())?;
    }
    if touches_sources {
        app.state::<crate::sources::SourceEngine>()
            .apply_defaults(&settings.sources);
    }
    if touches_folders {
        app.state::<Library>().folders_changed();
    }
    if touches_library {
        app.state::<Library>().infos_due();
    }
    if touches_filler && library::follow_skip(&db, settings.skips_filler()).await? {
        library::emit_changed(&app, Mode::Anime, &[]);
    }
    if touches_trackers && db.main() != settings.trackers.main {
        db.set_main(settings.trackers.main);
        main_changed(&app);
    }
    if touches_power {
        engine.power_now(&app, &db, &settings).await;
    }
    if touches_desktop || touches_intake || touches_player {
        crate::desktop::apply_settings_side_effects(&app, &settings);
    }
    if let Some(desktop) = app.try_state::<crate::desktop::DesktopService>() {
        desktop.sync_prefs(&settings);
    }
    session.map(|()| settings)
}

/// The quarantine folder, for the file manager (F31): its first entry, or the folder while it is empty.
#[tauri::command]
pub fn quarantine_folder(engine: State<'_, TorrentEngine>) -> String {
    engine.quarantine_folder().to_string_lossy().into_owned()
}

#[tauri::command]
pub async fn net_interfaces() -> Vec<NetInterface> {
    TorrentEngine::net_interfaces()
}

#[tauri::command]
pub async fn net_guard_status(
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
) -> Result<GuardStatus, IpcError> {
    Ok(engine.guard_status(&store.get().await?.downloads).await)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetCheckStarted {
    pub handle: String,
}

/// Starts a passive connection check. Steps arrive on `enten:net-check`.
#[tauri::command]
pub async fn net_check_run(
    app: AppHandle,
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
) -> Result<NetCheckStarted, IpcError> {
    let settings = store.get().await?;
    let handle = uuid::Uuid::new_v4().to_string();
    let started = handle.clone();
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn(async move {
        engine.run_net_check(&app, &settings, &started).await;
    });
    Ok(NetCheckStarted { handle })
}

/// Edits the installed lists and reloads the merged file into the session.
async fn edit_blocklists(
    store: &SettingsStore,
    engine: &TorrentEngine,
    db: &Db,
    change: impl FnOnce(&mut Vec<BlocklistEntry>) -> Result<(), IpcError>,
) -> Result<Arc<Settings>, IpcError> {
    let (_guard, settings) = engine.blocklists().edit(store, change).await?;
    engine.reload_blocklists(db, &settings).await?;
    Ok(settings)
}

fn no_blocklist(id: &str) -> IpcError {
    IpcError::new("not_found", format!("blocklist `{id}` not found"))
}

fn installed_blocklist(
    engine: &TorrentEngine,
    settings: &Settings,
    id: &str,
) -> Result<Blocklist, IpcError> {
    engine
        .blocklists()
        .list(&settings.network.blocklists)
        .into_iter()
        .find(|list| list.id == id)
        .ok_or_else(|| no_blocklist(id))
}

#[tauri::command]
pub async fn blocklist_list(
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
) -> Result<Vec<Blocklist>, IpcError> {
    Ok(engine
        .blocklists()
        .list(&store.get().await?.network.blocklists))
}

#[tauri::command]
pub async fn blocklist_add(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    src: String,
    kind: BlocklistSourceKind,
) -> Result<Blocklist, IpcError> {
    lock.require_unlocked()?;
    let settings = store.get().await?;
    let proxy_url = TorrentEngine::http_proxy_url(&settings).await;
    let entry = engine
        .blocklists()
        .fetch_new(
            src,
            kind,
            proxy_url.as_deref(),
            TorrentEngine::source_bind(&settings),
        )
        .await?;
    let id = entry.id.clone();
    let settings = edit_blocklists(&store, &engine, &db, |lists| {
        lists.push(entry);
        Ok(())
    })
    .await?;
    installed_blocklist(&engine, &settings, &id)
}

#[tauri::command]
pub async fn blocklist_remove(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    id: String,
) -> Result<OkTrue, IpcError> {
    lock.require_unlocked()?;
    edit_blocklists(&store, &engine, &db, |lists| {
        let before = lists.len();
        lists.retain(|list| list.id != id);
        if lists.len() == before {
            return Err(no_blocklist(&id));
        }
        Ok(())
    })
    .await?;
    engine.blocklists().forget(&id);
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn blocklist_toggle(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    id: String,
    enabled: bool,
) -> Result<Blocklist, IpcError> {
    lock.require_unlocked()?;
    let settings = edit_blocklists(&store, &engine, &db, |lists| {
        let entry = lists
            .iter_mut()
            .find(|list| list.id == id)
            .ok_or_else(|| no_blocklist(&id))?;
        entry.enabled = enabled;
        Ok(())
    })
    .await?;
    installed_blocklist(&engine, &settings, &id)
}

/// Re-fetches one list (or all with no `id`). A failed fetch keeps the cached copy.
#[tauri::command]
pub async fn blocklist_refresh(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    id: Option<String>,
) -> Result<Vec<Blocklist>, IpcError> {
    lock.require_unlocked()?;
    let settings = store.get().await?;
    let proxy_url = TorrentEngine::http_proxy_url(&settings).await;
    let refreshed = engine
        .blocklists()
        .refresh(
            &settings.network.blocklists,
            id.as_deref(),
            proxy_url.as_deref(),
            TorrentEngine::source_bind(&settings),
        )
        .await;
    // Lists that did refresh are loaded even when another one failed. A list can be added, removed or turned off during the download.
    let _guard = engine.blocklists().lock_edits().await;
    let settings = store.get().await?;
    engine.reload_blocklists(&db, &settings).await?;
    refreshed?;
    Ok(engine.blocklists().list(&settings.network.blocklists))
}

#[tauri::command]
pub async fn blocklist_stats(
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
) -> Result<BlocklistStats, IpcError> {
    Ok(engine.blocklist_stats(&store.get().await?.network.blocklists))
}

#[tauri::command]
pub async fn proxy_test(store: State<'_, SettingsStore>) -> Result<ProxyTestResult, IpcError> {
    Ok(TorrentEngine::proxy_test(&*store.get().await?).await)
}

/// The proxy password lives in the keychain, never in `settings.json`.
#[tauri::command]
pub async fn proxy_set_password(
    app: AppHandle,
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    password: Option<String>,
) -> Result<OkTrue, IpcError> {
    lock.require_unlocked()?;
    TorrentEngine::store_proxy_password(password.as_deref()).await?;
    let lists_guard = engine.blocklists().lock_edits().await;
    let settings = store.get().await?;
    engine.apply_settings(Some(&app), &db, &settings).await?;
    drop(lists_guard);
    let url = TorrentEngine::http_proxy_url(&settings).await;
    app.state::<crate::sources::SourceEngine>()
        .apply_proxy(url.as_deref())?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn power_status(store: State<'_, SettingsStore>) -> Result<PowerStatus, IpcError> {
    Ok(TorrentEngine::power_status(&*store.get().await?))
}

#[tauri::command]
pub async fn disk_status(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
    pictures: State<'_, Pictures>,
    path: Option<String>,
) -> Result<DiskStatus, IpcError> {
    let path = path.map(PathBuf::from);
    let mut status = engine
        .disk_status(&db, &store.get().await?.storage, path.as_deref())
        .await?;
    if path.is_none() {
        status.pictures = Some(pictures.room().await?);
    }
    Ok(status)
}

#[tauri::command]
pub async fn backup_export(
    app: AppHandle,
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    path: String,
) -> Result<ExportResult, IpcError> {
    lock.require_unlocked()?;
    let settings_path = app_data(&app)?.join("settings.json");
    backup::export(&db, &settings_path, &PathBuf::from(path)).await
}

#[tauri::command]
pub async fn backup_import(
    app: AppHandle,
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    path: String,
    confirm: bool,
) -> Result<ImportResult, IpcError> {
    lock.require_unlocked()?;
    backup::import(&db, &app_data(&app)?, &PathBuf::from(path), confirm).await
}

/// The backups Enten made by itself.
#[tauri::command]
pub async fn backup_list(
    app: AppHandle,
    lock: State<'_, LockService>,
    folder: Option<String>,
) -> Result<Vec<Backup>, IpcError> {
    lock.require_unlocked()?;
    let app_data = app_data(&app)?;
    tokio::task::spawn_blocking(move || backup::auto::list(&app_data, folder.as_deref()))
        .await
        .map_err(|e| IpcError::new("backup", e.to_string()))
}

/// What was wrong with the automatic backups the last time Enten looked.
#[tauri::command]
pub fn backup_trouble(
    troubles: State<'_, Troubles>,
    lock: State<'_, LockService>,
) -> Result<Option<Trouble>, IpcError> {
    lock.require_unlocked()?;
    Ok(troubles.now())
}

/// One more, in `folder` or in Enten's own.
#[tauri::command]
pub async fn backup_now(
    app: AppHandle,
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    folder: Option<String>,
) -> Result<ExportResult, IpcError> {
    lock.require_unlocked()?;
    backup::auto::now(&app, &db, &app_data(&app)?, folder.as_deref()).await
}

/// Closes Enten and opens it again: a restore takes its place at the start.
#[tauri::command]
pub fn app_restart(app: AppHandle, lock: State<'_, LockService>) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    app.request_restart();
    Ok(())
}

/// A file dropped on the window, saved so the commands that read a path can take it (F171).
/// The bytes are the request's body; the file's name is in the `x-file-name` header, URI-encoded.
#[tauri::command]
pub async fn drop_file(
    app: AppHandle,
    lock: State<'_, LockService>,
    request: tauri::ipc::Request<'_>,
) -> Result<String, IpcError> {
    lock.require_unlocked()?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(IpcError::new("drop_kind", "No file came with the drop."));
    };
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|value| value.to_str().ok())
        // encodeURIComponent leaves no `=` or `&`, so the whole value parses as one key.
        .and_then(|value| url::form_urlencoded::parse(value.as_bytes()).next())
        .map(|(name, _)| name.into_owned())
        .unwrap_or_default();
    let folder = app_data(&app)?.join(crate::dropped::FOLDER);
    let path = crate::dropped::save(&folder, &name, bytes)?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn platform_info() -> PlatformInfo {
    platform::current()
}

#[tauri::command]
pub fn parse_title(title: String, mode: Mode) -> ParsedRelease {
    parse::parse(&title, mode)
}

#[tauri::command]
pub async fn repos_list(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
) -> Result<Vec<Repo>, IpcError> {
    lock.require_unlocked()?;
    engine.repos_list(&db).await
}

#[tauri::command]
pub async fn repos_preview(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    url: String,
) -> Result<RepoPreview, IpcError> {
    lock.require_unlocked()?;
    engine.preview_remote_repo(&db, &url).await
}

#[tauri::command]
pub async fn repos_add(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    url: String,
    confirm_unsigned: Option<bool>,
) -> Result<Repo, IpcError> {
    lock.require_unlocked()?;
    let confirm = confirm_unsigned.unwrap_or(false);
    let path = PathBuf::from(&url);
    if path.exists() {
        return engine.add_local_repo(&db, &url, confirm).await;
    }
    engine.add_remote_repo(&db, &url, confirm).await
}

/// F85: trusts the new signing key of a repository whose key changed (`publicKey: null` trusts it unsigned).
#[tauri::command]
pub async fn repos_trust_key(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    url: String,
    public_key: Option<String>,
) -> Result<Repo, IpcError> {
    lock.require_unlocked()?;
    let auto_default = store.get().await?.sources.auto_update;
    engine
        .trust_repo_key(&db, &url, public_key.as_deref(), auto_default)
        .await
}

#[tauri::command]
pub async fn sources_export(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
) -> Result<ExportedSources, IpcError> {
    lock.require_unlocked()?;
    engine.export_sources(&db).await
}

/// F88 *Save as file*: writes the ticked list to the `.json` path the user chose.
#[tauri::command]
pub async fn sources_export_save(
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    path: String,
    data: ExportedSources,
) -> Result<OkTrue, IpcError> {
    lock.require_unlocked()?;
    engine.save_export(&data, &path).await?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn sources_import_read(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    text: String,
) -> Result<ImportRead, IpcError> {
    lock.require_unlocked()?;
    engine.import_sources_read(&db, &text).await
}

#[tauri::command]
pub async fn sources_import_apply(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    data: ExportedSources,
    pick: Vec<String>,
    replace: bool,
) -> Result<ImportApplyResult, IpcError> {
    lock.require_unlocked()?;
    engine.import_sources_apply(&db, data, pick, replace).await
}

#[tauri::command]
pub async fn repos_remove(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    url: String,
) -> Result<OkTrue, IpcError> {
    lock.require_unlocked()?;
    engine.repos_remove(&db, &url).await?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn repos_refresh(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    url: Option<String>,
) -> Result<Vec<Repo>, IpcError> {
    lock.require_unlocked()?;
    let auto_default = store.get().await?.sources.auto_update;
    engine
        .refresh_repos(&db, url.as_deref(), auto_default)
        .await
}

/// F85: a repository's own *Auto-update*; until set it follows `sources.autoUpdate`.
#[tauri::command]
pub async fn repos_set_auto_update(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    url: String,
    auto: bool,
) -> Result<Repo, IpcError> {
    lock.require_unlocked()?;
    engine.repos_set_auto_update(&db, &url, auto).await
}

#[tauri::command]
pub async fn sources_list(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Option<Mode>,
    all: Option<bool>,
) -> Result<Vec<Source>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    engine
        .sources_list_for(&db, mode, hide18, all.unwrap_or(false))
        .await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn sources_add_feed(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    url: String,
    r#type: String,
    api_key: Option<String>,
    mode: Mode,
    name: Option<String>,
) -> Result<Source, IpcError> {
    lock.require_unlocked()?;
    engine
        .add_feed(&db, &url, &r#type, api_key, mode, name)
        .await
}

#[tauri::command]
pub async fn sources_import_manifest(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    path: String,
    mode: Option<Mode>,
) -> Result<Source, IpcError> {
    lock.require_unlocked()?;
    engine.import_manifest(&db, &path, mode).await
}

#[tauri::command]
pub async fn sources_add_local_repo(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    path: String,
    confirm_unsigned: Option<bool>,
) -> Result<Repo, IpcError> {
    lock.require_unlocked()?;
    engine
        .add_local_repo(&db, &path, confirm_unsigned.unwrap_or(false))
        .await
}

#[tauri::command]
pub async fn sources_watch_local(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    path: String,
    enabled: bool,
) -> Result<OkTrue, IpcError> {
    lock.require_unlocked()?;
    engine.watch_local(&db, &path, enabled).await?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn sources_test(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    url: Option<String>,
    r#type: Option<String>,
    api_key: Option<String>,
    source_id: Option<String>,
) -> Result<TestResult, IpcError> {
    lock.require_unlocked()?;
    if let Some(id) = source_id {
        return engine.test_source(&db, &id).await;
    }
    let url = url
        .ok_or_else(|| IpcError::new("invalid_args", "sources_test needs sourceId or url+type"))?;
    let type_ = r#type
        .ok_or_else(|| IpcError::new("invalid_args", "sources_test needs type for a feed URL"))?;
    engine.test_url(&url, &type_, api_key).await
}

#[tauri::command]
pub async fn sources_check(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    ids: Vec<String>,
    timeout_sec: Option<u32>,
) -> Result<Vec<SourceCheckResult>, IpcError> {
    lock.require_unlocked()?;
    let settings = store.get().await?;
    let timeout = timeout_sec.map_or(settings.sources.timeout, |n| n.clamp(2, 30));
    // No ids is *Check all*.
    let ids = if ids.is_empty() {
        engine.checkable_ids(&db, settings.hide18()).await?
    } else {
        ids
    };
    engine.check_sources(Some(&app), &db, &ids, timeout).await
}

#[tauri::command]
pub async fn sources_health(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<SourceHealthSnapshot>, IpcError> {
    lock.require_unlocked()?;
    engine.health_snapshots(&db, mode).await
}

#[tauri::command]
pub async fn sources_get_prefs(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    id: String,
) -> Result<SourcePrefs, IpcError> {
    lock.require_unlocked()?;
    engine.get_prefs(&db, &id).await
}

/// *What it may do* on the source sheet (F86).
#[tauri::command]
pub async fn sources_permissions(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    id: String,
) -> Result<SourcePermissions, IpcError> {
    lock.require_unlocked()?;
    engine.permissions(&db, &id).await
}

#[tauri::command]
pub async fn sources_set_prefs(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    id: String,
    prefs: SourcePrefs,
) -> Result<SourcePrefs, IpcError> {
    lock.require_unlocked()?;
    engine.set_prefs(&db, &id, prefs).await
}

#[tauri::command]
pub async fn sources_try_search(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: String,
    query: String,
) -> Result<TrySearchResult, IpcError> {
    lock.require_unlocked()?;
    let settings = store.get().await?;
    engine.require_eligible(&db, &id, settings.hide18()).await?;
    engine
        .try_search(&db, &id, &query, settings.sources.timeout)
        .await
}

#[tauri::command]
pub async fn sources_available(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<AvailablePlugin>, IpcError> {
    lock.require_unlocked()?;
    engine.list_available(&db, mode).await
}

/// F85 *Update all*: the pending updates of `mode`, by the auto-update rule.
#[tauri::command]
pub async fn sources_update_all(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<crate::sources::UpdateAllResult, IpcError> {
    lock.require_unlocked()?;
    engine.update_all(&db, mode).await
}

/// F87: the followed titles that use `from`, and whether `to` finds each.
#[tauri::command]
pub async fn sources_match_titles(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    from: String,
    to: String,
) -> Result<Vec<crate::sources::TitleMatch>, IpcError> {
    lock.require_unlocked()?;
    let timeout = store.get().await?.sources.timeout;
    engine.match_titles(&db, mode, &from, &to, timeout).await
}

/// F87: the picked titles ask `to` where they asked `from`.
#[tauri::command]
pub async fn sources_move_titles(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    mode: Mode,
    from: String,
    to: String,
    series_ids: Vec<i64>,
) -> Result<crate::sources::MoveTitlesResult, IpcError> {
    lock.require_unlocked()?;
    engine.move_titles(&db, mode, &from, &to, &series_ids).await
}

/// §4a: what a picked or dropped file holds (a manifest, a `.enten`, a shared list or a repository index). Installs nothing.
#[tauri::command]
pub async fn sources_read_file(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    path: String,
) -> Result<crate::sources::InstallPreview, IpcError> {
    lock.require_unlocked()?;
    engine.read_file(&db, &path).await
}

/// §4a: installs the picked sources of that file. Tier 1 only; unsigned needs `acceptUnsigned`.
#[tauri::command]
pub async fn sources_install_package(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    path: String,
    pick: Option<Vec<String>>,
    accept_unsigned: Option<bool>,
) -> Result<Vec<Source>, IpcError> {
    lock.require_unlocked()?;
    engine
        .install_package(&db, &path, pick, accept_unsigned.unwrap_or(false))
        .await
}

/// F85: the installed sources whose repository's stored index lists another version, per mode.
#[tauri::command]
pub async fn repos_check_updates(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
) -> Result<Vec<crate::sources::PendingUpdate>, IpcError> {
    lock.require_unlocked()?;
    engine.check_updates(&db).await
}

#[tauri::command]
pub async fn sources_install(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    repo_url: String,
    id: String,
) -> Result<Source, IpcError> {
    lock.require_unlocked()?;
    let path = PathBuf::from(&repo_url);
    if path.exists() {
        crate::sources::repo::install_plugin_from_local(&db, &path, &id).await?;
    } else {
        crate::sources::repo::install_plugin_from_remote(engine.http(), &db, &repo_url, &id)
            .await?;
    }
    engine.get_source(&db, &id).await
}

#[tauri::command]
pub async fn sources_remove(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    id: String,
) -> Result<OkTrue, IpcError> {
    lock.require_unlocked()?;
    engine.remove_source(&db, &id).await?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn sources_set_enabled(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    id: String,
    enabled: bool,
    until_it_answers: Option<bool>,
) -> Result<Source, IpcError> {
    lock.require_unlocked()?;
    engine
        .set_enabled(&db, &id, enabled, until_it_answers.unwrap_or(false))
        .await
}

/// F86: gives a source its key, or takes it away (an empty `value`). It goes to the OS keychain.
#[tauri::command]
pub async fn sources_set_key(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    id: String,
    key: String,
    value: String,
) -> Result<Source, IpcError> {
    lock.require_unlocked()?;
    engine.set_key(&db, &id, &key, &value).await
}

#[tauri::command]
pub async fn sources_reorder(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    mode: Mode,
    ids: Vec<String>,
) -> Result<Vec<Source>, IpcError> {
    lock.require_unlocked()?;
    engine.reorder(&db, mode, ids).await
}

#[tauri::command]
pub async fn sources_update_settings(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    id: String,
    settings: Value,
) -> Result<Source, IpcError> {
    lock.require_unlocked()?;
    engine.update_settings(&db, &id, settings).await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn search_query(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    query: String,
    filters: Option<SearchFilters>,
) -> Result<SearchHandle, IpcError> {
    lock.require_unlocked()?;
    let settings = store.get().await?;
    let asks = match settings.sources.search_mode {
        SearchMode::All => Asks::All,
        SearchMode::Ordered => Asks::InOrder {
            timeout: Duration::from_secs(u64::from(settings.sources.timeout)),
        },
    };
    let filters = filters.unwrap_or_default();
    let also = (filters.exact != Some(true) && !query.trim().is_empty())
        .then(|| what_else(&app, mode, query.clone()));
    Ok(engine.search_query(
        app,
        db.inner().clone(),
        mode,
        query,
        filters,
        settings.hide18(),
        asks,
        also,
    ))
}

/// F187: what to ask the sources besides what was typed. The search does not wait for it to begin.
fn what_else(app: &AppHandle, mode: Mode, query: String) -> oneshot::Receiver<Vec<String>> {
    /// A tracker that says nothing until then does not keep a search from ending.
    const LONGEST: Duration = Duration::from_secs(15);
    let (tx, rx) = oneshot::channel();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let (db, engine) = (app.state::<Db>(), app.state::<SourceEngine>());
        let (matcher, client) = (app.state::<SeriesMatcher>(), engine.http().client());
        let asked = tokio::time::timeout(LONGEST, matcher.also(&db, &client, mode, &query)).await;
        match asked {
            Ok(Ok(also)) => {
                let _ = tx.send(also);
            }
            Ok(Err(e)) => tracing::debug!(error = %e.message, "no other names for a search"),
            Err(_) => tracing::debug!("the other names for a search took too long"),
        }
    });
    rx
}

#[tauri::command]
pub async fn search_cancel(
    engine: State<'_, SourceEngine>,
    handle: String,
) -> Result<OkTrue, IpcError> {
    engine.search_cancel(&handle)?;
    Ok(OkTrue { ok: true })
}

/// F2: the series a search names, with AniList's top five. `null` when the query names none (a group, a quality).
#[tauri::command]
pub async fn series_match(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    matcher: State<'_, SeriesMatcher>,
    lock: State<'_, LockService>,
    mode: Mode,
    query: String,
) -> Result<Option<SeriesMatch>, IpcError> {
    lock.require_unlocked()?;
    let mut found = matcher
        .meant(&db, &engine.http().client(), mode, &query)
        .await?
        .map(|meant| meant.found);
    covers::dress(&db, mode, found.iter_mut().flat_map(SeriesMatch::cards_mut)).await?;
    Ok(found)
}

/// Search's *Wander by genre*: eight AniList genres, each with its most popular series in the mode. Sources cannot search by genre, so
/// a tile offers series to search for.
#[tauri::command]
pub async fn series_by_genre(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    matcher: State<'_, SeriesMatcher>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<GenreShelf>, IpcError> {
    lock.require_unlocked()?;
    let mut shelves = matcher.by_genre(&db, &engine.http().client(), mode).await?;
    covers::dress(
        &db,
        mode,
        shelves.iter_mut().flat_map(|shelf| &mut shelf.series),
    )
    .await?;
    Ok(shelves)
}

/// F28: what starts in a season, from AniList. For *Season calendar* on Home.
#[tauri::command]
pub async fn series_season(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    matcher: State<'_, SeriesMatcher>,
    lock: State<'_, LockService>,
    mode: Mode,
    season: Season,
    year: i32,
) -> Result<Vec<SeasonSeries>, IpcError> {
    lock.require_unlocked()?;
    let mut found = matcher
        .season(&db, &engine.http().client(), mode, season, year)
        .await?;
    covers::dress(&db, mode, found.iter_mut().map(|one| &mut one.series)).await?;
    Ok(found)
}

/// Every page of both modes shows the names, pictures and dates of the main tracker.
fn main_changed(app: &AppHandle) {
    for mode in [Mode::Anime, Mode::Manga] {
        library::emit_changed(app, mode, &[]);
    }
}

/// `trackers-rules.md` §11: who tells Enten about series, and whether each of them can be asked.
#[tauri::command]
pub async fn trackers_status(
    db: State<'_, Db>,
    matcher: State<'_, SeriesMatcher>,
    lock: State<'_, LockService>,
) -> Result<TrackersStatus, IpcError> {
    lock.require_unlocked()?;
    trackers::status(&db, matcher.trackers()).await
}

#[tauri::command]
pub async fn trackers_set_main(
    app: AppHandle,
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    matcher: State<'_, SeriesMatcher>,
    lock: State<'_, LockService>,
    provider: Main,
) -> Result<TrackersStatus, IpcError> {
    lock.require_unlocked()?;
    let status = trackers::set_main(&db, &store, matcher.trackers(), provider).await?;
    main_changed(&app);
    Ok(status)
}

/// The user's own client ID for MyAnimeList goes to the OS keychain, and no command gives it back.
#[tauri::command]
pub async fn trackers_set_client_id(
    db: State<'_, Db>,
    matcher: State<'_, SeriesMatcher>,
    lock: State<'_, LockService>,
    client_id: Option<String>,
) -> Result<TrackersStatus, IpcError> {
    lock.require_unlocked()?;
    trackers::set_client_id(&db, matcher.trackers(), client_id.as_deref()).await
}

/// Fetches the list that leads from one tracker to another, about 6 MB from GitHub. Only when the user says so.
#[tauri::command]
pub async fn trackers_map_update(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
) -> Result<MapStatus, IpcError> {
    lock.require_unlocked()?;
    map::update(&db, &engine.http().client()).await
}

/// Which entry of a tracker a series is, said by the user. `None`: none of them.
#[tauri::command]
pub async fn series_id_set(
    app: AppHandle,
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    series_id: i64,
    provider: Provider,
    id: Option<String>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    let mode = trackers::set_id(&db, series_id, provider, id.as_deref()).await?;
    library::emit_changed(&app, mode, &[series_id]);
    Ok(())
}

/// F2 Pick series: these words mean this series from now on.
#[tauri::command]
pub async fn series_match_pick(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    matcher: State<'_, SeriesMatcher>,
    lock: State<'_, LockService>,
    mode: Mode,
    query: String,
    series_ref: SeriesRef,
) -> Result<SeriesMatch, IpcError> {
    lock.require_unlocked()?;
    let mut picked = matcher
        .pick(&db, &engine.http().client(), mode, &query, &series_ref)
        .await?;
    covers::dress(&db, mode, picked.cards_mut()).await?;
    Ok(picked)
}

/// F2: forgets a pick, so Enten guesses again for these words.
#[tauri::command]
pub async fn series_match_forget(
    db: State<'_, Db>,
    matcher: State<'_, SeriesMatcher>,
    lock: State<'_, LockService>,
    mode: Mode,
    query: String,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    matcher.unpick(&db, mode, &query).await
}

/// F70: the mode's saved searches, newest first.
#[tauri::command]
pub async fn saved_searches_list(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<SavedSearch>, IpcError> {
    lock.require_unlocked()?;
    saved_searches::list(&db, mode).await
}

/// F70 Save search: keeps a query with its filters. Saving it again replaces the filters.
#[tauri::command]
pub async fn saved_searches_add(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
    query: String,
    filters: Value,
) -> Result<Vec<SavedSearch>, IpcError> {
    lock.require_unlocked()?;
    saved_searches::add(&db, mode, &query, filters).await
}

#[tauri::command]
pub async fn saved_searches_remove(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
    id: i64,
) -> Result<Vec<SavedSearch>, IpcError> {
    lock.require_unlocked()?;
    saved_searches::remove(&db, mode, id).await
}

/// F70 bell: a notification when a new release matches (raised by the F5 poll).
#[tauri::command]
pub async fn saved_searches_notify(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
    id: i64,
    notify: bool,
) -> Result<Vec<SavedSearch>, IpcError> {
    lock.require_unlocked()?;
    saved_searches::set_notify(&db, mode, id, notify).await
}

/// A `torrentUrl` (a source's `.torrent` link) is fetched into app data and read like a `torrentPath`.
/// It is only used when neither a magnet nor a path is given.
async fn fetched_torrent_path(
    app: &AppHandle,
    sources: &SourceEngine,
    magnet: Option<&String>,
    torrent_path: Option<String>,
    torrent_url: Option<String>,
) -> Result<Option<String>, IpcError> {
    let has = |v: Option<&String>| v.is_some_and(|s| !s.trim().is_empty());
    if has(magnet) || has(torrent_path.as_ref()) {
        return Ok(torrent_path);
    }
    let Some(url) = torrent_url.filter(|u| !u.trim().is_empty()) else {
        return Ok(torrent_path);
    };
    let dir = app_data(app)?.join("fetched");
    let path = crate::sources::torrent_file::fetch(sources.http(), &dir, &url).await?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub async fn torrent_inspect(
    app: AppHandle,
    engine: State<'_, TorrentEngine>,
    sources: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    magnet: Option<String>,
    torrent_path: Option<String>,
    torrent_url: Option<String>,
) -> Result<TorrentMetadata, IpcError> {
    lock.require_unlocked()?;
    let torrent_path =
        fetched_torrent_path(&app, &sources, magnet.as_ref(), torrent_path, torrent_url).await?;
    engine.inspect(magnet, torrent_path).await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn torrent_add(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    sources: State<'_, SourceEngine>,
    lock: State<'_, LockService>,
    magnet: Option<String>,
    torrent_path: Option<String>,
    torrent_url: Option<String>,
    file_indexes: Option<Vec<usize>>,
    source_id: Option<String>,
    series_id: Option<i64>,
    share: Option<bool>,
) -> Result<Torrent, IpcError> {
    lock.require_unlocked()?;
    let max_active = max_active(&settings).await?;
    let torrent_path =
        fetched_torrent_path(&app, &sources, magnet.as_ref(), torrent_path, torrent_url).await?;
    let torrent = engine
        .add(
            Some(&app),
            &db,
            max_active,
            magnet,
            torrent_path,
            file_indexes,
            Purpose {
                series_id,
                share,
                by: None,
            },
        )
        .await?;
    // Which source found it (the Sources sheet's tally); the download is added either way.
    if let Some(source_id) = source_id.filter(|id| !id.is_empty())
        && let Err(e) = sources.record_found(&db, &source_id, torrent.id).await
    {
        tracing::warn!(source = %source_id, error = %e.message, "noting which source found a download failed");
    }
    Ok(torrent)
}

#[tauri::command]
pub async fn torrent_list(
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    mode: Option<Mode>,
) -> Result<Vec<Torrent>, IpcError> {
    lock.require_unlocked()?;
    engine.list(&db, mode).await
}

#[tauri::command]
pub async fn torrent_pause(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<Torrent, IpcError> {
    lock.require_unlocked()?;
    let max_active = max_active(&settings).await?;
    engine.pause(Some(&app), &db, max_active, id).await
}

#[tauri::command]
pub async fn torrent_resume(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<Torrent, IpcError> {
    lock.require_unlocked()?;
    let max_active = max_active(&settings).await?;
    engine.resume(Some(&app), &db, max_active, id).await
}

#[tauri::command]
pub async fn torrent_remove(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
    delete_files: bool,
) -> Result<OkTrue, IpcError> {
    lock.require_unlocked()?;
    let max_active = max_active(&settings).await?;
    engine
        .remove(Some(&app), &db, max_active, id, delete_files)
        .await?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn torrent_reorder(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    ids: Vec<i64>,
) -> Result<Vec<Torrent>, IpcError> {
    lock.require_unlocked()?;
    let modes = engine.modes_of(&db, &ids).await?;
    let current = keep_hand_order(&settings, &engine, &modes).await?;
    let max_active = current.downloads.max_active.get();
    engine.reorder(Some(&app), &db, max_active, ids).await
}

/// A move by hand is the user's own order from then on (F82): each mode it touched switches to Mine,
/// before the move, so a sorted order cannot put the row back. Returns the settings after the switch.
async fn keep_hand_order(
    store: &SettingsStore,
    engine: &TorrentEngine,
    modes: &[Mode],
) -> Result<Arc<Settings>, IpcError> {
    let current = store.get().await?;
    let sorted: serde_json::Map<String, Value> = modes
        .iter()
        .filter(|mode| current.downloads.queue_order.of(**mode) != QueueOrder::Manual)
        .map(|mode| (mode.as_str().to_string(), Value::from("manual")))
        .collect();
    if sorted.is_empty() {
        return Ok(current);
    }
    let next = store
        .set(serde_json::json!({ "downloads": { "queueOrder": sorted } }))
        .await?;
    engine.set_queue_order(next.downloads.queue_order);
    Ok(next)
}

/// Starts a queued or paused torrent even when every slot is taken.
#[tauri::command]
pub async fn torrent_start_now(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<Torrent, IpcError> {
    lock.require_unlocked()?;
    let max_active = max_active(&settings).await?;
    engine.start_now(Some(&app), &db, max_active, id).await
}

#[tauri::command]
pub async fn torrent_set_options(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
    options: TransferOptions,
) -> Result<Torrent, IpcError> {
    lock.require_unlocked()?;
    let max_active = max_active(&settings).await?;
    engine
        .set_options(Some(&app), &db, max_active, id, options)
        .await
}

#[tauri::command]
pub async fn torrent_details(
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<TorrentDetails, IpcError> {
    lock.require_unlocked()?;
    let level = settings.get().await?.safety.level;
    engine.details(&db, id, level).await
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PauseAllStatus {
    pub paused: bool,
}

#[tauri::command]
pub async fn downloads_pause_all(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
) -> Result<PauseAllStatus, IpcError> {
    lock.require_unlocked()?;
    engine.pause_all(Some(&app), &db).await?;
    Ok(PauseAllStatus {
        paused: engine.pause_all_status(),
    })
}

#[tauri::command]
pub async fn downloads_resume_all(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
) -> Result<PauseAllStatus, IpcError> {
    lock.require_unlocked()?;
    let max_active = max_active(&settings).await?;
    engine.resume_all(Some(&app), &db, max_active).await?;
    Ok(PauseAllStatus {
        paused: engine.pause_all_status(),
    })
}

/// What is behind a link to a file, for `safety_evaluate`. Nothing is added.
#[tauri::command]
pub async fn direct_inspect(
    direct: State<'_, DirectEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    url: String,
) -> Result<TorrentMetadata, IpcError> {
    lock.require_unlocked()?;
    direct.inspect(&*settings.get().await?, mode, &url).await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn direct_add(
    app: AppHandle,
    db: State<'_, Db>,
    direct: State<'_, DirectEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    url: String,
    series_id: Option<i64>,
) -> Result<DirectTransfer, IpcError> {
    lock.require_unlocked()?;
    let settings = settings.get().await?;
    direct
        .add(Some(&app), &db, &settings, mode, &url, series_id)
        .await
}

#[tauri::command]
pub async fn direct_list(
    db: State<'_, Db>,
    direct: State<'_, DirectEngine>,
    lock: State<'_, LockService>,
    mode: Option<Mode>,
) -> Result<DirectList, IpcError> {
    lock.require_unlocked()?;
    direct.list(&db, mode).await
}

#[tauri::command]
pub async fn direct_pause(
    app: AppHandle,
    db: State<'_, Db>,
    direct: State<'_, DirectEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<DirectTransfer, IpcError> {
    lock.require_unlocked()?;
    direct
        .pause(Some(&app), &db, &*settings.get().await?, id)
        .await
}

#[tauri::command]
pub async fn direct_resume(
    app: AppHandle,
    db: State<'_, Db>,
    direct: State<'_, DirectEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<DirectTransfer, IpcError> {
    lock.require_unlocked()?;
    direct
        .resume(Some(&app), &db, &*settings.get().await?, id)
        .await
}

#[tauri::command]
pub async fn direct_move_first(
    app: AppHandle,
    db: State<'_, Db>,
    direct: State<'_, DirectEngine>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<DirectTransfer, IpcError> {
    lock.require_unlocked()?;
    let mode = direct.mode(&db, id).await?;
    let current = keep_hand_order(&settings, &engine, &[mode]).await?;
    direct.move_first(Some(&app), &db, &current, id).await
}

#[tauri::command]
pub async fn direct_remove(
    app: AppHandle,
    db: State<'_, Db>,
    direct: State<'_, DirectEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
    delete_file: bool,
) -> Result<OkTrue, IpcError> {
    lock.require_unlocked()?;
    direct
        .remove(Some(&app), &db, &*settings.get().await?, id, delete_file)
        .await?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn stalled_list(
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
) -> Result<Vec<StalledOffer>, IpcError> {
    lock.require_unlocked()?;
    Ok(engine.stalled_list().await)
}

#[tauri::command]
pub async fn stalled_keep(
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    torrent_id: i64,
) -> Result<OkTrue, IpcError> {
    lock.require_unlocked()?;
    engine.stalled_keep(torrent_id).await?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn qb_detect(lock: State<'_, LockService>) -> Result<QbDetect, IpcError> {
    lock.require_unlocked()?;
    Ok(qb_detect_backup())
}

#[tauri::command]
pub async fn qb_scan(
    lock: State<'_, LockService>,
    path: Option<String>,
) -> Result<Vec<QbItem>, IpcError> {
    lock.require_unlocked()?;
    let backup = qb_resolve_backup(path.as_deref())?;
    qb_scan_backup(&backup)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn qb_import(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    infohashes: Vec<String>,
    keep_seeding: bool,
    match_library: bool,
    path: Option<String>,
) -> Result<QbImportResult, IpcError> {
    lock.require_unlocked()?;
    let settings = settings.get().await?;
    engine
        .import_existing(
            &app,
            &db,
            &settings,
            infohashes,
            keep_seeding,
            match_library,
            path.as_deref(),
        )
        .await
}

#[tauri::command]
pub async fn stalled_swap(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    torrent_id: i64,
) -> Result<Torrent, IpcError> {
    lock.require_unlocked()?;
    engine.stalled_swap(&app, &db, torrent_id).await
}

#[tauri::command]
pub async fn downloads_pause_all_status(
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
) -> Result<PauseAllStatus, IpcError> {
    lock.require_unlocked()?;
    Ok(PauseAllStatus {
        paused: engine.pause_all_status(),
    })
}

#[tauri::command]
pub async fn torrent_set_files(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
    selected: Vec<usize>,
) -> Result<Torrent, IpcError> {
    lock.require_unlocked()?;
    let max_active = max_active(&settings).await?;
    let chosen = engine.choose_files(Some(&app), &db, max_active, id, selected);
    chosen.await
}

#[tauri::command]
pub async fn intake_list(
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
) -> Result<Vec<IntakeItem>, IpcError> {
    lock.require_unlocked()?;
    engine.intake_list(&db).await
}

#[tauri::command]
pub async fn intake_reject(
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<IntakeItem, IpcError> {
    lock.require_unlocked()?;
    engine.intake_reject(&db, id).await
}

#[tauri::command]
pub async fn intake_confirm(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<Torrent, IpcError> {
    lock.require_unlocked()?;
    let max_active = max_active(&settings).await?;
    engine.intake_confirm(Some(&app), &db, max_active, id).await
}

#[tauri::command]
pub async fn safety_evaluate(
    db: State<'_, Db>,
    hints: State<'_, ReleaseHints>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    metadata: TorrentMetadata,
    mode: Mode,
) -> Result<SafetyReport, IpcError> {
    lock.require_unlocked()?;
    let checks = &settings.get().await?.safety;
    let trust = hints.get(&metadata.infohash);
    let mut report = safety::evaluate(&metadata, mode, checks.level, trust);
    safety::recall(&db, checks, &mut report, false).await?;
    Ok(report)
}

/// Of a torrent the report. A file straight from a host is checked in the background, and its row says how it went.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn safety_scan(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    direct: State<'_, DirectEngine>,
    torrent_id: Option<i64>,
    direct_id: Option<i64>,
) -> Result<Option<SafetyReport>, IpcError> {
    lock.require_unlocked()?;
    match (torrent_id, direct_id) {
        (Some(id), None) => {
            let checks = settings.get().await?.safety.clone();
            let report = engine.scan_torrent(Some(&app), &db, id, &checks).await?;
            Ok(Some(report))
        }
        (None, Some(id)) => {
            direct.check_again(Some(&app), &db, id).await?;
            Ok(None)
        }
        _ => Err(IpcError::new("invalid_args", "one download is checked")),
    }
}

/// What failed before, and what the user called bad. Newest first.
#[tauri::command]
pub async fn safety_known_list(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
) -> Result<Vec<safety::Known>, IpcError> {
    lock.require_unlocked()?;
    safety::list_known(&db).await
}

#[tauri::command]
pub async fn safety_known_remove(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    ids: Vec<i64>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    safety::forget_known(&db, &ids).await
}

/// *This file is bad*: to the recycle bin, and held back from now on.
#[tauri::command]
pub async fn safety_mark_bad(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    torrent_id: Option<i64>,
    direct_id: Option<i64>,
    file_id: Option<i64>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    let bad = match (torrent_id, direct_id, file_id) {
        (Some(id), None, None) => Bad::Torrent(id),
        (None, Some(id), None) => Bad::Direct(id),
        (None, None, Some(id)) => Bad::File(id),
        _ => return Err(IpcError::new("invalid_args", "one thing is bad at a time")),
    };
    library.mark_bad(&app, &db, bad).await
}

/// The antivirus that would be asked on this computer.
#[tauri::command]
pub async fn safety_scanner(lock: State<'_, LockService>) -> Result<Scanner, IpcError> {
    lock.require_unlocked()?;
    let name = tokio::task::spawn_blocking(safety::scanner_name).await;
    Ok(Scanner {
        name: name.unwrap_or_default(),
    })
}

#[derive(serde::Serialize)]
pub struct Scanner {
    name: Option<&'static str>,
}

/// D-78: a magnet for one library file, shared from now on.
#[tauri::command]
pub async fn share_create(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    file_id: i64,
) -> Result<ShareLink, IpcError> {
    lock.require_unlocked()?;
    let loaded = settings.get().await?;
    engine
        .share_file(Some(&app), &db, &loaded.downloads, file_id)
        .await
}

/// D-87: one link for a series, or for some of its files.
#[tauri::command]
pub async fn share_create_many(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    series_id: i64,
    file_ids: Vec<i64>,
) -> Result<ShareLink, IpcError> {
    lock.require_unlocked()?;
    let loaded = settings.get().await?;
    engine
        .share_series(Some(&app), &db, &loaded.downloads, series_id, &file_ids)
        .await
}

#[tauri::command]
pub async fn share_cancel(
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    series_id: i64,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    engine.cancel_share(series_id);
    Ok(())
}

/// *Scan now*, for one mode or both. Files that still have no series are tried again.
#[tauri::command]
pub async fn library_scan(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Option<Mode>,
) -> Result<ScanSummary, IpcError> {
    lock.require_unlocked()?;
    library.scan_now(&app, &db, mode).await
}

#[tauri::command]
pub async fn library_unsorted(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    left_out: Option<bool>,
) -> Result<Vec<UnsortedFile>, IpcError> {
    lock.require_unlocked()?;
    let mut files = library
        .unsorted(&app, &db, mode, left_out.unwrap_or_default())
        .await?;
    let candidates = files.iter_mut().flat_map(|one| &mut one.candidates);
    covers::dress(&db, mode, candidates.map(|one| &mut one.series)).await?;
    Ok(files)
}

/// The whole library of a mode. Adult series stay out while `security.hide18` is on.
#[tauri::command]
pub async fn library_list(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<LibraryItem>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    let items = library::list(&db, mode, hide18).await?;
    library.fill_facts(&app, &db, mode);
    Ok(items)
}

/// What `series_open` answers.
#[derive(serde::Serialize)]
pub struct Opened {
    id: i64,
}

/// The local series of a tracker's entry, for the Series page. It does not join the library.
#[tauri::command]
pub async fn series_open(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    series_ref: SeriesRef,
) -> Result<Opened, IpcError> {
    lock.require_unlocked()?;
    let id = library.open(&app, &db, mode, &series_ref).await?;
    Ok(Opened { id })
}

/// Everything the Series page shows. Adult series are `not_found` while `security.hide18` is on.
#[tauri::command]
pub async fn series_get(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<SeriesDetail, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    library.detail(&app, &db, id, hide18).await
}

/// Who made a series and who is in it (F149). AniList is asked the first time, and again after 30 days.
#[tauri::command]
pub async fn series_credits(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    matcher: State<'_, SeriesMatcher>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    series_id: i64,
) -> Result<Vec<SeriesCredit>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    let client = engine.http().client();
    matcher.credits(&db, &client, series_id, hide18).await
}

/// Everyone credited in the library of a mode (F149). Series that nobody opened yet are asked about in the background, and
/// `enten:library-changed` says when there are more people.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn people_list(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    kind: Option<PersonKind>,
    q: Option<String>,
) -> Result<Vec<Person>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    let (db, client) = (db.inner().clone(), engine.http().client());
    let found = people::list(&db, mode, kind, q.as_deref(), hide18).await?;
    tauri::async_runtime::spawn(async move {
        let matcher = app.state::<SeriesMatcher>();
        let tell = |series: &[i64]| library::emit_changed(&app, mode, series);
        if let Err(e) = matcher.fill_library(&db, &client, mode, tell).await {
            tracing::warn!(error = %e.message, "asking AniList who made the library failed");
        }
    });
    Ok(found)
}

/// One studio, staff member, author, artist, voice actor or character (F149).
#[tauri::command]
pub async fn people_get(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    matcher: State<'_, SeriesMatcher>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<PersonDetail, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    let client = engine.http().client();
    matcher.person(&db, &client, id, hide18).await
}

/// How far along an episode, chapter or volume is.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn progress_set(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    unit_id: i64,
    position_s: Option<f64>,
    page: Option<i64>,
    fraction: f64,
    completed: Option<bool>,
) -> Result<Progress, IpcError> {
    lock.require_unlocked()?;
    let step = Step {
        position_s,
        page,
        fraction,
        completed,
        ..Step::default()
    };
    library.set_progress(&app, &db, unit_id, step).await
}

/// Several units of one series at once, all of them or none.
#[tauri::command]
pub async fn progress_set_many(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    steps: Vec<UnitStep>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.set_progress_many(&app, &db, &steps).await
}

/// The players this computer has. Nothing is started.
#[tauri::command]
pub async fn player_detect(
    app: AppHandle,
    lock: State<'_, LockService>,
) -> Result<Vec<PlayerFound>, IpcError> {
    lock.require_unlocked()?;
    player::players(&app).await
}

/// The programs for comics this computer has.
#[tauri::command]
pub async fn reader_detect(lock: State<'_, LockService>) -> Result<Vec<ReaderFound>, IpcError> {
    lock.require_unlocked()?;
    tokio::task::spawn_blocking(reader::detect)
        .await
        .map_err(|e| IpcError::new("internal", e.to_string()))
}

/// Opens a chapter or a volume of the library in the user's manga program.
#[tauri::command]
pub async fn reader_open(
    app: AppHandle,
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    file_id: i64,
) -> Result<ReaderOpened, IpcError> {
    lock.require_unlocked()?;
    reader::open(&app, &db, file_id).await
}

/// Opens a chapter or a volume in Enten's own reader (F8): one of the library, or one that is still being downloaded (F120).
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn reader_start(
    app: AppHandle,
    db: State<'_, Db>,
    reading: State<'_, Reading>,
    lock: State<'_, LockService>,
    file_id: Option<i64>,
    exact: Option<bool>,
    torrent_id: Option<i64>,
    index: Option<u32>,
) -> Result<ReaderSession, IpcError> {
    lock.require_unlocked()?;
    let target = match (file_id, torrent_id) {
        (Some(id), None) => Target::File {
            id,
            exact: exact.unwrap_or(false),
        },
        (None, Some(id)) => Target::Download { id, index },
        _ => return Err(IpcError::new("invalid_args", "a file or a download")),
    };
    reading.start(&app, &db, target).await
}

/// The last page that is on the screen. It is also kept while Enten locks: the page is told late.
#[tauri::command]
pub async fn reader_at(
    app: AppHandle,
    db: State<'_, Db>,
    reading: State<'_, Reading>,
    lock: State<'_, LockService>,
    session: String,
    page: usize,
) -> Result<Option<Progress>, IpcError> {
    let progress = reading.at(&app, &db, &session, page).await?;
    Ok(progress.filter(|_| lock.require_unlocked().is_ok()))
}

/// The paragraph of a novel at the top of the screen. As `reader_at`, it is also kept while Enten locks.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn reader_place(
    app: AppHandle,
    db: State<'_, Db>,
    reading: State<'_, Reading>,
    lock: State<'_, LockService>,
    session: String,
    part: usize,
    block: usize,
    seen: bool,
) -> Result<Option<Progress>, IpcError> {
    let at = Spot { part, block };
    let progress = reading.place(&app, &db, &session, at, seen).await?;
    Ok(progress.filter(|_| lock.require_unlocked().is_ok()))
}

/// The text of one file of a novel.
#[tauri::command]
pub async fn reader_part(
    reading: State<'_, Reading>,
    lock: State<'_, LockService>,
    session: String,
    part: usize,
) -> Result<Vec<Block>, IpcError> {
    lock.require_unlocked()?;
    let blocks = reading.part(&session, part).await?;
    // It can have been locked while the text was read.
    lock.require_unlocked()?;
    Ok(blocks)
}

/// The bookmarks of a volume, in the order of the book.
#[tauri::command]
pub async fn reader_marks(
    db: State<'_, Db>,
    reading: State<'_, Reading>,
    lock: State<'_, LockService>,
    unit_id: i64,
) -> Result<Vec<Mark>, IpcError> {
    lock.require_unlocked()?;
    reading.marks(&db, unit_id).await
}

/// Puts a bookmark at a paragraph of the novel that is open, or takes it away.
#[tauri::command]
pub async fn reader_mark(
    db: State<'_, Db>,
    reading: State<'_, Reading>,
    lock: State<'_, LockService>,
    session: String,
    part: usize,
    block: usize,
    on: bool,
) -> Result<Vec<Mark>, IpcError> {
    lock.require_unlocked()?;
    let at = Spot { part, block };
    reading.mark(&db, &session, at, on).await
}

/// Closes what is open. Without a session it also ends the wait for a download.
#[tauri::command]
pub async fn reader_stop(
    app: AppHandle,
    reading: State<'_, Reading>,
    session: Option<String>,
) -> Result<(), IpcError> {
    reading.close(&app, session.as_deref());
    Ok(())
}

/// How one series is read. What is left out stays, and `null` gives it back to Enten.
#[tauri::command]
pub async fn reader_set(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    request: tauri::ipc::Request<'_>,
    series_id: i64,
) -> Result<Look, IpcError> {
    lock.require_unlocked()?;
    let change = LookChange {
        mode: nullable(&request, "mode")?,
        direction: nullable(&request, "direction")?,
        first_alone: nullable(&request, "firstAlone")?,
        group: nullable(&request, "group")?,
        scroll_speed: nullable(&request, "scrollSpeed")?,
        turn_seconds: nullable(&request, "turnSeconds")?,
    };
    set_look(&db, series_id, change).await
}

/// Plays a file of the library in the user's player, from where it was left.
#[tauri::command]
pub async fn player_open(
    app: AppHandle,
    db: State<'_, Db>,
    players: State<'_, Players>,
    lock: State<'_, LockService>,
    file_id: i64,
    start_s: Option<f64>,
    player: Option<PlayerKind>,
) -> Result<Launched, IpcError> {
    lock.require_unlocked()?;
    players.open(&app, &db, file_id, start_s, player).await
}

/// Plays a file of the Library, or any video by its path, in Enten itself (M18).
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn player_start(
    app: AppHandle,
    db: State<'_, Db>,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    file_id: Option<i64>,
    path: Option<String>,
    torrent_id: Option<i64>,
    index: Option<u32>,
    start_s: Option<f64>,
) -> Result<WatchState, IpcError> {
    lock.require_unlocked()?;
    let target = match (file_id, path, torrent_id) {
        (Some(id), None, None) => watch::Target::File(id),
        (None, Some(path), None) => watch::Target::Path(path.into()),
        (None, None, Some(id)) => watch::Target::Arriving(id, index),
        _ => return Err(IpcError::new("invalid_args", "one file, please")),
    };
    watching.start(&app, &db, target, start_s).await
}

#[tauri::command]
pub async fn player_state(
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
) -> Result<Option<WatchState>, IpcError> {
    lock.require_unlocked()?;
    Ok(watching.state().await)
}

#[tauri::command]
pub async fn player_do(
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    action: PlayerAction,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    watching.act(action).await
}

/// Subtitles for what plays, from anywhere on this computer (F44).
#[tauri::command]
pub async fn player_add_subtitles(
    app: AppHandle,
    db: State<'_, Db>,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    files: Vec<library::NewSubtitle>,
) -> Result<watch::AddedHere, IpcError> {
    lock.require_unlocked()?;
    watching.add_subtitles(&app, &db, files).await
}

/// `paths`: from `player_add_subtitles`. No file is deleted.
#[tauri::command]
pub async fn player_drop_subtitles(
    db: State<'_, Db>,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    paths: Vec<String>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    watching.drop_subtitles(&db, paths).await
}

/// Every line of the subtitles that are shown (F44).
#[tauri::command]
pub async fn player_lines(
    app: AppHandle,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
) -> Result<watch::Lines, IpcError> {
    lock.require_unlocked()?;
    watching.lines(&app).await
}

/// The subtitles that are shown go to the voices they belong to. A few seconds.
#[tauri::command]
pub async fn player_fit_subtitles(
    app: AppHandle,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
) -> Result<watch::Fitted, IpcError> {
    lock.require_unlocked()?;
    watching.fit_subtitles(&app).await
}

/// Allowed while locked: it only closes something.
#[tauri::command]
pub async fn player_stop(app: AppHandle, watching: State<'_, Watching>) -> Result<(), IpcError> {
    watching.stop(&app).await;
    Ok(())
}

/// The picture of the moment, saved and copied (F45).
#[tauri::command]
pub async fn capture_still(
    app: AppHandle,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
) -> Result<Capture, IpcError> {
    lock.require_unlocked()?;
    watching.still(&app).await
}

/// A clip or a GIF of what plays (F45).
#[tauri::command]
pub async fn capture_clip(
    app: AppHandle,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    gif: bool,
    from_s: f64,
    to_s: f64,
) -> Result<Capture, IpcError> {
    lock.require_unlocked()?;
    let kind = if gif {
        CaptureKind::Gif
    } else {
        CaptureKind::Clip
    };
    watching.clip(&app, kind, from_s, to_s).await
}

#[tauri::command]
pub async fn captures_list(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    series_id: i64,
) -> Result<Vec<Capture>, IpcError> {
    lock.require_unlocked()?;
    player::captures_of(&db, series_id).await
}

#[tauri::command]
pub async fn capture_note(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    id: i64,
    note: String,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    player::set_capture_note(&db, id, &note).await
}

/// Its file goes to the recycle bin.
#[tauri::command]
pub async fn capture_remove(
    app: AppHandle,
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    watch::remove_capture(&app, &db, id).await
}

/// The video in a part of the window, or in all of it (F165).
#[tauri::command]
pub async fn player_place(
    app: AppHandle,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    part: Option<watch::Place>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    watching.place(&app, part).await
}

/// Picture in picture: the window becomes small and stays over the others (F123).
#[tauri::command]
pub async fn player_pip(
    app: AppHandle,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    on: bool,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    watching.set_pip(&app, on).await
}

#[tauri::command]
pub async fn player_audio_devices(
    app: AppHandle,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
) -> Result<Vec<watch::AudioDevice>, IpcError> {
    lock.require_unlocked()?;
    watching.audio_devices(&app).await
}

/// The video Windows opened with Enten. Answers once.
#[tauri::command]
pub fn player_opened_with(
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
) -> Result<Option<String>, IpcError> {
    lock.require_unlocked()?;
    Ok(watching.take_opened_with())
}

#[tauri::command]
pub async fn player_forget_opened(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    watch::forget_opened(&db).await
}

#[tauri::command]
pub async fn player_anime4k(
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    preset: watch::Preset,
) -> Result<watch::Applied, IpcError> {
    lock.require_unlocked()?;
    watching.anime4k(preset).await
}

#[tauri::command]
pub async fn skip_mark_set(
    db: State<'_, Db>,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    unit_id: i64,
    r#type: watch::MarkType,
    start_s: f64,
    end_s: f64,
) -> Result<Vec<watch::SkipMark>, IpcError> {
    lock.require_unlocked()?;
    watching
        .set_mark(&db, unit_id, r#type, start_s, end_s)
        .await
}

#[tauri::command]
pub async fn skip_mark_clear(
    db: State<'_, Db>,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    unit_id: i64,
    r#type: watch::MarkType,
) -> Result<Vec<watch::SkipMark>, IpcError> {
    lock.require_unlocked()?;
    watching.clear_mark(&db, unit_id, r#type).await
}

#[tauri::command]
pub async fn skip_mark_answer(
    db: State<'_, Db>,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    unit_id: i64,
    r#type: watch::MarkType,
    yes: Option<bool>,
) -> Result<Vec<watch::SkipMark>, IpcError> {
    lock.require_unlocked()?;
    watching.answer_mark(&db, unit_id, r#type, yes).await
}

/// F42: looks for the opening and the ending of what plays.
#[tauri::command]
pub async fn skip_marks_find(
    app: AppHandle,
    db: State<'_, Db>,
    watching: State<'_, Watching>,
    lock: State<'_, LockService>,
    private: bool,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    watching.find_marks(&app, &db, private).await
}

/// F124 *Open with*: the player for one series.
#[tauri::command]
pub async fn series_set_player(
    app: AppHandle,
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    id: i64,
    kind: Option<PlayerKind>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    player::set_for_series(&app, &db, id, kind).await
}

/// What `units_mark_upto` and `units_set_done` answer.
#[derive(serde::Serialize)]
pub struct Marked {
    changed: u64,
}

/// F163: this one and every earlier one of its kind are watched or read.
#[tauri::command]
pub async fn units_mark_upto(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    unit_id: i64,
) -> Result<Marked, IpcError> {
    lock.require_unlocked()?;
    let changed = library.mark_upto(&app, &db, unit_id).await?;
    Ok(Marked { changed })
}

/// D-79: how far along a series is, up or down.
#[tauri::command]
pub async fn units_set_done(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    series_id: i64,
    done: u32,
) -> Result<Marked, IpcError> {
    lock.require_unlocked()?;
    let changed = library.set_done(&app, &db, series_id, done).await?;
    Ok(Marked { changed })
}

/// An argument that may be `null` to take something away. As a plain argument, that is the same as leaving it out.
fn nullable<T: serde::de::DeserializeOwned>(
    request: &tauri::ipc::Request<'_>,
    name: &str,
) -> Result<Option<Option<T>>, IpcError> {
    let given = match request.body() {
        tauri::ipc::InvokeBody::Json(args) => args.get(name),
        tauri::ipc::InvokeBody::Raw(_) => None,
    };
    given
        .map(|given| serde_json::from_value(given.clone()))
        .transpose()
        .map_err(|e| IpcError::new("invalid_args", format!("{name}: {e}")))
}

/// F167, D-79: what the user says about a series. What is left out stays. Adds the series when it is not in the library.
#[tauri::command]
pub async fn library_set(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    request: tauri::ipc::Request<'_>,
    series_id: i64,
) -> Result<LibraryItem, IpcError> {
    lock.require_unlocked()?;
    let change = library::Change {
        status: nullable::<ListStatus>(&request, "status")?.flatten(),
        score: nullable(&request, "score")?,
        title: nullable(&request, "title")?,
        tags: nullable::<Vec<String>>(&request, "tags")?.flatten(),
        started_at: nullable(&request, "startedAt")?,
        completed_at: nullable(&request, "completedAt")?,
        finish_by: nullable(&request, "finishBy")?,
        note: nullable(&request, "note")?,
        repeats: nullable::<i64>(&request, "repeats")?.flatten(),
    };
    library.set(&app, &db, series_id, change).await
}

/// F71: one change for several series, all of them or none.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn library_set_many(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    series_ids: Vec<i64>,
    status: Option<ListStatus>,
    add_tags: Option<Vec<String>>,
    remove_tags: Option<Vec<String>>,
    favorite: Option<bool>,
    remove: Option<bool>,
) -> Result<Vec<LibraryItem>, IpcError> {
    lock.require_unlocked()?;
    let change = library::ManyChange {
        status,
        add_tags: add_tags.unwrap_or_default(),
        remove_tags: remove_tags.unwrap_or_default(),
        favorite,
        remove: remove.unwrap_or(false),
    };
    library.set_many(&app, &db, series_ids, change).await
}

/// F128: the user's own cover, or AniList's again.
#[tauri::command]
pub async fn series_cover_set(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    series_id: i64,
    image: Option<String>,
    color: Option<String>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library
        .set_cover(&app, &db, series_id, image.as_deref(), color)
        .await
}

#[tauri::command]
pub async fn library_export(
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    path: String,
    format: ListFormat,
    modes: Vec<Mode>,
) -> Result<ListExported, IpcError> {
    lock.require_unlocked()?;
    library.export(&db, &path, format, &modes).await
}

#[tauri::command]
pub async fn library_import_look(
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    path: String,
) -> Result<ListLook, IpcError> {
    lock.require_unlocked()?;
    library.look_at_list(&db, &path).await
}

#[tauri::command]
pub async fn library_import(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    path: String,
    replace: bool,
) -> Result<ListImported, IpcError> {
    lock.require_unlocked()?;
    library.import(&app, &db, &path, replace).await
}

#[tauri::command]
pub async fn series_merge(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    series_id: i64,
    series_ref: SeriesRef,
    start: Option<i64>,
) -> Result<Parted, IpcError> {
    lock.require_unlocked()?;
    library
        .merge(&app, &db, series_id, &series_ref, start)
        .await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)] // Tauri passes every state on its own.
pub async fn series_split(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    series_id: i64,
    series_ref: SeriesRef,
    first: i64,
    last: Option<i64>,
    start: Option<i64>,
) -> Result<Parted, IpcError> {
    lock.require_unlocked()?;
    let range = Range { first, last, start };
    library
        .split(&app, &db, series_id, &series_ref, range)
        .await
}

#[tauri::command]
pub async fn series_part_undo(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    part_id: i64,
) -> Result<Parted, IpcError> {
    lock.require_unlocked()?;
    library.undo_part(&app, &db, part_id).await
}

#[tauri::command]
pub async fn library_folders(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<library::LibraryFolder>, IpcError> {
    lock.require_unlocked()?;
    library.folders(&app, &db, mode).await
}

#[tauri::command]
pub async fn library_folder_add(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    path: String,
) -> Result<Vec<library::LibraryFolder>, IpcError> {
    lock.require_unlocked()?;
    library.add_folder(&app, &db, mode, path).await
}

#[tauri::command]
pub async fn library_info_clear(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
) -> Result<library::Cleared, IpcError> {
    lock.require_unlocked()?;
    library.clear_infos(&app, &db).await
}

#[tauri::command]
pub async fn library_rebuild(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.rebuild(&app, &db, mode).await
}

#[tauri::command]
pub async fn library_names_preview(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    store: State<'_, SettingsStore>,
    names: LibraryNames,
) -> Result<Vec<NamePreview>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    library::preview_names(&db, &names, hide18).await
}

#[tauri::command]
pub async fn tidy_list(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    series_ids: Option<Vec<i64>>,
) -> Result<library::TidyList, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    library
        .tidy_list(&app, &db, mode, series_ids.as_deref(), hide18)
        .await
}

#[tauri::command]
pub async fn tidy_run(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    file_ids: Vec<i64>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.tidy_run(&app, &db, file_ids).await
}

#[tauri::command]
pub async fn tidy_undo(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
) -> Result<library::Untidied, IpcError> {
    lock.require_unlocked()?;
    library.tidy_undo(&app, &db).await
}

#[tauri::command]
pub async fn library_folder_remove(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    path: String,
) -> Result<Vec<library::LibraryFolder>, IpcError> {
    lock.require_unlocked()?;
    library.remove_folder(&app, &db, mode, &path).await
}

/// The main folder of a mode. With `move` the files follow, and `enten:library-job` says how far they are.
#[tauri::command]
pub async fn library_folder_set(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    path: String,
    old: library::OldFolder,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.set_folder(&app, &db, mode, path, old).await
}

#[tauri::command]
pub async fn library_move(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    series_ids: Vec<i64>,
    to: String,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.move_series(&app, &db, series_ids, &to).await
}

/// What was dropped, by series. Nothing is changed.
#[tauri::command]
pub async fn library_add_look(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    paths: Vec<String>,
) -> Result<library::AddLook, IpcError> {
    lock.require_unlocked()?;
    library.add_look(&app, &db, mode, paths).await
}

#[tauri::command]
pub async fn library_add(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    groups: Vec<library::AddPick>,
    how: library::AddHow,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.add(&app, &db, mode, groups, how).await
}

#[tauri::command]
pub async fn library_job(
    library: State<'_, Library>,
    lock: State<'_, LockService>,
) -> Result<Option<library::LibraryJob>, IpcError> {
    lock.require_unlocked()?;
    Ok(library.job())
}

#[tauri::command]
pub async fn library_job_stop(
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.stop_job(&db).await
}

#[tauri::command]
pub async fn library_job_resume(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.resume_job(&app, &db).await
}

#[tauri::command]
pub async fn library_remove(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    series_id: i64,
    delete_files: bool,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.remove(&app, &db, series_id, delete_files).await
}

#[tauri::command]
pub async fn duplicates_list(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<library::Duplicate>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    library::duplicates(&db, mode, hide18).await
}

#[tauri::command]
pub async fn duplicates_clean(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    file_ids: Vec<i64>,
) -> Result<library::Cleaned, IpcError> {
    lock.require_unlocked()?;
    library.clean_duplicates(&app, &db, &file_ids).await
}

#[tauri::command]
pub async fn health_list(
    app: AppHandle,
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<library::Health, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    library.health(&app, &db, mode, hide18).await
}

/// Puts a special or another series after an episode, chapter or volume. No `after` takes it out again.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn placement_set(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    host_id: i64,
    unit_id: Option<i64>,
    guest_id: Option<i64>,
    after: Option<f64>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    let piece = match (unit_id, guest_id) {
        (Some(id), None) => library::Piece::Unit(id),
        (None, Some(id)) => library::Piece::Series(id),
        _ => return Err(IpcError::new("invalid_args", "a special or a series")),
    };
    library.place(&app, &db, host_id, piece, after).await
}

/// Every time something of a series was watched or read.
#[tauri::command]
pub async fn series_history(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    series_id: i64,
) -> Result<library::SeriesHistory, IpcError> {
    lock.require_unlocked()?;
    library::series_history(&db, series_id).await
}

#[tauri::command]
pub async fn space_list(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<library::SeenFiles>, IpcError> {
    lock.require_unlocked()?;
    library::space(&db, mode, store.get().await?.hide18()).await
}

/// The small pictures along the bar of the player. `None`: they are off, or this copy of Enten cannot make them.
#[tauri::command]
pub async fn frames_ask(
    app: AppHandle,
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    file_id: i64,
) -> Result<Option<library::BarFrames>, IpcError> {
    lock.require_unlocked()?;
    if !store.get().await?.library.seek_previews {
        return Ok(None);
    }
    library::frames_ask(&app, &db, file_id).await
}

#[tauri::command]
pub async fn queue_list(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
) -> Result<Vec<library::Queued>, IpcError> {
    lock.require_unlocked()?;
    library::queue_list(&db, store.get().await?.hide18()).await
}

/// The series that do not simply follow the spoiler shield of the settings (F46).
#[tauri::command]
pub async fn spoilers_list(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<library::SeriesShield>, IpcError> {
    lock.require_unlocked()?;
    library::series_shields(&db, mode).await
}

/// The spoiler shield of one series: on, off, or as in the settings.
#[tauri::command]
pub async fn series_set_spoilers(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    id: i64,
    shield: Option<bool>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.set_shield(&app, &db, id, shield).await
}

/// What episodes are: canon, mixed, filler or a recap (F27), or nothing any more.
#[tauri::command]
pub async fn units_set_marker(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    ids: Vec<i64>,
    marker: Option<library::Marker>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.mark_units(&app, &db, &ids, marker).await
}

/// Whether filler and recaps of one series are passed over: yes, no, or as in the settings.
#[tauri::command]
pub async fn series_set_skip(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    id: i64,
    skip: Option<bool>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.set_skip(&app, &db, id, skip).await
}

/// The last chapter an anime tells of its manga, from the page of either (F53). `None` forgets it.
#[tauri::command]
pub async fn series_link_set(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    id: i64,
    other: i64,
    covered_through: Option<f64>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library
        .set_link(&app, &db, id, other, covered_through)
        .await
}

/// Episodes into the play queue: at its end, or before all the others.
#[tauri::command]
pub async fn queue_add(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    unit_ids: Vec<i64>,
    first: bool,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.queue_add(&app, &db, &unit_ids, first).await
}

/// The whole queue in its new order. What is left out leaves it.
#[tauri::command]
pub async fn queue_set(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    unit_ids: Vec<i64>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    library.queue_set(&app, &db, &unit_ids, hide18).await
}

#[tauri::command]
pub async fn cleanup_list(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<library::Cleanup, IpcError> {
    lock.require_unlocked()?;
    library::cleanup_rules(&db, mode, store.get().await?.hide18()).await
}

/// What a rule would take now, before it is saved.
#[tauri::command]
pub async fn cleanup_look(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    series_id: Option<i64>,
    collection_id: Option<i64>,
    rule: library::CleanupRule,
) -> Result<library::CleanupLook, IpcError> {
    lock.require_unlocked()?;
    let scope = library::CleanupScope::of(series_id, collection_id)?;
    library::cleanup_look(&db, mode, store.get().await?.hide18(), scope, rule).await
}

/// No `rule` takes it away.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn cleanup_set(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    series_id: Option<i64>,
    collection_id: Option<i64>,
    rule: Option<library::CleanupRule>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    let scope = library::CleanupScope::of(series_id, collection_id)?;
    library.put_cleanup(&app, &db, mode, scope, rule).await
}

/// The weekly note was seen.
#[tauri::command]
pub async fn cleanup_told(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library::cleanup_told(&db, mode).await
}

#[tauri::command]
pub async fn health_check(
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.check_health(&db, mode).await
}

#[tauri::command]
pub async fn health_fine(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    file_ids: Vec<i64>,
    fine: bool,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.call_fine(&app, &db, &file_ids, fine).await
}

#[tauri::command]
pub async fn files_bin(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    file_ids: Vec<i64>,
) -> Result<library::Cleaned, IpcError> {
    lock.require_unlocked()?;
    library.bin_files(&app, &db, &file_ids).await
}

#[tauri::command]
pub async fn file_details(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    file_id: i64,
) -> Result<library::FileDetails, IpcError> {
    lock.require_unlocked()?;
    library::file_details(&db, file_id).await
}

/// `files`: with the language of each, as `es`.
#[tauri::command]
pub async fn subtitle_add(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    file_id: i64,
    files: Vec<library::NewSubtitle>,
) -> Result<library::AddedSubtitles, IpcError> {
    lock.require_unlocked()?;
    library.add_subtitles(&app, &db, file_id, files).await
}

#[tauri::command]
pub async fn duplicates_keep(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    unit_id: i64,
    keep: bool,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.keep_duplicates(&app, &db, unit_id, keep).await
}

/// What the user took out of the library, the last one first.
#[tauri::command]
pub async fn library_removed(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<library::RemovedSeries>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    library::removed_series(&db, mode, hide18).await
}

/// Puts a removed series back as it was.
#[tauri::command]
pub async fn library_restore(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    series_id: i64,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.restore(&app, &db, series_id).await
}

#[tauri::command]
pub async fn lost_list(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<library::LostFile>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    library.lost(&app, &db, mode, hide18).await
}

#[tauri::command]
pub async fn lost_restore(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    file_ids: Vec<i64>,
) -> Result<library::Restored, IpcError> {
    lock.require_unlocked()?;
    let max_active = max_active(&settings).await?;
    library.restore_lost(&app, &db, max_active, &file_ids).await
}

#[tauri::command]
pub async fn lost_forget(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    file_ids: Vec<i64>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.forget_lost(&app, &db, &file_ids).await
}

/// The heart, of a series or of someone behind it (F157).
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn favorite_set(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    kind: FavoriteKind,
    r#ref: i64,
    on: bool,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    match kind {
        FavoriteKind::Series => library.set_favorite(&app, &db, mode, r#ref, on).await,
        _ => {
            people::set_favorite(&db, mode, kind, r#ref, on).await?;
            library::emit_changed(&app, mode, &[]);
            Ok(())
        }
    }
}

/// Everyone of a mode the user has a heart for, each kind in the user's order.
#[tauri::command]
pub async fn people_favorites(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<Person>, IpcError> {
    lock.require_unlocked()?;
    people::favorites(&db, mode, store.get().await?.hide18()).await
}

/// The favorites of one kind, in the user's order: ids of series or of people.
#[tauri::command]
pub async fn favorites_list(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    kind: FavoriteKind,
) -> Result<Vec<i64>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    if kind == FavoriteKind::Series {
        return library::favorites(&db, mode, hide18).await;
    }
    let people = people::favorites(&db, mode, hide18).await?;
    Ok(people
        .into_iter()
        .filter(|one| one.kind.favorite() == kind)
        .map(|one| one.id)
        .collect())
}

/// `refs` in their new order. One it leaves out goes last.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn favorites_reorder(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    kind: FavoriteKind,
    refs: Vec<i64>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    match kind {
        FavoriteKind::Series => library.reorder_favorites(&app, &db, mode, refs).await,
        _ => {
            people::reorder(&db, mode, kind, &refs).await?;
            library::emit_changed(&app, mode, &[]);
            Ok(())
        }
    }
}

/// The series of the library that are one story (D-88), each with its parts in order. What AniList has not said yet is
/// asked for in the background, and `enten:library-changed` says when there is more.
#[tauri::command]
pub async fn franchise_groups(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<library::Franchise>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = store.get().await?.hide18();
    let groups = library::franchises(&db, mode, hide18).await?;
    library.fill_stories(&app, &db, mode);
    Ok(groups)
}

/// Takes a series out of its group or puts it back, or gives its story the user's own order.
#[tauri::command]
pub async fn franchise_set(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    series_id: i64,
    apart: Option<bool>,
    request: tauri::ipc::Request<'_>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    let change = library::StoryChange {
        apart,
        order: nullable(&request, "order")?,
    };
    library.set_story(&app, &db, series_id, change).await
}

/// The categories of a mode (D-88), in the order of the tabs.
#[tauri::command]
pub async fn categories_list(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<library::Category>, IpcError> {
    lock.require_unlocked()?;
    library::categories(&db, mode, store.get().await?.hide18()).await
}

/// Makes a category, or changes one when it has an `id`.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn category_save(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    id: Option<i64>,
    mode: Mode,
    name: String,
    sort: Option<String>,
    takes_new: Option<bool>,
    hidden: Option<bool>,
) -> Result<library::Category, IpcError> {
    lock.require_unlocked()?;
    let change = library::CategoryChange {
        name,
        sort,
        takes_new,
        hidden,
    };
    library.save_category(&app, &db, id, mode, change).await
}

#[tauri::command]
pub async fn hidden_status(
    db: State<'_, Db>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<library::HiddenStatus, IpcError> {
    lock.require_unlocked()?;
    let passkey = lock.asks_hello(&settings).await?;
    library::hidden_status(&db, &lock, mode, passkey).await
}

/// No `pin`: Windows Hello asks.
#[tauri::command]
pub async fn hidden_show(
    app: AppHandle,
    db: State<'_, Db>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    pin: Option<String>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    lock.reveal(&app, &settings, pin.as_deref()).await?;
    library::settle_hidden_now(&app, &db, &lock).await
}

#[tauri::command]
pub async fn hidden_hide(
    app: AppHandle,
    db: State<'_, Db>,
    lock: State<'_, LockService>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    lock.conceal();
    library::settle_hidden_now(&app, &db, &lock).await
}

/// Its series stay in the library.
#[tauri::command]
pub async fn category_remove(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    id: i64,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.remove_category(&app, &db, id).await
}

#[tauri::command]
pub async fn categories_reorder(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    ids: Vec<i64>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.reorder_categories(&app, &db, mode, ids).await
}

/// Puts series in a category or takes them out: all of them, or none.
#[tauri::command]
pub async fn category_put(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    id: i64,
    series_ids: Vec<i64>,
    on: bool,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.put_in_category(&app, &db, id, series_ids, on).await
}

/// The user's own order of a category.
#[tauri::command]
pub async fn category_arrange(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    id: i64,
    series_ids: Vec<i64>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.arrange_category(&app, &db, id, series_ids).await
}

/// Plan to Watch / Read (F67) in its new order. A series it leaves out goes last.
#[tauri::command]
pub async fn plan_reorder(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    series_ids: Vec<i64>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.reorder_plan(&app, &db, mode, series_ids).await
}

/// The priority star of a planned series.
#[tauri::command]
pub async fn plan_star(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    series_id: i64,
    starred: bool,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    library.star(&app, &db, series_id, starred).await
}

/// *Pick series*. The pick is remembered for the names of these files.
#[tauri::command]
pub async fn library_match(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    file_ids: Vec<i64>,
    series_ref: SeriesRef,
) -> Result<Matched, IpcError> {
    lock.require_unlocked()?;
    library.pick(&app, &db, mode, &file_ids, &series_ref).await
}

/// *Not a series*, or back among the files that need one. Returns how many files went along.
#[tauri::command]
pub async fn library_leave_out(
    app: AppHandle,
    db: State<'_, Db>,
    library: State<'_, Library>,
    lock: State<'_, LockService>,
    mode: Mode,
    file_ids: Vec<i64>,
    out: bool,
) -> Result<usize, IpcError> {
    lock.require_unlocked()?;
    library.leave_out(&app, &db, mode, &file_ids, out).await
}

#[tauri::command]
pub async fn safety_events(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    torrent_id: Option<i64>,
    limit: Option<u32>,
) -> Result<Vec<SafetyEvent>, IpcError> {
    lock.require_unlocked()?;
    safety::list_events(&db, torrent_id, limit.unwrap_or(100)).await
}

#[tauri::command]
pub async fn home_list_blocks(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<HomeBlock>, IpcError> {
    lock.require_unlocked()?;
    home::list_blocks(&db, mode).await
}

#[tauri::command]
pub async fn home_save_layout(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
    blocks: Vec<HomeBlock>,
) -> Result<Vec<HomeBlock>, IpcError> {
    lock.require_unlocked()?;
    home::save_layout(&db, mode, blocks).await
}

#[tauri::command]
pub async fn home_reset_layout(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<HomeBlock>, IpcError> {
    lock.require_unlocked()?;
    home::reset_layout(&db, mode).await
}

#[tauri::command]
pub async fn home_block_data(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    block_id: String,
    refresh: Option<bool>,
) -> Result<HomeBlockPayload, IpcError> {
    lock.require_unlocked()?;
    let allowed = allowed(&store).await?;
    let refresh = refresh.unwrap_or(false);
    home::block_data(&db, mode, block_id, refresh, &engine, allowed).await
}

/// The section builder (F68): a preview of every local section, and the genres and series to pick from.
#[tauri::command]
pub async fn home_builder(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<HomeBuilder, IpcError> {
    lock.require_unlocked()?;
    home::builder(&db, mode, allowed(&store).await?).await
}

/// F161: at most one pick for each length.
#[tauri::command]
pub async fn home_tonight(
    db: State<'_, Db>,
    store: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<TonightPick>, IpcError> {
    lock.require_unlocked()?;
    home::tonight(&db, mode, store.get().await?.hide18()).await
}

/// What Home may show, by the settings of the moment.
async fn allowed(store: &SettingsStore) -> Result<Allowed, IpcError> {
    let settings = store.get().await?;
    Ok(Allowed {
        hide18: settings.hide18(),
        frames: settings.home.continue_frames,
    })
}

#[derive(serde::Serialize)]
pub struct OkTrue {
    pub ok: bool,
}

/// `downloads.maxActive`, which every change to the queue needs.
async fn max_active(settings: &SettingsStore) -> Result<u32, IpcError> {
    Ok(settings.get().await?.downloads.max_active.get())
}

fn app_data(app: &AppHandle) -> Result<PathBuf, IpcError> {
    app.path()
        .app_data_dir()
        .map_err(|e| IpcError::new("backup_io", e.to_string()))
}
