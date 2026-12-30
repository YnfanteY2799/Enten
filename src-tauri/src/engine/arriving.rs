//! A file of a download that is read while it still arrives (F120). What is there is read at once, and what is not is
//! waited for: librqbit then asks its peers for that part first.

use std::collections::HashMap;
use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use parking_lot::Mutex;
use serde::Serialize;
use tauri::AppHandle;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncSeek, AsyncSeekExt};
use tokio::runtime::Handle;
use tokio::sync::watch;

use super::types::{MetaFile, TorrentState};
use super::{TorrentEngine, max_active, persist};
use crate::db::Db;
use crate::error::IpcError;
use crate::library;
use crate::safety::contained_path;
use crate::settings::Mode;

/// A torrent that was taken out of the session and put back has a new stream.
const LOOKS_AGAIN: Duration = Duration::from_secs(2);
/// A picture of where the holes are needs no more.
const MOST_PARTS: usize = 60;

/// Enough of the start to call it *watchable now* (F166): a few seconds of most videos.
const WATCHABLE_BYTES: u64 = 8 * 1024 * 1024;

/// Where many videos keep the list of their full pictures. Reading it is never cut short: a player asks for it only once.
const LIST_BYTES: u64 = 1024 * 1024;

/// What librqbit reads a file with. It does not give the type a name outside.
pub(super) trait Stream: AsyncRead + AsyncSeek + Send + Unpin {}

impl<T: AsyncRead + AsyncSeek + Send + Unpin> Stream for T {}

/// How far a download is, for whoever reads from it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Phase {
    Arriving,
    /// All of it is here, and the Safety Check looks at it.
    Checking,
    /// It is in the Library.
    Filed,
    /// The Safety Check refused it.
    Failed(String),
    /// The user removed the download.
    Gone,
}

impl Phase {
    fn is_whole(&self) -> bool {
        matches!(self, Self::Checking | Self::Filed)
    }

    fn is_over(&self) -> bool {
        matches!(self, Self::Failed(_) | Self::Gone)
    }
}

/// Who follows which download, by its id. Nothing is kept of the ones nobody follows.
#[derive(Clone, Default)]
pub(super) struct Phases(Arc<Mutex<HashMap<i64, watch::Sender<Phase>>>>);

impl Phases {
    fn follow(&self, id: i64) -> watch::Receiver<Phase> {
        let mut all = self.0.lock();
        all.retain(|_, phase| phase.receiver_count() > 0);
        all.entry(id)
            .or_insert_with(|| watch::Sender::new(Phase::Arriving))
            .subscribe()
    }

    pub fn set(&self, id: i64, phase: Phase) {
        if let Some(told) = self.0.lock().get(&id) {
            told.send_replace(phase);
        }
    }

    /// The download starts once more, for other files. Whoever has one of the files it brought before keeps that one.
    pub fn begin_again(&self, id: i64) {
        self.0.lock().remove(&id);
    }
}

/// One file of a download, and how to follow it.
#[derive(Clone)]
pub struct Arrival {
    pub torrent_id: i64,
    /// Its place in the torrent.
    pub index: u32,
    pub series_id: Option<i64>,
    /// Where it is until it is filed.
    pub path: PathBuf,
    pub size: u64,
    pub phase: watch::Receiver<Phase>,
    infohash: String,
    engine: TorrentEngine,
}

/// What is here of it.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Arrived {
    /// 0 to 1.
    pub fraction: f64,
    /// From where to where, both 0 to 1 of the file.
    pub parts: Vec<(f64, f64)>,
    /// Bytes a second of the whole download.
    pub bps: i64,
    pub peers: u32,
}

/// What a click on *Watch* leads to.
pub enum Found {
    Arriving(Box<Arrival>),
    /// It was filed a moment ago: the id of the file in the Library.
    Filed(i64),
}

