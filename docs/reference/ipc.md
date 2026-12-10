# IPC contract

Frontend TypeScript and Rust MUST use these exact command and event names. Wire format is JSON, field names `camelCase`.

All commands return `Result<T, IpcError>` where

```ts
type IpcError = { code: string; message: string; details?: unknown };
```

```rust
#[derive(Debug, thiserror::Error, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IpcError { pub code: String, pub message: String, #[serde(skip_serializing_if = "Option::is_none")] pub details: Option<serde_json::Value> }
```

Do not expose raw `sqlx` or `reqwest` errors to the UI.

### What is registered today (checked 9 Dec 2026, HEAD `55cd5e6`)

33 commands are registered in `src-tauri/src/lib.rs`: `settings_get`, `settings_set`, `backup_export`, `backup_import`, `parse_title`, `repos_list`, `repos_add`, `repos_remove`, `repos_refresh`, `sources_list`, `sources_add_feed`, `sources_import_manifest`, `sources_add_local_repo`, `sources_watch_local`, `sources_test`, `sources_install`, `sources_remove`, `sources_set_enabled`, `sources_reorder`, `sources_update_settings`, `search_query`, `search_cancel`, `torrent_add`, `torrent_inspect`, `torrent_list`, `torrent_pause`, `torrent_resume`, `torrent_remove`, `torrent_reorder`, `torrent_set_files`, `intake_list`, `intake_confirm`, `intake_reject`. Every other command below is **planned**; rows marked *planned* in the Sources table belong to the Sources page (F83–F89) or to install-from-file (v1.9). When code and this file disagree on a built command, the code is the source of truth: fix this file.

---

## Commands

### Settings and backup

| Command | Args | Result | Milestone |
|---|---|---|---|
| `settings_get` | none | `Settings` | 01 |
| `settings_set` | `SettingsPatch` | `Settings` | 01 |
| `backup_export` | `{ path: string }` | `{ path: string; bytes: number }` | 01 |
| `backup_import` | `{ path: string; confirm: boolean }` | `{ summary: BackupSummary; applied: boolean }` | 01 |

### Parser (also used internally)

| Command | Args | Result | Milestone |
|---|---|---|---|
| `parse_title` | `{ title: string; mode: Mode }` | `ParsedRelease` | 02 |

### Sources and search

