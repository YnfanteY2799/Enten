# Configurable Home (F32)

Home is a per-mode board of blocks. It is not a fixed marketing page. The user builds it from their library, sources they added, and (in Polished) trackers they connect. Anime Home and manga Home are stored and edited separately. This is the Mihon-style "you arrange the front page" idea, adapted to Enten.

See also: `schema-v3-home.sql`, `ipc.md` (`home_*`), `design-system.md` (Home), `docs/build/07-search-downloads.md` (MVP UI), M11 / M14 for tracker blocks.

## Block registry

| `type` | MVP? | Provider | Default layout | Default limit | Notes |
|---|---|---|---|---|---|
| `hero` | yes | Library / featured ids | `hero` | 4 | At most one per mode (`once`). Full-bleed Spotlight. |
| `continue` | yes | Local library (in-progress) | `carousel` | 3 | Continue watching / reading. |
| `followed_new` | yes | Local following + release dates | `grid` | 6 | New episodes / chapters of followed series. |
| `source_latest` | yes | One installed source, latest query | `grid` | 6 | Requires `config.sourceId`. Safety badges on items. |
| `recently_downloaded` | yes | Local torrents / library (recent completed) | `grid` | 6 | |
| `airing_today` | yes | Local following / calendar | `list` | 8 | Anime: airing today. Manga: expected today. |
| `tracker_trending` | **Polished** | Connected tracker | `grid` | 6 | Needs Sync (M11+). `config.provider`. |
| `tracker_seasonal` | **Polished** | Connected tracker | `grid` | 6 | |
| `tracker_list` | **Polished** | Connected tracker list | `grid` | 6 | `config.listKind`: `planning` or `current`. |

Layouts: `hero` (Spotlight only), `carousel`, `grid`, `list`. A block may switch among carousel / grid / list (not `hero` except on `hero` type). Resize of a block is Polished, not MVP.

`config` JSON:

```ts
interface HomeBlockConfig {
  title?: string;          // empty → locale default ("Latest from {sourceName}")
  layout: "hero" | "carousel" | "grid" | "list";
  limit: number;           // 1–24
  sourceId?: string;       // source_latest
  query?: string;          // optional extra search text
  filters?: SearchFilters; // subset of search filters
  listKind?: "planning" | "current"; // tracker_list
  provider?: "anilist" | "mal" | "kitsu";
}
```

## Data flow

1. `home_list_blocks({ mode })` returns the layout (empty DB → insert defaults, then return).
2. The UI renders each block's chrome immediately and calls `home_block_data({ mode, blockId })` in parallel.
3. Rust resolves the provider:
   - Library types query SQLite live (optional short cache is fine).
   - `source_latest` reuses the M03 search/latest path, scoped to one source, then Safety badges from cached `SafetyReport` when the item was already evaluated, or a neutral "not checked yet" state for unseen releases (never imply a scan passed).
   - Tracker types (Polished) use the M11 client; unconnected provider → empty state with "Connect a tracker".
4. Results that come from the network are written to `home_cache` with `expires_at = now + TTL`.
5. If the network fails or the app is offline, return the cached payload with `stale: true` when one exists; otherwise the block's empty/error state.

Default TTLs: library live or 30 s; `followed_new` / `airing_today` 15 min; `source_latest` 15 min; tracker 30 min. A pull-to-refresh or `refresh: true` bypasses a non-expired cache.

## Default layouts (first run)

Until the user has added a source or connected a tracker, Home only includes **local** blocks, plus a quiet "Add a block" affordance:

1. `hero`
2. `continue`
3. `followed_new`
4. `recently_downloaded`
5. `airing_today`

Do **not** auto-insert `source_latest` or tracker blocks. After the user adds their first source in this mode, show a dismissible prompt: "Show the latest from {name} on Home?" Accepting appends a `source_latest` block bound to that source. The same pattern applies later for the first connected tracker (Polished). "Reset to default" restores the local five and drops custom titles.

The RC-03.1 prototype may show a source block already, because the mock profile has sources. That is demo data, not the product first-run.

## Edit mode

- Entry: "Customize" on Home (and ⌘/Ctrl+, is Settings — do not steal it). Deep link `#/home?edit=1`.
- Reorder with LISS `Sortable` / `@dnd-kit` (already in LISS). Drag handle on each block.
- Remove, configure (right sheet: title, layout, limit, source picker, list kind), "Add a block" (right sheet, grouped: library / following / sources / trackers).
- `hero` can only exist once; the Add sheet marks it "Already on Home".
- Tracker types in the Add sheet are visible in MVP but labelled "Needs Sync" and, if no account is connected, the block renders the connect empty state. Filling them is Polished (M11+ / M14).
- Reset, Done. Changes persist immediately via `home_save_layout` (no separate Save for reorder/remove).
- Anime and manga layouts never mix.

## Empty, loading, error

Every block has all three. Empty copy is specific ("Pick a source", "Nothing in progress yet", "Connect a tracker"). Source items that went through F31 show Safety badges (`Checked`, `1 file skipped`, etc.). A failed source fetch does not blank the rest of Home.

## IPC

See `ipc.md`. Commands: `home_list_blocks`, `home_save_layout`, `home_reset_layout`, `home_block_data`. No events required in MVP; a later `enten:home-block-updated` is optional if a follow rule wants to refresh a block.

## Prototype vs product

The clickable HTML at `design/rc-04/enten-rc04.html` (RC-04; earlier `design/rc-03/enten-rc03.html`, RC-03.1) persists layouts in `localStorage` key `enten-rc03-home` via zustand. Product persistence is SQLite `home_blocks`. Routes: `#/home` is canonical; `#/discover` remains an alias so old deep links and screenshots keep working. The nav label is **Home**.
