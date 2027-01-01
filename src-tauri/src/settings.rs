use std::num::NonZeroU32;
use std::path::{Path, PathBuf};
use std::process;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;

use crate::clock;
use crate::error::IpcError;
use crate::trackers::Main;

/// Typed `settings.json`. `deny_unknown_fields` enforces `additionalProperties: false` from `settings.schema.json`.
/// Sections we do not type yet are kept as JSON objects so round-trips do not drop them.
/// ponytail: serde checks types, enums and unknown keys. Range checks: `maxActive >= 1`,
/// `storage.reserveGb` 5–500, `power.throttlePct` 5–90, `downloads.stalledAfterMin` 5–720,
/// `sources.timeout` 2–30, `sources.rate` 1–10.
/// Ceiling: no other pattern checks. Upgrade path: a JSON Schema validator crate.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    pub schema: u32,
    pub setup_done: bool,
    pub mode: Mode,
    pub theme: Theme,
    pub sidebar: Sidebar,
    pub locale: String,
    pub folders: Folders,
    pub safety: Safety,
    pub downloads: Downloads,
    #[serde(default)]
    pub bandwidth: Map<String, Value>,
    #[serde(default)]
    pub network: Network,
    #[serde(default)]
    pub power: Power,
    #[serde(default)]
    pub storage: Storage,
    #[serde(default)]
    pub direct_sources: DirectSources,
    #[serde(default)]
    pub desktop: Desktop,
    #[serde(default)]
    pub player: Map<String, Value>,
    #[serde(default)]
    pub reader: Map<String, Value>,
    #[serde(default)]
    pub notifications: Map<String, Value>,
    pub updates: Updates,
    pub nsfw_sources: bool,
    #[serde(default)]
    pub accessibility: Map<String, Value>,
    #[serde(default)]
    pub calendar: Map<String, Value>,
    #[serde(default)]
    pub catchup: Map<String, Value>,
    #[serde(default)]
    pub compatibility: Map<String, Value>,
    #[serde(default)]
    pub filing: Map<String, Value>,
    /// F27 / F76: `skip`.
    #[serde(default)]
    pub filler: Map<String, Value>,
    #[serde(default)]
    pub image_search: Map<String, Value>,
    #[serde(default)]
    pub intake: Map<String, Value>,
    #[serde(default)]
    pub journal: Map<String, Value>,
    #[serde(default)]
    pub party: Map<String, Value>,
    #[serde(default)]
    pub prefetch: Map<String, Value>,
    #[serde(default)]
    pub profiles: Map<String, Value>,
    #[serde(default)]
    pub recommendations: Map<String, Value>,
    #[serde(default)]
    pub remote: Map<String, Value>,
    #[serde(default)]
    pub security: Map<String, Value>,
    #[serde(default)]
    pub source_audit: Map<String, Value>,
    #[serde(default)]
    pub spoilers: Map<String, Value>,
    #[serde(default)]
    pub stats: Map<String, Value>,
    /// The Library page (F114, F154, F155, F167, F172). Only the UI reads them.
    #[serde(default)]
    pub library: LibraryView,
    /// The Home page (F160, F161) and its design. Only the UI reads them.
    #[serde(default)]
    pub home: HomeView,
    /// The Search page (F67, F70, F168). Only the UI reads them.
    #[serde(default)]
    pub search: SearchView,
    /// F116 / F159.
    #[serde(default)]
    pub following: Map<String, Value>,
    /// F157 / F159.
    #[serde(default)]
    pub favorites: Map<String, Value>,
    /// F83–F86: the Sources page gear sheet.
    #[serde(default)]
    pub sources: SourcesSettings,
    /// Who tells Enten about series.
    #[serde(default)]
    pub trackers: TrackersSettings,
    /// RC-19 interface prefs: `undoSeconds` (F170). Only the UI reads them.
    #[serde(default)]
    pub ui: Map<String, Value>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Anime,
    Manga,
}

