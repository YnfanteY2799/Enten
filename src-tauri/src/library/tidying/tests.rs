use super::super::job::{JobKind, LibraryJob};
use super::super::moving::settle;
use super::super::naming::Naming;
use super::super::scan::scan;
use super::super::sorting::tidy;
use super::*;
use crate::db::{self, Priority};
use crate::settings::LibraryNames;

struct Rig {
    dir: tempfile::TempDir,
    db: Db,
    roots: Vec<Root>,
    filing: Mutex<()>,
    naming: Naming,
}

impl Rig {
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let roots = [
            (Mode::Anime, "Anime"),
            (Mode::Anime, "More"),
            (Mode::Manga, "Manga"),
        ]
        .map(|(mode, name)| {
            let path = dir.path().join(name);
            std::fs::create_dir_all(&path).unwrap();
            Root::new(mode, &path.to_string_lossy())
        });
        let naming = Naming::load(&db, &LibraryNames::default()).await.unwrap();
        let rig = Self {
            dir,
            db,
            roots: roots.to_vec(),
            filing: Mutex::new(()),
            naming,
        };
        rig.run(
            "INSERT INTO series (id, mode, title_romaji, season_year, format, total_units, created_at, updated_at) VALUES \
               (1, 'anime', 'Frieren', 2023, 'TV', 28, 0, 0), (2, 'anime', 'Kizumonogatari', 2016, 'MOVIE', 1, 0, 0), \
               (3, 'manga', 'Vagabond', 1998, 'MANGA', NULL, 0, 0)",
        )
        .await;
        rig
    }

    async fn run(&self, sql: &str) {
        let sql = sql.to_string();
        self.db
            .write(Priority::User, move |conn| {
                Box::pin(async move {
                    sqlx::raw_sql(sqlx::AssertSqlSafe(sql))
                        .execute(&mut *conn)
                        .await?;
                    Ok(())
                })
            })
            .await
            .unwrap();
    }

    fn at(&self, path: &str) -> PathBuf {
        self.dir.path().join(path).components().collect()
    }

    /// A file, what the library knows of it, and who put it there.
    async fn put(&self, path: &str, series: i64, unit: Option<(&str, f64)>, origin: &str) {
        let at = self.at(path);
        std::fs::create_dir_all(at.parent().unwrap()).unwrap();
        std::fs::write(&at, path.as_bytes()).unwrap();
        scan(&self.db, &self.roots, None, true).await.unwrap();
        let place = at.to_string_lossy().replace('\'', "''");
        if let Some((kind, number)) = unit {
            self.run(&format!(
                "INSERT OR IGNORE INTO units (series_id, kind, number) VALUES ({series}, '{kind}', {number}); \
                 UPDATE files SET unit_id = (SELECT id FROM units WHERE series_id = {series} AND kind = '{kind}' AND number = {number}), \
                   quality = '{{\"group\":\"Kira\",\"res\":\"1080p\"}}' WHERE path = '{place}'"
            ))
            .await;
        }
        self.run(&format!(
            "UPDATE files SET series_id = {series}, origin = '{origin}' WHERE path = '{place}'"
        ))
        .await;
    }

    async fn use_names(&mut self, names: LibraryNames) {
        self.naming = Naming::load(&self.db, &names).await.unwrap();
    }

    async fn lines(&self, mode: Mode) -> Vec<Line> {
        tidy(&self.db, &self.roots, &self.naming, mode, None, None)
            .await
            .unwrap()
    }

    /// From, to, and whether it is ticked.
    async fn list(&self, mode: Mode) -> Vec<(String, String, bool)> {
        let lines = self.lines(mode).await.into_iter();
        lines
            .map(|line| (line.file.from, line.file.to, line.file.ticked))
            .collect()
    }

    fn renamer(&self) -> Renamer<'_> {
        Renamer {
            db: &self.db,
            roots: &self.roots,
            meter: Arc::new(Meter::new(
                LibraryJob::new(JobKind::Tidy, Mode::Anime),
                |_| {},
            )),
            filing: &self.filing,
            engine: None,
        }
    }

    /// All of the list, ticked or not.
    async fn tidy(&self, mode: Mode, at: i64) -> (JobState, LibraryJob) {
        let renamer = self.renamer();
        let lines = self.lines(mode).await;
        let state = renamer.tidy(mode, at, lines).await.unwrap();
        self.sound().await;
        (state, renamer.meter.job())
    }

    async fn undo(&self) -> (usize, usize) {
        let done = self.renamer().undo().await.unwrap();
        self.sound().await;
        (done.restored, done.left)
    }

    /// What is on the disk, by what is in each file, without the names of the folders of the test.
    fn disk(&self) -> Vec<(String, String)> {
        let mut found = Vec::new();
        let mut folders = vec![self.dir.path().to_path_buf()];
        while let Some(folder) = folders.pop() {
            for entry in std::fs::read_dir(&folder).unwrap().flatten() {
                let path = entry.path();
                let below = path.strip_prefix(self.dir.path()).unwrap();
                let name = below.to_string_lossy().replace('\\', "/");
                if path.is_dir() {
                    folders.push(path);
                } else if !name.starts_with("enten.db") {
                    found.push((name, std::fs::read_to_string(&path).unwrap()));
                }
            }
        }
        found.sort();
        found
    }

    /// Every row points at a file, no file has two, and nothing is on its way.
    async fn sound(&self) {
        let paths: Vec<String> = sqlx::query_scalar("SELECT path FROM files")
            .fetch_all(&self.db.reader)
            .await
            .unwrap();
        for path in &paths {
            assert!(Path::new(path).is_file(), "{path}");
        }
        let report = scan(&self.db, &self.roots, None, true).await.unwrap();
        assert!(!report.changed(), "a scan finds something new");
        assert!(kept::<Step>(&self.db, STEP).await.unwrap().is_none());
    }
}

