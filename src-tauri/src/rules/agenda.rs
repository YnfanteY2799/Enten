//! What the pages Following and Calendar show: what comes, what came out, and what waits (§9).

use std::collections::hash_map::Entry;
use std::collections::{HashMap, HashSet};

use chrono::{Datelike, Local, TimeZone};
use sqlx::Row;
use sqlx::sqlite::SqliteRow;

use super::dates::{self, Rhythm};
use super::judge::DAY;
use super::names::main_kind;
use super::types::{
    CalendarItem, CalendarList, FollowingOverview, NextUnit, RadarItem, RuleDecision, UnitState,
};
use super::{groups, store};
use crate::db::{Db, json_ids};
use crate::error::IpcError;
use crate::home::{day_bounds, slots};
use crate::library;
use crate::series::{SeriesCard, card_of, series_columns};
use crate::settings::Mode;
use crate::trackers::Main;
use crate::trackers::ids::{Ids, ids_sql};
use crate::trackers::media::{Season, season_of};

/// Radar says what is expected this far ahead.
const AHEAD: i64 = 14 * DAY;
/// Nobody asks for more than a month and the weeks around it.
const LONGEST: i64 = 62 * DAY;
const WEEK: i64 = 7 * DAY;

/// A series of the user's, with what is known of its dates.
struct Known {
    card: SeriesCard,
    id: i64,
    /// `None`: it is only followed.
    shelf: Option<String>,
    /// The first number a rule that is on fetches. `Some(None)`: it was not looked at yet.
    follows: Option<Option<f64>>,
    said: Option<Said>,
    total: Option<i64>,
}

/// The next one, as the main tracker says it.
#[derive(Clone, Copy)]
struct Said {
    at: i64,
    unit: Option<f64>,
    about: bool,
}

impl Known {
    fn read(row: &SqliteRow, main: Main) -> Result<Self, sqlx::Error> {
        let at: Option<i64> = row.try_get("next_airing_at")?;
        let unit = row.try_get("next_airing_unit")?;
        let about = row.try_get("about")?;
        let on: bool = row.try_get("follows")?;
        let start: Option<f64> = row.try_get("start_from")?;
        Ok(Self {
            card: card_of(row, main)?,
            id: row.try_get("id")?,
            shelf: row.try_get("list_status")?,
            follows: on.then_some(start),
            // In Local no date of a tracker counts, also not one from before.
            said: at
                .filter(|_| main != Main::Local)
                .map(|at| Said { at, unit, about }),
            total: row.try_get("total_units")?,
        })
    }

    fn is_mine(&self) -> bool {
        self.follows.is_some()
            || self
                .shelf
                .as_deref()
                .is_some_and(|status| status != "dropped")
    }

    /// What comes next: as the tracker says, or as its releases go.
    fn next(&self, kind: &str, rhythm: Option<&Rhythm>, now: i64) -> Option<NextUnit> {
        let of = |number, at, about| NextUnit {
            kind: kind.into(),
            number,
            at,
            about,
        };
        match self.said {
            Some(said) if said.at > now => Some(of(said.unit, said.at, said.about)),
            // The tracker was not asked since.
            Some(said) => said
                .slots(self.total, (now, now + WEEK + 1), now)
                .into_iter()
                .find(|(_, at, _)| *at > now)
                .map(|(unit, at, about)| of(unit, at, about)),
            None => rhythm
                .and_then(|rhythm| rhythm.next(now))
                .map(|(number, at)| of(Some(number), at, true)),
        }
    }
}

impl Said {
    fn slots(
        self,
        total: Option<i64>,
        window: (i64, i64),
        now: i64,
    ) -> Vec<(Option<f64>, i64, bool)> {
        let total = total.filter(|total| *total > 0);
        slots(self.at, self.unit, total, self.about, window, now)
            .into_iter()
            .map(|slot| (slot.unit, slot.at, slot.expected && slot.at > now))
            .collect()
    }
}

