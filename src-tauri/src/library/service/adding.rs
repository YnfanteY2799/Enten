//! *Drop to add* (`docs/reference/library.md` §6.13-11), from the page's side: what a drop is, and the job that files it.

use std::collections::{BTreeSet, HashMap};

use super::super::adding::bring::{Adder, Adding, pages_in};
use super::super::adding::{AddHow, AddLook, AddPick, Gathered, gather};
use super::super::moving::has_files;
use super::super::scan::is_there;
use super::super::sorting::{Fresh, Waiting};
use super::*;
use crate::db::path_key;
use crate::trackers::SeriesRef;
use crate::trackers::ids::anilist_id_sql;

/// How often the page hears how far a look is.
const TELL_EVERY: Duration = Duration::from_millis(200);

impl Library {
    /// `library_add_look`. Nothing is changed. Without paths it only ends the look before.
    pub async fn add_look(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        paths: Vec<String>,
    ) -> Result<AddLook, IpcError> {
        let look = self.0.look.fetch_add(1, Ordering::Relaxed) + 1;
        let goes_on = || self.0.look.load(Ordering::Relaxed) == look;
        if paths.is_empty() {
            return Ok(Gathered::default().answer(Vec::new()));
        }
        let (folders, storage) = places(Some(app), Path::new("")).await?;
        let roots = roots(&folders);
        let own = app
            .path()
            .app_data_dir()
            .map_err(|e| IpcError::new("internal", e.to_string()))?;
        let known = roots.clone();
        let mut found = blocking(move || Ok(gather(mode, &paths, &known, &own))).await??;
        if app.state::<SettingsStore>().get().await?.library.pack_cbz {
            found.told_along();
        }
        let files = std::mem::take(&mut found.files);
        let told = parking_lot::Mutex::new(None::<Instant>);
        let tell = |done: usize, total: usize| {
            let mut told = told.lock();
            if told.is_none_or(|at| at.elapsed() >= TELL_EVERY) {
                *told = Some(Instant::now());
                let _ = app.emit("enten:add-look", json!({ "done": done, "total": total }));
            }
        };
        let waiting = Waiting {
            tell: &tell,
            goes_on: &goes_on,
        };
        let batches = with_desk(app, db, &roots, &storage, async |desk| {
            desk.batches(mode, files, &waiting).await
        })
        .await?;
        *self.0.dropped.lock() = std::mem::take(&mut found.folders);
        Ok(found.answer(batches))
    }

