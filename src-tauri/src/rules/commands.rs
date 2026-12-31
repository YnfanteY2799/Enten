//! The commands of `docs/reference/trackers-rules.md` §11 that are about rules.

use tauri::{AppHandle, State};

use super::{FollowRule, ReleasePrefs, RuleDecision, RuleRow, Rules, Started, hands};
use crate::db::Db;
use crate::engine::TorrentEngine;
use crate::error::IpcError;
use crate::library;
use crate::lock::LockService;
use crate::settings::{Mode, SettingsStore};
use crate::sources::SourceEngine;

/// The pages that show a followed series read it again.
async fn changed(app: &AppHandle, db: &Db, series_id: i64) -> Result<Mode, IpcError> {
    let mode = super::mode_of(db, series_id).await?;
    library::emit_changed(app, mode, &[series_id]);
    Ok(mode)
}

#[tauri::command]
pub async fn rules_list(
    db: State<'_, Db>,
    rules: State<'_, Rules>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<RuleRow>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = settings.get().await?.hide18();
    rules.rows(&db, mode, hide18).await
}

#[tauri::command]
pub async fn rules_get(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    series_id: i64,
) -> Result<Option<FollowRule>, IpcError> {
    lock.require_unlocked()?;
    super::get(&db, series_id).await
}

/// Follows a series, or changes how. It is looked at right away.
#[tauri::command]
pub async fn rules_save(
    app: AppHandle,
    db: State<'_, Db>,
    rules: State<'_, Rules>,
    lock: State<'_, LockService>,
    rule: FollowRule,
) -> Result<FollowRule, IpcError> {
    lock.require_unlocked()?;
    let saved = super::save(&db, rule).await?;
    let mode = changed(&app, &db, saved.series_id).await?;
    if saved.enabled {
        rules.look_soon(mode, None);
    }
    Ok(saved)
}

#[tauri::command]
pub async fn rules_remove(
    app: AppHandle,
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    series_id: i64,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    super::remove_rule(&db, series_id).await?;
    changed(&app, &db, series_id).await?;
    Ok(())
}

#[tauri::command]
pub async fn rules_restore(
    app: AppHandle,
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    series_id: i64,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    super::restore_rule(&db, series_id).await?;
    changed(&app, &db, series_id).await?;
    Ok(())
}

#[tauri::command]
pub async fn rules_dry_run(
    app: AppHandle,
    db: State<'_, Db>,
    rules: State<'_, Rules>,
    sources: State<'_, SourceEngine>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    rule: FollowRule,
) -> Result<Vec<RuleDecision>, IpcError> {
    lock.require_unlocked()?;
    let hands = hands(&app, &db, &sources, &engine).await?;
    rules.dry_run(&hands, rule).await
}

/// The result comes as `enten:rules`.
#[tauri::command]
pub async fn rules_run_now(
    rules: State<'_, Rules>,
    lock: State<'_, LockService>,
    mode: Mode,
    series_id: Option<i64>,
) -> Result<Started, IpcError> {
    lock.require_unlocked()?;
    rules.look_soon(mode, series_id);
    Ok(Started { started: true })
}

#[tauri::command]
pub async fn rules_log(
    db: State<'_, Db>,
    rules: State<'_, Rules>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    series_id: Option<i64>,
    before: Option<i64>,
) -> Result<Vec<RuleDecision>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = settings.get().await?.hide18();
    rules.log(&db, mode, series_id, before, hide18).await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn rules_answer(
    app: AppHandle,
    db: State<'_, Db>,
    rules: State<'_, Rules>,
    sources: State<'_, SourceEngine>,
    engine: State<'_, TorrentEngine>,
    lock: State<'_, LockService>,
    decision_id: i64,
    take: bool,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    let hands = hands(&app, &db, &sources, &engine).await?;
    rules.answer(&hands, decision_id, take).await
}

#[tauri::command]
pub async fn release_prefs_get(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
    series_id: Option<i64>,
) -> Result<ReleasePrefs, IpcError> {
    lock.require_unlocked()?;
    super::prefs(&db, mode, series_id).await
}

#[tauri::command]
pub async fn release_prefs_save(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    prefs: ReleasePrefs,
) -> Result<ReleasePrefs, IpcError> {
    lock.require_unlocked()?;
    super::save_prefs(&db, prefs).await
}
