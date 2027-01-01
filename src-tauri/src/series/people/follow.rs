//! Following a studio, an author or a voice (F149, `docs/reference/trackers-rules.md` §8): once a day Enten looks whether
//! they have a new work. It never downloads anything.

use std::collections::HashSet;

use serde::Serialize;

use super::keep::{keep_profile, kept};
use super::read::{by_ids, local_cards};
use super::{PersonKind, not_found};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::series::{SeriesCard, SeriesMatcher};
use crate::settings::Mode;
use crate::trackers::anilist::people::AniWork;

const DAY: i64 = 24 * 60 * 60 * 1000;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonFollow {
    pub id: i64,
    pub name: String,
    pub name_native: Option<String>,
    pub kind: PersonKind,
    /// A notification for a new work.
    pub alerts: bool,
    /// How many series of the library they are in.
    pub in_library: i64,
    pub followed_at: i64,
    /// New since the user followed them, or since they said they saw it.
    pub fresh: Vec<SeriesCard>,
}

/// What `people_follow_set` says of one. What is `None` stays as it is.
#[derive(Debug, Clone, Copy, Default)]
pub struct Change {
    pub on: bool,
    pub alerts: Option<bool>,
    /// The new works are no news any more.
    pub seen: bool,
}

/// A work that a look found.
#[derive(Debug, Clone, PartialEq)]
pub struct NewWork {
    pub person: String,
    pub title: String,
}

#[derive(Debug, sqlx::FromRow)]
struct Row {
    id: i64,
    alerts: bool,
    known: String,
    followed_at: i64,
    last_checked_at: Option<i64>,
}

fn ids(known: &str) -> HashSet<i64> {
    serde_json::from_str(known).unwrap_or_default()
}

/// Whether it is news at all. AniList sends the newest and the best known works: one that only became popular is old.
fn is_news(work: &AniWork, known: &HashSet<i64>, followed_at: i64) -> bool {
    let Some(from) = chrono::DateTime::from_timestamp_millis(followed_at) else {
        return false;
    };
    let from = from.format("%Y%m%d").to_string().parse().unwrap_or(0);
    let date = work.media.start_date.unwrap_or_default();
    // A date that is not whole is as late as it can be.
    let out = date.year.map(|year| {
        let (month, day) = (date.month.unwrap_or(99), date.day.unwrap_or(99));
        i64::from(year) * 10_000 + i64::from(month) * 100 + i64::from(day)
    });
    !known.contains(&work.media.id)
        && work.media.status.as_deref() != Some("CANCELLED")
        && out.is_none_or(|out| out >= from)
}

/// `people_follows`.
pub async fn follows(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<PersonFollow>, IpcError> {
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT p.id, f.alerts, f.known, f.followed_at, f.last_checked_at FROM people_follows f \
         JOIN people p ON p.id = f.person_id WHERE p.mode = ?1 ORDER BY p.name COLLATE NOCASE, p.id",
    )
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;
    let all: Vec<i64> = rows.iter().map(|row| row.id).collect();
    let mut people = by_ids(db, hide18, &all).await?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let Some(person) = people.remove(&row.id) else {
            continue;
        };
        out.push(PersonFollow {
            id: person.id,
            name: person.name,
            name_native: person.name_native,
            kind: person.kind,
            alerts: row.alerts,
            in_library: person.in_library,
            followed_at: row.followed_at,
            fresh: fresh(db, mode, &row, hide18).await?,
        });
    }
    Ok(out)
}

