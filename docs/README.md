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
    SPEC-technical.md         full technical spec (v1.3: F1–F36 MVP + F67–F70 small MVP items, F37–F79 in §5.2; design RC-08)
    ipc.md                    Tauri command and event names
    schema-v1.sql             database (from SPEC §17.4)
    schema-v2-safety.sql      Safety Check tables (F31)
    schema-v3-home.sql         Configurable Home tables (F32)
    schema-v4-mvp-additions.sql  migration 0004: import_runs (F35), intake_items (F3)
    schema-v4-polished-draft.sql DRAFT tables for F37–F63 (not a migration)
    schema-v5-sources-draft.sql  DRAFT tables for F64–F72: DDL/script sources, host resolvers, HTTP transfers, plan order, saved searches
    schema-v6-planner-stats-draft.sql DRAFT tables for F73–F78: SeaDex cache, season picks, franchise order, group delays, chapter cadence, tracker stats, discrepancies
    polished-features.md      contracts for F35–F79 and the polished extensions (value, acceptance, data, APIs, privacy, effort, phase)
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
  MERGE-NOTES.md             v1.0.1 merge of Yassett's repo-docs edits; v1.0.2 RC-05; v1.1 repo re-sync (a859ba1) + RC-06; v1.2 RC-07 (F73–F79, Stats, Calendar, Series, Journey); v1.3 decisions + RC-08
  design/rc-08/               RC-08 prototype (current): enten-rc08.html, reduced png/{rc8,rc8-manga,rc8-mobile}/ + palettes sheet (17), contrast-rc8.md, README coverage table F1–F79
  design/rc-07/               RC-07 prototype: enten-rc07.html, contrast-rc7.md, README (PNGs in enten-agent-docs-v1.2.zip)
  design/rc-06/               RC-06 prototype (F1–F72): enten-rc06.html, README, contrast-rc6.md (its PNGs are in enten-agent-docs-v1.1.zip)
  design/rc-05/               RC-05 prototype (F1–F63): enten-rc05.html + README (its PNGs are in enten-agent-docs-v1.0.2.zip)
  design/rc-04/               RC-04 clickable HTML + README (history; its PNGs were trimmed for size)
  design/rc-03/               RC-03.1 clickable HTML (history; its PNGs and video are in enten-agent-docs-v0.7-rc03.zip)
```

## Give this to an agent

Use wording like:

> Build Enten in `C:\Users\yasse\Documents\Projects\LISS\Enten` by following the docs in this `enten-docs` folder. Read `AGENTS.md` first. Work one milestone at a time, starting at `docs/build/00-repo-hygiene.md`. Do not skip tests. Match the RC-07 design in `design/rc-07/` (see its README coverage table for F1–F79; RC-06 / RC-05 for screens it did not change). Do not bundle any torrent sources.

Open the prototype by double-clicking `design/rc-08/enten-rc08.html`. New in RC-08: `#/Stats` redesigned (F78; `?diff=1` tracker drawer, `?numbers=1` all tables, `?recap=1`), `#/Calendar?view=timeline|week|month|season` (F77; Agenda on phones), SeaDex opt-in card on `#/Series/frieren` (`?seadex=1` previews it enabled), the ink-tide mode flip (click Anime/Manga; `?modefx=0.45` freezes a frame), `palette=frieren-night|journey-night|akira|akira-night`. From RC-07: `#/Stats` (F78, `?src=anilist|mal|kitsu|local`), `#/Calendar?view=week|month|season` (F77), `#/Calendar/Planner` (F74, `?tab=recap`), `#/Series/frieren?src=jkanime` (F79), the watch order and SeaDex badges on `#/Series/frieren` (F73, F75), filler badges on `#/Series/apothecary` (F76), `palette=journey`. From RC-06: `#/Home/Sections` (F68), `#/Sources/Direct` (F64–F66), the Plan column on `#/Search` (F67, F70), `#/Settings?g=appearance&oled=1` (F69), `palette=frieren`. It works offline from `file://`. Routes are PascalCase (`#/Home`, `#/Library`, `#/Series/frieren`, `#/Calendar`, `#/Import`, `#/Map`); lowercase hashes are rewritten. Start at `#/Map` for every feature. Useful hashes: `#/Import?step=1` (F34 source mapping), `#/Import?tab=tracker` (F35), `#/Settings?g=accessibility` (F36), `#/Watch/frieren` (F37/F42), `#/Downloads/Inbox?open=1` (F3 Open in Enten). Older RC-04 hashes still work. `#/Discover` is a Home alias. Toggle the sidebar with Ctrl/⌘+B.

## Version

Package date: 3 Dec 2026 (America/Santo_Domingo). Spec baseline: **v1.3** = v1.2 plus Yassett's decisions (F73–F79 phases accepted, SeaDex opt-in, filler from own marks + user-added lists, QuickJS for F65; F67–F70 in MVP still open), design RC-08 (Stats and Calendar redesign, ink-tide mode transition) and four palettes (17). v1.2 = v1.1 plus F73–F79 (SeaDex best releases, season planner, franchise watch order, filler guide with skip, calendar views, stats profile merging trackers, direct source on the Series page), Frieren v2 + Journey (13 palettes) and design RC-07. v1.1 = v1.0.2 plus F64–F72 (direct-download / script sources and host resolvers, Plan to Watch on Search, Home section builder, OLED, search filters and saved searches, Library list + bulk, History filters + CSV), the Frieren palette (12 palettes) and design RC-06; Yassett's repo re-checked at `a859ba1` with no new doc edits (`MERGE-NOTES.md`). v1.0.2 = v1.0.1 plus design RC-05 (every feature F1–F63 has a clickable screen; eleven palettes; PascalCase prototype routes; 淵天 icon). v1.0.1 = v1.0 plus Yassett's own repo-docs edits (see `MERGE-NOTES.md`). v1.0 added F35–F63; the MVP grows by only F3 open-in-Enten, F35 and the F36 slice. Earlier: F31 Safety Check, F32 Configurable Home, F33 Security & privacy, F34 Mihon compatibility. Design: RC-08 (current); RC-07, RC-06, RC-05, RC-04 and RC-03.1 kept as history (HTML + README). When a later milestone disagrees with an older paragraph in the friendly SPEC, `docs/reference/` and `AGENTS.md` win, and the human docs should be updated.
