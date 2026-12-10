# Changelog — Enten docs

Dates are America/Santo_Domingo (UTC-4). Newest first. The decisions behind each change, with dates, are in [`DECISIONS.md`](DECISIONS.md); what is in the code is in [`STATUS.md`](STATUS.md).

---

## v1.9 · 9 Dec 2026 — sources and extensions revised; docs moved into the repo

**Why:** between 6 and 9 Dec Yassett asked for manual installs of sources (including non-torrent sites like JKAnime), rejected JavaScript / QuickJS sources for security and public perception, asked how Mihon does it, picked WASM and `.enten`, and set the order: torrents first, then JKAnime, Cloudflare later. v1.9 writes those decisions into every doc, removes the contradictions, and makes the set easier to follow. No new feature IDs and no new design (RC-13 stays canonical).

### What changed

**Decisions (D-30 … D-39, `DECISIONS.md`)**
- QuickJS / JavaScript sources are withdrawn (D-30). F65 is now **WASM sources**; F66 resolvers are WASM too.
- Two tiers (D-31): Tier 1 JSON manifests (`rss`, `torznab`, `json`, `html`, now with `kind: "ddl"` for direct downloads); Tier 2 **`wasm`** — a wasmtime component, host functions only, no WASI, fuel + epoch + memory limits, compiled locally.
- The package is a signed **`.enten`** zip (D-31/D-32). Unsigned manual installs are allowed behind a strong warning; signed packages pin the author key; repos pin their key; new hosts always ask again.
- Authoring: Rust SDK + `enten-source` CLI first, TypeScript later (D-33); generic theme parsers that name no site (D-34).
- Order (D-35): finish torrents, then JKAnime (v1.x Arc 4). Cloudflare / captcha / login sites deferred; download-first stays (D-36).
- Words (D-37): *extension* = the installed package; *source* = one site inside it. Manifest `type: "extension"` is renamed **`wasm`**.
- Install from a file (D-38): pick or drag `.enten`, `.json`, `enten-sources.json` or a repo index; everything goes through one preview / permission sheet.
- The docs live in the repo's `docs/` and each release replaces them; designs live only in the docs zip (D-39).

**New files**
- `docs/STATUS.md` — what is built, per milestone, checked against HEAD `55cd5e6`.
- `docs/DECISIONS.md` — every settled decision with its date and where it came from.
- `docs/CHANGELOG.md` — this file (the version history that used to sit in `README.md`).
- `docs/reference/enten-package.md` — the `.enten` package, signatures, WASM contract and limits, host functions, WIT worlds, install sheet, trust rules, planned IPC and errors.
- `docs/reference/extensions-research.md` — the Mihon / Aniyomi research (background, not a contract).
- `docs/reference/schema/examples/wasm-torrent.json` (was `extension.json`) and `wasm-ddl.json`.

**Removed files**
- `docs/reference/schema/examples/script-source.js` and `resolver.js` (JavaScript sources are withdrawn).
- `docs/reference/schema/examples/extension.json` (renamed to `wasm-torrent.json`).

**Schemas (all changes additive: every manifest valid in v1.8 is still valid. Verified 9 Dec 2026: with v1.9 in the repo, `cargo test` = 58 passed, 1 ignored, 0 failed)**
- `source-manifest.v1.json`: `type` adds `wasm` (keeps `extension` as a deprecated alias); new `kind` (`torrent` | `ddl`); `author`, `contentWarning`; `wasm.abi` adds `enten:anime-source@1`, `enten:manga-source@1`; capabilities add `latest`, `episodes`, `chapters`, `links`; fields add `link`, `episode`, `quality` (a `ddl` manifest maps `link` instead of `magnet`).
- `repo-index.v1.json`: `type` adds `wasm`; `package`, `packageSha256`, `hosts`, `contentWarning`; `wasm` entries must carry `package`, `packageSha256` and `hosts`.
- `examples/ddl.json` rewritten as a valid `json` + `ddl` manifest; `index.min.json` gains a package entry; `schema/README.md` rewritten.
- `schema-v5-sources-draft.sql`: no `script` kind; `script_sha256` → `package_sha256` + `signer_fp`. `schema-v9-sources-page-draft.sql`: `script_sha256` → `package_sha256`. `settings.schema.json`: wording.

