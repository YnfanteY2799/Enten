//! Moves the files of the library to another of its folders (`docs/reference/library.md` §6.13-4): everything that is in
//! one folder, or some series.
//!
//! A row always points at a whole file. The file gets its new name first, the row follows, and the old file goes last. What
//! is on its way is written down before anything happens, so `settle` can finish or undo it after a crash.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::io::ErrorKind;
use std::path::{MAIN_SEPARATOR, Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tokio::sync::Mutex;

use super::adding::bring::Adding;
use super::filing::{blocking, copy_whole, free_path, mtime_of};
use super::job::{JOB, JobState, LibraryJob, Meter, STEP, forget, keep, kept};
use super::layout::{base_of, is_page, is_subtitle, mode_of, strip_ext};
use super::naming::Homes;
use super::remove_empty_parents;
use super::scan::{Root, inside, is_hidden, is_there};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids, path_key};
use crate::engine::{TorrentEngine, disk};
use crate::error::IpcError;
use crate::settings::{Mode, Storage};

/// How often the numbers of a running job are written down.
const KEEP_EVERY: Duration = Duration::from_secs(5);
/// Before a file of this size they are written down too: it can take minutes.
const LARGE: u64 = 64 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum What {
    /// All that is in one folder. It leaves the list when nothing of the library stays in it.
    Folder(String),
    /// These series, from wherever they are.
    Series(Vec<i64>),
    /// *Tidy names* of these files, started at this time. Nothing leaves its folder of the library.
    Names(Vec<i64>, i64),
    /// *Drop to add*. These are not in the library yet.
    Add(Adding),
}

/// What is kept of a job.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Kept {
    pub job: LibraryJob,
    pub what: What,
    pub to: String,
}

impl Kept {
    pub fn mode(&self) -> Mode {
        self.job.mode
    }
}

/// One file on its way, with the subtitles that lie beside it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Step {
    pub id: i64,
    pub from: PathBuf,
    pub to: PathBuf,
    pub beside: Vec<(PathBuf, PathBuf)>,
    /// A chapter made of images: the whole folder. `id` is its first page.
    #[serde(default)]
    pub folder: bool,
}

#[derive(Debug, Clone)]
struct Item {
    id: i64,
    path: PathBuf,
    size: u64,
    /// The folder of the library it is in.
    root: PathBuf,
    /// The file, or the folder of a chapter made of images.
    thing: String,
    /// A torrent reads it.
    shared: bool,
}

/// What there is to move.
#[derive(Default)]
pub(super) struct Todo {
    items: Vec<Item>,
    /// qBittorrent may still use these.
    not_ours: Vec<String>,
    /// Rows of the folder without a file.
    gone: Vec<(i64, String)>,
}

impl Todo {
    pub fn bytes(&self) -> u64 {
        self.items.iter().map(|item| item.size).sum()
    }

    pub fn is_empty(&self) -> bool {
        self.items.is_empty() && self.not_ours.is_empty()
    }

    /// How much there is to move out of each folder.
    pub fn by_folder(&self) -> BTreeMap<PathBuf, u64> {
        let mut found = BTreeMap::new();
        for item in &self.items {
            *found.entry(item.root.clone()).or_default() += item.size;
        }
        found
    }

    fn things(&self) -> HashSet<&str> {
        self.items.iter().map(|item| item.thing.as_str()).collect()
    }
}

/// Why a file, or everything, does not go on.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Halt {
    Stopped,
    /// This one stays, and the next ones go on.
    Stays(String),
    /// None of them can go on.
    Ends(String),
}

impl From<IpcError> for Halt {
    fn from(e: IpcError) -> Self {
        Self::Ends(e.message)
    }
}

/// Where a test ends Enten.
#[cfg(test)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Point {
    Noted,
    HalfCopied,
    Named,
    Pointed,
    Deleted,
}

pub(super) struct End {
    pub state: JobState,
    /// Nothing of the library is in the old folder any more.
    pub empty: bool,
}

pub(super) struct Mover<'a> {
    pub db: &'a Db,
    pub storage: &'a Storage,
    pub roots: &'a [Root],
    pub meter: Arc<Meter>,
    /// Held for one file at a time, so downloads are filed in between.
    pub filing: &'a Mutex<()>,
    /// Sharing goes on from the new place.
    pub engine: Option<(&'a AppHandle, &'a TorrentEngine)>,
    pub homes: Homes,
    #[cfg(test)]
    copies: bool,
    #[cfg(test)]
    crash: Option<Point>,
}

