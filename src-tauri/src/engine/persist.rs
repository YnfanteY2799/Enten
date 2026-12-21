use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

use sqlx::{Row, sqlite::SqliteRow};

use super::boost::LineRow;
use super::types::{
    MetaFile, SeedGoal, SeedUntil, Torrent, TorrentMetadata, TorrentState, TransferOptions,
    TransferPriority,
};
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

/// Every column `row_to_torrent` reads, and the end of the statement.
macro_rules! select_torrents {
    ($rest:literal) => {
        concat!(
            "SELECT id, infohash, name, state, save_path, queue_pos, size_bytes, done_bytes, error, added_at, \
             completed_at, limit_kbps, priority, seed_ratio, seed_hours, boosted FROM torrents ",
            $rest
        )
    };
}

/// Inserts a torrent row and returns its SQLite id.
pub async fn insert(
    db: &Db,
    meta: &TorrentMetadata,
    magnet: Option<&str>,
    save_path: &str,
    state: TorrentState,
    queue_pos: Option<i64>,
    mode: &str,
) -> Result<i64, IpcError> {
    let infohash = meta.infohash.clone();
    let name = meta.name.clone();
    let magnet = magnet.map(str::to_string);
    let save_path = save_path.to_string();
    let state = state.as_str();
    let size = meta.total_bytes;
    let now = now_ms();
    let mode = mode.to_string();

    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let res = sqlx::query(
                "INSERT INTO torrents (infohash, name, magnet, save_path, state, queue_pos, size_bytes, done_bytes, added_at, mode) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, ?9)",
            )
            .bind(&infohash)
            .bind(&name)
            .bind(magnet.as_deref())
            .bind(&save_path)
            .bind(state)
            .bind(queue_pos)
            .bind(size)
            .bind(now)
            .bind(&mode)
            .execute(&mut *conn)
            .await?;
            Ok(res.last_insert_rowid())
        })
    })
    .await
    .map_err(db_err)
}

