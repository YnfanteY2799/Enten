//! *Daily calendar*: what comes out of your series on each day around today, and what landed on this computer.

use std::collections::{HashMap, HashSet};

use chrono::{Local, NaiveDate, TimeZone};
use sqlx::Row;

use super::data::{DAY_MS, card_columns, series_item};
use super::shelf::unit_kind;
use super::types::{HomeBlockItem, HomeNote};
use crate::clock::now_ms;
use crate::db::{Db, json_ids};
use crate::error::IpcError;
use crate::rules::rhythms;
use crate::settings::Mode;
use crate::trackers::Main;

/// The days the page can be turned, and one more on each side: the UI cuts them by the user's clock.
const BACK: i64 = 8;
const AHEAD: i64 = 15;
const WEEK_MS: i64 = 7 * DAY_MS;

/// One day an episode or chapter is out. `expected`: counted from the known date, a week each.
#[derive(Debug, PartialEq)]
pub(crate) struct Slot {
    pub at: i64,
    pub unit: Option<f64>,
    pub expected: bool,
}

/// A tracker only gives the next date. Before and after it, a series is taken to be weekly, from its first unit to its last.
/// Before a date that is still to come there is nothing else to come: that is a break.
pub(crate) fn slots(
    next_at: i64,
    next_unit: Option<f64>,
    total: Option<i64>,
    about: bool,
    (from, to): (i64, i64),
    now: i64,
) -> Vec<Slot> {
    let Some(unit) = next_unit else {
        return (from <= next_at && next_at < to)
            .then_some(Slot {
                at: next_at,
                unit: None,
                expected: about,
            })
            .into_iter()
            .collect();
    };
    let first = (from - next_at).div_euclid(WEEK_MS);
    let last = (to - next_at).div_euclid(WEEK_MS);
    (first..=last)
        .map(|weeks| (weeks, next_at + weeks * WEEK_MS, unit + weeks as f64))
        .filter(|&(weeks, at, unit)| {
            (weeks >= 0 || at <= now)
                && from <= at
                && at < to
                && unit >= 1.0
                && total.is_none_or(|total| unit <= total as f64)
        })
        .map(|(weeks, at, unit)| Slot {
            at,
            unit: Some(unit),
            expected: about || weeks > 0,
        })
        .collect()
}

fn local_day(at: i64) -> Option<NaiveDate> {
    Local
        .timestamp_millis_opt(at)
        .earliest()
        .map(|time| time.date_naive())
}

