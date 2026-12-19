//! Configurable Home (F32): per-mode board of blocks + cached payloads.

mod data;
mod persist;
mod types;

pub use types::{HomeBlock, HomeBlockPayload};

use crate::db::Db;
use crate::error::IpcError;
use crate::settings::Mode;

pub async fn list_blocks(db: &Db, mode: Mode) -> Result<Vec<HomeBlock>, IpcError> {
    persist::list_blocks(db, mode).await
}

pub async fn save_layout(
    db: &Db,
    mode: Mode,
    blocks: Vec<HomeBlock>,
) -> Result<Vec<HomeBlock>, IpcError> {
    persist::save_layout(db, mode, blocks).await
}

pub async fn reset_layout(db: &Db, mode: Mode) -> Result<Vec<HomeBlock>, IpcError> {
    persist::reset_layout(db, mode).await
}

pub async fn block_data(
    db: &Db,
    mode: Mode,
    block_id: String,
    refresh: bool,
) -> Result<HomeBlockPayload, IpcError> {
    data::block_data(db, mode, &block_id, refresh).await
}
