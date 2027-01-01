use serde_json::json;

use super::follow::{Change, NewWork, follows, set};
use super::keep::{bare_role, chosen, readable, staff_kind};
use super::*;

const DAY: i64 = 24 * 60 * 60 * 1000;
use crate::series::upsert_series;
use crate::trackers::anilist::people::{AniCredits, AniProfile};
use crate::trackers::media::{Media, MediaTitle};

async fn open() -> (tempfile::TempDir, Db) {
    let dir = tempfile::tempdir().unwrap();
    let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
    (dir, db)
}

/// A client that reaches nobody.
fn offline() -> reqwest::Client {
    reqwest::Client::builder()
        .proxy(reqwest::Proxy::all("http://127.0.0.1:9").unwrap())
        .build()
        .unwrap()
}

/// A series, in the library or only opened.
async fn add(db: &Db, mode: Mode, anilist_id: i64, adult: bool, shelved: bool) -> i64 {
    let media = Media {
        id: anilist_id,
        title: MediaTitle {
            romaji: Some(format!("Series {anilist_id}")),
            ..MediaTitle::default()
        },
        is_adult: adult,
        ..Media::default()
    };
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let id = upsert_series(conn, mode, &media).await?;
            if shelved {
                sqlx::query("INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (?1, 'current', ?1, 1)")
                    .bind(id)
                    .execute(&mut *conn)
                    .await?;
            }
            Ok(id)
        })
    })
    .await
    .unwrap()
}

fn person(id: i64, name: &str) -> serde_json::Value {
    json!({ "id": id, "name": { "full": name, "native": null } })
}

/// Madhouse, one director who is also a voice, and two characters: 21 is spoken by 31, 22 by 31 and by the director.
fn anime(id: i64) -> AniCredits {
    serde_json::from_value(json!({
        "id": id,
        "studios": { "edges": [
            { "isMain": false, "node": { "id": 2, "name": "Toho" } },
            { "isMain": true, "node": { "id": 1, "name": "Madhouse" } },
        ] },
        "staff": { "edges": [
            { "role": "Director (eps 1-12)", "node": person(11, "The Director") },
            { "role": "Title Logo Design", "node": person(12, "Nobody Here") },
            { "role": "Script", "node": person(11, "The Director") },
            { "role": "Music", "node": person(13, "The Composer") },
        ] },
        "characters": { "edges": [
            { "role": "MAIN", "node": person(21, "Frieren"), "voiceActors": [person(31, "Voice One")] },
            { "role": "SUPPORTING", "node": person(22, "Qual"), "voiceActors": [person(31, "Voice One"), person(11, "The Director")] },
            { "role": "BACKGROUND", "node": person(23, "A Villager"), "voiceActors": [person(32, "Voice Two")] },
        ] },
    }))
    .unwrap()
}

async fn keep(db: &Db, mode: Mode, series_id: i64, found: AniCredits) {
    let asked = vec![(series_id, found.id)];
    keep_credits(db, Priority::User, mode, asked, vec![found])
        .await
        .unwrap();
}

fn names(people: &[Person]) -> Vec<&str> {
    people.iter().map(|one| one.name.as_str()).collect()
}

#[test]
fn only_the_parts_worth_a_page_are_kept() {
    let found = anime(1);
    let kept: Vec<(PersonKind, &str, String)> = chosen(Mode::Anime, &found)
        .into_iter()
        .map(|one| (one.kind, one.name, one.role))
        .collect();
    let expected = [
        (PersonKind::Studio, "Madhouse", "Animation"),
        (PersonKind::Staff, "The Director", "Director"),
        (PersonKind::Staff, "The Director", "Script"),
        (PersonKind::Staff, "The Composer", "Music"),
        (PersonKind::Character, "Frieren", "MAIN"),
        (PersonKind::Va, "Voice One", "MAIN"),
        (PersonKind::Character, "Qual", "SUPPORTING"),
        (PersonKind::Va, "Voice One", "SUPPORTING"),
        (PersonKind::Va, "The Director", "SUPPORTING"),
    ]
    .map(|(kind, name, role)| (kind, name, role.to_string()));
    assert_eq!(kept, expected);
}

