pub mod db;
pub mod error;
pub mod keychain;
pub mod settings;

use std::path::{Path, PathBuf};

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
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
