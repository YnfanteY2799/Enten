use super::*;
use crate::library::layout::{SeriesName, layout_told};

const EPISODE: UnitRef = UnitRef {
    kind: UnitKind::Episode,
    number: 5.0,
    to: None,
    volume: None,
};

fn facts(unit: &UnitRef) -> Facts<'_> {
    Facts {
        title: "Frieren",
        year: Some(2023),
        season: 1,
        unit: Some(unit),
        unit_title: Some("The Journey"),
        group: Some("Kira"),
        res: Some("1080p"),
    }
}

fn template(text: &str) -> Template {
    Template {
        parts: parts_of(text).unwrap(),
        standard: false,
    }
}

fn called_as(text: &str, facts: &Facts) -> String {
    template(text).fitted(facts, 4, 20).join("/")
}

fn chapter(number: f64, volume: Option<i64>) -> UnitRef {
    UnitRef {
        kind: UnitKind::Chapter,
        number,
        to: None,
        volume,
    }
}

/// The templates with this one in the place of `kind`.
fn with(kind: Named, text: &str) -> LibraryNames {
    let mut names = LibraryNames::default();
    let one = match kind {
        Named::Episode => &mut names.episode,
        Named::Film => &mut names.film,
        Named::Volume => &mut names.volume,
        Named::Chapter => &mut names.chapter,
    };
    *one = text.to_string();
    names
}

fn placed(mode: Mode, names: &Names, series: &SeriesName, files: &[&str]) -> Vec<String> {
    let files: Vec<String> = files.iter().map(ToString::to_string).collect();
    layout_told(mode, Some(series), &files[0], &files, &[], names, 20)
        .into_iter()
        .map(|place| place.path.to_string_lossy().replace('\\', "/"))
        .collect()
}

fn frieren() -> SeriesName {
    SeriesName {
        id: 1,
        title: "Frieren".into(),
        year: Some(2023),
        unit_titles: vec![(UnitKind::Episode, 5.0, "Phantoms: of the Dead?".into())],
        ..SeriesName::default()
    }
}

#[test]
fn every_piece_says_its_part() {
    let all = "{title} ({year})/{season}/{title} {ep:03} - {unit} [{group}][{res}]";
    assert_eq!(
        called_as(all, &facts(&EPISODE)),
        "Frieren (2023)/1/Frieren 005 - The Journey [Kira][1080p]"
    );
    let unit = chapter(170.5, Some(21));
    assert_eq!(
        called_as("{title}/{title} v{vol:02} c{ch:04}", &facts(&unit)),
        "Frieren/Frieren v21 c0170.5"
    );
}

