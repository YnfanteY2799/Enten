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

**In:** tokens, first-paint script, Theme/Mode providers, fonts, AppShell, sidebar 248/76, Connections nav (Sources and Sync can be empty routes), Setup (all **seven** steps since v1.10: Welcome, Mode, Folders, Look, Lock, Sources, Ready; the Lock step is specified in `06b-setup-lock.md`; sources step can paste a feed and call `sources_test` / `sources_add_feed` if M03 landed), Splash, command palette (nav + appearance + sidebar), contrast tool, Ambient calm background.

**Out:** filling Home/Search content (M07+), Sync OAuth (M11), redesign.

## Tasks

1. Replace the current CSS with `docs/reference/globals.css`. Remove any `tw-animate-css` import.
2. Self-host M PLUS 1 Variable (UI), M PLUS 1 Code Variable (mono) and Shippori Mincho (titles) through Fontsource (done in the repo, D-41; no CDN, works offline).
3. Implement the `enten.ui` first-paint script and migrate legacy `theme` / `appTheme` keys once.
4. `ThemeProvider` + mode store: `base`, `palette`, `mode`, `sidebar` write to `settings_set` and `enten.ui`. System follows `prefers-color-scheme` live.
5. Set `data-mode`, `data-palette`, and `.dark` on `<html>` before the first painted frame on subsequent launches.
6. AppShell per design-system.md. Mode bloom + `ModeSwitch`. Ctrl/⌘+B. Reader route later will force collapsed rail; provide a prop now.
7. Splash animation (ensō). Setup with the repo's own light step pattern, **not** the LISS FormStepper (D-41): `Setup/index.tsx` + `AnimatePresence mode="wait"` with direction variants, `SetupStepShell` springing the card height, `SetupProgress` rail, `?step=` via replace, `SetupBackground`. Step transitions use opacity and transform only, **no blur** (D-46: the repo's `SETUP_STEP_VARIANTS` still blur, remove it). Persist `setupDone` (`enten.ui` + `settings_set`, as `Setup/utils/setup.ts` does).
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

## Updated in docs v1.10 (12 Dec 2026): what the repo already does differently, and Setup continues in M06b

The repo at `dd1dc2f` is the source of truth where it deliberately differs from this file (D-40). Followed in v1.10: no LISS FormStepper for Setup (D-41), M PLUS fonts, the repo's own trimmed Segmented / Switch / SettingSection / SettingRow kit, Settings groups in a sticky pill nav with `?g=`, `setupDone` in `enten.ui` + settings, react-router `createHashRouter`. Setup steps 0 (Welcome) and 1 (Mode) are built; steps 2–6 and the lock work are **Milestone 06b** (`06b-setup-lock.md`; Enten is single-user, D-55), so M06 can close without them.

## RC-19 additions (docs v1.16)

- **F169 inbox** behind the bell (per mode, 30-day retention; `notifications.mode` / `archived_at` from migration 0007), **F170 undo toast** for every delete / remove (`ui.undoSeconds`), **F171 drop anywhere** (`intake.dropAnywhere`).
- **F173 Settings search** (build-time index + synonyms, D-72) and **F174** five new groups: Library & Following, Streaming & player, Watch Party, People & favourites, Everyday. `ui.kaomoji` hides the faces in empty states; `ui.sidebarStart` remember / open / closed.
- Motion fix: shared label swaps no longer animate width or blur; toasts no longer animate height.
- Contract: `reference/rc19-screens.md`.
