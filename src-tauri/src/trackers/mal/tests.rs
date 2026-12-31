//! The answers are made after what MyAnimeList documents: without a client ID it gives no real one. The refusal is a real one.

use super::*;

const ANIME: &str = include_str!("../fixtures/mal_search_anime.json");
const MANGA: &str = include_str!("../fixtures/mal_manga.json");
const REFUSED: &str = r#"{"message":"","error":"forbidden"}"#;

fn mal(to: &str, status: u16, body: &str) -> (Mal, reqwest::Client) {
    let mal = Mal::default();
    mal.use_own(Some("0a1b".into()));
    mal.line.script.answers(to, status, body);
    (mal, reqwest::Client::new())
}

#[tokio::test]
async fn a_search_answers_in_the_words_of_the_app() {
    let (mal, client) = mal("/v2/anime?q=", 200, ANIME);
    let found = mal.look(&client, Form::Anime, "frieren", 5).await.unwrap();
    assert_eq!(found.len(), 2, "18+ is left out");
    let frieren = &found[0];
    assert_eq!(frieren.series_ref(), SeriesRef::new(Provider::Mal, 52991));
    assert_eq!(frieren.id_mal, Some(52991));
    assert_eq!(frieren.titles().count(), 4);
    assert_eq!(
        (frieren.format.as_deref(), frieren.status.as_deref()),
        (Some("TV"), Some("FINISHED"))
    );
    assert_eq!(
        (frieren.season.as_deref(), frieren.season_year),
        (Some("FALL"), Some(2023))
    );
    assert_eq!(
        (frieren.episodes, frieren.next_airing_episode.as_ref()),
        (Some(28), None)
    );
    assert_eq!(frieren.genres, ["Adventure", "Fantasy"]);
    assert_eq!(frieren.studios.as_ref().unwrap().nodes[0].name, "Madhouse");
    let cover = frieren
        .cover_image
        .as_ref()
        .unwrap()
        .large
        .as_deref()
        .unwrap();
    assert!(
        PICTURES.iter().any(|from| cover.starts_with(from)),
        "{cover}"
    );
    let bare = &found[1];
    assert_eq!(
        (bare.episodes, bare.format.as_deref(), bare.season_year),
        (None, None, None)
    );
    assert_eq!(
        bare.start_date.map(|date| (date.year, date.month)),
        Some((Some(2030), None))
    );
    // The ID goes in a header, so it is in no address.
    let asked = mal.line.script.asked();
    assert!(asked.len() == 1 && !asked[0].contains("0a1b"), "{asked:?}");
    assert!(
        mal.look(&client, Form::Anime, "86", 5)
            .await
            .unwrap()
            .is_empty()
    );
    assert_eq!(mal.line.script.asked().len(), 1, "it takes three letters");
}

#[tokio::test]
async fn a_manga_has_its_authors() {
    let (mal, client) = mal("/v2/manga/126287?", 200, MANGA);
    let found = mal
        .detail(&client, Mode::Manga, 126287)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(
        (found.average_score, found.media.chapters),
        (Some(89), None),
        "0 is not known"
    );
    assert_eq!(
        (found.media.status.as_deref(), found.media.season_year),
        (Some("HIATUS"), None)
    );
    assert_eq!(found.media.title.english, None);
    let staff = found.staff.unwrap().edges.unwrap();
    let names: Vec<_> = staff
        .into_iter()
        .flatten()
        .map(|one| {
            (
                one.role.unwrap(),
                one.node.unwrap().name.unwrap().full.unwrap(),
            )
        })
        .collect();
    assert_eq!(
        names,
        [
            ("Story".into(), "Kanehito Yamada".to_string()),
            ("Art".into(), "Abe".into())
        ]
    );
    mal.line
        .script
        .answers("/v2/manga/9?", 404, r#"{"error":"not_found"}"#);
    assert!(mal.detail(&client, Mode::Manga, 9).await.unwrap().is_none());
}

#[tokio::test]
async fn seasons_and_genres_come_from_its_lists() {
    let (mal, client) = mal("/anime/season/2023/fall?", 200, ANIME);
    let season = mal
        .season(&client, Mode::Anime, Season::Fall, 2023)
        .await
        .unwrap();
    assert_eq!(season.len(), 1);
    assert!(
        mal.season(&client, Mode::Manga, Season::Fall, 2023)
            .await
            .unwrap()
            .is_empty()
    );
    mal.line
        .script
        .answers("ranking_type=bypopularity", 200, ANIME);
    let shelves = mal
        .by_genre(&client, Mode::Anime, &["Fantasy", "Drama"])
        .await
        .unwrap();
    assert_eq!((shelves[0].1.len(), shelves[1].1.len()), (1, 0));
    assert_eq!(mal.line.script.asked().len(), 2);
}

#[tokio::test]
async fn a_refused_id_is_not_sent_again_and_another_one_is() {
    let (mal, client) = mal("/v2/anime?q=", 403, REFUSED);
    for _ in 0..3 {
        let e = mal
            .look(&client, Form::Anime, "frieren", 5)
            .await
            .unwrap_err();
        assert_eq!(e.code, "mal_refused");
        assert!(!e.message.contains("0a1b"));
    }
    assert!(mal.is_refused());
    assert_eq!(mal.line.script.asked().len(), 1);
    mal.use_own(Some("2c3d".into()));
    mal.line.script.answers("/v2/anime?q=", 200, ANIME);
    assert!(mal.look(&client, Form::Anime, "frieren", 5).await.is_ok());
}

#[tokio::test]
async fn without_an_id_nobody_is_asked() {
    let mal = Mal::default();
    assert_eq!(mal.client(), None);
    let client = reqwest::Client::new();
    let e = mal
        .look(&client, Form::Anime, "frieren", 5)
        .await
        .unwrap_err();
    assert_eq!(e.code, "mal_no_client_id");
    assert!(mal.line.script.asked().is_empty());
}
