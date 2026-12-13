# Extensions research: how Mihon does it, and what Enten should do instead

**Research note · 6 Dec 2026 (America/Santo_Domingo) · for Yassett Jimenez · status: background. The recommendation was accepted (WASM, Option B/D; QuickJS withdrawn) — the decisions are `../DECISIONS.md` D-30…D-39 and the contract is `enten-package.md`. Where this note and those files differ, they win. Nothing here is built.**
Prompted by t65u: *"Analyze Mihon and the sources they use… can't we make it so users create WASM with code inside?"*
Companion to `human/EXTENSIONS.md`, `SPEC-technical.md` §18.9, `sources.md`, `mihon-compat.md` and F64–F66 in `polished-features.md`.

How to read this: every fact about Mihon, Aniyomi, Seanime, wasmtime and QuickJS has a link. Numbers marked **(I counted)** are my own counts from the live repos on 6 Dec 2026. Anything I could not check is marked **unverified**. This is not legal advice.

---

## 0. The short version

1. **Mihon has no sandbox at all.** A source is an Android app (an APK) that Mihon loads *into its own process*. Mihon's own FAQ says third-party extensions "will have full access to the app and may contain malware" ([FAQ](https://mihon.app/docs/faq/browse/extensions)). Its "trust" prompt is a speed bump, not a wall.
2. **What makes Mihon work is not the APK. It is the shape around it:** one small contract (search, latest, details, chapters/episodes, pages/videos), a repo index with a signing key, and shared "theme" code. 763 of 1,726 extensions in the biggest repo are **one 14-line file** that says "use theme X on site Y" **(I counted)**.
3. **Your WASM idea is sound, and it is the right answer to a problem Mihon users have already pointed out.** In [Mihon issue #101](https://github.com/mihonapp/mihon/issues/101) a user wrote that the trust system only means something if there were "a new extension format that is not also a native executable". WASM is that format.
4. **The key insight: the trust boundary is the *file format*, not the *language the author writes in*.** If Enten only ever accepts a `.wasm` file, authors can write it in Rust, TypeScript (via a JS engine compiled *inside* the WASM), Go, and so on. A JavaScript author then never runs JavaScript on your machine. They run a WASM file. That answers the objection to QuickJS-in-the-app (F65).
5. **WASM is not magic.** The runtime has had real sandbox-escape bugs (several rated *Critical* in 2026, §5). And no sandbox stops a *malicious author* from using the permissions you granted. The honest defences are: tiny capability set, deny by default, domain allow-list, signing, a clear prompt, fast runtime updates.
6. **Recommendation: Option C, the hybrid.** Keep the JSON manifests you already have (RSS, Torznab, JSON, HTML, DDL) as the easy tier. Add **WASM as the only code tier**, replacing the QuickJS plan (F65). Ship it as a signed `.enten` package that works from a file *and* from a repo URL. Phased plan in §9; decisions I need from you in §10.

---

## 1. What Mihon actually does

### 1.1 How a source is written

A Mihon source is Kotlin code against a small published API, `source-api` (stubs shipped as `extensions-lib`). The pieces, from the current `main` branch:

| Piece | What it is | Link |
|---|---|---|
| `Source` / `CatalogueSource` | `id`, `name`, `lang`, `getPopularManga`, `getLatestUpdates`, `getSearchManga(page, query, filters)`, `getMangaUpdate` (details + chapters), `getPageList` | [Source.kt](https://github.com/mihonapp/mihon/blob/main/source-api/src/main/kotlin/eu/kanade/tachiyomi/source/Source.kt), [CatalogueSource.kt](https://github.com/mihonapp/mihon/blob/main/source-api/src/main/kotlin/eu/kanade/tachiyomi/source/CatalogueSource.kt) |
| `HttpSource` | Base class for websites. You give it a `baseUrl` and override request/parse pairs (`popularMangaRequest` → `popularMangaParse`, same for search, latest, details, chapters, pages). It owns an OkHttp `client`, default `headers`, and a source `id` made from name + language + version. | [HttpSource.kt](https://github.com/mihonapp/mihon/blob/main/source-api/src/main/kotlin/eu/kanade/tachiyomi/source/online/HttpSource.kt) |
| `ParsedHttpSource` | A helper where you write CSS selectors instead of parse code (Jsoup). **Now deprecated**: "source developers should make their own implementation". | [ParsedHttpSource.kt](https://github.com/mihonapp/mihon/blob/main/source-api/src/main/kotlin/eu/kanade/tachiyomi/source/online/ParsedHttpSource.kt) |
| `Filter` | A closed set of filter types: `Header`, `Separator`, `Select`, `Text`, `CheckBox`, `TriState` (ignore/include/exclude), `Group`, `Sort`. The app draws the UI from these. | [Filter.kt](https://github.com/mihonapp/mihon/blob/main/source-api/src/main/kotlin/eu/kanade/tachiyomi/source/model/Filter.kt) |
| `ConfigurableSource` | Per-source settings: the source gets its own Android `SharedPreferences` and fills in a preference screen. | [ConfigurableSource.kt](https://github.com/mihonapp/mihon/blob/main/source-api/src/main/kotlin/eu/kanade/tachiyomi/source/ConfigurableSource.kt) |
| Network | A shared OkHttp client with a cookie jar, DNS-over-HTTPS choices, a small cache and a user-agent interceptor. Sources add *interceptors* (rate limit, custom headers, image descrambling). | [NetworkHelper.kt](https://github.com/mihonapp/mihon/blob/main/core/common/src/main/kotlin/eu/kanade/tachiyomi/network/NetworkHelper.kt), [RateLimitInterceptor.kt](https://github.com/mihonapp/mihon/blob/main/core/common/src/main/kotlin/eu/kanade/tachiyomi/network/interceptor/RateLimitInterceptor.kt) |

A real source looks like this. Aqua Manga (a Madara-theme site) is a 14-line build file plus a short class that overrides a few CSS selectors:

```kotlin
keiyoushi {
    name = "Aqua Manga"
    versionCode = 19
    contentWarning = ContentWarning.SAFE
    theme = "madara"
    source { lang = "en"; baseUrl = "https://aquamanga.io" }
}
```
([build file](https://raw.githubusercontent.com/keiyoushi/extensions-source/main/src/en/aquamanga/build.gradle.kts), [class](https://raw.githubusercontent.com/keiyoushi/extensions-source/main/src/en/aquamanga/src/eu/kanade/tachiyomi/extension/en/aquamanga/AquaManga.kt)). Its `AndroidManifest.xml` is literally `<manifest />` ([common manifest](https://raw.githubusercontent.com/keiyoushi/extensions-source/main/common/AndroidManifest.xml)): the extension asks Android for no permissions of its own.

### 1.2 How it is packaged: one APK per source (or per site family)

- Each extension is a separate **APK**. Mihon finds installed packages that declare the feature `tachiyomi.extension`, reads metadata (`tachiyomi.extension.class`, a factory class, the library version) and loads the class by reflection through a `ChildFirstPathClassLoader`, so the extension's own libraries win over the app's ([ExtensionLoader.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/tachiyomi/extension/util/ExtensionLoader.kt), [PR #433](https://github.com/mihonapp/mihon/pull/433), [DeepWiki overview](https://deepwiki.com/mihonapp/mihon/7-extension-system)).
- **In the same process as the app.** Nothing separates an extension from Mihon's data. A forum explanation from May 2026 puts it plainly: it "has all the access that Mihon itself has" ([r/mangapiracy](https://www.reddit.com/r/mangapiracy/comments/1tctfmr/technical_functioning_of_mihon_extensions_and/); a user post, not an authority, but it matches the loader code).
- Two install modes: *shared* (via Android's system installer, so forks can use it) and *private* (kept in the app's own folder, made read-only on Android 14+). Shared wins unless the private one has a higher version code.
- **One version gate:** `SUPPORTED_LIB_VERSIONS = listOf(1.6)` in today's loader. An extension built for another library version is simply "not loaded". Every API change means rebuilding the world.
- **Themes ("multisrc")** are the big lever. [`lib-multisrc/`](https://github.com/keiyoushi/extensions-source/tree/main/lib-multisrc) holds 86 base classes (Madara, MangaThemesia, FoolSlide, HeanCMS…) for site families that share a CMS. A new site on a known CMS is a few lines. **(I counted)** 763 of 1,726 extensions (44%) declare a `theme`. The top ones: Madara 230, MangaThemesia 109, ZeistManga 34, ComiciViewer 29, GigaViewer 19.
- **Shared helper libraries** ([`lib/`](https://github.com/keiyoushi/extensions-source/tree/main/lib)): a JS unpacker, a text-image interceptor, image descramblers, AES helpers, and a JS *deobfuscator that itself runs QuickJS* ([Deobfuscator.kt](https://raw.githubusercontent.com/keiyoushi/extensions-source/main/lib/synchrony/src/keiyoushi/lib/synchrony/Deobfuscator.kt)). So even Mihon's world reaches for a small JS engine when a site hides its links in obfuscated scripts. **(I counted)** only 2 extensions depend on it, 11 on the unpacker.

### 1.3 How repos are hosted and indexed

The biggest community repo (Keiyoushi, volunteer-run, "not affiliated" with Mihon) is two GitHub repos:

- `keiyoushi/extensions-source` — the code. About 4,900 stars, created Jan 2024; **1,726 extension folders** (English 480, "all languages" 193, Japanese 158, Spanish 134, Portuguese 133…) **(I counted)**. CI builds and signs every APK.
- `keiyoushi/extensions` (branch `repo`) — the built output: the APKs as release assets plus index files ([branch](https://github.com/keiyoushi/extensions/tree/repo)).
  - `repo.json`: `{ "index_v2": ".../index.pb", "meta": { name, website, signingKeyFingerprint } }` ([repo.json](https://raw.githubusercontent.com/keiyoushi/extensions/repo/repo.json)).
  - `index.pb` (127 KB protobuf) and a readable `index.json` (1.8 MB): store name, badge, **signing key**, contact, then a list of extensions `{ name, packageName, resources{apkUrl, iconUrl, jarUrl}, extensionLib, versionCode, versionName, contentWarning, sources[{id, name, language, homeUrl}] }`. Today that is **1,726 extensions and 2,834 sources** **(I counted)** ([index.json](https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.json)).
  - The old `index.min.json` is now a two-entry stub saying "Update to Mihon 0.20.1+", a trick to push old apps to the new format.
  - Users add the repo by pasting a URL or tapping a link on a web page ([README](https://raw.githubusercontent.com/keiyoushi/extensions/repo/README.md)).

Enten's `mihon-compat.md` already reads `index.pb`; nothing here changes that.

### 1.4 Install and trust flow

From the loader and `TrustExtension` ([TrustExtension.kt](https://github.com/mihonapp/mihon/blob/main/app/src/main/java/eu/kanade/domain/extension/interactor/TrustExtension.kt)):

1. The user turns on Android's *Install unknown apps* for Mihon, then installs the APK.
2. Android verifies that the APK is **signed**. Mihon computes the SHA-256 of the signing certificates. **Unsigned → refused.**
3. The extension loads only if **either** its signing fingerprint equals the `signingKey` of a repo the user added, **or** the user tapped **Trust** on that exact `package:versionCode:signatureHash`. Otherwise it is listed as *Untrusted*.
4. The trust dialog says malicious extensions "can read any stored login credentials or execute arbitrary code" (quoted by [tachiyomiguide.com](https://tachiyomiguide.com/is-tachiyomi-safe/); I did not capture the dialog myself).
5. Since Mihon 0.21 an extension can only be installed or updated from the repo it came from, so one repo can't push its own build over another's (stated by [tachiyomiguide.com](https://tachiyomiguide.com/is-tachiyomi-safe/); I did not confirm it in the code).

**Reading this honestly:** the trust check proves *who built it*, not *what it can do*. Once trusted, an extension is ordinary native code inside the app. The Mihon issue linked above (a user's comment, not a maintainer decision) says the same thing and asks for a non-executable format.

### 1.5 What makes it hard (and what is out of reach for Enten)

- **Cloudflare / bot walls.** Mihon's `CloudflareInterceptor` detects the `cf-mitigated: challenge` header, opens an **Android WebView**, lets the page solve itself, and copies the `cf_clearance` cookie back ([source](https://github.com/mihonapp/mihon/blob/main/core/common/src/main/kotlin/eu/kanade/tachiyomi/network/interceptor/CloudflareInterceptor.kt)). The *app* does this, not the extension. Enten has no embedded browser, so **no option below can do this** (see §6.3).
- **Obfuscated JavaScript.** Sites hide stream URLs in packed or obfuscated scripts. Mihon extensions use the unpacker/deobfuscator libs; anime extensions have a whole family of per-host "extractor" libs (see §2.1).
- **Sites change.** Selectors rot constantly; that is most of the maintenance work. Mihon's single-version gate makes every API change expensive.
- **Legal pressure on the app.** In Jan 2024 Kakao Entertainment's anti-piracy team sent Tachiyomi a cease-and-desist; the official extension list was removed on 9 Jan, the project stopped, and Mihon was started as a successor ([TorrentFreak](https://torrentfreak.com/tachiyomi-manga-reader-how-threats-can-motivate-pirates-boost-engagement-240113/), [Anime Corner](https://animecorner.me/tachiyomi-team-stops-app-development-after-cease-and-desist-by-kakao-entertainment/)). Mihon's own post of 5 Nov 2025 blames brand impersonation by third parties for part of that pressure and mentions Kotatsu's shutdown ([post](https://mihon.app/news/2025-11-05-potential-threat)). The lesson matches your stance: **ship zero sources, name no catalogue, don't let anyone pass themselves off as the project.**

### 1.6 Security incidents: what I found and didn't find

- **I found no documented case of a confirmed malicious Mihon/Tachiyomi extension** in the searches I ran (6 Dec 2026). That is *absence of evidence from a few searches*, not proof it never happened.
- What I did find: (a) the project's blanket warning; (b) antivirus "virus" popups on several extensions in Jan 2024, mostly treated as false positives by users ([thread](https://www.reddit.com/r/mangapiracy/comments/1abeg8c/extension_virus/)); (c) fake "Mihon" apps and impersonation groups ([Mihon post](https://mihon.app/news/2025-11-05-potential-threat)); (d) Kakao's public claim that these apps expose devices to viruses, which was disputed in community notes (per the TorrentFreak/Anime Corner links above).
- The theoretical worst case is real, though: native code inside the app can read whatever the app can, e.g. tracker logins.

---

## 2. How other projects do it

### 2.1 Aniyomi (anime)

Same idea, anime-shaped. Extensions are APKs against [`aniyomiorg/extensions-lib`](https://github.com/aniyomiorg/extensions-lib) (compile-only stubs). The flow in the current lib ([AnimeHttpSource docs](https://extension-docs.aniyomi.org/extensions-lib/eu.kanade.tachiyomi.animesource.online/-anime-http-source/index.html), [yuzono contributing guide](https://github.com/yuzono/anime-extensions/blob/master/CONTRIBUTING.md)):

`search / popular / latest` → `getAnimeDetails` → `getEpisodeList` → **`getHosterList(episode)`** → **`getVideoList(hoster)`** → optional **`resolveVideo(video)`** (for expiring links).

A `Video` carries `videoUrl`, title, resolution, bitrate, headers, subtitle/audio tracks, timestamps, and player args. A "hoster" is one mirror/server of the same episode. Anime repos ship **shared extractor libraries** (StreamWish, Filemoon, Doodstream, a JS unpacker, an HLS/DASH playlist parser…) that many sources reuse ([DeepWiki](https://deepwiki.com/yuzono/aniyomi-extensions/4.2-standard-extractor-libraries)). This is exactly what your F66 "host resolvers" are.

**A real example, JKAnime**, from a maintained Aniyomi fork ([src/es/jkanime](https://github.com/yuzono/anime-extensions/tree/master/src/es/jkanime)): about **865 lines** of Kotlin across four files, plus nine shared extractor libraries (Doodstream, Ok.ru, Mixdrop, Mp4Upload, Filemoon, Streamtape, Voe, Vidhide, a universal one). What the code actually does:

- CSS selectors on HTML (title, cover, description, episode list);
- a regular expression to pull `var servers = [...]` (JSON) out of a `<script>`;
- **Base64 decoding** of each server's address;
- a CSRF token read from a `<meta>` tag;
- a **multi-step POST chain**: read a form value → POST it → read the *URL fragment* of the redirect → POST that to an API → read a JSON `file` URL;
- sniffing `Content-Type` to tell a video from a page.

No WebView, no Cloudflare bypass, no heavy crypto in this one. So **it needs: HTTP GET/POST with headers, bodies and redirect info; HTML select; regex; Base64; JSON; and a little state between steps.** That list is the requirements for any Enten option (§3).

### 2.2 Suwayomi-Server (desktop/server, JVM)

Runs **unmodified Mihon manga extensions** on a server by converting each APK's Dalvik bytecode to a JAR (dex2jar), loading it in a child-first class loader, and providing a fake Android layer (context, package manager, preferences) ([PackageTools.kt](https://github.com/Suwayomi/Suwayomi-Server/blob/d5215280/server/src/main/kotlin/suwayomi/tachidesk/manga/impl/util/PackageTools.kt), [DeepWiki: Android compatibility layer](https://deepwiki.com/Suwayomi/Suwayomi-Server/2.3-android-compatibility-layer)). It needs a JVM, covers manga only, and the extension code is just as trusted as on Android. Enten already treats it as an optional, user-run bridge (`mihon-compat.md`); I would keep it that way.

### 2.3 Kotatsu (manga)

No plug-in format. Parsers are a Kotlin library the app links at build time ([kotatsu-parsers](https://github.com/KotatsuApp/kotatsu-parsers)). A new site means a pull request and an app release. The Kotatsu repos were archived on 4 Nov 2025 ([repo](https://github.com/KotatsuApp/Kotatsu)). It is the *safest* model for users (all code reviewed, no runtime loading) and the slowest for fixes.

### 2.4 Seanime (anime/manga desktop app, Go)

The closest living cousin to Enten. Extensions are **JavaScript/TypeScript run in embedded Goja VMs** ([DeepWiki](https://deepwiki.com/5rahim/seanime/7-extension-and-plugin-system)). Five types: manga, online-stream, anime-torrent, custom source, plugin. Installs from a manifest file or a GitHub-based marketplace; update check every 12 hours. Security: plugin manifests declare permission scopes and an **`AllowedDomains`** list for the `fetch` binding, with "unsafe" flags that warn. The torrent-provider API is small: `getSettings()`, `search()`, `smartSearch()` ([docs](https://seanime.gitbook.io/seanime-extensions/content-providers/anime-torrent-provider)); the streaming one is `search`, `findEpisodes`, `findEpisodeServer` ([docs](https://seanime.gitbook.io/seanime-extensions/content-providers/online-streaming-provider)). Goja is written in Go (memory-safe), which is a real difference from native QuickJS (C), but it is still "run the author's JS in your process".

### 2.5 Hayase (torrent anime client)

Torrent sources are a tiny **JSON manifest plus a bundled ES module** exporting `test()`, `single()`, `batch()`, `movie()` ([type definitions](https://github.com/hayase-app/free-torrents/blob/main/index.d.ts)). Simple, JS-based, no sandbox story I could confirm. **Unverified:** whether it sandboxes at all. I read type definitions and a sample, not its loader.

### 2.6 WASM precedents (host side)

- **Zed editor.** Extensions are Rust compiled to **WebAssembly components**, loaded with wasmtime, with the host API described in **WIT**. Dangerous powers (`process:exec`, `download_file`) need the extension's manifest **and** the user's own settings to agree, e.g. `{"kind":"download_file","host":"github.com","path":["**"]}` ([blog](https://zed.dev/blog/zed-decoded-extensions), [capabilities docs](https://zed.dev/docs/extensions/capabilities), [capability_granter.rs](https://github.com/zed-industries/zed/blob/b0911ccc/crates/extension_host/src/capability_granter.rs)). This is the closest design precedent for "declare hosts, user grants".
- **Extism.** A plug-in framework on wasmtime: a manifest with `memory.max_pages`, an `allowed_hosts` list for HTTP, and `timeout_ms` as a hard interrupt; host functions; plug-in kits for Rust, JS, Go, AssemblyScript, .NET, Zig and more ([manifest docs](https://extism.org/docs/concepts/manifest/)). A ready-made, simpler alternative to rolling your own ABI.
- **Wasmtime itself** documents the sandbox model: no raw syscalls, only the imports you link; bounds-checked linear memory; inaccessible call stack; guard regions ([security](https://docs.wasmtime.dev/security.html)). Knobs for limits: **fuel** (`consume_fuel`, deterministic), **epoch interruption** (cheap, time-based), `StoreLimitsBuilder` for memory and instance counts ([Config](https://docs.wasmtime.dev/api/wasmtime/struct.Config.html), [StoreLimitsBuilder](https://docs.wasmtime.dev/api/wasmtime/struct.StoreLimitsBuilder.html), [interrupting](https://docs.wasmtime.dev/examples-interrupting-wasm.html)).
- **JavaScript inside WASM.** Bytecode Alliance's **Javy** embeds QuickJS in a Wasm module (≈869 KB minimum when statically linked, 1–16 KB with dynamic linking) ([README](https://github.com/bytecodealliance/javy)); **jco / ComponentizeJS** builds *components* from JS with a StarlingMonkey (SpiderMonkey) or QuickJS backend ([jco docs](https://bytecodealliance.github.io/jco/starlingmonkey.html)). Rust builds components with `wit-bindgen`; Go and Python have `componentize-go` / `componentize-py` ([component-model docs](https://component-model.bytecodealliance.org/language-support/building-a-simple-component/rust.html), [wit-bindgen](https://github.com/bytecodealliance/wit-bindgen)). I have **not** built or run any of these toolchains; this is from their docs.

---

## 3. What an Enten source actually needs

Putting §1 and §2 together, a source (any mode) needs this much, no more:

| Need | Why | Mihon/Aniyomi name |
|---|---|---|
| search, latest/popular, paging | browse | `getSearchManga`, `getLatestUpdates` |
| details, episode/chapter list | Series page | `getMangaUpdate`, `getEpisodeList` |
| **links for an episode/chapter**: list of mirrors, each with a list of files | what to download | `getHosterList` → `getVideoList` → `resolveVideo`; `getPageList` |
| HTTP GET/POST, headers, body, cookies for the session, redirect URL | multi-step sites | OkHttp |
| HTML select, regex, JSON, Base64 (later AES, JS unpack, m3u8) | reading pages | Jsoup, helper libs |
| filters + per-source settings | UI | `Filter`, `ConfigurableSource` |
| rate limit, retry | politeness | interceptors |

**What it must not need:** files, the library, torrents, other sources' data, the keychain beyond its own settings, a browser. That list is what makes sandboxing practical.

---

## 4. The options for Enten

All three keep the rules: anime and manga never mix (a package declares one mode), English + Spanish in the MVP, **Enten ships zero sources**.

### Option A: declarative recipes only (JSON)

You describe requests and how to read answers. No code runs. Today's `rss`, `torznab`, `json`, `html`, and F64 `ddl` types already are this.

- **Can do:** Nyaa-style RSS, Torznab, JSON APIs, plain HTML lists, DDL indexes.
- **Can't do (cleanly):** JKAnime. The multi-step POST chain, state between steps, Base64 and regex-from-script all need loops, variables and branches. A recipe language that grows those is a programming language with worse tooling and no tests. This is the known failure mode of "just one more field".
- **Security:** best possible. No code. The attack surface is the parser (Rust `serde`/HTML parser) only.

### Option B: user-authored WASM components

A source is a compiled `.wasm` component implementing an Enten WIT contract. The host (Rust, wasmtime) provides a few functions; nothing else exists for the module.

- **Can do:** everything in §3, including JKAnime-style chains, in any language that compiles to a component.
- **Can't do:** Cloudflare, captchas, logins that need a real browser, anything that needs a WebView (same as A).
- **Security:** much smaller surface than "native code in the app" (Mihon) and arguably smaller than an embedded JS engine, but it is *code from strangers*, so §5 applies in full.

### Option C: hybrid (recommended)

Tier 1 = the manifests you already have. Tier 2 = WASM for anything a manifest can't express. Both live in the same `.enten` package format and the same repos. **One new thing to build (the WASM host), no new recipe language.** It replaces F65 (QuickJS script sources).

### Option D (a variant of B, worth naming): "write JavaScript, ship WASM"

The same host as B, but the official SDK also lets authors write **TypeScript**, compiled by `enten-source build` into a WASM component with a JS engine (QuickJS or StarlingMonkey) packed *inside* it ([Javy](https://github.com/bytecodealliance/javy), [jco](https://bytecodealliance.github.io/jco/starlingmonkey.html)).

- **From the host's point of view D = B.** Enten only ever loads a `.wasm`. If the JS engine has a memory bug (QuickJS had seven memory-safety CVEs in builds from 26 Apr to 13 Sep 2025, e.g. [CVE-2025-62491](https://www.cve.org/CVERecord?id=CVE-2025-62491)), the damage stays inside the module's own memory, behind the WASM sandbox. In F65 that same bug would sit in *your process*.
- **Costs:** bigger files (≈1 MB, or much smaller with shared engine linking, per Javy's own numbers), slower than Rust (irrelevant for scraping, which waits on the network), and one more toolchain to document.
- **Why it matters for "users create WASM":** most people who will write a source can write TypeScript, far fewer can write Rust.

---

## 5. Security, compared honestly

### 5.1 What each option exposes

| | Mihon (APK) | QuickJS in-app (old F65 plan, withdrawn) | JSON manifests (A) | WASM (B / D) |
|---|---|---|---|---|
| What runs | native Android code, in the app's process | author's JS in a native C engine | nothing (data) | author's code compiled to WASM, in wasmtime |
| What stands between it and your data | Android's app boundary only; extension is *inside* it | your worker process + QuickJS's missing globals | n/a | wasmtime's sandbox: no syscalls, only imports you link |
| What can the author reach | everything the app can (Mihon FAQ) | whatever you bind into the VM | n/a | only the host functions you wrote |
| Engine bug → escape | n/a (no sandbox to escape) | memory-safety bugs in a C engine are reachable from author JS ([2025 CVEs](https://cvetodo.com/vendors/quickjs-project/quickjs)) | parser bugs only | wasmtime/Cranelift bugs (below), JS engine bug is contained (D) |
| Reviewability of what's installed | read the Kotlin (if you can match source to APK) | read the JS | read the JSON | a binary; **you need the source in the repo and reproducible builds to review it** |

### 5.2 WASM's track record (don't oversell it)

From the RustSec list for wasmtime, read on 6 Dec 2026 ([rustsec.org/packages/wasmtime](https://rustsec.org/packages/wasmtime.html)):

- 2023: **CVE-2023-26489**, a guest-controlled out-of-bounds read/write on x86-64 Cranelift, rated critical ([advisory](https://github.com/bytecodealliance/wasmtime/security/advisories/GHSA-ff4p-7xrq-q5r8)).
- 2026 is much busier: at least **seven advisories rated Critical** between 9 Apr and 5 Dec, most in Cranelift/Winch code generation, one in component-model async handling, plus a High filesystem-sandbox escape and several "guest can panic/abort the host" bugs. The 9 Apr one ([GHSA-jhxm-h53p-jm7w](https://github.com/bytecodealliance/wasmtime/security/advisories/GHSA-jhxm-h53p-jm7w)) is a real guest-to-host-memory escape on aarch64, **but only with 64-bit memories enabled and Spectre mitigations off** (a non-default combination).
- I read the *titles and severities* of the whole list and one advisory in full. I did **not** audit each for exploitability or default-config impact.

**What that means:** the sandbox is strong by design, but its implementation is a big, fast-moving codebase and it *does* get escape bugs. Mitigations that fit Enten:

1. **Turn off what you don't use.** No WASI (no files, clock, sockets, env), no threads, no GC, no 64-bit memories, no exceptions, and **no component-model async/streams/resources**: only strings, lists, records and variants, called synchronously. Many of the 2026 advisories are in exactly those fancier features.
2. **Cranelift only** (not the Winch baseline compiler); **keep Spectre mitigations on** (the default).
3. **Update wasmtime promptly.** Treat it like a browser engine: a wasmtime advisory means an Enten patch release. Watch RustSec in CI.
4. **Limits that survive fuel bugs:** memory cap per module, per-call fuel **and** a wall-clock **epoch** deadline on a watchdog, plus an overall per-call timeout that kills the work. (Several 2026 advisories are about fuel being miscounted or amplified, so don't rely on fuel alone.)
5. **Never accept pre-compiled machine code from a package.** Packages carry `.wasm`; Enten compiles it locally and caches that. (Loading someone else's precompiled artifact skips the whole sandbox.)
6. **Optional hardening, later:** run modules in a separate low-privilege helper process so an escape lands in a process with no secrets.

### 5.3 What a sandbox can *not* fix: the malicious author

Be honest about this in the UI and the docs. A source module can lie, scrape you, or leak what it *knows*. So **design what it knows to be nearly nothing**:

- It sees only: the query text, its own settings (e.g. a mirror, maybe an API key), and the responses it asks for. **Never** the library, other sources, tracker tokens, the keychain, file paths, or your IP-adjacent info beyond what any website sees.
- **The domain allow-list limits where data can go, not whether.** An author who declares `evil.example` can send your search terms there. So the prompt must show the hosts plainly ("this source talks to jkanime.example and cdn.example") and an update that adds a host must re-prompt. Seanime and Zed both use this pattern.
- **Make the host a hard-to-abuse client.** `host.fetch` must: allow only `http`/`https`; refuse loopback, private, link-local and cloud-metadata addresses (**including after DNS resolution and after every redirect**, to stop DNS-rebinding and LAN attacks); cap response size, redirects and request count; apply a per-source rate limit; strip or forbid sensitive headers; keep cookies per source in memory only. The same IP rules must apply to the **download** step when a source returns a file URL.
- **Treat everything returned as hostile data.** Validate sizes and types; sanitize titles (no control or bidirectional-override characters); only accept `https` links; never auto-open anything. (Your Safety Check already treats downloaded files as untrusted.)
- **Supply chain:** pin the author's signing key at first install; an update signed by a different key is a *new* source, not an update; support a revocation list (Mihon's closest equivalent is trusting by repo signing key, §1.4).
- **Honest labels:** show "Code from <author fingerprint>, not reviewed by Enten" for any module. Enten reviews nothing and publishes nothing, per your stance.

### 5.4 Verdict

- **JSON (A)** is safest, but too weak for JKAnime-style sites.
- **WASM (B/D)** is far safer than Mihon's model, and safer than QuickJS-in-the-app, **provided** you keep the capability list tiny, run a minimal wasmtime config, and update it fast. It is **not** "safe because WASM". It is "safe-ish because almost nothing is on offer".
- **Not running third-party code at all** (Kotatsu's model) is the only way to get zero code-execution risk, at the price of a source needing an app update. Not workable for a user-driven source ecosystem.

---

## 6. Side-by-side

### 6.1 Author effort

| | Mihon | A (JSON) | B (WASM, Rust) | D (WASM from TypeScript) |
|---|---|---|---|---|
| Toolchain to start | Android SDK + Gradle + Kotlin | a text editor | Rust + a wasm target + `enten-source` | Node + `enten-source` (jco/Javy under the hood) |
| Typical simple site | ~14 lines on a theme | one JSON file | tens of lines on an SDK crate | tens of lines |
| JKAnime-class site | ~865 lines + 9 extractor libs | **not possible** | similar size, in Rust | similar size, in TS |
| Test loop | emulator/device | `enten-source test` | `enten-source test` (host runs the module with recorded responses) | same |
| Who can write one | Kotlin devs | anyone | Rust devs | web devs |

### 6.2 Capability, speed, compatibility

| | A | B / D |
|---|---|---|
| Multi-step flows, Base64, regex, JSON, state | no | yes |
| Speed | native | Cranelift-compiled WASM ≈ native for the logic; the heavy work (HTML parsing, TLS, JSON) happens in the **host**; scraping is network-bound anyway. Pooled instances are cheap. I did not benchmark, measure in the spike (§9). |
| Works on every OS | yes | desktop yes. Android: **unverified** support tier; iOS needs wasmtime's **Pulley** interpreter and its iOS target is Tier 3 ([tiers](https://docs.wasmtime.dev/stability-tiers.html), [Pulley](https://docs.wasmtime.dev/examples-pulley.html)). |
| Run a Mihon/Aniyomi APK | no | **no** (needs Android classes or a JVM; only the Suwayomi bridge can, for manga) |
| Port a Mihon source | n/a | **manual rewrite**, but the contract is near one-to-one (search/latest/details/chapters/pages; hosters/videos), so it's translation, not redesign. Source IDs and backups already map via `mihon-compat.md`. |

### 6.3 Things no option can do

**Cloudflare challenges, captchas, WebView-only players, logins that need a real browser.** Mihon solves these with the Android WebView. Enten has none, so those sites are out. Two honest notes:

- JKAnime-class sites without a challenge page work fine (§2.1: the real source uses none).
- A future "browser assist" (open the site in a Tauri window, let the user pass the check, hand back a cookie) is conceivable but is a **separate, risky feature**; I don't recommend it for this work. Treat as a later decision.

---

## 7. Recommendation

**Go with Option C + D.** Concretely:

1. **WASM is the only code format.** Drop QuickJS-in-app (F65). JSON manifests stay as the easy tier for torrent and API sites; F64 DDL stays.
2. **One signed package format: `.enten`.** The same file installs from disk or from a repo URL.
3. **A deliberately tiny host API**, in a WIT contract (extends §18.9): fetch (checked), HTML select, regex, JSON, Base64, settings, log. Add AES/unpack/m3u8 helpers later *in the host*, so every source gets them (this is what Mihon's `lib/` and Aniyomi's extractors do by copy-paste).
4. **Authoring:** officially Rust first; TypeScript as the "anyone can write one" path (Option D) once the Rust path is solid. Others (Go, Python) "should work through the component tooling", unpromised.
5. **Shared resolvers** (F66) stay: either small WASM packages of their own or crates compiled into a source; both are the same trust model.
6. **Moving WASM from "Later" to v1.x, Arc 4**, replacing F65, because direct-download sources are what you actually asked for.

Why not just A: JKAnime's real flow (§2.1). Why not just QuickJS: your own security call, now backed by the CVE history and by the fact that WASM gives the same author experience (via D) with the engine inside the box.

---

## 8. Design sketch (for discussion, not final)

### 8.1 The `.enten` package

A plain zip (so it can be opened and inspected):

```
jkanime-es.enten
├─ manifest.json     identity, mode, languages, hosts, kind, limits, version, minApp
├─ source.wasm       the component (omitted for Tier 1 manifests)
├─ icon.png          optional (glyph + hue fallback, as today)
├─ LICENSE, README   optional
└─ SIGNATURE         Ed25519 over the sha256 of manifest + wasm + icon, plus the author's public key
```

`manifest.json` reuses `schema/source-manifest.v1.json` (it already has `type: "extension"` — renamed `wasm` in v1.9 — `permissions.hosts`, and a `wasm` object with `module`, `sha256`, `abi`). Additions to decide: `mode` (exactly one of `anime` | `manga`), `kind` (`torrent` | `ddl` | `stream-links`), `author`, `contentWarning` (Mihon has this now), and the WIT ABI version it targets.

### 8.2 The contract (WIT sketch)

One world per kind, same host imports. Mirrors Aniyomi lib 16 and Mihon, because that's what source authors already know:

```wit
// sketch only; names to be settled
world anime-source {
  import host;                       // fetch, html, regex, json, base64, setting, log
  export info:      func() -> source-info;
  export filters:   func() -> list<filter>;
  export search:    func(q: string, page: u32, f: list<filter-value>) -> result<page-of-series, source-error>;
  export latest:    func(page: u32) -> result<page-of-series, source-error>;
  export details:   func(id: string) -> result<series, source-error>;
  export episodes:  func(id: string) -> result<list<episode>, source-error>;
  export hosters:   func(episode-id: string) -> result<list<hoster>, source-error>;   // mirrors
  export files:     func(hoster: hoster) -> result<list<file-link>, source-error>;    // url, quality, headers, expires
}
// manga-source: same, with chapters + pages instead of episodes/hosters/files
// torrent-source: today's enten:source@1 (search / latest / probe)
```

Keep it to strings, numbers, lists, records, variants. No resources, no async, no streams (see §5.2).

### 8.3 Host capabilities and limits

| Capability | Rule |
|---|---|
| `fetch` | only hosts in `manifest.permissions.hosts`; http/https only; no private/loopback/link-local IPs (checked after DNS and after each redirect); size, redirect and request caps; per-source rate limit; per-source in-memory cookie jar |
| `html.select`, `regex`, `json`, `base64` | done in the host (Rust), so parsing bugs are in code you control and compile once |
| `setting(key)` | the source's own settings only; secrets never logged |
| Filesystem, clock, sockets, env, other sources, library, torrents, keychain | **absent** (not denied: not linked at all) |
| CPU / time / memory | per-call fuel + epoch deadline + overall timeout; a memory cap (the existing sketch says 64 MB / 2 s; tune in the spike) |
| Output | validated and size-capped before it reaches the UI or the downloader |

### 8.4 Installing a source (manual and from a repo)

**Manual (this fixes "I can't install sources manually"):** Sources → Add → **From file** (`.enten` or a bare Tier 1 `.json`).

1. Enten checks the zip structure and manifest, computes the sha256 of the module, verifies the signature if present.
2. A **permission sheet** shows: name, mode, languages, **author fingerprint** (or "unsigned"), kind, **the exact hosts**, "this source runs code written by its author", and what it *cannot* do (files, library, torrents).
3. The user confirms. Unsigned or unknown author gets the stronger wording and a deliberate extra step (e.g. a confirm toggle), not a bigger scarier button.
4. Enten compiles the module locally, stores it in its own folder, and runs a **health check** (the F83 flow).

**From a repo:** the user adds a repo URL. The repo's `index` lists packages with `sha256`, size, version, mode, kind, hosts, and carries the **repo signing key** (same idea as Mihon's `signingKey`). Adding a repo trusts that key for its packages; each package still shows the permission sheet on first install. An update must be signed by the same key, and if it adds hosts or kind, the sheet appears again. A revocation list lets a repo, or a list the user subscribes to, switch a source off.

**Repo index shape:** keep the existing `index.pb` + `entenUrl`/`entenSha256` compatibility fields from `mihon-compat.md` and add a readable `index.json`, as Keiyoushi does. Enten still **names no public repo**.

### 8.5 What stays the same

Zero sources shipped. No Enten-run server. Source health (F83), audit log (F14), Safety Check, per-mode download limits, anime/manga never mixed.

---

## 9. Phased plan (small, verifiable steps)

| Phase | What | Size | Proves |
|---|---|---|---|
| **0. Spike** | Embed wasmtime in the Tauri host with the minimal config (§5.2). Run one hello-world component with limits. Re-implement a JKAnime-shaped flow *privately* against recorded responses. Measure cold start, per-call time, binary size growth, memory. | S | the ABI is enough; numbers for §6.2 |
| **1. Host API + WIT** | `fetch` with all the IP/redirect/size rules, `html`, `regex`, `json`, `base64`, `setting`, `log`; `anime-source` and `manga-source` worlds; tests that hostile modules (infinite loop, huge alloc, fetch to 127.0.0.1, redirect to LAN) are stopped | M | the sandbox rules hold |
| **2. `.enten` package + install** | Zip format, signature check, permission sheet, **From file** on the Sources page, local compile + cache, update/re-prompt rules | M | manual install works, trust UX is clear |
| **3. SDK + CLI** | Rust SDK crate, `enten-source new / build / test / pack / validate`, a recorded-response test harness, a template; docs with the JKAnime-shaped example (private) | M | "users create WASM" is real |
| **4. Repos** | readable index + signing key, add-repo flow, update checks, revocation list, `index.pb` interop | M | community can host sources without you |
| **5. TypeScript path (Option D)** | `enten-source build --ts` through jco/Javy; size + speed check | S–M | JS authors without JS in-process |
| **6. Hardening (optional)** | out-of-process helper; Pulley on iOS/Android if needed; host-side AES/unpack/m3u8 helpers; fuzz the host API | M | defence in depth |

Phase 0 is the gate: if the numbers or the component tooling disappoint, the fallback is the same host with a plain JSON-in/JSON-out module ABI (Extism-style) instead of WIT components, which avoids the component-model features that attract many 2026 advisories. I'd decide that *after* the spike with real data.

---

## 10. Decisions I need from you

1. **Direction.** Confirm: WASM is the only code format; **F65 (QuickJS) is withdrawn**; JSON manifests stay for torrent/API sites. (Your 3 Dec "QuickJS approved" is replaced.)
2. **Authoring languages.** Rust first, TypeScript second (Option D)? Or Rust only at launch?
3. **Themes.** Mihon's biggest win (44% of extensions are theme one-liners). Should the SDK include generic *theme crates* (a "Madara parser" that names no site)? They name no source, but you may still prefer to leave them entirely to the community.
4. **Unsigned installs.** Allow manual install of unsigned `.enten` with a strong prompt (my suggestion, since you want manual install), or require a signature?
5. **Where it runs.** In-process wasmtime for v1 with the hardening in §5.2, or out-of-process from day one (safer, more work)?
6. **Direct sources: download or stream?** The current docs say download-first. Does that stay when the player (F37) lands?
7. **Roadmap.** WASM code plugins move from "Later" to v1.x Arc 4. OK?
8. **Browser assist** for Cloudflare-style walls: never, or revisit later?
9. **Name of the extension.** `.enten` as a zip (my sketch), or something else?

---

## 11. What this would change in the existing docs (not done yet)

- `polished-features.md`: **F65** (QuickJS script sources) → replaced by "WASM code sources"; F64 and F66 stay, F66 resolvers become WASM or compiled-in; **F58** (Create Source) scaffolds a Rust/TS project instead of a JS file.
- `SPEC-technical.md` §18.9 and the "Later" row in §19: promote to v1.x; extend the WIT beyond the torrent-shaped `release`; add the host rules from §8.3.
- `sources.md` ("Direct-download and script sources") and `human/EXTENSIONS.md` Tier 2: describe `.enten`, the permission sheet and manual install.
- `schema/source-manifest.v1.json`: add `mode`, `kind` values, `author`, `contentWarning`; keep `wasm`.
- `safety.md` / `security-lock.md` (was `security-profiles.md`): add the malicious-author rules (§5.3).

---

## 12. Sources and what I did not verify

**Read this session (6 Dec 2026):** Mihon `ExtensionLoader.kt`, `TrustExtension.kt`, `NetworkHelper.kt`, `CloudflareInterceptor.kt`, `source-api` files ([repo](https://github.com/mihonapp/mihon)); [Mihon FAQ](https://mihon.app/docs/faq/browse/extensions); [issue #101](https://github.com/mihonapp/mihon/issues/101); [Keiyoushi source repo](https://github.com/keiyoushi/extensions-source) and [repo branch](https://github.com/keiyoushi/extensions/tree/repo) (index files, 1,726 build files); [yuzono anime-extensions](https://github.com/yuzono/anime-extensions) JKAnime source; [Aniyomi extensions-lib docs](https://extension-docs.aniyomi.org/); Suwayomi, Kotatsu, Seanime, Zed, Extism, wasmtime, Javy and jco pages linked above; [RustSec wasmtime list](https://rustsec.org/packages/wasmtime.html); QuickJS CVE pages.

**Not verified / limits:**
- No confirmed malicious Mihon extension found, from a handful of searches only.
- Mihon's trust-dialog wording comes from a secondary site, not captured from the app.
- I did not read every wasmtime advisory; severity labels are from RustSec's list.
- I did not build or benchmark any WASM toolchain (Rust, jco, Javy), so size, speed and startup are claims from their docs.
- Android support tier for wasmtime, and whether Hayase sandboxes its scripts, are unverified.
- I did not measure how many Mihon extensions need WebView or Cloudflare handling.
- The 44% theme figure counts `theme =` in each extension's build file at one point in time.
- Raw notes: `/workspace/enten-research-notes.md`.