impl<'a> Mover<'a> {
    pub fn new(
        db: &'a Db,
        storage: &'a Storage,
        roots: &'a [Root],
        meter: Arc<Meter>,
        filing: &'a Mutex<()>,
        engine: Option<(&'a AppHandle, &'a TorrentEngine)>,
        homes: Homes,
    ) -> Self {
        Self {
            db,
            storage,
            roots,
            meter,
            filing,
            engine,
            homes,
            #[cfg(test)]
            copies: false,
            #[cfg(test)]
            crash: None,
        }
    }

    pub async fn run(&self, plan: &Kept) -> Result<End, IpcError> {
        let to = Root::new(plan.mode(), &plan.to);
        let drive = {
            let known = has_files(self.db, &to).await?;
            let path = to.path.clone();
            blocking(move || {
                Ok(is_there(&path, known)
                    .then(|| disk::drive_of(&path))
                    .flatten())
            })
            .await?
        };
        let before = self.meter.job();
        let mut done: HashSet<String> = HashSet::new();
        let mut failed: HashMap<String, (Item, String)> = HashMap::new();
        let mut folders: BTreeSet<PathBuf> = BTreeSet::new();
        let mut went: HashSet<i64> = HashSet::new();
        let mut halt = drive.is_none().then(|| Halt::Ends("folder_offline".into()));
        let mut again = false;
        let mut written = Instant::now();
        // Once more until nothing is new: a download can be filed meanwhile.
        while halt.is_none() {
            let mut todo = match todo(self.db, self.roots, plan).await {
                Ok(todo) => todo,
                Err(e) if e.code == "folder_offline" => {
                    halt = Some(Halt::Ends(e.code));
                    break;
                }
                Err(e) => return Err(e),
            };
            todo.items.retain(|item| {
                let key = path_key(&item.path.to_string_lossy());
                if went.contains(&item.id) && !failed.contains_key(&key) {
                    // It did not go, whatever it said. Not a second time.
                    failed.insert(key.clone(), (item.clone(), "changed".into()));
                }
                !failed.contains_key(&key)
            });
            if todo.items.is_empty() {
                // What was open in a player gets one more chance.
                let open = failed.values().any(|(_, reason)| reason == "in_use");
                if again || !open {
                    break;
                }
                again = true;
                failed.retain(|_, (_, reason)| reason != "in_use");
                continue;
            }
            let (more, bytes) = {
                let mut things = todo.things();
                things.extend(failed.values().map(|(item, _)| item.thing.as_str()));
                things.retain(|thing| !done.contains(*thing));
                let stuck: u64 = failed.values().map(|(item, _)| item.size).sum();
                (things.len(), todo.bytes() + stuck)
            };
            self.meter.count(|job| {
                job.total = before.done + done.len() + more;
                job.total_bytes = job.bytes + bytes;
            });
            self.keep(plan).await?;
            let mut left: HashMap<String, usize> = HashMap::new();
            for item in &todo.items {
                *left.entry(item.thing.clone()).or_default() += 1;
            }
            for item in todo.items {
                if self.meter.stopping() {
                    halt = Some(Halt::Stopped);
                    break;
                }
                if written.elapsed() >= KEEP_EVERY || item.size >= LARGE {
                    written = Instant::now();
                    self.keep(plan).await?;
                }
                match self.carry(&item, &to, drive.as_deref()).await {
                    Ok(()) => {
                        went.insert(item.id);
                        folders.extend(self.homes.of(&item.path, &item.root));
                        let rest = left.entry(item.thing.clone()).or_default();
                        *rest = rest.saturating_sub(1);
                        if *rest == 0 && done.insert(item.thing.clone()) {
                            self.meter.count(|job| job.done = before.done + done.len());
                        }
                    }
                    Err(Halt::Stays(reason)) => {
                        failed.insert(path_key(&item.path.to_string_lossy()), (item, reason));
                    }
                    Err(end) => {
                        if let Halt::Ends(reason) = &end {
                            let key = path_key(&item.path.to_string_lossy());
                            failed.insert(key, (item, reason.clone()));
                        }
                        halt = Some(end);
                        break;
                    }
                }
            }
        }

        let mut left: Vec<(String, String)> = failed
            .into_values()
            .map(|(item, reason)| (item.path.to_string_lossy().into_owned(), reason))
            .collect();
        left.sort();
        let state = match &halt {
            None => JobState::Done,
            Some(Halt::Stopped) => JobState::Stopped,
            Some(_) => JobState::Failed,
        };
        let mut empty = false;
        if state == JobState::Done {
            let stays = todo(self.db, self.roots, plan).await?;
            empty = stays.is_empty();
            let not_ours = stays.not_ours.iter();
            left.extend(not_ours.map(|path| (path.clone(), "qbittorrent".to_string())));
            if empty && let What::Folder(from) = &plan.what {
                self.repoint(&Root::new(plan.mode(), from), &to, stays.gone)
                    .await?;
            }
            let looked: Vec<PathBuf> = match &plan.what {
                What::Folder(from) => vec![Root::new(plan.mode(), from).path],
                _ => folders.into_iter().collect(),
            };
            let unknown = self.unknown(looked).await?;
            left.extend(
                unknown
                    .into_iter()
                    .map(|path| (path, "unknown".to_string())),
            );
        } else if let (Some(Halt::Ends(reason)), true) = (&halt, left.is_empty()) {
            left.push((plan.to.clone(), reason.clone()));
        }
        self.meter.count(|job| {
            job.name = None;
            job.left.clear();
            job.left_count = 0;
            for (path, reason) in &left {
                job.leave(path, reason);
            }
        });
        Ok(End { state, empty })
    }

