//! When the library is scanned (`docs/reference/library.md` §3): at launch, on *Scan now*, and shortly after something
//! changed in its folders.

mod adding;
mod cleanup;
mod health;
mod lists;
mod merging;

pub use self::health::Bad;
pub use self::merging::Range;

use std::collections::{BTreeSet, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, Instant};

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{Mutex, Notify, OwnedMutexGuard, mpsc};

use super::adding::bring::clean_up;
use super::bridge;
use super::categories::{self, Category, CategoryChange};
use super::detail::{self, SeriesDetail};
use super::duplicates::{self, Cleaned};
use super::edit::{self, Change};
use super::filing::blocking;
use super::filler;
use super::folders::{self, LibraryFolder};
use super::franchise::{self, StoryChange};
use super::info::{self, Cleared};
use super::items::{self, LibraryItem};
use super::job::{self, Found, JOB, JobKind, JobState, LibraryJob, Meter};
use super::lost::{self, Lost, LostFile, Restored};
use super::many::{self, ManyChange};
use super::moving::{self, Kept, Mover, What};
use super::order;
use super::placing::{self, Piece};
use super::prefs;
use super::progress::{self, Progress, Step, UnitStep};
use super::queue;
use super::removed;
use super::scan::{Report, Root, is_hidden, scan_in};
use super::sorting::{Desk, Matched, TidyFile, UnsortedFile, leave_out, tidy, unsorted};
use super::tidying::{Log, Renamer, TidyUndo, Untidied};
use super::volumes;
use super::{
    emit_changed, modes_of, names_to_file, naming, paths_of, places, roots, tell_changed,
    volumes_came,
};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::engine::{TorrentEngine, disk};
use crate::error::IpcError;
use crate::lock::library_events_allowed;
use crate::quiet;
use crate::series::detail::Freshness;
use crate::series::{SeriesMatcher, covers};
use crate::settings::{Mode, SettingsStore, Storage};
use crate::sources::SourceEngine;
use crate::trackers::{Provider, SeriesRef};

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
/// After the last change, before the info files follow.
const INFOS_AFTER: Duration = Duration::from_secs(3);

/// A scan can be asking whether a job runs at the same moment.
const CLAIM_WITHIN: Duration = Duration::from_millis(500);

/// What `library_folder_set` does with what is in the folder that was the main one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OldFolder {
    Move,
    /// It stays in the list, as one more folder.
    Keep,
}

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

/// `tidy_list`: the names that would change, and what *Undo* can still put back.
#[derive(Debug, Clone, Serialize)]
pub struct TidyList {
    pub files: Vec<TidyFile>,
    pub undo: Option<TidyUndo>,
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
    /// Held by the one long job for as long as it runs.
    working: Arc<Mutex<()>>,
    /// The job that is running, or that did not get to its end.
    job: parking_lot::Mutex<Option<Held>>,
    /// The info files as they were left the last time.
    infos: Mutex<info::Kept>,
    infos_due: Notify,
    /// Files may have come that were not looked at yet (D-93).
    media_due: Notify,
    /// They are being looked at, and by whose wish.
    looking: AtomicBool,
    /// A cleanup rule changed (D-93).
    cleanup_due: Notify,
    asked: AtomicBool,
    /// The folders that the last look of *Drop to add* was at.
    dropped: parking_lot::Mutex<Vec<PathBuf>>,
    /// The last look at a drop. An earlier one stops.
    look: AtomicU64,
}

/// The one long job, as this keeps it.
#[derive(Clone)]
struct Held {
    /// `None` for a rebuild. It is all or nothing, so there is nothing to go on with after a crash.
    plan: Option<Kept>,
    meter: Arc<Meter>,
}

