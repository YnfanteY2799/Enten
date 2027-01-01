//! Everything For you goes by, read in one go. Nothing is asked of anybody.

use std::collections::{BTreeMap, HashMap, HashSet};

use sqlx::Row;
use sqlx::sqlite::SqliteRow;

use super::dismissed::Dismissed;
use super::{Start, Wishes};
use crate::db::{Db, json_ids};
use crate::error::IpcError;
use crate::series::detail::Recommended;
use crate::series::relations::{Graph, media_of};
use crate::series::{SeriesCard, card_of, people, series_columns};
use crate::settings::Mode;
use crate::trackers::ids::{Ids, series_of_anilist_sql};
use crate::trackers::media::Media;
use crate::trackers::{Provider, SeriesRef};

const WEEK_MS: i64 = 7 * 24 * 60 * 60 * 1000;
/// Of the studios and authors nobody follows, the works of this many are looked through.
const MAKERS_LOOKED_AT: usize = 12;

/// One series of the library.
#[derive(Debug, Clone)]
pub struct Shelved {
    pub id: i64,
    pub card: SeriesCard,
    pub refs: Vec<SeriesRef>,
    pub status: String,
    pub score: Option<f64>,
    pub loved: bool,
    pub completed_at: Option<i64>,
    /// Its place in the plan: the starred ones first, then in the user's order, then by when they came.
    pub plan: (bool, i64, i64),
    pub done: u32,
    pub started: u32,
    /// How many of its episodes or chapters are here.
    pub held: u32,
    pub minutes: f64,
    pub start: Option<Start>,
    /// The best liked first.
    pub tips: Vec<Recommended>,
    author: Option<String>,
}

impl Shelved {
    pub fn finished(&self) -> bool {
        matches!(self.status.as_str(), "completed" | "repeating")
    }

    pub fn begun(&self) -> bool {
        self.done > 0 || self.started > 0
    }

    /// Nothing of it was watched or read, and it was not put away.
    fn is_new(&self) -> bool {
        matches!(self.status.as_str(), "planning" | "current") && !self.begun()
    }
}

/// A studio, or who writes or draws.
#[derive(Debug, Clone)]
pub struct Hand {
    pub person_id: Option<i64>,
    pub name: String,
    pub studio: bool,
    /// The user follows them, or has a heart for them.
    pub followed: bool,
    /// How many of theirs were finished.
    pub seen: u32,
}

/// A series the user did not begin.
#[derive(Debug, Clone)]
pub struct Candidate {
    pub card: SeriesCard,
    /// Of the library: where it is in [`Facts::shelf`].
    pub shelved: Option<usize>,
    /// The places in [`Facts::shelf`] of what people liked who say to try it, the place it has there, with the votes.
    pub tips: Vec<(usize, i64)>,
    /// What it goes on with.
    pub after: Option<usize>,
    /// The places in [`Facts::hands`] of who made it.
    pub hands: Vec<usize>,
    pub this_week: bool,
}

pub struct Facts {
    pub wishes: Wishes,
    /// The library, without what may not be shown and what is incognito.
    pub shelf: Vec<Shelved>,
    pub hands: Vec<Hand>,
    pub candidates: Vec<Candidate>,
    /// When something starts that goes on with a finished one, by its place in the shelf.
    pub coming: HashMap<usize, i64>,
    /// *Not interested*, by place in the shelf.
    pub left: HashSet<usize>,
    pub dismissed: i64,
}

impl Facts {
    /// 0 to 1: how much the user liked one they know.
    pub fn liking(&self, one: &Shelved) -> f64 {
        let heart = if one.loved { 0.3 } else { 0.0 };
        let base = match one.score.filter(|_| self.wishes.scores) {
            Some(score) => score / 10.0,
            None if one.finished() => 0.6,
            None => 0.3,
        };
        (base + heart).clamp(0.0, 1.0)
    }

    /// The finished ones, the best liked first, and of those the last finished.
    pub fn finished(&self) -> Vec<usize> {
        let mut all: Vec<usize> = (0..self.shelf.len())
            .filter(|&at| self.shelf[at].finished())
            .collect();
        all.sort_by(|&a, &b| {
            let (one, two) = (&self.shelf[a], &self.shelf[b]);
            self.liking(two)
                .total_cmp(&self.liking(one))
                .then_with(|| two.completed_at.cmp(&one.completed_at))
                .then_with(|| one.card.title.cmp(&two.card.title))
        });
        all
    }

