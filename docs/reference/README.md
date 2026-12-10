# Reference contracts

These files are normative for a coding agent. The friendly docs in `docs/human/` are for people. When two files disagree: `../DECISIONS.md` wins, then the newest contract below, then `SPEC-technical.md`. What is already in code: `../STATUS.md`.

## Product and features

| File | What it defines |
|---|---|
| [SPEC-technical.md](SPEC-technical.md) | Full product spec (v1.9): F1–F89, data model, sources (§6, §18), roadmap (§19) |
| [polished-features.md](polished-features.md) | Contracts for F35–F89 and the extensions to F3–F29: value, acceptance, data, external APIs, privacy, network ledger (§3) |
| [design-system.md](design-system.md) | Screens, LISS component map, motion, PNG index (the PNGs and HTML are in the docs zip, not the repo) |
| [globals.css](globals.css) | Theme tokens and palettes; no `tw-animate-css` |
| [home.md](home.md) | Configurable Home (F32) |
| [download-controls.md](download-controls.md) | Downloads page controls and the Download settings sheet (F82) |
| [security-profiles.md](security-profiles.md) | Require lock (F33) and household profiles (F63) |
| [music.md](music.md) | Music (F80) and theme playlists (F81) |
| [safety.md](safety.md) | F31 Safety Check (also applies to direct downloads) |
| [sync.md](sync.md) | AniList / MAL / Kitsu |

## Sources and extensions

| File | What it defines |
|---|---|
| [sources.md](sources.md) | Manifests (Tier 1), local import, RSS mappings, repos, direct-download sources (F64), resolvers (F66); Nyaa as a local example only |
| [enten-package.md](enten-package.md) | **New in v1.9.** The `.enten` package, signatures and key pinning, the WASM tier (F65), host functions, limits, install from a file, planned IPC and errors |
| [sources-page.md](sources-page.md) | The Sources page (F83–F89) and install from a file (§4a) |
| [mihon-compat.md](mihon-compat.md) | Mihon compatibility (F34): source IDs, `.tachibk`, `index.pb` with `entenUrl`, Suwayomi |
| [extensions-research.md](extensions-research.md) | Background, not a contract: how Mihon / Aniyomi extensions work and why Enten chose WASM (6–8 Dec 2026) |
| [schema/](schema/) | JSON Schemas (`source-manifest.v1.json`, `repo-index.v1.json`) and examples. **Two files are compiled into the app** (`manifest.rs` `include_str!`): `source-manifest.v1.json` and `examples/community.nyaa-si.json`. Keep edits backward-compatible and run `cargo test` |

## IPC, settings and database

| File | What it defines |
|---|---|
| [ipc.md](ipc.md) | Tauri command and event names, shared types; which commands are registered today |
| [settings.schema.json](settings.schema.json) | `settings.json` |
| [schema-v1.sql](schema-v1.sql) | Built as migration `0001_init.sql` (small differences: sqlx owns the migrations table, some tables are `STRICT`; **the migration in `src-tauri/migrations/` is the source of truth**) |
| [schema-v2-safety.sql](schema-v2-safety.sql) | Built as migration `0002_safety.sql` (small differences: sqlx owns the migrations table, some tables are `STRICT`; **the migration in `src-tauri/migrations/` is the source of truth**) |
| [schema-v3-home.sql](schema-v3-home.sql) | Built as migration `0003_home.sql` (small differences: sqlx owns the migrations table, some tables are `STRICT`; **the migration in `src-tauri/migrations/` is the source of truth**) |
| [schema-v4-mvp-additions.sql](schema-v4-mvp-additions.sql) | Built as migration `0004_mvp_additions.sql` (small differences: sqlx owns the migrations table, some tables are `STRICT`; **the migration in `src-tauri/migrations/` is the source of truth**): `import_runs` (F35), `intake_items` (F3) |
| [schema-v4-polished-draft.sql](schema-v4-polished-draft.sql) | Draft: tables for F37–F63 |
| [schema-v5-sources-draft.sql](schema-v5-sources-draft.sql) | Draft: direct downloads, WASM package hashes, resolvers, HTTP transfers (F64–F66, revised v1.9) and F67–F72 |
| [schema-v6-planner-stats-draft.sql](schema-v6-planner-stats-draft.sql) | Draft: F73–F79 |
| [schema-v7-profiles-music-draft.sql](schema-v7-profiles-music-draft.sql) | Draft: F63 profiles, F80–F81 |
| [schema-v8-download-controls-draft.sql](schema-v8-download-controls-draft.sql) | Draft: F82 |
| [schema-v9-sources-page-draft.sql](schema-v9-sources-page-draft.sql) | Draft: F83–F89 |

Drafts are not migrations. Cut a new numbered migration when a feature is scheduled; never edit a migration that has shipped. The next free number is `0005`. Known overlap to reconcile when cutting migrations: `profiles` is defined in both the v4-polished and v7 drafts, and `source_health` in `schema-v1.sql` (built) and the v9 draft (so v9 must become a table rebuild or `ALTER`, not a `CREATE`).