    /// The numbers, for after a crash.
    async fn keep(&self, plan: &Kept) -> Result<(), IpcError> {
        let now = Kept {
            job: self.meter.job(),
            ..plan.clone()
        };
        keep(self.db, JOB, &now).await
    }

    #[cfg(test)]
    fn here(&self, point: Point) -> Result<(), Halt> {
        if self.crash == Some(point) {
            return Err(Halt::Ends("crash".into()));
        }
        Ok(())
    }

    /// Moves one file, with the subtitles beside it.
    async fn carry(&self, item: &Item, to: &Root, drive: Option<&str>) -> Result<(), Halt> {
        let _filing = self.filing.lock().await;
        let row: Option<String> = sqlx::query_scalar("SELECT path FROM files WHERE id = ?1")
            .bind(item.id)
            .fetch_optional(&self.db.reader)
            .await
            .map_err(IpcError::from)?;
        // It was deleted or sorted meanwhile. The next look finds it where it is.
        if row.is_none_or(|path| Path::new(&path) != item.path) {
            return Ok(());
        }
        let wanted = to.path.join(below(&item.path, &item.root));
        let (from, root, target, home) = (
            item.path.clone(),
            item.root.clone(),
            to.path.clone(),
            drive.map(String::from),
        );
        let step = blocking(move || {
            // An unplugged drive can leave its folder behind, on the drive of the system.
            if !target.is_dir() || disk::drive_of(&target) != home || !root.is_dir() {
                return Ok(Err("folder_offline"));
            }
            if !from.is_file() {
                return Ok(Err("gone"));
            }
            let to = free_path(wanted);
            let beside: Vec<(PathBuf, PathBuf)> = subtitles_of(&from)
                .into_iter()
                .filter_map(|(path, rest)| {
                    let name = format!("{}{rest}", to.file_stem()?.to_string_lossy());
                    Some((path, free_path(to.with_file_name(name))))
                })
                .collect();
            Ok(Ok((to, beside)))
        })
        .await?;
        let (target, mut beside) = match step {
            Ok(found) => found,
            // The next scan says so.
            Err("gone") => return Ok(()),
            Err(why) => return Err(Halt::Ends(why.into())),
        };
        for at in (0..beside.len()).rev() {
            // One with a row of its own goes by itself.
            let known: bool =
                sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM files WHERE path = ?1)")
                    .bind(beside[at].0.to_string_lossy().into_owned())
                    .fetch_one(&self.db.reader)
                    .await
                    .map_err(IpcError::from)?;
            if known {
                beside.remove(at);
            }
        }
        let step = Step {
            id: item.id,
            from: item.path.clone(),
            to: target,
            beside,
            folder: false,
        };
        let base = self.meter.job().bytes;
        let name = step
            .from
            .file_name()
            .map(|name| name.to_string_lossy().into_owned());
        self.meter.count(|job| job.name = name);
        keep(self.db, STEP, &step).await?;
        #[cfg(test)]
        self.here(Point::Noted)?;
        let gone = self.take(&step, item, &to.path).await;
        #[cfg(test)]
        if self.crash.is_some() {
            return gone.map(|_| ());
        }
        if !matches!(gone, Ok(true)) {
            forget(self.db, STEP).await?;
            self.meter.count(|job| job.bytes = base);
            let (folder, root) = (step.to.clone(), to.path.clone());
            // Folders made for it.
            blocking(move || {
                remove_empty_parents(&folder, &[root]);
                Ok(())
            })
            .await?;
            return gone.map(|_| ());
        }
        follow_beside(self.db, &step).await;
        forget(self.db, STEP).await?;
        self.meter.count(|job| job.bytes = base + item.size);
        let (from, root) = (step.from, item.root.clone());
        blocking(move || {
            remove_empty_parents(&from, &[root]);
            Ok(())
        })
        .await?;
        Ok(())
    }

    /// The file, the row, and the old file, in this order. An error leaves the file and its row where they were, and so
    /// does `false`: the row went away meanwhile.
    async fn take(&self, step: &Step, item: &Item, root: &Path) -> Result<bool, Halt> {
        let copied = !self.rename(step).await?;
        if copied {
            self.copy(step, item, root).await?;
        }
        #[cfg(test)]
        self.here(Point::Named)?;
        let undo = async || {
            let (from, to) = (step.from.clone(), step.to.clone());
            let undone = blocking(move || {
                if copied {
                    std::fs::remove_file(&to)
                } else {
                    std::fs::rename(&to, &from)
                }
            });
            if let Err(e) = undone.await {
                tracing::warn!(path = %step.to.display(), error = %e.message, "a move could not be undone");
            }
        };
        match point(self.db, step.id, &step.from, &step.to).await {
            Ok(true) => {}
            Ok(false) => {
                undo().await;
                return Ok(false);
            }
            Err(e) => {
                undo().await;
                return Err(e.into());
            }
        }
        #[cfg(test)]
        self.here(Point::Pointed)?;
        self.tell_sharing(item).await;
        if copied {
            let from = step.from.clone();
            let deleted = blocking(move || Ok(delete(&from))).await?;
            if let Err(why) = deleted {
                // A player opened it during the copy.
                point(self.db, step.id, &step.to, &step.from).await?;
                self.tell_sharing(item).await;
                undo().await;
                return Err(Halt::Stays(why));
            }
        }
        #[cfg(test)]
        self.here(Point::Deleted)?;
        Ok(true)
    }

    /// False when it is on another drive.
    async fn rename(&self, step: &Step) -> Result<bool, Halt> {
        #[cfg(test)]
        let copies = self.copies;
        #[cfg(not(test))]
        let copies = false;
        let (from, to) = (step.from.clone(), step.to.clone());
        let renamed = blocking(move || {
            if let Some(folder) = to.parent() {
                std::fs::create_dir_all(folder)?;
            }
            if copies {
                return Ok(Ok(false));
            }
            Ok(match std::fs::rename(&from, &to) {
                Ok(()) => Ok(true),
                Err(e) if e.kind() == ErrorKind::CrossesDevices => Ok(false),
                Err(e) => Err(why(&e)),
            })
        })
        .await
        .map_err(|e| ends_or_stays(e.message))?;
        renamed.map_err(ends_or_stays)
    }

    async fn copy(&self, step: &Step, item: &Item, root: &Path) -> Result<(), Halt> {
        disk::check_space(root, item.size as i64, self.storage).map_err(|e| {
            Halt::Ends(if e.code == "disk_reserve" {
                "disk_full".into()
            } else {
                e.message
            })
        })?;
        #[cfg(test)]
        if self.crash == Some(Point::HalfCopied) {
            std::fs::write(part_of(step), b"half").unwrap();
            return self.here(Point::HalfCopied);
        }
        let (step, meter) = (step.clone(), self.meter.clone());
        let base = meter.job().bytes;
        let copied = blocking(move || {
            // Before the whole of it is copied for nothing.
            if let Err(e) = can_delete(&step.from) {
                return Ok(Err(why(&e)));
            }
            let mut passed = 0;
            let copied = copy_whole(&step.from, &part_of(&step), &step.to, &mut |n| {
                // Written and read back: each is half of the work.
                passed += n;
                meter.count(|job| job.bytes = base + passed / 2);
                !meter.stopping()
            });
            Ok(copied.map_err(|e| match e.kind() {
                ErrorKind::Interrupted => "stopped".to_string(),
                _ => why(&e),
            }))
        })
        .await?;
        copied.map_err(|why| match why.as_str() {
            "stopped" => Halt::Stopped,
            _ => ends_or_stays(why),
        })
    }

    async fn tell_sharing(&self, item: &Item) {
        if let (true, Some((app, engine))) = (item.shared, self.engine)
            && let Err(e) = engine.library_changed(Some(app), self.db, &[]).await
        {
            tracing::warn!(error = %e.message, "sharing did not hear of a moved file");
        }
    }

    /// Files that were lost already are lost in the new folder: the old one is not the library's any more.
    async fn repoint(
        &self,
        from: &Root,
        to: &Root,
        gone: Vec<(i64, String)>,
    ) -> Result<(), IpcError> {
        for (id, path) in gone {
            let old = PathBuf::from(&path);
            let new = to.path.join(below(&old, &from.path));
            let query = sqlx::query(
                "UPDATE files SET path = ?1, missing_at = COALESCE(missing_at, ?2) WHERE id = ?3 AND path = ?4 \
                   AND NOT EXISTS (SELECT 1 FROM files WHERE path = ?1)",
            )
            .bind(new.to_string_lossy().into_owned())
            .bind(now_ms())
            .bind(id)
            .bind(path);
            self.db.execute(Priority::User, query).await?;
        }
        Ok(())
    }

    /// Files in these folders that the library does not know.
    async fn unknown(&self, folders: Vec<PathBuf>) -> Result<Vec<String>, IpcError> {
        let known: Vec<String> = sqlx::query_scalar("SELECT path FROM files")
            .fetch_all(&self.db.reader)
            .await?;
        blocking(move || {
            let known: HashSet<String> = known.iter().map(|path| path_key(path)).collect();
            let mut found = Vec::new();
            let mut folders = folders;
            while let Some(folder) = folders.pop() {
                let Ok(entries) = std::fs::read_dir(&folder) else {
                    continue;
                };
                for entry in entries.flatten() {
                    let name = entry.file_name().to_string_lossy().into_owned();
                    let Ok(kind) = entry.file_type() else {
                        continue;
                    };
                    if is_hidden(&name) || made_by_system(&name) || kind.is_symlink() {
                        continue;
                    }
                    let path = entry.path().to_string_lossy().into_owned();
                    if kind.is_dir() {
                        folders.push(entry.path());
                    } else if !known.contains(&path_key(&path)) {
                        found.push(path);
                    }
                }
            }
            found.sort();
            Ok(found)
        })
        .await
    }
}

