//! The window the video is drawn in: a child of Enten's window, under the page. The page is transparent while it is there.
//!
//! Trap: it must not have `WS_CLIPSIBLINGS`. Windows would then leave out what the page covers, which is all of it.

use tauri::window::Color;
use tauri::{AppHandle, Manager, WebviewWindow};
use windows_sys::Win32::Foundation::{HWND, RECT};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DestroyWindow, GetClientRect, HWND_BOTTOM, SW_HIDE, SW_SHOWNA, SWP_NOACTIVATE,
    SetWindowPos, ShowWindow, WS_CHILD, WS_CLIPCHILDREN, WS_VISIBLE,
};

use crate::error::IpcError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Surface(isize);

fn failed(e: impl std::fmt::Display) -> IpcError {
    IpcError::new("player_failed", format!("no window for the video: {e}"))
}

fn main_window(app: &AppHandle) -> Result<WebviewWindow, IpcError> {
    app.get_webview_window("main")
        .ok_or_else(|| failed("Enten has none"))
}

/// Windows belong to the thread that made them, and only the main one answers for them.
async fn on_main<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&AppHandle) -> T + Send + 'static,
) -> Result<T, IpcError> {
    let (tell, told) = tokio::sync::oneshot::channel();
    let own = app.clone();
    app.run_on_main_thread(move || {
        let _ = tell.send(work(&own));
    })
    .map_err(failed)?;
    told.await.map_err(failed)
}

fn size(parent: HWND) -> (i32, i32) {
    let mut area = RECT {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
    };
    // SAFETY: a place for the answer; a window that is gone leaves it as it is.
    unsafe { GetClientRect(parent, &mut area) };
    (area.right, area.bottom)
}

impl Surface {
    pub async fn open(app: &AppHandle) -> Result<Self, IpcError> {
        on_main(app, |app| {
            let window = main_window(app)?;
            let parent = window.hwnd().map_err(failed)?.0 as HWND;
            let (width, height) = size(parent);
            let class: Vec<u16> = "STATIC\0".encode_utf16().collect();
            // SAFETY: a class of the system's own, inside a window of this thread.
            let child = unsafe {
                CreateWindowExW(
                    0,
                    class.as_ptr(),
                    std::ptr::null(),
                    WS_CHILD | WS_VISIBLE | WS_CLIPCHILDREN,
                    0,
                    0,
                    width,
                    height,
                    parent,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null(),
                )
            };
            if child.is_null() {
                return Err(failed(std::io::Error::last_os_error()));
            }
            let surface = Self(child as isize);
            surface.fit(width, height);
            if let Err(e) = window.set_background_color(Some(Color(0, 0, 0, 0))) {
                surface.destroy();
                return Err(failed(e));
            }
            Ok(surface)
        })
        .await?
    }

    pub fn number(self) -> isize {
        self.0
    }

    /// On the main thread.
    pub fn fit(self, width: i32, height: i32) {
        // SAFETY: at worst the window is gone, and nothing happens.
        unsafe {
            SetWindowPos(
                self.0 as HWND,
                HWND_BOTTOM,
                0,
                0,
                width,
                height,
                SWP_NOACTIVATE,
            )
        };
    }

    pub async fn show(self, app: &AppHandle, on: bool) {
        let _ = on_main(app, move |_| {
            // SAFETY: as in `fit`.
            unsafe { ShowWindow(self.0 as HWND, if on { SW_SHOWNA } else { SW_HIDE }) };
        })
        .await;
    }

    /// Once mpv has closed. The page is whole again.
    pub async fn close(self, app: &AppHandle) {
        let closed = on_main(app, move |app| {
            self.destroy();
            main_window(app)?
                .set_background_color(Some(Color(0, 0, 0, 255)))
                .map_err(failed)
        });
        if let Ok(Err(e)) | Err(e) = closed.await {
            tracing::warn!(error = %e.message, "putting the page back after a video failed");
        }
    }

    fn destroy(self) {
        // SAFETY: as in `fit`.
        unsafe { DestroyWindow(self.0 as HWND) };
    }
}
