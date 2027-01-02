//! What Enten leaves to the game while Gaming mode is on (F82).
//!
//! In two steps:
//! - **Quiet**, while Gaming mode is on: work that nobody waits for (source checks, backups, pictures, looking at files)
//!   waits until it is off.
//! - **Resting**, while it is on and Enten is not in use either: the process gives way to every other one, the page keeps
//!   less in memory, and what runs each second runs every fifth. The page stops drawing by itself (`GamingRest.tsx`).
//!
//! Trap: a video that plays in Enten is Enten in use, also behind the game or on the second screen. It never rests then.

use std::sync::LazyLock;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Manager};
use tokio::sync::watch;

use crate::player::watch::Watching;

static QUIET: LazyLock<watch::Sender<bool>> = LazyLock::new(|| watch::Sender::new(false));
static RESTING: AtomicBool = AtomicBool::new(false);

/// How many of the seconds a resting loop leaves out.
const EVERY: u32 = 5;

/// Gaming mode is on now.
pub fn is_on() -> bool {
    *QUIET.borrow()
}

/// Waits until Gaming mode is off. At once when it is.
pub async fn over() {
    until_off(QUIET.subscribe()).await;
}

async fn until_off(mut quiet: watch::Receiver<bool>) {
    // The sender lives as long as the app.
    let _ = quiet.wait_for(|on| !on).await;
}

/// For a loop that runs once a second: whether it may leave this one out.
///
/// Also while nobody sees the page (tray, minimized): nobody reads the numbers then. The tray menu and a download that
/// ends wait up to five seconds for it.
pub fn leaves_out(seconds: &mut u32) -> bool {
    *seconds = seconds.wrapping_add(1);
    let slow = RESTING.load(Ordering::Relaxed) || !crate::desktop::page::is_awake();
    slow && !seconds.is_multiple_of(EVERY)
}

/// Takes over what Gaming mode is now. The power loop calls this at every look.
pub fn settle(app: &AppHandle, gaming: bool) {
    if QUIET.send_if_modified(|on| std::mem::replace(on, gaming) != gaming) {
        // The tray menu says whether it is on.
        crate::desktop::menu_changed();
    }
    rest(app, gaming && !in_use(app));
}

/// Enten came to the front: it does not wait for the next look.
pub fn wake(app: &AppHandle) {
    rest(app, false);
}

fn in_use(app: &AppHandle) -> bool {
    let playing = app
        .try_state::<Watching>()
        .is_some_and(|watching| watching.is_playing());
    playing
        || app
            .get_webview_window("main")
            .is_some_and(|window| window.is_focused().unwrap_or(false))
}

fn rest(app: &AppHandle, on: bool) {
    if RESTING.swap(on, Ordering::Relaxed) == on {
        return;
    }
    #[cfg(windows)]
    {
        if let Err(e) = windows_only::give_way(on) {
            tracing::warn!(error = %e, on, "the priority of the app was not changed");
        }
        windows_only::keep_less(app, on);
    }
    #[cfg(not(windows))]
    let _ = app;
}

#[cfg(windows)]
mod windows_only {
    use tauri::{AppHandle, Manager};
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        ICoreWebView2_19, ICoreWebView2Controller,
    };
    use windows::Win32::System::Threading::{
        GetCurrentProcess, IDLE_PRIORITY_CLASS, MEMORY_PRIORITY_INFORMATION, MEMORY_PRIORITY_LOW,
        MEMORY_PRIORITY_NORMAL, NORMAL_PRIORITY_CLASS, PROCESS_POWER_THROTTLING_CURRENT_VERSION,
        PROCESS_POWER_THROTTLING_EXECUTION_SPEED, PROCESS_POWER_THROTTLING_STATE,
        ProcessMemoryPriority, ProcessPowerThrottling, SetPriorityClass, SetProcessInformation,
    };
    use windows::core::{Interface, Result};

    /// What the Task Manager calls *Efficiency mode*: the processor serves every other program first, on its slow cores
    /// where it has them. The memory of this process is also the first that Windows takes.
    pub fn give_way(on: bool) -> Result<()> {
        let speed = PROCESS_POWER_THROTTLING_STATE {
            Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
            // Nothing in the mask: Windows decides again.
            ControlMask: if on {
                PROCESS_POWER_THROTTLING_EXECUTION_SPEED
            } else {
                0
            },
            StateMask: if on {
                PROCESS_POWER_THROTTLING_EXECUTION_SPEED
            } else {
                0
            },
        };
        let memory = MEMORY_PRIORITY_INFORMATION {
            MemoryPriority: if on {
                MEMORY_PRIORITY_LOW
            } else {
                MEMORY_PRIORITY_NORMAL
            },
        };
        let class = if on {
            IDLE_PRIORITY_CLASS
        } else {
            NORMAL_PRIORITY_CLASS
        };
        // SAFETY: the handle of this process needs no closing, and each struct is passed with its own size.
        unsafe {
            let this = GetCurrentProcess();
            SetPriorityClass(this, class)?;
            SetProcessInformation(
                this,
                ProcessPowerThrottling,
                (&raw const speed).cast(),
                size_of_val(&speed) as u32,
            )?;
            SetProcessInformation(
                this,
                ProcessMemoryPriority,
                (&raw const memory).cast(),
                size_of_val(&memory) as u32,
            )
        }
    }

    pub fn keep_less(app: &AppHandle, on: bool) {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        let asked = window.with_webview(move |webview| {
            if let Err(e) = set_memory(&webview.controller(), on) {
                tracing::debug!(error = %e, "the page keeps its memory");
            }
        });
        if let Err(e) = asked {
            tracing::debug!(error = %e, "the page keeps its memory");
        }
    }

    fn set_memory(controller: &ICoreWebView2Controller, on: bool) -> Result<()> {
        let level = if on {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
        } else {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
        };
        // SAFETY: called on the thread of the window, where `with_webview` runs, with a live controller.
        unsafe {
            controller
                .CoreWebView2()?
                .cast::<ICoreWebView2_19>()?
                .SetMemoryUsageTargetLevel(level)
        }
    }

    #[cfg(test)]
    mod tests {
        use windows::Win32::System::Threading::GetPriorityClass;

        use super::*;

        #[test]
        fn gives_way_and_comes_back() {
            // SAFETY: no pointers.
            let class = || unsafe { GetPriorityClass(GetCurrentProcess()) };
            give_way(true).unwrap();
            assert_eq!(class(), IDLE_PRIORITY_CLASS.0);
            give_way(false).unwrap();
            assert_eq!(class(), NORMAL_PRIORITY_CLASS.0);
        }
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    #[tokio::test]
    async fn waits_until_it_is_off() {
        let quiet = watch::Sender::new(true);
        let mut waits = std::pin::pin!(until_off(quiet.subscribe()));
        let soon = Duration::from_millis(20);
        assert!(tokio::time::timeout(soon, &mut waits).await.is_err());
        quiet.send_replace(false);
        waits.await;
        // Off already: nothing to wait for.
        until_off(quiet.subscribe()).await;
    }

    #[test]
    fn leaves_nothing_out_while_it_does_not_rest() {
        let mut seconds = 0;
        assert!((0..10).all(|_| !leaves_out(&mut seconds)));
    }
}
