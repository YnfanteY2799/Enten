# App lock (F33, F92) and 18+ handling: agent spec

**Docs v1.12 · 12 Dec 2026 · design RC-16 (`design/rc-16/`).** This file replaces `security-profiles.md` (v1.6 to v1.11). **Enten is a single-user app (D-55).** There are no profiles, no household, no profile PINs and no per-profile data. The lock is an optional PIN that keeps other people out of Enten's window on a shared computer. It does not encrypt files.

## 0. What changed in v1.12 (RC-16)

Yassett (pt87u): "Remove the profile thing, I don't see it useful when from the beginning Enten is a single main user app." Gone, with the decision that removed it (D-55):

- The profile picker and "Who's watching?", the Profile screen (F91), household profiles (F63), profile PINs, per-profile 18+ (`hide_nsfw`), shared / separate library, per-profile look, preferences, accessibility, download folders, Home layout and tracker / device sync (D-49, superseded).
- The `profiles` table, `library_membership`, every `profile_id` column, the migrations `0007_profiles` and `0008_profile_sync`, the overlay files `profiles/<id>/settings.json`, the `profiles_*` commands, the `profiles.*` settings, `x-profileScoped`, and Setup's name / colour / "other people use this computer" controls.
- **Password mode** and **per-profile unlock** (`security.method`, `security.perProfileUnlock`). The lock is a **4-digit PIN** or off.

What stays and is now app-wide: accessibility (F36), download folders, tracker and device sync, Home layout, look and preferences. They live in `settings.json` / the database like any other single-user setting, with no scoping layer.

**Done in Milestone 06b.** What was removed from the repo (as it was at `dd1dc2f`):
- `src/stores/sessionStore.ts`: delete `profiles`, `activeProfileId` and the profile actions. What is left is a plain **lock session**: `{ locked: boolean }` with `lock()` / `unlock()`, later fed by the `lock_*` commands and the `enten:lock-changed` event. `PLACEHOLDER_PIN` stays until the real lock exists.
- Delete `src/components/session/parts/ProfileSwitcher.tsx` and `ProfileAvatar.tsx`, and the `<ProfileSwitcher>` line in `ui/sidebar/parts/SidebarFooter.tsx` (the footer keeps the lock button).
- `ui/sidebar/utils/utils.ts`: delete the `SidebarProfile` type (and the old `kids?` field with it).
- `src/components/session/parts/LockScreen.tsx`: drop the avatar and "Welcome back, {name}"; show the Enten mark and the PIN pad. `PinPad.tsx`: fix the comment that mentions switching to a profile.
Nothing in Rust has to be removed because no profile code exists there.

## 1. The app lock (F33)

### 1.1 States

```
          set PIN + confirm                  Lock now / idle / start
  OFF ───────────────────────────▶ UNLOCKED ─────────────────────────▶ LOCKED
   ▲                                  │  ▲                                │
   │       PIN (to turn off)          │  └──── PIN · passkey / Hello ─────┘
   └──────────────────────────────────┘
```

- **OFF**: no PIN stored. Settings → Security → *App lock* → PIN starts the setup: *Choose a 4-digit PIN* → *Type it once more*. A mismatch shakes, says "Those PINs didn't match" and restarts at step one. Nothing is saved until the second entry matches.
- **UNLOCKED**: lock on. The status line is a sentence: "On. Enten locks at start and after 5 minutes without input · next lock in 4:23".
- **LOCKED**: an opaque full-screen layer above every dialog. It shows the koi pond, the 鍵 watermark, the Enten mark, the PIN pad, an optional *Use passkey / Windows Hello* button and *Forgot PIN?*. There is no name and no avatar: nobody is "welcomed back". Nothing from the library is drawn under it: no covers, no titles, no incognito series. Notifications keep the incognito rule ("A series you follow").
- Turning the lock **off** asks for the PIN. A wrong PIN leaves it on.
- *Change PIN* = current PIN, then the new one.

### 1.2 Auto-lock and triggers

