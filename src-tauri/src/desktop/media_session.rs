//! F99 OS half — publish Now Playing / SMTC / MPRIS; emit `enten:media-key`.
//! Player wiring (subscribe + push updates) is M18.

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::commands::OkTrue;
use crate::db::Db;
use crate::error::IpcError;
use crate::series::covers::cover_base;
use crate::series::pictures::Pictures;
use crate::settings::SettingsStore;

use super::DesktopService;

const EVENT: &str = "enten:media-key";
const INCOGNITO_TITLE: &str = "A series you follow";

/// Payload from the webview (ipc `media_session_update`). `null` clears the OS panel.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSessionUpdate {
    pub title: String,
    #[serde(default)]
    pub subtitle: Option<String>,
    #[serde(default)]
    pub art_url: Option<String>,
    pub playing: bool,
    /// Defense in depth: M18 should already send the generic title; when true we force it.
    #[serde(default)]
    pub incognito: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MediaKeyEvent {
    key: &'static str,
}

/// What actually reaches the OS panel after redaction rules.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OsMediaMeta {
    pub title: String,
    pub subtitle: Option<String>,
    pub art_url: Option<String>,
    pub playing: bool,
}

/// Incognito always wins; `show_titles = false` strips title/subtitle/art but keeps playing.
pub fn redact_for_os(update: &MediaSessionUpdate, show_titles: bool) -> OsMediaMeta {
    if update.incognito {
        return OsMediaMeta {
            title: INCOGNITO_TITLE.into(),
            subtitle: None,
            art_url: None,
            playing: update.playing,
        };
    }
    if !show_titles {
        return OsMediaMeta {
            title: String::new(),
            subtitle: None,
            art_url: None,
            playing: update.playing,
        };
    }
    OsMediaMeta {
        title: update.title.clone(),
        subtitle: update.subtitle.clone(),
        art_url: update.art_url.clone(),
        playing: update.playing,
    }
}

pub(super) struct MediaSessionInner {
    #[cfg(desktop)]
    controls: Option<souvlaki::MediaControls>,
    /// Last known playing bit so Toggle maps to play vs pause.
    playing: bool,
}

impl MediaSessionInner {
    pub fn new() -> Self {
        Self {
            #[cfg(desktop)]
            controls: None,
            playing: false,
        }
    }
}

/// Read `player.mediaControls.{enabled,showTitles}` (schema defaults both true).
pub(super) fn media_controls_prefs(settings: &crate::settings::Settings) -> (bool, bool) {
    let mc = settings.player.get("mediaControls");
    let enabled = mc
        .and_then(|v| v.get("enabled"))
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let show_titles = mc
        .and_then(|v| v.get("showTitles"))
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    (enabled, show_titles)
}

#[tauri::command]
pub async fn media_session_update(
    app: AppHandle,
    settings: State<'_, SettingsStore>,
    desktop: State<'_, DesktopService>,
    db: State<'_, Db>,
    pictures: State<'_, Pictures>,
    mut update: Option<MediaSessionUpdate>,
) -> Result<OkTrue, IpcError> {
    if let Some(update) = &mut update
        && let Some(art) = update.art_url.take()
    {
        update.art_url = if art.starts_with(cover_base!()) {
            pictures.for_system(&db, &art).await
        } else {
            Some(art)
        };
    }
    let loaded = settings.get().await?;
    let (enabled, show_titles) = media_controls_prefs(&loaded);
    apply_update(&app, &desktop, enabled, show_titles, update.as_ref());
    Ok(OkTrue { ok: true })
}

/// Clear the OS panel when media controls are turned off in Settings.
pub(super) fn sync_enabled(app: &AppHandle, enabled: bool) {
    let Some(desktop) = app.try_state::<DesktopService>() else {
        return;
    };
    if enabled {
        return;
    }
    clear_session(app, &desktop);
}

fn apply_update(
    app: &AppHandle,
    desktop: &DesktopService,
    enabled: bool,
    show_titles: bool,
    update: Option<&MediaSessionUpdate>,
) {
    if !enabled || update.is_none() {
        clear_session(app, desktop);
        return;
    }
    let Some(update) = update else {
        return;
    };
    let meta = redact_for_os(update, show_titles);
    publish(app, desktop, &meta);
}

fn clear_session(_app: &AppHandle, desktop: &DesktopService) {
    let Ok(mut guard) = desktop.media.lock() else {
        return;
    };
    guard.playing = false;
    #[cfg(desktop)]
    {
        if let Some(controls) = guard.controls.as_mut() {
            let _ = controls.set_playback(souvlaki::MediaPlayback::Stopped);
            let _ = controls.set_metadata(souvlaki::MediaMetadata::default());
        }
        // Drop so the OS panel forgets Enten entirely.
        guard.controls = None;
    }
}

