//! *All of it*: one link for a whole series (D-87, `docs/reference/library.md` §6.12-7). The original torrent when it
//! brought all of it, else a new one, made by reading every file once where it is. Nothing is copied or moved.

use std::collections::HashMap;
use std::collections::hash_map::Entry;
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde_json::json;
use sha1::{Digest, Sha1};
use tauri::{AppHandle, Emitter};

use super::filed::{ShareKind, ShareLink};
use super::types::{AddSource, Torrent, TorrentState};
use super::{TorrentEngine, disk, persist, qb, readd_source};
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::library::{self, WholeFile};
use crate::lock::library_events_allowed;
use crate::settings::{Downloads, Mode};

const MIB: u64 = 1024 * 1024;
const READ: usize = MIB as usize;
/// `enten:share-progress` comes at most this often.
const TELL_EVERY: Duration = Duration::from_millis(500);

/// The links that are being made, by series, and how to stop each.
#[derive(Clone, Default)]
pub(super) struct Making(Arc<parking_lot::Mutex<HashMap<i64, Arc<AtomicBool>>>>);

struct Running {
    all: Making,
    series_id: i64,
    stop: Arc<AtomicBool>,
}

impl Making {
    fn start(&self, series_id: i64) -> Result<Running, IpcError> {
        let stop = Arc::new(AtomicBool::new(false));
        let mut making = self.0.lock();
        if making.contains_key(&series_id) {
            return Err(failed("A link for this series is being made already."));
        }
        making.insert(series_id, Arc::clone(&stop));
        Ok(Running {
            all: self.clone(),
            series_id,
            stop,
        })
    }

    fn cancel(&self, series_id: i64) {
        if let Some(stop) = self.0.lock().get(&series_id) {
            stop.store(true, Ordering::Relaxed);
        }
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        self.all.0.lock().remove(&self.series_id);
    }
}

fn failed(why: impl Into<String>) -> IpcError {
    IpcError::new("share_failed", why)
}

impl TorrentEngine {
    /// `share_cancel`. Nothing of the link stays.
    pub fn cancel_share(&self, series_id: i64) {
        self.making.cancel(series_id);
    }

    /// `share_create_many`. `file_ids` as `series_get` gives them.
    pub async fn share_series(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        downloads: &Downloads,
        series_id: i64,
        file_ids: &[i64],
    ) -> Result<ShareLink, IpcError> {
        let running = self.making.start(series_id)?;
        let whole = library::whole(app, db, &self.app_data, series_id, file_ids).await?;

        let mut torrents: HashMap<i64, Option<Torrent>> = HashMap::new();
        for id in whole.files.iter().filter_map(|file| file.torrent_id) {
            if let Entry::Vacant(new) = torrents.entry(id) {
                let torrent = persist::get(db, id).await?;
                let private = self.is_from_private(db, &torrent).await?;
                new.insert((!private).then_some(torrent));
            }
        }
        let private = |file: &WholeFile| {
            file.torrent_id
                .is_some_and(|id| matches!(torrents.get(&id), Some(None)))
        };
        let (left, files): (Vec<_>, Vec<_>) = whole.files.into_iter().partition(private);
        let left_out = left.iter().filter(|file| file.listed).count();
        let listed: Vec<&WholeFile> = files.iter().filter(|file| file.listed).collect();
        let Some(first) = listed.first() else {
            return Err(IpcError::new(
                "share_private",
                "These files are from a private tracker. A link does not work outside it.",
            ));
        };
        if listed.len() == 1 {
            let link = self.share_file(app, db, downloads, first.id).await?;
            return Ok(ShareLink { left_out, ..link });
        }

        let original = first
            .torrent_id
            .filter(|id| !whole.partial.contains(id))
            .filter(|id| {
                let from_it = |file: &&WholeFile| file.torrent_id == Some(*id) && !file.packed;
                listed.iter().all(from_it)
            })
            .and_then(|id| torrents.get(&id)?.as_ref());
        if let Some(torrent) = original {
            let magnet = persist::magnet(db, torrent.id).await?;
            if readd_source(&self.app_data, &torrent.infohash, magnet).is_some() {
                let kind = ShareKind::Original;
                let link = self.share_or_forget(app, db, downloads, torrent, kind, false);
                return Ok(ShareLink {
                    left_out,
                    ..link.await?
                });
            }
        }

        // Before minutes of reading, not after.
        if !downloads.dht {
            return Err(IpcError::new(
                "share_needs_dht",
                "A new torrent is only found through DHT, and DHT is off.",
            ));
        }
        if self.guard.lock().await.is_holding() {
            return Err(IpcError::new(
                "guard_holding",
                "the VPN guard is holding transfers until the bound interface is back",
            ));
        }
        if self.power_paused() {
            return Err(failed("A power rule is holding transfers."));
        }
        let (torrent, made) = match self.made_before(db, &files).await? {
            Some(torrent) => (torrent, false),
            None => {
                let made = self
                    .read_files(app, series_id, &whole.name, &files, &running.stop)
                    .await?;
                self.keep_made(db, series_id, whole.mode, &files, made)
                    .await?
            }
        };
        let link = self.share_or_forget(app, db, downloads, &torrent, ShareKind::New, made);
        Ok(ShareLink {
            left_out,
            ..link.await?
        })
    }

