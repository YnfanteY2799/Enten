//! Desktop integration (M06c): tray, close-to-tray, autostart, when-done, clipboard, shortcuts, media session.

pub mod autostart;
pub mod clipboard;
pub mod media_session;
pub mod shortcuts;
pub mod when_done;

use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, Window, WindowEvent, Wry};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::Mutex as AsyncMutex;

use crate::db::Db;
use crate::engine::{DirectEngine, TorrentEngine};
use crate::error::IpcError;
use crate::lock::{LockService, LockTrigger};
use crate::settings::{Desktop, SettingsStore, WhenDoneAction};

const TRAY_ID: &str = "enten-main";

type AppMenuItem = MenuItem<Wry>;
type AppCheckItem = CheckMenuItem<Wry>;
type AppTray = TrayIcon<Wry>;

/// Live tray widgets + whether the OS accepted a tray icon.
pub struct DesktopService {
    inner: Mutex<DesktopInner>,
    when_done: AsyncMutex<when_done::WhenDoneInner>,
    clipboard: Mutex<clipboard::ClipboardInner>,
    media: Mutex<media_session::MediaSessionInner>,
    shortcuts_registered: Mutex<bool>,
}

struct DesktopInner {
    tray_available: bool,
    tray: Option<AppTray>,
    status: Option<AppMenuItem>,
    guard: Option<AppMenuItem>,
    pause: Option<AppMenuItem>,
    when_none: Option<AppCheckItem>,
    when_sleep: Option<AppCheckItem>,
    when_shutdown: Option<AppCheckItem>,
    when_quit: Option<AppCheckItem>,
    /// Last strings pushed to the tray, so an unchanged tick skips `set_text`.
    status_text: String,
    guard_text: String,
    pause_text: String,
    when_done: WhenDoneAction,
    when_done_once: bool,
    /// `downloads.killSwitch` and a non-empty bind interface.
    guard_enabled: bool,
}

impl DesktopService {
    fn new() -> Self {
        Self {
            inner: Mutex::new(DesktopInner {
                tray_available: false,
                tray: None,
                status: None,
                guard: None,
                pause: None,
                when_none: None,
                when_sleep: None,
                when_shutdown: None,
                when_quit: None,
                status_text: String::new(),
                guard_text: String::new(),
                pause_text: String::new(),
                when_done: WhenDoneAction::None,
                when_done_once: true,
                guard_enabled: false,
            }),
            when_done: AsyncMutex::new(when_done::WhenDoneInner::new()),
            clipboard: Mutex::new(clipboard::ClipboardInner::new()),
            media: Mutex::new(media_session::MediaSessionInner::new()),
            shortcuts_registered: Mutex::new(false),
        }
    }

    fn tray_available(&self) -> bool {
        self.inner.lock().map(|g| g.tray_available).unwrap_or(false)
    }

    /// Tray icon is currently installed (settings.tray on and build succeeded).
    fn tray_active(&self) -> bool {
        self.inner.lock().map(|g| g.tray.is_some()).unwrap_or(false)
    }

    fn note_when_done(&self, action: WhenDoneAction, once: bool) {
        if let Ok(mut guard) = self.inner.lock() {
            guard.when_done = action;
            guard.when_done_once = once;
            sync_when_checks(&guard, action);
        }
    }

    fn when_done_prefs(&self) -> (WhenDoneAction, bool) {
        self.inner
            .lock()
            .map(|g| (g.when_done, g.when_done_once))
            .unwrap_or((WhenDoneAction::None, true))
    }

    fn guard_enabled(&self) -> bool {
        self.inner.lock().map(|g| g.guard_enabled).unwrap_or(false)
    }

    fn tray_menu_open(&self) -> bool {
        self.inner
            .lock()
            .map(|g| g.status.is_some())
            .unwrap_or(false)
    }

