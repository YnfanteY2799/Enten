# Reference contracts

These files are normative for a coding agent. The friendly docs in `docs/human/` are for people. When two files disagree: `../DECISIONS.md` wins, then the newest contract below, then `SPEC-technical.md`. What is already in code: `../STATUS.md`.

## Product and features

| File | What it defines |
|---|---|
| [SPEC-technical.md](SPEC-technical.md) | Full product spec (v1.15): F1–F148 (F63 and F91 withdrawn; F113–F148 phased), data model, sources (§6, §18), roadmap (§19) |
| [library-following.md](library-following.md) | RC-18: Library, Following, sidebar sub-menus, kaomoji, blur strength (F113–F119) |
| [rc19-screens.md](rc19-screens.md) | RC-19 screens contract (F149–F174, D-65…D-74) |
| [watch-party.md](watch-party.md) | Watch Party protocol, settings, IPC (F151, D-68) |
| [people.md](people.md) | People pages, follows, new-work alerts (F149, D-66) |
| [player.md](player.md) | The built-in player (F37, F108, F99), for any video (D-91, D-92); contract for M19 |
| [reader.md](reader.md) | The built-in reader (F8, D-100): the contract of M10, with migration `0041_reader.sql` |
| [safety-more.md](safety-more.md) | The stronger safety checks (F121, D-101): names, first bytes, inside archives, what is remembered, the mark of Windows, ClamAV |
| [trackers-rules.md](trackers-rules.md) | Trackers, following and rules: the contract of M09, approved (D-115). All six steps are built |
| [favorites.md](favorites.md) | Favorites, Music tab, sync (F157 / F158, D-67) |
| [schema-v10-rc19-draft.sql](schema-v10-rc19-draft.sql) | Proposed tables, for migration 0022 or later: people, people_credits, people_follows, favorites, inbox columns |
| [polished-features.md](polished-features.md) | Contracts for F35–F89 and the extensions to F3–F29: value, acceptance, data, external APIs, privacy, network ledger (§3) |
| [design-system.md](design-system.md) | Screens, LISS component map, motion, PNG index (the PNGs and HTML are in the docs zip, not the repo) |
| [globals.css](globals.css) | The theme tokens the app started from; the live ones are in `src/css/app.css` |
| [home.md](home.md) | Configurable Home (F32) |
| [download-controls.md](download-controls.md) | Downloads page controls and the Download settings sheet (F82) |
| [stats-road-recap.md](stats-road-recap.md) | Stats → *The road so far* (F109: hover-aware decorations, four layouts) and the Recap story (F110) + share image (F111): cards, controls, look, `stats_road` / `stats_recap`, aggregation SQL, settings (v1.13, D-58) |
| [security-lock.md](security-lock.md) | The app lock (F33, F90, F92): PIN, triggers, recovery, the single 18+ switch, and what to delete from the repo's profile placeholder. **Replaces `security-profiles.md`** (v1.12, single user, D-55) |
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
| [schema-v15-player.sql](schema-v15-player.sql) | Built as migration `0023_player.sql` (M19): `series_prefs` again with Enten and the tracks, `skip_markers`, `opened_videos` |
| [schema-v16-library-twelve.sql](schema-v16-library-twelve.sql) | Built as migrations `0026`–`0033` (M08, D-93): what is in each file, series parts, hidden categories, rewatches, placements, cleanup rules, the play queue, pictures out of the videos |
| [schema-v17-player-more.sql](schema-v17-player-more.sql) | Built as migrations `0034` and `0035` (F42, F123): what was heard and what the user said of it, and a subtitle delay for one file |
| [schema-v18-library-four.sql](schema-v18-library-four.sql) | Built as migrations `0036`, `0037` and `0038` (F46, F27, F53): the spoiler shield of one series, filler that is skipped, and where an anime ends in its manga |
| [schema-v19-player-picture.sql](schema-v19-player-picture.sql) | Built as migrations `0039` and `0040` (F44, F37): the subtitles that were added to a video outside the Library, and how the picture is shown |
| [schema-v20-player-lines.sql](schema-v20-player-lines.sql) | Built as migrations `0044` and `0045` (F123, F44): what was picked for a video of the Library without a series, and subtitles that were fitted to the sound |
| [schema-v21-trackers.sql](schema-v21-trackers.sql) | Built as migration `0048` (D-103): the IDs a series has at each tracker, and the map from one tracker's IDs to another's |
| [schema-v22-rules.sql](schema-v22-rules.sql) | Built as migration `0049` (D-115): what was fetched by itself, why, and followed groups and people |
| [schema-v23-release-dates.sql](schema-v23-release-dates.sql) | Built as migration `0050` (D-115): when what is followed came out, which says when the next one comes |
| [schema-v24-reco-dismissals.sql](schema-v24-reco-dismissals.sql) | Built as migration `0051` (D-118): what is not for the user in For you |
| [schema-v25-planner-delays.sql](schema-v25-planner-delays.sql) | Built as migration `0052` (D-120): what was picked in the season planner, and how long each group takes |
| [schema-v26-foreign-key-indexes.sql](schema-v26-foreign-key-indexes.sql) | Built as migration `0053` (LIB-1 of the app audit of 1 Jan 2027): indexes only, for the columns that point at another table and had none |
| `0024_player_extras.sql` | No draft here: three columns each for `series_prefs` and `opened_videos` (F123, `player.md` §5) |
| `0025_captures.sql` | No draft here: the table `captures` (F45, `player.md` §5) |
| [schema-v1.sql](schema-v1.sql) | Built as migration `0001_init.sql` (small differences: sqlx owns the migrations table, some tables are `STRICT`; **the migration in `src-tauri/migrations/` is the source of truth**) |
| [schema-v2-safety.sql](schema-v2-safety.sql) | Built as migration `0002_safety.sql` (small differences: sqlx owns the migrations table, some tables are `STRICT`; **the migration in `src-tauri/migrations/` is the source of truth**) |
| [schema-v3-home.sql](schema-v3-home.sql) | Built as migration `0003_home.sql` (small differences: sqlx owns the migrations table, some tables are `STRICT`; **the migration in `src-tauri/migrations/` is the source of truth**) |
| [schema-v4-mvp-additions.sql](schema-v4-mvp-additions.sql) | Built as migration `0004_mvp_additions.sql` (small differences: sqlx owns the migrations table, some tables are `STRICT`; **the migration in `src-tauri/migrations/` is the source of truth**): `import_runs` (F35), `intake_items` (F3) |
| [schema-v4-polished-draft.sql](schema-v4-polished-draft.sql) | Draft: tables for F37–F63 |
| [schema-v5-sources-draft.sql](schema-v5-sources-draft.sql) | Draft: direct downloads, WASM package hashes, resolvers, HTTP transfers (F64–F66, revised v1.9) and F67–F72 |
| [schema-v6-planner-stats-draft.sql](schema-v6-planner-stats-draft.sql) | Draft: F73–F79 |
| [schema-v7-music-draft.sql](schema-v7-music-draft.sql) | Draft: F80–F81 music and playlists (v1.12: profiles removed) |
| [schema-v8-download-controls-draft.sql](schema-v8-download-controls-draft.sql) | Draft: F82 |
| [schema-v9-sources-page-draft.sql](schema-v9-sources-page-draft.sql) | Draft: F83–F89 |

Drafts are not migrations. Cut a new numbered migration when a feature is scheduled; never edit a migration that has shipped. The next free number is **`0007`** and nothing is reserved for it (v1.12 removed the `0007_profiles` and `0008_profile_sync` drafts: Enten is single-user, D-55; the lock needs no table). Known overlap to reconcile when cutting migrations: `source_health` is in `schema-v1.sql` (built) and in the v9 draft (so v9 must become a table rebuild or `ALTER`, not a `CREATE`; `tools/migration-check.py` reports it). No draft has a `profiles` table or a `profile_id` column.
