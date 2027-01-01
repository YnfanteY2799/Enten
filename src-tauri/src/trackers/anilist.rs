//! A thin anonymous AniList client for series matching (F2) and Search's genre shelves: GraphQL, throttled, cached for a day.

pub mod people;

use std::collections::HashMap;
use std::sync::LazyLock;
use std::time::Duration;

use regex::Regex;
use serde::Deserialize;
use serde_json::json;

use super::line::Line;
use super::media::{Edges, Media, MediaDetail, MediaFacts, MediaRelation, Season};
use super::{Answers, MetadataProvider, Provider, SeriesRef, Told};
use crate::error::IpcError;
use crate::parse::without_marks;
use crate::series::Form;
use crate::settings::Mode;

const ENDPOINT: &str = "https://graphql.anilist.co";

/// Where AniList has its pictures.
macro_rules! anilist_pictures {
    () => {
        "https://s4.anilist.co/"
    };
}
pub(crate) use anilist_pictures;

/// The manga whose page at AniList a text has the address of. `None` when it has several.
pub fn manga_in(web: &str) -> Option<i64> {
    static ENTRY: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"(?i)\banilist\.co/manga/(\d{1,9})\b").ok());
    let mut ids = ENTRY
        .as_ref()?
        .captures_iter(web)
        .filter_map(|found| found[1].parse::<i64>().ok());
    let first = ids.next().filter(|id| *id > 0)?;
    ids.all(|id| id == first).then_some(first)
}
/// AniList allows 90 requests a minute and drops to 30 when it is under load. One every two seconds stays under both.
const SPACING: Duration = Duration::from_secs(2);

const QUERY: &str = "query ($search: String, $type: MediaType, $perPage: Int) {
  Page(perPage: $perPage) {
    media(search: $search, type: $type, sort: SEARCH_MATCH, isAdult: false) {
      id idMal format status episodes chapters volumes season seasonYear countryOfOrigin
      title { romaji english native }
      synonyms
      coverImage { large color }
      bannerImage
      studios(isMain: true) { nodes { name } }
      nextAiringEpisode { airingAt episode }
      startDate { year month day }
      genres popularity
    }
  }
}";

/// The same, and the novels with that name: the manga of a story often has so many others that they push it out.
const NOVELS: &str = "query ($search: String, $type: MediaType, $perPage: Int) {
  Page(perPage: $perPage) { media(search: $search, type: $type, sort: SEARCH_MATCH, isAdult: false) { ...one } }
  novels: Page(perPage: $perPage) { media(search: $search, type: $type, format: NOVEL, sort: SEARCH_MATCH, isAdult: false) { ...one } }
}
fragment one on Media {
  id idMal format status episodes chapters volumes season seasonYear countryOfOrigin
  title { romaji english native }
  synonyms
  coverImage { large color }
  bannerImage
  studios(isMain: true) { nodes { name } }
  nextAiringEpisode { airingAt episode }
  startDate { year month day }
  genres popularity
}";

/// A genre shelf's length: enough covers to pick from, few enough for one request.
const PER_GENRE: u32 = 6;

/// The fields every query here asks for.
const MEDIA_FIELDS: &str =
    "id idMal format status episodes chapters volumes season seasonYear countryOfOrigin
      title { romaji english native }
      synonyms
      coverImage { large color }
      bannerImage
      studios(isMain: true) { nodes { name } }
      nextAiringEpisode { airingAt episode }
      genres isAdult popularity";

/// What only the Series page needs, on top of [`MEDIA_FIELDS`]. Related series come with their own card.
const DETAIL_FIELDS: &str = "description(asHtml: false) averageScore duration
      streamingEpisodes { title }
      airingSchedule(perPage: 50) { nodes { airingAt episode } }
      staff(sort: RELEVANCE, perPage: 6) { edges { role node { name { full } } } }";

/// The day an entry came out, which orders the parts of a story.
const START_FIELD: &str = "startDate { year month day }";

