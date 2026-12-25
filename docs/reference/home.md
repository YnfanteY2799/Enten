# Configurable Home (F32)

Home is a per-mode board of blocks. It is not a fixed marketing page. The user builds it from their library, sources they added, and (in Polished) trackers they connect. Anime Home and manga Home are stored and edited separately. This is the Mihon-style "you arrange the front page" idea, adapted to Enten.

See also: `schema-v3-home.sql`, `ipc.md` (`home_*`), `design-system.md` (Home), `docs/build/07-search-downloads.md` (MVP UI), M11 / M14 for tracker blocks.

## Block registry

| `type` | MVP? | Provider | Default layout | Default limit | Notes |
|---|---|---|---|---|---|
| `hero` | yes | Library / featured ids | `hero` | 4 | At most one per mode (`once`). Full-bleed Spotlight. |
| `continue` | yes | Local library (in-progress) | `carousel` | 3 | Continue watching / reading. |
| `followed_new` | yes | Local following + release dates | `grid` | 6 | New episodes / chapters of followed series. |
| `source_latest` | yes | One installed source, latest query | `grid` | 6 | Requires `config.sourceId`. Safety badges on items. One release in several qualities is one item (`versions`). |
| `recently_downloaded` | yes | Local torrents / library (recent completed) | `grid` | 6 | |
| `airing_today` | yes | Local following / calendar | `timeline` | 8 | Anime: airing today. Manga: expected today. |
| `tracker_trending` | **Polished** | Connected tracker | `grid` | 6 | Needs Sync (M11+). `config.provider`. |
| `tracker_seasonal` | **Polished** | Connected tracker | `grid` | 6 | |
| `tracker_list` | **Polished** | Connected tracker list | `grid` | 6 | `config.listKind`: `planning` or `current`. |
| `plan_list` | yes (v1.1, F67/F68) | Local plan order (`plan_order`) | `grid` | 6 | Your Plan to Watch / Read in your own order. Same list as the Search column. |
| `recently_added` | yes (F68) | Local library, newest added first | `grid` | 6 | |
| `almost_done` | yes (F68) | Local library | `list` | 5 | In progress with ≤ max(4, 25 %) units left, fewest left first. |
| `by_genre` | yes (F68) | Local library | `grid` | 6 | `config.genre` (genre or user tag). |
| `because_you` | yes (F68) | Local library | `grid` | 6 | `config.seedSeriesId`; ranks by shared genres. Local only, not F57. |
| `custom_filter` | yes (F68) | Local library query | `grid` | 6 | `config.filter` (below). A saved rule, not a saved list. |
| `tonight_30` | yes (F68, v1.5) | Local library | `carousel` | 4 | Started, not finished; shortest commitment first. Phrase "2 episodes · ~48 min" (24 min/ep, 7 min/ch). |
| `followed_week` | yes (F68, v1.5) | Local following + release dates | `grid` | 6 | Followed series with a release in the last 7 days. |
| `finale_soon` | yes (F68, v1.5) | Local library + season/volume length | `list` | 4 | In progress, ≤ 3 units to the season (volume) end. Manga title "Volume ends soon". |
| `ready_offline` | yes (F68, v1.5) | Local files | `grid` | 6 | Files on disk, not finished; most left first. |
| `unread_volumes` | yes (F68, v1.5) | Local files | `carousel` | 5 | ≥ 9 unread chapters (≈ a volume) on disk; anime title "Unwatched batches" (≥ 6 episodes). |

Layouts: `hero` (Spotlight only), and for the other sections `carousel`, `grid` and `list`, plus four that a section offers only where they say something (`layoutsFor` in `utils/catalog.ts`). The prototype has the plain three; the user asked for these on 25 Dec 2026.

| Layout | What it is | Offered by |
|---|---|---|
| `feature` | One large, a few small beside it, the rest under both. Of only two, both are large. | continue, tonight, followed (new, this week), recently added, recently downloaded, source, because you liked, trending, this season |
| `compact` | Lines of text without pictures, down one column and then the other. | recently added, recently downloaded, source, genre, custom rule, ready offline, unread volumes, plan, tracker list |
| `timeline` | By the hour, the day named at its first item: filled in when it is out, a ring when it is still to come. | airing today, followed (new, this week), recently added, recently downloaded, source |
| `ranked` | The first three beside a numeral as tall as their cover, the others as numbered lines. | plan, because you liked, trending |

