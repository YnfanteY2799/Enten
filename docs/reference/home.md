# Configurable Home (F32)

Home is a per-mode board of blocks. It is not a fixed marketing page. The user builds it from their library, sources they added, and (in Polished) trackers they connect. Anime Home and manga Home are stored and edited separately. This is the Mihon-style "you arrange the front page" idea, adapted to Enten.

See also: `schema-v3-home.sql`, `ipc.md` (`home_*`), `design-system.md` (Home), `docs/build/07-search-downloads.md` (MVP UI), M12 / M15 for tracker blocks.

## Designs

How the whole page looks (asked by the user on 26 Dec 2026; `utils/design.ts`, `DesignPicks`, `HomeTitle`, `HomeSectionTitle`). Picked on top of the builder, per mode, kept in the setting `home.design.{anime,manga}`. The sections, their order and their looks are the same in each. The live preview shows the picked one.

| Design | What it is |
|---|---|
| `original` | The page as it was: the page header, and one section under the other on the open page. The default. |
| `bento` | Everything lies in one lacquer tray, each section and widget in its own compartment, with small titles. The header is one line with the date. |
| `magazine` | A masthead with the date, thick rules, square pictures, and the sections with a title numbered in the order of the page (`partOf`). |

## Block registry

| `type` | MVP? | Provider | Default layout | Default limit | Notes |
|---|---|---|---|---|---|
| `hero` | yes | Library / featured ids | `hero` | 4 | At most one per mode (`once`). Full-bleed Spotlight. |
| `continue` | yes | Local library (in-progress) | `carousel` | 3 | Continue watching / reading. An episode on this computer shows the picture it was left at and resumes with one click (F160). *Tonight* (F161) is under its row: [`library.md`](library.md) §6.4. |
| `play_queue` | yes (29 Dec 2026) | Local play queue | `list` | 5 | Anime only. The episodes you put in your queue, in its order, with their place. Several of one series are several cards. One that is here plays with one click; the title leads to the whole queue. |
| `followed_new` | yes | Local following + release dates | `grid` | 6 | New episodes / chapters of followed series. |
| `source_latest` | yes | One installed source, latest query | `grid` | 6 | Requires `config.sourceId`. Safety badges on items. One release in several qualities is one item (`versions`). |
| `recently_downloaded` | yes | Local torrents / library (recent completed) | `grid` | 6 | |
| `airing_today` | yes | Local following / calendar | `timeline` | 8 | Anime: airing today. Manga: expected today. |
| `tracker_trending` | **Polished** | Connected tracker | `grid` | 6 | Needs Sync (M12+). `config.provider`. |
| `tracker_seasonal` | **Polished** | Connected tracker | `grid` | 6 | |
| `tracker_list` | **Polished** | Connected tracker list | `grid` | 6 | `config.listKind`: `planning` or `current`. |
| `plan_list` | yes (v1.1, F67/F68) | Local plan order (`plan_order`) | `grid` | 6 | Your Plan to Watch / Read in your own order. Same list as the Search column, where the order is set. |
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
| `widget_*` (fourteen) | yes (26 Dec 2026) | Local, see *Widgets* | `widget` | – | Small cards that share a row. |

**Width** (`config.width`, asked by the user on 26 Dec 2026; `utils/width.ts`, `WidthPicks`): `full`, `two_thirds`, `half` or `third` of the page. Left out it is `full` for a section and `third` for a widget (*Season calendar*: `half`, `SectionKind.width`); Spotlight takes only the first two. Home lies in rows of six columns (`BOARD`): neighbours that fit share a row in their saved order, one that does not fit starts the next, and nothing is moved to fill a hole. Where Home itself is narrower than 768 px everything is full width. A layout follows the width of its section, not of the window (container queries), so a grid at a third has fewer columns. Free height is not saved: a row is as tall as its tallest, and widgets fill it.

**Widgets** (asked by the user on 26 Dec 2026; `Widget`, `WidgetCard`): blocks with one look of their own, so no layout, card, items or animation to pick, only name, width and *Shown on Home*. They keep their place when there is nothing to show and say so in one sentence.

