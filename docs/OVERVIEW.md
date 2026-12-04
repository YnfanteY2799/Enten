# Enten 淵天 — the big picture

*For you. The agent has `AGENTS.md`. This page is the map of the whole app.*

> Enten finds, downloads, files and opens **anime and manga** from torrent indexes you add. You follow a series once; new episodes and chapters land in a tidy library. It is a local, installable Tauri app. It ships empty. It does not run a server.

---

## What it is (and is not)

**Is:** a desktop app first (Windows, macOS, Linux), with an Android beta in the MVP. A Rust core talks to sources, checks downloads, runs torrents, keeps a SQLite library, and syncs progress to AniList, MAL or Kitsu if you sign in.

**Is not:** a streaming site, a hosted index, a social network, or an antivirus. It does not come with Nyaa or any other source. You (and later, a community) add those.

**The look:** ink on washi, Mincho titles, eleven palettes, motion from your LISS components. Not Netflix, not Spotify, not "AI SaaS".

---

## Two modes, never mixed

Anime and Manga are separate worlds behind one switch. Each has its own library folder, downloads, follow rules, search, and accent colour (vermilion vs indigo in the default 朱 Shu palette). Switching blooms the new ink across the UI and swaps every list. There is no mixed "all media" screen.

---

## The screens (RC-11)

Daily loop, in the sidebar (desktop) or the five-tab bar (mobile):

| Screen | You go there to… |
|---|---|
| Home | A board you arrange (`#/Home/Sections`): continue, plan, almost finished, by genre, custom filters, new from following, latest from a source, and more |
| Search | Query your sources, filter and save searches, pick a release, hit Get; your **Plan to Watch / Read** list sits beside the results |
| Library | Browse what you already have, per mode |
| Downloads | Watch the queue, add a magnet, deal with Safety badges |
| Following | Rules: which group, which quality, auto-download |

Set up once, check now and then, under **Connections**:

| Screen | You go there to… |
|---|---|
| Sources 源 | Add a repo or a feed, drag to set priority, watch health |
| Sync 同期 | Connect AniList / MAL / Kitsu, resolve conflicts |

Below them: **Calendar** 暦 (week, month or season view in your time zone, countdowns, how late each group usually is, `.ics`, and a **Season planner**; manga shows the estimated chapter schedule), **Stats** 統計 (a profile page that merges Enten with AniList, MyAnimeList and Kitsu) and **History** 履歴.

Plus: Setup (first run, with Restore from backup), Series (the showpiece, with incognito, release preferences, storage, Get missing, and a **More** page for catch-up, the anime↔manga link, relations, characters, journal and group trust), the built-in player (skip intro, next-up, subtitles, clips, watch party), Reader (manga, with image tools and bookmarks), Settings (21 groups, including Accessibility, Drop folder & links, and Profiles & devices), **Import** (`.tachibk` and tracker lists), **Devices**, **Stats**, **For you**, the notification centre, the lock screen, household profiles, and ⌘/Ctrl+K.

Click through them in `design/rc-09/enten-rc09.html`. Start at `#/Map`. Screenshots are in `design/rc-09/png/` (RC-07 PNGs moved out of the package to save space), and `design/rc-07/README.md` maps every feature (F1–F79) to a route, a screenshot and a phase. RC-04 and RC-03.1 stay as history (HTML only).

---

## How the pieces connect

```mermaid
flowchart LR
  UI["React UI\nRC-11 + LISS + Motion"]
  IPC["Tauri commands\nand events"]
  CORE["Rust core"]
  UI <--> IPC
  IPC <--> CORE
  CORE --> SRC["Source engine\nTier 1 manifests"]
  CORE --> SAF["Safety Check\nF31"]
  CORE --> ENG["librqbit"]
  CORE --> DB["SQLite WAL\nenten.db"]
  CORE --> SYN["Sync\nAniList / MAL / Kitsu"]
  CORE --> KEY["OS keychain"]
```

The frontend never talks to the disk, the keychain, or the torrent engine directly. It calls named commands in `docs/reference/ipc.md` and listens for events (download stats at 1 Hz, safety status, source health, sync).

---

## Extensions, the Mihon way (without APKs)

```mermaid
flowchart TB
  APP["Enten app\nships with zero sources"]
  LOCAL["Import a manifest file\nor a local folder"]
  FEED["Paste an RSS / Torznab URL"]
  REPO["Optional later: signed repo URL"]
  T1["Tier 1: JSON manifest\nrss / torznab / json / html"]
  T2["Tier 2: WASM later\nsandboxed, no files"]
  APP --> LOCAL --> T1
  APP --> FEED --> T1
  APP --> REPO --> T1
  REPO --> T2
  T1 -->|"titles, magnets, trust flags"| APP
```

Like Mihon: empty app, you do not maintain every site, and later a community *can* share signed repos. Unlike Mihon: no Android APKs and no native code from the internet — Enten has to run on desktop and, later, iOS.

**Right now sources are local-first.** You add a manifest file, a folder on disk, or a pasted feed. There is no official catalogue and no public Nyaa repo in these docs. A Nyaa-shaped manifest can exist as a personal local example; it is not bundled and it is not something to publish. The signed-repo design stays in the architecture for later.

Home is configurable (F32), in the Mihon spirit: you build the front page from blocks (continue, latest from a source you added, new episodes of what you follow, and later lists from a tracker). Anime Home and manga Home are separate.

---


## Home, in blocks (F32)

