# M15 — Visual polish ("Fresh Ink", v1.1)

## Goal

Every screen has the same finish as the Series page: Ambient levels, motion, empty states. Do not add features.

## Context

`docs/human/ROADMAP-POLISHED.md` 第一章; `docs/reference/design-system.md`; RC-03 and remaining weak screens (Downloads, Library, Reader).

## Scope

**In:** Downloads torrent cards and piece-map strip, Library shelves, Reader transitions, empty/error states, motion audit (nothing over 900 ms except documented exceptions), 20-combination visual pass.

**Out:** New features, CSS redesign of tokens.

## Tasks

1. Compare each screen to `design/rc-04/png/` and close gaps.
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

---

## v1.52 additions (31 Dec 2026, D-113)

Carried over from the v1.19 / RC-22 leftovers (`docs/reference/rc22-leftovers.md`) and the roadmap report:

1. **28 built-in palettes + Custom Theme Maker (F177):** add the 4 Ghost of Tsushima palettes (`sakai` 境井, `tsushima` 対馬, `samurai` 侍, `ghost` 冥人) to the 24 in `src/utils/consts/palettes.ts` (all 112 combos pass `tools/check-contrast.ts` WCAG AA). Add the token-only **Custom Theme Maker** inside Settings → Appearance (fork any of the 28 palettes, tune 5 core tokens per Light/Dark base, live AA badge + *Fix contrast*, persisted in `settings.json` `customThemes`, share/import via `enten-theme:v1:<base64url>` or `.enten-theme.json`; no raw CSS injection).
2. **Reader thumbnail strip:** add a smooth, keyboard- and touch-friendly page thumbnail scrubber strip to the M10 reader (respecting `motion/react` transform/opacity-only rules and reduced-motion fallback).
3. **Clickable Sources health-ribbon diagnostics & coverage glance (F180):** clicking any dip on the Sources health ribbon explains the exact cause (DNS block, TLS timeout, HTTP 503, Cloudflare challenge, parser mismatch, VPN route), and a compact coverage glance shows which release lanes are covered or missing in the current mode.