/// The library has files in this folder.
pub(super) async fn has_files(db: &Db, folder: &Root) -> Result<bool, IpcError> {
    let paths: Vec<String> = sqlx::query_scalar("SELECT path FROM files WHERE missing_at IS NULL")
        .fetch_all(&db.reader)
        .await?;
    Ok(paths.iter().any(|path| folder.holds(&path_key(path))))
}

pub(super) fn made_by_system(name: &str) -> bool {
    ["desktop.ini", "Thumbs.db"]
        .iter()
        .any(|one| name.eq_ignore_ascii_case(one))
}

/// The part of `path` after `root`, which holds it.
fn below(path: &Path, root: &Path) -> PathBuf {
    path.components().skip(root.components().count()).collect()
}

fn part_of(step: &Step) -> PathBuf {
    step.to.with_file_name(format!(".enten-{}.part", step.id))
}

/// Subtitles with the name of this file that lie next to it, and what follows that name. The ones the library knows have
/// a row, and go by themselves when they are not with their video.
pub(super) fn subtitles_of(path: &Path) -> Vec<(PathBuf, String)> {
    let name = path.to_string_lossy();
    if mode_of(&name) != Some(Mode::Anime) {
        return Vec::new();
    }
    let stem = strip_ext(base_of(&name)).to_string();
    let Some(entries) = path
        .parent()
        .and_then(|folder| std::fs::read_dir(folder).ok())
    else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            let rest = name.strip_prefix(&stem)?;
            (rest.starts_with('.') && is_subtitle(&name)).then(|| (entry.path(), rest.to_string()))
        })
        .collect()
}

