use serde::{Deserialize, Serialize};

use crate::parse::ParsedRelease;
use crate::settings::Mode;
use crate::sources::{SearchFilters, SearchHit};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HomeBlockType {
    Hero,
    Continue,
    FollowedNew,
    SourceLatest,
    RecentlyDownloaded,
    AiringToday,
    PlanList,
    RecentlyAdded,
    AlmostDone,
    ByGenre,
    BecauseYou,
    CustomFilter,
    #[serde(rename = "tonight_30")]
    Tonight30,
    FollowedWeek,
    FinaleSoon,
    ReadyOffline,
    UnreadVolumes,
    TrackerTrending,
    TrackerSeasonal,
    TrackerList,
}

impl HomeBlockType {
    pub const ALL: [Self; 20] = [
        Self::Hero,
        Self::Continue,
        Self::FollowedNew,
        Self::SourceLatest,
        Self::RecentlyDownloaded,
        Self::AiringToday,
        Self::PlanList,
        Self::RecentlyAdded,
        Self::AlmostDone,
        Self::ByGenre,
        Self::BecauseYou,
        Self::CustomFilter,
        Self::Tonight30,
        Self::FollowedWeek,
        Self::FinaleSoon,
        Self::ReadyOffline,
        Self::UnreadVolumes,
        Self::TrackerTrending,
        Self::TrackerSeasonal,
        Self::TrackerList,
    ];

