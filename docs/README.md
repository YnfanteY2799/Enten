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
    SPEC-technical.md         full technical spec (v1.0.1: F1–F36 MVP, F37–F63 in §5.2)
    ipc.md                    Tauri command and event names
    schema-v1.sql             database (from SPEC §17.4)
    schema-v2-safety.sql      Safety Check tables (F31)
    schema-v3-home.sql         Configurable Home tables (F32)
    schema-v4-mvp-additions.sql  migration 0004: import_runs (F35), intake_items (F3)
    schema-v4-polished-draft.sql DRAFT tables for F37–F63 (not a migration)
    polished-features.md      contracts for F35–F63 and the polished extensions (value, acceptance, data, APIs, privacy, effort, phase)
    home.md                   Configurable Home (F32)
    settings.schema.json      settings.json shape
    globals.css               theme tokens (all 11 palettes, no tw-animate)
    design-system.md          screens, LISS components, motion, PNG index
    sources.md                manifests, local import, Nyaa as a local example only
    safety.md                 Safety Check (F31)
    sync.md                   AniList / MAL / Kitsu
    mihon-compat.md           Mihon compatibility (F34)
    schema/                   JSON Schemas + examples
  docs/proposals/            closed: IDEAS.md maps every promoted idea to its F-number
  MERGE-NOTES.md             v1.0.1: what was merged from Yassett's own repo-docs edits, and what to review
  design/rc-04/               RC-04 prototype (current): enten-rc04.html, png/{anime-dark,manga-light,mobile,palettes}/, README coverage table F1–F33
  design/rc-03/               RC-03.1 clickable HTML (history; its PNGs and video are in enten-agent-docs-v0.7-rc03.zip)
```

## Give this to an agent

Use wording like:

> Build Enten in `C:\Users\yasse\Documents\Projects\LISS\Enten` by following the docs in this `enten-docs` folder. Read `AGENTS.md` first. Work one milestone at a time, starting at `docs/build/00-repo-hygiene.md`. Do not skip tests. Match the RC-04 design in `design/rc-04/` (see its README coverage table). Do not bundle any torrent sources.

Open the prototype by double-clicking `design/rc-04/enten-rc04.html`. It works offline from `file://`. RC-04 hashes: `#/settings?g=security`, `#/downloads?tab=quarantine`, `#/calendar`, `#/history`, `#/home?dlg=update`, `#/home?locked=1`, `#/search?q=frieren&safety=1`, `#/sources?add=1&kind=local`, `#/home?lang=es`. Older hashes still work: `#/home?mode=anime&theme=dark&palette=shu`, `#/home?edit=1`, `#/home?add=1`, `#/sources?add=1&test=ok`, `#/sync?tab=conflicts`, `#/series/frieren?track=1`, `#/setup?step=4`. `#/discover` still works as a Home alias. Toggle the sidebar with Ctrl/⌘+B.

## Version

Package date: 2 Dec 2026 (America/Santo_Domingo). Spec baseline: v1.0.1 = v1.0 plus Yassett's own repo-docs edits merged in (see `MERGE-NOTES.md`; eleven palettes, PascalCase app routes, runtime-checked sqlx, CI deferred, schema fixes). v1.0 (F35–F63 added: the approved polished-version plan; the MVP grows by only F3 open-in-Enten, F35 and the F36 slice; v0.9 features: F31 Safety Check, F32 Configurable Home, F33 Security & privacy, F34 Mihon compatibility, local-first sources). Design: RC-04 (every feature clickable; RC-03.1 kept as history). When a later milestone disagrees with an older paragraph in the friendly SPEC, `docs/reference/` and `AGENTS.md` win, and the human docs should be updated.
