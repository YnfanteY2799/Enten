//! Which series, and which episode or chapter of it, a release is. It never guesses: the name has to be one of the names
//! of a series, and the number has to be certain.

use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use regex::Regex;
use sqlx::Row;

use super::types::FollowRule;
use crate::db::{Db, json_ids};
use crate::error::IpcError;
use crate::library;
use crate::parse::{ParsedRelease, is_cjk_kana_or_hangul, normalize_title};
use crate::series::parts::Rules as Parts;
use crate::series::relations::{self, Graph};
use crate::series::{season_key, title_key};
use crate::settings::Mode;
use crate::trackers::ids::Ids;
use crate::trackers::media::Media;

/// A shorter name could be anything.
const SHORTEST: usize = 4;
/// No story has more seasons. It only ends a circle.
const MOST_SEASONS: usize = 40;

/// What a release is.
#[derive(Debug, Clone, PartialEq)]
pub struct Found {
    /// The series here, after what was put together or apart.
    pub series_id: i64,
    pub kind: &'static str,
    pub from: f64,
    pub to: f64,
    /// The entry its name says, and the number it says: what filing starts from.
    pub entry: i64,
    pub said: f64,
}

impl Found {
    pub fn is_one(&self) -> bool {
        self.from == self.to
    }

    pub fn has(&self, kind: &str, number: f64) -> bool {
        self.kind == kind && number >= self.from && number <= self.to
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum Read {
    /// No name of a followed series.
    Other,
    Found(Found),
    /// It has the name of this one, and still it is not taken.
    Miss(i64, &'static str),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum How {
    /// It names the entry.
    Own,
    /// It names the season of which the entry is only the second or third part.
    Part,
}

#[derive(Debug, Clone)]
struct Name {
    entry: i64,
    season: u32,
    how: How,
}

#[derive(Debug, Clone, Default)]
struct Entry {
    total: Option<f64>,
    /// How many episodes the seasons before it have. `None`: not known.
    before: Option<f64>,
    /// The same, of the parts of its season before it.
    before_part: Option<f64>,
    ended: bool,
    single: bool,
    novel: bool,
}

/// Every name that counts, for all rules of a mode.
#[derive(Debug, Default)]
pub struct Book {
    names: HashMap<String, Vec<Name>>,
    entries: HashMap<i64, Entry>,
    /// The other names of series in the library that are not followed. Too loose to say that a release is one of them.
    loose: HashMap<String, Vec<i64>>,
    /// What the user said a name is.
    picks: HashMap<String, i64>,
    parts: Parts,
    ruled: HashSet<i64>,
    /// What to search for, by series.
    queries: HashMap<i64, Vec<String>>,
}

/// One row of `series`.
struct Series {
    id: i64,
    titles: Vec<String>,
    synonyms: Vec<String>,
    entry: Entry,
    anilist: Option<i64>,
    on_shelf: bool,
}

fn bare(key: &str) -> String {
    key.replace(' ', "")
}

fn is_long_enough(key: &str) -> bool {
    key.chars().count() >= SHORTEST || key.chars().any(is_cjk_kana_or_hangul)
}

/// What a title is also called: `X II` and `X 2` are the second season, and `X Part 2` is a part of the season of `X`.
fn variants(key: &str, season: u32, serial: bool) -> Vec<(String, u32, How)> {
    static PART: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"^(.+) (?:part|cour) (?:[2-9]|ii|iii|iv)$").ok());
    static NTH: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"^(.+) (ii|iii|iv|[2-9])$").ok());
    let mut out = vec![(key.to_string(), season, How::Own)];
    if let Some(found) = PART.as_ref().and_then(|part| part.captures(key)) {
        out.push((found[1].to_string(), season, How::Part));
        return out;
    }
    if season == 1
        && serial
        && let Some(found) = NTH.as_ref().and_then(|nth| nth.captures(key))
    {
        let nth = match &found[2] {
            "ii" => 2,
            "iii" => 3,
            "iv" => 4,
            digit => digit.parse().unwrap_or(1),
        };
        out.push((found[1].to_string(), nth, How::Own));
    }
    out
}

