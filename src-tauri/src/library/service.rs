//! When the library is scanned (`docs/reference/library.md` §3): at launch, on *Scan now*, and shortly after something
//! changed in its folders.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Manager};
use tokio::sync::{Mutex, Notify, mpsc};

use super::categories::{self, Category, CategoryChange};
use super::detail::{self, SeriesDetail};
use super::duplicates::{self, Cleaned};
use super::edit::{self, Change};
use super::filing::blocking;
use super::folders::{self, LibraryFolder};
use super::items::{self, LibraryItem};
use super::lost::{self, Lost, LostFile, Restored};
use super::many::{self, ManyChange};
use super::order;
use super::progress::{self, Progress, Step};
use super::scan::{Report, Root, is_hidden, scan};
use super::sorting::{Desk, Matched, UnsortedFile, unsorted};
use super::{emit_changed, modes_of, paths_of, places, roots};
use crate::db::Db;
use crate::engine::TorrentEngine;
use crate::error::IpcError;
use crate::series::{SeriesMatcher, covers};
use crate::settings::{Mode, SettingsStore, Storage};
use crate::sources::SourceEngine;

/// A scan waits until the folders have been quiet for this long.
const QUIET: Duration = Duration::from_secs(2);
/// Unless they never are: a long copy still shows up now and then.
const LONGEST_WAIT: Duration = Duration::from_secs(60);
/// How often to look for a folder that was not there.
const RETURN_CHECK: Duration = Duration::from_secs(30);
/// *Scan now* answers after this long, even when AniList still has names to look at.
const ANSWER_WITHIN: Duration = Duration::from_secs(10);
/// A folder whose watcher keeps failing, a network share for example, is let go after this many times.
const MOST_BREAKS: u32 = 5;
/// `enten:library-changed` comes at most this often.
const EVENT_EVERY: Duration = Duration::from_secs(1);

/// `library_scan`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanSummary {
    pub added: usize,
    pub missing: usize,
    pub unsorted: usize,
    /// Folders that could not be reached. Nothing in them was marked missing.
    pub offline: Vec<Mode>,
}

/// The scans of the library, and what they wait for each other with.
#[derive(Clone, Default)]
pub struct Library(Arc<Inner>);

#[derive(Default)]
struct Inner {
    scanning: Mutex<()>,
    /// Two sorts at once would ask AniList the same things.
    sorting: Mutex<()>,
    folders_changed: Notify,
    /// One change of the list of folders at a time.
    folders: Mutex<()>,
}