    /// The link Enten made of exactly these files earlier, when none of them changed since.
    async fn made_before(&self, db: &Db, files: &[WholeFile]) -> Result<Option<Torrent>, IpcError> {
        let ids: Vec<i64> = files.iter().map(|file| file.id).collect();
        let found: Option<i64> = sqlx::query_scalar(
            "SELECT tf.torrent_id FROM shared_files sf JOIN torrent_files tf ON tf.id = sf.torrent_file_id \
             GROUP BY tf.torrent_id \
             HAVING COUNT(*) = ?2 AND COUNT(CASE WHEN sf.file_id IN (SELECT value FROM json_each(?1)) THEN 1 END) = ?2 \
             ORDER BY tf.torrent_id DESC LIMIT 1",
        )
        .bind(json_ids(&ids))
        .bind(ids.len() as i64)
        .fetch_optional(&db.reader)
        .await?;
        let Some(id) = found else {
            return Ok(None);
        };
        let torrent = persist::get(db, id).await?;
        let made = std::time::UNIX_EPOCH + Duration::from_millis(torrent.added_at.max(0) as u64);
        let same = |file: &WholeFile| {
            std::fs::metadata(&file.path)
                .and_then(|meta| meta.modified())
                .is_ok_and(|changed| changed <= made)
        };
        let known = qb::torrent_copy_path(&self.app_data, &torrent.infohash).is_file();
        if !known || !files.iter().all(same) {
            return Ok(None);
        }
        let total = torrent.size_bytes.unwrap_or(0).max(0) as u64;
        self.spare_reading(
            &torrent.infohash,
            total.div_ceil(piece_length(total)) as usize,
        );
        Ok(Some(torrent))
    }

    /// Every piece is known to be right. Without this all of it is read again before anyone can get it. One that is in
    /// the session has a note of its own, and is using it.
    fn spare_reading(&self, infohash: &str, pieces: usize) {
        if !self.backend.contains(infohash) {
            self.backend.trust(infohash, pieces);
        }
    }

    async fn read_files(
        &self,
        app: Option<&AppHandle>,
        series_id: i64,
        name: &str,
        files: &[WholeFile],
        stop: &Arc<AtomicBool>,
    ) -> Result<Made, IpcError> {
        let (app, name, stop) = (app.cloned(), name.to_string(), Arc::clone(stop));
        let entries: Vec<Part> = files
            .iter()
            .map(|file| Part {
                path: file.path.clone(),
                inside: file.inside.clone(),
            })
            .collect();
        let mut told: Option<Instant> = None;
        let tell = move |done: u64, total: u64| {
            if done < total && told.is_some_and(|at| at.elapsed() < TELL_EVERY) {
                return;
            }
            told = Some(Instant::now());
            if let Some(app) = app.as_ref().filter(|app| library_events_allowed(app)) {
                let _ = app.emit(
                    "enten:share-progress",
                    json!({ "seriesId": series_id, "done": done, "total": total }),
                );
            }
        };
        tokio::task::spawn_blocking(move || make(&name, &entries, &stop, tell))
            .await
            .map_err(|e| failed(e.to_string()))?
    }

