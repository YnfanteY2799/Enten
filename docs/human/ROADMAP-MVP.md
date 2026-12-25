# Enten: the road to the MVP

> **TL;DR** Eight "episodes", about **16–17 weeks** for one focused developer, **plus about 4–5 weeks** for the three small additions in docs v1.0 (open-in-Enten + drop folder, F35 tracker list import, the F36 accessibility slice). At the end, Enten is a **usable desktop app (Windows, macOS, Linux) plus an Android beta**. You can add your own sources, follow anime and manga, have new releases download and file themselves, then watch them in your player or read them in the built-in reader, with progress synced to AniList, MAL or Kitsu. Everything stays on your disk.

> The boxes are the plan and are not ticked as things are built. What works today is in [`STATUS.md`](../STATUS.md).

*Durations are rough and assume one person working full time on it. Dates in the chart are illustrative (week 1 = whenever you start). The feature numbers (F1–F36) point to [SPEC.md](SPEC.md) §19 and the acceptance criteria in [SPEC-technical.md](../reference/SPEC-technical.md).*

```mermaid
gantt
    title Enten MVP (≈ 16.5 weeks)
    dateFormat  YYYY-MM-DD
    axisFormat  %d %b
    section Foundations
    第一話 Core + storage          :e1, 2027-01-04, 18d
    第二話 Shell + sources         :e2, after e1, 14d
    section The good stuff
    第三話 Library, series, playback :e3, after e2, 18d
    第四話 Rules + scheduling      :e4, after e3, 14d
    第五話 The reader              :e5, after e4, 14d
    第六話 Sync                    :e6, after e5, 11d
    section Ship it
    第七話 Android beta            :e7, after e6, 14d
    最終話 Polish + release        :e8, after e7, 14d
```

**The rules of the road**
- **Design is done.** RC-08 is the reference for every screen (`design/rc-08/`; RC-07 for screens it did not change; RC-03.1 look with F1–F79 working and phased; RC-06 / RC-05 for unchanged screens). v1.3 adds no MVP items either (the ink-tide mode flip and the four new palettes ride on F7/F12 in M06; ≈ 1.5 d). v1.2 adds no MVP items (F73–F79 are v1.x or Polished; the MVP Calendar keeps its week view). v1.1 adds four small MVP items: F67 Plan list, F68 section builder, F69 OLED, F70 search filters. Build to it, and don't redesign mid-flight.
- **Each episode ends with something you can actually use,** even if it's ugly underneath.
- **"Done" means the acceptance criteria pass,** not "the code compiles".
- **The app never ships a source.** Test with your own feeds, a local Jackett/Prowlarr, or the fictional `*.example` fixtures.

**Build order for an agent** is slightly stricter than this story order: storage, parser, sources, the torrent engine and the Safety Check (F31) land *before* the visual shell. That order is in `docs/build/` and `AGENTS.md`. This roadmap stays the human "episodes" view.

---

## 第一話 · Episode 1: "The Ink Well" (core + storage)
**≈ 2.5 weeks** · *the boring, sacred foundation*

> **TL;DR** The Rust core that everything stands on: the title parser, the source adapters, the local database, and backups. No pretty UI yet.

**Goal:** Enten can understand release names, ask sources for results, and remember things safely.

**At the end, you can now…**
- feed it `[SubsPlease] Sousou no Frieren - 28 (1080p)` and get back "Frieren, E28, 1080p, SubsPlease"
- point it at an RSS, Torznab, JSON or HTML manifest and get merged, ranked results
- export and import a `.enten-backup` and get exactly the same data back

