//! Reading a download while it arrives (F120, `docs/reference/reader.md` §9): what has to be there and checked before the first page, and how
//! what was read becomes the progress of a chapter once the download is filed.

use std::collections::BTreeMap;
use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tokio::sync::watch;

use super::book::{Book, folder_of, is_archive, natural};
use super::sitting::{keep_units, step};
use crate::db::{Db, Priority};
use crate::engine::MetaFile;
use crate::engine::arriving::{Arrival, Arrived, Cut, Found, Phase, filed_as as filed_file};
use crate::engine::early::{self, Waits, is_hidden, left, tell_while_waiting, unless_left};
use crate::engine::{Torrent, TorrentEngine, TorrentState};
use crate::error::IpcError;
use crate::library::{book_unit, emit_changed, is_page, units_in};
use crate::lock::library_events_allowed;
use crate::player;
use crate::settings::{Mode, Settings};

pub(super) const EVENT: &str = "enten:read";
/// What the check of the first bytes needs.
const START: usize = 16 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Stage {
    Arriving,
    /// The download is paused or waits in line, so nothing more comes.
    Paused,
    /// All of it is here, and the Safety Check looks at it.
    Checking,
}

/// `ReaderArriving` in `ipc.md`: what is read while it still arrives.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Coming {
    pub torrent_id: i64,
    pub index: u32,
    pub stage: Stage,
    #[serde(flatten)]
    pub arrived: Arrived,
}

impl Coming {
    pub(super) async fn of(db: &Db, arrival: &Arrival) -> Self {
        let whole = matches!(&*arrival.phase.borrow(), Phase::Checking | Phase::Filed);
        let stage = match arrival.state(db).await {
            _ if whole => Stage::Checking,
            Some(TorrentState::Paused | TorrentState::Queued) => Stage::Paused,
            _ => Stage::Arriving,
        };
        Self {
            torrent_id: arrival.torrent_id,
            index: arrival.index,
            stage,
            arrived: match pages_of(arrival) {
                Some(pages) if !whole => arrival.arrived_of(&pages.iter().collect::<Vec<_>>()),
                _ => arrival.arrived(),
            },
        }
    }
}

/// All of a book that is a folder. Its own file is only the first page.
fn pages_of(arrival: &Arrival) -> Option<Vec<Arrival>> {
    let own = arrival.own().filter(|own| is_page(&own.path))?;
    let folder = folder_of(&own.path);
    let mut pages: Vec<&MetaFile> = arrival
        .files
        .iter()
        .filter(|file| is_page(&file.path) && folder_of(&file.path) == folder)
        .collect();
    pages.sort_by(|a, b| natural(&a.path, &b.path));
    Some(
        pages
            .into_iter()
            .filter_map(|page| arrival.another(page.index))
            .collect(),
    )
}

pub(super) enum Ready {
    Arriving(Box<Arrival>, Box<Book>),
    /// The file of the Library that it is by now.
    Filed(i64),
}

/// Waits until a download can be read: the list of its pages and the first one are here, are what the name says, and are let through by the
/// scanner when the user wants that.
pub(super) async fn begin(
    app: &AppHandle,
    db: &Db,
    settings: &Settings,
    (torrent_id, index): (i64, Option<u32>),
    turn: &mut watch::Receiver<u64>,
) -> Result<Ready, IpcError> {
    let on = settings.reader.get("readWhileDownloading");
    if on.and_then(|on| on.as_bool()) == Some(false) {
        return Err(IpcError::new(
            "stream_off",
            "reading while it downloads is switched off",
        ));
    }
    let engine = app
        .try_state::<TorrentEngine>()
        .ok_or_else(|| IpcError::new("not_found", "no downloads"))?;
    let arrival = match engine.book_arrival(db, torrent_id, index).await? {
        Found::Arriving(arrival) => arrival,
        Found::Filed(id) => return Ok(Ready::Filed(id)),
    };
    if is_hidden(db, arrival.series_id, settings.hide18()).await? {
        return Err(IpcError::new("not_found", "that download is not here"));
    }
    engine.wake(app, db, torrent_id).await?;
    let told = tell_while_waiting(app.clone(), EVENT, (*arrival).clone());
    let ready = unless_left(turn, ready(&arrival, settings, &told.1)).await;
    told.0.abort();
    let book = ready?;
    if !library_events_allowed(app) {
        return Err(left());
    }
    // It can take a while, and be filed meanwhile.
    if *arrival.phase.borrow() == Phase::Filed
        && let Some(own) = arrival.own()
        && let Some(id) = filed_as(db, torrent_id, own).await?
    {
        return Ok(Ready::Filed(id));
    }
    Ok(Ready::Arriving(arrival, Box::new(book)))
}

/// Whoever leaves while it waits does not leave a thread behind that waits on.
struct Ends(Arc<Cut>);

impl Drop for Ends {
    fn drop(&mut self) {
        self.0.end();
    }
}

pub(super) async fn ready(
    arrival: &Arrival,
    settings: &Settings,
    stage: &watch::Sender<Waits>,
) -> Result<Book, IpcError> {
    let gone = |e: std::io::Error| early::gone(arrival, &e);
    let ends = Ends(Arc::default());
    let mut start = arrival.open(Arc::clone(&ends.0)).await.map_err(gone)?;
    start.begins(START).await.map_err(gone)?;
    player::check(&arrival.path).await?;
    let (own, cut) = (arrival.clone(), Arc::clone(&ends.0));
    let book = tokio::task::spawn_blocking(move || Book::coming(own, &cut)).await;
    let book = book.map_err(|e| IpcError::new("internal", e.to_string()))?;
    let book = book.map_err(|trouble| match trouble {
        super::book::Trouble::Gone => gone(std::io::ErrorKind::NotFound.into()),
        other => other.into(),
    })?;
    early::scanned(&arrival.path, settings, stage).await?;
    Ok(book)
}

