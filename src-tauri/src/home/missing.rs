//! *Missing episodes*: what is out for the series you are in the middle of, and is not on this computer.

use std::cmp::Reverse;
use std::collections::{BTreeSet, HashMap};

use sqlx::Row;

use super::data::{card_columns, series_item};
use super::shelf::unit_kind;
use super::types::{HomeBlockItem, HomeNote};
use crate::clock::now_ms;
use crate::db::Db;
use crate::error::IpcError;
use crate::settings::Mode;
use crate::trackers::Main;

/// Numbers a card names. The rest are only counted.
const NAMED: usize = 4;

/// A series this long is not kept whole on a computer: past it, a wrong total from AniList would list thousands.
const MOST: u32 = 3000;

#[derive(Debug, Default)]
struct Shelf {
    /// The last one watched or read.
    seen: u32,
    /// Watched, on disk, or on its way.
    held: BTreeSet<u32>,
    /// Filler and recaps that are passed over: nobody waits for them.
    skipped: BTreeSet<u32>,
    /// The last one with a known date in the past.
    dated: u32,
    /// Only volumes are kept of it: which chapters are in them is not known.
    in_volumes: bool,
}

/// A whole number of a unit. Halves (`12.5`) are extras: nobody misses one.
fn whole(number: f64) -> Option<u32> {
    (number.fract() == 0.0 && (1.0..=f64::from(MOST)).contains(&number)).then_some(number as u32)
}

/// What is out and not held, after the last one seen. A hole before that is one you did without.
fn gaps(shelf: &Shelf, out: u32) -> Vec<u32> {
    (shelf.seen + 1..=out.min(MOST))
        .filter(|number| !shelf.held.contains(number) && !shelf.skipped.contains(number))
        .collect()
}

/// How many are out: up to the one before the next, all of a finished series, or the last one with a date.
fn out_so_far(next: Option<(i64, f64)>, finished: Option<u32>, dated: u32, now: i64) -> u32 {
    let aired = next
        .and_then(|(at, unit)| {
            let unit = whole(unit)?;
            Some(if at <= now { unit } else { unit - 1 })
        })
        .unwrap_or(0);
    aired.max(finished.unwrap_or(0)).max(dated)
}