| `type` | What it is | From |
|---|---|---|
| `widget_clock` | The time and date under this hour's sky, with the hour in Tokyo. | The clock |
| `widget_next` | A countdown to the next episode or chapter, and the two after it. | Release dates of series you have or follow |
| `widget_pick` | One series at random; *Another one* draws again. | Plan and in progress, shuffled in Rust, asked for once per visit |
| `widget_downloads` | The speed, the first two by name and the last minute as a river. | `transfersStore`, live |
| `widget_storage` | Room left on the downloads drive, as a tank, and what Enten keeps free. Red once that is reached. | `disk_status` |
| `widget_numbers` | Series, finished, watched or read, on disk, and their size. | `HomeBlockPayload.numbers` |
| `widget_search` | A search field and the saved searches of this mode. | `saved_searches_list` |
| `widget_note` | A few words to yourself, written right on Home. Up to 1000 characters; there can be several. | `config.note` |
| `widget_todo` | *Needs you*: files in quarantine, downloads that stopped, are stuck or have no room, backups that did not go well, files without a series, files that are lost or damaged, sources that do not answer. Each opens the page that settles it. | What those pages already ask for |
| `widget_missing` | *Missing episodes* (chapters): what is out for the series in progress and is not here, by number, each with *Find*. What you saw, have or are downloading does not count, nor a hole before the last one you saw. | `home/missing.rs` |
| `widget_add` | *Add a download*: paste a magnet or a link, or pick a .torrent. It goes through the Safety Check. | `torrent_add` and the direct downloads |
| `widget_days` | *Daily calendar*: a tear-off page for each day, with what is out of your series (hour, number, and whether it is out, expected or on disk) and what landed on this computer. The week under it goes to any day. A week back, two ahead. AniList gives only the next date, so what follows it is the weekly rhythm and says *Expected*. | `home/days.rs` |
| `widget_season` | *Season calendar* (F28, and the thirteen weeks of F77): a bar for each of seven series from its first episode to its last, and a line where today is. Yours first, then the most awaited. The arrows go four seasons back and two ahead. Seasons have Japan's names in either hemisphere. Manga: what starts in the same three months. Half the page until you pick a width. | `series_season`, AniList, cached a day |
| `widget_cleanup` | *Room to free*: what the series you finished still take on disk, the largest by name. It only tells, and leads to the Library. | `library_list` |

A new kind of block needs no migration since 0019: the table no longer lists them, and `HomeBlockType::parse` refuses what it does not know.

Layouts: `hero` (Spotlight only), and for the other sections `carousel`, `grid` and `list`, plus seven that a section offers only where they say something (`layoutsFor` in `utils/catalog.ts`). The prototype has the plain three; the user asked for these on 25 and 26 Dec 2026.

| Layout | What it is | Offered by |
|---|---|---|
| `feature` | One large, a few small beside it, the rest under both. Of only two, both are large. | continue, tonight, followed (new, this week), recently added, recently downloaded, source, because you liked, trending, this season |
| `compact` | Lines of text without pictures, down one column and then the other. | recently added, recently downloaded, source, genre, custom rule, ready offline, unread volumes, plan, tracker list |
| `timeline` | By the hour, the day named at its first item: filled in when it is out, a ring when it is still to come. | airing today, followed (new, this week), recently added, recently downloaded, source |
| `ranked` | The first three beside a numeral as tall as their cover, the others as numbered lines. | plan, because you liked, trending |
| `week` | Seven days side by side, each release under its own, today lit: the seven that end today, or today in the middle when something is still to come. What falls outside them follows as lines. In a narrow window the days go under each other, without the empty ones. | followed (new, this week), recently added |
| `deck` | One at a time, the next ones fanned out behind it. The arrows go round, and pressing one in the fan brings it to the front. Beside a release stands its own ticket, with *Get*. | every section except Spotlight |
| `mosaic` | Covers edge to edge in even rows. The name comes up under the pointer or the focus, and stays up on touch. | every section except Spotlight, recently downloaded and source: a tile has no room for *Get* or for what the Safety Check found |

**Card styles** (`config.card`, asked by the user on 25 Dec 2026): the Library's five (F172, D-71), and since 26 Dec 2026 *Obi*, *Stamp*, *Photo* and eight that move, chosen per section in the builder (`CardStyles`). `cardsFor` says which a section can take and `cardOf` which one it shows. Home does not follow `library.cardStyle`.

| Style | What it is |
|---|---|
| `poster` | The cover, the name under it. The default for series. |
| `spine` | A shelf of books with both names down the back, in the cover's colour; the one pointed at or focused is pulled out and shown beside the shelf (`Shelf`). |
| `banner` | The wide picture with the name on it. The default for Continue and Tonight. |
| `info` | The cover beside both names, why it is here and the progress in numbers. For releases and downloads it is the ticket, their default. |
| `minimal` | No picture: the names under a line in the cover's colour. |
| `obi` | The cover in a paper band with its name, as a book in a shop (`SeriesObi`). |
| `stamp` | A postage stamp with a perforated edge, and its date as the red seal of a post office (`StampPicture`). |
| `photo` | An instant photo, a little crooked, with the name on its white border. It straightens under the pointer (`SeriesPhoto`). |

