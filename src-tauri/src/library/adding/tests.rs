use std::sync::Arc;

use tokio::sync::Mutex;

use super::super::inside::tests::cbz;
use super::super::job::{JobKind, JobState, LibraryJob, Meter, PART, keep, kept};
use super::super::moving::{Kept, What};
use super::super::naming::Names;
use super::bring::{Adder, Adding, clean_up};
use super::*;
use crate::db::{self, Db, Priority};
use crate::settings::{Safety, SafetyLevel, Storage};

const MKV: &[u8] = &[0x1a, 0x45, 0xdf, 0xa3];

struct Rig {
    dir: tempfile::TempDir,
    db: Db,
    roots: Vec<Root>,
    storage: Storage,
    safety: Safety,
    names: Names,
    filing: Mutex<()>,
    crosses: bool,
    pack: bool,
}

impl Rig {
    /// Series 1 is *Frieren*, 2 is *Berserk*.
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let roots = [(Mode::Anime, "Anime"), (Mode::Manga, "Manga")].map(|(mode, name)| {
            let path = dir.path().join(name);
            std::fs::create_dir_all(&path).unwrap();
            Root::new(mode, &path.to_string_lossy())
        });
        let rig = Self {
            db,
            roots: roots.to_vec(),
            storage: Storage {
                reserve_gb: 5,
                ..Storage::default()
            },
            safety: Safety {
                level: SafetyLevel::Balanced,
                scan_enabled: false,
                blocklist_urls: Vec::new(),
                mark_of_the_web: true,
                hash_list: true,
            },
            names: Names::default(),
            filing: Mutex::new(()),
            crosses: false,
            pack: false,
            dir,
        };
        rig.run(
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES \
               (1, 'anime', 'Frieren', 0, 0), (2, 'manga', 'Berserk', 0, 0)",
        )
        .await;
        rig
    }

    async fn run(&self, sql: &'static str) {
        self.db
            .write(Priority::User, move |conn| {
                Box::pin(async move {
                    sqlx::raw_sql(sql).execute(&mut *conn).await?;
                    Ok(())
                })
            })
            .await
            .unwrap();
    }

    fn at(&self, path: &str) -> PathBuf {
        self.dir.path().join(path).components().collect()
    }

    fn text(&self, path: &str) -> String {
        self.at(path).to_string_lossy().into_owned()
    }

    /// A file that is what its name says, with something of its own in it.
    fn put(&self, path: &str) {
        let start = if path.ends_with(".mkv") { MKV } else { &[] };
        self.fill(path, &[start, path.as_bytes()].concat());
    }

    fn fill(&self, path: &str, bytes: &[u8]) {
        let path = self.at(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, bytes).unwrap();
    }

    fn look(&self, mode: Mode, dropped: &[&str]) -> Gathered {
        let dropped: Vec<String> = dropped.iter().map(|path| self.text(path)).collect();
        gather(mode, &dropped, &self.roots, &self.at("own")).unwrap()
    }

    fn short(&self, path: &str) -> String {
        let path = Path::new(path).strip_prefix(self.dir.path()).unwrap();
        path.to_string_lossy().replace('\\', "/")
    }

    fn refused(&self, found: &Gathered) -> Vec<(String, String)> {
        let refused = found.refused.iter();
        refused
            .map(|one| (self.short(&one.path), one.reason.clone()))
            .collect()
    }

    fn files(&self, found: &Gathered) -> Vec<String> {
        let mut files: Vec<String> = found.files.iter().map(|f| self.short(&f.path)).collect();
        files.sort();
        files
    }

    fn adding(&self, how: AddHow, series: Option<i64>, paths: &[&str]) -> Adding {
        Adding {
            groups: vec![(series, paths.iter().map(|path| self.text(path)).collect())],
            how,
            after: 0,
            folders: Vec::new(),
            again: false,
        }
    }

    async fn add(&self, mode: Mode, adding: &Adding) -> LibraryJob {
        self.add_with(adding, &meter(mode)).await
    }

    async fn add_with(&self, adding: &Adding, meter: &Arc<Meter>) -> LibraryJob {
        let adder = Adder {
            db: &self.db,
            roots: &self.roots,
            storage: &self.storage,
            safety: &self.safety,
            names: &self.names,
            meter: meter.clone(),
            filing: &self.filing,
            crosses: self.crosses,
            pack: self.pack,
        };
        let plan = Kept {
            job: meter.job(),
            what: What::Add(adding.clone()),
            to: String::new(),
        };
        let state = adder.run(&plan, adding, |_| {}).await.unwrap();
        LibraryJob {
            state,
            ..meter.job()
        }
    }

    fn left(&self, job: &LibraryJob) -> Vec<(String, String)> {
        let left = job.left.iter();
        left.map(|one| (self.short(&one.path), one.reason.clone()))
            .collect()
    }

    /// Every file below a folder of the test.
    fn disk(&self, folder: &str) -> Vec<String> {
        let mut found = Vec::new();
        let mut folders = vec![self.at(folder)];
        while let Some(folder) = folders.pop() {
            for entry in std::fs::read_dir(folder).into_iter().flatten().flatten() {
                let path = entry.path();
                if path.is_dir() {
                    folders.push(path);
                } else {
                    found.push(self.short(&path.to_string_lossy()));
                }
            }
        }
        found.sort();
        found
    }

    /// Path, series, episode or chapter, and whether it is there, of every row.
    async fn rows(&self) -> Vec<(String, Option<i64>, Option<f64>, bool)> {
        let rows: Vec<(String, Option<i64>, Option<f64>, bool)> = sqlx::query_as(
            "SELECT f.path, f.series_id, u.number, f.missing_at IS NULL AND f.size_bytes > 0 AND f.hash IS NOT NULL \
             FROM files f LEFT JOIN units u ON u.id = f.unit_id WHERE f.origin = 'download' ORDER BY f.path",
        )
        .fetch_all(&self.db.reader)
        .await
        .unwrap();
        rows.into_iter()
            .map(|(path, series, unit, there)| (self.short(&path), series, unit, there))
            .collect()
    }
}

