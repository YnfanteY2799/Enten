//! Two AniList entries as one series, and one series as two (`docs/reference/library.md` §6.14-3). Only rows change: every
//! file stays where it is.

use serde::Serialize;
use sqlx::SqliteConnection;

use super::filing::{count_files, join_library};
use super::items::counted_kind;
use super::layout::UnitRef;
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::series::parts::{Rule, Rules, restore, settle};
use crate::settings::Mode;
use crate::trackers::SeriesRef;
use crate::trackers::ids::{Ids, ids_sql};

/// `SeriesPart` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeriesPart {
    pub id: i64,
    /// `merge` or `split`.
    pub kind: String,
    /// `into`: numbers of the other series are here. `out`: numbers of this one are there.
    pub way: &'static str,
    pub series_id: i64,
    pub series_ref: Option<SeriesRef>,
    pub title: String,
    pub title_romaji: String,
    pub unit: String,
    /// The numbers it is about, as this series counts them.
    pub first: f64,
    pub last: Option<f64>,
    /// The number the first of them has in the other series.
    pub there: f64,
}

/// What a merge or a split did.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Parted {
    pub part_id: i64,
    /// The series that has them now.
    pub series_id: i64,
    pub files: u32,
}

/// The series and the number a file belongs to, once its name said what it is.
pub(super) fn landed(
    rules: &Rules,
    series_id: i64,
    unit: Option<UnitRef>,
) -> (i64, Option<UnitRef>) {
    let (into, shift) = rules.land(series_id, unit.map(|one| (one.kind.as_str(), one.number)));
    if into == series_id {
        return (series_id, unit);
    }
    let volumes = rules
        .merge_of(series_id)
        .map_or(0, |rule| rule.shift_of("volume").unwrap_or(0));
    let unit = unit.map(|one| UnitRef {
        number: one.number + shift as f64,
        to: one.to.map(|to| to + shift as f64),
        volume: one.volume.map(|volume| volume + volumes),
        ..one
    });
    (into, unit)
}

fn refuse(code: &'static str, message: &str) -> IpcError {
    IpcError::new(code, message.to_string())
}

/// What a series looks like before its numbers move.
struct Side {
    mode: Mode,
    counted: &'static str,
    total: Option<i64>,
    volumes: Option<i64>,
    /// Kind and number of every unit, and whether there is a file or progress.
    units: Vec<(String, f64, bool)>,
}

impl Side {
    async fn read(conn: &mut SqliteConnection, id: i64) -> Result<Option<Self>, sqlx::Error> {
        let row: Option<(String, Option<i64>, Option<i64>)> =
            sqlx::query_as("SELECT mode, total_units, total_volumes FROM series WHERE id = ?1")
                .bind(id)
                .fetch_optional(&mut *conn)
                .await?;
        let Some((mode, total, volumes)) = row else {
            return Ok(None);
        };
        let units: Vec<(String, f64, bool)> = sqlx::query_as(
            "SELECT kind, number, EXISTS (SELECT 1 FROM files WHERE unit_id = units.id) \
               OR EXISTS (SELECT 1 FROM progress WHERE unit_id = units.id) FROM units WHERE series_id = ?1",
        )
        .bind(id)
        .fetch_all(conn)
        .await?;
        let mode = Mode::from_label(&mode);
        let counted = counted_kind(
            mode,
            units.iter().map(|(kind, _, used)| (kind.as_str(), *used)),
        );
        Ok(Some(Self {
            mode,
            counted,
            total: total.filter(|total| *total > 0),
            volumes: volumes.filter(|total| *total > 0),
            units,
        }))
    }

    fn used(&self, kind: &str) -> impl Iterator<Item = f64> {
        self.units
            .iter()
            .filter(move |(one, _, used)| one == kind && *used)
            .map(|(_, number, _)| *number)
    }

    /// The last number of a kind: AniList's count, or the last one that is known.
    fn last(&self, kind: &str) -> i64 {
        let total = match kind {
            "special" => None,
            "volume" => self.volumes,
            _ => self.total,
        };
        let known = |used: bool| {
            let mine = self
                .units
                .iter()
                .filter(|(one, _, has)| one == kind && (*has || !used));
            mine.map(|(_, number, _)| number.floor() as i64).max()
        };
        total
            .max(known(true))
            .or_else(|| known(false))
            .unwrap_or_default()
    }
}

