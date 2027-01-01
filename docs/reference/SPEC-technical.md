# Enten: spec (MVP + polished)

*淵天 (en-ten): the deep and the sky. The mark is an ensō, a circle drawn in one brush stroke, with a vermilion point at its center: the loop of following a series, and the one new episode or chapter that just landed.*
Version 1.16 (design RC-19 covers F1–F174 except the withdrawn F63 and F91; RC-19 draws F149–F174 and screens for several approved backlog items) · Dec 13, 2026 · Owner: Yassett Jimenez

> **What changed in 1.16 (13 Dec 2026).** Design **RC-19** (`design/rc-19/`, contract `rc19-screens.md`): **F149** People pages, **F150** filled Journal, **F151** Watch Party end to end (`watch-party.md`, D-68), **F152** one unified player, **F153** reader parity + light novels, **F154–F156** Design switcher with Library and Following *New*, **F157–F158** Favorites + sync (`favorites.md`, D-67), **F159** two setup steps (D-74), **F160–F171** daily additions (Continue frames, Tonight, Previously, mark up to here, release comparison, mini-player, downloads ready-at / watchable / grouping / auto-priority, Library quick edit, recent searches, inbox, undo, drop anywhere), **F172** card styles (D-71), **F173** Settings search (D-72), **F174** Settings for all of it. Proposed migration **0007** (`schema-v10-rc19-draft.sql`): people, people_credits, people_follows, favorites, inbox columns. New settings sections `ui`, `people`, `favorites`, `home`; more keys in library, following, party, player, reader, downloads, search, storage, notifications, intake.
>
> **What changed in 1.15 (13 Dec 2026).** Design **RC-18** (`design/rc-18/`): **F113** blur strength (Small 4 / Medium 8 / High 14 px, default High, `theme.blurLevel`, D-60), **F114** Library redesign, **F115** franchise grouping, **F116** Following redesign (countdowns, new since last visit, Upcoming / Week / Month), **F117** kaomoji empty states, **F118** sidebar sub-menus, **F119** follow a studio / author (D-62; contract `library-following.md`; new settings `library.*`, `following.*`). The **approved backlog F120–F148** is phased in `ROADMAP-PHASES.md` §7 (D-63): streaming while downloading, malware hardening (D-64), formats, player extras, external players, reader auto-scroll, duplicate chapters, light novels, custom covers, Home blocks, global music strip, Journal screen, themed collections, People page, Discover, suggestions, RSS, reviews, tracker extras, Kitsu import, Kotatsu / Komikku import, LAN sync, Japanese reading aids, and last casting, volume boost and small accessibility touches. **iPhone / iPad are out of scope (D-61).**
>
> **What changed in 1.14 (12 Dec 2026).** Point update **RC-17.1** (`design/rc-17.1/`): **D-59** relaxes the no-blur rule (D-46). Blur in transitions is allowed on Windows and macOS on small elements at 2–6 px, opt-in on Linux; it is drawn as a pre-blurred copy whose opacity fades, and reduced motion turns it off. New setting **Blur effects** in Settings → Appearance (`theme.blurEffects`: auto | on | off), feature **F112**, command `platform_info`.
>
> **What changed in 1.13 (12 Dec 2026).** Design **RC-17** (`design/rc-17/`). Stats → *The road so far* becomes **F109** (hover / focus / tap lights the road to a stop with neighbours, month label, a detail chip, dimming and an ink ensō; four layouts: Road, Mountain path, Seasons ribbon, Constellation) and the recap becomes **F110**, a nine-card full-screen story at `#/Stats/recap`, with **F111** the on-device share image (Polished). Contract: `stats-road-recap.md`; IPC `stats_road`, `stats_recap`, `stats_recap_export`; settings `stats.roadVariant`, `stats.recapAutoplay`; no migration (D-58).

> **What changed in 1.12 (12 Dec 2026).** Design **RC-16** (`design/rc-16/`). **Enten is a single-user app (D-55).** Profiles are gone: no profile picker, no Profile screen, no household, no profile PINs, no `profile_id`, no migrations 0007 / 0008. F63 and F91 are withdrawn; F90 is Setup → **Lock**; F92 is lock settings plus a **Devices** group. Accessibility, download folders, Home layout and sync are **app-wide** again. The app lock is an optional 4-digit PIN (`security-lock.md`, which replaces `security-profiles.md`). **F94's port check is passive** (inbound peers seen, no outside service, D-56). **The disk reserve is configurable** (`storage.reserveGb`, default 15 GB, 5–500, D-57); `Ctrl+Alt+E` / `Ctrl+Alt+P` and D-50 (Network as the 11th Settings group) are confirmed.

> **What changed in 1.11 (12 Dec 2026).** Design **RC-15** (`design/rc-15/`). Sixteen new IDs, **F93–F108** (`polished-features.md` §2.17): VPN guard, connection check, stalled release swap, peer blocklists, tray icon, when downloads finish, OS media controls, proxy, laptop & metered, disk guard, when sharing ends, import from qBittorrent, start with the system, clipboard magnets, global shortcuts, Anime4K. New milestones **M06c** (desktop integration) and **M04b** (engine follow-up); F94/F95/F104 join M07, F108 joins M19 (`DECISIONS.md` D-50…D-53). **Kids profiles are removed** (D-48). (v1.11 made accessibility, download folders, Home layout and sync per profile (D-49); v1.12 withdrew that, D-55.) Transitions animate translate + opacity only (D-54).
>
> **What changed in 1.10 (12 Dec 2026).** Design **RC-14**: F90 Setup → You, F91 Profile screen, F92 lock and profile settings; milestone M06b; the repo at `dd1dc2f` is the source of truth (D-40…D-47).
>
> **What changed in 1.9 (9 Dec 2026).** No new IDs, no new design. **Sources and extensions revised** (`DECISIONS.md` D-30…D-39, `enten-package.md`): JavaScript / QuickJS sources are withdrawn; **F65 becomes WASM sources** (Tier 2: a wasmtime component inside a signed `.enten` package, host functions only, no WASI); **F66 resolvers** become WASM too; manifest `type: "extension"` is renamed **`wasm`** (old name accepted as an alias); a new manifest field **`kind`** (`torrent` | `ddl`); **install from a file** (pick or drag `.enten`, `.json`, `enten-sources.json` or a repo index) joins the MVP Sources work. Order: torrents first, then JKAnime-style direct downloads (v1.x Arc 4). Cloudflare / captcha sites are deferred.
>
> **What changed in 1.8 (5 Dec 2026).** Design **RC-13** (`design/rc-13/`). The **Sources page** is rebuilt in the Enten look and gains **F83–F89**: source health with a test search (F83), order, *Search asks* all-at-once or in-order and *Always ask* (F84), repositories with a look-before-you-trust step, an Available tab and Update all (F85), a per-source sheet with language, quality, groups, 18+ and a permission summary (F86), Move titles between sources (F87), export / import of the list (F88), and filter, sort, bulk select, Start here and Undo (F89). Contract: `docs/reference/sources-page.md`; storage draft `schema-v9-sources-page-draft.sql`; six new settings under `sources`; IPC additions in `ipc.md`. No new network behaviour: nothing is contacted on opening the page.

> **What changed in 1.7 (4 Dec 2026).** Design **RC-12** (`design/rc-12/`). New **F82 Download controls on the Downloads page** (extends F4 and F29): limits, *Pause all*, the schedule sentence with a quick override, *Only download while idle*, and a Download settings sheet of nine groups that edits the same settings as Settings, with Undo; queue ordering (*Up next*, drag, move to top, live *Active at once*) and per-transfer limit, priority, seed-until and file selection. Contract: `download-controls.md`. New settings keys under `downloads`, `bandwidth`, `directSources`, `storage` and `notifications`; draft tables `profile_settings`, `transfer_options`, `queue_order` in `schema-v8-download-controls-draft.sql`.
>
> **What changed in 1.6 (4 Dec 2026).** Design **RC-11** (`design/rc-11/`). **F1/F2/F67/F70 Search** redesigned: the series comes first and filters sit in a drawer (`polished-features.md` §2.12). **F33 Require lock** and **F63 Profiles** became working contracts in `security-profiles.md` (v1.12: the lock lives on in `security-lock.md`, profiles were withdrawn, D-55). New IDs **F80 Music** and **F81 Theme playlists** (`music.md`; AnimeThemes.moe opt-in metadata, no bundled media). New settings: `security.autoLock`, `security.passkey`, `music.*`. Schema draft: `schema-v7-profiles-music-draft.sql`.
>
> **What changed in 1.5 (4 Dec 2026).** No new IDs. Design **RC-10** (`design/rc-10/`): **F5 Following** as a week in ink (hero with live countdown, airing timeline, rules as sentences), **F6 Library** as a bookshelf (spines + covers, F71 list and bulk actions unchanged), **F4 Downloads** as a calm river (prose status, flowing ink bars, direct F64 transfers beside torrents), **F68** five ready-made Home section types (`tonight_30`, `followed_week`, `finale_soon`, `ready_offline`, `unread_volumes`; `home.md`) with previews and two layout presets. **F16 fix:** Continue must not depend on form submission and navigation must not depend on assigning `location.hash` (sandboxed embeddings block both; `polished-features.md` §2.11).
>
> **What changed in 1.4 (4 Dec 2026).** No new IDs. Design **RC-09** (`design/rc-09/`): **F19 History** as a journal and **F72** filters/export in one drawer, **F57 For you** as an editorial shelf with a reason on every pick, and **F16 Setup** fixed end to end with an acceptance list (`polished-features.md` §2.10; §3.5 below). Settings: `history.paused`, `history.memories`, `history.groupBy` (`settings.schema.json`).

> **What changed in 1.3 (3 Dec 2026).** No new IDs. Yassett's decisions are recorded: F73–F79 phases accepted (`ROADMAP-PHASES.md` §4.1), **F73 SeaDex opt-in / off by default**, **F76 filler data from own marks + user-added community lists**, **QuickJS approved for F65** (withdrawn in 1.9, D-30); still open: F67–F70 in the MVP. Design **RC-08** (`design/rc-08/`): Stats (F78) redesigned story-first, Calendar (F77) with Timeline / art Week / cover Month / poster Season / Agenda, the **ink-tide** mode transition, and four palettes (Frieren Night, Journey Night, Akira, Akira Night) → 17.
>
> **What changed in 1.2 (3 Dec 2026).** Seven new IDs agreed with Yassett, prototyped in **RC-07** (`design/rc-07/`): **F73** SeaDex best-release picks (badges, auto-download preference, upgrade hints; `releases.moe`), **F74** season planner (extends F28), **F75** franchise watch order (extends F54), **F76** filler/canon guide with skip-filler (extends F27; community lists only, nothing bundled), **F77** calendar week/month/season views, countdowns, group delays, `.ics`, manga chapter schedule (extends F28), **F78** stats profile merging local + AniList/MAL/Kitsu (extends F38), **F79** direct source (JKAnime example) on the Series page (extends F64–F66). Also a richer Series page, **Frieren v2** and the new **Journey 旅路** palette (17 palettes, 68 AA combinations, contrast in `design/rc-08/contrast-rc8.md`). Contracts: `polished-features.md` §2.9; data: `schema-v6-planner-stats-draft.sql`; network calls: `polished-features.md` §3.

> **What changed in 1.1 (3 Dec 2026).** Nine new features agreed with Yassett, prototyped in **RC-06** (`design/rc-06/`): **F64** DDL sources (manifest), **F65** script sources (sandboxed JS; WASM since 1.9), **F66** host resolvers — all download-first, never streaming, and Enten still ships zero sources (`sources.md`, `mihon-compat.md` §3.3, `schema-v5-sources-draft.sql`); **F67** Plan to Watch / Read on Search, **F68** Home section builder (extends F32), **F69** OLED / true black, **F70** search filters + saved searches, **F71** Library list + bulk actions, **F72** History filters + CSV export. Also the **Frieren** palette (12 palettes, 48 AA combinations, contrast in `design/rc-06/contrast-rc6.md`) and the wide-screen layout rules (`design-system.md`). Yassett's repo (HEAD `a859ba1`, 3 Dec 2026) had no new doc edits since v1.0.1 (`MERGE-NOTES.md`).

> **What changed in 1.0.2 (2 Dec 2026).** Design **RC-05** (`design/rc-05/`): a clickable screen, dialog or state for every feature F1–F63, with phase tags (MVP / v1.x / Polished 1.0 / Post-MVP), Yassett's eleven palettes, PascalCase hash routes (`#/Home`, `#/Import`, `#/Calendar`, …), and the animated 淵天 icon. The F1–F63 coverage table is in `design/rc-05/README.md`. RC-04 is kept as HTML + README only.
> **What changed in 1.0.1 (2 Dec 2026).** Merged Yassett's own edits to the repo docs (`MERGE-NOTES.md`): **eleven palettes** (44 designed combinations), **PascalCase app routes** (the prototype keeps lowercase hashes), **runtime-checked sqlx** (no `.sqlx/` cache), **CI deferred until after the MVP**, and the `schema-v1/v2/v3` fixes (path collation, per-mode MAL/Kitsu ids, revive/replace triggers, index changes).
>
> **What changed in 1.0 (2 Dec 2026).** Yassett approved **every** feature idea for the polished version of Enten. They are now in the spec: **F35–F63** (22 new features and the numbering of five existing v1.x items) plus **nine extensions to existing features** (F3, F7, F8, F10, F14, F25, F27, F28, F29). The **MVP grows by only three small items**: open-in-Enten and the drop folder (inside F3), **F35 tracker list import**, and the **F36 accessibility slice**. Everything else sits in v1.x or *Polished 1.0*. The contracts (value, acceptance, data, external APIs with their terms and limits, privacy, effort, phase) are in **`docs/reference/polished-features.md`**, the draft schema in `schema-v4-polished-draft.sql`, the settings keys in `settings.schema.json`, and the phase order and dependency map in `docs/human/ROADMAP-PHASES.md`. Agents must not build F37+ during the MVP milestones.
>
> **What changed in 0.9 (2 Dec 2026).** **F34 Mihon compatibility.** Enten does not run Mihon APKs. It does share Mihon's source-ID formula, import and export `.tachibk` backups (and Aniyomi anime backups) with automatic source mapping, use a Keiyoushi-style `index.pb` as the remote extension catalogue (entries may point at Enten packages so one index can serve both apps), and match tracker IDs so AniList / MAL / Kitsu stay in sync. A Suwayomi-Server bridge is documented as post-MVP, manga only. Agents follow `docs/reference/mihon-compat.md`.
>
> **What changed in 0.8 (29 Nov 2026).** Design RC-04: every F-entry has a working screen, dialog or state in the prototype (`design/rc-04/`). New **F33 Security & privacy** (app lock, session incognito, secure screen, hide 18+) with its own Settings group and `settings.schema.json` keys. §14 now lists 18 groups.
>
> **What changed in 0.7 (27 Nov 2026).** Configurable Home (F32) and local-first sources. The clickable prototype is RC-03.1 (same visual language as RC-03, with a block-based Home and edit mode).
> - **F31 Safety Check:** pre-download file-list inspection (librqbit metadata-only), quarantine folder, magic-byte type check, OS scanner hand-off on desktop (Windows Defender `MpCmdRun -Scan -ScanType 3 -File`; macOS `com.apple.quarantine`). Default policy Balanced. Agents follow `docs/reference/safety.md`.
> - **F32 Configurable Home:** per-mode block layouts, edit mode, SQLite `home_blocks` / `home_cache`. Agents follow `docs/reference/home.md`. Local source import is a first-class MVP path (`sources.md`).
> - **Sources:** `sources.mode` may be `both`. RSS adapter mappings for `nyaa:*` are normative (Yes/No booleans; synthesize `magnet:?xt=urn:btih:{infohash}` when needed). Capability `remake` is recognized; auto-download skips remakes unless overridden.
> - **Extensions:** no bundled sources. MVP path is a local manifest file or a local folder repo, with optional unsigned confirm and dev hot reload. Signed community repos remain the later ecosystem shape. A Nyaa-shaped manifest may exist as a local personal example only; do not publish or bundle it. Narrative: `docs/human/EXTENSIONS.md`.
> - Schema files in this package: `docs/reference/schema-v1.sql`, `schema-v2-safety.sql`, `schema-v3-home.sql`.
>
> **What changed in 0.6.** Docs only; the RC-03 prototype is the current design and is unchanged. v0.5 is kept as `SPEC-v0.5.md`.
> - **Contradictions fixed:** Out of scope no longer lists tracker sync (it is §12); the F-list covers Sources, Sync, Setup, the collapsible sidebar and the five palettes; Settings (§14) and Notifications (§13) point at the Sources and Sync screens; flows (§4) are renumbered; the library db split in §10 is replaced by the single local database.
> - **17 new F-entries** with acceptance criteria (F14–F30):
>   - backup & restore
>   - History
>   - watch progress per player and platform (§5.1)
>   - storage management
>   - self-update + logs
>   - English and Spanish languages
>   - Android platform specifics
>   - per-series release preferences + auto-upgrade
>   - smart Up Next
>   - filler/recap markers (flagged as needing a data source)
>   - seasonal calendar
>   - bandwidth schedules
>   - per-series incognito
> - **New sections:**
>   - §17 Data & storage (local-first: per-OS layout, SQLite/sqlx, first-draft schema, backup format)
>   - §18 Writing a source (manifest types including the new `html` type, the published JSON Schema in `schema/`, the `enten-source` CLI, the repo template and CI, and a WASM ABI sketch)
>   - §19 Roadmap
> - **Milestones** re-planned (§21).

> **What changed in 0.5 (RC-03).** RC-01 and RC-02 are frozen. RC-03 adds:
> - **User-managed sources.** Enten ships with no built-in sources; you add extension repositories or RSS/Torznab feeds, Mihon-style (§6), with a manifest format, aggregation rules and health checks.
> - A **collapsible sidebar** (an icon rail with tooltips, Ctrl/⌘+B, and auto-collapse in the Reader; §3.2).
> - A **Sync screen** for AniList / MyAnimeList / Kitsu tracking, with conflicts and a tracking chip on series pages (§12).
> - Sources and Sync live in a small **Connections** group under the five main items (§3.2).
>
> Search now shows which source each release came from and merges duplicates. The Setup sources step is optional and source-neutral.

> **What changed in 0.4 (RC-02).** RC-01 (0.3) is frozen. RC-02 keeps the mode concept and the LISS component set, and adds: a **theme engine** (Light / Dark / System × five Japanese palettes, §16.1); **themed backgrounds** that take their colours from each series' key art (§16.3); a rebuilt **Discover** with a rotating full-bleed spotlight; a **Series page** rebuilt as the showpiece, with separate anime and manga layouts (§3.4); a **setup flow** over a swappable `SetupBackground` slot (§3.5); and richer motion (§16.4). Following gets a week strip and Search gets genre tiles.
>
> **What changed in 0.3.** Anime and manga are no longer mixed on any screen. They are two **modes** behind one switch, and every screen, list, library folder and rule set belongs to the current mode. The shell is calmer: a slim sidebar (desktop) or a bottom tab bar (mobile) with five places, one primary action per screen, and motion built from the LISS animated component set. The v2 "manga-page panels everywhere" look is gone; the Japanese touch is now an accent (ensō mark, washi/sumi palette, Mincho titles, a hanko seal), not the layout.

## 1. Product goal

One app that **finds, downloads, organizes and opens anime and manga** from public torrent indexes. It should feel like a well-printed manga volume and a classic Japanese publication (ink on paper, framed panels, seals), not a streaming-site or music-player clone. You follow a series once; new episodes and chapters land in a tidy library, ready to watch or read.

The app is **source-agnostic** and ships **with no sources at all**: users add their own extension repositories or RSS/Torznab feeds (§6). Enten hosts and bundles no content and runs **no server**: everything is stored on the user's disk (§17). Users are responsible for the sources they add, what they download and complying with local law. Say this in onboarding, on the Sources screen and in the Add source dialog.

**Success for the MVP:** a new user can follow one anime and one manga in under 2 minutes, and the next release downloads, gets filed and is playable or readable with no further input.

## 2. Platforms

| Platform | Stack | MVP? | Notes |
|---|---|---|---|
| macOS, Windows, Linux | Tauri 2 (React + TS UI, Rust core, librqbit) | **Yes** | Primary target. Video plays in the system default player (mpv/VLC/IINA) via "Open". |
| Android | Tauri 2 mobile | **Yes** (after desktop beta) | Foreground service for active transfers. |
| iOS / iPadOS | n/a | **Out of scope (D-61)** | Enten is not meant for iPhone / iPad (Yassett, t98u). The old notes in §15 stay as background only. |

Shared Rust crate `core/` (sources, parser, engine, library, rules) used by every platform. The UI is one React codebase with desktop and mobile layouts.

## 3. Modes, navigation and screens

### 3.1 The mode switch (anime ⇄ manga)
- **Two apps in one.** `mode ∈ {anime, manga}` is global state. Home, Search, Library, Downloads and Following only show items of the current mode; Settings shows the current mode's download folder and its Playback (anime) or Reader (manga) group. Libraries, folders, queues, rules and "continue" are separate per mode. Nothing on any screen mixes the two.
- **Where it lives.** At the top of the sidebar on desktop, centred in the top bar on mobile, in the ⌘K palette ("Switch to manga" / "Switch to anime"), and in Settings → "Open Enten in: Last used / Anime / Manga".
- **Memory.** The last mode is persisted (`localStorage["enten-rc03-prefs"]` in the prototype; app settings in the product) and restored before first paint, so the app reopens in the mode you left it.
- **Words follow the mode.** Episode/Batch ↔ Chapter/Volume, Watch/Resume ↔ Read, "New episodes this week" ↔ "New chapters this week", "Watching" ↔ "Reading", Play opens the system player ↔ Read opens the built-in reader.
- **Colour follows the mode.** Each palette defines a *pair* of inks, one for anime and one for manga (§16.1). The mode decides which one becomes `--primary`. Every primary button, progress bar, badge, focus ring and the ensō dot inherits it, so the whole UI re-inks during a switch. In the default 朱 Shu palette: anime is vermilion `#B8361E` (dark `#E9664B`) and manga is indigo `#2D4F86` (dark `#8FABE2`).

### 3.2 Navigation map
```
First run: Splash ─▶ Setup (6 steps) ─Open Enten─▶ Home            Later runs: Splash ─auto (3.4 s)─▶ Home
Sidebar / bottom tabs (5):  Home · Search · Library · Downloads · Following           + Mode switch, Settings (gear), Theme, ⌘K
Sidebar "Connections" (2):  Sources 源 · Sync 同期    (mobile: Settings → Sources & sync, and ⌘K)
Home ─cover / hero─▶ Series ─Watch (anime)─▶ Player launch dialog (opens mpv/VLC)
                                 └Read (manga)──▶ Reader (paged ⇄ webtoon) ─Back─▶ previous screen
Search ─series match─▶ Series        Search ─Get─▶ (queued) → Downloads
Library ─cover─▶ Series   Library ─Ch N (manga)─▶ Reader   Library ─History tab─▶ History (F19)
Home ─Season block or tab─▶ Seasonal calendar ─Follow─▶ rule (F28)
Downloads ─Add magnet─▶ dialog       Following ─row─▶ Rule dialog ─Save─▶ Following
Sources ─row─▶ detail sheet   Sources ─Add source─▶ dialog (Test → Add)   Sources ─Browse─▶ repos + plugins
Sync ─Connect─▶ system browser OAuth   Sync ─Conflicts─▶ keep local / keep remote   Series ─tracking chip─▶ popover
Settings: Accordion (General · <Mode> downloads · Playback|Reader · Sources & sync (links) · About)
```