    /// Copies the fields the 1 Hz loop reads so it does not clone `Settings`.
    pub fn sync_prefs(&self, settings: &crate::settings::Settings) {
        let enabled = settings.downloads.kill_switch
            && settings
                .downloads
                .bind_interface
                .as_ref()
                .is_some_and(|name| !name.is_empty());
        if let Ok(mut guard) = self.inner.lock() {
            guard.when_done = settings.desktop.when_done;
            guard.when_done_once = settings.desktop.when_done_once;
            guard.guard_enabled = enabled;
            sync_when_checks(&guard, settings.desktop.when_done);
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopStatus {
    pub tray: bool,
    pub tray_available: bool,
    pub autostart: bool,
    pub shortcuts: ShortcutStatus,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutStatus {
    pub show: String,
    pub pause_all: String,
    pub registered: bool,
}

/// Install tray (if settings allow), wire autostart / shortcuts / clipboard, start loops.
pub fn install(app: &AppHandle) {
    app.manage(DesktopService::new());
    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let Ok(settings) = app_handle.state::<SettingsStore>().get().await else {
            return;
        };
        if let Some(desktop) = app_handle.try_state::<DesktopService>() {
            desktop.sync_prefs(&settings);
        }
        apply_tray(&app_handle, &settings.desktop);
        autostart::sync_on_launch(&app_handle, settings.desktop.autostart);
        shortcuts::apply_from_settings(
            &app_handle,
            settings.desktop.shortcuts.enabled,
            &settings.desktop.shortcuts.show,
            &settings.desktop.shortcuts.pause_all,
        );
        clipboard::start_loop(app_handle.clone());
        start_menu_loop(app_handle);
    });
}

/// Re-apply tray presence after Settings → Desktop changes.
pub fn apply_tray(app: &AppHandle, desktop: &Desktop) {
    let Some(service) = app.try_state::<DesktopService>() else {
        return;
    };
    if desktop.tray {
        ensure_tray(app, &service, desktop);
    } else {
        remove_tray(&service);
    }
}

/// Apply desktop + intake.clipboard + player.mediaControls side effects after `settings_set`.
pub fn apply_settings_side_effects(app: &AppHandle, settings: &crate::settings::Settings) {
    apply_tray(app, &settings.desktop);
    shortcuts::apply_from_settings(
        app,
        settings.desktop.shortcuts.enabled,
        &settings.desktop.shortcuts.show,
        &settings.desktop.shortcuts.pause_all,
    );
    let clipboard_on = settings
        .intake
        .get("clipboard")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    if let Some(desktop) = app.try_state::<DesktopService>()
        && let Ok(mut guard) = desktop.clipboard.lock()
    {
        guard.enabled = clipboard_on;
    }
    let (media_on, _) = media_session::media_controls_prefs(settings);
    media_session::sync_enabled(app, media_on);
}

/// CloseRequested: hide to tray when enabled, else let the window close (quit).
pub fn handle_window_event(window: &Window, event: &WindowEvent) {
    let WindowEvent::CloseRequested { api, .. } = event else {
        return;
    };
    let app = window.app_handle().clone();
    let tray_ok = app
        .try_state::<DesktopService>()
        .is_some_and(|s| s.tray_active());
    if !tray_ok {
        return;
    }
    api.prevent_close();
    tauri::async_runtime::spawn(async move {
        let Ok(settings) = app.state::<SettingsStore>().get().await else {
            app.exit(0);
            return;
        };
        let desktop = &settings.desktop;
        let still_ok = app
            .try_state::<DesktopService>()
            .is_some_and(|s| s.tray_active());
        if !(desktop.tray && desktop.close_to_tray && still_ok) {
            app.exit(0);
            return;
        }
        hide_to_tray(&app, desktop.tray_first_close).await;
    });
}

/// Show + focus the main window (tray Open / left-click). Lock screen still applies if locked.
pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
pub async fn desktop_status(
    app: AppHandle,
    settings: State<'_, SettingsStore>,
    desktop: State<'_, DesktopService>,
) -> Result<DesktopStatus, IpcError> {
    Ok(status_of(&app, &desktop, &settings.get().await?.desktop))
}

/// What is saved, next to what the system really does.
fn status_of(app: &AppHandle, service: &DesktopService, saved: &Desktop) -> DesktopStatus {
    DesktopStatus {
        tray: saved.tray && service.tray_available(),
        tray_available: service.tray_available(),
        autostart: autostart_enabled(app),
        shortcuts: ShortcutStatus {
            show: saved.shortcuts.show.clone(),
            pause_all: saved.shortcuts.pause_all.clone(),
            registered: service
                .shortcuts_registered
                .lock()
                .map(|g| *g)
                .unwrap_or(false),
        },
    }
}

fn ensure_tray(app: &AppHandle, service: &DesktopService, desktop: &Desktop) {
    let Ok(mut guard) = service.inner.lock() else {
        return;
    };
    if guard.tray.is_some() {
        sync_when_checks(&guard, desktop.when_done);
        return;
    }
    match build_tray(app, desktop) {
        Ok(built) => {
            guard.tray_available = true;
            guard.status = Some(built.status);
            guard.guard = Some(built.guard);
            guard.pause = Some(built.pause);
            guard.when_none = Some(built.when_none);
            guard.when_sleep = Some(built.when_sleep);
            guard.when_shutdown = Some(built.when_shutdown);
            guard.when_quit = Some(built.when_quit);
            guard.tray = Some(built.tray);
            guard.status_text.clear();
            guard.guard_text.clear();
            guard.pause_text.clear();
        }
        Err(e) => {
            tracing::warn!(error = %e, "tray icon unavailable");
            guard.tray_available = false;
        }
    }
}

fn remove_tray(service: &DesktopService) {
    let Ok(mut guard) = service.inner.lock() else {
        return;
    };
    if let Some(tray) = guard.tray.take() {
        let _ = tray.set_visible(false);
    }
    guard.status = None;
    guard.guard = None;
    guard.pause = None;
    guard.when_none = None;
    guard.when_sleep = None;
    guard.when_shutdown = None;
    guard.when_quit = None;
    // tray_available stays true: the OS supported a tray; Settings can turn it back on.
}

struct BuiltTray {
    tray: AppTray,
    status: AppMenuItem,
    guard: AppMenuItem,
    pause: AppMenuItem,
    when_none: AppCheckItem,
    when_sleep: AppCheckItem,
    when_shutdown: AppCheckItem,
    when_quit: AppCheckItem,
}

fn build_tray(app: &AppHandle, desktop: &Desktop) -> Result<BuiltTray, String> {
    let status =
        MenuItem::with_id(app, "status", "Idle", false, None::<&str>).map_err(|e| e.to_string())?;
    let guard_item = MenuItem::with_id(app, "guard", "VPN guard · off", false, None::<&str>)
        .map_err(|e| e.to_string())?;
    let pause = MenuItem::with_id(app, "pause_all", "Pause all", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    // ponytail: Following / calendar not built — one disabled row until M09 airing data exists.
    let airing = MenuItem::with_id(app, "airing", "Airing today · none", false, None::<&str>)
        .map_err(|e| e.to_string())?;
    let open = MenuItem::with_id(app, "open", "Open Enten", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let quit =
        MenuItem::with_id(app, "quit", "Quit", true, None::<&str>).map_err(|e| e.to_string())?;

    let when_none = CheckMenuItem::with_id(
        app,
        "when_none",
        "Nothing",
        true,
        desktop.when_done == WhenDoneAction::None,
        None::<&str>,
    )
    .map_err(|e| e.to_string())?;
    let when_sleep = CheckMenuItem::with_id(
        app,
        "when_sleep",
        "Sleep",
        true,
        desktop.when_done == WhenDoneAction::Sleep,
        None::<&str>,
    )
    .map_err(|e| e.to_string())?;
    let when_shutdown = CheckMenuItem::with_id(
        app,
        "when_shutdown",
        "Shut down",
        true,
        desktop.when_done == WhenDoneAction::Shutdown,
        None::<&str>,
    )
    .map_err(|e| e.to_string())?;
    let when_quit = CheckMenuItem::with_id(
        app,
        "when_quit",
        "Quit Enten",
        true,
        desktop.when_done == WhenDoneAction::Quit,
        None::<&str>,
    )
    .map_err(|e| e.to_string())?;

    let when_done = Submenu::with_id_and_items(
        app,
        "when_done",
        "When downloads finish",
        true,
        &[&when_none, &when_sleep, &when_shutdown, &when_quit],
    )
    .map_err(|e| e.to_string())?;

    let sep1 = PredefinedMenuItem::separator(app).map_err(|e| e.to_string())?;
    let sep2 = PredefinedMenuItem::separator(app).map_err(|e| e.to_string())?;
    let sep3 = PredefinedMenuItem::separator(app).map_err(|e| e.to_string())?;

    let menu = Menu::with_items(
        app,
        &[
            &status,
            &guard_item,
            &sep1,
            &pause,
            &when_done,
            &sep2,
            &airing,
            &sep3,
            &open,
            &quit,
        ],
    )
    .map_err(|e| e.to_string())?;

    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or_else(|| "no default window icon for tray".to_string())?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .menu(&menu)
        .tooltip("Enten")
        .on_menu_event(|app, event| on_menu(app, event.id().as_ref()))
        .on_tray_icon_event(|tray, event| on_tray_click(tray.app_handle(), &event));

    // Windows / Linux: left-click opens; macOS: click opens the menu (default).
    #[cfg(not(target_os = "macos"))]
    {
        builder = builder.show_menu_on_left_click(false);
    }
    #[cfg(target_os = "macos")]
    {
        builder = builder.icon_as_template(true);
    }

    let tray = builder.build(app).map_err(|e| e.to_string())?;

    Ok(BuiltTray {
        tray,
        status,
        guard: guard_item,
        pause,
        when_none,
        when_sleep,
        when_shutdown,
        when_quit,
    })
}

fn on_tray_click(app: &AppHandle, event: &TrayIconEvent) {
    #[cfg(target_os = "macos")]
    {
        let _ = (app, event);
    }
    #[cfg(not(target_os = "macos"))]
    {
        if let TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        } = event
        {
            show_main(app);
        }
    }
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "open" => show_main(app),
        "quit" => {
            app.exit(0);
        }
        "pause_all" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = toggle_pause_all(&app).await {
                    tracing::warn!(error = %e.message, "tray pause/resume all failed");
                }
            });
        }
        "when_none" => set_when_done(app, WhenDoneAction::None),
        "when_sleep" => set_when_done(app, WhenDoneAction::Sleep),
        "when_shutdown" => set_when_done(app, WhenDoneAction::Shutdown),
        "when_quit" => set_when_done(app, WhenDoneAction::Quit),
        _ => {}
    }
}