/// Upserts the per-file rows (keeps the `selected` flags each `MetaFile` carries).
pub async fn insert_files(db: &Db, torrent_id: i64, files: &[MetaFile]) -> Result<(), IpcError> {
    let files = files.to_vec();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            for f in &files {
                sqlx::query(
                    "INSERT INTO torrent_files (torrent_id, index_in_torrent, relative_path, size_bytes, selected) \
                     VALUES (?1, ?2, ?3, ?4, ?5) \
                     ON CONFLICT(torrent_id, index_in_torrent) DO UPDATE SET \
                       relative_path = excluded.relative_path, \
                       size_bytes = excluded.size_bytes, \
                       selected = excluded.selected",
                )
                .bind(torrent_id)
                .bind(i64::from(f.index))
                .bind(&f.path)
                .bind(f.size_bytes)
                .bind(i64::from(f.selected))
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// `torrents.mode` for the row. Search for a stalled swap uses this, not the UI mode.
pub async fn torrent_mode(db: &Db, id: i64) -> Result<String, IpcError> {
    let row = sqlx::query("SELECT mode FROM torrents WHERE id = ?1")
        .bind(id)
        .fetch_optional(&db.reader)
        .await
        .map_err(db_err)?
        .ok_or_else(|| IpcError::new("not_found", format!("torrent {id} not found")))?;
    row.try_get("mode").map_err(db_err)
}

pub async fn get(db: &Db, id: i64) -> Result<Torrent, IpcError> {
    let row = sqlx::query(select_torrents!("WHERE id = ?1"))
        .bind(id)
        .fetch_optional(&db.reader)
        .await
        .map_err(db_err)?
        .ok_or_else(|| IpcError::new("not_found", format!("torrent {id} not found")))?;
    let files = files_for(db, id).await?;
    row_to_torrent(&row, files)
}

pub async fn get_by_infohash(db: &Db, infohash: &str) -> Result<Option<Torrent>, IpcError> {
    let row = sqlx::query(select_torrents!("WHERE infohash = ?1"))
        .bind(infohash)
        .fetch_optional(&db.reader)
        .await
        .map_err(db_err)?;
    match row {
        Some(row) => {
            let id: i64 = row.try_get("id").map_err(db_err)?;
            let files = files_for(db, id).await?;
            Ok(Some(row_to_torrent(&row, files)?))
        }
        None => Ok(None),
    }
}

pub async fn list(db: &Db, mode: Option<&str>) -> Result<Vec<Torrent>, IpcError> {
    let rows = sqlx::query(select_torrents!(
        "WHERE (?1 IS NULL OR mode = ?1) ORDER BY added_at ASC, id ASC"
    ))
    .bind(mode)
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    rows_to_torrents(db, rows).await
}

/// Identity of a torrent that holds a backend slot. The 1 Hz stats tick only
/// needs these columns; file rows are loaded when a download actually finishes.
pub struct ActiveRef {
    pub id: i64,
    pub infohash: String,
    pub state: TorrentState,
    /// Its own seed goal. `None` follows Settings.
    pub seed_goal: Option<SeedGoal>,
}

/// A torrent SQLite still wants in the librqbit session.
pub struct SessionSlot {
    pub id: i64,
    pub infohash: String,
    pub name: String,
    pub magnet: Option<String>,
    pub save_path: String,
    pub files: Vec<MetaFile>,
}

/// Rows the session should be holding: downloading, queued, paused, or seeding.
pub async fn session_slots(db: &Db) -> Result<Vec<SessionSlot>, IpcError> {
    let rows = sqlx::query(
        "SELECT id, infohash, name, magnet, save_path FROM torrents \
         WHERE state IN ('downloading','queued','paused','seeding') ORDER BY id ASC",
    )
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    let mut ids = Vec::with_capacity(rows.len());
    for row in &rows {
        ids.push(row.try_get("id").map_err(db_err)?);
    }
    let mut by_torrent = files_for_ids(db, &ids).await?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let id: i64 = row.try_get("id").map_err(db_err)?;
        out.push(SessionSlot {
            id,
            infohash: row.try_get("infohash").map_err(db_err)?,
            name: row.try_get("name").map_err(db_err)?,
            magnet: row.try_get("magnet").map_err(db_err)?,
            save_path: row.try_get("save_path").map_err(db_err)?,
            files: by_torrent.remove(&id).unwrap_or_default(),
        });
    }
    Ok(out)
}

/// Torrents that hold a backend slot: downloading or seeding.
pub async fn list_active(db: &Db) -> Result<Vec<ActiveRef>, IpcError> {
    let rows = sqlx::query(
        "SELECT id, infohash, state, seed_ratio, seed_hours FROM torrents WHERE state IN ('downloading','seeding') ORDER BY id ASC",
    )
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let state: String = row.try_get("state").map_err(db_err)?;
        out.push(ActiveRef {
            id: row.try_get("id").map_err(db_err)?,
            infohash: row.try_get("infohash").map_err(db_err)?,
            state: TorrentState::parse(&state)?,
            seed_goal: seed_goal(&row)?,
        });
    }
    Ok(out)
}

/// True when a when-done countdown must wait: metadata, queue, download, or safety scan.
pub async fn has_busy_queue(db: &Db) -> Result<bool, IpcError> {
    let row = sqlx::query(
        "SELECT 1 AS busy FROM torrents \
         WHERE state IN ('metadata','queued','downloading','scanning') LIMIT 1",
    )
    .fetch_optional(&db.reader)
    .await
    .map_err(db_err)?;
    Ok(row.is_some())
}

/// How many active download slots are in use (seeding does not count).
pub async fn count_active(db: &Db) -> Result<u32, IpcError> {
    let row = sqlx::query("SELECT COUNT(*) AS n FROM torrents WHERE state = 'downloading'")
        .fetch_one(&db.reader)
        .await
        .map_err(db_err)?;
    let n: i64 = row.try_get("n").map_err(db_err)?;
    Ok(n.max(0) as u32)
}

