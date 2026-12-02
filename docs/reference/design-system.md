# Design system — agent spec (RC-04)

> **RC-04 (29 Nov 2026)** is canonical: `design/rc-04/enten-rc04.html` with PNGs in `design/rc-04/png/{anime-dark,manga-light,mobile,palettes}/` and the F1–F33 coverage table in `design/rc-04/README.md`. The visual language is unchanged from RC-03.1, so the tokens and rules below still apply. The RC-03 PNG index further down is kept for history.

Match the prototype in `design/rc-04/enten-rc04.html` and the PNGs under `design/rc-04/png/` (index below). Do not redesign. Tokens: `globals.css`. Motion: `motion/react` + LISS presets. MUST NOT use `tw-animate-css`.

## Tokens and theme

- Palettes: `shu` (default), `ai`, `matcha`, `sakura`, `kinzumi`, `jazz`, `jazz-night`, `tokyo`, `tokyo-jazz`, `tokyo-night`, `tokyo-jazz-night`. The six newer ones also have a sidebar background scene (`THEME_SCENE_PALETTES` in `src/utils/consts/palettes.ts`). Bases: `light`, `dark`, `system`.
- `<html class="dark"? data-mode="anime|manga" data-palette="…">`.
- `--primary` follows the mode. `@property --primary` + 700 ms fade, disabled under reduced motion.
- Fonts: Inter (UI), Shippori Mincho (`font-heading`, titles), JetBrains Mono (hashes, technical).
- Contrast: foreground on background ≥ 7:1; muted and inks as text ≥ 4.5:1; ink-fg on ink ≥ 4.5:1. CI check in Milestone 06 (`tools/check-contrast.ts`).
- Palette hex values: SPEC-technical.md §16.1 (also encoded in `globals.css`). Secondary / border tokens for non-Shu palettes were derived from those neutrals; if a contrast check fails, adjust only the derived neutrals, never the listed inks or backgrounds.

FOUC contract: AGENTS.md §6, localStorage key `enten.ui`.

## LISS components (copy in, do not fork behaviour)

From the owner's LISS tree `frontend/src/components/ui/animated/`. Target in Enten: `src/components/ui/animated/`.

| Component | Use |
|---|---|
| `navigation/tabs` | Mode switch, sidebar, segments |
| `action-swap` | Follow, pause, theme, mode icons |
| `number-ticker` | Download stats, sidebar readout |
| `button` | All actions, including Get states |
| `dialog` | Rule, magnet, player launch, Add source; `position="right"` for source sheet |
| `command-palette` | ⌘/Ctrl+K |
| `input` | Search, magnet, folders, groups |
| `checkbox`, `accordion` | Settings, rules, sync, 18+ |
| `form/form-stepper` | Setup (`strategy="custom"`, `animation="blur"`, segmented) |
| `media/grid-reveal` | Anime Series header |
| `surface/avatar` | Characters strip, initials only |
| `skeleton`, `loader`, `text-shimmer`, `ink` | Loading, splash, player launch |
| `tooltip`, `directional-arrow` | Collapsed rail, Back |
| `layout/sortable` | Installed sources |
| `overlay/popover` | Tracking chip |
| `shared/motion-presets` | All Enten motion |

Enten-side pieces live in `src/app/ui/` and `src/app/shell/`: `Ambient`, `ModeBloom`, `Spotlight`, `ContinueCard`, `CoverRow`, `Cover`, `Book`, `Shelf`, `EpisodeCard`, `ChapterRow`, `ReleasePicker`, `Countdown`, `Synopsis`, `Cast`, `CompactBar`, `WeekStrip`, `MiniApp`, `PaletteSwatches`, `SetupBackground`, `Monogram`, `TrackerMark`, `HealthBadge`, `TestResult`, `SourceTag`, `TrackingChip`, `TransferReadout`, `ModeToggleCompact`. Plus Safety badges on Downloads.

## Motion (MUST)

