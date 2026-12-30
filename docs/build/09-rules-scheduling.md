# M09 — Following, rules, and scheduling

## Goal

Follow a series once; Enten polls auto-download sources, applies release preferences, and queues the right torrent (F5, F25, F26, F28, F29). Safety still runs on auto-queued items.

## Context

- SPEC §9, F25–F29
- design-system Following + rule dialog PNGs
- ipc.md `rules_*`

## Scope

**In:** follow toggle, rule editor, defaults + per-series prefs, poller (15 min default), dry run (14 days), run now, dedup and upgrade window, next-release ETA, Home week/season hooks (calendar page or Home tab, F28), bandwidth schedule data + engine hooks (F29), Up Next data (F26; the Home hero / continue block can already consume it).

**Out:** visual polish of Home (M14), filler flags from a data source (F27; do not invent one). The user's own marks are built (`library.md` §6.17-3): a rule must not get what the view `skipped` names.

## Tasks

1. Tables `follow_rules`, `release_prefs`, `rule_decisions`.
2. Rule UI and "Run now" / "Dry run".
3. Poller: desktop while app/tray is open. Apply group fallbacks, trusted_only, min seeders, batch policy, skip remakes unless allowed, start-at N.
4. Dedup: never the same (series, unit) twice except v2 / better group within 6 h (BD window up to 180 days after finale if enabled).
5. Auto-queue goes through `torrent_inspect` + Safety. Log skips with a reason.
6. Bandwidth grid persisted in `settings.bandwidth`; apply full / limited / paused to the engine. "Pause on metered / low battery" on mobile in M12 if not available now.
7. Seasonal calendar from AniList; Follow on each card.

## Acceptance criteria

- A dry run over fixtures shows grab/skip reasons.
- A matching fixture item is queued within one forced poll and not duplicated on a second poll.
- A remake is skipped by default.
- Safety still deselects an `.exe` in an auto-grab.
- Bandwidth "paused" cells stop active downloads.

## Tests

Poller/dedup/upgrade window unit tests with frozen clocks. Dry-run snapshot tests.

## Verification

```bash
cd src-tauri && cargo test rules::
```

## Done when

Following a series with a rule and a fixture source queues the expected unit once, safely.

## RC-19 additions (docs v1.16)

**F156 Following New** (countdown stage, *This week, in ink*, people you follow) and the F149 new-work checks for followed people on the F48 schedule (`people_follows`, D-66).