#[test]
fn a_manga_has_authors_and_artists() {
    let kind = |role: &str| staff_kind(Mode::Manga, bare_role(role));
    assert_eq!(kind("Story & Art (vols 1-41)"), Some(PersonKind::Author));
    assert_eq!(kind("Art"), Some(PersonKind::Artist));
    assert_eq!(kind("Translator (English)"), None);
    assert_eq!(kind("Director"), None);
    assert!(
        chosen(Mode::Manga, &anime(1))
            .iter()
            .all(|one| one.kind == PersonKind::Character),
        "a manga has no studio, no staff and no voices"
    );
}

#[test]
fn a_bio_has_no_markdown_and_no_spoilers() {
    assert_eq!(
        readable(
            "__Height:__ 157 cm\n\n[Fern](https://x.y/1)'s master in _Frieren_. ~!She dies.!~ **Old** &amp; img220(https://a.b/c.png)wise"
        ),
        "Height: 157 cm\n\nFern's master in Frieren.  Old & wise"
    );
    assert_eq!(readable("Fine. ~!Never closed"), "Fine.");
    assert_eq!(
        readable("[Twitter](https://x.y/a) | [Youtube](https://x.y/b)\n\nA director."),
        "A director."
    );
    assert_eq!(readable("[Twitter](https://x.y/a)"), "");
    assert_eq!(readable("snake_case_name"), "snake_case_name");
}

#[tokio::test]
async fn a_studio_that_animated_a_series_is_not_also_its_producer() {
    let (_dir, db) = open().await;
    let id = add(&db, Mode::Anime, 1, false, true).await;
    keep(&db, Mode::Anime, id, anime(1)).await;
    let studio = list(&db, Mode::Anime, Some(PersonKind::Studio), None, true)
        .await
        .unwrap()[0]
        .id;
    let work = |id: i64, role: &str| json!({ "role": role, "character": null, "media": { "id": id, "status": "FINISHED" } });
    let works = json!([
        work(1, "Production"),
        work(5, "Production"),
        work(5, "Animation"),
        work(6, "Production"),
    ]);
    let page = profile(
        &db,
        studio,
        serde_json::from_value(works).unwrap(),
        Known::Fresh,
        true,
    )
    .await
    .unwrap();
    let mut roles: Vec<_> = page
        .works
        .iter()
        .map(|one| (one.series.anilist_id().unwrap(), one.role.as_str()))
        .collect();
    roles.sort_unstable();
    assert_eq!(
        roles,
        [(1, "Animation"), (5, "Animation"), (6, "Production")]
    );
}