/// The library and what is followed, without what is hidden.
async fn known(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<Known>, IpcError> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        series_columns!(),
        ", li.list_status, fr.id IS NOT NULL AS follows, fr.start_from, \
            COALESCE(json_extract(s.metadata_json, '$.about'), 0) = 1 AS about \
         FROM series s LEFT JOIN library_items li ON li.series_id = s.id AND li.deleted_at IS NULL \
           LEFT JOIN follow_rules fr ON fr.series_id = s.id AND fr.enabled = 1 AND fr.deleted_at IS NULL \
         WHERE s.mode = ?1 AND (li.series_id IS NOT NULL OR fr.id IS NOT NULL) \
           AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) \
           AND s.id NOT IN (SELECT series_id FROM veiled)",
    ))
    .bind(mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    let main = db.main();
    Ok(rows
        .iter()
        .map(|row| Known::read(row, main))
        .collect::<Result<_, _>>()?)
}

/// Says how far along an episode is.
#[derive(Default)]
struct States {
    held: HashMap<i64, Vec<(f64, f64)>>,
    auto: HashMap<(i64, u64), String>,
    /// Whether anything downloads at all.
    busy: bool,
    coming: HashMap<i64, Vec<(f64, f64)>>,
}

impl States {
    async fn load(db: &Db, mode: Mode, ids: &[i64]) -> Result<Self, IpcError> {
        let ids = json_ids(ids);
        let held: Vec<(i64, f64, f64)> = sqlx::query_as(
            "SELECT u.series_id, u.number, COALESCE(f.unit_to, u.number) FROM files f JOIN units u ON u.id = f.unit_id \
             WHERE u.series_id IN (SELECT value FROM json_each(?1)) AND u.kind = ?2 AND f.missing_at IS NULL",
        )
        .bind(&ids)
        .bind(main_kind(mode))
        .fetch_all(&db.reader)
        .await?;
        let auto: Vec<(i64, f64, String)> = sqlx::query_as(
            "SELECT series_id, number, state FROM auto_units \
             WHERE series_id IN (SELECT value FROM json_each(?1)) AND kind = ?2",
        )
        .bind(&ids)
        .bind(main_kind(mode))
        .fetch_all(&db.reader)
        .await?;
        let busy = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM torrents WHERE mode = ?1 AND state IN ('metadata', 'queued', 'downloading', 'scanning', 'paused')) \
                 OR EXISTS (SELECT 1 FROM http_transfers WHERE mode = ?1 AND state IN ('queued', 'downloading', 'scanning', 'paused'))",
        )
        .bind(mode.as_str())
        .fetch_one(&db.reader)
        .await?;
        let mut out = Self {
            busy,
            ..Self::default()
        };
        for (id, from, to) in held {
            out.held.entry(id).or_default().push((from, to));
        }
        for (id, number, state) in auto {
            out.auto.insert((id, number.to_bits()), state);
        }
        Ok(out)
    }

    async fn of(
        &mut self,
        db: &Db,
        one: &Known,
        next: &NextUnit,
        now: i64,
    ) -> Result<UnitState, IpcError> {
        let Some(number) = next.number else {
            return Ok(UnitState::Expected);
        };
        let has = |spans: Option<&Vec<(f64, f64)>>| {
            spans.is_some_and(|all| all.iter().any(|(from, to)| (*from..=*to).contains(&number)))
        };
        if has(self.held.get(&one.id)) {
            return Ok(UnitState::Ready);
        }
        if self.busy {
            if let Entry::Vacant(slot) = self.coming.entry(one.id) {
                let coming = library::units_coming(db, one.id).await?;
                let spans = coming
                    .into_iter()
                    .filter(|(kind, ..)| *kind == next.kind)
                    .map(|(_, from, to)| (from, to))
                    .collect();
                slot.insert(spans);
            }
            if has(self.coming.get(&one.id)) {
                return Ok(UnitState::Downloading);
            }
        }
        let waits = match self.auto.get(&(one.id, number.to_bits())) {
            Some(state) => matches!(state.as_str(), "seen" | "waiting"),
            // It is out, and no source has it yet.
            None => {
                next.at <= now
                    && !next.about
                    && one.follows.flatten().is_some_and(|from| number >= from)
            }
        };
        Ok(if waits && one.follows.is_some() {
            UnitState::Waiting
        } else {
            UnitState::Expected
        })
    }
}

