//! A made-up library, a clock that stands still, and trackers that answer from memory.

use super::*;
use crate::db::{self, Priority};
use crate::series::SeriesMatcher;
use crate::trackers::{Main, Provider};
use serde_json::json;

/// 1 January 2027, 12:00 UTC.
const NOW: i64 = 1_798_804_800_000;
const DAY: i64 = 24 * 60 * 60 * 1000;
const ALL: Wishes = Wishes {
    on: true,
    scores: true,
    hide18: true,
};

struct Rig {
    _dir: tempfile::TempDir,
    db: Db,
    matcher: SeriesMatcher,
    client: reqwest::Client,
}

fn media(id: i64, title: &str, genres: &[&str]) -> serde_json::Value {
    json!({ "id": id, "type": "ANIME", "format": "TV", "status": "FINISHED", "episodes": 12, "title": { "romaji": title },
            "genres": genres, "isAdult": false })
}

impl Rig {
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        Self {
            db: db::open(&dir.path().join("enten.db")).await.unwrap(),
            _dir: dir,
            matcher: SeriesMatcher::default(),
            client: reqwest::Client::new(),
        }
    }

    /// Five finished anime: *Seed* (1), which people liked *Tip* (101) and *Other* (102) after, and four more.
    async fn with_five() -> Self {
        let rig = Self::new().await;
        for id in 1..=5 {
            let genres = if id == 1 {
                &["Drama", "Mystery"][..]
            } else {
                &["Sports"]
            };
            let name = if id == 1 {
                "Seed".into()
            } else {
                format!("Done {id}")
            };
            rig.series(id, "anime", &name, genres, "completed").await;
        }
        rig.sql("UPDATE library_items SET score = 9 WHERE series_id = 1")
            .await;
        rig.tips(
            1,
            &[
                (90, media(101, "Tip", &["Drama"])),
                (40, media(102, "Other", &["Comedy"])),
            ],
        )
        .await;
        rig
    }

    async fn sql(&self, sql: &str) {
        let sql = sql.to_string();
        self.db
            .write(Priority::User, move |conn| {
                Box::pin(async move {
                    sqlx::raw_sql(sqlx::AssertSqlSafe(sql))
                        .execute(conn)
                        .await?;
                    Ok(())
                })
            })
            .await
            .unwrap();
    }

    /// In the library. AniList's ID is the same as the one here, and a year has passed since a finished one.
    async fn series(&self, id: i64, mode: &str, title: &str, genres: &[&str], status: &str) {
        let facts = json!({ "genres": genres });
        let done = if status == "completed" {
            (NOW - 365 * DAY).to_string()
        } else {
            "NULL".into()
        };
        self.sql(&format!(
            "INSERT INTO series (id, mode, title_romaji, status, format, total_units, metadata_json, created_at, updated_at) \
               VALUES ({id}, '{mode}', '{title}', 'FINISHED', 'TV', 12, '{facts}', 0, 0); \
             INSERT INTO series_external_ids (series_id, provider, mode, external_id, origin) VALUES ({id}, 'anilist', '{mode}', '{id}', 'provider'); \
             INSERT INTO library_items (series_id, list_status, completed_at, added_at, updated_at) VALUES ({id}, '{status}', {done}, {id}, 0); \
             INSERT INTO relation_nodes (anilist_id, mode, media) VALUES ({id}, '{mode}', '{}');",
            media(id, title, genres),
        ))
        .await;
    }

    async fn tips(&self, id: i64, all: &[(i64, serde_json::Value)]) {
        let all: Vec<_> = all
            .iter()
            .map(|(votes, media)| json!({ "votes": votes, "media": media }))
            .collect();
        self.sql(&format!(
            "UPDATE series SET metadata_json = json_set(metadata_json, '$.tips', json('{}')) WHERE id = {id};",
            json!({ "at": NOW, "recommended": all }),
        ))
        .await;
    }

    /// `to` is the next part of `from`.
    async fn sequel(&self, from: i64, to: serde_json::Value) {
        let id = &to["id"];
        self.sql(&format!(
            "INSERT OR IGNORE INTO relation_nodes (anilist_id, mode, media) VALUES ({id}, 'anime', '{to}'); \
             INSERT INTO relation_edges VALUES ({from}, {id}, 'SEQUEL'), ({id}, {from}, 'PREQUEL');",
        ))
        .await;
    }

    async fn page_with(&self, mode: Mode, wishes: Wishes) -> ForYou {
        get(&self.db, mode, wishes, NOW).await.unwrap().0
    }

    async fn page(&self) -> ForYou {
        self.page_with(Mode::Anime, ALL).await
    }
}

