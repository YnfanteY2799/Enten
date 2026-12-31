use super::super::job::JobKind;
use super::super::naming::Naming;
use super::super::scan::scan;
use super::*;
use crate::db;

const POINTS: [Point; 5] = [
    Point::Noted,
    Point::HalfCopied,
    Point::Named,
    Point::Pointed,
    Point::Deleted,
];

struct Rig {
    dir: tempfile::TempDir,
    db: Db,
    roots: Vec<Root>,
    filing: Mutex<()>,
    storage: Storage,
}

impl Rig {
    /// `Old` and `New` for anime, `Manga` for manga, with three series.
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let folders = [
            (Mode::Anime, "New"),
            (Mode::Anime, "Old"),
            (Mode::Manga, "Manga"),
        ];
        let roots = folders.map(|(mode, name)| {
            let path = dir.path().join(name);
            std::fs::create_dir_all(&path).unwrap();
            Root::new(mode, &path.to_string_lossy())
        });
        let rig = Self {
            dir,
            db,
            roots: roots.to_vec(),
            filing: Mutex::new(()),
            storage: Storage {
                reserve_gb: 5,
                ..Storage::default()
            },
        };
        rig.run(
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES \
               (1, 'anime', 'One', 0, 0), (2, 'anime', 'Two', 0, 0), (3, 'manga', 'Three', 0, 0)",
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
        self.dir.path().join(path)
    }

    fn put(&self, path: &str) {
        self.fill(path, path.as_bytes());
    }

    fn fill(&self, path: &str, bytes: &[u8]) {
        let path = self.at(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, bytes).unwrap();
    }

    async fn scan(&self) {
        scan(&self.db, &self.roots, None, true).await.unwrap();
        self.run(
            "UPDATE files SET series_id = 1 WHERE path GLOB '*[/\\]One*'; UPDATE files SET series_id = 2 WHERE path GLOB '*[/\\]Two*'; \
             UPDATE files SET series_id = 3 WHERE path GLOB '*[/\\]Three*'",
        )
        .await;
    }

    fn plan(&self, what: What) -> Kept {
        Kept {
            job: LibraryJob::new(JobKind::Move, Mode::Anime),
            what,
            to: self.roots[0].path.to_string_lossy().into_owned(),
        }
    }

    fn all(&self) -> Kept {
        let old = self.roots[1].path.to_string_lossy().into_owned();
        self.plan(What::Folder(old))
    }

    fn mover(&self) -> Mover<'_> {
        let meter = Meter::new(LibraryJob::new(JobKind::Move, Mode::Anime), |_| {});
        let meter = Arc::new(meter);
        Mover::new(
            &self.db,
            &self.storage,
            &self.roots,
            meter,
            &self.filing,
            None,
            Naming::default().homes(Mode::Anime),
        )
    }

    /// Every file below the test's folder, as `path=its content`. The database is left out.
    fn disk(&self) -> Vec<String> {
        let mut found = Vec::new();
        let mut folders = vec![self.dir.path().to_path_buf()];
        while let Some(folder) = folders.pop() {
            for entry in std::fs::read_dir(folder).unwrap().flatten() {
                let path = entry.path();
                if path.is_dir() {
                    folders.push(path);
                } else if !entry.file_name().to_string_lossy().starts_with("enten.db") {
                    let bytes = std::fs::read(&path).unwrap();
                    let text = String::from_utf8_lossy(&bytes[..bytes.len().min(40)]).into_owned();
                    found.push(format!("{}={text}", self.short(&path.to_string_lossy())));
                }
            }
        }
        found.sort();
        found
    }

    fn short(&self, path: &str) -> String {
        let path = Path::new(path).strip_prefix(self.dir.path()).unwrap();
        path.to_string_lossy().replace('\\', "/")
    }

    /// The rows, with ` lost` after the ones without a file.
    async fn rows(&self) -> Vec<String> {
        let rows: Vec<(String, bool)> =
            sqlx::query_as("SELECT path, missing_at IS NOT NULL FROM files ORDER BY path")
                .fetch_all(&self.db.reader)
                .await
                .unwrap();
        let mut rows: Vec<String> = rows
            .iter()
            .map(|(path, lost)| self.short(path) + if *lost { " lost" } else { "" })
            .collect();
        rows.sort();
        rows
    }

    /// Each row has its file, and each file is there once.
    async fn whole(&self, files: &[&str]) {
        let disk = self.disk();
        for file in files {
            let copies = disk
                .iter()
                .filter(|one| one.ends_with(&format!("={file}")))
                .count();
            assert_eq!(copies, 1, "{file} in {disk:?}");
        }
        assert_eq!(disk.len(), files.len(), "{disk:?}");
        for row in self.rows().await {
            assert!(self.at(&row).is_file(), "{row} has no file");
        }
    }
}

