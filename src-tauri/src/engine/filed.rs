//! What happens to a torrent once its download is done: its files go to the library, and it is shared from there
//! when the user wants that (D-76). *Share* for a single library file is here too (D-78).

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::AppHandle;

use super::types::{AddSource, SeedUntil, Torrent, TorrentMetadata, TorrentState, TransferOptions};
use super::{TorrentEngine, disk, net, persist, qb};
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::library::{self, Filed, From, Incoming, Release};
use crate::settings::{Downloads, Mode};

/// `share_create`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareLink {
    pub magnet: String,
    pub torrent_id: i64,
    pub kind: ShareKind,
    /// *All of it*: how many files are not in it, because they came from a private tracker.
    pub left_out: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ShareKind {
    /// The torrent the file came from. Others may be sharing it too.
    Original,
    /// Made now. Nobody else has it yet.
    New,
}

impl TorrentEngine {
    /// Moves what a torrent brought from `folder` into the library. `partly` is for folders that may have lost files
    /// already; otherwise a missing file is an error.
    pub(super) async fn file_torrent(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        torrent: &Torrent,
        folder: &Path,
        partly: bool,
    ) -> Result<Filed, IpcError> {
        let settings = match app {
            Some(app) => net::load_settings(app).await,
            None => None,
        };
        let rows = persist::placed_files(db, torrent.id).await?;
        let files = torrent
            .files
            .iter()
            .filter(|file| file.selected)
            .filter_map(|file| {
                let row = rows.iter().find(|row| row.index == file.index)?;
                (!partly || row.known || folder.join(&file.path).is_file()).then(|| Incoming {
                    path: file.path.clone(),
                    torrent_file_id: Some(row.id),
                })
            })
            .collect();
        let release = Release {
            mode: persist::torrent_mode(db, torrent.id).await?,
            name: &torrent.name,
            from: From::Torrent(torrent.id),
            folder,
            files,
            // Others need the images as they were.
            pack: !partly
                && settings.is_some_and(|settings| {
                    settings.library.pack_cbz
                        && !Self::wants_share(torrent, Some(&settings.downloads))
                }),
        };
        let series = persist::series_id(db, torrent.id).await?;
        let _filing = self.filing.lock().await;
        let filed = library::file_release(app, db, &self.app_data, series, release).await;
        self.shared.load(db).await?;
        filed
    }

    /// Finds the series of torrents that came from qBittorrent. One that is not sure stays in Downloads only.
    pub(super) async fn match_imports(&self, app: &AppHandle, db: &Db, ids: Vec<i64>) {
        for id in ids {
            if let Err(e) = self.match_import(app, db, id).await {
                tracing::warn!(id, error = %e.message, "matching an imported torrent failed");
            }
        }
    }

    async fn match_import(&self, app: &AppHandle, db: &Db, id: i64) -> Result<(), IpcError> {
        let torrent = persist::get(db, id).await?;
        let mode = persist::torrent_mode(db, id).await?;
        let plays = |path: &str| library::mode_of_file(path) == Some(mode);
        if !torrent.files.iter().any(|file| plays(&file.path)) {
            return Ok(());
        }
        let files = torrent.files.iter().filter(|file| file.selected);
        let files: Vec<&str> = files.map(|file| file.path.as_str()).collect();
        let folder = Path::new(&torrent.save_path);
        let guess = library::guess(app, db, mode, &torrent.name, folder, &files);
        let Some(series) = guess.await? else {
            return Ok(());
        };
        persist::set_series(db, id, series).await?;
        // AniList took its time: the download may be done by now.
        let torrent = persist::get(db, id).await?;
        self.link_import(Some(app), db, &torrent).await?;
        Ok(())
    }

