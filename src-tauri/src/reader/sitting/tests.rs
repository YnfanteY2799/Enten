use serde_json::json;

use super::super::book::tests::{cbz, png};
use super::super::novel::tests::{epub, nav};
use super::*;
use crate::db;

struct Rig {
    dir: tempfile::TempDir,
    db: Db,
    settings: Settings,
    reading: Reading,
}

impl Rig {
    async fn new(sql: &[&'static str]) -> Self {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let rig = Self {
            settings: player::tests::settings(json!({})).await,
            reading: Reading::default(),
            dir,
            db,
        };
        for one in sql {
            rig.run(one).await;
        }
        rig
    }

    async fn run(&self, sql: &'static str) {
        let done = self.db.execute(Priority::User, sqlx::query(sql)).await;
        done.unwrap();
    }

    /// A book of this many pages, for this unit.
    async fn put(&self, id: i64, name: &str, pages: usize, unit: Option<i64>, to: Option<f64>) {
        let path = self.dir.path().join(name);
        let names: Vec<String> = (1..=pages).map(|page| format!("{page}.png")).collect();
        let files: Vec<(&str, Vec<u8>)> = names
            .iter()
            .map(|name| (name.as_str(), png(100, 150)))
            .collect();
        cbz(&path, &files);
        let row = sqlx::query(
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, unit_to, seen_at) VALUES (?1, ?2, 1, 1, 1, ?3, ?4, 1)",
        );
        let row = row
            .bind(id)
            .bind(path.to_string_lossy().into_owned())
            .bind(unit)
            .bind(to);
        self.db.execute(Priority::User, row).await.unwrap();
    }

    /// A novel with these parts, for this unit.
    async fn write(&self, id: i64, name: &str, spine: &[(&str, &str)], unit: Option<i64>) {
        let path = self.dir.path().join(name);
        epub(
            &path,
            spine,
            &[nav(&[
                ("One", "1.xhtml"),
                ("Two", "2.xhtml"),
                ("Copyright", "z.xhtml"),
            ])],
        );
        let row = sqlx::query(
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES (?1, ?2, 1, 1, 1, ?3, 1)",
        );
        let row = row
            .bind(id)
            .bind(path.to_string_lossy().into_owned())
            .bind(unit);
        self.db.execute(Priority::User, row).await.unwrap();
    }

    async fn at(&self, session: &str, part: usize, block: usize, seen: bool) -> (f64, bool) {
        let at = Spot { part, block };
        let kept = self
            .reading
            .keep_place(&self.db, session, at, seen)
            .await
            .unwrap();
        (kept.0.map_or(-1.0, |progress| progress.fraction), kept.1)
    }

    async fn marks(&self) -> Vec<(usize, usize, String)> {
        let marks = self.reading.marks(&self.db, 1).await.unwrap().into_iter();
        marks
            .map(|mark| (mark.spot.part, mark.spot.block, mark.words))
            .collect()
    }

    async fn open(&self, file: i64) -> ReaderSession {
        self.reading
            .begin(&self.db, &self.settings, (file, false))
            .await
            .unwrap()
    }

    async fn progress(&self, unit: i64) -> Option<(Option<i64>, Option<i64>, f64, bool)> {
        sqlx::query_as("SELECT page, pages, fraction, completed FROM progress WHERE unit_id = ?1")
            .bind(unit)
            .fetch_optional(&self.db.reader)
            .await
            .unwrap()
    }

    async fn events(&self) -> Vec<(i64, String, Option<String>)> {
        sqlx::query_as("SELECT unit_id, event, player FROM history ORDER BY id")
            .fetch_all(&self.db.reader)
            .await
            .unwrap()
    }
}

const SERIES: &str = "INSERT INTO series (id, mode, title_romaji, country, created_at, updated_at) VALUES (1, 'manga', 'Berserk', 'JP', 0, 0), (2, 'anime', 'Frieren', 'JP', 0, 0)";
const CHAPTERS: &str = "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'chapter', 1), (2, 1, 'chapter', 2), (3, 1, 'chapter', 3), (4, 1, 'chapter', 4), (5, 1, 'chapter', 5)";