impl Library {
    /// Scans now, and from then on whenever something changes.
    pub fn start(&self, app: AppHandle, db: Db) {
        let library = self.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(e) = crate::series::complete_units(&db).await {
                tracing::warn!(error = %e.message, "listing the episodes of the library failed");
            }
            library.follow(&app, &db).await;
        });
    }

    /// The user chose another folder.
    pub fn folders_changed(&self) {
        self.0.folders_changed.notify_one();
    }

    /// `library_folders`.
    pub async fn folders(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
    ) -> Result<Vec<LibraryFolder>, IpcError> {
        let (folders, _) = places(Some(app), Path::new("")).await?;
        folders::list(db, &roots(&folders), mode).await
    }

    /// `library_folder_add`. The scan that follows finds what is in it.
    pub async fn add_folder(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        path: String,
    ) -> Result<Vec<LibraryFolder>, IpcError> {
        {
            let _changing = self.0.folders.lock().await;
            let (now, _) = places(Some(app), Path::new("")).await?;
            let mut more = now.more(mode).to_vec();
            if more.len() >= folders::MOST {
                return Err(IpcError::new(
                    "invalid_args",
                    format!("at most {} more folders", folders::MOST),
                ));
            }
            let app_data = app
                .path()
                .app_data_dir()
                .map_err(|e| IpcError::new("internal", e.to_string()))?;
            let there = roots(&now);
            let aside = folders::is_aside(db, mode, &path).await?;
            let folder = blocking(move || {
                Ok(folders::check(
                    &path,
                    &there,
                    &folders::not_for_media(&app_data),
                    aside,
                ))
            })
            .await??;
            more.push(folder.to_string_lossy().into_owned());
            save_more(app, mode, more).await?;
        }
        self.folders_changed();
        self.folders(app, db, mode).await
    }

    /// `library_folder_remove`. Nothing on the disk is touched.
    pub async fn remove_folder(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        path: &str,
    ) -> Result<Vec<LibraryFolder>, IpcError> {
        {
            let _changing = self.0.folders.lock().await;
            let engine = app.state::<TorrentEngine>();
            // As in `remove`.
            let _scanning = self.0.scanning.lock().await;
            let _moving = engine.filing_lock().lock().await;
            let (now, _) = places(Some(app), Path::new("")).await?;
            let folder = Root::new(mode, path);
            let more = now.more(mode).to_vec();
            let left: Vec<String> = more
                .iter()
                .filter(|one| !folder.is(Path::new(one)))
                .cloned()
                .collect();
            if left.len() == more.len() {
                return Err(IpcError::new(
                    "not_found",
                    "that is not one of the other folders of the library",
                ));
            }
            let others: Vec<Root> = roots(&now)
                .into_iter()
                .filter(|root| !(root.mode == mode && root.is(&folder.path)))
                .collect();
            let files = folders::files_in(db, &folder, &others).await?;
            engine.library_changed(Some(app), db, &files).await?;
            // First the rows: a crash before the settings are saved brings them back.
            let series = folders::put_aside(db, &folder, files).await?;
            if let Err(e) = save_more(app, mode, left).await {
                folders::bring_back(db, &roots(&now)).await?;
                return Err(e);
            }
            tracing::info!(series = series.len(), "a folder left the library");
        }
        self.folders_changed();
        emit_changed(app, mode, &[]);
        self.folders(app, db, mode).await
    }

    /// *Scan now*. Files without a series are tried again.
    pub async fn scan_now(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Option<Mode>,
    ) -> Result<ScanSummary, IpcError> {
        let report = self.look(app, db, mode, true).await?;
        let sorting = {
            let (library, app, db) = (self.clone(), app.clone(), db.clone());
            tauri::async_runtime::spawn(async move { library.sort(&app, &db, None).await })
        };
        // It goes on by itself when it takes longer: AniList answers one name every two seconds.
        if let Ok(done) = tokio::time::timeout(ANSWER_WITHIN, sorting).await {
            done.map_err(|e| IpcError::new("internal", e.to_string()))??;
        }
        let mut unsorted = 0;
        for wanted in [Mode::Anime, Mode::Manga] {
            if mode.is_none_or(|mode| mode == wanted) {
                unsorted += self.unsorted(app, db, wanted).await?.len();
            }
        }
        Ok(ScanSummary {
            added: report.added.len(),
            missing: report.missing,
            unsorted,
            offline: report.offline,
        })
    }

    /// `library_unsorted`.
    pub async fn unsorted(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
    ) -> Result<Vec<UnsortedFile>, IpcError> {
        let (folders, _) = places(Some(app), Path::new("")).await?;
        unsorted(db, &roots(&folders), mode, &app.state::<SeriesMatcher>()).await
    }

    /// `library_match`.
    pub async fn pick(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        ids: &[i64],
        anilist_id: i64,
    ) -> Result<Matched, IpcError> {
        let (folders, storage) = places(Some(app), Path::new("")).await?;
        let matched = with_desk(app, db, &roots(&folders), &storage, async |desk| {
            desk.pick(mode, ids, anilist_id).await
        })
        .await?;
        // Sharing reads the files where they are now.
        app.state::<TorrentEngine>()
            .library_changed(Some(app), db, &[])
            .await?;
        let mut series = matched.left.clone();
        series.push(matched.series_id);
        emit_changed(app, mode, &series);
        // Other files with that name have a series now too.
        let (library, app, db) = (self.clone(), app.clone(), db.clone());
        tauri::async_runtime::spawn(async move {
            if let Err(e) = library.sort(&app, &db, None).await {
                tracing::warn!(error = %e.message, "matching the library failed");
            }
        });
        Ok(matched)
    }

    /// `library_set`.
    pub async fn set(
        &self,
        app: &AppHandle,
        db: &Db,
        series_id: i64,
        change: Change,
    ) -> Result<LibraryItem, IpcError> {
        let mode = edit::mode_of(db, series_id).await?;
        edit::set(db, series_id, change).await?;
        emit_changed(app, mode, &[series_id]);
        items::one(db, series_id)
            .await?
            .ok_or_else(|| IpcError::new("not_found", "that series is not in the library"))
    }

    /// `library_set_many`. Answers with the ones that are still in the library.
    pub async fn set_many(
        &self,
        app: &AppHandle,
        db: &Db,
        series_ids: Vec<i64>,
        change: ManyChange,
    ) -> Result<Vec<LibraryItem>, IpcError> {
        let mode = many::set_many(db, series_ids.clone(), change).await?;
        emit_changed(app, mode, &series_ids);
        many::these(db, mode, &series_ids).await
    }

    /// `series_cover_set`.
    pub async fn set_cover(
        &self,
        app: &AppHandle,
        db: &Db,
        series_id: i64,
        image: Option<&str>,
        color: Option<String>,
    ) -> Result<(), IpcError> {
        let mode = edit::mode_of(db, series_id).await?;
        covers::set(db, series_id, image, color).await?;
        emit_changed(app, mode, &[series_id]);
        Ok(())
    }

    /// `favorite_set`, for a series.
    pub async fn set_favorite(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        series_id: i64,
        on: bool,
    ) -> Result<(), IpcError> {
        edit::set_favorite(db, mode, series_id, on).await?;
        emit_changed(app, mode, &[series_id]);
        Ok(())
    }

    /// `category_save`.
    pub async fn save_category(
        &self,
        app: &AppHandle,
        db: &Db,
        id: Option<i64>,
        mode: Mode,
        change: CategoryChange,
    ) -> Result<Category, IpcError> {
        let saved = categories::save(db, id, mode, change).await?;
        emit_changed(app, mode, &[]);
        Ok(saved)
    }

    /// `category_remove`.
    pub async fn remove_category(&self, app: &AppHandle, db: &Db, id: i64) -> Result<(), IpcError> {
        let mode = categories::remove(db, id).await?;
        emit_changed(app, mode, &[]);
        Ok(())
    }

    /// `categories_reorder`.
    pub async fn reorder_categories(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        ids: Vec<i64>,
    ) -> Result<(), IpcError> {
        categories::reorder(db, mode, ids).await?;
        emit_changed(app, mode, &[]);
        Ok(())
    }

    /// `category_put`.
    pub async fn put_in_category(
        &self,
        app: &AppHandle,
        db: &Db,
        id: i64,
        series_ids: Vec<i64>,
        on: bool,
    ) -> Result<(), IpcError> {
        let mode = categories::put(db, id, series_ids.clone(), on).await?;
        emit_changed(app, mode, &series_ids);
        Ok(())
    }

    /// `category_arrange`.
    pub async fn arrange_category(
        &self,
        app: &AppHandle,
        db: &Db,
        id: i64,
        series_ids: Vec<i64>,
    ) -> Result<(), IpcError> {
        let mode = categories::arrange(db, id, series_ids.clone()).await?;
        emit_changed(app, mode, &series_ids);
        Ok(())
    }

    /// `plan_reorder`.
    pub async fn reorder_plan(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        series_ids: Vec<i64>,
    ) -> Result<(), IpcError> {
        order::reorder_plan(db, mode, series_ids.clone()).await?;
        emit_changed(app, mode, &series_ids);
        Ok(())
    }

    /// `plan_star`.
    pub async fn star(
        &self,
        app: &AppHandle,
        db: &Db,
        series_id: i64,
        starred: bool,
    ) -> Result<(), IpcError> {
        let mode = edit::mode_of(db, series_id).await?;
        order::star(db, mode, series_id, starred).await?;
        emit_changed(app, mode, &[series_id]);
        Ok(())
    }

    /// `favorites_reorder`, for series.
    pub async fn reorder_favorites(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        series_ids: Vec<i64>,
    ) -> Result<(), IpcError> {
        order::reorder_favorites(db, mode, series_ids.clone()).await?;
        emit_changed(app, mode, &series_ids);
        Ok(())
    }

    /// `library_remove`. When a file cannot go to the bin the series stays, with what is left of it.
    pub async fn remove(
        &self,
        app: &AppHandle,
        db: &Db,
        series_id: i64,
        delete_files: bool,
    ) -> Result<(), IpcError> {
        let mode = edit::mode_of(db, series_id).await?;
        if delete_files {
            let engine = app.state::<TorrentEngine>();
            // Nothing files or moves meanwhile, and no scan finds half of it gone.
            let _scanning = self.0.scanning.lock().await;
            let _moving = engine.filing_lock().lock().await;
            let (folders, _) = places(Some(app), Path::new("")).await?;
            let files = edit::files_of(db, series_id).await?;
            engine.library_changed(Some(app), db, &files.ids()).await?;
            let roots = paths_of(&folders);
            let binned = edit::bin_files(db, roots, vec![series_id], files, |paths| {
                trash::delete_all(paths).map_err(|e| e.to_string())
            })
            .await;
            if let Err(e) = binned {
                emit_changed(app, mode, &[series_id]);
                return Err(e);
            }
        }
        edit::remove(db, series_id).await?;
        emit_changed(app, mode, &[series_id]);
        Ok(())
    }

    /// `duplicates_clean`. All of them, or none: one file of each episode has to stay. A file that cannot go stays too.
    pub async fn clean_duplicates(
        &self,
        app: &AppHandle,
        db: &Db,
        file_ids: &[i64],
    ) -> Result<Cleaned, IpcError> {
        let engine = app.state::<TorrentEngine>();
        // As in `remove`.
        let _scanning = self.0.scanning.lock().await;
        let _moving = engine.filing_lock().lock().await;
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let roots = paths_of(&folders);
        let plan = duplicates::plan(db, file_ids).await?;
        // Before the sharing ends, and again: that can take a while.
        plan.check().await?;
        engine.library_changed(Some(app), db, &plan.ids()).await?;
        plan.check().await?;
        let (files, cleaned) = plan.files();
        let binned = edit::bin_files(db, roots, plan.series.clone(), files, |paths| {
            trash::delete_all(paths).map_err(|e| e.to_string())
        })
        .await;
        for mode in modes_of(db, &plan.series).await? {
            emit_changed(app, mode, &plan.series);
        }
        binned.map(|()| cleaned)
    }

    /// `duplicates_keep`.
    pub async fn keep_duplicates(
        &self,
        app: &AppHandle,
        db: &Db,
        unit_id: i64,
        keep: bool,
    ) -> Result<(), IpcError> {
        let (series_id, mode) = progress::series_of(db, unit_id).await?;
        duplicates::keep(db, unit_id, keep).await?;
        emit_changed(app, mode, &[series_id]);
        Ok(())
    }

    /// `lost_list`.
    pub async fn lost(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        hide18: bool,
    ) -> Result<Vec<LostFile>, IpcError> {
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let roots = paths_of(&folders);
        let engine = app.state::<TorrentEngine>();
        let lost = lost::list(db, &engine, &roots, Some(mode), hide18).await?;
        Ok(lost.into_iter().map(|one| one.shown).collect())
    }

    /// The ones of these that are lost now. A file that came back meanwhile, or is on its way, is not.
    async fn still_lost(app: &AppHandle, db: &Db, file_ids: &[i64]) -> Result<Vec<Lost>, IpcError> {
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let roots = paths_of(&folders);
        let engine = app.state::<TorrentEngine>();
        let mut lost = lost::list(db, &engine, &roots, None, false).await?;
        lost.retain(|one| file_ids.contains(&one.shown.file.id));
        Ok(lost)
    }

    /// `lost_restore`.
    pub async fn restore_lost(
        &self,
        app: &AppHandle,
        db: &Db,
        max_active: u32,
        file_ids: &[i64],
    ) -> Result<Restored, IpcError> {
        let lost = Self::still_lost(app, db, file_ids).await?;
        let engine = app.state::<TorrentEngine>();
        let restored = lost::restore(Some(app), db, &engine, max_active, &lost).await;
        Self::tell(app, db, &lost).await?;
        restored
    }

    /// `lost_forget`.
    pub async fn forget_lost(
        &self,
        app: &AppHandle,
        db: &Db,
        file_ids: &[i64],
    ) -> Result<(), IpcError> {
        // A scan that is on its way has read these rows, and would write them back.
        let _scanning = self.0.scanning.lock().await;
        let lost = Self::still_lost(app, db, file_ids).await?;
        lost::forget(db, &lost).await?;
        Self::tell(app, db, &lost).await
    }

    async fn tell(app: &AppHandle, db: &Db, lost: &[Lost]) -> Result<(), IpcError> {
        let mut series: Vec<i64> = lost.iter().map(|one| one.shown.series_id).collect();
        series.dedup();
        for mode in modes_of(db, &series).await? {
            emit_changed(app, mode, &series);
        }
        Ok(())
    }

    /// The Library filters by what AniList says of each series. What is not known yet is asked for, without waiting for it.
    pub fn fill_facts(&self, app: &AppHandle, db: &Db, mode: Mode) {
        let (app, db) = (app.clone(), db.clone());
        tauri::async_runtime::spawn(async move {
            let client = app.state::<SourceEngine>().http().client();
            let matcher = app.state::<SeriesMatcher>();
            let told = |ids: &[i64]| emit_changed(&app, mode, ids);
            if let Err(e) = matcher.fill_facts(&db, &client, mode, told).await {
                tracing::warn!(error = %e.message, "asking AniList about the library failed");
            }
        });
    }

    /// `series_open`: the local id of an AniList entry, stored when it is new. It does not join the library.
    pub async fn open(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        anilist_id: i64,
    ) -> Result<i64, IpcError> {
        let client = app.state::<SourceEngine>().http().client();
        app.state::<SeriesMatcher>()
            .adopt(db, Some(&client), mode, anilist_id)
            .await
    }

    /// `series_get`. What AniList says is asked for again when it is a day old, without waiting for it.
    pub async fn detail(
        &self,
        app: &AppHandle,
        db: &Db,
        id: i64,
        hide18: bool,
    ) -> Result<SeriesDetail, IpcError> {
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let roots = paths_of(&folders);
        let found = detail::get(db, &roots, id, hide18).await?;
        let mut page = found.page;
        let Some(anilist_id) = found.anilist_id else {
            return Ok(page);
        };
        let mode = found.mode;
        let ask = || {
            let (app, db) = (app.clone(), db.clone());
            tauri::async_runtime::spawn(async move {
                let client = app.state::<SourceEngine>().http().client();
                let matcher = app.state::<SeriesMatcher>();
                if let Err(e) = matcher.refresh(&db, &client, mode, id, anilist_id).await {
                    tracing::warn!(error = %e.message, "asking AniList about a series failed");
                }
                // Also when it did not answer: the page says so.
                emit_changed(&app, mode, &[id]);
            });
        };
        page.anilist = app.state::<SeriesMatcher>().freshness(
            id,
            found.detail.as_ref(),
            found.next_airing_at,
            ask,
        );
        Ok(page)
    }

    /// `progress_set`.
    pub async fn set_progress(
        &self,
        app: &AppHandle,
        db: &Db,
        unit_id: i64,
        step: Step,
    ) -> Result<Progress, IpcError> {
        let (series_id, mode) = progress::series_of(db, unit_id).await?;
        let progress = progress::set(db, series_id, unit_id, step).await?;
        emit_changed(app, mode, &[series_id]);
        Ok(progress)
    }

    /// `units_mark_upto`.
    pub async fn mark_upto(&self, app: &AppHandle, db: &Db, unit_id: i64) -> Result<u64, IpcError> {
        let (series_id, mode) = progress::series_of(db, unit_id).await?;
        let changed = progress::mark_upto(db, series_id, unit_id).await?;
        emit_changed(app, mode, &[series_id]);
        Ok(changed)
    }

    /// `units_set_done`.
    pub async fn set_done(
        &self,
        app: &AppHandle,
        db: &Db,
        series_id: i64,
        done: u32,
    ) -> Result<u64, IpcError> {
        let mode = edit::mode_of(db, series_id).await?;
        let changed = progress::set_done(db, series_id, done).await?;
        emit_changed(app, mode, &[series_id]);
        Ok(changed)
    }

    /// The first half of a scan: the disk.
    async fn look(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Option<Mode>,
        full: bool,
    ) -> Result<Report, IpcError> {
        let _scanning = self.0.scanning.lock().await;
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let roots = roots(&folders);
        let back = folders::bring_back(db, &roots).await?;
        let report = scan(db, &roots, mode, full).await?;
        if report.changed() || back {
            app.state::<TorrentEngine>()
                .library_changed(Some(app), db, &report.lost)
                .await?;
            // Without ids: files without a series are part of the library too.
            for changed in [Mode::Anime, Mode::Manga] {
                if mode.is_none_or(|mode| mode == changed) {
                    emit_changed(app, changed, &[]);
                }
            }
        }
        Ok(report)
    }

    /// The second half: a series for the files that have none, the ones in `only` or all.
    async fn sort(&self, app: &AppHandle, db: &Db, only: Option<&[i64]>) -> Result<(), IpcError> {
        let _sorting = self.0.sorting.lock().await;
        let (folders, storage) = places(Some(app), Path::new("")).await?;
        let mut news = Linked::new(app);
        let sorted = with_desk(app, db, &roots(&folders), &storage, async |desk| {
            desk.sort(only, |mode, id| news.add(mode, id)).await
        })
        .await;
        let linked = news.any;
        news.send();
        if linked {
            app.state::<TorrentEngine>()
                .library_changed(Some(app), db, &[])
                .await?;
        }
        sorted
    }

    async fn scan_and_sort(&self, app: &AppHandle, db: &Db, full: bool) -> Result<bool, IpcError> {
        let report = self.look(app, db, None, full).await?;
        let mut fresh = report.added;
        fresh.extend(report.moved);
        if full || !fresh.is_empty() {
            let (library, app, db) = (self.clone(), app.clone(), db.clone());
            // Not waited for: the folders are still watched while AniList is asked.
            tauri::async_runtime::spawn(async move {
                let only = (!full).then_some(fresh.as_slice());
                if let Err(e) = library.sort(&app, &db, only).await {
                    tracing::warn!(error = %e.message, "matching the library failed");
                }
            });
        }
        Ok(report.again)
    }

    async fn follow(&self, app: &AppHandle, db: &Db) {
        // One place is enough: it only says that something changed.
        let (tx, mut changes) = mpsc::channel(1);
        let mut eyes = Eyes::new(tx);
        let mut full = true;
        eyes.update(app).await;
        loop {
            let again = match self.scan_and_sort(app, db, full).await {
                Ok(again) => again,
                Err(e) => {
                    tracing::warn!(error = %e.message, "scanning the library failed");
                    false
                }
            };
            loop {
                tokio::select! {
                    Some(()) = changes.recv() => {
                        wait_for_quiet(&mut changes, QUIET, LONGEST_WAIT).await;
                        full = false;
                        break;
                    }
                    () = self.0.folders_changed.notified() => {
                        if let Some(news) = eyes.update(app).await {
                            full = news == News::Folder;
                            break;
                        }
                    }
                    () = tokio::time::sleep(RETURN_CHECK) => {
                        if let Some(news) = eyes.update(app).await {
                            full = news == News::Folder;
                            break;
                        }
                        if again {
                            full = false;
                            break;
                        }
                    }
                }
            }
        }
    }
}

