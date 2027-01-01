# M06b — Setup steps 2–6, the app lock and Settings → Security / Devices

## Goal

Setup finishes with an optional app lock; the lock screen that already exists in the shell reads real data; Settings gains **Security 鍵** and **Devices 端末**. F16 (rest), F33, F90, F92. Added in docs v1.10 (12 Dec 2026, GAP-20). **Revised in v1.12 (D-55): Enten is a single-user app.** There are no profiles, no profile switcher, no Profile screen and no migration 0007 / 0008. Accessibility, download folders, Home layout and (with M12) sync are plain app-wide data.

## Context

- Start from the repo, not from older docs (D-40). At `dd1dc2f`: Setup has steps 0 (Welcome) and 1 (Mode) in `src/components/pages/Setup/` (`index.tsx`, `steps/WelcomeStep.tsx`, `steps/ModeStep.tsx`, `parts/SetupStepShell.tsx`, `parts/SetupProgress.tsx`, `utils/setup.ts` with `SETUP_STEP_COUNT = 6`). Session chrome lives in `src/components/session/parts/` (`LockScreen`, `PinPad`, and the profile parts to delete: `ProfileSwitcher`, `ProfileAvatar`) and reads the **placeholder** `src/stores/sessionStore.ts` (`PLACEHOLDER_PIN = "1234"`, `LOCK_ENABLED = true`, fake profiles). Settings groups are in `src/components/pages/Settings/utils/index.ts` (general, appearance, sources, downloads, safety, playback, reader, about).
- Design: `design/rc-18/enten-rc18.html` (RC-17 / RC-17.1 screens unchanged; RC-17.1 html archived in `enten-agent-docs-v1.14.zip`, RC-17 in `enten-agent-docs-v1.13.zip`) (docs zip; RC-16 for these screens, archived in `enten-agent-docs-v1.12.zip`; supersedes RC-14 and RC-15 for everything profile-related). RC-15 and RC-14 are archived outside the zip. Routes `#/Setup?step=4`, `#/Settings?g=security`, `#/Settings?g=devices`. The prototype's new pages mirror the repo's own kit, so copy the repo components, not the prototype markup.
- Contracts: `reference/security-lock.md` (§0 lists what to delete in the repo), `reference/ipc.md` (App lock), `reference/settings.schema.json` (`security.*`; no `profiles.*`, no `x-profileScoped`).

## Scope

