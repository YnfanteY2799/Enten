//! A chapter or a volume that is open in Enten's reader (`docs/reference/reader.md`): where it begins, how it is shown, how far it got, and what
//! comes after it.

use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use sqlx::Row;
use tauri::http::{Response, StatusCode, header};
use tauri::{AppHandle, Manager};

use super::book::{Book, Page, Trouble};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::library::{self, Progress, Step, is_page, keep_progress, units_in};
use crate::lock::LockService;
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
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Look {
    pub mode: Option<Layout>,
    pub direction: Option<Direction>,
    pub first_alone: Option<bool>,
}

/// What `reader_set` changes. The inner `None` gives a field back to Enten.
#[derive(Debug, Clone, Copy, Default)]
pub struct LookChange {
    pub mode: Option<Option<Layout>>,
    pub direction: Option<Option<Direction>>,
    pub first_alone: Option<Option<bool>>,
}

/// What said how a book is read.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Said {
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
    pub id: i64,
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
    pub id: i64,
    pub kind: String,
    pub number: f64,
    pub to: Option<f64>,
    pub title: Option<String>,
}

/// `ReaderNext` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Beside {
    pub file_id: i64,
    pub kind: String,
    pub number: f64,
    pub to: Option<f64>,
    pub title: Option<String>,
    /// The ones between that are neither here nor read.
    pub missing: Vec<i64>,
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
    pub look: Look,
    pub found: Found,
    pub previous: Option<Beside>,
    pub next: Option<Beside>,
}

struct Sitting {
    id: String,
    book: Book,
    series_id: Option<i64>,
    units: Vec<i64>,
    /// The part of the pages from which on it is read.
    read_at: f64,
    /// Something was written in this sitting.
    begun: AtomicBool,
    done: AtomicBool,
    /// The writes take turns, so that an older page never comes last.
    turn: tokio::sync::Mutex<()>,
}

/// What is open now. Managed by Tauri.
#[derive(Clone, Default)]
pub struct Reading(Arc<Mutex<Option<Arc<Sitting>>>>);

impl Reading {
    fn open_now(&self, session: &str) -> Option<Arc<Sitting>> {
        let now = self.0.lock();
        now.as_ref()
            .filter(|sitting| sitting.id == session)
            .cloned()
    }

    /// `reader_start`.
    pub async fn start(
        &self,
        app: &AppHandle,
        db: &Db,
        file_id: i64,
    ) -> Result<ReaderSession, IpcError> {
        let settings = app.state::<SettingsStore>().get().await?;
        let before = self.0.lock().clone();
        // One that does not open leaves the other as it was.
        let session = self.begin(db, &settings, file_id).await?;
        if let Some(sitting) = before
            && sitting.begun.load(Ordering::Relaxed)
        {
            tell(app, &sitting);
        }
        Ok(session)
    }

