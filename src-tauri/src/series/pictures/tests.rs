use std::sync::atomic::{AtomicUsize, Ordering};

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use super::super::covers::{cover_base, cover_sql};
use super::*;
use crate::db::{self, Priority};

const JPEG: &[u8] = &[0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];

/// Answers `/ok…` with a picture, `/html` with a page, `/busy` with 503 and the rest with 404.
struct Host {
    at: String,
    asked: Arc<AtomicUsize>,
    /// The most requests that were open together.
    most: Arc<AtomicUsize>,
}

async fn host() -> Host {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let at = format!("http://{}", listener.local_addr().unwrap());
    let (asked, most) = (Arc::new(AtomicUsize::new(0)), Arc::new(AtomicUsize::new(0)));
    let (count, top, open) = (asked.clone(), most.clone(), Arc::new(AtomicUsize::new(0)));
    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let (count, top, open) = (count.clone(), top.clone(), open.clone());
            tokio::spawn(async move {
                let mut request = vec![0; 4096];
                let read = socket.read(&mut request).await.unwrap_or(0);
                count.fetch_add(1, Ordering::SeqCst);
                top.fetch_max(open.fetch_add(1, Ordering::SeqCst) + 1, Ordering::SeqCst);
                tokio::time::sleep(Duration::from_millis(30)).await;
                let line = String::from_utf8_lossy(&request[..read]).into_owned();
                let (status, body): (_, &[u8]) = match line.split(' ').nth(1).unwrap_or("") {
                    path if path.starts_with("/ok") => ("200 OK", JPEG),
                    "/html" => ("200 OK", b"<html>"),
                    "/busy" => ("503 Busy", b""),
                    _ => ("404 Not Found", b""),
                };
                let head = format!(
                    "HTTP/1.1 {status}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
                    body.len()
                );
                open.fetch_sub(1, Ordering::SeqCst);
                let _ = socket.write_all(&[head.as_bytes(), body].concat()).await;
            });
        }
    });
    Host { at, asked, most }
}

struct Rig {
    dir: tempfile::TempDir,
    db: Db,
    pictures: Pictures,
    client: Client,
}

impl Rig {
    /// Series 1 and 2 are in the library, 3 is not, and 4 left it.
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, cover_url, banner_url, created_at, updated_at) \
             SELECT value, 'anime', 'x', 'https://s4.anilist.co/c/' || value || '.jpg', 'https://s4.anilist.co/b/' || value || '.png', 0, 0 \
             FROM json_each('[1, 2, 3, 4]')",
            "INSERT INTO library_items (series_id, added_at, updated_at, deleted_at) VALUES (1, 0, 0, NULL), (2, 0, 5, NULL), (4, 0, 0, 9)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        Self {
            pictures: Pictures::new(dir.path()),
            client: Client::builder().no_proxy().build().unwrap(),
            dir,
            db,
        }
    }

    fn file(&self, url: &str) -> PathBuf {
        self.dir.path().join("images/series").join(name_of(url))
    }

    fn put(&self, name: &str, days: u64) {
        let path = self.dir.path().join("images/series").join(name);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, JPEG).unwrap();
        let file = File::options().write(true).open(path).unwrap();
        file.set_modified(SystemTime::now() - DAY * days as u32)
            .unwrap();
    }

    async fn shown(&self, series: i64) -> (String, String) {
        sqlx::query_as(concat!(
            "SELECT ",
            cover_sql!(),
            ", ",
            banner_sql!(),
            " FROM series s WHERE s.id = ?1"
        ))
        .bind(series)
        .fetch_one(&self.db.reader)
        .await
        .unwrap()
    }
}

