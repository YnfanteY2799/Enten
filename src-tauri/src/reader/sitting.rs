//! A chapter or a volume that is open in Enten's reader (`docs/reference/reader.md`): where it begins, how it is shown, how far it got, and what
//! comes after it.

use std::collections::VecDeque;
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use sqlx::Row;
use tauri::http::{Response, StatusCode, header};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::watch;

use super::arriving::{self, Coming, EVENT, Ready};
use super::book::{Book, Page, Trouble};
use super::novel::Chapter;
use super::novel::text::{Block, Spot};
use super::places::{self, Mark};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::engine::arriving::{Arrival, Cut, Phase};
use crate::error::IpcError;
use crate::library::{self, Progress, Step, book_unit, is_page, keep_progress, units_in};
use crate::lock::{LockService, library_events_allowed};
use crate::player;
use crate::settings::{Mode, Settings, SettingsStore};

/// The scheme of the pages. `tauri.conf.json` allows it under `img-src`.
pub const SCHEME: &str = "enten-page";

/// The webviews of Windows and Android only know `http` addresses.
#[cfg(any(windows, target_os = "android"))]
const BASE: &str = "http://enten-page.localhost/";
#[cfg(not(any(windows, target_os = "android")))]
const BASE: &str = "enten-page://localhost/";

/// A drive that is asleep takes a while; one that hangs is let go.
const PATIENCE: Duration = Duration::from_secs(30);
/// What the history says it was read with.
const NAME: &str = "reader";
/// How often the page hears how far a download is.
const TELLS: Duration = Duration::from_secs(1);
/// So many pages of a download are waited for at once. One more, and the first of them is let go.
const MOST_WAITING: usize = 12;
/// Percent of the height of the window, in a second.
const SPEEDS: std::ops::RangeInclusive<i64> = 1..=40;
/// Seconds until the page turns.
const TURNS: std::ops::RangeInclusive<i64> = 3..=120;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Layout {
    Paged,
    Webtoon,
}

impl Layout {
    fn as_str(self) -> &'static str {
        match self {
            Layout::Paged => "paged",
            Layout::Webtoon => "webtoon",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Rtl,
    Ltr,
}

impl Direction {
    fn as_str(self) -> &'static str {
        match self {
            Direction::Rtl => "rtl",
            Direction::Ltr => "ltr",
        }
    }
}

/// `ReaderLook` in `ipc.md`: what the user picked for a series.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Look {
    pub mode: Option<Layout>,
    pub direction: Option<Direction>,
    pub first_alone: Option<bool>,
    /// Whose copy is read when a chapter is here more than once (F126).
    pub group: Option<String>,
    /// How fast a webtoon moves by itself (F125).
    pub scroll_speed: Option<i64>,
    /// How long a page stands when they turn by themselves (F125).
    pub turn_seconds: Option<i64>,
}

/// What `reader_set` changes. The inner `None` gives a field back to Enten.
#[derive(Debug, Clone, Default)]
pub struct LookChange {
    pub mode: Option<Option<Layout>>,
    pub direction: Option<Option<Direction>>,
    pub first_alone: Option<Option<bool>>,
    pub group: Option<Option<String>>,
    pub scroll_speed: Option<Option<i64>>,
    pub turn_seconds: Option<Option<i64>>,
}

/// What said how a book is read.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Said {
    /// The book itself, an EPUB of pictures.
    Book,
    ComicInfo,
    Country,
    Pages,
    Setting,
}

/// How a book is read when the user did not say.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Found {
    pub mode: Layout,
    pub direction: Direction,
    pub from: Said,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PageSize {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub broken: bool,
}

