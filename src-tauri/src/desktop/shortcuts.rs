//! F107 — global shortcuts: show/hide + pause all (defaults Ctrl+Alt+E / Ctrl+Alt+P).

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::error::IpcError;
use crate::settings::SettingsStore;

use super::{DesktopService, show_main, toggle_pause_all};

const EVENT: &str = "enten:shortcut";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutEvent {
    pub id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisterResult {
    pub registered: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub conflict: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutPair {
    pub show: String,
    pub pause_all: String,
}

#[tauri::command]
pub async fn desktop_register_shortcuts(
    app: AppHandle,
    settings: State<'_, SettingsStore>,
    desktop: State<'_, DesktopService>,
    pair: Option<ShortcutPair>,
) -> Result<RegisterResult, IpcError> {
    #[cfg(not(desktop))]
    {
        let _ = (app, settings, desktop, pair);
        return Ok(RegisterResult {
            registered: false,
            conflict: Some("Global shortcuts are not available on this platform.".into()),
        });
    }
    #[cfg(desktop)]
    {
        match pair {
            None => {
                unregister_all(&app);
                if let Ok(mut g) = desktop.shortcuts_registered.lock() {
                    *g = false;
                }
                let _ = settings
                    .set(serde_json::json!({ "desktop": { "shortcuts": { "enabled": false } } }))
                    .await;
                Ok(RegisterResult {
                    registered: false,
                    conflict: None,
                })
            }
            Some(pair) => {
                let _ = settings
                    .set(serde_json::json!({
                        "desktop": {
                            "shortcuts": {
                                "enabled": true,
                                "show": pair.show,
                                "pauseAll": pair.pause_all,
                            }
                        }
                    }))
                    .await;
                let result = register_pair(&app, &pair.show, &pair.pause_all);
                if let Ok(mut g) = desktop.shortcuts_registered.lock() {
                    *g = result.registered;
                }
                Ok(result)
            }
        }
    }
}

pub(super) fn apply_from_settings(app: &AppHandle, enabled: bool, show: &str, pause_all: &str) {
    #[cfg(desktop)]
    {
        if !enabled {
            unregister_all(app);
            if let Some(desktop) = app.try_state::<DesktopService>()
                && let Ok(mut g) = desktop.shortcuts_registered.lock()
            {
                *g = false;
            }
            return;
        }
        let result = register_pair(app, show, pause_all);
        if let Some(desktop) = app.try_state::<DesktopService>()
            && let Ok(mut g) = desktop.shortcuts_registered.lock()
        {
            *g = result.registered;
        }
        if let Some(conflict) = result.conflict {
            tracing::warn!(%conflict, "global shortcut registration failed");
        }
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, enabled, show, pause_all);
    }
}

#[cfg(desktop)]
fn register_pair(app: &AppHandle, show: &str, pause_all: &str) -> RegisterResult {
    unregister_all(app);

    let show_sc: Shortcut = match show.parse() {
        Ok(s) => s,
        Err(e) => {
            return RegisterResult {
                registered: false,
                conflict: Some(format!("Invalid show shortcut: {e}")),
            };
        }
    };
    let pause_sc: Shortcut = match pause_all.parse() {
        Ok(s) => s,
        Err(e) => {
            return RegisterResult {
                registered: false,
                conflict: Some(format!("Invalid pause-all shortcut: {e}")),
            };
        }
    };

    if let Err(e) = app.global_shortcut().on_shortcut(show_sc, |app, _, event| {
        if event.state() != ShortcutState::Pressed {
            return;
        }
        let _ = app.emit(EVENT, ShortcutEvent { id: "show".into() });
        toggle_visibility(app);
    }) {
        return RegisterResult {
            registered: false,
            conflict: Some(format!("Show shortcut unavailable: {e}")),
        };
    }

    if let Err(e) = app
        .global_shortcut()
        .on_shortcut(pause_sc, |app, _, event| {
            if event.state() != ShortcutState::Pressed {
                return;
            }
            let _ = app.emit(
                EVENT,
                ShortcutEvent {
                    id: "pauseAll".into(),
                },
            );
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(err) = toggle_pause_all(&app).await {
                    tracing::warn!(error = %err.message, "shortcut pause-all failed");
                }
            });
        })
    {
        let _ = app.global_shortcut().unregister_all();
        return RegisterResult {
            registered: false,
            conflict: Some(format!("Pause-all shortcut unavailable: {e}")),
        };
    }

    RegisterResult {
        registered: true,
        conflict: None,
    }
}

#[cfg(desktop)]
fn unregister_all(app: &AppHandle) {
    let _ = app.global_shortcut().unregister_all();
}

fn toggle_visibility(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let visible = window.is_visible().unwrap_or(false);
        if visible {
            let _ = window.hide();
            super::page::settle(app);
        } else {
            show_main(app);
        }
    } else {
        show_main(app);
    }
}
