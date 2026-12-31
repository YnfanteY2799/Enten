use super::super::super::info;
use super::super::super::job::{JobKind, LibraryJob};
use super::super::tests::{Rig, at, media};
use super::*;
use crate::library::naming::Names;
use crate::settings::LibraryNames;
use crate::trackers::SeriesRef;

fn meter() -> Meter {
    Meter::new(LibraryJob::new(JobKind::Rebuild, Mode::Anime), |_| {})
}

/// What it says of each file: its name, why, and the episode before and after.
type Said = (String, String, Option<f64>, Option<f64>);

fn said(left: &[Left]) -> Vec<Said> {
    let number = |spot: &Option<Spot>| spot.as_ref().and_then(|spot| spot.number);
    left.iter()
        .map(|one| {
            let name = base_of(&one.path.replace('\\', "/")).to_string();
            (name, one.reason.clone(), number(&one.was), number(&one.now))
        })
        .collect()
}

/// What is yours of a series: its id, score, tags, status and note.
type Shelved = (i64, f64, String, String, String);

/// What moved and what was kept.
async fn rebuild(rig: &Rig, mode: Mode) -> (Vec<Said>, Vec<Said>) {
    let desk = rig.desk();
    let plan = desk.plan_rebuild(mode, &meter()).await.unwrap();
    let kept = said(&plan.kept);
    (said(&desk.write_rebuild(plan).await.unwrap()), kept)
}

fn line(name: &str, why: &str, was: Option<f64>, now: Option<f64>) -> Said {
    (name.to_string(), why.to_string(), was, now)
}

/// Renames a file, and the scan finds it by its bytes.
async fn rename(rig: &Rig, from: &str, to: &str) {
    let to = rig.dir.path().join(to);
    std::fs::create_dir_all(to.parent().unwrap()).unwrap();
    std::fs::rename(rig.dir.path().join(from), to).unwrap();
    rig.scan().await;
}

async fn frieren(rig: &Rig) {
    rig.answer(Mode::Anime, "frieren", &[media(1, "Frieren")]);
    rig.answer(Mode::Anime, "odd taxi", &[media(2, "Odd Taxi")]);
    rig.put("Anime/Frieren/Frieren - 01.mkv");
    rig.put("Anime/Frieren/Frieren - 02.mkv");
    rig.scan().await;
    rig.sort().await;
}

#[tokio::test]
async fn a_right_library_does_not_change() {
    let rig = Rig::new().await;
    frieren(&rig).await;
    rig.put("Anime/A Silent Voice/A Silent Voice [1080p].mkv");
    rig.put("Anime/A Silent Voice/Extras/Interview.mkv");
    rig.scan().await;
    let film = crate::trackers::media::Media {
        format: Some("MOVIE".into()),
        episodes: Some(1),
        ..media(3, "A Silent Voice")
    };
    rig.answer(Mode::Anime, "a silent voice", &[film]);
    rig.sort().await;
    rig.run(
        "UPDATE library_items SET score = 8, tags = '[\"cozy\"]', list_status = 'paused', note = 'With M.'; \
         INSERT INTO progress (unit_id, fraction, completed, updated_at) SELECT id, 1, 1, 0 FROM units WHERE number = 1;",
    )
    .await;
    let kept = async || -> (Vec<Shelved>, i64) {
        (
            sqlx::query_as("SELECT series_id, score, tags, list_status, note FROM library_items ORDER BY series_id")
                .fetch_all(&rig.db.reader)
                .await
                .unwrap(),
            sqlx::query_scalar("SELECT COUNT(*) FROM progress WHERE completed = 1")
                .fetch_one(&rig.db.reader)
                .await
                .unwrap(),
        )
    };
    let (files, shelf, before) = (rig.files().await, rig.shelf().await, kept().await);
    assert_eq!(rebuild(&rig, Mode::Anime).await, (vec![], vec![]));
    assert_eq!(rig.files().await, files);
    assert_eq!(rig.shelf().await, shelf);
    assert_eq!(kept().await, before);
}

