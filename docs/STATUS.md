# Where the app is (repo status)

**Read from the repo on 12 Dec 2026 (America/Santo_Domingo).** HEAD `d5fcc13` on `chore/fonts-mplus` (12 Dec 2026, 02:30 UTC-4). Update this file whenever a milestone closes; it is the only place that says what exists in code.

The working tree is **dirty** at this update: Settings (Appearance / Safety / General / Sources + `?g=` panes), F36 a11y prefs + CSS, theme MiniApp/swatches, switch rem travel, ModeSwitch rem compact sizes, ⌘K settings groups, palette focus opt-out, and `tools/check-contrast.ts` OLED coverage live in the tree but are not all committed yet. Rust milestones below are unchanged from the prior pass unless noted.

## Milestones (see `AGENTS.md` §9)

| # | Milestone | State | Evidence |
|---|---|---|---|
| 00 | Repo hygiene | **Mostly done** | `rust-toolchain.toml`, `biome.json`, hash router at module scope (`src/App.tsx`), `tauri.conf.json` = `Enten` / `com.enten.app` with a CSP. No CI workflow folder yet (CI is deferred until after the MVP). Local gate: `bun run check` (`typecheck` + contrast). |
| 01 | Storage | **Done** | `src-tauri/src/db/`, migrations `0001_init` … `0006_torrent_scanning` (`0002_safety`, `0005_source_type_wasm`, and `0006_torrent_scanning`, which rebuilds `torrents` to add the `scanning` state), `settings.rs`, `keychain.rs`, `backup.rs` (`.enten-backup`). |
| 02 | Title parser | **Done** | `src-tauri/src/parse/` with anime/manga fixtures. |
| 03 | Sources | **Done, hardened** | `src-tauri/src/sources/`: four adapters (rss, torznab incl. caps, json, html), aggregation + streaming search with cancel, health probes, ETag cache, schema validation (embeds `docs/reference/schema/source-manifest.v1.json`), Ed25519-signed repos with a pinned TOFU key and key rotation, local folder repos with a file watcher, install from a local or remote repo, LAN hops need an explicit allow-list entry. `index.pb` is refused for now. |
| 04 | Torrent engine | **Done (first pass)** | `src-tauri/src/engine/`: librqbit session, queue with one gate shared by add and promotion, pause/resume/remove/reorder/file selection, stats tick that loads only `id` and `state`, F3 intake for magnets, `.torrent` files and a drop folder (debounced, poller off the debounce loop), single-instance hand-off. A finished download stays `scanning` until Safety Check passes; rows left in `scanning` resume on startup on their own task. OS deep-link / file-association registration is still a stub (`sync_os_handlers`). |
| 05 | Safety Check | **Done (backend) + Settings UI** | Backend unchanged: `src-tauri/src/safety/` (`policy`, `scan`, `persist`) + IPC. Frontend: Settings → Safety (`SafetySection`) binds level + scan toggle via RFC7386 `settings.safety` merge. Not built: download-row badges, a user override for strict blocks. Known limits: strict never releases files on macOS, Linux or Android (no content scanner there); the Defender path was only probed non-elevated on Windows, not run end to end on a live torrent. |
| 06 | Theme + shell | **In progress** | **Shell:** `MainAppProvider` layout route keeps the sidebar mounted across Home / Sources / Settings; Splash and Setup sit outside it. Sidebar (248↔76, ModeSwitch, flyouts, session chrome), Ambient calm, soft page transitions, ⌘K (`ShellCommandPalette`: nav, appearance, collapse, lock/incognito, **Settings groups via `settings?g=`**). **Theme:** FOUC/`enten.ui`, `ThemeProvider`, 17 palettes + OLED, mode inks. **Fonts:** Fontsource **M PLUS 1** / **M PLUS 1 Code** + Shippori Mincho (not Inter / JetBrains). **Settings:** sticky group nav + Motion panes — General, Appearance (live MiniApp + palette swatches + F36 dials: text scale / contrast / strong focus / reduce transparency), Sources stub, Safety, placeholders for Downloads / Playback / Reader / About. **F36 slice (shell):** prefs in `uiPrefs.ts` + `app.css`; switch thumb travel is rem-scaled for 85–160 %. **Contrast:** `bun run contrast` / `tools/check-contrast.ts` — 102 AA combos (68 base + 34 OLED). **Splash:** ink / Enten mark idle paintings (not a stub). **Still open:** Setup (F16) is still the pond-only stub; Home is still the koi pond; Search has no route (nav item commented out); M06 unit tests for first-paint mapping; full SR pass is M13. |
| 07+ | Home, Search, Downloads UI, … | **Not started** | — |
| — | Sources page (RC-13) | **Shell only** | `src/components/pages/Sources/`: hero, tabs, start guide, status card, empty state. The only IPC call the frontend makes is `sources_list` (`src/api/Sources/index.ts`). No add, import, remove or install action is wired yet. The placeholder data file has been removed. |

75 Rust tests in total (`#[test]` / `#[tokio::test]`). Last counted run on 10 Dec 2026 at `86e45c2`: **74 passed, 1 ignored, 0 failed**. The ignored test is the manual parser fixture rebaseline in `parse/mod.rs`, not a live network test. How to run everything: `AGENTS.md` §8. Frontend contrast gate: `bun run contrast` (or `bun run check`).

## IPC commands that exist in code

`src-tauri/src/lib.rs` registers 36 commands: `settings_get`, `settings_set`, `backup_export`, `backup_import`, `parse_title`, `repos_list`, `repos_add {url, confirmUnsigned?}`, `repos_remove`, `repos_refresh`, `sources_list`, `sources_add_feed`, `sources_import_manifest {path, mode?}`, `sources_add_local_repo`, `sources_watch_local`, `sources_test`, `sources_install {repoUrl, id}`, `sources_remove`, `sources_set_enabled`, `sources_reorder`, `sources_update_settings`, `search_query`, `search_cancel`, `torrent_inspect`, `torrent_add`, `torrent_list`, `torrent_pause`, `torrent_resume`, `torrent_remove`, `torrent_reorder`, `torrent_set_files`, `intake_list`, `intake_reject`, `intake_confirm`, `safety_evaluate`, `safety_scan`, `safety_events`.

Everything else in `reference/ipc.md` (Sources page F83–F89 commands, Home, Library, …) is **specified, not built**.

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
