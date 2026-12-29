//! *Tidy names* at work (`docs/reference/library.md` §6.13-10): files get another name inside their folder of the library,
//! and *Undo* gives them back the one they had.
//!
//! Every step leaves a whole file with a row that points at it. What is on its way is written down first, as for a move,
//! so `moving::settle` can put it in order after a crash. Nothing is ever written over.

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tokio::sync::Mutex;

use super::filing::blocking;
use super::job::{JobState, Meter, STEP, TIDIED, forget, keep, kept};
use super::moving::{Halt, Step, follow_beside, point, point_folder, why};
use super::remove_empty_parents;
use super::scan::{Root, is_there};
use super::sorting::{Line, numbered};
use crate::db::{Db, path_key};
use crate::engine::TorrentEngine;
use crate::error::IpcError;
use crate::settings::Mode;

/// What the last *Tidy names* did. A line of the list each.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub(super) struct Log {
    /// When it started. One that goes on after a stop has the same.
    pub at: i64,
    pub manga: bool,
    pub lines: Vec<Vec<Step>>,
}

/// `TidyUndo` in `ipc.md`: what *Undo* would put back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TidyUndo {
    pub files: usize,
    pub mode: Mode,
    pub at: i64,
}

/// `tidy_undo`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
pub struct Untidied {
    pub restored: usize,
    pub left: usize,
}

impl Log {
    /// Those that are still where the tidy put them. One the user moved since is theirs.
    pub async fn load(db: &Db) -> Result<Self, IpcError> {
        let mut log = kept::<Self>(db, TIDIED).await?.unwrap_or_default();
        let rows: HashMap<i64, String> = sqlx::query_as("SELECT id, path FROM files")
            .fetch_all(&db.reader)
            .await?
            .into_iter()
            .collect();
        for line in &mut log.lines {
            line.retain(|step| {
                rows.get(&step.id)
                    .is_some_and(|path| is_at(step, path, &step.to))
            });
        }
        log.lines.retain(|line| !line.is_empty());
        Ok(log)
    }

    /// A chapter made of images is one.
    fn files(&self) -> usize {
        self.lines.iter().map(Vec::len).sum()
    }

    pub fn undo(&self) -> Option<TidyUndo> {
        (!self.lines.is_empty()).then_some(TidyUndo {
            files: self.files(),
            mode: if self.manga { Mode::Manga } else { Mode::Anime },
            at: self.at,
        })
    }

    async fn write(&self, db: &Db) -> Result<(), IpcError> {
        if self.lines.is_empty() {
            forget(db, TIDIED).await
        } else {
            keep(db, TIDIED, self).await
        }
    }
}

/// `path` is the one in the row of the file, or of the first page of a chapter.
fn is_at(step: &Step, path: &str, place: &Path) -> bool {
    let path = Path::new(path);
    let thing = if step.folder {
        path.parent().unwrap_or(path)
    } else {
        path
    };
    key(thing) == key(place)
}

fn key(path: &Path) -> String {
    path_key(&path.components().collect::<PathBuf>().to_string_lossy())
}

/// One file on its way.
struct Task {
    step: Step,
    /// Where it was before any of this.
    first: PathBuf,
    /// Its subtitles too.
    first_beside: Vec<PathBuf>,
    /// It has stepped aside for one that waited for its name.
    aside: bool,
    /// The name without a number, for when the one of the step is taken.
    want: PathBuf,
    line: usize,
    root: PathBuf,
    shared: bool,
}

impl Task {
    fn new(step: Step, want: Option<PathBuf>, line: usize, root: PathBuf, shared: bool) -> Self {
        Self {
            want: want.unwrap_or_else(|| step.to.clone()),
            first: step.from.clone(),
            first_beside: step.beside.iter().map(|(from, _)| from.clone()).collect(),
            step,
            aside: false,
            line,
            root,
            shared,
        }
    }

    /// It is called something else than it was going to be, and so are its subtitles.
    fn aim(&mut self, to: PathBuf) {
        for (_, beside) in &mut self.step.beside {
            *beside = with_stem_of(beside, &self.step.to, &to);
        }
        self.step.to = to;
    }

