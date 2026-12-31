//! `series_get`: one series with every episode, chapter or volume, where each one is, and what belongs to it.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::Value;
use sqlx::Row;

use super::bridge::{self, SeriesLink};
use super::filler::Marker;
use super::frames;
use super::franchise::{self, StoryPart};
use super::items::{self, LibraryItem, Released, counted_kind};
use super::layout::{
    SeriesName, UnitRef, base_of, is_main, is_page, is_subtitle, layout, strip_ext, unit_of,
};
use super::media::{self, Media, media_columns, media_join};
use super::merging::{self, SeriesPart, landed};
use super::naming::{Homes, Naming};
use super::placing::{self, Placed, PlacedIn};
use super::progress::Progress;
use super::series_name;
use super::sorting::LibraryFile;
use crate::clock::now_ms;
use crate::db::{Db, path_key};
use crate::error::IpcError;
use crate::parse::parse;
use crate::series::Unknown;
use crate::series::detail::{Detail, Freshness};
use crate::series::{NextAiring, SeriesCard, card_of, covers, series_columns, title_key};
use crate::settings::Mode;
use crate::trackers::ids::Ids;
use crate::trackers::ids::{anilist_id_sql, series_of_anilist_sql};
use crate::trackers::media::Media as Entry;
use crate::trackers::{Main, Provider, SeriesRef};

/// *Previously* shows after this long away.
const AWAY_MS: i64 = 14 * 24 * 60 * 60 * 1000;
/// Units *Previously* names.
const RECENT: usize = 3;
/// Series to try next: two rows of covers in a wide window.
const TRY_NEXT: usize = 12;

/// `SeriesDetail` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeriesDetail {
    pub mode: Mode,
    pub series: SeriesCard,
    pub in_library: Option<LibraryItem>,
    pub favorite: bool,
    pub synopsis: Option<String>,
    pub author: Option<String>,
    pub synonyms: Vec<String>,
    pub average_score: Option<i64>,
    /// How new what the main tracker says is.
    pub freshness: Freshness,
    /// Who the facts are from. `None`: from no tracker.
    pub facts_from: Option<Provider>,
    /// Every ID the series has at a tracker.
    pub ids: Vec<SeriesRef>,
    pub folder: Option<String>,
    pub bytes: i64,
    pub player: Option<String>,
    /// Whether filler and recaps are passed over here. `None`: as in the settings.
    pub skip_filler: Option<bool>,
    /// The kind the series is counted in.
    pub counted: String,
    pub units: Vec<Unit>,
    pub extras: Vec<LibraryFile>,
    /// The entries that are one series with this one here, or the numbers of it that are another one (D-93).
    pub parts: Vec<SeriesPart>,
    /// Specials and other series that go after one of its numbers (D-93).
    pub placed: Vec<Placed>,
    /// The place this one has in another series.
    pub placed_in: Option<PlacedIn>,
    /// The parts of its story, in the order to watch or read them.
    pub story: Vec<StoryPart>,
    pub related: Vec<Relation>,
    pub adaptations: Vec<Relation>,
    /// Where the anime ends in the manga, for the adaptations the user said it of (`bridge.rs`).
    pub links: Vec<SeriesLink>,
    pub recommended: Vec<TryNext>,
    pub previously: Option<Previously>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Relation {
    pub relation: String,
    pub series: SeriesCard,
}

