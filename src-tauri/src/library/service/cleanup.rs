//! Follows the cleanup rules, now and then.

use std::time::Duration;

use tauri::{AppHandle, Manager};

use super::Library;
use crate::db::Db;
use crate::error::IpcError;
use crate::library::{cleanup, emit_changed};
use crate::player::Players;
use crate::player::watch::Watching;
use crate::quiet;
use crate::reader::sitting::Reading;
use crate::settings::Mode;

/// Not while the app starts.
const FIRST: Duration = Duration::from_secs(10 * 60);
const EVERY: Duration = Duration::from_secs(60 * 60);
/// After a rule changed: there is time to take it back.
const SOON: Duration = Duration::from_secs(2 * 60);

impl Library {
    pub(super) async fn keep_clean(&self, app: &AppHandle, db: &Db) {
        let mut wait = FIRST;
        loop {
            // Each change starts the time again.
            while tokio::time::timeout(wait, self.0.cleanup_due.notified())
                .await
                .is_ok()
            {
                wait = SOON;
            }
            wait = EVERY;
            quiet::over().await;
            for mode in [Mode::Anime, Mode::Manga] {
                if let Err(e) = self.clean(app, db, mode).await {
                    tracing::warn!(error = %e.message, "the cleanup rules were not followed");
                }
            }
        }
    }

    async fn clean(&self, app: &AppHandle, db: &Db, mode: Mode) -> Result<(), IpcError> {
        for files in cleanup::due(db, mode).await? {
            // What plays now can be the one that was just finished, here or in the user's player, and so can what is
            // open in the reader.
            if app.state::<Watching>().is_playing()
                || app.state::<Players>().is_open()
                || app.state::<Reading>().is_open()
            {
                return Ok(());
            }
            let ids: Vec<i64> = files.iter().map(|file| file.id).collect();
            let series = files[0].series_id;
            match self.bin_files(app, db, &ids).await {
                Ok(_) => {
                    tracing::info!(series, files = files.len(), "cleaned up what was watched");
                }
                // A drive that is away, or a file that is open: the others still go, and this one later.
                Err(e) => {
                    tracing::warn!(error = %e.message, "files of a series were not cleaned up");
                }
            }
            // Also after a refusal: the ones that did go are written down.
            cleanup::went(db, files).await?;
            emit_changed(app, mode, &[series]);
        }
        Ok(())
    }

    /// `cleanup_set`.
    pub async fn put_cleanup(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        scope: cleanup::Scope,
        rule: Option<cleanup::Rule>,
    ) -> Result<(), IpcError> {
        cleanup::put(db, mode, scope, rule).await?;
        self.0.cleanup_due.notify_one();
        emit_changed(app, mode, &[]);
        Ok(())
    }
}
