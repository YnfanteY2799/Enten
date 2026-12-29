//! Series that are one here and several on AniList, and the other way round (`docs/reference/library.md` §6.14-3).
//!
//! A rule says where the numbers of a series belong. Whoever finds out what a file is asks [`Rules::land`] last, so names,
//! picks and AniList answers go on meaning the entry they always meant.

use sqlx::{FromRow, SqliteConnection};

/// One row of `series_parts`.
#[derive(Debug, Clone, PartialEq, FromRow)]
pub(crate) struct Rule {
    pub id: i64,
    pub kind: String,
    pub from_id: i64,
    pub into_id: i64,
    pub unit: String,
    pub first: f64,
    pub last: Option<f64>,
    pub shift: i64,
    pub shift_volumes: i64,
    pub shift_specials: i64,
    pub created_at: i64,
}

impl Rule {
    pub fn is_merge(&self) -> bool {
        self.kind == "merge"
    }

    /// What is added to a number of this kind. `None` for one that a split leaves where it is.
    pub fn shift_of(&self, kind: &str) -> Option<i64> {
        if kind == self.unit {
            return Some(self.shift);
        }
        match kind {
            _ if !self.is_merge() => None,
            "special" => Some(self.shift_specials),
            "volume" => Some(self.shift_volumes),
            _ => Some(0),
        }
    }

    /// Where a number of `from_id` is now.
    fn moves(&self, kind: &str, number: f64) -> Option<i64> {
        let within = self.is_merge()
            || number >= self.first && self.last.is_none_or(|last| number < last.floor() + 1.0);
        self.shift_of(kind).filter(|_| within)
    }
}

/// Every rule there is. There are never many.
#[derive(Debug, Clone, Default)]
pub(crate) struct Rules(Vec<Rule>);

impl Rules {
    pub async fn read(conn: &mut SqliteConnection) -> Result<Self, sqlx::Error> {
        let rules = sqlx::query_as(
            "SELECT id, kind, from_id, into_id, unit, first, last, shift, shift_volumes, shift_specials, created_at \
             FROM series_parts ORDER BY first, id",
        )
        .fetch_all(conn)
        .await?;
        Ok(Self(rules))
    }

    pub fn all(&self) -> impl Iterator<Item = &Rule> {
        self.0.iter()
    }

    pub fn merge_of(&self, series_id: i64) -> Option<&Rule> {
        self.all()
            .find(|rule| rule.is_merge() && rule.from_id == series_id)
    }

    /// The series this one is a part of, or itself.
    pub fn whole(&self, series_id: i64) -> i64 {
        self.merge_of(series_id)
            .map_or(series_id, |rule| rule.into_id)
    }

    /// The parts that were put into a series, by number.
    pub fn parts_of(&self, series_id: i64) -> impl Iterator<Item = &Rule> {
        self.all().filter(move |rule| rule.into_id == series_id)
    }

    /// The series and what to add to the number, for a number that a name or a page says. Nothing goes twice.
    pub fn land(&self, series_id: i64, unit: Option<(&str, f64)>) -> (i64, i64) {
        if let Some(rule) = self.merge_of(series_id) {
            let shift = unit.and_then(|(kind, _)| rule.shift_of(kind));
            return (rule.into_id, shift.unwrap_or(0));
        }
        let split = unit.and_then(|(kind, number)| {
            self.all()
                .filter(|rule| rule.from_id == series_id)
                .find_map(|rule| Some((rule.into_id, rule.moves(kind, number)?)))
        });
        split.unwrap_or((series_id, 0))
    }
}

/// Keeps what AniList just said of a series that others were put into, before [`settle`] writes over it.
pub(super) async fn keep_own(
    conn: &mut SqliteConnection,
    series_id: i64,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE series_parts SET own = (SELECT json_object('total', total_units, 'volumes', total_volumes, 'status', status, \
             'nextAt', next_airing_at, 'nextUnit', next_airing_unit) FROM series WHERE id = ?1) \
         WHERE into_id = ?1 AND kind = 'merge'",
    )
    .bind(series_id)
    .execute(conn)
    .await?;
    Ok(())
}

/// A series is as long as its parts together, and it ends when the last of them does.
pub(crate) async fn settle(conn: &mut SqliteConnection, series_id: i64) -> Result<(), sqlx::Error> {
    let whole: Option<i64> = sqlx::query_scalar(
        "SELECT into_id FROM series_parts WHERE kind = 'merge' AND from_id = ?1",
    )
    .bind(series_id)
    .fetch_optional(&mut *conn)
    .await?;
    let id = whole.unwrap_or(series_id);
    let settled = sqlx::query(
        "UPDATE series AS w SET \
           total_units = CASE WHEN l.unit = 'volume' THEN w.total_units ELSE l.first - 1 + l.total_units END, \
           total_volumes = CASE WHEN l.unit = 'volume' THEN l.first - 1 + l.total_volumes \
             ELSE l.shift_volumes + COALESCE(l.total_volumes, NULLIF(w.total_volumes, 0) - l.shift_volumes) END, \
           status = CASE WHEN l.status = 'NOT_YET_RELEASED' THEN 'RELEASING' ELSE COALESCE(l.status, w.status) END, \
           next_airing_at = COALESCE(l.next_airing_at, json_extract(l.own, '$.nextAt')), \
           next_airing_unit = CASE WHEN l.next_airing_at IS NULL THEN json_extract(l.own, '$.nextUnit') ELSE l.first - 1 + l.next_airing_unit END \
         FROM (SELECT p.*, s.total_units, s.total_volumes, s.status, s.next_airing_at, s.next_airing_unit \
               FROM series_parts p JOIN series s ON s.id = p.from_id \
               WHERE p.into_id = ?1 AND p.kind = 'merge' ORDER BY p.first DESC LIMIT 1) AS l \
         WHERE w.id = ?1",
    )
    .bind(id)
    .execute(&mut *conn)
    .await?
    .rows_affected();
    if settled > 0 {
        super::units::complete(conn, id).await?;
    }
    Ok(())
}

/// Takes away what [`settle`] wrote, once a part has left.
pub(crate) async fn restore(
    conn: &mut SqliteConnection,
    series_id: i64,
    own: Option<String>,
) -> Result<(), sqlx::Error> {
    if let Some(own) = own {
        sqlx::query(
            "UPDATE series SET total_units = json_extract(?2, '$.total'), total_volumes = json_extract(?2, '$.volumes'), \
               status = json_extract(?2, '$.status'), next_airing_at = json_extract(?2, '$.nextAt'), \
               next_airing_unit = json_extract(?2, '$.nextUnit') WHERE id = ?1",
        )
        .bind(series_id)
        .bind(own)
        .execute(&mut *conn)
        .await?;
    }
    settle(conn, series_id).await?;
    super::units::complete(conn, series_id).await
}
