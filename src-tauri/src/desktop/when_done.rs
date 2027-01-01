//! F98 — when downloads finish: arm, 60 s countdown, Cancel, then sleep / shutdown / quit.

use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::clock;
use crate::db::Db;
use crate::engine::{DirectEngine, TorrentEngine};
use crate::error::IpcError;
use crate::lock::LockService;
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

/// What a look did to the countdown.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Turn {
    /// It began, and ends at this moment.
    Began(WhenDoneAction, Instant),
    /// It was running, and a download began again or the user chose *Nothing*.
    Stopped,
    /// It ran out: this is to be done now.
    Ended(WhenDoneAction),
}

impl WhenDoneInner {
    pub fn new() -> Self {
        Self {
            active: None,
            seen_busy: false,
        }
    }

    /// One look at the queue. Says what it did to the countdown, and what the next look waits for.
    fn look(&mut self, action: WhenDoneAction, busy: bool, now: Instant) -> (Option<Turn>, Next) {
        if action == WhenDoneAction::None {
            self.seen_busy = false;
            return (self.stop(), Next::Nothing);
        }
        if busy {
            self.seen_busy = true;
            return (self.stop(), Next::Write);
        }
        if !self.seen_busy {
            // Armed while idle (or never saw a download) — wait for work, then finish.
            return (None, Next::Write);
        }
        match &self.active {
            None => {
                let ends_at = now + Duration::from_secs(COUNTDOWN_SECS);
                self.active = Some(ActiveCountdown { action, ends_at });
                (Some(Turn::Began(action, ends_at)), Next::At(ends_at))
            }
            Some(active) if now >= active.ends_at => {
                let fire = active.action;
                self.active = None;
                self.seen_busy = false;
                (Some(Turn::Ended(fire)), Next::Write)
            }
            Some(active) => (None, Next::At(active.ends_at)),
        }
    }

    fn stop(&mut self) -> Option<Turn> {
        self.active.take().map(|_| Turn::Stopped)
    }

    /// The user said no to the countdown. What they chose stays: the next countdown begins when downloads have run
    /// and finished once more. True when one was running.
    ///
    /// Trap: without forgetting that downloads ran, the next look begins the countdown anew, and *Cancel* cancels
    /// nothing.
    fn cancel(&mut self) -> bool {
        self.seen_busy = false;
        self.active.take().is_some()
    }
}

#[tauri::command]
pub async fn when_done_set(
    app: AppHandle,
    settings: State<'_, SettingsStore>,
    desktop: State<'_, DesktopService>,
    lock: State<'_, LockService>,
    action: WhenDoneAction,
    once: bool,
) -> Result<crate::commands::OkTrue, IpcError> {
    lock.require_unlocked()?;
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
    if desktop.when_done.lock().await.cancel() {
        tell_cancelled(&app);
    }
    // The loop waits for the end of a countdown that is gone.
    super::menu_changed();
    Ok(crate::commands::OkTrue { ok: true })
}

fn tell_cancelled(app: &AppHandle) {
    let _ = app.emit(
        EVENT,
        WhenDoneEvent {
            action: None,
            ends_at: None,
            cancelled: Some(true),
        },
    );
}