#[tokio::test]
async fn it_opens_again_at_the_page_and_the_last_one_makes_it_read() {
    let rig = Rig::new(&[SERIES, CHAPTERS]).await;
    rig.put(1, "Berserk c001.cbz", 5, Some(1), None).await;
    let first = rig.open(1).await;
    assert_eq!((first.at, first.pages.len()), (0, 5));
    // Opening it is not reading it.
    assert_eq!(rig.progress(1).await, None);

    let (progress, finished) = rig.reading.keep(&rig.db, &first.session, 2).await.unwrap();
    assert_eq!((progress.unwrap().page, finished), (Some(2), false));
    let second = rig.open(1).await;
    assert_eq!(second.at, 2);
    assert_ne!(second.session, first.session);
    // The old one is over.
    let late = rig.reading.keep(&rig.db, &first.session, 4).await;
    assert_eq!(late.unwrap_err().code, "reader_closed");
    let past = rig.reading.keep(&rig.db, &second.session, 5).await;
    assert_eq!(past.unwrap_err().code, "invalid_args");

    let (_, finished) = rig.reading.keep(&rig.db, &second.session, 4).await.unwrap();
    assert!(finished);
    assert_eq!(rig.progress(1).await, Some((Some(4), Some(5), 1.0, true)));
    // Turning back afterwards takes nothing away, and it is not finished twice.
    let (_, finished) = rig.reading.keep(&rig.db, &second.session, 3).await.unwrap();
    assert!(!finished);
    let (_, finished) = rig.reading.keep(&rig.db, &second.session, 4).await.unwrap();
    assert!(!finished);
    assert_eq!(rig.progress(1).await, Some((Some(4), Some(5), 1.0, true)));
    let event = |what: &str| (1, what.to_string(), Some("reader".to_string()));
    assert_eq!(rig.events().await, [event("started"), event("completed")]);

    // Read again: from the first page, and it stays read.
    let again = rig.open(1).await;
    assert_eq!(again.at, 0);
    rig.reading.keep(&rig.db, &again.session, 1).await.unwrap();
    assert!(rig.progress(1).await.unwrap().3);
}

#[tokio::test]
async fn nearly_all_of_it_is_read_too_and_a_file_with_several_chapters_counts_for_each() {
    let mut rig = Rig::new(&[SERIES, CHAPTERS]).await;
    rig.put(1, "Berserk c001-003.cbz", 20, Some(1), Some(3.0))
        .await;
    let open = rig.open(1).await;
    rig.reading.keep(&rig.db, &open.session, 17).await.unwrap();
    assert_eq!(
        rig.progress(1).await,
        Some((Some(17), Some(20), 0.9, false))
    );
    assert_eq!(rig.progress(2).await, None);
    rig.reading.keep(&rig.db, &open.session, 18).await.unwrap();
    for unit in 1..=3 {
        assert!(rig.progress(unit).await.unwrap().3, "{unit}");
    }
    assert_eq!(rig.progress(4).await, None);

    rig.put(4, "Berserk c004.cbz", 20, Some(4), None).await;
    rig.settings.reader.insert("readAt".into(), json!(50));
    let open = rig.open(4).await;
    rig.reading.keep(&rig.db, &open.session, 9).await.unwrap();
    assert!(rig.progress(4).await.unwrap().3);
}

#[tokio::test]
async fn a_book_without_a_number_is_read_without_a_trace() {
    let rig = Rig::new(&[SERIES]).await;
    rig.put(1, "Guidebook.cbz", 3, None, None).await;
    let open = rig.open(1).await;
    assert_eq!((open.unit, open.next, open.previous), (None, None, None));
    assert_eq!(open.file.name, "Guidebook");
    let kept = rig.reading.keep(&rig.db, &open.session, 2).await.unwrap();
    assert_eq!(kept.0, None);
    assert_eq!(rig.events().await, []);
}

#[tokio::test]
async fn the_next_one_says_what_is_missing_before_it() {
    let rig = Rig::new(&[SERIES, CHAPTERS]).await;
    for (id, name, unit, to) in [
        (1, "c001.cbz", 1, None),
        (2, "c001 other.cbz", 1, None),
        (3, "c004.cbz", 4, Some(5.0)),
    ] {
        rig.put(id, name, 2, Some(unit), to).await;
    }
    let first = rig.open(1).await;
    assert_eq!(first.previous, None);
    let next = first.next.unwrap();
    assert_eq!(
        (next.file_id, next.number, next.to, next.missing),
        (Some(3), 4.0, Some(5.0), vec![2, 3])
    );
    // One that was read somewhere else is not missing.
    rig.run("INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (2, 1, 1, 0)")
        .await;
    assert_eq!(rig.open(1).await.next.unwrap().missing, [3]);
    let last = rig.open(3).await;
    assert_eq!(last.next, None);
    // The copy that the Library uses.
    assert_eq!(last.previous.unwrap().file_id, Some(1));
    // One that is passed over does not come next.
    rig.run("UPDATE units SET marker = 'filler' WHERE id = 4")
        .await;
    rig.run("INSERT INTO series_prefs (series_id, canon_only, updated_at) VALUES (1, 1, 0)")
        .await;
    assert_eq!(rig.open(1).await.next, None);
}

