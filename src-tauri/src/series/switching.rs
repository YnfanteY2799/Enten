//! Another main tracker: what is asked, whom, and which series it is then.

use super::*;
use crate::db;
use crate::trackers::media::MediaTitle;

const KITSU: &str = include_str!("../trackers/fixtures/kitsu_search_anime.json");
const BY_MAL: &str = include_str!("../trackers/fixtures/kitsu_mal.json");

struct Rig {
    _dir: tempfile::TempDir,
    db: Db,
    matcher: SeriesMatcher,
    client: reqwest::Client,
}

impl Rig {
    /// Frieren, as AniList told about it, in the library.
    async fn new(id_mal: Option<i64>) -> (Self, i64) {
        let dir = tempfile::tempdir().unwrap();
        let rig = Self {
            db: db::open(&dir.path().join("enten.db")).await.unwrap(),
            _dir: dir,
            matcher: SeriesMatcher::default(),
            client: reqwest::Client::new(),
        };
        let media = Media {
            id: 154587,
            id_mal,
            title: MediaTitle {
                romaji: Some("Sousou no Frieren".into()),
                english: Some("Frieren: Beyond Journey's End".into()),
                native: None,
            },
            format: Some("TV".into()),
            season_year: Some(2023),
            ..Media::default()
        };
        let id = rig
            .matcher
            .store(&rig.db, Mode::Anime, media)
            .await
            .unwrap();
        rig.run("INSERT INTO library_items (series_id, added_at, updated_at) SELECT id, 0, 0 FROM series").await;
        (rig, id)
    }

    async fn run(&self, sql: &'static str) {
        self.db
            .execute(Priority::User, sqlx::query(sql))
            .await
            .unwrap();
    }

    fn kitsu(&self) -> &crate::trackers::Script {
        self.matcher.trackers().script(Provider::Kitsu)
    }

    async fn kitsu_id(&self, series: i64) -> Option<(String, String)> {
        sqlx::query_as("SELECT external_id, origin FROM series_external_ids WHERE series_id = ?1 AND provider = 'kitsu'")
            .bind(series)
            .fetch_optional(&self.db.reader)
            .await
            .unwrap()
    }

    async fn series(&self) -> i64 {
        sqlx::query_scalar("SELECT COUNT(*) FROM series")
            .fetch_one(&self.db.reader)
            .await
            .unwrap()
    }

    fn anilist_was_not_asked(&self) {
        assert_eq!(
            self.matcher.trackers().script(Provider::Anilist).asked(),
            Vec::<String>::new()
        );
    }
}

#[tokio::test]
async fn a_new_file_joins_the_series_that_is_there() {
    // By the ID Kitsu knows MyAnimeList has, and by the one it knows AniList has.
    for mal in [Some(52991), None] {
        let (rig, id) = Rig::new(mal).await;
        rig.db.set_main(Main::Kitsu);
        rig.kitsu().answers("/anime?", 200, KITSU);
        let found = rig.matcher.resolve(
            &rig.db,
            &rig.client,
            Mode::Anime,
            "[A] Sousou no Frieren - 05.mkv",
        );
        assert_eq!(found.await.unwrap(), Some(id));
        assert_eq!(rig.series().await, 1);
        assert_eq!(rig.kitsu_id(id).await.unwrap().0, "46474");
        rig.anilist_was_not_asked();
    }
}