Presets from LISS `motion-presets.ts`: `MOTION_EASE_OUT [0.23,1,0.32,1]`, `SPRING_SOFT`, `SPRING_LAYOUT`, `SPRING_SNAPPY`. `LazyMotion domMax`, `MotionConfig reducedMotion="user"`.

| Moment | Spec |
|---|---|
| Mode switch | Tabs spring; circular bloom from the click in the new ink; 220 px 動/画 watermark; `--primary` fade; page blur-slide. ≈ 0.9 s. Instant if reduced motion. |
| Palette / base | Token transitions 700 ms; MiniApp cross-fade; swatch `layoutId` ring |
| Sidebar | 248 px ↔ 76 px, spring stiffness 320 damping 34; instant if reduced motion |
| Cover → Series | `layoutId="cover-<id>"` morph, `SPRING_SOFT` |
| Ambient retarget | 1.1 s cross-fade. Hero vs calm opacities: SPEC §16.3 |
| Spotlight | 8 s auto-advance, pause on hover |
| Nothing lasts more than 900 ms except ambient retarget (1.1 s) and the `--primary` fade (700 ms) | |

## Shell

- Desktop 1440×900: sidebar 248 / 76, Connections group under the five main items, transfer readout, gear / theme / ⌘K.
- Mobile 390×844: top bar + five-tab bar. Sources and Sync are not tabs (Settings → Sources & sync, and ⌘K).
- Reader and Splash have no shell. Reader forces the collapsed rail without writing `settings.sidebar`.
- Shortcuts: ⌘/Ctrl+K, ⌘/Ctrl+B, J/K, Enter, Space on a download, Esc.


## RC-04 screen index

Paths are relative to `design/rc-04/png/`. In this package the PNGs are downscaled (desktop 960×600, mobile 390×844, 128 colours); full-size 1440×900 / 780×1688 shots are in `enten-rc04.zip`. The F-number → route → screenshot table is in `design/rc-04/README.md`.

- `anime-dark/`: `01-home`, `02-home-edit`, `03-home-add-block`, `04-search`, `05-search-pick-series`, `06-search-safety-check`, `07-series`, `08-series-tools`, `09-series-release-prefs`, `10-downloads`, `11-downloads-quarantine`, `12-downloads-detail-files`, `13-add-magnet`, `14-library`, `15-following`, `16-following-rule`, `17-calendar`, `18-history`, `19-history-clear`, `20-notifications`, `21-notifications-panel`, `22-sources`, `23-sources-add-local`, `24-sync`, `25-sync-conflicts`, `26-sidebar-collapsed`, `27-incognito-on`, `28-lock-screen`, `29-spanish`, `30-update-dialog`, `31-free-up-space`, `32-backup-export`, `33-backup-import`, `34-logs`, `35-reset-settings`, `36-command-palette`, `37-playback-launch`, `39-setup-welcome-restore`, `40-settings-general`, `41-settings-appearance`, `42-settings-sources`, `43-settings-downloads`, `44-settings-safety`, `45-settings-bandwidth`, `46-settings-library`, `47-settings-playback`, `48-settings-storage`, `49-settings-history`, `50-settings-backup`, `51-settings-notifications`, `52-settings-network`, `53-settings-security`, `54-settings-updates`, `55-settings-advanced`, `56-settings-about`
- `manga-light/`: `01-home`, `02-home-edit`, `04-search`, `06-search-safety-check`, `07-series`, `08-series-tools`, `10-downloads`, `11-downloads-quarantine`, `12-downloads-detail-warn`, `14-library`, `15-following`, `17-calendar-cadence`, `18-history`, `21-notifications-panel`, `22-sources`, `24-sync`, `28-lock-screen-pin`, `38-reader`, `40-settings-general`, `41-settings-appearance`, `42-settings-sources`, `43-settings-downloads`, `44-settings-safety`, `45-settings-bandwidth`, `46-settings-library`, `47-settings-reader`, `48-settings-storage`, `49-settings-history`, `50-settings-backup`, `51-settings-notifications`, `52-settings-network`, `53-settings-security`, `54-settings-updates`, `55-settings-advanced`, `56-settings-about`
- `mobile/`: `01-home-anime`, `02-home-manga`, `03-search`, `04-series`, `05-downloads`, `06-library-manga`, `07-following`, `08-calendar`, `09-history`, `10-notifications`, `11-settings-list`, `12-settings-security`, `13-settings-bandwidth`, `14-lock`, `15-reader`, `16-incognito`
- `palettes/`: `palettes-sheet`