async fn save_more(app: &AppHandle, mode: Mode, more: Vec<String>) -> Result<(), IpcError> {
    let store = app.state::<SettingsStore>();
    let patch = json!({ "folders": { "more": { mode.as_str(): more } } });
    store.set(patch).await?;
    Ok(())
}

async fn wait_for_quiet(changes: &mut mpsc::Receiver<()>, quiet: Duration, longest: Duration) {
    let from = Instant::now();
    while from.elapsed() < longest
        && matches!(
            tokio::time::timeout(quiet, changes.recv()).await,
            Ok(Some(()))
        )
    {}
}

async fn with_desk<T>(
    app: &AppHandle,
    db: &Db,
    roots: &[Root],
    storage: &Storage,
    work: impl AsyncFnOnce(Desk<'_>) -> Result<T, IpcError>,
) -> Result<T, IpcError> {
    let client = app.state::<SourceEngine>().http().client();
    let matcher = app.state::<SeriesMatcher>();
    let engine = app.state::<TorrentEngine>();
    work(Desk {
        db,
        roots,
        storage,
        matcher: &matcher,
        client: Some(&client),
        moving: engine.filing_lock(),
    })
    .await
}

/// Gathers the series that got files, so the page hears of many at once.
struct Linked<'a> {
    app: &'a AppHandle,
    series: BTreeSet<(bool, i64)>,
    sent: Instant,
    any: bool,
}

