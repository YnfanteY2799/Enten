use std::collections::HashMap;
use std::path::Path;

use sqlx::{Row, sqlite::SqliteRow};

use super::Purpose;
use super::boost::LineRow;
use super::types::{
    MetaFile, SeedGoal, SeedUntil, Torrent, TorrentMetadata, TorrentState, TransferOptions,
    TransferPriority,
};
use crate::clock::now_ms;
use crate::db::{Db, Priority, flag, json_ids};
use crate::error::IpcError;
use crate::rules::{Origin, PickedBy};
use crate::settings::Mode;

/// Every column `row_to_torrent` reads, and the end of the statement.
macro_rules! select_torrents {
    ($rest:literal) => {
        concat!(
            "SELECT id, infohash, name, state, save_path, queue_pos, size_bytes, done_bytes, uploaded_bytes, error, added_at, \
             completed_at, limit_kbps, priority, seed_ratio, seed_hours, share, boosted FROM torrents ",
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
    let query = sqlx::query(
        "INSERT INTO torrents (infohash, name, magnet, save_path, state, queue_pos, size_bytes, done_bytes, added_at, mode) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, ?9)",
    )
    .bind(&meta.infohash)
    .bind(&meta.name)
    .bind(magnet)
    .bind(save_path)
    .bind(state.as_str())
    .bind(queue_pos)
    .bind(meta.total_bytes)
    .bind(now_ms())
    .bind(mode);
    Ok(db.execute(Priority::User, query).await?.last_insert_rowid())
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
    .await?;
    Ok(())
}

/// `torrents.mode` for the row. Search for a stalled swap uses this, not the UI mode.
pub async fn torrent_mode(db: &Db, id: i64) -> Result<Mode, IpcError> {
    let mode: Option<String> = sqlx::query_scalar("SELECT mode FROM torrents WHERE id = ?1")
        .bind(id)
        .fetch_optional(&db.reader)
        .await?;
    mode.map(|mode| Mode::from_label(&mode))
        .ok_or_else(|| not_found(id))
}

/// The series a torrent was got for.
pub async fn series_id(db: &Db, id: i64) -> Result<Option<i64>, IpcError> {
    let series = sqlx::query_scalar("SELECT series_id FROM torrents WHERE id = ?1")
        .bind(id)
        .fetch_optional(&db.reader)
        .await?;
    Ok(series.flatten())
}

/// Without an app there are no settings that say the mode.
pub async fn mode_of_series(db: &Db, id: i64) -> Result<crate::settings::Mode, IpcError> {
    let mode: String = sqlx::query_scalar("SELECT mode FROM series WHERE id = ?1")
        .bind(id)
        .fetch_one(&db.reader)
        .await?;
    Ok(crate::settings::Mode::from_label(&mode))
}

/// The series Enten found for an import.
pub async fn set_series(db: &Db, id: i64, series_id: i64) -> Result<(), IpcError> {
    let query = sqlx::query("UPDATE torrents SET series_id = ?2 WHERE id = ?1")
        .bind(id)
        .bind(series_id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// What a download is for, and who wanted it.
pub async fn set_purpose(db: &Db, id: i64, purpose: Purpose) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE torrents SET share = ?2, series_id = (SELECT id FROM series WHERE id = ?3 AND mode = torrents.mode), \
           picked_by = ?4, rule_id = (SELECT id FROM follow_rules WHERE id = ?5) \
         WHERE id = ?1",
    )
    .bind(id)
    .bind(purpose.share)
    .bind(purpose.series_id)
    .bind(purpose.by.map(|by| by.origin.as_str()))
    .bind(purpose.by.and_then(|by| by.rule_id));
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// What fetched a download by itself. `None`: the user did.
pub async fn picked_by(db: &Db, id: i64) -> Result<Option<PickedBy>, IpcError> {
    let row: Option<(Option<String>, Option<i64>)> =
        sqlx::query_as("SELECT picked_by, rule_id FROM torrents WHERE id = ?1")
            .bind(id)
            .fetch_optional(&db.reader)
            .await?;
    Ok(row.and_then(|(origin, rule_id)| {
        let origin = Origin::of(&origin?)?;
        Some(PickedBy { origin, rule_id })
    }))
}

/// A file of a torrent, and whether the library has a row for it.
#[derive(sqlx::FromRow)]
pub struct PlacedFile {
    pub id: i64,
    pub index: u32,
    pub known: bool,
}

pub async fn placed_files(db: &Db, torrent_id: i64) -> Result<Vec<PlacedFile>, IpcError> {
    let rows = sqlx::query_as(
        "SELECT tf.id, tf.index_in_torrent AS \"index\", f.id IS NOT NULL AS known \
         FROM torrent_files tf LEFT JOIN files f ON f.torrent_file_id = tf.id WHERE tf.torrent_id = ?1",
    )
    .bind(torrent_id)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows)
}

fn not_found(id: i64) -> IpcError {
    IpcError::new("not_found", format!("torrent {id} not found"))
}

pub async fn get(db: &Db, id: i64) -> Result<Torrent, IpcError> {
    let row = sqlx::query(select_torrents!("WHERE id = ?1"))
        .bind(id)
        .fetch_optional(&db.reader)
        .await?
        .ok_or_else(|| not_found(id))?;
    let files = files_for(db, id).await?;
    row_to_torrent(&row, files)
}

pub async fn get_by_infohash(db: &Db, infohash: &str) -> Result<Option<Torrent>, IpcError> {
    let row = sqlx::query(select_torrents!("WHERE infohash = ?1"))
        .bind(infohash)
        .fetch_optional(&db.reader)
        .await?;
    let Some(row) = row else {
        return Ok(None);
    };
    let files = files_for(db, row.try_get("id")?).await?;
    row_to_torrent(&row, files).map(Some)
}

pub async fn list(db: &Db, mode: Option<&str>) -> Result<Vec<Torrent>, IpcError> {
    let rows = sqlx::query(select_torrents!(
        "WHERE (?1 IS NULL OR mode = ?1) ORDER BY added_at ASC, id ASC"
    ))
    .bind(mode)
    .fetch_all(&db.reader)
    .await?;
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
    pub completed_at: Option<i64>,
    pub uploaded_bytes: i64,
    /// `uploaded_bytes` when it last reached its goal. The next goal counts from there.
    pub seed_from: i64,
}

/// A torrent SQLite still wants in the librqbit session.
#[derive(sqlx::FromRow)]
pub struct SessionSlot {
    pub id: i64,
    pub infohash: String,
    pub magnet: Option<String>,
}

/// Rows the session should be holding: downloading, queued, paused, or seeding.
pub async fn session_slots(db: &Db) -> Result<Vec<SessionSlot>, IpcError> {
    let rows = sqlx::query_as(
        "SELECT id, infohash, magnet FROM torrents \
         WHERE state IN ('downloading','queued','paused','seeding') ORDER BY id ASC",
    )
    .fetch_all(&db.reader)
    .await?;
    Ok(rows)
}

/// Torrents that hold a backend slot: downloading or seeding.
pub async fn list_active(db: &Db) -> Result<Vec<ActiveRef>, IpcError> {
    let rows = sqlx::query(
        "SELECT id, infohash, state, seed_ratio, seed_hours, completed_at, uploaded_bytes, seed_from FROM torrents WHERE state IN ('downloading','seeding') ORDER BY id ASC",
    )
    .fetch_all(&db.reader)
    .await?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let state: String = row.try_get("state")?;
        out.push(ActiveRef {
            id: row.try_get("id")?,
            infohash: row.try_get("infohash")?,
            state: TorrentState::parse(&state)?,
            seed_goal: seed_goal(&row)?,
            completed_at: row.try_get("completed_at")?,
            uploaded_bytes: row.try_get("uploaded_bytes")?,
            seed_from: row.try_get("seed_from")?,
        });
    }
    Ok(out)
}

/// True when a when-done countdown must wait: metadata, queue, download, or safety scan.
pub async fn has_busy_queue(db: &Db) -> Result<bool, IpcError> {
    let busy: i64 = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM torrents WHERE state IN ('metadata','queued','downloading','scanning'))",
    )
    .fetch_one(&db.reader)
    .await?;
    Ok(busy != 0)
}

