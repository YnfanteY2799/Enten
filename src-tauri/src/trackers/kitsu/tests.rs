//! What Kitsu really answered on 31 Dec 2026, trimmed to a few entries.

use super::*;
use crate::trackers::media::MediaAiring;

const ANIME: &str = include_str!("../fixtures/kitsu_search_anime.json");
const MANGA: &str = include_str!("../fixtures/kitsu_search_manga.json");
const AIRING: &str = include_str!("../fixtures/kitsu_airing.json");
const SEASON: &str = include_str!("../fixtures/kitsu_season.json");
const BY_MAL: &str = include_str!("../fixtures/kitsu_mal.json");
const BY_ANILIST: &str = include_str!("../fixtures/kitsu_anilist.json");

fn kitsu(to: &str, body: &str) -> (Kitsu, reqwest::Client) {
    let kitsu = Kitsu::default();
    kitsu.line.script.answers(to, 200, body);
    (kitsu, reqwest::Client::new())
}

fn ids(found: &[Media]) -> Vec<i64> {
    found.iter().map(|one| one.id).collect()
}

#[tokio::test]
async fn a_search_answers_in_the_words_of_the_app() {
    let (kitsu, client) = kitsu("/anime?", ANIME);
    let found = kitsu
        .look(&client, Form::Anime, "frieren & co", 5)
        .await
        .unwrap();
    assert_eq!(ids(&found), [46474, 49240, 50629]);
    let frieren = &found[0];
    assert_eq!(frieren.series_ref(), SeriesRef::new(Provider::Kitsu, 46474));
    assert_eq!(
        (frieren.id_mal, frieren.id_anilist),
        (Some(52991), Some(154587))
    );
    assert_eq!(frieren.title.romaji.as_deref(), Some("Sousou no Frieren"));
    assert_eq!(
        frieren.title.english.as_deref(),
        Some("Frieren: Beyond Journey’s End")
    );
    assert_eq!(frieren.title.native.as_deref(), Some("葬送のフリーレン"));
    assert_eq!(frieren.synonyms, ["Frieren at the Funeral"]);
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
    assert_eq!(
        frieren.genres,
        ["Adventure", "Drama", "Fantasy", "Slice of Life"]
    );
    let cover = frieren
        .cover_image
        .as_ref()
        .unwrap()
        .large
        .as_deref()
        .unwrap();
    assert!(cover.starts_with(PICTURES), "{cover}");
    // Nobody is told more than what was typed, and it is written as an address has to be.
    let asked = kitsu.line.script.asked();
    assert_eq!(asked.len(), 1);
    assert!(asked[0].contains("frieren+%26+co"), "{}", asked[0]);
}

#[tokio::test]
async fn a_link_with_words_leads_to_its_entry() {
    let (kitsu, client) = kitsu("/anime?", ANIME);
    let found = kitsu.by_slug(&client, Mode::Anime, "sousou-no-frieren");
    assert_eq!(found.await.unwrap().map(|one| one.id), Some(46474));
    let asked = kitsu.line.script.asked();
    assert!(
        asked[0].contains("slug%5D=sousou-no-frieren"),
        "{}",
        asked[0]
    );
}

#[tokio::test]
async fn manga_and_novels_are_told_apart() {
    let (kitsu, client) = kitsu("/manga?", MANGA);
    let found = kitsu
        .look(&client, Form::Novel, "chainsaw man", 5)
        .await
        .unwrap();
    let forms: Vec<_> = found
        .iter()
        .map(|one| one.format.as_deref().unwrap())
        .collect();
    assert_eq!(
        forms,
        ["MANGA", "MANGA", "MANGA", "NOVEL"],
        "and none twice"
    );
    let first = &found[0];
    assert_eq!(first.title.romaji.as_deref(), Some("Chainsaw Man"));
    assert_eq!((first.season_year, first.id_mal), (None, Some(116778)));
    assert_eq!(first.start_date.and_then(|date| date.year), Some(2018));
    assert_eq!(kitsu.line.script.asked().len(), 2);
}

#[tokio::test]
async fn a_long_show_says_when_and_never_which() {
    let (kitsu, client) = kitsu("filter%5Bid%5D=12", AIRING);
    let found = kitsu
        .detail(&client, Mode::Anime, 12)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(
        (found.average_score, found.media.id_mal),
        (Some(84), Some(21))
    );
    assert_eq!(found.media.status.as_deref(), Some("RELEASING"));
    // 3 January 2027 is past one day, and then nothing is said.
    let known = |next: &MediaAiring| next.episode.is_none();
    assert!(found.media.next_airing_episode.as_ref().is_none_or(known));
    assert!(found.relations.is_none() && found.recommendations.is_none());
}

#[tokio::test]
async fn a_season_is_for_anime() {
    let (kitsu, client) = kitsu("filter%5BseasonYear%5D=2027", SEASON);
    let found = kitsu
        .season(&client, Mode::Anime, Season::Winter, 2027)
        .await
        .unwrap();
    assert_eq!(found.len(), 4);
    assert!(found.iter().all(|one| one.season_year == Some(2027)));
    let manga = kitsu
        .season(&client, Mode::Manga, Season::Winter, 2027)
        .await
        .unwrap();
    assert!(manga.is_empty());
    assert_eq!(
        kitsu.line.script.asked().len(),
        1,
        "it has none for manga, and is not asked"
    );
}

#[tokio::test]
async fn it_knows_what_others_call_an_entry() {
    let (kitsu, client) = kitsu("externalSite%5D=anilist%2Fmanga", BY_ANILIST);
    kitsu
        .line
        .script
        .answers("externalSite%5D=myanimelist%2Fanime", 200, BY_MAL);
    let mal = kitsu
        .mapped(&client, Mode::Anime, Provider::Mal, &[52991, 21])
        .await
        .unwrap();
    assert_eq!(mal, [12, 46474]);
    let manga = SeriesRef::anilist(105778);
    assert_eq!(
        kitsu.id_for(&client, Mode::Manga, &manga).await.unwrap(),
        Some(54139)
    );
}

#[tokio::test]
async fn what_goes_wrong_has_a_name() {
    let client = reqwest::Client::new();
    for (status, body, code) in [
        (
            400,
            r#"{"errors":[{"title":"Filter not allowed"}]}"#,
            "kitsu_error",
        ),
        (429, "", "kitsu_busy"),
        (200, "<html>", "kitsu_error"),
    ] {
        let kitsu = Kitsu::default();
        kitsu.line.script.answers("/anime?", status, body);
        let e = kitsu.look(&client, Form::Anime, "x", 5).await.unwrap_err();
        assert_eq!(e.code, code, "{status}");
    }
    let e = Kitsu::default()
        .look(&client, Form::Anime, "x", 5)
        .await
        .unwrap_err();
    assert_eq!(e.code, "kitsu_unreachable");
    let (kitsu, client) = kitsu("/anime?", r#"{"data":[]}"#);
    assert!(
        kitsu
            .detail(&client, Mode::Anime, 9)
            .await
            .unwrap()
            .is_none()
    );
}
