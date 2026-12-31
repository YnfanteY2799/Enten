# M27 — Move in from anywhere

> Added in docs v1.52 (31 Dec 2026, D-110). Makes switching to Enten from other desktop/media apps painless and non-destructive.

## Goal

Let a new user bring their existing anime and manga library, watch/read history, and progress into Enten from **Taiga**, **Seanime**, **Jellyfin / Plex** watch history, **Stremio**, and **Kodi** — with a clear dry-run preview before anything is written.

## Context

- Existing tracker list import (F35 in M01/M06), qBittorrent import (F104 in M07), and Mihon `.tachibk` import (M17b).
- M09 pluggable tracker & external-IDs layer (`09-rules-scheduling.md`, D-103) + Fribb ID maps allow matching imported IDs across AniList, MAL, Kitsu, TMDB, TVDB, and IMDB without hardcoding AniList.
- Decisions: D-110 (M27 move in from anywhere).

## Scope

**In:**
1. **Unified Import Wizard** (reachable from Setup and Settings → Import / Export) with a 3-step flow: *Pick app & file/endpoint → Dry-run preview (matched, unmatched, conflicts) → Apply with Undo*.
2. **Importers:**
   - **Taiga:** local XML/JSON library export, history, and local folder mappings.
   - **Seanime:** local DB/JSON export of library entries, progress, and tracker IDs.
   - **Jellyfin & Plex:** read-only watch history import via local server URL + API token (token used transiently or stored in keychain `secret_ref` if user chooses periodic pull; LAN allow-list respected) or exported JSON/CSV.
   - **Stremio:** exported library JSON (`library.json`) — maps IMDB/TMDB/Kitsu IDs via M09's Fribb ID maps into Anime mode.
   - **Kodi:** exported `videodb.xml` / JSON library & watched-episode state.
3. **Mode & safety hygiene:** strictly routes anime entries to Anime mode and manga entries to Manga mode (never mixed); never deletes or modifies the source app's files; preserves higher local progress by default unless the user selects *Overwrite with imported*.

**Out:** Two-way live sync with Jellyfin, Plex, Stremio, or Kodi; importing sources/addons from Stremio or Kodi; bundling any source manifests.

## Tasks

1. Create `src-tauri/src/importers/` with a common `ImportPreview` / `ImportApply` trait and per-app parsers (`taiga.rs`, `seanime.rs`, `jellyfin.rs`, `plex.rs`, `stremio.rs`, `kodi.rs`).
2. Wire ID resolution through M09's `series_external_ids` + Fribb ID map table so IMDB/TVDB/TMDB/MAL/AniList/Kitsu IDs match cleanly even in Local-only mode.
3. Implement dry-run diffing (new series, progress updates, skipped lower-progress items, unmatched titles with manual pick).
4. Build the Import Wizard UI under Settings → Import / Export (reusing the Setup/Library visual language).

## Acceptance criteria

- Every supported format (Taiga, Seanime, Jellyfin, Plex, Stremio, Kodi) parses fixture exports into a clear dry-run preview showing exact counts before writing a single DB row.
- Applying an import is idempotent: importing the same file twice creates zero duplicate series or history rows.
- External server tokens (Jellyfin/Plex) are never written to SQLite, `settings.json`, or logs.
- Anime and manga entries never mix.

## Tests

- Fixture-based unit tests for all 6 importers (valid exports, partial/messy titles, duplicate re-import idempotency, conflict resolution).

## Verification

```bash
cd src-tauri && cargo test importers::
bunx tsc --noEmit && bunx biome check .
```

## Done when

A user migrating from Taiga, Seanime, Jellyfin, Plex, Stremio, or Kodi can preview and import their library and history into Enten cleanly in under two minutes.