/// The unit a person means by `start`: the number its first one gets.
fn whole_number(start: Option<i64>) -> Result<Option<i64>, IpcError> {
    match start {
        Some(start) if !(1..=5000).contains(&start) => Err(refuse(
            "invalid_args",
            "the first number is between 1 and 5000",
        )),
        start => Ok(start),
    }
}

/// `series_merge`: `from` goes on inside `into`. Its first number becomes `start`, or the one after the last.
pub(super) async fn merge(
    db: &Db,
    into: i64,
    from: i64,
    start: Option<i64>,
) -> Result<Parted, IpcError> {
    let start = whole_number(start)?;
    db.write(Priority::User, move |conn| {
        Box::pin(async move { merge_in(conn, into, from, start).await })
    })
    .await?
}

async fn merge_in(
    conn: &mut SqliteConnection,
    into: i64,
    from: i64,
    start: Option<i64>,
) -> Result<Result<Parted, IpcError>, sqlx::Error> {
    let rules = Rules::read(conn).await?;
    let busy = |id: i64| rules.merge_of(id).is_some();
    if into == from {
        return Ok(Err(refuse("same_series", "a series cannot join itself")));
    }
    if busy(into) || busy(from) || rules.parts_of(from).any(Rule::is_merge) {
        return Ok(Err(refuse(
            "joined_already",
            "one of the two is joined with another series already",
        )));
    }
    if rules.all().any(|rule| {
        (rule.from_id, rule.into_id) == (into, from) || (rule.from_id, rule.into_id) == (from, into)
    }) {
        return Ok(Err(refuse(
            "split_already",
            "these two were split: put them together again instead",
        )));
    }
    let (Some(whole), Some(part)) = (Side::read(conn, into).await?, Side::read(conn, from).await?)
    else {
        return Ok(Err(refuse("not_found", "that series is not known")));
    };
    if whole.mode != part.mode {
        return Ok(Err(refuse(
            "invalid_args",
            "an anime and a manga cannot be one series",
        )));
    }
    let unit = if part.units.is_empty() {
        whole.counted
    } else {
        part.counted
    };
    let start = start.unwrap_or_else(|| whole.last(unit) + 1);
    // Files that were counted on from the first series keep their numbers.
    let lowest = part.used(unit).reduce(f64::min);
    let counts_on = lowest.is_some_and(|lowest| lowest >= start as f64 && start > 1);
    let shift = if counts_on { 0 } else { start - 1 };
    let shift_of = |kind: &str| if kind == unit { 0 } else { whole.last(kind) };
    let (shift_volumes, shift_specials) = (shift_of("volume"), shift_of("special"));
    let taken = |kind: &str, shift: i64| {
        let here: Vec<f64> = whole.used(kind).collect();
        part.used(kind)
            .any(|number| here.contains(&(number + shift as f64)))
    };
    let beyond = whole.used(unit).any(|number| number >= start as f64);
    if beyond || taken(unit, shift) {
        return Ok(Err(refuse(
            "numbers_taken",
            "the series has files or progress at those numbers already",
        )));
    }

    let now = now_ms();
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO series_parts (kind, from_id, into_id, unit, first, shift, shift_volumes, shift_specials, own, created_at) \
         SELECT 'merge', ?1, ?2, ?3, ?4, ?5, ?6, ?7, \
           COALESCE((SELECT own FROM series_parts WHERE into_id = ?2 AND kind = 'merge' AND own IS NOT NULL LIMIT 1), \
             json_object('total', total_units, 'volumes', total_volumes, 'status', status, 'nextAt', next_airing_at, 'nextUnit', next_airing_unit)), ?8 \
         FROM series WHERE id = ?2 RETURNING id",
    )
    .bind(from)
    .bind(into)
    .bind(unit)
    .bind(start as f64)
    .bind(shift)
    .bind(if unit == "volume" { 0 } else { shift_volumes })
    .bind(shift_specials)
    .bind(now)
    .fetch_one(&mut *conn)
    .await?;
    let rules = Rules::read(conn).await?;
    let Some(rule) = rules.merge_of(from) else {
        return Err(sqlx::Error::RowNotFound);
    };
    let volumes = rule.shift_of("volume").unwrap_or(0);
    let files = move_units(conn, from, into, volumes, |kind, number| {
        rule.shift_of(kind).map(|shift| number + shift as f64)
    })
    .await?;
    let extras = sqlx::query("UPDATE files SET series_id = ?2 WHERE series_id = ?1")
        .bind(from)
        .bind(into)
        .execute(&mut *conn)
        .await?
        .rows_affected();
    settle(conn, into).await?;
    take_shelf(conn, from, into, now).await?;
    join_library(conn, into).await?;
    Ok(Ok(Parted {
        part_id: id,
        series_id: into,
        files: files + u32::try_from(extras).unwrap_or_default(),
    }))
}

