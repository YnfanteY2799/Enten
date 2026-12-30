//! What the user set for one series only (`series_prefs`), apart from its player: the spoiler shield (F46).

use serde::Serialize;
use sqlx::FromRow;

use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

/// `SeriesShield` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SeriesShield {
    pub series_id: i64,
    /// `None`: it follows `spoilers.enabled`.
    pub shield: Option<bool>,
    /// The user finished it before, so without a word of theirs there is nothing to spoil.
    pub known: bool,
}

/// `spoilers_list`: only the series that differ from the rest.
pub async fn shields(db: &Db, mode: Mode) -> Result<Vec<SeriesShield>, IpcError> {
    let rows = sqlx::query_as(
        "SELECT * FROM (SELECT s.id AS series_id, p.spoiler_shield AS shield, \
                (COALESCE(li.list_status, '') IN ('completed', 'repeating') \
                 OR EXISTS (SELECT 1 FROM rewatches r WHERE r.series_id = s.id)) AS known \
              FROM series s LEFT JOIN series_prefs p ON p.series_id = s.id \
                LEFT JOIN library_items li ON li.series_id = s.id \
              WHERE s.mode = ?1 AND s.id NOT IN (SELECT series_id FROM veiled)) \
         WHERE shield IS NOT NULL OR known ORDER BY series_id",
    )
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;
    Ok(rows)
}

/// `series_set_spoilers`. Answers with the mode of the series.
pub(super) async fn set_shield(
    db: &Db,
    series_id: i64,
    shield: Option<bool>,
) -> Result<Mode, IpcError> {
    let mode = mode_of(db, series_id).await?;
    db.execute(
        Priority::User,
        sqlx::query(
            "INSERT INTO series_prefs (series_id, spoiler_shield, updated_at) VALUES (?1, ?2, ?3) \
             ON CONFLICT (series_id) DO UPDATE SET spoiler_shield = excluded.spoiler_shield, updated_at = excluded.updated_at",
        )
        .bind(series_id)
        .bind(shield)
        .bind(now_ms()),
    )
    .await?;
    Ok(mode)
}

async fn mode_of(db: &Db, series_id: i64) -> Result<Mode, IpcError> {
    let mode: Option<String> = sqlx::query_scalar(
        "SELECT mode FROM series WHERE id = ?1 AND id NOT IN (SELECT series_id FROM veiled)",
    )
    .bind(series_id)
    .fetch_optional(&db.reader)
    .await?;
    mode.map(|mode| Mode::from_label(&mode))
        .ok_or_else(|| IpcError::new("not_found", "that series is not known"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    async fn run(db: &Db, sql: &'static str) {
        db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
    }

    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        run(
            &db,
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES \
             (1, 'anime', 'One', 0, 0), (2, 'anime', 'Two', 0, 0), (3, 'manga', 'Three', 0, 0), (4, 'anime', 'Four', 0, 0)",
        )
        .await;
        (dir, db)
    }

    #[tokio::test]
    async fn a_series_has_its_own_word_on_spoilers() {
        let (_dir, db) = open().await;
        let of = |series_id, shield, known| SeriesShield {
            series_id,
            shield,
            known,
        };
        assert_eq!(shields(&db, Mode::Anime).await.unwrap(), []);

        assert_eq!(set_shield(&db, 1, Some(true)).await.unwrap(), Mode::Anime);
        assert_eq!(set_shield(&db, 3, Some(false)).await.unwrap(), Mode::Manga);
        // Finished once: there is nothing left to spoil, unless the user says so.
        run(
            &db,
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (1, 'completed', 0, 0), (2, 'completed', 0, 0), (4, 'current', 0, 0)",
        )
        .await;
        assert_eq!(
            shields(&db, Mode::Anime).await.unwrap(),
            [of(1, Some(true), true), of(2, None, true)]
        );
        assert_eq!(
            shields(&db, Mode::Manga).await.unwrap(),
            [of(3, Some(false), false)]
        );

        // Back to what counts for all of them, without a trace in the player it opens in.
        run(
            &db,
            "UPDATE series_prefs SET player_kind = 'vlc' WHERE series_id = 3",
        )
        .await;
        set_shield(&db, 3, None).await.unwrap();
        assert_eq!(shields(&db, Mode::Manga).await.unwrap(), []);
        let player: Option<String> =
            sqlx::query_scalar("SELECT player_kind FROM series_prefs WHERE series_id = 3")
                .fetch_one(&db.reader)
                .await
                .unwrap();
        assert_eq!(player.as_deref(), Some("vlc"));
        assert_eq!(
            set_shield(&db, 9, None).await.unwrap_err().code,
            "not_found"
        );
    }
}