    /// Lists the files of an import in the library, where qBittorrent had them. Nothing while its series is not known,
    /// or while it still downloads: that comes back here when it is done.
    pub(super) async fn link_import(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        torrent: &Torrent,
    ) -> Result<Filed, IpcError> {
        let whole = match torrent.state {
            TorrentState::Completed | TorrentState::Seeding | TorrentState::Scanning => true,
            TorrentState::Paused => torrent
                .size_bytes
                .is_some_and(|size| size > 0 && torrent.done_bytes >= size),
            _ => false,
        };
        let Some(series) = persist::series_id(db, torrent.id).await?.filter(|_| whole) else {
            return Ok(Filed::default());
        };
        let rows = persist::placed_files(db, torrent.id).await?;
        let files = torrent
            .files
            .iter()
            .filter(|file| file.selected)
            .map(|file| Incoming {
                path: file.path.clone(),
                torrent_file_id: rows
                    .iter()
                    .find(|row| row.index == file.index)
                    .map(|row| row.id),
            })
            .collect();
        let release = Release {
            mode: persist::torrent_mode(db, torrent.id).await?,
            name: &torrent.name,
            from: From::Torrent(torrent.id),
            folder: Path::new(&torrent.save_path),
            files,
            pack: false,
        };
        let _filing = self.filing.lock().await;
        let linked = library::link_release(app, db, series, release).await?;
        self.shared.load(db).await?;
        Ok(linked)
    }

    /// The files the Safety Check still has to look at: the ones an earlier, interrupted try did not move yet.
    pub(super) async fn unfiled(
        &self,
        db: &Db,
        torrent: &Torrent,
        folder: &Path,
    ) -> Result<Vec<super::MetaFile>, IpcError> {
        let placed: HashSet<u32> = persist::placed_files(db, torrent.id)
            .await?
            .into_iter()
            .filter(|row| row.known)
            .map(|row| row.index)
            .collect();
        Ok(torrent
            .files
            .iter()
            .filter(|file| {
                file.selected
                    && (!placed.contains(&file.index) || folder.join(&file.path).is_file())
            })
            .cloned()
            .collect())
    }

    /// The quarantine folder is done with. What is left in it are bits of files the user did not want; a shared
    /// torrent needs them for the pieces they have in common with the ones it has.
    pub(super) fn keep_or_drop_leftovers(&self, infohash: &str, shares: bool) {
        let left = disk::quarantine_dir(&self.app_data, infohash);
        let rest = disk::rest_dir(&self.app_data, infohash);
        let kept = shares
            && rest
                .parent()
                .is_some_and(|parent| std::fs::create_dir_all(parent).is_ok())
            && std::fs::rename(&left, &rest).is_ok();
        if !kept {
            let _ = std::fs::remove_dir_all(&left);
        }
    }

    /// True when this torrent should be shared: its own answer, else the one in Settings.
    pub(super) fn wants_share(torrent: &Torrent, downloads: Option<&Downloads>) -> bool {
        torrent
            .options
            .share
            .unwrap_or_else(|| downloads.is_some_and(|downloads| downloads.share_when_done))
    }

    /// Ends the sharing of every finished torrent that should not be shared, after the switch or at start-up.
    pub(super) async fn stop_unwanted(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        downloads: &Downloads,
    ) -> Result<(), IpcError> {
        for torrent in persist::list(db, None).await? {
            if is_shared(&torrent) && !Self::wants_share(&torrent, Some(downloads)) {
                self.stop_sharing(app, db, torrent.id).await?;
            }
        }
        Ok(())
    }

    /// Takes a finished torrent out of the session. Its files stay where they are.
    pub(super) async fn stop_sharing(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        id: i64,
    ) -> Result<(), IpcError> {
        let _gate = self.gate.lock().await;
        self.stop_sharing_locked(app, db, id).await
    }

    /// Caller holds `gate`.
    async fn stop_sharing_locked(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        id: i64,
    ) -> Result<(), IpcError> {
        let torrent = persist::get(db, id).await?;
        if !is_shared(&torrent) {
            return Ok(());
        }
        self.forget_held(id).await;
        self.keep_sent(db, &torrent.infohash).await?;
        let _ = self.backend.remove(&torrent.infohash, false).await;
        persist::set_shared_no_more(db, id).await?;
        self.emit_event(app, &persist::get(db, id).await?, "completed");
        Ok(())
    }

