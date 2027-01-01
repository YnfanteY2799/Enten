# Library, Following, sidebar sub-menus, kaomoji, blur strength — RC-18 contract (F113–F119)

> Docs v1.15 · 13 Dec 2026 (America/Santo_Domingo) · design **RC-18** (`design/rc-18/enten-rc18.html`) · decisions **D-60**, **D-62**. The prototype is a design base, not a pixel-perfect spec (D-57): where it differs from the repo's look, the repo wins. Use the repo kit: `Segmented`, `Switch`, `SettingSection`, `SettingRow`, `Button`, the sidebar's `RailFlyout`.

## 1. Routes and test hooks (prototype)

| Route | What it shows | Hooks |
|---|---|---|
| `#/Library` | Library (F114, F115) | `[data-lib-card=<id>]`, `[data-lib-item]` (the focusable card), `[data-lib-reveal]`, `[data-lib-play]`, `[data-lib-progress]`, `[data-lib-grid=grid\|list\|compact]`, `[data-lib-view]`, `[data-chip-collection]`, `[data-chip-tag]`, `[data-franchise=<id>][data-franchise-open]` |
| `#/Library?view=compact` · `?collection=winter27` · `?tag=fantasy` · `?chips=tags` · `?franchise=jjk` · `?empty=1` | states | |
| `#/Library/Journal` | Journal stub (F131 later) | `[data-empty=journal]` |
| `#/Following?fresh=1` | Following with the new-since-last-visit band (F116) | `[data-fresh-band]`, `[data-follow-card][data-fresh]`, `[data-countdown]`, `[data-countdown-hero]`, `[data-follow-preview]`, `[data-follow-view]`, `[data-follow-week]`, `[data-follow-month]`, `[data-mark-seen]` |
| `#/Following?people=1` | Follow a studio / author dialog (F119) | `[data-follow-person]`, `[data-people-list]` |
| `#/Following?empty=1`, `#/Downloads?empty=1`, `#/Search?q=zzqxv` | kaomoji states (F117) | `[data-empty=<kind>][data-empty-mode]`, `[data-kaomoji][aria-hidden=true]`, `[data-empty-line]` |
| any page, expanded sidebar | sub-menus (F118) | `[data-nav=<id>]`, `[data-sub-toggle=library\|stats][aria-expanded][aria-controls]`, `[data-sub-list]`, `[data-sub-item=library/all…]` |
| any page, `?sidebar=collapsed` | rail flyout (F118) | `[data-rail-flyout=library\|stats]`, `[data-flyout-item]` |
| phones | sub-items strip | `[data-sub-strip=library]` |
| `#/Settings?g=appearance&os=windows` | Blur strength (F113) | `[data-blur-level-setting][data-blur-level][data-blur-level-live]`, `<html data-blur-level>`, CSS var `--enten-blur` |
| `#/Following?os=windows` | High blur on the hero backdrop | `[data-blur-backdrop][data-blur-px=14]`, `[data-backdrop=plain]` when off |

## 2. F113 · Blur strength

- Settings → Appearance, directly under *Blur effects*: Segmented **Small · Medium · High** (`theme.blurLevel`, default `high`). Radii **4 / 8 / 14 px**.
- Transition copy (Setup step swap, Recap card entrance, any `BlurIn`): radius = level; constant while it fades; removed after.
- Hero backdrop (`BlurBackdrop`): only at **High** and only when blur is on; a still image with `filter: blur(14px)` and a small static scale to hide edges, faded in once (opacity). Otherwise a plain image at the same dim.
- Off / Linux + Auto / Reduce motion: no blurred element anywhere. The strength row says "Used when Blur effects is on…".
- `<html data-blur-level>` and `--enten-blur: <px>|0px` mirror the state for CSS.

## 3. F114 · Library

- **Tabs:** All · Watching / Reading · Finished · Up next, with counts. Anime and manga never mix.
- **Cards (grid):** cover 2:3, progress bar at the bottom edge at rest, *N new* badge for unwatched releases. Hover or focus: the card lifts (translate −4 px), the cover zooms slightly (decorative scale, D-57 d), next-up text slides in (*Next · E28 / Ch 172*, units left, length), a 40–44 px play button appears. Phones: play button always shown, no hover.
- **List:** cover, title + native title, ink progress, next-up, play. **Compact:** dense cover grid with the title on the cover.
- **Chips:** Collections (with count, tracker badge for imported categories, F140) and Tags (from genres + user tags). Toggling a chip filters; an empty result shows a kaomoji with *Clear filters*.
- **Keyboard:** the grid is one tab stop; ←/→/↑/↓ move by the real column count, Home / End, Enter opens the series, P plays or finds the next unit, Space opens *A look inside* (`library.md` §6.13-15).
- **Motion:** items use layout (FLIP) transitions on filter changes; view switch crossfades; reduced motion = no lift, no zoom, no slide.
- **Settings:** `library.view` (grid · list · compact, default grid), `library.groupFranchises` (default true).