/// The soonest first, as far as it is known.
async fn fresh(db: &Db, mode: Mode, row: &Row, hide18: bool) -> Result<Vec<SeriesCard>, IpcError> {
    // Before the first look nothing says what is new.
    if row.last_checked_at.is_none() {
        return Ok(Vec::new());
    }
    let known = ids(&row.known);
    let mut works = kept(db, row.id).await?.unwrap_or_default().works;
    works.retain(|work| is_news(work, &known, row.followed_at) && !(hide18 && work.media.is_adult));
    works.sort_by_key(|work| {
        let date = work.media.start_date.unwrap_or_default();
        (
            date.year.unwrap_or(i32::MAX),
            date.month.unwrap_or(13),
            date.day.unwrap_or(32),
        )
    });
    let mut local = local_cards(db, mode, &works).await?;
    let mine: Vec<i64> = local.values().filter_map(|card| card.series_id).collect();
    let veiled: HashSet<i64> = sqlx::query_scalar(
        "SELECT series_id FROM veiled WHERE series_id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(&mine))
    .fetch_all(&db.reader)
    .await?
    .into_iter()
    .collect();
    let mut seen = HashSet::new();
    Ok(works
        .iter()
        .filter(|work| seen.insert(work.media.id))
        .filter_map(|work| {
            let card = local
                .remove(&work.media.id)
                .unwrap_or_else(|| SeriesCard::from_media(&work.media, None));
            (!card.series_id.is_some_and(|id| veiled.contains(&id))).then_some(card)
        })
        .collect())
}

/// `people_follow_set`.
pub async fn set(db: &Db, id: i64, change: Change) -> Result<(), IpcError> {
    if !change.on {
        let query = sqlx::query("DELETE FROM people_follows WHERE person_id = ?1").bind(id);
        db.execute(Priority::User, query).await?;
        return Ok(());
    }
    let kind: Option<String> = sqlx::query_scalar("SELECT kind FROM people WHERE id = ?1")
        .bind(id)
        .fetch_optional(&db.reader)
        .await?;
    // A character has no new works: their series have.
    if kind.is_none_or(|kind| PersonKind::from_label(&kind) == PersonKind::Character) {
        return Err(not_found());
    }
    let query = sqlx::query(
        "INSERT INTO people_follows (person_id, alerts, followed_at) VALUES (?1, COALESCE(?2, 1), ?3) \
         ON CONFLICT (person_id) DO UPDATE SET alerts = COALESCE(?2, alerts)",
    )
    .bind(id)
    .bind(change.alerts)
    .bind(now_ms());
    db.execute(Priority::User, query).await?;
    if change.seen {
        let works = kept(db, id).await?.unwrap_or_default().works;
        know(db, id, &works, None).await?;
    }
    Ok(())
}

/// These are no news any more. `at`: they were asked for then.
async fn know(db: &Db, id: i64, works: &[AniWork], at: Option<i64>) -> Result<(), IpcError> {
    let ids: Vec<i64> = works.iter().map(|work| work.media.id).collect();
    let query = sqlx::query(
        "UPDATE people_follows SET last_checked_at = COALESCE(?3, last_checked_at), \
           known = (SELECT json_group_array(value) FROM (SELECT value FROM json_each(known) UNION SELECT value FROM json_each(?2))) \
         WHERE person_id = ?1",
    )
    .bind(id)
    .bind(json_ids(&ids))
    .bind(at);
    db.execute(Priority::Background, query).await?;
    Ok(())
}

impl SeriesMatcher {
    /// Whether people can be followed now: only AniList knows them.
    pub fn knows_people(&self, db: &Db) -> bool {
        self.trackers.anilist(db.main()).is_some()
    }

    /// Asks about everyone who was not asked about for a day, and answers with what to tell the user about.
    pub async fn look_at_people(
        &self,
        db: &Db,
        client: &reqwest::Client,
        now: i64,
    ) -> Result<Vec<NewWork>, IpcError> {
        let Some(anilist) = self.trackers.anilist(db.main()) else {
            return Ok(Vec::new());
        };
        let rows: Vec<Row> = sqlx::query_as(
            "SELECT person_id AS id, alerts, known, followed_at, last_checked_at FROM people_follows \
             WHERE last_checked_at IS NULL OR last_checked_at <= ?1 ORDER BY last_checked_at, person_id",
        )
        .bind(now - DAY)
        .fetch_all(&db.reader)
        .await?;
        let mut out = Vec::new();
        for row in rows {
            let (mode, kind, name, there): (String, String, String, Option<i64>) =
                sqlx::query_as("SELECT mode, kind, name, anilist_id FROM people WHERE id = ?1")
                    .bind(row.id)
                    .fetch_one(&db.reader)
                    .await?;
            let Some(there) = there else {
                continue;
            };
            let of = PersonKind::from_label(&kind).profile();
            let _one = self.people.profile.lock().await;
            let found = anilist
                .profile(client, Mode::from_label(&mode), of, there)
                .await;
            let found = match found {
                Ok(found) => found.unwrap_or_default(),
                // Nor will it about the others. They are asked about with the next look.
                Err(e) => {
                    tracing::debug!(error = %e.message, "asking AniList about who is followed failed");
                    break;
                }
            };
            let works = found.works.clone();
            let mut known = ids(&row.known);
            let before = kept(db, row.id).await?.unwrap_or_default().works;
            known.extend(before.iter().map(|work| work.media.id));
            if found.name.is_some() {
                keep_profile(db, row.id, found).await?;
            }
            if row.last_checked_at.is_none() {
                know(db, row.id, &works, Some(now)).await?;
                continue;
            }
            know(db, row.id, &[], Some(now)).await?;
            let mut told = HashSet::new();
            let news = works
                .iter()
                .filter(|work| row.alerts && !work.media.is_adult)
                .filter(|work| is_news(work, &known, row.followed_at))
                .filter(|work| told.insert(work.media.id));
            out.extend(news.map(|work| NewWork {
                person: name.clone(),
                title: SeriesCard::from_media(&work.media, None).title,
            }));
        }
        Ok(out)
    }
}