#[tokio::test]
async fn after_the_last_volume_come_the_chapters_that_are_in_none() {
    let rig = Rig::new(&[
        SERIES,
        CHAPTERS,
        "INSERT INTO units (id, series_id, kind, number) VALUES (11, 1, 'volume', 1), (12, 1, 'volume', 2)",
    ])
    .await;
    rig.put(1, "v01.cbz", 2, Some(11), None).await;
    rig.put(2, "v02.cbz", 2, Some(12), None).await;
    rig.put(3, "c003.cbz", 2, Some(3), None).await;
    rig.put(5, "c005.cbz", 2, Some(5), None).await;
    let next = rig.open(1).await.next.unwrap();
    assert_eq!((next.kind.as_str(), next.file_id), ("volume", Some(2)));
    // Nothing says which chapters it has, so nothing comes next.
    assert_eq!(rig.open(2).await.next, None);
    rig.run("UPDATE files SET inside = '{\"chapters\":[2,3,4]}' WHERE id = 2")
        .await;
    let next = rig.open(2).await.next.unwrap();
    assert_eq!((next.kind.as_str(), next.file_id), ("chapter", Some(5)));
}

#[tokio::test]
async fn what_the_user_picked_is_kept_one_by_one() {
    let rig = Rig::new(&[
        SERIES,
        "INSERT INTO series_prefs (series_id, spoiler_shield, updated_at) VALUES (1, 1, 0)",
    ])
    .await;
    rig.put(1, "a.cbz", 2, None, None).await;
    assert_eq!(rig.open(1).await.look, Look::default());
    let mode = LookChange {
        mode: Some(Some(Layout::Webtoon)),
        first_alone: Some(Some(false)),
        ..LookChange::default()
    };
    set_look(&rig.db, 1, mode.clone()).await.unwrap();
    let direction = LookChange {
        direction: Some(Some(Direction::Ltr)),
        first_alone: Some(None),
        ..LookChange::default()
    };
    let look = Look {
        mode: Some(Layout::Webtoon),
        direction: Some(Direction::Ltr),
        first_alone: None,
        group: Some("Danke".into()),
        scroll_speed: Some(12),
        turn_seconds: None,
    };
    let more = LookChange {
        group: Some(Some(" Danke ".into())),
        scroll_speed: Some(Some(12)),
        turn_seconds: Some(None),
        ..LookChange::default()
    };
    set_look(&rig.db, 1, more).await.unwrap();
    let wild = LookChange {
        turn_seconds: Some(Some(1)),
        ..LookChange::default()
    };
    let refused = set_look(&rig.db, 1, wild).await.unwrap_err();
    assert_eq!(refused.code, "invalid_args");
    assert_eq!(set_look(&rig.db, 1, direction).await.unwrap(), look);
    assert_eq!(rig.open(1).await.look, look);
    let shield: i64 =
        sqlx::query_scalar("SELECT spoiler_shield FROM series_prefs WHERE series_id = 1")
            .fetch_one(&rig.db.reader)
            .await
            .unwrap();
    assert_eq!(shield, 1);
    for series in [2, 9] {
        let refused = set_look(&rig.db, series, mode.clone()).await.unwrap_err();
        assert_eq!(refused.code, "not_found");
    }
}

/// `ComicInfo.xml`, the country, the pages and the setting, and what comes of them.
type Case<'a> = (
    Option<&'a str>,
    Option<&'a str>,
    &'a [PageSize],
    Option<&'a str>,
    Found,
);