/// The queued torrent with the lowest `queue_pos` (FIFO + manual order), leaving out `skip`.
pub async fn next_queued(db: &Db, skip: &[i64]) -> Result<Option<Torrent>, IpcError> {
    let skip = serde_json::to_string(skip).map_err(|e| IpcError::new("db", e.to_string()))?;
    let row = sqlx::query(select_torrents!(
        "WHERE state = 'queued' AND COALESCE(error, '') <> 'waiting_space' \
         AND id NOT IN (SELECT value FROM json_each(?1)) \
         ORDER BY queue_pos ASC, id ASC LIMIT 1"
    ))
    .bind(skip)
    .fetch_optional(&db.reader)
    .await
    .map_err(db_err)?;
    match row {
        Some(row) => {
            let id: i64 = row.try_get("id").map_err(db_err)?;
            let files = files_for(db, id).await?;
            Ok(Some(row_to_torrent(&row, files)?))
        }
        None => Ok(None),
    }
}

/// Queued rows parked by the disk reserve: `(id, bytes still to download)`.
pub async fn waiting_space(db: &Db) -> Result<Vec<(i64, i64)>, IpcError> {
    let rows = sqlx::query(
        "SELECT id, COALESCE((SELECT SUM(f.size_bytes) FROM torrent_files f \
                              WHERE f.torrent_id = torrents.id AND f.selected = 1), size_bytes, 0) \
                - done_bytes AS remaining FROM torrents \
         WHERE state = 'queued' AND error = 'waiting_space' ORDER BY queue_pos ASC, id ASC",
    )
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        out.push((
            row.try_get("id").map_err(db_err)?,
            row.try_get("remaining").map_err(db_err)?,
        ));
    }
    Ok(out)
}

/// Everything that is downloading or waiting in line, in both modes. `fraction` is for the caller to fill in.
pub async fn line_rows(db: &Db) -> Result<Vec<LineRow>, IpcError> {
    let rows = sqlx::query(
        "SELECT id, infohash, name, mode, state, queue_pos, priority, hand_placed, boosted, added_at, size_bytes, \
                COALESCE(error, '') <> 'waiting_space' AS can_start \
         FROM torrents WHERE state IN ('downloading','queued') ORDER BY id ASC",
    )
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let state: String = row.try_get("state").map_err(db_err)?;
        let mode: String = row.try_get("mode").map_err(db_err)?;
        let priority: String = row.try_get("priority").map_err(db_err)?;
        out.push(LineRow {
            id: row.try_get("id").map_err(db_err)?,
            infohash: row.try_get("infohash").map_err(db_err)?,
            name: row.try_get("name").map_err(db_err)?,
            mode: if mode == "manga" {
                Mode::Manga
            } else {
                Mode::Anime
            },
            state: TorrentState::parse(&state)?,
            queue_pos: row.try_get("queue_pos").map_err(db_err)?,
            priority: TransferPriority::parse(&priority)?,
            hand_placed: flag(&row, "hand_placed")?,
            boosted: flag(&row, "boosted")?,
            can_start: flag(&row, "can_start")?,
            fraction: 0.0,
            added_at: row.try_get("added_at").map_err(db_err)?,
            size_bytes: row.try_get("size_bytes").map_err(db_err)?,
        });
    }
    Ok(out)
}

/// Marks exactly these rows as boosted.
pub async fn set_boosted(db: &Db, ids: &[i64]) -> Result<(), IpcError> {
    let ids = serde_json::to_string(ids).map_err(|e| IpcError::new("db", e.to_string()))?;
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "UPDATE torrents SET boosted = id IN (SELECT value FROM json_each(?1)) \
                 WHERE boosted <> (id IN (SELECT value FROM json_each(?1)))",
            )
            .bind(ids)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// Remembers that the user put these rows where they are.
