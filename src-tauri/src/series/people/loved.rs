//! The people the user has a heart for (the rest of F157; `docs/reference/favorites.md`).

use serde::Deserialize;

use super::read::persons;
use super::{Person, PersonKind, not_found};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::settings::Mode;

/// What can be a favorite. A voice actor is staff, and an artist is an author, as on AniList.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FavoriteKind {
    Series,
    Character,
    Studio,
    Staff,
    Author,
}

impl FavoriteKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Series => "series",
            Self::Character => "character",
            Self::Studio => "studio",
            Self::Staff => "staff",
            Self::Author => "author",
        }
    }
}

impl PersonKind {
    /// The list of favorites they are in.
    pub fn favorite(self) -> FavoriteKind {
        match self {
            Self::Studio => FavoriteKind::Studio,
            Self::Staff | Self::Va => FavoriteKind::Staff,
            Self::Author | Self::Artist => FavoriteKind::Author,
            Self::Character => FavoriteKind::Character,
        }
    }
}

/// `people_favorites`: each list in the user's order, also who is in none of the library's series any more.
pub async fn favorites(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<Person>, IpcError> {
    let ids: Vec<i64> = sqlx::query_scalar(
        "SELECT f.ref FROM favorites f JOIN people p ON p.id = f.ref \
         WHERE f.mode = ?1 AND f.kind <> 'series' \
           AND (NOT EXISTS (SELECT 1 FROM people_credits c WHERE c.person_id = p.id OR c.character_id = p.id) \
             OR EXISTS (SELECT 1 FROM people_credits c JOIN series s ON s.id = c.series_id \
                WHERE (c.person_id = p.id OR c.character_id = p.id) \
                  AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) \
                  AND s.id NOT IN (SELECT series_id FROM veiled))) \
         ORDER BY f.kind, f.position, f.created_at, f.ref",
    )
    .bind(mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    persons(db, hide18, &ids).await
}

/// The heart. A new one goes last.
pub async fn set_favorite(
    db: &Db,
    mode: Mode,
    kind: FavoriteKind,
    id: i64,
    on: bool,
) -> Result<(), IpcError> {
    let known: Option<(String, String)> =
        sqlx::query_as("SELECT mode, kind FROM people WHERE id = ?1")
            .bind(id)
            .fetch_optional(&db.reader)
            .await?;
    let (own, label) = known.ok_or_else(not_found)?;
    if Mode::from_label(&own) != mode || PersonKind::from_label(&label).favorite() != kind {
        return Err(not_found());
    }
    let query = if on {
        sqlx::query(
            "INSERT INTO favorites (mode, kind, ref, position, created_at) \
             SELECT ?1, ?2, ?3, COALESCE((SELECT MAX(position) + 1 FROM favorites WHERE mode = ?1 AND kind = ?2), 0), ?4 \
             WHERE true ON CONFLICT (mode, kind, ref) DO NOTHING",
        )
        .bind(mode.as_str())
        .bind(kind.as_str())
        .bind(id)
        .bind(now_ms())
    } else {
        sqlx::query("DELETE FROM favorites WHERE mode = ?1 AND kind = ?2 AND ref = ?3")
            .bind(mode.as_str())
            .bind(kind.as_str())
            .bind(id)
    };
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// One list in its new order. What `wanted` leaves out keeps its order and goes last.
pub async fn reorder(
    db: &Db,
    mode: Mode,
    kind: FavoriteKind,
    wanted: &[i64],
) -> Result<(), IpcError> {
    db.execute(
        Priority::User,
        sqlx::query(
            "UPDATE favorites SET position = n.place FROM ( \
               SELECT f.ref, ROW_NUMBER() OVER (ORDER BY j.key IS NULL, j.key, f.position, f.created_at, f.ref) - 1 AS place \
               FROM favorites f LEFT JOIN (SELECT value, MIN(key) AS key FROM json_each(?1) GROUP BY value) j ON j.value = f.ref \
               WHERE f.mode = ?2 AND f.kind = ?3) n \
             WHERE favorites.mode = ?2 AND favorites.kind = ?3 AND favorites.ref = n.ref",
        )
        .bind(json_ids(wanted))
        .bind(mode.as_str())
        .bind(kind.as_str()),
    )
    .await?;
    Ok(())
}
