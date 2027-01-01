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

### What is registered today

`src-tauri/src/lib.rs` is the list of what exists; [`../STATUS.md`](../STATUS.md) keeps the count. Every registered command is described below. These parts are **specified, not built**: `series_set_incognito` and `history_list` of *Library, series, progress*, *Sync*, *Reader*, *Stats road and Recap*, *Library, Following and people*, and the v1.16 (RC-19) commands.

## Commands

### Settings and backup

| Command | Args | Result | Milestone |
|---|---|---|---|
| `settings_get` | none | `Settings` | 01 |
| `settings_set` | `SettingsPatch` | `Settings` | 01 |
| `backup_export` | `{ path: string }` | `{ path: string; bytes: number }` | 01 |
| `backup_import` | `{ path: string; confirm: boolean }` | `{ summary: BackupSummary; applied: boolean }`. With `confirm` it first makes a backup of what is there | 01 |
| `backup_list` | `{ folder: string \| null }`: the one that was picked for them | `Backup[]`, the newest first: the ones Enten made by itself, in its own folder and in that one. `Backup`: `{ path: string; why: "time" \| "update" \| "restore"; createdAt: number; bytes: number; app: string; device: string; counts: { series: number; rules: number; sources: number; history: number } }` | 08 |
| `backup_trouble` | — | `BackupTrouble \| null`, what was wrong the last time Enten looked: `{ kind: "away" \| "failed"; detail: string \| null }`. `away`: the picked folder (`detail`) is not there and they are made in Enten's own; `failed`: there was none, and why | 08 |
| `backup_now` | `{ folder: string \| null }` | `{ path: string; bytes: number }`: one more, there or in Enten's own folder. Errors: `invalid_args`, `folder_offline` | 08 |
| `app_restart` | — | `null`. Closes Enten and opens it again: a restore takes its place at the start | 08 |
| `drop_file` | the file's bytes as the raw request body, its name in the `x-file-name` header (`encodeURIComponent`) | `string`: where it was saved, for the commands that read a path (`torrent_inspect`, `backup_import`, `sources_read_file`). Only the extension is kept from the name; `<app data>/dropped/` is emptied at every start. `drop_kind` (not a `.torrent`, `.json`, `.enten`, `.enten-backup`, `.tachibk` or `.zip`), `drop_size` | 07 (F171) |

### Parser (also used internally)

| Command | Args | Result | Milestone |
|---|---|---|---|
| `parse_title` | `{ title: string; mode: Mode }` | `ParsedRelease` | 02 |

### Sources and search

