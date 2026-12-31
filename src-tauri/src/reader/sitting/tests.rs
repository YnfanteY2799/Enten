use serde_json::json;

use super::super::book::tests::{cbz, png};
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

    async fn open(&self, file: i64) -> ReaderSession {
        self.reading
            .begin(&self.db, &self.settings, file)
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
        (3, 4.0, Some(5.0), vec![2, 3])
    );
    // One that was read somewhere else is not missing.
    rig.run("INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (2, 1, 1, 0)")
        .await;
    assert_eq!(rig.open(1).await.next.unwrap().missing, [3]);
    let last = rig.open(3).await;
    assert_eq!(last.next, None);
    // The copy that the Library uses.
    assert_eq!(last.previous.unwrap().file_id, 1);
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
    assert_eq!((next.kind.as_str(), next.file_id), ("volume", 2));
    // Nothing says which chapters it has, so nothing comes next.
    assert_eq!(rig.open(2).await.next, None);
    rig.run("UPDATE files SET inside = '{\"chapters\":[2,3,4]}' WHERE id = 2")
        .await;
    let next = rig.open(2).await.next.unwrap();
    assert_eq!((next.kind.as_str(), next.file_id), ("chapter", 5));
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
    set_look(&rig.db, 1, mode).await.unwrap();
    let direction = LookChange {
        direction: Some(Some(Direction::Ltr)),
        first_alone: Some(None),
        ..LookChange::default()
    };
    let look = Look {
        mode: Some(Layout::Webtoon),
        direction: Some(Direction::Ltr),
        first_alone: None,
    };
    assert_eq!(set_look(&rig.db, 1, direction).await.unwrap(), look);
    assert_eq!(rig.open(1).await.look, look);
    let shield: i64 =
        sqlx::query_scalar("SELECT spoiler_shield FROM series_prefs WHERE series_id = 1")
            .fetch_one(&rig.db.reader)
            .await
            .unwrap();
    assert_eq!(shield, 1);
    for series in [2, 9] {
        let refused = set_look(&rig.db, series, mode).await.unwrap_err();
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