    /// It went where nobody wanted to be. The next step is the one it is there for.
    fn turn(&mut self, wanted: PathBuf) {
        self.aside = true;
        self.step.from = self.step.to.clone();
        for (from, to) in &mut self.step.beside {
            from.clone_from(to);
        }
        self.aim(wanted);
    }

    /// All of it as one step, for *Undo*. `None` when nothing came of it.
    fn whole(self, there: bool) -> Option<Step> {
        let (now, beside): (PathBuf, Vec<PathBuf>) = if there {
            let beside = self.step.beside.into_iter().map(|(_, to)| to);
            (self.step.to, beside.collect())
        } else {
            let beside = self.step.beside.into_iter().map(|(from, _)| from);
            (self.step.from, beside.collect())
        };
        (key(&now) != key(&self.first)).then(|| Step {
            id: self.step.id,
            from: self.first,
            to: now,
            beside: self.first_beside.into_iter().zip(beside).collect(),
            folder: self.step.folder,
        })
    }
}

/// How one of them went.
enum Went {
    There,
    /// Something is where it should go.
    Taken,
}

pub(super) struct Renamer<'a> {
    pub db: &'a Db,
    pub roots: &'a [Root],
    pub meter: Arc<Meter>,
    /// Held for one file at a time, so downloads are filed in between.
    pub filing: &'a Mutex<()>,
    /// Sharing goes on with the new name.
    pub engine: Option<(&'a AppHandle, &'a TorrentEngine)>,
}

