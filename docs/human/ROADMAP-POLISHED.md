# Enten: from MVP to Polished (v1.x)

> **docs v1.0:** this page is **Season 2 (v1.x)**. The approved feature wave that completes the product (arcs 10–15, "Polished 1.0") and the dependency map are in **[ROADMAP-PHASES.md](ROADMAP-PHASES.md)**. The arcs below now carry feature numbers: Arc 2 also finishes **F36**, Arc 5 is **F37**, Arc 6 is **F41**, Arc 7 is **F38**, Arc 8 is **F39 + F40**.

> **TL;DR** The MVP works. Season 2 makes it *delightful*:
> - every screen gets the full RC-03 treatment
> - it gets faster and more accessible, in more languages, with smoother updates
> - source authors get a proper toolkit
> - Enten gains its own player, a phone remote, a yearly recap, collections and cleanup tools
>
> Roughly **5–6 months** after the MVP for one developer; the arcs are mostly independent, so they can be reordered. iOS gets a smart plan instead of a fight with the App Store.

*Durations are rough. Dates in the chart are illustrative and start right after the MVP ships. "Season 2" is the polished v1.x line; each arc can ship as its own 1.x release.*

```mermaid
gantt
    title Enten v1.x, "Season 2" (≈ 23 weeks)
    dateFormat  YYYY-MM-DD
    axisFormat  %b
    section Polish
    第一章 Fresh Ink (visual polish)        :p1, 2027-05-03, 21d
    第二章 Feather-light (perf + a11y)       :p2, after p1, 14d
    第三章 Every Language (i18n + updates)  :p3, after p2, 11d
    section For builders
    第四章 Open Workshop (source kit)       :p4, 2027-05-03, 14d
    section Big features
    第五章 Silver Screen (libmpv player)    :p5, after p3, 28d
    第六章 Remote Control (LAN remote)      :p6, after p5, 18d
    第七章 Year in Review (stats + recap)   :p7, after p6, 11d
    第八章 Shelves & Tidying                :p8, after p7, 14d
```

**The rules of Season 2**
- **Ship arcs as 1.x releases.** Nobody waits six months for a big bang.
- **Polish first, features second.** A beautiful MVP beats a crowded one.
- **Nothing breaks local-first.** No arc adds an Enten server, accounts or telemetry.
- **Every new feature respects mode, palettes, reduced motion and incognito** from day one.

---

## 第一章 · Arc 1: "Fresh Ink" (RC-03 polish everywhere)
**≈ 3 weeks** · *1.1*

> **TL;DR** Downloads, Library and the Reader only got the new header and backgrounds in RC-02 and RC-03. This arc gives every screen the same love the Series page got.

**At the end, you can now…** open *any* screen and feel it was designed, not assembled: themed backgrounds everywhere they make sense, consistent motion, and lovely empty states.

- [ ] **Downloads redesign:** a live "torrent card" with a piece-map strip, per-series grouping, and speed graphs that breathe
- [ ] **Library redesign:** a deeper anime grid (art-tinted shelves), a manga shelf with real spines, and smart filters
- [ ] **Reader polish:** chapter transition cards, a page-turn motion option, a nicer thumbnail scrubber
- [ ] Themed backgrounds tuned per screen (hero vs calm), with no contrast regressions
- [ ] Motion audit: one timing language, nothing over 900 ms, and reduced motion is perfect
- [ ] All 44 palette combinations re-checked on the new screens; empty and error states for every list

**Done when:** a "screenshot every screen × mode × light/dark × 11 palettes" run has zero visual bugs and AA contrast everywhere.

---


- [ ] **Home, Polished (F32 extras):** tracker blocks (trending, seasonal, plan-to-watch / currently), more layouts, optional block resize, and a way to export / share a layout (no official gallery required)
## 第二章 · Arc 2: "Feather-light" (performance + accessibility)

*Feature numbers: finishes **F36** (accessibility): reader announcements, keyboard reorder, axe in CI.*
**≈ 2 weeks** · *1.2*

> **TL;DR** Make it feel instant and usable by everyone: keyboard, screen readers, big text, reduced motion.