**Nav decision (RC-03).** The five main places stay exactly as they were: they are the daily loop, and the mobile tab bar has room for five. Sources and Sync are things you set up once and check now and then, so they live in a quiet **Connections** group under the main five on desktop. It has a small uppercase label (a hairline in the collapsed rail) and slightly smaller items. Each carries a status badge only when something needs you: a red dot when an enabled source is failing, and an amber count of open sync conflicts. On mobile they are not tabs. They are reached from Settings → "Sources & sync" and from ⌘K ("Sources", "Add a source", "Sync & tracking"). Making them separate top-level tabs would push the bottom bar to seven; tucking them only into Settings would hide the failing/conflict signals on desktop.

**Collapsible sidebar (RC-03).**
- **Widths:** 248 px expanded and 76 px collapsed (an icon rail). The width animates with a spring (stiffness 320, damping 34) and the main column reflows with it; under reduced motion the change is instant.
- **Collapsed rail:**
  - the ensō only (the wordmark fades out)
  - the mode switch becomes a compact round toggle (動 / 画) with a tooltip
  - nav items show icons with LISS `Tooltip` labels and shortcut hints, and badges shrink to dots
  - the transfer readout becomes a **mini progress ring** with a tooltip ("18.2 MB/s · 2 downloads")
  - settings, theme and ⌘K stack vertically
- **Toggle:** a sidebar button next to the logo (the icon rotates), **Ctrl/⌘+B** (ignored while typing), and ⌘K → "Collapse/Expand sidebar".
- **Persistence:** `prefs.sidebar = "expanded" | "collapsed"`.
- **Reader:** always shows the collapsed rail without changing the saved preference, so the page gets the room and leaving the Reader restores your choice.
- **Deep link:** `?sidebar=collapsed`.
Desktop (1440×900): 248 px sidebar, collapsible to a 76 px rail (logo, mode switch, 5 nav items, Connections group, live transfer readout, gear/theme/⌘K). Mobile (390×844): top bar (ensō, mode switch, gear) + 5-item bottom tab bar. Reader and Splash are full-screen with no shell.

### 3.3 Screens (prototype, `png/`)
RC-03 files (new screens only): `png/sources|sync|tracking|sidebar|search/<mode>-<theme>-NN-<state>.png`, `png/setup/setup-<theme>-sources-NN-<state>.png`, `png/palettes/<palette>-<theme>-<mode>-<screen>.png`, `png/mobile/*.png`. RC-02 files (unchanged screens, in the RC-02 package): `png/desktop/<mode>-<theme>-NN-<screen>.png` (1440×900, all in 朱 Shu); `png/palettes/<palette>-<theme>-<mode>-<screen>.png` (the other four palettes, both bases); `png/setup/setup-<theme>-step<N>.png`; `png/mobile/<mode>-<theme>-<screen>.png` (390×844 @2×, mixed palettes).

| # | Screen | One primary action | Anime | Manga |
|---|---|---|---|---|
| S0–S5 | Setup | Continue / Open Enten | welcome · default mode · folders · look · sources · done, over the koi-pond background | same |
| 00 | Splash | (auto-advance) | ink smoke, ensō drawn in one stroke, ENTEN letter-spacing reveal | same |
| 01 | Home | Resume / Read the spotlight; Customize | Per-mode configurable board (F32). Default local blocks: rotating spotlight, Continue, New from Following, Recently downloaded, Airing today. A source-latest block is offered after the user adds a source. | Same idea, reading copy |
| 02 | Search | Get a release | all enabled anime sources in parallel, merged by infohash, source chips; All / Episodes / Batches | enabled manga sources; All / Chapters / Volumes |
| 03 | Series | Watch E n / Read Ch n | Episodes · Batches tabs | Chapters · Volumes tabs |
| 04 | Downloads | Add magnet | anime queue only | manga queue only |
| 05 | Library | open a series | cover grid (Watching · Finished · Up next) | shelf list with "Ch n" quick-read (Reading · Finished · Up next) |
| 06 | Following | Follow a series | week strip (月–日) + rules: quality, group, auto-download | rules: scanlator/digital, auto-download |
| 07 | Settings | (none; settings save live) | Appearance (base + palette, live preview) + Playback group | Appearance + Reader group |
| 08 | Rule dialog | Save rule | | |
| 09 | Add magnet dialog | Add to queue | | |
| 10–11 | Reader | turn page | n/a (anime opens the system player) | paged RTL spread / webtoon scroll |
| 12 | Player launch | (auto) | "Opening in mpv…" → "Playing" | n/a |
| 13 | Command palette | jump | nav, switch mode, series of the current mode, theme, Connections, sidebar | same |
| 14 | **Sources** (RC-03) | Add source | installed (sortable) · browse repos · add dialog · detail sheet · empty | same, manga sources |
| 15 | **Sync** (RC-03) | Connect / Sync now | accounts · mapping · behaviour · activity · conflicts | same |
| 16 | **Tracking popover** (RC-03) | Save | Series chip → status/progress/score | same, chapters |

The prototype runs from `prototype-build/single/index.html` (one file, works from `file://`). Deep links (hash router): `#/setup?step=3&idle=2500`, `#/discover?mode=manga&theme=dark&palette=ai&still=1`, `#/search?q=frieren`, `#/series/frieren`, `#/read/dandadan_m?layout=webtoon`, `#/following?rule=1`, `#/downloads?magnet=1`, `#/splash?hold=1`.

### 3.4 Series page (the showpiece)
One page, two layouts. Both share: the ambient backdrop at **hero** strength (§16.3); scroll-linked header (art moves at 0.4× scroll and scales 1→1.08 while fading, title block lifts and fades; after 430 px a compact sticky bar slides in with the title and the primary action); EN + JP titles; studio or author; season/year; status pill; score; genre chips; a synopsis that opens from 80 px with a masked fade ("Read more" / "Show less"); **Watch / Resume / Read** + **Follow** (LISS `Button` + `ActionSwapText`); a next-release **countdown** (rolling digits d·h·m·s with auto-download state); **release options** (LISS `Tabs` quality filter → rows with group, verified badge, tags, size, seeder meter, age, and a stateful **Get** button idle → loading → queued); an info list; a **characters** strip (LISS `Avatar` with initials on a gradient from the series palette plus a drawn silhouette, no character art); **related** series from the same mode (cover grid with tilt).

| | Anime | Manga |
|---|---|---|
| Header | Full-bleed key art revealed with LISS `GridReveal` (mosaic → photo), parallax; cover lands at 196 px via the shared `layoutId` morph | Screentone field; vertical 縦書き JP title with its own parallax; the cover becomes a **book** (spine crease, page block, tilt + glare), the morph target |
| Unit list | **Episodes** grid: 16:9 stills cut from the key art, state badges (watched, now, on disk, downloading, available, soon), progress, hover play; selecting one retargets the release picker | **Chapters**: editorial rows with big numerals and state |
| Second tab | **Batches** cards (BD/web, size, seeders) | **Volumes** shelf: spines tinted from the art palette that pull out on hover |
| Aside (sticky, 340 px) | Release options · Info | Countdown · Release options · Info |