#[test]
fn how_a_book_is_read_when_nobody_said() {
    let page = |width, height| PageSize {
        width: Some(width),
        height: Some(height),
        broken: false,
    };
    let (book, strip) = (
        [page(100, 150), page(200, 150)],
        [page(80, 900), page(80, 100)],
    );
    let strips = [strip[0].clone(), strip[0].clone(), strip[1].clone()];
    let of = |mode, direction, from| Found {
        mode,
        direction,
        from,
    };
    let (rtl, ltr) = (Direction::Rtl, Direction::Ltr);
    let rows: [Case; 9] = [
        (
            None,
            None,
            &book,
            None,
            of(Layout::Paged, rtl, Said::Setting),
        ),
        (
            None,
            None,
            &[],
            Some("ltr"),
            of(Layout::Paged, ltr, Said::Setting),
        ),
        (
            None,
            None,
            &strips,
            None,
            of(Layout::Webtoon, ltr, Said::Pages),
        ),
        // Half of them is not most of them.
        (
            None,
            None,
            &strip,
            None,
            of(Layout::Paged, rtl, Said::Setting),
        ),
        (
            None,
            Some("JP"),
            &strips,
            Some("ltr"),
            of(Layout::Paged, rtl, Said::Country),
        ),
        (
            None,
            Some("KR"),
            &book,
            None,
            of(Layout::Webtoon, ltr, Said::Country),
        ),
        (
            Some("YesAndRightToLeft"),
            Some("KR"),
            &strips,
            None,
            of(Layout::Paged, rtl, Said::ComicInfo),
        ),
        (
            Some("No"),
            Some("JP"),
            &book,
            None,
            of(Layout::Paged, ltr, Said::ComicInfo),
        ),
        (
            Some("Unknown"),
            Some("JP"),
            &book,
            None,
            of(Layout::Paged, rtl, Said::Country),
        ),
    ];
    for (manga, country, pages, setting, expected) in rows {
        let got = found(manga, country, pages, setting);
        assert_eq!(got, expected, "{manga:?} {country:?} {setting:?}");
    }
}

#[tokio::test]
async fn a_page_is_only_given_for_what_is_open_and_never_while_locked() {
    let rig = Rig::new(&[SERIES, CHAPTERS]).await;
    rig.put(1, "c001.cbz", 2, Some(1), None).await;
    let (lock, locked) = (LockService::held(false), LockService::held(true));
    let open = rig.open(1).await;
    assert!(open.address.ends_with(&format!("/{}/", open.session)));
    let path = |page: &str| format!("/{}/{page}", open.session);
    let ask = |path: String| {
        let (reading, lock) = (rig.reading.clone(), &lock);
        async move { reading.page(lock, &path).await }
    };
    assert_eq!(ask(path("1")).await.unwrap(), (png(100, 150), "image/png"));
    for wrong in [
        path("x"),
        path("-1"),
        "/other/0".into(),
        "/".into(),
        "/0".into(),
    ] {
        assert_eq!(ask(wrong).await, Err(StatusCode::NOT_FOUND));
    }
    std::fs::remove_file(rig.dir.path().join("c001.cbz")).unwrap();
    assert_eq!(ask(path("0")).await, Err(StatusCode::GONE));
    let shut = rig.reading.page(&locked, &path("1")).await;
    assert_eq!(shut, Err(StatusCode::FORBIDDEN));
}

#[tokio::test]
async fn the_reader_is_open_from_when_a_chapter_opens_until_that_one_is_closed() {
    let rig = Rig::new(&[SERIES, CHAPTERS]).await;
    rig.put(1, "c001.cbz", 2, Some(1), None).await;
    rig.put(2, "c002.cbz", 2, Some(2), None).await;
    // The cleanup rules ask this before they take a file.
    assert!(!rig.reading.is_open());
    let first = rig.open(1).await;
    assert!(rig.reading.is_open());
    let second = rig.open(2).await;
    // The first one is over: closing it again closes nothing.
    rig.reading.end(Some(&first.session));
    assert!(rig.reading.is_open());
    rig.reading.end(Some(&second.session));
    assert!(!rig.reading.is_open());
    rig.open(1).await;
    rig.reading.end(None);
    assert!(!rig.reading.is_open());
}

