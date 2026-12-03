pub mod backup;
pub mod commands;
pub mod db;
pub mod error;
pub mod keychain;
pub mod parse;
pub mod settings;

use std::path::{Path, PathBuf};

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init());

    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .invoke_handler(tauri::generate_handler![
            commands::settings_get,
            commands::settings_set,
            commands::backup_export,
            commands::backup_import,
            commands::parse_title,
        ])
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            backup::apply_pending_on_launch(&dir)?;
            let db = tauri::async_runtime::block_on(db::open(&dir.join("enten.db")))?;
            app.manage(db);
            let settings = settings::SettingsStore::new(
                dir.join("settings.json"),
                settings::Folders {
                    anime: default_media_folder(app.path().video_dir(), &dir, "Enten"),
                    manga: default_media_folder(app.path().document_dir(), &dir, "Enten Manga"),
                },
            );
            tauri::async_runtime::block_on(settings.get())?;
            app.manage(settings);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// Videos/Documents when the shell folder resolves, otherwise a directory under app data.
fn default_media_folder(resolved: tauri::Result<PathBuf>, app_data: &Path, leaf: &str) -> String {
    resolved
        .unwrap_or_else(|_| app_data.to_path_buf())
        .join(leaf)
        .to_string_lossy()
        .into_owned()
}