### 3.5 Setup (first run)
Route `#/Setup`. Shown once (`setupDone` in prefs) after the splash, skippable, and always reachable at `#/Setup`.
- **Background:** the `SetupBackground` slot (below), full screen, always a dark night pond, in light mode too. Only the centre card follows the chosen theme and palette, so the pond keeps its contrast and the card shows the "look" step's choice live. A radial dark well sits behind the card so text stays AA over moving koi.
- **Card:** 540 px, `bg-card`, 28 px radius, the repo's own step pattern, not LISS `FormStepper` (D-41, v1.10): `AnimatePresence` + `SetupStepShell` height spring + `SetupProgress` rail; Continue / Back / **Open Enten**; opacity + transform only, no blur (D-46).
- **Steps:** 1 ようこそ welcome (ensō draws) → 2 default mode (two cards inked with each mode's colour, 動 / 画 watermarks) → 3 download folders (one per mode) → 4 look: Light / Dark / System + the 17 palettes, applied to the whole app live → 5 sources (optional): add a repository, paste a feed with a live test, or skip (§6.6) → 6 done: summary, then Home.
- **RC-10 rule (F16):** step actions are plain buttons calling the stepper's `goForward()` (never `type="submit"`/`onSubmit`), Enter in a field presses the same button; it must work inside `<iframe sandbox="allow-scripts">` and `about:srcdoc` (scripted in `setup-check.mjs`).
- **RC-09 behaviour (acceptance, F16):** welcome has **EN / ES** (switches every string, the step buttons and `<html lang>` live; saved to `locale`); **Skip setup** sits in its own sticky header row (never under the card layer); the stage is a scroll container (card centred when it fits, top-aligned on phones), so no step can push *Continue* off screen; **Browse** = Tauri `dialog.open({ directory: true })`; empty folder → inline hint, default on finish; sources step = repository · feed (Test) · **Import from Mihon or Aniyomi** (`.tachibk`, F34/F35) · skip; the current step lives in `#/Setup?step=n` and the in-progress choices in a session draft (cleared on finish), so Back / Next / reload keep them; the summary lists language, mode, theme + palette, both folders, sources; *Open Enten*, *Skip* and *Restore* all land on Home with the choices applied. The palette step is a compact 3-column list (2 on phones) with full names.
- **Slot API** (`src/app/setup/SetupBackground.tsx`):
```ts
export type SetupBackgroundProps = {
  className?: string;
  idleDelayMs?: number;        // pointer-idle time before ambient life returns (default 8000)
  paused?: boolean;            // stop the loop (tab hidden, dialog open…)
  reducedMotion?: boolean;     // render a single still frame
  density?: "small" | "medium" | "full";
  safeArea?: { x: number; y: number; w: number; h: number }; // card rect; keep busy detail out of it
};
<SetupBackground component={YourKoiPond} idleDelayMs={8000} />   // default: KoiPondPlaceholder
```
- **`KoiPondPlaceholder`** (clearly labelled placeholder for Yassett's component): canvas 2D, 11 px cell grid. The scene is drawn at one pixel per cell, then each lit cell becomes a tinted square with an ASCII/katakana glyph, over a faint grid on black. Three koi swim clockwise around the centre: orange-red `#E53935`, white Tancho with a red crown, charcoal. Lily pads `#2E7D32` carry pink `#EC407A`, violet and white/yellow lotuses; reeds and water shimmer. **Frogs:** after `idleDelayMs` of no pointer movement they hop in one by one, sit, blink, croak with a throat puff and hop between pads; any pointer move makes them hop off and fade. 30 fps cap, DPR-aware (≤ 2×), pauses while the tab is hidden; a still frame under reduced motion. The debug overlays in the reference video are not reproduced.

## 4. Core user flows

1. **First run.** Splash → Setup: default mode → anime and manga folders → look (base + palette) → sources (add a repository, paste a feed, or skip) → land on Home. Sources and trackers can be added any time from the Connections group (§3.2).
2. **Add a source.** Sources → Add source → paste an RSS or Torznab URL (+ API key) → Test → Add. Or Browse → add a repo → Install a plugin. Drag to set priority (§6).
3. **Find and grab once.** Search (`02-search`) in the current mode → filter, optionally by source chip → select a result → read the details → Download. It shows up in Downloads, then in Library.
4. **Follow a series.** From a search match, the series page or the seasonal calendar, choose Follow. A rule is created from global defaults and the series' release preferences (F25), and a dry run shows what it would grab.
5. **Auto-download.** The poller checks auto-download sources → the parser normalizes releases → rules match → the engine downloads within the bandwidth schedule (F29) → the file is renamed and moved → a notification fires → "New from Following" and Up Next update (F26). A better release (v2, BD) can replace the file inside the upgrade window (F25).
6. **Watch.** From Up Next or the episode list, "Play" opens the user's player. Enten follows playback through the player's control channel (F20), marks the episode watched past the threshold, writes history (F19) and, unless the series is incognito (F30), queues tracker updates.
7. **Read.** From Up Next or the chapter list, open the built-in reader (`10`/`11`). Progress saves per page; passing the threshold marks the chapter read and queues tracker updates.
8. **Track.** Sync → Connect AniList, MAL or Kitsu (system browser) → map anime and manga to services → progress updates after the threshold. Conflicts wait in Sync → Conflicts (§12).
9. **Manage transfers.** Downloads (`04-downloads`): pause/resume, remove (with or without files), select files, watch the piece map.
10. **Back up and restore.** Settings → Backup → Export creates a `.enten-backup` file. On a new machine, Setup → "Restore from backup", or Settings → Backup → Import. Secrets are not in the file, so trackers and Torznab keys ask to reconnect (F18). A Mihon or Aniyomi `.tachibk` is imported through the same screen (F34), with automatic source mapping.

## 5. Feature list

### MVP: must have (F1–F36)
| # | Feature | Acceptance criteria |
|---|---|---|
| F1 | **Search** (anime + manga) | Query returns parsed results from enabled sources in < 2 s (p50, warm). The current mode picks the source categories (no per-screen toggle). Filters: resolution, group, subtitle language, trusted only, episodes/batches, sort (seeders, size, date). Each row shows group, parsed episode/chapter/volume range, quality tags, size, seeders/leechers, age. Selecting a row shows the raw name, parsed fields, info hash, file list and save path. |
| F2 | **Series matching** | Every result is matched to an AniList entry with a confidence score. Matches ≥ 0.85 auto-link; lower ones say they are a guess and offer *Pick series*. Under the match, Search shows every other series with that name (seasons, films, specials); a cover opens its page. The user can override, and the override persists per normalized title. |
| F3 | **Download engine** | See §8. Add a magnet or a .torrent from search, a paste or a file drop.  **Open-in-Enten + drop folder (MVP, S):** opt-in `magnet:` and `.torrent` handlers (desktop, and Android share), a watched drop folder with an Inbox, and the Add sheet shows the Safety Check before anything starts (`polished-features.md` F3). |
| F4 | **Downloads screen** | Tabs: All / Downloading / Queued / Paused / Seeding / Completed. Each row: progress, done/total, down/up, peers/seeds, ETA, controls. Global stats with a 60 s speed sparkline. Detail panel: files (with checkboxes), piece map, peers, trackers. Updates ≥ 1×/s without jank. |
| F5 | **Following + rules** | See §9. Per-series enable toggle, next-release ETA, dry run, Run now. |
| F6 | **Library** | One library per mode, separate folders (anime: cover grid; manga: shelf list); tabs Watching/Reading · Finished · Up next; filters (unwatched/unread, downloaded, completed); sort; per-item progress. Scans the folders on launch and on file-system change (debounced 2 s). Files added by hand are picked up and matched. |
| F7 | **Series detail** | Anime: an episode list with states *watched / in progress / on disk / downloading / available / missing*, the best available release per missing episode, and "Get missing". Manga: chapters grouped as "not yet in a volume" plus volumes, with states *read / reading / new / on disk / available*. Both show the rule summary, folder, synopsis and the linked adaptation or source work.  *Polished 1.0:* manga **volume covers** extracted locally from the archive (F7 volume view). |
| F8 | **Manga reader** | See §11.  *Polished 1.0:* mode and direction remembered per series and auto-detected (F8 reader modes); image tools are F49, bookmarks F50. |
| F9 | **Home art direction** | The visual language of Home: a hero spotlight (often the current "Continue" item), New from Following (last 48 h, live download state), this-week schedule (AniList `airingSchedule` for anime, estimated cadence for manga), and optional seasonal strip. The *arrangement* of these as user-editable blocks is F32. |
| F10 | **Notifications** | See §13.  *Polished 1.0:* optional phone push through the user's own ntfy (F10 phone push); new-season and movie alerts are F48. |
| F11 | **Settings** | See §14. |
| F12 | **Theming + mode** | Light / Dark / System × the seventeen palettes (朱 Shu, 藍 Ai, 抹茶 Matcha, 桜 Sakura, 金墨 Kinzumi, Jazz, Jazz Night, Tokyo, Tokyo Jazz, Tokyo Night, Tokyo Jazz Night, 葬送 Frieren, 夜葬送 Frieren Night, 旅路 Journey, 夜旅路 Journey Night, アキラ Akira, 夜アキラ Akira Night), each with an anime and a manga ink (§16.1), plus OLED (F69). All 68 base × palette × mode combinations pass WCAG AA (checked in CI). Changes apply live, with no reload, and persist before first paint. The anime/manga mode switch re-inks the accent and swaps all content (§3.1). |
| F13 | **Keyboard** (desktop) | ⌘/Ctrl-K command bar (search titles, jump to series, actions, Connections, sidebar). J/K moves through lists, Enter opens, Space pauses/resumes a download, Esc closes, ⌘/Ctrl-B toggles the sidebar. Reader: ←/→, J/K, N for next chapter, F for fullscreen. |
| F14 | **Sources** (§6, §18, F34) | Enten ships with zero sources. The user can add a repository URL (remote catalogues use a Keiyoushi-style `index.pb` / `index.json`; local folders still use `index.min.json`), install, update and uninstall plugins, or add an RSS/Torznab feed that only saves after a passing Test. Per mode: drag to set priority, toggle, a detail sheet with trusted-only / min seeders / auto-download. Health refreshes every 15 min. Search fans out in parallel and merges by infohash (§6.5). NSFW plugins stay hidden until the user opts in. An unsigned repo needs an explicit confirm.  *Polished 1.0:* a per-source **permission audit** log and an Activity tab (F14 permission audit); the Create Source builder is F58. |
| F15 | **Sync / tracking** (§12, F34) | Connect AniList, MAL and Kitsu via the system browser, with tokens in the keychain. Mihon/Aniyomi tracker ids (1=MAL, 2=AniList, 3=Kitsu) and `mediaId` values imported from a `.tachibk` attach to the same remote rows. Per-mode mapping, a primary tracker, a 70/80/90 % threshold, two-way or push-only, private mode. Writes are queued offline and retried. Conflicts follow §12.5 and are resolvable in one click. The series-page tracking chip edits status, progress and score. Disconnecting deletes the tokens and keeps local data. |
| F16 | **Setup (first run)** (§3.5) | Six steps, each skippable as a whole. It works fully offline, and the sources step is optional. "Restore from backup" is offered on the welcome step. "Run setup again" (Settings → General) re-runs it without touching the library, rules or sources unless the user changes them. |
| F17 | **Collapsible sidebar** (§3.2) | 248 ↔ 76 px with a spring (instant under reduced motion). Toggle with the button, ⌘/Ctrl-B or ⌘K. The state persists. The rail shows tooltips with shortcuts, the compact mode toggle, the mini transfer ring and badges as dots. The Reader always uses the rail without changing the saved preference. |
| F18 | **Backup & restore** (§17.5) | Export writes a `.enten-backup` (zip: `enten.db` snapshot via `VACUUM INTO`, `settings.json`, `manifest.json` with app/schema version and a sha256 per entry). It contains **no secrets** (tokens, API keys, signing keys) and no media. Import validates the checksums and the schema version, migrates older backups forward, shows a summary (series, rules, sources, history counts) before replacing anything, and keeps the previous db as `enten.db.pre-restore` until the next launch. Auto-backup: off / daily / weekly (default weekly), to a user-picked folder, keeping the last N (default 5). A restore on a new machine asks to re-enter tracker logins and Torznab keys. **Mihon / Aniyomi `.tachibk` import and export are F34**, a separate path next to this one (not a zip, no Enten checksum manifest). Acceptance: export → wipe app data → import restores identical library, progress, history, rules, sources and settings. |
| F19 | **History** | A new screen (sidebar: under Library as a tab, and in ⌘K "History"). It shows a reverse-chronological list per mode of watched episodes and read chapters with time, progress and device, grouped by day. Actions: resume, remove one entry, clear a range, and pause history. Incognito series (F30) never appear. Kept for 365 days by default (configurable / forever). Acceptance: finishing an episode adds exactly one entry; rewatching adds a new entry and increments the rewatch count. **RC-09 presentation:** a journal (hero sentence for the week + resume card for the latest unfinished entry, one "this time last year" memory, day entries with a prose line and rows, or week cover strips; ink month rail on wide screens); filters / pause / memories / CSV / clear in one drawer (F72). Contract: `polished-features.md` §2.10. Settings `history.paused`, `history.memories`, `history.groupBy`. |
| F20 | **Anime watch progress** (§5.1) | Per player and platform, Enten launches the player and follows playback through a real control channel where one exists. Otherwise it falls back to a timed prompt. Progress is saved at ≥ 5 s granularity; "watched" fires at the threshold (default 85 %, or at the start of the ending when chapters say so). Resume opens at the saved position. Acceptance: with mpv, VLC and MPC-HC on Windows, and mpv on Linux/macOS, closing the player at 90 % marks the episode watched without any prompt. |
| F21 | **Storage management** | Per-series and per-mode disk usage (Settings → Storage and a series-page footer), sorted by size. Rules: auto-delete *N days after watched/read* (off / 1 / 7 / 30), *keep last N unwatched*, *never delete favourites*, and seeding finishes first (honours ratio/hours) unless the disk is low. Deleting goes to the OS trash where available. A "free up space" assistant suggests watched, superseded (F25) and duplicate files with their sizes. Acceptance: nothing is deleted without either an enabled rule or a confirm, and every deletion is logged in History → Storage. |
| F22 | **App self-update + logs** | Desktop: the Tauri updater plugin with signed update bundles (Tauri signing key; the public key is pinned in the app). Stable and beta channels; check on launch plus every 24 h; "Restart to update" with release notes. It never auto-installs during active downloads. Android: update notice only (store or sideload). **Logs:** rotating files (10 × 5 MB) with levels; crash reports are captured locally (panic hook + JS error boundary) and **never sent automatically**. Settings → Advanced → "Export logs" builds a zip with tokens, API keys, file paths under the user's home and search queries redacted. |
| F23 | **Languages (i18n)** | English and Spanish at launch. All UI strings use ICU MessageFormat (plurals, select for mode words such as episode/chapter, gender-neutral). Catalogs live in `locales/{en,es}.json`. Dates, numbers and sizes are localized via `Intl`. The language follows the OS, with an override in Settings → General. Acceptance: no hard-coded UI strings (a lint rule); pseudo-locale QA shows no clipped labels on every screen; native titles and romaji remain untranslated. |
| F24 | **Android platform** (§15, §17.2) | Media goes to a folder picked through the Storage Access Framework (persisted URI permission). Downloads write to app-specific storage and move into the SAF tree on completion. Active transfers run in a `dataSync` foreground service with a progress notification. Android 15's ~6 h/24 h `dataSync` limit is handled via `onTimeout` → checkpoint → resume through WorkManager when allowed. Rule polling uses WorkManager (≥ 15 min). Options: Wi-Fi only, charging only. POST_NOTIFICATIONS is requested on Android 13+. Acceptance: a 20 GB batch completes across several FGS windows without corruption or duplicate pieces. |
| F25 | **Release preferences + auto-upgrade** | Each series can override the global preferences: group order, resolution, codec, audio (dual-audio on/off), subtitle language, batch policy. **Auto-upgrade:** a `v2` from the same group, a higher-preference group, or a BD release (configurable "upgrade to BD when it appears") replaces the existing file within the window (default 6 h for v2 / group; BD: up to 180 days after the finale). The old file goes to trash after the new one verifies. Upgrades never repeat for the same unit + quality tier. Acceptance: a v2 arriving 2 h later replaces v1 once; the history and progress of that episode are kept.  *Polished 1.0:* a **group-trust suggestion** computed from the user's own history, suggestion only (F25 group trust). |
| F26 | **Smart Up Next** | Per mode: the next unwatched/unread unit for each in-progress series, ordered by recency of activity with followed-and-new first. "Ready" (on disk), "downloading" and "not yet out" states. Finished-and-idle series fall off after 30 days. It skips units marked filler/recap if the user enabled skipping (F27). It lives on Home (the Continue block) and in the tray/menu-bar menu. Acceptance: finishing E27 when E28 is on disk puts E28 first within 1 s. |
| F27 | **Filler / recap markers** — *needs a data source* | AniList and the trackers do **not** expose per-episode filler or recap flags, so Enten does not invent an API. Markers come from (a) the user (mark an episode filler / recap / mixed), or (b) an **optional community list** the user adds by URL, with the same trust model as source repos (signed JSON, `{anilistId: {filler:[…], recap:[…], mixed:[…]}}`), shown with its provenance. Recap heuristics from release names (e.g. "Recap", 総集編) can only *suggest*, never set. With no data, no markers are shown. Options: hide or skip filler in Up Next, and dim it in the episode grid.  *Polished 1.0:* a **Filler guide** strip and **canon-only mode** (F27 filler guide), still without any invented data source. |
| F28 | **Seasonal calendar** | A Home block, tab or page per season (Winter/Spring/Summer/Fall) built from AniList `Page.media(season, seasonYear, type: ANIME)` and `airingSchedules`. A week view in local time with a day/time per show, and "Follow" on each card, which creates a rule from defaults. Filters: format (TV/ONA/movie), genre, "only shows my sources have". Manga mode shows an estimated release cadence for followed series instead. Acceptance: following from the calendar creates a working rule and the show appears in Following → week strip.  *Polished 1.0:* a ranked **seasonal chart** with click-to-load trailers and Add-to-Planning, plus **`.ics` export** per mode (F28 chart). |
| F29 | **Bandwidth schedules** | Weekly grid (30-min cells) with three states: full / limited (alt speeds) / paused, plus "pause while a game or full-screen app runs" (desktop, optional), "pause on metered networks" and "pause on battery below N %". Takes effect within 1 s of a boundary; the current state shows in the sidebar ring tooltip. Acceptance: a schedule edge mid-download changes the rate without restarting torrents.  *Polished 1.0:* presets **Night only** and **Unmetered only**, and **limit instead of pause** while gaming (F29 presets). |
| F30 | **Per-series incognito** | Toggle on the series page (and globally from the tray for a session). When on: no tracker writes, no history entries, hidden from Up Next and Home "Continue"; local progress is still kept, so resume works. Covers can be blurred in Library. An eye-slash badge marks incognito series. Turning it off asks whether to push the current progress to trackers. Acceptance: with incognito on, the sync queue receives zero items for that series. |
| F31 | **Safety Check** (`docs/reference/safety.md`) | Every torrent, from every source, is inspected before the payload is fetched (`list_only` metadata). Balanced (default) deselects executables, double extensions (e.g. `ep01.mkv.exe`), codec-pack/installer names, and mode/type mismatches; warns on archives and size anomalies; blocks those in Strict. Files download into a quarantine folder. After download: magic-byte type check (MZ is always a fail); Windows Defender via `MpCmdRun.exe -Scan -ScanType 3 -File` when available; macOS sets `com.apple.quarantine`. Missing scanner → `scan_unavailable`, never a silent pass. Level Off still never auto-opens non-media. Extensions MUST NOT implement scanning. Settings → Safety. Downloads show badges. ClamAV, blocklists and revocation are Polished. |
| F32 | **Configurable Home** (`docs/reference/home.md`) | Per-mode Home built from blocks (hero, continue, followed_new, source_latest, recently_downloaded, airing_today). Edit mode: add / remove / reorder (LISS Sortable), config sheet, reset to default. First run is local-data blocks only, plus "Add a block". Source and tracker blocks after the user adds a source or connects a tracker (tracker fill is Polished). Layouts persist in `home_blocks`; network results cache in `home_cache`. Safety badges on source items. |
| F33 | **Security & privacy** (§14) | App lock: biometrics (Windows Hello / Touch ID / Android BiometricPrompt) with a PIN fallback, "lock after" Immediately / 1 / 5 / 15 min of inactivity or backgrounding, and "Lock now" (⌘K, tray). Session **incognito**: pauses history and tracker writes for every series until turned off, with a visible indicator in the shell (sidebar badge, mobile top bar); per-series incognito stays F30. **Hide content in the app switcher / secure screen** (Android `FLAG_SECURE`; desktop blurs the window when it loses focus or is captured by the OS switcher). **Hide 18+ sources** from Sources, Search and Home (they stay installed). Blur covers of incognito series in Library. The PIN is stored as an Argon2id hash in the OS keychain, never in `settings.json` or backups; biometrics never leave the OS. Acceptance: with lock on and "after 1 min", 61 s of inactivity shows the lock screen and no series title is readable behind it; with session incognito on, the history table and the sync queue receive zero rows. |
| F34 | **Mihon compatibility** (`docs/reference/mihon-compat.md`) | Enten does not load Mihon or Aniyomi APKs and does not ship a JVM. **(1) Shared source IDs.** Enten stores `sources.mihon_id` using Mihon's `HttpSource.generateId`: MD5 of UTF-8 `"${name.lowercase()}/$lang/$versionId"`, first 8 bytes as a big-endian Long, sign bit cleared (`AND Long.MAX_VALUE`). Fixture: `Example`/`en`/`1` → `4851548778462321757`. **(2) `.tachibk` import and export (MVP).** Read gzip protobuf backups from Mihon (manga) and Aniyomi (anime; current fields 501–503 and legacy 3/4/103). Map sources automatically: same id, then name+lang, then entry URL, then a manual Pick source step (remembered). Write a `.tachibk` Mihon 0.21 can read (fields 1, 2, 101) and an Aniyomi flavour with 5xx anime blocks. Progress, bookmarks, history, categories and tracker links round-trip. No media, no secrets, no APKs. Mihon 0.21 is the last major version officially restoring this format; a successor format is a later extension. **(3) Repo format.** The Keiyoushi-style `index.pb` (gzip protobuf `Index`) plus `index.json` is the remote distribution mechanism. Extension entries may carry `resources.entenUrl` + `entenSha256` (new fields Mihon ignores) pointing at an Enten package, and `resources.apkUrl` for Mihon, so one index can serve both apps. `sources[].id` is the shared Long. Local folder repos still use Enten's `index.min.json` (`repo-index.v1.json`). Enten never downloads APKs and ships no default repo URL. **(4) Trackers (MVP).** `BackupTracking.syncId` 1=MAL, 2=AniList, 3=Kitsu attach to F15 via `mediaId`, so live progress stays on the same remote row. Other syncIds are stored, not connected in the MVP. **(5) Suwayomi-Server bridge (post-MVP, manga only).** Optional adapter to a user-run local server (`POST /api/graphql`: search, chapters, pages). Enten does not start or bundle the server. Acceptance: the fixture id above matches a unit test; import of a fixture `.tachibk` whose sources share ids with the test sources restores library, chapter/episode progress and MAL/AniList links with no prompt; export is readable as Mihon gzip protobuf; a source renamed in Enten but keeping `mihon_id` still maps.  |
| F35 | **Tracker list import** (`polished-features.md`) | Import an AniList list (by public username or the connected account) or a MyAnimeList export file into the matching mode, with a preview, a non-destructive merge (progress = max, fill-only status/score), no fake history rows, and an Undo backed by `enten.db.pre-import`. Anime and manga never merge. Shares matching and mapping with F34 and `sync_mappings`. |
| F36 | **Accessibility** (MVP slice; finished in v1.x) | Text size 85–160 %, contrast system/normal/high, visible focus and logical tab order, accessible names and roles on every control, live-region announcements, status never by colour alone, reduced motion and transparency honoured, and a screen-reader pass on Setup, Search, Downloads, Library, Series and Settings. Acceptance: no clipped labels at 150 % text; every interactive element reachable and operable by keyboard. Remaining items (reader announcements, keyboard reorder, player controls, axe in CI) are in v1.x. |

### 5.1 Watch-progress strategy (F20)
Enten does not ship a video player in the MVP; it drives the user's player. The table lists the control channel per player. *Verify the exact flags against each player's current docs during M3; versions change.*

| Platform | Player | How Enten launches and follows it | Resume | Fallback |
|---|---|---|---|---|
| Windows / Linux / macOS | **mpv** (recommended) | `mpv --input-ipc-server=<pipe or socket> --force-media-title=… <file>`: a named pipe `\\.\pipe\enten-mpv-<id>` on Windows, a unix socket in the app runtime dir elsewhere. JSON IPC `observe_property` on `time-pos`, `duration`, `eof-reached`, `chapter-list` (to detect "Ending" chapters). | `--start=<seconds>` | Read `--watch-later-directory=<app>/watch-later` with `--save-position-on-quit` after exit |
| macOS | **IINA** (mpv-based) | `iina --mpv-input-ipc-server=<socket> <file>`, then the same IPC as mpv | `--mpv-start=<s>` | Timed prompt |
| Windows / Linux / macOS | **VLC** | `vlc --extraintf=http --http-host=127.0.0.1 --http-port=<free port> --http-password=<random per launch> <file>`, polling `GET /requests/status.json` (`time`, `length`, `state`) every 2 s with Basic auth | `--start-time=<s>` | Timed prompt |
| Windows | **MPC-HC / MPC-BE** | Window messages (`/slave <window>`, `WM_COPYDATA`): file, position, duration, state. The user turns nothing on and no port opens. | `/start <ms>` | Timed prompt |
| Android | **VLC for Android**, **MX Player**, others | An `ACTION_VIEW` intent with a `content://` URI and the read grant, started for a result. VLC for Android and MX Player return the position/duration in the result extras when asked to. | Start-position extra where supported | On return without extras: ask "Finished E27?", pre-answered from elapsed time vs. duration |
| iOS (out of scope, D-61) | VLC for iOS / Infuse via URL schemes | Open via the player's URL scheme; no position comes back | n/a | Prompt on return |
| Any | "Other player…" (custom command with `{file}` `{start}`) | Process start/exit only | `{start}` if the user templated it | Prompt with elapsed time: ≥ threshold → pre-check "watched" |

Rules: every channel binds to localhost only with a per-launch secret where the player supports one. Polling stops when the player exits. Progress writes are debounced (5 s) and only the final state is sent to trackers.

### 5.2 After the MVP

Everything below is approved for the polished version (2 Dec 2026) but is **not** MVP. Full contracts: `docs/reference/polished-features.md`. Order and dependencies: `docs/human/ROADMAP-PHASES.md`. Effort S/M/L.

| # | Feature | Mode | Phase | Effort |
|---|---|---|---|---|
| F37 | **Built-in player (libmpv)**: tracks, shaders, same progress pipeline as F20 | anime | v1.x | L |
| F38 | **Statistics + yearly recap** with a locally rendered shareable card (v1.13: the road is F109, the recap story F110, the image F111) | both | v1.x | M |
| F39 | **Collections, tags, custom lists** (optional AniList custom-list mapping) | both | Tags and hand-filled categories in M08 (D-88); the rest v1.x | M |
| F40 | **Duplicate & quality cleanup** (works with F21, F25) | both | MVP (M08, D-87) | M |
| F41 | **Mobile remote over LAN** (QR pairing, Noise, no relay) | both | v1.x | L |
| F42 | **Skip intro & credits**: file chapters, user markers, AniSkip (opt-in), local detection | anime | Polished 1.0 | M |
| F43 | **Next-up: auto-play + pre-fetch** of the next episodes/chapters | both | Polished 1.0 | M |
| F44 | **Subtitle tools**: style, timing offset, full ASS, remembered audio/sub language | anime | Polished 1.0 | M |
| F45 | **Screenshot, clip & GIF** from the player | anime | Polished 1.0 | M |
| F46 | **Spoiler shield**: hide unseen titles, thumbnails, synopses | both | Polished 1.0 | S |
| F47 | **Watch party**: synced playback over a share code, each plays a local copy | anime | Polished 1.0 | L |
| F48 | **New season & movie alerts** | both | Polished 1.0 | S |
| F49 | **Reader image tools**: border crop, letterbox, sharpen/upscale, night invert | manga | Polished 1.0 | M |
| F50 | **Bookmarks & panel notes** gallery | manga | Polished 1.0 | M |
| F51 | **Time estimates & catch-up plan** (includes manga read-time) | both | Polished 1.0; *Finish by a date* in M08 (D-87) | S |
| F52 | **Journal: ratings & reviews** (optional tracker notes sync) | both | Polished 1.0 | M |
| F53 | **Anime ↔ manga link-up** ("continue from chapter X"; libraries never mix) | both | Polished 1.0 | M |
| F54 | **Relation map** in watch order | both | MVP (M08, D-88) | M |
| F55 | **Characters & voice actors** (initials + silhouette per AGENTS rule 10) | both | Polished 1.0 | M |
| F56 | **Discover from screenshot / panel** (trace.moe; manga experimental) | both | Polished 1.0 | M |
| F57 | **Local recommendations** | both | Polished 1.0 | M |
| F58 | **Create Source builder** (declarative, AI-free, last wave) | both | Polished 1.0 | L |
| F59 | **Travel / offline pack** | both | Polished 1.0 | M |
| F60 | **Repair missing files** | both | MVP (M08, D-87) | S |
| F61 | **Efficient filing** (hardlink / reflink) | both | Polished 1.0 | M |
| F62 | **Remote engine / seedbox** (qBittorrent, Transmission, headless daemon) | both | Polished 1.0 | L |
| ~~F63~~ | ~~Household profiles~~ **Withdrawn in v1.12 (D-55)** | n/a | n/a | n/a |
| F64 | **DDL sources** (declarative manifest returning file links; HTTP transfers into the same library) | anime + manga | v1.x (Arc 4) | M |
| F65 | **WASM sources** (Tier 2: wasmtime component in a signed `.enten`, host functions only, declared hosts only; Rust SDK + `enten-source` CLI; revised v1.9, replaces the withdrawn JS/QuickJS plan) | anime + manga | v1.x (Arc 4) | L |
| F66 | **Host resolvers** (separate WASM add-ons shared by all sources; `direct` built in) | both | v1.x (Arc 4) | M |
| F67 | **Plan to Watch / Read** list on Search (ordered, priority, Plan button on series) | both (per mode) | **MVP** | S |
| F68 | **Home section builder** (extends F32: smart section types, hide/rename/reorder, presets incl. Tonight / Offline, five ready-made types since v1.5; tracker types stay Polished) | both (per mode) | **MVP** | S |
| F69 | **OLED / true black** (extends F12) | both | **MVP** | S |
| F70 | **Search filters** (MVP) + **saved searches with notify** (v1.x) | both | MVP / v1.x | S |
| F71 | **Library list view + bulk actions** | both | MVP (M08, D-87) | S |
| F72 | **History filters + CSV export** | both | v1.x (Arc 7) | S |
| F73 | **SeaDex best-release picks** (opt-in, off by default; badges in Search/Series, prefer for batches, upgrade suggestions; `releases.moe`, cached 7 d) | anime | v1.x (Arc 7) | S |
| F74 | **Season planner** (extends F28: keep/maybe/skip → Plan to Watch, auto-follow on premiere, end-of-season recap) | anime | Polished 1.0 (Arc 11) | M |
| F75 | **Franchise watch order** (extends F54: release/chronological, optional entries, cross-entry progress, plan the rest) | both | MVP (M08, D-88) | S |
| F76 | **Filler / canon guide** (extends F27: per-episode badges, skip filler in queue + auto-download; user marks + community lists) | anime | Polished 1.0 (Arc 12); badges v1.x | S |
| F77 | **Calendar views** (extends F28: week/month/season, local zone, filters, countdowns, group delays, `.ics`, manga schedule) | both | v1.x (Arc 7); week view stays MVP | M |
| F78 | **Stats profile** (extends F38: local + AniList/MAL/Kitsu merged, charts, discrepancies with fixes, favourites, milestones) | both | v1.x (Arc 7) | M |
| F79 | **Direct source on the Series page** (extends F64–F66: torrents ⇄ DDL switch, host links, resolver, inline progress) | anime | v1.x (Arc 4) | S |
| F80 | **Music on the anime series page**: openings, endings by season, OST; themes found in your own files with *Jump to OP*; AnimeThemes.moe opt-in metadata, no bundled media (`music.md`) | anime | Polished (Arc 11) | M |
| F81 | **Theme playlists**: create, reorder, shuffle/repeat, auto-playlists, `.m3u` export, app-wide (`music.md` §4) | anime | Polished (Arc 11) | M |
| F82 | **Download controls on the Downloads page**: limit pills (down/up, custom), *Pause all*, the F29 rule as a sentence with a switch and a 1 h / until-tomorrow override, *Only download while idle*; a Download settings sheet (Folders, Transfers, Seeding, Connection, Direct, Auto-download, Safety, Storage alerts, Notifications) that edits the same keys as Settings, with Undo; queue drag / move-to-top / *Up next* / live max-active; per-transfer limit, priority, seed-until, file selection | both | MVP (Direct v1.x, per-profile Polished) | M |
| F83 | **Source health**: per source the last 24 checks (`source_health`), answered %, median latency, last error in plain words; Check, Check all, scheduled by `sources.checkEvery`, timeout `sources.timeout`; *Try a search here* runs one real search against one source. `sources-page.md` §2. | `sources_check`, `sources_try_search`, `sources_health` |
| F84 | **Source order and Search asks**: drag order (`sources.priority`), `sources.searchMode` all / ordered (stop at the first source with the title), per-source *Always ask* (`source_prefs.pin`), *Used for* both / search / auto. §3. | `sources_reorder`, `sources_set_prefs` |
| F85 | **Repositories**: look-before-you-trust preview (signature, counts, hosts, scripts), explicit trust tick, Available tab, Update all, per-repo auto-update, permission-changing updates wait for approval. §4. | `repos_preview`, `repos_add`, `repos_set_auto_update`, `repos_check_updates`, `sources_update_all` |
| F86 | **Per-source sheet**: language, quality, preferred groups, categories, trusted only, min seeders, *Allow 18+* (obeys `security.hide18`), requests per second, sandbox permission summary. §5–§6. | `sources_set_prefs` |
| F87 | **Move titles**: From / To, found / not found per title, rewrites `follow_rules.source_ids`, Undo. §7. | `sources_match_titles`, `sources_move_titles` |
| F88 | **Share your list**: `enten-sources` v1 JSON, no secrets, import with preview, add or replace, Undo. §8. | `sources_export`, `sources_import_read`, `sources_import_apply` |
| F89 | **Comfort**: filter, chips, sort, Select with a bulk bar, Start here, empty state, Undo on every destructive action, `sources.*` settings on the gear and in Settings. §9–§10. | (none new) |
| F90 | **Setup → Lock**: lock None / PIN in Setup step 4 (`security-lock.md`; v1.12: no name, colour or profile) | both | **MVP** (M06b) | S |
| ~~F91~~ | ~~Profile screen~~ **Withdrawn in v1.12 (D-55)** | n/a | n/a | n/a |
| F92 | **Lock settings**: Settings → Security and Devices, triggers, wrong-try pause, honest forgot, one 18+ switch | both | **MVP** (M06b) | M |
| F93 | **VPN guard**: bind to an adapter; if it drops, pause everything at once, resume or wait (formalises `bindInterface` / `killSwitch`) | both | **MVP** (M04b) | S |
| F94 | **Connection check**: internet, which connection, inbound connections on the port (**passive**, D-56), UPnP, DHT, trackers → one diagnosis | both | v1.x (M07) | S |
| F95 | **Stalled release swap**: same episode, F25 preferences, Safety-checked, ask first or auto | both | v1.x (M07) | S |
| F96 | **Peer blocklists**: P2P / DAT / gz lists by URL or file, refresh, blocked-peer count | both | v1.x (M04b) | S |
| F97 | **Tray icon**: speed, Pause all, when-done, Airing today, close to tray | desktop | **MVP** (M06c) | S |
| F98 | **When downloads finish**: nothing / sleep / shut down / quit after queue + Safety + filing, 60 s countdown | desktop | v1.x (M06c) | S |
| F99 | **OS media controls**: media keys, SMTC / MPRIS / Now Playing, incognito-safe | anime | v1.x (M06c + M19) | S |
| F100 | **Proxy**: SOCKS5 / HTTP for peers, trackers and sources, remote DNS, fail-closed | both | v1.x (M04b) | S |
| F101 | **Laptop & metered**: on battery / metered → keep / throttle / pause (supersedes `bandwidth.pauseOnMetered`) | both | v1.x (M04b) | S |
| F102 | **Disk guard** (part of F21): keep N GB free (**configurable, default 15, 5–500**, D-57), preflight, *Waiting for space* | both | **MVP** (M04b) | XS |
| F103 | **When sharing ends** (part of F82): pause or remove at the goal, keep private trackers seeding | both | **MVP** (M04b) | XS |
| F104 | **Import from qBittorrent**: torrents + resume data, files and seeding kept, series matched | both | v1.x (M07) | S |
| F105 | **Start with the system**, optionally hidden in the tray | desktop | **MVP** (M06c) | XS |
| F106 | **Clipboard magnets** (opt-in): offer to add a copied magnet; nothing stored | desktop | v1.x (M06c) | XS |
| F107 | **Global shortcuts**: show / hide, pause all | desktop | v1.x (M06c) | XS |
| F108 | **Anime4K upscaling** in the built-in player: presets, off on battery / frame drops | anime | Polished (M19) | S |
| F109 | **The road so far, alive**: hover-aware decorations and four layouts (Road, Mountain path, Seasons, Constellation) on Stats | both | v1.x (M21) | S |
| F110 | **Recap story**: nine full-screen cards for the year, tap / keys / hold, per mode | both | v1.x (M21) | M |
| F111 | **Recap share image**: summary card as a local PNG (story / post) | both | Polished (M21) | XS |
| F112 | **Blur effects**: Settings → Appearance, Auto / On / Off; small 2–6 px pre-blurred fade-in on Windows / macOS, opt-in on Linux; off with reduced motion (D-59) | both | v1.x (follow-up to M06) | XS |
| F113 | **Blur strength**: Small 4 px / Medium 8 px / High 14 px (default High) next to Blur effects; always a pre-blurred still layer, only its opacity animates; High may also soften hero / backdrop art; Linux stays opt-in, reduced motion = no blur | both | v1.x (06 follow-up; Phase 1) | XS |
| F114 | **Library, redesigned**: hover- and focus-aware cover cards with progress and next-up, Grid / List / Compact, collection and tag chips, layout motion on filter and view changes, arrow-key grid navigation with one tab stop, anime and manga apart | both | MVP (08 (with F6); Phase 1) | S |
| F115 | **Franchise grouping**: seasons, films and side stories of one franchise collapse into one card that opens to its parts in order; switch to turn grouping off | both | MVP (M08, D-88) | S |
| F116 | **Following, redesigned**: live airing countdowns, a 'new since your last visit' highlight with Mark as seen, Upcoming / Week / Month views, hover and focus previews | both | MVP (09–10 (with F5); Phase 1) | S |
| F117 | **Kaomoji empty states**: one face and one plain line per empty place and per mode (empty collection, nothing followed, no downloads, no search results, empty journal, empty tag, filters with no match, empty history, no music, no people); the face is aria-hidden, the line is the accessible text | both | MVP (06 (shell kit) + each screen; Phase 1) | XS |
| F118 | **Sidebar sub-menus**: a chevron on Library (All, Collections, Tags, History, Journal) and Stats (Road, Recap) opens inline sub-items on the expanded sidebar; the collapsed rail flyout carries the same links; open state remembered; arrow keys, aria-expanded / aria-controls, 44 px targets; phones get a strip | desktop (strip on phones) | MVP (06 (shell); Phase 1) | XS |
| F119 | **Follow a studio or author**: entry point on Following (studios for anime, authors / artists for manga), new-work alerts through F10 notifications; never downloads by itself; the unified People page is F133 | both | v1.x (09 (alerts) + 14; Phase 1) | S |
| F120 | **Watch or read while downloading**: librqbit streaming (`api_stream`, Range + seek), first and last pieces first, the file in order; magic bytes and archive contents checked before the first frame or page; MKV, faststart MP4, image folders and most CBZ first, CBR / PDF / non-faststart MP4 partly | both | v1.x (18 (player) + 10 (reader); Phase 2) | M |
| F121 | **Malware hardening**: the nine additions: magic bytes vs extension, archive listing (block executables, scripts, .lnk, nested archives), longer blocklist + RTL / trailing-dot tricks, never the OS default handler, file list with type badges before download, Windows Mark-of-the-Web, antivirus pass on by default when a scanner is present, local hash reputation, warn on password-protected archives | both | MVP (05 follow-up (05b); Phase 2) | M |
| F122 | **File formats**: play everything libmpv / FFmpeg plays (MKV, MP4, WebM, AVI, M2TS, MOV; HEVC, AV1, AC3 / DTS / TrueHD; ASS with fonts, SRT, VTT, PGS, VobSub); read CBZ, CBT, CB7, image folders, CBR (licence-safe crate), PDF (pdfium), EPUB (F127); JXL / AVIF / WebP decoded in Rust | both | v1.x (10 + 18; Phase 2) | S |
| F123 | **Player extras**: hold for 2× (release to go back), per-series default speed, frame step, A-B loop, audio / subtitle delay, PiP mini player, HDR tone mapping, chapter list, Discord Rich Presence (opt-in, off), plus F42–F45 as specified | anime | Polished (18; Phase 2) | M |
| F124 | **External players**: user-picked executable per player, an arguments template, per-series 'Open with', PotPlayer (launch + /seek resume), mpv / VLC / MPC-HC / IINA progress as in F20; only verified media that left quarantine; direct spawn, never the OS file association | anime | MVP (08 (with F20); Phase 2) | S |
| F125 | **Reader auto-scroll and auto page turn**: long strip scrolls at a chosen speed; paged mode turns every N seconds; pause on touch / key, speed per series | manga | v1.x (Arc 13 (reader); Phase 2) | S |
| F126 | **Skip duplicate chapters**: when two groups release the same chapter, keep the preferred group and hide the rest in reading order; the choice is per series | manga | v1.x (10; Phase 2) | S |
| F127 | **Light novels (EPUB)**: EPUB reader inside manga mode (kind 'novel'): paginated or scroll, font, size, line height, margins, sepia / dark, progress by location, F20 progress and tracker sync as volumes / chapters | manga | v1.x (10b; Phase 2) | M |
| F128 | **Custom covers**: pick a local image or a frame / page as a series cover; stored in app data, kept in backups, never uploaded | both | MVP (M08, D-87) | XS |
| F129 | **Home blocks**: hero carousel on a pre-blurred backdrop (F113 High), airing-today countdown strip, continue row with 'x min left', seasonal widget, 'this day last year' from the journal, time-of-day greeting, subtle ink ambient, now-playing music strip, milestones; all optional blocks | both | v1.x (07 follow-up; Phase 3) | M |
| F130 | **Music, redesigned, with a global strip**: Music page with a now-playing hero, season carousel and theme cards with the episode clip frame, per-season playlists, 'now playing in this episode' chip in the player; a global mini strip that keeps playing across every screen (and survives mode switches) | anime | Polished (Arc 11 (with F80 / F81); Phase 3) | M |
| F131 | **Journal screen**: the home for F52: timeline by day per mode, rating spread, notes per episode / chapter, FTS5 search, filters (series, rating, date, has review, synced), Markdown / JSON export, 'on this day' memories; review sync is F138 | both | Polished (Arc 11 (with F52, moved earlier); Phase 3) | S |
| F132 | **Themed collections**: ready-made and rule-based collections (season, mood, studio, 'finished this year', 'short to finish'), plus tracker categories as collections (F140) | both | v1.x (21; Phase 3) | S |
| F133 | **People page**: one template with role tabs (Studio, Author / Artist, Director, Voice actor, Composer), filtered by mode; follow from here (F119); F55 sheets link to it | both | Polished (Arc 11; Phase 3) | M |
| F134 | **Discover**: browse by season, genre, studio / magazine and mood from cached AniList data; add to plan in one tap; anime and manga apart | both | Polished (Arc 11; Phase 4) | M |
| F135 | **Blended suggestions**: mixes local signals (F57), AniList recommendations and your scores into one 'For you' list with the reason shown on each card | both | Polished (Arc 11 (after F57); Phase 4) | S |
| F136 | **News feeds (RSS)**: user-added RSS / Atom feeds (none bundled), per mode, read inside Enten, links open in the browser; off until a feed is added | both | Polished (14; Phase 4) | S |
| F137 | **Community reviews**: read AniList / MAL reviews for a series on demand (opt-in, cached), spoilers hidden by F46; nothing posted | both | Polished (Arc 11; Phase 4) | S |
| F138 | **Review and notes sync**: Journal reviews and notes to AniList notes / MAL comments and back, conflicts asked like F15 | both | Polished (11 follow-up; Phase 5) | S |
| F139 | **MAL tags, priority and comments**: read and write MAL list tags, priority and comments; shown on the series and in filters | both | v1.x (11 follow-up; Phase 5) | S |
| F140 | **Tracker categories → collections**: AniList custom lists and MAL tags appear as collections (badge 'AniList' / 'MAL'); edits sync back where the API allows | both | v1.x (11 + 21; Phase 5) | S |
| F141 | **Tracker episode offset**: per series: tracker unit = local unit + offset (split cours, renumbered seasons); applied on read and write | both | v1.x (11; Phase 5) | XS |
| F142 | **Kitsu list import**: import a Kitsu library in Setup or Settings like F35 (AniList / MAL) | both | v1.x (11 (with F35); Phase 5) | XS |
| F143 | **Kotatsu / Komikku import + CSV export**: read Kotatsu and Komikku backups (library, categories, history, trackers) into Enten; export the library as CSV | manga (CSV both) | v1.x (11 (with F34); Phase 5) | S |
| F144 | **LAN sync PC ↔ Android**: pair once over the F41 LAN channel; library, progress, history, journal and settings sync both ways on the same network; no cloud | both | v1.x (19 follow-up; Phase 5) | M |
| F145 | **Japanese reading aids**: tap a speech bubble: on-device OCR of Japanese text, furigana / romaji and a dictionary lookup; no upload; models downloaded on request | manga | Polished (Arc 13; Phase 6) | M |
| F146 | **Cast to a TV**: DLNA / UPnP and Chromecast on the local network, verified media only, progress tracked like F20 | anime | Polished (18 follow-up (last); Phase 7) | M |
| F147 | **Volume boost**: player volume above 100 % (up to 200 %) with a limiter so it doesn't clip | anime | Polished (18 follow-up (last); Phase 7) | XS |
| F148 | **Small accessibility touches**: subtitle size / outline presets, larger player controls, novel font and spacing presets, captions on by default when the audio language isn't yours, screen-reader labels in the player and reader | both | Polished (15 follow-up (last); Phase 7) | S |
| F149 | **People pages**: studio, director / staff, author / artist, character and voice-actor profiles with works, Coming next, worked with, voiced by; Follow + new-work alerts per person; reached from series credits, Following, search, Stats makers and #/People | per mode (anime: studios, staff, characters, VAs; manga: authors / artists, characters) | MVP (Phase 1 (M08; follow in M09)) | M |
| F150 | **Journal, filled**: timeline by month and a Ratings view, totals (entries, average, time, finished), tags, spoiler-hidden entries that reveal on tap, New entry; Preview the empty state toggle | per mode | v1.x (Phase 3 (with F131)) | S |
| F151 | **Watch Party end to end**: create (same network or internet), invite code + link, join, host controls (pause for everyone, sync all to me, pass host, end), drift sync with per-member state, chat and reactions, missing-episode handling; Settings → Watch Party and a setup step | anime only | Polished (Phase 3) | M |
| F152 | **Unified player**: one player for every agreed feature: watch while downloading with the safety gate and chip, skip intro / credits, next-up, subtitle tools, capture, spoiler shield, Anime4K, party, cast, volume boost, external players, info / formats, mini-player, heart | anime | v1.x (Phase 2 (with F120–F124)) | L |
| F153 | **Reader parity + light novels**: page spreads Auto / Single / Double, reading-time estimate learned from your pace, heart, Continue at page; light-novel reader with text size, Paper / Sepia / Night and bookmarks | manga | v1.x (Phase 2 (with F125, F127)) | M |
| F154 | **Design switcher**: Original / RC-18 / New on Following, remembered. The Library has one design (D-79) | both | MVP (Phase 1 (M08 / M09–10)) | S |
| F155 | **Library, its one design (D-79, D-80, D-82)**: a hero that follows the hovered or focused card, Favorites tab, seven filter pills, own shelves, sort incl. Recently aired, layout and card controls | per mode | MVP (Phase 1 (M08)) | M |
| F156 | **Following, New design**: a live countdown stage, new since your last visit, This week, in ink (a brush line to now, day focus, hover / focus previews), a list, and the people you follow | per mode | MVP (Phase 1 (M09–10)) | M |
| F157 | **Favorites**: one heart for series, characters, studios, staff, authors and music themes; #/Favorites with tabs per mode (Music only in anime); Library filter and shelf; favourites are never auto-deleted | per mode | series: MVP (Phase 1 (M08)); the rest: v1.x (Phase 3) | M |
| F158 | **Favourites sync**: two-way with AniList, pull-only option; MAL has no studio favourites (those stay local); union on conflict, a remote removal is always asked | both | v1.x (Phase 5 (with F138–F141)) | S |
| F159 | **Setup: two more steps**: Watching & safety (stream while downloading, streaming safety, antivirus, parties, who can join) and Your screens (blur, layout, card style, Following view, favourites sync); Continue keeps the defaults | both | MVP (Phase 1 (M06b)) | S |
| F160 | **Home Continue row with frames**: a frame from the exact stop point; one click resumes there | per mode | MVP (Phase 1 (M08)) | S |
| F161 | **Tonight pick**: one suggestion that fits 30 min, 1–2 h or a long night, from what you already have | per mode | MVP (Phase 1 (M08)) | S |
| F162 | **Previously… card**: a spoiler-safe catch-up when you have been away from a series for a while | per mode | MVP (Phase 1 (M08)) | S |
| F163 | **Mark watched / read up to here**: one tap marks every earlier episode or chapter, with undo | per mode | MVP (Phase 1 (M08)) | XS |
| F164 | **Release comparison**: side by side: group, quality, size, codecs, subs, seeders, trust | both | MVP (Phase 1 (M08)) | S |
| F165 | **Video mini-player**: keeps playing in a draggable corner while you browse; opens back into the player | anime | v1.x (Phase 2 (with F152)) | S |
| F166 | **Downloads: ready-at, watchable, grouping, auto-priority**: Ready to watch at <time>, watchable now (enough pieces + checks passed), group by series, boost what's next | per mode | MVP (Phase 1 (M07; *watchable now* with F120)) | S |
| F167 | **Library quick edit, badge, aired sort**: status, score, heart and remove (with undo) on hover / focus; unwatched / unread badge; Recently aired sort | per mode | MVP (Phase 1 (M08)) | S |
| F168 | **Search: recent + your library first**: recent searches per mode; matches already in your library rank first | per mode | MVP (Phase 1 (M07)) | XS |
| F169 | **In-app inbox**: per mode, unread state, ready / new work / party / sync / safety items behind the bell, 30-day retention | per mode | MVP (Phase 1 (M06)) | S |
| F170 | **Undo toast**: after every delete or remove: 5 / 8 / 15 s | both | MVP (Phase 1 (M06)) | XS |
| F171 | **Drop anywhere**: .torrent or magnet dropped anywhere on the window opens the add sheet | both | MVP (Phase 1 (M07)) | XS |
| F172 | **Library card styles**: Poster, Obi, Spine, Ticket, Catalogue, Upright, Enso, Print, Depth, Foil, Waterline, Tide, Book; each works with Grid / List / Compact; size and what a card shows (D-79, D-80, D-85); per mode; live preview on Library | per mode | MVP (Phase 1 (M08)) | S |
| F173 | **Settings search**: names, descriptions and synonyms (dark → OLED, sleep → When downloads finish), keyboard, jumps to the group and highlights the row | both | MVP (Phase 1 (M06)) | S |
| F174 | **Settings for every RC-18 and RC-19 feature**: new groups: Library & Following, Streaming & player, Watch Party, People & favourites, Everyday; all indexed by search | both | MVP (Phase 1 (M06)) | S |

**Merged into existing features (no new ID):** F3 open-in-Enten + drop folder (**MVP**), F7 volume covers, F8 reader modes, F10 phone push, F14 permission audit, F25 group trust, F27 filler guide + canon-only, F28 chart + trailers + `.ics`, F29 presets (all others Polished 1.0). Each is appended to that feature's row above and specified in `polished-features.md` §2.7.

Still *Later* (not approved; v1.15, D-63): subtitle download, debrid, Cloudflare / captcha / login sites and per-source logins (D-36), the Suwayomi bridge (F34), TypeScript authoring for WASM sources, an out-of-process WASM host. Light novels (F127), streaming while downloading (F120), custom covers (F128) and Kitsu list import (F142) are approved since v1.15. **Dropped for now:** extra sync services. **Not picked:** dual subtitles + Anki, local metadata editing. See §19.

## 6. Sources (user-managed, Mihon-style)

### 6.1 Decision: Enten ships with no sources
Enten bundles **no** index, feed or plugin. On first run the Sources list is empty, and the user adds sources in one of two ways:

1. **Extension repositories.** A repo is a URL to a JSON index of source manifests (§6.3). Adding a repo lists its plugins; the user installs the ones they want.
2. **Direct feeds.** The user pastes an RSS/Atom feed URL (e.g. a Nyaa search RSS they already use) or a **Torznab** endpoint plus API key from their own Jackett or Prowlarr.

Why: a hard-coded index ties the app's fate to one site (outages, domain changes, takedown pressure), makes Enten look like a front-end *for* that site, and blocks people whose content lives elsewhere. User-added sources keep the app a neutral client: it hosts nothing, bundles nothing and endorses nothing. Docs and screenshots may show "Nyaa (RSS)" only as an example of a feed a user added. The mock repo in the prototype is `community-repo.example`; all plugin names are fictional.

**Legal note**, shown on the empty state, under the installed list, in the Add dialog's footer and in Setup: *"You are responsible for the sources you add. Enten ships with none, hosts nothing and doesn't endorse any index or repository. Only add sources you trust and that are legal where you live."*

### 6.2 Screen: Sources (`#/Sources`, 源)
Per mode, like the rest of the app: anime sources and manga sources are separate lists with separate priorities.

- **Header:** eyebrow "3 of 4 anime sources on · 1 repository", title Sources 源, primary action **Add source**.
- **Installed tab.** A LISS `Sortable` list; each row has:
  - the drag handle and priority number
  - a generated monogram tile (two letters on a hue gradient; never the site's logo)
  - the name, with type (RSS / Torznab / JSON / HTML / WASM) and language pills
  - provenance: "added by you" or "from community-repo.example"
  - the base URL
  - health: an OK / Slow / Failing dot that pings when failing, plus latency and "checked 5 min ago"
  - an enable toggle and a chevron
  - Drag sets the priority used for ranking ties (§6.5). Disabled rows dim, but their health still shows.
- **Detail sheet.** A right-side `Dialog`, opened by a row, containing:
  - a health card with a 24-check latency sparkline
  - the Base URL
  - category chips
  - **Trusted uploaders only**
  - **Minimum seeders** (0 / 1 / 5 / 25)
  - **Use for auto-download**
  - the Torznab API key (masked, stored in the OS keychain)
  - an inline **Test now** with the same animated result as the Add dialog
  - Remove / Done
- **Browse repositories tab.** It shows:
  - the repo list, with a signed/unsigned badge and remove
  - an "Add repository" URL field with a stateful button (Fetching → Added)
  - language filter chips
  - **Show 18+ sources**, off by default, so NSFW plugins are hidden until the user opts in
  - an **Updates** section with a count badge
  - "Available for anime/manga": plugin rows with version, language, kind and repo, plus Install / Update / Uninstall (LISS `Button` states: Installing → Done)
- **Add source dialog.**
  - Tabs: RSS/Atom | Torznab (Jackett / Prowlarr).
  - A library choice (Anime / Manga), the URL, an API key field (animates in for Torznab), and a name.
  - **Test** runs a live animated check. Three shimmer steps (Resolving host → Fetching feed → Parsing items) run over a segmented progress bar. Success draws a check and shows "Connected · 75 items · 312 ms" with the capability chips it found (`infohash ✓`, `seeders ✓`, caps such as `search, tv-search`, categories `5070 TV/Anime`, `7030 Comics`). Failure shakes and explains itself, e.g. "401 Unauthorized. Check the API key…".
  - **Add source** stays disabled until a test passes.
- **Empty state** (first run, or every source removed):
  - a line drawing of three empty sockets
  - "Enten comes empty, on purpose."
  - a short explanation of repositories versus feeds
  - **Add a repository** / **Paste a feed URL**, and the legal note
- **Search integration** (`02-search`):
  - The eyebrow reads "3 anime sources · searched in parallel".
  - A chip row: "All sources n", then one chip per enabled source with its result count and latency, and "Manage sources".
  - Each release row carries a 16 px source tag. A "+2" tag means the same infohash also came from other sources; its tooltip lists them.
  - With no enabled sources, Search shows the empty invitation instead of results.
- **Deep links (prototype):** `#/sources?tab=browse`, `?empty=1`, `?add=1&test=ok|fail`, `?sheet=<id>`.

### 6.3 Source manifest (JSON)
One file per source, shipped inside a repo or generated locally when the user pastes a feed. A declarative manifest covers RSS, Torznab, JSON APIs (JSONPath) and HTML pages (CSS selectors) through `endpoints` + `fields`. Code sources (`type: "wasm"`, formerly `extension`) carry the same manifest plus a sandboxed WASM component inside a `.enten` package (v1.x; §18.9 and `enten-package.md`). Example (`schema/examples/json.json`, validates against the schema):

```json
{
  "$schema": "../source-manifest.v1.json",
  "schema": 1,
  "id": "example.hikari",
  "name": "Hikari Index",
  "description": "Fansub releases, episodes and batches.",
  "version": "1.4.3",
  "minApp": "0.6.0",
  "mode": "anime",
  "lang": "multi",
  "type": "json",
  "icon": { "glyph": "Hk", "hue": 340 },
  "homepage": "https://hikari.example",
  "endpoints": {
    "base": "https://api.hikari.example",
    "search": "{base}/v2/search?q={query}&cat={category}&page={page}&per_page=50",
    "rss": "{base}/v2/latest?cat={category}",
    "details": "https://hikari.example/t/{id}"
  },
  "categories": [
    { "id": "episodes", "label": "Episodes", "kind": "single", "default": true },
    { "id": "batches", "label": "Batches", "kind": "batch", "default": true }
  ],
  "fields": {
    "items": "$.results[*]",
    "title": "$.name",
    "infohash": { "path": "$.hash", "transform": ["lower"] },
    "magnet": "$.links.magnet",
    "size": { "path": "$.size_bytes", "transform": ["int"] },
    "seeders": { "path": "$.stats.seeders", "transform": ["int"] },
    "leechers": { "path": "$.stats.leechers", "transform": ["int"] },
    "published": { "path": "$.created_at", "transform": ["date"] },
    "trusted": { "path": "$.uploader.trusted", "transform": ["bool"] },
    "category": "$.category"
  },
  "pagination": { "style": "page", "start": 1, "pageSize": 50, "maxPages": 3 },
  "capabilities": ["search", "rss", "infohash", "magnet", "seeders", "leechers", "size", "trusted", "batches", "paging"],
  "limits": { "rps": 1, "timeoutMs": 4000, "cacheSec": 60 }
}
```
- **The full format, including the `json` (JSONPath) and new `html` (CSS selector) types, is defined in §18 and by `schema/source-manifest.v1.json`.** In short: `type`: `rss` (RSS/Atom; `nyaa:*` fields `seeders`, `leechers`, `downloads`, `infoHash`, `categoryId`, `category`, `size`, `trusted`, `remake`, `comments`, plus `torrent:*` and enclosures, are mapped automatically; `Yes`/`No` are booleans; a missing magnet is synthesized as `magnet:?xt=urn:btih:{infohash}`), `torznab` (`endpoints.search` = `{base}/api?t=search&q={query}&cat={category}&apikey={apikey}`; `caps` is read on Test), or `wasm` (Tier 2, v1.x; the old name `extension` is a read-only alias).
- Placeholders: `{base} {query} {category} {page} {apikey} {season} {episode}`. `{apikey}` is resolved from the OS keychain at request time and is never written into the manifest.
- `capabilities` drives the UI: a source without `seeders` is never filtered by "min seeders", and one without `infohash` can't merge (§6.5), so its results are shown unmerged and ranked last within ties.
- **Repo index** (`index.min.json`): `{ "name", "schema": 1, "updated", "publicKey": "ed25519:…", "plugins": [{ "id", "name", "version", "mode", "lang", "nsfw", "kind", "manifest": "plugins/hikari.json", "sha256" }] }`. A repo is "signed" when its plugins verify against `publicKey`. Unsigned repos work but show a warning badge and need a confirm before install.
- **Updates:** compare semver on repo refresh (on launch + every 24 h). An update with new permissions/endpoints hosts asks again.

### 6.4 Health checks
- Every enabled source gets a lightweight probe, `rss` or `t=caps`, every 15 min and after any failed search.
- The status derives from the last 24 probes:
  - **OK:** p50 < 600 ms and no recent errors
  - **Slow:** p50 ≥ 600 ms, or any timeout in the last 3 probes
  - **Failing:** the last 3 failed, with the last error stored and shown in the sheet
- A failing enabled source puts a red dot on the Sources nav item. It is not auto-disabled; the user decides.

### 6.5 Aggregation rules (search and polling)
1. **Parallel fan-out.** Query every enabled source of the current mode at once (Tokio `JoinSet`). Each source has a timeout (`limits.timeoutMs`, default 4 s, 8 s for LAN Torznab). There is a global budget of 6 s, after which results already received are shown and late ones stream in with a "+n from Home Jackett" toast.
2. **Normalize.** Map each item to `RawRelease` (below), then run the title parser (§7).
3. **Dedupe by infohash.** The key is the lower-case v1 infohash, taken from the field or parsed from the magnet's `xt`. Merged rows keep:
   - the **max** seeders and leechers
   - the earliest `published_at`
   - `trusted = any`
   - the source list in priority order (`source` = the highest-priority one, `alsoOn` = the rest)

   Items without an infohash are deduped by (normalized title, size ± 1 MiB) within one source only.
4. **Filter.** Each source applies its own `trustedOnly` and `minSeeders` before merging; global filters apply after.
5. **Rank.** In order:
   1. the parser's match score against the query or series
   2. trusted
   3. seeders, log-scaled into buckets so 1,840 vs 1,528 doesn't flip order across refreshes
   4. source priority, from the user's drag order
   5. recency

   Sort controls in Search override steps 3–5.
6. **Politeness and caching.** At most 1 request/second per host (`limits.rps`), `ETag`/`If-Modified-Since`, exponential backoff on 429/5xx, and results cached per (source, query) for `cacheSec`.
7. **Auto-download (§9)** uses only sources with "Use for auto-download" on, polls their `rss` endpoint, and applies the same dedupe, so the same infohash is never grabbed twice.

```rust
trait Source {                       // core::sources; manifest-driven impls for rss / torznab / declarative
  fn manifest(&self) -> &Manifest;
  async fn search(&self, q: &Query, cx: &Ctx) -> Result<Vec<RawRelease>>;
  async fn latest(&self, cat: &Category, since: DateTime, cx: &Ctx) -> Result<Vec<RawRelease>>;
  async fn probe(&self, cx: &Ctx) -> Result<Probe>;          // health + caps
}
struct RawRelease { title, magnet_or_torrent_url, info_hash: Option<[u8;20]>, size_bytes, seeders, leechers,
                    published_at, trusted: bool, category, source_id, source_url }
```

### 6.6 Setup step "Sources" (S4)
It is optional and says so ("Where Enten looks for new releases. Optional."). There are three radio cards:
- **Add an extension repository:** a URL field, prefilled with the example repo, and Add (Fetching → Added), which confirms "signed · 14 plugins".
- **Paste a feed:** a URL field and Test with the inline animated result.
- **Skip for now:** "Add sources later from the sidebar → Sources."

The selected card expands with a height spring and the legal note sits underneath. The Done summary shows "Sources: 1 repository · 14 plugins", "1 feed · tested OK" or "None yet · add later". Deep links: `#/setup?step=4&src=repo|feed|skip&test=ok|fail&added=1`.

### 6.7 Later
- WASM sources in a capability sandbox (v1.x Arc 4; `enten-package.md`, ABI sketch in §18.9). The only network access is to hosts declared in the manifest, through the host's rate-limited client, with no filesystem.
- Per-source cookies/login for private trackers.
- Sharing a single source as a link or QR code. The whole source list already travels in backups (F18).

## 7. Title parsing

Rust module `core::parse`, pure and table-tested with 500+ real titles from each category. It outputs `ParsedRelease { kind, title, alt_titles, season, episodes: Range, chapters: Range<f32>, volumes: Range, is_batch, resolution, video_codec, source, audio, subs_lang, group, version, crc, extension, extras: Vec<String> }`.

**Common**
- Group: a leading `[Group]` or trailing `(Group)` / `- Group` when that is the last parenthetical in a manga name. Strip known non-group brackets (`[1080p]`, `[HEVC]`, `[Multiple Subtitle]`, `[ENG]`, the CRC `[A1B2C3D4]`).
- Resolution: `480p|540p|576p|720p|1080p|1440p|2160p|4K` (4K maps to 2160p); `1920x1080` maps to 1080p.
- Codec and source: `HEVC|x265|H.265` → HEVC; `x264|H.264|AVC`; `AV1`; `WEB|WEB-DL|WEBRip`; `BD|BDRip|Blu-ray`; audio `Dual-Audio|FLAC|AAC|Opus`.
- Version: `v2` attached to an episode or chapter number (`- 07v2`).

**Anime**
- Episode: `- 28`, `- 28 (`, `E28`, `EP28`, `S01E28`, `#28`, `第28話`. Allow decimals only for `.5` specials.
- Season: `S2`, `Season 2`, `2nd Season`, `S01E..`.
- Batch: a range `01-28`, `01~28` or `E01-E28`; or the keywords `Batch`, `Complete`, `Season N` with no episode → `is_batch`, with the episode range when known.
- Specials: `OVA`, `OAD`, `ONA`, `Movie`, `SP`, `NCOP/NCED` (NC* is excluded by default).
- Examples:
  - `[SubsPlease] Sousou no Frieren - 28 (1080p) [7F3A91C2].mkv` → ep 28, 1080p, SubsPlease.
  - `[Judas] Sousou no Frieren (Season 1) [1080p][HEVC x265 10bit] (Batch)` → batch 1–28, HEVC.

**Manga**
- Volume: `v01`, `Vol. 1`, `Volume 01`, and ranges `v01-11`.
- Chapter: `c170`, `Ch. 170`, `Chapter 170`, `#170`, decimals `c170.5`, ranges `c050-080`. A bare number after the title counts as a chapter only when the category is Literature and no volume token is present.
- Combined: `v01-04 + c050-080` → both ranges.
- Tags: `(Digital)`, `(Official)`, `(Colored)`, `(Webtoon)`; a year `(2024)` is metadata, not a chapter.
- Format comes from the files: `.cbz/.zip`, `.cbr/.rar` (read-only support), `.pdf`, image folders, `.epub` (flagged as light novel and hidden by default).
- Examples:
  - `Dandadan c178 (2026) (Digital) (1r0n)` → ch 178, group 1r0n.
  - `Berserk v01-41 (Digital) (danke-Empire)` → vols 1–41, batch.

**Title normalization for matching:** lowercase, strip punctuation and season tokens, unify romanization (`ou/ō/oo`), then compare against AniList `title.romaji/english/native` and `synonyms` with Jaro-Winkler, boosted by year and format.

## 8. Torrent engine (librqbit)

| Requirement | Acceptance criteria |
|---|---|
| Magnet + .torrent | Magnet metadata resolves via DHT/trackers. "Fetching metadata" shows until it does, with a 120 s timeout and retry. |
| Metadata-only inspect | `AddTorrentOptions { list_only: true }` (or equivalent) returns the file list and infohash without fetching payload. Used by F31 before `torrent_add`. |
| Safety Check (F31) | Every add, including auto-download and pasted magnets, runs `safety_evaluate`. See `docs/reference/safety.md`. |
| Pause / resume / remove | State persists across app restarts. Resume re-checks pieces only if the files changed. Remove asks "Keep files / Delete files". |
| Selective download | A file tree with checkboxes, changeable mid-download. Batch torrents pre-select only the episodes or chapters the rule wants. |
| Queue | Max active downloads (default 3); the rest are queued FIFO with manual reordering. |
| Speed limits | Global down/up limits plus an alt-speed schedule. Applied within 1 s. |
| Seeding limits | Stop at ratio X **or** after Y hours (global default 1.0 / 48 h; overridable per rule). Option: seed only while on AC power or unmetered network (mobile). |
| Network | DHT, PEX, uTP; a configurable port with UPnP/NAT-PMP; optionally bind to an interface (VPN kill-switch: pause everything if the bound interface goes down). |
| Integrity | On completion, verify all pieces → move or rename atomically into the library → emit `download.completed`. |
| Stats API | Per torrent: progress, rates, peers/seeds, ETA, piece bitfield (for the piece map), and per-file progress. Pushed to the UI over a Tauri event channel at 1 Hz. |
| Storage | Download into `<root>/.incomplete/` on the same volume, then move. Warn when free space is under 5 GB or under the torrent's size. |

## 9. Following and auto-download rules

A rule belongs to one followed series:

```
enabled, kind(anime|manga), search_terms[] (title + aliases), sources[] + categories[],
groups_ordered[] with fallback delays (e.g. SubsPlease → Erai-raws after 30 min → any trusted after 6 h),
resolution, codec include/exclude, keywords include/exclude, min_seeders, trusted_only,
batch_policy (never | only when caught up >N behind | prefer for finished series),
episode/chapter start (only grab ≥ N), manga: prefer volumes over chapters (replace chapters when volume lands),
save_template, seed_ratio/seed_hours override
```

- **Poller:** every 15 min by default (5–120 configurable). On desktop it runs while the app or tray is open. On Android it runs through WorkManager (≥ 15 min, not exact). On iOS it is best-effort only (§15).
- **Dedup:** never grab the same (series, episode/chapter) twice unless the new release is a `v2` from the same group or a higher-preference group within the upgrade window (default 6 h, then stop).
- **Dry run** shows the last 14 days of matches with a grab or skip reason (as in `06-following`). "Run now" forces a poll.
- **Next release:** anime uses AniList `nextAiringEpisode` + typical group delay. Manga uses the median interval of the last 6 releases.
- **Acceptance:** with a rule for an airing show, a matching release appearing on any auto-download source is queued within one poll interval; non-matching releases are logged with a reason; restarting the app never causes duplicate grabs.

## 10. Library and file organization

**Roots:** separate Anime and Manga folders (Settings). Everything below them is managed by the app, but hand-placed files are respected and matched, never moved without consent.

**Anime default template:**
`{Anime}/{Title}/Season {season:02}/{Title} - S{season:02}E{ep:02} [{group}][{res}].{ext}`
- Batches: extract into `{Title}/Season {season:02}/` with each file renamed. Non-episode extras go to `{Title}/Extras/`.

**Manga default templates:**
- Volumes: `{Manga}/{Title}/{Title} v{vol:02}.cbz`
- Chapters: `{Manga}/{Title}/Chapters/{Title} c{ch:03}.cbz` (decimals kept: `c170.5`)
- Image-folder releases are kept as `{Title}/Chapters/c{ch:03}/` with images inside. An optional setting packs them into CBZ.
- PDFs are kept as-is: `{Title} v{vol:02}.pdf`.
- When a volume containing chapters you already have arrives and "prefer volumes" is on, those chapter files go to the recycle bin (D-88).

**Metadata sidecars:** `.enten/series.json` per series folder (AniList id, chosen title, AniList's facts, names of the files; D-88, [`library.md`](library.md) §6.13-7). For CBZ, read `ComicInfo.xml` when present. The library index lives in the single local database (`enten.db`, §17.3); its file tables can always be rebuilt from disk + sidecars, while progress, history and rules are authoritative and never rebuilt.

**Acceptance:** Settings → Library → "Rebuild library" (which truncates the rebuildable tables) restores the same library with all progress and history intact; renaming never overwrites an existing file (append ` (1)`).

## 11. Built-in manga reader

Designs: `10-reader-paged`, `11-reader-webtoon`, `mobile/manga-light-reader-paged`.

| Area | MVP requirements |
|---|---|
| Formats | CBZ/ZIP, image folders (jpg/png/webp/avif), PDF (render via pdf.js on desktop, native on mobile). CBR is read-only if a pure-Rust unrar is acceptable, otherwise later. |
| Modes | **Paged** (RTL default for manga, LTR option, single or **double-page spread** with auto-detect of wide pages and an "offset first page" toggle). **Webtoon / vertical** continuous scroll with page-gap None/Small/Large and adjustable width. Default per series from AniList `countryOfOrigin` (KR → webtoon) and remembered per series. |
| Fit | Fit height, fit width, original, smart (fit width for wide pages). Pinch / Ctrl-scroll zoom; double-tap to zoom on mobile. |
| Navigation | Tap zones (edges / L-shape / off), keyboard (←/→, J/K, Space, N/P chapter), a thumbnail scrubber (`08`), a chapter list side panel (`09`), auto-advance to the next chapter with a transition card. |
| Display | Background black / ink / paper / white or follow the theme; crop white borders; keep screen awake; hide UI on idle (2 s); fullscreen. |
| Progress | Saved on every page change (debounced 500 ms). Marked read at ≥ 95%, configurable. Resume to the exact page. |
| Performance | Next page shown in < 50 ms when preloaded. Preload ±3 pages (paged) or 2 screens (webtoon). Decode off the main thread. Memory cap 300 MB of decoded images on desktop, 150 MB on mobile. |

## 12. Metadata (AniList) and tracking sync

### 12.1 Metadata
- AniList GraphQL `https://graphql.anilist.co`, used anonymously for metadata whether or not the user connects a tracker. Respect the 90 req/min limit with a token bucket and cache responses in SQLite for 24 h (airing schedule: 1 h).
- Fields: `id, type, format, title{romaji english native}, synonyms, coverImage{extraLarge color}, bannerImage, description, episodes, chapters, volumes, status, season, seasonYear, averageScore, genres, studios(isMain), staff (story/art for manga), countryOfOrigin, nextAiringEpisode, relations (adaptation/source)`, plus `idMal` so a series maps to MyAnimeList without searching. Kitsu is mapped through its `mappings` endpoint (myanimelist/anilist external ids).
- Covers and banners are cached on disk (`app_data/images/`, LRU 1 GB) so the library works offline.
- The anime ↔ manga link uses `relations` (ADAPTATION/SOURCE) and powers "Also in your library" / "Adaptation" on series pages.

### 12.2 Screen: Sync (`#/Sync`, 同期)
- **Account cards**, one each for AniList, MyAnimeList and Kitsu. Each shows a **text wordmark tile** (AL / MAL / K), never the official logo, plus the name and domain.
  - **Connected:** a green tick, "Connected as @user", the last sync time and what it covers, plus **Make primary** / **Disconnect**.
  - **Disconnected:** a dashed card explaining the sign-in, and **Connect with X ↗**. The button goes to "Waiting for browser…" while the system browser handles OAuth, then the card flips to connected.
  - The primary tracker carries a coloured top bar that slides between cards (shared layout).
- **Which list gets what:** a mapping table of Anime / Manga × AniList / MAL / Kitsu checkboxes, so you can, for example, send anime to AniList + MAL and manga to MAL only. Columns for disconnected services are disabled.
- **Behaviour:**
  - **Update progress automatically** after you've watched or read **70 / 80 / 90 %** of an episode or chapter
  - **Sync when Enten starts**
  - **Direction:** Two-way or Push only
  - **Private mode:** new entries are created private where supported, and nothing is written while it's on unless you confirm
- **Activity** (log): time, cover, "Progress 27 → 28 · watching", service tile and an ok/queued icon. Offline writes queue and show as amber.
- **Conflicts** (count badge in the tab and on the sidebar Sync item): one card per conflict with **In Enten** vs **On AniList** values and their timestamps/devices. Clicking a side keeps it; the card animates out and a toast confirms. When the list is empty: "Everything is in sync."
- **Disconnected first run:** an intro line and a "What syncs" table instead of the log.
- **Series page chip:** "Tracked on AniList +1 · E 27/28 · ★ 9.0", next to Follow. It opens a `Popover` with:
  - the services it writes to and the last sync
  - status pills (Watching / Reading, Completed, Paused, Dropped, Planning)
  - progress and score steppers, and a 10-segment score bar
  - **Sync settings** and **Save**

  If the current mode isn't mapped to any tracker, the chip is a dashed "Track progress" link to Sync.
- **Deep links:** `#/sync?tab=conflicts`, `#/sync?disconnected=1`, `#/series/frieren?track=1`.

### 12.3 OAuth per service (high level)
All flows open the **system browser** (never an embedded webview) and return to a loopback redirect `http://127.0.0.1:<random port>/cb`, or the `enten://auth` deep link on mobile. Tokens live in the OS keychain (Tauri `keyring`), never in settings files.

| Service | Flow | Notes |
|---|---|---|
| AniList | OAuth 2 **authorization code** (with the client secret kept off-device via a tiny token-exchange relay), or **implicit grant**, which AniList supports for desktop apps | Token valid ~1 year, no refresh; on 401, ask to reconnect. GraphQL `SaveMediaListEntry`. Scores are read in the user's format (POINT_100 / 10 / 10_DECIMAL / 5 / 3) and converted. |
| MyAnimeList | OAuth 2 **authorization code + PKCE** (MAL only supports `plain` code challenge) | Access token ~1 h; refresh token ~1 month, refreshed silently. REST `PATCH /v2/anime/{id}/my_list_status` and `/manga/{id}/my_list_status`. Scores 1–10 integers. |
| Kitsu | OAuth 2 **password grant** (Kitsu's only public flow), done in a minimal Enten-owned sheet, with the password sent once to Kitsu's token endpoint and never stored | Refresh token stored; JSON:API `library-entries`. `ratingTwenty` 2–20 is converted from the 10-point UI. |

### 12.4 What syncs
| Field | Push | Pull (two-way) | Notes |
|---|---|---|---|
| Progress (episode / chapter) | ✓ | ✓ | Manga progress is the chapter number. Volumes are synced where the service has them (MAL, AniList). |
| Status | ✓ | ✓ | Watching/Reading, Completed, Paused (On hold), Dropped, Planning. Completed is set automatically when progress = total. |
| Score | ✓ | ✓ | Converted per service, rounded to the target's precision. |
| Start / finish dates | ✓ | ✓ | Start = first play/read in Enten; finish = when completed. |
| Rewatch / reread count | ✓ | ✓ | Incremented when a completed series is started again. |
| Private flag | ✓ | – | Only when private mode is on. |
| Notes, custom lists, favourites, tags | – | – | Left alone on the service. |

### 12.5 Conflict rules
A conflict exists when a field changed **both** locally and remotely since the last successful sync (Enten stores the last-synced value and `updatedAt` per field per service).
1. **Progress:** if local > remote, it is pushed silently, since watching further on this device is the common case. If remote > local, it asks, because you may have watched elsewhere. In Push-only mode, local always wins.
2. **Status:** it always asks when both changed. The exception is Completed, which wins automatically over Watching when progress = total.
3. **Score:** last-write-wins by timestamp, with an activity entry so it can be undone.
4. **Dates:** the earliest start and latest finish are kept automatically.
5. **Across services:** the **primary** tracker is the reference for pulls. The others are push targets that are only pulled to fill gaps (e.g. a series missing locally).
6. Writes are queued offline, deduped per (service, media, field), and retried with backoff. Rate limits: AniList 90/min, MAL about 1 req/s, Kitsu about 1 req/s.
7. Auto-update fires only after the threshold, and only once per unit, so scrubbing back and forth doesn't spam writes.

## 13. Notifications

| Event | Default | Content |
|---|---|---|
| New release grabbed by a rule | On | "Frieren · Episode 28 is downloading" |
| Download completed | On | "Dandadan · Ch 178 ready to read" + action (Read / Play / Show) |
| Rule found nothing for 2× the expected interval | On | "No release of Orb E26 yet: check groups?" |
| Source unhealthy (3 failures in a row) | On | "Home Jackett is failing" → opens **Sources (源)** with that source's sheet |
| Sync conflict needs you | On | "2 sync conflicts" → opens **Sync → Conflicts** |
| Tracker needs reconnecting (token expired / restored backup) | On | Opens **Sync** at that account card |
| Plugin updates available | Off | "3 source updates" → Sources → Browse → Updates |
| App update ready (F22) | On | "Enten 1.0.3 is ready, restart to update" |
| Backup failed (F18) | On | Opens Settings → Backup |
| Disk space low (< 5 GB) | On | Pauses the queue |
| *Polished 1.0:* a sequel, movie or air date was announced for a followed series (F48) | On | "A sequel to Frieren was announced": Follow / Dismiss; none for incognito series |

Use the Tauri notification plugin on desktop and Android. *Polished 1.0 (F10):* the same events can also go to the user's own ntfy topic (off by default, no titles unless enabled). Grouped per series; quiet hours supported; incognito series (F30) never show titles in system notifications. An in-app bell lists the last 50 events (stored in `notifications`, §17.4). All texts are localized (F23).

## 14. Settings (`07-settings`)

Groups, in order (desktop: a sticky group index with one panel per group, `#/settings?g=<id>`; mobile: a list that opens one page per group, Mihon style). Changes save live. The mode rule applies: anime shows **Playback**, manga shows **Reader**, never both.
- **General:** language (System / English / Español, F23), open Enten in (last / anime / manga), **Run setup again** (F16); *Tray & startup* (F97, F105: tray icon, close to tray, start with the system, start hidden), *Clipboard* (F106, opt-in), *Global shortcuts* (F107).
- **Appearance:** base Light / Dark / System; **palette** 朱 Shu · 藍 Ai · 抹茶 Matcha · 桜 Sakura · 金墨 Kinzumi · Jazz · Jazz Night · Tokyo · Tokyo Jazz · Tokyo Night · Tokyo Jazz Night · 葬送 Frieren · 夜葬送 Frieren Night · 旅路 Journey · 夜旅路 Journey Night · アキラ Akira · 夜アキラ Akira Night with a live preview and an OLED toggle (F12, F69); density Comfortable / Compact; show native titles; reduce motion (follows the OS by default); sidebar starts collapsed (F17).
- **Sources & sync:** links to **Sources (源)** and **Sync (同期)**, with live counts ("3 anime sources on · 1 failing", "AniList + MAL · 2 conflicts"). The settings themselves live on those screens; this is the mobile path to them (§3.2).
- **<Mode> downloads:** folders for anime and manga (app-wide; SAF picker on Android), queue size, seeding limits and what happens at the goal (F103), disk guard (F102), stalled releases (F95), when everything is done (F98), import from qBittorrent (F104), delete .torrent after add, per-mode release preference defaults (F25).
- **Safety (F31):** level Strict / Balanced (default) / Off, plus "scan when available". See `docs/reference/safety.md` and `settings.schema.json`.
- **Bandwidth:** global limits, alt speeds, the weekly schedule grid (F29); battery / metered rules moved to Network → *Laptop & metered* (F101). *Polished 1.0:* **Night only** and **Unmetered only** presets, and *limit instead of pause* while gaming.
- **Library:** templates with a live preview, scan now, **Rebuild library**, prefer volumes, pack image folders to CBZ. *Polished 1.0:* filing mode (move / hardlink / reflink / copy, F61), Repair (F60), travel packs (F59).
- **Playback (anime):** player (mpv / IINA / VLC / MPC-HC / other), detect and test the control channel, watched threshold, filler handling (F20, F27). *v1.x / Polished 1.0:* built-in player toggle (F37), skip intro/credits (F42), auto-play and pre-fetch (F43), subtitles (F44), capture (F45), canon-only (F27). *v1.11:* media keys & system controls (F99), Anime4K with the built-in player (F108, Polished).
- **Reader (manga):** defaults for mode, direction, fit, background and tap zones; read threshold. *Polished 1.0:* direction *auto* (F8), image tools (F49).
- **Storage:** disk usage per mode and series, auto-delete rules, "Free up space" (F21); the disk guard (F102) sits in Downloads.
- **History:** retention, pause history, clear (F19).
- **Backup:** Export / Import (`.enten-backup`, F18), **Import from Mihon / Aniyomi** and **Export for Mihon / Aniyomi** (`.tachibk`, F34), auto-backup schedule, folder, keep last N, last backup status.
- **Notifications:** per event (§13), quiet hours. *Polished 1.0:* season/movie alerts (F48), phone push via ntfy (F10).
- **Network:** VPN guard (F93), Connection check (F94), port, UPnP/NAT-PMP, DHT, encryption, proxy (F100), peer blocklists (F96), laptop & metered (F101). **MVP (F3):** *Open magnet links and .torrent files with Enten* (opt-in) and the **drop folder**. *v1.x / Polished 1.0:* mobile remote (F41), remote engines (F62).
- **Appearance → Accessibility (F36, MVP slice):** text size, contrast, strong focus, reduce transparency, reduce motion — app-wide (single user, D-55).
- **Spoilers (F46, Polished 1.0)** is a section of Security & privacy and General; there is no Profiles section (F63 withdrawn, D-55); **Devices** (phone remote, remote engines) is its own group; the **network services ledger** (`polished-features.md` §3, one switch per optional third-party call) is a section of Security & privacy.
- **Security & privacy (F33):** app lock on/off, unlock with biometrics or PIN, lock after (Immediately / 1 / 5 / 15 min), Lock now; session incognito; hide content in the app switcher / secure screen; hide 18+ sources; blur incognito covers in Library.
- **Updates:** channel (stable / beta), check now, auto-check on or off (F22).
- **Advanced:** **Export logs** (redacted), open the data folder, reset settings, reset everything (with a backup first).
- **About:** version, licences, the legal note (§6.1).

## 15. Non-functional requirements

| Area | Target |
|---|---|
| Bundle size | Desktop installer ≤ 15 MB (current .deb ≈ 7 MB). Android APK ≤ 25 MB per ABI. |
| Startup | Cold start to an interactive Home ≤ 1.5 s on a 2020 laptop; library index loads lazily. |
| Memory | Idle ≤ 200 MB RSS desktop (with 3 active torrents ≤ 350 MB). |
| UI performance | 60 fps scrolling in a 5,000-item library and 1,000-row downloads/search lists (virtualized lists); download stats render at 1 Hz without layout thrash. |
| Reliability | Crash-safe state: the torrent session, rules and progress are journaled (SQLite WAL). A kill -9 during a download resumes cleanly. |
| Offline | Library, reader and progress fully work offline; search and rules show an "offline" state. |
| Security | No telemetry; crash reports stay local until the user exports them (F22). No server (§17). Strict Tauri capability allowlist (fs scoped to the library roots and app data). Magnet links are validated. No remote code in adapters. |
| Accessibility | WCAG AA contrast in both themes (accent on bg checked); full keyboard navigation; reduced-motion respected; touch targets ≥ 44 px on mobile. |
| **Android** | Active transfers run in a foreground service with a persistent notification. Android 14+ requires a declared FGS type (`dataSync`), and Android 15 caps `dataSync` at ~6 h per 24 h, so long batches must checkpoint and resume via WorkManager. Option: download only on unmetered Wi-Fi / while charging. Scoped storage: default to app-specific dirs or a user-picked SAF folder. |
| **iOS** (out of scope since v1.15, D-61; kept as background) | No real background torrenting: iOS suspends the app shortly after it goes to the background (`beginBackgroundTask` gives roughly 30 s), and `BGProcessingTask` is opportunistic, not scheduled. Transfers pause when backgrounded and resume in the foreground, and the UI says so (`mobile/anime-light-downloads`). Rule polling is best-effort via BGAppRefresh. App Store review commonly rejects BitTorrent clients, so plan on TestFlight/sideloading (or the EU alternative marketplaces) for iOS. Files live in the app container, exposed in the Files app. |

## 16. Visual design system and motion

Direction: **editorial streaming app meets Japanese print.** Big Mincho titles, real key art, quiet surfaces, one ink per mode. Not allowed: purple gradients, glassmorphism everywhere, emoji icons, stock "AI SaaS" heroes. Translucency is used in exactly two places, the sidebar and the mobile tab bar, so the ambient wash can show through.
- **Type.** M PLUS 1 for UI, **Shippori Mincho** for titles, JP names, kanji section marks (新着, 人気, 続きから, 設定…) and the wordmark, M PLUS 1 Code for filenames. Tabular numbers for every counter.
- **Marks.** Procedural brush ensō with a point in the mode ink; mode bloom with a 動/画 watermark (§16.4). Covers and banners are the only imagery. Reader pages and character silhouettes are drawn in code.
- **Layout.** One primary action per screen (filled ink pill), ghost/outline for the rest, hairline row separators, 44 px Mincho page titles with a kanji tag.

### 16.1 Theme engine
Three independent axes, all stored in prefs and restored before first paint (an inline script in `index.html` reads `localStorage["enten-rc03-prefs"]` and `?theme= / ?mode= / ?palette=`):

| Axis | Values | Sets |
|---|---|---|
| **Base** | `light` · `dark` · `system` (follows `prefers-color-scheme` live) | `html.dark` class |
| **Palette** | `shu` · `ai` · `matcha` · `sakura` · `kinzumi` · `jazz` · `jazz-night` · `tokyo` · `tokyo-jazz` · `tokyo-night` · `tokyo-jazz-night` · `frieren` · `frieren-night` · `journey` · `journey-night` · `akira` · `akira-night` (+ `html.dark.oled`) | `html[data-palette]` |
| **Mode** | `anime` · `manga` | `html[data-mode]` |

`src/app/theme.ts` generates one stylesheet (`<style id="enten-palettes">`): `html[data-palette=X]{…}` and `html.dark[data-palette=X]{…}` blocks that set every LISS token name (`--background --card --popover --foreground --muted --muted-foreground --secondary --border --input --ring --sidebar --skeleton-base …`). Because they use the LISS names, every LISS component re-skins with no changes. The selector specificity is higher than LISS's `:root` / `.dark`, which remain as the fallback.

**Combination rule (palette × mode).** A palette owns the *neutrals* (paper, surfaces, ink, hairlines) and a designed **pair of mode inks**, `--ink-anime` and `--ink-manga` (each with an `-fg` for text on it). The mode only chooses which ink leads:
```css
html[data-mode="anime"] { --primary: var(--ink-anime); --primary-foreground: var(--ink-anime-fg); --secondary-ink: var(--ink-manga); }
html[data-mode="manga"] { --primary: var(--ink-manga); --primary-foreground: var(--ink-manga-fg); --secondary-ink: var(--ink-anime); }
html { --primary-hover: color-mix(in oklab, var(--primary) 86%, var(--foreground));
        --mode-wash:    color-mix(in oklab, var(--primary) 14%, var(--background)); }
```
So there are 17 palettes × 2 bases × 2 modes = **68 designed combinations** (plus the OLED variant of each dark base), never a free mix. A palette's two inks are chosen to sit apart in hue, so the mode switch is always visible. The 14 colour tokens are registered with `@property … syntax:"<color>"` and transition over 700 ms on `html`, so changing palette, base or mode cross-fades the whole UI (off under reduced motion).

**Palettes** (all pass WCAG AA; checked by `node tools/check-contrast.ts`: foreground on background ≥ 7:1; muted text on background and card ≥ 4.5:1; each ink used as text ≥ 4.5:1; ink-fg on its ink ≥ 4.5:1):

| Palette | Base | Background | Card | Foreground | Muted text | Anime ink / on-ink | Manga ink / on-ink |
|---|---|---|---|---|---|---|---|
| 朱 **Shu** · Vermilion & Washi | light | `#F2EDE3` | `#FBF8F2` | `#1B1916` | `#6A6255` | `#B8361E` / `#FFFAF5` | `#2D4F86` / `#F6F8FC` |
| 朱 **Shu** · Vermilion & Washi | dark | `#12110E` | `#1C1A16` | `#EDE6D6` | `#A39A87` | `#E9664B` / `#1A0D09` | `#8FABE2` / `#0D1422` |
| 藍 **Ai** · Indigo & Asagi | light | `#EDF0F4` | `#FAFBFC` | `#121826` | `#5A6477` | `#26437A` / `#F4F7FD` | `#146A72` / `#F0FBFB` |
| 藍 **Ai** · Indigo & Asagi | dark | `#0C1018` | `#151B27` | `#E5EAF3` | `#98A3B8` | `#93ACEA` / `#0B1222` | `#5CC3C5` / `#04191A` |
| 抹茶 **Matcha** · Tea & Kogecha | light | `#EEEDE3` | `#FAFAF3` | `#1B1E16` | `#5F6452` | `#4A6522` / `#F8FBF1` | `#8A5527` / `#FFF8F1` |
| 抹茶 **Matcha** · Tea & Kogecha | dark | `#0F120D` | `#191D15` | `#E5E8DA` | `#9FA58E` | `#A8C573` / `#141C08` | `#DCA46C` / `#1F1206` |
| 桜 **Sakura** · Blossom & Nezumi | light | `#F5EFF0` | `#FDF9FA` | `#241B1E` | `#6C5E63` | `#A8355C` / `#FFF6F9` | `#4E566D` / `#F5F6FA` |
| 桜 **Sakura** · Blossom & Nezumi | dark | `#141012` | `#1F191C` | `#F1E6EA` | `#AD9CA3` | `#F08FB1` / `#2A0A16` | `#ADB5CC` / `#141824` |
| 金墨 **Kinzumi** · Sumi & Gold Leaf | light | `#ECEBE7` | `#F8F7F4` | `#141414` | `#5D5C57` | `#7D5F17` / `#FFFBF0` | `#1D1D1D` / `#F4F2EC` |
| 金墨 **Kinzumi** · Sumi & Gold Leaf | dark | `#0B0B0B` | `#161616` | `#ECEBE6` | `#A09F99` | `#D6B062` / `#1C1404` | `#E6E2D6` / `#141414` |
| ジャズ **Jazz** · Kissa amber, brass, walnut & cream | light | `#F3EAD8` | `#FAF3E8` | `#1C140C` | `#6B5740` | `#9A4F12` / `#FFF8EE` | `#4A2E18` / `#FAF3E8` |
| ジャズ **Jazz** · Kissa amber, brass, walnut & cream | dark | `#16110C` | `#1E1710` | `#F0E2C8` | `#C4AA88` | `#E0A45A` / `#1A1108` | `#D4B896` / `#1A120C` |
| 夜ジャズ **Jazz Night** · Deep navy & indigo, brass | light | `#E8EDF4` | `#F4F7FB` | `#141A28` | `#4E5A70` | `#8A5A18` / `#FFF8EE` | `#2A3F6E` / `#F4F7FD` |
| 夜ジャズ **Jazz Night** · Deep navy & indigo, brass | dark | `#0A0E18` | `#121826` | `#DCE3F0` | `#9AA8C4` | `#D4A04A` / `#15100A` | `#7EA0E0` / `#0B1220` |
| 東京 **Tokyo** · Clean city day, signal red, JR navy | light | `#F3F4F6` | `#FBFBFC` | `#1A1C1F` | `#5C6168` | `#C41428` / `#FFFFFF` | `#1F4E99` / `#F5F8FF` |
| 東京 **Tokyo** · Clean city day, signal red, JR navy | dark | `#15171A` | `#1C1E22` | `#ECEEF1` | `#A8ADB6` | `#FF4D5A` / `#1A0508` | `#6D93D6` / `#0A1220` |
| 東京ジャズ **Tokyo Jazz** · Dusk city plus brass | light | `#EFE8E0` | `#F7F1EA` | `#1C1714` | `#6A5748` | `#AD461A` / `#FFF8F2` | `#3D4A7A` / `#F4F6FD` |
| 東京ジャズ **Tokyo Jazz** · Dusk city plus brass | dark | `#16141C` | `#1E1B26` | `#EFE6D8` | `#C2AB90` | `#E8A05A` / `#1A1108` | `#8B9AD0` / `#10141F` |
| 東京ナイト **Tokyo Night** · Electric indigo & cyan LED | light | `#ECE8F0` | `#F6F3F8` | `#16141C` | `#5C5668` | `#3E4EC8` / `#FFFFFF` | `#0B7480` / `#F0FFFE` |
| 東京ナイト **Tokyo Night** · Electric indigo & cyan LED | dark | `#0A0A0E` | `#121218` | `#E8E6F0` | `#AAA6B8` | `#7C8CFF` / `#0A0C16` | `#4EC4D8` / `#041416` |
| 東京夜ジャズ **Tokyo Jazz Night** · Neon, brass, rainy blue | light | `#E8E6EF` | `#F4F2F8` | `#16141C` | `#5A5668` | `#8A5A12` / `#FFF8EE` | `#2A4E7A` / `#F3F7FD` |
| 東京夜ジャズ **Tokyo Jazz Night** · Neon, brass, rainy blue | dark | `#0A0C14` | `#12161F` | `#E8E0D0` | `#B8A890` | `#E8B84A` / `#1A1408` | `#4EC8E8` / `#041416` |
| 夜葬送 **Frieren Night** · Blue hour, moonlight, lilac flower fields (RC-08) | light | `#E8EBF2` | `#F5F7FB` | `#121A2B` | `#4F5A70` | `#3A4FA3` / `#F4F6FF` | `#6B4E9B` / `#FBF8FF` |
| 夜葬送 **Frieren Night** · Blue hour, moonlight, lilac flower fields (RC-08) | dark | `#070D14` | `#101A24` | `#E6EEF5` | `#9FB0C2` | `#9FB8FF` / `#070C1C` | `#C9A7F2` / `#150A22` |
| 夜旅路 **Journey Night** · Dusk road, lantern amber, Milky Way (RC-08) | light | `#EFE9E4` | `#FAF6F2` | `#221A24` | `#5F5260` | `#2F4F86` / `#F3F6FC` | `#B04A1A` / `#FFF5EE` |
| 夜旅路 **Journey Night** · Dusk road, lantern amber, Milky Way (RC-08) | dark | `#0C0F1C` | `#151A2C` | `#EFE8DC` | `#B0AA9E` | `#FFB45E` / `#1C1004` | `#7FD1C9` / `#04161A` |
| アキラ **Akira** · Kaneda red, concrete greys & Neo-Tokyo navy (RC-08) | light | `#EBE9E5` | `#F6F5F2` | `#141416` | `#57544F` | `#C1121F` / `#FFFFFF` | `#1E2A44` / `#F6F5F2` |
| アキラ **Akira** · Kaneda red, concrete greys & Neo-Tokyo navy (RC-08) | dark | `#121214` | `#1B1B20` | `#ECEBE8` | `#A9A7A2` | `#FF3B3B` / `#160606` | `#D9D6CF` / `#141416` |
| 夜アキラ **Akira Night** · Neon red & cyan over Neo-Tokyo smog (RC-08) | light | `#E9E7EF` | `#F4F3F8` | `#13121C` | `#55526A` | `#C8102E` / `#FFFFFF` | `#006D77` / `#FFFFFF` |
| 夜アキラ **Akira Night** · Neon red & cyan over Neo-Tokyo smog (RC-08) | dark | `#0B0A12` | `#14121F` | `#ECE9F5` | `#A6A1BF` | `#FF2E4D` / `#12040A` | `#3EE6F0` / `#04161A` |
**Pickers.** Settings → Appearance: Light / Dark / System segment, a live `MiniApp` preview drawn in the selected palette (it cross-fades on change), and seventeen swatches. Each swatch is a mini app in that palette's own colours, with a shared `layoutId` selection ring and a hover lift. Setup step 4 uses the compact swatches. ⌘K lists "Appearance: Light / Dark / Match system" and "Colours: <Romaji> <JP> · <EN>" for every palette that isn't active.

### 16.2 Art palettes (build time)
`tools/extract-art-palettes.py` (Pillow) reads each series' banner and cover and writes `src/app/art-palettes.json`: `{ vivid, accent2, base, deep, soft }` per series. Pixels are hue-bucketed (18 buckets of 20°, saturation-weighted). The top bucket becomes `vivid` and the strongest bucket ≥ 60° away becomes `accent2`, with lightness clamped to 0.32–0.62 so they work on both bases. In the product this runs when a series is added (Rust `image` crate) and is cached with the metadata. A runtime canvas fallback is possible but isn't needed.

### 16.3 Themed backgrounds (`Ambient`)
A fixed layer behind `main` (`src/app/ui/Ambient.tsx`), driven by a tiny store: `useAmbient { focus: seriesId | null, level: "hero" | "calm" }`. Pages declare it with `useAmbientFocus(id, level)`; hover and focus can override it temporarily.

| Layer | Hero (Home spotlight, Series) | Calm (Search, Library, Downloads, Following, Settings) |
|---|---|---|
| Key-art wash | banner, `blur(80px) saturate(1.45)`, scale 1.25, opacity .62 light / .50 dark | same image, opacity .40 / .32 |
| Palette mesh | three radial blobs: `vivid`, `accent2` and `var(--primary)` (so the **mode tints it**), each drifting on a 26–32 s CSS loop | same, lower alpha |
| Veil | `var(--background)` gradient, lighter at the top in hero, which brings the text back to AA | heavier veil |
| Grain | animated SVG noise (overlay, 9% light / 12% dark) | same |
| Parallax | pointer-driven springs, ±14 px | same |

Changing focus cross-fades the old and new layers over 1.1 s (`AnimatePresence`, `MOTION_EASE_OUT`). Hovering a cover on Home retargets after 140 ms and reverts to the spotlight 380 ms after leaving. Continue cards, Library covers, Search genre tiles and Following week-strip cards retarget too. **Contrast:** text never sits on the raw wash. The veil plus the card surfaces keep body text ≥ 4.5:1, and spotlight copy also gets a left `var(--background)` scrim (a bottom scrim on mobile). Reduced motion: no drift, no parallax, instant swaps.

### 16.4 Motion spec
LISS presets (`animated/shared/motion-presets.ts`): `MOTION_EASE_OUT [0.23,1,0.32,1]`, `MOTION_EASE_DRAWER`, `SPRING_SOFT`, `SPRING_LAYOUT`, `SPRING_SNAPPY`, `SPRING_BOUNCE`. Everything goes through `motion/react` (`LazyMotion domMax`, `MotionConfig reducedMotion="user"`).

| Moment | What moves | Timing |
|---|---|---|
| **Mode switch** | Tabs pill springs; a circular **bloom** in the new ink grows from the click point (clip-path) with a faint 220 px 動/画 watermark and a "manga mode" pill, then clears; `--primary` and the ambient mesh cross-fade; the page exits and re-enters (blur slide, sections staggered) | ≈ 0.9 s |
| **Palette / base change** | Every registered colour token transitions; the MiniApp preview cross-fades; the swatch ring slides (`layoutId`) | 700 ms |
| **Ambient retarget** | Old wash and mesh fade out while the new ones fade in; blobs keep drifting | 1.1 s |
| **Cover → Series** | Shared `layoutId="cover-<id>"` morph into the header cover (anime) or the book (manga) | `SPRING_SOFT` |
| **Series scroll** | Art parallax (0.4×) + scale + fade; title lift + fade; compact bar slides in after 430 px; tategaki title moves on its own curve | scroll-linked |
| **Spotlight** | Auto-advances every 8 s (pauses on hover); banner cross-fade with scale/x drift; copy re-staggers with a blur exit; thumbnail progress bar | 0.9 s |
| **Reveals** | Sections stagger 60–100 ms (`staggerItem`: 14 px rise + 4 px blur); GridReveal mosaic on the anime header | on mount |
| **Hover** | Covers: 3D tilt ±7° + moving glare (springs, mouse only); cards and tiles lift 2–3 px | springs |
| **Countdown** | Rolling digits per unit | 1 s tick |
| **Setup** | Step swap = opacity + y with direction (v1.14, D-59: plus an optional pre-blurred copy that fades out, 4 px, when blur effects are on) + progress rail; card height springs in `SetupStepShell`; card enters with a rise (no scale, so the height measure stays exact) | repo pattern (D-41) |
| Route change, dialogs, buttons, numbers, reader, splash | As in RC-01 (blur-slide routes, LISS Dialog/Button/NumberTicker, RTL page turn, Ink splash) | |

### 16.5 Component map (LISS components used)
| Component | Where |
|---|---|
| `navigation/tabs` | Mode switch, sidebar nav, segments (Library, Downloads, Search, Series units, release quality), Settings base picker, Reader layout |
| `action-swap` (Icon, Text, Button) | Mode icons, theme toggle, Follow/Following, pause/resume, readouts |
| `number-ticker` | Downloads stats, sidebar readout |
| `button` (state, ripple) | All actions; Get → Adding → Queued; Save rule; Open Enten |
| `dialog` | Rule editor, Add magnet, Player launch, Add source, source sheet |
| `command-palette` | ⌘K, including Appearance entries |
| `input` | Search, magnet, folders (Settings and Setup), group fields |
| `checkbox`, `accordion` | Settings, Rule dialog, Sync mapping, "Show 18+ sources" |
| **`form/form-stepper`** | Setup flow (custom strategy, blur animation, segmented indicator) |
| **`media/grid-reveal`** | Anime Series header reveal |
| **`surface/avatar`** | Characters strip (initials + silhouette fallback) |
| `skeleton`, `loader`, `text-shimmer`, `ink` | Search loading, player launch, splash |
| `tooltip`, `directional-arrow` | Sidebar gear, **collapsed-rail labels + shortcuts**, source "+n" merge tag, Back buttons |
| **`layout/sortable`** (RC-03) | Installed sources priority (drag handle, keyboard reorder) |
| **`overlay/popover`** (RC-03) | Series tracking chip quick-edit |
| `dialog` `position="right"` (RC-03) | Source detail sheet; centred dialog for Add source |
| `shared/motion-presets` | All Enten-side motion |

Enten-side pieces (in `src/app`): `Ambient`, `ModeBloom`, `Spotlight`, `ContinueCard`, `CoverRow`, `Cover` (tilt + glare), `Book`, `Shelf`, `EpisodeCard`, `ChapterRow`, `ReleasePicker`, `Countdown`/`RollNumber`, `Synopsis`, `Cast`, `CompactBar`, `WeekStrip`, `MiniApp`/`PaletteSwatches`, `SetupBackground`/`KoiPondPlaceholder`; RC-03: `Monogram`, `TrackerMark`, `Toggle`, `HealthBadge`, `Choice`, `TestResult`, `SourceTag`, `TrackingChip`, `TransferReadout` (mini ring), `ModeToggleCompact`.

### 16.6 Prototype stubs (LISS internals not in the shared folder)
Copied verbatim: `src/at/components/ui/animated/**` and LISS `styles.css`. Minimal stand-ins for imports that live elsewhere in the LISS repo: `@/utils/functions/helpers` (`cn`), `@/utils/consts/ease`, `@/utils/consts/env`, `@/types` (incl. `UseMeasureRect`), `GetStrictContext`, hooks (`useHoverCapable`, `useMediaQuery`, `useAncestorHover`, `useMergedRefs`, `useIsomorphicLayout`, `useControlledState`, `useMeasure`, `useVisibleInView`, `useAutoHeight`), `primitives/label`, and `@tanstack/react-router` (`ScriptOnce` → null). (`react-hook-form` was planned for FormStepper; the repo dropped FormStepper for Setup, D-41.) `@dnd-kit/core`, `@dnd-kit/sortable` and `@dnd-kit/utilities` for Sortable (RC-03). No LISS component behaviour was changed.

## 17. Data & storage (local-first)

### 17.1 Decision: no server, everything on the user's disk
Enten has **no backend**. Library, progress, history, rules, sources, sync state and caches all live on the user's machine, and the only network traffic is what the user configured:
- the sources they added
- AniList metadata (anonymous)
- the trackers they connected
- torrent peers
- the update check (F22), which can be turned off

Why:
- **Neutral client.** Like qBittorrent, mpv, Mihon or Jellyfin, Enten is a tool. It doesn't know what anyone searches, adds or downloads.
- **No user data held.** No accounts, no telemetry, no database of anyone's lists to secure, breach or be subpoenaed for. GDPR-style obligations stay minimal, and the privacy policy is one paragraph.
- **No takedown surface.** There is nothing hosted to take down: no index, no mirror, no source list, no user content.
- **Works offline** and costs nothing to run, at any number of users.
- **Cross-device continuity** comes from the trackers the user already uses (§12) and from backup files (F18). An own cloud backend is out of scope (§20).

### 17.2 Layout per OS
Everything lives under Tauri's app data dir (`app_data_dir()`), except the media itself, which lives in the folders the user picked.

| OS | App data root | Media default |
|---|---|---|
| Windows | `%APPDATA%\Enten\` (roaming: db, settings) + `%LOCALAPPDATA%\Enten\` (cache, logs, session) | `%USERPROFILE%\Videos\Enten`, `%USERPROFILE%\Documents\Enten Manga` |
| macOS | `~/Library/Application Support/Enten/` (cache: `~/Library/Caches/Enten/`, logs: `~/Library/Logs/Enten/`) | `~/Movies/Enten`, `~/Documents/Enten Manga` |
| Linux | `~/.local/share/enten/` (`$XDG_DATA_HOME`), cache `~/.cache/enten/`, config may be mirrored at `~/.config/enten/settings.json` | `~/Videos/Enten`, `~/Documents/Enten Manga` |
| Android | app-internal storage (`/data/data/<pkg>/`) for db, settings, session and cache | a user-picked SAF tree (persisted URI); downloads stage in app-specific external storage, then move into the tree (F24) |
| iOS (out of scope, D-61) | app container `Library/Application Support/` | app `Documents/` (visible in Files) |

```
<app data>/
  enten.db            SQLite, WAL mode (enten.db-wal, enten.db-shm)
  settings.json       user preferences (theme, palette, mode, folders, limits…), human-readable, schema-versioned
  session/            librqbit session state (torrents, resume data, DHT cache)
  cache/images/       covers & banners, LRU with a size cap (default 1 GB desktop / 300 MB mobile)
  cache/http/         short-lived source/AniList responses that aren't worth a table (optional)
  logs/               enten.log, rotated 10 × 5 MB; crash-*.txt (F22)
  backups/            auto-backups when no other folder is chosen (F18)
  watch-later/        mpv watch-later files (§5.1)
```
**Secrets** never touch these files. Tracker tokens, Torznab API keys and per-source secret settings go in the OS keychain: Windows Credential Manager, macOS Keychain, Secret Service on Linux, Android Keystore via the Tauri keyring plugin, with Stronghold as the fallback where no keychain exists. A row in the db stores only a `secret_ref` like `enten:source:home-jackett:apikey`.

### 17.3 Database
- **SQLite** through **`sqlx`** with runtime-checked queries (`sqlx::query` / `query_as`). There is no build-time database and no `.sqlx/` cache.
- **WAL mode**, `foreign_keys=ON`, `busy_timeout=5000`, `synchronous=NORMAL`.
- One writer task (an actor); readers come from a small pool.
- **Versioned migrations** in `migrations/NNNN_name.sql`, applied at start-up inside a transaction and recorded in `schema_migrations` (sqlx's `_sqlx_migrations` table is used; the table below documents it). Migrations are forward-only. A newer db on an older app refuses to open with a clear message.
- **One db file**. This replaces the `library.db` / `progress.db` split in v0.5 §10. Library tables are *rebuildable* from disk + `.enten/series.json` sidecars, while user state (progress, history, rules, sources) is *authoritative*. "Rebuild library" truncates and rescans only the rebuildable tables (`files`, `library_items.on_disk_*`).
- **Soft deletes.** `deleted_at` on `library_items`, `follow_rules`, `sources`, `repos` and `history`, so undo and the trash UI work and sync can tell "removed" from "never existed". A janitor purges rows soft-deleted more than 30 days ago. Caches, health samples and the sync queue are hard-deleted.
- **Timestamps** are stored as INTEGER unix ms (UTC). JSON columns are TEXT checked with `json_valid`.

### 17.4 Schema (first draft)

> **docs v1.0:** the MVP adds two small tables (`import_runs`, `intake_items`) in `schema-v4-mvp-additions.sql` (migration 0004). Tables for F35–F63 are drafted, not scheduled, in `schema-v4-polished-draft.sql`.

```sql
-- 0001_init.sql  ·  Enten schema v1 (draft)
PRAGMA foreign_keys = ON;

CREATE TABLE schema_migrations (            -- mirrored by sqlx's _sqlx_migrations
  version     INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  checksum    BLOB NOT NULL,
  applied_at  INTEGER NOT NULL
);

-- ── catalogue ───────────────────────────────────────────────────────────
CREATE TABLE series (
  id              INTEGER PRIMARY KEY,
  mode            TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  anilist_id      INTEGER UNIQUE,
  mal_id          INTEGER,
  kitsu_id        INTEGER,
  format          TEXT,                     -- TV, ONA, MOVIE, MANGA, ONE_SHOT…
  title_romaji    TEXT NOT NULL,
  title_english   TEXT,
  title_native    TEXT,
  title_user      TEXT,                     -- user override, shown first if set
  synonyms        TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(synonyms)),
  status          TEXT,                     -- RELEASING, FINISHED, NOT_YET_RELEASED, HIATUS, CANCELLED
  season          TEXT, season_year INTEGER,
  total_units     INTEGER,                  -- episodes or chapters, if known
  total_volumes   INTEGER,
  cover_url       TEXT, banner_url TEXT, cover_color TEXT,
  palette         TEXT CHECK (palette IS NULL OR json_valid(palette)),   -- art palette for Ambient
  country         TEXT,                     -- JP, KR, CN… (reader default)
  next_airing_at  INTEGER, next_airing_unit REAL,
  incognito       INTEGER NOT NULL DEFAULT 0,          -- F30
  metadata_json   TEXT CHECK (metadata_json IS NULL OR json_valid(metadata_json)),
  metadata_at     INTEGER,                  -- AniList cache time (24 h TTL)
  created_at      INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX series_mode_title ON series(mode, title_romaji);
CREATE INDEX series_mal   ON series(mal_id)   WHERE mal_id   IS NOT NULL;
CREATE INDEX series_kitsu ON series(kitsu_id) WHERE kitsu_id IS NOT NULL;

CREATE TABLE series_aliases (               -- title-matching overrides (F2)
  normalized  TEXT NOT NULL, series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  source      TEXT NOT NULL DEFAULT 'user', -- user | auto
  PRIMARY KEY (normalized, series_id)
);

CREATE TABLE units (                        -- episodes, chapters, volumes
  id          INTEGER PRIMARY KEY,
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('episode','chapter','volume','special')),
  number      REAL NOT NULL,                -- 170.5 allowed
  volume      INTEGER,                      -- chapter → volume link when known
  title       TEXT,
  aired_at    INTEGER,
  duration_s  INTEGER,
  marker      TEXT CHECK (marker IN ('canon','filler','recap','mixed')),   -- F27, NULL = unknown
  marker_src  TEXT,                         -- 'user' | community-list id
  UNIQUE (series_id, kind, number)
);
CREATE INDEX units_series ON units(series_id, kind, number);

-- ── library & files ─────────────────────────────────────────────────────
CREATE TABLE library_items (
  id            INTEGER PRIMARY KEY,
  series_id     INTEGER NOT NULL UNIQUE REFERENCES series(id) ON DELETE CASCADE,
  list_status   TEXT NOT NULL DEFAULT 'current'
                CHECK (list_status IN ('current','planning','completed','paused','dropped','repeating')),
  favourite     INTEGER NOT NULL DEFAULT 0,
  folder        TEXT,                       -- absolute path or SAF URI
  score         REAL,                       -- 0–10 internal scale
  started_at    INTEGER, completed_at INTEGER,
  repeat_count  INTEGER NOT NULL DEFAULT 0,
  tags          TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags)),
  on_disk_units INTEGER NOT NULL DEFAULT 0, on_disk_bytes INTEGER NOT NULL DEFAULT 0,  -- rebuildable (F21)
  added_at      INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  deleted_at    INTEGER
);
CREATE INDEX library_status ON library_items(list_status) WHERE deleted_at IS NULL;

CREATE TABLE torrents (
  id            INTEGER PRIMARY KEY,
  infohash      TEXT NOT NULL UNIQUE,       -- lower-case hex v1 (40) or v2 (64)
  name          TEXT NOT NULL,
  magnet        TEXT,
  source_id     TEXT REFERENCES sources(id) ON DELETE SET NULL,
  release_title TEXT,                       -- raw title as found
  parsed_json   TEXT CHECK (parsed_json IS NULL OR json_valid(parsed_json)),
  save_path     TEXT NOT NULL,
  state         TEXT NOT NULL CHECK (state IN ('metadata','queued','downloading','paused','seeding','completed','error')),
  queue_pos     INTEGER,
  size_bytes    INTEGER, done_bytes INTEGER NOT NULL DEFAULT 0,
  uploaded_bytes INTEGER NOT NULL DEFAULT 0,
  seed_ratio    REAL, seed_hours REAL,      -- per-torrent overrides
  rule_id       INTEGER REFERENCES follow_rules(id) ON DELETE SET NULL,
  error         TEXT,
  added_at      INTEGER NOT NULL, completed_at INTEGER
);
CREATE INDEX torrents_state ON torrents(state, queue_pos);

CREATE TABLE files (
  id          INTEGER PRIMARY KEY,
  path        TEXT NOT NULL UNIQUE,         -- absolute path or SAF document URI
  size_bytes  INTEGER NOT NULL,
  mtime       INTEGER NOT NULL,
  hash        TEXT,                         -- fast hash (xxh3 of first/last 1 MiB + size) for move detection
  series_id   INTEGER REFERENCES series(id) ON DELETE SET NULL,
  unit_id     INTEGER REFERENCES units(id)  ON DELETE SET NULL,
  torrent_id  INTEGER REFERENCES torrents(id) ON DELETE SET NULL,
  quality     TEXT CHECK (quality IS NULL OR json_valid(quality)),   -- {res, codec, group, version, bd}
  superseded_by INTEGER REFERENCES files(id) ON DELETE SET NULL,     -- F25 upgrades
  origin      TEXT NOT NULL DEFAULT 'download' CHECK (origin IN ('download','manual','import')),
  seen_at     INTEGER NOT NULL              -- last scan that saw it
);
CREATE INDEX files_unit   ON files(unit_id);
CREATE INDEX files_series ON files(series_id);
CREATE INDEX files_hash   ON files(hash);

-- ── progress & history ──────────────────────────────────────────────────
CREATE TABLE progress (                     -- authoritative per-unit state
  unit_id      INTEGER PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
  position_s   REAL,                        -- anime: seconds
  page         INTEGER, pages INTEGER,      -- manga
  fraction     REAL NOT NULL DEFAULT 0 CHECK (fraction BETWEEN 0 AND 1),
  completed    INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER,
  updated_at   INTEGER NOT NULL
);

CREATE TABLE history (                      -- F19
  id          INTEGER PRIMARY KEY,
  unit_id     INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  event       TEXT NOT NULL CHECK (event IN ('started','completed','storage_deleted','upgraded')),
  at          INTEGER NOT NULL,
  device      TEXT,
  player      TEXT,                         -- mpv | vlc | mpc-hc | reader | android:<pkg>
  deleted_at  INTEGER
);
CREATE INDEX history_at ON history(at DESC) WHERE deleted_at IS NULL;
CREATE INDEX history_series ON history(series_id, at DESC);

-- ── following, rules & release preferences ─────────────────────────────
CREATE TABLE release_prefs (                -- NULL series_id = global defaults per mode (F25)
  id            INTEGER PRIMARY KEY,
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  series_id     INTEGER UNIQUE REFERENCES series(id) ON DELETE CASCADE,
  groups        TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(groups)),   -- [{name, fallback_after_min}]
  resolution    TEXT, codec_include TEXT, codec_exclude TEXT,
  audio         TEXT,                        -- 'any' | 'dual' | 'jp'
  sub_lang      TEXT,
  keywords_in   TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(keywords_in)),
  keywords_out  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(keywords_out)),
  min_seeders   INTEGER, trusted_only INTEGER,
  batch_policy  TEXT CHECK (batch_policy IN ('never','when_behind','prefer_finished')),
  upgrade_v2    INTEGER NOT NULL DEFAULT 1,
  upgrade_group INTEGER NOT NULL DEFAULT 1,
  upgrade_bd    INTEGER NOT NULL DEFAULT 0,
  upgrade_window_h INTEGER NOT NULL DEFAULT 6,
  prefer_volumes INTEGER                     -- manga
);
CREATE UNIQUE INDEX release_prefs_global ON release_prefs(mode) WHERE series_id IS NULL;

