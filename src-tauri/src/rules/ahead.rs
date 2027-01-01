//! The next ones ready (F43): of what is being watched or read, the next ones that are out are on the disk before they are
//! wanted. Also without a rule, and off at first (§8).

use std::collections::{HashMap, HashSet};

use super::ask::Pool;
use super::judge::{Candidate, DAY, HOUR};
use super::names::{Book, main_kind};
use super::plan::{Facts, Key, key, within};
use super::store::{self, By, Ruled};
use super::{Hands, Inner, facts, wanted};
use crate::db::Db;
use crate::error::IpcError;
use crate::settings::Mode;

/// Names are searched for this many series in one look. The others are next.
const MOST_SEARCHES: usize = 5;
/// The sources are asked again for the same ones after this.
const AGAIN: i64 = 6 * HOUR;
/// The same for one that came out in the last two days.
const AGAIN_FRESH: i64 = HOUR;
/// Filler that is passed over does not count. No season has more in a row.
const FURTHEST: usize = 60;

/// What of a series should be there and is not.
#[derive(Debug)]
pub struct Target {
    pub one: Ruled,
    pub units: HashSet<Key>,
    /// The first of them came out just now.
    pub fresh: bool,
}

/// What the sources had.
#[derive(Debug, Default)]
pub struct Searched {
    at: i64,
    units: HashSet<Key>,
    pool: Pool,
}

#[derive(Debug, sqlx::FromRow)]
struct Reading {
    id: i64,
    total_units: Option<i64>,
    next_airing_at: Option<i64>,
    next_airing_unit: Option<f64>,
}

/// How far each series is: the last one that was begun, by series and kind.
async fn places(db: &Db, mode: Mode) -> Result<HashMap<(i64, String), f64>, IpcError> {
    let rows: Vec<(i64, String, f64)> = sqlx::query_as(
        "SELECT u.series_id, u.kind, MAX(u.number) FROM progress p JOIN units u ON u.id = p.unit_id \
           JOIN series s ON s.id = u.series_id \
         WHERE s.mode = ?1 AND (p.completed = 1 OR p.fraction > 0 OR p.page > 0) GROUP BY u.series_id, u.kind",
    )
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(id, kind, number)| ((id, kind), number))
        .collect())
}

/// The next `many` after the last one that was begun, of which those that are missing.
fn missing(
    facts: &Facts,
    kind: &str,
    from: Option<f64>,
    many: usize,
    until: impl Fn(f64) -> bool,
) -> HashSet<Key> {
    let first_held = facts
        .held
        .iter()
        .filter(|(one, ..)| one == kind)
        .map(|(_, first, _)| *first)
        .reduce(f64::min);
    // Nothing was begun: with what is there, or with the first one.
    let from = from.unwrap_or_else(|| first_held.map_or(0.0, |first| first.ceil() - 1.0));
    let after = (1..=FURTHEST).map(|step| from.floor() + step as f64);
    after
        .take_while(|number| until(*number))
        .filter(|number| !facts.skipped.contains(&key(kind, *number)))
        .take(many)
        .filter(|number| {
            let auto = facts.autos.get(&key(kind, *number));
            !within(&facts.held, kind, *number)
                && !within(&facts.coming, kind, *number)
                && auto.is_none_or(|auto| auto.state == "seen")
        })
        .map(|number| key(kind, number))
        .collect()
}