    /// Writes the new torrent down, and which files of the library it has. False when it was in the list already.
    async fn keep_made(
        &self,
        db: &Db,
        series_id: i64,
        mode: Mode,
        files: &[WholeFile],
        made: Made,
    ) -> Result<(Torrent, bool), IpcError> {
        let copy = qb::torrent_copy_path(&self.app_data, &made.infohash);
        if let Some(folder) = copy.parent() {
            std::fs::create_dir_all(folder).map_err(|e| failed(e.to_string()))?;
        }
        std::fs::write(&copy, &made.torrent).map_err(|e| failed(e.to_string()))?;
        let known = persist::get_by_infohash(db, &made.infohash).await?;
        let new = known.is_none();
        let id = match known {
            Some(torrent) => torrent.id,
            None => {
                let meta = self.backend.inspect(&AddSource::TorrentFile(copy)).await?;
                if meta.files.len() != files.len() {
                    return Err(failed("The new torrent does not have every file."));
                }
                let rest = disk::rest_dir(&self.app_data, &made.infohash);
                let rest = rest.to_string_lossy();
                let state = TorrentState::Completed;
                let id = persist::insert(db, &meta, None, &rest, state, None, mode.as_str());
                let id = id.await?;
                persist::insert_files(db, id, &meta.files).await?;
                persist::set_series(db, id, series_id).await?;
                persist::set_completed(db, id, meta.total_bytes).await?;
                id
            }
        };
        // The torrent has them in this order.
        let files: Vec<i64> = files.iter().map(|file| file.id).collect();
        db.write(Priority::User, move |conn| {
            Box::pin(async move {
                for (index, file) in files.iter().enumerate() {
                    sqlx::query(
                        "INSERT INTO shared_files (torrent_file_id, file_id) \
                         SELECT id, ?3 FROM torrent_files WHERE torrent_id = ?1 AND index_in_torrent = ?2 \
                         ON CONFLICT (torrent_file_id) DO UPDATE SET file_id = excluded.file_id",
                    )
                    .bind(id)
                    .bind(index as i64)
                    .bind(file)
                    .execute(&mut *conn)
                    .await?;
                }
                Ok(())
            })
        })
        .await?;
        self.shared.load(db).await?;
        self.spare_reading(&made.infohash, made.pieces);
        Ok((persist::get(db, id).await?, new))
    }
}

/// A file, and where it is in the torrent.
#[derive(Debug, Clone)]
pub(super) struct Part {
    pub path: PathBuf,
    pub inside: Vec<String>,
}

pub(super) struct Made {
    pub infohash: String,
    /// The `.torrent` file.
    pub torrent: Vec<u8>,
    pub pieces: usize,
}

/// 2 MiB, and more for a large series: whoever opens the link has to get the list of pieces first.
fn piece_length(total: u64) -> u64 {
    let mut length = 2 * MIB;
    while length < 16 * MIB && total / length > 4000 {
        length *= 2;
    }
    length
}

/// librqbit only makes a torrent of one file or one folder, says nothing on the way and cannot be stopped.
pub(super) fn make(
    name: &str,
    entries: &[Part],
    stop: &AtomicBool,
    mut tell: impl FnMut(u64, u64),
) -> Result<Made, IpcError> {
    let mut sizes = Vec::with_capacity(entries.len());
    for entry in entries {
        sizes.push(
            std::fs::metadata(&entry.path)
                .map_err(|e| unreadable(&entry.path, &e))?
                .len(),
        );
    }
    let total: u64 = sizes.iter().sum();
    let length = piece_length(total);
    let mut pieces: Vec<u8> = Vec::new();
    let mut piece = Sha1::new();
    let mut room = length;
    let mut buffer = vec![0; READ];
    let mut done = 0;
    tell(0, total);
    for (entry, size) in entries.iter().zip(&sizes) {
        let mut file = File::open(&entry.path).map_err(|e| unreadable(&entry.path, &e))?;
        let mut left = *size;
        while left > 0 {
            if stop.load(Ordering::Relaxed) {
                return Err(cancelled());
            }
            let part = left.min(room).min(READ as u64) as usize;
            file.read_exact(&mut buffer[..part])
                .map_err(|e| unreadable(&entry.path, &e))?;
            piece.update(&buffer[..part]);
            left -= part as u64;
            room -= part as u64;
            done += part as u64;
            if room == 0 {
                pieces.extend_from_slice(&piece.finalize_reset());
                room = length;
            }
            tell(done, total);
        }
    }
    if room < length {
        pieces.extend_from_slice(&piece.finalize_reset());
    }
    if stop.load(Ordering::Relaxed) {
        return Err(cancelled());
    }

    // The keys of a dictionary go in the order of the alphabet.
    let mut info = b"d5:filesl".to_vec();
    for (entry, size) in entries.iter().zip(&sizes) {
        info.extend_from_slice(format!("d6:lengthi{size}e4:pathl").as_bytes());
        for part in &entry.inside {
            text(&mut info, part.as_bytes());
        }
        info.extend_from_slice(b"ee");
    }
    info.extend_from_slice(b"e4:name");
    text(&mut info, name.as_bytes());
    info.extend_from_slice(format!("12:piece lengthi{length}e6:pieces").as_bytes());
    text(&mut info, &pieces);
    info.push(b'e');
    let infohash = hex::encode(Sha1::digest(&info));
    let mut torrent = b"d8:encoding5:UTF-84:info".to_vec();
    torrent.append(&mut info);
    torrent.push(b'e');
    Ok(Made {
        infohash,
        torrent,
        pieces: pieces.len() / 20,
    })
}

