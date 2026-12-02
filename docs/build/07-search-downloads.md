# M07 — Home, Search, and Downloads

## Goal

A user lands on a configurable Home (F32), can add a source in the UI, search the current mode, merge results, and download them through the Safety Check. F1, F2 (matching UI), F4, remaining F14 UI, F32 MVP blocks.

## Context

- `docs/reference/home.md` and `docs/reference/design-system.md` (Home, Search, Downloads, Sources, magnet dialog)
- `docs/reference/ipc.md` (`home_*`, search, sources, torrent, safety)
- `docs/reference/schema-v3-home.sql` (already migrated in M01)
- SPEC §6, §7 (matching), §8, F32
- PNGs under `design/rc-04/png/anime-dark/` and `manga-light/`: `01…03-home*`, `04…06-search*`, `10…13-downloads*`, `11-downloads-quarantine`, `22-sources`, `23-sources-add-local`

## Scope

**In:** Configurable Home (MVP block types only), Sources screen (installed, browse, add, test, **import local manifest / local folder**, detail sheet, empty, sortable, health), Search screen, Downloads screen with Safety badges, Add magnet, series matching at confidence ≥ 0.85 auto-link else "Pick series" (AniList client can be a thin fetch with 24 h cache; Series/Following use it in M08/M09).

**Home MVP block types:** `hero`, `continue`, `followed_new`, `source_latest`, `recently_downloaded`, `airing_today`. Tracker types may be listed in the Add sheet as "Needs Sync" but must not depend on live tracker data yet.

**Out:** Follow rules (M09), library filing templates (M08 can be called on completion if already present; otherwise leave in quarantine/completed staging and finish filing in M08), tracker-filled Home blocks and layout sharing (M11 / M14), block resize.

## Tasks

### Home (F32)

1. Implement `home_list_blocks`, `home_save_layout`, `home_reset_layout`, `home_block_data` exactly as `ipc.md` / `home.md`. Persist in `home_blocks`. Cache network payloads in `home_cache` with the documented TTLs. Offline returns cached rows with `stale: true`.
2. Seed default layouts (local five blocks only) the first time a mode is opened. Never auto-insert `source_latest`; after the first source is added, show a dismissible "Show the latest from {name} on Home?" prompt.
3. Home UI matches RC-03.1: Spotlight hero, Continue, grids/lists, "Customize", edit mode (LISS Sortable handles, remove, config sheet, Add a block sheet, Reset, Done). `#/Home` is canonical; `#/Discover` aliases it. Nav and ⌘K label is **Home**.
4. Empty / loading / error states per block. Safety badges on `source_latest` items. Pull-to-refresh or a refresh control bypasses TTL.
5. Per-mode layouts: switching Anime ⇄ Manga shows that mode's board, not a mixed one.

### Sources, Search, Downloads

1. Sources UI exactly as RC-03. `sources_reorder` via LISS Sortable. Test animation may be simpler than the prototype but MUST show pass/fail and latency. Unsigned repo warning and third-party warning are mandatory.
2. Search: `search_query` + `enten:search-results`. Filters per F1. Source chips, `+N` merge tag. Get runs inspect → safety_evaluate → confirm if warnings → torrent_add. Empty-sources state.
3. AniList anonymous search for F2. Persist overrides in `series_aliases`.
4. Downloads: tabs All / Downloading / Queued / Paused / Seeding / Completed (mode-scoped). Bind `enten:torrent-stats` (1 Hz, no jank). Detail: files with checkboxes (disabled/deselected Safety rows explained), piece map, peers. Badges from `SafetyReport`.
5. Add magnet dialog; file-drop of `.torrent` via a Tauri dialog or drop event.
6. Space pauses/resumes the selected row. J/K move the list.

## Acceptance criteria

- Fresh profile: Home shows the five local blocks (some may be empty) and no source block until a source exists.
- Reorder, add, remove, reset, and config persist after a restart (SQLite).
- Anime and manga layouts are independent.
- After importing a local manifest, the prompt can add a `source_latest` block; `home_block_data` returns items (fixtures are enough) with Safety badges when applicable.
- A pasted RSS fixture or local test feed can be Tested and Added; it appears only in the current mode unless `mode=both`.
- Search returns parsed rows in under 2 s on a warm fixture (p50 in a unit/bench test is enough).
- Two sources with the same infohash show one row and a `+1` (or `+N`) tag.
- Get on a torrent with an `.exe` extra does not download that file (balanced).
- Downloads updates at least once per second while active without freezing the UI.
- No source is pre-installed on a fresh profile walking through Setup → Sources.

## Tests

- Component tests if present; otherwise Rust tests already cover the engine — add a frontend test for badge mapping from a `SafetyReport` fixture.
- F2: confidence 0.9 auto-links; 0.5 shows five candidates (mock AniList).
- `home_reset_layout` restores the local five and drops custom titles (unit test).
- `home_block_data` on an unknown block id returns a clear `IpcError`.
- Cache: a second `home_block_data` within TTL does not re-hit a mocked source (unit test).

## Verification

```bash
bun run typecheck
cd src-tauri && cargo test
# tauri dev: add feed, search, get, see Safety badge
```

## Done when

Home, Sources, Search, and Downloads are usable end-to-end on desktop against fixtures or a user-added feed. Home layouts survive a restart and never mix modes.