## Screen-by-screen (RC-03 notes, history)

The behaviour notes below still hold. The RC-03 PNG paths they cite are **not shipped in this package** any more (size); they are in `enten-agent-docs-v0.7-rc03.zip`. For each screen use the RC-04 shot with the same name in the index above, or open `design/rc-03/enten-rc03.html` to see RC-03 live. Old paths were relative to `design/rc-03/png/`.

### Splash (`#/Splash`)

- `01-screens/00-splash.png`
- Ink smoke, ensō in one stroke, ENTEN letter-spacing reveal. Auto-advance ~3.4 s on later runs. First run → Setup.

### Setup (`#/Setup`)

- `05-setup/setup-dark-step0.png` — welcome
- `05-setup/setup-light-step3-matcha.png` — look (palette live on the card)
- `05-setup/setup-dark-sources-01-repo.png` — optional sources, repo
- `05-setup/setup-light-sources-03-feed-ok.png` — feed test OK
- `05-setup/setup-light-step5-summary.png` — done
- Full-screen `SetupBackground` (dark pond even in light mode). Card 540 px, 28 px radius, FormStepper. Steps: welcome → default mode → folders → look → sources (optional) → summary. Legal line about user-added sources on the sources step.

### Home (`#/Home`, alias `#/Discover`) — F32

RC-03.1 turns the old static Discover into a configurable board. Anime and manga each have their own layout.

- `08-home/anime-dark-01-home.png` — anime, dark, view (hero + continue)
- `08-home/manga-light-01-home.png` — manga, light, view
- `08-home/anime-dark-18-home-blocks.png` — scrolled: new episodes + latest from a source, with Safety badges
- `08-home/anime-light-14-home-edit.png` / `08-home/manga-dark-14-home-edit.png` — edit mode (handles, Reset, Done)
- `08-home/anime-dark-16-home-edit-blocks.png` — edit mode, mid-board
- `08-home/anime-dark-15-home-add.png` / `08-home/manga-light-15-home-add.png` — Add a block sheet
- `08-home/manga-light-17-home-config.png` — Edit block sheet
- `08-home/anime-dark-19-home-mobile.png` — mobile view
- Palette / older deep-link shots may still say Discover (`06-palettes/sakura-light-anime-discover.png`, `07-mobile/anime-light-discover.png`); the route alias keeps them valid.

Customize (top right) opens edit mode: LISS Sortable handles, config gear, remove, Add a block (right sheet, grouped), Reset, Done. First-run product defaults are local blocks only; the prototype may show a source block because the mock profile already has sources. Mode-specific copy only.

### Search (`#/Search`)

- `01-screens/anime-light-02-search.png`
- `01-screens/manga-dark-02-search.png`
- `02-sources/anime-dark-source-chips.png`
- `02-sources/anime-light-no-sources.png`
- Filters, source chips, merged `+N` tag. Empty-sources state explains how to add one. Get button: idle → loading → queued.

### Series (`#/Series/:id`)

- `01-screens/anime-dark-03-series.png`
- `01-screens/manga-light-03-series.png`
- `06-palettes/ai-dark-anime-series.png`
- `03-sync/anime-dark-02-popover.png` and `manga-light-02-popover.png` — tracking chip
- `07-mobile/manga-dark-series.png`, `07-mobile/anime-dark-tracking.png`
- Anime vs manga layouts: SPEC §3.4. No character art. Tracking popover uses LISS Popover.

