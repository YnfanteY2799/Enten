//! A thin anonymous AniList client for series matching (F2) and Search's genre shelves: GraphQL, throttled, cached for a day.
//!
//! It takes the sources' HTTP client on every call, so the F100 proxy applies here too.

pub mod people;

use std::collections::HashMap;
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::Form;
use crate::error::IpcError;
use crate::parse::without_marks;
use crate::settings::Mode;

const ENDPOINT: &str = "https://graphql.anilist.co";
/// AniList allows 90 requests a minute and drops to 30 when it is under load. One every two seconds stays under both.
const SPACING: Duration = Duration::from_secs(2);
const TIMEOUT: Duration = Duration::from_secs(8);
/// The build doc's 24 h cache for anonymous lookups.
const CACHE_TTL: Duration = Duration::from_secs(24 * 60 * 60);
const CACHE_MAX: usize = 256;
/// F2 shows the top five candidates.
pub const PER_PAGE: usize = 5;
/// Everything with a name on Search. AniList gives fifty at most, and "gintama" has 27.
const PER_NAME: usize = 50;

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
fn parse_genres(body: &str, genres: &[&str]) -> Result<Vec<(String, Vec<AniMedia>)>, IpcError> {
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
const PER_SEASON: u32 = 30;

/// A date AniList may only know in part.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct AniDate {
    pub year: Option<i32>,
    pub month: Option<u32>,
    pub day: Option<u32>,
}

/// The quarters the anime year is cut in. AniList files a series under the one it starts in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AniSeason {
    Winter,
    Spring,
    Summer,
    Fall,
}

impl AniSeason {
    fn as_str(self) -> &'static str {
        match self {
            Self::Winter => "WINTER",
            Self::Spring => "SPRING",
            Self::Summer => "SUMMER",
            Self::Fall => "FALL",
        }
    }

    fn first_month(self) -> i32 {
        self as i32 * 3 + 1
    }
}

/// What starts in a season, the most awaited first. Manga has no seasons on AniList, so it is what starts in those three months.
fn season_body(mode: Mode, season: AniSeason, year: i32) -> serde_json::Value {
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
            "query ({args}) {{\n  Page(perPage: {PER_SEASON}) {{ media({which}, sort: POPULARITY_DESC, isAdult: false) {{ {MEDIA_FIELDS}\n      startDate {{ year month day }} endDate {{ year month day }} }} }}\n}}"
        ),
        "variables": match mode {
            Mode::Anime => json!({ "season": season.as_str(), "year": year }),
            // 20270100 is January 2027 with no day, and has to be in.
            Mode::Manga => json!({ "from": year * 10_000 + month * 100 - 1, "to": year * 10_000 + (month + 2) * 100 + 32 }),
        },
    })
}