    async fn begin(
        &self,
        db: &Db,
        settings: &Settings,
        file_id: i64,
    ) -> Result<ReaderSession, IpcError> {
        let path = super::book(db, file_id, settings.hide18()).await?;
        player::check(&path).await?;
        let place = path.clone();
        let opened = tokio::task::spawn_blocking(move || Book::open(&place));
        let book = match tokio::time::timeout(PATIENCE, opened).await {
            Ok(Ok(book)) => book?,
            Ok(Err(e)) => return Err(IpcError::new("internal", e.to_string())),
            Err(_) => return Err(Trouble::Gone.into()),
        };
        let facts = facts(db, file_id).await?;
        let units = units_in(db, file_id).await?;
        let (previous, next) = match (&facts.series, &facts.unit) {
            (Some(series), Some(unit)) => beside(&shelf(db, series.id).await?, unit, file_id),
            _ => (None, None),
        };
        let pages: Vec<PageSize> = book.pages.iter().map(PageSize::from).collect();
        let id = uuid::Uuid::new_v4().simple().to_string();
        let session = ReaderSession {
            address: format!("{BASE}{id}/"),
            session: id.clone(),
            file: SittingFile {
                id: file_id,
                name: name_of(&path),
            },
            found: found(
                book.manga.as_deref(),
                facts.country.as_deref(),
                &pages,
                settings
                    .reader
                    .get("direction")
                    .and_then(|value| value.as_str()),
            ),
            at: facts.at.min(pages.len().saturating_sub(1)),
            pages,
            series: facts.series,
            unit: facts.unit,
            look: facts.look,
            previous,
            next,
        };
        let read_at = settings
            .reader
            .get("readAt")
            .and_then(|value| value.as_f64())
            .map_or(0.95, |percent| percent.clamp(50.0, 100.0) / 100.0);
        *self.0.lock() = Some(Arc::new(Sitting {
            id,
            book,
            series_id: session.series.as_ref().map(|series| series.id),
            units,
            read_at,
            begun: AtomicBool::new(false),
            done: AtomicBool::new(false),
            turn: tokio::sync::Mutex::default(),
        }));
        Ok(session)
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
        let pages = sitting.book.pages.len();
        if page >= pages {
            return Err(IpcError::new("invalid_args", "there is no such page"));
        }
        let _turn = sitting.turn.lock().await;
        let fraction = (page + 1) as f64 / pages as f64;
        let over = page + 1 == pages || fraction >= sitting.read_at;
        let finished = over && !sitting.done.load(Ordering::Relaxed);
        let done = over || sitting.done.load(Ordering::Relaxed);
        let step = Step {
            page: Some(page as i64),
            pages: Some(pages as i64),
            // Turning back after the end does not take any of it away.
            fraction: if done { 1.0 } else { fraction },
            completed: finished.then_some(true),
            begins: !sitting.begun.load(Ordering::Relaxed),
            player: Some(NAME),
            ..Step::default()
        };
        // A file with several chapters is at a page of the first one, and at its end all of them are read.
        let many = if finished { sitting.units.len() } else { 1 };
        let mut first = None;
        for unit in sitting.units.iter().take(many) {
            let progress = keep_progress(db, *unit, step).await?;
            first.get_or_insert(progress);
        }
        if first.is_some() {
            sitting.begun.store(true, Ordering::Relaxed);
            sitting.done.store(done, Ordering::Relaxed);
        }
        Ok((first, finished))
    }

    /// `reader_stop`. `None` closes whatever is open.
    pub fn close(&self, app: &AppHandle, session: Option<&str>) {
        let closed = {
            let mut now = self.0.lock();
            let this = |sitting: &Arc<Sitting>| session.is_none_or(|id| sitting.id == id);
            if now.as_ref().is_some_and(this) {
                now.take()
            } else {
                None
            }
        };
        if let Some(sitting) = closed
            && sitting.begun.load(Ordering::Relaxed)
        {
            tell(app, &sitting);
        }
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
        let read = tokio::task::spawn_blocking(move || sitting.book.read(page));
        let read = read.await.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        // It can have been locked while the page was read.
        lock.require_unlocked().map_err(|_| StatusCode::FORBIDDEN)?;
        read.map_err(|trouble| match trouble {
            Trouble::Gone => StatusCode::GONE,
            _ => StatusCode::UNPROCESSABLE_ENTITY,
        })
    }
}

fn tell(app: &AppHandle, sitting: &Sitting) {
    if let Some(series) = sitting.series_id {
        library::emit_changed(app, Mode::Manga, &[series]);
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
    series: Option<SittingSeries>,
    unit: Option<SittingUnit>,
    country: Option<String>,
    at: usize,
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
    })
}

