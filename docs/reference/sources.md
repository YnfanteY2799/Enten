# Sources and extensions — agent spec

The Sources page (health, order, repositories' trust step, per-source sheet, move titles, share list; F83–F89, v1.8) is specified in `sources-page.md`.

Narrative context: `docs/human/EXTENSIONS.md`. Contracts: `schema/source-manifest.v1.json`, `schema/repo-index.v1.json`, this file, and **`enten-package.md`** (the `.enten` package, the WASM tier and install-from-file; v1.9).

**Words (D-37):** an *extension* is what the user installs (a `.enten` file or a bare `.json` manifest); a *source* is one site inside it. **What is built** (see `../STATUS.md`): Tier 1 manifests, local import, feeds, local and signed remote repos. Everything about `ddl`, `wasm`, `.enten` and install-from-file below is planned.


## Local import (MVP, first-class)

The default way to add a source during development, and a supported path forever, is **local**:

1. **Import a manifest file** — `sources_import_manifest({ path })` reads a `source-manifest.v1.json` from disk, validates it, and installs it. No repo URL required.
2. **Add a local folder repo** — `sources_add_local_repo({ path })` points at a folder that contains `index.min.json` (or unsigned `index.json` with `confirmUnsigned: true`) and manifest files. Useful for developing several sources together.
3. **Dev hot reload** — `sources_watch_local({ path, enabled: true })` watches that folder (or a single manifest) and reloads when files change. Desktop only; off by default in release builds.

A pasted RSS / Torznab URL (`sources_add_feed`) still works. Adding a *remote* signed repo by URL is supported architecture, but it is not required to use Enten, and nothing in MVP assumes a public catalogue exists.

## Remote repos (architecture, F34)

Remote catalogues use a Keiyoushi-style **`index.pb`** (gzip protobuf) or `index.json`. Enten reads `resources.entenUrl` + `entenSha256` and ignores `apkUrl`. One index may serve Mihon and Enten; see `mihon-compat.md` §5. Signed Enten-only `index.min.json` (ed25519 + sha256) remains valid, and is still what a local folder repo and `enten-source build-index` produce. Implement verification in M03 so the path exists. Do not ship a default repo URL. Do not write walkthroughs that publish a Nyaa manifest (or any specific index) to a public host.


## Rules

- Enten ships with **zero** sources. MUST NOT vendor `community.nyaa-si.json` or any other live index into the app binary or default settings.
- `community.nyaa-si.json` in `schema/examples/` is a **community example** for tests and docs only. Tests MUST load it as a fixture the user could have installed, not as a built-in.
- Manifest types in the MVP (Tier 1): `rss`, `torznab`, `json`, `html`. Type **`wasm`** (Tier 2) is parsed and rejected with "not supported yet" until Milestone 17. The older name `extension` is a deprecated alias of `wasm`: accept it on read, never write it (the code still uses `extension` until the v1.9 rename; `CHANGELOG.md` → v1.9 → *Code follow-up*).
- All HTTP from adapters goes through one rate-limited client (`limits.rps`, default 1 req/s per host, Enten clamps internet hosts to ≤ 1 unless the user raises it). Redirects to a host not in `permissions.hosts` (default: host of `endpoints.base`) MUST fail.
- Search: fan out to every **enabled** source that applies to the current mode (`mode === current` OR `mode === "both"`), 4 s timeout per source, 6 s overall, late results stream on `enten:search-results`. Dedupe by lower-case v1 infohash. Keep the best seeder count; `trusted = any`. Rank: match, trusted, seeders, source priority, newest.

## RSS adapter — required mappings

Parse RSS 2.0 / Atom. Map automatically:

- Standard: `title`, `pubDate` / `updated`, `link`, `guid`, `enclosure@url`.
- Namespaced `nyaa:*` (xmlns `https://nyaa.si/xmlns/nyaa`), verified live 27 Nov 2026:
  `seeders`, `leechers`, `downloads`, `infoHash`, `categoryId`, `category`, `size`, `trusted`, `remake`, `comments`.
- `torrent:*` and magnet links if present.
- Boolean fields: `Yes` / `yes` / `true` / `1` are true; `No` / `no` / `false` / `0` / empty are false.
- If `infohash` is present and `magnet` is not, synthesize `magnet:?xt=urn:btih:{infohash}`.
- `size` parses strings like `6.6 GiB`.
- Infohashes are stored lower-case.

## Nyaa (local example only, not bundled, not published)

Live feed shape (27 Nov 2026, America/Santo_Domingo):

`https://nyaa.si/?page=rss&q=frieren&c=1_2&f=0`

Filters: `f=0` no filter, `f=1` no remakes, `f=2` trusted only.

Categories to implement in the example manifest only: anime `1_2` (default), `1_3`, `1_4`; manga/literature `3_1` (default), `3_2`, `3_3`. MUST NOT include Software (`6_*`) or sukebei.

File: `schema/examples/community.nyaa-si.json`.

## Repos

- Remote index: `index.pb` / `index.json` (F34). Local / Enten-only index: `index.min.json`, schema `repo-index.v1.json`.
- On add: TOFU-pin `publicKey`. Later fetches MUST verify ed25519 over JCS (RFC 8785). A changed key is a hard error unless `nextPublicKey` was announced.
- Manifest sha256 MUST match the index entry.
- Unsigned repos: allowed after an explicit confirm (`confirmUnsigned`). Show an "unsigned" badge. Confirm again on every install.
- Adding any repo MUST show a third-party warning (Mihon-style): Enten does not review or endorse it.
- Refresh on launch and every 24 h. Semver updates; new `hosts` or `settings` need confirmation. `minApp` too new → "Needs Enten x.y". `deprecated` offers uninstall.

## Install from a file (MVP addition, D-38)

The user can pick or drag a file onto the Sources page: a `.json` manifest, an `enten-sources.json` list (F88 share), a repo index (`index.min.json` / `index.json`) or a `.enten` package. Every path runs `sources_read_file` → the preview / permission sheet → `sources_install_package` (`enten-package.md` §5, §7). In the MVP only Tier 1 content installs; a `.enten` holding `source.wasm` shows "Needs a later Enten" until Milestone 17.

## WASM (Tier 2, Milestone 17 only)

Full contract: `enten-package.md` §4. wasmtime components, no WASI, host functions only (`fetch` limited to declared hosts, `html`, `json`, `log`, settings), fuel + epoch + 64 MB memory limits, compiled on the user's machine. A WASM source never touches files, the torrent engine or the library. Permission sheet on install and whenever `hosts` grow.

## Rust module sketch

```rust
// src-tauri/src/sources/mod.rs
pub struct SourceEngine { /* pool, http client, rate limiter, cache */ }
impl SourceEngine {
  pub async fn load_manifest(&self, json: &str) -> Result<Manifest, Error>;
  pub async fn test(&self, src: &SourceOrDraft) -> Result<TestResult, Error>;
  pub async fn search(&self, mode: Mode, query: &str, filters: SearchFilters) -> SearchHandle;
  pub async fn latest(&self, source_id: &str, category: Option<&str>) -> Result<Vec<Release>, Error>;
  pub async fn probe(&self, source_id: &str) -> Result<Health, Error>;
}
```

Health (every 15 min, last 24 probes): OK = p50 < 600 ms and no errors; Slow = p50 ≥ 600 ms or a recent timeout; Failing = last 3 failed. Never auto-disable a failing source.

## Direct-download sources (v1.x · F64, F66; revised in docs v1.9)

Enten is **download-first**. Direct-download (DDL) sources exist so a site that offers *download links* (not torrents) can feed the same library. Nothing here streams. Enten still ships **zero** sources of any kind, and the project never publishes or maintains public ones (Yassett keeps a private Nyaa and a private JKAnime source on his own machine; neither is bundled, published or referenced by URL in the app or docs).

Order (D-35): finish torrents first, then JKAnime-style direct downloads in v1.x Arc 4.

### Two ways to build a DDL source

| Tier | Manifest | Code? | When to use |
|---|---|---|---|
| 1 | `type: "json"` or `"html"` + `kind: "ddl"` | no | the site has a JSON index or simple HTML where selectors find the links |
| 2 | `type: "wasm"` + `kind: "ddl"` in a `.enten` | sandboxed WASM | the site needs steps (search page → episode page → mirror list), e.g. JKAnime |

`kind` defaults to `torrent`. A `ddl` result is a list of file links instead of a magnet.

### DDL manifest (Tier 1, F64)

Example: `schema/examples/ddl.json`. The manifest maps `fields.link` (and optionally `episode`, `quality`, `size`) instead of `magnet`. Each link the host receives is `{ host, url, quality?, size?, sha256? }`; `host` names a resolver (`direct` is built in).

- `permissions.hosts` is the network allow-list. A request or redirect outside it fails with `fetch_denied` and is logged in the F14 audit.
- Logins, captchas and Cloudflare challenges are **not supported** (D-36). A site that needs them stays unsupported for now.

### DDL with WASM (Tier 2)

Example manifest: `schema/examples/wasm-ddl.json`. Exports `search`, `latest`, `episodes`, `links` (`enten-package.md` §4). Results are untrusted data: the host validates them, maps them to series with F2 matching, and the module never sees the library, settings of other sources or history.

### Host resolvers (F66)

A resolver turns a file-host page (Mega, MediaFire, Pixeldrain…) into a downloadable URL. Built in: `direct` (plain HTTPS with range requests). Other resolvers are **WASM extensions** with the `resolve(url)` export and their own host list, shared by every source; they come only from repos or files the user adds. (Before v1.9 they were planned as JavaScript; that plan is withdrawn, D-30.)

### Downloading (HTTP transfers)

`http_transfers` (draft in `schema-v5-sources-draft.sql`) runs next to librqbit with the same queue, per-mode limits, pause/resume (HTTP `Range`), bandwidth schedule (F29) and filing. Before filing, the **Safety Check** applies: extension allow-list per mode (anime `.mkv .mp4 .ass .srt`, manga `.cbz .zip .pdf .epub`), MIME sniff, size sanity vs. the declared size, executables and archives-with-executables refused. Torrents are preferred when both exist (`sources.direct.preferTorrents`, default true).

### Distribution and Mihon fit

DDL, WASM and resolver extensions install from the **same repo formats** (`index.pb` with `entenUrl`, or a local `index.min.json`), with `type` and `kind` on each entry (`wasm` entries carry `package`, `packageSha256` and `hosts`). Aniyomi backup mapping (mihon-compat §3.3) matches an Aniyomi source like “JKAnime (es)” to an installed Enten source of the same name + language, so the private JKAnime source maps automatically.