**Card styles** (`config.card`, asked by the user on 25 Dec 2026): the Library's five (F172, D-71), chosen per section in the builder (`CardStyles`). `cardsFor` says which a section can take and `cardOf` which one it shows. Home does not follow `library.cardStyle`.

| Style | What it is |
|---|---|
| `poster` | The cover, the name under it. The default for series. |
| `spine` | A shelf of books with both names down the back, in the cover's colour; the one pointed at or focused is pulled out and shown beside the shelf (`Shelf`). |
| `banner` | The wide picture with the name on it. The default for Continue and Tonight. |
| `info` | The cover beside both names, why it is here and the progress in numbers. For releases and downloads it is the ticket, their default. |
| `minimal` | No picture: the names under a line in the cover's colour. |

Carousel, grid and list take a style; in a list it is what stands before the name. The other layouts draw their own cards. Releases and downloads have `info`, `poster` and `minimal` (a list: `info` and `minimal`): a spine has no room for *Get*, and words over a dithered print cannot be read. A style that no longer fits is kept in the config and comes back with a layout that takes it.

`airing_today` offers no plain list: its list always was the timeline, and one saved as `list` is read as `timeline` (`persist.rs`). Resize of a block is Polished, not MVP.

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
  // v1.1 (F68)
  hidden?: boolean;        // kept in the layout, not rendered on Home
  genre?: string;          // by_genre
  seedSeriesId?: string;   // because_you
  filter?: { status?: "any" | "active" | "planned" | "completed"; genre?: string; minYear?: number;
             sort?: "recent" | "title" | "year" | "progress"; unwatchedOnly?: boolean }; // custom_filter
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

Default TTLs: library, `followed_new` and `airing_today` are read live (all local); `source_latest` 15 min; tracker 30 min. A pull-to-refresh or `refresh: true` bypasses a non-expired cache.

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
- Hide, remove (with Undo), settings and "Add a section". The last two open the section builder (below); there are no side sheets.
- `hero` can only exist once. In the gallery, a section already on Home is ticked, and pressing it again takes it off.
- Tracker types in the gallery are visible in MVP but labelled "Needs Sync" and, if no account is connected, the block renders the connect empty state. Filling them is Polished (M11+ / M14).
- Reset, Done. Changes persist immediately via `home_save_layout` (no separate Save for reorder/remove).
- Anime and manga layouts never mix.

## Releases and downloads

*Latest from a source* and *Recently downloaded* share one ticket (`ReleaseCard`): a dithered print on the stub (`Print`, the same one Downloads shows for that torrent), the parsed name and unit, and the facts to pick by.

- **Several qualities, one ticket:** the same group's same unit listed in more than one quality is folded in Rust (`fold_versions`) in the place of the newest. It starts on the sharpest with the most seeders; the chips switch the size, the seeders and what *Get* fetches. Two releases of the same quality stay apart.
- **Already yours:** a listed release whose infohash is among your downloads says so where *Get* was: a percentage while it arrives, *In line*, *Paused*, *Checking*, *Stopped* or *On disk* (`useOnDisk`, live from `transfersStore`). It opens Downloads.
- **Open folder** is on finished downloads, here and on Spotlight, never on one the Safety Check holds.
- Spotlight and *Recently downloaded* ask again on `enten:torrent-event`, so a finished download appears while Home is open.
- **Spotlight** keeps one height for any item. It turns every 8 s, and a bar on the lit thumbnail shows how long is left; the pointer or focus holds it, picking one stops it, reduced motion never turns it.

## Empty, loading, error

**Waiting for your library** (`WaitingSections`): while the library has no series, two or more sections only it can fill (`needsLibrary`) are gathered at the bottom of Home, each with the outline of its own look, and open in the builder. With series, an empty section stays in its place (`SectionEmpty`): that is its answer, beside the same outline (`EmptyShape`) and with a button only where there is something to do. The saved order never changes. The buttons lead to Search, Sources or the builder; `/Library`, `/Following` and `/Calendar` join when those pages exist.

