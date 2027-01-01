# M09 — Pluggable trackers, following, rules, and scheduling

> **Rewritten in docs v1.52 (31 Dec 2026, D-103, D-104).** Pluggable trackers and metadata live here inside M09 (there is **no separate M08b**). M10 (reader), M19 (Windows player), and F121 (stronger Safety Check, migration `0047_safety_known.sql`) are already built; **M09 is the next milestone**. The player follow-up M18b is dropped (D-104), and prefetching the next episodes/chapters moves here. New migrations start at **`0048`**.

## Goal

1. **Decouple Enten from hardcoded AniList:** make trackers and metadata **pluggable** so the user's main tracker is whichever provider they choose (launch providers: **AniList**, **MyAnimeList**, **Kitsu**, and **Local-only**; later providers: SIMKL, TMDB/Trakt, Shikimori, MangaUpdates, MangaBaka).
2. **Automate following safely:** follow a series or a release group once; Enten polls enabled sources, applies release prefs and scanlator priority with fallback, runs **F31 + F121 Safety Checks** automatically on every auto-grab, prefetches the next episodes/chapters ahead of playback/reading, and surfaces upcoming releases in a Release Radar and seasonal calendar.

## Context

- Repo reality checked at `e44e6faa` (31 Dec 2026): `anilist` is referenced **666 times** across `src-tauri/**/*.rs` and `series.anilist_id` sits in migration `0001_init.sql`. Refactoring this now — before M09 rules and M12 two-way sync add more call sites — is far cheaper than untangling it later.
- Contracts: `docs/reference/sync.md` (updated v1.52), `docs/reference/safety-more.md` (F121), `docs/reference/library.md` (skipped/filler marks), `docs/reference/rc22-leftovers.md` (F178, F187–F189), `docs/reference/ipc.md` (`rules_*`), SPEC §9 (F5, F25–F29).
- Decisions: D-100 (M10 before M09), D-101 (F121 safety before M09), D-103 (pluggable trackers inside M09 + release group follow, release radar, scanlator priority, prefetch), D-104 (player follow-up M18b dropped).
- Suggested migrations: `0048_tracker_providers.sql` and `0049_follow_rules_v2.sql`.

## Scope

**In:**

### Part A — Pluggable trackers & metadata layer (before rules)
1. **Provider trait (`TrackerProvider` / `MetadataProvider`):** provider-agnostic Rust trait in `src-tauri/src/trackers/` for search, series metadata, airing/release schedules, synonyms/aliases, and external links (used later by M29).
2. **Main tracker = user's choice:** no hardcoded AniList. The user chooses their main tracker in Setup and Settings → Sync & Metadata.
   - **Launch providers:** **AniList**, **MyAnimeList (MAL)**, **Kitsu**, and **Local** (zero external tracker calls; works completely offline).
   - **Where Local gets its data:** titles, covers, episode/chapter lists and numbering come only from the user's own files and folders (names, embedded metadata, `cover.*`/`folder.*` images, CBZ `ComicInfo.xml`, EPUB metadata), from the user's enabled sources' release listings, and from manual edits. The calendar and Release Radar in Local mode show only what those sources have actually released, plus ETAs guessed from the series' own past release rhythm (clearly labelled as estimates). No airing dates come from any outside service.
   - **Designed for later providers (trait-ready, not built in M09):** SIMKL, TMDB/Trakt, Shikimori, MangaUpdates, **MangaBaka**.
3. **Generic external-IDs model & Fribb ID maps (migration `0048_tracker_providers.sql`):**
   - Add `series_external_ids (series_id, provider, external_id, PRIMARY KEY (series_id, provider))` and `tracker_providers` config table.
   - Backfill existing `series.anilist_id` rows into `series_external_ids (provider = 'anilist')` without losing data, and move every direct `anilist_id` read across the 666 Rust call sites to the generic resolver.
   - **`series.anilist_id` stays only as a read-only cache** during M09: the resolver writes it, and nothing reads it directly. Dropping the column is a later cleanup migration after M12, once nothing depends on it.
   - Bundle/cache **Fribb anime-offline-database / ID mapping** lookups (opt-in refresh, cached locally) so a series tracked on AniList, MAL, or Kitsu resolves to the same canonical entry and supports M28/M31 cross-tracker matching.
   - Replace hardcoded AniList metadata calls in Home, Search, Series, Calendar, and Setup with the active `MetadataProvider`.