async fn facts(db: &Db, file_id: i64) -> Result<Facts, IpcError> {
    let row = sqlx::query(
        "SELECT f.unit_to, s.id AS series_id, s.country, u.id AS unit_id, u.kind, u.number, u.title AS unit_title, \
                COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title, \
                EXISTS (SELECT 1 FROM favorites WHERE mode = 'manga' AND kind = 'series' AND ref = s.id) AS favorite, \
                CASE WHEN p.completed = 1 THEN 0 ELSE COALESCE(p.page, 0) END AS at, \
                sp.reader_mode, sp.reader_direction, sp.reader_first_alone \
         FROM files f LEFT JOIN series s ON s.id = f.series_id LEFT JOIN units u ON u.id = f.unit_id \
           LEFT JOIN progress p ON p.unit_id = u.id LEFT JOIN series_prefs sp ON sp.series_id = s.id WHERE f.id = ?1",
    )
    .bind(file_id)
    .fetch_optional(&db.reader)
    .await?
    .ok_or_else(|| IpcError::new("not_found", "that file is not in the library"))?;
    let series: Option<i64> = row.try_get("series_id")?;
    let unit: Option<i64> = row.try_get("unit_id")?;
    Ok(Facts {
        series: match series {
            Some(id) => Some(SittingSeries {
                id,
                title: row.try_get("title")?,
                favorite: row.try_get("favorite")?,
            }),
            None => None,
        },
        unit: match unit {
            Some(id) => Some(SittingUnit {
                id,
                kind: row.try_get("kind")?,
                number: row.try_get("number")?,
                to: row.try_get("unit_to")?,
                title: row.try_get("unit_title")?,
            }),
            None => None,
        },
        country: row.try_get("country")?,
        at: usize::try_from(row.try_get::<i64, _>("at")?).unwrap_or(0),
        look: look_of(&row)?,
    })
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
    unit_to: Option<f64>,
    /// The last chapter that the file says it has.
    last_inside: Option<f64>,
}

/// The same copy of each as the Library: the oldest one that was not replaced.
async fn shelf(db: &Db, series_id: i64) -> Result<Vec<OnShelf>, IpcError> {
    let rows = sqlx::query_as(
        "SELECT u.kind, u.number, CAST(u.volume AS REAL) AS volume, u.title, \
                COALESCE(p.completed, 0) OR u.id IN (SELECT unit_id FROM skipped) AS settled, \
                u.id IN (SELECT unit_id FROM skipped) AS skipped, f.id AS file_id, f.unit_to, \
                CAST((SELECT MAX(value) FROM json_each(f.inside, '$.chapters')) AS REAL) AS last_inside \
         FROM units u LEFT JOIN progress p ON p.unit_id = u.id \
           LEFT JOIN files f ON f.id = (SELECT MIN(id) FROM files WHERE unit_id = u.id AND missing_at IS NULL AND superseded_by IS NULL) \
         WHERE u.series_id = ?1 ORDER BY u.kind, u.number",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows)
}

fn beside(shelf: &[OnShelf], here: &SittingUnit, file_id: i64) -> (Option<Beside>, Option<Beside>) {
    let held = |one: &&OnShelf| one.file_id.is_some_and(|id| id != file_id);
    let of = |kind: &'static str| shelf.iter().filter(move |one| one.kind == kind);
    let of_same = || shelf.iter().filter(|one| one.kind == here.kind);
    let as_beside = |one: &OnShelf, missing| {
        one.file_id.map(|file_id| Beside {
            file_id,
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
        .filter(|one| one.kind == "volume" && one.file_id.is_some())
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
    db.execute(
        Priority::User,
        sqlx::query(
            "INSERT INTO series_prefs (series_id, reader_mode, reader_direction, reader_first_alone, updated_at) VALUES (?1, ?3, ?5, ?7, ?8) \
             ON CONFLICT (series_id) DO UPDATE SET \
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
        .bind(now_ms()),
    )
    .await?;
    let row = sqlx::query(
        "SELECT reader_mode, reader_direction, reader_first_alone FROM series_prefs WHERE series_id = ?1",
    )
    .bind(series_id)
    .fetch_one(&db.reader)
    .await?;
    Ok(look_of(&row)?)
}

#[cfg(test)]
mod tests;