impl Renamer<'_> {
    /// Gives the files of these lines their new names. `at`: when the user started it.
    pub async fn tidy(&self, mode: Mode, at: i64, lines: Vec<Line>) -> Result<JobState, IpcError> {
        let before = self.meter.job();
        let files: usize = lines.iter().map(|line| line.steps.len()).sum();
        let total = before.done + files;
        self.meter.count(|job| job.total = total);
        let mut log = Log::load(self.db).await?;
        let last = log.clone();
        if log.at != at {
            if lines.is_empty() {
                return Ok(JobState::Done);
            }
            log = Log {
                at,
                manga: mode == Mode::Manga,
                lines: Vec::new(),
            };
        }
        // Before the first one, so *Undo* is there after a crash. It passes over those that did not go.
        let mut whole = log.clone();
        whole
            .lines
            .extend(lines.iter().map(|line| line.steps.clone()));
        whole.write(self.db).await?;
        let tasks = lines.into_iter().enumerate().flat_map(|(n, line)| {
            let (root, want, shared) = (line.root, line.want, line.shared);
            let steps = line.steps.into_iter();
            steps.map(move |step| Task::new(step, want.clone(), n, root.clone(), shared))
        });
        let (state, gone, left) = self.run(tasks.collect(), false).await?;
        log.lines.extend(gone);
        // Nothing got another name, so the last one that did something is still there to undo.
        let log = if log.lines.is_empty() { last } else { log };
        log.write(self.db).await?;
        self.meter.count(|job| {
            job.name = None;
            job.left.clear();
            job.left_count = 0;
            for (path, reason) in &left {
                job.leave(&path.to_string_lossy(), reason);
            }
        });
        Ok(state)
    }

    /// Every name back as it was. What cannot go back stays in the list, for another try.
    pub async fn undo(&self) -> Result<Untidied, IpcError> {
        let log = Log::load(self.db).await?;
        let shared: HashSet<i64> = sqlx::query_scalar(
            "SELECT id FROM files WHERE torrent_file_id IS NOT NULL UNION SELECT file_id FROM shared_files",
        )
        .fetch_all(&self.db.reader)
        .await?
        .into_iter()
        .collect();
        let mut tasks = Vec::new();
        for (n, line) in log.lines.iter().enumerate() {
            for step in line {
                let place = key(&step.to);
                let Some(root) = self.roots.iter().find(|root| root.holds(&place)) else {
                    continue;
                };
                let beside = step.beside.iter().cloned().map(|(from, to)| (to, from));
                let back = Step {
                    id: step.id,
                    from: step.to.clone(),
                    to: step.from.clone(),
                    beside: beside.collect(),
                    folder: step.folder,
                };
                let shared = shared.contains(&step.id);
                tasks.push(Task::new(back, None, n, root.path.clone(), shared));
            }
        }
        let (_, gone, _) = self.run(tasks, true).await?;
        let back: HashSet<i64> = gone.iter().flatten().map(|step| step.id).collect();
        let mut rest = log.clone();
        for line in &mut rest.lines {
            line.retain(|step| !back.contains(&step.id));
        }
        rest.lines.retain(|line| !line.is_empty());
        rest.write(self.db).await?;
        Ok(Untidied {
            restored: log.files() - rest.files(),
            left: rest.files(),
        })
    }

    /// The steps that were done, by line, with the place each file really got. `exact`: a name that is taken by something
    /// else is no reason to take another one.
    async fn run(
        &self,
        tasks: Vec<Task>,
        exact: bool,
    ) -> Result<(JobState, Vec<Vec<Step>>, Vec<(PathBuf, String)>), IpcError> {
        let lines = tasks.iter().map(|task| task.line + 1).max().unwrap_or(0);
        let mut gone: Vec<Vec<Step>> = vec![Vec::new(); lines];
        let mut left: Vec<(PathBuf, String)> = Vec::new();
        let mut held: Vec<Task> = Vec::new();
        let mut queue: VecDeque<Task> = tasks.into();
        // Files in a row that waited for a name another one has.
        let mut waited = 0;
        let mut state = JobState::Done;
        let mut again = false;
        loop {
            let Some(mut task) = queue.pop_front() else {
                // What was open in a player gets one more chance.
                if again || held.is_empty() {
                    break;
                }
                again = true;
                queue = std::mem::take(&mut held).into();
                continue;
            };
            if self.meter.stopping() {
                state = JobState::Stopped;
                queue.push_front(task);
                break;
            }
            let wanted = task.step.to.clone();
            let place = key(&wanted);
            let mut others = queue.iter().chain(&held);
            let leaves = others.any(|other| key(&other.step.from) == place);
            // They all wait for each other: one of them steps aside, and has its turn again.
            let stuck = leaves && waited > queue.len();
            let aside = stuck && !task.aside;
            match self.carry(&mut task, aside || !leaves && !exact).await {
                Ok(Went::There) if aside => {
                    waited = 0;
                    task.turn(wanted);
                    queue.push_back(task);
                }
                Ok(Went::There) => {
                    waited = 0;
                    self.meter.count(|job| job.done += 1);
                    gone[task.line].extend(task.whole(true));
                }
                // It waits for one that is open in a player.
                Ok(Went::Taken) if stuck => held.push(task),
                Ok(Went::Taken) if leaves => {
                    waited += 1;
                    queue.push_back(task);
                }
                Err(Halt::Stays(reason)) if reason == "in_use" && !again => held.push(task),
                Ok(Went::Taken) => {
                    left.push((task.step.from.clone(), "taken".into()));
                    gone[task.line].extend(task.whole(false));
                }
                Err(Halt::Stays(reason)) => {
                    left.push((task.step.from.clone(), reason));
                    gone[task.line].extend(task.whole(false));
                }
                Err(Halt::Stopped) => {
                    state = JobState::Stopped;
                    queue.push_front(task);
                    break;
                }
                Err(Halt::Ends(reason)) => {
                    left.push((task.step.from.clone(), reason));
                    state = JobState::Failed;
                    queue.push_front(task);
                    break;
                }
            }
        }
        // One of these can be where it stepped aside to.
        for task in queue.into_iter().chain(held) {
            gone[task.line].extend(task.whole(false));
        }
        gone.retain(|line| !line.is_empty());
        Ok((state, gone, left))
    }

    /// Gives one file its name, with its row and its subtitles. `other`: when that name is taken, the next free one.
    async fn carry(&self, task: &mut Task, other: bool) -> Result<Went, Halt> {
        let _filing = self.filing.lock().await;
        let row: Option<String> = sqlx::query_scalar("SELECT path FROM files WHERE id = ?1")
            .bind(task.step.id)
            .fetch_optional(&self.db.reader)
            .await
            .map_err(IpcError::from)?;
        if !row.is_some_and(|path| is_at(&task.step, &path, &task.step.from)) {
            return Err(Halt::Stays("changed".into()));
        }
        let (step, want, root) = (task.step.clone(), task.want.clone(), task.root.clone());
        let looked = blocking(move || {
            if !is_there(&root, true) {
                return Ok(Err(Halt::Stays("folder_offline".into())));
            }
            let there = if step.folder {
                step.from.is_dir()
            } else {
                step.from.is_file()
            };
            if !there {
                return Ok(Err(Halt::Stays("changed".into())));
            }
            // It can have the name already that it would get.
            let free = |path: &PathBuf| !path.exists() || key(path) == key(&step.from);
            Ok(Ok(if free(&step.to) {
                Some(step.to)
            } else if other {
                (0u32..).map(|n| numbered(&want, n, step.folder)).find(free)
            } else {
                None
            }))
        })
        .await??;
        let Some(to) = looked else {
            return Ok(Went::Taken);
        };
        if to != task.step.to {
            task.aim(to);
        }
        if key(&task.step.to) == key(&task.step.from) {
            return Ok(Went::There);
        }
        let name = task.step.from.file_name();
        let name = name.map(|name| name.to_string_lossy().into_owned());
        self.meter.count(|job| job.name = name);
        keep(self.db, STEP, &task.step).await?;
        let done = self.rename(task).await;
        forget(self.db, STEP).await?;
        let (gone, root) = (
            if done.is_ok() {
                task.step.from.clone()
            } else {
                // Folders made for it.
                task.step.to.clone()
            },
            task.root.clone(),
        );
        blocking(move || {
            remove_empty_parents(&gone, &[root]);
            Ok(())
        })
        .await?;
        done?;
        if let (true, Some((app, engine))) = (task.shared, self.engine)
            && let Err(e) = engine.library_changed(Some(app), self.db, &[]).await
        {
            tracing::warn!(error = %e.message, "sharing did not hear of a new name");
        }
        Ok(Went::There)
    }

    async fn rename(&self, task: &Task) -> Result<(), Halt> {
        let step = &task.step;
        rename(&step.from, &step.to, step.folder).await?;
        let pointed = if step.folder {
            point_folder(self.db, &step.from, &step.to).await
        } else {
            point(self.db, step.id, &step.from, &step.to).await
        };
        match pointed {
            Ok(true) => {}
            other => {
                rename(&step.to, &step.from, step.folder).await?;
                other?;
                return Err(Halt::Stays("changed".into()));
            }
        }
        follow_beside(self.db, step).await;
        Ok(())
    }
}

/// `beside` starts with the name of `video`. The same, beside a video called `other`.
pub(super) fn with_stem_of(beside: &Path, video: &Path, other: &Path) -> PathBuf {
    let text = |part: Option<&std::ffi::OsStr>| {
        part.map(|part| part.to_string_lossy().into_owned())
            .unwrap_or_default()
    };
    let name = text(beside.file_name());
    let rest = name.strip_prefix(&text(video.file_stem())).unwrap_or(&name);
    other.with_file_name(format!("{}{rest}", text(other.file_stem())))
}

async fn rename(from: &Path, to: &Path, folder: bool) -> Result<(), Halt> {
    let (from, to) = (from.to_path_buf(), to.to_path_buf());
    let renamed = blocking(move || {
        if let Some(above) = to.parent() {
            std::fs::create_dir_all(above)?;
        }
        Ok(std::fs::rename(&from, &to).map_err(|e| match why(&e) {
            // What Windows says of a folder with an open file in it.
            why if folder && cfg!(windows) && why == "no_permission" => "in_use".into(),
            why => why,
        }))
    });
    renamed.await?.map_err(Halt::Stays)
}

#[cfg(test)]
mod tests;