/// In the words the page has for it.
pub(super) fn why(e: &std::io::Error) -> String {
    // ERROR_SHARING_VIOLATION and ERROR_LOCK_VIOLATION.
    if cfg!(windows) && matches!(e.raw_os_error(), Some(32 | 33)) {
        return "in_use".into();
    }
    match e.kind() {
        ErrorKind::ResourceBusy => "in_use".into(),
        ErrorKind::PermissionDenied => "no_permission".into(),
        ErrorKind::StorageFull => "disk_full".into(),
        _ => e.to_string(),
    }
}

/// A full drive stops the others too.
pub(super) fn ends_or_stays(why: String) -> Halt {
    if why == "disk_full" {
        Halt::Ends(why)
    } else {
        Halt::Stays(why)
    }
}

/// An error when something has the file open in a way that keeps it from being deleted.
pub(super) fn can_delete(path: &Path) -> std::io::Result<()> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        const DELETE: u32 = 0x0001_0000;
        std::fs::OpenOptions::new().access_mode(DELETE).open(path)?;
    }
    #[cfg(not(windows))]
    let _ = path;
    Ok(())
}

/// Some programs only look at a file for a moment.
pub(super) fn delete(path: &Path) -> Result<(), String> {
    let mut tries = 0;
    loop {
        match std::fs::remove_file(path) {
            Ok(()) => return Ok(()),
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
            Err(e) if tries == 5 => return Err(why(&e)),
            Err(_) => std::thread::sleep(Duration::from_millis(200)),
        }
        tries += 1;
    }
}