async fn entries(
    db: &Db,
    mode: Mode,
    series: &[Known],
    window: (i64, i64),
    now: i64,
) -> Result<Vec<CalendarItem>, IpcError> {
    let ids: Vec<i64> = series.iter().map(|one| one.id).collect();
    let mut states = States::load(db, mode, &ids).await?;
    let rhythms = dates::rhythms(db, mode).await?;
    let mut out = Vec::new();
    for one in series {
        let times: Vec<(Option<f64>, i64, bool)> = match (one.said, rhythms.get(&one.id)) {
            (Some(said), _) => said.slots(one.total, window, now),
            (None, Some(rhythm)) => {
                let was = rhythm.out.iter().map(|&(n, at)| (Some(n), at, false));
                let coming = rhythm.coming(now, window.1);
                was.chain(coming.into_iter().map(|(n, at)| (Some(n), at, true)))
                    .filter(|(_, at, _)| (window.0..window.1).contains(at))
                    .collect()
            }
            (None, None) => Vec::new(),
        };
        for (number, at, about) in times {
            let next = NextUnit {
                kind: main_kind(mode).into(),
                number,
                at,
                about,
            };
            out.push(CalendarItem {
                state: states.of(db, one, &next, now).await?,
                series: one.card.clone(),
                next,
                followed: one.follows.is_some(),
            });
        }
    }
    sort(&mut out);
    Ok(out)
}

fn sort(items: &mut [CalendarItem]) {
    items.sort_by(|a, b| (a.next.at, &a.series.title).cmp(&(b.next.at, &b.series.title)));
}

/// The days a calendar shows.
#[derive(Debug, Clone, Copy)]
pub struct Span {
    from: i64,
    to: i64,
}

impl Span {
    pub fn new(from: i64, to: i64) -> Result<Self, IpcError> {
        let fits = to
            .checked_sub(from)
            .is_some_and(|days| (1..=LONGEST).contains(&days));
        // Far from any year there is nothing, and sums stay far from the end of the numbers.
        if !fits || from.abs() > 200 * 365 * DAY {
            return Err(IpcError::new("bad_range", "that is no range of days"));
        }
        Ok(Self { from, to })
    }
}

/// The seasons of which something can be on between these: a series often goes on into the season after its own.
pub fn seasons(Span { from, to }: Span) -> Vec<(Season, i32)> {
    let mut out = Vec::new();
    let mut at = from - 91 * DAY;
    loop {
        if let Some(day) = Local.timestamp_millis_opt(at.min(to)).earliest() {
            let season = season_of(day.date_naive());
            if !out.contains(&season) {
                out.push(season);
            }
        }
        if at >= to {
            return out;
        }
        at += 28 * DAY;
    }
}