## 4. F115 · Franchise grouping

A franchise card (2 columns wide) with stacked covers, *N entries · M finished* and a chevron (`aria-expanded`). Open: every part in order (season, film, side story) with a done dot and length; parts in the library open their series. Source: F54 relation graph, ordered by F75. Turning grouping off shows the lead series as a normal card.

**Built in M08 (D-88), and changed:** [`library.md`](library.md) §6.13-16. The card has the size of the others, and with grouping off every series has its own.

## 5. F116 · Following

- **Next up** hero: banner on a High pre-blurred backdrop (F113), *Next up · Thu 00:26*, title + unit, release group / format line, a ticking `d hh:mm:ss` countdown (screen readers get "in 3 d 9 h").
- **New since your last visit:** releases newer than `following.lastSeen[mode]` sort first, carry a NEW pill and a dot; a band lists them with *Mark as seen* (writes the time).
- **Upcoming:** cards with cover, next unit, day + time, a live countdown (mode colour when < 24 h), rule switch and *Edit rule* (44 px).
- **Week:** seven columns, today tinted, a now-line. **Month:** calendar grid with covers on release days from today on.
- **Preview:** after ~320 ms of hover or on focus: banner, synopsis, next unit + time, rule (desktop only).
- **People:** *Studios you follow* / *Authors you follow* chips and *Follow a studio / an author* (F119).
- `following.view` (upcoming · week · month, default upcoming).

## 6. F117 · Kaomoji empty states

| Kind | Face | Anime line | Manga line |
|---|---|---|---|
| collection | (・_・;) | This collection has no shows yet. | This collection has no series yet. |
| following | (´・ω・`) | You aren't following anything airing. | You aren't following any ongoing series. |
| downloads | ヽ(°〇°)ﾉ | Nothing downloading. All quiet. | same |
| search | (｡•́︿•̀｡) | No releases matched that. | same |
| journal | φ(．．) | Your journal is still blank. | same |
| library | (っ˘̩╭╮˘̩)っ | An empty shelf. | An empty bookshelf. |
| history | ( ˘ω˘ ) | Nothing watched in this range. | Nothing read in this range. |
| tags | (・・ )? | No show carries this tag. | No series carries this tag. |
| filter | (¬_¬ ) | No shows match these filters. | No series match these filters. |
| people | (°ー°〃) | You don't follow any studios or staff yet. | You don't follow any authors or artists yet. |
| music | ♪(´ε` ) | No songs saved yet. | same |
| notifications | (￣▽￣)ノ | You're all caught up. | same |

Rules: the face is `aria-hidden="true"` and decorative; the line (and optional hint + one action) sits in `role="status"`. M PLUS 1 Code renders the faces; no images. Copy is translated with the rest of the UI (the faces are not).

## 7. F118 · Sidebar sub-menus

Repo: `APP_NAV` in `src/components/pages/index.tsx` has `children` on `library`, and `stats` gains them with its page; `RailFlyout` renders them on the collapsed rail (the Library flyout keeps its progress rows above the links). Expanded: chevron button at the row end (44 × 44), inline list with a left rule. Open groups persist in `enten.ui.navOpen` (a list of ids). Keyboard as in D-62 (d). Phones: a strip of the same items at the top of Library.

Sub-routes: All `#/Library?tab=all` · Collections `#/Library/Collections` · Tags `#/Library?chips=tags` · History `#/History` · Journal `#/Library/Journal` (stub until F131) · Road `#/Stats?at=road` · Recap `#/Stats/recap`.

## 8. F119 · Follow a studio or author

*Built with M09 step 5 as the tab *Groups and people* and *Follow* on a profile: `trackers-rules.md` §8.*

Dialog listing the studios (anime) or authors / artists (manga) found in the library, each with a switch and *N in your library*. A follow raises an F10 notification when AniList lists new work (checked with F48's season pass, cached); it never downloads anything. Storage: a `people_follows` table (`id, mode, kind, anilist_id, name, created_at`) in the next migration that needs one. The People page (F133) shows the same follows.

## 9. IPC (new, specified)

| Command | Args | Returns | Milestone |
|---|---|---|---|
| `franchise_groups` | `{ mode: Mode }` | changed: `ipc.md` → *Library, sixteen more (D-88)* | 08 |
| `following_overview` | `{ mode: Mode; since?: string }` | `{ slots: { seriesId, unit, at }[]; fresh: { seriesId, unit, releasedAt }[] }` | 09–10 |
| `people_follows` / `people_follow_set` | changed: `ipc.md` → *Rules* | | 09 |

## 10. Checks

`tools/lib-check.mjs` (Library, Following, sidebar, kaomoji; 91 checks) and the updated `tools/blur-check.mjs` (per-level radius, absent when off, hero backdrop) in `design/rc-18/checks/`.