/// How many active download slots are in use (seeding does not count).
pub async fn count_active(db: &Db) -> Result<u32, IpcError> {
    let count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM torrents WHERE state = 'downloading'")
            .fetch_one(&db.reader)
            .await?;
    Ok(count as u32)
}

/// Queued rows parked by the disk reserve: `(id, bytes still to download)`.
pub async fn waiting_space(db: &Db) -> Result<Vec<(i64, i64)>, IpcError> {
    let rows = sqlx::query_as(
        "SELECT id, COALESCE((SELECT SUM(f.size_bytes) FROM torrent_files f \
                              WHERE f.torrent_id = torrents.id AND f.selected = 1), size_bytes, 0) \
                - done_bytes AS remaining FROM torrents \
         WHERE state = 'queued' AND error = 'waiting_space' ORDER BY queue_pos ASC, id ASC",
    )
    .fetch_all(&db.reader)
    .await?;
    Ok(rows)
}

/// Everything that is downloading or waiting in line, in both modes. `fraction` is for the caller to fill in.
pub async fn line_rows(db: &Db) -> Result<Vec<LineRow>, IpcError> {
    let rows = sqlx::query(
        "SELECT id, infohash, name, mode, state, queue_pos, priority, hand_placed, boosted, added_at, size_bytes, \
                COALESCE(error, '') <> 'waiting_space' AS can_start \
         FROM torrents WHERE state IN ('downloading','queued') ORDER BY id ASC",
    )
    .fetch_all(&db.reader)
    .await?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let state: String = row.try_get("state")?;
        let mode: String = row.try_get("mode")?;
        let priority: String = row.try_get("priority")?;
        out.push(LineRow {
            id: row.try_get("id")?,
            infohash: row.try_get("infohash")?,
            name: row.try_get("name")?,
            mode: Mode::from_label(&mode),
            state: TorrentState::parse(&state)?,
            queue_pos: row.try_get("queue_pos")?,
            priority: TransferPriority::parse(&priority)?,
            hand_placed: flag(&row, "hand_placed")?,
            boosted: flag(&row, "boosted")?,
            can_start: flag(&row, "can_start")?,
            fraction: 0.0,
            added_at: row.try_get("added_at")?,
            size_bytes: row.try_get("size_bytes")?,
        });
    }
    Ok(out)
}

