//! *Get it back* (F60, `docs/reference/library.md` §6.12-6): fetches files of a finished torrent once more, and only
//! those.
//!
//! The torrent goes back to the session as a normal download of the lost files, into quarantine. It never opens the
//! files that are still in the library: the pieces a lost file shares with a neighbour arrive again with it, and what
//! they hold of the neighbour is thrown away.

use std::path::Path;

use tauri::{AppHandle, Manager};

use super::types::{AddSource, Torrent, TorrentState};
use super::{TorrentEngine, WAITING_SPACE, disk, persist, placed_kind, qb, readd_source};
use crate::db::Db;
use crate::error::IpcError;
use crate::settings::{SettingsStore, Storage};

/// Files of one torrent, by their place in it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Wanted {
    pub torrent_id: i64,
    pub files: Vec<u32>,
}

/// What Settings say about a download that is about to start.
struct Rules {
    storage: Storage,
    block_start: bool,
}

/// It is on its way with a part of its files, or waits for that.
fn is_fetching(torrent: &Torrent, app_data: &Path) -> bool {
    match torrent.state {
        TorrentState::Downloading | TorrentState::Queued => true,
        // An import from qBittorrent can be paused and whole. That one is somewhere else.
        TorrentState::Paused => {
            torrent.completed_at.is_none() && Path::new(&torrent.save_path).starts_with(app_data)
        }
        _ => false,
    }
}

impl TorrentEngine {
    /// True when a torrent can be added again: Enten has its file, or its magnet.
    pub fn can_readd(&self, infohash: &str, magnet: Option<String>) -> bool {
        readd_source(&self.app_data, infohash, magnet).is_some()
    }

    /// A torrent of the list, with its magnet.
    pub async fn torrent(
        &self,
        db: &Db,
        id: i64,
    ) -> Result<Option<(Torrent, Option<String>)>, IpcError> {
        match persist::get(db, id).await {
            Ok(torrent) => Ok(Some((torrent, persist::magnet(db, id).await?))),
            Err(e) if e.code == "not_found" => Ok(None),
            Err(e) => Err(e),
        }
    }

    /// True while this torrent downloads or waits to. What it still has to bring is not lost.
    pub fn is_fetching(&self, torrent: &Torrent) -> bool {
        is_fetching(torrent, &self.app_data)
            || matches!(
                torrent.state,
                TorrentState::Metadata | TorrentState::Scanning
            )
    }

    /// Starts all of these, or says why nothing can start. Answers with the torrents that did start: one that could
    /// not is as it was before.
    pub async fn fetch_again(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        wanted: Vec<Wanted>,
    ) -> Result<Vec<i64>, IpcError> {
        let rules = match app {
            Some(app) => {
                let store = app
                    .try_state::<SettingsStore>()
                    .ok_or_else(|| IpcError::new("settings_io", "settings are not loaded"))?;
                let settings = store.get().await?;
                Rules {
                    storage: settings.storage.clone(),
                    block_start: settings.downloads.guard_block_start,
                }
            }
            // As in `add`.
            None => Rules {
                storage: Storage {
                    reserve_gb: 5,
                    ..Storage::default()
                },
                block_start: true,
            },
        };
        let mut needed = 0;
        for one in &wanted {
            let files = persist::files_for(db, one.torrent_id).await?;
            needed += files
                .iter()
                .filter(|file| one.files.contains(&file.index))
                .map(|file| file.size_bytes)
                .sum::<i64>();
        }
        let waiting_space = match disk::check_space(&self.app_data, needed, &rules.storage) {
            Ok(()) => false,
            Err(e) if e.code == "disk_reserve" && !rules.storage.preflight => true,
            Err(e) => return Err(e),
        };

        let mut started = Vec::new();
        let mut refused = None;
        for one in wanted {
            let id = one.torrent_id;
            match self
                .fetch_one(app, db, max_active, one, &rules, waiting_space)
                .await
            {
                Ok(()) => started.push(id),
                Err(e) => {
                    tracing::warn!(id, error = %e.message, "getting lost files back failed");
                    refused.get_or_insert(e);
                }
            }
        }
        match refused {
            Some(e) if started.is_empty() => Err(e),
            _ => Ok(started),
        }
    }

