//! *Covers that work offline* (`docs/reference/library.md` §6.13-13): the covers and wide pictures of the library, kept in
//! `<app data>/images/series`.
//!
//! The page asks for them under the address of [`covers`](super::covers). One that is not here yet is fetched then, and
//! the rest come in the background. A file is called after the address its tracker has the picture under, which is another
//! one when the picture changes, so a file is never out of date. Its date says when a series last needed it.

use std::collections::{HashMap, HashSet, VecDeque};
use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime};

use reqwest::Client;
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};
use tokio::sync::{Mutex, Notify, Semaphore};
use tokio::task::JoinSet;

use super::covers::cover_base;
use crate::db::Db;
use crate::error::IpcError;
use crate::quiet;
use crate::sources::SourceEngine;
use crate::trackers::is_picture;

pub(super) mod beside;

/// The address of a picture of `series s`: the app's own for a series of the library, else the tracker's. What comes after
/// `v` only makes it another address when the picture is another one.
macro_rules! kept_sql {
    ($column:literal, $name:literal) => {
        concat!(
            "CASE WHEN ",
            $crate::trackers::picture_sql!($column),
            " AND EXISTS (SELECT 1 FROM library_items kept WHERE kept.series_id = s.id AND kept.deleted_at IS NULL) THEN '",
            $crate::series::covers::cover_base!(),
            "' || s.id || '/",
            $name,
            "?v=' || substr(s.",
            $column,
            ", 1 + length('https://')) ELSE s.",
            $column,
            " END"
        )
    };
}
pub(crate) use kept_sql;

/// The cover a tracker has for `series s`.
macro_rules! tracker_cover_sql {
    () => {
        $crate::series::pictures::kept_sql!("cover_url", "cover")
    };
}
pub(crate) use tracker_cover_sql;

/// The wide picture of `series s`.
macro_rules! banner_sql {
    () => {
        $crate::series::pictures::kept_sql!("banner_url", "banner")
    };
}
pub(crate) use banner_sql;

/// What starting Enten needs comes first.
const START_AFTER: Duration = Duration::from_secs(15);
/// Changes of the library come in groups.
const SETTLE_AFTER: Duration = Duration::from_secs(5);
const LOOK_EVERY: Duration = Duration::from_secs(6 * 60 * 60);
const TRY_AGAIN: Duration = Duration::from_secs(10 * 60);
/// In the background.
const AT_ONCE: usize = 2;
/// For pictures the page waits for.
const ASKED_AT_ONCE: usize = 6;
const FETCH_TIMEOUT: Duration = Duration::from_secs(30);
/// Without a connection, a page full of covers does not wait for each of them.
const AWAY_FOR: Duration = Duration::from_secs(30);
/// One the tracker does not have is not asked for again until then.
const WRONG_FOR: Duration = LOOK_EVERY;
const MOST_BYTES: usize = 10 * 1024 * 1024;
const DAY: Duration = Duration::from_secs(24 * 60 * 60);
/// A picture no series of the library needs stays this long: the series can come back.
const KEPT_FOR: Duration = Duration::from_secs(30 * 24 * 60 * 60);
const PART: &str = "part";

/// How much is kept, in `DiskStatus`.
#[derive(Debug, Default, Clone, Copy, PartialEq, Serialize)]
pub struct Room {
    pub files: u64,
    pub bytes: u64,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Kind {
    Cover,
    Banner,
}

/// Why a picture did not come.
#[derive(Debug, Clone, PartialEq)]
pub(super) enum Miss {
    /// The tracker cannot be reached now.
    Away(String),
    /// The tracker does not have it, or it is no picture.
    Wrong(String),
}

#[derive(Clone)]
pub struct Pictures(Arc<Inner>);

struct Inner {
    folder: PathBuf,
    asked: Semaphore,
    /// By file name: a picture that is on its way is waited for.
    coming: parking_lot::Mutex<HashMap<String, Arc<Mutex<()>>>>,
    wrong: parking_lot::Mutex<HashMap<String, Instant>>,
    away: parking_lot::Mutex<Option<Instant>>,
    due: Notify,
}

/// What a picture is, by how it starts.
pub(crate) fn kind_of(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0xff, 0xd8, 0xff, ..] => Some("image/jpeg"),
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => Some("image/webp"),
        _ => None,
    }
}

