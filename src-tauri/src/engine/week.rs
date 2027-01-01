//! Speed by the hour (F29): what each half hour of the week says, by the clock of this computer.

use chrono::{DateTime, Datelike, Duration, TimeZone, Timelike};
use serde::Serialize;

/// Half hours in a day, and in a week that begins on Monday at 00:00.
const DAY: usize = 48;
const WEEK: usize = 7 * DAY;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Speed {
    #[default]
    Full,
    Slow,
    Paused,
}

/// What counts now, and when something else does. `until` is `None` when the whole week is the same.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Hour {
    pub speed: Speed,
    pub until: Option<i64>,
}

/// `bandwidth.week`: 336 letters, `f`, `s` or `p`. Anything else is full speed all week.
fn read(week: &str) -> Option<Vec<Speed>> {
    let cells: Vec<Speed> = week
        .bytes()
        .map(|letter| match letter {
            b'f' => Some(Speed::Full),
            b's' => Some(Speed::Slow),
            b'p' => Some(Speed::Paused),
            _ => None,
        })
        .collect::<Option<_>>()?;
    (cells.len() == WEEK).then_some(cells)
}

pub fn now<Tz: TimeZone>(week: &str, at: &DateTime<Tz>) -> Hour {
    let whole = Hour {
        speed: Speed::Full,
        until: None,
    };
    let Some(cells) = read(week) else {
        return whole;
    };
    let in_day = at.hour() as usize * 2 + at.minute() as usize / 30;
    let start = at.weekday().num_days_from_monday() as usize * DAY + in_day;
    let speed = cells[start];
    let ahead = (1..WEEK).find(|ahead| cells[(start + ahead) % WEEK] != speed);
    Hour {
        speed,
        until: ahead.and_then(|ahead| {
            // By the clock on the wall, so that a change to summer time in between moves nothing.
            let midnight = at.date_naive().and_hms_opt(0, 0, 0)?;
            let wall = midnight + Duration::minutes((in_day + ahead) as i64 * 30);
            let there = |wall| at.timezone().from_local_datetime(&wall).earliest();
            // An hour that is left out begins when it would have ended.
            let moment = there(wall).or_else(|| there(wall + Duration::hours(1)))?;
            Some(moment.timestamp_millis())
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{FixedOffset, Utc};

    /// Slow from Monday to Friday 09:00–18:00, paused 20:00–23:00.
    fn work_week() -> String {
        (0..WEEK)
            .map(|at| match (at / DAY, at % DAY) {
                (0..5, 18..36) => 's',
                (0..5, 40..46) => 'p',
                _ => 'f',
            })
            .collect()
    }

    fn at(day: u32, hour: u32, minute: u32) -> DateTime<FixedOffset> {
        // The 4th of January 2027 is a Monday.
        let zone = FixedOffset::west_opt(4 * 3600).unwrap();
        zone.with_ymd_and_hms(2027, 1, day, hour, minute, 0)
            .unwrap()
    }

    #[test]
    fn each_half_hour_says_its_speed_and_when_it_ends() {
        let week = work_week();
        let said = |day, hour, minute| {
            let hour = now(&week, &at(day, hour, minute));
            (hour.speed, hour.until)
        };
        let ms = |day, hour| Some(at(day, hour, 0).timestamp_millis());
        assert_eq!(said(4, 8, 59), (Speed::Full, ms(4, 9)));
        assert_eq!(said(4, 9, 0), (Speed::Slow, ms(4, 18)));
        assert_eq!(said(4, 22, 59), (Speed::Paused, ms(4, 23)));
        // Friday night goes on until Monday morning, over the end of the week.
        assert_eq!(said(8, 23, 0), (Speed::Full, ms(11, 9)));
        assert_eq!(said(10, 12, 0), (Speed::Full, ms(11, 9)));
    }

    #[test]
    fn a_week_that_is_the_same_all_over_never_ends() {
        let all = "p".repeat(WEEK);
        let hour = now(&all, &at(5, 3, 0));
        assert_eq!((hour.speed, hour.until), (Speed::Paused, None));
    }

    #[test]
    fn what_cannot_be_read_is_full_speed() {
        for week in ["", "fff", &"x".repeat(WEEK), &"s".repeat(WEEK + 1)] {
            let hour = now(week, &Utc::now());
            assert_eq!((hour.speed, hour.until), (Speed::Full, None));
        }
    }
}