/// What only the Library's filters need (`super::facts`).
const FACT_FIELDS: &str = "id averageScore duration staff(sort: RELEVANCE, perPage: 6) { edges { role node { name { full } } } }";

/// One request for every genre: one aliased `Page` per genre (`g0`, `g1`…), each its most popular non-adult series.
fn genre_query(genres: &[&str]) -> String {
    let pages: Vec<String> = genres
        .iter()
        .enumerate()
        .map(|(i, genre)| {
            format!(
                "  g{i}: Page(perPage: {PER_GENRE}) {{ media(genre: {}, type: $type, sort: POPULARITY_DESC, isAdult: false) {{ {MEDIA_FIELDS} }} }}",
                serde_json::Value::String((*genre).to_string())
            )
        })
        .collect();
    format!("query ($type: MediaType) {{\n{}\n}}", pages.join("\n"))
}

#[derive(Deserialize)]
struct GenreEnvelope {
    data: Option<HashMap<String, Page>>,
}

/// Each genre with its series, in the order asked, from a `genre_query` answer. A missing page is an empty shelf.
fn parse_genres(body: &str, genres: &[&str]) -> Result<Vec<(String, Vec<Media>)>, IpcError> {
    let envelope: GenreEnvelope = serde_json::from_str(body).map_err(unexpected)?;
    let mut pages = envelope.data.unwrap_or_default();
    Ok(genres
        .iter()
        .enumerate()
        .map(|(i, genre)| {
            let media = pages
                .remove(&format!("g{i}"))
                .map(|page| page.media)
                .unwrap_or_default();
            ((*genre).to_string(), media)
        })
        .collect())
}

/// A season's chart: what people wait for most, and no more than one request brings.
const PER_SEASON: u32 = 50;

/// What starts in a season, the most awaited first. Manga has no seasons on AniList, so it is what starts in those three months.
fn season_body(mode: Mode, season: Season, year: i32) -> serde_json::Value {
    let (args, which) = match mode {
        Mode::Anime => (
            "$season: MediaSeason, $year: Int",
            "season: $season, seasonYear: $year, type: ANIME, format_in: [TV, TV_SHORT, ONA]",
        ),
        Mode::Manga => (
            "$from: FuzzyDateInt, $to: FuzzyDateInt",
            "startDate_greater: $from, startDate_lesser: $to, type: MANGA, format_in: [MANGA]",
        ),
    };
    let month = season.first_month();
    json!({
        "query": format!(
            "query ({args}) {{\n  Page(perPage: {PER_SEASON}) {{ media({which}, sort: POPULARITY_DESC, isAdult: false) {{ {MEDIA_FIELDS}\n      startDate {{ year month day }} endDate {{ year month day }} averageScore trailer {{ id site }} }} }}\n}}"
        ),
        "variables": match mode {
            Mode::Anime => json!({ "season": season.as_str(), "year": year }),
            // 20270100 is January 2027 with no day, and has to be in.
            Mode::Manga => json!({ "from": year * 10_000 + month * 100 - 1, "to": year * 10_000 + (month + 2) * 100 + 32 }),
        },
    })
}

/// An entry and the ones next to it.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct AniStory {
    #[serde(flatten)]
    pub media: Media,
    pub relations: Option<Edges<MediaRelation>>,
}

