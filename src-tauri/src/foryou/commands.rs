//! The commands of `docs/reference/trackers-rules.md` §15.

use tauri::{AppHandle, Manager, State};

use super::{ForYou, Named, Wishes};
use crate::clock::now_ms;
use crate::db::Db;
use crate::error::IpcError;
use crate::library::emit_changed;
use crate::lock::LockService;
use crate::quiet;
use crate::series::SeriesMatcher;
use crate::settings::{Mode, SettingsStore};
use crate::sources::SourceEngine;

/// Everything on For you. What AniList did not say this week is asked without waiting for it, and comes with
/// `enten:library-changed`.
#[tauri::command]
pub async fn foryou_get(
    app: AppHandle,
    db: State<'_, Db>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<ForYou, IpcError> {
    lock.require_unlocked()?;
    let wishes = Wishes::of(&*settings.get().await?);
    let (page, wanted) = super::get(&db, mode, wishes, now_ms()).await?;
    // While a game runs, what is known is enough.
    if !wanted.is_empty() && !quiet::is_on() {
        let db = db.inner().clone();
        tauri::async_runtime::spawn(async move {
            let client = app.state::<SourceEngine>().http().client();
            let matcher = app.state::<SeriesMatcher>();
            let told = |ids: &[i64]| emit_changed(&app, mode, ids);
            if let Err(e) = matcher.fill_tips(&db, &client, mode, &wanted, told).await {
                tracing::warn!(error = %e.message, "asking AniList what to try next failed");
            }
        });
    }
    Ok(page)
}

/// *Not interested*, and its Undo.
#[tauri::command]
pub async fn reco_dismiss_set(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
    series: Named,
    on: bool,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    super::set_dismissed(&db, mode, &series, on).await
}

/// *Reset "not interested"*.
#[tauri::command]
pub async fn reco_dismiss_clear(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    super::clear_dismissed(&db, mode).await
}
