//! Saved searches (F70): a query with its filters, kept per mode, with a bell for new matches.
//!
//! The filters are stored as the Search page sent them, so a saved search restores exactly what was on screen.

use serde::Serialize;
use serde_json::Value;
use sqlx::Row;

use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

/// Longest query kept. Longer text is not a search anyone types.
const MAX_QUERY: usize = 200;
/// Largest filter object kept, in bytes of JSON.
const MAX_FILTERS: usize = 4096;
/// Saved searches per mode.
const MAX_PER_MODE: i64 = 50;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SavedSearch {
    pub id: i64,
    pub mode: Mode,
    pub query: String,
    pub filters: Value,
    pub notify: bool,
    pub created_at: i64,
}

fn db_err(e: sqlx::Error) -> IpcError {
    IpcError::new("db", e.to_string())
}

fn mode_str(mode: Mode) -> &'static str {
    match mode {
        Mode::Anime => "anime",
        Mode::Manga => "manga",
    }
}

fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// The mode's saved searches, newest first.
pub async fn list(db: &Db, mode: Mode) -> Result<Vec<SavedSearch>, IpcError> {
    let mut conn = db.reader.acquire().await.map_err(db_err)?;
    let rows = sqlx::query(
        "SELECT id, query, filters_json, notify, created_at FROM saved_searches WHERE mode = ? ORDER BY created_at DESC, id DESC",
    )
    .bind(mode_str(mode))
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;
    rows.iter()
        .map(|row| {
            let filters: String = row.try_get("filters_json").map_err(db_err)?;
            Ok(SavedSearch {
                id: row.try_get("id").map_err(db_err)?,
                mode,
                query: row.try_get("query").map_err(db_err)?,
                filters: serde_json::from_str(&filters)
                    .unwrap_or_else(|_| Value::Object(Default::default())),
                notify: row.try_get::<i64, _>("notify").map_err(db_err)? == 1,
                created_at: row.try_get("created_at").map_err(db_err)?,
            })
        })
        .collect()
}

/// Saves `query` with `filters`. Saving a query that is already saved replaces its filters and keeps its bell.
pub async fn add(
    db: &Db,
    mode: Mode,
    query: &str,
    filters: Value,
) -> Result<Vec<SavedSearch>, IpcError> {
    let query = query.trim().to_string();
    if query.is_empty() {
        return Err(IpcError::new("invalid", "a saved search needs a query"));
    }
    if query.chars().count() > MAX_QUERY {
        return Err(IpcError::new("invalid", "that query is too long to save"));
    }
    if !filters.is_object() {
        return Err(IpcError::new("invalid", "filters must be an object"));
    }
    let json = filters.to_string();
    if json.len() > MAX_FILTERS {
        return Err(IpcError::new(
            "invalid",
            "those filters are too large to save",
        ));
    }
    let mode_s = mode_str(mode);
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM saved_searches WHERE mode = ? AND query <> ?")
                .bind(mode_s)
                .bind(&query)
                .fetch_one(&mut *conn)
                .await?;
            if count >= MAX_PER_MODE {
                return Ok(false);
            }
            sqlx::query(
                "INSERT INTO saved_searches (mode, query, filters_json, created_at) VALUES (?, ?, ?, ?) \
                 ON CONFLICT (mode, query) DO UPDATE SET filters_json = excluded.filters_json",
            )
            .bind(mode_s)
            .bind(&query)
            .bind(&json)
            .bind(now())
            .execute(&mut *conn)
            .await?;
            Ok(true)
        })
    })
    .await
    .map_err(db_err)?
    .then_some(())
    .ok_or_else(|| IpcError::new("limit", format!("{MAX_PER_MODE} saved searches is the most a mode keeps")))?;
    list(db, mode).await
}

/// Forgets a saved search. An id that is already gone is not an error.
pub async fn remove(db: &Db, mode: Mode, id: i64) -> Result<Vec<SavedSearch>, IpcError> {
    let mode_s = mode_str(mode);
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM saved_searches WHERE id = ? AND mode = ?")
                .bind(id)
                .bind(mode_s)
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)?;
    list(db, mode).await
}

/// Turns the bell on or off.
pub async fn set_notify(
    db: &Db,
    mode: Mode,
    id: i64,
    notify: bool,
) -> Result<Vec<SavedSearch>, IpcError> {
    let mode_s = mode_str(mode);
    let changed = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let done =
                    sqlx::query("UPDATE saved_searches SET notify = ? WHERE id = ? AND mode = ?")
                        .bind(i64::from(notify))
                        .bind(id)
                        .bind(mode_s)
                        .execute(&mut *conn)
                        .await?;
                Ok(done.rows_affected())
            })
        })
        .await
        .map_err(db_err)?;
    if changed == 0 {
        return Err(IpcError::new("not_found", "that saved search is gone"));
    }
    list(db, mode).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use serde_json::json;

    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        (dir, db)
    }

    #[tokio::test]
    async fn save_replaces_filters_and_keeps_the_bell() {
        let (_dir, db) = open().await;
        let saved = add(
            &db,
            Mode::Anime,
            " frieren 1080p ",
            json!({ "resolution": "1080" }),
        )
        .await
        .unwrap();
        assert_eq!(saved.len(), 1);
        assert_eq!(saved[0].query, "frieren 1080p");
        let id = saved[0].id;
        set_notify(&db, Mode::Anime, id, true).await.unwrap();
        let again = add(
            &db,
            Mode::Anime,
            "frieren 1080p",
            json!({ "trustedOnly": true }),
        )
        .await
        .unwrap();
        assert_eq!(again.len(), 1);
        assert_eq!(again[0].filters, json!({ "trustedOnly": true }));
        assert!(again[0].notify);
    }

    #[tokio::test]
    async fn modes_stay_apart() {
        let (_dir, db) = open().await;
        add(&db, Mode::Anime, "dandadan", json!({})).await.unwrap();
        add(&db, Mode::Manga, "dandadan", json!({})).await.unwrap();
        let anime = list(&db, Mode::Anime).await.unwrap();
        assert_eq!(anime.len(), 1);
        // Removing with the wrong mode leaves it alone.
        remove(&db, Mode::Manga, anime[0].id).await.unwrap();
        assert_eq!(list(&db, Mode::Anime).await.unwrap().len(), 1);
        assert_eq!(
            remove(&db, Mode::Anime, anime[0].id).await.unwrap().len(),
            0
        );
    }

    #[tokio::test]
    async fn refuses_empty_queries_and_non_objects() {
        let (_dir, db) = open().await;
        assert_eq!(
            add(&db, Mode::Anime, "   ", json!({}))
                .await
                .unwrap_err()
                .code,
            "invalid"
        );
        assert_eq!(
            add(&db, Mode::Anime, "x", json!([1]))
                .await
                .unwrap_err()
                .code,
            "invalid"
        );
        assert_eq!(
            set_notify(&db, Mode::Anime, 99, true)
                .await
                .unwrap_err()
                .code,
            "not_found"
        );
    }
}