/// The season a title says, without the part.
pub fn season_in(titles: &[String], mode: Mode) -> u32 {
    titles
        .iter()
        .filter_map(|title| title_key(title, mode))
        .flat_map(|(key, season)| variants(&key, season, true))
        .map(|(_, season, _)| season)
        .max()
        .unwrap_or(1)
}

/// The titles say that it is only the second or a later part of a season.
pub fn is_part(titles: &[String], mode: Mode) -> bool {
    titles
        .iter()
        .filter_map(|title| title_key(title, mode))
        .flat_map(|(key, season)| variants(&key, season, true))
        .any(|(_, _, how)| how == How::Part)
}

fn titles_of(media: &Media) -> Vec<String> {
    media.titles().map(str::to_string).collect()
}

/// Everything that comes before these entries, as far as the graph knows.
fn all_before(graph: &Graph, from: impl Iterator<Item = i64>) -> Vec<i64> {
    let mut seen: HashSet<i64> = HashSet::new();
    let mut next: Vec<i64> = from.collect();
    while let Some(at) = next.pop() {
        for id in graph.prequels(at) {
            if seen.insert(id) {
                next.push(id);
            }
        }
    }
    seen.into_iter().collect()
}

/// What the seasons before an entry have, and the parts of its own season. `media` is what is known of the entries
/// of [`all_before`].
fn before(
    graph: &Graph,
    media: &HashMap<i64, Media>,
    anilist: i64,
    season: u32,
    mode: Mode,
) -> (Option<f64>, Option<f64>) {
    let (mut all, mut same, mut is_same) = (0.0, 0.0, true);
    let mut seen = HashSet::from([anilist]);
    let mut at = anilist;
    for _ in 0..MOST_SEASONS {
        // One that was never asked about could have others before it.
        if !graph.was_asked(at) {
            return (None, None);
        }
        let earlier = graph.prequels(at);
        if earlier.is_empty() {
            return (Some(all), Some(same));
        }
        let known: HashMap<i64, &Media> = earlier
            .iter()
            .filter_map(|id| Some((*id, media.get(id)?)))
            .collect();
        let is_serial = |media: &&Media| {
            matches!(
                media.format.as_deref(),
                Some("TV" | "TV_SHORT" | "ONA") | None
            )
        };
        let mut serials = known.values().copied().filter(is_serial);
        let next = match (serials.next(), serials.next()) {
            (Some(one), None) => one,
            // A film between two seasons counts for nothing.
            (None, None) if known.len() == 1 && earlier.len() == 1 => {
                let Some(film) = known.values().copied().next() else {
                    return (None, None);
                };
                film
            }
            _ => return (None, None),
        };
        if !seen.insert(next.id) {
            return (None, None);
        }
        if is_serial(&next) {
            let Some(count) = next.episodes.filter(|count| *count > 0) else {
                return (None, None);
            };
            all += count as f64;
            is_same = is_same && season_in(&titles_of(next), mode) == season;
            if is_same {
                same += count as f64;
            }
        }
        at = next.id;
    }
    (None, None)
}