fn genre_key(genre: &str) -> String {
    format!("\u{0}genre:{genre}")
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AniTitle {
    pub romaji: Option<String>,
    pub english: Option<String>,
    pub native: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AniCover {
    pub large: Option<String>,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct AniStudio {
    pub name: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct AniStudios {
    #[serde(default)]
    pub nodes: Vec<AniStudio>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AniAiring {
    /// Unix seconds, as AniList sends it.
    pub airing_at: i64,
    pub episode: i64,
}

/// One AniList media entry, with only the fields Search shows.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AniMedia {
    pub id: i64,
    pub id_mal: Option<i64>,
    pub format: Option<String>,
    pub status: Option<String>,
    pub episodes: Option<i64>,
    pub chapters: Option<i64>,
    pub volumes: Option<i64>,
    pub season: Option<String>,
    pub season_year: Option<i64>,
    pub country_of_origin: Option<String>,
    #[serde(default)]
    pub title: AniTitle,
    #[serde(default)]
    pub synonyms: Vec<String>,
    pub cover_image: Option<AniCover>,
    pub banner_image: Option<String>,
    pub studios: Option<AniStudios>,
    pub next_airing_episode: Option<AniAiring>,
    #[serde(default)]
    pub genres: Vec<String>,
    #[serde(default)]
    pub is_adult: bool,
    /// How many people have it in a list. Two entries can have the same title.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub popularity: Option<i64>,
    /// Only a season's chart, the Series page and the parts of a story ask for this one, and only the first for `end_date`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start_date: Option<AniDate>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end_date: Option<AniDate>,
}

impl AniMedia {
    /// Every title AniList knows, for matching.
    pub fn titles(&self) -> impl Iterator<Item = &str> {
        [&self.title.romaji, &self.title.english, &self.title.native]
            .into_iter()
            .flatten()
            .map(String::as_str)
            .chain(self.synonyms.iter().map(String::as_str))
    }
}

/// What the Series page asks for: the entry, and what [`DETAIL_FIELDS`] adds to it.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AniDetail {
    #[serde(flatten)]
    pub media: AniMedia,
    pub description: Option<String>,
    pub average_score: Option<i64>,
    /// Minutes of one episode.
    pub duration: Option<i64>,
    pub streaming_episodes: Option<Vec<AniStreaming>>,
    pub airing_schedule: Option<AniNodes<AniAiring>>,
    pub staff: Option<AniEdges<AniStaff>>,
    pub relations: Option<AniEdges<AniRelation>>,
    pub recommendations: Option<AniNodes<AniRecommendation>>,
}

/// An entry and the ones next to it.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct AniStory {
    #[serde(flatten)]
    pub media: AniMedia,
    pub relations: Option<AniEdges<AniRelation>>,
}

/// What [`FACT_FIELDS`] brings of one entry.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AniFacts {
    pub id: i64,
    pub average_score: Option<i64>,
    /// Minutes of one episode.
    pub duration: Option<i64>,
    pub staff: Option<AniEdges<AniStaff>>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct AniStreaming {
    /// "Episode 12 - A Real Hero".
    pub title: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AniNodes<T> {
    pub nodes: Option<Vec<Option<T>>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AniEdges<T> {
    pub edges: Option<Vec<Option<T>>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AniStaff {
    pub role: Option<String>,
    pub node: Option<AniPerson>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AniPerson {
    pub name: Option<AniPersonName>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AniPersonName {
    pub full: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AniRelation {
    pub relation_type: Option<String>,
    pub node: Option<AniRelated>,
}

/// What people who liked an entry say to try next.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AniRecommendation {
    /// Votes for it, less the ones against.
    pub rating: Option<i64>,
    /// `None` when AniList took the entry away.
    pub media_recommendation: Option<AniRelated>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AniRelated {
    /// ANIME or MANGA.
    #[serde(rename = "type")]
    pub kind: Option<String>,
    #[serde(flatten)]
    pub media: AniMedia,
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

fn detail_of(text: &str) -> Result<Option<AniDetail>, IpcError> {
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
    media: Vec<AniMedia>,
}

/// The cache key of everything with a name. A NUL never appears in a normalized title, so it cannot meet a search.
fn name_key(key: &str) -> String {
    format!("\u{0}name:{key}")
}

/// The entries in an answer with one page, and after them the novels that were asked for apart.
fn page_of(text: &str) -> Result<Vec<AniMedia>, IpcError> {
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

struct Cached {
    at: Instant,
    media: Vec<AniMedia>,
}

#[derive(Default)]
pub struct AniList {
    next_ok: tokio::sync::Mutex<Option<Instant>>,
    /// Keyed by (is manga, normalized title): the two modes never share an answer.
    cache: Mutex<HashMap<(bool, String), Cached>>,
}

impl AniList {
    /// Cached results for a normalized title, if they are still fresh.
    pub fn cached(&self, mode: Mode, key: &str) -> Option<Vec<AniMedia>> {
        let cache = self.cache.lock();
        cache
            .get(&(mode == Mode::Manga, key.to_string()))
            .filter(|hit| hit.at.elapsed() < CACHE_TTL)
            .map(|hit| hit.media.clone())
    }

    /// Stores results under a normalized title. Also how tests stand in for the network.
    pub fn remember(&self, mode: Mode, key: &str, media: Vec<AniMedia>) {
        let mut cache = self.cache.lock();
        if cache.len() >= CACHE_MAX {
            cache.retain(|_, hit| hit.at.elapsed() < CACHE_TTL);
            if cache.len() >= CACHE_MAX
                && let Some(oldest) = cache
                    .iter()
                    .min_by_key(|(_, hit)| hit.at)
                    .map(|(k, _)| k.clone())
            {
                cache.remove(&oldest);
            }
        }
        cache.insert(
            (mode == Mode::Manga, key.to_string()),
            Cached {
                at: Instant::now(),
                media,
            },
        );
    }

    /// Waits for this client's turn: one request every `SPACING`.
    async fn wait_turn(&self) {
        // Held across the wait, so two lookups queue instead of both firing.
        let mut next = self.next_ok.lock().await;
        if let Some(at) = *next {
            let now = Instant::now();
            if at > now {
                tokio::time::sleep(at - now).await;
            }
        }
        *next = Some(Instant::now() + SPACING);
    }

    /// Posts one GraphQL body in turn and returns the answer's text.
    async fn post(
        &self,
        client: &reqwest::Client,
        body: serde_json::Value,
    ) -> Result<String, IpcError> {
        self.wait_turn().await;
        let response = client
            .post(ENDPOINT)
            .timeout(TIMEOUT)
            .header(reqwest::header::ACCEPT, "application/json")
            .json(&body)
            .send()
            .await
            .map_err(|e| IpcError::new("anilist_unreachable", e.to_string()))?;
        let status = response.status();
        if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
            return Err(IpcError::new(
                "anilist_busy",
                "AniList asked Enten to slow down",
            ));
        }
        if !status.is_success() {
            return Err(IpcError::new(
                "anilist_error",
                format!("AniList answered {status}"),
            ));
        }
        response
            .text()
            .await
            .map_err(|e| IpcError::new("anilist_unreachable", e.to_string()))
    }

    /// Searches AniList for `title`, best match first. `key` is the cache key: the normalized title, as [`Form::key`] has it.
    pub async fn search(
        &self,
        client: &reqwest::Client,
        form: Form,
        key: &str,
        title: &str,
    ) -> Result<Vec<AniMedia>, IpcError> {
        let mode = form.mode();
        if let Some(hit) = self.cached(mode, key) {
            return Ok(hit);
        }
        let media = self.ask(client, form, title, PER_PAGE).await?;
        self.remember(mode, key, media.clone());
        Ok(media)
    }

    /// The search of AniList finds nothing for a name with marks on its letters, not even its own `Pokémon Adventures`.
    /// Then it is asked again without them.
    async fn ask(
        &self,
        client: &reqwest::Client,
        form: Form,
        title: &str,
        per_page: usize,
    ) -> Result<Vec<AniMedia>, IpcError> {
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
    ) -> Result<Vec<AniMedia>, IpcError> {
        let query = if form == Form::Novel { NOVELS } else { QUERY };
        let body = json!({ "query": query, "variables": { "search": title, "type": media_type(form.mode()), "perPage": per_page } });
        page_of(&self.post(client, body).await?)
    }

    /// Everything AniList has with a name, best match first: the seasons, the films and the specials too. When it does not
    /// answer, what [`Self::search`] was told today will do.
    pub async fn named(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        key: &str,
        title: &str,
    ) -> Result<Vec<AniMedia>, IpcError> {
        if let Some(hit) = self.cached(mode, &name_key(key)) {
            return Ok(hit);
        }
        match self.ask(client, mode.into(), title, PER_NAME).await {
            Ok(media) => {
                self.remember_named(mode, key, media.clone());
                Ok(media)
            }
            Err(e) => self.cached(mode, key).ok_or(e),
        }
    }

    /// Stores everything with a name. Its first ones answer [`Self::search`] too, so a release got from there is not asked about again.
    pub fn remember_named(&self, mode: Mode, key: &str, media: Vec<AniMedia>) {
        let first = media.iter().take(PER_PAGE).cloned().collect();
        self.remember(mode, key, first);
        self.remember(mode, &name_key(key), media);
    }

    /// One entry, when today's answers have it.
    pub fn cached_id(&self, mode: Mode, id: i64) -> Option<AniMedia> {
        let cache = self.cache.lock();
        cache
            .iter()
            .filter(|((manga, _), hit)| {
                *manga == (mode == Mode::Manga) && hit.at.elapsed() < CACHE_TTL
            })
            .flat_map(|(_, hit)| &hit.media)
            .find(|media| media.id == id)
            .cloned()
    }

    /// Asks AniList for one entry of `mode`. `None` when it has none with that id.
    pub async fn by_id(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        id: i64,
    ) -> Result<Option<AniMedia>, IpcError> {
        // A page of one: asking for the entry itself answers 404 when there is none.
        let query = format!(
            "query ($id: Int, $type: MediaType) {{ Page(perPage: 1) {{ media(id: $id, type: $type) {{ {MEDIA_FIELDS} }} }} }}"
        );
        let body = json!({ "query": query, "variables": { "id": id, "type": media_type(mode) } });
        let found = page_of(&self.post(client, body).await?)?;
        Ok(found.into_iter().next())
    }

    /// Everything the Series page shows of one entry. `None` when AniList has none with that id.
    pub async fn detail(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        id: i64,
    ) -> Result<Option<AniDetail>, IpcError> {
        let query = format!(
            "query ($id: Int, $type: MediaType) {{ Page(perPage: 1) {{ media(id: $id, type: $type) {{ {MEDIA_FIELDS} {START_FIELD} {DETAIL_FIELDS} \
             relations {{ edges {{ relationType(version: 2) node {{ type {MEDIA_FIELDS} {START_FIELD} }} }} }} \
             recommendations(sort: RATING_DESC, perPage: 25) {{ nodes {{ rating mediaRecommendation {{ type {MEDIA_FIELDS} }} }} }} }} }} }}"
        );
        let body = json!({ "query": query, "variables": { "id": id, "type": media_type(mode) } });
        detail_of(&self.post(client, body).await?)
    }

    /// The score, the minutes and the staff of up to fifty entries, in one request. The ones AniList does not have are not in it.
    pub async fn facts(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        ids: &[i64],
    ) -> Result<Vec<AniFacts>, IpcError> {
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

    /// Up to 50 entries at once. The ones AniList does not have are left out.
    pub async fn by_ids(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        ids: &[i64],
    ) -> Result<Vec<AniMedia>, IpcError> {
        let query = format!(
            "query ($ids: [Int], $type: MediaType) {{ Page(perPage: 50) {{ media(id_in: $ids, type: $type) {{ {MEDIA_FIELDS} }} }} }}"
        );
        let body = json!({ "query": query, "variables": { "ids": ids, "type": media_type(mode) } });
        page_of(&self.post(client, body).await?)
    }

    /// [`Self::by_ids`] for the ids of MyAnimeList.
    pub async fn by_mal_ids(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        ids: &[i64],
    ) -> Result<Vec<AniMedia>, IpcError> {
        let query = format!(
            "query ($ids: [Int], $type: MediaType) {{ Page(perPage: 50) {{ media(idMal_in: $ids, type: $type) {{ {MEDIA_FIELDS} }} }} }}"
        );
        let body = json!({ "query": query, "variables": { "ids": ids, "type": media_type(mode) } });
        page_of(&self.post(client, body).await?)
    }

    /// The most popular series of each genre in `mode`, in the order given. Asked in one request when any genre is not cached; each
    /// genre is then cached on its own, like a title.
    pub async fn by_genre(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        genres: &[&str],
    ) -> Result<Vec<(String, Vec<AniMedia>)>, IpcError> {
        let cached: Option<Vec<(String, Vec<AniMedia>)>> = genres
            .iter()
            .map(|genre| {
                self.cached(mode, &genre_key(genre))
                    .map(|media| ((*genre).to_string(), media))
            })
            .collect();
        if let Some(hit) = cached {
            return Ok(hit);
        }
        let body =
            json!({ "query": genre_query(genres), "variables": { "type": media_type(mode) } });
        let text = self.post(client, body).await?;
        let shelves = parse_genres(&text, genres)?;
        for (genre, media) in &shelves {
            self.remember(mode, &genre_key(genre), media.clone());
        }
        Ok(shelves)
    }

    /// The chart of one season (`season_body`), cached like a title.
    pub async fn season(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        season: AniSeason,
        year: i32,
    ) -> Result<Vec<AniMedia>, IpcError> {
        let key = format!("\u{0}season:{}:{year}", season.as_str());
        if let Some(hit) = self.cached(mode, &key) {
            return Ok(hit);
        }
        let media = page_of(&self.post(client, season_body(mode, season, year)).await?)?;
        self.remember(mode, &key, media.clone());
        Ok(media)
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
        let anime = season_body(Mode::Anime, AniSeason::Winter, 2027);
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
        let manga = season_body(Mode::Manga, AniSeason::Fall, 2026);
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
        let media = AniMedia {
            id: 7,
            ..AniMedia::default()
        };
        anilist.remember(Mode::Anime, &genre_key("Fantasy"), vec![media.clone()]);
        anilist.remember(Mode::Anime, &genre_key("Drama"), vec![]);
        // No network in tests: a miss would fail to reach the endpoint through this client.
        let client = reqwest::Client::builder()
            .proxy(reqwest::Proxy::all("http://127.0.0.1:9").unwrap())
            .build()
            .unwrap();
        let shelves = anilist
            .by_genre(&client, Mode::Anime, &["Fantasy", "Drama"])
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
            anilist.cached(Mode::Manga, &genre_key("Fantasy")).is_none(),
            "the modes never share a shelf"
        );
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
        let found: Vec<AniFacts> = entries(raw).unwrap();
        assert_eq!((found[0].id, found[0].average_score), (7, Some(90)));
        assert_eq!((found[1].id, found[1].average_score), (8, None));
        assert!(entries::<AniFacts>(r#"{"data":null}"#).unwrap().is_empty());
    }

    #[test]
    fn the_cache_keeps_modes_apart() {
        let anilist = AniList::default();
        anilist.remember(
            Mode::Anime,
            "frieren",
            vec![AniMedia {
                id: 1,
                ..Default::default()
            }],
        );
        assert!(anilist.cached(Mode::Anime, "frieren").is_some());
        assert!(anilist.cached(Mode::Manga, "frieren").is_none());
    }
}
