use super::*;
use crate::db;
use crate::library::items::one;

struct Rig {
    _dir: tempfile::TempDir,
    db: Db,
}

impl Rig {
    /// `First` has 12 episodes, all here and watched. `Second` has 12, of which 1 to 3 are here and 1 was watched.
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let rig = Self { _dir: dir, db };
        for sql in [
            "INSERT INTO series (id, mode, anilist_id, title_romaji, status, total_units, created_at, updated_at) VALUES \
             (1, 'anime', 101, 'First', 'FINISHED', 12, 0, 0), (2, 'anime', 102, 'Second', 'FINISHED', 12, 0, 0), \
             (3, 'anime', 103, 'Third', 'RELEASING', NULL, 0, 0), (4, 'manga', 104, 'Book', 'FINISHED', 9, 0, 0)",
            crate::trackers::ids::FROM_COLUMNS,
            "INSERT INTO library_items (series_id, list_status, score, note, tags, added_at, updated_at) VALUES \
             (1, 'completed', NULL, NULL, '[\"a\"]', 5, 5), (2, 'current', 8, 'mine', '[\"b\"]', 3, 3)",
            "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 12) \
             INSERT INTO units (id, series_id, kind, number) SELECT 100 + i, 1, 'episode', i FROM n UNION ALL SELECT 200 + i, 2, 'episode', i FROM n",
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) \
             SELECT id, 'C:\\A\\' || id || '.mkv', 10, 0, series_id, id, 0 FROM units WHERE id < 200 OR id < 204",
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, seen_at) VALUES (300, 'C:\\A\\ncop.mkv', 10, 0, 2, 0)",
            "INSERT INTO progress (unit_id, fraction, completed, completed_at, updated_at) SELECT id, 1, 1, 1, 1 FROM units WHERE id < 200 OR id = 201",
            "INSERT INTO history (unit_id, series_id, event, at) VALUES (201, 2, 'completed', 1)",
        ] {
            rig.db
                .execute(Priority::User, sqlx::query(sql))
                .await
                .unwrap();
        }
        rig
    }

    /// Series, number and file of every unit with a file.
    async fn held(&self) -> Vec<(i64, f64, i64)> {
        sqlx::query_as("SELECT u.series_id, u.number, f.id FROM files f JOIN units u ON u.id = f.unit_id AND u.series_id = f.series_id ORDER BY 1, 2")
            .fetch_all(&self.db.reader)
            .await
            .unwrap()
    }

    async fn total(&self, id: i64) -> Option<i64> {
        sqlx::query_scalar("SELECT total_units FROM series WHERE id = ?1")
            .bind(id)
            .fetch_one(&self.db.reader)
            .await
            .unwrap()
    }
}

fn unit(number: f64) -> Option<UnitRef> {
    Some(UnitRef {
        kind: super::super::layout::UnitKind::Episode,
        number,
        to: None,
        volume: None,
    })
}

#[tokio::test]
async fn a_season_goes_on_inside_the_first_and_comes_out_as_it_was() {
    let rig = Rig::new().await;
    let before = rig.held().await;
    let done = merge(&rig.db, 1, 2, None).await.unwrap();
    assert_eq!((done.series_id, done.files), (1, 4));

    let whole = one(&rig.db, 1).await.unwrap().unwrap();
    assert_eq!(whole.total_units, Some(24));
    assert_eq!((whole.done, whole.on_disk), (13, 15));
    // It was finished, and now there is more of it.
    assert_eq!(whole.status, "current");
    assert_eq!(whole.next.unwrap().number, 14.0);
    assert_eq!(
        (whole.score, whole.note.as_deref()),
        (Some(8.0), Some("mine"))
    );
    assert_eq!(
        (whole.tags, whole.added_at),
        (vec!["a".to_string(), "b".into()], 3)
    );
    assert!(one(&rig.db, 2).await.unwrap().is_none());
    let history: Vec<(i64, f64)> = sqlx::query_as(
        "SELECT h.series_id, u.number FROM history h JOIN units u ON u.id = h.unit_id",
    )
    .fetch_all(&rig.db.reader)
    .await
    .unwrap();
    assert_eq!(history, [(1, 13.0)]);

    // A file that comes later goes there too, whatever its name says.
    let rules = rules(&rig.db).await.unwrap();
    assert_eq!(landed(&rules, 2, unit(4.0)), (1, unit(16.0)));
    assert_eq!(landed(&rules, 1, unit(4.0)), (1, unit(4.0)));
    assert_eq!(landed(&rules, 2, None), (1, None));
    let part = &parts(&rig.db, 1).await.unwrap()[0];
    assert_eq!(
        (part.way, part.first, part.there, part.title.as_str()),
        ("into", 13.0, 1.0, "Second")
    );
    let other = &parts(&rig.db, 2).await.unwrap()[0];
    assert_eq!((other.way, other.first, other.there), ("out", 1.0, 13.0));

    undo(&rig.db, done.part_id).await.unwrap();
    let held = rig.held().await;
    assert_eq!(held.len(), before.len());
    assert_eq!(held, before);
    assert_eq!(
        (rig.total(1).await, rig.total(2).await),
        (Some(12), Some(12))
    );
    let second = one(&rig.db, 2).await.unwrap().unwrap();
    assert_eq!((second.done, second.note.as_deref()), (1, Some("mine")));
    assert_eq!(one(&rig.db, 1).await.unwrap().unwrap().status, "completed");
}