impl Book {
    /// The names of these rules, and of the other series in the library: a release that could be one of those is not certain.
    pub async fn load(db: &Db, mode: Mode, rules: &[FollowRule]) -> Result<Self, IpcError> {
        let mut conn = db.reader.acquire().await?;
        let parts = Parts::read(&mut conn).await?;
        drop(conn);
        let ruled: HashSet<i64> = rules.iter().map(|rule| rule.series_id).collect();
        let mut book = Self {
            parts,
            ruled,
            ..Self::default()
        };
        let ids: Vec<i64> = book.ruled.iter().copied().collect();
        let all = series(db, mode, &ids).await?;
        let graph = if mode == Mode::Anime {
            Some(Graph::load(db, mode).await?)
        } else {
            None
        };
        // What was put into a followed series, or came out of another one, has its names under that one.
        let mut wanted: HashSet<i64> = book.ruled.clone();
        for rule in book.parts.all() {
            if book.ruled.contains(&rule.into_id) {
                wanted.insert(rule.from_id);
            }
        }
        // The seasons before the followed ones: one question for all of them, not one for each season of each.
        let earlier = match &graph {
            Some(graph) => {
                let mine = all.iter().filter(|one| wanted.contains(&one.id));
                let ids = all_before(graph, mine.filter_map(|one| one.anilist));
                relations::media_of(db, &ids).await?
            }
            None => HashMap::new(),
        };
        for mut one in all {
            let is_mine = wanted.contains(&one.id);
            if !is_mine && !one.on_shelf {
                continue;
            }
            let serial = !one.entry.single;
            let season = season_in(&one.titles, mode);
            if is_mine && let (Some(graph), Some(anilist)) = (&graph, one.anilist) {
                let known = before(graph, &earlier, anilist, season, mode);
                (one.entry.before, one.entry.before_part) = known;
            }
            let mut names: Vec<String> = one.titles.clone();
            if let Some(rule) = rules.iter().find(|rule| rule.series_id == one.id) {
                names.extend(rule.names.iter().cloned());
                book.queries.insert(one.id, queries(&names, mode));
            }
            if is_mine {
                names.extend(one.synonyms.iter().cloned());
            } else {
                for synonym in &one.synonyms {
                    let of = book
                        .loose
                        .entry(bare(&normalize_title(synonym)))
                        .or_default();
                    of.push(one.id);
                }
            }
            for title in &names {
                book.name(one.id, title, mode, serial);
            }
            book.entries.insert(one.id, one.entry);
        }
        let picks: Vec<(String, i64)> = sqlx::query_as(
            "SELECT a.normalized, a.series_id FROM series_aliases a JOIN series s ON s.id = a.series_id \
             WHERE s.mode = ?1 AND a.source = 'user'",
        )
        .bind(mode.as_str())
        .fetch_all(&db.reader)
        .await?;
        book.picks = picks
            .into_iter()
            .map(|(key, id)| (bare(&key), id))
            .collect();
        Ok(book)
    }

    fn name(&mut self, entry: i64, title: &str, mode: Mode, serial: bool) {
        let (parsed, season) = match title_key(title, mode) {
            Some((key, season)) => (Some(key), season),
            None => (None, 1),
        };
        // The parser takes the number of "Zom 100" for an episode.
        for key in parsed.into_iter().chain([normalize_title(title)]) {
            if !is_long_enough(&key) {
                continue;
            }
            for (key, season, how) in variants(&key, season, serial) {
                let of = self.names.entry(bare(&key)).or_default();
                let known = |one: &Name| one.entry == entry && one.season == season;
                if !of.iter().any(known) {
                    of.push(Name { entry, season, how });
                }
            }
        }
    }

    /// What to search a source for, to find the releases of a series.
    pub fn queries(&self, series_id: i64) -> &[String] {
        self.queries
            .get(&series_id)
            .map(Vec::as_slice)
            .unwrap_or_default()
    }

