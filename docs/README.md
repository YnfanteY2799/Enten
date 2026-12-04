# Enten docs package

Two audiences, one folder.

1. **You (Yassett):** start with [`OVERVIEW.md`](OVERVIEW.md). It is the big picture of the app, the architecture, and how these files fit together. Friendly reading also lives in [`docs/human/`](docs/human/).
2. **A coding agent:** point it at this folder and at your repo `C:\Users\yasse\Documents\Projects\LISS\Enten`. Tell it to read [`AGENTS.md`](AGENTS.md) first, then the current milestone in [`docs/build/`](docs/build/). Do not ask it to invent the product. The contracts are already here.

## What's in this folder

```
enten-docs/
  OVERVIEW.md                 big picture (human)
  AGENTS.md                   entry point for a coding agent
  README.md                   this file
  docs/human/                 friendly SPEC, roadmaps (incl. ROADMAP-PHASES.md: all phases with dependencies), EXTENSIONS.md
  docs/build/                 one milestone file, in order (M00 → M22)
  docs/reference/             contracts the agent must obey
    SPEC-technical.md         full technical spec (v1.6: F1–F36 MVP + F67–F70 small MVP items, F37–F81 in §5.2; design RC-11)
    ipc.md                    Tauri command and event names
    schema-v1.sql             database (from SPEC §17.4)
    schema-v2-safety.sql      Safety Check tables (F31)
    schema-v3-home.sql         Configurable Home tables (F32)
    schema-v4-mvp-additions.sql  migration 0004: import_runs (F35), intake_items (F3)
    schema-v4-polished-draft.sql DRAFT tables for F37–F63 (not a migration)
    schema-v5-sources-draft.sql  DRAFT tables for F64–F72: DDL/script sources, host resolvers, HTTP transfers, plan order, saved searches
    schema-v6-planner-stats-draft.sql DRAFT tables for F73–F78: SeaDex cache, season picks, franchise order, group delays, chapter cadence, tracker stats, discrepancies
    security-profiles.md      F33 Require lock + F63 profiles: states, storage, recovery, Rust/Tauri notes (v1.6)
    music.md                  F80 Music + F81 theme playlists; AnimeThemes.moe opt-in, no bundled media (v1.6)
    polished-features.md      contracts for F35–F81 and the polished extensions (value, acceptance, data, APIs, privacy, effort, phase)
    home.md                   Configurable Home (F32)
    settings.schema.json      settings.json shape
    globals.css               theme tokens (all 17 palettes incl. Frieren v2 and Journey, OLED rules, no tw-animate)
    design-system.md          screens, LISS components, motion, PNG index
    sources.md                manifests, local import, Nyaa as a local example only, DDL / script sources and host resolvers (F64–F66)
    safety.md                 Safety Check (F31)
    sync.md                   AniList / MAL / Kitsu
    mihon-compat.md           Mihon compatibility (F34)
    schema/                   JSON Schemas + examples
  docs/proposals/            closed: IDEAS.md maps every promoted idea to its F-number
  MERGE-NOTES.md             v1.0.1 merge of Yassett's repo-docs edits; v1.0.2 RC-05; v1.1 repo re-sync (a859ba1) + RC-06; v1.2 RC-07 (F73–F79, Stats, Calendar, Series, Journey); v1.3 decisions + RC-08; v1.4 RC-09 (History, For you, Setup fixes); v1.5 RC-10 (Following, Library, Downloads, Home presets, welcome Continue fix); v1.6 RC-11 (Search, working lock + profiles, F80 Music, F81 playlists)
  design/rc-11/               RC-11 prototype (current): enten-rc11.html, reduced png/{rc11,rc11-manga,rc11-mobile}/, contrast-rc11.md, README coverage table F1–F81 + demo controls
  design/rc-10/               RC-10 README + contrast (Following, Library, Downloads, Home presets); its HTML and PNGs left this package in v1.6 for size (enten-agent-docs-v1.5.zip has them)
  design/rc-09/               RC-09 README + contrast (History, For you, Setup fixes); its HTML and PNGs left this package in v1.5 for size (enten-agent-docs-v1.4.zip has them)
  design/rc-08/               RC-08 prototype: enten-rc08.html, contrast-rc8.md, README, palettes sheet (17) (other PNGs in enten-agent-docs-v1.3.zip)
  design/rc-07/               RC-07 prototype: enten-rc07.html, contrast-rc7.md, README (PNGs in enten-agent-docs-v1.2.zip)
  design/rc-06/               RC-06 prototype (F1–F72): enten-rc06.html, README, contrast-rc6.md (its PNGs are in enten-agent-docs-v1.1.zip)
  design/rc-05/               RC-05 prototype (F1–F63): enten-rc05.html + README (its PNGs are in enten-agent-docs-v1.0.2.zip)
  design/rc-04/               RC-04 clickable HTML + README (history; its PNGs were trimmed for size)
  design/rc-03/               RC-03.1 README (history; its HTML, PNGs and video are in enten-agent-docs-v0.7-rc03.zip; the HTML left this package in v1.4 for size)
```

## Give this to an agent

Use wording like:

> Build Enten in `C:\Users\yasse\Documents\Projects\LISS\Enten` by following the docs in this `enten-docs` folder. Read `AGENTS.md` first. Work one milestone at a time, starting at `docs/build/00-repo-hygiene.md`. Do not skip tests. Match the RC-11 design in `design/rc-11/` (see its README coverage table for F1–F79; RC-06 / RC-05 for screens it did not change). Do not bundle any torrent sources.

