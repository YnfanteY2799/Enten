# Design system — agent spec (RC-13; RC-17 and RC-18 notes on top)

> **RC-18 (13 Dec 2026)** is canonical: `design/rc-18/enten-rc18.html`, PNGs in `design/rc-18/png/`, README in `design/rc-18/README.md`, contrast in `design/rc-18/contrast-rc18.md`. See §RC-18 below and `library-following.md`.

> **RC-17.1 (12 Dec 2026, point update on RC-17)** (previous; html archived in `enten-agent-docs-v1.14.zip`): README in `design/rc-17.1/README.md`, contrast in `design/rc-17.1/contrast-rc17-1.md`. RC-17 files (html and PNGs archived in `enten-agent-docs-v1.13.zip`) are in `design/rc-17/`. RC-17 changes Stats only: **The road so far** (F109) with hover-aware decorations (lit road via stroke progress, neighbours lift 3 px, others at 42 %, month label in the mode colour with a brush underline, a popover chip, an ink ensō on `#enten-ink-u`) and four layouts in the repo's Segmented (Road 道 · Mountain path 山 · Seasons 季 · Constellation 星); and the **Recap** story (F110) at `#/Stats/recap`: a 9 : 16 frame (full screen on phones, portal above the shell), card tints = mode colour 8–28 % in oklab into sumi `#0f0d0b` (gold 26 % for the busiest month), paper-white text at 95 / 85 %, mincho numbers, hanko stamp, kanji watermarks, progress bars moved by `translateX`. Contract: `stats-road-recap.md`.

> **RC-16 (12 Dec 2026)** (previous): its HTML is archived outside this zip; README in `design/rc-16/README.md`, contrast in `design/rc-16/contrast-rc16.md`. RC-16 makes Enten **single-user (D-55)**: no profile picker or switcher, no Profile screen, no Household group; Setup step 5 is **Lock**; Settings gets **Devices**; the lock screen shows the Enten mark and the PIN pad only; the connection check is passive (D-56); Disk guard has a configurable *Always keep free* (D-57). Everything below about profiles describes RC-14 / RC-15 and is superseded; the kit notes still hold.

> **RC-15 (12 Dec 2026)** (previous, superseded for profiles):  its HTML and PNGs are archived outside this zip; README in `design/rc-15/README.md`, contrast in `design/rc-15/contrast-rc15.md`. RC-15 adds F93–F108 (Network, Downloads, General and Playback sections, the tray menu mockup, guard / disk / stalled / when-done alerts), removes kids profiles (D-48), makes accessibility, folders, Home and sync per profile (D-49; Profile → Accessibility tab, *Home, folders & sync*) and animates transitions with translate + opacity only (D-54). The notes below on RC-14 still describe the kit. RC-14 (HTML archived outside the zip) is RC-13 plus Setup → You (F90), the Profile screen (F91) and Security / Household settings (F92), rebuilt in the repo's own kit (D-41), with the v7.1 icon and M PLUS fonts.
>
> **RC-13 (5 Dec 2026)** for the screens RC-14 did not change: its HTML and PNGs are in the v1.9 docs zip (`enten-agent-docs-v1.9.zip`, `design/rc-13/`); `design/rc-13/README.md` and its contrast table stay here. RC-13 is RC-12 plus the redesigned Sources page (F83–F89).
>
> **RC-12 (4 Dec 2026)** for the Downloads controls: `design/rc-12/enten-rc12.html`, reduced PNGs in `design/rc-12/png/`, coverage F1–F82 in `design/rc-12/README.md`, contrast in `design/rc-12/contrast-rc12.md`. RC-12 is RC-11 plus the Downloads controls and sheet (F82).
>
> **RC-11 (4 Dec 2026)** for Search, the lock, profiles and music: reference README and contrast in `design/rc-11/`; its HTML and PNGs left this package for size (`enten-agent-docs-v1.6.zip` has them). `design/rc-11/enten-rc11.html`, reduced PNGs in `design/rc-11/png/`, coverage F1–F81 in `design/rc-11/README.md`, contrast in `design/rc-11/contrast-rc11.md`.
>
> **RC-10 (4 Dec 2026)** for Following, Library, Downloads and Home presets (README and contrast stay in `design/rc-10/`; HTML and PNGs moved out in v1.6 for size): `design/rc-10/enten-rc10.html`, reduced PNGs in `design/rc-10/png/`, coverage F1–F79 and the welcome fix in `design/rc-10/README.md`, contrast table in `design/rc-10/contrast-rc10.md`.
>
> **RC-09 (4 Dec 2026)** for History, For you and Setup (README and contrast stay in `design/rc-09/`; its HTML and PNGs moved out of this package in v1.5 for size, see `README.md`): `design/rc-09/enten-rc09.html`, reduced PNGs in `design/rc-09/png/`, coverage F1–F79 and the Setup fixes in `design/rc-09/README.md`, contrast table in `design/rc-09/contrast-rc9.md`. RC-09 redesigns History (F19 + F72) and For you (F57) in the Stats language and fixes Setup (F16); everything else is RC-08.
>
> **RC-08 (3 Dec 2026)** for the screens RC-09 did not change: `design/rc-08/enten-rc08.html`, reduced PNGs in `design/rc-08/png/`, coverage F1–F79 in `design/rc-08/README.md`, contrast table in `design/rc-08/contrast-rc8.md`. RC-08 redesigns Stats (F78) and Calendar (F77), makes SeaDex opt-in, adds the ink-tide mode transition and four palettes (17). Previously **RC-07 (3 Dec 2026)** was canonical: `design/rc-07/enten-rc07.html`, reduced PNGs in `design/rc-07/png/`, coverage F1–F79 in `design/rc-07/README.md`, contrast table in `design/rc-08/contrast-rc8.md`. RC-07 adds F73–F79, the Stats profile, Calendar views and the season planner, the richer Series page (facts strip, trackers card, source switch, watch order, filler legend, SeaDex badges), Frieren v2 and Journey; everything else is RC-06. Previously **RC-06 (3 Dec 2026)** was canonical: `design/rc-06/enten-rc06.html`, reduced PNGs in `design/rc-06/png/`, coverage F1–F72 in `design/rc-06/README.md`, contrast table in `design/rc-06/contrast-rc6.md`. RC-06 adds F64–F72, the Frieren palette, OLED, and the wide-screen layout below; everything else is RC-05. Previously, **RC-05 (2 Dec 2026)** was canonical: `design/rc-05/enten-rc05.html` with reduced PNGs in `design/rc-05/png/{anime-dark,manga-light,mobile,palettes}/` and the F1–F63 coverage table in `design/rc-05/README.md`. The visual language is unchanged from RC-03.1 / RC-04, so the tokens and rules below still apply. RC-04 is kept as HTML + README only; the RC-03 PNG index further down is history.

