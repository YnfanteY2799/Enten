# Enten: features F35–F72 and the extensions to F3–F29 (contract)

**Docs v1.16 · Dec 13, 2026: RC-19 adds F149–F174 (People, Journal, Watch Party, unified player, reader parity, Design switcher, Favorites, setup steps, daily additions, card styles, Settings search; D-65…D-74, §2.23).** **Docs v1.15 · Dec 13, 2026: RC-18 adds F113–F119 (Library, Following, sidebar sub-menus, kaomoji, blur strength; D-60, D-62, §2.21) and the approved backlog F120–F148 in seven phases (D-63, D-64, §2.22).** **Docs v1.14 · Dec 12, 2026: RC-17.1 adds F112 Blur effects (D-59, §2.20).** **Docs v1.13 · Dec 12, 2026: RC-17 adds F109 (living road, four layouts), F110 (Recap story) and F111 (Recap share image) to Stats (D-58, §2.19, `stats-road-recap.md`).** **Docs v1.12 · Dec 12, 2026: RC-16 makes Enten a single-user app (D-55, §2.18): no profiles, so F63 and F91 are withdrawn, F90 becomes Setup → Lock and F92 becomes lock settings; F94's port check is passive (D-56); the disk reserve is configurable (D-57).** **Docs v1.10 · Dec 12, 2026: RC-14 added F90 Setup → You, F91 the Profile screen and F92 lock and profile settings (§2.16).** **Docs v1.9 · Dec 9, 2026: sources revised — F65 is now WASM sources, F66 resolvers are WASM, install from a file joins the MVP (§2.15, `enten-package.md`).** **Docs v1.8 · Dec 5, 2026 (RC-13: the Sources page, new F83–F89 in v1.8, §2.14; docs v1.7 · Dec 4, 2026 (RC-12: download controls on the Downloads page, new F82 in v1.7, §2.13; docs v1.6 · RC-11: Search design, the working lock and profiles, new F80 Music and F81 theme playlists in v1.6, §2.12; docs v1.5 · RC-10 design contracts for F4, F5, F6, F71, F68 and the F16 sandboxed-viewer fix in v1.5, §2.11; RC-09 design contracts for F19, F57, F72 and F16 in v1.4, §2.10; F73–F79 added in v1.2; F64–F72 in v1.1; F35–F63 from v1.0, Dec 2) · owner: Yassett Jimenez.** Yassett approved every proposal from `IDEAS.md` and every viewer-side idea for the polished version of Enten (2 Dec 2026). This file is their contract. Phase ordering and dependencies are in `docs/human/ROADMAP-PHASES.md`. Draft SQL is in `schema-v4-polished-draft.sql` (the two MVP tables are in `schema-v4-mvp-additions.sql`); settings keys are in `settings.schema.json`.

> **Agents:** do not implement anything here during the MVP milestones (`docs/build/00–14`) except the rows marked **MVP**. The clickable prototype for every row is **RC-07** (`design/rc-07/`; RC-06 in `design/rc-06/` for screens RC-07 did not change) (`design/rc-06/`, coverage table in its README; RC-05 for screens RC-06 did not change). Build to those screens; don't invent a new UI. Nothing here changes a non-negotiable in `AGENTS.md` §2.

## 0. How to read this file

**Phases.** *MVP* = first release. *v1.x* = "Season 2" (`ROADMAP-POLISHED.md`, arcs 1–9). *Polished 1.0* = the approved feature wave that completes the product (`ROADMAP-PHASES.md`). *Later* = not approved yet. Phase names are milestone labels, not semver numbers; the version number of each release is decided when it ships. The spec document's own version (1.0) is unrelated to the product version.

**Effort.** S = a few days · M = 2–3 weeks · L = 5–8 weeks, for one developer who already knows the codebase. Rough, not a promise.

**Relation to existing features.**
- **New** = new ID.
- **Extends Fx** = new ID, because it is a new capability or a later phase, but it builds on Fx and must not duplicate it.
- **Merged into Fx** = no new ID. The addition is written into Fx's row in `SPEC-technical.md` §5, tagged with its phase, and specified in §2 below.

**Rules every feature here obeys** (so they are not repeated per feature):
1. **Modes never mix.** Every list, plan, recommendation, recap, queue and notification is scoped to one mode. A cross-mode link is a *chip that switches mode* (the bloom), never an inline row from the other library.
2. **Incognito (F30)** series never produce history, tracker writes, recap/stat rows, recommendations input, journal sync, system-notification titles, or optional network lookups (cache only).
3. **No Enten server.** Optional third-party calls are listed in the ledger (§3), are **off until the user opts in**, send the minimum, and fail silently into the local-only behaviour.
4. **Motion** is `motion/react`, honours reduced motion; all new UI follows the theme tokens, the 68 AA combinations (17 palettes) plus OLED, and F36.
5. **Secrets** (API keys, tokens, relay secrets, PINs) live in the OS keychain; settings and the database store only a `secret_ref`.
6. **AniList etiquette.** One shared token bucket (90 req/min nominal; the AniList docs currently warn of a *degraded 30 req/min*, so the client reads `X-RateLimit-*` and `Retry-After` and adapts). Batch with `Page(id_in)` (≤ 50). Cache 24 h (7 d for relations, characters and recommendations). The AniList terms forbid using the API as backup storage and mass collection of data, so Enten fetches only what the user's own library and screens need, on demand.
7. **Loaders tolerate unknown settings.** The Rust settings loader must not reject keys it does not know (no `deny_unknown_fields`), so a newer `settings.json` still opens in an older build.
8. **Schema v1 rules from the repo hold for every new table and rebuild (docs v1.0.1, from Yassett's own schema edits).** Path columns use `COLLATE ENTEN_PATH` (registered by the app before `migrate`; a raw `sqlite3` shell cannot apply `schema-v1.sql` alone). Soft-deleted rows in `library_items`, `follow_rules`, `repos`, `sources` are revived by `BEFORE INSERT` triggers and `sync_queue` is replaced by one, so `INSERT … RETURNING` returns no row there: read back by the natural key. `series(mode, mal_id)` and `series(mode, kitsu_id)` are UNIQUE (the same MAL integer is a different work in anime and manga), so F35 import and F34 mapping must look up by `(mode, id)`. The F63 table rebuilds below MUST recreate those triggers, collations and indexes.

## 1. Index

| ID | Feature | Mode | Phase | Effort | Relation |
|---|---|---|---|---|---|
| F35 | Tracker list import | both | **MVP** | M | New (sibling of F34) |
| F36 | Accessibility | both | **MVP** slice, finished in v1.x | M | Extends F12, F13 |
| F37 | Built-in player (libmpv) | anime | v1.x | L | Numbers the existing v1.x item |
| F38 | Statistics + yearly recap | both | v1.x | M | Numbers the existing v1.x item |
| F39 | Collections, tags, custom lists | both | v1.x | M | Numbers the existing v1.x item |
| F40 | Duplicate & quality cleanup | both | v1.x | M | Numbers the existing v1.x item; extends F21, F25 |
| F41 | Mobile remote over LAN | both | v1.x | L | Numbers the existing v1.x item |
| F42 | Skip intro & credits | anime | Polished 1.0 | M | New; needs F37 |
| F43 | Next-up: auto-play + pre-fetch | both | Polished 1.0 | M | Extends F26, F5, F7 |
| F44 | Subtitle tools | anime | Polished 1.0 | M | Extends F37 |
| F45 | Screenshot, clip & GIF | anime | Polished 1.0 | M | New; needs F37 |
| F46 | Spoiler shield | both | Polished 1.0 | S | New |
| F47 | Watch party | anime | Polished 1.0 | L | Promoted from *Later*; needs F37 |
| F48 | New season & movie alerts | both | Polished 1.0 | S | Extends F10 |
| F49 | Reader image tools | manga | Polished 1.0 | M | Extends F8 |
| F50 | Bookmarks & panel notes | manga | Polished 1.0 | M | Extends F8 |
| F51 | Time estimates & catch-up plan | both | Polished 1.0 | S | New (idea 4 + manga read-time) |
| F52 | Journal: ratings & reviews | both | Polished 1.0 | M | Extends F15 |
| F53 | Anime ↔ manga link-up | both | Polished 1.0 | M | Extends §12.1 adaptation link |
| F54 | Relation map (watch order) | both | Polished 1.0 | M | New |
| F55 | Characters & voice actors | both | Polished 1.0 | M | Extends F7 |
| F56 | Discover from screenshot / panel | both | Polished 1.0 | M | New |
| F57 | Local recommendations | both | Polished 1.0 | M | New (idea 5) |
| F58 | Create Source builder | both | Polished 1.0 (last wave) | L | New (idea 6); extends F14 |
| F59 | Travel / offline pack | both | Polished 1.0 | M | New (idea 8) |
| F60 | Repair missing files | both | Polished 1.0 | S | New (idea 9); extends F6, F7 |
| F61 | Efficient filing (hardlink / reflink) | both | Polished 1.0 | M | New (idea 10); extends §10 |
| F62 | Remote engine / seedbox | both | Polished 1.0 | L | New (idea 13); extends F3 |
| ~~F63~~ | ~~Household profiles~~ **Withdrawn in v1.12 (D-55): Enten is a single-user app** | n/a | n/a | n/a | Was New (idea 14) |
| F80 | Music: openings, endings and OST on the series page (v1.6) | anime | Polished 1.0 (Arc 11) | M | New (t58u) |
| F81 | Theme playlists (v1.6) | anime | Polished 1.0 (Arc 11) | M | New (t58u) |
| F82 | Download controls on the Downloads page (v1.7) | both | **MVP** (Direct group v1.x) | M | Extends F4, F29 (t59u) |
| F83 | Source health: last check, speed, answered %, last error, Check / Check all, Try a search (v1.8) | both | **MVP** | M | Extends F34, F64 (t60u) |
| F84 | Source order, Search asks (all / in order), Always ask (v1.8) | both | **MVP** | S | Extends F2, F5 (t60u) |
| F85 | Repositories: look before you trust, Available tab, Update all, per-repo auto-update (v1.8) | both | **MVP** | M | Extends F34 (t60u) |
| F86 | Per-source settings sheet and permission summary (v1.8) | both | **MVP** (language, quality) / Polished | M | Extends F34, F64 (t60u) |
| F87 | Move titles between sources (v1.8) | both | Polished 1.0 | S | Extends F5 (t60u) |
| F88 | Share your list: export / import sources and repositories (v1.8) | both | Polished 1.0 | S | Extends F34 (t60u) |
| F89 | Sources page comfort: filter, sort, bulk select, Start here, Undo everywhere (v1.8) | both | **MVP** | S | Extends F34 (t60u) |
| F90 | Setup step "Lock": optional PIN in Setup (v1.10 as "You"; v1.12: no profile, D-55) | both | **MVP** | S | Extends F16, F33 (GAP-20) |
| ~~F91~~ | ~~Profile screen~~ **Withdrawn in v1.12 (D-55).** Stats and History stay on their own pages | n/a | n/a | n/a | Was GAP-20 |
| F92 | Lock settings: Security group (PIN, triggers, wrong-try pause, 18+ switch) and Devices group (v1.10; v1.12: no profiles, D-55) | both | **MVP** | M | Extends F33 (GAP-20) |

**Merged into existing features (no new ID):**

| Into | What was added | Phase | Effort | Source of the idea |
|---|---|---|---|---|
| F3 Download engine | OS handlers for `magnet:` and `.torrent`, Android share, watched drop folder | **MVP** | S | Idea 1 |
| F7 Series detail | Volume covers and a volume view | Polished 1.0 | S | Manga: volume view |
| F8 Manga reader | Per-series direction auto-detect, double-page offset memory, mode per series | Polished 1.0 | S | Manga: reader modes |
| F10 Notifications | Phone push via the user's own ntfy; quiet hours as a documented setting | Polished 1.0 | S | Idea 12 |
| F14 Sources | Per-source permission audit log | Polished 1.0 | S | Idea 15 |
| F25 Release prefs | "Group trust from your history" suggestion | Polished 1.0 | S | Idea 11 |
| F27 Filler / recap | Filler guide view and canon-only mode | Polished 1.0 | S | Anime: filler guide |
| F28 Seasonal calendar | Seasonal chart with trailers + one-tap follow; `.ics` export | Polished 1.0 | M | Idea 7 + seasonal chart |
| F29 Bandwidth schedules | Night-only and unmetered-only presets; *limit* (not only pause) while gaming | Polished 1.0 | S | Quiet hours & scheduling |

Why these were merged rather than numbered: the capability already lives in that feature's screen and engine, so a second ID would split one acceptance test across two owners.

## 2. Contracts

Each block: **Value** (why a user cares) · **Scope / acceptance** · **Data** (SQLite tables, `settings.json` keys) · **External** (APIs, terms, limits) · **Privacy** · **Effort / phase**.

### 2.1 MVP

#### F35 · Tracker list import · New · M · MVP · anime + manga
- **Value:** a new user with an AniList or MyAnimeList account (and no Mihon backup, so F34 does not help) brings their whole list in one step and starts with the right "watched up to episode N".
- **Scope / acceptance:**
  1. Entry points: Setup welcome step ("Import my list"), Settings → Backup → *Import from a tracker*, and ⌘K.
  2. **AniList:** by public username (no sign-in; public lists are readable anonymously) or by the connected account (F15). Query `MediaListCollection(userName|userId, type: ANIME|MANGA)`; fields `status, score(format: POINT_100), progress, progressVolumes, repeat, notes, startedAt, completedAt, customLists, media{id idMal format episodes chapters volumes}`.
  3. **MyAnimeList:** the official export file (`.xml` or `.xml.gz`). Anime entries are read from `series_animedb_id`, `my_watched_episodes`, `my_score`, `my_status`, `my_start_date`, `my_finish_date`, `my_times_watched`; manga entries from `manga_mangadb_id`, `my_read_chapters`, `my_read_volumes` (confirm the manga tag names against a real export when implementing). MAL ids are mapped to AniList through `Page.media(idMal_in: [...])` in batches of 50.
  4. Anime entries go to the anime library and manga entries to the manga library. Never merged.
  5. A **preview** shows counts per status and the rows that will change, with per-row skip, before anything is written.
  6. **Non-destructive merge:** progress = max(local, imported); status and score only fill empty values; local rules, folders and sources are untouched; dates are filled only when empty. Unit rows `1..N` are created from the metadata if they do not exist; they show as *missing* until files arrive.
  7. Imported units do **not** create `history` rows (there are no timestamps).
  8. A snapshot `enten.db.pre-import` is kept until the next launch and **Undo import** restores it (same mechanism as F18).
  9. Shares the series-matching and mapping code with F34 and `sync_mappings`, so a later tracker connect (F15) sees the same remote rows.
- **Data:** `import_runs(id, kind, mode, source_ref, started_at, finished_at, summary_json, backup_path)` in `schema-v4-mvp-additions.sql`. Uses `series`, `units`, `progress`, `sync_entries`. No new settings.
- **External:** `graphql.anilist.co` (rule 6). MAL file import is fully offline apart from the AniList id lookup. Kitsu import is *Later*.
- **Privacy:** an AniList username lookup reveals only that public username to AniList. Nothing is uploaded; nothing is written to a tracker by import.

#### F36 · Accessibility · Extends F12, F13 · M · MVP slice, finished in v1.x
- **Value:** people with low vision, motor limits or screen readers can use every core flow, and everyone gets larger text and stronger contrast when they want it.
- **MVP slice (must ship with the MVP):**
  1. **Text size** 85–160 % (`accessibility.textScale`), applied through the root font size; no clipped labels at 150 % on any MVP screen (extends the F23 pseudo-locale QA).
  2. **Contrast:** `system | normal | high`. *High* strengthens text, borders and focus rings beyond AA (target ≥ 7:1 body text); it follows the OS "increase contrast" when `system`.
  3. **Focus:** a visible focus ring on every interactive element (a *strong* variant on request), a logical tab order, no keyboard traps, Esc closes every overlay, and focus returns to the opener.
  4. **Names and roles:** every icon button has an accessible name; dialogs, tabs, switches and sliders use correct ARIA roles/states; live regions announce toasts and download completion.
  5. **Not by colour alone:** status chips (downloading / queued / error / safe / warning) carry an icon or text as well as colour.
  6. Reduced motion and reduced transparency are honoured (`prefers-reduced-motion`, `prefers-reduced-transparency`).
  7. Screen-reader pass (NVDA + Narrator on Windows, VoiceOver on macOS, TalkBack on Android) on Setup, Search, Downloads, Library, Series and Settings, recorded in `docs/build/16-perf-a11y.md` results.
- **Finished in v1.x (arc 2):** reader announcements (page changes, chapter end), full keyboard parity for drag interactions (Sortable gets keyboard reorder), the F37 player controls and subtitle size, and an automated axe pass in CI.
- **Data:** none. **Settings:** `accessibility.textScale`, `accessibility.contrast`, `accessibility.strongFocus`, `accessibility.reduceTransparency`. Placed under Settings → Appearance (not a new group).
- **External / Privacy:** none.

### 2.2 v1.x: existing roadmap items, now numbered

These entries replace the prose in the old §19. Their detailed milestones remain `docs/build/19–22`.

#### F37 · Built-in player (libmpv) · L · v1.x · anime
- **Value:** play inside Enten with remembered tracks and the same progress pipeline as F20, which also unlocks F42–F47.
- **Scope:** embed libmpv on desktop (external players stay supported and the default until this ships). Enten-styled controls, keyboard map, per-series audio/subtitle track memory (`series_prefs`), chapters-based intro/outro skip and user markers (the F42 tiers build on this), Anime4K shader presets, progress through `progress_set` exactly like F20, incognito and sync compatible. **Android:** keeps the F24 external-player intents until a separate decision; the built-in player is desktop-first.
- **Acceptance:** a full local episode plays with remembered tracks; progress matches the external-player pipeline; CPU overhead ≤ 10 % over standalone mpv.
- **Data:** `series_prefs(series_id, audio_langs, sub_langs, sub_delay_ms, audio_delay_ms, sub_style_json, canon_only, spoiler_shield, reader_mode, reader_direction, spread_offset, updated_at)`, one per-series preferences row shared by F8, F27, F37, F44 and F46. **Settings:** `player.builtin`.
- **External / licence:** libmpv is LGPL-2.1+ only when built without GPL components (`-Dgpl=false`) against an LGPL FFmpeg. Check the full chain before shipping (`docs/build/18`). Anime4K shaders are MIT.
- **Privacy:** none.

#### F38 · Statistics + yearly recap · M · v1.x · both (per mode)
- **Value:** "your year in anime" and "your year in manga": hours watched or chapters read, top genres and release groups, streaks, a shareable card.
- **Scope / acceptance:** a Stats page per mode from local `history`, `progress` and file durations: time per month, genres, studios/authors, release groups, streaks, busiest day, rewatches. A **recap card** (1080 × 1350 PNG) is rendered **locally** (SVG → PNG) and can be saved or copied; there is no upload and no link. Anime and manga recaps are separate cards; a combined card is not offered (modes never mix). Incognito series are excluded. Spoiler-safe by default: the card shows titles you finished, never plot text. A year is selectable once data exists.
- **Data:** `stats_daily(day, mode, seconds, units, PRIMARY KEY(day, mode))` rolled up nightly from `history`; the rest is computed on demand. **Settings:** `stats.enabled`.
- **External:** none (genres/studios come from the cached AniList metadata). **Privacy:** local only; turning stats off deletes `stats_daily`.

#### F39 · Collections, tags, custom lists · M · v1.x · both
- **Value:** "comfort rewatch", "with my girlfriend", "drop maybe": organisation beyond the five statuses.
- **Scope / acceptance:** user **collections** (manual, ordered) and **tags** (free-form chips) per mode; **smart collections** saved from Library filters (stored as a filter JSON). Library filters and ⌘K accept `tag:` and `in:`. Drag to reorder. Optional **AniList custom-list mapping**: a collection with the same name as one of the user's AniList custom lists is pushed through `SaveMediaListEntry(customLists)`; default off, one-way, never creates lists on the tracker. Collections never span modes.
- **Data:** `collections(id, mode, name, kind manual|smart, filter_json, sort, created_at)`, `collection_items(collection_id, series_id, position)`, `tags(id, mode, name, color)`, `series_tags(series_id, tag_id)`. Included in F18 backups and F34 exports as categories where Mihon has them.
- **External:** AniList mutation only when the mapping is on. **Privacy:** local.

#### F40 · Duplicate & quality cleanup · M · v1.x · both — extends F21, F25
- **Value:** the same episode in three qualities is wasted disk.
- **Scope / acceptance:** find units with several files (different group, resolution, codec), rank by the series' release preferences (F25), and propose keeping the best. Always a dry run first, then deletion through the OS trash and logged in History → Storage (F21). Never touches a unit marked "keep both". Files being seeded are skipped unless the user confirms.
- **Data:** `cleanup_keep(unit_id PK, created_at)` for "keep both". **External / privacy:** none.

#### F41 · Mobile remote over LAN · L · v1.x · both
- **Value:** use the phone as a remote: browse, queue, pause, see progress.
- **Scope / acceptance:** desktop pairs a phone by QR; the channel is Noise-encrypted, **LAN only, no relay**, and listens only while the toggle is on. Scopes: *view*, *control downloads*, *add*. Devices are revocable. The same protocol is the base of F62's optional headless-engine mode.
- **Data:** `paired_devices(id, name, public_key, scopes, paired_at, last_seen_at, revoked_at)`. **Settings:** `remote.lan.enabled`, `remote.lan.port`.
- **External:** none. **Privacy:** no mDNS announcement outside the pairing window; keys stay in the keychain.

### 2.3 Polished 1.0: anime watching (all need F37 unless noted)

#### F42 · Skip intro & credits · New · M · anime
- **Value:** one tap (or none) past the opening, ending and recap.
- **Scope / acceptance:** markers come from four tiers, tried in order, and the first hit wins per type: **(1) the file's own chapters** (MKV/MP4 chapter titles that match Opening/OP, Ending/ED, Recap/Preview); **(2) the user's own markers** (set from the player, saved per series, reusable for the next episodes by offset); **(3) AniSkip** (opt-in, below); **(4) local detection (experimental)**: compare the first ~5 minutes of two or more episodes of the same series on disk by audio fingerprint and propose the repeating span as the opening; proposals are shown as "detected, tap to confirm" and are never auto-skipped until confirmed once per series. UX: a "Skip opening" button appears for the interval, with `player.skip.mode` = `off | button | auto`; `auto` skips only the types in `player.skip.types` and shows a 2 s undo toast. Acceptance: with chapters present the button appears within 300 ms of entering the interval; skipping never seeks past the file end; markers are shown on the seek bar.
- **Data:** `skip_markers(id, unit_id, type op|ed|recap|mixed-op|mixed-ed, start_s, end_s, origin chapters|user|aniskip|detected, confirmed, fetched_at)`. **Settings:** `player.skip.mode`, `player.skip.types`, `player.skip.aniskip`, `player.skip.detect`.
- **External (AniSkip):** `GET https://api.aniskip.com/v2/skip-times/{malId}/{episode}?types=op&types=ed&types=recap&episodeLength={seconds}`. Needs the series' MAL id (`series.mal_id`). **Always send `episodeLength`:** it is a filter over release cuts, `0` means "any cut", and several cuts per episode are common, so send the file's real duration and fall back to `0` only if nothing matches, then pick the interval whose `episodeLength` is closest. Responses give `interval.startTime/endTime`, `skipType`, `skipId`, `episodeLength`. No published rate limit or SLA was found: the client sends at most 1 request/s, caches hits 30 days and misses 7 days, and degrades silently. Enten **never submits** markers to AniSkip. Community-run service; treat it as best-effort.
- **Privacy:** an AniSkip lookup reveals the MAL id, episode number and episode length (and the IP) to a third party, so it is **off until the user switches it on**, and it is cache-only for incognito series. Tiers 1, 2 and 4 are fully local.
- **Built** (29 Dec 2026): `player.md` §3, which wins where it differs. A mark from an earlier episode comes last, `detect` is on, and Enten never asks AniSkip with length `0`.

#### F43 · Next-up: auto-play + pre-fetch · Extends F26, F5, F7 · M · both
- **Value:** the next thing is ready before you need it, and the next episode starts by itself.
- **Scope / acceptance:**
  1. **Pre-fetch (both modes):** when the current unit passes 50 % (episode) or the reader passes 50 % of the chapter, the next N units that are not on disk are requested through the same path as **Get missing** (F7) using the series' release preferences (F25), the Safety Check (F31), bandwidth schedules (F29) and F21 disk rules. Defaults: anime 1 episode, manga 3 chapters (`prefetch.animeNext`, `prefetch.mangaNext`); never on a metered network when `prefetch.unmeteredOnly`; never below `prefetch.minFreeGb`. It only runs for units a release exists for; it does not search endlessly. Decisions appear in the existing "why" log (`rule_decisions`, reason `prefetch`).
  2. **Auto-play (anime, F37):** in the last 15 s or at the ending marker (F42) a card shows "Next: Episode N, starts in 8 s" with *Play now* / *Cancel*; `player.autoplay.countdownSec` 3–30. After `player.autoplay.stillWatchingAfter` episodes in a row (default 4, 0 = never) it asks "Still watching?". Honours F46 (title hidden when the shield is on) and canon-only mode (F27: filler is skipped).
  3. Marks the finished unit watched through the F20 pipeline before the next one starts.
- **Data:** none new. **Settings:** `prefetch.*`, `player.autoplay.*`. **External / privacy:** none beyond the sources the user already enabled.

#### F44 · Subtitle tools · Extends F37 · M · anime
- **Value:** readable subtitles, fixed timing, and the right audio and subtitle track without touching the menu each episode.
- **Scope / acceptance:** (1) **style:** size 50–250 %, font, outline, optional background box, position; (2) **timing offset** ±, in 100 ms steps with hotkeys, remembered **per series** (with a per-episode override); (3) **ASS/SSA rendered fully** through libass inside libmpv, with the file's embedded fonts, and an "override styling for readability" switch (`player.subtitles.forceStyle`) that applies the user style on top of ASS; (4) **per-show remembered audio and subtitle language** (ordered preference lists such as `["ja"]` and `["en"]`), plus a "full dialogue over signs & songs" preference decided by track title; (5) external `.srt`/`.ass` files next to the video are picked up automatically. Acceptance: the second episode of a series opens with the same tracks and offset the first one ended with, with no clicks.
- **Data:** `series_prefs` (F37). **Settings:** `player.subtitles.*`. **External:** none (subtitle *download* stays in *Later*). **Privacy:** none.

#### F45 · Screenshot, clip & GIF · New · M · anime
- **Value:** save a frame or a short loop from your own file in one key.
- **Scope / acceptance:** `S` saves a still (with or without subtitles, PNG/JPG/WebP) to the capture folder and the clipboard; `I`/`O` mark in/out and **Save clip** writes MP4/WebM, or **GIF/animated WebP** (max 15 s, width ≤ 720, default 8 s and 480 px, palette-optimised). A per-series **Captures** gallery on the series page; notes per capture. File names carry series and timestamp, never the full source path. "Identify this frame" hands the still to F56 (always after a confirmation).
- **Data:** `captures(id, series_id, unit_id, kind still|clip|gif, path, position_s, duration_s, note, created_at)`. **Settings:** `player.capture.*`.
- **External:** an FFmpeg sidecar binary for clips (LGPL build; no `--enable-gpl`). Stills use libmpv's own screenshot. No upload and no share link: save and copy only. **Privacy:** files stay on disk; incognito series still capture locally but the gallery hides them behind the same cover blur.

#### F46 · Spoiler shield · New · S · both
> **Built 30 Dec 2026 (D-98), in M08:** `library.md` §6.17-1. Later characters (F54, F55) are not hidden yet; History and notifications follow with their milestones.

- **Value:** browsing a series you are mid-way through no longer spoils it.
- **Scope / acceptance:** when on, for units you have **not** completed (the next unit stays visible if `spoilers.revealNext`): episode and chapter **titles** become "Episode N", **thumbnails** and frame previews are blurred, and **synopses** are hidden behind "Show". Applies to the series page, Up Next, Home blocks, History previews of unseen units, the player's episode list, notifications (system and in-app show "Episode 28" only), and F54/F55 (later episodes' characters are not shown). A tap reveals one item for the session. A global default plus a **per-series override** (on / off / follow global). Acceptance: no unseen title string appears in the DOM when the shield is on (checked by a test over the series page).
- **Data:** `series_prefs.spoiler_shield` (NULL = follow global). **Settings:** `spoilers.*`. **External / privacy:** none; purely local rendering.

