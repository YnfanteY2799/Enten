# Enten: all phases, in order, with dependencies

> **TL;DR** Yassett approved every feature idea for the polished version. This page orders them. The **MVP** stays lean: it grows by only three small things (open-in-Enten, tracker list import, an accessibility slice). **v1.x ("Season 2")** is unchanged: the player, the phone remote, stats and recap, collections, cleanup. **Polished 1.0** is the approved wave: 6 arcs, **22 new features plus 8 additions to existing ones**, about **17 months** for one developer (about 15.5 with the reader arc in parallel). The detailed contract for every feature is [`docs/reference/polished-features.md`](../reference/polished-features.md).

*Durations are rough and for one developer: S ≈ 1 week, M ≈ 2.5 weeks, L ≈ 6.5 weeks. They are planning aids, not promises. "MVP", "v1.x" and "Polished 1.0" are **phase names**, not version numbers; the real version numbers are decided when each ships.*

**Rules for ordering**
1. **Local-first and no Enten server** never bends (SPEC §20). Every optional network call is in the ledger (`polished-features.md` §3) and off by default.
2. **Nothing in the MVP waits for Polished.** Only the three MVP additions below are pulled in.
3. **Dependencies decide order**, then value. Features that need the built-in player (F37) cannot start before it.
4. ~~**Schema-heavy first.** Household profiles (F63)~~ Withdrawn in v1.12 (D-55): Enten is single-user, so no table carries a `profile_id` and there is nothing to schedule first.
5. **Design before code.** RC-08 (`design/rc-08/`; RC-07 where unchanged) is the prototype for F1–F79 (RC-06 / RC-05 for screens it did not change). Build each arc to those screens, in the same visual language; don't redesign mid-flight.

---

## 1. Phase overview

