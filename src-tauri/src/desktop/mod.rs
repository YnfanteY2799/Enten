//! Desktop integration (M06c): tray, close-to-tray, autostart, when-done, clipboard, shortcuts, media session.

pub mod autostart;
pub mod clipboard;
pub mod media_session;
pub mod open_with;
pub mod page;
pub mod shortcuts;
pub mod when_done;
mod words;

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, Window, WindowEvent, Wry};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::{Mutex as AsyncMutex, Notify};

use crate::db::Db;
use crate::engine::{DirectEngine, GAMES_SUPPORTED, GuardSays, TorrentEngine};
use crate::error::IpcError;
use crate::lock::{LockService, LockTrigger};
use crate::quiet;
use crate::series::people::follow::NewWork;
use crate::settings::{Desktop, GamingMode, SettingsStore, WhenDoneAction};

use self::words::Words;

const TRAY_ID: &str = "enten-main";

/// How a row of the menu is said in one language.
type Said = fn(&Words) -> &'static str;

/// Signalled when the tray menu has something new to say, or the countdown something new to look at.
static MENU_NEWS: Notify = Notify::const_new();

/// The speed, the VPN guard, Gaming mode or what the user chose is no longer what the tray menu says. The menu loop
/// writes it anew.
///
/// Trap: the loop does nothing until this is called. Whatever the menu shows has to call it where it changes.
pub fn menu_changed() {
    MENU_NEWS.notify_one();
}

/// The rows of the tray's "When downloads finish": menu id, label, what it does.
const WHEN_DONE_ROWS: [(&str, Said, WhenDoneAction); 4] = [
    ("when_none", |words| words.nothing, WhenDoneAction::None),
    ("when_sleep", |words| words.sleep, WhenDoneAction::Sleep),
    (
        "when_shutdown",
        |words| words.shut_down,
        WhenDoneAction::Shutdown,
    ),
    ("when_quit", |words| words.quit_enten, WhenDoneAction::Quit),
];

/// The rows of the tray's "Gaming mode".
const GAMING_ROWS: [(&str, Said, GamingMode); 3] = [
    ("gaming_off", |words| words.off, GamingMode::Off),
    ("gaming_on", |words| words.on, GamingMode::On),
    ("gaming_auto", |words| words.auto, GamingMode::Auto),
];

/// Live tray widgets + whether the OS accepted a tray icon.
pub struct DesktopService {
    /// Trap: whoever changes the tray holds this while the main thread does the work. The main thread must never wait for
    /// it, or both stand still for good.
    inner: Mutex<DesktopInner>,
    /// Whether `inner` has a tray, for the main thread.
    tray_on: AtomicBool,
    when_done: AsyncMutex<when_done::WhenDoneInner>,
    clipboard: Mutex<clipboard::ClipboardInner>,
    media: Mutex<media_session::MediaSessionInner>,
    shortcuts_registered: Mutex<bool>,
}

struct DesktopInner {
    tray_available: bool,
    tray: Option<AppTray>,
    when_done: WhenDoneAction,
    when_done_once: bool,
    gaming: GamingMode,
    /// `downloads.killSwitch` and a non-empty bind interface.
    guard_enabled: bool,
    /// The language of `settings.locale`.
    words: &'static Words,
}

/// The installed tray icon and the menu rows that change.
struct AppTray {
    icon: TrayIcon<Wry>,
    status: LiveRow,
    guard: LiveRow,
    pause: LiveRow,
    /// The rows that say the same for as long as the language stays.
    fixed: Vec<(MenuItem<Wry>, Said)>,
    when_menu: Submenu<Wry>,
    /// In the order of `WHEN_DONE_ROWS`.
    when_done: Vec<(WhenDoneAction, CheckMenuItem<Wry>)>,
    gaming_menu: Submenu<Wry>,
    /// What `gaming_menu` says: Gaming mode is on now.
    gaming_on: bool,
    /// In the order of `GAMING_ROWS`.
    gaming: Vec<(GamingMode, CheckMenuItem<Wry>)>,
}

/// A menu row and the text last written to it, so an unchanged tick skips `set_text`.
struct LiveRow {
    item: MenuItem<Wry>,
    text: String,
}