CREATE TABLE follow_rules (
  id            INTEGER PRIMARY KEY,
  series_id     INTEGER NOT NULL UNIQUE REFERENCES series(id) ON DELETE CASCADE,
  enabled       INTEGER NOT NULL DEFAULT 1,
  search_terms  TEXT NOT NULL CHECK (json_valid(search_terms)),
  source_ids    TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(source_ids)),  -- [] = all auto-download sources
  start_from    REAL,
  save_template TEXT,
  last_poll_at  INTEGER, last_grab_at INTEGER,
  created_at    INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  deleted_at    INTEGER
);
CREATE INDEX rules_enabled ON follow_rules(enabled) WHERE deleted_at IS NULL;

CREATE TABLE rule_decisions (               -- dry run / "why did it skip?" log, 14-day retention
  id INTEGER PRIMARY KEY, rule_id INTEGER NOT NULL REFERENCES follow_rules(id) ON DELETE CASCADE,
  infohash TEXT, title TEXT NOT NULL, decision TEXT NOT NULL CHECK (decision IN ('grab','skip','upgrade')),
  reason TEXT NOT NULL, at INTEGER NOT NULL
);
CREATE INDEX rule_decisions_rule ON rule_decisions(rule_id, at DESC);

-- ── sources ─────────────────────────────────────────────────────────────
CREATE TABLE repos (
  url          TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  public_key   TEXT,                        -- pinned on first add (TOFU); NULL = unsigned
  signed       INTEGER NOT NULL DEFAULT 0,
  index_json   TEXT CHECK (index_json IS NULL OR json_valid(index_json)),
  etag         TEXT, fetched_at INTEGER,
  added_at     INTEGER NOT NULL, deleted_at INTEGER
);