impl Library {
    /// Scans now, and from then on whenever something changes.
    pub fn start(&self, app: AppHandle, db: Db) {
        let library = self.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(e) = crate::series::fill_unit_holes(&db).await {
                tracing::warn!(error = %e, "the numbers left out between files were not added");
            }
            if let Err(e) = crate::series::complete_units(&db).await {
                tracing::warn!(error = %e.message, "listing the episodes of the library failed");
            }
            if let Err(e) = library.recover(&app, &db).await {
                tracing::warn!(error = %e.message, "the file that was moving is not in order yet");
            }
            let (keeper, app_too, db_too) = (library.clone(), app.clone(), db.clone());
            tauri::async_runtime::spawn(async move { keeper.keep_infos(&app_too, &db_too).await });
            let (looker, app_too, db_too) = (library.clone(), app.clone(), db.clone());
            tauri::async_runtime::spawn(async move { looker.keep_media(&app_too, &db_too).await });
            let (cleaner, app_too, db_too) = (library.clone(), app.clone(), db.clone());
            tauri::async_runtime::spawn(async move { cleaner.keep_clean(&app_too, &db_too).await });
            library.follow(&app, &db).await;
        });
    }

    /// Something in the library changed: an info file may have to follow.
    pub fn infos_due(&self) {
        self.0.infos_due.notify_one();
        self.0.media_due.notify_one();
    }

    async fn keep_infos(&self, app: &AppHandle, db: &Db) {
        loop {
            self.0.infos_due.notified().await;
            // Changes come in groups.
            tokio::time::sleep(INFOS_AFTER).await;
            quiet::over().await;
            if let Err(e) = self.settle_infos(app, db).await {
                tracing::warn!(error = %e.message, "the info files were not kept");
            }
        }
    }

    async fn settle_infos(&self, app: &AppHandle, db: &Db) -> Result<(), IpcError> {
        // Not while a job empties the same folders, and not between the halves of a scan.
        drop(self.0.working.lock().await);
        let _scanning = self.0.scanning.lock().await;
        let mut kept = self.0.infos.lock().await;
        if !has_infos(app).await? {
            kept.forget();
            return Ok(());
        }
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let (written, removed) = info::settle(db, roots(&folders), &mut kept).await?;
        if written + removed > 0 {
            tracing::debug!(written, removed, "info files");
        }
        Ok(())
    }

    /// `library_info_clear`.
    pub async fn clear_infos(&self, app: &AppHandle, db: &Db) -> Result<Cleared, IpcError> {
        let _claim = self.claim().await?;
        let _scanning = self.0.scanning.lock().await;
        let mut kept = self.0.infos.lock().await;
        kept.forget();
        let (folders, _) = places(Some(app), Path::new("")).await?;
        info::clear(db, roots(&folders)).await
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
            let _idle = self.claim().await?;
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
            // Nothing goes on into, or out of, a folder that is not the library's.
            let job = self
                .0
                .job
                .lock()
                .as_ref()
                .and_then(|held| held.plan.clone());
            if job.is_some_and(|plan| moving::concerns(&plan, &folder)) {
                self.let_go(db).await?;
            }
        }
        self.folders_changed();
        emit_changed(app, mode, &[]);
        self.folders(app, db, mode).await
    }

    /// `library_folder_set`. The other folders stay as they are, and the new one can be one of them.
    pub async fn set_folder(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        path: String,
        old: OldFolder,
    ) -> Result<(), IpcError> {
        let claim = self.claim().await?;
        let (plan, empty) = {
            let _changing = self.0.folders.lock().await;
            let (now, storage) = places(Some(app), Path::new("")).await?;
            let main = Root::new(mode, now.main(mode));
            let wanted = Root::new(mode, path.trim());
            if main.is(&wanted.path) {
                return Ok(());
            }
            let app_data = app
                .path()
                .app_data_dir()
                .map_err(|e| IpcError::new("internal", e.to_string()))?;
            let all = roots(&now);
            let there: Vec<Root> = all
                .iter()
                .filter(|root| !(root.mode == mode && root.is(&wanted.path)))
                .cloned()
                .collect();
            let folder = blocking(move || {
                Ok(folders::check(
                    &path,
                    &there,
                    &folders::not_for_media(&app_data),
                    false,
                ))
            })
            .await??;
            let mut more: Vec<String> = now
                .more(mode)
                .iter()
                .filter(|one| !wanted.is(Path::new(one)))
                .cloned()
                .collect();
            if old == OldFolder::Keep && more.len() >= folders::MOST {
                return Err(IpcError::new(
                    "invalid_args",
                    format!("at most {} more folders", folders::MOST),
                ));
            }
            let from = main.path.to_string_lossy().into_owned();
            let to = folder.to_string_lossy().into_owned();
            let plan = Kept {
                job: LibraryJob::new(JobKind::Move, mode),
                what: What::Folder(from.clone()),
                to: to.clone(),
            };
            let mut empty = false;
            if old == OldFolder::Move {
                let todo = moving::todo(db, &all, &plan).await?;
                empty = todo.is_empty();
                fits(&main.path, &folder, todo.bytes(), &storage).await?;
            }
            // While its files move, the old one is still a folder of the library: whatever happens, nothing gets lost.
            more.insert(0, from);
            let patch =
                json!({ "folders": { mode.as_str(): to, "more": { mode.as_str(): more } } });
            app.state::<SettingsStore>().set(patch).await?;
            (plan, empty)
        };
        self.folders_changed();
        emit_changed(app, mode, &[]);
        if old == OldFolder::Move {
            let run = self
                .clone()
                .work(app.clone(), db.clone(), plan, claim, empty);
            if empty {
                run.await;
            } else {
                tauri::async_runtime::spawn(run);
            }
        }
        Ok(())
    }

    /// `library_move`.
    pub async fn move_series(
        &self,
        app: &AppHandle,
        db: &Db,
        series_ids: Vec<i64>,
        to: &str,
    ) -> Result<(), IpcError> {
        let modes = modes_of(db, &series_ids).await?;
        let [mode] = modes[..] else {
            return Err(IpcError::new(
                "invalid_args",
                "pick series of one mode that are in the library",
            ));
        };
        let claim = self.claim().await?;
        let (folders, storage) = places(Some(app), Path::new("")).await?;
        let roots = roots(&folders);
        let known = |root: &&Root| root.mode == mode && root.is(&Root::new(mode, to).path);
        let Some(target) = roots.iter().find(known) else {
            return Err(IpcError::new(
                "not_found",
                "that is not a folder of the library",
            ));
        };
        let plan = Kept {
            job: LibraryJob::new(JobKind::Move, mode),
            what: What::Series(series_ids),
            to: target.path.to_string_lossy().into_owned(),
        };
        let todo = moving::todo(db, &roots, &plan).await?;
        let path = target.path.clone();
        blocking(move || Ok(std::fs::create_dir_all(path)))
            .await?
            .map_err(|_| IpcError::new("folder_offline", "that folder cannot be reached"))?;
        for (from, bytes) in todo.by_folder() {
            fits(&from, &target.path, bytes, &storage).await?;
        }
        tauri::async_runtime::spawn(
            self.clone()
                .work(app.clone(), db.clone(), plan, claim, false),
        );
        Ok(())
    }

    /// `library_job`.
    pub fn job(&self) -> Option<LibraryJob> {
        self.0.job.lock().as_ref().map(|held| held.meter.job())
    }

    /// `library_job_stop`. One that is not running is let go: it is not offered again.
    pub async fn stop_job(&self, db: &Db) -> Result<(), IpcError> {
        let meter = self.0.job.lock().as_ref().map(|held| held.meter.clone());
        match meter {
            Some(meter) if meter.job().state == JobState::Running => {
                meter.stop();
                Ok(())
            }
            Some(_) => self.let_go(db).await,
            None => Ok(()),
        }
    }

    /// `library_job_resume`.
    pub async fn resume_job(&self, app: &AppHandle, db: &Db) -> Result<(), IpcError> {
        let claim = self.claim().await?;
        let held = self.0.job.lock().clone();
        let Some(Held { plan, meter }) = held else {
            return Err(IpcError::new("not_found", "there is nothing to go on with"));
        };
        let Some(mut plan) = plan else {
            self.start_rebuild(app, db, meter.job().mode, claim);
            return Ok(());
        };
        plan.job = meter.job();
        if let What::Add(adding) = &mut plan.what {
            adding.again = true;
        }
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let to = Root::new(plan.mode(), &plan.to);
        // Those do not go to one folder.
        let any = matches!(plan.what, What::Names(..) | What::Add(_));
        let known = |root: &Root| any || root.mode == to.mode && root.is(&to.path);
        if !roots(&folders).iter().any(known) {
            self.let_go(db).await?;
            return Err(IpcError::new(
                "not_found",
                "that is not a folder of the library any more",
            ));
        }
        let run = self
            .clone()
            .work(app.clone(), db.clone(), plan, claim, false);
        tauri::async_runtime::spawn(run);
        Ok(())
    }

    /// True while a job takes everything out of this folder.
    pub(super) fn empties(&self, folder: &Root) -> bool {
        self.0.job.lock().as_ref().is_some_and(|held| {
            let plan = held.plan.as_ref();
            held.meter.job().state == JobState::Running
                && plan.is_some_and(|plan| moving::empties(plan, folder))
        })
    }

    async fn let_go(&self, db: &Db) -> Result<(), IpcError> {
        *self.0.job.lock() = None;
        job::forget(db, JOB).await
    }

    /// One long job at a time.
    async fn claim(&self) -> Result<OwnedMutexGuard<()>, IpcError> {
        let working = self.0.working.clone().lock_owned();
        tokio::time::timeout(CLAIM_WITHIN, working)
            .await
            .map_err(|_| IpcError::new("job_running", "the library is busy with another job"))
    }

    fn meter(app: &AppHandle, job: LibraryJob, quiet: bool) -> Arc<Meter> {
        let app = app.clone();
        Arc::new(Meter::new(job, move |job| {
            if !quiet && library_events_allowed(&app) {
                let _ = app.emit("enten:library-job", job);
            }
        }))
    }

    /// What Enten was doing when it ended. The file that was on its way is put in order now, before a scan looks at it;
    /// the rest waits for the user.
    async fn recover(&self, app: &AppHandle, db: &Db) -> Result<(), IpcError> {
        moving::settle(db).await?;
        clean_up(db).await?;
        let Some(mut plan) = job::kept::<Kept>(db, JOB).await? else {
            return Ok(());
        };
        plan.job.state = JobState::Waiting;
        plan.job.name = None;
        let meter = Self::meter(app, plan.job.clone(), false);
        *self.0.job.lock() = Some(Held {
            plan: Some(plan),
            meter: meter.clone(),
        });
        meter.say(|_| {});
        Ok(())
    }

    /// Runs a job to its end. `quiet`: there is nothing to move, so nothing is said about it.
    async fn work(
        self,
        app: AppHandle,
        db: Db,
        mut plan: Kept,
        claim: OwnedMutexGuard<()>,
        quiet: bool,
    ) {
        plan.job.state = JobState::Running;
        plan.job.left.clear();
        plan.job.left_count = 0;
        let mode = plan.mode();
        let meter = Self::meter(&app, plan.job.clone(), quiet);
        *self.0.job.lock() = Some(Held {
            plan: Some(plan.clone()),
            meter: meter.clone(),
        });
        let end = self.run(&app, &db, &mut plan, &meter).await;
        let state = match end {
            Ok(state) => state,
            Err(e) => {
                tracing::warn!(error = %e.message, "moving the library ended early");
                meter.count(|job| job.leave(&plan.to, &e.message));
                JobState::Failed
            }
        };
        plan.job = LibraryJob {
            state,
            ..meter.job()
        };
        let written = match state {
            JobState::Done => self.let_go(&db).await,
            _ => job::keep(&db, JOB, &plan).await,
        };
        if let Err(e) = written {
            tracing::warn!(error = %e.message, "the library's job was not written down");
        }
        meter.say(|job| job.state = state);
        self.0.infos.lock().await.forget();
        drop(claim);
        self.folders_changed();
        emit_changed(&app, mode, &[]);
    }

    async fn run(
        &self,
        app: &AppHandle,
        db: &Db,
        plan: &mut Kept,
        meter: &Arc<Meter>,
    ) -> Result<JobState, IpcError> {
        let mode = plan.mode();
        // A scan that is on its way has read the rows as they were. The next one waits for the end of this.
        drop(self.0.scanning.lock().await);
        moving::settle(db).await?;
        job::keep(db, JOB, plan).await?;
        meter.say(|_| {});
        if let What::Add(adding) = &plan.what {
            return self.run_add(app, db, plan, adding, meter).await;
        }
        let engine = app.state::<TorrentEngine>();
        let (folders, storage) = places(Some(app), Path::new("")).await?;
        let roots = roots(&folders);
        if let What::Names(ids, at) = &mut plan.what {
            let at = *at;
            let naming = names_to_file(Some(app), db).await?;
            let mut only: HashSet<i64> = ids.iter().copied().collect();
            let mut lines = tidy(db, &roots, &naming, mode, None, Some(&only)).await?;
            lines.retain(|line| line.file.locked.is_none());
            // The user ticked the extras of a series as one. After a stop, the first of them can be done already.
            only.extend(
                lines
                    .iter()
                    .flat_map(|line| &line.steps)
                    .map(|step| step.id),
            );
            *ids = only.into_iter().collect();
            if let Some(held) = self.0.job.lock().as_mut() {
                held.plan = Some(plan.clone());
            }
            job::keep(db, JOB, plan).await?;
            let renamer = Self::renamer(app, db, &roots, meter, &engine);
            return renamer.tidy(mode, at, lines).await;
        }
        let mover = Mover::new(
            db,
            &storage,
            &roots,
            meter.clone(),
            engine.filing_lock(),
            Some((app, &engine)),
            naming(Some(app), db).await?.homes(plan.mode()),
        );
        let end = mover.run(plan).await?;
        if let (true, What::Folder(from)) = (end.empty, &plan.what) {
            self.drop_old(app, plan.mode(), from).await?;
        }
        Ok(end.state)
    }

    fn renamer<'a>(
        app: &'a AppHandle,
        db: &'a Db,
        roots: &'a [Root],
        meter: &Arc<Meter>,
        engine: &'a TorrentEngine,
    ) -> Renamer<'a> {
        Renamer {
            db,
            roots,
            meter: meter.clone(),
            filing: engine.filing_lock(),
            engine: Some((app, engine)),
        }
    }

    /// `tidy_list`. Nothing is changed. `hide18`: adult series are left out.
    pub async fn tidy_list(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        series_ids: Option<&[i64]>,
        hide18: bool,
    ) -> Result<TidyList, IpcError> {
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let naming = naming(Some(app), db).await?;
        let lines = tidy(db, &roots(&folders), &naming, mode, series_ids, None).await?;
        let hidden: Vec<i64> = sqlx::query_scalar(
            "SELECT id FROM series WHERE ?1 AND COALESCE(json_extract(metadata_json, '$.adult'), 0) OR id IN (SELECT series_id FROM veiled)",
        )
        .bind(hide18)
        .fetch_all(&db.reader)
        .await?;
        let mut files: Vec<TidyFile> = lines.into_iter().map(|line| line.file).collect();
        files.retain(|file| !hidden.contains(&file.series_id));
        Ok(TidyList {
            files,
            undo: Log::load(db).await?.undo(),
        })
    }

    /// `tidy_run`. Not while a move waits to go on: its files are in two folders.
    pub async fn tidy_run(&self, app: &AppHandle, db: &Db, ids: Vec<i64>) -> Result<(), IpcError> {
        let claim = self.claim().await?;
        self.no_move_waits()?;
        let modes: Vec<String> = sqlx::query_scalar(
            "SELECT DISTINCT s.mode FROM files f JOIN series s ON s.id = f.series_id \
             WHERE f.id IN (SELECT value FROM json_each(?1))",
        )
        .bind(json_ids(&ids))
        .fetch_all(&db.reader)
        .await?;
        let [mode] = &modes[..] else {
            return Err(IpcError::new(
                "invalid_args",
                "pick files of one mode that are in the library",
            ));
        };
        let plan = Kept {
            job: LibraryJob::new(JobKind::Tidy, Mode::from_label(mode)),
            what: What::Names(ids, now_ms()),
            to: String::new(),
        };
        let run = self
            .clone()
            .work(app.clone(), db.clone(), plan, claim, false);
        tauri::async_runtime::spawn(run);
        Ok(())
    }

    /// `tidy_undo`. A tidy that was stopped is not offered to go on after.
    pub async fn tidy_undo(&self, app: &AppHandle, db: &Db) -> Result<Untidied, IpcError> {
        let claim = self.claim().await?;
        self.no_move_waits()?;
        let Some(undo) = Log::load(db).await?.undo() else {
            return Ok(Untidied::default());
        };
        drop(self.0.scanning.lock().await);
        moving::settle(db).await?;
        self.let_go(db).await?;
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let roots = roots(&folders);
        let engine = app.state::<TorrentEngine>();
        let meter = Self::meter(app, LibraryJob::new(JobKind::Tidy, undo.mode), true);
        let done = Self::renamer(app, db, &roots, &meter, &engine).undo().await;
        self.0.infos.lock().await.forget();
        drop(claim);
        self.folders_changed();
        emit_changed(app, undo.mode, &[]);
        done
    }

    fn no_move_waits(&self) -> Result<(), IpcError> {
        let held = self.0.job.lock();
        let plan = held.as_ref().and_then(|held| held.plan.as_ref());
        if plan.is_some_and(|plan| !matches!(plan.what, What::Names(..))) {
            return Err(IpcError::new(
                "job_running",
                "a move of the library is not finished",
            ));
        }
        Ok(())
    }

    /// `library_rebuild`. Not while a move waits to go on: its files are in two folders.
    pub async fn rebuild(&self, app: &AppHandle, db: &Db, mode: Mode) -> Result<(), IpcError> {
        let claim = self.claim().await?;
        self.no_move_waits()?;
        self.start_rebuild(app, db, mode, claim);
        Ok(())
    }

    fn start_rebuild(&self, app: &AppHandle, db: &Db, mode: Mode, claim: OwnedMutexGuard<()>) {
        let meter = Self::meter(app, LibraryJob::new(JobKind::Rebuild, mode), false);
        *self.0.job.lock() = Some(Held {
            plan: None,
            meter: meter.clone(),
        });
        meter.say(|_| {});
        let (library, app, db) = (self.clone(), app.clone(), db.clone());
        tauri::async_runtime::spawn(async move {
            let state = match library.run_rebuild(&app, &db, mode, &meter).await {
                Ok(state) => state,
                Err(e) => {
                    tracing::warn!(error = %e.message, "rebuilding the library ended early");
                    let reason = if e.code == "folder_offline" {
                        e.code
                    } else {
                        e.message
                    };
                    meter.count(|job| job.leave("", &reason));
                    JobState::Failed
                }
            };
            // One that failed can be tried again. The others are over: a stopped one changed nothing.
            if state != JobState::Failed {
                *library.0.job.lock() = None;
            }
            meter.say(|job| {
                job.state = state;
                job.name = None;
            });
            library.0.infos.lock().await.forget();
            drop(claim);
            library.infos_due();
            library.folders_changed();
            emit_changed(&app, mode, &[]);
        });
    }

    async fn run_rebuild(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        meter: &Arc<Meter>,
    ) -> Result<JobState, IpcError> {
        self.look_now(app, db, Some(mode), true).await?;
        let (folders, storage) = places(Some(app), Path::new("")).await?;
        let roots = roots(&folders);
        let (moved, kept, away) = {
            // Otherwise both would ask AniList the same things.
            let sorting = self.0.sorting.lock();
            let work = with_desk(app, db, &roots, &storage, async |desk| {
                let _sorting = sorting.await;
                let plan = tokio::select! {
                    plan = desk.plan_rebuild(mode, meter) => plan?,
                    () = meter.stopped() => return Ok(None),
                };
                if meter.stopping() {
                    return Ok(None);
                }
                // From here it is one write. There is nothing left to stop.
                let (kept, away) = (plan.kept.clone(), plan.away.clone());
                Ok(Some((desk.write_rebuild(plan).await?, kept, away)))
            });
            match work.await? {
                Some(done) => done,
                None => return Ok(JobState::Stopped),
            }
        };
        // It is written. Whatever happens now, the library is not as it was.
        let engine = app.state::<TorrentEngine>();
        if let Err(e) = engine.library_changed(Some(app), db, &[]).await {
            tracing::warn!(error = %e.message, "sharing did not follow the rebuild");
        }

        // What waits in *Unsorted* is tried as after a scan. It goes on by itself when nobody waits for it.
        let sorting = {
            let (library, app, db) = (self.clone(), app.clone(), db.clone());
            tauri::async_runtime::spawn(async move { library.sort(&app, &db, None).await })
        };
        tokio::select! {
            done = sorting => {
                if let Ok(Err(e)) = done {
                    tracing::warn!(error = %e.message, "matching the library failed");
                }
            }
            () = meter.stopped() => {}
        }
        let counted = async {
            let count = async |desk: Desk<'_>| desk.count(mode).await;
            let counted = with_desk(app, db, &roots, &storage, count).await?;
            Ok::<_, IpcError>((self.unsorted(app, db, mode, false).await?, counted))
        };
        let (unsorted, counted) = match counted.await {
            Ok(done) => done,
            Err(e) => {
                tracing::warn!(error = %e.message, "the rebuilt library was not counted");
                return Ok(JobState::Done);
            }
        };
        meter.count(|job| {
            job.found = Some(Found {
                moved: moved.len(),
                unsorted: unsorted.len(),
                kept: kept.len(),
                ..counted
            });
            for left in moved {
                job.name(left);
            }
            for line in unsorted {
                job.leave(&line.file.path, "needs_series");
            }
            for folder in away {
                job.leave(&folder.to_string_lossy(), "folder_offline");
            }
            for left in kept {
                job.name(left);
            }
            job.done = job.total;
        });
        Ok(JobState::Done)
    }

    /// The old main folder, when nothing of the library is in it.
    async fn drop_old(&self, app: &AppHandle, mode: Mode, from: &str) -> Result<(), IpcError> {
        let _changing = self.0.folders.lock().await;
        let (now, _) = places(Some(app), Path::new("")).await?;
        let old = Root::new(mode, from);
        if old.is(&Root::new(mode, now.main(mode)).path) {
            return Ok(());
        }
        let more = now.more(mode).iter();
        let more = more
            .filter(|one| !old.is(Path::new(one)))
            .cloned()
            .collect();
        save_more(app, mode, more).await?;
        let (now, _) = places(Some(app), Path::new("")).await?;
        let mut keep = paths_of(&now);
        keep.extend(own_folders(app));
        blocking(move || {
            moving::remove_if_empty(&old.path, &keep);
            Ok(())
        })
        .await
    }

    /// *Scan now*. Files without a series are tried again.
    pub async fn scan_now(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Option<Mode>,
    ) -> Result<ScanSummary, IpcError> {
        drop(self.claim().await?);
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
                unsorted += self.unsorted(app, db, wanted, false).await?.len();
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
        left_out: bool,
    ) -> Result<Vec<UnsortedFile>, IpcError> {
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let matcher = app.state::<SeriesMatcher>();
        unsorted(db, &roots(&folders), mode, &matcher, left_out).await
    }

    /// `library_leave_out`.
    pub async fn leave_out(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        ids: &[i64],
        out: bool,
    ) -> Result<usize, IpcError> {
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let count = leave_out(db, &roots(&folders), mode, ids, out).await?;
        emit_changed(app, mode, &[]);
        Ok(count)
    }

    /// `library_match`.
    pub async fn pick(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        ids: &[i64],
        series: &SeriesRef,
    ) -> Result<Matched, IpcError> {
        let (folders, storage) = places(Some(app), Path::new("")).await?;
        let matched = with_desk(app, db, &roots(&folders), &storage, async |desk| {
            desk.pick(mode, ids, series).await
        })
        .await?;
        // Sharing reads the files where they are now.
        app.state::<TorrentEngine>()
            .library_changed(Some(app), db, &[])
            .await?;
        Self::arrived(app, db, ids).await?;
        let mut changed = matched.left.clone();
        changed.push(matched.series_id);
        emit_changed(app, mode, &changed);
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

    /// `series_set_spoilers`.
    pub async fn set_shield(
        &self,
        app: &AppHandle,
        db: &Db,
        series_id: i64,
        shield: Option<bool>,
    ) -> Result<(), IpcError> {
        let mode = prefs::set_shield(db, series_id, shield).await?;
        emit_changed(app, mode, &[series_id]);
        Ok(())
    }

    /// `units_set_marker`.
    pub async fn mark_units(
        &self,
        app: &AppHandle,
        db: &Db,
        unit_ids: &[i64],
        marker: Option<filler::Marker>,
    ) -> Result<(), IpcError> {
        let series = filler::mark(db, unit_ids, marker).await?;
        emit_changed(app, Mode::Anime, &series);
        Ok(())
    }

    /// `series_set_skip`.
    pub async fn set_skip(
        &self,
        app: &AppHandle,
        db: &Db,
        series_id: i64,
        skip: Option<bool>,
    ) -> Result<(), IpcError> {
        filler::set_skip(db, series_id, skip).await?;
        emit_changed(app, Mode::Anime, &[series_id]);
        Ok(())
    }

    /// `series_link_set`. Both pages show it.
    pub async fn set_link(
        &self,
        app: &AppHandle,
        db: &Db,
        id: i64,
        other: i64,
        covered_through: Option<f64>,
    ) -> Result<(), IpcError> {
        bridge::set(db, id, other, covered_through).await?;
        for mode in [Mode::Anime, Mode::Manga] {
            emit_changed(app, mode, &[id, other]);
        }
        Ok(())
    }

    /// `queue_add`.
    pub async fn queue_add(
        &self,
        app: &AppHandle,
        db: &Db,
        unit_ids: &[i64],
        first: bool,
    ) -> Result<(), IpcError> {
        queue::add(db, unit_ids, first).await?;
        emit_changed(app, Mode::Anime, &[]);
        Ok(())
    }

    /// `queue_set`.
    pub async fn queue_set(
        &self,
        app: &AppHandle,
        db: &Db,
        unit_ids: &[i64],
        hide18: bool,
    ) -> Result<(), IpcError> {
        queue::set(db, unit_ids, hide18).await?;
        emit_changed(app, Mode::Anime, &[]);
        Ok(())
    }

    /// `placement_set`.
    pub async fn place(
        &self,
        app: &AppHandle,
        db: &Db,
        host: i64,
        piece: Piece,
        after: Option<f64>,
    ) -> Result<(), IpcError> {
        let mode = edit::mode_of(db, host).await?;
        placing::put(db, host, piece, after).await?;
        emit_changed(app, mode, &[]);
        Ok(())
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
        // As in `remove`.
        let _scanning = self.0.scanning.lock().await;
        let engine = app.state::<TorrentEngine>();
        let _moving = engine.filing_lock().lock().await;
        let (cleaned, series) = Self::bin_copies(app, db, file_ids).await?;
        for mode in modes_of(db, &series).await? {
            emit_changed(app, mode, &series);
        }
        cleaned
    }

    /// Sends files to the bin that have another copy, and says whose they were. Caller holds `scanning` and the filing
    /// lock.
    async fn bin_copies(
        app: &AppHandle,
        db: &Db,
        file_ids: &[i64],
    ) -> Result<(Result<Cleaned, IpcError>, Vec<i64>), IpcError> {
        let engine = app.state::<TorrentEngine>();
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
        Ok((binned.map(|()| cleaned), plan.series))
    }

    /// The old files of better versions that Enten fetched by itself (M09). One that is shared, imported or outside of the
    /// library stays, and is looked at again later.
    pub(crate) async fn replace_old(
        &self,
        app: &AppHandle,
        db: &Db,
        file_ids: &[i64],
    ) -> Result<(), IpcError> {
        let _scanning = self.0.scanning.lock().await;
        let engine = app.state::<TorrentEngine>();
        let _moving = engine.filing_lock().lock().await;
        let settings = app.state::<SettingsStore>().get().await?;
        let roots = paths_of(&settings.folders);
        let units: Vec<i64> = sqlx::query_scalar(
            "SELECT DISTINCT unit_id FROM files WHERE unit_id IS NOT NULL AND id IN (SELECT value FROM json_each(?1))",
        )
        .bind(json_ids(file_ids))
        .fetch_all(&db.reader)
        .await?;
        for unit in duplicates::held(db, duplicates::Which::Units(units)).await? {
            let old = unit
                .copies
                .iter()
                .filter(|copy| file_ids.contains(&copy.file.id) && copy.may_go(&roots));
            let old: Vec<i64> = old.map(|copy| copy.file.id).collect();
            if old.is_empty() {
                continue;
            }
            let binned = Self::bin_copies(app, db, &old)
                .await
                .and_then(|(done, _)| done);
            if let Err(e) = binned {
                tracing::warn!(unit = unit.unit_id, error = %e.message, "the old file of a better version did not go");
                continue;
            }
            let query = sqlx::query(
                "INSERT INTO history (unit_id, series_id, event, at) VALUES (?1, ?2, 'upgraded', ?3)",
            )
            .bind(unit.unit_id)
            .bind(unit.series_id)
            .bind(now_ms());
            db.execute(Priority::Background, query).await?;
            for mode in modes_of(db, &[unit.series_id]).await? {
                emit_changed(app, mode, &[unit.series_id]);
            }
        }
        Ok(())
    }

    /// *Prefer volumes*, for units that got a file just now.
    pub(super) async fn prefer_volumes(
        &self,
        app: &AppHandle,
        db: &Db,
        units: &[i64],
    ) -> Result<(), IpcError> {
        let settings = app.state::<SettingsStore>().get().await?;
        let units = if settings.library.prefer_volumes {
            units.to_vec()
        } else {
            crate::rules::volumes_first(db, units).await?
        };
        if units.is_empty() {
            return Ok(());
        }
        let _scanning = self.0.scanning.lock().await;
        let engine = app.state::<TorrentEngine>();
        let _moving = engine.filing_lock().lock().await;
        let roots = paths_of(&settings.folders);
        let spare = settings.storage.favourites;
        for (series, volume, files) in volumes::going(db, &units, &roots, spare).await? {
            let count = files.len();
            let title: String = sqlx::query_scalar(
                "SELECT COALESCE(NULLIF(title_user, ''), NULLIF(title_english, ''), title_romaji) FROM series WHERE id = ?1",
            )
            .bind(series)
            .fetch_one(&db.reader)
            .await?;
            // One that is open in a program stays, and the others wait for nobody.
            let binned = Self::bin_copies(app, db, &files)
                .await
                .and_then(|(done, _)| done);
            match binned {
                Ok(_) => tell_changed(
                    app,
                    json!({
                        "mode": Mode::Manga,
                        "seriesIds": [series],
                        "binned": { "seriesId": series, "title": title, "volume": volume, "chapters": count },
                    }),
                ),
                Err(e) => {
                    tracing::warn!(series, volume, error = %e.message, "loose chapters did not go");
                    emit_changed(app, Mode::Manga, &[series]);
                }
            }
        }
        Ok(())
    }

    /// The downloads that wait for a series.
    async fn waiting(db: &Db) -> Result<Vec<i64>, IpcError> {
        let ids = sqlx::query_scalar(
            "SELECT id FROM files WHERE series_id IS NULL AND origin = 'download' AND missing_at IS NULL",
        );
        Ok(ids.fetch_all(&db.reader).await?)
    }

    /// These files have a series now, those that do: a volume among them has arrived.
    async fn arrived(app: &AppHandle, db: &Db, files: &[i64]) -> Result<(), IpcError> {
        let units = sqlx::query_scalar(
            "SELECT DISTINCT unit_id FROM files WHERE unit_id IS NOT NULL AND origin = 'download' \
               AND id IN (SELECT value FROM json_each(?1))",
        );
        let units = units.bind(json_ids(files)).fetch_all(&db.reader).await?;
        volumes_came(app, db, units);
        Ok(())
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

    /// `library_restore`.
    pub async fn restore(&self, app: &AppHandle, db: &Db, series_id: i64) -> Result<(), IpcError> {
        let mode = removed::restore(db, series_id).await?;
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

    /// The parts of the stories in the library. What is not known, or old, is asked for without waiting for it.
    pub fn fill_stories(&self, app: &AppHandle, db: &Db, mode: Mode) {
        let (app, db) = (app.clone(), db.clone());
        tauri::async_runtime::spawn(async move {
            let client = app.state::<SourceEngine>().http().client();
            let matcher = app.state::<SeriesMatcher>();
            let told = || emit_changed(&app, mode, &[]);
            if let Err(e) = matcher.fill_stories(&db, &client, mode, told).await {
                tracing::warn!(error = %e.message, "asking AniList how the library belongs together failed");
            }
        });
    }

    /// `franchise_set`.
    pub async fn set_story(
        &self,
        app: &AppHandle,
        db: &Db,
        series_id: i64,
        change: StoryChange,
    ) -> Result<(), IpcError> {
        let mode = franchise::set(db, series_id, change).await?;
        // Every part has it on its page.
        emit_changed(app, mode, &[]);
        Ok(())
    }

    /// `series_open`: the local id of a tracker's entry, stored when it is new. It does not join the library.
    pub async fn open(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        series: &SeriesRef,
    ) -> Result<i64, IpcError> {
        let client = app.state::<SourceEngine>().http().client();
        app.state::<SeriesMatcher>()
            .adopt(db, Some(&client), mode, series)
            .await
    }

    /// `series_get`. What the main tracker says is asked for again when it is a day old, without waiting for it.
    pub async fn detail(
        &self,
        app: &AppHandle,
        db: &Db,
        id: i64,
        hide18: bool,
    ) -> Result<SeriesDetail, IpcError> {
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let roots = paths_of(&folders);
        let naming = naming(Some(app), db).await?;
        let found = detail::get(db, &roots, &naming, id, hide18).await?;
        let mut page = found.page;
        // In Local nobody is asked, so what there is is all there is.
        let Some(main) = db.main().provider() else {
            return Ok(page);
        };
        if let Some(unknown) = found.unknown.filter(|one| one.holds(main, now_ms())) {
            // Who said that it is none of them knows it, and is not asked again.
            if !unknown.user {
                page.freshness = Freshness::Unknown;
            }
            return Ok(page);
        }
        let mode = found.mode;
        let ask = || {
            let (app, db) = (app.clone(), db.clone());
            tauri::async_runtime::spawn(async move {
                let client = app.state::<SourceEngine>().http().client();
                let matcher = app.state::<SeriesMatcher>();
                // It says what is next to the series too. The page asks for the rest of the story when this is there.
                if let Err(e) = matcher.refresh(&db, &client, mode, id).await {
                    tracing::warn!(error = %e.message, "asking about a series failed");
                }
                // Also when it did not answer: the page says so.
                emit_changed(&app, mode, &[id]);
            });
        };
        let matcher = app.state::<SeriesMatcher>();
        page.freshness =
            matcher.freshness(id, found.detail.as_ref(), found.next_airing_at, main, ask);
        // Only AniList says what belongs together.
        if let Some(anilist_id) = found.anilist_id
            && main == Provider::Anilist
            && page.freshness != Freshness::Asking
        {
            let ask = || {
                let (app, db) = (app.clone(), db.clone());
                tauri::async_runtime::spawn(async move {
                    let client = app.state::<SourceEngine>().http().client();
                    let matcher = app.state::<SeriesMatcher>();
                    let told = || emit_changed(&app, mode, &[id]);
                    let asked = matcher.fill_story(&db, &client, mode, (id, anilist_id), told);
                    if let Err(e) = asked.await {
                        tracing::warn!(error = %e.message, "asking AniList about a story failed");
                    }
                });
            };
            matcher.story_due(db, mode, (id, anilist_id), ask).await?;
        }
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

    /// `progress_set_many`.
    pub async fn set_progress_many(
        &self,
        app: &AppHandle,
        db: &Db,
        steps: &[UnitStep],
    ) -> Result<(), IpcError> {
        let (series_id, mode) = progress::set_many(db, steps).await?;
        emit_changed(app, mode, &[series_id]);
        Ok(())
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
        self.look_in(app, db, mode, full, None).await
    }

    /// [`Self::look`] at the places where the watchers saw a change. `None` is everywhere.
    async fn look_in(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Option<Mode>,
        full: bool,
        within: Option<Vec<PathBuf>>,
    ) -> Result<Report, IpcError> {
        // A job reads the same folders, and moves what is in them.
        drop(self.0.working.lock().await);
        self.looked(app, db, mode, full, within).await
    }

    /// [`Self::look`] for the job itself.
    async fn look_now(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Option<Mode>,
        full: bool,
    ) -> Result<Report, IpcError> {
        self.looked(app, db, mode, full, None).await
    }

    async fn looked(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Option<Mode>,
        full: bool,
        within: Option<Vec<PathBuf>>,
    ) -> Result<Report, IpcError> {
        let _scanning = self.0.scanning.lock().await;
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let roots = roots(&folders);
        let back = folders::bring_back(db, &roots).await?;
        let report = scan_in(db, &roots, mode, full, within).await?;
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
        let waiting = Self::waiting(db).await?;
        let mut news = Linked::new(app);
        let sorted = with_desk(app, db, &roots(&folders), &storage, async |desk| {
            desk.sort(only, |mode, id| news.add(mode, id)).await
        })
        .await;
        let linked = news.any;
        news.send();
        if linked || only.is_none() {
            Self::complete_told(app, db);
        }
        if linked {
            app.state::<TorrentEngine>()
                .library_changed(Some(app), db, &[])
                .await?;
            Self::arrived(app, db, &waiting).await?;
        }
        sorted
    }

    /// Asks AniList about what an info file said, without waiting for it.
    fn complete_told(app: &AppHandle, db: &Db) {
        let (app, db) = (app.clone(), db.clone());
        tauri::async_runtime::spawn(async move {
            let client = app.state::<SourceEngine>().http().client();
            let matcher = app.state::<SeriesMatcher>();
            for mode in [Mode::Anime, Mode::Manga] {
                let told = |ids: &[i64]| emit_changed(&app, mode, ids);
                if let Err(e) = matcher.complete_told(&db, &client, mode, told).await {
                    tracing::warn!(error = %e.message, "asking AniList about the info files failed");
                }
            }
        });
    }

    /// `within` are the places to look at, `None` for everywhere.
    async fn scan_and_sort(
        &self,
        app: &AppHandle,
        db: &Db,
        full: bool,
        within: Option<Vec<PathBuf>>,
    ) -> Result<bool, IpcError> {
        let report = self.look_in(app, db, None, full, within).await?;
        if full {
            self.infos_due();
        }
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
        // Where to look. The first time, and whenever the watchers cannot say, everywhere.
        let mut within: Option<Vec<PathBuf>> = None;
        eyes.update(app).await;
        loop {
            if within.is_none() {
                // What they saw until now is seen by this look at everything.
                eyes.changed.lock().take();
            }
            let again = match self.scan_and_sort(app, db, full, within.take()).await {
                Ok(again) => again,
                Err(e) => {
                    tracing::warn!(error = %e.message, "scanning the library failed");
                    false
                }
            };
            self.0.media_due.notify_one();
            loop {
                tokio::select! {
                    Some(()) = changes.recv() => {
                        wait_for_quiet(&mut changes, QUIET, LONGEST_WAIT).await;
                        let seen = eyes.changed.lock().take();
                        match seen {
                            // A look at everything has seen it since.
                            Where::Nowhere => continue,
                            Where::In(places) => within = Some(places),
                            Where::Anywhere => {}
                        }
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

/// The folders of the user's account.
fn own_folders(app: &AppHandle) -> Vec<PathBuf> {
    let paths = app.path();
    let own = [
        paths.home_dir(),
        paths.desktop_dir(),
        paths.document_dir(),
        paths.download_dir(),
        paths.picture_dir(),
        paths.video_dir(),
    ];
    own.into_iter().flatten().collect()
}

/// `disk_reserve` when a copy to another drive does not leave the free space the user wants to keep.
async fn fits(from: &Path, to: &Path, bytes: u64, storage: &Storage) -> Result<(), IpcError> {
    let (from, to, storage) = (from.to_path_buf(), to.to_path_buf(), storage.clone());
    blocking(move || {
        if disk::drive_of(&from) == disk::drive_of(&to) {
            return Ok(Ok(()));
        }
        Ok(disk::check_space(&to, bytes as i64, &storage))
    })
    .await?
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

/// `library.seriesFile`.
async fn has_infos(app: &AppHandle) -> Result<bool, IpcError> {
    Ok(app
        .state::<SettingsStore>()
        .get()
        .await?
        .library
        .series_file)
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
    let infos = has_infos(app).await?;
    let naming = names_to_file(Some(app), db).await?;
    work(Desk {
        db,
        roots,
        storage,
        matcher: &matcher,
        client: Some(&client),
        infos,
        moving: engine.filing_lock(),
        naming: &naming,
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

/// The most places kept one by one. A season that is copied in has more files than this, in a few folders.
const MOST_PLACES: usize = 512;

/// Where the watchers saw a change since the last look.
#[derive(Default)]
struct Changed {
    /// Somewhere they cannot name, or in too many places.
    anywhere: bool,
    /// The files and folders that changed. Once there are too many, the folders they are in.
    places: HashSet<PathBuf>,
    folders: bool,
}

/// Where a look has to go.
#[derive(Debug, PartialEq)]
enum Where {
    Nowhere,
    In(Vec<PathBuf>),
    Anywhere,
}

impl Changed {
    fn note(&mut self, event: &notify::Event, root: &Path) {
        if self.anywhere {
            return;
        }
        if event.need_rescan() || event.paths.is_empty() {
            return self.everywhere();
        }
        for path in &event.paths {
            let below = match path.strip_prefix(root) {
                Ok(below) if !below.as_os_str().is_empty() => below,
                // The folder itself, or a path the watcher does not build on it.
                _ => return self.everywhere(),
            };
            let mut names = below.iter().map(|part| part.to_string_lossy());
            if names.clone().any(|name| is_short_name(&name)) {
                return self.everywhere();
            }
            if names.any(|name| is_hidden(&name)) {
                continue;
            }
            let place = match self.folders {
                true => path.parent().unwrap_or(root),
                false => path,
            };
            self.places.insert(place.to_path_buf());
        }
        if self.places.len() > MOST_PLACES && !self.folders {
            self.folders = true;
            let folder = |place: PathBuf| place.parent().map(Path::to_path_buf).unwrap_or(place);
            self.places = std::mem::take(&mut self.places)
                .into_iter()
                .map(folder)
                .collect();
        }
        if self.places.len() > MOST_PLACES {
            self.everywhere();
        }
    }

    fn everywhere(&mut self) {
        self.anywhere = true;
        self.places.clear();
    }

    /// What was seen, which is forgotten with this.
    fn take(&mut self) -> Where {
        let seen = std::mem::take(self);
        match seen.anywhere {
            true => Where::Anywhere,
            false if seen.places.is_empty() => Where::Nowhere,
            false => Where::In(seen.places.into_iter().collect()),
        }
    }
}

/// Windows can name a file by its short name (`FRIERE~1.MKV`), and its row has the long one. A real name that looks
/// like one only costs a look at everything.
fn is_short_name(name: &str) -> bool {
    let cut = |(_, tail): (&str, &str)| tail.starts_with(|c: char| c.is_ascii_digit());
    cfg!(windows)
        && name.len() <= 12
        && !name.chars().any(|c| c.is_whitespace() || c.is_lowercase())
        && name.split_once('~').is_some_and(cut)
}

/// The watchers on the folders, one for each mode.
struct Eyes {
    tx: mpsc::Sender<()>,
    on: Vec<Eye>,
    changed: Arc<parking_lot::Mutex<Changed>>,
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
        Self {
            tx,
            on: Vec::new(),
            changed: Arc::default(),
        }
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
            let changed = Arc::clone(&self.changed);
            let mut watcher = notify::recommended_watcher(move |event| match event {
                Ok(event) if matters(&event, &root) => {
                    // A new folder with that name is not the one being watched.
                    if matches!(event.kind, EventKind::Remove(_)) && event.paths.contains(&root) {
                        broke.store(true, Ordering::Relaxed);
                    }
                    // Before the word that something changed: who hears it finds the place.
                    changed.lock().note(&event, &root);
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
        // They say where it was. On some systems the folder itself changes too, which is everywhere.
        match eyes.changed.lock().take() {
            Where::In(places) => assert_eq!(places, [root.join("01.mkv")]),
            other if cfg!(windows) => panic!("{other:?}"),
            _ => {}
        }
        std::fs::write(root.join(".enten-1.part"), b"half").unwrap();
        // The folder itself changes too on some systems, so only the name is checked there.
        if cfg!(windows) {
            assert!(tokio::time::timeout(quiet, changes.recv()).await.is_err());
            assert_eq!(eyes.changed.lock().take(), Where::Nowhere);
        }
    }

    #[test]
    fn the_watchers_say_where_to_look() {
        let root = Path::new("lib");
        let made = |path: &Path| {
            let kind = EventKind::Create(notify::event::CreateKind::Any);
            notify::Event::new(kind).add_path(path.to_path_buf())
        };
        let mut changed = Changed::default();
        assert_eq!(changed.take(), Where::Nowhere);
        changed.note(&made(&root.join("a").join("1.mkv")), root);
        changed.note(&made(&root.join("a").join("1.mkv")), root);
        changed.note(&made(&root.join(".enten-1.part")), root);
        let file = root.join("a").join("1.mkv");
        assert_eq!(changed.take(), Where::In(vec![file]));
        assert_eq!(changed.take(), Where::Nowhere);

        // The folder itself, and what the system cannot name.
        changed.note(&made(root), root);
        changed.note(&made(&root.join("a").join("2.mkv")), root);
        assert_eq!(changed.take(), Where::Anywhere);
        let lost = notify::Event::new(EventKind::Other).set_flag(notify::event::Flag::Rescan);
        changed.note(&lost, root);
        assert_eq!(changed.take(), Where::Anywhere);

        // Too many files are kept as their folders, and too many folders are not kept.
        for page in 0..=MOST_PLACES {
            changed.note(&made(&root.join("a").join(format!("{page}.jpg"))), root);
        }
        changed.note(&made(&root.join("a").join("last.jpg")), root);
        assert_eq!(changed.take(), Where::In(vec![root.join("a")]));
        for folder in 0..=MOST_PLACES {
            changed.note(&made(&root.join(folder.to_string()).join("1.jpg")), root);
        }
        assert_eq!(changed.take(), Where::Anywhere);

        assert_eq!(is_short_name("FRIERE~1.MKV"), cfg!(windows));
        assert!(!is_short_name("Kaguya ~Love~") && !is_short_name("a~1 b"));
        changed.note(&made(&root.join("FRIERE~1").join("1.mkv")), root);
        let whole = match cfg!(windows) {
            true => Where::Anywhere,
            false => Where::In(vec![root.join("FRIERE~1").join("1.mkv")]),
        };
        assert_eq!(changed.take(), whole);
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