impl<'a> Linked<'a> {
    fn new(app: &'a AppHandle) -> Self {
        Self {
            app,
            series: BTreeSet::new(),
            sent: Instant::now(),
            any: false,
        }
    }

    fn add(&mut self, mode: Mode, id: i64) {
        self.any = true;
        self.series.insert((mode == Mode::Manga, id));
        if self.sent.elapsed() >= EVENT_EVERY {
            self.send();
        }
    }

    fn send(&mut self) {
        for mode in [Mode::Anime, Mode::Manga] {
            let ids: Vec<i64> = self
                .series
                .iter()
                .filter(|(manga, _)| *manga == (mode == Mode::Manga))
                .map(|(_, id)| *id)
                .collect();
            if !ids.is_empty() {
                emit_changed(self.app, mode, &ids);
            }
        }
        self.series.clear();
        self.sent = Instant::now();
    }
}

/// Why the folders need a scan that no change asked for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum News {
    /// The watcher stopped for a moment.
    Gap,
    /// The folder is new, or it is back.
    Folder,
}

/// The watchers on the folders, one for each mode.
struct Eyes {
    tx: mpsc::Sender<()>,
    on: Vec<Eye>,
}

struct Eye {
    path: PathBuf,
    /// Works for as long as it is kept. `None` for a folder that is not there, or that this system cannot watch.
    _watcher: Option<RecommendedWatcher>,
    there: bool,
    /// The watcher said that it stopped working.
    broken: Arc<AtomicBool>,
    breaks: u32,
}

