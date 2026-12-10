# Where the app is (repo status)

**Read from the repo on 9 Dec 2026 (America/Santo_Domingo), read-only.** HEAD `55cd5e6` (9 Dec 2026, 18:50 UTC-4), 46 commits after `a859ba1` (the last commit earlier docs were checked against). Update this file whenever a milestone closes; it is the only place that says what exists in code.

The newest commit, `55cd5e6`, only restyles 4 UI files (Sources `EmptyState`, sidebar `ProfileAvatar`, `SidebarHeader`, `entrance.ts`); the code findings below were read at `0d725f8` and still hold. The working tree was clean apart from this docs update.

## Milestones (see `AGENTS.md` §9)

| # | Milestone | State | Evidence |
|---|---|---|---|
| 00 | Repo hygiene | **Mostly done** | `rust-toolchain.toml`, `biome.json`, hash router at module scope (`src/App.tsx`), `tauri.conf.json` = `Enten` / `com.enten.app` with a CSP. No CI workflow folder yet (CI is deferred until after the MVP). |
| 01 | Storage | **Done** | `src-tauri/src/db/`, migrations `0001_init` … `0004_mvp_additions`, `settings.rs`, `keychain.rs`, `backup.rs` (`.enten-backup`). |
| 02 | Title parser | **Done** | `src-tauri/src/parse/` with anime/manga fixtures. |
| 03 | Sources | **Done, hardened** | `src-tauri/src/sources/`: four adapters (rss, torznab incl. caps, json, html), aggregation + streaming search with cancel, health probes, ETag cache, schema validation (embeds `docs/reference/schema/source-manifest.v1.json`), Ed25519-signed repos with a pinned TOFU key and key rotation, local folder repos with a file watcher, install from a local or remote repo, LAN hops need an explicit allow-list entry. `index.pb` is refused for now. |
| 04 | Torrent engine | **Done (first pass)** | `src-tauri/src/engine/`: librqbit session, queue, pause/resume/remove/reorder/file selection, F3 intake for magnets, `.torrent` files and a drop folder; single-instance hand-off. |
| 05 | Safety Check | **Not started** | `engine/mod.rs` and `engine/intake.rs` leave a marked seam where `safety_evaluate` hooks in. |
| 06 | Theme + shell | **In progress** | Sidebar with flyouts and session chrome, ⌘K command palette, IntlProvider with `locales/en.json` + `es.json`, fonts (Inter, Shippori Mincho), Switch / Segmented / Button / Tooltip primitives, koi pond component. Home shows only the koi pond; Setup, Splash, Search and Settings pages are stubs. |
| 07+ | Home, Search, Downloads UI, … | **Not started** | — |
| — | Sources page (RC-13) | **Shell only** | `src/components/pages/Sources/`: hero, tabs, start guide, status card, empty state; counts come from `utils/sourcesPlaceholders.ts`. `src/api/Sources/index.ts` calls `sources_list`. |

59 Rust tests at HEAD (`#[test]` / `#[tokio::test]`): `cargo test` on 9 Dec 2026 with the v1.9 docs in place gave **58 passed, 1 ignored** (the optional live Nyaa test), 0 failed. How to run everything: `AGENTS.md` §8.

## IPC commands that exist in code

`src-tauri/src/lib.rs` registers: `settings_get`, `settings_set`, `backup_export`, `backup_import`, `parse_title`, `repos_list`, `repos_add {url, confirmUnsigned?}`, `repos_remove`, `repos_refresh`, `sources_list`, `sources_add_feed`, `sources_import_manifest {path, mode?}`, `sources_add_local_repo`, `sources_watch_local`, `sources_test`, `sources_install {repoUrl, id}`, `sources_remove`, `sources_set_enabled`, `sources_reorder`, `sources_update_settings`, `search_query`, `search_cancel`, `torrent_inspect`, `torrent_add`, `torrent_list`, `torrent_pause`, `torrent_resume`, `torrent_remove`, `torrent_reorder`, `torrent_set_files`, `intake_list`, `intake_reject`, `intake_confirm`.

Everything else in `reference/ipc.md` (Sources page F83–F89 commands, Safety, Home, Library, …) is **specified, not built**.

## The v1.9 source decisions vs the code

| Item (DECISIONS D-30 … D-38) | In code? | Evidence |
|---|---|---|
| QuickJS / rquickjs / script sources (old F65) | **No** | no `quickjs`/`rquickjs` anywhere; not in `Cargo.toml` |
| JS host resolvers (old F66) | **No** | — |
| DDL / direct downloads (F64) | **No** | no `ddl` kind, no HTTP transfer queue |
| WASM runtime (wasmtime) | **No** | not in `Cargo.toml` |
| Manifest type `extension` | **Yes — must be renamed to `wasm`** | `sources/types.rs` `SourceType::Extension`; `sources/manifest.rs` rejects it ("not supported yet (Milestone 17)"); `sources/adapters.rs`; `sources/persist.rs` maps `"extension"`; `migrations/0001_init.sql` `CHECK (type IN (…,'extension'))`; `src/api/Sources/index.ts` type union |
| `.enten` package, `SIGNATURE`, install from file / drag-and-drop | **No** | only `sources_import_manifest {path}` (a bare JSON manifest by path) |
| Signed repos with pinned key | **Yes** (unchanged by v1.9) | `sources/repo.rs` (ed25519, TOFU, `nextPublicKey`) |
| Sources page F83–F89 behaviour | **No** (UI shell only) | placeholders, no health/preview/order commands |

The rename is the only code change v1.9 asks for now; steps and checks are in `CHANGELOG.md` → v1.9 → *Code follow-up*.