fn meter(mode: Mode) -> Arc<Meter> {
    Arc::new(Meter::new(LibraryJob::new(JobKind::Add, mode), |_| {}))
}

fn pair(path: &str, reason: &str) -> (String, String) {
    (path.into(), reason.into())
}

#[tokio::test]
async fn what_can_go_in_is_told_from_the_rest() {
    let rig = Rig::new().await;
    for file in [
        "drop/Frieren/Frieren - 01.mkv",
        "drop/Frieren/Frieren - 01.en.ass",
        "drop/Frieren/Subs/Frieren - 02.es.ass",
        "drop/Frieren/Frieren - 02.mkv",
        "drop/Frieren/lost.srt",
        "drop/Frieren/readme.txt",
        "drop/Frieren/desktop.ini",
        "drop/Frieren/.enten/series.json",
        "drop/Frieren/Scans/1.png",
        "drop/Frieren/Scans/2.png",
        "drop/Frieren/Scans/3.png",
        "drop/Berserk v01.cbz",
        "own/downloads/Frieren - 09.mkv",
        "Anime/Frieren - 05.mkv",
        "Anime/Frieren - 05.txt",
    ] {
        rig.put(file);
    }
    rig.fill("drop/Frieren/Frieren - 03.mkv", b"MZ and more");
    let dropped = [
        "drop/Frieren",
        // In the folder already.
        "drop/Frieren/Frieren - 01.mkv",
        "drop/Berserk v01.cbz",
        "own/downloads",
        "Anime",
        "gone.mkv",
    ];
    let found = rig.look(Mode::Anime, &dropped);
    assert_eq!(
        rig.files(&found),
        [
            "Anime/Frieren - 05.mkv",
            "drop/Frieren/Frieren - 01.mkv",
            "drop/Frieren/Frieren - 02.mkv"
        ]
    );
    let subtitles: Vec<(String, String)> = found
        .subtitles
        .iter()
        .map(|(subtitle, video)| (rig.short(&subtitle.path), rig.short(video)))
        .collect();
    assert_eq!(
        subtitles,
        [
            pair(
                "drop/Frieren/Frieren - 01.en.ass",
                "drop/Frieren/Frieren - 01.mkv"
            ),
            pair(
                "drop/Frieren/Subs/Frieren - 02.es.ass",
                "drop/Frieren/Frieren - 02.mkv"
            ),
        ]
    );
    assert_eq!(
        rig.refused(&found),
        [
            pair("drop/Berserk v01.cbz", "other_mode"),
            pair("drop/Frieren/Frieren - 03.mkv", "type_mismatch"),
            pair("drop/Frieren/Scans", "not_media"),
            pair("drop/Frieren/lost.srt", "no_video"),
            pair("drop/Frieren/readme.txt", "not_media"),
            pair("gone.mkv", "file_missing"),
            pair("own/downloads/Frieren - 09.mkv", "own"),
        ]
    );
    assert_eq!(found.other_mode, 1);
    assert_eq!(
        found.folders.len(),
        3,
        "of the four that are there, one is a file"
    );
}

