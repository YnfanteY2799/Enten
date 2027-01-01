# M18b — Mihon companion

> Added in docs v1.52 (31 Dec 2026, D-109). Builds on M18 (`18-source-kit.md`) and `docs/reference/mihon-compat.md` (F34). Manga mode only (anime and manga never mix).

## Goal

Let an existing Mihon (or Tachiyomi / Komikku / Aniyomi manga) user move into Enten — or run Enten alongside Mihon — without losing their library, reading progress, or extension workflow: import `.tachibk` backups, bridge to Suwayomi-Server through a thin Rust GraphQL adapter, keep `.cbz` chapter folders in sync, and optionally interoperate with SyncYomi.

Enten still ships **zero built-in sources**, does **not** run Mihon APKs, does **not** bundle a JVM, and does **not** host or bundle any Mihon extension repo.

## Context

- Contract: `docs/reference/mihon-compat.md` (F34: Mihon source IDs, `.tachibk` protobuf schema, `ComicInfo.xml`, chapter layout).
- M09 pluggable tracker & external-IDs layer (`09-rules-scheduling.md`, D-103) maps `BackupTracking.syncId` (1 = MAL, 2 = AniList, 3 = Kitsu, etc.) directly into `series_external_ids`.
- Decisions: D-109 (M18b Mihon companion; Suwayomi hosting choice still open).
- Suggested migration: `0051_mihon_bridge.sql` (or next available `0048+` number when M18b starts).

## Open question (UNDECIDED — do not pick silently)

**How should the Suwayomi-Server bridge be hosted?** Yassett has explicitly deferred this decision until he reviews the trade-offs further:

- **Option A — External Suwayomi URL only (to start):** the user runs their own Suwayomi-Server (locally, on a NAS, or over Tailscale) and pastes its base URL + optional credentials (stored in OS keychain `secret_ref`) into Settings → Sources → *Mihon bridge*. Enten stays lightweight with zero bundled Java/server management.
- **Option B — 1-click managed Suwayomi sidecar:** Enten can optionally download/launch and manage a local Suwayomi-Server process on demand (with health checks, port binding to `127.0.0.1`, and clean shutdown on exit), while still supporting an external URL.

> **Stop rule for implementers:** Before writing sidecar download/process-management code, confirm with Yassett whether M18b ships Option A first or includes Option B from day one. The thin Rust GraphQL adapter itself is identical for both options.

## Scope

**In:**
1. **`.tachibk` backup import (and export preview):** parse gzipped protobuf `.tachibk` / `.proto.gz` backups into Enten's manga library (series, categories, read/bookmarked chapters, reading history, and `BackupTracking` external IDs for MAL / AniList / Kitsu / local). Dry-run preview before writing; never overwrites newer local progress without confirmation.
2. **Suwayomi-Server bridge (thin Rust GraphQL adapter):** connect to a Suwayomi-Server GraphQL endpoint (respecting LAN allow-list and keychain `secret_ref` for auth), browse user-installed Suwayomi manga sources inside Enten's Manga mode, search, fetch chapter lists, and download chapters through Enten's Safety Check into the library.
3. **`.cbz` folder sync:** two-way compatible folder layout (`{Title}/Chapters/c{ch:03}.cbz` with `ComicInfo.xml` metadata) so chapters downloaded by Mihon/Suwayomi or Enten are recognized immediately without duplicating files.
4. **SyncYomi compatibility (opt-in):** optional SyncYomi client integration (user-supplied SyncYomi server URL + API key in OS keychain `secret_ref`) to push/pull Mihon-compatible library & progress snapshots for users running Mihon on Android alongside Enten on desktop.

**Out:** Running Android APKs or bundling a JVM inside Enten; bundling any Mihon extension repo URLs; mixing anime and manga entries from Aniyomi backups into one view (if an Aniyomi backup contains anime entries, import them strictly into Anime mode with a separate preview section, never mixed).

## Tasks

1. Implement protobuf `.tachibk` reader (and dry-run diff summary) in `src-tauri/src/mihon/tachibk.rs`, mapping tracking IDs via M09's `series_external_ids`.
2. Implement the thin Rust GraphQL client in `src-tauri/src/mihon/suwayomi.rs` (query sources, search, manga details, chapters, page fetch → CBZ packer → F31/F121 Safety Check).
3. Implement `.cbz` + `ComicInfo.xml` two-way scanner/writer so Mihon/Suwayomi folders and Enten's manga library stay in sync without file duplication.
4. Implement optional SyncYomi adapter in `src-tauri/src/mihon/syncyomi.rs` (off by default, credentials in OS keychain only).
5. Add migration `0051_mihon_bridge.sql` (bridge mappings, SyncYomi sync cursor, `.cbz` sync state) and Settings → Sources → *Mihon companion* UI.
6. Confirm the Open Question (Option A vs Option B) with Yassett before implementing any managed sidecar lifecycle.

## Acceptance criteria

- Importing a real `.tachibk` fixture populates manga series, categories, read chapters, and tracker external IDs accurately, with a dry-run preview first.
- Searching and downloading a chapter via a local/mock Suwayomi GraphQL server produces a valid `.cbz` that passes Safety Check (F31/F121) and opens in Enten's M10 reader.
- Existing Mihon/Suwayomi `.cbz` folders with `ComicInfo.xml` are recognized without re-downloading.
- SyncYomi credentials and Suwayomi tokens never appear in SQLite, `settings.json`, or logs.
- Anime and manga remain strictly separated.

## Tests

- Unit tests with anonymized `.tachibk` fixtures (categories, read flags, `BackupTracking` IDs, conflict handling).
- Mock Suwayomi GraphQL server integration tests (search, chapter fetch, auth error, Safety Check rejection of disguised executable).
- `.cbz` / `ComicInfo.xml` round-trip tests and SyncYomi mock push/pull tests.

## Verification

```bash
cd src-tauri && cargo test mihon::
bunx tsc --noEmit && bunx biome check .
```

## Done when

A Mihon user can import their `.tachibk`, connect their Suwayomi bridge (under whichever hosting option Yassett picks), read their `.cbz` chapters in Enten, and optionally sync progress with SyncYomi — with zero built-in sources.