/// Series you are watching or reading with something out that is not here, first the ones whose very next one is missing.
pub(super) async fn missing(db: &Db, mode: Mode) -> Result<Vec<HomeBlockItem>, IpcError> {
    let mut tx = db.reader.begin().await?;
    let now = now_ms();
    // In Local no date of a tracker counts, also not one from before.
    let dated = db.main() != Main::Local;
    let series = sqlx::query(concat!(
        "SELECT ",
        card_columns!(),
        ", s.title_english AS english, s.status, s.total_units, s.next_airing_at, s.next_airing_unit, \
           (SELECT MAX(p.updated_at) FROM units u JOIN progress p ON p.unit_id = u.id WHERE u.series_id = s.id) AS touched_at \
         FROM library_items li JOIN series s ON s.id = li.series_id \
         WHERE s.mode = ? AND li.deleted_at IS NULL AND li.list_status IN ('current', 'repeating')",
    ))
    .bind(mode.as_str())
    .fetch_all(&mut *tx)
    .await?;
    let units = sqlx::query(
        "SELECT u.series_id, u.kind, u.number, COALESCE(p.completed, 0) AS completed, \
                COALESCE(?3 AND u.aired_at <= ?2, 0) AS aired, f.unit_id IS NOT NULL AS here, f.unit_to, \
                u.id IN (SELECT unit_id FROM skipped) AS skipped \
         FROM library_items li JOIN series s ON s.id = li.series_id JOIN units u ON u.series_id = s.id \
         LEFT JOIN progress p ON p.unit_id = u.id \
         LEFT JOIN (SELECT unit_id, MAX(unit_to) AS unit_to FROM files \
                    WHERE unit_id IS NOT NULL AND missing_at IS NULL AND superseded_by IS NULL GROUP BY unit_id) f ON f.unit_id = u.id \
         WHERE s.mode = ?1 AND li.deleted_at IS NULL AND li.list_status IN ('current', 'repeating')",
    )
    .bind(mode.as_str())
    .bind(now)
    .bind(dated)
    .fetch_all(&mut *tx)
    .await?;
    let coming: Vec<(String, Option<i64>)> = sqlx::query_as(
        "SELECT name, series_id FROM torrents \
         WHERE mode = ? AND state IN ('metadata', 'queued', 'downloading', 'scanning', 'paused')",
    )
    .bind(mode.as_str())
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;

    let mut shelves: HashMap<i64, Shelf> = HashMap::new();
    for row in &units {
        let shelf = shelves.entry(row.try_get("series_id")?).or_default();
        let here: bool = row.try_get("here")?;
        let kind: String = row.try_get("kind")?;
        if kind != unit_kind(mode) {
            shelf.in_volumes |= here && kind == "volume";
            continue;
        }
        let Some(number) = whole(row.try_get("number")?) else {
            continue;
        };
        if row.try_get("completed")? {
            shelf.seen = shelf.seen.max(number);
        }
        if row.try_get("aired")? {
            shelf.dated = shelf.dated.max(number);
        }
        if row.try_get("skipped")? {
            shelf.skipped.insert(number);
        }
        if here {
            // One file can hold several, and is linked to the first.
            let to = row.try_get::<Option<f64>, _>("unit_to")?.and_then(whole);
            shelf.held.extend(number..=to.unwrap_or(number).max(number));
        }
    }

    let coming: Vec<_> = coming
        .into_iter()
        .map(|(name, series_id)| (crate::parse::parse(&name, mode), series_id))
        .collect();
    let mut found: Vec<(bool, i64, HomeBlockItem)> = Vec::new();
    for row in &series {
        let card = series_item(row)?;
        let Some(id) = card.series_id else { continue };
        let mut shelf = shelves.remove(&id).unwrap_or_default();
        if shelf.in_volumes {
            continue;
        }
        let english: Option<String> = row.try_get("english")?;
        let names = [Some(&card.title), card.romaji.as_ref(), english.as_ref()];
        for (parsed, series_id) in &coming {
            let same = || {
                let title = parsed.title.trim().to_lowercase();
                names
                    .iter()
                    .flatten()
                    .any(|one| one.to_lowercase() == title)
            };
            if *series_id != Some(id) && (series_id.is_some() || !same()) {
                continue;
            }
            let range = match mode {
                Mode::Anime => parsed.episodes,
                Mode::Manga => parsed.chapters,
            };
            match range.and_then(|range| whole(range.start).zip(whole(range.end))) {
                Some((from, to)) => shelf.held.extend(from..=to),
                // A batch that does not say what is in it: most likely all of it.
                None if parsed.is_batch => shelf.held.extend(1..=MOST),
                None => {}
            }
        }

        let next_at: Option<i64> = row
            .try_get::<Option<i64>, _>("next_airing_at")?
            .filter(|_| dated);
        let next_unit: Option<f64> = row.try_get("next_airing_unit")?;
        let finished = (row.try_get::<Option<String>, _>("status")?.as_deref() == Some("FINISHED"))
            .then_some(row.try_get::<Option<i64>, _>("total_units")?)
            .flatten()
            .and_then(|total| u32::try_from(total).ok());
        let out = out_so_far(next_at.zip(next_unit), finished, shelf.dated, now);
        let gaps = gaps(&shelf, out);
        let Some(&first) = gaps.first() else { continue };
        let touched: Option<i64> = row.try_get("touched_at")?;
        found.push((
            (shelf.seen + 1..first).all(|number| shelf.skipped.contains(&number)),
            touched.unwrap_or(0),
            HomeBlockItem {
                note: Some(HomeNote::Missing {
                    count: u32::try_from(gaps.len()).unwrap_or(u32::MAX),
                    units: gaps.into_iter().take(NAMED).collect(),
                }),
                ..card
            },
        ));
    }
    found.sort_by(|a, b| {
        (Reverse(a.0), Reverse(a.1), &a.2.title).cmp(&(Reverse(b.0), Reverse(b.1), &b.2.title))
    });
    Ok(found.into_iter().map(|(_, _, item)| item).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_out_follows_the_next_date_the_end_or_the_last_date() {
        assert_eq!(out_so_far(Some((200, 6.0)), None, 0, 100), 5);
        // The date has passed and AniList was not asked since: that one is out too.
        assert_eq!(out_so_far(Some((50, 6.0)), None, 0, 100), 6);
        assert_eq!(out_so_far(None, Some(12), 0, 100), 12);
        assert_eq!(out_so_far(None, None, 7, 100), 7);
        assert_eq!(out_so_far(Some((200, 1.0)), None, 0, 100), 0);
        assert_eq!(out_so_far(None, None, 0, 100), 0);
    }

    #[test]
    fn only_what_comes_after_the_last_one_seen_is_missing() {
        let shelf = Shelf {
            seen: 3,
            held: [2, 5, 6].into(),
            ..Shelf::default()
        };
        assert_eq!(gaps(&shelf, 8), [4, 7, 8]);
        assert!(gaps(&shelf, 3).is_empty());
    }

    #[tokio::test]
    async fn missing_episodes_are_out_and_neither_seen_nor_here_nor_coming() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let now = now_ms();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO series (id, mode, title_romaji, status, total_units, next_airing_at, next_airing_unit, created_at, updated_at) VALUES \
                     (1, 'anime', 'Holes', 'RELEASING', 12, ?1 + 60000, 9, 0, 0), (2, 'anime', 'Whole', 'FINISHED', 3, NULL, NULL, 0, 0), \
                     (3, 'anime', 'Blocked', 'FINISHED', 3, NULL, NULL, 0, 0), (4, 'anime', 'Planned', 'FINISHED', 12, NULL, NULL, 0, 0), \
                     (5, 'anime', 'Not out', 'NOT_YET_RELEASED', 12, NULL, NULL, 0, 0), (6, 'manga', 'Volumes', 'FINISHED', 30, NULL, NULL, 0, 0), \
                     (7, 'manga', 'Chapters', 'FINISHED', 4, NULL, NULL, 0, 0), (8, 'anime', 'Coming whole', 'FINISHED', 12, NULL, NULL, 0, 0)",
                )
                .bind(now)
                .execute(&mut *conn)
                .await?;
                for sql in [
                    "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES \
                     (1, 'current', 0, 0), (2, 'current', 0, 0), (3, 'repeating', 0, 0), (4, 'planning', 0, 0), \
                     (5, 'current', 0, 0), (6, 'current', 0, 0), (7, 'current', 0, 0), (8, 'current', 0, 0)",
                    "INSERT INTO units (id, series_id, kind, number) VALUES \
                     (1, 1, 'episode', 1), (2, 1, 'episode', 2), (3, 1, 'episode', 3), (4, 1, 'episode', 6), \
                     (5, 2, 'episode', 1), (6, 3, 'episode', 1), (7, 6, 'volume', 1), (8, 7, 'chapter', 1), (9, 7, 'chapter', 2.5), \
                     (10, 1, 'episode', 5)",
                    "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (2, 1, 1, 90), (6, 1, 1, 5)",
                    // 3 is here, 5 was and is not any more, and 6 was replaced by nothing.
                    "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, unit_to, missing_at, seen_at) VALUES \
                     (1, 'a', 1, 0, 1, 3, NULL, NULL, 0), (2, 'b', 1, 0, 1, 10, NULL, 9, 0), \
                     (3, 'c', 1, 0, 2, 5, 3, NULL, 0), (4, 'd', 1, 0, 6, 7, NULL, NULL, 0), (5, 'e', 1, 0, 7, 8, NULL, NULL, 0)",
                    "INSERT INTO torrents (id, infohash, name, magnet, save_path, state, added_at, mode) VALUES \
                     (1, 'x', '[Group] Holes - 07 (1080p) [ABCD1234].mkv', 'm', 'p', 'downloading', 0, 'anime'), \
                     (2, 'y', '[Group] Holes - 08 (1080p) [ABCD1235].mkv', 'm', 'q', 'error', 0, 'anime')",
                    "INSERT INTO torrents (id, infohash, name, magnet, save_path, state, added_at, mode, series_id) VALUES \
                     (3, 'z', '[Group] Another name (01-12) (1080p) [Batch]', 'm', 'r', 'queued', 0, 'anime', 8)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let found = |items: Vec<HomeBlockItem>| -> Vec<(String, u32, Vec<u32>)> {
            items
                .into_iter()
                .map(|item| match item.note {
                    Some(HomeNote::Missing { count, units }) => (item.title, count, units),
                    other => panic!("{other:?}"),
                })
                .collect()
        };
        assert_eq!(
            found(missing(&db, Mode::Anime).await.unwrap()),
            [
                // Its very next one is missing, so it goes first.
                ("Blocked".to_string(), 2, vec![2, 3]),
                ("Holes".to_string(), 4, vec![4, 5, 6, 8]),
            ]
        );
        assert_eq!(
            found(missing(&db, Mode::Manga).await.unwrap()),
            [("Chapters".to_string(), 3, vec![2, 3, 4])]
        );

        // Filler that is passed over is not missed, and what comes after it is the very next one.
        for sql in [
            "UPDATE units SET marker = 'filler' WHERE id = 10",
            "INSERT INTO units (series_id, kind, number, marker) VALUES (1, 'episode', 4, 'recap')",
            "INSERT INTO series_prefs (series_id, canon_only, updated_at) VALUES (1, 1, 0)",
        ] {
            db.execute(crate::db::Priority::User, sqlx::query(sql))
                .await
                .unwrap();
        }
        let after = found(missing(&db, Mode::Anime).await.unwrap());
        assert!(after.contains(&("Holes".to_string(), 2, vec![6, 8])));
    }
}