#[tokio::test]
async fn images_are_a_chapter_or_the_cover_of_a_book() {
    let rig = Rig::new().await;
    for file in [
        "drop/Berserk/Chapter 12/1.png",
        "drop/Berserk/One Shot/1.png",
        "drop/Berserk/One Shot/2.png",
        "drop/Berserk/One Shot/3.png",
        "drop/Berserk/cover.jpg",
        "drop/Berserk/Volumes/cover.jpg",
    ] {
        rig.put(file);
    }
    cbz(&rig.at("drop/Berserk/Volumes/Berserk v01.cbz"), "");
    let found = rig.look(Mode::Manga, &["drop/Berserk"]);
    assert_eq!(
        rig.files(&found),
        [
            "drop/Berserk/Chapter 12/1.png",
            "drop/Berserk/One Shot/1.png",
            "drop/Berserk/One Shot/2.png",
            "drop/Berserk/One Shot/3.png",
            "drop/Berserk/Volumes/Berserk v01.cbz",
        ]
    );
    assert_eq!(
        rig.refused(&found),
        [
            pair("drop/Berserk/Volumes/cover.jpg", "not_media"),
            pair("drop/Berserk/cover.jpg", "not_media"),
        ]
    );
    // Packed, a chapter takes along what it says about itself. Beside a book it stays out.
    rig.put("drop/Berserk/One Shot/ComicInfo.xml");
    rig.put("drop/Berserk/Volumes/ComicInfo.xml");
    let mut found = rig.look(Mode::Manga, &["drop/Berserk"]);
    assert_eq!(rig.refused(&found).len(), 4);
    found.told_along();
    let left = rig.refused(&found);
    assert_eq!(left.len(), 3);
    assert!(!left.contains(&pair("drop/Berserk/One Shot/ComicInfo.xml", "not_media")));
    std::fs::remove_file(rig.at("drop/Berserk/One Shot/ComicInfo.xml")).unwrap();
    // Only a manga: the page offers to look at it as one.
    let found = rig.look(Mode::Anime, &["drop/Berserk/One Shot"]);
    assert_eq!(
        rig.refused(&found),
        [pair("drop/Berserk/One Shot", "other_mode")]
    );
    assert_eq!(found.other_mode, 1);
}

#[tokio::test]
async fn copied_files_are_filed_like_a_download_and_the_old_ones_stay() {
    let rig = Rig::new().await;
    for file in [
        "drop/[Kira] Frieren - 01 [1080p].mkv",
        "drop/[Kira] Frieren - 01 [1080p].en.ass",
        "drop/[Kira] Frieren - 02 [1080p].mkv",
        "drop/[Kira] Frieren - NCOP [1080p].mkv",
    ] {
        rig.put(file);
    }
    let before = rig.disk("drop");
    let paths: Vec<&str> = before.iter().map(String::as_str).collect();
    let job = rig
        .add(Mode::Anime, &rig.adding(AddHow::Copy, Some(1), &paths))
        .await;
    assert_eq!(
        (job.state, job.done, job.total, job.left_count),
        (JobState::Done, 3, 3, 0)
    );
    assert_eq!(job.bytes, job.total_bytes);
    assert_eq!(rig.disk("drop"), before);
    let files = rig.disk("Anime");
    assert_eq!(files.len(), 4);
    assert!(files.iter().any(|file| file.ends_with(".en.ass")));
    assert!(files.iter().all(|file| !file.contains(".part")));
    let rows = rig.rows().await;
    assert_eq!(
        rows.iter().map(|row| row.0.clone()).collect::<Vec<_>>(),
        files
    );
    assert!(rows.iter().all(|row| row.1 == Some(1) && row.3));
    let mut units: Vec<f64> = rows.iter().filter_map(|row| row.2).collect();
    units.sort_by(f64::total_cmp);
    assert_eq!(units, [1.0, 2.0]);
    let shelf: (i64, i64) =
        sqlx::query_as("SELECT series_id, on_disk_units FROM library_items WHERE series_id = 1")
            .fetch_one(&rig.db.reader)
            .await
            .unwrap();
    assert_eq!(shelf, (1, 2));

    // The same files once more.
    let job = rig
        .add(Mode::Anime, &rig.adding(AddHow::Copy, Some(1), &paths))
        .await;
    assert_eq!((job.done, job.left_count), (0, 3));
    assert!(job.left.iter().all(|one| one.reason == "already_there"));
    assert_eq!(rig.disk("Anime"), files);
}

