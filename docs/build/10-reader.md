# M10 — Manga reader (F8)

> **In work, before M09** (D-100). Contract: [`../reference/reader.md`](../reference/reader.md), approved on 31 Dec 2026. It wins where it differs from this file. The first two of its three steps are built; the commands are `reader_start`, `reader_at`, `reader_stop` and `reader_set`.

## Goal

Open a chapter or volume from Library / Series in the built-in reader: paged RTL spreads and webtoon scroll, progress, collapsed sidebar.

## Context

- SPEC §11 (read the full section when implementing)
- design-system.md Reader PNGs
- ipc.md `reader_open`, `reader_list_pages`

## Scope

**In:** CBZ (zip of images), image folders, PDF if already feasible (MUST work for CBZ and folders; PDF MAY follow in this milestone if a safe crate is used), CBR/RAR read-only if a license-safe crate exists — otherwise show a clear "RAR not supported yet" and do not invent a decoder. Layouts: paged RTL and webtoon. Keys: ←/→, J/K, N next chapter, F fullscreen. Progress on `progress.page`.

**Out:** Light-novel EPUB typography (Later), copyrighted sample pages (use abstract images in tests).

## Tasks

1. Unpack/list pages in stable filename order. Do not write extracted images next to user files if you can stream from the archive.
2. Reader route `#/Read/:id` with no full shell; collapsed rail only.
3. Remember layout per series. Double-page spreads on desktop when two pages fit, single on mobile.
4. Preload neighbours. Honour reduced motion (no page-turn animation).
5. Next/prev chapter from the same series. Write progress as fraction of pages.

## Acceptance criteria

- A test CBZ of 5 generated PNGs opens in paged and webtoon modes.
- Closing and reopening restores the page.
- The main sidebar preference is unchanged after leaving the reader.

## Tests

Archive ordering (page 1, 2, 10, 11 — natural sort). Progress restore.

## Verification

```bash
cd src-tauri && cargo test reader::
bun run typecheck
```

## Done when

A filed manga chapter is readable end-to-end with saved progress.

## v1.15 follow-ups

Reader auto-scroll / auto page turn (F125), skip duplicate chapters (F126), light novels as EPUB in manga mode (F127), the formats list (F122) and reading while downloading (F120) are phase 2 of `ROADMAP-PHASES.md` §7; contracts in `polished-features.md` §2.22.

## RC-19 additions (docs v1.16)

**F153:** `reader.spreads` auto / single / double, `reader.timeEstimate` (learned locally), light-novel reader (`reader.novel.size` s / m / l, `reader.novel.theme` paper / sepia / night, bookmarks; F127).
