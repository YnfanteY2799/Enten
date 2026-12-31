use super::*;
use crate::db::{self, Priority};

async fn rig() -> (tempfile::TempDir, Db) {
    let dir = tempfile::tempdir().unwrap();
    let db = db::open(&dir.path().join("enten.db")).await.unwrap();
    for sql in [
        "INSERT INTO series (id, mode, anilist_id, mal_id, title_romaji, status, total_units, created_at, updated_at) VALUES \
         (1, 'anime', 101, 11, 'First, \"one\" & more', 'FINISHED', 3, 0, 0), (2, 'anime', 102, 12, 'Second', 'FINISHED', 3, 0, 0), \
         (3, 'manga', 103, NULL, 'Book', 'RELEASING', NULL, 0, 0)",
        crate::trackers::ids::FROM_COLUMNS,
        "INSERT INTO library_items (series_id, list_status, score, note, tags, started_at, added_at, updated_at, repeat_count) VALUES \
         (1, 'current', 8.5, '=1+1, two\nlines', '[\"cosy\",\"rain\"]', 86400000, 5, 5, 2), (3, 'planning', NULL, NULL, '[]', NULL, 6, 6, 0)",
        "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2), (3, 1, 'episode', 3), \
         (4, 2, 'episode', 1), (5, 2, 'episode', 2), (6, 2, 'episode', 3)",
        "INSERT INTO progress (unit_id, fraction, completed, completed_at, updated_at) VALUES (1, 1, 1, 777, 777), (2, 0.4, 0, NULL, 5)",
        "INSERT INTO collections (id, mode, name, position, created_at) VALUES (1, 'anime', 'Evenings', 0, 0)",
        "INSERT INTO collection_items (collection_id, series_id, position) VALUES (1, 1, 0)",
    ] {
        db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
    }
    (dir, db)
}

const BOTH: [Mode; 2] = [Mode::Anime, Mode::Manga];

#[tokio::test]
async fn json_comes_back_as_it_went() {
    let (_dir, db) = rig().await;
    let all = gather(&db, &BOTH).await.unwrap();
    let (text, count, left) = write(ListFormat::Json, all.clone()).unwrap();
    assert_eq!((count, left.len()), (2, 0));
    assert_eq!(read(text.as_bytes()).unwrap(), (ListFormat::Json, all));
}

#[tokio::test]
async fn one_that_is_seen_again_is_done_and_keeps_every_time() {
    let (_dir, db) = rig().await;
    for sql in [
        "UPDATE library_items SET list_status = 'repeating' WHERE series_id = 1",
        "DELETE FROM progress",
        "INSERT INTO rewatches (series_id, started_at, before) VALUES (1, 900, '{\"status\":\"completed\",\"units\":[ \
         {\"unit\":1,\"completed\":1,\"completedAt\":777},{\"unit\":2,\"completed\":0,\"completedAt\":null}]}')",
        "INSERT INTO history (unit_id, series_id, event, at) VALUES (1, 1, 'completed', 777), (1, 1, 'completed', 950), (1, 1, 'started', 940)",
        "INSERT INTO progress (unit_id, fraction, completed, completed_at, updated_at) VALUES (1, 1, 1, 950, 950)",
    ] {
        db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
    }
    let all = gather(&db, &[Mode::Anime]).await.unwrap();
    let of = |at| Watched {
        kind: "episode".into(),
        number: 1.0,
        at: Some(at),
    };
    assert_eq!((all[0].status, all[0].done), (ListStatus::Repeating, 1));
    assert_eq!(all[0].watched, [of(777)]);
    assert_eq!(all[0].times, [of(777), of(950)]);
    // Read back over itself, nothing is there twice.
    let placed = vec![Placed {
        series_id: 1,
        entry: all[0].clone(),
    }];
    put(&db, placed, true, |_| ()).await.unwrap();
    assert_eq!(gather(&db, &[Mode::Anime]).await.unwrap(), all);
}

#[tokio::test]
async fn csv_keeps_what_a_table_can_and_runs_no_formula() {
    let (_dir, db) = rig().await;
    let all = gather(&db, &BOTH).await.unwrap();
    let (text, ..) = write(ListFormat::Csv, all.clone()).unwrap();
    assert!(text.contains("\"'=1+1, two\nlines\""));
    let (format, back) = read(text.as_bytes()).unwrap();
    assert_eq!(format, ListFormat::Csv);
    for (mut one, was) in back.into_iter().zip(all) {
        // Days have no hours, and there is no column for when each one was watched.
        assert_eq!(day_of(one.started_at), day_of(was.started_at));
        (one.started_at, one.watched, one.added_at) =
            (was.started_at, was.watched.clone(), was.added_at);
        assert_eq!(one, was);
    }
    // A German spreadsheet saves it like this.
    let other = read(b"Title;MAL ID;Progress\nSecond;12;2\n").unwrap().1;
    assert_eq!(
        (other[0].mal_id, other[0].done, other[0].status),
        (Some(12), 2, ListStatus::Current)
    );
    assert_eq!(read(b"a,b\n1,2").unwrap_err().code, "list_unreadable");
}