#[tokio::test]
async fn people_are_counted_in_the_library_of_their_mode() {
    let (_dir, db) = open().await;
    let first = add(&db, Mode::Anime, 1, false, true).await;
    let second = add(&db, Mode::Anime, 2, false, true).await;
    let opened = add(&db, Mode::Anime, 3, false, false).await;
    let adult = add(&db, Mode::Anime, 4, true, true).await;
    let manga = add(&db, Mode::Manga, 5, false, true).await;
    for (id, anilist) in [(first, 1), (opened, 3), (adult, 4)] {
        keep(&db, Mode::Anime, id, anime(anilist)).await;
    }
    let mut other = anime(2);
    other.characters = None;
    keep(&db, Mode::Anime, second, other).await;
    let author = json!({ "id": 5, "staff": { "edges": [{ "role": "Story & Art", "node": person(11, "The Director") }] } });
    keep(
        &db,
        Mode::Manga,
        manga,
        serde_json::from_value(author).unwrap(),
    )
    .await;

    let all = list(&db, Mode::Anime, None, None, true).await.unwrap();
    let count = |name: &str, kind| {
        all.iter()
            .find(|one| one.name == name && one.kind == kind)
            .map(|one| one.in_library)
    };
    assert_eq!(count("Madhouse", PersonKind::Studio), Some(2));
    assert_eq!(count("Frieren", PersonKind::Character), Some(1));
    assert!(all.iter().all(|one| one.mode == Mode::Anime));

    let shown = list(
        &db,
        Mode::Anime,
        Some(PersonKind::Character),
        Some("FRIE"),
        false,
    )
    .await
    .unwrap();
    assert_eq!(names(&shown), ["Frieren"]);
    assert_eq!(shown[0].in_library, 2, "with 18+ shown it counts too");
    assert_eq!(shown[0].series_title.as_deref(), Some("Series 1"));

    // The same human writes the manga, as another person.
    let manga = list(&db, Mode::Manga, None, None, true).await.unwrap();
    assert_eq!(manga.len(), 1);
    assert_eq!(
        (manga[0].kind, manga[0].role.as_deref()),
        (PersonKind::Author, Some("Story & Art"))
    );
    assert!(all.iter().all(|one| one.id != manga[0].id));
}

#[tokio::test]
async fn credits_are_replaced_and_stay_in_order() {
    let (_dir, db) = open().await;
    let id = add(&db, Mode::Anime, 1, false, true).await;
    keep(&db, Mode::Anime, id, anime(1)).await;
    keep(&db, Mode::Anime, id, anime(1)).await;
    let matcher = SeriesMatcher::default();
    // Fresh, so nobody is asked.
    let credits = matcher.credits(&db, &offline(), id, true).await.unwrap();
    assert_eq!(credits.len(), 9);
    assert_eq!(credits[0].person.name, "Madhouse");
    let voice = &credits[5];
    assert_eq!(voice.person.kind, PersonKind::Va);
    assert_eq!(voice.character.as_ref().unwrap().name, "Frieren");
    // A search refreshes the series and does not lose when its credits were asked for.
    add(&db, Mode::Anime, 1, false, false).await;
    assert!(without_credits(&db, Mode::Anime).await.unwrap().is_empty());
}

#[tokio::test]
async fn credits_that_cannot_be_asked_for_say_so_and_old_ones_stay() {
    let (_dir, db) = open().await;
    let id = add(&db, Mode::Anime, 1, false, true).await;
    let adult = add(&db, Mode::Anime, 2, true, true).await;
    let matcher = SeriesMatcher::default();
    let client = offline();
    let error = matcher.credits(&db, &client, id, true).await.unwrap_err();
    assert_eq!(error.code, "anilist_unreachable");
    let hidden = matcher.credits(&db, &client, adult, true).await;
    assert_eq!(hidden.unwrap_err().code, "not_found");

    keep(&db, Mode::Anime, id, anime(1)).await;
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("UPDATE series SET metadata_json = json_set(metadata_json, '$.credits.at', 5) WHERE id = ?1")
                .bind(id)
                .execute(conn)
                .await?;
            Ok(())
        })
    })
    .await
    .unwrap();
    assert_eq!(
        matcher.credits(&db, &client, id, true).await.unwrap().len(),
        9
    );
}

#[tokio::test]
async fn the_library_rests_after_a_failure_and_a_lost_series_is_asked_once() {
    let (_dir, db) = open().await;
    let old = add(&db, Mode::Anime, 1, false, true).await;
    let new = add(&db, Mode::Anime, 2, false, true).await;
    add(&db, Mode::Anime, 3, false, false).await;
    let asked = without_credits(&db, Mode::Anime).await.unwrap();
    assert_eq!(asked, [(new, 2), (old, 1)], "newest first, library only");

    let matcher = SeriesMatcher::default();
    let client = offline();
    let fill = async || {
        matcher
            .fill_library(&db, &client, Mode::Anime, |_| {})
            .await
    };
    assert!(fill().await.is_err());
    assert!(fill().await.is_ok(), "it rests and asks nobody");

    // AniList answered about one of the two.
    keep_credits(&db, Priority::User, Mode::Anime, asked, vec![anime(1)])
        .await
        .unwrap();
    assert!(without_credits(&db, Mode::Anime).await.unwrap().is_empty());
}

