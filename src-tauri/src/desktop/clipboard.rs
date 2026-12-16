//! F106 — opt-in clipboard magnet offers (focus or tray only; nothing stored).

use std::collections::HashSet;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_clipboard_manager::ClipboardExt;

use crate::error::IpcError;
use crate::settings::SettingsStore;

use super::DesktopService;

const EVENT: &str = "enten:clipboard-magnet";
const POLL: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardMagnet {
    pub magnet: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

pub(super) struct ClipboardInner {
    /// When false, never read the clipboard (acceptance: off = zero reads).
    pub enabled: bool,
    /// Infohashes (or full magnet) already offered this session.
    pub offered: HashSet<String>,
}

impl ClipboardInner {
    pub fn new() -> Self {
        Self {
            enabled: false,
            offered: HashSet::new(),
        }
    }
}

#[tauri::command]
pub async fn clipboard_watch(
    app: AppHandle,
    settings: State<'_, SettingsStore>,
    desktop: State<'_, DesktopService>,
    enabled: bool,
) -> Result<crate::commands::OkTrue, IpcError> {
    settings
        .set(serde_json::json!({ "intake": { "clipboard": enabled } }))
        .await?;
    if let Ok(mut guard) = desktop.clipboard.lock() {
        guard.enabled = enabled;
        if !enabled {
            guard.offered.clear();
        }
    }
    // Kick one poll so an already-copied magnet can surface immediately.
    if enabled {
        poll_once(&app).await;
    }
    Ok(crate::commands::OkTrue { ok: true })
}

pub(super) fn start_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        // Sync enabled from settings once.
        if let Some(settings) = app.try_state::<SettingsStore>() {
            if let Ok(loaded) = settings.get().await {
                let on = loaded
                    .intake
                    .get("clipboard")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                if let Some(desktop) = app.try_state::<DesktopService>() {
                    if let Ok(mut guard) = desktop.clipboard.lock() {
                        guard.enabled = on;
                    }
                }
            }
        }
        let mut interval = tokio::time::interval(POLL);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            interval.tick().await;
            poll_once(&app).await;
        }
    });
}

async fn poll_once(app: &AppHandle) {
    let Some(desktop) = app.try_state::<DesktopService>() else {
        return;
    };
    let enabled = desktop.clipboard.lock().map(|g| g.enabled).unwrap_or(false);
    if !enabled {
        return;
    }
    // Focused window or tray-resident (main hidden) — never while another app is frontmost
    // with Enten's window visible-but-unfocused? Spec: "while Enten is focused or in the tray".
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let focused = window.is_focused().unwrap_or(false);
    let visible = window.is_visible().unwrap_or(true);
    let tray_resident = !visible;
    if !focused && !tray_resident {
        return;
    }

    let handle = app.clone();
    let text = match tokio::task::spawn_blocking(move || handle.clipboard().read_text()).await {
        Ok(Ok(t)) => t,
        _ => return,
    };
    let Some(magnet) = extract_magnet(&text) else {
        return;
    };
    let key = magnet_key(&magnet);
    {
        let Ok(mut guard) = desktop.clipboard.lock() else {
            return;
        };
        if !guard.offered.insert(key) {
            return;
        }
    }
    let name = magnet_name(&magnet);
    let _ = app.emit(EVENT, ClipboardMagnet { magnet, name });
}

/// Spec: only text that starts with `magnet:` (after trim).
pub(super) fn extract_magnet(text: &str) -> Option<String> {
    let trimmed = text.trim();
    let bytes = trimmed.as_bytes();
    // `magnet:` is 7 bytes; anything shorter than `magnet:?` is not a link.
    if bytes.len() < 8 || !bytes[..7].eq_ignore_ascii_case(b"magnet:") {
        return None;
    }
    let line = trimmed.lines().next()?.trim();
    if line.len() < 8 {
        return None;
    }
    Some(line.to_string())
}

fn magnet_key(magnet: &str) -> String {
    let lower = magnet.to_ascii_lowercase();
    if let Some(idx) = lower.find("xt=urn:btih:") {
        let rest = &lower[idx + "xt=urn:btih:".len()..];
        rest.split('&').next().unwrap_or(rest).to_string()
    } else {
        lower
    }
}

fn magnet_name(magnet: &str) -> Option<String> {
    let lower = magnet.to_ascii_lowercase();
    let idx = lower.find("dn=")?;
    let rest = &magnet[idx + 3..];
    let raw = rest.split('&').next()?.replace('+', " ");
    let decoded = urlencoding_lite(&raw);
    if decoded.is_empty() {
        None
    } else {
        Some(decoded)
    }
}

/// Minimal percent-decoding for magnet `dn=` (no new dependency).
fn urlencoding_lite(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (from_hex(bytes[i + 1]), from_hex(bytes[i + 2])) {
                out.push((hi << 4) | lo);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn from_hex(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::{extract_magnet, magnet_key};

    #[test]
    fn magnet_only_when_prefix() {
        assert!(extract_magnet("magnet:?xt=urn:btih:abc").is_some());
        assert!(extract_magnet("  MAGNET:?xt=urn:btih:abc").is_some());
        assert!(extract_magnet("see magnet:?xt=urn:btih:abc").is_none());
    }

    #[test]
    fn key_from_btih() {
        assert_eq!(
            magnet_key("magnet:?xt=urn:btih:DeadBeef&dn=Show"),
            "deadbeef"
        );
    }
}
