//! Which of AniList's credits are kept, and where.

use std::collections::HashMap;
use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use sqlx::SqliteConnection;

use super::{FRESH_MS, PersonKind};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::series::detail::plain;
use crate::settings::Mode;
use crate::trackers::anilist::people::{AniCredits, AniProfile, AniWho, AniWork, CREDITS_AT_ONCE};
use crate::trackers::ids::anilist_id_sql;

/// A profile nobody opened for this long is dropped. Until then it is shown when AniList cannot be reached.
const KEEP_MS: i64 = 2 * FRESH_MS;

/// AniList credits everyone, down to who drew the title logo. These are the parts worth a page.
const ANIME_ROLES: [&str; 18] = [
    "original creator",
    "original story",
    "original character design",
    "chief director",
    "general director",
    "series director",
    "director",
    "assistant director",
    "series composition",
    "script",
    "screenplay",
    "character design",
    "chief animation director",
    "art director",
    "director of photography",
    "color design",
    "sound director",
    "music",
];

pub(super) struct Credit<'a> {
    pub kind: PersonKind,
    pub id: i64,
    pub name: &'a str,
    pub native: Option<&'a str>,
    pub role: String,
    /// The AniList id of the character a voice actor speaks for.
    pub character: Option<i64>,
}

/// "Story & Art (vols 1-41)" as "Story & Art".
pub(super) fn bare_role(role: &str) -> &str {
    role.split('(').next().unwrap_or(role).trim()
}

/// Which kind of person a staff role makes. `None` for the ones Enten leaves out: translators, letterers, assistants.
pub(super) fn staff_kind(mode: Mode, role: &str) -> Option<PersonKind> {
    let role = role.to_lowercase();
    match mode {
        Mode::Anime => ANIME_ROLES
            .contains(&role.as_str())
            .then_some(PersonKind::Staff),
        Mode::Manga => match role.as_str() {
            "story & art" | "story" | "original story" | "original creator" => {
                Some(PersonKind::Author)
            }
            "art" | "illustration" | "character design" | "original character design" => {
                Some(PersonKind::Artist)
            }
            _ => None,
        },
    }
}

fn credit<'a>(
    kind: PersonKind,
    who: &'a AniWho,
    role: &str,
    character: Option<i64>,
) -> Option<Credit<'a>> {
    let native = who.name.native.as_deref().map(str::trim);
    let native = native.filter(|name| !name.is_empty());
    let name = who.name.full.as_deref().map(str::trim);
    Some(Credit {
        kind,
        id: who.id,
        name: name.filter(|name| !name.is_empty()).or(native)?,
        native,
        role: role.to_string(),
        character,
    })
}

/// The credits worth keeping, in the order the page shows them: studios, staff, then the main characters and their
/// voices, then the others.
pub(super) fn chosen(mode: Mode, found: &AniCredits) -> Vec<Credit<'_>> {
    let mut all = Vec::new();
    if mode == Mode::Anime {
        let studios = found
            .studios
            .iter()
            .flat_map(|list| list.edges.iter().flatten().flatten());
        all.extend(studios.filter(|one| one.is_main).filter_map(|one| {
            let studio = one.node.as_ref()?;
            Some(Credit {
                kind: PersonKind::Studio,
                id: studio.id,
                name: &studio.name,
                native: None,
                role: "Animation".into(),
                character: None,
            })
        }));
    }
    let staff = found
        .staff
        .iter()
        .flat_map(|list| list.edges.iter().flatten().flatten());
    all.extend(staff.filter_map(|one| {
        let role = bare_role(one.role.as_deref()?);
        credit(staff_kind(mode, role)?, one.node.as_ref()?, role, None)
    }));
    for part in ["MAIN", "SUPPORTING"] {
        let cast = || {
            found
                .characters
                .iter()
                .flat_map(|list| list.edges.iter().flatten().flatten())
                .filter(|one| one.role.as_deref() == Some(part))
                .filter_map(|one| Some((one.node.as_ref()?, &one.voice_actors)))
        };
        all.extend(cast().filter_map(|(who, _)| credit(PersonKind::Character, who, part, None)));
        if mode == Mode::Anime {
            all.extend(cast().flat_map(|(who, voices)| {
                voices
                    .iter()
                    .flatten()
                    .flatten()
                    .filter_map(|voice| credit(PersonKind::Va, voice, part, Some(who.id)))
            }));
        }
    }
    all
}

