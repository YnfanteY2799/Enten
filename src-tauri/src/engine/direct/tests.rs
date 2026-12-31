//! The whole way of a file, against a small HTTP server on this machine.

use std::sync::atomic::AtomicUsize;

use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;

use super::*;
use crate::db;
use crate::engine::mock::MockBackend;
use crate::settings::{Folders, SettingsStore};

/// What the server does with a request.
#[derive(Clone, Copy, Default)]
struct Manners {
    /// Answers `Range` with the whole file, as hosts without resume do.
    no_ranges: bool,
    /// Ends every connection after this many bytes of the file.
    cut_after: Option<usize>,
    /// Sends a few bytes and then nothing, until the client gives up.
    hang_after: Option<usize>,
    content_type: Option<&'static str>,
    status: Option<u16>,
}

struct Server {
    url: String,
    requests: Arc<AtomicUsize>,
    etag: Arc<parking_lot::Mutex<&'static str>>,
    /// Read again for every request, so a test can change them on the way.
    manners: Arc<parking_lot::Mutex<Manners>>,
}

/// A Matroska file: the Safety Check looks at the first bytes.
fn video(len: usize) -> Vec<u8> {
    let mut body = vec![0x1A, 0x45, 0xDF, 0xA3];
    body.extend((4..len).map(|at| (at % 251) as u8));
    body
}

async fn serve(body: Vec<u8>, manners: Manners) -> Server {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let requests = Arc::new(AtomicUsize::new(0));
    let etag = Arc::new(parking_lot::Mutex::new("\"one\""));
    let manners = Arc::new(parking_lot::Mutex::new(manners));
    let (count, tag, asked) = (requests.clone(), etag.clone(), manners.clone());
    tokio::spawn(async move {
        while let Ok((socket, _)) = listener.accept().await {
            let (body, count) = (body.clone(), count.clone());
            let (tag, asked) = (tag.clone(), asked.clone());
            tokio::spawn(async move {
                let (read, mut write) = socket.into_split();
                let mut lines = BufReader::new(read).lines();
                let (mut range, mut if_range) = (None, None);
                while let Ok(Some(line)) = lines.next_line().await {
                    if line.is_empty() {
                        break;
                    }
                    let line = line.to_ascii_lowercase();
                    if let Some(value) = line.strip_prefix("range: bytes=") {
                        let (from, to) = value.split_once('-').unwrap();
                        range = Some((from.parse::<usize>().unwrap(), to.parse::<usize>().ok()));
                    } else if let Some(value) = line.strip_prefix("if-range: ") {
                        if_range = Some(value.to_string());
                    }
                }
                count.fetch_add(1, Ordering::SeqCst);
                let tag = *tag.lock();
                let manners = *asked.lock();
                let same = if_range.is_none_or(|value| value == tag);
                let range = range.filter(|_| same && !manners.no_ranges);
                let (from, to) = range.map_or((0, body.len()), |(from, to)| {
                    (from, to.map_or(body.len(), |to| to + 1))
                });
                let status = manners.status.unwrap_or(match range {
                    Some(_) if from >= body.len() => 416,
                    Some(_) => 206,
                    None => 200,
                });
                let part = body.get(from..to).unwrap_or_default();
                let head = format!(
                    "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nContent-Range: bytes {from}-{}/{}\r\nETag: {tag}\r\nContent-Type: {}\r\nConnection: close\r\n\r\n",
                    part.len(),
                    to.saturating_sub(1),
                    body.len(),
                    manners.content_type.unwrap_or("application/octet-stream"),
                );
                let _ = write.write_all(head.as_bytes()).await;
                let probe = part.len() == 1;
                let sent = match manners.cut_after.or(manners.hang_after) {
                    Some(len) if !probe => &part[..len.min(part.len())],
                    _ => part,
                };
                let _ = write.write_all(sent).await;
                let _ = write.flush().await;
                if manners.hang_after.is_some() && !probe {
                    tokio::time::sleep(Duration::from_secs(30)).await;
                }
            });
        }
    });
    Server {
        url,
        requests,
        etag,
        manners,
    }
}

struct Rig {
    engine: DirectEngine,
    db: Db,
    settings: Settings,
    dir: tempfile::TempDir,
}