#[derive(Deserialize)]
struct AnswerEnvelope<T> {
    data: Option<AnswerData<T>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct AnswerData<T> {
    page: Option<AnswerPage<T>>,
}

#[derive(Deserialize)]
struct AnswerPage<T> {
    media: Option<Vec<T>>,
}

/// The entries in an answer with one page, whatever was asked of each.
fn entries<T: serde::de::DeserializeOwned>(text: &str) -> Result<Vec<T>, IpcError> {
    let envelope: AnswerEnvelope<T> = serde_json::from_str(text).map_err(unexpected)?;
    Ok(envelope
        .data
        .and_then(|data| data.page)
        .and_then(|page| page.media)
        .unwrap_or_default())
}

fn detail_of(text: &str) -> Result<Option<MediaDetail>, IpcError> {
    Ok(entries(text)?.into_iter().next())
}

fn unexpected(e: serde_json::Error) -> IpcError {
    IpcError::new(
        "anilist_error",
        format!("AniList sent something unexpected: {e}"),
    )
}

#[derive(Deserialize)]
struct Envelope {
    data: Option<PageData>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PageData {
    page: Option<Page>,
    #[serde(rename = "novels")]
    novels: Option<Page>,
}

#[derive(Deserialize)]
struct Page {
    #[serde(default)]
    media: Vec<Media>,
}

/// The entries in an answer with one page, and after them the novels that were asked for apart.
fn page_of(text: &str) -> Result<Vec<Media>, IpcError> {
    let envelope: Envelope = serde_json::from_str(text).map_err(unexpected)?;
    let Some(PageData { page, novels }) = envelope.data else {
        return Ok(Vec::new());
    };
    let mut media = page.map(|page| page.media).unwrap_or_default();
    for novel in novels.into_iter().flat_map(|page| page.media) {
        if !media.iter().any(|one| one.id == novel.id) {
            media.push(novel);
        }
    }
    Ok(media)
}

pub struct AniList {
    line: Line,
    answers: Answers,
}

impl Default for AniList {
    fn default() -> Self {
        Self {
            line: Line::new(Provider::Anilist, SPACING),
            answers: Answers::default(),
        }
    }
}

impl AniList {
    pub(super) fn line(&self) -> &Line {
        &self.line
    }

    /// Posts one GraphQL body in turn and returns the answer's text.
    async fn post(
        &self,
        client: &reqwest::Client,
        body: serde_json::Value,
    ) -> Result<String, IpcError> {
        let request = client
            .post(ENDPOINT)
            .header(reqwest::header::ACCEPT, "application/json")
            .json(&body);
        self.line.text(request).await
    }

    /// The search of AniList finds nothing for a name with marks on its letters, not even its own `Pokémon Adventures`.
    /// Then it is asked again without them.
    async fn ask(
        &self,
        client: &reqwest::Client,
        form: Form,
        title: &str,
        per_page: usize,
    ) -> Result<Vec<Media>, IpcError> {
        let found = self.ask_as(client, form, title, per_page).await?;
        let plain = without_marks(title);
        if !found.is_empty() || plain == title {
            return Ok(found);
        }
        self.ask_as(client, form, &plain, per_page).await
    }

    async fn ask_as(
        &self,
        client: &reqwest::Client,
        form: Form,
        title: &str,
        per_page: usize,
    ) -> Result<Vec<Media>, IpcError> {
        let query = if form == Form::Novel { NOVELS } else { QUERY };
        let body = json!({ "query": query, "variables": { "search": title, "type": media_type(form.mode()), "perPage": per_page } });
        page_of(&self.post(client, body).await?)
    }

    /// Everything the Series page shows of one entry. `None` when AniList has none with that id.
    async fn whole(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        id: i64,
    ) -> Result<Option<MediaDetail>, IpcError> {
        let query = format!(
            "query ($id: Int, $type: MediaType) {{ Page(perPage: 1) {{ media(id: $id, type: $type) {{ {MEDIA_FIELDS} {START_FIELD} {DETAIL_FIELDS} \
             relations {{ edges {{ relationType(version: 2) node {{ type {MEDIA_FIELDS} {START_FIELD} }} }} }} \
             recommendations(sort: RATING_DESC, perPage: 25) {{ nodes {{ rating mediaRecommendation {{ type {MEDIA_FIELDS} }} }} }} }} }} }}"
        );
        let body = json!({ "query": query, "variables": { "id": id, "type": media_type(mode) } });
        detail_of(&self.post(client, body).await?)
    }

    /// The score, the minutes and the staff of up to fifty entries, in one request. The ones AniList does not have are not in it.
    async fn facts_of(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        ids: &[i64],
    ) -> Result<Vec<MediaFacts>, IpcError> {
        let query = format!(
            "query ($ids: [Int], $type: MediaType) {{ Page(perPage: 50) {{ media(id_in: $ids, type: $type) {{ {FACT_FIELDS} }} }} }}"
        );
        let body = json!({ "query": query, "variables": { "ids": ids, "type": media_type(mode) } });
        entries(&self.post(client, body).await?)
    }