| Command | Args | Result | Milestone |
|---|---|---|---|
| `repos_list` | none | `Repo[]` (`{ url; name; signed; publicKey; pluginCount; local; fetchedAt: number \| null; autoUpdate: boolean \| null; problem: { kind: "keyChanged" \| "unsignedNow" \| "badSignature" \| "failing"; since: number; error: string; reason?: FailReason; fingerprint?: string } \| null }`; `fetchedAt` is when the index was last fetched or read, in Unix seconds; `autoUpdate` null follows `sources.autoUpdate`; `problem` is why the last refresh failed (migration 0014; `since` is when the run of failures began, `error` the raw text, `reason` its kind for `failing`, `fingerprint` the new key's for `keyChanged`), null once a refresh is good) | 03 |
| `repos_add` | `{ url: string; confirmUnsigned?: boolean }` (built). F85 adds the trust tick on the UI side: the UI calls `repos_preview` first and only calls `repos_add` after the user ticks trust; no extra arg is needed | `Repo` | 03 |
| `repos_remove` | `{ url: string }` | `{ ok: true }` | 03 |
| `repos_refresh` | `{ url?: string }` | `Repo[]` (every repository is read again, a local folder's index from the folder, checked against its pinned key like a remote one; the first failure is returned as the error). A repository that updates by itself (its `autoUpdate`, else `sources.autoUpdate`) then installs the later version its index lists for each source installed from it, except one that may reach a host the installed version could not or runs another way, which waits in Available (F85). The schedule does the same once a day for remote repositories; the folder watcher (`sources_watch_local`) reads a local folder's index again when it changes | 03 |
| `sources_list` | `{ mode?: Mode; all?: boolean }` | `Source[]` (18+ sources that Search passes over are left out unless `all` is `true`, which only the Sources page sends; `ineligible: "hide18" \| "notAllowed" \| null` says why it passes over one: `security.hide18` is on, or the source's own *Allow 18+ results* is off, D-81; `pinned` is the source's *Always ask*, `source_prefs.pin`; `foundCount` / `foundAt` (Unix seconds or `null`) are how many downloads were added from its search results and when the last was, kept when the downloads are removed (`source_prefs.found_count` / `found_at`, see `torrent_add`); `searchesCompared` / `searchesAdded` are the finished searches it answered while another source answered too and something was found, and how many of those it had a release no other source had (`source_prefs.compared_count` / `added_count`, migration 0016, counted by `search_query`); `titleCount` is how many followed titles name it in `follow_rules.source_ids`, a rule with `[]` (every source) not counted; `waitsToAnswer`: it rests until it answers again; `keys: { key: string; label: string; set: boolean; required: boolean }[]` are the keys it can be given, never their values; `unsigned`: from an unsigned repository, or installed from a file with no pinned signer (a feed added in Enten, id `user.…`, is not); `lang` is the manifest's language, a BCP 47 tag or `multi` | 03 |
| `sources_add_feed` | `{ url: string; type: "rss" \| "torznab"; apiKey?: string; mode: Mode }` | `Source` | 03 |
| `sources_import_manifest` | `{ path: string; mode?: Mode }` | `Source` | 03 |
| `sources_add_local_repo` | `{ path: string; confirmUnsigned?: boolean }` | `Repo` | 03 |
| `sources_watch_local` | `{ path: string; enabled: boolean }` | `{ ok: true }` | 03 |
| `sources_test` | `{ url: string; type: "rss" \| "torznab"; apiKey?: string } \| { sourceId: string }` | `TestResult` | 03 |
| `sources_install` | `{ repoUrl: string; id: string }` | `Source` (from a local folder it also reads the folder's index again) | 03 |
| `sources_remove` | `{ id: string }` | `{ ok: true }` | 03 |
| `sources_set_enabled` | `{ id: string; enabled: boolean; untilItAnswers?: boolean }` | `Source` (`untilItAnswers` with `enabled: false` rests it only until the schedule gets three answers in a row, see `enten:sources-back`; every other call takes that back) | 03 |
| `sources_set_key` | `{ id: string; key: string; value: string }` | `Source` (F86, 26 Dec 2026: stores the value of a `secret` setting in the OS keychain, an empty one removes it; a Torznab feed's address gets a place for it; `no_such_key` when the source has no such setting) | 03 |
| `sources_reorder` | `{ mode: Mode; ids: string[] }` | `Source[]` | 03 |
| `sources_check` *(planned)* | `{ ids: string[]; timeoutSec?: number }` | `SourceHealth[]` (also emits `source_health`; F83, v1.8; empty `ids` means every enabled source that is not ineligible, D-81) | 03 |
| `sources_try_search` *(planned)* | `{ id: string; query: string }` | `{ ok: boolean; ms: number; total: number; items: { name: string; group: string; quality: string; sizeBytes: number \| null }[]; error?: string; reason?: FailReason; releases: string[][]; resolutions: string[]; newestOnly: boolean }` (F83; `releases`: per release, its infohash and `name:` with only letters and digits, one in common makes it the same one; `newestOnly`: the source cannot be searched, so its newest were matched by title; an ineligible source is refused with `source_ineligible`, D-81) | 03 | 03 |
| `sources_health` | `{ mode: Mode }` | `{ id: string; history: number[]; lastError?: string; lastReason?: FailReason; checkedAt: number; checkCount: number; answeredPct: number; medianMs: number \| null; lastLatencyMs: number \| null; lastOk: boolean; checks: { at: number; ok: boolean; latencyMs: number \| null; error: string \| null; reason: FailReason \| null }[] }[]` (F83; `error` / `lastError` are the raw text, shown under the sheet's *Details*; `FailReason` = `{ kind: "timeout" | "http" | "badKey" | "badFeed" | "badJson" | "noHost" | "unreachable" | "tls" | "blockedHost" | "tooLarge" | "brokenSource" | "needsLater" | "other"; status?: number; seconds?: number }` is that text sorted by `sources/fail.rs` for the plain words, also for checks stored before it existed; the last 96 checks: `history` padded with zeros on the left to 96, `checks` oldest first, unpadded; `checkCount`, `answeredPct` and `medianMs`, like the status in `sources_list`, count only the newest 24) | 03 |
| `sources_set_prefs` | `{ id: string; prefs: SourcePrefs }` | `SourcePrefs` (F84, F86). `SourcePrefs` (also from `sources_get_prefs`): `{ pin; useFor; lang; quality; groups; allowNsfw; rateRps; trustedOnly; minSeeders; categories: string[]; categoryChoices: { id; label; mode: "anime" \| "manga" \| null; default: boolean }[] }`. `categories` are the category ids Search asks (kept in `settings_json`, like `trustedOnly`; ids the manifest no longer has are dropped, and a shared list may name them by label); empty asks the manifest's default for the mode. `categoryChoices` (the manifest's categories for the source's mode) is read only and ignored on save | 03 |
| `sources_match_titles` | `{ mode: Mode; from: string; to: string }` | `{ seriesId: number; title: string; found: boolean }[]` (F87; the followed titles whose rule names `from`, by title; `found` when a search on `to` for one of the title's first two `search_terms` returns a release within `sources.timeout`; `from` and `to` the same is an error) | 03 |
| `sources_move_titles` | `{ mode: Mode; from: string; to: string; seriesIds: number[] }` | `{ moved: number; skipped: number[] }` (F87; one transaction: `from` is replaced by `to` in place in each rule's `source_ids`, never twice; `skipped` are ids whose rule no longer names `from`; both sources must belong to `mode`) | 03 |
| `sources_export` *(planned)* | `{}` | `Exported` (`format: "enten-sources"`, no secrets; F88) | 03 |
| `sources_export_save` | `{ path: string; data: Exported }` | `{ ok: true }` (*Save as file*, F88, approved by Yassett on 26 Dec 2026: writes the ticked list to the path picked in the save dialog, through `<name>.json.part` so a failed write keeps the old file. Errors: `share_name` for a path that is not absolute or does not end in `.json`, `import_invalid`, `disk_io`) | 03 |
| `sources_import_read` *(planned)* | `{ text: string }` | `ImportRead` (F88) | 03 |
| `sources_import_apply` *(planned)* | `{ data: Exported; pick: string[]; replace: boolean }` | `{ added: number; updated: number; skipped: number }` (F88; `skipped`: picked rows that need their repository or a manifest. `replace` fails with `import_empty` and changes nothing when no picked row can be kept or added) | 03 |
| `sources_available` | `{ mode: Mode }` | `AvailablePlugin[]` (`{ id; name; version; mode; lang; type; nsfw; repoUrl; repoName; installed; installedVersion: string \| null; deprecated: string \| null; update: boolean; newHosts: string[]; wasType: SourceType \| null }`, F85 Available: every source the stored indexes list for the mode, 18+ ones too whatever `security.hide18` says (D-81). `update`: installed from that repository, and the index lists a later version (numbers compared in turn, `1.0.10` after `1.0.9`; an index behind what is installed offers nothing). For such an update, `newHosts` are the hosts the index lists that the installed version cannot reach and `wasType` the installed way of running when the index names another; both come from the index, so an index without `hosts` says nothing and the manifest still decides) | 03 |
| `sources_update_all` | `{ mode: Mode }` | `{ updated: number; waitingForApproval: string[]; failed: string[] }` (F85 *Update all*: each installed source of the mode whose own repository's stored index lists another version, by the auto-update rule; `waitingForApproval` are the ids whose new version may reach a new host or runs another way, `failed` those that could not be fetched or did not match the index; 18+ sources are updated like any other, D-81) | 03 |
| `repos_preview` | `{ url: string }` | `RepoPreview` (F85; reads only). Besides what the index holds: `publicKey` (the key it names), `signatureBroken` (it carries a signature that does not verify with its own key), and for a repository already added `pinned: { signed; fingerprint }`, which the page compares with `signed` / `fingerprint` to ask again after a key change | 03 |
| `repos_trust_key` | `{ url: string; publicKey: string \| null }` | `Repo` (F85, 25 Dec 2026: fetches the index again and pins `publicKey` only if the index names that key and is signed with it; `null` accepts an index that is no longer signed. Anything else, such as a key that changed again since the preview, is refused with `repo_key_moved`. A repository that updates by itself then applies the updates that waited) | 03 |
| `repos_set_auto_update` | `{ url: string; auto: boolean }` | `Repo` (F85; `repo_prefs`, migration 0012; removing the repository forgets it) | 03 |
| `repos_check_updates` | `{}` | `{ mode: Mode; id: string; from: string; to: string }[]` (F85: each installed source whose own repository's stored index lists a later version (as `update` in `sources_available`), once per mode it serves; reads the stored indexes only, so *Check for updates* calls `repos_refresh` first; 18+ sources are included, D-81) | 03 |
| `sources_update_settings` | `{ id: string; settings: Record<string, unknown> }` | `Source` | 03 |
| `sources_read_file` *(v1.9)* | `{ path: string }` | `InstallPreview`: `{ kind: "package" \| "manifest" \| "list" \| "index"; name: string \| null; signed: boolean; signer: string \| null; entries: { id; name; mode; lang; type; tier: 1 \| 2; hosts: string[]; nsfw: boolean; version: string \| null; installed: boolean; installedVersion: string \| null; blocked: "wasm" \| "needs_repo" \| "missing" \| "dropped" \| "key_changed" \| "unsigned_now" \| null }[]; warnings: ("unsigned" \| "wasm" \| "dropped_index")[] }`. Sniffed by content (a zip is a package), at most 20 MB; reads only, installs nothing, contacts nothing. `signer` is the key fingerprint (`xxxx xxxx xxxx xxxx`). A list carries no code, so it has no `unsigned` warning. Errors: `package_invalid` (`details.reason`), `package_signature` | 03 (Tier 1) / 18 (`.enten` with WASM) |
| `sources_install_package` *(v1.9)* | `{ path: string; pick?: string[]; acceptUnsigned?: boolean }` | `Source[]` (what it installed or updated). Reads the file again. A manifest or package installs as a user-added source; a list goes through `sources_import_apply` (add, never replace); an index adds its folder as a local repository and installs the picked plugins (refused for a dropped copy, which has lost its folder). A signed package pins its author key on the first install (`sources.signer_fp`, migration 0013); another key, or an unsigned copy over a pinned source, is `package_key_changed` until the source is removed. A manifest whose id starts with `user.` (kept for feeds added in Enten) is `package_invalid`, here and in `sources_import_manifest`. Errors: `package_unsigned_needs_confirm`, `package_key_changed`, `wasm_unsupported_abi` ("This extension needs a later Enten."), `package_invalid`, `package_signature`, `unsigned_repo` | 03 / 18 |
| `sources_permissions` | `{ id: string }` | `{ tier: 1 \| 2; hosts: string[]; signer?: string; unsigned: boolean }` (F86 summary). `hosts` is `permissions.hosts`, or the host of `endpoints.base`; `signer` is the key fingerprint of its signed repository, or of the author key pinned at a file install | 03 |
| `search_query` | `{ mode: Mode; query: string; filters: SearchFilters }` | `SearchHandle` (each source is asked in its default category for the mode; with `audio` or `subs` set, Nyaa is asked with the language words as an `(a\|b)` group, and Spanish or multi-sub filters ask every anime or literature category) | 03 / 07 |
| `search_cancel` | `{ handle: string }` | `{ ok: true }` | 03 |
| `search_signs` | `{ mode: Mode; shown: { key: string; hit: SearchHit }[] }` | `ReleaseSigns[]` (F189, `trackers-rules.md` §11; only results of which something is known, at most 2000 are looked at) | 09 |
| `series_match` | `{ mode: Mode; query: string }` | `SeriesMatch \| null` (F2; `null` when the query names no series, such as a group or a quality) | 07 |
| `series_match_pick` | `{ mode: Mode; query: string; seriesRef: SeriesRef }` | `SeriesMatch` (F2 *Pick series*; it must be one of the query's `named`) | 07 |
| `series_match_forget` | `{ mode: Mode; query: string }` | `null` (F2; drops the pick, Enten guesses again) | 07 |
| `series_by_genre` | `{ mode: Mode }` | `GenreShelf[]` (Search's *Wander by genre*: eight AniList genres in tile order, each with its six most popular non-adult series in the mode) | 07 |
| `series_season` | `{ mode: Mode; season: "winter" \| "spring" \| "summer" \| "fall"; year: number }` | `(SeriesCard & { starts: PartialDate \| null; ends: PartialDate \| null; mine: boolean; score: number \| null; trailer: { site: "youtube" \| "dailymotion"; id: string } \| null })[]`, the most awaited first, at most 50 (F28, 26 Dec 2026: what starts in that season on AniList, no 18+; for manga, what starts in those three months; cached a day; `PartialDate` is `{ year; month; day }`, each `number \| null`; `mine` is in the library or followed; `score` is the tracker's average, 0–100; `trailer` is where it is, and nothing of it is loaded, D-124) | 07 |
| `saved_searches_list` | `{ mode: Mode }` | `SavedSearch[]` (F70, newest first) | 07 |
| `saved_searches_add` | `{ mode: Mode; query: string; filters: object }` | `SavedSearch[]` (saving a saved query again replaces its filters and keeps its bell; at most 50 per mode) | 07 |
| `saved_searches_remove` | `{ mode: Mode; id: number }` | `SavedSearch[]` | 07 |
| `saved_searches_notify` | `{ mode: Mode; id: number; notify: boolean }` | `SavedSearch[]` (the bell; the F5 poll raises the notification) | 07 |

`search_query` returns immediately with a handle. Results arrive on `enten:search-results`. A source whose `use` is *Auto-download* is not asked. With `sources.searchMode = "ordered"` (F84) the sources outside *Always ask* are asked one at a time in the user's order, each for at most `sources.timeout`, and the line stops at the first source with at least one release that passes its own rules and the filters; *Always ask* sources (`Source.pinned`) go out at the start. `search_collect` (the stalled swap) always asks every source at once. A search of the user also asks for the other names of the series and for the number counted the other way (`trackers-rules.md` §9, F187), unless `filters.exact` is `true`; the event says which in `also`. `search_collect` never does. `SearchHit.rank` carries the source's own preferences (quality, groups, language) and sorts before trust and seeders.

`series_match` asks the main tracker (`trackers-rules.md` §2); in Local it only looks at what is here. With AniList that is anonymous (one GraphQL search, everything with that name up to fifty, cached in memory for 24 h, one request every 2 s, through the F100 proxy). `series_by_genre` shares that client, spacing and cache: one request asks every genre at once (an aliased `Page` per genre, `sort: POPULARITY_DESC`), and each genre is then cached on its own. The genres are AniList's own names (`Fantasy`, `Drama`, `Action`, `Supernatural`, `Mystery`, `Romance`, `Sci-Fi`, `Comedy`); torrent sources cannot search by genre, so a tile lists series and picking one searches the sources for its romaji title. *Fresh from your sources* needs no command of its own: it is `search_query` with an empty query, which asks each source for its newest page. Between two entries with the same confidence, the one in more people's lists goes first. Confidence ≥ 0.85 links by itself; 0.5 to 0.85 shows *Pick series*; below 0.5 is `null`. Only a pick is stored: it writes the `series` row and a `series_aliases` row (`source = 'user'`) for the normalized title. Times are Unix milliseconds.

```ts
type GenreShelf = { genre: string; series: SeriesCard[] };

// A series by the ID a tracker has for it (trackers-rules.md §4). For MyAnimeList and Kitsu it only counts with a mode.
// One of a tracker that is not the main one, and that Enten does not know yet, is `tracker_unavailable`.
type SeriesRef = { provider: "anilist" | "mal" | "kitsu"; id: string };   // series_open also takes the words of a Kitsu link as its id

type SeriesCard = {
  seriesRef: SeriesRef | null;        // null: no tracker was asked about it
  seriesId: number | null; title: string; titleRomaji: string | null; titleNative: string | null;
  titleEnglish: string | null;        // `title` can be the user's own, so search and match by these (D-79)
  format: string | null; status: string | null; season: string | null; year: number | null;
  episodes: number | null; chapters: number | null; volumes: number | null;
  cover: string | null; coverColor: string | null; banner: string | null; studio: string | null; genres: string[];
  nextAiring: { at: number; unit: number; about: boolean } | null;   // about: worked out, nobody said it
};
type SeriesMatch = {
  series: SeriesCard; confidence: number; linked: boolean; picked: boolean;
  candidates: { series: SeriesCard; confidence: number }[];   // AniList's top five: the guess is made from these, as for a release
  named: SeriesCard[];                // everything with that name, best first, at most fifty; `series` is among them
};
type SavedSearch = { id: number; mode: Mode; query: string; filters: Record<string, unknown>; notify: boolean; createdAt: number };
```

### Torrents

| Command | Args | Result | Milestone |
|---|---|---|---|
| `torrent_inspect` | `{ magnet?: string; torrentPath?: string; torrentUrl?: string }` | `TorrentMetadata` | 04 / 05 |
| `torrent_add` | `{ magnet?: string; torrentPath?: string; torrentUrl?: string; sourceId?: string; fileIndexes?: number[] }` | `Torrent` (`save_path` from `folders.<mode>`; `DiskReserve { needGb, freeGb }` when the F102 preflight fails, using `storage.reserveGb`, default 15). `sourceId` (built 25 Dec 2026, sent by Search's *Get*): the source whose search result it is; once the torrent is added it is written to `torrents.source_id` if that is empty, and only then counted in `source_prefs.found_count` / `found_at` (migration 0015), so the same torrent added again counts once; an unknown source is ignored and never fails the add. Also takes `seriesId?` and `share?` (see *Library, series, progress*) | 04 |
| `torrent_list` | `{ mode?: Mode }` | `Torrent[]` | 04 |
| `torrent_pause` | `{ id: number }` | `Torrent` | 04 |
| `torrent_resume` | `{ id: number }` | `Torrent` | 04 |
| `torrent_remove` | `{ id: number; deleteFiles: boolean }` | `{ ok: true }` | 04 |
| `torrent_reorder` | `{ ids: number[] }` | `Torrent[]` | 04 |
| `torrent_set_files` | `{ id: number; selected: number[] }`, every file it should have | `Torrent`. A finished download goes back to `downloading` or `queued` with only the files that are not in `here`; what it brought stays as it is, and it is shared again once it is done, if it was. Without new files, one that was getting more is finished again. A file in `refused` is left out. `restore_busy` while the Safety Check runs, `disk_reserve` as in `torrent_add` | 04 / 05 |
| `torrent_start_now` | `{ id: number }` | `Torrent` (starts a queued or paused torrent even when every slot is taken) | 07 |
| `torrent_set_options` | `{ id: number; options: TransferOptions }` | `Torrent` (migration 0009) | 07 (F82) |
| `torrent_details` | `{ id: number }` | `TorrentDetails`, asked once a second while the detail sheet is open | 07 (F82) |
| `downloads_pause_all` | none | `{ paused: true }` | F82 |
| `downloads_resume_all` | none | `{ paused: boolean }` | F82 |
| `downloads_pause_all_status` | none | `{ paused: boolean }` | F82 |
| `intake_list` | none | `IntakeItem[]` (F3 open-in-Enten / drop-folder items waiting for a decision) | 04 |
| `intake_confirm` | `{ id: number }` | `Torrent` (inspects + adds through the normal queue, marks the item `added`) | 04 |
| `intake_reject` | `{ id: number }` | `IntakeItem` | 04 |

`torrentUrl` is a source's `.torrent` link (`SearchHit.torrentUrl`), used only when neither `magnet` nor `torrentPath` is given. The backend fetches it through the source proxy (http or https, at most 8 MB, 20 s) into `<app data>/fetched/`, keeps it 30 minutes so inspect and add fetch it once, and reads it like a `torrentPath`; a failed fetch is `torrent_url`. Search's Get starts from the link `downloads.getFrom` names and tries the other on `torrent_url` or `torrent_metadata`. Every torrent, from a magnet too, keeps a copy at `torrents/<infohash>.torrent` so a restart, or sharing, can re-add it; `torrent_remove` deletes it.

`torrent_inspect` is metadata-only (`list_only`). The Safety Check runs on this result before `torrent_add` unless `settings.safety.level === "off"` (files are still never auto-executed).

```ts
type TransferOptions = {
  limitKbps: number | null; // KiB/s, under the global limit
  priority: "high" | "normal" | "low";
  seedUntil: "default" | "ratio1" | "ratio2" | "hours48" | "never"; // default = the goal in Settings
  share: boolean | null; // share it once it is in the library; null follows downloads.shareWhenDone
};
type TorrentDetails = {
  magnet: string;
  folder: string | null; // null until the files passed the Safety Check
  pieces: {
    total: number; have: number; pieceBytes: number;
    piecesPerCell: number; cells: number[]; // how much of each cell is here, in percent
    files: { index: number; firstPiece: number; endPiece: number; readyBytes: number }[]; // endPiece is one past the last
  } | null; // null while it is not in the session or its files are being checked
  peers: { address: string; client: string | null; downBytes: number; upBytes: number; incoming: boolean }[];
  trackers: string[];
  dhtNodes: number | null; // null when DHT is off or the torrent is private
  private: boolean;
  here: number[]; // indexes of the files it brought already; not `selected` while it gets others
  refused: number[]; // indexes of the files the Safety Check keeps out
};
```

### Direct downloads (F64, the queue) — Milestone 07

Files that come straight from a host by link (`engine/direct/`, migration 0010). They need the app unlocked.

| Command | Args | Result | Milestone |
|---|---|---|---|
| `direct_inspect` | `{ mode: Mode; url: string }` | `TorrentMetadata` for `safety_evaluate`; nothing is added | 07 |
| `direct_add` | `{ mode: Mode; url: string }` | `DirectTransfer` (a link that is already here is not added twice) | 07 |
| `direct_list` | `{ mode?: Mode }` | `{ hold: "pauseAll" \| "vpn" \| "power" \| "gaming" \| "away" \| null; transfers: DirectTransfer[] }` (`hold` is why nothing direct may run now; the rows stay queued and start again on their own) | 07 |
| `direct_pause` / `direct_resume` | `{ id: number }` | `DirectTransfer` (resume also retries one that stopped on an error, but not one the Safety Check holds) | 07 |
| `direct_move_first` | `{ id: number }` | `DirectTransfer` (first in line; its mode's `downloads.queueOrder` becomes `manual`) | 07 |
| `direct_remove` | `{ id: number; deleteFile: boolean }` | `{ ok: true }` (only a finished file can stay on disk) | 07 |

```ts
type DirectTransfer = {
  id: number; url: string; host: string; name: string;
  state: TorrentState; // never "metadata" or "seeding"
  queuePos: number | null; sizeBytes: number | null; doneBytes: number;
  resumable: boolean; // false: a pause starts it over
  error: string | null; addedAt: number; completedAt: number | null;
  boosted: boolean; folder: string | null; // null until it passed the Safety Check
};
// `error` is also a mark on a row that is not in `error`: "waiting_space" on a queued one (no room on the disk yet), and
// "waiting_connection" on a downloading one (its host cannot be reached right now; it tries again by itself, every 60 s at most).
```

### Network, power and seeding (F93–F96, F100–F104) — Milestone 04 follow-up (04b) / 07 (v1.11)

| Command | Args | Result | Milestone |
|---|---|---|---|
| `net_interfaces` | — | `{ name: string; label: string; up: boolean; vpnLikely: boolean }[]` (adapters for the bind picker; Android returns the system VPN state only) | 04b |
| `net_guard_status` | — | `{ enabled: boolean; iface: string \| null; up: boolean; holding: boolean; since: number }` | 04b |
| `net_check_run` | — | `{ handle: string }`; steps stream on `enten:net-check`. **Passive (D-56):** the port step reads the engine's inbound-connection counter (peers that connected to us in the last hour) and the UPnP / NAT-PMP mapping status; it never calls an outside service | 07 |
| `blocklist_list` | — | `Blocklist[]` | 04b |
| `blocklist_add` | `{ src: string; kind: "url" \| "file" }` | `Blocklist` (`{ id, name, src, kind, enabled, ranges, updatedAt }`; `BadBlocklist` if it doesn't parse) | 04b |
| `blocklist_remove` / `blocklist_toggle` | `{ id }` / `{ id; enabled: boolean }` | `Blocklist[]` | 04b |
| `blocklist_refresh` | `{ id?: string }` | `Blocklist[]` (`BadBlocklist` names each list that failed; those keep their old copy, the others are updated) | 04b |
| `blocklist_stats` | — | `{ ranges: number; blockedSession: number }` | 04b |
| `proxy_test` | `{ proxy: ProxySettings; password?: string }` | `{ ok: boolean; latencyMs?: number; error?: IpcError }` (password goes to the keychain `enten:proxy` on save, never settings.json) | 04b |
| `power_status` | — | `{ onBattery: boolean; batteryPct: number \| null; batterySaver: boolean; metered: boolean; applied: "none" \| "throttle" \| "pause"; reason: "gaming" \| "away" \| "metered" \| "battery" \| "week" \| null; capKbps: number \| null; gaming: boolean; game: string \| null; gamesSupported: boolean; idleSupported: boolean; away: boolean; week: "full" \| "slow" \| "paused" \| null; weekUntil: number \| null; weekSkippedUntil: number \| null }`. Also the `enten:power` event, sent when any field changes. `gaming`: Gaming mode is on now, whatever `reason` names first; `game`: the file name of the game that *Auto* found. `reason`/`capKbps`/`away` cover F82 Gaming mode and *Only download while idle* (`bandwidth.*`). `week` is what this half hour says (F29), `null` while the schedule is off; `weekUntil` when another speed begins; `weekSkippedUntil` while *Full speed for 1 h* runs | 04b, 07 |
| `stalled_list` | — | `StalledOffer[]` (`{ torrentId; since; seeders: 0; candidate: SearchHit & { safety: SafetyReport } \| null }`) | 07 |
| `stalled_swap` / `stalled_keep` | `{ torrentId }` | `Torrent` (swap = add the candidate, pause the stalled one until it finishes, then remove it, files kept) / `{ ok: true }` | 07 |
| `disk_status` | `{ path?: string }` | `{ freeGb: number; totalGb: number; reserveGb: number; waiting: number[]; drive: string; pictures?: { files: number; bytes: number } }` (`pictures`: the covers and wide pictures kept for the library, only without `path`, D-88; `path`: that folder, or the nearest one above it that is there; without it, the download folder. `drive` is the same for two folders when a move between them needs no copy) | 04b |
| `qb_detect` | — | `{ found: boolean; path: string \| null; version?: string }` (qBittorrent `BT_backup` folder: `%LOCALAPPDATA%\qBittorrent\BT_backup`, `~/Library/Application Support/qBittorrent/BT_backup`, `~/.local/share/qBittorrent/BT_backup`) | 07 |
| `qb_scan` | `{ path?: string }` | `QbItem[]` (`{ infohash; name; savePath; sizeBytes; progress; state: "seeding" \| "done" \| "partial" \| "missing"; category?; tags[] }`) | 07 |
| `qb_import` | `{ infohashes: string[]; keepSeeding: boolean; matchLibrary: boolean; path?: string }` (`path`: the folder given to `qb_scan`) | `{ imported: number; skipped: { infohash; reason }[] }` (adds with the existing `save_path` + fast-resume, then rechecks files in place; nothing is re-downloaded; existing infohashes are skipped) | 07 |

New `IpcError` variants: `DiskReserve { needGb, freeGb }`, `BadBlocklist`, `ProxyFailed`, `GuardHolding` (a resume while the guard holds), `QbNotFound`.

### Desktop integration (F97–F99, F105–F107) — Milestone 06c (v1.11)

| Command | Args | Result | Milestone |
|---|---|---|---|
| `desktop_status` | — | `{ tray: boolean; trayAvailable: boolean; autostart: boolean; shortcuts: { show: string; pauseAll: string; registered: boolean } }` | 06c |
| `desktop_set_autostart` | `{ enabled: boolean; hidden: boolean }` | `desktop_status` result | 06c |
| `desktop_register_shortcuts` | `{ show: string; pauseAll: string } \| null` | `{ registered: boolean; conflict?: string }` | 06c |
| `when_done_set` | `{ action: "none" \| "sleep" \| "shutdown" \| "quit"; once: boolean }` | `{ ok: true }` | 06c |
| `when_done_cancel` | — | `{ ok: true }` (cancels a running countdown) | 06c |
| `clipboard_watch` | `{ enabled: boolean }` | `{ ok: true }` (magnet: only, focus/tray only, nothing stored; offers arrive on `enten:clipboard-magnet`) | 06c |
| `media_session_update` | `{ title: string; subtitle?: string; artUrl?: string; playing: boolean } \| null` | `{ ok: true }` (webview → OS panel; incognito sends the generic title and no art) | 06c / 19 |

### Player (F37, F42, F99, F108) — Milestone 19

Contract, `PlayerAction`, `SkipMark` and `WatchState`: `player.md` §4. Windows only for now; elsewhere `player_start` answers `player_unsupported`.

| Command | Args | Result | Milestone |
|---|---|---|---|
| `player_start` | `{ fileId: number; startS?: number } \| { path: string; startS?: number } \| { torrentId: number; index?: number }` | `WatchState`. Closes what was playing. A `path` that belongs to a file of the Library plays as that file. `torrentId`: a download that still arrives (F120); it answers when that can begin, and has errors of its own (`player.md` §4). Errors: those of `player_open`, `player_missing` (no libmpv), `player_unsupported`, `video_kind` | 19 |
| `player_state` | none | `WatchState \| null` | 19 |
| `player_do` | `{ action: PlayerAction }` | `null`. Error: `not_playing` | 19 |
| `player_stop` | none | `null`, once the position is written | 19 |
| `player_add_subtitles` | `{ files: { path: string; lang: string \| null }[] }` | `AddedSubtitles & { paths: string[] }`. Subtitles for what plays, from anywhere on this computer: copies for an episode of the Library, and only their places for another video. Errors: `not_playing`, `invalid_args`, `file_missing` | 19 (F44) |
| `player_drop_subtitles` | `{ paths: string[] }` | `null`. Takes them out of what plays. No file is deleted. Error: `not_playing` | 19 (F44) |
| `player_lines` | none | `{ lines: { startS: number; endS: number; text: string }[]; whole: boolean }`. Every line of the subtitles that are shown. Errors: `not_playing`, `no_subtitles`, `subtitle_pictures`, `lines_failed` | 19 (F44) |
| `player_fit_subtitles` | none | `{ ms: number; stretch: number }`. The subtitles that are shown go to the voices they belong to. Errors: those of `player_lines`, `fit_arriving`, `fit_unsure`, `fit_other_cut` | 19 (F44) |
| `player_pip` | `{ on: boolean }` | `null`. Enten's window becomes small, without a frame and over the others, and is put back. `player_stop` and the lock put it back too. Error: `not_playing` | 19 (F123) |
| `player_place` | `{ part: { x: number; y: number; width: number; height: number } \| null }` | `null`. The video is drawn in a part of the window (the mini-player), or in all of it. Error: `invalid_args` | 19 (F165) |
| `capture_still` | none | `Capture` (`player.md` §4). Errors: `not_playing`, `capture_failed` | 19 (F45) |
| `capture_clip` | `{ gif: boolean; fromS: number; toS: number }` | `Capture`, when it is written. Errors: `not_playing`, `invalid_args`, `capture_busy`, `capture_failed` | 19 (F45) |
| `captures_list` | `{ seriesId: number }` | `Capture[]`, the newest first | 19 (F45) |
| `capture_note` | `{ id: number; note: string }` | `null`. Errors: `not_found`, `invalid_args` | 19 (F45) |
| `capture_remove` | `{ id: number }` | `null`. Its file goes to the recycle bin. Errors: `not_found`, `capture_failed` | 19 (F45) |
| `player_audio_devices` | none | `{ id: string; name: string }[]` | 19 |
| `player_opened_with` | none | `string \| null`: the video Windows started Enten with. Answers once | 19 |
| `player_forget_opened` | none | `null` | 19 |
| `player_anime4k` | `{ preset: "off" \| "fast" \| "balanced" \| "quality" }` | `{ applied: string; reason?: "battery" \| "drops" \| "unsupported" }` | 19 |
| `skip_mark_set` | `{ unitId: number; type: "op" \| "ed"; startS: number; endS: number }` | `SkipMark[]` | 19 |
| `skip_mark_clear` | `{ unitId: number; type: "op" \| "ed" }` | `SkipMark[]` | 19 |
| `skip_mark_answer` | `{ unitId: number; type: "op" \| "ed"; yes: boolean \| null }` | `SkipMark[]`. `null` takes the answer back | 19 (F42) |
| `skip_marks_find` | `{ private: boolean }` | `null`, at once; what it finds comes with `enten:watch` | 19 (F42) |

### Stats road and Recap (F109–F111) — Milestone 21 (v1.13, D-58)

Contract and aggregation: `stats-road-recap.md` §3. Computed in Rust from `history`, `units`, `series`, `library_items`; incognito series and deleted history are excluded; no new table.

| Command | Args | Returns | Milestone |
|---|---|---|---|
| `stats_road` | `{ year: number; mode: Mode }` | `RoadStop[]` (`seriesId, title, titleNative, cover, month, units, totalUnits, hours, score?, status, ring, season, genre`), in first-touch order | 21 |
| `stats_recap` | `{ year: number; mode: Mode }` | `Recap` (`stats-road-recap.md` §3.1) | 21 |
| `stats_recap_export` | `{ year: number; mode: Mode; size: "story" \| "post" }` | `{ path: string }` (F111, Polished) | 21 |

### Safety

| Command | Args | Result | Milestone |
|---|---|---|---|
| `safety_evaluate` | `{ metadata: TorrentMetadata; mode: Mode }` | `SafetyReport` | 05 |
| `safety_scan` | `{ torrentId: number } \| { directId: number }` | `SafetyReport`; a direct download is checked in the background and answers null. *Check again* | 05 |
| `safety_known_list` | — | `{ id; name; reason; sizeBytes: number \| null; at }[]`, newest first: what was held back before, or called bad (F121). `sizeBytes` is null for a whole download | 05 |
| `safety_known_remove` | `{ ids: number[] }` | null | 05 |
| `safety_mark_bad` | `{ torrentId: number } \| { directId: number } \| { fileId: number }` | null. *This file is bad*: to the recycle bin, and remembered unless `safety.hashList` is off | 05 |
| `safety_scanner` | — | `{ name: string \| null }`: the antivirus that would be asked | 05 |
| `safety_events` | `{ torrentId?: number; limit?: number }` | `SafetyEvent[]` | 05 |
| `quarantine_folder` | — | `string`: the first entry of `<app_data>/quarantine`, or the folder itself while it is empty, for `revealItemInDir` (the Downloads sheet's *Open folder*) | 07 |

### App lock (F33, F90, F92) — Milestone 06b (v1.12: single user, no profiles, D-55)

Rust owns every secret and the wrong-try counter; the webview never sees a hash. While locked, commands that return library data fail with `locked`, and so do `settings_set`, `proxy_set_password`, and blocklist writes (downloads keep running; torrent and intake pushes wait until unlock). Contract: `security-lock.md`. PIN only (4 digits); the v1.10 password mode, `perProfileUnlock` and every `profiles_*` command are gone.

| Command | Args | Result | Milestone |
|---|---|---|---|
| `lock_status` | — | `{ enabled: boolean; locked: boolean; waitS: number; flags: LockFlags }` | 06b |
| `lock_set_pin` | `{ pin: string }` (only when the lock is off) | `LockStatus` | 06b |
| `lock_change` | `{ old: string; pin: string }` | `LockStatus` or `WrongSecret` | 06b |
| `lock_disable` | `{ pin: string }` | `LockStatus` or `WrongSecret` | 06b |
| `lock_check` | `{ pin: string }` | `LockStatus` or `WrongSecret { triesLeft }` / `Wait { seconds }` | 06b |
| `lock_now` | — | `LockStatus` | 06b |
| `lock_set_flags` | `Partial<LockFlags>` = `{ autoLock, lockOnStart, lockOnMinimize, lockOnSystemLock, passkey, secureScreen }` | `LockStatus` | 06b |
| `lock_os_verify` | `{ unlock?: boolean }` (Windows Hello / OS password, Touch ID, BiometricPrompt) | `{ ok: boolean; reason?: string }`. While locked and `unlock` is absent, ok arms `lock_set_pin` for 2 minutes | 06b |
| `lock_clear_bypass` | — | `()` — drops that arm (Forgot → Back) | 06b |

New `IpcError` variants: `Locked`, `WrongSecret { triesLeft: number }`, `Wait { seconds: number }`. (`ProfileIsOwner` and `TooManyProfiles` were removed in v1.12.)

**App-wide settings (v1.12, D-55).** `settings_get` / `settings_set` read and write one `settings.json`: accessibility (`accessibility.*`), `folders.<mode>`, look, preferences and the lock flags are plain keys, with no overlay and no `x-profileScoped`. `home_*` and `sync_*` act on the single set of tables (no `profile_id`). `torrent_add` resolves `save_path` from `folders.<mode>` at add time and stores it in `torrents.save_path`; changing a folder later never moves files.

### Home (F32) — Milestone 07 (tracker payloads: 12 / 15)

| Command | Input | Output | Milestone |
|---|---|---|---|
| `home_list_blocks` | `{ mode: Mode }` | `HomeBlock[]` | 07 |
| `home_save_layout` | `{ mode: Mode; blocks: HomeBlock[] }` | `HomeBlock[]` | 07 |
| `home_reset_layout` | `{ mode: Mode }` | `HomeBlock[]` | 07 |
| `home_block_data` | `{ mode: Mode; blockId: string; refresh?: boolean }` | `HomeBlockPayload` | 07 / 12 |
| `home_builder` | `{ mode: Mode }` | `HomeBuilder` (what the section builder offers: a few items per local section, genres, seeds; never asks a source) | 07 (F68) |

### Library, series, progress

**Specified for M08 (approved 25 Dec 2026), being built:** [`../STATUS.md`](../STATUS.md) says what exists. Behaviour: [`library.md`](library.md). Times are Unix milliseconds. With `security.hide18` on, adult series are left out in Rust.

| Command | Args | Result | Milestone |
|---|---|---|---|
| `library_list` | `{ mode: Mode }` | `LibraryItem[]`, the whole library of the mode. Tabs, tags, sort and view are worked out in the page, so changing them asks nothing (this replaces the earlier `tab` / `filters` args). It also starts asking AniList for the score, minutes and author of series that lack them; `enten:library-changed` follows when they are in (D-80) | 08 |
| `library_scan` | `{ mode?: Mode }` | `{ added: number; missing: number; unsorted: number; offline: Mode[] }` (`offline`: folders that could not be reached; nothing in them was marked missing). While a job of the library runs: `job_running`. Answers within about 10 s of reading the disk; names AniList still has to answer arrive as `enten:library-changed`, and count as `unsorted` until then | 08 |
| `library_unsorted` | `{ mode: Mode; leftOut?: boolean }` | `UnsortedFile[]`. With `leftOut`, those the user said are no series, which are not in the list otherwise. A chapter made of images is one entry: `path` and `name` are its folder, `id` its first page. `candidates` come from what AniList answered in the last 24 h and can be empty; `series_match` asks | 08 |
| `library_leave_out` | `{ mode: Mode; fileIds: number[]; out: boolean }` | `number`: how many files, with the pages and subtitles that went along. *Not a series*: they are not listed or matched any more; `out: false` puts them back. Errors: `not_found` when none of them waits for a series | 08 |
| `library_match` | `{ mode: Mode; fileIds: number[]; seriesRef: SeriesRef }` | `{ seriesId: number; linked: number; filed: number }`. Remembers the pick for the parsed name. Only files a download brought are moved. Also corrects files that have another series. `linked` counts the pages and subtitles that went along. Errors: `not_found`, `anilist_*` | 08 |
| `share_create` | `{ fileId: number }` | `ShareLink`: the file's original magnet, or a new torrent made from it, shared from the library until the user stops it. Errors: `share_private`, `share_needs_dht`, `file_missing`, `share_failed`, `guard_holding`, `not_found` | 08 (D-78) |
| `library_set` | `{ seriesId: number; status?: ListStatus; score?: number \| null; title?: string \| null; tags?: string[]; startedAt?: number \| null; completedAt?: number \| null; finishBy?: number \| null }` | `LibraryItem` (F167, D-79). What is left out stays as it is. Adds the series when it is not in the library, so *Plan* is `status: "planning"`; without a status a new one is `current`. `score: null` takes the score away. `title` is the user's own and only for showing: 1–200 characters, `null` is AniList's again. `tags` are all of them: at most 20 of 1–40 characters, the same word once. Finished is not before started. Dates are from 1970 to 9999. Errors: `not_found`, `invalid_args` (a value outside these limits; nothing is changed) | 08 |
| `library_set_many` | `{ seriesIds: number[]; status?: ListStatus; addTags?: string[]; removeTags?: string[]; favorite?: boolean; remove?: boolean }` | `LibraryItem[]`: the ones that are still in the library. 1 to 2000 series of one mode, all of them or none. New favorites and planned series go last, in the order given. `remove: true` takes them out as `library_remove` without `deleteFiles`. Errors: `not_found` (one is not in the library), `invalid_args` (such as a 21st tag) | 08 (F71, D-87) |
| `library_remove` | `{ seriesId: number; deleteFiles: boolean }` | `null`. Progress and history stay. `deleteFiles` sends its files to the OS trash and stops sharing them; without it they stay on disk and scans leave the series out. Errors: `not_found`, `folder_offline` (nothing was touched), `trash_failed` (a file is in use, or its drive has no bin: the series stays with what is left; nothing is deleted for good) | 08 |
| `series_cover_set` | `{ seriesId: number; image: string \| null; color?: string }` | `null`. `image`: a JPEG as base64, 400 KB at most; `null` brings AniList's back. Errors: `not_found`, `invalid_args` | 08 (F128, D-87) |
| `duplicates_list` | `{ mode: Mode }` | `Duplicate[]`, only of series in the library. The ones the user keeps are in it, with `keepBoth` | 08 (F40, D-87) |
| `duplicates_clean` | `{ fileIds: number[] }` | `{ removed: number; freed: number }`. To the recycle bin only. `fileIds` can be of several series. It stops sharing them. `freed` is what the bin holds of them. Errors: `last_copy` (the only file of an episode, one with several episodes, or the other copy is not there; nothing was touched), `folder_offline` (nothing was touched), `trash_failed` (what could not go is still there), `invalid_args` (none given) | 08 (F40, D-87) |
| `duplicates_keep` | `{ unitId: number; keep: boolean }` | `null`. Errors: `not_found` | 08 (F40, D-87) |
| `library_removed` | `{ mode: Mode }` | `RemovedSeries[]`, the last one first, 200 at most. Without the ones that went with a folder or into another series, and without what is hidden | 08 (D-96) |
| `library_restore` | `{ seriesId: number }` | `null`. The series is as it was before `library_remove`; its files are not touched. Errors: `not_found` (it is not one that was removed) | 08 (D-96) |
| `lost_list` | `{ mode: Mode }` | `LostFile[]`, only of series in the library, without what is on its way back | 08 (F60, D-87) |
| `lost_restore` | `{ fileIds: number[] }` | `{ started: number; search: number[] }`. `search`: the units that need *Get missing*. A file that is there again is passed over. Errors, when nothing could start: `disk_reserve`, `restore_busy` (its download is being checked), `torrent_add` | 08 (F60, D-87) |
| `lost_forget` | `{ fileIds: number[] }` | `null`. Only files that are still gone | 08 (F60, D-87) |
| `share_create_many` | `{ seriesId: number; fileIds: number[] }` | `ShareLink`, once every file was read. `fileIds` as `series_get` gives them. Errors: those of `share_create`, and `cancelled`. `share_private` only when all of them are | 08 (D-87) |
| `share_cancel` | `{ seriesId: number }` | `null`. `share_create_many` then answers `cancelled` | 08 (D-87) |
| `plan_reorder` | `{ mode: Mode; seriesIds: number[] }` | `null` (F67) | 08 |
| `plan_star` | `{ seriesId: number; starred: boolean }` | `null` (F67) | 08 |
| `series_open` | `{ mode: Mode; seriesRef: SeriesRef }` | `{ id: number }`: the local series, made from the tracker when there is none. It does not join the library | 08 |
| `series_get` | `{ id: number }` | `SeriesDetail`. Answers from the database; AniList data older than 24 h is asked for again and arrives as `enten:library-changed` | 08 |
| `series_set_player` | `{ id: number; kind: PlayerKind \| null }` | `null` (F124 *Open with*; null follows `player.external`) | 08 |
| `series_credits` | `{ seriesId: number }` | `SeriesCredit[]`: studios, staff, main characters, their voices, then the other characters and theirs, each in AniList's order. Waits for AniList the first time, then kept 30 days. Errors: `not_found`, `anilist_*` (only when nothing was kept) | 08 (F149) |
| `series_set_incognito` | `{ id: number; incognito: boolean }` | `SeriesDetail` | 14 |
| `progress_set` | `{ unitId: number; positionS?: number; page?: number; fraction: number; completed?: boolean }` | `Progress` (`completed: false` with `fraction: 0` marks it unwatched) | 08 |
| `progress_set_many` | `{ steps: { unitId: number; fraction: number; completed?: boolean }[] }` | `null`: several units of one series, all of them or none, and history has them in the order given. One `enten:library-changed` for all. Errors: `not_found` (also for a unit of another series), `invalid_args` | 08 |
| `units_mark_upto` | `{ unitId: number }` | `{ changed: number }`: this unit and every earlier one of its kind. The page calls it when the undo toast ends | 08 (F163) |
| `units_set_done` | `{ seriesId: number; done: number }` | `{ changed: number }`: the first `done` main units are watched and the later ones are not. History stays. The page calls it when the undo toast ends. Errors: `not_found`, `invalid_args` | 08 (D-79) |
| `history_list` | `{ mode: Mode; cursor?: number }` | `HistoryPage` | 14 |
| `reader_detect` | — | `ReaderFound[]`, the programs for comics this computer has: `{ name: string; path: string }` | 08 (D-96) |
| `reader_open` | `{ fileId: number }` | `{ name: string \| null }`: opens a chapter or a volume in the program of `reader.external`. `name: null`: the one this computer uses. The file is looked at first; nothing is marked as read. Errors: `reader_not_set`, `reader_not_found`, `reader_failed`, `file_missing`, `file_unsafe`, `invalid_args` (no book), `not_found` | 08 (D-96) |
| `player_detect` | none | `PlayerFound[]` (nothing is started). Enten itself comes first, with an empty `path`, where its own player works (M19) | 08 (F124) |
| `player_open` | `{ fileId: number; startS?: number; player?: PlayerKind }` | `{ launched: boolean; player: PlayerKind }`. `player`: in this one, only this time (M19). With `player: "enten"` in the answer nothing plays yet: the Watch page calls `player_start`. Without `startS` it resumes where the unit stopped. `launched: false`: that file is open already, and nothing was started. Errors: `not_found`, `invalid_args` (not a video), `file_missing`, `file_unsafe`, `player_not_set`, `player_not_found`, `player_failed` | 08 |
| `favorites_list` | `{ mode: Mode; kind: FavoriteKind }` | `number[]`, ids of series, or of people for the other kinds (D-98), in the user's order | 08 (F157) |
| `favorite_set` | `{ mode: Mode; kind: FavoriteKind; ref: number; on: boolean }` | `null`. Errors: `not_found`, also for someone of the other mode or of another kind | 08 (F157) |
| `favorites_reorder` | `{ mode: Mode; kind: FavoriteKind; refs: number[] }` | `null` | 08 (F157) |
| `people_list` | `{ mode: Mode; kind?: PersonKind; q?: string }` | `Person[]`, people credited in the user's library, the ones in most series first. Series whose credits are not known are asked about in the background, and `enten:library-changed` says when there are more people | 08 (F149) |
| `people_get` | `{ id: number }` | `PersonDetail`. Waits for AniList the first time, then kept 30 days. When it does not answer, `anilist` is `failed`. Errors: `not_found` | 08 (F149) |
| `home_tonight` | `{ mode: Mode }` | `TonightPick[]`, at most one per length | 08 (F161) |

Changed by M08:

| Command | Change |
|---|---|
| `torrent_add` | gains `seriesId?` and `share?: boolean`. Units are read from each file's name, so there is no `unitIds` |
| `direct_add` | gains `seriesId?` |
| `torrent_inspect` | its result gains `private: boolean`, for the ratio warning |
| `torrent_resume`, `direct_resume` | on a row that stopped with `filing: …`: files it again, without downloading |
| `torrent_set_options` | `TransferOptions` gains `share: boolean \| null` (null follows `downloads.shareWhenDone`) |
| `qb_import` | `matchLibrary` works: the command answers first, then the series are looked up one by one and `enten:library-changed` says when one is in; `keepSeeding` writes `share` |
| `home_block_data` | `HomeBlockItem` gains `unitId?`, `fileId?` and `frame?` (F160). `frame` is a `data:` URL, left out over 2 MB or with `home.continueFrames` off. Adult series are left out of every section while *Hide 18+* is on |

```ts
type ListStatus = "current" | "planning" | "completed" | "paused" | "dropped" | "repeating";
type UnitKind = "episode" | "chapter" | "volume" | "special";
type PlayerKind = "enten" | "mpv" | "vlc" | "mpc-hc" | "potplayer" | "iina" | "custom";
type ShareLink = { magnet: string; torrentId: number; kind: "original" | "new"; leftOut: number };   // leftOut: ticked files of a private tracker that are not in it
type PersonKind = "studio" | "staff" | "author" | "artist" | "character" | "va";
type FavoriteKind = "series" | "character" | "studio" | "staff" | "author";   // a voice actor is in staff, an artist in author

type LibraryItem = {
  seriesId: number; seriesRef: SeriesRef | null; mode: Mode;
  title: string;                      // the user's own, else AniList's
  titleUser: string | null; titleEnglish: string | null; titleRomaji: string; titleNative: string | null;
  cover: string | null; coverColor: string | null; banner: string | null;   // cover: the user's own, else AniList's
  anilistCover: string | null;        // F128: what *Use AniList's* brings back
  format: string | null; year: number | null; genres: string[]; tags: string[];
  // For the drawers of the filter (D-80). null = not known: AniList is asked for the missing ones in the background.
  studio: string | null;              // the author for manga
  season: string | null; averageScore: number | null; minutes: number | null;
  airing: string | null;              // AniList's status: RELEASING, FINISHED …
  status: ListStatus; score: number | null;   // 0–10
  favorite: number | null;            // its place among the favorites; null = not one
  plan: { position: number; starred: boolean } | null;
  totalUnits: number | null;
  counted: UnitKind;                  // what it is counted in
  gaps: number[];                     // D-93: numbers left out between the first and the last one that is here or done
  // Main units only: episodes or chapters, or volumes when a manga has no chapters. Specials and missing files are not counted.
  out: number;                        // how many of them are out, as far as Enten knows them (D-87, *Finish by*)
  done: number; onDisk: number; waiting: number;   // waiting: on disk and not watched / read (the badge)
  bytes: number;
  next: NextUnit | null;              // what Play opens: the unit in progress, else the first not done
  nextAiring: { at: number; unit: number; about: boolean } | null;   // about: worked out, nobody said it
  // The newest unit that is out, else the stored next airing once it has passed, else a week before it.
  lastAiredAt: number | null; lastActivityAt: number | null; addedAt: number;
  startedAt: number | null; completedAt: number | null;
  shares: LibraryShare[];             // what of it others can download from here now, the newest first (D-85)
  // D-87, each with its feature:
  ready: number;                      // how many can be watched or read one after another from `next` on; their numbers go up by one
  finishBy: number | null;            // noon of the day, so that it stays on it in another time zone
  lost: number;                       // files that are gone and were not forgotten
  skipped: number;                    // D-98: filler and recaps that are passed over and not begun; not in next, gaps and waiting
};
// A finished torrent that is shared, or paused while shared. `torrent_set_options` with `share: false` stops it.
type LibraryShare = {
  torrentId: number; name: string; paused: boolean;
  made: boolean;                      // a torrent Enten made with Share, not the one the files came from
  fileIds: number[];                  // the files of this series in it
};
type Duplicate = { seriesId: number; unitId: number; kind: UnitKind; number: number; keep: number; keepBoth: boolean; files: (LibraryFile & { shared: boolean })[] };   // files: the best first, bytes with subtitles; keep: the file it proposes
type RemovedSeries = { seriesId: number; title: string; cover: string | null; coverColor: string | null; year: number | null; status: ListStatus; score: number | null; done: number; removedAt: number; files: number };   // removedAt: Unix ms. files: still on this computer
type LostFile = { seriesId: number; unitId: number | null; kind: UnitKind | null; number: number | null; file: LibraryFile; from: "torrent" | "search" };   // file.id: a chapter of images has the one of its first lost page
type NextUnit = { unitId: number; kind: UnitKind; number: number; title: string | null; fileId: number | null; fraction: number; positionS: number | null; durationS: number | null };

type SeriesDetail = {
  mode: Mode;                         // a series belongs to one; the page switches the app over to it
  series: SeriesCard;                 // the same card Search uses
  inLibrary: LibraryItem | null;
  favorite: boolean;                  // a series can be one without being in the library
  synopsis: string | null; author: string | null; synonyms: string[]; averageScore: number | null;
  // Of the main tracker. asking: newer facts arrive with enten:library-changed. unknown: it does not have the series, or nobody can say which one it is
  freshness: "fresh" | "asking" | "failed" | "unknown";
  factsFrom: "anilist" | "mal" | "kitsu" | null;   // who told what is shown; null: the files
  ids: SeriesRef[];                   // what each tracker calls it
  folder: string | null; bytes: number;
  player: PlayerKind | null;
  counted: UnitKind;                  // what progress is counted in: chapters, or volumes when only those are kept
  units: Unit[];
  extras: LibraryFile[];
  related: { relation: string; series: SeriesCard }[];      // same mode
  adaptations: { relation: string; series: SeriesCard }[];  // the other mode: a link that switches mode
  recommended: { votes: number; status: ListStatus | null; series: SeriesCard }[];   // D-90: AniList's, same mode, at most 12, the most votes first
  previously: { unit: { kind: UnitKind; number: number }; at: number; recent: { number: number; title: string | null }[] } | null;
  skipFiller: boolean | null;         // D-98: null = as filler.skip says
  links: SeriesLink[];                // D-98: where the anime ends in the manga, for the adaptations the user said it of
};
type Unit = {
  id: number; kind: UnitKind; number: number; volume: number | null;
  title: string | null; airedAt: number | null; durationS: number | null;
  state: "watched" | "in_progress" | "on_disk" | "downloading" | "upcoming" | "missing";
  progress: Progress | null;
  file: LibraryFile | null;
  download: { kind: "torrent" | "direct"; id: number; fraction: number } | null;
  marker: UnitMarker | null;          // D-98: what the user says it is
  skipped: boolean;                   // passed over, and not begun
};
type LibraryFile = {
  id: number; path: string; name: string; bytes: number; missing: boolean;
  origin: "download" | "manual" | "import";
  resolution: string | null; group: string | null; unitTo: number | null;
  infohash: string | null;            // of the torrent that brought it; only from series_get, null elsewhere
  addedAt: number | null;             // when it came to this computer, Unix ms; only from series_get, null elsewhere and for one that was here before migration 0031
};
type UnsortedFile = { file: LibraryFile; parsed: ParsedRelease; candidates: { series: SeriesCard; confidence: number }[] };
type Progress = { unitId: number; positionS: number | null; page: number | null; pages: number | null; fraction: number; completed: boolean; completedAt: number | null; updatedAt: number };
type PlayerFound = { kind: PlayerKind; name: string; path: string; follows: boolean };  // follows: Enten can read its position

type Person = {
  id: number; mode: Mode; kind: PersonKind; name: string; nameNative: string | null;
  role: string | null;                // what they are credited with most, in AniList's words; null for characters and voice actors
  inLibrary: number;
  seriesTitle: string | null;         // a character's series in the library
  favorite: boolean;                  // D-98
};
type SeriesCredit = { person: Person; role: string; character: Person | null };   // role: "Director"; MAIN or SUPPORTING for a character and their voice
type PersonDetail = {
  person: Person; bio: string | null;
  anilist: "fresh" | "failed";        // failed: what was kept, and the credits of the library
  works: { role: string; character: string | null; series: SeriesCard }[];   // newest first; "Director, Script" when there is more than one part
  upcoming: SeriesCard[];             // soonest first
  workedWith: Person[];               // a character's voices; a voice actor's characters, then at most six colleagues
};
type TonightPick = { length: "half_hour" | "evening" | "long_night"; seriesId: number; title: string; cover: string | null; units: { unitId: number; fileId: number; kind: "episode" | "chapter" | "volume" | "special"; number: number; of: { seriesId: number; title: string } | null }[]; minutes: number }; // `of`: another series that goes in this place
```

Error codes: `not_found`, `folder_offline` (the library folder cannot be reached), `trash_failed`, `filing_failed`, `file_missing`, `file_unsafe` (it failed the Safety Check), `player_not_set`, `player_not_found` (the saved path is gone), `player_failed`, `anilist_error`.

### Library, four from the plan (D-98)

[`library.md`](library.md) §6.17. Each change says `enten:library-changed` for the modes it is about.

| Command | Args | Result |
|---|---|---|
| `spoilers_list` | `{ mode: Mode }` | `SeriesShield[]`: only the series that do not simply follow `spoilers.enabled` (F46) |
| `series_set_spoilers` | `{ id: number; shield: boolean \| null }` | `null`. `shield: null`: as in the settings. Errors: `not_found` |
| `people_favorites` | `{ mode: Mode }` | `Person[]`: each list in the user's order, also who is in none of the library's series any more (F157) |
| `units_set_marker` | `{ ids: number[]; marker: UnitMarker \| null }` | `null`. Episodes of an anime; `null` takes the mark away. All of them or none. Errors: `not_found` (F27) |
| `series_set_skip` | `{ id: number; skip: boolean \| null }` | `null`. `skip: null`: as `filler.skip` says. Only for anime. Errors: `not_found` |
| `series_link_set` | `{ id: number; other: number; coveredThrough: number \| null }` | `null`. An anime and a manga, in any order; `null` forgets it (F53). Errors: `not_found`, `invalid_args` |

```ts
type SeriesShield = { seriesId: number; shield: boolean | null; known: boolean };   // known: it was finished before, so without a word of its own there is nothing to hide
type UnitMarker = "canon" | "mixed" | "filler" | "recap";                            // mixed: some of it is in the manga
type SeriesLink = { seriesId: number; coveredThrough: number; at: number | null; finished: boolean };   // seriesId: the other one; at: the last number done in it
```

### Library, twelve more (D-93)

[`library.md`](library.md) §6.14.

| Command | Args | Result |
|---|---|---|
| `health_list` | `{ mode }` | `Health` |
| `health_check` | `{ mode }` | `null`. Looks at every file again; `health_list` says how far it is |
| `health_fine` | `{ fileIds: number[]; fine: boolean }` | `null` |
| `files_bin` | `{ fileIds: number[] }` | `{ removed: number; freed: number }`: to the recycle bin, with their subtitles. Errors: `folder_offline`, `trash_failed` |
| `file_details` | `{ fileId }` | `FileDetails { id, path, name, bytes, addedAt, group, pages, video: { durationS, width, height, codec, depth, hdr, audio, subs } \| null, beside: { id: number \| null, name, lang }[] }`. `audio` and `subs` are `{ lang, title, codec }[]`, and `subs` only the ones inside. `video: null` until the file was looked at (`health_check`). Errors: `file_missing` |
| `subtitle_add` | `{ fileId, files: { path: string; lang: string \| null }[] }` | `AddedSubtitles { added: number; fileIds: number[]; left: { path: string; reason: string }[] }`. Copies them beside the video, as `Name.es.srt`. `files_bin` with `fileIds` is the undo. `reason`: `already_there`, `not_subtitle`, `type_mismatch`, `threat`, `not_checked`, `file_missing`, `no_permission`, `in_use`, `disk_full`, or what the system said. Errors: `file_missing` (the video), `invalid_args` |
| `series_merge` | `{ seriesId, seriesRef, start: number \| null }` | `Parted`. The entry goes on inside the series. Errors: `same_series`, `joined_already`, `split_already`, `numbers_taken`, `not_found` |
| `series_split` | `{ seriesId, seriesRef, first, last: number \| null, start: number \| null }` | `Parted`. The numbers `first` to `last` are the entry. Errors: the same and `nothing_there` |
| `series_part_undo` | `{ partId }` | `Parted` |
| `library_export` | `{ path: string; format: ListFormat; modes: Mode[] }` | `ListExported`. `path` is where the user said, ending in `.json`, `.csv` or `.xml`. `mal` takes one mode |
| `library_import_look` | `{ path }` | `ListLook`. Changes nothing. Error: `list_unreadable` |
| `library_import` | `{ path, replace: boolean }` | `ListImported`. Emits `enten:list-progress` `{ done, total }` |
| `hidden_status` | `{ mode }` | `HiddenStatus` |
| `hidden_show` | `{ pin: string \| null }` | `null`. Without a `pin`, Windows Hello asks. Errors: `invalid_pin`, `wrong_secret`, `wait`, `not_verified` |
| `hidden_hide` | none | `null` |
| `space_list` | `{ mode }` | `SeenFiles[]`, the most bytes first. `files_bin` and `library_move` do the rest |
| `series_history` | `{ seriesId }` | `SeriesHistory` |
| `placement_set` | `{ hostId, unitId: number \| null, guestId: number \| null, after: number \| null }` | `null`. One of the two. `after: null` takes it out, `0` is before the first. Errors: `not_found` (no special of that series, or a series of the other mode), `invalid_args` |
| `cleanup_list` | `{ mode }` | `Cleanup` |
| `cleanup_look` | `{ mode, seriesId: number \| null, collectionId: number \| null, rule: CleanupRule }` | `CleanupLook`: what it would take now. Nothing is saved |
| `cleanup_set` | `{ mode, seriesId, collectionId, rule: CleanupRule \| null }` | `null`. Both `null`: the one for the whole mode. `rule: null` takes it away. Errors: `not_found`, `invalid_args` |
| `cleanup_told` | `{ mode }` | `null`. The weekly note was seen |
| `queue_list` | none | `Queued[]` in order. Without adult series while they are hidden, and without hidden categories |
| `queue_add` | `{ unitIds: number[], first: boolean }` | `null`. One that is in it moves. Errors: `not_found`, `queue_full` (500) |
| `queue_set` | `{ unitIds: number[] }` | `null`. The whole queue in its new order; what is left out leaves it |
| `frames_ask` | `{ fileId }` | `BarFrames \| null`. Also begins to make them. `null`: `library.seekPreviews` is off, or there is no libmpv. Errors: `not_found` |

```ts
// LibraryFile gains `marks: string[]` and `problem: "broken" | "cut" | "holes" | null` (from series_get and health_list), LibraryItem gains `marks: string[]`.
type Health = { checked: number; total: number; running: boolean; able: boolean; files: HealthFile[] };   // able: this copy of Enten can look into them
type HealthFile = {
  seriesId: number; unitId: number | null; kind: UnitKind | null; number: number | null; file: LibraryFile;
  problems: { kind: "broken" | "cut" | "holes" | "short" | "long" | "silent" | "audio" | "subs"; detail: string | null }[];
  durationS: number | null; expectedS: number | null; audio: string[]; subs: string[];   // languages, as "ja"
  fine: boolean;
};
// SeriesDetail.parts
type SeriesPart = { id: number; kind: "merge" | "split"; way: "into" | "out"; seriesId: number; seriesRef: SeriesRef | null; title: string; titleRomaji: string; unit: UnitKind; first: number; last: number | null; there: number };
type Parted = { partId: number; seriesId: number; files: number };
type ListFormat = "json" | "csv" | "mal";
type ListExported = { path: string; series: number; left: string[] };
type ListLook = { format: ListFormat; total: number; anime: number; manga: number; known: number; toAsk: number; nameless: string[] };
type ListImported = { added: number; changed: number; kept: number; left: string[]; before: string | null };
type HiddenStatus = { shown: boolean; pin: boolean; passkey: boolean; count: number | null };
// Category also has `hidden: boolean`, and category_save takes `hidden?: boolean`.
type SeenFiles = { seriesId: number; fileIds: number[]; bytes: number; at: number | null; shared: number };
type SeenAt = { kind: UnitKind; number: number; at: number; marked: boolean; player: string | null };
type SeriesHistory = { rewatches: { startedAt: number; finishedAt: number | null }[]; seen: SeenAt[] };
// LibraryItem also has `repeats: number` and `againSince: number | null`. library_set takes `repeats?: number`, 0 to 999.
type Guest = { seriesId: number; title: string };
type Placed = { id: number; after: number; unitId: number | null; series: Guest | null; done: boolean };
// NextUnit also has `of: Guest | null`: another series that goes in this place. SeriesDetail has `placed: Placed[]` and `placedIn: { after: number; series: Guest } | null`.
type CleanupRule = { never: boolean; days: number; keep: number };   // 0 to 3650, 0 to 999
type Cleanup = {
  rules: (CleanupRule & { seriesId: number | null; collectionId: number | null; name: string | null })[];
  went: { seriesId: number; title: string; name: string; bytes: number; at: number }[];   // 90 days, at most 200
  note: { files: number; bytes: number; since: number } | null;
};
type CleanupLook = { files: number; bytes: number; series: { seriesId: number; files: number; bytes: number }[] };
type Queued = { unitId: number; seriesId: number; series: string; cover: string | null; coverColor: string | null; kind: UnitKind; number: number; title: string | null; fileId: number | null; fraction: number; positionS: number | null; durationS: number | null };
// Placed also has `next: NextUnit | null`: what of it waits here to be watched.
// LibraryFile gains `still: string | null` (only from series_get): the address of a picture out of the video.
type BarFrames = { base: string; stepS: number; count: number };   // the picture of a moment: base + floor(seconds / stepS). count 0: the length is not known yet
```

### Library, sixteen more (D-88)

**Approved 27 Dec 2026, built 29 Dec 2026:** [`library.md`](library.md) §6.13. `{ mode }` is `{ mode: Mode }`.

| Command | Args | Result |
|---|---|---|
| `categories_list` | `{ mode }` | `Category[]`, in order |
| `category_save` | `{ id?: number; mode; name; sort?: string; takesNew?: boolean }` | `Category`. Errors: `name_taken`, `invalid_args` (name, or a 41st) |
| `category_remove` | `{ id }` | `null` |
| `categories_reorder` | `{ mode; ids: number[] }` | `null` |
| `category_put` | `{ id; seriesIds: number[]; on: boolean }` | `null`. All of them or none, one mode |
| `category_arrange` | `{ id; seriesIds: number[] }` | `null` (its own order) |
| `library_folders` | `{ mode }` | `LibraryFolder[]`, the main one first |
| `library_folder_add` | `{ mode; path }` | `LibraryFolder[]`. Errors: `folder_overlaps`, `folder_refused`, `folder_offline` |
| `library_folder_remove` | `{ mode; path }` | `LibraryFolder[]`. Never the main one. Also `job_running` |
| `library_folder_set` | `{ mode; path; old: "move" \| "keep" }` | `null`, when it is set. With `move` the job goes on. Errors: those of `library_folder_add`, `disk_reserve`, `job_running` |
| `library_move` | `{ seriesIds: number[]; to: string }` | `null`, when it has started. Same errors, and `not_found` |
| `library_job` | none | `LibraryJob \| null`: the one running, or one that was stopped, failed, or was left half done by a crash. One that is done is only in the event |
| `library_job_stop` | none | `null`. One that is not running is let go: it is not offered again |
| `library_job_resume` | none | `null` |
| `library_info_clear` | none | `{ removed: number; left: number; offline: number }`: deletes the `.enten/series.json` files Enten wrote, in both modes. `left`: could not be deleted; `offline`: folders that are not connected. `job_running` |
| `library_rebuild` | `{ mode }` | `null`, when it has started. `job_running`, also while a move waits to go on |
| `library_names_preview` | `{ names: LibraryNames }` | `NamePreview[]`, one per kind of both modes. Saves nothing. `paths`: below the library folder, up to 3 files of your library, or an example when there is none; empty when a piece is unknown or the path cannot be used |
| `tidy_list` | `{ mode; seriesIds?: number[] }` | `{ files: TidyFile[]; undo: { files: number; mode: Mode; at: number } \| null }`: only names that would change, and the last tidy while something of it can be put back |
| `tidy_run` | `{ fileIds: number[] }` | `null`, when it has started. Reads each name again first. Files of one mode. `job_running`, also while a move waits to go on |
| `tidy_undo` | none | `{ restored: number; left: number }`, when it is done. `left`: could not go back now, and can be tried again. `job_running` |
| `library_add_look` | `{ mode; paths: string[] }` | `AddLook`. Changes nothing. A new one ends the one before (`cancelled`); with no `paths` it does only that. Errors: `too_many` (over 50,000 files) |
| `library_add` | `{ mode; groups: { paths: string[]; seriesRef: SeriesRef \| null }[]; how: "copy" \| "move" }` | `null`, when it has started. Files that are in the library already only get their series, without a job. Errors: `disk_reserve`, `folder_offline`, `job_running`, also while a move waits to go on |
| `franchise_groups` | `{ mode }` | `{ id: number; title: string; seriesIds: number[] }[]`, two series or more each |
| `franchise_set` | `{ seriesId; apart?: boolean; order?: number[] \| null }` | `null`. `order`: AniList numbers; `null` is by date again |

`library_set` gains `note?: string | null`. `LibraryItem` gains `note`, `categories: { id: number; position: number }[]` and `apart: boolean` (*Keep it apart*). `SeriesDetail` gains `story: StoryPart[]`, empty when AniList knows no other part, and `recommended` leaves out what is in it. `franchise_groups` answers with what is known, and `enten:library-changed` says when more is. `Duplicate` gains `within: number | null`: the volume that has this chapter. Then `keep` is the file of the volume, which is not one of `files`, and there can be only one of these. `Torrent.uploadedBytes` is the total of all sessions, up to 30 s behind while it runs, and `TorrentStats.uploadedBytes` is that total now.

```ts
type Category = { id: number; mode: Mode; name: string; sort: string; takesNew: boolean; count: number };
type LibraryFolder = { mode: Mode; path: string; main: boolean; online: boolean; files: number; series: number; bytes: number; freeBytes: number | null };
type LibraryNames = { episode: string; film: string; volume: string; chapter: string };
type NamePreview = { kind: keyof LibraryNames; paths: string[]; error: "no_title" | "no_number" | "bad_path" | "not_read_back" | "unknown_piece" | null };
type TidyFile = { fileId: number; seriesId: number; title: string; from: string; to: string; ticked: boolean; locked: "qbittorrent" | "folder_offline" | null; along: number; count: number };   // from, to: below the library folder; along: its subtitles; count: more than 1 for the extras of a series, which are one line
type AddLook = {
  groups: AddGroup[];
  refused: { path: string; reason: string }[];   // what does not go in; at most 200
  refusedCount: number;                          // all of it
  otherMode: number;                             // how many of those are for the other mode
};
type AddGroup = {
  paths: string[];                               // the files, a chapter made of images as its folder, and the subtitles that go along
  files: number;                                 // without the subtitles
  inLibrary: boolean; title: string;             // title: the name the files say
  guess: SeriesCard | null; candidates: SeriesCandidate[];
  units: { kind: UnitKind; number: number; have: boolean }[]; bytes: number;
};
// In order. relation: AniList's word, "" for the series itself. apart: a spin-off, another version, or one that is kept apart; they come last.
type StoryPart = { anilistId: number; relation: string; series: SeriesCard; apart: boolean };   // only AniList says what belongs together
type LibraryJob = {
  kind: "move" | "tidy" | "add" | "rebuild"; mode: Mode; state: "running" | "done" | "stopped" | "failed" | "waiting";   // waiting: left half done by a crash
  done: number; total: number; bytes: number; totalBytes: number; name: string | null;
  left: { path: string; reason: string; was?: JobSpot; now?: JobSpot }[];   // what could not go, or what a rebuild has to say; at most 200
  leftCount: number;                                           // all of it
  found: { files: number; series: number; moved: number; unsorted: number; kept: number } | null;   // only of a rebuild that is done
};
type JobSpot = { series: string; kind: UnitKind | null; number: number | null; to: number | null };   // of a file with another series or episode now
```

Two more events. `enten:add-look` with `{ done: number; total: number }`: the files `library_add_look` has looked at. Only on Windows, `enten:drop-paths` with `{ id: number; paths: (string | null)[] }`, where dropped files are. The page asks for it by handing the files to WebView2 with the text `enten-drop:<id>`; `paths` is in the order of the files, `null` for one that has no place.

The long jobs have `enten:library-job` with a `LibraryJob`, at most twice a second. `reason` is `in_use`, `changed`, `no_permission`, `disk_full`, `folder_offline`, `qbittorrent`, `unknown` (not of the library), or what the system said. *Tidy names* also has `taken` (something else has that name). *Drop to add* also has `already_there`, `type_mismatch`, `threat`, `not_checked` (no scan at *Strict*), `file_missing` and `not_deleted` (it is in, and the old one could not be deleted). What `library_add_look` leaves out has `not_media`, `other_mode`, `type_mismatch`, `no_video` (a subtitle alone), `no_permission`, `file_missing` or `own` (Enten's own data). A rebuild has its own: `other_series`, `other_episode`, `needs_series`, `folder_offline`, `unsure` (nothing says its series, so it kept the one it had), `not_asked` (AniList did not answer, so it kept it). New error codes: `name_taken`, `folder_overlaps`, `folder_refused`, `job_running`.

### Trackers (M09 step 2, `trackers-rules.md` §2–§4)

| Command | Args | Returns | Milestone |
|---|---|---|---|
| `trackers_status` | — | `TrackersStatus` | 09 |
| `trackers_set_main` | `{ provider: "anilist" \| "mal" \| "kitsu" \| "local" }` | `TrackersStatus`. Writes `trackers.main` and emits `enten:library-changed` for both modes. Error: `tracker_unavailable` (no client ID) | 09 |
| `trackers_set_client_id` | `{ clientId: string \| null }` | `TrackersStatus`. The user's own for MyAnimeList, in the keychain (`enten:tracker:mal:client`); `null` goes back to Enten's. Error: `invalid_args` | 09 |
| `trackers_map_update` | — | `{ entries: number; at: number }`. Fetches the ID map from GitHub, about 6 MB, only when the user says so | 09 |
| `series_id_set` | `{ seriesId: number; provider: "anilist" \| "mal" \| "kitsu"; id: string \| null }` | `null`. `null` as the ID: none of its entries. Error: `id_taken` with `details.seriesId`, the series that has it | 09 |

`TrackersStatus` is in `trackers-rules.md` §11.

### Rules

Contract and types: [`trackers-rules.md`](trackers-rules.md) §5–§7 and §11.

| Command | Args | Result | Milestone |
|---|---|---|---|
| `rules_list` | `{ mode: Mode }` | `RuleRow[]` | 09 |
| `rules_get` | `{ seriesId: number }` | `FollowRule \| null` | 09 |
| `rules_save` | `{ rule: FollowRule }` | `FollowRule`. Also follows, and looks right away | 09 |
| `rules_remove` / `rules_restore` | `{ seriesId: number }` | `null` | 09 |
| `rules_dry_run` | `{ rule: FollowRule }` | `RuleDecision[]`. Nothing is saved or fetched | 09 |
| `rules_run_now` | `{ mode: Mode; seriesId?: number }` | `{ started: boolean }`. The result comes as `enten:rules` | 09 |
| `rules_log` | `{ mode: Mode; seriesId?: number; before?: number }` | `RuleDecision[]`, newest first, 50 at a time | 09 |
| `rules_answer` | `{ decisionId: number; take: boolean }` | `null`. For what waits. Errors: `disk_reserve`, `not_taken` | 09 |
| `release_prefs_get` | `{ mode: Mode; seriesId?: number }` | `ReleasePrefs`. Without a series: the defaults of the mode | 09 |
| `release_prefs_save` | `{ prefs: ReleasePrefs }` | `ReleasePrefs` | 09 |
| `following_overview` | `{ mode: Mode }` | `FollowingOverview`: what is next, this week, what is new since *Mark as seen*, and what waits | 09 |
| `following_seen` | `{ mode: Mode }` | `null`. Writes `following.lastSeen[mode]` | 09 |
| `radar_list` | `{ mode: Mode; before?: number }` | `RadarItem[]`: what is expected in 14 days (first page only), then what came out in the last 14, newest first, 50 at a time | 09 |
| `calendar_list` | `{ mode: Mode; from: number; to: number; list: "mine" \| "plan" \| "all" }` | `CalendarItem[]`, in Unix milliseconds. At most 62 days, else `bad_range`. `all` asks the main tracker for the season | 09 |
| `calendar_found` | `{ mode: Mode }` | `SeriesFound[]` (`{ seriesId: number; numbers: number[] }`): the episodes or chapters that a source had, as far as a rule saw them or one was downloaded | 09 |
| `release_delays` | – | `GroupDelay[]` (`{ name: string; medianMin: number; last: number[]; seriesIds: number[] }`): how long each group takes from the broadcast to the file, in minutes, the fastest first. Anime only; empty in Local (F77, D-120) | 09 |
| `season_picks` | `{ season: "winter" \| "spring" \| "summer" \| "fall"; year: number }` | `SeasonPick[]` (`{ seriesRef: SeriesRef; pick: "keep" \| "maybe" \| "skip" }`), in the order they were made (F74, D-120) | 09 |
| `season_pick_set` | `{ season; year: number; seriesRef: SeriesRef; pick: "keep" \| "maybe" \| "skip" \| null }` | `null`. Without a pick it is taken back (F74, D-120) | 09 |
| `groups_followed` | `{ mode: Mode }` | `FollowedGroup[]`, by name | 09 |
| `group_follow_set` | `{ mode: Mode; name: string; follow: boolean; download?: boolean; newSeries?: boolean }` | `FollowedGroup[]`. What is left out stays as it is; a new one is looked at right away. Error: `invalid_args` | 09 |
| `people_follows` | `{ mode: Mode }` | `PersonFollow[]`, by name, each with the works that are new | 09 |
| `people_follow_set` | `{ id: number; on: boolean; alerts?: boolean; seen?: boolean }` | `null`. Errors: `needs_anilist`, `not_found` | 09 |
| `foryou_get` | `{ mode: Mode }` | `ForYou`, from what is stored. What AniList did not say this week is asked in the background and comes with `enten:library-changed` | 09 (F57) |
| `reco_dismiss_set` | `{ mode: Mode; series: { seriesRef: SeriesRef \| null; seriesId: number \| null }; on: boolean }` | `null`. `on: false` is the Undo. Error: `invalid_args` | 09 (F57) |
| `reco_dismiss_clear` | `{ mode: Mode }` | `null`: everything of the mode counts again | 09 (F57) |

`ForYou` is `{ on; finished; needed; tonight: Pick \| null; because: { series: SeriesCard; picks: Pick[] }[]; moods: { mood: "quiet" \| "tense" \| "light"; picks: Pick[] }[]; makers: Maker[]; again: Pick[]; plan: Pick[]; dismissed; weights }`. A `Pick` is `{ series: SeriesCard; status; reason: Reason; more: Reason[]; start: { fileId; kind; number } \| null }`. `Reason.kind` is `after`, `liked`, `shares`, `genre`, `maker`, `here`, `planned`, `week`, `length`, `score`, `loved`, `finished` or `coming`; the fields of each are in `src/api/ForYou/index.ts`.

### Sync

| Command | Args | Result | Milestone |
|---|---|---|---|
| `sync_accounts` | none | `SyncAccount[]` | 12 |
| `sync_connect` | `{ service: "anilist" \| "mal" \| "kitsu" }` | `{ started: true }` — OAuth finishes on `enten:sync-auth` | 12 |
| `sync_disconnect` | `{ service: "anilist" \| "mal" \| "kitsu" }` | `{ ok: true }` | 12 |
| `sync_now` | `{ service?: string }` | `{ started: true }` | 12 |
| `sync_resolve` | `{ conflictId: number; resolution: "local" \| "remote" \| "dismissed" }` | `SyncConflict` | 12 |

### Reader

| Command | Args | Result | Milestone |
|---|---|---|---|
| `reader_start` | `{ fileId: number; exact?: boolean } \| { torrentId: number; index?: number }` | `ReaderSession` ([reader.md](reader.md) §6): opens a chapter or a volume in Enten's own reader and closes the one that was open. One that does not open leaves the other as it was. `exact`: this copy, whoever else's is usually read (F126). `torrentId`: a download that still arrives (F120); it answers when the first page can be shown. Errors: `not_found`, `file_missing`, `file_unsafe`, `invalid_args`, `reader_kind`, `reader_password`, `reader_empty`, `reader_broken`, `reader_protected`, `reader_text`; of a download also `cancelled`, `stream_off`, `download_gone`, `download_failed`, `file_threat`, `scan_missing`, `reader_not_yet` | 10 |
| `reader_at` | `{ session: string; page: number }` | `Progress \| null`: the last page on the screen, from 0. `null`: the file is no chapter. `reader_closed` when that session is over | 10 |
| `reader_place` | `{ session: string; part: number; block: number; seen: boolean }` | `Progress \| null`: the paragraph at the top of the screen, in a light novel ([novel.md](novel.md) §7). `seen`: the end of the last chapter is on it. `null`: the file is no volume. Errors: `reader_closed`, `reader_kind` (it has pages), `invalid_args` | 10 |
| `reader_part` | `{ session: string; part: number }` | `NovelBlock[]`: the text of one file of the light novel that is open. Errors: `reader_closed`, `reader_kind`, `reader_broken`, `file_missing` | 10 |
| `reader_marks` | `{ unitId: number }` | `NovelMark[]`: the bookmarks of a volume, in the order of the book | 10 |
| `reader_mark` | `{ session: string; part: number; block: number; on: boolean }` | `NovelMark[]`: puts a bookmark at a paragraph or takes the one there away | 10 |
| `reader_stop` | `{ session: string \| null }` | `null`. Without a session: whatever is open or still waited for | 10 |
| `reader_set` | `{ seriesId: number; mode?; direction?; firstAlone?; group?; scrollSpeed?; turnSeconds? }` | `ReaderLook`. Only what is given changes, `null` gives it back to Enten | 10 |

---

## Events

Listen with `listen(name, handler)` from `@tauri-apps/api/event`.

| Event | Payload | Rate / when |
|---|---|---|
| `enten:torrent-stats` | `{ items: TorrentStats[] }` | 1 Hz while any torrent is active. `TorrentStats.watchable: boolean`: its video can begin now (F166) |
| `enten:torrent-event` | `{ id: number; kind: "metadata" \| "queued" \| "state" \| "completed" \| "error"; torrent: Torrent }` | on change |
| `enten:direct-stats` | `{ items: { id: number; doneBytes: number; totalBytes: number \| null; downloadBps: number; etaSecs: number \| null }[] }` | 1 Hz while a direct download runs, and once more (empty) when the last one stops |
| `enten:direct-event` | `{ id: number }` (0 when it is not about one row) | the list of direct downloads changed: ask `direct_list` again |
| `enten:pause-all` | `{ paused: boolean }` | F82 · *Pause all* went on or off |
| `enten:intake` | `{ item: IntakeItem }` | F3 · an item arrived, or was added or rejected |
| `enten:rules` | `{ mode; state: "looking" \| "done"; queued: number; waiting: number }` | the rules looked at the sources, or something they fetched or asked changed |
| `enten:download-completed` | `{ id: number; seriesId?: number; unitIds: number[] }` | once the files are in the library. `seriesId` is left out for `Unsorted` |
| `enten:backup-looked` | `{ news: "away" \| "failed" \| null }`: Enten looked after the automatic backups. `news` only the first time something is wrong; ask `backup_trouble` for the rest | 08 |
| `enten:library-changed` | `{ mode: Mode; seriesIds: number[]; binned?: { seriesId: number; title: string; volume: number; chapters: number } }` (`seriesIds` empty: ask for the whole library again; `binned`: a volume came and this many of its loose chapters went to the recycle bin, D-88) | 08 · after filing, a scan or a match; while matching, at most one a second. After `library_set`, `library_remove` and `favorite_set` too. After fresh AniList data, and while the credits of the library are being asked for |
| `enten:player` | `{ fileId: number; unitId: number \| null; unitIds: number[]; seriesId: number \| null; title: string \| null; unit: { kind: UnitKind; number: number } \| null; player: PlayerKind; state: "opening" \| "playing" \| "paused" \| "ended"; positionS: number \| null; durationS: number \| null; ask: boolean; watched: boolean }` | 08 · on change, and about every 5 s while it is open. `unitIds` has every episode in the file. `ask` with `ended`: the player gave no position, so ask whether it was finished; `positionS` is then a guess from the time it was open. `watched`: it reached the mark in this sitting. While the app is locked nothing is sent, and `ended` waits for the unlock |
| `enten:read` | `{ waits: "start" \| "check"; fraction: number; bps: number; peers: number } \| { session: string; arriving: ReaderArriving } \| { session: string; filed: ReaderSession } \| { session: string; failed: string }` | 10 · only for a download that is read while it arrives ([reader.md](reader.md) §6) |
| `enten:watch` | `WatchState \| { positionS: number } \| { waits: "start" \| "check"; fraction: number; bps: number; peers: number } \| { arriving: Arriving } \| { failed: "file_threat" \| "download_gone" } \| { anime4k: string; reason: "battery" \| "drops" } \| { reason: "device" \| "untouched" } \| null` | 19 · all of it when something changed, only the position four times a second while it plays, a `reason` when Enten changed something by itself (the sound device went away, or the receiver refused the untouched sound), the three forms of a download that still arrives (`player.md` §4), and `null` when nothing plays any more |
| `enten:open-video` | `{ path: string }` | 19 · a video was opened from Windows while Enten runs |
| `enten:safety-status` | `SafetyReport` | after inspect, after scan, on policy skip |
| `enten:search-results` | `{ handle: string; status: "partial" \| "done" \| "error"; items: SearchHit[]; errors?: IpcError[]; sources: SourceAnswer[]; also?: string[] }` (`also`: what was asked besides the typed words, F187; `SourceAnswer = { id: string; state: "asking" \| "answered" \| "failed" \| "timeout" \| "waiting" \| "skipped"; ms: number \| null }`, one per source in the user's order; `ms` counts from the start of the search. The first event lists every source as `asking`, before any answers; in order, the line after its first source starts `waiting`, and the sources the line never reaches end `skipped`) | streaming |
| `enten:source-health` | `{ id: string; ok: boolean; latencyMs: number \| null; error: string \| null; reason: FailReason \| null }` (`sources_health`) | after each probe |
| `enten:sources-updated` | `{ updated: { id: string; name: string; mode: "anime" \| "manga" \| "both"; from: string \| null; to: string }[]; waiting: number }` | F85 · after the daily schedule updated sources by itself, only when it updated at least one; `waiting` counts updates it left for the user (a new host or another way of running) |
| `enten:sources-back` | `{ back: { id: string; name: string; mode: "anime" \| "manga" \| "both" }[] }` | F83, 26 Dec 2026: sources resting until they answer that a scheduled round found answering three times in a row; they are already switched back on |
| `enten:sources-stopped` | `{ stopped: { id: string; name: string; mode: "anime" \| "manga" \| "both"; error: string \| null; reason: FailReason \| null }[] }` | F83, 25 Dec 2026: after a scheduled round of checks, the sources that did not answer and are failing now (three misses in a row) but were not before it; sent only when there is one, so a source that stays down is reported once |
| `enten:sync-auth` | `{ service: string; ok: boolean; username?: string; error?: IpcError }` | OAuth finished |
| `enten:sync-event` | `{ service: string; phase: string; counts?: Record<string, number> }` | during sync |
| `enten:notification` | `AppNotification` | when a notification is stored |
| `enten:vpn-guard` | `{ up: boolean; iface: string; holding: boolean }` | F93 · on change (also drives the tray icon) |
| `enten:net-check` | `{ handle: string; step: { id; state: "run" \| "ok" \| "warn" \| "bad"; detail }; diagnosis?: string }` | F94 · per step |
| `enten:stalled` | `StalledOffer` | F95 · when a torrent crosses `stalledAfterMin` |
| `enten:power` | the same as `power_status` | F101, F82 · when any field changes |
| `enten:disk-guard` | `{ freeGb: number; reserveGb: number; waiting: number[] }` | F102 · on change |
| `enten:when-done` | `{ action: string; endsAt: number } \| { cancelled: true }` | F98 · countdown start / cancel |
| `enten:clipboard-magnet` | `{ magnet: string; name?: string }` | F106 · only when `intake.clipboard` |
| `enten:media-key` | `{ key: "play" \| "pause" \| "next" \| "previous" \| "stop" }` | F99 · OS media session → player |
| `enten:shortcut` | `{ id: "show" \| "pauseAll" }` | F107 · default `Ctrl+Alt+E` / `Ctrl+Alt+P` (confirmed, D-57) |
| `enten:lock-changed` | `{ locked: boolean }` | F33 · after lock / unlock (the webview's lock session follows it) |
| `enten:privacy-curtain` | `{ visible: boolean }` | F33 · the window lost or got back focus, or was minimised, while `security.secureScreen` is on |
| `enten:qb-import` | `{ done: number; total: number; current?: string }` | F104 · progress |
| `enten:share-progress` | `{ seriesId: number; done: number; total: number }` | D-87 · bytes read while a link for a whole series is made, at most twice a second |

---

## Shared types (must match on both sides)

See also `docs/reference/SPEC-technical.md`. Abbreviated here so every milestone uses the same names.

```ts
type Mode = "anime" | "manga";
type ThemeBase = "light" | "dark" | "system";
type PaletteId = // 24, `src/utils/consts/palettes.ts`
  | "shu" | "ai" | "matcha" | "sakura" | "kinzumi" | "jazz"
  | "jazz-night" | "tokyo" | "tokyo-jazz" | "tokyo-night" | "tokyo-jazz-night" | "frieren"
  | "frieren-night" | "journey" | "journey-night" | "akira" | "akira-night" | "enten"
  | "magatsumi" | "tobimune" | "koyoi" | "kuregumo" | "mumei" | "mumei-night";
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
  /** Languages the name states, as BCP 47 codes (`ja`, `en`, `es`, `es-419`, `es-ES`, `pt`, `fr`…). Left out when it names none. */
  languages?: {
    audio?: string[];       // `(English, Spanish Dubs)`, `[English Dub]`, `Audio Latino`
    subs?: string[];        // `Sub. Español`, `[Multiple Subtitle] [ENG][SPA-LA]`, `VOSTFR`
    unspecified?: string[]; // named without saying audio or subtitles: `[JAP/ENG/SPA]`
    dualAudio?: boolean;
    multiAudio?: boolean;   // also scene `MULTi`
    multiSubs?: boolean;
  };
  group?: string;
  version?: number;
  crc?: string;
  extension?: string;
  extras: string[];
}

interface SearchFilters {
  /** Anime: "480" | "720" | "1080" | "2160". Manga: "digital" | "scan", read from the release name. */
  resolution?: string | null;
  group?: string | null;
  trustedOnly?: boolean | null;
  minSeeders?: number | null;
  batches?: boolean | null;
  /** Left out when the name has one of them: a word, several in a row, a resolution (`720p`), or `dub` (F188). */
  exclude?: string[] | null;
  /** Only the typed words: no other names and no number counted the other way (F187). */
  exact?: boolean | null;
  /**
   * Audio the release carries: "ja" | "en" | "es" | "es-419" | "es-ES" | "dual" (dual or multi audio).
   * A name that says nothing about audio counts as Japanese; `Dual Audio` alone as Japanese and English.
   * "es-419" and "es-ES" also take a Spanish the name does not narrow.
   */
  audio?: string | null;
  /**
   * Subtitles the release carries: "en" | "es" | "es-419" | "es-ES" | "multi".
   * Multi-sub releases count for every language. A name that names no subtitles takes them from the
   * category (`Anime - English-translated`), else from the source's `lang`.
   */
  subs?: string | null;
  /**
   * Source ids. Only these are asked, so nobody waits for the others. Empty or missing: every source.
   * An id that Search may not ask (removed, off, hidden 18+) is passed over.
   */
  onlySources?: string[] | null;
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
  /** It was held back before (F121). `reason` is a code of `safety/`, or `user`. In Strict it blocks. */
  heldBefore?: { reason: string; at: number };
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
    | "play_queue"
    | "followed_new"
    | "source_latest"
    | "recently_downloaded"
    | "airing_today"
    | "plan_list"
    | "recently_added"
    | "almost_done"
    | "by_genre"
    | "because_you"
    | "custom_filter"
    | "tonight_30"
    | "followed_week"
    | "finale_soon"
    | "ready_offline"
    | "unread_volumes"
    | "tracker_trending"
    | "tracker_seasonal"
    | "tracker_list"
    | "widget_clock"
    | "widget_next"
    | "widget_pick"
    | "widget_downloads"
    | "widget_storage"
    | "widget_numbers"
    | "widget_search"
    | "widget_note"
    | "widget_todo"
    | "widget_missing"
    | "widget_add"
    | "widget_cleanup"
    | "widget_days"
    | "widget_season";
  config: {
    title?: string;
    layout: "hero" | "carousel" | "grid" | "list" | "feature" | "compact" | "timeline" | "ranked" | "week" | "deck" | "mosaic" | "widget";  // a widget has only its own
    width?: "full" | "two_thirds" | "half" | "third";  // absent: full, a widget a third (widget_season: half)
    note?: string;         // widget_note; over 1000 characters is refused
    card?: "poster" | "spine" | "banner" | "info" | "minimal" | "obi" | "tilt" | "flip" | "book" | "tide" | "drift" | "foil" | "stamp" | "photo" | "shoji" | "season";  // absent: the one its type has
    entrance?: "rise" | "drop" | "slide" | "ripple" | "deal" | "turn" | "fade" | "none";  // absent: the one its layout has
    limit: number;
    sourceId?: string;
    query?: string;
    filters?: SearchFilters;
    listKind?: "planning" | "current";
    provider?: "anilist" | "mal" | "kitsu";
    hidden?: boolean;
    genre?: string;        // by_genre; unset = the library's most common
    seedSeriesId?: number; // because_you; unset = the best liked
    filter?: {             // custom_filter
      status?: "any" | "active" | "planned" | "completed";
      genre?: string;
      minYear?: number;
      sort?: "recent" | "title" | "year" | "progress";
      unwatchedOnly?: boolean;
    };
  };
}

interface HomeBlockPayload {
  blockId: string;
  stale: boolean;
  fetchedAt: number;
  items: HomeBlockItem[];
  total: number;   // how many match, before the limit
  about?: string;  // the genre, the seed's title or the source's name
  numbers?: { series: number; finished: number; done: number; onDisk: number; bytes: number };  // widget_numbers
  emptyReason?: "no_source" | "source_off" | "no_items" | "no_tracker" | "error";
  error?: string;  // also beside items: they are from before (`stale`)
}

interface HomeBlockItem {
  title: string;
  romaji?: string;
  native?: string;
  poster?: string;
  banner?: string;
  color?: string;
  seriesId?: number;
  progress?: number;       // 0 to 1
  unit?: { kind: "episode" | "chapter" | "volume" | "special"; number: number };
  unitId?: number;
  fileId?: number;         // Continue: its file, while it is on this computer
  frame?: string;          // Continue: the picture it was left at, a `data:` URL
  note?: HomeNote;         // why it is here, as numbers; the UI words it
  torrentId?: number;      // a finished download
  sizeBytes?: number;
  safetyBadge?: "clean" | "skipped" | "blocked" | "unchecked";
  release?: SearchHit;     // a release a source lists
  parsed?: ParsedRelease;  // for `release` and `torrentId`
  versions?: Array<{ release: SearchHit; parsed: ParsedRelease }>;  // the same release in each quality, the sharpest first; absent for one
}

// Tagged by `kind`: paused, tonight, left, finale, on_disk, unread, airs, released, added, downloaded, length, shares, missing, on_air, arrived.
// The fields of each are in `src/api/Home/index.ts`.
type HomeNote = { kind: string };

interface HomeBuilder {
  previews: Array<{ type: HomeBlock["type"]; items: HomeBlockItem[]; total: number; about?: string }>;
  genres: string[];
  seeds: Array<{ seriesId: number; title: string }>;
}

Full `Settings` is `docs/reference/settings.schema.json`.

## Platform info for blur effects (F112) — follow-up to Milestone 06 · docs v1.14

| Command | Args | Returns | Notes |
|---|---|---|---|
| `platform_info` | — | `PlatformInfo` | Read-only. Called once at startup; the frontend keeps the result. |

```ts
type PlatformInfo = {
  platform: "windows" | "macos" | "linux" | "other";
  /** Loaded WebKitGTK version (the library actually linked at runtime, not the one the distro lists). null off Linux. */
  webkitgtk: { major: number; minor: number; micro: number } | null;
};
```

- Linux: `webkit2gtk-sys` `webkit_get_major_version()` / `webkit_get_minor_version()` / `webkit_get_micro_version()`, behind `#[cfg(target_os = "linux")]`, with `webkit2gtk-sys = "3.1"` under `[target.'cfg(target_os = "linux")'.dependencies]` (the version already in the tree through wry). The user agent does not carry the WebKitGTK version, and an AppImage can bundle an older library than the system has, so only the runtime call is reliable.
- The version is a **hint** shown next to the setting. It never turns blur on by itself: the GPU driver matters as much as the version (D-59 b).
- The setting itself is `theme.blurEffects` (`settings_get` / `settings_set`). Blur is on when: reduced motion is off **and** (`on`, or `auto` and platform is `windows` or `macos`).

## Library, Following and people (F114–F119) — docs v1.15

| Command | Args | Returns | Milestone |
|---|---|---|---|
| `franchise_groups` | see *Library, sixteen more (D-88)* | | 08 (F115, F75) |
| `following_overview` | see *Rules* | | 09 (F116) |
| `people_follows` / `people_follow_set` | see *Rules* | | 09 (F119, F149) |

- `library.*` / `following.*` / `theme.blurLevel` go through `settings_get` / `settings_set`. *Mark as seen* is `following_seen`.
- New works of somebody who is followed come as a notification of the system. The inbox (F169) does not exist yet.
- Commands for F120–F148 are listed in `polished-features.md` §2.22 when their phase is scheduled.

## v1.16 (RC-19)

| Command | Args → result | F |
|---|---|---|
| `journal_list` / `journal_upsert` | `{ mode }` / entry | F150 |
| `party_create` / `party_join` / `party_command` / `party_chat` / `party_react` / `party_leave` | see `watch-party.md` | F151 |
| `favorites_sync_now`, and the other kinds of `favorites_*` | see `favorites.md` | F157 / F158 |
| `inbox_list` / `inbox_mark` / `inbox_archive` | `{ mode }` | F169 |
| `settings_index` | → the build-time search index | F173 |

`people_get`, `people_list`, `series_credits`, `units_mark_upto` and `favorites_*` for series moved to *Library, series, progress* (M08). `release_compare` is dropped: F164 compares results `search_query` already gave.
