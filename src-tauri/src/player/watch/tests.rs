//! What needs no window. The tests with `ignore` play a made-up episode with the real libmpv, without sound and picture:
//! `ENTEN_TEST_LIBMPV` is its folder (with `mpv/libmpv-2.dll` in it), `ENTEN_TEST_EPISODE` a one minute video with
//! Japanese and English sound, English and Spanish subtitles, and the chapters *Opening* (5 to 15) and *Ending* (50 on).

use super::*;
use crate::db::{self, Priority};
use crate::player::{PlayState, start_of};

#[test]
fn a_jump_that_comes_out_too_late_is_seen() {
    let aim = Aim::at(12.0);
    assert!(!aim.missed(12.02, 0.2));
    // Three seconds went by since, and it plays.
    assert!(!aim.missed(15.0, 3.0));
    assert!(aim.missed(20.8, 0.2));
    // Earlier is fine: that is how mpv goes to a picture that is not there.
    assert!(!aim.missed(11.0, 0.2));
}

#[test]
fn the_page_and_rust_use_the_same_words() {
    let read = |text: &str| serde_json::from_str::<PlayerAction>(text);
    assert!(matches!(
        read(r#"{"do":"seek","toS":12.5}"#),
        Ok(PlayerAction::Seek { to_s }) if to_s == 12.5
    ));
    assert!(matches!(
        read(r#"{"do":"subs","track":null}"#),
        Ok(PlayerAction::Subs { track: None })
    ));
    assert!(matches!(read(r#"{"do":"play"}"#), Ok(PlayerAction::Play)));
    assert!(matches!(
        read(r#"{"do":"delay","of":"subs","ms":-250}"#),
        Ok(PlayerAction::Delay {
            of: TrackKind::Subs,
            ms: -250
        })
    ));
    assert!(matches!(
        read(r#"{"do":"loop","fromS":5,"toS":null}"#),
        Ok(PlayerAction::Loop {
            from_s: Some(5.0),
            to_s: None
        })
    ));
    assert!(matches!(
        read(r#"{"do":"onlyhere","on":true}"#),
        Ok(PlayerAction::OnlyHere { on: true })
    ));
    assert!(matches!(
        read(r#"{"do":"frame","forward":false}"#),
        Ok(PlayerAction::Frame { forward: false })
    ));
    // Kept, unless it says that it is only for now.
    assert!(matches!(
        read(r#"{"do":"speed","rate":1.5}"#),
        Ok(PlayerAction::Speed { once: false, .. })
    ));
    assert!(matches!(
        read(r#"{"do":"speed","rate":2,"once":true}"#),
        Ok(PlayerAction::Speed { once: true, .. })
    ));
    assert!(matches!(
        read(r#"{"do":"finish"}"#),
        Ok(PlayerAction::Finish)
    ));
    // No way to give mpv a command of its own.
    assert!(read(r#"{"do":"command","words":["run","calc"]}"#).is_err());

    let state = WatchState {
        file_id: None,
        name: "Film".into(),
        unit_id: None,
        series_id: None,
        paused: false,
        ended: false,
        position_s: 1.0,
        duration_s: Some(2.0),
        volume: 100.0,
        loudest: 150.0,
        muted: false,
        speed: 1.0,
        delays: Delays::default(),
        r#loop: Loop::default(),
        tracks: vec![],
        marks: vec![],
        chapters: vec![],
        anime4k: Preset::Off,
        video: None,
        sound: Sound {
            device: String::new(),
            untouched: false,
            dialogue: Dialogue::Off,
        },
    };
    let sent = serde_json::to_value(state).unwrap();
    for key in ["fileId", "positionS", "durationS", "loop", "sound"] {
        assert!(sent.get(key).is_some(), "{key}");
    }
}

#[tokio::test]
async fn only_a_video_that_is_on_the_computer_opens() {
    let dir = tempfile::tempdir().unwrap();
    let at = |name: &str, bytes: &[u8]| {
        let path = dir.path().join(name);
        std::fs::write(&path, bytes).unwrap();
        path
    };
    let film = at("Film.mkv", &[0x1A, 0x45, 0xDF, 0xA3, 0, 0, 0, 0]);
    assert_eq!(video_at(&film).await.unwrap(), film);
    let code = async |path: &Path| video_at(path).await.unwrap_err().code;
    for name in ["disc.iso", "list.m3u8", "disc.cue", "BDMV.mpls", "plain"] {
        assert_eq!(code(&at(name, b"x")).await, "video_kind", "{name}");
    }
    for url in [
        "https://example.com/a.mkv",
        "bd://longest",
        "dvd://1",
        "a.mkv",
        r"C:\x\https://example.com/a.mkv",
    ] {
        assert_eq!(code(Path::new(url)).await, "video_kind", "{url}");
    }
    assert_eq!(code(&dir.path().join("gone.mkv")).await, "file_missing");
    let folder = dir.path().join("folder.mkv");
    std::fs::create_dir(&folder).unwrap();
    assert_eq!(code(&folder).await, "file_missing");
    let list = at("list.mkv", b"#EXTM3U\nhttp://127.0.0.1/a.ts");
    assert_eq!(code(&list).await, "file_unsafe");
}

struct Rig {
    dir: tempfile::TempDir,
    db: Db,
    episode: PathBuf,
}

impl Rig {
    /// Two episodes, each with its file.
    async fn new() -> Self {
        let episode = std::env::var("ENTEN_TEST_EPISODE").expect("set ENTEN_TEST_EPISODE");
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'Show', 0, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        for id in [1, 2] {
            let path = dir.path().join(format!("Ñandú - 0{id}.mkv"));
            std::fs::copy(&episode, &path).unwrap();
            db.execute(
                Priority::User,
                sqlx::query("INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES (?1, ?2, 1, 0, 1, ?1, 0)")
                    .bind(id)
                    .bind(path.to_string_lossy().into_owned()),
            )
            .await
            .unwrap();
        }
        Self {
            dir,
            db,
            episode: episode.into(),
        }
    }

    /// Plays an episode for some seconds of real time, and gives what the page was told.
    async fn play(
        &self,
        file: i64,
        speed: &str,
        seconds: u64,
        done: bool,
    ) -> (f64, Vec<(PlayState, bool)>) {
        let item = item(&self.db, file, true).await.unwrap();
        let start = start_of(&item, 0.85);
        let (mpv, mut signals) = opened(&item.path, start).await;
        mpv.set("speed", speed).unwrap();
        mpv.set("pause", "no").unwrap();
        let told = Mutex::new(Vec::new());
        let sitting = Sitting {
            library: None,
            db: self.db.clone(),
            item,
            kind: PlayerKind::Enten,
            start_s: start,
            watched_at: 0.85,
            frames: Some(self.dir.path().join("frames")),
            done: Arc::new(AtomicBool::new(done)),
        };
        let control = Control::Enten(Inside {
            mpv: Arc::clone(&mpv),
        });
        let closed = tokio::time::sleep(Duration::from_secs(seconds));
        sitting
            .follow(closed, control, |kept| {
                if let Kept::Event(event) = kept {
                    told.lock().push((event.state, event.watched));
                }
            })
            .await;
        mpv.close();
        while signals.recv().await.is_some() {}
        (start, told.into_inner())
    }

    async fn progress(&self, unit: i64) -> Option<(Option<f64>, f64, bool)> {
        sqlx::query_as("SELECT position_s, fraction, completed FROM progress WHERE unit_id = ?1")
            .bind(unit)
            .fetch_optional(&self.db.reader)
            .await
            .unwrap()
    }
}

#[test]
fn the_mini_player_has_a_place_that_makes_sense() {
    let place = |json: Value| serde_json::from_value::<Place>(json);
    let corner = serde_json::json!({ "x": 1200, "y": -4, "width": 320, "height": 180 });
    assert!(place(corner).unwrap().is_sane());
    let nothing = serde_json::json!({ "x": 0, "y": 0, "width": 0, "height": 180 });
    assert!(!place(nothing).unwrap().is_sane());
    let vast = serde_json::json!({ "x": 0, "y": 0, "width": 320, "height": 2_000_000 });
    assert!(!place(vast).unwrap().is_sane());
    assert!(place(serde_json::json!({ "x": 0.5, "y": 0, "width": 320, "height": 180 })).is_err());
}

/// A player that hangs is given up; one that is slow is not.
#[tokio::test]
async fn a_player_that_hangs_is_noticed() {
    let within = Duration::from_millis(40);
    let slow = || std::thread::sleep(Duration::from_millis(60));
    let watched = tokio::time::timeout(Duration::from_millis(900), silent(slow, within)).await;
    assert!(watched.is_err(), "it still answers");

    let (hold, held) = std::sync::mpsc::channel::<()>();
    let held = Arc::new(parking_lot::Mutex::new(held));
    let hangs = move || {
        let _ = held.lock().recv();
    };
    let watched = tokio::time::timeout(Duration::from_secs(5), silent(hangs, within)).await;
    drop(hold);
    assert!(watched.is_ok(), "it has hung for long enough");
}

fn library() -> PathBuf {
    let folder = std::env::var("ENTEN_TEST_LIBMPV").expect("set ENTEN_TEST_LIBMPV");
    mpv::file(Path::new(&folder)).expect("no libmpv there")
}

async fn opened(path: &Path, start: f64) -> (Arc<Mpv>, UnboundedReceiver<Signal>) {
    let settings = crate::player::tests::settings(serde_json::json!({})).await;
    let mut options = options(&settings);
    options.extend([
        ("vo", "null".into()),
        ("ao", "null".into()),
        ("start", format!("{start:.3}")),
    ]);
    let (mpv, mut signals) = Mpv::new(&library(), &options).unwrap();
    loaded(&mpv, path, &mut signals).await.unwrap();
    (mpv, signals)
}

fn selected(mpv: &Mpv, kind: TrackKind) -> Option<String> {
    tracks::read(&mpv.get("track-list").unwrap())
        .into_iter()
        .find(|track| track.kind == kind && track.selected)
        .and_then(|track| track.lang)
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs libmpv"]
async fn an_episode_is_left_goes_on_and_is_watched() {
    let rig = Rig::new().await;
    let (start, told) = rig.play(1, "1", 9, false).await;
    assert_eq!(start, 0.0);
    assert_eq!(told.first(), Some(&(PlayState::Opening, false)));
    assert_eq!(told.last(), Some(&(PlayState::Ended, false)));
    let (position, fraction, done) = rig.progress(1).await.unwrap();
    let position = position.unwrap();
    // The last look is taken as it closes, so nothing of it is lost.
    assert!(position > 7.5 && position < 10.0, "{position}");
    assert!(!done && (fraction - position / 60.0).abs() < 0.01);
    let picture = std::fs::metadata(rig.dir.path().join("frames").join("1.jpg"));
    println!("picture: {:?}", picture.map(|file| file.len()));

    // From there to the ending, which is where the rest does not matter.
    let (again, told) = rig.play(1, "2", 24, false).await;
    assert_eq!(again, position);
    assert_eq!(told.last(), Some(&(PlayState::Ended, true)));
    assert_eq!(rig.progress(1).await, Some((None, 1.0, true)));
    assert_eq!(rig.progress(2).await, None);
    // Going on to the next one finishes it, wherever it was.
    let (_, told) = rig.play(2, "1", 3, true).await;
    assert_eq!(told.last(), Some(&(PlayState::Ended, true)));
    assert_eq!(rig.progress(2).await, Some((None, 1.0, true)));
    let players: Vec<Option<String>> = sqlx::query_scalar("SELECT player FROM history")
        .fetch_all(&rig.db.reader)
        .await
        .unwrap();
    assert!(!players.is_empty() && players.iter().all(|by| by.as_deref() == Some("enten")));
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs libmpv"]
async fn the_next_episode_gets_the_same_tracks_and_marks() {
    let rig = Rig::new().await;
    let path = item(&rig.db, 1, true).await.unwrap().path;
    let (mpv, _signals) = opened(&path, 0.0).await;
    let tracks = tracks::read(&mpv.get("track-list").unwrap());
    assert_eq!(tracks.len(), 4, "{tracks:?}");
    let spanish = tracks
        .iter()
        .find(|track| track.kind == TrackKind::Subs && track.lang.as_deref() == Some("spa"));
    let pick = Pick::of(spanish).unwrap();
    opened::picked_for_series(&rig.db, 1, TrackKind::Subs, &pick)
        .await
        .unwrap();
    let marks = marks::from_chapters(&marks::chapters(&mpv.get("chapter-list").unwrap()), 60.0);
    let found: Vec<_> = marks
        .iter()
        .map(|mark| (mark.kind, mark.start_s, mark.end_s))
        .collect();
    assert_eq!(
        found,
        [(MarkType::Op, 5.0, 15.0), (MarkType::Ed, 50.0, 60.0)]
    );
    mpv.close();

    let next = item(&rig.db, 2, true).await.unwrap().path;
    let (mpv, _signals) = opened(&next, 0.0).await;
    let Picks { audio, subs, .. } = opened::of_series(&rig.db, 1).await.unwrap();
    let tracks = tracks::read(&mpv.get("track-list").unwrap());
    let prefer = ["ja".to_owned()];
    assert_eq!(audio, None);
    for (kind, name, pick) in [
        (TrackKind::Audio, "aid", audio),
        (TrackKind::Subs, "sid", subs),
    ] {
        let Choice::Track(id) = tracks::choose(&tracks, kind, pick.as_ref(), &prefer, true) else {
            panic!("no track");
        };
        mpv.set(name, &id.to_string()).unwrap();
    }
    assert_eq!(selected(&mpv, TrackKind::Audio).as_deref(), Some("jpn"));
    assert_eq!(selected(&mpv, TrackKind::Subs).as_deref(), Some("spa"));
    mpv.close();
}

/// mpv takes every filter Enten can ask for, and the volume of one that is there changes without a new one.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs libmpv"]
async fn the_sound_goes_through_the_filters() {
    let rig = Rig::new().await;
    let path = item(&rig.db, 1, true).await.unwrap().path;
    let (mpv, _signals) = opened(&path, 0.0).await;
    mpv.set("pause", "no").unwrap();
    for level in [Dialogue::Off, Dialogue::More, Dialogue::Most] {
        for layout in ["stereo", "5.1(side)"] {
            mpv.set("af", &sound::filters(180.0, level, layout))
                .unwrap();
            tokio::time::sleep(Duration::from_millis(400)).await;
            let words = ["af-command", sound::LABEL, "volume", "1.2100", sound::GAIN];
            mpv.command(&words).unwrap();
            // A filter that fails takes the sound away.
            assert!(mpv.get("audio-out-params/format").is_some(), "{level:?}");
        }
    }
    mpv.close();
}

/// Even when a list gets past the look at how the file starts, mpv does not go where it leads.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs libmpv"]
async fn nothing_leads_to_the_network() {
    let rig = Rig::new().await;
    let trap = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    trap.set_nonblocking(true).unwrap();
    let port = trap.local_addr().unwrap().port();
    let url = format!("http://127.0.0.1:{port}/a.mkv");
    let lists = [
        ("list.m3u8", format!("#EXTM3U\n#EXTINF:5,\n{url}\n")),
        (
            "hls.mkv",
            format!("#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,\n{url}\n#EXT-X-ENDLIST\n"),
        ),
        ("list.pls", format!("[playlist]\nFile1={url}\n")),
        ("list.edl", format!("# mpv EDL v0\n{url}\n")),
        (
            "list.cue",
            format!("FILE \"{url}\" WAVE\nTRACK 01 AUDIO\nINDEX 01 00:00:00\n"),
        ),
    ];
    let mut reached = Vec::new();
    for (name, text) in lists {
        let path = rig.dir.path().join(name);
        std::fs::write(&path, text).unwrap();
        let options = [
            ("vo", "null".to_owned()),
            ("ao", "null".into()),
            ("idle", "yes".into()),
        ];
        let (mpv, mut signals) = Mpv::new(&library(), &options).unwrap();
        mpv.command(&["loadfile", &path.to_string_lossy()]).unwrap();
        tokio::time::sleep(Duration::from_millis(1500)).await;
        if trap.accept().is_ok() {
            reached.push(name);
        }
        mpv.close();
        while signals.recv().await.is_some() {}
    }
    assert!(reached.is_empty(), "{reached:?}");
    assert!(rig.episode.is_file());
}