    /// `library_add`. It has started when this answers; files that are in the library already only get their series.
    pub async fn add(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        picks: Vec<AddPick>,
        how: AddHow,
    ) -> Result<(), IpcError> {
        let (folders, storage) = places(Some(app), Path::new("")).await?;
        let roots = roots(&folders);
        let is_here = |path: &String| {
            let key = path_key(path);
            roots.iter().any(|root| root.holds(&key))
        };
        let (mut here, mut fresh) = (Vec::new(), Vec::new());
        for pick in picks {
            if pick.paths.iter().any(|path| !Path::new(path).is_absolute()) {
                return Err(IpcError::new("invalid_args", "those are no whole paths"));
            }
            let (known, new): (Vec<String>, Vec<String>) =
                pick.paths.into_iter().partition(is_here);
            if let (Some(series), false) = (&pick.series_ref, known.is_empty()) {
                here.push((series.clone(), known));
            }
            if !new.is_empty() {
                fresh.push((pick.series_ref, new));
            }
        }
        if here.is_empty() && fresh.is_empty() {
            return Err(IpcError::new("invalid_args", "there is nothing to add"));
        }
        if fresh.is_empty() {
            return self.pick_here(app, db, mode, here, false).await;
        }

        let claim = self.claim().await?;
        self.no_move_waits()?;
        // The series first: without the tracker's answer nothing is touched.
        let groups = with_desk(app, db, &roots, &storage, async |desk| {
            let mut groups = Vec::with_capacity(fresh.len());
            for (picked, paths) in fresh {
                let series = match picked {
                    Some(one) => Some(desk.matcher.adopt(db, desk.client, mode, &one).await?),
                    None => None,
                };
                groups.push((series, paths));
            }
            Ok(groups)
        })
        .await?;
        let names = names_to_file(Some(app), db).await?;
        let settings = app.state::<SettingsStore>().get().await?;
        let engine = app.state::<TorrentEngine>();
        let meter = Self::meter(app, LibraryJob::new(JobKind::Add, mode), true);
        let adder = Adder {
            db,
            roots: &roots,
            storage: &storage,
            safety: &settings.safety,
            names: &names.now,
            meter,
            filing: engine.filing_lock(),
            pack: settings.library.pack_cbz,
            #[cfg(test)]
            crosses: false,
        };
        let mut targets = Vec::with_capacity(groups.len());
        for (series, paths) in &groups {
            targets.push((adder.root_for(mode, *series).await?, paths.clone()));
        }
        for root in targets
            .iter()
            .map(|(root, _)| root)
            .collect::<BTreeSet<_>>()
        {
            let known = has_files(db, &Root::new(mode, &root.to_string_lossy())).await?;
            let path = root.clone();
            if !blocking(move || Ok(is_there(&path, known))).await? {
                return Err(IpcError::new(
                    "folder_offline",
                    "that folder cannot be reached",
                ));
            }
        }
        let kept_free = storage.clone();
        blocking(move || Ok(room(&targets, how, &kept_free))).await??;

        with_desk(app, db, &roots, &storage, async |desk| {
            for (series, paths) in &groups {
                if let Some(id) = series {
                    let files = paths.iter().map(|path| new_file(path)).collect();
                    desk.remember_picks(mode, files, *id).await?;
                }
            }
            Ok(())
        })
        .await?;
        if !here.is_empty() {
            self.pick_here(app, db, mode, here, true).await?;
        }
        let after: Option<i64> = sqlx::query_scalar("SELECT MAX(id) FROM files")
            .fetch_one(&db.reader)
            .await?;
        let theirs = own_folders(app);
        let mut folders = self.0.dropped.lock().clone();
        folders.retain(|folder| {
            let mut paths = groups.iter().flat_map(|(_, paths)| paths);
            !theirs.contains(folder) && paths.any(|path| Path::new(path).starts_with(folder))
        });
        let plan = Kept {
            job: LibraryJob::new(JobKind::Add, mode),
            to: adder
                .root_for(mode, None)
                .await?
                .to_string_lossy()
                .into_owned(),
            what: What::Add(Adding {
                groups,
                how,
                after: after.unwrap_or_default(),
                folders,
                again: false,
            }),
        };
        let run = self
            .clone()
            .work(app.clone(), db.clone(), plan, claim, false);
        tauri::async_runtime::spawn(run);
        Ok(())
    }

    /// Gives files that are in the library the series that was picked for them. `claimed`: the caller has the job.
    async fn pick_here(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        picks: Vec<(SeriesRef, Vec<String>)>,
        claimed: bool,
    ) -> Result<(), IpcError> {
        let mut looked = false;
        for (picked, paths) in picks {
            let files = blocking(move || {
                let files = paths.into_iter().map(PathBuf::from).flat_map(|path| {
                    if path.is_dir() {
                        let pages = pages_in(&path).into_iter();
                        pages.map(|(page, _)| page).collect()
                    } else {
                        vec![path]
                    }
                });
                Ok(files
                    .map(|path| path_key(&path.to_string_lossy()))
                    .collect::<Vec<_>>())
            })
            .await?;
            let mut rows = rows_by_path(db).await?;
            if !looked && files.iter().any(|file| !rows.contains_key(file)) {
                looked = true;
                if claimed {
                    self.look_now(app, db, Some(mode), false).await?;
                } else {
                    self.look(app, db, Some(mode), false).await?;
                }
                rows = rows_by_path(db).await?;
            }
            let ids: Vec<i64> = files
                .iter()
                .filter_map(|file| rows.get(file))
                .filter(|(_, series)| series.as_ref() != Some(&picked))
                .map(|(id, _)| *id)
                .collect();
            if !ids.is_empty() {
                self.pick(app, db, mode, &ids, &picked).await?;
            }
        }
        Ok(())
    }

