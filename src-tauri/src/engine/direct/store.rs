use std::time::{SystemTime, UNIX_EPOCH};

use sqlx::{Row, sqlite::SqliteRow};

use super::types::DirectTransfer;
use crate::db::{Db, Priority};
use crate::engine::boost::LineRow;
use crate::engine::types::{TorrentState, TransferPriority};
use crate::error::IpcError;
use crate::settings::Mode;

/// Every column `row_to_transfer` reads, and the end of the statement.
macro_rules! select_transfers {
    ($rest:literal) => {
        concat!(
            "SELECT id, key, url, host, filename, size_bytes, done_bytes, validator, resumable, state, error, \
             queue_pos, boosted, added_at, completed_at FROM http_transfers ",
            $rest
        )
    };
}

/// Runs one statement on the writer and returns the id of the row it inserted, if it did.
macro_rules! run {
    ($db:expr, $sql:expr $(, $value:expr)* $(,)?) => {{
        // Moved into the writer's job below.
        let query = sqlx::query($sql)$(.bind($value))*;
        $db.write(Priority::User, move |conn| {
            Box::pin(async move { Ok(query.execute(&mut *conn).await?.last_insert_rowid()) })
        })
        .await
        .map_err(db_err)
    }};
}

pub struct NewTransfer {
    pub mode: &'static str,
    pub key: String,
    pub url: String,
    pub host: String,
    pub name: String,
    pub size_bytes: Option<i64>,
    pub validator: Option<String>,
    pub resumable: bool,
}

/// Inserts it at the end of the line.
pub async fn insert(db: &Db, new: NewTransfer) -> Result<i64, IpcError> {
    run!(
        db,
        "INSERT INTO http_transfers (mode, key, url, host, filename, size_bytes, validator, resumable, state, queue_pos, added_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'queued', (SELECT COALESCE(MAX(queue_pos), -1) + 1 FROM http_transfers), ?9)",
        new.mode,
        new.key,
        new.url,
        new.host,
        new.name,
        new.size_bytes,
        new.validator,
        i64::from(new.resumable),
        now_ms(),
    )
}

pub async fn get(db: &Db, id: i64) -> Result<DirectTransfer, IpcError> {
    sqlx::query(select_transfers!("WHERE id = ?1"))
        .bind(id)
        .fetch_optional(&db.reader)
        .await
        .map_err(db_err)?
        .ok_or_else(|| IpcError::new("not_found", format!("download {id} not found")))
        .and_then(|row| row_to_transfer(&row))
}

pub async fn by_key(db: &Db, key: &str) -> Result<Option<DirectTransfer>, IpcError> {
    sqlx::query(select_transfers!("WHERE key = ?1"))
        .bind(key)
        .fetch_optional(&db.reader)
        .await
        .map_err(db_err)?
        .map(|row| row_to_transfer(&row))
        .transpose()
}

pub async fn list(db: &Db, mode: Option<&str>) -> Result<Vec<DirectTransfer>, IpcError> {
    let rows = sqlx::query(select_transfers!(
        "WHERE (?1 IS NULL OR mode = ?1) ORDER BY added_at ASC, id ASC"
    ))
    .bind(mode)
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    rows.iter().map(row_to_transfer).collect()
}

pub async fn mode(db: &Db, id: i64) -> Result<Mode, IpcError> {
    let mode: String = sqlx::query_scalar("SELECT mode FROM http_transfers WHERE id = ?1")
        .bind(id)
        .fetch_one(&db.reader)
        .await
        .map_err(db_err)?;
    Ok(mode_of(&mode))
}

/// What waits or runs, as the rows `boost::Plan` sorts.
pub async fn line_rows(db: &Db) -> Result<Vec<LineRow>, IpcError> {
    let rows = sqlx::query(
        "SELECT id, key, filename, mode, state, queue_pos, hand_placed, boosted, added_at, size_bytes FROM http_transfers \
         WHERE state IN ('downloading','queued') ORDER BY id ASC",
    )
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    let mut out = Vec::with_capacity(rows.len());
    for row in &rows {
        out.push(LineRow {
            id: get_as(row, "id")?,
            infohash: get_as(row, "key")?,
            name: get_as(row, "filename")?,
            mode: mode_of(&get_as::<String>(row, "mode")?),
            state: TorrentState::parse(&get_as::<String>(row, "state")?)?,
            queue_pos: get_as(row, "queue_pos")?,
            priority: TransferPriority::Normal,
            hand_placed: flag(row, "hand_placed")?,
            boosted: flag(row, "boosted")?,
            can_start: true,
            fraction: 0.0,
            added_at: get_as(row, "added_at")?,
            size_bytes: get_as(row, "size_bytes")?,
        });
    }
    Ok(out)
}

