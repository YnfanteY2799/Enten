//! What is known of a followed series before its releases are looked at.

use std::collections::HashSet;

use chrono::NaiveDate;

use super::judge::{Candidate, DAY};
use super::names::main_kind;
use super::plan::{Facts, Key, key, within};
use super::store::{self, Ruled};
use super::types::ReleasePrefs;
use crate::db::Db;
use crate::error::IpcError;
use crate::library;
use crate::series::relations;
use crate::settings::Mode;
use crate::trackers::Main;

/// An episode that is out for this long and that no source lists any more is an old one.
const OLD: i64 = 3 * DAY;

#[derive(Debug, sqlx::FromRow)]
struct Series {
    status: Option<String>,
    total_units: Option<i64>,
    next_airing_at: Option<i64>,
    next_airing_unit: Option<f64>,
}

type Units = Vec<(String, f64)>;

async fn units(db: &Db, sql: &'static str, series_id: i64) -> Result<Units, IpcError> {
    Ok(sqlx::query_as(sql)
        .bind(series_id)
        .fetch_all(&db.reader)
        .await?)
}

fn keys(units: Units) -> HashSet<Key> {
    units
        .into_iter()
        .map(|(kind, number)| key(&kind, number))
        .collect()
}

fn highest(units: &[(String, f64)], kind: &str) -> f64 {
    let of_kind = units.iter().filter(|(one, _)| one == kind);
    of_kind.map(|(_, number)| *number).fold(0.0, f64::max)
}

/// The last episode came out this long ago. AniList says it of the series, or of the episodes.
async fn finale(db: &Db, series_id: i64) -> Result<Option<i64>, IpcError> {
    let aired: Option<i64> =
        sqlx::query_scalar("SELECT MAX(aired_at) FROM units WHERE series_id = ?1")
            .bind(series_id)
            .fetch_one(&db.reader)
            .await?;
    if aired.is_some() {
        return Ok(aired);
    }
    let anilist: Option<i64> = sqlx::query_scalar(
        "SELECT CAST(external_id AS INTEGER) FROM series_external_ids WHERE series_id = ?1 AND provider = 'anilist'",
    )
    .bind(series_id)
    .fetch_optional(&db.reader)
    .await?;
    let Some(anilist) = anilist else {
        return Ok(None);
    };
    let media = relations::media_of(db, &[anilist]).await?;
    let date = media.get(&anilist).and_then(|media| media.end_date);
    Ok(date.and_then(|date| {
        let day = NaiveDate::from_ymd_opt(date.year?, date.month?, date.day?)?;
        Some(day.and_hms_opt(0, 0, 0)?.and_utc().timestamp_millis())
    }))
}

