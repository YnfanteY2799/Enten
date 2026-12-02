# Enten schemas

- `source-manifest.v1.json`: JSON Schema (2020-12) for one source manifest (SPEC §18).
- `repo-index.v1.json`: JSON Schema for a repository's `index.min.json` (SPEC §18.8).
- `examples/`: `rss`, `torznab`, `json`, `html`, `extension` manifests and an `index.min.json`. They all validate. Hosts are fictional (`*.example`) except a LAN address, and keys, hashes and signatures are placeholders.

Point your editor at the schema with `"$schema": "<path or URL>/source-manifest.v1.json"` to get completion and inline errors. `enten-source validate` (SPEC §18.7) runs the same schema plus semantic lints.

Mihon / Aniyomi backup field numbers and the `index.pb` layout live in [`../mihon-compat.md`](../mihon-compat.md) (F34), not in these JSON Schemas.
