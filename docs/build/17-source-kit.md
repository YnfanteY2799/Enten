# M17 — Source kit, `.enten` packages, WASM sources and Safety+

> **Revised in docs v1.9 (9 Dec 2026).** QuickJS / JavaScript sources are withdrawn (`../DECISIONS.md` D-30). This milestone now carries the WASM tier, the `.enten` package with code, the Rust SDK + CLI, direct downloads (F64) and resolvers (F66). It starts **after torrents work end to end** (D-35); the first real target is a private JKAnime-style source. Nothing here is in the code yet.

## Goal

A person can write a source in Rust with the SDK, build it with `enten-source` into a signed `.enten`, install it by file or repo, and Enten runs it in a wasmtime sandbox that can only reach the hosts it declared. Direct-download results go through Enten's HTTP downloader and the Safety Check into the library. Optional Safety+ (ClamAV, blocklist, revocation) lands here too.

## Context

- `docs/reference/enten-package.md` (**the contract**: package, signature, WASM limits, host functions, worlds, install sheet, IPC, errors)
- `docs/reference/sources.md` (DDL, resolvers, HTTP transfers), `schema/source-manifest.v1.json`, `schema/repo-index.v1.json`, `schema/examples/wasm-torrent.json`, `wasm-ddl.json`
- `docs/reference/extensions-research.md` (why WASM; Mihon / Aniyomi comparison)
- `docs/reference/SPEC-technical.md` §18.7–18.9, `polished-features.md` F64–F66, F79
- `docs/human/EXTENSIONS.md` §2, §6d, §11–12

## Scope

**In:**
1. **Spike (≈ 1 wk, first):** wasmtime component host with fuel + epoch + memory limits, no WASI; measure binary size per OS; one tiny component calling `fetch`. Decide the open items in `enten-package.md` §8.
2. **Host** `src-tauri/src/sources/wasm/`: WIT worlds `enten:source@1` (torrent), `enten:anime-source@1`, `enten:manga-source@1`; host functions exactly as `enten-package.md` §4 (DNS-checked, host-listed `fetch`; `html`; `json`; `log`; settings). Compile on install, cache by sha256.
3. **`.enten` packages with code:** read, verify `SIGNATURE` (ed25519), pin the author key, install sheet; `sources_install_package` accepts `source.wasm` now.
4. **SDK + CLI:** a Rust crate (`enten-source-sdk`) with generic theme parsers that name no site (D-34) and `enten-source` (`init validate test probe bench keygen sign pack build-index`), fixture record / replay, a repo template + CI. TypeScript-to-WASM authoring comes later (D-33).
5. **F64 HTTP transfers** (`http_transfers` in `schema-v5-sources-draft.sql`): queue, Range resume, limits, Safety Check before filing.
6. **F66 resolvers** as WASM (`enten:resolver@1`), `direct` built in.
7. **Safety+:** ClamAV `clamdscan` when present (never bundled), signed blocklist URLs (`settings.safety.blocklistUrls`), signed revocation list (refuse listed source ids, signer keys or package hashes; no Enten server).

**Out:** JavaScript of any kind running in Enten; native plugins; bundling any source (Nyaa, JKAnime or other); an official or public repo; Cloudflare / captcha / login sites (D-36); streaming; an always-on Enten service.

## Tasks

1. Spike and write the result into `enten-package.md` §8 (limits, sizes, iOS/Pulley note).
2. `wasm/engine.rs` (config), `wasm/host.rs` (host functions), `wasm/limits.rs`, WIT files under `src-tauri/wit/`.
3. Package reader + signature verify + key pinning; reuse the repo ed25519 code from M03.
4. Install sheet in the Sources page (signer, hosts, limits, unsigned warning); updates that add hosts wait for approval.
5. SDK crate + CLI + template; a fictional example extension built from `wasm-ddl.json`.
6. HTTP transfer engine + F79 Series page switch.
7. Resolver world + `direct`.
8. Safety+ items.

## Acceptance criteria

- A module that requests a host not in `permissions.hosts` fails with `fetch_denied` and is logged; so does a redirect off-list and a DNS answer pointing at loopback / private / metadata IPs.
- A module that loops forever stops with `wasm_limit` (`fuel` or `time`); one that allocates past 64 MB stops with `wasm_limit` (`memory`). Enten keeps running.
- A module importing any WASI interface is refused at install with `wasm_unsupported_abi`.
- A `.enten` whose files do not match `SIGNATURE` is refused (`package_signature`); an update signed by a different key is refused unless the user approves (`package_key_changed`).
- An unsigned `.enten` installs only after the strong warning and an explicit accept.
- A DDL result downloads through the HTTP queue, passes the Safety Check and lands in the series folder; an `.exe` disguised as `.mkv` is refused.
- A new author can follow the docs and build, sign and install a source from file using only the CLI (manual dry run).
- A revoked source id or signer key does not run even if still installed. `clamdscan` is used when present and skipped cleanly when not.

## Tests

WAT / tiny component fixtures for: host allowlist, private-IP refusal, fuel, epoch, memory, WASI refusal. Package signature and tamper tests. CLI fixture tests. HTTP transfer resume test against a local server. Revocation parser test.

## Verification

```bash
cargo test -p enten-source
cd src-tauri && cargo test sources:: wasm:: safety::
```

## Done when

All acceptance criteria pass, Yassett's private JKAnime-style source works from a `.enten` file on his machine (never published), and ROADMAP-POLISHED 第四章 "Done when" holds.

---

## v1.52 additions (31 Dec 2026, D-113)

Carried over from `docs/reference/rc22-leftovers.md` and the roadmap report:

1. **Optional Debrid Cache (F185):** opt-in support for **Real-Debrid**, **TorBox**, **AllDebrid**, and **Premiumize** under Settings → Network (off by default). User API keys are stored strictly in the OS keychain (`secret_ref`, never SQLite, `settings.json`, or logs). When enabled, Search, Series, and Home surface `Cached ⚡` badges and download/stream cached items via the F64 Direct HTTP transfer engine — still passing through F31/F121 Safety Check before filing.
2. **Custom mirror / base URL override & adapter version rollback (F179):** per-source mirror URL override with inline *Save & test*, plus 1-click rollback/pin to the previously installed working version of a `.enten` extension.
3. **Keep series readable/watchable after a source dies (F178):** pair M09's backup source failover per title with local-first resilience so removing or losing a source never breaks a series page, downloaded files, reading/watching progress, or future source migration.
