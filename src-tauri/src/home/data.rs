use std::collections::{HashMap, HashSet};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use sqlx::Row;
use sqlx::sqlite::SqliteRow;

use super::days::days;
use super::missing::missing;
use super::shelf::{self, unit_kind};
use super::types::{
    HomeBlockConfig, HomeBlockItem, HomeBlockPayload, HomeBlockType, HomeBuilder, HomeNote,
    HomeNumbers, HomePreview, HomeUnit, HomeVersion, Section,
};
use super::{Allowed, persist};
use crate::clock::now_ms;
use crate::db::{Db, json_ids};
use crate::error::IpcError;
use crate::parse::ParsedRelease;
use crate::rules::{Rhythm, rhythms};
use crate::settings::Mode;
use crate::sources::{SearchFilters, SearchHit, SourceEngine};
use crate::trackers::Main;

/// How long a source's answer counts as fresh. Every other section reads this computer's own data, live.
const SOURCE_TTL_MS: i64 = 15 * 60_000;

pub(super) const DAY_MS: i64 = 24 * 60 * 60 * 1000;

/// Cards in a preview of the section builder.
const PREVIEW_ITEMS: u32 = 3;

/// What `series_item` reads, from `series s`. The title you gave it wins.
macro_rules! card_columns {
    () => {
        concat!(
            "s.id AS series_id, \
             COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title, \
             s.title_romaji AS romaji, s.title_native AS native, ",
            $crate::series::pictures::banner_sql!(),
            " AS banner, ",
            $crate::series::covers::cover_sql!(),
            " AS poster, ",
            $crate::series::covers::cover_color_sql!(),
            " AS color, COALESCE(json_extract(s.metadata_json, '$.about'), 0) = 1 AS about"
        )
    };
}
pub(super) use card_columns;

/// A card for a series, from a row with the `card_columns`.
pub(super) fn series_item(row: &SqliteRow) -> Result<HomeBlockItem, sqlx::Error> {
    Ok(HomeBlockItem {
        series_id: row.try_get("series_id")?,
        title: row.try_get("title")?,
        romaji: row.try_get("romaji")?,
        native: row.try_get("native")?,
        poster: row.try_get("poster")?,
        banner: row.try_get("banner")?,
        color: row.try_get("color")?,
        ..HomeBlockItem::default()
    })
}

/// A larger picture is left out: the page waits for all of them in one answer.
const FRAME_MOST: u64 = 2 * 1024 * 1024;

/// The picture an episode was left at, for the page to show. The webview may not read files, so it goes along whole.
async fn frame(path: Option<String>) -> Option<String> {
    let path = path?;
    let size = tokio::fs::metadata(&path).await.ok()?.len();
    if size > FRAME_MOST {
        return None;
    }
    let bytes = tokio::fs::read(&path).await.ok()?;
    Some(format!("data:image/jpeg;base64,{}", BASE64.encode(bytes)))
}

/// What you are in the middle of, the last touched first. `frames` reads the pictures of the first that many.
async fn continue_items(
    db: &Db,
    mode: Mode,
    frames: usize,
) -> Result<Vec<HomeBlockItem>, IpcError> {
    // One row per series. With a lone MAX, SQLite takes the other columns from the row that has it: the unit touched last.
    // A file with several units is only linked to the first.
    let rows = sqlx::query(concat!(
        "WITH last AS ( \
           SELECT ",
        card_columns!(),
        ", \
                p.fraction, p.frame_path, u.id AS unit_id, u.kind AS unit_kind, u.number AS unit_number, u.duration_s, \
                MAX(p.updated_at) AS last_at \
         FROM library_items li \
         JOIN series s ON s.id = li.series_id \
         JOIN units u ON u.series_id = s.id \
         JOIN progress p ON p.unit_id = u.id \
         WHERE s.mode = ? AND li.deleted_at IS NULL AND li.list_status IN ('current', 'repeating') \
           AND p.completed = 0 AND p.fraction > 0 \
         GROUP BY s.id) \
         SELECT last.*, ( \
           SELECT MIN(f.id) FROM units h JOIN files f ON f.unit_id = h.id \
           WHERE h.series_id = last.series_id AND h.kind = last.unit_kind AND h.number <= last.unit_number \
             AND COALESCE(f.unit_to, h.number) >= last.unit_number AND f.missing_at IS NULL AND f.superseded_by IS NULL) AS file_id \
         FROM last ORDER BY last_at DESC",
    ))
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;

    let mut items = Vec::with_capacity(rows.len());
    for (at, row) in rows.iter().enumerate() {
        let fraction: f64 = row.try_get("fraction")?;
        let seconds: Option<i64> = row.try_get("duration_s")?;
        let minutes = seconds
            .filter(|&seconds| seconds > 0)
            .map(|seconds| ((seconds as f64 * (1.0 - fraction) / 60.0).ceil() as u32).max(1));
        let path = row.try_get::<Option<String>, _>("frame_path")?;
        items.push(HomeBlockItem {
            progress: Some(fraction),
            unit: Some(HomeUnit {
                kind: row.try_get("unit_kind")?,
                number: row.try_get("unit_number")?,
            }),
            unit_id: row.try_get("unit_id")?,
            file_id: row.try_get("file_id")?,
            frame: frame(path.filter(|_| at < frames)).await,
            note: Some(HomeNote::Paused { minutes }),
            ..series_item(row)?
        });
    }
    Ok(items)
}