/// Everything the page offers, but not what *Because you finished* is about.
fn picks(page: &ForYou) -> Vec<&Pick> {
    let mut all: Vec<&Pick> = page.tonight.iter().collect();
    all.extend(page.because.iter().flat_map(|one| &one.picks));
    all.extend(page.moods.iter().flat_map(|one| &one.picks));
    all.extend(page.makers.iter().map(|one| &one.next));
    all.extend(&page.again);
    all.extend(&page.plan);
    all
}

fn has(page: &ForYou, title: &str) -> bool {
    picks(page).iter().any(|pick| pick.series.title == title)
}

fn named(pick: &Pick) -> Named {
    Named {
        series_ref: pick.series.series_ref.clone(),
        series_id: pick.series.series_id,
    }
}

#[tokio::test]
async fn with_fewer_than_five_finished_only_the_plan_is_there() {
    let rig = Rig::new().await;
    for id in 1..=4 {
        rig.series(id, "anime", &format!("Done {id}"), &["Drama"], "completed")
            .await;
    }
    rig.series(9, "anime", "Later", &["Drama"], "planning")
        .await;
    rig.tips(1, &[(9, media(101, "Tip", &["Drama"]))]).await;
    let (page, wanted) = get(&rig.db, Mode::Anime, ALL, NOW).await.unwrap();
    assert_eq!((page.finished, page.needed), (4, NEEDED));
    assert_eq!(picks(&page).len(), 1);
    assert_eq!(page.plan[0].reason, Reason::Planned { place: 1 });
    assert!(
        wanted.is_empty(),
        "nothing is asked for a page that says nothing"
    );
}

#[tokio::test]
async fn the_reason_is_what_it_was_ranked_by() {
    let rig = Rig::with_five().await;
    let page = rig.page().await;
    let tonight = page.tonight.unwrap();
    assert_eq!(tonight.series.title, "Tip");
    let title = "Seed".to_string();
    assert_eq!(
        tonight.reason,
        Reason::Liked {
            title: title.clone(),
            votes: 90
        }
    );
    let genres = vec!["Drama".to_string()];
    assert_eq!(tonight.more[0], Reason::Shares { title, genres });
    assert_eq!(tonight.more.last(), Some(&Reason::Length { count: 12 }));

    // Every reason is the one with the most points.
    let facts = gather::read(&rig.db, Mode::Anime, ALL, NOW).await.unwrap();
    let taste = points::Taste::of(&facts);
    for one in &facts.candidates {
        let case = points::case(&facts, &taste, one);
        let most = case
            .parts
            .iter()
            .map(|(points, _)| *points)
            .fold(0.0, f64::max);
        assert_eq!(case.parts[0].0, most);
    }
}

#[tokio::test]
async fn what_goes_on_with_a_finished_one_comes_first() {
    let rig = Rig::with_five().await;
    rig.sequel(1, media(110, "Seed 2", &["Drama"])).await;
    // The third part has to wait until the second is seen, whoever says it is good.
    rig.sequel(110, media(111, "Seed 3", &["Drama"])).await;
    rig.tips(2, &[(500, media(111, "Seed 3", &["Drama"]))])
        .await;
    let page = rig.page().await;
    let tonight = page.tonight.as_ref().unwrap();
    assert_eq!(tonight.series.title, "Seed 2");
    assert_eq!(
        tonight.reason,
        Reason::After {
            title: "Seed".into()
        }
    );
    assert!(!has(&page, "Seed 3"));
}

#[tokio::test]
async fn what_is_known_or_put_away_is_no_pick() {
    let rig = Rig::with_five().await;
    rig.series(101, "anime", "Tip", &["Drama"], "dropped").await;
    rig.series(102, "anime", "Other", &["Comedy"], "current")
        .await;
    rig.sql(
        "INSERT INTO units (id, series_id, kind, number) VALUES (1, 102, 'episode', 1); \
             INSERT INTO progress (unit_id, completed, updated_at) VALUES (1, 1, 0);",
    )
    .await;
    let page = rig.page().await;
    assert!(!has(&page, "Tip") && !has(&page, "Other"));
}

