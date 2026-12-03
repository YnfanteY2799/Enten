use std::path::PathBuf;

use serde_json::Value;
use tauri::{AppHandle, Manager, State};

use crate::backup::{self, ExportResult, ImportResult};
use crate::db::Db;
use crate::error::IpcError;
use crate::parse::{self, ParsedRelease};
use crate::settings::{Mode, Settings, SettingsStore};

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

fn app_data(app: &AppHandle) -> Result<PathBuf, IpcError> {
    app.path().app_data_dir().map_err(|e| IpcError {
        code: "backup_io".into(),
        message: e.to_string(),
        details: None,
    })
}
