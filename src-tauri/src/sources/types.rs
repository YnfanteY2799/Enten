use serde::{Deserialize, Serialize};

pub use super::fail::FailReason;
use crate::settings::Mode;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SourceType {
    Rss,
    Torznab,
    Json,
    Html,
    #[serde(alias = "extension")]
    Wasm,
}

impl SourceType {
    /// The text in the database, in a source's manifest and over IPC.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Rss => "rss",
            Self::Torznab => "torznab",
            Self::Json => "json",
            Self::Html => "html",
            Self::Wasm => "wasm",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SourceMode {
    Anime,
    Manga,
    Both,
}

impl SourceMode {
    /// The text in the database, in a source's manifest and over IPC.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Anime => "anime",
            Self::Manga => "manga",
            Self::Both => "both",
        }
    }

    pub fn matches(self, mode: Mode) -> bool {
        match self {
            Self::Both => true,
            Self::Anime => mode == Mode::Anime,
            Self::Manga => mode == Mode::Manga,
        }
    }
}

/// One raw hit from an adapter before aggregation / parse.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawRelease {
    pub title: String,
    pub magnet: Option<String>,
    pub torrent_url: Option<String>,
    pub infohash: Option<String>,
    pub size_bytes: Option<u64>,
    pub seeders: Option<u32>,
    pub leechers: Option<u32>,
    pub published_unix: Option<i64>,
    pub trusted: bool,
    pub remake: bool,
    pub category: Option<String>,
    pub details_url: Option<String>,
    pub source_id: String,
}

/// Merged search row for the UI / event stream.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub title: String,
    pub magnet: Option<String>,
    pub torrent_url: Option<String>,
    pub infohash: Option<String>,
    pub size_bytes: Option<u64>,
    pub seeders: Option<u32>,
    pub leechers: Option<u32>,
    pub published_unix: Option<i64>,
    pub trusted: bool,
    pub remake: bool,
    pub category: Option<String>,
    pub details_url: Option<String>,
    pub source_id: String,
    pub also_on: Vec<String>,
    pub source_count: u32,
    /// From the source's own preferences (F86). Higher sorts first, before trust and seeders.
    #[serde(default)]
    pub rank: i32,
}

/// Who asks: a source can be set to answer only one of them (`SourcePrefs::use_for`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SearchUse {
    /// The user searches.
    Search,
    /// The app picks a release by itself.
    Auto,
}

