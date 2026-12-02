# M01 — Storage (SQLite, settings, keychain, backup)

## Goal

Enten can persist data locally: `enten.db` (WAL, sqlx migrations), `settings.json`, secrets in the OS keychain, and `.enten-backup` export/import (F18).

## Context

- `docs/reference/schema-v1.sql` (use this, including `sources.mode` allowing `both`)
- `docs/reference/schema-v2-safety.sql` (add the migration file now so later M05 is only logic; tests can be thin)
- `docs/reference/schema-v3-home.sql` (add the migration now so M07 is mostly UI + providers; tests can be thin)
- `docs/reference/settings.schema.json`
- `docs/reference/ipc.md` (settings and backup commands)
- SPEC-technical.md §17

## Scope

**In:** db pool + writer actor, migrations 0001, 0002 and 0003, settings load/save, keychain wrapper, backup export/import, IPC commands `settings_get`, `settings_set`, `backup_export`, `backup_import`.

**Out:** UI for Settings / Backup (M13), Safety logic (M05), any source or torrent code.

## Tasks

1. Add Rust deps: `sqlx` (runtime-tokio, sqlite, migrate, macros), `tokio`, `thiserror`, `tracing`, `keyring`, `zip`, `sha2`.
2. Copy `schema-v1.sql` to `src-tauri/migrations/0001_init.sql`, `schema-v2-safety.sql` to `src-tauri/migrations/0002_safety.sql`, and `schema-v3-home.sql` to `src-tauri/migrations/0003_home.sql`. Queries are runtime-checked, so there is no `.sqlx/` cache to commit. Collections (Polished, M21) are `0004_collections.sql` — do not use 0003 for that.
3. Implement `src-tauri/src/db/mod.rs`:
   - Open `<app_data_dir>/enten.db`.
   - `PRAGMA journal_mode=WAL; foreign_keys=ON; busy_timeout=5000; synchronous=NORMAL`.
   - Run sqlx migrations.
   - One writer task (mpsc). Readers use a small pool.
4. Implement `src-tauri/src/settings.rs`: read/write `<app_data_dir>/settings.json` (Windows: roaming app data per SPEC §17.2). Validate against the schema. Default `mode: "anime"`, `theme.base: "system"`, `theme.palette: "shu"`, `sidebar: "expanded"`, `safety.level: "balanced"`. `settings_set` merges a patch, writes atomically (`tmp` + rename), and returns the full object.
5. Implement `src-tauri/src/keychain.rs`:
   ```rust
   pub fn set(ref_id: &str, secret: &str) -> Result<(), Error>;
   pub fn get(ref_id: &str) -> Result<Option<String>, Error>;
   pub fn delete(ref_id: &str) -> Result<(), Error>;
   ```
   Service name `Enten`. Ref format `enten:source:<id>:<key>` / `enten:sync:<service>:token`. Never log the secret.
6. Implement `src-tauri/src/backup.rs` per SPEC §17.5: `VACUUM INTO`, zip `enten.db` + `settings.json` + `manifest.json` (`format: 1`, sha256 of each file). Exclude caches, session, logs, keychain secrets. Restore: verify hashes, open read-only, migrate the copy, confirm, swap on next launch. Automatic weekly backups can be a stub timer deferred to M13, but the export/import path MUST work.
7. Register IPC commands. Default folders: SPEC §17.2 (e.g. Windows `%USERPROFILE%\Videos\Enten` and `%USERPROFILE%\Documents\Enten Manga`) if the user has not picked any.

## Data contracts

- Tables: every table in `schema-v1.sql` plus M05 tables from `0002_safety.sql` plus `home_blocks` and `home_cache` from `0003_home.sql`.
- `Settings` = `settings.schema.json`.
- Backup file name: `Enten-YYYY-MM-DD-HHmm.enten-backup`.

## Acceptance criteria

- A fresh launch creates `enten.db` (WAL files appear) and a valid `settings.json`.
- `settings_set` then `settings_get` round-trips.
- A secret written with `keychain::set` is not present in the db or `settings.json`.
- Export → wipe db and settings → import restores rows and settings. Counts in `manifest.json` match. After a simulated media-path miss, files are marked missing, not deleted (if the files table is empty in this milestone, assert the restore steps 1–6 and leave rescan for M08, with a test skip note).
- Migrations are idempotent (launch twice).

## Tests

- `cargo test` for settings patch/merge, schema validation (reject unknown keys if you enforce additionalProperties), backup zip members and hashes, keychain mock or `entry` API with a test service name.
- A migration test that applies 0001+0002+0003 on an in-memory or temp db.

## Verification

```bash
cd src-tauri && cargo test db:: settings:: backup:: keychain::
```

## Done when

Acceptance criteria pass. No UI yet.

## Added in docs v1.0: tracker list import (F35, MVP, M) and migration 0004

Apply `docs/reference/schema-v4-mvp-additions.sql` as migration 0004 (`import_runs`, `intake_items`). Implement the F35 logic in core (AniList by username or account, MyAnimeList XML/XML.gz; preview, non-destructive merge, no fake history rows, `enten.db.pre-import` + Undo), reusing the F34 matcher. The Setup entry point is wired in M06. Contract: `docs/reference/polished-features.md` F35. Do **not** apply `schema-v4-polished-draft.sql`.
