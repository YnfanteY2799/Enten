//! When the next one comes, for a series that no tracker dates: from how far apart its last releases were (§9).

use std::collections::HashMap;

use super::judge::{Candidate, DAY};
use super::names::main_kind;
use super::types::SeriesFound;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;
use crate::trackers::Main;

/// So many releases have to be known.
const LEAST: usize = 3;
/// The gaps that count.
const GAPS: usize = 6;
/// What comes out within this time is one release: three chapters at once say nothing about the next one.
const ONCE: i64 = DAY / 2;
/// Enough for the gaps, with some that came out together.
const KEPT: i64 = 40;

/// Writes down when each of these first came out.
pub async fn keep(db: &Db, series_id: i64, all: &[&Candidate], now: i64) -> Result<(), IpcError> {
    let mut first: HashMap<(&'static str, u64), i64> = HashMap::new();
    for one in all.iter().filter(|one| one.found.is_one()) {
        if let Some(at) = one.published().filter(|at| (1..=now).contains(at)) {
            let known = first
                .entry((one.found.kind, one.found.from.to_bits()))
                .or_insert(at);
            *known = at.min(*known);
        }
    }
    if first.is_empty() {
        return Ok(());
    }
    let known: HashMap<(String, u64), i64> = sqlx::query_as::<_, (String, f64, i64)>(
        "SELECT kind, number, out_at FROM release_dates WHERE series_id = ?1",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?
    .into_iter()
    .map(|(kind, number, at)| ((kind, number.to_bits()), at))
    .collect();
    // A look every quarter of an hour mostly brings what is known.
    first.retain(|(kind, number), at| {
        known
            .get(&(kind.to_string(), *number))
            .is_none_or(|before| *at < *before)
    });
    if first.is_empty() {
        return Ok(());
    }
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            for ((kind, number), at) in first {
                sqlx::query(
                    "INSERT INTO release_dates (series_id, kind, number, out_at) VALUES (?1, ?2, ?3, ?4) \
                     ON CONFLICT(series_id, kind, number) DO UPDATE SET out_at = MIN(out_at, excluded.out_at)",
                )
                .bind(series_id)
                .bind(kind)
                .bind(f64::from_bits(number))
                .bind(at)
                .execute(&mut *conn)
                .await?;
            }
            sqlx::query(
                "DELETE FROM release_dates WHERE rowid IN (SELECT rowid FROM (SELECT rowid, ROW_NUMBER() OVER \
                   (PARTITION BY kind ORDER BY number DESC) AS place FROM release_dates WHERE series_id = ?1) WHERE place > ?2)",
            )
            .bind(series_id)
            .bind(KEPT)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// How a series came out, and how it will if it goes on like that.
#[derive(Debug, Clone, PartialEq)]
pub struct Rhythm {
    /// What is out, the newest last.
    pub out: Vec<(f64, i64)>,
    gap: i64,
    total: Option<f64>,
}

impl Rhythm {
    fn of(mut out: Vec<(f64, i64)>, total: Option<i64>) -> Option<Self> {
        out.sort_by(|a, b| a.1.cmp(&b.1).then(a.0.total_cmp(&b.0)));
        let mut drops: Vec<(f64, i64)> = Vec::new();
        for (number, at) in out {
            match drops.last_mut() {
                // An old one that somebody uploads again.
                Some(last) if number <= last.0 => {}
                Some(last) if at - last.1 < ONCE => last.0 = number,
                _ => drops.push((number, at)),
            }
        }
        if drops.len() < LEAST {
            return None;
        }
        let mut gaps: Vec<i64> = drops.windows(2).map(|two| two[1].1 - two[0].1).collect();
        gaps.drain(..gaps.len().saturating_sub(GAPS));
        gaps.sort_unstable();
        let half = gaps.len() / 2;
        let gap = if gaps.len() % 2 == 1 {
            gaps[half]
        } else {
            (gaps[half - 1] + gaps[half]) / 2
        };
        Some(Self {
            out: drops,
            gap,
            total: total.filter(|total| *total > 0).map(|total| total as f64),
        })
    }

    /// What should come before `until`, and about when. One that is late comes any time now, and one that is late by a whole
    /// gap is a pause: then nobody knows.
    pub fn coming(&self, now: i64, until: i64) -> Vec<(f64, i64)> {
        let Some(&(last, at)) = self.out.last() else {
            return Vec::new();
        };
        if now >= at + 2 * self.gap {
            return Vec::new();
        }
        (1..)
            .map(|i| (last.floor() + i as f64, (at + i * self.gap).max(now)))
            .take_while(|&(number, at)| {
                at < until && self.total.is_none_or(|total| number <= total)
            })
            .collect()
    }

    pub fn next(&self, now: i64) -> Option<(f64, i64)> {
        self.coming(now, now.max(self.out.last()?.1 + self.gap) + 1)
            .into_iter()
            .next()
    }
}

/// The rhythm of every series that the main tracker gives no date for, and of which enough is known.
pub async fn rhythms(db: &Db, mode: Mode) -> Result<HashMap<i64, Rhythm>, IpcError> {
    let rows: Vec<(i64, f64, i64, Option<i64>)> = sqlx::query_as(
        "SELECT r.series_id, r.number, r.out_at, s.total_units FROM release_dates r JOIN series s ON s.id = r.series_id \
         WHERE s.mode = ?1 AND r.kind = ?2 \
           AND (?3 OR (s.next_airing_at IS NULL AND COALESCE(s.status, '') NOT IN ('FINISHED', 'CANCELLED', 'HIATUS'))) \
         ORDER BY r.series_id",
    )
    .bind(mode.as_str())
    .bind(main_kind(mode))
    .bind(db.main() == Main::Local)
    .fetch_all(&db.reader)
    .await?;
    let found = rows.chunk_by(|a, b| a.0 == b.0).filter_map(|ones| {
        let out = ones.iter().map(|one| (one.1, one.2)).collect();
        Some((ones[0].0, Rhythm::of(out, ones[0].3)?))
    });
    Ok(found.collect())
}

/// `calendar_found`. What a rule saw at a source, and what was downloaded from one. Of the rest nobody knows.
pub async fn found(db: &Db, mode: Mode) -> Result<Vec<SeriesFound>, IpcError> {
    let rows: Vec<(i64, f64)> = sqlx::query_as(
        "SELECT r.series_id, r.number FROM release_dates r JOIN series s ON s.id = r.series_id \
         WHERE s.mode = ?1 AND r.kind = ?2 AND s.id NOT IN (SELECT series_id FROM veiled) \
         UNION \
         SELECT u.series_id, u.number FROM torrents t JOIN files f ON f.torrent_id = t.id JOIN units first ON first.id = f.unit_id \
           JOIN units u ON u.series_id = first.series_id AND u.kind = first.kind \
             AND u.number BETWEEN first.number AND COALESCE(f.unit_to, first.number) \
           JOIN series s ON s.id = u.series_id \
         WHERE t.source_id IS NOT NULL AND s.mode = ?1 AND u.kind = ?2 AND s.id NOT IN (SELECT series_id FROM veiled) \
         ORDER BY 1, 2",
    )
    .bind(mode.as_str())
    .bind(main_kind(mode))
    .fetch_all(&db.reader)
    .await?;
    let found = rows.chunk_by(|a, b| a.0 == b.0).map(|ones| SeriesFound {
        series_id: ones[0].0,
        numbers: ones.iter().map(|one| one.1).collect(),
    });
    Ok(found.collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 100 * DAY;

    fn every(days: &[i64]) -> Vec<(f64, i64)> {
        let numbered = days.iter().enumerate();
        numbered
            .map(|(i, day)| (i as f64 + 10.0, day * DAY))
            .collect()
    }

    fn next(out: Vec<(f64, i64)>) -> Option<(f64, i64)> {
        Rhythm::of(out, None)?.next(NOW)
    }

    #[test]
    fn the_usual_gap_says_when_the_next_one_comes() {
        // One of them came late: the median does not mind.
        assert_eq!(next(every(&[60, 67, 74, 92, 99])), Some((15.0, 106 * DAY)));
        assert_eq!(next(every(&[92, 99])), None);
        // Only the last six gaps count: it used to be monthly.
        let out = every(&[0, 30, 60, 66, 72, 78, 84, 90, 96]);
        assert_eq!(next(out), Some((19.0, 102 * DAY)));
    }

    #[test]
    fn what_came_together_is_one_and_an_old_upload_is_none() {
        let mut out = every(&[78, 85, 92]);
        out.extend([(13.0, 99 * DAY), (14.0, 99 * DAY + 60_000)]);
        out.push((3.0, 99 * DAY + DAY / 2));
        assert_eq!(next(out), Some((15.0, 106 * DAY)));
        // A half chapter does not shift the numbers.
        let out = vec![(1.0, 80 * DAY), (2.0, 87 * DAY), (2.5, 94 * DAY)];
        assert_eq!(next(out), Some((3.0, 101 * DAY)));
    }

    #[test]
    fn a_late_one_comes_any_time_and_a_pause_has_no_date() {
        assert_eq!(next(every(&[75, 82, 89])), Some((13.0, NOW)));
        assert_eq!(next(every(&[60, 67, 74])), None);
    }

    #[test]
    fn it_goes_on_until_the_last_one() {
        let known = Rhythm::of(every(&[85, 92, 99]), Some(14)).unwrap();
        assert_eq!(
            known.coming(NOW, 200 * DAY),
            [(13.0, 106 * DAY), (14.0, 113 * DAY)]
        );
        assert_eq!(known.coming(NOW, 110 * DAY), [(13.0, 106 * DAY)]);
        let over = Rhythm::of(every(&[85, 92, 99]), Some(12)).unwrap();
        assert_eq!(over.next(NOW), None);
    }
}
