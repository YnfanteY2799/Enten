//! Configurable Home (F32) and its section builder (F68): per-mode board of blocks and what fills them.

mod data;
mod days;
mod missing;
mod persist;
mod shelf;
mod tonight;
mod types;

pub(crate) use data::day_bounds;
pub(crate) use days::slots;
pub use tonight::TonightPick;
pub use types::{HomeBlock, HomeBlockPayload, HomeBuilder};

use crate::db::Db;
use crate::error::IpcError;
use crate::settings::Mode;
use crate::sources::SourceEngine;

/// What Home may show.
#[derive(Debug, Clone, Copy)]
pub struct Allowed {
    /// `security.hide18`: no adult series, and nothing from an 18+ source.
    pub hide18: bool,
    /// `home.continueFrames`.
    pub frames: bool,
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
    sources: &SourceEngine,
    allowed: Allowed,
) -> Result<HomeBlockPayload, IpcError> {
    data::block_data(db, mode, &block_id, refresh, sources, allowed).await
}

pub async fn builder(db: &Db, mode: Mode, allowed: Allowed) -> Result<HomeBuilder, IpcError> {
    data::builder(db, mode, allowed).await
}

/// F161: what fits half an hour, an evening and a long night.
pub async fn tonight(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<TonightPick>, IpcError> {
    tonight::tonight(db, mode, hide18).await
}