fn lefts(job: &LibraryJob, rig: &Rig) -> Vec<String> {
    let left = job.left.iter();
    left.map(|one| format!("{} {}", rig.short(&one.path), one.reason))
        .collect()
}

#[tokio::test]
async fn a_folder_goes_with_everything_the_library_knows() {
    for copies in [false, true] {
        let rig = Rig::new().await;
        for path in [
            "Old/One/Season 01/a.mkv",
            "Old/One/Season 01/a.en.ass",
            "Old/One/Season 01/ab.ass",
            "Old/One/Season 01/b.mkv",
            "Old/Unsorted/x/y.mkv",
            "Old/Two/linked.mkv",
            "Old/Two/lost.mkv",
            "Old/notes.txt",
            "New/Two/there.mkv",
        ] {
            rig.put(path);
        }
        rig.scan().await;
        rig.run("UPDATE files SET origin = 'import' WHERE path LIKE '%linked%'")
            .await;
        std::fs::remove_file(rig.at("Old/Two/lost.mkv")).unwrap();
        rig.scan().await;

        let mut mover = rig.mover();
        mover.copies = copies;
        let end = mover.run(&rig.all()).await.unwrap();
        let job = mover.meter.job();
        assert_eq!((end.state, end.empty), (JobState::Done, false));
        assert_eq!((job.done, job.total, job.bytes), (3, 3, job.total_bytes));
        assert_eq!(
            lefts(&job, &rig),
            [
                "Old/Two/linked.mkv qbittorrent",
                "Old/One/Season 01/ab.ass unknown",
                "Old/notes.txt unknown",
            ]
        );
        assert_eq!(
            rig.rows().await,
            [
                "New/One/Season 01/a.mkv",
                "New/One/Season 01/b.mkv",
                "New/Two/there.mkv",
                "New/Unsorted/x/y.mkv",
                "Old/Two/linked.mkv",
                "Old/Two/lost.mkv lost",
            ]
        );
        assert!(rig.at("New/One/Season 01/a.en.ass").is_file());
        assert!(!rig.at("Old/Unsorted").exists());
        // The scan that follows has nothing to say.
        let report = scan(&rig.db, &rig.roots, None, true).await.unwrap();
        assert!(!report.changed(), "{report:?}");
    }
}

#[tokio::test]
async fn an_old_folder_without_library_files_is_empty_and_what_was_lost_follows() {
    let rig = Rig::new().await;
    for path in ["Old/One/a.mkv", "Old/One/b.mkv"] {
        rig.put(path);
    }
    rig.scan().await;
    std::fs::remove_file(rig.at("Old/One/b.mkv")).unwrap();
    let mover = rig.mover();
    let end = mover.run(&rig.all()).await.unwrap();
    assert!(end.empty);
    assert_eq!(rig.rows().await, ["New/One/a.mkv", "New/One/b.mkv lost"]);
    let old = rig.at("Old");
    remove_if_empty(&old, std::slice::from_ref(&old));
    remove_if_empty(&old, &[old.join("Videos")]);
    assert!(old.is_dir(), "a folder of the account stays");
    remove_if_empty(&old, &[rig.at("New")]);
    assert!(!old.exists());
}