Open the prototype by double-clicking `design/rc-11/enten-rc11.html`. New in RC-11: `#/Search` redesigned (F1/F2/F67/F70); Require lock that works (Settings → Security: set a PIN, Lock now, auto-lock; the demo PIN `1234` opens `?locked=1`); Profiles that work (sidebar avatar → switch, `#/Profiles?samples=1&manage=1`); Music on each anime series (`#/Series/frieren/More?tab=music`, F80) and theme playlists (`#/Music`, F81). The demo controls are on `#/Map`. From RC-10: `#/Following` as a week in ink (F5; live countdown, airing timeline, rules as sentences; `?rule=frieren`), `#/Library` as a bookshelf (F6; spines + covers; `?view=list` keeps F71 bulk actions), `#/Downloads` as a calm river (F4; prose status, flowing ink bars, direct transfers beside torrents; `?tab=direct|quarantine`, `?t=t1`), ready-made sections on `#/Home/Sections` (F68; `#/Home?preset=tonight|offline|all`). From RC-09: `#/History` as a journal (F19; `?group=week`, `?tools=1` Filters & export drawer with CSV, F72), `#/ForYou` as an editorial shelf (F57; `?mood=quiet|edge|light`, `?how=1`), and `#/Setup` fixed end to end (F16: EN/ES, Browse, Mihon import, Back/Next and reloads keep choices, scrollable on phones). RC-08 additions are unchanged: `#/Stats` redesigned (F78; `?diff=1` tracker drawer, `?numbers=1` all tables, `?recap=1`), `#/Calendar?view=timeline|week|month|season` (F77; Agenda on phones), SeaDex opt-in card on `#/Series/frieren` (`?seadex=1` previews it enabled), the ink-tide mode flip (click Anime/Manga; `?modefx=0.45` freezes a frame), `palette=frieren-night|journey-night|akira|akira-night`. From RC-07: `#/Stats` (F78, `?src=anilist|mal|kitsu|local`), `#/Calendar?view=week|month|season` (F77), `#/Calendar/Planner` (F74, `?tab=recap`), `#/Series/frieren?src=jkanime` (F79), the watch order and SeaDex badges on `#/Series/frieren` (F73, F75), filler badges on `#/Series/apothecary` (F76), `palette=journey`. From RC-06: `#/Home/Sections` (F68), `#/Sources/Direct` (F64–F66), the Plan column on `#/Search` (F67, F70), `#/Settings?g=appearance&oled=1` (F69), `palette=frieren`. It works offline from `file://`. Routes are PascalCase (`#/Home`, `#/Library`, `#/Series/frieren`, `#/Calendar`, `#/Import`, `#/Map`); lowercase hashes are rewritten. Start at `#/Map` for every feature. Useful hashes: `#/Import?step=1` (F34 source mapping), `#/Import?tab=tracker` (F35), `#/Settings?g=accessibility` (F36), `#/Watch/frieren` (F37/F42), `#/Downloads/Inbox?open=1` (F3 Open in Enten). Older RC-04 hashes still work. `#/Discover` is a Home alias. Toggle the sidebar with Ctrl/⌘+B.

## Version

Package date: 4 Dec 2026 (America/Santo_Domingo). Spec baseline: **v1.6** = v1.5 plus design RC-11 (Search; F33 lock and F63 profiles specified in `security-profiles.md`; new F80 Music and F81 theme playlists in `music.md`; settings `security.autoLock`, `security.passkey`, `music.*`; `schema-v7-profiles-music-draft.sql`). v1.5 = v1.4 plus design RC-10 (Following, Library, Downloads redesigned; F68 ready-made sections `tonight_30`, `followed_week`, `finale_soon`, `ready_offline`, `unread_volumes`; F16 Continue fixed for sandboxed viewers, §2.11). v1.4 = v1.3 plus design RC-09 (History journal F19/F72, For you shelf F57, Setup fixes F16 with acceptance tests; new settings `history.paused`, `history.memories`, `history.groupBy`; no new IDs). v1.3 = v1.2 plus Yassett's decisions (F73–F79 phases accepted, SeaDex opt-in, filler from own marks + user-added lists, QuickJS for F65; F67–F70 in MVP still open), design RC-08 (Stats and Calendar redesign, ink-tide mode transition) and four palettes (17). v1.2 = v1.1 plus F73–F79 (SeaDex best releases, season planner, franchise watch order, filler guide with skip, calendar views, stats profile merging trackers, direct source on the Series page), Frieren v2 + Journey (13 palettes) and design RC-07. v1.1 = v1.0.2 plus F64–F72 (direct-download / script sources and host resolvers, Plan to Watch on Search, Home section builder, OLED, search filters and saved searches, Library list + bulk, History filters + CSV), the Frieren palette (12 palettes) and design RC-06; Yassett's repo re-checked at `a859ba1` with no new doc edits (`MERGE-NOTES.md`). v1.0.2 = v1.0.1 plus design RC-05 (every feature F1–F63 has a clickable screen; eleven palettes; PascalCase prototype routes; 淵天 icon). v1.0.1 = v1.0 plus Yassett's own repo-docs edits (see `MERGE-NOTES.md`). v1.0 added F35–F63; the MVP grows by only F3 open-in-Enten, F35 and the F36 slice. Earlier: F31 Safety Check, F32 Configurable Home, F33 Security & privacy, F34 Mihon compatibility. Design: RC-10 (current); RC-09, RC-08, RC-07, RC-06, RC-05, RC-04 and RC-03.1 kept as history. When a later milestone disagrees with an older paragraph in the friendly SPEC, `docs/reference/` and `AGENTS.md` win, and the human docs should be updated.
