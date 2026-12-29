use std::time::Instant;

use super::control::Control;
use super::*;
use crate::db;

struct Rig {
    dir: tempfile::TempDir,
    db: Db,
}

impl Rig {
    /// Three episodes: one alone, and two in one file.
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, total_units, status, created_at, updated_at) VALUES \
             (1, 'anime', 'Show', 3, 'FINISHED', 0, 0), (2, 'manga', 'Book', NULL, 'RELEASING', 0, 0)",
            "INSERT INTO units (id, series_id, kind, number, duration_s) VALUES (1, 1, 'episode', 1, 1440), \
             (2, 1, 'episode', 2, NULL), (3, 1, 'episode', 3, NULL), (4, 1, 'episode', 2.5, NULL)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        Self { dir, db }
    }

    async fn file(
        &self,
        id: i64,
        name: &str,
        bytes: &[u8],
        unit: Option<i64>,
        to: Option<f64>,
    ) -> PathBuf {
        let path = self.dir.path().join(name);
        std::fs::write(&path, bytes).unwrap();
        self.db
            .execute(
                Priority::User,
                sqlx::query(
                    "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, unit_to, seen_at) VALUES (?1, ?2, 1, 0, 1, ?3, ?4, 0)",
                )
                .bind(id)
                .bind(path.to_string_lossy().into_owned())
                .bind(unit)
                .bind(to),
            )
            .await
            .unwrap();
        path
    }

    async fn code(&self, file: i64, hide18: bool) -> String {
        item(&self.db, file, hide18).await.unwrap_err().code
    }

    async fn progress(&self, unit: i64) -> Option<(Option<f64>, f64, bool)> {
        sqlx::query_as("SELECT position_s, fraction, completed FROM progress WHERE unit_id = ?1")
            .bind(unit)
            .fetch_optional(&self.db.reader)
            .await
            .unwrap()
    }
}

pub(super) async fn settings(player: serde_json::Value) -> Settings {
    let dir = tempfile::tempdir().unwrap();
    let folder = dir.path().to_string_lossy().into_owned();
    let folders = crate::settings::Folders {
        anime: folder.clone(),
        manga: folder,
        more: Default::default(),
    };
    let store = SettingsStore::new(dir.path().join("settings.json"), folders);
    let mut settings = Settings::clone(&*store.get().await.unwrap());
    settings.player = player.as_object().unwrap().clone();
    settings
}

#[tokio::test]
async fn only_a_video_that_is_there_opens() {
    let rig = Rig::new().await;
    let path = rig.file(1, "Show - 01.mkv", b"x", Some(1), None).await;
    rig.file(2, "Book.cbz", b"x", None, None).await;
    assert_eq!(rig.code(9, true).await, "not_found");
    assert_eq!(rig.code(2, true).await, "invalid_args");

    let found = item(&rig.db, 1, true).await.unwrap();
    assert_eq!(
        (found.units.as_slice(), found.length_s),
        (&[1][..], Some(1440.0))
    );
    assert_eq!(name_of(&found), "Show - 1");
    // It says it is a video and is not.
    assert_eq!(check(&path).await.unwrap_err().code, "file_unsafe");

    let adult = sqlx::query("UPDATE series SET metadata_json = '{\"adult\":true}' WHERE id = 1");
    rig.db.execute(Priority::User, adult).await.unwrap();
    assert_eq!(rig.code(1, true).await, "not_found");
    assert!(item(&rig.db, 1, false).await.is_ok());

    std::fs::remove_file(path).unwrap();
    assert_eq!(rig.code(1, false).await, "file_missing");
}

#[tokio::test]
async fn it_goes_on_where_it_was_left() {
    let rig = Rig::new().await;
    rig.file(1, "Show - 02-03.mkv", b"x", Some(2), Some(3.0))
        .await;
    let mut found = item(&rig.db, 1, true).await.unwrap();
    // Episode 2.5 is not in a file that says 2 to 3.
    assert_eq!(found.units, [2, 3]);
    assert_eq!(start_of(&found, 0.85), 0.0);
    (found.left_at, found.fraction) = (Some(600.0), 0.5);
    assert_eq!(start_of(&found, 0.85), 600.0);
    (found.left_at, found.fraction) = (Some(1300.0), 0.9);
    assert_eq!(start_of(&found, 0.85), 0.0);
    (found.left_at, found.fraction) = (Some(3.0), 0.01);
    assert_eq!(start_of(&found, 0.85), 0.0);
}

