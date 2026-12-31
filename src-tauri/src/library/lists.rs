//! The library as a file, and back (`docs/reference/library.md` §6.14-4): JSON with everything, CSV for a spreadsheet, and
//! the XML that MyAnimeList and most trackers read.

mod csv;
mod mal;
mod put;

use std::collections::HashMap;
use std::io::Read;

use chrono::{Local, NaiveDate, TimeZone};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use super::again;
use super::items::{self, LibraryItem, ListStatus};
use super::merging;
use crate::clock::now_ms;
use crate::db::Db;
use crate::error::IpcError;
use crate::series::parts::Rule;
use crate::settings::Mode;
use crate::trackers::ids::{anilist_id_sql, mal_id_sql};
use crate::trackers::media::{Media, MediaTitle};

pub(super) use self::put::{Placed, in_library, place, put};

/// A list bigger than this is something else.
const MOST_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ListFormat {
    Json,
    Csv,
    Mal,
}

/// One AniList entry of a list, as the JSON has it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Entry {
    pub mode: Mode,
    #[serde(default)]
    pub anilist_id: Option<i64>,
    #[serde(default)]
    pub mal_id: Option<i64>,
    pub title: String,
    #[serde(default)]
    pub title_user: Option<String>,
    #[serde(default)]
    pub format: Option<String>,
    #[serde(default)]
    pub year: Option<i64>,
    #[serde(default)]
    pub total: Option<i64>,
    #[serde(default)]
    pub total_volumes: Option<i64>,
    pub status: ListStatus,
    /// Out of 10.
    #[serde(default)]
    pub score: Option<f64>,
    /// The first so many episodes or chapters, for a list that has no more than a count.
    #[serde(default)]
    pub done: u32,
    #[serde(default)]
    pub done_volumes: u32,
    /// Every one that was watched or read, and when.
    #[serde(default)]
    pub watched: Vec<Watched>,
    /// Every time one was done, also the ones of before it was begun again.
    #[serde(default)]
    pub times: Vec<Watched>,
    #[serde(default)]
    pub started_at: Option<i64>,
    #[serde(default)]
    pub completed_at: Option<i64>,
    #[serde(default)]
    pub finish_by: Option<i64>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub categories: Vec<String>,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default)]
    pub repeats: i64,
    #[serde(default)]
    pub added_at: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, FromRow)]
pub(super) struct Watched {
    pub kind: String,
    pub number: f64,
    #[serde(default)]
    pub at: Option<i64>,
}

impl Entry {
    fn empty(mode: Mode) -> Self {
        Self {
            mode,
            anilist_id: None,
            mal_id: None,
            title: String::new(),
            title_user: None,
            format: None,
            year: None,
            total: None,
            total_volumes: None,
            status: ListStatus::Planning,
            score: None,
            done: 0,
            done_volumes: 0,
            watched: Vec::new(),
            times: Vec::new(),
            started_at: None,
            completed_at: None,
            finish_by: None,
            note: None,
            tags: Vec::new(),
            categories: Vec::new(),
            favorite: false,
            repeats: 0,
            added_at: None,
        }
    }

    /// What AniList would say of it, as far as the list knows. AniList is asked for the rest later.
    pub fn media(&self) -> Option<Media> {
        let anime = self.mode == Mode::Anime;
        Some(Media {
            id: self.anilist_id?,
            id_mal: self.mal_id,
            format: self.format.clone(),
            episodes: self.total.filter(|_| anime),
            chapters: self.total.filter(|_| !anime),
            volumes: self.total_volumes,
            season_year: self.year,
            title: MediaTitle {
                romaji: Some(self.title.clone()),
                english: None,
                native: None,
            },
            ..Default::default()
        })
    }
}

/// The JSON file.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Whole {
    app: String,
    version: u32,
    #[serde(default)]
    exported_at: i64,
    series: Vec<Entry>,
}

/// `ListLook` in `ipc.md`: what a file has, before anything is written.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListLook {
    pub format: ListFormat,
    pub total: usize,
    pub anime: usize,
    pub manga: usize,
    /// How many are in the library already.
    pub known: usize,
    /// How many AniList has to be asked about, because the file only has their MyAnimeList id.
    pub to_ask: usize,
    /// The ones that say no id. They are left out.
    pub nameless: Vec<String>,
}

/// `ListExported` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListExported {
    pub path: String,
    pub series: usize,
    /// The ones MyAnimeList does not have.
    pub left: Vec<String>,
}