    /// The number in the entry, from the one the release says. `season` is the one it says.
    fn number(&self, name: &Name, season: Option<u32>, said: f64) -> Result<f64, &'static str> {
        let entry = self.entries.get(&name.entry).cloned().unwrap_or_default();
        let fits = |number: f64| {
            number >= 1.0 && entry.total.is_none_or(|total| number < total.floor() + 1.0)
        };
        let absolute = || {
            entry
                .before
                .filter(|before| *before > 0.0)
                .map(|before| said - before)
                .filter(|number| fits(*number))
        };
        if season.is_none() && name.season > 1 {
            // "X - 33": of a series with seasons before this one, it counts all of them.
            return match entry.before {
                None => Err("not_sure"),
                Some(before) if said <= before => Err("other_season"),
                Some(_) => absolute().ok_or("no_such_number"),
            };
        }
        let earlier = match name.how {
            How::Own => 0.0,
            How::Part => entry.before_part.ok_or("not_sure")?,
        };
        let number = said - earlier;
        if fits(number) {
            return Ok(number);
        }
        match absolute() {
            Some(number) => Ok(number),
            None if number < 1.0 => Err(if earlier > 0.0 {
                "other_season"
            } else {
                "extra"
            }),
            None => Err("no_such_number"),
        }
    }

    fn place(
        &self,
        name: &Name,
        parsed: &ParsedRelease,
        title: &str,
        mode: Mode,
    ) -> Result<Found, &'static str> {
        let entry = self.entries.get(&name.entry).cloned().unwrap_or_default();
        if mode == Mode::Manga && entry.novel != is_novel(title) {
            return Err("other_kind");
        }
        let season = parsed.season.filter(|_| mode == Mode::Anime);
        let named = library::unit_named(mode, title);
        let (kind, from, to) = match (named, entry.total) {
            (Some(unit), _) if !(entry.single && mode == Mode::Anime) => unit,
            (_, _) if entry.single && !library::is_extra(title) => (main_kind(mode), 1.0, 1.0),
            (Some(unit), _) => unit,
            // A whole season, that does not say how many.
            (None, Some(total)) if parsed.is_batch && name.how == How::Own => {
                (main_kind(mode), 1.0, total)
            }
            _ => return Err("no_number"),
        };
        // 12.5 is a recap.
        if mode == Mode::Anime && from.fract() != 0.0 {
            return Err("extra");
        }
        let first = if kind == "volume" {
            from
        } else {
            self.number(name, season, from)?
        };
        let last = first + (to - from);
        if last > first && first != from {
            // Which of its files is which would be a guess.
            return Err("not_sure");
        }
        let (series_id, shift) = self.parts.land(name.entry, Some((kind, first)));
        Ok(Found {
            series_id,
            kind,
            from: first + shift as f64,
            to: last + shift as f64,
            entry: name.entry,
            said: from,
        })
    }

    fn picked(&self, keys: &[String], season: Option<u32>) -> Option<i64> {
        keys.iter().find_map(|key| {
            let whole = season_key(key, season.unwrap_or(1));
            self.picks.get(&bare(&whole)).copied()
        })
    }

    /// The series in the library that a release could be of, also when it is not certain.
    pub fn could_be(&self, parsed: &ParsedRelease, mode: Mode) -> Vec<i64> {
        let season = parsed.season.filter(|_| mode == Mode::Anime);
        let keys = keys_of(parsed);
        let mut out: Vec<i64> = match self.picked(&keys, season) {
            Some(entry) => vec![entry],
            None => {
                let named = keys.iter().filter_map(|key| self.names.get(&bare(key)));
                let named = named
                    .flatten()
                    .filter(|name| season.is_none_or(|season| season == name.season))
                    .map(|name| name.entry);
                let loose = keys.iter().filter_map(|key| self.loose.get(&bare(key)));
                named.chain(loose.flatten().copied()).collect()
            }
        };
        for id in &mut out {
            *id = self.parts.whole(*id);
        }
        out.sort_unstable();
        out.dedup();
        out
    }

    /// `title` is the name of the release as the source has it.
    pub fn read(&self, title: &str, parsed: &ParsedRelease, mode: Mode) -> Read {
        let season = parsed.season.filter(|_| mode == Mode::Anime);
        let keys = keys_of(parsed);
        let picked = self.picked(&keys, season);
        let names: Vec<Name> = match picked {
            Some(entry) if self.entries.contains_key(&entry) => vec![Name {
                entry,
                season: season.unwrap_or(1),
                how: How::Own,
            }],
            // It is another series, and the user said so.
            Some(_) => return Read::Other,
            None => {
                let known = keys.iter().filter_map(|key| self.names.get(&bare(key)));
                known
                    .flatten()
                    .filter(|name| {
                        mode == Mode::Manga || season.is_none_or(|season| season == name.season)
                    })
                    .cloned()
                    .collect()
            }
        };
        let mut found: Vec<Found> = Vec::new();
        let mut missed: Option<(i64, &'static str)> = None;
        for name in &names {
            match self.place(name, parsed, title, mode) {
                Ok(one) => {
                    let same =
                        |other: &Found| (other.series_id, other.from) == (one.series_id, one.from);
                    if !found.iter().any(same) {
                        found.push(one);
                    }
                }
                Err(reason) => {
                    let whole = self.parts.whole(name.entry);
                    // Of two reasons, the one that says that it could have been one of these.
                    if self.ruled.contains(&whole)
                        && missed.is_none_or(|(_, known)| known != "not_sure")
                    {
                        missed = Some((whole, reason));
                    }
                }
            }
        }
        let ended = |one: &Found| {
            self.entries
                .get(&one.entry)
                .is_some_and(|entry| entry.ended)
        };
        let (mine, others): (Vec<Found>, Vec<Found>) = found
            .into_iter()
            .partition(|one| self.ruled.contains(&one.series_id));
        let mut mine = mine.into_iter();
        match (mine.next(), mine.next()) {
            (None, _) if others.is_empty() => {
                missed.map_or(Read::Other, |(series, reason)| Read::Miss(series, reason))
            }
            (None, _) => Read::Other,
            (Some(one), Some(_)) => Read::Miss(one.series_id, "not_sure"),
            // One that is over does not come out again, as long as this one still runs.
            (Some(one), None) if others.iter().all(|other| ended(other) && !ended(&one)) => {
                Read::Found(one)
            }
            (Some(one), None) => Read::Miss(one.series_id, "not_sure"),
        }
    }
}