#[tokio::test]
async fn each_series_can_have_its_own_player() {
    let rig = Rig::new().await;
    rig.file(1, "Show - 01.mkv", b"x", Some(1), None).await;
    save_for_series(&rig.db, 1, Some(PlayerKind::MpcHc))
        .await
        .unwrap();
    let picked = item(&rig.db, 1, true).await.unwrap().picked;
    assert_eq!(picked, Some(PlayerKind::MpcHc));
    save_for_series(&rig.db, 1, None).await.unwrap();
    assert_eq!(item(&rig.db, 1, true).await.unwrap().picked, None);
    for unknown in [2, 9] {
        let refused = save_for_series(&rig.db, unknown, None).await;
        assert_eq!(refused.unwrap_err().code, "not_found");
    }
}

#[tokio::test]
async fn the_picked_player_is_the_one_that_opens() {
    let code = |settings: &Settings, series| choose(settings, series).unwrap_err().code;
    assert_eq!(
        code(&settings(serde_json::json!({})).await, None),
        "player_not_set"
    );
    let none = settings(
        serde_json::json!({ "external": { "kind": "none", "path": "", "args": "{file}" } }),
    )
    .await;
    assert_eq!(code(&none, None), "player_not_set");

    let dir = tempfile::tempdir().unwrap();
    let program = dir.path().join("my player.exe");
    let own =
        settings(serde_json::json!({ "external": { "kind": "custom", "path": program } })).await;
    assert_eq!(code(&own, None), "player_not_found");
    std::fs::write(&program, "").unwrap();
    assert_eq!(choose(&own, None).unwrap(), (PlayerKind::Custom, program));

    assert_eq!(watched_at(&own), 0.85);
    assert_eq!(
        watched_at(&settings(serde_json::json!({ "watchedAt": 90 })).await),
        0.9
    );
    assert_eq!(
        watched_at(&settings(serde_json::json!({ "watchedAt": 3 })).await),
        0.5
    );
}

#[tokio::test]
async fn the_program_of_each_player_is_remembered() {
    let dir = tempfile::tempdir().unwrap();
    let place = |name: &str| dir.path().join(name);
    for name in ["mpv.exe", "mpc-be64.exe", "Little Player.exe"] {
        std::fs::write(place(name), "").unwrap();
    }
    let external = serde_json::json!({ "external": { "kind": "vlc", "path": "", "paths": {
        "mpv": place("mpv.exe"), "mpc-hc": place("mpc-be64.exe"), "custom": place("Little Player.exe"),
        "potplayer": place("gone.exe"), "iina": "not/a/whole/path", "enten": place("mpv.exe"), "other": 3,
    } } });
    let all = settings(external).await;
    // One series has mpv, though VLC is the one for everything.
    let mpv = choose(&all, Some(PlayerKind::Mpv)).unwrap();
    assert_eq!(mpv, (PlayerKind::Mpv, place("mpv.exe")));

    let vlc = PlayerFound {
        kind: PlayerKind::Vlc,
        name: "VLC".into(),
        path: "vlc".into(),
        follows: true,
    };
    let other = PlayerFound {
        kind: PlayerKind::Mpv,
        name: "mpv".into(),
        path: "another".into(),
        follows: true,
    };
    let listed = with_shown(vec![vlc, other], &picked(&all));
    let listed: Vec<_> = listed
        .iter()
        .map(|one| (one.name.as_str(), PathBuf::from(&one.path), one.follows))
        .collect();
    assert_eq!(
        listed,
        [
            ("VLC", "vlc".into(), true),
            ("mpv", place("mpv.exe"), true),
            ("MPC-BE", place("mpc-be64.exe"), true),
            ("Little Player", place("Little Player.exe"), false),
        ]
    );
}

#[tokio::test]
async fn pictures_go_once_the_episode_was_watched() {
    let rig = Rig::new().await;
    let folder = rig.dir.path().join("frames");
    std::fs::create_dir_all(folder.join("new-7")).unwrap();
    for name in ["1.jpg", "2.jpg", "3.jpg", "notes.txt"] {
        std::fs::write(folder.join(name), "x").unwrap();
    }
    let rows = "INSERT INTO progress (unit_id, fraction, completed, updated_at, frame_path) VALUES (1, 0.5, 0, 0, 'a'), (2, 1, 1, 0, 'b')";
    rig.db
        .execute(Priority::User, sqlx::query(rows))
        .await
        .unwrap();
    frames::sweep(&rig.db, &folder).await;
    let mut left: Vec<_> = std::fs::read_dir(&folder)
        .unwrap()
        .map(|file| file.unwrap().file_name().into_string().unwrap())
        .collect();
    left.sort();
    assert_eq!(left, ["1.jpg", "new-7", "notes.txt"]);
    // No folder yet is fine too.
    frames::sweep(&rig.db, &rig.dir.path().join("nowhere")).await;
}