/// The part leaves the shelf with everything the user wrote about it kept, and what the whole lacks goes over.
async fn take_shelf(
    conn: &mut SqliteConnection,
    from: i64,
    into: i64,
    now: i64,
) -> Result<(), sqlx::Error> {
    let there: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM library_items WHERE series_id = ?1 AND deleted_at IS NULL)",
    )
    .bind(from)
    .fetch_one(&mut *conn)
    .await?;
    if !there {
        return Ok(());
    }
    join_library(conn, into).await?;
    sqlx::query(
        "UPDATE library_items AS w SET score = COALESCE(w.score, p.score), note = COALESCE(NULLIF(w.note, ''), p.note), \
           started_at = COALESCE(MIN(w.started_at, p.started_at), w.started_at, p.started_at), \
           added_at = MIN(w.added_at, p.added_at), \
           tags = (SELECT json_group_array(value) FROM (SELECT value FROM json_each(w.tags) UNION SELECT value FROM json_each(p.tags))) \
         FROM library_items p WHERE w.series_id = ?2 AND p.series_id = ?1",
    )
    .bind(from)
    .bind(into)
    .execute(&mut *conn)
    .await?;
    sqlx::query(
        "INSERT OR IGNORE INTO collection_items (collection_id, series_id, position) \
         SELECT collection_id, ?2, position FROM collection_items WHERE series_id = ?1",
    )
    .bind(from)
    .bind(into)
    .execute(&mut *conn)
    .await?;
    sqlx::query("UPDATE library_items SET deleted_at = ?2, updated_at = ?2, on_disk_units = 0, on_disk_bytes = 0 WHERE series_id = ?1")
        .bind(from)
        .bind(now)
        .execute(&mut *conn)
        .await?;
    as_far_as_it_is(conn, into, now).await
}

/// A finished series that got more is not finished, and one whose last ones are all done is.
async fn as_far_as_it_is(
    conn: &mut SqliteConnection,
    series_id: i64,
    now: i64,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE library_items SET updated_at = ?2, \
           completed_at = CASE WHEN list_status = 'completed' THEN NULL ELSE completed_at END, \
           list_status = CASE WHEN list_status = 'completed' THEN 'current' ELSE list_status END \
         WHERE series_id = ?1 AND list_status = 'completed' AND EXISTS (SELECT 1 FROM units u LEFT JOIN progress p ON p.unit_id = u.id \
           WHERE u.series_id = ?1 AND u.kind IN ('episode', 'chapter') AND COALESCE(p.completed, 0) = 0)",
    )
    .bind(series_id)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    super::progress::finish(conn, series_id, now).await
}

/// `series_split`: the numbers `first` to `last` of `from` are another series, where the first of them is `start`.
pub(super) async fn split(
    db: &Db,
    from: i64,
    into: i64,
    (first, last): (i64, Option<i64>),
    start: Option<i64>,
) -> Result<Parted, IpcError> {
    let start = whole_number(start)?.unwrap_or(1);
    let first = whole_number(Some(first))?.unwrap_or(1);
    if last.is_some_and(|last| last < first) {
        return Err(refuse(
            "invalid_args",
            "the last number comes before the first",
        ));
    }
    db.write(Priority::User, move |conn| {
        Box::pin(async move { split_off(conn, from, into, (first, last), start).await })
    })
    .await?
}