| Command | Args | Result | Milestone |
|---|---|---|---|
| `repos_list` | none | `Repo[]` | 03 |
| `repos_add` | `{ url: string; confirmUnsigned?: boolean }` (built). F85 adds the trust tick on the UI side: the UI calls `repos_preview` first and only calls `repos_add` after the user ticks trust; no extra arg is needed | `Repo` | 03 |
| `repos_remove` | `{ url: string }` | `{ ok: true }` | 03 |
| `repos_refresh` | `{ url?: string }` | `Repo[]` | 03 |
| `sources_list` | `{ mode?: Mode }` | `Source[]` | 03 |
| `sources_add_feed` | `{ url: string; type: "rss" \| "torznab"; apiKey?: string; mode: Mode }` | `Source` | 03 |
| `sources_import_manifest` | `{ path: string; mode?: Mode }` | `Source` | 03 |
| `sources_add_local_repo` | `{ path: string; confirmUnsigned?: boolean }` | `Repo` | 03 |
| `sources_watch_local` | `{ path: string; enabled: boolean }` | `{ ok: true }` | 03 |
| `sources_test` | `{ url: string; type: "rss" \| "torznab"; apiKey?: string } \| { sourceId: string }` | `TestResult` | 03 |
| `sources_install` | `{ repoUrl: string; id: string }` | `Source` | 03 |
| `sources_remove` | `{ id: string }` | `{ ok: true }` | 03 |
| `sources_set_enabled` | `{ id: string; enabled: boolean }` | `Source` | 03 |
| `sources_reorder` | `{ mode: Mode; ids: string[] }` | `Source[]` | 03 |
| `sources_check` *(planned)* | `{ ids: string[]; timeoutSec?: number }` | `SourceHealth[]` (also emits `source_health`; F83, v1.8) | 03 |
| `sources_try_search` *(planned)* | `{ id: string; query: string }` | `{ ok: boolean; ms: number; total: number; items: { name: string; group: string; quality: string; size: string }[]; error?: string }` (F83) | 03 | 03 |
| `sources_health` *(planned)* | `{ mode: Mode }` | `{ id: string; history: number[]; lastError?: string; checkedAt: number }[]` (F83) | 03 |
| `sources_set_prefs` *(planned)* | `{ id: string; prefs: SourcePrefs }` | `SourcePrefs` (F84, F86) | 03 |
| `sources_match_titles` *(planned)* | `{ mode: Mode; from: string; to: string }` | `{ seriesId: number; found: boolean }[]` (F87) | 03 |
| `sources_move_titles` *(planned)* | `{ mode: Mode; from: string; to: string; seriesIds: number[] }` | `{ moved: number; skipped: number[] }` (F87) | 03 |
| `sources_export` *(planned)* | `{}` | `Exported` (`format: "enten-sources"`, no secrets; F88) | 03 |
| `sources_import_read` *(planned)* | `{ text: string }` | `ImportRead` (F88) | 03 |
| `sources_import_apply` *(planned)* | `{ data: Exported; pick: string[]; replace: boolean }` | `{ added: number; updated: number }` (F88) | 03 |
| `sources_update_all` *(planned)* | `{ mode: Mode }` | `{ updated: number; waitingForApproval: string[] }` (F85) | 03 |
| `repos_preview` *(planned)* | `{ url: string }` | `RepoPreview` (F85) | 03 |
| `repos_set_auto_update` *(planned)* | `{ url: string; auto: boolean }` | `Repo` (F85) | 03 |
| `repos_check_updates` *(planned)* | `{}` | `{ mode: Mode; id: string; from: string; to: string }[]` (F85) | 03 |
| `sources_update_settings` | `{ id: string; settings: Record<string, unknown> }` | `Source` | 03 |
| `sources_read_file` *(planned, v1.9)* | `{ path: string }` | `InstallPreview` (`kind: "package" \| "manifest" \| "list" \| "index"`, entries, signer, hosts, warnings); reads only, installs nothing | 03 (Tier 1) / 17 (`.enten` with WASM) |
| `sources_install_package` *(planned, v1.9)* | `{ path: string; pick?: string[]; acceptUnsigned?: boolean }` | `Source[]` | 03 / 17 |
| `sources_permissions` *(planned, v1.9)* | `{ id: string }` | `{ tier: 1 \| 2; hosts: string[]; signer?: string; unsigned: boolean }` (F86 summary) | 03 |
| `search_query` | `{ mode: Mode; query: string; filters: SearchFilters }` | `SearchHandle` | 03 / 07 |
| `search_cancel` | `{ handle: string }` | `{ ok: true }` | 03 |

`search_query` returns immediately with a handle. Results arrive on `enten:search-results`.

### Torrents

| Command | Args | Result | Milestone |
|---|---|---|---|
| `torrent_inspect` | `{ magnet?: string; torrentPath?: string }` | `TorrentMetadata` | 04 / 05 |
| `torrent_add` | `{ magnet?: string; torrentPath?: string; sourceId?: string; seriesId?: number; unitIds?: number[]; fileIndexes?: number[] }` | `Torrent` | 04 |
| `torrent_list` | `{ mode?: Mode }` | `Torrent[]` | 04 |
| `torrent_pause` | `{ id: number }` | `Torrent` | 04 |
| `torrent_resume` | `{ id: number }` | `Torrent` | 04 |
| `torrent_remove` | `{ id: number; deleteFiles: boolean }` | `{ ok: true }` | 04 |
| `torrent_reorder` | `{ ids: number[] }` | `Torrent[]` | 04 |
| `torrent_set_files` | `{ id: number; selected: number[] }` | `Torrent` | 04 / 05 |
| `intake_list` | none | `IntakeItem[]` (F3 open-in-Enten / drop-folder items waiting for a decision) | 04 |
| `intake_confirm` | `{ id: number }` | `Torrent` (inspects + adds through the normal queue, marks the item `added`) | 04 |
| `intake_reject` | `{ id: number }` | `IntakeItem` | 04 |