- [ ] Profile startup, library scroll, search fan-out and the reader; fix the top 5 hot spots
- [ ] Virtualize everything that can grow; decode images off-thread everywhere
- [ ] A cover cache that respects its size cap, and pre-sizes covers for lists
- [ ] A screen-reader pass (NVDA, VoiceOver, TalkBack): labels, landmarks, live regions for download progress
- [ ] Focus order and visible focus in every palette; 200 % text scaling without clipping
- [ ] A perf budget check in CI (startup, idle memory, list fps)

**Done when:** the budgets in SPEC §18 hold on a 2020 laptop and a mid-range Android, and a full keyboard-only + screen-reader walkthrough completes every core flow.

---

## 第三章 · Arc 3: "Every Language" (i18n + smoother updates)
**≈ 1.5 weeks** · *1.3*

> **TL;DR** Beyond English and Spanish: a translation workflow anyone can join, plus calmer updates.

- [ ] An open translation workflow (string catalogs in the repo, contributor guide, pseudo-locale CI)
- [ ] Next locales by demand (e.g. Português (BR), Français, Deutsch, 日本語)
- [ ] Locale-aware sorting, dates and sizes everywhere; mode words via ICU `select`
- [ ] Updater: a **beta channel**, release notes in-app, "remind me later", never during active downloads
- [ ] Optional staged rollout (a static manifest per channel, still no server-side tracking)

**Done when:** a new locale can be added with zero code changes, and an update never interrupts a download.

---

## 第四章 · Arc 4: "Open Workshop" (source developer kit + repo template)
**≈ 2 weeks** · *can run in parallel with Arc 1*

> **TL;DR** Make it a joy to build and publish sources, so the community, not you, covers the world's sites.

**At the end, someone else can…** run `enten-source init --type html`, test it against a site with `test --query`, push it to a template repo, and have GitHub sign and publish a repo that anyone can paste into Enten.

- [ ] The full `enten-source` CLI: `init`, `validate`, `test`, `probe`, `bench`, `keygen`, `sign`, `build-index`
- [ ] Fixture record/replay so CI never hammers live sites
- [ ] The repo template + GitHub Actions: validate → test → sign → publish to Pages
- [ ] Key pinning, rotation via `nextPublicKey`, and clear "unsigned" UX in Enten
- [ ] A "Writing a source" docs page with fictional example sites
- [ ] The WASM plugin loader (`enten:source@1`) with a permission prompt (planned, not only a stretch)
- [ ] Safety+: optional ClamAV (`clamdscan`), a signed blocklist feed, a signed revocation list (no Enten server)

**Done when:** a developer who has never seen Enten publishes a working, signed repo in under an hour using only the docs.

---

### Added in docs v1.1 (revised v1.9): direct-download, WASM sources and host resolvers (F64–F66)

Some sites offer download links instead of torrents. Arc 4 makes them usable **without** Enten becoming a streaming app or shipping anyone's site:

- **F64 DDL sources:** a manifest (no code) that returns file links; files go through the download manager into the same library, with the Safety Check.
- **F66 host resolvers:** one WASM add-on per file host (Mega, MediaFire, Google Drive, Pixeldrain…), shared by every source.
- **F65 WASM sources:** a small WebAssembly program in a signed `.enten` file, for sites that need steps (like JKAnime). It can only reach the sites it declares and never touches your files. Written with the Rust kit and `enten-source` tool; the format is documented and anyone can write one. (Until 6 Dec this was a JavaScript file in QuickJS; that plan is dropped.)
- **Order (8 Dec):** finish torrents first, then JKAnime. Cloudflare-protected sites wait. Yassett's Nyaa and JKAnime sources stay private; the project maintains no public sources.

### Added in docs v1.2: planner, watch order, filler guide, better calendar, stats profile, SeaDex (F73–F79)