    /// Held while files go into the library, or from one place in it to another.
    pub fn filing_lock(&self) -> &tokio::sync::Mutex<()> {
        &self.filing
    }

    /// After files of the library moved, or were lost: sharing reads them where they are now, and ends for a torrent
    /// that lost one. `lost` are ids of `files`.
    pub async fn library_changed(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        lost: &[i64],
    ) -> Result<(), IpcError> {
        self.shared.load(db).await?;
        for id in persist::sharers_of(db, lost).await? {
            self.stop_sharing(app, db, id).await?;
        }
        Ok(())
    }

    /// Before the files this torrent brought are deleted: a link for the whole series may have them too. Caller holds
    /// `gate`.
    pub(super) async fn stop_links_with(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        brought_by: i64,
    ) -> Result<(), IpcError> {
        let files: Vec<i64> = sqlx::query_scalar("SELECT id FROM files WHERE torrent_id = ?1")
            .bind(brought_by)
            .fetch_all(&db.reader)
            .await?;
        for id in persist::sharers_of(db, &files).await? {
            if id != brought_by {
                self.stop_sharing_locked(app, db, id).await?;
            }
        }
        Ok(())
    }

    /// Follows a new answer to *Share this one*. An error leaves the old answer in place.
    pub(super) async fn follow_share_option(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        before: &Torrent,
    ) -> Result<(), IpcError> {
        let now = persist::get(db, before.id).await?;
        if now.options.share == before.options.share {
            return Ok(());
        }
        let settings = match app {
            Some(app) => net::load_settings(app).await,
            None => None,
        };
        let downloads = settings.as_ref().map(|settings| &settings.downloads);
        let wants = Self::wants_share(&now, downloads);
        if is_shared(&now) && !wants {
            return self.stop_sharing(app, db, now.id).await;
        }
        if now.state == TorrentState::Completed && now.options.share == Some(true) {
            if !self
                .start_seeding(db, &now, now.done_bytes, downloads)
                .await
            {
                persist::set_options(db, now.id, before.options).await?;
                return Err(IpcError::new(
                    "share_failed",
                    "This download could not be shared. Its files may have moved or changed.",
                ));
            }
            self.emit_event(app, &persist::get(db, now.id).await?, "state");
        }
        Ok(())
    }

    /// Caller holds `gate`. Checks and files again what stopped with `filing: …`. Only what is not in the library yet.
    pub(super) async fn refile_locked(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        torrent: &Torrent,
    ) -> Result<Torrent, IpcError> {
        let id = torrent.id;
        persist::set_scanning(db, id, torrent.done_bytes).await?;
        let row = persist::get(db, id).await?;
        self.emit_event(app, &row, "state");
        if let Some(app) = app {
            let engine = self.clone();
            let (app, db) = (app.clone(), db.clone());
            tauri::async_runtime::spawn(async move { engine.scan_or_fail(&app, &db, id).await });
        }
        Ok(row)
    }

    /// Before the first session of a version with a library: the qBittorrent imports that share go on sharing, and
    /// everything else follows the new switch.
    pub async fn settle_sharing(&self, db: &Db, downloads: &Downloads) -> Result<(), IpcError> {
        if disk::completed_root(&self.app_data).is_dir() {
            for torrent in persist::list(db, None).await? {
                let imported = !Path::new(&torrent.save_path).starts_with(&self.app_data);
                if imported && is_shared(&torrent) && torrent.options.share.is_none() {
                    let options = TransferOptions {
                        share: Some(true),
                        ..torrent.options
                    };
                    persist::set_options(db, torrent.id, options).await?;
                }
            }
        }
        self.stop_unwanted(None, db, downloads).await
    }

