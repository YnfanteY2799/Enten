# Reference contracts

These files are normative for a coding agent. The friendly docs in `docs/human/` are for people.

| File | What it defines |
|---|---|
| [SPEC-technical.md](SPEC-technical.md) | Full product spec v1.0 (F1–F36 MVP; F37–F63 listed in §5.2) |
| [polished-features.md](polished-features.md) | **Contracts for F35–F63** and the extensions to F3, F7, F8, F10, F14, F25, F27, F28, F29: value, acceptance, data, external APIs and limits, privacy, effort, phase; the network ledger |
| [ipc.md](ipc.md) | Tauri command and event names, shared types |
| [schema-v1.sql](schema-v1.sql) | Database migration 0001 (`sources.mode` may be `both`) |
| [schema-v2-safety.sql](schema-v2-safety.sql) | Migration 0002 (F31 tables) |
| [schema-v3-home.sql](schema-v3-home.sql) | Migration 0003 (F32 `home_blocks`, `home_cache`) |
| [schema-v4-mvp-additions.sql](schema-v4-mvp-additions.sql) | Migration 0004: `import_runs` (F35), `intake_items` (F3). The only schema the MVP gains in v1.0 |
| [schema-v4-polished-draft.sql](schema-v4-polished-draft.sql) | **Draft, not a migration:** tables for F37–F63 (every per-user table has `profile_id`) |
| [home.md](home.md) | Configurable Home (F32) |
| [settings.schema.json](settings.schema.json) | `settings.json` |
| [globals.css](globals.css) | Theme tokens, seventeen palettes, no `tw-animate-css` |
| [design-system.md](design-system.md) | Screens, LISS map, motion, PNG index |
| [sources.md](sources.md) | Manifests, local import, RSS mappings; Nyaa as a local example only |
| [safety.md](safety.md) | F31 Safety Check |
| [mihon-compat.md](mihon-compat.md) | Mihon compatibility (F34): source IDs, `.tachibk`, repo index, Suwayomi |
| [sync.md](sync.md) | AniList / MAL / Kitsu |
| [schema/](schema/) | JSON Schemas and examples (including a local-only Nyaa-shaped example, not bundled and not a publish guide) |
