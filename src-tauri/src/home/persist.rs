use sqlx::{Row, SqliteConnection};

use super::types::{CachedPayload, HomeBlock, HomeBlockConfig, HomeBlockType, HomeLayout};
use crate::db::{self, Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

fn db_err(e: sqlx::Error) -> IpcError {
    IpcError::new("db", e.to_string())
}

fn mode_str(mode: Mode) -> &'static str {
    match mode {
        Mode::Anime => "anime",
        Mode::Manga => "manga",
    }
}

fn parse_mode(s: &str) -> Result<Mode, IpcError> {
    match s {
        "anime" => Ok(Mode::Anime),
        "manga" => Ok(Mode::Manga),
        other => Err(IpcError::new("db", format!("bad home mode `{other}`"))),
    }
}

fn parse_block_row(row: &sqlx::sqlite::SqliteRow) -> Result<HomeBlock, IpcError> {
    let type_s: String = row.try_get("type").map_err(db_err)?;
    let type_ = HomeBlockType::parse(&type_s)
        .ok_or_else(|| IpcError::new("db", format!("bad home block type `{type_s}`")))?;
    let config_s: String = row.try_get("config").map_err(db_err)?;
    let config: HomeBlockConfig = serde_json::from_str(&config_s)
        .map_err(|e| IpcError::new("db", format!("bad home block config: {e}")))?;
    Ok(HomeBlock {
        id: row.try_get("id").map_err(db_err)?,
        mode: parse_mode(row.try_get::<String, _>("mode").map_err(db_err)?.as_str())?,
        position: row.try_get("position").map_err(db_err)?,
        type_,
        config,
    })
}

async fn list_on_conn(conn: &mut SqliteConnection, mode: Mode) -> Result<Vec<HomeBlock>, IpcError> {
    let rows = sqlx::query(
        "SELECT id, mode, position, type, config FROM home_blocks WHERE mode = ? ORDER BY position ASC",
    )
    .bind(mode_str(mode))
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;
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

async fn insert_blocks(conn: &mut SqliteConnection, blocks: &[HomeBlock]) -> Result<(), IpcError> {
    for b in blocks {
        let config =
            serde_json::to_string(&b.config).map_err(|e| IpcError::new("db", e.to_string()))?;
        sqlx::query(
            "INSERT INTO home_blocks (id, mode, position, type, config) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(&b.id)
        .bind(mode_str(b.mode))
        .bind(b.position)
        .bind(b.type_.as_str())
        .bind(config)
        .execute(&mut *conn)
        .await
        .map_err(db_err)?;
    }
    Ok(())
}

/// Returns the layout for `mode`, seeding the local five when the board is empty.
pub async fn list_blocks(db: &Db, mode: Mode) -> Result<Vec<HomeBlock>, IpcError> {
    let existing = {
        let mut conn = db.reader.acquire().await.map_err(db_err)?;
        list_on_conn(&mut conn, mode).await?
    };
    if !existing.is_empty() {
        return Ok(existing);
    }
    let seeded = default_blocks(mode);
    db.write(Priority::User, {
        let seeded = seeded.clone();
        move |conn| {
            Box::pin(async move {
                insert_blocks(conn, &seeded)
                    .await
                    .map_err(|e| sqlx::Error::Protocol(e.message.into()))?;
                Ok(())
            })
        }
    })
    .await
    .map_err(db_err)?;
    Ok(seeded)
}

pub async fn get_block(db: &Db, mode: Mode, block_id: &str) -> Result<HomeBlock, IpcError> {
    let mut conn = db.reader.acquire().await.map_err(db_err)?;
    let row = sqlx::query(
        "SELECT id, mode, position, type, config FROM home_blocks WHERE id = ? AND mode = ?",
    )
    .bind(block_id)
    .bind(mode_str(mode))
    .fetch_optional(&mut *conn)
    .await
    .map_err(db_err)?;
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

    db.write(Priority::User, {
        let mode_s = mode_str(mode).to_string();
        let normalized = normalized.clone();
        move |conn| {
            Box::pin(async move {
                db::shift_home_positions(conn, &mode_s)
                    .await
                    .map_err(|e| sqlx::Error::Protocol(e.to_string().into()))?;
                sqlx::query("DELETE FROM home_blocks WHERE mode = ?")
                    .bind(&mode_s)
                    .execute(&mut *conn)
                    .await?;
                for b in &normalized {
                    let config = serde_json::to_string(&b.config)
                        .map_err(|e| sqlx::Error::Protocol(e.to_string().into()))?;
                    sqlx::query(
                        "INSERT INTO home_blocks (id, mode, position, type, config) VALUES (?, ?, ?, ?, ?)",
                    )
                    .bind(&b.id)
                    .bind(&mode_s)
                    .bind(b.position)
                    .bind(b.type_.as_str())
                    .bind(config)
                    .execute(&mut *conn)
                    .await?;
                }
                Ok(())
            })
        }
    })
    .await
    .map_err(db_err)?;
    Ok(normalized)
}

pub async fn reset_layout(db: &Db, mode: Mode) -> Result<Vec<HomeBlock>, IpcError> {
    let seeded = default_blocks(mode);
    db.write(Priority::User, {
        let mode_s = mode_str(mode).to_string();
        let seeded = seeded.clone();
        move |conn| {
            Box::pin(async move {
                sqlx::query("DELETE FROM home_blocks WHERE mode = ?")
                    .bind(&mode_s)
                    .execute(&mut *conn)
                    .await?;
                insert_blocks(conn, &seeded)
                    .await
                    .map_err(|e| sqlx::Error::Protocol(e.message.into()))?;
                Ok(())
            })
        }
    })
    .await
    .map_err(db_err)?;
    Ok(seeded)
}

pub async fn cache_get(
    db: &Db,
    block_id: &str,
) -> Result<Option<(i64, i64, CachedPayload)>, IpcError> {
    let mut conn = db.reader.acquire().await.map_err(db_err)?;
    let row =
        sqlx::query("SELECT fetched_at, expires_at, payload FROM home_cache WHERE block_id = ?")
            .bind(block_id)
            .fetch_optional(&mut *conn)
            .await
            .map_err(db_err)?;
    let Some(row) = row else {
        return Ok(None);
    };
    let fetched_at: i64 = row.try_get("fetched_at").map_err(db_err)?;
    let expires_at: i64 = row.try_get("expires_at").map_err(db_err)?;
    let payload_s: String = row.try_get("payload").map_err(db_err)?;
    let payload: CachedPayload = serde_json::from_str(&payload_s)
        .map_err(|e| IpcError::new("db", format!("bad home cache: {e}")))?;
    Ok(Some((fetched_at, expires_at, payload)))
}

pub async fn cache_put(
    db: &Db,
    block_id: &str,
    fetched_at: i64,
    expires_at: i64,
    payload: &CachedPayload,
) -> Result<(), IpcError> {
    let payload_s =
        serde_json::to_string(payload).map_err(|e| IpcError::new("db", e.to_string()))?;
    let block_id = block_id.to_string();
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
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
            .bind(payload_s)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)?;
    Ok(())
}