/// The names a release has, as they are compared.
fn keys_of(parsed: &ParsedRelease) -> Vec<String> {
    let mut keys: Vec<String> = Vec::new();
    for title in std::iter::once(&parsed.title).chain(&parsed.alt_titles) {
        let key = normalize_title(title);
        if !key.is_empty() && !keys.contains(&key) {
            keys.push(key);
        }
    }
    keys
}

pub fn main_kind(mode: Mode) -> &'static str {
    match mode {
        Mode::Anime => "episode",
        Mode::Manga => "chapter",
    }
}

/// Novels and their manga have the same names.
pub fn is_novel(title: &str) -> bool {
    static NOVEL: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"(?i)\b(?:novels?|ln|wn|epub)\b").ok());
    NOVEL.as_ref().is_some_and(|novel| novel.is_match(title))
}

/// The first two names a source can be asked for, without the season, and the ones the user added.
fn queries(names: &[String], mode: Mode) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for name in names {
        let Some((title, key)) = crate::series::title_of(name, mode) else {
            continue;
        };
        // Sources list releases by names in Latin letters.
        if !key.chars().any(|c| c.is_ascii_alphanumeric()) {
            continue;
        }
        if out.iter().all(|known| normalize_title(known) != key) {
            out.push(title);
        }
    }
    out.truncate(4);
    out
}

/// The ones in the library, the ones in `also`, and what belongs to another one.
async fn series(db: &Db, mode: Mode, also: &[i64]) -> Result<Vec<Series>, IpcError> {
    let rows = sqlx::query(concat!(
        "SELECT s.id, s.title_user, s.title_english, s.title_romaji, s.title_native, COALESCE(s.synonyms, '[]') AS synonyms, \
                s.status, s.format, s.total_units, ",
        crate::trackers::ids::ids_sql!("s"),
        " AS ids, EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL) AS on_shelf \
         FROM series s WHERE s.mode = ?1 AND ( \
           EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL) \
           OR EXISTS (SELECT 1 FROM series_parts p WHERE p.from_id = s.id) \
           OR s.id IN (SELECT value FROM json_each(?2)))",
    ))
    .bind(mode.as_str())
    .bind(json_ids(also))
    .fetch_all(&db.reader)
    .await?;
    rows.iter().map(read_series).collect()
}

fn read_series(row: &sqlx::sqlite::SqliteRow) -> Result<Series, IpcError> {
    let mut titles: Vec<String> = Vec::new();
    for column in [
        "title_user",
        "title_romaji",
        "title_english",
        "title_native",
    ] {
        let title: Option<String> = row.try_get(column)?;
        if let Some(title) = title.filter(|title| !title.trim().is_empty()) {
            titles.push(title);
        }
    }
    let synonyms: String = row.try_get("synonyms")?;
    let status: Option<String> = row.try_get("status")?;
    let format: Option<String> = row.try_get("format")?;
    let total: Option<i64> = row.try_get("total_units")?;
    let ids = Ids::read(row.try_get::<Option<String>, _>("ids")?.as_deref());
    Ok(Series {
        id: row.try_get("id")?,
        titles,
        synonyms: serde_json::from_str(&synonyms).unwrap_or_default(),
        entry: Entry {
            total: total.filter(|total| *total > 0).map(|total| total as f64),
            before: None,
            before_part: None,
            ended: matches!(status.as_deref(), Some("FINISHED" | "CANCELLED")),
            single: total == Some(1)
                || matches!(format.as_deref(), Some("MOVIE" | "ONE_SHOT")) && total.is_none(),
            novel: format.as_deref() == Some("NOVEL"),
        },
        anilist: ids.anilist(),
        on_shelf: row.try_get("on_shelf")?,
    })
}