#[cfg(desktop)]
fn publish(app: &AppHandle, desktop: &DesktopService, meta: &OsMediaMeta) {
    let Ok(mut guard) = desktop.media.lock() else {
        return;
    };
    if guard.controls.is_none() {
        match create_controls(app) {
            Ok(controls) => guard.controls = Some(controls),
            Err(e) => {
                tracing::warn!(error = %e, "media session unavailable");
                return;
            }
        }
    }
    guard.playing = meta.playing;
    let Some(controls) = guard.controls.as_mut() else {
        return;
    };
    let title = if meta.title.is_empty() {
        None
    } else {
        Some(meta.title.as_str())
    };
    let artist = meta.subtitle.as_deref();
    let cover_url = meta.art_url.as_deref();
    let _ = controls.set_metadata(souvlaki::MediaMetadata {
        title,
        artist,
        album: None,
        cover_url,
        duration: None,
    });
    let playback = if meta.playing {
        souvlaki::MediaPlayback::Playing { progress: None }
    } else {
        souvlaki::MediaPlayback::Paused { progress: None }
    };
    let _ = controls.set_playback(playback);
}

#[cfg(not(desktop))]
fn publish(app: &AppHandle, desktop: &DesktopService, meta: &OsMediaMeta) {
    let _ = (app, desktop, meta);
}

#[cfg(desktop)]
fn create_controls(app: &AppHandle) -> Result<souvlaki::MediaControls, String> {
    let hwnd = window_hwnd(app)?;
    let config = souvlaki::PlatformConfig {
        dbus_name: "com.enten.app",
        display_name: "Enten",
        hwnd,
    };
    let mut controls = souvlaki::MediaControls::new(config).map_err(|e| e.to_string())?;
    let handle = app.clone();
    controls
        .attach(move |event| on_media_event(&handle, event))
        .map_err(|e| e.to_string())?;
    Ok(controls)
}

#[cfg(desktop)]
fn window_hwnd(app: &AppHandle) -> Result<Option<*mut std::ffi::c_void>, String> {
    #[cfg(target_os = "windows")]
    {
        let window = app
            .get_webview_window("main")
            .ok_or_else(|| "main window missing for media session".to_string())?;
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        Ok(Some(hwnd.0))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        Ok(None)
    }
}

#[cfg(desktop)]
fn on_media_event(app: &AppHandle, event: souvlaki::MediaControlEvent) {
    use souvlaki::MediaControlEvent;
    let key = match event {
        MediaControlEvent::Play => "play",
        MediaControlEvent::Pause => "pause",
        MediaControlEvent::Toggle => {
            let playing = app
                .try_state::<DesktopService>()
                .and_then(|d| d.media.lock().ok().map(|g| g.playing))
                .unwrap_or(false);
            if playing { "pause" } else { "play" }
        }
        MediaControlEvent::Next => "next",
        MediaControlEvent::Previous => "previous",
        MediaControlEvent::Stop => "stop",
        _ => return,
    };
    let _ = app.emit(EVENT, MediaKeyEvent { key });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(incognito: bool) -> MediaSessionUpdate {
        MediaSessionUpdate {
            title: "Spy × Family".into(),
            subtitle: Some("S1E3".into()),
            art_url: Some("https://cdn.example/cover.jpg".into()),
            playing: true,
            incognito,
        }
    }

    #[test]
    fn incognito_redacts_title_and_art() {
        let meta = redact_for_os(&sample(true), true);
        assert_eq!(meta.title, INCOGNITO_TITLE);
        assert!(meta.subtitle.is_none());
        assert!(meta.art_url.is_none());
        assert!(meta.playing);
    }

    #[test]
    fn show_titles_off_strips_identity() {
        let meta = redact_for_os(&sample(false), false);
        assert_eq!(meta.title, "");
        assert!(meta.subtitle.is_none());
        assert!(meta.art_url.is_none());
        assert!(meta.playing);
    }

    #[test]
    fn normal_passes_through() {
        let meta = redact_for_os(&sample(false), true);
        assert_eq!(meta.title, "Spy × Family");
        assert_eq!(meta.subtitle.as_deref(), Some("S1E3"));
        assert_eq!(
            meta.art_url.as_deref(),
            Some("https://cdn.example/cover.jpg")
        );
    }

    #[test]
    fn incognito_wins_over_show_titles() {
        let meta = redact_for_os(&sample(true), false);
        assert_eq!(meta.title, INCOGNITO_TITLE);
        assert!(meta.art_url.is_none());
    }
}