#[tokio::test]
async fn a_crash_at_any_moment_loses_nothing() {
    let files = ["Old/One/a.mkv", "Old/One/a.ass", "Old/One/b.mkv"];
    for copies in [false, true] {
        for point in POINTS {
            if point == Point::HalfCopied && !copies {
                continue;
            }
            let rig = Rig::new().await;
            for path in files {
                rig.put(path);
            }
            rig.scan().await;
            let mut mover = rig.mover();
            mover.copies = copies;
            mover.crash = Some(point);
            let end = mover.run(&rig.all()).await.unwrap();
            assert_eq!(end.state, JobState::Failed, "{point:?}");
            // The row has a whole file at every moment, but for the one between the new name and the row.
            let row = &rig.rows().await[0];
            let bytes = std::fs::read(rig.at(row));
            if copies || point != Point::Named {
                assert_eq!(bytes.unwrap(), b"Old/One/a.mkv", "{point:?}");
            }

            // What the next start shows: not "0 of 0", also when it ends at the first file.
            let known: Kept = kept(&rig.db, JOB).await.unwrap().unwrap();
            assert_eq!((known.job.done, known.job.total), (0, 2), "{point:?}");

            settle(&rig.db).await.unwrap();
            rig.whole(&files).await;
            settle(&rig.db).await.unwrap();
            let report = scan(&rig.db, &rig.roots, None, true).await.unwrap();
            assert!(!report.changed(), "{copies} {point:?} {report:?}");

            let mut mover = rig.mover();
            mover.copies = copies;
            let end = mover.run(&rig.all()).await.unwrap();
            assert!(end.empty, "{point:?}");
            rig.whole(&files).await;
            assert_eq!(rig.rows().await, ["New/One/a.mkv", "New/One/b.mkv"]);
            assert!(rig.at("New/One/a.ass").is_file(), "{point:?}");
        }
    }
}

#[tokio::test]
async fn a_scan_before_the_crash_is_settled_still_finds_the_file() {
    // Enten could not read what it had written down.
    let rig = Rig::new().await;
    rig.put("Old/One/a.mkv");
    rig.scan().await;
    let mut mover = rig.mover();
    mover.crash = Some(Point::Named);
    mover.run(&rig.all()).await.unwrap();
    forget(&rig.db, STEP).await.unwrap();
    scan(&rig.db, &rig.roots, None, true).await.unwrap();
    assert_eq!(rig.rows().await, ["New/One/a.mkv"]);
    let series: Option<i64> = sqlx::query_scalar("SELECT series_id FROM files")
        .fetch_one(&rig.db.reader)
        .await
        .unwrap();
    assert_eq!(series, Some(1));
}

#[tokio::test]
async fn two_different_files_are_never_taken_for_copies() {
    let rig = Rig::new().await;
    rig.put("Old/One/a.mkv");
    rig.scan().await;
    let mut mover = rig.mover();
    mover.crash = Some(Point::Noted);
    mover.run(&rig.all()).await.unwrap();
    // Someone else puts a file of the same size where it was going.
    rig.fill("New/One/a.mkv", b"New/One/a.mkv");
    settle(&rig.db).await.unwrap();
    assert_eq!(
        rig.disk(),
        ["New/One/a.mkv=New/One/a.mkv", "Old/One/a.mkv=Old/One/a.mkv"]
    );
    assert_eq!(rig.rows().await, ["Old/One/a.mkv"]);
}

#[tokio::test]
async fn a_taken_name_gets_a_number_and_its_subtitle_too() {
    for copies in [false, true] {
        let rig = Rig::new().await;
        for path in ["Old/One/a.mkv", "Old/One/a.ass", "New/One/a.mkv"] {
            rig.put(path);
        }
        rig.scan().await;
        let mut mover = rig.mover();
        mover.copies = copies;
        mover.run(&rig.all()).await.unwrap();
        assert_eq!(
            rig.disk(),
            [
                "New/One/a (1).ass=Old/One/a.ass",
                "New/One/a (1).mkv=Old/One/a.mkv",
                "New/One/a.mkv=New/One/a.mkv",
            ]
        );
        assert_eq!(rig.rows().await, ["New/One/a (1).mkv", "New/One/a.mkv"]);
    }
}