fn set_when_done(app: &AppHandle, action: WhenDoneAction) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let Some(settings) = app.try_state::<SettingsStore>() else {
            return;
        };
        let once = settings
            .get()
            .await
            .map(|s| s.desktop.when_done_once)
            .unwrap_or(true);
        if let Err(e) = settings
            .set(serde_json::json!({
                "desktop": { "whenDone": action, "whenDoneOnce": once }
            }))
            .await
        {
            tracing::warn!(error = %e.message, "tray when-done save failed");
            return;
        }
        if let Some(service) = app.try_state::<DesktopService>() {
            service.note_when_done(action, once);
            // Same as when_done_set: wait for a busy→idle edge, don't fire on empty queue.
            let mut guard = service.when_done.lock().await;
            guard.seen_busy = false;
            let had_active = guard.active.take().is_some();
            drop(guard);
            if had_active {
                let _ = app.emit(
                    "enten:when-done",
                    when_done::WhenDoneEvent {
                        action: None,
                        ends_at: None,
                        cancelled: Some(true),
                    },
                );
            }
        }
    });
}

fn sync_when_checks(inner: &DesktopInner, action: WhenDoneAction) {
    let _ = inner
        .when_none
        .as_ref()
        .map(|i| i.set_checked(action == WhenDoneAction::None));
    let _ = inner
        .when_sleep
        .as_ref()
        .map(|i| i.set_checked(action == WhenDoneAction::Sleep));
    let _ = inner
        .when_shutdown
        .as_ref()
        .map(|i| i.set_checked(action == WhenDoneAction::Shutdown));
    let _ = inner
        .when_quit
        .as_ref()
        .map(|i| i.set_checked(action == WhenDoneAction::Quit));
}

