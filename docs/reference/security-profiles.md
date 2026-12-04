# Require lock (F33) and household profiles (F63): agent spec

**Docs v1.6 · 4 Dec 2026 · design RC-11 (`design/rc-11/`).** Yassett asked (t57u) to "make the Require lock and Profiles functions work in the demo, so I can see how it should work". RC-11 makes both work end to end in the prototype. This file is the behaviour contract the Tauri app must match. Phases are unchanged: F33 MVP, F63 Polished (Arc 11).

## 1. Require lock (F33)

### 1.1 States

```
          set PIN + confirm                  Lock now / idle / start
  OFF ───────────────────────────▶ UNLOCKED ─────────────────────────▶ LOCKED
   ▲                                  │  ▲                                │
   │       PIN (to turn off)          │  └──── PIN · passkey / Hello ─────┘
   └──────────────────────────────────┘
```

- **OFF**: no PIN stored. The toggle in Settings → Security starts the setup: *Choose a 4-digit PIN* → *Type it once more*. A mismatch shakes, says "Those PINs didn't match" and restarts at step one. Nothing is saved until the second entry matches.
- **UNLOCKED**: lock on. The status line is a sentence: "On. Enten locks at start and after 30 seconds without input · next lock in 23 s".
- **LOCKED**: an opaque full-screen layer (z above every dialog). It shows the koi pond, the 鍵 watermark, the active profile's avatar and "Welcome back, {name}", the PIN pad, an optional *Use passkey / Windows Hello* button and *Forgot PIN?*. Nothing from the library is drawn under it: no covers, no titles, no incognito series. Notifications keep the incognito rule ("A series you follow").
- Turning the lock **off** asks for the PIN. A wrong PIN leaves it on.
- *Change PIN* = current PIN, then the new one.

### 1.2 Auto-lock (`security.autoLock`)

| value | locks at launch | locks when idle | notes |
|---|---|---|---|
| `start` (default) | yes | no | "Only when Enten starts" |
| `30s` | yes | 30 s | demo value, kept in the app as "30 s" for people who want it |
| `1` / `5` / `15` | yes | 1 / 5 / 15 min | |
| `never` | no | no | only *Lock now* |

Idle = no pointer, key, wheel or touch input. In Tauri, also lock when the session locks or the device sleeps (`tauri-plugin-…` power and session events, Windows `WTS_SESSION_LOCK`, macOS `NSWorkspaceScreensDidSleep`). With `security.secureScreen`, a hidden window is blurred, not locked.

### 1.3 Unlock and the PIN pad
- 4 digits. Taps on the pad and the keyboard both work (digits, Backspace; on the lock screen the keyboard works without focusing anything). After four digits the PIN is checked: right = unlock, wrong = dots turn red, a 0.45 s shake, "That's not it. Try again." and the dots clear.
- After 3 wrong tries the hint points at *Forgot PIN?*. **App:** after 5, a 30 s pause that doubles each time, up to 15 min. The counter is held in Rust memory and resets on success.
- **Passkey / Windows Hello** (`security.passkey`, default on): Windows Hello through `UserConsentVerifier`, Touch ID through `LAContext`, Android `BiometricPrompt`, Linux polkit / fprintd if present. It is mocked in the demo with a 0.9 s "Waiting for Windows Hello…". The PIN always works too.
- **Lock now** is in three places: the lock icon in the sidebar footer (shown while the lock is on), ⌘K "Lock Enten now", and the profile menu. When the lock is off, it says "Require lock is off" and links to Settings → Security.

### 1.4 Forgot PIN (recovery)
Enten has no account and no server, so nobody can send a reset. Recovery is local:
1. Prove it's you to the OS: Windows Hello or the Windows password (`CredUIPromptForWindowsCredentials`), Touch ID or the login password on macOS, the device credential on Android. Then pick a new PIN. Library, follows and history are untouched.
2. If the OS can't confirm you: delete the lock entry from the data folder (`lock.json`) while Enten is closed. That also clears the tracker tokens in the keychain, so the trackers have to be connected again. Documented in Help, shown in the *Forgot PIN?* panel.

### 1.5 Storage (app)
- The PIN is never stored as typed. It is hashed with **Argon2id** (`argon2` crate; m = 64 MiB, t = 3, p = 1, 16-byte random salt). The PHC string goes in the OS keychain (`keyring` crate: Windows Credential Manager, macOS Keychain, Secret Service) under `com.enten.app/lock`. `settings.json` holds only `security.lock`, `security.autoLock` and `security.passkey`.
- Rust owns the state: `lock_status()`, `lock_set_pin(pin)`, `lock_check(pin) -> Result<(), Wait>`, `lock_now()`, `lock_disable(pin)`, `lock_change(old, new)`. The webview never sees the hash. `lock_check` runs in constant time.
- While locked, IPC commands that return library data refuse with `Locked`. Downloads and seeding keep running; the tray says "Enten is locked".
- **Demo:** a demo digest (FNV-1a with a salt) stored in never-throwing storage (sessionStorage, or memory in sandboxed viewers). The demo PIN `1234` is accepted only when no PIN has been set (`?locked=1` and the sample profiles).