/// The row follows its file. False when there is no such row any more.
pub(super) async fn point(db: &Db, id: i64, from: &Path, to: &Path) -> Result<bool, IpcError> {
    let mtime = {
        let to = to.to_path_buf();
        blocking(move || Ok(mtime_of(&std::fs::metadata(to)?))).await?
    };
    let (from, to) = (
        from.to_string_lossy().into_owned(),
        to.to_string_lossy().into_owned(),
    );
    let changed = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                // What was there once is not on the disk: `free_path` looked.
                sqlx::query("DELETE FROM files WHERE path = ?1 AND id <> ?2")
                    .bind(&to)
                    .bind(id)
                    .execute(&mut *conn)
                    .await?;
                let changed = sqlx::query(
                    "UPDATE files SET path = ?1, mtime = ?2, missing_at = NULL WHERE id = ?3 AND path IN (?1, ?4)",
                )
                .bind(to)
                .bind(mtime)
                .bind(id)
                .bind(from)
                .execute(&mut *conn)
                .await?;
                Ok(changed.rows_affected())
            })
        })
        .await?;
    Ok(changed > 0)
}

/// The rows of all that is in a folder follow it. False when there are none.
pub(super) async fn point_folder(db: &Db, from: &Path, to: &Path) -> Result<bool, IpcError> {
    let with_end = |path: &Path| format!("{}{MAIN_SEPARATOR}", path.to_string_lossy());
    let (from, to) = (with_end(from), with_end(to));
    let changed = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let rows: Vec<(i64, String)> = sqlx::query_as(
                    "SELECT id, path FROM files WHERE substr(path, 1, length(?1)) = ?1 COLLATE ENTEN_PATH",
                )
                .bind(&from)
                .fetch_all(&mut *conn)
                .await?;
                let long = from.chars().count();
                for (id, path) in &rows {
                    let new = format!("{to}{}", path.chars().skip(long).collect::<String>());
                    // The folder was not there, so nothing is lost with a row that says so.
                    sqlx::query("DELETE FROM files WHERE path = ?1 AND id <> ?2")
                        .bind(&new)
                        .bind(id)
                        .execute(&mut *conn)
                        .await?;
                    sqlx::query("UPDATE files SET path = ?1 WHERE id = ?2")
                        .bind(new)
                        .bind(id)
                        .execute(&mut *conn)
                        .await?;
                }
                Ok(rows.len())
            })
        })
        .await?;
    Ok(changed > 0)
}

