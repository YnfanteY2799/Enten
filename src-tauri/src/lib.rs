pub mod backup;
pub mod clock;
pub mod commands;
pub mod db;
pub mod desktop;
pub mod drop_paths;
pub mod dropped;
pub mod engine;
pub mod error;
pub mod foryou;
pub mod home;
pub mod http_client;
pub mod keychain;
pub mod library;
pub mod lock;
pub mod lock_os;
mod logs;
pub mod parse;
pub mod percent;
pub mod platform;
pub mod player;
pub mod quiet;
pub mod reader;
pub mod rules;
pub mod safety;
pub mod saved_searches;
pub mod series;
pub mod settings;
pub mod sources;
mod start_failure;
pub mod trackers;

use std::path::{Path, PathBuf};

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init());

    #[cfg(desktop)]
    {
        builder = builder
            .plugin(
                tauri_plugin_autostart::Builder::new()
                    .args(["--hidden"])
                    .build(),
            )
            .plugin(tauri_plugin_global_shortcut::Builder::new().build());
    }

    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            desktop::show_main(app);
            if let Some(watching) = app.try_state::<player::watch::Watching>() {
                watching.opened_with(app, args.iter().skip(1).cloned());
            }
            // F3: a magnet / `.torrent` handed to a second instance lands in the inbox.
            if let (Some(engine), Some(db)) = (
                app.try_state::<engine::TorrentEngine>(),
                app.try_state::<db::Db>(),
            ) {
                engine.enqueue_cli_args(Some(app), db.inner(), &args);
            }
        }));
    }

    // F128: the user's own covers. Only the page of this app can ask under this scheme.
    builder = builder.register_asynchronous_uri_scheme_protocol(
        series::covers::SCHEME,
        |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            tauri::async_runtime::spawn(async move {
                responder.respond(series::covers::answer(&app, request.uri().path()).await);
            });
        },
    );

    // F8: the pages of the chapter that is open in the reader.
    builder = builder.register_asynchronous_uri_scheme_protocol(
        reader::sitting::SCHEME,
        |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            tauri::async_runtime::spawn(async move {
                responder.respond(reader::sitting::answer(&app, request.uri().path()).await);
            });
        },
    );

    builder
        .invoke_handler(tauri::generate_handler![
            commands::settings_get,
            commands::settings_set,
            commands::backup_export,
            commands::backup_import,
            commands::backup_list,
            commands::backup_trouble,
            commands::backup_now,
            commands::app_restart,
            commands::drop_file,
            commands::parse_title,
            commands::platform_info,
            commands::repos_list,
            commands::repos_preview,
            commands::repos_add,
            commands::repos_trust_key,
            commands::repos_remove,
            commands::repos_refresh,
            commands::repos_set_auto_update,
            commands::sources_export,
            commands::sources_export_save,
            commands::sources_import_read,
            commands::sources_import_apply,
            commands::sources_list,
            commands::sources_add_feed,
            commands::sources_import_manifest,
            commands::sources_add_local_repo,
            commands::sources_watch_local,
            commands::sources_test,
            commands::sources_check,
            commands::sources_health,
            commands::sources_get_prefs,
            commands::sources_permissions,
            commands::sources_set_prefs,
            commands::sources_try_search,
            commands::sources_available,
            commands::sources_install,
            commands::sources_update_all,
            commands::repos_check_updates,
            commands::sources_match_titles,
            commands::sources_move_titles,
            commands::sources_read_file,
            commands::sources_install_package,
            commands::sources_remove,
            commands::sources_set_enabled,
            commands::sources_set_key,
            commands::sources_reorder,
            commands::sources_update_settings,
            commands::search_query,
            commands::series_match,
            commands::series_match_pick,
            commands::series_match_forget,
            commands::series_by_genre,
            commands::series_season,
            commands::series_id_set,
            rules::commands::rules_list,
            rules::commands::rules_get,
            rules::commands::rules_save,
            rules::commands::rules_remove,
            rules::commands::rules_restore,
            rules::commands::rules_dry_run,
            rules::commands::search_signs,
            rules::commands::rules_run_now,
            rules::commands::rules_log,
            rules::commands::rules_answer,
            rules::commands::release_prefs_get,
            rules::commands::release_prefs_save,
            rules::commands::following_overview,
            rules::commands::following_seen,
            rules::commands::radar_list,
            rules::commands::calendar_list,
            rules::commands::calendar_found,
            rules::commands::release_delays,
            rules::commands::season_picks,
            rules::commands::season_pick_set,
            rules::commands::groups_followed,
            rules::commands::group_follow_set,
            rules::commands::people_follows,
            rules::commands::people_follow_set,
            commands::trackers_status,
            commands::trackers_set_main,
            commands::trackers_set_client_id,
            commands::trackers_map_update,
            commands::saved_searches_list,
            commands::saved_searches_add,
            commands::saved_searches_remove,
            commands::saved_searches_notify,
            commands::search_cancel,
            commands::torrent_inspect,
            commands::torrent_add,
            commands::torrent_list,
            commands::torrent_pause,
            commands::torrent_resume,
            commands::torrent_remove,
            commands::torrent_reorder,
            commands::torrent_set_files,
            commands::torrent_start_now,
            commands::torrent_set_options,
            commands::torrent_details,
            commands::downloads_pause_all,
            commands::downloads_resume_all,
            commands::downloads_pause_all_status,
            commands::direct_inspect,
            commands::direct_add,
            commands::direct_list,
            commands::direct_pause,
            commands::direct_resume,
            commands::direct_move_first,
            commands::direct_remove,
            commands::stalled_list,
            commands::stalled_keep,
            commands::stalled_swap,
            commands::qb_detect,
            commands::qb_scan,
            commands::qb_import,
            commands::intake_list,
            commands::intake_reject,
            commands::intake_confirm,
            commands::safety_evaluate,
            commands::safety_scan,
            commands::safety_known_list,
            commands::safety_known_remove,
            commands::safety_mark_bad,
            commands::safety_scanner,
            commands::share_create,
            commands::share_create_many,
            commands::share_cancel,
            commands::library_scan,
            commands::library_folders,
            commands::library_folder_add,
            commands::library_folder_remove,
            commands::library_info_clear,
            commands::library_rebuild,
            commands::library_names_preview,
            commands::library_add_look,
            commands::library_add,
            commands::tidy_list,
            commands::tidy_run,
            commands::tidy_undo,
            commands::library_folder_set,
            commands::library_move,
            commands::library_job,
            commands::library_job_stop,
            commands::library_job_resume,
            commands::library_unsorted,
            commands::library_match,
            commands::library_leave_out,
            commands::library_list,
            commands::library_set,
            commands::library_set_many,
            commands::series_cover_set,
            commands::library_export,
            commands::library_import_look,
            commands::library_import,
            commands::series_merge,
            commands::series_split,
            commands::series_part_undo,
            commands::library_remove,
            commands::duplicates_list,
            commands::duplicates_clean,
            commands::duplicates_keep,
            commands::health_list,
            commands::health_check,
            commands::space_list,
            commands::series_history,
            commands::frames_ask,
            commands::queue_list,
            commands::queue_add,
            commands::queue_set,
            commands::cleanup_list,
            commands::cleanup_look,
            commands::cleanup_set,
            commands::cleanup_told,
            commands::placement_set,
            commands::health_fine,
            commands::files_bin,
            commands::subtitle_add,
            commands::file_details,
            commands::lost_list,
            commands::library_removed,
            commands::library_restore,
            commands::spoilers_list,
            commands::series_set_spoilers,
            commands::units_set_marker,
            commands::series_set_skip,
            commands::series_link_set,
            commands::lost_restore,
            commands::lost_forget,
            commands::favorite_set,
            commands::favorites_list,
            commands::favorites_reorder,
            commands::franchise_groups,
            commands::franchise_set,
            commands::categories_list,
            commands::category_save,
            commands::hidden_status,
            commands::hidden_show,
            commands::hidden_hide,
            commands::category_remove,
            commands::categories_reorder,
            commands::category_put,
            commands::category_arrange,
            commands::plan_reorder,
            commands::plan_star,
            commands::series_open,
            commands::series_get,
            commands::series_credits,
            commands::people_list,
            commands::people_get,
            commands::people_favorites,
            commands::progress_set,
            commands::progress_set_many,
            commands::player_detect,
            commands::reader_detect,
            commands::reader_open,
            commands::reader_start,
            commands::reader_at,
            commands::reader_place,
            commands::reader_part,
            commands::reader_marks,
            commands::reader_mark,
            commands::reader_stop,
            commands::reader_set,
            commands::player_open,
            commands::player_start,
            commands::player_state,
            commands::player_do,
            commands::player_add_subtitles,
            commands::player_drop_subtitles,
            commands::player_lines,
            commands::player_fit_subtitles,
            commands::player_stop,
            commands::player_pip,
            commands::player_place,
            commands::capture_still,
            commands::capture_clip,
            commands::captures_list,
            commands::capture_note,
            commands::capture_remove,
            commands::player_audio_devices,
            commands::player_opened_with,
            commands::player_forget_opened,
            commands::player_anime4k,
            commands::skip_mark_set,
            commands::skip_mark_clear,
            commands::skip_mark_answer,
            commands::skip_marks_find,
            commands::series_set_player,
            commands::units_mark_upto,
            commands::units_set_done,
            commands::safety_events,
            commands::home_list_blocks,
            commands::home_save_layout,
            commands::home_reset_layout,
            commands::home_block_data,
            commands::home_builder,
            commands::home_tonight,
            foryou::commands::foryou_get,
            foryou::commands::reco_dismiss_set,
            foryou::commands::reco_dismiss_clear,
            commands::net_interfaces,
            commands::quarantine_folder,
            commands::net_guard_status,
            commands::net_check_run,
            commands::blocklist_list,
            commands::blocklist_add,
            commands::blocklist_remove,
            commands::blocklist_toggle,
            commands::blocklist_refresh,
            commands::blocklist_stats,
            commands::proxy_test,
            commands::proxy_set_password,
            commands::power_status,
            commands::disk_status,
            lock::lock_status,
            lock::lock_set_pin,
            lock::lock_change,
            lock::lock_disable,
            lock::lock_check,
            lock::lock_now,
            lock::lock_set_flags,
            lock::lock_os_verify,
            lock::lock_clear_bypass,
            desktop::desktop_status,
            desktop::autostart::desktop_set_autostart,
            desktop::shortcuts::desktop_register_shortcuts,
            desktop::when_done::when_done_set,
            desktop::when_done::when_done_cancel,
            desktop::clipboard::clipboard_watch,
            desktop::media_session::media_session_update,
        ])
        .setup(|app| start(app).map_err(|e| start_failure::tell(app, e.as_ref())))
        .on_window_event(|window, event| {
            lock_os::handle_window_event(window, event);
            desktop::handle_window_event(window, event);
            if matches!(event, tauri::WindowEvent::Focused(true)) {
                quiet::wake(window.app_handle());
            }
            // Minimized, brought back, or in front again.
            if matches!(
                event,
                tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Focused(true)
            ) {
                desktop::page::settle(window.app_handle());
            }
            if let tauri::WindowEvent::Resized(size) = event
                && let Some(watching) = window.try_state::<player::watch::Watching>()
            {
                watching.resized(size.width, size.height);
            }
        })
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                keep_totals(app);
            }
        });
}

