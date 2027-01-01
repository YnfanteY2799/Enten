//! The library (M08): where finished downloads go, what is in the folders, and which series it belongs to.
//! Contract: `docs/reference/library.md`.

/// Whether `files f` is shared now: the same rule as `is_shared` in the engine.
macro_rules! shared_sql {
    () => {
        "EXISTS (SELECT 1 FROM torrent_files tf JOIN torrents t ON t.id = tf.torrent_id \
                 WHERE (tf.id = f.torrent_file_id OR tf.id IN (SELECT torrent_file_id FROM shared_files WHERE file_id = f.id)) \
                 AND (t.state = 'seeding' OR (t.state = 'paused' AND t.completed_at IS NOT NULL)))"
    };
}

mod adding;
mod again;
mod bridge;
mod categories;
mod cleanup;
mod detail;
mod details;
mod duplicates;
mod edit;
mod filing;
mod filler;
mod folders;
mod frames;
mod franchise;
mod hidden;
mod info;
mod inside;
mod items;
mod job;
mod layout;
mod lists;
mod lost;
mod many;
mod media;
mod merging;
mod moving;
mod names;
mod naming;
mod order;
mod packing;
mod placing;
mod prefs;
mod progress;
mod queue;
mod removed;
mod scan;
mod seen;
mod service;
mod sorting;
mod subtitles;
mod tidying;
mod volumes;
mod whole;

use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

pub use self::adding::{AddHow, AddLook, AddPick, Refused};
pub use self::again::{SeriesHistory, history as series_history};
pub use self::bridge::SeriesLink;
pub use self::categories::{Category, CategoryChange};
pub use self::cleanup::{
    Cleanup, Look as CleanupLook, Rule as CleanupRule, Scope as CleanupScope,
    list as cleanup_rules, look as cleanup_look, told as cleanup_told,
};
pub use self::detail::SeriesDetail;
pub use self::details::{FileDetails, details as file_details};
pub use self::duplicates::{Cleaned, Duplicate};
pub use self::edit::Change;
pub use self::filing::{Filed, From, Incoming, Release};
pub use self::filler::{Marker, follow_setting as follow_skip};
pub use self::folders::LibraryFolder;
pub use self::frames::{BarFrames, Frames, ask as frames_ask};
pub use self::franchise::{Franchise, StoryChange, StoryPart};
pub use self::hidden::{
    HiddenStatus, settle as settle_hidden, settle_now as settle_hidden_now,
    settle_soon as settle_hidden_soon, status as hidden_status,
};
pub use self::info::Cleared;
use self::inside::Inside;
pub(crate) use self::inside::{manga_of, text_of};
pub(crate) use self::items::passed;
pub use self::items::{LibraryItem, ListStatus, NextUnit};
pub use self::job::LibraryJob;
pub(crate) use self::layout::clean as plain_name;
pub(crate) use self::layout::is_page;
use self::layout::{SeriesName, UnitKind};
pub use self::lists::{ListExported, ListFormat, ListImported, ListLook};
pub use self::lost::{LostFile, Restored};
pub use self::many::ManyChange;
pub use self::media::{Health, HealthFile, Problem};
pub use self::merging::{Parted, SeriesPart};
pub use self::naming::NamePreview;
use self::naming::Naming;
pub use self::order::favorites;
pub use self::placing::{Guest, Piece, Placed, PlacedIn};
pub(crate) use self::placing::{Waiting, waiting as placed_waiting};
pub use self::prefs::{SeriesShield, shields as series_shields};
pub use self::progress::{Progress, Step, UnitStep, keep_progress, units_in};
pub use self::queue::{Queued, list as queue_list};
pub use self::removed::{RemovedSeries, list as removed_series};
use self::scan::Root;
pub(crate) use self::scan::is_away;
pub use self::seen::{SeenFiles, space};
pub use self::service::{Bad, Library, OldFolder, Range, ScanSummary, TidyList};
pub use self::sorting::{LibraryFile, Matched, TidyFile, UnsortedFile};
pub use self::subtitles::{AddedSubtitles, NewSubtitle};
pub(crate) use self::subtitles::{
    is_still as is_still_subtitle, look_at as look_at_subtitle, places_of,
};
pub use self::tidying::{TidyUndo, Untidied};
pub use self::whole::{Whole, WholeFile, whole};
use crate::db::{Db, Priority, json_ids, path_key};
use crate::engine::TorrentEngine;
use crate::error::IpcError;
use crate::lock::library_events_allowed;
use crate::parse::parse;
use crate::series::pictures::Pictures;
use crate::series::{Form, SeriesMatcher, title_of};
use crate::settings::{Folders, LibraryNames, Mode, SettingsStore, Storage};
use crate::sources::SourceEngine;
use crate::trackers::{SeriesRef, did_not_answer};