    async fn fetch_one(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        wanted: Wanted,
        rules: &Rules,
        waiting_space: bool,
    ) -> Result<(), IpcError> {
        let id = wanted.torrent_id;
        let now = persist::get(db, id).await?;
        if is_fetching(&now, &self.app_data) {
            // Some of its files are on their way already: these join them.
            let mut files: Vec<usize> = now
                .files
                .iter()
                .filter(|file| file.selected || wanted.files.contains(&file.index))
                .map(|file| file.index as usize)
                .collect();
            files.sort_unstable();
            self.set_files(app, db, id, files).await?;
            if now.state == TorrentState::Paused {
                self.resume(app, db, max_active, id).await?;
            }
            return Ok(());
        }
        let folder = disk::quarantine_dir(&self.app_data, &now.infohash);
        let (before, source) = {
            let _gate = self.gate.lock().await;
            let before = persist::get(db, id).await?;
            if self.is_fetching(&before) {
                return Err(IpcError::new(
                    "restore_busy",
                    "this download is being checked or started right now",
                ));
            }
            let magnet = persist::magnet(db, id).await?;
            let source =
                readd_source(&self.app_data, &before.infohash, magnet).ok_or_else(|| {
                    IpcError::new("not_found", "the torrent of this file is not here any more")
                })?;
            self.forget_held(id).await;
            self.keep_sent(db, &before.infohash).await?;
            let _ = self.backend.remove(&before.infohash, false).await;
            let starts = !waiting_space
                && !self.start_is_held(rules.block_start).await
                && persist::count_active(db).await? < max_active;
            let (state, pos) = if starts {
                (TorrentState::Downloading, None)
            } else {
                (
                    TorrentState::Queued,
                    Some(persist::next_queue_pos(db).await?),
                )
            };
            let error = waiting_space.then_some(WAITING_SPACE);
            persist::fetch_again(db, id, &wanted.files, &folder, state, pos, error).await?;
            (before, source)
        };
        // From here on the session must not read this torrent from the library.
        self.shared.load(db).await?;
        self.emit_event(app, &persist::get(db, id).await?, "state");

        if matches!(source, AddSource::TorrentFile(_)) {
            let joined = self.join_again(app, db, max_active, id, &source, rules.block_start);
            if let Err(e) = joined.await {
                let _ = self.backend.remove(&before.infohash, false).await;
                persist::put_back(db, &before).await?;
                self.shared.load(db).await?;
                self.emit_event(app, &persist::get(db, id).await?, "state");
                return Err(e);
            }
            return Ok(());
        }
        // A magnet asks its peers for the list of files first, and that can take more than a minute.
        let (engine, app, db) = (self.clone(), app.cloned(), db.clone());
        let block_start = rules.block_start;
        tauri::async_runtime::spawn(async move {
            let app = app.as_ref();
            if let Err(e) = engine
                .join_again(app, &db, max_active, id, &source, block_start)
                .await
            {
                tracing::warn!(id, error = %e.message, "getting lost files back failed");
                let failed = persist::update_state(&db, id, TorrentState::Error, Some(e.message));
                let _ = failed.await;
                if let Ok(row) = persist::get(&db, id).await {
                    engine.emit_event(app, &row, "error");
                }
            }
        });
        Ok(())
    }

    async fn join_again(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        id: i64,
        source: &AddSource,
        block_start: bool,
    ) -> Result<(), IpcError> {
        let row = persist::get(db, id).await?;
        let torrent = self
            .rejoin(app, db, max_active, source, &row, block_start)
            .await?;
        if matches!(source, AddSource::Magnet(_))
            && let Some(bytes) = self.backend.torrent_file(&row.infohash)
            && let Err(e) = qb::store_torrent_bytes(&self.app_data, &row.infohash, &bytes)
        {
            tracing::warn!(id, error = %e.message, "could not keep the torrent file of a magnet");
        }
        self.emit_event(app, &torrent, placed_kind(&torrent));
        Ok(())
    }

    /// True when deleting this download with its files must leave the library alone: it only fetches again what was
    /// lost, and the files next to it were there before.
    pub(super) async fn only_fetches_lost(
        &self,
        db: &Db,
        torrent: &Torrent,
    ) -> Result<bool, IpcError> {
        let stopped = matches!(torrent.state, TorrentState::Scanning | TorrentState::Error);
        Ok(is_fetching(torrent, &self.app_data)
            || stopped && persist::was_fetching_lost(db, torrent.id).await?)
    }
}
