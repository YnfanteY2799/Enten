//! How long after the broadcast each group has an episode out (F77), learned from what the rules look at (§9).

use std::collections::{BTreeMap, HashMap};

use super::judge::{Candidate, DAY, MINUTE, group_key};
use super::types::GroupDelay;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::trackers::Main;

const WEEK: i64 = 7 * DAY;
/// So many episodes have to be known before anything is said of a group, and so many count.
const LEAST: usize = 3;
const KEPT: usize = 8;
/// What took longer was no weekly release. It also leaves out what a break moved by a week: nobody tells when an old one was on.
const LONGEST: i64 = 3 * DAY;

/// Writes down how long the groups took for these. Only a tracker says when an episode is on, so there is nothing to learn
/// from manga, in Local, or from a day that was only worked out.
pub async fn keep(db: &Db, series_id: i64, all: &[&Candidate], now: i64) -> Result<(), IpcError> {
    if db.main() == Main::Local {
        return Ok(());
    }
    let next: Option<(i64, f64)> = sqlx::query_as(
        "SELECT next_airing_at, CAST(next_airing_unit AS REAL) FROM series WHERE id = ?1 AND mode = 'anime' \
           AND next_airing_at IS NOT NULL AND next_airing_unit IS NOT NULL \
           AND COALESCE(json_extract(metadata_json, '$.about'), 0) = 0",
    )
    .bind(series_id)
    .fetch_optional(&db.reader)
    .await?;
    let Some((next_at, next_unit)) = next else {
        return Ok(());
    };
    let known: HashMap<(String, u64), i64> = sqlx::query_as::<_, (String, f64, i64)>(
        "SELECT key, number, out_at FROM release_delays WHERE series_id = ?1",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?
    .into_iter()
    .map(|(key, number, at)| ((key, number.to_bits()), at))
    .collect();

    let mut first: HashMap<(String, u64), (String, i64, i64)> = HashMap::new();
    for one in all {
        let (found, number) = (&one.found, one.found.from);
        let weekly = found.is_one() && found.kind == "episode" && number.fract() == 0.0;
        if !weekly || number > next_unit || one.is_bd() {
            continue;
        }
        let (Some(group), Some(out_at)) = (&one.parsed.group, one.published()) else {
            continue;
        };
        let aired_at = next_at - (next_unit - number) as i64 * WEEK;
        let key = (group_key(group), number.to_bits());
        let is_news = known.get(&key).is_none_or(|before| out_at < *before);
        if key.0.is_empty()
            || out_at > now
            || !(0..LONGEST).contains(&(out_at - aired_at))
            || !is_news
        {
            continue;
        }
        let earliest = first
            .entry(key)
            .or_insert_with(|| (group.clone(), aired_at, out_at));
        earliest.2 = earliest.2.min(out_at);
    }
    if first.is_empty() {
        return Ok(());
    }
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            for ((key, number), (name, aired_at, out_at)) in first {
                sqlx::query(
                    "INSERT INTO release_delays (series_id, key, name, number, aired_at, out_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) \
                     ON CONFLICT (series_id, key, number) DO UPDATE SET \
                       name = excluded.name, aired_at = excluded.aired_at, out_at = excluded.out_at",
                )
                .bind(series_id)
                .bind(key)
                .bind(name)
                .bind(f64::from_bits(number))
                .bind(aired_at)
                .bind(out_at)
                .execute(&mut *conn)
                .await?;
            }
            sqlx::query(
                "DELETE FROM release_delays WHERE rowid IN (SELECT rowid FROM (SELECT rowid, ROW_NUMBER() OVER \
                   (PARTITION BY key ORDER BY number DESC) AS place FROM release_delays WHERE series_id = ?1) WHERE place > ?2)",
            )
            .bind(series_id)
            .bind(KEPT as i64)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// `release_delays`. The fastest group first.
pub async fn delays(db: &Db) -> Result<Vec<GroupDelay>, IpcError> {
    if db.main() == Main::Local {
        return Ok(Vec::new());
    }
    let rows: Vec<(String, String, i64, i64)> = sqlx::query_as(
        "SELECT key, name, series_id, out_at - aired_at FROM release_delays \
         WHERE series_id NOT IN (SELECT series_id FROM veiled) ORDER BY aired_at DESC, series_id",
    )
    .fetch_all(&db.reader)
    .await?;
    let mut groups: BTreeMap<String, GroupDelay> = BTreeMap::new();
    for (key, name, series_id, took) in rows {
        let group = groups.entry(key).or_insert_with(|| GroupDelay {
            name,
            median_min: 0,
            last: Vec::new(),
            series_ids: Vec::new(),
        });
        if group.last.len() < KEPT {
            group.last.push(took / MINUTE);
        }
        if !group.series_ids.contains(&series_id) {
            group.series_ids.push(series_id);
        }
    }
    let mut out: Vec<GroupDelay> = groups
        .into_values()
        .filter(|one| one.last.len() >= LEAST)
        .map(|mut one| {
            one.last.reverse();
            one.median_min = median(&one.last);
            one
        })
        .collect();
    out.sort_by_key(|one| one.median_min);
    Ok(out)
}

fn median(all: &[i64]) -> i64 {
    let mut all = all.to_vec();
    all.sort_unstable();
    let half = all.len() / 2;
    if all.len() % 2 == 1 {
        all[half]
    } else {
        (all[half - 1] + all[half]) / 2
    }
}
