# M12 — Android beta (F24)

## Goal

The same core runs on Android as a beta: library via Storage Access Framework, downloads stage in app storage then move, background polls via WorkManager, Sources/Sync reachable from Settings and ⌘K-equivalent, five-tab bar.

## Context

- SPEC §15 and §17.2 Android rows
- design-system mobile PNGs
- F24 acceptance in SPEC-technical.md §5

## Scope

**In:** Tauri Android project bring-up, SAF folder pick (persisted URI), path abstraction already used by M01/M08, WorkManager poll ≥ 15 min, player `ACTION_VIEW` + result extras (F20 Android row), UI shell for 390×844, Safety allowlist (no fake Play Protect scan).

**Out:** Play Store listing, iOS (out of scope altogether, D-61), background downloads that violate OS limits (document constraints honestly), ClamAV.

## Tasks

1. Enable `gen/android` / Tauri Android according to current Tauri 2 docs. Do not commit secrets.
2. Abstract `PathOrUri` so SQLite `files.path` can store a SAF document URI.
3. Setup folder step uses the system picker.
4. Bottom tabs + top bar; Connections not in the tab bar.
5. Pause on metered / low battery if those signals are available; otherwise document the gap.
6. Test on an emulator: add a feed, search, download a tiny torrent if the emulator allows, or skip engine with a clear known issue in the milestone notes.

## Acceptance criteria

- Fresh install has no sources.
- User can pick an anime and a manga tree and they persist after relaunch.
- Safety allowlist still deselects `.apk` / `.exe` on Android.
- UI is usable at 390×844; no desktop-only hover requirement for primary actions.

## Tests

Path/URI encoding tests. Limit automated UI tests to what the CI runner can do; document manual emulator steps.

## Verification

```bash
# follow Tauri 2 Android run instructions for this repo
bun run typecheck
cd src-tauri && cargo test
```

## Done when

A debug APK installs, completes Setup, and shows mode-scoped Home/Search/Library/Downloads/Following. Known emulator gaps are written down, not hidden.

## Added in docs v1.0

Add the Android intent filters for F3 open-in-Enten (`ACTION_VIEW` on `magnet:` and `application/x-bittorrent`, `ACTION_SEND` of text containing a magnet), registered only when the user opts in. Verify TalkBack on the F36 screens.