impl Rig {
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let folders = Folders {
            anime: String::new(),
            manga: String::new(),
            more: Default::default(),
        };
        let store = SettingsStore::new(dir.path().join("settings.json"), folders);
        let mut settings = std::sync::Arc::unwrap_or_clone(store.get().await.unwrap());
        // The default reserve fails on a nearly full disk.
        settings.storage.reserve_gb = 5;
        let torrents = TorrentEngine::with_mock(MockBackend::default(), dir.path().to_path_buf());
        Self {
            engine: DirectEngine::new(dir.path().to_path_buf(), torrents),
            db,
            settings,
            dir,
        }
    }

    async fn add(&self, url: &str) -> Result<DirectTransfer, IpcError> {
        self.engine
            .add(None, &self.db, &self.settings, Mode::Anime, url, None)
            .await
    }

    async fn get(&self, id: i64) -> DirectTransfer {
        let rows = self.engine.list(&self.db, None).await.unwrap().transfers;
        rows.into_iter().find(|row| row.id == id).unwrap()
    }

    /// Ticks until the row is as wanted.
    async fn until(&self, id: i64, wanted: impl Fn(&DirectTransfer) -> bool) -> DirectTransfer {
        for _ in 0..400 {
            self.engine
                .tick(None, &self.db, &self.settings)
                .await
                .unwrap();
            let row = self.get(id).await;
            if wanted(&row) {
                return row;
            }
            tokio::time::sleep(Duration::from_millis(15)).await;
        }
        panic!("still {:?}", self.get(id).await);
    }

    async fn until_state(&self, id: i64, state: TorrentState) -> DirectTransfer {
        self.until(id, |row| row.state == state).await
    }

    async fn pause(&self, id: i64) -> DirectTransfer {
        self.engine
            .pause(None, &self.db, &self.settings, id)
            .await
            .unwrap()
    }

    async fn resume(&self, id: i64) -> Result<DirectTransfer, IpcError> {
        self.engine.resume(None, &self.db, &self.settings, id).await
    }
}

#[tokio::test]
async fn a_file_arrives_passes_the_check_and_is_whole() {
    let rig = Rig::new().await;
    let body = video(300_000);
    let server = serve(body.clone(), Manners::default()).await;

    let meta = rig
        .engine
        .inspect(
            &rig.settings,
            Mode::Anime,
            &format!("{}/Frieren%20E29.mkv", server.url),
        )
        .await
        .unwrap();
    assert_eq!(
        (meta.name.as_str(), meta.total_bytes),
        ("Frieren E29.mkv", 300_000)
    );

    let row = rig
        .add(&format!("{}/Frieren%20E29.mkv", server.url))
        .await
        .unwrap();
    assert_eq!(row.state, TorrentState::Downloading);
    assert!(row.resumable);
    let done = rig.until_state(row.id, TorrentState::Completed).await;
    let filed = PathBuf::from(done.folder.unwrap());
    assert!(filed.starts_with(rig.dir.path().join("Anime")), "{filed:?}");
    assert_eq!(std::fs::read(filed).unwrap(), body);
    assert!(!disk::incomplete_dir(rig.dir.path(), &row.key).exists());
    assert!(!disk::quarantine_dir(rig.dir.path(), &row.key).exists());
    assert!(!rig.engine.busy(&rig.db).await.unwrap());
}

#[tokio::test]
async fn the_same_link_is_one_download_per_mode() {
    let rig = Rig::new().await;
    let server = serve(video(1_000), Manners::default()).await;
    let url = format!("{}/a.mkv", server.url);
    let first = rig.add(&url).await.unwrap();
    assert_eq!(rig.add(&url).await.unwrap().id, first.id);
    assert_ne!(key_of(Mode::Anime, &url), key_of(Mode::Manga, &url));
}

#[tokio::test]
async fn a_lost_connection_continues_where_it_was() {
    let rig = Rig::new().await;
    let body = video(250_000);
    let manners = Manners {
        cut_after: Some(60_000),
        ..Manners::default()
    };
    let server = serve(body.clone(), manners).await;
    let row = rig.add(&format!("{}/a.mkv", server.url)).await.unwrap();
    let done = rig.until_state(row.id, TorrentState::Completed).await;
    assert_eq!(std::fs::read(done.folder.unwrap()).unwrap(), body);
    // One question first, then five parts.
    assert_eq!(server.requests.load(Ordering::SeqCst), 6);
}

#[tokio::test]
async fn pause_keeps_what_arrived_and_resume_asks_for_the_rest() {
    let rig = Rig::new().await;
    let body = video(200_000);
    let slow = Manners {
        hang_after: Some(80_000),
        ..Manners::default()
    };
    let server = serve(body, slow).await;
    let row = rig.add(&format!("{}/a.mkv", server.url)).await.unwrap();
    rig.until(row.id, |row| row.done_bytes == 80_000).await;
    let paused = rig.pause(row.id).await;
    assert_eq!(
        (paused.state, paused.done_bytes),
        (TorrentState::Paused, 80_000)
    );

    rig.resume(row.id).await.unwrap();
    rig.until(row.id, |row| row.done_bytes == 160_000).await;
    rig.pause(row.id).await;
    rig.resume(row.id).await.unwrap();
    rig.until_state(row.id, TorrentState::Scanning).await;
}

