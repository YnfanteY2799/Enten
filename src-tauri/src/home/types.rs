use serde::{Deserialize, Serialize};

use crate::settings::Mode;
use crate::sources::SearchFilters;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HomeBlockType {
    Hero,
    Continue,
    FollowedNew,
    SourceLatest,
    RecentlyDownloaded,
    AiringToday,
    TrackerTrending,
    TrackerSeasonal,
    TrackerList,
}

impl HomeBlockType {
    pub fn as_str(self) -> &'static str {
        match self {
            HomeBlockType::Hero => "hero",
            HomeBlockType::Continue => "continue",
            HomeBlockType::FollowedNew => "followed_new",
            HomeBlockType::SourceLatest => "source_latest",
            HomeBlockType::RecentlyDownloaded => "recently_downloaded",
            HomeBlockType::AiringToday => "airing_today",
            HomeBlockType::TrackerTrending => "tracker_trending",
            HomeBlockType::TrackerSeasonal => "tracker_seasonal",
            HomeBlockType::TrackerList => "tracker_list",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "hero" => Some(HomeBlockType::Hero),
            "continue" => Some(HomeBlockType::Continue),
            "followed_new" => Some(HomeBlockType::FollowedNew),
            "source_latest" => Some(HomeBlockType::SourceLatest),
            "recently_downloaded" => Some(HomeBlockType::RecentlyDownloaded),
            "airing_today" => Some(HomeBlockType::AiringToday),
            "tracker_trending" => Some(HomeBlockType::TrackerTrending),
            "tracker_seasonal" => Some(HomeBlockType::TrackerSeasonal),
            "tracker_list" => Some(HomeBlockType::TrackerList),
            _ => None,
        }
    }

    pub fn is_tracker(self) -> bool {
        matches!(
            self,
            HomeBlockType::TrackerTrending
                | HomeBlockType::TrackerSeasonal
                | HomeBlockType::TrackerList
        )
    }

    pub fn default_layout(self) -> HomeLayout {
        match self {
            HomeBlockType::Hero => HomeLayout::Hero,
            HomeBlockType::Continue => HomeLayout::Carousel,
            HomeBlockType::AiringToday => HomeLayout::List,
            _ => HomeLayout::Grid,
        }
    }

    pub fn default_limit(self) -> u32 {
        match self {
            HomeBlockType::Hero => 4,
            HomeBlockType::Continue => 3,
            HomeBlockType::AiringToday => 8,
            _ => 6,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HomeLayout {
    Hero,
    Carousel,
    Grid,
    List,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeBlockConfig {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub layout: HomeLayout,
    pub limit: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub query: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filters: Option<SearchFilters>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub list_kind: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub provider: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hidden: Option<bool>,
}

impl HomeBlockConfig {
    pub fn for_type(kind: HomeBlockType) -> Self {
        Self {
            title: None,
            layout: kind.default_layout(),
            limit: kind.default_limit(),
            source_id: None,
            query: None,
            filters: None,
            list_kind: None,
            provider: None,
            hidden: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeBlock {
    pub id: String,
    pub mode: Mode,
    pub position: i64,
    #[serde(rename = "type")]
    pub type_: HomeBlockType,
    pub config: HomeBlockConfig,
}

/// The episode, chapter, volume or special a card is about.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HomeUnit {
    /// `units.kind`.
    pub kind: String,
    pub number: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeBlockItem {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub series_id: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_id: Option<String>,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub poster: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub magnet: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub infohash: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub safety_badge: Option<String>,
    /// Continue: where you stopped.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit: Option<HomeUnit>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeBlockPayload {
    pub block_id: String,
    pub stale: bool,
    pub fetched_at: i64,
    pub items: Vec<HomeBlockItem>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub empty_reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Raw cache row payload stored as JSON (same shape as `HomeBlockPayload` minus blockId).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CachedPayload {
    pub items: Vec<HomeBlockItem>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub empty_reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}