impl LiveRow {
    fn new(item: MenuItem<Wry>) -> Self {
        Self {
            item,
            text: String::new(),
        }
    }

    fn set(&mut self, text: &str) {
        if self.text != text && self.item.set_text(text).is_ok() {
            self.text = text.to_owned();
        }
    }
}

impl DesktopService {
    fn new() -> Self {
        Self {
            inner: Mutex::new(DesktopInner {
                tray_available: false,
                tray: None,
                when_done: WhenDoneAction::None,
                when_done_once: true,
                gaming: GamingMode::Off,
                guard_enabled: false,
                words: words::of("en"),
            }),
            tray_on: AtomicBool::new(false),
            when_done: AsyncMutex::new(when_done::WhenDoneInner::new()),
            clipboard: Mutex::new(clipboard::ClipboardInner::new()),
            media: Mutex::new(media_session::MediaSessionInner::new()),
            shortcuts_registered: Mutex::new(false),
        }
    }

    fn tray_available(&self) -> bool {
        self.inner.lock().map(|g| g.tray_available).unwrap_or(false)
    }

    /// Tray icon is currently installed (settings.tray on and build succeeded). Waits for nothing.
    fn tray_active(&self) -> bool {
        self.tray_on.load(Ordering::Relaxed)
    }

    fn note_when_done(&self, action: WhenDoneAction, once: bool) {
        if let Ok(mut guard) = self.inner.lock() {
            guard.when_done = action;
            guard.when_done_once = once;
            sync_when_checks(&guard, action);
        }
        menu_changed();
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

    fn words(&self) -> &'static Words {
        self.inner
            .lock()
            .map_or_else(|_| words::of("en"), |g| g.words)
    }