fn line(from: &str, to: &str, ticked: bool) -> (String, String, bool) {
    (from.into(), to.into(), ticked)
}

const EPISODE: &str = "Frieren/Season 01/Frieren - S01E03 [Kira][1080p]";

#[tokio::test]
async fn the_list_has_what_would_be_called_something_else() {
    let rig = Rig::new().await;
    let third = Some(("episode", 3.0));
    rig.put("Anime/Frieren/[Kira] Frieren - 03.mkv", 1, third, "manual")
        .await;
    rig.put(
        "Anime/Frieren/[Kira] Frieren - 03.en.ass",
        1,
        None,
        "manual",
    )
    .await;
    rig.put(
        "Anime/Frieren/Season 01/Frieren - S01E04 [Kira][1080p].mkv",
        1,
        Some(("episode", 4.0)),
        "download",
    )
    .await;
    rig.put(
        "More/old/Frieren 05.mkv",
        1,
        Some(("episode", 5.0)),
        "import",
    )
    .await;
    rig.put("Anime/kizu.mkv", 2, Some(("episode", 1.0)), "manual")
        .await;
    rig.put("Anime/Frieren/notes.mkv", 1, None, "manual").await;
    let lines = rig.lines(Mode::Anime).await;
    let shown: Vec<_> = lines
        .iter()
        .map(|line| {
            (
                &*line.file.from,
                &*line.file.to,
                line.file.along,
                line.file.locked,
            )
        })
        .collect();
    assert_eq!(
        shown,
        [
            (
                "Frieren/[Kira] Frieren - 03.mkv",
                &*format!("{EPISODE}.mkv"),
                1,
                None
            ),
            (
                "old/Frieren 05.mkv",
                "Frieren/Season 01/Frieren - S01E05 [Kira][1080p].mkv",
                0,
                Some("qbittorrent")
            ),
            (
                "kizu.mkv",
                "Kizumonogatari/Kizumonogatari [Kira][1080p].mkv",
                0,
                None
            ),
        ]
    );
    assert!(lines.iter().all(|line| !line.file.ticked));
    let one = tidy(
        &rig.db,
        &rig.roots,
        &rig.naming,
        Mode::Anime,
        Some(&[2]),
        None,
    );
    assert_eq!(one.await.unwrap().len(), 1);
}

