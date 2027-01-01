# AGENTS.md — build Enten

You are implementing **Enten** in the existing repo:

`C:\Users\yasse\Documents\Projects\LISS\Enten`

This file is the entry point. Read it once per session, then [`STATUS.md`](STATUS.md) (what is built), then only the current milestone in `docs/build/`. Obey `docs/reference/` when a milestone and a human doc disagree, and [`DECISIONS.md`](DECISIONS.md) over both.

The repo already has Milestones 00–08 (incl. 04b, 06b, 06c), 10 (reader), 19 (built-in player for Windows), and F121 Safety Check working (`STATUS.md`). **Milestone 09 (rewritten in v1.52 with pluggable trackers)** is next. Build on it; do not throw it away. Follow the milestone order from where `STATUS.md` says you are.

---

## 1. Product goal

Enten is a local-first Tauri 2 app that finds, downloads, files and opens anime and manga from user-added torrent sources. Success for the MVP: a new user follows one anime and one manga in under two minutes, and the next release downloads, is safety-checked, filed, and ready to play or read with no extra clicks.

Canonical design: **RC-19** (`design/rc-19/enten-rc19.html`; F1–F174 except the withdrawn F63 and F91; RC-19 adds People, Journal, Watch Party, the unified player, reader parity, the Design switcher, Favorites, two setup steps, daily touches, card styles and Settings search, contract `docs/reference/rc19-screens.md`; RC-18 is reachable inside RC-19 through the Design switcher; F1–F119 except the withdrawn F63 and F91: RC-18 redesigns Library, Following and the sidebar and adds kaomoji empty states and blur strength, contract `docs/reference/library-following.md`; RC-17.1 / RC-17 design files in `design/rc-17.1/` and `design/rc-17/`, RC-16 / RC-15 / RC-14 for kit notes) and, for screens neither changed, **RC-13** (`design/rc-13/` in the docs zip — designs are not copied into the repo; ask the owner for the zip if you need the prototype). Its README has a coverage table for F1–F89. For a screen RC-13 did not change, the newest RC that did is equivalent (RC-12 Downloads controls, RC-11 Search/lock/profiles/music, RC-10 Following/Library/Downloads, RC-09 History/For you/Setup, RC-08 Stats/Calendar, RC-07/06/05 everything else). Any build doc that says "match RC-0x" means "match RC-13" (as a design base, not pixel-perfect: the repo's own look wins, D-57). Contracts: `docs/reference/`. Sources and extensions: `docs/reference/sources.md` + `docs/reference/enten-package.md`. Mihon compatibility (F34): `docs/reference/mihon-compat.md`.

---

## 2. Non-negotiables

MUST:

1. **Modes are never mixed.** Every query, list, folder, rule, download queue and screen is scoped to the current mode (`anime` | `manga`). No mixed "all media" views.
2. **Mode switch.** Persist `mode`. Set `data-mode` on `<html>`. Re-ink `--primary`. Swap all content. Respect `prefers-reduced-motion`.
3. **No built-in sources.** The shipped app contains zero manifests, zero repo URLs, and no Nyaa. The first-class MVP path is **local import** (a manifest file or a local folder repo, plus dev hot reload). A pasted RSS/Torznab URL also works. Remote signed repos are supported architecture, not a requirement. Do not publish, bundle, or document a public Nyaa repo. Test with fixtures, a local file, a user-pasted feed, or a local Jackett/Prowlarr.
4. **Local-first. No Enten server.** No accounts, no telemetry, no cloud backup, no official catalogue, no analytics that leave the device.
5. **Secrets stay in the OS keychain.** Never write tokens or API keys to SQLite, `settings.json`, logs, or crash reports. Store only a `secret_ref`.
6. **Design-first.** Match RC-13 (same look as RC-03.1 / RC-04). Use the owner's LISS animated components (copy them into the repo if needed). Do not change LISS component behaviour.
7. **Motion is `motion/react` only.** MUST NOT add or import `tw-animate-css`.
8. **Theme tokens** came from `docs/reference/globals.css` at the start, and live in **`src/css/app.css`** now (imported as `@/css/app.css`). That file is ahead of the reference (24 palettes): edit it, never copy the reference over it.
9. **Accessibility.** All 144 combinations (24 palettes × 2 bases × 2 modes, plus OLED on every dark one) MUST pass WCAG AA: `bun run contrast`. Honour `prefers-reduced-motion` (instant sidebar, no bloom, no ambient drift, no `--primary` fade).
10. **IP rules.** No official service logos (Nyaa, MAL, AniList, Kitsu, etc.). No copyrighted character art in the product UI; the characters strip uses initials + a silhouette. Mock data only in tests and screenshots you generate.
11. **Safety is core (F31).** Extensions MUST NOT scan or touch downloaded files. The Safety Check runs for every source.
12. **Do not invent APIs** for Windows Defender, AMSI, Gatekeeper, ClamAV, or Play Protect. Use only what `docs/reference/safety.md` specifies.
13. **MVP scope is F1–F36 (docs v1.0).** F37–F63 and the polished extensions to F7, F8, F10, F14, F25, F27, F28, F29 are specified in `docs/reference/polished-features.md` but are **not scheduled**: do not implement, stub or add dependencies for them (libmpv, iroh, ffmpeg, upscaling models, ntfy clients) during the MVP milestones. **Except** what a milestone's build doc lists as **In** (for M08: D-77). The only v1.0 additions inside the MVP are open-in-Enten + the drop folder (F3), F35 and the F36 slice; the only schema for them is `docs/reference/schema-v4-mvp-additions.sql` (migration 0004).
14. **Optional third-party calls** (AniSkip, trace.moe, SauceNAO, ntfy, iroh relays, trailer embeds, model downloads) must be listed in the network ledger (`polished-features.md` §3), **off or click-to-confirm by default**, and silent for incognito series. No new Enten-run service, ever.

---

## 3. Current repo — start from this state

**Read [`STATUS.md`](STATUS.md) before you plan anything**: it lists, per milestone, what exists in code and what does not. In short (30 Dec 2026): Milestones 00–08 are closed, with 04b, 06b and 06c, and **09 (rules and scheduling) is next**. Following, Calendar, History and Stats are empty pages until their milestones.

Traps:

- **Rust embeds files from `docs/`** (`include_str!`): `docs/reference/schema/source-manifest.v1.json` (`sources/manifest.rs`), and in tests `docs/reference/schema/examples/community.nyaa-si.json` and `docs/reference/settings.schema.json`. Moving or changing them changes the build. Keep schema edits backward-compatible and run `cargo test` after touching them.
- **Never edit a migration that shipped** (0001–0050): they are checksummed and applied in real databases. Add the next number.
- **A running `tauri dev` rebuilds on every save in `src-tauri` and runs on the real database and the real library.** Work on filing, migrations or deletion in a copy of the tree with its own `CARGO_TARGET_DIR`, and bring it over once its tests pass.
- **Never redirect a page from its own address.** During a page transition the page that is leaving renders with the next address. Use a router `loader` (see `toHome` in `src/components/pages/index.tsx`).

---

## 4. Stack and dependencies

Package manager: **Bun** (`bun.lock` is already in the repo). MUST use `bun`, not npm, for frontend scripts.

`package.json` and `src-tauri/Cargo.toml` say what is installed. The lists below are the original plan.

### MUST add (frontend)

- `zustand`
- `@tanstack/react-query` v5
- `@base-ui/react`
- `@phosphor-icons/react`
- `class-variance-authority`
- `clsx` and `tailwind-merge` (for `cn`)
- ~~`react-hook-form` (LISS FormStepper)~~ not used: Setup uses the repo's own light step pattern (D-41, v1.10); the repo has no `react-hook-form`
- ~~`@dnd-kit/*`~~ not used: drag to reorder is the repo's own (`src/utils/hooks/useDropOrder.ts`)
- `@formatjs/intl` (ICU MessageFormat; F23)

### MUST add (Tauri / Rust)

- `rust-toolchain.toml` with `channel = "1.90"` (or newer stable if 1.90 is unavailable, but MUST be ≥ 1.90)
- `sqlx` with `runtime-tokio`, `sqlite`, `migrate`, `macros` (SQLite is bundled, no TLS needed)
- `tokio` (full)
- `thiserror`, `tracing`, `tracing-subscriber`
- `reqwest` (rustls)
- `keyring` (OS keychain). Stronghold only as a documented fallback where no keychain exists.
- `librqbit` (torrent engine) in Milestone 04
- `serde` / `serde_json` (already present)
- `jsonschema` or a dedicated validator for manifests
- `scraper` (HTML adapter)
- `regex`, `once_cell` or `std::sync::LazyLock`
- `sha2`, `ed25519-dalek`, `hex`
- `zip` (backups)
- `xxhash-rust` or equivalent for the file fast-hash
- Tauri plugins as needed, using official crate names only: `tauri-plugin-notification` and `tauri-plugin-opener` are already present. Add `tauri-plugin-dialog`, `tauri-plugin-fs`, `tauri-plugin-updater`, `tauri-plugin-process` when the milestone that needs them starts. MUST NOT invent a `tauri-plugin-keyring` if it is not an official plugin — use the `keyring` crate.

### MUST remove

- `react-query` (the v3 package)
- `@loadable/component` and `@types/loadable__component`
- Any `tw-animate-css` import if it appears

Use `React.lazy` + `Suspense` for page code-splitting. Do not add a second router library.

---

## 5. Repo layout

```
index.html                     first paint: theme before React
locales/en.json, es.json       every string, in both
src/
  App.tsx                      providers and the hash router, at module scope
  css/app.css                  theme tokens, 24 palettes
  api/<Area>/index.ts          commands, DTO types and query options, one folder per area
  components/
    pages/index.tsx            the routes and the navigation (APP_NAV)
    pages/<Page>/              index.tsx + parts/ + utils/ (Setup has steps/)
    providers/                 MainAppProvider (the shell), ThemeProvider
    session/                   lock screen, notifications, toasts
    ui/                        shared pieces; ui/animated and ui/primitives are LISS components
  stores/                      zustand
  types/
  utils/                       consts, functions, hooks, i18n, sound, uiPrefs.ts
src-tauri/
  migrations/                  0001 … 0050 (new migrations start at 0051)
  src/
    lib.rs                     app builder, plugins, command registration
    commands.rs                thin wrappers; business logic stays out of this file
    db/ parse/ sources/ engine/ safety/ home/ series/ desktop/
    settings.rs keychain.rs lock.rs lock_os.rs backup.rs …
tools/                         check-contrast.ts
```

Frontend MUST import Rust work only through `@tauri-apps/api` (`invoke`, `listen`) using the names in `docs/reference/ipc.md`. MUST NOT open SQLite from TypeScript.

---

## 6. Coding conventions

- **Rust:** no `unwrap()` in library code; return `Result<T, Error>`. `sqlx::query` / `query_as` (runtime-checked; no `.sqlx/` cache and no build-time database). One DB writer task. Modules stay small and named as above.
- **Soft-delete revive / sync_queue replace:** `library_items`, `follow_rules`, `repos`, `sources`, and `sync_queue` use `BEFORE INSERT` triggers that `UPDATE` the existing row and `RAISE(IGNORE)`. The insert itself never happens, so `INSERT … RETURNING` returns no row and `rows_affected` is 0. After those inserts, read the row by its natural key (`series_id`, `url`, `id`, or `(service, series_id, field)`). Do not trust `RETURNING` on those tables.
- **DB writes:** never await another `Db::write` from inside a write job, including across `tokio::spawn`. Same-task re-entry is rejected; a spawned child that the job awaits deadlocks the writer.
- **TypeScript:** strict mode. Shared DTO types in `src/types/` MUST match the Rust serde structs (same field names, `camelCase` on the wire via `#[serde(rename_all = "camelCase")]`).
- **IPC names** are the strings in `docs/reference/ipc.md`. MUST NOT invent parallel names. Add a new command only if a milestone says so, and update `ipc.md` in the same change.
- **Router:** `createHashRouter` at **module scope** in `src/App.tsx`; the routes are in `src/components/pages/index.tsx`. App routes are PascalCase: `#/` is Home (`#/Home` and `#/Discover` lead there), `#/Home/Sections`, `#/Search`, `#/Library`, `#/Downloads`, `#/Following`, `#/Sources`, `#/Sync`, `#/Series/:id`, `#/Read/:id`, `#/Settings`, `#/Setup`, `#/Splash`, `#/History`. The RC-03 HTML prototype keeps its own lowercase hashes, so deep links into the prototype stay lowercase.
- **Prefs / FOUC contract.** Authoritative copy of user prefs is `settings.json` (Rust). For first paint, also mirror `{ base, palette, mode, sidebar }` to `localStorage` key **`enten.ui`**. The inline script in `index.html` MUST:
  1. Read `enten.ui` (ignore any legacy `theme` / `appTheme` keys after a one-time migration).
  2. Set `class="dark"` when base is `dark`, or when base is `system` and `prefers-color-scheme: dark`.
  3. Set `data-mode` and `data-palette`.
  4. Subscribe to `prefers-color-scheme` when base is `system`.
- **Fonts:** self-host M PLUS 1 Variable (UI), Shippori Mincho (titles), and M PLUS 1 Code Variable (mono) via Fontsource — no CDN (offline). `src/css/app.css` imports them.
- **i18n:** every user-visible string goes through ICU MessageFormat. Default locale `en`, second locale `es` (F23, MVP).
- **Logging:** `tracing`. Redact secrets. No query parameters that contain API keys.
- **Commits:** one logical change per commit. Prefix like `feat(sources):`, `fix(theme):`, `test(parse):`, `chore(ci):`. Do not bundle unrelated refactors.
- **Do not commit** `node_modules`, `target`, `dist`, media caches, signing keys, or live Nyaa responses that are not already recorded fixtures.

---

## 7. How to work

1. Read this file and the milestone `docs/build/NN-*.md` you are on. Read only the reference docs that milestone lists under **Context**.
2. Do **one milestone at a time**, in numeric order, starting at `00-repo-hygiene.md`. Foundation (00–05) before the visual shell (06+).
3. Implement the tasks in order. Write the tests the milestone lists. Then run the verification commands.
4. Stop at the milestone's **Done when**. Do not start the next one in the same turn unless the user explicitly asks to continue.
5. If a requirement is missing or contradicts `docs/reference/`, stop and ask the user. Do not silently pick.
6. If a command needs network access to a live index (Nyaa, AniList) and no fixture exists, use recorded fixtures or ask. Do not hammer live sites from CI.
7. Do not redesign screens. Do not add features from the Polished list during MVP milestones.
8. Do not bundle sources "just for first run".

### Ask / stop rules

STOP and ask the user when:

- You would need to add a new IPC command, table, or settings key not in `docs/reference/`.
- A legal, security, or signing-key question comes up (updater keys when distributing, OAuth client IDs at M12). Do not publish sources. Do not give legal advice.
- A milestone requires something listed under **Needed later** (OAuth at M12, signing keys when distributing) and the value is not available — implement the mock / fail-closed path in that milestone file, and stop if you would otherwise have to invent secrets.
- `cargo test`, `bun run tsc`, or Biome fails for a reason you cannot fix without changing the contract.

You MAY decide, without asking: file splits inside a module, test fixture names, obvious bugfixes, and lints.

---

## 8. How to run and verify

From the repo root (Windows paths are fine; commands are the same):

```bash
bun install
bun run dev                  # Vite only
bunx tsc --noEmit
bunx biome check .
cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings
bun run td                   # runs tauri dev
```

CI (deferred until after the MVP) MUST run: `tsc --noEmit`, `biome check`, `cargo test`, `cargo clippy -D warnings`, and the contrast check (`bun run contrast`).

Definition of done for a milestone is the **Done when** section of that file, not "it compiles".

---

## 9. Milestone map

> **Numbers since docs v1.60 (D-116, 1 Jan 2027):** Music is M11. Every milestone that was 11 or higher moved up by one (sync is M12, the built-in player is M19, Your circle is M31). M30 is skipped. Decisions before D-116 use the old numbers; the mapping is in D-116.

MVP (do in this order):

| # | File | Outcome |
|---|---|---|
| 00 | `docs/build/00-repo-hygiene.md` | Toolchain, deps, CI, window metadata, router at module scope |
| 01 | `docs/build/01-storage.md` | SQLite, settings, keychain, backup F18, tracker list import logic F35, migration 0004 |
| 02 | `docs/build/02-parser.md` | Title parser + 500+ table tests |
| 03 | `docs/build/03-sources.md` | Manifests, four adapters, aggregation F14 (core) |
| 04 | `docs/build/04-torrent-engine.md` | librqbit, queue, events F3, open-in-Enten handlers + drop folder |
| 05 | `docs/build/05-safety-check.md` | F31 pipeline, pre- and post-download |
| 06 | `docs/build/06-theme-shell.md` | Theme FOUC fix, fonts, shell, Setup (with F35 import entry), ⌘K, F12 F16 F17, F36 accessibility rules |
| 06b | `docs/build/06b-setup-lock.md` | Setup steps 2–6 incl. **Lock** (optional PIN), Settings → Security and Devices, `lock_*` commands, remove the profile placeholder, no migration; F16 F33 F90 F92 (v1.10, single-user since v1.12) |
| 06c | `docs/build/06c-desktop-integration.md` | Tray + close-to-tray, start with the system, when downloads finish, OS media session, clipboard magnets (opt-in), global shortcuts; F97 F98 F99 (OS half) F105 F106 F107 (v1.11) |
| 06d | `docs/build/06d-windows-integration.md` | Windows 11 integration: taskbar progress & thumbnail buttons, Jump List, DND-aware actionable toasts, Explorer "Add to Enten", `magnet:`/`.torrent`/`.enten` handlers, Share target, Mica/acrylic, MSIX/winget signed auto-update (v1.52, D-105) |
| 04b | `docs/build/04b-engine-network.md` | Engine follow-up, done after 06c and before 07: VPN guard, peer blocklists, SOCKS5 proxy, laptop/metered rules, disk guard, seeding end action; Settings → **Network**; F93 F96 F100 F101 F102 F103 (v1.11) |
| 07 | `docs/build/07-search-downloads.md` | Home (F32) + Search + Downloads UI wired to 03–05, F1 F2 F4; v1.11: connection check F94, stalled swap F95, qBittorrent import F104 |
| 08 | `docs/build/08-library-series-playback.md` | Library, Series, external player F6 F7 F20 |
| 09 | `docs/build/09-rules-scheduling.md` | **Rewritten (v1.52, D-103):** Pluggable trackers & metadata (AniList, MAL, Kitsu, Local; generic external IDs + Fribb maps; no separate M08b), follow rules, follow a release group, release radar, scanlator priority + fallback, prefetch (from M19/M10), F121 safety checks, calendar, bandwidth F5 F25 F26 F28 F29 |; **step 7: For you (F57, RC-09), not started (v1.60, D-116)**
| 10 | `docs/build/10-reader.md` | Manga reader F8 |
| 11 | `docs/build/11-music.md` | Music: openings, endings and soundtracks from your own files, theme playlists, liked themes (F80, F81, F130, the Music part of F157). Anime only; never bundles, downloads or proxies music (v1.60, D-116). **Not started** |
| 12 | `docs/build/12-sync.md` | AniList / MAL / Kitsu F15 |
| 13 | `docs/build/13-android.md` | Android beta F24 |
| 14 | `docs/build/14-mvp-polish.md` | i18n ES, updater, notifications, storage UI, incognito, F10 F11 F19 F21 F22 F23 F30, F36 screen-reader pass |

Polished (only after MVP):

| # | File | Arc |
|---|---|---|
| 15 | `docs/build/15-visual-polish.md` | Fresh Ink |
| 16 | `docs/build/16-perf-a11y.md` | Feather-light |
| 17 | `docs/build/17-i18n-updates.md` | Every Language |
| 18 | `docs/build/18-source-kit.md` | Open Workshop: source kit, `.enten` packages, WASM tier, JKAnime-style direct downloads, optional Debrid F185, mirror override/rollback F179 (v1.x Arc 4, D-35, D-113) |
| 18b | `docs/build/18b-mihon-companion.md` | Mihon companion: `.tachibk` import, Suwayomi-Server thin Rust GraphQL bridge, `.cbz` sync, SyncYomi (v1.52, D-109; Suwayomi hosting choice open) |
| 19 | `docs/build/19-player-libmpv.md` | Silver Screen — **done for Windows** (D-91–D-102); **the player follow-up M18b is dropped (D-104; not the Mihon companion, which is M18b since D-116)**, prefetch moved to M09 |
| 20 | `docs/build/20-lan-remote.md` | Remote Control |
| 21 | `docs/build/21-stats-recap.md` | Year in Review |
| 22 | `docs/build/22-collections-cleanup.md` | Shelves & Tidying |
| ~~23~~ | `docs/build/23-ios-plan.md` | ~~Across the Sea~~ — **withdrawn, iPhone / iPad out of scope (D-61)** |
| 24 | `docs/build/24-cli-daemon.md` | Headless CLI & daemon (`enten-core` crate, `clap`, `--json`, low-resource background daemon; v1.52, D-110) |
| 25 | `docs/build/25-watch-read-care.md` | Watch and read with care: sleep timer, binge guard, night dimming / warm tint, quiet hours (v1.52, D-110) |
| 26 | `docs/build/26-automations-alerts.md` | Automations & alerts: local scripts, webhooks, ntfy / Telegram / Discord push, Discord Rich Presence (v1.52, D-110) |
| 27 | `docs/build/27-device-sync.md` | Own devices in sync, no cloud: QR pairing PC↔Android over LAN/Tailscale, encrypted WebDAV/Drive/S3 backups, Wi-Fi library streaming to phone/TV, M31 Phase 3 host (v1.52, D-110) |
| 28 | `docs/build/28-import-apps.md` | Move in from anywhere: Taiga, Seanime, Jellyfin/Plex history, Stremio, Kodi importers (v1.52, D-110) |
| 29 | `docs/build/29-owned-collection.md` | Your collection, owned and official: physical volumes & Blu-rays, gaps, wishlist, Android ISBN scan, official links via tracker layer, notify when official (v1.52, D-110) |
| — | *(M30 skipped)* | **M30 is intentionally skipped**: the number M29 was skipped before v1.60, and the gap moved up by one with D-116 (D-111; "Simple by default" rejected; Windows integration became M06d) |
| 31 | `docs/build/31-your-circle.md` | Your circle (Phase 1 + Phase 2): Ed25519 identity, QR invite + circle secret, signed `.enten-shelf` / `enten://` / QR, encrypted BEP 44 DHT records; IDs & notes only (v1.52, D-111) |

Polished 1.0 (approved 2 Dec 2026; **no build docs yet**): arcs 10–15 in `docs/human/ROADMAP-PHASES.md` (metadata and local intelligence → on-screen features → reader craft → plumbing → Create Source). Each arc gets its build docs (and an RC-05 design pass) when it is scheduled. Until then, `docs/reference/polished-features.md` is the contract and nothing in it is built.

---

## 10. Settled decisions (do not reopen)

1. **Bundle identifier** stays `com.enten.app`. Window title and `productName` are `Enten`.
2. **OAuth client IDs** for AniList, MAL and Kitsu are needed **at Milestone 12**, not earlier, except MAL's: it wants one for public data too, so M09 uses Enten's own ID, given when the app is built (D-114). M09 does not wait for it. Do not hard-code borrowed IDs. If they are missing when M12 starts, use a mock server (see `docs/build/12-sync.md`).
3. **i18n (F23, English + Spanish) and the updater (F22) stay in the MVP** (Milestone 14). Updater **signing keys are only needed when distributing builds.** Local dev builds must implement the updater UI and fail closed, and may skip live signed updates. Do not generate or commit keys. Source-repo signing keys belong to M18 and to whoever later hosts a repo — there is no official public repo to sign now.
4. **No public Nyaa or community source repo for now.** Sources are added locally (file, folder, or pasted feed). Keep the generic signed-repo architecture in the code, but do not instruct anyone to publish a Nyaa manifest, and do not ship one.
5. **Koi pond:** in Milestone 06, wire the existing `asciiEnten` component into the `SetupBackground` slot. Rename an `AsciiSharks` export if needed. Keep the slot swappable.
6. **Configurable Home (F32)** is in the MVP (Milestone 07). Tracker-filled blocks, extra layouts and sharing layouts are Polished.
7. **F73 SeaDex is opt-in, off by default** (3 Dec 2026). No request to `releases.moe` and no SeaDex badge until the user enables it.
8. **F76 filler data = the user's own marks + community lists the user adds** (signed, user-chosen). Enten bundles and scrapes none.
9. ~~F65 script sandbox = QuickJS (rquickjs).~~ **Superseded (6 Dec 2026, D-30):** no JavaScript sources. Code sources are **WASM** only, packaged as signed `.enten` extensions (`reference/enten-package.md`), scheduled for v1.x Arc 4 after torrents work (D-35). Do not add QuickJS, rquickjs, wasmtime or any script engine during the MVP.
10. **Phases for F73–F79** are as in `ROADMAP-PHASES.md` §4.1 (accepted 3 Dec 2026). Still open: whether F67–F70 stay in the MVP.
11. **Palettes:** 24 in the app (`src/utils/consts/palettes.ts`; the RC-08 design had 17). Mode flips use the ink-tide transition (`design-system.md` → Motion); reduced motion = colour cross-fade only.
12. **History, For you and Setup follow RC-09** (4 Dec 2026): story first, controls quiet (`polished-features.md` §2.10). Setup must pass every item of the F16 acceptance list there, desktop and phone, EN and ES.
13. **Following, Library, Downloads and Home presets follow RC-10** (4 Dec 2026): sentence first, numbers quiet (`polished-features.md` §2.11). Never use `<form>` submission or `location.hash =` for app actions: plain buttons and the router's `navigate()` (History API), so the UI works in any embedding.
14. **Lock and music follow `security-lock.md` and `music.md`** (4 Dec 2026; profiles removed in v1.12). The PIN is Argon2id in the OS keychain and the lock state is owned by Rust. The 18+ filter (`security.hide18` + the source flag) is applied in Rust queries. Enten never bundles, downloads or proxies music: it plays the user's own files and links out.
15. **Download controls follow `download-controls.md`** (4 Dec 2026, F82). One settings store: the sheet on `#/Downloads` and Settings render the same keys (never duplicate a setting under a second name), every change is applied by the engine in Rust and the UI re-renders from the settings event (a failed apply must not leave a toggle lying). Queue order, *Active at once*, priorities and the schedule/override are decided in Rust; the UI only shows the result. The weekly grid, the manual limit and per-transfer limits combine as in §1 (override skips only the schedule). Plain `type="button"` controls only (sandboxed-viewer rule), and nothing here adds a network call. Profile-scoped keys live in the profile overlay (`profiles/<id>/settings.json`, D-49); there are no kids profiles (D-48), so every profile sees every group.
16. **The Sources page follows `sources-page.md`** (5 Dec 2026, F83–F89). Opening it makes no network request; only Check, the `sources.checkEvery` schedule and *Try a search here* contact a source. A repository is added only after the preview and the user's trust tick; exports never contain secrets or script code; the 18+ switch obeys `security.hide18` and the profile limit; anime and manga lists never mix; every destructive action has an Undo; Settings and the page's gear render the same `sources.*` keys.

17. **Sources and extensions follow `reference/enten-package.md` and `DECISIONS.md` D-30…D-39** (6–9 Dec 2026). Words: *extension* = the installed `.enten` / `.json`; *source* = one site in it. Tier 1 JSON manifests (built) and Tier 2 `wasm` (planned). Every install path, file, drag-and-drop, repo or list, goes through the same preview and permission sheet. Never bundle a source; never name a public catalogue.
18. **The lock and the RC-15 / RC-16 / RC-17 features follow `DECISIONS.md` D-40…D-59** (12 Dec 2026). **Blur (D-59, RC-17.1):** small elements only, 2–6 px, Windows / macOS by default, Linux opt-in (`theme.blurEffects`), drawn as a pre-blurred copy whose opacity fades, never an animated radius, off with reduced motion. Stats → *The road so far* (F109) and the Recap story (F110, F111) follow `stats-road-recap.md` and build with Milestone 21 (D-58). The repo is the source of truth (D-40); no LISS FormStepper (D-41). **Enten is a single-user app (D-55): no profiles, no `profile_id`, no per-profile overlay; accessibility, download folders, Home layout and tracker/device sync are app-wide**; downloads keep the folder chosen when they were added. The port check is passive (D-56) and the disk reserve is configurable, default 15 GB (D-57). F93–F108 live where D-50 says (Settings → **Network** is the 11th group, confirmed) and build in M06c, M04b, M07 and M19 (D-52) with the safe defaults of D-53. Transitions animate translate + `opacity` only — no animated blur radius, scale or shadow, reduced motion → fades (D-54, D-59). **v1.15 (D-60…D-64):** blur strength Small 4 / Medium 8 / High 14 px (default High, `theme.blurLevel`), High may soften a still hero backdrop; Library, Following, sidebar sub-menus and kaomoji follow `library-following.md` (D-62): hover **and** focus reveal, one tab stop per grid, ≥ 44 px targets, sidebar groups in `enten.ui`, `library.*` / `following.*` in settings. Approved backlog F120–F148 is ordered by `ROADMAP-PHASES.md` §7; do not start a phase before the one before it, except where a phase-1 item builds with its MVP screen. Streaming (F120) never starts before the F121 checks pass (D-64). iPhone / iPad are out of scope (D-61).

The full, dated list of decisions is [`DECISIONS.md`](DECISIONS.md); it wins over this section if they ever disagree.

## 11. Needed later (not blockers before their milestone)

- OAuth client IDs — at M12.
- Updater signing key — when distributing builds (M14 hook stays fail-closed until then).
- Source-repo signing key — only if someone later hosts a signed repo (M18).

When in doubt, implement what `docs/reference/` says. Use `TODO(distribute):` or `TODO(M12):` only for the later items above.
14. **Trackers are pluggable, never hardcoded (D-103, 31 Dec 2026).** AniList is just one provider. Launch providers in M09 are AniList, MAL, Kitsu, and Local; never hardcode AniList in new Rust or frontend code.
15. **The player follow-up M18b is dropped (D-104; since D-116, M18b is the Mihon companion, formerly M17b) and "Learn Japanese" is rejected (D-112).** Do not add subtitle-scraping or language-learning milestones; keep Enten strictly within its legal boundary. Real-site source manifests remain private (QA with friends only) and are never published.
