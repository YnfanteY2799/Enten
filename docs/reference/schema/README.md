# Enten schemas

- `source-manifest.v1.json`: JSON Schema (2020-12) for one source manifest (SPEC-technical §18). **The app embeds this file at build time** (`src-tauri/src/sources/manifest.rs` uses `include_str!`), so every change here must stay backward-compatible with the code, and `cargo test` must still pass.
- `repo-index.v1.json`: JSON Schema for a repository's `index.min.json` / `index.json` (SPEC-technical §18.8).
- `examples/` (all validate; hosts are fictional `*.example`, keys/hashes/signatures are placeholders):
  - Tier 1, declarative: `rss.json`, `torznab.json`, `json.json`, `html.json`, `community.nyaa-si.json` (also embedded by a Rust test), `ddl.json` (direct-download links, `kind: "ddl"`).
  - Tier 2, WASM (manifest that travels inside a `.enten` package): `wasm-torrent.json` (`enten:source@1`), `wasm-ddl.json` (`enten:anime-source@1`, the JKAnime pattern).
  - `index.min.json`: a repo index with two declarative entries and one `.enten` package entry.

Vocabulary (v1.9): a **source** is one site; an **extension** is the installed `.enten` package that carries one or more sources. The manifest `type` for code is **`wasm`**. `extension` is still accepted as a deprecated alias only because the current Rust parser uses that name; it goes away when the code is renamed (see `../../CHANGELOG.md`).

The package format, trust flow and WIT host API live in [`../enten-package.md`](../enten-package.md). Mihon / Aniyomi backup field numbers and the `index.pb` layout live in [`../mihon-compat.md`](../mihon-compat.md) (F34).

`enten-source validate` (Milestone 17) runs the same schema plus semantic lints.
