# M03 — Sources engine (Tier 1)

> **Status (docs v1.9, 9 Dec 2026):** built and hardened in code (see `../STATUS.md`). Two v1.9 follow-ups belong here: **task 11** (rename the manifest type `extension` → `wasm`) and **task 12** (install from a file, Tier 1 only). Do not redo tasks 1–10.

## Goal

Enten can load manifests, talk to RSS / Torznab / JSON / HTML sources, test a feed, add a repo, and aggregate search results by infohash. No official or bundled source.

## Context

- `docs/reference/sources.md`
- `docs/reference/schema/source-manifest.v1.json`
- `docs/reference/schema/repo-index.v1.json`
- `docs/reference/schema/examples/` (fictional examples **and** `community.nyaa-si.json` as an optional live/fixture test, not a builtin)
- `docs/reference/ipc.md` source/search commands
- SPEC-technical.md §6 and §18

## Scope

**In:** manifest loader, four adapters, rate limiter, health probe, repo index verify (ed25519 + sha256), aggregation, IPC listed for M03, fixture tests.

**Out:** Sources UI (M06/M07), the WASM runtime and `.enten` packages with code (M17), Safety (M05), publishing CLI (M17). Do not create or publish a public source repo as part of this milestone.

## Tasks

1. `src-tauri/src/sources/manifest.rs` — validate JSON against the schema. Reject unknown types except `wasm` (and its deprecated alias `extension`), which are parsed and refused as "not supported yet — Milestone 17".
2. HTTP client with per-host rate limit, `timeoutMs`, ETag / If-Modified-Since, backoff on 429/5xx, 60 s cache. Host allowlist from `permissions.hosts`.
3. Adapters:
   - `rss` including the Nyaa mappings in `sources.md` (Yes/No, synthesized magnet, `nyaa:*` fields).
   - `torznab` (`t=search`, `t=caps` on Test).
   - `json` (JSONPath).
   - `html` (CSS selectors).
4. Persistence in `repos` and `sources` (mode may be `both`). User-pasted feeds get an id like `user.rss.<stable-hash>`.
5. Implement all M03 commands in `ipc.md`. `search_query` streams `enten:search-results`.
6. Aggregation rules in `sources.md` / SPEC §6.5. Items without infohash: do not merge across sources.
7. Tests MUST use recorded fixtures (`enten-source` does not exist yet — store raw XML/JSON/HTML under `src-tauri/src/sources/fixtures/`). Include a Nyaa-shaped RSS fixture based on the documented xmlns (do not require live network in default `cargo test`). An optional `#[ignore]` live test may call the real Nyaa URL with a browser User-Agent.
8. When adding a **remote** repo, pin `publicKey` and require `confirmUnsigned` for unsigned repos.
9. **Local import (required in MVP):** implement `sources_import_manifest`, `sources_add_local_repo`, and `sources_watch_local` (see `ipc.md` and `sources.md`). A user must be able to add a source from a file or a folder on disk with no URL and no public host. Unsigned local folders use the same `confirmUnsigned` confirm. Hot reload is desktop-only and may be compiled out of release builds, but the command must exist in dev.
10. A Nyaa-shaped fixture may live under `src-tauri/src/sources/fixtures/` for tests. If the user keeps a personal manifest on disk, that is their file — never copy it into the shipped app, never add a "Publish this" action, and never document a public Nyaa repo URL.

11. **(v1.9) Rename `extension` → `wasm`.** Exact steps and checks: `../CHANGELOG.md` → v1.9 → *Code follow-up*. Keep reading `extension` as an alias; write only `wasm`; widen the SQLite CHECK with a **new** migration (never edit `0001_init.sql`).
12. **(v1.9) Install from a file, Tier 1 only. Done 24 Dec 2026** (`sources/package.rs`; a signed `.enten` pins its author key, migration `0013_source_signer`). `sources_read_file` → preview → `sources_install_package` (`ipc.md`, `enten-package.md` §5). Accept a `.json` manifest, an `enten-sources.json` list, a repo index, and a `.enten` zip that holds only manifests. A `.enten` holding `source.wasm` is previewed and refused with "Needs a later Enten". Unsigned → strong warning + `acceptUnsigned`. No new crate for WASM.

13. **A repository's key change asks again. Done 25 Dec 2026** (`repo.rs` `refresh_remote_url` notes each failure, `trust_key`; migration `0014_repo_refresh`; `repos_trust_key`, `ipc.md`). A changed key is still a hard stop unless announced as `nextPublicKey`; the user may trust the new one only after seeing it, and only that exact key is pinned.

## Acceptance criteria

- Schema-invalid manifests are rejected with a clear `IpcError`.
- RSS fixture with `nyaa:infoHash` and `nyaa:trusted>Yes</…>` produces lower-case infohash, `trusted: true`, and a magnet.
- Parallel search of two fixtures that share an infohash returns one merged row with a source count of 2.
- Host not on the allowlist is not requested.
- No source is present on a fresh install.
- A local manifest file can be imported and then searched without any repo URL.
- A local folder repo can be added (unsigned only with `confirmUnsigned`).
- `sources_watch_local` reloads a changed fixture manifest in dev (unit or integration test with a temp dir is enough).
- (v1.9) A manifest with `type: "wasm"` and one with `type: "extension"` both pass the schema and are refused with the same `unsupported_source` error ("not supported yet"); a stored source round-trips as `wasm`.

## Tests

Fixture tests per adapter; aggregation tests; allowlist test; unsigned-repo test (must fail without `confirmUnsigned`).

## Verification

```bash
cd src-tauri && cargo test sources::
```

## Done when

Acceptance criteria pass with **no** bundled default sources.