/// `calendar_list`. `others` are the series of the seasons, for *All*.
pub async fn calendar(
    db: &Db,
    mode: Mode,
    span: Span,
    list: CalendarList,
    others: Vec<SeriesCard>,
    hide18: bool,
    now: i64,
) -> Result<Vec<CalendarItem>, IpcError> {
    let window = (span.from, span.to);
    let mut series = known(db, mode, hide18).await?;
    match list {
        CalendarList::Mine => series.retain(Known::is_mine),
        CalendarList::Plan => series.retain(|one| one.shelf.as_deref() == Some("planning")),
        CalendarList::All => {}
    }
    let mut out = entries(db, mode, &series, window, now).await?;
    if list != CalendarList::All || db.main() == Main::Local {
        return Ok(out);
    }
    // The ones that are hidden are not among the known: they must not come in with the season.
    let hidden: Vec<Option<String>> = sqlx::query_scalar(concat!(
        "SELECT ",
        ids_sql!("s"),
        " FROM series s WHERE s.id IN (SELECT series_id FROM veiled)"
    ))
    .fetch_all(&db.reader)
    .await?;
    let mut there: HashSet<_> = hidden
        .iter()
        .flat_map(|ids| {
            let ids = Ids::read(ids.as_deref());
            ids.named(db.main()).cloned()
        })
        .collect();
    there.extend(series.iter().filter_map(|one| one.card.series_ref.clone()));
    for card in others {
        let (Some(name), Some(next)) = (card.series_ref.clone(), card.next_airing.clone()) else {
            continue;
        };
        if !there.insert(name) {
            continue;
        }
        let said = Said {
            at: next.at,
            unit: Some(next.unit as f64),
            about: next.about,
        };
        let total = card.episodes.or(card.chapters);
        for (number, at, about) in said.slots(total, window, now) {
            out.push(CalendarItem {
                series: card.clone(),
                next: NextUnit {
                    kind: main_kind(mode).into(),
                    number,
                    at,
                    about,
                },
                state: UnitState::Expected,
                followed: false,
            });
        }
    }
    sort(&mut out);
    Ok(out)
}

/// What comes next of each series that is on the shelf or followed.
pub async fn nexts(
    db: &Db,
    mode: Mode,
    hide18: bool,
    now: i64,
) -> Result<HashMap<i64, NextUnit>, IpcError> {
    let rhythms = dates::rhythms(db, mode).await?;
    Ok(known(db, mode, hide18)
        .await?
        .iter()
        .filter_map(|one| {
            let next = one.next(main_kind(mode), rhythms.get(&one.id), now)?;
            Some((one.id, next))
        })
        .collect())
}

/// What comes next of each series that is followed, the first one first.
async fn expected(
    db: &Db,
    mode: Mode,
    followed: &[Known],
    now: i64,
) -> Result<Vec<CalendarItem>, IpcError> {
    let ids: Vec<i64> = followed.iter().map(|one| one.id).collect();
    let mut states = States::load(db, mode, &ids).await?;
    let rhythms = dates::rhythms(db, mode).await?;
    let mut out = Vec::new();
    for one in followed {
        let Some(next) = one.next(main_kind(mode), rhythms.get(&one.id), now) else {
            continue;
        };
        out.push(CalendarItem {
            state: states.of(db, one, &next, now).await?,
            series: one.card.clone(),
            next,
            followed: true,
        });
    }
    sort(&mut out);
    Ok(out)
}