#[tokio::test]
async fn only_the_library_gets_the_apps_own_addresses() {
    let rig = Rig::new().await;
    let base = cover_base!();
    assert_eq!(
        rig.shown(1).await,
        (
            format!("{base}1/cover?v=s4.anilist.co/c/1.jpg"),
            format!("{base}1/banner?v=s4.anilist.co/b/1.png")
        )
    );
    for away in [3, 4] {
        let at = |kind: &str, end: &str| format!("https://s4.anilist.co/{kind}/{away}.{end}");
        assert_eq!(rig.shown(away).await, (at("c", "jpg"), at("b", "png")));
    }
    // A new picture has a new address, and one from somewhere else stays as it is.
    let sql = "UPDATE series SET cover_url = 'https://s4.anilist.co/c/new.jpg', banner_url = 'https://x.example/b.png' WHERE id = 1";
    rig.db
        .execute(Priority::User, sqlx::query(sql))
        .await
        .unwrap();
    assert_eq!(
        rig.shown(1).await,
        (
            format!("{base}1/cover?v=s4.anilist.co/c/new.jpg"),
            "https://x.example/b.png".into()
        )
    );
    assert_eq!(asked_for("/1/cover"), Some((1, Kind::Cover)));
    assert_eq!(asked_for("/1/banner"), Some((1, Kind::Banner)));
    for path in ["/1", "/x/cover", "/1/cover/2", "/1/../2", "/"] {
        assert_eq!(asked_for(path), None, "{path}");
    }
    assert_eq!(url_of(&rig.db, 1, Kind::Banner).await.unwrap(), None);
}