/// `ListImported` in `ipc.md`.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListImported {
    pub added: usize,
    pub changed: usize,
    /// They were in the library already and stay as they were.
    pub kept: usize,
    /// Neither AniList nor this app knows them, or AniList did not answer.
    pub left: Vec<String>,
    /// The library as it was before, for the way back.
    pub before: Option<String>,
}

fn unreadable(message: &str) -> IpcError {
    IpcError::new("list_unreadable", message.to_string())
}

/// What a file says, whatever it is called.
pub(super) fn read(bytes: &[u8]) -> Result<(ListFormat, Vec<Entry>), IpcError> {
    let mut text = Vec::new();
    // MyAnimeList exports `.xml.gz`.
    let done = if bytes.starts_with(&[0x1f, 0x8b]) {
        flate2::read::GzDecoder::new(bytes)
            .take(MOST_BYTES)
            .read_to_end(&mut text)
    } else {
        bytes.take(MOST_BYTES).read_to_end(&mut text)
    };
    done.map_err(|e| unreadable(&e.to_string()))?;
    let text = String::from_utf8_lossy(&text);
    let text = text.trim_start_matches('\u{feff}').trim_start();
    let (format, entries) = match text.chars().next() {
        Some('{') => {
            let whole: Whole =
                serde_json::from_str(text).map_err(|e| unreadable(&e.to_string()))?;
            (ListFormat::Json, whole.series)
        }
        Some('<') => (ListFormat::Mal, mal::read(text)?),
        _ => (ListFormat::Csv, csv::read(text)?),
    };
    if entries.is_empty() {
        return Err(unreadable("there is no series in it"));
    }
    Ok((format, entries))
}

/// The text of a file, and the titles that are not in it.
pub(super) fn write(
    format: ListFormat,
    entries: Vec<Entry>,
) -> Result<(String, usize, Vec<String>), IpcError> {
    let all = entries.len();
    match format {
        ListFormat::Json => {
            let whole = Whole {
                app: "enten".into(),
                version: 1,
                exported_at: now_ms(),
                series: entries,
            };
            let text = serde_json::to_string_pretty(&whole)
                .map_err(|e| IpcError::new("internal", e.to_string()))?;
            Ok((text, all, Vec::new()))
        }
        ListFormat::Csv => Ok((csv::write(&entries), all, Vec::new())),
        ListFormat::Mal => {
            let (known, unknown): (Vec<Entry>, Vec<Entry>) =
                entries.into_iter().partition(|one| one.mal_id.is_some());
            let left = unknown.into_iter().map(|one| one.title).collect();
            Ok((mal::write(&known), known.len(), left))
        }
    }
}

/// The day of a moment, on this computer. Trackers know no hours.
fn day_of(at: Option<i64>) -> Option<String> {
    let at = Local.timestamp_millis_opt(at?).single()?;
    Some(at.format("%Y-%m-%d").to_string())
}

fn moment_of(day: &str) -> Option<i64> {
    let day = NaiveDate::parse_from_str(day.trim(), "%Y-%m-%d").ok()?;
    let start = day.and_hms_opt(0, 0, 0)?.and_local_timezone(Local);
    Some(start.earliest()?.timestamp_millis()).filter(|at| *at >= 0)
}

#[derive(FromRow)]
struct Facts {
    id: i64,
    anilist_id: Option<i64>,
    mal_id: Option<i64>,
    title_romaji: String,
    format: Option<String>,
    season_year: Option<i64>,
    total_units: Option<i64>,
    total_volumes: Option<i64>,
    repeat_count: i64,
}