impl TorrentEngine {
    /// The video of a download to watch. Without `index` the first one that has a number, or the first at all.
    pub async fn arrival(
        &self,
        db: &Db,
        torrent_id: i64,
        index: Option<u32>,
    ) -> Result<Found, IpcError> {
        // Followed before it is read, so nothing that happens in between is missed.
        let phase = self.phases.follow(torrent_id);
        let torrent = persist::get(db, torrent_id).await?;
        let file = pick(&torrent.files, index)
            .ok_or_else(|| IpcError::new("video_kind", "there is no video in this download"))?;
        if let Some(filed) = filed_as(db, torrent_id, file.index).await? {
            return Ok(Found::Filed(filed));
        }
        match torrent.state {
            TorrentState::Error => {
                return Err(IpcError::new(
                    "download_failed",
                    torrent.error.unwrap_or_default(),
                ));
            }
            TorrentState::Completed | TorrentState::Seeding => {
                return Err(IpcError::new("file_missing", "it is not in the Library"));
            }
            TorrentState::Scanning => self.phases.set(torrent_id, Phase::Checking),
            _ => {}
        }
        let path = contained_path(Path::new(&torrent.save_path), &file.path)
            .ok_or_else(|| IpcError::new("file_unsafe", "its name leads out of the folder"))?;
        Ok(Found::Arriving(Box::new(Arrival {
            torrent_id,
            index: file.index,
            series_id: persist::series_id(db, torrent_id).await?,
            path,
            size: file.size_bytes.max(0).unsigned_abs(),
            phase,
            infohash: torrent.infohash,
            engine: self.clone(),
        })))
    }

    /// Whether a click on *Watch* shows a picture at once: enough of the start is here, and it is what its name says (F166).
    /// Once it is, nobody looks again.
    pub(super) async fn is_watchable(&self, db: &Db, torrent_id: i64, bytes: i64) -> bool {
        if self.watchable.lock().contains(&torrent_id) {
            return true;
        }
        if bytes < 1024 * 1024 {
            return false;
        }
        let Ok(torrent) = persist::get(db, torrent_id).await else {
            return false;
        };
        let Some(file) = pick(&torrent.files, None) else {
            return false;
        };
        let parts = self
            .backend
            .parts_of(&torrent.infohash, file.index as usize);
        let size = file.size_bytes.max(1).unsigned_abs();
        if !has_start(&parts, size) {
            return false;
        }
        let Some(path) = contained_path(Path::new(&torrent.save_path), &file.path) else {
            return false;
        };
        let has_end = parts.last().is_some_and(|last| last.1 >= 1.0);
        let looked = tokio::task::spawn_blocking(move || crate::player::watch::begins_with(&path));
        let ready = match looked.await {
            Ok(Ok(Begins::Plays)) => true,
            Ok(Ok(Begins::NeedsItsEnd)) => has_end,
            _ => false,
        };
        if ready {
            self.watchable.lock().insert(torrent_id);
        }
        ready
    }

    /// Somebody wants to watch it, so it does not wait any longer.
    pub async fn wake(&self, app: &AppHandle, db: &Db, torrent_id: i64) -> Result<(), IpcError> {
        let state = persist::get(db, torrent_id).await?.state;
        if matches!(state, TorrentState::Paused | TorrentState::Queued) {
            self.start_now(Some(app), db, max_active(app).await, torrent_id)
                .await?;
        }
        Ok(())
    }
}

/// What the first bytes of a file say.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Begins {
    Plays,
    /// An MP4 whose table is at the end.
    NeedsItsEnd,
    /// It is not a video.
    Wrong,
}

fn has_start(parts: &[(f64, f64)], size: u64) -> bool {
    parts.first().is_some_and(|(from, to)| {
        *from <= 0.0 && (*to >= 1.0 || to * size as f64 >= WATCHABLE_BYTES as f64)
    })
}

/// The file of the Library that this one became.
pub async fn filed_as(db: &Db, torrent_id: i64, index: u32) -> Result<Option<i64>, IpcError> {
    Ok(sqlx::query_scalar(
        "SELECT f.id FROM files f JOIN torrent_files tf ON tf.id = f.torrent_file_id \
         WHERE tf.torrent_id = ?1 AND tf.index_in_torrent = ?2 AND f.missing_at IS NULL",
    )
    .bind(torrent_id)
    .bind(index)
    .fetch_optional(&db.reader)
    .await?)
}