/// Files a finished, checked download: finds its series, moves its files, and tells the app.
///
/// `series_id` is the series the download was got for. `app_data` is only used without an app (unit tests), where the
/// library is a folder inside it.
pub async fn file_release(
    app: Option<&AppHandle>,
    db: &Db,
    app_data: &Path,
    series_id: Option<i64>,
    mut release: Release<'_>,
) -> Result<Filed, IpcError> {
    let mode = release.mode;
    leave_infos(&mut release, true);
    let (folders, storage) = places(app, app_data).await?;
    if release.pack && mode == Mode::Manga {
        packing::pack_release(&mut release, &storage).await;
    }
    let told = told_by(&release).await;
    let series = match series_id {
        Some(id) => {
            let mut series = series_name(db, id).await?;
            if let (Some(series), From::Torrent(torrent)) = (&mut series, release.from) {
                let files: Vec<String> =
                    release.files.iter().map(|file| file.path.clone()).collect();
                series.shift = shift_of(db, mode, series, torrent, release.name, &files).await?;
            }
            series
        }
        None => {
            let paths = release.files.iter().map(|file| file.path.as_str());
            let form = form_of(mode, paths, &told);
            find_series(app, db, form, release.name, &told).await?
        }
    };
    let root = match &series {
        Some(series) => {
            let mut roots = roots(&folders);
            // Nothing new goes into a folder that is being emptied.
            if let Some(library) = app.and_then(|app| app.try_state::<Library>()) {
                roots.retain(|root| !library.empties(root));
            }
            folders::home(db, &roots, mode, series.id).await?
        }
        None => None,
    };
    let root = root.unwrap_or_else(|| PathBuf::from(folders.main(mode)));
    let names = names_to_file(app, db).await?.now;
    let filed = filing::file(db, &root, &storage, series.as_ref(), release, &told, &names).await?;
    if let Some(app) = app {
        emit_changed(app, mode, filed.series_id.as_slice());
    }
    Ok(filed)
}

/// *Prefer volumes*: units that got a file just now. What a volume among them has inside goes to the bin, when the
/// setting is on. Not waited for: it needs the locks its caller can have.
pub fn volumes_came(app: &AppHandle, db: &Db, units: Vec<i64>) {
    let Some(library) = app.try_state::<Library>() else {
        return;
    };
    if units.is_empty() {
        return;
    }
    let (library, app, db) = (library.inner().clone(), app.clone(), db.clone());
    tauri::async_runtime::spawn(async move {
        if let Err(e) = library.prefer_volumes(&app, &db, &units).await {
            tracing::warn!(error = %e.message, "the chapters of a volume stay");
        }
    });
}

/// What to add to the numbers in a torrent that a rule fetched for one episode or chapter: the rule knows which one it is.
async fn shift_of(
    db: &Db,
    mode: Mode,
    series: &SeriesName,
    torrent_id: i64,
    release: &str,
    files: &[String],
) -> Result<f64, IpcError> {
    let wanted: Vec<(i64, String, f64)> = sqlx::query_as(
        "SELECT a.series_id, a.kind, a.number FROM auto_units a JOIN torrents t ON t.infohash = a.infohash \
         WHERE t.id = ?1 AND t.picked_by IS NOT NULL LIMIT 2",
    )
    .bind(torrent_id)
    .fetch_all(&db.reader)
    .await?;
    let [(into, kind, number)] = wanted.as_slice() else {
        return Ok(0.0);
    };
    let said = numbers_in(mode, series, release, files);
    let [(said_kind, said)] = said.as_slice() else {
        return Ok(0.0);
    };
    if said_kind != kind || kind == "volume" {
        return Ok(0.0);
    }
    let rules = merging::rules(db).await?;
    let (landed, moved) = rules.land(series.id, Some((kind, *said)));
    if landed == *into && said + moved as f64 == *number {
        return Ok(0.0);
    }
    // What was put together moves on from here by itself.
    let own = match rules.merge_of(series.id) {
        Some(rule) => number - rule.shift_of(kind).unwrap_or(0) as f64,
        None => *number,
    };
    Ok(own - said)
}

