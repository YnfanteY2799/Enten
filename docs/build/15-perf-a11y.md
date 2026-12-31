# M15 — Performance and accessibility ("Feather-light", v1.2)

## Goal

The app feels instant and is usable with keyboard, screen readers, large text, and reduced motion. SPEC quality bar (§18 in the friendly SPEC / technical quality section).

## Context

`docs/human/ROADMAP-POLISHED.md` 第二章; design-system reduced-motion rules.

## Scope

**In:** startup/library/search/reader profiles, list virtualization, off-main-thread image decode, cover cache cap, NVDA/VoiceOver/TalkBack pass, visible focus, 200% text, CI perf budget if you can measure it stably.

**Out:** Feature work.

## Tasks

1. Profile and fix the top 5 hotspots. Virtualize long lists (Search, Library, Downloads, chapter lists).
2. Landmarks, labels, live regions for download progress and Safety badges.
3. Focus order in all palettes. No hover-only primary actions (already required on Android).

## Acceptance criteria

Keyboard-only walkthrough of Setup → add source → search → get → library → play/read. Screen reader announces mode, progress, and conflicts. Reduced motion has no bloom/drift.

## Tests

Where feasible, axe or similar on web views. Manual checklist attached to the milestone notes.

## Verification

Manual a11y pass + `bun run typecheck` + `cargo test`.

## Done when

Roadmap 第二章 "Done when" is met or gaps are explicit.

## Added in docs v1.0: finish F36

Complete the F36 items not in the MVP slice: reader announcements (page change, chapter end), keyboard parity for Sortable reorder, accessible player controls and subtitle size once F37 exists, and an automated axe pass in CI. Contract: `docs/reference/polished-features.md` F36.

---

## v1.52 addition: Resource diet (31 Dec 2026, D-108)

Yassett wants Enten to use as few resources as possible (disk, RAM, CPU, and idle wakeups). Fold this resource diet into M15:

1. **Font subsetting (measured on disk):** `dist/` was measured at **47.9 MB**, of which Shippori Mincho accounts for **39.5 MB** (1,150 unicode-subset font files) and M PLUS 1 for **4.9 MB**. Ship only the needed Latin + Japanese subsets (or subsetted WOFF2 files) so the frontend bundle drops dramatically without changing typography.
2. **Memory & CPU budget:** audit idle RAM (WebView2 + Rust backend + librqbit) and eliminate unnecessary background timers/polling wakeups when the window is minimized to tray or idle.
3. **Image & cover cache hygiene:** cap decoded cover bitmaps and disk thumbnail cache size with LRU eviction; avoid decoding off-screen covers on the main thread.
4. **Verification:** record before/after `dist/` size, cold-start time, idle RAM, and idle CPU wakeups in the milestone close notes.
