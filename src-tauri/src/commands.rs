use std::path::PathBuf;

use serde_json::Value;
use tauri::{AppHandle, Manager, State};

use crate::backup::{self, ExportResult, ImportResult};
use crate::db::Db;
use crate::error::IpcError;
use crate::parse::{self, ParsedRelease};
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
    store: State<'_, SettingsStore>,
    patch: Value,
) -> Result<Settings, IpcError> {
    store.set(patch).await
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
    // Remote URL add: for MVP treat as local path if it exists, else reject (architecture stub).
    let path = PathBuf::from(&url);
    if path.exists() {
        return engine
            .add_local_repo(&db, &url, confirm_unsigned.unwrap_or(false))
            .await;
    }
    Err(IpcError {
        code: "not_implemented".into(),
        message: "remote repo URL fetch lands with network catalogue support; use sources_add_local_repo for folders".into(),
        details: None,
    })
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
    _url: Option<String>,
) -> Result<Vec<Repo>, IpcError> {
    // ponytail: refresh is a re-list until remote fetch is wired.
    engine.repos_list(&db).await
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
    if !path.exists() {
        return Err(IpcError {
            code: "not_implemented".into(),
            message: "remote install not wired; pass a local repo folder path".into(),
            details: None,
        });
    }
    crate::sources::repo::install_plugin_from_local(&db, &path, &id).await?;
    engine
        .sources_list(&db, None)
        .await?
        .into_iter()
        .find(|s| s.id == id)
        .ok_or_else(|| IpcError {
            code: "not_found".into(),
            message: format!("source `{id}` missing after install"),
            details: None,
        })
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