/// Marks exactly these rows as boosted.
pub async fn set_boosted(db: &Db, ids: &[i64]) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE torrents SET boosted = id IN (SELECT value FROM json_each(?1)) \
         WHERE boosted <> (id IN (SELECT value FROM json_each(?1)))",
    )
    .bind(json_ids(ids));
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// The modes these torrents belong to, each once.
pub async fn modes_of(db: &Db, ids: &[i64]) -> Result<Vec<Mode>, IpcError> {
    let modes: Vec<String> = sqlx::query_scalar(
        "SELECT DISTINCT mode FROM torrents WHERE id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(ids))
    .fetch_all(&db.reader)
    .await?;
    Ok(modes.iter().map(|mode| Mode::from_label(mode)).collect())
}

/// Remembers that the user put these rows where they are.
pub async fn set_hand_placed(db: &Db, ids: &[i64]) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE torrents SET hand_placed = 1 WHERE id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(ids));
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Saves the options of one transfer. A new priority also lets the engine place the row again.
pub async fn set_options(db: &Db, id: i64, options: TransferOptions) -> Result<(), IpcError> {
    let goal = options.seed_until.goal();
    let query = sqlx::query(
        "UPDATE torrents SET limit_kbps = ?1, seed_ratio = ?2, seed_hours = ?3, share = ?6, \
                hand_placed = hand_placed AND priority = ?4, priority = ?4 WHERE id = ?5",
    )
    .bind(options.limit_kbps)
    .bind(goal.map(|goal| goal.ratio))
    .bind(goal.map(|goal| goal.hours))
    .bind(options.priority.as_str())
    .bind(id)
    .bind(options.share);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Transfers with a speed limit of their own: `(infohash, KiB/s)`.
pub async fn limits(db: &Db) -> Result<Vec<(String, u32)>, IpcError> {
    let rows =
        sqlx::query_as("SELECT infohash, limit_kbps FROM torrents WHERE limit_kbps IS NOT NULL")
            .fetch_all(&db.reader)
            .await?;
    Ok(rows)
}

/// Next free slot at the back of the queue.
pub async fn next_queue_pos(db: &Db) -> Result<i64, IpcError> {
    let pos = sqlx::query_scalar(
        "SELECT COALESCE(MAX(queue_pos), -1) + 1 FROM torrents WHERE state = 'queued'",
    )
    .fetch_one(&db.reader)
    .await?;
    Ok(pos)
}

/// The place in front of the whole line.
pub async fn front_queue_pos(db: &Db) -> Result<i64, IpcError> {
    let pos = sqlx::query_scalar(
        "SELECT COALESCE(MIN(queue_pos), 1) - 1 FROM torrents WHERE state = 'queued'",
    )
    .fetch_one(&db.reader)
    .await?;
    Ok(pos)
}

/// Changes the state and leaves the row's place in the line alone.
pub async fn update_state(
    db: &Db,
    id: i64,
    state: TorrentState,
    error: Option<String>,
) -> Result<(), IpcError> {
    let query = sqlx::query("UPDATE torrents SET state = ?1, error = ?2 WHERE id = ?3")
        .bind(state.as_str())
        .bind(error)
        .bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Changes the state and the place in the line together. `pos` is `None` for a row that does not wait.
pub async fn move_to(
    db: &Db,
    id: i64,
    state: TorrentState,
    pos: Option<i64>,
) -> Result<(), IpcError> {
    let query =
        sqlx::query("UPDATE torrents SET state = ?1, error = NULL, queue_pos = ?2 WHERE id = ?3")
            .bind(state.as_str())
            .bind(pos)
            .bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Applies a user drag order: assigns `queue_pos` to the listed ids that are still queued.
pub async fn set_queue_order(db: &Db, ids: &[i64]) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE torrents SET queue_pos = line.key FROM json_each(?1) AS line \
         WHERE torrents.id = line.value AND torrents.state = 'queued'",
    )
    .bind(json_ids(ids));
    db.execute(Priority::User, query).await?;
    Ok(())
}

pub async fn set_done_bytes(db: &Db, id: i64, done_bytes: i64) -> Result<(), IpcError> {
    let query = sqlx::query("UPDATE torrents SET done_bytes = ?1 WHERE id = ?2")
        .bind(done_bytes)
        .bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

pub async fn uploaded(db: &Db, infohash: &str) -> Result<i64, IpcError> {
    let bytes = sqlx::query_scalar("SELECT uploaded_bytes FROM torrents WHERE infohash = ?1")
        .bind(infohash)
        .fetch_one(&db.reader)
        .await?;
    Ok(bytes)
}

/// The totals of these torrents, as `(infohash, bytes)`. A total never goes down.
pub async fn set_uploaded(db: &Db, totals: Vec<(String, i64)>) -> Result<(), IpcError> {
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            for (infohash, bytes) in &totals {
                sqlx::query(
                    "UPDATE torrents SET uploaded_bytes = MAX(uploaded_bytes, ?2) WHERE infohash = ?1",
                )
                .bind(infohash)
                .bind(bytes)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// The seed goal counts from what was shared until now.
pub async fn set_seed_from(db: &Db, id: i64) -> Result<(), IpcError> {
    let query =
        sqlx::query("UPDATE torrents SET seed_from = uploaded_bytes WHERE id = ?1").bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Everything arrived and the Safety Check is next.
pub async fn set_scanning(db: &Db, id: i64, done_bytes: i64) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE torrents SET state = 'scanning', error = NULL, done_bytes = ?1 WHERE id = ?2",
    )
    .bind(done_bytes)
    .bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

pub async fn ids_in_state(db: &Db, state: TorrentState) -> Result<Vec<i64>, IpcError> {
    let ids = sqlx::query_scalar("SELECT id FROM torrents WHERE state = ?1 ORDER BY id ASC")
        .bind(state.as_str())
        .fetch_all(&db.reader)
        .await?;
    Ok(ids)
}

pub async fn set_completed(db: &Db, id: i64, done_bytes: i64) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE torrents SET state = 'completed', queue_pos = NULL, done_bytes = ?1, completed_at = ?2 WHERE id = ?3",
    )
    .bind(done_bytes)
    .bind(now_ms())
    .bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// The torrents that have one of these files of the library, and the links that lost one of theirs.
pub async fn sharers_of(db: &Db, files: &[i64]) -> Result<Vec<i64>, IpcError> {
    let torrents = sqlx::query_scalar(
        "SELECT tf.torrent_id FROM files f JOIN torrent_files tf ON tf.id = f.torrent_file_id \
         WHERE f.id IN (SELECT value FROM json_each(?1)) \
         UNION SELECT tf.torrent_id FROM shared_files sf JOIN torrent_files tf ON tf.id = sf.torrent_file_id \
         WHERE sf.file_id IS NULL OR sf.file_id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(files))
    .fetch_all(&db.reader)
    .await?;
    Ok(torrents)
}

/// True for a link for several files that is not whole any more. Nobody else has what is gone.
pub async fn lacks_a_file(db: &Db, id: i64) -> Result<bool, IpcError> {
    let lacks = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM shared_files sf JOIN torrent_files tf ON tf.id = sf.torrent_file_id \
                        LEFT JOIN files f ON f.id = sf.file_id \
                        WHERE tf.torrent_id = ?1 AND (f.id IS NULL OR f.missing_at IS NOT NULL))",
    )
    .bind(id)
    .fetch_one(&db.reader)
    .await?;
    Ok(lacks)
}

/// True when Enten packed images of this torrent into a CBZ: it does not have what the torrent promises any more.
pub async fn is_packed(db: &Db, id: i64) -> Result<bool, IpcError> {
    let packed = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM files f LEFT JOIN torrent_files tf ON tf.id = f.torrent_file_id \
                        WHERE f.torrent_id = ?1 AND tf.torrent_id IS NOT ?1 AND f.path LIKE '%.cbz')",
    )
    .bind(id)
    .fetch_one(&db.reader)
    .await?;
    Ok(packed)
}

