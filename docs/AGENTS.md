# AGENTS.md — build Enten

You are implementing **Enten** in the existing repo:

`C:\Users\yasse\Documents\Projects\LISS\Enten`

This file is the entry point. Read it once per session. Then open only the current milestone in `docs/build/`. Obey `docs/reference/` when a milestone and a human doc disagree.

The repo is a **scaffold**, not a greenfield app. Do not throw it away. Do not start with UI chrome. Follow the milestone order.

---

## 1. Product goal

Enten is a local-first Tauri 2 app that finds, downloads, files and opens anime and manga from user-added torrent sources. Success for the MVP: a new user follows one anime and one manga in under two minutes, and the next release downloads, is safety-checked, filed, and ready to play or read with no extra clicks.

Canonical design: **RC-11** (`design/rc-11/`: `enten-rc11.html`, reduced PNGs, contrast table and a README coverage table for F1–F81). RC-11 is RC-10 with Search redesigned, a working Require lock (F33) and Profiles (F63) (`security-profiles.md`), and the new F80 Music and F81 theme playlists (`music.md`). RC-10 was RC-09 with Following (F5), Library (F6) and Downloads (F4) redesigned, five ready-made Home sections (F68) and Continue working in sandboxed viewers (F16). RC-09 was RC-08 with History as a journal (F19 + F72 drawer), For you as an editorial shelf (F57) and a Setup flow fixed end to end (F16; acceptance list in `polished-features.md` §2.10, scripted by `tools/setup-check.mjs` in the prototype); for any screen RC-09 did not change, RC-08 (`design/rc-08/`) is equivalent. RC-08 is RC-07 with the story-first Stats page (F78), the redesigned Calendar (F77: Timeline, art Week, cover Month, poster Season, mobile Agenda), SeaDex opt-in (F73 off by default), the ink-tide mode transition and four new palettes (Frieren Night, Journey Night, Akira, Akira Night; 17 total); for any screen RC-08 did not change, RC-07 (`design/rc-07/`) is equivalent. RC-07 is RC-06 plus F73–F79, the Stats profile, the Calendar views, the season planner, a richer Series page, Frieren v2 and the Journey palette; for any screen RC-07 did not change, RC-06 (`design/rc-06/`, F1–F72) and RC-05 (`design/rc-05/`, F1–F63) are equivalent. RC-06 is RC-05 plus F64–F72, the Frieren palette, OLED and the wide-screen layout. RC-05 keeps the RC-03.1 / RC-04 visual language and makes every feature clickable, including F34–F63. `design/rc-04/` (HTML + README) and `design/rc-03/` (README; its HTML is in `enten-agent-docs-v0.7-rc03.zip`) are history. Where a build doc says "match RC-03", "match RC-04", "match RC-05", "match RC-06" or "match RC-07" or "match RC-08" or "match RC-09", match RC-10. **Direct-download / script sources (F64–F66, v1.x)** are specified in `docs/reference/sources.md`; they download files, never stream, and Enten bundles no source of any kind. Canonical contracts: `docs/reference/`. **F34 Mihon compatibility** is specified in `docs/reference/mihon-compat.md` and shown in `#/Import` and `#/Sources/Repos`.

---

## 2. Non-negotiables

MUST:

1. **Modes are never mixed.** Every query, list, folder, rule, download queue and screen is scoped to the current mode (`anime` | `manga`). No mixed "all media" views.
2. **Mode switch.** Persist `mode`. Set `data-mode` on `<html>`. Re-ink `--primary`. Swap all content. Respect `prefers-reduced-motion`.
3. **No built-in sources.** The shipped app contains zero manifests, zero repo URLs, and no Nyaa. The first-class MVP path is **local import** (a manifest file or a local folder repo, plus dev hot reload). A pasted RSS/Torznab URL also works. Remote signed repos are supported architecture, not a requirement. Do not publish, bundle, or document a public Nyaa repo. Test with fixtures, a local file, a user-pasted feed, or a local Jackett/Prowlarr.
4. **Local-first. No Enten server.** No accounts, no telemetry, no cloud backup, no official catalogue, no analytics that leave the device.
5. **Secrets stay in the OS keychain.** Never write tokens or API keys to SQLite, `settings.json`, logs, or crash reports. Store only a `secret_ref`.
6. **Design-first.** Match RC-11 (same look as RC-03.1 / RC-04). Use the owner's LISS animated components (copy them into the repo if needed). Do not change LISS component behaviour.
7. **Motion is `motion/react` only.** MUST NOT add or import `tw-animate-css`.
8. **Theme tokens** come from `docs/reference/globals.css` (already missing `tw-animate-css`; includes all eleven palettes). Copy into the app as `src/css/globals.css` (replace the current theme file; the repo's file is currently `src/css/app.css`, imported as `@/css/app.css`, so keep that lowercase name if you do not rename it).
9. **Accessibility.** All 44 base × palette × mode combinations (11 palettes × 2 bases × 2 modes) MUST pass WCAG AA. Honour `prefers-reduced-motion` (instant sidebar, no bloom, no ambient drift, no `--primary` fade).
10. **IP rules.** No official service logos (Nyaa, MAL, AniList, Kitsu, etc.). No copyrighted character art in the product UI; the characters strip uses initials + a silhouette. Mock data only in tests and screenshots you generate.
11. **Safety is core (F31).** Extensions MUST NOT scan or touch downloaded files. The Safety Check runs for every source.
12. **Do not invent APIs** for Windows Defender, AMSI, Gatekeeper, ClamAV, or Play Protect. Use only what `docs/reference/safety.md` specifies.
13. **MVP scope is F1–F36 (docs v1.0).** F37–F63 and the polished extensions to F7, F8, F10, F14, F25, F27, F28, F29 are specified in `docs/reference/polished-features.md` but are **not scheduled**: do not implement, stub or add dependencies for them (libmpv, iroh, ffmpeg, upscaling models, ntfy clients, profiles) during the MVP milestones. The only v1.0 additions inside the MVP are open-in-Enten + the drop folder (F3), F35 and the F36 slice; the only schema for them is `docs/reference/schema-v4-mvp-additions.sql` (migration 0004).
14. **Optional third-party calls** (AniSkip, trace.moe, SauceNAO, ntfy, iroh relays, trailer embeds, model downloads) must be listed in the network ledger (`polished-features.md` §3), **off or click-to-confirm by default**, and silent for incognito series. No new Enten-run service, ever.

---

## 3. Current repo — start from this state

Observed in a copy of this repo (scaffold stage):

| Area | State | Required action |
|---|---|---|
| Stack | Tauri 2, Bun, React 19, Vite 8, Tailwind v4 via `@tailwindcss/vite`, `react-router`, `motion` | Keep |
| Rust | `src-tauri` is the template; `greet` only; no sqlx, no librqbit, no keychain | Milestone 01+ |
| Theme | `index.html` reads `localStorage.theme` and sets `data-theme`; `ThemeProvider` uses `appTheme`; CSS reacts to `.dark`; first paint is always light; `data-mode` is never set; System does not follow OS changes; fonts not loaded | Milestone 06, after foundation. Do not "fix" theme by inventing a third storage key. Use the contract in §6 of this file. |
| Deps | `react-query` v3 unused; `@loadable/component` unused; zustand missing; Biome file present but not in `package.json`, preset `"none"`, points at missing `styles.css` (real file is `App.css` / will become `globals.css`) | Milestone 00 |
| Router | Created inside `App()` (will reset on re-render) | Module-level **hash** router (`createHashRouter`) |
| Toolchain | No `rust-toolchain.toml`; Tauri 2.12.x needs Rust **1.90+** | Milestone 00 |
| Window | Title still a template string; `csp` is `null`; `productName` is `enten-app` | Milestone 00 |
| Splash | Placeholder text | Milestone 06 |
| Tests / CI | None | Milestone 00 scaffolds them |
| `asciiEnten/` | Koi-pond component | Wire into `SetupBackground` in Milestone 06 (rename `AsciiSharks` export if needed; keep the slot swappable) |

---

## 4. Stack and dependencies

Package manager: **Bun** (`bun.lock` is already in the repo). MUST use `bun`, not npm, for frontend scripts.

### MUST add (frontend)

- `zustand`
- `@tanstack/react-query` v5
- `@base-ui/react`
- `@phosphor-icons/react`
- `class-variance-authority`
- `clsx` and `tailwind-merge` (for `cn`)
- `react-hook-form` (LISS FormStepper)
- `@dnd-kit/core` `@dnd-kit/sortable` `@dnd-kit/utilities`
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

## 5. Target repo layout

Keep the existing Tauri/Vite roots. Grow into this shape. Paths below are relative to the repo root.

```
package.json
bun.lock
index.html
vite.config.ts
tsconfig.json
biome.json
rust-toolchain.toml
src/
  main.tsx
  App.tsx
  css/globals.css              ← copy from docs/reference/globals.css
  lib/cn.ts
  lib/i18n.ts
  stores/prefs.ts              ← zustand, mirrors UI prefs
  stores/ambient.ts
  app/
    shell/                     AppShell, Sidebar, ModeSwitch, CommandPalette
    setup/                     Setup flow, SetupBackground, KoiPond hookup
    splash/
    discover/
    search/
    series/
    downloads/
    library/
    history/
    following/
    sources/
    sync/
    settings/
    reader/
    ui/                        Ambient, Cover, Book, … (Enten-side pieces)
  components/ui/animated/      LISS components, behaviour unchanged
src-tauri/
  Cargo.toml
  tauri.conf.json
  capabilities/
  migrations/                  0001_init.sql, 0002_safety.sql
  src/
    lib.rs                     app builder, plugin init, command registration
    main.rs
    error.rs                   crate-wide error type, serialised to the UI
    db/mod.rs                  pool, writer actor, migrations
    settings.rs
    keychain.rs
    parse/mod.rs
    sources/mod.rs             manifest, adapters, aggregate
    engine/mod.rs              librqbit session
    safety/mod.rs
    library/mod.rs
    sync/mod.rs
    backup.rs
    ipc/mod.rs                 thin wrappers; business logic stays out of this file
  tests/                       Rust integration tests if they do not fit next to modules
.github/workflows/ci.yml       deferred until after the MVP
```

Frontend MUST import Rust work only through `@tauri-apps/api` (`invoke`, `listen`) using the names in `docs/reference/ipc.md`. MUST NOT open SQLite from TypeScript.

---

## 6. Coding conventions

- **Rust:** no `unwrap()` in library code; return `Result<T, Error>`. `sqlx::query` / `query_as` (runtime-checked; no `.sqlx/` cache and no build-time database). One DB writer task. Modules stay small and named as above.
- **Soft-delete revive / sync_queue replace:** `library_items`, `follow_rules`, `repos`, `sources`, and `sync_queue` use `BEFORE INSERT` triggers that `UPDATE` the existing row and `RAISE(IGNORE)`. The insert itself never happens, so `INSERT … RETURNING` returns no row and `rows_affected` is 0. After those inserts, read the row by its natural key (`series_id`, `url`, `id`, or `(service, series_id, field)`). Do not trust `RETURNING` on those tables.
- **DB writes:** never await another `Db::write` from inside a write job, including across `tokio::spawn`. Same-task re-entry is rejected; a spawned child that the job awaits deadlocks the writer.
- **TypeScript:** strict mode. Shared DTO types in `src/types/` MUST match the Rust serde structs (same field names, `camelCase` on the wire via `#[serde(rename_all = "camelCase")]`).
- **IPC names** are the strings in `docs/reference/ipc.md`. MUST NOT invent parallel names. Add a new command only if a milestone says so, and update `ipc.md` in the same change.
- **Router:** `createHashRouter` at **module scope** in `src/App.tsx` (or `src/router.tsx`). App routes are PascalCase: `#/Home` (canonical; `#/Discover` aliases it), `#/Search`, `#/Library`, `#/Downloads`, `#/Following`, `#/Sources`, `#/Sync`, `#/Series/:id`, `#/Read/:id`, `#/Settings`, `#/Setup`, `#/Splash`, `#/History`. The RC-03 HTML prototype keeps its own lowercase hashes, so deep links into the prototype stay lowercase.
- **Prefs / FOUC contract.** Authoritative copy of user prefs is `settings.json` (Rust). For first paint, also mirror `{ base, palette, mode, sidebar }` to `localStorage` key **`enten.ui`**. The inline script in `index.html` MUST:
  1. Read `enten.ui` (ignore any legacy `theme` / `appTheme` keys after a one-time migration).
  2. Set `class="dark"` when base is `dark`, or when base is `system` and `prefers-color-scheme: dark`.
  3. Set `data-mode` and `data-palette`.
  4. Subscribe to `prefers-color-scheme` when base is `system`.
- **Fonts:** load Inter, Shippori Mincho, and JetBrains Mono from a font CDN or self-host in `index.html`. `globals.css` already references them.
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
- A legal, security, or signing-key question comes up (updater keys when distributing, OAuth client IDs at M11). Do not publish sources. Do not give legal advice.
- A milestone requires something listed under **Needed later** (OAuth at M11, signing keys when distributing) and the value is not available — implement the mock / fail-closed path in that milestone file, and stop if you would otherwise have to invent secrets.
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

CI (deferred until after the MVP) MUST run: `tsc --noEmit`, `biome check`, `cargo test`, `cargo clippy -D warnings`, and the contrast check once `tools/check-contrast.ts` exists (Milestone 06).

Definition of done for a milestone is the **Done when** section of that file, not "it compiles".

---

## 9. Milestone map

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
| 07 | `docs/build/07-search-downloads.md` | Home (F32) + Search + Downloads UI wired to 03–05, F1 F2 F4 |
| 08 | `docs/build/08-library-series-playback.md` | Library, Series, external player F6 F7 F20 |
| 09 | `docs/build/09-rules-scheduling.md` | Following, prefs, calendar, bandwidth F5 F25 F26 F28 F29 |
| 10 | `docs/build/10-reader.md` | Manga reader F8 |
| 11 | `docs/build/11-sync.md` | AniList / MAL / Kitsu F15 |
| 12 | `docs/build/12-android.md` | Android beta F24 |
| 13 | `docs/build/13-mvp-polish.md` | i18n ES, updater, notifications, storage UI, incognito, F10 F11 F19 F21 F22 F23 F30, F36 screen-reader pass |

Polished (only after MVP):

| # | File | Arc |
|---|---|---|
| 14 | `docs/build/14-visual-polish.md` | Fresh Ink |
| 15 | `docs/build/15-perf-a11y.md` | Feather-light |
| 16 | `docs/build/16-i18n-updates.md` | Every Language |
| 17 | `docs/build/17-source-kit.md` | Open Workshop + WASM |
| 18 | `docs/build/18-player-libmpv.md` | Silver Screen |
| 19 | `docs/build/19-lan-remote.md` | Remote Control |
| 20 | `docs/build/20-stats-recap.md` | Year in Review |
| 21 | `docs/build/21-collections-cleanup.md` | Shelves & Tidying |
| 22 | `docs/build/22-ios-plan.md` | Across the Sea (plan, not a rushed App Store build) |

Polished 1.0 (approved 2 Dec 2026; **no build docs yet**): arcs 10–15 in `docs/human/ROADMAP-PHASES.md` (profiles → metadata and local intelligence → on-screen features → reader craft → plumbing → Create Source). Each arc gets its build docs (and an RC-05 design pass) when it is scheduled. Until then, `docs/reference/polished-features.md` is the contract and nothing in it is built.

---

## 10. Settled decisions (do not reopen)

1. **Bundle identifier** stays `com.enten.app`. Window title and `productName` are `Enten`.
2. **OAuth client IDs** for AniList, MAL and Kitsu are needed **at Milestone 11**, not earlier. Do not hard-code borrowed IDs. If they are missing when M11 starts, use a mock server (see `docs/build/11-sync.md`).
3. **i18n (F23, English + Spanish) and the updater (F22) stay in the MVP** (Milestone 13). Updater **signing keys are only needed when distributing builds.** Local dev builds must implement the updater UI and fail closed, and may skip live signed updates. Do not generate or commit keys. Source-repo signing keys belong to M17 and to whoever later hosts a repo — there is no official public repo to sign now.
4. **No public Nyaa or community source repo for now.** Sources are added locally (file, folder, or pasted feed). Keep the generic signed-repo architecture in the code, but do not instruct anyone to publish a Nyaa manifest, and do not ship one.
5. **Koi pond:** in Milestone 06, wire the existing `asciiEnten` component into the `SetupBackground` slot. Rename an `AsciiSharks` export if needed. Keep the slot swappable.
6. **Configurable Home (F32)** is in the MVP (Milestone 07). Tracker-filled blocks, extra layouts and sharing layouts are Polished.
7. **F73 SeaDex is opt-in, off by default** (3 Dec 2026). No request to `releases.moe` and no SeaDex badge until the user enables it.
8. **F76 filler data = the user's own marks + community lists the user adds** (signed, user-chosen). Enten bundles and scrapes none.
9. **F65 script sandbox = QuickJS (rquickjs)** in a worker process.
10. **Phases for F73–F79** are as in `ROADMAP-PHASES.md` §4.1 (accepted 3 Dec 2026). Still open: whether F67–F70 stay in the MVP.
11. **Palettes:** 17 (RC-08, unchanged in RC-09, RC-10 and RC-11). Mode flips use the ink-tide transition (`design-system.md` → Motion); reduced motion = colour cross-fade only.
12. **History, For you and Setup follow RC-09** (4 Dec 2026): story first, controls quiet (`polished-features.md` §2.10). Setup must pass every item of the F16 acceptance list there, desktop and phone, EN and ES.
13. **Following, Library, Downloads and Home presets follow RC-10** (4 Dec 2026): sentence first, numbers quiet (`polished-features.md` §2.11). Never use `<form>` submission or `location.hash =` for app actions: plain buttons and the router's `navigate()` (History API), so the UI works in any embedding.
14. **Lock, profiles and music follow `security-profiles.md` and `music.md`** (4 Dec 2026). PINs are Argon2id in the OS keychain and the lock state is owned by Rust. Profile filters (age limit, separate library) are applied in Rust queries. Enten never bundles, downloads or proxies music: it plays the user's own files and links out.

## 11. Needed later (not blockers before their milestone)

- OAuth client IDs — at M11.
- Updater signing key — when distributing builds (M13 hook stays fail-closed until then).
- Source-repo signing key — only if someone later hosts a signed repo (M17).

When in doubt, implement what `docs/reference/` says. Use `TODO(distribute):` or `TODO(M11):` only for the later items above.