`torrent_inspect` is metadata-only (`list_only`). The Safety Check runs on this result before `torrent_add` unless `settings.safety.level === "off"` (files are still never auto-executed).

### Safety

| Command | Args | Result | Milestone |
|---|---|---|---|
| `safety_evaluate` | `{ metadata: TorrentMetadata; mode: Mode }` | `SafetyReport` | 05 |
| `safety_scan` | `{ torrentId: number }` | `SafetyReport` | 05 |
| `safety_events` | `{ torrentId?: number; limit?: number }` | `SafetyEvent[]` | 05 |

### Home (F32) — Milestone 07 (tracker payloads: 11 / 14)

| Command | Input | Output | Milestone |
|---|---|---|---|
| `home_list_blocks` | `{ mode: Mode }` | `HomeBlock[]` | 07 |
| `home_save_layout` | `{ mode: Mode; blocks: HomeBlock[] }` | `HomeBlock[]` | 07 |
| `home_reset_layout` | `{ mode: Mode }` | `HomeBlock[]` | 07 |
| `home_block_data` | `{ mode: Mode; blockId: string; refresh?: boolean }` | `HomeBlockPayload` | 07 / 11 |

### Library, series, progress

| Command | Args | Result | Milestone |
|---|---|---|---|
| `library_list` | `{ mode: Mode; tab?: LibraryTab; filters?: LibraryFilters }` | `LibraryItem[]` | 08 |
| `library_scan` | `{ mode?: Mode }` | `{ added: number; missing: number }` | 08 |
| `series_get` | `{ id: number }` | `SeriesDetail` | 08 |
| `series_follow` | `{ id: number; follow: boolean }` | `SeriesDetail` | 08 / 09 |
| `series_set_incognito` | `{ id: number; incognito: boolean }` | `SeriesDetail` | 13 |
| `progress_set` | `{ unitId: number; positionS?: number; page?: number; fraction: number; completed?: boolean }` | `Progress` | 08 |
| `history_list` | `{ mode: Mode; cursor?: number }` | `HistoryPage` | 13 |
| `player_open` | `{ fileId: number; startS?: number }` | `{ launched: true; player: string }` | 08 |

### Rules

| Command | Args | Result | Milestone |
|---|---|---|---|
| `rules_get` | `{ seriesId: number }` | `FollowRule` | 09 |
| `rules_save` | `FollowRule` | `FollowRule` | 09 |
| `rules_dry_run` | `{ seriesId: number }` | `RuleDecision[]` | 09 |
| `rules_run_now` | `{ seriesId?: number }` | `{ queued: number }` | 09 |

### Sync

| Command | Args | Result | Milestone |
|---|---|---|---|
| `sync_accounts` | none | `SyncAccount[]` | 11 |
| `sync_connect` | `{ service: "anilist" \| "mal" \| "kitsu" }` | `{ started: true }` — OAuth finishes on `enten:sync-auth` | 11 |
| `sync_disconnect` | `{ service: "anilist" \| "mal" \| "kitsu" }` | `{ ok: true }` | 11 |
| `sync_now` | `{ service?: string }` | `{ started: true }` | 11 |
| `sync_resolve` | `{ conflictId: number; resolution: "local" \| "remote" \| "dismissed" }` | `SyncConflict` | 11 |

### Reader

| Command | Args | Result | Milestone |
|---|---|---|---|
| `reader_open` | `{ fileId: number }` | `ReaderSession` | 10 |
| `reader_list_pages` | `{ fileId: number }` | `ReaderPage[]` | 10 |

