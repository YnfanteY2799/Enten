//! `library_list`: the whole library of a mode, with how far along each series is.

use std::collections::HashMap;
use std::ops::Range;
use std::sync::{Arc, LazyLock};

use serde::{Deserialize, Serialize};
use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};
use tokio::sync::{Mutex, watch};

use super::categories::{self, InCategory};
use super::media;
use super::merging::landed;
use super::placing::{self, Guest};
use crate::clock::now_ms;
use crate::db::{Db, json_ids};
use crate::error::IpcError;
use crate::series::covers::{cover_color_sql, cover_sql};
use crate::series::parts::Rules;
use crate::series::pictures::{banner_sql, tracker_cover_sql};
use crate::settings::Mode;
use crate::trackers::ids::{Ids, anilist_id_sql, ids_sql};
use crate::trackers::{Main, SeriesRef};

/// AniList only says when the next episode airs. The one before it aired a week earlier.
const WEEK_MS: i64 = 7 * 24 * 60 * 60 * 1000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ListStatus {
    Current,
    Planning,
    Completed,
    Paused,
    Dropped,
    Repeating,
}

impl ListStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Current => "current",
            Self::Planning => "planning",
            Self::Completed => "completed",
            Self::Paused => "paused",
            Self::Dropped => "dropped",
            Self::Repeating => "repeating",
        }
    }
}

/// `LibraryItem` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryItem {
    pub series_id: i64,
    pub series_ref: Option<SeriesRef>,
    pub mode: Mode,
    pub title: String,
    pub title_romaji: String,
    pub title_native: Option<String>,
    /// The title the user gave it, which is what `title` is then.
    pub title_user: Option<String>,
    pub title_english: Option<String>,
    /// The user's own, else AniList's.
    pub cover: Option<String>,
    pub anilist_cover: Option<String>,
    pub cover_color: Option<String>,
    pub banner: Option<String>,
    pub format: Option<String>,
    pub year: Option<i64>,
    /// AniList's word: `WINTER`, `SPRING` …
    pub season: Option<String>,
    /// Who made it: the studio of an anime, the author of a manga.
    pub studio: Option<String>,
    /// AniList's, out of 100. `None` until it was asked for.
    pub average_score: Option<i64>,
    /// How long an episode is.
    pub minutes: Option<i64>,
    pub genres: Vec<String>,
    pub tags: Vec<String>,
    /// AniList's status.
    pub airing: Option<String>,
    pub status: String,
    pub score: Option<f64>,
    pub favorite: Option<i64>,
    pub plan: Option<Plan>,
    pub total_units: Option<i64>,
    /// What it is counted in: episodes, chapters or volumes.
    pub counted: &'static str,
    /// The numbers left out between the first and the last one that is here or done (D-93). None of a series that was dropped.
    pub gaps: Vec<i64>,
    /// How many of the ones that are counted are out, as far as Enten knows them.
    pub out: u32,
    pub done: u32,
    pub on_disk: u32,
    /// On disk and not watched or read.
    pub waiting: u32,
    /// Filler and recaps that are passed over, and not begun (`filler.rs`). They are in none of `next`, `gaps` and `waiting`.
    pub skipped: u32,
    pub bytes: i64,
    pub next: Option<NextUnit>,
    /// How many can be watched or read one after another from `next` on.
    pub ready: u32,
    pub next_airing: Option<Airing>,
    pub last_aired_at: Option<i64>,
    pub last_activity_at: Option<i64>,
    pub added_at: i64,
    pub started_at: Option<i64>,
    pub completed_at: Option<i64>,
    /// The day the user wants to be done by.
    pub finish_by: Option<i64>,
    /// The user's private note.
    pub note: Option<String>,
    /// How often it was seen again to the end.
    pub repeats: i64,
    /// It is being seen again since then.
    pub again_since: Option<i64>,
    /// The user keeps it out of the card of its story.
    pub apart: bool,
    /// What is shared of it now, or was when sharing was paused. The last one started first.
    pub shares: Vec<Share>,
    /// What most of its videos are (D-93): `1080p`, `dual` …
    pub marks: Vec<&'static str>,
    /// The categories it is in, in the order of the tabs.
    pub categories: Vec<InCategory>,
}