impl From<&Page> for PageSize {
    fn from(page: &Page) -> Self {
        Self {
            width: page.size.map(|(width, _)| width),
            height: page.size.map(|(_, height)| height),
            broken: page.broken,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SittingFile {
    /// `None` while it still arrives.
    pub id: Option<i64>,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SittingSeries {
    pub id: i64,
    pub title: String,
    pub favorite: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SittingUnit {
    /// `None`: it arrives, and nobody knew of it before.
    pub id: Option<i64>,
    pub kind: String,
    pub number: f64,
    pub to: Option<f64>,
    pub title: Option<String>,
}

/// `ReaderNext` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Beside {
    /// `None`: it is in the same download, and not filed yet.
    pub file_id: Option<i64>,
    /// Its place in the download.
    pub index: Option<u32>,
    pub kind: String,
    pub number: f64,
    pub to: Option<f64>,
    pub title: Option<String>,
    /// The ones between that are neither here nor read.
    pub missing: Vec<i64>,
}

/// `ReaderCopy` in `ipc.md`: the same chapter from someone (F126).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Copy {
    pub file_id: i64,
    pub group: Option<String>,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Letters {
    pub letters: usize,
}

/// `NovelBook` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct NovelBook {
    /// In the order of the book.
    pub parts: Vec<Letters>,
    pub contents: Vec<Chapter>,
    /// The end of the last chapter.
    pub end: Spot,
    /// How many letters there are up to there.
    pub letters: usize,
    /// Where to begin.
    pub at: Spot,
}

/// What `reader_start` opens.
#[derive(Debug, Clone, Copy)]
pub enum Target {
    /// `exact`: this copy, whoever else's is usually read.
    File {
        id: i64,
        exact: bool,
    },
    Download {
        id: i64,
        index: Option<u32>,
    },
}

/// `ReaderSession` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
pub struct ReaderSession {
    pub session: String,
    /// The number of a page after this is where its picture is.
    pub address: String,
    pub file: SittingFile,
    pub series: Option<SittingSeries>,
    pub unit: Option<SittingUnit>,
    pub pages: Vec<PageSize>,
    pub at: usize,
    /// A novel. It has no pages then.
    pub text: Option<NovelBook>,
    pub look: Look,
    pub found: Found,
    pub previous: Option<Beside>,
    pub next: Option<Beside>,
    /// The copies of this chapter, when there is more than one.
    pub copies: Vec<Copy>,
    /// It is still being downloaded (F120).
    pub arriving: Option<Coming>,
}

/// What is read. It changes once at most: when a download is filed.
#[derive(Clone)]
struct Shown {
    book: Arc<Book>,
    /// Of the Library.
    file_id: Option<i64>,
    series_id: Option<i64>,
    units: Vec<i64>,
}

struct Sitting {
    id: String,
    shown: Mutex<Shown>,
    /// The download that is read.
    arrival: Option<Arrival>,
    /// It is in the Library.
    filed: watch::Sender<bool>,
    /// It was closed.
    over: watch::Sender<bool>,
    /// The pages that are waited for, the oldest first.
    waiting: Mutex<VecDeque<Arc<Cut>>>,
    /// The part of the pages from which on it is read.
    read_at: f64,
    /// Something was written in this sitting.
    begun: AtomicBool,
    done: AtomicBool,
    /// The writes take turns, so that an older page never comes last.
    turn: tokio::sync::Mutex<()>,
}

impl Sitting {
    fn new(settings: &Settings, id: String, shown: Shown, arrival: Option<Arrival>) -> Arc<Self> {
        let read_at = settings
            .reader
            .get("readAt")
            .and_then(|value| value.as_f64())
            .map_or(0.95, |percent| percent.clamp(50.0, 100.0) / 100.0);
        Arc::new(Self {
            id,
            shown: Mutex::new(shown),
            filed: watch::Sender::new(arrival.is_none()),
            arrival,
            over: watch::Sender::new(false),
            waiting: Mutex::default(),
            read_at,
            begun: AtomicBool::new(false),
            done: AtomicBool::new(false),
            turn: tokio::sync::Mutex::default(),
        })
    }

    /// The download, as long as it is one.
    fn arriving(&self) -> Option<&Arrival> {
        self.arrival.as_ref().filter(|_| !*self.filed.borrow())
    }

    /// Nothing is waited for any longer.
    fn finish(&self) {
        self.over.send_replace(true);
        for cut in self.waiting.lock().drain(..) {
            cut.end();
        }
    }

    /// For one more page to wait with.
    fn cut(&self) -> Arc<Cut> {
        let cut = Arc::<Cut>::default();
        if self.arriving().is_some() {
            let mut waiting = self.waiting.lock();
            // Nobody else has it: that page came.
            waiting.retain(|cut| Arc::strong_count(cut) > 1);
            waiting.push_back(Arc::clone(&cut));
            if waiting.len() > MOST_WAITING
                && let Some(oldest) = waiting.pop_front()
            {
                oldest.end();
            }
        }
        if *self.over.borrow() {
            cut.end();
        }
        cut
    }

    async fn read(&self, page: usize) -> Result<(Vec<u8>, &'static str), StatusCode> {
        let mut filed = self.filed.subscribe();
        let mut over = self.over.subscribe();
        loop {
            let settled = *filed.borrow_and_update();
            let book = Arc::clone(&self.shown.lock().book);
            let cut = self.cut();
            let own = Arc::clone(&cut);
            let read = tokio::task::spawn_blocking(move || book.read(page, &own)).await;
            match read.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)? {
                Ok(read) => return Ok(read),
                // Others were asked for since. The page can ask again.
                Err(_) if cut.has_ended() => return Err(StatusCode::SERVICE_UNAVAILABLE),
                // It is on its way into the Library.
                Err(Trouble::Gone) if !settled => {
                    if *over.borrow_and_update() {
                        return Err(StatusCode::GONE);
                    }
                    tokio::select! {
                        _ = filed.changed() => {}
                        _ = over.changed() => return Err(StatusCode::GONE),
                    }
                }
                Err(Trouble::Gone) => return Err(StatusCode::GONE),
                Err(_) => return Err(StatusCode::UNPROCESSABLE_ENTITY),
            }
        }
    }
}

/// What is open now. Managed by Tauri.
#[derive(Clone, Default)]
pub struct Reading {
    now: Arc<Mutex<Option<Arc<Sitting>>>>,
    /// Changes with every start and stop. Who waits for a download sees that nobody wants it any more.
    turns: Arc<watch::Sender<u64>>,
}

impl Reading {
    fn open_now(&self, session: &str) -> Option<Arc<Sitting>> {
        let now = self.now.lock();
        now.as_ref()
            .filter(|sitting| sitting.id == session)
            .cloned()
    }

    /// Whether something is open in the reader.
    pub fn is_open(&self) -> bool {
        self.now.lock().is_some()
    }

    fn put(&self, sitting: Arc<Sitting>) {
        let before = self.now.lock().replace(sitting);
        if let Some(before) = before {
            before.finish();
        }
    }

    /// `reader_start`.
    pub async fn start(
        &self,
        app: &AppHandle,
        db: &Db,
        target: Target,
    ) -> Result<ReaderSession, IpcError> {
        self.turns.send_modify(|turn| *turn += 1);
        let mut turn = self.turns.subscribe();
        let settings = app.state::<SettingsStore>().get().await?;
        let ready = match target {
            Target::File { id, exact } => (id, exact),
            Target::Download { id, index } => {
                match arriving::begin(app, db, &settings, (id, index), &mut turn).await? {
                    Ready::Filed(id) => (id, true),
                    Ready::Arriving(arrival, book) => {
                        let before = self.now.lock().clone();
                        let sitting = self
                            .begin_arriving(db, &settings, *arrival, Arc::new(*book))
                            .await?;
                        tell_begun(app, before);
                        let (own, app, db) = (self.clone(), app.clone(), db.clone());
                        tauri::async_runtime::spawn(async move {
                            own.accompany(&app, &db, &sitting.1).await;
                        });
                        return Ok(sitting.0);
                    }
                }
            }
        };
        let before = self.now.lock().clone();
        // One that does not open leaves the other as it was.
        let session = self.begin(db, &settings, ready).await?;
        tell_begun(app, before);
        Ok(session)
    }

    async fn begin(
        &self,
        db: &Db,
        settings: &Settings,
        (file_id, exact): (i64, bool),
    ) -> Result<ReaderSession, IpcError> {
        let file_id = match exact {
            true => file_id,
            false => preferred(db, file_id).await?.unwrap_or(file_id),
        };
        let id = uuid::Uuid::new_v4().simple().to_string();
        let (session, shown) = opened(db, settings, file_id, &id).await?;
        self.put(Sitting::new(settings, id, shown, None));
        Ok(session)
    }

    async fn begin_arriving(
        &self,
        db: &Db,
        settings: &Settings,
        arrival: Arrival,
        book: Arc<Book>,
    ) -> Result<(ReaderSession, Arc<Sitting>), IpcError> {
        let own = arrival
            .own()
            .ok_or_else(|| IpcError::new("reader_kind", "Enten reads nothing in this download"))?;
        let named = arriving::named(&arrival.name, own);
        let about = match arrival.series_id {
            Some(series) => about(db, series).await?,
            None => None,
        };
        let series_id = about.as_ref().map(|about| about.series.id);
        let unit = match book_unit(named) {
            Some((kind, number, to)) => {
                let known: Option<(i64, Option<String>)> = sqlx::query_as(
                    "SELECT id, title FROM units WHERE series_id = ?1 AND kind = ?2 AND number = ?3",
                )
                .bind(series_id)
                .bind(kind)
                .bind(number)
                .fetch_optional(&db.reader)
                .await?;
                let (id, title) = known.unzip();
                Some(SittingUnit {
                    id,
                    kind: kind.to_owned(),
                    number,
                    to,
                    title: title.flatten(),
                })
            }
            None => None,
        };
        let (previous, next) = match &unit {
            Some(unit) => {
                let mut shelf = match series_id {
                    Some(series) => shelf(db, series).await?,
                    None => Vec::new(),
                };
                also_coming(&mut shelf, &arriving::books(&arrival.name, &arrival.files));
                beside(&shelf, unit, Own::Coming(arrival.index))
            }
            None => (None, None),
        };
        let id = uuid::Uuid::new_v4().simple().to_string();
        let at = arriving::left_at(db, arrival.torrent_id, arrival.index).await?;
        let mut session = session_of(settings, &id, &book, about, at);
        session.file.name = match is_page(&own.path) {
            // "Vol. 1" is no ending.
            true => named.rsplit(['/', '\\']).next().unwrap_or(named).to_owned(),
            false => name_of(Path::new(named)),
        };
        session.unit = unit;
        session.previous = previous;
        session.next = next;
        session.arriving = Some(Coming::of(db, &arrival).await);
        let shown = Shown {
            book,
            file_id: None,
            series_id,
            units: Vec::new(),
        };
        let sitting = Sitting::new(settings, id, shown, Some(arrival));
        self.put(Arc::clone(&sitting));
        Ok((session, sitting))
    }

    /// Goes along with the download until it is filed or gone, or closed.
    async fn accompany(&self, app: &AppHandle, db: &Db, sitting: &Sitting) {
        let Some(arrival) = &sitting.arrival else {
            return;
        };
        let say = |what: &str, told: serde_json::Value| {
            if library_events_allowed(app) {
                let _ = app.emit(
                    EVENT,
                    serde_json::json!({ "session": sitting.id, what: told }),
                );
            }
        };
        let mut phase = arrival.phase.clone();
        let mut over = sitting.over.subscribe();
        let mut turns = tokio::time::interval(TELLS);
        turns.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        let failed = loop {
            let now = phase.borrow_and_update().clone();
            match now {
                Phase::Arriving | Phase::Checking => {}
                Phase::Filed => match self.becomes_filed(app, db, sitting).await {
                    Ok(session) => {
                        say("filed", serde_json::json!(session));
                        return;
                    }
                    Err(e) => {
                        tracing::warn!(error = %e.message, "a book that arrived is not in the Library");
                        break e.code;
                    }
                },
                Phase::Failed(_) => break "file_threat".into(),
                Phase::Gone => break "download_gone".into(),
            }
            tokio::select! {
                _ = over.changed() => return,
                changed = phase.changed() => if changed.is_err() { return },
                _ = turns.tick() => {
                    say("arriving", serde_json::json!(Coming::of(db, arrival).await));
                }
            }
        };
        say("failed", serde_json::json!(failed));
        self.close(app, Some(&sitting.id));
    }

    async fn becomes_filed(
        &self,
        app: &AppHandle,
        db: &Db,
        sitting: &Sitting,
    ) -> Result<ReaderSession, IpcError> {
        let settings = app.state::<SettingsStore>().get().await?;
        settled(db, &settings, sitting).await
    }

    /// `reader_at`: the last page that is on the screen. The page of the series hears of it when the chapter is read, and when it is closed.
    pub async fn at(
        &self,
        app: &AppHandle,
        db: &Db,
        session: &str,
        page: usize,
    ) -> Result<Option<Progress>, IpcError> {
        let (progress, finished) = self.keep(db, session, page).await?;
        if finished && let Some(sitting) = self.open_now(session) {
            tell(app, &sitting);
        }
        Ok(progress)
    }

    /// Answers with whether it was finished just now, too.
    async fn keep(
        &self,
        db: &Db,
        session: &str,
        page: usize,
    ) -> Result<(Option<Progress>, bool), IpcError> {
        let sitting = self
            .open_now(session)
            .ok_or_else(|| IpcError::new("reader_closed", "that chapter is not open any more"))?;
        let _turn = sitting.turn.lock().await;
        let shown = sitting.shown.lock().clone();
        let pages = shown.book.pages.len();
        if page >= pages || shown.book.text.is_some() {
            return Err(IpcError::new("invalid_args", "there is no such page"));
        }
        let fraction = (page + 1) as f64 / pages as f64;
        let over = page + 1 == pages || fraction >= sitting.read_at;
        let finished = over && !sitting.done.load(Ordering::Relaxed);
        let done = over || sitting.done.load(Ordering::Relaxed);
        if let Some(arrival) = sitting.arriving() {
            arriving::keep(db, arrival, page, pages, done).await?;
            sitting.begun.store(true, Ordering::Relaxed);
            sitting.done.store(done, Ordering::Relaxed);
            return Ok((None, false));
        }
        let begins = !sitting.begun.load(Ordering::Relaxed);
        let step = step((page as i64, pages as i64), done, finished, begins);
        let first = keep_units(db, &shown.units, step).await?;
        if first.is_some() {
            sitting.begun.store(true, Ordering::Relaxed);
            sitting.done.store(done, Ordering::Relaxed);
        }
        Ok((first, finished))
    }

    /// `reader_place`: the paragraph at the top of the screen. `seen`: the end of the last chapter is on it.
    pub async fn place(
        &self,
        app: &AppHandle,
        db: &Db,
        session: &str,
        at: Spot,
        seen: bool,
    ) -> Result<Option<Progress>, IpcError> {
        let (progress, finished) = self.keep_place(db, session, at, seen).await?;
        if finished && let Some(sitting) = self.open_now(session) {
            tell(app, &sitting);
        }
        Ok(progress)
    }

    /// Answers with whether it was finished just now, too.
    async fn keep_place(
        &self,
        db: &Db,
        session: &str,
        at: Spot,
        seen: bool,
    ) -> Result<(Option<Progress>, bool), IpcError> {
        let sitting = self.novel(session)?;
        let _turn = sitting.turn.lock().await;
        let shown = sitting.shown.lock().clone();
        let (Some(novel), Some(file)) = (&shown.book.text, shown.file_id) else {
            return Err(Trouble::Kind.into());
        };
        if !novel.has(at) {
            return Err(IpcError::new("invalid_args", "there is no such place"));
        }
        let fraction = novel.fraction(at);
        let over = seen || fraction >= sitting.read_at;
        let was = sitting.done.load(Ordering::Relaxed);
        let (finished, done) = (over && !was, over || was);
        let step = Step {
            fraction: if done { 1.0 } else { fraction },
            completed: finished.then_some(true),
            begins: !sitting.begun.load(Ordering::Relaxed),
            player: Some(NAME),
            ..Step::default()
        };
        let first = keep_units(db, &shown.units, step).await?;
        // Whoever reads it again begins at the front, and from then on where that was left.
        places::keep(db, file, (!done).then_some(at)).await?;
        if first.is_some() {
            sitting.begun.store(true, Ordering::Relaxed);
        }
        sitting.done.store(done, Ordering::Relaxed);
        Ok((first, finished))
    }

    fn novel(&self, session: &str) -> Result<Arc<Sitting>, IpcError> {
        self.open_now(session)
            .ok_or_else(|| IpcError::new("reader_closed", "that book is not open any more"))
    }

    /// `reader_part`: the text of one file of the novel that is open.
    pub async fn part(&self, session: &str, part: usize) -> Result<Vec<Block>, IpcError> {
        let book = Arc::clone(&self.novel(session)?.shown.lock().book);
        Ok(read_part(book, part).await?)
    }

    /// `reader_marks`.
    pub async fn marks(&self, db: &Db, unit: i64) -> Result<Vec<Mark>, IpcError> {
        let open = self.now.lock().clone();
        let shown = open.map(|sitting| sitting.shown.lock().clone());
        let shown = shown.filter(|shown| shown.units.first() == Some(&unit));
        let rows = places::rows(db, unit).await?;
        // A bookmark that was put into another copy is looked for in the text.
        let found = tokio::task::spawn_blocking(move || {
            let book = shown.as_ref().map(|shown| &shown.book);
            let file = shown.as_ref().and_then(|shown| shown.file_id);
            let novel = book.and_then(|book| book.text.as_ref());
            places::marks(rows, file.zip(novel), |part| book?.part(part).ok())
        });
        found
            .await
            .map_err(|e| IpcError::new("internal", e.to_string()))
    }

    /// `reader_mark`: puts a bookmark at a paragraph, or takes the one there away.
    pub async fn mark(
        &self,
        db: &Db,
        session: &str,
        at: Spot,
        on: bool,
    ) -> Result<Vec<Mark>, IpcError> {
        let sitting = self.novel(session)?;
        let shown = sitting.shown.lock().clone();
        let (Some(novel), Some(file), Some(&unit)) =
            (&shown.book.text, shown.file_id, shown.units.first())
        else {
            return Err(IpcError::new("invalid_args", "that book has no bookmarks"));
        };
        if !novel.has(at) {
            return Err(IpcError::new("invalid_args", "there is no such place"));
        }
        let _turn = sitting.turn.lock().await;
        let there = self.marks(db, unit).await?;
        let there = there.iter().find(|mark| mark.spot == at);
        match (on, there) {
            (true, None) => {
                let blocks = read_part(Arc::clone(&shown.book), at.part).await?;
                // A picture or a break has no words, and what comes after it has.
                let words = blocks.iter().skip(at.block).map(places::words_of);
                let words = words.into_iter().find(|words| !words.is_empty());
                let words = words.unwrap_or_default();
                places::add(db, (unit, file), at, novel.fraction(at), words).await?;
            }
            (false, Some(mark)) => places::remove(db, mark.id).await?,
            _ => {}
        }
        self.marks(db, unit).await
    }

    /// `reader_stop`. `None` closes whatever is open.
    pub fn close(&self, app: &AppHandle, session: Option<&str>) {
        tell_begun(app, self.end(session));
    }

    /// Closes this sitting, or whatever is open, and gives it back. One that is over already closes nothing.
    fn end(&self, session: Option<&str>) -> Option<Arc<Sitting>> {
        if session.is_none() {
            self.turns.send_modify(|turn| *turn += 1);
        }
        let closed = {
            let mut now = self.now.lock();
            let this = |sitting: &Arc<Sitting>| session.is_none_or(|id| sitting.id == id);
            if now.as_ref().is_some_and(this) {
                now.take()
            } else {
                None
            }
        };
        if let Some(sitting) = &closed {
            sitting.finish();
        }
        closed
    }

    /// `/<session>/<page>`.
    async fn page(
        &self,
        lock: &LockService,
        path: &str,
    ) -> Result<(Vec<u8>, &'static str), StatusCode> {
        // Nothing of the library is given out while Enten is locked.
        lock.require_unlocked().map_err(|_| StatusCode::FORBIDDEN)?;
        let (session, page) = path
            .trim_matches('/')
            .split_once('/')
            .ok_or(StatusCode::NOT_FOUND)?;
        let page: usize = page.parse().map_err(|_| StatusCode::NOT_FOUND)?;
        let sitting = self.open_now(session).ok_or(StatusCode::NOT_FOUND)?;
        let read = sitting.read(page).await;
        // It can have been locked while the page was read.
        lock.require_unlocked().map_err(|_| StatusCode::FORBIDDEN)?;
        read
    }
}

async fn read_part(book: Arc<Book>, part: usize) -> Result<Vec<Block>, Trouble> {
    let read = tokio::task::spawn_blocking(move || book.part(part));
    match tokio::time::timeout(PATIENCE, read).await {
        Ok(Ok(blocks)) => blocks,
        Ok(Err(_)) => Err(Trouble::Broken),
        Err(_) => Err(Trouble::Gone),
    }
}

fn tell(app: &AppHandle, sitting: &Sitting) {
    let series = sitting.shown.lock().series_id;
    if let Some(series) = series {
        library::emit_changed(app, Mode::Manga, &[series]);
    }
}

/// The page of the series hears of one that is over, when something was written.
fn tell_begun(app: &AppHandle, sitting: Option<Arc<Sitting>>) {
    if let Some(sitting) = sitting
        && sitting.begun.load(Ordering::Relaxed)
    {
        tell(app, &sitting);
    }
}

/// How far a book is, for its chapters. `finished`: just now.
pub(super) fn step((page, pages): (i64, i64), done: bool, finished: bool, begins: bool) -> Step {
    Step {
        page: Some(page),
        pages: Some(pages),
        // Turning back after the end does not take any of it away.
        fraction: if done {
            1.0
        } else {
            ((page + 1) as f64 / pages.max(1) as f64).clamp(0.0, 1.0)
        },
        completed: finished.then_some(true),
        begins,
        player: Some(NAME),
        ..Step::default()
    }
}

/// A file with several chapters is at a page of the first one, and at its end all of them are read.
pub(super) async fn keep_units(
    db: &Db,
    units: &[i64],
    step: Step,
) -> Result<Option<Progress>, IpcError> {
    let many = if step.completed.is_some() {
        units.len()
    } else {
        1
    };
    let mut first = None;
    for unit in units.iter().take(many) {
        let progress = keep_progress(db, *unit, step).await?;
        first.get_or_insert(progress);
    }
    Ok(first)
}

/// The download of a sitting is in the Library: the same pages go on as that file.
async fn settled(
    db: &Db,
    settings: &Settings,
    sitting: &Sitting,
) -> Result<ReaderSession, IpcError> {
    let gone = || IpcError::from(Trouble::Gone);
    let arrival = sitting.arrival.as_ref().ok_or_else(gone)?;
    let own = arrival.own().ok_or_else(gone)?;
    let id = arriving::filed_as(db, arrival.torrent_id, own).await?;
    let id = id.ok_or_else(gone)?;
    let _turn = sitting.turn.lock().await;
    // A page that was turned after it was filed, and before this.
    arriving::settle(db, arrival.torrent_id, &arrival.files).await?;
    let (session, shown) = opened(db, settings, id, &sitting.id).await?;
    *sitting.shown.lock() = shown;
    sitting.filed.send_replace(true);
    Ok(session)
}

/// A book of the Library, and everything the page needs to know of it.
async fn opened(
    db: &Db,
    settings: &Settings,
    file_id: i64,
    id: &str,
) -> Result<(ReaderSession, Shown), IpcError> {
    let path = super::book(db, file_id, settings.hide18()).await?;
    player::check(&path).await?;
    let place = path.clone();
    let opened = tokio::task::spawn_blocking(move || Book::open(&place));
    let book = match tokio::time::timeout(PATIENCE, opened).await {
        Ok(Ok(book)) => Arc::new(book?),
        Ok(Err(e)) => return Err(IpcError::new("internal", e.to_string())),
        Err(_) => return Err(Trouble::Gone.into()),
    };
    let facts = facts(db, file_id).await?;
    let about = match facts.series_id {
        Some(series) => about(db, series).await?,
        None => None,
    };
    let (previous, next) = match (&about, &facts.unit) {
        (Some(about), Some(unit)) => {
            let shelf = shelf(db, about.series.id).await?;
            beside(&shelf, unit, Own::File(file_id))
        }
        _ => (None, None),
    };
    let shown = Shown {
        book: Arc::clone(&book),
        file_id: Some(file_id),
        series_id: facts.series_id,
        units: units_in(db, file_id).await?,
    };
    let mut session = session_of(settings, id, &book, about, facts.at);
    if let (Some(text), Some(novel)) = (&mut session.text, &book.text) {
        text.at = places::left_at(db, file_id, novel).await?;
    }
    session.file = SittingFile {
        id: Some(file_id),
        name: name_of(&path),
    };
    session.copies = match facts.unit.as_ref().and_then(|unit| unit.id) {
        Some(unit) => copies(db, unit).await?,
        None => Vec::new(),
    };
    session.unit = facts.unit;
    session.previous = previous;
    session.next = next;
    Ok((session, shown))
}

/// What is the same for a file and for a download.
fn session_of(
    settings: &Settings,
    id: &str,
    book: &Book,
    about: Option<About>,
    at: usize,
) -> ReaderSession {
    let pages = book.pages.iter().filter(|_| book.text.is_none());
    let pages: Vec<PageSize> = pages.map(PageSize::from).collect();
    let (series, country, look) = match about {
        Some(about) => (Some(about.series), about.country, about.look),
        None => (None, None, Look::default()),
    };
    let direction = settings.reader.get("direction");
    ReaderSession {
        session: id.to_owned(),
        address: format!("{BASE}{id}/"),
        file: SittingFile {
            id: None,
            name: String::new(),
        },
        found: match book.rtl {
            true => Found {
                mode: Layout::Paged,
                direction: Direction::Rtl,
                from: Said::Book,
            },
            false => found(
                book.manga.as_deref(),
                country.as_deref(),
                &pages,
                direction.and_then(|value| value.as_str()),
            ),
        },
        text: book.text.as_ref().map(|novel| NovelBook {
            parts: novel
                .letters_of_parts()
                .map(|letters| Letters { letters })
                .collect(),
            contents: novel.contents.clone(),
            end: novel.end,
            letters: novel.letters,
            at: Spot::default(),
        }),
        at: at.min(pages.len().saturating_sub(1)),
        pages,
        series,
        unit: None,
        look,
        previous: None,
        next: None,
        copies: Vec::new(),
        arriving: None,
    }
}

/// What the app answers under [`SCHEME`].
pub async fn answer(app: &AppHandle, path: &str) -> Response<Vec<u8>> {
    let states = (app.try_state::<LockService>(), app.try_state::<Reading>());
    let found = match states {
        (Some(lock), Some(reading)) => reading.page(&lock, path).await,
        // Still starting.
        _ => Err(StatusCode::SERVICE_UNAVAILABLE),
    };
    let (status, body, kind) = match found {
        Ok((page, kind)) => (StatusCode::OK, page, kind),
        Err(status) => (status, Vec::new(), "application/octet-stream"),
    };
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let headers = response.headers_mut();
    for (name, value) in [
        (header::CONTENT_TYPE, kind),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        // Not written to the webview's own cache on disk: it would outlive the lock.
        (header::CACHE_CONTROL, "no-store"),
    ] {
        headers.insert(name, header::HeaderValue::from_static(value));
    }
    response
}

/// What a chapter is called when it has no number: its file, or the folder of its pages.
fn name_of(path: &Path) -> String {
    let named = if is_page(&path.to_string_lossy()) {
        path.parent().and_then(Path::file_name)
    } else {
        path.file_stem()
    };
    named.unwrap_or_default().to_string_lossy().into_owned()
}

/// Manga goes from right to left in the pages of a book. What comes from Korea and China is mostly one long strip.
fn found(
    manga: Option<&str>,
    country: Option<&str>,
    pages: &[PageSize],
    setting: Option<&str>,
) -> Found {
    let of = |mode, direction, from| Found {
        mode,
        direction,
        from,
    };
    if manga.is_some_and(|manga| manga.eq_ignore_ascii_case("YesAndRightToLeft")) {
        return of(Layout::Paged, Direction::Rtl, Said::ComicInfo);
    }
    // "No" is not a manga. That says the direction, and nothing of the strip.
    let western = manga.is_some_and(|manga| manga.eq_ignore_ascii_case("No"));
    match country {
        Some("KR" | "CN") => return of(Layout::Webtoon, Direction::Ltr, Said::Country),
        Some("JP") if !western => return of(Layout::Paged, Direction::Rtl, Said::Country),
        _ => {}
    }
    let sizes = || pages.iter().filter_map(|page| page.width.zip(page.height));
    let tall = sizes().filter(|(width, height)| u64::from(*height) > 2 * u64::from(*width));
    if tall.count() * 2 > sizes().count() {
        return of(Layout::Webtoon, Direction::Ltr, Said::Pages);
    }
    if western {
        return of(Layout::Paged, Direction::Ltr, Said::ComicInfo);
    }
    let direction = match setting {
        Some("ltr") => Direction::Ltr,
        _ => Direction::Rtl,
    };
    of(Layout::Paged, direction, Said::Setting)
}

struct Facts {
    series_id: Option<i64>,
    unit: Option<SittingUnit>,
    at: usize,
}

struct About {
    series: SittingSeries,
    country: Option<String>,
    look: Look,
}

fn look_of(row: &sqlx::sqlite::SqliteRow) -> Result<Look, sqlx::Error> {
    let mode: Option<String> = row.try_get("reader_mode")?;
    let direction: Option<String> = row.try_get("reader_direction")?;
    Ok(Look {
        mode: mode.map(|mode| match mode.as_str() {
            "webtoon" => Layout::Webtoon,
            _ => Layout::Paged,
        }),
        direction: direction.map(|direction| match direction.as_str() {
            "ltr" => Direction::Ltr,
            _ => Direction::Rtl,
        }),
        first_alone: row.try_get("reader_first_alone")?,
        group: row.try_get("reader_group")?,
        scroll_speed: row.try_get("reader_scroll_speed")?,
        turn_seconds: row.try_get("reader_turn_seconds")?,
    })
}

async fn about(db: &Db, series_id: i64) -> Result<Option<About>, IpcError> {
    let row = sqlx::query(
        "SELECT s.id, s.country, COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title, \
                EXISTS (SELECT 1 FROM favorites WHERE mode = 'manga' AND kind = 'series' AND ref = s.id) AS favorite, sp.* \
         FROM series s LEFT JOIN series_prefs sp ON sp.series_id = s.id WHERE s.id = ?1",
    )
    .bind(series_id)
    .fetch_optional(&db.reader)
    .await?;
    let about = |row: sqlx::sqlite::SqliteRow| {
        Ok::<_, sqlx::Error>(About {
            series: SittingSeries {
                id: row.try_get("id")?,
                title: row.try_get("title")?,
                favorite: row.try_get("favorite")?,
            },
            country: row.try_get("country")?,
            look: look_of(&row)?,
        })
    };
    Ok(row.map(about).transpose()?)
}

async fn facts(db: &Db, file_id: i64) -> Result<Facts, IpcError> {
    let row = sqlx::query(
        "SELECT f.series_id, f.unit_to, u.id AS unit_id, u.kind, u.number, u.title AS unit_title, \
                CASE WHEN p.completed = 1 THEN 0 ELSE COALESCE(p.page, 0) END AS at \
         FROM files f LEFT JOIN units u ON u.id = f.unit_id LEFT JOIN progress p ON p.unit_id = u.id WHERE f.id = ?1",
    )
    .bind(file_id)
    .fetch_optional(&db.reader)
    .await?
    .ok_or_else(|| IpcError::new("not_found", "that file is not in the library"))?;
    let unit: Option<i64> = row.try_get("unit_id")?;
    Ok(Facts {
        series_id: row.try_get("series_id")?,
        unit: match unit {
            Some(id) => Some(SittingUnit {
                id: Some(id),
                kind: row.try_get("kind")?,
                number: row.try_get("number")?,
                to: row.try_get("unit_to")?,
                title: row.try_get("unit_title")?,
            }),
            None => None,
        },
        at: usize::try_from(row.try_get::<i64, _>("at")?).unwrap_or(0),
    })
}

/// The copy of the same chapter from whom the series is read (F126), when there is one.
async fn preferred(db: &Db, file_id: i64) -> Result<Option<i64>, IpcError> {
    Ok(sqlx::query_scalar(
        "SELECT c.id FROM files f JOIN series_prefs p ON p.series_id = f.series_id \
           JOIN files c ON c.unit_id = f.unit_id AND c.missing_at IS NULL AND c.superseded_by IS NULL \
         WHERE f.id = ?1 AND json_extract(c.quality, '$.group') = p.reader_group COLLATE NOCASE \
         ORDER BY c.id = f.id DESC, c.id LIMIT 1",
    )
    .bind(file_id)
    .fetch_optional(&db.reader)
    .await?)
}

/// Nothing when there is only one.
async fn copies(db: &Db, unit: i64) -> Result<Vec<Copy>, IpcError> {
    let rows: Vec<(i64, String, Option<String>)> = sqlx::query_as(
        "SELECT id, path, json_extract(quality, '$.group') FROM files \
         WHERE unit_id = ?1 AND missing_at IS NULL AND superseded_by IS NULL ORDER BY id",
    )
    .bind(unit)
    .fetch_all(&db.reader)
    .await?;
    let mut folders = std::collections::HashSet::new();
    let mut copies = Vec::new();
    for (file_id, path, group) in rows {
        // The pages of a folder are one copy.
        if is_page(&path) && !folders.insert(super::folder_of(&path).to_owned()) {
            continue;
        }
        copies.push(Copy {
            file_id,
            group,
            name: name_of(Path::new(&path)),
        });
    }
    if copies.len() < 2 {
        copies.clear();
    }
    Ok(copies)
}

/// A chapter or a volume of the series, and the file it is in.
#[derive(Debug, Clone, sqlx::FromRow)]
struct OnShelf {
    kind: String,
    number: f64,
    volume: Option<f64>,
    title: Option<String>,
    /// Read, or passed over (F76).
    settled: bool,
    skipped: bool,
    file_id: Option<i64>,
    /// Its place in the download that is read, when it is only there.
    #[sqlx(default)]
    index: Option<u32>,
    unit_to: Option<f64>,
    /// The last chapter that the file says it has.
    last_inside: Option<f64>,
}

impl OnShelf {
    fn own(&self) -> Option<Own> {
        let file = self.file_id.map(Own::File);
        file.or(self.index.map(Own::Coming))
    }
}

/// Which book is open.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Own {
    File(i64),
    Coming(u32),
}

/// What else is in the same download goes between what the Library has.
fn also_coming(shelf: &mut Vec<OnShelf>, books: &[(u32, &str)]) {
    for (index, name) in books {
        let Some((kind, number, to)) = book_unit(name) else {
            continue;
        };
        let known = shelf
            .iter_mut()
            .find(|one| one.kind == kind && one.number == number);
        match known {
            Some(one) if one.own().is_none() => {
                one.index = Some(*index);
                one.unit_to = to;
            }
            Some(_) => {}
            None => shelf.push(OnShelf {
                kind: kind.to_owned(),
                number,
                volume: None,
                title: None,
                settled: false,
                skipped: false,
                file_id: None,
                index: Some(*index),
                unit_to: to,
                last_inside: None,
            }),
        }
    }
    shelf.sort_by(|a, b| a.kind.cmp(&b.kind).then(a.number.total_cmp(&b.number)));
}

/// The same copy of each as the Library, which is the oldest one that was not replaced, unless the user reads someone's (F126).
async fn shelf(db: &Db, series_id: i64) -> Result<Vec<OnShelf>, IpcError> {
    let rows = sqlx::query_as(
        "SELECT u.kind, u.number, CAST(u.volume AS REAL) AS volume, u.title, \
                COALESCE(p.completed, 0) OR u.id IN (SELECT unit_id FROM skipped) AS settled, \
                u.id IN (SELECT unit_id FROM skipped) AS skipped, f.id AS file_id, f.unit_to, \
                CAST((SELECT MAX(value) FROM json_each(f.inside, '$.chapters')) AS REAL) AS last_inside \
         FROM units u LEFT JOIN progress p ON p.unit_id = u.id \
           LEFT JOIN files f ON f.id = (SELECT id FROM files WHERE unit_id = u.id AND missing_at IS NULL AND superseded_by IS NULL \
             ORDER BY COALESCE(json_extract(quality, '$.group') = (SELECT reader_group FROM series_prefs WHERE series_id = ?1) COLLATE NOCASE, 0) DESC, \
               id LIMIT 1) \
         WHERE u.series_id = ?1 ORDER BY u.kind, u.number",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows)
}

fn beside(shelf: &[OnShelf], here: &SittingUnit, open: Own) -> (Option<Beside>, Option<Beside>) {
    let held = |one: &&OnShelf| one.own().is_some_and(|own| own != open);
    let of = |kind: &'static str| shelf.iter().filter(move |one| one.kind == kind);
    let of_same = || shelf.iter().filter(|one| one.kind == here.kind);
    let as_beside = |one: &OnShelf, missing| {
        one.own().map(|_| Beside {
            file_id: one.file_id,
            index: one.index.filter(|_| one.file_id.is_none()),
            kind: one.kind.clone(),
            number: one.number,
            to: one.unit_to,
            title: one.title.clone(),
            missing,
        })
    };
    let end = here.to.unwrap_or(here.number);
    let previous = of_same()
        .filter(|one| one.number < here.number)
        .rfind(held)
        .and_then(|one| as_beside(one, Vec::new()));

    let after = |last: f64| move |one: &&OnShelf| one.number > last && !one.skipped;
    let mut last = end;
    let mut found = of_same().filter(after(last)).find(held);
    if found.is_none() && here.kind == "volume" {
        // After the last volume come the chapters that are in none yet.
        let inside = of("volume")
            .find(|one| one.number == here.number)
            .and_then(|one| one.last_inside);
        let linked = of("chapter")
            .filter(|one| one.volume.is_some_and(|volume| volume <= end))
            .map(|one| one.number)
            .max_by(f64::total_cmp);
        if let Some(over) = inside.into_iter().chain(linked).max_by(f64::total_cmp) {
            last = over;
            found = of("chapter").filter(after(last)).find(held);
        }
    }
    let next = found.and_then(|one| as_beside(one, between(shelf, one, last)));
    (previous, next)
}

/// The whole numbers from here to the next one that are neither here nor read. One that may be in a volume that is here is not missing.
fn between(shelf: &[OnShelf], next: &OnShelf, last: f64) -> Vec<i64> {
    let volumes: Vec<f64> = shelf
        .iter()
        .filter(|one| one.kind == "volume" && one.own().is_some())
        .map(|one| one.number)
        .collect();
    let (from, to) = (last.floor() as i64 + 1, next.number.ceil() as i64);
    (from..to)
        .filter(|number| {
            let known = shelf
                .iter()
                .find(|one| one.kind == next.kind && one.number == *number as f64);
            let bound = next.kind == "chapter"
                && match known.and_then(|one| one.volume) {
                    Some(volume) => volumes.contains(&volume),
                    None => !volumes.is_empty(),
                };
            !bound && known.is_none_or(|one| !one.settled)
        })
        .collect()
}

/// `reader_set`.
pub async fn set_look(db: &Db, series_id: i64, change: LookChange) -> Result<Look, IpcError> {
    let known: Option<String> = sqlx::query_scalar("SELECT mode FROM series WHERE id = ?1")
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?;
    if known.as_deref() != Some("manga") {
        return Err(IpcError::new("not_found", "that series is not a manga"));
    }
    let fits = |value: Option<Option<i64>>, range: std::ops::RangeInclusive<i64>| {
        value.flatten().is_none_or(|value| range.contains(&value))
    };
    if !fits(change.scroll_speed, SPEEDS) || !fits(change.turn_seconds, TURNS) {
        return Err(IpcError::new("invalid_args", "it does not go that fast"));
    }
    let group = change.group.clone().flatten();
    let group = group.map(|group| group.trim().to_owned());
    db.execute(
        Priority::User,
        sqlx::query(
            "INSERT INTO series_prefs (series_id, reader_mode, reader_direction, reader_first_alone, reader_group, reader_scroll_speed, \
               reader_turn_seconds, updated_at) VALUES (?1, ?3, ?5, ?7, ?10, ?12, ?14, ?8) \
             ON CONFLICT (series_id) DO UPDATE SET \
               reader_group = CASE WHEN ?9 THEN excluded.reader_group ELSE reader_group END, \
               reader_scroll_speed = CASE WHEN ?11 THEN excluded.reader_scroll_speed ELSE reader_scroll_speed END, \
               reader_turn_seconds = CASE WHEN ?13 THEN excluded.reader_turn_seconds ELSE reader_turn_seconds END, \
               reader_mode = CASE WHEN ?2 THEN excluded.reader_mode ELSE reader_mode END, \
               reader_direction = CASE WHEN ?4 THEN excluded.reader_direction ELSE reader_direction END, \
               reader_first_alone = CASE WHEN ?6 THEN excluded.reader_first_alone ELSE reader_first_alone END, \
               updated_at = excluded.updated_at",
        )
        .bind(series_id)
        .bind(change.mode.is_some())
        .bind(change.mode.flatten().map(Layout::as_str))
        .bind(change.direction.is_some())
        .bind(change.direction.flatten().map(Direction::as_str))
        .bind(change.first_alone.is_some())
        .bind(change.first_alone.flatten())
        .bind(now_ms())
        .bind(change.group.is_some())
        .bind(group.filter(|group| !group.is_empty()))
        .bind(change.scroll_speed.is_some())
        .bind(change.scroll_speed.flatten())
        .bind(change.turn_seconds.is_some())
        .bind(change.turn_seconds.flatten()),
    )
    .await?;
    let row = sqlx::query("SELECT * FROM series_prefs WHERE series_id = ?1")
        .bind(series_id)
        .fetch_one(&db.reader)
        .await?;
    Ok(look_of(&row)?)
}

#[cfg(test)]
mod tests;