### Part B — Following, rules, scheduling, and prefetch (migration `0049_follow_rules_v2.sql`)
4. **Series follow rules & release prefs (F5, F25, F26, F28, F29):** follow toggle, rule editor, defaults + per-series prefs, poller (15 min default while app/tray/daemon is running), dry run (14 days), run now, dedup and upgrade window (v2 / better group within 6 h; optional BD window up to 180 days after finale), next-release ETA, Up Next data (F26), seasonal calendar via the active metadata provider (or local schedule in Local-only mode), bandwidth schedule grid (`settings.bandwidth`: full / limited / paused). Respects the user's own skipped/filler marks (`library.md` §6.17-3): a rule must never grab a unit marked `skipped`.
5. **Follow a release group:** follow a trusted fansub/encode/scanlation group directly to track their new drops.
   - **Auto-grab is off by default.** Following a group only shows its new drops in the Release Radar and Following views. Auto-grabbing must be switched on per group, and even then it only grabs series already in the library unless the user also turns on *Grab new series from this group*.
   - Always scoped to the **current mode** (an anime group never grabs manga and vice versa) and to the user's **NSFW setting**: with NSFW hidden, NSFW releases from a followed group are never shown or grabbed.
6. **Release radar:** mode-scoped feed and Home/Following view showing expected upcoming episodes/chapters, recent drops from followed series and followed groups, and ETA countdowns (replaces hardcoded AniList-only calendar assumptions).
7. **Scanlator priority with fallback (Manga mode):** ordered list of preferred scanlation groups per series (or mode default). If the top group hasn't released within a configurable wait window, fall back cleanly to the next group in the priority list; optionally upgrade when a higher-priority group drops later.
8. **Prefetch next episodes / chapters (moved from M19/M10, D-104):** opt-in setting (*Keep next N episodes / chapters ready*, **default off**; when the user turns it on, N defaults to 1) that queues the next unwatched episode(s) or unread chapter(s) for followed/in-progress series via the same rule + safety pipeline, respecting disk reserve (M04b) and bandwidth schedule.
9. **F121 Safety Check integration (D-101):** every auto-queued download (series rule, group follow, or prefetch) MUST pass through `torrent_inspect` + F31 + F121 (`reference/safety-more.md`: magic bytes, ZIP/CBZ/EPUB inspection, Windows Mark-of-the-Web, known-bad memory `0047_safety_known.sql`). Auto-grabs hold back password-protected archives and quarantine suspicious files automatically; every skip/hold is logged in `rule_decisions` with a clear reason.
10. **Source resilience & Search signals (from RC-22 leftovers):** backup source failover per series (F178) so rules and reading/watching keep working if a primary source dies; absolute ↔ seasonal episode search & provider alias expansion (F187), negative search chips & smart paste (F188), and library-aware / Best Pick row signals (F189).

### Step 7 — For you (F57, added in docs v1.60, D-116)

> Added 1 Jan 2027: Yassett asked for For you to be part of M09. Steps 1–6 are built; **step 7 is not started.** Contract: `docs/reference/trackers-rules.md` §15.

11. **For you (F57, RC-09 design):** the screen `#/Foryou`, reached from the sidebar's *For you* (推薦), which today falls through to `SoonPage`. Design: RC-09, `AGENTS.md` §10 rule 12 (story first, controls quiet), `polished-features.md` §2.10 *F57 · For you as an editorial shelf* and the F57 section, and the visual rules in `design-system.md`.
    - **Tonight's pick** hero with the reason in one sentence and 3–4 reason chips; *Watch E1 / Read Ch1*, *Plan to Watch / Read* (the existing plan, F67, `plan_order`) and *Not for me*.
    - **Shelves:** 縁 *Because you finished X*, 静 / 烈 / 笑 *By mood*, 匠 *The people behind it*, 再 *Worth a rewatch / re-read*, 待 *Waiting in Plan to Watch / Read*, 仕 *How picks are made*. Every card has Plan and *Not interested* (Undo).
    - **Built on M09:** recommendations and relations through the tracker layer (`src-tauri/src/trackers/`), the relations already kept by M08, genres and scores already stored, the people and groups the user follows, and the radar. Only the main tracker is asked, as in M09.
    - **Local:** zero outbound calls. Picks come only from the user's own library, history, favorites, plan, and followed people and groups, plus what the enabled sources list.
    - **Rules:** anime and manga never mix; single user; 18+ hidden while `security.hide18` is on; incognito series are never an input and never a pick; nothing about taste is sent anywhere.
    - **Not here:** signing in, and writing anything back to a tracker (M12).

