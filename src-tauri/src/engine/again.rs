//! A finished torrent that downloads again, and only some files: the ones it lost (*Get it back*, F60,
//! `docs/reference/library.md` §6.12-6), or ones the user left out before and ticks now (F82).
//!
//! It goes back to the session as a normal download of those files, into quarantine. It never opens the files that are
//! in the library: the pieces a new file shares with a neighbour arrive again with it, and what they hold of the
//! neighbour is thrown away.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

use super::types::{AddSource, Torrent, TorrentMetadata, TorrentState};
use super::{
    TorrentEngine, WAITING_SPACE, arriving, disk, net, persist, placed_kind, qb, readd_source,
};
use crate::db::Db;
use crate::error::IpcError;
use crate::safety::{self, TrustFlags};
use crate::settings::{Mode, SafetyLevel, SettingsStore, Storage};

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
    level: SafetyLevel,
}

impl Rules {
    async fn load(app: Option<&AppHandle>) -> Result<Self, IpcError> {
        let Some(app) = app else {
            // As in `add`.
            return Ok(Self {
                storage: Storage {
                    reserve_gb: 5,
                    ..Storage::default()
                },
                block_start: true,
                level: SafetyLevel::Balanced,
            });
        };
        let store = app
            .try_state::<SettingsStore>()
            .ok_or_else(|| IpcError::new("settings_io", "settings are not loaded"))?;
        let settings = store.get().await?;
        Ok(Self {
            storage: settings.storage.clone(),
            block_start: settings.downloads.guard_block_start,
            level: settings.safety.level,
        })
    }
}

fn busy() -> IpcError {
    IpcError::new(
        "restore_busy",
        "this download is being checked or started right now",
    )
}

/// It has everything it was asked for, and passed the Safety Check.
fn is_done(torrent: &Torrent) -> bool {
    torrent.completed_at.is_some()
        && matches!(
            torrent.state,
            TorrentState::Completed | TorrentState::Seeding | TorrentState::Paused
        )
}

