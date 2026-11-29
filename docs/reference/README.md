# Reference contracts

These files are normative for a coding agent. The friendly docs in `docs/human/` are for people.

| File | What it defines |
|---|---|
| [SPEC-technical.md](SPEC-technical.md) | Full product spec v0.7 (includes F31 and F32) |
| [ipc.md](ipc.md) | Tauri command and event names, shared types |
| [schema-v1.sql](schema-v1.sql) | Database migration 0001 (`sources.mode` may be `both`) |
| [schema-v2-safety.sql](schema-v2-safety.sql) | Migration 0002 (F31 tables) |
| [schema-v3-home.sql](schema-v3-home.sql) | Migration 0003 (F32 `home_blocks`, `home_cache`) |
| [home.md](home.md) | Configurable Home (F32) |
| [settings.schema.json](settings.schema.json) | `settings.json` |
| [globals.css](globals.css) | Theme tokens, eleven palettes, no `tw-animate-css` |
| [design-system.md](design-system.md) | Screens, LISS map, motion, PNG index |
| [sources.md](sources.md) | Manifests, local import, RSS mappings; Nyaa as a local example only |
| [safety.md](safety.md) | F31 Safety Check |
| [sync.md](sync.md) | AniList / MAL / Kitsu |
| [schema/](schema/) | JSON Schemas and examples (including a local-only Nyaa-shaped example, not bundled and not a publish guide) |