#[tokio::test]
async fn a_full_drive_ends_it_and_nothing_is_half_there() {
    let mut rig = Rig::new().await;
    let files = ["Old/One/a.mkv", "Old/One/b.mkv"];
    for path in files {
        rig.put(path);
    }
    rig.scan().await;
    // No drive has this much room to keep free.
    rig.storage.reserve_gb = u32::MAX;
    let mut mover = rig.mover();
    mover.copies = true;
    let end = mover.run(&rig.all()).await.unwrap();
    assert_eq!((end.state, end.empty), (JobState::Failed, false));
    let job = mover.meter.job();
    assert_eq!(lefts(&job, &rig), ["Old/One/a.mkv disk_full"]);
    assert_eq!((job.done, job.total, job.bytes), (0, 2, 0));
    rig.whole(&files).await;
    assert!(!rig.at("New/One").exists());
}

#[tokio::test]
async fn stop_leaves_the_file_it_is_at_where_it_was() {
    let rig = Rig::new().await;
    rig.fill("Old/One/a.mkv", &vec![b'a'; 3_000_000]);
    rig.scan().await;
    let plan = rig.all();
    let mut mover = rig.mover();
    mover.copies = true;
    mover.meter.stop();
    // Between two files.
    assert_eq!(mover.run(&plan).await.unwrap().state, JobState::Stopped);
    // In the middle of one.
    let item = todo(&rig.db, &rig.roots, &plan)
        .await
        .unwrap()
        .items
        .remove(0);
    let drive = disk::drive_of(&rig.roots[0].path);
    let halt = mover.carry(&item, &rig.roots[0], drive.as_deref()).await;
    assert_eq!(halt, Err(Halt::Stopped));
    assert_eq!(rig.disk().len(), 1);
    assert_eq!(rig.rows().await, ["Old/One/a.mkv"]);
    assert_eq!(mover.meter.job().bytes, 0);
    assert!(kept::<Step>(&rig.db, STEP).await.unwrap().is_none());
}

#[cfg(windows)]
#[tokio::test]
async fn a_file_that_is_open_is_tried_again_and_the_others_go() {
    use std::os::windows::fs::OpenOptionsExt;
    for copies in [false, true] {
        let rig = Rig::new().await;
        let files = ["Old/One/a.mkv", "Old/One/b.mkv"];
        for path in files {
            rig.put(path);
        }
        rig.scan().await;
        // As a player has it: others may read and write, and not delete.
        let open = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(3)
            .open(rig.at("Old/One/a.mkv"))
            .unwrap();
        let mut mover = rig.mover();
        mover.copies = copies;
        let end = mover.run(&rig.all()).await.unwrap();
        assert_eq!((end.state, end.empty), (JobState::Done, false));
        assert_eq!(
            lefts(&mover.meter.job(), &rig),
            ["Old/One/a.mkv in_use"],
            "{copies}"
        );
        rig.whole(&files).await;
        assert_eq!(rig.rows().await, ["New/One/b.mkv", "Old/One/a.mkv"]);
        drop(open);
        assert!(rig.mover().run(&rig.all()).await.unwrap().empty);
        rig.whole(&files).await;
    }
}

#[tokio::test]
async fn a_drive_that_goes_away_is_not_an_empty_folder() {
    for gone in ["Old", "New"] {
        let rig = Rig::new().await;
        rig.put("Old/One/a.mkv");
        rig.put("New/Two/b.mkv");
        rig.scan().await;
        std::fs::rename(rig.at(gone), rig.at("away")).unwrap();
        let mover = rig.mover();
        let end = mover.run(&rig.all()).await.unwrap();
        assert_eq!((end.state, end.empty), (JobState::Failed, false), "{gone}");
        assert_eq!(mover.meter.job().left[0].reason, "folder_offline");
        assert_eq!(rig.rows().await, ["New/Two/b.mkv", "Old/One/a.mkv"]);
        assert!(!rig.at(gone).exists(), "it is not made again");
    }
}