/// The episodes, chapters or volumes that the files of a release say they are, each once.
fn numbers_in(
    mode: Mode,
    series: &SeriesName,
    release: &str,
    files: &[String],
) -> Vec<(&'static str, f64)> {
    let mut out: Vec<(&'static str, f64)> = Vec::new();
    for unit in layout::layout(mode, Some(series), release, files)
        .into_iter()
        .filter_map(|place| place.unit)
    {
        let one = (unit.kind.as_str(), unit.number);
        if !out.contains(&one) {
            out.push(one);
        }
    }
    out
}

/// What each file of a release is, for a series: its kind, its number and the last one it has. `None` for what is no
/// episode or chapter.
pub(crate) async fn units_inside(
    db: &Db,
    mode: Mode,
    series_id: i64,
    release: &str,
    files: &[String],
) -> Result<Vec<Option<(&'static str, f64, f64)>>, IpcError> {
    let Some(series) = series_name(db, series_id).await? else {
        return Err(IpcError::new("not_found", "that series is not known"));
    };
    Ok(layout::layout(mode, Some(&series), release, files)
        .into_iter()
        .map(|place| {
            let unit = place.unit?;
            Some((
                unit.kind.as_str(),
                unit.number,
                unit.to.unwrap_or(unit.number),
            ))
        })
        .collect())
}

/// What is on its way for a series.
pub(crate) async fn units_coming(
    db: &Db,
    series_id: i64,
) -> Result<Vec<(&'static str, f64, f64)>, IpcError> {
    detail::coming_for(db, series_id).await
}

/// Puts a series on the shelf when it is not there.
pub(crate) async fn put_on_shelf(
    conn: &mut sqlx::SqliteConnection,
    series_id: i64,
) -> Result<(), sqlx::Error> {
    filing::join_library(conn, series_id).await
}

/// The episode, chapter or volume that a release name says, and the last one when it has several.
pub(crate) fn unit_named(mode: Mode, release: &str) -> Option<(&'static str, f64, f64)> {
    let unit = detail::named(mode, release)?;
    Some((
        unit.kind.as_str(),
        unit.number,
        unit.to.unwrap_or(unit.number),
    ))
}

/// An opening, a trailer or something else that is no episode.
pub(crate) fn is_extra(release: &str) -> bool {
    layout::is_bonus(release)
}

/// Which series a release is of, when Enten is sure. Only its name says so, and what its `files` in this folder are.
pub async fn guess(
    app: &AppHandle,
    db: &Db,
    mode: Mode,
    release: &str,
    folder: &Path,
    files: &[&str],
) -> Result<Option<i64>, IpcError> {
    let told = inside::of_release(mode, folder, files.iter().copied()).await;
    let form = form_of(mode, files.iter().copied(), &told);
    let found = find_series(Some(app), db, form, release, &[]).await?;
    Ok(found.map(|series| series.id))
}

/// Lists files where they are, under their series, and tells the app. For what came from qBittorrent: it is never
/// moved nor renamed.
pub async fn link_release(
    app: Option<&AppHandle>,
    db: &Db,
    series_id: i64,
    mut release: Release<'_>,
) -> Result<Filed, IpcError> {
    let mode = release.mode;
    leave_infos(&mut release, false);
    let series = series_name(db, series_id)
        .await?
        .ok_or_else(|| IpcError::new("not_found", "that series is not known"))?;
    let told = told_by(&release).await;
    let filed = filing::link(db, &series, release, &told).await?;
    if let Some(app) = app {
        emit_changed(app, mode, filed.series_id.as_slice());
    }
    Ok(filed)
}

/// An info file that comes inside a download is somebody else's: it does not go into the library. What is left of a
/// torrent has its own rules, because the ones that share it need every piece.
fn leave_infos(release: &mut Release<'_>, delete: bool) {
    let delete = delete && !matches!(release.from, From::Torrent(_));
    let folder = release.folder;
    release.files.retain(|file| {
        let ours = !info::is_info(&file.path);
        if !ours
            && delete
            && let Some(path) = crate::safety::contained_path(folder, &file.path)
        {
            let _ = std::fs::remove_file(path);
        }
        ours
    });
}

fn form_of<'a>(
    mode: Mode,
    paths: impl Iterator<Item = &'a str>,
    told: &'a [Option<Inside>],
) -> Form {
    let told = told
        .iter()
        .map(Option::as_ref)
        .chain(std::iter::repeat(None));
    match mode == Mode::Manga && inside::are_novel(paths.zip(told)) {
        true => Form::Novel,
        false => mode.into(),
    }
}