/// Everything in the library of these modes. A series that was joined from several entries is several again: no other
/// program knows it as one.
pub(super) async fn gather(db: &Db, modes: &[Mode]) -> Result<Vec<Entry>, IpcError> {
    let facts: Vec<Facts> = sqlx::query_as(concat!(
        "SELECT s.id, ",
        anilist_id_sql!("s"),
        " AS anilist_id, ",
        mal_id_sql!("s"),
        " AS mal_id, s.title_romaji, s.format, s.season_year, s.total_units, s.total_volumes, \
           COALESCE(l.repeat_count, 0) AS repeat_count \
         FROM series s LEFT JOIN library_items l ON l.series_id = s.id",
    ))
    .fetch_all(&db.reader)
    .await?;
    let facts: HashMap<i64, Facts> = facts.into_iter().map(|one| (one.id, one)).collect();
    let rows: Vec<(i64, String, f64, Option<i64>)> = sqlx::query_as(
        "SELECT u.series_id, u.kind, u.number, MIN(done.at) FROM ( \
           SELECT unit_id, completed_at AS at FROM progress WHERE completed = 1 UNION ALL SELECT unit_id, completed_at FROM done_before) done \
         JOIN units u ON u.id = done.unit_id GROUP BY u.id ORDER BY u.series_id, u.kind, u.number",
    )
    .fetch_all(&db.reader)
    .await?;
    let mut watched: HashMap<i64, Vec<Watched>> = HashMap::new();
    for (series, kind, number, at) in rows {
        let one = Watched { kind, number, at };
        watched.entry(series).or_default().push(one);
    }
    let mut times = again::moments(db).await?;
    let rules = merging::rules(db).await?;
    let names: Vec<(i64, String)> = sqlx::query_as("SELECT id, name FROM collections")
        .fetch_all(&db.reader)
        .await?;
    let names: HashMap<i64, String> = names.into_iter().collect();
    let mut out = Vec::new();
    for mode in modes {
        for item in items::list(db, *mode, false).await? {
            let from = out.len();
            let mut mine = watched.remove(&item.series_id).unwrap_or_default();
            let mut always: Vec<Watched> = times
                .remove(&item.series_id)
                .unwrap_or_default()
                .into_iter()
                .map(|(kind, number, at)| Watched { kind, number, at })
                .collect();
            // The last part first, so that each takes what begins with it.
            let mut parts: Vec<_> = rules
                .parts_of(item.series_id)
                .filter(|rule| rule.is_merge())
                .collect();
            parts.reverse();
            let joined = !parts.is_empty();
            for rule in parts {
                let there = take(&mut mine, rule);
                let then = take(&mut always, rule);
                if let Some(facts) = facts.get(&rule.from_id) {
                    out.push(entry(&item, facts, (there, then), true));
                }
            }
            if let Some(facts) = facts.get(&item.series_id) {
                out.push(entry(&item, facts, (mine, always), joined));
            }
            for one in &mut out[from..] {
                let names = item.categories.iter().filter_map(|one| names.get(&one.id));
                one.categories = names.cloned().collect();
            }
        }
    }
    Ok(out)
}

/// The ones that belong to a joined part, counted as it counts. The others stay.
fn take(all: &mut Vec<Watched>, rule: &Rule) -> Vec<Watched> {
    let (there, here) = std::mem::take(all)
        .into_iter()
        .partition::<Vec<Watched>, _>(|one| one.kind == rule.unit && one.number >= rule.first);
    *all = here;
    let count = |one: Watched| Watched {
        number: one.number - rule.shift as f64,
        ..one
    };
    there.into_iter().map(count).collect()
}

/// `apart`: only a part of what the library has as one, so its shelf is worked out from its own count.
fn entry(
    item: &LibraryItem,
    facts: &Facts,
    (watched, times): (Vec<Watched>, Vec<Watched>),
    apart: bool,
) -> Entry {
    let count = |kind: &str| watched.iter().filter(|one| one.kind == kind).count() as u32;
    let done = count("episode") + count("chapter");
    let total = facts
        .total_units
        .filter(|_| !apart || facts.id != item.series_id);
    let mut status = status_of(&item.status);
    if apart {
        let all = total.is_some_and(|total| total > 0 && i64::from(done) >= total);
        status = match status {
            ListStatus::Current if all => ListStatus::Completed,
            ListStatus::Current | ListStatus::Completed if done == 0 => ListStatus::Planning,
            status => status,
        };
    }
    Entry {
        mode: item.mode,
        anilist_id: facts.anilist_id,
        mal_id: facts.mal_id,
        title: facts.title_romaji.clone(),
        title_user: item
            .title_user
            .clone()
            .filter(|_| facts.id == item.series_id),
        format: facts.format.clone(),
        year: facts.season_year,
        total,
        total_volumes: facts.total_volumes,
        status,
        score: item.score,
        done,
        done_volumes: count("volume"),
        watched,
        times,
        started_at: item.started_at,
        completed_at: item
            .completed_at
            .filter(|_| status == ListStatus::Completed),
        finish_by: item.finish_by,
        note: item.note.clone(),
        tags: item.tags.clone(),
        categories: Vec::new(),
        favorite: item.favorite.is_some(),
        repeats: facts.repeat_count,
        added_at: Some(item.added_at),
    }
}

fn status_of(label: &str) -> ListStatus {
    serde_json::from_value(serde_json::json!(label)).unwrap_or(ListStatus::Current)
}

#[cfg(test)]
mod tests;