/// True while something is on its way or being checked. "When downloads finish" waits for it.
pub async fn has_busy(db: &Db) -> Result<bool, IpcError> {
    sqlx::query_scalar::<_, i64>(
        "SELECT EXISTS (SELECT 1 FROM http_transfers WHERE state IN ('queued','downloading','scanning'))",
    )
    .fetch_one(&db.reader)
    .await
    .map(|found| found != 0)
    .map_err(db_err)
}

pub async fn set_state(
    db: &Db,
    id: i64,
    state: TorrentState,
    error: Option<String>,
) -> Result<(), IpcError> {
    run!(
        db,
        "UPDATE http_transfers SET state = ?2, error = ?3 WHERE id = ?1",
        id,
        state.as_str(),
        error,
    )?;
    Ok(())
}

/// Back in the line: at its end, or first when it already had its turn.
pub async fn enqueue(db: &Db, id: i64, first: bool) -> Result<(), IpcError> {
    run!(
        db,
        "UPDATE http_transfers SET state = 'queued', error = NULL, queue_pos = \
           CASE WHEN ?2 THEN (SELECT COALESCE(MIN(queue_pos), 0) - 1 FROM http_transfers) \
                ELSE (SELECT COALESCE(MAX(queue_pos), -1) + 1 FROM http_transfers) END \
         WHERE id = ?1",
        id,
        first,
    )?;
    Ok(())
}

/// First in line because the user said so. Boost leaves it there.
pub async fn place_first(db: &Db, id: i64) -> Result<(), IpcError> {
    run!(
        db,
        "UPDATE http_transfers SET hand_placed = 1, queue_pos = (SELECT COALESCE(MIN(queue_pos), 0) - 1 FROM http_transfers) \
         WHERE id = ?1 AND state = 'queued'",
        id,
    )?;
    Ok(())
}

/// Writes the order and the marks of a plan. `ids` is the waiting line, front first.
pub async fn save_line(db: &Db, ids: &[i64], boosted: &[i64]) -> Result<(), IpcError> {
    let json =
        |ids: &[i64]| serde_json::to_string(ids).map_err(|e| IpcError::new("db", e.to_string()));
    run!(
        db,
        "UPDATE http_transfers SET \
           queue_pos = COALESCE((SELECT key FROM json_each(?1) WHERE value = http_transfers.id), queue_pos), \
           boosted = id IN (SELECT value FROM json_each(?2)) \
         WHERE state IN ('queued','downloading')",
        json(ids)?,
        json(boosted)?,
    )?;
    Ok(())
}

pub async fn set_progress(
    db: &Db,
    id: i64,
    done_bytes: i64,
    size_bytes: Option<i64>,
) -> Result<(), IpcError> {
    run!(
        db,
        "UPDATE http_transfers SET done_bytes = ?2, size_bytes = COALESCE(?3, size_bytes) WHERE id = ?1",
        id,
        done_bytes,
        size_bytes,
    )?;
    Ok(())
}

pub async fn set_completed(db: &Db, id: i64) -> Result<(), IpcError> {
    run!(
        db,
        "UPDATE http_transfers SET state = 'completed', error = NULL, completed_at = ?2 WHERE id = ?1",
        id,
        now_ms(),
    )?;
    Ok(())
}

pub async fn remove(db: &Db, id: i64) -> Result<(), IpcError> {
    run!(db, "DELETE FROM http_transfers WHERE id = ?1", id)?;
    Ok(())
}

fn row_to_transfer(row: &SqliteRow) -> Result<DirectTransfer, IpcError> {
    let state = TorrentState::parse(&get_as::<String>(row, "state")?)?;
    Ok(DirectTransfer {
        id: get_as(row, "id")?,
        key: get_as(row, "key")?,
        url: get_as(row, "url")?,
        host: get_as(row, "host")?,
        name: get_as(row, "filename")?,
        state,
        queue_pos: get_as(row, "queue_pos")?,
        size_bytes: get_as(row, "size_bytes")?,
        done_bytes: get_as(row, "done_bytes")?,
        validator: get_as(row, "validator")?,
        resumable: flag(row, "resumable")?,
        error: get_as(row, "error")?,
        added_at: get_as(row, "added_at")?,
        completed_at: get_as(row, "completed_at")?,
        boosted: flag(row, "boosted")?
            && matches!(state, TorrentState::Queued | TorrentState::Downloading),
        folder: None,
    })
}

fn get_as<'r, T>(row: &'r SqliteRow, column: &str) -> Result<T, IpcError>
where
    T: sqlx::Decode<'r, sqlx::Sqlite> + sqlx::Type<sqlx::Sqlite>,
{
    row.try_get(column).map_err(db_err)
}

fn flag(row: &SqliteRow, column: &str) -> Result<bool, IpcError> {
    Ok(get_as::<i64>(row, column)? != 0)
}

fn mode_of(label: &str) -> Mode {
    if label == "manga" {
        Mode::Manga
    } else {
        Mode::Anime
    }
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64)
}

fn db_err(e: sqlx::Error) -> IpcError {
    IpcError::new("db", e.to_string())
}
