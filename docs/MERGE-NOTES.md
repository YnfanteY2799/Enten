# MERGE-NOTES (v1.16 · 13 Dec 2026, America/Santo_Domingo)

## v1.16 — RC-19

**Repo:** read-only, still `dd1dc2f`; nothing in the repo was touched. Base = docs v1.15 (backed up as `enten-agent-docs-v1.15.zip`).

1. **Kept from the code:** `Settings` is `deny_unknown_fields`, so every new key has a typed field (see `settings.schema.json` descriptions). `party.guestControl` keeps its enum (host / all) and only its default changes. Skip intro stays on the existing `player.skip.mode`; external players use the F124 `player.external` object.
2. **Merged:** F119's people_follows becomes part of the F149 people model; F133 People page = F149; F131 Journal screen = F150; F47 = F151; F120–F124 / F146 / F147 screens live in the F152 player; F81 likes are the Music favourites.
3. **Prototype-only:** the Design switcher's Original / RC-18 views exist so Yassett can compare; the app may ship New first (D-70).


## v1.15 — RC-18 + the approved backlog

**Repo:** read-only, still `dd1dc2f`; nothing in the repo was touched. Base = docs v1.14 (backed up as `enten-agent-docs-v1.14.zip`).

**Asked:** t95u–t101u (see CHANGELOG v1.15).

1. **Kept from the code (D-40):** `Settings` and `Theme` are `deny_unknown_fields`, so `theme.blurLevel` is a typed field next to `blur_effects`, and `library` / `following` are new top-level fields (`Map<String, Value>` with `#[serde(default)]`, like `stats`). The sidebar's open groups are device UI state in `enten.ui` (like the sidebar width), because `sidebar` in `settings.json` is already a string enum. The collapsed rail's existing `RailFlyout` carries the sub-items.
2. **Merged:** F38 / F39 / F54 / F75 data feed F114–F115; F5 / F28 / F77 feed F116; F48 and F10 carry F119's alerts; F52 moves with the Journal screen F131; F55 moves to phase 3 with the People page F133; F31's Safety Check gains the nine additions (F121) and streaming (F120) builds on it.
3. **Corrected:** the ROADMAP-PHASES / SPEC Later row listed "WASM plugins", which contradicted F65 (approved in Arc 4). The iOS rows and Arc 9 are now out of scope (D-61).
4. **Not merged:** extra sync services (dropped for now), dual subtitles + Anki and local metadata editing (not picked).


## v1.14 — RC-17.1: blur effects (point update)

**Repo:** read-only, still `dd1dc2f`; nothing in the repo was touched. Base = docs v1.13 (backed up as `enten-agent-docs-v1.13.zip`).

**Asked:** t90u (why no blur, which Linux versions) and t91u (small update, not a full RC; Windows / macOS small 2–6 px blur, Linux opt-in, pre-blurred layer trick).

1. **Kept from the code (D-40):** `Settings` in `settings.rs` has no `appearance` section, and `Theme { base, palette }` is typed with `deny_unknown_fields`. So the key is **`theme.blurEffects`**, next to `theme.oled` / `theme.modeTransition`, which the Appearance page already uses; it needs a new field on `Theme`. `accessibility` is an untyped map, but Reduce motion lives there in the docs and in Accessibility in the UI.
2. **Merged:** the repo's `SETUP_STEP_VARIANTS` still animates `filter: blur(8px/6px)`; M06b still removes that. F112 then adds the pre-blurred copy (4 px) behind the setting.
3. **Kept from research:** WebKitGTK version is read at runtime only; it is a hint, not a switch.

## v1.13 — RC-17: road so far + Recap

## v1.13 — RC-17: road so far + Recap

**Repo:** read-only, still `dd1dc2f`; nothing in the repo was touched. Base = docs v1.12 (backed up as `enten-agent-docs-v1.12.zip`).

**Asked:** t89u (see CHANGELOG v1.13).

1. **Kept from the code (D-40):** the repo has no Stats screen yet, only the sidebar entry (`sidebar/utils/defaultNav.tsx`) and `stats: Map<String, Value>` in `settings.rs` (so `stats.roadVariant` / `stats.recapAutoplay` pass `deny_unknown_fields` today).
2. **Merged:** F38's recap card (1080 × 1350) becomes the last card of the F110 story and the F111 export; the RC-16 recap dialog is gone. The aggregation reuses `history` / `units` / `series` / `library_items` from `0001_init.sql`; `stats_daily` stays the F38 draft.
3. **Not merged:** a music bed for the Recap (note only, later with F80).


## v1.12 — RC-16: single user

**Repo:** read-only, still `dd1dc2f`; nothing newer was read; nothing in the repo was touched. Base = docs v1.11 (backed up as `enten-agent-docs-v1.11.zip`).

**Asked:** pt87u (see CHANGELOG v1.12).