#[tokio::test]
async fn a_host_without_ranges_starts_over() {
    let rig = Rig::new().await;
    let manners = Manners {
        no_ranges: true,
        hang_after: Some(50_000),
        ..Manners::default()
    };
    let server = serve(video(100_000), manners).await;
    let row = rig.add(&format!("{}/a.mkv", server.url)).await.unwrap();
    assert!(!row.resumable);
    rig.until(row.id, |row| row.done_bytes == 50_000).await;
    rig.pause(row.id).await;
    server.manners.lock().hang_after = Some(30_000);
    rig.resume(row.id).await.unwrap();
    // From the start again: added to what was there it would be 80 000.
    rig.until(row.id, |row| row.done_bytes == 30_000).await;
}

#[tokio::test]
async fn a_file_that_changed_on_the_host_is_not_glued_to_the_old_half() {
    let rig = Rig::new().await;
    let manners = Manners {
        hang_after: Some(50_000),
        ..Manners::default()
    };
    let server = serve(video(90_000), manners).await;
    let row = rig.add(&format!("{}/a.mkv", server.url)).await.unwrap();
    rig.until(row.id, |row| row.done_bytes == 50_000).await;
    rig.pause(row.id).await;
    *server.etag.lock() = "\"two\"";
    server.manners.lock().hang_after = Some(30_000);
    rig.resume(row.id).await.unwrap();
    // The new file from its start: glued to the old half it would be 80 000.
    rig.until(row.id, |row| row.done_bytes == 30_000).await;
}

#[tokio::test]
async fn one_file_at_a_time_per_host_and_the_next_starts_by_itself() {
    let rig = Rig::new().await;
    let slow = Manners {
        hang_after: Some(1_000),
        ..Manners::default()
    };
    let server = serve(video(5_000), slow).await;
    let one = rig.add(&format!("{}/a.mkv", server.url)).await.unwrap();
    let two = rig.add(&format!("{}/b.mkv", server.url)).await.unwrap();
    let three = rig.add(&format!("{}/c.mkv", server.url)).await.unwrap();
    assert_eq!(
        (one.state, two.state),
        (TorrentState::Downloading, TorrentState::Queued)
    );

    rig.engine
        .move_first(None, &rig.db, &rig.settings, three.id)
        .await
        .unwrap();
    rig.pause(one.id).await;
    assert_eq!(rig.get(three.id).await.state, TorrentState::Downloading);
    assert_eq!(rig.get(two.id).await.state, TorrentState::Queued);
}

#[tokio::test]
async fn the_earliest_episode_goes_first_while_boost_is_on() {
    let rig = Rig::new().await;
    let slow = Manners {
        hang_after: Some(1_000),
        ..Manners::default()
    };
    let server = serve(video(5_000), slow).await;
    let busy = rig
        .add(&format!("{}/Other%20-%2001.mkv", server.url))
        .await
        .unwrap();
    let late = rig
        .add(&format!("{}/Frieren%20-%2031.mkv", server.url))
        .await
        .unwrap();
    let early = rig
        .add(&format!("{}/Frieren%20-%2030.mkv", server.url))
        .await
        .unwrap();
    assert!(early.boosted);
    assert!(early.queue_pos < rig.get(late.id).await.queue_pos);
    rig.pause(busy.id).await;
    assert_eq!(rig.get(early.id).await.state, TorrentState::Downloading);
}

#[tokio::test]
async fn pause_all_stops_them_and_resume_all_brings_them_back() {
    let rig = Rig::new().await;
    let slow = Manners {
        hang_after: Some(2_000),
        ..Manners::default()
    };
    let server = serve(video(5_000), slow).await;
    let row = rig.add(&format!("{}/a.mkv", server.url)).await.unwrap();
    rig.until(row.id, |row| row.done_bytes == 2_000).await;

    let torrents = &rig.engine.torrents;
    torrents.pause_all(None, &rig.db).await.unwrap();
    let held = rig.until_state(row.id, TorrentState::Queued).await;
    assert_eq!(held.done_bytes, 2_000);
    let list = rig.engine.list(&rig.db, None).await.unwrap();
    assert_eq!(list.hold, Some(Hold::PauseAll));

    torrents.resume_all(None, &rig.db, 3).await.unwrap();
    rig.until(row.id, |row| row.done_bytes == 4_000).await;
}

