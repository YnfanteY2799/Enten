//! Whether the page is told that somebody can see it.
//!
//! Hiding or minimizing the window does not tell WebView2. Without this the page of a window in the tray goes on
//! drawing every frame, as if it were on screen. With it the page does what a browser tab in the background does: no
//! frames, and its timers run once a second at most.
//!
//! Trap: the page of the player counts down to the next episode and runs the sleep timer with timers of its own. So
//! while a video is open the page stays awake, also in a minimized window. Whatever plays from the tray later (M11)
//! has to be named here too.

use tauri::AppHandle;

/// Tells the page whether it is seen, when that is not what it was told last. Called wherever the window is hidden or
/// shown, and when a video opens or closes. Awake at once, asleep a little later.
pub fn settle(app: &AppHandle) {
    #[cfg(windows)]
    windows_only::settle(app);
    // macOS and Linux: their web views hear it from the window.
    #[cfg(not(windows))]
    let _ = app;
}

/// Whether the page draws and reads what it is sent. Where the web view hears it from the window, nobody tells Enten,
/// and the answer is yes.
pub fn is_awake() -> bool {
    #[cfg(windows)]
    return windows_only::AWAKE.load(std::sync::atomic::Ordering::Relaxed);
    #[cfg(not(windows))]
    true
}

#[cfg(windows)]
mod windows_only {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::Duration;

    use tauri::{AppHandle, Manager};

    use crate::player::watch::Watching;

    /// What the page was told last. A new window is on screen.
    pub(super) static AWAKE: AtomicBool = AtomicBool::new(true);

    /// The lock screen and the curtain come in with a fade as the window goes. A page that stops in the middle of it
    /// shows what is under them for a moment when the window comes back, so it gets the time to finish.
    const SLEEPS_AFTER: Duration = Duration::from_secs(5);

    pub fn settle(app: &AppHandle) {
        if wanted(app) {
            tell(app, true);
            return;
        }
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(SLEEPS_AFTER).await;
            // The window may be back by now.
            if !wanted(&app) {
                tell(&app, false);
            }
        });
    }

    fn wanted(app: &AppHandle) -> bool {
        let seen = app.get_webview_window("main").is_none_or(|window| {
            window.is_visible().unwrap_or(true) && !window.is_minimized().unwrap_or(false)
        });
        // ponytail: a paused video in the tray keeps the page awake as well, because a media key can start it again.
        // Following the pause of the player is the upgrade.
        seen || app
            .try_state::<Watching>()
            .is_some_and(|watching| watching.is_playing())
    }

    fn tell(app: &AppHandle, awake: bool) {
        if AWAKE.load(Ordering::Relaxed) == awake {
            return;
        }
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        let asked = window.with_webview(move |webview| {
            // SAFETY: called on the thread of the window, where `with_webview` runs, with a live controller.
            match unsafe { webview.controller().SetIsVisible(awake) } {
                Ok(()) => AWAKE.store(awake, Ordering::Relaxed),
                Err(e) => {
                    tracing::warn!(error = %e, awake, "the page was not told whether it is seen");
                }
            }
        });
        if let Err(e) = asked {
            tracing::warn!(error = %e, awake, "the page was not told whether it is seen");
        }
    }
}
