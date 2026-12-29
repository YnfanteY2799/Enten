//! The one long job of the library (`docs/reference/library.md` §6.13): how far it is, stopping it, and what is kept of it
//! in `app_state` so a crash is not the end of it.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

/// `enten:library-job` comes at most this often while it runs.
const EVENT_EVERY: Duration = Duration::from_millis(500);
/// How soon *Stop* is noticed.
const STOP_CHECK: Duration = Duration::from_millis(150);
/// Of what could not go, this many are named.
const MOST_NAMED: usize = 200;

/// `app_state`: the job that is running, or was when Enten ended.
pub(super) const JOB: &str = "library:job";
/// `app_state`: the names the last *Tidy names* changed.
pub(super) const TIDIED: &str = "library:tidied";
/// `app_state`: the copy *Drop to add* is making, which has no name yet.
pub(super) const PART: &str = "library:part";
/// `app_state`: the one file that is on its way.
pub(super) const STEP: &str = "library:step";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum JobKind {
    Move,
    Rebuild,
    Tidy,
    Add,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum JobState {
    Running,
    Done,
    /// By the user.
    Stopped,
    /// It could not go on: the last of `left` says why.
    Failed,
    /// Enten ended before it did.
    Waiting,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Left {
    pub path: String,
    pub reason: String,
    /// What a rebuild changed, before and after.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub was: Option<Spot>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub now: Option<Spot>,
}

/// What a file is: of which series, and which episode, chapter or volume.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Spot {
    pub series: String,
    pub kind: Option<String>,
    pub number: Option<f64>,
    /// The last one, when it holds several.
    pub to: Option<f64>,
}

/// What a rebuild ended with.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    /// With a series. A chapter made of images counts as one.
    pub files: usize,
    pub series: usize,
    /// Of another series or another episode now.
    pub moved: usize,
    pub unsorted: usize,
    /// Nothing said their series again, so they have the one they had.
    pub kept: usize,
}

/// `library_job` and `enten:library-job`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryJob {
    pub kind: JobKind,
    pub mode: Mode,
    pub state: JobState,
    /// A chapter made of images counts as one.
    pub done: usize,
    pub total: usize,
    pub bytes: u64,
    pub total_bytes: u64,
    /// The file it is at.
    pub name: Option<String>,
    /// What could not go. The first ones.
    pub left: Vec<Left>,
    pub left_count: usize,
    /// Only of a rebuild that is done.
    #[serde(default)]
    pub found: Option<Found>,
}

impl LibraryJob {
    pub(super) fn new(kind: JobKind, mode: Mode) -> Self {
        Self {
            kind,
            mode,
            state: JobState::Running,
            done: 0,
            total: 0,
            bytes: 0,
            total_bytes: 0,
            name: None,
            left: Vec::new(),
            left_count: 0,
            found: None,
        }
    }

    pub(super) fn leave(&mut self, path: &str, reason: &str) {
        self.name(Left {
            path: path.to_string(),
            reason: reason.to_string(),
            was: None,
            now: None,
        });
    }

    pub(super) fn name(&mut self, left: Left) {
        self.left_count += 1;
        if self.left.len() < MOST_NAMED {
            self.left.push(left);
        }
    }
}

type Tell = Box<dyn Fn(&LibraryJob) + Send + Sync>;

/// Counts for a job while it runs, also from the thread that copies.
pub(super) struct Meter {
    job: Mutex<LibraryJob>,
    told: Mutex<Option<Instant>>,
    stop: AtomicBool,
    tell: Tell,
}

impl Meter {
    pub fn new(job: LibraryJob, tell: impl Fn(&LibraryJob) + Send + Sync + 'static) -> Self {
        Self {
            job: Mutex::new(job),
            told: Mutex::new(None),
            stop: AtomicBool::new(false),
            tell: Box::new(tell),
        }
    }

    pub fn job(&self) -> LibraryJob {
        self.job.lock().clone()
    }

    /// Tells the page when the last time is long enough ago.
    pub fn count(&self, change: impl FnOnce(&mut LibraryJob)) {
        change(&mut self.job.lock());
        let mut told = self.told.lock();
        if told.is_none_or(|at| at.elapsed() >= EVENT_EVERY) {
            *told = Some(Instant::now());
            (self.tell)(&self.job());
        }
    }

    /// Tells the page now.
    pub fn say(&self, change: impl FnOnce(&mut LibraryJob)) {
        change(&mut self.job.lock());
        *self.told.lock() = Some(Instant::now());
        (self.tell)(&self.job());
    }

    pub fn stop(&self) {
        self.stop.store(true, Ordering::Relaxed);
    }

    pub fn stopping(&self) -> bool {
        self.stop.load(Ordering::Relaxed)
    }

    /// Ends when the user stops it.
    pub async fn stopped(&self) {
        while !self.stopping() {
            tokio::time::sleep(STOP_CHECK).await;
        }
    }
}

pub(super) async fn keep(
    db: &Db,
    key: &'static str,
    what: &impl Serialize,
) -> Result<(), IpcError> {
    let value =
        serde_json::to_string(what).map_err(|e| IpcError::new("internal", e.to_string()))?;
    let query = sqlx::query(
        "INSERT INTO app_state (key, value, updated_at) VALUES (?1, ?2, ?3) \
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .bind(key)
    .bind(value)
    .bind(now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// `None` also for one that an older version wrote and this one cannot read.
pub(super) async fn kept<T: DeserializeOwned>(
    db: &Db,
    key: &'static str,
) -> Result<Option<T>, IpcError> {
    let value: Option<String> = sqlx::query_scalar("SELECT value FROM app_state WHERE key = ?1")
        .bind(key)
        .fetch_optional(&db.reader)
        .await?;
    Ok(value.and_then(|value| serde_json::from_str(&value).ok()))
}

pub(super) async fn forget(db: &Db, key: &'static str) -> Result<(), IpcError> {
    let query = sqlx::query("DELETE FROM app_state WHERE key = ?1").bind(key);
    db.execute(Priority::User, query).await?;
    Ok(())
}