#[test]
fn a_piece_without_an_answer_leaves_nothing_behind() {
    let unit = chapter(5.0, None);
    let bare = Facts {
        year: None,
        unit_title: None,
        group: None,
        res: None,
        ..facts(&EPISODE)
    };
    let some = Facts {
        res: Some("720p"),
        ..bare.clone()
    };
    let read = Facts {
        unit: Some(&unit),
        ..bare.clone()
    };
    for (text, facts, is) in [
        ("{title} - {ep:02} [{group}][{res}]", &bare, "Frieren - 05"),
        (
            "{title} - {ep:02} [{group}][{res}]",
            &some,
            "Frieren - 05 [720p]",
        ),
        (
            "{title} - {ep:02} [{group} {res}]",
            &some,
            "Frieren - 05 [720p]",
        ),
        ("{title} - {ep:02} [{group}-{res}]", &bare, "Frieren - 05"),
        ("[{group}] {title} - {ep:02}", &bare, "Frieren - 05"),
        ("{group} - {title} - {ep:02}", &bare, "Frieren - 05"),
        ("{title} - {ep:02} - {unit}", &bare, "Frieren - 05"),
        ("{title} - {unit} - {ep:02}", &bare, "Frieren - 05"),
        (
            "{title} - {ep:02} - {unit} [{res}]",
            &some,
            "Frieren - 05 [720p]",
        ),
        (
            "{title} - {ep:02} - {unit}[{res}]",
            &some,
            "Frieren - 05 [720p]",
        ),
        ("{title}.{group}.{ep:02}.{res}", &bare, "Frieren.05"),
        ("{title}_{unit}_{ep:02}", &bare, "Frieren_05"),
        (
            "{title} ({year})/{title} {ep:02}",
            &bare,
            "Frieren/Frieren 05",
        ),
        ("{title} v{vol:02} c{ch:03}", &read, "Frieren c005"),
        ("{title} v{vol:02}c{ch:03}", &read, "Frieren c005"),
        ("{title} (v{vol:02}) c{ch:03}", &read, "Frieren c005"),
        (
            "{title}/Volume {vol}/{title} c{ch:03}",
            &read,
            "Frieren/Frieren c005",
        ),
        ("{title}/Vol. {vol} - c{ch:03}", &read, "Frieren/c005"),
        ("{title} 第{ch}話 第{vol}巻", &read, "Frieren 第5話"),
    ] {
        assert_eq!(called_as(text, facts), is, "{text}");
    }
    // The words of a title are never taken for the letter of a number.
    let glued = called_as("{title}{vol}/{title} c{ch}", &read);
    assert_eq!(glued, "Frieren/Frieren c5");
}

#[test]
fn several_in_one_file_say_the_first_and_the_last() {
    let two = UnitRef {
        to: Some(6.0),
        ..EPISODE
    };
    assert_eq!(
        called_as("{title} S{season:02}E{ep:02}", &facts(&two)),
        "Frieren S01E05-E06"
    );
    assert_eq!(
        called_as("{title} - {ep:02}", &facts(&two)),
        "Frieren - 05-06"
    );
}

#[test]
fn no_answer_climbs_out_or_makes_a_folder() {
    let odd = Facts {
        unit_title: Some("../../Who? <Me>: a/b"),
        group: Some("a\\b"),
        res: Some("???"),
        ..facts(&EPISODE)
    };
    let name = called_as("{title}/{title} - {ep:02} - {unit} [{group}][{res}]", &odd);
    assert_eq!(name, "Frieren/Frieren - 05 - ..-..-Who -Me- - a-b [a-b]");
}

#[test]
fn what_cannot_be_used_says_why() {
    use Named::{Chapter, Episode, Film, Volume};
    for (kind, text, wrong) in [
        (Episode, "", Wrong::NoTitle),
        (Episode, "{ep}", Wrong::NoTitle),
        (Episode, "{title}", Wrong::NoNumber),
        (Volume, "{title}/{title}", Wrong::NoNumber),
        (Chapter, "{title} v{vol}", Wrong::NoNumber),
        (Episode, "{title} {foo} {ep}", Wrong::UnknownPiece),
        (Episode, "{title {ep}", Wrong::UnknownPiece),
        (Episode, "{title} ep}", Wrong::UnknownPiece),
        (Episode, "{title} {ep:0}", Wrong::UnknownPiece),
        (Episode, "{title} {ep:09}", Wrong::UnknownPiece),
        (Episode, "{title:02} {ep}", Wrong::UnknownPiece),
        (Episode, "{title} {ch}", Wrong::UnknownPiece),
        (Film, "{title} {ep}", Wrong::UnknownPiece),
        (Volume, "{title} v{vol} [{res}]", Wrong::UnknownPiece),
        (Episode, "../{title} - {ep}", Wrong::BadPath),
        (Episode, "/{title} - {ep}", Wrong::BadPath),
        (Episode, "C:/{title} - {ep}", Wrong::BadPath),
        (Episode, "{title}\\{title} - {ep}", Wrong::BadPath),
        (Episode, "{title}//{title} - {ep}", Wrong::BadPath),
        (Episode, "{title} - {ep}/", Wrong::BadPath),
        // A scan does not see hidden ones, and this one is for what has no series.
        (Episode, ".enten/{title} - {ep}", Wrong::BadPath),
        (Episode, "unsorted/{title} - {ep}", Wrong::BadPath),
        // Enten would read the number as part of the title, or as an extra.
        (Episode, "{title}{ep}", Wrong::NotReadBack),
        (Episode, "{title} {ep}", Wrong::NotReadBack),
        (Episode, "{title}/Extras/{title} - {ep}", Wrong::NotReadBack),
        (Volume, "{title}/{title} c{vol}", Wrong::NotReadBack),
        (Film, "Films/{year}", Wrong::NoTitle),
    ] {
        assert_eq!(Names::check(kind, text), Err(wrong), "{text}");
    }
    let long = format!("{{title}} {} {{ep}}", "a".repeat(200));
    assert_eq!(Names::check(Named::Episode, &long), Err(Wrong::BadPath));
}