---

## Events

Listen with `listen(name, handler)` from `@tauri-apps/api/event`.

| Event | Payload | Rate / when |
|---|---|---|
| `enten:torrent-stats` | `{ items: TorrentStats[] }` | 1 Hz while any torrent is active |
| `enten:torrent-event` | `{ id: number; kind: "metadata" \| "queued" \| "state" \| "completed" \| "error"; torrent: Torrent }` | on change |
| `enten:download-completed` | `{ id: number; seriesId?: number; unitIds: number[] }` | on completion after Safety pass and library move |
| `enten:safety-status` | `SafetyReport` | after inspect, after scan, on policy skip |
| `enten:search-results` | `{ handle: string; status: "partial" \| "done" \| "error"; items: SearchHit[]; errors?: IpcError[] }` | streaming |
| `enten:source-health` | `{ sourceId: string; health: Health }` | after each probe |
| `enten:sync-auth` | `{ service: string; ok: boolean; username?: string; error?: IpcError }` | OAuth finished |
| `enten:sync-event` | `{ service: string; phase: string; counts?: Record<string, number> }` | during sync |
| `enten:notification` | `AppNotification` | when a notification is stored |

---

## Shared types (must match on both sides)

See also `docs/reference/SPEC-technical.md`. Abbreviated here so every milestone uses the same names.

```ts
type Mode = "anime" | "manga";
type ThemeBase = "light" | "dark" | "system";
type PaletteId =
  | "shu" | "ai" | "matcha" | "sakura" | "kinzumi"
  | "jazz" | "jazz-night" | "tokyo" | "tokyo-jazz" | "tokyo-night" | "tokyo-jazz-night";
type SafetyLevel = "strict" | "balanced" | "off";

interface ParsedRelease {
  kind: "anime" | "manga";
  title: string;
  altTitles: string[];
  season?: number;
  episodes?: { start: number; end: number };
  chapters?: { start: number; end: number };
  volumes?: { start: number; end: number };
  isBatch: boolean;
  resolution?: string;
  videoCodec?: string;
  source?: string;
  audio?: string;
  subsLang?: string;
  group?: string;
  version?: number;
  crc?: string;
  extension?: string;
  extras: string[];
}

interface TorrentMetadata {
  infohash: string;
  name: string;
  totalBytes: number;
  files: { index: number; path: string; sizeBytes: number }[];
}

interface SafetyReport {
  infohash: string;
  torrentId?: number;
  level: SafetyLevel;
  blocked: boolean;
  files: {
    index: number;
    path: string;
    sizeBytes: number;
    decision: "allow" | "deselect" | "warn" | "block";
    reason?: string;
  }[];
  scan?: { scanner: string; decision: "pass" | "fail" | "scan_unavailable"; detail?: string };
}
```


interface HomeBlock {
  id: string;
  mode: Mode;
  position: number;
  type:
    | "hero"
    | "continue"
    | "followed_new"
    | "source_latest"
    | "recently_downloaded"
    | "airing_today"
    | "tracker_trending"
    | "tracker_seasonal"
    | "tracker_list";
  config: {
    title?: string;
    layout: "hero" | "carousel" | "grid" | "list";
    limit: number;
    sourceId?: string;
    query?: string;
    filters?: SearchFilters;
    listKind?: "planning" | "current";
    provider?: "anilist" | "mal" | "kitsu";
  };
}

interface HomeBlockPayload {
  blockId: string;
  stale: boolean;
  fetchedAt: number;
  items: Array<{
    seriesId?: number;
    sourceId?: string;
    title: string;
    subtitle?: string;
    poster?: string;
    magnet?: string;
    infohash?: string;
    safetyBadge?: "clean" | "skipped" | "blocked" | "unchecked";
  }>;
  emptyReason?: "no_source" | "no_items" | "no_tracker" | "offline_empty" | "error";
  error?: string;
}

Full `Settings` is `docs/reference/settings.schema.json`.