- **F73 SeaDex picks** (v1.x, Arc 7): a *SeaDex best* badge on releases, prefer it for batches, and a *better release available* hint on the series page.
- **F77 Calendar views** (v1.x, Arc 7): week, month and season views in your time zone, countdowns, how late each group usually is, `.ics` export, and a chapter schedule for manga.
- **F78 Stats profile** (v1.x, Arc 7): one statistics page that merges Enten with AniList, MyAnimeList and Kitsu, and shows where they disagree with a fix button.
- **F79 Direct source on the series page** (v1.x, Arc 4): pick *Torrents* or a direct source (e.g. your private JKAnime) right in the episode list.
- **F74 Season planner**, **F75 watch order**, **F76 filler guide** (Polished 1.0, Arcs 11–12): plan next season with keep / maybe / skip, see a franchise in release or chronological order, and skip filler in auto-download.

## 第五章 · Arc 5: "Silver Screen" (built-in libmpv player)

*Feature number: **F37** (built-in player). Gate for F42–F47 in Polished 1.0.*
**≈ 4 weeks** · *1.4, the big one*

> **TL;DR** Watch inside Enten with a player that knows anime: it remembers your audio and subtitle choice per series, skips intros, and does Anime4K upscaling. External players stay supported.

- [ ] libmpv embedded via Tauri, with hardware decoding on every desktop platform
- [ ] Remembers the audio and subtitle track per series ("always JP audio + EN subs from this group")
- [ ] Skip intro/outro from file chapters or user-set markers, plus an "always skip" option
- [ ] Shader presets: Anime4K and friends, with a quality/performance toggle
- [ ] The same progress pipeline as F20, so history, Up Next, sync and incognito just work
- [ ] A player UI in the Enten style: minimal, palette-aware, keyboard-first
- [ ] Check the licensing of the libmpv build (LGPL vs GPL options) before shipping

**Done when:** a full season can be watched start to finish without leaving Enten, with tracks remembered and intros skipped, at no more than 10 % extra CPU vs standalone mpv.

---

## 第六章 · Arc 6: "Remote Control" (mobile remote over LAN)

*Feature number: **F41**. Its protocol is also the base of the optional headless-engine mode of F62.*
**≈ 2.5 weeks** · *1.5*

> **TL;DR** Your phone becomes a remote for desktop Enten: browse, queue, pause and check progress from the couch. It's LAN only, paired with a QR code, and there's still no server.

- [ ] Pairing by QR code (a one-time key exchange), with an encrypted channel (e.g. Noise)
- [ ] Desktop discovery on the LAN (mDNS); the remote is off by default and a toggle in Settings
- [ ] Remote screens: Up Next, Downloads, Search → Get, Following
- [ ] Per-device revoke; connections are visible in Settings → Network

**Done when:** pairing takes under 30 seconds, and nothing is reachable off the LAN or by unpaired devices.

---

## 第七章 · Arc 7: "Year in Review" (statistics + yearly recap)

*Feature number: **F38**.*
**≈ 1.5 weeks** · *1.6, the fun one*

> **TL;DR** How many hours of anime, how many chapters, your top genres, groups and streaks, plus a yearly recap card that's made locally and shared only if you want to.

- [ ] A Stats page per mode: time, units, completion rate, genres, studios/authors, groups
- [ ] Streaks and "your busiest day"
- [ ] **F109** (v1.13): *The road so far* lights up toward the hovered cover and has four layouts (Road, Mountain path, Seasons, Constellation)
- [ ] **F110** (v1.13): the recap is a nine-card full-screen story (tap / keys / hold), per mode; **F111** (Polished): save it as an image
- [ ] **F112** (v1.14): *Blur effects* in Settings → Appearance (Auto / On / Off); small 2–6 px blur on Windows / macOS, opt-in on Linux (D-59)
- [ ] **F113** (v1.15): *Blur strength* Small / Medium / High (default High) next to Blur effects (D-60)
- [ ] A yearly recap: a short animated story in your palette, exportable as an image
- [ ] Incognito series are always excluded

**Done when:** the recap is generated offline in under 2 seconds and contains nothing from incognito series.

---

## 第八章 · Arc 8: "Shelves & Tidying" (collections + cleanup tools)

*Feature numbers: **F39** (collections, tags, custom lists) and **F40** (duplicate and quality cleanup).*
**≈ 2 weeks** · *1.7*