fn name_of(url: &str) -> String {
    let hash = hex::encode(Sha256::digest(url.as_bytes()));
    let ending = Path::new(url.split(['?', '#']).next().unwrap_or(url))
        .extension()
        .map(|ending| ending.to_string_lossy().to_ascii_lowercase())
        .filter(|ending| matches!(ending.as_str(), "jpg" | "jpeg" | "png" | "webp" | "gif"));
    format!("{}.{}", &hash[..32], ending.as_deref().unwrap_or("img"))
}

/// Only what [`name_of`] makes, whole or on its way.
fn is_own(name: &str) -> bool {
    name.len() > 32
        && name.as_bytes()[..32].iter().all(u8::is_ascii_hexdigit)
        && name.as_bytes()[32] == b'.'
}

/// `/12/cover` or `/12/banner`. `/12/file` is the one [`beside`] finds.
pub(super) fn asked_for(path: &str) -> Option<(i64, Kind)> {
    let (series, kind) = path.trim_matches('/').split_once('/')?;
    let kind = match kind {
        "cover" => Kind::Cover,
        "banner" => Kind::Banner,
        _ => return None,
    };
    Some((series.parse().ok()?, kind))
}

/// The address a tracker has a picture of a series under.
pub(super) async fn url_of(db: &Db, series: i64, kind: Kind) -> Result<Option<String>, IpcError> {
    let url: Option<Option<String>> = sqlx::query_scalar(match kind {
        Kind::Cover => "SELECT cover_url FROM series WHERE id = ?1",
        Kind::Banner => "SELECT banner_url FROM series WHERE id = ?1",
    })
    .bind(series)
    .fetch_optional(&db.reader)
    .await?;
    Ok(url.flatten().filter(|url| is_picture(url)))
}

/// Every picture the library needs, those of what was used last first.
async fn needed(db: &Db) -> Result<Vec<String>, IpcError> {
    let rows: Vec<(Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT s.cover_url, s.banner_url FROM library_items li JOIN series s ON s.id = li.series_id \
         WHERE li.deleted_at IS NULL ORDER BY li.updated_at DESC, s.id",
    )
    .fetch_all(&db.reader)
    .await?;
    // The shelf shows the covers. The wide ones can wait.
    let (covers, banners): (Vec<_>, Vec<_>) = rows.into_iter().unzip();
    let mut seen = HashSet::new();
    Ok(covers
        .into_iter()
        .chain(banners)
        .flatten()
        .filter(|url| is_picture(url) && seen.insert(url.clone()))
        .collect())
}

/// The pictures that are in the folder, from one listing of it. No file is asked about by itself.
fn kept_names(folder: &Path) -> std::io::Result<HashSet<String>> {
    let entries = match std::fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(HashSet::new()),
        Err(e) => return Err(e),
    };
    Ok(entries
        .flatten()
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .filter(|name| is_own(name) && !name.ends_with(PART))
        .collect())
}

/// Puts today's date on the files that are needed, and deletes the others once nothing needed them for 30 days.
fn sweep(folder: &Path, needed: &HashSet<String>, now: SystemTime) -> std::io::Result<usize> {
    let entries = match std::fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(0),
        Err(e) => return Err(e),
    };
    let mut gone = 0;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !is_own(&name) {
            continue;
        }
        let Ok(used) = entry.metadata().and_then(|meta| meta.modified()) else {
            continue;
        };
        // A clock that was wrong gives a date that is still to come: as good as new.
        let age = now.duration_since(used).unwrap_or_default();
        let half = name.ends_with(PART);
        // One that is in use now has its turn the next time.
        if needed.contains(&name) {
            if age > DAY {
                let file = File::options().write(true).open(entry.path());
                let _ = file.and_then(|file| file.set_modified(now));
            }
        } else if age > if half { DAY } else { KEPT_FOR } {
            gone += usize::from(std::fs::remove_file(entry.path()).is_ok());
        }
    }
    Ok(gone)
}

