# M20 — Stats and yearly recap ("Year in Review", v1.6; road + Recap story since docs v1.13)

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

## RC-17 additions (docs v1.13, D-58): F109 road, F110 Recap story, F111 share image

Contract: `docs/reference/stats-road-recap.md`. Design: `design/rc-18/enten-rc18.html` (RC-17 / RC-17.1 screens unchanged; RC-17.1 html archived in `enten-agent-docs-v1.14.zip`, RC-17 in `enten-agent-docs-v1.13.zip`) (`#/Stats?hover=3`, `?road=path|seasons|stars`, `#/Stats/recap?card=4`).

1. **Rust `stats::road` / `stats::recap`:** the aggregation in `stats-road-recap.md` §3.2 over `history`, `units`, `series`, `library_items` (incognito and deleted history excluded; manga minutes = chapters × 5.5 min). Commands `stats_road`, `stats_recap`, `stats_recap_export` (F111). In-memory cache per `(year, mode)`, dropped on any `history` write. No migration.
2. **Road (F109):** pure `layout(variant, width, stops)` for Road / Mountain path / Seasons / Constellation; the repo's `Segmented` picks it; `stats.roadVariant` (auto). Hover / focus / tap decorations exactly as §1.2; touch = first tap lights, second opens.
3. **Recap (F110):** route `/stats/recap` rendered in a portal above the shell; nine cards (§2.1), controls (§2.2), look (§2.3). Reduced motion = crossfades + static counts. `stats.recapAutoplay`.
4. **Share image (F111, Polished):** SVG → PNG at 1080 × 1920 / 1080 × 1350, saved locally.
5. **Motion:** transitions translate + opacity only; SVG stroke drawing and decorative scale allowed (D-58 c).

**Tests:** aggregator fixtures (totals, months, binge gap ≤ 45 min, streak across DST, incognito / deleted excluded, type table); `layout()` snapshots at 360 / 820 / 1280 px; story reducer; reduced motion. **Acceptance:** recap in < 2 s on a 5,000-row fixture; no incognito title in any card or image.