/// The play queue in its order. Only anime has one.
async fn queued(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<HomeBlockItem>, IpcError> {
    if mode != Mode::Anime {
        return Ok(Vec::new());
    }
    let queue = crate::library::queue_list(db, hide18).await?;
    Ok(queue
        .into_iter()
        .map(|one| {
            let left = one
                .duration_s
                .filter(|&seconds| seconds > 0)
                .map(|seconds| seconds as f64 * (1.0 - one.fraction) / 60.0);
            let minutes = left.map(|minutes| (minutes.ceil() as u32).max(1));
            let begun = one.fraction > 0.0;
            HomeBlockItem {
                series_id: Some(one.series_id),
                title: one.series,
                poster: one.cover,
                color: one.cover_color,
                progress: begun.then_some(one.fraction),
                unit: Some(HomeUnit {
                    kind: one.kind,
                    number: one.number,
                }),
                unit_id: Some(one.unit_id),
                file_id: one.file_id,
                note: Some(match (begun, one.file_id) {
                    (true, Some(_)) => HomeNote::Paused { minutes },
                    (_, file) => HomeNote::Queued {
                        minutes,
                        here: file.is_some(),
                    },
                }),
                ..HomeBlockItem::default()
            }
        })
        .collect())
}

/// The series of a mode to leave out: adult ones while those are hidden, and the ones in hidden categories.
async fn adults(db: &Db, mode: Mode, allowed: Allowed) -> Result<HashSet<i64>, IpcError> {
    let ids: Vec<i64> = sqlx::query_scalar(
        "SELECT id FROM series WHERE mode = ?2 \
           AND (?1 AND COALESCE(json_extract(metadata_json, '$.adult'), 0) OR id IN (SELECT series_id FROM veiled))",
    )
    .bind(allowed.hide18)
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;
    Ok(ids.into_iter().collect())
}

/// Downloads that finished and passed the Safety Check, newest first. One of an adult series stays out with it.
async fn recently_downloaded(
    db: &Db,
    mode: Mode,
    limit: u32,
    hide18: bool,
) -> Result<Vec<HomeBlockItem>, IpcError> {
    let mut conn = db.reader.acquire().await?;
    let rows = sqlx::query(
        "SELECT t.id, t.name, t.size_bytes, COALESCE(t.completed_at, t.added_at) AS at, \
                COUNT(f.id) AS files, COALESCE(SUM(f.safety_decision = 'block'), 0) AS blocked, \
                COALESCE(SUM(f.safety_decision = 'deselect' OR f.selected = 0), 0) AS skipped \
         FROM torrents t LEFT JOIN torrent_files f ON f.torrent_id = t.id \
         WHERE t.mode = ?1 AND t.state IN ('completed', 'seeding') \
           AND NOT EXISTS (SELECT 1 FROM shared_files sf JOIN torrent_files mine ON mine.id = sf.torrent_file_id \
                           WHERE mine.torrent_id = t.id) \
           AND NOT EXISTS ( \
             SELECT 1 FROM series s \
             WHERE (?3 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0) OR s.id IN (SELECT series_id FROM veiled)) \
               AND (s.id = t.series_id OR s.id IN ( \
                 SELECT held.series_id FROM files held LEFT JOIN torrent_files tf ON tf.id = held.torrent_file_id \
                 WHERE held.torrent_id = t.id OR tf.torrent_id = t.id))) \
         GROUP BY t.id \
         ORDER BY at DESC \
         LIMIT ?2",
    )
    .bind(mode.as_str())
    .bind(i64::from(limit))
    .bind(hide18)
    .fetch_all(&mut *conn)
    .await?;

    rows.iter()
        .map(|row| {
            let name: String = row.try_get("name")?;
            let size: Option<i64> = row.try_get("size_bytes")?;
            // The badge the row has on Downloads (`badgeFromReport`).
            let badge = if row.try_get::<i64, _>("files")? == 0 {
                "unchecked"
            } else if row.try_get::<i64, _>("blocked")? > 0 {
                "blocked"
            } else if row.try_get::<i64, _>("skipped")? > 0 {
                "skipped"
            } else {
                "clean"
            };
            Ok(HomeBlockItem {
                torrent_id: Some(row.try_get("id")?),
                size_bytes: size.and_then(|n| u64::try_from(n).ok()),
                safety_badge: Some(badge.into()),
                note: Some(HomeNote::Downloaded {
                    at: row.try_get("at")?,
                }),
                ..named_release(&name, mode)
            })
        })
        .collect()
}

/// A card for a release: the title its name carries, and the rest of the name read.
fn named_release(name: &str, mode: Mode) -> HomeBlockItem {
    let parsed = crate::parse::parse(name, mode);
    let title = Some(parsed.title.trim())
        .filter(|title| !title.is_empty())
        .unwrap_or(name)
        .to_string();
    HomeBlockItem {
        title,
        parsed: Some(parsed),
        ..HomeBlockItem::default()
    }
}

/// Followed series that had a release in the last `days`, newest first; with `soon`, then the ones with a known next date. A
/// series that no tracker dates has the days its releases came.
async fn followed(
    db: &Db,
    mode: Mode,
    days: i64,
    soon: bool,
) -> Result<Vec<HomeBlockItem>, IpcError> {
    let now = now_ms();
    // The lone MAX again: `unit` is the newest one. An old one that somebody uploads again is not new.
    let rows = sqlx::query(concat!(
        "WITH dated AS ( \
           SELECT series_id, number, aired_at AS at FROM units WHERE kind = ?2 AND aired_at IS NOT NULL AND NOT ?5 \
           UNION ALL \
           SELECT r.series_id, r.number, r.out_at FROM release_dates r WHERE r.kind = ?2 \
             AND (?5 OR NOT EXISTS (SELECT 1 FROM units u WHERE u.series_id = r.series_id AND u.kind = ?2 AND u.aired_at IS NOT NULL)) \
             AND NOT EXISTS (SELECT 1 FROM release_dates b WHERE b.series_id = r.series_id AND b.kind = r.kind \
                               AND b.number > r.number AND b.out_at <= r.out_at)) \
         SELECT ",
        card_columns!(),
        ", \
                d.number AS unit, MAX(d.at) AS released_at, \
                CASE WHEN s.next_airing_at > ?1 AND NOT ?5 THEN s.next_airing_at END AS next_at, s.next_airing_unit AS next_unit \
         FROM follow_rules fr \
         JOIN series s ON s.id = fr.series_id \
         LEFT JOIN dated d ON d.series_id = s.id AND d.at BETWEEN ?3 AND ?1 \
         WHERE s.mode = ?4 AND fr.enabled = 1 AND fr.deleted_at IS NULL \
         GROUP BY s.id",
    ))
    .bind(now)
    .bind(unit_kind(mode))
    .bind(now - days * DAY_MS)
    .bind(mode.as_str())
    // In Local no date of a tracker counts, also not one from before.
    .bind(db.main() == Main::Local)
    .fetch_all(&db.reader)
    .await?;
    let rhythms = if soon {
        rhythms(db, mode).await?
    } else {
        HashMap::new()
    };

    let mut out = Vec::new();
    for row in &rows {
        // Read as `Option`s: a plain f64 turns an empty column into 0.
        let released: Option<i64> = row.try_get("released_at")?;
        let unit: Option<f64> = row.try_get("unit")?;
        let card = series_item(row)?;
        let note = match released.zip(unit) {
            Some((at, unit)) => Some(HomeNote::Released { unit, at }),
            None if soon => match airs(row, "next_at")? {
                Some(note) => Some(note),
                None => card
                    .series_id
                    .and_then(|id| rhythms.get(&id))
                    .and_then(|rhythm| goes_on(rhythm, now)),
            },
            None => None,
        };
        if let Some(note) = note {
            out.push((
                when(&note),
                card.title.clone(),
                HomeBlockItem {
                    note: Some(note),
                    ..card
                },
            ));
        }
    }
    out.sort_by(|a, b| (a.0, &a.1).cmp(&(b.0, &b.1)));
    Ok(out.into_iter().map(|(_, _, item)| item).collect())
}

/// What came out is before what comes, the newest first and the soonest first.
fn when(note: &HomeNote) -> (bool, i64) {
    match note {
        HomeNote::Released { at, .. } => (false, -at),
        HomeNote::Airs { at, .. } => (true, *at),
        _ => (true, i64::MAX),
    }
}

/// The next one of a series that no tracker dates. One that is late has no hour to show here.
fn goes_on(rhythm: &Rhythm, now: i64) -> Option<HomeNote> {
    let (unit, at) = rhythm.next(now).filter(|(_, at)| *at > now)?;
    Some(HomeNote::Airs {
        unit: Some(unit),
        at,
        about: true,
    })
}

/// When the next unit is out, from a column with the time and `next_unit`.
fn airs(row: &SqliteRow, at: &str) -> Result<Option<HomeNote>, sqlx::Error> {
    let unit: Option<f64> = row.try_get("next_unit")?;
    let at: Option<i64> = row.try_get(at)?;
    let about: bool = row.try_get("about")?;
    Ok(at.map(|at| HomeNote::Airs { unit, at, about }))
}

/// Start of `now`'s calendar day and of the next one, in ms. The zone of `now` decides the day.
pub(crate) fn day_bounds<Tz: chrono::TimeZone>(now: &chrono::DateTime<Tz>) -> (i64, i64) {
    let today = now.date_naive();
    let start_of = |day: chrono::NaiveDate| {
        // A clock change can skip midnight: the day then starts an hour later.
        (0..3)
            .filter_map(|hour| day.and_hms_opt(hour, 0, 0))
            .find_map(|time| now.timezone().from_local_datetime(&time).earliest())
            .map_or_else(|| now.timestamp_millis(), |time| time.timestamp_millis())
    };
    (start_of(today), start_of(today.succ_opt().unwrap_or(today)))
}

/// Your series with their next unit out from `start` up to `end`, the soonest first.
async fn airing(
    db: &Db,
    mode: Mode,
    (start, end): (i64, i64),
) -> Result<Vec<HomeBlockItem>, IpcError> {
    let rhythms = rhythms(db, mode).await?;
    let ids: Vec<i64> = rhythms.keys().copied().collect();
    let rows = sqlx::query(
        concat!(
            "SELECT ", card_columns!(), ", \
                CASE WHEN NOT ?4 THEN s.next_airing_at END AS next_at, s.next_airing_unit AS next_unit \
         FROM series s \
         WHERE s.mode = ?1 \
           AND ((NOT ?4 AND s.next_airing_at >= ?2 AND s.next_airing_at < ?3) OR s.id IN (SELECT value FROM json_each(?5))) \
           AND (EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL) \
                OR EXISTS (SELECT 1 FROM follow_rules fr WHERE fr.series_id = s.id AND fr.enabled = 1 AND fr.deleted_at IS NULL))",
        ),
    )
    .bind(mode.as_str())
    .bind(start)
    .bind(end)
    .bind(db.main() == Main::Local)
    .bind(json_ids(&ids))
    .fetch_all(&db.reader)
    .await?;

    let now = now_ms();
    let mut out = Vec::new();
    for row in &rows {
        let card = series_item(row)?;
        let note = match airs(row, "next_at")? {
            Some(note) => Some(note),
            None => card
                .series_id
                .and_then(|id| rhythms.get(&id))
                .and_then(|rhythm| goes_on(rhythm, now)),
        };
        if let Some(note) = note.filter(|note| (start..end).contains(&when(note).1)) {
            out.push((
                when(&note),
                HomeBlockItem {
                    note: Some(note),
                    ..card
                },
            ));
        }
    }
    out.sort_by_key(|(at, _)| *at);
    Ok(out.into_iter().map(|(_, item)| item).collect())
}

async fn airing_today(db: &Db, mode: Mode) -> Result<Vec<HomeBlockItem>, IpcError> {
    airing(db, mode, day_bounds(&chrono::Local::now())).await
}

/// One mode's library, counted.
async fn numbers(db: &Db, mode: Mode, hide18: bool) -> Result<HomeNumbers, IpcError> {
    let mut conn = db.reader.acquire().await?;
    // A file that took another's place counts, the one it replaced does not.
    let (series, finished, done, on_disk, bytes): (i64, i64, i64, i64, i64) = sqlx::query_as(
        "WITH mine AS ( \
           SELECT li.series_id, li.list_status FROM library_items li JOIN series s ON s.id = li.series_id \
           WHERE s.mode = ?1 AND li.deleted_at IS NULL \
             AND NOT (?3 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled)), \
         held AS ( \
           SELECT f.unit_id, f.size_bytes FROM files f JOIN mine ON mine.series_id = f.series_id \
           WHERE f.superseded_by IS NULL AND f.missing_at IS NULL) \
         SELECT (SELECT COUNT(*) FROM mine), \
                (SELECT COUNT(*) FROM mine WHERE list_status = 'completed'), \
                (SELECT COUNT(*) FROM units u JOIN mine ON mine.series_id = u.series_id \
                   LEFT JOIN progress p ON p.unit_id = u.id \
                   WHERE u.kind = ?2 AND (p.completed = 1 OR u.id IN (SELECT unit_id FROM done_before))), \
                (SELECT COUNT(DISTINCT held.unit_id) FROM held JOIN units u ON u.id = held.unit_id WHERE u.kind = ?2), \
                (SELECT COALESCE(SUM(size_bytes), 0) FROM held)",
    )
    .bind(mode.as_str())
    .bind(unit_kind(mode))
    .bind(hide18)
    .fetch_one(&mut *conn)
    .await?;
    let small = |n: i64| u32::try_from(n).unwrap_or(0);
    Ok(HomeNumbers {
        series: small(series),
        finished: small(finished),
        done: small(done),
        on_disk: small(on_disk),
        bytes: u64::try_from(bytes).unwrap_or(0),
    })
}

/// Spotlight: what you are in the middle of, then what came out, what you added, and what finished downloading.
async fn hero_items(
    db: &Db,
    mode: Mode,
    limit: u32,
    allowed: Allowed,
) -> Result<Vec<HomeBlockItem>, IpcError> {
    let mut items = continue_items(db, mode, 0).await?;
    if items.len() < limit as usize {
        items.extend(followed(db, mode, 14, false).await?);
        let added = HomeBlockConfig::for_type(HomeBlockType::RecentlyAdded);
        let rows = shelf::load(db, mode, allowed.hide18).await?;
        items.extend(
            shelf::section(&rows, HomeBlockType::RecentlyAdded, &added, mode)
                .unwrap_or_default()
                .items,
        );
        items.extend(recently_downloaded(db, mode, limit, allowed.hide18).await?);
    }
    let mut seen = HashSet::new();
    items.retain(|item| seen.insert(item.title.to_lowercase()));
    Ok(items)
}

/// A section read from this computer's own data. `rows` is the library, when the caller has it already.
async fn local_section(
    db: &Db,
    mode: Mode,
    kind: HomeBlockType,
    config: &HomeBlockConfig,
    rows: Option<&[shelf::ShelfRow]>,
    allowed: Allowed,
) -> Result<Section, IpcError> {
    let limit = config.limit;
    let mut items = match kind {
        HomeBlockType::Hero => hero_items(db, mode, limit, allowed).await?,
        HomeBlockType::Continue => {
            let frames = if allowed.frames { limit as usize } else { 0 };
            continue_items(db, mode, frames).await?
        }
        HomeBlockType::PlayQueue => queued(db, mode, allowed.hide18).await?,
        HomeBlockType::FollowedNew => followed(db, mode, 14, true).await?,
        HomeBlockType::FollowedWeek => followed(db, mode, 7, false).await?,
        HomeBlockType::AiringToday => airing_today(db, mode).await?,
        HomeBlockType::WidgetNext => airing(db, mode, (now_ms(), i64::MAX)).await?,
        HomeBlockType::WidgetMissing => missing(db, mode).await?,
        HomeBlockType::WidgetDays => days(db, mode).await?,
        HomeBlockType::WidgetNumbers => {
            return Ok(Section {
                numbers: Some(numbers(db, mode, allowed.hide18).await?),
                ..Section::default()
            });
        }
        HomeBlockType::WidgetPick => {
            let rows = shelf::load(db, mode, allowed.hide18).await?;
            shelf::to_pick(&rows, now_ms().unsigned_abs())
        }
        // The page has what the others show.
        _ if kind.is_widget() => return Ok(Section::default()),
        HomeBlockType::RecentlyDownloaded => {
            recently_downloaded(db, mode, limit, allowed.hide18).await?
        }
        _ => {
            let loaded;
            let rows = match rows {
                Some(rows) => rows,
                None => {
                    loaded = shelf::load(db, mode, allowed.hide18).await?;
                    &loaded[..]
                }
            };
            return Ok(shelf::section(rows, kind, config, mode).unwrap_or_default());
        }
    };
    let hidden = adults(db, mode, allowed).await?;
    items.retain(|item| item.series_id.is_none_or(|id| !hidden.contains(&id)));
    // The page turns through all the days, so none is cut.
    let all = kind == HomeBlockType::WidgetDays;
    Ok(Section::cut(items, if all { u32::MAX } else { limit }))
}

fn release_item(hit: SearchHit, mode: Mode) -> HomeBlockItem {
    HomeBlockItem {
        size_bytes: hit.size_bytes,
        safety_badge: Some("unchecked".into()),
        ..named_release(&hit.title, mode)
    }
    .with_release(hit)
}

impl HomeBlockItem {
    fn with_release(mut self, hit: SearchHit) -> Self {
        self.release = Some(hit);
        self
    }
}

/// The same episodes by the same group, whatever the quality.
fn same_release(a: &ParsedRelease, b: &ParsedRelease) -> bool {
    (a.episodes.is_some() || a.chapters.is_some() || a.volumes.is_some() || a.is_batch)
        && a.title.to_lowercase() == b.title.to_lowercase()
        && a.group == b.group
        && a.season == b.season
        && a.is_batch == b.is_batch
        && (a.episodes, a.chapters, a.volumes) == (b.episodes, b.chapters, b.volumes)
        && a.languages == b.languages
}

fn lines(parsed: &ParsedRelease) -> u32 {
    parsed
        .resolution
        .as_deref()
        .map(|text| text.trim_end_matches(|c: char| !c.is_ascii_digit()))
        .and_then(|digits| digits.parse().ok())
        .unwrap_or(0)
}

/// Groups post an episode once per quality, minutes apart. Side by side they push everything else out of a section of six, so they
/// become one card, in the place of the newest. It starts on the one the source's preferences rank first, then on the most seeded.
///
/// Two of the same quality stay apart: one of them is a new version or another encode, and the card could not say which.
fn fold_versions(items: Vec<HomeBlockItem>) -> Vec<HomeBlockItem> {
    let mut folded: Vec<(HomeBlockItem, Vec<HomeVersion>)> = Vec::new();
    for item in items {
        let version = match (&item.release, &item.parsed) {
            (Some(release), Some(parsed)) if lines(parsed) > 0 => HomeVersion {
                release: release.clone(),
                parsed: parsed.clone(),
            },
            _ => {
                folded.push((item, Vec::new()));
                continue;
            }
        };
        let home = folded.iter_mut().find(|(_, versions)| {
            versions
                .first()
                .is_some_and(|one| same_release(&one.parsed, &version.parsed))
                && versions
                    .iter()
                    .all(|one| lines(&one.parsed) != lines(&version.parsed))
        });
        match home {
            Some((_, versions)) => versions.push(version),
            None => folded.push((item, vec![version])),
        }
    }
    folded
        .into_iter()
        .map(|(mut item, mut versions)| {
            if versions.len() < 2 {
                return item;
            }
            versions.sort_by_key(|one| std::cmp::Reverse(lines(&one.parsed)));
            if let Some(best) = versions
                .iter()
                .max_by_key(|one| (one.release.rank, one.release.seeders))
            {
                item.size_bytes = best.release.size_bytes;
                item.release = Some(best.release.clone());
                item.parsed = Some(best.parsed.clone());
            }
            item.versions = versions;
            item
        })
        .collect()
}

/// The newest releases of the source a section names. The last answer stands in when the source does not give a new one.
async fn source_latest(
    db: &Db,
    mode: Mode,
    block_id: &str,
    config: &HomeBlockConfig,
    refresh: bool,
    sources: &SourceEngine,
    hide18: bool,
) -> Result<HomeBlockPayload, IpcError> {
    let now = now_ms();
    let reason = |reason: &str| HomeBlockPayload {
        empty_reason: Some(reason.into()),
        ..payload(block_id, Section::default(), now)
    };
    let Some(source_id) = config.source_id.as_deref().filter(|id| !id.is_empty()) else {
        return Ok(reason("no_source"));
    };
    let Some(asked) = sources.searchable_one(db, mode, source_id, hide18).await? else {
        // Removed, resting, 18+ while that is hidden, or not for this mode.
        return Ok(reason("source_off"));
    };

    let cached = persist::cache_get(db, block_id).await?;
    if !refresh
        && let Some((fetched_at, expires_at, section)) = &cached
        && now <= *expires_at
    {
        return Ok(payload(block_id, section.clone(), *fetched_at));
    }

    let name = asked.name().to_string();
    let filters: SearchFilters = config.filters.clone().unwrap_or_default();
    let query = config.query.as_deref().unwrap_or("").trim();
    match sources.latest_of(db, mode, asked, query, &filters).await {
        Ok(hits) => {
            let items = fold_versions(
                hits.into_iter()
                    .map(|hit| release_item(hit, mode))
                    .collect(),
            );
            let section = Section {
                about: Some(name),
                ..Section::cut(items, config.limit)
            };
            persist::cache_put(db, block_id, now, now + SOURCE_TTL_MS, &section).await?;
            Ok(payload(block_id, section, now))
        }
        Err(error) => {
            let (fetched_at, section) =
                cached.map_or((now, Section::default()), |(at, _, section)| (at, section));
            Ok(HomeBlockPayload {
                stale: !section.items.is_empty(),
                about: Some(name),
                error: Some(error.message),
                empty_reason: section.items.is_empty().then(|| "error".into()),
                ..payload(block_id, section, fetched_at)
            })
        }
    }
}

fn payload(block_id: &str, section: Section, fetched_at: i64) -> HomeBlockPayload {
    HomeBlockPayload {
        block_id: block_id.to_string(),
        stale: false,
        fetched_at,
        empty_reason: section.items.is_empty().then(|| "no_items".into()),
        items: section.items,
        total: section.total,
        about: section.about,
        numbers: section.numbers,
        error: None,
    }
}

/// Takes the pictures away that may not be fetched now.
fn only_shown(db: &Db, section: &mut Section) {
    let main = db.main();
    for item in &mut section.items {
        item.poster = main.shown(item.poster.take());
        item.banner = main.shown(item.banner.take());
    }
}

/// The cards of one block. `refresh` asks a source again before its answer is old.
pub async fn block_data(
    db: &Db,
    mode: Mode,
    block_id: &str,
    refresh: bool,
    sources: &SourceEngine,
    allowed: Allowed,
) -> Result<HomeBlockPayload, IpcError> {
    let block = persist::get_block(db, mode, block_id).await?;
    let mut config = block.config;
    config.limit = config.limit.clamp(1, 24);
    if block.type_.is_tracker() {
        return Ok(HomeBlockPayload {
            empty_reason: Some("no_tracker".into()),
            ..payload(block_id, Section::default(), now_ms())
        });
    }
    if block.type_ == HomeBlockType::SourceLatest {
        return source_latest(
            db,
            mode,
            block_id,
            &config,
            refresh,
            sources,
            allowed.hide18,
        )
        .await;
    }
    let mut section = local_section(db, mode, block.type_, &config, None, allowed).await?;
    only_shown(db, &mut section);
    Ok(payload(block_id, section, now_ms()))
}

/// What the section builder shows beside the layout. It reads the library once and asks no source.
pub async fn builder(db: &Db, mode: Mode, allowed: Allowed) -> Result<HomeBuilder, IpcError> {
    let rows = shelf::load(db, mode, allowed.hide18).await?;
    let mut previews = Vec::new();
    for type_ in HomeBlockType::ALL {
        if type_.is_tracker() || type_.is_widget() || type_ == HomeBlockType::SourceLatest {
            continue;
        }
        let config = HomeBlockConfig {
            limit: PREVIEW_ITEMS,
            ..HomeBlockConfig::for_type(type_)
        };
        let mut section = local_section(db, mode, type_, &config, Some(&rows[..]), allowed).await?;
        only_shown(db, &mut section);
        previews.push(HomePreview { type_, section });
    }
    Ok(HomeBuilder {
        previews,
        genres: shelf::genres(&rows),
        seeds: shelf::seeds(&rows),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::home::types::{HomeBlock, HomeCard, HomeEntrance, HomeLayout, HomeWidth};

    const ALLOWED: Allowed = Allowed {
        hide18: true,
        frames: true,
    };

    #[test]
    fn today_is_the_day_on_the_users_clock() {
        // 22:30 on the 18th in UTC-5 is already the 19th in UTC.
        let now = chrono::DateTime::parse_from_rfc3339("2026-12-18T22:30:00-05:00").unwrap();
        let (start, end) = day_bounds(&now);
        let at = |text: &str| {
            chrono::DateTime::parse_from_rfc3339(text)
                .unwrap()
                .timestamp_millis()
        };
        assert_eq!(start, at("2026-12-18T00:00:00-05:00"));
        assert_eq!(end, at("2026-12-19T00:00:00-05:00"));
    }

    /// A series Search only looked up is not yours: Airing today lists the library and what you follow.
    #[tokio::test]
    async fn airing_today_is_only_your_series() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let (start, _) = day_bounds(&chrono::Local::now());
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO series (id, mode, anilist_id, title_romaji, next_airing_at, next_airing_unit, created_at, updated_at) \
                     VALUES (1, 'anime', 10, 'Looked up', ?1, 5, 0, 0), (2, 'anime', 11, 'In the library', ?1, 3, 0, 0)",
                )
                .bind(start + 60_000)
                .execute(&mut *conn)
                .await?;
                sqlx::query(crate::trackers::ids::FROM_COLUMNS).execute(&mut *conn).await?;
                sqlx::query("INSERT INTO library_items (series_id, added_at, updated_at) VALUES (2, 0, 0)")
                    .execute(&mut *conn)
                    .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        let items = airing_today(&db, Mode::Anime).await.unwrap();
        assert_eq!(
            items
                .iter()
                .map(|item| item.title.as_str())
                .collect::<Vec<_>>(),
            ["In the library"]
        );
        // In Local no date of a tracker counts, also not one from before.
        db.set_main(Main::Local);
        assert!(airing_today(&db, Mode::Anime).await.unwrap().is_empty());
    }

    /// What no tracker dates, and everything in Local, goes by the days its releases came.
    #[tokio::test]
    async fn the_releases_give_the_dates_when_no_tracker_does() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let now = now_ms();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO series (id, mode, title_romaji, status, next_airing_at, next_airing_unit, created_at, updated_at) VALUES \
                       (1, 'anime', 'Dated', 'RELEASING', ?1, 9, 0, 0), (2, 'anime', 'Weekly', 'RELEASING', NULL, NULL, 0, 0), \
                       (3, 'anime', 'Late', 'RELEASING', NULL, NULL, 0, 0), (4, 'anime', 'Out', 'RELEASING', NULL, NULL, 0, 0)",
                )
                .bind(now + 2 * DAY_MS)
                .execute(&mut *conn)
                .await?;
                sqlx::query(
                    "INSERT INTO follow_rules (series_id, search_terms, created_at, updated_at) SELECT id, '[]', 0, 0 FROM series",
                )
                .execute(&mut *conn)
                .await?;
                for (id, last, gap) in [(1, 4, 7), (2, 30, 31), (3, 40, 31), (4, 2, 7)] {
                    for back in 0..3_i64 {
                        sqlx::query("INSERT INTO release_dates (series_id, kind, number, out_at) VALUES (?1, 'episode', ?2, ?3)")
                            .bind(id)
                            .bind(8.0 - back as f64)
                            .bind(now - (last + back * gap) * DAY_MS)
                            .execute(&mut *conn)
                            .await?;
                    }
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let said = async || -> Vec<String> {
            let items = followed(&db, Mode::Anime, 14, true).await.unwrap();
            let line = |item: &HomeBlockItem| match item.note {
                Some(HomeNote::Released { unit, .. }) => format!("{} {unit}", item.title),
                Some(HomeNote::Airs { unit, about, .. }) => {
                    format!("{} {} {about}", item.title, unit.unwrap())
                }
                _ => item.title.clone(),
            };
            items.iter().map(line).collect()
        };
        // The one that is late has no hour to show.
        assert_eq!(said().await, ["Out 8", "Dated 8", "Weekly 9 true"]);
        let days = async || -> Vec<String> {
            let found = super::super::days::days(&db, Mode::Anime).await.unwrap();
            found.into_iter().map(|one| one.title).collect()
        };
        assert!(days().await.contains(&"Weekly".to_string()));
        assert!(!days().await.contains(&"Late".to_string()));
        // In Local the date of the tracker does not count, and the releases do.
        db.set_main(Main::Local);
        assert_eq!(said().await, ["Out 8", "Dated 8", "Weekly 9 true"]);
    }

    /// New releases come first, then what is out next. SQLite reads an empty number as 0, so a series with no known next
    /// episode must not say it is episode 0.
    #[tokio::test]
    async fn following_shows_what_came_out_then_what_is_next() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let now = now_ms();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO series (id, mode, title_romaji, next_airing_at, next_airing_unit, created_at, updated_at) VALUES \
                     (1, 'anime', 'Later', ?1 + 20000000, 12.5, 0, 0), (2, 'anime', 'Sooner', ?1 + 10000000, NULL, 0, 0), \
                     (3, 'anime', 'Out', ?1 + 5000000, 9, 0, 0), (4, 'anime', 'Out ten days ago', NULL, NULL, 0, 0), \
                     (5, 'anime', 'Old news', ?1 - 5000, 3, 0, 0)",
                )
                .bind(now)
                .execute(&mut *conn)
                .await?;
                sqlx::query(
                    "INSERT INTO follow_rules (series_id, search_terms, created_at, updated_at) \
                     VALUES (1, '[]', 0, 0), (2, '[]', 0, 0), (3, '[]', 0, 0), (4, '[]', 0, 0), (5, '[]', 0, 0)",
                )
                .execute(&mut *conn)
                .await?;
                sqlx::query(
                    "INSERT INTO units (series_id, kind, number, aired_at) VALUES \
                     (3, 'episode', 7, ?1 - 600000000), (3, 'episode', 8, ?1 - 1000), (3, 'episode', 9, ?1 + 5000000), \
                     (4, 'episode', 2, ?1 - 864000000)",
                )
                .bind(now)
                .execute(&mut *conn)
                .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        let notes = |items: Vec<HomeBlockItem>| -> Vec<(String, Option<HomeNote>)> {
            items
                .into_iter()
                .map(|item| (item.title, item.note))
                .collect()
        };
        let released = |unit, ago| {
            Some(HomeNote::Released {
                unit,
                at: now - ago,
            })
        };
        let airs = |unit, ahead| {
            Some(HomeNote::Airs {
                unit,
                at: now + ahead,
                about: false,
            })
        };
        assert_eq!(
            notes(followed(&db, Mode::Anime, 14, true).await.unwrap()),
            [
                ("Out".to_string(), released(8.0, 1000)),
                ("Out ten days ago".to_string(), released(2.0, 864_000_000)),
                ("Sooner".to_string(), airs(None, 10_000_000)),
                ("Later".to_string(), airs(Some(12.5), 20_000_000)),
            ]
        );
        let week = notes(followed(&db, Mode::Anime, 7, false).await.unwrap());
        assert_eq!(week, [("Out".to_string(), released(8.0, 1000))]);
    }

    /// The builder answers for every section it can fill by itself, also with an empty library.
    #[tokio::test]
    async fn the_builder_previews_every_local_section() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let empty = builder(&db, Mode::Anime, ALLOWED).await.unwrap();
        assert_eq!(empty.previews.len(), HomeBlockType::ALL.len() - 18);
        assert!(
            empty
                .previews
                .iter()
                .all(|one| one.section.items.is_empty())
        );
        assert!(empty.genres.is_empty() && empty.seeds.is_empty());

        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                for sql in [
                    "INSERT INTO torrents (id, infohash, name, save_path, state, mode, size_bytes, added_at, completed_at) VALUES \
                     (7, 'aa', '[SubsPlease] Sousou no Frieren - 05 (1080p) [ABCD1234].mkv', 'x', 'completed', 'anime', 10, 1, 2), \
                     (8, 'bb', 'Still going', 'y', 'downloading', 'anime', 10, 1, NULL)",
                    "INSERT INTO torrent_files (torrent_id, index_in_torrent, relative_path, size_bytes, selected, safety_decision) \
                     VALUES (7, 0, 'a.mkv', 9, 1, 'allow'), (7, 1, 'b.exe', 1, 0, 'deselect')",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let filled = builder(&db, Mode::Anime, ALLOWED).await.unwrap();
        for type_ in [HomeBlockType::RecentlyDownloaded, HomeBlockType::Hero] {
            let found = filled
                .previews
                .iter()
                .find(|one| one.type_ == type_)
                .unwrap();
            assert_eq!(found.section.total, 1);
            let item = &found.section.items[0];
            assert_eq!(item.title, "Sousou no Frieren");
            assert_eq!(item.torrent_id, Some(7));
            assert_eq!(item.safety_badge.as_deref(), Some("skipped"));
        }
    }

    #[tokio::test]
    async fn the_queue_is_shown_in_its_order() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                for sql in [
                    "INSERT INTO series (id, mode, title_romaji, metadata_json, created_at, updated_at) VALUES \
                     (1, 'anime', 'One', NULL, 0, 0), (2, 'anime', 'Adult', '{\"adult\":true}', 0, 0)",
                    "INSERT INTO units (id, series_id, kind, number, duration_s) VALUES (1, 1, 'episode', 1, 1440), (2, 1, 'episode', 2, 1440), \
                     (3, 2, 'episode', 1, 1440), (4, 1, 'episode', 3, NULL)",
                    "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES (1, 'a', 1, 0, 1, 1, 0), (2, 'b', 1, 0, 1, 2, 0)",
                    "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (1, 0.5, 0, 1)",
                    "INSERT INTO play_queue (unit_id, position, added_at) VALUES (2, 1, 0), (1, 2, 0), (3, 3, 0), (4, 4, 0)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let config = HomeBlockConfig::for_type(HomeBlockType::PlayQueue);
        let shown = async |mode| {
            local_section(&db, mode, HomeBlockType::PlayQueue, &config, None, ALLOWED)
                .await
                .unwrap()
        };
        let notes: Vec<_> = shown(Mode::Anime)
            .await
            .items
            .into_iter()
            .map(|item| (item.unit.unwrap().number, item.note.unwrap()))
            .collect();
        let queued = |minutes, here| HomeNote::Queued { minutes, here };
        assert_eq!(
            notes,
            [
                (2.0, queued(Some(24), true)),
                (1.0, HomeNote::Paused { minutes: Some(12) }),
                (3.0, queued(None, false)),
            ]
        );
        assert!(shown(Mode::Manga).await.items.is_empty());
    }

    /// Moving or renaming a section keeps what its source answered; asking something else does not.
    #[tokio::test]
    async fn a_source_answer_survives_a_move_but_not_another_question() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let mut blocks = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        let mut latest = blocks[1].clone();
        latest.id = "latest".into();
        latest.type_ = HomeBlockType::SourceLatest;
        latest.config = HomeBlockConfig::for_type(HomeBlockType::SourceLatest);
        latest.config.source_id = Some("one".into());
        blocks.push(latest);
        let mut blocks = persist::save_layout(&db, Mode::Anime, blocks)
            .await
            .unwrap();
        let answer = Section::cut(vec![named_release("Frieren - 01", Mode::Anime)], 6);
        persist::cache_put(&db, "latest", 1, 2, &answer)
            .await
            .unwrap();

        blocks.rotate_right(1);
        blocks[0].config.title = Some("Fresh".into());
        let mut blocks = persist::save_layout(&db, Mode::Anime, blocks)
            .await
            .unwrap();
        assert_eq!(blocks[0].id, "latest");
        assert!(persist::cache_get(&db, "latest").await.unwrap().is_some());

        blocks[0].config.source_id = Some("two".into());
        persist::save_layout(&db, Mode::Anime, blocks)
            .await
            .unwrap();
        assert!(persist::cache_get(&db, "latest").await.unwrap().is_none());
    }

    /// One episode in three qualities is one card, where the newest stood. A second 1080p of it is something else.
    #[test]
    fn one_episode_in_several_qualities_is_one_card() {
        let hit = |title: &str, seeders: u32, rank: i32| SearchHit {
            title: title.into(),
            magnet: None,
            torrent_url: None,
            infohash: Some(title.into()),
            size_bytes: Some(u64::from(seeders)),
            seeders: Some(seeders),
            leechers: None,
            published_unix: None,
            trusted: false,
            remake: false,
            category: None,
            details_url: None,
            source_id: "one".into(),
            also_on: Vec::new(),
            source_count: 1,
            rank,
        };
        let fold = |hits: Vec<SearchHit>| {
            fold_versions(
                hits.into_iter()
                    .map(|hit| release_item(hit, Mode::Anime))
                    .collect(),
            )
        };
        let items = fold(vec![
            hit("[SubsPlease] One Piece - 1100 (480p) [A].mkv", 5, 0),
            hit("[Other] Dandadan - 12 (1080p).mkv", 9, 0),
            hit("[SubsPlease] One Piece - 1100 (1080p) [B].mkv", 90, 0),
            hit("[SubsPlease] One Piece - 1100 (720p) [C].mkv", 30, 0),
            hit("[SubsPlease] One Piece - 1101 (720p) [D].mkv", 30, 0),
            hit("[Other] One Piece - 1100 (720p).mkv", 30, 0),
            hit("[SubsPlease] One Piece - 1100 (1080p) [E].mkv", 1, 0),
        ]);
        let shown: Vec<_> = items
            .iter()
            .map(|item| (item.size_bytes.unwrap(), item.versions.len()))
            .collect();
        assert_eq!(shown, [(90, 3), (9, 0), (30, 0), (30, 0), (1, 0)]);
        let qualities: Vec<_> = items[0]
            .versions
            .iter()
            .map(|one| lines(&one.parsed))
            .collect();
        assert_eq!(qualities, [1080, 720, 480]);

        // The source's own preference goes before how many share it.
        let items = fold(vec![
            hit("[SubsPlease] One Piece - 1100 (1080p) [B].mkv", 90, 0),
            hit("[SubsPlease] One Piece - 1100 (720p) [C].mkv", 30, 5),
        ]);
        assert_eq!(items[0].size_bytes, Some(30));
    }

    /// A saved layout comes back as it was, and every empty block says why it is empty.
    #[tokio::test]
    async fn an_empty_block_says_why() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let mut blocks = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        for (type_, source_id) in [
            (HomeBlockType::SourceLatest, None),
            (HomeBlockType::SourceLatest, Some("nyaa")),
            (HomeBlockType::TrackerList, None),
        ] {
            let mut block = blocks[1].clone();
            block.id = String::new();
            block.type_ = type_;
            block.config.source_id = source_id.map(Into::into);
            blocks.push(block);
        }
        let saved = persist::save_layout(&db, Mode::Anime, blocks)
            .await
            .unwrap();
        let listed = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        let json = |blocks: &[HomeBlock]| serde_json::to_string(blocks).unwrap();
        assert_eq!(json(&listed), json(&saved));

        let engine = crate::sources::SourceEngine::new().unwrap();
        let mut reasons = Vec::new();
        for block in &listed {
            let data = block_data(&db, Mode::Anime, &block.id, true, &engine, ALLOWED)
                .await
                .unwrap();
            reasons.push(data.empty_reason.unwrap());
        }
        assert_eq!(reasons[..5], ["no_items"; 5]);
        assert_eq!(reasons[5..], ["no_source", "source_off", "no_tracker"]);

        let reset = persist::reset_layout(&db, Mode::Anime).await.unwrap();
        let listed = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        assert_eq!(listed.len(), 5);
        assert_eq!(json(&listed), json(&reset));
    }

    /// Layouts and card styles survive a save, and today's old list is read as the timeline it always was.
    #[tokio::test]
    async fn layouts_are_kept_and_todays_list_is_a_timeline() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let mut blocks = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        assert_eq!(blocks[4].config.layout, HomeLayout::Timeline);
        for (block, layout) in blocks[1..].iter_mut().zip([
            HomeLayout::Feature,
            HomeLayout::Ranked,
            HomeLayout::Compact,
            HomeLayout::List,
        ]) {
            block.config.layout = layout;
        }
        blocks[2].config.card = Some(HomeCard::Spine);
        persist::save_layout(&db, Mode::Anime, blocks)
            .await
            .unwrap();
        let listed = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        let layouts: Vec<_> = listed.iter().map(|block| block.config.layout).collect();
        assert_eq!(listed[2].config.card, Some(HomeCard::Spine));
        assert_eq!(listed[1].config.card, None);
        assert_eq!(
            layouts,
            [
                HomeLayout::Hero,
                HomeLayout::Feature,
                HomeLayout::Ranked,
                HomeLayout::Compact,
                HomeLayout::Timeline
            ]
        );
    }

    /// The picked entrance is kept, `none` too: it is a choice, not the lack of one. The names are the ones the page sends.
    #[tokio::test]
    async fn the_entrance_and_the_newer_layouts_are_kept() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let mut blocks = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        for (block, config) in blocks[1..4].iter_mut().zip([
            r#"{"layout":"week","limit":6,"entrance":"none"}"#,
            r#"{"layout":"deck","limit":6,"entrance":"ripple"}"#,
            r#"{"layout":"mosaic","limit":6}"#,
        ]) {
            block.config = serde_json::from_str(config).unwrap();
        }
        blocks[4].config.card = serde_json::from_str("\"tide\"").unwrap();
        persist::save_layout(&db, Mode::Anime, blocks)
            .await
            .unwrap();
        let listed = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        let kept: Vec<_> = listed[1..4]
            .iter()
            .map(|block| (block.config.layout, block.config.entrance))
            .collect();
        assert_eq!(
            kept,
            [
                (HomeLayout::Week, Some(HomeEntrance::None)),
                (HomeLayout::Deck, Some(HomeEntrance::Ripple)),
                (HomeLayout::Mosaic, None),
            ]
        );
        assert_eq!(listed[4].config.card, Some(HomeCard::Tide));
    }

    /// The welcome on Home names the unit of the first card, so it has to be the one touched last.
    #[tokio::test]
    async fn continue_names_the_unit_you_touched_last() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                for sql in [
                    "INSERT INTO series (id, mode, anilist_id, title_romaji, created_at, updated_at) \
                     VALUES (1, 'anime', 10, 'Older', 0, 0), (2, 'anime', 11, 'Newer', 0, 0)",
            crate::trackers::ids::FROM_COLUMNS,
                    "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 0, 0), (2, 0, 0)",
                    "INSERT INTO units (id, series_id, kind, number) VALUES \
                     (1, 1, 'episode', 3), (2, 2, 'episode', 6), (3, 2, 'episode', 7), (4, 2, 'episode', 8)",
                    "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES \
                     (1, 0.5, 0, 100), (2, 0.9, 0, 200), (3, 0.4, 0, 400), (4, 0.1, 0, 300)",
                    "INSERT INTO files (id, path, size_bytes, mtime, unit_id, unit_to, seen_at, missing_at) VALUES \
                     (1, 'E03', 1, 0, 1, NULL, 0, 5), (2, 'E06-E07', 1, 0, 2, 7, 0, NULL)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let picture = dir.path().join("3.jpg");
        std::fs::write(&picture, b"left here").unwrap();
        let query = sqlx::query("UPDATE progress SET frame_path = ?1 WHERE unit_id IN (1, 3)")
            .bind(picture.to_string_lossy().into_owned());
        db.execute(crate::db::Priority::User, query).await.unwrap();
        let items = continue_items(&db, Mode::Anime, 1).await.unwrap();
        let unit = |number| {
            Some(HomeUnit {
                kind: "episode".into(),
                number,
            })
        };
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].title, "Newer");
        assert_eq!(items[0].unit, unit(7.0));
        assert_eq!(items[0].progress, Some(0.4));
        assert_eq!(items[1].unit, unit(3.0));
        // Episode 7 is in the file of episode 6. The file of the other one is gone.
        assert_eq!((items[0].unit_id, items[0].file_id), (Some(3), Some(2)));
        assert_eq!((items[1].unit_id, items[1].file_id), (Some(1), None));
        assert_eq!(
            items[0].frame.as_deref(),
            Some("data:image/jpeg;base64,bGVmdCBoZXJl")
        );
        assert_eq!(items[1].frame, None);
    }

    /// With *Hide 18+* on, no section and no count has an adult series.
    #[tokio::test]
    async fn adult_series_are_nowhere_while_they_are_hidden() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                for sql in [
                    "INSERT INTO series (id, mode, title_romaji, total_units, next_airing_at, next_airing_unit, metadata_json, created_at, updated_at) \
                     VALUES (1, 'anime', 'Adult', 12, 9000000000000, 9, '{\"adult\":true,\"genres\":[\"Drama\"]}', 0, 0)",
                    "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 0, 0)",
                    "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2)",
                    "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (1, 0.5, 0, 1)",
                    // Got for the series, filed under it, and made from its file by *Share*.
                    "INSERT INTO torrents (id, infohash, name, save_path, state, series_id, added_at) VALUES \
                     (1, 'a', 'Adult - 01', '', 'completed', 1, 0), (2, 'b', 'Adult - 01', '', 'completed', NULL, 0), \
                     (3, 'c', 'Adult - 01', '', 'seeding', NULL, 0)",
                    "INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) VALUES (1, 3, 0, 'a', 1)",
                    "INSERT INTO files (path, size_bytes, mtime, series_id, unit_id, torrent_id, torrent_file_id, seen_at) \
                     VALUES ('a', 1, 0, 1, 1, 2, 1, 0)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let shown = async |allowed: Allowed| {
            let mut full = Vec::new();
            for type_ in HomeBlockType::ALL {
                let config = HomeBlockConfig::for_type(type_);
                let section = local_section(&db, Mode::Anime, type_, &config, None, allowed)
                    .await
                    .unwrap();
                if !section.items.is_empty() || section.numbers.is_some_and(|all| all.series > 0) {
                    full.push(type_);
                }
            }
            full
        };
        assert_eq!(shown(ALLOWED).await, []);
        let open = Allowed {
            hide18: false,
            ..ALLOWED
        };
        assert!(shown(open).await.len() > 5);
    }

    /// A widget keeps its width and words, has only its own layout, and shares a row's worth of settings with any section.
    #[tokio::test]
    async fn widgets_and_widths_survive_a_save() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let block = |type_: HomeBlockType| HomeBlock {
            id: type_.as_str().into(),
            mode: Mode::Anime,
            position: 0,
            type_,
            config: HomeBlockConfig::for_type(type_),
        };
        let mut blocks: Vec<HomeBlock> = HomeBlockType::ALL.into_iter().map(block).collect();
        for one in &mut blocks {
            one.config.width = Some(HomeWidth::TwoThirds);
        }
        let note = blocks.len() - 1;
        blocks[note].config.layout = HomeLayout::Grid;
        blocks[note].config.note = Some("続きは土曜日".into());
        persist::save_layout(&db, Mode::Anime, blocks.clone())
            .await
            .unwrap();
        let listed = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        assert_eq!(listed.len(), HomeBlockType::ALL.len());
        assert!(
            listed
                .iter()
                .all(|one| one.config.width == Some(HomeWidth::TwoThirds))
        );
        assert_eq!(listed[note].config.layout, HomeLayout::Widget);
        assert_eq!(listed[note].config.note.as_deref(), Some("続きは土曜日"));

        blocks[note].config.note = Some("あ".repeat(1001));
        assert!(
            persist::save_layout(&db, Mode::Anime, blocks)
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn widgets_count_the_library_and_know_what_is_next() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let now = now_ms();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO series (id, mode, title_romaji, total_units, next_airing_at, next_airing_unit, created_at, updated_at) VALUES \
                     (1, 'anime', 'Out', 12, ?1 - 5000, 3, 0, 0), (2, 'anime', 'Next week', 12, ?1 + 600000000, 4, 0, 0), \
                     (3, 'anime', 'Tomorrow', NULL, ?1 + 80000000, 9, 0, 0), (4, 'anime', 'Not mine', NULL, ?1 + 1000, 1, 0, 0), \
                     (5, 'manga', 'A manga', NULL, NULL, NULL, 0, 0)",
                )
                .bind(now)
                .execute(&mut *conn)
                .await?;
                for sql in [
                    "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES \
                     (1, 'completed', 0, 0), (2, 'current', 0, 0), (3, 'planning', 0, 0), (5, 'current', 0, 0)",
                    "INSERT INTO units (id, series_id, kind, number) VALUES \
                     (1, 1, 'episode', 1), (2, 1, 'episode', 2), (3, 2, 'episode', 1), (4, 5, 'chapter', 1)",
                    "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (1, 1, 1, 1), (2, 1, 1, 2), (3, 0.5, 0, 3), (4, 1, 1, 4)",
                    "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, superseded_by, seen_at) VALUES \
                     (1, 'a', 100, 0, 1, 1, NULL, 0), (2, 'b', 40, 0, 1, 1, 1, 0), (3, 'c', 10, 0, 1, 1, NULL, 0), \
                     (4, 'd', 7, 0, 2, NULL, NULL, 0), (5, 'e', 9, 0, 5, 4, NULL, 0)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let ask = |kind: HomeBlockType| {
            let db = &db;
            async move {
                local_section(
                    db,
                    Mode::Anime,
                    kind,
                    &HomeBlockConfig::for_type(kind),
                    None,
                    ALLOWED,
                )
                .await
                .unwrap()
            }
        };
        assert_eq!(
            ask(HomeBlockType::WidgetNumbers).await.numbers,
            Some(HomeNumbers {
                series: 3,
                finished: 1,
                done: 2,
                on_disk: 1,
                bytes: 117,
            })
        );
        let titles = |section: Section| -> Vec<String> {
            section.items.into_iter().map(|item| item.title).collect()
        };
        assert_eq!(
            titles(ask(HomeBlockType::WidgetNext).await),
            ["Tomorrow", "Next week"]
        );
        let mut picks = titles(ask(HomeBlockType::WidgetPick).await);
        picks.sort();
        assert_eq!(picks, ["Next week", "Tomorrow"]);
        assert!(titles(ask(HomeBlockType::WidgetClock).await).is_empty());
    }

    /// The table is built again by 0019: what is on Home before it is still there after.
    #[tokio::test]
    async fn the_widget_migration_keeps_your_home() {
        use sqlx::migrate::Migrate as _;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("enten.db");
        drop(crate::db::open(&path).await.unwrap());
        let options = sqlx::sqlite::SqliteConnectOptions::new()
            .filename(&path)
            .foreign_keys(true)
            .collation("ENTEN_PATH", |a, b| a.cmp(b));
        let mut conn = <sqlx::SqliteConnection as sqlx::Connection>::connect_with(&options)
            .await
            .unwrap();
        // Back to how 0017 left it, with a Home on it.
        sqlx::raw_sql("DROP TABLE home_cache; DROP TABLE home_blocks; DELETE FROM _sqlx_migrations WHERE version = 19;")
            .execute(&mut conn)
            .await
            .unwrap();
        sqlx::raw_sql(include_str!("../../migrations/0003_home.sql"))
            .execute(&mut conn)
            .await
            .unwrap();
        sqlx::raw_sql(include_str!("../../migrations/0017_home_sections.sql"))
            .execute(&mut conn)
            .await
            .unwrap();
        sqlx::raw_sql(
            "INSERT INTO home_blocks (id, mode, position, type, config) VALUES \
             ('a', 'anime', 0, 'hero', '{\"layout\":\"hero\",\"limit\":4}'), \
             ('b', 'anime', 1, 'continue', '{\"layout\":\"deck\",\"limit\":5,\"card\":\"tide\",\"title\":\"Mine\"}'), \
             ('c', 'manga', 0, 'plan_list', '{\"layout\":\"list\",\"limit\":6}'); \
             INSERT INTO home_cache VALUES ('b', 1, 2, '{}');",
        )
        .execute(&mut conn)
        .await
        .unwrap();
        sqlx::migrate!("./migrations").run(&mut conn).await.unwrap();
        assert!(
            conn.list_applied_migrations("_sqlx_migrations")
                .await
                .unwrap()
                .iter()
                .any(|one| one.version == 19)
        );
        drop(conn);

        let db = crate::db::open(&path).await.unwrap();
        let anime = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        assert_eq!(anime.len(), 2);
        assert_eq!(anime[1].config.title.as_deref(), Some("Mine"));
        assert_eq!(anime[1].config.card, Some(HomeCard::Tide));
        assert_eq!(anime[1].config.width, None);
        let manga = persist::list_blocks(&db, Mode::Manga).await.unwrap();
        assert_eq!(manga[0].id, "c");
    }
}
