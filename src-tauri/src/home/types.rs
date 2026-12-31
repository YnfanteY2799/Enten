use serde::{Deserialize, Serialize};

use crate::parse::ParsedRelease;
use crate::settings::Mode;
use crate::sources::{SearchFilters, SearchHit};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HomeBlockType {
    Hero,
    Continue,
    PlayQueue,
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
    // Widgets: one small card each, instead of a row of items.
    WidgetClock,
    WidgetSearch,
    WidgetDownloads,
    WidgetStorage,
    WidgetNext,
    WidgetNumbers,
    WidgetPick,
    WidgetNote,
    WidgetTodo,
    WidgetMissing,
    WidgetAdd,
    WidgetCleanup,
    WidgetDays,
    WidgetSeason,
}

impl HomeBlockType {
    pub const ALL: [Self; 35] = [
        Self::Hero,
        Self::Continue,
        Self::PlayQueue,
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
        Self::WidgetClock,
        Self::WidgetSearch,
        Self::WidgetDownloads,
        Self::WidgetStorage,
        Self::WidgetNext,
        Self::WidgetNumbers,
        Self::WidgetPick,
        Self::WidgetTodo,
        Self::WidgetMissing,
        Self::WidgetAdd,
        Self::WidgetCleanup,
        Self::WidgetDays,
        Self::WidgetSeason,
        Self::WidgetNote,
    ];

    /// The text in the database and over IPC.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Hero => "hero",
            Self::Continue => "continue",
            Self::PlayQueue => "play_queue",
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
            Self::WidgetClock => "widget_clock",
            Self::WidgetSearch => "widget_search",
            Self::WidgetDownloads => "widget_downloads",
            Self::WidgetStorage => "widget_storage",
            Self::WidgetNext => "widget_next",
            Self::WidgetNumbers => "widget_numbers",
            Self::WidgetPick => "widget_pick",
            Self::WidgetNote => "widget_note",
            Self::WidgetTodo => "widget_todo",
            Self::WidgetMissing => "widget_missing",
            Self::WidgetAdd => "widget_add",
            Self::WidgetCleanup => "widget_cleanup",
            Self::WidgetDays => "widget_days",
            Self::WidgetSeason => "widget_season",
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

    pub fn is_widget(self) -> bool {
        matches!(
            self,
            Self::WidgetClock
                | Self::WidgetSearch
                | Self::WidgetDownloads
                | Self::WidgetStorage
                | Self::WidgetNext
                | Self::WidgetNumbers
                | Self::WidgetPick
                | Self::WidgetNote
                | Self::WidgetTodo
                | Self::WidgetMissing
                | Self::WidgetAdd
                | Self::WidgetCleanup
                | Self::WidgetDays
                | Self::WidgetSeason
        )
    }

    pub fn default_layout(self) -> HomeLayout {
        match self {
            Self::Hero => HomeLayout::Hero,
            _ if self.is_widget() => HomeLayout::Widget,
            Self::Continue | Self::Tonight30 | Self::UnreadVolumes => HomeLayout::Carousel,
            Self::AlmostDone | Self::FinaleSoon | Self::PlayQueue => HomeLayout::List,
            Self::AiringToday => HomeLayout::Timeline,
            _ => HomeLayout::Grid,
        }
    }

    pub fn default_limit(self) -> u32 {
        match self {
            Self::Continue | Self::WidgetNext => 3,
            Self::Hero | Self::Tonight30 | Self::FinaleSoon | Self::WidgetMissing => 4,
            Self::AlmostDone | Self::UnreadVolumes | Self::PlayQueue => 5,
            Self::AiringToday => 8,
            Self::WidgetPick => 24,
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
    /// A column for each of seven days.
    Week,
    /// One at a time, the next ones fanned out behind it.
    Deck,
    /// Covers edge to edge.
    Mosaic,
    /// The only one a widget has.
    Widget,
}

/// How much of a row a section takes. Neighbours that fit share one. Left out, a section takes all of it and a widget a third.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HomeWidth {
    Full,
    TwoThirds,
    Half,
    Third,
}

/// How a section's items come in when it is first seen. Left out, each layout has its own.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HomeEntrance {
    Rise,
    Drop,
    Slide,
    /// From the middle outward.
    Ripple,
    /// From a hand at the left, each a little turned.
    Deal,
    /// On a hinge at its left edge.
    Turn,
    Fade,
    None,
}

/// How a section draws each card: the Library's five styles (F172), and Home's own.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HomeCard {
    Poster,
    Spine,
    Banner,
    Info,
    Minimal,
    /// A cover in its paper band, with the name on the band.
    Obi,
    /// A postage stamp: a perforated edge, and the date as its postmark.
    Stamp,
    /// An instant photo, with the name on its white border.
    Photo,
    // The ones that move.
    /// Leans toward the pointer.
    Tilt,
    /// Turns over to its facts.
    Flip,
    /// Opens like a book.
    Book,
    /// Ink rises over the cover, as high as you are far.
    Tide,
    /// A wide picture that pans slowly.
    Drift,
    /// Light runs over it, as over foil.
    Foil,
    /// Slides apart like paper doors.
    Shoji,
    /// What the season lets fall comes down over it.
    Season,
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
    /// The one its layout has when left out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub entrance: Option<HomeEntrance>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<HomeWidth>,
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
    /// The words of a note widget.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

impl HomeBlockConfig {
    pub fn for_type(kind: HomeBlockType) -> Self {
        Self {
            title: None,
            layout: kind.default_layout(),
            card: None,
            entrance: None,
            width: None,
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
            note: None,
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
    /// *Play queue*: how long it is, when that is known, and whether it is on this computer.
    Queued {
        minutes: Option<u32>,
        here: bool,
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
    /// Out at `at`. `about`: that is worked out, not said by anyone.
    Airs {
        unit: Option<f64>,
        at: i64,
        about: bool,
    },
    /// *Daily calendar*: out at `at`. `expected` when only the rhythm of the series says so, `here` when it is on this computer.
    OnAir {
        unit: Option<f64>,
        at: i64,
        expected: bool,
        here: bool,
    },
    /// *Daily calendar*: how many landed on this computer that day, the last at `at`. `unit` when it is one.
    Arrived {
        count: u32,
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
    /// Out, after the last one you saw, and not on this computer. `units` names the first few.
    Missing {
        count: u32,
        units: Vec<u32>,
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
    pub unit_id: Option<i64>,
    /// Continue: the file to go on with. None when it is not on this computer.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_id: Option<i64>,
    /// Continue: the picture it was left at (F160), as a `data:` URL.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub frame: Option<String>,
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
    /// Only for *Library in numbers*.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub numbers: Option<HomeNumbers>,
    /// What the section is about: the genre, the seed's title or the source's name.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub about: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub empty_reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// One mode's library, counted.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeNumbers {
    pub series: u32,
    /// Series on the completed list.
    pub finished: u32,
    /// Episodes or chapters watched or read.
    pub done: u32,
    /// Episodes or chapters with a file.
    pub on_disk: u32,
    pub bytes: u64,
}

/// What a section holds, before it becomes a payload.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Section {
    pub items: Vec<HomeBlockItem>,
    pub total: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub about: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub numbers: Option<HomeNumbers>,
}

impl Section {
    /// The first `limit` of `items`; `total` remembers how many there were.
    pub fn cut(mut items: Vec<HomeBlockItem>, limit: u32) -> Self {
        let total = u32::try_from(items.len()).unwrap_or(u32::MAX);
        items.truncate(limit as usize);
        Self {
            items,
            total,
            ..Self::default()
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