impl Mode {
    /// The text in the database, in `settings.json` and over IPC.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Anime => "anime",
            Self::Manga => "manga",
        }
    }

    /// The other way round. Anything but `manga` is anime: the tables allow no third value.
    pub fn from_label(label: &str) -> Self {
        if label == "manga" {
            Self::Manga
        } else {
            Self::Anime
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Theme {
    pub base: ThemeBase,
    pub palette: Palette,
    /// F112 (D-59) — whether the UI draws blur at all. Only the UI reads it.
    #[serde(default)]
    pub blur_effects: BlurEffects,
    /// F113 / F159 — blur strength when blur effects are on.
    #[serde(default)]
    pub blur_level: BlurLevel,
}

/// F112 (D-59): `auto` is on for Windows and macOS and off on Linux, where blur can be slow on some GPUs.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum BlurEffects {
    #[default]
    Auto,
    On,
    Off,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum BlurLevel {
    Small,
    Medium,
    #[default]
    High,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ThemeBase {
    Light,
    Dark,
    System,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Palette {
    Shu,
    Ai,
    Matcha,
    Sakura,
    Kinzumi,
    Jazz,
    JazzNight,
    Tokyo,
    TokyoJazz,
    TokyoNight,
    TokyoJazzNight,
    Frieren,
    FrierenNight,
    Journey,
    JourneyNight,
    Akira,
    AkiraNight,
    Enten,
    Magatsumi,
    Tobimune,
    Koyoi,
    Kuregumo,
    Mumei,
    MumeiNight,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Sidebar {
    Expanded,
    Collapsed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Folders {
    pub anime: String,
    pub manga: String,
    /// Read and watched like the main ones (D-88).
    #[serde(default)]
    pub more: MoreFolders,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct MoreFolders {
    pub anime: Vec<String>,
    pub manga: Vec<String>,
}

impl Folders {
    /// The main folder of a mode: new series are filed there.
    pub fn main(&self, mode: Mode) -> &str {
        match mode {
            Mode::Anime => &self.anime,
            Mode::Manga => &self.manga,
        }
    }

    pub fn more(&self, mode: Mode) -> &[String] {
        match mode {
            Mode::Anime => &self.more.anime,
            Mode::Manga => &self.more.manga,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Safety {
    pub level: SafetyLevel,
    pub scan_enabled: bool,
    pub blocklist_urls: Vec<String>,
    /// Finished downloads get the mark of Windows for what comes from the internet (F121).
    #[serde(default = "default_true")]
    pub mark_of_the_web: bool,
    /// What failed is remembered, and compared with what is new (F121).
    #[serde(default = "default_true")]
    pub hash_list: bool,
}

impl Safety {
    /// For what Enten fetches by itself: nobody looked at the names first, so it is never less careful than *Balanced*,
    /// and what was held back before does not come again (D-115).
    pub fn unattended(&self) -> Self {
        Self {
            level: match self.level {
                SafetyLevel::Off => SafetyLevel::Balanced,
                level => level,
            },
            hash_list: true,
            ..self.clone()
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SafetyLevel {
    Strict,
    Balanced,
    Off,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Downloads {
    pub max_active: NonZeroU32,
    pub seed_ratio: f64,
    pub seed_hours: f64,
    pub port: Option<u16>,
    pub upnp: bool,
    pub bind_interface: Option<String>,
    pub limit_down_kbps: Option<i64>,
    pub limit_up_kbps: Option<i64>,
    #[serde(default)]
    pub kill_switch: bool,
    #[serde(default = "default_true")]
    pub guard_auto_resume: bool,
    #[serde(default = "default_true")]
    pub guard_block_start: bool,
    /// Keep sharing a torrent from the library once it is filed (D-76).
    #[serde(default)]
    pub share_when_done: bool,
    #[serde(default)]
    pub seed_action: SeedAction,
    #[serde(default = "default_true")]
    pub seed_private: bool,
    /// Minutes at 0 seeders with no progress before a download counts as stalled (F95).
    #[serde(default = "default_stalled_after")]
    pub stalled_after_min: u32,
    #[serde(default)]
    pub stalled_action: StalledAction,
    /// Splits the Downloads list by series (F166). Only the UI reads it.
    #[serde(default = "default_true")]
    pub group_by_series: bool,
    /// Boost what's next (F166): the earliest episode or chapter of each series gets its slot first.
    #[serde(default = "default_true")]
    pub auto_priority_next: bool,
    /// The order waiting downloads start in, per mode (F82).
    #[serde(default)]
    pub queue_order: QueueOrders,
    /// DHT and local peer discovery (F82). Off finds peers through trackers only.
    #[serde(default = "default_true")]
    pub dht: bool,
    /// Peers one torrent connects to at most (F82), 10–500. librqbit's `peer_limit`.
    #[serde(default = "default_max_peers")]
    pub max_peers: u32,
    /// The detail sheet offers a speed limit for one download (F82). Only the UI reads it.
    #[serde(default = "default_true")]
    pub per_transfer_limits: bool,
    /// Which link Search's Get starts from when a release has both. Only the UI reads it.
    #[serde(default)]
    pub get_from: GetFrom,
    /// What a rule finds is fetched at once. Off: it waits for the user (M09).
    #[serde(default = "default_true")]
    pub auto_grab: bool,
}

impl Downloads {
    /// The adapter transfers are bound to. An empty name in the settings means none.
    pub fn bound_interface(&self) -> Option<&str> {
        self.bind_interface
            .as_deref()
            .filter(|name| !name.is_empty())
    }

    /// The VPN guard needs its switch and an adapter to watch.
    pub fn guard_enabled(&self) -> bool {
        self.kill_switch && self.bound_interface().is_some()
    }
}

/// Search's Get: a `.torrent` file carries its trackers and file list, so it starts at once;
/// a magnet waits for peers to send the file list. Either one falls back to the other.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum GetFrom {
    #[default]
    TorrentFile,
    Magnet,
}

fn default_max_peers() -> u32 {
    80
}

/// How the waiting part of the line is sorted (F82).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum QueueOrder {
    /// The user's own order ("Mine"): where they dragged things, or where they were added.
    #[default]
    Manual,
    /// Last added first.
    Newest,
    /// Least to download first.
    Smallest,
}

/// One queue order per mode. A plain `"newest"` (the schema's first form) sets both.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct QueueOrders {
    pub anime: QueueOrder,
    pub manga: QueueOrder,
}

impl QueueOrders {
    pub fn of(self, mode: Mode) -> QueueOrder {
        match mode {
            Mode::Anime => self.anime,
            Mode::Manga => self.manga,
        }
    }
}

impl<'de> Deserialize<'de> for QueueOrders {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct Each {
            #[serde(default)]
            anime: QueueOrder,
            #[serde(default)]
            manga: QueueOrder,
        }
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Raw {
            Both(QueueOrder),
            Each(Each),
        }
        Ok(match Raw::deserialize(deserializer)? {
            Raw::Both(order) => Self {
                anime: order,
                manga: order,
            },
            Raw::Each(each) => Self {
                anime: each.anime,
                manga: each.manga,
            },
        })
    }
}

fn default_stalled_after() -> u32 {
    30
}

/// What to do once a download has been stalled for `stalled_after_min`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum StalledAction {
    #[default]
    Offer,
    Auto,
    Off,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum SeedAction {
    #[default]
    Pause,
    Remove,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[derive(Default)]
pub struct Network {
    #[serde(default)]
    pub proxy: ProxySettings,
    #[serde(default)]
    pub blocklists: BlocklistsSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProxySettings {
    #[serde(default)]
    pub kind: ProxyKind,
    #[serde(default)]
    pub host: String,
    #[serde(default = "default_proxy_port")]
    pub port: u16,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default = "default_true")]
    pub peers: bool,
    #[serde(default = "default_true")]
    pub trackers: bool,
    #[serde(default = "default_true")]
    pub sources: bool,
    #[serde(default = "default_true")]
    pub remote_dns: bool,
    #[serde(default = "default_true")]
    pub fail_closed: bool,
}

fn default_proxy_port() -> u16 {
    1080
}

impl Default for ProxySettings {
    fn default() -> Self {
        Self {
            kind: ProxyKind::None,
            host: String::new(),
            port: default_proxy_port(),
            username: None,
            peers: true,
            trackers: true,
            sources: true,
            remote_dns: true,
            fail_closed: true,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ProxyKind {
    #[default]
    None,
    Socks5,
    Http,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BlocklistsSettings {
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub lists: Vec<BlocklistEntry>,
    #[serde(default = "default_refresh_days")]
    pub refresh_days: u32,
}

fn default_refresh_days() -> u32 {
    7
}

impl Default for BlocklistsSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            lists: Vec::new(),
            refresh_days: default_refresh_days(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BlocklistEntry {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    pub src: String,
    pub kind: BlocklistSourceKind,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BlocklistSourceKind {
    Url,
    File,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Power {
    #[serde(default = "default_on_battery")]
    pub on_battery: PowerAction,
    #[serde(default = "default_on_metered")]
    pub on_metered: PowerAction,
    #[serde(default = "default_throttle_pct")]
    pub throttle_pct: u8,
    #[serde(default = "default_true")]
    pub resume_on_power: bool,
}

fn default_on_battery() -> PowerAction {
    PowerAction::Throttle
}

fn default_on_metered() -> PowerAction {
    PowerAction::Pause
}

fn default_throttle_pct() -> u8 {
    30
}

impl Default for Power {
    fn default() -> Self {
        Self {
            on_battery: default_on_battery(),
            on_metered: default_on_metered(),
            throttle_pct: default_throttle_pct(),
            resume_on_power: true,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum PowerAction {
    #[default]
    None,
    Throttle,
    Pause,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Storage {
    #[serde(default = "default_alert_below_gb")]
    pub alert_below_gb: u32,
    #[serde(default = "default_true")]
    pub pause_when_low: bool,
    #[serde(default = "default_reserve_gb")]
    pub reserve_gb: u32,
    #[serde(default = "default_true")]
    pub preflight: bool,
    #[serde(default = "default_true")]
    pub favourites: bool,
    /// How often Enten makes a backup by itself.
    #[serde(default)]
    pub backup_every: BackupEvery,
    /// Where those go. `None`: the folder of Enten's own data.
    #[serde(default)]
    pub backup_folder: Option<String>,
    /// So many of them stay, 1–50.
    #[serde(default = "default_backup_keep")]
    pub backup_keep: u32,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BackupEvery {
    Off,
    Day,
    #[default]
    Week,
    Month,
}

impl BackupEvery {
    pub fn days(self) -> Option<i64> {
        match self {
            Self::Off => None,
            Self::Day => Some(1),
            Self::Week => Some(7),
            Self::Month => Some(30),
        }
    }
}

fn default_backup_keep() -> u32 {
    5
}

fn default_alert_below_gb() -> u32 {
    10
}

fn default_reserve_gb() -> u32 {
    15
}

impl Default for Storage {
    fn default() -> Self {
        Self {
            alert_below_gb: default_alert_below_gb(),
            pause_when_low: true,
            reserve_gb: default_reserve_gb(),
            preflight: true,
            favourites: true,
            backup_every: BackupEvery::Week,
            backup_folder: None,
            backup_keep: default_backup_keep(),
        }
    }
}

impl Storage {
    /// How many of the automatic backups stay.
    pub fn keeps(&self) -> usize {
        self.backup_keep.clamp(1, 50) as usize
    }

    /// Clamps `reserveGb` to 5..=500 in steps of 5 (D-57).
    pub fn clamp_reserve(gb: u32) -> u32 {
        let stepped = (gb / 5).saturating_mul(5).max(5);
        stepped.min(500)
    }
}

/// F83–F86: the Sources page gear sheet and Settings → Sources & sync show these same keys (`sources-page.md` §10).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct SourcesSettings {
    /// F84: every enabled source at once, or one after another in the user's order.
    pub search_mode: SearchMode,
    /// F86: results in other languages sink; nothing is hidden.
    pub lang: SourcesLang,
    /// F85: update sources by themselves. Permission changes always wait.
    pub auto_update: bool,
    /// F83: how often enabled sources get one tiny health request.
    pub check_every: CheckEvery,
    /// F83: seconds before a source counts as not answering, 2–30.
    pub timeout: u32,
    /// F86: default requests per second to any one source, 1–10.
    pub rate: u32,
}

impl Default for SourcesSettings {
    fn default() -> Self {
        Self {
            search_mode: SearchMode::All,
            lang: SourcesLang::Any,
            auto_update: true,
            check_every: CheckEvery::Hour,
            timeout: 8,
            rate: 2,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum SearchMode {
    #[default]
    All,
    Ordered,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum SourcesLang {
    #[default]
    Any,
    En,
    Es,
    Ja,
}

impl SourcesLang {
    /// The same word a source's own `lang` preference uses.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Any => "any",
            Self::En => "en",
            Self::Es => "es",
            Self::Ja => "ja",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum CheckEvery {
    #[serde(rename = "15m")]
    Quarter,
    #[default]
    #[serde(rename = "1h")]
    Hour,
    #[serde(rename = "6h")]
    SixHours,
    #[serde(rename = "never")]
    Never,
}

impl CheckEvery {
    /// Time between scheduled checks; `None` checks only when the user asks.
    pub fn period(self) -> Option<std::time::Duration> {
        let minutes = match self {
            Self::Quarter => 15,
            Self::Hour => 60,
            Self::SixHours => 360,
            Self::Never => return None,
        };
        Some(std::time::Duration::from_secs(minutes * 60))
    }
}

/// D-103. `trackers_set_main` changes it.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct TrackersSettings {
    pub main: Main,
}

/// Files that come straight from a host (F64). The other `directSources` keys arrive with the sources that need them.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DirectSources {
    /// Files at once, next to the torrents.
    #[serde(default = "default_direct_parallel")]
    pub max_parallel: usize,
    /// Files at once from one host. Most of them only allow one.
    #[serde(default = "default_direct_per_host")]
    pub per_host: usize,
}

fn default_direct_parallel() -> usize {
    2
}

fn default_direct_per_host() -> usize {
    1
}

impl Default for DirectSources {
    fn default() -> Self {
        Self {
            max_parallel: default_direct_parallel(),
            per_host: default_direct_per_host(),
        }
    }
}

/// F97 / F98 / F105 / F107 — tray, when-done, autostart, global shortcuts (M06c).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Desktop {
    #[serde(default = "default_true")]
    pub tray: bool,
    #[serde(default = "default_true")]
    pub close_to_tray: bool,
    #[serde(default = "default_true")]
    pub tray_first_close: bool,
    #[serde(default)]
    pub autostart: bool,
    #[serde(default = "default_true")]
    pub autostart_tray: bool,
    #[serde(default)]
    pub shortcuts: DesktopShortcuts,
    #[serde(default)]
    pub when_done: WhenDoneAction,
    #[serde(default = "default_true")]
    pub when_done_once: bool,
}

impl Default for Desktop {
    fn default() -> Self {
        Self {
            tray: true,
            close_to_tray: true,
            tray_first_close: true,
            autostart: false,
            autostart_tray: true,
            shortcuts: DesktopShortcuts::default(),
            when_done: WhenDoneAction::None,
            when_done_once: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DesktopShortcuts {
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default = "default_shortcut_show")]
    pub show: String,
    #[serde(default = "default_shortcut_pause")]
    pub pause_all: String,
}

fn default_shortcut_show() -> String {
    "CommandOrControl+Alt+E".into()
}

fn default_shortcut_pause() -> String {
    "CommandOrControl+Alt+P".into()
}

impl Default for DesktopShortcuts {
    fn default() -> Self {
        Self {
            enabled: true,
            show: default_shortcut_show(),
            pause_all: default_shortcut_pause(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum WhenDoneAction {
    #[default]
    None,
    Sleep,
    Shutdown,
    Quit,
}

impl Settings {
    /// `security.hide18` — default on (F33 / D-55).
    pub fn hide18(&self) -> bool {
        self.security
            .get("hide18")
            .and_then(|v| v.as_bool())
            .unwrap_or(true)
    }

    /// `following.checkEveryMin`: how often the rules look at the sources.
    pub fn look_every_min(&self) -> i64 {
        let minutes = self.following.get("checkEveryMin").and_then(Value::as_i64);
        minutes.unwrap_or(15).clamp(5, 120)
    }

    /// `prefetch`: how many of the next ones are kept ready (F43). 0 while it is off, as it is at first.
    pub fn keeps_ready(&self, mode: Mode) -> usize {
        if self.prefetch.get("enabled").and_then(Value::as_bool) != Some(true) {
            return 0;
        }
        let (key, most) = match mode {
            Mode::Anime => ("animeNext", 3),
            Mode::Manga => ("mangaNext", 10),
        };
        let wanted = self.prefetch.get(key).and_then(Value::as_u64);
        wanted.unwrap_or(1).min(most) as usize
    }

    /// `prefetch.unmeteredOnly`, on at first.
    pub fn readies_unmetered_only(&self) -> bool {
        let only = self.prefetch.get("unmeteredOnly");
        only.and_then(Value::as_bool).unwrap_or(true)
    }

    /// `following.lastSeen`: when the user said they saw what came out, in milliseconds.
    pub fn followed_seen_at(&self, mode: Mode) -> Option<i64> {
        let at = self
            .following
            .get("lastSeen")?
            .get(mode.as_str())?
            .as_str()?;
        let at = chrono::DateTime::parse_from_rfc3339(at).ok()?;
        Some(at.timestamp_millis())
    }

    /// `filler.skip`: filler and recaps are passed over, off by default (F76).
    pub fn skips_filler(&self) -> bool {
        self.filler
            .get("skip")
            .and_then(Value::as_bool)
            .unwrap_or(false)
    }

    /// `notifications.onDownloadFinished` — default on (F82): a system notification when a download is ready.
    pub fn notify_on_finish(&self) -> bool {
        self.notifications
            .get("onDownloadFinished")
            .and_then(Value::as_bool)
            .unwrap_or(true)
    }

    /// The `bandwidth` keys the engine acts on. A key with the wrong type falls back to its default alone.
    pub fn bandwidth_rules(&self) -> BandwidthRules {
        let get = |key: &str| self.bandwidth.get(key);
        let defaults = BandwidthRules::default();
        let slow = |key: &str, default: u64| {
            let kbps = get(key).and_then(Value::as_u64);
            kbps.map_or(default, |kbps| kbps.clamp(SLOW_KBPS.0, SLOW_KBPS.1))
        };
        BandwidthRules {
            gaming_mode: get("gamingMode")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or(defaults.gaming_mode),
            gaming_action: get("gamingAction")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or(defaults.gaming_action),
            gaming_limit_kbps: get("gamingLimitKbps")
                .and_then(Value::as_u64)
                .map(|kbps| kbps.clamp(GAMING_LIMIT_KBPS.0, GAMING_LIMIT_KBPS.1))
                .unwrap_or(defaults.gaming_limit_kbps),
            idle_only: get("idleOnly")
                .and_then(Value::as_bool)
                .unwrap_or(defaults.idle_only),
            idle_after_min: get("idleAfterMin")
                .and_then(Value::as_u64)
                .map(|min| min.clamp(1, 60))
                .unwrap_or(defaults.idle_after_min),
            slow_down_kbps: slow("slowDownKbps", defaults.slow_down_kbps),
            slow_up_kbps: slow("slowUpKbps", defaults.slow_up_kbps),
        }
    }

    /// `bandwidth.week`, when it is switched on. What is in it is read by `engine/week.rs`.
    pub fn week(&self) -> Option<&str> {
        let on = self.bandwidth.get("scheduleEnabled");
        if on.and_then(Value::as_bool) == Some(false) {
            return None;
        }
        self.bandwidth.get("week").and_then(Value::as_str)
    }

    /// Until when the week does not count, because the user said *Full speed for 1 h* (`bandwidth.override`).
    pub fn week_skipped_until(&self, now: i64) -> Option<i64> {
        let until = self.bandwidth.get("override")?.get("until")?.as_i64();
        until.filter(|until| *until > now)
    }

    /// `bandwidth.notGames`: the programs that Gaming mode on *Auto* took for a game and the user said are none.
    pub fn not_games(&self) -> Vec<String> {
        self.bandwidth
            .get("notGames")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|name| name.as_str().map(str::to_owned))
            .collect()
    }
}

/// Range of `bandwidth.gamingLimitKbps`, as in `settings.schema.json`.
const GAMING_LIMIT_KBPS: (u64, u64) = (32, 100_000);
/// Range of `bandwidth.slowDownKbps` and `slowUpKbps`.
const SLOW_KBPS: (u64, u64) = (16, 1_000_000);

/// The F82 switches on the Downloads page that the engine obeys.
///
/// Trap: `bandwidth` stays an untyped map in `Settings` (the weekly grid, the override and the F29 presets live
/// there too), so these are read from it rather than deserialized with the rest.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BandwidthRules {
    pub gaming_mode: GamingMode,
    pub gaming_action: GamingAction,
    /// KiB/s for downloads and uploads while Gaming mode slows them.
    pub gaming_limit_kbps: u64,
    /// Transfers run only after `idle_after_min` minutes without keyboard or mouse input.
    pub idle_only: bool,
    pub idle_after_min: u64,
    /// KiB/s in the slow hours of the week (F29).
    pub slow_down_kbps: u64,
    pub slow_up_kbps: u64,
}

impl Default for BandwidthRules {
    fn default() -> Self {
        Self {
            gaming_mode: GamingMode::Off,
            gaming_action: GamingAction::Limit,
            gaming_limit_kbps: 1024,
            idle_only: false,
            idle_after_min: 5,
            slow_down_kbps: 1024,
            slow_up_kbps: 256,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GamingMode {
    Off,
    On,
    /// On while a game runs (`engine/games.rs`).
    Auto,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GamingAction {
    /// Slow downloads and uploads to `gamingLimitKbps`.
    Limit,
    Pause,
}

/// The Search page: what stands beside a search, and what it puts first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct SearchView {
    pub show_plan_list: bool,
    pub default_filters: Map<String, Value>,
    pub saved_search_notify: bool,
    pub recent: bool,
    pub library_first: bool,
}

impl Default for SearchView {
    fn default() -> Self {
        Self {
            show_plan_list: true,
            default_filters: Map::new(),
            saved_search_notify: true,
            recent: true,
            library_first: true,
        }
    }
}

/// How the Home page looks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct HomeView {
    pub continue_frames: bool,
    pub tonight: bool,
    pub design: HomeDesigns,
}

impl Default for HomeView {
    fn default() -> Self {
        Self {
            continue_frames: true,
            tonight: true,
            design: HomeDesigns::default(),
        }
    }
}

/// Each mode has its own Home, so each has its own design.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub struct HomeDesigns {
    pub anime: HomeDesign,
    pub manga: HomeDesign,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HomeDesign {
    #[default]
    Original,
    /// A lacquer tray, a compartment for each section.
    Bento,
    /// A masthead, rules and numbered titles.
    Magazine,
}

/// More shelves of one's own than this in a mode do not fit on the bar.
const MOST_SHELVES: usize = 12;

/// How the Library page looks. The card style is kept per mode: manga starts as a shelf of spines.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct LibraryView {
    pub view: LibraryLayout,
    pub card_style: LibraryCards,
    pub card_size: LibrarySizes,
    pub card_show: LibraryShows,
    /// The hero follows the card under the pointer or the focus.
    pub hover_card: bool,
    /// The hero is only its first line.
    pub hero_folded: bool,
    pub sort: LibrarySort,
    pub group: LibraryGroups,
    /// The user's own shelves (D-80), in their order.
    pub shelves: Vec<LibraryShelf>,
    pub unwatched_badge: bool,
    /// F115 (D-88): the parts of one story share a card.
    pub group_franchises: bool,
    /// D-88: `.enten/series.json` in the folder of each series.
    pub series_file: bool,
    pub names: LibraryNames,
    /// D-88: a chapter that arrives as images is filed as one CBZ.
    pub pack_cbz: bool,
    /// D-88: loose chapters that a new volume has inside go to the recycle bin.
    pub prefer_volumes: bool,
    /// D-93: files are looked at in the background, once each.
    pub check_files: bool,
    /// D-93: a picture out of each episode, for its card on the Series page.
    pub stills: bool,
    /// D-93: blurred until the episode is watched.
    pub blur_stills: bool,
    /// D-93: small pictures along the bar of the player.
    pub seek_previews: bool,
}

/// D-88: how filed files are named (`library/naming.rs`). One that does not hold is not used.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub struct LibraryNames {
    pub episode: String,
    pub film: String,
    pub volume: String,
    pub chapter: String,
}

impl Default for LibraryNames {
    fn default() -> Self {
        Self {
            episode: "{title}/Season {season:02}/{title} - S{season:02}E{ep:02} [{group}][{res}]"
                .into(),
            film: "{title}/{title} [{group}][{res}]".into(),
            volume: "{title}/{title} v{vol:02}".into(),
            chapter: "{title}/Chapters/{title} c{ch:03}".into(),
        }
    }
}

impl Default for LibraryView {
    fn default() -> Self {
        Self {
            view: LibraryLayout::Grid,
            card_style: LibraryCards::default(),
            card_size: LibrarySizes::default(),
            card_show: LibraryShows::default(),
            hover_card: true,
            hero_folded: false,
            sort: LibrarySort::Recent,
            group: LibraryGroups::default(),
            shelves: Vec::new(),
            unwatched_badge: true,
            group_franchises: true,
            series_file: true,
            names: LibraryNames::default(),
            pack_cbz: false,
            prefer_volumes: false,
            check_files: true,
            stills: true,
            blur_stills: false,
            seek_previews: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub struct LibraryCards {
    pub anime: LibraryCard,
    pub manga: LibraryCard,
}

impl Default for LibraryCards {
    fn default() -> Self {
        Self {
            anime: LibraryCard::Poster,
            manga: LibraryCard::Spine,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LibraryLayout {
    Grid,
    List,
    Compact,
}

/// How big the cards of the grid are.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub struct LibrarySizes {
    pub anime: LibrarySize,
    pub manga: LibrarySize,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LibrarySize {
    Small,
    #[default]
    Medium,
    Large,
}

/// What a card says about its series, besides its title.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub struct LibraryShows {
    pub anime: Vec<LibraryShow>,
    pub manga: Vec<LibraryShow>,
}

impl Default for LibraryShows {
    fn default() -> Self {
        let first = vec![LibraryShow::Next, LibraryShow::Progress];
        Self {
            anime: [first.as_slice(), &[LibraryShow::Marks]].concat(),
            manga: first,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LibraryShow {
    Next,
    Progress,
    Count,
    Facts,
    Genres,
    Score,
    Native,
    /// D-93: badges for quality and language.
    Marks,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LibraryCard {
    Poster,
    Obi,
    Spine,
    Ticket,
    Catalogue,
    Upright,
    Print,
    Depth,
    Foil,
    Waterline,
    Book,
    Enso,
    Tide,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LibrarySort {
    Recent,
    Added,
    Aired,
    Title,
    Score,
    Size,
    Year,
    /// The one with the least left to watch or read first.
    Nearest,
    Short,
    Anilist,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub struct LibraryGroups {
    pub anime: LibraryGroup,
    pub manga: LibraryGroup,
}

/// What each plank of the shelf holds.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LibraryGroup {
    #[default]
    None,
    Genre,
    Decade,
    Maker,
    Stage,
}

/// A filter with a name, which has a tab of its own and fills itself.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LibraryShelf {
    pub id: String,
    pub mode: Mode,
    pub name: String,
    /// As it stands in the address of the page: `genre=Drama&len=short`.
    pub filter: String,
    #[serde(default = "LibraryShelf::first_sort")]
    pub sort: LibrarySort,
    #[serde(default)]
    pub group: LibraryGroup,
}

impl LibraryShelf {
    fn first_sort() -> LibrarySort {
        LibrarySort::Recent
    }
}

/// A shelf without a name, a second one with the same id and what is over the limit are left out. The rest of the file is good.
fn tidy_shelves(shelves: &mut Vec<LibraryShelf>) {
    let mut seen: Vec<String> = Vec::new();
    let mut many = [0_usize; 2];
    shelves.retain_mut(|shelf| {
        shelf.name = shelf.name.trim().chars().take(40).collect();
        let count = &mut many[usize::from(shelf.mode == Mode::Manga)];
        let keep = !shelf.name.is_empty()
            && !shelf.id.is_empty()
            && !seen.contains(&shelf.id)
            && *count < MOST_SHELVES;
        if keep {
            *count += 1;
            seen.push(shelf.id.clone());
        }
        keep
    });
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Updates {
    pub enabled: bool,
    pub channel: UpdateChannel,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    Stable,
    Beta,
}

/// Owns `settings.json`.
///
/// `cache` holds the last good value. `file_gate` serialises every path that reads
/// then writes the file (cold `get`, recover, `set`), so two cold loads cannot share
/// one temp name or fight over renaming a corrupt file. A cache hit never takes the gate.
pub struct SettingsStore {
    path: PathBuf,
    folders: Folders,
    cache: parking_lot::Mutex<Option<Arc<Settings>>>,
    file_gate: Mutex<()>,
}

impl SettingsStore {
    /// `folders` are the first-run defaults. They are only written when the file is created.
    pub fn new(path: PathBuf, folders: Folders) -> Self {
        Self {
            path,
            folders,
            cache: parking_lot::Mutex::new(None),
            file_gate: Mutex::new(()),
        }
    }

    /// Returns the saved settings. On first run this writes the defaults, so `settings.json` exists.
    ///
    /// Loops ask several times a second, so every caller shares the cached copy.
    pub async fn get(&self) -> Result<Arc<Settings>, IpcError> {
        if let Some(settings) = self.cached() {
            return Ok(settings);
        }
        let _gate = self.file_gate.lock().await;
        self.load_into_cache().await
    }

    fn cached(&self) -> Option<Arc<Settings>> {
        self.cache.lock().clone()
    }

    /// Applies `patch` as an RFC 7386 merge patch, validates the result, writes it and returns it.
    pub async fn set(&self, patch: Value) -> Result<Arc<Settings>, IpcError> {
        let _gate = self.file_gate.lock().await;
        let current = self.load_into_cache().await?;
        let mut value = serde_json::to_value(&*current).map_err(|e| invalid(e.to_string()))?;
        merge(&mut value, patch);
        let settings = Arc::new(parse(value)?);
        write_atomic(&self.path, &settings).await?;
        *self.cache.lock() = Some(Arc::clone(&settings));
        Ok(settings)
    }

    /// Caller must hold `file_gate` when the cache might be empty (cold load writes the file).
    async fn load_into_cache(&self) -> Result<Arc<Settings>, IpcError> {
        if let Some(settings) = self.cached() {
            return Ok(settings);
        }
        let loaded = Arc::new(self.load().await?);
        *self.cache.lock() = Some(Arc::clone(&loaded));
        Ok(loaded)
    }

    async fn load(&self) -> Result<Settings, IpcError> {
        match tokio::fs::read_to_string(&self.path).await {
            Ok(text) => {
                let saved: Value = match serde_json::from_str(&text) {
                    Ok(value) => value,
                    Err(_) => return self.recover(Value::Null).await,
                };
                // A future app's file must stay untouched. A missing schema is an old/partial file and can be salvaged.
                if let Some(schema) = saved.get("schema").filter(|value| !value.is_null())
                    && schema.as_u64() != Some(1)
                {
                    return Err(invalid("settings.json schema must be 1"));
                }
                let mut value = defaults(&self.folders);
                merge(&mut value, saved.clone());
                match parse(value) {
                    Ok(settings) => Ok(settings),
                    Err(_) => self.recover(saved).await,
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                let settings = parse(defaults(&self.folders))?;
                write_atomic(&self.path, &settings).await?;
                Ok(settings)
            }
            Err(e) => Err(io(e)),
        }
    }

    /// Keeps the broken file as `settings.json.bad-<ms>`, then rebuilds from defaults plus everything from the old
    /// file that still validates ([`salvage`]). Non-JSON files have nothing to salvage, so they get defaults only.
    async fn recover(&self, saved: Value) -> Result<Settings, IpcError> {
        let stamp = clock::now_ms();
        tokio::fs::rename(
            &self.path,
            self.path.with_extension(format!("json.bad-{stamp}")),
        )
        .await
        .map_err(io)?;

        let mut value = defaults(&self.folders);
        if let Value::Object(fields) = saved {
            for (key, field) in fields {
                salvage(&mut value, &mut vec![key], field);
            }
        }
        let settings = parse(value)?;
        write_atomic(&self.path, &settings).await?;
        Ok(settings)
    }
}

/// How deep [`salvage`] looks into a group. What is deeper is taken or left as a whole.
const SALVAGE_DEPTH: usize = 4;

/// Puts `field` at `path` when the settings still validate with it. When they do not and it is a group, each of its own
/// fields is tried the same way. So one value that this Enten does not understand (a typo by hand, a setting of a newer
/// build) goes back to its default alone, and does not take its whole group with it: for `downloads` that would be the
/// kill switch and the adapter that downloads are bound to.
fn salvage(value: &mut Value, path: &mut Vec<String>, field: Value) {
    let mut trial = value.clone();
    let mut place = &mut trial;
    for key in path.iter() {
        if !place.is_object() {
            *place = json!({});
        }
        place = &mut place[key.as_str()];
    }
    match field {
        Value::Object(fields) if path.len() < SALVAGE_DEPTH => {
            *place = Value::Object(fields.clone());
            if parse(trial.clone()).is_ok() {
                *value = trial;
                return;
            }
            for (key, inner) in fields {
                path.push(key);
                salvage(value, path, inner);
                path.pop();
            }
        }
        field => {
            *place = field;
            if parse(trial.clone()).is_ok() {
                *value = trial;
            } else {
                tracing::warn!(setting = %path.join("."), "a saved setting was not understood and is back at its default");
            }
        }
    }
}

fn defaults(folders: &Folders) -> Value {
    json!({
        "schema": 1,
        "setupDone": false,
        "mode": "anime",
        "theme": { "base": "system", "palette": "shu", "blurEffects": "auto", "blurLevel": "high" },
        "sidebar": "expanded",
        "locale": "en",
        "folders": folders,
        "safety": { "level": "balanced", "scanEnabled": true, "blocklistUrls": [], "markOfTheWeb": true, "hashList": true },
        "downloads": {
            "maxActive": 3,
            "seedRatio": 1.0,
            "seedHours": 48,
            "upnp": true,
            "killSwitch": false,
            "guardAutoResume": true,
            "guardBlockStart": true,
            "shareWhenDone": false,
            "seedAction": "pause",
            "seedPrivate": true
        },
        "bandwidth": {},
        "network": {},
        "power": {},
        "storage": {},
        "directSources": {},
        "desktop": {},
        "player": {},
        "reader": {},
        "notifications": {},
        "updates": { "enabled": true, "channel": "stable" },
        "nsfwSources": false,
        "accessibility": {},
        "calendar": {},
        "catchup": {},
        "compatibility": {},
        "filing": {},
        "imageSearch": {},
        "intake": {},
        "journal": {},
        "party": {},
        "prefetch": {},
        "profiles": {},
        "recommendations": {},
        "remote": {},
        "security": {},
        "sourceAudit": {},
        "spoilers": {},
        "stats": {},
        "library": {},
        "following": {},
        "favorites": {},
        "sources": {}
    })
}

/// Validates by deserialising into `Settings`, then checks the schema version.
#[cfg(test)]
impl Settings {
    /// As a new install has them.
    pub fn fresh() -> Self {
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        parse(defaults(&folders)).unwrap()
    }
}

fn parse(value: Value) -> Result<Settings, IpcError> {
    let value = name_gaming_mode(drop_retired(migrate_power_from_bandwidth(value)));
    let mut settings: Settings =
        serde_json::from_value(value).map_err(|e| invalid(e.to_string()))?;
    if settings.schema != 1 {
        return Err(invalid("settings.json schema must be 1"));
    }
    settings.storage.reserve_gb = Storage::clamp_reserve(settings.storage.reserve_gb);
    settings.downloads.stalled_after_min = settings.downloads.stalled_after_min.clamp(5, 720);
    settings.downloads.max_peers = settings.downloads.max_peers.clamp(10, 500);
    settings.direct_sources.max_parallel = settings.direct_sources.max_parallel.clamp(1, 8);
    settings.direct_sources.per_host = settings.direct_sources.per_host.clamp(1, 4);
    settings.power.throttle_pct = settings.power.throttle_pct.clamp(5, 90);
    settings.sources.timeout = settings.sources.timeout.clamp(2, 30);
    settings.sources.rate = settings.sources.rate.clamp(1, 10);
    tidy_shelves(&mut settings.library.shelves);
    Ok(settings)
}

/// D-76: `downloads.stopWhenDone` is gone. Sharing is off until `shareWhenDone` turns it on, so the old answer
/// is not carried over. D-79: the Library has one design, so `library.design` is gone.
/// D-80: three card styles are drawn again under another name.
fn drop_retired(mut value: Value) -> Value {
    if let Some(downloads) = value.get_mut("downloads").and_then(Value::as_object_mut) {
        downloads.remove("stopWhenDone");
    }
    if let Some(library) = value.get_mut("library").and_then(Value::as_object_mut) {
        library.remove("design");
        for mode in ["anime", "manga"] {
            let Some(card) = library
                .get_mut("cardStyle")
                .and_then(|cards| cards.get_mut(mode))
            else {
                continue;
            };
            let now = match card.as_str() {
                Some("banner") => "ticket",
                Some("info") => "catalogue",
                Some("minimal") => "upright",
                _ => continue,
            };
            *card = json!(now);
        }
    }
    value
}

/// F82: `bandwidth.gamingMode` was a plain switch before it had *Auto*.
fn name_gaming_mode(mut value: Value) -> Value {
    if let Some(mode) = value.pointer_mut("/bandwidth/gamingMode")
        && let Some(on) = mode.as_bool()
    {
        *mode = json!(if on { "on" } else { "off" });
    }
    value
}

/// F101 / D-51: old `bandwidth.pauseOnMetered = true` becomes `power.onMetered = "pause"`
/// when the typed `power` object was absent from the saved file.
fn migrate_power_from_bandwidth(mut value: Value) -> Value {
    let Some(obj) = value.as_object_mut() else {
        return value;
    };
    let power_absent = !obj.contains_key("power")
        || obj
            .get("power")
            .is_some_and(|v| v.as_object().is_some_and(Map::is_empty));
    if !power_absent {
        return value;
    }
    let pause_on_metered = obj
        .get("bandwidth")
        .and_then(|b| b.get("pauseOnMetered"))
        .and_then(Value::as_bool)
        == Some(true);
    if pause_on_metered {
        obj.insert("power".into(), json!({ "onMetered": "pause" }));
    }
    value
}

/// RFC 7386: objects merge key by key, `null` removes a key, anything else replaces the value.
fn merge(target: &mut Value, patch: Value) {
    match (target, patch) {
        (Value::Object(target), Value::Object(patch)) => {
            for (key, value) in patch {
                if value.is_null() {
                    target.remove(&key);
                } else {
                    merge(target.entry(key).or_insert(Value::Null), value);
                }
            }
        }
        (target, patch) => *target = patch,
    }
}

/// Writes a unique temp file, fsyncs it, then renames it over the real file, so a crash never leaves a half-written file.
async fn write_atomic(path: &Path, settings: &Settings) -> Result<(), IpcError> {
    let text = serde_json::to_string_pretty(settings).map_err(|e| invalid(e.to_string()))?;
    let stamp = clock::since_epoch().as_nanos();
    let tmp = path.with_extension(format!("json.tmp-{}-{stamp}", process::id()));
    let written = async {
        let mut file = tokio::fs::File::create(&tmp).await?;
        file.write_all(text.as_bytes()).await?;
        file.sync_all().await?;
        drop(file);
        tokio::fs::rename(&tmp, path).await
    }
    .await;
    // A write that did not get to its end leaves nothing behind: each one has a name of its own.
    if written.is_err() {
        let _ = tokio::fs::remove_file(&tmp).await;
    }
    written.map_err(io)
}

fn invalid(message: impl Into<String>) -> IpcError {
    IpcError::new("settings_invalid", message)
}

fn io(e: std::io::Error) -> IpcError {
    IpcError::new("settings_io", e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_write_that_fails_leaves_no_file_behind() {
        let dir = tempfile::tempdir().unwrap();
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let settings = parse(defaults(&folders)).unwrap();
        std::fs::write(dir.path().join("settings.json"), b"{}").unwrap();
        // A folder with something in it stands where the file should go: the last step fails.
        let taken = dir.path().join("taken.json");
        std::fs::create_dir(&taken).unwrap();
        std::fs::write(taken.join("inside"), b"").unwrap();
        assert!(write_atomic(&taken, &settings).await.is_err());
        let mut left: Vec<_> = std::fs::read_dir(dir.path())
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .collect();
        left.sort();
        assert_eq!(left, ["settings.json", "taken.json"]);
    }

    /// The UI offers every palette of the schema. One that is missing here is refused on save, and the
    /// old palette comes back on the next start.
    #[test]
    fn every_palette_of_the_schema_can_be_saved() {
        let schema: Value =
            serde_json::from_str(include_str!("../../docs/reference/settings.schema.json"))
                .unwrap();
        let palettes = schema["properties"]["theme"]["properties"]["palette"]["enum"]
            .as_array()
            .unwrap();
        assert!(!palettes.is_empty());
        for palette in palettes {
            let read = serde_json::from_value::<Palette>(palette.clone());
            assert!(read.is_ok(), "{palette} is not in `Palette`");
            assert_eq!(&serde_json::to_value(read.unwrap()).unwrap(), palette);
        }
    }

    /// What the schema offers, and what it starts with, is what Rust reads and writes.
    #[test]
    fn the_page_settings_are_the_ones_of_the_schema() {
        let schema: Value =
            serde_json::from_str(include_str!("../../docs/reference/settings.schema.json"))
                .unwrap();
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let whole = serde_json::to_value(parse(defaults(&folders)).unwrap()).unwrap();
        for (page, count) in [("library", 26), ("home", 4)] {
            let saved = &whole[page];
            let properties = &schema["properties"][page]["properties"];
            let mut fields: Vec<(String, &Value)> = Vec::new();
            for (key, field) in properties.as_object().unwrap() {
                match field["properties"].as_object() {
                    Some(modes) => fields.extend(
                        modes
                            .iter()
                            .map(|(mode, field)| (format!("/{key}/{mode}"), field)),
                    ),
                    None => fields.push((format!("/{key}"), field)),
                }
            }
            assert_eq!(fields.len(), count, "{page}");
            for (path, field) in fields {
                assert_eq!(saved.pointer(&path), Some(&field["default"]), "{path}");
                // A list is tried with everything in it.
                let all = field["items"]["enum"].as_array().cloned().map(Value::Array);
                for value in field["enum"].as_array().into_iter().flatten().chain(&all) {
                    let mut settings = defaults(&folders);
                    settings[page] = saved.clone();
                    *settings[page].pointer_mut(&path).unwrap() = value.clone();
                    assert!(parse(settings).is_ok(), "{path} cannot be {value}");
                }
            }
        }
    }

    /// A file that does not validate loses what is wrong in it, and nothing else.
    #[test]
    fn one_value_that_is_not_understood_goes_alone() {
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let saved = json!({
            "mode": "manga",
            "sidebar": 7,
            "downloads": { "killSwitch": true, "maxActive": 5, "ofALaterEnten": 1, "seedHours": "many" },
            "theme": { "base": "dark", "palette": "no such palette" },
            "nobodyKnowsThis": { "a": 1 },
        });
        let mut value = defaults(&folders);
        let before = parse(value.clone()).unwrap();
        for (key, field) in saved.as_object().unwrap().clone() {
            salvage(&mut value, &mut vec![key], field);
        }
        let after = serde_json::to_value(parse(value).unwrap()).unwrap();
        let before = serde_json::to_value(before).unwrap();
        assert_eq!(after["mode"], "manga");
        assert_eq!(after["sidebar"], before["sidebar"]);
        assert_eq!(after["downloads"]["killSwitch"], true);
        assert_eq!(after["downloads"]["maxActive"], 5);
        assert_eq!(
            after["downloads"]["seedHours"],
            before["downloads"]["seedHours"]
        );
        assert_eq!(after["downloads"].get("ofALaterEnten"), None);
        assert_eq!(after["theme"]["base"], "dark");
        assert_eq!(after["theme"]["palette"], before["theme"]["palette"]);
        assert_eq!(after.get("nobodyKnowsThis"), None);
    }

    #[test]
    fn blur_effects_default_to_auto_and_read_each_choice() {
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let mut value = defaults(&folders);
        assert_eq!(
            parse(value.clone()).unwrap().theme.blur_effects,
            BlurEffects::Auto
        );
        value["theme"] = json!({ "base": "dark", "palette": "shu" });
        assert_eq!(
            parse(value.clone()).unwrap().theme.blur_effects,
            BlurEffects::Auto
        );
        for (raw, want) in [("on", BlurEffects::On), ("off", BlurEffects::Off)] {
            value["theme"]["blurEffects"] = json!(raw);
            assert_eq!(parse(value.clone()).unwrap().theme.blur_effects, want);
        }
    }

    #[test]
    fn bandwidth_rules_read_each_key_alone_and_clamp() {
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let mut settings: Settings = serde_json::from_value(defaults(&folders)).unwrap();
        assert_eq!(settings.bandwidth_rules(), BandwidthRules::default());
        settings.bandwidth = serde_json::json!({
            "gamingMode": "auto",
            "gamingAction": "nonsense",
            "notGames": ["studio.exe", 7],
            "gamingLimitKbps": 5,
            "idleOnly": true,
            "idleAfterMin": 500,
            "override": null
        })
        .as_object()
        .unwrap()
        .clone();
        let rules = settings.bandwidth_rules();
        assert_eq!(rules.gaming_mode, GamingMode::Auto);
        assert!(rules.idle_only);
        assert_eq!(settings.not_games(), ["studio.exe"]);
        assert_eq!(rules.gaming_action, GamingAction::Limit);
        assert_eq!(rules.gaming_limit_kbps, 32);
        assert_eq!(rules.idle_after_min, 60);
    }

    #[test]
    fn the_old_gaming_switch_gets_a_name() {
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        for (saved, mode, name) in [
            (json!(true), GamingMode::On, "on"),
            (json!(false), GamingMode::Off, "off"),
            (json!("auto"), GamingMode::Auto, "auto"),
        ] {
            let mut value = defaults(&folders);
            value["bandwidth"] = json!({ "gamingMode": saved });
            let settings = parse(value).unwrap();
            assert_eq!(settings.bandwidth_rules().gaming_mode, mode);
            // The page reads the map as it is.
            assert_eq!(settings.bandwidth["gamingMode"], name);
        }
    }

    #[test]
    fn connection_keys_default_on_and_peers_clamp() {
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let settings = parse(defaults(&folders)).unwrap();
        assert!(settings.downloads.dht && settings.downloads.per_transfer_limits);
        assert_eq!(settings.downloads.max_peers, 80);
        assert!(settings.notify_on_finish());

        let mut value = defaults(&folders);
        value["downloads"]["maxPeers"] = serde_json::json!(5000);
        value["notifications"] = serde_json::json!({ "onDownloadFinished": false });
        let settings = parse(value).unwrap();
        assert_eq!(settings.downloads.max_peers, 500);
        assert!(!settings.notify_on_finish());
    }

    #[test]
    fn sources_keys_default_clamp_and_refuse_strangers() {
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let settings = parse(defaults(&folders)).unwrap();
        assert_eq!(settings.sources.search_mode, SearchMode::All);
        assert_eq!(settings.sources.check_every, CheckEvery::Hour);
        assert_eq!((settings.sources.timeout, settings.sources.rate), (8, 2));
        assert!(settings.sources.auto_update);

        let mut value = defaults(&folders);
        value["sources"] = serde_json::json!({ "searchMode": "ordered", "checkEvery": "never", "timeout": 99, "rate": 0 });
        let settings = parse(value).unwrap();
        assert_eq!(settings.sources.search_mode, SearchMode::Ordered);
        assert_eq!(settings.sources.check_every.period(), None);
        assert_eq!((settings.sources.timeout, settings.sources.rate), (30, 1));

        let mut value = defaults(&folders);
        value["sources"] = serde_json::json!({ "priority": [] });
        assert!(parse(value).is_err());
    }

    #[test]
    fn sharing_is_off_even_for_someone_who_shared_before() {
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let mut value = defaults(&folders);
        value["downloads"]["stopWhenDone"] = json!(false);
        let settings = parse(value.clone()).unwrap();
        assert!(!settings.downloads.share_when_done);
        assert!(
            !serde_json::to_string(&settings)
                .unwrap()
                .contains("stopWhenDone")
        );
        value["downloads"]["shareWhenDone"] = json!(true);
        assert!(parse(value).unwrap().downloads.share_when_done);
    }

    #[test]
    fn a_file_with_the_old_library_design_keeps_the_rest_of_the_page() {
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let mut value = defaults(&folders);
        for design in ["original", "rc18", "flow"] {
            value["library"] = json!({ "design": design, "view": "list", "sort": "title", "cardStyle": { "manga": "info" } });
            let settings = parse(value.clone()).unwrap();
            assert_eq!(settings.library.view, LibraryLayout::List);
            assert_eq!(settings.library.sort, LibrarySort::Title);
            assert_eq!(settings.library.card_style.manga, LibraryCard::Catalogue);
            let saved = serde_json::to_value(&settings).unwrap();
            assert!(saved["library"].get("design").is_none());
        }
    }

    #[test]
    fn card_styles_that_were_drawn_again_keep_their_place() {
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let mut value = defaults(&folders);
        for (old, now) in [
            ("poster", LibraryCard::Poster),
            ("spine", LibraryCard::Spine),
            ("banner", LibraryCard::Ticket),
            ("info", LibraryCard::Catalogue),
            ("minimal", LibraryCard::Upright),
            ("book", LibraryCard::Book),
            ("waterline", LibraryCard::Waterline),
            ("enso", LibraryCard::Enso),
            ("tide", LibraryCard::Tide),
        ] {
            value["library"] = json!({ "cardStyle": { "anime": old } });
            let settings = parse(value.clone()).unwrap();
            assert_eq!(settings.library.card_style.anime, now);
            assert_eq!(settings.library.card_style.manga, LibraryCard::Spine);
        }
        value["library"] = json!({ "cardStyle": { "anime": "stained-glass" } });
        assert!(parse(value).is_err());
    }

    #[test]
    fn own_shelves_are_kept_in_order_and_up_to_twelve_a_mode() {
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        let mut value = defaults(&folders);
        let shelf = |id: usize, mode: &str, name: &str| json!({ "id": id.to_string(), "mode": mode, "name": name, "filter": "len=short" });
        let mut shelves: Vec<Value> = (0..14)
            .map(|id| shelf(id, "anime", &format!("Shelf {id}")))
            .collect();
        shelves.push(shelf(20, "manga", "  Manga  "));
        shelves.push(shelf(20, "manga", "The same id"));
        shelves.push(shelf(21, "manga", "   "));
        value["library"] = json!({ "shelves": shelves });
        let kept = parse(value).unwrap().library.shelves;
        assert_eq!(kept.len(), 13);
        assert_eq!(
            (kept[0].name.as_str(), kept[11].name.as_str()),
            ("Shelf 0", "Shelf 11")
        );
        assert_eq!(
            (kept[12].name.as_str(), kept[12].sort, kept[12].group),
            ("Manga", LibrarySort::Recent, LibraryGroup::None)
        );
    }

    #[tokio::test]
    async fn more_folders_are_optional_and_stay_when_the_main_one_changes() {
        let dir = tempfile::tempdir().unwrap();
        let folders = Folders {
            anime: "a".into(),
            manga: "m".into(),
            more: Default::default(),
        };
        // As a file from before D-88 has it.
        let mut value = defaults(&folders);
        value["folders"] = json!({ "anime": "a", "manga": "m" });
        assert!(parse(value).unwrap().folders.more.anime.is_empty());
        let store = SettingsStore::new(dir.path().join("settings.json"), folders);
        store
            .set(json!({ "folders": { "more": { "anime": ["b", "c"] } } }))
            .await
            .unwrap();
        let now = store
            .set(json!({ "folders": { "anime": "d" } }))
            .await
            .unwrap();
        assert_eq!(now.folders.main(Mode::Anime), "d");
        assert_eq!(now.folders.more(Mode::Anime), ["b", "c"]);
        assert!(now.folders.more(Mode::Manga).is_empty());
    }

    #[test]
    fn queue_order_reads_one_value_or_one_per_mode() {
        let both: QueueOrders = serde_json::from_value(serde_json::json!("smallest")).unwrap();
        assert_eq!(both.of(Mode::Manga), QueueOrder::Smallest);
        let each: QueueOrders =
            serde_json::from_value(serde_json::json!({ "anime": "newest" })).unwrap();
        assert_eq!(
            (each.of(Mode::Anime), each.of(Mode::Manga)),
            (QueueOrder::Newest, QueueOrder::Manual)
        );
        assert!(
            serde_json::from_value::<QueueOrders>(serde_json::json!({ "film": "newest" })).is_err()
        );
        assert_eq!(
            serde_json::to_value(each).unwrap(),
            serde_json::json!({ "anime": "newest", "manga": "manual" })
        );
    }
}