/// A series is here once for every unit out, and once for every day files of it landed. In the order of the clock.
pub(super) async fn days(db: &Db, mode: Mode) -> Result<Vec<HomeBlockItem>, IpcError> {
    let now = now_ms();
    let window = (now - BACK * DAY_MS, now + AHEAD * DAY_MS);
    let dated = db.main() != Main::Local;
    // When the releases of what no tracker dates should come.
    let rhythms = rhythms(db, mode).await?;
    let mut tx = db.reader.begin().await?;
    let coming = sqlx::query(concat!(
        "SELECT ",
        card_columns!(),
        ", s.total_units, s.next_airing_at, s.next_airing_unit \
         FROM series s \
         WHERE s.mode = ? AND ((? AND s.next_airing_at IS NOT NULL) OR s.id IN (SELECT value FROM json_each(?))) \
           AND (EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL AND li.list_status <> 'dropped') \
                OR EXISTS (SELECT 1 FROM follow_rules fr WHERE fr.series_id = s.id AND fr.enabled = 1 AND fr.deleted_at IS NULL))",
    ))
    .bind(mode.as_str())
    // In Local no date of a tracker counts, also not one from before. What landed does.
    .bind(dated)
    .bind(json_ids(&rhythms.keys().copied().collect::<Vec<_>>()))
    .fetch_all(&mut *tx)
    .await?;
    let on_disk: Vec<(i64, f64, Option<f64>)> = sqlx::query_as(
        "SELECT u.series_id, u.number, f.unit_to \
         FROM files f JOIN units u ON u.id = f.unit_id JOIN series s ON s.id = u.series_id \
         WHERE s.mode = ? AND (s.next_airing_at IS NOT NULL OR s.id IN (SELECT series_id FROM release_dates)) AND u.kind = ? \
           AND f.missing_at IS NULL AND f.superseded_by IS NULL",
    )
    .bind(mode.as_str())
    .bind(unit_kind(mode))
    .fetch_all(&mut *tx)
    .await?;
    let landed = sqlx::query(concat!(
        "SELECT ",
        card_columns!(),
        ", f.mtime, f.unit_id, f.unit_to, CASE WHEN u.kind = ?2 THEN u.number END AS unit \
         FROM files f JOIN series s ON s.id = f.series_id LEFT JOIN units u ON u.id = f.unit_id \
         WHERE s.mode = ?1 AND f.mtime BETWEEN ?3 AND ?4 AND f.missing_at IS NULL AND f.superseded_by IS NULL \
         ORDER BY f.mtime",
    ))
    .bind(mode.as_str())
    .bind(unit_kind(mode))
    .bind(window.0)
    .bind(now)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;

    let mut held: HashMap<i64, Vec<(f64, f64)>> = HashMap::new();
    for (series, from, to) in on_disk {
        held.entry(series)
            .or_default()
            .push((from, to.unwrap_or(from)));
    }

    let mut found: Vec<(i64, HomeBlockItem)> = Vec::new();
    let mut out: HashSet<(Option<i64>, NaiveDate)> = HashSet::new();
    for row in &coming {
        let card = series_item(row)?;
        let spans = card.series_id.and_then(|id| held.get(&id));
        let said: Option<i64> = row.try_get("next_airing_at")?;
        let times = match said.filter(|_| dated) {
            Some(next_at) => slots(
                next_at,
                row.try_get("next_airing_unit")?,
                row.try_get("total_units")?,
                row.try_get("about")?,
                window,
                now,
            ),
            None => card
                .series_id
                .and_then(|id| rhythms.get(&id))
                .map(|rhythm| rhythm.coming(now, window.1))
                .unwrap_or_default()
                .into_iter()
                // One that is late has no hour to show here.
                .filter(|(_, at)| *at > now)
                .map(|(unit, at)| Slot {
                    at,
                    unit: Some(unit),
                    expected: true,
                })
                .collect(),
        };
        for Slot { at, unit, expected } in times {
            let here = unit.zip(spans).is_some_and(|(unit, spans)| {
                spans.iter().any(|&(from, to)| from <= unit && unit <= to)
            });
            // It landed and came out on one day: that is one line, with a tick.
            if here && let Some(day) = local_day(at) {
                out.insert((card.series_id, day));
            }
            let note = Some(HomeNote::OnAir {
                unit,
                at,
                expected,
                here,
            });
            found.push((
                at,
                HomeBlockItem {
                    note,
                    ..card.clone()
                },
            ));
        }
    }

    let mut arrivals: HashMap<(Option<i64>, NaiveDate), usize> = HashMap::new();
    for row in &landed {
        let at: i64 = row.try_get("mtime")?;
        let card = series_item(row)?;
        let Some(day) = local_day(at) else { continue };
        let key = (card.series_id, day);
        if out.contains(&key) {
            continue;
        }
        let from: Option<f64> = row.try_get("unit")?;
        let to: Option<f64> = row.try_get("unit_to")?;
        let files = from.zip(to).map_or(1, |(from, to)| (to - from) as u32 + 1);
        let single = from.filter(|_| files == 1);
        match arrivals.get(&key) {
            Some(&index) => {
                let (when, item) = &mut found[index];
                *when = at;
                if let Some(HomeNote::Arrived {
                    count,
                    unit,
                    at: last,
                    ..
                }) = &mut item.note
                {
                    (*count, *unit, *last) = (*count + files, None, at);
                }
            }
            None => {
                arrivals.insert(key, found.len());
                let note = Some(HomeNote::Arrived {
                    count: files,
                    unit: single,
                    at,
                });
                found.push((at, HomeBlockItem { note, ..card }));
            }
        }
    }
    found.sort_by(|a, b| (a.0, &a.1.title).cmp(&(b.0, &b.1.title)));
    Ok(found.into_iter().map(|(_, item)| item).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_series_is_weekly_around_the_date_that_is_known() {
        let at = 100 * WEEK_MS;
        let window = (at - 8 * DAY_MS, at + 15 * DAY_MS);
        let found = |unit, total, now| -> Vec<(i64, Option<f64>, bool)> {
            slots(at, unit, total, false, window, now)
                .into_iter()
                .map(|slot| ((slot.at - at) / WEEK_MS, slot.unit, slot.expected))
                .collect()
        };
        assert_eq!(
            found(Some(5.0), None, at),
            [
                (-1, Some(4.0), false),
                (0, Some(5.0), false),
                (1, Some(6.0), true),
                (2, Some(7.0), true),
            ]
        );
        // Nothing before the first one, nor after the last.
        assert_eq!(
            found(Some(1.0), Some(2), at),
            [(0, Some(1.0), false), (1, Some(2.0), true)]
        );
        assert_eq!(found(None, None, at), [(0, None, false)]);
        // It is on a break until that date.
        assert_eq!(
            found(Some(5.0), Some(5), at - 8 * DAY_MS),
            [(0, Some(5.0), false)]
        );
        // The known date is past and AniList was not asked since.
        assert_eq!(
            slots(
                at - 3 * WEEK_MS,
                Some(2.0),
                None,
                false,
                (at, at + DAY_MS),
                at
            ),
            [Slot {
                at,
                unit: Some(5.0),
                expected: true
            }]
        );
    }

    #[tokio::test]
    async fn each_day_has_what_is_out_and_what_landed() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let now = now_ms();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO series (id, mode, title_romaji, total_units, next_airing_at, next_airing_unit, created_at, updated_at) VALUES \
                     (1, 'anime', 'Weekly', 5, ?1 + 3600000, 4, 0, 0), (2, 'anime', 'Dropped', 12, ?1 + 1000, 4, 0, 0), \
                     (3, 'anime', 'Not mine', 12, ?1 + 1000, 4, 0, 0), (4, 'anime', 'Old', 12, NULL, NULL, 0, 0), \
                     (5, 'manga', 'A manga', NULL, NULL, NULL, 0, 0)",
                )
                .bind(now)
                .execute(&mut *conn)
                .await?;
                for sql in [
                    "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES \
                     (1, 'current', 0, 0), (2, 'dropped', 0, 0), (4, 'current', 0, 0), (5, 'current', 0, 0)",
                    "INSERT INTO units (id, series_id, kind, number) VALUES \
                     (1, 1, 'episode', 3), (2, 4, 'episode', 1), (3, 4, 'episode', 2), (4, 5, 'chapter', 7), (5, 4, 'episode', 9)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                // Weekly's 3 landed the moment it was out. Two files of Old landed together, one of them with three episodes.
                sqlx::query(
                    "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, unit_to, missing_at, seen_at) VALUES \
                     (1, 'a', 1, ?1 + 3600000 - 604800000, 1, 1, NULL, NULL, 0), (2, 'b', 1, ?1, 4, 2, NULL, NULL, 0), \
                     (3, 'c', 1, ?1, 4, 3, 4, NULL, 0), (4, 'd', 1, ?1, 5, 4, NULL, NULL, 0), \
                     (5, 'e', 1, ?1 - 30 * 86400000, 4, 5, NULL, NULL, 0)",
                )
                .bind(now)
                .execute(&mut *conn)
                .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        let found = |items: Vec<HomeBlockItem>| -> Vec<(String, HomeNote)> {
            items
                .into_iter()
                .map(|item| (item.title, item.note.unwrap()))
                .collect()
        };
        let hour = 3_600_000;
        assert_eq!(
            found(days(&db, Mode::Anime).await.unwrap()),
            [
                (
                    "Weekly".to_string(),
                    HomeNote::OnAir {
                        unit: Some(3.0),
                        at: now + hour - WEEK_MS,
                        expected: false,
                        here: true
                    }
                ),
                (
                    "Old".to_string(),
                    HomeNote::Arrived {
                        count: 4,
                        unit: None,
                        at: now
                    }
                ),
                (
                    "Weekly".to_string(),
                    HomeNote::OnAir {
                        unit: Some(4.0),
                        at: now + hour,
                        expected: false,
                        here: false
                    }
                ),
                (
                    "Weekly".to_string(),
                    HomeNote::OnAir {
                        unit: Some(5.0),
                        at: now + hour + WEEK_MS,
                        expected: true,
                        here: false
                    }
                ),
            ]
        );
        assert_eq!(
            found(days(&db, Mode::Manga).await.unwrap()),
            [(
                "A manga".to_string(),
                HomeNote::Arrived {
                    count: 1,
                    unit: Some(7.0),
                    at: now
                }
            )]
        );
    }
}