async fn hide_to_tray(app: &AppHandle, first_close: bool) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    // lockOnMinimize also covers hide-to-tray (F97 / F33).
    if let (Some(lock), Some(settings)) = (
        app.try_state::<LockService>(),
        app.try_state::<SettingsStore>(),
    ) {
        let _ = lock
            .lock_on_trigger(app, &settings, LockTrigger::Minimize)
            .await;
    }
    if !first_close {
        return;
    }
    let _ = app
        .notification()
        .builder()
        .title("Enten")
        .body("Still running in the tray. Quit from the tray menu when you want to exit.")
        .show();
    let settings = app.state::<SettingsStore>();
    let _ = settings
        .set(serde_json::json!({ "desktop": { "trayFirstClose": false } }))
        .await;
}

/// A system notification that a download is ready (F82, `notifications.onDownloadFinished`).
///
/// Why: the page already says so while Enten is in front. The notification is for when it is not,
/// such as in the tray or behind a game.
pub async fn notify_finished(app: &AppHandle, name: &str) {
    let Ok(settings) = app.state::<SettingsStore>().get().await else {
        return;
    };
    if !settings.notify_on_finish() {
        return;
    }
    let in_front = app.get_webview_window("main").is_some_and(|window| {
        window.is_visible().unwrap_or(false) && window.is_focused().unwrap_or(false)
    });
    if in_front {
        return;
    }
    let title = match settings.locale.as_str() {
        "es" => "Descarga terminada",
        _ => "Download finished",
    };
    let _ = app.notification().builder().title(title).body(name).show();
}