CREATE TABLE sources (
  id            TEXT PRIMARY KEY,           -- manifest id, e.g. "example.hikari" or "user.rss.<hash>"
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga','both')),
  type          TEXT NOT NULL CHECK (type IN ('rss','torznab','json','html','extension')),  -- v1.9: a new migration widens this to 'wasm' and rewrites old rows (CHANGELOG v1.9 → Code follow-up)
  name          TEXT NOT NULL,
  version       TEXT,
  repo_url      TEXT REFERENCES repos(url) ON DELETE SET NULL,   -- NULL = user-added
  manifest_json TEXT NOT NULL CHECK (json_valid(manifest_json)),
  manifest_sha  TEXT,
  enabled       INTEGER NOT NULL DEFAULT 1,
  priority      INTEGER NOT NULL,           -- drag order within mode, 0 = top
  settings_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings_json)),  -- categories, trusted_only, min_seeders, auto_download…
  secret_ref    TEXT,                       -- keychain key; never the secret itself
  installed_at  INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  deleted_at    INTEGER
);
CREATE INDEX sources_mode_priority ON sources(mode, priority) WHERE deleted_at IS NULL;

CREATE TABLE source_health (                -- ring buffer: keep last 24 per source
  id         INTEGER PRIMARY KEY,
  source_id  TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  at         INTEGER NOT NULL,
  ok         INTEGER NOT NULL,
  latency_ms INTEGER,
  http_status INTEGER,
  error      TEXT
);
CREATE INDEX source_health_src ON source_health(source_id, at DESC);