#### F47 · Watch party · Promoted from *Later* · L · anime
- **Value:** watch together in sync, each person playing their **own local copy**; nothing is streamed.
- **Scope / acceptance:** the host starts a party and gets a **share code**; guests paste it. Only **control messages** travel (play, pause, seek, rate, current unit id, a content fingerprint); **no media is ever sent**. Host-authoritative with a small drift corrector: gentle rate nudges (0.97–1.03×) under 2 s of drift, a seek beyond that. Everyone can pause by default (`party.guestControl`). On join, each peer's file is compared by duration and a fast hash of the first and last MB; a mismatch warns ("different cut, offset +1.2 s?") and offers a manual offset. Max 8 peers. The host approves each guest and a 4-digit check code is shown on both sides to rule out a wrong code. Reactions (emoji) only; no text chat in the first version. Desktop first, since it needs F37.
- **Transport:** an **iroh** QUIC endpoint (MIT/Apache-2.0): the share code is an encoded connection ticket (endpoint id plus addresses plus relay URL). Direct peer-to-peer when possible, **relay** when not. **Relay choice** (`party.relay`): `ask` (default; explains the next sentence), `lan` (no relay), `public` (n0's public relays: free, but **hobby-grade: no SLA, rate-limited**, and the relay sees IP addresses, timing and volume, though not content, which is end-to-end encrypted), or `custom` (the user's own `iroh-relay`, MIT/Apache-2.0, ACME TLS built in). Enten hosts no relay.
- **Data:** none persistent. **Settings:** `party.relay`, `party.customRelayUrl`, `party.displayName`, `party.guestControl`.
- **Privacy:** with a direct connection peers see each other's IP address; say so in the join dialog. Progress made during a party is saved locally for each person as usual and respects each person's incognito flag. **Risk:** peer-to-peer networking on mobile and strict NATs; ship desktop-only first.

#### F48 · New season & movie alerts · Extends F10 · S · both
- **Value:** hear about the sequel, the movie, or the date, without checking.
- **Scope / acceptance:** for followed and finished library series, a daily batch refresh (`Page(id_in: [...])`, ≤ 50 per request) diffs `status`, `nextAiringEpisode`, `startDate` and new `relations` edges (SEQUEL, SIDE_STORY, SPIN_OFF, ADAPTATION, format MOVIE/SPECIAL). New events: "A sequel to X was announced", "X season 2 airs on <date>", "A movie for X was announced", and in manga mode "An anime adaptation of X was announced" (informational, it does not mix libraries). Deduplicated through `season_alerts_seen`; one notification per event, grouped per series; each has *Follow* and *Dismiss*. Per-event toggles; push through F10's ntfy path if enabled; incognito series produce none.
- **Data:** `season_alerts_seen(series_id, kind, key, seen_at, PRIMARY KEY(series_id, kind, key))`; `notifications.kind` gains `season_alert`. **Settings:** `notifications.seasonAlerts`.
- **External:** AniList (rule 6); 50 series cost one request. **Privacy:** ids only.

### 2.4 Polished 1.0: manga reading

#### F49 · Reader image tools · Extends F8 · M · manga
- **Value:** cleaner pages, readable low-quality scans, and night reading.
- **Scope / acceptance:** all tools are **non-destructive** (the file on disk is never changed) and toggle from the reader menu, per series or globally. (1) **Border crop:** detect uniform white/black margins per page, with a safety limit so content is never cut (never crop more than 12 % per side; user can nudge). (2) **Letterbox removal:** trim black bars and webtoon separators. (3) **Sharpen:** off / light / strong (unsharp mask). (4) **Upscale** (desktop with Vulkan, optional): an on-device anime/line-art model (Real-ESRGAN-ncnn-vulkan or waifu2x-ncnn-vulkan, both MIT), applied to the next pages in the background and cached; never blocks page turns. (5) **Night invert:** off / on / auto (follows the dark theme), using a hue-preserving invert so colour pages stay readable. Acceptance: with tools on, page turn stays < 50 ms for preloaded pages (the §11 budget); the original archive checksum is unchanged; memory stays inside the §11 caps.
- **Data:** `page_crops(unit_id, page, x, y, w, h, PRIMARY KEY(unit_id, page))` (normalised), computed on decode. Upscaled pages in `app_data/cache/upscaled/` (LRU, default 2 GB). **Settings:** `reader.imageTools.*`.
- **External:** model files are **not** bundled except possibly the smallest one; others download once on first use from the upstream project's release page with a pinned sha256 (opt-in, no Enten server). Real-ESRGAN-ncnn-vulkan and waifu2x-ncnn-vulkan are MIT; keep their notices in About. **Risk:** Vulkan availability and speed vary a lot; show a one-time benchmark and disable on failure. Android: crop, letterbox, sharpen and invert only in the first version.
- **Privacy:** fully local.

#### F50 · Bookmarks & panel notes · Extends F8 · M · manga
- **Value:** keep a favourite page or panel, with a note, and browse them later as a gallery.
- **Scope / acceptance:** long-press / `B` bookmarks the page (webtoon: the scroll offset); drag a rectangle to bookmark a **panel**; add a note. A **Bookmarks** tab in the manga Library shows a masonry gallery with thumbnails, series and chapter, searchable by note text. Opening one jumps to the exact page. Missing files keep their stored thumbnail and show "file missing" (see F60). Incognito series' thumbnails use the blur.
- **Data:** `bookmarks(id, series_id, unit_id, page, y_offset, rect_x, rect_y, rect_w, rect_h, note, thumb BLOB (≤ 40 KB WebP), created_at)` + FTS5 `bookmarks_fts(note)`. Included in F18 backups. **External / privacy:** none.

### 2.5 Polished 1.0: both modes

#### F51 · Time estimates & catch-up plan · New · S · both (per mode)
- **Value:** "about 12 minutes for this chapter", "14 hours of backlog", and a paced plan after a break.
- **Scope / acceptance:** **Estimates:** episode time = the file's actual duration when on disk, else AniList `duration`, else 24 min; chapter time = pages × the user's own **median seconds per page** (learned from their reading history; default 6 s; webtoons use screens), pages known from the archive when on disk, else the series median, else 18. Shown as "≈ 12 min" on chapters/episodes and as totals per series. **Catch-up plan:** per mode, from the unwatched/unread backlog of *followed* series, a weekly time budget (`catchup.<mode>.weeklyHours`), and optional target date, produce a day-by-day suggestion ("Mon: Frieren 28–30, 62 min") ordered by Up Next logic (F26) and skipping filler if canon-only is on. Shows "caught up in 4 weeks at 5 h/week". Plans are editable, never auto-download, and have a Home block (F32 `catchup`). Acceptance: the plan never schedules a unit that is not on disk without marking it "needs download"; totals never combine the two modes.
- **Data:** `catchup_plans(id, mode, weekly_minutes, target_at, items_json, created_at)`; reading speed derived from `history`/`progress` timestamps and kept in `app_state` (`reading_speed.<mode>`). **Settings:** `catchup.anime.weeklyHours`, `catchup.manga.weeklyHours`. **External / privacy:** none.

#### F52 · Journal: ratings & reviews · Extends F15 · M · both
- **Value:** a private notebook per series: your rating, your review, notes per episode or chapter.
- **Scope / acceptance:** per series: rating (the F15 score scale), review text (light Markdown), start/finish dates, rewatch/reread notes; per unit: a short note and an optional rating. A **Journal** list per mode with search (FTS5) and sort by rating/date. Local is the source of truth. **Optional sync** (`journal.syncNotes`, default off): the *series-level* note is mirrored to the tracker's notes field (AniList `notes`, max 6000 characters; MyAnimeList `comments` and Kitsu `notes` where the API accepts them; verify the exact field names against the current API when implementing) through the F15 write queue, conflict rules of §12.5, and **never** as storage for anything else (the AniList terms forbid using the API as a backup). Incognito series are not synced.
- **Data:** `journal_entries(id, series_id, unit_id NULL, rating, body, updated_at, synced_at)` + FTS5 `journal_fts(body)`. Included in F18 backups; F34 export drops it (Mihon has no field). **Settings:** `journal.syncNotes`. **External:** tracker APIs only when sync is on. **Privacy:** local by default.

#### F53 · Anime ↔ manga link-up · Extends §12.1 · M · both
> **Built 30 Dec 2026 (D-98), in M08:** `library.md` §6.17-4, with what the user says. Not built: community lists and the rough estimate.

- **Value:** "I finished the anime, where do I continue in the manga?" and the reverse.
- **Scope / acceptance:** §12.1 already uses AniList `relations` (ADAPTATION/SOURCE) for "Also in your library" and "Adaptation". F53 adds the **position**: "The anime covers up to chapter 87 → *Continue from chapter 88*". There is **no authoritative source for this mapping** (neither AniList nor the trackers expose it), so Enten does not invent one. Positions come from (a) **the user** ("my anime ended at ch 87", saved per pair), (b) an **optional community mapping list** the user adds by URL, with the same trust model as repos and F27 (`community_lists`, kind `adaptation`, signed), and (c) an **opt-in rough estimate** shown with "≈" and a warning. The chip is a **mode-switching link**: it switches mode (the bloom) and opens the other series at that unit. **The libraries stay separate:** no list, grid, count or queue ever shows the other mode's items inline, and the link row stores only two series ids and a number. Spoiler caution: the "continue from" chip is shown only once the user has reached the end of the covered range or asks.
- **Data:** `series_links(anime_series_id, manga_series_id, relation, covered_through REAL, origin user|community|estimate, updated_at, PRIMARY KEY(anime_series_id, manga_series_id))`; `community_lists.kind` gains `adaptation`. **Settings:** none. **External:** AniList (already used), optional community list URL. **Privacy:** local.

#### F54 · Relation map (watch order) · New · M · both
- **Value:** which season, movie, OVA and spin-off comes next, in a sensible order.
- **Scope / acceptance:** from AniList `relations` (PREQUEL, SEQUEL, PARENT, SIDE_STORY, SPIN_OFF, ALTERNATIVE, SUMMARY, ...) build the franchise graph for the current series (breadth-first, up to 3 hops, loaded lazily with a progress hint, ≤ ~20 requests, cached 7 days) and render a **timeline in recommended order**: main line by PREQUEL/SEQUEL, side stories and movies placed by release date, summaries and alternatives de-emphasised. Filters: include movies / OVAs / specials. Each node shows format, year, your status, and in-library state, with *Add / Follow*. Nodes of the other mode (adaptations) appear only as **link chips** (F53). The order can be overridden by the user and the override persists. Honours F46 (a node you have not reached is shown by title only, never synopsis).
- **Data:** `relation_edges(from_anilist_id, to_anilist_id, relation_type, fetched_at, PRIMARY KEY(from_anilist_id, to_anilist_id, relation_type))`; User order overrides are stored in `anilist_cache` (kind `order`). **External:** AniList (rule 6). **Privacy:** ids only.