/// Sharing ended. When it finished stays the same.
pub async fn set_shared_no_more(db: &Db, id: i64) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE torrents SET state = 'completed', queue_pos = NULL, error = NULL WHERE id = ?1",
    )
    .bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// A finished, filed torrent that keeps sharing from `save_path`. `completed_at` starts the
/// `seedHours` clock.
pub async fn set_seeding(
    db: &Db,
    id: i64,
    done_bytes: i64,
    save_path: &str,
) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE torrents SET state = 'seeding', queue_pos = NULL, error = NULL, done_bytes = ?1, completed_at = ?2, save_path = ?3 WHERE id = ?4",
    )
    .bind(done_bytes)
    .bind(now_ms())
    .bind(save_path)
    .bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// The magnet a torrent was added with. `None` for a `.torrent` add.
pub async fn magnet(db: &Db, id: i64) -> Result<Option<String>, IpcError> {
    let magnet = sqlx::query_scalar("SELECT magnet FROM torrents WHERE id = ?1")
        .bind(id)
        .fetch_one(&db.reader)
        .await?;
    Ok(magnet)
}

/// The files of a torrent that are in the library, or that a link shares from it.
pub async fn files_here(db: &Db, id: i64) -> Result<Vec<u32>, IpcError> {
    let here = sqlx::query_scalar(
        "SELECT index_in_torrent FROM torrent_files tf WHERE tf.torrent_id = ?1 AND ( \
            EXISTS (SELECT 1 FROM files f WHERE f.torrent_file_id = tf.id AND f.missing_at IS NULL) \
            OR EXISTS (SELECT 1 FROM shared_files sf JOIN files f ON f.id = sf.file_id \
                       WHERE sf.torrent_file_id = tf.id AND f.missing_at IS NULL)) ORDER BY index_in_torrent",
    )
    .bind(id)
    .fetch_all(&db.reader)
    .await?;
    Ok(here)
}