/// With the real player: `program` names the variable with its program, and `ENTEN_TEST_CLIP` is a two minute video with
/// a chapter named *Ending* at 1:30. Use portable copies, so the user's own players are left alone.
async fn followed_from_where_it_was_left_to_the_ending(kind: PlayerKind, program: &str) {
    let (Ok(program), Ok(clip)) = (std::env::var(program), std::env::var("ENTEN_TEST_CLIP")) else {
        panic!("set {program} and ENTEN_TEST_CLIP");
    };
    // Two of them give no picture. Then Enten takes it, with the libmpv in this folder.
    let library = std::env::var("ENTEN_TEST_LIBMPV")
        .ok()
        .and_then(|folder| watch::probe::in_folder(Path::new(&folder)));
    let pictured = library.is_some() || !matches!(kind, PlayerKind::MpcHc | PlayerKind::Potplayer);
    let rig = Rig::new().await;
    let bytes = std::fs::read(&clip).unwrap();
    let path = rig
        .file(
            1,
            "Ñandú & Co - 02-03 [1080p].mkv",
            &bytes,
            Some(2),
            Some(3.0),
        )
        .await;
    assert_eq!(chapters::ending_of(&path), Some(90.0));
    check(&path).await.unwrap();

    // The first sitting stops in the middle, the second goes on from there to the ending.
    for (start, seconds) in [(30.0, 11u64), (86.0, 9)] {
        let found = item(&rig.db, 1, true).await.unwrap();
        let folder = rig.dir.path().join("ñ frames");
        let launch = Launch {
            kind,
            program: Path::new(&program),
            file: &path,
            title: "x",
            start_s: start,
            template: "",
            options: "",
            dir: &rig.dir.path().join("ñ player"),
        };
        let (mut child, control) = launch::start(&launch).unwrap();
        assert!(!matches!(control, Control::None));
        let id = child.id().unwrap();
        let killer = tokio::spawn(async move {
            tokio::time::sleep(Duration::from_secs(seconds)).await;
            std::process::Command::new("taskkill")
                .args(["/PID", &id.to_string(), "/F"])
                .output()
                .unwrap();
        });
        let told = Mutex::new(Vec::new());
        let changed = Mutex::new(0);
        let from = Instant::now();
        let sitting = Sitting {
            db: rig.db.clone(),
            item: found,
            kind,
            start_s: start,
            watched_at: 0.85,
            frames: Some(folder.clone()),
            library: library.clone(),
            done: std::sync::Arc::default(),
        };
        sitting
            .follow(
                async move {
                    let _ = child.wait().await;
                },
                control,
                |kept| match kept {
                    Kept::Event(event) => told.lock().push(event),
                    Kept::Changed => *changed.lock() += 1,
                },
            )
            .await;
        killer.await.unwrap();
        let told = told.into_inner();
        println!("{:?} {} {told:#?}", from.elapsed(), changed.into_inner());
        assert_eq!(told[0].state, PlayState::Opening);
        let last = told.last().unwrap();
        assert_eq!((last.state, last.ask), (PlayState::Ended, false));
        if start < 80.0 {
            let (position, fraction, done) = rig.progress(2).await.unwrap();
            assert!(!done && position.unwrap() > 36.0 && fraction < 0.4);
            assert_eq!(rig.progress(3).await, None);
            let picture = std::fs::metadata(folder.join("2.jpg"));
            assert_eq!(picture.is_ok_and(|file| file.len() > 1000), pictured);
            assert_eq!(
                start_of(&item(&rig.db, 1, true).await.unwrap(), 0.85),
                position.unwrap()
            );
        } else {
            assert!(last.watched);
            assert_eq!(rig.progress(2).await, Some((None, 1.0, true)));
            assert_eq!(rig.progress(3).await, Some((None, 1.0, true)));
            frames::sweep(&rig.db, &folder).await;
            assert!(!folder.join("2.jpg").exists());
        }
    }
    let history: Vec<(i64, String, Option<String>)> =
        sqlx::query_as("SELECT unit_id, event, player FROM history ORDER BY id")
            .fetch_all(&rig.db.reader)
            .await
            .unwrap();
    println!("{history:?}");
}

#[tokio::test]
#[ignore = "opens VLC"]
async fn vlc_is_followed() {
    followed_from_where_it_was_left_to_the_ending(PlayerKind::Vlc, "ENTEN_TEST_VLC").await;
}

#[tokio::test]
#[ignore = "opens mpv"]
async fn mpv_is_followed() {
    followed_from_where_it_was_left_to_the_ending(PlayerKind::Mpv, "ENTEN_TEST_MPV").await;
}

#[tokio::test]
#[ignore = "opens PotPlayer"]
async fn potplayer_is_followed() {
    followed_from_where_it_was_left_to_the_ending(PlayerKind::Potplayer, "ENTEN_TEST_POT").await;
}

#[tokio::test]
#[ignore = "opens MPC-HC"]
async fn mpc_is_followed() {
    followed_from_where_it_was_left_to_the_ending(PlayerKind::MpcHc, "ENTEN_TEST_MPC").await;
}