1. **Kept from the code (D-40):** the repo's `sessionStore` is still the swap point; v1.12 only changes what it swaps to (a plain `{ locked }` lock session instead of profiles + lock). `keychain.rs` ref `enten:lock` stays; `enten:profile:<id>:pin` is gone.
2. **Removed instead of merged:** `security-profiles.md` is replaced by `security-lock.md` (the lock text was kept, the profile text deleted); the 0007 / 0008 drafts were deleted rather than emptied.
3. **Not changed:** D-54's decorative scale micro-interactions (Yassett: they stay, closed in D-57 d); D-50's Network group stays the real app's 11th group (Security + Devices + Network + his 8).
4. **Code impact before 06b:** `settings.rs` still denies unknown fields; v1.12 adds only `storage.reserveGb` beyond v1.11 (and removes keys that were never in the struct).


## v1.11 — RC-15: F93–F108, no kids profiles, per-profile scope

**Repo:** read-only, still `dd1dc2f` (nothing newer was read; nothing in the repo was touched). Base = docs v1.10 (backed up as `enten-agent-docs-v1.10.zip`).

**Asked:** t84u, pt85u and the 07:18 UTC-4 decision on per-profile scope (see CHANGELOG v1.11).

1. **Kept from the code (D-40):** the repo's `downloads.bindInterface`, `seedRatio`, `seedHours`, `port`, `upnp` keys are extended, not renamed; `safety.blocklistUrls` stays the Safety Check's file-name list (peer lists are separate); accessibility keeps its FOUC path through `localStorage["enten.ui"]`, now filled from the active profile.
2. **Merged instead of added (D-51):** F102 into F21's storage guard, F103 into F82's sharing limits, F93 is the formal name for bind + kill switch, F101 replaces `bandwidth.pauseOnMetered` (still read for old files), `desktop.autostart` / `desktop.closeToTray` replace the prototype's `general.launchAtLogin` / `closeToTray`.
3. **Not merged, flagged:** the real app gets an 11th Settings group, **Network**, where the prototype put the same sections in its existing Network group (D-50); the outside port test needs an opt-in third-party checker; SOCKS5 can't carry uTP / UDP trackers; decorative scale micro-interactions that are not transitions remain (listed in `design/rc-15/README.md`).
4. **Code impact before 06b:** `settings.rs` denies unknown fields, so new keys need struct fields first (STATUS v1.11 table).

## v1.10 — RC-14: profiles and the lock in Setup, the Profile screen, lock settings

**Repo:** read-only, `dd1dc2f` (12 Dec 2026, 03:57 UTC-4). The repo's `docs/` at that commit (newer than the v1.9 zip: STATUS at `d5fcc13`, M PLUS fonts in AGENTS, design-system, SPEC-technical, globals.css) was taken as the base, then v1.10 was applied on top. Line endings normalised to LF.

**Asked:** GAP-20 + t81u (see CHANGELOG v1.10).

**Deliberate divergences found in the code and followed (D-40):** no LISS FormStepper (Setup uses `AnimatePresence` + `SetupStepShell`); the repo's own trimmed kit for settings and setup; M PLUS 1 / M PLUS 1 Code fonts; Settings groups in a sticky pill nav with `?g=`; `setupDone` in `enten.ui` + `settings_set`; `react-router` `createHashRouter`; keychain service `Enten` with `enten:*` refs. **Not followed:** the blur in `SETUP_STEP_VARIANTS` (D-46), and the switch off track at 60 % (fails 3:1 on light bases).

## v1.9 — sources and extensions revised; docs replaced in the repo

**Repo:** read-only check on 9 Dec 2026, HEAD `55cd5e6` (46 commits after `a859ba1`; code read at `0d725f8`, the last commit only restyles 4 UI files). Milestones 01–04 built; findings in `STATUS.md`. The repo's `docs/` (v1.6) was backed up to the box and replaced with v1.9; nothing outside `docs/` was touched, nothing was committed. The working tree was clean before the docs were replaced (the earlier UI work was committed as `55cd5e6`).

**Asked (9 Dec 2026):** t70u "Update the docs, ensure they have the current context from the project… easy to follow… replace the docs directly on Enten (don't add the designs)… give me a prompt… so the steps related to what we changed can be re-implemented correctly (but only if they are done in the app…)".

1. Decisions of 6–9 Dec (t62u–t69u) written as D-30…D-39 in the new `DECISIONS.md`; full list of changes in `CHANGELOG.md` v1.9.
2. Layout: the zip's `enten-docs/docs/` now mirrors the repo's `docs/` exactly (the root `AGENTS.md`, `OVERVIEW.md`, `README.md`, `MERGE-NOTES.md` moved inside `docs/`); `enten-docs/design/` stays in the zip only.
3. Reconciled with code: `ipc.md` (registered vs planned, `repos_add`), `reference/README.md` (built migrations 0001–0004), `build/03` status, `AGENTS.md` §3 → `STATUS.md`.
4. Only code impact: manifest type `extension` → `wasm` (steps in `CHANGELOG.md` → v1.9 → *Code follow-up*). The schema accepts both names, so the current code still compiles against the new embedded schema.


## v1.8 — design RC-13: the Sources page (F83–F89)

**Repo:** not re-read for v1.8; last read-only check HEAD `a859ba1`. Nothing in Yassett's repo was touched.

**Asked (5 Dec 2026):** t60u "can you also improve the Sources page ? make it feel like Enten, and add things to it, that would make it work better, and be more confortable to use".

