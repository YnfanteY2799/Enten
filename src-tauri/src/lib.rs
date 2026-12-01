pub mod db;
pub mod error;
pub mod keychain;
pub mod settings;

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
                    anime: app
                        .path()
                        .video_dir()?
                        .join("Enten")
                        .to_string_lossy()
                        .into_owned(),
                    manga: app
                        .path()
                        .document_dir()?
                        .join("Enten Manga")
                        .to_string_lossy()
                        .into_owned(),
                },
            );
            tauri::async_runtime::block_on(settings.get())?;
            app.manage(settings);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
