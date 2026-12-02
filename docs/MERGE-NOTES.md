# MERGE-NOTES: docs v1.0 → v1.0.1 (2 Dec 2026, America/Santo_Domingo)

**What this is.** v1.0 was built from the package copy of the docs, not from the docs inside your repo, so it lacked the edits you made in `C:\Users\yasse\Documents\Projects\LISS\Enten\docs`. v1.0.1 = v1.0 + all of your repo-docs edits. **Your edits win on every conflict.** Nothing you wrote was dropped; the only changes to your wording are the four small consistency adjustments listed in section 3.

**How your edits were found (read-only, nothing in your repo was touched).**
- Docs import commit `a1abe20` is byte-identical (after line-ending normalisation) to package v0.7, for all 53 files. So base = v0.7.
- Your edits = `git diff a1abe20 7fb34e9 -- docs` (HEAD 7fb34e9): 16 commits, 21 files, +1046 / −437 lines. You added **no new files** and deleted none after the import.
- Each file was merged three ways (base v0.7, your HEAD, v1.0) with `git merge-file`. Files v1.0 never touched took your version as-is. Conflicts were resolved by hand (section 3). Afterwards every line you added was checked to be present in v1.0.1. Only the 3 lines in section 3 differ, on purpose.
- Mapping: the repo's `docs/AGENTS.md`, `docs/OVERVIEW.md`, `docs/README.md` are the package root files `AGENTS.md`, `OVERVIEW.md`, `README.md`. The repo has no `design/` folder, so the prototypes are untouched. Line endings: your repo files are CRLF; the package stays LF.
- Re-validated after merging: `schema-v1/v2/v3` + `schema-v4-mvp-additions` + `schema-v4-polished-draft` load in order in SQLite (69 tables, no FK errors; the `ENTEN_PATH` collation had to be registered first, as your comment says); `settings.schema.json` is valid JSON Schema; no broken relative links; no leftover conflict markers.

## 1. Files you changed, what changed, how merged

| File | Your change (one line) | Merge |
|---|---|---|
| `AGENTS.md` | Eleven palettes (rule 8, 44 AA combos in rule 9, theme file is `src/css/app.css`); `sqlx` features `runtime-tokio`; runtime-checked `query`/`query_as`, no `.sqlx/`; revive/replace-trigger and `Db::write` re-entry warnings; PascalCase app routes; `bun run td`; CI deferred | Merged with v1.0 (my rules 13–14 and the rest untouched). One addition, see 3c |
| `OVERVIEW.md` | "five palettes" → "eleven palettes" | Clean |
| `README.md` | globals.css described as 11 palettes | Clean, plus v1.0.1 version note and a `MERGE-NOTES.md` line |
| `docs/build/00-repo-hygiene.md` | CI deferred until after the MVP; dev script is `td`; item 7 reworded | Your file as-is (v1.0 never touched it) |
| `docs/build/01-storage.md` | `sqlx` runtime-tokio; runtime-checked queries, no `.sqlx/` cache | Clean (v1.0 F35/0004 section kept) |
| `docs/build/06-theme-shell.md` | Copy theme over `src/css/app.css`; eleven swatches; contrast check for 44 combos | Clean, plus fix 3b (the F36 section kept) |
| `docs/build/10-reader.md` | Reader route `#/Read/:id` | Your file as-is |
| `docs/build/18-player-libmpv.md` | `#/Series` route | Clean (F37 section kept) |
| `docs/human/ROADMAP-MVP.md` | 5 → 11 palettes; 20 → 44 QA combinations | Clean + conflict 2a |
| `docs/human/ROADMAP-POLISHED.md` | 20 → 44 combinations; "× 11 palettes" | Clean |
| `docs/human/SPEC.md` | 11 palettes everywhere (look, setup step 4, §16 TL;DR); six new palette rows (Jazz, Jazz Night, Tokyo, Tokyo Jazz, Tokyo Night, Tokyo Jazz Night) with inks; glossary | Clean + conflict 2b |
| `docs/reference/README.md` | globals.css = eleven palettes | Clean |
| `docs/reference/SPEC-technical.md` | PascalCase routes in headings; F12 row, palette tokens table (+12 rows of colour values), §16 pickers, 44 combinations; sqlx runtime-checked | Clean + conflict 2c |
| `docs/reference/design-system.md` | Palette list incl. six new ids and `THEME_SCENE_PALETTES` scene note; PascalCase screen routes; eleven swatches | Clean + route fix 3a |
| `docs/reference/globals.css` | Six new palettes (eleven total), CSS import changes (~1,190 lines) | Your file as-is |
| `docs/reference/ipc.md` | `PaletteId` type has the six new ids | Your file as-is |
| `docs/reference/sync.md` | `#/Sync` route | Clean |
| `docs/reference/schema-v1.sql` | `ENTEN_PATH` collation on paths; MAL/Kitsu ids unique **per mode**; dropped/added indexes; `*_revive` triggers (library_items, follow_rules, repos, sources); `sync_queue_replace` trigger; `json_valid` checks on sync_conflicts | Your file as-is |
| `docs/reference/schema-v2-safety.sql` | Dropped redundant `torrent_files_torrent`; added `safety_events_infohash` | Your file as-is |
| `docs/reference/schema-v3-home.sql` | Park-then-swap note for `home_blocks.position`; dropped `home_blocks_mode` | Your file as-is |
| `docs/reference/settings.schema.json` | `appearance.palette` enum accepts all eleven ids | Merged with v1.0's new top-level keys (conflict 2d) |