/// The files the Safety Check keeps out by their name and size. As in `add`: ticking one does not let it in.
pub(super) fn refused(torrent: &Torrent, mode: Mode, level: SafetyLevel) -> Vec<u32> {
    let mut meta = TorrentMetadata {
        infohash: torrent.infohash.clone(),
        name: torrent.name.clone(),
        total_bytes: 0,
        files: torrent.files.clone(),
        private: false,
    };
    for file in &mut meta.files {
        file.selected = true;
    }
    let report = safety::evaluate(&meta, mode, level, TrustFlags::default());
    let out = report.files.iter().filter(|file| !file.selected);
    out.map(|file| file.index).collect()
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

    /// The files this download brought already.
    pub(super) async fn files_here(
        &self,
        db: &Db,
        torrent: &Torrent,
    ) -> Result<Vec<u32>, IpcError> {
        // An import stays where qBittorrent had it, and the library may not know it. Nor does it know which images went
        // into a CBZ.
        let unknown = is_done(torrent)
            && (!Path::new(&torrent.save_path).starts_with(&self.app_data)
                || persist::is_packed(db, torrent.id).await?);
        if unknown {
            let chosen = torrent.files.iter().filter(|file| file.selected);
            return Ok(chosen.map(|file| file.index).collect());
        }
        persist::files_here(db, torrent.id).await
    }

    /// The user ticked other files of a download (F82). One that is done goes on with the new ones; what it brought
    /// stays as it is. When it has nothing left to bring, it is done again.
    pub async fn choose_files(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        id: i64,
        selected: Vec<usize>,
    ) -> Result<Torrent, IpcError> {
        let torrent = persist::get(db, id).await?;
        if torrent.state == TorrentState::Scanning {
            return Err(busy());
        }
        let level = Rules::load(app).await?.level;
        let refused = refused(&torrent, persist::torrent_mode(db, id).await?, level);
        let here = self.files_here(db, &torrent).await?;
        let mut chosen: Vec<u32> = torrent
            .files
            .iter()
            .filter(|file| selected.contains(&(file.index as usize)))
            .filter(|file| file.selected || !refused.contains(&file.index))
            .map(|file| file.index)
            .collect();
        let in_place = !Path::new(&torrent.save_path).starts_with(&self.app_data);
        if is_done(&torrent) {
            chosen.retain(|index| !here.contains(index));
            if chosen.is_empty() {
                return Ok(torrent);
            }
            if in_place {
                chosen.extend(&here);
                chosen.sort_unstable();
            }
            let wanted = Wanted {
                torrent_id: id,
                files: chosen,
            };
            self.start_again(app, db, max_active, vec![wanted], in_place)
                .await?;
            return persist::get(db, id).await;
        }
        if !in_place {
            chosen.retain(|index| !here.contains(index));
        }
        if !chosen.is_empty() {
            let files = chosen.into_iter().map(|index| index as usize).collect();
            return self.set_files(app, db, id, files).await;
        }
        // With nothing left to fetch the session would call it finished.
        if here.is_empty() || !is_fetching(&torrent, &self.app_data) {
            return Ok(torrent);
        }
        self.call_off(app, db, max_active, id).await
    }

    /// The user does not want the other files after all: it is done with the ones that it has.
    async fn call_off(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        id: i64,
    ) -> Result<Torrent, IpcError> {
        {
            let _gate = self.gate.lock().await;
            let torrent = persist::get(db, id).await?;
            if !is_fetching(&torrent, &self.app_data) {
                return Err(busy());
            }
            self.forget_held(id).await;
            self.keep_sent(db, &torrent.infohash).await?;
            self.phases.set(id, arriving::Phase::Gone);
            let _ = self.backend.remove(&torrent.infohash, false).await;
            let quarantine = disk::quarantine_dir(&self.app_data, &torrent.infohash);
            let _ = tokio::fs::remove_dir_all(quarantine).await;
            persist::update_state(db, id, TorrentState::Completed, None).await?;
            persist::set_files_selected(db, id, &[]).await?;
            let bytes = persist::whole_again(db, id).await?.unwrap_or(0);
            persist::set_completed(db, id, bytes).await?;
            self.promote_locked(app, db, max_active).await?;
        }
        self.shared.load(db).await?;
        let settings = match app {
            Some(app) => net::load_settings(app).await,
            None => None,
        };
        let torrent = persist::get(db, id).await?;
        let downloads = settings.as_ref().map(|settings| &settings.downloads);
        self.start_seeding(db, &torrent, torrent.done_bytes, downloads)
            .await;
        let torrent = persist::get(db, id).await?;
        self.emit_event(app, &torrent, "state");
        Ok(torrent)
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
        self.start_again(app, db, max_active, wanted, false).await
    }

    /// `in_place`: next to what is there already, as an import from qBittorrent does. All the files it should have are
    /// in `wanted` then.
    async fn start_again(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        wanted: Vec<Wanted>,
        in_place: bool,
    ) -> Result<Vec<i64>, IpcError> {
        let rules = Rules::load(app).await?;
        let mut needed = 0;
        for one in &wanted {
            let files = persist::files_for(db, one.torrent_id).await?;
            needed += files
                .iter()
                .filter(|file| one.files.contains(&file.index) && !(in_place && file.selected))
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
                .fetch_one(app, db, max_active, one, &rules, waiting_space, in_place)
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

    #[allow(clippy::too_many_arguments)]
    async fn fetch_one(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        wanted: Wanted,
        rules: &Rules,
        waiting_space: bool,
        in_place: bool,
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
        let folder = if in_place {
            PathBuf::from(&now.save_path)
        } else {
            disk::quarantine_dir(&self.app_data, &now.infohash)
        };
        let (before, source) = {
            let _gate = self.gate.lock().await;
            let before = persist::get(db, id).await?;
            if self.is_fetching(&before) {
                return Err(busy());
            }
            let magnet = persist::magnet(db, id).await?;
            let source =
                readd_source(&self.app_data, &before.infohash, magnet).ok_or_else(|| {
                    IpcError::new("not_found", "the torrent of this file is not here any more")
                })?;
            self.forget_held(id).await;
            self.keep_sent(db, &before.infohash).await?;
            let _ = self.backend.remove(&before.infohash, false).await;
            self.phases.begin_again(id);
            self.watchable.lock().remove(&id);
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

    /// True when deleting this download with its files must leave the library alone: it only fetches what was lost or
    /// left out, and the files next to it were there before.
    pub(super) async fn only_fetches_lost(
        &self,
        db: &Db,
        torrent: &Torrent,
    ) -> Result<bool, IpcError> {
        let stopped = matches!(torrent.state, TorrentState::Scanning | TorrentState::Error);
        // What an import downloads lands next to what it has.
        let apart = Path::new(&torrent.save_path).starts_with(&self.app_data);
        Ok(apart && is_fetching(torrent, &self.app_data)
            || stopped && persist::was_fetching_lost(db, torrent.id).await?)
    }
}