/// Replaces the credits of a series. `None` is a series AniList does not have: what is there stays, and it is not asked
/// about again until later.
async fn write_credits(
    conn: &mut SqliteConnection,
    mode: Mode,
    series_id: i64,
    found: Option<&AniCredits>,
) -> Result<(), sqlx::Error> {
    if let Some(found) = found {
        sqlx::query("DELETE FROM people_credits WHERE series_id = ?1")
            .bind(series_id)
            .execute(&mut *conn)
            .await?;
        let mut characters: HashMap<i64, i64> = HashMap::new();
        for (position, credit) in chosen(mode, found).iter().enumerate() {
            let id: i64 = sqlx::query_scalar(
                "INSERT INTO people (mode, kind, anilist_id, name, name_native) VALUES (?1, ?2, ?3, ?4, ?5) \
                 ON CONFLICT (mode, kind, anilist_id) DO UPDATE SET name = excluded.name, name_native = excluded.name_native \
                 RETURNING id",
            )
            .bind(mode.as_str())
            .bind(credit.kind.as_str())
            .bind(credit.id)
            .bind(credit.name)
            .bind(credit.native)
            .fetch_one(&mut *conn)
            .await?;
            if credit.kind == PersonKind::Character {
                characters.insert(credit.id, id);
            }
            sqlx::query(
                "INSERT OR IGNORE INTO people_credits (person_id, series_id, role, character_id, position) VALUES (?1, ?2, ?3, ?4, ?5)",
            )
            .bind(id)
            .bind(series_id)
            .bind(&credit.role)
            .bind(credit.character.and_then(|id| characters.get(&id)))
            .bind(position as i64)
            .execute(&mut *conn)
            .await?;
        }
        sqlx::query(
            "UPDATE people SET role = (SELECT c.role FROM people_credits c WHERE c.person_id = people.id \
                                       GROUP BY c.role ORDER BY COUNT(*) DESC, MIN(c.position) LIMIT 1) \
             WHERE kind NOT IN ('character', 'va') AND id IN (SELECT person_id FROM people_credits WHERE series_id = ?1)",
        )
        .bind(series_id)
        .execute(&mut *conn)
        .await?;
    }
    sqlx::query(
        "UPDATE series SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.credits', json_object('at', ?2)) WHERE id = ?1",
    )
    .bind(series_id)
    .bind(now_ms())
    .execute(conn)
    .await?;
    Ok(())
}