#[tokio::test]
async fn the_xml_of_myanimelist_goes_both_ways() {
    let (_dir, db) = rig().await;
    let all = gather(&db, &[Mode::Anime]).await.unwrap();
    let (text, count, left) = write(ListFormat::Mal, all).unwrap();
    assert_eq!((count, left.len()), (1, 0));
    assert!(
        text.contains("<my_status>Watching</my_status>") && text.contains("<my_score>8</my_score>")
            || text.contains("<my_score>9</my_score>")
    );
    let back = &read(text.as_bytes()).unwrap().1[0];
    assert_eq!(
        (back.mal_id, back.done, back.title.as_str()),
        (Some(11), 1, "First, \"one\" & more")
    );
    assert_eq!((back.tags.len(), back.repeats), (2, 2));

    let manga = gather(&db, &[Mode::Manga]).await.unwrap();
    assert_eq!(write(ListFormat::Mal, manga).unwrap().2, ["Book"]);

    // As the site writes it, zipped.
    let theirs = r#"<?xml version="1.0" encoding="UTF-8" ?><myanimelist><myinfo><user_name>x</user_name></myinfo>
        <anime><series_animedb_id>12</series_animedb_id><series_title><![CDATA[Second <3]]></series_title><series_episodes>3</series_episodes>
        <my_watched_episodes>3</my_watched_episodes><my_finish_date>2020-02-01</my_finish_date><my_start_date>0000-00-00</my_start_date>
        <my_score>9</my_score><my_status>Completed</my_status><my_tags><![CDATA[a, b]]></my_tags></anime></myanimelist>"#;
    let mut zip = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
    std::io::Write::write_all(&mut zip, theirs.as_bytes()).unwrap();
    let (format, list) = read(&zip.finish().unwrap()).unwrap();
    assert_eq!(
        (format, list[0].title.as_str()),
        (ListFormat::Mal, "Second <3")
    );
    assert_eq!(
        (list[0].started_at, day_of(list[0].completed_at).as_deref()),
        (None, Some("2020-02-01"))
    );

    let (placed, unknown) = place(&db, list).await.unwrap();
    assert!(unknown.is_empty());
    let done = put(&db, placed, false, |_| {}).await.unwrap();
    assert_eq!((done.added, done.changed, done.kept), (1, 0, 0));
    let second = items::one(&db, 2).await.unwrap().unwrap();
    assert_eq!(
        (second.status.as_str(), second.done, second.score),
        ("completed", 3, Some(9.0))
    );
    assert_eq!(second.tags, ["a", "b"]);
}

#[tokio::test]
async fn what_is_here_stays_unless_the_list_is_to_win() {
    let (_dir, db) = rig().await;
    let mut list = gather(&db, &[Mode::Anime]).await.unwrap();
    list[0].score = Some(3.0);
    list[0].status = ListStatus::Paused;
    list[0].note = None;
    list[0].watched = vec![Watched {
        kind: "episode".into(),
        number: 3.0,
        at: Some(9),
    }];
    list[0].categories = vec!["evenings".into(), "New one".into()];
    let placed = place(&db, list).await.unwrap().0;
    let done = put(&db, placed.clone(), false, |_| {}).await.unwrap();
    assert_eq!(
        (done.kept, items::one(&db, 1).await.unwrap().unwrap().score),
        (1, Some(8.5))
    );

    let done = put(&db, placed, true, |_| {}).await.unwrap();
    assert_eq!(done.changed, 1);
    let one = items::one(&db, 1).await.unwrap().unwrap();
    assert_eq!(
        (one.score, one.status.as_str(), one.done),
        (Some(3.0), "paused", 2)
    );
    assert!(one.note.is_some());
    assert_eq!(one.categories.len(), 2);
    let names = gather(&db, &[Mode::Anime])
        .await
        .unwrap()
        .remove(0)
        .categories;
    assert_eq!(names, ["Evenings", "New one"]);
}

#[tokio::test]
async fn a_joined_series_goes_out_as_the_entries_it_is_made_of() {
    let (_dir, db) = rig().await;
    db.execute(
        Priority::User,
        sqlx::query("INSERT INTO progress (unit_id, fraction, completed, completed_at, updated_at) VALUES (4, 1, 1, 1, 1), (3, 1, 1, 1, 1)"),
    )
    .await
    .unwrap();
    crate::library::merging::merge(&db, 1, 2, None)
        .await
        .unwrap();
    let mut list = gather(&db, &[Mode::Anime]).await.unwrap();
    list.sort_by_key(|one| one.anilist_id);
    let short: Vec<_> = list.iter().map(|one| (one.anilist_id, one.done)).collect();
    assert_eq!(short, [(Some(101), 2), (Some(102), 1)]);
    // And back into the whole.
    db.execute(Priority::User, sqlx::query("DELETE FROM progress"))
        .await
        .unwrap();
    let placed = place(&db, list).await.unwrap().0;
    put(&db, placed, true, |_| {}).await.unwrap();
    assert_eq!(items::one(&db, 1).await.unwrap().unwrap().done, 3);
}