**Animated cards** (asked by the user on 26 Dec 2026; `MOVING_CARDS`, `MovingCard`): the name stands still under the picture, and nothing is said only in what moves.

| Style | What moves | Reduced motion |
|---|---|---|
| `tilt` | The cover leans to the pointer, with a light that follows it (`useTilt`). | Stands still. |
| `flip` | It turns over under the pointer or the focus: the original name, why it is here and the progress (`TurnPicture`). | One side fades into the other. |
| `book` | The cover opens on the same facts, an anime from the left and a manga from the right (`TurnPicture`). | The cover fades. |
| `tide` | Dithered ink in the cover's colour stands as high as you are far, and swells (`TidePicture`). | Stands still. |
| `drift` | The wide picture pans slowly from side to side (`DriftPicture` in `WideCard`). | Stands in the middle. |
| `foil` | A sheen in every colour, and a band of light now and then (`FoilPicture`). | Only the sheen. |
| `shoji` | The cover is painted on two sliding doors, which open under the pointer or the focus on why it is here (`ShojiPicture`). | The doors fade. |
| `season` | Petals, fireflies, leaves or snow fall over the cover in dither, by the date and your hemisphere (`SeasonPicture`). | They hang still. |

Carousel, grid and list take a style. In a list it is what stands before the name, so a list has the Library's five only. The other layouts draw their own cards. Releases and downloads have `info`, `poster`, `minimal`, `stamp`, `photo`, `tilt`, `foil` and `season` (a list: `info` and `minimal`): a spine has no room for *Get*, and words over a dithered print cannot be read. A style that no longer fits is kept in the config and comes back with a layout that takes it.

**Animation** (`config.entrance`, asked by the user on 26 Dec 2026; `EntrancePicks`, `Entrance`, `utils/entrance.ts`): how a section's items come in, one after another, the first time it is in sight, and again when its look or its animation changes. `rise`, `drop`, `slide` (from the left), `ripple` (from the middle outward), `deal` (thrown from the left like cards), `turn` (swung open like a page), `fade` or `none`. Left out (*Auto*) it is the layout's own: `slide` for a carousel and a deck, `drop` for a shelf of spines, `ripple` for a mosaic, a short step for lines of text, `rise` for the rest. Movement and opacity only (D-54); under reduced motion only the opacity. What a refresh adds comes in by itself. Spotlight has its own.

`airing_today` offers no plain list: its list always was the timeline, and one saved as `list` is read as `timeline` (`persist.rs`). The width of a block is above; its height follows what is in it.

`config` JSON:

```ts
interface HomeBlockConfig {
  title?: string;          // empty → locale default ("Latest from {sourceName}")
  layout: "hero" | "carousel" | "grid" | "list" | "feature" | "compact" | "timeline" | "ranked" | "week" | "deck" | "mosaic" | "widget";
  width?: "full" | "two_thirds" | "half" | "third"; // absent: full, a widget a third
  note?: string;           // widget_note, up to 1000 characters
  card?: HomeCard;         // absent: the one its type has (ipc.md)
  entrance?: "rise" | "drop" | "slide" | "ripple" | "deal" | "turn" | "fade" | "none"; // absent: the layout's own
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
   - Tracker types (Polished) use the M12 client; unconnected provider → empty state with "Connect a tracker".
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

## Arranging Home

- *Customize* on Home opens the section builder (below). It is the only place: the edit mode Home had in place (`?edit=1`) did the same again and is gone since 26 Dec 2026, asked by the user.
- `hero` can only exist once. In the gallery, a section already on Home is ticked, and pressing it again takes it off.
- Tracker types in the gallery are visible in MVP but labelled "Needs Sync" and, if no account is connected, the block renders the connect empty state. Filling them is Polished (M12+ / M15).
- Changes persist immediately via `home_save_layout`; there is no Save. *Start from* → *Default* is the reset, with Undo.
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

A full-page editor at `#/Home/Sections`, titled *Customize Home* (button *Customize* on Home).

Top to bottom, as in the prototype (RC-21), with *Design* added:

- **Header:** *Edit manga Home* / *Edit anime Home* (switches the mode) and *Open Home*.
- **Design:** the three above, each drawn small.
- **Start from** (presets), one pill each; the one Home still matches is lit: Default, Binge (continue, almost finished, airing today, plan), Collector (spotlight, recently added, by genre, custom “Finished, newest first”), Tonight (continue, tonight's 30 minutes, finale soon, new this week), Offline (continue as a list, ready offline, unread volumes), Minimal (continue + plan as lists). Applying one replaces this mode's layout, with Undo.
- **Ready-made sections:** six cards (tonight's 30 minutes, almost finished, new this week, finale soon, ready offline, unread volumes), each with three covers it would show now and *Add to anime Home*; pressing it again takes the section off.
- **Sections, top to bottom** (left): number (drag it to reorder), name (falls back to the locale default), type, layout, item count, and show/hide, move up/down, remove. Hidden blocks keep their config and are skipped when Home renders.
- **Add a section** (left, under the list): every type as a chip, grouped as Your library / Smart sections / Following / Sources / Widgets / Trackers. One already on Home is ticked. Tracker types are locked until Sync.
- **Editor and live preview** (right, stays in sight while the left scrolls): name, width, layout, items (3–12), card style, *Shown on Home*, and per-type options (genre, *based on* series, source, or the custom filter rule with a live match count).
- **Live preview** (`LivePreview`): a small window on Home itself, laid out at Home's real width and scaled down, so a grid has the columns it will have. *On your Home* shows every section with the one being set up lit in its place; *Close up* shows that section alone. Home is arranged right in it: press a section to pick it, drag it to move it (a line shows where it lands: across the page, or upright between two that share a row; Escape puts it back; arrow keys on the grip), press + between two to add one there, and use the tools at the foot for layout, width, items, hide and remove. Room left at the end of a row is drawn with a +, and what is added there gets the width that fills it. The lit section is alive (rows scroll, Spotlight turns), but its links and *Get* rest: only controls marked `data-looks` work. The window follows a pick, a move or a change, and stays where the user scrolled it. A hidden section shows only while it is set up, tagged *Hidden from Home*.
- **Examples:** while the library has nothing for a section, its card and the preview show popular series (`series_by_genre`, the cached AniList list Search uses) and say *Example*. The *Examples* switch over the preview turns them off, to see Home as it is today. Home itself never shows them, and a custom rule that matches nothing in a library with series says so instead. Without AniList, the card says it is empty for now.
- Per mode, always. Saved on change. Product persistence: `home_blocks` (migration 0019 took the list of types out of its CHECK).

## Prototype vs product

The clickable HTML at `design/rc-06/enten-rc06.html` (RC-06, with the section builder; earlier `design/rc-05/enten-rc05.html`; earlier `design/rc-04/enten-rc04.html` and `design/rc-03/enten-rc03.html`) persists layouts in `localStorage` key `enten-rc03-home` via zustand. Product persistence is SQLite `home_blocks`. Routes: `#/Home` is canonical; `#/Discover` remains an alias so old deep links and screenshots keep working (lowercase hashes are rewritten). The nav label is **Home**.

## v1.15: Home blocks (F129)

Hero carousel (pre-blurred backdrop at blur High), airing-today countdown strip, continue row with minutes left, seasonal widget, *this day last year*, greeting, ink ambient, now-playing strip, milestones. New block types for F32 / F68; contract `polished-features.md` §2.22.

---

## Build your own section (v1.52 · approved 31 Dec 2026 · D-106)

Upgrades the existing Section Builder (F68, `#/Home/Sections`) and `custom_filter` block into a full interactive composer so users can build tailored Home shelves without touching JSON or code:

- **Entry point:** *Build your own section* button inside `#/Home/Sections` (alongside Ready-made sections and Add a section). Strictly mode-scoped (`anime` | `manga` — never mixes modes).
- **Rule composer:** visual rule chips with combinators (**All of / AND**, **Any of / OR**, and **Exclude / NOT**) over local library and metadata fields:
  - *Status* (Watching/Reading, Plan, Completed, On hold, Dropped, Unstarted)
  - *On disk* (Ready offline, Partial, Not downloaded, Has unwatched/unread files)
  - *Format / length* (TV / Movie / OVA in Anime; Manga / Manhwa / Comic / Novel in Manga; episode/chapter count range; remaining units ≤ N)
  - *Tags, genres, categories & favourites* (including user categories; hidden categories behind lock are excluded while locked)
  - *Year / season / studio or author / score range / added recently / last played*
- **Sorting, cap & presentation:** pick sort order (`recent`, `progress`, `score`, `title`, `year`, `remaining`, `random_daily`), item cap (3–24), layout (`carousel`, `grid`, `list`, `compact`, `ranked`, `feature`), width, and card style.
- **Live match count & preview:** updates the real match count and renders live matching covers inside `LivePreview` as each chip changes; persists as a structured `custom_filter` rule JSON inside `home_blocks` (no new table required unless saved templates are added later).
- **Tracker independence (D-103):** uses cached local library and active metadata provider fields; never requires AniList and works fully in Local-only mode.
