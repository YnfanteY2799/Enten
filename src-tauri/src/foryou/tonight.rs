//! Tonight's pick stays the same one until the day is over, whatever else changes: planning it, or something another page did, would
//! otherwise put another one in its place.

use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

fn key(mode: Mode) -> String {
    format!("foryou.tonight.{}", mode.as_str())
}

/// What was picked on `day`, by [`super::name_of`].
pub async fn read(db: &Db, mode: Mode, day: i32) -> Result<Option<String>, IpcError> {
    let name: Option<String> = sqlx::query_scalar(
        "SELECT json_extract(value, '$.name') FROM app_state WHERE key = ?1 AND json_extract(value, '$.day') = ?2",
    )
    .bind(key(mode))
    .bind(day)
    .fetch_optional(&db.reader)
    .await?;
    Ok(name)
}

pub async fn keep(db: &Db, mode: Mode, day: i32, name: String) -> Result<(), IpcError> {
    let query = sqlx::query(
        "INSERT INTO app_state (key, value, updated_at) VALUES (?1, json_object('day', ?2, 'name', ?3), ?4) \
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .bind(key(mode))
    .bind(day)
    .bind(name)
    .bind(now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}
