//! Where the files dropped on the window are (`docs/reference/library.md` §6.13-11).
//!
//! The page takes drops itself (see `dropped`), and a page is never told the place of a file, only what is in it. That is no
//! good for a video of 2 GB. WebView2 does know the place of a file object the page got from a drop: the page hands the
//! objects over with `postMessageWithAdditionalObjects("enten-drop:7", files)`, and `enten:drop-paths` answers with
//! `{ id: 7, paths }`, in the same order. A file the page made itself has no place, so a page cannot ask for one.
//!
//! Trap: the message has to be text. Tauri listens on the same channel, fails on anything else, and WebView2 then tells
//! nobody after it. Of text it does not know it only writes a line in the console of the page.
//!
//! On Linux the drop says it as a `file://` link, and the page reads that. On macOS there is no way.

use tauri::WebviewWindow;

#[cfg(not(windows))]
pub fn listen(_window: &WebviewWindow) {}

#[cfg(windows)]
pub fn listen(window: &WebviewWindow) {
    let app = window.app_handle().clone();
    let heard = window.with_webview(move |webview| {
        if let Err(e) = windows_only::hear(&webview.controller(), app) {
            tracing::warn!(error = %e, "dropped files will not say where they are");
        }
    });
    if let Err(e) = heard {
        tracing::warn!(error = %e, "dropped files will not say where they are");
    }
}

#[cfg(windows)]
use tauri::Manager;

#[cfg(windows)]
mod windows_only {
    use serde::Serialize;
    use tauri::{AppHandle, Emitter};
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Controller, ICoreWebView2File, ICoreWebView2WebMessageReceivedEventArgs,
        ICoreWebView2WebMessageReceivedEventArgs2,
    };
    use webview2_com::{WebMessageReceivedEventHandler, take_pwstr};
    use windows::core::{Interface, PWSTR, Result};

    /// The only message this is about. Everything else on this channel is Tauri's.
    const ASKED: &str = "enten-drop:";

    #[derive(Clone, Serialize)]
    struct Places {
        id: u32,
        /// `null`: that one has no place, such as a picture dragged out of a browser.
        paths: Vec<Option<String>>,
    }

    pub fn hear(controller: &ICoreWebView2Controller, app: AppHandle) -> Result<()> {
        let handler = WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
            if let Some(places) = args.and_then(|args| places(&args).transpose()) {
                let _ = app.emit("enten:drop-paths", places?);
            }
            Ok(())
        }));
        let mut token = 0;
        // SAFETY: called on the thread of the window, where `with_webview` runs, with a live controller. WebView2 keeps its
        // own reference to the handler.
        unsafe {
            controller
                .CoreWebView2()?
                .add_WebMessageReceived(&handler, &mut token)
        }
    }

    fn places(args: &ICoreWebView2WebMessageReceivedEventArgs) -> Result<Option<Places>> {
        let mut text = PWSTR::null();
        // SAFETY: WebView2 calls the handler on the thread of the window with live arguments, and gives the text to us.
        // `take_pwstr` frees it.
        let text = unsafe {
            if args.TryGetWebMessageAsString(&mut text).is_err() {
                return Ok(None);
            }
            take_pwstr(text)
        };
        let Some(id) = text.strip_prefix(ASKED).and_then(|id| id.parse().ok()) else {
            return Ok(None);
        };
        // SAFETY: as above. The collection is held until the end of this, and every index is below its count.
        let paths = unsafe {
            let objects = args
                .cast::<ICoreWebView2WebMessageReceivedEventArgs2>()?
                .AdditionalObjects()?;
            let mut count = 0;
            objects.Count(&mut count)?;
            (0..count)
                .map(|at| {
                    let file = objects.GetValueAtIndex(at).ok()?;
                    let mut path = PWSTR::null();
                    file.cast::<ICoreWebView2File>()
                        .ok()?
                        .Path(&mut path)
                        .ok()?;
                    Some(take_pwstr(path)).filter(|path| !path.is_empty())
                })
                .collect()
        };
        Ok(Some(Places { id, paths }))
    }
}