/// The modes these torrents belong to, each once.
pub async fn modes_of(db: &Db, ids: &[i64]) -> Result<Vec<Mode>, IpcError> {
    let ids = serde_json::to_string(ids).map_err(|e| IpcError::new("db", e.to_string()))?;
    let modes: Vec<String> = sqlx::query_scalar(
        "SELECT DISTINCT mode FROM torrents WHERE id IN (SELECT value FROM json_each(?1))",
    )
    .bind(ids)
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    Ok(modes
        .iter()
        .map(|mode| match mode.as_str() {
            "manga" => Mode::Manga,
            _ => Mode::Anime,
        })
        .collect())
}

pub async fn set_hand_placed(db: &Db, ids: &[i64]) -> Result<(), IpcError> {
    let ids = serde_json::to_string(ids).map_err(|e| IpcError::new("db", e.to_string()))?;
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "UPDATE torrents SET hand_placed = 1 WHERE id IN (SELECT value FROM json_each(?1))",
            )
            .bind(ids)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// Saves the options of one transfer. A new priority also lets the engine place the row again.
pub async fn set_options(db: &Db, id: i64, options: TransferOptions) -> Result<(), IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let goal = options.seed_until.goal();
            let priority = options.priority.as_str();
            sqlx::query(
                "UPDATE torrents SET limit_kbps = ?1, seed_ratio = ?2, seed_hours = ?3, \
                        hand_placed = hand_placed AND priority = ?4, priority = ?4 WHERE id = ?5",
            )
            .bind(options.limit_kbps)
            .bind(goal.map(|goal| goal.ratio))
            .bind(goal.map(|goal| goal.hours))
            .bind(priority)
            .bind(id)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// Transfers with a speed limit of their own: `(infohash, KiB/s)`.
pub async fn limits(db: &Db) -> Result<Vec<(String, u32)>, IpcError> {
    let rows =
        sqlx::query("SELECT infohash, limit_kbps FROM torrents WHERE limit_kbps IS NOT NULL")
            .fetch_all(&db.reader)
            .await
            .map_err(db_err)?;
    rows.iter()
        .map(|row| {
            let hash = row.try_get("infohash").map_err(db_err)?;
            Ok((hash, row.try_get("limit_kbps").map_err(db_err)?))
        })
        .collect()
}

/// Next free slot at the back of the queue.
pub async fn next_queue_pos(db: &Db) -> Result<i64, IpcError> {
    let row = sqlx::query(
        "SELECT COALESCE(MAX(queue_pos), -1) + 1 AS p FROM torrents WHERE state = 'queued'",
    )
    .fetch_one(&db.reader)
    .await
    .map_err(db_err)?;
    row.try_get("p").map_err(db_err)
}

/// The place in front of the whole line.
pub async fn front_queue_pos(db: &Db) -> Result<i64, IpcError> {
    let row = sqlx::query(
        "SELECT COALESCE(MIN(queue_pos), 1) - 1 AS p FROM torrents WHERE state = 'queued'",
    )
    .fetch_one(&db.reader)
    .await
    .map_err(db_err)?;
    row.try_get("p").map_err(db_err)
}

