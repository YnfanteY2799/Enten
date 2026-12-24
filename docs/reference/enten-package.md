# `.enten` extensions, the WASM tier and manual install — agent spec

**Docs v1.9 · 9 Dec 2026 · status: decided, not implemented.** Decisions D-30 to D-38 in [`../DECISIONS.md`](../DECISIONS.md). Background and links: [`extensions-research.md`](extensions-research.md). Manifest fields: [`schema/source-manifest.v1.json`](schema/source-manifest.v1.json). Where it fits the roadmap: §9 below.

This file replaces the QuickJS "script source" plan (old F65) and the JS resolvers (old F66 sandbox). Nothing in this file is in the app yet; see [`../STATUS.md`](../STATUS.md).

---

## 1. Words

| Word | Means | Shown in the UI |
|---|---|---|
| **Source** | One site Enten can search (e.g. one language of one site). Has its own health, order, settings. | Almost everywhere: "Sources" |
| **Extension** | The thing you install: one `.enten` package, or one bare `.json` manifest. Holds **one or more sources**. | Only when installing, updating or removing a file |
| **Repository (repo)** | A signed index of extensions at a URL or local folder. | Sources → Repositories |
| **Tier 1** | A declarative manifest: `rss`, `torznab`, `json`, `html`. No code. | "Reads a feed" / "Reads a page" |
| **Tier 2** | A `wasm` manifest + `source.wasm`: code in a sandbox. | "Runs sandboxed code by <author>" |

Manifest `type: "extension"` (v1.8 name) is now **`type: "wasm"`**. The schema still accepts `extension` as a deprecated alias because the current Rust parser uses it; it is removed after the code rename ([`../CHANGELOG.md`](../CHANGELOG.md)).

## 2. Two tiers, one pipeline