#[tokio::test]
async fn a_renamed_file_is_what_its_name_says_now() {
    let rig = Rig::new().await;
    frieren(&rig).await;
    rename(
        &rig,
        "Anime/Frieren/Frieren - 02.mkv",
        "Anime/Frieren/Frieren - 05.mkv",
    )
    .await;
    rename(
        &rig,
        "Anime/Frieren/Frieren - 01.mkv",
        "Anime/Frieren/Odd Taxi - 03.mkv",
    )
    .await;
    // A scan leaves both as they were, and the info file says what the library says.
    let mut infos = info::Kept::default();
    info::settle(&rig.db, rig.roots.clone(), &mut infos)
        .await
        .unwrap();
    assert!(rig.files().await.iter().all(|file| file.1 == Some(1)));

    let (moved, kept) = rebuild(&rig, Mode::Anime).await;
    assert_eq!(
        moved,
        [
            line("Frieren - 05.mkv", "other_episode", Some(2.0), Some(5.0)),
            line("Odd Taxi - 03.mkv", "other_series", Some(1.0), Some(3.0)),
        ]
    );
    assert_eq!(kept, []);
    assert_eq!(
        rig.files().await,
        [
            at("Anime/Frieren/Frieren - 05.mkv", 1, 5.0),
            at("Anime/Frieren/Odd Taxi - 03.mkv", 2, 3.0),
        ]
    );
    assert_eq!(rig.shelf().await, [(1, 1, false), (2, 1, false)]);
    // The episodes that only the old names had made are gone.
    let units: Vec<f64> = sqlx::query_scalar("SELECT number FROM units ORDER BY number")
        .fetch_all(&rig.db.reader)
        .await
        .unwrap();
    assert_eq!(units, [3.0, 5.0]);
}

#[tokio::test]
async fn what_the_user_picked_stays_also_after_another_pick_for_that_name() {
    let rig = Rig::new().await;
    rig.put("Anime/A/Show - 01.mkv");
    rig.put("Anime/B/Show - 01.mkv");
    rig.scan().await;
    rig.answer(Mode::Anime, "show", &[media(1, "Show")]);
    rig.answer(
        Mode::Anime,
        "x",
        &[media(2, "Another show"), media(3, "A third one")],
    );
    let ids = rig.ids("%").await;
    rig.desk()
        .pick(Mode::Anime, &ids[..1], &SeriesRef::anilist(2))
        .await
        .unwrap();
    rig.desk()
        .pick(Mode::Anime, &ids[1..], &SeriesRef::anilist(3))
        .await
        .unwrap();
    let files = rig.files().await;
    assert_eq!(rebuild(&rig, Mode::Anime).await, (vec![], vec![]));
    assert_eq!(rig.files().await, files);
}

#[tokio::test]
async fn an_empty_library_comes_back_from_the_info_files_alone_and_stays() {
    let rig = Rig::new().await;
    rig.put("Anime/Mine/Show - 01.mkv");
    rig.scan().await;
    // The user picked another series than the name says.
    rig.answer(Mode::Anime, "x", &[media(2, "Another show")]);
    let ids = rig.ids("%").await;
    rig.desk()
        .pick(Mode::Anime, &ids, &SeriesRef::anilist(2))
        .await
        .unwrap();
    let mut infos = info::Kept::default();
    info::settle(&rig.db, rig.roots.clone(), &mut infos)
        .await
        .unwrap();
    rig.run("DELETE FROM files; DELETE FROM library_items; DELETE FROM series;")
        .await;
    rig.scan().await;
    // Nobody is asked: this has no client, and there is no answer for that name.
    rebuild(&rig, Mode::Anime).await;
    let files = [at("Anime/Mine/Show - 01.mkv", 2, 1.0)];
    assert_eq!(rig.files().await, files);
    // Now AniList knows a series with that name, and what the info file said still holds.
    rig.answer(Mode::Anime, "show", &[media(1, "Show")]);
    assert_eq!(rebuild(&rig, Mode::Anime).await, (vec![], vec![]));
    assert_eq!(rig.files().await, files);
}