    /// Files what an older version left in `<app data>/completed`. A folder that cannot be filed now stays for the
    /// next start; the last one takes the root with it.
    pub(super) async fn adopt_completed(&self, app: Option<&AppHandle>, db: &Db) {
        let root = disk::completed_root(&self.app_data);
        let Ok(entries) = std::fs::read_dir(&root) else {
            return;
        };
        for folder in entries.flatten().map(|entry| entry.path()) {
            let Some(key) = folder
                .file_name()
                .map(|name| name.to_string_lossy().into_owned())
            else {
                continue;
            };
            if let Err(e) = self.adopt_one(app, db, &key, &folder).await {
                tracing::warn!(folder = %folder.display(), error = %e.message, "filing an old download failed");
            }
        }
        let _ = std::fs::remove_dir(&root);
    }

    async fn adopt_one(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        key: &str,
        folder: &Path,
    ) -> Result<(), IpcError> {
        if let Some(torrent) = persist::get_by_infohash(db, key).await? {
            self.file_torrent(app, db, &torrent, folder, true).await?;
            for file in torrent.files.iter().filter(|file| !file.selected) {
                if let Some(path) = crate::safety::contained_path(folder, &file.path) {
                    let _ = std::fs::remove_file(path);
                }
            }
        } else {
            let paths = files_under(folder);
            let direct = super::direct::by_key(db, key).await?;
            let (mode, from, name, series) = match direct {
                Some(row) => (row.mode, From::Direct(row.id), row.name, row.series_id),
                None => {
                    let Some((mode, name)) = guess(&paths) else {
                        return Ok(());
                    };
                    (mode, From::Nowhere, name, None)
                }
            };
            let files = paths
                .into_iter()
                .map(|path| Incoming {
                    path,
                    torrent_file_id: None,
                })
                .collect();
            let release = Release {
                mode,
                name: &name,
                from,
                folder,
                files,
                pack: false,
            };
            let _filing = self.filing.lock().await;
            library::file_release(app, db, &self.app_data, series, release).await?;
        }
        disk::remove_empty_dirs(folder);
        Ok(())
    }

    /// *Share* on a library file: the magnet of the torrent it came from, or of a new one made from it. It is shared
    /// until the user stops it.
    pub async fn share_file(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        downloads: &Downloads,
        file_id: i64,
    ) -> Result<ShareLink, IpcError> {
        let file = library::shareable(app, db, file_id).await?;
        if let Some(id) = file.packed_from
            && self
                .is_from_private(db, &persist::get(db, id).await?)
                .await?
        {
            return Err(private());
        }
        let (torrent, kind, made) = match file.torrent_id {
            Some(id) => (persist::get(db, id).await?, ShareKind::Original, false),
            None if !downloads.dht => {
                return Err(IpcError::new(
                    "share_needs_dht",
                    "A new torrent is only found through DHT, and DHT is off.",
                ));
            }
            None => {
                let (torrent, made) = self.make_torrent(db, &file).await?;
                (torrent, ShareKind::New, made)
            }
        };
        self.share_or_forget(app, db, downloads, &torrent, kind, made)
            .await
    }

    /// `made`: just now, for this link.
    pub(super) async fn share_or_forget(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        downloads: &Downloads,
        torrent: &Torrent,
        kind: ShareKind,
        made: bool,
    ) -> Result<ShareLink, IpcError> {
        match self.share_now(app, db, downloads, torrent).await {
            Ok(magnet) => Ok(ShareLink {
                magnet,
                torrent_id: torrent.id,
                kind,
                left_out: 0,
            }),
            Err(e) => {
                if made {
                    // A torrent nobody shares has no place in the list.
                    qb::remove_torrent_copy(&self.app_data, &torrent.infohash);
                    persist::remove(db, torrent.id).await?;
                    self.shared.load(db).await?;
                }
                Err(e)
            }
        }
    }

    /// True for a torrent that only works inside its tracker.
    pub(super) async fn is_from_private(
        &self,
        db: &Db,
        torrent: &Torrent,
    ) -> Result<bool, IpcError> {
        let magnet = persist::magnet(db, torrent.id).await?;
        match super::readd_source(&self.app_data, &torrent.infohash, magnet) {
            Some(source) => self.is_private(&torrent.infohash, &source).await,
            None => Ok(self.backend.is_private(&torrent.infohash)),
        }
    }