#[tokio::test]
async fn moved_files_leave_and_so_does_the_folder_they_were_in() {
    for crosses in [false, true] {
        let mut rig = Rig::new().await;
        rig.crosses = crosses;
        rig.put("drop/Frieren/S1/Frieren - 01.mkv");
        rig.put("drop/Frieren/S1/Frieren - 01.ass");
        rig.put("drop/Frieren/Frieren - 02.mkv");
        rig.put("drop/other.txt");
        let mut adding = rig.adding(
            AddHow::Move,
            Some(1),
            &[
                "drop/Frieren/S1/Frieren - 01.mkv",
                "drop/Frieren/Frieren - 02.mkv",
                "drop/Frieren/S1/Frieren - 01.ass",
            ],
        );
        adding.folders = vec![rig.at("drop/Frieren")];
        let job = rig.add(Mode::Anime, &adding).await;
        assert_eq!((job.state, job.done), (JobState::Done, 2));
        assert_eq!(rig.left(&job), []);
        assert_eq!(rig.disk("drop"), ["drop/other.txt"]);
        assert!(!rig.at("drop/Frieren").exists());
        assert_eq!(rig.disk("Anime").len(), 3);
        assert_eq!(rig.rows().await.len(), 3);
    }
}

#[tokio::test]
async fn a_chapter_made_of_images_comes_in_whole_and_apart() {
    for (how, crosses) in [
        (AddHow::Copy, false),
        (AddHow::Move, false),
        (AddHow::Move, true),
    ] {
        let mut rig = Rig::new().await;
        rig.crosses = crosses;
        for page in 1..4 {
            rig.put(&format!("a/Chapter 12/{page}.png"));
            rig.put(&format!("b/Chapter 12/{page}.png"));
        }
        // Not a page, so the folder is not all a chapter.
        rig.put("b/Chapter 12/notes.txt");
        let paths = ["a/Chapter 12", "b/Chapter 12"];
        let job = rig
            .add(Mode::Manga, &rig.adding(how, Some(2), &paths))
            .await;
        assert_eq!(
            (job.state, job.done, job.left_count),
            (JobState::Done, 2, 0)
        );
        let files = rig.disk("Manga");
        assert_eq!(files.len(), 6);
        let folders: HashSet<&str> = files
            .iter()
            .filter_map(|file| Some(file.rsplit_once('/')?.0))
            .collect();
        assert_eq!(folders.len(), 2, "two chapters do not mix: {files:?}");
        let rows = rig.rows().await;
        assert_eq!(rows.len(), 6);
        assert!(rows.iter().all(|row| row.2 == Some(12.0) && row.3));
        let stayed = [rig.disk("a").len(), rig.disk("b").len()];
        assert_eq!(stayed, if how == AddHow::Copy { [3, 4] } else { [0, 1] });
    }
}