/// A bencoded string.
fn text(out: &mut Vec<u8>, bytes: &[u8]) {
    out.extend_from_slice(format!("{}:", bytes.len()).as_bytes());
    out.extend_from_slice(bytes);
}

fn cancelled() -> IpcError {
    IpcError::new("cancelled", "stopped before the link was made")
}

fn unreadable(path: &Path, e: &std::io::Error) -> IpcError {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    match e.kind() {
        std::io::ErrorKind::NotFound => {
            IpcError::new("file_missing", format!("{name} is not there."))
        }
        std::io::ErrorKind::UnexpectedEof => {
            failed(format!("{name} changed while it was being read."))
        }
        _ => failed(format!("{name} cannot be read: {e}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entries(dir: &Path, files: &[(&str, usize)]) -> Vec<Part> {
        let mut entries = Vec::new();
        for (number, (inside, size)) in files.iter().enumerate() {
            // Where it is has nothing to do with where it goes.
            let path = dir.join(format!("{number}.bin"));
            let bytes: Vec<u8> = (0..*size).map(|n| (n * (number + 3) % 251) as u8).collect();
            std::fs::write(&path, bytes).unwrap();
            entries.push(Part {
                path,
                inside: inside.split('/').map(String::from).collect(),
            });
        }
        entries
    }

    /// The same files in one folder give the torrent librqbit makes, byte for byte.
    #[tokio::test]
    async fn makes_the_torrent_librqbit_would_make() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("Frieren");
        std::fs::create_dir(&folder).unwrap();
        let mut entries = entries(dir.path(), &[("01 é.mkv", 5_000_001)]);
        let file = folder.join("01 é.mkv");
        std::fs::rename(&entries[0].path, &file).unwrap();
        entries[0].path = file;
        let theirs = librqbit::create_torrent(
            &folder,
            librqbit::CreateTorrentOptions::default(),
            &librqbit::spawn_utils::BlockingSpawner::new(1),
        )
        .await
        .unwrap();
        let made = make("Frieren", &entries, &AtomicBool::new(false), |_, _| {}).unwrap();
        assert_eq!(made.infohash, theirs.info_hash().as_string());
        assert_eq!(made.pieces, 3);
    }

    #[test]
    fn tells_how_far_it_is_and_stops_when_asked() {
        let dir = tempfile::tempdir().unwrap();
        let entries = entries(dir.path(), &[("a/1", 3_000_000), ("b/2", 2_000_000)]);
        let mut seen = Vec::new();
        let go = AtomicBool::new(false);
        make("Show", &entries, &go, |done, total| {
            seen.push((done, total))
        })
        .unwrap();
        assert_eq!(seen.first(), Some(&(0, 5_000_000)));
        assert_eq!(seen.last(), Some(&(5_000_000, 5_000_000)));
        assert!(seen.is_sorted());

        let stopped = make("Show", &entries, &go, |done, _| {
            go.store(done > 1_000_000, Ordering::Relaxed);
        });
        assert_eq!(stopped.err().unwrap().code, "cancelled");
        std::fs::remove_file(&entries[1].path).unwrap();
        let gone = make("Show", &entries, &AtomicBool::new(false), |_, _| {});
        assert_eq!(gone.err().unwrap().code, "file_missing");
    }

    #[test]
    fn a_large_series_gets_larger_pieces() {
        let gib = 1024 * MIB;
        assert_eq!(piece_length(gib), 2 * MIB);
        assert_eq!(piece_length(12 * gib), 4 * MIB);
        assert_eq!(piece_length(40 * gib), 16 * MIB);
        assert_eq!(piece_length(4000 * gib), 16 * MIB);
    }

    #[test]
    fn one_link_a_series_at_a_time() {
        let making = Making::default();
        let first = making.start(1).unwrap();
        assert!(making.start(1).is_err() && making.start(2).is_ok());
        making.cancel(1);
        making.cancel(7);
        assert!(first.stop.load(Ordering::Relaxed));
        drop(first);
        assert!(!making.start(1).unwrap().stop.load(Ordering::Relaxed));
    }
}