## 2. Household profiles (F63)

### 2.1 What a profile is
A view over one library on one computer, not an account and not security. Files on disk are shared. Each profile has:

| field | notes |
|---|---|
| name, avatar | one character + one of 7 hues (oklch), max 24 characters |
| PIN | optional, 4 digits, asked when someone *switches to* the profile; Argon2id in the keychain (`com.enten.app/profile/<id>`) |
| kids / restricted | on: age limit (default PG), NSFW always hidden, restricted Settings, cannot add or edit profiles |
| age limit | G · PG · PG-13 · R · 18+, from AniList `isAdult` + MangaDex / AniList content rating; unknown = PG-13 for kids |
| hide NSFW | 18+ series and 18+ sources disappear from Home, Search, Library, Calendar, Stats, Music |
| library | **shared** (sees everything on disk; progress, follows and history are its own) or **separate** (only the series this profile added) |
| tracker accounts | AniList / MAL / MangaDex / Kitsu tokens per profile, in the keychain under the profile id |
| look | mode, theme, palette, OLED, saved when you leave the profile and restored when you come back |
| own data | follows and rules, progress, history, incognito marks, Continue, Home layout, playlists (F81) |

The owner profile ("me", created at setup) can't be deleted.

### 2.2 Flows
- **Who's watching**: shown at launch when there are 2 or more profiles (`profiles.askAtLaunch`), before Home and after the app lock. Tiles show the avatar, the name and "Kids · up to PG" / "Own library" / "Owner"; a lock mark means it has a PIN. *Manage profiles* switches to edit mode; *Add profile* opens the editor.
- **Profile menu** in the sidebar footer (avatar + name + "3 profiles"; in the mobile top bar it's just the avatar): switch (asks the PIN where set), *Manage profiles*, *Lock now*.
- **Editor**: one panel, plain buttons and one text field, no form. Name, colour, PIN (set / change / remove, entered twice), kids toggle, age limit, hide NSFW, library shared / separate, the three tracker rows (*Connect* / *Disconnect*), *Delete profile* (two-step: "Delete Ana? Their progress and follows go; files stay."), *Save*.
- **Switching** saves the current profile's look and follows, applies the next profile's data and look, closes the music player, and re-renders every screen. Toast: "Now Mika · shared library · up to PG".
- **Restricted (kids) profile**: Settings keeps General, Appearance, Accessibility, Playback / Reader, Notifications and About, with a note: "Mika's profile is restricted. Sources, downloads, storage, network, security and profiles are hidden here." Search, Home, Library, Following, History, For you and Music only see series within the limit.

### 2.3 Storage (app)
- `profiles` table (schema draft below) + `profiles/<id>/settings.json` for the per-profile overlay (look, Home layout). Progress, follows, rules, history and playlists gain a `profile_id` column (default 1 = owner).
- Separate library = `library_membership(profile_id, series_id)`. Shared = no rows needed.
- The age filter runs in Rust queries (`WHERE rating_rank <= :max`) so no screen can forget it.
- **Demo:** `useProfiles` in never-throwing storage; mock data subsets per profile (Ana: separate library of 13 series, manga, Ai dark; Mika: kids, PG, Matcha light).

```sql
-- schema-v7-profiles-music-draft.sql (excerpt)
CREATE TABLE profiles (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, glyph TEXT NOT NULL, hue INTEGER NOT NULL,
  has_pin INTEGER NOT NULL DEFAULT 0,             -- hash lives in the keychain
  kids INTEGER NOT NULL DEFAULT 0, max_rating TEXT NOT NULL DEFAULT '18+',
  hide_nsfw INTEGER NOT NULL DEFAULT 0, library TEXT NOT NULL DEFAULT 'shared' CHECK (library IN ('shared','separate')),
  created_at INTEGER NOT NULL
);
CREATE TABLE library_membership (profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, series_id INTEGER NOT NULL, PRIMARY KEY (profile_id, series_id));
```

## 3. Demo controls (RC-11)
`#/Map` has a quiet *Demo controls* note: the demo PIN `1234`, how to try the lock and profiles, *Add the sample profiles*, and *Reset the demo state* (lock off, one profile). Deep links: `?locked=1`, `#/Profiles?samples=1&manage=1`, `?as=kids`, `?as=ana&pin=1234`, `?who=0` (skip the picker for screenshots).

## 4. Checks
`tools/lock-check.mjs` scripts: set PIN (with a mismatch first), Lock now (sidebar, profile menu on phones, ⌘K), wrong PIN, Forgot PIN, keyboard and pad unlock, auto-lock after 30 s idle, turn off (wrong then right PIN), create a kids profile with a PIN, add samples, switch (no PIN, then with a wrong and a right PIN), the library count changes, R-rated series leave Search, restricted Settings, Who's watching on reload, and delete. It runs top level at 1440 and 390 wide, and in `<iframe sandbox="allow-scripts">` (src 1280×800 and 480×800, `about:srcdoc` 1024×720).