    /// What AniList may be asked about: what was finished, and what has a good score.
    pub fn seeds(&self) -> Vec<i64> {
        let scored = self.shelf.iter().filter(|one| {
            !one.finished()
                && one.status != "dropped"
                && one.score.is_some_and(|score| score >= 7.0)
        });
        let finished = self.finished().into_iter().map(|at| &self.shelf[at]);
        finished.chain(scored).map(|one| one.id).collect()
    }
}

fn words<T: serde::de::DeserializeOwned>(
    row: &SqliteRow,
    column: &str,
) -> Result<Option<T>, sqlx::Error> {
    let raw: Option<String> = row.try_get(column)?;
    Ok(raw.and_then(|raw| serde_json::from_str(&raw).ok()))
}

fn count(row: &SqliteRow, column: &str) -> Result<u32, sqlx::Error> {
    let value: Option<i64> = row.try_get(column)?;
    Ok(value.and_then(|n| u32::try_from(n).ok()).unwrap_or(0))
}

/// The whole library of a mode, and of each whether it may not be shown or is incognito.
async fn shelf(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<(Shelved, bool)>, IpcError> {
    let rows = sqlx::query(concat!(
        "WITH un AS ( \
           SELECT u.id, u.series_id, u.kind, u.number, u.duration_s, COALESCE(p.completed, 0) AS completed, \
                  COALESCE(p.completed, 0) = 0 AND COALESCE(p.fraction, 0) > 0 AS started, \
                  (SELECT MIN(f.id) FROM files f WHERE f.unit_id = u.id AND f.superseded_by IS NULL AND f.missing_at IS NULL) AS file_id, \
                  ROW_NUMBER() OVER (PARTITION BY u.series_id, u.kind ORDER BY u.number) AS place \
           FROM units u JOIN series us ON us.id = u.series_id LEFT JOIN progress p ON p.unit_id = u.id \
           WHERE us.mode = ?1 AND u.kind <> 'special'), \
         all_of AS ( \
           SELECT series_id, SUM(completed) AS done, SUM(started) AS started, COUNT(file_id) AS held, \
                  SUM(completed * COALESCE(duration_s / 60.0, CASE kind WHEN 'episode' THEN 24.0 WHEN 'volume' THEN 60.0 ELSE 7.0 END)) AS minutes \
           FROM un GROUP BY series_id), \
         first AS (SELECT series_id, MIN(kind) AS kind, number, file_id FROM un WHERE place = 1 AND file_id IS NOT NULL GROUP BY series_id) \
         SELECT ",
        series_columns!(),
        ", li.list_status, li.score, li.completed_at, li.added_at, po.position, COALESCE(po.starred, 0) AS starred, \
           s.incognito OR (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) OR s.id IN (SELECT series_id FROM veiled) AS away, \
           EXISTS (SELECT 1 FROM favorites f WHERE f.mode = s.mode AND f.kind = 'series' AND f.ref = s.id) AS loved, \
           COALESCE(json_extract(s.metadata_json, '$.detail.author'), json_extract(s.metadata_json, '$.facts.author')) AS author, \
           CASE WHEN COALESCE(json_extract(s.metadata_json, '$.tips.at'), 0) > COALESCE(json_extract(s.metadata_json, '$.detail.at'), 0) \
                THEN json_extract(s.metadata_json, '$.tips.recommended') \
                ELSE COALESCE(json_extract(s.metadata_json, '$.detail.recommended'), json_extract(s.metadata_json, '$.tips.recommended')) END AS tips, \
           all_of.done, all_of.started, all_of.held, all_of.minutes, first.kind AS first_kind, first.number AS first_number, first.file_id AS first_file \
         FROM library_items li JOIN series s ON s.id = li.series_id \
         LEFT JOIN plan_order po ON po.series_id = s.id LEFT JOIN all_of ON all_of.series_id = s.id LEFT JOIN first ON first.series_id = s.id \
         WHERE s.mode = ?1 AND li.deleted_at IS NULL ORDER BY s.id",
    ))
    .bind(mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    let read = |row: &SqliteRow| -> Result<(Shelved, bool), sqlx::Error> {
        let start = match row.try_get::<Option<i64>, _>("first_file")? {
            Some(file_id) => Some(Start {
                file_id,
                kind: row.try_get("first_kind")?,
                number: row.try_get("first_number")?,
            }),
            None => None,
        };
        let card = card_of(row, db.main())?;
        let ids = Ids::read(row.try_get::<Option<String>, _>("ids")?.as_deref());
        let position: Option<i64> = row.try_get("position")?;
        let one = Shelved {
            id: row.try_get("id")?,
            card,
            refs: ids.all().to_vec(),
            status: row.try_get("list_status")?,
            score: row.try_get("score")?,
            loved: crate::db::flag(row, "loved")?,
            completed_at: row.try_get("completed_at")?,
            plan: (
                !crate::db::flag(row, "starred")?,
                position.unwrap_or(i64::MAX),
                row.try_get("added_at")?,
            ),
            done: count(row, "done")?,
            started: count(row, "started")?,
            held: count(row, "held")?,
            minutes: row.try_get::<Option<f64>, _>("minutes")?.unwrap_or(0.0),
            start,
            tips: words(row, "tips")?.unwrap_or_default(),
            author: row.try_get("author")?,
        };
        Ok((one, crate::db::flag(row, "away")?))
    };
    Ok(rows.iter().map(read).collect::<Result<_, _>>()?)
}

/// Studios and authors, with the places of their series in the shelf.
#[derive(Default)]
struct Hands {
    all: Vec<Hand>,
    /// By their name in small letters: a card only has the name.
    places: HashMap<String, usize>,
    of: HashMap<usize, HashSet<usize>>,
}

impl Hands {
    fn place(&mut self, name: &str, studio: bool) -> usize {
        let key = name.trim().to_lowercase();
        *self.places.entry(key).or_insert_with(|| {
            self.all.push(Hand {
                person_id: None,
                name: name.trim().to_string(),
                studio,
                followed: false,
                seen: 0,
            });
            self.all.len() - 1
        })
    }

    async fn read(db: &Db, mode: Mode, shelf: &[Shelved]) -> Result<Self, IpcError> {
        let mut hands = Self::default();
        let places: HashMap<i64, usize> = shelf
            .iter()
            .enumerate()
            .map(|(at, one)| (one.id, at))
            .collect();
        // The ones in no series of the shelf too, when they are followed.
        let rows: Vec<(i64, String, String, bool, Option<i64>)> = sqlx::query_as(
            "SELECT p.id, p.name, p.kind, p.id IN (SELECT person_id FROM people_follows) OR EXISTS ( \
                 SELECT 1 FROM favorites f WHERE f.mode = p.mode AND f.ref = p.id AND f.kind IN ('studio', 'author')) AS followed, c.series_id \
             FROM people p LEFT JOIN people_credits c ON c.person_id = p.id \
             WHERE p.mode = ?1 AND p.kind IN ('studio', 'author', 'artist') ORDER BY p.kind = 'artist', p.id",
        )
        .bind(mode.as_str())
        .fetch_all(&db.reader)
        .await?;
        for (id, name, kind, followed, series) in rows {
            let of = series.and_then(|id| places.get(&id)).copied();
            if of.is_none() && !followed {
                continue;
            }
            let at = hands.place(&name, kind == "studio");
            hands.all[at].person_id.get_or_insert(id);
            hands.all[at].followed |= followed;
            if let Some(of) = of {
                hands.of.entry(of).or_default().insert(at);
            }
        }
        for (place, one) in shelf.iter().enumerate() {
            let name = match mode {
                Mode::Anime => &one.card.studio,
                Mode::Manga => &one.author,
            };
            if let Some(name) = name.as_deref().filter(|name| !name.trim().is_empty())
                && !hands.of.contains_key(&place)
            {
                let at = hands.place(name, mode == Mode::Anime);
                hands.of.entry(place).or_default().insert(at);
            }
            for &at in hands
                .of
                .get(&place)
                .into_iter()
                .flatten()
                .filter(|_| one.finished())
            {
                hands.all[at].seen += 1;
            }
        }
        Ok(hands)
    }

    fn of_media(&mut self, media: &Media) -> Vec<usize> {
        let studios = media.studios.iter().flat_map(|all| &all.nodes);
        studios.map(|one| self.place(&one.name, true)).collect()
    }
}

/// The candidates so far, by AniList's ID or by their place in the shelf.
#[derive(Default)]
struct Found {
    all: Vec<Candidate>,
    by_anilist: HashMap<i64, usize>,
}

/// What is not offered: it is known already, or may not be shown.
struct Taken {
    anilist: HashSet<i64>,
    mal: HashSet<i64>,
    hide18: bool,
}

impl Taken {
    fn has(&self, media: &Media) -> bool {
        self.anilist.contains(&media.id)
            || media.id_mal.is_some_and(|id| self.mal.contains(&id))
            || self.hide18 && media.is_adult
            || matches!(
                media.status.as_deref(),
                Some("NOT_YET_RELEASED" | "CANCELLED")
            )
            || media.title.romaji.as_deref().unwrap_or_default().is_empty()
    }
}

impl Found {
    fn add(&mut self, media: &Media, hands: &mut Hands) -> usize {
        *self.by_anilist.entry(media.id).or_insert_with(|| {
            self.all.push(Candidate {
                card: SeriesCard::from_media(media, None),
                shelved: None,
                tips: Vec::new(),
                after: None,
                hands: hands.of_media(media),
                this_week: false,
            });
            self.all.len() - 1
        })
    }
}

fn anilist_of(refs: &[SeriesRef]) -> Option<i64> {
    refs.iter().find_map(SeriesRef::anilist_id)
}

/// Unix milliseconds of a date that is known to the day.
fn day_of(media: &Media) -> Option<i64> {
    let date = media.start_date?;
    let day = chrono::NaiveDate::from_ymd_opt(date.year?, date.month?, date.day?)?;
    Some(day.and_hms_opt(12, 0, 0)?.and_utc().timestamp_millis())
}

pub async fn read(db: &Db, mode: Mode, wishes: Wishes, now: i64) -> Result<Facts, IpcError> {
    let dismissed = Dismissed::read(db, mode).await?;
    let everything = shelf(db, mode, wishes.hide18).await?;
    let mal = |one: &SeriesRef| {
        (one.provider == Provider::Mal)
            .then(|| one.id.parse::<i64>().ok())
            .flatten()
    };
    // What was begun, what was put away, and what may not be seen: none of them comes back from another side.
    let mut taken = Taken {
        anilist: HashSet::new(),
        mal: HashSet::new(),
        hide18: wishes.hide18,
    };
    for (one, away) in &everything {
        if *away || !one.is_new() {
            taken.anilist.extend(anilist_of(&one.refs));
            taken.mal.extend(one.refs.iter().filter_map(mal));
        }
    }
    let incognito: Vec<i64> = sqlx::query_scalar(
        "SELECT CAST(i.external_id AS INTEGER) FROM series s JOIN series_external_ids i ON i.series_id = s.id AND i.provider = 'anilist' \
         WHERE s.mode = ?1 AND (s.incognito OR s.id IN (SELECT series_id FROM veiled))",
    )
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;
    taken.anilist.extend(incognito);

    let shelf: Vec<Shelved> = everything
        .into_iter()
        .filter_map(|(one, away)| (!away).then_some(one))
        .collect();
    let left: HashSet<usize> = (0..shelf.len())
        .filter(|&at| dismissed.has(&shelf[at].refs, Some(shelf[at].id)))
        .collect();
    let mut facts = Facts {
        wishes,
        shelf,
        hands: Vec::new(),
        candidates: Vec::new(),
        coming: HashMap::new(),
        left,
        dismissed: dismissed.count(),
    };
    if !wishes.on || facts.finished().len() < super::NEEDED {
        return Ok(facts);
    }

    let mut hands = Hands::read(db, mode, &facts.shelf).await?;
    let mut found = Found::default();
    for (at, one) in facts
        .shelf
        .iter()
        .enumerate()
        .filter(|(_, one)| one.is_new())
    {
        if let Some(id) = anilist_of(&one.refs) {
            found.by_anilist.insert(id, found.all.len());
        }
        let mut of: Vec<usize> = hands.of.get(&at).into_iter().flatten().copied().collect();
        of.sort_unstable();
        found.all.push(Candidate {
            card: one.card.clone(),
            shelved: Some(at),
            tips: Vec::new(),
            after: None,
            hands: of,
            this_week: false,
        });
    }

    for (at, one) in facts.shelf.iter().enumerate() {
        if one.status == "dropped" || one.status == "planning" {
            continue;
        }
        for tip in one.tips.iter().filter(|tip| !taken.has(&tip.media)) {
            let place = found.add(&tip.media, &mut hands);
            found.all[place].tips.push((at, tip.votes));
        }
    }

    // What goes on with a finished one.
    let graph = Graph::load(db, mode).await?;
    let mut next: BTreeMap<i64, usize> = BTreeMap::new();
    for at in facts.finished().into_iter().rev() {
        let Some(id) = anilist_of(&facts.shelf[at].refs) else {
            continue;
        };
        next.extend(graph.sequels(id).into_iter().map(|next| (next, at)));
    }
    let ids: Vec<i64> = next.keys().copied().collect();
    let known = media_of(db, &ids).await?;
    let dated = db.main().provider().is_some();
    for (id, &at) in &next {
        let Some(media) = known.get(id) else {
            continue;
        };
        if let Some(starts) = day_of(media).filter(|&starts| dated && starts > now) {
            facts.coming.insert(at, starts);
        }
        if !taken.has(media) {
            let place = found.add(media, &mut hands);
            found.all[place].after = Some(at);
        }
    }

    // What they made, of those whose page or news were asked for.
    let mut makers: Vec<usize> = (0..hands.all.len())
        .filter(|&at| {
            hands.all[at].person_id.is_some() && (hands.all[at].followed || hands.all[at].seen > 1)
        })
        .collect();
    makers.sort_by_key(|&at| {
        (
            !hands.all[at].followed,
            std::cmp::Reverse(hands.all[at].seen),
            at,
        )
    });
    makers.truncate(MAKERS_LOOKED_AT);
    let people: Vec<i64> = makers
        .iter()
        .filter_map(|&at| hands.all[at].person_id)
        .collect();
    let works = people::works_of(db, &people).await?;
    for at in makers {
        let works = hands.all[at].person_id.and_then(|id| works.get(&id));
        // A studio that only paid for it did not make it.
        for work in works
            .into_iter()
            .flatten()
            .filter(|work| work.role != "Production" && !taken.has(&work.media))
        {
            let place = found.add(&work.media, &mut hands);
            if !found.all[place].hands.contains(&at) {
                found.all[place].hands.push(at);
            }
        }
    }

    let out: HashSet<i64> = sqlx::query_scalar(
        "SELECT series_id FROM release_dates WHERE out_at BETWEEN ?1 AND ?2 \
         UNION SELECT series_id FROM rule_decisions WHERE at BETWEEN ?1 AND ?2 AND series_id IS NOT NULL",
    )
    .bind(now - WEEK_MS)
    .bind(now)
    .fetch_all(&db.reader)
    .await?
    .into_iter()
    .collect();

    // A later part of something the user did not see the start of is no pick, and neither is a recap of what they know.
    let finished: HashSet<i64> = facts
        .shelf
        .iter()
        .filter(|one| one.finished())
        .filter_map(|one| anilist_of(&one.refs))
        .collect();
    let unfinished: HashSet<i64> = facts
        .shelf
        .iter()
        .filter(|one| !one.finished())
        .filter_map(|one| anilist_of(&one.refs))
        .collect();
    let ids: Vec<i64> = found.by_anilist.keys().copied().collect();
    let here = local(db, &ids).await?;
    let known: HashMap<usize, i64> = found.by_anilist.iter().map(|(&id, &at)| (at, id)).collect();
    let mut candidates = Vec::new();
    for (place, mut one) in found.all.into_iter().enumerate() {
        let anilist = known.get(&place).copied();
        if let Some(id) = anilist {
            // Of the library: the user put it there, and can have seen the start somewhere else.
            let late = |before: &i64| match one.shelved {
                Some(_) => unfinished.contains(before),
                None => !finished.contains(before),
            };
            let beside = || {
                let story = graph.story(id);
                story
                    .iter()
                    .skip(1)
                    .any(|part| taken.anilist.contains(&part.anilist_id))
            };
            let new = one.shelved.is_none() && one.after.is_none();
            if graph.prequels(id).iter().any(late) || new && beside() {
                continue;
            }
        }
        let refs: Vec<SeriesRef> = match one.shelved {
            Some(at) => facts.shelf[at].refs.clone(),
            None => one.card.series_ref.iter().cloned().collect(),
        };
        one.card.series_id = one.card.series_id.or_else(|| here.get(&anilist?).copied());
        if dismissed.has(&refs, one.card.series_id) {
            continue;
        }
        one.this_week = one.card.series_id.is_some_and(|id| out.contains(&id));
        candidates.push(one);
    }
    candidates.sort_by(|a, b| a.card.title.cmp(&b.card.title));
    facts.hands = hands.all;
    facts.candidates = candidates;
    Ok(facts)
}

/// The rows of series that are known here and in no library.
async fn local(db: &Db, ids: &[i64]) -> Result<HashMap<i64, i64>, IpcError> {
    let rows: Vec<(i64, i64)> = sqlx::query_as(concat!(
        "SELECT CAST(i.external_id AS INTEGER), i.series_id FROM series_external_ids i WHERE i.provider = 'anilist' AND i.series_id IN ",
        series_of_anilist_sql!("?1"),
    ))
    .bind(json_ids(ids))
    .fetch_all(&db.reader)
    .await?;
    Ok(rows.into_iter().collect())
}