#[tokio::test]
async fn whose_copy_is_read_is_remembered() {
    let rig = Rig::new(&[SERIES, CHAPTERS]).await;
    for (id, name, unit) in [
        (1, "c001 [A].cbz", 1),
        (2, "c001 [B].cbz", 1),
        (3, "c002 [A].cbz", 2),
        (4, "c002 [B].cbz", 2),
        (5, "c003 [A].cbz", 3),
    ] {
        rig.put(id, name, 2, Some(unit), None).await;
    }
    rig.run(
        "UPDATE files SET quality = json_object('group', CASE WHEN path LIKE '%[A]%' THEN 'A' ELSE 'B' END)",
    )
    .await;
    let first = rig.open(1).await;
    let copies: Vec<_> = first
        .copies
        .iter()
        .map(|copy| (copy.file_id, copy.group.as_deref()))
        .collect();
    assert_eq!(copies, [(1, Some("A")), (2, Some("B"))]);
    assert_eq!(first.next.unwrap().file_id, Some(3));

    let group = LookChange {
        group: Some(Some("b".into())),
        ..LookChange::default()
    };
    set_look(&rig.db, 1, group).await.unwrap();
    let theirs = rig.open(1).await;
    assert_eq!(theirs.file.id, Some(2));
    assert_eq!(theirs.next.unwrap().file_id, Some(4));
    // They did not do this one, and nobody else did either.
    let last = rig.open(5).await;
    assert_eq!((last.file.id, last.copies.len()), (Some(5), 0));
    assert_eq!(last.previous.unwrap().file_id, Some(4));
    // The copy itself is what was asked for.
    let exact = rig.reading.begin(&rig.db, &rig.settings, (1, true)).await;
    assert_eq!(exact.unwrap().file.id, Some(1));
}

/// A download that arrives from a second client on this computer.
mod slow {
    use super::*;
    use crate::engine::MetaFile;
    use crate::engine::arriving::{Found, rig::Rig as Slow};
    use crate::engine::early::Waits;
    use std::path::PathBuf;

    /// A page that is no smaller when it is packed.
    fn page(width: u32) -> Vec<u8> {
        let mut bytes = png(width, 1500);
        let mut seed = width | 1;
        bytes.extend((0..300_000).map(|_| {
            seed ^= seed << 13;
            seed ^= seed >> 17;
            seed ^= seed << 5;
            seed as u8
        }));
        bytes
    }

    fn pages(many: u32) -> Vec<(String, Vec<u8>)> {
        (1..=many)
            .map(|n| (format!("{n}.png"), page(1000 + n)))
            .collect()
    }

    fn chapter(folder: &Path, name: &str, pages: &[(String, Vec<u8>)]) -> PathBuf {
        let path = folder.join(name);
        let files: Vec<_> = pages
            .iter()
            .map(|(name, bytes)| (name.as_str(), bytes.clone()))
            .collect();
        cbz(&path, &files);
        path
    }

    async fn arrival(slow: &Slow) -> Arrival {
        let found = slow.engine.book_arrival(&slow.db, slow.row.id, None).await;
        match found.unwrap() {
            Found::Arriving(arrival) => *arrival,
            Found::Filed(id) => panic!("it is filed already, as {id}"),
        }
    }

    async fn ready(arrival: &Arrival, settings: &Settings) -> Result<Arc<Book>, IpcError> {
        let stage = watch::Sender::new(Waits::Start);
        let book = arriving::ready(arrival, settings, &stage);
        let book = tokio::time::timeout(Duration::from_secs(20), book).await;
        book.unwrap().map(Arc::new)
    }

