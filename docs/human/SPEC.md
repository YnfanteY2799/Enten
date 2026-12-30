# Enten 淵天 — the friendly spec

*An ensō (a circle drawn in one brush stroke) with a vermilion point in the middle. The circle is the loop of following a series; the point is the new episode or chapter that just landed.*

> **Version 1.16 · design RC-19 (F1–F174, each with a clickable screen; F63 and F91 withdrawn) · Dec 13, 2026 · owner: Yassett Jimenez**
>
> **v1.16:**
> - **People.** Open any studio, director, author, character or voice actor; follow them and hear when they make something new.
> - **Your Journal, filled in**, with a ratings view (and a way to preview the empty one).
> - **Watch Party** for real: create, invite with a code, join, everyone in sync with chat and reactions; each person plays their own copy.
> - **One player with everything** (watch while it downloads, safely; skip intro; subtitles; capture; Anime4K; party; cast; volume boost; external players; mini-player) and a reader that matches it, plus light novels.
> - **Pick your Library and Following design**: Original, RC-18 or New. The new Following brings back *This week, in ink*, livelier.
> - **Favorites** for series, characters, studios, directors, authors and music, synced with AniList / MAL.
> - **Everyday touches:** Continue with frames, a Tonight pick, Previously…, mark up to here, release comparison, ready-at times, an inbox, undo, drop a torrent anywhere.
> - **Five card styles** for the Library and **Settings search** ("dark" finds OLED, "sleep" finds When downloads finish).
>
> **v1.15:**
> - **A Library that feels alive.** Covers lift and show what's next when you hover or tab to them, with a play button right there; Grid, List or Compact; collections and tags as chips; seasons and films of one franchise fold into one card.
> - **Following that counts down.** A ticking countdown to the next episode or chapter, "new since your last visit" on top, and Upcoming, Week or Month views. Follow a studio or an author and hear when they release something new.
> - **Sub-menus in the sidebar** (Library: All, Collections, Tags, History, Journal; Stats: Road, Recap), also on the collapsed rail.
> - **Empty screens smile back** with a kaomoji, Mihon style.
> - **Blur strength:** Small, Medium or High (the default), when blur is on.
> - **The whole backlog you approved is in order now** (seven phases): watch while it downloads, safely; every common file format; the most complete player plus external players like PotPlayer; light novels; a livelier Home; a global music strip; a Journal; a People page; Discover; tracker extras, Kitsu and Kotatsu import, LAN sync; Japanese reading help; and last, casting to a TV, volume boost and small accessibility touches.
> - **Not for iPhone / iPad** (your call, t98u).
>
> **v1.14:** blur in transitions comes back in a small form (D-59): 2–6 px on small elements, on by default on Windows and macOS, opt-in on Linux, off with reduced motion. Settings → Appearance → *Blur effects* (F112).

> v1.13 (12 Dec), design RC-17:
> - **The road so far comes alive.** Hover a cover on Stats (or tap it on a phone) and the road fills up to it, its neighbours lift, its month gets a brush underline, a little card tells you episodes or chapters, hours, your score and whether it's still airing, and an ink circle is brushed around the stop. Four layouts: **Road**, **Mountain path** (great on a phone), **Seasons** and **Constellation** (by genre).
> - **Recap.** *Recap 2026* plays your year as nine full-screen cards, Wrapped-style: hours, the show that kept you company, your genre, your busiest month, your longest binge, what kind of watcher you were, your road, and a summary you can save as an image. Tap or use the arrow keys, hold to pause. Anime and manga each get their own; nothing is uploaded.

> v1.12 (12 Dec), design RC-16:
> - **Enten is a single-user app.** No profiles, no "Who's watching", no Profile screen, no household. Accessibility, the download folders, Home layout, sync, look and preferences are simply yours.
> - **The app lock stays**, as an optional 4-digit PIN (Setup now has a *Lock* step instead of *You*). Settings gets **Devices** (phone remote, remote engines) where *Household* was.
> - **Connection check is passive:** the port counts as reachable when other peers have connected to you; Enten never asks a website to test it.
> - **Disk guard reserve is yours to set** in Settings → Downloads (default 15 GB, 5 to 500). `Ctrl+Alt+E` and `Ctrl+Alt+P` are the confirmed global shortcuts.

> v1.11 (12 Dec), design RC-15 (the profile parts below were withdrawn in v1.12):
> - **16 new features (F93–F108):** a **VPN guard** that pauses everything if your VPN drops, a one-button **connection check**, a **stalled release swap**, **peer blocklists**, a **proxy**, **laptop and metered rules**, a **disk guard**, a choice of what happens when **sharing ends**, **import from qBittorrent**, a **tray icon**, **start with the system**, an action **when downloads finish**, **clipboard magnets** (opt-in), **global shortcuts**, **media keys** and **Anime4K**.
> - **No kids profiles.** Every profile sees everything.
> - **Per profile:** accessibility, download folder, Home layout and sync. A new profile starts with a copy of the owner's accessibility and folders; deleting a profile never deletes its files.
> - Page transitions only slide and fade.

> v1.9 (9 Dec), no new screens:
> - **You can add a source from a file.** Pick or drag a `.enten`, a `.json`, a shared list or a repository file onto the Sources page. You always see what it is, who signed it and which sites it may reach before it installs.
> - **No JavaScript sources.** Sources that need real logic (like JKAnime) will be small WebAssembly programs inside a signed `.enten` file. They can only reach the sites they declare and never touch your files.
> - **Torrents first, then JKAnime.** Cloudflare-protected sites wait.
> - Words: an *extension* is what you install; a *source* is one site inside it.

> v1.8 (5 Dec):
> - **A Sources page that feels like Enten.** One sentence tells you how your sources are doing ("Four sources on, one slow today."). Each source says whether it answers, how fast and how often, and you can press *Check* or even *Try a search here* on just that one.
> - **You choose how Search asks.** All at once (the default) or in your order, stopping at the first source that has the title, with *Always ask* for the ones that should never be skipped. Drag a source, or use the arrows.
> - **Adding a repository is a decision.** *Look inside* shows whether it is signed, what it holds, what it may reach and which sources are WASM extensions, and you tick that you trust it before it is added. An *Available* tab shows updates first and *Update all* applies them, with Undo.
> - **Tune one source** (language, quality, preferred release groups, 18+, how polite to be) and see what it is allowed to do. **Move titles** to another source when one dies, **share your list** with another machine (no keys inside), filter and sort, select several, and Undo everything.

> v1.7 (4 Dec):
> - **Download settings from the Downloads page, a bit like Steam.** Next to the speed line you can set a download and upload limit, pause everything, see today's schedule as a sentence ("Gaming mode until 11 pm") and override it for an hour or until tomorrow, or only download while you're away. A gear opens a sheet with the rest in nine small groups: folders, transfers, seeding, connection, direct downloads, auto-download, safety, storage alerts and notifications. They are the same settings as in Settings, so a change shows on both pages, and every change has an Undo.
> - **The queue is yours to order.** Drag an episode or chapter up, press *Move to top*, and the first waiting one wears *Up next*. Open one for its own speed limit, priority, how long to seed and which files to take.

> v1.6 (4 Dec):

> v1.6 (4 Dec):
> - **Search** asks a question first ("What are you in the mood to watch?"), with your recent and saved searches as sentences and your Plan list beside them. Results lead with the series and a sentence about what's out there; releases are grouped beneath, and filters sit in a drawer.
> - **Require lock** works in the prototype: set a PIN, lock now or after idle, unlock with the pad, the keyboard or Windows Hello, and use "Forgot PIN". (v1.6 also had profiles; they were withdrawn in v1.12.)
> - **New: Music (F80):** openings, endings and soundtrack on every anime series, with "Jump to OP in E5" for themes already in your files.
> - **New: Theme playlists (F81):** your own opening/ending playlists, auto-playlists, shuffle/repeat and .m3u export.
>
> Song data comes from AnimeThemes.moe only if you turn it on. Enten never ships or downloads music.

> v1.5 (4 Dec): **Following** reads like the week ahead ("Four stories air this week. Next, Frieren, in 13 h 40 min", a live countdown, the week as one ink stroke, and every rule written as a sentence you can tap). **Library** is a bookshelf: coloured spines with the Japanese title next to each cover, a brush progress line and one line of prose; the list view and bulk actions are unchanged. **Downloads** is calm: one sentence about what's arriving, the last minute of speed as a brush line, transfers as flowing ink with plain-words status, direct downloads next to torrents. **Home** gets five ready-made sections, each with a preview: Tonight's 30 minutes, New this week from Following, Season finale soon, Ready offline, Unread volumes (plus Tonight and Offline layouts). And **Continue on the Setup welcome works** in side viewers and embedded previews (it was blocked there because it relied on a form submit).