async fn split_off(
    conn: &mut SqliteConnection,
    from: i64,
    into: i64,
    (first, last): (i64, Option<i64>),
    start: i64,
) -> Result<Result<Parted, IpcError>, sqlx::Error> {
    let rules = Rules::read(conn).await?;
    if from == into {
        return Ok(Err(refuse(
            "same_series",
            "that is the series it is in already",
        )));
    }
    if rules.merge_of(from).is_some() || rules.merge_of(into).is_some() {
        return Ok(Err(refuse(
            "joined_already",
            "one of the two is joined with another series already",
        )));
    }
    let (Some(whole), Some(other)) = (Side::read(conn, from).await?, Side::read(conn, into).await?)
    else {
        return Ok(Err(refuse("not_found", "that series is not known")));
    };
    if whole.mode != other.mode {
        return Ok(Err(refuse(
            "invalid_args",
            "an anime and a manga cannot be one series",
        )));
    }
    let unit = whole.counted;
    let (low, high) = (first as f64, last.map_or(f64::INFINITY, |last| last as f64));
    let crossing = |rule: &&Rule| {
        let there = rule.from_id == from && !rule.is_merge();
        // Parts that were put in here have to leave first, or nobody could tell the numbers apart again.
        let here = rule.into_id == from && rule.last.is_none_or(|end| end >= low);
        let opposite = rule.from_id == into && rule.into_id == from;
        there && rule.first <= high && rule.last.is_none_or(|end| end >= low)
            || here && rule.first <= high
            || opposite
    };
    if rules.all().any(|rule| crossing(&rule)) {
        return Ok(Err(refuse(
            "split_already",
            "some of these numbers were moved already",
        )));
    }
    let shift = start - first;
    let moving: Vec<f64> = whole
        .used(unit)
        .filter(|number| (low..high + 1.0).contains(number))
        .collect();
    if moving.is_empty() {
        return Ok(Err(refuse(
            "nothing_there",
            "there is nothing at those numbers",
        )));
    }
    let taken: Vec<f64> = other.used(unit).collect();
    if moving
        .iter()
        .any(|number| taken.contains(&(number + shift as f64)))
    {
        return Ok(Err(refuse(
            "numbers_taken",
            "the other series has files or progress at those numbers already",
        )));
    }

    let now = now_ms();
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO series_parts (kind, from_id, into_id, unit, first, last, shift, created_at) \
         VALUES ('split', ?1, ?2, ?3, ?4, ?5, ?6, ?7) RETURNING id",
    )
    .bind(from)
    .bind(into)
    .bind(unit)
    .bind(low)
    .bind(last.map(|last| last as f64))
    .bind(shift)
    .bind(now)
    .fetch_one(&mut *conn)
    .await?;
    let files = move_units(conn, from, into, 0, |kind, number| {
        (kind == unit && (low..high + 1.0).contains(&number)).then_some(number + shift as f64)
    })
    .await?;
    join_library(conn, into).await?;
    // Left aside or planned as one, both are.
    sqlx::query(
        "UPDATE library_items SET list_status = (SELECT list_status FROM library_items WHERE series_id = ?1) \
         WHERE series_id = ?2 AND added_at >= ?3 AND list_status = 'current' AND EXISTS ( \
           SELECT 1 FROM library_items WHERE series_id = ?1 AND list_status IN ('planning', 'paused', 'dropped') AND deleted_at IS NULL)",
    )
    .bind(from)
    .bind(into)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    super::progress::finish(conn, into, now).await?;
    crate::series::complete_units_of(conn, into).await?;
    crate::series::complete_units_of(conn, from).await?;
    count_files(conn, from).await?;
    super::progress::finish(conn, from, now).await?;
    Ok(Ok(Parted {
        part_id: id,
        series_id: into,
        files,
    }))
}

/// `series_part_undo`: every number goes back where it was, also the ones that came later.
pub(super) async fn undo(db: &Db, part_id: i64) -> Result<Parted, IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move { take_apart(conn, part_id).await })
    })
    .await?
}