impl SearchUse {
    pub fn accepts(self, use_for: &str) -> bool {
        match use_for {
            "search" => self == SearchUse::Search,
            "auto" => self == SearchUse::Auto,
            _ => true,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchFilters {
    pub resolution: Option<String>,
    pub group: Option<String>,
    pub trusted_only: Option<bool>,
    pub min_seeders: Option<u32>,
    pub batches: Option<bool>,
    /// Audio the release must carry: `ja`, `en`, `es`, `es-419`, `es-ES`, or `dual` (dual or multi audio).
    #[serde(default)]
    pub audio: Option<String>,
    /// Subtitles the release must carry: `en`, `es`, `es-419`, `es-ES`, or `multi`.
    #[serde(default)]
    pub subs: Option<String>,
    /// Ask only the sources with these ids: the others get no request, so nobody waits for them. `None` or empty asks
    /// every source. An id that Search may not ask (removed, off, hidden) is passed over, never replaced by another.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub only_sources: Option<Vec<String>>,
    /// Releases with one of these are left out: a word, several in a row, a resolution, or `dub`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exclude: Option<Vec<String>>,
    /// Only what was typed is asked: no other name of the series, and no number counted the other way.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exact: Option<bool>,
}

impl SearchFilters {
    /// Whether the search may ask the source with this id.
    pub fn asks_source(&self, id: &str) -> bool {
        self.only_sources
            .as_deref()
            .is_none_or(|ids| ids.is_empty() || ids.iter().any(|one| one == id))
    }

    /// What is left out, without the empty ones.
    pub fn left_out(&self) -> impl Iterator<Item = &str> {
        let words = self.exclude.iter().flatten();
        words.map(|one| one.trim()).filter(|one| !one.is_empty())
    }

    /// A language filter is on.
    pub fn wants_language(&self) -> bool {
        self.audio.is_some() || self.subs.is_some()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHandle {
    pub handle: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    pub id: String,
    pub name: String,
    pub mode: SourceMode,
    #[serde(rename = "type")]
    pub type_: SourceType,
    pub version: Option<String>,
    pub repo_url: Option<String>,
    pub enabled: bool,
    pub priority: i64,
    pub health: Health,
    pub settings: serde_json::Value,
    pub unsigned: bool,
    /// The manifest's `lang`: a BCP 47 tag such as `en` or `es-419`, or `multi`.
    #[serde(default)]
    pub lang: String,
    /// *Always ask* (`source_prefs.pin`, F84): asked in order even after an earlier source found the title.
    #[serde(default)]
    pub pinned: bool,
    /// Manifest `nsfw` or `contentWarning: "adult"`, with `security.hide18` and per-source `allow18` (F33).
    #[serde(default)]
    pub nsfw: bool,
    /// Followed titles whose rule names this source (F87); a rule that asks every source does not count.
    #[serde(default)]
    pub title_count: u32,
    /// Downloads added from this source's search results, kept when they are removed (`source_prefs.found_count`).
    #[serde(default)]
    pub found_count: u32,
    /// When the last of them was added, in Unix seconds.
    #[serde(default)]
    pub found_at: Option<i64>,
    /// Searches it answered while another source answered too (`source_prefs.compared_count`).
    #[serde(default)]
    pub searches_compared: u32,
    /// Of those, the ones where it had a release no other source had (`source_prefs.added_count`).
    #[serde(default)]
    pub searches_added: u32,
    /// Resting until it answers again: the schedule goes on checking it and then switches it back on.
    #[serde(default)]
    pub waits_to_answer: bool,
    /// The keys it can be given. Never their values.
    #[serde(default)]
    pub keys: Vec<SourceKey>,
    /// Why Search passes it over although it is installed. Only set by `SourceEngine::sources_list_for`.
    #[serde(default)]
    pub ineligible: Option<Ineligible>,
}

/// F33: what keeps an installed 18+ source out of Search. The Sources page says it; nowhere else lists the source.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Ineligible {
    /// `security.hide18` is on.
    Hide18,
    /// The filter is off, but the source's own *Allow 18+ results* is not on yet.
    NotAllowed,
}

/// A key a source asks the user for (a manifest setting of type `secret`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceKey {
    pub key: String,
    pub label: String,
    /// One is stored. The value itself stays in the OS keychain.
    pub set: bool,
    /// It cannot work without one.
    pub required: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Repo {
    pub url: String,
    pub name: String,
    pub signed: bool,
    pub public_key: Option<String>,
    pub plugin_count: u32,
    pub local: bool,
    /// When the index was last fetched (or read, for a local folder), in Unix seconds.
    pub fetched_at: Option<i64>,
    /// F85 per repository; `None` follows `sources.autoUpdate`.
    pub auto_update: Option<bool>,
    /// Why its last refresh failed; `None` when it was good (or it was never refreshed).
    #[serde(default)]
    pub problem: Option<RepoProblem>,
}

/// What stopped a repository's last refresh (migration 0014). Its updates wait until a refresh is good again.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RepoProblemKind {
    /// Signed with another key, which verifies the new index: the user may look and trust it (`repos_trust_key`).
    KeyChanged,
    /// It was signed and its index no longer is: the user may trust it unsigned.
    UnsignedNow,
    /// A signature that matches neither the pinned key nor its own: nothing to trust.
    BadSignature,
    /// Not fetched, or not a valid index.
    Failing,
}

impl RepoProblemKind {
    /// The text in `repos.refresh_kind`.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::KeyChanged => "key_changed",
            Self::UnsignedNow => "unsigned_now",
            Self::BadSignature => "bad_signature",
            Self::Failing => "failing",
        }
    }

    pub fn parse(text: &str) -> Option<Self> {
        match text {
            "key_changed" => Some(Self::KeyChanged),
            "unsigned_now" => Some(Self::UnsignedNow),
            "bad_signature" => Some(Self::BadSignature),
            "failing" => Some(Self::Failing),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoProblem {
    pub kind: RepoProblemKind,
    /// When this run of failures began, in Unix seconds.
    pub since: i64,
    /// The raw text of the newest failure.
    pub error: String,
    /// `error` sorted for the plain words, for `failing`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<FailReason>,
    /// For `keyChanged`: the new key's fingerprint (`xxxx xxxx xxxx xxxx`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fingerprint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestResult {
    pub ok: bool,
    pub item_count: u32,
    pub latency_ms: u32,
    pub capabilities: Vec<String>,
    pub note: Option<String>,
}

/// One `sources_check` / `enten:source-health` row (F83).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceCheckResult {
    pub id: String,
    pub ok: bool,
    pub latency_ms: Option<u32>,
    pub error: Option<String>,
    /// `error` sorted for the plain words; `error` itself is the raw text (*Details*).
    #[serde(default)]
    pub reason: Option<FailReason>,
}

/// One stored check, as the Sources hero reads it back: when, whether it answered, how fast, and why not.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthCheck {
    /// Unix seconds.
    pub at: i64,
    pub ok: bool,
    pub latency_ms: Option<u32>,
    pub error: Option<String>,
    /// `error` sorted for the plain words.
    #[serde(default)]
    pub reason: Option<FailReason>,
}

/// `sources_health` spark payload: up to 24 heights (0 = no answer), newest last.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceHealthSnapshot {
    pub id: String,
    pub history: Vec<f64>,
    pub last_error: Option<String>,
    /// `last_error` sorted for the plain words; `last_error` itself is shown under the sheet's *Details*.
    #[serde(default)]
    pub last_reason: Option<FailReason>,
    pub checked_at: i64,
    /// Real checks in the ring (padding zeros are not counted).
    #[serde(default)]
    pub check_count: u32,
    /// ok ÷ check_count, 0…100.
    #[serde(default)]
    pub answered_pct: u32,
    /// Median latency of ok checks; null when none answered.
    #[serde(default)]
    pub median_ms: Option<u32>,
    /// Latency of the newest check when it answered.
    #[serde(default)]
    pub last_latency_ms: Option<u32>,
    #[serde(default)]
    pub last_ok: bool,
    /// The real checks behind `history`, oldest first (no padding).
    #[serde(default)]
    pub checks: Vec<HealthCheck>,
}

/// F86 per-source sheet prefs (`source_prefs` + a couple of `settings_json` keys).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourcePrefs {
    pub pin: bool,
    /// `both` | `search` | `auto`
    pub use_for: String,
    /// `any` | `en` | `es` | `ja`
    pub lang: String,
    pub quality: String,
    pub groups: Vec<String>,
    pub allow_nsfw: bool,
    pub rate_rps: Option<u32>,
    pub trusted_only: bool,
    pub min_seeders: u32,
    /// Category ids Search asks (`settings_json.categories`); empty leaves the manifest's choice.
    #[serde(default)]
    pub categories: Vec<String>,
    /// The manifest's categories for this source's mode, to pick from. Read only: ignored on save.
    #[serde(default, skip_deserializing)]
    pub category_choices: Vec<CategoryChoice>,
}