### Downloads (`#/Downloads`)

- `01-screens/anime-light-04-downloads.png`
- `01-screens/manga-dark-04-downloads.png`
- `01-screens/manga-dark-09-add-magnet.png`
- Tabs by state. File list, piece map. **Safety badges** (F31) on the row and in the file list. Add magnet dialog.

### Library (`#/Library`)

- `01-screens/anime-dark-05-library.png`
- `01-screens/manga-light-05-library.png`
- Anime cover grid; manga shelf. Tabs: Watching|Reading · Finished · Up next. History is a tab / `#/History`.

### Following (`#/Following`)

- `01-screens/anime-light-06-following.png`
- `01-screens/manga-dark-06-following.png`
- `01-screens/anime-light-08-follow-rule.png` — rule dialog
- Week strip (anime) + rules list.

### Settings (`#/Settings`)

- `01-screens/anime-dark-07-settings.png`
- `01-screens/manga-light-07-settings.png`
- Accordion groups including **Safety** (Strict / Balanced / Off). Appearance: base + eleven swatches + MiniApp preview.

### Sources (`#/Sources`)

- `02-sources/anime-dark-01-installed.png`
- `02-sources/manga-light-01-installed.png`
- `02-sources/anime-light-02-browse.png`
- `02-sources/manga-light-03-add-test-ok.png`
- `02-sources/manga-dark-06-add-test-fail.png`
- `02-sources/anime-light-04-empty.png`
- `02-sources/anime-dark-05-detail-sheet.png`
- `07-mobile/anime-dark-sources.png`, `anime-dark-add-source.png`
- Sortable installed list, Browse, Add (Test must pass), detail sheet, empty illustration. Third-party repo warning.

### Sync (`#/Sync`)

- `03-sync/anime-light-01-connected.png`
- `03-sync/anime-dark-02-disconnected.png`
- `03-sync/manga-dark-03-conflicts.png`
- `07-mobile/anime-light-sync.png`, `manga-dark-conflicts.png`
- No official tracker logos; typographic marks / monograms only (`TrackerMark`).

### Reader (`#/Read/:id`)

- `01-screens/manga-light-10-reader-paged.png`
- `01-screens/manga-dark-11-reader-webtoon.png`
- `04-sidebar/manga-light-03-reader-rail.png`
- `07-mobile/manga-light-reader-paged.png`
- Paged RTL or webtoon. Collapsed rail. No copyrighted reader pages in fixtures; use abstract or public-domain images.

### Player launch (anime)

- `01-screens/anime-dark-12-player-launch.png`
- Dialog: "Opening in mpv…" → "Playing". Then the external player is in front.

### Command palette and sidebar

- `01-screens/manga-light-13-command-palette.png`
- `04-sidebar/anime-dark-01-expanded.png`
- `04-sidebar/anime-dark-02-collapsed.png`
- `04-sidebar/anime-dark-05-cmdk-connections.png`

### Other palettes and mobile

- `06-palettes/ai-dark-anime-sources.png`
- `06-palettes/matcha-light-manga-sync.png`
- `06-palettes/sakura-light-manga-tracking.png`
- `06-palettes/kinzumi-dark-manga-sync.png`
- Remaining `07-mobile/*` including `setup-dark-sources.png`.

## Ambient

`useAmbient { focus, level: "hero" | "calm" }`. Hero: Home spotlight, Series. Calm: Search, Library, Downloads, Following, Settings, Sources, Sync. Reduced motion: no drift, no parallax, instant swap. Text never sits on the raw art wash (veil + scrim, SPEC §16.3).

## Copy rules

- Legal line on Setup sources, Sources empty state, and Add dialog: the user is responsible for sources they add; Enten ships with none and endorses none.
- No official logos. No "powered by" marks.