CREATE TABLE search_cache (
  source_id  TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  query_key  TEXT NOT NULL,                 -- sha256(normalized query + category + page)
  results    TEXT NOT NULL CHECK (json_valid(results)),
  fetched_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (source_id, query_key)
);
CREATE INDEX search_cache_exp ON search_cache(expires_at);

-- ── sync / tracking (§12) ───────────────────────────────────────────────
CREATE TABLE sync_accounts (                -- tokens live in the keychain, never here
  service     TEXT PRIMARY KEY CHECK (service IN ('anilist','mal','kitsu')),
  user_id     TEXT, username TEXT,
  score_format TEXT,                        -- e.g. POINT_100
  is_primary  INTEGER NOT NULL DEFAULT 0,
  secret_ref  TEXT NOT NULL,
  token_expires_at INTEGER,
  connected_at INTEGER NOT NULL, last_sync_at INTEGER
);
CREATE UNIQUE INDEX sync_one_primary ON sync_accounts(is_primary) WHERE is_primary = 1;

CREATE TABLE sync_mappings (                -- which mode goes to which service (per-series remote ids live in sync_entries)
  mode       TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  service    TEXT NOT NULL REFERENCES sync_accounts(service) ON DELETE CASCADE,
  PRIMARY KEY (mode, service)
);