#[tokio::test]
async fn a_profile_joins_the_library_and_what_anilist_says() {
    let (_dir, db) = open().await;
    let id = add(&db, Mode::Anime, 1, false, true).await;
    keep(&db, Mode::Anime, id, anime(1)).await;
    let everyone = list(&db, Mode::Anime, None, None, true).await.unwrap();
    let find = |name: &str, kind| {
        everyone
            .iter()
            .find(|one| one.name == name && one.kind == kind)
            .unwrap()
            .id
    };
    let voice = find("Voice One", PersonKind::Va);
    let work = |id: i64, character: &str, status: &str, year: i64, adult: bool| {
        json!({ "role": "SUPPORTING", "character": character, "media": {
            "id": id, "title": { "romaji": format!("Series {id}") }, "status": status, "seasonYear": year,
            "startDate": { "year": year }, "isAdult": adult } })
    };
    let works = json!([
        work(1, "Frieren", "FINISHED", 2023, false),
        work(6, "Rita", "FINISHED", 2025, false),
        work(7, "Lena", "NOT_YET_RELEASED", 2028, false),
        work(8, "Anya", "NOT_YET_RELEASED", 2027, false),
        work(9, "Gone", "CANCELLED", 2020, false),
        work(10, "Hidden", "FINISHED", 2020, true),
    ]);
    keep_profile(
        &db,
        voice,
        AniProfile {
            name: Some("Voice One".into()),
            native: Some("声".into()),
            description: Some("__Hi__".into()),
            works: serde_json::from_value(works).unwrap(),
        },
    )
    .await
    .unwrap();

    let matcher = SeriesMatcher::default();
    let page = matcher.person(&db, &offline(), voice, true).await.unwrap();
    assert_eq!(page.anilist, Known::Fresh);
    assert_eq!(page.bio.as_deref(), Some("Hi"));
    assert_eq!(page.person.name_native.as_deref(), Some("声"));
    let works: Vec<_> = page
        .works
        .iter()
        .map(|one| {
            (
                one.series.anilist_id().unwrap(),
                one.series.series_id,
                one.role.as_str(),
                one.character.as_deref(),
            )
        })
        .collect();
    assert_eq!(
        works,
        [
            (6, None, "SUPPORTING", Some("Rita")),
            (1, Some(id), "MAIN", Some("Frieren, Qual")),
        ]
    );
    let next: Vec<i64> = page
        .upcoming
        .iter()
        .filter_map(SeriesCard::anilist_id)
        .collect();
    assert_eq!(next, [8, 7], "the soonest first");
    assert_eq!(
        names(&page.worked_with),
        [
            "Frieren",
            "Qual",
            "Madhouse",
            "The Director",
            "The Composer",
            "The Director"
        ]
    );

    // Nothing kept and nobody to ask: what the library knows.
    let frieren = matcher
        .person(
            &db,
            &offline(),
            find("Frieren", PersonKind::Character),
            true,
        )
        .await
        .unwrap();
    assert_eq!(frieren.anilist, Known::Failed);
    assert_eq!(frieren.works.len(), 1);
    assert_eq!(names(&frieren.worked_with), ["Voice One"]);
    let director = profile(
        &db,
        find("The Director", PersonKind::Staff),
        vec![],
        Known::Fresh,
        true,
    )
    .await
    .unwrap();
    assert_eq!(director.works[0].role, "Director, Script");
    assert_eq!(
        names(&director.worked_with),
        ["Madhouse", "The Composer", "Voice One"],
        "not with themselves"
    );
    let nobody = matcher.person(&db, &offline(), 999, true).await;
    assert_eq!(nobody.unwrap_err().code, "not_found");
}