    /// What is next to each of up to fifty entries, in one request. The ones AniList does not have are left out.
    pub async fn relations(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        ids: &[i64],
    ) -> Result<Vec<AniStory>, IpcError> {
        let query = format!(
            "query ($ids: [Int], $type: MediaType) {{ Page(perPage: 50) {{ media(id_in: $ids, type: $type) {{ {MEDIA_FIELDS} {START_FIELD} \
             relations {{ edges {{ relationType(version: 2) node {{ type {MEDIA_FIELDS} {START_FIELD} }} }} }} }} }} }}"
        );
        let body = json!({ "query": query, "variables": { "ids": ids, "type": media_type(mode) } });
        entries(&self.post(client, body).await?)
    }

    /// What people say to try after each of these entries, and what is next to them, in one request. Without anything else of the
    /// entries. The ones AniList does not have are left out.
    pub async fn tips(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        ids: &[i64],
    ) -> Result<Vec<MediaDetail>, IpcError> {
        let query = format!(
            "query ($ids: [Int], $type: MediaType) {{ Page(perPage: 50) {{ media(id_in: $ids, type: $type) {{ {MEDIA_FIELDS} {START_FIELD} \
             relations {{ edges {{ relationType(version: 2) node {{ type {MEDIA_FIELDS} {START_FIELD} }} }} }} \
             recommendations(sort: RATING_DESC, perPage: 25) {{ nodes {{ rating mediaRecommendation {{ type {MEDIA_FIELDS} }} }} }} }} }} }}"
        );
        let body = json!({ "query": query, "variables": { "ids": ids, "type": media_type(mode) } });
        entries(&self.post(client, body).await?)
    }

    /// Up to 50 entries at once, by what `which` names: AniList's IDs or those of MyAnimeList. The ones it does not have are left out.
    async fn those(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        (which, ids): (&str, &[i64]),
    ) -> Result<Vec<Media>, IpcError> {
        let query = format!(
            "query ($ids: [Int], $type: MediaType) {{ Page(perPage: 50) {{ media({which}: $ids, type: $type) {{ {MEDIA_FIELDS} }} }} }}"
        );
        let body = json!({ "query": query, "variables": { "ids": ids, "type": media_type(mode) } });
        page_of(&self.post(client, body).await?)
    }

    /// The most popular series of each genre, in one request.
    async fn by_genre(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        genres: &[&str],
    ) -> Result<Vec<(String, Vec<Media>)>, IpcError> {
        let body =
            json!({ "query": genre_query(genres), "variables": { "type": media_type(mode) } });
        parse_genres(&self.post(client, body).await?, genres)
    }
}

impl MetadataProvider for AniList {
    fn answers(&self) -> &Answers {
        &self.answers
    }

    fn look<'a>(
        &'a self,
        client: &'a reqwest::Client,
        form: Form,
        title: &'a str,
        many: usize,
    ) -> Told<'a, Vec<Media>> {
        Box::pin(self.ask(client, form, title, many))
    }

    fn by_ids<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<Media>> {
        Box::pin(self.those(client, mode, ("id_in", ids)))
    }

    fn by_mal_ids<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<Media>> {
        Box::pin(self.those(client, mode, ("idMal_in", ids)))
    }

    fn id_for<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        other: &'a SeriesRef,
    ) -> Told<'a, Option<i64>> {
        Box::pin(async move {
            let (Provider::Mal, Ok(id)) = (other.provider, other.id.parse()) else {
                return Ok(None);
            };
            let found = self.by_mal_ids(client, mode, &[id]).await?;
            Ok(match &found[..] {
                [one] => Some(one.id),
                _ => None,
            })
        })
    }

    fn detail<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        id: i64,
    ) -> Told<'a, Option<MediaDetail>> {
        Box::pin(self.whole(client, mode, id))
    }

    fn facts<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<MediaFacts>> {
        Box::pin(self.facts_of(client, mode, ids))
    }

    fn by_genre<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        genres: &'a [&'a str],
    ) -> Told<'a, Vec<(String, Vec<Media>)>> {
        Box::pin(Self::by_genre(self, client, mode, genres))
    }

    fn season<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        season: Season,
        year: i32,
    ) -> Told<'a, Vec<Media>> {
        Box::pin(async move { page_of(&self.post(client, season_body(mode, season, year)).await?) })
    }
}

