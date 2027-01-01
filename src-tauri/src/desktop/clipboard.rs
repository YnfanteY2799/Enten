//! F106 — opt-in clipboard magnet offers (focus or tray only; nothing stored).

use std::collections::HashSet;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_clipboard_manager::ClipboardExt;

use crate::engine::magnet::infohash_from_magnet;
use crate::error::IpcError;
use crate::lock::LockService;
use crate::percent;
use crate::quiet;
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

/// Wakes the loop that reads the clipboard. While reading is off it does not run at all.
static TURNED_ON: tokio::sync::Notify = tokio::sync::Notify::const_new();

/// To call when reading the clipboard may have been turned on.
pub(super) fn turned(on: bool) {
    if on {
        TURNED_ON.notify_one();
    }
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
    lock: State<'_, LockService>,
    enabled: bool,
) -> Result<crate::commands::OkTrue, IpcError> {
    lock.require_unlocked()?;
    settings
        .set(serde_json::json!({ "intake": { "clipboard": enabled } }))
        .await?;
    if let Ok(mut guard) = desktop.clipboard.lock() {
        guard.enabled = enabled;
        if !enabled {
            guard.offered.clear();
        }
    }
    turned(enabled);
    // Kick one poll so an already-copied magnet can surface immediately.
    if enabled {
        poll_once(&app).await;
    }
    Ok(crate::commands::OkTrue { ok: true })
}

pub(super) fn start_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        // Sync enabled from settings once.
        if let Some(settings) = app.try_state::<SettingsStore>()
            && let Ok(loaded) = settings.get().await
        {
            let on = loaded
                .intake
                .get("clipboard")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            if let Some(desktop) = app.try_state::<DesktopService>()
                && let Ok(mut guard) = desktop.clipboard.lock()
            {
                guard.enabled = on;
            }
        }
        let mut interval = tokio::time::interval(POLL);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            let on = app
                .try_state::<DesktopService>()
                .is_some_and(|desktop| desktop.clipboard.lock().is_ok_and(|inner| inner.enabled));
            if !on {
                TURNED_ON.notified().await;
                continue;
            }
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
    // From the tray it reads for the game too. What was copied is offered when the game is over.
    if !focused && (!tray_resident || quiet::is_on()) {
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

/// The torrent's infohash, or the whole link when it holds none that can be read.
fn magnet_key(magnet: &str) -> String {
    infohash_from_magnet(magnet).unwrap_or_else(|_| magnet.to_ascii_lowercase())
}

fn magnet_name(magnet: &str) -> Option<String> {
    let lower = magnet.to_ascii_lowercase();
    let idx = lower.find("dn=")?;
    let rest = &magnet[idx + 3..];
    let raw = rest.split('&').next()?.replace('+', " ");
    let decoded = percent::decode(&raw);
    if decoded.is_empty() {
        None
    } else {
        Some(decoded)
    }
}

#[cfg(test)]
mod tests {
    use super::{extract_magnet, magnet_key, magnet_name};

    #[test]
    fn magnet_only_when_prefix() {
        assert!(extract_magnet("magnet:?xt=urn:btih:abc").is_some());
        assert!(extract_magnet("  MAGNET:?xt=urn:btih:abc").is_some());
        assert!(extract_magnet("see magnet:?xt=urn:btih:abc").is_none());
    }

    #[test]
    fn name_from_dn() {
        let name = |dn: &str| magnet_name(&format!("magnet:?xt=urn:btih:abc&dn={dn}&tr=x"));
        assert_eq!(
            name("Sousou+no%20Frieren+%E8%91%AC").as_deref(),
            Some("Sousou no Frieren 葬")
        );
        assert_eq!(name("100%zz%2").as_deref(), Some("100%zz%2"));
        assert_eq!(name(""), None);
    }

    #[test]
    fn a_link_without_a_readable_hash_is_its_own_key() {
        assert_eq!(
            magnet_key("magnet:?xt=urn:btih:DeadBeef&dn=Show"),
            "magnet:?xt=urn:btih:deadbeef&dn=show"
        );
    }

    #[test]
    fn one_torrent_has_one_key_however_its_hash_is_written() {
        let hex = "abcdef0123456789abcdef0123456789abcdef01";
        let base32 = "VPG66AJDIVTYTK6N54ASGRLHRGV433YB";
        assert_eq!(
            magnet_key(&format!("magnet:?xt=urn:btih:{hex}&dn=Show")),
            hex
        );
        assert_eq!(
            magnet_key(&format!("magnet:?dn=a&xt=urn:btih:{base32}")),
            hex
        );
        let v2 = format!("magnet:?xt=urn:btmh:1220{}", "ab".repeat(32));
        assert_eq!(magnet_key(&format!("{v2}&tr=x")), magnet_key(&v2));
    }
}