pub(super) async fn toggle_pause_all(app: &AppHandle) -> Result<(), IpcError> {
    let engine = app.state::<TorrentEngine>();
    let db = app.state::<Db>();
    let settings = app.state::<SettingsStore>().get().await?;
    // With only direct downloads running, the torrent engine sees nothing to pause.
    if app.state::<DirectEngine>().rates().0 > 0 {
        engine.pause_all(Some(app), &db).await?;
    } else {
        engine
            .toggle_pause_all(Some(app), &db, settings.downloads.max_active.get())
            .await?;
    }
    refresh_menu(app).await;
    Ok(())
}

fn start_menu_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(1));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            interval.tick().await;
            refresh_menu(&app).await;
            when_done::tick(&app).await;
        }
    });
}

async fn refresh_menu(app: &AppHandle) {
    let Some(service) = app.try_state::<DesktopService>() else {
        return;
    };
    if !service.tray_menu_open() {
        return;
    }
    let (active, down_bps) = app
        .try_state::<TorrentEngine>()
        .map(|engine| engine.tray_rates())
        .unwrap_or((0, 0));
    let (direct_active, direct_bps) = app
        .try_state::<DirectEngine>()
        .map(|direct| direct.rates())
        .unwrap_or((0, 0));
    let (active, down_bps) = (active + direct_active, down_bps + direct_bps);
    let guard_text = guard_label(app, service.guard_enabled()).await;
    let status_text = if active == 0 {
        "Idle".to_string()
    } else {
        format!("{} · {} active", format_rate(down_bps), active)
    };
    let pause_text = if active > 0 {
        "Pause all"
    } else {
        "Resume all"
    };

    let Ok(mut guard) = service.inner.lock() else {
        return;
    };
    if label_changed(guard.status.as_ref(), &guard.status_text, &status_text) {
        guard.status_text = status_text;
    }
    if label_changed(guard.guard.as_ref(), &guard.guard_text, guard_text) {
        guard.guard_text = guard_text.to_string();
    }
    if label_changed(guard.pause.as_ref(), &guard.pause_text, pause_text) {
        guard.pause_text = pause_text.to_string();
    }
}

/// Writes `next` when the menu row exists and the text changed. The caller stores it after.
fn label_changed(item: Option<&AppMenuItem>, current: &str, next: &str) -> bool {
    let Some(item) = item else {
        return false;
    };
    if current == next {
        return false;
    }
    item.set_text(next).is_ok()
}

async fn guard_label(app: &AppHandle, enabled: bool) -> &'static str {
    let Some(engine) = app.try_state::<TorrentEngine>() else {
        return "VPN guard · off";
    };
    engine.guard_tray_label(enabled).await
}

fn format_rate(bps: u64) -> String {
    if bps < 1024 {
        return format!("{bps} B/s");
    }
    let kb = bps as f64 / 1024.0;
    if kb < 1024.0 {
        return format!("{kb:.0} KB/s");
    }
    format!("{:.1} MB/s", kb / 1024.0)
}

fn autostart_enabled(app: &AppHandle) -> bool {
    #[cfg(desktop)]
    {
        use tauri_plugin_autostart::ManagerExt;
        app.autolaunch().is_enabled().unwrap_or(false)
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        false
    }
}