/// `rules` are all of the mode, also the ones that rest: what the user stopped stays stopped.
pub async fn targets(
    hands: &Hands<'_>,
    mode: Mode,
    rules: &[Ruled],
) -> Result<Vec<Target>, IpcError> {
    let many = hands.means.ready(mode);
    if many == 0 {
        return Ok(Vec::new());
    }
    let reading: Vec<Reading> = sqlx::query_as(
        "SELECT s.id, s.total_units, s.next_airing_at, s.next_airing_unit FROM series s \
           JOIN library_items li ON li.series_id = s.id AND li.deleted_at IS NULL \
         WHERE s.mode = ?1 AND li.list_status IN ('current', 'repeating') AND COALESCE(s.status, '') <> 'NOT_YET_RELEASED' \
           AND s.id NOT IN (SELECT series_id FROM veiled) \
           AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) \
           AND s.id NOT IN (SELECT from_id FROM series_parts WHERE kind = 'merge') \
         ORDER BY li.updated_at DESC, s.id",
    )
    .bind(mode.as_str())
    .bind(hands.means.hide18)
    .fetch_all(&hands.db.reader)
    .await?;
    let places = places(hands.db, mode).await?;
    let (base, mut own) = store::all_prefs(hands.db, mode).await?;
    let mut out = Vec::new();
    for series in reading {
        let rule = rules.iter().find(|one| one.rule.series_id == series.id);
        // A rule begins where it begins. Before that it fetches nothing, and this does.
        let first_of_rule = match rule {
            None => f64::INFINITY,
            Some(one) if !one.rule.enabled => continue,
            Some(one) => match one.rule.start_from {
                Some(from) => from,
                None => continue,
            },
        };
        let mut one = Ruled::without(series.id, own.remove(&series.id), By::Ahead(HashSet::new()));
        if let Some(rule) = rule {
            one.rule.names = rule.rule.names.clone();
            one.rule.source_ids = rule.rule.source_ids.clone();
            one.rule.backup_source_ids = rule.rule.backup_source_ids.clone();
        }
        let want = wanted(&one.rule, &base);
        let volumes = hands.means.prefer_volumes;
        let facts = facts::facts(hands.db, mode, series.id, &want, volumes).await?;
        let kind = if facts.only_volumes {
            "volume"
        } else {
            main_kind(mode)
        };
        let airs = series.next_airing_at.zip(series.next_airing_unit);
        let is_out = |number: f64| {
            if kind == "volume" {
                return true;
            }
            let total = series.total_units.filter(|total| *total > 0);
            number < first_of_rule
                && total.is_none_or(|total| number <= total as f64)
                && airs.is_none_or(|(at, next)| at <= hands.now || number < next)
        };
        let from = places.get(&(series.id, kind.to_string())).copied();
        let units = missing(&facts, kind, from, many, is_out);
        if units.is_empty() {
            continue;
        }
        let fresh = airs.is_some_and(|(at, next)| {
            (hands.now - 2 * DAY..=hands.now).contains(&at) && units.contains(&key(kind, next))
        });
        one.by = By::Ahead(units.clone());
        out.push(Target { one, units, fresh });
    }
    Ok(out)
}

impl Inner {
    /// Fetches what is missing of these. Answers like `look_at`.
    pub(super) async fn look_ahead(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        targets: &[Target],
    ) -> Result<(usize, bool), IpcError> {
        let ids: HashSet<i64> = targets.iter().map(|one| one.one.rule.series_id).collect();
        self.ahead
            .lock()
            .retain(|(of, id), _| *of != mode || ids.contains(id));
        if targets.is_empty() {
            return Ok((0, false));
        }
        let rules: Vec<_> = targets.iter().map(|one| one.one.rule.clone()).collect();
        let book = Book::load(hands.db, mode, &rules).await?;
        let (base, _) = store::all_prefs(hands.db, mode).await?;
        let there: HashSet<String> = sqlx::query_scalar("SELECT infohash FROM torrents")
            .fetch_all(&hands.db.reader)
            .await?
            .into_iter()
            .collect();
        let (mut queued, mut searches) = (0, 0);
        for target in targets {
            let id = target.one.rule.series_id;
            let again = if target.fresh { AGAIN_FRESH } else { AGAIN };
            let is_due = self.ahead.lock().get(&(mode, id)).is_none_or(|known| {
                !target.units.is_subset(&known.units) || hands.now - known.at >= again
            });
            if is_due && searches < MOST_SEARCHES {
                let (pool, answered) = self.search(hands, mode, &book, &target.one.rule).await?;
                if !answered {
                    // Nor would anybody about the next one.
                    searches = MOST_SEARCHES;
                } else {
                    searches += 1;
                    let searched = Searched {
                        at: hands.now,
                        units: target.units.clone(),
                        pool,
                    };
                    self.ahead.lock().insert((mode, id), searched);
                }
            }
            let found = {
                let ahead = self.ahead.lock();
                let known = ahead.get(&(mode, id));
                known.map(|known| known.pool.read(mode, &book).0)
            };
            let found = found.unwrap_or_default();
            let mine: Vec<&Candidate> = found
                .iter()
                .filter(|one| one.found.series_id == id)
                // Of a season that is there in part, the rest cannot be added as a second download.
                .filter(|one| {
                    let hash = one.hit.infohash.as_deref().map(str::to_ascii_lowercase);
                    one.found.is_one() || hash.is_none_or(|hash| !there.contains(&hash))
                })
                .collect();
            if mine.is_empty() {
                continue;
            }
            let (took, full) = self.look_at(hands, mode, &target.one, &base, &mine).await?;
            queued += took;
            if full {
                return Ok((queued, true));
            }
        }
        Ok((queued, false))
    }
}
