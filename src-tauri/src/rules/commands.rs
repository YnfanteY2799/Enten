//! The commands of `docs/reference/trackers-rules.md` §11 that are about rules.

use tauri::{AppHandle, State};

use super::agenda::{self, Span};
use super::signs::{self, Shown, Signs};
use super::{
    CalendarItem, CalendarList, FollowRule, FollowedGroup, FollowingOverview, GroupDelay, Pick,
    RadarItem, ReleasePrefs, RuleDecision, RuleRow, Rules, SeasonPick, SeriesFound, Started, dates,
    delays, groups, hands, picks,
};
use crate::clock::now_ms;
use crate::db::Db;
use crate::engine::TorrentEngine;
use crate::error::IpcError;
use crate::library;
use crate::lock::LockService;
use crate::series::people::{self, PersonFollow};
use crate::series::{SeriesMatcher, covers};
use crate::settings::{Mode, SettingsStore};
use crate::sources::SourceEngine;
use crate::trackers::media::Season;
use crate::trackers::{Main, SeriesRef};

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

/// F189: what these results of a search are to the user. Only those of which something is known come back.
#[tauri::command]
pub async fn search_signs(
    db: State<'_, Db>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    shown: Vec<Shown>,
) -> Result<Vec<Signs>, IpcError> {
    lock.require_unlocked()?;
    let settings = settings.get().await?;
    let volumes = settings.library.prefer_volumes;
    signs::signs(&db, mode, shown, settings.hide18(), volumes).await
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

#[tauri::command]
pub async fn following_overview(
    db: State<'_, Db>,
    rules: State<'_, Rules>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<FollowingOverview, IpcError> {
    lock.require_unlocked()?;
    let settings = settings.get().await?;
    let seen = settings.followed_seen_at(mode);
    rules
        .overview(&db, mode, settings.hide18(), seen, now_ms())
        .await
}

/// What came out until now is not new any more.
#[tauri::command]
pub async fn following_seen(
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    let now = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    settings
        .set(serde_json::json!({ "following": { "lastSeen": { mode.as_str(): now } } }))
        .await?;
    Ok(())
}

#[tauri::command]
pub async fn radar_list(
    db: State<'_, Db>,
    rules: State<'_, Rules>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    before: Option<i64>,
) -> Result<Vec<RadarItem>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = settings.get().await?.hide18();
    rules.radar(&db, mode, before, hide18, now_ms()).await
}

/// `from` and `to` in milliseconds. *All* asks the main tracker for the seasons of these days.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn calendar_list(
    db: State<'_, Db>,
    sources: State<'_, SourceEngine>,
    matcher: State<'_, SeriesMatcher>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
    from: i64,
    to: i64,
    list: CalendarList,
) -> Result<Vec<CalendarItem>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = settings.get().await?.hide18();
    let span = Span::new(from, to)?;
    let mut others = Vec::new();
    // Nobody dates manga, and in Local nobody is asked.
    if list == CalendarList::All && mode == Mode::Anime && db.main() != Main::Local {
        let client = sources.http().client();
        for (season, year) in agenda::seasons(span) {
            let found = matcher.season(&db, &client, mode, season, year).await?;
            others.extend(found.into_iter().map(|one| one.series));
        }
    }
    let now = now_ms();
    let mut out = agenda::calendar(&db, mode, span, list, others, hide18, now).await?;
    covers::dress(&db, mode, out.iter_mut().map(|one| &mut one.series)).await?;
    Ok(out)
}

/// The episodes and chapters that a source of the user had, as far as Enten knows.
#[tauri::command]
pub async fn calendar_found(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<SeriesFound>, IpcError> {
    lock.require_unlocked()?;
    dates::found(&db, mode).await
}

/// How long the groups take after the broadcast (F77).
#[tauri::command]
pub async fn release_delays(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
) -> Result<Vec<GroupDelay>, IpcError> {
    lock.require_unlocked()?;
    delays::delays(&db).await
}

/// What the user said of the series of a season in the planner (F74).
#[tauri::command]
pub async fn season_picks(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    season: Season,
    year: i32,
) -> Result<Vec<SeasonPick>, IpcError> {
    lock.require_unlocked()?;
    picks::picks(&db, season, year).await
}

/// Without a `pick` it is taken back.
#[tauri::command]
pub async fn season_pick_set(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    season: Season,
    year: i32,
    series_ref: SeriesRef,
    pick: Option<Pick>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    picks::set(&db, season, year, series_ref, pick).await
}

#[tauri::command]
pub async fn groups_followed(
    db: State<'_, Db>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<FollowedGroup>, IpcError> {
    lock.require_unlocked()?;
    groups::followed(&db, mode).await
}

/// What is left out stays as it is. A new one is looked at right away.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn group_follow_set(
    db: State<'_, Db>,
    rules: State<'_, Rules>,
    lock: State<'_, LockService>,
    mode: Mode,
    name: String,
    follow: bool,
    download: Option<bool>,
    new_series: Option<bool>,
) -> Result<Vec<FollowedGroup>, IpcError> {
    lock.require_unlocked()?;
    let before = groups::groups(&db, mode).await?.len();
    let change = groups::Change {
        follow,
        download,
        new_series,
    };
    groups::set(&db, mode, &name, change).await?;
    let all = groups::followed(&db, mode).await?;
    if all.len() > before {
        rules.look_soon(mode, None);
    }
    Ok(all)
}

#[tauri::command]
pub async fn people_follows(
    db: State<'_, Db>,
    settings: State<'_, SettingsStore>,
    lock: State<'_, LockService>,
    mode: Mode,
) -> Result<Vec<PersonFollow>, IpcError> {
    lock.require_unlocked()?;
    let hide18 = settings.get().await?.hide18();
    people::follows(&db, mode, hide18).await
}

/// `seen`: the new works are no news any more. Somebody new needs AniList as the main tracker.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn people_follow_set(
    db: State<'_, Db>,
    rules: State<'_, Rules>,
    matcher: State<'_, SeriesMatcher>,
    lock: State<'_, LockService>,
    id: i64,
    on: bool,
    alerts: Option<bool>,
    seen: Option<bool>,
) -> Result<(), IpcError> {
    lock.require_unlocked()?;
    if on && !matcher.knows_people(&db) {
        return Err(IpcError::new(
            "needs_anilist",
            "only AniList knows who made what",
        ));
    }
    let change = people::follow::Change {
        on,
        alerts,
        seen: seen.unwrap_or(false),
    };
    people::follow::set(&db, id, change).await?;
    if on {
        rules.people_soon();
    }
    Ok(())
}