    async fn is_private(&self, infohash: &str, source: &AddSource) -> Result<bool, IpcError> {
        Ok(self.backend.is_private(infohash)
            || matches!(source, AddSource::TorrentFile(_))
                && self.backend.inspect(source).await?.private)
    }

    async fn share_now(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        downloads: &Downloads,
        torrent: &Torrent,
    ) -> Result<String, IpcError> {
        let magnet = persist::magnet(db, torrent.id).await?;
        let source = super::readd_source(&self.app_data, &torrent.infohash, magnet.clone())
            .ok_or_else(|| {
                IpcError::new(
                    "share_failed",
                    "The torrent of this file is not here any more.",
                )
            })?;
        if self.is_private(&torrent.infohash, &source).await? {
            return Err(private());
        }
        let options = TransferOptions {
            share: Some(true),
            seed_until: SeedUntil::Never,
            ..torrent.options
        };
        persist::set_options(db, torrent.id, options).await?;
        let now = persist::get(db, torrent.id).await?;
        let shares = match now.state {
            TorrentState::Seeding => true,
            TorrentState::Paused if now.completed_at.is_some() => {
                let resumed = self.resume(app, db, downloads.max_active.get(), now.id);
                if let Err(e) = resumed.await {
                    persist::set_options(db, torrent.id, torrent.options).await?;
                    return Err(e);
                }
                true
            }
            TorrentState::Completed => {
                self.start_seeding(db, &now, now.done_bytes, Some(downloads))
                    .await
            }
            _ => false,
        };
        if !shares {
            persist::set_options(db, torrent.id, torrent.options).await?;
            return Err(IpcError::new(
                "share_failed",
                "This file could not be shared. The VPN guard or a power rule may be holding transfers.",
            ));
        }
        let now = persist::get(db, torrent.id).await?;
        self.emit_event(app, &now, "state");
        Ok(match magnet.filter(|magnet| !magnet.is_empty()) {
            Some(magnet) => magnet,
            None => magnet_of(
                &now.infohash,
                &now.name,
                &self.backend.details(&now.infohash).trackers,
            ),
        })
    }

    /// Makes a torrent of a library file, or of the folder of images it is in, and links the library to it. False
    /// when that torrent was in the list already.
    async fn make_torrent(
        &self,
        db: &Db,
        file: &library::Shareable,
    ) -> Result<(Torrent, bool), IpcError> {
        let failed = |e: String| IpcError::new("share_failed", e);
        let path = file.path.clone();
        // Reading a whole file takes a while, and librqbit's hasher cannot move between threads on every OS.
        let runtime = tokio::runtime::Handle::current();
        let (infohash, bytes) = tokio::task::spawn_blocking(move || {
            runtime.block_on(async {
                let made = librqbit::create_torrent(
                    &path,
                    librqbit::CreateTorrentOptions::default(),
                    &librqbit::spawn_utils::BlockingSpawner::new(1),
                )
                .await?;
                anyhow::Ok((made.info_hash().as_string(), made.as_bytes()?))
            })
        })
        .await
        .map_err(|e| failed(e.to_string()))?
        .map_err(|e| failed(e.to_string()))?;
        if let Some(existing) = persist::get_by_infohash(db, &infohash).await? {
            return Ok((existing, false));
        }
        let copy = qb::torrent_copy_path(&self.app_data, &infohash);
        if let Some(folder) = copy.parent() {
            std::fs::create_dir_all(folder).map_err(|e| failed(e.to_string()))?;
        }
        std::fs::write(&copy, &bytes).map_err(|e| failed(e.to_string()))?;
        let meta: TorrentMetadata = self.backend.inspect(&AddSource::TorrentFile(copy)).await?;
        let rest = disk::rest_dir(&self.app_data, &infohash);
        let id = persist::insert(
            db,
            &meta,
            None,
            &rest.to_string_lossy(),
            TorrentState::Completed,
            None,
            file.mode.as_str(),
        )
        .await?;
        persist::insert_files(db, id, &meta.files).await?;
        persist::set_completed(db, id, meta.total_bytes).await?;
        let links: Vec<(String, u32)> = meta
            .files
            .iter()
            .map(|inside| {
                let path = if file.path.is_dir() {
                    file.path.join(&inside.path)
                } else {
                    file.path.clone()
                };
                (path.to_string_lossy().into_owned(), inside.index)
            })
            .collect();
        db.write(Priority::User, move |conn| {
            Box::pin(async move {
                for (path, index) in &links {
                    // `torrent_id` stays empty: this torrent did not bring the file, so removing it with its files
                    // must not take the file along.
                    sqlx::query(
                        "UPDATE files SET torrent_file_id = \
                           (SELECT id FROM torrent_files WHERE torrent_id = ?1 AND index_in_torrent = ?2) \
                         WHERE path = ?3",
                    )
                    .bind(id)
                    .bind(i64::from(*index))
                    .bind(path)
                    .execute(&mut *conn)
                    .await?;
                }
                Ok(())
            })
        })
        .await?;
        self.shared.load(db).await?;
        Ok((persist::get(db, id).await?, true))
    }
}

