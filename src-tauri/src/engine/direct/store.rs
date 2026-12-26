use sqlx::{Row, sqlite::SqliteRow};

use super::types::DirectTransfer;
use crate::clock::now_ms;
use crate::db::{Db, Priority, flag, json_ids};
use crate::engine::boost::LineRow;
use crate::engine::types::{TorrentState, TransferPriority};
use crate::error::IpcError;
use crate::settings::Mode;

/// Every column `row_to_transfer` reads, and the end of the statement.
macro_rules! select_transfers {
    ($rest:literal) => {
        concat!(
            "SELECT id, key, url, host, filename, size_bytes, done_bytes, validator, resumable, state, error, \
             queue_pos, boosted, added_at, completed_at, \
             (SELECT path FROM files WHERE files.id = http_transfers.file_id AND missing_at IS NULL) AS folder \
             FROM http_transfers ",
            $rest
        )
    };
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
    /// The series it is filed under. Without one, its name decides.
    pub series_id: Option<i64>,
}

/// Inserts it at the end of the line.
pub async fn insert(db: &Db, new: NewTransfer) -> Result<i64, IpcError> {
    let query = sqlx::query(
        "INSERT INTO http_transfers (mode, key, url, host, filename, size_bytes, validator, resumable, state, queue_pos, added_at, series_id) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'queued', (SELECT COALESCE(MAX(queue_pos), -1) + 1 FROM http_transfers), ?9, \
                 (SELECT id FROM series WHERE id = ?10 AND mode = ?1))",
    )
    .bind(new.mode)
    .bind(new.key)
    .bind(new.url)
    .bind(new.host)
    .bind(new.name)
    .bind(new.size_bytes)
    .bind(new.validator)
    .bind(i64::from(new.resumable))
    .bind(now_ms())
    .bind(new.series_id);
    Ok(db.execute(Priority::User, query).await?.last_insert_rowid())
}

pub async fn get(db: &Db, id: i64) -> Result<DirectTransfer, IpcError> {
    sqlx::query(select_transfers!("WHERE id = ?1"))
        .bind(id)
        .fetch_optional(&db.reader)
        .await?
        .ok_or_else(|| IpcError::new("not_found", format!("download {id} not found")))
        .and_then(|row| row_to_transfer(&row))
}

pub async fn by_key(db: &Db, key: &str) -> Result<Option<DirectTransfer>, IpcError> {
    sqlx::query(select_transfers!("WHERE key = ?1"))
        .bind(key)
        .fetch_optional(&db.reader)
        .await?
        .map(|row| row_to_transfer(&row))
        .transpose()
}

pub async fn list(db: &Db, mode: Option<&str>) -> Result<Vec<DirectTransfer>, IpcError> {
    let rows = sqlx::query(select_transfers!(
        "WHERE (?1 IS NULL OR mode = ?1) ORDER BY added_at ASC, id ASC"
    ))
    .bind(mode)
    .fetch_all(&db.reader)
    .await?;
    rows.iter().map(row_to_transfer).collect()
}

/// True once filing has picked a place for its file.
pub async fn has_place(db: &Db, id: i64) -> Result<bool, IpcError> {
    let placed: i64 = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM http_transfers WHERE id = ?1 AND file_id IS NOT NULL)",
    )
    .bind(id)
    .fetch_one(&db.reader)
    .await?;
    Ok(placed != 0)
}

pub async fn series_id(db: &Db, id: i64) -> Result<Option<i64>, IpcError> {
    let series = sqlx::query_scalar("SELECT series_id FROM http_transfers WHERE id = ?1")
        .bind(id)
        .fetch_optional(&db.reader)
        .await?;
    Ok(series.flatten())
}

pub async fn mode(db: &Db, id: i64) -> Result<Mode, IpcError> {
    let mode: String = sqlx::query_scalar("SELECT mode FROM http_transfers WHERE id = ?1")
        .bind(id)
        .fetch_one(&db.reader)
        .await?;
    Ok(Mode::from_label(&mode))
}