#[tokio::test]
async fn new_templates_give_the_files_enten_filed_new_names_and_undo_the_old_ones() {
    let mut rig = Rig::new().await;
    let season = "Anime/Frieren/Season 01/Frieren - S01E03 [Kira][1080p]";
    rig.put(
        &format!("{season}.mkv"),
        1,
        Some(("episode", 3.0)),
        "download",
    )
    .await;
    rig.put(&format!("{season}.en.ass"), 1, None, "download")
        .await;
    rig.put(
        "Anime/Frieren/Extras/NCOP/Frieren - NCOP1.mkv",
        1,
        None,
        "download",
    )
    .await;
    for page in ["1.jpg", "2.jpg"] {
        let page = format!("Manga/Vagabond/Chapters/c012/{page}");
        rig.put(&page, 3, Some(("chapter", 12.0)), "download").await;
    }
    std::fs::write(rig.at("Manga/Vagabond/Chapters/c012/note.txt"), "mine").unwrap();
    // One without a row goes along all the same.
    std::fs::write(rig.at(&format!("{season}.srt")), "no row").unwrap();
    let before = rig.disk();
    assert_eq!(rig.list(Mode::Anime).await, []);
    rig.use_names(LibraryNames {
        episode: "Shows/{title} ({year})/{title} - {ep:02}".into(),
        chapter: "{title}/{title} c{ch:03}".into(),
        ..LibraryNames::default()
    })
    .await;
    let anime = [
        line(
            &format!("{EPISODE}.mkv"),
            "Shows/Frieren (2023)/Frieren - 03.mkv",
            true,
        ),
        line("Frieren/Extras", "Shows/Frieren (2023)/Extras", false),
    ];
    assert_eq!(rig.list(Mode::Anime).await, anime);
    let (state, job) = rig.tidy(Mode::Anime, 7).await;
    assert_eq!(
        (state, job.done, job.total, job.left_count),
        (JobState::Done, 2, 2, 0)
    );
    let names: Vec<String> = rig.disk().into_iter().map(|(name, _)| name).collect();
    assert_eq!(
        names[..4],
        [
            "Anime/Shows/Frieren (2023)/Extras/NCOP/Frieren - NCOP1.mkv",
            "Anime/Shows/Frieren (2023)/Frieren - 03.en.ass",
            "Anime/Shows/Frieren (2023)/Frieren - 03.mkv",
            "Anime/Shows/Frieren (2023)/Frieren - 03.srt",
        ]
    );
    assert!(!rig.at("Anime/Frieren").exists());
    assert_eq!(rig.list(Mode::Anime).await, []);
    // The next one takes the place of the first in *Undo*.
    assert_eq!(rig.undo().await, (2, 0));
    assert_eq!(rig.disk(), before);
    assert_eq!(rig.undo().await, (0, 0));

    let chapter = line("Vagabond/Chapters/c012", "Vagabond/Vagabond c012", true);
    assert_eq!(rig.list(Mode::Manga).await, [chapter]);
    rig.tidy(Mode::Manga, 8).await;
    assert!(rig.at("Manga/Vagabond/Vagabond c012/note.txt").is_file());
    assert!(!rig.at("Manga/Vagabond/Chapters").exists());
    assert_eq!(rig.undo().await, (1, 0));
    assert_eq!(rig.disk(), before);
}

#[tokio::test]
async fn two_that_have_each_others_name_swap_them() {
    let rig = Rig::new().await;
    let name = |n: u32| format!("Anime/Frieren/Season 01/Frieren - S01E0{n} [Kira][1080p]");
    for (n, is) in [(1, 2.0), (2, 3.0), (3, 1.0)] {
        let path = format!("{}.mkv", name(n));
        rig.put(&path, 1, Some(("episode", is)), "manual").await;
        rig.put(&format!("{}.ass", name(n)), 1, None, "manual")
            .await;
    }
    let before = rig.disk();
    let (state, job) = rig.tidy(Mode::Anime, 1).await;
    assert_eq!((state, job.done, job.left_count), (JobState::Done, 3, 0));
    let of = |n: u32, was: u32, ext: &str| {
        let text = std::fs::read_to_string(rig.at(&format!("{}.{ext}", name(n)))).unwrap();
        assert_eq!(text, format!("{}.{ext}", name(was)));
    };
    for ext in ["mkv", "ass"] {
        of(2, 1, ext);
        of(3, 2, ext);
        of(1, 3, ext);
    }
    assert_eq!(rig.disk().len(), before.len());
    assert_eq!(rig.undo().await, (3, 0));
    assert_eq!(rig.disk(), before);
}

