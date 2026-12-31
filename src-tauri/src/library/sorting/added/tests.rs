use super::super::tests::{Rig, media};
use super::*;

/// Files of a drop, as `gather` hands them over.
fn fresh(rig: &Rig, base: &str, path: &str) -> Fresh {
    let at = |path: &str| -> PathBuf { rig.dir.path().join(path).components().collect() };
    let path = at(path);
    Fresh {
        here: rig
            .roots
            .iter()
            .any(|root| root.holds(&path_key(&path.to_string_lossy()))),
        path: path.to_string_lossy().into_owned(),
        base: at(base),
        size: 10,
    }
}

/// Series, title, units and the number of files of each batch.
type Said = (Option<i64>, String, Vec<(&'static str, f64, bool)>, usize);

fn said(batches: &[Batch]) -> Vec<Said> {
    let units = |batch: &Batch| {
        let units = batch.units.iter();
        units
            .map(|unit| (unit.kind, unit.number, unit.have))
            .collect()
    };
    batches
        .iter()
        .map(|batch| {
            (
                batch.guess.as_ref().and_then(|card| card.anilist_id()),
                batch.title.clone(),
                units(batch),
                batch.paths.len(),
            )
        })
        .collect()
}

const WAITING: Waiting<'static> = Waiting {
    tell: &|_, _| (),
    goes_on: &|| true,
};

#[tokio::test]
async fn a_drop_is_told_apart_by_series() {
    let rig = Rig::new().await;
    rig.answer(Mode::Anime, "frieren", &[media(1, "Frieren")]);
    rig.answer(Mode::Anime, "odd taxi", &[media(2, "Odd Taxi")]);
    rig.answer(Mode::Anime, "who knows", &[]);
    rig.put("Anime/Frieren/Frieren - 02.mkv");
    rig.scan().await;
    rig.sort().await;
    let rows = rig.files().await;
    let files = vec![
        fresh(&rig, "drop", "drop/[Kira] Frieren - 02 [1080p].mkv"),
        fresh(&rig, "drop", "drop/[Kira] Frieren - 01 [1080p].mkv"),
        // Only the folder says it.
        fresh(&rig, "drop", "drop/Odd Taxi/04.mkv"),
        fresh(&rig, "drop", "drop/Who Knows - 01-03.mkv"),
    ];
    let batches = rig
        .desk()
        .batches(Mode::Anime, files, &WAITING)
        .await
        .unwrap();
    assert_eq!(
        said(&batches),
        [
            (
                None,
                "Who Knows".into(),
                vec![
                    ("episode", 1.0, false),
                    ("episode", 2.0, false),
                    ("episode", 3.0, false)
                ],
                1
            ),
            (
                Some(1),
                "Frieren".into(),
                vec![("episode", 1.0, false), ("episode", 2.0, true)],
                2
            ),
            (Some(2), "Odd Taxi".into(), vec![("episode", 4.0, false)], 1),
        ]
    );
    assert_eq!(rig.files().await, rows, "a look changes nothing");
}

#[tokio::test]
async fn what_is_in_the_library_already_is_apart_with_the_series_it_has() {
    let rig = Rig::new().await;
    rig.answer(Mode::Anime, "frieren", &[media(1, "Frieren")]);
    rig.put("Anime/Frieren/Frieren - 02.mkv");
    rig.scan().await;
    rig.sort().await;
    let files = vec![
        fresh(&rig, "drop", "drop/Frieren - 01.mkv"),
        fresh(&rig, "Anime", "Anime/Frieren/Frieren - 02.mkv"),
        // The scan has not seen it yet.
        fresh(&rig, "Anime", "Anime/Frieren/Frieren - 03.mkv"),
    ];
    let batches = rig
        .desk()
        .batches(Mode::Anime, files, &WAITING)
        .await
        .unwrap();
    let here: Vec<(bool, Option<i64>, usize)> = batches
        .iter()
        .map(|batch| {
            let series = batch.guess.as_ref().and_then(|card| card.anilist_id());
            (batch.here, series, batch.paths.len())
        })
        .collect();
    assert_eq!(here, [(false, Some(1), 1), (true, Some(1), 2)]);
}

#[tokio::test]
async fn a_chapter_made_of_images_is_its_folder() {
    let rig = Rig::new().await;
    rig.answer(Mode::Manga, "berserk", &[media(3, "Berserk")]);
    let files = vec![
        fresh(&rig, "drop", "drop/Berserk/Chapter 12/001.png"),
        fresh(&rig, "drop", "drop/Berserk/Chapter 12/002.png"),
        fresh(&rig, "drop", "drop/Berserk/Berserk v01.cbz"),
    ];
    let batches = rig
        .desk()
        .batches(Mode::Manga, files, &WAITING)
        .await
        .unwrap();
    assert_eq!(batches.len(), 1);
    assert_eq!(batches[0].paths.len(), 2);
    assert!(batches[0].paths[1].ends_with("Chapter 12"));
    assert_eq!(batches[0].bytes, 30);
    assert_eq!(
        said(&batches)[0].2,
        [("volume", 1.0, false), ("chapter", 12.0, false)]
    );
}

#[tokio::test]
async fn a_pick_is_remembered_unless_enten_knew() {
    let rig = Rig::new().await;
    rig.answer(Mode::Anime, "frieren", &[media(1, "Frieren")]);
    rig.answer(Mode::Anime, "furiren", &[media(2, "Odd Taxi")]);
    rig.answer(Mode::Anime, "stuff", &[]);
    let desk = rig.desk();
    let frieren = desk
        .matcher
        .resolve_title(&rig.db, None, Mode::Anime, "Frieren", None)
        .await
        .unwrap()
        .unwrap();
    let files = vec![
        fresh(&rig, "drop", "drop/Frieren - 01.mkv"),
        fresh(&rig, "drop", "drop/Furiren - 02.mkv"),
        // The name of a folder outside of the library says nothing for the next time.
        fresh(&rig, "drop", "drop/Stuff/03.mkv"),
    ];
    desk.remember_picks(Mode::Anime, files, frieren)
        .await
        .unwrap();
    let names: Vec<String> = sqlx::query_scalar(
        "SELECT normalized FROM series_aliases WHERE source = 'user' ORDER BY normalized",
    )
    .fetch_all(&rig.db.reader)
    .await
    .unwrap();
    assert_eq!(names, ["furiren"]);
}