/// A series that people who liked this one say to try.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TryNext {
    /// How many more say yes than no, on AniList.
    pub votes: i64,
    /// Where it is on the shelf, when it is there.
    pub status: Option<String>,
    pub series: SeriesCard,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum UnitState {
    Watched,
    InProgress,
    OnDisk,
    Downloading,
    Upcoming,
    Missing,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unit {
    pub id: i64,
    pub kind: String,
    pub number: f64,
    pub volume: Option<i64>,
    pub title: Option<String>,
    pub aired_at: Option<i64>,
    pub duration_s: Option<i64>,
    pub state: UnitState,
    pub progress: Option<Progress>,
    pub file: Option<LibraryFile>,
    pub download: Option<Download>,
    pub marker: Option<Marker>,
    /// It is passed over, and was not begun (`filler.rs`).
    pub skipped: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Download {
    pub kind: &'static str,
    pub id: i64,
    pub fraction: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Previously {
    pub unit: UnitName,
    pub at: i64,
    pub recent: Vec<RecentUnit>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct UnitName {
    pub kind: String,
    pub number: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RecentUnit {
    pub number: f64,
    pub title: Option<String>,
}

/// What `Library::detail` needs to ask AniList again.
pub(super) struct Found {
    pub page: SeriesDetail,
    pub mode: Mode,
    pub anilist_id: Option<i64>,
    pub detail: Option<Detail>,
    pub next_airing_at: Option<i64>,
    pub unknown: Option<Unknown>,
}

fn not_found() -> IpcError {
    IpcError::new("not_found", "that series is not known")
}

pub(super) async fn get(
    db: &Db,
    roots: &[PathBuf],
    naming: &Naming,
    id: i64,
    hide18: bool,
) -> Result<Found, IpcError> {
    let row = sqlx::query(concat!(
        "SELECT ",
        series_columns!(),
        ", s.metadata_from, s.synonyms, (SELECT player_kind FROM series_prefs WHERE series_id = s.id) AS player_kind, \
           (SELECT canon_only FROM series_prefs WHERE series_id = s.id) AS canon_only, \
           EXISTS (SELECT 1 FROM favorites f WHERE f.mode = s.mode AND f.kind = 'series' AND f.ref = s.id) AS favorite \
         FROM series s WHERE s.id = ?1 AND s.id NOT IN (SELECT series_id FROM veiled)",
    ))
    .bind(id)
    .fetch_optional(&db.reader)
    .await?
    .ok_or_else(not_found)?;
    let mode = Mode::from_label(&row.try_get::<String, _>("mode")?);
    let meta: Value = row
        .try_get::<Option<String>, _>("metadata_json")?
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();
    if hide18 && meta.get("adult").and_then(Value::as_bool) == Some(true) {
        return Err(not_found());
    }
    let detail: Option<Detail> = meta
        .get("detail")
        .and_then(|detail| serde_json::from_value(detail.clone()).ok());
    let card = card_of(&row, db.main())?;
    let from: Option<String> = row.try_get("metadata_from")?;
    let name = series_name(db, id).await?.ok_or_else(not_found)?;
    let now = now_ms();

    let (mut units, mut dates) = units(db, id).await?;
    if db.main() == Main::Local {
        // No date of a tracker counts there, also not one from before.
        dates.clear();
        for unit in &mut units {
            unit.aired_at = None;
        }
    }
    let (files, extras, bytes) = files(db, mode, id).await?;
    place_files(&mut units, files);
    let coming = coming(db, mode, &card, &name).await?;
    let next_airing = card.next_airing.as_ref();
    let counted = counted_kind(
        mode,
        units.iter().map(|unit| {
            let used = unit.file.is_some() || unit.progress.is_some();
            (unit.kind.as_str(), used)
        }),
    );
    let released = Released::new(
        card.status.as_deref(),
        next_airing.map(|next| (next.at, next.unit as f64)),
        dates
            .iter()
            .filter(|(kind, ..)| kind == counted)
            .map(|(_, number, at)| (*number, *at)),
        now,
    );
    for unit in &mut units {
        unit.download = coming
            .iter()
            .find(|(held, _)| holds(held, unit))
            .map(|(_, download)| *download);
        unit.state = state(unit, &released);
    }

    let hidden = |media: &Entry| hide18 && media.is_adult;
    let (mut related, mut adaptations) = (Vec::new(), Vec::new());
    let local = local_ids(db, detail.as_ref()).await?;
    let id_of = |media: &Entry| local.get(&media.id).map(|(id, _)| *id);
    for one in detail.iter().flat_map(|detail| &detail.related) {
        if hidden(&one.media) {
            continue;
        }
        let relation = Relation {
            relation: one.relation.clone(),
            series: SeriesCard::from_media(&one.media, id_of(&one.media)),
        };
        if one.mode == mode {
            related.push(relation);
        } else if !matches!(one.relation.as_str(), "CHARACTER" | "OTHER") {
            adaptations.push(relation);
        }
    }
    related.sort_by_key(|one| closeness(&one.relation));
    let anilist_id: Option<i64> = card.anilist_id();
    let story = match anilist_id {
        Some(anilist_id) => franchise::story(db, mode, anilist_id, hide18).await?,
        None => Vec::new(),
    };
    let mut recommended: Vec<TryNext> = detail
        .iter()
        .flat_map(|detail| detail.recommended.iter().flatten())
        .filter(|one| !hidden(&one.media) && Some(one.media.id) != card.anilist_id())
        // Its own seasons have their place already.
        .filter(|one| {
            related
                .iter()
                .map(|near| &near.series)
                .chain(story.iter().map(|part| &part.series))
                .all(|near| near.anilist_id() != Some(one.media.id))
        })
        .map(|one| TryNext {
            votes: one.votes,
            status: local
                .get(&one.media.id)
                .and_then(|(_, status)| status.clone()),
            series: SeriesCard::from_media(&one.media, id_of(&one.media)),
        })
        // What was finished or left is no news.
        .filter(|one| {
            !matches!(
                one.status.as_deref(),
                Some("completed" | "dropped" | "repeating")
            )
        })
        .take(TRY_NEXT)
        .collect();
    let others = related.iter_mut().chain(&mut adaptations);
    let others = others.map(|one| &mut one.series);
    let next = recommended.iter_mut().map(|one| &mut one.series);
    covers::dress(db, mode, others.chain(next)).await?;

    let first = units
        .iter()
        .filter_map(|unit| unit.file.as_ref())
        .chain(&extras)
        .find(|file| !file.missing);
    let (placed, placed_in) = placing::of_series(db, id, hide18).await?;
    Ok(Found {
        page: SeriesDetail {
            mode,
            in_library: items::one(db, id).await?,
            favorite: row.try_get("favorite")?,
            synopsis: detail.as_ref().and_then(|detail| detail.synopsis.clone()),
            author: detail.as_ref().and_then(|detail| detail.author.clone()),
            synonyms: serde_json::from_str(&row.try_get::<String, _>("synonyms")?)
                .unwrap_or_default(),
            average_score: detail.as_ref().and_then(|detail| detail.score),
            freshness: Freshness::Fresh,
            facts_from: from.as_deref().and_then(Provider::from_label),
            ids: Ids::read(row.try_get::<Option<String>, _>("ids")?.as_deref())
                .all()
                .to_vec(),
            folder: first.map(|file| folder_of(&file.path, roots, &naming.homes(mode))),
            bytes,
            player: row.try_get("player_kind")?,
            skip_filler: row.try_get("canon_only")?,
            counted: counted.to_string(),
            previously: previously(&units, now),
            units,
            extras,
            parts: merging::parts(db, id).await?,
            placed,
            placed_in,
            story,
            related,
            adaptations,
            links: bridge::of_series(db, id, hide18).await?,
            recommended,
            series: card.clone(),
        },
        mode,
        anilist_id,
        detail,
        next_airing_at: next_airing.map(|next: &NextAiring| next.at),
        unknown: meta
            .get("unknown")
            .and_then(|unknown| serde_json::from_value(unknown.clone()).ok()),
    })
}

type Dates = Vec<(String, f64, i64)>;

async fn units(db: &Db, series_id: i64) -> Result<(Vec<Unit>, Dates), IpcError> {
    let rows = sqlx::query(
        "SELECT u.id, u.kind, u.number, u.volume, u.title, u.aired_at, u.duration_s, p.unit_id IS NOT NULL AS begun, \
                p.position_s, p.page, p.pages, p.fraction, p.completed, p.completed_at, p.updated_at, u.marker, \
                COALESCE(p.fraction, 0) = 0 AND COALESCE(p.completed, 0) = 0 AND u.id IN (SELECT unit_id FROM skipped) AS skipped \
         FROM units u LEFT JOIN progress p ON p.unit_id = u.id WHERE u.series_id = ?1 ORDER BY u.kind, u.number",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    let mut dates = Vec::new();
    let units = rows
        .iter()
        .map(|row| {
            let id = row.try_get("id")?;
            let begun: bool = row.try_get("begun")?;
            let unit = Unit {
                id,
                kind: row.try_get("kind")?,
                number: row.try_get("number")?,
                volume: row.try_get("volume")?,
                title: row.try_get("title")?,
                aired_at: row.try_get("aired_at")?,
                duration_s: row.try_get("duration_s")?,
                state: UnitState::Missing,
                progress: begun.then(|| Progress::of(id, row)).transpose()?,
                file: None,
                download: None,
                marker: row.try_get("marker")?,
                skipped: row.try_get("skipped")?,
            };
            if let Some(at) = unit.aired_at {
                dates.push((unit.kind.clone(), unit.number, at));
            }
            Ok(unit)
        })
        .collect::<Result<_, sqlx::Error>>()?;
    Ok((units, dates))
}

/// The files of the units, the best one of each unit first in line, then the files that are nobody's, and the bytes of
/// what is on disk. A chapter of images is one file with the path of its folder.
async fn files(
    db: &Db,
    mode: Mode,
    series_id: i64,
) -> Result<(HashMap<i64, LibraryFile>, Vec<LibraryFile>, i64), IpcError> {
    // What is there comes first, and what was replaced last.
    let rows = sqlx::query(concat!(
        "SELECT f.id, f.path, f.size_bytes, f.added_at, f.missing_at IS NOT NULL AS missing, f.origin, f.unit_id, f.unit_to, t.infohash, \
                json_extract(f.quality, '$.res') AS res, json_extract(f.quality, '$.group') AS grp, ",
        media_columns!(),
        ", f.mtime, EXISTS (SELECT 1 FROM file_frames p WHERE p.file_id = f.id AND p.size_bytes = f.size_bytes AND p.mtime = f.mtime AND p.found = 1) AS still \
          FROM files f LEFT JOIN torrents t ON t.id = f.torrent_id ",
        media_join!(),
        "WHERE f.series_id = ?1 ORDER BY missing, f.superseded_by IS NOT NULL, f.id",
    ))
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    let mut all: Vec<(Option<i64>, LibraryFile)> = Vec::new();
    let mut folders: HashMap<(String, bool), usize> = HashMap::new();
    let mut bytes = 0;
    for row in &rows {
        let path: String = row.try_get("path")?;
        let size: i64 = row.try_get("size_bytes")?;
        let missing: bool = row.try_get("missing")?;
        if !missing {
            bytes += size;
        }
        if is_subtitle(&path) {
            continue;
        }
        let page = mode == Mode::Manga && is_page(&path);
        let path = match Path::new(&path).parent().filter(|_| page) {
            Some(folder) => folder.to_string_lossy().into_owned(),
            None => path,
        };
        if page {
            let key = (path_key(&path), missing);
            if let Some(&at) = folders.get(&key) {
                all[at].1.bytes += size;
                continue;
            }
            folders.insert(key, all.len());
        }
        let (marks, problem) = media::told(Media::read(row)?.as_ref());
        let id: i64 = row.try_get("id")?;
        let still = if row.try_get("still")? {
            Some(frames::still_url(id, size, row.try_get("mtime")?))
        } else {
            None
        };
        all.push((
            row.try_get("unit_id")?,
            LibraryFile {
                id,
                name: base_of(&path).to_string(),
                path,
                bytes: size,
                missing,
                origin: row.try_get("origin")?,
                resolution: row.try_get("res")?,
                group: row.try_get("grp")?,
                unit_to: row.try_get("unit_to")?,
                infohash: row.try_get("infohash")?,
                marks,
                problem,
                still,
                added_at: row.try_get("added_at")?,
            },
        ));
    }
    let mut mine: HashMap<i64, LibraryFile> = HashMap::new();
    let mut extras = Vec::new();
    for (unit, file) in all {
        match unit {
            Some(unit) if !mine.contains_key(&unit) => {
                mine.insert(unit, file);
            }
            // A file that is gone and has a copy in its place is no news.
            _ if file.missing => {}
            _ => extras.push(file),
        }
    }
    Ok((mine, extras, bytes))
}

/// A file with several units is linked to the first. The others have it too.
fn place_files(units: &mut [Unit], mut files: HashMap<i64, LibraryFile>) {
    let mut spans = Vec::new();
    for unit in units.iter_mut() {
        unit.file = files.remove(&unit.id);
        if let Some(file) = &unit.file
            && let Some(to) = file.unit_to
        {
            spans.push((unit.kind.clone(), unit.number, to, file.clone()));
        }
    }
    for (kind, from, to, file) in spans {
        for unit in units.iter_mut() {
            let inside = unit.kind == kind && unit.number > from && unit.number <= to;
            if inside && unit.file.as_ref().is_none_or(|own| own.missing) {
                unit.file = Some(file.clone());
            }
        }
    }
}

fn holds(held: &UnitRef, unit: &Unit) -> bool {
    unit.kind == held.kind.as_str()
        && unit.number >= held.number
        && unit.number <= held.to.unwrap_or(held.number)
}

/// [`coming`], for who has only the ID.
pub(super) async fn coming_for(
    db: &Db,
    id: i64,
) -> Result<Vec<(&'static str, f64, f64)>, IpcError> {
    let row = sqlx::query(concat!(
        "SELECT ",
        series_columns!(),
        " FROM series s WHERE s.id = ?1"
    ))
    .bind(id)
    .fetch_optional(&db.reader)
    .await?;
    let (Some(row), Some(name)) = (row, series_name(db, id).await?) else {
        return Ok(Vec::new());
    };
    let mode = Mode::from_label(&row.try_get::<String, _>("mode")?);
    let coming = coming(db, mode, &card_of(&row, db.main())?, &name).await?;
    Ok(coming
        .into_iter()
        .map(|(unit, _)| {
            let last = unit.to.unwrap_or(unit.number);
            (unit.kind.as_str(), unit.number, last)
        })
        .collect())
}

/// [`downloads`] of a series, with those of the entries that are part of it and without what belongs to another one.
async fn coming(
    db: &Db,
    mode: Mode,
    card: &SeriesCard,
    name: &SeriesName,
) -> Result<Vec<(UnitRef, Download)>, IpcError> {
    let rules = merging::rules(db).await?;
    let mut out = Vec::new();
    let mut from = vec![name.id];
    from.extend(rules.parts_of(name.id).map(|rule| rule.from_id));
    from.dedup();
    for id in from {
        let found = if id == name.id {
            downloads(db, mode, card, name).await?
        } else {
            let row = sqlx::query(concat!(
                "SELECT ",
                series_columns!(),
                " FROM series s WHERE s.id = ?1"
            ))
            .bind(id)
            .fetch_one(&db.reader)
            .await?;
            let Some(name) = series_name(db, id).await? else {
                continue;
            };
            downloads(db, mode, &card_of(&row, db.main())?, &name).await?
        };
        out.extend(found.into_iter().filter_map(|(unit, download)| {
            let (series_id, unit) = landed(&rules, id, Some(unit));
            Some((unit.filter(|_| series_id == name.id)?, download))
        }));
    }
    Ok(out)
}

/// What is on its way: the downloads that were got for this series, and the ones whose name says it is this one.
async fn downloads(
    db: &Db,
    mode: Mode,
    card: &SeriesCard,
    series: &SeriesName,
) -> Result<Vec<(UnitRef, Download)>, IpcError> {
    type Row = (i64, Option<i64>, String, f64);
    let torrents: Vec<Row> = sqlx::query_as(
        "SELECT id, series_id, COALESCE(release_title, name), \
                CASE WHEN size_bytes > 0 THEN min(1.0, CAST(done_bytes AS REAL) / size_bytes) ELSE 0.0 END \
         FROM torrents WHERE mode = ?1 AND (series_id IS NULL OR series_id = ?2) \
           AND state IN ('metadata', 'queued', 'downloading', 'scanning', 'paused')",
    )
    .bind(mode.as_str())
    .bind(series.id)
    .fetch_all(&db.reader)
    .await?;
    let direct: Vec<Row> = sqlx::query_as(
        "SELECT id, series_id, filename, \
                CASE WHEN size_bytes > 0 THEN min(1.0, CAST(done_bytes AS REAL) / size_bytes) ELSE 0.0 END \
         FROM http_transfers WHERE mode = ?1 AND (series_id IS NULL OR series_id = ?2) \
           AND state IN ('queued', 'downloading', 'scanning', 'paused')",
    )
    .bind(mode.as_str())
    .bind(series.id)
    .fetch_all(&db.reader)
    .await?;
    let titles: HashSet<_> = [Some(&card.title), card.title_romaji.as_ref()]
        .into_iter()
        .flatten()
        .filter_map(|title| title_key(title, mode))
        .collect();
    let ours = |row: &Row| {
        row.1.is_some() || title_key(&row.2, mode).is_some_and(|key| titles.contains(&key))
    };

    let mut out = Vec::new();
    for (id, _, name, fraction) in torrents.iter().filter(|row| ours(row)) {
        let download = Download {
            kind: "torrent",
            id: *id,
            fraction: *fraction,
        };
        let inside: Vec<String> = sqlx::query_scalar(
            "SELECT relative_path FROM torrent_files WHERE torrent_id = ?1 AND selected = 1 ORDER BY index_in_torrent",
        )
        .bind(id)
        .fetch_all(&db.reader)
        .await?;
        if inside.is_empty() {
            // Its list of files has not come yet.
            out.extend(named(mode, name).map(|unit| (unit, download)));
            continue;
        }
        let mut series = series.clone();
        series.shift = super::shift_of(db, mode, &series, *id, name, &inside).await?;
        let places = layout(mode, Some(&series), name, &inside);
        out.extend(
            places
                .into_iter()
                .zip(&inside)
                .filter(|(_, file)| {
                    is_main(mode, file) || (mode == Mode::Manga && is_page(file.as_str()))
                })
                .filter_map(|(place, _)| Some((place.unit?, download))),
        );
    }
    for (id, _, name, fraction) in direct.iter().filter(|row| ours(row)) {
        let places = layout(mode, Some(series), name, std::slice::from_ref(name));
        let unit = places.into_iter().next().and_then(|place| place.unit);
        out.extend(unit.map(|unit| {
            let download = Download {
                kind: "direct",
                id: *id,
                fraction: *fraction,
            };
            (unit, download)
        }));
    }
    Ok(out)
}

pub(super) fn named(mode: Mode, release: &str) -> Option<UnitRef> {
    unit_of(mode, strip_ext(release), &parse(release, mode))
}

fn state(unit: &Unit, released: &Released) -> UnitState {
    let progress = unit.progress.as_ref();
    if progress.is_some_and(|progress| progress.completed) {
        UnitState::Watched
    } else if progress.is_some_and(|progress| progress.fraction > 0.0) {
        UnitState::InProgress
    } else if unit.file.as_ref().is_some_and(|file| !file.missing) {
        UnitState::OnDisk
    } else if unit.download.is_some() {
        UnitState::Downloading
    } else if released.has(&unit.kind, unit.number, unit.aired_at) {
        UnitState::Missing
    } else {
        UnitState::Upcoming
    }
}

/// Where you stopped, after two weeks away and with something left.
fn previously(units: &[Unit], now: i64) -> Option<Previously> {
    let seen: Vec<(&Unit, &Progress)> = units
        .iter()
        .filter(|unit| matches!(unit.state, UnitState::Watched | UnitState::InProgress))
        .filter_map(|unit| Some((unit, unit.progress.as_ref()?)))
        .collect();
    let at = seen.iter().map(|(_, progress)| progress.updated_at).max()?;
    let (last, _) = seen.iter().max_by(|(a, x), (b, y)| {
        // Many marked at once have one time: the furthest is where you are.
        (x.updated_at, a.number)
            .partial_cmp(&(y.updated_at, b.number))
            .unwrap_or(std::cmp::Ordering::Equal)
    })?;
    let left = units.iter().any(|unit| {
        unit.kind == last.kind
            && !unit.skipped
            && !matches!(unit.state, UnitState::Watched | UnitState::Upcoming)
    });
    if now - at < AWAY_MS || !left {
        return None;
    }
    let mut done: Vec<&(&Unit, &Progress)> = seen
        .iter()
        .filter(|(unit, progress)| progress.completed && unit.kind == last.kind)
        .collect();
    done.sort_by(|(a, x), (b, y)| {
        y.completed_at
            .cmp(&x.completed_at)
            .then(b.number.total_cmp(&a.number))
    });
    done.truncate(RECENT);
    done.sort_by(|(a, _), (b, _)| a.number.total_cmp(&b.number));
    Some(Previously {
        unit: UnitName {
            kind: last.kind.clone(),
            number: last.number,
        },
        at,
        recent: done
            .into_iter()
            .map(|(unit, _)| RecentUnit {
                number: unit.number,
                title: unit.title.clone(),
            })
            .collect(),
    })
}

/// What comes before and after first, then what is beside it.
fn closeness(relation: &str) -> u8 {
    match relation {
        "PREQUEL" => 0,
        "SEQUEL" => 1,
        "PARENT" => 2,
        "SIDE_STORY" => 3,
        "ALTERNATIVE" => 4,
        "SPIN_OFF" => 5,
        "SUMMARY" | "COMPILATION" | "CONTAINS" => 6,
        "CHARACTER" | "OTHER" => 8,
        _ => 7,
    }
}

/// The series AniList names that are known here, by their id there: the local id, and the shelf when it is in the library.
async fn local_ids(
    db: &Db,
    detail: Option<&Detail>,
) -> Result<HashMap<i64, (i64, Option<String>)>, IpcError> {
    let ids: Vec<i64> = detail
        .iter()
        .flat_map(|detail| {
            let related = detail.related.iter().map(|one| one.media.id);
            related.chain(detail.recommended.iter().flatten().map(|one| one.media.id))
        })
        .collect();
    let rows: Vec<(i64, i64, Option<String>)> = sqlx::query_as(concat!(
        "SELECT ",
        anilist_id_sql!("s"),
        ", s.id, l.list_status FROM series s \
         LEFT JOIN library_items l ON l.series_id = s.id AND l.deleted_at IS NULL \
         WHERE s.id IN ",
        series_of_anilist_sql!("?1"),
        " AND s.id NOT IN (SELECT series_id FROM veiled)",
    ))
    .bind(crate::db::json_ids(&ids))
    .fetch_all(&db.reader)
    .await?;
    let known = rows.into_iter();
    Ok(known
        .map(|(there, id, status)| (there, (id, status)))
        .collect())
}

/// The folder of the series, or wherever the file is.
fn folder_of(path: &str, roots: &[PathBuf], homes: &Homes) -> String {
    let path = Path::new(path);
    let inside = roots.iter().find_map(|root| homes.of(path, root));
    inside
        .or_else(|| path.parent().map(Path::to_path_buf))
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, Priority};
    use crate::trackers::media::MediaDetail;
    use crate::trackers::media::{Media, MediaTitle};

    async fn rig(sql: &[&'static str]) -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for one in sql {
            db.execute(Priority::User, sqlx::query(*one)).await.unwrap();
        }
        (dir, db)
    }

    fn roots() -> [PathBuf; 2] {
        ["/lib/anime".into(), "/lib/manga".into()]
    }

    #[tokio::test]
    async fn each_unit_says_where_it_is() {
        let (_dir, db) = rig(&[
            "INSERT INTO series (id, mode, anilist_id, title_romaji, total_units, status, next_airing_at, next_airing_unit, created_at, updated_at) VALUES \
             (1, 'anime', 5, 'Frieren', 8, 'RELEASING', 9000000000000, 8, 0, 0)",
            crate::trackers::ids::FROM_COLUMNS,
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2), (3, 1, 'episode', 3), \
             (4, 1, 'episode', 4), (5, 1, 'episode', 5), (6, 1, 'episode', 6), (7, 1, 'episode', 7), (8, 1, 'episode', 8)",
            "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (1, 1, 1, 50), (2, 0.4, 0, 60)",
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, unit_to, seen_at, missing_at, quality) VALUES \
             (1, '/lib/anime/Frieren/Season 01/a.mkv', 10, 0, 1, 1, NULL, 0, NULL, '{\"res\":\"1080p\",\"group\":\"SubsPlease\"}'), \
             (2, '/lib/anime/Frieren/Season 01/b.mkv', 20, 0, 1, 3, 4, 0, NULL, NULL), \
             (3, '/lib/anime/Frieren/Season 01/a2.mkv', 30, 0, 1, 1, NULL, 0, NULL, NULL), \
             (4, '/lib/anime/Frieren/Season 01/b.ass', 1, 0, 1, 3, NULL, 0, NULL, NULL), \
             (5, '/lib/anime/Frieren/Season 01/e.mkv', 40, 0, 1, 6, NULL, 0, 99, NULL), \
             (6, '/lib/anime/Frieren/Extras/nced.mkv', 5, 0, 1, NULL, NULL, 0, NULL, NULL)",
            "INSERT INTO torrents (id, infohash, name, save_path, state, size_bytes, done_bytes, added_at, mode) VALUES \
             (1, 'x', '[Group] Frieren - 05 (1080p).mkv', 'p', 'downloading', 100, 25, 0, 'anime'), \
             (2, 'y', '[Group] Other - 07 (1080p).mkv', 'p', 'downloading', 100, 25, 0, 'anime')",
            "UPDATE files SET torrent_id = 2, added_at = 70 WHERE id = 1",
            // One that was here before Enten kept it.
            "UPDATE files SET added_at = NULL WHERE id = 2",
        ])
        .await;
        let found = get(&db, &roots(), &Naming::default(), 1, true)
            .await
            .unwrap()
            .page;
        let came = |at: usize| found.units[at].file.as_ref().map(|file| file.added_at);
        assert_eq!(
            (came(0), came(2), came(4)),
            (Some(Some(70)), Some(None), None)
        );
        let states: Vec<UnitState> = found.units.iter().map(|unit| unit.state).collect();
        assert_eq!(
            states,
            [
                UnitState::Watched,
                UnitState::InProgress,
                UnitState::OnDisk,
                UnitState::OnDisk,
                UnitState::Downloading,
                UnitState::Missing,
                UnitState::Missing,
                UnitState::Upcoming,
            ]
        );
        let first = found.units[0].file.as_ref().unwrap();
        assert_eq!(
            (first.id, first.group.as_deref()),
            (1, Some("SubsPlease")),
            "a watched one is still on disk"
        );
        assert_eq!(
            first.infohash.as_deref(),
            Some("y"),
            "the torrent that brought it"
        );
        assert_eq!(found.units[2].file.as_ref().unwrap().infohash, None);
        assert!(found.units[5].file.as_ref().unwrap().missing);
        assert_eq!(found.units[4].download.unwrap().fraction, 0.25);
        // The second copy and the ending are extras. The subtitle is not.
        let extras: Vec<i64> = found.extras.iter().map(|file| file.id).collect();
        assert_eq!((extras, found.bytes), (vec![3, 6], 66));
        assert!(
            found
                .folder
                .unwrap()
                .replace('\\', "/")
                .ends_with("/lib/anime/Frieren")
        );
        assert!(found.in_library.is_none() && !found.favorite);
    }

    #[tokio::test]
    async fn a_chapter_of_images_is_one_file_and_volumes_are_counted() {
        let (_dir, db) = rig(&[
            "INSERT INTO series (id, mode, title_romaji, total_units, total_volumes, status, created_at, updated_at) VALUES \
             (1, 'manga', 'Berserk', 2, 2, 'RELEASING', 0, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'chapter', 1), (2, 1, 'chapter', 2), (3, 1, 'volume', 1), (4, 1, 'volume', 2)",
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES \
             (1, '/lib/manga/Berserk/Chapters/c001/1.png', 10, 0, 1, 1, 0), (2, '/lib/manga/Berserk/Chapters/c001/2.png', 20, 0, 1, 1, 0)",
        ])
        .await;
        let found = get(&db, &roots(), &Naming::default(), 1, true)
            .await
            .unwrap()
            .page;
        let file = found.units[0].file.as_ref().unwrap();
        assert_eq!((file.name.as_str(), file.bytes), ("c001", 30));
        assert!(found.extras.is_empty());
        assert_eq!(found.counted, "chapter");
        db.execute(
            Priority::User,
            sqlx::query("UPDATE files SET unit_id = 3 WHERE series_id = 1"),
        )
        .await
        .unwrap();
        let found = get(&db, &roots(), &Naming::default(), 1, true)
            .await
            .unwrap()
            .page;
        assert_eq!(found.counted, "volume");
    }

    #[tokio::test]
    async fn adult_series_stay_out_and_the_other_mode_is_an_adaptation() {
        let media = |id, romaji: &str, is_adult| Media {
            id,
            is_adult,
            title: MediaTitle {
                romaji: Some(romaji.into()),
                ..MediaTitle::default()
            },
            ..Media::default()
        };
        let (_dir, db) = rig(&[
            "INSERT INTO series (id, mode, anilist_id, title_romaji, created_at, updated_at) VALUES \
             (20, 'anime', 9, 'Seen', 0, 0), (21, 'anime', 10, 'Planned', 0, 0)",
            crate::trackers::ids::FROM_COLUMNS,
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (20, 'completed', 0, 0), (21, 'planning', 0, 0)",
        ])
        .await;
        let edge = |relation: &str, kind: &str, media: Media| {
            let media = serde_json::to_value(media).unwrap();
            let mut node = media.as_object().unwrap().clone();
            node.insert("type".into(), kind.into());
            serde_json::json!({ "relationType": relation, "node": node })
        };
        let liked = |votes: i64, media: Media| {
            let node = edge("", "ANIME", media)["node"].clone();
            serde_json::json!({ "rating": votes, "mediaRecommendation": node })
        };
        let answer = serde_json::json!({
            "id": 1, "title": { "romaji": "One" },
            "relations": { "edges": [
                edge("SEQUEL", "ANIME", media(2, "Two", false)),
                edge("SIDE_STORY", "ANIME", media(3, "Adult", true)),
                edge("PREQUEL", "ANIME", media(4, "Zero", false)),
                edge("SOURCE", "MANGA", media(5, "The manga", false)),
                edge("CHARACTER", "MANGA", media(6, "A cameo", false)),
            ] },
            "recommendations": { "nodes": [
                liked(9, media(2, "Two", false)),
                liked(8, media(7, "Next", false)),
                liked(7, media(8, "Adult too", true)),
                liked(6, media(9, "Seen", false)),
                liked(5, media(10, "Planned", false)),
            ] },
        });
        let answer: MediaDetail = serde_json::from_value(answer).unwrap();
        let id = crate::series::detail::keep(&db, Mode::Anime, answer)
            .await
            .unwrap();
        let names = |all: &[Relation]| -> Vec<String> {
            all.iter().map(|one| one.series.title.clone()).collect()
        };
        let found = get(&db, &roots(), &Naming::default(), id, true)
            .await
            .unwrap()
            .page;
        assert_eq!(names(&found.related), ["Zero", "Two"]);
        assert_eq!(names(&found.adaptations), ["The manga"]);
        let next: Vec<_> = found
            .recommended
            .iter()
            .map(|one| {
                (
                    one.series.anilist_id().unwrap(),
                    one.votes,
                    one.status.as_deref(),
                )
            })
            .collect();
        assert_eq!(next, [(7, 8, None), (10, 5, Some("planning"))]);
        assert_eq!(found.recommended[1].series.series_id, Some(21));
        let shown = get(&db, &roots(), &Naming::default(), id, false)
            .await
            .unwrap()
            .page;
        assert_eq!(shown.related.len(), 3);
        assert_eq!(shown.recommended.len(), 3);

        db.execute(
            Priority::User,
            sqlx::query("UPDATE series SET metadata_json = '{\"adult\":true}'"),
        )
        .await
        .unwrap();
        let hidden = get(&db, &roots(), &Naming::default(), id, true).await;
        assert_eq!(hidden.err().map(|e| e.code).as_deref(), Some("not_found"));
        assert!(
            get(&db, &roots(), &Naming::default(), id, false)
                .await
                .is_ok()
        );
    }

    fn seen(number: f64, completed: bool, at: i64) -> Unit {
        Unit {
            id: number as i64,
            kind: "episode".into(),
            number,
            volume: None,
            title: Some(format!("T{number}")),
            aired_at: None,
            duration_s: None,
            state: if completed {
                UnitState::Watched
            } else {
                UnitState::InProgress
            },
            progress: Some(Progress {
                unit_id: number as i64,
                position_s: None,
                page: None,
                pages: None,
                fraction: if completed { 1.0 } else { 0.5 },
                completed,
                completed_at: completed.then_some(at),
                updated_at: at,
            }),
            file: None,
            download: None,
            marker: None,
            skipped: false,
        }
    }

    #[test]
    fn previously_comes_after_two_weeks_with_something_left() {
        let mut units: Vec<Unit> = (1..=4)
            .map(|number| seen(f64::from(number), true, 100))
            .collect();
        units.push(seen(5.0, false, 200));
        assert!(previously(&units, 200 + AWAY_MS - 1).is_none());
        let found = previously(&units, 200 + AWAY_MS).unwrap();
        assert_eq!((found.unit.number, found.at), (5.0, 200));
        let recent: Vec<f64> = found.recent.iter().map(|one| one.number).collect();
        assert_eq!(recent, [2.0, 3.0, 4.0]);
        units.pop();
        assert!(
            previously(&units, 100 + AWAY_MS).is_none(),
            "nothing is left"
        );
        assert!(previously(&[], AWAY_MS).is_none());
    }
}