#[tokio::test]
async fn nothing_is_written_over() {
    let rig = Rig::new().await;
    let third = Some(("episode", 3.0));
    rig.put("Anime/a/Frieren - 03.mkv", 1, third, "manual")
        .await;
    rig.put("Anime/b/Frieren - 03.mkv", 1, third, "manual")
        .await;
    // The library does not know this one.
    std::fs::create_dir_all(rig.at("Anime/Frieren/Season 01")).unwrap();
    std::fs::write(rig.at(&format!("Anime/{EPISODE}.mkv")), "theirs").unwrap();
    let to = |n: u32| format!("{EPISODE} ({n}).mkv");
    let list = [
        line("a/Frieren - 03.mkv", &to(1), false),
        line("b/Frieren - 03.mkv", &to(2), false),
    ];
    assert_eq!(rig.list(Mode::Anime).await, list);
    let renamer = rig.renamer();
    let lines = rig.lines(Mode::Anime).await;
    // A file that came between the list and its turn.
    std::fs::write(rig.at(&format!("Anime/{}", to(1))), "new").unwrap();
    renamer.tidy(Mode::Anime, 1, lines).await.unwrap();
    let text = |path: &str| std::fs::read_to_string(rig.at(&format!("Anime/{path}"))).unwrap();
    assert_eq!(text(&format!("{EPISODE}.mkv")), "theirs");
    assert_eq!(text(&to(1)), "new");
    assert!(text(&to(2)).contains("/a/") && text(&to(3)).contains("/b/"));
    // They are as good as they get.
    assert_eq!(rig.list(Mode::Anime).await, []);
    // The old name has something else now: that one stays.
    std::fs::create_dir_all(rig.at("Anime/a")).unwrap();
    std::fs::write(rig.at("Anime/a/Frieren - 03.mkv"), "another").unwrap();
    let done = rig.renamer().undo().await.unwrap();
    assert_eq!((done.restored, done.left), (1, 1));
    assert_eq!(text("a/Frieren - 03.mkv"), "another");
    std::fs::remove_file(rig.at("Anime/a/Frieren - 03.mkv")).unwrap();
    let done = rig.renamer().undo().await.unwrap();
    assert_eq!((done.restored, done.left), (1, 0));
}

#[tokio::test]
async fn one_the_user_moved_since_is_not_put_back() {
    let rig = Rig::new().await;
    for (name, number) in [("one.mkv", 1.0), ("two.mkv", 2.0)] {
        let name = format!("Anime/{name}");
        rig.put(&name, 1, Some(("episode", number)), "manual").await;
    }
    rig.tidy(Mode::Anime, 1).await;
    let first = rig.at("Anime/Frieren/Season 01/Frieren - S01E01 [Kira][1080p].mkv");
    std::fs::rename(first, rig.at("Anime/mine.mkv")).unwrap();
    scan(&rig.db, &rig.roots, None, true).await.unwrap();
    let undo = Log::load(&rig.db).await.unwrap().undo().unwrap();
    assert_eq!((undo.files, undo.at), (1, 1));
    assert_eq!(rig.undo().await, (1, 0));
    assert!(rig.at("Anime/mine.mkv").is_file() && rig.at("Anime/two.mkv").is_file());
}

#[cfg(windows)]
#[tokio::test]
async fn one_that_is_open_stays_and_the_others_go() {
    use std::os::windows::fs::OpenOptionsExt;
    let rig = Rig::new().await;
    for (name, number) in [("one.mkv", 1.0), ("two.mkv", 2.0)] {
        let name = format!("Anime/{name}");
        rig.put(&name, 1, Some(("episode", number)), "manual").await;
    }
    let page = "Manga/raw/12/1.jpg";
    rig.put(page, 3, Some(("chapter", 12.0)), "manual").await;
    let hold = |path: &str| {
        let mut options = std::fs::OpenOptions::new();
        options.read(true).share_mode(1).open(rig.at(path)).unwrap()
    };
    let (video, image) = (hold("Anime/one.mkv"), hold(page));
    let (state, job) = rig.tidy(Mode::Anime, 1).await;
    assert_eq!((state, job.done, job.left_count), (JobState::Done, 1, 1));
    assert_eq!(job.left[0].reason, "in_use");
    let (_, job) = rig.tidy(Mode::Manga, 2).await;
    assert_eq!((job.done, &*job.left[0].reason), (0, "in_use"));
    drop((video, image));
    // Only what went is in the list of *Undo*, and a tidy that did nothing leaves the one before it.
    assert_eq!(rig.undo().await, (1, 0));
    assert_eq!(rig.lines(Mode::Anime).await.len(), 2);
}

