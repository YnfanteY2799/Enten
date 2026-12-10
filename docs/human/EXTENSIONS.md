# Enten 淵天 — Extensions and Safety

*How sources get made, how a community keeps them, and where the virus check actually belongs.*

> **Companion to SPEC v1.9 · RC-13 · Dec 9, 2026 · owner: Yassett Jimenez** (v1.9: no JavaScript sources; code sources are WASM in a signed `.enten` file; you can install from a file — see §12)
> This is the readable version of the extension model and the Safety Check. The contracts (manifest schema, repo index, CLI, WASM sketch) still live in **[SPEC-technical.md](../reference/SPEC-technical.md) §6 and §18** and **[schema/](../reference/schema/)**. When this file *refines* the spec, it says so, and [§9](#9-what-this-changes-in-the-spec) lists the sections to update.
> Also: **[SPEC.md](SPEC.md)** · **[ROADMAP-MVP.md](ROADMAP-MVP.md)** · **[ROADMAP-POLISHED.md](ROADMAP-POLISHED.md)**
> Agent-ready contracts and build order: **[AGENTS.md](../AGENTS.md)** · `docs/reference/safety.md` · `docs/build/05-safety-check.md`

---

## In 60 seconds

**Yes, Enten can work like Mihon** — empty app, you add a file or a repository URL, a community (not you) maintains the catalogue. Your first source can be Nyaa (`nyaa.si`), and you do not have to keep writing the others.

**The one big difference:** Mihon extensions are Android APKs, which is Kotlin running with broad access to the app. Enten is a Tauri app on Windows, macOS, Linux and later Android (iOS is even stricter), so it cannot load native plugins the same way. Most sites, including Nyaa, are just a **JSON manifest** (Tier 1). Sites that need real logic later get a **sandboxed WASM module** (Tier 2). No APKs, no native code from the internet.

**About the virus check.** Your friends are right that torrents can carry junk — but the risk is in the *downloaded files*, not in the Nyaa source. A Nyaa manifest is a recipe for reading an RSS feed. It never touches a video. So the **Safety Check lives in Enten itself** and runs for every source, not inside the Nyaa plugin.

**What "cleaning" actually means.** You do not "clean" a video. Enten skips the suspicious extras (the `.exe`, the fake `ep01.mkv.exe`, the "codec pack"), checks that a media file really is media, and never auto-opens anything that isn't. It is not an antivirus, and it will not pretend to be one.

**Who owns what.** You ship the app, the SDK, a repo template and the docs. The community owns the repositories. Enten ships **zero sources**, including Nyaa, even if you write the first version.

---

## Contents
1. [Like Mihon, on purpose](#1-like-mihon-on-purpose)
2. [Two tiers of extension](#2-two-tiers-of-extension)
3. [A community, not a one-person catalogue](#3-a-community-not-a-one-person-catalogue)
4. [Write a Nyaa source in about 15 minutes](#4-a-nyaa-shaped-manifest-for-local-use-only)
5. [The virus is in the files, not the extension](#5-the-virus-is-in-the-files-not-the-extension)
6. [The Safety Check](#6-the-safety-check)
7. [When it gets built](#7-when-it-gets-built)
8. [Questions you are probably asking](#8-questions-you-are-probably-asking)
9. [What this changes in the SPEC](#9-what-this-changes-in-the-spec)
10. [Mihon compatibility (F34)](#10-mihon-compatibility-f34)
11. [Sites with download links](#11-sites-with-download-links-ddl-sources-wasm-sources-and-host-resolvers-v11-revised-v19)
12. [What changed on 6–9 Dec 2026](#12-what-changed-on-69-dec-2026-docs-v19)

---

## 1. Like Mihon, on purpose

> **TL;DR** Mihon ships empty. You add a community repo URL, then install extensions from that list. Enten copies that shape exactly. It does *not* copy APKs, because Enten has to run on more than Android.

**How Mihon actually does it** (short and accurate, as of late 2026):

- Mihon itself **does not have, associate with, or provide** any repositories or extensions. A fresh install has an empty list. This is official: the [Mihon extensions FAQ](https://mihon.app/docs/faq/browse/extensions) says so, and warns that third-party extensions have *full access to the app* and may contain malware.
- A **repository** (Mihon now calls it an *extension store*) is a hosted catalogue. You paste its URL under Settings → Browse → Extension stores. The popular community one is [Keiyoushi](https://github.com/keiyoushi/extensions), whose README currently points apps at `https://github.com/keiyoushi/extensions/raw/repo/index.pb`. (Older guides mention `index.min.json`; that file is now a placeholder telling outdated apps to update. Enten is not Mihon, and Enten keeps its own signed `index.min.json` format from SPEC §18.8.)
- Each Mihon extension is an **Android APK**. Mihon downloads it, checks the package and the store's signing key, and loads Kotlin `Source` classes from it. Updates only come from a store whose signing key matches.

**What Enten copies, happily:**

- The app ships with **no sources and no official repo**.
- The user pastes a repo URL, browses a catalogue, then installs, updates or removes plugins.
- Repos are signed, and a third-party repo gets a clear warning before you add it.
- A community, not the app author, keeps the catalogue alive.

**What Enten does differently, on purpose:**

| | Mihon | Enten |
|---|---|---|
| Platform | Android | Windows, macOS, Linux, then Android; iOS later and carefully |
| What you install | A signed APK of Kotlin code | A signed JSON manifest (Tier 1), or later a WASM module (Tier 2) |
| How much it can do | Runs inside the app, with broad access | Returns search results and metadata only. No files, no torrent engine, no keychain except its own settings |
| Catalogue format | `index.pb` (gzip protobuf; older `index.min.json` is now a placeholder) | The same `index.pb` / `index.json` for remote repos (F34), with an Enten package URL next to any APK URL so one index can serve both apps. Local repos still use signed `index.min.json` (ed25519) |
| iOS | Not applicable | Apple does not let App Store apps load extra native code. Declarative manifests still work; WASM on iOS is a later, interpreter-only problem |

The Mihon model is right for a Kotlin-on-Android reader. It is the wrong packaging for a cross-platform torrent client. The *ecosystem* shape — empty app, community repos, you don't maintain every site — is the part worth copying.

<details>
<summary>The nerdy details</summary>

- Mihon also supports "private" APKs (kept in the app's data directory) and "shared" ones (installed to the system so forks can share them). Enten has no equivalent: a plugin is just files inside Enten's config, one app at a time.
- Mihon checks a library version baked into the extension's `versionName` (`LIB_VERSION_MIN`…`MAX`) and a per-store signing key. Enten's equivalents are `minApp` on the manifest, `schema: 1`, and for WASM `abi: "enten:source@1"`, plus the repo's pinned ed25519 key.
- This document does not endorse Keiyoushi or any other repo. It is cited only as a real example of the pattern.
</details>

---

## 2. Two tiers of extension

> **TL;DR** Start with a JSON file. Nyaa fits this. Only reach for WASM when a site needs real logic (signed tokens, multi-step logins, weird pagination). In both cases the extension **returns search results**. It never downloads, scans or opens a file.

```mermaid
flowchart LR
  U[You search "Frieren"] --> E[Enten core]
  E --> T1[Tier 1 manifest]
  E --> T2[Tier 2 WASM]
  T1 -->|HTTP, declared hosts only| Site[Index site]
  T2 -->|host.fetch, same rules| Site
  Site --> T1
  T1 -->|title, magnet, infohash, flags| E
  T2 -->|the same shape of results| E
  E --> S[Safety Check]
  S --> D[librqbit downloads the media]
```

**Tier 1 — a declarative manifest.** This is the default, and it is what the MVP ships. You describe *where* to request and *how* to read the answer:

- `rss` — an RSS/Atom feed (this is Nyaa)
- `torznab` — a Jackett/Prowlarr you already run
- `json` — a JSON API, fields via JSONPath
- `html` — a web page, fields via CSS selectors

No code runs. Enten fills in the URL templates, fetches through its own rate-limited client, and parses the response. The published schema is [`schema/source-manifest.v1.json`](../reference/schema/source-manifest.v1.json).

**Tier 2 — a WASM component** (v1.x Arc 4, after torrents work; full contract in [`enten-package.md`](../reference/enten-package.md)). It ships inside a signed **`.enten`** file. For sites a template cannot describe. The module is a WebAssembly *component* (`enten:source@1`) and runs in [wasmtime](https://wasmtime.dev/) with the lights off:

- only the hosts listed in `permissions.hosts`
- no filesystem
- no sockets of its own — the only network call is `host.fetch`, which Enten allowlists, rate-limits and caches
- no access to the torrent engine, the library, the keychain (except the source's own settings), or other plugins
- fuel, time and memory caps (64 MB and 2 s of CPU per call by default)
- no WASI at all: no clock, files, environment or random of its own

The user sees a **permission prompt** the first time a WASM source is installed ("this source may contact `example.org`"), and again if an update adds hosts.

**What any extension may do**

- Search, list latest releases, and return title, size, seeders, magnet / torrent URL / infohash, dates, categories, and trust flags
- Read its own user settings (API key, "trusted only", a mirror)

**What it must never do**

- Touch downloaded files, the library folders, or the SQLite database
- Start, pause or inspect torrents
- Talk to a host that is not on its list (redirects off-list fail)
- Run after Enten has taken the magnet — from that point on, it is the app's job

<details>
<summary>The nerdy details</summary>

- The WIT world is already sketched in SPEC-technical.md §18.9 (`search`, `latest`, `probe`, plus `host.fetch` / `setting` / `log`). This document does not change that ABI; it just states the capability boundary in product language.
- iOS is why native plugins are off the table: App Store apps cannot load extra unsigned native code, and a JIT is a problem. Tier 1 works everywhere. If WASM ever lands on iOS, it would have to be an interpreter path (Wasmtime's Pulley is the usual candidate), and that is a research item for the iOS plan, not a promise.
- Android can run wasmtime more comfortably, but we still do not load native `.so` plugins from a repo. Same two tiers on every OS, so a source you install on your laptop is the same one on your phone.
- `type: "wasm"` exists in the schema (the older name `extension` still reads as an alias); the loader waits for Milestone 17.
- JavaScript in a sandbox (QuickJS) was the v1.1 plan for code sources. It was dropped on 6 Dec 2026: people don't trust scripts running on their machine, and one sandbox model (WASM) is easier to explain and audit.
</details>

---

## 3. A community, not a one-person catalogue

> **TL;DR** You ship a toolbox, not a library of sites. Today you add sources from a file or a folder on your machine. Later, the same toolbox can back a signed community repo — maintained by whoever hosts it, not by you. There is no official catalogue, and these docs do not walk through publishing a Nyaa source.

**The split, written on the wall:**

| You (Enten) ship | The community owns |
|---|---|
| The app | The repos, and every source in them |
| The `enten-source` CLI (same code the app uses) | What they list, who can merge, when to deprecate |
| The GitHub repo template + CI | Their signing key (it never lives on your machine) |
| The schema, the docs, this file | The day-to-day "Nyaa changed a field" work |
| The Safety Check, for every source | Optional blocklists or revocation feeds they may publish |

Enten has **no official repository** and does not review, host or endorse community ones. That is already in SPEC §6.1 and §20. For now, develop and use sources locally. Keep a personal manifest on disk if you want; do not bundle it, and do not treat these docs as a guide to publishing a Nyaa (or any specific) index.

**A repo looks like this** (from SPEC §18.8, plus a couple of community-hygiene files this document adds):

```
repo/
  sources/<id>.json              one manifest per source
  fixtures/<id>/                 recorded responses for CI
  CODEOWNERS                     who may approve each source
  MAINTAINERS.md                 humans, not just git paths
  README.md                      legal note + "paste this URL in Enten"
  .github/workflows/publish.yml  validate → fixture tests → sign → Pages
```

CI does four jobs, in this order:

1. `enten-source validate sources/ --strict` — schema + lints
2. `enten-source test sources/ --fixture fixtures/` — offline, deterministic, no hammering the live site
3. A weekly `enten-source probe` on a schedule, which reports and never blocks a publish
4. On `main`: sign with `ENTEN_SIGNING_KEY`, `build-index`, publish `index.min.json` to GitHub Pages

That remote flow is the later ecosystem shape. It is optional. The MVP path is Sources → Import a file or Add a local folder, with no URL required.

**Versioning and compatibility** already in the spec, kept here in one place:

- Manifest `version` is semver. Enten offers an update when the index is newer (refresh on launch and every 24 h).
- New `hosts` or `settings` need a fresh confirmation.
- `minApp` too new → the row says "Needs Enten x.y".
- WASM also carries `abi: "enten:source@1"`. A future `@2` is a different world; old modules keep running on `@1`.
- A `deprecated` entry offers to uninstall. The `id` never changes; a rename is just a new `name`.

**Trust on first use.** Adding a repo pins its `publicKey`. A surprise key change is a hard stop, unless the old key announced `nextPublicKey`. Unsigned repos work, but they look unsigned and ask on every install.

<details>
<summary>The nerdy details</summary>

- Signatures are ed25519 over JCS (RFC 8785). Each plugin's sha256 in the index must match the file.
- `CODEOWNERS` and `MAINTAINERS.md` are a refinement: the template in §18.8 does not list them yet. They are how "the community maintains it" becomes a real workflow (reviews cannot sneak in under someone else's source id).
- A kill-switch / revocation list is described in [§6](#6d-supply-chain-safety) and belongs in the Polished phase. It is a signed list, not an Enten-run server.
</details>

---

## 4. A Nyaa-shaped manifest, for local use only

> **TL;DR** Some public RSS feeds already carry seeders, an infohash and trusted/remake flags. That shape is a Tier 1 `rss` manifest. This section is a **local, personal example** so you can exercise the adapter. It is not shipped in Enten, and it is not a walkthrough for putting that manifest on the public internet.

The feed is real. It was fetched on **27 Nov 2026 (America/Santo_Domingo)** as:

`https://nyaa.si/?page=rss&q=frieren&c=1_2&f=0`

The document root is `xmlns:nyaa="https://nyaa.si/xmlns/nyaa"`. Each item carries the namespaced fields below (values are from that live feed and a second request with `f=2`, "Trusted only").

| Field | What it is | Example |
|---|---|---|
| `<title>` | Release name | `[SubsPlease] … (1080p)` |
| `<link>` | The `.torrent` file | `https://nyaa.si/download/2160092.torrent` |
| `<guid>` | The view page | `https://nyaa.si/view/2160092` |
| `<pubDate>` | RFC 2822 date | `Sat, 12 Sep 2026 15:45:00 -0000` |
| `<nyaa:seeders>` / `<nyaa:leechers>` / `<nyaa:downloads>` | Counts | `37` / `9` / `1749` |
| `<nyaa:infoHash>` | Lower-case v1 hex | `ef3e7ad1b12bdd9fc341691d8866cd1fa8374a4b` |
| `<nyaa:categoryId>` / `<nyaa:category>` | Category | `1_2` / `Anime - English-translated` |
| `<nyaa:size>` | Human size | `6.6 GiB` |
| `<nyaa:trusted>` | `Yes` or `No` | `No` on the unfiltered search; `Yes` with `f=2` |
| `<nyaa:remake>` | `Yes` or `No` | `No` |
| `<nyaa:comments>` | Count | `0` |

The RSS adapter already maps `nyaa:*`, `torrent:*` and enclosures automatically (SPEC §18.1). It should also treat `Yes`/`No` as booleans, and build `magnet:?xt=urn:btih:{infoHash}` when the feed gives an infohash but no magnet. Those two sentences are a small refinement; see [§9](#9-what-this-changes-in-the-spec).

**Filters and categories**, from Nyaa's own help page the same day:

| `f=` | Meaning |
|---|---|
| `0` | No filter |
| `1` | No remakes |
| `2` | Trusted only |

| `c=` | Label | Enten mode |
|---|---|---|
| `1_2` | Anime · English-translated | anime, on by default |
| `1_3` | Anime · Non-English-translated | anime |
| `1_4` | Anime · Raw | anime |
| `3_1` | Literature · English-translated | manga, on by default |
| `3_2` | Literature · Non-English-translated | manga |
| `3_3` | Literature · Raw | manga |

Leave out Anime Music Videos (`1_1`), live action, pictures, audio, and **Software** (`6_*`). Software categories are how a feed accidentally includes applications and games. Other hosts are separate sources, and 18+ sources stay behind the existing opt-in.

### The local walkthrough

```bash
# 1. Create a manifest on your machine (name it however you like)
enten-source init --type rss --mode both my-local-rss
#    writes my-local-rss.json, a fixtures/ folder and a README

# 2. Edit the file so it looks like the example below, then:
enten-source validate my-local-rss.json --strict

# 3. Optional: talk to the live feed once, with Enten's rate limiter:
enten-source test my-local-rss.json --query "frieren" --category 1_2 --live
#    you want a table of titles, infohashes, sizes, seeders

# 4. Record those responses so tests never need the network:
enten-source test my-local-rss.json --query "frieren" --category 1_2 --record fixtures/my-local-rss
```

Then, in Enten: **Sources → Import a file** (or add the folder as a local repo). Dev mode can hot-reload the file when you edit it. You have now *added* a source on your computer, not *bundled* one, and not published one.

The generic `enten-source keygen` / `sign` / `build-index` commands remain part of the toolbox for a repo someone may host later. Do not use this example as a reason to put a Nyaa index on a public host.

### A working manifest

This is a concrete local example, not a fictional `*.example` stand-in. It is **not** shipped inside Enten and is **not** something these docs ask you to publish. Icons stay a glyph + hue; no site logos, per the spec.

```json
{
  "$schema": "schema/source-manifest.v1.json",
  "schema": 1,
  "id": "community.nyaa-si",
  "name": "Nyaa",
  "description": "Anime and literature RSS from nyaa.si. Community-maintained; not bundled with Enten.",
  "version": "1.0.0",
  "minApp": "0.6.0",
  "mode": "both",
  "lang": "multi",
  "type": "rss",
  "nsfw": false,
  "icon": { "glyph": "Ny", "hue": 12 },
  "homepage": "https://nyaa.si/",
  "endpoints": {
    "base": "https://nyaa.si",
    "search": "{base}/?page=rss&q={query}&c={category}&f={setting.filter}",
    "rss": "{base}/?page=rss&c={category}&f={setting.filter}"
  },
  "categories": [
    { "id": "1_2", "label": "Anime · English-translated", "mode": "anime", "default": true },
    { "id": "1_3", "label": "Anime · Non-English-translated", "mode": "anime" },
    { "id": "1_4", "label": "Anime · Raw", "mode": "anime" },
    { "id": "3_1", "label": "Literature · English-translated", "mode": "manga", "default": true },
    { "id": "3_2", "label": "Literature · Non-English-translated", "mode": "manga" },
    { "id": "3_3", "label": "Literature · Raw", "mode": "manga" }
  ],
  "settings": [
    {
      "key": "filter",
      "label": "Filter",
      "type": "select",
      "default": "0",
      "options": [
        { "value": "0", "label": "No filter" },
        { "value": "1", "label": "No remakes" },
        { "value": "2", "label": "Trusted only" }
      ]
    }
  ],
  "permissions": { "hosts": ["nyaa.si"] },
  "capabilities": [
    "search", "rss", "infohash", "magnet", "torrent",
    "seeders", "leechers", "size", "trusted", "categories"
  ],
  "limits": { "rps": 1, "timeoutMs": 4000, "cacheSec": 60, "pollMinMin": 15 }
}
```

Trust flags, as Enten should use them:

- `trusted = Yes` → the result's **trusted** badge, and it satisfies a "trusted only" rule or source setting.
- `remake = Yes` → a **remake** badge. Auto-download skips remakes unless the user says otherwise. The `f=1` filter already asks Nyaa to hide them; this is the belt-and-braces version when the flag is present on an unfiltered feed.

<details>
<summary>The nerdy details</summary>

- Nyaa's RSS `<atom:link>` currently points at `https://nyaa.si/?page=rss` without the query, even on a search feed. Use the URL Enten requested, not that self-link, for caching keys.
- Sizes in the feed are strings like `6.6 GiB`. The built-in `size` transform already parses those.
- Infohashes observed today are 40-character SHA-1 (v1). Lower-case them before merging, as §6.5 already requires.
- If Nyaa is unreachable from a contributor's network, `--fixture` still lets them work. The live check in this file succeeded over ordinary HTTPS with a normal browser User-Agent; a bare fetch without one may see `403`.
- Do not add sukebei, login, or cookie settings to this manifest. If a future site needs that, it is a different source, and private-tracker logins are already "Later" in the spec.
</details>

---

## 5. The virus is in the files, not the extension

> **TL;DR** Adding a Nyaa *source* does not download a torrent. Hitting **Get** does. A malicious release can hide an `.exe` next to the episode, or name itself `Frieren-28.mkv.exe`. That problem exists for Jackett, a random RSS feed, and Nyaa alike. So the Safety Check is a feature of Enten, not a feature of the Nyaa manifest.

This is the bit to get right before writing any code.

- A **Tier 1 source** is data: URLs and field names. There is no program to "infect".
- A **Tier 2 source** is sandboxed and cannot see the download folder anyway.
- The **payload** is whatever the swarm sends once librqbit has a magnet. That is where executables, fake extensions and "codec packs" live.

So: build one pipeline, in the core, that inspects every torrent the user grabs, from every source. Use trust signals a source *happens* to expose (Nyaa's trusted/remake flags) as hints, never as a substitute for looking at the file list.

And be honest with yourself and with users: Enten is not an antivirus. No scanner catches everything. The goal is to refuse the obvious traps, hand the rest to the OS scanner where one exists, and never be the app that auto-runs a "subtitle installer".

---

## 6. The Safety Check

> **TL;DR** Before the payload is fetched, inspect the torrent's file list and deselect anything that does not look like media. After the download, put files in a quarantine folder, ask the OS scanner to look, then move clean media into the library. "Cleaning" means *not downloading the junk* and *checking the file really is a video or a book*. It does not mean rewriting a video.

```mermaid
flowchart TD
  A[User hits Get, or a rule queues a release] --> B[Fetch metadata only]
  B --> C{File list looks like media?}
  C -->|suspicious files| D[Deselect or block, badge in Downloads]
  C -->|media files| E[Download selected files into quarantine]
  D --> E
  E --> F[Verify magic bytes]
  F --> G[Ask the OS scanner, when one exists]
  G -->|clean| H[Move into the library, ready to open]
  G -->|hit or scan failed| I[Leave in quarantine, tell the user]
```

Settings live under **Settings → Safety**, with three levels. A short status also appears on the Downloads screen.

| Level | Pre-download | Post-download | Auto-open |
|---|---|---|---|
| **Strict** | Block the whole torrent if any file is suspicious, or if the metadata list cannot be read. Archives in a video torrent are a block, not a warning. Prefer trusted when the source has that flag. | Always scan (or quarantine until the user decides, if no scanner). Magic-byte mismatches are a block. | Never anything that is not verified media |
| **Balanced** *(default)* | Deselect executables, double extensions, codec-pack names, and type mismatches. Warn on archives and size anomalies; the user can opt back in. If metadata fails, warn and wait. | Scan when a scanner is available; otherwise rely on the allowlist + magic bytes and keep the quarantine step. | Media only, after the check |
| **Off** | Do not skip files for safety reasons. | Do not call a scanner. | **Still never auto-opens a non-media file.** Off is not "run the `.exe` for me." |

On a torrent row you might see badges like **Safety: 2 files skipped**, **Archive, not downloaded**, **Waiting for scan**, **Scan passed**, or **Blocked**. The file list shows which names were deselected and why.

### 6a. Before the download (the cheap, powerful bit)

librqbit can add a magnet or `.torrent` with `AddTorrentOptions { list_only: true }` and return the file names and sizes **without fetching the payload**. That is the door we want. Enten inspects the list, then adds the torrent for real with the suspicious files already deselected.

**Flag, then skip (Balanced) or block (Strict):**

- Executables and friends, by extension (case-insensitive): `.exe` `.scr` `.bat` `.cmd` `.com` `.msi` `.lnk` `.ps1` `.vbs` `.js` `.jse` `.wsf` `.jar` `.apk` `.dmg` `.app` `.sh` `.deb` `.rpm`
- Double extensions that hide a payload: `ep01.mkv.exe`, `chapter-12.cbz.scr`
- "Codec pack" / installer names: `codec`, `k-lite`, `setup`, `install`, `crack`, `keygen`, `autorun`
- A type that does not match the current mode:
  - **Anime** expects video (`.mkv` `.mp4` `.avi` `.webm` `.m4v` `.mov`) plus ordinary subs (`.srt` `.ass` `.ssa` `.sub` `.idx` `.mks`) and maybe a small `.txt` / `.nfo`
  - **Manga** expects `.cbz` `.cbr` `.cb7` `.pdf` `.epub` or image folders (`.png` `.jpg` `.jpeg` `.webp` `.avif` `.gif`)
- A video torrent whose "episode" is an archive only (`.zip` `.rar` `.7z` `.iso`), or a manga torrent that is an `.exe` "reader"

**Warn (Balanced) or block (Strict):**

- Archives sitting *next to* video files (some groups wrap extras; some malware wraps everything)
- Size anomalies: a "1080p episode" under ~50 MiB or over, say, 30 GiB; a "single chapter" over ~400 MiB. These are heuristics, shown as warnings, not holy numbers.
- A release whose source marks it `remake`, when auto-download is the one grabbing it

**Use source signals as hints, not as a free pass:**

- Nyaa `trusted=Yes` can soften a borderline size warning in Balanced. It never allows an `.exe` through.
- Nyaa `remake=Yes` is a reason for auto-download to skip.

If the metadata-only fetch fails (DHT is sad, the tracker is silent), Balanced pauses and asks; Strict does not start the payload download.

### 6b. After the download (hand off to the OS)

Files land in an Enten **quarantine folder** first (a sibling of the library, not inside it). They move to the library path only after the checks below. Enten never auto-opens a file that is still in quarantine, and never auto-opens a non-media file at all.

Then Enten asks a real scanner, when the OS has one. These are existing tools, not APIs we made up:

**Windows (MVP).** Microsoft Defender's command-line tool is `MpCmdRun.exe`. A custom scan of one path, from [Microsoft's own reference](https://learn.microsoft.com/en-us/defender-endpoint/command-line-arguments-microsoft-defender-antivirus), is:

```text
MpCmdRun.exe -Scan -ScanType 3 -File "C:\path\to\quarantine\file.mkv"
```

`ScanType 3` is a custom scan; `-File` is only valid with that type. The binary lives in `%ProgramData%\Microsoft\Windows Defender\Platform\<latest>\` (preferred) or `%ProgramFiles%\Windows Defender`. Official return codes for `-Scan` are `0` (nothing found, or found and remediated) and `2` (malware not remediated, user action needed, or a scanning error).

Two honest caveats: Microsoft documents MpCmdRun as something you run from an *elevated* prompt, and some machines have Defender disabled or replaced. In the MVP, Enten tries the scan, treats a missing or failed scanner as "we couldn't check" (a badge, not a silent pass), and still has the file-list + magic-byte layer. Defender's real-time protection, if it is on, will often scan the file when it is written; Enten should notice if the file disappears into Defender's own quarantine. [AMSI](https://learn.microsoft.com/en-us/windows/win32/api/amsi/nf-amsi-amsiscanbuffer) (`AmsiScanBuffer`, or `IAntimalware::Scan` with an `IAmsiStream`) is an in-process alternative we can evaluate; it is not the documented "scan this file" tool, so it is not the MVP default.

**macOS (MVP).** Files Enten writes should get the `com.apple.quarantine` extended attribute, the same mark browsers put on downloads. That is what lets [Gatekeeper and XProtect](https://support.apple.com/guide/security/protecting-against-malware-sec469d47bd8/web) treat the file as coming from the internet the first time something tries to *execute* it. Be clear with users: this is strong protection against a dropped app or installer, and much weaker as a "scan this MKV" tool — XProtect is about known malware at launch, not a general media scanner. Optional ClamAV is the Polished-phase content scanner on a Mac.

**Linux (Polished).** If [ClamAV](https://docs.clamav.net/manual/Usage/Scanning.html) is installed and `clamd` is running, Enten can call `clamdscan` on the quarantine path (it talks to the local `clamd` socket; `clamd` must be able to read the file). If it is not installed, Enten does not bundle ClamAV; it says so and relies on the allowlist.

**Android and iOS (MVP honesty).** There is no supported "scan this video" API we can call. [Play Protect](https://developers.google.com/android/play-protect/client-protections) looks at *apps* (installed / about to install), not at an `.mkv` in app storage. The mobile bar is: the same pre-download allowlist, magic-byte checks, never execute, never auto-open non-media, and keep payloads in app-controlled storage. That is a real limitation; the Settings page should say it.

### 6c. What "cleaning" actually is

People say "clean the torrent". Here is the honest version:

- **We do not rewrite a video or a CBZ.** No demuxing, no "stripping macros", no promising that a file has been disinfected. If a media file is infected in some exotic way, that is a job for a real AV product, and even they will tell you they are imperfect.
- **We remove junk by never downloading it.** The extras are deselected in the torrent. After the fact, leftover non-media in quarantine stays there (or is deleted if the user agrees). It is not copied into the library.
- **We verify the container by magic bytes**, not by the file name. Well-known signatures, used as a type check:
  - Matroska / WebM starts with the EBML marker `1A 45 DF A3`
  - MP4-family files have `ftyp` at offset 4
  - CBZ is a ZIP (`50 4B 03 04` …) that contains images
  - CBR is a RAR (`52 61 72 21 …`)
  - PDF starts with `%PDF`
  - EPUB is a ZIP with a `mimetype` entry
  - A Windows executable starts with `MZ` — and that is a hard fail in a media library
- **We strip nothing inside the file.** If the header and the name disagree (`episode.mkv` that starts with `MZ`), the file stays in quarantine with a **Type mismatch** badge.

A signed, optional **blocklist feed** of known-bad infohashes and uploader names is a Polished-phase extra. Same signing model as a source repo; the user adds the URL if they want it. Enten does not have to host one, and a blocklist is never a substitute for the file-list check.

### 6d. Supply-chain safety

The other half of "don't get hurt" is about *who wrote the source*, not the torrent:

- **Signed repos**, key pinning, and `nextPublicKey`, as already specified.
- **A Mihon-style warning** when adding any third-party repo: this is code-or-config you did not get from Enten; only add it if you trust the people who run it; Enten does not review it. The warning is not optional, even for a repo you (the author) happen to have written.
- **A permission prompt for every WASM source**, and again when hosts grow.
- **A kill-switch / revocation list** in the Polished phase: a signed list of repo keys, source ids or WASM sha256 hashes that Enten should refuse. Delivery is either a file shipped with an app update, or an optional feed the user subscribes to. It is **not** an Enten-operated always-on server — that would break the "no Enten cloud" rule. A revoked source is disabled, explained, and not used for auto-download.

<details>
<summary>The nerdy details</summary>

- Quarantine is a folder Enten owns (for example `…/Enten/Quarantine/<infohash>/`). The library move is a rename when it is on the same volume, a copy+verify otherwise. A crash in the middle must not leave a half-imported folder marked "ready".
- Selective-file support is already a librqbit requirement in SPEC §8; Safety is a policy on top of that, not a second engine.
- Password-protected archives cannot always be spotted from the torrent file list (you only have names and sizes). Flag the archive; if the user overrides and the container is an encrypted ZIP/RAR, stop and tell them, don't try to crack it.
- Heuristic numbers (size bands, extension lists) belong in a versioned policy file inside the app so they can be tightened in an update without a schema change.
- On Windows, if `MpCmdRun` cannot be run elevated, fail soft: badge the row, keep the file in Enten's quarantine, recommend turning on Defender real-time protection. Do not ask for an admin prompt on every episode.
- Never send file hashes or filenames to an Enten server. There isn't one. Optional community blocklists are opt-in and fetched as a static signed file.
</details>

---

## 7. When it gets built

> **TL;DR** The MVP already planned "add your own sources". This document adds a Safety Check to that same ship date, on the desktop. WASM, ClamAV, blocklists and revocation wait for the Polished season, next to the source developer kit.

| In the **MVP** | In **Polished** (v1.x) |
|---|---|
| Tier 1 manifests: `rss`, `torznab`, `json`, `html` | Tier 2 WASM loader (`enten:source@1`), permission prompts |
| User-added repos, signed `index.min.json`, the warning when adding one | The full `enten-source` CLI, repo template, fixture CI, "Writing a source" docs (Roadmap, 第四章) |
| Local manifest / folder import, plus pasted feeds; no bundled sources | Easier generic repo tooling, deprecation UX, `CODEOWNERS` in the template |
| Pre-download file-list inspection via librqbit `list_only` | Tuned heuristics, size-policy updates |
| Desktop post-download: Defender (`MpCmdRun`) on Windows, `com.apple.quarantine` on macOS, quarantine folder, magic bytes, never auto-open non-media | Optional ClamAV (`clamdscan`) on macOS and Linux; a second look at AMSI on Windows |
| Settings → Safety: Strict / Balanced / Off, badges on Downloads | Optional signed blocklist feed; signed revocation / kill-switch list |
| Mobile: allowlist + magic bytes + never execute (and we say so) | Revisit if a trustworthy on-device scanner API appears; don't pretend one did |

Where this sits on the existing roadmaps:

- **MVP Episode 1** already has the adapters. Teach the RSS adapter the Nyaa boolean/magnet notes in [§4](#4-a-nyaa-shaped-manifest-for-local-use-only).
- **MVP Episode 2** is the natural home for the Safety Check (it is the episode that wires librqbit and Downloads). Settings → Safety can land in the same episode, or in 最終話 if time is tight, but Balanced should be on before the first public build that can actually download.
- **Polished 第四章, Open Workshop** stays the home of the CLI, the template and (as a stretch, now a planned item) the WASM loader.
- ClamAV, blocklists and revocation are new Polished work; they can ride along with 第四章 or a small "Safety+" follow-up. They are not MVP blockers.

```mermaid
gantt
    title Safety and extensions, on top of the existing roadmaps
    dateFormat  YYYY-MM-DD
    axisFormat  %b
    section MVP
    Tier 1 adapters + Nyaa-ready RSS   :m1, 2027-01-04, 18d
    Safety Check on desktop Downloads  :m2, after m1, 14d
    section Polished
    Source kit + template              :p1, 2027-05-03, 14d
    WASM loader                        :p2, after p1, 14d
    ClamAV, blocklist, revocation      :p3, after p1, 14d
```

*(Dates are as illustrative as the ones in the roadmaps: week 1 is whenever you start.)*

---

## 8. Questions you are probably asking

> **TL;DR** You are not expected to maintain Nyaa forever. You are not expected to be an antivirus vendor. You are expected to ship a neutral app with a real Safety Check and a toolbox other people can use.

**Can we really do it like Mihon?**
Yes, in the way that matters: empty app, you add what you use, and a community *can* later share signed repos. No, in the packaging: no APKs, no native code. Manifests first, WASM later. Today the path is local import, not a public catalogue.

**Do I have to maintain or publish a Nyaa source?**
No. If you want a personal copy for yourself, the manifest in [§4](#4-a-nyaa-shaped-manifest-for-local-use-only) can live as a file on your machine and be imported into Enten. Enten still ships without it. These docs do not ask you to publish it.

**Am I liable if someone uses Nyaa, or if a torrent is malicious?**
This is general information, **not legal advice**. Talk to a lawyer in your jurisdiction if you need a real answer. The product stance, already in the spec, is: Enten is a neutral, local-first tool; it ships no sources, hosts no content, and tells the user — in Setup, on Sources, and in the Add dialog — that they are responsible for what they add and what they download. The Safety Check is a best-effort guard rail, not a guarantee and not an antivirus. Community repos are not official and not reviewed by you. None of that is a magic shield; it is why the split of responsibility is designed this way.

**Can extensions steal my data?**
Tier 1 extensions have no code, so they cannot read your disk or your keychain. They can only cause Enten to request URLs on a declared host. Tier 2 extensions are sandboxed: no filesystem, no torrent engine, no other sources' secrets, and only `host.fetch` to hosts you approved. What they *can* still do is point you at a bad magnet or a look-alike index — which is why the Safety Check inspects file lists, and why adding a repo is a trust decision with a warning.

**Why not bundle Nyaa "just for the first run"?**
Because the first bundled source becomes *the* source. When it breaks, Enten looks broken. When it is controversial, Enten looks like a front-end for it. The Setup flow already has an optional "add a repo or a feed" step. Use that.

**Why not put the virus scan inside the Nyaa extension?**
Because the next source would forget to do it. The engine, the file list and the OS scanners all belong to the app. One pipeline, every source.

**Will this make downloads slower?**
Metadata-only is usually a few seconds (you need peers who will send the info dict). The Defender scan of a large MKV can take a bit; it should start as soon as each file finishes, not after the whole torrent, and the row should stay readable while it runs. Strict mode can feel slower. Balanced is the default for that reason.

**What if Defender / XProtect / ClamAV is missing?**
Tell the user, keep the allowlist and the quarantine, and do not pretend a scan happened. Off is there for people who already have an AV and find ours noisy — it still will not auto-open an `.exe`.

---

## 9. What this changes in the SPEC

> **TL;DR** F31 (Safety Check), F32, F33 and **F34 (Mihon compatibility)** are now in SPEC v0.9 and `docs/reference/`. This section is the historical v0.7 punch list; prefer the technical spec if a sentence disagrees.

**Already consistent (no change needed, just point here):**

- No built-in sources, Mihon-style repos, signed `index.min.json`, `enten-source`, the repo template, WASM later — friendly SPEC §7 and §15, technical §6 and §18, out-of-scope §20.
- librqbit, selective files, the Downloads screen — technical §8, F3/F4.

**Refine or add, next SPEC pass:**

| Section | What to update |
|---|---|
| Friendly **SPEC.md §7, §15** and the Contents / "60 seconds" pointers | Link to this file (`EXTENSIONS.md`) as the home of the extension ecosystem and Safety. |
| Friendly **SPEC.md §8** (Finding and downloading) and **§17** (Settings) | Mention the Safety Check, Settings → Safety (Strict / Balanced / Off), and the Downloads badges. |
| Friendly **SPEC.md §19** (F1–F30) and technical **§5** | Add a feature id (suggested **F31 Safety Check**) covering pre-download file-list policy, quarantine, OS scanner hand-off, and "never auto-open non-media". |
| Technical **§6.2 / §18.1** (RSS adapter) | Spell out automatic mapping of `nyaa:seeders`, `nyaa:leechers`, `nyaa:downloads`, `nyaa:infoHash`, `nyaa:categoryId`, `nyaa:category`, `nyaa:size`, `nyaa:trusted`, `nyaa:remake`, `nyaa:comments`; `Yes`/`No` as booleans; synthesize `magnet:?xt=urn:btih:{infohash}` when a magnet is missing. |
| Technical **§6.5 / capabilities enum** and `schema/source-manifest.v1.json` | Consider a `remake` capability (the `fields.remake` already exists; the capability list does not). Auto-download default: skip remakes unless overridden. |
| Technical **§8** (engine) and **§14** (settings) | `list_only` metadata inspection before fetching payload; quarantine folder; Safety level; scanner settings (path to MpCmdRun, enable ClamAV, etc.). |
| Technical **§13** (notifications) | Optional "Safety skipped files" / "Scan failed" notifications, off by default if they would be noisy. |
| Technical **§17** (storage) | Quarantine path next to the library; do not backup quarantined payloads by default. |
| Technical **§18.8** (repo template) | `CODEOWNERS`, `MAINTAINERS.md`, and the third-party-repo warning copy. |
| Technical **§18.9** and **§19 / §20** | Confirm WASM remains Later / Polished; add revocation-list and blocklist-feed formats as Polished; keep "no official repo" and "no Enten-run server". |
| **ROADMAP-MVP.md** Episode 2 (and 最終話 if needed) | Add the desktop Safety Check to the checklist and the definition of done. |
| **ROADMAP-POLISHED.md** 第四章 and a short Safety+ note | WASM loader as planned (not only a stretch); ClamAV, blocklist, revocation. |

Until that pass lands, treat a conflict this way: the contracts in SPEC-technical.md still win for schemas and CLI flags; this file wins for Safety behaviour and for the Nyaa mapping details above.

---

おしまい

---

## 10. Mihon compatibility (F34)

> **TL;DR** Enten should feel familiar to someone coming from Mihon, but it will not run Mihon extensions. What we share: source IDs, backup files, repo index shape, and tracker IDs. The contract is [`docs/reference/mihon-compat.md`](../reference/mihon-compat.md).

**We do not run their APKs.** Mihon extensions are Kotlin Android packages. Enten is Tauri on the desktop (and later Android). Running them would mean shipping a Java runtime, which is what Suwayomi-Server already does. That is an optional, later bridge for manga only, and the user runs that server themselves.

**What we do in v1**

1. **The same source ID.** Mihon numbers a source from the MD5 of `name/lang/versionId` (first 8 bytes, sign bit cleared). Enten uses that formula too. If you have "XAnime" in both apps, it is the same id, and a backup maps with no questions.
2. **Backup import and export.** Settings → Backup (and Setup → Restore) can read a Mihon `.tachibk` and an Aniyomi backup (anime included). Mapping is automatic: same id, then name and language, then the series URL, and only then a "pick the source" step. Enten can also write a `.tachibk` that current Mihon can read, so one library can live in both apps. Media, passwords and APKs are never in the file. Live progress after that first import is the trackers you already use (AniList, MAL, Kitsu).
3. **The same kind of repo index.** A remote catalogue is a Keiyoushi-style `index.pb` (and a readable `index.json`). Each entry can point at a Mihon APK *and* an Enten package. Maintainers can publish both from one index. Enten still never ships a default repo URL, and it will not download an APK. A folder of sources you are writing still uses Enten's own `index.min.json`.

**Later:** if you already run Suwayomi-Server, Enten can treat it as one more manga source and search through it. That is how someone could reach Mihon extensions without Enten containing any of them.

A built-in **Create Source** wizard for non-developers is now approved as **F58** (Polished 1.0, the last arc): templates, a sandboxed click-to-pick selector tool, a live test panel, declarative output only, and no AI. Contract: [`docs/reference/polished-features.md`](../reference/polished-features.md) F58.

## 11. Sites with download links: DDL sources, WASM sources and host resolvers (v1.1, revised v1.9)

Some sites don't offer torrents. They offer **download links**: a plain `.mkv`/`.mp4`/`.cbz` file, or a link on a file host (Mega, MediaFire, Google Drive, Pixeldrain). In v1.x, Enten can use those, the Enten way:

- **Download, never stream.** The file goes through the download manager (queue, pause/resume, schedule), gets the Safety Check (type, size, no executables), and lands in the same library as torrent downloads. The player and reader open it like any other file.
- **DDL source (F64), no code.** A manifest that says where the site's list of files is and which fields to read. Same idea as the JSON source.
- **WASM source (F65), a little code, in a box.** For sites without a clean list (like JKAnime), an extension can carry one small WebAssembly program. It runs in a sandbox: **no access to your files or library**, only `fetch` / read HTML / return results, and **only to the hosts it declares up front** (anything else is blocked and shows red in the source's Activity log). People write them with the Rust kit and the `enten-source` tool (TypeScript later); the tool makes the starting files and has a test console.
- **Host resolvers (F66), shared.** The code that turns a Mega (or Pixeldrain, …) link into the actual file is its own small WASM add-on. One community resolver works for every site that links to that host.
- **Same repos, same Mihon fit.** These install from the same repo format as everything else. An Aniyomi backup entry from “JKAnime (es)” maps by name + language to an Enten source called “JKAnime”.

**Why this keeps Enten clean.** Enten ships with **zero** sources, of any kind. The formats are documented so people can write their own for sites they choose; the project doesn't host, list or maintain any. Yassett's own Nyaa and JKAnime sources stay **private on his machine** and are never published. That is the same posture Mihon has: an app plus a public format, with sources coming from repos users add themselves.

**What it won't do.** No streaming, no logins or captchas, no Cloudflare bypass, no hidden browser. A site that needs those stays unsupported.


### 11.1 On the series page (v1.2, F79)

Once a direct source matches a series, the Episodes tab gets a **Get from** switch: *Torrents (n sources)* or the direct source (RC-07 shows a private **JKAnime** source, labelled "script" in the prototype; read "WASM": `#/Series/frieren?src=jkanime`). Each episode lists the host links the source returned (host · quality · size). Links whose host has no resolver installed are greyed out with *install resolver*. **Download** resolves the link through the host resolver (F66) and runs an HTTP transfer with progress in the row. The file goes through the Safety Check into the same series folder, then the row shows *In library · Play*. When torrents exist too, the note says which one auto-download prefers (`directSources.preferTorrents`). Nothing streams; Enten still ships no sources.

---

## 12. What changed on 6–9 Dec 2026 (docs v1.9)

**In one line:** no JavaScript; code sources are WASM in a signed `.enten` file; you can install a source from a file; torrents first, then JKAnime.

- **Extension vs source.** An *extension* is the thing you install: a `.enten` file or a plain `.json`. A *source* is one site inside it. One extension can hold several sources.
- **Add from a file.** On the Sources page, pick or drag a `.enten`, a `.json` manifest, a shared `enten-sources.json` list or a repository file. Enten shows what it is, who signed it and which sites it may reach; nothing installs until you confirm. Unsigned files work, behind a strong warning.
- **Signed and pinned.** A signed `.enten` remembers its author key; an update signed by a different key is refused unless you approve it. Repos pin their key the same way (TOFU). New hosts in an update always ask again.
- **Honest about limits.** The sandbox stops an extension from touching your files or reaching sites it did not declare. It cannot stop a bad author from misusing the sites it *did* declare, so install only from people you trust, and the sheet says so.
- **Order.** Finish torrents (the MVP) first. Then JKAnime with WASM and direct downloads (Arc 4). Cloudflare-protected sites wait.

Contract for agents: [`enten-package.md`](../reference/enten-package.md). Decisions with dates: [`DECISIONS.md`](../DECISIONS.md). Why WASM and how Mihon/Aniyomi do it: [`extensions-research.md`](../reference/extensions-research.md).