/// What waits or runs, as the rows `boost::Plan` sorts.
pub async fn line_rows(db: &Db) -> Result<Vec<LineRow>, IpcError> {
    let rows = sqlx::query(
        "SELECT id, key, filename, mode, state, queue_pos, hand_placed, boosted, added_at, size_bytes FROM http_transfers \
         WHERE state IN ('downloading','queued') ORDER BY id ASC",
    )
    .fetch_all(&db.reader)
    .await?;
    let mut out = Vec::with_capacity(rows.len());
    for row in &rows {
        out.push(LineRow {
            id: row.try_get("id")?,
            infohash: row.try_get("key")?,
            name: row.try_get("filename")?,
            mode: Mode::from_label(&row.try_get::<String, _>("mode")?),
            state: TorrentState::parse(&row.try_get::<String, _>("state")?)?,
            queue_pos: row.try_get("queue_pos")?,
            priority: TransferPriority::Normal,
            hand_placed: flag(row, "hand_placed")?,
            boosted: flag(row, "boosted")?,
            can_start: true,
            fraction: 0.0,
            added_at: row.try_get("added_at")?,
            size_bytes: row.try_get("size_bytes")?,
        });
    }
    Ok(out)
}

/// True while something is on its way or being checked. "When downloads finish" waits for it.
pub async fn has_busy(db: &Db) -> Result<bool, IpcError> {
    let busy: i64 = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM http_transfers WHERE state IN ('queued','downloading','scanning'))",
    )
    .fetch_one(&db.reader)
    .await?;
    Ok(busy != 0)
}

pub async fn set_state(
    db: &Db,
    id: i64,
    state: TorrentState,
    error: Option<String>,
) -> Result<(), IpcError> {
    let query = sqlx::query("UPDATE http_transfers SET state = ?2, error = ?3 WHERE id = ?1")
        .bind(id)
        .bind(state.as_str())
        .bind(error);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Back in the line: at its end, or first when it already had its turn.
pub async fn enqueue(db: &Db, id: i64, first: bool) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE http_transfers SET state = 'queued', error = NULL, queue_pos = \
           CASE WHEN ?2 THEN (SELECT COALESCE(MIN(queue_pos), 0) - 1 FROM http_transfers) \
                ELSE (SELECT COALESCE(MAX(queue_pos), -1) + 1 FROM http_transfers) END \
         WHERE id = ?1",
    )
    .bind(id)
    .bind(first);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// First in line because the user said so. Boost leaves it there.
pub async fn place_first(db: &Db, id: i64) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE http_transfers SET hand_placed = 1, queue_pos = (SELECT COALESCE(MIN(queue_pos), 0) - 1 FROM http_transfers) \
         WHERE id = ?1 AND state = 'queued'",
    )
    .bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Writes the order and the marks of a plan. `ids` is the waiting line, front first.
pub async fn save_line(db: &Db, ids: &[i64], boosted: &[i64]) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE http_transfers SET \
           queue_pos = COALESCE((SELECT key FROM json_each(?1) WHERE value = http_transfers.id), queue_pos), \
           boosted = id IN (SELECT value FROM json_each(?2)) \
         WHERE state IN ('queued','downloading')",
    )
    .bind(json_ids(ids))
    .bind(json_ids(boosted));
    db.execute(Priority::User, query).await?;
    Ok(())
}

pub async fn set_progress(
    db: &Db,
    id: i64,
    done_bytes: i64,
    size_bytes: Option<i64>,
) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE http_transfers SET done_bytes = ?2, size_bytes = COALESCE(?3, size_bytes) WHERE id = ?1",
    )
    .bind(id)
    .bind(done_bytes)
    .bind(size_bytes);
    db.execute(Priority::User, query).await?;
    Ok(())
}

pub async fn set_completed(db: &Db, id: i64) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE http_transfers SET state = 'completed', error = NULL, completed_at = ?2 WHERE id = ?1",
    )
    .bind(id)
    .bind(now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

pub async fn remove(db: &Db, id: i64) -> Result<(), IpcError> {
    let query = sqlx::query("DELETE FROM http_transfers WHERE id = ?1").bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

fn row_to_transfer(row: &SqliteRow) -> Result<DirectTransfer, IpcError> {
    let state = TorrentState::parse(&row.try_get::<String, _>("state")?)?;
    Ok(DirectTransfer {
        id: row.try_get("id")?,
        key: row.try_get("key")?,
        url: row.try_get("url")?,
        host: row.try_get("host")?,
        name: row.try_get("filename")?,
        state,
        queue_pos: row.try_get("queue_pos")?,
        size_bytes: row.try_get("size_bytes")?,
        done_bytes: row.try_get("done_bytes")?,
        validator: row.try_get("validator")?,
        resumable: flag(row, "resumable")?,
        error: row.try_get("error")?,
        added_at: row.try_get("added_at")?,
        completed_at: row.try_get("completed_at")?,
        boosted: flag(row, "boosted")?
            && matches!(state, TorrentState::Queued | TorrentState::Downloading),
        folder: row.try_get("folder")?,
    })
}