```mermaid
flowchart LR
  subgraph Anime Home
    A1[Spotlight]
    A2[Continue watching]
    A3[New from Following]
    A4[Latest from a source you added]
  end
  subgraph Manga Home
    M1[Spotlight]
    M2[Continue reading]
    M3[New chapters]
  end
  LIB[Local library] --> A1 & A2 & A3 & M1 & M2 & M3
  SRC[A source on disk] --> A4
  TRK[Trackers later] -.-> A3
```

You rearrange this in Customize: add, remove, drag, and configure. Defaults on a fresh profile are local-only; a source block appears after you add a source and accept a prompt.

## A release's journey

```mermaid
flowchart TD
  A[Search or a follow rule] --> B[Source engine returns results]
  B --> C[Match to a series]
  C --> D[Get / auto-queue]
  D --> E[librqbit: metadata only]
  E --> F[Safety Check: file list]
  F -->|skip junk| G[Download selected files into quarantine]
  G --> H[Magic-byte check + OS scanner]
  H -->|clean| I[Move into the library folder]
  I --> J[Open in your player or the reader]
  J --> K[Progress saved locally]
  K --> L[Sync to your tracker, unless incognito]
```

The important split: **the extension never touches the file.** The Safety Check is part of Enten and runs for every source.

---

## MVP vs Polished, at a glance

| | MVP | Season 2 (v1.x) | Polished 1.0 (approved wave) |
|---|---|---|---|
| Platforms | Desktop + Android beta | iOS plan; LAN remote (F41) | Travel packs (F59), remote engine (F62), household profiles (F63) |
| Sources | Tier 1 manifests, user-added repos | `enten-source` CLI, repo template, WASM | Create Source builder (F58), permission audit |
| Safety | File-list check + Defender / macOS quarantine | ClamAV, blocklist feed, revocation list | Repair re-checks every file (F60) |
| Watching / reading | System player + built-in manga reader | Built-in libmpv player (F37) | Skip intro, auto-play, subtitles, capture, watch party, spoiler shield; reader image tools, bookmarks |
| Home | Configurable blocks from library + source latest (F32) | Tracker blocks, more layouts, shareable layouts | Catch-up plan and recommendations blocks |
| Sync, rules, library | Yes, plus list import (F35), open-in-Enten + drop folder (F3) | Collections, cleanup, yearly recap | Relation map, anime↔manga link-up, journal, characters, discover from screenshot |
| Languages / updates | English + Spanish, signed updater | More locales, beta channel | |
| Accessibility | F36 basics (text size, contrast, focus, names) | F36 finished | |

Full list, order and dependencies: `docs/human/ROADMAP-PHASES.md`; contracts: `docs/reference/polished-features.md`.

The build order in `docs/build/` puts the Rust foundation **before** the pretty shell. The earlier scaffold already had a router and a theme; the theme wiring is buggy, and `lib.rs` is still the Tauri `greet` template. An agent must fix hygiene and storage first, not jump to Home.

---

## How the docs fit together

```mermaid
flowchart TB
  OV[OVERVIEW.md — you are here]
  AG[AGENTS.md — rules for the builder]
  BL[docs/build/M00…M22 — do these in order]
  RF[docs/reference/ — contracts]
  HU[docs/human/ — readable SPEC, roadmaps, EXTENSIONS]
  DE[design/rc-06/ — what it should look like]
  OV --> AG
  AG --> BL
  BL --> RF
  BL --> DE
  OV --> HU
  HU --> RF
```

| If you want… | Open |
|---|---|
| To understand the product in 10 minutes | this file, then `docs/human/SPEC.md` |
| The extension / virus-check story | `docs/human/EXTENSIONS.md` |
| Week-by-week plan in a friendlier voice | `docs/human/ROADMAP-MVP.md` and `ROADMAP-POLISHED.md` |
| An agent to start building | `AGENTS.md` + `docs/build/00-repo-hygiene.md` |
| Exact tables, commands, tokens | `docs/reference/` |
| To click the design | `design/rc-06/enten-rc06.html` |

---

## Decisions already made (do not reopen in a milestone)

- Anime and manga stay separate modes.
- Enten ships with **no sources** and has **no official repo**.
- Local-first: one SQLite file, `settings.json`, secrets in the OS keychain, no Enten server.
- Safety is F31, in the app core, default level **Balanced**.
- MVP player is an external app (mpv / IINA / VLC / MPC). The built-in libmpv player is F37 (v1.x) and gates F42–F47.
- **docs v1.0 scope rule:** the MVP is F1–F36. F37–F63 are approved and specified (`docs/reference/polished-features.md`) but not scheduled; do not build them during the MVP.
- Design is RC-11 (RC-03.1 look, every feature F1–F81 working; Search led by the series, a working app lock and household profiles, Music and theme playlists on anime; Following as a week in ink, Library as a bookshelf, Downloads as a calm river, five ready-made Home sections; History as a journal, For you as an editorial shelf, Setup fixed end to end; 17 palettes incl. Frieren / Journey and their Night variants, Akira, Akira Night; OLED; ink-tide mode flip). SeaDex is opt-in; filler data = own marks + user-added lists; QuickJS for script sources. Do not redesign mid-build.
- Mihon compatibility (F34) is in the v0.9 spec (`docs/reference/mihon-compat.md`): shared IDs, `.tachibk` backups, repo index, tracker IDs. Enten does not run Mihon APKs. Use LISS motion components and `motion/react`. Do not add `tw-animate-css`.
- Theme tokens live in `docs/reference/globals.css`.

Open questions that only you can close are listed at the bottom of `AGENTS.md`.