**Checklist**
- [ ] Title parser (`core::parse`) with 500+ table-tested real titles (anime and manga)
- [ ] `enten.db`: schema v1 from the spec, `sqlx` migrations, WAL, a single writer task
- [ ] `settings.json` + a keychain wrapper (secrets never touch the db)
- [ ] Manifest loader + JSON Schema validation (`schema/source-manifest.v1.json`)
- [ ] Adapters: `rss`, `torznab`, `json` (JSONPath), `html` (CSS selectors)
- [ ] Aggregation: parallel fan-out, timeouts, dedupe by infohash, ranking
- [ ] Rate limiter, ETag caching and backoff per host
- [ ] AniList client (metadata, cache with a 24 h TTL)
- [ ] Backup & restore (F18) via `VACUUM INTO`
- [ ] **Tracker list import logic (F35, added in docs v1.0):** AniList username/account and MyAnimeList XML, preview + non-destructive merge + undo, sharing the matcher with F34

**Definition of done:** the parser and aggregation tests are green in CI; a backup round-trip (export → wipe → import) is byte-for-byte equivalent in content; no secret ever appears in the db or the logs.

---

## 第二話 · Episode 2: "Opening the Door" (shell + sources)
**≈ 2 weeks** · *first time it feels like Enten*

> **TL;DR** The real app window: theme engine, the foldable sidebar, Setup, the Sources screen, Search, and downloads that actually download.

**Goal:** a first-run user can set Enten up, add a source, search, and grab something.

**At the end, you can now…**
- launch Enten, walk through Setup over the koi pond, and pick your palette
- add a feed with a live **Test**, drag it to the top, and watch its health dot
- search "frieren", see merged results with source tags, and hit **Get**, which really downloads it

**Checklist**
- [ ] Theme engine: Light/Dark/System × 11 palettes × mode inks (F12), contrast check in CI
- [ ] App shell + mode switch + **collapsible sidebar** with ⌘/Ctrl+B (F17)
- [ ] Setup, all seven steps (v1.10: + a lock step, F90; Milestone 06b), with the `SetupBackground` slot (F16); passes the RC-09 acceptance list, the RC-10 embedding rule and (M14) the F33 lock contract in `security-lock.md` §1 (`polished-features.md` §2.10–§2.11: Continue / Open Enten work inside a sandboxed iframe; Skip reachable, scrollable stage, EN/ES live, Browse, Back/Next/reload keep choices, Mihon import option, full summary), desktop and phone
- [ ] **App lock to RC-16** (Milestone 06b, `build/06b-setup-lock.md`): Settings → Security (PIN, auto-lock, start / minimise / system lock, wrong-try pause, hide in the app switcher, honest forgot) and Devices; Setup's Lock step; the profile placeholder removed from the repo; no migration (F33, F90, F92). Enten is single-user (D-55): no profiles, no Profile screen, F63 and F91 withdrawn
- [ ] **Desktop integration** (Milestone 06c, v1.11): tray + close-to-tray (F97) and start with the system (F105); v1.x extras in the same milestone: when downloads finish F98, media keys F99, clipboard magnets F106, global shortcuts F107
- [ ] **Engine follow-up** (Milestone 04b, v1.11): VPN guard F93, disk guard F102, seeding end action F103 and Settings → Network; v1.x extras: blocklists F96, proxy F100, laptop & metered F101
- [ ] Sources screen: installed, browse repos, add dialog, detail sheet, empty state (F14)
- [ ] Search with filters and source chips (F1), series matching (F2)
- [ ] Sources page to the RC-13 design: health, order and Search asks, repository preview + trust, Available / Update all, per-source language and quality (F83–F86, F89; `sources-page.md`)
- [ ] librqbit wired up and the Downloads screen (F3, F4), with the F82 controls: limits, pause all, schedule sentence + override, Download settings sheet, queue order (`download-controls.md`)
- [ ] **Safety Check (F31):** metadata-only file-list policy, quarantine folder, Defender / macOS quarantine on desktop, badges on Downloads, Settings → Safety (default Balanced)
- [ ] **Configurable Home (F32):** per-mode boards, Customize / edit mode, local blocks, and "latest from a source" after you import one. (Tracker-filled blocks wait for Polished.)
- [ ] **Local sources:** import a manifest file or a folder on disk; pasted RSS/Torznab still works. No public catalogue.
- [ ] ⌘K palette + keyboard basics (F13)
- [ ] **Open-in-Enten + drop folder (F3, added in docs v1.0):** opt-in `magnet:` / `.torrent` handlers, a watched drop folder with an Inbox; the Add sheet shows the Safety result before anything starts
- [ ] **Accessibility rules from the first screen (F36 slice, added in docs v1.0):** focus ring, accessible names, text scale 85–160 %, contrast option