async fn take_apart(
    conn: &mut SqliteConnection,
    part_id: i64,
) -> Result<Result<Parted, IpcError>, sqlx::Error> {
    let rules = Rules::read(conn).await?;
    let Some(rule) = rules.all().find(|rule| rule.id == part_id).cloned() else {
        return Ok(Err(refuse("not_found", "the two are not joined any more")));
    };
    let own: Option<String> = sqlx::query_scalar("SELECT own FROM series_parts WHERE id = ?1")
        .bind(part_id)
        .fetch_one(&mut *conn)
        .await?;
    // The next part in the same series begins where this one ends.
    let after = |of: fn(&Rule) -> i64| {
        let mine = of(&rule);
        rules
            .parts_of(rule.into_id)
            .filter(|other| other.is_merge() && of(other) > mine)
            .map(of)
            .min()
            .map_or(f64::INFINITY, |next| next as f64)
    };
    let next = rules
        .parts_of(rule.into_id)
        .filter(|other| other.is_merge() && other.first > rule.first)
        .map(|other| other.first)
        .reduce(f64::min)
        .unwrap_or(f64::INFINITY);
    let volumes = (
        rule.shift_volumes as f64,
        after(|other| other.shift_volumes),
    );
    let specials = (
        rule.shift_specials as f64,
        after(|other| other.shift_specials),
    );
    let shift = rule.shift as f64;
    let linked = if rule.is_merge() {
        -rule.shift_of("volume").unwrap_or(0)
    } else {
        0
    };
    let files = move_units(conn, rule.into_id, rule.from_id, linked, |kind, number| {
        if !rule.is_merge() {
            let (low, high) = (rule.first + shift, rule.last.map(|last| last + shift + 1.0));
            let mine = kind == rule.unit && number >= low && number < high.unwrap_or(f64::INFINITY);
            return mine.then_some(number - shift);
        }
        let back =
            |(from, to): (f64, f64)| (number > from && number <= to).then_some(number - from);
        match kind {
            _ if kind == rule.unit => {
                (number >= rule.first && number < next).then_some(number - shift)
            }
            "special" => back(specials),
            "volume" => back(volumes),
            _ => None,
        }
    })
    .await?;
    sqlx::query("DELETE FROM series_parts WHERE id = ?1")
        .bind(part_id)
        .execute(&mut *conn)
        .await?;
    let now = now_ms();
    if rule.is_merge() {
        restore(conn, rule.into_id, own).await?;
        // As it was on the shelf before, with its score and its note.
        sqlx::query("UPDATE library_items SET deleted_at = NULL, updated_at = ?3 WHERE series_id = ?1 AND deleted_at = ?2")
            .bind(rule.from_id)
            .bind(rule.created_at)
            .bind(now)
            .execute(&mut *conn)
            .await?;
    }
    if files > 0 {
        join_library(conn, rule.from_id).await?;
    }
    count_files(conn, rule.from_id).await?;
    super::progress::finish(conn, rule.from_id, now).await?;
    crate::series::complete_units_of(conn, rule.from_id).await?;
    if rule.is_merge() {
        super::progress::finish(conn, rule.into_id, now).await?;
        count_files(conn, rule.into_id).await?;
    } else {
        super::sorting::leave_shelf(conn, rule.into_id).await?;
    }
    Ok(Ok(Parted {
        part_id,
        series_id: rule.from_id,
        files,
    }))
}