#[tokio::test]
async fn without_an_answer_a_file_keeps_its_series_and_its_new_number() {
    let rig = Rig::new().await;
    frieren(&rig).await;
    rename(
        &rig,
        "Anime/Frieren/Frieren - 01.mkv",
        "Anime/Unheard - 07.mkv",
    )
    .await;
    let (moved, kept) = rebuild(&rig, Mode::Anime).await;
    assert_eq!(
        moved,
        [line(
            "Unheard - 07.mkv",
            "other_episode",
            Some(1.0),
            Some(7.0)
        )]
    );
    assert_eq!(kept, []);
    // The same again: nothing is new, and AniList did not say who it is.
    let (moved, kept) = rebuild(&rig, Mode::Anime).await;
    assert_eq!(moved, []);
    assert_eq!(kept, [line("Unheard - 07.mkv", "not_asked", None, None)]);
    rig.answer(Mode::Anime, "unheard", &[]);
    let (_, kept) = rebuild(&rig, Mode::Anime).await;
    assert_eq!(kept, [line("Unheard - 07.mkv", "unsure", None, None)]);
}

#[tokio::test]
async fn a_comic_is_opened_again() {
    let rig = Rig::new().await;
    rig.answer(Mode::Manga, "berserk", &[media(9, "Berserk")]);
    rig.comic(
        "Manga/Berserk/Berserk c001.cbz",
        "<Series>Berserk</Series><Title>One</Title>",
    );
    rig.scan().await;
    rig.sort().await;
    assert_eq!(rig.titles().await[0].1.as_deref(), Some("One"));
    // Changed in place by something that kept size and date: the scan sees nothing.
    rig.comic(
        "Manga/Berserk/Berserk c001.cbz",
        "<Series>Berserk</Series><Title>Two</Title>",
    );
    assert_eq!(rebuild(&rig, Mode::Manga).await, (vec![], vec![]));
    assert_eq!(rig.titles().await[0].1.as_deref(), Some("Two"));
}

#[tokio::test]
async fn a_folder_that_is_away_is_left_alone_and_all_of_them_is_an_error() {
    let mut rig = Rig::new().await;
    let more = rig.dir.path().join("More");
    std::fs::create_dir_all(&more).unwrap();
    rig.roots
        .push(Root::new(Mode::Anime, &more.to_string_lossy()));
    frieren(&rig).await;
    rig.put("More/Frieren/Frieren - 03.mkv");
    rig.scan().await;
    rig.sort().await;
    let rows = async || -> Vec<(String, Option<i64>, Option<i64>)> {
        sqlx::query_as("SELECT path, series_id, missing_at FROM files ORDER BY path")
            .fetch_all(&rig.db.reader)
            .await
            .unwrap()
    };
    let before = rows().await;
    std::fs::rename(&more, rig.dir.path().join("Unplugged")).unwrap();
    let plan = rig
        .desk()
        .plan_rebuild(Mode::Anime, &meter())
        .await
        .unwrap();
    assert_eq!(plan.away, [more]);
    assert_eq!(plan.changes.len(), 2);
    rig.desk().write_rebuild(plan).await.unwrap();
    assert_eq!(rows().await, before);

    std::fs::rename(rig.dir.path().join("Anime"), rig.dir.path().join("Gone")).unwrap();
    let all = rig.desk().plan_rebuild(Mode::Anime, &meter()).await;
    assert_eq!(all.err().unwrap().code, "folder_offline");
    assert_eq!(rows().await, before);
}

#[tokio::test]
async fn a_change_in_between_wins() {
    let rig = Rig::new().await;
    frieren(&rig).await;
    rename(
        &rig,
        "Anime/Frieren/Frieren - 02.mkv",
        "Anime/Frieren/Odd Taxi - 02.mkv",
    )
    .await;
    let desk = rig.desk();
    let plan = desk.plan_rebuild(Mode::Anime, &meter()).await.unwrap();
    rig.answer(Mode::Anime, "x", &[media(5, "Mine")]);
    let ids = rig.ids("%Odd Taxi%").await;
    desk.pick(Mode::Anime, &ids, &SeriesRef::anilist(5))
        .await
        .unwrap();
    assert!(desk.write_rebuild(plan).await.unwrap().is_empty());
    assert!(
        rig.files()
            .await
            .contains(&at("Anime/Frieren/Odd Taxi - 02.mkv", 5, 2.0))
    );
}