/// Marks exactly the given indices selected, everything else deselected.
pub async fn set_files_selected(
    db: &Db,
    torrent_id: i64,
    selected: &[usize],
) -> Result<(), IpcError> {
    let selected: Vec<i64> = selected.iter().map(|i| *i as i64).collect();
    let query = sqlx::query(
        "UPDATE torrent_files SET selected = index_in_torrent IN (SELECT value FROM json_each(?2)) \
         WHERE torrent_id = ?1",
    )
    .bind(torrent_id)
    .bind(json_ids(&selected));
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// A finished torrent that downloads again: files it lost, or ones the user left out before. Nothing else of it is
/// selected meanwhile.
pub async fn fetch_again(
    db: &Db,
    id: i64,
    files: &[u32],
    folder: &Path,
    state: TorrentState,
    pos: Option<i64>,
    error: Option<&'static str>,
) -> Result<(), IpcError> {
    let files: Vec<i64> = files.iter().map(|index| i64::from(*index)).collect();
    let folder = folder.to_string_lossy().into_owned();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "UPDATE torrent_files SET selected = index_in_torrent IN (SELECT value FROM json_each(?2)) \
                 WHERE torrent_id = ?1",
            )
            .bind(id)
            .bind(json_ids(&files))
            .execute(&mut *conn)
            .await?;
            sqlx::query(
                "UPDATE torrents SET state = ?2, queue_pos = ?3, error = ?4, save_path = ?5, done_bytes = 0, \
                        completed_at = NULL WHERE id = ?1",
            )
            .bind(id)
            .bind(state.as_str())
            .bind(pos)
            .bind(error)
            .bind(folder)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// `fetch_again` could not start: the row is as it was. Sharing has ended.
pub async fn put_back(db: &Db, before: &Torrent) -> Result<(), IpcError> {
    let selected: Vec<usize> = before
        .files
        .iter()
        .filter(|file| file.selected)
        .map(|file| file.index as usize)
        .collect();
    set_files_selected(db, before.id, &selected).await?;
    let state = match before.state {
        TorrentState::Error => TorrentState::Error,
        _ => TorrentState::Completed,
    };
    let query = sqlx::query(
        "UPDATE torrents SET state = ?2, queue_pos = NULL, error = ?3, save_path = ?4, done_bytes = ?5, \
                completed_at = ?6 WHERE id = ?1",
    )
    .bind(before.id)
    .bind(state.as_str())
    .bind(&before.error)
    .bind(&before.save_path)
    .bind(before.done_bytes)
    .bind(before.completed_at);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// True when a torrent that stopped was fetching lost files: the library knows files of it that it did not want now, or
/// that are gone.
pub async fn was_fetching_lost(db: &Db, id: i64) -> Result<bool, IpcError> {
    let found = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM torrent_files tf JOIN files f ON f.torrent_file_id = tf.id \
                        WHERE tf.torrent_id = ?1 AND (tf.selected = 0 OR f.missing_at IS NOT NULL))",
    )
    .bind(id)
    .fetch_one(&db.reader)
    .await?;
    Ok(found)
}