| Phase | What ships | Features | Rough size |
|---|---|---|---|
| **MVP** | The usable desktop app + Android beta (`ROADMAP-MVP.md`) | F1–F36 (F34's Suwayomi bridge and the finish of F36 are not MVP) | 16.5 wk planned **+ ≈ 4–5 wk** for F3 open-in-Enten (1), F35 (2.5), F36 slice (1.5) |
| **v1.x "Season 2"** | Polish, player, remote, recap, collections, direct-download and WASM sources (`ROADMAP-POLISHED.md`, arcs 1–9) | F36 (finish), F37, F38, F39, F40, F41, **F64–F66** (Arc 4), F70 saved searches, **F71** (Arc 8), **F72** (Arc 7) | ≈ 23 wk (unchanged) |
| **Polished 1.0** | The approved feature wave (arcs 10–15 below) | F42–F63 plus the merged extensions to F7, F8, F10, F14, F25, F27, F28, F29 | ≈ 75 wk sequential; ≈ 68 wk with arc 13 in parallel |
| **Approved backlog (v1.15)** | RC-18 delta + everything approved t95u–t100u, in seven phases (§7) | F113–F148 (+ F55 moved earlier) | ≈ 50 wk sequential (§7) |
| **Later** | Not approved yet (needs more knowledge first, t98u / t99u) | Subtitle download, debrid, Cloudflare / captcha / login sites and per-source logins (D-36), Suwayomi bridge (F34), TypeScript authoring for WASM sources, out-of-process WASM host. *(v1.15 fix: this row used to say "WASM plugins"; WASM sources are approved, F65 in Arc 4. Light novels, streaming, custom covers and Kitsu import moved to §7.)* | n/a |
| **Dropped / not picked / out of scope** | v1.15 (D-61, D-63) | Dropped for now: extra sync services. Not picked: dual subtitles + Anki, local metadata editing. Out of scope: iPhone / iPad (Arc 9 withdrawn). | 0 |

## 2. Dependency map

```mermaid
flowchart LR
  subgraph MVP
    F3[F3 engine + open-in-Enten]
    F2[F2 matching]:::m
    F6[F6 library]:::m
    F7[F7 series page]:::m
    F8[F8 reader]:::m
    F15[F15 trackers]:::m
    F25[F25 release prefs]:::m
    F26[F26 Up Next]:::m
    F27[F27 filler markers]:::m
    F28[F28 calendar]:::m
    F31[F31 Safety]:::m
    F34[F34 Mihon compat]:::m
    F35[F35 list import]
    F36a[F36 a11y slice]
  end
  subgraph v1x[v1.x]
    F37[F37 player]
    F41[F41 LAN remote]
    F38[F38 stats + recap]
    F39[F39 collections]
    F40[F40 cleanup]
    F36b[F36 a11y finish]
  end
  subgraph P1[Polished 1.0]
    F63[F63 withdrawn]
    F54[F54 relation map]
    F53[F53 link-up]
    F55[F55 characters]
    F48[F48 alerts]
    F51[F51 estimates + plan]
    F46[F46 spoiler shield]
    F57[F57 recommendations]
    F52[F52 journal]
    F44[F44 subtitles]
    F42[F42 skip]
    F43[F43 next-up]
    F45[F45 capture]
    F56[F56 discover]
    F47[F47 watch party]
    F49[F49 image tools]
    F50[F50 bookmarks]
    F61[F61 hardlink]
    F60[F60 repair]
    F59[F59 travel pack]
    F62[F62 remote engine]
    F58[F58 Create Source]
  end
  F34 --> F35
  F15 --> F35
  F2 --> F54
  F54 --> F53
  F54 --> F57
  F38 --> F57
  F54 --> F48
  F7 --> F55
  F37 --> F44
  F37 --> F42
  F37 --> F43
  F37 --> F45
  F37 --> F47
  F42 --> F43
  F27 --> F43
  F26 --> F43
  F25 --> F43
  F45 --> F56
  F8 --> F49
  F8 --> F50
  F6 --> F60
  F31 --> F60
  F3 --> F61
  F40 --> F61
  F61 --> F59
  F3 --> F62
  F41 --> F62
  F31 --> F62
  F15 --> F52
  F46 -.-> F43
  F46 -.-> F54
  SDK[source SDK + stable manifests, v1.x arc 4] --> F58
  F14[F14 sources]:::m --> F58
  classDef m fill:#eee,stroke:#999;
```

*Solid arrows are hard dependencies; dotted are "honours" or "should come first".*

## 3. MVP additions (kept deliberately small)

| Feature | Where in the MVP milestones (`SPEC-technical.md` §21) | Effort |
|---|---|---|
| **F3 open-in-Enten + drop folder** | M2 (with Downloads and single-instance); Android intent filters in M6 | S |
| **F35 tracker list import** | Logic in M1 (shares code with F34 and the AniList client); the Setup/Settings entry points in M2 and M7 | M |
| **F36 accessibility slice** | Rules from M2 on (focus, names, tokens); screen-reader audit in M7 | M (spread out) |
| **F67 Plan to Watch / Read** (v1.1) | M3 with Library and Search (`plan_order`); Plan button on Series | S (≈ 3 d) |
| **F68 Home section builder** (v1.1) | M2/M3 with F32 Home (local block types + builder screen; tracker types stay Polished) | S (≈ 4 d) |
| **F69 OLED** (v1.1) | M2 with theming (one class, generated tokens, contrast test) | S (≈ 1 d) |
| **F70 search filters** (v1.1) | M2 with Search (URL-state filters); saved searches are v1.x | S (≈ 2 d) |

Everything else approved is **not** in the MVP.

## 4. v1.x "Season 2" (unchanged arcs, now with feature numbers)

Arc 4 *Open Workshop* now also carries **F64 DDL sources** (first: manifest-only, reuses the JSON adapter + an HTTP transfer path), then **F65 WASM sources** and **F66 host resolvers** (the wasmtime host and `.enten` packages are the big item, spike first; revised docs v1.9 — QuickJS withdrawn). Arc 7 adds **F72**, Arc 8 adds **F71**, and saved searches (F70) ship with Arc 1. Arc 2 *Feather-light* also **finishes F36**. Arc 5 *Silver Screen* = **F37** (the gate for F42–F47). Arc 6 *Remote Control* = **F41**. Arc 7 *Year in Review* = **F38**. Arc 8 *Shelves & Tidying* = **F39 + F40**. Details in `ROADMAP-POLISHED.md`.


### 4.1 Added in docs v1.2 (suggested phases, F73–F79)

Placement **accepted** (see below). None of these touch the MVP milestones, except that the MVP Calendar keeps its week view.

| Feature | Suggested phase / arc | Why there | Needs | Effort |
|---|---|---|---|---|
| **F73 SeaDex picks** | v1.x · Arc 7 (with F25 group trust inputs) | small, read-only, high value for batch quality | AniList ids (M1), release matching (F2) | S (≈ 4 d) |
| **F77 Calendar views** | v1.x · Arc 7 | extends the MVP week view; group delays come from data the MVP already logs | F28 week view, F5 poll timestamps | M (≈ 2 wk) |
| **F78 Stats profile** | v1.x · Arc 7, as part of F38 | same arc as stats/recap; tracker reads reuse F15/F35 clients | F38, F15 | M (≈ 2.5 wk) |
| **F79 Direct source on Series** | v1.x · Arc 4, after F64 + F66 | UI over the DDL plumbing; no new backend | F64, F66 (F65 for JKAnime) | S (≈ 4 d) |
| **F75 Franchise watch order** | Polished · Arc 11, right after F54 | the relation graph is F54's data | F54, F67 | S (≈ 5 d) |
| **F74 Season planner** | Polished · Arc 11, with F28 chart | the chart is the planner's input | F28 chart, F67, F5 | M (≈ 2 wk) |
| **F76 Filler/canon guide** | Polished · Arc 12 with F27 canon-only; badges + user marks can ship early in v1.x | skip logic hooks into the F5 queue; community lists share the repo trust code | F27, community_lists, F5 | S (≈ 5 d) |

Arc 7 grows from ≈ 11 d to ≈ 6.5 wk with F73, F77 and F78; if that turns out to be too much, F77's month/season views are the part that can slide to Arc 11.

**Decided by Yassett on 3 Dec 2026 (docs v1.3):** the phases below are **accepted as suggested** ("yes, let's do as you suggest"): F73 SeaDex, F77 Calendar views and F78 Stats profile in **v1.x Arc 7**; F79 in **Arc 4**; F74 Season planner and F75 Franchise watch order in **Polished Arc 11**; F76 Filler/canon in **Polished Arc 12**, with the badges and the user's own marks allowed to ship earlier in v1.x. **F73 SeaDex is off by default** (opt-in). **F76 data comes from both** the user's own marks and community lists the user adds. **QuickJS (rquickjs) is approved** as the F65 sandbox (*withdrawn 6 Dec 2026: F65 is WASM, D-30*). **Still open:** whether F67–F70 stay in the MVP.

### 4.2 Added in docs v1.3 (RC-08, no new feature IDs)

- **F77 / F78 redesign** (design only; same contracts and phases): Stats becomes an editorial, story-first page (hero sentence, journey road, genre cover collages, studio/author rows, season shelves, ink charts, hanko milestones; all numbers one click away under *Behind the scenes*; tracker differences in a side drawer). Calendar gains a week **Timeline** with a live now-line, art-card Week, cover Month with a day drawer, poster Season grouped by weekday, a Today strip and a mobile Agenda.
- **F12 palettes:** 17 (adds Frieren Night, Journey Night, Akira, Akira Night). MVP cost: tokens only (+½ d for contrast checks).
- **Mode flip "ink tide"** (F7 shell motion, MVP M06 with the theme engine): ≈ 1 d.

### 4.3 Added in docs v1.4 (RC-09, no new feature IDs)

- **F19 / F72 History journal** (design only; same phases): hero sentence + resume card, "This time last year", day entries with prose, week strips, ink month rail; filters, pause, memories, CSV and clear in one quiet drawer. MVP cost over the plain list: ≈ 1.5 d (M14 with F19); the F72 drawer stays v1.x Arc 7.
- **F57 For you shelf** (Polished Arc 11 with F54/F38 as before): hero pick with reason chips, because / mood / people / rewatch / plan shelves. ≈ 1 d over the plain grid.
- **F16 Setup fixes** (MVP M06): the eight acceptance items in `polished-features.md` §2.10 (Skip reachable, scrollable stage, EN/ES live, Browse = Tauri folder dialog, draft + `?step=` survive Back/Next/reload, Mihon import option, full summary, 17-palette list). ≈ 1 d, mostly tests.

### 4.4 Added in docs v1.5 (RC-10, no new feature IDs)

- **F5 / F6 / F4 redesign** (design only; same contracts and phases): Following hero + live countdown + ink week + rules as sentences (≈ 1 d over the list, M10 with F5); Library shelf with spines (≈ ½ d, M08 with F6; F71 list unchanged); Downloads prose status, ink bars, speed line, direct beside torrents (≈ 1 d, M07 with F4; direct column lands with F64 in v1.1).
- **F68 ready-made sections** (MVP with F68): five local block types + gallery with previews + Tonight / Offline presets. ≈ 1 d (queries are local; `finale_soon` needs season / volume length from metadata, falls back to the series total).
- **F16 embedding rule** (MVP M06): no form submission, History-API navigation, storage that may throw; the sandboxed-iframe scenario in the Setup check. ≈ ½ d.

### 4.5 Added in docs v1.6 (RC-11)

- **Search redesign** (F1/F2/F67/F70, design only; MVP M09): question hero, match hero, grouped releases, filters drawer. ≈ 1 d.
- **F33 Require lock** (MVP M15 with Security): Rust lock state, Argon2id + keychain, idle and session-lock events, PIN pad with backoff, Windows Hello / Touch ID / BiometricPrompt, recovery through the OS. ≈ 2 d.
- ~~**F63 Profiles**~~ **Withdrawn in v1.12 (D-55).** Nothing to build; the estimate is gone.
- **F80 Music** (new, Polished Arc 11 next to F75 / F55): AnimeThemes.moe client (opt-in), chapter and audio-match detection, More → Music, teaser, player hand-off. ≈ 2 d.
- **F81 Theme playlists** (new, Polished Arc 11 after F80): tables, page, reorder, auto-playlists, `.m3u` export. ≈ 2 d.

### 4.6 Added in docs v1.7 (RC-12)

- **F82 Download controls** (MVP, part of M08 Downloads and F29): `downloads_set_limits`, pause/resume all, `bandwidth_rule_now` and the override timer, the Download settings sheet from the settings registry, queue order and live *Active at once*. ≈ 3 d. *Only download while idle* needs per-OS idle detection (≈ 1 d, can slip to v1.x). The *Direct downloads* group waits for F64/F66; per-profile values for F63.

### 4.7 Added in docs v1.8 (RC-13)

- **F83–F85, F89 Sources page (MVP, part of M03 Sources):** `sources_check` / `source_health` (24-row ring), `sources_try_search`, `repos_preview` + trust, Available / Update all, bulk actions in the UI. ≈ 3 d on top of the existing source list. `sources.searchMode = ordered` needs the Search merge to run sources sequentially (≈ 0.5 d).
- **F86 per-source sheet:** language and quality preferences are MVP (they feed result ranking); preferred groups, polite rate and the permission summary are Polished (the summary needs F65's manifest permissions). ≈ 2 d.
- **F87 Move titles, F88 Share your list (Polished):** ≈ 1.5 d together; F87 needs a per-source title match call (`sources_match_titles`).

### 4.8 Added in docs v1.10 (RC-14, 12 Dec 2026)

- **F90 Setup → Lock** (MVP, Milestone 06b): optional PIN in Setup; 7 steps. ≈ 0.5 d on top of the Setup shell.
- **F92 Lock settings** (MVP, Milestone 06b): Settings → Security and Devices, `lock_*` commands, Argon2id in the keychain, wrong-try pause in Rust, OS events for minimise / session lock, opaque curtain. ≈ 3 d.
- ~~**F91 Profile screen**~~ **Withdrawn in v1.12 (D-55).** Removing the repo's profile placeholder is ≈ 0.5 d inside 06b.

### 4.9 Added in docs v1.11 (RC-15, 12 Dec 2026)

Order after M06: **06b → 06c → 04b → 07** (D-52). No migration for F93–F108, and none for the lock or sync (v1.12: no `0007_profiles`, no `0008_profile_sync`; the next migration number goes to the next feature that really needs one).

| F | Feature | Phase | Milestone | Size |
|---|---|---|---|---|
| F93 | VPN guard (formalises `bindInterface` / `killSwitch`) | MVP | 04b | ≈ 1.5 d |
| F94 | Connection check | v1.x | 07 | ≈ 1.5 d |
| F95 | Stalled release swap | v1.x | 07 | ≈ 1.5 d |
| F96 | Peer blocklists | v1.x | 04b | ≈ 1 d |
| F97 | Tray icon + close-to-tray | MVP | 06c | ≈ 1.5 d |
| F98 | When downloads finish | v1.x | 06c | ≈ 1 d |
| F99 | OS media controls | v1.x | 06c (OS) + 19 (player) | ≈ 1 d |
| F100 | Proxy (SOCKS5 / HTTP) | v1.x | 04b | ≈ 1.5 d |
| F101 | Laptop & metered rules (supersedes `pauseOnMetered`) | v1.x | 04b | ≈ 1 d |
| F102 | Disk guard (part of F21) | MVP | 04b | ≈ 0.5 d |
| F103 | Seeding end action (part of F82) | MVP | 04b | ≈ 0.5 d |
| F104 | Import from qBittorrent | v1.x | 07 | ≈ 1.5 d |
| F105 | Start with the system | MVP | 06c | ≈ 0.5 d |
| F106 | Clipboard magnets (opt-in) | v1.x | 06c | ≈ 0.5 d |
| F107 | Global shortcuts | v1.x | 06c | ≈ 0.5 d |
| F108 | Anime4K upscaling | Polished | 19 | ≈ 2 d |
| F109 | The road so far: hover + four layouts (v1.13) | v1.x | 21 | ≈ 2 d |
| F110 | Recap story, nine cards (v1.13) | v1.x | 21 | ≈ 4 d |
| F111 | Recap share image (v1.13) | Polished | 21 | ≈ 1 d |
| F112 | Blur effects setting + pre-blurred fade-in (v1.14) | v1.x | 06 follow-up | ≈ 0.5 d |

Also in v1.11: kids profiles removed (D-48). v1.12 (D-55) removed profiles altogether; accessibility, download folder, Home layout and sync are plain app-wide data (the ≈ 1.5 d + ≈ 1 d of per-profile work in v1.11 is gone).

### 4.10 Added in docs v1.15 (RC-18 + the approved backlog)

RC-18 (F113–F119) is phase 1 of §7. F120–F148 are phases 2–7. Full contracts: `polished-features.md` §2.21–§2.22; RC-18 screens: `library-following.md`.

| F | Feature | Phase label | Milestone | Size | Phase (§7) |
|---|---|---|---|---|---|
| F113 | Blur strength | v1.x | 06 follow-up | ≈ 0.5–1 d | Phase 1 |
| F114 | Library, redesigned | MVP | 08 (with F6) | ≈ 1 wk | Phase 1 |
| F115 | Franchise grouping | v1.x | 22 (with F39) | ≈ 1 wk | Phase 1 |
| F116 | Following, redesigned | MVP | 09–10 (with F5) | ≈ 1 wk | Phase 1 |
| F117 | Kaomoji empty states | MVP | 06 (shell kit) + each screen | ≈ 0.5–1 d | Phase 1 |
| F118 | Sidebar sub-menus | MVP | 06 (shell) | ≈ 0.5–1 d | Phase 1 |
| F119 | Follow a studio or author | v1.x | 09 (alerts) + 15 | ≈ 1 wk | Phase 1 |
| F120 | Watch or read while downloading | v1.x | 19 (player) + 10 (reader) | ≈ 2.5 wk | Phase 2 |
| F121 | Malware hardening | MVP | 05 follow-up (05b) | ≈ 2.5 wk | Phase 2 |
| F122 | File formats | v1.x | 10 + 19 | ≈ 1 wk | Phase 2 |
| F123 | Player extras | Polished | 19 | ≈ 2.5 wk | Phase 2 |
| F124 | External players | MVP | 08 (with F20) | ≈ 1 wk | Phase 2 |
| F125 | Reader auto-scroll and auto page turn | v1.x | Arc 13 (reader) | ≈ 1 wk | Phase 2 |
| F126 | Skip duplicate chapters | v1.x | 10 | ≈ 1 wk | Phase 2 |
| F127 | Light novels (EPUB) | v1.x | 10b | ≈ 2.5 wk | Phase 2 |
| F128 | Custom covers | v1.x | 08 | ≈ 0.5–1 d | Phase 2 |
| F129 | Home blocks | v1.x | 07 follow-up | ≈ 2.5 wk | Phase 3 |
| F130 | Music, redesigned, with a global strip | Polished | Arc 11 (with F80 / F81) | ≈ 2.5 wk | Phase 3 |
| F131 | Journal screen | Polished | Arc 11 (with F52, moved earlier) | ≈ 1 wk | Phase 3 |
| F132 | Themed collections | v1.x | 22 | ≈ 1 wk | Phase 3 |
| F133 | People page | Polished | Arc 11 | ≈ 2.5 wk | Phase 3 |
| F134 | Discover | Polished | Arc 11 | ≈ 2.5 wk | Phase 4 |
| F135 | Blended suggestions | Polished | Arc 11 (after F57) | ≈ 1 wk | Phase 4 |
| F136 | News feeds (RSS) | Polished | 15 | ≈ 1 wk | Phase 4 |
| F137 | Community reviews | Polished | Arc 11 | ≈ 1 wk | Phase 4 |
| F138 | Review and notes sync | Polished | 12 follow-up | ≈ 1 wk | Phase 5 |
| F139 | MAL tags, priority and comments | v1.x | 12 follow-up | ≈ 1 wk | Phase 5 |
| F140 | Tracker categories → collections | v1.x | 12 + 22 | ≈ 1 wk | Phase 5 |
| F141 | Tracker episode offset | v1.x | 12 | ≈ 0.5–1 d | Phase 5 |
| F142 | Kitsu list import | v1.x | 12 (with F35) | ≈ 0.5–1 d | Phase 5 |
| F143 | Kotatsu / Komikku import + CSV export | v1.x | 12 (with F34) | ≈ 1 wk | Phase 5 |
| F144 | LAN sync PC ↔ Android | v1.x | 20 follow-up | ≈ 2.5 wk | Phase 5 |
| F145 | Japanese reading aids | Polished | Arc 13 | ≈ 2.5 wk | Phase 6 |
| F146 | Cast to a TV | Polished | 19 follow-up (last) | ≈ 2.5 wk | Phase 7 |
| F147 | Volume boost | Polished | 19 follow-up (last) | ≈ 0.5–1 d | Phase 7 |
| F148 | Small accessibility touches | Polished | 16 follow-up (last) | ≈ 1 wk | Phase 7 |

## 5. Polished 1.0 arcs, in order

| Arc | Name | Features | Needs | Size |
|---|---|---|---|---|
| ~~**10 · 第十章**~~ | ~~**Many Hands**~~ | ~~**F63** household profiles~~ withdrawn in v1.12 (D-55) | n/a | 0 |
| **11 · 第十一章** | **Know Your Shelf** (metadata and local intelligence; no player needed) | **F54** relation map → **F75** watch order → **F53** link-up, **F74** season planner (with F28), **F55** characters & voice actors, **F48** season/movie alerts, **F28** chart + trailers + `.ics`, **F46** spoiler shield, **F51** time estimates + catch-up plan, **F52** journal, **F57** recommendations (after F54 and F38) | F2, F7, F15, F38 | 6 M + 3 S + F28 ≈ 18 wk |
| **12 · 第十二章** | **On Screen** | **F44** subtitles, **F42** skip, **F27** canon-only + **F76** skip filler, **F43** next-up (both modes), **F45** capture → **F56** discover, **F47** watch party last | **F37**, F26, F25 | ≈ 20 wk |
| **13 · 第十三章** | **Reader Craft** (can run in parallel with 11 or 12) | **F8** modes/auto-detect, **F7** volume covers, **F49** image tools, **F50** bookmarks | F8 | ≈ 7 wk |
| **14 · 第十四章** | **Plumbing & Power** | **F61** hardlink/reflink, **F60** repair, **F25** group trust, **F29** presets, **F10** phone push, **F14** permission audit, **F59** travel pack, **F62** remote engine (needs F41) | F31, F40, F41 | ≈ 16.5 wk |
| **15 · 第十五章** | **Open Workshop II: Create Source** | **F58** builder | stable manifests, `enten-source validate`, F14 | L ≈ 6.5 wk |

**Why this order**
- Arc 10 (profiles) was withdrawn in v1.12 (D-55); the arcs keep their numbers.
- Arc 11 next: biggest value for watchers and readers, needs nothing but AniList and the MVP.
- Arc 12 needs the v1.x player; it is the arc people will feel most.
- Arc 13 is independent and small, so it fills gaps (or runs alongside).
- Arc 14 is plumbing: valuable, but nobody notices until it is missing. F62 waits for F41's protocol.
- Arc 15 last on purpose: the builder is only as good as the manifest types and the test panel under it, and must not delay Search, Safety or backups.

```mermaid
gantt
    title Polished 1.0 (illustrative, starts after Season 2; ≈ 68–75 weeks)
    dateFormat  YYYY-MM-DD
    axisFormat  %b %y
    section Foundations
    section Metadata & intelligence
    11 Know Your Shelf              :a11, after a10, 126d
    section Player features
    12 On Screen                    :a12, after a11, 140d
    section Reader (parallel)
    13 Reader Craft                 :a13, after a10, 49d
    section Plumbing
    14 Plumbing & Power             :a14, after a12, 115d
    section Builder
    15 Create Source                :a15, after a14, 46d
```

## 6. Biggest risks to the schedule

1. ~~F63 touches every per-user query~~ Withdrawn in v1.12 (D-55): no per-user query layer.
2. **AniList** is currently degraded to 30 requests/minute and forbids mass collection; arc 11 leans on it (batched, cached, on-demand).
3. **libmpv + FFmpeg licensing** (LGPL builds only) gates arc 12.
4. **F47 watch party** needs relay infrastructure the user must provide or accept (default: ask).
5. **F56 manga half** is unverified; it may ship anime-only.
6. **F62** is large and its surface is two third-party APIs plus path mapping.

## 7. The approved backlog in phases (v1.15, D-63)

Yassett approved these from 9 to 13 Dec 2026 (t95u–t101u). RC-18 items first; casting to a TV, volume boost and small accessibility touches last, "when almost all the other features are completed" (t100u). The phases slot in **after the MVP milestone each item extends**: a phase-1 item builds with the screen it touches (Library in M08, Following in M09–10, sidebar and kaomoji in M06), so phase 1 does not wait for Season 2. Phases 2–7 run in order after Season 2 has its player (F37) and reader basics, interleaved with the Polished arcs where §5 already lists the same area.

### 7.1 Phase 1 · RC-18 delta

Design RC-18. Build these with the screens they touch.

| F | Feature | Phase label | Milestone | Size |
|---|---|---|---|---|
| F113 | Blur strength | v1.x | 06 follow-up | XS |
| F114 | Library, redesigned | MVP | 08 (with F6) | S |
| F115 | Franchise grouping | v1.x | 22 (with F39) | S |
| F116 | Following, redesigned | MVP | 09–10 (with F5) | S |
| F117 | Kaomoji empty states | MVP | 06 (shell kit) + each screen | XS |
| F118 | Sidebar sub-menus | MVP | 06 (shell) | XS |
| F119 | Follow a studio or author | v1.x | 09 (alerts) + 15 | S |

### 7.2 Phase 2 · Play and read while it downloads, safely

Streaming needs the safety additions first (F121 before F120).

| F | Feature | Phase label | Milestone | Size |
|---|---|---|---|---|
| F121 | Malware hardening | MVP | 05 follow-up (05b) | M |
| F120 | Watch or read while downloading | v1.x | 19 (player) + 10 (reader) | M |
| F122 | File formats | v1.x | 10 + 19 | S |
| F124 | External players | MVP | 08 (with F20) | S |
| F123 | Player extras | Polished | 19 | M |
| F125 | Reader auto-scroll and auto page turn | v1.x | Arc 13 (reader) | S |
| F126 | Skip duplicate chapters | v1.x | 10 | S |
| F127 | Light novels (EPUB) | v1.x | 10b | M |
| F128 | Custom covers | v1.x | 08 | XS |

### 7.3 Phase 3 · Home, library life and people

F55 (characters & voice actors) moves here from Arc 11, next to the People page.

| F | Feature | Phase label | Milestone | Size |
|---|---|---|---|---|
| F129 | Home blocks | v1.x | 07 follow-up | M |
| F130 | Music, redesigned, with a global strip | Polished | Arc 11 (with F80 / F81) | M |
| F131 | Journal screen | Polished | Arc 11 (with F52, moved earlier) | S |
| F132 | Themed collections | v1.x | 22 | S |
| F55 | Characters & voice actors (moved here from Arc 11) | Polished | Arc 11 → phase 3 | M |
| F133 | People page | Polished | Arc 11 | M |

### 7.4 Phase 4 · Discover and community

All network calls opt-in, listed in the ledger.

| F | Feature | Phase label | Milestone | Size |
|---|---|---|---|---|
| F134 | Discover | Polished | Arc 11 | M |
| F135 | Blended suggestions | Polished | Arc 11 (after F57) | S |
| F136 | News feeds (RSS) | Polished | 15 | S |
| F137 | Community reviews | Polished | Arc 11 | S |

### 7.5 Phase 5 · Trackers, import and sync

AniList, MAL and Kitsu only (extra sync services dropped for now).

| F | Feature | Phase label | Milestone | Size |
|---|---|---|---|---|
| F138 | Review and notes sync | Polished | 12 follow-up | S |
| F139 | MAL tags, priority and comments | v1.x | 12 follow-up | S |
| F140 | Tracker categories → collections | v1.x | 12 + 22 | S |
| F141 | Tracker episode offset | v1.x | 12 | XS |
| F142 | Kitsu list import | v1.x | 12 (with F35) | XS |
| F143 | Kotatsu / Komikku import + CSV export | v1.x | 12 (with F34) | S |
| F144 | LAN sync PC ↔ Android | v1.x | 20 follow-up | M |

### 7.6 Phase 6 · Reading aids

| F | Feature | Phase label | Milestone | Size |
|---|---|---|---|---|
| F145 | Japanese reading aids | Polished | Arc 13 | M |

### 7.7 Phase 7 · Last

When almost everything else is done (Yassett, t100u).

| F | Feature | Phase label | Milestone | Size |
|---|---|---|---|---|
| F146 | Cast to a TV | Polished | 19 follow-up (last) | M |
| F147 | Volume boost | Polished | 19 follow-up (last) | XS |
| F148 | Small accessibility touches | Polished | 16 follow-up (last) | S |

**Why this order**
- Phase 1 is designed (RC-18) and touches screens the MVP builds anyway.
- Phase 2 before anything else new: watching and reading are the core, and streaming must not ship before the safety additions (F121 first, D-64).
- Phase 3 gives the app life once the core plays and reads well; F55 joins the People page so people data is built once.
- Phase 4 adds optional network features; each is opt-in and in the ledger.
- Phase 5 is tracker and device plumbing on top of M12 and F41.
- Phase 6 needs model downloads and benchmarking.
- Phase 7 is last by Yassett's call (t100u).

**Still later:** subtitle download, debrid, Cloudflare / captcha / login sites, Suwayomi bridge, TypeScript authoring, out-of-process WASM host. **Dropped for now:** extra sync services. **Not picked:** dual subtitles + Anki, local metadata editing. **Out of scope:** iPhone / iPad (D-61). **Already covered:** unlocking Enten with the OS lock (Windows Hello / PIN, Touch ID, Android device credential) is F33 `security.passkey` (`security-lock.md`).

## 8. RC-19 additions placed in the phases (v1.16, D-65)

**Changed 25 Dec 2026 (D-77):** what belongs to M08 and needs no later milestone is built in M08, so F149, F161, F162, F164, F172 and the series part of F157 moved from phase 3 to phase 1.

Asked t102u–t108u, go-ahead pt108u. Nothing jumps ahead of F121 (safety); phase 7 stays last. Anything new after this waits for RC-20.

### Phase 1 · RC-18 delta + RC-19 screen work

| F | Feature | Phase label | Where | Size |
|---|---|---|---|---|
| F154 | Design switcher | MVP | Phase 1 (M08 / M09–10) | ≈ 1 wk |
| F155 | Library, New design | MVP | Phase 1 (M08) | ≈ 2.5 wk |
| F156 | Following, New design | MVP | Phase 1 (M09–10) | ≈ 2.5 wk |
| F159 | Setup: two more steps | MVP | Phase 1 (M06b) | ≈ 1 wk |
| F149 | People pages | MVP | Phase 1 (M08; follow and alerts in M09) | ≈ 2.5 wk |
| F157 | Favorites: hearts on series, shelf and tab | MVP | Phase 1 (M08) | part of F157 |
| F160 | Home Continue row with frames | MVP | Phase 1 (M08) | ≈ 1 wk |
| F161 | Tonight pick | MVP | Phase 1 (M08) | ≈ 1 wk |
| F162 | Previously… card | MVP | Phase 1 (M08) | ≈ 1 wk |
| F163 | Mark watched / read up to here | MVP | Phase 1 (M08) | ≈ 0.5–1 d |
| F164 | Release comparison | MVP | Phase 1 (M08) | ≈ 1 wk |
| F166 | Downloads: ready-at, watchable, grouping, auto-priority | MVP | Phase 1 (M07; *watchable now* with F120, Phase 2) | ≈ 1 wk |
| F167 | Library quick edit, badge, aired sort | MVP | Phase 1 (M08) | ≈ 1 wk |
| F168 | Search: recent + your library first | MVP | Phase 1 (M07; *library first* in M08) | ≈ 0.5–1 d |
| F169 | In-app inbox | MVP | Phase 1 (M06) | ≈ 1 wk |
| F170 | Undo toast | MVP | Phase 1 (M06) | ≈ 0.5–1 d |
| F171 | Drop anywhere | MVP | Phase 1 (M07) | ≈ 0.5–1 d |
| F172 | Library card styles | MVP | Phase 1 (M08) | ≈ 1 wk |
| F173 | Settings search | MVP | Phase 1 (M06) | ≈ 1 wk |
| F174 | Settings for every RC-18 and RC-19 feature | MVP | Phase 1 (M06) | ≈ 1 wk |

### Phase 2 · play / read while downloading, safely

| F | Feature | Phase label | Where | Size |
|---|---|---|---|---|
| F152 | Unified player | v1.x | Phase 2 (with F120–F124) | ≈ 6.5 wk |
| F153 | Reader parity + light novels | v1.x | Phase 2 (with F125, F127) | ≈ 2.5 wk |
| F165 | Video mini-player | v1.x | Phase 2 (with F152) | ≈ 1 wk |

### Phase 3 · Home, library life and people

| F | Feature | Phase label | Where | Size |
|---|---|---|---|---|
| F150 | Journal, filled | v1.x | Phase 3 (with F131) | ≈ 1 wk |
| F151 | Watch Party end to end | Polished | Phase 3 | ≈ 2.5 wk |
| F157 | Favorites: the page, people and music | v1.x | Phase 3 | ≈ 2.5 wk with the M08 part |

### Phase 5 · trackers, import and sync

| F | Feature | Phase label | Where | Size |
|---|---|---|---|---|
| F158 | Favourites sync | v1.x | Phase 5 (with F138–F141) | ≈ 1 wk |

Estimated extra build time ≈ 21 wk sequential (much of it shares code with F114 / F116 / F120–F133 already planned).

*Related: [`polished-features.md`](../reference/polished-features.md) (contracts), [`SPEC.md`](SPEC.md) (plain-language feature list), [`ROADMAP-MVP.md`](ROADMAP-MVP.md), [`ROADMAP-POLISHED.md`](ROADMAP-POLISHED.md).*