1. **New IDs F83–F89** (all extend F34 / F64; MVP for health, order, repositories, language and quality, comfort; Polished for Move titles, Share your list and the permission summary). The contract is the new `sources-page.md`.
2. **Settings:** a new `sources` object with `searchMode`, `lang` (profile), `autoUpdate`, `checkEvery`, `timeout`, `rate`. The Sources gear sheet and Settings → Sources & sync render the same keys.
3. **Draft schema** `schema-v9-sources-page-draft.sql`: `source_prefs`, `source_health` (24-row ring), `repo_prefs`, `source_update_pending`. Move titles reuses `follow_rules.source_ids`.
4. **IPC:** `sources_check`, `sources_try_search`, `sources_health`, `sources_set_prefs`, `sources_match_titles`, `sources_move_titles`, `sources_export`, `sources_import_read`, `sources_import_apply`, `sources_update_all`, `repos_preview`, `repos_add`, `repos_set_auto_update`, `repos_check_updates`; event `source_health`.
5. **Files:**
   - New: `sources-page.md`, `schema-v9-sources-page-draft.sql`, `design/rc-13/`.
   - Edited: `polished-features.md` (index, §2.14, item 10), `SPEC-technical.md` (1.8 header, F83–F89 rows), `settings.schema.json`, `SPEC.md`, `design-system.md` (RC-13 screen index), `AGENTS.md` (rule 16), `README.md`, `OVERVIEW.md`, `ROADMAP-PHASES.md` §4.7, `ROADMAP-MVP.md`, `EXTENSIONS.md`, `ipc.md`, `sources.md` (pointer).
   - To stay under 25 MB, the RC-12 HTML and PNGs moved out to `/workspace/enten-docs-moved/rc-12/` (still in `enten-agent-docs-v1.7.zip`); `design/rc-12/` keeps its README and contrast table.
6. **Open points for the owner:** whether *Search asks: In order* ships in the MVP (needs sequential source calls in the Search merge); the per-title match call for Move titles on each adapter; what a script source's `ping()` should be (cheapest call vs an empty search); and the retention of health rows (24 per source in the draft).


## v1.7 — design RC-12: Download controls on the Downloads page (F82)

**Repo:** not re-read for v1.7; last read-only check HEAD `a859ba1`. Nothing in Yassett's repo was touched.

**Asked (4 Dec 2026):** t59u "can we make it so, the Download related settings are tweakable from the same Downloads page ? idk something like Steam in their downloads page".