#[tokio::test]
async fn a_subtitle_goes_with_its_video_and_a_kept_series_stays_on_the_shelf() {
    let rig = Rig::new().await;
    frieren(&rig).await;
    rig.put("Anime/Frieren/Frieren - 02.en.ass");
    rename(
        &rig,
        "Anime/Frieren/Frieren - 01.mkv",
        "Anime/Mine/Odd Taxi - 01.mkv",
    )
    .await;
    rig.put("Anime/Mine/Odd Taxi - 01.en.ass");
    rig.run(
        "INSERT INTO files (path, size_bytes, mtime, origin, seen_at, series_id, unit_id) \
           SELECT REPLACE(path, '.mkv', '.en.ass'), 1, 0, 'manual', 0, series_id, unit_id FROM files WHERE path LIKE '%Odd%'",
    )
    .await;
    rename(
        &rig,
        "Anime/Frieren/Frieren - 02.mkv",
        "Anime/Mine/Odd Taxi - 02.mkv",
    )
    .await;
    rig.run("UPDATE library_items SET note = 'Again in winter'")
        .await;
    rebuild(&rig, Mode::Anime).await;
    assert_eq!(
        rig.files().await,
        [
            at("Anime/Mine/Odd Taxi - 01.en.ass", 2, 1.0),
            at("Anime/Mine/Odd Taxi - 01.mkv", 2, 1.0),
            at("Anime/Mine/Odd Taxi - 02.mkv", 2, 2.0),
        ]
    );
    // Without files, but the user wrote something about it.
    assert_eq!(rig.shelf().await, [(1, 0, false), (2, 2, false)]);
}

#[tokio::test]
async fn a_download_is_known_by_the_place_it_was_filed_in() {
    let rig = Rig::new().await;
    rig.answer(Mode::Anime, "kira frieren", &[media(1, "Frieren")]);
    rig.put("Anime/Frieren/Season 01/Frieren - S01E01 [Kira][1080p].mkv");
    rig.scan().await;
    let ids = rig.ids("%").await;
    rig.desk()
        .pick(Mode::Anime, &ids, &SeriesRef::anilist(1))
        .await
        .unwrap();
    rig.run("DELETE FROM series_aliases").await;
    rig.run(
        "INSERT INTO torrents (id, infohash, name, magnet, save_path, state, added_at) \
           VALUES (1, 'aa', '[Kira] Frieren - 01 (1080p).mkv', '', '', 'completed', 1); \
         INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) \
           VALUES (1, 1, 0, '[Kira] Frieren - 01 (1080p).mkv', 5); \
         UPDATE files SET torrent_file_id = 1, torrent_id = 1, origin = 'download'",
    )
    .await;
    rig.run("UPDATE files SET quality = '{\"group\":\"Kira\",\"res\":\"720p\",\"codec\":null}'")
        .await;
    let files = rig.files().await;
    // AniList has no answer for its name, and none is needed.
    assert_eq!(rebuild(&rig, Mode::Anime).await, (vec![], vec![]));
    assert_eq!(rig.files().await, files);
    let row: (Option<i64>, String, String) = sqlx::query_as(
        "SELECT torrent_file_id, json_extract(quality, '$.group'), json_extract(quality, '$.res') FROM files",
    )
    .fetch_one(&rig.db.reader)
    .await
    .unwrap();
    assert_eq!(row, (Some(1), "Kira".into(), "1080p".into()));
}

#[tokio::test]
async fn a_chapter_of_images_is_one_line() {
    let rig = Rig::new().await;
    rig.answer(Mode::Manga, "berserk", &[media(9, "Berserk")]);
    for page in ["1.jpg", "2.jpg", "3.jpg"] {
        rig.put(&format!("Manga/Berserk/c004/{page}"));
    }
    rig.scan().await;
    rig.sort().await;
    std::fs::rename(
        rig.dir.path().join("Manga/Berserk/c004"),
        rig.dir.path().join("Manga/Berserk/c005"),
    )
    .unwrap();
    rig.scan().await;
    let (moved, kept) = rebuild(&rig, Mode::Manga).await;
    assert_eq!(moved, [line("c005", "other_episode", Some(4.0), Some(5.0))]);
    assert_eq!(kept, []);
    assert!(rig.files().await.iter().all(|file| file.2 == Some(5.0)));
    let found = rig.desk().count(Mode::Manga).await.unwrap();
    assert_eq!((found.files, found.series), (1, 1));
}

