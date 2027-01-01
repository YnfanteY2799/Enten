//! The wire shapes of `docs/reference/trackers-rules.md` §11.

use serde::{Deserialize, Serialize};

use crate::series::SeriesCard;
use crate::settings::Mode;
use crate::trackers::SeriesRef;

/// Good from a trusted uploader, whoever made it.
pub const TRUSTED: &str = "*trusted";
/// Good from anybody.
pub const ANY: &str = "*any";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FollowRule {
    pub series_id: i64,
    /// Off: it rests.
    pub enabled: bool,
    /// Names beside the titles of the series, which always count.
    #[serde(default)]
    pub names: Vec<String>,
    /// Empty: every source that may be used automatically.
    #[serde(default)]
    pub source_ids: Vec<String>,
    #[serde(default)]
    pub backup_source_ids: Vec<String>,
    /// `None`: from now on, and nothing was looked at yet.
    #[serde(default)]
    pub start_from: Option<f64>,
    /// `None`: as the mode says.
    #[serde(default)]
    pub prefs: Option<ReleasePrefs>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupWait {
    pub name: String,
    #[serde(default)]
    pub after_min: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Audio {
    Any,
    Dual,
    Jp,
}

impl Audio {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Any => "any",
            Self::Dual => "dual",
            Self::Jp => "jp",
        }
    }

    pub fn of(text: &str) -> Option<Self> {
        [Self::Any, Self::Dual, Self::Jp]
            .into_iter()
            .find(|one| one.as_str() == text)
    }
}

/// Whole seasons.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Batches {
    Never,
    WhenBehind,
    PreferFinished,
}

impl Batches {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Never => "never",
            Self::WhenBehind => "when_behind",
            Self::PreferFinished => "prefer_finished",
        }
    }

    pub fn of(text: &str) -> Option<Self> {
        [Self::Never, Self::WhenBehind, Self::PreferFinished]
            .into_iter()
            .find(|one| one.as_str() == text)
    }
}

/// What a release has to be. A field that is `None`, or a list that is empty, follows the defaults of the mode.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleasePrefs {
    pub mode: Mode,
    pub series_id: Option<i64>,
    #[serde(default)]
    pub groups: Vec<GroupWait>,
    pub resolution: Option<String>,
    pub codec_include: Option<String>,
    pub codec_exclude: Option<String>,
    pub audio: Option<Audio>,
    pub sub_lang: Option<String>,
    #[serde(default)]
    pub words_in: Vec<String>,
    #[serde(default)]
    pub words_out: Vec<String>,
    pub min_seeders: Option<i64>,
    pub trusted_only: Option<bool>,
    pub batches: Option<Batches>,
    pub upgrade_v2: bool,
    pub upgrade_group: bool,
    pub upgrade_bd: bool,
    pub upgrade_window_h: i64,
    pub prefer_volumes: Option<bool>,
}

impl ReleasePrefs {
    pub fn plain(mode: Mode) -> Self {
        Self {
            mode,
            series_id: None,
            groups: Vec::new(),
            resolution: None,
            codec_include: None,
            codec_exclude: None,
            audio: None,
            sub_lang: None,
            words_in: Vec::new(),
            words_out: Vec::new(),
            min_seeders: None,
            trusted_only: None,
            batches: None,
            upgrade_v2: true,
            upgrade_group: true,
            upgrade_bd: false,
            upgrade_window_h: 6,
            prefer_volumes: None,
        }
    }

    /// These, with what they leave open filled from the defaults of the mode. The switches for better versions are the
    /// ones of the series once it has a row of its own.
    pub fn over(self, base: &Self) -> Self {
        let list = |own: Vec<String>, base: &[String]| {
            if own.is_empty() { base.to_vec() } else { own }
        };
        Self {
            groups: if self.groups.is_empty() {
                base.groups.clone()
            } else {
                self.groups
            },
            resolution: self.resolution.or_else(|| base.resolution.clone()),
            codec_include: self.codec_include.or_else(|| base.codec_include.clone()),
            codec_exclude: self.codec_exclude.or_else(|| base.codec_exclude.clone()),
            audio: self.audio.or(base.audio),
            sub_lang: self.sub_lang.or_else(|| base.sub_lang.clone()),
            words_in: list(self.words_in, &base.words_in),
            words_out: list(self.words_out, &base.words_out),
            min_seeders: self.min_seeders.or(base.min_seeders),
            trusted_only: self.trusted_only.or(base.trusted_only),
            batches: self.batches.or(base.batches),
            prefer_volumes: self.prefer_volumes.or(base.prefer_volumes),
            ..self
        }
    }
}

/// Why Enten fetched something by itself (`torrents.picked_by`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Origin {
    Rule,
    Group,
    Prefetch,
}