fn private() -> IpcError {
    IpcError::new(
        "share_private",
        "This file is from a private tracker. Its link does not work outside it.",
    )
}

/// Shared now, or paused while it was.
fn is_shared(torrent: &Torrent) -> bool {
    match torrent.state {
        TorrentState::Seeding => true,
        TorrentState::Paused => torrent.completed_at.is_some(),
        _ => false,
    }
}

/// Checked and fine, but not moved: the row waits for *Try again*.
pub(super) fn is_unfiled(state: TorrentState, error: Option<&str>) -> bool {
    state == TorrentState::Error && error.is_some_and(|error| error.starts_with("filing:"))
}

pub(super) fn magnet_of(infohash: &str, name: &str, trackers: &[String]) -> String {
    let encoded =
        |text: &str| -> String { url::form_urlencoded::byte_serialize(text.as_bytes()).collect() };
    let mut magnet = format!("magnet:?xt=urn:btih:{infohash}&dn={}", encoded(name));
    for tracker in trackers {
        magnet.push_str("&tr=");
        magnet.push_str(&encoded(tracker));
    }
    magnet
}

/// Every file in `folder`, as paths inside it.
fn files_under(folder: &Path) -> Vec<String> {
    let mut out = Vec::new();
    let mut open: Vec<PathBuf> = vec![folder.to_path_buf()];
    while let Some(dir) = open.pop() {
        for entry in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            let path = entry.path();
            match entry.file_type() {
                Ok(kind) if kind.is_dir() => open.push(path),
                Ok(kind) if kind.is_file() => {
                    if let Ok(inside) = path.strip_prefix(folder) {
                        out.push(inside.to_string_lossy().into_owned());
                    }
                }
                _ => {}
            }
        }
    }
    out.sort();
    out
}

/// The mode and the name of files whose download is gone from the list, from the files themselves.
fn guess(paths: &[String]) -> Option<(Mode, String)> {
    paths.iter().find_map(|path| {
        let mode = library::mode_of_file(path)?;
        let name = Path::new(path).file_name()?.to_string_lossy().into_owned();
        Some((mode, name))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_magnet_carries_its_name_and_trackers() {
        let magnet = magnet_of("ab", "A & B", &["http://t/announce".into()]);
        assert_eq!(
            magnet,
            "magnet:?xt=urn:btih:ab&dn=A+%26+B&tr=http%3A%2F%2Ft%2Fannounce"
        );
    }

    #[test]
    fn a_lost_download_is_named_after_its_first_known_file() {
        let paths = ["notes.txt", "vol/Berserk v01.cbz"].map(String::from);
        assert_eq!(
            guess(&paths),
            Some((Mode::Manga, "Berserk v01.cbz".to_string()))
        );
        assert_eq!(guess(&["notes.txt".to_string()]), None);
    }
}