## 2. Conflicts (same lines changed by both sides). Your side won.

a. `ROADMAP-MVP.md`, QA bullet: v1.0 had added the F36 screen-reader bullet just above; kept it. Your "44 combinations" wording kept.
b. `human/SPEC.md`, F12 checklist line: v1.0 had also reworded the F11 line (18 groups, Security & privacy); kept it. F12 now says 11 palettes.
c. `SPEC-technical.md` milestone QA line: v1.0 had added "the F36 screen-reader pass"; kept it with "all 44 palette combinations".
d. `settings.schema.json`: v1.0 reformatted the file and added new keys; kept all keys, used your eleven-id palette enum (your order).

## 3. Places where I adjusted for consistency (your intent kept)

a. **Home route.** F32 (v0.8) made Home canonical with Discover as an alias. Your PascalCase rule did not cover it, so: `design-system.md` heading → `#/Home` (alias `#/Discover`); `build/07-search-downloads.md` → `#/Home` canonical, `#/Discover` aliases it.
b. **`build/06-theme-shell.md` item 10:** your edit joined two list items ("run in CI.11. Copy LISS…"). I split them back into items 10 and 11 and added "(CI is deferred until after the MVP, so run it locally until then)" to match your deferral.
c. **`AGENTS.md` router line:** added `#/Home` (canonical; `#/Discover` aliases it) to your PascalCase route list.
d. **New v1.0 text updated to your numbers:** `polished-features.md` rule 4 "20 AA combinations" → 44. Added rule 8 to `polished-features.md` and a comment in `schema-v4-polished-draft.sql`: F63's table rebuilds must keep your collation, revive/replace triggers, json checks and per-mode MAL/Kitsu unique indexes; F34/F35 must look series up by `(mode, id)`.
e. Version headers bumped to 1.0.1 (README, SPEC, SPEC-technical, EXTENSIONS) with a change note.

## 4. For your review (not changed, decide)

1. **Prototype vs product routes.** I kept every prototype deep link lowercase (`#/settings?g=security`, `#/sync?tab=conflicts`, README's RC-04 hash list, home.md `#/home?edit=1`), the same way your AGENTS note keeps RC-03 lowercase. If you want product deep links PascalCase too (for example `#/Settings?g=<id>` in SPEC-technical §14), say so. RC-04 also has a calendar view (`#/calendar`) that is not in your PascalCase route list yet.
2. **Palettes vs prototype and new features.** The RC-04 prototype (and the PNG indexes) still has only the five original palettes; the six new ones exist only in your CSS and the docs. I did not touch anything under `design/`.
3. **44 combinations "must pass AA":** your SPEC wording is a requirement, while `SPEC-technical` F12 still says "pass WCAG AA (checked in CI)". With CI deferred, nothing checks it until `tools/check-contrast.ts` runs locally (M06).
4. **CI deferred:** F12, ROADMAP-MVP ("contrast check in CI") and a few v1.0 milestone texts still say "in CI". They read as "once CI exists".
5. **Schema:** your new `series(mode, mal_id)`/`(mode, kitsu_id)` UNIQUE indexes can fail a migration on an existing database that already has duplicate ids. Harmless for a new install.
6. **`schema-v1.sql` cannot be applied by plain `sqlite3`** because of `ENTEN_PATH` (your own comment). My SQL checks in this package register a stand-in collation.