#[tokio::test]
async fn what_the_name_does_not_say_of_the_release_is_not_forgotten() {
    let rig = Rig::new().await;
    frieren(&rig).await;
    rig.run("UPDATE files SET quality = '{\"group\":\"Kira\",\"res\":\"720p\"}'")
        .await;
    rebuild(&rig, Mode::Anime).await;
    let kept: Vec<String> = sqlx::query_scalar(
        "SELECT json_extract(quality, '$.group') || json_extract(quality, '$.res') FROM files",
    )
    .fetch_all(&rig.db.reader)
    .await
    .unwrap();
    assert_eq!(kept, ["Kira720p", "Kira720p"]);
}

#[tokio::test]
async fn what_waits_in_unsorted_is_for_the_sorting_after_it() {
    let rig = Rig::new().await;
    frieren(&rig).await;
    rig.put("Anime/Unsorted/[Kira] Mushishi - 01/[Kira] Mushishi - 01.mkv");
    rig.scan().await;
    rig.downloaded().await;
    let files = rig.files().await;
    rig.answer(Mode::Anime, "mushishi", &[media(9, "Mushishi")]);
    // It has to move, and a rebuild moves nothing.
    assert_eq!(rebuild(&rig, Mode::Anime).await, (vec![], vec![]));
    assert_eq!(rig.files().await, files);
    rig.sort().await;
    let filed = rig.files().await;
    assert_eq!(filed.len(), files.len());
    assert!(
        filed
            .iter()
            .all(|(path, series, _)| !path.contains("Unsorted") && series.is_some()),
        "{filed:?}"
    );
}

#[tokio::test]
async fn a_download_named_by_an_earlier_template_is_still_where_enten_put_it() {
    let names = |episode: &str| {
        Names::of(&LibraryNames {
            episode: episode.into(),
            ..LibraryNames::default()
        })
    };
    let mut rig = Rig::new().await;
    rig.naming.now = names("Shows/{title}/{ep:02} - {unit}");
    rig.answer(Mode::Anime, "frieren", &[media(1, "Frieren")]);
    rig.answer(Mode::Anime, "odd taxi", &[media(2, "Odd Taxi")]);
    rig.put("Anime/Unsorted/[Kira] Frieren - 01/[Kira] Frieren - 01.mkv");
    rig.put("Anime/Unsorted/[Kira] Frieren - 01/[Kira] Frieren - 01.ass");
    // A series AniList knows, for the pick below.
    rig.put("Anime/Odd Taxi - 05.mkv");
    rig.scan().await;
    rig.downloaded().await;
    rig.sort().await;
    let here: Vec<String> = rig.files().await.into_iter().map(|file| file.0).collect();
    assert!(
        here.iter()
            .any(|path| path.ends_with("Shows/Frieren/01.mkv")),
        "{here:?}"
    );

    // The title of the episode came later, and the names were changed twice.
    rig.run("UPDATE units SET title = 'The Journey' WHERE series_id = 1")
        .await;
    let old = rig.naming.now.clone();
    rig.naming = Naming {
        now: names("{title} - {ep:02}"),
        before: vec![names("{title}/{title} - {ep:03}"), old, Names::default()],
    };
    assert_eq!(rebuild(&rig, Mode::Anime).await, (vec![], vec![]));
    let ids = rig.ids("%01%").await;
    let matched = rig
        .desk()
        .pick(Mode::Anime, &ids, &SeriesRef::anilist(2))
        .await
        .unwrap();
    assert_eq!(matched.filed, ids.len());
    let here: Vec<String> = rig.files().await.into_iter().map(|file| file.0).collect();
    assert!(
        here.iter()
            .any(|path| path.ends_with("Anime/Odd Taxi - 01.mkv")),
        "{here:?}"
    );
}
