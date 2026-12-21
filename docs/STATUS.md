# Where the app is (repo status)

**Updated 16 Dec 2026 (America/Santo_Domingo).** Docs through **v1.16**. Milestone **06c** closed in code (tray, when-done, media session OS half, autostart, clipboard magnets, global shortcuts). F99 player wiring remains M18. Update this file whenever a milestone closes; it is the only place that says what exists in code.

## Milestones (see `AGENTS.md` §9)

| # | Milestone | State | Evidence |
|---|---|---|---|
| 00 | Repo hygiene | **Mostly done** | `rust-toolchain.toml`, `biome.json`, hash router at module scope (`src/App.tsx`), `tauri.conf.json` = `Enten` / `com.enten.app` with a CSP. No CI workflow folder yet (CI is deferred until after the MVP). Local gate: `bun run check` (`typecheck` + contrast). |
| 01 | Storage | **Done** | `src-tauri/src/db/`, migrations `0001_init` … `0006_torrent_scanning` (`0002_safety`, `0005_source_type_wasm`, and `0006_torrent_scanning`, which rebuilds `torrents` to add the `scanning` state), `settings.rs`, `keychain.rs`, `backup.rs` (`.enten-backup`). |
| 02 | Title parser | **Done** | `src-tauri/src/parse/` with anime/manga fixtures. |
| 03 | Sources | **Done, hardened** | `src-tauri/src/sources/`: four adapters (rss, torznab incl. caps, json, html), aggregation + streaming search with cancel, health probes, ETag cache, schema validation (embeds `docs/reference/schema/source-manifest.v1.json`), Ed25519-signed repos with a pinned TOFU key and key rotation, local folder repos with a file watcher, install from a local or remote repo, LAN hops need an explicit allow-list entry. `index.pb` is refused for now. |
| 04 | Torrent engine | **Done (first pass)** | `src-tauri/src/engine/`: librqbit session, queue with one gate shared by add and promotion, pause/resume/remove/reorder/file selection, stats tick that loads only `id` and `state`, F3 intake for magnets, `.torrent` files and a drop folder (debounced, poller off the debounce loop), single-instance hand-off. A finished download stays `scanning` until Safety Check passes; rows left in `scanning` resume on startup on their own task. OS deep-link / file-association registration is still a stub (`sync_os_handlers`). |
| 05 | Safety Check | **Done (backend) + Settings UI** | Backend unchanged: `src-tauri/src/safety/` (`policy`, `scan`, `persist`) + IPC. Frontend: Settings → Safety (`SafetySection`) binds level + scan toggle via RFC7386 `settings.safety` merge. Not built: download-row badges, a user override for strict blocks. Known limits: strict never releases files on macOS, Linux or Android (no content scanner there); the Defender path was only probed non-elevated on Windows, not run end to end on a live torrent. |
| 06 | Theme + shell | **Done** | FOUC/`enten.ui`, `ThemeProvider`, 17 palettes + OLED, mode inks; Fontsource **M PLUS 1** / **M PLUS 1 Code** + Shippori Mincho (D-41). `MainAppProvider` layout route (Home / Sources / Settings / Search and other shell routes); Splash + Setup outside. Sidebar 248↔76, ModeSwitch, flyouts, Ambient, soft page transitions, ⌘K (nav / appearance / collapse / lock / Settings `?g=`). Settings: General, Appearance (MiniApp + swatches + F36 dials), Sources stub, Safety; placeholders for Downloads / Playback / Reader / About. Contrast: `bun run contrast` (102 AA combos). Splash: ink / Enten mark idle paintings. Setup: Welcome + Mode on the repo stepper (no FormStepper, D-41); skip / finish sets `setupDone`. **Closed per docs v1.10+:** remaining Setup steps, lock, and single-user session cleanup are **06b**; desktop tray/autostart is **06c**. **Follow-ups (not blocking close):** remove animated Setup `filter: blur` in 06b (D-59/D-60 then add optional pre-blurred opacity fades later as F112/F113); first-paint unit test; optional `AsciiSharks` rename / `SetupBackground` slot props; brand pack D-47; full SR pass is M13. |
| 06b | Setup 2–9, lock, Settings → Security / Devices (v1.10; single-user since v1.12) | **Done** | `build/06b-setup-lock.md`, RC-16. Setup nine steps (Welcome → Ready) incl. Lock / Sources / Watching & safety / Screens. `lock.rs` + `lock_os.rs`: Argon2id PIN in keychain `enten:lock`, `lock.json` wrong-try pause, idle auto-lock, minimise / WTS session-lock triggers, `secureScreen` capture exclusion + privacy curtain, Forgot PIN panel, **Windows Hello** (`UserConsentVerifier` via `lock_os_verify`; unlock + Forgot). Settings → Security + Devices. Profile chrome removed (D-55). Hide 18+ enforced in Rust (`Source.nsfw` + `security.hide18`). Library IPC returns `locked` while locked (sources / repos / search; torrents keep running). **No migration.** Remaining: macOS Touch ID / sleep stubs. CredUI Windows-password fallback is wired for Forgot / Settings probe when Hello is unavailable or cancelled. Deleting `lock.json` while a PIN remains clears `enten:lock` + tracker tokens (`anilist` / `mal` / `kitsu`) and sets `security.lock` off on next launch. **Checks:** manual (PIN set / unlock / wrong tries / Forgot / Hello / idle / Security UI); existing Rust unit tests still cover lock wait schedule + source search — no new `tools/lock-check.mjs` run required for this close. |
| 06c | Desktop integration (v1.11) | **Done** | `build/06c-desktop-integration.md`. `desktop/` module: **F97** tray + close-to-tray; **F105** `desktop_set_autostart`; **F98** when-done 60s countdown (`when_done_set` / `cancel`, `enten:when-done`); **F106** clipboard magnets (`clipboard_watch`, `enten:clipboard-magnet`); **F107** global shortcuts (`desktop_register_shortcuts`, `enten:shortcut`); **F99** OS media session (`media_session_update` via souvlaki, `enten:media-key`; Settings → Playback media keys; player subscribe/push is M18). Settings → General groups + shell banners. |
| 04b | Engine follow-up: guard, blocklists, proxy, power, disk, seeding (v1.11) | **Done (engine + Settings UI)** | `build/04b-engine-network.md`. Engine: VPN guard loop (`enten:vpn-guard`), peer blocklists (P2P/gz/DAT → librqbit), SOCKS5/HTTP proxy + keychain `enten:proxy` (peers + sources HTTP), power poll (`enten:power`; Windows metered via `GetNetworkConnectivityHint`), disk reserve (`storage.reserveGb`, `enten:disk-guard`, `waiting_space`), seeding after safety pass + F103 (`seedPrivate` reads live info-dict). Settings → **Network** + Downloads sharing/disk. Downloads page shows VPN/disk alerts. Remaining: macOS/Linux metered still stub. |
| 07+ | Home, Search, Downloads UI, … | **Not started** | — |
| — | Sources page (RC-13) | **Shell only** | `src/components/pages/Sources/`: hero, tabs, start guide, status card, empty state. The only IPC call the frontend makes is `sources_list` (`src/api/Sources/index.ts`). No add, import, remove or install action is wired yet. The placeholder data file has been removed. |

