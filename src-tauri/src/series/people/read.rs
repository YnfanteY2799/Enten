//! People as the pages show them.

use std::collections::HashMap;

use sqlx::Row;
use sqlx::sqlite::SqliteRow;

use super::keep::bare_role;
use super::{Known, Person, PersonDetail, PersonKind, SeriesCredit, Work, not_found};
use crate::db::{Db, json_ids};
use crate::error::IpcError;
use crate::series::{SeriesCard, card_of, series_columns};
use crate::settings::Mode;
use crate::trackers::anilist::people::AniWork;
use crate::trackers::ids::series_of_anilist_sql;

const WORKED_WITH: i64 = 6;

/// The library as people are counted in it. `?1` leaves adult series out.
macro_rules! shelf {
    () => {
        "WITH shelf AS (SELECT s.id, s.mode, COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title \
         FROM library_items li JOIN series s ON s.id = li.series_id \
         WHERE li.deleted_at IS NULL AND NOT (?1 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled)) "
    };
}

/// What [`person`] reads, of `people p` with its credits in `shelf` joined. Needs `GROUP BY p.id`.
macro_rules! person_columns {
    () => {
        "p.id, p.mode, p.kind, p.name, p.name_native, p.role, COUNT(DISTINCT shelf.id) AS in_library, \
         MIN(CASE WHEN p.kind = 'character' THEN shelf.title END) AS series_title, \
         EXISTS (SELECT 1 FROM favorites f WHERE f.mode = p.mode AND f.ref = p.id \
           AND f.kind = CASE p.kind WHEN 'va' THEN 'staff' WHEN 'artist' THEN 'author' ELSE p.kind END) AS favorite"
    };
}

fn person(row: &SqliteRow) -> Result<Person, sqlx::Error> {
    Ok(Person {
        id: row.try_get("id")?,
        mode: Mode::from_label(&row.try_get::<String, _>("mode")?),
        kind: PersonKind::from_label(&row.try_get::<String, _>("kind")?),
        name: row.try_get("name")?,
        name_native: row.try_get("name_native")?,
        role: row.try_get("role")?,
        in_library: row.try_get("in_library")?,
        series_title: row.try_get("series_title")?,
        favorite: row.try_get("favorite")?,
    })
}

/// Everyone credited in the library of `mode`, the ones in most of its series first.
pub async fn list(
    db: &Db,
    mode: Mode,
    kind: Option<PersonKind>,
    q: Option<&str>,
    hide18: bool,
) -> Result<Vec<Person>, IpcError> {
    let rows = sqlx::query(concat!(
        shelf!(),
        "SELECT ",
        person_columns!(),
        " FROM shelf JOIN people_credits c ON c.series_id = shelf.id JOIN people p ON p.id = c.person_id \
         WHERE shelf.mode = ?2 AND p.mode = ?2 AND (?3 IS NULL OR p.kind = ?3) GROUP BY p.id \
         ORDER BY in_library DESC, MAX(c.role = 'MAIN') DESC, p.name COLLATE NOCASE, p.id",
    ))
    .bind(hide18)
    .bind(mode.as_str())
    .bind(kind.map(PersonKind::as_str))
    .fetch_all(&db.reader)
    .await?;
    let mut people = rows.iter().map(person).collect::<Result<Vec<_>, _>>()?;
    if let Some(q) = q.map(|q| q.trim().to_lowercase()).filter(|q| !q.is_empty()) {
        people.retain(|one| {
            let names = [Some(&one.name), one.name_native.as_ref()];
            names
                .into_iter()
                .chain([one.series_title.as_ref()])
                .flatten()
                .any(|text| text.to_lowercase().contains(&q))
        });
    }
    Ok(people)
}

pub(super) async fn by_ids(
    db: &Db,
    hide18: bool,
    ids: &[i64],
) -> Result<HashMap<i64, Person>, IpcError> {
    let rows = sqlx::query(concat!(
        shelf!(),
        "SELECT ",
        person_columns!(),
        " FROM people p LEFT JOIN people_credits c ON c.person_id = p.id LEFT JOIN shelf ON shelf.id = c.series_id \
         WHERE p.id IN (SELECT value FROM json_each(?2)) GROUP BY p.id",
    ))
    .bind(hide18)
    .bind(json_ids(ids))
    .fetch_all(&db.reader)
    .await?;
    let people = rows
        .iter()
        .map(|row| person(row).map(|one| (one.id, one)))
        .collect::<Result<_, _>>()?;
    Ok(people)
}

