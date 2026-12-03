# Sources and extensions — agent spec

Narrative context: `docs/human/EXTENSIONS.md`. Contracts: `schema/source-manifest.v1.json`, `schema/repo-index.v1.json`, this file.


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
- Manifest types in the MVP (Tier 1): `rss`, `torznab`, `json`, `html`. Type `extension` (WASM) is parsed and rejected with `minApp` / "not supported yet" until Milestone 17.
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

## WASM (Milestone 17 only)

See SPEC-technical.md §18.9. wasmtime, `enten:source@1`, 64 MB, 2 s CPU, `host.fetch` only, no filesystem, no torrent engine. Permission prompt on install and when hosts grow.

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

## Direct-download and script sources (v1.x · F64–F66, docs v1.1)

Enten is **download-first**. These source kinds exist so a site that offers *download links* (not torrents) can feed the same library. Nothing here streams. Enten still ships **zero** sources of any kind, and the project never publishes or maintains public ones (Yassett keeps a private Nyaa and a private JKAnime source on his own machine; neither is bundled, published or referenced by URL in the app).

### Kinds

| `kind` | Code? | What it returns | Phase |
|---|---|---|---|
| `rss` `torznab` `json` `html` | no | magnets / `.torrent` | MVP (unchanged) |
| **`ddl`** | no | episode/chapter **file links**: a direct `https://…/file.mkv|.mp4|.cbz` or a file-host URL | v1.x (first wave, F64) |
| **`script`** | sandboxed JS | the same results as `ddl`, for sites without a machine-readable index | v1.x (second wave, F65) |
| **`resolver`** | sandboxed JS | turns one file-host link into a downloadable URL (+ headers, size, checksum if known) | v1.x (F66) |

### DDL manifest (`kind: "ddl"`, F64)

Declarative, like the JSON adapter, but the item fields are links instead of magnets.

```json
{
  "id": "user.example-ddl", "name": "Example DDL", "mode": "anime", "lang": "en",
  "kind": "ddl", "version": "1.0.0",
  "domains": ["files.example"],
  "index": "https://files.example/enten-index.json",
  "search": { "url": "https://files.example/search.json?q={query}" },
  "fields": { "title": "$.items[*].title", "episode": "$.items[*].ep", "links": "$.items[*].files" },
  "hosts": ["direct", "mediafire"]
}
```

- `domains` is the network allow-list (replaces `permissions.hosts` for these kinds). A redirect or request outside it fails with `NetworkDenied` and is logged in the F14 audit.
- Each link is `{ host, url, quality?, size?, sha256? }`. `host` names a resolver id (`direct` is built in).
- Example file: `schema/examples/ddl.json`.

### Script sources (`kind: "script"`, F65)

One ES module, `source.js`, next to a manifest block (or exported as `manifest`). It runs in **QuickJS (rquickjs) in a separate worker process**, one context per source:

- **No filesystem, no process, no eval of fetched code, no timers beyond the call budget.** 64 MB heap, 10 s per call, 4 concurrent fetches.
- **API (the whole surface):**

| Call | Notes |
|---|---|
| `enten.fetch(url, { method, headers, body })` | Only `GET`/`POST` to a host in `manifest.domains`. Goes through the shared rate-limited client (`limits.rps`, default 1/s per host). Cookies are per source, in memory, cleared on restart. |
| `enten.html(text)` | Parsed, read-only DOM: `querySelector(All)`, `.text`, `.attr(name)`. No script execution. |
| `enten.json(text)` | Safe parse. |
| `enten.log(...args)` | To the source log (Settings → Logs). Never sent anywhere. |

- **Exports:** `search(query, page)` → `{ results: [{ title, url, episode?, cover? }] }`; `latest(page)` (optional); `episode(url)` → `{ links: [{ host, url, quality?, size? }] }`.
- **Results are untrusted data.** The host maps them to series with F2 matching; the script never sees the library, settings, other sources or the user's history.
- Logins, captchas and Cloudflare challenges are **not supported** (no browser, no WebView). A site that needs them stays unsupported.
- Example file: `schema/examples/script-source.js`. Create Source (F58) can scaffold either kind (`#/Sources/Direct?tab=new`).

### Host resolvers (`kind: "resolver"`, F66)

Separate installable add-ons, **shared by every source**: one community Mega resolver serves every site that links to Mega. Same sandbox and declared-`domains` rule. Export: `resolve(url)` → `{ url, headers?, filename?, size?, sha256?, expiresAt? }`. Built in: `direct` (plain HTTPS with range requests). Others (Mega, MediaFire, Google Drive public links, Pixeldrain…) come from repos the user adds. A resolver receives only the link it must resolve.

### Downloading (HTTP transfers)

`http_transfers` (draft in `schema-v5-sources-draft.sql`) runs next to librqbit with the same queue, per-mode limits, pause/resume (HTTP `Range`), bandwidth schedule (F29) and filing. Before filing, the **Safety Check** applies: extension allow-list per mode (anime `.mkv .mp4 .ass .srt`, manga `.cbz .zip .pdf .epub`), MIME sniff, size sanity vs. the declared size, executables and archives-with-executables refused. Torrents are preferred when both exist (`sources.direct.preferTorrents`, default true).

### Distribution and Mihon fit

DDL, script and resolver packages install from the **same repo formats** (`index.pb` with `entenUrl`, or a local `index.min.json`), with `kind` on each package. Aniyomi backup mapping (mihon-compat §3.3) matches an Aniyomi source like “JKAnime (es)” to an installed Enten source of the same name + language, so the private JKAnime source maps automatically.