#[tokio::test]
async fn not_interested_leaves_every_shelf_and_comes_back() {
    let rig = Rig::with_five().await;
    rig.series(20, "anime", "Later", &["Drama", "Mystery"], "planning")
        .await;
    for title in ["Tip", "Later", "Seed"] {
        let page = rig.page().await;
        let pick = (*picks(&page)
            .iter()
            .find(|one| one.series.title == title)
            .unwrap())
        .clone();
        set_dismissed(&rig.db, Mode::Anime, &named(&pick), true)
            .await
            .unwrap();
        let page = rig.page().await;
        assert!(!has(&page, title), "{title} is gone");
        assert_eq!(page.dismissed, 1);
        // Undo. It can have got a row in between.
        set_dismissed(&rig.db, Mode::Anime, &named(&pick), false)
            .await
            .unwrap();
        let page = rig.page().await;
        assert!(has(&page, title), "{title} is back");
        assert_eq!(page.dismissed, 0);
    }
}

#[tokio::test]
async fn not_interested_survives_a_restart_and_counts_by_mode() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("enten.db");
    let one = Named {
        series_ref: Some(SeriesRef::new(Provider::Anilist, 101)),
        series_id: None,
    };
    let db = db::open(&path).await.unwrap();
    set_dismissed(&db, Mode::Anime, &one, true).await.unwrap();
    db.reader.close().await;
    drop(db);

    let db = db::open(&path).await.unwrap();
    let count = async |mode| dismissed::Dismissed::read(&db, mode).await.unwrap().count();
    assert_eq!((count(Mode::Anime).await, count(Mode::Manga).await), (1, 0));
    clear_dismissed(&db, Mode::Manga).await.unwrap();
    assert_eq!(count(Mode::Anime).await, 1);
    clear_dismissed(&db, Mode::Anime).await.unwrap();
    assert_eq!(count(Mode::Anime).await, 0);
}

#[tokio::test]
async fn a_series_without_a_name_is_refused() {
    let rig = Rig::new().await;
    let none = Named {
        series_ref: None,
        series_id: None,
    };
    let refused = set_dismissed(&rig.db, Mode::Anime, &none, true).await;
    assert_eq!(refused.unwrap_err().code, "invalid_args");
}

#[tokio::test]
async fn tonight_stays_the_same_when_it_is_planned() {
    let rig = Rig::with_five().await;
    let first = rig.page().await.tonight.unwrap().series.title;
    // Another one becomes far better, and the pick of tonight joins the library.
    rig.sequel(1, media(110, "Seed 2", &["Drama"])).await;
    rig.series(101, "anime", "Tip", &["Drama"], "planning")
        .await;
    let again = rig.page().await.tonight.unwrap();
    assert_eq!(again.series.title, first);
    assert_eq!(again.status.as_deref(), Some("planning"));
    // After that they take turns, a day each.
    let mut seen = std::collections::BTreeSet::new();
    for day in 1..=4 {
        let now = NOW + day * DAY;
        let (page, _) = get(&rig.db, Mode::Anime, ALL, now).await.unwrap();
        seen.insert(page.tonight.unwrap().series.title);
    }
    assert!(seen.contains("Seed 2") && seen.contains("Tip"), "{seen:?}");
}

#[tokio::test]
async fn incognito_and_hidden_series_say_nothing_and_are_never_shown() {
    for away in [
        "UPDATE series SET incognito = 1 WHERE id = 1;",
        "INSERT INTO collections (id, mode, name, position, hidden, created_at) VALUES (1, 'anime', 'x', 0, 1, 0); \
         INSERT INTO collection_items (collection_id, series_id, position) VALUES (1, 1, 0); \
         INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES ('veil', '1', 0);",
    ] {
        let rig = Rig::with_five().await;
        rig.series(6, "anime", "Done 6", &["Sports"], "completed")
            .await;
        rig.tips(6, &[(5, media(1, "Seed", &["Drama"]))]).await;
        rig.sql(away).await;
        let (page, wanted) = get(&rig.db, Mode::Anime, ALL, NOW).await.unwrap();
        assert_eq!(page.finished, 5);
        assert!(!has(&page, "Tip"), "its tips count for nothing");
        assert!(
            !has(&page, "Seed"),
            "and another one's tip does not show it"
        );
        assert!(page.because.iter().all(|one| one.series.title != "Seed"));
        assert!(!wanted.contains(&1), "AniList is not asked about it");
    }
}