    /// The text in the database and over IPC.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Hero => "hero",
            Self::Continue => "continue",
            Self::FollowedNew => "followed_new",
            Self::SourceLatest => "source_latest",
            Self::RecentlyDownloaded => "recently_downloaded",
            Self::AiringToday => "airing_today",
            Self::PlanList => "plan_list",
            Self::RecentlyAdded => "recently_added",
            Self::AlmostDone => "almost_done",
            Self::ByGenre => "by_genre",
            Self::BecauseYou => "because_you",
            Self::CustomFilter => "custom_filter",
            Self::Tonight30 => "tonight_30",
            Self::FollowedWeek => "followed_week",
            Self::FinaleSoon => "finale_soon",
            Self::ReadyOffline => "ready_offline",
            Self::UnreadVolumes => "unread_volumes",
            Self::TrackerTrending => "tracker_trending",
            Self::TrackerSeasonal => "tracker_seasonal",
            Self::TrackerList => "tracker_list",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.as_str() == s)
    }

    pub fn is_tracker(self) -> bool {
        matches!(
            self,
            Self::TrackerTrending | Self::TrackerSeasonal | Self::TrackerList
        )
    }

    pub fn default_layout(self) -> HomeLayout {
        match self {
            Self::Hero => HomeLayout::Hero,
            Self::Continue | Self::Tonight30 | Self::UnreadVolumes => HomeLayout::Carousel,
            Self::AlmostDone | Self::FinaleSoon => HomeLayout::List,
            Self::AiringToday => HomeLayout::Timeline,
            _ => HomeLayout::Grid,
        }
    }

    pub fn default_limit(self) -> u32 {
        match self {
            Self::Continue => 3,
            Self::Hero | Self::Tonight30 | Self::FinaleSoon => 4,
            Self::AlmostDone | Self::UnreadVolumes => 5,
            Self::AiringToday => 8,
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
    /// One large, a few small beside it.
    Feature,
    /// Lines of text in two columns.
    Compact,
    /// Down the hours, a heading for each day.
    Timeline,
    /// By place, with large numerals.
    Ranked,
}

/// How a section draws each card: the Library's five styles (F172).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HomeCard {
    Poster,
    Spine,
    Banner,
    Info,
    Minimal,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FilterStatus {
    #[default]
    Any,
    Active,
    Planned,
    Completed,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FilterSort {
    #[default]
    Recent,
    Title,
    Year,
    Progress,
}

/// The rule of a `custom_filter` section. What is left out does not narrow.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct HomeFilter {
    pub status: FilterStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genre: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min_year: Option<i64>,
    pub sort: FilterSort,
    pub unwatched_only: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeBlockConfig {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub layout: HomeLayout,
    /// The one its type has when left out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub card: Option<HomeCard>,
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub genre: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seed_series_id: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filter: Option<HomeFilter>,
}

impl HomeBlockConfig {
    pub fn for_type(kind: HomeBlockType) -> Self {
        Self {
            title: None,
            layout: kind.default_layout(),
            card: None,
            limit: kind.default_limit(),
            source_id: None,
            query: None,
            filters: None,
            list_kind: None,
            provider: None,
            hidden: None,
            genre: None,
            seed_series_id: None,
            filter: None,
        }
    }

    /// The part a cached answer depends on. A new name, layout or place on the page keeps the answer.
    pub fn asks_same_as(&self, other: &Self) -> bool {
        let filters = |config: &Self| serde_json::to_string(&config.filters).unwrap_or_default();
        self.source_id == other.source_id
            && self.query == other.query
            && self.limit == other.limit
            && filters(self) == filters(other)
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

/// Why a card is in its section, as numbers: the page puts them into words, in the user's language.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum HomeNote {
    /// Stopped inside a unit. `minutes` is what is left of it, when its length is known.
    Paused {
        minutes: Option<u32>,
    },
    /// What fits in half an hour.
    Tonight {
        count: u32,
        minutes: u32,
    },
    /// Units to the end of the series.
    Left {
        count: u32,
    },
    /// Units to the end of the season or the volume.
    Finale {
        count: u32,
    },
    /// Unfinished units on disk.
    OnDisk {
        count: u32,
    },
    /// The same, for batches and volumes. Manga counts them in volumes too.
    Unread {
        count: u32,
        volumes: Option<u32>,
    },
    /// Out at `at`.
    Airs {
        unit: Option<f64>,
        at: i64,
    },
    /// Came out at `at`.
    Released {
        unit: f64,
        at: i64,
    },
    Added {
        at: i64,
    },
    Downloaded {
        at: i64,
    },
    /// How long it is, for something not started.
    Length {
        count: u32,
        year: Option<i64>,
    },
    /// The genres it shares with the seed.
    Shares {
        genres: Vec<String>,
    },
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct HomeBlockItem {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub series_id: Option<i64>,
    pub title: String,
    /// The name release groups use, for looking it up in Search.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub romaji: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub native: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub poster: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub banner: Option<String>,
    /// The cover's main colour, `#rrggbb`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// 0 to 1: of the unit in Continue, of the series elsewhere.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub progress: Option<f64>,
    /// Continue: where you stopped.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<HomeUnit>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<HomeNote>,
    /// A finished download.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub torrent_id: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size_bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub safety_badge: Option<String>,
    /// A release a source lists, as Search has it, so Get works the same way.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub release: Option<SearchHit>,
    /// What the release's name says. For `release` and `torrent_id`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parsed: Option<ParsedRelease>,
    /// The same release in each quality it is listed in, the sharpest first. Empty when there is only one.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub versions: Vec<HomeVersion>,
}

/// One quality of a release.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeVersion {
    pub release: SearchHit,
    pub parsed: ParsedRelease,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeBlockPayload {
    pub block_id: String,
    pub stale: bool,
    pub fetched_at: i64,
    pub items: Vec<HomeBlockItem>,
    /// How many match in all, before the section's limit.
    pub total: u32,
    /// What the section is about: the genre, the seed's title or the source's name.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub about: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub empty_reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// What a section holds, before it becomes a payload.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Section {
    pub items: Vec<HomeBlockItem>,
    pub total: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub about: Option<String>,
}

impl Section {
    /// The first `limit` of `items`; `total` remembers how many there were.
    pub fn cut(mut items: Vec<HomeBlockItem>, limit: u32) -> Self {
        let total = u32::try_from(items.len()).unwrap_or(u32::MAX);
        items.truncate(limit as usize);
        Self {
            items,
            total,
            about: None,
        }
    }
}

/// The first cards one section type would show, for the gallery of the section builder.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomePreview {
    #[serde(rename = "type")]
    pub type_: HomeBlockType,
    #[serde(flatten)]
    pub section: Section,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeSeed {
    pub series_id: i64,
    pub title: String,
}

/// Everything the section builder offers besides the layout itself.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeBuilder {
    pub previews: Vec<HomePreview>,
    /// Genres and tags of the library, the most common first.
    pub genres: Vec<String>,
    /// Series *Because you liked* can start from, the best liked first.
    pub seeds: Vec<HomeSeed>,
}