/// Keeps what AniList answered about `asked`: (local id, AniList id).
pub(super) async fn keep_credits(
    db: &Db,
    priority: Priority,
    mode: Mode,
    asked: Vec<(i64, i64)>,
    found: Vec<AniCredits>,
) -> Result<(), IpcError> {
    db.write(priority, move |conn| {
        Box::pin(async move {
            for (series_id, anilist_id) in asked {
                let one = found.iter().find(|one| one.id == anilist_id);
                write_credits(conn, mode, series_id, one).await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// Series of the library whose credits were never asked for or are old: (local id, AniList id).
pub(super) async fn without_credits(db: &Db, mode: Mode) -> Result<Vec<(i64, i64)>, IpcError> {
    let rows = sqlx::query_as(concat!(
        "SELECT s.id, ",
        anilist_id_sql!("s"),
        " FROM library_items li JOIN series s ON s.id = li.series_id \
         WHERE li.deleted_at IS NULL AND s.mode = ?1 AND ",
        anilist_id_sql!("s"),
        " IS NOT NULL \
           AND COALESCE(json_extract(s.metadata_json, '$.credits.at'), 0) < ?2 \
         ORDER BY li.added_at DESC, s.id LIMIT ?3",
    ))
    .bind(mode.as_str())
    .bind(now_ms() - FRESH_MS)
    .bind(CREDITS_AT_ONCE as i64)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows)
}

/// The works of a profile, as they are kept.
#[derive(Default, Serialize, Deserialize)]
pub(super) struct Kept {
    pub at: i64,
    pub works: Vec<AniWork>,
}

pub(super) async fn kept(db: &Db, id: i64) -> Result<Option<Kept>, IpcError> {
    let raw: Option<String> = sqlx::query_scalar("SELECT value FROM app_state WHERE key = ?1")
        .bind(format!("people:{id}"))
        .fetch_optional(&db.reader)
        .await?;
    Ok(raw.and_then(|raw| serde_json::from_str(&raw).ok()))
}

/// What AniList said of the works of these people, those whose profile was asked for.
pub(crate) async fn works_of(
    db: &Db,
    people: &[i64],
) -> Result<HashMap<i64, Vec<AniWork>>, IpcError> {
    let rows: Vec<(i64, String)> = sqlx::query_as(
        "SELECT one.value, a.value FROM json_each(?1) one JOIN app_state a ON a.key = 'people:' || one.value",
    )
    .bind(json_ids(people))
    .fetch_all(&db.reader)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|(id, raw)| Some((id, serde_json::from_str::<Kept>(&raw).ok()?.works)))
        .collect())
}

pub(super) async fn keep_profile(db: &Db, id: i64, found: AniProfile) -> Result<(), IpcError> {
    let now = now_ms();
    let works = serde_json::to_string(&Kept {
        at: now,
        works: found.works,
    })
    .map_err(|e| IpcError::new("internal", e.to_string()))?;
    let bio = found
        .description
        .as_deref()
        .map(readable)
        .filter(|bio| !bio.is_empty());
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "UPDATE people SET name = COALESCE(?2, name), name_native = COALESCE(?3, name_native), bio = ?4, fetched_at = ?5 WHERE id = ?1",
            )
            .bind(id)
            .bind(found.name)
            .bind(found.native)
            .bind(bio)
            .bind(now)
            .execute(&mut *conn)
            .await?;
            sqlx::query("DELETE FROM app_state WHERE key LIKE 'people:%' AND updated_at < ?1")
                .bind(now - KEEP_MS)
                .execute(&mut *conn)
                .await?;
            sqlx::query("INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES (?1, ?2, ?3)")
                .bind(format!("people:{id}"))
                .bind(works)
                .bind(now)
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// AniList's text without its markdown, and without what it hides as a spoiler.
pub(super) fn readable(text: &str) -> String {
    static RULES: LazyLock<Vec<(Regex, &str)>> = LazyLock::new(|| {
        [
            (r"(?s)~!.*?!~", ""),
            // A spoiler that is never closed hides the rest.
            (r"(?s)~!.*", ""),
            (r"(?i)\b(?:img|youtube|webm)\d*%?\([^)]*\)", ""),
            // A line of nothing but links ("Twitter | Youtube") says nothing without them.
            (r"(?m)^[ \t]*(?:\[[^\]]*\]\([^)\s]*\)[ \t|,/·•-]*)+\r?$", ""),
            (r"!?\[([^\]]*)\]\([^)\s]*\)", "$1"),
            (r"(?m)^[ \t]{0,3}#{1,6}[ \t]*", ""),
            (r"~~~|~~|\*\*|__", ""),
            (r"(?m)(^|[\s(])[_*]([^_*\n]+)[_*]", "$1$2"),
        ]
        .into_iter()
        .filter_map(|(rule, with)| Some((Regex::new(rule).ok()?, with)))
        .collect()
    });
    let text = RULES.iter().fold(text.to_string(), |text, (rule, with)| {
        rule.replace_all(&text, *with).into_owned()
    });
    plain(&text)
}