/// The subtitles beside a video that moved, and their rows. One that cannot go stays, and is counted with what Enten does
/// not know.
pub(super) async fn follow_beside(db: &Db, step: &Step) {
    move_beside(step).await;
    for (from, to) in &step.beside {
        let (old, new) = (from.clone(), to.clone());
        let went = blocking(move || Ok(new.is_file() && !old.exists())).await;
        let id = sqlx::query_scalar("SELECT id FROM files WHERE path = ?1")
            .bind(from.to_string_lossy().into_owned())
            .fetch_optional(&db.reader)
            .await;
        let pointed = match (went, id) {
            (Ok(true), Ok(Some(id))) => point(db, id, from, to).await.map(|_| ()),
            (_, Err(e)) => Err(e.into()),
            (Err(e), _) => Err(e),
            _ => Ok(()),
        };
        if let Err(e) = pointed {
            tracing::warn!(path = %to.display(), error = %e.message, "the row of a subtitle did not follow it");
        }
    }
}

async fn move_beside(step: &Step) {
    let (step, part) = (step.clone(), part_of(step));
    let gone = blocking(move || {
        for (from, to) in &step.beside {
            if !from.is_file() {
                continue;
            }
            if to.exists() {
                // Its copy, from before a crash.
                if same_bytes(from, to)? {
                    std::fs::remove_file(from)?;
                }
                continue;
            }
            match std::fs::rename(from, to) {
                Err(e) if e.kind() == ErrorKind::CrossesDevices => {
                    copy_whole(from, &part, to, &mut |_| true)?;
                    std::fs::remove_file(from)?;
                }
                other => other?,
            }
        }
        Ok(())
    });
    if let Err(e) = gone.await {
        tracing::warn!(error = %e.message, "a subtitle stays where it was");
    }
}

pub(super) fn same_bytes(a: &Path, b: &Path) -> std::io::Result<bool> {
    use std::io::Read;
    let (mut a, mut b) = (std::fs::File::open(a)?, std::fs::File::open(b)?);
    if a.metadata()?.len() != b.metadata()?.len() {
        return Ok(false);
    }
    let (mut one, mut two) = (vec![0; 1 << 20], vec![0; 1 << 20]);
    loop {
        let n = a.read(&mut one)?;
        if n == 0 {
            return Ok(true);
        }
        b.read_exact(&mut two[..n])?;
        if one[..n] != two[..n] {
            return Ok(false);
        }
    }
}

/// Finishes or undoes the file that was on its way when Enten ended, before anything looks at the folders.
pub(super) async fn settle(db: &Db) -> Result<(), IpcError> {
    let Some(step) = kept::<Step>(db, STEP).await? else {
        return Ok(());
    };
    if step.folder {
        let (old, new) = (step.from.clone(), step.to.clone());
        // The disk has it in one of the two: a folder is renamed at once.
        let went = blocking(move || Ok(new.is_dir() && !old.exists())).await?;
        if went {
            point_folder(db, &step.from, &step.to).await?;
        }
        return forget(db, STEP).await;
    }
    enum Found {
        Both,
        New,
        Old,
    }
    let look = step.clone();
    let found = blocking(move || {
        let _ = std::fs::remove_file(part_of(&look));
        let (old, new) = (look.from.is_file(), look.to.is_file());
        Ok(match (old, new) {
            // It has its name only after it was compared. Once more: the other one is about to be deleted.
            (true, true) if same_bytes(&look.from, &look.to)? => Found::Both,
            (false, true) => Found::New,
            _ => Found::Old,
        })
    })
    .await?;
    if matches!(found, Found::Both | Found::New) {
        let known = point(db, step.id, &step.from, &step.to).await?;
        if matches!(found, Found::Both) {
            // Without a row, the file is the one that was there before.
            let old = if known { &step.from } else { &step.to }.clone();
            let deleted = blocking(move || Ok(delete(&old))).await?;
            if deleted.is_err() && known {
                point(db, step.id, &step.to, &step.from).await?;
                let new = step.to.clone();
                blocking(move || std::fs::remove_file(new)).await?;
                return forget(db, STEP).await;
            }
        }
        if known {
            follow_beside(db, &step).await;
        }
    }
    forget(db, STEP).await
}