#[tokio::test]
async fn a_chapter_made_of_images_is_packed_when_asked() {
    for how in [AddHow::Copy, AddHow::Move] {
        let mut rig = Rig::new().await;
        rig.pack = true;
        let lay = |rig: &Rig, pages: std::ops::Range<i32>| {
            for page in pages {
                rig.put(&format!("a/Chapter 12/{page}.png"));
            }
        };
        lay(&rig, 1..4);
        rig.fill("a/Chapter 12/ComicInfo.xml", b"<ComicInfo></ComicInfo>");
        let paths = ["a/Chapter 12"];
        let mut adding = rig.adding(how, Some(2), &paths);
        let job = rig.add(Mode::Manga, &adding).await;
        assert_eq!(
            (job.state, job.done, job.left_count),
            (JobState::Done, 1, 0)
        );
        let there = ["Manga/Berserk/Chapters/Berserk c012.cbz"];
        assert_eq!(rig.disk("Manga"), there);
        let rows = [(there[0].to_string(), Some(2), Some(12.0), true)];
        assert_eq!(rig.rows().await, rows);
        assert_eq!(rig.disk("a").len(), if how == AddHow::Copy { 4 } else { 0 });
        let book = std::fs::File::open(rig.at(there[0])).unwrap();
        assert_eq!(zip::ZipArchive::new(book).unwrap().len(), 4);

        // Going on after Enten closed, with some of the images deleted already.
        adding.again = true;
        lay(&rig, 2..4);
        let job = rig.add(Mode::Manga, &adding).await;
        assert_eq!((job.done, job.left_count), (1, 0));
        assert_eq!(rig.rows().await, rows);
        assert_eq!(rig.disk("a").len(), if how == AddHow::Copy { 4 } else { 0 });

        // The same chapter another day.
        lay(&rig, 1..4);
        rig.fill("a/Chapter 12/ComicInfo.xml", b"<ComicInfo></ComicInfo>");
        adding = rig.adding(how, Some(2), &paths);
        adding.after = 1;
        let job = rig.add(Mode::Manga, &adding).await;
        assert_eq!(rig.left(&job), [pair(paths[0], "already_there")]);
        assert_eq!(rig.disk("Manga"), there);
        assert_eq!(rig.disk("a").len(), 4);
    }
}

#[tokio::test]
async fn without_a_series_it_waits_in_unsorted_under_a_name_that_says_one() {
    let rig = Rig::new().await;
    rig.put("drop/Who Knows/01.mkv");
    rig.put("drop/[Kira] Something - 02.mkv");
    let paths = ["drop/Who Knows/01.mkv", "drop/[Kira] Something - 02.mkv"];
    let job = rig
        .add(Mode::Anime, &rig.adding(AddHow::Copy, None, &paths))
        .await;
    assert_eq!((job.done, job.left_count), (2, 0));
    assert_eq!(
        rig.disk("Anime"),
        [
            "Anime/Unsorted/Who Knows 01/01.mkv",
            "Anime/Unsorted/[Kira] Something - 02/[Kira] Something - 02.mkv",
        ]
    );
    assert!(rig.rows().await.iter().all(|row| row.1.is_none()));
}

#[tokio::test]
async fn a_file_that_is_not_what_it_says_stays_out() {
    let rig = Rig::new().await;
    rig.put("drop/Frieren - 01.mkv");
    rig.fill("drop/Frieren - 02.mkv", b"MZ and more");
    let paths = [
        "drop/Frieren - 01.mkv",
        "drop/Frieren - 02.mkv",
        "drop/Frieren - 03.mkv",
    ];
    let job = rig
        .add(Mode::Anime, &rig.adding(AddHow::Move, Some(1), &paths))
        .await;
    assert_eq!((job.state, job.done), (JobState::Done, 1));
    assert_eq!(
        rig.left(&job),
        [
            pair("drop/Frieren - 02.mkv", "type_mismatch"),
            pair("drop/Frieren - 03.mkv", "file_missing"),
        ]
    );
    assert_eq!(rig.disk("drop"), ["drop/Frieren - 02.mkv"]);
    let told: Vec<(String, String)> = sqlx::query_as("SELECT stage, decision FROM safety_events")
        .fetch_all(&rig.db.reader)
        .await
        .unwrap();
    assert_eq!(told, [pair("type_check", "fail")]);
}

#[tokio::test]
async fn one_that_was_stopped_goes_on_with_the_rest() {
    for how in [AddHow::Copy, AddHow::Move] {
        let mut rig = Rig::new().await;
        rig.crosses = true;
        let big = |n: u8| [MKV, &vec![n; 3_000_000]].concat();
        rig.fill("drop/Frieren - 01.mkv", &big(1));
        rig.fill("drop/Frieren - 02.mkv", &big(2));
        let paths = ["drop/Frieren - 01.mkv", "drop/Frieren - 02.mkv"];
        let mut adding = rig.adding(how, Some(1), &paths);
        let meter = meter(Mode::Anime);
        // In the middle of the second.
        let stopper = meter.clone();
        let watch = tokio::spawn(async move {
            while stopper.job().done < 1 {
                tokio::task::yield_now().await;
            }
            stopper.stop();
        });
        let job = rig.add_with(&adding, &meter).await;
        watch.await.unwrap();
        assert_eq!((job.state, job.done), (JobState::Stopped, 1));
        assert_eq!(rig.disk("Anime").len(), 1, "nothing half is left");
        let stayed = if how == AddHow::Copy { 2 } else { 1 };
        assert_eq!(rig.disk("drop").len(), stayed);

        adding.again = true;
        let job = rig.add(Mode::Anime, &adding).await;
        assert_eq!(
            (job.state, job.done, job.left_count),
            (JobState::Done, 2, 0)
        );
        assert_eq!(rig.disk("Anime").len(), 2);
        assert_eq!(rig.rows().await.len(), 2);
        assert_eq!(rig.disk("drop").len(), 2 * (stayed - 1));
    }
}

