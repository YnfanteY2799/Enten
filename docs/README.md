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
  docs/human/                 friendly SPEC, roadmaps, EXTENSIONS.md
  docs/build/                 one milestone file, in order (M00 → M22)
  docs/reference/             contracts the agent must obey
    SPEC-technical.md         full technical spec (v0.7, includes F31 and F32)
    ipc.md                    Tauri command and event names
    schema-v1.sql             database (from SPEC §17.4)
    schema-v2-safety.sql      Safety Check tables (F31)
    schema-v3-home.sql         Configurable Home tables (F32)
    home.md                   Configurable Home (F32)
    settings.schema.json      settings.json shape
    globals.css               theme tokens (all 11 palettes, no tw-animate)
    design-system.md          screens, LISS components, motion, PNG index
    sources.md                manifests, local import, Nyaa as a local example only
    safety.md                 Safety Check (F31)
    sync.md                   AniList / MAL / Kitsu
    schema/                   JSON Schemas + examples
  design/rc-03/               RC-03.1 prototype, video, screenshots (Home shots in png/08-home/)
```

## Give this to an agent

Use wording like:

> Build Enten in `C:\Users\yasse\Documents\Projects\LISS\Enten` by following the docs in this `enten-docs` folder. Read `AGENTS.md` first. Work one milestone at a time, starting at `docs/build/00-repo-hygiene.md`. Do not skip tests. Match the RC-03.1 design in `design/rc-03/` (block-based Home). Do not bundle any torrent sources.

Open the prototype by double-clicking `design/rc-03/enten-rc03.html`. It works offline from `file://`. Useful hashes: `#/home?mode=anime&theme=dark&palette=shu`, `#/home?edit=1`, `#/home?add=1`, `#/sources?add=1&test=ok`, `#/sync?tab=conflicts`, `#/series/frieren?track=1`, `#/setup?step=4`. `#/discover` still works as a Home alias. Toggle the sidebar with Ctrl/⌘+B.

## Version

Package date: 27 Nov 2026 (America/Santo_Domingo). Spec baseline: v0.7 (F31 Safety Check, F32 Configurable Home, local-first sources). Design: RC-03.1 (block-based Home). When a later milestone disagrees with an older paragraph in the friendly SPEC, `docs/reference/` and `AGENTS.md` win, and the human docs should be updated.
