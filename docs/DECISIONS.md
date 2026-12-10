# Decisions log

One list of what is settled, newest last. If a doc disagrees with this file, this file wins; fix the doc. `tNNu` = the owner's message that decided it. "Accepted" = proposed by the assistant and accepted by the owner without objection.

To change a decision: add a new row that **supersedes** the old one. Never edit an old row except to mark it superseded.

## Product and scope

| ID | Date | Decision | Where |
|---|---|---|---|
| D-01 | Nov 2026 | Anime and manga are never mixed: every query, list, folder, rule, queue and screen is scoped to one mode. | AGENTS §2.1 |
| D-02 | Nov 2026 | **No built-in sources.** The app ships zero manifests, zero repo URLs, no Nyaa. Enten publishes and maintains no source and no repo. The owner's own sources stay private on his machine. | AGENTS §2.3, sources.md |
| D-03 | Nov 2026 | Local-first: no accounts, no telemetry, no Enten server, no official catalogue. Optional third-party calls are listed in the network ledger and off by default. | AGENTS §2.4, polished-features §3 |
| D-04 | Nov 2026 | Secrets only in the OS keychain (`secret_ref` elsewhere). | AGENTS §2.5 |
| D-05 | Nov 2026 | Bundle id `com.enten.app`; product name and window title `Enten`. | AGENTS §10 |
| D-06 | Nov 2026 | Storage is local SQLite (sqlx) + `settings.json`. | build/01 |
| D-07 | Nov 2026 | i18n (English + Spanish, F23) and the updater (F22) are in the MVP (Milestone 13). Updater keys only when distributing. | AGENTS §10 |
| D-08 | Nov 2026 | OAuth client ids are needed at Milestone 11, not earlier; mock server if missing. | build/11 |
| D-09 | Nov 2026 | No public Nyaa or community repo. Sources are added locally (file, folder, pasted feed); the generic signed-repo code stays. | AGENTS §10 |
| D-10 | 2 Dec 2026 | Phases: MVP → v1.x ("Season 2") → Polished 1.0 → Later, as in `human/ROADMAP-PHASES.md`. | ROADMAP-PHASES |
| D-11 | 3 Dec 2026 | F73 SeaDex is opt-in, off by default. | AGENTS §10 |
| D-12 | 3 Dec 2026 | F76 filler data = the user's own marks + community lists the user adds. | AGENTS §10 |
| D-13 | 3 Dec 2026 | Phases for F73–F79 as in ROADMAP-PHASES §4.1. **Open:** whether F67–F70 stay in the MVP. | ROADMAP-PHASES |

## Design

| ID | Date | Decision | Where |
|---|---|---|---|
| D-14 | Nov 2026 | Design-first: match the latest RC (now **RC-13**); look = RC-03.1 / RC-04, "simple, modern, no AI look". Use the owner's LISS components unchanged. | AGENTS §2.6, design-system.md |
| D-15 | Nov 2026 | Motion is `motion/react` only; never `tw-animate-css`. | AGENTS §2.7 |
| D-16 | Nov 2026 | The koi pond (`asciiEnten`) is the Setup background. | AGENTS §10 |
| D-17 | Nov 2026 | Configurable Home (F32) is MVP (Milestone 07). | AGENTS §10 |
| D-18 | 3 Dec 2026 | 17 palettes; mode flips use the ink-tide transition; WCAG AA for every palette × base × mode. | design-system.md |
| D-19 | 4 Dec 2026 | History, For you, Setup follow RC-09; Following, Library, Downloads, Home presets follow RC-10. Never `<form>` submit or `location.hash =` for app actions. | polished-features §2.10–2.11 |
| D-20 | 4 Dec 2026 | Lock (Argon2id PIN in keychain, Rust-owned state), profiles, music (no bundled media) follow `security-profiles.md`, `music.md`. | t57u, t58u |
| D-21 | 4 Dec 2026 | Download controls on the Downloads page (F82) follow `download-controls.md`; one settings store. | t59u |
| D-22 | 5 Dec 2026 | The Sources page (F83–F89) follows `sources-page.md`; opening it makes no network request. | t60u |

## Sources and extensions

| ID | Date | Decision | Where |
|---|---|---|---|
| D-23 | 3 Dec 2026 | ~~F65 script sources run JavaScript in QuickJS (rquickjs).~~ **Superseded by D-30.** | — |
| D-24 | Nov 2026 | Tier 1 manifests: `rss`, `torznab`, `json` (JSONPath), `html` (CSS selectors), validated by `schema/source-manifest.v1.json`. Repos are Ed25519-signed; the key is pinned on first add (TOFU). **Implemented** (Milestone 03). | sources.md |
| D-25 | Nov 2026 | Mihon compatibility = shared ids, backups and `index.pb` reading; Enten never runs Mihon APKs or a JVM. Suwayomi is an optional user-run bridge (Later). | mihon-compat.md |
| D-30 | 6 Dec 2026 | **QuickJS / pure JavaScript sources are withdrawn** (security and public perception: people don't trust scripts running on their machine). JSON stays for torrent sources. | t62u answer, t66u |
| D-31 | 6–7 Dec 2026 | **Two tiers.** Tier 1 = declarative JSON manifests (torrent and simple sites, incl. `kind: "ddl"`). Tier 2 = **WASM** (wasmtime component, host functions only, no WASI, fuel + wall-clock + memory limits, compiled locally) is the **only** code tier. Both ship as a signed **`.enten`** zip (`manifest.json`, optional `source.wasm`, icon, `SIGNATURE`); `.enten` was preferred over `.ent`. | t65u, t66u; enten-package.md |
| D-32 | 7 Dec 2026 (accepted) | Unsigned **manual** installs are allowed behind a strong warning; signed packages pin the author key; repo installs pin the repo key; updates must use the pinned key; adding hosts re-prompts. | enten-package.md §5 |
| D-33 | 7 Dec 2026 (accepted) | Authoring: Rust SDK + `enten-source` CLI first; TypeScript compiled into the `.wasm` later. No JavaScript ever runs directly in Enten. | enten-package.md §4 |
| D-34 | 7 Dec 2026 (accepted) | The SDK may ship **generic theme parsers** (CMS families) that name no site. | enten-package.md §4 |
| D-35 | 8 Dec 2026 | **Order:** torrents first (finish the MVP torrent path), then JKAnime (WASM + direct download, v1.x Arc 4). | t69u |
| D-36 | 8 Dec 2026 | Cloudflare / captcha / login sites are deferred ("we'll solve the Cloudflare issues later"). Download-first stays: no streaming from sources. The WASM host runs in-process first (out-of-process is later hardening). | t69u; accepted |
| D-37 | 7 Dec 2026 | Words: **extension** = the installed package (`.enten` or a bare manifest); **source** = one site inside it (an extension can hold several). Manifest `type: "extension"` is renamed **`type: "wasm"`** (schema keeps `extension` as a deprecated alias until the code is renamed). | t67u |
| D-38 | 6 Dec 2026 | **Manual install from a file**: pick or drag a `.enten`, a `.json` manifest, an `enten-sources.json` list or a repo index file; everything goes through the same preview / trust / permission sheet as a URL. | t61u, t62u |
| D-39 | 9 Dec 2026 | The docs live in the repo's `docs/` folder and are replaced wholesale by each docs release; designs (`design/rc-*`, HTML, PNG) live only in the docs zip, never in the repo. | t70u |