#[test]
fn what_people_use_can_be_used() {
    use Named::{Chapter, Episode, Film, Volume};
    for kind in Named::ALL {
        let ours = text_of(&LibraryNames::default(), kind).to_string();
        assert_eq!(Names::check(kind, &ours), Ok(()), "{ours}");
    }
    for (kind, text) in [
        (Episode, "{title}/{title} - {ep:02}"),
        (Episode, "{title}/{ep:02}"),
        (Episode, "{title}/{ep:02} - {unit}"),
        (Episode, "{title}/{title} - {ep:02} - {unit}"),
        (
            Episode,
            "{title} ({year})/Season {season}/{title} - {season}x{ep:02} - {unit}",
        ),
        (
            Episode,
            "{title} ({year})/Season {season:02}/{title} ({year}) - S{season:02}E{ep:02} - {unit} [{res}]",
        ),
        (Episode, "[{group}] {title} - {ep:02} ({res})"),
        (Episode, "Series/{title}/{title} - {ep:03} [{group}]"),
        (Episode, "{year}/{title}/{title} - {ep:02}"),
        (Film, "{title} ({year})/{title} ({year}) [{res}]"),
        (Film, "Films/{title}"),
        (Volume, "{title}/{title} - Volume {vol:02}"),
        (Volume, "{title}/v{vol:02}"),
        (Chapter, "{title}/v{vol:02}/{title} c{ch:03}"),
        (Chapter, "{title}/{title} v{vol:02} c{ch:03} - {unit}"),
        (Chapter, "{title}/Chapter {ch:04}"),
        (Chapter, "{title}/{ch:03} - {unit}"),
    ] {
        assert_eq!(Names::check(kind, text), Ok(()), "{text}");
    }
}

#[test]
fn a_file_goes_where_the_template_says_with_its_subtitle_and_extras() {
    let text = "Shows/{title} ({year})/{season}x{ep:02} - {unit}";
    let names = Names::of(&with(Named::Episode, text));
    let files = [
        "[Kira] Frieren - 05 (1080p).mkv",
        "[Kira] Frieren - 05 (1080p).en.ass",
        "[Kira] Frieren - NCOP.mkv",
    ];
    assert_eq!(
        placed(Mode::Anime, &names, &frieren(), &files),
        [
            "Shows/Frieren (2023)/1x05 - Phantoms - of the Dead.mkv",
            "Shows/Frieren (2023)/1x05 - Phantoms - of the Dead.en.ass",
            "Shows/Frieren (2023)/Extras/[Kira] Frieren - NCOP.mkv",
        ]
    );
    // Without a folder of its own in the template, what comes with a series still gets one.
    let flat = Names::of(&with(Named::Episode, "{title} - {ep:02}"));
    assert_eq!(
        placed(Mode::Anime, &flat, &frieren(), &files),
        [
            "Frieren - 05.mkv",
            "Frieren - 05.en.ass",
            "Frieren/Extras/[Kira] Frieren - NCOP.mkv",
        ]
    );
}

