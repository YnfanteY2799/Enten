use sqlx::{Row, SqliteConnection};

use super::types::{HomeBlock, HomeBlockConfig, HomeBlockType, HomeLayout, Section};
use crate::db::{self, Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

/// Characters in a note widget. The field on the page stops there too.
const NOTE_MAX: usize = 1000;

fn parse_block_row(row: &sqlx::sqlite::SqliteRow) -> Result<HomeBlock, IpcError> {
    let type_s: String = row.try_get("type")?;
    let type_ = HomeBlockType::parse(&type_s)
        .ok_or_else(|| IpcError::new("db", format!("bad home block type `{type_s}`")))?;
    let config_s: String = row.try_get("config")?;
    let mut config: HomeBlockConfig = serde_json::from_str(&config_s)
        .map_err(|e| IpcError::new("db", format!("bad home block config: {e}")))?;
    // Before the timeline was a layout of its own, today's list was one. It offers no plain list.
    if type_ == HomeBlockType::AiringToday && config.layout == HomeLayout::List {
        config.layout = HomeLayout::Timeline;
    }
    Ok(HomeBlock {
        id: row.try_get("id")?,
        mode: Mode::from_label(&row.try_get::<String, _>("mode")?),
        position: row.try_get("position")?,
        type_,
        config,
    })
}

async fn list_on_conn(conn: &mut SqliteConnection, mode: Mode) -> Result<Vec<HomeBlock>, IpcError> {
    let rows = sqlx::query(
        "SELECT id, mode, position, type, config FROM home_blocks WHERE mode = ? ORDER BY position ASC",
    )
    .bind(mode.as_str())
    .fetch_all(&mut *conn)
    .await?;
    rows.iter().map(parse_block_row).collect()
}

fn default_blocks(mode: Mode) -> Vec<HomeBlock> {
    let kinds = [
        HomeBlockType::Hero,
        HomeBlockType::Continue,
        HomeBlockType::FollowedNew,
        HomeBlockType::RecentlyDownloaded,
        HomeBlockType::AiringToday,
    ];
    kinds
        .into_iter()
        .enumerate()
        .map(|(i, type_)| HomeBlock {
            id: uuid::Uuid::new_v4().to_string(),
            mode,
            position: i as i64,
            type_,
            config: HomeBlockConfig::for_type(type_),
        })
        .collect()
}

async fn put_blocks(conn: &mut SqliteConnection, blocks: &[HomeBlock]) -> sqlx::Result<()> {
    for b in blocks {
        let config =
            serde_json::to_string(&b.config).map_err(|e| sqlx::Error::Protocol(e.to_string()))?;
        sqlx::query(
            "INSERT INTO home_blocks (id, mode, position, type, config) VALUES (?, ?, ?, ?, ?) \
             ON CONFLICT (id) DO UPDATE SET position = excluded.position, type = excluded.type, config = excluded.config",
        )
        .bind(&b.id)
        .bind(b.mode.as_str())
        .bind(b.position)
        .bind(b.type_.as_str())
        .bind(config)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

/// Returns the layout for `mode`, seeding the local five when the board is empty.
pub async fn list_blocks(db: &Db, mode: Mode) -> Result<Vec<HomeBlock>, IpcError> {
    let existing = {
        let mut conn = db.reader.acquire().await?;
        list_on_conn(&mut conn, mode).await?
    };
    if !existing.is_empty() {
        return Ok(existing);
    }
    let seeded = default_blocks(mode);
    db.write(Priority::User, {
        let seeded = seeded.clone();
        move |conn| Box::pin(async move { put_blocks(conn, &seeded).await })
    })
    .await?;
    Ok(seeded)
}

pub async fn get_block(db: &Db, mode: Mode, block_id: &str) -> Result<HomeBlock, IpcError> {
    let mut conn = db.reader.acquire().await?;
    let row = sqlx::query(
        "SELECT id, mode, position, type, config FROM home_blocks WHERE id = ? AND mode = ?",
    )
    .bind(block_id)
    .bind(mode.as_str())
    .fetch_optional(&mut *conn)
    .await?;
    let Some(row) = row else {
        return Err(IpcError::new(
            "not_found",
            format!("home block `{block_id}` not found"),
        ));
    };
    parse_block_row(&row)
}

pub async fn save_layout(
    db: &Db,
    mode: Mode,
    blocks: Vec<HomeBlock>,
) -> Result<Vec<HomeBlock>, IpcError> {
    // Normalize positions and mode; keep caller ids/types/config.
    let mut normalized = Vec::with_capacity(blocks.len());
    let mut hero_count = 0usize;
    for (i, mut b) in blocks.into_iter().enumerate() {
        if b.type_ == HomeBlockType::Hero {
            hero_count += 1;
            if hero_count > 1 {
                return Err(IpcError::new(
                    "invalid_args",
                    "home can only have one hero block",
                ));
            }
            b.config.layout = HomeLayout::Hero;
        }
        if b.type_.is_widget() {
            b.config.layout = HomeLayout::Widget;
        }
        if b.config
            .note
            .as_ref()
            .is_some_and(|note| note.chars().count() > NOTE_MAX)
        {
            return Err(IpcError::new("invalid_args", "home note is too long"));
        }
        if b.config.limit == 0 || b.config.limit > 24 {
            return Err(IpcError::new(
                "invalid_args",
                "home block limit must be 1–24",
            ));
        }
        b.mode = mode;
        b.position = i as i64;
        if b.id.trim().is_empty() {
            b.id = uuid::Uuid::new_v4().to_string();
        }
        normalized.push(b);
    }

    // Rows are updated in place: deleting them would take every source's last answer along (`home_cache` cascades).
    let before = {
        let mut conn = db.reader.acquire().await?;
        list_on_conn(&mut conn, mode).await?
    };
    let gone: Vec<String> = before
        .iter()
        .filter(|old| !normalized.iter().any(|b| b.id == old.id))
        .map(|old| old.id.clone())
        .collect();
    let asks_anew: Vec<String> = before
        .iter()
        .filter(|old| {
            normalized.iter().any(|b| {
                b.id == old.id && (b.type_ != old.type_ || !b.config.asks_same_as(&old.config))
            })
        })
        .map(|old| old.id.clone())
        .collect();

    db.write(Priority::User, {
        let mode_s = mode.as_str();
        let normalized = normalized.clone();
        move |conn| {
            Box::pin(async move {
                db::shift_home_positions(conn, mode_s).await?;
                for id in &gone {
                    sqlx::query("DELETE FROM home_blocks WHERE id = ?")
                        .bind(id)
                        .execute(&mut *conn)
                        .await?;
                }
                for id in &asks_anew {
                    sqlx::query("DELETE FROM home_cache WHERE block_id = ?")
                        .bind(id)
                        .execute(&mut *conn)
                        .await?;
                }
                put_blocks(conn, &normalized).await?;
                // A save that ran in between may have left a row this layout does not know.
                sqlx::query("DELETE FROM home_blocks WHERE mode = ? AND position >= 1000000")
                    .bind(mode_s)
                    .execute(&mut *conn)
                    .await?;
                Ok(())
            })
        }
    })
    .await?;
    Ok(normalized)
}

pub async fn reset_layout(db: &Db, mode: Mode) -> Result<Vec<HomeBlock>, IpcError> {
    let seeded = default_blocks(mode);
    db.write(Priority::User, {
        let mode_s = mode.as_str();
        let seeded = seeded.clone();
        move |conn| {
            Box::pin(async move {
                sqlx::query("DELETE FROM home_blocks WHERE mode = ?")
                    .bind(mode_s)
                    .execute(&mut *conn)
                    .await?;
                put_blocks(conn, &seeded).await
            })
        }
    })
    .await?;
    Ok(seeded)
}

pub async fn cache_get(db: &Db, block_id: &str) -> Result<Option<(i64, i64, Section)>, IpcError> {
    let mut conn = db.reader.acquire().await?;
    let row =
        sqlx::query("SELECT fetched_at, expires_at, payload FROM home_cache WHERE block_id = ?")
            .bind(block_id)
            .fetch_optional(&mut *conn)
            .await?;
    let Some(row) = row else {
        return Ok(None);
    };
    let fetched_at: i64 = row.try_get("fetched_at")?;
    let expires_at: i64 = row.try_get("expires_at")?;
    let payload_s: String = row.try_get("payload")?;
    let payload: Section = serde_json::from_str(&payload_s)
        .map_err(|e| IpcError::new("db", format!("bad home cache: {e}")))?;
    Ok(Some((fetched_at, expires_at, payload)))
}

pub async fn cache_put(
    db: &Db,
    block_id: &str,
    fetched_at: i64,
    expires_at: i64,
    payload: &Section,
) -> Result<(), IpcError> {
    let payload_s =
        serde_json::to_string(payload).map_err(|e| IpcError::new("db", e.to_string()))?;
    let block_id = block_id.to_string();
    db.execute(
        Priority::Background,
        sqlx::query(
            "INSERT INTO home_cache (block_id, fetched_at, expires_at, payload) \
                 VALUES (?, ?, ?, ?) \
                 ON CONFLICT(block_id) DO UPDATE SET \
                   fetched_at = excluded.fetched_at, \
                   expires_at = excluded.expires_at, \
                   payload = excluded.payload",
        )
        .bind(block_id)
        .bind(fetched_at)
        .bind(expires_at)
        .bind(payload_s),
    )
    .await?;
    Ok(())
}
