# M21 — Collections and cleanup ("Shelves & Tidying", v1.7)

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

**F157 Favorites** (table `favorites`, Music = `theme_likes`); cleanup and *Free up space* skip favourites while `storage.favourites` is on (D-67).