async fn told_by(release: &Release<'_>) -> Vec<Option<Inside>> {
    let files = release.files.iter().map(|file| file.path.as_str());
    inside::of_release(release.mode, release.folder, files).await
}

/// Every folder of the library. The main one of a mode comes before its others.
fn roots(folders: &Folders) -> Vec<Root> {
    let mut roots: Vec<Root> = Vec::new();
    for mode in [Mode::Anime, Mode::Manga] {
        let more = folders.more(mode).iter().map(String::as_str);
        for path in std::iter::once(folders.main(mode)).chain(more) {
            let root = Root::new(mode, path);
            if !roots
                .iter()
                .any(|one| one.mode == mode && one.is(&root.path))
            {
                roots.push(root);
            }
        }
    }
    roots
}

fn paths_of(folders: &Folders) -> Vec<PathBuf> {
    roots(folders).into_iter().map(|root| root.path).collect()
}

async fn places(app: Option<&AppHandle>, app_data: &Path) -> Result<(Folders, Storage), IpcError> {
    let Some(app) = app else {
        let folder = |name: &str| app_data.join(name).to_string_lossy().into_owned();
        return Ok((
            Folders {
                anime: folder("Anime"),
                manga: folder("Manga"),
                more: Default::default(),
            },
            Storage {
                reserve_gb: 5,
                ..Storage::default()
            },
        ));
    };
    let store = app
        .try_state::<SettingsStore>()
        .ok_or_else(|| IpcError::new("settings_io", "settings are not loaded"))?;
    let settings = store.get().await?;
    Ok((settings.folders.clone(), settings.storage.clone()))
}

/// The folders of the library themselves.
pub(crate) async fn own_folders(app: &AppHandle) -> Result<Vec<PathBuf>, IpcError> {
    let (folders, _) = places(Some(app), Path::new("")).await?;
    Ok(paths_of(&folders))
}

/// How files are named (`library.names`), now and before.
async fn naming(app: Option<&AppHandle>, db: &Db) -> Result<Naming, IpcError> {
    Naming::load(db, &saved_names(app).await?).await
}

/// [`naming`], for something that is about to file.
async fn names_to_file(app: Option<&AppHandle>, db: &Db) -> Result<Naming, IpcError> {
    let names = saved_names(app).await?;
    naming::remember(db, &names).await?;
    Naming::load(db, &names).await
}

async fn saved_names(app: Option<&AppHandle>) -> Result<LibraryNames, IpcError> {
    let Some(store) = app.and_then(|app| app.try_state::<SettingsStore>()) else {
        return Ok(LibraryNames::default());
    };
    Ok(store.get().await?.library.names.clone())
}

/// `library_names_preview`. Nothing is saved.
pub async fn preview_names(
    db: &Db,
    names: &LibraryNames,
    hide18: bool,
) -> Result<Vec<NamePreview>, IpcError> {
    naming::preview(db, names, hide18).await
}

/// Enten's own guess, or the user's earlier pick for the same words. `told` is what the files say about themselves.
/// `None` when it is not sure.
async fn find_series(
    app: Option<&AppHandle>,
    db: &Db,
    form: Form,
    release: &str,
    told: &[Option<Inside>],
) -> Result<Option<SeriesName>, IpcError> {
    let mode = form.mode();
    let Some((matcher, sources)) = app.and_then(|app| {
        Some((
            app.try_state::<SeriesMatcher>()?,
            app.try_state::<SourceEngine>()?,
        ))
    }) else {
        return Ok(None);
    };
    let client = sources.http().client();
    let told = || told.iter().flatten();
    let title = title_of(release, mode).map(|(title, _)| title);
    let season = parse(release, mode).season;
    let picked = matcher.picked(db, form, title.as_deref().unwrap_or_default(), season);
    let mut found = picked.await?;
    if let Some(id) = inside::only_id(told()).filter(|_| found.is_none()) {
        let series = SeriesRef::anilist(id);
        let adopted = matcher.adopt(db, Some(&client), mode, &series).await;
        found = answered(adopted.map(Some))?;
    }
    if found.is_none() {
        found = matcher.resolve(db, &client, form, release).await?;
    }
    if let Some(series) = inside::only_series(told()).filter(|_| found.is_none()) {
        let asked = matcher.resolve_title(db, Some(&client), form, &series, None);
        found = answered(asked.await)?;
    }
    match found {
        Some(id) => series_name(db, id).await,
        None => Ok(None),
    }
}