/// A torrent that shares files of a series from the library.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Share {
    pub torrent_id: i64,
    pub name: String,
    pub paused: bool,
    /// Made with *Share* from a file here, not the torrent that brought it.
    pub made: bool,
    /// The library files in it.
    pub file_ids: Vec<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Plan {
    pub position: i64,
    pub starred: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Airing {
    pub at: i64,
    pub unit: f64,
    /// Worked out, not said by anyone.
    pub about: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NextUnit {
    pub unit_id: i64,
    pub kind: String,
    pub number: f64,
    pub title: Option<String>,
    pub file_id: Option<i64>,
    pub fraction: f64,
    pub position_s: Option<f64>,
    pub duration_s: Option<i64>,
    /// Another series that goes in this place (`placing.rs`).
    pub of: Option<Guest>,
}

/// What has come out of a series, from what AniList says about it.
pub(super) struct Released {
    now: i64,
    ended: bool,
    announced: bool,
    next: Option<(i64, f64)>,
    /// The last one whose date has passed.
    dated: Option<f64>,
}

impl Released {
    /// `dates` are the numbers and dates of the episodes or chapters.
    pub fn new(
        status: Option<&str>,
        next: Option<(i64, f64)>,
        dates: impl Iterator<Item = (f64, i64)>,
        now: i64,
    ) -> Self {
        Self {
            now,
            ended: matches!(status, Some("FINISHED" | "CANCELLED")),
            announced: status == Some("NOT_YET_RELEASED"),
            next,
            dated: dates
                .filter(|(_, at)| *at <= now)
                .map(|(number, _)| number)
                .reduce(f64::max),
        }
    }

    /// Whether a unit is out. One that nothing is known about counts as out: better to offer a search that finds
    /// nothing than to hide it.
    pub fn has(&self, kind: &str, number: f64, aired_at: Option<i64>) -> bool {
        if let Some(at) = aired_at {
            return at <= self.now;
        }
        if self.ended {
            return true;
        }
        if kind == "volume" || kind == "special" {
            return !self.announced;
        }
        match (self.next, self.dated) {
            (Some((at, next)), _) => number < next || (number == next && at <= self.now),
            (None, Some(dated)) => number <= dated,
            (None, None) => !self.announced,
        }
    }
}

/// The kind a series is counted in. A manga is counted in volumes when it only has those, or when the user keeps
/// volumes and no chapters. Specials are never part of the count.
pub(super) fn counted_kind<'a>(
    mode: Mode,
    units: impl Iterator<Item = (&'a str, bool)> + Clone,
) -> &'static str {
    if mode == Mode::Anime {
        return "episode";
    }
    let any = |kind: &str, used: bool| {
        units
            .clone()
            .any(|(one, uses)| one == kind && (uses || !used))
    };
    let volumes = any("volume", false) && !any("chapter", false)
        || any("volume", true) && !any("chapter", true);
    if volumes { "volume" } else { "chapter" }
}

/// One episode, chapter or volume with what was seen of it.
#[cfg_attr(test, derive(Debug, PartialEq))]
struct Unit {
    id: i64,
    kind: String,
    number: f64,
    /// The volume a chapter is in, when that is known.
    volume: Option<f64>,
    title: Option<String>,
    duration_s: Option<i64>,
    aired_at: Option<i64>,
    /// How far one that is not done was seen. Of one that is done it is 0, and `position_s` is `None`: both are only
    /// asked of one that was begun or is next, and neither is ever done.
    fraction: f64,
    completed: bool,
    position_s: Option<f64>,
    touched_at: Option<i64>,
    file: Option<i64>,
    /// The last unit in the same file, for "E01-E02".
    file_to: Option<f64>,
    /// Filler or a recap that is passed over. Not one that was begun.
    skipped: bool,
}

// SQLite plans a statement before it knows `?2`, so `(?2 IS NULL OR s.id = ?2)` reads every row to find one. Each
// statement below is written twice instead: for the whole library, and for one series.

/// The series of the library, or the one that `$which` says.
macro_rules! series_sql {
    ($which:literal) => {
        concat!(
            "SELECT s.id, ",
            ids_sql!("s"),
            " AS ids, COALESCE(json_extract(s.metadata_json, '$.about'), 0) = 1 AS about, s.mode, \
                    COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title, \
                    s.title_romaji, s.title_native, NULLIF(s.title_user, '') AS title_user, NULLIF(s.title_english, '') AS title_english, ",
            tracker_cover_sql!(),
            " AS anilist_cover, ",
            cover_sql!(),
            " AS cover_url, ",
            cover_color_sql!(),
            " AS cover_color, ",
            banner_sql!(),
            " AS banner_url, s.format, s.season_year, s.season, s.status, \
                    s.total_units, s.total_volumes, s.next_airing_at, s.next_airing_unit, \
                    json_extract(s.metadata_json, '$.genres') AS genres, \
                    CASE s.mode WHEN 'manga' THEN COALESCE(json_extract(s.metadata_json, '$.detail.author'), json_extract(s.metadata_json, '$.facts.author')) \
                        ELSE json_extract(s.metadata_json, '$.studio') END AS studio, \
                    COALESCE(json_extract(s.metadata_json, '$.detail.score'), json_extract(s.metadata_json, '$.facts.score')) AS average_score, \
                    li.list_status, li.score, li.tags, li.on_disk_bytes, li.added_at, li.started_at, li.completed_at, li.finish_by, li.note, li.repeat_count, \
                    (SELECT r.started_at FROM rewatches r WHERE r.series_id = s.id AND r.finished_at IS NULL) AS again_since, \
                    EXISTS (SELECT 1 FROM franchise_prefs fp WHERE fp.anilist_id = ",
            anilist_id_sql!("s"),
            " AND fp.apart = 1) AS apart, \
                    (SELECT f.position FROM favorites f WHERE f.mode = s.mode AND f.kind = 'series' AND f.ref = s.id) AS favorite, \
                    po.position AS plan_position, po.starred, \
                    (SELECT MAX(h.at) FROM history h WHERE h.series_id = s.id AND h.deleted_at IS NULL AND h.event IN ('started','completed')) AS seen_at \
             FROM library_items li JOIN series s ON s.id = li.series_id LEFT JOIN plan_order po ON po.series_id = s.id \
             WHERE li.deleted_at IS NULL AND (?1 IS NULL OR s.mode = ?1) AND ",
            $which,
            " \
               AND NOT (?3 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND (?2 IS NOT NULL OR s.id NOT IN (SELECT series_id FROM veiled)) \
             ORDER BY title COLLATE NOCASE, s.id",
        )
    };
}

/// Their units: one row for each series, with its id and a JSON list that has a list for each unit, in the order of the
/// fields of `Packed`.
///
/// To hand over a row for each episode and chapter costs more than to find them, so a series comes as one value. JSON
/// keeps a whole number as it is and no other, so a number that is not whole is left out of it, and so is what was seen
/// of a unit that was begun. `hard` marks those units, and `HARD_SQL` reads them again.
macro_rules! units_sql {
    ($which:literal) => {
        concat!(
            "SELECT series_id, json_group_array(json_array(id, kind, number, volume, title, duration_s, aired_at, completed, \
                    updated_at, file_id, unit_to, skipped, hard)) \
             FROM (SELECT u.id, u.series_id, u.kind, \
                     CASE WHEN u.number = CAST(u.number AS INTEGER) THEN CAST(u.number AS INTEGER) END AS number, \
                     u.volume, u.title, u.duration_s, u.aired_at, COALESCE(p.completed, 0) <> 0 AS completed, p.updated_at, \
                     MIN(f.id) AS file_id, \
                     CASE WHEN MAX(f.unit_to) = CAST(MAX(f.unit_to) AS INTEGER) THEN CAST(MAX(f.unit_to) AS INTEGER) END AS unit_to, \
                     COALESCE(p.fraction, 0) = 0 AND COALESCE(p.completed, 0) = 0 AND u.id IN (SELECT unit_id FROM skipped) AS skipped, \
                     u.number <> CAST(u.number AS INTEGER) OR COALESCE(MAX(f.unit_to) <> CAST(MAX(f.unit_to) AS INTEGER), 0) \
                       OR (COALESCE(p.completed, 0) = 0 AND (COALESCE(p.fraction, 0) <> 0 OR p.position_s IS NOT NULL)) AS hard \
                   FROM library_items li JOIN series s ON s.id = li.series_id JOIN units u ON u.series_id = s.id \
                   LEFT JOIN progress p ON p.unit_id = u.id \
                   LEFT JOIN files f ON f.unit_id = u.id AND f.missing_at IS NULL AND f.superseded_by IS NULL \
                   WHERE li.deleted_at IS NULL AND (?1 IS NULL OR s.mode = ?1) AND ",
            $which,
            " \
                   GROUP BY u.series_id, u.kind, u.number ORDER BY u.series_id, u.kind, u.number) \
             GROUP BY series_id"
        )
    };
}

/// The units that `units_sql` marks as hard, with the numbers that JSON would not keep as they are.
const HARD_SQL: &str = "SELECT u.id, u.number, p.fraction, p.position_s, \
            (SELECT MAX(f.unit_to) FROM files f WHERE f.unit_id = u.id AND f.missing_at IS NULL AND f.superseded_by IS NULL) AS unit_to \
     FROM units u LEFT JOIN progress p ON p.unit_id = u.id WHERE u.id IN (SELECT value FROM json_each(?1))";

/// A unit the way `units_sql` packs it.
#[derive(Deserialize)]
struct Packed {
    id: i64,
    kind: String,
    /// `None` when it is not a whole number.
    number: Option<i64>,
    volume: Option<i64>,
    title: Option<String>,
    duration_s: Option<i64>,
    aired_at: Option<i64>,
    completed: i64,
    touched_at: Option<i64>,
    file: Option<i64>,
    /// `None` also when it is not a whole number.
    file_to: Option<i64>,
    skipped: i64,
    hard: i64,
}

/// What `HARD_SQL` says of a unit.
struct Exact {
    number: f64,
    fraction: Option<f64>,
    position_s: Option<f64>,
    file_to: Option<f64>,
}

/// What is shared of them. The same rule as `is_shared` in the engine.
macro_rules! shared_sql {
    ($which:literal) => {
        concat!(
            "SELECT f.series_id, t.id, t.name, t.state = 'paused', held.made OR f.torrent_id IS NULL, f.id \
             FROM (SELECT torrent_file_id, id AS file_id, 0 AS made FROM files WHERE torrent_file_id IS NOT NULL \
                   UNION ALL SELECT torrent_file_id, file_id, 1 FROM shared_files) held JOIN files f ON f.id = held.file_id \
             JOIN torrent_files tf ON tf.id = held.torrent_file_id JOIN torrents t ON t.id = tf.torrent_id \
             JOIN series s ON s.id = f.series_id \
             WHERE f.missing_at IS NULL AND (t.state = 'seeding' OR (t.state = 'paused' AND t.completed_at IS NOT NULL)) \
               AND (?1 IS NULL OR s.mode = ?1) AND ",
            $which,
            " \
             ORDER BY t.id DESC, tf.index_in_torrent"
        )
    };
}

/// What was read last of one library, with the writes that came after it.
struct Kept {
    seen: watch::Receiver<u64>,
    mode: Mode,
    hide18: bool,
    /// While the clock is in here, it changes nothing in the answer.
    holds: Range<i64>,
    items: Arc<[LibraryItem]>,
}

/// The whole library of `mode`, by title. `hide18` leaves adult series out.
pub(super) async fn list(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<LibraryItem>, IpcError> {
    Ok(kept(db, mode, hide18).await?.to_vec())
}

/// The page asks for the library again each time it is opened, and reading it goes through every episode and chapter.
/// So the answer stays until something is written or one of its dates comes, and whoever asks meanwhile waits here
/// for it.
async fn kept(db: &Db, mode: Mode, hide18: bool) -> Result<Arc<[LibraryItem]>, IpcError> {
    static KEPT: LazyLock<Mutex<Vec<Kept>>> = LazyLock::new(Mutex::default);
    let mut kept = KEPT.lock().await;
    // Before the read: a write that lands in between is then one it has not seen.
    let seen = db.written();
    let now = now_ms();
    // A database that was closed, what is not true any more, and a clock that was set back.
    kept.retain(|one| matches!(one.seen.has_changed(), Ok(false)) && one.holds.contains(&now));
    let same =
        |one: &&Kept| one.mode == mode && one.hide18 == hide18 && one.seen.same_channel(&seen);
    if let Some(one) = kept.iter().find(same) {
        return Ok(Arc::clone(&one.items));
    }
    let (items, holds) = read(db, Some(mode), None, hide18).await?;
    let items: Arc<[LibraryItem]> = items.into();
    kept.push(Kept {
        seen,
        mode,
        hide18,
        holds,
        items: Arc::clone(&items),
    });
    Ok(items)
}

/// One series of the library.
pub(super) async fn one(db: &Db, series_id: i64) -> Result<Option<LibraryItem>, IpcError> {
    Ok(read(db, None, Some(series_id), false).await?.0.pop())
}

/// `until` is the next date that changes an answer by itself. `at` may be that date when it has not come yet.
fn sooner(until: &mut i64, at: Option<i64>, now: i64) {
    if let Some(at) = at.filter(|&at| at > now) {
        *until = (*until).min(at);
    }
}

/// The answer, and the time it is the answer for: from now to the next date in it that has not come.
async fn read(
    db: &Db,
    mode: Option<Mode>,
    only: Option<i64>,
    hide18: bool,
) -> Result<(Vec<LibraryItem>, Range<i64>), IpcError> {
    // One transaction, so that a file that lands in between is in both answers or in none.
    let mut tx = db.reader.begin().await?;
    let mode = mode.map(Mode::as_str);
    let rows = sqlx::query(match only {
        Some(_) => series_sql!("s.id = ?2"),
        None => series_sql!("?2 IS NULL"),
    })
    .bind(mode)
    .bind(only)
    .bind(hide18)
    .fetch_all(&mut *tx)
    .await?;
    let units = sqlx::query(match only {
        Some(_) => units_sql!("s.id = ?2"),
        None => units_sql!("?2 IS NULL"),
    })
    .bind(mode)
    .bind(only)
    .fetch_all(&mut *tx)
    .await?;
    let main = db.main();
    let mut by_series = unpacked(&mut tx, &units, main).await?;
    let shared: Vec<(i64, i64, String, bool, bool, i64)> = sqlx::query_as(match only {
        Some(_) => shared_sql!("s.id = ?2"),
        None => shared_sql!("?2 IS NULL"),
    })
    .bind(mode)
    .bind(only)
    .fetch_all(&mut *tx)
    .await?;
    let mut categories = categories::by_series(&mut tx, mode, only).await?;
    let mut marks = media::marks_by_series(&mut tx, only).await?;
    let coming: Vec<(i64, String)> = sqlx::query_as(
        "SELECT t.series_id, t.name FROM torrents t JOIN series s ON s.id = t.series_id \
         WHERE t.state IN ('metadata', 'queued', 'downloading', 'scanning', 'paused') AND t.completed_at IS NULL \
           AND (?1 IS NULL OR s.mode = ?1) AND (?2 IS NULL OR s.id = ?2)",
    )
    .bind(mode)
    .bind(only)
    .fetch_all(&mut *tx)
    .await?;
    let rules = Rules::read(&mut tx).await?;
    let mut waiting = placing::waiting(&mut tx, only, hide18).await?;
    tx.commit().await?;

    let now = now_ms();
    // Trap: every date that `item` holds against `now` has to be named here too, or the list is kept past it.
    let mut until = i64::MAX;
    for unit in by_series.values().flatten() {
        sooner(&mut until, unit.aired_at, now);
    }
    let mut shares = shares_by_series(shared);
    let items = rows
        .iter()
        .map(|row| {
            let id: i64 = row.try_get("id")?;
            let next_at: Option<i64> = row.try_get("next_airing_at")?;
            sooner(&mut until, next_at, now);
            sooner(&mut until, next_at.map(|at| at - WEEK_MS), now);
            let units = by_series.remove(&id).unwrap_or_default();
            let behind = units
                .iter()
                .filter(|unit| (unit.completed || unit.skipped) && unit.kind != "special")
                .map(|unit| (unit.kind.clone(), unit.number, unit.completed))
                .collect::<Vec<_>>();
            let mut item = item(row, units, now, main)?;
            // What is in the middle goes on first.
            if item.next.as_ref().is_none_or(|next| next.fraction == 0.0)
                && let Some(waiting) = waiting.remove(&id)
            {
                let last = passed(
                    behind
                        .iter()
                        .filter(|(kind, ..)| *kind == item.counted)
                        .map(|(_, number, done)| (*number, *done)),
                );
                if let Some(next) = placing::turn(waiting, last) {
                    item.ready = 1;
                    item.next = Some(next);
                }
            }
            item.shares = shares.remove(&id).unwrap_or_default();
            item.categories = categories.remove(&id).unwrap_or_default();
            item.marks = marks.remove(&id).unwrap_or_default();
            if !item.gaps.is_empty() {
                leave_coming(&mut item, &rules, &coming);
            }
            Ok(item)
        })
        .collect::<Result<Vec<_>, IpcError>>()?;
    Ok((items, now..until))
}

/// What is being downloaded is not missing any more.
fn leave_coming(item: &mut LibraryItem, rules: &Rules, coming: &[(i64, String)]) {
    for (series, name) in coming {
        let Some(unit) = super::detail::named(item.mode, name) else {
            continue;
        };
        let (series, Some(unit)) = landed(rules, *series, Some(unit)) else {
            continue;
        };
        if series == item.series_id && unit.kind.as_str() == item.counted {
            let (from, to) = (unit.number, unit.to.unwrap_or(unit.number));
            item.gaps
                .retain(|&number| !(from..=to).contains(&(number as f64)));
        }
    }
}

/// Rows of one torrent follow each other.
fn shares_by_series(rows: Vec<(i64, i64, String, bool, bool, i64)>) -> HashMap<i64, Vec<Share>> {
    let mut out: HashMap<i64, Vec<Share>> = HashMap::new();
    for (series_id, torrent_id, name, paused, made, file_id) in rows {
        let shares = out.entry(series_id).or_default();
        match shares.last_mut().filter(|one| one.torrent_id == torrent_id) {
            Some(share) => share.file_ids.push(file_id),
            None => shares.push(Share {
                torrent_id,
                name,
                paused,
                made,
                file_ids: vec![file_id],
            }),
        }
    }
    out
}

/// The units of each series from the rows of `units_sql`, in the order of their kind and number.
async fn unpacked(
    conn: &mut SqliteConnection,
    rows: &[SqliteRow],
    main: Main,
) -> Result<HashMap<i64, Vec<Unit>>, sqlx::Error> {
    let mut packed: Vec<(i64, Vec<Packed>)> = Vec::with_capacity(rows.len());
    let mut hard: Vec<i64> = Vec::new();
    for row in rows {
        let units: Vec<Packed> =
            serde_json::from_str(row.try_get(1)?).map_err(|e| sqlx::Error::Decode(Box::new(e)))?;
        hard.extend(
            units
                .iter()
                .filter(|unit| unit.hard != 0)
                .map(|unit| unit.id),
        );
        packed.push((row.try_get(0)?, units));
    }
    let mut exact: HashMap<i64, Exact> = HashMap::with_capacity(hard.len());
    if !hard.is_empty() {
        let rows = sqlx::query(HARD_SQL)
            .bind(json_ids(&hard))
            .fetch_all(&mut *conn)
            .await?;
        for row in &rows {
            let unit = Exact {
                number: row.try_get("number")?,
                fraction: row.try_get("fraction")?,
                position_s: row.try_get("position_s")?,
                file_to: row.try_get("unit_to")?,
            };
            exact.insert(row.try_get("id")?, unit);
        }
    }
    packed
        .into_iter()
        .map(|(series, units)| {
            let mut units = units
                .into_iter()
                .map(|unit| unit_of(unit, &exact, main))
                .collect::<Result<Vec<_>, _>>()?;
            // The statement puts them in this order too, but a list that is put together does not have to keep it.
            units.sort_by(|a, b| a.kind.cmp(&b.kind).then(a.number.total_cmp(&b.number)));
            Ok((series, units))
        })
        .collect()
}

fn unit_of(unit: Packed, exact: &HashMap<i64, Exact>, main: Main) -> Result<Unit, sqlx::Error> {
    // Read in the same transaction, so a hard one is there, and one that is not hard has a whole number.
    let exact = match unit.hard {
        0 => None,
        _ => Some(exact.get(&unit.id).ok_or(sqlx::Error::RowNotFound)?),
    };
    let (number, file_to) = match exact {
        Some(exact) => (exact.number, exact.file_to),
        None => {
            let number = unit.number.ok_or(sqlx::Error::RowNotFound)?;
            (number as f64, unit.file_to.map(|to| to as f64))
        }
    };
    let completed = unit.completed != 0;
    let seen = exact.filter(|_| !completed);
    Ok(Unit {
        id: unit.id,
        kind: unit.kind,
        number,
        volume: unit.volume.map(|volume| volume as f64),
        title: unit.title,
        duration_s: unit.duration_s,
        // In Local no date of a tracker counts, also not one from before.
        aired_at: unit.aired_at.filter(|_| main != Main::Local),
        fraction: seen.and_then(|seen| seen.fraction).unwrap_or(0.0),
        completed,
        position_s: seen.and_then(|seen| seen.position_s),
        touched_at: unit.touched_at,
        file: unit.file,
        file_to,
        skipped: unit.skipped != 0,
    })
}

fn item(
    row: &SqliteRow,
    mut units: Vec<Unit>,
    now: i64,
    main: Main,
) -> Result<LibraryItem, sqlx::Error> {
    let mode = Mode::from_label(&row.try_get::<String, _>("mode")?);
    spread_files(&mut units);
    let touched = units.iter().filter_map(|unit| unit.touched_at).max();
    let aired = units
        .iter()
        .filter_map(|unit| unit.aired_at)
        .filter(|&at| at <= now)
        .max();

    let counted = counted_kind(
        mode,
        units.iter().map(|unit| {
            let used = unit.file.is_some() || unit.completed || unit.fraction > 0.0;
            (unit.kind.as_str(), used)
        }),
    );
    let total: Option<i64> = row.try_get(if counted == "volume" {
        "total_volumes"
    } else {
        "total_units"
    })?;
    let count = |keep: &dyn Fn(&Unit) -> bool| -> u32 {
        u32::try_from(units.iter().filter(|unit| keep(unit)).count()).unwrap_or(u32::MAX)
    };
    let shelved = |unit: &Unit| unit.kind != "special" && unit.file.is_some();
    let done = count(&|unit| unit.kind == counted && unit.completed);
    let on_disk = count(&shelved);
    let waiting = count(&|unit| shelved(unit) && !unit.completed && !unit.skipped);
    let skipped = count(&|unit| unit.kind == counted && unit.skipped);

    let ids = Ids::read(row.try_get::<Option<String>, _>("ids")?.as_deref());
    let about: bool = row.try_get("about")?;
    // In Local no date of a tracker counts, also not one from before.
    let next_at: Option<i64> = row
        .try_get::<Option<i64>, _>("next_airing_at")?
        .filter(|_| main != Main::Local);
    let next_unit: Option<f64> = row.try_get("next_airing_unit")?;
    let status: String = row.try_get("list_status")?;
    let airing: Option<String> = row.try_get("status")?;
    let released = Released::new(
        airing.as_deref(),
        next_at.zip(next_unit),
        units
            .iter()
            .filter(|unit| unit.kind == counted)
            .filter_map(|unit| Some((unit.number, unit.aired_at?))),
        now,
    );
    let out = count(&|unit| {
        unit.kind == counted
            && (unit.completed || released.has(&unit.kind, unit.number, unit.aired_at))
    });
    let plan: Option<i64> = row.try_get("plan_position")?;
    let seen: Option<i64> = row.try_get("seen_at")?;
    let at = next(&units, counted, &released);
    let gaps = if status == ListStatus::Dropped.as_str() {
        Vec::new()
    } else {
        gaps(&units, counted, &released)
    };
    Ok(LibraryItem {
        series_id: row.try_get("id")?,
        series_ref: ids.named(main).cloned(),
        mode,
        title: row.try_get("title")?,
        title_romaji: row.try_get("title_romaji")?,
        title_native: row.try_get("title_native")?,
        title_user: row.try_get("title_user")?,
        title_english: row.try_get("title_english")?,
        cover: row.try_get("cover_url")?,
        anilist_cover: row.try_get("anilist_cover")?,
        cover_color: row.try_get("cover_color")?,
        banner: row.try_get("banner_url")?,
        format: row.try_get("format")?,
        year: row.try_get("season_year")?,
        season: row.try_get("season")?,
        studio: row.try_get("studio")?,
        average_score: row.try_get("average_score")?,
        minutes: minutes(&units, counted),
        genres: words(row.try_get("genres")?),
        tags: words(row.try_get("tags")?),
        airing,
        score: row.try_get("score")?,
        favorite: row.try_get("favorite")?,
        plan: plan
            .filter(|_| status == ListStatus::Planning.as_str())
            .map(|position| {
                Ok::<_, sqlx::Error>(Plan {
                    position,
                    starred: row.try_get("starred")?,
                })
            })
            .transpose()?,
        status,
        total_units: total.filter(|&total| total > 0),
        counted,
        gaps,
        out,
        done,
        on_disk,
        waiting,
        skipped,
        bytes: row.try_get("on_disk_bytes")?,
        next_airing: next_at
            .zip(next_unit)
            .filter(|(at, _)| *at > now)
            .map(|(at, unit)| Airing { at, unit, about }),
        last_aired_at: aired.or_else(|| before(next_at?, next_unit, now)),
        last_activity_at: touched.max(seen),
        added_at: row.try_get("added_at")?,
        started_at: row.try_get("started_at")?,
        completed_at: row.try_get("completed_at")?,
        finish_by: row.try_get("finish_by")?,
        note: row.try_get("note")?,
        repeats: row.try_get("repeat_count")?,
        again_since: row.try_get("again_since")?,
        apart: row.try_get("apart")?,
        ready: at.map_or(0, |at| ready(&units[at..])),
        next: at
            .and_then(|at| units.into_iter().nth(at))
            .map(next_unit_of),
        shares: Vec::new(),
        marks: Vec::new(),
        categories: Vec::new(),
    })
}

/// How long an episode is, in whole minutes: the middle one, so a long first episode does not count for the rest.
fn minutes(units: &[Unit], counted: &str) -> Option<i64> {
    let mut lengths: Vec<i64> = units
        .iter()
        .filter(|unit| unit.kind == counted)
        .filter_map(|unit| unit.duration_s)
        .collect();
    lengths.sort_unstable();
    let middle = lengths.get(lengths.len() / 2)?;
    Some(((middle + 30) / 60).max(1))
}

/// When the last episode aired, from the date AniList gave for the next one. That date may have passed since.
fn before(next_at: i64, unit: Option<f64>, now: i64) -> Option<i64> {
    if next_at <= now {
        return Some(next_at);
    }
    unit.filter(|&unit| unit > 1.0)
        .map(|_| next_at - WEEK_MS)
        .filter(|&at| at <= now)
}

/// A file with several units is only linked to the first. The others are on disk too.
fn spread_files(units: &mut [Unit]) {
    let spans: Vec<(String, f64, f64, i64)> = units
        .iter()
        .filter_map(|unit| Some((unit.kind.clone(), unit.number, unit.file_to?, unit.file?)))
        .collect();
    for (kind, from, to, file) in spans {
        for unit in units.iter_mut() {
            if unit.file.is_none() && unit.kind == kind && unit.number > from && unit.number <= to {
                unit.file = Some(file);
            }
        }
    }
}

/// The whole numbers that are out and neither here nor done, between the first and the last one that is. What comes after
/// the last one is just not there yet, and what comes before the first one was never wanted.
fn gaps(units: &[Unit], counted: &str, released: &Released) -> Vec<i64> {
    let volumes: Vec<f64> = units
        .iter()
        .filter(|unit| unit.kind == "volume" && unit.file.is_some())
        .map(|unit| unit.number)
        .collect();
    // Which chapters a volume has is not always known. One that may be in a volume that is here is not missing.
    let bound = |unit: &Unit| {
        counted == "chapter"
            && match unit.volume {
                Some(volume) => volumes.contains(&volume),
                None => !volumes.is_empty(),
            }
    };
    let held = |unit: &Unit| unit.file.is_some() || unit.completed;
    let main: Vec<&Unit> = units
        .iter()
        .filter(|unit| unit.kind == counted && unit.number.fract() == 0.0)
        .collect();
    let first = main.iter().position(|unit| held(unit));
    let last = main.iter().rposition(|unit| held(unit));
    let Some((first, last)) = first.zip(last) else {
        return Vec::new();
    };
    main[first..=last]
        .iter()
        .filter(|unit| {
            !held(unit)
                && !unit.skipped
                && !bound(unit)
                && released.has(&unit.kind, unit.number, unit.aired_at)
        })
        .map(|unit| unit.number as i64)
        .collect()
}

/// Which one *Play* opens: the unit in progress, the last touched one first, else the first that is out and not done.
fn next(units: &[Unit], counted: &str, released: &Released) -> Option<usize> {
    let begun = |unit: &Unit| !unit.completed && unit.fraction > 0.0;
    units
        .iter()
        .enumerate()
        .filter(|(_, unit)| begun(unit))
        .max_by_key(|(_, unit)| unit.touched_at)
        .or_else(|| {
            units.iter().enumerate().find(|(_, unit)| {
                unit.kind == counted
                    && !unit.completed
                    && !unit.skipped
                    && (unit.file.is_some() || released.has(&unit.kind, unit.number, unit.aired_at))
            })
        })
        .map(|(at, _)| at)
}

/// How many from the first one on are here and not done. It ends where a number is left out, so that the last one is
/// always the first one plus the rest.
fn ready(units: &[Unit]) -> u32 {
    let Some(first) = units.first() else {
        return 0;
    };
    (0u32..)
        .zip(units)
        .take_while(|(step, unit)| {
            unit.kind == first.kind
                && unit.number == first.number + f64::from(*step)
                && !unit.completed
                && unit.file.is_some()
        })
        .fold(0, |count, _| count + 1)
}

/// The last number that is done, and past it the ones that are passed over: `(number, done)` in order.
pub(crate) fn passed(behind: impl Iterator<Item = (f64, bool)>) -> f64 {
    let (mut last, mut over) = (0.0_f64, Vec::new());
    for (number, done) in behind {
        if done {
            last = last.max(number);
        } else {
            over.push(number);
        }
    }
    for number in over {
        if number > last && number <= last.floor() + 1.0 {
            last = number;
        }
    }
    last
}

fn next_unit_of(unit: Unit) -> NextUnit {
    NextUnit {
        unit_id: unit.id,
        kind: unit.kind,
        number: unit.number,
        title: unit.title,
        file_id: unit.file,
        fraction: unit.fraction,
        position_s: unit.position_s,
        duration_s: unit.duration_s,
        of: None,
    }
}

pub(super) fn words(raw: Option<String>) -> Vec<String> {
    raw.and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, Priority};

    async fn library(sql: &'static [&'static str]) -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(Priority::User, move |conn| {
            Box::pin(async move {
                for one in sql {
                    sqlx::query(*one).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        (dir, db)
    }

    /// The units the way they were read before they came packed: a row for each, and every number as it is.
    async fn unit_rows(db: &Db, only: Option<i64>) -> HashMap<i64, Vec<Unit>> {
        let rows = sqlx::query(
            "SELECT u.id, u.series_id, u.kind, u.number, CAST(u.volume AS REAL) AS volume, u.title, u.duration_s, u.aired_at, \
                    p.fraction, p.completed, p.position_s, p.updated_at, f.file_id, f.unit_to, \
                    COALESCE(p.fraction, 0) = 0 AND COALESCE(p.completed, 0) = 0 AND u.id IN (SELECT unit_id FROM skipped) AS skipped \
             FROM library_items li JOIN series s ON s.id = li.series_id JOIN units u ON u.series_id = s.id \
             LEFT JOIN progress p ON p.unit_id = u.id \
             LEFT JOIN (SELECT unit_id, MIN(id) AS file_id, MAX(unit_to) AS unit_to FROM files \
                        WHERE unit_id IS NOT NULL AND missing_at IS NULL AND superseded_by IS NULL GROUP BY unit_id) f ON f.unit_id = u.id \
             WHERE li.deleted_at IS NULL AND (?1 IS NULL OR s.id = ?1) \
             ORDER BY u.series_id, u.kind, u.number",
        )
        .bind(only)
        .fetch_all(&db.reader)
        .await
        .unwrap();
        let mut out: HashMap<i64, Vec<Unit>> = HashMap::new();
        for row in &rows {
            let completed = row.get::<Option<bool>, _>("completed").unwrap_or(false);
            let unit = Unit {
                id: row.get("id"),
                kind: row.get("kind"),
                number: row.get("number"),
                volume: row.get("volume"),
                title: row.get("title"),
                duration_s: row.get("duration_s"),
                aired_at: row.get("aired_at"),
                // Of one that is done, what was seen of it is left out.
                fraction: match completed {
                    true => 0.0,
                    false => row.get::<Option<f64>, _>("fraction").unwrap_or(0.0),
                },
                completed,
                position_s: row
                    .get::<Option<f64>, _>("position_s")
                    .filter(|_| !completed),
                touched_at: row.get("updated_at"),
                file: row.get("file_id"),
                file_to: row.get("unit_to"),
                skipped: row.get("skipped"),
            };
            out.entry(row.get("series_id")).or_default().push(unit);
        }
        out
    }

    async fn unit_lists(db: &Db, only: Option<i64>) -> HashMap<i64, Vec<Unit>> {
        let mut conn = db.reader.acquire().await.unwrap();
        let rows = sqlx::query(match only {
            Some(_) => units_sql!("s.id = ?2"),
            None => units_sql!("?2 IS NULL"),
        })
        .bind(None::<&str>)
        .bind(only)
        .fetch_all(&mut *conn)
        .await
        .unwrap();
        unpacked(&mut conn, &rows, db.main()).await.unwrap()
    }

    #[tokio::test]
    async fn packed_units_are_the_units_with_every_number_as_it_is() {
        let (_dir, db) = library(&[
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES \
             (1, 'anime', 'Anime', 0, 0), (2, 'manga', 'Manga', 0, 0), (3, 'anime', 'Removed', 0, 0), (4, 'anime', 'Not here', 0, 0)",
            "INSERT INTO library_items (series_id, tags, on_disk_bytes, added_at, updated_at, deleted_at) VALUES \
             (1, '[]', 0, 5, 0, NULL), (2, '[]', 0, 5, 0, NULL), (3, '[]', 0, 5, 0, 7)",
            "INSERT INTO app_state (key, value, updated_at) VALUES ('filler.skip', '1', 0)",
            // Numbers that are whole, halves, and one that no short decimal says: 0.30000000000000004.
            "INSERT INTO units (id, series_id, kind, number, title, duration_s, aired_at, marker) VALUES \
             (1, 1, 'episode', 0, NULL, 1440, 5, NULL), (2, 1, 'episode', 1, 'One \"quoted\"\n\u{846c}\\', 1440, NULL, NULL), \
             (3, 1, 'episode', 2, 'Two', NULL, 9, 'filler'), (4, 1, 'episode', 2.5, NULL, 1440, NULL, 'recap'), \
             (5, 1, 'episode', 0.1 + 0.2, NULL, 1440, NULL, NULL), (6, 1, 'episode', 3, NULL, 1440, NULL, NULL), \
             (7, 1, 'episode', 4, NULL, 1440, NULL, NULL), (8, 1, 'episode', 5, NULL, 1440, NULL, NULL), \
             (9, 1, 'special', 1, 'Extra', 300, NULL, NULL), (10, 1, 'episode', 12345678901234567, NULL, NULL, NULL, NULL), \
             (20, 3, 'episode', 1, NULL, NULL, NULL, NULL), (21, 4, 'episode', 1, NULL, NULL, NULL, NULL)",
            "INSERT INTO units (id, series_id, kind, number, volume) VALUES \
             (11, 2, 'chapter', 1, 1), (12, 2, 'chapter', 10.5, 1), (13, 2, 'chapter', 11, NULL), (14, 2, 'volume', 1, NULL), \
             (15, 2, 'volume', 2, NULL), (16, 2, 'chapter', 100.1, 2)",
            // Done, begun at a third, opened and not begun, and done without having been seen to the end.
            "INSERT INTO progress (unit_id, position_s, fraction, completed, updated_at) VALUES \
             (2, 1300.123, 1, 1, 100), (4, 734.2839999999999, 1.0 / 3, 0, 300), (6, 12.5, 0, 0, 200), (7, NULL, 0, 0, 150), \
             (8, 1.0 / 7, 0.97, 1, 120), (5, NULL, 0.1 + 0.2, 0, 90), (12, NULL, 0.5, 0, 80), (14, NULL, 1, 1, 70)",
            // Two files of one unit, one that is gone, one that a better one took the place of, and files with several units.
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, unit_to, seen_at, missing_at, superseded_by) VALUES \
             (1, 'a', 1, 0, 1, 2, NULL, 0, NULL, NULL), (2, 'b', 1, 0, 1, 2, 2, 0, NULL, NULL), (3, 'c', 1, 0, 1, 3, 9, 0, 9, NULL), \
             (4, 'd', 1, 0, 1, 3, 2.5, 0, NULL, NULL), (5, 'e', 1, 0, 1, 6, 7, 0, NULL, 6), (6, 'f', 1, 0, 1, 6, 0.1 + 0.2 + 4, 0, NULL, NULL), \
             (7, 'g', 1, 0, 1, 6, 4, 0, NULL, NULL), (8, 'h', 1, 0, 2, 11, NULL, 0, NULL, NULL), (9, 'i', 1, 0, 2, 12, 11, 0, NULL, NULL), \
             (10, 'j', 1, 0, 2, 14, NULL, 0, NULL, NULL), (11, 'k', 1, 0, 1, 1, NULL, 0, NULL, NULL), (12, 'l', 1, 0, 1, 10, NULL, 0, NULL, NULL)",
        ])
        .await;
        for only in [None, Some(1), Some(2), Some(3), Some(4)] {
            let rows = unit_rows(&db, only).await;
            assert_eq!(unit_lists(&db, only).await, rows, "{only:?}");
            assert_eq!(rows.len(), only.map_or(2, |id| usize::from(id < 3)));
        }

        // The other way of reading them is not wrong in the same way: these are the numbers that were written.
        let all = unit_lists(&db, None).await;
        let unit = |id: i64| all.values().flatten().find(|unit| unit.id == id).unwrap();
        assert_eq!(unit(5).number, 0.1 + 0.2);
        assert_eq!(unit(5).fraction, 0.1 + 0.2);
        assert_eq!(unit(16).number, 100.1);
        assert_eq!(unit(10).number, 12_345_678_901_234_568.0);
        assert_eq!(
            (unit(4).fraction, unit(4).position_s),
            (1.0 / 3.0, Some(734.283_999_999_999_9))
        );
        assert_eq!((unit(6).fraction, unit(6).position_s), (0.0, Some(12.5)));
        assert_eq!(
            (unit(6).file, unit(6).file_to),
            (Some(6), Some(0.1 + 0.2 + 4.0))
        );
        assert_eq!((unit(2).file, unit(2).file_to), (Some(1), Some(2.0)));
        assert_eq!(
            (unit(3).file, unit(3).file_to, unit(3).skipped),
            (Some(4), Some(2.5), true)
        );
        assert_eq!(unit(2).title.as_deref(), Some("One \"quoted\"\n\u{846c}\\"));
        // In the order of their kind and number.
        let order = |series: i64| all[&series].iter().map(|unit| unit.id).collect::<Vec<_>>();
        assert_eq!(order(1), [1, 5, 2, 3, 4, 6, 7, 8, 10, 9]);
        assert_eq!(order(2), [11, 12, 13, 16, 14, 15]);
    }

    #[tokio::test]
    async fn the_list_is_kept_until_something_is_written() {
        let (_dir, db) = library(&[
            "INSERT INTO series (id, mode, title_romaji, metadata_json, created_at, updated_at) VALUES \
             (1, 'anime', 'One', NULL, 0, 0), (2, 'anime', 'Adult', '{\"adult\":true}', 0, 0)",
            "INSERT INTO library_items (series_id, tags, on_disk_bytes, added_at, updated_at) VALUES \
             (1, '[]', 0, 5, 0), (2, '[]', 0, 5, 0)",
        ])
        .await;
        let first = kept(&db, Mode::Anime, true).await.unwrap();
        assert_eq!(first.len(), 1);
        // Nothing was written since: the same answer, and not read again.
        let again = kept(&db, Mode::Anime, true).await.unwrap();
        assert!(Arc::ptr_eq(&first, &again));
        assert_eq!(kept(&db, Mode::Anime, false).await.unwrap().len(), 2);
        assert!(kept(&db, Mode::Manga, true).await.unwrap().is_empty());

        let gone = sqlx::query("UPDATE library_items SET deleted_at = 1 WHERE series_id = 1");
        db.execute(Priority::User, gone).await.unwrap();
        assert!(kept(&db, Mode::Anime, true).await.unwrap().is_empty());
        assert_eq!(list(&db, Mode::Anime, false).await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn the_list_holds_until_the_next_date_in_it() {
        let (_dir, db) = library(&[
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'One', 0, 0)",
            "INSERT INTO library_items (series_id, tags, on_disk_bytes, added_at, updated_at) VALUES (1, '[]', 0, 5, 0)",
            "INSERT INTO units (id, series_id, kind, number, aired_at) VALUES (1, 1, 'episode', 1, 5), (2, 1, 'episode', 2, NULL)",
        ])
        .await;
        async fn holds(db: &Db) -> Range<i64> {
            read(db, Some(Mode::Anime), None, false).await.unwrap().1
        }
        async fn set(db: &Db, sql: &'static str, at: i64) {
            let query = sqlx::query(sql).bind(at);
            db.execute(Priority::User, query).await.unwrap();
        }
        // The only date in it has passed: the clock changes nothing any more.
        let before = now_ms();
        let first = holds(&db).await;
        assert!((before..=now_ms()).contains(&first.start));
        assert_eq!(first.end, i64::MAX);

        // The next episode airs in two weeks, so the one before it airs in one.
        let soon = now_ms() + 2 * WEEK_MS;
        let next = "UPDATE series SET next_airing_at = ?1, next_airing_unit = 4 WHERE id = 1";
        set(&db, next, soon).await;
        assert_eq!(holds(&db).await.end, soon - WEEK_MS);
        // The date of an episode comes before that.
        let tomorrow = now_ms() + WEEK_MS / 7;
        set(&db, "UPDATE units SET aired_at = ?1 WHERE id = 2", tomorrow).await;
        assert_eq!(holds(&db).await.end, tomorrow);
        // Within a week of it, the date of the next one is the one left.
        set(&db, "UPDATE units SET aired_at = ?1 WHERE id = 2", 7).await;
        set(&db, next, tomorrow).await;
        assert_eq!(holds(&db).await.end, tomorrow);
    }

    #[tokio::test]
    async fn the_list_counts_units_files_and_what_is_next() {
        let (_dir, db) = library(&[
            "INSERT INTO series (id, mode, title_romaji, title_english, total_units, metadata_json, created_at, updated_at) VALUES \
             (1, 'anime', 'Romaji', 'Frieren', 12, '{\"genres\":[\"Drama\"],\"studio\":\"Madhouse\",\"facts\":{\"score\":90,\"author\":\"Someone\"}}', 0, 0), \
             (2, 'anime', 'Adult', NULL, 1, '{\"adult\":true}', 0, 0), \
             (3, 'anime', 'Removed', NULL, 1, NULL, 0, 0), (4, 'manga', 'Other mode', NULL, 1, NULL, 0, 0)",
            "INSERT INTO library_items (series_id, tags, on_disk_bytes, added_at, updated_at, deleted_at) VALUES \
             (1, '[\"cosy\"]', 900, 5, 0, NULL), (2, '[]', 0, 5, 0, NULL), (3, '[]', 0, 5, 0, 7), (4, '[]', 0, 5, 0, NULL)",
            "INSERT INTO units (id, series_id, kind, number, duration_s) VALUES (1, 1, 'episode', 1, 1440), (2, 1, 'episode', 2, 1440), \
             (3, 1, 'episode', 3, 1440), (4, 1, 'episode', 4, NULL), (5, 1, 'special', 1, NULL)",
            "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (1, 1, 1, 100)",
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, unit_to, seen_at, missing_at) VALUES \
             (1, 'a', 1, 0, 1, 1, NULL, 0, NULL), (2, 'b', 1, 0, 1, 2, 3, 0, NULL), (3, 'c', 1, 0, 1, 4, NULL, 0, 9), \
             (4, 'd', 1, 0, 1, 5, NULL, 0, NULL)",
            "INSERT INTO favorites (mode, kind, ref, position, created_at) VALUES ('anime', 'series', 1, 3, 0)",
        ])
        .await;
        let all = list(&db, Mode::Anime, true).await.unwrap();
        assert_eq!(all.len(), 1, "adult, removed and manga series stay out");
        let one = &all[0];
        assert_eq!(one.title, "Frieren");
        assert_eq!((one.genres.len(), one.tags.len()), (1, 1));
        assert_eq!(
            (one.studio.as_deref(), one.average_score, one.minutes),
            (Some("Madhouse"), Some(90), Some(24)),
            "an anime is by its studio"
        );
        // Episode 3 is in the file of episode 2. Episode 4 is missing, and a special does not count.
        assert_eq!((one.done, one.on_disk, one.waiting), (1, 3, 2));
        assert_eq!(one.out, 4, "the special is not counted");
        assert_eq!((one.favorite, one.last_activity_at), (Some(3), Some(100)));
        let next = one.next.as_ref().unwrap();
        assert_eq!((next.number, next.file_id), (2.0, Some(2)));
        assert_eq!(one.ready, 2, "episodes 2 and 3 are in one file");
        assert_eq!(list(&db, Mode::Anime, false).await.unwrap().len(), 2);
    }

    #[tokio::test]
    async fn a_series_says_what_is_shared_of_it() {
        let (_dir, db) = library(&[
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'Shared', 0, 0), (2, 'anime', 'Not shared', 0, 0)",
            "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 5, 0), (2, 5, 0)",
            "INSERT INTO torrents (id, infohash, name, mode, state, save_path, added_at, completed_at) VALUES \
             (1, 'a', 'Batch', 'anime', 'seeding', '', 0, 1), (2, 'b', 'Episode 3', 'anime', 'paused', '', 0, 1), \
             (3, 'c', 'Stopped', 'anime', 'completed', '', 0, 1), (4, 'd', 'Half', 'anime', 'paused', '', 0, NULL)",
            "INSERT INTO torrent_files (id, torrent_id, relative_path, size_bytes, index_in_torrent) VALUES \
             (1, 1, 'x', 1, 0), (2, 1, 'y', 1, 1), (3, 2, 'z', 1, 0), (4, 3, 'v', 1, 0), (5, 4, 'w', 1, 0), (6, 1, 'gone', 1, 2)",
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, seen_at, missing_at, torrent_id, torrent_file_id) VALUES \
             (1, 'x', 1, 0, 1, 0, NULL, 1, 1), (2, 'y', 1, 0, 1, 0, NULL, 1, 2), (3, 'z', 1, 0, 1, 0, NULL, NULL, 3), \
             (4, 'v', 1, 0, 2, 0, NULL, 3, 4), (5, 'w', 1, 0, 2, 0, NULL, 4, 5), (6, 'gone', 1, 0, 1, 0, 9, 1, 6)",
        ])
        .await;
        let shares = one(&db, 1).await.unwrap().unwrap().shares;
        let share = |torrent_id, name: &str, paused, made, file_ids: &[i64]| Share {
            torrent_id,
            name: name.into(),
            paused,
            made,
            file_ids: file_ids.to_vec(),
        };
        assert_eq!(
            shares,
            [
                share(2, "Episode 3", true, true, &[3]),
                share(1, "Batch", false, false, &[1, 2])
            ]
        );
        let all = list(&db, Mode::Anime, true).await.unwrap();
        assert!(
            all.iter()
                .any(|one| one.series_id == 2 && one.shares.is_empty())
        );
    }

    #[tokio::test]
    async fn the_unit_in_progress_comes_first_and_volumes_count_alone() {
        let (_dir, db) = library(&[
            "INSERT INTO series (id, mode, title_romaji, total_units, total_volumes, created_at, updated_at) VALUES \
             (1, 'manga', 'Chapters', 100, 10, 0, 0), (2, 'manga', 'Volumes', 100, 10, 0, 0)",
            "UPDATE series SET metadata_json = '{\"detail\":{\"score\":80,\"author\":\"From the page\"},\"facts\":{\"score\":70,\"author\":\"From the list\"}}' WHERE id = 1",
            "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 5, 0), (2, 5, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'chapter', 1), (2, 1, 'chapter', 2), (3, 1, 'chapter', 3), \
             (4, 2, 'volume', 1), (5, 2, 'volume', 2)",
            "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (2, 0.2, 0, 50), (3, 0.5, 0, 90), (4, 1, 1, 80)",
        ])
        .await;
        let all = list(&db, Mode::Manga, true).await.unwrap();
        let next: Vec<_> = all
            .iter()
            .map(|one| one.next.as_ref().unwrap().number)
            .collect();
        assert_eq!(next, [3.0, 2.0]);
        assert_eq!(
            (
                all[0].studio.as_deref(),
                all[0].average_score,
                all[0].minutes
            ),
            (Some("From the page"), Some(80), None)
        );
        assert_eq!((all[0].total_units, all[0].done), (Some(100), 0));
        assert_eq!((all[1].total_units, all[1].done), (Some(10), 1));
    }

    #[tokio::test]
    async fn volumes_count_when_only_they_are_kept_and_what_is_not_out_is_not_next() {
        let (_dir, db) = library(&[
            "INSERT INTO series (id, mode, title_romaji, total_units, total_volumes, status, next_airing_at, next_airing_unit, created_at, updated_at) VALUES \
             (1, 'manga', 'Kept in volumes', 100, 10, 'FINISHED', NULL, NULL, 0, 0), (2, 'manga', 'Nothing yet', 100, 10, 'FINISHED', NULL, NULL, 0, 0), \
             (3, 'anime', 'Airing', 12, NULL, 'RELEASING', 9000000000000, 2, 0, 0)",
            "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 5, 0), (2, 5, 0), (3, 5, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'chapter', 1), (2, 1, 'volume', 1), (3, 1, 'volume', 2), \
             (4, 2, 'chapter', 1), (5, 2, 'volume', 1), (6, 3, 'episode', 1), (7, 3, 'episode', 2)",
            "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (2, 1, 1, 80), (6, 1, 1, 80)",
        ])
        .await;
        let all = list(&db, Mode::Manga, true).await.unwrap();
        let next = |item: &LibraryItem| {
            let next = item.next.as_ref()?;
            Some((next.kind.clone(), next.number))
        };
        assert_eq!((all[0].total_units, all[0].done), (Some(10), 1));
        assert_eq!(next(&all[0]), Some(("volume".to_string(), 2.0)));
        assert_eq!(next(&all[1]), Some(("chapter".to_string(), 1.0)));
        let airing = one(&db, 3).await.unwrap().unwrap();
        assert_eq!(
            (airing.done, airing.out, next(&airing)),
            (1, 1, None),
            "episode 2 is not out"
        );
    }

    #[test]
    fn what_is_passed_over_counts_as_behind_when_it_follows() {
        let at = |behind: &[(f64, bool)]| passed(behind.iter().copied());
        assert_eq!(at(&[]), 0.0);
        assert_eq!(at(&[(1.0, true), (2.0, true)]), 2.0);
        assert_eq!(
            at(&[(1.0, true), (2.0, false), (3.0, false), (5.0, false)]),
            3.0
        );
        assert_eq!(at(&[(1.0, false), (2.0, true)]), 2.0);
    }

    #[test]
    fn ready_counts_the_next_ones_that_are_here_in_a_row() {
        let unit = |number: f64, file: bool, completed: bool| Unit {
            id: 0,
            kind: "chapter".into(),
            number,
            volume: None,
            title: None,
            duration_s: None,
            aired_at: None,
            fraction: 0.0,
            completed,
            position_s: None,
            touched_at: None,
            file: file.then_some(1),
            file_to: None,
            skipped: false,
        };
        let here = |number| unit(number, true, false);
        assert_eq!(ready(&[]), 0);
        assert_eq!(ready(&[unit(1.0, false, false), here(2.0)]), 0);
        assert_eq!(ready(&[here(1.0), here(2.0), unit(3.0, false, false)]), 2);
        assert_eq!(ready(&[here(1.0), unit(2.0, true, true), here(3.0)]), 1);
        assert_eq!(ready(&[here(10.0), here(10.5), here(11.0)]), 1);
        assert_eq!(ready(&[here(1.0), here(3.0)]), 1, "chapter 2 is not known");
        let mut special = here(2.0);
        special.kind = "special".into();
        assert_eq!(ready(&[here(1.0), special]), 1);
    }

    #[tokio::test]
    async fn gaps_lie_between_what_is_here_or_done() {
        let (_dir, db) = library(&[
            "INSERT INTO series (id, mode, title_romaji, status, created_at, updated_at) VALUES (1, 'anime', 'Holes', 'FINISHED', 0, 0), \
             (2, 'manga', 'In volumes', 'FINISHED', 0, 0), (3, 'anime', 'Dropped', 'FINISHED', 0, 0)",
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (1, 'current', 5, 0), (2, 'current', 5, 0), (3, 'dropped', 5, 0)",
            "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 12) \
             INSERT INTO units (id, series_id, kind, number) SELECT i, 1, 'episode', i FROM n UNION ALL SELECT 50 + i, 3, 'episode', i FROM n",
            "INSERT INTO units (id, series_id, kind, number) VALUES (13, 1, 'episode', 6.5)",
            "INSERT INTO units (id, series_id, kind, number, volume) VALUES (20, 2, 'chapter', 1, NULL), (21, 2, 'chapter', 2, 1), \
             (22, 2, 'chapter', 3, 2), (23, 2, 'chapter', 4, NULL), (24, 2, 'chapter', 5, NULL), (25, 2, 'volume', 1, NULL)",
            "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (2, 1, 1, 100), (20, 1, 1, 100)",
            "INSERT INTO files (path, size_bytes, mtime, series_id, unit_id, unit_to, seen_at, missing_at) VALUES \
             ('a', 1, 0, 1, 4, 5, 0, NULL), ('b', 1, 0, 1, 7, NULL, 0, 9), ('c', 1, 0, 1, 10, NULL, 0, NULL), \
             ('d', 1, 0, 2, 25, NULL, 0, NULL), ('e', 1, 0, 2, 24, NULL, 0, NULL), ('f', 1, 0, 3, 51, NULL, 0, NULL), ('g', 1, 0, 3, 60, NULL, 0, NULL)",
            "INSERT INTO torrents (infohash, name, mode, state, save_path, added_at, series_id) VALUES ('x', '[Group] Holes - 08 (1080p).mkv', 'anime', 'downloading', 'p', 0, 1)",
        ])
        .await;
        let of = async |id| one(&db, id).await.unwrap().unwrap().gaps;
        // 1 and 11 are outside, 5 is in the file of 4, 7 is lost and 8 is on its way.
        assert_eq!(of(1).await, [3, 6, 7, 9]);
        // Chapter 2 is in volume 1, and of chapter 4 nobody knows it.
        assert_eq!(of(2).await, [3]);
        assert!(
            of(3).await.is_empty(),
            "nothing is missing of a dropped one"
        );
    }

    #[test]
    fn what_is_out_follows_dates_then_the_next_one_then_the_status() {
        let none = std::iter::empty;
        let airing = Released::new(Some("RELEASING"), Some((200, 6.0)), none(), 100);
        assert!(airing.has("episode", 5.0, None) && !airing.has("episode", 6.0, None));
        assert!(!airing.has("episode", 3.0, Some(150)), "its own date wins");
        let passed = Released::new(Some("RELEASING"), Some((50, 6.0)), none(), 100);
        assert!(passed.has("episode", 6.0, None) && !passed.has("episode", 7.0, None));
        let dated = [(3.0, 90), (4.0, 110)].into_iter();
        let dated = Released::new(Some("RELEASING"), None, dated, 100);
        assert!(dated.has("episode", 2.0, None) && !dated.has("episode", 5.0, None));
        let coming = Released::new(Some("NOT_YET_RELEASED"), None, none(), 100);
        assert!(!coming.has("episode", 1.0, None) && !coming.has("volume", 1.0, None));
        let ended = Released::new(Some("FINISHED"), None, none(), 100);
        assert!(ended.has("chapter", 700.0, None));
    }

    #[test]
    fn the_last_episode_aired_a_week_before_the_next() {
        let now = 10 * WEEK_MS;
        assert_eq!(before(now - 5, Some(4.0), now), Some(now - 5));
        assert_eq!(before(now + 5, Some(4.0), now), Some(now + 5 - WEEK_MS));
        assert_eq!(before(now + 5, Some(1.0), now), None, "it has not begun");
        assert_eq!(before(now + 2 * WEEK_MS, Some(4.0), now), None);
    }
}