/// One of a manifest's categories, as the sheet offers it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CategoryChoice {
    pub id: String,
    pub label: String,
    /// `anime` | `manga`; `None` fits either.
    pub mode: Option<String>,
    /// What Search asks while nothing is picked.
    pub default: bool,
}

/// *What it may do* on the sheet (F86, `sources_permissions`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SourcePermissions {
    /// 1: a built-in reader (RSS, JSON, HTML, Torznab); 2: a WASM extension in the sandbox.
    pub tier: u8,
    /// Every host it may contact; requests elsewhere are refused.
    pub hosts: Vec<String>,
    /// Key fingerprint (`xxxx xxxx xxxx xxxx`) of its repository or of its pinned author.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub signer: Option<String>,
    pub unsigned: bool,
}

impl Default for SourcePrefs {
    fn default() -> Self {
        Self {
            pin: false,
            use_for: "both".into(),
            lang: "any".into(),
            quality: "any".into(),
            groups: Vec::new(),
            allow_nsfw: false,
            rate_rps: None,
            trusted_only: false,
            min_seeders: 0,
            categories: Vec::new(),
            category_choices: Vec::new(),
        }
    }
}

/// `enten:sources-back`: resting sources the schedule found answering again and switched back on.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourcesBack {
    pub back: Vec<BackSource>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackSource {
    pub id: String,
    pub name: String,
    pub mode: SourceMode,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrySearchItem {
    pub name: String,
    pub group: String,
    pub quality: String,
    pub size_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrySearchResult {
    pub ok: bool,
    pub ms: u32,
    pub total: u32,
    pub items: Vec<TrySearchItem>,
    pub error: Option<String>,
    /// `error` sorted for the plain words.
    pub reason: Option<FailReason>,
    /// Per release found, what another source would list it under (`aggregate::release_ids`): *Ask them all* tells from them
    /// what only one source has.
    pub releases: Vec<Vec<String>>,
    /// The resolutions among them, highest first.
    pub resolutions: Vec<String>,
    /// It cannot be searched, so the title was looked for in its newest releases.
    pub newest_only: bool,
}

impl TrySearchResult {
    pub fn failed(ms: u32, error: impl Into<String>) -> Self {
        let error = error.into();
        Self {
            ok: false,
            ms,
            total: 0,
            items: Vec::new(),
            reason: Some(super::fail::reason(&error)),
            error: Some(error),
            releases: Vec::new(),
            resolutions: Vec::new(),
            newest_only: false,
        }
    }
}

/// F85 Look-before-you-trust preview (`repos_preview`). Always `ok: true` on success; errors via `IpcError`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoPreview {
    pub name: String,
    pub host: String,
    pub url: String,
    pub signed: bool,
    pub fingerprint: Option<String>,
    /// The key the index names (`ed25519:…`): trusting a new key passes back exactly this one.
    #[serde(default)]
    pub public_key: Option<String>,
    /// The index carries a signature that does not verify with its own key: nothing here can be trusted.
    #[serde(default)]
    pub signature_broken: bool,
    pub already_added: bool,
    /// For a repository already added, what Enten pinned: the page compares it with `signed` and `fingerprint`.
    #[serde(default)]
    pub pinned: Option<RepoPinned>,
    pub by_mode: RepoPreviewModes,
    pub by_lang: Vec<RepoPreviewLang>,
    pub nsfw_count: u32,
    pub hosts: Vec<String>,
    pub wasm_count: u32,
    pub sample_names: Vec<String>,
    pub plugin_count: u32,
}

/// What Enten pinned for a repository already added.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoPinned {
    pub signed: bool,
    pub fingerprint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoPreviewModes {
    pub anime: u32,
    pub manga: u32,
    pub both: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoPreviewLang {
    pub lang: String,
    pub count: u32,
}

/// F88 share payload (`enten-sources` v1). Never includes secrets.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedSources {
    pub format: String,
    pub version: u32,
    pub exported: String,
    pub repos: Vec<ExportedRepo>,
    pub sources: Vec<ExportedSource>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedRepo {
    pub url: String,
    pub name: String,
    pub signed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedSource {
    pub id: String,
    pub name: String,
    pub mode: String,
    #[serde(rename = "type")]
    pub type_: String,
    pub lang: String,
    pub url: Option<String>,
    pub repo: Option<String>,
    pub version: Option<String>,
    pub order: i64,
    pub enabled: bool,
    pub pinned: bool,
    pub prefs: ExportedPrefs,
    #[serde(default)]
    pub categories: Vec<String>,
    pub trusted_only: bool,
    pub min_seeders: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedPrefs {
    #[serde(rename = "use")]
    pub use_for: String,
    pub lang: String,
    pub quality: String,
    pub groups: Vec<String>,
    pub rate: Option<u32>,
}

/// F88 import preview (`sources_import_read`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportRead {
    pub data: ExportedSources,
    pub new_sources: u32,
    pub existing_sources: u32,
    pub new_repos: u32,
    pub skipped_secrets: u32,
    pub sources: Vec<ImportSourceRow>,
    pub repos: Vec<ImportRepoRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSourceRow {
    pub id: String,
    pub name: String,
    pub mode: String,
    #[serde(rename = "type")]
    pub type_: String,
    pub lang: String,
    pub already_here: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportRepoRow {
    pub url: String,
    pub name: String,
    pub already_here: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportApplyResult {
    pub added: u32,
    pub updated: u32,
    /// Picked rows that could not be created here: they need their repository or a manifest.
    pub skipped: u32,
}

/// F85 *Update all* (`sources_update_all`): ids of the sources left as they were, by reason.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAllResult {
    pub updated: u32,
    /// The new version may reach a host the installed one could not, or runs another way.
    pub waiting_for_approval: Vec<String>,
    /// The repository could not be reached or sent a manifest that does not check out.
    pub failed: Vec<String>,
    /// What was updated, for `enten:sources-updated`. Not part of `sources_update_all`'s answer.
    #[serde(skip)]
    pub sources: Vec<UpdatedSource>,
}

/// One source an update replaced, from which version to which.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdatedSource {
    pub id: String,
    pub name: String,
    pub mode: SourceMode,
    pub from: Option<String>,
    pub to: String,
}

/// `enten:sources-updated`: what the daily schedule updated by itself (F85). Sent only when it
/// updated something.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SourcesUpdated {
    pub updated: Vec<UpdatedSource>,
    /// Updates it left for the user in Available: they may reach a new host or run another way.
    pub waiting: u32,
}

/// One source a scheduled check found had just stopped answering, and why (F83).
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StoppedSource {
    pub id: String,
    pub name: String,
    pub mode: SourceMode,
    /// The raw text of its last failure.
    pub error: Option<String>,
    /// `error` sorted for the plain words.
    pub reason: Option<FailReason>,
}

/// `enten:sources-stopped`: the sources a scheduled check found had just stopped answering (three misses in a row
/// now, not before). Sent only when there is one; a source that stays down is not reported again.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SourcesStopped {
    pub stopped: Vec<StoppedSource>,
}

/// One catalogue row for the Available tab (F85).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AvailablePlugin {
    pub id: String,
    pub name: String,
    pub version: String,
    pub mode: String,
    pub lang: String,
    #[serde(rename = "type")]
    pub type_: String,
    pub nsfw: bool,
    pub repo_url: String,
    pub repo_name: String,
    pub installed: bool,
    pub installed_version: Option<String>,
    pub deprecated: Option<String>,
    /// A source installed from this repository, and the index lists a later version of it.
    pub update: bool,
    /// For an update of a source installed from this repository: the hosts its index lists that
    /// the installed version cannot reach (empty when there are none or the index lists none).
    pub new_hosts: Vec<String>,
    /// For such an update: the installed way of running, when the new version runs another way.
    pub was_type: Option<SourceType>,
}

/// One source of `repos_check_updates` (F85): its repository's stored index lists a later version.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PendingUpdate {
    pub mode: Mode,
    pub id: String,
    pub from: String,
    pub to: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Health {
    Ok,
    Slow,
    Failing,
}

/// F33: an 18+ source is only asked when global hide18 is off **and** the source allows 18+. `None` when it may be.
pub fn ineligible(source: &Source, hide18: bool) -> Option<Ineligible> {
    let allowed = || {
        source
            .settings
            .get("allow18")
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
    };
    if !source.nsfw {
        None
    } else if hide18 {
        Some(Ineligible::Hide18)
    } else if !allowed() {
        Some(Ineligible::NotAllowed)
    } else {
        None
    }
}

/// See [`ineligible`].
pub fn source_visible(source: &Source, hide18: bool) -> bool {
    ineligible(source, hide18).is_none()
}