**Edited docs (wording and contracts brought in line)**
- `README.md` — now the start-here index (what to read, in what order, for a person and for an agent).
- `AGENTS.md` — points to `STATUS.md` instead of a stale repo table; warns about the schema files the code embeds; settled decision 9 (QuickJS) marked superseded; new rule 17 for sources and extensions; Milestone 17 renamed; the long design-history paragraph shortened.
- `OVERVIEW.md` — new extension diagram (file / feed / repo → one sheet → Tier 1 or Tier 2), status and doc map updated.
- `reference/sources.md` — words, what is built, `wasm` type, install from a file, the WASM tier, a rewritten direct-download section (Tier 1 or Tier 2), WASM resolvers.
- `reference/SPEC-technical.md` — 1.9 header; F65/F66 rows; type table (`wasm`, `kind`); §18.9 points to `enten-package.md`; §6.7 and §19 "Later" rows.
- `reference/polished-features.md` — F64–F66 and F79/F85/F86 wording; new §2.15; risk 12.
- `reference/sources-page.md` — new §4a *Install from a file*; QuickJS / script wording removed; IPC rows and an acceptance item.
- `reference/ipc.md` — lists the 33 commands registered today; marks the rest *planned*; resolves the duplicate `repos_add` (the built `{ url, confirmUnsigned? }` is the contract; the trust tick is UI-side after `repos_preview`); adds `intake_*` (built) and the planned `sources_read_file`, `sources_install_package`, `sources_permissions`.
- `reference/mihon-compat.md` — `entenUrl` packages are manifests or `.enten`; Aniyomi mapping wording.
- `reference/README.md` — complete file index, grouped; which files the code embeds; built migrations vs drafts.
- `human/SPEC.md`, `human/EXTENSIONS.md` (new §12), `human/ROADMAP-POLISHED.md`, `human/ROADMAP-PHASES.md` — friendly wording of the same changes.
- `build/03-sources.md` — status note; tasks 11 (rename) and 12 (install from a file); acceptance item.
- `build/17-source-kit.md` — rewritten: spike → wasmtime host → `.enten` with code → SDK/CLI → HTTP transfers → WASM resolvers → Safety+.
- `MERGE-NOTES.md` — v1.9 entry.

### Code follow-up

Only one v1.9 change touches code that already exists: **the manifest type `extension` → `wasm`.** Everything else in v1.9 (WASM runtime, `.enten` with code, DDL downloads, resolvers, install from a file) is not built yet and is new work in its milestone. The re-implementation prompt for agents is kept outside the repo (in the docs zip, next to `docs/`).

Where `extension` lives in code today (HEAD `55cd5e6`):

| File | What to change |
|---|---|
| `src-tauri/src/sources/types.rs` | `SourceType::Extension` → `SourceType::Wasm`, with `#[serde(alias = "extension")]` so old manifests still parse; it serialises as `"wasm"` |
| `src-tauri/src/sources/manifest.rs` (~line 136) | the guard (error code `unsupported_source`, "not supported yet (Milestone 17)") checks `SourceType::Wasm`; message says "WASM sources" |
| `src-tauri/src/sources/adapters.rs` (~line 161) | match arm → `SourceType::Wasm` |
| `src-tauri/src/sources/persist.rs` (~lines 451, 470) | write `"wasm"`; read both `"wasm"` and `"extension"` as `Wasm` |
| `src-tauri/migrations/0005_source_type_wasm.sql` (new) | rebuild `sources` so the CHECK is `type IN ('rss','torznab','json','html','wasm')` and `UPDATE … SET type = 'wasm' WHERE type = 'extension'`. **Never edit `0001_init.sql`.** Follow SQLite's 12-step table-rebuild procedure (foreign keys off, copy, drop, rename, recreate indexes and triggers, `foreign_key_check`) |
| `src/api/Sources/index.ts` (line 7) | type union `… \| "wasm"` instead of `"extension"` |