impl Origin {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Rule => "rule",
            Self::Group => "group",
            Self::Prefetch => "prefetch",
        }
    }

    pub fn of(text: &str) -> Option<Self> {
        [Self::Rule, Self::Group, Self::Prefetch]
            .into_iter()
            .find(|one| one.as_str() == text)
    }
}

/// What asked for a download that nobody asked for by hand.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PickedBy {
    pub origin: Origin,
    pub rule_id: Option<i64>,
}

/// A group whose releases are shown, and fetched where the user said so (F25).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FollowedGroup {
    pub id: i64,
    pub mode: Mode,
    pub name: String,
    pub download: bool,
    /// Counts only with `download`.
    pub new_series: bool,
    /// Its newest release of the last two weeks.
    pub last_drop_at: Option<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Decision {
    Seen,
    Grab,
    Skip,
    Upgrade,
    Wait,
    Ask,
    Hold,
}

impl Decision {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Seen => "seen",
            Self::Grab => "grab",
            Self::Skip => "skip",
            Self::Upgrade => "upgrade",
            Self::Wait => "wait",
            Self::Ask => "ask",
            Self::Hold => "hold",
        }
    }

    pub fn of(text: &str) -> Self {
        [
            Self::Seen,
            Self::Grab,
            Self::Upgrade,
            Self::Wait,
            Self::Ask,
            Self::Hold,
        ]
        .into_iter()
        .find(|one| one.as_str() == text)
        .unwrap_or(Self::Skip)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct UnitName {
    pub kind: String,
    pub number: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuleDecision {
    /// `None` in a dry run: nothing was written down.
    pub id: Option<i64>,
    pub origin: Origin,
    pub series_id: Option<i64>,
    pub unit: Option<UnitName>,
    pub title: String,
    pub group: Option<String>,
    pub source_id: Option<String>,
    pub decision: Decision,
    /// A code. The words are in `locales/`.
    pub reason: String,
    /// With `wait`: when this one is good enough.
    pub until: Option<i64>,
    pub published_at: Option<i64>,
    pub at: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct NextUnit {
    pub kind: String,
    /// `None`: the tracker knows when, and not which one.
    pub number: Option<f64>,
    pub at: i64,
    /// Worked out, and said by nobody.
    pub about: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuleRow {
    pub series: SeriesCard,
    pub rule: FollowRule,
    pub next: Option<NextUnit>,
    pub last: Option<RuleDecision>,
    pub on_backup: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Started {
    pub started: bool,
}

/// `enten:rules`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct RulesEvent {
    pub mode: Mode,
    pub state: &'static str,
    pub queued: usize,
    pub waiting: usize,
}

/// Which series the calendar is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CalendarList {
    Mine,
    Plan,
    /// With the series of the season that are not the user's.
    All,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum UnitState {
    Expected,
    /// It is out, and the rule has not taken a release of it yet.
    Waiting,
    Downloading,
    Ready,
}

#[derive(Debug, Clone, Serialize)]
pub struct CalendarItem {
    pub series: SeriesCard,
    pub next: NextUnit,
    pub state: UnitState,
    /// By a rule that is on.
    pub followed: bool,
}

/// What the sources of the user had of a series.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeriesFound {
    pub series_id: i64,
    /// Episodes, or chapters. Each once.
    pub numbers: Vec<f64>,
}

/// How long after the broadcast a group has an episode out.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupDelay {
    pub name: String,
    pub median_min: i64,
    /// In minutes, at most 8, the newest last.
    pub last: Vec<i64>,
    /// The series it was seen with.
    pub series_ids: Vec<i64>,
}

/// What the user said of a series of a coming season.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Pick {
    Keep,
    Maybe,
    Skip,
}

impl Pick {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Keep => "keep",
            Self::Maybe => "maybe",
            Self::Skip => "skip",
        }
    }

    pub fn of(text: &str) -> Option<Self> {
        [Self::Keep, Self::Maybe, Self::Skip]
            .into_iter()
            .find(|one| one.as_str() == text)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonPick {
    pub series_ref: SeriesRef,
    pub pick: Pick,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
#[allow(clippy::large_enum_variant)]
pub enum RadarItem {
    Expected {
        item: CalendarItem,
    },
    Out {
        decision: RuleDecision,
        series: Option<SeriesCard>,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FollowingOverview {
    /// The first one that did not come yet.
    pub next: Option<CalendarItem>,
    /// Monday to Sunday.
    pub week: Vec<CalendarItem>,
    /// What came out since the user said they saw everything.
    pub fresh: Vec<RadarItem>,
    pub waiting: Vec<RuleDecision>,
    pub last_look_at: Option<i64>,
    pub next_look_at: Option<i64>,
}