> **TL;DR** Organize your way with collections and tags, and let Enten find duplicates and lower-quality copies to free space.

- [ ] Collections ("Comfort shows", "Read with friends") and smart collections from filters
- [ ] Custom tags, with tag filters across Library and Search
- [ ] Duplicate finder: the same unit in several qualities or groups; keep the best by your release preferences
- [ ] A cleanup report with sizes, and a one-click "move to trash"

- [ ] **F115** (v1.15): franchise grouping in the Library (one card per franchise, parts in order); **F132** themed collections; **F140** tracker categories as collections

**Done when:** a 1,000-series library can be cleaned with nothing deleted that wasn't shown first.

*v1.15: the rest of the approved backlog (F113–F148) is ordered in `ROADMAP-PHASES.md` §7.*

---

## ~~第九章 · Arc 9: "Across the Sea" (the iOS plan)~~ — withdrawn in v1.15

> **Out of scope (D-61, 13 Dec 2026):** Enten is not meant for iPhone / iPad (Yassett, t98u). The arc keeps its number; nothing below is planned. Kept only as history.

**≈ 3 weeks, including research** · *1.x, when the time is right*

> **TL;DR** iOS kills background work and the App Store dislikes torrent clients, so don't fight it. Ship iOS as a **companion**: a LAN remote, a reader and a progress tracker, with torrenting only where it's allowed.

- [ ] **iOS companion app:** the LAN remote from Arc 6, plus Up Next, sync and the manga reader for files you copy over
- [ ] Torrenting on iOS only as a foreground "while open" mode, via TestFlight, sideloading or the EU alternative marketplaces
- [ ] Files live in the app container and are visible in the Files app
- [ ] An honest UI: "downloads pause when Enten is in the background"

**Done when:** the companion passes App Store review on its own merits, and the torrent-capable build is documented for sideload/EU users.

---

## 第十〜十五章 · Polished 1.0 (approved, after Season 2)

Yassett approved every proposed feature on 2 Dec 2026. They are ordered, with dependencies and rough sizes, in **[ROADMAP-PHASES.md](ROADMAP-PHASES.md)**; each has a contract in [`polished-features.md`](../reference/polished-features.md).

| Arc | Name | Features |
|---|---|---|
| ~~10~~ | ~~**Many Hands**~~ | ~~F63 household profiles~~ withdrawn in v1.12 (D-55) |
| 11 | **Know Your Shelf** | F54 relation map, F53 anime↔manga link-up, F55 characters & voice actors, F48 alerts, F28 chart + trailers + `.ics`, F46 spoiler shield, F51 time estimates + catch-up plan, F52 journal, F57 recommendations |
| 12 | **On Screen** (needs the Arc 5 player) | F44 subtitles, F42 skip intro/credits, F27 canon-only, F43 next-up, F45 capture, F56 discover from a screenshot, F47 watch party |
| 13 | **Reader Craft** (parallel) | F8 modes, F7 volume covers, F49 image tools, F50 bookmarks |
| 14 | **Plumbing & Power** | F61 hardlink/reflink, F60 repair, F25 group trust, F29 presets, F10 phone push, F14 permission audit, F59 travel pack, F62 remote engine |
| 15 | **Open Workshop II** | F58 Create Source builder (last) |

## いつか · Someday (no promises, lots of love)
- **Light novels:** an EPUB reader, as its own mode or a manga sub-mode
- **Streaming while downloading:** sequential pieces + the built-in player
- **Debrid services:** for people who use them
- **WASM source plugins**, fully on (once Arc 4's flag graduates)
- **Private-tracker logins** per source
- **Custom covers** per series, **subtitle downloads**, and **Kitsu list import**
- **Suwayomi bridge** (F34, manga only)

*Promoted out of Someday on 2 Dec 2026: watch parties (now F47) and the Create Source builder (now F58).*

**Still never:** hosted content, bundled sources, an Enten cloud, telemetry. (See [SPEC.md](SPEC.md) §20.)

*完. The full technical details live in [SPEC-technical.md](../reference/SPEC-technical.md). The MVP plan is in [ROADMAP-MVP.md](ROADMAP-MVP.md).*
