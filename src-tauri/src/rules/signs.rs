//! What the results of a search are to the user (F189): what a rule of theirs would take, and what they have already.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

use super::judge::{Candidate, has_place, unfit};
use super::names::{Book, Found, Read};
use super::plan::{Facts, key, within};
use super::store::{self, By, Ruled};
use super::types::{Batches, FollowRule};
use super::{asks_source, facts, standby, wanted};
use crate::db::{Db, json_ids};
use crate::error::IpcError;
use crate::parse::{ParsedRelease, parse};
use crate::settings::Mode;
use crate::sources::SearchHit;

/// A release with more than this is no release of a series.
const MOST_UNITS: f64 = 3000.0;
/// More results than this are not looked at.
const MOST_HITS: usize = 2000;

/// One result, by the key the page has for it.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    pub key: String,
    pub hit: SearchHit,
}

/// What is known of one result. Only those of which something is known are answered.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Signs {
    pub key: String,
    pub series_id: i64,
    /// A rule that is on would take a release like this.
    pub rule: bool,
    /// Everything in it is on the disk.
    pub on_disk: bool,
    /// Everything in it was watched, or read.
    pub watched: bool,
    /// It is from a disc, and this is where the files that are here come from: `WEB`.
    pub better_than: Option<String>,
}

impl Signs {
    fn says_something(&self) -> bool {
        self.rule || self.on_disk || self.watched
    }
}

/// What is known of one series.
struct Known {
    rule: Option<Ruled>,
    facts: Facts,
    /// Where each file comes from: kind, first, last, source.
    from: Vec<(String, f64, f64, Option<String>)>,
}

impl Known {
    async fn load(
        db: &Db,
        mode: Mode,
        series_id: i64,
        rule: Option<Ruled>,
        want: &super::ReleasePrefs,
        prefer_volumes: bool,
    ) -> Result<Self, IpcError> {
        let facts = facts::facts(db, mode, series_id, want, prefer_volumes).await?;
        let from = sqlx::query_as(
            "SELECT u.kind, u.number, COALESCE(f.unit_to, u.number), json_extract(f.quality, '$.source') \
             FROM files f JOIN units u ON u.id = f.unit_id \
             WHERE u.series_id = ?1 AND f.missing_at IS NULL AND f.superseded_by IS NULL",
        )
        .bind(series_id)
        .fetch_all(&db.reader)
        .await?;
        Ok(Self { rule, facts, from })
    }

    /// Where all files of these units come from, when every one of them says it and none is from a disc.
    fn source_of(&self, found: &Found) -> Option<String> {
        let mut out = None;
        for (kind, from, to, source) in &self.from {
            if *kind == found.kind && *from <= found.to && *to >= found.from {
                match source.as_deref() {
                    None | Some("BD") => return None,
                    Some(source) => out = Some(source.to_string()),
                }
            }
        }
        out
    }

    fn would_take(&self, want: &super::ReleasePrefs, one: &Candidate) -> bool {
        let Some(rule) = self.rule.as_ref().filter(|one| one.rule.enabled) else {
            return false;
        };
        let is_kind = if one.found.kind == "volume" {
            self.facts.takes_volumes
        } else {
            !self.facts.only_volumes
        };
        let takes_many = !matches!(want.batches, Some(Batches::Never) | None);
        is_kind
            && (one.found.is_one() || takes_many)
            && asks_source(&standby::with_backup(&rule.rule), &one.sources)
            && unfit(want, one).is_none()
            && has_place(want, one)
    }
}

/// The units of a release, one by one.
fn units(found: &Found) -> impl Iterator<Item = f64> + '_ {
    let count = (found.to - found.from).clamp(0.0, MOST_UNITS) as u32;
    (0..=count).map(|step| found.from + f64::from(step))
}

/// The series that the page may say something about.
async fn open_ones(db: &Db, ids: &HashSet<i64>, hide18: bool) -> Result<HashSet<i64>, IpcError> {
    let ids: Vec<i64> = ids.iter().copied().collect();
    let open: Vec<i64> = sqlx::query_scalar(
        "SELECT id FROM series WHERE id IN (SELECT value FROM json_each(?1)) AND id NOT IN (SELECT series_id FROM veiled) \
           AND NOT (?2 AND COALESCE(json_extract(metadata_json, '$.adult'), 0))",
    )
    .bind(json_ids(&ids))
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    Ok(open.into_iter().collect())
}

/// `search_signs`.
pub async fn signs(
    db: &Db,
    mode: Mode,
    mut shown: Vec<Shown>,
    hide18: bool,
    prefer_volumes: bool,
) -> Result<Vec<Signs>, IpcError> {
    shown.truncate(MOST_HITS);
    let rules = store::rules(db, mode).await?;
    let mut named: Vec<FollowRule> = rules.iter().map(|one| one.rule.clone()).collect();
    let first = Book::load(db, mode, &named).await?;
    let read: Vec<(Shown, ParsedRelease)> = shown
        .into_iter()
        .map(|one| {
            let parsed = parse(&one.hit.title, mode);
            (one, parsed)
        })
        .collect();
    let could: HashSet<i64> = read
        .iter()
        .flat_map(|(_, parsed)| first.could_be(parsed, mode))
        .collect();
    let open = open_ones(db, &could, hide18).await?;
    if open.is_empty() {
        return Ok(Vec::new());
    }
    // What a release is can only be said of the series that are asked about.
    let others: Vec<i64> = open
        .iter()
        .copied()
        .filter(|id| named.iter().all(|one| one.series_id != *id))
        .collect();
    let book = if others.is_empty() {
        first
    } else {
        let plain = |id: i64| Ruled::without(id, None, By::Rule).rule;
        named.extend(others.into_iter().map(plain));
        Book::load(db, mode, &named).await?
    };
    let (base, _) = store::all_prefs(db, mode).await?;
    let mut known: HashMap<i64, (Known, super::ReleasePrefs)> = HashMap::new();
    let mut out = Vec::new();
    for (Shown { key: id, hit }, parsed) in read {
        let Read::Found(found) = book.read(&hit.title, &parsed, mode) else {
            continue;
        };
        let series = found.series_id;
        if !open.contains(&series) || found.to - found.from > MOST_UNITS {
            continue;
        }
        if let std::collections::hash_map::Entry::Vacant(place) = known.entry(series) {
            let rule = rules.iter().find(|one| one.rule.series_id == series);
            let want = rule.map_or_else(|| base.clone(), |one| wanted(&one.rule, &base));
            let of = Known::load(db, mode, series, rule.cloned(), &want, prefer_volumes).await?;
            place.insert((of, want));
        }
        let Some((of, want)) = known.get(&series) else {
            continue;
        };
        let one = Candidate {
            sources: std::iter::once(&hit.source_id)
                .chain(&hit.also_on)
                .cloned()
                .collect(),
            lang: String::new(),
            seen_at: 0,
            hit,
            parsed,
            found,
        };
        let found = &one.found;
        let on_disk = units(found).all(|number| within(&of.facts.held, found.kind, number));
        let signs = Signs {
            key: id,
            series_id: series,
            rule: of.would_take(want, &one),
            on_disk,
            watched: units(found)
                .all(|number| of.facts.finished.contains(&key(found.kind, number))),
            better_than: of.source_of(found).filter(|_| on_disk && one.is_bd()),
        };
        if signs.says_something() {
            out.push(signs);
        }
    }
    Ok(out)
}