#### F55 · Characters & voice actors · Extends F7 · M · both
- **Value:** know who is who, and what else a voice actor has done.
- **Scope / acceptance:** the series page shows main and supporting characters (role, and the Japanese voice actor for anime; author/artist for manga). Tapping a voice actor opens a sheet with their other roles (popular first) and **Add / Follow** on each. Data come from `Media.characters(sort: ROLE) { edges { role node{id name} voiceActors(language: JAPANESE){id name} } }` with the page cached 7 days, and `Staff(id){ characterMedia(sort: POPULARITY_DESC) }` on demand. **Per `AGENTS.md` rule 10, characters are shown as initials plus a silhouette, never their art.** An optional setting to load AniList portrait images is **off by default and needs Yassett's explicit decision** before it is built, because it brings copyrighted character art into the product UI. Spoiler shield (F46) hides characters that debut after the user's progress when AniList marks them (best effort).
- **Data:** `anilist_cache(kind characters|staff, key, json, fetched_at)`. **Settings:** none. **External:** AniList (rule 6), on-demand only (no bulk crawl). **Privacy:** ids only.

#### F56 · Discover from screenshot / panel · New · M · both
- **Value:** "what is this show?" from a frame, "what is this manga?" from a page.
- **Scope / acceptance:** inputs: drag and drop, paste, a file picker, "Identify this frame" from F45, and the Android share sheet. **Anime (trace.moe):** `POST https://api.trace.moe/search?anilistInfo&cutBorders` with the image bytes. The result shows the series, **episode, and timestamp**, with similarity; results below 0.90 carry a "low confidence" warning. Actions: open the series page, *Follow*, *Add to Planning*. Free limits: **100 searches per rolling 24 h per IP, 1 concurrent search, 100 requests/min per IP**; HTTP 402 means quota or concurrency, 429 means too many requests, 503 means a full queue; failed searches do not count. Check `GET /me` (free) before searching and show "N searches left today". **Manga:** there is **no trace.moe equivalent for manga pages**. The first version is **provider-pluggable and experimental**: `imageSearch.mangaProvider` supports SauceNAO with the *user's own free API key* (keychain); community reports describe roughly 100–150 searches/day and short-term limits for free keys, and its manga coverage varies, so verify both before promising anything in the UI. If verification fails at implementation time, F56 ships anime-only and the manga half moves to *Later*. A result is never added automatically.
- **Data:** none persistent (quota read from `/me`). **Settings:** `imageSearch.animeProvider`, `imageSearch.mangaProvider`, `imageSearch.confirmEachUpload`, `imageSearch.maxWidth`.
- **Privacy:** **the image leaves the device.** Off by default; every upload shows a confirmation with a preview of exactly what is sent (metadata stripped, downscaled to `maxWidth`, default 640 px). Frames from an incognito series ask once more. Adult frames are the user's responsibility under the provider's terms; the dialog says so. Nothing is stored by Enten after the result is shown.