#[tokio::test]
async fn a_page_a_program_and_a_missing_file_are_refused() {
    let rig = Rig::new().await;
    let page = serve(
        b"<html>".to_vec(),
        Manners {
            content_type: Some("text/html; charset=utf-8"),
            ..Manners::default()
        },
    )
    .await;
    let code = |result: Result<DirectTransfer, IpcError>| result.unwrap_err().code;
    assert_eq!(
        code(rig.add(&format!("{}/a.mkv", page.url)).await),
        "not_a_file"
    );

    let server = serve(video(1_000), Manners::default()).await;
    for name in ["setup.exe", "a.mkv.exe", "a.cbz"] {
        assert_eq!(
            code(rig.add(&format!("{}/{name}", server.url)).await),
            "safety_blocked",
            "{name}"
        );
    }
    assert_eq!(
        code(rig.add(&format!("{}/a.torrent", server.url)).await),
        "torrent_file"
    );

    let gone = serve(
        Vec::new(),
        Manners {
            status: Some(404),
            ..Manners::default()
        },
    )
    .await;
    assert_eq!(
        code(rig.add(&format!("{}/a.mkv", gone.url)).await),
        "host_refused"
    );
    assert!(
        rig.engine
            .list(&rig.db, None)
            .await
            .unwrap()
            .transfers
            .is_empty()
    );
}

#[tokio::test]
async fn a_program_with_the_name_of_a_video_stays_in_quarantine() {
    let rig = Rig::new().await;
    let mut body = video(4_000);
    body[..2].copy_from_slice(b"MZ");
    let server = serve(body, Manners::default()).await;
    let row = rig.add(&format!("{}/a.mkv", server.url)).await.unwrap();
    let held = rig.until_state(row.id, TorrentState::Error).await;
    assert_eq!(held.error.as_deref(), Some("safety: program: a.mkv"));
    assert_eq!(held.folder, None);
    assert!(disk::quarantine_dir(rig.dir.path(), &row.key).exists());
    assert_eq!(rig.resume(row.id).await.unwrap_err().code, "safety_blocked");

    // Another look finds the same, on the list or taken off it, and puts it there again.
    for _ in 0..2 {
        rig.engine.check_again(None, &rig.db, row.id).await.unwrap();
        let held = rig.until_state(row.id, TorrentState::Error).await;
        assert_eq!(held.error.as_deref(), Some("safety: program: a.mkv"));
        let known = crate::safety::list_known(&rig.db).await.unwrap();
        assert!(!known.is_empty());
        let ids: Vec<i64> = known.iter().map(|one| one.id).collect();
        crate::safety::forget_known(&rig.db, &ids).await.unwrap();
    }

    rig.engine
        .remove(None, &rig.db, &rig.settings, row.id, false)
        .await
        .unwrap();
    assert!(!disk::quarantine_dir(rig.dir.path(), &row.key).exists());
}

#[tokio::test]
async fn a_file_that_cannot_be_filed_waits_for_resume() {
    let rig = Rig::new().await;
    let server = serve(video(4_000), Manners::default()).await;
    // A file where the library folder belongs.
    std::fs::write(rig.dir.path().join("Anime"), b"").unwrap();
    let row = rig.add(&format!("{}/a.mkv", server.url)).await.unwrap();
    let stopped = rig.until_state(row.id, TorrentState::Error).await;
    assert!(stopped.error.unwrap().starts_with("filing: "));
    let asked = server.requests.load(Ordering::SeqCst);

    std::fs::remove_file(rig.dir.path().join("Anime")).unwrap();
    rig.resume(row.id).await.unwrap();
    let done = rig.until_state(row.id, TorrentState::Completed).await;
    assert!(PathBuf::from(done.folder.unwrap()).is_file());
    assert_eq!(server.requests.load(Ordering::SeqCst), asked, "not again");
}

#[tokio::test]
async fn a_restart_goes_on_with_what_is_on_the_disk() {
    let rig = Rig::new().await;
    let slow = Manners {
        hang_after: Some(30_000),
        ..Manners::default()
    };
    let server = serve(video(90_000), slow).await;
    let row = rig.add(&format!("{}/a.mkv", server.url)).await.unwrap();
    rig.until(row.id, |row| row.done_bytes == 30_000).await;
    // What a crash leaves: the row says it is running, and nobody is.
    {
        let mut queue = rig.engine.queue.lock().await;
        queue
            .running
            .remove(&row.id)
            .unwrap()
            .finish()
            .await
            .end
            .unwrap();
    }
    let again = DirectEngine::new(rig.dir.path().to_path_buf(), rig.engine.torrents.clone());
    assert!(again.recover(&rig.db).await.unwrap().is_empty());
    let rows = again.list(&rig.db, None).await.unwrap().transfers;
    assert_eq!(
        (rows[0].state, rows[0].done_bytes),
        (TorrentState::Queued, 30_000)
    );
}