Match the prototype in `design/rc-09/enten-rc09.html` and the PNGs under `design/rc-09/png/` (RC-08 / RC-07 / RC-06 / RC-05 HTML for unchanged screens). Do not redesign. Tokens: `globals.css` (seventeen palettes + OLED). Motion: `motion/react` + LISS presets. MUST NOT use `tw-animate-css`. Routes in the prototype are PascalCase (`#/Home`, `#/Library`, `#/Series/:id`, `#/Calendar`); lowercase hashes are rewritten.

## Tokens and theme

- Palettes: `shu` (default), `ai`, `matcha`, `sakura`, `kinzumi`, `jazz`, `jazz-night`, `tokyo`, `tokyo-jazz`, `tokyo-night`, `tokyo-jazz-night`, **`frieren`** (v2 in RC-07: 葬送 Frieren, lilac-white paper `#f1eff6`, Frieren's eye-green anime ink `#256a57`, gold-trim manga ink `#80600f`; dark = meteor-shower night `#0a0c1b`, mint `#8fdcc4` and starlight gold `#efcd74`), **`journey`** (RC-07: 旅路 Journey, warm-earth paper `#f1f0e6`, meadow-green surfaces `#e2e9d6` / sidebar `#e8ecdd`, sky-blue anime ink `#245f8c`, sunset manga ink `#a3441b`; dark = campfire night `#0f1416`, sky `#8ec5ef` and ember `#f2a374`). 17 palettes × 2 bases × 2 modes = **68 AA combinations**, plus OLED for every dark base. The six scene palettes also have a sidebar background scene (`THEME_SCENE_PALETTES` in `src/utils/consts/palettes.ts`). Bases: `light`, `dark`, `system`. **RC-08 adds four (17 total):** **`frieren-night`** (夜葬送: blue-hour paper `#e8ebf2`, Zoltraak-blue anime ink `#3a4fa3`, lilac manga ink `#6b4e9b`; dark = moonlit flower field `#070d14`, moonlight `#9fb8ff`, lilac `#c9a7f2`), **`journey-night`** (夜旅路: dusk paper `#efe9e4`, indigo-sky anime ink `#2f4f86`, lantern manga ink `#b04a1a`; dark = night road under the Milky Way `#0c0f1c`, lantern amber `#ffb45e`, starlight teal `#7fd1c9`), **`akira`** (アキラ: concrete `#ebe9e5`, Kaneda red `#c1121f`, Neo-Tokyo navy `#1e2a44`; dark = asphalt `#121214`, tail-light `#ff3b3b`, concrete `#d9d6cf`), **`akira-night`** (夜アキラ: smog lilac-grey `#e9e7ef`, neon red `#c8102e`, sign cyan `#006d77`; dark = `#0b0a12`, `#ff2e4d`, `#3ee6f0`). Night variants follow the Jazz / Jazz Night pattern: a separate palette, each with its own light and dark base.
- `<html class="dark"? data-mode="anime|manga" data-palette="…">`, plus class `oled` for **OLED / true black (F69)**: setting `theme.oled`, Settings → Appearance. Only with the dark base: `--background`, `--paper`, `--sidebar` = `#000`; card, popover, muted, secondary, border and input are mixed toward black (card 62 %, popover 50 %, muted 55 %, secondary 45 %, border 30 %, input 25 %) so surfaces keep a trace of the palette; inks and text are unchanged. Key-art ambience drops to 35 % opacity. All OLED text pairs pass (see `design/rc-06/contrast-rc6.md`; OLED card/bg ≈ 1.06:1, so separation relies on the subtle border — do not remove borders in OLED).
- `--primary` follows the mode. `@property --primary` + 700 ms fade, disabled under reduced motion.
- Fonts: M PLUS 1 (UI), Shippori Mincho (`font-heading`, titles), M PLUS 1 Code (hashes, technical).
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
| Sidebar | 256 px ↔ 76 px, spring stiffness 320 damping 34; instant if reduced motion |
| Cover → Series | `layoutId="cover-<id>"` morph, `SPRING_SOFT` |
| Ambient retarget | 1.1 s cross-fade. Hero vs calm opacities: SPEC §16.3 |
| Spotlight | 8 s auto-advance, pause on hover |
| Nothing lasts more than 900 ms except ambient retarget (1.1 s) and the `--primary` fade (700 ms) | |

## Shell

- **Width (RC-06, "use the space"):** sidebar **256** / 76 px. Content column `max-width` 1520 px (standard) / **1640 px** (Home, Search, Series, Settings, RC-06 screens), padding 40 px (56 px at ≥ 1536 px), 16 px on mobile. Wide screens add columns rather than empty margins: Search → results + 380–420 px Plan column (xl+); Settings → 240 px grouped nav + content pane, the Appearance preview widens and swatches go to 6 per row at 2xl; Series side column 360/400 px. Check at 1280, 1440 and 1920 (`design/rc-06/png/*-1280|*-1920`).
- Settings layout matches the reference: large serif title “Settings 設定”, a vertical grouped nav with icons (active item as a soft pill, NEW badges), content pane with its own serif section title and kanji.
- Desktop 1440×900: sidebar 256 / 76, Connections group under the five main items, transfer readout, gear / theme / ⌘K.
- Mobile 390×844: top bar + five-tab bar. Sources and Sync are not tabs (Settings → Sources & sync, and ⌘K).
- Reader and Splash have no shell. Reader forces the collapsed rail without writing `settings.sidebar`.
- Shortcuts: ⌘/Ctrl+K, ⌘/Ctrl+B, J/K, Enter, Space on a download, Esc.


## The Enten kit (v1.10, read from the repo at `dd1dc2f`)

New pages (Setup steps, Security and Devices) use the repo's own trimmed components, not heavier LISS ones (D-41). Measurements as in the repo:

| part | repo file | look |
|---|---|---|
| Section | `Settings/parts/SettingSection.tsx` | title font-heading 28 px bold, tracking −0.02em, with a kanji mark 13 px, tracking 0.28em, `text-primary/80`; card `rounded-[16px] border-border/70 bg-foreground/1.5 px-4` |
| Row | `ui/settings/SettingRow.tsx` | `py-3.5 border-b border-border/50`; title 13.5 px medium, hint 12 px muted |
| Segmented (sm) | `ui/animated/form/segmented` | `rounded-full border bg-background/50 p-[3px]`, items `h-8 px-3.5 text-[13px]`, sliding thumb `bg-foreground`, active text `text-background` |
| Switch | `ui/animated/form/switch` | track `h-7 w-12`, on `bg-primary`, thumb `bg-background shadow-md`; off track **`bg-muted-foreground/75`** (the repo's `/60` is 2.40–2.63:1 on light bases, below 3:1) |
| Setup card | `Setup/index.tsx` | `max-w-135 rounded-[28px] border-border/60 bg-card p-6 sm:p-8 gap-6`; rail `h-1 rounded-full` primary vs `muted-foreground/25`; step heading font-heading 28 px; body 14 px muted `max-w-[42ch]`; Back secondary + caret, Continue primary filling the row |
| Page header | `Settings/index.tsx` | eyebrow caps, h1 44 px "Settings 設定", sticky pill nav with a shared `layoutId` thumb |

Motion: opacity + transform only; reduced motion = fades. **Blur (D-59, RC-17.1, supersedes D-46's ban; radius by D-60, RC-18):** transition copies on cards and panels at the user's strength (Small 4 / Medium 8 / High 14 px, default High); at High a still hero / backdrop image may also be pre-blurred and faded in once; earlier text: allowed only on small elements at 2–6 px, on Windows and macOS by default, opt-in on Linux (Settings → Appearance → *Blur effects*); never on full-screen or large areas, never an animated `backdrop-filter` on big surfaces, never an animated blur radius. Technique: a pre-blurred copy of the content (`filter: blur(4px)`, constant) laid over the sharp copy, fading out by opacity; `inert` + `aria-hidden`, removed after the fade. Reduced motion: no blur. Scale and shadow are still never animated (D-54).

**Icon (D-47):** Enten v7.1 koi from `enten-icon-release/` — `tauri/` (all Tauri sizes), `web/` favicons for light and dark, `react/EntenIcon` (props `intro`, `animateInView`, `clickAnimation`, `title`). The ukiyo-e variants (`tauri-ukiyoe/`, `web-ukiyoe/`) are optional alternates.

## What each hero is for (D-84)

A hero answers the question someone opens that screen with, from real data, and what it shows can be acted on there. It does not repeat the hero of another screen. A screen without such a question has none.

| Screen | Its question | What the hero does |
|---|---|---|
| Home | Where was I? | Goes on with what you are in the middle of |
| Search | Where is it? | Takes the words, the filters and the sources to ask |
| Library | What do I have, and what is ready now? | Says what is on this computer, shows where every series stands, the room they take and what comes out this week, and filters the shelf |
| Downloads | How is it going? | Shows the speed, and sets the limits |
| Sources | Do they answer? | Shows who answers and how fast, and checks them |
| Series, People | What is this one? | Is about that one alone, with its own actions |
| Settings | – | None |

Not built yet; each one follows its design: Following, what comes next and when (F5). Calendar, what airs today. History, how the week went and where to resume (F19). Stats, the story of the numbers (F78). For you, one pick and why (F57). Music, what plays (F80).

## RC-14 screen index

Paths relative to `design/rc-14/png/` (desktop 1440 wide, mobile 390 wide). Routes and test hooks: `security-lock.md` (RC-16: §5).

- **Setup:** `#/Setup?step=0…6` (step 4 = Lock in RC-16: `data-lock-step`, `data-e-seg="lock"`, `data-lock-ready`; RC-14 had You with `data-you-step`, `data-setup-name`, `data-hue`).
- ~~**Profile:** `#/Profile?tab=…`~~ removed in RC-16 (D-55).
- **Security:** `#/Settings?g=security` (`data-security14`, `data-e-seg="lock-method"` (Off / PIN), `data-after`, `data-forgot-panel` on the lock screen).
- **Devices:** `#/Settings?g=devices` (RC-16; the old `?g=household` link redirects here).
- **Lock screen:** `?locked=1`; "Wait N s"; privacy curtain `data-privacy-curtain`.

## RC-13 screen index

Paths relative to `design/rc-13/png/` (desktop 960 wide, mobile 390 wide), folders `rc13/`, `rc13-manga/`, `rc13-mobile/`; names are listed in `design/rc-13/README.md`. Routes and test hooks: `docs/reference/sources-page.md` §1, §12.

**Sources page (F83–F89), the Enten way.** It is a *Hero10* page like Following, Library and Downloads: the title row (Mincho *Sources 源*, one primary **Add source** pill), then the ink hero card with a sentence in Mincho 42 px ("Four sources on, **one slow today.**" with the accent phrase in the mode colour) and a 15 px muted paragraph (hidden on phones). Since D-75 (22 Dec 2026) the hero is the Koi Ink card (`InkCard`, glyph 源, the dithered sky and pond shared with Search as `ui/dither/PondSky`): a status line on top (*Source health* 16 px, the counts 14 px at `foreground/80` over a small text wash, and the status pill), the Mincho sentence on the left with the *needs a look* panel under it when something does (`rounded-2xl`, ink surface at 94 %, a ring; rows of dot + name + a 15 px sentence, the error at 14 px `foreground/75`, *Check again* and *Rest it* as 32 px pills), and on the right the **health chart** on its own paper wash so the sky goes quiet behind it: three figures (labels 14 px medium `foreground/80`, numbers in Mincho 30 / 22 px) over one dithered lane per source (name 14.5 px, lane 22 px tall in 2 px cells, reading 14 px medium in the AA tone colours, a Check icon on hover or focus) and a 13 px caption. *Search asks* and **Check all** (40 px pills) sit in the water row along the bottom. Under the hero, the optional *Start here* card (three numbered steps, ticks in the mode colour), `QuietTabs` (Installed / Available / Repositories, 15 px) and the Installed list in **one card** (`rounded-3xl`, `bg-card/70`, a `border/70` ring): a `SectionTitle` *In Search's order 順番* with the drag hint under it and Sort / Select / Share / gear beside it, column heads (13 px medium `foreground/65`), then the rows with hairline dividers. The legal note sits under the card in its plain form.

**Source row** (D-75): five columns from 48 rem of card (`5rem · minmax(13rem,1.1fr) · minmax(8rem,1.2fr) · 7.5rem · 11rem`), three below it. *Order:* the number in Mincho 26 px; the 6-dot handle and ↑/↓ appear on hover or focus, and always on touch screens (↑/↓ hidden on phones). *Source:* a 44 px **seal** (`SourceSeal`): the two letters in Mincho 17 px inside a rounded frame of dithered ink, tilted up to ±2° by its id; the frame wears from the lower right corner as the source's answered share drops, and a resting source keeps only a faint outline; then the name in Mincho 18 px with the *type* pill (and *language* when it lands) and one **status phrase** in 14 px: amber / red text only for slow / failing, on the AA-checked colours `amber-800|400`, `red-700|400`, with the last error after a middle dot. *Last 96 checks:* the hero's dithered lane, 28 px tall, `aria-hidden`. *Typical answer:* the reading 15 px medium in the tone colour over "checked 2m ago" 13 px. *Actions:* **Check** (a quiet 36 px ringed pill with a turning icon) and the Toggle. Rows are 16 px-radius, tint to `foreground/[0.035]` on hover, and are split by hairlines. A slow or failing row has amber / red ink bled in from its left edge in ordered dither (`InkBleed`, 13–20 % opacity); a row being checked has the running `DitherFrame` round it. Under 48 rem of card the lane and the answer column step out and the phrase carries the answer ("Answers when asked · 304 ms").

**Toolbar** (D-75): one row above the card: the chips *All / On / Resting / Needs a look n* (36 px, 14 px text, pressed = foreground fill; *Needs a look* carries a red dot when it has any) and, on the right, the full-radius filter box (40 px, up to 21 rem). *Sort* (a 40 px ringed select), **Select**, **Share** and the gear (40 px round) live in the card's title row. **Bulk bar:** sticky 16 px above the bottom, `bg-card/95`, 16 px radius, outline pills, *Remove* in red text.

**Per-source sheet:** right sheet 440 px (full-height on phones). Status card (16 px radius, `foreground/[0.025]`), then labelled sections (11 px tracked uppercase), setting rows in the Settings row pattern (title, 12 px hint, control), chip toggles for groups and categories, and the **What it may do** block (a 16 px radius outline, a definition list). **Dialogs:** *Look before you trust it*, *Move titles*, *Share your list* use the lift dialog (`animation="lift"`, `backdrop="blur"`), titles in Mincho 24 px.

**Do not:** put a card around each row (the list as a whole sits in one card, D-75); show a number without a sentence; use red or amber for anything but health; add a form element (plain buttons only).

## RC-12 screen index

Paths relative to `design/rc-12/png/` (desktop 960 wide, mobile 390 wide). Folders `rc12/`, `rc12-manga/`, `rc12-mobile/`; the names are listed in `design/rc-12/README.md`. Routes: `#/Downloads?settings=1&group=<folders|transfers|seeding|connection|direct|auto|safety|storage|notify>` opens the sheet; `?id=<transfer>&tab=options` the per-transfer options; `#/Settings?g=downloads|bandwidth|network|storage|notifications` shows the same keys under **Also on the Downloads page**.

**Downloads controls (F82):** inside the hero card, under the speed brush line, a quiet block with a divider: two rows of limit pills (28 px high, full-radius, `ring-border`, selected = foreground 10 % fill and foreground text; *Custom* adds a 64 px number box with `MB/s`), then *Pause all* (outline pill) and the gear (36 px round, `aria-label="Download settings"`). The schedule sentence is 13 px foreground with a tiny underlined *week* link and a small Toggle at the end of the line; under it the override pills (28 px, ring) read "Override: Full speed for 1 h · until tomorrow", or "Until 11:40 pm. Back to schedule" while active. *Only download while this computer is idle* is a 12.5 px muted line with a small Toggle. **Phones:** one compact bar (two lines of text, then *Pause all* and *Download settings* as pills); the sheet is full height with a *Speed* section on top.
**Download settings sheet:** a right sheet 440 px wide (LISS `Dialog` `position="right"`), a title in Mincho 淵, then nine groups as collapsible cards (14 px radius, `border-border`): a kanji, the group name, and one summary sentence in 12.5 px muted; open rows use the Settings row pattern (title, hint, control) with − / + steppers, Toggles and Choice pills; each group ends with an underlined **All … settings →** link. Footer: *Close* and *All settings*. Toasts are sonner, bottom, 5 s, one per setting, with an *Undo* action.
**Queue rows:** wrapped in a draggable `div role=listitem`; a 6-dot handle (hover/focus; hidden on phones), a *Move to top* icon button, ↑ / ↓ buttons, an **Up next** tag on the first waiting row (11 px, foreground text, a primary dot; foreground text because primary text failed AA on six palettes). Over-limit rows say "Next in line for a free slot"; paused-all rows "Paused by you"; schedule-paused rows "Waiting for gaming mode to end" (the text of the rule).

## RC-11 screen index

Paths relative to `design/rc-11/png/` (desktop 960 wide, mobile 390 wide). Folders `rc11/`, `rc11-manga/`, `rc11-mobile/`; the names are listed in `design/rc-11/README.md`.

New states: `#/Search?q=…&kind=single|batch&src=<id>&filters=1`, `?locked=1`, `#/Settings?g=security`, `#/Series/<id>/More?tab=music`, `#/Music`, `#/Music/<playlist id>|auto-following|auto-liked|auto-files`, `#/Watch/<id>?ep=5&at=90`.

**Search (F1):** hero 探 with the question in Mincho, a 58 px search box on the card, and the recent searches as underlined words in a sentence. The match hero is the art gradient with the banner on the right, a 72 % → 15 % black scrim, white text, the cover at 112 px, and a white Follow pill. The quiet row is QuietTabs + source text toggles + a Filters pill (primary 10 % when active). Release groups use Head10 with 一括 / 話.
**Lock screen (F33):** background + 7 % mode colour, two koi layers, a 420 px 鍵 watermark, the Enten mark in a ring (RC-16; RC-14 had a 76 px avatar), the PIN pad (64 px keys, foreground 6 %; dots 14 px; error = red-500 dots + a 0.45 s x-shake), the passkey pill and the Forgot PIN link. (RC-14 / RC-15 also drew *Who's watching* and a sidebar profile menu; both were removed in RC-16, D-55.)
**Music (F80/F81):** hero 音 / 歌; theme rows (36 px round play, mono `OP1`, title · artist, a muted line with the episode range and a note, a heart, +); cover mosaic 2×2 at 14 px radius; mini-player 460 px wide, 20 px radius, popover 95 % with blur, InkBar progress, bottom right (80 px up on phones).

## RC-10 screen index

Paths relative to the RC-10 PNGs (moved out in v1.6: `/workspace/enten-docs-moved/rc-10/png/`; full-size shots in `enten-rc10-png.zip`).

- `rc10/`: `following`, `following-light`, `following-rules`, `following-rule` (dialog), `library`, `library-light`, `library-list`, `library-planned`, `downloads`, `downloads-light`, `downloads-quarantine`, `downloads-direct`, `downloads-detail`, `home-sections`, `home-sections-presets`, `home-preset-tonight`, `home-preset-offline`, `home-preset-all`, `home-preset-all-2`, palette spot checks, `setup`, `setup-done`
- `rc10-manga/`: `following`, `following-rules`, `library`, `library-dark`, `library-list`, `downloads`, `downloads-direct`, `home-sections`, `home-preset-all`
- `rc10-mobile/`: `following`, `following-timeline`, `following-manga`, `library`, `library-manga`, `library-list`, `downloads`, `downloads-manga`, `home-sections`, `home-preset-tonight`, `setup`

New states: `#/Following?rule=<id>`, `#/Library?tab=active|completed|planned&view=grid|list`, `#/Downloads?tab=all|downloading|queued|paused|seeding|done|direct|quarantine&t=<id>&magnet=1&ddl=0`, `#/Home?preset=tonight|offline|all`. Add `still=1` to freeze countdowns for screenshots.

**Shared RC-10 pieces** (`src/app/rc10/ink10.tsx`, on top of `rc8/ink.tsx`): `Hero10` (ink-tint card, koi, 300 px kanji watermark, Mincho sentence 42 / 28 px, optional banner card on the right), `InkBar` (brush progress on `#enten-ink-u`, track = foreground 13 %, optional travelling light while active; static under reduced motion), `QuietTabs` (text tabs + count, 3 px ink underline that slides), `Ways` (links as a sentence with F-numbers in mono), `Head10` (Mincho section title + spaced kanji), `useNow` / `until` (countdowns; `still=1` freezes).

**Following (F5):** hero 追; the week strip is one brush stroke (past part in the mode ink) with a "now" needle and 40 px round art chips; rules are sentences with the variable parts in semibold foreground; paused rows at 60 % opacity with "Resting." **Library (F6):** hero 棚; books = 22 px spine (art deep colour gradient, vertical Japanese title, 11 px Mincho; 16 px on phones) + cover with the left corners squared; plank line 5 px at 10 % foreground under each row; 6 / 5 / 4 / 3 / 2 columns by width. **Downloads (F4):** hero 流; speed card = one 30 px Mincho number + brushed 60-sample line; rows lead with a prose status; numbers drop to an 11.5 px muted line; direct transfers carry a link badge on the cover. **Home presets (F68):** gallery cards 20 px radius, 92 px kanji ghost, three cover previews with a 10.5 px phrase, *New* tag = primary 10 % with a primary ring.

## RC-09 screen index

Paths relative to the RC-09 PNGs (moved out in v1.5: `/workspace/enten-docs-moved/rc-09-png/`; full-size shots in the RC-09 PNG zip).

- `rc9/`: `history`, `history-light`, `history-journal`, `history-week`, `history-tools` (drawer), `history-incognito`, `history-clear`, `foryou`, `foryou-light`, `foryou-mood`, `foryou-people`, `foryou-how`, `foryou-seadex`, palette spot checks (`history-akira-night-oled`, `history-tokyo-night`, `foryou-frieren-night`, `foryou-journey-light`), Setup (`setup`, `setup-es`, `setup-mode`, `setup-folders`, `setup-browse`, `setup-theme`, `setup-sources-feed`, `setup-sources-import`, `setup-done`)
- `rc9-manga/`: `history`, `history-journal`, `history-week`, `history-tools`, `foryou`, `foryou-dark`, `foryou-mood`
- `rc9-mobile/`: `history`, `history-manga`, `history-journal`, `history-tools`, `foryou`, `foryou-manga`, `foryou-shelf`, `setup`, `setup-theme`, `setup-sources`, `setup-done`

New states: `#/History?group=day|week&when=all|today|week|month&state=all|done|partial&tools=1&clear=1&incognito=1`, `#/ForYou?mood=quiet|edge|light&how=1`, `#/Setup?step=0…5&src=repo|feed|import|skip&test=ok|fail&restore=1`.

**History (F19 / F72) visual rules:** same language as Stats. Hero on the ink-tint surface (card + 9 % mode ink) with a 記 / 栞 watermark and the ink koi; one Mincho sentence with the count in the mode ink; the resume card is a banner photo with a white brush progress line. Day entries: date numeral 40 px Mincho (mode ink for today) + weekday kanji in a 112 px margin, a 3 px ink rule (`#enten-ink`) down the page, then one prose line (19 px Mincho) and quiet rows (44×64 cover, unit, brush progress when unfinished). Week view: cover strips on a shelf line with ×count. Controls stay in one slim sticky row (search, When, By day / By week); everything else is the right drawer. Rail ≥ 1280 px only. Phones: date inline above the day, one column.

**For you (F57) visual rules:** the hero is split: copy on the ink-tint surface (薦 watermark, koi), banner art on the right with the cover tilted 3° in front. Reasons are sentences and small chips, never scores. Each shelf has a kanji mark (縁 静/烈/笑 匠 再 待 仕) and a plain heading; cards are 2:3 covers with the reason under the title; Plan / Not interested appear on hover (always visible on touch). Phones: shelves scroll sideways with snap. A privacy line (shield icon) sits under the title. SeaDex appears only as a hero pill when enabled.

**Setup (F16) layout rules:** the pond stays full screen; header row (logo + Skip) is sticky inside a scroll container; the card (560 px max, 28 px radius) is centred when it fits and top-aligned on phones; the 17 palettes are a compact list (40 px swatch with first glyph + two mode dots, romaji + kanji), 3 columns, 2 on phones.

## RC-08 screen index

Paths relative to `design/rc-08/png/` (downscaled: desktop 960 wide, mobile 390×844, palette sheet 1024 wide). Full-size shots are in the RC-08 PNG zips.

- `rc8/`: `stats`, `stats-light`, `stats-road`, `stats-love`, `stats-shelves`, `stats-score`, `stats-milestones`, `stats-numbers`, `stats-trackers` (drawer), `stats-recap`, `calendar-timeline`, `calendar-week`, `calendar-month`, `calendar-season`, `calendar-seadex`, `calendar-light`, `series-seadex-optin`, `series-optin-card`, `series-seadex-on`, `settings-downloads`, `settings-appearance`, `mode-tide-manga`, `mode-tide-anime`, `akira-*`, `akira-night-*`, `frieren-night-*`, `journey-night-*`, `akira-tide`, `journey-night-tide`, `frieren-stats`, `journey-calendar`
- `rc8-manga/`: `stats`, `stats-road`, `stats-love`, `stats-trackers`, `calendar-timeline`, `calendar-week`, `calendar-month`, `calendar-byday`, `series`
- `rc8-mobile/`: `stats`, `stats-love`, `calendar-agenda`, `calendar-month`, `calendar-season`, `manga-agenda`, `manga-stats`, `akira-night`, `tide`
- `rc8-palettes/`: `palettes-sheet` (all 17, light | dark). The per-palette light / dark / OLED shots and the 1920 shots are only in the full-size RC-08 PNG zips.

New states: `#/Stats?src=…&diff=1&numbers=1&recap=1` (F78), `#/Calendar?view=timeline|week|month|season` (F77, default `timeline`; < 768 px shows the Agenda), `?seadex=1` (forces F73 on for previews; the real switch is `seadex.enabled`, default off), `?modefx=0..1` (freezes the mode tide). Components: `src/app/rc8/Stats8.tsx`, `rc8/Calendar8.tsx`, `rc8/ink.tsx` (brush filter, koi, watermark, stroke), `ui/ModeTide.tsx`, `rc7/bits7.tsx` (`useSeaDex`).

**Stats (F78) visual rules:** story first. One hero sentence in Shippori Mincho with the key numbers inline in the mode ink; supporting numbers as small text, never as tiles. Kanji section marks (道 好 匠 声 季 点 流 印 裏) in the mode ink. Covers carry the page (fan, road stations, collages, shelves, studio rows). Charts are ink: brush strokes (`#enten-ink` turbulence filter), ink-drop activity dots, a status "river" in tints of `--primary` (no rainbow). Milestones are hanko stamps. Raw tables only inside *Show all the numbers*. Tracker differences live in a right-side drawer.

**Calendar (F77) visual rules:** weekday kanji (月火水木金土日) head every day; the current day is tinted with the mode ink and carries the now-line. Availability chips: torrent (emerald), DDL (sky), SeaDex (amber, only when enabled), waiting (neutral). Quick actions appear on hover / focus (always visible on the Agenda). Views cross-fade with a 4 px blur (280 ms); cards share `layoutId` between views.

## Motion: mode flip "ink tide" 墨潮 (RC-08)

Replaces the RC-05 radial ink bloom. Implemented in `ui/ModeTide.tsx`.

- **What you see:** a single brush-edged wash in the **new** mode ink (88 % ink, 12 % page) sweeps across the stage (not the sidebar): **left → right into Anime** (a film pan), **right → left into Manga** (the way manga pages turn). A faint screentone rides on it. While the stage is covered, the 動 / 画 seal stamps in (scale 1.35 → 1, −3°) with two koi-ripple rings, then everything clears.
- **Timing:** 560 ms total, ease `[0.7, 0, 0.3, 1]`. The store swaps the mode at **190 ms** (`flipMode()`), when the stage is covered, so the old screen never visibly morphs into the new one; the new screen enters at 240 ms (300 ms, x ±18 px, blur 6 → 0). `--primary` and the sidebar pill morph on their own (CSS `@property`, `SPRING_BOUNCE`).
- **Performance:** the wash animates `transform: translateX()` so motion runs it on the compositor (WAAPI) while React mounts the new screen.
- **Entry points:** sidebar pill, rail button, ⌘K "Switch to …", the Series cross-link. A mode change from anywhere else (deep link, Setup, another window) still plays the tide, just without the cover delay.
- **Reduced motion** (OS or Settings → Accessibility): no tide and no delay; only the 700 ms colour cross-fade. Setting `theme.modeTransition = "fade"` does the same.
- **Screenshots:** `?modefx=0.45` freezes a frame (0 = off-screen start, 1 = gone).

## RC-07 screen index

RC-07 screen index (historic). Its PNGs are no longer in the docs package (moved out in v1.3 to stay under 25 MB); full-size shots are in the RC-07 PNG zips. RC-08 reduced PNGs live in `design/rc-08/png/` (desktop 960 wide, 96 colours; mobile 390 wide; palette sheet 1024 wide); full-size in the RC-08 PNG zips.

- `rc7/`: `stats`, `stats-anilist`, `stats-genres`, `stats-activity`, `stats-compare`, `stats-1920`, `calendar-week`, `calendar-month`, `calendar-season`, `calendar-ics`, `calendar-1920`, `planner`, `planner-recap`, `planner-1920`, `series`, `series-facts`, `series-episodes`, `series-ddl` (JKAnime direct, one download in progress), `series-filler`, `series-order`, `search-results` (SeaDex badge on the batch), `settings-appearance`, `settings-prefs`, `settings-seadex`, `map`, `frieren-light`, `frieren-dark`, `frieren-stats-dark`, `journey-light`, `journey-dark`, `journey-oled`, `journey-calendar-light`, `palettes-sheet` (13 × light / dark / OLED)
- `rc7-manga/`: `stats`, `stats-compare`, `calendar-week`, `calendar-month`, `calendar-cadence`, `planner`, `series`, `series-order`
- `rc7-mobile/`: `stats`, `calendar`, `planner`, `series`, `series-ddl`, `journey-dark`, `frieren-light`

New routes: `#/Calendar/Planner?tab=plan|recap&pick=` (F74). New states: `#/Stats?src=merged|local|anilist|mal|kitsu` (F78), `#/Calendar?view=week|month|season&list=mine|plan|all&has=1&ics=1` (F77), `#/Series/:id?src=torrent|jkanime&dl=1&order=release|chronological` (F79, F75). Components: `src/app/rc7/` (`Stats7`, `Calendar7`, `Planner`, `SeriesJuice`: `HeroFacts`, `TrackerStatus`, `SourceSwitch`, `DdlEpisodes`, `FillerBar`, `FillerBadge`, `WatchOrder`, `UpgradeHint`, `SeaDexPill`, `CountUp`).

**RC-07 motion rules:** numbers count up once when they scroll into view (1.1 s, ease-out), bars and rings grow on first view, the source switch slides a shared pill (`layoutId`), list filters cross-fade (`AnimatePresence mode="wait"`); all of it is off under reduced motion, and `?still=1` jumps to final values for screenshots.

## RC-06 screen index

Paths relative to `design/rc-06/png/` (downscaled: desktop 960×600, mobile 390×844, palette sheet 1024 wide). Full-size shots are in the RC-06 PNG zips.

- `rc6/`: `home`, `home-1280`, `home-1920`, `home-oled`, `search-plan`, `search-1920`, `search-results` (filters + direct downloads), `home-sections`, `sections-1920`, `direct`, `direct-hosts`, `direct-script`, `direct-new`, `downloads-direct`, `library-list`, `history`, `import-jkanime`, `createsource`, `settings-appearance-oled`, `settings-1280`, `settings-1920`, `frieren-light`, `frieren-dark`, `frieren-dark-oled`, `frieren-settings-light`, `map`, `palettes-sheet`
- `rc6-manga/`: `home`, `search-plan`, `search-results`, `home-sections`, `direct`, `library-list`
- `rc6-mobile/`: `search-plan`, `home-sections`, `settings-oled`, `direct`, `frieren-dark`, `frieren-light`

New routes: `#/Home/Sections` (F68), `#/Sources/Direct?tab=installed|hosts|script|new` (F64–F66). New states: Search `qual|trusted|seed|sort` (F70) and the Plan column (F67), `#/Library?view=list` (F71), History `when|state` + CSV (F72), `?oled=1` (F69).

## RC-05 screen index

Paths are relative to `design/rc-05/png/`. In this package the PNGs are downscaled (desktop 960×600, mobile 390×844, 128 colours); full-size 1440×900 / 780×1688 shots are in the RC-05 split zips. The F-number → route → screenshot → phase table is in `design/rc-05/README.md`. Every screen carries a phase tag (MVP / v1.x / Polished 1.0 / Post-MVP).

- `anime-dark/`: `calendar`, `chart-ics`, `chart`, `cleanup`, `collections`, `createsource`, `devices-engines`, `devices`, `downloads`, `following`, `foryou`, `history`, `home`, `import-choose`, `import-done`, `import-export`, `import-map`, `import-pick`, `import-preview`, `inbox`, `library`, `map`, `more-characters`, `more-episodes`, `more-groups`, `more-journal`, `more-overview`, `more-relations`, `open-in-enten`, `profiles`, `repair`, `repos-add`, `repos-audit`, `repos-index`, `repos-suwayomi`, `screenshot`, `search`, `series`, `settings-accessibility`, `settings-appearance`, `settings-backup`, `settings-bandwidth`, `settings-household`, `settings-intake`, `settings-library`, `settings-notifications`, `settings-playback`, `settings-sources`, `settings`, `setup`, `sources`, `spanish-import`, `spanish-map`, `stats-recap`, `stats`, `sync`, `tracker-choose`, `tracker-mal`, `tracker-merged`, `tracker-preview`, `travelpack`, `watch-capture`, `watch-episodes`, `watch-next`, `watch-party`, `watch-skip`, `watch-subs`
- `manga-light/`: `calendar-chart`, `cleanup`, `collections`, `createsource`, `foryou`, `home`, `import-map`, `import-preview`, `library`, `map`, `more-characters`, `more-overview`, `more-relations`, `more-volumes`, `profiles`, `reader-bookmarks`, `reader-detect`, `reader-image`, `reader-layout`, `repos-index`, `screenshot`, `series`, `settings-accessibility`, `settings-reader`, `stats`, `tracker-preview`, `travelpack`
- `mobile/`: `chart`, `devices`, `home-anime`, `home-manga`, `import-map`, `inbox`, `map`, `profiles`, `reader-tools`, `repos`, `series-more`, `settings-accessibility`, `stats`, `tracker-preview`, `watch`
- `palettes/`: `ai-dark`, `ai-light`, `jazz-dark`, `jazz-light`, `jazz-night-dark`, `jazz-night-light`, `kinzumi-dark`, `kinzumi-light`, `matcha-dark`, `matcha-light`, `palettes-sheet`, `picker`, `sakura-dark`, `sakura-light`, `shu-dark`, `shu-light`, `tokyo-dark`, `tokyo-jazz-dark`, `tokyo-jazz-light`, `tokyo-jazz-night-dark`, `tokyo-jazz-night-light`, `tokyo-light`, `tokyo-night-dark`, `tokyo-night-light`

## RC-04 screen index (history)

RC-04 PNGs are **not shipped in this package** any more (size); the HTML and the F1–F33 table remain in `design/rc-04/`. The list below is the RC-04 shot names, kept so older references still resolve — use the RC-05 shot of the same idea, or open `design/rc-04/enten-rc04.html`.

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
- Full-screen `SetupBackground` (dark pond even in light mode). Card 540 px (`max-w-135`), 28 px radius, the repo's own step pattern (no FormStepper, D-41): `AnimatePresence mode="wait"` + `SetupStepShell` height spring (stiffness 160, damping 26, mass 1.15), progress rail `h-1` (primary vs `muted-foreground/25`), Back = secondary with a caret, Continue = primary filling the row; transitions opacity + y only, no blur (D-46). Steps (v1.10): welcome → default mode → folders → look → **you** (first profile + lock) → sources (optional) → ready. Legal line about user-added sources on the sources step.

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

Customize (top right) opens edit mode: LISS Sortable handles, config gear, remove, Add a block (right sheet, grouped), Reset, Done. First-run product defaults are local blocks only; the prototype may show a source block because the demo data already has sources. Mode-specific copy only.

### Search (`#/Search`)

- `01-screens/anime-light-02-search.png`
- `01-screens/manga-dark-02-search.png`
- `02-sources/anime-dark-source-chips.png`
- `02-sources/anime-light-no-sources.png`
- Filters, source chips (past five sources, one *Sources* chip that opens a ticked list, so the hero keeps its size), merged `+N` tag. Empty-sources state explains how to add one. Get button: idle → loading → queued.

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
- Accordion groups including **Safety** (Strict / Balanced / Off). Appearance: base + OLED toggle + seventeen swatches + MiniApp preview.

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


## RC-17.1 (docs v1.14): Blur effects

- **Settings → Appearance**, under *Reduce motion*: **Blur effects** with a Segmented **Auto · On · Off** (`theme.blurEffects`, default `auto`). Copy on Linux: "Auto is off on Linux, where blur can be slow on some GPUs and WebKitGTK versions. On lets small elements soften as they appear." Plus "Off right now: fade and slide only." On Windows / macOS: "Auto is on for Windows: small elements soften as they appear (4 px). It may be slow on some Linux GPUs." On Linux the row shows the detected WebKitGTK version (e.g. "Linux · WebKitGTK 2.52") as a hint.
- **Where:** Setup step swap (card body, ≈ 474 × 344 px) and the Recap card entrance (content inside the 9 : 16 frame). 4 px, fade-out 420 ms (Setup) / 600 ms (Recap).
- **Prototype only:** a dashed *Prototype only · simulate platform* box (Windows / macOS / Linux, plus a loaded-version picker on Linux) because a browser cannot know the platform. Not in the app.
- Design: `design/rc-17.1/` (RC-17 html archived in `enten-agent-docs-v1.13.zip` and `enten-design-archive/rc-17/`).

## RC-18 (docs v1.15): Library, Following, sidebar sub-menus, kaomoji, blur strength

- **Library (F114, F115):** cover cards 2:3 with the progress bar on the bottom edge; hover / focus lifts the card 4 px (translate) and zooms the cover slightly (decorative), reveals *Next · E28* and a play button by opacity + translate; Grid / List / Compact in the repo's Segmented; collection and tag chips (horizontal scroll on phones); franchise cards span two columns with stacked covers and a chevron; one tab stop for the grid, arrows move.
- **Following (F116, F119):** next-up hero on a pre-blurred backdrop (High) with a black gradient (85 → 45 %) for contrast on every palette, mono countdown; NEW pill + dot on fresh cards; Week columns with today tinted; Month grid with covers; preview tooltip after 320 ms hover or on focus; studio / author chips.
- **Sidebar (F118):** chevron button (44 px) at the row end, sub-items h-11 with a left rule, *soon* badge in foreground text; collapsed rail → `RailFlyout` with the same items.
- **Kaomoji (F117):** face in M PLUS 1 Code, 28–36 px, muted foreground, `aria-hidden`; one line in foreground, one hint in muted; at most one action button.
- **Blur strength (F113):** Settings → Appearance, Segmented Small · Medium · High under Blur effects, NEW badge.
- **Motion:** transform + opacity; layout (FLIP) on filter changes; reduced motion = no lift / zoom / slide, crossfade only.
- Contrast: `design/rc-18/contrast-rc18.md` (17 palettes, no fails).
