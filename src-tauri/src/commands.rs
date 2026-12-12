use std::path::PathBuf;

use serde_json::Value;
use tauri::{AppHandle, Manager, State};

use crate::backup::{self, ExportResult, ImportResult};
use crate::db::Db;
use crate::engine::{IntakeItem, Torrent, TorrentEngine, TorrentMetadata};
use crate::error::IpcError;
use crate::parse::{self, ParsedRelease};
use crate::safety::{self, ReleaseHints, SafetyEvent, SafetyReport};
use crate::settings::{Mode, Settings, SettingsStore};
use crate::sources::{
    Repo, SearchFilters, SearchHandle, Source, SourceEngine, TestResult,
};

#[tauri::command]
pub async fn settings_get(store: State<'_, SettingsStore>) -> Result<Settings, IpcError> {
    store.get().await
}

#[tauri::command]
pub async fn settings_set(
    app: AppHandle,
    store: State<'_, SettingsStore>,
    engine: State<'_, TorrentEngine>,
    db: State<'_, Db>,
    patch: Value,
) -> Result<Settings, IpcError> {
    let touches_intake = patch.get("intake").is_some();
    let touches_downloads = patch.get("downloads").is_some();
    let settings = store.set(patch).await?;
    // F3: restart the drop folder / re-sync handlers when intake settings change.
    if touches_intake {
        engine.apply_intake_settings(&app, &db, &settings);
    }
    if touches_downloads {
        engine
            .apply_downloads(Some(&app), &db, &settings.downloads)
            .await?;
    }
    Ok(settings)
}

#[tauri::command]
pub async fn backup_export(
    app: AppHandle,
    db: State<'_, Db>,
    path: String,
) -> Result<ExportResult, IpcError> {
    let settings_path = app_data(&app)?.join("settings.json");
    backup::export(&db, &settings_path, &PathBuf::from(path)).await
}

#[tauri::command]
pub async fn backup_import(
    app: AppHandle,
    path: String,
    confirm: bool,
) -> Result<ImportResult, IpcError> {
    backup::import(&app_data(&app)?, &PathBuf::from(path), confirm).await
}

#[tauri::command]
pub fn parse_title(title: String, mode: Mode) -> ParsedRelease {
    parse::parse(&title, mode)
}

#[tauri::command]
pub async fn repos_list(db: State<'_, Db>, engine: State<'_, SourceEngine>) -> Result<Vec<Repo>, IpcError> {
    engine.repos_list(&db).await
}

#[tauri::command]
pub async fn repos_add(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    url: String,
    confirm_unsigned: Option<bool>,
) -> Result<Repo, IpcError> {
    let confirm = confirm_unsigned.unwrap_or(false);
    let path = PathBuf::from(&url);
    if path.exists() {
        return engine.add_local_repo(&db, &url, confirm).await;
    }
    engine.add_remote_repo(&db, &url, confirm).await
}