/// `None` when AniList does not answer, or has no such entry.
fn answered(found: Result<Option<i64>, IpcError>) -> Result<Option<i64>, IpcError> {
    match found {
        Err(e)
            if did_not_answer(&e) || e.code == "not_found" || e.code == "tracker_unavailable" =>
        {
            tracing::warn!(error = %e.message, "a file names a series AniList did not answer for");
            Ok(None)
        }
        other => other,
    }
}

/// What a series is called on disk and in release names. Never the user's own title, which is only for showing.
async fn series_name(db: &Db, id: i64) -> Result<Option<SeriesName>, IpcError> {
    type Row = (String, Option<String>, Option<i64>, Option<i64>);
    let row: Option<Row> = sqlx::query_as(
        "SELECT COALESCE(NULLIF(title_english, ''), title_romaji), format, total_units, season_year FROM series WHERE id = ?1",
    )
    .bind(id)
    .fetch_optional(&db.reader)
    .await?;
    let Some((title, format, units, year)) = row else {
        return Ok(None);
    };
    let titles: Vec<(String, f64, String)> = sqlx::query_as(
        "SELECT kind, number, title FROM units WHERE series_id = ?1 AND kind IN ('episode', 'chapter', 'volume') \
           AND title <> ''",
    )
    .bind(id)
    .fetch_all(&db.reader)
    .await?;
    let kind = |kind: &str| match kind {
        "episode" => UnitKind::Episode,
        "volume" => UnitKind::Volume,
        _ => UnitKind::Chapter,
    };
    Ok(Some(SeriesName {
        id,
        title,
        single: units == Some(1)
            || matches!(format.as_deref(), Some("MOVIE" | "ONE_SHOT")) && units.is_none(),
        year,
        unit_titles: titles
            .into_iter()
            .map(|(named, number, title)| (kind(&named), number, title))
            .collect(),
        shift: 0.0,
    }))
}