/// What there is to move now. Reads the disk: a file that is not there cannot go. `folder_offline` when a folder it reads
/// is away: then nothing says what is left in it.
pub(super) async fn todo(db: &Db, roots: &[Root], plan: &Kept) -> Result<Todo, IpcError> {
    type Row = (i64, String, i64, String, Option<String>, bool, bool);
    let wanted = match &plan.what {
        What::Folder(_) | What::Add(_) => None,
        What::Series(ids) | What::Names(ids, _) => Some(json_ids(ids)),
    };
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT f.id, f.path, f.size_bytes, f.origin, s.mode, \
                f.torrent_file_id IS NOT NULL OR EXISTS (SELECT 1 FROM shared_files WHERE file_id = f.id), \
                f.missing_at IS NOT NULL \
         FROM files f LEFT JOIN series s ON s.id = f.series_id \
         WHERE ?1 IS NULL OR f.series_id IN (SELECT value FROM json_each(?1)) ORDER BY f.path",
    )
    .bind(wanted)
    .fetch_all(&db.reader)
    .await?;
    let mode = plan.mode();
    let to = Root::new(mode, &plan.to);
    let from = match &plan.what {
        What::Folder(from) => vec![Root::new(mode, from)],
        // Not asked for: those stay where they are.
        What::Names(..) | What::Add(_) => Vec::new(),
        What::Series(_) => {
            let others = roots
                .iter()
                .filter(|root| root.mode == mode && !root.is(&to.path));
            others.cloned().collect()
        }
    };
    let foreign: Vec<Root> = roots
        .iter()
        .filter(|root| root.mode != mode)
        .cloned()
        .collect();
    blocking(move || {
        let mut todo = Todo::default();
        let mut read: Vec<&Root> = Vec::new();
        for (id, path, size, origin, of, shared, missing) in rows {
            let key = path_key(&path);
            let Some(root) = from.iter().find(|root| root.holds(&key)) else {
                continue;
            };
            // Both modes can be in one folder.
            let mine = || match &of {
                Some(of) => Mode::from_label(of) == mode,
                None => mode_of(&path).is_none_or(|of| of == mode),
            };
            if to.holds(&key) || foreign.iter().any(|root| root.holds(&key)) && !mine() {
                continue;
            }
            if !missing && !read.iter().any(|one| one.is(&root.path)) {
                read.push(root);
            }
            if !Path::new(&path).is_file() {
                todo.gone.push((id, path));
                continue;
            }
            if origin == "import" {
                todo.not_ours.push(path);
                continue;
            }
            let file = PathBuf::from(&path);
            let chapter = file.parent().filter(|_| is_page(&path));
            let thing = path_key(&chapter.unwrap_or(&file).to_string_lossy());
            todo.items.push(Item {
                id,
                size: size.max(0) as u64,
                root: root.path.clone(),
                path: file,
                thing,
                shared,
            });
        }
        // After the files: a drive that went away among them is noticed too.
        if read.iter().any(|root| !is_there(&root.path, true)) {
            return Ok(Err(IpcError::new(
                "folder_offline",
                "that folder cannot be reached",
            )));
        }
        Ok(Ok(todo))
    })
    .await?
}

pub(super) fn empties(plan: &Kept, folder: &Root) -> bool {
    matches!(&plan.what, What::Folder(from) if folder.is(&Root::new(plan.mode(), from).path))
        && plan.mode() == folder.mode
}

/// True when a job has to do with this folder.
pub(super) fn concerns(plan: &Kept, folder: &Root) -> bool {
    let is = |path: &str| folder.is(&Root::new(plan.mode(), path).path);
    plan.mode() == folder.mode
        && (is(&plan.to) || matches!(&plan.what, What::Folder(from) if is(from)))
}

/// Takes the old folder away when nothing is in it, not even something Enten does not know. Never one of `keep`: the
/// folders of the user's account.
pub(super) fn remove_if_empty(folder: &Path, keep: &[PathBuf]) {
    let key = path_key(&folder.to_string_lossy());
    let theirs = keep.iter().any(|one| {
        let one = path_key(&one.to_string_lossy());
        one == key || inside(&one, &key)
    });
    if !theirs {
        let _ = std::fs::remove_dir(folder);
    }
}

#[cfg(test)]
mod tests;