fn room(folder: &Path) -> Room {
    let mut room = Room::default();
    for entry in std::fs::read_dir(folder).into_iter().flatten().flatten() {
        let own = is_own(&entry.file_name().to_string_lossy());
        if let Some(meta) = own.then(|| entry.metadata().ok()).flatten() {
            room.files += 1;
            room.bytes += meta.len();
        }
    }
    room
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> T + Send + 'static,
) -> Result<T, IpcError> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|e| IpcError::new("internal", e.to_string()))
}

async fn download(client: &Client, url: &str) -> Result<Vec<u8>, Miss> {
    let away = |e: reqwest::Error| Miss::Away(e.without_url().to_string());
    let mut answer = client
        .get(url)
        .timeout(FETCH_TIMEOUT)
        .send()
        .await
        .map_err(away)?;
    let status = answer.status();
    if status.is_server_error() || status.as_u16() == 429 {
        return Err(Miss::Away(status.to_string()));
    }
    if !status.is_success() {
        return Err(Miss::Wrong(status.to_string()));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = answer.chunk().await.map_err(away)? {
        if bytes.len() + chunk.len() > MOST_BYTES {
            return Err(Miss::Wrong("it is too large".into()));
        }
        bytes.extend_from_slice(&chunk);
    }
    match kind_of(&bytes) {
        Some(_) => Ok(bytes),
        None => Err(Miss::Wrong("it is no picture".into())),
    }
}

impl Pictures {
    pub fn new(app_data: &Path) -> Self {
        Self(Arc::new(Inner {
            folder: app_data.join("images").join("series"),
            asked: Semaphore::new(ASKED_AT_ONCE),
            coming: parking_lot::Mutex::default(),
            wrong: parking_lot::Mutex::default(),
            away: parking_lot::Mutex::default(),
            due: Notify::new(),
        }))
    }

    /// Fetches what is missing, now and whenever the library changes.
    pub fn start(&self, app: AppHandle, db: Db) {
        let pictures = self.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(START_AFTER).await;
            // The dates of the files are for the start and for every few hours. A change of the library only asks
            // which pictures are missing.
            let mut tidy = true;
            loop {
                quiet::over().await;
                // Asked for each time: the proxy can change.
                let client = app.state::<SourceEngine>().http().client();
                let wait = match pictures.settle(&db, &client, tidy).await {
                    Ok(true) => LOOK_EVERY,
                    Ok(false) => TRY_AGAIN,
                    Err(e) => {
                        tracing::warn!(error = %e.message, "the pictures of the library were not kept");
                        TRY_AGAIN
                    }
                };
                tidy = tokio::select! {
                    () = tokio::time::sleep(wait) => true,
                    () = pictures.0.due.notified() => {
                        tokio::time::sleep(SETTLE_AFTER).await;
                        false
                    }
                };
            }
        });
    }

    /// Something in the library changed: a picture may be missing.
    pub fn due(&self) {
        self.0.due.notify_one();
    }

    /// Fetches the pictures that are missing. With `tidy`, the files also get their dates, and the old ones go.
    ///
    /// This runs after every change of the library, and a season that is filed is 24 changes. So it asks the disk once,
    /// for the list of the folder, however large the library is.
    ///
    /// False when the tracker could not be reached, and some are still missing.
    async fn settle(&self, db: &Db, client: &Client, tidy: bool) -> Result<bool, IpcError> {
        let needed = needed(db).await?;
        let main = db.main();
        let folder = self.0.folder.clone();
        let names: HashSet<String> = if tidy {
            needed.iter().map(|url| name_of(url)).collect()
        } else {
            HashSet::new()
        };
        let (gone, there) = blocking(move || -> std::io::Result<_> {
            let gone = if tidy {
                sweep(&folder, &names, SystemTime::now())?
            } else {
                0
            };
            Ok((gone, kept_names(&folder)?))
        })
        .await?
        .map_err(|e| IpcError::new("disk_io", e.to_string()))?;
        let mut missing: VecDeque<String> = needed
            .into_iter()
            .filter(|url| main.may_fetch(url) && !there.contains(&name_of(url)))
            .collect();
        let mut coming = JoinSet::new();
        let (mut came, mut reached) = (0, true);
        loop {
            while reached && coming.len() < AT_ONCE {
                let Some(url) = missing.pop_front() else {
                    break;
                };
                let (pictures, client) = (self.clone(), client.clone());
                coming.spawn(async move { pictures.bring(&client, &url).await.map(drop) });
            }
            match coming.join_next().await {
                None => break,
                Some(Ok(Ok(()))) => came += 1,
                Some(Ok(Err(Miss::Wrong(_)))) => {}
                Some(Ok(Err(Miss::Away(_))) | Err(_)) => reached = false,
            }
        }
        if came + gone > 0 {
            tracing::debug!(came, gone, "pictures of the library");
        }
        Ok(reached)
    }

    /// A picture the page asks for: from the disk, or from the tracker and kept. Without a `client` only from the disk.
    pub(super) async fn give(&self, client: Option<&Client>, url: &str) -> Result<Vec<u8>, Miss> {
        if let Some(bytes) = self.kept(&name_of(url)).await {
            return Ok(bytes);
        }
        let Some(client) = client else {
            return Err(Miss::Wrong("its tracker is not asked".into()));
        };
        let _turn = self
            .0
            .asked
            .acquire()
            .await
            .map_err(|e| Miss::Away(e.to_string()))?;
        self.bring(client, url).await
    }

    async fn kept(&self, name: &str) -> Option<Vec<u8>> {
        let bytes = tokio::fs::read(self.0.folder.join(name)).await.ok()?;
        // One that the power went off on can be empty.
        kind_of(&bytes).is_some().then_some(bytes)
    }

    async fn bring(&self, client: &Client, url: &str) -> Result<Vec<u8>, Miss> {
        let name = name_of(url);
        let turn = self
            .0
            .coming
            .lock()
            .entry(name.clone())
            .or_default()
            .clone();
        let brought = {
            let _turn = turn.lock().await;
            match self.kept(&name).await {
                Some(bytes) => Ok(bytes),
                None => self.fetch(client, url, &name).await,
            }
        };
        drop(turn);
        let mut coming = self.0.coming.lock();
        if coming
            .get(&name)
            .is_some_and(|turn| Arc::strong_count(turn) == 1)
        {
            coming.remove(&name);
        }
        brought
    }

    async fn fetch(&self, client: &Client, url: &str, name: &str) -> Result<Vec<u8>, Miss> {
        if self.0.away.lock().is_some_and(|at| at.elapsed() < AWAY_FOR) {
            return Err(Miss::Away("the tracker did not answer just now".into()));
        }
        let known = self.0.wrong.lock().get(name).copied();
        if known.is_some_and(|at| at.elapsed() < WRONG_FOR) {
            return Err(Miss::Wrong("the tracker did not have it".into()));
        }
        let bytes = match download(client, url).await {
            Ok(bytes) => bytes,
            Err(miss) => {
                tracing::debug!(url, ?miss, "a picture did not come");
                match miss {
                    Miss::Away(_) => *self.0.away.lock() = Some(Instant::now()),
                    Miss::Wrong(_) => {
                        self.0.wrong.lock().insert(name.into(), Instant::now());
                    }
                }
                return Err(miss);
            }
        };
        *self.0.away.lock() = None;
        if let Err(e) = self.keep(name, &bytes).await {
            tracing::warn!(error = %e, "a picture could not be kept");
        }
        Ok(bytes)
    }

    /// Under another name until it is whole.
    async fn keep(&self, name: &str, bytes: &[u8]) -> std::io::Result<()> {
        tokio::fs::create_dir_all(&self.0.folder).await?;
        let part = self.0.folder.join(format!("{name}.{PART}"));
        tokio::fs::write(&part, bytes).await?;
        tokio::fs::rename(&part, self.0.folder.join(name)).await
    }

    pub async fn room(&self) -> Result<Room, IpcError> {
        let folder = self.0.folder.clone();
        blocking(move || room(&folder)).await
    }

    /// The media panel of the system cannot open the app's own addresses. It gets the file, when there is one.
    pub async fn for_system(&self, db: &Db, address: &str) -> Option<String> {
        let path = address.strip_prefix(cover_base!())?;
        let (series, kind) = asked_for(path.split('?').next()?)?;
        let url = url_of(db, series, kind).await.ok().flatten()?;
        let file = self.0.folder.join(name_of(&url));
        file.is_file().then(|| format!("file://{}", file.display()))
    }
}

#[cfg(test)]
mod tests;
