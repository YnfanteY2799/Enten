# M06 — Theme, fonts, and app shell

## Goal

The app looks like Enten before more screens are filled in: correct FOUC-free theme, mode switch, palettes, foldable sidebar, Setup, Splash, ⌘K, and Settings appearance. F12, F16, F17, part of F11/F13.

## Context

- `AGENTS.md` §6 (FOUC contract, `enten.ui`)
- `docs/reference/globals.css` — copy over `src/css/app.css` (the repo's theme file; imported as `@/css/app.css`)
- `docs/reference/design-system.md`
- Prototype `#/setup`, `#/splash`, sidebar PNGs
- Existing `asciiEnten` in the repo — **must** be wired into the `SetupBackground` slot. If the component is still exported as `AsciiSharks`, rename the export (keep a deprecated alias if anything already imports it) so the name matches the koi pond. The slot stays swappable: `SetupBackground` takes `component=` (or children) plus `idleDelayMs`, `paused`, `reducedMotion`, `density`, `safeArea`. Do not hard-code the pond inside Setup beyond passing it as the default background.

## Scope

**In:** tokens, first-paint script, Theme/Mode providers, fonts, AppShell, sidebar 248/76, Connections nav (Sources and Sync can be empty routes), Setup (all six steps; sources step can paste a feed and call `sources_test` / `sources_add_feed` if M03 landed), Splash, command palette (nav + appearance + sidebar), contrast tool, Ambient calm background.

**Out:** filling Home/Search content (M07+), Sync OAuth (M11), redesign.

## Tasks

1. Replace the current CSS with `docs/reference/globals.css`. Remove any `tw-animate-css` import.
2. Load Inter, Shippori Mincho, JetBrains Mono in `index.html`.
3. Implement the `enten.ui` first-paint script and migrate legacy `theme` / `appTheme` keys once.
4. `ThemeProvider` + mode store: `base`, `palette`, `mode`, `sidebar` write to `settings_set` and `enten.ui`. System follows `prefers-color-scheme` live.
5. Set `data-mode`, `data-palette`, and `.dark` on `<html>` before the first painted frame on subsequent launches.
6. AppShell per design-system.md. Mode bloom + `ModeSwitch`. Ctrl/⌘+B. Reader route later will force collapsed rail; provide a prop now.
7. Splash animation (ensō). Setup with LISS FormStepper and `SetupBackground`. Persist `setupDone`.
8. Command palette (LISS) with nav, mode, appearance, collapse sidebar, "Sources", "Sync".
9. Settings → Appearance (live MiniApp + eleven swatches). Settings → Safety controls can be a simple group already (level + scan toggle) bound to `settings.safety`.
10. Add `tools/check-contrast.ts` for the 68 combinations (17 palettes × 2 bases × 2 modes); run in CI (CI is deferred until after the MVP, so run it locally until then).
11. Copy LISS animated components into `src/components/ui/animated/` if they are not already there. Do not change their behaviour.

## Acceptance criteria

- Reloading in dark + manga + `ai` first-paints dark indigo without a light flash.
- Switching OS theme while base is `system` updates the UI without a reload.
- Mode switch re-inks `--primary` and swaps placeholder lists; reduced motion skips the bloom.
- Sidebar spring-toggles 248 ↔ 76 and persists.
- Setup can be completed and skipped; `setupDone` is true afterwards.
- Contrast script exits 0.

## Tests

- A small DOM/unit test or node test that the first-paint helper maps `{ base: "dark", palette: "shu", mode: "manga" }` to the right class and attributes.
- Contrast tool test.

## Verification

```bash
bun run typecheck
bun run lint
bunx tsx tools/check-contrast.ts
# visually: bun run tauri dev — first paint, mode switch, sidebar, setup
```

## Done when

FOUC is gone, shell matches RC-03 chrome, Setup and Splash work, contrast CI is green.

## Added in docs v1.0: accessibility slice (F36) and the Setup import entry

Build the F36 rules into every shell component from the start: focus ring (and a strong variant), accessible names and roles, text scale 85–160 % (`accessibility.textScale`), contrast `system|normal|high`, status never by colour alone, reduced transparency. Settings → Appearance → Accessibility exposes the four keys. Setup's welcome step gets an "Import my list" entry that opens the F35 flow (logic is M01). Contract: `docs/reference/polished-features.md` F36.
