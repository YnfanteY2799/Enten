//! F98 — when downloads finish: arm, 60 s countdown, Cancel, then sleep / shutdown / quit.

use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::clock;
use crate::db::Db;
use crate::engine::{DirectEngine, TorrentEngine};
use crate::error::IpcError;
use crate::settings::{SettingsStore, WhenDoneAction};

use super::DesktopService;

const COUNTDOWN_SECS: u64 = 60;
const EVENT: &str = "enten:when-done";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhenDoneEvent {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub action: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ends_at: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cancelled: Option<bool>,
}

pub(super) struct WhenDoneInner {
    /// Armed countdown; `None` when idle or cancelled.
    pub active: Option<ActiveCountdown>,
    /// Must see a busy queue after arming before an idle queue can start the countdown.
    /// Otherwise "Sleep" with nothing downloading would fire immediately.
    pub seen_busy: bool,
}

pub(super) struct ActiveCountdown {
    pub action: WhenDoneAction,
    pub ends_at: Instant,
}

/// What the countdown waits for after a look.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Next {
    /// Nothing, until the user chooses what to do when downloads finish.
    Nothing,
    /// A download that begins or ends, which is a write to the database.
    Write,
    /// The same, or this moment: the countdown ends then, or a look that failed is tried again.
    At(Instant),
}

impl WhenDoneInner {
    pub fn new() -> Self {
        Self {
            active: None,
            seen_busy: false,
        }
    }
}

#[tauri::command]
pub async fn when_done_set(
    app: AppHandle,
    settings: State<'_, SettingsStore>,
    desktop: State<'_, DesktopService>,
    action: WhenDoneAction,
    once: bool,
) -> Result<crate::commands::OkTrue, IpcError> {
    settings
        .set(serde_json::json!({
            "desktop": {
                "whenDone": action,
                "whenDoneOnce": once,
            }
        }))
        .await?;
    desktop.note_when_done(action, once);
    // Re-arm: wait for a future busy→idle edge, don't fire on an already-empty queue.
    {
        let mut guard = desktop.when_done.lock().await;
        guard.seen_busy = false;
        if guard.active.take().is_some() {
            let _ = app.emit(
                EVENT,
                WhenDoneEvent {
                    action: None,
                    ends_at: None,
                    cancelled: Some(true),
                },
            );
        }
    }
    Ok(crate::commands::OkTrue { ok: true })
}

#[tauri::command]
pub async fn when_done_cancel(
    app: AppHandle,
    desktop: State<'_, DesktopService>,
) -> Result<crate::commands::OkTrue, IpcError> {
    cancel_countdown(&app, &desktop).await;
    // The loop waits for the end of a countdown that is gone.
    super::menu_changed();
    Ok(crate::commands::OkTrue { ok: true })
}

pub(super) async fn cancel_countdown(app: &AppHandle, desktop: &DesktopService) {
    let mut guard = desktop.when_done.lock().await;
    if guard.active.take().is_some() {
        let _ = app.emit(
            EVENT,
            WhenDoneEvent {
                action: None,
                ends_at: None,
                cancelled: Some(true),
            },
        );
    }
}

