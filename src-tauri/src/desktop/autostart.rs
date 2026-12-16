//! F105 — start with the system (+ optional hidden / tray-only).

use tauri::{AppHandle, State};

use crate::error::IpcError;
use crate::settings::SettingsStore;

use super::{DesktopService, DesktopStatus, ShortcutStatus, autostart_enabled};

#[tauri::command]
pub async fn desktop_set_autostart(
    app: AppHandle,
    settings: State<'_, SettingsStore>,
    desktop: State<'_, DesktopService>,
    enabled: bool,
    hidden: bool,
) -> Result<DesktopStatus, IpcError> {
    #[cfg(desktop)]
    {
        use tauri_plugin_autostart::ManagerExt;
        let launcher = app.autolaunch();
        if enabled {
            launcher
                .enable()
                .map_err(|e| IpcError::new("autostart", e.to_string()))?;
        } else {
            launcher
                .disable()
                .map_err(|e| IpcError::new("autostart", e.to_string()))?;
        }
    }
    #[cfg(not(desktop))]
    {
        if enabled {
            return Err(IpcError::new(
                "autostart",
                "Autostart is not available on this platform.",
            ));
        }
    }

    let loaded = settings
        .set(serde_json::json!({
            "desktop": {
                "autostart": enabled,
                "autostartTray": hidden,
            }
        }))
        .await?;

    let registered = desktop
        .shortcuts_registered
        .lock()
        .map(|g| *g)
        .unwrap_or(false);

    Ok(DesktopStatus {
        tray: loaded.desktop.tray && desktop.tray_available(),
        tray_available: desktop.tray_available(),
        autostart: autostart_enabled(&app),
        shortcuts: ShortcutStatus {
            show: loaded.desktop.shortcuts.show,
            pause_all: loaded.desktop.shortcuts.pause_all,
            registered,
        },
    })
}

/// Align OS login item with saved settings on launch (D-51 migrate path).
pub(super) fn sync_on_launch(app: &AppHandle, enabled: bool) {
    #[cfg(desktop)]
    {
        use tauri_plugin_autostart::ManagerExt;
        let launcher = app.autolaunch();
        let current = launcher.is_enabled().unwrap_or(false);
        if enabled && !current {
            if let Err(e) = launcher.enable() {
                tracing::warn!(error = %e, "autostart enable on launch failed");
            }
        } else if !enabled && current {
            if let Err(e) = launcher.disable() {
                tracing::warn!(error = %e, "autostart disable on launch failed");
            }
        }
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, enabled);
    }
}