Rust lib tests (`#[test]` / `#[tokio::test]`). Last full counted run on 13 Dec 2026 (M04b): **91 passed, 1 ignored, 0 failed**. The ignored test is the manual parser fixture rebaseline in `parse/mod.rs`. M06b lock / Hello / hide18 were **checked manually in the running app** (not a new automated suite). How to run unit tests: `AGENTS.md` §8. Frontend contrast gate: `bun run contrast` (or `bun run check`).

## IPC commands that exist in code

`src-tauri/src/lib.rs` registers **64** commands: prior set plus M06c desktop (`desktop_status`, `desktop_set_autostart`, `desktop_register_shortcuts`, `when_done_set` / `cancel`, `clipboard_watch`, `media_session_update`) and M06b lock commands.

Everything else in `reference/ipc.md` (Sources page F83–F89 UI wiring, Home, Library, M07 net_check / stalled / qb, …) is **specified, not built**.

## v1.12 (RC-16), v1.13 (RC-17), v1.14 (RC-17.1), v1.15 (RC-18) and v1.16 (RC-19) vs the code

Checked in the `dd1dc2f` tree (read-only box copy) on 12 Dec 2026. This table replaces the v1.11 one: the per-profile rows are gone (D-55) and the profile placeholder row says what to delete.

| Item | In code? | Evidence / what the build must do |
|---|---|---|
| **Profile placeholder (D-48, D-55)** | **Removed** | Single-user (D-55): `sessionStore` is lock / notices / schedule only; ProfileSwitcher / ProfileAvatar gone; LockScreen is mark + PIN pad (+ Hello / Forgot). No `profile_id` in the DB. |
| Accessibility (F36, app-wide since D-55) | **Yes** (device-wide) | `src/utils/uiPrefs.ts` keeps F36 dials in `localStorage["enten.ui"].accessibility` and mirrors them with `settings_set {accessibility}`; `ThemeProvider` / the FOUC script apply them before React. Nothing to change: v1.11 asked for a per-profile layer here and v1.12 withdrew it. |
| Download folder, Home, sync (app-wide, D-55) | **Folder yes; Home / sync not yet** | `folders` is device-wide in `settings.rs`; no `home_blocks` rows are read yet (M07); no sync tables are used yet (M11). No `profile_id` is needed anywhere. |
| Settings struct accepts new keys | **Needs code** | `settings.rs` uses `deny_unknown_fields` on the root and on `Downloads`/`Safety`. New `downloads.*` keys (guard, seeding, stalled) need typed fields with `#[serde(default)]`; new top-level `network`, `power`, `desktop` need fields (a `Map<String, Value>` with `#[serde(default)]` like the others is fine at first). Otherwise `settings_set` will reject them. |
| VPN guard F93 | **Yes** | `killSwitch` / `guardAutoResume` / `guardBlockStart` + `net_interfaces` / `net_guard_status` + `enten:vpn-guard`. |
| Blocklists F96 | **Yes** | `network.blocklists` + `blocklist_*` IPC (P2P / gzip / eMule DAT / binary DAT); `blockedSession` from librqbit counters. Safety `blocklistUrls` unchanged. |
| Seeding end F103 | **Yes** | After safety pass → `Seeding` (unless `stopWhenDone`); tick applies `seedAction`; `seedPrivate` skips private info-dict torrents. |
| Proxy F100 | **Yes** | `network.proxy` + `proxy_test` / `proxy_set_password`; peers via librqbit SOCKS5; sources HTTP follows `proxy.sources`. |
| Power F101 | **Yes (Windows)** | `power_*` + battery + metered (`GetNetworkConnectivityHint`). macOS/Linux metered still false. |
| stalled swap F95, qB import F104 | **No** | M07. |
| Disk guard F102 (D-57) | **Yes** | `storage.reserveGb` (default 15, clamped 5–500 step 5), preflight, `disk_status`, `enten:disk-guard`. |
| Connection check F94 (passive, D-56) | **No** | no `net_check_run`; the port step reads the engine's inbound-connection counter, never an outside service. |
| Tray F97, when-done F98, media session F99, autostart F105, clipboard F106, shortcuts F107 | **Yes (OS)** | F97–F99 / F105–F107 wired. F99 player half (subscribe + push) remains M18. |
| Anime4K F108 | **No** | player is M18. |
| Stats road F109, Recap F110 / F111 (v1.13, D-58) | **No** | no Stats screen; only the sidebar entry (`src/components/ui/sidebar/utils/defaultNav.tsx`). `settings.rs` already holds `stats: Map<String, Value>`, so `stats.roadVariant` / `stats.recapAutoplay` are accepted. The data exists in `0001_init.sql` (`history`, `units`, `series`, `library_items`); `stats_road` / `stats_recap` are new commands in M20, no migration. |
| Blur effects F112 (v1.14, D-59) | **No** | `Setup/utils/setup.ts` `SETUP_STEP_VARIANTS` still animates `filter: blur(8px/6px)` on the whole step; no `theme.blurEffects`, no `platform_info` |
| Blur strength F113 (v1.15, D-60) | **Partly** | `Theme.blur_level` exists (`BlurLevel`); Setup Screens step writes it. Full F112/F113 surface (optional pre-blurred fades, `blurEffects` gate) still open. |
| Library redesign F114, franchise grouping F115 (v1.15, D-62) | **No** | `src/components/Library` is not built (M08); `settings.rs` already has `library: Map<String, Value>`. Relation data for F115 comes with F54. |
| Following redesign F116 (v1.15) | **No** | not built (M09–10); `settings.rs` already has `following: Map<String, Value>`. |
| Kaomoji empty states F117 | **No** | no shared empty-state component yet; M PLUS 1 Code is bundled (PR #2), so faces render. |
| Sidebar sub-menus F118 | **Partly** | `sidebar/utils/defaultNav.tsx` has flat items; the collapsed rail already has `RailFlyout` (Library progress rows). Add `children` + the expanded group; state in `enten.ui`. |
| Follow studio / author F119 | **No** | no people table; needs the next new migration (0007 or later; 0001–0006 untouched). |
| F120–F148 (approved backlog, D-63) | **No** | specified only (`polished-features.md` §2.22, `ROADMAP-PHASES.md` §7). |
| Undo toast F170 (D-73b) | **Yes** | `stores/undoStore.ts` (timers live in the store, so a delete still runs after its page is gone; hover/focus pauses; Ctrl+Z; `pagehide` flushes) + `session/parts/Toasts.tsx`. Removes hide at once and run when the toast ends (`removeLater`): torrents, direct downloads, sources (one and bulk), repositories, blocklists. Setting changes on the Downloads page (limits, Gaming mode, idle, Group, Boost, sheet rows) and the switch to Mine after a hand move show "Setting: value" with Undo, one toast per setting. `ui.undoSeconds` 5 / 8 / 15 in Settings → General (Rust keeps `ui` as an untyped map). Drop notices (F171) use the same stack. |
| Downloads small-window layout F82 (download-controls §2) | **Yes** | Below 768 px wide or 640 px tall (`useCompactDownloads`; the app opens at 800 × 600) the hero becomes one bar (`DownloadsBar`): ↓ and ↑ speed in MB/s (↑ with its limit; the sentence already names the download limit), the power sentence, the quarantine count as shield + number, *Pause all* and *Speed & settings* (`HeroActions`, shared with the hero). The settings sheet then starts with a *Speed* group holding the same controls (`DownloadsControls layout="sheet"`, focused on open). Below 1024 px the sheet is the shared bottom sheet, which its long content fills to 92 dvh. Not done: the collapsible groups with value sentences of the spec (each group has a fixed summary instead). |
| Downloads settings sheet F82 (rest of the sheet) | **Yes** | Each group has one sentence on what it is for. New rows, also in Settings: *Speed limit per download* (`downloads.perTransferLimits`; off hides the detail sheet's limit unless one is set), *When it finishes* (`notifications.onDownloadFinished`, default on: a system notification after the Safety Check passes, only while Enten is not the focused window; torrents and direct downloads), *Quarantine & safety* (`safety.level` + open the quarantine folder via `quarantine_folder`), *Connection* (`downloads.port` empty = any, `upnp`, `dht`, `maxPeers` 10–500 → librqbit `peer_limit`, bind adapter, kill switch; port / UPnP / DHT / peers restart the session) and Settings → Network → *Peers & port*. The detail sheet no longer shows a "goes to" folder: finished files stay in `<app_data>/completed` until M08. Not here: `directSources.connectionsPerFile` (direct downloads use one connection per file; split downloads are F64 work), `downloads.incompletePath` (torrents download into quarantine; the folder choice belongs with M08 filing), encryption and sequential-next. |
| F149–F174 (RC-19, D-65…D-74) | **No** | specified (`rc19-screens.md`, `watch-party.md`, `people.md`, `favorites.md`). Settings sections `ui`, `people`, `favorites`, `home` need new typed fields on `Settings` (root is `deny_unknown_fields`); the extra keys in `party`, `player`, `reader`, `library`, `following`, `storage`, `search`, `downloads`, `notifications`, `intake` each need a field with `#[serde(default)]`. Tables come in migration 0007 (draft `schema-v10-rc19-draft.sql`). |

## The v1.9 source decisions vs the code

| Item (DECISIONS D-30 … D-38) | In code? | Evidence |
|---|---|---|
| QuickJS / rquickjs / script sources (old F65) | **No** | no `quickjs`/`rquickjs` anywhere; not in `Cargo.toml` |
| JS host resolvers (old F66) | **No** | — |
| DDL / direct downloads (F64) | **No** | no `ddl` kind, no HTTP transfer queue |
| WASM runtime (wasmtime) | **No** | not in `Cargo.toml`; `wasm` manifests are refused as unsupported until Milestone 17 |
| Manifest type `extension` → `wasm` | **Yes (renamed)** | `migrations/0005_source_type_wasm.sql` rewrites existing rows; `sources/types.rs` and `sources/persist.rs` still read `extension` as a legacy alias; `sources/manifest.rs` refuses both names; `src/api/Sources/index.ts` union is `"wasm"` |
| `.enten` package, `SIGNATURE`, install from file / drag-and-drop | **No** | only `sources_import_manifest {path}` (a bare JSON manifest by path) |
| Signed repos with pinned key | **Yes** (unchanged by v1.9) | `sources/repo.rs` (ed25519, TOFU, `nextPublicKey`) |
| Sources page F83–F89 behaviour | **No** (UI shell only) | no health/preview/order UI; only `sources_list` is called from the frontend |

The `extension` → `wasm` rename is in code. The WASM runtime itself is still Milestone 17.

## v1.10 (RC-14) vs the code

| Item (DECISIONS D-40 … D-47) | In code? | Evidence |
|---|---|---|
| Setup without FormStepper (D-41) | **Yes** | `pages/Setup/index.tsx`, `parts/SetupStepShell.tsx`; no `react-hook-form` in `package.json` |
| Seven-step Setup with a Lock step (D-42, D-55, F90) | **Yes** (9 steps) | `SETUP_STEP_COUNT = 9`; steps Welcome → Mode → Folders → Look → Lock → Sources → Watching & safety → Screens → Ready |
| Security / Devices settings (D-55, F92) | **Yes** | Settings → Security (`SecuritySection`) + Devices (`DevicesSection`); groups include general, appearance, sources, downloads, network, safety, security, devices, playback, reader, about |
| Lock: PIN, triggers, pause, curtain, forgot, Hello (D-44 as amended by D-55) | **Yes** | `lock.rs` / `lock_os.rs` + `lock_*` IPC; Argon2id; curtain; Forgot panel; Windows Hello unlock / Forgot via `UserConsentVerifier` |
| 18+ chain (D-45) | **Yes** (sources / search) | `Settings::hide18`, `Source.nsfw`, `source_visible`; list + search filter. Title-level AniList `isAdult` still needs library / Home (later milestones) |
| No blur in transitions (D-46, superseded by D-59 in v1.14) | **Partly** | `Setup/utils/setup.ts` `SETUP_STEP_VARIANTS` uses `filter: blur(8px/6px)` |
| Icon v7.1, M PLUS fonts (D-47) | **Fonts yes, icon no** | Fontsource M PLUS in `package.json`; icon files are v7.0 |
| Migration 0007 | **Not needed for profiles or the lock** (D-55) | last is `0006_torrent_scanning.sql`; the next migration is whatever the next feature needs |