    pub(super) async fn run_add(
        &self,
        app: &AppHandle,
        db: &Db,
        plan: &Kept,
        adding: &Adding,
        meter: &Arc<Meter>,
    ) -> Result<JobState, IpcError> {
        let (folders, storage) = places(Some(app), Path::new("")).await?;
        let roots = roots(&folders);
        let naming = names_to_file(Some(app), db).await?;
        let settings = app.state::<SettingsStore>().get().await?;
        let engine = app.state::<TorrentEngine>();
        let adder = Adder {
            db,
            roots: &roots,
            storage: &storage,
            safety: &settings.safety,
            names: &naming.now,
            meter: meter.clone(),
            filing: engine.filing_lock(),
            pack: settings.library.pack_cbz,
            #[cfg(test)]
            crosses: false,
        };
        let mut news = Linked::new(app);
        let state = adder
            .run(plan, adding, |id| news.add(plan.mode(), id))
            .await;
        news.send();
        let units = sqlx::query_scalar(
            "SELECT DISTINCT unit_id FROM files WHERE id > ?1 AND unit_id IS NOT NULL AND missing_at IS NULL",
        );
        let units = units.bind(adding.after).fetch_all(&db.reader).await?;
        volumes_came(app, db, units);
        state
    }
}

/// Path, id and AniList id of the series of every file.
async fn rows_by_path(db: &Db) -> Result<HashMap<String, (i64, Option<SeriesRef>)>, IpcError> {
    let rows: Vec<(String, i64, Option<i64>)> = sqlx::query_as(concat!(
        "SELECT f.path, f.id, ",
        anilist_id_sql!("s"),
        " FROM files f LEFT JOIN series s ON s.id = f.series_id WHERE f.missing_at IS NULL",
    ))
    .fetch_all(&db.reader)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(path, id, series)| (path_key(&path), (id, series.map(SeriesRef::anilist))))
        .collect())
}

fn new_file(path: &str) -> Fresh {
    let folder = Path::new(path).parent().unwrap_or(Path::new(""));
    Fresh {
        path: path.to_string(),
        base: folder.parent().unwrap_or(folder).to_path_buf(),
        size: 0,
        here: false,
    }
}

/// `disk_reserve` when it does not all fit. What only gets another name on its own drive needs no room.
fn room(
    targets: &[(PathBuf, Vec<String>)],
    how: AddHow,
    storage: &Storage,
) -> Result<(), IpcError> {
    let mut drives: HashMap<PathBuf, Option<String>> = HashMap::new();
    let mut drive = |path: &Path| {
        let known = drives.get(path).cloned();
        known.unwrap_or_else(|| {
            let found = disk::drive_of(path);
            drives.insert(path.to_path_buf(), found.clone());
            found
        })
    };
    let mut needed: HashMap<Option<String>, (PathBuf, u64)> = HashMap::new();
    for (root, paths) in targets {
        let to = drive(root);
        for path in paths.iter().map(Path::new) {
            if how == AddHow::Move && drive(path.parent().unwrap_or(path)) == to {
                continue;
            }
            let bytes: u64 = if path.is_dir() {
                pages_in(path).iter().map(|(_, size)| size).sum()
            } else {
                std::fs::metadata(path).map(|meta| meta.len()).unwrap_or(0)
            };
            let entry = needed.entry(to.clone());
            entry.or_insert_with(|| (root.clone(), 0)).1 += bytes;
        }
    }
    for (root, bytes) in needed.values().filter(|(_, bytes)| *bytes > 0) {
        disk::check_space(root, *bytes as i64, storage)?;
    }
    Ok(())
}