#[tokio::test]
async fn one_that_did_not_come_in_leaves_no_empty_folder() {
    let rig = Rig::new().await;
    rig.fill(
        "drop/Frieren - 01.mkv",
        &[MKV, &vec![1; 3_000_000]].concat(),
    );
    let adding = rig.adding(AddHow::Copy, Some(1), &["drop/Frieren - 01.mkv"]);
    let meter = meter(Mode::Anime);
    let stopper = meter.clone();
    let watch = tokio::spawn(async move {
        while stopper.job().bytes == 0 {
            tokio::task::yield_now().await;
        }
        stopper.stop();
    });
    let job = rig.add_with(&adding, &meter).await;
    watch.await.unwrap();
    assert_eq!((job.state, job.done), (JobState::Stopped, 0));
    assert_eq!(std::fs::read_dir(rig.at("Anime")).unwrap().count(), 0);
}

#[tokio::test]
async fn a_move_that_ended_before_the_old_file_went_finishes_it() {
    let rig = Rig::new().await;
    rig.put("drop/Frieren - 01.mkv");
    let paths = ["drop/Frieren - 01.mkv"];
    rig.add(Mode::Anime, &rig.adding(AddHow::Copy, Some(1), &paths))
        .await;
    let mut adding = rig.adding(AddHow::Move, Some(1), &paths);
    adding.again = true;
    let job = rig.add(Mode::Anime, &adding).await;
    assert_eq!((job.done, job.left_count), (1, 0));
    assert_eq!(rig.disk("drop"), Vec::<String>::new());
    assert_eq!(rig.disk("Anime").len(), 1);
}

#[tokio::test]
async fn the_copy_of_a_crash_is_cleaned_up_and_nothing_else() {
    let rig = Rig::new().await;
    let was_at = async |path: &str| {
        keep(&rig.db, PART, &(rig.at(path), rig.at("Anime")))
            .await
            .unwrap();
        clean_up(&rig.db).await.unwrap();
    };
    rig.put("Anime/Frieren/.enten-add.part");
    rig.put("Anime/Frieren/Frieren - 01.mkv");
    was_at("Anime/Frieren/.enten-add.part").await;
    assert_eq!(rig.disk("Anime"), ["Anime/Frieren/Frieren - 01.mkv"]);
    rig.put("Anime/Mushishi/Season 01/.enten-add.part");
    was_at("Anime/Mushishi/Season 01/.enten-add.part").await;
    assert!(!rig.at("Anime/Mushishi").exists(), "nor its empty folders");
    was_at("Anime/Frieren/Frieren - 01.mkv").await;
    assert_eq!(rig.disk("Anime").len(), 1);
    assert_eq!(
        kept::<(PathBuf, PathBuf)>(&rig.db, PART).await.unwrap(),
        None
    );
}

#[tokio::test]
async fn a_folder_that_is_away_ends_it_before_anything_is_touched() {
    let rig = Rig::new().await;
    rig.put("drop/Frieren - 01.mkv");
    rig.put("drop/Frieren - 02.mkv");
    let add = async |path: &str| {
        let adding = rig.adding(AddHow::Move, Some(1), &[path]);
        rig.add(Mode::Anime, &adding).await
    };
    add("drop/Frieren - 01.mkv").await;
    std::fs::rename(rig.at("Anime"), rig.at("Away")).unwrap();
    let job = add("drop/Frieren - 02.mkv").await;
    assert_eq!(job.state, JobState::Failed);
    assert_eq!(rig.left(&job), [pair("Anime", "folder_offline")]);
    assert_eq!(rig.disk("drop"), ["drop/Frieren - 02.mkv"]);
    assert!(!rig.at("Anime").exists());
}