#[test]
fn a_folder_of_images_is_named_like_the_file_would_be() {
    let files = ["Frieren v02 c012/001.jpg"];
    let names = Names::of(&with(Named::Chapter, "{title}/v{vol:02}/{title} c{ch:03}"));
    assert_eq!(
        placed(Mode::Manga, &names, &frieren(), &files),
        ["Frieren/v02/Frieren c012/001.jpg"]
    );
    assert_eq!(
        placed(Mode::Manga, &Names::default(), &frieren(), &files),
        ["Frieren/Chapters/c012/001.jpg"]
    );
    assert_eq!(
        placed(
            Mode::Manga,
            &Names::default(),
            &frieren(),
            &["Frieren v02/001.jpg"]
        ),
        ["Frieren/Frieren v02/001.jpg"]
    );
}

#[test]
fn a_long_path_loses_the_title_of_the_episode_first() {
    let title = "あ".repeat(20);
    let unit = "b".repeat(80);
    let facts = Facts {
        title: &title,
        unit_title: Some(&unit),
        ..facts(&EPISODE)
    };
    let text = template("{title}/{title} - {ep:02} - {unit} [{group}]");
    let short = |root| text.fitted(&facts, 4, root);
    let path = short(40);
    assert_eq!(path[0], title);
    assert!(path[1].starts_with(&title) && path[1].contains("bbb") && path[1].ends_with(" [Kira]"));
    assert!(40 + path.join("/").len() + 5 <= MAX_PATH);
    let path = short(120);
    assert_eq!(path[0], title);
    assert!(
        !path[1].contains('b') && path[1].ends_with("あ - 05 [Kira]"),
        "{path:?}"
    );
    assert!(120 + path.join("/").len() + 5 <= MAX_PATH);
}

#[test]
fn one_that_does_not_hold_is_not_used() {
    assert_eq!(
        Names::of(&with(Named::Episode, "{title}")),
        Names::default()
    );
    // The same words are Enten's own again.
    let ours = LibraryNames::default();
    assert!(
        Names::of(&with(Named::Chapter, &ours.chapter))
            .chapter
            .standard
    );
    assert!(
        !Names::of(&with(Named::Chapter, "{title}/{ch}"))
            .chapter
            .standard
    );
}

#[test]
fn the_folder_of_a_series_is_found_below_the_ones_that_only_sort() {
    let naming = |text| Naming {
        now: Names::of(&with(Named::Episode, text)),
        before: vec![Names::default()],
    };
    let depth = |text, folders: &[&str]| naming(text).homes(Mode::Anime).depth(folders);
    let shows = "Shows/{title}/{title} - {ep}";
    assert_eq!(depth(shows, &["shows", "Frieren"]), 2);
    assert_eq!(depth(shows, &["Frieren", "Season 01"]), 1);
    assert_eq!(depth(shows, &["Shows"]), 1);
    let years = "{year}/{title}/{title} - {ep}";
    assert_eq!(depth(years, &["2023", "Frieren"]), 2);
    assert_eq!(depth(years, &["Frieren", "Season 01"]), 1);
    assert_eq!(depth("{title}/{title} - {ep}", &["Frieren", "Arc One"]), 1);

    let homes = naming(shows).homes(Mode::Anime);
    let root = Path::new("lib");
    let of = |path: &str| homes.of(&root.join(path), root);
    assert_eq!(
        of("Shows/Frieren/a.mkv"),
        Some(root.join("Shows").join("Frieren"))
    );
    assert_eq!(of("a.mkv"), None);
}

