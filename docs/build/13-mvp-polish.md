# M13 — MVP polish and release hooks

## Goal

Close remaining MVP features: notifications (F10), Settings completeness (F11), History (F19), storage management (F21), signed updater + logs (F22), English + Spanish (F23), incognito (F30), automatic backups schedule, tray/bandwidth copy, legal strings.

## Context

- SPEC F10, F11, F19, F21, F22, F23, F30, §13–15
- `docs/reference/settings.schema.json`
- F22 (updater) and F23 (English + Spanish) stay in the MVP. Signing keys are only required when distributing builds; see the updater task below.

## Scope

**In:** the feature list above, QA pass against F1–F36, crash log export, About screen.

**Out:** Polished visual rewrite (M14), extra locales (M16), WASM (M17).

## Tasks

1. Notifications via the existing Tauri plugin; in-app bell (last 50 in `notifications`); quiet hours; incognito titles never appear in system notifications.
2. History screen / Library tab (F19).
3. Settings → Storage: per-series and per-mode usage; auto-delete rules as specified in F21 (implement only what F21 states).
4. Incognito toggle on Series + session tray toggle. Honour it in history and sync.
5. i18n: extract strings to ICU catalogs, ship `en` and `es`. Mode words use ICU `select`.
6. Updater (F22): wire the official Tauri updater plugin, endpoints, and a fail-closed path (updates disabled, never unsigned installs). **This step is skippable for local dev builds.** Signing keys are only needed when the user distributes builds. If no keys exist yet:
   - Still implement the plugin, the "Check for updates" UI, and the disabled/unavailable empty state.
   - Do **not** generate or invent keys, do not commit key material, and do not fail the milestone.
   - Mark the signing hook with `TODO(distribute):` and skip live update checks.
   - When the user is ready to distribute, they generate the keypair once, keep the private key out of git, and pin the public key in the app. Only then is this task fully closed.
7. Log export (F22). Rotated logs already at `<app_data>/logs/`.
8. ~~Weekly automatic backups (last 5) + backup before migration~~ Built in M08 (SPEC §17.5).
9. Walk F1–F36 and file gaps. F27 stays "no data source, user marker only".

## Acceptance criteria

- Switching locale to `es` translates visible chrome including mode-specific words.
- Incognito series: no history row, no sync write, no title in a system notification.
- History lists completed units in reverse chronological order, per mode.
- Update check can be disabled. When enabled, only signed bundles apply.
- A manual QA checklist for F1–F36 is checked off or has a written gap.

## Tests

i18n compile / missing-key check. Incognito guards. Backup rotation test.

## Verification

```bash
bun run typecheck
bun run lint
cd src-tauri && cargo test
```

## Done when

The desktop app meets the MVP definition in OVERVIEW.md: follow one anime and one manga, receive a safe download, play or read, optional sync. Android beta may still be rough but is not a blocker for a desktop MVP tag unless the user says otherwise.

## Added in docs v1.0: F36 screen-reader pass

Run and record the screen-reader pass (NVDA + Narrator on Windows, VoiceOver on macOS, TalkBack on Android) on Setup, Search, Downloads, Library, Series and Settings, and confirm no clipped labels at 150 % text. The remainder of F36 (reader announcements, keyboard reorder, player controls, axe in CI) is v1.x, `15-perf-a11y.md`.