#[tokio::test]
async fn only_the_series_that_were_picked_go() {
    let rig = Rig::new().await;
    for path in [
        "Old/One/a.mkv",
        "Old/One/cover.png",
        "Old/Two/b.mkv",
        "New/One/c.mkv",
    ] {
        rig.put(path);
    }
    rig.scan().await;
    let plan = rig.plan(What::Series(vec![1]));
    let mover = rig.mover();
    mover.run(&plan).await.unwrap();
    let job = mover.meter.job();
    assert_eq!((job.done, job.total), (1, 1));
    // Only the folder of that series is looked at.
    assert_eq!(lefts(&job, &rig), ["Old/One/cover.png unknown"]);
    assert_eq!(
        rig.rows().await,
        ["New/One/a.mkv", "New/One/c.mkv", "Old/Two/b.mkv"]
    );
}

#[tokio::test]
async fn a_row_that_goes_away_meanwhile_leaves_the_file_where_it_was() {
    for copies in [false, true] {
        let rig = Rig::new().await;
        rig.put("Old/One/a.mkv");
        rig.scan().await;
        let plan = rig.all();
        let item = todo(&rig.db, &rig.roots, &plan)
            .await
            .unwrap()
            .items
            .remove(0);
        let mut mover = rig.mover();
        mover.copies = copies;
        let step = Step {
            id: item.id,
            from: item.path.clone(),
            to: rig.at("New/One/a.mkv"),
            beside: Vec::new(),
            folder: false,
        };
        rig.run("DELETE FROM files").await;
        let root = &rig.roots[0].path;
        assert_eq!(mover.take(&step, &item, root).await, Ok(false));
        assert_eq!(rig.disk(), ["Old/One/a.mkv=Old/One/a.mkv"]);
        // And before it began.
        let drive = disk::drive_of(root);
        let went = mover.carry(&item, &rig.roots[0], drive.as_deref()).await;
        assert_eq!(went, Ok(()));
        assert_eq!(rig.disk(), ["Old/One/a.mkv=Old/One/a.mkv"]);
    }
}

#[tokio::test]
async fn a_folder_with_both_modes_gives_only_its_own() {
    let mut rig = Rig::new().await;
    let old = rig.at("Old").to_string_lossy().into_owned();
    rig.roots[2] = Root::new(Mode::Manga, &old);
    for path in ["Old/One/a.mkv", "Old/Three/v01.cbz", "Old/other.cbz"] {
        rig.put(path);
    }
    rig.scan().await;
    rig.mover().run(&rig.all()).await.unwrap();
    assert_eq!(
        rig.rows().await,
        ["New/One/a.mkv", "Old/Three/v01.cbz", "Old/other.cbz"]
    );
}

#[tokio::test]
async fn a_chapter_of_images_counts_as_one() {
    let mut rig = Rig::new().await;
    std::fs::create_dir_all(rig.at("Shelf")).unwrap();
    let shelf = rig.at("Shelf").to_string_lossy().into_owned();
    rig.roots.push(Root::new(Mode::Manga, &shelf));
    for page in ["1.jpg", "2.jpg", "3.jpg"] {
        rig.put(&format!("Manga/Three/c001/{page}"));
    }
    rig.put("Manga/Three/v01.cbz");
    rig.scan().await;
    let plan = Kept {
        job: LibraryJob::new(JobKind::Move, Mode::Manga),
        what: What::Series(vec![3]),
        to: shelf,
    };
    let mover = rig.mover();
    mover.run(&plan).await.unwrap();
    let job = mover.meter.job();
    assert_eq!((job.done, job.total, job.left_count), (2, 2, 0));
    assert_eq!(rig.rows().await.len(), 4);
    assert!(!rig.at("Manga/Three").exists());
}

#[tokio::test]
async fn what_is_kept_of_a_job_is_read_again() {
    let rig = Rig::new().await;
    let mut plan = rig.plan(What::Series(vec![1, 2]));
    plan.job.done = 4;
    plan.job.leave("a.mkv", "in_use");
    keep(&rig.db, JOB, &plan).await.unwrap();
    let again: Kept = kept(&rig.db, JOB).await.unwrap().unwrap();
    assert_eq!(again.job, plan.job);
    assert!(concerns(&again, &rig.roots[0]) && !concerns(&again, &rig.roots[1]));
    assert!(empties(&rig.all(), &rig.roots[1]) && !empties(&again, &rig.roots[1]));
}