pub async fn update_state(
    db: &Db,
    id: i64,
    state: TorrentState,
    error: Option<String>,
) -> Result<(), IpcError> {
    let state = state.as_str();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("UPDATE torrents SET state = ?1, error = ?2 WHERE id = ?3")
                .bind(state)
                .bind(error)
                .bind(id)
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

pub async fn update_queue_pos(db: &Db, id: i64, pos: Option<i64>) -> Result<(), IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("UPDATE torrents SET queue_pos = ?1 WHERE id = ?2")
                .bind(pos)
                .bind(id)
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// Applies a user drag order: assigns `queue_pos` to the listed ids that are still queued.
pub async fn set_queue_order(db: &Db, ids: &[i64]) -> Result<(), IpcError> {
    let ids = ids.to_vec();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            for (i, id) in ids.iter().enumerate() {
                sqlx::query(
                    "UPDATE torrents SET queue_pos = ?1 WHERE id = ?2 AND state = 'queued'",
                )
                .bind(i as i64)
                .bind(id)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

pub async fn set_done_bytes(db: &Db, id: i64, done_bytes: i64) -> Result<(), IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("UPDATE torrents SET done_bytes = ?1 WHERE id = ?2")
                .bind(done_bytes)
                .bind(id)
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

pub async fn ids_in_state(db: &Db, state: TorrentState) -> Result<Vec<i64>, IpcError> {
    let rows = sqlx::query("SELECT id FROM torrents WHERE state = ?1 ORDER BY id ASC")
        .bind(state.as_str())
        .fetch_all(&db.reader)
        .await
        .map_err(db_err)?;
    let mut ids = Vec::with_capacity(rows.len());
    for row in rows {
        ids.push(row.try_get("id").map_err(db_err)?);
    }
    Ok(ids)
}

pub async fn set_completed(db: &Db, id: i64, done_bytes: i64) -> Result<(), IpcError> {
    let now = now_ms();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "UPDATE torrents SET state = 'completed', queue_pos = NULL, done_bytes = ?1, completed_at = ?2 WHERE id = ?3",
            )
            .bind(done_bytes)
            .bind(now)
            .bind(id)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// A finished, staged torrent that keeps sharing from `save_path`. `completed_at` starts the
/// `seedHours` clock.
pub async fn set_seeding(
    db: &Db,
    id: i64,
    done_bytes: i64,
    save_path: &str,
) -> Result<(), IpcError> {
    let now = now_ms();
    let save_path = save_path.to_string();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "UPDATE torrents SET state = 'seeding', queue_pos = NULL, error = NULL, done_bytes = ?1, completed_at = ?2, save_path = ?3 WHERE id = ?4",
            )
            .bind(done_bytes)
            .bind(now)
            .bind(save_path)
            .bind(id)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// The magnet a torrent was added with. `None` for a `.torrent` add.
pub async fn magnet(db: &Db, id: i64) -> Result<Option<String>, IpcError> {
    let row = sqlx::query("SELECT magnet FROM torrents WHERE id = ?1")
        .bind(id)
        .fetch_one(&db.reader)
        .await
        .map_err(db_err)?;
    row.try_get("magnet").map_err(db_err)
}

/// Marks exactly the given indices selected, everything else deselected.
pub async fn set_files_selected(
    db: &Db,
    torrent_id: i64,
    selected: &[usize],
) -> Result<(), IpcError> {
    let selected: Vec<i64> = selected.iter().map(|i| *i as i64).collect();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("UPDATE torrent_files SET selected = 0 WHERE torrent_id = ?1")
                .bind(torrent_id)
                .execute(&mut *conn)
                .await?;
            for index in &selected {
                sqlx::query(
                    "UPDATE torrent_files SET selected = 1 WHERE torrent_id = ?1 AND index_in_torrent = ?2",
                )
                .bind(torrent_id)
                .bind(index)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// Hard delete (torrents has no tombstone). `torrent_files` cascades.
pub async fn remove(db: &Db, id: i64) -> Result<(), IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM torrents WHERE id = ?1")
                .bind(id)
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

pub async fn files_for(db: &Db, torrent_id: i64) -> Result<Vec<MetaFile>, IpcError> {
    let rows = sqlx::query(
        "SELECT index_in_torrent, relative_path, size_bytes, selected FROM torrent_files \
         WHERE torrent_id = ?1 ORDER BY index_in_torrent ASC",
    )
    .bind(torrent_id)
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    let mut out = Vec::with_capacity(rows.len());
    for r in rows {
        out.push(meta_file(&r)?);
    }
    Ok(out)
}

async fn rows_to_torrents(db: &Db, rows: Vec<SqliteRow>) -> Result<Vec<Torrent>, IpcError> {
    let mut ids = Vec::with_capacity(rows.len());
    for row in &rows {
        ids.push(row.try_get("id").map_err(db_err)?);
    }
    let mut by_torrent = files_for_ids(db, &ids).await?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let id: i64 = row.try_get("id").map_err(db_err)?;
        let files = by_torrent.remove(&id).unwrap_or_default();
        out.push(row_to_torrent(&row, files)?);
    }
    Ok(out)
}

/// One read for every torrent in `ids`. `files_for` stays for a single row.
async fn files_for_ids(db: &Db, ids: &[i64]) -> Result<HashMap<i64, Vec<MetaFile>>, IpcError> {
    let mut out: HashMap<i64, Vec<MetaFile>> = HashMap::new();
    if ids.is_empty() {
        return Ok(out);
    }
    let ids_json = serde_json::to_string(ids).map_err(|e| IpcError::new("db", e.to_string()))?;
    let rows = sqlx::query(
        "SELECT torrent_id, index_in_torrent, relative_path, size_bytes, selected FROM torrent_files \
         WHERE torrent_id IN (SELECT value FROM json_each(?1)) \
         ORDER BY torrent_id ASC, index_in_torrent ASC",
    )
    .bind(ids_json)
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    for r in rows {
        let id: i64 = r.try_get("torrent_id").map_err(db_err)?;
        out.entry(id).or_default().push(meta_file(&r)?);
    }
    Ok(out)
}

fn meta_file(r: &SqliteRow) -> Result<MetaFile, IpcError> {
    Ok(MetaFile {
        index: r.try_get::<i64, _>("index_in_torrent").map_err(db_err)? as u32,
        path: r.try_get("relative_path").map_err(db_err)?,
        size_bytes: r.try_get("size_bytes").map_err(db_err)?,
        selected: r.try_get::<i64, _>("selected").map_err(db_err)? != 0,
    })
}

fn row_to_torrent(row: &SqliteRow, files: Vec<MetaFile>) -> Result<Torrent, IpcError> {
    let state: String = row.try_get("state").map_err(db_err)?;
    let priority: String = row.try_get("priority").map_err(db_err)?;
    Ok(Torrent {
        id: row.try_get("id").map_err(db_err)?,
        infohash: row.try_get("infohash").map_err(db_err)?,
        name: row.try_get("name").map_err(db_err)?,
        state: TorrentState::parse(&state)?,
        save_path: row.try_get("save_path").map_err(db_err)?,
        queue_pos: row.try_get("queue_pos").map_err(db_err)?,
        size_bytes: row.try_get("size_bytes").map_err(db_err)?,
        done_bytes: row.try_get("done_bytes").map_err(db_err)?,
        error: row.try_get("error").map_err(db_err)?,
        added_at: row.try_get("added_at").map_err(db_err)?,
        completed_at: row.try_get("completed_at").map_err(db_err)?,
        options: TransferOptions {
            limit_kbps: row.try_get("limit_kbps").map_err(db_err)?,
            priority: TransferPriority::parse(&priority)?,
            seed_until: SeedUntil::from_goal(seed_goal(row)?),
        },
        boosted: flag(row, "boosted")? && matches!(state.as_str(), "downloading" | "queued"),
        files,
    })
}

fn flag(row: &SqliteRow, column: &str) -> Result<bool, IpcError> {
    Ok(row.try_get::<i64, _>(column).map_err(db_err)? != 0)
}

/// The row's own seed goal. Both columns are NULL when it follows Settings.
fn seed_goal(row: &SqliteRow) -> Result<Option<SeedGoal>, IpcError> {
    let ratio: Option<f64> = row.try_get("seed_ratio").map_err(db_err)?;
    let hours: Option<f64> = row.try_get("seed_hours").map_err(db_err)?;
    Ok((ratio.is_some() || hours.is_some()).then(|| SeedGoal {
        ratio: ratio.unwrap_or(0.0),
        hours: hours.unwrap_or(0.0),
    }))
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn db_err(e: sqlx::Error) -> IpcError {
    IpcError::new("db", e.to_string())
}