fn pick(files: &[MetaFile], index: Option<u32>) -> Option<&MetaFile> {
    let plays =
        |file: &&MetaFile| file.selected && library::mode_of_file(&file.path) == Some(Mode::Anime);
    let mut videos = files.iter().filter(plays);
    match index {
        Some(index) => videos.find(|file| file.index == index),
        // Names in a pack sort like its episodes. A sample is small.
        None => {
            let videos: Vec<_> = videos.collect();
            let largest = videos.iter().map(|file| file.size_bytes).max()?;
            videos
                .into_iter()
                .filter(|file| file.size_bytes >= largest / 5)
                .min_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()))
        }
    }
}

impl Arrival {
    pub fn arrived(&self) -> Arrived {
        if self.phase.borrow().is_whole() {
            return Arrived {
                fraction: 1.0,
                parts: vec![(0.0, 1.0)],
                ..Arrived::default()
            };
        }
        let stats = self.engine.backend.stats(&self.infohash);
        let parts = self
            .engine
            .backend
            .parts_of(&self.infohash, self.index as usize);
        Arrived {
            fraction: stats
                .as_ref()
                .and_then(|stats| stats.file_progress.get(self.index as usize))
                .map_or(0.0, |bytes| *bytes as f64 / self.size.max(1) as f64)
                .clamp(0.0, 1.0),
            parts: folded(parts),
            bps: stats.as_ref().map_or(0, |stats| stats.download_bps),
            peers: stats.map_or(0, |stats| stats.peers),
        }
    }

    pub async fn state(&self, db: &Db) -> Option<TorrentState> {
        Some(persist::get(db, self.torrent_id).await.ok()?.state)
    }

    /// Opens it for reading. It waits until librqbit has looked at what is there already.
    pub async fn open(&self, cut: Arc<Cut>) -> io::Result<Feed> {
        let whole = self.phase.borrow().is_whole();
        let stream = if whole {
            None
        } else {
            Some(self.stream().await?)
        };
        Ok(Feed {
            own: File::open(&self.path)?,
            arrival: self.clone(),
            stream,
            stream_at: 0,
            at: 0,
            cut,
            run: Handle::current(),
        })
    }

    async fn stream(&self) -> io::Result<Box<dyn Stream>> {
        let opened = self
            .engine
            .backend
            .stream(&self.infohash, self.index as usize);
        opened.await.map_err(|e| io::Error::other(e.message))
    }
}

/// Small holes disappear first.
fn folded(mut parts: Vec<(f64, f64)>) -> Vec<(f64, f64)> {
    while parts.len() > MOST_PARTS {
        let gap = |at: usize| parts[at + 1].0 - parts[at].1;
        let Some(smallest) = (0..parts.len() - 1).min_by(|a, b| gap(*a).total_cmp(&gap(*b))) else {
            break;
        };
        parts[smallest].1 = parts[smallest + 1].1;
        parts.remove(smallest + 1);
    }
    parts
}

/// Ends a wait from another thread.
#[derive(Default)]
pub struct Cut {
    ended: watch::Sender<bool>,
    /// Which reading is wanted somewhere else, as [`Self::moves`] counted it.
    turns: Arc<watch::Sender<Option<u64>>>,
    /// Counts how often the reader went somewhere else.
    moves: Arc<AtomicU64>,
}

impl Cut {
    /// It turns with this one, and ends by itself.
    pub fn for_another(&self) -> Self {
        Self {
            ended: watch::Sender::default(),
            turns: Arc::clone(&self.turns),
            moves: Arc::clone(&self.moves),
        }
    }

    /// For good.
    pub fn end(&self) {
        self.ended.send_replace(true);
    }

    /// The reader is wanted somewhere else, so it does not go on waiting where it is. One that went there since, after
    /// `moves`, goes on: it would take this for the end of the file.
    pub fn turn(&self, moves: u64) {
        self.turns.send_replace(Some(moves));
    }

    pub fn moves(&self) -> u64 {
        self.moves.load(Ordering::Relaxed)
    }
}