| setting | values | default | what it does |
|---|---|---|---|
| `security.autoLock` | `30s` · `1` · `5` · `15` · `never` | `5` | idle time without pointer, key, wheel or touch input. It waits while Enten's own player plays (M19) |
| `security.lockOnStart` | on / off | on | lock at every launch |
| `security.lockOnMinimize` | on / off | off | lock when the window is minimised or hidden to the tray |
| `security.lockOnSystemLock` | on / off | on | lock when the OS session locks or the device sleeps (`WTS_SESSION_LOCK`, `NSWorkspaceScreensDidSleep`, Android screen off) |
| `security.passkey` | on / off | on | offer Windows Hello / Touch ID / biometric as an alternative to the PIN |
| `security.secureScreen` | on / off | on | opaque curtain when the window loses focus or is hidden (app switcher); never a blur. Windows `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)`, macOS `sharingType = none`, Android `FLAG_SECURE` |

`autoLock = "start"` in old settings files reads as `lockOnStart = true` + `autoLock = "never"`. With `secureScreen`, a hidden window shows the curtain; it does not lock unless `lockOnMinimize` is on.

### 1.3 Unlock and the PIN pad
- 4 digits. Taps on the pad and the keyboard both work (digits, Backspace; on the lock screen the keyboard works without focusing anything). While it is locked the lock screen is all there is (`useSoleLayer`): Tab stays in it, and no shortcut or paste reaches the page behind. After unlocking, the focus is back where it was. After four digits the PIN is checked: right = unlock, wrong = dots turn red, a 0.45 s shake, "That's not it. Try again." and the dots clear.
- After 3 wrong tries the hint points at *Forgot PIN?*. After **5**, a 30 s pause that doubles each time up to 15 min ("Wait 28 s, then try again."). The counter lives in Rust memory and in `lock.json`, so quitting does not reset it. Nothing is ever deleted after wrong tries.
- **Unlock with the OS lock (confirmed in v1.15, D-63 g):** this is what Yassett asked for in t97u / t98u. `security.passkey` is **on by default** when a PIN is set, so the lock offers Windows Hello (face, fingerprint or the Windows Hello PIN), Touch ID or the Mac password, and on Android `BiometricPrompt` with `BIOMETRIC_STRONG | DEVICE_CREDENTIAL` (fingerprint, face, or the phone's own screen-lock PIN / pattern). Nothing new to build beyond F33.
- **Passkey / Windows Hello**: `UserConsentVerifier` on Windows, `LAContext` (Touch ID) on macOS, `BiometricPrompt` on Android, polkit / fprintd on Linux if present. Mocked in the demo with a 0.9 s "Waiting for Windows Hello…". The PIN always works too.
- **Lock now** is in three places: the lock icon in the sidebar footer (the mobile top bar on phones; shown while the lock is on), ⌘K "Lock Enten now", and the tray menu. With the lock off it says "App lock is off" and links to Settings → Security.

### 1.4 Forgot PIN (recovery)
Enten has no account and no server, so nobody can send a reset. Recovery is local:
1. Prove it's you to the OS: Windows Hello or the Windows password (`CredUIPromptForWindowsCredentials`), Touch ID or the login password on macOS, the device credential on Android. Then pick a new PIN. Library, follows and history are untouched.
2. If the OS can't confirm you: close Enten and delete `lock.json` in the data folder. The lock turns off and the tracker tokens in the keychain are cleared (connect the trackers again). The *Forgot PIN?* panel says exactly this. The lock keeps people out of Enten; it does not encrypt your files.

### 1.5 Storage (app)
- The PIN is never stored as typed. It is hashed with **Argon2id** (`argon2` crate; m = 64 MiB, t = 3, p = 1, 16-byte random salt). The PHC string goes in the OS keychain (`keyring` crate) under service `Enten`, ref `enten:lock` (matches the repo's `keychain.rs`, D-40). `settings.json` holds only `security.lock`, `security.autoLock`, the trigger flags, `security.passkey` and `security.secureScreen`. No profile keychain refs exist (`enten:profile:<id>:pin` is gone).
- Rust owns the state (commands in `ipc.md`): `lock_status()`, `lock_set_pin {pin}`, `lock_check(pin) -> Result<(), Wait>`, `lock_now()`, `lock_disable(pin)`, `lock_change {old, pin}`, `lock_set_flags {...}`. The webview never sees the hash. `lock_check` runs in constant time.
- While locked, IPC commands that return library data refuse with `Locked`. Downloads and seeding keep running; the tray says "Enten is locked".
- **Demo:** a demo digest (FNV-1a with a salt) in never-throwing storage (sessionStorage, or memory in sandboxed viewers). The demo PIN `1234` works only while no PIN has been set (`?locked=1`).

## 2. 18+ handling (F33 add-on)

### 2.1 The chain (D-45 as amended by D-48 and D-55)
A title or a source is shown only when **both** allow it:
1. `security.hide18` is off. It is the one switch in **Settings → Security → 18+** (default on).
2. The source allows 18+ (its manifest `contentWarning` / the source's *Allow 18+* switch in the per-source sheet, F86).

18+ = AniList `isAdult`, MangaDex / AniList content rating erotica / pornographic, or the source's 18+ flag. The filter runs in Rust queries, so no screen can forget it.

**The Sources page is the exception, for sources only (D-81):** it lists every installed and available 18+ source and lets the user install one with the filter on. Such a source is marked *Ineligible* and is not searched (`sources-page.md` §6.5). A screen gets them only by asking for them (`sources_list` with `all: true`); 18+ titles have no exception.

*How 18+ is decided* in Settings → Security shows this in plain words. There is no per-profile switch and no age limit.

### 2.2 Privacy card (Settings → Security)
Incognito by default, hide in the app switcher (`secureScreen`), blur covers of incognito series. These are app-wide.

## 3. What is app-wide now (replaces the old "per profile" table)

| item | where it lives |
|---|---|
| look (mode, base, palette, OLED), language, player, reader direction, notifications, incognito default, history on / paused / off, spoilers | `settings.json` |
| accessibility (text size, contrast, focus, transparency, motion) | `settings.json` → `accessibility.*` |
| download folders (anime, manga), incomplete folder, naming, queue, sources, repositories, Safety Check, bandwidth, network, power, desktop integration, backups | `settings.json` |
| Home layout and sections | `home_blocks` (no `profile_id`) |
| progress, follows and rules, history, Continue, playlists, library | the one database (no `profile_id`) |
| tracker accounts and device sync | `sync_*` tables as in `schema-v1.sql` (one set; tokens in the keychain as `enten:sync:<service>:token`) |
| app lock | `lock.json` + keychain `enten:lock` |

## 4. Demo controls (RC-16)
`#/Map` has a quiet *Demo controls* note: the demo PIN `1234`, how to try the lock, and *Reset the demo state* (lock off). Deep link: `?locked=1`. The old `?who=0`, `?as=`, `?samples=` and `#/Profiles` links are gone (the first is ignored; the others no longer exist).

## 5. Checks
`tools/lock-check.mjs` (RC-16) scripts: set a PIN (with a mismatch first), Lock now (sidebar, the top-bar button on phones, ⌘K), wrong PIN, Forgot PIN, keyboard and pad unlock, auto-lock after 30 s idle, turn off (wrong then right PIN), then the single-user checks: no profile menu and no Who's watching, Settings shows Devices instead of Profiles & devices, the old `?g=household` link lands on Devices, `#/Profiles` is gone, and after a reload with the lock on the app asks for the PIN and nothing else. It runs top level at 1440 and 390 wide and in `<iframe sandbox="allow-scripts">` (src 1280×800 and 480×800, `about:srcdoc` 1024×720). `tools/setup-check.mjs` covers the seven-step Setup including the **Lock** step. `tools/system-check.mjs` checks that accessibility, folders and sync are app-wide.

## 6. Open questions
None.
