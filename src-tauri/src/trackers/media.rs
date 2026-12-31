//! A series as a tracker tells of it, whichever that is. The names of the fields are AniList's, whose answers read straight into
//! these, and `relation_nodes.media` keeps them like that.

use serde::{Deserialize, Serialize};

use super::{Provider, SeriesRef};

/// A date that may only be known in part.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct PartialDate {
    pub year: Option<i32>,
    pub month: Option<u32>,
    pub day: Option<u32>,
}

/// The quarters the anime year is cut in. AniList files a series under the one it starts in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Season {
    Winter,
    Spring,
    Summer,
    Fall,
}

impl Season {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Winter => "WINTER",
            Self::Spring => "SPRING",
            Self::Summer => "SUMMER",
            Self::Fall => "FALL",
        }
    }

    pub fn first_month(self) -> i32 {
        self as i32 * 3 + 1
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaTitle {
    pub romaji: Option<String>,
    pub english: Option<String>,
    pub native: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaCover {
    pub large: Option<String>,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct MediaStudio {
    pub name: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct MediaStudios {
    #[serde(default)]
    pub nodes: Vec<MediaStudio>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaAiring {
    /// Unix seconds.
    pub airing_at: i64,
    pub episode: i64,
}

/// One entry, with only the fields Search shows.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Media {
    /// Whose entry it is. AniList's answers do not say, and neither does what was kept before there were others.
    #[serde(default)]
    pub provider: Provider,
    /// The ID at that tracker.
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
    pub title: MediaTitle,
    #[serde(default)]
    pub synonyms: Vec<String>,
    pub cover_image: Option<MediaCover>,
    pub banner_image: Option<String>,
    pub studios: Option<MediaStudios>,
    pub next_airing_episode: Option<MediaAiring>,
    #[serde(default)]
    pub genres: Vec<String>,
    #[serde(default)]
    pub is_adult: bool,
    /// How many people have it in a list. Two entries can have the same title.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub popularity: Option<i64>,
    /// Only a season's chart, the Series page and the parts of a story ask for this one, and only the first for `end_date`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start_date: Option<PartialDate>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end_date: Option<PartialDate>,
}

impl Media {
    pub fn series_ref(&self) -> SeriesRef {
        SeriesRef::new(self.provider, self.id)
    }

    /// Every title the tracker knows, for matching.
    pub fn titles(&self) -> impl Iterator<Item = &str> {
        [&self.title.romaji, &self.title.english, &self.title.native]
            .into_iter()
            .flatten()
            .map(String::as_str)
            .chain(self.synonyms.iter().map(String::as_str))
    }
}