#[tokio::test]
async fn adults_only_follows_the_setting_and_modes_never_mix() {
    let rig = Rig::with_five().await;
    let mut adult = media(103, "Adult", &["Drama"]);
    adult["isAdult"] = true.into();
    rig.tips(2, &[(50, adult), (40, media(104, "Fine", &["Sports"]))])
        .await;
    rig.series(50, "manga", "A manga", &["Drama"], "planning")
        .await;
    assert!(!has(&rig.page().await, "Adult"));
    let open = Wishes {
        hide18: false,
        ..ALL
    };
    assert!(has(&rig.page_with(Mode::Anime, open).await, "Adult"));
    assert!(!has(&rig.page().await, "A manga"));
    let manga = rig.page_with(Mode::Manga, ALL).await;
    assert_eq!((manga.finished, picks(&manga).len()), (0, 1));
}

#[tokio::test]
async fn scores_count_only_while_the_user_wants_them_to() {
    let rig = Rig::with_five().await;
    rig.sql("UPDATE library_items SET score = 2 WHERE series_id = 1; UPDATE library_items SET score = 9 WHERE series_id = 2;")
        .await;
    rig.tips(2, &[(5, media(104, "Fine", &["Sports"]))]).await;
    let page = rig.page().await;
    assert_eq!(page.tonight.unwrap().series.title, "Fine");
    assert!(page.again.iter().all(|one| one.series.title != "Seed"));
    assert!(
        page.again
            .iter()
            .any(|one| one.reason == Reason::Score { score: 9.0 })
    );
    let without = Wishes {
        scores: false,
        ..ALL
    };
    let page = rig.page_with(Mode::Anime, without).await;
    assert!(
        page.again
            .iter()
            .all(|one| !matches!(one.reason, Reason::Score { .. }))
    );
}

#[tokio::test]
async fn off_says_nothing() {
    let rig = Rig::with_five().await;
    let off = Wishes { on: false, ..ALL };
    let (page, wanted) = get(&rig.db, Mode::Anime, off, NOW).await.unwrap();
    assert!(!page.on && picks(&page).is_empty() && wanted.is_empty());
}

#[tokio::test]
async fn a_followed_studio_and_a_file_that_is_here_speak_for_one() {
    let rig = Rig::with_five().await;
    rig.series(20, "anime", "Later", &["Music"], "planning")
        .await;
    rig.sql(
        "INSERT INTO people (id, mode, kind, anilist_id, name) VALUES (7, 'anime', 'studio', 70, 'Studio A'); \
         INSERT INTO people_credits (person_id, series_id, role) VALUES (7, 20, 'Studio'), (7, 2, 'Studio'); \
         INSERT INTO people_follows (person_id, followed_at) VALUES (7, 0); \
         INSERT INTO units (id, series_id, kind, number) VALUES (1, 20, 'episode', 1), (2, 20, 'episode', 2); \
         INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES (5, 'x', 1, 0, 20, 1, 0);",
    )
    .await;
    let facts = gather::read(&rig.db, Mode::Anime, ALL, NOW).await.unwrap();
    let later = facts
        .candidates
        .iter()
        .find(|one| one.card.title == "Later")
        .unwrap();
    let case = points::case(&facts, &points::Taste::of(&facts), later);
    let reasons: Vec<&Reason> = case.parts.iter().map(|(_, reason)| reason).collect();
    assert!(matches!(
        reasons[0],
        Reason::Maker {
            followed: true,
            seen: 1,
            ..
        }
    ));
    assert_eq!(
        reasons[1..],
        [&Reason::Here { count: 1 }, &Reason::Planned { place: 1 }]
    );
    let page = rig.page().await;
    let start = page.plan[0].start.as_ref().unwrap();
    assert_eq!(
        (start.file_id, start.kind.as_str(), start.number),
        (5, "episode", 1.0)
    );
    if page.tonight.unwrap().series.title != "Later" {
        assert_eq!(page.makers[0].person_id, Some(7));
    }
}