/// The same, in the order of `ids`.
pub(super) async fn persons(db: &Db, hide18: bool, ids: &[i64]) -> Result<Vec<Person>, IpcError> {
    let mut people = by_ids(db, hide18, ids).await?;
    Ok(ids.iter().filter_map(|id| people.remove(id)).collect())
}

pub(super) async fn credits_in(
    db: &Db,
    series_id: i64,
    hide18: bool,
) -> Result<Vec<SeriesCredit>, IpcError> {
    let rows: Vec<(i64, String, Option<i64>)> = sqlx::query_as(
        "SELECT person_id, role, character_id FROM people_credits WHERE series_id = ?1 ORDER BY position",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    let ids: Vec<i64> = rows
        .iter()
        .flat_map(|(person, _, character)| [Some(*person), *character])
        .flatten()
        .collect();
    let people = by_ids(db, hide18, &ids).await?;
    Ok(rows
        .into_iter()
        .filter_map(|(id, role, character)| {
            Some(SeriesCredit {
                person: people.get(&id)?.clone(),
                role,
                character: character.and_then(|id| people.get(&id).cloned()),
            })
        })
        .collect())
}

/// The words of `more` that `text` does not have yet, added to it.
fn join(text: &mut String, more: &str) {
    for one in more.split(", ").filter(|one| !one.is_empty()) {
        if !text.split(", ").any(|had| had == one) {
            if !text.is_empty() {
                text.push_str(", ");
            }
            text.push_str(one);
        }
    }
}

fn add(works: &mut Vec<Work>, role: &str, character: Option<&str>, series: SeriesCard) {
    let at = works
        .iter()
        .position(|work| work.series.is(&series))
        .unwrap_or_else(|| {
            works.push(Work {
                role: String::new(),
                character: None,
                series,
            });
            works.len() - 1
        });
    let work = &mut works[at];
    // A studio that animated it also paid for it.
    if role == "Animation" && work.role == "Production" {
        work.role.clear();
    }
    // A part in the series is one word, however many characters have it.
    if work.role.is_empty() || !matches!(role, "MAIN" | "SUPPORTING" | "BACKGROUND" | "Production")
    {
        join(&mut work.role, bare_role(role));
    }
    if let Some(name) = character {
        join(work.character.get_or_insert_default(), name);
    }
}

/// `kept` is what AniList said of their works.
pub(super) async fn profile(
    db: &Db,
    id: i64,
    mut kept: Vec<AniWork>,
    anilist: Known,
    hide18: bool,
) -> Result<PersonDetail, IpcError> {
    let person = by_ids(db, hide18, &[id])
        .await?
        .remove(&id)
        .ok_or_else(not_found)?;
    let bio = sqlx::query_scalar("SELECT bio FROM people WHERE id = ?1")
        .bind(id)
        .fetch_one(&db.reader)
        .await?;

    let mut works = Vec::new();
    // The credits kept here first: AniList only sends the newest and the best known works.
    let credited = sqlx::query(concat!(
        "SELECT ",
        series_columns!(),
        ", c.role AS part, voiced.name AS voiced \
         FROM people_credits c JOIN series s ON s.id = c.series_id LEFT JOIN people voiced ON voiced.id = c.character_id \
         WHERE c.person_id = ?1 AND s.mode = ?2 AND NOT (?3 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled) \
         ORDER BY c.position",
    ))
    .bind(id)
    .bind(person.mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    for row in &credited {
        let voiced: Option<String> = row.try_get("voiced")?;
        let part: String = row.try_get("part")?;
        add(
            &mut works,
            &part,
            voiced.as_deref(),
            card_of(row, db.main())?,
        );
    }

    kept.retain(|work| !(hide18 && work.media.is_adult));
    kept.sort_by_key(|work| {
        let date = work.media.start_date.unwrap_or_default();
        (
            date.year.unwrap_or(i32::MAX),
            date.month.unwrap_or(13),
            date.day.unwrap_or(32),
        )
    });
    let local = local_cards(db, person.mode, &kept).await?;
    let mut upcoming: Vec<SeriesCard> = Vec::new();
    for work in &kept {
        let mine = local.get(&work.media.id);
        let mut card = mine
            .cloned()
            .unwrap_or_else(|| SeriesCard::from_media(&work.media, None));
        // A manga in the database has no year of its own.
        card.year = card.year.or(work.media.season_year);
        match work.media.status.as_deref() {
            Some("NOT_YET_RELEASED") => {
                if !upcoming.iter().any(|one| one.is(&card)) {
                    upcoming.push(card);
                }
            }
            Some("CANCELLED") if mine.is_none() => {}
            _ => {
                if let Some(had) = works.iter_mut().find(|had| had.series.is(&card)) {
                    had.series.year = card.year;
                }
                add(&mut works, &work.role, work.character.as_deref(), card);
            }
        }
    }
    works.retain(|work| !upcoming.iter().any(|one| one.is(&work.series)));
    // Stable, so the works of one year stay as they were.
    works.sort_by_key(|work| std::cmp::Reverse(work.series.year.unwrap_or(0)));

    Ok(PersonDetail {
        worked_with: worked_with(db, &person, hide18).await?,
        person,
        bio,
        anilist,
        works,
        upcoming,
    })
}

pub(super) async fn local_cards(
    db: &Db,
    mode: Mode,
    works: &[AniWork],
) -> Result<HashMap<i64, SeriesCard>, IpcError> {
    let ids: Vec<i64> = works.iter().map(|work| work.media.id).collect();
    let rows = sqlx::query(concat!(
        "SELECT ",
        series_columns!(),
        " FROM series s WHERE s.mode = ?1 AND s.id IN ",
        series_of_anilist_sql!("?2"),
    ))
    .bind(mode.as_str())
    .bind(json_ids(&ids))
    .fetch_all(&db.reader)
    .await?;
    let cards = rows
        .iter()
        .filter_map(|row| {
            card_of(row, db.main())
                .map(|card| Some((card.anilist_id()?, card)))
                .transpose()
        })
        .collect::<Result<_, _>>()?;
    Ok(cards)
}

/// Who shares the most series of the library with them. A character has their voices instead, and a voice actor their
/// characters before the rest.
async fn worked_with(db: &Db, person: &Person, hide18: bool) -> Result<Vec<Person>, IpcError> {
    let mut ids: Vec<i64> = sqlx::query_scalar(concat!(
        shelf!(),
        "SELECT CASE WHEN ?3 = 'character' THEN c.person_id ELSE c.character_id END AS other \
         FROM people_credits c JOIN shelf ON shelf.id = c.series_id \
         WHERE c.character_id IS NOT NULL AND CASE WHEN ?3 = 'character' THEN c.character_id ELSE c.person_id END = ?2 \
         GROUP BY other ORDER BY MAX(c.role = 'MAIN') DESC, COUNT(*) DESC, MIN(c.position)",
    ))
    .bind(hide18)
    .bind(person.id)
    .bind(person.kind.as_str())
    .fetch_all(&db.reader)
    .await?;
    if person.kind != PersonKind::Character {
        // The same human can be a director and a voice, and does not work with themselves.
        let others: Vec<i64> = sqlx::query_scalar(concat!(
            shelf!(),
            "SELECT p.id FROM people me JOIN people_credits mine ON mine.person_id = me.id JOIN shelf ON shelf.id = mine.series_id \
             JOIN people_credits c ON c.series_id = shelf.id JOIN people p ON p.id = c.person_id \
             WHERE me.id = ?2 AND p.id <> me.id AND p.kind <> 'character' \
               AND NOT (p.kind <> 'studio' AND me.kind <> 'studio' AND p.anilist_id = me.anilist_id) \
             GROUP BY p.id ORDER BY COUNT(DISTINCT shelf.id) DESC, MIN(c.position), p.id LIMIT ?3",
        ))
        .bind(hide18)
        .bind(person.id)
        .bind(WORKED_WITH)
        .fetch_all(&db.reader)
        .await?;
        ids.extend(others);
    }
    let people = by_ids(db, hide18, &ids).await?;
    Ok(ids
        .iter()
        .filter_map(|id| people.get(id).cloned())
        .collect())
}