/// After the lost files arrived, or the ones it was left without, the torrent is all of its files that are in the library again. Answers with how much
/// that is, and with `None` for one that had nothing else.
pub async fn whole_again(db: &Db, id: i64) -> Result<Option<i64>, IpcError> {
    let query = sqlx::query(
        "UPDATE torrent_files SET selected = 1 WHERE torrent_id = ?1 AND selected = 0 \
           AND EXISTS (SELECT 1 FROM files f WHERE f.torrent_file_id = torrent_files.id AND f.missing_at IS NULL)",
    )
    .bind(id);
    if db.execute(Priority::User, query).await?.rows_affected() == 0 {
        return Ok(None);
    }
    let bytes = sqlx::query_scalar(
        "SELECT SUM(size_bytes) FROM torrent_files WHERE torrent_id = ?1 AND selected = 1",
    )
    .bind(id)
    .fetch_one(&db.reader)
    .await?;
    Ok(bytes)
}

/// Hard delete (torrents has no tombstone). `torrent_files` cascades.
pub async fn remove(db: &Db, id: i64) -> Result<(), IpcError> {
    let query = sqlx::query("DELETE FROM torrents WHERE id = ?1").bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

pub async fn files_for(db: &Db, torrent_id: i64) -> Result<Vec<MetaFile>, IpcError> {
    let rows = sqlx::query(
        "SELECT index_in_torrent, relative_path, size_bytes, selected FROM torrent_files \
         WHERE torrent_id = ?1 ORDER BY index_in_torrent ASC",
    )
    .bind(torrent_id)
    .fetch_all(&db.reader)
    .await?;
    rows.iter().map(meta_file).collect()
}

async fn rows_to_torrents(db: &Db, rows: Vec<SqliteRow>) -> Result<Vec<Torrent>, IpcError> {
    let mut ids = Vec::with_capacity(rows.len());
    for row in &rows {
        ids.push(row.try_get("id")?);
    }
    let mut by_torrent = files_for_ids(db, &ids).await?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let id: i64 = row.try_get("id")?;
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
    let rows = sqlx::query(
        "SELECT torrent_id, index_in_torrent, relative_path, size_bytes, selected FROM torrent_files \
         WHERE torrent_id IN (SELECT value FROM json_each(?1)) \
         ORDER BY torrent_id ASC, index_in_torrent ASC",
    )
    .bind(json_ids(ids))
    .fetch_all(&db.reader)
    .await?;
    for r in rows {
        let id: i64 = r.try_get("torrent_id")?;
        out.entry(id).or_default().push(meta_file(&r)?);
    }
    Ok(out)
}

fn meta_file(r: &SqliteRow) -> Result<MetaFile, IpcError> {
    Ok(MetaFile {
        index: r.try_get::<i64, _>("index_in_torrent")? as u32,
        path: r.try_get("relative_path")?,
        size_bytes: r.try_get("size_bytes")?,
        selected: flag(r, "selected")?,
    })
}

fn row_to_torrent(row: &SqliteRow, files: Vec<MetaFile>) -> Result<Torrent, IpcError> {
    let state: String = row.try_get("state")?;
    let priority: String = row.try_get("priority")?;
    Ok(Torrent {
        id: row.try_get("id")?,
        infohash: row.try_get("infohash")?,
        name: row.try_get("name")?,
        state: TorrentState::parse(&state)?,
        save_path: row.try_get("save_path")?,
        queue_pos: row.try_get("queue_pos")?,
        size_bytes: row.try_get("size_bytes")?,
        done_bytes: row.try_get("done_bytes")?,
        uploaded_bytes: row.try_get("uploaded_bytes")?,
        error: row.try_get("error")?,
        added_at: row.try_get("added_at")?,
        completed_at: row.try_get("completed_at")?,
        options: TransferOptions {
            limit_kbps: row.try_get("limit_kbps")?,
            priority: TransferPriority::parse(&priority)?,
            seed_until: SeedUntil::from_goal(seed_goal(row)?),
            share: row.try_get("share")?,
        },
        boosted: flag(row, "boosted")? && matches!(state.as_str(), "downloading" | "queued"),
        files,
    })
}

/// The row's own seed goal. Both columns are NULL when it follows Settings.
fn seed_goal(row: &SqliteRow) -> Result<Option<SeedGoal>, IpcError> {
    let ratio: Option<f64> = row.try_get("seed_ratio")?;
    let hours: Option<f64> = row.try_get("seed_hours")?;
    Ok((ratio.is_some() || hours.is_some()).then(|| SeedGoal {
        ratio: ratio.unwrap_or(0.0),
        hours: hours.unwrap_or(0.0),
    }))
}