#[tokio::test]
async fn templates_that_named_files_are_known_later() {
    let dir = tempfile::tempdir().unwrap();
    let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
    let (one, two) = (
        with(Named::Episode, "{title}/{ep:02}"),
        with(Named::Episode, "{title}/{title} - {ep:02}"),
    );
    let standard = LibraryNames::default();
    remember(&db, &standard).await.unwrap();
    assert!(used(&db).await.unwrap().is_empty());
    for names in [&one, &two, &one, &one] {
        remember(&db, names).await.unwrap();
    }
    assert_eq!(used(&db).await.unwrap(), [one.clone(), two.clone()]);
    let naming = Naming::load(&db, &one).await.unwrap();
    assert_eq!(naming.now, Names::of(&one));
    assert_eq!(naming.before, [Names::of(&two), Names::default()]);
    let naming = Naming::load(&db, &standard).await.unwrap();
    assert_eq!(naming.before, [Names::of(&one), Names::of(&two)]);
}

#[tokio::test]
async fn the_preview_is_made_of_files_of_the_library() {
    let dir = tempfile::tempdir().unwrap();
    let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
    let look = async |names: LibraryNames, hide18| preview(&db, &names, hide18).await.unwrap();
    // Nothing yet: an example of each.
    let empty = look(LibraryNames::default(), true).await;
    assert_eq!(empty.len(), 4);
    assert!(
        empty
            .iter()
            .all(|one| one.paths.len() == 1 && one.error.is_none())
    );

    let sql = "INSERT INTO series (id, mode, title_romaji, season_year, total_units, metadata_json, created_at, updated_at) VALUES \
         (1, 'anime', 'Odd Taxi', 2021, 13, '{}', 0, 0), \
         (2, 'anime', 'The Very Long Title of a Series Nobody Can Remember', 2022, 12, '{}', 0, 0), \
         (3, 'anime', 'Not for Everybody', 2020, 12, '{\"adult\":true}', 0, 0), \
         (4, 'manga', 'Berserk', 1989, NULL, '{}', 0, 0); \
       INSERT INTO units (id, series_id, kind, number, title) VALUES (1, 1, 'episode', 3, 'Dawn'), (2, 2, 'episode', 7.5, NULL), \
         (3, 3, 'episode', 1, NULL), (4, 4, 'chapter', 12.5, NULL); \
       INSERT INTO files (path, size_bytes, mtime, series_id, unit_id, seen_at, quality) VALUES \
         ('/a/1.mkv', 1, 0, 1, 1, 0, '{\"group\":\"Kira\",\"res\":\"1080p\"}'), ('/a/2.mp4', 1, 0, 2, 2, 0, NULL), \
         ('/a/3.mkv', 1, 0, 3, 3, 0, NULL), ('/a/3.ass', 1, 0, 1, 1, 0, NULL), ('/m/4.cbz', 1, 0, 4, 4, 0, NULL)";
    db.write(Priority::User, move |conn| {
        Box::pin(async move { sqlx::raw_sql(sql).execute(&mut *conn).await.map(|_| ()) })
    })
    .await
    .unwrap();
    let shown = look(
        with(Named::Episode, "{title}/{ep:02} - {unit} [{group}]"),
        true,
    )
    .await;
    assert_eq!(
        shown[0].paths,
        [
            "The Very Long Title of a Series Nobody Can Remember/07.5.mp4",
            "Odd Taxi/03 - Dawn [Kira].mkv",
        ]
    );
    assert_eq!(shown[3].paths, ["Berserk/Chapters/Berserk c012.5.cbz"]);
    let all = look(LibraryNames::default(), false).await;
    assert_eq!(all[0].paths.len(), 3, "{:?}", all[0]);
    assert!(all[0].paths[0].starts_with("Not for Everybody"));

    // One that cannot be used still shows what it would do, when that can be said.
    let wrong = look(with(Named::Episode, "{title}/{title}"), true).await;
    assert_eq!(wrong[0].error, Some(Wrong::NoNumber));
    assert_eq!(wrong[0].paths.len(), 2);
    let wrong = look(with(Named::Episode, "{title}/{foo}"), true).await;
    assert_eq!(
        (wrong[0].error, wrong[0].paths.len()),
        (Some(Wrong::UnknownPiece), 0)
    );
}