#[tokio::test]
async fn a_series_is_recognised_when_it_is_opened() {
    let (rig, id) = Rig::new(Some(52991)).await;
    rig.db.set_main(Main::Kitsu);
    rig.kitsu().answers("/mappings?", 200, r#"{"data":[]}"#);
    rig.kitsu().answers(
        "myanimelist%2Fanime&filter%5BexternalId%5D=52991",
        200,
        BY_MAL,
    );
    rig.kitsu().answers("/anime?", 200, KITSU);
    // The recorded answer is for two IDs, and it is asked for one: then nobody can say which.
    rig.matcher
        .refresh(&rig.db, &rig.client, Mode::Anime, id)
        .await
        .unwrap();
    assert_eq!(
        rig.kitsu_id(id).await,
        Some(("46474".into(), "title".into()))
    );
    let (from, detail): (String, String) =
        sqlx::query_as("SELECT metadata_from, json_extract(metadata_json, '$.detail.from') FROM series WHERE id = ?1")
            .bind(id)
            .fetch_one(&rig.db.reader)
            .await
            .unwrap();
    assert_eq!((from.as_str(), detail.as_str()), ("kitsu", "kitsu"));
    rig.anilist_was_not_asked();
}

#[tokio::test]
async fn one_it_does_not_have_keeps_its_facts_and_is_not_looked_for_all_the_time() {
    let (rig, id) = Rig::new(None).await;
    rig.db.set_main(Main::Kitsu);
    rig.kitsu().answers("", 200, r#"{"data":[]}"#);
    rig.matcher
        .refresh(&rig.db, &rig.client, Mode::Anime, id)
        .await
        .unwrap();
    let (from, unknown): (String, String) = sqlx::query_as(
        "SELECT metadata_from, json_extract(metadata_json, '$.unknown') FROM series WHERE id = ?1",
    )
    .bind(id)
    .fetch_one(&rig.db.reader)
    .await
    .unwrap();
    assert_eq!(from, "anilist");
    let unknown: Unknown = serde_json::from_str(&unknown).unwrap();
    assert!(unknown.holds(Provider::Kitsu, now_ms()) && !unknown.holds(Provider::Mal, now_ms()));
    assert!(!unknown.holds(Provider::Kitsu, now_ms() + 25 * 60 * 60 * 1000));
    assert_eq!(rig.kitsu_id(id).await, None);
}

#[tokio::test]
async fn a_series_made_from_files_becomes_the_entry_with_its_name() {
    let (rig, _) = Rig::new(None).await;
    rig.run("DELETE FROM series").await;
    rig.db.set_main(Main::Local);
    let name = "[A] Sousou no Frieren - 05.mkv";
    let made = rig
        .matcher
        .resolve(&rig.db, &rig.client, Mode::Anime, name)
        .await
        .unwrap();
    assert_eq!(rig.matcher.trackers().asked(), Vec::<String>::new());
    rig.db.set_main(Main::Kitsu);
    rig.kitsu().answers("/anime?", 200, KITSU);
    let found = rig
        .matcher
        .resolve(&rig.db, &rig.client, Mode::Anime, name)
        .await
        .unwrap();
    assert_eq!((found, rig.series().await), (made, 1));
}

/// Everything that can lead to a tracker, once, with *Local*.
#[tokio::test]
async fn local_asks_nobody() {
    let (rig, id) = Rig::new(Some(52991)).await;
    let (db, client, matcher) = (&rig.db, &rig.client, &rig.matcher);
    db.set_main(Main::Local);
    for mode in [Mode::Anime, Mode::Manga] {
        matcher
            .resolve(db, client, mode, "[A] Something new - 01.mkv")
            .await
            .unwrap();
        matcher.find(db, client, mode, "frieren").await.unwrap();
        matcher.store_mal(db, client, mode, &[1, 2]).await.unwrap();
        matcher
            .complete_told(db, client, mode, |_| {})
            .await
            .unwrap();
        matcher.fill_facts(db, client, mode, |_| {}).await.unwrap();
        assert!(
            matcher
                .season(db, client, mode, Season::Winter, 2027)
                .await
                .unwrap()
                .is_empty()
        );
        let shelves = matcher.by_genre(db, client, mode).await.unwrap();
        assert!(shelves.iter().all(|shelf| shelf.series.is_empty()));
    }
    matcher.refresh(db, client, Mode::Anime, id).await.unwrap();
    let other = matcher
        .adopt(db, Some(client), Mode::Anime, &SeriesRef::anilist(5))
        .await;
    assert_eq!(other.unwrap_err().code, "tracker_unavailable");
    assert_eq!(matcher.trackers().asked(), Vec::<String>::new());
}
