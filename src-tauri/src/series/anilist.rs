//! A thin anonymous AniList client for series matching (F2): one GraphQL search, throttled, cached for a day.
//!
//! It takes the sources' HTTP client on every call, so the F100 proxy applies here too.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::error::IpcError;
use crate::settings::Mode;

const ENDPOINT: &str = "https://graphql.anilist.co";
/// AniList allows 90 requests a minute and drops to 30 when it is under load. One every two seconds stays under both.
const SPACING: Duration = Duration::from_secs(2);
const TIMEOUT: Duration = Duration::from_secs(8);
/// The build doc's 24 h cache for anonymous lookups.
const CACHE_TTL: Duration = Duration::from_secs(24 * 60 * 60);
const CACHE_MAX: usize = 256;
/// F2 shows the top five candidates.
const PER_PAGE: u32 = 5;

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
      genres
    }
  }
}";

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

#[derive(Deserialize)]
struct Envelope {
    data: Option<PageData>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PageData {
    page: Option<Page>,
}

#[derive(Deserialize)]
struct Page {
    #[serde(default)]
    media: Vec<AniMedia>,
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

    /// Searches AniList for `title` in `mode` (ANIME or MANGA), best match first. `key` is the cache key: the normalized title.
    pub async fn search(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        key: &str,
        title: &str,
    ) -> Result<Vec<AniMedia>, IpcError> {
        if let Some(hit) = self.cached(mode, key) {
            return Ok(hit);
        }
        {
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
        let kind = match mode {
            Mode::Anime => "ANIME",
            Mode::Manga => "MANGA",
        };
        let body = json!({ "query": QUERY, "variables": { "search": title, "type": kind, "perPage": PER_PAGE } });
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
        let envelope: Envelope = response.json().await.map_err(|e| {
            IpcError::new(
                "anilist_error",
                format!("AniList sent something unexpected: {e}"),
            )
        })?;
        let media = envelope
            .data
            .and_then(|data| data.page)
            .map(|page| page.media)
            .unwrap_or_default();
        self.remember(mode, key, media.clone());
        Ok(media)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