/// `library_list`.
pub async fn list(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<LibraryItem>, IpcError> {
    items::list(db, mode, hide18).await
}

/// `categories_list`.
pub async fn categories(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<Category>, IpcError> {
    categories::list(db, mode, hide18).await
}

/// `franchise_groups`.
pub async fn franchises(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<Franchise>, IpcError> {
    franchise::groups(db, mode, hide18).await
}

/// `duplicates_list`.
pub async fn duplicates(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<Duplicate>, IpcError> {
    duplicates::list(db, mode, hide18).await
}

/// `enten:library-changed`. No ids: ask for the whole library again.
pub fn emit_changed(app: &AppHandle, mode: Mode, series_ids: &[i64]) {
    tell_changed(app, json!({ "mode": mode, "seriesIds": series_ids }));
}

fn tell_changed(app: &AppHandle, what: serde_json::Value) {
    if library_events_allowed(app) {
        let _ = app.emit("enten:library-changed", what);
    }
    if let Some(library) = app.try_state::<Library>() {
        library.infos_due();
    }
    if let Some(pictures) = app.try_state::<Pictures>() {
        pictures.due();
    }
}

/// What a file name says about the mode it belongs to. `None` for one Enten does not play or read.
pub fn mode_of_file(path: &str) -> Option<Mode> {
    layout::mode_of(path)
}

/// The chapter or volume that a name says it is. `path` is a file, or the folder of its pages.
pub(crate) fn book_unit(path: &str) -> Option<(&'static str, f64, Option<f64>)> {
    let unit = names::called(Mode::Manga, path).unit?;
    Some((unit.kind.as_str(), unit.number, unit.to))
}

/// The first file a torrent brought or shares, for "Show in folder".
pub async fn first_file(db: &Db, torrent_id: i64) -> Result<Option<String>, IpcError> {
    let path = sqlx::query_scalar(
        "SELECT f.path FROM files f JOIN torrent_files tf ON tf.id = f.torrent_file_id \
             OR tf.id IN (SELECT torrent_file_id FROM shared_files WHERE file_id = f.id) \
         WHERE tf.torrent_id = ?1 AND f.missing_at IS NULL \
         UNION SELECT path FROM files WHERE torrent_id = ?1 AND torrent_file_id IS NULL AND missing_at IS NULL \
         ORDER BY 1 LIMIT 1",
    )
    .bind(torrent_id)
    .fetch_optional(&db.reader)
    .await?;
    Ok(path)
}

/// Whose files `delete_files` deletes.
#[derive(Debug, Clone, Copy)]
pub enum Brought {
    ByTorrent(i64),
    ByDirect(i64),
}

/// Sends to the recycle bin what one download brought, and removes the folders that leaves empty. A file that cannot
/// go, because a player has it open or its drive has no bin, keeps its row.
pub async fn delete_files(
    app: Option<&AppHandle>,
    db: &Db,
    app_data: &Path,
    brought: Brought,
) -> Result<(), IpcError> {
    let (query, id) = match brought {
        Brought::ByTorrent(id) => (
            "SELECT id, path, series_id FROM files WHERE torrent_id = ?1",
            id,
        ),
        Brought::ByDirect(id) => (
            "SELECT f.id, f.path, f.series_id FROM files f JOIN http_transfers h ON h.file_id = f.id WHERE h.id = ?1",
            id,
        ),
    };
    let rows: Vec<(i64, String, Option<i64>)> =
        sqlx::query_as(query).bind(id).fetch_all(&db.reader).await?;
    if rows.is_empty() {
        return Ok(());
    }
    // A torrent does this itself, before it comes here.
    if let (Brought::ByDirect(_), Some(app)) = (brought, app)
        && let Some(engine) = app.try_state::<TorrentEngine>()
    {
        let files: Vec<i64> = rows.iter().map(|row| row.0).collect();
        engine.library_changed(Some(app), db, &files).await?;
    }
    let (folders, _) = places(app, app_data).await?;
    let roots: Arc<[PathBuf]> = paths_of(&folders).into();
    let paths: Vec<PathBuf> = rows.iter().map(|row| PathBuf::from(&row.1)).collect();
    let fates = bin_all(paths, Arc::clone(&roots)).await;
    let mut gone = Vec::new();
    let mut series: Vec<i64> = Vec::new();
    let mut moved: Vec<(i64, PathBuf, Option<i64>)> = Vec::new();
    for ((id, path, series_id), fate) in rows.into_iter().zip(fates) {
        match fate {
            Fate::Stays => continue,
            Fate::Gone => {}
            Fate::Missing => {
                // It may have moved to another folder since the rows were read.
                let now: Option<String> =
                    sqlx::query_scalar("SELECT path FROM files WHERE id = ?1")
                        .bind(id)
                        .fetch_optional(&db.reader)
                        .await?;
                if let Some(now) = now.filter(|now| *now != path) {
                    moved.push((id, PathBuf::from(now), series_id));
                    continue;
                }
            }
        }
        gone.push(id);
        series.extend(series_id);
    }
    let paths: Vec<PathBuf> = moved.iter().map(|one| one.1.clone()).collect();
    let fates = bin_all(paths, roots).await;
    for ((id, _, series_id), fate) in moved.into_iter().zip(fates) {
        if fate != Fate::Stays {
            gone.push(id);
            series.extend(series_id);
        }
    }
    series.sort_unstable();
    series.dedup();
    let touched = series.clone();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM files WHERE id IN (SELECT value FROM json_each(?1))")
                .bind(json_ids(&gone))
                .execute(&mut *conn)
                .await?;
            for id in touched {
                filing::count_files(conn, id).await?;
            }
            Ok(())
        })
    })
    .await?;
    if let Some(app) = app {
        for mode in modes_of(db, &series).await? {
            emit_changed(app, mode, &series);
        }
    }
    Ok(())
}

/// What became of a file that should go.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Fate {
    Gone,
    /// It was not there.
    Missing,
    /// It could not go: a player has it open, or its drive has no bin.
    Stays,
}