    /// Copies the fields the 1 Hz loop reads so it does not clone `Settings`.
    pub fn sync_prefs(&self, settings: &crate::settings::Settings) {
        if let Ok(mut guard) = self.inner.lock() {
            guard.when_done = settings.desktop.when_done;
            guard.when_done_once = settings.desktop.when_done_once;
            guard.gaming = settings.bandwidth_rules().gaming_mode;
            guard.guard_enabled = settings.downloads.guard_enabled();
            let words = words::of(&settings.locale);
            if !std::ptr::eq(guard.words, words) {
                guard.words = words;
                say_again(&guard);
            }
            sync_when_checks(&guard, settings.desktop.when_done);
            sync_gaming_checks(&guard);
        }
        menu_changed();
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
    clipboard::turned(clipboard_on);
    let (media_on, _) = media_session::media_controls_prefs(settings);
    media_session::sync_enabled(app, media_on);
    open_with::sync(settings);
}

/// Closes what plays, then Enten.
pub async fn quit(app: &AppHandle) {
    if let Some(watching) = app.try_state::<crate::player::watch::Watching>() {
        let stopped = watching.stop(app);
        // Never held up by a player that hangs.
        let _ = tokio::time::timeout(std::time::Duration::from_secs(4), stopped).await;
    }
    app.exit(0);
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
        // The video closes before the window it is in, and where it was is written down.
        if app
            .try_state::<crate::player::watch::Watching>()
            .is_some_and(|watching| watching.is_playing())
        {
            api.prevent_close();
            tauri::async_runtime::spawn(async move { quit(&app).await });
        }
        return;
    }
    api.prevent_close();
    tauri::async_runtime::spawn(async move {
        let Ok(settings) = app.state::<SettingsStore>().get().await else {
            quit(&app).await;
            return;
        };
        let desktop = &settings.desktop;
        let still_ok = app
            .try_state::<DesktopService>()
            .is_some_and(|s| s.tray_active());
        if !(desktop.tray && desktop.close_to_tray && still_ok) {
            quit(&app).await;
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
        page::settle(app);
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
    match build_tray(app, desktop, guard.gaming, guard.words) {
        Ok(tray) => {
            guard.tray_available = true;
            guard.tray = Some(tray);
            service.tray_on.store(true, Ordering::Relaxed);
            // A new menu says *Idle* until it is written.
            menu_changed();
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
    service.tray_on.store(false, Ordering::Relaxed);
    if let Some(tray) = guard.tray.take() {
        let _ = tray.icon.set_visible(false);
    }
    // tray_available stays true: the OS supported a tray; Settings can turn it back on.
}

fn build_tray(
    app: &AppHandle,
    desktop: &Desktop,
    gaming_mode: GamingMode,
    words: &'static Words,
) -> tauri::Result<AppTray> {
    let row = |id: &str, label: &str, enabled: bool| {
        MenuItem::with_id(app, id, label, enabled, None::<&str>)
    };
    let status = row("status", words.idle, false)?;
    let guard = row("guard", words.guard(GuardSays::Off), false)?;
    let pause = row("pause_all", words.pause_all, true)?;
    // ponytail: Following / calendar not built — one disabled row until M09 airing data exists.
    let airing = row("airing", words.airing_none, false)?;
    let open = row("open", words.open, true)?;
    let quit = row("quit", words.quit, true)?;

    let when_menu = Submenu::with_id(app, "when_done", words.when_done, true)?;
    let mut when_done = Vec::with_capacity(WHEN_DONE_ROWS.len());
    for (id, said, action) in WHEN_DONE_ROWS {
        let checked = desktop.when_done == action;
        let item = CheckMenuItem::with_id(app, id, said(words), true, checked, None::<&str>)?;
        when_menu.append(&item)?;
        when_done.push((action, item));
    }

    let gaming_menu = Submenu::with_id(app, "gaming", words.gaming(false), true)?;
    let mut gaming = Vec::with_capacity(GAMING_ROWS.len());
    for (id, said, mode) in GAMING_ROWS {
        let able = mode != GamingMode::Auto || GAMES_SUPPORTED;
        let checked = gaming_mode == mode;
        let item = CheckMenuItem::with_id(app, id, said(words), able, checked, None::<&str>)?;
        gaming_menu.append(&item)?;
        gaming.push((mode, item));
    }

    let menu = Menu::with_items(
        app,
        &[
            &status,
            &guard,
            &PredefinedMenuItem::separator(app)?,
            &pause,
            &gaming_menu,
            &when_menu,
            &PredefinedMenuItem::separator(app)?,
            &airing,
            &PredefinedMenuItem::separator(app)?,
            &open,
            &quit,
        ],
    )?;

    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or_else(|| tauri::Error::AssetNotFound("default window icon".into()))?;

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

    Ok(AppTray {
        icon: builder.build(app)?,
        status: LiveRow::new(status),
        guard: LiveRow::new(guard),
        pause: LiveRow::new(pause),
        fixed: vec![
            (airing, (|words| words.airing_none) as Said),
            (open, (|words| words.open) as Said),
            (quit, (|words| words.quit) as Said),
        ],
        when_menu,
        when_done,
        gaming_menu,
        gaming_on: false,
        gaming,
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
            let app = app.clone();
            tauri::async_runtime::spawn(async move { quit(&app).await });
        }
        "pause_all" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = toggle_pause_all(&app).await {
                    tracing::warn!(error = %e.message, "tray pause/resume all failed");
                }
            });
        }
        _ => {
            if let Some((.., action)) = WHEN_DONE_ROWS.into_iter().find(|row| row.0 == id) {
                set_when_done(app, action);
            } else if let Some((.., mode)) = GAMING_ROWS.into_iter().find(|row| row.0 == id) {
                set_gaming(app, mode);
            }
        }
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

fn set_gaming(app: &AppHandle, mode: GamingMode) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let patch = serde_json::json!({ "bandwidth": { "gamingMode": mode } });
        let settings = match app.state::<SettingsStore>().set(patch).await {
            Ok(settings) => settings,
            Err(e) => {
                tracing::warn!(error = %e.message, "the tray did not save Gaming mode");
                return;
            }
        };
        // The system has ticked the row by itself: this puts all three right.
        app.state::<DesktopService>().sync_prefs(&settings);
        let (engine, db) = (app.state::<TorrentEngine>(), app.state::<Db>());
        engine.power_now(&app, &db, &settings).await;
        refresh_menu(&app).await;
    });
}

/// Says the menu again in the language of `inner.words`. The rows that follow the downloads are left to the menu loop,
/// which writes them on its next turn.
fn say_again(inner: &DesktopInner) {
    let words = inner.words;
    let Some(tray) = &inner.tray else {
        return;
    };
    for (item, said) in &tray.fixed {
        let _ = item.set_text(said(words));
    }
    let _ = tray.when_menu.set_text(words.when_done);
    for ((_, item), (_, said, _)) in tray.when_done.iter().zip(WHEN_DONE_ROWS) {
        let _ = item.set_text(said(words));
    }
    let _ = tray.gaming_menu.set_text(words.gaming(tray.gaming_on));
    for ((_, item), (_, said, _)) in tray.gaming.iter().zip(GAMING_ROWS) {
        let _ = item.set_text(said(words));
    }
}

fn sync_gaming_checks(inner: &DesktopInner) {
    for (mode, item) in inner.tray.iter().flat_map(|tray| &tray.gaming) {
        let _ = item.set_checked(*mode == inner.gaming);
    }
}

fn sync_when_checks(inner: &DesktopInner, action: WhenDoneAction) {
    for (row, item) in inner.tray.iter().flat_map(|tray| &tray.when_done) {
        let _ = item.set_checked(*row == action);
    }
}

async fn hide_to_tray(app: &AppHandle, first_close: bool) {
    if let Some(watching) = app.try_state::<crate::player::watch::Watching>() {
        watching.pause();
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
        page::settle(app);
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
    let words = app
        .try_state::<DesktopService>()
        .map_or_else(|| words::of("en"), |service| service.words());
    let _ = app
        .notification()
        .builder()
        .title("Enten")
        .body(words.still_running)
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
///
/// Anyone can see it, so it does not name what is out of sight in the library.
pub async fn notify_finished(app: &AppHandle, name: &str, series_id: Option<i64>) {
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
    let (title, ready) = match settings.locale.as_str() {
        "es" => ("Descarga terminada", "Tienes una descarga lista"),
        _ => ("Download finished", "A download is ready"),
    };
    let named = may_name(&app.state::<Db>(), series_id, settings.hide18()).await;
    let body = if named { name } else { ready };
    let _ = app.notification().builder().title(title).body(body).show();
}

/// Someone who is followed has a new work (F149). Also while Enten is in front, where only one page says it. Locked, it
/// names nobody.
pub async fn notify_new_works(app: &AppHandle, news: &[NewWork]) {
    let Ok(settings) = app.state::<SettingsStore>().get().await else {
        return;
    };
    let is_open = crate::lock::library_events_allowed(app);
    let (title, body) = new_works_text(&settings.locale, news, is_open);
    let _ = app.notification().builder().title(title).body(body).show();
}

fn new_works_text(locale: &str, news: &[NewWork], is_open: bool) -> (String, String) {
    let es = locale == "es";
    let (title, hidden) = if es {
        ("Obra nueva", "Alguien a quien sigues tiene una obra nueva")
    } else {
        ("New work", "Someone you follow has a new work")
    };
    let body = match news {
        [one, rest @ ..] if is_open => {
            let more = match (rest.len(), es) {
                (0, _) => String::new(),
                (more, true) => format!(" y {more} más"),
                (more, false) => format!(" and {more} more"),
            };
            format!("{}: {}{more}", one.person, one.title)
        }
        _ => hidden.to_string(),
    };
    (title.to_string(), body)
}

/// Not of a series in a hidden category, nor of an adult one while those are hidden. When it cannot be told: no.
async fn may_name(db: &Db, series_id: Option<i64>, hide18: bool) -> bool {
    let Some(series_id) = series_id else {
        return true;
    };
    sqlx::query_scalar(
        "SELECT NOT EXISTS (SELECT 1 FROM series WHERE id = ?1 AND (id IN (SELECT series_id FROM veiled) \
           OR ?2 AND COALESCE(json_extract(metadata_json, '$.adult'), 0)))",
    )
    .bind(series_id)
    .bind(hide18)
    .fetch_one(&db.reader)
    .await
    .unwrap_or(false)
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

/// Writes the tray menu and follows the countdown, at most once a second.
///
/// Nothing in the menu changes by itself, so between two turns the loop waits until somebody says that something did
/// ([`menu_changed`]). While Enten rests in Gaming mode the speed is told every fifth second only, and so it is written.
fn start_menu_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(1));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        let mut written = app.state::<Db>().written();
        loop {
            interval.tick().await;
            // Before the reads: what is written while they run is news for the next turn.
            written.borrow_and_update();
            refresh_menu(&app).await;
            let next = when_done::tick(&app).await;
            let moment = async {
                match next {
                    when_done::Next::At(at) => tokio::time::sleep_until(at.into()).await,
                    _ => std::future::pending().await,
                }
            };
            tokio::select! {
                () = MENU_NEWS.notified() => {}
                _ = written.changed(), if next != when_done::Next::Nothing => {}
                () = moment => {}
            }
        }
    });
}