1. **New ID F82 Download controls on the Downloads page** (extends F4 and F29; MVP for controls, sheet and queue; Direct group v1.x; per-profile Polished). The contract is the new `download-controls.md`.
2. **Settings:** new keys `downloads.{incompletePath, queueOrder, perTransferLimits, sequentialNext, stopWhenDone, autoGrab, encryption, maxPeers, dht, killSwitch}`, `bandwidth.{scheduleEnabled, idleOnly, idleAfterMin, override}`, `directSources.{connectionsPerFile, perHost}`, a new `storage` object and `notifications.onDownloadFinished`. Per-profile ones are overlaid through `profile_settings`.
3. **Draft schema** `schema-v8-download-controls-draft.sql`: `profile_settings`, `transfer_options`, `queue_order`.
4. **Files:**
   - New: `download-controls.md`, `schema-v8-download-controls-draft.sql`, `design/rc-12/`.
   - Edited: `polished-features.md` (index, §2.13), `SPEC-technical.md` (1.7 header, F82 row), `settings.schema.json`, `SPEC.md`, `design-system.md` (RC-12 screen index), `AGENTS.md` (rule 15), `README.md`, `OVERVIEW.md`, `ROADMAP-PHASES.md` §4.6, `ROADMAP-MVP.md`, `EXTENSIONS.md`.
   - To stay under 25 MB, the RC-11 HTML and PNGs moved out to `/workspace/enten-docs-moved/rc-11/` (they're still in `enten-agent-docs-v1.6.zip`); `design/rc-11/` keeps its README and contrast table.
5. **Open points for the owner:** the librqbit rate-limit API (verify; fall back to Enten's own token bucket), per-OS idle detection, and whether *Only download while idle* ships in the MVP or v1.x.


## v1.6 — design RC-11: Search, a working lock and profiles, F80 Music, F81 theme playlists

**Repo:** not re-read for v1.6; last read-only check HEAD `a859ba1`. Nothing in Yassett's repo was touched.

**Asked (4 Dec 2026):** t57u "improve the Search page, to look more Enten like, also, make the Require lock and Profiles functions work in the demo, so I can see how it should work"; t58u "into the Anime details … see the ost, opening and endings … form their own opening/ending playlist".

1. **Search (F1/F2/F67/F70)**: story-first hero (探), a match hero, grouped releases, quiet filters drawer. Routes and params are kept, plus new `kind`, `src` and `filters`. See `polished-features.md` §2.12.
2. **F33 Require lock** and **F63 Profiles** work in the prototype; the contract is the new `security-profiles.md`.
3. **New IDs F80 Music** and **F81 Theme playlists** (Polished, Arc 11); the contract is the new `music.md`. AnimeThemes.moe is an opt-in metadata provider with no bundled media, in line with the no-piracy stance. It was added to the network ledger.
4. **Settings:** `security.autoLock`, `security.passkey` and `music.{animethemes,musicbrainz,detectInFiles,linkOut}`; `security.after` is deprecated.
5. **Files:**
   - New: `security-profiles.md`, `music.md`, `schema-v7-profiles-music-draft.sql`, `design/rc-11/`.
   - Edited: `polished-features.md` (index, §2.12, ledger), `SPEC-technical.md` (1.6 header, F80/F81 rows), `settings.schema.json`, `SPEC.md`, `design-system.md`, `AGENTS.md` (rule 14), `README.md`, `OVERVIEW.md`, `ROADMAP-PHASES.md` §4.5, `ROADMAP-MVP.md`, `EXTENSIONS.md`.
   - To stay under 25 MB, the RC-10 HTML and PNGs moved out to `/workspace/enten-docs-moved/rc-10/` (they're still in `enten-agent-docs-v1.5.zip`).


## v1.5 — design RC-10: Following, Library, Downloads, Home presets, welcome Continue fix

**Repo:** not re-read for v1.5; last read-only check HEAD `a859ba1`. Nothing in Yassett's repo was touched.

**Asked (4 Dec 2026, t56u):** "On the initial screen where the welcome is, I cannot click continue, please fix this, and also, let's improve the Following, Library, and the Downloads pages to look more Enten like, and then let's add a couple more Home Section presets."

1. **F16 welcome Continue** — root cause: Continue was `type="submit"` and advanced in `onSubmit`; the app side viewer is a sandboxed iframe without `allow-forms`, which blocks form submission, so Continue did nothing (Back, a plain button, worked). Once fixed, `location.hash =` was also refused in the opaque-origin frame, so Open Enten and in-app links could not navigate. Fix: plain buttons calling `goForward()`, History-API navigation, guarded `replaceState`, storage with an in-memory fallback, Search and Add-repository no longer `<form>`s. `setup-check.mjs` gained a viewer scenario (sandboxed iframe 480×800 / 640×700 / 1280×800, `about:srcdoc` 640×560, `file://`): fails on RC-09 at step 0, passes on RC-10.
2. **F5 Following → a week in ink**, **F6 Library → a bookshelf**, **F4 Downloads → a calm river** (design; same contracts, phases and routes). See `polished-features.md` §2.11.
3. **F68**: five ready-made section types (`tonight_30`, `followed_week`, `finale_soon`, `ready_offline`, `unread_volumes`) with a preview gallery in the builder, plus Tonight / Offline layout presets (`home.md`).
4. **Files:** `polished-features.md` §2.11 (new) and F68 presets line, `home.md` (registry), `SPEC.md` (v1.5 note, F68 line), `SPEC-technical.md` (v1.5 header, §3.5 rule, F68 row), `design-system.md` (RC-10 index + shared pieces + visual rules), `ROADMAP-PHASES.md` §4.4, `ROADMAP-MVP.md`, `AGENTS.md` (canonical RC-10, rule 13), `README.md`, `OVERVIEW.md`, `EXTENSIONS.md`, `design/rc-10/` (new). Size: RC-09 HTML and PNGs moved out to `/workspace/enten-docs-moved/rc-09/` (they stay in `enten-agent-docs-v1.4.zip`).


## v1.4 — design RC-09: History, For you, Setup fixes

**Repo:** not re-read for v1.4; last read-only check HEAD `a859ba1`. Nothing in Yassett's repo was touched.

**Asked (4 Dec 2026):** "improve the History and For you screens too, make them feel and look Enten" (t54u); "the onboarding does not fully work, please fix this" (t55u).

1. **F19 History → a journal** (design, same contract + phase): hero sentence for the week, resume card, "This time last year", day entries with a prose line, week cover strips, ink month rail. **F72** filters / pause / memories / CSV / clear move into one drawer. New settings `history.paused`, `history.memories`, `history.groupBy` (`settings.schema.json`).
2. **F57 For you → an editorial shelf**: tonight's pick with reason chips, because / mood / people / rewatch / waiting-in-plan shelves, how picks are made; Plan and Not interested on every card; SeaDex still opt-in.
3. **F16 Setup fixed** after a scripted click-through of RC-08: Skip was not clickable, tall steps were cut off with no scroll (phones and short laptops), Español changed nothing, Browse was dead, Back/Next and reloads lost choices, the summary was clipped, the palette step still said "five" and truncated names, and there was no Mihon import. All fixed in RC-09 and written as an acceptance list (`polished-features.md` §2.10; `SPEC-technical.md` §3.5).
4. **Files:** `polished-features.md` §2.10 (new), `SPEC.md` (v1.4 note, Setup and History text), `SPEC-technical.md` (v1.4 header, §3.5, F19 row), `design-system.md` (RC-09 index + visual rules), `ROADMAP-PHASES.md` §4.3, `ROADMAP-MVP.md`, `AGENTS.md` (canonical RC-09, rule 12), `README.md`, `OVERVIEW.md`, `EXTENSIONS.md`, `settings.schema.json`.
5. **Design:** `design/rc-09/` (HTML, README with coverage + Setup fixes, contrast-rc9 with the ink-tint surface, reduced PNGs). `design/rc-08/` keeps its HTML, README, contrast and palettes sheet; its other PNGs moved out of the package (they are in `enten-agent-docs-v1.3.zip`).


## v1.3 — Yassett's decisions + design RC-08

**Repo:** not re-read for v1.3; last read-only check HEAD `a859ba1`. Nothing in Yassett's repo was touched.

**Decisions recorded (Yassett, 3 Dec 2026, t48u):**
1. **Phases for F73–F79: accepted as suggested.** F73 SeaDex, F77 Calendar views, F78 Stats profile → v1.x Arc 7; F79 → Arc 4; F74 Season planner, F75 Franchise watch order → Polished Arc 11; F76 Filler/canon → Polished Arc 12 (badges + own marks may ship earlier in v1.x). `ROADMAP-PHASES.md` §4.1.
2. **F73 SeaDex is opt-in, off by default.** `settings.schema.json` → `seadex.enabled: false` (+ `seadex.optinDismissed`); network ledger row now says **Off**; risk 14 closed. RC-08 hides every SeaDex badge until enabled and shows a one-time opt-in card on anime Series pages.
3. **F76 filler data = both** the user's own marks and community lists the user adds (signed, user-chosen). Enten bundles none and scrapes none. `polished-features.md` F76, `settings.schema.json` `filler`.
4. **QuickJS (rquickjs) approved** as the F65 script sandbox (*withdrawn in v1.9, D-30*). `polished-features.md` F65.
5. **Still open:** whether F67–F70 (Plan list, Home section builder, OLED, search filters) stay in the MVP.
All five are also in `AGENTS.md` §10 (settled decisions 7–11).

**Design RC-08 (t48u–t51u):**
- **Stats (F78) redesigned story-first**: hero sentence with kanji watermark, ink koi and a favourites fan; journey road; genre cover collages; studios/authors; voices/magazines; season shelves; brush-stroke score chart; status river; ink-drop activity; hanko milestones; all tables behind *Show all the numbers*; tracker differences in a side drawer. Same contract and data.
- **Calendar (F77) redesigned**: Today strip, week Timeline with now-line (new default), art-card Week, cover Month with day drawer, poster Season by weekday, mobile Agenda, availability chips (torrent / DDL / SeaDex-if-on / waiting), Follow / Plan / Download quick actions.
- **Mode transition "ink tide"** (F7 shell motion): 560 ms brush wash in the new mode ink, direction by mode, 動/画 seal + koi ripples, store swaps under cover; reduced motion / `theme.modeTransition = "fade"` → colour fade only. Documented in `design-system.md` → Motion.
- **Palettes 13 → 17**: Frieren Night, Journey Night, Akira, Akira Night (Jazz/Jazz Night pattern, each light + dark). 68 AA combinations + OLED, no failures (`design/rc-08/contrast-rc8.md`).

**Files changed:** `AGENTS.md`, `README.md`, `OVERVIEW.md`, `MERGE-NOTES.md`, `docs/human/{SPEC,ROADMAP-PHASES,ROADMAP-MVP,EXTENSIONS}.md`, `docs/reference/{SPEC-technical,polished-features,design-system}.md`, `globals.css` (4 palette blocks + OLED rows), `settings.schema.json` (palette enum, `seadex.enabled` default false, `seadex.optinDismissed`, `filler` note, `theme.modeTransition`), new `design/rc-08/`. `design/rc-07/` keeps HTML, README and contrast; its PNGs moved out to stay under 25 MB (they are in `enten-agent-docs-v1.2.zip`).

# Earlier notes (v1.2 · 3 Dec 2026, America/Santo_Domingo)

## v1.2 — F73–F79 + design RC-07

**Repo:** not re-read for v1.2; the last read-only check was HEAD `a859ba1` (v1.1, same day). Nothing in `C:\Users\yasse\Documents\Projects\LISS\Enten` was touched. v1.2 changes only this docs package.

**What v1.2 adds (agreed with Yassett, 3 Dec 2026: "let's add those 4, and also, a better calendar screen too"):**
- **F73 SeaDex best-release picks** (new; `releases.moe`): badges in Search / Series / batches, *prefer for batches* in rules, upgrade suggestions. Network ledger row added.
- **F74 Season planner** (extends F28): keep / maybe / skip, send keeps to Plan to Watch, auto-follow on premiere, 3-episode check for maybes, end-of-season recap.
- **F75 Franchise watch order** (extends F54): release / chronological, optional entries, progress across entries, *plan the rest*.
- **F76 Filler / canon guide** (extends F27): per-episode badges, skip filler in queue + auto-download. Data only from the user's marks and user-added signed community lists; nothing bundled, nothing scraped.
- **F77 Calendar views** (extends F28): week / month / season, device time zone, My list / Plan / All, on-my-sources filter, countdowns, learned group delays, `.ics` with reminders, manga chapter schedule.
- **F78 Stats profile** (extends F38): local + AniList + MAL + Kitsu with a source picker and a merged view, sync state, charts, local-only library/data/groups/sources, discrepancies with fix actions, favourites, milestones.
- **F79 Direct source on the Series page** (extends F64–F66): *Torrents* ⇄ *JKAnime (direct)* switch, host links per episode, resolver, inline progress into the library.
- **Series page juice** (F7/F15, no ID): facts strip with count-up, trackers card with one-click fix, SeaDex upgrade hint, filler legend, watch-order block.
- **Themes (F12):** Frieren v2 and the new Journey 旅路 palette → 13 palettes, 52 AA combinations + OLED, all passing (`design/rc-07/contrast-rc7.md`).

**Files changed:** `SPEC-technical.md` (v1.2 note, §5.2 rows F73–F79, F12 / §14 / §16.1 palette counts), `polished-features.md` (§2.9 contracts, §3 ledger rows, §5 risks 14–18), `ROADMAP-PHASES.md` (§4.1 suggested phases, arcs 11/12), `ROADMAP-POLISHED.md`, `ROADMAP-MVP.md`, `SPEC.md`, `EXTENSIONS.md` (§11.1), new `schema-v6-planner-stats-draft.sql` (loads after v1–v5), `settings.schema.json` (`journey`; `seadex.*`, `filler.*`, `planner.*`, `franchise.*`, `calendar.*`, `stats.*`), `globals.css` (Frieren v2, Journey, OLED rows), `design-system.md` (RC-07 index), `README.md`, `AGENTS.md`, `OVERVIEW.md`, and `design/rc-07/`.

**Design:** `design/rc-07/` is canonical (HTML, README coverage F1–F79, contrast table, reduced PNGs). `design/rc-06/` keeps its HTML, README and contrast table; its PNGs moved out of this package to stay under 25 MB (they are in `enten-agent-docs-v1.1.zip`).

**For Yassett to decide:** the suggested phases for F73–F79 (`ROADMAP-PHASES.md` §4.1; Arc 7 grows to ≈ 6.5 wk); whether F73 SeaDex is on by default or asks first (it is a community service with no SLA); where filler data comes from (community lists you trust, or only your own marks); and still open from v1.1: whether F67–F70 stay in the MVP, and QuickJS for F65.

# Earlier notes (v1.1 · 3 Dec 2026, America/Santo_Domingo)


## v1.1 — repo re-sync + F64–F72 + design RC-06

**Repo re-sync (read-only).** Yassett's repo `C:\Users\yasse\Documents\Projects\LISS\Enten` was read on 3 Dec 2026 without changing anything: HEAD **`a859ba1`**, 10 commits since `7fb34e9` (the v1.0.1 merge point), plus an uncommitted working tree (title-parser WIP in `src-tauri/src/parse/mod.rs` and `normalize.rs`). Its `docs/` folder, normalised for layout and line endings, is **identical to v1.0.1**, so there were no new doc edits to merge. His wording from v1.0.1 still wins everywhere it applies.

**App progress seen in the repo (for context, not merged into the docs):**
- Rust IPC with five commands: `settings_get`, `settings_set`, `backup_export`, `backup_import` (staged import), `parse_title`.
- `.enten-backup` export and a staged import (`backup.rs`).
- Migrations 0001–0004 (0004 = `import_runs` + `intake_items`, matching `schema-v4-mvp-additions.sql`).
- A release-title parser with ≈ 1000 fixtures and 10 tests, with more parser work uncommitted.
- A `/Settings` placeholder route, sidebar refactors and a Vite bump in the frontend.
- Not yet: librqbit, sources/search, or frontend `invoke` calls. In milestone terms this is the M01 core (storage, settings, backup, parser) being finished; M02 has not started.

**What v1.1 adds (agreed with Yassett, 3 Dec 2026):** F64 DDL sources, F65 script sources, F66 host resolvers (download-first; Enten ships zero sources; his Nyaa and JKAnime sources stay private), F67 Plan to Watch / Read on Search, F68 Home section builder, F69 OLED, F70 search filters + saved searches, F71 Library list + bulk, F72 History filters + CSV, the Frieren palette (12 palettes, 48 AA combinations, all OLED variants checked) and wide-screen layout rules. Files touched: `SPEC-technical.md` §5.2, `SPEC.md`, `polished-features.md` §2.8/§3/§5, `sources.md`, `mihon-compat.md` §3.3 and §5.2, `home.md`, `design-system.md`, `globals.css`, `settings.schema.json` (`theme.oled`, `frieren`, `search.*`, `directSources.*`), new `schema-v5-sources-draft.sql`, `schema/examples/{ddl.json,script-source.js,resolver.js}`, the three roadmaps, `EXTENSIONS.md` §11, `AGENTS.md`, `OVERVIEW.md`, `README.md`. Remaining 円点 titles now read 淵天.

**Design:** `design/rc-06/` is canonical (HTML, README coverage F1–F72, contrast table, reduced PNGs). `design/rc-05/` keeps its HTML + README; its PNGs moved out of this package to stay under 25 MB (they are in `enten-agent-docs-v1.0.2.zip`).

**For Yassett to decide:** whether F67–F70 really go in the MVP (they are small, ≈ 10 days together) or wait for v1.x; the sandbox choice for F65 (QuickJS proposed); and, still open from v1.0.2, the MAL/Kitsu unique-index migration risk and AniList portraits for F55.

# Earlier notes (v1.0.2 · 2 Dec 2026, America/Santo_Domingo)

## v1.0.2 — design RC-05

v1.0.2 does not change the merged repo-docs text from v1.0.1. It adds the **RC-05 clickable prototype** so the docs match the approved feature set (F1–F63).

- `design/rc-05/` — `enten-rc05.html` (single-file, offline), `README.md` (F1–F63 coverage: feature → route → screenshot → phase), and reduced PNGs (`png/{anime-dark,manga-light,mobile,palettes}/`, including all 11 palettes × light/dark and `palettes-sheet.png`). Full-size 1440×900 / 780×1688 shots are in the `enten-rc05-part*-of-4.zip` files, not in this docs zip (size).
- `design/rc-04/` was trimmed to `enten-rc04.html` + `README.md` so the package stays under 25 MB.
- The prototype now uses PascalCase hashes (`#/Home`, `#/Import`, `#/Calendar`, `#/Settings?g=…`); lowercase hashes are rewritten. All eleven palettes from `globals.css` are in the picker. The app mark is the animated 淵天 EntenIcon (some older doc titles still say 円点; the icon and the prototype say 淵天).
- Open items from v1.0.1 §5 that RC-05 closes: (1) prototype deep links are PascalCase, and `#/Calendar` exists; (2) the six scene palettes are in the prototype. Still open: the CI contrast check waits on CI; the new unique MAL/Kitsu indexes could fail a migration that already has duplicate IDs; whether F55 may load AniList portraits is still your call (the prototype uses initials and silhouettes).

The v1.0.1 merge notes follow, unchanged.

---

# MERGE-NOTES: docs v1.0 → v1.0.1 (2 Dec 2026, America/Santo_Domingo)

**What this is.** v1.0 was built from the package copy of the docs, not from the docs inside your repo, so it lacked the edits you made in `C:\Users\yasse\Documents\Projects\LISS\Enten\docs`. v1.0.1 = v1.0 + all of your repo-docs edits. **Your edits win on every conflict.** Nothing you wrote was dropped; the only changes to your wording are the four small consistency adjustments listed in section 3.

**How your edits were found (read-only, nothing in your repo was touched).**
- Docs import commit `a1abe20` is byte-identical (after line-ending normalisation) to package v0.7, for all 53 files. So base = v0.7.
- Your edits = `git diff a1abe20 7fb34e9 -- docs` (HEAD 7fb34e9): 16 commits, 21 files, +1046 / −437 lines. You added **no new files** and deleted none after the import.
- Each file was merged three ways (base v0.7, your HEAD, v1.0) with `git merge-file`. Files v1.0 never touched took your version as-is. Conflicts were resolved by hand (section 3). Afterwards every line you added was checked to be present in v1.0.1. Only the 3 lines in section 3 differ, on purpose.
- Mapping: the repo's `docs/AGENTS.md`, `docs/OVERVIEW.md`, `docs/README.md` are the package root files `AGENTS.md`, `OVERVIEW.md`, `README.md`. The repo has no `design/` folder, so the prototypes are untouched. Line endings: your repo files are CRLF; the package stays LF.
- Re-validated after merging: `schema-v1/v2/v3` + `schema-v4-mvp-additions` + `schema-v4-polished-draft` load in order in SQLite (69 tables, no FK errors; the `ENTEN_PATH` collation had to be registered first, as your comment says); `settings.schema.json` is valid JSON Schema; no broken relative links; no leftover conflict markers.

## 1. Files you changed, what changed, how merged

| File | Your change (one line) | Merge |
|---|---|---|
| `AGENTS.md` | Eleven palettes (rule 8, 44 AA combos in rule 9, theme file is `src/css/app.css`); `sqlx` features `runtime-tokio`; runtime-checked `query`/`query_as`, no `.sqlx/`; revive/replace-trigger and `Db::write` re-entry warnings; PascalCase app routes; `bun run td`; CI deferred | Merged with v1.0 (my rules 13–14 and the rest untouched). One addition, see 3c |
| `OVERVIEW.md` | "five palettes" → "eleven palettes" | Clean |
| `README.md` | globals.css described as 11 palettes | Clean, plus v1.0.1 version note and a `MERGE-NOTES.md` line |
| `docs/build/00-repo-hygiene.md` | CI deferred until after the MVP; dev script is `td`; item 7 reworded | Your file as-is (v1.0 never touched it) |
| `docs/build/01-storage.md` | `sqlx` runtime-tokio; runtime-checked queries, no `.sqlx/` cache | Clean (v1.0 F35/0004 section kept) |
| `docs/build/06-theme-shell.md` | Copy theme over `src/css/app.css`; eleven swatches; contrast check for 44 combos | Clean, plus fix 3b (the F36 section kept) |
| `docs/build/10-reader.md` | Reader route `#/Read/:id` | Your file as-is |
| `docs/build/18-player-libmpv.md` | `#/Series` route | Clean (F37 section kept) |
| `docs/human/ROADMAP-MVP.md` | 5 → 11 palettes; 20 → 44 QA combinations | Clean + conflict 2a |
| `docs/human/ROADMAP-POLISHED.md` | 20 → 44 combinations; "× 11 palettes" | Clean |
| `docs/human/SPEC.md` | 11 palettes everywhere (look, setup step 4, §16 TL;DR); six new palette rows (Jazz, Jazz Night, Tokyo, Tokyo Jazz, Tokyo Night, Tokyo Jazz Night) with inks; glossary | Clean + conflict 2b |
| `docs/reference/README.md` | globals.css = eleven palettes | Clean |
| `docs/reference/SPEC-technical.md` | PascalCase routes in headings; F12 row, palette tokens table (+12 rows of colour values), §16 pickers, 44 combinations; sqlx runtime-checked | Clean + conflict 2c |
| `docs/reference/design-system.md` | Palette list incl. six new ids and `THEME_SCENE_PALETTES` scene note; PascalCase screen routes; eleven swatches | Clean + route fix 3a |
| `docs/reference/globals.css` | Six new palettes (eleven total), CSS import changes (~1,190 lines) | Your file as-is |
| `docs/reference/ipc.md` | `PaletteId` type has the six new ids | Your file as-is |
| `docs/reference/sync.md` | `#/Sync` route | Clean |
| `docs/reference/schema-v1.sql` | `ENTEN_PATH` collation on paths; MAL/Kitsu ids unique **per mode**; dropped/added indexes; `*_revive` triggers (library_items, follow_rules, repos, sources); `sync_queue_replace` trigger; `json_valid` checks on sync_conflicts | Your file as-is |
| `docs/reference/schema-v2-safety.sql` | Dropped redundant `torrent_files_torrent`; added `safety_events_infohash` | Your file as-is |
| `docs/reference/schema-v3-home.sql` | Park-then-swap note for `home_blocks.position`; dropped `home_blocks_mode` | Your file as-is |
| `docs/reference/settings.schema.json` | `appearance.palette` enum accepts all eleven ids | Merged with v1.0's new top-level keys (conflict 2d) |

## 2. Conflicts (same lines changed by both sides). Your side won.

a. `ROADMAP-MVP.md`, QA bullet: v1.0 had added the F36 screen-reader bullet just above; kept it. Your "44 combinations" wording kept.
b. `human/SPEC.md`, F12 checklist line: v1.0 had also reworded the F11 line (18 groups, Security & privacy); kept it. F12 now says 11 palettes.
c. `SPEC-technical.md` milestone QA line: v1.0 had added "the F36 screen-reader pass"; kept it with "all 44 palette combinations".
d. `settings.schema.json`: v1.0 reformatted the file and added new keys; kept all keys, used your eleven-id palette enum (your order).

## 3. Places where I adjusted for consistency (your intent kept)

a. **Home route.** F32 (v0.8) made Home canonical with Discover as an alias. Your PascalCase rule did not cover it, so: `design-system.md` heading → `#/Home` (alias `#/Discover`); `build/07-search-downloads.md` → `#/Home` canonical, `#/Discover` aliases it.
b. **`build/06-theme-shell.md` item 10:** your edit joined two list items ("run in CI.11. Copy LISS…"). I split them back into items 10 and 11 and added "(CI is deferred until after the MVP, so run it locally until then)" to match your deferral.
c. **`AGENTS.md` router line:** added `#/Home` (canonical; `#/Discover` aliases it) to your PascalCase route list.
d. **New v1.0 text updated to your numbers:** `polished-features.md` rule 4 "20 AA combinations" → 44. Added rule 8 to `polished-features.md` and a comment in `schema-v4-polished-draft.sql`: F63's table rebuilds must keep your collation, revive/replace triggers, json checks and per-mode MAL/Kitsu unique indexes; F34/F35 must look series up by `(mode, id)`.
e. Version headers bumped to 1.0.1 (README, SPEC, SPEC-technical, EXTENSIONS) with a change note.

## 4. For your review (not changed, decide)

1. **Prototype vs product routes.** I kept every prototype deep link lowercase (`#/settings?g=security`, `#/sync?tab=conflicts`, README's RC-04 hash list, home.md `#/home?edit=1`), the same way your AGENTS note keeps RC-03 lowercase. If you want product deep links PascalCase too (for example `#/Settings?g=<id>` in SPEC-technical §14), say so. RC-04 also has a calendar view (`#/calendar`) that is not in your PascalCase route list yet.
2. **Palettes vs prototype and new features.** The RC-04 prototype (and the PNG indexes) still has only the five original palettes; the six new ones exist only in your CSS and the docs. I did not touch anything under `design/`.
3. **44 combinations "must pass AA":** your SPEC wording is a requirement, while `SPEC-technical` F12 still says "pass WCAG AA (checked in CI)". With CI deferred, nothing checks it until `tools/check-contrast.ts` runs locally (M06).
4. **CI deferred:** F12, ROADMAP-MVP ("contrast check in CI") and a few v1.0 milestone texts still say "in CI". They read as "once CI exists".
5. **Schema:** your new `series(mode, mal_id)`/`(mode, kitsu_id)` UNIQUE indexes can fail a migration on an existing database that already has duplicate ids. Harmless for a new install.
6. **`schema-v1.sql` cannot be applied by plain `sqlite3`** because of `ENTEN_PATH` (your own comment). My SQL checks in this package register a stand-in collation.
