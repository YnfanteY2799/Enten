# Where the app is (repo status)

**Read from the repo on 12 Dec 2026 (America/Santo_Domingo), read-only, for docs v1.10; re-checked at the same commit for docs v1.11, v1.12, v1.13, v1.14, v1.15 and v1.16 (13 Dec 2026; no new commits read).** HEAD `dd1dc2f` (merge of PR #2 `chore/fonts-mplus`, 12 Dec 2026, 03:57 UTC-4). Update this file whenever a milestone closes; it is the only place that says what exists in code.

The tree was read from a clean copy of `dd1dc2f`. Seven backend fix commits landed after it (`6f6bc13` … `84049a4`, 04:28–04:29 UTC-4: engine file rows, health-loop first tick, backup WAL and 512 MiB guard, failed scans stay quarantined, refuse adds when settings can't be read, strict blocks survive file picks); they touch `backup.rs`, `engine/`, `sources/mod.rs` only, add no migration, and don't change anything below.

## Milestones (see `AGENTS.md` §9)

| # | Milestone | State | Evidence |
|---|---|---|---|
| 00 | Repo hygiene | **Mostly done** | `rust-toolchain.toml`, `biome.json`, hash router at module scope (`src/App.tsx`), `tauri.conf.json` = `Enten` / `com.enten.app` with a CSP. No CI workflow folder yet (CI is deferred until after the MVP). Local gate: `bun run check` (`typecheck` + contrast). |
| 01 | Storage | **Done** | `src-tauri/src/db/`, migrations `0001_init` … `0006_torrent_scanning` (`0002_safety`, `0005_source_type_wasm`, and `0006_torrent_scanning`, which rebuilds `torrents` to add the `scanning` state), `settings.rs`, `keychain.rs`, `backup.rs` (`.enten-backup`). |
| 02 | Title parser | **Done** | `src-tauri/src/parse/` with anime/manga fixtures. |
| 03 | Sources | **Done, hardened** | `src-tauri/src/sources/`: four adapters (rss, torznab incl. caps, json, html), aggregation + streaming search with cancel, health probes, ETag cache, schema validation (embeds `docs/reference/schema/source-manifest.v1.json`), Ed25519-signed repos with a pinned TOFU key and key rotation, local folder repos with a file watcher, install from a local or remote repo, LAN hops need an explicit allow-list entry. `index.pb` is refused for now. |
| 04 | Torrent engine | **Done (first pass)** | `src-tauri/src/engine/`: librqbit session, queue with one gate shared by add and promotion, pause/resume/remove/reorder/file selection, stats tick that loads only `id` and `state`, F3 intake for magnets, `.torrent` files and a drop folder (debounced, poller off the debounce loop), single-instance hand-off. A finished download stays `scanning` until Safety Check passes; rows left in `scanning` resume on startup on their own task. OS deep-link / file-association registration is still a stub (`sync_os_handlers`). |
| 05 | Safety Check | **Done (backend) + Settings UI** | Backend unchanged: `src-tauri/src/safety/` (`policy`, `scan`, `persist`) + IPC. Frontend: Settings → Safety (`SafetySection`) binds level + scan toggle via RFC7386 `settings.safety` merge. Not built: download-row badges, a user override for strict blocks. Known limits: strict never releases files on macOS, Linux or Android (no content scanner there); the Defender path was only probed non-elevated on Windows, not run end to end on a live torrent. |
| 06 | Theme + shell | **In progress** | **Shell:** `MainAppProvider` layout route keeps the sidebar mounted across Home / Sources / Settings; Splash and Setup sit outside it. Sidebar (248↔76, ModeSwitch, flyouts, session chrome), Ambient calm, soft page transitions, ⌘K (`ShellCommandPalette`: nav, appearance, collapse, lock/incognito, **Settings groups via `settings?g=`**). **Theme:** FOUC/`enten.ui`, `ThemeProvider`, 17 palettes + OLED, mode inks. **Fonts:** Fontsource **M PLUS 1** / **M PLUS 1 Code** + Shippori Mincho (not Inter / JetBrains). **Settings:** sticky group nav + Motion panes — General, Appearance (live MiniApp + palette swatches + F36 dials: text scale / contrast / strong focus / reduce transparency), Sources stub, Safety, placeholders for Downloads / Playback / Reader / About. **F36 slice (shell):** prefs in `uiPrefs.ts` + `app.css`; switch thumb travel is rem-scaled for 85–160 %. **Contrast:** `bun run contrast` / `tools/check-contrast.ts` — 102 AA combos (68 base + 34 OLED). **Splash:** ink / Enten mark idle paintings (not a stub). **Setup (F16):** steps 0 Welcome (EN/ES `Segmented`, restore / import callouts) and 1 Mode are built on the repo's own light pattern (`AnimatePresence` + `SetupStepShell` + `SetupProgress`, no FormStepper, D-41); `SETUP_STEP_COUNT = 6`; steps 2–5 are stubs; step variants still use `filter: blur` (D-46). **Session chrome:** `LockScreen`, `PinPad`, `ProfileSwitcher`, `ProfileAvatar`, notifications and incognito read the in-memory placeholder `stores/sessionStore.ts` (`PLACEHOLDER_PIN = "1234"`, three fake profiles). No lock or profile settings, no profile screen, *Manage profiles* has no route. **Brand:** `EntenIcon` v7.0 and the older Tauri icons; `public/` has only `tauri.svg` / `vite.svg` (v7.1 pack: D-47). **Still open:** Setup steps 2–6 and profiles/lock are now **Milestone 06b**; Home is still the koi pond; Search has no route (nav item commented out); M06 unit tests for first-paint mapping; full SR pass is M13. |
| 06b | Setup 2–6, lock, Settings → Security / Devices (v1.10; single-user since v1.12) | **Not started** | Specified in `build/06b-setup-lock.md`; design `design/rc-16/` (RC-14 and RC-15 superseded for profiles). **No migration** (D-55): the lock lives in `lock.json` + the keychain. Includes removing the profile placeholder from the repo (see "vs the code"). |
| 06c | Desktop integration (v1.11) | **Not started** | `build/06c-desktop-integration.md`. No tray, autostart, global-shortcut or clipboard plugin in `Cargo.toml` / `package.json`. |
| 04b | Engine follow-up: guard, blocklists, proxy, power, disk, seeding (v1.11) | **Not started** | `build/04b-engine-network.md`. Settings already has `downloads.bindInterface`, `seedRatio`, `seedHours`, but the engine reads none of them yet (they appear only in `settings.rs`). |
| 07+ | Home, Search, Downloads UI, … | **Not started** | — |
| — | Sources page (RC-13) | **Shell only** | `src/components/pages/Sources/`: hero, tabs, start guide, status card, empty state. The only IPC call the frontend makes is `sources_list` (`src/api/Sources/index.ts`). No add, import, remove or install action is wired yet. The placeholder data file has been removed. |

75 Rust tests in total (`#[test]` / `#[tokio::test]`). Last counted run on 10 Dec 2026 at `86e45c2`: **74 passed, 1 ignored, 0 failed**. The ignored test is the manual parser fixture rebaseline in `parse/mod.rs`, not a live network test. How to run everything: `AGENTS.md` §8. Frontend contrast gate: `bun run contrast` (or `bun run check`).

## IPC commands that exist in code

`src-tauri/src/lib.rs` registers 36 commands: `settings_get`, `settings_set`, `backup_export`, `backup_import`, `parse_title`, `repos_list`, `repos_add {url, confirmUnsigned?}`, `repos_remove`, `repos_refresh`, `sources_list`, `sources_add_feed`, `sources_import_manifest {path, mode?}`, `sources_add_local_repo`, `sources_watch_local`, `sources_test`, `sources_install {repoUrl, id}`, `sources_remove`, `sources_set_enabled`, `sources_reorder`, `sources_update_settings`, `search_query`, `search_cancel`, `torrent_inspect`, `torrent_add`, `torrent_list`, `torrent_pause`, `torrent_resume`, `torrent_remove`, `torrent_reorder`, `torrent_set_files`, `intake_list`, `intake_reject`, `intake_confirm`, `safety_evaluate`, `safety_scan`, `safety_events`.

Everything else in `reference/ipc.md` (Sources page F83–F89 commands, Home, Library, …) is **specified, not built**.

## v1.12 (RC-16), v1.13 (RC-17), v1.14 (RC-17.1), v1.15 (RC-18) and v1.16 (RC-19) vs the code

Checked in the `dd1dc2f` tree (read-only box copy) on 12 Dec 2026. This table replaces the v1.11 one: the per-profile rows are gone (D-55) and the profile placeholder row says what to delete.

| Item | In code? | Evidence / what the build must do |
|---|---|---|
| **Profile placeholder (D-48, D-55)** | **Placeholder only; to be removed** | `src/stores/sessionStore.ts` carries fake `profiles` + `activeProfileId` (including `{ id: "kids", …, kids: true }`), `sidebar/utils/utils.ts` a `SidebarProfile` type (with `kids?: boolean`), `session/parts/ProfileSwitcher.tsx` and `ProfileAvatar.tsx` draw them, `SidebarFooter.tsx` renders `<ProfileSwitcher>` and `LockScreen.tsx` shows an avatar and "Welcome back, name". **Enten is single-user (D-55): `sessionStore` becomes a plain lock session `{ locked }`, the two profile components and the type are deleted, the lock screen shows only the mark and the pad.** No DB column exists. |
| Accessibility (F36, app-wide since D-55) | **Yes** (device-wide) | `src/utils/uiPrefs.ts` keeps F36 dials in `localStorage["enten.ui"].accessibility` and mirrors them with `settings_set {accessibility}`; `ThemeProvider` / the FOUC script apply them before React. Nothing to change: v1.11 asked for a per-profile layer here and v1.12 withdrew it. |
| Download folder, Home, sync (app-wide, D-55) | **Folder yes; Home / sync not yet** | `folders` is device-wide in `settings.rs`; no `home_blocks` rows are read yet (M07); no sync tables are used yet (M11). No `profile_id` is needed anywhere. |
| Settings struct accepts new keys | **Needs code** | `settings.rs` uses `deny_unknown_fields` on the root and on `Downloads`/`Safety`. New `downloads.*` keys (guard, seeding, stalled) need typed fields with `#[serde(default)]`; new top-level `network`, `power`, `desktop` need fields (a `Map<String, Value>` with `#[serde(default)]` like the others is fine at first). Otherwise `settings_set` will reject them. |
| VPN guard F93 | **Partly** | `downloads.bindInterface` exists in the struct, not used by the engine; no guard loop, no `killSwitch` field. |
| Blocklists F96 | **No** | `safety.blocklistUrls` exists but is the Safety Check's file-name rule list, not a peer IP list; keep it as is. Peer lists are the new `network.blocklists` object. |
| Seeding end F103 | **Partly** | `downloads.seedRatio` / `seedHours` exist; nothing stops seeding yet. |
| Proxy F100, power F101, stalled swap F95, qB import F104 | **No** | no `proxy`, `socks`, `metered`, `battery`, `qbittorrent` anywhere. |
| Disk guard F102 (D-57) | **No** | `settings.rs` has no `storage.reserveGb` / `preflight`; add `reserveGb` (default 15, 5–500, step 5) with the rest of `storage`, and expose it in Settings → Downloads → Disk guard. |
| Connection check F94 (passive, D-56) | **No** | no `net_check_run`; the port step reads the engine's inbound-connection counter, never an outside service. |
| Tray F97, when-done F98, media session F99, autostart F105, clipboard F106, shortcuts F107 | **No** | no plugins or code (`tray` only appears as an icon / nav word). |
| Anime4K F108 | **No** | player is M18. |
| Stats road F109, Recap F110 / F111 (v1.13, D-58) | **No** | no Stats screen; only the sidebar entry (`src/components/ui/sidebar/utils/defaultNav.tsx`). `settings.rs` already holds `stats: Map<String, Value>`, so `stats.roadVariant` / `stats.recapAutoplay` are accepted. The data exists in `0001_init.sql` (`history`, `units`, `series`, `library_items`); `stats_road` / `stats_recap` are new commands in M20, no migration. |
| Blur effects F112 (v1.14, D-59) | **No** | `Setup/utils/setup.ts` `SETUP_STEP_VARIANTS` still animates `filter: blur(8px/6px)` on the whole step; no `theme.blurEffects`, no `platform_info` |
| Blur strength F113 (v1.15, D-60) | **No** | `Theme` in `settings.rs` has no `blur_level` (nor `blur_effects`); add both with `#[serde(default)]` (enum `BlurLevel { Small, Medium, #[default] High }`, lowercase). |
| Library redesign F114, franchise grouping F115 (v1.15, D-62) | **No** | `src/components/Library` is not built (M08); no `library` key in `settings.rs` (root is `deny_unknown_fields`: add `#[serde(default)] library: Map<String, Value>`). Relation data for F115 comes with F54. |
| Following redesign F116 (v1.15) | **No** | not built (M09–10); add `#[serde(default)] following: Map<String, Value>`. |
| Kaomoji empty states F117 | **No** | no shared empty-state component yet; M PLUS 1 Code is bundled (PR #2), so faces render. |
| Sidebar sub-menus F118 | **Partly** | `sidebar/utils/defaultNav.tsx` has flat items; the collapsed rail already has `RailFlyout` (Library progress rows). Add `children` + the expanded group; state in `enten.ui`. |
| Follow studio / author F119 | **No** | no people table; needs the next new migration (0007 or later; 0001–0006 untouched). |
| F120–F148 (approved backlog, D-63) | **No** | specified only (`polished-features.md` §2.22, `ROADMAP-PHASES.md` §7). |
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
| Seven-step Setup with a Lock step (D-42, D-55, F90) | **No** (2 of 6 steps) | `utils/setup.ts` `SETUP_STEP_COUNT = 6`; `steps/` has Welcome and Mode only |
| Security / Devices settings (D-55, F92) | **No** | `Settings/utils/index.ts` groups: general, appearance, sources, downloads, safety, playback, reader, about (Security, Devices and Network are added by 06b / 04b / 06c: 11 groups, D-50 confirmed) |
| Lock: PIN, triggers, pause, curtain, forgot (D-44 as amended by D-55) | **No** (placeholder lock screen) | `stores/sessionStore.ts`; no `lock_*` command; no `argon2` in `Cargo.toml` (`keyring = "4"` is there) |
| 18+ chain (D-45) | **No** | — |
| No blur in transitions (D-46, superseded by D-59 in v1.14) | **Partly** | `Setup/utils/setup.ts` `SETUP_STEP_VARIANTS` uses `filter: blur(8px/6px)` |
| Icon v7.1, M PLUS fonts (D-47) | **Fonts yes, icon no** | Fontsource M PLUS in `package.json`; icon files are v7.0 |
| Migration 0007 | **Not needed for profiles or the lock** (D-55) | last is `0006_torrent_scanning.sql`; the next migration is whatever the next feature needs |

