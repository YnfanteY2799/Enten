# Mihon compatibility — agent spec (F34)

Narrative: `docs/human/EXTENSIONS.md` §10. Feature text: SPEC-technical.md §5 F34 and §17.5.1. This file is the contract. Verified against upstream source in December 2026; re-check the cited files if a field number disagrees at implementation time.

Enten does **not** run Mihon APKs, does **not** ship a JVM, and does **not** bundle any Mihon repository or extension. Compatibility is about **shared identifiers, shared files, and an optional local bridge**.

---

## 1. Source IDs (must match Mihon)

Mihon (and Aniyomi's `HttpSource` / `AnimeHttpSource`) generate a source ID in `generateId(name, lang, versionId)`:

Verified in [mihon `HttpSource.kt`](https://github.com/mihonapp/mihon/blob/master/source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/online/HttpSource.kt) and [aniyomi `HttpSource.kt`](https://github.com/aniyomiorg/aniyomi/blob/master/source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/online/HttpSource.kt) (same body):

```kotlin
val key = "${name.lowercase()}/$lang/$versionId"
val bytes = MessageDigest.getInstance("MD5").digest(key.toByteArray())
return (0..7).map { bytes[it].toLong() and 0xff shl 8 * (7 - it) }.reduce(Long::or) and Long.MAX_VALUE
```

Normative rules for Enten:

1. Build the key as `{name_lower}/{lang}/{versionId}` with `/` separators and no spaces around them.
2. `name_lower` is `name` in lowercase. Kotlin's `String.lowercase()` on the JVM uses the **default locale**. Source names in the wild are almost always ASCII, where this equals Unicode `Lowercase_Mapping`. Enten MUST use Unicode default-insensitive (locale-root) lowercasing for ASCII and MUST add a fixture if a non-ASCII name is ever needed. Do not use a Turkish or other default locale that would change `I`/`i`.
3. `lang` is the source language code as the extension declares it (`en`, `ja`, `all`, …), **not** lowercased again if it is already a code.
4. `versionId` is the integer `versionId` (default `1`), rendered in decimal, **not** the display semver of the package.
5. Hash the key as **MD5 of the UTF-8 bytes**. Kotlin `String.toByteArray()` is UTF-8.
6. Take the **first 8 bytes** (64 bits). Assemble them **big-endian** into a signed 64-bit integer: `byte[0]` is the most significant byte.
7. Clear the sign bit with `AND 0x7FFFFFFFFFFFFFFF` (`Long.MAX_VALUE`). IDs are always non-negative.

Worked fixture (MUST pass in unit tests):

| name | lang | versionId | key | MD5 | ID (decimal) |
|---|---|---|---|---|---|
| `Example` | `en` | `1` | `example/en/1` | `435429e8ceba1c5d6ef2991405624faf` | `4851548778462321757` |
| `XAnime` | `en` | `1` | `xanime/en/1` | `ad46396b4a508490f565a6ef4e67ec0c` | `3262358113047577744` |

Store this value as `sources.mihon_id` (INTEGER, 64-bit). The Enten plugin `id` (dotted string, e.g. `example.xanime`) stays as the package id. A source named "XAnime" with `lang=en` and `versionId=1` in both apps therefore shares `mihon_id` and a `.tachibk` maps with no prompt.

Extensions that override `id` instead of using `generateId` are rare; on import, trust the `source` field in the backup and the `BackupSource` name list, then fall through the mapping steps in §3.

---

## 2. `.tachibk` file format

A `.tachibk` (sometimes `.proto.gz`) is **gzip-compressed Protocol Buffers** (kotlinx.serialization protobuf, proto2-style field numbers). Detect gzip by the `1F 8B` header; if absent, try raw protobuf.

**Format window.** Mihon 0.21.0 (11 Oct 2026) [announced](https://mihon.app/changelogs/v0.21.0) that it is the last major version to restore the Tachiyomi `.tachibk` format. Enten implements **this** format, as declared in Mihon `Backup*.kt` and Aniyomi `Backup*.kt` in December 2026. If Mihon ships a successor, extend F34; do not invent a new format here. Users on a post-0.21 Mihon may need to export from 0.21 first, or from the new format once it is documented.

### 2.1 Root message

**Mihon** (`eu.kanade.tachiyomi.data.backup.models.Backup`):

| # | Field | Type | Enten reads | Enten writes (Mihon export) |
|---|---|---|---|---|
| 1 | `backupManga` | repeated BackupManga | yes (manga mode) | yes |
| 2 | `backupCategories` | repeated BackupCategory | yes | yes |
| 101 | `backupSources` | repeated BackupSource | yes (name ↔ id map) | yes, for every manga source we emitted |
| 104 | `backupPreferences` | repeated | **skip** (Mihon app prefs) | no |
| 105 | `backupSourcePreferences` | repeated | **skip** | no |
| 106 | `backupExtensionStores` / Mihon `backupExtensionStores` | repeated | **skip** (repo URLs the user can re-add) | no |

Legacy field 100 (`backupBrokenSources`) is ignored.

**Aniyomi** current `Backup` keeps the Mihon manga fields and adds anime in the 5xx range. Older Aniyomi / Anikku used low numbers. Enten MUST detect both:

| Field | Current Aniyomi / Animetail | Legacy Aniyomi / Anikku |
|---|---|---|
| `isLegacy` (detection flag) | 500 (bool) | — |
| `backupAnime` | **501** | **3** |
| `backupAnimeCategories` | **502** | **4** |
| `backupAnimeSources` | **503** | **103** |
| `backupExtensions` | 504 | 106 |
| `backupAnimeExtensionStores` / `backupAnimeExtensionRepo` | 505 | 107 |
| `backupCustomButton` | 506 | 109 |

A file may contain both manga (1, 2, 101) and anime (501–503 or 3–4, 103). Import manga into manga mode and anime into anime mode; never mix. When **exporting** for Mihon, write only fields 1, 2, 101 (and empty 104–106 if needed). When exporting for Aniyomi, write manga the same way **and** current 5xx anime fields (not the legacy 3/4/103 numbers, unless the user picks "legacy Anikku").

### 2.2 BackupManga (Mihon)

Verified in [BackupManga.kt](https://github.com/mihonapp/mihon/blob/master/app/src/main/java/eu/kanade/tachiyomi/data/backup/models/BackupManga.kt):

| # | Field | Use in Enten |
|---|---|---|
| 1 | `source` (int64) | Mapping key (Mihon source ID) |
| 2 | `url` | Source-local entry URL; fallback mapping key |
| 3 | `title` | Series title; AniList match (F2) if no tracker id |
| 4–7 | `artist`, `author`, `description`, `genre` | Metadata fill-ins if we have none |
| 8 | `status` | Library status (Mihon's int enum; map to Enten status) |
| 9 | `thumbnailUrl` | Cover URL to fetch; do not embed copyrighted art in the backup |
| 13 | `dateAdded` | Library added-at |
| 14 | `viewer` | Fallback reader flags if 103 is missing |
| 16 | `chapters` | Read/bookmark/progress (BackupChapter) |
| 17 | `categories` | Indexes into `backupCategories` |
| 18 | `tracking` | Tracker links (BackupTracking) — primary progress source when present |
| 100 | `favorite` | In-library flag (default true in Mihon backups) |
| 101 | `chapterFlags` | Chapter sort/filter flags; store if we have an equivalent, else skip |
| 103 | `viewer_flags` | Preferred over 14 |
| 104 | `history` | BackupHistory |
| 105 | `updateStrategy` | Follow / skip updates |
| 107 | `favoriteModifiedAt` | Fallback for dateAdded |
| 108 | `excludedScanlators` | Per-series excluded groups |
| 110 | `notes` | Series notes |
| 111 | `initialized` | Whether metadata was loaded |
| 112 | `memo` | Opaque JSON bytes; round-trip, do not interpret |
| 113 | `nextUpdate` | Next follow check |

Skip unknown fields. Do not require 108–113 when reading older files.

### 2.3 BackupChapter

[BackupChapter.kt](https://github.com/mihonapp/mihon/blob/master/app/src/main/java/eu/kanade/tachiyomi/data/backup/models/BackupChapter.kt):

| # | Field |
|---|---|
| 1 | `url` |
| 2 | `name` |
| 3 | `scanlator` |
| 4 | `read` |
| 5 | `bookmark` |
| 6 | `lastPageRead` |
| 7 | `dateFetch` |
| 8 | `dateUpload` |
| 9 | `chapterNumber` (float) |
| 10 | `sourceOrder` |
| 13 | `memo` (bytes) |

### 2.4 BackupHistory

[BackupHistory.kt](https://github.com/mihonapp/mihon/blob/master/app/src/main/java/eu/kanade/tachiyomi/data/backup/models/BackupHistory.kt): `url` (1), `lastRead` (2, epoch ms), `readDuration` (3, ms).

### 2.5 BackupTracking

[BackupTracking.kt](https://github.com/mihonapp/mihon/blob/master/app/src/main/java/eu/kanade/tachiyomi/data/backup/models/BackupTracking.kt):

| # | Field | Notes |
|---|---|---|
| 1 | `syncId` | Tracker id — see §4 |
| 2 | `libraryId` | Remote library row; 0 is allowed |
| 3 | `mediaIdInt` | Deprecated; use if 100 is 0 |
| 4 | `trackingUrl` | Remote URL |
| 5 | `title` | Title on the tracker |
| 6 | `lastChapterRead` (float) | Progress |
| 7 | `totalChapters` | |
| 8 | `score` | Tracker's scale (AniList 0–100, MAL 0–10, …) |
| 9 | `status` | Tracker's status enum |
| 10 | `startedReadingDate` | epoch ms |
| 11 | `finishedReadingDate` | epoch ms |
| 12 | `private` | Private list flag |
| 100 | `mediaId` (int64) | Remote series id (AniList media id, MAL id, …) |

### 2.6 BackupCategory and BackupSource

- Category: `name` (1), `order` (2), `id` (3), `flags` (100). BackupManga.categories is a list of indexes/ids into this list — implement the same resolution Mihon uses (match by `id` when non-zero, else by position).
- Source: `name` (1), `sourceId` (2). This is the human name for the numeric id, used when an installed Enten source does not share the id.

### 2.7 BackupAnime / BackupEpisode (Aniyomi)

[BackupAnime.kt](https://github.com/aniyomiorg/aniyomi/blob/master/app/src/main/java/eu/kanade/tachiyomi/data/backup/models/BackupAnime.kt) mirrors manga for fields 1–9, 13, 16–18, 100–107, 109, 112 (16 is `episodes`, 101 is `episodeFlags`). Aniyomi-only: `backgroundUrl` (500), `parentId` (502), `id` (503, season linkage only), `seasonFlags` (504), `seasonNumber` (505), `seasonSourceOrder` (506), `fetchType` (507).

[BackupEpisode.kt](https://github.com/aniyomiorg/aniyomi/blob/master/app/src/main/java/eu/kanade/tachiyomi/data/backup/models/BackupEpisode.kt): 1 `url`, 2 `name`, 3 `scanlator`, 4 **`seen`** (not `read`), 5 `bookmark`, 6 `lastSecondSeen`, 16 `totalSeconds`, 7 `dateFetch`, 8 `dateUpload`, 9 `episodeNumber`, 10 `sourceOrder`, 11 `lastModifiedAt`, 12 `version`, 13 `memo`, plus `fillermark` (501), `summary` (502), `previewUrl` (503).

Map `seen` → watched, `lastSecondSeen` / `totalSeconds` → playback position (F20). `fillermark` may seed F27 as a **user-sourced** marker with provenance "imported from Aniyomi backup", never as invented filler.

---

## 3. Import / export mapping

Import lives next to F18: Settings → Backup → **Import from Mihon or Aniyomi**, and Setup → Restore. A `.tachibk` is not an `.enten-backup`; do not run the zip/checksum path on it. After a successful import, the user still has a normal Enten library and can export `.enten-backup`.

**What we take:** series (title, flags, dates), categories, chapter/episode progress, bookmarks, history, tracker links, excluded scanlators, notes. **What we never take:** media files, custom covers as blobs, Mihon/Aniyomi app preferences, extension APKs, source logins, API keys.

### 3.1 Automatic source mapping (in this order)

For each backup entry, find an **installed** Enten source in the same mode:

1. **Same Mihon id.** `entry.source == sources.mihon_id`. This is the no-prompt path when both apps use the formula in §1 for a source of the same name, language and `versionId` (e.g. "XAnime" in both).
2. **Name + language.** Compare `BackupSource.name` (or the extension name) case-insensitively plus `lang`. If exactly one installed source matches, use it and remember the mapping.
3. **Entry URL.** Parse `entry.url` and match host (and, if needed, path prefix) against an installed source's base URL / host allow-list.
4. **Pick source.** Anything left is listed in a "Pick source" step: cover, title, backup source name, and the installed Enten sources (plus "Skip this series" and "Don't have this source yet"). The choice is stored in `source_id_map (mihon_id → enten source row)` and reused for the rest of the file and future imports.

Unmapped series are not silently dropped. The summary shows mapped / needs a pick / skipped counts before anything is written. A mapped import merges with an existing Enten series when a tracker id (step §4) or an AniList match (F2, ≥ 0.85) says they are the same work; progress follows F15 conflict rules if both sides have a value.

### 3.2 Export a `.tachibk` Mihon can read

Settings → Backup → **Export for Mihon** (manga) and **Export for Aniyomi** (manga + anime). Write gzip protobuf with the field numbers above. Every exported series MUST have `source` set to `sources.mihon_id` (compute it if missing, with `versionId` default 1). Include a `backupSources` / `backupAnimeSources` row for each id. Chapter `read` / episode `seen`, `lastPageRead` / `lastSecondSeen`, bookmarks, history and `BackupTracking` (with `syncId` + `mediaId`) MUST round-trip.

Acceptance: import a fixture `.tachibk` whose sources share ids with the test sources → library, progress and tracker links match; export → a current Mihon 0.21 (or the fixture decoder) reads the file; change a source name in Enten but keep the same `mihon_id` → still maps.

### 3.3 Aniyomi anime sources that are not torrent sites (docs v1.1)

Most Aniyomi anime extensions read streaming sites. Enten does not stream, but since v1.1 it plans **DDL and WASM sources** (F64–F65, v1.x; `sources.md`, `enten-package.md`) that download the files such sites link to. Mapping is unchanged (§3.1): an Aniyomi “JKAnime” / `es` entry maps by **name + language** to an installed Enten source called “JKAnime” with `lang: "es"` (any kind), then by entry URL host against the source's `permissions.hosts`. The Mihon id formula (§1) also applies to these sources, so a source that copies the Aniyomi name, language and `versionId` maps on step 1.

Rules: the mapping never installs anything; if no Enten source matches, the entry goes to **Pick source** with “Don't have this source yet”. Episodes keep `seen` / `lastSecondSeen`. Enten does not translate or run Aniyomi extension code (Kotlin/APK);  a person writes the Enten source (the formats are public). Prototype: `#/Import?step=1` in RC-06 shows the JKAnime row.

---

## 4. Tracker IDs (live sync)

A backup copies progress once. **Live** stay-in-sync is F15: AniList, MyAnimeList, Kitsu. On import, `BackupTracking.mediaId` (or `mediaIdInt`) plus `syncId` is the key we attach to the series so later sync writes hit the same remote row.

Mihon `BaseTracker` ids, verified in the tracker classes (December 2026):

| `syncId` | Service | Enten F15 |
|---|---|---|
| 1 | MyAnimeList | yes |
| 2 | AniList | yes |
| 3 | Kitsu | yes |
| 4 | Shikimori | store, do not connect in MVP |
| 5 | Bangumi | store, do not connect in MVP |
| 6 | Komga | skip (local server) |
| 7 | MangaUpdates | store, do not connect in MVP |
| 8 | Kavita | skip |
| 9 | Suwayomi | skip (see §6) |

Map MAL / AniList / Kitsu scores and status enums into Enten's existing converters (§12). If the user is not logged into that tracker yet, keep the remote id and ask them to connect (same pattern as F18 secrets). Incognito series (F30 / F33) still never write to a tracker.

---

## 5. Repo format (distribution)

### 5.1 What Keiyoushi publishes today

Verified against [keiyoushi/extensions-source `merge-repo.py`](https://github.com/keiyoushi/extensions-source/blob/master/.github/scripts/merge-repo.py) and [index.proto](https://github.com/mihonapp/tachiyomix/blob/master/index/index.proto) (December 2026):

| File | Role |
|---|---|
| **`index.pb`** | What current Mihon-based apps add. **Gzip-compressed protobuf** `Index`. This is the canonical remote catalogue. |
| **`index.json`** | The same `Index` message as JSON (human-readable, large). |
| **`repo.json`** | Repo name, website, pointer to `index.pb`, APK signing-key fingerprint. |
| **`index.min.json`** | **Legacy.** Official Keiyoushi file is now a two-entry placeholder telling outdated apps to update. Do not treat a live Keiyoushi `index.min.json` as a real catalogue. The historical array shape is listed below, as a read-only fallback for old third-party repos. |

Protobuf `Index` (field numbers):

- `name` (1), `badgeLabel` (2), `signingKey` (3, hex fingerprint of the APK signing key), `contact` (4: `website` 1, `discord` 2)
- `extensionList` (101) **or** `extensionListUrl` (102)
- `ExtensionList.extensions` (1) → `Extension`: `name` (1), `packageName` (2), `resources` (3), `extensionLib` (4), `versionCode` (5), `versionName` (6), `contentWarning` (7: 0 unspecified, 1 safe, 2 mixed, 3 nsfw), `sources` (8)
- `Resources`: `apkUrl` (1), `iconUrl` (2)
- `Source`: `id` (1, the Long from §1), `name` (2), `language` (3), `homeUrl` (4), `mirrorUrls` (5), `message` (7)

Legacy `index.min.json` array entries (when the file is a real catalogue, not the placeholder): `name`, `pkg`, `apk`, `lang`, `code`, `version`, `nsfw` (0/1), `sources[]` with `name`, `lang`, `id` (stringified Long), `baseUrl`, sometimes `versionId`.

### 5.2 How Enten uses the same shape

The Keiyoushi-style **`index.pb` / `index.json` is the remote distribution mechanism** for Enten extensions (F14). A repo maintainer can publish **one index that both apps read**:

- Mihon reads `resources.apkUrl` and the APK signing key in `signingKey`. It ignores unknown fields.
- Enten reads a new `Resources` field, **`entenUrl` (3)**, plus optional **`entenSha256` (4)** (hex sha256 of the package). `entenUrl` points at an **Enten package** (a bare `source-manifest.v1.json` — torrent or `kind: "ddl"` — or a signed `.enten` zip holding a manifest plus a WASM component for a source or a host resolver; `enten-package.md`), never an APK. Enten does not download or load APKs.
- `sources[].id` is the shared Long from §1, so backup import and the two apps agree.
- `contentWarning == 3` maps to Enten's `nsfw` / hide-18+ (F33).

Signing: Mihon's trust is the APK key fingerprint. Enten's trust for a remote repo remains TOFU of a repo key. For a dual index, Enten pins `signingKey` on first add **and** verifies each Enten package hash against `entenSha256`. A dual-publishing repo may also ship an Enten-signed `index.min.json` (`repo-index.v1.json`) next to `index.pb`; if both exist, prefer `index.pb` when `entenUrl` is present.

### 5.3 What stays as `repo-index.v1.json`

Local folder repos, unsigned personal catalogues, and the `enten-source build-index` path **keep** Enten's signed `index.min.json` (`schema/repo-index.v1.json`). That is still the MVP way to develop and to add a repo that is Enten-only. Remote community distribution should speak `index.pb`.

Do not add, document, or default to a public Keiyoushi (or any other) URL in the app. The formats are cited so Enten can *read* an index the user pastes, and so a community can *publish* Enten packages without inventing a third layout.

---

## 6. Suwayomi-Server bridge (post-MVP, manga only)

[Suwayomi-Server](https://github.com/Suwayomi/Suwayomi-Server) is a **separate** open-source program the user installs on their own machine. It loads real Mihon extensions inside a **Java runtime** and exposes them on localhost.

How Enten would use it, when this ships:

- The user installs and runs Suwayomi-Server, adds whatever extension repos *they* choose, and pastes the server URL into Enten (Sources → Add → **Suwayomi**). Default URL is typically `http://127.0.0.1:4567`. Optional basic auth or a server password belongs in the OS keychain, never in `settings.json`.
- Enten treats the server as **one source adapter** ("Suwayomi"), not as N bundled Mihon extensions. Search, details, chapter lists and page images go through the server. Preferred API: **GraphQL** `POST /api/graphql` (also exposed as `POST /graphql` on some builds). Useful operations: `fetchSourceManga` (SEARCH / POPULAR / LATEST), manga details, `fetchMangaAndChapters` / `chapters`, `fetchChapterPages` (returns page URLs). A REST surface still exists under `/api/v1/source/…` and `/api/v1/manga/…` (search, chapters, `…/page/{index}`) and may be used as a fallback; GraphQL is the one to implement first. Re-check paths against the installed server version.
- Pages are images for the **manga reader (F8)**. This is not a torrent source: there is no magnet, no Safety Check of a payload, no filing into the anime library.
- Limits: **manga only** (Aniyomi anime extensions do not run here). The user must run the server; Enten does not ship Java or start it. If the server is down, the adapter is failing, same as any other source. Enten still ships **zero** extension APKs.

Not in the MVP. Do not build the adapter until the post-MVP slice is scheduled.

---

## 7. Settings and IPC (sketch)

- Settings → Backup: **Import from Mihon / Aniyomi…**, **Export for Mihon…**, **Export for Aniyomi…**, plus the existing F18 actions. Setup welcome: accept `.tachibk` as well as `.enten-backup`.
- Settings → Sources & sync (or the Sources screen): later, **Connect a Suwayomi server**.
- Commands (names to add in `ipc.md` when implemented): `backup_import_tachibk`, `backup_export_tachibk({ flavor: "mihon" | "aniyomi" })`, `sources_map_mihon_id`. No Suwayomi command in MVP.
