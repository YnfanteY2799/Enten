# M20 — Stats and yearly recap ("Year in Review", v1.6)

## Goal

Local stats per mode and a yearly recap card generated on device. Incognito series are excluded. Share only if the user exports an image.

## Context

ROADMAP-POLISHED 第七章; `history` and `progress` tables.

## Scope

**In:** Stats page, streaks, recap export, incognito exclusion.

**Out:** Public leaderboards, telemetry.

## Tasks

1. Aggregate hours/chapters, genres, groups, streaks from local tables.
2. Recap animation in the current palette; export PNG.
3. Confirm incognito and deleted-history rows are excluded.

## Acceptance criteria

Recap generates offline in under 2 seconds on a modest library fixture and contains no incognito titles.

## Tests

Aggregator tests with fixture histories.

## Verification

`cargo test stats::` and a manual export.

## Done when

Roadmap 第七章 "Done when" is met.

## Feature numbers (docs v1.0)

Feature number **F38** (docs v1.0): per mode, local-only card render, incognito excluded; table `stats_daily` (draft in `schema-v4-polished-draft.sql`).