async fn followed(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<Known>, IpcError> {
    let mut all = known(db, mode, hide18).await?;
    all.retain(|one| one.follows.is_some());
    Ok(all)
}

/// Monday to Sunday, by the clock of this computer.
fn this_week(now: i64) -> (i64, i64) {
    let Some(today) = Local.timestamp_millis_opt(now).earliest() else {
        return (now, now + WEEK);
    };
    let back = i64::from(today.weekday().num_days_from_monday());
    let start = |days: i64| {
        let day = today.date_naive() + chrono::Duration::days(days);
        let noon = day.and_hms_opt(12, 0, 0);
        noon.and_then(|noon| Local.from_local_datetime(&noon).earliest())
            .map_or(now + days * DAY, |noon| day_bounds(&noon).0)
    };
    (start(-back), start(7 - back))
}

/// `following_overview`.
pub async fn overview(
    db: &Db,
    mode: Mode,
    hide18: bool,
    seen: Option<i64>,
    next_look: i64,
    now: i64,
) -> Result<FollowingOverview, IpcError> {
    let followed = followed(db, mode, hide18).await?;
    let coming = expected(db, mode, &followed, now).await?;
    let fresh = store::came_out(db, mode, None, Some(seen.unwrap_or(0)), hide18).await?;
    let last_look_at: Option<i64> = sqlx::query_scalar(
        "SELECT MAX(fr.last_poll_at) FROM follow_rules fr JOIN series s ON s.id = fr.series_id \
         WHERE s.mode = ?1 AND fr.deleted_at IS NULL",
    )
    .bind(mode.as_str())
    .fetch_one(&db.reader)
    .await?;
    // Without a rule the sources are asked for the groups.
    let last_look_at = match last_look_at {
        None if !groups::groups(db, mode).await?.is_empty() => {
            store::looks(db).await?.into_values().max()
        }
        known => known,
    };
    Ok(FollowingOverview {
        next: coming
            .into_iter()
            .find(|one| one.state == UnitState::Expected),
        week: entries(db, mode, &followed, this_week(now), now).await?,
        fresh: with_cards(db, fresh).await?,
        waiting: store::open(db, mode, hide18).await?,
        last_look_at,
        next_look_at: Some(next_look).filter(|at| *at > now),
    })
}

/// `radar_list`: what is expected comes with the first page.
pub async fn radar(
    db: &Db,
    mode: Mode,
    before: Option<i64>,
    hide18: bool,
    now: i64,
) -> Result<Vec<RadarItem>, IpcError> {
    let mut out = Vec::new();
    if before.is_none() {
        let followed = followed(db, mode, hide18).await?;
        let coming = expected(db, mode, &followed, now).await?;
        out.extend(
            coming
                .into_iter()
                .filter(|one| one.next.at < now + AHEAD && one.state != UnitState::Ready)
                .map(|item| RadarItem::Expected { item }),
        );
    }
    let came = store::came_out(db, mode, before, None, hide18).await?;
    out.extend(with_cards(db, came).await?);
    Ok(out)
}

async fn with_cards(db: &Db, decisions: Vec<RuleDecision>) -> Result<Vec<RadarItem>, IpcError> {
    let ids: Vec<i64> = decisions.iter().filter_map(|one| one.series_id).collect();
    let rows = sqlx::query(concat!(
        "SELECT ",
        series_columns!(),
        " FROM series s WHERE s.id IN (SELECT value FROM json_each(?1))"
    ))
    .bind(json_ids(&ids))
    .fetch_all(&db.reader)
    .await?;
    let mut cards: HashMap<i64, SeriesCard> = HashMap::new();
    for row in &rows {
        cards.insert(row.try_get("id")?, card_of(row, db.main())?);
    }
    Ok(decisions
        .into_iter()
        .map(|decision| RadarItem::Out {
            series: decision.series_id.and_then(|id| cards.get(&id)).cloned(),
            decision,
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_week_begins_on_monday_and_has_seven_days() {
        // A Thursday, and then the Monday and the Sunday of it.
        for day in [31, 28] {
            let now = Local.with_ymd_and_hms(2026, 12, day, 9, 0, 0).unwrap();
            let (from, to) = this_week(now.timestamp_millis());
            let at = |ms| Local.timestamp_millis_opt(ms).unwrap().date_naive();
            assert_eq!(at(from).to_string(), "2026-12-28");
            assert_eq!(at(to).to_string(), "2027-01-04");
        }
    }

    #[test]
    fn a_range_knows_its_seasons() {
        let at = |y, m, d| {
            let noon = Local.with_ymd_and_hms(y, m, d, 12, 0, 0).unwrap();
            noon.timestamp_millis()
        };
        let names = |from, to| -> Vec<String> {
            let all = seasons(Span::new(from, to).unwrap()).into_iter();
            all.map(|(season, year)| format!("{} {year}", season.as_str()))
                .collect()
        };
        assert_eq!(
            names(at(2026, 11, 9), at(2026, 11, 16)),
            ["SUMMER 2026", "FALL 2026"]
        );
        assert_eq!(
            names(at(2026, 12, 14), at(2027, 1, 11)),
            ["SUMMER 2026", "FALL 2026", "WINTER 2027"]
        );
    }
}