/// What is on the disk: the kind, the first number and the last one.
async fn on_disk(db: &Db, series_id: i64) -> Result<Vec<(String, f64, f64)>, IpcError> {
    Ok(sqlx::query_as(
        "SELECT u.kind, u.number, COALESCE(f.unit_to, u.number) FROM files f JOIN units u ON u.id = f.unit_id \
         WHERE u.series_id = ?1 AND f.missing_at IS NULL",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?)
}

/// What waits for the user and that they got by themselves is no question any more.
pub async fn settle_waiting(db: &Db, mode: Mode) -> Result<(), IpcError> {
    let waits: Vec<(i64, String, f64)> = sqlx::query_as(
        "SELECT a.series_id, a.kind, a.number FROM auto_units a JOIN series s ON s.id = a.series_id \
         WHERE a.state = 'waiting' AND s.mode = ?1 ORDER BY a.series_id",
    )
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;
    for ones in waits.chunk_by(|a, b| a.0 == b.0) {
        let id = ones[0].0;
        let mut there = on_disk(db, id).await?;
        let coming = library::units_coming(db, id).await?;
        there.extend(
            coming
                .into_iter()
                .map(|(kind, from, to)| (kind.to_string(), from, to)),
        );
        let got: Units = ones
            .iter()
            .filter(|(_, kind, number)| within(&there, kind, *number))
            .map(|(_, kind, number)| (kind.clone(), *number))
            .collect();
        if !got.is_empty() {
            store::put_back(db, id, got, "seen", false).await?;
        }
    }
    Ok(())
}

/// Everything but where it starts.
pub async fn facts(
    db: &Db,
    mode: Mode,
    series_id: i64,
    want: &ReleasePrefs,
    prefer_volumes: bool,
) -> Result<Facts, IpcError> {
    let held = on_disk(db, series_id).await?;
    let coming = library::units_coming(db, series_id).await?;
    let coming = coming
        .into_iter()
        .map(|(kind, from, to)| (kind.to_string(), from, to))
        .collect();
    let skipped = units(
        db,
        "SELECT u.kind, u.number FROM skipped k JOIN units u ON u.id = k.unit_id WHERE u.series_id = ?1",
        series_id,
    )
    .await?;
    let finished = units(
        db,
        "SELECT u.kind, u.number FROM progress p JOIN units u ON u.id = p.unit_id WHERE u.series_id = ?1 AND p.completed = 1",
        series_id,
    )
    .await?;
    let begun = units(
        db,
        "SELECT u.kind, u.number FROM progress p JOIN units u ON u.id = p.unit_id \
         WHERE u.series_id = ?1 AND (p.completed = 1 OR p.fraction > 0 OR p.page > 0)",
        series_id,
    )
    .await?;
    let status: Option<String> = sqlx::query_scalar("SELECT status FROM series WHERE id = ?1")
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?
        .flatten();
    let ended = status.as_deref() == Some("FINISHED");
    let has = |wanted: &str| {
        held.iter().any(|(kind, ..)| kind == wanted) || begun.iter().any(|(kind, _)| kind == wanted)
    };
    let only_volumes = mode == Mode::Manga && has("volume") && !has("chapter");
    let autos = store::auto_units(db, series_id).await?;
    Ok(Facts {
        start: 0.0,
        volumes_from: 0.0,
        coming,
        skipped: keys(skipped),
        finished: keys(finished),
        begun: keys(begun),
        autos: autos
            .into_iter()
            .map(|auto| (key(&auto.kind, auto.number), auto))
            .collect(),
        ended,
        finale: if ended {
            finale(db, series_id).await?
        } else {
            None
        },
        takes_volumes: mode == Mode::Manga
            && (only_volumes || want.prefer_volumes.unwrap_or(prefer_volumes)),
        only_volumes,
        only: None,
        held,
    })
}

/// The last number that came out before the rule was made: it takes what comes after. From what the sources list, what the
/// tracker says, and what the user has.
pub async fn floor(db: &Db, mode: Mode, one: &Ruled, all: &[&Candidate]) -> Result<f64, IpcError> {
    let id = one.rule.series_id;
    let kind = main_kind(mode);
    let made = one.created_at;
    let series: Series = sqlx::query_as(
        "SELECT status, total_units, next_airing_at, next_airing_unit FROM series WHERE id = ?1",
    )
    .bind(id)
    .fetch_one(&db.reader)
    .await?;
    let have = units(
        db,
        "SELECT u.kind, COALESCE(f.unit_to, u.number) FROM files f JOIN units u ON u.id = f.unit_id \
         WHERE u.series_id = ?1 AND f.missing_at IS NULL \
         UNION SELECT u.kind, u.number FROM progress p JOIN units u ON u.id = p.unit_id WHERE u.series_id = ?1 AND p.completed = 1",
        id,
    )
    .await?;
    let mut floor = highest(&have, kind);
    for release in all.iter().filter(|release| release.found.kind == kind) {
        if release.published().is_some_and(|at| at < made) {
            floor = floor.max(release.found.to.floor());
        }
    }
    if series.status.as_deref() == Some("FINISHED") {
        floor = floor.max(series.total_units.unwrap_or(0) as f64);
    }
    // The dates of a tracker do not count in Local.
    if db.main() != Main::Local {
        let aired: Option<f64> = sqlx::query_scalar(
            "SELECT MAX(number) FROM units WHERE series_id = ?1 AND kind = ?2 AND aired_at <= ?3",
        )
        .bind(id)
        .bind(kind)
        .bind(made - OLD)
        .fetch_one(&db.reader)
        .await?;
        floor = floor.max(aired.unwrap_or(0.0));
        if let (Some(at), Some(next)) = (series.next_airing_at, series.next_airing_unit) {
            // The one before it came out a week earlier.
            let behind = if at - 7 * DAY <= made - OLD { 1.0 } else { 2.0 };
            floor = floor.max(next - behind);
        }
    }
    Ok(floor.max(0.0))
}

/// The same for volumes, which no tracker dates.
pub fn volume_floor(facts: &Facts, one: &Ruled, all: &[&Candidate]) -> f64 {
    let held = facts
        .held
        .iter()
        .filter(|(kind, ..)| kind == "volume")
        .map(|(.., to)| *to);
    let older = all
        .iter()
        .filter(|release| release.found.kind == "volume")
        .filter(|release| release.published().is_some_and(|at| at < one.created_at))
        .map(|release| release.found.to);
    held.chain(older).fold(0.0, f64::max)
}