/// Everything that must be there before the window can be used. What fails here is told to the user
/// ([`start_failure::tell`]): a release build has no console, and the app would close without a word.
fn start(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    logs::start(&dir);
    dropped::clear(&dir);
    backup::apply_pending_on_launch(&dir)?;
    if let Err(e) = tauri::async_runtime::block_on(backup::auto::before_update(&dir)) {
        tracing::warn!(error = %e.message, "the backup before the database changes failed");
    }
    let db = tauri::async_runtime::block_on(db::open(&dir.join("enten.db")))?;
    let settings = settings::SettingsStore::new(
        dir.join("settings.json"),
        settings::Folders {
            anime: default_media_folder(app.path().video_dir(), &dir, "Enten"),
            manga: default_media_folder(app.path().document_dir(), &dir, "Enten Manga"),
            more: Default::default(),
        },
    );
    let loaded = tauri::async_runtime::block_on(settings.get())?;
    let hints = safety::ReleaseHints::new();
    let engine = sources::SourceEngine::with_hints(hints.clone())
        .map_err(|e| std::io::Error::other(e.message))?;
    // F100: apply saved proxy to source HTTP before any fetch.
    let proxy_url = tauri::async_runtime::block_on(engine::TorrentEngine::http_proxy_url(&loaded));
    engine
        .apply_proxy(proxy_url.as_deref())
        .map_err(|e| std::io::Error::other(e.message))?;
    // F93: and the adapter that downloads are bound to.
    engine
        .http()
        .bind(engine::TorrentEngine::source_bind(&loaded))
        .map_err(|e| std::io::Error::other(e.message))?;
    engine.apply_defaults(&loaded.sources);
    engine.start_health_loop(app.handle().clone(), db.clone());
    let torrent_engine = tauri::async_runtime::block_on(engine::TorrentEngine::new(
        dir.clone(),
        &loaded,
        hints.clone(),
        &db,
    ))
    .map_err(|e| std::io::Error::other(e.message))?;
    tauri::async_runtime::block_on(torrent_engine.settle_sharing(&db, &loaded.downloads))
        .map_err(|e| std::io::Error::other(e.message))?;
    tauri::async_runtime::block_on(torrent_engine.reconcile(
        None,
        &db,
        loaded.downloads.max_active.get(),
    ))
    .map_err(|e| std::io::Error::other(e.message))?;
    // The session restored its torrents running: hold them now if the bound adapter is down.
    tauri::async_runtime::block_on(torrent_engine.guard_step(None, &db, &loaded));
    torrent_engine.start_network_loops(app.handle().clone(), db.clone());
    torrent_engine.start_intake(app.handle().clone(), db.clone(), &loaded);
    let direct_engine = engine::DirectEngine::new(dir.clone(), torrent_engine.clone());
    let lock =
        tauri::async_runtime::block_on(lock::LockService::open(dir.join("lock.json"), &settings))
            .map_err(|e| std::io::Error::other(e.message))?;
    tauri::async_runtime::block_on(library::follow_skip(&db, loaded.skips_filler()))
        .map_err(|e| std::io::Error::other(e.message))?;
    tauri::async_runtime::block_on(library::settle_hidden(&db, &lock))
        .map_err(|e| std::io::Error::other(e.message))?;
    app.manage(db.clone());
    app.manage(settings);
    app.manage(engine);
    app.manage(torrent_engine.clone());
    app.manage(direct_engine.clone());
    app.manage(hints);
    app.manage(lock);
    let matcher = series::SeriesMatcher::default();
    tauri::async_runtime::block_on(trackers::service::begin(
        &db,
        matcher.trackers(),
        loaded.trackers.main,
    ));
    app.manage(matcher);
    let pictures = series::pictures::Pictures::new(&dir);
    app.manage(pictures.clone());
    app.manage(library::Frames::new(&dir));
    let library = library::Library::default();
    app.manage(library.clone());
    if let Some(window) = app.get_webview_window("main") {
        drop_paths::listen(&window);
    }
    app.manage(player::Players::default());
    app.manage(reader::sitting::Reading::default());
    app.manage(backup::auto::Troubles::default());
    let watching = player::watch::Watching::default();
    app.manage(watching.clone());
    watching.install(app.handle());
    let rules = rules::Rules::default();
    app.manage(rules.clone());
    // These finish what the last run left in the Safety Check, and filing asks the state above for the
    // folders and the series.
    torrent_engine.start_stats_loop(app.handle().clone(), db.clone());
    direct_engine.start(app.handle().clone(), db.clone());
    library.start(app.handle().clone(), db.clone());
    pictures.start(app.handle().clone(), db.clone());
    rules.start(app.handle().clone(), db.clone());
    backup::auto::start(app.handle().clone(), db);
    lock_os::install(app.handle());
    desktop::install(app.handle());
    // F105: `--hidden` (autostart tray) starts with no window.
    if std::env::args().any(|a| a == "--hidden")
        && let Some(window) = app.get_webview_window("main")
    {
        let _ = window.hide();
        desktop::page::settle(app.handle());
    }
    Ok(())
}

/// The last write of how much was shared. Enten does not wait long for it.
fn keep_totals(app: &tauri::AppHandle) {
    let (Some(engine), Some(db)) = (
        app.try_state::<engine::TorrentEngine>(),
        app.try_state::<db::Db>(),
    ) else {
        return;
    };
    let closing =
        async { tokio::time::timeout(std::time::Duration::from_secs(2), engine.close(&db)).await };
    match tauri::async_runtime::block_on(closing) {
        Ok(Ok(())) => {}
        Ok(Err(e)) => tracing::warn!(error = %e.message, "keeping how much was shared failed"),
        Err(_) => tracing::warn!("keeping how much was shared took too long"),
    }
}

/// Videos/Documents when the shell folder resolves, otherwise a directory under app data.
fn default_media_folder(resolved: tauri::Result<PathBuf>, app_data: &Path, leaf: &str) -> String {
    resolved
        .unwrap_or_else(|_| app_data.to_path_buf())
        .join(leaf)
        .to_string_lossy()
        .into_owned()
}