CREATE TABLE sync_entries (                 -- last known remote state per series per service (for 3-way diff)
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  service     TEXT NOT NULL REFERENCES sync_accounts(service) ON DELETE CASCADE,
  remote_id   TEXT NOT NULL,
  synced_json TEXT NOT NULL CHECK (json_valid(synced_json)),  -- {progress, status, score, started, completed, repeat}
  synced_at   INTEGER NOT NULL,
  PRIMARY KEY (series_id, service)
);

CREATE TABLE sync_queue (
  id          INTEGER PRIMARY KEY,
  service     TEXT NOT NULL REFERENCES sync_accounts(service) ON DELETE CASCADE,
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  field       TEXT NOT NULL,                -- progress | status | score | dates | repeat
  value_json  TEXT NOT NULL CHECK (json_valid(value_json)),
  attempts    INTEGER NOT NULL DEFAULT 0,
  next_try_at INTEGER NOT NULL,
  last_error  TEXT,
  created_at  INTEGER NOT NULL,
  UNIQUE (service, series_id, field)        -- dedupe: newer write replaces older
);
CREATE INDEX sync_queue_due ON sync_queue(next_try_at);

CREATE TABLE sync_conflicts (
  id          INTEGER PRIMARY KEY,
  service     TEXT NOT NULL REFERENCES sync_accounts(service) ON DELETE CASCADE,
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  field       TEXT NOT NULL,
  local_json  TEXT NOT NULL, local_at INTEGER NOT NULL,
  remote_json TEXT NOT NULL, remote_at INTEGER NOT NULL,
  resolution  TEXT CHECK (resolution IN ('local','remote','dismissed')),
  resolved_at INTEGER,
  created_at  INTEGER NOT NULL
);
CREATE INDEX sync_conflicts_open ON sync_conflicts(created_at) WHERE resolution IS NULL;

CREATE TABLE sync_log (                     -- Activity tab, 90-day retention
  id INTEGER PRIMARY KEY, service TEXT NOT NULL, series_id INTEGER, what TEXT NOT NULL,
  ok INTEGER NOT NULL, at INTEGER NOT NULL
);

-- ── notifications & misc ────────────────────────────────────────────────
CREATE TABLE notifications (
  id         INTEGER PRIMARY KEY,
  kind       TEXT NOT NULL,                 -- release_grabbed | download_done | source_unhealthy | disk_low | sync_conflict | update_available | backup_failed
  series_id  INTEGER REFERENCES series(id) ON DELETE CASCADE,
  payload    TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload)),
  read_at    INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX notifications_recent ON notifications(created_at DESC);

CREATE TABLE community_lists (              -- F27 optional filler/recap lists, same trust model as repos
  url TEXT PRIMARY KEY, name TEXT NOT NULL, public_key TEXT, fetched_at INTEGER, added_at INTEGER NOT NULL
);

