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

### RC-15 additions (docs v1.11, D-52; F94 passive since v1.12)

5. **Connection check (F94).** Settings → Network → *Connection check*: `net_check_run` streams steps (internet, which connection, inbound connections on the port, UPnP / NAT-PMP, DHT, trackers) on `enten:net-check`, then one plain diagnosis. **Passive (D-56):** the port is reachable when the engine has seen inbound peers (count over the last hour); none seen is a warning ("no peer has connected to you yet"), never "closed". No outside service, no checker in the network ledger. Design: `#/Settings?g=network&check=done`.
6. **Stalled release swap (F95).** After `downloads.stalledAfterMin` at 0 seeders and no progress, search the same episode with the F25 preferences, run the Safety Check on the candidate, and show the Downloads card (*Swap* / *Keep waiting*); `auto` swaps by itself. `stalled_list` / `stalled_swap` / `stalled_keep`, event `enten:stalled`. Design: `#/Downloads?stalled=1`.
7. **Import from qBittorrent (F104).** `qb_detect` / `qb_scan` / `qb_import` read `BT_backup` (`.torrent` + `.fastresume`), add with the saved path and resume data, recheck in place (nothing re-downloads), keep seeding finished ones, skip duplicates and missing files, optionally match series. Entry points: Setup → Sources callout, Settings → Downloads → *Coming from another app*, Import. Design: `#/Downloads?qb=1`, `#/Setup?step=5`.

## Acceptance criteria

- Fresh install: Home shows the five local blocks (some may be empty) and no source block until a source exists.
- Reorder, add, remove, reset, and config persist after a restart (SQLite).
- Anime and manga layouts are independent.
- After importing a local manifest, the prompt can add a `source_latest` block; `home_block_data` returns items (fixtures are enough) with Safety badges when applicable.
- A pasted RSS fixture or local test feed can be Tested and Added; it appears only in the current mode unless `mode=both`.
- Search returns parsed rows in under 2 s on a warm fixture (p50 in a unit/bench test is enough).
- Two sources with the same infohash show one row and a `+1` (or `+N`) tag.
- Get on a torrent with an `.exe` extra does not download that file (balanced).
- Downloads updates at least once per second while active without freezing the UI.
- No source is pre-installed on a fresh install walking through Setup → Sources.

- (v1.11) Connection check finishes in < 10 s with a diagnosis; a stalled torrent gets an offer only for the same episode and only for a release that passes Safety; an imported finished qBittorrent torrent seeds without downloading.

## Tests

- Component tests if present; otherwise Rust tests already cover the engine — add a frontend test for badge mapping from a `SafetyReport` fixture.
- F2: confidence 0.9 auto-links; 0.5 is shown as a guess with *Pick series* (mock AniList). Everything with the name is listed under it.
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

> **Closed 25 Dec 2026.** *Library matches first* (F168) and F164 moved to M08; *watchable now* (F166) goes with streaming (F120, D-77).

## RC-19 additions (docs v1.16)

- **F166:** *Ready to watch at <time>* (`downloads.readyAt`), *watchable now* (enough leading pieces + D-64 checks), group by series (`downloads.groupBySeries`), boost what's next (`downloads.autoPriorityNext`; uses the F82 sequential flag for the next unit).
- **F168:** recent searches per mode (`search.recent`), library matches first (`search.libraryFirst`).
- **F164:** release comparison sheet from the Series page.