**Out:** Full two-way OAuth sync & conflict UI (M12 — M09 builds the provider abstraction and read/metadata layer; M12 wires OAuth loopback & two-way write sync); visual polish of Home (M15); bundled filler scrapers (F27 remains user marks + signed user-chosen lists); mixing anime and manga rules.

## Tasks

1. **Migration `0048_tracker_providers.sql`:** create `series_external_ids`, `tracker_providers`, and `id_map_cache`; backfill existing `anilist_id` values; add provider-agnostic lookup helpers in `src-tauri/src/trackers/`.
2. Implement `TrackerProvider` / `MetadataProvider` trait and the four launch providers: `anilist.rs`, `mal.rs`, `kitsu.rs`, and `local.rs`. Refactor the Rust codebase's `anilist` call sites to go through the provider layer.
3. Add Fribb ID-map resolver with local SQLite cache (offline-safe).
4. **Migration `0049_follow_rules_v2.sql`:** tables `follow_rules`, `release_prefs`, `rule_decisions`, `followed_groups`, `scanlator_priority`, `backup_sources`, and `prefetch_state`.
5. Implement poller, dry-run evaluator, dedup/upgrade window, group-follow matcher, scanlator priority + wait-window fallback, and prefetch scheduler.
6. Route every auto-queue through `torrent_inspect` + F31/F121 Safety Check; log every grab, skip, and safety hold in `rule_decisions`.
7. Wire bandwidth schedule (`settings.bandwidth`) to the engine and build the Following, Rule Editor, Release Radar, and Calendar UI (including RC-19 F156 Following New & F149 followed-people new-work checks).
8. Wire F187–F189 Search enhancements (absolute ↔ seasonal, provider aliases, negative chips, smart paste, library/rule badges).

## Acceptance criteria

- Switching the main tracker between **AniList**, **MAL**, **Kitsu**, and **Local** works across Search, Home, Calendar, and Series without errors; in **Local** mode, zero outbound tracker requests are made.
- **No** Rust module outside `src-tauri/src/trackers/anilist.rs` hardcodes AniList URLs or reads `series.anilist_id` directly; everything goes through the resolver, and nothing assumes an AniList ID is present.
- In Local mode, titles, covers and the calendar come only from files, enabled sources and manual edits.
- Following a group with default settings auto-grabs nothing, and never surfaces NSFW or other-mode releases when those are hidden.
- A dry run over fixtures shows exact grab/skip reasons; a matching fixture item is queued once per unit and not duplicated on a second poll; remakes and user-`skipped` units are skipped by default.
- Scanlator priority picks the highest-ranked available group and falls back after the wait window when the top group is absent.
- Prefetch queues the next N episodes/chapters only when within disk reserve and bandwidth rules.
- F121 Safety Check deselects disguised executables and holds back password-protected archives on auto-grabs without user intervention.
- Bandwidth "paused" cells stop active downloads.
- For you shows a reason on every card that is the reason it was ranked by; *Not interested* removes a pick from every shelf at once and can be undone; anime and manga never mix; with fewer than 5 finished series the empty state says why; in Local mode For you makes no outbound request.

## Tests

- Provider contract tests for AniList, MAL, Kitsu (recorded fixtures, no live CI hits) and Local (assert zero network calls).
- Migration `0048` backfill test verifying existing `anilist_id` rows survive intact in `series_external_ids`.
- Poller, dedup, upgrade window, group-follow, scanlator fallback, prefetch, and F121 safety-hold unit tests with frozen clocks.
- Dry-run snapshot tests and F187/F188 search parser tests.
- For you: ranking and reason tests on fixtures, dismissal and undo, mode and 18+ filters, incognito excluded, and zero network calls in Local mode.

## Verification

```bash
cd src-tauri && cargo test trackers:: && cargo test rules::
bunx tsc --noEmit && bunx biome check .
```

## Done when

Enten runs cleanly with any of the four launch tracker providers (including Local-only), following a series or release group with a fixture source queues and prefetches the expected unit once through F121 Safety Check, and the Release Radar + bandwidth schedule work end-to-end, and For you (step 7) shows picks with their reasons in both modes.