/// Moves the units that `to` has a new number for, with their files, progress and history. Answers with how many files
/// moved. A unit nothing is known of makes room for the one that is there.
async fn move_units(
    conn: &mut SqliteConnection,
    from: i64,
    into: i64,
    volumes: i64,
    to: impl Fn(&str, f64) -> Option<f64>,
) -> Result<u32, sqlx::Error> {
    let units: Vec<(i64, String, f64)> = sqlx::query_as(
        "SELECT id, kind, number FROM units WHERE series_id = ?1 ORDER BY kind, number",
    )
    .bind(from)
    .fetch_all(&mut *conn)
    .await?;
    let mut files = 0;
    for (id, kind, number) in units {
        let Some(new) = to(&kind, number).filter(|new| *new >= 0.0) else {
            continue;
        };
        let there: Option<i64> = sqlx::query_scalar(
            "SELECT id FROM units WHERE series_id = ?1 AND kind = ?2 AND number = ?3",
        )
        .bind(into)
        .bind(&kind)
        .bind(new)
        .fetch_optional(&mut *conn)
        .await?;
        let by = new - number;
        // The volume a chapter is in counts on too.
        sqlx::query("UPDATE units SET volume = volume + ?2 WHERE id = ?1 AND kind = 'chapter'")
            .bind(id)
            .bind(volumes)
            .execute(&mut *conn)
            .await?;
        files += sqlx::query(
            "UPDATE files SET series_id = ?2, unit_id = ?3, unit_to = unit_to + ?4 WHERE unit_id = ?1",
        )
        .bind(id)
        .bind(into)
        .bind(there.unwrap_or(id))
        .bind(by)
        .execute(&mut *conn)
        .await?
        .rows_affected();
        sqlx::query("UPDATE history SET series_id = ?2, unit_id = ?3 WHERE unit_id = ?1")
            .bind(id)
            .bind(into)
            .bind(there.unwrap_or(id))
            .execute(&mut *conn)
            .await?;
        let Some(there) = there else {
            sqlx::query("UPDATE units SET series_id = ?2, number = ?3 WHERE id = ?1")
                .bind(id)
                .bind(into)
                .bind(new)
                .execute(&mut *conn)
                .await?;
            continue;
        };
        for sql in [
            "UPDATE OR IGNORE progress SET unit_id = ?2 WHERE unit_id = ?1",
            "UPDATE OR IGNORE cleanup_keep SET unit_id = ?2 WHERE unit_id = ?1",
            "UPDATE OR IGNORE skip_markers SET unit_id = ?2 WHERE unit_id = ?1",
            "UPDATE novel_marks SET unit_id = ?2 WHERE unit_id = ?1",
            "UPDATE units AS u SET title = COALESCE(u.title, o.title), aired_at = COALESCE(u.aired_at, o.aired_at), \
               duration_s = COALESCE(u.duration_s, o.duration_s), volume = COALESCE(u.volume, o.volume), \
               marker = COALESCE(u.marker, o.marker), marker_src = COALESCE(u.marker_src, o.marker_src) FROM units o WHERE u.id = ?2 AND o.id = ?1",
            "DELETE FROM units WHERE id = ?1 AND ?2 <> id",
        ] {
            sqlx::query(sql)
                .bind(id)
                .bind(there)
                .execute(&mut *conn)
                .await?;
        }
    }
    Ok(u32::try_from(files).unwrap_or(u32::MAX))
}

/// The parts a series was put together from, and what of it is elsewhere, for its page.
pub(super) async fn parts(db: &Db, series_id: i64) -> Result<Vec<SeriesPart>, IpcError> {
    let mut conn = db.reader.acquire().await?;
    let rules = Rules::read(&mut conn).await?;
    let mut out = Vec::new();
    let mine = |rule: &&Rule| rule.from_id == series_id || rule.into_id == series_id;
    for rule in rules.all().filter(mine) {
        let into = rule.into_id == series_id;
        let other = if into { rule.from_id } else { rule.into_id };
        let known: Option<(String, String, Option<String>)> = sqlx::query_as(
            concat!(
                "SELECT COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji), s.title_romaji, ",
                ids_sql!("s"),
                " FROM series s WHERE s.id = ?1",
            ),
        )
        .bind(other)
        .fetch_optional(&mut *conn)
        .await?;
        let Some((title, title_romaji, ids)) = known else {
            continue;
        };
        let shift = rule.shift as f64;
        // A merge counts in the whole, a split in the series it was taken from.
        let there = if rule.is_merge() {
            (rule.first, rule.last)
        } else {
            (rule.first + shift, rule.last.map(|last| last + shift))
        };
        let here = if rule.is_merge() {
            (rule.first - shift, rule.last.map(|last| last - shift))
        } else {
            (rule.first, rule.last)
        };
        let ((first, last), (other_first, _)) = if into { (there, here) } else { (here, there) };
        out.push(SeriesPart {
            id: rule.id,
            kind: rule.kind.clone(),
            way: if into { "into" } else { "out" },
            series_id: other,
            series_ref: Ids::read(ids.as_deref()).named(db.main()).cloned(),
            title,
            title_romaji,
            unit: rule.unit.clone(),
            first,
            last,
            there: other_first,
        });
    }
    Ok(out)
}

/// The rules, for a page that reads without writing.
pub(super) async fn rules(db: &Db) -> Result<Rules, IpcError> {
    Ok(Rules::read(&mut *db.reader.acquire().await?).await?)
}

#[cfg(test)]
mod tests;