async fn refresh_menu(app: &AppHandle) {
    let Some(service) = app.try_state::<DesktopService>() else {
        return;
    };
    if !service.tray_active() {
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
    let guard_says = guard_says(app, service.guard_enabled()).await;
    let rate = format_rate(down_bps);

    let Ok(mut guard) = service.inner.lock() else {
        return;
    };
    let words = guard.words;
    if let Some(tray) = guard.tray.as_mut() {
        tray.status.set(&words.status(active, &rate));
        tray.guard.set(words.guard(guard_says));
        tray.pause.set(if active > 0 {
            words.pause_all
        } else {
            words.resume_all
        });
        let on = quiet::is_on();
        if tray.gaming_on != on && tray.gaming_menu.set_text(words.gaming(on)).is_ok() {
            tray.gaming_on = on;
        }
    }
}

async fn guard_says(app: &AppHandle, enabled: bool) -> GuardSays {
    let Some(engine) = app.try_state::<TorrentEngine>() else {
        return GuardSays::Off;
    };
    engine.guard_says(enabled).await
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_work_is_named_only_while_enten_is_open() {
        let work = |title: &str| NewWork {
            person: "Madhouse".into(),
            title: title.into(),
        };
        let news = [work("Umi"), work("Kawa"), work("Yama")];
        let text = |locale, many, open| super::new_works_text(locale, &news[..many], open).1;
        assert_eq!(text("en", 1, true), "Madhouse: Umi");
        assert_eq!(text("en", 3, true), "Madhouse: Umi and 2 more");
        assert_eq!(text("es", 2, true), "Madhouse: Umi y 1 más");
        for locale in ["en", "es"] {
            assert!(!text(locale, 3, false).contains("Madhouse"));
        }
    }

    #[test]
    fn closing_the_window_does_not_wait_for_the_tray() {
        let service = DesktopService::new();
        std::thread::scope(|scope| {
            // As while the speed is written into its menu.
            let _writing = service.inner.lock().unwrap();
            let (tell, told) = std::sync::mpsc::channel();
            let service = &service;
            scope.spawn(move || tell.send(service.tray_active()));
            assert_eq!(told.recv_timeout(Duration::from_secs(10)), Ok(false));
        });
    }

    #[tokio::test]
    async fn a_notification_does_not_name_what_is_out_of_sight() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(crate::db::Priority::User, |conn| {
            Box::pin(async move {
                for sql in [
                    "INSERT INTO series (id, mode, title_romaji, metadata_json, created_at, updated_at) VALUES \
                     (1, 'anime', 'Open', NULL, 0, 0), (2, 'anime', 'Adult', '{\"adult\":true}', 0, 0), (3, 'anime', 'Hidden', NULL, 0, 0)",
                    "INSERT INTO collections (id, mode, name, hidden, position, created_at) VALUES (1, 'anime', 'Mine', 1, 0, 0)",
                    "INSERT INTO collection_items (collection_id, series_id, position) VALUES (1, 3, 0)",
                    "INSERT INTO app_state (key, value, updated_at) VALUES ('veil', '1', 0)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        assert!(may_name(&db, None, true).await);
        assert!(may_name(&db, Some(1), true).await);
        assert!(!may_name(&db, Some(2), true).await);
        assert!(may_name(&db, Some(2), false).await);
        assert!(!may_name(&db, Some(3), false).await);
    }
}