#[tokio::test]
async fn a_picture_is_fetched_once() {
    let (rig, host) = (Rig::new().await, host().await);
    let url = format!("{}/ok.jpg", host.at);
    let (one, two, three) = tokio::join!(
        rig.pictures.give(Some(&rig.client), &url),
        rig.pictures.give(Some(&rig.client), &url),
        rig.pictures.bring(&rig.client, &url)
    );
    for given in [
        one,
        two,
        three,
        rig.pictures.give(Some(&rig.client), &url).await,
    ] {
        assert_eq!(given.as_deref(), Ok(JPEG));
    }
    assert_eq!(host.asked.load(Ordering::SeqCst), 1);
    assert_eq!(
        rig.pictures.room().await.unwrap(),
        Room { files: 1, bytes: 7 }
    );
    assert!(rig.pictures.0.coming.lock().is_empty());
    // The file is not whole: it comes again.
    std::fs::write(rig.file(&url), b"").unwrap();
    assert!(rig.pictures.give(Some(&rig.client), &url).await.is_ok());
    assert_eq!(host.asked.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn what_does_not_come_is_not_asked_for_over_and_over() {
    let (rig, host) = (Rig::new().await, host().await);
    for path in ["/gone.jpg", "/html"] {
        let url = format!("{}{path}", host.at);
        for _ in 0..3 {
            let given = rig.pictures.give(Some(&rig.client), &url).await;
            assert!(matches!(given, Err(Miss::Wrong(_))), "{path}: {given:?}");
        }
    }
    assert_eq!(host.asked.load(Ordering::SeqCst), 2);
    // Busy: nothing else is asked for a while either.
    for path in ["/busy", "/ok.jpg"] {
        let given = rig
            .pictures
            .give(Some(&rig.client), &format!("{}{path}", host.at))
            .await;
        assert!(matches!(given, Err(Miss::Away(_))), "{path}: {given:?}");
    }
    assert_eq!(host.asked.load(Ordering::SeqCst), 3);
    assert_eq!(rig.pictures.room().await.unwrap(), Room::default());
}

#[tokio::test]
async fn the_library_is_fetched_two_at_a_time() {
    let (rig, host) = (Rig::new().await, host().await);
    // As if AniList were there.
    let client = Client::builder()
        .proxy(reqwest::Proxy::custom({
            let at = host.at.clone();
            move |_| Some(at.clone())
        }))
        .build()
        .unwrap();
    let list = needed(&rig.db).await.unwrap();
    // Covers first, and the series that was used last before the others.
    let ends: Vec<&str> = list
        .iter()
        .map(|url| url.trim_start_matches("https://s4.anilist.co/"))
        .collect();
    assert_eq!(ends, ["c/2.jpg", "c/1.jpg", "b/2.png", "b/1.png"]);
    // https through a proxy that is none: AniList is away, and only the first two were tried.
    assert!(!rig.pictures.settle(&rig.db, &client, true).await.unwrap());
    assert!(host.asked.load(Ordering::SeqCst) <= 2);

    assert!(host.most.load(Ordering::SeqCst) <= 2);

    for url in &list {
        rig.put(&name_of(url), 0);
    }
    // After a change of the library, and at the start: both see that nothing is missing.
    let asked = host.asked.load(Ordering::SeqCst);
    assert!(rig.pictures.settle(&rig.db, &client, false).await.unwrap());
    assert!(rig.pictures.settle(&rig.db, &client, true).await.unwrap());
    assert_eq!(host.asked.load(Ordering::SeqCst), asked);
}

#[tokio::test]
async fn a_picture_nobody_needs_goes_after_thirty_days() {
    let rig = Rig::new().await;
    let of = |url: &str| name_of(url);
    let needed = of("https://s4.anilist.co/c/1.jpg");
    let (left, long_ago) = (
        of("https://s4.anilist.co/c/4.jpg"),
        of("https://s4.anilist.co/c/9.jpg"),
    );
    rig.put(&needed, 400);
    rig.put(&left, 29);
    rig.put(&long_ago, 31);
    rig.put(&format!("{needed}.part"), 2);
    rig.put("of the user.jpg", 400);
    let folder = rig.dir.path().join("images/series");
    let list = HashSet::from([needed.clone()]);
    assert_eq!(sweep(&folder, &list, SystemTime::now()).unwrap(), 2);
    let there = |name: &str| folder.join(name).is_file();
    assert!(there(&needed) && there(&left) && there("of the user.jpg"));
    assert!(!there(&long_ago) && !there(&format!("{needed}.part")));
    // What is kept is known from the list of the folder: the pictures, and not a file of the user.
    let kept = HashSet::from([needed.clone(), left.clone()]);
    assert_eq!(kept_names(&folder).unwrap(), kept);
    assert!(kept_names(&folder.join("none")).unwrap().is_empty());
    // It was needed today: its thirty days start now.
    let soon = SystemTime::now() + DAY * 29;
    assert_eq!(sweep(&folder, &HashSet::new(), soon).unwrap(), 1);
    assert!(there(&needed) && !there(&left));
    assert_eq!(sweep(&folder.join("none"), &list, soon).unwrap(), 0);
}

#[tokio::test]
async fn the_media_panel_gets_the_file() {
    let rig = Rig::new().await;
    let at = concat!(cover_base!(), "1/cover?v=s4.anilist.co/c/1.jpg");
    assert_eq!(rig.pictures.for_system(&rig.db, at).await, None);
    let name = name_of("https://s4.anilist.co/c/1.jpg");
    rig.put(&name, 0);
    let file = rig.pictures.for_system(&rig.db, at).await.unwrap();
    assert!(
        file.starts_with("file://") && file.ends_with(&name),
        "{file}"
    );
    // The user's own cover is in the database.
    let own = concat!(cover_base!(), "1?v=5");
    assert_eq!(rig.pictures.for_system(&rig.db, own).await, None);
}

#[test]
fn a_file_is_named_after_its_address() {
    let one = name_of("https://s4.anilist.co/c/1.JPG?x=1");
    assert!(is_own(&one) && one.ends_with(".jpg") && one.len() == 36);
    assert_ne!(one, name_of("https://s4.anilist.co/c/1.JPG?x=2"));
    assert!(name_of("https://s4.anilist.co/c/1").ends_with(".img"));
    assert!(!is_own("1.jpg") && !is_own("notes about the covers of my library.txt"));
}

#[tokio::test]
async fn in_local_only_what_is_kept_is_given() {
    let (rig, host) = (Rig::new().await, host().await);
    let url = format!("{}/ok/1.jpg", host.at);
    assert!(rig.pictures.give(None, &url).await.is_err());
    assert_eq!(host.asked.load(Ordering::SeqCst), 0);
    rig.pictures.give(Some(&rig.client), &url).await.unwrap();
    assert_eq!(rig.pictures.give(None, &url).await.unwrap(), JPEG);
    assert_eq!(host.asked.load(Ordering::SeqCst), 1);
}