impl Eyes {
    fn new(tx: mpsc::Sender<()>) -> Self {
        Self { tx, on: Vec::new() }
    }

    async fn update(&mut self, app: &AppHandle) -> Option<News> {
        match places(Some(app), Path::new("")).await {
            Ok((folders, _)) => {
                let paths = paths_of(&folders);
                self.watch(&paths)
            }
            Err(e) => {
                tracing::warn!(error = %e.message, "the library folders are not known");
                None
            }
        }
    }

    /// Follows the folders as they are now, and says when nobody saw what changed in one.
    fn watch(&mut self, paths: &[PathBuf]) -> Option<News> {
        let before = std::mem::take(&mut self.on);
        let mut news = None;
        let mut old = before;
        for path in paths {
            if self.on.iter().any(|eye| eye.path == *path) {
                continue;
            }
            let there = path.is_dir();
            let known = old
                .iter()
                .position(|eye| eye.path == *path)
                .map(|at| old.swap_remove(at));
            let eye = match known {
                Some(eye) if eye.there == there => {
                    let broken = eye.broken.load(Ordering::Relaxed);
                    if broken && eye.breaks < MOST_BREAKS {
                        news = news.max(Some(News::Gap));
                        let breaks = eye.breaks + 1;
                        drop(eye);
                        self.open(path, there, breaks)
                    } else {
                        eye
                    }
                }
                _ => {
                    if there {
                        news = Some(News::Folder);
                    }
                    self.open(path, there, 0)
                }
            };
            self.on.push(eye);
        }
        news
    }