#[tokio::test]
async fn hearts_for_people_keep_their_order_and_outlive_the_series() {
    let (_dir, db) = open().await;
    let shown = add(&db, Mode::Anime, 1, false, true).await;
    let adult = add(&db, Mode::Anime, 2, true, true).await;
    for sql in [
        "INSERT INTO people (id, mode, kind, anilist_id, name) VALUES (1, 'anime', 'studio', 1, 'Madhouse'), (2, 'anime', 'staff', 2, 'Director'), \
         (3, 'anime', 'va', 3, 'Voice'), (4, 'anime', 'character', 4, 'Hidden one'), (5, 'manga', 'artist', 5, 'Artist')",
    ] {
        db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
    }
    for (series, person) in [(shown, 1), (shown, 2), (shown, 3), (adult, 4)] {
        let query = sqlx::query(
            "INSERT INTO people_credits (person_id, series_id, role) VALUES (?1, ?2, 'MAIN')",
        );
        db.execute(Priority::User, query.bind(person).bind(series))
            .await
            .unwrap();
    }
    let staff = FavoriteKind::Staff;
    let names = async |mode, hide18| -> Vec<String> {
        let all = favorites(&db, mode, hide18).await.unwrap();
        all.into_iter().map(|one| one.name).collect()
    };
    for (kind, id) in [
        (FavoriteKind::Studio, 1),
        (staff, 2),
        (staff, 3),
        (staff, 3),
        (FavoriteKind::Character, 4),
    ] {
        set_favorite(&db, Mode::Anime, kind, id, true)
            .await
            .unwrap();
    }
    set_favorite(&db, Mode::Manga, FavoriteKind::Author, 5, true)
        .await
        .unwrap();
    // Of the other mode, of another kind, or nobody.
    for (kind, id) in [(FavoriteKind::Author, 5), (staff, 1), (staff, 99)] {
        let refused = set_favorite(&db, Mode::Anime, kind, id, true).await;
        assert_eq!(refused.unwrap_err().code, "not_found");
    }
    assert_eq!(
        names(Mode::Anime, false).await,
        ["Hidden one", "Director", "Voice", "Madhouse"]
    );
    assert_eq!(names(Mode::Manga, true).await, ["Artist"]);
    reorder(&db, Mode::Anime, staff, &[3, 77]).await.unwrap();
    assert_eq!(
        names(Mode::Anime, true).await,
        ["Voice", "Director", "Madhouse"]
    );

    // The heart shows where people are listed, and stays when the series leaves the library.
    let listed = list(&db, Mode::Anime, Some(PersonKind::Va), None, true)
        .await
        .unwrap();
    assert!(listed[0].favorite);
    db.execute(
        Priority::User,
        sqlx::query("UPDATE library_items SET deleted_at = 1"),
    )
    .await
    .unwrap();
    assert_eq!(
        names(Mode::Anime, true).await,
        ["Voice", "Director", "Madhouse"]
    );
    set_favorite(&db, Mode::Anime, staff, 3, false)
        .await
        .unwrap();
    assert_eq!(names(Mode::Anime, true).await, ["Director", "Madhouse"]);
}

/// A work of a studio: ID, name, first day (year 0 is unknown) and state.
type Work<'a> = (i64, &'a str, (i32, u32, u32), &'a str);

/// What AniList says of Madhouse, with these works.
fn studio(works: &[Work]) -> String {
    let edges: Vec<_> = works
        .iter()
        .map(|(id, title, (year, month, day), status)| {
            let date = if *year == 0 {
                json!(null)
            } else {
                json!({ "year": year, "month": month, "day": day })
            };
            json!({ "isMainStudio": true, "node": { "id": id, "title": { "romaji": title }, "status": status, "startDate": date } })
        })
        .collect();
    json!({ "data": { "found": { "name": "Madhouse", "newest": { "edges": edges }, "known": { "edges": [] } } } }).to_string()
}

