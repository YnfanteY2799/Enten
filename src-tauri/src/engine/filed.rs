//! What happens to a torrent once its download is done: its files go to the library, and it is shared from there
//! when the user wants that (D-76).

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use tauri::AppHandle;

use super::types::{Torrent, TorrentState, TransferOptions};
use super::{TorrentEngine, disk, net, persist};
use crate::db::Db;
use crate::error::IpcError;
use crate::library::{self, Filed, From, Incoming, Release};
use crate::settings::{Downloads, Mode};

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
        };
        let series = persist::series_id(db, torrent.id).await?;
        let _filing = self.filing.lock().await;
        let filed = library::file_release(app, db, &self.app_data, series, release).await;
        self.shared.load(db).await?;
        filed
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
        let torrent = persist::get(db, id).await?;
        if !is_shared(&torrent) {
            return Ok(());
        }
        self.forget_held(id).await;
        self.seed_base.lock().remove(&id);
        let _ = self.backend.remove(&torrent.infohash, false).await;
        persist::set_shared_no_more(db, id).await?;
        self.emit_event(app, &persist::get(db, id).await?, "completed");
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
            };
            let _filing = self.filing.lock().await;
            library::file_release(app, db, &self.app_data, series, release).await?;
        }
        disk::remove_empty_dirs(folder);
        Ok(())
    }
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