#[tauri::command]
pub async fn repos_remove(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    url: String,
) -> Result<OkTrue, IpcError> {
    engine.repos_remove(&db, &url).await?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn repos_refresh(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    url: Option<String>,
) -> Result<Vec<Repo>, IpcError> {
    engine.refresh_repos(&db, url.as_deref()).await
}

#[tauri::command]
pub async fn sources_list(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    mode: Option<Mode>,
) -> Result<Vec<Source>, IpcError> {
    engine.sources_list(&db, mode).await
}

#[tauri::command]
pub async fn sources_add_feed(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    url: String,
    r#type: String,
    api_key: Option<String>,
    mode: Mode,
) -> Result<Source, IpcError> {
    engine.add_feed(&db, &url, &r#type, api_key, mode).await
}

#[tauri::command]
pub async fn sources_import_manifest(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    path: String,
    mode: Option<Mode>,
) -> Result<Source, IpcError> {
    engine.import_manifest(&db, &path, mode).await
}

#[tauri::command]
pub async fn sources_add_local_repo(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    path: String,
    confirm_unsigned: Option<bool>,
) -> Result<Repo, IpcError> {
    engine
        .add_local_repo(&db, &path, confirm_unsigned.unwrap_or(false))
        .await
}

#[tauri::command]
pub async fn sources_watch_local(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    path: String,
    enabled: bool,
) -> Result<OkTrue, IpcError> {
    engine.watch_local(&db, &path, enabled).await?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn sources_test(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    url: Option<String>,
    r#type: Option<String>,
    api_key: Option<String>,
    source_id: Option<String>,
) -> Result<TestResult, IpcError> {
    if let Some(id) = source_id {
        return engine.test_source(&db, &id).await;
    }
    let url = url.ok_or_else(|| IpcError {
        code: "invalid_args".into(),
        message: "sources_test needs sourceId or url+type".into(),
        details: None,
    })?;
    let type_ = r#type.ok_or_else(|| IpcError {
        code: "invalid_args".into(),
        message: "sources_test needs type for a feed URL".into(),
        details: None,
    })?;
    engine.test_url(&url, &type_, api_key).await
}

#[tauri::command]
pub async fn sources_install(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    repo_url: String,
    id: String,
) -> Result<Source, IpcError> {
    let path = PathBuf::from(&repo_url);
    if path.exists() {
        crate::sources::repo::install_plugin_from_local(&db, &path, &id).await?;
    } else {
        crate::sources::repo::install_plugin_from_remote(engine.http(), &db, &repo_url, &id).await?;
    }
    engine
        .get_source(&db, &id)
        .await
}

#[tauri::command]
pub async fn sources_remove(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    id: String,
) -> Result<OkTrue, IpcError> {
    engine.remove_source(&db, &id).await?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn sources_set_enabled(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    id: String,
    enabled: bool,
) -> Result<Source, IpcError> {
    engine.set_enabled(&db, &id, enabled).await
}

#[tauri::command]
pub async fn sources_reorder(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    mode: Mode,
    ids: Vec<String>,
) -> Result<Vec<Source>, IpcError> {
    engine.reorder(&db, mode, ids).await
}

#[tauri::command]
pub async fn sources_update_settings(
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    id: String,
    settings: Value,
) -> Result<Source, IpcError> {
    engine.update_settings(&db, &id, settings).await
}

#[tauri::command]
pub async fn search_query(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, SourceEngine>,
    mode: Mode,
    query: String,
    filters: Option<SearchFilters>,
) -> Result<SearchHandle, IpcError> {
    Ok(engine.search_query(
        app,
        db.inner().clone(),
        mode,
        query,
        filters.unwrap_or_default(),
    ))
}

#[tauri::command]
pub async fn search_cancel(
    engine: State<'_, SourceEngine>,
    handle: String,
) -> Result<OkTrue, IpcError> {
    engine.search_cancel(&handle)?;
    Ok(OkTrue { ok: true })
}

#[tauri::command]
pub async fn torrent_inspect(
    engine: State<'_, TorrentEngine>,
    magnet: Option<String>,
    torrent_path: Option<String>,
) -> Result<TorrentMetadata, IpcError> {
    engine.inspect(magnet, torrent_path).await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn torrent_add(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    magnet: Option<String>,
    torrent_path: Option<String>,
    file_indexes: Option<Vec<usize>>,
) -> Result<Torrent, IpcError> {
    let max_active = settings.get().await?.downloads.max_active.get();
    engine
        .add(
            Some(&app),
            &db,
            max_active,
            magnet,
            torrent_path,
            file_indexes,
        )
        .await
}

#[tauri::command]
pub async fn torrent_list(
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    mode: Option<Mode>,
) -> Result<Vec<Torrent>, IpcError> {
    engine.list(&db, mode).await
}

#[tauri::command]
pub async fn torrent_pause(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    id: i64,
) -> Result<Torrent, IpcError> {
    let max_active = settings.get().await?.downloads.max_active.get();
    engine.pause(Some(&app), &db, max_active, id).await
}

#[tauri::command]
pub async fn torrent_resume(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    id: i64,
) -> Result<Torrent, IpcError> {
    let max_active = settings.get().await?.downloads.max_active.get();
    engine.resume(Some(&app), &db, max_active, id).await
}

#[tauri::command]
pub async fn torrent_remove(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    id: i64,
    delete_files: bool,
) -> Result<OkTrue, IpcError> {
    let max_active = settings.get().await?.downloads.max_active.get();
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
    ids: Vec<i64>,
) -> Result<Vec<Torrent>, IpcError> {
    engine.reorder(Some(&app), &db, ids).await
}

#[tauri::command]
pub async fn torrent_set_files(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    id: i64,
    selected: Vec<usize>,
) -> Result<Torrent, IpcError> {
    engine.set_files(Some(&app), &db, id, selected).await
}

#[tauri::command]
pub async fn intake_list(
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
) -> Result<Vec<IntakeItem>, IpcError> {
    engine.intake_list(&db).await
}

#[tauri::command]
pub async fn intake_reject(
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    id: i64,
) -> Result<IntakeItem, IpcError> {
    engine.intake_reject(&db, id).await
}

#[tauri::command]
pub async fn intake_confirm(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    id: i64,
) -> Result<Torrent, IpcError> {
    let max_active = settings.get().await?.downloads.max_active.get();
    engine.intake_confirm(Some(&app), &db, max_active, id).await
}

#[tauri::command]
pub async fn safety_evaluate(
    hints: State<'_, ReleaseHints>,
    settings: State<'_, SettingsStore>,
    metadata: TorrentMetadata,
    mode: Mode,
) -> Result<SafetyReport, IpcError> {
    let level = settings.get().await?.safety.level;
    let trust = hints.get(&metadata.infohash);
    Ok(safety::evaluate(&metadata, mode, level, trust))
}

#[tauri::command]
pub async fn safety_scan(
    app: AppHandle,
    db: State<'_, Db>,
    engine: State<'_, TorrentEngine>,
    settings: State<'_, SettingsStore>,
    torrent_id: i64,
) -> Result<SafetyReport, IpcError> {
    let loaded = settings.get().await?;
    engine
        .scan_torrent(Some(&app), &db, torrent_id, loaded.mode, &loaded.safety)
        .await
}

#[tauri::command]
pub async fn safety_events(
    db: State<'_, Db>,
    torrent_id: Option<i64>,
    limit: Option<u32>,
) -> Result<Vec<SafetyEvent>, IpcError> {
    safety::list_events(&db, torrent_id, limit.unwrap_or(100)).await
}

#[derive(serde::Serialize)]
pub struct OkTrue {
    pub ok: bool,
}

fn app_data(app: &AppHandle) -> Result<PathBuf, IpcError> {
    app.path().app_data_dir().map_err(|e| IpcError {
        code: "backup_io".into(),
        message: e.to_string(),
        details: None,
    })
}