/// Reads the file from any place, and waits for what is not there.
pub struct Feed {
    arrival: Arrival,
    /// `None` once all of it is here.
    stream: Option<Box<dyn Stream>>,
    /// Where that one is.
    stream_at: u64,
    /// Open from the start: it goes on reading when the file moves into the Library.
    own: File,
    at: u64,
    cut: Arc<Cut>,
    run: Handle,
}

impl Feed {
    pub fn size(&self) -> u64 {
        self.arrival.size
    }

    pub fn go_to(&mut self, at: u64) {
        self.at = at.min(self.arrival.size);
        self.cut.moves.fetch_add(1, Ordering::Relaxed);
    }

    pub fn cut(&self) -> Arc<Cut> {
        Arc::clone(&self.cut)
    }

    /// Waits until the rest of the file from here on is there.
    pub async fn to_the_end(&mut self) -> io::Result<()> {
        let mut buf = vec![0; 64 * 1024];
        while self.next(&mut buf).await? > 0 {}
        Ok(())
    }

    /// Never on a thread of the async runtime. 0 at the end, and when it was told to turn.
    pub fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let run = self.run.clone();
        run.block_on(self.next(buf))
    }

    /// Waits until this much of the start is here.
    pub async fn begins(&mut self, bytes: usize) -> io::Result<()> {
        self.go_to(0);
        let mut buf = vec![0; bytes];
        let mut left = bytes.min(usize::try_from(self.size()).unwrap_or(usize::MAX));
        while left > 0 {
            let read = self.next(&mut buf[..left]).await?;
            if read == 0 {
                return Err(io::ErrorKind::UnexpectedEof.into());
            }
            left -= read;
        }
        Ok(())
    }

    async fn next(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if self.at >= self.arrival.size || buf.is_empty() {
            return Ok(0);
        }
        let mut phase = self.arrival.phase.clone();
        let mut ended = self.cut.ended.subscribe();
        let mut turns = self.cut.turns.subscribe();
        let turns_away = self.at + LIST_BYTES < self.arrival.size;
        loop {
            let now = phase.borrow_and_update().clone();
            if now.is_over() || *ended.borrow() {
                return Err(io::ErrorKind::Interrupted.into());
            }
            if now.is_whole() {
                self.stream = None;
                let read = read_at(&self.own, buf, self.at)?;
                self.at += read as u64;
                return Ok(read);
            }
            if self.stream.is_none() {
                self.stream = self.arrival.stream().await.ok();
                self.stream_at = 0;
            }
            let at = self.at;
            let came = async {
                match &mut self.stream {
                    Some(stream) => {
                        if self.stream_at != at {
                            stream.seek(io::SeekFrom::Start(at)).await?;
                            self.stream_at = at;
                        }
                        stream.read(buf).await
                    }
                    // It is not in the session just now.
                    None => std::future::pending().await,
                }
            };
            tokio::select! {
                biased;
                _ = ended.changed() => {}
                read = came => match read {
                    Ok(read) => {
                        self.at += read as u64;
                        self.stream_at = self.at;
                        return Ok(read);
                    }
                    Err(_) => {
                        self.stream = None;
                        // It may just have come to its end, or be put back in a moment.
                        let _ = tokio::time::timeout(LOOKS_AGAIN / 8, phase.changed()).await;
                    }
                },
                _ = turns.changed(), if turns_away => {
                    if *turns.borrow_and_update() == Some(self.cut.moves()) {
                        return Ok(0);
                    }
                }
                _ = phase.changed() => {}
                () = tokio::time::sleep(LOOKS_AGAIN) => {
                    if !self.arrival.engine.backend.contains(&self.arrival.infohash) {
                        self.stream = None;
                    }
                }
            }
        }
    }
}

#[cfg(windows)]
fn read_at(file: &File, buf: &mut [u8], at: u64) -> io::Result<usize> {
    std::os::windows::fs::FileExt::seek_read(file, buf, at)
}

#[cfg(unix)]
fn read_at(file: &File, buf: &mut [u8], at: u64) -> io::Result<usize> {
    std::os::unix::fs::FileExt::read_at(file, buf, at)
}