#### F57 · Local recommendations · New · M · both (per mode)
- **Value:** "Because you finished Frieren": suggestions from your own taste, no account and no social feed.
- **Scope / acceptance:** candidates come from AniList `recommendations` and `relations` edges of series the user has finished or scored (cached 7 days, fetched in batches only for the user's own library) plus genre/tag overlap, weighted by the user's scores (tracker scores, or the F52 rating). Excludes anything already in the library, dropped, or dismissed. Each card says why ("Because you finished X"). A Home block (F32 `recommended`) and a Library tab. Needs ≥ 5 finished series, else an empty state with the reason. Dismiss is remembered. Computed on device; nothing about taste is sent anywhere. Modes never mix; manga recommendations come from manga history only.
- **Data:** `reco_dismissals(anilist_id, mode, dismissed_at)`; edges in `anilist_cache` kind `recommendations`. **Settings:** `recommendations.enabled`, `recommendations.useScores`. **External:** AniList (rule 6; this feature is the one most at risk of "mass collection", so it is capped at 50 media per day and only for owned series). **Privacy:** local; incognito series are not inputs.

### 2.6 Polished 1.0: tools, files and platform

#### F58 · Create Source builder · New · L · both · last wave of Polished 1.0
*(Verdict from the proposal, accepted: build it **after** the declarative source types are stable.)*
- **Value:** a non-developer can describe a site or feed they have the right to use, test it, and get a working **local** source, without writing JSON.
- **Scope / acceptance:** a step-by-step wizard (Sources → Add → *Create*) that writes only the **declarative manifest types** (`rss`, `torznab`, `json`, `html`) validated against `source-manifest.v1.json`, never code. (1) **Generic templates** (RSS/Atom, Torznab, JSON search API, HTML list + detail); no site-branded templates, no public catalogue and no named-index example. (2) A **visual selector picker** for HTML: an embedded, **sandboxed** webview loads a URL the user typed; they click the title, the row, the magnet/link and the date, and Enten records CSS selectors (JSONPath for `json`). The webview has no IPC capability, no keychain, no engine access, an isolated data directory, and only the declared host. (3) A **live test panel** reusing the existing Test (sample query, parsed rows, clear failure); nothing installs until a test passes. (4) Output: install as a local source, export the manifest file, or publish into a local folder repo / `index.pb` (F34); it **never uploads**. (5) **Stops and explains** for Cloudflare challenges, CAPTCHAs, logins and JavaScript-only pages (detected from `cf-chl`/challenge markup, 401/403 + login form, or an empty server-rendered body) and points to the developer kit (§18), not a chatbot. (6) **No AI:** no page HTML, cookies or URLs are sent to any model. (7) The legal note from Add source is shown.
- **Data:** `source_drafts(id, mode, name, manifest_json, step, updated_at)` for autosaved drafts. **Settings:** none.
- **External:** only the site the user typed. **Prerequisites:** F14 types stable, `enten-source validate` available, Safety/health unchanged. **Privacy:** selector picking happens locally; cookies are not shared with the user's browser unless they import a session they control.

#### F59 · Travel / offline pack · New · M · both
- **Value:** take a season or a series on a trip without the library disk.
- **Scope / acceptance:** pick a series (or unit range) in the current mode and a destination (folder, USB drive, or the Android SAF tree). Enten checks free space, copies the files, and writes `enten-pack.json` (series ids and titles, unit list with a fast hash, a progress snapshot) plus covers. On the other device, **Open pack** shows it as a read-only **pack library** for that mode only, with progress tracked in a `progress.jsonl` journal inside the pack. Back home, **Sync pack** merges that journal with max-wins rules (F35's merge). No transcoding. Packs are per mode.
- **Data:** `packs(id, mode, path, created_at, last_synced_at)`, `pack_items(pack_id, unit_id, rel_path, size, fast_hash)`. **External / privacy:** none; the pack contains no tokens (same exclusion as F18).

#### F60 · Repair missing files · New · S · both — extends F6, F7
- **Value:** a unit shows as on disk but the file is gone; fix just that.
- **Scope / acceptance:** F6's scan already marks missing files instead of deleting. **Repair** lists the missing units of a series and, for each, (1) re-adds the original torrent from `torrents` (if still known) with only that file selected and hash-checks it, else (2) falls back to the F7 **Get missing** search using the series' release preferences (F25). Every path goes through the Safety Check (F31). Dry run first. Acceptance: a deleted episode is restored without touching the others, and the library state flips back to *on disk* only after the file passes its checksum.
- **Data:** `repairs(id, series_id, unit_id, method torrent|search, status, started_at, finished_at, note)`. **External:** the user's enabled sources. **Privacy:** none.

#### F61 · Efficient filing (hardlink / reflink) · New · M · both — extends §10
- **Value:** the file can be seeded under its original torrent layout *and* live in the library under a clean name, with one copy on disk.
- **Scope / acceptance:** `filing.linkMode` = `move` (default, today's behaviour) | `hardlink` | `reflink` | `copy` | `auto` (reflink, then hardlink, then copy). Hardlinks require the same volume; reflink requires a copy-on-write filesystem (APFS, Btrfs, XFS with reflink, ReFS); Windows NTFS supports hardlinks; Android SAF generally supports neither, so Android keeps `move`. Deleting one name never deletes the data until the last link is removed, and F21's "free up space" accounts for link counts so it does not report space that will not be freed. The same-file detection used by F40 treats links as one file. Verify during implementation how librqbit tracks a file whose library name differs (relocation vs link); if it cannot, hardlink mode keeps the torrent in its own download folder.
- **Data:** `files.stored_as TEXT` (`primary|hardlink|reflink|copy`) and `files.link_target TEXT`. **Settings:** `filing.linkMode`. **External / privacy:** none.

#### F62 · Remote engine / seedbox · New · L · both — extends F3
- **Value:** run the downloads on a NAS, home server or seedbox you own, and watch from your desktop.
- **Scope / acceptance:** Enten stays the UI and the brain; a **remote engine** you control does the transfers. Clients: **qBittorrent** (Web API v2) and **Transmission** (RPC), configured with a URL and credentials in the keychain; plus a stretch mode that talks to a **headless Enten daemon** using the F41 protocol. The **Safety Check (F31) still runs locally**: Enten fetches the metadata with librqbit `list_only`, applies the policy, and sends only the approved magnet with a file selection to the remote engine. Finished files are reached through a **path mapping** (remote path → a local or mounted path, e.g. SMB/NFS) or pulled over SFTP into the library, then filed by F6/§10. The Downloads screen shows remote transfers with an engine badge. It must stay clearly "your machine or your box", never an Enten service, and the legal note applies.
- **Data:** `remote_engines(id, kind, name, base_url, credential_ref, path_map_json, enabled, created_at)`; `torrents.engine_id` (NULL = local). **Settings:** engines live in the database; `remote.lan.*` is F41.
- **External:** the user's own qBittorrent/Transmission API (documented, versioned); no third party. **Privacy:** credentials in the keychain; transport should be HTTPS or a VPN/tunnel, and the UI warns on plain HTTP outside a private network. **Risk:** large surface (auth, path mapping, partial files, version drift); ship qBittorrent first.

#### F63 · Household profiles · **Withdrawn in v1.12 (D-55)**
Enten is a single-user app. There are no profiles, no `profile_id` columns, no per-profile overlay and no Who's watching. Everything the old text said was "per profile" is app-wide: progress, follows, rules, history, Home, trackers, accessibility, folders. Keep the app lock (F33). The old contract is in the docs v1.11 zip (`REIMPLEMENT-PROMPT-v1.11.md`) for history only.

#### F3 (open-in-Enten + drop folder) · S · **MVP** · both
- **Value:** magnets and `.torrent` files land in Enten without a paste. F3 already accepts a paste or a file drop *inside the app*; this adds the operating system.
- **Scope / acceptance:** (1) **Handlers:** register `magnet:` and the `.torrent` file type (Tauri deep-link plugin and bundle file associations; Linux `.desktop` MIME entries; Android intent filters for `ACTION_VIEW` on `magnet:` and `application/x-bittorrent`, and `ACTION_SEND` of text containing a magnet). Registration is **opt-in** (`intake.registerMagnet`, `intake.registerTorrentFiles`, offered in Setup and Settings → Network); Enten never silently takes over the handler. (2) A handoff while Enten is running goes through the existing single-instance path and opens an **Add** sheet with the Safety Check (F31) result and the F2 series match **before** anything starts. The sheet infers the mode (parser + AniList type), switches to it if needed, and asks when unclear. (3) **Drop folder:** one watched folder (`intake.dropFolder.path`), debounced and size-stable for 2 s before reading; accepts `.torrent`, and `.magnet`/`.txt` files holding a magnet. Default action `ask` (items wait as cards in Downloads → Inbox), optionally `add`. Processed files are moved to a `processed/` subfolder, deleted, or left (`afterAdd`). (4) Hard limits: `.torrent` ≤ 10 MB, bencode depth limited, magnets ≤ 8 KB. Acceptance: double-clicking a `.torrent` with Enten closed opens it, shows the Safety result, and starts nothing until confirmed.
- **Data:** `intake_items(id, kind magnet|torrent, ref, status pending|added|rejected, created_at)` in `schema-v4-mvp-additions.sql`. **Settings:** `intake.*`. **External / privacy:** none.

#### F7 (volume view and covers) · S · Polished 1.0 · manga
Manga series pages group chapters by real volume with a **volume cover**. The cover is the first image of the volume's archive or its `cover.*`/`ComicInfo.xml` front-cover page, extracted locally and cached; no network. Missing volumes show a dashed placeholder. Data: `units.cover_path` (rebuildable).

#### F8 (reader modes, auto-detect) · S · Polished 1.0 · manga
§11 already defines paged (RTL/LTR, single or double spread, offset-first-page) and webtoon. Added: the **mode and direction are remembered per series** (`series_prefs.reader_mode`, `.reader_direction`) and **auto-detected** the first time: AniList `countryOfOrigin` and format (KR/CN long-strip → webtoon vertical, JP → RTL paged), overridden by `ComicInfo.xml` `Manga` when present, and finally by page geometry (many very tall images → webtoon). The "offset first page" choice for double-page spreads is remembered per series. Settings: `reader.direction` = `auto | rtl | ltr` (default `auto`). Data: `series_prefs` columns `reader_mode`, `reader_direction`, `spread_offset`.

#### F10 (phone push) · S · Polished 1.0
Optional notifications to the user's phone through **ntfy** (their own topic or their own server); `notifications.push.provider` = `off | ntfy`. Enten publishes with `POST {server}/{topic}` and the title/priority/tags headers when the desktop app is running; it is a thin path, not a background service, and the F41 remote is the richer option. **Defaults to off.** The topic is generated as a random 128-bit value, stored in the keychain, and shown as a QR for the ntfy app, because on ntfy.sh without an account **the topic is effectively the password**. The default message carries no titles ("2 episodes are ready"); `includeTitles` is opt-in, and incognito titles are never included. A cap of 20 messages/day (`maxPerDay`) with digesting keeps well below the public server's limits: **ntfy.sh allows 250 messages/day per visitor (shared per IPv6 /64), a 60-request burst then one per 5 s, 4 KB per message**; a self-hosted server has no daily cap by default. iOS delivery on a self-hosted server needs the `upstream-base-url: https://ntfy.sh` poll-request relay, which sends only a message id. Quiet hours (`notifications.quietHours`) apply to push as well. Failures retry 3× with backoff and are logged, never shown as errors.

#### F14 (permission audit) · S · Polished 1.0
A readable log, per source, of what it was **allowed** and what it **did**: every outbound request records time, host, method, status, bytes, purpose (`search`, `test`, `health`, `details`, `update`) and whether the host was in the manifest's declared `hosts`. Requests to an undeclared host are **blocked and logged red** (the existing rule, now visible). Paths are logged without query strings so the user's search terms are not duplicated. The source detail sheet gets an **Activity** tab and a plain summary ("reaches 2 hosts, cannot read your files or library"); export as JSON. Ring buffer: last 500 rows per source and `sourceAudit.retentionDays` (default 30). Data: `source_requests`. Settings: `sourceAudit.enabled`, `sourceAudit.retentionDays`.

#### F25 (group trust from your history) · S · Polished 1.0
Per mode, Enten counts, for each release group, the releases the user **kept**, **finished**, **replaced via auto-upgrade** and **deleted early**, and suggests a group order for the F25 default ("You finished 41 of 44 releases from X"), with the evidence visible. It is a **suggestion only**: accepting writes the per-mode defaults; nothing changes automatically; no global reputation list is consulted or created. Needs ≥ 5 samples per group. Data: `group_stats(mode, group_name, samples, kept, finished, replaced, deleted_early, updated_at)`, rebuilt from `history` and `files`. No settings, no network.

#### F27 (filler guide + canon-only) · S · Polished 1.0 · anime
> **Built 30 Dec 2026 (D-98), in M08:** `library.md` §6.17-3, with the user's own marks. The global default is `filler.skip` in Settings → General; there is no second switch for auto-play. Not built: community lists.

F27 still has **no data source**: markers come from the user or an optional community list URL (`community_lists`). Added: (1) a **Filler guide** view in the series page: runs of canon/filler/recap as a strip with ranges ("filler: 26–38"), built from whatever markers exist; (2) **canon-only mode** (per series and a global default under Settings → Playback): F43 auto-play skips filler and recap, F26 Up Next skips them (already specified), F51 plans exclude them, and the *Get missing* button gets an "only canon" toggle. Filler rules never delete anything. No new tables; the series flag is `series_prefs.canon_only`.

#### F28 (seasonal chart + trailers + `.ics`) · M · Polished 1.0
(1) **Chart:** the seasonal page gains a ranked **chart view** (by popularity, score, start date) beside the week view, and a **trailer** per show from AniList `trailer { id site thumbnail }`. Trailers are **click-to-load**: a consent card, then the privacy-enhanced YouTube player (`youtube-nocookie.com`) or Dailymotion, or "Open in browser"; nothing from the video host loads before the click, and the CSP is widened for those hosts only in that view. (2) **One-tap follow** already exists; the chart adds **Add to Planning** (tracker status through F15) next to it. (3) **`.ics` export:** write `anime.ics` and `manga.ics` (separate files, never combined) into `calendar.icsFolder`, rewritten when the calendar changes, so the user's calendar app can subscribe to the file or a synced folder. No localhost server and no cloud URL in the first version. Events use UTC times, stable UIDs, and show "Episode N" only when F46 is on. Settings: `calendar.icsFolder`.

#### F29 (presets and "limit while gaming") · S · Polished 1.0
F29 already has the weekly grid (full / limited / paused), pause while a game or full-screen app runs, pause on metered networks, and pause on low battery. Added as **presets over the same engine**: **Night only** (`bandwidth.nightWindow`: outside the window, pause or limit), **Unmetered only** (`bandwidth.pauseOnMetered`, surfaced as "Wi-Fi only"), and **limit instead of pause while gaming** (`bandwidth.onGame.action` = `off | pause | limit`, with `limitKbps`, default 512). Quiet hours for *notifications* are separate (`notifications.quietHours`).

### 2.8 Docs v1.1 additions (3 Dec 2026): F64–F72

Agreed with Yassett on 3 Dec 2026 (messages on JKAnime-style sites and screen functionality). Prototype: RC-06.

#### F64 · DDL sources (manifest) · New · M · both · v1.x (Arc 4, first)
A source kind (`kind: "ddl"`) whose results are **file links**, not magnets: a direct `https` file or a file-host URL, each `{ host, url, quality?, size?, sha256? }`. Declarative like the JSON adapter (index URL, search URL, JSONPath fields). Downloads run as **HTTP transfers** beside librqbit: same queue, per-mode limits, pause/resume with `Range`, F29 schedule, filing, Safety Check (extension allow-list per mode, MIME sniff, size check, executables refused). Torrents preferred when both exist. Results show as *Direct downloads* on Search and Series. **Download-first; nothing streams.** Two ways to build one: a Tier 1 manifest (`type: "json"`/`"html"` + `kind: "ddl"`, `fields.link`) or a Tier 2 WASM source (F65). Contract: `sources.md` → “Direct-download sources”. Data: `source_kinds`, `http_transfers` (`schema-v5-sources-draft.sql`). Settings: `directSources.*`.

#### F65 · WASM sources · New · L · both · v1.x (Arc 4, after torrents work; revised docs v1.9)
For sites a manifest can't describe (multi-step pages, mirror lists, tokens), e.g. Yassett's private JKAnime source. A **WebAssembly component** in a signed **`.enten`** package, compiled locally and run in **wasmtime** with no WASI, host functions only (`fetch` to declared hosts, `html`, `json`, `log`, settings), fuel + epoch + 64 MB limits. Exports `search`, `latest`, `details`, `episodes`, `hosters`, `links`, `probe`. No logins, captchas or Cloudflare (D-36). Results are untrusted and mapped by F2. **Accessible to anyone:** Rust SDK + `enten-source` CLI first (TypeScript later), generic theme parsers that name no site, a test console that shows requests and denials. Every request is in the F14 audit. Contract: `enten-package.md`. **Decision (6 Dec 2026, D-30): the earlier JavaScript / QuickJS plan is withdrawn.**

#### F66 · Host resolvers · New · M · both · v1.x (Arc 4)
Separate **WASM** extensions (world `enten:resolver@1`), one per file host, shared by every source: `resolve(url)` → `{ url, headers?, filename?, size?, sha256?, expiresAt? }`. Same sandbox and declared-host rule as F65; a resolver sees only the link. `direct` is built in; Mega, MediaFire, Google Drive (public links), Pixeldrain etc. come from repos the user adds. Optional API keys in the keychain. Data: `host_resolvers`.

**Distribution and stance (F64–F66).** Packages install from the same repo formats as other sources (`index.pb` + `entenUrl`, or a local `index.min.json`), with `type` and `kind`, or from a `.enten` file the user picks or drags in. Aniyomi backups map by name + language (`mihon-compat.md` §3.3), so an Aniyomi “JKAnime (es)” maps to Yassett's private Enten “JKAnime”. **Enten ships zero sources, the project publishes and maintains none**, and the docs never name a public catalogue. Yassett's Nyaa and JKAnime sources stay private on his machine.

#### F67 · Plan to Watch / Plan to Read on Search · New · S · both (per mode) · **MVP**
A column on Search (stacked below on mobile) with the mode's plan list: user order (move up/down; drag in product), priority star, sort (my order / priority / shortest / newest), ≈ time left, *find releases*, remove with Undo, *start the next one*. A press on a row searches its releases; one on its name opens the series' page. Fed by library status `planned`; mirrors the tracker “Planning” list when F15 is connected. A **Plan** button on the Series page; Library bulk action (F71). Data: `plan_order`. Setting: `search.showPlanList`.

#### F68 · Home section builder · Extends F32 · S · both (per mode) · **MVP** (local types) / Polished (tracker types)
`#/Home/Sections`: list with rename, show/hide, reorder, remove; per-type editor with live preview; add gallery; presets (Default, Binge, Collector, **Tonight**, **Offline**, Minimal) and, since RC-10, a Ready-made sections gallery with live previews (five new types, §2.11). New local block types `plan_list`, `recently_added`, `almost_done`, `by_genre`, `because_you`, `custom_filter` (status, genre, year, sort, not-started). Contract: `home.md` → “Section builder”.

#### F69 · OLED / true black · Extends F12 · S · both · **MVP**
Settings → Appearance toggle. With the dark base, `class="dark oled"`: page, paper and sidebar `#000`; surfaces mixed toward black but keep the palette's hue; inks unchanged; ambience dimmed. Tokens generated per palette (`globals.css`), contrast verified for all 12 (`design/rc-06/contrast-rc6.md`). Setting: `theme.oled`.

#### F70 · Search filters + saved searches · Extends F1 · S · both · filters **MVP**, saved searches v1.x
Filters (quality, trusted groups only, minimum seeders, sort) kept in the URL state. *Save search* stores query + filters per mode; the bell turns on a notification when a new match appears (checked with the F5 poll, same rate limits, quiet hours apply). Data: `saved_searches`. Settings: `search.defaultFilters`, `search.savedSearchNotify`.

#### F71 · Library list view + bulk actions · Extends F6 · S · both · v1.x (Arc 8)
A table view (cover, title, progress, year, genres) with multi-select and bulk: add to plan, add to collection (F39), check sources now, mark finished. Undo for every bulk action.

#### F72 · History filters + CSV export · Extends F19 · S · both · v1.x (Arc 7)
Filter history by time (today / this week / all) and state (finished / unfinished); export the filtered rows as CSV to a local file. Incognito entries are never exported.

**Palette (no new ID):** F12 gains **Frieren 葬送** (light + dark), making 12 palettes / 48 AA combinations (v1.2: 13 / 52, see §2.9).

### 2.9 Docs v1.2 additions (3 Dec 2026): F73–F79

Agreed with Yassett on 3 Dec 2026 ("let's add those 4, and also a better calendar screen"; plus the Stats, series-page and theme requests). Prototype: **RC-07** (`design/rc-07/`), redesigned in **RC-08** (`design/rc-08/`). F74–F78 extend features that already existed (F28, F54, F27, F28, F38); the new IDs exist so each extension has its own contract, phase and acceptance test.

#### F73 · SeaDex best-release picks · New · S · anime · v1.x (Arc 7, with F25 group trust)
SeaDex (`releases.moe`) is a community-curated list of the best release per anime, keyed by **AniList id**. Read-only, no account: `GET https://releases.moe/api/collections/entries/records?filter=alID=<id>&expand=trs` returns entries whose `trs` (torrents) carry `releaseGroup`, `tracker`, `infoHash`, `files[]`, `dualAudio`, `tags` and **`isBest`** (plus `theoreticalBest`, `incomplete`, `notes` on the entry). Enten matches by **infohash** first, then by group + file names. Uses:
- **Badges:** *SeaDex best* (`isBest`) and *SeaDex alt* (listed, not best) on release rows in Search, the Series release picker and batches. Tooltip names the source; no score is invented.
- **Auto-download preference:** a rule option *Prefer the SeaDex best release for batches* (default on once SeaDex itself is enabled) adds the pick to the top of the group order **for batches and BD upgrades only**; weekly airing episodes keep the user's group order (SeaDex mostly lists finished-season releases).
- **Upgrade suggestions:** when the library holds a different release of a finished season and the SeaDex best is on the user's sources, the Series page shows *Better release available* with size and an **Upgrade** button. Replacement follows F21/F25 (new files pass the Safety Check before old ones go; progress is kept). Never automatic unless `seadex.autoUpgrade` is on.
- **Cache and limits:** one request per series when its page opens or a batch is evaluated, cached 7 days in `seadex_cache` (no bulk mirroring of the catalogue). Redacted hashes (private trackers) are kept as "listed elsewhere" and never shown as grabbable. Off switch in Network services.
- **Acceptance:** with SeaDex off, zero requests to `releases.moe`; with it on, a series page triggers at most one request per 7 days; a SeaDex best whose infohash matches a Nyaa result shows the badge in Search and the Series picker.
- Settings: `seadex.enabled` (default **true**, listed in Network services), `seadex.prefer`, `seadex.suggest`, `seadex.autoUpgrade` (false).


**Decision (Yassett, 3 Dec 2026, docs v1.3): opt-in, OFF by default.** `seadex.enabled = false` until the user turns it on (Settings → Downloads → Release preferences, or the one-time opt-in card on an anime Series page: *Turn on* / *Not now*). While off: zero requests to `releases.moe`, no SeaDex badges anywhere (Search, Series, batches, Calendar finales, Stats), and the *prefer* / *suggest* switches and the rule-dialog checkbox are hidden. Turning it off again clears `seadex_cache`.
#### F74 · Season planner · Extends F28 · M · anime · Polished 1.0 (Arc 11, with F28 chart)
`#/Calendar/Planner`. The next season's chart (AniList `Page.media(season, seasonYear, type: ANIME)`, cached 6 h) as cards: premiere date, sequel/new, source material, studio, genres and a local **fit** score (closeness to what the user finishes, from local history only, F57 logic). Each card has **Keep / Maybe / Skip**.
- **Send keeps to Plan to Watch** (F67 order = planner order). **Auto-follow keeps on premiere** creates an F5 rule from defaults (incl. F73/F76 options) when the first episode airs. **Maybes** get a 3-episode check: followed, then a prompt after episode 3 (keep or drop).
- Summary: counts, ≈ hours over the season, ≈ GB per week at the preferred quality.
- **End-of-season recap** (`?tab=recap`): each pick's outcome (finished / behind n / dropped / not started), keep hit-rate, *carry over* (move the rule and plan entry into the next season), *rate*, *archive*; a locally rendered recap card (same renderer as F38).
- Data: `season_picks(season, anime_id, pick, decided_at, outcome)`. Settings: `planner.autoFollow`, `planner.maybeCheckAfter` (3).
- Acceptance: picking Keep on 3 shows and pressing *Send* adds exactly 3 plan rows in that order; with auto-follow on, an F5 rule appears within one poll of the premiere.

#### F75 · Franchise watch order · Extends F54 · S · both · Built in M08 (D-88, `library.md` §6.13-16, which changes some of this)
On the Series page (*Watch order* / *Reading order*), built from AniList `relations` (PREQUEL, SEQUEL, SIDE_STORY, SPIN_OFF, SUMMARY, ALTERNATIVE excluded by default): every entry with format, year, relation and the user's progress. Toggle **Release** ↔ **Chronological** (chronological comes from an optional signed community list or the user's own drag order; AniList has no chronology field). *Optional* toggles side stories/recaps. Overall progress across the franchise (units done / total). **Plan the rest** adds unfinished entries to Plan to Watch in the shown order. Anime and manga franchises stay separate (manga uses Reading order; cross-mode links remain F53).
- Data: `franchise_order(root_id, mode, entry_id, release_pos, chrono_pos, optional, source)`. Settings: `franchise.defaultOrder` (`release`), `franchise.showOptional` (true).
- Acceptance: a franchise of 4 entries with 1 finished shows "n of N" and *Plan the rest* adds exactly the 3 unfinished ones.

#### F76 · Filler / canon guide · Extends F27 · S · anime · Polished 1.0 (Arc 12 with F27; the badges alone can ship in v1.x)
> **Built 30 Dec 2026 (D-98), in M08:** `library.md` §6.17-3. The marks are in `units.marker`, so there is no `filler_markers`. Not built: community lists, suggested recaps, `filler.countAsWatched` (M12), and automatic downloads that leave filler out (M09).

Every episode carries **canon / mixed / filler / recap** when, and only when, a source for it exists: (1) the user's own marks, (2) a **user-added community list** (signed JSON, same trust model as source repos; format `filler-list.v1`: `{ anilistId, episodes: { "44": "filler", … }, source, signedBy }`), (3) a recap suggestion from release names (e.g. 総集編), shown as *suggested · confirm?*. **Enten bundles no filler data and does not scrape filler sites**; a list maintainer may derive theirs from public guides under those sites' terms. Without a list the Series page says so and offers *Add a community list* or *mark episodes yourself*.
- UI: badges on episode cards and DDL rows, a legend with counts, **Skip filler in queue & auto-download** (global default + per rule). Skipped episodes appear in the queue as *skipped · filler* with *get anyway*; progress sync skips them (trackers count them as watched only if the user chooses `filler.countAsWatched`).
- Data: `filler_markers(anime_id, episode, kind, origin: user|list|suggested, list_id)`, `community_lists(id, url, kind: filler|chrono|mapping, signed_by, fetched_at)`. Settings: `filler.skip` (false), `filler.countAsWatched` (true).
- Acceptance: with skip on and a list marking E44 filler, the F5 poll never queues E44 and the queue shows it as skipped.


**Decision (Yassett, 3 Dec 2026, docs v1.3): both sources.** Data = the user's own per-episode marks **plus** community lists the user adds themselves (signed, from a URL or file the user chooses; same trust code as source repos). Own marks win on conflict. Enten bundles none, scrapes none and suggests no list.
#### F77 · Calendar views · Extends F28 · M · both · v1.x (Arc 7; the MVP keeps the week view)
`#/Calendar` gains **Week / Month / Season** views (manga: Week / Month / **Cadence**). All times in the device zone (shown in the header, e.g. *America/Santo_Domingo (UTC−4)*), from AniList `airingSchedule.airingAt` (UTC seconds).
- Filters (URL state): **My list** (followed + watching) / **Plan** (F67 + F74 keeps) / **All**, format, **On my sources** (only shows a source has returned results for).
- **Countdowns** on cards airing within 6 h and in an **Up next** panel; **expected release delay per group**: the median minutes from broadcast to the file appearing on the user's sources, learned locally from the last 8 episodes (`release_delays`), shown as "SubsPlease +32 min".
- **Season view:** a 13-week gantt per show with the current week and the finale date. **Month view:** dots/rows per day, finales marked.
- **Planner tie-in:** a teaser card and *Planned* tags on keeps (F74).
- **.ics export:** the current filter set to a local file; optional reminder at broadcast + group delay (`VALARM`). No hosted feed (re-export to update). Stable `UID` per series+episode so re-imports update instead of duplicating.
- **Manga chapter schedule:** estimated release day from the last 8 chapters the user's sources saw, magazine rhythm when the tracker has it, hiatus notices; labelled *estimated* with a confidence.
- Settings: `calendar.view`, `calendar.list`, `calendar.onMySources`, `calendar.icsAlarm`.
- Acceptance: switching the OS zone moves every time; the .ics imports into a calendar app with correct local times; a group with 8 samples shows a median.

**RC-08 design (docs v1.3, same contract):** default view is a week **Timeline** (7 day rows on one time axis, cover chips at their time, live now-line, lanes for clashes); **Week** = day columns of art cards (episode number, countdown or availability: torrent found / DDL found / SeaDex when enabled / waiting); **Month** = cover thumbnails per day (finale ring) with a day drawer; **Season** = poster grid grouped by weekday with season progress. A **Today** strip sits on top. Hover / focus quick actions: Follow, Plan, Download (only when a source has it). Below 768 px Timeline/Week render as an **Agenda** (today first, sticky day headers). Manga: chapter estimates, *By day* instead of Season. Filters, `.ics`, Up next, group delays and the planner teaser are unchanged.

#### F78 · Stats profile (local + trackers) · Extends F38 · M · both · v1.x (Arc 7, with F38)
`#/Stats` becomes a profile page in the style of a MAL / AniList profile, per mode, with a **source picker**: **Merged** / Enten (local) / AniList / MyAnimeList / Kitsu, and a sync-state strip per service.
- **Overview:** days watched (anime) or chapters read (manga), mean score, entries, rewatches/re-reads, status breakdown bar (watching, completed, on hold, dropped, plan), totals.
- **Charts:** score distribution 1–10, format, release year, season watched (anime) / day read (manga), genres by time spent, studios + staff (anime) / authors + magazines (manga), tags, top voice actors (anime; initials avatars, AGENTS rule 10).
- **Local only** (hidden for tracker views): activity heatmap (sessions; incognito never counts), storage, data downloaded and seeded, ratio, release groups kept (with SeaDex counts), sources used (incl. private DDL sources).
- **Enten vs trackers:** discrepancies from the last sync (progress, score, status, missing) with fix actions (*push local*, *pull X*, *use one value everywhere*, *ignore*). Nothing is overwritten without a choice (same rules as `sync.md` conflicts).
- **Favourites** (AniList favourites when connected, else top-rated local) and **milestones**.
- Data sources: AniList `User.statistics.anime|manga` (count, meanScore, minutesWatched / chaptersRead, statuses, scores, formats, releaseYears, genres, tags, studios, staff, voiceActors), MAL v2 `GET /users/@me?fields=anime_statistics` (days, mean score, status counts) and list endpoints, Kitsu `stats` records (read-only). **Merged** = one entry per series: Enten wins for progress, the newest edit wins for score/status, conflicts are listed. Cached in `tracker_stats_cache` (24 h; manual *Sync now*).
- Acceptance: Merged entries count = union of local + tracker lists by AniList/MAL id; every discrepancy row has a working action; turning a tracker off removes its view.

**RC-08 design (docs v1.3, same contract):** story first, numbers second. Hero sentence ("Eighty-six days with 214 stories") with a kanji watermark, drifting ink koi and a fan of favourites; *The road so far* (finished / in-progress series as stations on a brush path); *What you love* (top genres as cover collages with % of time); studios / authors with their covers; voices (anime) or magazines (manga); season shelves (冬春夏秋); *How you score* as brush strokes with one sentence; status as an ink "river"; activity as ink drops; milestones as hanko stamps; *Behind the scenes* prose with every table (format, year, tags, groups, sources, storage) behind *Show all the numbers*. The source picker (Everything / Enten / AniList / MAL / Kitsu) and sync state stay in the hero; tracker differences move to a right-side drawer (*N notes from your trackers*) with the same fix actions.

#### F79 · Direct source on the Series page · Extends F64–F66 · S · anime (manga later) · v1.x (Arc 4, after F64/F66)
The Series page's Episodes tab gets a **Get from** switch: *Torrents (n sources)* / each matched DDL or WASM source (the prototype shows Yassett's private **JKAnime** source; its "script" label reads "WASM" since v1.9). The direct view lists episodes with **host links** (host · quality · size), the chosen link pre-selected by host order, links needing a missing resolver disabled with *install resolver*; **Download** resolves via F66 and runs an HTTP transfer with inline progress (percent, host, speed) into the same library and naming, then *In library · Play*. A note says when torrents also exist and which one auto-download prefers (`directSources.preferTorrents`).
- Acceptance: with JKAnime installed and matched, E28 shows 3 host links; downloading one creates an HTTP transfer in Downloads → Direct and the file lands under the series folder after the Safety Check.

**Series page "juice" (no new ID, F7/F15):** a facts strip (score, rank, members, watch time, progress ring; numbers count up once, off with reduced motion), a *Trackers* card with per-service status and a one-click fix when a tracker is behind, SeaDex badges, filler legend, and the watch-order block. All motion uses `motion/react` and honours F36 reduced motion.

**Palettes (F12, no new ID):** **Frieren v2** (silver hair, lilac robes, eye-green ink, gold trim; dark = meteor-shower night) and new **Journey 旅路** (meadow green, sky blue, warm earth, sunset; dark = campfire night): **17 palettes / 68 AA combinations**, all with OLED (`design/rc-08/contrast-rc8.md`).

### 2.10 Docs v1.4 additions (4 Dec 2026): RC-09 History, For you and Setup

No new IDs. Yassett asked (4 Dec 2026) for History and For you to "feel and look Enten" like the RC-08 Stats page, and reported that onboarding "does not fully work". Prototype: **RC-09** (`design/rc-09/`). These paragraphs are the design contract for the existing F19, F57, F72 and F16; the behaviour in their original sections still applies.

#### F19 · History as a journal (RC-09 design) · MVP
- **Story first.** Hero = the week as one sentence ("Five evenings this week, 9 stories." / manga: "sittings", "chapters"), the mode colour on the count, a 記 (anime) / 栞 (manga) watermark and the RC-08 ink koi (`rc8/ink.tsx`). Beside it, a banner card for the most recent **unfinished** entry with a brush progress line and **Resume** (opens the player at the saved position / the reader at the saved page).
- **去年 This time last year.** One memory from the same week a year earlier (started / finished / scored), with *Revisit*; hidden with one tap (`history.memories`). Never shown for incognito series, and only from this device's history.
- **Journal by day** (default, `history.groupBy = "day"`): big mincho date numeral + weekday kanji in the margin, an ink rule down the page, one line of prose per day built from that day's entries ("Three episodes, mostly Frieren, late at night."), then quiet rows: cover, title, unit, *watched / read to the end* or *stopped at 11:32 / page 14 of 21*, a brush progress line when unfinished, **Resume** or **Watch E18 / Read Ch172**, and remove (with Undo; progress stays).
- **By week:** a cover strip per week ("This week", "Last week", …) with ×count badges and one sentence.
- **Wide screens:** a sticky side rail with *five weeks in ink* (an ink-drop month, today ringed) and *You keep coming back to*. Below 1280 px the rail is hidden; phones get the single column with the date inline.
- **Privacy:** session incognito → nothing is written and the hero says so; per-series incognito entries are excluded and counted in a footnote; paused → progress saves, no new lines (banner with *Resume journal*).
- **Acceptance:** Resume opens the right unit and position; removing a line never changes series progress; modes never mix; empty filters show an empty state with *Clear filters*.

#### F72 · Filters and export, quiet (RC-09 design) · v1.x
The slim sticky row keeps only *Find in your journal*, **When** (All / Today / This week / This month) and **By day / By week**. Everything else is one **Filters & export** drawer (right side, `?tools=1`): State (Everything / Finished / Unfinished), When, *Pause the journal*, *This time last year*, **Export N entries as CSV** (the filtered rows; columns `date,time,series,episode|chapter,percent`; incognito never exported) and *Clear … history* (range dialog: last hour / today / 7 days / all; progress and trackers untouched). An active state filter shows as a removable chip in the row.

#### F57 · For you as an editorial shelf (RC-09 design) · Polished 1.0
- **Tonight's pick** hero: banner + cover, the reason in one sentence ("Because you finished Goodnight Punpun."), 3–4 **reason chips** (shared genres with the seed, share of your time in that genre, length, studio / author), **Watch E1 / Read Ch1**, **Plan to Watch / Read** (writes the F67 plan; shows *In your plan* when already there) and **Not for me**.
- **Shelves**, each with a kanji mark and a plain-language heading: 縁 *Because you finished X* (up to two seeds; each card states its reason), 静 / 烈 / 笑 **By mood** (Quiet evenings / Edge of your seat / Something light; moods are genre/tag groups, not a model), 匠 *The people behind it* (studios or authors: what you've seen, what's next from them), 再 *Worth a rewatch / re-read*, 待 *Waiting in Plan to Watch / Read* (start from here), 仕 *How picks are made* (plain words; weights on demand; *Reset "not interested"*).
- **Every card:** Plan (bookmark) and **Not interested** (Undo, "fewer like this" → `reco_dismissals`). Desktop grid; phones swipe each shelf.
- **Privacy note** at the top: worked out on this device; no account, no server; incognito series never count. **SeaDex** never appears unless `seadex.enabled` (then a pill on the hero only).
- **Acceptance:** the reason shown is the one that ranked the item; a dismissed item disappears from every shelf at once; modes never mix; with < 5 finished series, the empty state explains why.

#### F16 · Setup that works end to end (RC-09 fixes) · MVP
Found by clicking through RC-08 on desktop and a 390 px phone; all are now acceptance tests (`tools/setup-check.mjs`, run by `tools/verify-rc9.sh`):
1. **Skip setup** must be clickable (it was covered by the card layer).
2. The stage **scrolls**: no step may push *Continue* off screen (17 palettes, 4 source options, phones, short laptops).
3. **Language EN / ES** on the welcome step switches every Setup string, the step buttons and `<html lang>` live, and is saved to `locale` (`general.language` in the prototype).
4. **Browse** opens the system folder dialog (Tauri `dialog.open({ directory: true })`); the prototype shows a list stand-in. Empty folder → inline hint; finishing with an empty folder uses the default.
5. **Back / Next keep everything**; the current step is in the URL (`#/Setup?step=n`) and the in-progress choices are a session draft, so a reload resumes; the draft is cleared on finish.
6. Sources step offers **Add repository**, **Paste a feed** (with Test), **Import from Mihon or Aniyomi** (`.tachibk` via F34/F35: library, categories, sources matched by name; unmatched ones wait in Import → Map sources) and **Skip for now**.
7. The **All set** summary shows language, mode, theme + palette, both folders and sources, unclipped; **Open Enten** lands on Home with every choice applied (mode, theme, palette, folders, language) and a short toast that fits the choice. Restore from backup and Skip also land on Home.
8. The look step lists all **17** palettes with full names (compact list; 3 columns, 2 on phones).

### 2.11 Docs v1.5 additions (4 Dec 2026): RC-10 Following, Library, Downloads, Home presets, Setup in sandboxed viewers

No new IDs. Yassett asked (4 Dec 2026, t56u) to fix Continue on the Setup welcome step ("I cannot click continue"), to make Following, Library and Downloads "look more Enten", and for "a couple more Home Section presets". Prototype: **RC-10** (`design/rc-10/`). Same language as Stats / History / For you: one story sentence first, a big kanji watermark, the ink koi, brush strokes for progress, quiet controls, prose before numbers, the mode colour as the only accent.

#### F16 · Continue must work in any embedding (RC-10 fix) · MVP
**Root cause:** the stepper's *Continue* was a `type="submit"` button inside a `<form>`, and the step change ran in `onSubmit`. Yassett opens the single-file HTML in an app side viewer, which is a **sandboxed iframe without `allow-forms`**; there the browser blocks form submission before `submit` fires ("Blocked form submission … 'allow-forms' permission is not set"), so Continue did nothing while Back (a plain button) worked. The scripted check loaded the page top-level, where forms are allowed, so it passed. A second issue showed up once Continue worked: in an opaque-origin frame, assigning `location.hash` is refused ("Not allowed to load local resource"), so *Open Enten* and every in-app link could not navigate.
Acceptance (all in `tools/setup-check.mjs`, viewer scenario):
1. No step action depends on form submission: Continue / Open Enten are plain buttons calling `goForward()`; Enter in a field triggers the same button. The same goes for every other form-like control (Search box, Add repository).
2. Navigation uses `history.pushState` + a dispatched `hashchange` (fallback `location.hash`), and listens to `popstate`; `replaceState` calls are guarded.
3. Web Storage may throw (opaque origin): the Setup draft falls back to memory, persisted stores keep working in memory, nothing throws into a click handler.
4. Tested in `<iframe sandbox="allow-scripts">` (no `allow-forms`, no `allow-same-origin`) at 480×800, 640×700, 1280×800, in `about:srcdoc` at 640×560, and from `file://`: welcome → mode (Back and Continue) → folders → look → sources (Add) → done → **Open Enten** lands on Home, then Library / Downloads / Following navigate; no console errors. RC-09 fails this at step 0, RC-10 passes. In the Tauri app this is moot (no sandbox), but the rule stays: no `<form>` submission for app actions.

#### F5 · Following as a week in ink (RC-10 design) · MVP
- **Hero** on the ink-tint surface, 追 watermark: "Four stories air this week. Next, *Frieren*, in 13 h 40 min." plus one line about the rule run ("…takes only what your rules ask for. One rule is resting this week."). Right: the next release as a banner card with a **live countdown** (seconds), the rule in one line, *Edit rule*, *Open series*.
- **This week, in ink:** seven day columns with kanji (月…日), one brush stroke across the week, the part already past inked in the mode colour, a vertical "now" needle on today; each release sits on its day as a round art chip with its time (manga: "expected"). Scrolls sideways on phones.
- **Rules, in plain words:** each followed series reads as a sentence: "When episode 29 appears, take **SubsPlease** at **1080p** and download it straight away." / manga: "When chapter 179 appears, take the **digital** release from **LuCaZ or 1r0n**; swap chapters for the volume once it's out." Paused = "Resting." prefix + dimmed; completed = "Complete. Nothing new to fetch…". Countdown quiet on the right of the title; toggle + edit icon. Tapping the sentence opens the same rule dialog (quality, group, auto-download, BD batch / volume swap, delete-after, SeaDex when enabled, skip filler, **dry run**).
- *Run now* stays the primary action; *Follow from calendar* is a ghost button and a closing sentence link. `?rule=<id>` opens a rule.

#### F6 + F71 · Library as a bookshelf (RC-10 design) · MVP / v1.x
- **Hero**, 棚 watermark: "Seventeen stories on the shelf. *Six* open, one nearly done." + "Closest to the end: …; five are waiting, still unopened." Right: *Where you left off* banner card with brush progress and *Resume*.
- **Ways in** as one sentence of links (Collections F39 · Cleanup F40 · Stats F38 · Travel pack F59) instead of a pill row.
- One sticky quiet bar: text tabs with counts and an ink underline (Watching / Finished / Up next; manga: Reading), filter chips, View (Grid / List), Sort.
- **Grid = shelf:** each book is a coloured **spine** (the series' art "deep" colour, the Japanese title set vertically, episode count or 巻 count at the foot) joined to the cover; a soft plank line under each row; under the book the Mincho title, a brush progress bar, a quiet round play / read button, and one line of prose ("Episode 18 of 24", "Three left. Almost there", "Finished", "148 chapters on disk, unopened"). Incognito blur and badges as before; "E28 new" badge on the cover.
- **List view (F71)** unchanged in behaviour: multi-select, sticky bulk bar (Plan to watch / read, Collection, Check now, Mark finished, clear).

#### F4 · Downloads as a calm river (RC-10 design) · MVP (F64 direct · v1.x)
- **Hero**, 流 watermark: "Three episodes on their way. *Dandadan* lands in about 1 min." + "Coming in from 310 peers, sharing 0.9 MB/s back. 412 GB still free in ~/Anime. Two files are held in quarantine until Safety is sure." Right: **the last minute** card: current speed as one Mincho number and the 60-second speed history as one brushed line; the bandwidth schedule as a link sentence.
- **Ways in:** Inbox F3 · Repair F60 · Remote engines F62 · Direct sources F64.
- Quiet tabs with counts: All · Arriving · Queued · Paused · Sharing · Completed · Direct · Quarantine (`?tab=` keeps working, incl. `direct`, `quarantine`).
- **Rows:** cover, Mincho label, Safety tag, a prose status ("Arriving in about 1 min", "Resting at 8%. Resume whenever you like", "Waits for Sat 23:00, when your bandwidth schedule opens", "Sharing back with others · ratio 0.84", "Filed into your library, ready to watch"), a **flowing ink bar** (brush stroke with a slow light travelling along the filled part while active; static under reduced motion), then one muted line with % · size · speed · peers; the file name appears on hover. Pause / resume swap button; click → the same detail sheet (files, pieces, peers, trackers; `?t=`).
- **Direct (F64)** HTTP transfers sit beside torrents (right column on wide screens, below on narrow) with a link badge on the cover, host in words ("direct · Mega · JKAnime"), same ink bar; `?ddl=0` hides them.
- Quarantine tab: the explanation sentence, then rows with reason and Delete / Details.

#### F68 · Ready-made Home sections (RC-10) · MVP
Five new local section types, each a saved rule over the library (nothing leaves the device), plus two whole-layout presets:

| type | Title (anime / manga) | Rule | Default layout · limit | Item phrase |
|---|---|---|---|---|
| `tonight_30` | Tonight's 30 minutes | started, not finished; shortest commitment first | carousel · 4 | "2 episodes · ~48 min" / "4 chapters · ~28 min" |
| `followed_week` | New this week from Following | followed and released in the last 7 days | grid · 6 | the release label |
| `finale_soon` | Season finale soon / Volume ends soon | in progress with ≤ 3 units left | list · 4 | "Finale in 2 episodes" / "Finale is next" |
| `ready_offline` | Ready offline | on disk (progress > 0) and not finished; most left first | grid · 6 | "On disk · 13 episodes left" |
| `unread_volumes` | Unwatched batches / Unread volumes | ≥ 6 episodes (anime) or ≥ 9 chapters (manga) unread on disk | carousel · 5 | "2 vols unread · 26 ch" |

`almost_done` (Almost finished) stays as it was. The builder (`#/Home/Sections`) shows a **Ready-made sections** gallery: one card per type with its title, one sentence, a **live preview** of the first three covers with their phrase, and *Add to anime / manga Home* (marked "On Home · add again" once used); new types carry a *New* tag. Layout presets gain **Tonight** (continue, tonight_30, finale_soon, followed_week) and **Offline** (continue as list, ready_offline, unread_volumes). Each type also appears in the Add gallery, the per-type editor with live preview, and renders on Home. `#/Home?preset=tonight|offline|all` previews a layout without saving it.

### 2.12 Docs v1.6 additions (4 Dec 2026): RC-11 Search, a working lock and profiles, F80 Music, F81 theme playlists

Yassett asked (4 Dec 2026, t57u): "improve the Search page, to look more Enten like, also, make the Require lock and Profiles functions work in the demo, so I can see how it should work", and (t58u) "into the Anime details, can we add a section in which the users can see the ost, opening and endings ?, and also, make it so, the users are able to form their own opening/ending playlist ?". Prototype: **RC-11** (`design/rc-11/`).

#### F1 · F2 · F67 · F70 · Search, the Enten way (RC-11 design) · MVP
- **Before you search**: a hero on the ink tint with the 探 watermark and the koi.
  - Question: "What are you in the mood to watch?" (manga: "What shall we read next?").
  - A sentence on which sources are asked ("Enten asks Nyaa (RSS), Home Jackett and Hikari Index at once, folds duplicates into one row and puts the series first."), then the search box.
  - Recent searches as a sentence of links ("Lately you looked for *frieren 1080p*, *dandadan* and *apothecary batch*.").
  - Right: **Waiting in your Plan to Watch** (F67): three covers, then "Five series are waiting. *Solo Leveling* is first: 25 episodes." with *Find releases for Solo Leveling →*.
  - Below: *Other ways in* as a sentence (screenshot F56, For you F57, the release chart, Sources).
  - Then **Saved searches** (F70), one line each: "*frieren 1080p*, with two filters. Enten tells you when something new matches." with a bell and ×.
  - Then *Fresh today* (quiet release rows), *Wander by genre* tiles, and the full Plan panel on the right.
- **Results**: the matched series leads.
  - A banner card with art colours, cover, `jp · studio · year`, the Mincho title, and one sentence on what's available ("Six releases from three sources. The healthiest is SubsPlease's 1080p, and there's a full batch by Judas.").
  - Under it: *AniList match 0.97*, `28 episodes · next Fri 23:00`, *Not this one? Pick series…* (F2), and *Follow*.
  - Then *More with this name*: one row of covers with every other series AniList has with that name, and *Show all*. A cover opens the series' page. One of the library says which shelf it is on and how far you are. Pointed at, or with the focus, ink in the cover's colour rises over its foot with the original title, who made it, its length and its genres, and two buttons: *Search* (its name, in your sources) and *Plan* (with an Undo). *Pick series* turns the same covers into the choice.
  - Then one **quiet row**: text tabs *Everything / Episodes / Batches* with counts, sources as text toggles with a monogram ("from all · Nyaa (RSS) · Home Jackett · Hikari Index", amber dot = slow), and **Filters** with the active count. The filters drawer (quality, trusted groups, ≥ 100 seeders, sort, *Save search*) stays closed unless a filter is set or `?filters=1`.
  - Releases are grouped beneath: "The whole season in one" (一括; manga "Whole volumes") and "Episode by episode" (話; manga 章). Rows are unchanged: source attribution, group, quality, size, seeders, age, SeaDex pill only when SeaDex is on. **Direct downloads** (F64/F66) follow in the same column; the Plan panel is on the right.
- **Nothing found**: "Nothing for “zzz” in anime." Anime and manga live apart, so the buttons are *Look in manga*, *Find from a screenshot* and *Clear*.
- **Routes and params kept**: `?q`, `qual`, `trusted`, `seed`, `sort`, `pick=1`, `safety=1`, `delay`, `plansort`. New: `kind=single|batch`, `src=<source id>`, `filters=1`. Running a saved search restores its filters. The search box is still a `div role=search` with Enter handling (no form).

#### F33 · Require lock works (RC-11) · MVP
The full contract is in **`security-lock.md` §1**: the states (off → set + confirm → unlocked ⇄ locked; the PIN is needed to turn it off), auto-lock (`start` / `30s` / `1` / `5` / `15` / `never`), the PIN pad (taps and keyboard, a shake on a wrong PIN, backoff), the mocked passkey / Windows Hello, *Lock now* in the sidebar, ⌘K and the tray menu, and an opaque lock screen that hides everything including incognito series. Also there: Forgot PIN recovery through the OS, and storage (Argon2id hash in the OS keychain, Rust-owned state, IPC refuses library data while locked).

#### F63 · Household profiles work (RC-11) · **withdrawn in v1.12**
Superseded by D-55: no profiles. See §2.18 and `security-lock.md` §0.

#### F80 · Music on the anime series page · New · M · anime · Polished (Arc 11)
**Value:** see and play a series' openings, endings and soundtrack where you already are, using the episodes you have. **Acceptance and data:** `music.md` §1–§3, §5. AnimeThemes.moe is an **opt-in metadata provider** (`music.animethemes`, off by default). Enten bundles no audio or video. It plays the theme inside the user's own files (chapters or an audio match), or a file or link they add, and otherwise links out. Same no-piracy stance as torrents and DDL.

#### F81 · Theme playlists · New · M · anime · Polished (Arc 11)
**Value:** your own opening / ending playlists. **Acceptance:** `music.md` §4: create, rename, delete with Undo, drag plus ↑/↓ reordering, shuffle and repeat, three auto-playlists, cover mosaics, `.m3u` export (local start/stop times, links never point at media) and a plain-text share list, all per profile. **Data:** `playlists`, `playlist_items`, `theme_likes`.

### 2.13 Docs v1.7 additions (4 Dec 2026): RC-12, download controls on the Downloads page (F82)

Yassett asked (4 Dec 2026, t59u): "can we make it so, the Download related settings are tweakable from the same Downloads page ? idk something like Steam in their downloads page".

#### F82 · Download controls on the Downloads page · Extends F4, F29 · M · both · MVP (Direct group v1.x)
**Value:** change the speed, the schedule, the queue and the common download settings without leaving the page, the way Steam's Downloads page does, and without turning Downloads into a settings screen. **Acceptance and layout:** `download-controls.md` §1–§8. Short form:
- **On the page:** download and upload limit pills with a custom value, *Pause all*, the schedule as one sentence ("Gaming mode until 11 pm") with a switch and a quick override (*Full speed for 1 h* / *until tomorrow*), *Only download while idle*, and a gear.
- **Download settings sheet:** nine collapsible groups (Folders, Transfers, Seeding, Connection, Direct downloads, Auto-download, Quarantine & safety, Storage alerts, When it finishes), each with a one-sentence summary and a link to the full Settings page. The same keys are shown in Settings, so a change shows on both pages. Undo toast on every change.
- **Queue:** drag, ↑/↓ and *Move to top*, an *Up next* tag, *Active at once* enforced live, priority High/Low.
- **Per transfer:** speed limit, priority, *seed until*, file check boxes.
- **Settings:** `downloads.{incompletePath, queueOrder, perTransferLimits, sequentialNext, stopWhenDone, autoGrab, encryption, maxPeers, dht, killSwitch}`, `bandwidth.{scheduleEnabled, idleOnly, idleAfterMin, override}`, `directSources.{connectionsPerFile, perHost}`, `storage.{alertBelowGb, pauseWhenLow}`, `notifications.onDownloadFinished` (all in `settings.schema.json`). Profile-scoped values: `schema-v8-download-controls-draft.sql`.
- **Rules it obeys:** modes never mix (anime = episodes, manga = chapters, the queue order is per mode); no new network calls; Undo restores the exact previous value.

### 2.14 Docs v1.8 additions (5 Dec 2026): RC-13, the Sources page (F83–F89)

Yassett asked (5 Dec 2026, t60u): "can you also improve the Sources page ? make it feel like Enten, and add things to it, that would make it work better, and be more confortable to use".

Contract: `sources-page.md` (§1 anatomy, §2–§9 one section per feature, §10 settings, §11 IPC, §13 acceptance). Storage draft: `schema-v9-sources-page-draft.sql`.

#### F83 · Source health · Extends F34, F64 · M · both · MVP
**Value:** know which sources are working before a search fails. **Acceptance:** each row says in one sentence whether it answers, how fast and how often over the last 24 checks, with a thin spark; *Check* (row), *Check now* (sheet), *Check all* (hero); a failing source shows the last error in plain words; **Try a search here** runs one real search against one source only; checks run on `sources.checkEvery` (default 1 h) with `sources.timeout` (default 8 s) and never on opening the page.
#### F84 · Source order, Search asks, Always ask · Extends F2, F5 · S · both · MVP
**Value:** control which source is asked first and whether Search stops at the first hit. **Acceptance:** drag, ↑/↓ and *Ask first*; **Search asks** *All at once* (default) or *In order* (stops at the first source with the title; the first is tagged *asked first*); **Always ask** keeps a source in play in ordered search; *Used for* Both / Search / Auto-download.
#### F85 · Repositories: look before you trust · Extends F34 · M · both · MVP
**Value:** adding someone's repository is a decision, so show what it is. **Acceptance:** **Look inside** previews signature (fingerprint or "unsigned"), counts by mode, language and 18+, hosts, WASM extensions and sandbox limits; the user must tick trust before **Add repository**; *Available* tab with updates first, **Update all** with Undo, per-repository **Auto-update**, an *n updates* pill; updates that change an extension's hosts or permissions wait for approval; removing a repository keeps installed sources.
#### F86 · Per-source settings sheet · Extends F34, F64 · M · both · Polished (language and quality preferences in MVP)
**Value:** tune one source without touching the others. **Acceptance:** status card, language, quality, preferred groups, categories, trusted only, minimum seeders, **Allow 18+ results** (off and explained when Hide 18+ in Settings → Security applies), requests per second, and a **What it may do** permission summary (network hosts, files, signature, no logins) with links to the audit and a read-only view of the manifest (for a WASM extension: who signed it, its hosts and limits; never an editor).
#### F87 · Move titles between sources · Extends F5 · S · both · Polished
**Value:** a source died; keep following. **Acceptance:** From / To, a list of followed titles with *Found on / Not found on*, only found ones are moved, *Move n titles* with Undo; offered when removing a source that titles use.
#### F88 · Share your list · Extends F34 · S · both · Polished
**Value:** set up a second machine in a minute. **Acceptance:** export `enten-sources` JSON with no secrets, copy or save; import with a preview, per-source check boxes, *Add* or *Replace*, one Undo.
#### F89 · Comfort on the Sources page · Extends F34 · S · both · MVP
**Value:** a page that is easy to live with. **Acceptance:** filter, chips, sort, Select with a bulk bar (turn on, rest, check, move titles, remove), a *Start here* guide, an empty state, Undo on every destructive action, the six `sources.*` settings on the gear and in Settings (one registry).


### 2.15 Docs v1.9 changes (9 Dec 2026): sources and extensions revised

No new feature IDs. Decisions: `../DECISIONS.md` D-30…D-39. Contract: `enten-package.md`.

- **Install from a file (MVP, extends F14 / F85 / F88):** pick or drag a `.json` manifest, an `enten-sources.json` list, a repo index or a `.enten` package onto the Sources page; every path shows the same preview and permission sheet before anything installs. MVP installs Tier 1 only. *Acceptance:* a valid manifest installs after confirm; an invalid one shows the schema error and installs nothing; an unsigned file shows the strong warning; a `.enten` with `source.wasm` says "Needs a later Enten" until Milestone 18.
- **F65** is now *WASM sources* (above). **F66** resolvers are WASM. **F64** can be built as Tier 1 (`kind: "ddl"`) or Tier 2.
- **F58 Create Source** still writes only Tier 1 manifests; for code it points to the Rust SDK / `enten-source` CLI (`build/18-source-kit.md`).
- **F79, F85, F86:** wording only — "script" reads "WASM extension"; permission-changing updates (new hosts) wait for approval.
- **Words:** *extension* = the installed package; *source* = one site inside it.
### 2.16 Docs v1.10 additions (12 Dec 2026): RC-14, lock in Setup, lock settings (F90–F92); profiles and the Profile screen withdrawn in v1.12

Yassett (12 Dec 2026): the app has users, a profile switcher and a lock screen, but Setup, Settings and a profile screen did nothing with them. Full contract: `security-lock.md`. Design: `design/rc-14/` (profiles part superseded by `design/rc-16/`).

#### F90 · Setup step "Lock" · MVP (Milestone 06b)
Step 5 of 7 (`#/Setup?step=4`). *App lock*: No lock / PIN (pad + confirm). One line says the lock hides Enten's window and doesn't encrypt files. The lock never engages during Setup. Ready shows "Lock · PIN at start" or "No lock". v1.12 (D-55): the name, colour, *Other people use this computer* and the Password option are gone. **Acceptance:** Back / reload keep the lock choice (the PIN itself is kept only in memory until Finish, then handed to `lock_set_pin`); a PIN mismatch says "Those PINs didn't match" and restarts; Skip leaves the lock off.

#### F91 · Profile screen · **Withdrawn in v1.12 (D-55)**
There is no Profile screen. Stats stay on `#/Stats` and History on `#/History`; look, preferences and accessibility are in Settings.

#### F92 · Lock settings · MVP (Milestone 06b)
Settings → **Security 鍵** and **Devices 端末** (phone remote, remote engines; replaces Household 家). **Acceptance:** changing the PIN asks the current one first; 5 wrong tries → "Wait 30 s" doubling to 15 min, counted in Rust; *Hide in the app switcher* shows an opaque curtain (no blur); *Forgot?* shows the honest two-step text and never promises file encryption; the 18+ text matches §2.1 of `security-lock.md`; there is no per-profile unlock and no scope table.

### 2.17 Docs v1.11 additions (12 Dec 2026): RC-15, network, desktop and player features (F93–F108), kids removed (the per-profile scope of v1.11 was withdrawn in v1.12)

Yassett picked these on 12 Dec 2026 (t84u: "VPN Guard, Connection Check, Stalled Release swap, peer blocklist, Tray Icon, Download finish behavior, OS Media control"; pt85u: "I like those, add them!" for the rest). Kids profiles are gone (D-48); accessibility, folders, sync and Home were made per profile in v1.11 (D-49) and are app-wide again since v1.12 (D-55). Design: `design/rc-15/`, superseded by `design/rc-16/`. Placement: D-50. Merges: D-51. Milestones: D-52. Safe defaults: D-53.

Each entry: what it does · settings (`settings.schema.json`) · IPC (`ipc.md`) · DB · OS notes · acceptance.

#### F93 · VPN guard · MVP · Milestone 04b (engine) + 06c (tray status)
Binds librqbit's listen and outgoing sockets to one adapter (not on Windows, where librqbit cannot bind outgoing sockets: there the whole session closes on the route change that a VPN drop causes), reopens the session when the adapter comes back with a new address, and pauses **every** transfer the instant it goes down; resumes when it's back. **Since D-119 (1 Jan 2027) the adapter is also the only way out for what Enten asks of sources and trackers:** searches, the looks of the follow rules, `.torrent` links, repositories, and the tracker and picture requests that share their HTTP client leave from the address of the bound adapter. The download of a peer blocklist from a URL (F96) and the proxy test of Settings (F100) do too. On Windows the address of a host is asked over that adapter as well, of its own name servers, for all of these and for direct downloads; an adapter without a name server of its own finds no name, and neither does one that is gone. While the adapter has no address they are refused with `vpn_down`, no name is looked up, a refused source does not count as failed, and the rules and the scheduled source checks wait until it is back. This follows `downloads.bindInterface` alone, with or without `killSwitch`, like direct downloads. A request to this computer (a local Jackett or Prowlarr) is never bound and does not pass through the proxy, and a proxy on this computer is reached without the adapter. Shows status on Downloads (pill + red alert while holding) and in the tray (icon badge + "Paused · VPN down"). Formalises the existing keys (D-51). **Settings:** `downloads.bindInterface` (adapter or null), `downloads.killSwitch` (guard on), `downloads.guardAutoResume` (true), `downloads.guardBlockStart` (true). **IPC:** `net_interfaces`, `net_guard_status`; event `enten:vpn-guard`; error `GuardHolding` when the user resumes while held. **DB:** none. **OS:** Windows/macOS/Linux poll the adapter (and listen for route changes) every 1 s and bind by interface name/IP; Android cannot bind to an adapter, so the guard watches `ConnectivityManager` `TRANSPORT_VPN` and pauses when it disappears. **Acceptance:** with wg0 chosen and guard on, pulling the VPN pauses all transfers within 1 s and no packet leaves on another adapter (test with a fake interface); with auto-resume on they resume when wg0 is back; with `guardBlockStart` nothing starts if wg0 is missing at launch; *Pause all* state is kept separately (the guard never un-pauses what the user paused).

#### F94 · Connection check · v1.x · Milestone 07
One button (Settings → Network) runs: internet, which connection, **inbound connections on the listening port** (passive), UPnP / NAT-PMP mapping, DHT nodes, tracker answers; then one plain sentence. **Passive (D-56, v1.12):** the port counts as **reachable** when the engine has seen inbound peer connections (a count over the last hour, "Reachable: 4 peers connected to you in the last hour"). If none has been seen the step is a **warning**, not "closed": "No peer has connected to you yet. That doesn't prove the port is closed." **No outside service is asked**: no port-check website, no helper server, no peer-based guess; the check works offline and sends nothing. The UPnP / NAT-PMP row stays as its own status (mapped, refused, off). The Listening port row in Settings → Network shows the same passive status. **Settings:** none. **IPC:** `net_check_run`, event `enten:net-check`. **DB:** none. **OS:** same everywhere; Android skips UPnP. **Acceptance:** finishes in < 10 s; every step shows ok / warn / bad with a reason; the diagnosis picks the worst cause and never claims a port is closed from outside; nothing is downloaded; works offline (says "No internet").

#### F95 · Stalled release swap · v1.x · Milestone 07
After `stalledAfterMin` (30) at 0 seeders with no progress, Downloads shows a card offering the **next best release of the same episode** (F25 group order, resolution, codec) that passes the Safety Check, with seeders and size. *Swap* adds it and pauses the stalled one until the new one finishes, then removes the stalled torrent (files of the old one deleted only if incomplete). *Keep waiting* hides the offer for that torrent. **Settings:** `downloads.stalledAfterMin`, `downloads.stalledAction` (offer · auto · off; default offer, D-53). **IPC:** `stalled_list`, `stalled_swap`, `stalled_keep`; event `enten:stalled`. **DB:** none (offers in memory; the swap is two normal torrent rows). **Acceptance:** never offers a different episode, a batch for a single episode, or a release that fails Safety; *auto* only when chosen; a swapped torrent's progress counts once in history.

#### F96 · Peer blocklists · v1.x · Milestone 04b
Add lists (P2P / DAT / gz) from a URL or a file; refresh daily / weekly / manually; see how many ranges are loaded and how many peers were blocked this session. Nothing is fetched until a list is added (no default list ships, D-53). **Settings:** `network.blocklists.{enabled, lists[], refreshDays}`. **IPC:** `blocklist_add / remove / toggle / refresh / stats`; error `BadBlocklist`. **DB:** none; parsed lists cached in `blocklists/<id>.p2p` in the data folder, merged into an interval tree used by the engine's peer filter. **Acceptance:** 200 k ranges load in < 1 s; a blocked peer never completes a handshake; a bad list is refused with the line number; refresh keeps the old list if the download fails.

#### F97 · Tray icon · MVP · Milestone 06c
Tray / menu-bar icon with a native menu: speed and active count, VPN guard state, *Pause all / Resume all*, *When downloads finish*, *Airing today* (3 items), *Open Enten*, *Quit*. Closing the window keeps Enten running (first time: a one-off note). **Settings:** `desktop.tray`, `desktop.closeToTray`, `desktop.trayFirstClose`. **IPC:** `desktop_status`; menu actions call existing commands. **OS:** Windows: left-click opens, right-click menu, pause badge. macOS: template image, any click opens the menu, Dock icon hidden while only the tray is open. Linux: StatusNotifierItem / AppIndicator; without it (stock GNOME) closing quits. Android: no tray; an ongoing download notification with speed, Pause all and Open. **Acceptance:** menu reflects state within 1 s; Quit stops the engine cleanly; the app lock still applies when the window is reopened from the tray (`lockOnMinimize`).

#### F98 · When downloads finish · v1.x · Milestone 06c
Nothing / Sleep / Shut down / Quit Enten once the queue is empty **and** Safety Check and filing are done. A 60 s countdown card (and tray item) with *Cancel* comes first; *Only this time* resets it to Nothing after one run. **Settings:** `desktop.whenDone`, `desktop.whenDoneOnce`. **IPC:** `when_done_set`, `when_done_cancel`; event `enten:when-done`. **OS:** Windows `SetSuspendState` / `shutdown /s /t 0`; macOS `pmset sleepnow` / AppleScript shutdown (asks permission once); Linux logind D-Bus `Suspend` / `PowerOff`; Android: Nothing / Quit only. **Acceptance:** never fires while anything is downloading, scanning or filing; Cancel always wins; seeding stops before sleep or shutdown; the choice shows on Downloads while armed.

#### F99 · OS media controls · v1.x · Milestone 06c (OS session) + 19 (player wiring)
Media keys, headphone buttons and the OS panel control the built-in player: play/pause, next / previous episode, stop. The panel shows title, episode and cover — **incognito sessions and incognito series show "A series you follow" and no cover** (D-53). **Settings:** `player.mediaControls.{enabled, showTitles}`. **IPC:** `media_session_update`; event `enten:media-key`. **OS:** Windows SMTC (`souvlaki` or windows-rs), Linux MPRIS (D-Bus), macOS MPNowPlayingInfoCenter / MPRemoteCommandCenter, Android MediaSession. External players keep their own integration. **Acceptance:** keys work with Enten unfocused; nothing is published when off; titles never leak in incognito.

#### F100 · SOCKS5 proxy · v1.x · Milestone 04b
SOCKS5 (or HTTP for web requests only) for peers, trackers, sources/metadata and DNS, each with its own switch; *If the proxy fails, stop* (default on). Password in the keychain (`enten:proxy`). **Settings:** `network.proxy.{kind, host, port, username, peers, trackers, sources, remoteDns, failClosed}`. **IPC:** `proxy_test`; error `ProxyFailed`. **OS:** same everywhere. **Note:** UDP trackers and uTP can't go through SOCKS5 here, so while peers go through the proxy Enten uses TCP only (said in the hint). **Acceptance:** with fail-closed, killing the proxy stops traffic rather than going direct; the test button reports latency or a plain error; the password never appears in settings.json, logs or backups.

#### F101 · Laptop awareness · v1.x · Milestone 04b
On battery and on metered connections: keep going, slow down (to `throttlePct` % of the normal limits) or pause; back to normal on power. Supersedes `bandwidth.pauseOnMetered` (D-51). **Settings:** `power.{onBattery, onMetered, throttlePct, resumeOnPower}`. **IPC:** `power_status`; event `enten:power`. **OS:** Windows `GetSystemPowerStatus` + `NetworkCostType`; macOS IOKit power sources + `NWPath.isExpensive`; Linux UPower + NetworkManager `Metered`; Android `BatteryManager` + `isActiveNetworkMetered`. **Acceptance:** unplugging applies the rule within 5 s; the Downloads hero says why it's slow or paused; plugging back restores the previous state, not the user's manual pause.

#### F102 · Disk space guard · MVP · Milestone 04b (extends F21)
Always keep `reserveGb` free: a download that would go below waits (state "Waiting for space") with an explanation and *Free up space* (F21 suggestions). Checks room before starting (`preflight`). Keeps the F21 alert (`alertBelowGb`) and *pause when low*. **Settings:** `storage.reserveGb` (**user-configurable, default 15 GB, minimum 5, maximum 500, step 5**; Settings → Downloads → Disk guard → *Always keep free*, D-57), `storage.preflight` (true) + existing `storage.alertBelowGb`, `storage.pauseWhenLow`. **IPC:** `disk_status`; `torrent_add` may return `DiskReserve`; event `enten:disk-guard`. **DB:** none. **OS:** free space per target volume (`statvfs` / `GetDiskFreeSpaceEx`; SAF on Android via `StorageStatsManager`). **Acceptance:** the reserve can be changed in Settings and applies to the next download check without a restart; it is clamped to 5–500 GB; never fills a disk below the reserve; seeding continues; the alert names the drive, the free space and the download that waits.

#### F103 · Seeding rules · MVP · Milestone 04b (extends F82)
F82 already had stop-at ratio / hours and *stop when done*; F103 adds what happens then (**pause** or **remove**, files stay) and a private-tracker exception (keeps seeding regardless). **Settings:** existing `downloads.seedRatio`, `seedHours`, `stopWhenDone` + new `downloads.seedAction`, `downloads.seedPrivate`. **IPC:** none new (engine applies on the stats tick). **DB:** none (`torrents.seed_ratio` / `seed_hours` per torrent already exist in 0006). **Acceptance:** whichever limit comes first ends sharing; *remove* never deletes files; private torrents are detected from the `private` flag.

#### F104 · Import from qBittorrent · v1.x · Milestone 07
Finds qBittorrent's `BT_backup`, lists torrents (seeding / finished / partial / missing files), and imports the chosen ones with their save paths and fast-resume data; files are rechecked in place, **nothing is downloaded again**; finished ones keep seeding; optional match to library series; optional pause in qBittorrent afterwards (via its Web API only if enabled; otherwise asks to close qBittorrent). Offered in Setup → Sources, Settings → Downloads and Import. **Settings:** none. **IPC:** `qb_detect`, `qb_scan`, `qb_import`; event `enten:qb-import`; error `QbNotFound`. **DB:** normal `torrents` rows. **OS:** Windows `%LOCALAPPDATA%\qBittorrent\BT_backup`, macOS `~/Library/Application Support/qBittorrent/BT_backup`, Linux `~/.local/share/qBittorrent/BT_backup` (and the Flatpak path); Android: not offered. **Acceptance:** an imported finished torrent seeds without re-downloading; a partial one resumes at its percentage; duplicates (same infohash) are skipped and listed; missing files are not imported.

#### F105 · Start with the system · MVP · Milestone 06c
Start at sign-in, optionally straight to the tray without a window. Replaces `general.launchAtLogin` (D-51). **Settings:** `desktop.autostart`, `desktop.autostartTray`. **IPC:** `desktop_set_autostart`. **OS:** `tauri-plugin-autostart` (Windows Run key, macOS Login Items, Linux XDG autostart); Android: not offered. **Acceptance:** toggling updates the OS entry immediately; the tray-only start still runs follow rules and the app lock applies when the window opens.

#### F106 · Magnet from clipboard · v1.x · Milestone 06c
Opt-in (off by default, D-53). While Enten is focused or in the tray, a copied `magnet:` link shows a small card: *Add to Enten* / *Not now*. Only text starting with `magnet:` is looked at; nothing is stored or sent; each magnet is offered once. **Settings:** `intake.clipboard`. **IPC:** `clipboard_watch`; event `enten:clipboard-magnet`. **OS:** desktop clipboard plugin; Android: not offered (Android 10+ blocks background clipboard reads). **Acceptance:** off = no clipboard reads at all; adding goes through `torrent_inspect` + Safety Check like any magnet.

#### F107 · Global shortcuts · v1.x · Milestone 06c
`Ctrl+Alt+E` (⌃⌥E on macOS) shows / hides Enten; `Ctrl+Alt+P` pauses / resumes everything. **Confirmed defaults (D-57).** Can be turned off or rebound when they clash. **Settings:** `desktop.shortcuts.{enabled, show, pauseAll}`. **IPC:** `desktop_register_shortcuts`; event `enten:shortcut`. **OS:** `tauri-plugin-global-shortcut`; Wayland may need the portal and ask once; Android: not offered. **Acceptance:** a conflict is reported, not silently ignored; the shortcuts work with the window hidden.

#### F108 · Anime4K in the built-in player · Polished · Milestone 19
Anime4K GLSL shaders (MIT) in libmpv: Off / Fast / Balanced / Quality, off on battery, steps down then off when frames drop, `Ctrl+4` toggles. External players untouched. **Settings:** `player.anime4k.{preset, offOnBattery, offOnDrops, toggleKey}`. **IPC:** `player_anime4k`. **DB:** none. **OS:** desktop GPUs via libmpv `glsl-shaders`; integrated GPUs get Fast at most; Android: Fast only and off on battery; HDR / 4K sources skip it. **Acceptance:** switching presets doesn't restart playback; dropped frames trigger the step-down within 5 s with a toast; the shaders ship with the app (no download).

### 2.18 Docs v1.12 additions (12 Dec 2026): RC-16, single user

Yassett (pt87u): "Remove the profile thing, I don't see it useful when from the beginning Enten is a single main user app." Decisions D-55, D-56, D-57.
- **D-55:** F63 and F91 withdrawn; F90 → Setup → Lock; F92 → lock settings + Devices; one 18+ switch (`security.hide18`) plus the source flag; no `profile_id`, no overlay, no `x-profileScoped`; accessibility, folders, sync and Home are app-wide. Contract: `security-lock.md`.
- **D-56:** F94's port check is passive (inbound peers seen); no outside service.
- **D-57:** `Ctrl+Alt+E` / `Ctrl+Alt+P` confirmed; `storage.reserveGb` is user-configurable (default 15, 5–500); D-50 confirmed.

### 2.19 Docs v1.13 additions (12 Dec 2026): RC-17, Stats road and Recap (F109–F111)

Yassett (t89u): "can we improve this component and make it more dynamic, has a 'hovered item aware decorations', and even more dynamic variants, also, let's add a 'Recap' functionality on this session, that makes a really well animated 'Spotify Wrapped' like animation/thing." Decision D-58. Full contract: `stats-road-recap.md`. Design: `design/rc-17/` (`#/Stats?hover=3`, `?road=path|seasons|stars`, `#/Stats/recap`).

#### F109 · The road so far, alive · v1.x · Milestone 21 · extends F38
Hover, focus or tap a cover: the road fills to it, neighbours lift, the month label is underlined, a chip shows units · hours · score · status, the rest dims, an ink ensō circles the stop. Four layouts in a Segmented: Road (desktop default), Mountain path (phone default), Seasons ribbon, Constellation; draw-on entry, gliding changes, Reduced-motion fallback. **Acceptance:** first tap lights / second opens on touch; Tab + Enter work; incognito never shown. **Settings:** `stats.roadVariant` (auto). **Data:** `stats_road(year, mode)`.

#### F110 · Recap story · v1.x · Milestone 21 · extends F38
Nine full-screen cards per mode and year: intro, hours, top show, top genre, busiest month, longest binge, watcher type, road montage, summary. Tap / ← → / hold / Space / Esc, progress bars (6.5 s per card), Replay, Close. Palette-tinted ink cards, mincho numbers that count up, covers that slide in; Reduced motion = crossfades and static counts. Anime and manga recaps never mix. **Settings:** `stats.recapAutoplay`. **Data:** `stats_recap(year, mode)`, computed from `history` / `units` / `series` / `library_items`; no migration.

#### F111 · Recap share image · Polished · Milestone 21
The summary card rendered on the device as PNG (1080 × 1920 story, 1080 × 1350 post), saved to Pictures, file name shown. No upload, no link, no plot text, no incognito titles. **IPC:** `stats_recap_export`.

### 2.20 Docs v1.14 addition (12 Dec 2026): RC-17.1, blur effects (F112)

Yassett (t91u): "Allow it on Windows and macOS, on small elements with a small radius, around 2–6px. On Linux, keep fade and slide by default, and offer blur as an opt-in setting … A cheap trick that works everywhere: blur a still layer once and animate only its opacity." Decision D-59 (supersedes D-46).

#### F112 · Blur effects · v1.x · small follow-up to Milestone 06 (theme / shell)
- **Setting:** Settings → Appearance, under *Reduce motion*: **Blur effects**, Segmented **Auto · On · Off**, key `theme.blurEffects` (default `auto`). Auto = on for Windows and macOS, off on Linux.
- **Linux:** fade and slide by default. The hint shows the loaded WebKitGTK version from `platform_info`. The copy says blur may be slow on some Linux GPUs; the version never switches blur on by itself.
- **Look:** small elements only, radius 2–6 px (4 px used). A pre-blurred copy of the content fades out over the sharp copy; the radius never animates. Setup step swap and Recap card entrance first.
- **Reduced motion:** no blur.
- **IPC:** `platform_info`. **No migration.**
- **Design:** `#/Settings?g=appearance&os=linux` in RC-17.1.

### 2.21 Docs v1.15 addition (13 Dec 2026): RC-18 (F113–F119)

Yassett (t100u / t101u) approved the RC-18 delta. Screen contract with routes, hooks, copy and IPC: **`library-following.md`**. Decisions D-60 (blur strength) and D-62 (screens, keys, motion).

#### F113 · Blur strength · v1.x · 06 follow-up · XS
- **What:** Small 4 px / Medium 8 px / High 14 px (default High) next to Blur effects; always a pre-blurred still layer, only its opacity animates; High may also soften hero / backdrop art; Linux stays opt-in, reduced motion = no blur.
- **Mode:** both. **Phase:** Phase 1. **Extends:** F112. **Asked:** t101u.
- **Setting:** `theme.blurLevel` small | medium | high (default high). **No migration.** Design `#/Settings?g=appearance&os=windows`.

#### F114 · Library, redesigned · MVP · 08 (with F6) · S
- **What:** hover- and focus-aware cover cards with progress and next-up, Grid / List / Compact, collection and tag chips, layout motion on filter and view changes, arrow-key grid navigation with one tab stop, anime and manga apart.
- **Mode:** both. **Phase:** Phase 1. **Extends:** F6, F39, F71. **Asked:** t100u / t101u.
- **Settings:** `library.view` grid | list | compact (default grid). **IPC:** `library_list` (existing) + chips from F39. Design `#/Library`.

#### F115 · Franchise grouping · MVP · 08 (D-88, `library.md` §6.13-16) · S
- **What:** seasons, films and side stories of one franchise collapse into one card that opens to its parts in order; switch to turn grouping off.
- **Mode:** both. **Phase:** Phase 1. **Extends:** F54, F75. **Asked:** t100u (Anikku #155).
- **Settings:** `library.groupFranchises` (default true). **IPC:** `franchise_groups`. Design `#/Library?franchise=jjk`.

#### F116 · Following, redesigned · MVP · 09–10 (with F5) · S
- **What:** live airing countdowns, a 'new since your last visit' highlight with Mark as seen, Upcoming / Week / Month views, hover and focus previews.
- **Mode:** both. **Phase:** Phase 1. **Extends:** F5, F28. **Asked:** t101u.
- **Settings:** `following.view` upcoming | week | month (default upcoming), `following.lastSeen` { anime, manga } ISO time or null. **IPC:** `following_overview`. Design `#/Following?fresh=1`.

#### F117 · Kaomoji empty states · MVP · 06 (shell kit) + each screen · XS
- **What:** one face and one plain line per empty place and per mode (empty collection, nothing followed, no downloads, no search results, empty journal, empty tag, filters with no match, empty history, no music, no people); the face is aria-hidden, the line is the accessible text.
- **Mode:** both. **Phase:** Phase 1. **Asked:** t97u (Mihon-style).
- **Where:** Library, Collections, Tags, Following, Downloads, Search, History, Journal, Music, People, notifications. Design `#/Following?empty=1`, `#/Downloads?empty=1`.

#### F118 · Sidebar sub-menus · MVP · 06 (shell) · XS
- **What:** a chevron on Library (All, Collections, Tags, History, Journal) and Stats (Road, Recap) opens inline sub-items on the expanded sidebar; the collapsed rail flyout carries the same links; open state remembered; arrow keys, aria-expanded / aria-controls, 44 px targets; phones get a strip.
- **Mode:** desktop (strip on phones). **Phase:** Phase 1. **Asked:** t95u §4 / t96u.
- **State:** device UI (`enten.ui.sidebarGroups`), not `settings.json`. Design: any page; `?sidebar=collapsed` for the flyout.

#### F119 · Follow a studio or author · v1.x · 09 (alerts) + 15 · S
- **What:** entry point on Following (studios for anime, authors / artists for manga), new-work alerts through F10 notifications; never downloads by itself; the unified People page is F133.
- **Mode:** both. **Phase:** Phase 1. **Extends:** F48, F55. **Asked:** t100u (Kotatsu #1314).
- **Data:** `people_follows` table (next migration). **IPC:** `people_follows`, `people_follow_set`. Network: AniList (already in the ledger), on the F48 schedule. Design `#/Following?people=1`.

### 2.22 Docs v1.15 addition (13 Dec 2026): the approved backlog (F120–F148)

Approved by Yassett from t95u to t100u; ordered by `ROADMAP-PHASES.md` §7 (D-63). Phase 7 (F146–F148) waits until almost everything else is done. Settings keys are proposed names; each lands in `settings.schema.json` with its phase (every new key needs a typed Rust field because `settings.rs` is `deny_unknown_fields`). Any table goes in the next new migration (never edit 0001–0006).

#### F120 · Watch or read while downloading · v1.x · 19 (player) + 10 (reader) · M
- **What:** librqbit streaming (`api_stream`, Range + seek), first and last pieces first, the file in order; magic bytes and archive contents checked before the first frame or page; MKV, faststart MP4, image folders and most CBZ first, CBR / PDF / non-faststart MP4 partly.
- **Built (29 Dec 2026): the video half**, for Windows (D-97, `player.md` §3). Without a web address: libmpv asks Enten for the bytes. **The reading half** came with M10 (31 Dec 2026, `reader.md` §9), for CBZ, ZIP and folders of images.
- **Mode:** both. **Phase:** Phase 2. **Extends:** F37, F8, F82. **Asked:** t95u §1 (moved out of Later).
- **Proposed keys:** `player.streamWhileDownloading` (default true), `reader.readWhileDownloading` (default true). **Needs:** F121 checks 1–2 before the first frame / page; piece priority via librqbit's stream API; the MVP external player gets a localhost URL only when the user enables it. **Risk:** CBR / PDF / non-faststart MP4 need the whole file.

#### F121 · Malware hardening · MVP · 05 follow-up (05b) · M
- **Built on 31 Dec 2026.** [`safety-more.md`](safety-more.md) is the contract and wins over this entry.
- **What:** the nine additions: magic bytes vs extension, archive listing (block executables, scripts, .lnk, nested archives), longer blocklist + RTL / trailing-dot tricks, never the OS default handler, file list with type badges before download, Windows Mark-of-the-Web, antivirus pass on by default when a scanner is present, local hash reputation, warn on password-protected archives.
- **Mode:** both. **Phase:** Phase 2. **Extends:** F31. **Asked:** t95u §6.
- **Proposed keys:** `safety.markOfTheWeb` (default true, Windows), `safety.hashList` (default true), `safety.scanEnabled` stays default true and now applies on every desktop OS where a scanner is found. **Data:** `safety_hashes` table (sha256, reason, first_seen). See D-64 and `safety.md` §v1.15.

#### F122 · File formats · v1.x · 10 + 19 · S
- **What:** play everything libmpv / FFmpeg plays (MKV, MP4, WebM, AVI, M2TS, MOV; HEVC, AV1, AC3 / DTS / TrueHD; ASS with fonts, SRT, VTT, PGS, VobSub); read CBZ, CBT, CB7, image folders, CBR (licence-safe crate), PDF (pdfium), EPUB (F127); JXL / AVIF / WebP decoded in Rust.
- **Mode:** both. **Phase:** Phase 2. **Extends:** F8, F37. **Asked:** t96u §2.
- **Licences:** libmpv / FFmpeg LGPL builds only (risk 7); CBR via a licence-clean RAR reader or *not supported* with a plain message; pdfium is BSD-style.

#### F123 · Player extras · Polished · 19 · M
- **What:** hold for 2× (release to go back), per-series default speed, frame step, A-B loop, audio / subtitle delay, PiP mini player, HDR tone mapping, chapter list, Discord Rich Presence (opt-in, off), plus F42–F45 as specified.
- **Mode:** anime. **Phase:** Phase 2. **Extends:** F37, F42–F45. **Asked:** t96u §4, t100u (Anikku #192).
- **Proposed keys:** `player.holdSpeed` (default 2), `player.discordPresence` (default false). Per-series speed in `series_prefs`.

#### F124 · External players · MVP · 08 (with F20) · S
- **What:** user-picked executable per player, an arguments template, per-series 'Open with', PotPlayer (launch + /seek resume), mpv / VLC / MPC-HC / IINA progress as in F20; only verified media that left quarantine; direct spawn, never the OS file association.
- **Mode:** anime. **Phase:** Phase 2. **Extends:** F20. **Asked:** t96u §3.
- **Proposed keys:** `player.external` { kind: mpv | vlc | mpc-hc | potplayer | iina | custom, path, args (template with `{file}` `{start}` `{title}`) }, per-series override in `series_prefs`. Never `ShellExecute` / `open` / `xdg-open` on media (F121 rule 4).

#### F125 · Reader auto-scroll and auto page turn · v1.x · Arc 13 (reader) · S
- **What:** long strip scrolls at a chosen speed; paged mode turns every N seconds; pause on touch / key, speed per series.
- **Mode:** manga. **Phase:** Phase 2. **Extends:** F8. **Asked:** t100u (Mihon #10).
- **Built** (31 Dec 2026, `reader.md` §9): `reader.autoScrollSpeed`, `reader.autoTurnSeconds`, both also for one series.

#### F126 · Skip duplicate chapters · v1.x · 10 · S
- **What:** when two groups release the same chapter, keep the preferred group and hide the rest in reading order; the choice is per series.
- **Built** (31 Dec 2026, `reader.md` §9).
- **Mode:** manga. **Phase:** Phase 2. **Extends:** F8, F25. **Asked:** t100u (Mihon #451, Komikku #714).

#### F127 · Light novels (EPUB) · v1.x · 10b · M
- **What:** EPUB reader inside manga mode (kind 'novel'): paginated or scroll, font, size, line height, margins, sepia / dark, progress by location, F20 progress and tracker sync as volumes / chapters.
- **Mode:** manga. **Phase:** Phase 2. **Extends:** F8, F122. **Asked:** t98u (moved out of Later).
- **Built 31 Dec 2026:** [`novel.md`](novel.md) wins where it differs: volumes and chapters instead of a kind `novel`, and Enten draws the text itself instead of a frame.

#### F128 · Custom covers · v1.x · 08 · XS
- **What:** pick a local image or a frame / page as a series cover; stored in app data, kept in backups, never uploaded.
- **Mode:** both. **Phase:** Phase 2. **Extends:** F6. **Asked:** t98u (moved out of Later; Kotatsu #418).

#### F129 · Home blocks · v1.x · 07 follow-up · M
- **What:** hero carousel on a pre-blurred backdrop (F113 High), airing-today countdown strip, continue row with 'x min left', seasonal widget, 'this day last year' from the journal, time-of-day greeting, subtle ink ambient, now-playing music strip, milestones; all optional blocks.
- **Mode:** both. **Phase:** Phase 3. **Extends:** F32, F68. **Asked:** t96u §5, t97u.
- Builds on F32 / F68 blocks; each new block is a block type, hidden by default except greeting and continue.

#### F130 · Music, redesigned, with a global strip · Polished · Arc 11 (with F80 / F81) · M
- **What:** Music page with a now-playing hero, season carousel and theme cards with the episode clip frame, per-season playlists, 'now playing in this episode' chip in the player; a global mini strip that keeps playing across every screen (and survives mode switches).
- **Mode:** anime. **Phase:** Phase 3. **Extends:** F80, F81. **Asked:** t95u §3, t97u.
- The strip lives in the shell (both modes), plays only local files or user-allowed AnimeThemes previews (F80 rules), and pauses when the player opens.

#### F131 · Journal screen · Polished · Arc 11 (with F52, moved earlier) · S
- **What:** the home for F52: timeline by day per mode, rating spread, notes per episode / chapter, FTS5 search, filters (series, rating, date, has review, synced), Markdown / JSON export, 'on this day' memories; review sync is F138.
- **Mode:** both. **Phase:** Phase 3. **Extends:** F52. **Asked:** t95u §2.

#### F132 · Themed collections · v1.x · 22 · S
- **What:** ready-made and rule-based collections (season, mood, studio, 'finished this year', 'short to finish'), plus tracker categories as collections (F140).
- **Mode:** both. **Phase:** Phase 3. **Extends:** F39. **Asked:** t95u / t99u.

#### F133 · People page · Polished · Arc 11 · M
- **What:** one template with role tabs (Studio, Author / Artist, Director, Voice actor, Composer), filtered by mode; follow from here (F119); F55 sheets link to it.
- **Mode:** both. **Phase:** Phase 3. **Extends:** F55, F119. **Asked:** t95u §5.

#### F134 · Discover · Polished · Arc 11 · M
- **What:** browse by season, genre, studio / magazine and mood from cached AniList data; add to plan in one tap; anime and manga apart.
- **Mode:** both. **Phase:** Phase 4. **Extends:** F28, F57, F67. **Asked:** t95u.

#### F135 · Blended suggestions · Polished · Arc 11 (after F57) · S
- **What:** mixes local signals (F57), AniList recommendations and your scores into one 'For you' list with the reason shown on each card.
- **Mode:** both. **Phase:** Phase 4. **Extends:** F57. **Asked:** t95u.

#### F136 · News feeds (RSS) · Polished · 15 · S
- **What:** user-added RSS / Atom feeds (none bundled), per mode, read inside Enten, links open in the browser; off until a feed is added.
- **Mode:** both. **Phase:** Phase 4. **Asked:** t95u.
- **Network:** only the feeds the user adds (ledger row added in §3).

#### F137 · Community reviews · Polished · Arc 11 · S
- **What:** read AniList / MAL reviews for a series on demand (opt-in, cached), spoilers hidden by F46; nothing posted.
- **Mode:** both. **Phase:** Phase 4. **Extends:** F46. **Asked:** t95u.
- **Network:** AniList / MAL review endpoints on demand, cached 7 d (ledger).

#### F138 · Review and notes sync · Polished · 12 follow-up · S
- **What:** Journal reviews and notes to AniList notes / MAL comments and back, conflicts asked like F15.
- **Mode:** both. **Phase:** Phase 5. **Extends:** F15, F131. **Asked:** t95u.

#### F139 · MAL tags, priority and comments · v1.x · 12 follow-up · S
- **What:** read and write MAL list tags, priority and comments; shown on the series and in filters.
- **Mode:** both. **Phase:** Phase 5. **Extends:** F15. **Asked:** t95u.

#### F140 · Tracker categories → collections · v1.x · 12 + 22 · S
- **What:** AniList custom lists and MAL tags appear as collections (badge 'AniList' / 'MAL'); edits sync back where the API allows.
- **Mode:** both. **Phase:** Phase 5. **Extends:** F15, F39. **Asked:** t100u (Aniyomi #381).

#### F141 · Tracker episode offset · v1.x · 12 · XS
- **What:** per series: tracker unit = local unit + offset (split cours, renumbered seasons); applied on read and write.
- **Mode:** both. **Phase:** Phase 5. **Extends:** F15. **Asked:** t100u (Aniyomi #42).

#### F142 · Kitsu list import · v1.x · 12 (with F35) · XS
- **What:** import a Kitsu library in Setup or Settings like F35 (AniList / MAL).
- **Mode:** both. **Phase:** Phase 5. **Extends:** F35. **Asked:** t99u (moved out of Later).

#### F143 · Kotatsu / Komikku import + CSV export · v1.x · 12 (with F34) · S
- **What:** read Kotatsu and Komikku backups (library, categories, history, trackers) into Enten; export the library as CSV.
- **Mode:** manga (CSV both). **Phase:** Phase 5. **Extends:** F34, F35. **Asked:** t100u (Kotatsu #301, Komikku #1406, Mihon #43).

#### F144 · LAN sync PC ↔ Android · v1.x · 20 follow-up · M
- **What:** pair once over the F41 LAN channel; library, progress, history, journal and settings sync both ways on the same network; no cloud.
- **Mode:** both. **Phase:** Phase 5. **Extends:** F41. **Asked:** t100u (Kotatsu #545, Komikku #1884).
- **Network:** LAN only (F41 Noise channel), no relay.

#### F145 · Japanese reading aids · Polished · Arc 13 · M
- **What:** tap a speech bubble: on-device OCR of Japanese text, furigana / romaji and a dictionary lookup; no upload; models downloaded on request.
- **Mode:** manga. **Phase:** Phase 6. **Extends:** F8, F49. **Asked:** t100u (Kotatsu #1416).
- **Models:** downloaded on request (manga-ocr class models), run locally; never uploads an image.

#### F146 · Cast to a TV · Polished · 19 follow-up (last) · M
- **What:** DLNA / UPnP and Chromecast on the local network, verified media only, progress tracked like F20.
- **Mode:** anime. **Phase:** Phase 7. **Extends:** F37. **Asked:** t100u (Aniyomi #78, #162).
- **Network:** LAN discovery (SSDP / mDNS) only while the cast picker is open.

#### F147 · Volume boost · Polished · 19 follow-up (last) · XS
- **What:** player volume above 100 % (up to 200 %) with a limiter so it doesn't clip.
- **Mode:** anime. **Phase:** Phase 7. **Extends:** F37. **Asked:** t100u.

#### F148 · Small accessibility touches · Polished · 16 follow-up (last) · S
- **What:** subtitle size / outline presets, larger player controls, novel font and spacing presets, captions on by default when the audio language isn't yours, screen-reader labels in the player and reader.
- **Mode:** both. **Phase:** Phase 7. **Extends:** F36. **Asked:** t100u.

### 2.23 Docs v1.16 addition (13 Dec 2026): RC-19 (F149–F174)

Asked t102u–t108u, approved pt108u. Screen contract: **`rc19-screens.md`**; protocols: **`watch-party.md`**, **`people.md`**, **`favorites.md`**; tables: **`schema-v10-rc19-draft.sql`** (migration 0007). Every key below is in `settings.schema.json` with its Rust field. Phase placement: `ROADMAP-PHASES.md` §8 (D-65).

#### F149 · People pages · MVP · Phase 1 (M08; follow and alerts in M09) · M
- **What:** studio, director / staff, author / artist, character and voice-actor profiles with works, Coming next, worked with, voiced by; Follow + new-work alerts per person; reached from series credits, Following, search, Stats makers and #/People.
- **Mode:** per mode (anime: studios, staff, characters, VAs; manga: authors / artists, characters). **Phase:** Phase 3. **Extends:** F119, F133, F55. **Asked:** t102u.

#### F150 · Journal, filled · v1.x · Phase 3 (with F131) · S
- **What:** timeline by month and a Ratings view, totals (entries, average, time, finished), tags, spoiler-hidden entries that reveal on tap, New entry; Preview the empty state toggle.
- **Mode:** per mode. **Phase:** Phase 3. **Extends:** F52, F131. **Asked:** t102u.

#### F151 · Watch Party end to end · Polished · Phase 3 · M
- **What:** create (same network or internet), invite code + link, join, host controls (pause for everyone, sync all to me, pass host, end), drift sync with per-member state, chat and reactions, missing-episode handling; Settings → Watch Party and a setup step.
- **Mode:** anime only. **Phase:** Phase 3. **Extends:** F47, F41. **Asked:** t103u.

#### F152 · Unified player · v1.x · Phase 2 (with F120–F124) · L
- **What:** one player for every agreed feature: watch while downloading with the safety gate and chip, skip intro / credits, next-up, subtitle tools, capture, spoiler shield, Anime4K, party, cast, volume boost, external players, info / formats, mini-player, heart.
- **Mode:** anime. **Phase:** Phase 2. **Extends:** F37, F42–F47, F108, F120–F124, F146, F147. **Asked:** t104u.

#### F153 · Reader parity + light novels · v1.x · Phase 2 (with F125, F127) · M
- **What:** page spreads Auto / Single / Double, reading-time estimate learned from your pace, heart, Continue at page; light-novel reader with text size, Paper / Sepia / Night and bookmarks.
- **Built** (31 Dec 2026, `reader.md`): all but the light novels.
- **Mode:** manga. **Phase:** Phase 2. **Extends:** F8, F49, F125, F127. **Asked:** t104u.

#### F154 · Design switcher · MVP · Phase 1 (M08 / M09–10) · S
- **What:** Original / RC-18 / New on Following, remembered. *The Library had it until 26 Dec 2026; it is one design now (D-79).*
- **Mode:** both. **Phase:** Phase 1. **Extends:** F114, F116. **Asked:** t105u.

#### F155 · Library, New design · MVP · Phase 1 (M08) · M
- **What:** the one design of the Library (D-79, D-80, D-82): a hero with the series you left off at, or the hovered or focused one, tabs, seven filter pills, shelves of your own, sort incl. Recently aired, *Pick for me*, *A look inside*, layout and card controls.
- **Mode:** per mode. **Phase:** Phase 1. **Extends:** F114, F115. **Asked:** t105u.

#### F156 · Following, New design · MVP · Phase 1 (M09–10) · M
- **What:** a live countdown stage, new since your last visit, This week, in ink (a brush line to now, day focus, hover / focus previews), a list, and the people you follow.
- **Mode:** per mode. **Phase:** Phase 1. **Extends:** F116, F119. **Asked:** t105u.

#### F157 · Favorites · series: MVP, Phase 1 (M08) · the rest: v1.x, Phase 3 · M
- **What:** one heart for series, characters, studios, staff, authors and music themes; #/Favorites with tabs per mode (Music only in anime); Library filter and shelf; favourites are never auto-deleted.
- **Mode:** per mode. **Phase:** Phase 3. **Extends:** F80, F81, storage.favourites. **Asked:** t106u.

#### F158 · Favourites sync · v1.x · Phase 5 (with F138–F141) · S
- **What:** two-way with AniList, pull-only option; MAL has no studio favourites (those stay local); union on conflict, a remote removal is always asked.
- **Mode:** both. **Phase:** Phase 5. **Extends:** F11, F157. **Asked:** t106u.

#### F159 · Setup: two more steps · MVP · Phase 1 (M06b) · S
- **What:** Watching & safety (stream while downloading, streaming safety, antivirus, parties, who can join) and Your screens (blur, layout, card style, Following view, favourites sync); Continue keeps the defaults.
- **Mode:** both. **Phase:** Phase 1. **Extends:** F12, F92. **Asked:** t105u.

#### F160 · Home Continue row with frames · MVP · Phase 1 (M08) · S
- **What:** a frame from the exact stop point; one click resumes there.
- **Mode:** per mode. **Phase:** Phase 1. **Extends:** F32. **Asked:** t107u.

#### F161 · Tonight pick · MVP · Phase 1 (M08) · S
- **What:** one suggestion that fits 30 min, 1–2 h or a long night, from what you already have.
- **Mode:** per mode. **Phase:** Phase 3. **Extends:** F129. **Asked:** t107u.

#### F162 · Previously… card · MVP · Phase 1 (M08) · S
- **What:** a spoiler-safe catch-up when you have been away from a series for a while.
- **Mode:** per mode. **Phase:** Phase 3. **Extends:** F27, F46. **Asked:** t107u.

#### F163 · Mark watched / read up to here · MVP · Phase 1 (M08) · XS
- **What:** one tap marks every earlier episode or chapter, with undo.
- **Mode:** per mode. **Phase:** Phase 1. **Extends:** F7. **Asked:** t107u.

#### F164 · Release comparison · MVP · Phase 1 (M08) · S
- **What:** side by side: group, quality, size, codecs, subs, seeders, trust.
- **Mode:** both. **Phase:** Phase 3. **Extends:** F20, F30. **Asked:** t107u.

#### F165 · Video mini-player · v1.x · Phase 2 (with F152) · S
- **What:** keeps playing in a draggable corner while you browse; opens back into the player.
- **Mode:** anime. **Phase:** Phase 2. **Extends:** F37. **Asked:** t107u.

#### F166 · Downloads: ready-at, watchable, grouping, auto-priority · MVP · Phase 1 (M07; *watchable now* with F120) · S
- **What:** Ready to watch at <time>, watchable now (enough pieces + checks passed), group by series, boost what's next.
- **Built:** all of it; *watchable now* came with F120 (D-97).
- **Mode:** per mode. **Phase:** Phase 1. **Extends:** F3, F82. **Asked:** t107u.

#### F167 · Library quick edit, badge, aired sort · MVP · Phase 1 (M08) · S
- **What:** status, score, heart and remove (with undo) on hover / focus; unwatched / unread badge; Recently aired sort. *E* or the pencil opens the editor: own title, tags, episodes watched, dates (D-79).
- **Mode:** per mode. **Phase:** Phase 1. **Extends:** F114. **Asked:** t107u.

#### F168 · Search: recent + your library first · MVP · Phase 1 (M07) · XS
- **What:** recent searches per mode; matches already in your library rank first.
- **Mode:** per mode. **Phase:** Phase 1. **Extends:** F21. **Asked:** t107u.

#### F169 · In-app inbox · MVP · Phase 1 (M06) · S
- **What:** per mode, unread state, ready / new work / party / sync / safety items behind the bell, 30-day retention.
- **Mode:** per mode. **Phase:** Phase 1. **Extends:** F10, F48. **Asked:** t107u.

#### F170 · Undo toast · MVP · Phase 1 (M06) · XS
- **What:** after every delete or remove: 5 / 8 / 15 s.
- **Mode:** both. **Phase:** Phase 1. **Asked:** t107u.

#### F171 · Drop anywhere · MVP · Phase 1 (M07) · XS
- **What:** .torrent or magnet dropped anywhere on the window opens the add sheet.
- **Mode:** both. **Phase:** Phase 1. **Extends:** F3. **Asked:** t107u.

#### F172 · Library card styles · MVP · Phase 1 (M08) · S
- **What:** Poster, Obi, Spine, Ticket, Catalogue, Upright, and moving: Enso, Print, Depth, Foil, Waterline, Tide, Book (3D). Each works with Grid / List / Compact; size and what a card shows; per mode. *Cards* on the Library shows each with one of your own series (D-79, D-80).
- **Mode:** per mode. **Phase:** Phase 3. **Extends:** F114. **Asked:** t108u.

#### F173 · Settings search · MVP · Phase 1 (M06) · S
- **What:** names, descriptions and synonyms (dark → OLED, sleep → When downloads finish), keyboard, jumps to the group and highlights the row.
- **Mode:** both. **Phase:** Phase 1. **Asked:** t108u.

#### F174 · Settings for every RC-18 and RC-19 feature · MVP · Phase 1 (M06) · S
- **What:** new groups: Library & Following, Streaming & player, Watch Party, People & favourites, Everyday; all indexed by search.
- **Mode:** both. **Phase:** Phase 1. **Extends:** F113–F173. **Asked:** t108u.

## 3. Network ledger (everything optional that leaves the device)

All **off by default** unless noted; each is listed in Settings → Security & privacy → "Network services" with a switch and the exact data sent. This table also extends `SPEC-technical.md` §17.6.

| Service | Feature | What is sent | Default | Limits / terms (verified 2 Dec 2026 unless noted) |
|---|---|---|---|---|
| `graphql.anilist.co` | F2, F12, F28, F35, F48, F53–F55, F57; F52 (account) | ids, titles, list queries; no account unless connected | On (metadata) | 90 req/min nominal, docs currently warn of **30/min** while degraded; 429 + `Retry-After`. Terms: free for non-commercial use; **no use as backup/storage, no mass collection, no use in competing tracker services**; naming rules ("for AniList", never "AniList" alone) |
| user-added RSS / Atom feeds | F136 | a GET per feed the user added | Off (no feed bundled) | user's choice; ETag / Last-Modified, ≤ 1 req/min per feed (v1.15) |
| AniList / MAL reviews | F137 | the series id | Off (on demand) | cached 7 d; read only (v1.15) |
| Watch Party relay / STUN (user's choice: public or custom) | F151 | SDP offers / answers + ICE candidates inside a Noise handshake; relayed packets are end-to-end encrypted | Off until the first internet party (asks once) | no media, titles or paths (v1.16, D-68) |
| AniList favourites / people | F149 / F158 | person ids, favourite toggles | On only when AniList is connected | on the F48 schedule; cached 30 d (v1.16) |
| `api.animethemes.moe` | F80 | AniList id only (theme titles, artists, episode ranges; never media) | Off (opt-in, `music.animethemes`) | ≤ 1 req/s client-side, 7-day cache with ETag; public API, no key (verify limits before v1.0) |
| `api.aniskip.com` | F42 | MAL id, episode number, episode length, IP | Off (`player.skip.aniskip`) | Community service, no published limit or SLA; client ≤ 1 req/s, caches 30 d / 7 d |
| `api.trace.moe` | F56 | the image (downscaled, metadata stripped), IP | Off (confirm every upload) | Free: **100 searches/24 h per IP, 1 concurrent**, 100 req/min; 402/429/503 semantics as in F56; Patreon tiers raise it. Quota via `GET /me` |
| SauceNAO | F56 manga | the image, the user's API key | Off, experimental | Free key reportedly ~100–150/day plus short-term limits (third-party reports, **unverified**) |
| ntfy server (ntfy.sh or self-hosted) | F10 push | a short message; titles only if enabled | Off | ntfy.sh: 250 msg/day per visitor, 60-burst then 1/5 s, 4 KB; topic is the password |
| iroh relay | F47 | encrypted traffic; relay sees IPs, timing, volume | `ask` | n0 public relays: hobby only, **no SLA, rate-limited**; self-host `iroh-relay` (MIT/Apache-2.0) |
| YouTube-nocookie / Dailymotion | F28 trailers | the player request, after a click | Click-to-load | Provider terms apply to the embed |
| Upstream release page (model files) | F49 upscaling | an HTTPS download, sha256 pinned | Off (opt-in) | MIT licences; or bundle the smallest model and skip the call |
| User-added community-list URLs | F27, F53 | a GET | Off (user adds) | Signed lists, same trust model as repos |
| User's remote engine | F62 | magnets, file selections, credentials in the keychain | Off | The user's own qBittorrent/Transmission/daemon |
| Tracker APIs | F35, F39 (custom lists), F52 | list/notes fields for connected accounts | Off until connected | Per tracker terms; AniList rules above |
| Sites declared by a user-installed DDL / WASM source | F64, F65 | search terms and page requests to the source's declared `permissions.hosts` only | Off (nothing installed by default) | Per site; Enten's limiter ≤ 1 req/s per host; undeclared hosts blocked and logged (F14) |
| File hosts via user-installed resolvers | F66 | the link being resolved, then the file download; optional API key | Off (only `direct` is built in) | Per host (e.g. Mega transfer quota); resumable where the host allows |
| `releases.moe` (SeaDex, PocketBase API) | F73 | the AniList id of a series being viewed or evaluated; IP | **Off** (opt-in, decided 3 Dec 2026), own switch (no account) | Community-run, Cloudflare-fronted, **no published rate limit or SLA**: one request per series per 7 days, descriptive User-Agent, never bulk-mirrored; read-only, no auth (checked 3 Dec 2026) |
| User-added community lists (filler, chronology) | F75, F76 | a GET of the list URL | Off (user adds) | Signed JSON (`filler-list.v1`), refreshed ≤ daily; Enten bundles and scrapes nothing |
| AniList season / relations / statistics queries | F74, F75, F77, F78 | season + year, media ids, the viewer's stats (when connected) | On with metadata; stats only when connected | Same AniList limits and terms as above; season chart cached 6 h, stats 24 h |
| MyAnimeList v2 / Kitsu stats | F78 | OAuth token, `GET /users/@me?fields=anime_statistics` and list pages; Kitsu stats records | Off until connected | Per tracker terms; cached 24 h; Kitsu read-only |
| Saved-search checks | F70 | the saved query, to the user's enabled sources | Off per search (bell) | Same poll and limits as F5 |
| User-added peer blocklist URLs | F96 | a GET of the list URL on add and on refresh | Off (user adds; no default list) | Whatever the list host allows; refresh ≤ daily |
| User's SOCKS5 / HTTP proxy | F100 | the traffic chosen in the proxy switches | Off | The user's own provider |

## 4. Settings keys and schema

All keys are in `settings.schema.json` (new top-level objects: `accessibility`, `intake`, `prefetch`, `spoilers`, `calendar`, `imageSearch`, `recommendations`, `journal`, `party`, `remote`, `filing`, `stats`, `sourceAudit`, `catchup`; extended objects: `player`, `reader`, `notifications`, `bandwidth`). The schema is strict for authoring (an unknown key is an error), but the Rust loader is lenient (rule 7): keys for features that have not shipped are **ignored** by older builds. New tables and columns are drafted in `schema-v4-polished-draft.sql`; real migrations are cut when each feature is scheduled, in roadmap order, and each new per-user table already carries `profile_id` so F63 does not rewrite them.

## 5. Risks and open decisions

1. ~~F63 is the most invasive~~ Withdrawn in v1.12 (D-55): there is no per-user query layer to schedule.
2. **AniList dependence and limits:** the API is currently degraded to 30 req/min and its terms forbid mass collection and storage use. F48, F54, F55 and F57 all lean on it; they are batched, cached and on-demand, but a worse limit would slow them. A fallback metadata source is not in the spec.
3. **No authoritative anime→manga chapter mapping exists** (F53). Without a community list, users supply it themselves.
4. **F55 character images:** `AGENTS.md` rule 10 forbids copyrighted character art in the UI. Initials plus silhouette is the default; loading AniList portraits needs an explicit decision from Yassett.
5. **F56 manga half is unproven** (SauceNAO coverage and limits unverified). Anime half (trace.moe) is verified.
6. **F47 depends on third-party relay infrastructure** unless the user runs one; ship desktop-only, default `ask`.
7. **F37 libmpv and FFmpeg licensing** (LGPL build only) gates F42–F47. F45 also needs an LGPL FFmpeg sidecar.
8. **F49 upscaling** depends on Vulkan and model downloads; keep it optional and benchmarked.
9. **F62 is large** (two remote APIs, path mapping, partial files); ship qBittorrent first.
10. **Prototype is RC-19** (v1.16; F149–F174 on top of RC-18, with a Design switcher that still shows the RC-10 and RC-18 Library / Following). F120–F148 items that RC-19 drew (player, reader, People, Journal, casting, volume boost) are screens only; their phases are unchanged.
11. **Naming:** "Polished 1.0" and "v1.x" are phase labels; confirm the real version numbers before the first public build.
12. **F65 sandbox cost and risk:** the wasmtime host is the largest new item of Arc 4 (spike first: binary size per OS, iOS needs the Pulley interpreter). QuickJS was withdrawn on 6 Dec 2026. Sites that need logins, captchas or Cloudflare stay unsupported by design. Legal posture rests on shipping zero sources and never hosting a catalogue.
13. **F64 file hosts:** host links expire and quotas vary; transfers store the page link and re-resolve on resume, never the tokenised URL.
14. **F73 depends on a community service** with no SLA or published limits; if `releases.moe` is down or blocks the client, badges simply disappear (cache keeps the last answer for 7 days). Decided 3 Dec 2026: off by default, opt-in.
15. **F76 has no clean public data source.** Filler guides are websites without an API and with their own terms; Enten will not scrape or bundle them. Coverage depends on community lists people choose to maintain, or on the user's own marks.
16. **F120 streaming** depends on librqbit's stream API and on the F121 checks; formats that need the whole file (CBR, PDF, non-faststart MP4) wait for completion.
17. **F145 OCR** needs model downloads of tens to hundreds of MB; optional and benchmarked like F49.
18. **F146 casting** needs per-device format support (Chromecast lacks MKV / ASS); transcoding is out, so some files can't be cast. Last on purpose (t100u).
16. **F75 chronological order is not in AniList.** Release order is reliable; chronological order needs a community list or the user's drag order.
17. **F78 tracker stats differ by design** (MAL counts days from episode length, AniList from minutes, Kitsu from its own time); Merged recomputes from entries and labels any tracker-reported totals as theirs.
18. **Prototype is RC-07** for F73–F79, Stats, Calendar and the Series page; RC-06 for everything else it did not change.
