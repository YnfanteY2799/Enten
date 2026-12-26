//! Configurable Home (F32) and its section builder (F68): per-mode board of blocks and what fills them.

mod data;
mod days;
mod missing;
mod persist;
mod shelf;
mod types;

pub use types::{HomeBlock, HomeBlockPayload, HomeBuilder};

use crate::db::Db;
use crate::error::IpcError;
use crate::settings::Mode;
use crate::sources::SourceEngine;

/// What *Latest from a source* needs to ask one.
pub struct HomeSources<'a> {
    pub engine: &'a SourceEngine,
    /// `security.hide18`: an 18+ source shows nothing on Home either.
    pub hide18: bool,
}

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
    sources: HomeSources<'_>,
) -> Result<HomeBlockPayload, IpcError> {
    data::block_data(db, mode, &block_id, refresh, &sources).await
}

pub async fn builder(db: &Db, mode: Mode) -> Result<HomeBuilder, IpcError> {
    data::builder(db, mode).await
}