#[tokio::test]
async fn files_that_count_on_keep_their_numbers() {
    let rig = Rig::new().await;
    for sql in [
        "UPDATE units SET number = number + 12 WHERE series_id = 2",
        "INSERT INTO units (series_id, kind, number) VALUES (2, 'episode', 1)",
    ] {
        rig.db
            .execute(Priority::User, sqlx::query(sql))
            .await
            .unwrap();
    }
    let done = merge(&rig.db, 1, 2, None).await.unwrap();
    let whole = one(&rig.db, 1).await.unwrap().unwrap();
    assert_eq!(
        (whole.total_units, whole.on_disk, whole.next.unwrap().number),
        (Some(24), 15, 14.0)
    );
    let rules = rules(&rig.db).await.unwrap();
    assert_eq!(landed(&rules, 2, unit(16.0)), (1, unit(16.0)));
    undo(&rig.db, done.part_id).await.unwrap();
    assert_eq!(
        rig.held()
            .await
            .iter()
            .filter(|(series, ..)| *series == 1)
            .count(),
        12
    );
}

#[tokio::test]
async fn what_anilist_says_later_does_not_shorten_it() {
    let rig = Rig::new().await;
    merge(&rig.db, 1, 2, None).await.unwrap();
    merge(&rig.db, 1, 3, None).await.unwrap();
    // The third still comes out and nobody knows how long it is.
    assert_eq!(rig.total(1).await, None);
    let mut tx = rig.db.reader.acquire().await.unwrap();
    let all = Rules::read(&mut tx).await.unwrap();
    assert_eq!(all.land(3, Some(("episode", 2.0))), (1, 26 - 2));
    drop(tx);
    let first = parts(&rig.db, 1).await.unwrap()[0].id;
    // The middle one leaves, and the last one keeps its numbers.
    undo(&rig.db, first).await.unwrap();
    assert_eq!(parts(&rig.db, 1).await.unwrap()[0].first, 25.0);
    assert_eq!(
        rig.held()
            .await
            .iter()
            .filter(|(series, ..)| *series == 2)
            .count(),
        3
    );
}

#[tokio::test]
async fn a_folder_with_two_series_is_split_and_put_back() {
    let rig = Rig::new().await;
    let before = rig.held().await;
    let done = split(&rig.db, 1, 3, (7, None), None).await.unwrap();
    assert_eq!((done.series_id, done.files), (3, 6));
    let third = one(&rig.db, 3).await.unwrap().unwrap();
    assert_eq!((third.done, third.on_disk), (6, 6));
    let first = one(&rig.db, 1).await.unwrap().unwrap();
    assert_eq!((first.done, first.on_disk), (6, 6));
    let rules = rules(&rig.db).await.unwrap();
    assert_eq!(landed(&rules, 1, unit(13.0)), (3, unit(7.0)));
    assert_eq!(landed(&rules, 1, unit(6.0)), (1, unit(6.0)));
    assert_eq!(
        split(&rig.db, 1, 2, (10, Some(12)), None)
            .await
            .unwrap_err()
            .code,
        "split_already"
    );

    undo(&rig.db, done.part_id).await.unwrap();
    assert_eq!(rig.held().await, before);
    // Nothing but these files had put it on the shelf.
    assert!(one(&rig.db, 3).await.unwrap().is_none());
}

#[tokio::test]
async fn what_cannot_be_told_apart_again_is_refused() {
    let rig = Rig::new().await;
    let code = |done: Result<Parted, IpcError>| done.unwrap_err().code;
    assert_eq!(code(merge(&rig.db, 1, 1, None).await), "same_series");
    assert_eq!(code(merge(&rig.db, 1, 4, None).await), "invalid_args");
    assert_eq!(code(merge(&rig.db, 1, 2, Some(3)).await), "numbers_taken");
    assert_eq!(
        code(split(&rig.db, 1, 2, (1, Some(3)), None).await),
        "numbers_taken"
    );
    assert_eq!(
        code(split(&rig.db, 3, 2, (1, None), None).await),
        "nothing_there"
    );
    merge(&rig.db, 1, 2, None).await.unwrap();
    assert_eq!(code(merge(&rig.db, 1, 2, None).await), "joined_already");
    assert_eq!(code(merge(&rig.db, 3, 1, None).await), "joined_already");
}