Every block has all three. Empty copy is specific ("Pick a source", "Nothing in progress yet", "Connect a tracker"). Source items that went through F31 show Safety badges (`Checked`, `1 file skipped`, etc.). A failed source fetch does not blank the rest of Home.

## IPC

See `ipc.md`. Commands: `home_list_blocks`, `home_save_layout`, `home_reset_layout`, `home_block_data`, `home_builder`. No events required in MVP; a later `enten:home-block-updated` is optional if a follow rule wants to refresh a block.

## Section builder (F68 · MVP · docs v1.1)

A full-page editor at `#/Home/Sections` (button *Sections* on Home, next to *Customize*). It complements the in-place edit mode:

Top to bottom, as in the prototype (RC-21):

- **Header:** *Edit manga Home* / *Edit anime Home* (switches the mode) and *Open Home*.
- **Start from** (presets), one pill each; the one Home still matches is lit: Default, Binge (continue, almost finished, airing today, plan), Collector (spotlight, recently added, by genre, custom “Finished, newest first”), Tonight (continue, tonight's 30 minutes, finale soon, new this week), Offline (continue as a list, ready offline, unread volumes), Minimal (continue + plan as lists). Applying one replaces this mode's layout, with Undo.
- **Ready-made sections:** six cards (tonight's 30 minutes, almost finished, new this week, finale soon, ready offline, unread volumes), each with three covers it would show now and *Add to anime Home*; pressing it again takes the section off.
- **Sections, top to bottom** (left): number (drag it to reorder), name (falls back to the locale default), type, layout, item count, and show/hide, move up/down, remove. Hidden blocks keep their config and are skipped when Home renders.
- **Add a section** (left, under the list): every type as a chip, grouped as Your library / Smart sections / Following / Sources / Trackers. One already on Home is ticked. Tracker types are locked until Sync.
- **Editor and live preview** (right, stays in sight while the left scrolls): name, layout, items (3–12), card style, *Shown on Home*, and per-type options (genre, *based on* series, source, or the custom filter rule with a live match count).
- **Live preview** (`LivePreview`): a small window on Home itself, laid out at Home's real width and scaled down, so a grid has the columns it will have. *On your Home* shows every section with the one being set up lit in its place; *Close up* shows that section alone. Home is arranged right in it: press a section to pick it, drag it to move it (a line shows where it lands, Escape puts it back; arrow keys on the grip), press + between two to add one there, and use the tools at the foot for layout, items, hide and remove. The lit section is alive (rows scroll, Spotlight turns), but its links and *Get* rest: only controls marked `data-looks` work. The window follows a pick, a move or a change, and stays where the user scrolled it. A hidden section shows only while it is set up, tagged *Hidden from Home*.
- **Examples:** while the library has nothing for a section, its card and the preview show popular series (`series_by_genre`, the cached AniList list Search uses) and say *Example*. The *Examples* switch over the preview turns them off, to see Home as it is today. Home itself never shows them, and a custom rule that matches nothing in a library with series says so instead. Without AniList, the card says it is empty for now.
- Per mode, always. Saved on change. Product persistence: `home_blocks` (type CHECK widened, see `schema-v5-sources-draft.sql`).

## Prototype vs product

The clickable HTML at `design/rc-06/enten-rc06.html` (RC-06, with the section builder; earlier `design/rc-05/enten-rc05.html`; earlier `design/rc-04/enten-rc04.html` and `design/rc-03/enten-rc03.html`) persists layouts in `localStorage` key `enten-rc03-home` via zustand. Product persistence is SQLite `home_blocks`. Routes: `#/Home` is canonical; `#/Discover` remains an alias so old deep links and screenshots keep working (lowercase hashes are rewritten). The nav label is **Home**.

## v1.15: Home blocks (F129)

Hero carousel (pre-blurred backdrop at blur High), airing-today countdown strip, continue row with minutes left, seasonal widget, *this day last year*, greeting, ink ambient, now-playing strip, milestones. New block types for F32 / F68; contract `polished-features.md` §2.22.