/// Tick from the shared desktop loop: start / cancel / fire the countdown. Returns what the next tick waits for.
pub(super) async fn tick(app: &AppHandle) -> Next {
    // The look failed: once more at the next turn of the loop.
    let again = Next::At(Instant::now());
    let Some(desktop) = app.try_state::<DesktopService>() else {
        return again;
    };
    let (action, once) = desktop.when_done_prefs();
    if action == WhenDoneAction::None {
        let mut guard = desktop.when_done.lock().await;
        guard.seen_busy = false;
        drop(guard);
        cancel_countdown(app, &desktop).await;
        return Next::Nothing;
    }

    let Some(db) = app.try_state::<Db>() else {
        return again;
    };
    let Some(engine) = app.try_state::<TorrentEngine>() else {
        return again;
    };

    let Some(direct) = app.try_state::<DirectEngine>() else {
        return again;
    };
    let (Ok(torrents), Ok(files)) = (engine.queue_busy(&db).await, direct.busy(&db).await) else {
        return again;
    };
    let busy = torrents || files;
    if busy {
        {
            let mut guard = desktop.when_done.lock().await;
            guard.seen_busy = true;
        }
        cancel_countdown(app, &desktop).await;
        return Next::Write;
    }

    let now = Instant::now();
    let mut guard = desktop.when_done.lock().await;
    if !guard.seen_busy {
        // Armed while idle (or never saw a download) — wait for work, then finish.
        return Next::Write;
    }
    match &guard.active {
        None => {
            let ends_at = now + Duration::from_secs(COUNTDOWN_SECS);
            guard.active = Some(ActiveCountdown { action, ends_at });
            let _ = app.emit(
                EVENT,
                WhenDoneEvent {
                    action: Some(action_label(action).into()),
                    ends_at: Some(unix_ms(ends_at)),
                    cancelled: None,
                },
            );
            Next::At(ends_at)
        }
        Some(active) if now >= active.ends_at => {
            let fire = active.action;
            guard.active = None;
            guard.seen_busy = false;
            drop(guard);
            execute(app, fire, once).await;
            Next::Write
        }
        Some(active) => Next::At(active.ends_at),
    }
}

async fn execute(app: &AppHandle, action: WhenDoneAction, once: bool) {
    // Stop seeding before sleep / shutdown so peers aren't cut mid-unchoke.
    if matches!(action, WhenDoneAction::Sleep | WhenDoneAction::Shutdown) {
        let _ = stop_seeding(app).await;
    }
    if once {
        if let Some(settings) = app.try_state::<SettingsStore>() {
            let _ = settings
                .set(serde_json::json!({ "desktop": { "whenDone": "none" } }))
                .await;
        }
        if let Some(desktop) = app.try_state::<DesktopService>() {
            desktop.note_when_done(WhenDoneAction::None, once);
        }
    }
    match action {
        WhenDoneAction::None => {}
        WhenDoneAction::Quit => {
            super::quit(app).await;
        }
        WhenDoneAction::Sleep => run_sleep(),
        WhenDoneAction::Shutdown => run_shutdown(),
    }
}

async fn stop_seeding(app: &AppHandle) -> Result<(), IpcError> {
    let engine = app.state::<TorrentEngine>();
    let db = app.state::<Db>();
    engine.pause_active(Some(app), &db).await?;
    Ok(())
}

fn action_label(action: WhenDoneAction) -> &'static str {
    match action {
        WhenDoneAction::None => "none",
        WhenDoneAction::Sleep => "sleep",
        WhenDoneAction::Shutdown => "shutdown",
        WhenDoneAction::Quit => "quit",
    }
}

fn unix_ms(at: Instant) -> u64 {
    let now = Instant::now();
    let delta = at.saturating_duration_since(now);
    (clock::since_epoch() + delta).as_millis() as u64
}

fn run_sleep() {
    #[cfg(windows)]
    {
        let _ = std::process::Command::new("rundll32.exe")
            .args(["powrprof.dll,SetSuspendState", "0,1,0"])
            .spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("pmset").arg("sleepnow").spawn();
    }
    #[cfg(target_os = "linux")]
    {
        let _ = std::process::Command::new("systemctl")
            .args(["suspend"])
            .spawn();
    }
}

fn run_shutdown() {
    #[cfg(windows)]
    {
        let _ = std::process::Command::new("shutdown")
            .args(["/s", "/t", "0"])
            .spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("osascript")
            .args(["-e", "tell application \"System Events\" to shut down"])
            .spawn();
    }
    #[cfg(target_os = "linux")]
    {
        let _ = std::process::Command::new("systemctl")
            .args(["poweroff"])
            .spawn();
    }
}