/// Sends files to the recycle bin in one go, as everything else that leaves the library, and removes the folders that
/// are empty without them. On a thread for slow work: a disk that sleeps takes seconds to answer, and a season of
/// manga is thousands of files.
async fn bin_all(paths: Vec<PathBuf>, roots: Arc<[PathBuf]>) -> Vec<Fate> {
    let work = move || {
        let there: Vec<bool> = paths.iter().map(|path| path.exists()).collect();
        let going = paths.iter().zip(&there).filter(|(_, there)| **there);
        let going: Vec<PathBuf> = going.map(|(path, _)| path.clone()).collect();
        let binned = if going.is_empty() {
            Ok(())
        } else if cfg!(test) {
            // The tests delete: they must not fill the bin of who runs them.
            let deleted = going.iter().try_for_each(std::fs::remove_file);
            deleted.map_err(|e| e.to_string())
        } else {
            trash::delete_all(edit::whole_folders(going)).map_err(|e| e.to_string())
        };
        if let Err(e) = binned {
            tracing::warn!(error = %e, "files of a download could not go to the bin");
        }
        let fate = |(path, was_there): (&PathBuf, bool)| {
            if path.exists() {
                return Fate::Stays;
            }
            remove_empty_parents(path, &roots);
            if was_there { Fate::Gone } else { Fate::Missing }
        };
        paths.iter().zip(there).map(fate).collect()
    };
    // Without an answer nothing is taken for gone.
    tokio::task::spawn_blocking(work).await.unwrap_or_default()
}

/// Goes up from a deleted file and removes the folders that are empty now. Never a mode's own folder, nor anything
/// outside of one.
fn remove_empty_parents(path: &Path, roots: &[PathBuf]) {
    let mut dir = path.parent();
    while let Some(folder) = dir {
        let inside = roots
            .iter()
            .any(|root| folder.starts_with(root) && folder != root);
        if !inside {
            return;
        }
        // One that is not there went to the bin whole: its parents may be empty now.
        let removed = std::fs::remove_dir(folder).or_else(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                return Err(e);
            }
            info::let_go(folder);
            std::fs::remove_dir(folder)
        });
        match removed {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return,
            _ => {}
        }
        dir = folder.parent();
    }
}

async fn modes_of(db: &Db, series_ids: &[i64]) -> Result<Vec<Mode>, IpcError> {
    let modes: Vec<String> = sqlx::query_scalar(
        "SELECT DISTINCT mode FROM series WHERE id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(series_ids))
    .fetch_all(&db.reader)
    .await?;
    Ok(modes.iter().map(|mode| Mode::from_label(mode)).collect())
}

/// A library file on its way to someone else.
pub struct Shareable {
    /// The file, or the folder of a chapter made of images.
    pub path: PathBuf,
    pub mode: Mode,
    /// The torrent it came from, while that one is still in the list.
    pub torrent_id: Option<i64>,
    /// That torrent for a chapter Enten packed: it has the images, and cannot share this file.
    pub packed_from: Option<i64>,
}

pub async fn shareable(
    app: Option<&AppHandle>,
    db: &Db,
    file_id: i64,
) -> Result<Shareable, IpcError> {
    type Row = (
        String,
        Option<i64>,
        Option<String>,
        Option<i64>,
        Option<i64>,
    );
    let row: Option<Row> = sqlx::query_as(
        "SELECT f.path, f.missing_at, s.mode, tf.torrent_id, f.torrent_id FROM files f \
         LEFT JOIN series s ON s.id = f.series_id LEFT JOIN torrent_files tf ON tf.id = f.torrent_file_id \
         WHERE f.id = ?1",
    )
    .bind(file_id)
    .fetch_optional(&db.reader)
    .await?;
    let (path, missing_at, mode, torrent_id, brought_by) =
        row.ok_or_else(|| IpcError::new("not_found", "that file is not in the library"))?;
    let path = PathBuf::from(path);
    if missing_at.is_some() || !path.is_file() {
        return Err(IpcError::new("file_missing", "The file is not there."));
    }
    let mode = match mode {
        Some(mode) => Mode::from_label(&mode),
        None => {
            let (folders, _) = places(app, Path::new("")).await?;
            let key = path_key(&path.to_string_lossy());
            let manga = |root: &Root| root.mode == Mode::Manga && root.holds(&key);
            if roots(&folders).iter().any(manga) {
                Mode::Manga
            } else {
                Mode::Anime
            }
        }
    };
    let whole = match path.parent() {
        Some(folder) if torrent_id.is_none() && layout::is_page(&path.to_string_lossy()) => {
            folder.to_path_buf()
        }
        _ => path,
    };
    Ok(Shareable {
        path: whole,
        mode,
        torrent_id,
        packed_from: brought_by.filter(|_| torrent_id.is_none()),
    })
}