> v1.4 (4 Dec): **History** becomes a journal you read (the week in a sentence, pick up where you stopped, "this time last year", days as ink entries; filters and CSV export tucked into one drawer), **For you** becomes a shelf with a reason on every pick (tonight's pick, because you finished…, by mood, the people behind it, waiting in your plan), and **Setup works end to end** (Skip, Español, Browse, Mihon import, Back/Next and reloads keep your choices, and it fits a phone). See `design/rc-09/README.md`.

> v1.3 records your answers: the F73–F79 phases as suggested; **SeaDex stays off until you turn it on**; filler data from **your own marks and community lists you add**; **QuickJS** runs script sources (*replaced in v1.9: code sources are WASM*). Still open: whether F67–F70 stay in the MVP. Design RC-08 redoes **Stats** as a story (your journey, the road of finished series, genre collages, season shelves, ink charts, stamps; every number still one click away; tracker differences in a drawer) and the **Calendar** (a week timeline with a now-line, art cards, cover month, poster season, a Today strip, a phone agenda). Switching Anime ⇄ Manga now plays a short **ink tide**. Four new themes: **Frieren Night, Journey Night, Akira, Akira Night** (17 in all).

> v1.2 adds what you asked for after v1.1: a **real Stats page** (Enten + AniList + MyAnimeList + Kitsu, merged, with the differences and a fix button, F78), a **JKAnime example on the series page** (F79) and a richer series page, **SeaDex best releases** (F73), a **season planner** (F74), **franchise watch order** (F75), a **filler guide that can skip filler** (F76), a **better Calendar** (week / month / season, countdowns, group delays, `.ics`, manga schedule, F77), an improved **Frieren** theme and the new **Journey 旅路** theme (13 themes).
>
> v1.1 adds what you asked for on 3 Dec: **direct-download and script sources** (*WASM since v1.9*) for sites that offer download links (F64–F66: download-first, never streaming, and Enten still ships no sources — your Nyaa and JKAnime sources stay private), **Your Plan to Watch / Read** on Search (F67), a **Home section builder** (F68), **OLED / true black** (F69), **search filters and saved searches** (F70), a **Library list with bulk actions** (F71), **History filters and CSV export** (F72), and the **Frieren** palette with its dark mode. The prototype also uses wide screens properly now. See `design/rc-06/README.md`.
> This is the readable version. Every exact number, table and line of SQL lives in **[SPEC-technical.md](../reference/SPEC-technical.md)**. When the two disagree, the technical one and the agent contracts in `docs/reference/` win (and this one gets fixed).
> Roadmaps: **[ROADMAP-MVP.md](ROADMAP-MVP.md)** · **[ROADMAP-POLISHED.md](ROADMAP-POLISHED.md)** · **[ROADMAP-PHASES.md](ROADMAP-PHASES.md)** (every phase, in order, with dependencies) · Extensions & Safety: **[EXTENSIONS.md](EXTENSIONS.md)** · Schemas: **[../reference/schema/](../reference/schema/)**
> v1.0.2 adds **design RC-05**: the clickable prototype now covers F1–F63 (Mihon `.tachibk` mapping, tracker list import, accessibility, the built-in player, and the rest of the polished plan), with eleven palettes, PascalCase routes, phase tags, and the 淵天 icon. See `design/rc-05/`.
> v1.0.1 merges **Yassett's own edits made in the repo's `docs/`** (eleven palettes, PascalCase app routes, runtime-checked sqlx, CI deferred until after the MVP, schema fixes). See `MERGE-NOTES.md`.
>
> v1.0 adds **the whole polished-version plan (F35–F63)**: you approved every idea, so they are all in: skip intro, auto-play, subtitle tools, spoiler shield, watch party, reader image tools, bookmarks, stats and recap, relation map, recommendations, Create Source, household profiles and more. The **MVP grows by only three small things** (open-in-Enten + a drop folder, importing your AniList / MAL list, and an accessibility basics pass). Everything else comes after. See §19 and `docs/reference/polished-features.md`.
>
> v0.9 adds **Mihon compatibility (F34)**: shared source IDs, `.tachibk` backup import and export with automatic source mapping, a Keiyoushi-style repo index that can serve both apps, and tracker IDs so AniList / MAL stay in sync. A Suwayomi bridge is later, manga only. See `docs/reference/mihon-compat.md`.
>
> v0.8 adds **Security & privacy (F33)**, and the clickable prototype is now **RC-04**: every feature below has a working screen or dialog.
>
> v0.7 adds **Configurable Home (F32)** and makes **local source import** a first-class path. The clickable prototype is RC-03.1 (same look as RC-03, with a block-based Home). Safety Check (F31) remains.

---

## Enten in 60 seconds

**What it is.** A desktop app (Android next) that **finds, downloads, files and opens anime and manga** from torrent indexes. You follow a series once. New episodes and chapters then show up in a tidy library, ready to watch or read.

**How it feels.** Like a well-printed manga volume: ink on washi paper, Mincho titles, a hanko seal here and there. Not Netflix, not Spotify, not "AI SaaS".

**The big decisions:**
1. **Two modes, never mixed.** Anime and Manga are separate worlds behind one switch. Each has its own library, downloads, rules and colours.
2. **No built-in sources.** Enten ships empty. You add repositories or RSS/Torznab feeds, Mihon-style. Enten hosts nothing and points nowhere.
3. **Local-first.** No server and no accounts. Everything lives in one SQLite file on your disk, and secrets live in the OS keychain.
4. **Sync with what you already use.** AniList, MyAnimeList or Kitsu keep your lists up to date as you watch and read.
5. **Looks are a feature.** Light / Dark / System × 11 palettes, backgrounds tinted by each series' art, and motion everywhere (but calm).

**Stack:** Tauri 2 · Rust core · librqbit (torrents) · React + TypeScript · the LISS animated components.

**MVP done means:** a brand-new user follows one anime and one manga in under 2 minutes, and the next release downloads, gets filed and is ready to play or read with zero extra clicks.

---

## Contents
1. [What Enten is](#1-what-enten-is)
2. [Where it runs](#2-where-it-runs)
3. [Two modes, one app](#3-two-modes-one-app)
4. [Getting around](#4-getting-around)
5. [The screens](#5-the-screens)
6. [First run (Setup)](#6-first-run-setup)
7. [Sources: bring your own](#7-sources-bring-your-own)
8. [Finding and downloading](#8-finding-and-downloading)
9. [Following and auto-download](#9-following-and-auto-download)
10. [Your library and files](#10-your-library-and-files)
11. [Watching anime](#11-watching-anime)
12. [Reading manga](#12-reading-manga)
13. [Sync and tracking](#13-sync-and-tracking)
14. [Your data stays home](#14-your-data-stays-home)
15. [Making a source](#15-making-a-source)
16. [Look and feel](#16-look-and-feel)
17. [Notifications and settings](#17-notifications-and-settings)
18. [The quality bar](#18-the-quality-bar)
19. [Feature checklist (F1–F36 and the polished wave)](#19-feature-checklist-f1f36-and-the-polished-wave)
20. [What we're not building](#20-what-were-not-building)
21. [Words we use](#21-words-we-use)

---

## 1. What Enten is

> **TL;DR** One app to find, download, organize and open anime and manga. Follow once, enjoy forever. It looks like print, not like a streaming clone.

Most torrent clients are spreadsheets with a download button. Most media apps assume you stream. Enten sits in between: it understands *series*, *episodes* and *chapters*, knows which group you like, files everything neatly, and opens it in your player or its own reader.

What makes it Enten:
- **It knows the shape of anime and manga.** Seasons, batches, volumes, chapter 170.5, v2 re-releases.
- **It does the boring part for you.** Rules grab new releases and the app renames and files them.
- **It is a neutral tool.** It ships with no sources, keeps no data on any server, and leaves you in charge of what you add.

<details><summary>The nerdy details</summary>

- **Success metric:** follow 1 anime + 1 manga in < 2 min, and the next release lands with no input.
- The legal line ("you're responsible for the sources you add…") appears in Setup, on the Sources screen and in the Add source dialog.
- Technical: §1 of [SPEC-technical.md](../reference/SPEC-technical.md).
</details>

---

## 2. Where it runs

> **TL;DR** Windows, macOS and Linux first. Android is second (in the MVP as a beta). iPhone and iPad are out of scope (v1.15): Enten isn't meant for them.

| Platform | In the MVP? | Why / how |
|---|---|---|
| Windows · macOS · Linux | ✅ Yes, primary | Tauri 2. Video opens in your player (mpv, VLC, IINA, MPC-HC). |
| Android | ✅ Beta | Downloads run in a foreground service with a notification. |
| iOS / iPadOS | ❌ Out of scope | Not what Enten is for (decided 13 Dec 2026, D-61). |

<details><summary>The nerdy details</summary>

- One shared Rust crate (`core/`: sources, parser, engine, library, rules) is used by every platform; one React codebase has desktop and mobile layouts.
- Android 14+ requires the `dataSync` foreground-service type, and Android 15 caps it at about 6 h per 24 h, so long batches checkpoint and resume (F24).
- Technical: §2 and §15.
</details>

---

## 3. Two modes, one app

> **TL;DR** Anime and Manga are **modes**, like two apps sharing one body. Flip the switch and everything changes: content, words, colours. Nothing ever mixes.

- **Everything is per mode:** Home, Search, Library, Downloads, Following, rules, folders and "continue".
- **The words follow the mode:** Episode ↔ Chapter, Watch ↔ Read, Batch ↔ Volume, Watching ↔ Reading.
- **The colour follows the mode.** Each palette has two inks, one per mode. In the default 朱 Shu palette, anime is vermilion and manga is indigo, and the whole UI re-inks when you switch.
- **The switch lives** at the top of the sidebar (desktop), centred in the top bar (mobile), in ⌘K, and in Settings ("Open Enten in…").
- **It remembers** which mode you left in, and restores it before the first paint.

The switch is a little moment of its own: a bloom of the new colour spreads from where you clicked, with a faint 動 or 画 watermark, and the page slides in.

<details><summary>The nerdy details</summary>

`mode ∈ {anime, manga}` is global state, stored in prefs. `--primary` is picked by `html[data-mode]`. The bloom is a clip-path circle (~0.9 s). Technical: §3.1, §16.4.
</details>

---

## 4. Getting around

> **TL;DR** Five main places: Home, Search, Library, Downloads, Following. Sources and Sync sit in a quiet "Connections" group below them. The sidebar folds into an icon rail with ⌘/Ctrl+B.

**Desktop** has a sidebar, with ⌘K for everything else.
- **The main five:** Home · Search · Library · Downloads · Following.
- **Connections:** Sources 源 · Sync 同期. They stay quiet and only show a badge when something needs you: a red dot when a source is failing, an amber count when sync conflicts are waiting.
- **Bottom row:** settings, theme, ⌘K, and a tiny live download readout.

**Mobile** has a top bar (ensō, mode switch, gear) and a 5-tab bottom bar. Sources and Sync are reached from Settings → "Sources & sync" and ⌘K, so the tab bar stays at five.

**The foldable sidebar:**
- **Size:** 248 px open, a 76 px icon rail closed. It springs between the two and the page reflows.
- **In the rail:** icons with tooltips (and their shortcuts), a compact 動/画 mode toggle, and the download readout shrinks to a mini progress ring.
- **Toggle:** the button by the logo, **⌘/Ctrl+B**, or ⌘K. Your choice is remembered.
- **In the Reader** it's always the rail, so the pages get the room, and your saved choice comes back when you leave.

<details><summary>The nerdy details: why this nav</summary>

Sources and Sync are things you set up once and check now and then, so they don't deserve top-level tabs. Making them tabs would push mobile to 7. Hiding them only in Settings would hide the "something's broken" signals on desktop. Hence a small labelled group with badges that only appear when needed.

Spring: stiffness 320, damping 34; instant under reduced motion. Deep link `?sidebar=collapsed`. Technical: §3.2.
</details>

---

## 5. The screens

> **TL;DR** 16 screens and overlays, every one in both modes, light and dark. Each screen has **one** main action, so it's obvious what to do next.

| # | Screen | The one main thing you do | Notes |
|---|---|---|---|
| S0–S6 | **Setup** | Continue → Open Enten | Over the koi-pond background |
| 00 | **Splash** | (wait 3 s) | Ink smoke, an ensō drawn in one stroke |
| 01 | **Home** | Resume / Read the spotlight; Customize | Per-mode board of blocks: spotlight, continue, new from following, latest from a source you added, recently downloaded, airing today. You add, remove and reorder them. |
| 02 | **Search** | Get a release | Asks all your sources at once, merges duplicates, has source chips |
| 03 | **Series** (the showpiece) | Watch E n / Read Ch n | Separate anime and manga layouts, plus the tracking chip |
| 04 | **Downloads** | Add magnet | Only the current mode's queue |
| 05 | **Library** | Open a series | Anime: a cover grid. Manga: a shelf list. Plus a History tab |
| 06 | **Following** | Follow a series | Week strip + rules |
| 07 | **Settings** | (saves live) | Accordion groups |
| 08–09 | **Rule / Add magnet dialogs** | Save / Add | |
| 10–11 | **Reader** | Turn the page | Paged (right-to-left spreads) or webtoon scroll |
| 12 | **Player launch** | (automatic) | "Opening in mpv…" |
| 13 | **⌘K palette** | Jump anywhere | |
| 14 | **Sources** | Add source | Installed · Browse repos · Add dialog · detail sheet · empty state |
| 15 | **Sync** | Connect / Sync now | Accounts · mapping · behaviour · activity · conflicts |
| 16 | **Tracking popover** | Save | Quick-edit status, progress and score |

**The Series page** gets extra love:
- **Anime:** the key art reveals itself as a mosaic, then parallaxes as you scroll. Episodes are 16:9 stills.
- **Manga:** a vertical Japanese title, the cover as a tilting 3D book, big chapter numerals, and a Volumes shelf of spines tinted from the art.
- **Both:** a countdown to the next release, a release picker with a seeder meter, characters (initials + silhouettes, never character art), related series, and a compact bar that sticks to the top once you scroll.

<details><summary>The nerdy details</summary>

The prototype uses a hash router with deep links for every state (e.g. `#/sources?add=1&test=ok`, `#/sync?tab=conflicts`, `#/series/frieren?track=1`). Full screen table and per-mode layout table: §3.3–3.4.
</details>

---

## 6. First run (Setup)

> **TL;DR** Seven friendly steps over a night-time koi pond: welcome → pick a default mode → folders → look → you (your profile and the lock) → sources (optional!) → done (v1.10). Every step can be skipped, and you can rerun it from Settings.

1. **ようこそ, welcome.** The ensō draws itself. Pick **English or Español** (the whole flow switches at once). There's also a "Restore from backup" link.
2. **Default mode:** Anime or Manga.
3. **Folders:** one for anime, one for manga.
4. **Look:** Light / Dark / System + the 17 palettes, applied live to the whole app.
5. **Lock (v1.12; was *You* in v1.10–v1.11):** whether Enten locks: None or a 4-digit PIN, typed twice. There is no name, colour or "other people" switch (Enten is single-user, D-55). Nothing locks while Setup runs.
6. **Sources (optional):** add a repository, paste a feed (with a live test), import a Mihon / Aniyomi backup, or "Skip for now".
7. **Done:** a summary (language, mode, look, folders, lock, sources), then Home with everything applied.

Back and Continue never lose what you picked, and a reload brings you back to the same step. On a phone the card scrolls, so nothing is ever cut off.

The pond (koi circling; frogs hop in when the mouse sits still and scatter when it moves) is a **slot**: Yassett's real component drops in via `<SetupBackground component={…} />`. The pond stays dark in every theme, and only the card follows your look.

<details><summary>The nerdy details</summary>

The card (540 px) uses Enten's own light step pattern rather than the LISS `FormStepper`, which was too heavy for seven simple steps (D-41): a progress rail, the card height springing between steps, opacity and slide only (no blur). The slot API has `idleDelayMs`, `paused`, `reducedMotion`, `density` and `safeArea`. Setup works fully offline. Technical: §3.5, §6.6, F16.
</details>

---

## 7. Sources: bring your own

> **TL;DR** Enten comes **empty, on purpose**. You add sources yourself: a community repository of plugins (like Mihon), or a feed you already use (RSS, or Torznab from your own Jackett/Prowlarr). Search asks all of them at once and merges the results.

**Why empty?** If Enten hard-coded one site, it would break when that site breaks, look like a front-end *for* that site, and carry its legal baggage. A neutral client hosts nothing, bundles nothing and endorses nothing. *"You are responsible for the sources you add."*

**Two ways to add a source:**
- **Repository.** Paste a repo URL and browse its plugins. Install, update or uninstall them, filter by language, and leave 18+ hidden unless you opt in. Signed repos get a badge; unsigned ones ask before every install.
- **Feed.** Paste an RSS URL, or a Torznab URL + API key, then hit **Test**. It runs a little animated check ("Resolving host → Fetching feed → Parsing items") and shows what it found. A source can only be added once a test passes.

**The Sources screen**, separate per mode:
- **Your installed sources** in a list you **drag to set priority**. Each row shows the type (RSS / Torznab / JSON / HTML / WASM), its language, where it came from, its **health** (OK / Slow / Failing, with latency) and an on/off toggle.
- **A side sheet per source:** base URL, categories, trusted-only, minimum seeders, "use for auto-download", the API key (stored in the keychain), and Test now.
- **An empty state** that explains all this in one friendly line drawing.

**How search uses them:**
1. It asks every enabled source in parallel (4 s timeout each, 6 s for everything; late answers stream in).
2. It merges duplicates by **infohash** and keeps the best seeder count. A "+2" tag shows when other sources had the same release.
3. It ranks by match, then trusted, then seeders, then your priority order, then newest.

<details><summary>The nerdy details</summary>

- **Health:** a probe every 15 min, based on the last 24 checks. OK = p50 < 600 ms and no errors; Slow = p50 ≥ 600 ms or a recent timeout; Failing = the last 3 failed. A failing source is never auto-disabled.
- **Politeness:** ≤ 1 request/s per host, ETag/If-Modified-Since, backoff on 429/5xx, a 60 s cache.
- Auto-download only uses sources with that toggle on, and never grabs the same infohash twice.
- Manifest format, repo index and signing: see [§15](#15-making-a-source) and technical §6, §18.
</details>

---

## 8. Finding and downloading

> **TL;DR** Search in the current mode, pick a release, hit Get. Enten parses messy release names into "Frieren, episode 28, 1080p, SubsPlease" and hands the torrent to a built-in engine.

- **Search filters:** resolution, group, subtitle language, trusted only, episodes vs batches (chapters vs volumes), and sort.
- **Every result** is matched to a series (AniList). Confident matches link automatically; unsure ones ask "Pick series" with the top 5.
- **The engine** is librqbit, running inside the app: magnets and .torrent files, pause/resume that survives restarts, selective files, a queue (3 active by default), speed limits, seeding limits, DHT/PEX/uTP, UPnP and an optional VPN kill-switch.
- **Safety Check (F31).** Before the payload is fetched, Enten reads the torrent's file list and skips executables, double extensions and other junk. After the download, files sit in a quarantine folder until a type check (and, on desktop, the OS scanner) passes. This runs for every source; it is not part of an extension. Settings → Safety: Strict / Balanced (default) / Off. Off still never auto-opens a non-media file. Details: [EXTENSIONS.md](EXTENSIONS.md).
- **Configurable Home (F32).** The front page is a board you build, not a fixed layout. Anime and manga each have their own board. Blocks can come from your library, from a source you added, or later from a tracker you connect. A fresh profile starts with local blocks only (spotlight, continue, new from following, recently downloaded, out today) and an "Add a block" control. You rearrange them in Customize. Details for a builder: `docs/reference/home.md`.
- **Downloads screen:** tabs by state, per-torrent progress, rates, peers, ETA, a piece map, the file list, and Safety badges.

<details><summary>The nerdy details: the title parser</summary>

A pure Rust module, tested against 500+ real titles. It understands:
- **Groups:** `[SubsPlease]`, a trailing `(1r0n)`
- **Resolution, codec and source:** `1080p`, `HEVC`, `BD`, `WEB`
- **Versions:** `07v2`
- **Episodes:** `- 28`, `S01E28`, `第28話`
- **Batches:** `01-28`, `Complete`
- **Manga:** volumes `v01-11`, chapters `c170.5`, mixed `v01-04 + c050-080`, tags `(Digital)`, `(Colored)`

Title matching normalizes romanization (ou/ō/oo) and uses Jaro-Winkler against AniList titles and synonyms, boosted by year and format. Engine requirements table: technical §7–8.
</details>

---

## 9. Following and auto-download

> **TL;DR** Follow a series and Enten watches your sources for new releases, grabs the right one (your group, your quality), files it and pings you. A better release (v2 or Blu-ray) can quietly replace the old one.

- **Rules** come from global defaults plus per-series **release preferences**: group order with fallbacks (e.g. SubsPlease → Erai-raws after 30 min → any trusted after 6 h), resolution, codec, dual audio, subtitle language, batch policy, and "prefer volumes" for manga.
- **Auto-upgrade:** a `v2`, a better group, or (if you want) the BD release later replaces the file once. History and progress stay put.
- **Dry run** shows what a rule *would* grab over the last 14 days, with reasons. "Run now" polls immediately.
- **Next release countdowns** come from AniList airing times (anime) or the usual cadence (manga).
- **Bandwidth schedules:** a weekly grid of full / limited / paused, plus "pause on metered networks" or "pause on low battery".
- **Seasonal calendar:** this season's shows by weekday, in your local time, with **Follow** on every card.

<details><summary>The nerdy details</summary>

- **Poller:** every 15 min by default (5–120). On Android via WorkManager.
- **Dedup:** never the same (series, unit) twice, except an upgrade inside the window: 6 h for v2/group, up to 180 days after the finale for BD.
- **Acceptance:** a matching release is queued within one poll interval, skips are logged with a reason, and restarts never double-grab.
- Technical: §9, F25, F28, F29.
</details>

---

## 10. Your library and files

> **TL;DR** Your files stay normal files in folders you chose, named sensibly. Enten indexes them, but the folders are the truth: delete Enten and your library is still perfectly usable.

- **Anime:** `Anime/Frieren/Season 01/Frieren - S01E28 [SubsPlease][1080p].mkv`
- **Manga:** `Manga/Dandadan/Dandadan v01.cbz` and `…/Chapters/Dandadan c178.cbz`
- **Files you add by hand** are picked up and matched, never moved without asking.
- **Library views:** anime gets a cover grid and manga a shelf list, with Watching/Reading · Finished · Up next.
- **Storage management:** disk usage per series, "delete N days after watched/read", "keep the last N", never delete favourites, and a **Free up space** helper. Deleted files go to the OS trash.
- **History:** a journal of everything you watched or read: the week in one sentence, a card to resume what you stopped half-way, one memory from this week last year, and each day as a short line ("Three episodes, mostly Frieren, late at night.") with its episodes or chapters. Switch to weeks for cover strips. Filters, CSV export, pause and clear live in one quiet drawer. Incognito is never written down.
- **Security & privacy (F33):** lock Enten behind your fingerprint, face or a PIN after a few idle minutes; turn on **incognito** for a whole session (a badge shows while it's on); hide Enten's content in the app switcher; hide 18+ sources.
- **Mihon compatibility (F34).** If you already use Mihon or Aniyomi, you can bring your library over — and write a backup those apps can read back. Sources with the same name get the same id, so mapping is automatic. Trackers keep progress in sync after the one-time import. Enten does not run their extensions.

<details><summary>The nerdy details</summary>

- Templates are editable with a live preview. Batches are extracted and renamed; extras go to `Extras/`.
- When a volume arrives that contains chapters you already have, the chapters go to the recycle bin, if you turned *Prefer volumes* on.
- A `.enten/series.json` sidecar per series folder lets the library be rebuilt from disk at any time.
- "Rebuild library" never touches progress or history.
- Technical: §10, F19, F21.
</details>

---

## 11. Watching anime

> **TL;DR** Enten doesn't have its own player (yet). It opens yours, quietly follows along, and marks the episode watched when you're past ~85 %. No "did you finish?" nagging when it can tell on its own.

| Player | How Enten knows where you are |
|---|---|
| **mpv** (recommended), IINA | mpv's IPC socket / named pipe: position, duration, chapters |
| **VLC** | VLC's local HTTP interface, with a random password per launch |
| **MPC-HC / MPC-BE** | Messages between the two windows (nothing to turn on, nothing on the network) |
| **Android players** (VLC, MX Player…) | Player intents; position comes back when the player supports it |
| **Anything else** | Launch only, then a friendly "Finished E27?" pre-filled from elapsed time |

<details><summary>The nerdy details</summary>

- Every control channel binds to localhost only.
- Progress is saved every ≥ 5 s, and only the final state is sent to trackers.
- "Watched" fires at the threshold, or at the "Ending" chapter if the file has one.
- Resume uses `--start` and its equivalents.
- Exact flags are to be verified against each player's docs during M3.
- Technical: §5.1, F20.
- A built-in libmpv player is on the [polished roadmap](ROADMAP-POLISHED.md).
</details>

---

## 12. Reading manga

> **TL;DR** A built-in reader that respects manga: right-to-left page spreads, or webtoon scroll for vertical comics. It's fast, remembers your exact page, and gets out of your way.

- **Formats:** CBZ/ZIP, image folders, PDF (CBR read-only if feasible).
- **Paged mode:** RTL by default, two-page spreads on wide screens, and an "offset first page" toggle.
- **Webtoon mode:** continuous vertical scroll, picked automatically for Korean series.
- **Fit modes:** height / width / original / smart. Zoom by pinch or Ctrl+scroll.
- **Navigation:** tap zones, keys (←/→, J/K, Space, N/P), a thumbnail scrubber, and auto-advance to the next chapter.
- **Display:** page background black / ink / paper / white, white-border crop, and the UI hides after 2 s idle.

<details><summary>The nerdy details</summary>

- Progress is saved on every page (debounced 500 ms), and a chapter counts as read at ≥ 95 %.
- The next page shows in < 50 ms when preloaded (±3 pages, or 2 screens in webtoon).
- Decoding runs off the main thread, with a 300 MB image cap on desktop (150 MB on mobile).
- Technical: §11.
</details>

---

## 13. Sync and tracking

> **TL;DR** Connect AniList, MyAnimeList and/or Kitsu. As you watch and read, Enten updates your lists. When both sides changed, it asks you nicely instead of guessing.

- **Account cards** use text marks (AL / MAL / K), never the services' logos. Sign-in happens in your real browser, and Enten never sees your password (except Kitsu's one-time token exchange).
- **Pick a primary tracker**, then choose what goes where, e.g. anime → AniList + MAL, manga → MAL.
- **Behaviour:** auto-update after 70 / 80 / 90 %, sync on start, two-way or push-only, and private mode.
- **Activity log** plus a **Conflicts** tab: "In Enten: Ep 31 · On AniList: Ep 33". Click the one to keep.
- **On every Series page** there's a chip, "Tracked on AniList · E 27/28 · ★ 9.0", that opens a quick editor for status, progress and score.
- **Incognito series** never reach any tracker.

**What syncs:** progress, status, score (converted to each site's scale), start/finish dates and rewatch counts. Notes, custom lists and favourites are left alone.

**The conflict rules, in one breath:** if you're further along here, it pushes quietly. If the remote is ahead, or a status changed on both sides, it asks. Scores go to the newest edit. For dates it keeps the earliest start and the latest finish.

<details><summary>The nerdy details</summary>

| Service | Sign-in | Notes |
|---|---|---|
| AniList | OAuth2 auth code (secret kept off-device via a tiny relay) or implicit grant | ~1-year token, GraphQL `SaveMediaListEntry` |
| MyAnimeList | OAuth2 + PKCE (plain) | 1 h access token + refresh |
| Kitsu | OAuth2 password grant, password sent once, never stored | `ratingTwenty` conversion |

- The system browser redirects back to `127.0.0.1:<port>/cb` (desktop) or the `enten://auth` link (mobile), and tokens go in the OS keychain.
- Writes are queued offline, de-duplicated, and retried with backoff within each site's rate limits.
- Technical: §12.
</details>

---

## 14. Your data stays home

> **TL;DR** There is no Enten server. Everything lives on your disk: one SQLite database, one settings file, and secrets in the OS keychain. Backups are a single file you own.

**Why local-first?**
- **Neutral tool.** Enten doesn't know what anyone searches or downloads, because it never sees it.
- **Nothing to leak.** No accounts, no telemetry, no user database to breach or subpoena.
- **Nothing to take down.** No index, no mirror, no hosted list.
- **Free to run forever,** and it works offline.
- **Cross-device** comes from your trackers and from backup files.

**What's on disk:**

| Thing | What it holds |
|---|---|
| `enten.db` (SQLite, WAL) | series, episodes/chapters, library, progress, history, rules, sources, sync queue & conflicts, caches |
| `settings.json` | your preferences, human-readable |
| OS keychain | tracker tokens, Torznab API keys (never in the db) |
| `session/` | the torrent engine's state |
| `cache/images/` | covers and banners (capped at 1 GB, oldest out first) |
| `logs/` | rotating logs and local crash reports |
| Your folders | your actual media, as normal files |

**Backups:** a `.enten-backup` file (the db snapshot + settings + checksums), made weekly by default with the last 5 kept. It contains no secrets and no media. Restoring shows a summary first, keeps the old db just in case, and asks you to reconnect trackers.

<details><summary>The nerdy details</summary>

- Data folders: Windows `%APPDATA%\Enten`, macOS `~/Library/Application Support/Enten`, Linux `~/.local/share/enten`, and Android app-internal storage plus a SAF folder for media.
- `sqlx` with compile-time checked queries and forward-only versioned migrations. A newer db on an older app refuses to open politely.
- Soft deletes (`deleted_at`) for library items, rules, sources, repos and history, so there's undo and a trash; a janitor purges after 30 days.
- The backup snapshot uses `VACUUM INTO` (consistent, no downtime).
- First-draft schema: **25 tables, 38 indexes**, and it loads cleanly in SQLite. Full DDL: technical §17.4.
</details>

---

## 15. Making a source

> **TL;DR** A source is just a small JSON file (a "manifest"), usually with no code at all. There's a published JSON Schema so your editor helps you as you type, a CLI to test it, and a GitHub template that signs and publishes your repo for you.

**Pick the simplest type that works:**

| Type | For sites that… | You write… |
|---|---|---|
| `rss` | have an RSS/Atom feed | URL templates + categories |
| `torznab` | are behind Jackett/Prowlarr | a base URL + an API key setting |
| `json` | have a JSON API | URL templates + **JSONPath** for each field |
| `html` *(new)* | only have HTML pages | URL templates + **CSS selectors** for each field |
| `wasm` *(v1.x; was `extension`)* | need real logic | the manifest + a sandboxed WASM module, in a signed `.enten` file |

A tiny taste:
```json
{ "id": "example.hikari", "name": "Hikari Index", "version": "1.4.3",
  "mode": "anime", "lang": "multi", "type": "json",
  "endpoints": { "base": "https://api.hikari.example",
                 "search": "{base}/v2/search?q={query}&page={page}" },
  "fields": { "items": "$.results[*]", "title": "$.name", "magnet": "$.links.magnet" } }
```

**The `enten-source` CLI** is built from the *same* code as the app, so passing locally means working in Enten.
- `init` scaffolds a manifest.
- `validate` checks the schema plus sanity lints.
- `test --query "frieren"` runs a real search and shows the parsed table, with field coverage.
- `probe` runs a health check.
- `bench` measures latency politely.
- `keygen` / `sign` / `build-index` sign it and publish it.

**The repo template** runs this CI on GitHub: validate → test against recorded fixtures (no hammering sites) → sign with your secret key → publish `index.min.json` to GitHub Pages. Users paste that URL into Sources → Browse.

<details><summary>The nerdy details</summary>

- **Placeholders:** `{base} {query} {category} {categories} {page} {offset} {limit} {cursor} {apikey} {season} {episode} {setting.<key>}`. They're URL-encoded unless written as `{raw:x}`. Secrets come from the keychain and are never logged.
- **Field transforms:** `trim int float bool size date unix absolute_url magnet_to_infohash lower`.
- **Limits:** ≤ 1 request/s to internet hosts by default, timeouts of 0.5–20 s, at most 10 pages. Hosts must be declared, and any redirect elsewhere fails.
- **Trust:** a repo's public key is pinned when you first add it. A changed key is a hard stop, unless it was announced via `nextPublicKey`. Each manifest's sha256 must match the index, and signatures are ed25519 over the canonical JSON (RFC 8785).
- **WASM sources (approved, v1.x Arc 4, F65):** component model, `enten:source@1`, with fuel and memory limits, and fetching only through Enten's rate-limited, allowlisted client.
- **Files:** [schema/source-manifest.v1.json](../reference/schema/source-manifest.v1.json), [schema/repo-index.v1.json](../reference/schema/repo-index.v1.json), with examples in [schema/examples/](../reference/schema/examples/) (all validate; the domains are fictional).
- Technical: §18.
</details>

---

## 16. Look and feel

> **TL;DR** Editorial streaming app meets Japanese print. Light / Dark / System × eleven palettes, each with an anime ink and a manga ink. Backgrounds take their colours from each series' art. Motion is everywhere, but it never shouts.

**The eleven palettes** (all 44 base × palette × mode combinations must pass WCAG AA):

| | Palette | Feels like | Anime ink · Manga ink |
|---|---|---|---|
| 朱 | **Shu**: vermilion & washi | a stamped seal on paper | vermilion · indigo |
| 藍 | **Ai**: indigo & asagi | indigo-dyed cloth | indigo · teal |
| 抹茶 | **Matcha**: tea & kogecha | a tea house | green tea · roasted brown |
| 桜 | **Sakura**: blossom & nezumi | spring, but grown-up | blossom pink · mouse grey |
| 金墨 | **Kinzumi**: sumi & gold leaf | lacquer and gold | gold · ink black |
| ジャズ | **Jazz**: kissa amber, brass, walnut & cream | a jazz kissa at closing time | amber · walnut |
| 夜ジャズ | **Jazz Night**: deep navy & indigo, brass | the same kissa after dark | brass · smoky blue |
| 東京 | **Tokyo**: clean city day, concrete, JR navy | a morning commute | signal red · JR navy |
| 東京ジャズ | **Tokyo Jazz**: dusk city plus brass | golden hour over the tracks | burnt orange · dusk indigo |
| 東京ナイト | **Tokyo Night**: electric indigo & cyan LED | wet asphalt, neon | electric indigo · cyan |
| 東京夜ジャズ | **Tokyo Jazz Night**: neon, brass, rainy blue | a late set in the rain | brass · rainy blue |

The six newer palettes (Jazz and the Tokyo family) also have a matching animated sidebar scene.

**Themed backgrounds:** behind every page sits a soft wash of the current series' key art, blurred, with colour blobs drifting from its palette, a veil for readability, and a touch of grain. Hover a different cover and it cross-fades. It's stronger on Home and Series, calmer elsewhere.

**House rules:**
- **Fonts:** M PLUS 1 for UI, **Shippori Mincho** for titles and kanji marks (新着, 人気, 続きから…), M PLUS 1 Code for filenames.
- **One primary action per screen;** everything else is ghost or outline.
- **Imagery:** only covers and banners. Reader pages and character silhouettes are drawn in code.
- **Not allowed:** purple gradients, glassmorphism everywhere, emoji icons, stock "AI SaaS" heroes. Translucency appears in exactly two places (the sidebar and the mobile tab bar).
- **Motion** comes from the LISS presets. Reduced motion is always respected.

<details><summary>The nerdy details</summary>

- **Three axes:** base (`html.dark`), palette (`data-palette`) and mode (`data-mode`). The palette owns the neutrals plus two inks, and the mode picks which ink is `--primary`.
- The colour tokens are registered with `@property`, so a palette, base or mode change cross-fades the whole UI over 700 ms.
- Art palettes are extracted from the banner and cover at build time (later: when a series is added).
- Ambient layers: art wash → palette mesh → veil → grain → pointer parallax.
- **LISS components used:** Tabs, ActionSwap, NumberTicker, Button, Dialog, CommandPalette, Input, Checkbox, Accordion, GridReveal, Avatar, Skeleton, Loader, TextShimmer, Tooltip, Sortable, Popover. Their behaviour is unchanged.
- Hex values and the motion timing table: technical §16.
</details>

---

## 17. Notifications and settings

> **TL;DR** Enten pings you when something worth knowing happens: a new release, a finished download, a broken source, a sync conflict, low disk space. Settings save live, in tidy groups.

**Notifications** (each can be turned off; quiet hours are supported):
- "Frieren · Episode 28 is downloading" / "Dandadan · Ch 178 ready to read"
- "No release of Orb E26 yet, check groups?"
- "Home Jackett is failing" → opens Sources
- "2 sync conflicts" → opens Sync → Conflicts
- "Disk space low" (pauses the queue) · "Update ready" · "Backup failed"

Incognito series never show their titles in system notifications.

**Settings groups:**
- **General** (language, launch at login, **Run setup again**) · **Appearance** (base, palette, density) · **Sources & sync** (links to those screens)
- **Downloads** · **Safety** (Strict / Balanced / Off) · **Bandwidth** · **Library** · **Playback** / **Reader** · **Storage** · **History** · **Backup**
- **Notifications** · **Network** (port, UPnP, VPN kill-switch, proxy) · **Updates** · **Advanced** (export logs) · **About**

<details><summary>The nerdy details</summary>

Uses the Tauri notification plugin, grouped per series, with an in-app bell holding the last 50. Full setting lists: technical §13–14.
</details>

---

## 18. The quality bar

> **TL;DR** Small, fast, calm, private and accessible. If it stutters, leaks memory or needs a mouse, it isn't done.

| Area | Target |
|---|---|
| Size | Desktop installer ≤ 15 MB, Android APK ≤ 25 MB per ABI |
| Startup | Home is interactive in ≤ 1.5 s on a 2020 laptop |
| Memory | ≤ 200 MB idle, ≤ 350 MB with 3 active torrents |
| Smoothness | 60 fps in a 5,000-item library (virtualized lists) |
| Reliability | Survives kill -9 mid-download (SQLite WAL, journaled state) |
| Offline | Library, reader and progress fully work offline |
| Privacy | No telemetry. Crash reports stay local until you export them |
| Accessibility | WCAG AA in every palette, full keyboard support, reduced motion, 44 px touch targets |
| Languages | English + Spanish at launch, no hard-coded strings |

<details><summary>The nerdy details</summary>

There's a strict Tauri capability allowlist (fs is scoped to the library roots + app data), and no remote code in adapters. Android and iOS specifics: technical §15.
</details>

---

## 19. Feature checklist (F1–F36 and the polished wave)

> **TL;DR** 36 features make the MVP. (The Suwayomi part of F34 and the finish of F36 are after the MVP; the backup and ID work is in.) Another 22 new features, plus extras on nine existing ones, make up the **polished version** (second checklist below). Each has hard acceptance criteria in the technical spec; here they are as a checklist, grouped by area.

> The boxes are the plan and are not ticked as things are built. What works today is in [`STATUS.md`](../STATUS.md).

**Finding things**
- [ ] **F1 Search:** all sources in parallel, parsed and filterable, in < 2 s
- [ ] **F2 Series matching:** auto-link when confident, "pick series" when not
- [ ] **F14 Sources:** repos, feeds, priority, health, test-before-add, 18+ hidden
- [ ] **F28 Seasonal calendar:** this season by weekday, with Follow

**Getting things**
- [ ] **F3 Download engine:** librqbit, magnets, queue, limits, seeding; **open magnet links and `.torrent` files with Enten, plus a drop folder** (opt-in)
- [ ] **F4 Downloads screen:** states, stats, piece map, files, Safety badges
- [ ] **F31 Safety Check:** pre-download file-list policy, quarantine, type check, OS scanner on desktop; default Balanced; never auto-open non-media
- [ ] **F32 Configurable Home:** per-mode block layouts, edit mode, local blocks + source latest, cached offline, Safety badges on source items
- [ ] **F5 Following + rules:** dry run, Run now, next-release ETA
- [ ] **F25 Release preferences + auto-upgrade:** your group, your quality, v2/BD swaps
- [ ] **F29 Bandwidth schedules:** a weekly grid, metered and battery pauses

**Enjoying things**
- [ ] **F6 Library:** per mode, scanned and matched
- [ ] **F7 Series detail:** unit states, "Get missing", the showpiece page
- [ ] **F8 Manga reader:** paged RTL spreads + webtoon
- [ ] **F9 Home art direction:** spotlight hero, new from Following, schedule (the board itself is F32)
- [ ] **F20 Watch progress:** follows mpv / VLC / MPC-HC / Android players
- [ ] **F26 Smart Up Next:** the next thing to watch or read, always one tap away
- [ ] **F27 Filler/recap markers:** *needs a data source*, so user-marked or from a community list you add; never invented

**Keeping track**
- [ ] **F15 Sync:** AniList / MAL / Kitsu, mapping, conflicts, the tracking chip
- [ ] **F19 History:** a journal by day (or week), resume, this time last year, pause, clear and retention (RC-09)
- [ ] **F30 Per-series incognito:** no history, no trackers, local progress kept
- [ ] **F33 Security & privacy:** app lock (biometrics or PIN, lock after N min), session incognito with a visible badge, hide content in the app switcher, hide 18+ sources

**Your stuff, your disk**
- [ ] **F18 Backup & restore:** a `.enten-backup` file, no secrets, weekly auto-backup
- [ ] **F35 Tracker list import:** bring your AniList list (username or account) or a MyAnimeList export, preview first, merge safely, undo
- [ ] **F36 Accessibility (basics):** bigger text, a high-contrast option, visible focus, labelled controls, screen-reader pass on the main screens
- [ ] **F34 Mihon compatibility:** same source IDs as Mihon, import and export `.tachibk` (and Aniyomi anime backups) with automatic source mapping, a repo index both apps can read, tracker IDs that match; Suwayomi bridge later
- [ ] **F21 Storage management:** usage per series, auto-delete rules, "Free up space"

**The app itself**
- [ ] **F10 Notifications** · **F11 Settings** (18 groups, incl. Security & privacy) · **F13 Keyboard** (⌘K, J/K, ⌘B)
- [ ] **F12 Theming + mode:** Light/Dark/System × 11 palettes × 2 mode inks, all AA
- [ ] **F90 Setup → Lock:** lock None / PIN (v1.12: no name or profile)
- ~~**F91 Profile screen**~~ withdrawn in v1.12 (D-55)
- [ ] **F92 Lock settings:** Settings → Security and Devices, triggers, wrong-try pause, honest forgot, one 18+ switch
- [ ] **F93 VPN guard:** pick the VPN adapter; if it drops, every download pauses at once and resumes when it's back (v1.11, Milestone 04b)
- [ ] **F97 Tray icon:** speed, Pause all, when-done and Airing today from the tray; close keeps Enten running (v1.11, Milestone 06c)
- [ ] **F102 Disk guard:** keep N GB free (you choose, default 15 GB); a download that would cross it waits and says why (v1.11, Milestone 04b)
- [ ] **F103 When sharing ends:** pause or remove at the ratio/time goal, keep seeding private trackers (v1.11, Milestone 04b)
- [ ] **F105 Start with the system:** optional, can start in the tray (v1.11, Milestone 06c)
- [ ] **F16 Setup:** seven skippable steps (Welcome, Mode, Folders, Look, Lock, Sources, Ready), EN/ES, restore from backup, Mihon import, keeps your choices on Back and reload, run again
- [ ] **F17 Collapsible sidebar:** rail, tooltips, ⌘/Ctrl+B, remembered
- [ ] **F22 Self-update + logs:** signed Tauri updates, redacted log export
- [ ] **F23 Languages:** English + Español, ICU messages
- [ ] **F24 Android:** SAF storage, foreground service, Android 15 limits

**Added in docs v1.11 (RC-15, 12 Dec 2026; v1.x unless marked above)**
- [ ] **F94 Connection check** (one button: internet, VPN, whether peers can reach you, DHT, trackers, one plain diagnosis; passive, no website asked) · **F95 Stalled release swap** (same episode, Safety-checked, ask first) · **F104 Import from qBittorrent** (keeps files and seeding) — Milestone 07
- [ ] **F96 Peer blocklists** · **F100 Proxy** (SOCKS5 / HTTP, fail-closed) · **F101 Laptop & metered** (battery and metered rules) — Milestone 04b
- [ ] **F98 When downloads finish** (nothing / sleep / shut down / quit, 60 s countdown) · **F99 OS media controls** (media keys, system panel, incognito-safe) · **F106 Clipboard magnets** (opt-in) · **F107 Global shortcuts** — Milestone 06c (F99's player half in M18)
- [ ] **F108 Anime4K upscaling** (built-in player, Polished) — Milestone 18
- Kids profiles are gone (D-48); see `DECISIONS.md` D-48…D-54.

### The polished version (approved, after the MVP)

> **TL;DR** You approved all of these. They are written down with acceptance criteria in `docs/reference/polished-features.md` and ordered, with dependencies, in [ROADMAP-PHASES.md](ROADMAP-PHASES.md). *v1.x* = Season 2; *Polished 1.0* = the big wave. Effort: S small, M medium, L large.

**v1.x (Season 2)**
- [ ] **F37 Built-in player** (L): plays inside Enten, remembers audio and subtitles per series
- [ ] **F38 Stats + yearly recap** (M): your year in anime / manga as a card you can save, made on your computer
- [ ] **F109 The road so far, alive** (S): hover-aware road with four layouts · **F110 Recap story** (M): nine animated cards · **F111 Recap image** (Polished, XS) — all Milestone 20
- [ ] **F112 Blur effects** (XS): Settings → Appearance, Auto / On / Off; small pre-blurred fade-in, Linux opt-in (D-59)
- **v1.16 (13 Dec 2026), RC-19:**
  - [ ] **F149 People pages** (M, v1.x)
  - [ ] **F150 Journal, filled** (S, v1.x)
  - [ ] **F151 Watch Party end to end** (M, Polished)
  - [ ] **F152 Unified player** (L, v1.x)
  - [ ] **F153 Reader parity + light novels** (M, v1.x)
  - [ ] **F154 Design switcher** (S, MVP)
  - [ ] **F155 Library, New design** (M, MVP)
  - [ ] **F156 Following, New design** (M, MVP)
  - [ ] **F157 Favorites** (M, v1.x)
  - [ ] **F158 Favourites sync** (S, v1.x)
  - [ ] **F159 Setup: two more steps** (S, MVP)
  - [ ] **F160 Home Continue row with frames** (S, MVP)
  - [ ] **F161 Tonight pick** (S, v1.x)
  - [ ] **F162 Previously… card** (S, v1.x)
  - [ ] **F163 Mark watched / read up to here** (XS, MVP)
  - [ ] **F164 Release comparison** (S, v1.x)
  - [ ] **F165 Video mini-player** (S, v1.x)
  - [ ] **F166 Downloads: ready-at, watchable, grouping, auto-priority** (S, MVP)
  - [ ] **F167 Library quick edit, badge, aired sort** (S, MVP)
  - [ ] **F168 Search: recent + your library first** (XS, MVP)
  - [ ] **F169 In-app inbox** (S, MVP)
  - [ ] **F170 Undo toast** (XS, MVP)
  - [ ] **F171 Drop anywhere** (XS, MVP)
  - [ ] **F172 Library card styles** (S, v1.x)
  - [ ] **F173 Settings search** (S, MVP)
  - [ ] **F174 Settings for every RC-18 and RC-19 feature** (S, MVP)
- **v1.15 (13 Dec 2026), in phase order:**
- **Phase 1 · RC-18 delta** — Design RC-18. Build these with the screens they touch.
  - [ ] **F113 Blur strength** (XS, v1.x)
  - [ ] **F114 Library, redesigned** (S, MVP)
  - [ ] **F115 Franchise grouping** (S, v1.x)
  - [ ] **F116 Following, redesigned** (S, MVP)
  - [ ] **F117 Kaomoji empty states** (XS, MVP)
  - [ ] **F118 Sidebar sub-menus** (XS, MVP)
  - [ ] **F119 Follow a studio or author** (S, v1.x)
- **Phase 2 · Play and read while it downloads, safely** — Streaming needs the safety additions first (F121 before F120).
  - [ ] **F121 Malware hardening** (M, MVP)
  - [ ] **F120 Watch or read while downloading** (M, v1.x)
  - [ ] **F122 File formats** (S, v1.x)
  - [ ] **F124 External players** (S, MVP)
  - [ ] **F123 Player extras** (M, Polished)
  - [ ] **F125 Reader auto-scroll and auto page turn** (S, v1.x)
  - [ ] **F126 Skip duplicate chapters** (S, v1.x)
  - [ ] **F127 Light novels (EPUB)** (M, v1.x)
  - [ ] **F128 Custom covers** (XS, v1.x)
- **Phase 3 · Home, library life and people** — F55 (characters & voice actors) moves here from Arc 11, next to the People page.
  - [ ] **F129 Home blocks** (M, v1.x)
  - [ ] **F130 Music, redesigned, with a global strip** (M, Polished)
  - [ ] **F131 Journal screen** (S, Polished)
  - [ ] **F132 Themed collections** (S, v1.x)
  - [ ] **F55** (moved here, see above)
  - [ ] **F133 People page** (M, Polished)
- **Phase 4 · Discover and community** — All network calls opt-in, listed in the ledger.
  - [ ] **F134 Discover** (M, Polished)
  - [ ] **F135 Blended suggestions** (S, Polished)
  - [ ] **F136 News feeds (RSS)** (S, Polished)
  - [ ] **F137 Community reviews** (S, Polished)
- **Phase 5 · Trackers, import and sync** — AniList, MAL and Kitsu only (extra sync services dropped for now).
  - [ ] **F138 Review and notes sync** (S, Polished)
  - [ ] **F139 MAL tags, priority and comments** (S, v1.x)
  - [ ] **F140 Tracker categories → collections** (S, v1.x)
  - [ ] **F141 Tracker episode offset** (XS, v1.x)
  - [ ] **F142 Kitsu list import** (XS, v1.x)
  - [ ] **F143 Kotatsu / Komikku import + CSV export** (S, v1.x)
  - [ ] **F144 LAN sync PC ↔ Android** (M, v1.x)
- **Phase 6 · Reading aids**
  - [ ] **F145 Japanese reading aids** (M, Polished)
- **Phase 7 · Last** — When almost everything else is done (Yassett, t100u).
  - [ ] **F146 Cast to a TV** (M, Polished)
  - [ ] **F147 Volume boost** (XS, Polished)
  - [ ] **F148 Small accessibility touches** (S, Polished)
- [ ] **F39 Collections, tags, custom lists** (M): "comfort rewatch", "with friends"
- [ ] **F40 Duplicate cleanup** (M): keep the best quality, free the rest
- [ ] **F41 Phone remote over Wi-Fi** (L)
- [ ] **F36 Accessibility, finished** (rest of the work)

**Polished 1.0: watching anime**
- [ ] **F42 Skip intro and credits** (M): from the file's chapters, your own markers, the same sound in another episode, or AniSkip if you allow it
- [ ] **F43 Next-up** (M): next episode counts down and plays; the next episodes and chapters download before you need them
- [ ] **F44 Subtitle tools** (M): size, font, timing, full styled subtitles, remembered languages per show
- [ ] **F45 Screenshot, clip and GIF** (M)
- [ ] **F46 Spoiler shield** (S): unseen titles, thumbnails and summaries stay hidden
- [ ] **F47 Watch party** (L): synced play with friends, each from their own copy; nothing is streamed
- [ ] **F48 New season and movie alerts** (S)
- [ ] **F27 Filler guide and canon-only mode** (extra on F27)

**Polished 1.0: reading manga**
- [ ] **F49 Reader image tools** (M): crop borders, remove black bars, sharpen or upscale, night invert
- [ ] **F50 Bookmarks and panel notes** (M): a gallery of favourite pages and panels
- [ ] **F8 Reader modes** (extra on F8): direction and mode remembered per series, detected automatically
- [ ] **F7 Volume covers** (extra on F7)

**Polished 1.0: both**
- [ ] **F51 Time estimates and catch-up plan** (S): "about 12 min", "14 hours behind", a weekly plan
- [ ] **F52 Journal** (M): your ratings and reviews, optional sync to your tracker's notes
- [ ] **F53 Anime ↔ manga link-up** (M): "continue from chapter 88"; the two libraries still never mix
- [ ] **F54 Relation map** (M): what to watch next, in order
- [ ] **F55 Characters and voice actors** (M): names and initials, not character art; a voice actor's other roles
- [ ] **F56 Discover from a screenshot or panel** (M): anime via trace.moe; manga is experimental
- [ ] **F57 Recommendations** (M): "because you finished X", worked out on your computer; a shelf where every pick says why (RC-09)
- [ ] **F28 Seasonal chart with trailers, and `.ics` export** (extra on F28)

**Polished 1.0: tools and platform**
- [ ] **F58 Create Source** (L): a guided builder for people who don't write code, with no AI in it
- [ ] **F59 Travel pack** (M): a season on a USB stick for a trip
- [ ] **F60 Repair** (S): re-fetch only the files that went missing
- [ ] **F61 Efficient filing** (M): hardlinks or reflinks, so one file lives in two places for free
- [ ] **F62 Remote engine / seedbox** (L): your own qBittorrent, Transmission or home server does the downloading
- ~~**F63 Household profiles**~~ withdrawn in v1.12: Enten is a single-user app

**Added in v1.1 (3 Dec 2026)**
- [ ] **F67 Your Plan to Watch / Read** (S, MVP): your list on Search, in your own order, with priority and *start the next one*
- [ ] **F68 Home section builder** (S, MVP): add, rename, hide and reorder sections, with smart types (almost finished, by genre, because you liked…, custom filter) and preset (v1.5: five ready-made sections with previews: tonight's 30 minutes, new this week from Following, season finale soon, ready offline, unread volumes) and presets
- [ ] **F69 OLED / true black** (S, MVP): pure black on every dark palette
- [ ] **F70 Search filters** (MVP) and **saved searches that notify you** (v1.x)
- [ ] **F64 Direct-download sources** (M, v1.x): sources that return file links instead of torrents
- [ ] **F65 WASM sources** (L, v1.x): a small sandboxed WebAssembly program in a signed `.enten` file for sites without an index; anyone can write one with the Rust kit
- [ ] **F66 Host resolvers** (M, v1.x): one add-on per file host (Mega, Pixeldrain…), shared by every source
- [ ] **F71 Library list + bulk actions** (S, v1.x) · **F72 History filters + CSV export** (S, v1.x)
- [ ] **F10 phone push** · **F14 permission audit** · **F25 group trust from your history** · **F29 night-only and Wi-Fi-only presets** (small extras on existing features)

**Added in v1.2 (3 Dec 2026)**
- [ ] **F73 SeaDex best releases** (S, v1.x): a *SeaDex best* tag on releases, preferred for batches, and upgrade hints
- [ ] **F74 Season planner** (M, Polished): keep / maybe / skip next season, keeps go to Plan to Watch and auto-follow; a recap when the season ends
- [ ] **F75 Franchise watch order** (S, Polished): release or chronological order, progress across every entry, *plan the rest*
- [ ] **F76 Filler guide** (S, Polished): canon / mixed / filler / recap per episode from your marks or a community list; skip filler in auto-download
- [ ] **F77 Better Calendar** (M, v1.x): week, month and season views, countdowns, group delays, `.ics`, manga chapter schedule
- [ ] **F78 Stats profile** (M, v1.x): local + AniList + MyAnimeList + Kitsu in one page, with the differences and a fix for each
- [ ] **F79 Direct source on the series page** (S, v1.x): torrents or your JKAnime source, host links, progress inline
- [ ] **Themes:** Frieren v2 and Journey 旅路 (light, dark and OLED)
- [ ] **F80 Music** (M, Polished): openings, endings and OST on each anime series; play what's in your files, jump to the OP; AnimeThemes.moe if you opt in
- [ ] **F81 Theme playlists** (M, Polished): your own OP/ED playlists, auto-playlists, shuffle/repeat, .m3u export
- [ ] **F82 Download controls on the Downloads page** (M, MVP): limits, pause all, the schedule as a sentence with a quick override, only-while-idle, a Download settings sheet that edits the same settings as Settings (with Undo), a queue you can order, and per-transfer options
- [ ] **F83 Source health** (M, MVP): last check, speed, how often it answers, last error, Check / Check all, Try a search on one source
- [ ] **F84 Source order and Search asks** (S, MVP): drag order, all-at-once or in-order search, Always ask
- [ ] **F85 Repositories: look before you trust** (M, MVP): signature and contents preview, trust tick, Available tab, Update all, per-repo auto-update
- [ ] **F86 Per-source settings** (M, MVP/Polished): language, quality, groups, categories, 18+ (follows Settings → Security), polite rate, permission summary
- [ ] **F87 Move titles between sources** (S, Polished)
- [ ] **F88 Share your list** (S, Polished): export / import sources and repositories, no secrets
- [ ] **F89 Sources page comfort** (S, MVP): filter, sort, bulk select, Start here, Undo

<details><summary>The nerdy details</summary>

Every F-entry has measurable acceptance criteria, e.g. F18 "export → wipe → import restores identical library, progress, history, rules, sources and settings", or F30 "with incognito on, the sync queue receives zero items". See technical §5.
</details>

---

## 20. What we're not building

> **TL;DR** No hosting, no bundled sources, no Enten cloud, no telemetry, no social network, and no torrent upload tool.

- ❌ Hosting, mirroring or indexing content
- ❌ Bundled sources, or an "official" source repository
- ❌ An Enten-run cloud backend (accounts, cloud sync or backup on our servers). Trackers and backup files cover that.
- ❌ iPhone and iPad apps (v1.15)
- ❌ Telemetry, social features (a watch party is a private session you start, not a social network), DRM'd stores, a torrent creation UI, a smart-TV app

**Planned, in the spec, after the MVP:** the built-in player, the LAN remote, stats and recap, collections, watch parties and everything in the polished checklist (§19). **Approved in v1.15 and put in order:** F113–F148 (see ROADMAP-PHASES §7), including light novels, streaming while downloading, custom covers and Kitsu list import. **Still later (not approved yet):** subtitle download, debrid, sites behind Cloudflare / captchas / logins, the Suwayomi bridge, TypeScript authoring for WASM sources, an out-of-process WASM host. **Dropped for now:** extra sync services. **Not picked:** dual subtitles + Anki, local metadata editing. **Out of scope:** iPhone / iPad. See the roadmaps:
→ [ROADMAP-MVP.md](ROADMAP-MVP.md) · [ROADMAP-POLISHED.md](ROADMAP-POLISHED.md) · [ROADMAP-PHASES.md](ROADMAP-PHASES.md)

---

## 21. Words we use

| Word | Means |
|---|---|
| **Mode** | Anime or Manga. A whole separate world in the app. |
| **Unit** | One episode, chapter or volume. |
| **Source** | Somewhere Enten searches: a feed or a plugin you added. |
| **Repository (repo)** | A URL listing source plugins, ideally signed. |
| **Torznab** | The feed standard spoken by Jackett and Prowlarr. |
| **Infohash** | A torrent's fingerprint, used to merge duplicates. |
| **Tracker (sync)** | AniList, MAL or Kitsu. Your watch/read list online. |
| **Palette** | One of the eleven colour themes (Shu, Ai, Matcha, Sakura, Kinzumi, Jazz, Jazz Night, Tokyo, Tokyo Jazz, Tokyo Night, Tokyo Jazz Night). |
| **Ink** | A palette's accent colour. There's one per mode. |
| **Ensō 円相** | The one-stroke circle in the logo. |

*おしまい. That's the whole app. The long version is in [SPEC-technical.md](../reference/SPEC-technical.md).*
