# M17 — Source developer kit, WASM, and Safety+ 

## Goal

Community authors can publish signed repos with `enten-source`. WASM Tier 2 loads in a wasmtime sandbox. Optional ClamAV, blocklist feed, and revocation list land here (Polished Safety).

## Context

- `docs/reference/sources.md`, SPEC §18.7–18.9
- `docs/human/EXTENSIONS.md` §3, §6d, §7
- ROADMAP-POLISHED 第四章

## Scope

**In:** CLI (`init validate test probe bench keygen sign build-index`), fixture record/replay, GitHub template + Actions, docs for authors, WASM loader behind a flag then on by default once stable, permission prompts, ClamAV `clamdscan` when present, signed blocklist URLs in `settings.safety.blocklistUrls`, signed revocation list format (shipped with updates and/or user-subscribed; **no Enten server**).

**Out:** Bundling Nyaa, hosting an official repo, an always-on Enten revocation service.

## Tasks

1. Build `enten-source` from the same `sources` crate as the app.
2. Template repo as SPEC §18.8 plus `CODEOWNERS` and `MAINTAINERS.md`.
3. WASM: wasmtime, `enten:source@1`, 64 MB, 2 s, `host.fetch` only. Prompt on install.
4. ClamAV optional path on macOS/Linux; never bundle the daemon.
5. Blocklist and revocation: verify signatures like repo indexes; disable matching sources or refuse listed infohashes.

## Acceptance criteria

- A new author can follow the docs and publish a signed repo to GitHub Pages using only the CLI (manual dry run).
- A WASM module that calls a non-allowed host fails closed.
- A revoked source id does not run even if still in the user's list.
- `clamdscan` is used when present and skipped cleanly when not.

## Tests

CLI fixture tests. WASM allowlist test (can use a tiny WAT/component fixture). Revocation parser test.

## Verification

```bash
cargo test -p enten-source
cd src-tauri && cargo test sources:: wasm:: safety::
```

## Done when

Roadmap 第四章 "Done when" plus the Safety+ items above.
