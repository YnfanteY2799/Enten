//! `series_merge`, `series_split` and `series_part_undo`.

use tauri::{AppHandle, Manager};

use super::Library;
use crate::db::Db;
use crate::error::IpcError;
use crate::library::merging::{self, Parted};
use crate::library::{edit, emit_changed};
use crate::series::SeriesMatcher;
use crate::settings::Mode;
use crate::sources::SourceEngine;
use crate::trackers::SeriesRef;

/// The numbers *Split* moves: the first and the last one, and the number the first gets there.
#[derive(Debug, Clone, Copy)]
pub struct Range {
    pub first: i64,
    pub last: Option<i64>,
    pub start: Option<i64>,
}

impl Library {
    /// `part` goes on inside `series_id`.
    pub async fn merge(
        &self,
        app: &AppHandle,
        db: &Db,
        series_id: i64,
        part: &SeriesRef,
        start: Option<i64>,
    ) -> Result<Parted, IpcError> {
        let (mode, other) = known(app, db, series_id, part).await?;
        let done = merging::merge(db, series_id, other, start).await?;
        emit_changed(app, mode, &[series_id, other]);
        Ok(done)
    }

    /// A range of the numbers of `series_id` is `part`.
    pub async fn split(
        &self,
        app: &AppHandle,
        db: &Db,
        series_id: i64,
        part: &SeriesRef,
        range: Range,
    ) -> Result<Parted, IpcError> {
        let (mode, other) = known(app, db, series_id, part).await?;
        let numbers = (range.first, range.last);
        let done = merging::split(db, series_id, other, numbers, range.start).await?;
        emit_changed(app, mode, &[series_id, other]);
        Ok(done)
    }

    pub async fn undo_part(
        &self,
        app: &AppHandle,
        db: &Db,
        part_id: i64,
    ) -> Result<Parted, IpcError> {
        let done = merging::undo(db, part_id).await?;
        let mode = edit::mode_of(db, done.series_id).await?;
        emit_changed(app, mode, &[]);
        Ok(done)
    }
}

/// The mode of a series, and the series of a tracker's entry, which is stored when it is new.
async fn known(
    app: &AppHandle,
    db: &Db,
    series_id: i64,
    part: &SeriesRef,
) -> Result<(Mode, i64), IpcError> {
    let mode = edit::mode_of(db, series_id).await?;
    let client = app.state::<SourceEngine>().http().client();
    let matcher = app.state::<SeriesMatcher>();
    let other = matcher.adopt(db, Some(&client), mode, part).await?;
    Ok((mode, other))
}