CREATE TABLE app_state (                    -- small internal key/values (cursors, last-run times); user prefs stay in settings.json
  key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL
);
```
Notes:
- `sources.mode` may be `both` (one installed plugin, categories filtered by the current mode). This is a 0.6.1 correction.
- Safety tables (`torrent_files`, `safety_events`, `safety_blocklist`) are migration `0002_safety` (`docs/reference/schema-v2-safety.sql`).
- `series` rows exist for anything Enten has seen (search matches, calendar), not only for the library. `library_items` marks what the user keeps.
- `ON DELETE CASCADE` from `series` is only used by the janitor. The UI never hard-deletes a series that has history.
- Expected sizes: 5,000-series library + 3 years of history < 50 MB.

### 17.5 Backup and restore (F18)
- **Snapshot:** `VACUUM INTO '<tmp>/enten.db'` produces a consistent, compacted copy without stopping the app (WAL-safe).
- **Package:** `Enten-YYYY-MM-DD-HHmm.enten-backup` is a zip of:
  - `enten.db`
  - `settings.json`
  - `manifest.json`: `{format: 1, app: "0.6.0", schema: 1, created_at, device, counts{…}, sha256{file: hash}}`

  It excludes the image cache, the librqbit session, logs and every keychain secret. Secret refs are kept, so the UI knows what to ask for again.
- **Restore:**
  1. Unzip to a temporary location.
  2. Verify the hashes.
  3. Open the db read-only and check `schema_migrations`.
  4. Run the forward migrations on the copy.
  5. Show the summary and get confirmation.
  6. Atomically swap the files on the next launch.
  7. Rescan the media folders: paths that no longer exist are marked missing, not deleted.
- **Automatic backups** (built 29 Dec 2026): weekly by default (`storage.backupEvery`: day, week, month or off), keeping the last 5 (`storage.backupKeep`, 1–50), plus one before every schema migration and before every restore, of which the last 2 each stay. They are normal `.enten-backup` files in `<app data>/backups`, named `…-auto`, `…-before-update` and `…-before-restore`. Enten looks three minutes after it opens and then every 20 minutes, and waits while its player plays. *Settings → General → Backups* lists them, saves one anywhere, and goes back to one: what is in it is shown first, and it takes its place when Enten restarts. A file is written beside its place and then renamed, so one with that name is always whole. When the one before a restore or an update cannot be made, that is logged and the rest goes on.
  - **A folder you pick** (`storage.backupFolder`) gets the ones that are made because it was time; the ones before an update or a restore stay in `<app data>/backups`. Picking it makes a backup there at once, and the folder counts only when that worked. Several computers can share one: each only counts and lets go of its own, and the list says which computer each is from.
  - **When that folder is not there** (an unplugged drive), it is never made: the backup goes to `<app data>/backups` until it is back, and then it gets its own.
  - **One that did not go well is told**: a message once (`enten:backup-looked`), a line in *Settings → General → Backups*, and one in *To do* on Home, until it is well again.
- **Mihon / Aniyomi files (F34)** are a different format (gzip protobuf `.tachibk`). Settings → Backup and Setup → Restore accept them on a dedicated path: see `docs/reference/mihon-compat.md` and §17.5.1.

### 17.5.1 Mihon / Aniyomi backups (F34)

`.tachibk` import and export, the source-ID formula, the repo `index.pb` layout, tracker id mapping and the post-MVP Suwayomi bridge are specified in [`mihon-compat.md`](mihon-compat.md). This path is next to F18, not inside the `.enten-backup` zip. Media, secrets and APKs are never in the file.

### 17.6 What never leaves the device
Search queries, the source list, library, history and files stay local. Trackers receive only the fields in §12.4 for mapped modes, and nothing for incognito series. AniList metadata requests carry titles/ids only, with no account. The updater sends the app version and platform. **Optional third-party calls added in docs v1.0** (AniSkip, trace.moe, SauceNAO, ntfy, an iroh relay, trailer embeds, model downloads, a remote engine) are all **off or click-to-confirm by default**, each has a switch and a description of exactly what it sends, and they are tabulated, with their limits and terms, in `polished-features.md` §3. Incognito series never trigger an optional lookup (cache only).

## 18. Writing a source (source developer kit)

This section is for people who publish sources. Enten itself ships none (§6.1). A source is a **JSON manifest** validated by the published schema [`schema/source-manifest.v1.json`](schema/source-manifest.v1.json) (JSON Schema 2020-12). Repositories publish an index validated by [`schema/repo-index.v1.json`](schema/repo-index.v1.json). Every example below is in `schema/examples/` and validates against the schema. The hosts are fictional (`*.example`, `feeds.example.net`), except the LAN Prowlarr address, and keys and hashes are placeholders.

### 18.1 Manifest types
| `type` | Use it for | What you write | What Enten does for you |
|---|---|---|---|
| `rss` | Sites with an RSS/Atom search feed | `endpoints.search` / `endpoints.rss` templates, categories | Parses RSS 2.0/Atom and maps `enclosure`, `torrent:*`, `nyaa:*` fields (seeders, leechers, downloads, infoHash, categoryId, category, size, trusted, remake, comments) and `magnet:` links automatically; `Yes`/`No` booleans; synthesizes a magnet from an infohash when needed |
| `torznab` | Jackett, Prowlarr or any Torznab endpoint | the base URL; the API key comes from a `secret` setting | `t=caps` on Test (fills categories and capabilities), `t=search`, offset paging, `torznab:attr` mapping |
| `json` | Sites with a JSON API | endpoints + `fields` as **JSONPath** (RFC 9535) | Requests, paging, transforms, rate limits |
| `html` (**new in v0.6**) | Sites with only HTML result pages | endpoints + `fields` as **CSS selectors** (`items` = one row) with `attr`, `regex` and `transform` | Fetches, parses with a real HTML5 parser (`scraper`/`html5ever`), and does not run JavaScript |
| `wasm` (v1.x; old name `extension`) | Sites that need logic (tokens, multi-step, mirror pages) | the manifest plus a WASM component, shipped as a signed `.enten` (§18.9, `enten-package.md`) | Runs it under the limits in `enten-package.md` §4 and the hosts in `permissions` |

**`kind`** (v1.9, optional, default `torrent`): `torrent` results carry a magnet / `.torrent` / infohash; `ddl` results carry file links (`fields.link`) for the HTTP downloader (F64). Any type can declare either.

**Choose the simplest type that works.** A site with RSS should use `rss` even if it also has HTML pages.

### 18.2 Common fields
- **Identity:** `schema` (= 1), `id` (reverse-domain style, stable forever), `name` (≤ 40 chars), `version` (semver of the manifest), `minApp`, `mode` (`anime`, `manga` or `both`; with `both`, every category must say its mode), `lang` (BCP 47 or `multi`), `nsfw`, and `icon` (`glyph` + `hue` for the generated tile; site logos are not allowed).
- **Placeholders** in any template:

  | Placeholder | Value |
  |---|---|
  | `{base}` | `endpoints.base` |
  | `{query}` | the normalized user query |
  | `{category}` / `{categories}` | one id / comma-joined ids |
  | `{page}` `{offset}` `{limit}` `{cursor}` | paging |
  | `{apikey}` | the `apikey` secret setting |
  | `{season}` `{episode}` | from the rule, when searching for one unit |
  | `{setting.<key>}` | any user setting |

  Values are URL-encoded; `{raw:name}` skips encoding. Secrets are resolved from the OS keychain at request time and never logged (redacted as `•••`).
- **Categories:** `[{id, label, mode?, kind?, default?}]`. `default: true` means the category is pre-checked when the source is installed.
- **Settings:** user-editable inputs shown in the source sheet: `string`, `secret`, `boolean`, `select`, `number`. Use them for API keys, filters or mirrors. Headers cannot hold `Cookie`/`Authorization`; credentials only ever come from settings.
- **Pagination:** `style` is `none`, `page`, `offset` or `cursor`, with `start`, `pageSize`, `maxPages` (≤ 10, default 2), `cursor` (a field spec for cursor style) and `stopWhenFewer`.
- **Limits:** `rps` (default 1, max 5; Enten clamps internet hosts to ≤ 1 unless the user raises it), `burst`, `maxConcurrent`, `timeoutMs` (500–20,000), `cacheSec`, `pollMinMin` (the minimum rss poll interval, default 15). The host enforces them, so a manifest can lower them but never bypass them.
- **Permissions:** `hosts` lists every host the source may contact. It defaults to the host of `endpoints.base`, and any redirect elsewhere fails.
- **Capabilities** drive the UI and aggregation (§6.5): `search`, `rss`, `infohash`, `magnet`, `torrent`, `seeders`, `leechers`, `size`, `trusted`, `remake`, `batches`, `paging`, `categories`, `details`.
- **Field specs** (`json` / `html`): either a bare string (JSONPath or CSS selector), or `{path | selector, attr, regex, group, transform[], format, truthy[], default}`. Transforms run in order:

  | Transform | Does |
  |---|---|
  | `trim` | strips whitespace |
  | `int` / `float` / `bool` | converts the type |
  | `size` | parses "1.4 GiB" / "712 MB" into bytes |
  | `date` | RFC 3339/2822 auto-detect, or `format` |
  | `unix` / `unix_ms` | epoch seconds / milliseconds to a date |
  | `absolute_url` | resolves a relative link |
  | `magnet_to_infohash` | extracts the infohash from a magnet link |
  | `lower` | lower-cases |

  `fields` must give `title` plus at least one of `magnet`, `torrent` or `infohash`.

### 18.3 Example: `rss`
```json
{
  "$schema": "../source-manifest.v1.json",
  "schema": 1,
  "id": "user.feeds-example-net",
  "name": "Feeds Example (RSS)",
  "version": "1.0.0",
  "mode": "anime",
  "lang": "en",
  "type": "rss",
  "icon": { "glyph": "Fe", "hue": 190 },
  "endpoints": {
    "base": "https://feeds.example.net",
    "search": "{base}/rss?q={query}&c={category}&f={setting.filter}",
    "rss": "{base}/rss?c={category}"
  },
  "categories": [
    { "id": "1_2", "label": "English-translated", "default": true },
    { "id": "1_4", "label": "Raw" }
  ],
  "settings": [
    { "key": "filter", "label": "Filter", "type": "select", "default": "0",
      "options": [ { "value": "0", "label": "No filter" }, { "value": "2", "label": "Trusted only" } ] }
  ],
  "capabilities": ["search", "rss", "infohash", "seeders", "size", "trusted", "categories"],
  "limits": { "rps": 1, "timeoutMs": 4000, "cacheSec": 60 }
}
```

### 18.4 Example: `torznab` (a user's own Prowlarr, both modes)
```json
{
  "$schema": "../source-manifest.v1.json",
  "schema": 1,
  "id": "user.home-prowlarr",
  "name": "Home Prowlarr",
  "version": "1.0.0",
  "mode": "both",
  "lang": "multi",
  "type": "torznab",
  "icon": { "glyph": "Pw", "hue": 30 },
  "endpoints": {
    "base": "http://192.168.1.20:9696/2",
    "search": "{base}/api?t=search&q={query}&cat={categories}&offset={offset}&limit={limit}&apikey={apikey}",
    "rss": "{base}/api?t=search&cat={categories}&apikey={apikey}",
    "caps": "{base}/api?t=caps&apikey={apikey}"
  },
  "categories": [
    { "id": "5070", "label": "TV/Anime", "mode": "anime", "default": true },
    { "id": "7030", "label": "Books/Comics", "mode": "manga", "default": true }
  ],
  "settings": [ { "key": "apikey", "label": "API key", "type": "secret", "required": true, "help": "Prowlarr → Settings → General → API Key" } ],
  "pagination": { "style": "offset", "start": 0, "pageSize": 100, "maxPages": 2 },
  "capabilities": ["search", "rss", "infohash", "magnet", "seeders", "leechers", "size", "paging", "categories"],
  "permissions": { "hosts": ["192.168.1.20:9696"] },
  "limits": { "rps": 2, "timeoutMs": 8000, "cacheSec": 60 }
}
```

### 18.5 Example: `json` (JSONPath)
```json
{
  "$schema": "../source-manifest.v1.json",
  "schema": 1,
  "id": "example.hikari",
  "name": "Hikari Index",
  "description": "Fansub releases, episodes and batches.",
  "version": "1.4.3",
  "minApp": "0.6.0",
  "mode": "anime",
  "lang": "multi",
  "type": "json",
  "icon": { "glyph": "Hk", "hue": 340 },
  "homepage": "https://hikari.example",
  "endpoints": {
    "base": "https://api.hikari.example",
    "search": "{base}/v2/search?q={query}&cat={category}&page={page}&per_page=50",
    "rss": "{base}/v2/latest?cat={category}",
    "details": "https://hikari.example/t/{id}"
  },
  "categories": [
    { "id": "episodes", "label": "Episodes", "kind": "single", "default": true },
    { "id": "batches", "label": "Batches", "kind": "batch", "default": true }
  ],
  "fields": {
    "items": "$.results[*]",
    "title": "$.name",
    "infohash": { "path": "$.hash", "transform": ["lower"] },
    "magnet": "$.links.magnet",
    "size": { "path": "$.size_bytes", "transform": ["int"] },
    "seeders": { "path": "$.stats.seeders", "transform": ["int"] },
    "leechers": { "path": "$.stats.leechers", "transform": ["int"] },
    "published": { "path": "$.created_at", "transform": ["date"] },
    "trusted": { "path": "$.uploader.trusted", "transform": ["bool"] },
    "category": "$.category"
  },
  "pagination": { "style": "page", "start": 1, "pageSize": 50, "maxPages": 3 },
  "capabilities": ["search", "rss", "infohash", "magnet", "seeders", "leechers", "size", "trusted", "batches", "paging"],
  "limits": { "rps": 1, "timeoutMs": 4000, "cacheSec": 60 }
}
```

### 18.6 Example: `html` (CSS selectors)
The selectors in `items` match one row each. Field selectors are relative to that row, and `:scope` is the row itself. In this example, `trusted` comes from a class on the row.
```json
{
  "$schema": "../source-manifest.v1.json",
  "schema": 1,
  "id": "example.tankobon",
  "name": "Tankōbon Index",
  "description": "Scanlated and digital manga volumes and chapters.",
  "version": "2.1.0",
  "minApp": "0.6.0",
  "mode": "manga",
  "lang": "en",
  "type": "html",
  "icon": { "glyph": "Tk", "hue": 150 },
  "endpoints": {
    "base": "https://tankobon.example",
    "search": "{base}/search?q={query}&cat={category}&p={page}",
    "rss": "{base}/feed.xml?cat={category}"
  },
  "request": { "accept": "text/html" },
  "categories": [
    { "id": "lit-en", "label": "English-translated", "default": true },
    { "id": "lit-raw", "label": "Raw" }
  ],
  "fields": {
    "items": "table.results > tbody > tr",
    "title": { "selector": "td.name a:not(.comments)", "attr": "title", "transform": ["trim"] },
    "magnet": { "selector": "td.links a[href^='magnet:']", "attr": "href" },
    "infohash": { "selector": "td.links a[href^='magnet:']", "attr": "href", "transform": ["magnet_to_infohash"] },
    "torrent": { "selector": "td.links a[href$='.torrent']", "attr": "href", "transform": ["absolute_url"] },
    "size": { "selector": "td.size", "transform": ["size"] },
    "seeders": { "selector": "td.seeders", "transform": ["int"] },
    "leechers": { "selector": "td.leechers", "transform": ["int"] },
    "published": { "selector": "td.date", "attr": "data-timestamp", "transform": ["unix"] },
    "trusted": { "selector": ":scope", "attr": "class", "regex": "\\b(trusted)\\b", "transform": ["bool"], "truthy": ["trusted"] },
    "details": { "selector": "td.name a:not(.comments)", "attr": "href", "transform": ["absolute_url"] }
  },
  "pagination": { "style": "page", "start": 1, "pageSize": 75, "maxPages": 2 },
  "capabilities": ["search", "rss", "infohash", "magnet", "torrent", "seeders", "leechers", "size", "trusted", "paging", "details"],
  "limits": { "rps": 0.5, "timeoutMs": 5000, "cacheSec": 120 }
}
```

### 18.7 The `enten-source` CLI
A single Rust binary built from the **same `core::sources` crate as the app**, so what passes locally behaves identically in Enten. It's distributed through GitHub Releases and `cargo install enten-source`.

| Command | What it does |
|---|---|
| `enten-source init [--type rss\|torznab\|json\|html] [--mode anime\|manga] <id>` | Scaffolds `<id>.json` with `$schema`, placeholders and TODOs, plus `fixtures/` and a README |
| `enten-source validate <file\|dir>…` | Schema check plus semantic lints: unknown placeholders; selectors that can't match; `hosts` covering every endpoint; semver bump versus the published version; `minApp`; icon glyph length. Exits 0, 1 (errors) or 2 (warnings with `--strict`). |
| `enten-source test <manifest> --query "<q>" [--category id] [--pages n] [--live \| --fixture dir] [--record dir] [--json]` | Runs a real search through the host's rate limiter and prints a parsed results table (title, parsed episode/chapter, infohash, size, seeders, date). It also shows coverage per field (e.g. `seeders 75/75`, `trusted 0/75 ⚠`). `--record` saves the responses as fixtures so CI never needs the live site; `--fixture` replays them. |
| `enten-source probe <manifest>` | Runs the health check exactly as the app does (§6.4): latency, status, and caps for Torznab |
| `enten-source bench <manifest> --query … [-n 10]` | p50/p95 latency, bytes, and parse time per page, all inside the rate limit (it never floods; `-n` runs are spaced by `1/rps`) |
| `enten-source keygen --out signing.key` | Creates an ed25519 key pair and prints the public key in `ed25519:` form |
| `enten-source sign <file\|dir> --key <path\|env:VAR>` | Computes sha256, signs the JCS (RFC 8785) canonical form, and writes `checksum` + `signature` |
| `enten-source build-index <dir> --name "…" --out dist/index.min.json [--key …]` | Collects the manifests, checks that ids are unique, writes a minified, sorted, signed index (§18.8), and copies the manifests to `dist/plugins/` |

### 18.8 Repositories
Remote community catalogues use the Keiyoushi-style **`index.pb`** (gzip protobuf) described in F34 / `mihon-compat.md` §5. A single index can list Mihon APKs (`resources.apkUrl`) and Enten packages (`resources.entenUrl` + `entenSha256`); Enten never downloads APKs. Local folder repos, the CLI and Enten-only catalogues still use the signed **`index.min.json`** below (`repo-index.v1.json`).

**Repo index** (`index.min.json`, schema `repo-index.v1.json`):
```json
{
  "$schema": "../repo-index.v1.json",
  "schema": 1,
  "name": "Community Repo",
  "homepage": "https://community-repo.example",
  "updated": "2026-11-23T08:00:00Z",
  "publicKey": "ed25519:AAAAC3NzaC1lZDI1NTE5AAAAIEXAMPLEEXAMPLEEXAMPLEEXAMPLE=",
  "plugins": [
    { "id": "example.hikari", "name": "Hikari Index", "version": "1.4.3", "minApp": "0.6.0", "mode": "anime", "lang": "multi", "type": "json", "nsfw": false, "kind": "torrent index", "icon": { "glyph": "Hk", "hue": 340 }, "manifest": "plugins/example.hikari.json", "sha256": "1111111111111111111111111111111111111111111111111111111111111111" },
    { "id": "example.tankobon", "name": "Tankōbon Index", "version": "2.1.0", "minApp": "0.6.0", "mode": "manga", "lang": "en", "type": "html", "nsfw": false, "kind": "torrent index", "icon": { "glyph": "Tk", "hue": 150 }, "manifest": "plugins/example.tankobon.json", "sha256": "2222222222222222222222222222222222222222222222222222222222222222" }
  ],
  "signature": "ed25519:EXAMPLESIGNATUREEXAMPLESIGNATUREEXAMPLESIGNATURE=="
}
```
- **Trust.**
  - When a user adds a repo, Enten pins its `publicKey` (trust on first use).
  - Each later fetch must verify against that key. A changed key means a hard stop and a warning, unless the old key announced the new one as `nextPublicKey` in a signed index.
  - Each manifest's sha256 must match its index entry.
  - An unsigned repo works, but shows "unsigned" and asks for confirmation on every install.
- **Versioning.**
  - `version` is semver. Enten updates when the index version is higher, and the user approves updates that add `hosts` or `settings`.
  - Plugins whose `minApp` is newer than the running app are shown as "Needs Enten x.y".
  - `deprecated` entries offer to uninstall.
  - A manifest `id` never changes; renaming a site means a new `name`, not a new `id`.
- **Repo template** (`enten-source-repo-template`, on GitHub):
```
repo/
  sources/<id>.json            one manifest per source
  fixtures/<id>/*.json|html    recorded responses (from `enten-source test --record`)
  .github/workflows/publish.yml
  README.md                    legal note + how to add the repo URL in Enten
```
```yaml
# .github/workflows/publish.yml
name: publish
on: { push: { branches: [main] }, pull_request: {}, schedule: [{ cron: "0 6 * * 1" }] }
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: enten-example/setup-enten-source@v1          # installs the CLI (placeholder action name)
      - run: enten-source validate sources/ --strict
      - run: enten-source test sources/ --fixture fixtures/   # replays the recorded queries; offline, deterministic
      - if: github.event_name == 'schedule'
        run: enten-source probe sources/ || true            # weekly live smoke test; reports, never blocks
      - if: github.ref == 'refs/heads/main' && github.event_name == 'push'
        env: { ENTEN_SIGNING_KEY: "${{ secrets.ENTEN_SIGNING_KEY }}" }
        run: |
          enten-source sign sources/ --key env:ENTEN_SIGNING_KEY
          enten-source build-index sources/ --name "My Repo" --out dist/index.min.json --key env:ENTEN_SIGNING_KEY
      - if: github.ref == 'refs/heads/main' && github.event_name == 'push'
        uses: actions/upload-pages-artifact@v3
        with: { path: dist }
  deploy:
    if: github.ref == 'refs/heads/main' && github.event_name == 'push'
    needs: build
    permissions: { pages: write, id-token: write }
    environment: github-pages
    runs-on: ubuntu-latest
    steps: [ { uses: actions/deploy-pages@v4 } ]
```
The users then add `https://<user>.github.io/<repo>/index.min.json` in Sources → Browse → Add repository. The signing key lives only in the repository secret. CI never runs live searches on pushes, only replays fixtures, so publishing a repo doesn't hammer the sites.

**Responsibility.** Repo maintainers decide what they list. Enten doesn't curate, review or host repos and has no "official" repo. The template README carries the same legal note as the app (§6.1).

### 18.9 WASM sources (v1.x Arc 4: ABI sketch)
**v1.9:** the authoritative contract is `enten-package.md` §4 (worlds `enten:source@1`, `enten:anime-source@1`, `enten:manga-source@1`; no WASI; fuel + epoch + memory limits; packaging and signatures). The torrent-shaped world below stays valid as `enten:source@1`.

For sites that a declarative manifest can't describe. The module targets the WebAssembly component model and implements the WIT world below. It runs in `wasmtime` with fuel and memory limits (64 MB, 2 s CPU per call). Its only I/O is `host.fetch`, which goes through the same rate limiter, the `hosts` allowlist and the response cache. There is no filesystem, clock skew, threads or sockets.
```wit
package enten:source@1.0.0;

interface types {
  record query { text: string, category: option<string>, page: u32, season: option<u32>, episode: option<f32> }
  record release {
    title: string, magnet: option<string>, torrent-url: option<string>, infohash: option<string>,
    size-bytes: option<u64>, seeders: option<u32>, leechers: option<u32>,
    published-unix: option<s64>, trusted: option<bool>, category: option<string>, details-url: option<string>,
  }
  record probe-result { ok: bool, latency-ms: u32, note: option<string> }
  variant source-error { network(string), parse(string), rate-limited(u32), unsupported }
}

interface host {
  use types.{source-error};
  record http-request { method: string, url: string, headers: list<tuple<string, string>>, body: option<list<u8>> }
  record http-response { status: u16, headers: list<tuple<string, string>>, body: list<u8> }
  fetch: func(req: http-request) -> result<http-response, source-error>;   // allowlisted + rate-limited by Enten
  setting: func(key: string) -> option<string>;                            // incl. secrets, never loggable
  log: func(level: u8, msg: string);
}

world source {
  use types.{query, release, probe-result, source-error};
  import host;
  export search: func(q: query) -> result<list<release>, source-error>;
  export latest: func(category: option<string>, since-unix: s64) -> result<list<release>, source-error>;
  export probe: func() -> result<probe-result, source-error>;
}
```
Manifest side (validates today; the loader ships later):
```json
{
  "$schema": "../source-manifest.v1.json",
  "schema": 1,
  "id": "example.lumiere",
  "name": "Lumière",
  "description": "Needs a signed request token per search, so it ships as a sandboxed WASM source (v1.x).",
  "version": "0.6.4",
  "minApp": "1.2.0",
  "mode": "anime",
  "lang": "fr",
  "type": "wasm",
  "icon": { "glyph": "Lu", "hue": 260 },
  "endpoints": { "base": "https://lumiere.example" },
  "permissions": { "hosts": ["lumiere.example", "api.lumiere.example"] },
  "wasm": { "module": "lumiere.wasm", "sha256": "0000000000000000000000000000000000000000000000000000000000000000", "abi": "enten:source@1" },
  "capabilities": ["search", "rss", "infohash", "magnet", "seeders", "size"],
  "limits": { "rps": 1, "timeoutMs": 4000 }
}
```

## 19. Roadmap

Phase names are milestone labels, not version numbers; real version numbers are decided at release. Order, dependencies and arcs: `docs/human/ROADMAP-PHASES.md`. Contracts: `docs/reference/polished-features.md`.

| Phase | Features |
|---|---|
| **MVP** | F1–F36 (§5), including the desktop Safety Check, Configurable Home, Security & privacy, Mihon compatibility (backup + ids + tracker mapping + reading `index.pb`; the Suwayomi bridge is post-MVP), **F35 tracker list import**, the **F36 accessibility slice**, and open-in-Enten + drop folder inside F3. |
| **v1.x ("Season 2")** | Arcs 1–9 of `ROADMAP-POLISHED.md`. Feature numbers: **F37 Built-in player (libmpv)**: remembers audio and subtitle tracks per series, skips intro/outro via chapters or user-set markers, Anime4K and other shaders, the same progress pipeline as F20. **F38 Statistics + yearly recap:** hours watched, chapters read, top genres and groups, streaks, a shareable recap card generated locally. **F39 Collections, tags and custom lists.** **F40 Duplicate and quality cleanup** (works with F21). **F41 Mobile remote over LAN:** pair a phone by QR (Noise-encrypted, LAN only, no relay). Also finishes **F36**. |
| **Polished 1.0** | The approved feature wave, arcs 10–15: **F54, F53, F55, F48, F46, F51, F52, F57** and the F28 chart/`.ics` → **F44, F42, F43, F45, F56, F47** and F27 canon-only (need F37) → **F8, F7, F49, F50** (reader; can run in parallel) → **F61, F60, F59, F62** and F25, F29, F10, F14 additions → **F58 Create Source builder** (last). |
| **Approved backlog (v1.15)** | **F113–F148** in seven phases (`ROADMAP-PHASES.md` §7, D-63): 1 RC-18 delta (F113–F119) → 2 play / read while downloading, safely (F120–F128) → 3 Home, library life and people (F129–F133, F55) → 4 Discover and community (F134–F137) → 5 trackers, import and sync (F138–F144) → 6 Japanese reading aids (F145) → 7 last: casting, volume boost, accessibility touches (F146–F148). |
| **Later** | Subtitle download; debrid services; Cloudflare / captcha / login sites and per-source logins for private trackers (D-36); Suwayomi-Server bridge (F34, manga only); TypeScript authoring for WASM sources; an out-of-process WASM host. (WASM sources themselves are approved: F65, v1.x Arc 4.) |
| **Dropped / not picked (v1.15)** | Dropped for now: extra sync services (Shikimori, Bangumi, MangaUpdates, Simkl, Annict, Kavita / Komga, MangaDex). Not picked: dual subtitles + Anki export; local metadata editing. |

## 20. Out of scope

- **iPhone and iPad apps** (D-61, v1.15).
- Hosting, mirroring or indexing content.
- **Any bundled source**: Enten ships with none (§6.1).
- An official or curated source repository.
- **An Enten-run cloud backend**: accounts, cloud sync or cloud backup on our servers. Tracker sync goes through AniList, MAL and Kitsu (§12), and backups are local files (F18).
- Telemetry or analytics that leave the device.
- Social features (feeds, comments, public profiles). **Watch party (F47) is a private, code-based sync session between people the user invites, not a social network;** Enten has no profiles or accounts (D-55).
- DRM'd stores (Kindle, Shonen Jump app).
- A torrent creation or upload UI.
- A smart-TV app.

## 21. Milestones

1. **M1 Core + storage (2.5 wk):**
   - the title parser with tests
   - **`enten.db` schema + sqlx migrations (§17.4)**, settings.json, keychain wrapper
   - **backup/restore (F18)** and `.tachibk` import/export (F34)
   - **tracker list import logic (F35)**: AniList username/account and MAL XML, preview + merge + undo, sharing the matcher with F34
   - the manifest loader + rss/torznab/json/**html** adapters + aggregation (§6.5)
   - the AniList client
2. **M2 Desktop shell + sources (2 wk):**
   - design tokens and the theme engine (F12), app shell + **collapsible sidebar (F17)**
   - Setup (F16, with the F35 import entry), Sources screen (F14), Search
   - Downloads wired to librqbit, **open-in-Enten handlers and the drop folder (F3)**
   - **accessibility rules from the first screen (F36 slice):** focus, names, text scale, contrast
3. **M3 Library, series, playback (2.5 wk):**
   - scanner, templates, series pages, Home + **Up Next (F26)**, **History (F19)**
   - **watch progress for mpv / VLC / MPC-HC (F20, §5.1)**
   - **storage management (F21)**
4. **M4 Rules, notifications, scheduling (2 wk):**
   - poller, dedup, dry run
   - **release prefs + auto-upgrade (F25)**
   - **bandwidth schedules (F29)**
   - **seasonal calendar (F28)**
   - notifications (§13)
5. **M5 Reader (2 wk):** paged + webtoon, progress.
6. **M-Sync (1.5 wk):**
   - OAuth for AniList / MAL / Kitsu, the write queue, the conflict store (§12)
   - **incognito (F30)**
   - **filler/recap markers (F27)**: user marks first; community lists only once a data source exists
7. **M6 Android beta (2 wk):**
   - mobile layouts
   - **SAF storage, foreground service + Android 15 limits, player intents (F24, §5.1)**
8. **M7 Polish + release (2 wk):**
   - **i18n EN + ES (F23)**
   - **Tauri updater with signed builds + log export (F22)**
   - QA of both themes and all 44 palette combinations, keyboard, **the F36 screen-reader pass**, perf budgets, packaging
9. **M-SDK (1.5 wk, in parallel from M2):**
   - the `enten-source` CLI (§18.7) on the shared `core::sources` crate
   - publishing the JSON Schemas
   - the repo template + CI

Then **v1.x** per §19: the LAN remote, then the libmpv player, then statistics.