**Definition of done:** a fresh install → setup → add a feed → search → download completes in under 2 minutes; every screen so far matches RC-03 in both modes, light and dark.

---

## 第三話 · Episode 3: "The Library Arc" (library, series, playback)
**≈ 2.5 weeks** · *where your stuff lives*

> **TL;DR** Files get organized, the Series page becomes the showpiece, and pressing Play opens your player *and* knows when you've finished.

**Goal:** downloaded things become a beautiful, browsable library you can watch from.

**At the end, you can now…**
- see your anime as a cover grid and your manga as a shelf, both perfectly named on disk
- open a series page with the mosaic reveal, the episode stills and the countdown
- press **Play** in mpv, VLC or MPC-HC, close it at 90 %, and see the episode marked watched, with no prompt
- check **History**, and get your disk back with **Free up space**

**Checklist**
- [ ] Library scanner + naming templates + sidecars (F6)
- [ ] Series detail, both layouts (F7). Home spotlight lives in F32 (already in Episode 2); keep it feeling like the RC-03.1 hero (F9 art direction)
- [ ] Smart Up Next (F26) and History (F19, the RC-09 journal)
- [ ] Watch progress via mpv IPC, VLC HTTP and the MPC-HC web interface (F20)
- [ ] Storage management: usage per series, auto-delete rules, trash (F21)
- [ ] Themed backgrounds (Ambient) from the series art

**Definition of done:** "Rebuild library" restores everything with progress intact; the watch-progress acceptance test passes on Windows (all 3 players) and on Linux/macOS (mpv).

---

## 第四話 · Episode 4: "Set It and Forget It" (rules, notifications, scheduling)
**≈ 2 weeks** · *the magic trick*

> **TL;DR** Follow a series and walk away. New releases arrive, get filed, maybe get upgraded to a v2, and you get a ping.

**Goal:** auto-download that you trust completely.

**At the end, you can now…**
- follow a show from the **seasonal calendar** and forget about it
- wake up to "Frieren · Episode 28 is ready"
- see a v1 quietly swapped for a v2 two hours later
- set "full speed at night, half speed while I work"

**Checklist**
- [ ] Poller, rules, dedup, dry run, Run now (F5)
- [ ] Per-series release preferences + auto-upgrade (F25)
- [ ] Bandwidth schedules (F29)
- [ ] Seasonal calendar with Follow (F28)
- [ ] Notifications + the in-app bell (F10)

**Definition of done:** a matching release is queued within one poll interval; restarts never double-grab; every skip has a reason in the dry run.

---

## 第五話 · Episode 5: "Right to Left" (the reader)
**≈ 2 weeks** · *manga mode gets its heart*

> **TL;DR** A fast, respectful manga reader: RTL spreads, webtoon scroll, and it never loses your page.

**At the end, you can now…** open Dandadan Ch 178, read it as a two-page spread, flip to webtoon for a manhwa, close the app mid-chapter, and come back to the exact page.

**Checklist**
- [ ] CBZ/ZIP, image folders, PDF
- [ ] Paged (RTL, spreads, offset) + webtoon modes, plus fit modes and zoom
- [ ] Tap zones, keys, scrubber, chapter list, auto-advance
- [ ] Progress per page, read at ≥ 95 % (F8)
- [ ] The sidebar is forced to the rail in the Reader

**Definition of done:** the next page shows in < 50 ms when preloaded; the memory caps hold (300 MB desktop / 150 MB mobile).

---

## 第六話 · Episode 6: "Keeping Score" (sync)
**≈ 1.5 weeks** · *your lists update themselves*

