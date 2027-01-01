# M22 — Collections and cleanup ("Shelves & Tidying", v1.7)

## Goal

User collections and tags, plus tools to find duplicate or lower-quality copies and free space, respecting release prefs (F25) and storage rules (F21).

## Context

ROADMAP-POLISHED 第八章; library templates; Safety (do not resurrect quarantined malware as "keep this file").

## Scope

**In:** collections (manual + smart filters), tags, duplicate/quality cleanup with confirmations.

**Out:** Automatic deletion without a preview.

## Tasks

1. Data model: a `collections` table (add a new sqlx migration `0004_collections.sql`; update `docs/reference/` in the same change).
2. Cleanup preview: keep the best copy by prefs, list bytes freed, require confirm.
3. Never delete the only remaining copy without a clear warning.

## Acceptance criteria

A series with two qualities can be cleaned to one file, previewed first. Collections filter Library in the current mode only.

## Tests

"Best copy" ranking tests. Migration test.

## Verification

`cargo test library:: collections::`

## Done when

Roadmap 第八章 "Done when" is met.

## Feature numbers (docs v1.0)

Feature numbers **F39** (collections, tags, custom lists; optional AniList custom-list mapping) and **F40** (duplicate and quality cleanup), docs v1.0.

## RC-19 additions (docs v1.16)

**F157 Favorites** (table `favorites`, Music = `theme_likes`; since D-116 the Music part, `theme_likes` and the Music tab, is built in M11 Music, and this milestone only keeps the cleanup rule); cleanup and *Free up space* skip favourites while `storage.favourites` is on (D-67).

---

## v1.52 additions (31 Dec 2026, D-113)

From the roadmap report and `docs/reference/rc22-leftovers.md` (note: **hidden categories behind the lock** [migration `0028_hidden_categories.sql`] and **merge/split entries** [D-93] are already built in M08 and do not need to be rebuilt here):

1. **Orphaned downloads view & cleanup:** detect files and torrent data on disk that no longer belong to any library series or active transfer, preview bytes reclaimable, and let the user move to trash or delete safely with confirmation.
2. **Sub-categories:** optional one-level nested sub-categories inside Library categories (mode-scoped; respects hidden-category lock rules from M08).
3. **Fan-edit mapping (e.g. One Pace → original episodes):** let a user map a fan-edit release's custom episode ranges onto canonical original episode numbers so progress and tracker sync stay accurate without breaking the parser.
4. **Downloads storage & queue polish (F181–F184):**
   - **F181:** Move completed downloads between drives (e.g. SSD → archive HDD) without breaking active seeding or ratio.
   - **F182:** Live per-transfer torrent tracker status (`Working`, `Unregistered`, `Timeout`, `Dead`) with quick filter chips.
   - **F183:** Pre-add batch file picker with one-click presets (*Skip NCOP/NCED & Menus*, *Only unwatched episodes*).
   - **F184:** Queue text search filter and multi-select bulk action bar (Pause, Resume, Move Storage, Clear).
