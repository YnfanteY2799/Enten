# M14 — Visual polish ("Fresh Ink", v1.1)

## Goal

Every screen has the same finish as the Series page: Ambient levels, motion, empty states. Do not add features.

## Context

`docs/human/ROADMAP-POLISHED.md` 第一章; `docs/reference/design-system.md`; RC-03 and remaining weak screens (Downloads, Library, Reader).

## Scope

**In:** Downloads torrent cards and piece-map strip, Library shelves, Reader transitions, empty/error states, motion audit (nothing over 900 ms except documented exceptions), 20-combination visual pass.

**Out:** New features, CSS redesign of tokens.

## Tasks

1. Compare each screen to `design/rc-03/png/` and close gaps.
2. Motion audit against design-system.md; reduced motion still instant.
3. Re-run `tools/check-contrast.ts`. Add a screenshot script if useful; do not commit copyrighted art.

## Acceptance criteria

No visual regressions on Home, Series, Sources, Sync. Downloads and Library feel like the same product. Contrast CI green.

## Tests

Contrast tool. Optional Playwright smoke against `tauri dev` is nice-to-have, not required.

## Verification

`bunx tsx tools/check-contrast.ts` and a manual walkthrough.

## Done when

The roadmap 第一章 "Done when" is met.