#[tokio::test]
async fn a_new_work_of_someone_who_is_followed_is_said_once_a_day_and_once() {
    let (_dir, db) = open().await;
    let series = add(&db, Mode::Anime, 1, false, true).await;
    keep(&db, Mode::Anime, series, anime(1)).await;
    let all = list(&db, Mode::Anime, None, None, true).await.unwrap();
    let id = |kind| all.iter().find(|one| one.kind == kind).unwrap().id;
    let (madhouse, frieren) = (id(PersonKind::Studio), id(PersonKind::Character));
    let on = Change {
        on: true,
        ..Change::default()
    };
    assert!(set(&db, frieren, on).await.is_err());
    assert!(set(&db, 9999, on).await.is_err());
    set(&db, madhouse, on).await.unwrap();

    let matcher = SeriesMatcher::default();
    let script = matcher
        .trackers()
        .script(crate::trackers::Provider::Anilist);
    let (client, now) = (offline(), now_ms());
    let old = (1, "Old", (2020, 1, 1), "FINISHED");
    script.answers("Studio", 200, &studio(&[old]));
    let look = |at| matcher.look_at_people(&db, &client, at);
    assert!(look(now).await.unwrap().is_empty(), "what is there is old");
    let fresh = || async {
        let all = follows(&db, Mode::Anime, true).await.unwrap();
        let of = |one: &SeriesCard| one.title.clone();
        all[0].fresh.iter().map(of).collect::<Vec<_>>()
    };
    assert!(fresh().await.is_empty());

    script.answers(
        "Studio",
        200,
        &studio(&[
            (5, "Later", (0, 0, 0), "NOT_YET_RELEASED"),
            (6, "Soon", (2099, 4, 0), "NOT_YET_RELEASED"),
            (7, "Only popular now", (2001, 1, 1), "FINISHED"),
            old,
        ]),
    );
    look(now + DAY / 2).await.unwrap();
    assert_eq!(script.asked().len(), 1, "once a day");
    let said = look(now + DAY).await.unwrap();
    let work = |title: &str| NewWork {
        person: "Madhouse".into(),
        title: title.into(),
    };
    assert_eq!(said, [work("Later"), work("Soon")]);
    assert_eq!(fresh().await, ["Soon", "Later"]);
    // Still new on the page, and not said again.
    assert!(look(now + 2 * DAY).await.unwrap().is_empty());
    assert_eq!(fresh().await.len(), 2);
    set(
        &db,
        madhouse,
        Change {
            on: true,
            seen: true,
            alerts: Some(false),
        },
    )
    .await
    .unwrap();
    assert!(fresh().await.is_empty());

    // Without alerts it is only on the page.
    script.answers(
        "Studio",
        200,
        &studio(&[(8, "Third", (2099, 1, 1), "NOT_YET_RELEASED")]),
    );
    assert!(look(now + 3 * DAY).await.unwrap().is_empty());
    assert_eq!(fresh().await, ["Third"]);
    let one = follows(&db, Mode::Anime, true).await.unwrap().remove(0);
    assert_eq!((one.alerts, one.in_library), (false, 1));
    assert!(follows(&db, Mode::Manga, true).await.unwrap().is_empty());

    // Another main tracker knows no people: nobody is asked.
    db.set_main(crate::trackers::Main::Local);
    let asked = script.asked().len();
    look(now + 9 * DAY).await.unwrap();
    assert_eq!(script.asked().len(), asked);
    assert!(!matcher.knows_people(&db));
    set(&db, madhouse, Change::default()).await.unwrap();
    assert!(follows(&db, Mode::Anime, true).await.unwrap().is_empty());
}
