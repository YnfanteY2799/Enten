# M02 — Title parser

## Goal

A pure Rust parser (`src-tauri/src/parse`) turns messy release names into structured `ParsedRelease` values, table-tested on 500+ real titles (anime and manga). F2 matching comes later (M07/M08); this milestone is parse only, plus `parse_title` IPC.

## Context

- SPEC-technical.md §7
- `docs/reference/ipc.md` (`ParsedRelease`, `parse_title`)

## Scope

**In:** parser, fixtures, IPC, romanization helpers used later for matching.

**Out:** AniList client, UI, torrent names other than unit tests.

## Tasks

1. Implement `ParsedRelease` exactly as in `ipc.md` / SPEC §7 (`kind, title, alt_titles, season, episodes, chapters, volumes, is_batch, resolution, video_codec, source, audio, subs_lang, group, version, crc, extension, extras`).
2. Cover all rules in §7 (groups, resolution, codec, version, anime episode/season/batch/specials, manga volume/chapter/combined/tags).
3. Title normalization helper: lowercase, strip punctuation and season tokens, unify `ou/ō/oo`. Export it for M07 matching.
4. Load a table of ≥ 500 cases from `src-tauri/src/parse/fixtures/{anime,manga}.json` (or `.toml`). Include the SPEC examples:
   - `[SubsPlease] Sousou no Frieren - 28 (1080p) [7F3A91C2].mkv`
   - `[Judas] Sousou no Frieren (Season 1) [1080p][HEVC x265 10bit] (Batch)`
   - `Dandadan c178 (2026) (Digital) (1r0n)`
   - `Berserk v01-41 (Digital) (danke-Empire)`
   Use realistic public release-name patterns only. Do not embed copyrighted file payloads.
5. IPC `parse_title { title, mode }`.

## Acceptance criteria

- All fixture rows pass. Failures print the input and the diff.
- The four SPEC examples match the documented output.
- `4K` maps to `2160p`. `07v2` sets `version = 2`.
- Parser is side-effect free (no I/O except fixture load in tests).

## Tests

The fixture table is the test. Add targeted unit tests for romanization and CRC stripping.

## Verification

```bash
cd src-tauri && cargo test parse::
```

## Done when

≥ 500 fixtures are green and `parse_title` is registered.