- **Results are typed by `kind`:** `torrent` (magnet / `.torrent` / infohash → librqbit) or `ddl` (direct file links → Enten's HTTP downloader, F64). Any tier can return either.
- **A source only finds things.** Enten does every download, the Safety Check (F31), filing and limits. A source never touches files, the library, torrents or other sources.
- **Use Tier 1 when you can.** Torrent indexes, RSS, Torznab and JSON/HTML APIs stay declarative.
- **Tier 2 is for logic** a manifest can't express: tokens, Base64, values hidden in `<script>`, POST chains (the JKAnime pattern; see `extensions-research.md` §2.1).
- **Out of scope for every tier (deferred, D-36):** Cloudflare challenges, captchas, logins that need a browser, stream-only hosts. Enten has no embedded browser and downloads first (no streaming).

**Priority (D-35):** torrent sources first (MVP, Milestone 03 is done in code), then the WASM tier with a JKAnime-style direct-download source (v1.x Arc 4), then, later, anything browser-based.

## 3. The package

A `.enten` file is a **zip** (stored or deflate, no encryption, no symlinks, no absolute or `..` paths; max 20 MB unpacked):

```
example-kawa.enten
├─ manifest.json      required; one manifest (source-manifest.v1). Multi-source: "sources": [...] (v1.x, see §8)
├─ source.wasm        required when type = wasm; forbidden otherwise
├─ icon.png           optional, ≤ 256×256, ≤ 200 KB (falls back to icon.glyph + hue)
├─ README.md, LICENSE optional, shown under "Details"
└─ SIGNATURE          optional JSON, see below
```

`SIGNATURE`:

```json
{ "alg": "ed25519", "publicKey": "ed25519:<base64>",
  "files": { "manifest.json": "<sha256>", "source.wasm": "<sha256>", "icon.png": "<sha256>" },
  "signature": "ed25519:<base64 over the JCS canonical form of {alg, publicKey, files}>" }
```

Same key format and JCS canonicalisation as repo indexes (`repo-index.v1.json`, already implemented in `src-tauri/src/sources/repo.rs`). Every file in the zip except `SIGNATURE` must be listed; extra files fail. `manifest.wasm.sha256` must equal the hash of `source.wasm`.

A **bare `.json` manifest** is still a valid extension for Tier 1 (that's what `sources_import_manifest` installs today). A `wasm` manifest is only accepted inside a `.enten`.

## 4. The WASM contract

**Runtime:** `wasmtime`, WebAssembly **components**, Cranelift only. The host is written once in Rust (`src-tauri/src/sources/wasm/`, planned).

**Engine config (MUST):** no WASI at all (no files, clock, random, env, sockets, stdio); no threads, GC, 64-bit memories, exceptions, or component-model async/streams/resources; Spectre mitigations on (default); fuel **and** epoch interruption on.

**Per call limits (defaults, tunable after the spike):** 64 MB memory, 2 s CPU (fuel) and a 10 s wall-clock epoch deadline per export call, 30 s for a whole `links` flow, at most 40 `fetch` calls per export call, 5 MB per response, 5 redirects.

**Compile locally:** Enten compiles `source.wasm` itself and caches the result under app data, keyed by its sha256. Precompiled artifacts (`.cwasm`) inside a package are refused. wasmtime is pinned and updated as soon as a security advisory lands (watch RustSec in CI).

**Host functions (the only things a module can call):**

| Import | Rule |
|---|---|
| `fetch(req) -> resp` | `http`/`https` only; host must be in `permissions.hosts`; **loopback, private, link-local, CGNAT and metadata IPs refused after DNS resolution and again on every redirect**; redirects off the list fail; per-source rate limit (`limits.rps`) and cookie jar (memory only); size/redirect/count caps above; no `Authorization`/`Cookie` from settings unless the setting is declared `secret` for that header |
| `html-select(doc, css) -> list<node>` / `node-attr`, `node-text` | parsing happens in the host (`scraper`, already a dependency) |
| `regex-captures(text, pattern)` | host `regex` crate (linear time) |
| `json-path(text, path)` | host `serde_json_path` (already a dependency) |
| `base64-decode` / `base64-encode` | host |
| `setting(key) -> option<string>` | this source's own settings only; secrets never logged |
| `log(level, msg)` | to the per-source console (F58) and the audit (F14), rate-limited |

Later host helpers (so every source shares them, like Aniyomi's extractor libs): AES-CBC/GCM decrypt, JS `p.a.c.k.e.r` unpack, m3u8 parse.

**Worlds (WIT sketch; names settle in the spike):**

```wit
// enten:source@1 — torrent-shaped, unchanged from SPEC-technical §18.9: search, latest, probe
world anime-source {                       // enten:anime-source@1
  import host;
  export info:     func() -> source-info;
  export filters:  func() -> list<filter>;                 // Header, Select, Text, CheckBox, TriState, Sort (Mihon's set)
  export search:   func(q: string, page: u32, f: list<filter-value>) -> result<series-page, source-error>;
  export latest:   func(page: u32) -> result<series-page, source-error>;
  export details:  func(id: string) -> result<series, source-error>;
  export episodes: func(id: string) -> result<list<episode>, source-error>;
  export hosters:  func(episode-id: string) -> result<list<hoster>, source-error>;   // mirrors
  export links:    func(h: hoster) -> result<list<file-link>, source-error>;       // https url, quality, size?, headers, expires?
  export probe:    func() -> result<probe-result, source-error>;
}
// enten:manga-source@1 — same shape with chapters and pages
// enten:resolver@1 (F66, later) — export resolve: func(url: string) -> result<list<file-link>, source-error>;
//   one resolver per file host (Mega, MediaFire…), shared by every source; own host list, same limits
```

Only strings, numbers, lists, options, records, variants. Every result is validated by the host (types, sizes, `https` only, control and bidi-override characters stripped) before it reaches the UI or a downloader.

**Authoring (D-33):** Rust SDK crate + `enten-source new|build|test|pack|validate` first. TypeScript compiled into the `.wasm` (JS engine inside the module, jco or Javy) later. The SDK ships **generic theme parsers** (CMS families such as a Madara-style WordPress manga theme) that name no site (D-34). Enten publishes no sources and no repo.

## 5. Installing: all paths end in the same sheet

| Entry point | Accepts |
|---|---|
| Sources → **Add → From file** (button) or **drag a file onto the Sources page** | `.enten`, a bare manifest `.json`, an `enten-sources.json` list (F88), a repo `index.min.json` / `index.json` |
| Sources → Repositories → paste URL | a repo index URL (implemented today, without the sheet) |
| Sources → Available → Install | an entry from an added repo |

Enten sniffs the file by content, not by its name. Nothing is installed or fetched until the user confirms.

**The preview sheet ("Look before you install") shows:**

1. Name, version, mode (anime **or** manga, never both in one source list), languages, content warning.
2. **Who:** signed → author key fingerprint (first 16 hex in groups of four) and "same author as …" if known; repo-pinned → the repo name; **unsigned → "Anyone could have written this."**
3. **What runs:** "Reads a feed" (Tier 1) or "Runs sandboxed code" (Tier 2).
4. **Hosts it can reach**, every one, plainly. Nothing else is reachable.
5. **What it can never do:** read your files, library, other sources or passwords; start downloads by itself.
6. For a list or index file: every extension in it, with checkboxes (none pre-ticked for unsigned ones).

**Trust rules (D-32):**

- **Unsigned manual install is allowed**, Tier 1 and Tier 2, behind the strong wording plus a deliberate step: a "I understand this code isn't checked by anyone" toggle for Tier 2; Tier 1 needs only the confirm. The extension is labelled *Unsigned* everywhere.
- **Signed manual install:** the author key is pinned on first install (TOFU), like repo keys today.
- **From a repo:** the repo key is pinned when the repo is added (implemented). Packages from that repo must match the index `packageSha256`.
- **Updates:** must be signed by the pinned key (author or repo). A different key = a new extension, not an update. An unsigned extension can only be replaced by a manual install.
- **Re-prompt** when an update adds a host, changes `type`/`kind`, or adds a source.
- **Revocation:** a repo index entry with `deprecated` offers uninstall; a user-subscribed revocation list (Polished) can switch an extension off.

## 6. Security posture (say it honestly in the UI and docs)

- WASM shrinks what a source can touch to the host functions above. It is not "safe because WASM": the runtime has had sandbox-escape bugs (`extensions-research.md` §5.2). Hence the minimal config, local compile and fast updates.
- No sandbox stops a malicious author from misusing what it was granted: the host list limits **where** data can go, not whether. So a module only ever sees the query, its own settings and the responses it asked for.
- Optional hardening later: run modules in a low-privilege helper process.

## 7. IPC (`sources_read_file` and `sources_install_package` built 24 Dec 2026, Tier 1; full shapes in `ipc.md`)

| Command | Args | Returns |
|---|---|---|
| `sources_read_file` | `{ path: string }` | `InstallPreview` (`kind: "package" \| "manifest" \| "list" \| "index"`, entries, signer, hosts, warnings) — reads only, installs nothing |
| `sources_install_package` | `{ path: string; pick?: string[]; acceptUnsigned?: boolean }` | `Source[]` |
| `sources_permissions` | `{ id: string }` | `{ tier: 1 \| 2; hosts: string[]; signer?: string; unsigned: boolean }` (F86 summary) |

Errors: `package_invalid`, `package_signature`, `package_unsigned_needs_confirm`, `package_key_changed`, `wasm_unsupported_abi`, `wasm_compile_failed`, `wasm_limit` (`details.limit: "fuel" \| "time" \| "memory" \| "fetches"`), `fetch_denied` (`details.reason: "host" \| "private_ip" \| "scheme" \| "redirect"`).

## 8. Open items (decide during the spike)

- Multi-source packages: one manifest with `sources: [...]` vs one manifest per source inside the zip.
- Component model vs a JSON-in/JSON-out core-module ABI, if component tooling or advisories disappoint (`extensions-research.md` §9).
- Exact default limits; binary size cost of wasmtime on each OS; Android tier; iOS needs the Pulley interpreter.

## 9. Roadmap placement

| When | What |
|---|---|
| **MVP** (now) | Tier 1 only. Add **From file / drag-and-drop** for `.json` manifests, `enten-sources.json` and repo index files through the preview sheet. `.enten` packages holding only a manifest may be accepted too. |
| **v1.x Arc 4** (after torrents work end to end) | Milestone 17 becomes "Source kit + WASM": spike → host + WIT → `.enten` with `source.wasm` → SDK/CLI → a private JKAnime-style source → F64 DDL downloads → F66 resolvers as WASM. |
| **Later** | TypeScript authoring, out-of-process host, browser-based sites (Cloudflare, captchas, logins). |