/// Tick from the shared desktop loop: start / cancel / fire the countdown. Returns what the next tick waits for.
pub(super) async fn tick(app: &AppHandle) -> Next {
    // The look failed: once more at the next turn of the loop.
    let again = Next::At(Instant::now());
    let Some(desktop) = app.try_state::<DesktopService>() else {
        return again;
    };
    let (action, once) = desktop.when_done_prefs();
    // With nothing chosen the queue is not asked.
    let busy = if action == WhenDoneAction::None {
        false
    } else {
        let Some(db) = app.try_state::<Db>() else {
            return again;
        };
        let Some(engine) = app.try_state::<TorrentEngine>() else {
            return again;
        };
        let Some(direct) = app.try_state::<DirectEngine>() else {
            return again;
        };
        let (Ok(torrents), Ok(files)) = (engine.queue_busy(&db).await, direct.busy(&db).await)
        else {
            return again;
        };
        torrents || files
    };
    let now = Instant::now();
    let (turn, next) = desktop.when_done.lock().await.look(action, busy, now);
    match turn {
        Some(Turn::Began(action, ends_at)) => {
            let _ = app.emit(
                EVENT,
                WhenDoneEvent {
                    action: Some(action_label(action).into()),
                    ends_at: Some(unix_ms(ends_at)),
                    cancelled: None,
                },
            );
        }
        Some(Turn::Stopped) => tell_cancelled(app),
        Some(Turn::Ended(action)) => execute(app, action, once).await,
        None => {}
    }
    next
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

#[cfg(test)]
mod tests {
    use super::*;

    const QUIT: WhenDoneAction = WhenDoneAction::Quit;

    fn secs(start: Instant, secs: u64) -> Instant {
        start + Duration::from_secs(secs)
    }

    /// Armed, and a download ran and finished: the countdown has begun.
    fn counting(start: Instant) -> WhenDoneInner {
        let mut inner = WhenDoneInner::new();
        assert_eq!(inner.look(QUIT, true, start), (None, Next::Write));
        let ends = secs(start, COUNTDOWN_SECS);
        assert_eq!(
            inner.look(QUIT, false, start),
            (Some(Turn::Began(QUIT, ends)), Next::At(ends))
        );
        inner
    }

    #[test]
    fn the_countdown_begins_after_downloads_ran_and_ends_a_minute_later() {
        let start = Instant::now();
        let mut inner = WhenDoneInner::new();
        // Chosen while nothing downloads: nothing happens at once.
        assert_eq!(inner.look(QUIT, false, start), (None, Next::Write));

        let mut inner = counting(start);
        let ends = secs(start, COUNTDOWN_SECS);
        let almost = secs(start, COUNTDOWN_SECS - 1);
        assert_eq!(inner.look(QUIT, false, almost), (None, Next::At(ends)));
        assert_eq!(
            inner.look(QUIT, false, ends),
            (Some(Turn::Ended(QUIT)), Next::Write)
        );
        // Done once. Downloads have to run again before the next one.
        assert_eq!(
            inner.look(QUIT, false, secs(start, 90)),
            (None, Next::Write)
        );
    }

    #[test]
    fn cancel_stops_the_countdown_until_downloads_finish_again() {
        let start = Instant::now();
        let mut inner = counting(start);
        assert!(inner.cancel());
        // The queue is as empty as before, and no countdown begins.
        for later in [1, 30, 61, 600] {
            assert_eq!(
                inner.look(QUIT, false, secs(start, later)),
                (None, Next::Write),
                "{later} s after Cancel"
            );
        }
        // What was chosen stays: the next download ends in a countdown again.
        let again = secs(start, 700);
        assert_eq!(inner.look(QUIT, true, again), (None, Next::Write));
        let ends = secs(again, COUNTDOWN_SECS);
        assert_eq!(
            inner.look(QUIT, false, again),
            (Some(Turn::Began(QUIT, ends)), Next::At(ends))
        );
        // Nothing runs: there is nothing to cancel.
        assert!(!WhenDoneInner::new().cancel());
    }

    #[test]
    fn a_new_download_or_choosing_nothing_stops_the_countdown() {
        let start = Instant::now();
        let mut inner = counting(start);
        assert_eq!(
            inner.look(QUIT, true, secs(start, 5)),
            (Some(Turn::Stopped), Next::Write)
        );
        // It finished too: the minute begins again.
        let ends = secs(start, 10 + COUNTDOWN_SECS);
        assert_eq!(
            inner.look(QUIT, false, secs(start, 10)),
            (Some(Turn::Began(QUIT, ends)), Next::At(ends))
        );

        let nothing = WhenDoneAction::None;
        assert_eq!(
            inner.look(nothing, false, secs(start, 11)),
            (Some(Turn::Stopped), Next::Nothing)
        );
        // Chosen again later, with the queue still empty: it waits for a download.
        assert_eq!(
            inner.look(QUIT, false, secs(start, 12)),
            (None, Next::Write)
        );
    }

    #[test]
    fn the_countdown_does_what_was_chosen_when_it_began() {
        let start = Instant::now();
        let mut inner = counting(start);
        let sleep = WhenDoneAction::Sleep;
        assert_eq!(
            inner.look(sleep, false, secs(start, COUNTDOWN_SECS)),
            (Some(Turn::Ended(QUIT)), Next::Write)
        );
    }
}