**In:** Setup steps 2–6 (Folders, Look, **Lock**, Sources, Ready) with `SETUP_STEP_COUNT = 7`; `lock_*` commands; the keychain entry `enten:lock`; swap `sessionStore` for a **plain lock session** `{ locked }` over those commands (the session parts keep working); **remove the profile placeholder** (`profiles`, `activeProfileId`, `switchProfile`, `ProfileSwitcher`, `ProfileAvatar`, `SidebarProfile`, the footer's `<ProfileSwitcher>`; `LockScreen` loses the avatar and "Welcome back, name"); Settings → Security and Devices; lock triggers (start, idle, minimise, OS session lock); opaque privacy curtain; tests.

**Out:** any profile, household or per-profile code (D-55); tracker OAuth itself (M12); a password mode (PIN only).

## Tasks

1. **Setup.** Raise `SETUP_STEP_COUNT` to 7 and add `FoldersStep`, `LookStep`, `LockStep`, `SourcesStep`, `ReadyStep` beside the two existing steps, using the same `SetupStepShell`, heading (font-heading 28 px), body (14 px muted, `max-w-[42ch]`), Back (secondary + caret) / Continue (primary, fills the row). No LISS FormStepper (D-41). **Remove the `filter: blur()` from `SETUP_STEP_VARIANTS`**, keep opacity + x/y (D-46). Welcome's "Import my list" jumps to the Sources step with import picked.
2. **Lock step (F90).** `Segmented` No lock / PIN; `PinPad` twice (mismatch → "Those PINs didn't match", restart); a one-line note that the lock hides the window and does not encrypt files. Keep the PIN in component memory only; on Finish call `lock_set_pin` if chosen. The lock must not engage during Setup. No name, no colour, no "other people" switch. Ready shows "Lock · PIN at start" or "No lock".
3. **Rust lock module** (`src-tauri/src/lock.rs`): Argon2id (`argon2` crate, m = 64 MiB, t = 3, p = 1, 16-byte salt) via the existing `keychain.rs` (service `Enten`, ref `enten:lock`, matching its existing `enten:source:…` / `enten:sync:…` refs); constant-time verify; wrong-try counter in memory and in `lock.json` (5 tries → 30 s, doubling, max 15 min); `Locked` guard on library commands; event `enten:lock-changed`. Flags in settings (`security.autoLock`, `lockOnStart`, `lockOnMinimize`, `lockOnSystemLock`, `passkey`, `secureScreen`; no `method`, no `perProfileUnlock`); read `autoLock = "start"` as `lockOnStart` + `never`. **No database migration is needed**: the lock lives in `lock.json` and the keychain. The next migration number (0007) goes to the next feature that really needs one.
4. **Session store swap.** Replace `PLACEHOLDER_PIN`, `LOCK_ENABLED`, the profiles and `lock` / `unlock` with command-backed hooks (`{ locked }`, `lock()`, `unlock(pin)`); `LockScreen` gains the "Wait N s" line and the honest Forgot panel (text in `security-lock.md` §1.4). Delete `ProfileSwitcher.tsx`, `ProfileAvatar.tsx`, the `SidebarProfile` type and the footer's profile line; the footer keeps the lock button.
5. **Settings.** Add `security` (鍵, `LockKeyIcon`) and `devices` (端末, phone remote and remote engines) to `SETTINGS_GROUPS`, with `SettingSection` / `SettingRow` / `Segmented` / `Switch` only. Accessibility, the download folder rows, Home sections and Sync are ordinary app-wide settings (no "this profile's" notes). The **network** group is M04b/M06c (D-50, confirmed): with Security and Devices the real Settings has 11 groups.
6. **OS hooks.** Minimise/hide (Tauri window events), session lock / sleep (Windows `WTS_SESSION_LOCK` via `WTSRegisterSessionNotification`, macOS `NSWorkspaceScreensDidSleepNotification`), secure screen (`SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)`, macOS `sharingType = none`); the opaque curtain on blur/hidden.
7. **i18n.** Every new string in `locales/en.json` and `locales/es.json`.
8. **Switch track contrast.** The repo `SwitchControl` off track (`bg-muted-foreground/60`) measures 2.40–2.63:1 on the 17 light bases; use `/75` (≥ 3:1 everywhere, `design/rc-16/contrast-rc16.md`).

## Acceptance criteria

- A fresh install runs Setup 0 → 6; Back and reload keep every choice except the PIN; Finish writes the lock (if chosen) and `setupDone`.
- Next launch shows the lock when it is on and `lockOnStart`, then Home. Nothing else is asked: no "Who's watching".
- Wrong PIN ×5 → "Wait 30 s"; the counter survives a restart; the right PIN resets it.
- The lock screen shows the Enten mark and the pad, no name or avatar.
- With *Hide 18+* on (Settings → Security) no 18+ title shows and no 18+ source is searched; the Sources page still lists 18+ sources, marked *Ineligible* (D-81); the source sheet's *Allow 18+* is disabled with the reason.
- No file, type, store field or route in the repo mentions a profile or a household.
- No transition animates `filter: blur`, `scale` or shadow (D-54; D-46 superseded by D-59). The repo's `SETUP_STEP_VARIANTS` blur is still removed here; RC-17.1 (v1.14) may later add a *pre-blurred copy that fades out* (radius from `theme.blurLevel`, D-60) when `theme.blurEffects` allows it, as a small follow-up (F112). Never animate the radius. Only translate + `opacity` animate; reduced motion swaps slides for fades.
- `bun run check` green (typecheck + contrast); `cargo test` green.

## Tests

- Rust: Argon2 round-trip; wrong-try schedule (5 → 30 s, 10 → 60 s … cap 900 s); `lock_disable` and `lock_change` need the right PIN; deleting `lock.json` turns the lock off and clears tracker tokens.
- Frontend (Vitest if present, otherwise a small Bun test): Setup step parsing for 0…6; the Lock step's mismatch rule; the session hook's shape (`{ locked }`).

## Verification

```bash
bun run check
cd src-tauri && cargo test
bun run tauri dev   # Setup 0→6, lock at next launch, Settings → Security / Devices
```

## Done when

Setup can set a PIN, the lock screen uses real data, Security and Devices settings work, the profile placeholder is gone from the repo, and STATUS.md says so.

## RC-19 additions (docs v1.16, D-74)

Setup has **9 steps**: Welcome, Mode, Folders, Look, Lock, Sources, **Watching & safety** (`player.streamWhileDownloading`, `player.streamSafety`, `safety.scanEnabled`, `party.enabled`, `party.network`), **Your screens** (`theme.blurLevel`, `library.view`, `library.cardStyle`, `following.view`, `favorites.syncAniList`), Done. Defaults are pre-filled; Continue changes nothing. Tests: the full flow and the sandboxed-viewer loop cover 9 steps.