fn media_type(mode: Mode) -> &'static str {
    match mode {
        Mode::Anime => "ANIME",
        Mode::Manga => "MANGA",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn genre_query_asks_one_page_per_genre() {
        let query = genre_query(&["Fantasy", "Sci-Fi"]);
        assert!(query.contains(r#"g0: Page(perPage: 6) { media(genre: "Fantasy", type: $type, sort: POPULARITY_DESC, isAdult: false)"#));
        assert!(query.contains(r#"g1: Page(perPage: 6) { media(genre: "Sci-Fi""#));
        assert!(query.starts_with("query ($type: MediaType) {"));
    }

    #[test]
    fn a_season_is_three_months() {
        let anime = season_body(Mode::Anime, Season::Winter, 2027);
        assert_eq!(
            anime["variables"],
            json!({ "season": "WINTER", "year": 2027 })
        );
        assert!(
            anime["query"]
                .as_str()
                .unwrap()
                .contains("startDate { year month day }")
        );
        let manga = season_body(Mode::Manga, Season::Fall, 2026);
        assert_eq!(
            manga["variables"],
            json!({ "from": 20_260_999, "to": 20_261_232 })
        );
    }

    #[test]
    fn genre_answers_keep_the_order_asked() {
        let raw = r##"{"data":{"g1":{"media":[{"id":2,"title":{"romaji":"B"},"genres":["Drama"]}]},
            "g0":{"media":[{"id":1,"title":{"romaji":"A"},"genres":["Fantasy"]}]}}}"##;
        let shelves = parse_genres(raw, &["Fantasy", "Drama", "Comedy"]).unwrap();
        assert_eq!(shelves.len(), 3);
        assert_eq!((shelves[0].0.as_str(), shelves[0].1[0].id), ("Fantasy", 1));
        assert_eq!((shelves[1].0.as_str(), shelves[1].1[0].id), ("Drama", 2));
        assert!(
            shelves[2].1.is_empty(),
            "a page AniList left out is an empty shelf"
        );
    }

    #[tokio::test]
    async fn genres_come_from_the_cache_when_every_one_is_there() {
        let anilist = AniList::default();
        let media = Media {
            id: 7,
            ..Media::default()
        };
        let genre_key = |genre: &str| format!("\u{0}genre:{genre}");
        let answers = &anilist.answers;
        answers.remember(Mode::Anime, &genre_key("Fantasy"), vec![media.clone()]);
        answers.remember(Mode::Anime, &genre_key("Drama"), vec![]);
        let client = reqwest::Client::new();
        let shelves = (&anilist as &dyn MetadataProvider)
            .genres(&client, Mode::Anime, &["Fantasy", "Drama"])
            .await
            .unwrap();
        assert_eq!(
            shelves,
            vec![
                ("Fantasy".to_string(), vec![media]),
                ("Drama".to_string(), vec![])
            ]
        );
        assert!(
            answers.cached(Mode::Manga, &genre_key("Fantasy")).is_none(),
            "the modes never share a shelf"
        );
        assert!(anilist.line.script.asked().is_empty());
    }

    #[test]
    fn reads_a_page_of_media() {
        let raw = r##"{"data":{"Page":{"media":[{"id":154587,"idMal":52991,"format":"TV","status":"FINISHED","episodes":28,
            "chapters":null,"volumes":null,"season":"FALL","seasonYear":2023,"countryOfOrigin":"JP",
            "title":{"romaji":"Sousou no Frieren","english":"Frieren: Beyond Journey's End","native":"葬送のフリーレン"},
            "synonyms":["Frieren at the Funeral"],"coverImage":{"large":"https://s4.anilist.co/x.jpg","color":"#d6e4a1"},
            "bannerImage":null,"studios":{"nodes":[{"name":"MADHOUSE"}]},"nextAiringEpisode":null,"genres":["Adventure","Drama"]}]}}}"##;
        let envelope: Envelope = serde_json::from_str(raw).unwrap();
        let media = envelope.data.unwrap().page.unwrap().media;
        assert_eq!(media[0].id, 154587);
        assert_eq!(media[0].studios.as_ref().unwrap().nodes[0].name, "MADHOUSE");
        assert_eq!(media[0].titles().count(), 4);
    }

    #[test]
    fn the_novels_come_after_the_page_and_none_twice() {
        let text = r#"{"data":{"Page":{"media":[{"id":1,"format":"MANGA"},{"id":2,"format":"NOVEL"}]},"novels":{"media":[{"id":2,"format":"NOVEL"},{"id":3,"format":"NOVEL"}]}}}"#;
        let ids: Vec<i64> = page_of(text).unwrap().iter().map(|one| one.id).collect();
        assert_eq!(ids, [1, 2, 3]);
        assert_eq!(page_of(r#"{"data":null}"#).unwrap().len(), 0);
    }

    #[test]
    fn reads_the_details_of_a_series() {
        let raw = r##"{"data":{"Page":{"media":[{"id":7,"title":{"romaji":"A"},"genres":[],"isAdult":false,"duration":24,
            "description":"Hello","averageScore":90,"streamingEpisodes":[{"title":"Episode 1 - Start"}],
            "airingSchedule":{"nodes":[{"airingAt":5,"episode":1}]},
            "staff":{"edges":[{"role":"Story & Art","node":{"name":{"full":"Someone"}}}]},
            "relations":{"edges":[{"relationType":"SOURCE","node":{"type":"MANGA","id":8,"title":{"romaji":"B"},"genres":[]}}]},
            "recommendations":{"nodes":[{"rating":5,"mediaRecommendation":{"type":"ANIME","id":9,"title":{"romaji":"C"},"genres":[]}},
                {"rating":2,"mediaRecommendation":null}]}}]}}}"##;
        let found = detail_of(raw).unwrap().unwrap();
        assert_eq!((found.media.id, found.average_score), (7, Some(90)));
        let related = found.relations.unwrap().edges.unwrap().remove(0).unwrap();
        let node = related.node.unwrap();
        assert_eq!((node.media.id, node.kind.as_deref()), (8, Some("MANGA")));
        let next = found.recommendations.unwrap().nodes.unwrap();
        let first = next[0].as_ref().unwrap();
        assert_eq!(first.rating, Some(5));
        assert_eq!(first.media_recommendation.as_ref().unwrap().media.id, 9);
        assert!(next[1].as_ref().unwrap().media_recommendation.is_none());
        assert!(
            detail_of(r#"{"data":{"Page":{"media":[]}}}"#)
                .unwrap()
                .is_none()
        );
    }

    #[test]
    fn reads_the_facts_of_many() {
        let raw = r##"{"data":{"Page":{"media":[{"id":7,"averageScore":90,"duration":24,"staff":{"edges":[]}},
            {"id":8,"averageScore":null,"duration":null,"staff":null}]}}}"##;
        let found: Vec<MediaFacts> = entries(raw).unwrap();
        assert_eq!((found[0].id, found[0].average_score), (7, Some(90)));
        assert_eq!((found[1].id, found[1].average_score), (8, None));
        assert!(
            entries::<MediaFacts>(r#"{"data":null}"#)
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn the_cache_keeps_modes_apart() {
        let anilist = AniList::default();
        anilist.answers.remember(
            Mode::Anime,
            "frieren",
            vec![Media {
                id: 1,
                ..Default::default()
            }],
        );
        assert!(anilist.answers.cached(Mode::Anime, "frieren").is_some());
        assert!(anilist.answers.cached(Mode::Manga, "frieren").is_none());
    }
}