Checks:
1. `cd src-tauri && cargo test` — all existing tests pass (58 passed + 1 ignored at HEAD `55cd5e6`, checked 9 Dec 2026 with the v1.9 docs), plus new ones: a `type: "wasm"` manifest and a `type: "extension"` manifest are both refused with the same `unsupported_source` "not supported yet (Milestone 17)" error; `persist` round-trips `Wasm` as `"wasm"` and reads a legacy `"extension"` row; the migration turns an `extension` row into `wasm` on a database created by 0001–0004.
2. `bun run typecheck` and `bun run lint` pass.
3. `rg -n "Extension\b|\"extension\"" src-tauri/src src` finds only the serde alias, the legacy read in `persist.rs` and comments.
4. Later, once no stored data uses it: drop `extension` from the schema `type` enum (a docs change; the code then keeps only the alias).

Do not, in this change: add wasmtime or any script engine; bundle any source; create or name a public repo; touch unrelated UI files.

### Open (for Yassett)
- Exact WASM limits and the wasmtime binary-size cost per OS — decided in the Milestone 17 spike.
- Whether *install from a file* (Tier 1 only) is built now with the Sources page work, or waits for Milestone 17. The docs place it in Milestone 03 task 12 / the Sources page, "when scheduled".
- The RC-13 prototype still labels the JKAnime source "script"; read it as "WASM". No design change was made in v1.9.

---

## Earlier versions (condensed from the old README)

- **v1.8 · 5 Dec 2026** — design **RC-13**: the Sources page (F83–F89: health, order and *Search asks*, repositories you look inside before you trust, per-source sheet, Move titles, Share your list, comfort). `sources-page.md`, `schema-v9-sources-page-draft.sql`, six `sources.*` settings, IPC additions.
- **v1.7 · 4 Dec 2026** — design **RC-12**: F82 Download controls on the Downloads page. `download-controls.md`, `schema-v8-download-controls-draft.sql`, keys under `downloads`, `bandwidth`, `directSources`, `storage`, `notifications`.
- **v1.6 · 4 Dec 2026** — design **RC-11**: Search redesigned; F33 lock and F63 profiles (`security-profiles.md`); F80 Music and F81 theme playlists (`music.md`); `schema-v7-profiles-music-draft.sql`.
- **v1.5 · 4 Dec 2026** — design **RC-10**: Following, Library, Downloads redesigned; F68 ready-made Home sections; F16 Continue fixed in sandboxed viewers.
- **v1.4 · 4 Dec 2026** — design **RC-09**: History journal (F19/F72), For you shelf (F57), Setup fixed end to end (F16). No new IDs.
- **v1.3 · 3 Dec 2026** — Yassett's decisions: F73–F79 phases, SeaDex opt-in, filler from own marks + user lists, QuickJS for F65 (*withdrawn in v1.9*). Design **RC-08** (Stats, Calendar, ink-tide transition), 17 palettes.
- **v1.2 · 3 Dec 2026** — F73–F79 (SeaDex, season planner, watch order, filler guide, calendar views, stats profile, direct source on the Series page); Frieren v2 + Journey palettes; design **RC-07**.
- **v1.1 · 3 Dec 2026** — F64–F72 (direct-download / script sources and resolvers, Plan to Watch on Search, Home section builder, OLED, search filters, Library list + bulk, History filters + CSV); Frieren palette; design **RC-06**.
- **v1.0.2** — design **RC-05**: every feature F1–F63 clickable; eleven palettes; PascalCase routes; 淵天 icon.
- **v1.0.1** — Yassett's own repo-docs edits merged (`MERGE-NOTES.md`).
- **v1.0** — F35–F63 specified; the MVP grows only by F3 open-in-Enten, F35 and the F36 slice.
- **Before v1.0** — F31 Safety Check, F32 Configurable Home, F33 Security & privacy, F34 Mihon compatibility; designs RC-03.1 and RC-04.