#[tokio::test]
async fn what_was_finished_this_month_is_not_offered_again() {
    let rig = Rig::with_five().await;
    let soon = NOW - 3 * DAY;
    rig.sql(&format!(
        "UPDATE library_items SET completed_at = {soon} WHERE series_id = 1"
    ))
    .await;
    assert!(
        rig.page()
            .await
            .again
            .iter()
            .all(|one| one.series.title != "Seed")
    );
    // Unless more of it is on the way.
    let mut next = media(110, "Seed 2", &["Drama"]);
    next["status"] = "NOT_YET_RELEASED".into();
    next["startDate"] = json!({ "year": 2027, "month": 4, "day": 3 });
    rig.sequel(1, next).await;
    let page = rig.page().await;
    assert!(matches!(page.again[0].reason, Reason::Coming { .. }));
    assert!(!has(&page, "Seed 2"), "it did not start yet");
}

/// What AniList answers for `ids`: each has one tip, `1000 + id`.
fn answer(ids: std::ops::RangeInclusive<i64>) -> String {
    let all: Vec<_> = ids
        .map(|id| {
            let mut one = media(id, &format!("Done {id}"), &["Sports"]);
            let tip = media(1000 + id, &format!("Tip {id}"), &["Drama"]);
            one["relations"] = json!({ "edges": [] });
            one["recommendations"] =
                json!({ "nodes": [{ "rating": 10, "mediaRecommendation": tip }] });
            one
        })
        .collect();
    json!({ "data": { "Page": { "media": all } } }).to_string()
}

#[tokio::test]
async fn anilist_is_asked_in_batches_once_a_week_and_fifty_a_day() {
    let rig = Rig::new().await;
    for id in 1..=60 {
        rig.series(id, "anime", &format!("Done {id}"), &["Sports"], "completed")
            .await;
    }
    let script = rig.matcher.trackers().script(Provider::Anilist);
    script.answers("recommendations", 200, &answer(1..=60));
    let (_, wanted) = get(&rig.db, Mode::Anime, ALL, NOW).await.unwrap();
    assert_eq!(wanted.len(), 60);
    let told = std::sync::atomic::AtomicUsize::new(0);
    let ask = async || {
        let each = |ids: &[i64]| {
            told.fetch_add(ids.len(), std::sync::atomic::Ordering::Relaxed);
        };
        rig.matcher
            .fill_tips(&rig.db, &rig.client, Mode::Anime, &wanted, each)
            .await
            .unwrap();
        script.asked().len()
    };
    assert_eq!(ask().await, 2);
    assert_eq!(told.load(std::sync::atomic::Ordering::Relaxed), 50);
    // The ten that are left wait for tomorrow.
    assert_eq!(ask().await, 2);
    rig.sql("UPDATE app_state SET value = json_set(value, '$.day', 0) WHERE key = 'foryou.asked'")
        .await;
    assert_eq!(ask().await, 3);
    rig.sql("UPDATE app_state SET value = json_set(value, '$.day', 0) WHERE key = 'foryou.asked'")
        .await;
    assert_eq!(ask().await, 3, "they were all asked about this week");
    let page = rig.page().await;
    assert!(matches!(
        page.tonight.unwrap().reason,
        Reason::Liked { votes: 10, .. }
    ));
}

#[tokio::test]
async fn local_and_another_tracker_ask_nobody() {
    for main in [Main::Local, Main::Mal, Main::Kitsu] {
        let rig = Rig::with_five().await;
        rig.db.set_main(main);
        let (page, wanted) = get(&rig.db, Mode::Anime, ALL, NOW).await.unwrap();
        assert!(page.tonight.is_some(), "what is known already is enough");
        rig.matcher
            .fill_tips(&rig.db, &rig.client, Mode::Anime, &wanted, |_| {})
            .await
            .unwrap();
        for provider in [Provider::Anilist, Provider::Mal, Provider::Kitsu] {
            let asked = rig.matcher.trackers().script(provider).asked();
            assert_eq!(asked, Vec::<String>::new(), "{main:?} asked {provider:?}");
        }
    }
}