    async fn whole(slow: &Slow) {
        let whole = async {
            while !slow.is_whole() {
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
        };
        tokio::time::timeout(Duration::from_secs(40), whole)
            .await
            .unwrap();
    }

    async fn settings() -> Settings {
        let mut settings = player::tests::settings(json!({})).await;
        settings.safety.scan_enabled = false;
        settings
    }

    /// Reads one while it arrives, and goes on when it is filed.
    async fn reads(slow: Slow, last: &str) {
        let settings = settings().await;
        let reading = Reading::default();
        let arrival = arrival(&slow).await;
        let book = ready(&arrival, &settings).await.unwrap();
        let open = reading.begin_arriving(&slow.db, &settings, arrival.clone(), book);
        let (open, sitting) = open.await.unwrap();
        assert!(open.arriving.as_ref().unwrap().arrived.fraction < 0.9);
        assert_eq!((open.file.id, open.pages.len()), (None, 20));
        assert_eq!(
            open.pages[0].width.zip(open.pages[1].width),
            None,
            "only the first"
        );
        assert_eq!(open.pages[0].width, Some(1001));
        let unit = open.unit.unwrap();
        assert_eq!(
            (unit.id, unit.kind.as_str(), unit.number),
            (None, "chapter", 3.0)
        );
        assert_eq!(open.file.name, "Berserk - c003");
        assert_eq!(open.series.unwrap().title, "Berserk");
        assert_eq!(open.arriving.unwrap().stage, arriving::Stage::Arriving);

        // The last one comes before what lies between.
        let read = sitting.read(19).await.unwrap();
        assert!(read == (page(1020), "image/png"));
        let here = Coming::of(&slow.db, &arrival).await.arrived;
        assert!(here.fraction < 0.95, "{here:?}");
        reading.keep(&slow.db, &open.session, 7).await.unwrap();
        let left = arriving::left_at(&slow.db, slow.row.id, arrival.index).await;
        assert_eq!(left.unwrap(), 7);

        whole(&slow).await;
        slow.file().await;
        // Its file is somewhere else now. The page waits until that is known.
        let waits = tokio::spawn({
            let sitting = Arc::clone(&sitting);
            async move { sitting.read(4).await }
        });
        tokio::time::sleep(Duration::from_millis(100)).await;
        reading.keep(&slow.db, &open.session, 9).await.unwrap();
        let filed = settled(&slow.db, &settings, &sitting).await.unwrap();
        assert!(waits.await.unwrap().unwrap().0 == page(1005));
        assert_eq!(filed.session, open.session);
        assert_eq!((filed.pages.len(), filed.pages[19].width), (20, Some(1020)));
        assert!(filed.file.name.contains(last), "{}", filed.file.name);
        assert_eq!(filed.at, 9);
        let unit = filed.unit.unwrap().id.unwrap();
        let kept = "SELECT page, pages, completed FROM progress WHERE unit_id = ?1";
        let kept = sqlx::query_as::<_, (i64, i64, bool)>(kept).bind(unit);
        let kept = kept.fetch_one(&slow.db.reader).await.unwrap();
        assert_eq!(kept, (9, 20, false));
        let (progress, _) = reading.keep(&slow.db, &open.session, 19).await.unwrap();
        assert!(progress.unwrap().completed);
        let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM arriving_pages")
            .fetch_one(&slow.db.reader)
            .await
            .unwrap();
        assert_eq!(left, 0);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_chapter_is_read_while_it_arrives_and_when_it_moves() {
        let slow = Slow::of(Mode::Manga, "Berserk", 800_000, |made| {
            chapter(made, "Berserk - c003.cbz", &pages(20))
        });
        reads(slow.await, "003").await;
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_folder_of_pages_is_read_the_same_way() {
        let slow = Slow::of(Mode::Manga, "Berserk", 800_000, |made| {
            let folder = made.join("Berserk - c003");
            std::fs::create_dir(&folder).unwrap();
            for (name, bytes) in pages(20) {
                std::fs::write(folder.join(name), bytes).unwrap();
            }
            folder
        });
        reads(slow.await, "003").await;
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn one_with_a_program_in_it_waits_until_it_is_checked() {
        let slow = Slow::of(Mode::Manga, "Berserk", 2_000_000, |made| {
            let mut files = pages(4);
            files.push(("read me.exe".into(), b"MZ".to_vec()));
            chapter(made, "Berserk - c003.cbz", &files)
        });
        let slow = slow.await;
        let refused = ready(&arrival(&slow).await, &settings().await).await;
        assert_eq!(refused.unwrap_err().code, "reader_not_yet");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_page_nobody_waits_for_lets_go() {
        let slow = Slow::of(Mode::Manga, "Berserk", 500_000, |made| {
            chapter(made, "Berserk - c003.cbz", &pages(30))
        });
        let (slow, settings) = (slow.await, settings().await);
        let reading = Reading::default();
        let arrival = arrival(&slow).await;
        let book = ready(&arrival, &settings).await.unwrap();
        let open = reading.begin_arriving(&slow.db, &settings, arrival, book);
        let (_, sitting) = open.await.unwrap();
        let ask = |page: usize| {
            let sitting = Arc::clone(&sitting);
            tokio::spawn(async move { sitting.read(page).await })
        };
        let first = ask(29);
        tokio::time::sleep(Duration::from_millis(100)).await;
        let others: Vec<_> = (10..10 + MOST_WAITING).map(ask).collect();
        let within = Duration::from_secs(5);
        let let_go = tokio::time::timeout(within, first).await.unwrap().unwrap();
        assert_eq!(let_go, Err(StatusCode::SERVICE_UNAVAILABLE));
        sitting.finish();
        for other in others {
            let ended = tokio::time::timeout(within, other).await.unwrap().unwrap();
            assert!(ended.is_ok() || ended == Err(StatusCode::SERVICE_UNAVAILABLE));
        }
    }

    #[tokio::test]
    async fn the_others_of_a_pack_come_before_and_after() {
        let file = |index: u32, path: &str| MetaFile {
            index,
            path: path.into(),
            size_bytes: 9,
            selected: index != 4,
        };
        let files = [
            file(0, "Berserk/Berserk c002.cbz"),
            file(1, "Berserk/Berserk c003/10.png"),
            file(2, "Berserk/Berserk c003/2.png"),
            file(3, "Berserk/Berserk c006.cbz"),
            file(4, "Berserk/Berserk c007.cbz"),
            file(5, "Berserk/notes.txt"),
        ];
        let books = arriving::books("Berserk", &files);
        assert_eq!(
            books,
            [
                (0, "Berserk/Berserk c002.cbz"),
                (3, "Berserk/Berserk c006.cbz"),
                (2, "Berserk/Berserk c003")
            ]
        );
        let rig = Rig::new(&[SERIES, CHAPTERS]).await;
        rig.put(9, "c004.cbz", 2, Some(4), None).await;
        let mut all = shelf(&rig.db, 1).await.unwrap();
        also_coming(&mut all, &books);
        let unit = |number| SittingUnit {
            id: None,
            kind: "chapter".into(),
            number,
            to: None,
            title: None,
        };
        let place = |one: Option<Beside>| one.map(|one| (one.file_id, one.index, one.missing));
        let (previous, next) = beside(&all, &unit(3.0), Own::Coming(2));
        assert_eq!(place(previous), Some((None, Some(0), vec![])));
        assert_eq!(place(next), Some((Some(9), None, vec![])));
        let (_, next) = beside(&all, &unit(4.0), Own::File(9));
        assert_eq!(place(next), Some((None, Some(3), vec![5])));
        assert_eq!(beside(&all, &unit(6.0), Own::Coming(3)).1, None);
    }
}

/// Ten paragraphs of ten letters, and what stands at the back.
const NOVEL: [(&str, &str); 2] = [
    (
        "1.xhtml",
        "<p>aaaaaaaaa0</p><p>aaaaaaaaa1</p><p>aaaaaaaaa2</p><p>aaaaaaaaa3</p><p>aaaaaaaaa4</p><p>aaaaaaaaa5</p><p>aaaaaaaaa6</p><p>aaaaaaaaa7</p>\
         <p>aaaaaaaaa8</p><p>aaaaaaaaa9</p>",
    ),
    ("z.xhtml", "<p>Nobody has to read this.</p>"),
];

#[tokio::test]
async fn a_novel_opens_again_at_its_paragraph() {
    let rig = Rig::new(&[SERIES, CHAPTERS]).await;
    rig.write(1, "v01.epub", &NOVEL, Some(1)).await;
    let first = rig.open(1).await;
    let text = first.text.unwrap();
    assert_eq!(
        (first.pages.len(), text.letters, text.at),
        (0, 100, Spot::default())
    );
    assert_eq!(text.end, Spot { part: 0, block: 9 });
    assert_eq!(rig.progress(1).await, None);
    assert_eq!(rig.at(&first.session, 0, 4, false).await, (0.4, false));
    assert_eq!(rig.progress(1).await, Some((None, None, 0.4, false)));
    let second = rig.open(1).await;
    assert_eq!(second.text.unwrap().at, Spot { part: 0, block: 4 });

    // Another copy of it, with its paragraphs in other files, goes on at as much of the text.
    let half = NOVEL[0]
        .1
        .split_at(NOVEL[0].1.find("<p>aaaaaaaaa3").unwrap());
    rig.write(
        2,
        "other.epub",
        &[("1.xhtml", half.0), ("2.xhtml", half.1), NOVEL[1]],
        Some(1),
    )
    .await;
    let other = rig
        .reading
        .begin(&rig.db, &rig.settings, (2, true))
        .await
        .unwrap();
    assert_eq!(other.text.unwrap().at, Spot { part: 1, block: 1 });
    // And back again: what was read last counts.
    rig.run("UPDATE progress SET updated_at = updated_at + 60000, fraction = 0.6")
        .await;
    assert_eq!(
        rig.open(1).await.text.unwrap().at,
        Spot { part: 0, block: 6 }
    );
    // Someone said it was not read at all.
    rig.run("DELETE FROM progress").await;
    assert_eq!(rig.open(1).await.text.unwrap().at, Spot::default());

    let gone = rig.reading.keep(&rig.db, &second.session, 0).await;
    assert_eq!(gone.unwrap_err().code, "reader_closed");
}

#[tokio::test]
async fn a_novel_is_read_at_the_end_of_its_last_chapter() {
    let mut rig = Rig::new(&[SERIES, CHAPTERS]).await;
    rig.write(1, "v01.epub", &NOVEL, Some(1)).await;
    let open = rig.open(1).await;
    assert_eq!(rig.at(&open.session, 0, 8, false).await, (0.8, false));
    assert_eq!(rig.at(&open.session, 0, 8, true).await, (1.0, true));
    assert_eq!(rig.at(&open.session, 0, 2, false).await, (1.0, false));
    assert!(rig.progress(1).await.unwrap().3);
    let event = |what: &str| (1, what.to_string(), Some("reader".to_string()));
    assert_eq!(rig.events().await, [event("started"), event("completed")]);
    // Read again from the front, and from then on where that was left. It stays read.
    let again = rig.open(1).await;
    assert_eq!(again.text.unwrap().at, Spot::default());
    rig.at(&again.session, 0, 3, false).await;
    assert_eq!(
        rig.open(1).await.text.unwrap().at,
        Spot { part: 0, block: 3 }
    );
    assert!(rig.progress(1).await.unwrap().3);

    rig.write(2, "v02.epub", &NOVEL, Some(2)).await;
    rig.settings.reader.insert("readAt".into(), json!(50));
    let open = rig.open(2).await;
    assert_eq!(rig.at(&open.session, 0, 5, false).await, (1.0, true));
    // One nobody knows the number of keeps its place too.
    rig.write(3, "Extra.epub", &NOVEL, None).await;
    let open = rig.open(3).await;
    rig.at(&open.session, 0, 2, false).await;
    assert_eq!(
        rig.open(3).await.text.unwrap().at,
        Spot { part: 0, block: 2 }
    );
    let none = rig
        .reading
        .mark(&rig.db, &open.session, Spot::default(), true)
        .await;
    assert!(none.is_err());
    let wild = rig
        .reading
        .keep_place(
            &rig.db,
            &rig.open(1).await.session,
            Spot { part: 0, block: 10 },
            false,
        )
        .await;
    assert_eq!(wild.unwrap_err().code, "invalid_args");
}

#[tokio::test]
async fn bookmarks_belong_to_the_volume() {
    let rig = Rig::new(&[SERIES, CHAPTERS]).await;
    rig.write(1, "v01.epub", &NOVEL, Some(1)).await;
    let open = rig.open(1).await;
    let mark = async |block, on| {
        let at = Spot { part: 0, block };
        rig.reading
            .mark(&rig.db, &open.session, at, on)
            .await
            .unwrap()
            .len()
    };
    assert_eq!(
        (
            mark(7, true).await,
            mark(3, true).await,
            mark(3, true).await
        ),
        (1, 2, 2)
    );
    assert_eq!(
        rig.marks().await,
        [(0, 3, "aaaaaaaaa3".into()), (0, 7, "aaaaaaaaa7".into())]
    );

    // The other copy has a foreword, and one more file.
    let front = format!("<p>{}</p>{}", "b".repeat(12), NOVEL[0].1);
    rig.write(
        2,
        "other.epub",
        &[("0.xhtml", "<h1>v1</h1>"), ("1.xhtml", &front), NOVEL[1]],
        Some(1),
    )
    .await;
    let other = rig
        .reading
        .begin(&rig.db, &rig.settings, (2, true))
        .await
        .unwrap();
    assert_eq!(
        rig.marks().await,
        [(1, 4, "aaaaaaaaa3".into()), (1, 8, "aaaaaaaaa7".into())]
    );
    // Taken away here is taken away.
    let left = rig
        .reading
        .mark(&rig.db, &other.session, Spot { part: 1, block: 4 }, false)
        .await
        .unwrap();
    assert_eq!(left.len(), 1);
    // They go along when the file turns out to be another volume, and stay when it is deleted.
    rig.run("UPDATE files SET unit_id = 2 WHERE id = 1").await;
    assert_eq!(rig.marks().await, []);
    assert_eq!(rig.reading.marks(&rig.db, 2).await.unwrap().len(), 1);
    rig.run("UPDATE files SET unit_id = 1 WHERE id = 1").await;
    rig.run("DELETE FROM files WHERE id = 1").await;
    assert_eq!(rig.marks().await.len(), 1);
}