> **TL;DR** Connect AniList, MAL or Kitsu, and watching an episode updates your list. Conflicts get a friendly "which one?" instead of a silent overwrite.

**At the end, you can now…** connect AniList in your browser, watch E28, see AniList update, and resolve "Ep 31 here vs Ep 33 there" in one click. Or flip a series to **incognito** and keep it off the record.

**Checklist**
- [ ] OAuth for AniList / MAL / Kitsu, with tokens in the keychain (F15)
- [ ] Mapping, primary tracker, threshold, two-way / push-only, private mode
- [ ] Offline write queue + conflict store + the Conflicts tab
- [ ] Tracking chip + popover on the Series page
- [ ] Per-series incognito (F30)
- [ ] Filler/recap: user marks only for now (F27, community lists only once a data source exists)

**Definition of done:** offline edits sync when you're back online, with no duplicates; incognito series send zero items to the queue.

---

## 第七話 · Episode 7: "Pocket Edition" (Android beta)
**≈ 2 weeks** · *Enten in your pocket*

> **TL;DR** The same app on Android, with mobile layouts and the platform's rules respected: storage permissions, a foreground service, and Android 15's background limits.

**At the end, you can now…** pick a folder on your phone, start a 20 GB batch, lock the screen, and have it finish across several background windows. Then open an episode in VLC for Android and have the progress come back.

**Checklist**
- [ ] Mobile layouts + the 5-tab bar; Sources/Sync via Settings and ⌘K
- [ ] SAF folder picker, staging in app storage, then a move on completion
- [ ] `dataSync` foreground service, plus `onTimeout` → checkpoint → resume via WorkManager
- [ ] Rule polling with WorkManager; Wi-Fi-only and charging-only options
- [ ] Player intents with position results where supported (F24, F20)

**Definition of done:** the 20 GB batch acceptance test passes with no corruption; notifications work on Android 13+.

---

## 最終話 · Final episode: "Curtain Call" (polish + release)
**≈ 2 weeks** · *make it shippable*

> **TL;DR** English and Spanish, signed self-updates, log export, and a hard QA pass over every screen in every palette. Then ship the desktop 1.0 and the Android beta.

**At the end, you can now…** switch Enten to Español, get "Enten 1.0.1 is ready, restart to update", and send a bug report with logs that hide your secrets automatically.

**Checklist**
- [ ] i18n: EN + ES with ICU messages, a lint rule against hard-coded strings, pseudo-locale QA (F23)
- [ ] Tauri updater with signed bundles; stable channel (F22). Signing keys are only needed when you distribute builds; local dev can ship the UI fail-closed
- [ ] Log rotation, local crash capture, redacted "Export logs"
- [ ] **F36 screen-reader pass** (NVDA/Narrator, VoiceOver, TalkBack) on Setup, Search, Downloads, Library, Series and Settings; no clipped labels at 150 % text
- [ ] QA of the 44 palette × base × mode combinations, keyboard-only pass, reduced motion
- [ ] Perf budgets: ≤ 1.5 s startup, ≤ 200 MB idle, 60 fps lists
- [ ] Installers for Windows, macOS and Linux, plus the Android APK; the legal note everywhere it belongs

**Definition of done (the MVP):**
- ✅ All of **F1–F36** meet their acceptance criteria (F36 is the accessibility *slice*; F34's Suwayomi bridge is not MVP).
- ✅ A brand-new user follows one anime + one manga in **under 2 minutes**, and the next release lands with **zero** further input.
- ✅ The Android beta passes its long-batch test.
- ✅ No telemetry, no bundled sources, no secret in any file outside the keychain.

---

### Running alongside: the source kit, basic edition
The JSON Schema is already published (`schema/`). During episodes 2–4, a minimal `enten-source validate` + `test` is useful for your own testing. The full developer kit (signing, `build-index`, the repo template) is on the **[polished roadmap](ROADMAP-POLISHED.md)**.

*次回予告 (next time): the Polished version. →* **[ROADMAP-POLISHED.md](ROADMAP-POLISHED.md)**