    fn open(&self, path: &Path, there: bool, breaks: u32) -> Eye {
        let broken = Arc::new(AtomicBool::new(false));
        let watcher = there.then(|| {
            let (tx, broke, root) = (self.tx.clone(), broken.clone(), path.to_path_buf());
            let mut watcher = notify::recommended_watcher(move |event| match event {
                Ok(event) if matters(&event, &root) => {
                    // A new folder with that name is not the one being watched.
                    if matches!(event.kind, EventKind::Remove(_)) && event.paths.contains(&root) {
                        broke.store(true, Ordering::Relaxed);
                    }
                    let _ = tx.try_send(());
                }
                Ok(_) => {}
                Err(_) => broke.store(true, Ordering::Relaxed),
            })?;
            watcher.watch(path, RecursiveMode::Recursive)?;
            Ok::<_, notify::Error>(watcher)
        });
        let watcher = watcher.and_then(|opened| {
            opened
                .inspect_err(|e| {
                    // Launch and *Scan now* still find what changed.
                    tracing::warn!(folder = %path.display(), error = %e, "a library folder is not watched");
                })
                .ok()
        });
        Eye {
            path: path.to_path_buf(),
            _watcher: watcher,
            there,
            broken,
            breaks,
        }
    }
}

/// Reading a file, and what happens in hidden files, changes nothing here.
fn matters(event: &notify::Event, root: &Path) -> bool {
    if event.need_rescan() {
        return true;
    }
    if matches!(event.kind, EventKind::Access(_)) {
        return false;
    }
    event.paths.is_empty()
        || event.paths.iter().any(|path| {
            !path
                .strip_prefix(root)
                .unwrap_or(path)
                .iter()
                .any(|part| is_hidden(&part.to_string_lossy()))
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_change_in_the_folder_is_noticed_and_hidden_files_are_not() {
        let dir = tempfile::tempdir().unwrap();
        // The real path: macOS reports changes under /private.
        let root = std::fs::canonicalize(dir.path()).unwrap().join("Anime");
        let paths = [root.clone()];
        let (tx, mut changes) = mpsc::channel(1);
        let mut eyes = Eyes::new(tx);
        assert_eq!(eyes.watch(&paths), None);
        std::fs::create_dir(&root).unwrap();
        assert_eq!(eyes.watch(&paths), Some(News::Folder));
        assert_eq!(eyes.watch(&paths), None);

        let wait = Duration::from_secs(5);
        std::fs::write(root.join("01.mkv"), b"one").unwrap();
        tokio::time::timeout(wait, changes.recv())
            .await
            .unwrap()
            .unwrap();
        let quiet = Duration::from_millis(300);
        wait_for_quiet(&mut changes, quiet, wait).await;
        std::fs::write(root.join(".enten-1.part"), b"half").unwrap();
        // The folder itself changes too on some systems, so only the name is checked there.
        if cfg!(windows) {
            assert!(tokio::time::timeout(quiet, changes.recv()).await.is_err());
        }
    }

    #[test]
    fn a_watcher_that_keeps_failing_is_let_go() {
        let dir = tempfile::tempdir().unwrap();
        let paths = [dir.path().to_path_buf()];
        let (tx, _changes) = mpsc::channel(1);
        let mut eyes = Eyes::new(tx);
        eyes.watch(&paths);
        for _ in 0..MOST_BREAKS {
            eyes.on[0].broken.store(true, Ordering::Relaxed);
            assert_eq!(eyes.watch(&paths), Some(News::Gap));
        }
        eyes.on[0].broken.store(true, Ordering::Relaxed);
        assert_eq!(eyes.watch(&paths), None);
    }

    #[test]
    fn reading_a_file_is_no_change() {
        let root = Path::new("/a");
        let event = |kind, path: &str| notify::Event::new(kind).add_path(PathBuf::from(path));
        let read = EventKind::Access(notify::event::AccessKind::Read);
        let made = EventKind::Create(notify::event::CreateKind::File);
        assert!(!matters(&event(read, "/a/1.mkv"), root));
        assert!(matters(&event(made, "/a/1.mkv"), root));
        assert!(!matters(&event(made, "/a/.trash/1.mkv"), root));
    }
}