/// The books of a download that Enten reads, by their first file, and what names them. A folder of pages is one.
pub(super) fn books<'a>(release: &'a str, files: &'a [MetaFile]) -> Vec<(u32, &'a str)> {
    let here = || files.iter().filter(|file| file.selected);
    let mut folders: BTreeMap<&str, &MetaFile> = BTreeMap::new();
    for page in here().filter(|file| is_page(&file.path)) {
        let first = folders.entry(folder_of(&page.path)).or_insert(page);
        if natural(&page.path, &first.path).is_lt() {
            *first = page;
        }
    }
    here()
        .filter(|file| is_archive(&file.path))
        .map(|file| (file.index, file.path.as_str()))
        .chain(
            folders
                .into_values()
                .map(|page| (page.index, named(release, page))),
        )
        .collect()
}

/// What names a book of a download: itself, or the folder of its pages. When they lie in no folder, that is the download.
pub(super) fn named<'a>(release: &'a str, file: &'a MetaFile) -> &'a str {
    if !is_page(&file.path) {
        return &file.path;
    }
    match folder_of(&file.path) {
        "" => release,
        folder => folder,
    }
}

/// The file of the Library that a book of a download became. A folder of pages can be one CBZ now, which is no file of the download.
pub(crate) async fn filed_as(
    db: &Db,
    torrent_id: i64,
    file: &MetaFile,
) -> Result<Option<i64>, IpcError> {
    let same = filed_file(db, torrent_id, file.index).await?;
    if same.is_some() || !is_page(&file.path) {
        return Ok(same);
    }
    let packed: Vec<(i64, String)> = sqlx::query_as(
        "SELECT id, path FROM files WHERE torrent_id = ?1 AND torrent_file_id IS NULL AND missing_at IS NULL ORDER BY id",
    )
    .bind(torrent_id)
    .fetch_all(&db.reader)
    .await?;
    if let [(only, _)] = packed[..] {
        return Ok(Some(only));
    }
    let unit = book_unit(folder_of(&file.path));
    let same = |(_, path): &&(i64, String)| unit.is_some() && book_unit(path) == unit;
    Ok(packed.iter().find(same).map(|(id, _)| *id))
}

/// Where it was left. One that was read to its end begins again.
pub(super) async fn left_at(db: &Db, torrent_id: i64, index: u32) -> Result<usize, IpcError> {
    let page: Option<i64> = sqlx::query_scalar(
        "SELECT page FROM arriving_pages WHERE torrent_id = ?1 AND file_index = ?2 AND completed = 0",
    )
    .bind(torrent_id)
    .bind(index)
    .fetch_optional(&db.reader)
    .await?;
    Ok(page
        .and_then(|page| usize::try_from(page).ok())
        .unwrap_or(0))
}

/// It is no chapter of the Library yet, so it is written down beside the download.
pub(super) async fn keep(
    db: &Db,
    arrival: &Arrival,
    page: usize,
    pages: usize,
    done: bool,
) -> Result<(), IpcError> {
    // The download can be removed at any moment.
    let query = sqlx::query(
        "INSERT INTO arriving_pages (torrent_id, file_index, page, pages, completed) SELECT id, ?2, ?3, ?4, ?5 FROM torrents WHERE id = ?1 \
         ON CONFLICT (torrent_id, file_index) DO UPDATE SET page = excluded.page, pages = excluded.pages, completed = excluded.completed",
    )
    .bind(arrival.torrent_id)
    .bind(arrival.index)
    .bind(page as i64)
    .bind(pages as i64)
    .bind(done);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// A download is in the Library. Where its books were left while it arrived becomes the progress of their chapters.
pub(crate) async fn filed(app: Option<&AppHandle>, db: &Db, torrent: &Torrent) {
    match settle(db, torrent.id, &torrent.files).await {
        Ok(true) => {
            if let Some(app) = app {
                emit_changed(app, Mode::Manga, &[]);
            }
        }
        Ok(false) => {}
        Err(e) => {
            tracing::warn!(id = torrent.id, error = %e.message, "how far a download was read got lost");
        }
    }
}

/// Answers with whether anything was written.
pub(super) async fn settle(db: &Db, torrent_id: i64, files: &[MetaFile]) -> Result<bool, IpcError> {
    let rows: Vec<(u32, i64, i64, bool)> = sqlx::query_as(
        "SELECT file_index, page, pages, completed FROM arriving_pages WHERE torrent_id = ?1",
    )
    .bind(torrent_id)
    .fetch_all(&db.reader)
    .await?;
    let mut touched = false;
    for (index, page, pages, done) in rows {
        let Some(file) = files.iter().find(|file| file.index == index) else {
            continue;
        };
        let Some(id) = filed_as(db, torrent_id, file).await? else {
            continue;
        };
        let units = units_in(db, id).await?;
        let step = step((page, pages), done, done, true);
        touched |= keep_units(db, &units, step).await?.is_some();
        let over =
            sqlx::query("DELETE FROM arriving_pages WHERE torrent_id = ?1 AND file_index = ?2")
                .bind(torrent_id)
                .bind(index);
        db.execute(Priority::User, over).await?;
    }
    Ok(touched)
}
