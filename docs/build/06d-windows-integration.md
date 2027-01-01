# M06d — Windows integration

> Added in docs v1.52 (31 Dec 2026, D-105). Sits beside M06c (`06c-desktop-integration.md`). Windows-only shell and OS polish; Android and macOS/Linux degrade cleanly with no-op stubs.

## Goal

Make Enten feel native on Windows 11: live download progress and playback controls on the taskbar, a Jump List, actionable toast notifications that respect Windows Focus Assist / Do Not Disturb, Explorer right-click intake, real OS protocol and file handlers, Windows Share target, subtle Mica/acrylic window material, and clean MSIX / winget packaging with signed auto-updates.

## Context

- Sibling milestone: `docs/build/06c-desktop-integration.md` (tray, autostart, when-done, media keys, clipboard magnets, global shortcuts).
- M04 left `sync_os_handlers` as a stub; this milestone finishes the real Windows registration for `magnet:`, `.torrent`, and `.enten`.
- Contracts: `docs/reference/ipc.md`, `docs/reference/settings.schema.json`, `docs/reference/design-system.md` (reduced-motion & AA contrast rules still apply over Mica/acrylic).
- Decisions: D-105 (Windows integration as M06d), D-55 (single user), D-61 (no iOS/iPadOS).

## Scope

**In:**
1. **Taskbar progress & thumbnail toolbar buttons:** `ITaskbarList3` progress bar reflecting active download queue progress (paused = yellow, error/quarantine = red, idle = cleared); thumbnail preview buttons for *Pause / Resume all* (or *Play / Pause* when the built-in player is active).
2. **Jump List:** native Windows Jump List pinned on the taskbar icon with mode-aware quick actions (*Continue watching / reading*, *Open Downloads*, *Pause all*, *Switch mode*) and recent library series (omitting incognito series and hidden categories behind the lock).
3. **Actionable notifications respecting Do Not Disturb:** Windows App SDK / WinRT toast notifications with inline actions (*Watch now*, *Open folder*, *Review quarantine*, *Snooze*), automatically suppressing popups when Windows Focus Assist / Do Not Disturb is active or when M25 quiet hours are on.
4. **Explorer right-click "Add to Enten":** modern Windows 11 context menu entry (packaged sparse/MSIX verb, with classic shell fallback) for `.torrent`, `.enten`, video, and archive/comic files. Hands off to the running single-instance app.
5. **OS protocol and file handlers:** real Windows registration in `sync_os_handlers` for `magnet:` links, `.torrent` files, and `.enten` extension packages (plus `enten://` links for M31). User opt-in in Settings → General; never steals associations silently.
6. **Windows Share target:** register Enten as a Windows Share target so links (`magnet:`, tracker URLs, `enten://`) or files shared from another app open directly in Enten's intake sheet.
7. **Mica / acrylic window backdrop:** opt-in Windows 11 Mica / Mica Alt / acrylic window material via `window-vibrancy` / DWM attributes, respecting the user's Light/Dark base, all built-in and custom palettes, high-contrast mode, and `prefers-reduced-transparency`. Always falls back to the opaque palette surface when off or unsupported.
8. **MSIX / winget packaging with signed auto-update:** reproducible MSIX bundle + winget manifest template; signed auto-update flow wired to F22 (updater signing keys stay out of the repo; local dev builds fail closed as in `AGENTS.md` §10).

**Out:** macOS/Linux equivalents beyond no-op trait stubs; bundling any source manifests; forcing file associations on first run without consent; breaking AA contrast over translucent surfaces.

## Tasks

1. Add a `src-tauri/src/desktop/windows/` module behind `#[cfg(target_os = "windows")]` with trait stubs for other targets.
2. Implement `ITaskbarList3` progress + thumbnail buttons driven by engine queue and player state events.
3. Implement Jump List builder; exclude incognito items and hidden categories when locked.
4. Wire WinRT actionable toasts with Focus Assist / DND check and callback routing into the single-instance handler.
5. Implement real Windows registry / MSIX handler registration inside `sync_os_handlers` for `magnet:`, `.torrent`, `.enten`, and `enten://`, plus Explorer context menu verb and Share target activation.
6. Add opt-in Mica/acrylic toggle under Settings → Appearance (*Window material*: Off / Mica / Acrylic); verify WCAG AA text contrast on every palette and disable automatically under reduced transparency or high contrast.
7. Add MSIX packaging config and winget manifest template under `tools/packaging/windows/` with signed update verification (fail-closed when keys are absent).

## Acceptance criteria

- Active downloads show accurate progress on the Windows taskbar icon; pausing turns the bar paused; emptying the queue clears it.
- Right-clicking the taskbar icon shows the Jump List; no incognito or locked hidden-category series ever appear in it.
- Windows Focus Assist / DND suppresses popup toasts while still recording the item in Enten's in-app Notifications list.
- Double-clicking a `.torrent` or `.enten` file, clicking a `magnet:` link, or using Explorer right-click *Add to Enten* routes cleanly to the running instance (or launches Enten) without spawning a second window.
- Enabling Mica or acrylic preserves AA contrast and falls back cleanly to opaque surfaces when toggled off or when reduced transparency is enabled.
- Non-Windows builds compile cleanly with zero warnings.

## Tests

- Rust unit tests for Jump List filtering (incognito and locked hidden-category exclusion), DND suppression logic, and handler argument parsing (`magnet:`, `.torrent`, `.enten`, `enten://`).
- Manual Windows 11 verification checklist covering taskbar progress, thumbnail buttons, Jump List, toast actions, Explorer context menu, Share target, Mica/acrylic contrast, and MSIX install/upgrade.

## Verification

```bash
cd src-tauri && cargo test desktop::
bunx tsc --noEmit && bunx biome check .
```

## Done when

All acceptance criteria pass on Windows 11, non-Windows targets compile cleanly, and `sync_os_handlers` is no longer a stub on Windows.
