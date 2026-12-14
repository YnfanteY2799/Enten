# M06c — Desktop integration: tray, when downloads finish, media keys, autostart, clipboard, global shortcuts

## Goal

Enten behaves like a desktop torrent app that lives in the background: a tray icon with a useful menu, close-to-tray, start with the system, an optional sleep / shutdown / quit when the queue empties, media keys for the built-in player, an opt-in clipboard magnet offer and two global shortcuts. F97, F98, F99 (OS half), F105, F106, F107. Added in docs v1.11 (12 Dec 2026, RC-15, D-52). Runs after M06b and before M07.

## Context

- Repo (D-40): the shell and session chrome from M06/M06b; `tauri.conf.json`; no tray or autostart plugins yet (check `Cargo.toml` / `package.json` before adding).
- Contracts: `reference/polished-features.md` §2.17 (F97–F99, F105–F107), `reference/ipc.md` (*Desktop integration*), `reference/settings.schema.json` (`desktop.*`, `intake.clipboard`, `player.mediaControls`).
- Design: `design/rc-18/enten-rc18.html` (RC-17 / RC-17.1 screens unchanged; RC-17.1 html archived in `enten-agent-docs-v1.14.zip`, RC-17 in `enten-agent-docs-v1.13.zip`) (RC-16 design, archived in `enten-agent-docs-v1.12.zip`; same routes) → `#/Settings?g=general` (*Tray & startup*, *Clipboard*, *Global shortcuts*), `#/Tray` (menu mockup; the real menu is native), `#/Downloads?finish=sleep`, `#/Settings?g=general&clip=1`, `#/Settings?g=playback` (*Media keys*).
- Plugins: Tauri 2 tray API (`tray-icon` feature), `tauri-plugin-autostart`, `tauri-plugin-global-shortcut`, `tauri-plugin-clipboard-manager`; media session via `souvlaki` (SMTC / MPRIS / Now Playing) or per-OS code. Android: none of tray / autostart / shortcuts / clipboard watching; a foreground download notification instead.

## Scope

**In:** tray icon + native menu (speed, active count, guard state from M04b if present, Pause all / Resume all, When downloads finish, Airing today ×3, Open, Quit) with a pause badge; close-to-tray + first-close note; autostart (+ hidden start); when-done (wait for queue empty + Safety + filing, 60 s countdown with Cancel in the window and tray, run sleep / shutdown / quit, reset when *once*); clipboard watcher (magnet: only, focus/tray only, once per magnet, offer card); global shortcuts (show/hide, pause all) with conflict reporting; OS media session object and media-key events (the player wiring is M18); Settings → General sections; Playback → *Media keys* rows.

**Out:** Anime4K (M18); connection check (M07); the player itself (M18).

## Tasks

1. **Tray (F97).** Build the menu in Rust; update labels from the stats tick (≤ 1 Hz) and guard events; left-click opens on Windows/Linux, menu on macOS (template icon, hide Dock icon while window-less). Linux without StatusNotifier: `trayAvailable = false`, closing quits, the setting explains why.
2. **Close-to-tray** on `CloseRequested` when `desktop.tray && desktop.closeToTray`; first time, a one-off note; the app lock's `lockOnMinimize` also covers hide-to-tray.
3. **Autostart (F105).** `desktop_set_autostart {enabled, hidden}`; launch arg `--hidden` starts tray-only. Migrate the prototype's `general.launchAtLogin` idea to `desktop.autostart` (D-51).
4. **When done (F98).** A watcher on queue + Safety + filing; `when_done_set` / `when_done_cancel`; countdown event `enten:when-done`; actions per OS (polished-features §2.17); stop seeding first; reset after one run when `whenDoneOnce`.
5. **Clipboard (F106).** Only when `intake.clipboard`; poll on focus and every 2 s while focused or tray-resident; match `^magnet:\?`; remember the last offered hash in memory only; offer card (`data-clip-offer` in the design); *Add* runs `torrent_inspect` + Safety like any magnet.
6. **Global shortcuts (F107).** Register `desktop.shortcuts.show` / `pauseAll` when enabled; report conflicts; Wayland portal fallback.
7. **Media session (F99, OS half).** `media_session_update` sets title / subtitle / art / playing; incognito (session or series) sends "A series you follow" with no art; keys arrive as `enten:media-key`.
8. **UI.** Settings → General: *Tray & startup*, *Clipboard* (privacy note), *Global shortcuts*; Playback: *Media keys & system controls* with the "what the system shows" preview; Downloads: the armed when-done strip. Kit only (`SettingSection` / `SettingRow` / `Segmented` / `Switch` / `Button`), translate + opacity transitions (D-54).
9. **i18n** for every string, including tray menu labels.

## Acceptance criteria

- Tray menu matches state within 1 s; *Quit* stops the engine cleanly; reopening from the tray respects the app lock.
- Autostart toggles the OS entry immediately; hidden start shows no window but runs rules.
- When-done never fires while anything is downloading, scanning or filing; Cancel always wins; Android offers Nothing / Quit only.
- Clipboard: off = zero clipboard reads; on = one offer per magnet, nothing stored.
- Shortcuts work with the window hidden; conflicts are shown.
- Media keys control playback state events; incognito never reaches the OS panel.
- `bun run check` and `cargo test` green.

## Tests

- Rust: when-done state machine (queue busy / Safety pending / filing pending / cancel / once reset); clipboard matcher and de-dup; shortcut registration conflict path; media session payload redaction in incognito.
- Frontend: General and Playback sections render from settings; countdown card Cancel; clip offer.

## Verification

```bash
bun run check
cd src-tauri && cargo test
bun run tauri dev   # close the window (tray stays), Pause all from the tray, arm "Sleep" with one small torrent, copy a magnet with the clipboard option on, press Ctrl+Alt+E (default, confirmed in D-57)
```

## Done when

Enten runs from the tray with the menu, autostart, when-done, clipboard offer, shortcuts and the media session working on Windows (and macOS/Linux where available), and STATUS.md says so.