#[tokio::test]
async fn a_crash_between_the_file_and_its_row_is_put_in_order() {
    let rig = Rig::new().await;
    rig.put("Anime/one.mkv", 1, Some(("episode", 1.0)), "manual")
        .await;
    rig.put("Anime/one.ass", 1, None, "manual").await;
    for page in ["1.jpg", "2.jpg"] {
        let page = format!("Manga/raw/12/{page}");
        rig.put(&page, 3, Some(("chapter", 12.0)), "manual").await;
    }
    for mode in [Mode::Anime, Mode::Manga] {
        let step = rig.lines(mode).await.remove(0).steps.remove(0);
        for went in [false, true] {
            keep(&rig.db, STEP, &step).await.unwrap();
            if went {
                std::fs::create_dir_all(step.to.parent().unwrap()).unwrap();
                std::fs::rename(&step.from, &step.to).unwrap();
            }
            settle(&rig.db).await.unwrap();
            rig.sound().await;
            assert_eq!(step.to.exists(), went);
        }
        assert_eq!(rig.lines(mode).await.len(), 0);
    }
    assert!(!rig.at("Anime/one.ass").exists());
}

#[tokio::test]
async fn one_that_was_stopped_goes_on_with_the_same_undo() {
    let rig = Rig::new().await;
    for (name, number) in [("one.mkv", 1.0), ("two.mkv", 2.0)] {
        let name = format!("Anime/{name}");
        rig.put(&name, 1, Some(("episode", number)), "manual").await;
    }
    let before = rig.disk();
    let mut lines = rig.lines(Mode::Anime).await;
    let second = lines.pop().unwrap();
    rig.renamer().tidy(Mode::Anime, 5, lines).await.unwrap();
    let stopped = rig.renamer();
    stopped.meter.stop();
    let state = stopped.tidy(Mode::Anime, 5, vec![second]).await.unwrap();
    assert_eq!(state, JobState::Stopped);
    rig.sound().await;
    rig.tidy(Mode::Anime, 5).await;
    assert_eq!(rig.undo().await, (2, 0));
    assert_eq!(rig.disk(), before);
}

#[tokio::test]
async fn extras_are_one_line_that_can_be_stopped_in_the_middle() {
    let mut rig = Rig::new().await;
    for name in ["NCED1", "NCOP1"] {
        let name = format!("Anime/Frieren/Extras/{name}.mkv");
        rig.put(&name, 1, None, "download").await;
    }
    let before = rig.disk();
    rig.use_names(LibraryNames {
        episode: "Shows/{title}/{title} - {ep:02}".into(),
        ..LibraryNames::default()
    })
    .await;
    let mut lines = rig.lines(Mode::Anime).await;
    assert_eq!((lines.len(), lines[0].file.count), (1, 2));
    let only: HashSet<i64> = lines[0].steps.iter().map(|step| step.id).collect();
    lines[0].steps.truncate(1);
    rig.renamer().tidy(Mode::Anime, 5, lines).await.unwrap();
    rig.sound().await;
    // The first of them, whose id the line had, is done.
    let (db, roots) = (&rig.db, &rig.roots);
    let rest = tidy(db, roots, &rig.naming, Mode::Anime, None, Some(&only)).await;
    let rest = rest.unwrap();
    assert_eq!((rest.len(), rest[0].file.count), (1, 1));
    rig.renamer().tidy(Mode::Anime, 5, rest).await.unwrap();
    assert!(!rig.at("Anime/Frieren").exists());
    assert_eq!(rig.undo().await, (2, 0));
    assert_eq!(rig.disk(), before);
}

#[tokio::test]
async fn a_drive_that_is_away_does_not_stop_the_others() {
    let rig = Rig::new().await;
    for (path, number) in [("Anime/a.mkv", 1.0), ("More/b.mkv", 2.0)] {
        rig.put(path, 1, Some(("episode", number)), "manual").await;
    }
    let before = rig.disk();
    let mut lines = rig.lines(Mode::Anime).await;
    lines.sort_by_key(|line| line.root.ends_with("More"));
    std::fs::rename(rig.at("Anime"), rig.at("Away")).unwrap();
    // It was there when the list was made.
    let renamer = rig.renamer();
    let state = renamer.tidy(Mode::Anime, 1, lines).await.unwrap();
    let job = renamer.meter.job();
    assert_eq!((state, job.done), (JobState::Done, 1));
    assert_eq!(&*job.left[0].reason, "folder_offline");
    let list = rig.lines(Mode::Anime).await;
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].file.locked, Some("folder_offline"));
    std::fs::rename(rig.at("Away"), rig.at("Anime")).unwrap();
    assert_eq!(rig.lines(Mode::Anime).await[0].file.locked, None);
    assert_eq!(rig.undo().await, (1, 0));
    assert_eq!(rig.disk(), before);
}