/// A download that really arrives, from a second torrent client on this computer that is no faster than it is told to be.
#[cfg(test)]
pub(crate) mod rig {
    use super::*;
    use crate::engine::{Purpose, ReleaseHints, Torrent};
    use crate::settings::{Folders, Settings, SettingsStore};
    use librqbit::spawn_utils::BlockingSpawner;
    use librqbit::{
        AddTorrent, AddTorrentOptions, CreateTorrentOptions, ListenerOptions, Session,
        SessionOptions, limits::LimitsConfig,
    };
    use tokio::io::AsyncWriteExt;

    pub(crate) struct Rig {
        pub db: Db,
        pub engine: TorrentEngine,
        pub row: Torrent,
        _dir: tempfile::TempDir,
        _seed: Arc<Session>,
    }

    /// It knows one peer.
    async fn tracker(peer: u16) -> u16 {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            while let Ok((mut socket, _)) = listener.accept().await {
                let mut asked = [0; 4096];
                let _ = socket.read(&mut asked).await;
                let mut told = b"d8:intervali5e5:peers6:\x7f\x00\x00\x01".to_vec();
                told.extend(peer.to_be_bytes());
                told.push(b'e');
                let head = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n", told.len());
                let _ = socket.write_all(&[head.as_bytes(), &told].concat()).await;
            }
        });
        port
    }

    impl Rig {
        /// `video` arrives as the first episode of *Frieren*, with this many bytes a second.
        pub async fn new(video: &Path, bps: u32) -> Self {
            let dir = tempfile::tempdir().unwrap();
            let made = dir.path().join("made");
            std::fs::create_dir_all(&made).unwrap();
            let name = format!("Frieren - 01.{}", video.extension().unwrap().display());
            let own = made.join(name);
            std::fs::copy(video, &own).unwrap();
            let session = SessionOptions {
                dht: None,
                disable_local_service_discovery: true,
                listen: Some(ListenerOptions {
                    listen_addr: ([127, 0, 0, 1], 0).into(),
                    ..Default::default()
                }),
                ratelimits: LimitsConfig {
                    upload_bps: std::num::NonZeroU32::new(bps),
                    download_bps: None,
                },
                ..Default::default()
            };
            let seed = Session::new_with_opts(made.clone(), session).await.unwrap();
            let tracker = tracker(seed.listen_addr().unwrap().port()).await;
            let options = CreateTorrentOptions {
                trackers: vec![format!("http://127.0.0.1:{tracker}/announce")],
                piece_length: Some(256 * 1024),
                ..Default::default()
            };
            let torrent = librqbit::create_torrent(&own, options, &BlockingSpawner::new(1))
                .await
                .unwrap();
            let bytes = torrent.as_bytes().unwrap();
            let given = AddTorrentOptions {
                overwrite: true,
                output_folder: Some(made.to_string_lossy().into_owned()),
                ..Default::default()
            };
            seed.add_torrent(AddTorrent::from_bytes(bytes.clone()), Some(given))
                .await
                .unwrap()
                .into_handle()
                .unwrap()
                .wait_until_initialized()
                .await
                .unwrap();
            let link = dir.path().join("one.torrent");
            std::fs::write(&link, bytes).unwrap();

            let folder = dir.path().to_string_lossy().into_owned();
            let folders = Folders {
                anime: folder.clone(),
                manga: folder,
                more: Default::default(),
            };
            let store = SettingsStore::new(dir.path().join("settings.json"), folders);
            let mut settings = Settings::clone(&*store.get().await.unwrap());
            settings.downloads.dht = false;
            settings.downloads.upnp = false;
            let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
            let app_data = dir.path().to_path_buf();
            let engine = TorrentEngine::new(app_data, &settings, ReleaseHints::default(), &db)
                .await
                .unwrap();
            let query = sqlx::query(
                "INSERT INTO series (mode, title_romaji, created_at, updated_at) VALUES ('anime', 'Frieren', 0, 0)",
            );
            let series = db.execute(crate::db::Priority::User, query).await.unwrap();
            let purpose = Purpose {
                series_id: Some(series.last_insert_rowid()),
                share: None,
            };
            let link = link.to_string_lossy().into_owned();
            let row = engine
                .add(None, &db, 3, None, Some(link), None, purpose)
                .await
                .unwrap();
            Self {
                db,
                engine,
                row,
                _dir: dir,
                _seed: seed,
            }
        }

        pub async fn arrival(&self) -> Arrival {
            match self
                .engine
                .arrival(&self.db, self.row.id, None)
                .await
                .unwrap()
            {
                Found::Arriving(arrival) => *arrival,
                Found::Filed(_) => panic!("it is filed already"),
            }
        }

        pub fn is_whole(&self) -> bool {
            let stats = self.engine.backend.stats(&self.row.infohash);
            stats.is_some_and(|stats| stats.finished)
        }

        /// What the engine does once all of it is here.
        pub async fn file(&self) {
            let (engine, db) = (&self.engine, &self.db);
            engine.leave_session(None, db, &self.row, 0).await.unwrap();
            let safety = crate::settings::Safety {
                scan_enabled: false,
                ..crate::engine::default_safety()
            };
            engine
                .scan_torrent(None, db, self.row.id, &safety)
                .await
                .unwrap();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(index: u32, path: &str, size_bytes: i64, selected: bool) -> MetaFile {
        MetaFile {
            index,
            path: path.into(),
            size_bytes,
            selected,
        }
    }

    #[test]
    fn the_first_episode_of_a_pack_is_watched_and_not_its_sample() {
        let files = [
            file(0, "Show/Show - 02.mkv", 500, true),
            file(1, "Show/Show - 01.mkv", 500, true),
            file(2, "Show/00 sample.mkv", 9, true),
            file(3, "Show/00.txt", 1, true),
            file(4, "Show/Show - 00.mkv", 500, false),
        ];
        assert_eq!(pick(&files, None).unwrap().index, 1);
        assert_eq!(pick(&files, Some(0)).unwrap().index, 0);
        // Not a video, and one that is not downloaded.
        assert!(pick(&files, Some(3)).is_none());
        assert!(pick(&files, Some(4)).is_none());
        assert!(pick(&files[3..4], None).is_none());
    }

    #[test]
    fn it_is_watchable_with_its_start() {
        let size = 100 * 1024 * 1024;
        assert!(!has_start(&[], size));
        assert!(!has_start(&[(0.0, 0.05)], size));
        assert!(has_start(&[(0.0, 0.09), (0.5, 0.6)], size));
        assert!(!has_start(&[(0.1, 0.9)], size));
        // A short one that is all here.
        assert!(has_start(&[(0.0, 1.0)], 1000));
    }

    #[test]
    fn many_holes_become_few() {
        let parts: Vec<_> = (0..500)
            .map(|at| (f64::from(at) / 500.0, (f64::from(at) + 0.9) / 500.0))
            .collect();
        let few = folded(parts);
        assert_eq!(few.len(), MOST_PARTS);
        assert_eq!(few[0].0, 0.0);
        assert!(few.windows(2).all(|two| two[0].1 <= two[1].0));
        assert_eq!(folded(vec![(0.0, 0.5)]), [(0.0, 0.5)]);
    }

    #[test]
    fn only_a_download_somebody_follows_is_known() {
        let phases = Phases::default();
        phases.set(1, Phase::Gone);
        let mut one = phases.follow(1);
        assert_eq!(*one.borrow_and_update(), Phase::Arriving);
        phases.set(1, Phase::Checking);
        assert!(one.has_changed().unwrap());
        drop(one);
        let _two = phases.follow(2);
        assert_eq!(phases.0.lock().len(), 1);
    }

    #[test]
    fn a_file_that_is_here_does_not_follow_the_next_one_of_its_download() {
        let phases = Phases::default();
        let first = phases.follow(1);
        phases.set(1, Phase::Filed);
        phases.begin_again(1);
        let second = phases.follow(1);
        assert_eq!(*second.borrow(), Phase::Arriving);
        phases.set(1, Phase::Gone);
        assert_eq!(*first.borrow(), Phase::Filed);
        assert_eq!(*second.borrow(), Phase::Gone);
    }
}
