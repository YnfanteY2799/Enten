//! Tonight (F161): one thing to watch or read for each length of evening, from what is on this computer.

use std::cmp::Reverse;
use std::collections::{BTreeMap, HashSet};

use serde::Serialize;
use sqlx::Row;

use super::shelf::unit_minutes;
use crate::db::Db;
use crate::error::IpcError;
use crate::library::{Guest, Waiting, passed, placed_waiting};
use crate::series::covers::cover_sql;
use crate::settings::Mode;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Length {
    HalfHour,
    Evening,
    LongNight,
}

impl Length {
    const ALL: [Self; 3] = [Self::HalfHour, Self::Evening, Self::LongNight];

    /// The fewest and the most minutes that fill it.
    fn minutes(self) -> (f64, f64) {
        match self {
            Self::HalfHour => (0.0, 30.0),
            Self::Evening => (45.0, 120.0),
            Self::LongNight => (150.0, 300.0),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TonightUnit {
    pub unit_id: i64,
    pub file_id: i64,
    pub kind: String,
    pub number: f64,
    /// Another series that goes in this place (`library.md` §6.14-8).
    pub of: Option<Guest>,
}

/// `TonightPick` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TonightPick {
    pub length: Length,
    pub series_id: i64,
    pub title: String,
    pub cover: Option<String>,
    pub units: Vec<TonightUnit>,
    pub minutes: u32,
}

/// What can be watched or read of one series now, one after another.
#[derive(Debug, Default)]
struct Run {
    series_id: i64,
    title: String,
    cover: Option<String>,
    planned: bool,
    /// Last watched or read.
    touched_at: Option<i64>,
    /// Its place in the plan, the starred ones first.
    plan: (bool, i64),
    units: Vec<(TonightUnit, f64)>,
}

struct Unit {
    id: i64,
    kind: String,
    number: f64,
    minutes: f64,
    fraction: f64,
    completed: bool,
    touched_at: Option<i64>,
    file: Option<i64>,
    /// The last unit in the same file, for "E01-E02".
    file_to: Option<f64>,
    /// Filler or a recap that is passed over. Not one that was begun.
    skipped: bool,
}

/// From the unit in progress, else from the first one that is not done, for as long as the next one is here too.
fn in_a_row(mut units: Vec<Unit>) -> Vec<(TonightUnit, f64)> {
    let mut span: Option<(i64, f64)> = None;
    for unit in &mut units {
        match (unit.file, span) {
            (Some(file), _) => span = unit.file_to.map(|to| (file, to)),
            (None, Some((file, to))) if unit.number <= to => unit.file = Some(file),
            _ => {}
        }
    }
    units.retain(|unit| !unit.skipped);
    let start = units
        .iter()
        .enumerate()
        .filter(|(_, unit)| !unit.completed && unit.fraction > 0.0)
        .max_by_key(|(_, unit)| unit.touched_at)
        .map(|(at, _)| at)
        .or_else(|| units.iter().position(|unit| !unit.completed));
    units
        .into_iter()
        .skip(start.unwrap_or(usize::MAX))
        .take_while(|unit| !unit.completed)
        .map_while(|unit| {
            let left = unit.minutes * (1.0 - unit.fraction);
            Some((
                TonightUnit {
                    unit_id: unit.id,
                    file_id: unit.file?,
                    kind: unit.kind,
                    number: unit.number,
                    of: None,
                },
                left,
            ))
        })
        .collect()
}

/// The specials and OVAs that have a place go between, each once what is before its place is done. What is in the middle goes
/// on first.
fn with_places(
    row: Vec<(TonightUnit, f64)>,
    begun: bool,
    mut done: f64,
    mut waiting: Vec<Waiting>,
    mode: Mode,
) -> Vec<(TonightUnit, f64)> {
    let mut out = Vec::new();
    let mut take = |done: f64, out: &mut Vec<(TonightUnit, f64)>| {
        waiting.retain(|one| {
            let next = &one.next;
            let Some(file_id) = next.file_id.filter(|_| one.has_its_turn(done)) else {
                return true;
            };
            let unit = TonightUnit {
                unit_id: next.unit_id,
                file_id,
                kind: next.kind.clone(),
                number: next.number,
                of: next.of.clone(),
            };
            let minutes = minutes_of(mode, &next.kind, next.duration_s, None);
            out.push((unit, minutes * (1.0 - next.fraction)));
            false
        });
    };
    if !begun {
        take(done, &mut out);
    }
    let mut row = row.into_iter().peekable();
    while let Some((unit, left)) = row.next() {
        let file = unit.file_id;
        done = done.max(unit.number);
        out.push((unit, left));
        // Not in the middle of a file with two episodes.
        if row.peek().is_none_or(|(next, _)| next.file_id != file) {
            take(done, &mut out);
        }
    }
    out
}

/// As many as fit, when they fill it.
fn fill(run: &Run, length: Length) -> Option<TonightPick> {
    let (least, most) = length.minutes();
    let mut minutes = 0.0;
    let units: Vec<TonightUnit> = run
        .units
        .iter()
        .take_while(|(_, one)| {
            let fits = minutes + one <= most;
            if fits {
                minutes += one;
            }
            fits
        })
        .map(|(unit, _)| unit.clone())
        .collect();
    (!units.is_empty() && minutes >= least).then(|| TonightPick {
        length,
        series_id: run.series_id,
        title: run.title.clone(),
        cover: run.cover.clone(),
        units,
        minutes: (minutes.round() as u32).max(1),
    })
}

/// What you are in the middle of, the last touched first, then the plan in its order. Each length has a series of its
/// own when there are enough.
fn choose(mut runs: Vec<Run>) -> Vec<TonightPick> {
    runs.sort_by_key(|run| {
        (
            run.planned,
            Reverse(run.touched_at),
            run.plan,
            run.series_id,
        )
    });
    let mut picks: Vec<TonightPick> = Vec::new();
    for length in Length::ALL {
        let mut fits = runs.iter().filter_map(|run| fill(run, length));
        let first = fits.next();
        let taken = |one: &TonightPick| picks.iter().any(|pick| pick.series_id == one.series_id);
        let other = match &first {
            Some(one) if taken(one) => fits.find(|one| !taken(one)),
            _ => None,
        };
        picks.extend(other.or(first));
    }
    picks
}

/// `home_tonight`.
pub(super) async fn tonight(
    db: &Db,
    mode: Mode,
    hide18: bool,
) -> Result<Vec<TonightPick>, IpcError> {
    // Images are the pages of a chapter, one row each. A book is one file, and how many pages it has is not known.
    let rows = sqlx::query(concat!(
        "WITH held AS ( \
           SELECT unit_id, MIN(id) AS file_id, MAX(unit_to) AS unit_to, COUNT(*) AS files FROM files \
           WHERE unit_id IS NOT NULL AND missing_at IS NULL AND superseded_by IS NULL GROUP BY unit_id) \
         SELECT s.id AS series_id, COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title, ",
        cover_sql!(),
        " AS cover_url, li.list_status, po.position, COALESCE(po.starred, 0) AS starred, \
                u.id, u.kind, u.number, u.duration_s, COALESCE(p.fraction, 0.0) AS fraction, COALESCE(p.completed, 0) AS completed, \
                p.updated_at, COALESCE(p.pages, CASE WHEN held.files > 2 THEN held.files END) AS pages, held.file_id, held.unit_to, u.id IN (SELECT unit_id FROM skipped) AS skipped \
         FROM library_items li JOIN series s ON s.id = li.series_id JOIN units u ON u.series_id = s.id \
         LEFT JOIN plan_order po ON po.series_id = s.id LEFT JOIN progress p ON p.unit_id = u.id LEFT JOIN held ON held.unit_id = u.id \
         WHERE s.mode = ?1 AND li.deleted_at IS NULL AND li.list_status IN ('current', 'repeating', 'planning') AND u.kind <> 'special' \
           AND EXISTS (SELECT 1 FROM files f WHERE f.series_id = s.id AND f.unit_id IS NOT NULL AND f.missing_at IS NULL) \
           AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled) \
         ORDER BY s.id, u.kind, u.number",
    )    )
    .bind(mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;

    let mut runs: BTreeMap<i64, (Run, Vec<Unit>)> = BTreeMap::new();
    for row in &rows {
        let series_id = row.try_get("series_id")?;
        if let std::collections::btree_map::Entry::Vacant(place) = runs.entry(series_id) {
            let position: Option<i64> = row.try_get("position")?;
            let starred: bool = row.try_get("starred")?;
            let run = Run {
                series_id,
                title: row.try_get("title")?,
                cover: db.main().shown(row.try_get("cover_url")?),
                planned: row.try_get::<String, _>("list_status")? == "planning",
                plan: (!starred, position.unwrap_or(i64::MAX)),
                ..Run::default()
            };
            place.insert((run, Vec::new()));
        }
        let Some((run, units)) = runs.get_mut(&series_id) else {
            continue;
        };
        let unit = Unit {
            id: row.try_get("id")?,
            kind: row.try_get("kind")?,
            number: row.try_get("number")?,
            minutes: minutes_of(
                mode,
                row.try_get("kind")?,
                row.try_get("duration_s")?,
                row.try_get("pages")?,
            ),
            fraction: row.try_get("fraction")?,
            completed: row.try_get("completed")?,
            touched_at: row.try_get("updated_at")?,
            file: row.try_get("file_id")?,
            file_to: row.try_get("unit_to")?,
            skipped: row.try_get("skipped")?,
        };
        let skipped = unit.skipped && !unit.completed && unit.fraction == 0.0;
        let unit = Unit { skipped, ..unit };
        run.touched_at = run.touched_at.max(unit.touched_at);
        units.push(unit);
    }
    let mut waiting = placed_waiting(&mut *db.reader.acquire().await?, None, hide18).await?;
    // What goes in a place of another series is not offered by itself before its turn.
    let mut not_yet: HashSet<i64> = HashSet::new();
    let mut whole: Vec<Run> = Vec::new();
    for (series_id, (run, units)) in runs {
        // Volumes count only where no chapter is here: the same pages would be offered twice.
        let chapters = units
            .iter()
            .any(|unit| unit.kind != "volume" && unit.file.is_some());
        let units: Vec<Unit> = units
            .into_iter()
            .filter(|unit| (unit.kind == "volume") != chapters)
            .collect();
        let done = passed(
            units
                .iter()
                .filter(|unit| unit.completed || unit.skipped)
                .map(|unit| (unit.number, unit.completed)),
        );
        let begun = units
            .iter()
            .any(|unit| !unit.completed && unit.fraction > 0.0);
        let places = waiting.remove(&series_id).unwrap_or_default();
        not_yet.extend(
            places
                .iter()
                .filter(|one| done <= one.after)
                .filter_map(|one| one.next.of.as_ref().map(|of| of.series_id)),
        );
        whole.push(Run {
            units: with_places(in_a_row(units), begun, done, places, mode),
            ..run
        });
    }
    whole.retain(|run| run.touched_at.is_some() || !not_yet.contains(&run.series_id));
    Ok(choose(whole))
}

/// Three pages a minute.
fn minutes_of(mode: Mode, kind: &str, seconds: Option<i64>, pages: Option<i64>) -> f64 {
    let known = match mode {
        Mode::Anime => seconds.map(|seconds| seconds as f64 / 60.0),
        Mode::Manga => pages.map(|pages| pages as f64 / 3.0),
    };
    known
        .filter(|&minutes| minutes > 0.0)
        .unwrap_or_else(|| match kind {
            "volume" => 60.0,
            _ => unit_minutes(mode),
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unit(number: u32, file: bool) -> Unit {
        Unit {
            id: i64::from(number),
            kind: "episode".into(),
            number: f64::from(number),
            minutes: 24.0,
            fraction: 0.0,
            completed: false,
            touched_at: None,
            file: file.then(|| i64::from(number) + 100),
            file_to: None,
            skipped: false,
        }
    }

    fn run(series_id: i64, episodes: u32, touched_at: Option<i64>) -> Run {
        Run {
            series_id,
            planned: touched_at.is_none(),
            touched_at,
            units: in_a_row((1..=episodes).map(|n| unit(n, true)).collect()),
            ..Run::default()
        }
    }

    fn shown(picks: &[TonightPick]) -> Vec<(Length, i64, usize, u32)> {
        picks
            .iter()
            .map(|pick| (pick.length, pick.series_id, pick.units.len(), pick.minutes))
            .collect()
    }

    #[test]
    fn a_row_starts_where_you_are_and_ends_at_the_first_hole() {
        let mut units: Vec<Unit> = (1..=7).map(|n| unit(n, n != 6)).collect();
        units[0].completed = true;
        // Skipped, not watched: going on means from the one in progress.
        units[2].fraction = 0.5;
        units[2].touched_at = Some(5);
        let row = in_a_row(units);
        let numbers: Vec<f64> = row.iter().map(|(unit, _)| unit.number).collect();
        assert_eq!(numbers, [3.0, 4.0, 5.0]);
        assert_eq!(row[0].1, 12.0);

        // The next one is not here, so nothing after it helps.
        assert!(in_a_row(vec![unit(1, false), unit(2, true)]).is_empty());

        // Filler that is passed over is neither offered nor a hole.
        let mut filler: Vec<Unit> = (1..=5).map(|n| unit(n, n != 3)).collect();
        for at in [0, 2] {
            filler[at].skipped = true;
        }
        let numbers: Vec<f64> = in_a_row(filler)
            .iter()
            .map(|(unit, _)| unit.number)
            .collect();
        assert_eq!(numbers, [2.0, 4.0, 5.0]);

        // One file with two episodes counts for both.
        let mut double = vec![unit(1, true), unit(2, false), unit(3, false)];
        double[0].file_to = Some(2.0);
        let files: Vec<i64> = in_a_row(double)
            .iter()
            .map(|(unit, _)| unit.file_id)
            .collect();
        assert_eq!(files, [101, 101]);
    }

    #[test]
    fn each_length_is_filled_and_has_its_own_series_when_it_can() {
        let picks = choose(vec![
            run(1, 12, Some(10)),
            run(2, 12, Some(20)),
            run(3, 1, None),
            run(4, 12, None),
        ]);
        assert_eq!(
            shown(&picks),
            [
                (Length::HalfHour, 2, 1, 24),
                (Length::Evening, 1, 5, 120),
                (Length::LongNight, 4, 12, 288),
            ]
        );
        // One series does for all of them, and three episodes are no long night.
        assert_eq!(
            shown(&choose(vec![run(1, 3, Some(1))])),
            [(Length::HalfHour, 1, 1, 24), (Length::Evening, 1, 3, 72)]
        );
        assert!(choose(vec![run(1, 0, None)]).is_empty());
    }

    #[test]
    fn what_has_a_place_goes_between() {
        let waits = |after: f64, unit_id: i64, fraction: f64| Waiting {
            id: unit_id,
            after,
            next: crate::library::NextUnit {
                unit_id,
                kind: "special".into(),
                number: 1.0,
                title: None,
                file_id: Some(unit_id),
                fraction,
                position_s: None,
                duration_s: Some(600),
                of: None,
            },
        };
        let row = |from: u32, to: u32| in_a_row((from..=to).map(|n| unit(n, true)).collect());
        let ids = |units: Vec<(TonightUnit, f64)>| -> Vec<i64> {
            units.iter().map(|(unit, _)| unit.unit_id).collect()
        };
        let places = || {
            vec![
                waits(2.0, 90, 0.5),
                waits(3.5, 91, 0.0),
                waits(9.0, 92, 0.0),
            ]
        };
        let all = with_places(row(1, 4), false, 0.0, places(), Mode::Anime);
        assert_eq!(all[2].1, 5.0);
        assert_eq!(ids(all), [1, 2, 90, 3, 91, 4]);
        // Its turn is now, also with no episode after it.
        assert_eq!(
            ids(with_places(row(3, 3), false, 2.0, places(), Mode::Anime)),
            [90, 3, 91]
        );
        assert_eq!(
            ids(with_places(Vec::new(), false, 9.0, places(), Mode::Anime)),
            [92]
        );
        // The one in progress goes on first, and what was passed is not asked for again.
        assert_eq!(
            ids(with_places(row(3, 3), true, 2.0, places(), Mode::Anime)),
            [3, 91]
        );
        // Episodes 1 and 2 are one file.
        let mut double = vec![unit(1, true), unit(2, false), unit(3, true)];
        double[0].file_to = Some(2.0);
        let places = vec![waits(1.0, 90, 0.0), waits(2.0, 91, 0.0)];
        assert_eq!(
            ids(with_places(
                in_a_row(double),
                false,
                0.0,
                places,
                Mode::Anime
            )),
            [1, 2, 91, 3]
        );
    }

    /// The query: only what is here, in this mode, still wanted, and never an adult series while they are hidden.
    #[tokio::test]
    async fn tonight_reads_the_library_as_it_is() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                for sql in [
                    "INSERT INTO series (id, mode, title_romaji, metadata_json, created_at, updated_at) VALUES \
                     (1, 'anime', 'Film', NULL, 0, 0), (2, 'anime', 'Adult', '{\"adult\":true}', 0, 0), (3, 'anime', 'Dropped', NULL, 0, 0), \
                     (4, 'manga', 'Chapters', NULL, 0, 0), (5, 'anime', 'File is gone', NULL, 0, 0)",
                    "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES \
                     (1, 'planning', 0, 0), (2, 'current', 0, 0), (3, 'dropped', 0, 0), (4, 'current', 0, 0), (5, 'current', 0, 0)",
                    "INSERT INTO units (id, series_id, kind, number, duration_s) VALUES \
                     (1, 1, 'episode', 1, 6000), (2, 2, 'episode', 1, 1440), (3, 3, 'episode', 1, 1440), \
                     (4, 4, 'chapter', 1, NULL), (5, 4, 'chapter', 2, NULL), (6, 4, 'volume', 1, NULL), (7, 5, 'episode', 1, 1440)",
                    "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at, missing_at) VALUES \
                     (1, 'a', 1, 0, 1, 1, 0, NULL), (2, 'b', 1, 0, 2, 2, 0, NULL), (3, 'c', 1, 0, 3, 3, 0, NULL), \
                     (4, 'd1', 1, 0, 4, 4, 0, NULL), (5, 'd2', 1, 0, 4, 4, 0, NULL), (6, 'd3', 1, 0, 4, 4, 0, NULL), \
                     (7, 'e', 1, 0, 4, 5, 0, NULL), (8, 'f', 1, 0, 4, 6, 0, NULL), (9, 'g', 1, 0, 5, 7, 0, 9)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let hidden = tonight(&db, Mode::Anime, true).await.unwrap();
        assert_eq!(shown(&hidden), [(Length::Evening, 1, 1, 100)]);
        let all = tonight(&db, Mode::Anime, false).await.unwrap();
        assert_eq!(all[0].title, "Adult");
        // Three images are a chapter of three pages; a book has no page count, so it takes the usual seven minutes.
        let manga = tonight(&db, Mode::Manga, true).await.unwrap();
        assert_eq!(shown(&manga), [(Length::HalfHour, 4, 2, 8)]);
        let first = &manga[0].units[0];
        assert_eq!((first.file_id, first.kind.as_str()), (4, "chapter"));

        // An OVA of its own goes in its place, and not by itself before that.
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                for sql in [
                    "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (6, 'anime', 'Show', 0, 0), (7, 'anime', 'Its OVA', 0, 0)",
                    "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (6, 'current', 0, 0), (7, 'planning', 0, 0)",
                    "INSERT INTO units (id, series_id, kind, number, duration_s) VALUES (8, 6, 'episode', 1, 600), (9, 6, 'episode', 2, 600), (10, 7, 'episode', 1, 600)",
                    "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES \
                     (10, 'h', 1, 0, 6, 8, 0), (11, 'i', 1, 0, 6, 9, 0), (12, 'j', 1, 0, 7, 10, 0)",
                    "INSERT INTO placements (series_id, after, guest_id) VALUES (6, 1, 7)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let picks = tonight(&db, Mode::Anime, true).await.unwrap();
        assert!(picks.iter().all(|pick| pick.series_id != 7));
        let units = &picks[0].units;
        assert_eq!((picks[0].series_id, picks[0].minutes), (6, 30));
        assert_eq!(units[1].of.as_ref().unwrap().title, "Its OVA");
    }
}
