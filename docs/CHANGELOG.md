# Changelog — Enten docs

## v1.72 · 1 Jan 2027 — The rest of the app audit: a page at rest costs about half

**Why:** Yassett asked to fix the remaining findings of `audits/APP-AUDIT-2027-01-01-1109.md`. Each finding there has its Status line with the numbers.

- **One beat for everything that moves by itself** (IDLE-1, ANIM-1 to ANIM-5): 30 steps a second whatever the screen, all in the same frames (`src/utils/functions/calmBeat.ts`). The koi, the drift behind the page, the crest of the sidebar and its picture, the canvases of dots and the pond are on it. Nothing loops in the browser at rest any more: the browser draws every frame for as long as a loop of its own runs, also while that loop holds still. At rest, at 120 Hz: Settings 42 % of a core to 24 %, Home 73 % to 39 %, History 126 % to 51 %, a Library of 1,220 series 104 % to 53 %.
- **To see:** at 60 Hz the swimming koi and the small things on the crest move 30 times a second, not 60. A koi that jumps, the cursor over the hero and the pointer over the pond get every frame, as before.
- **The page rests under the privacy curtain, and under a lock screen that nobody touches for a minute** (WIN-2, ANIM-4): under 1 % of a core. Never on the Watch page.
- **Reduced motion switched on while Enten runs applies at once** (MOTION-1). What a page holds in its state is lost at that moment.
- **The pond has a frame rate:** the option `fps` of the LISS component `asciiEnten`. Without it the component does what it did.
- **Without a network the sources are not asked** (NET-1, Windows), so none is written down as failing.
- **The tray speaks Spanish too** (TRAY-1): `src-tauri/src/desktop/words.rs`, and the notification of the first close to the tray.
- **The numbers of the downloads** (STATS-1): the peers that connected are counted one second in ten, and while nobody sees the page the numbers are worked out every fifth second. Not done: the numbers per file for the open details only, which needs a new command.
- **Not done:** LIB-3 (several jobs of the library at once, not one job running wide; to run them one after the other is a choice for the owner) and a window over the list of the Library (LIB-2; at rest the list no longer costs anything).
- **Nothing added to the contract:** no command, no event, no setting, no migration.
- **Checked:** `tsc --noEmit` and Biome, clean. On a copy of the Rust tree: `cargo fmt --check` and `cargo clippy --all-targets -- -D warnings`, clean; `cargo test --lib`, 1087 passed, 1 failed, 22 ignored. The one that fails is `settings::tests::every_palette_of_the_schema_can_be_saved`, and it failed before this change too: the schema has the 19 palettes of v1.68 and the code still has 24. No test was added.
## v1.71 · 1 Jan 2027 — Calendar: no tabs on its pages

- The tabs of v1.67 under the title are gone: the sidebar leads to the planner, the chart and the recap (D-126).
- Changed: `reference/trackers-rules.md` §9, `DECISIONS.md`, `STATUS.md`.

## v1.70 · 1 Jan 2027 — The file check and the pictures of the episodes run again

**Why:** the first lines of the new `logs/enten.log` said `the files were not looked at … (os error 267)`, and Yassett asked to fix it.

- **The cause:** `images/frames` has two owners. The picture an episode was left at (F160, `player/frames.rs`) is a file `<unit>.jpg` in it; the pictures out of the videos (D-93, `library/frames.rs`) are folders `<file>-<size>-<mtime>`. The tidying of the second took every name it did not know for one of its folders and tried to delete it, failed at the first file of the first, and the look at the files ended there, before any file. So with one episode left half-way, no file was ever checked and no episode got its picture.
- **The fix:** the tidying only touches names of its own shape, so the pictures of the player and its `new-<unit>` folder stay. And a tidying that fails is a warning, no longer the end of the look.
- **Nothing added to the contract.** The first look after this goes through the whole library, in the background, as it always was meant to.

## v1.69 · 1 Jan 2027 — Four fixes of the app audit: tray, library folder, direct download, log

**Why:** Yassett asked to fix WIN-1, LIB-1, DIRECT-3 and LOG-1 of `audits/APP-AUDIT-2027-01-01-1109.md`.

- **The page rests while nobody can see it** (WIN-1): hidden, minimized or in the tray, WebView2 is told, 5 s after the window goes. Not while a video is open. Windows only; the other systems do it themselves.
- **Taking a big folder out of the library is quick** (LIB-1): migration `0053_foreign_key_indexes.sql` (`schema-v26-foreign-key-indexes.sql`), indexes only.
- **A direct download waits for its connection** (DIRECT-3): a host that cannot be reached is tried again for as long as it takes, every 60 s at most. Its row stays `downloading` and carries the mark `waiting_connection` in `error` (`reference/ipc.md`).
- **What Enten warns about is kept** (LOG-1): `logs/enten.log` in the app data folder, 1 MB, and one old file. Logins are taken out of every address. `SPEC-technical.md` names 10 files of 5 MB for F22; that stays with M14.
- **Added to the contract:** migration `0053`, and the mark `waiting_connection`. No command, no setting.

## v1.67 · 1 Jan 2027 — Calendar: seasonal chart and season recap

**Why:** Yassett asked for three sub routes under the Calendar (D-124).

- **Seasonal chart** (`#/Calendar/Chart`, F28): what starts in a season by how many wait for it, score or day, with *Follow*, *Plan* and the trailer in the browser. Anime and manga.
- **Season recap** (`#/Calendar/Recap`, F74): how each anime of a season went, its numbers, and rating what is finished.
- **Season planner** keeps its address. All of them are under Calendar in the sidebar and are tabs on the page.
- `series_season`: at most 50, with `score` and `trailer`. No migration, command or setting.
- Changed: `reference/trackers-rules.md` §9, `reference/ipc.md`, `DECISIONS.md`, `STATUS.md`.

## v1.66 · 1 Jan 2027 — Calendar: follow, plan and download on every entry

**Why:** Yassett asked for the check and the download button of the design on the entries of the views (D-123).

- **Follow in one press**, with *Undo* and *Change the rule* in the notice. The lit check means that it is followed. The bell that opened the rule is gone.
- **Plan** on what is neither followed nor in the library.
- **Download** once an episode is out and a source has it: the best release for the preferences, through the Safety Check.
- Always there on covers and lists; in the wide timeline with the pointer or the keyboard.
- No migration, command or setting. Changed: `reference/trackers-rules.md` §9, `DECISIONS.md`, `STATUS.md`.

## v1.65 · 1 Jan 2027 — Calendar: each view has its own arrangement

**Why:** Yassett asked for a handle that is always in sight and inside the card, and for the positions each view has in the design (D-122).

### What changed

- **The handle** is in the top right corner of every part, always visible.
- **Week and Month** have *Up next*, *Season planner* and *Release delay by group* in a column beside the days. **Timeline and Season** have them under the days. What is moved in one view stays as it is in the others.
- **A card can go into the column or out of it**, with the pointer or the arrow keys.
- **The pressed day of a month** is under the month.
- **The setting** is `calendar.layouts` now, instead of `calendar.sections` of v1.64. No migration, no command.

Checked: TypeScript, Biome and the Rust tests of the settings. In a browser with made-up data, with a real pointer and keys: every view, moves inside, into and out of the column, Escape, a press without a move, scrolling along, the order after a reload, manga, Spanish, light, windows from 800 to 1920 px, and five moves in Home's preview against the hook as it was. Not tried: the real app.

---

## v1.64 · 1 Jan 2027 — Calendar: its parts can be moved

**Why:** Yassett asked for sections that can be dragged and put in another order (D-121).

### What changed

- **The hero, the days and the three cards** each have a grip on their left edge. Drag it, or focus it and press the arrow keys. A line shows where it lands, Escape takes it back, and the page scrolls along near its edges.
- **The drag of Home's preview** (`usePreviewDrag`) measures sections on the screen now, so a page can use it too. It does the same as before in Home.
- **Added to the contract:** the setting `calendar.sections`. No migration, no command.

Checked: TypeScript, Biome and the Rust tests of the settings. In a browser with made-up data, with a real pointer and keys: moves up, down and beside, Escape, a press without a move, scrolling along, the order after a reload, manga, a narrow window, a damaged order, and five moves in Home's preview against the hook as it was. Not tried: the real app.

---

## v1.63 · 1 Jan 2027 — Calendar: three cards, a slim hero and a season planner

**Why:** Yassett asked for three cards of the prototype and a much slimmer hero (D-120).

### What changed

- **The hero** is one strip of about 100 px instead of 256.
- **Under the days:** *Up next* with the usual delay of the groups, *Season planner*, and *Release delay by group*. Manga and Local have only *Up next*.
- **Season planner** (`#/Calendar/Planner`): *Keep*, *Maybe* and *Skip* for what starts in this season or the next one, and a button that puts what is kept in Plan to Watch and follows it.
- **Added to the contract:** the commands `release_delays`, `season_picks` and `season_pick_set`, and migration `0052_planner_delays.sql` (`schema-v25-planner-delays.sql`). No new setting.

Checked: all Rust tests in a copy of the tree (1077 passed, 20 that are only run by hand skipped), clippy, TypeScript and Biome. `one_that_did_not_come_in_leaves_no_empty_folder` failed once under load and passed 6 times alone and again with its whole group: the copy it wants to stop can finish first. The new commands were tried with a test that was not kept. The pages were looked at in a browser with made-up data: light and dark, English and Spanish, wide and narrow, both modes, Local, with many series, one and none, with late answers and with an error. Not tried: the real app with a real library.

---

## v1.62 · 1 Jan 2027 — M09 step 7: For you

**Why:** step 7 of M09 (D-116). What was chosen while building it is D-118. All steps of M09 are built now.

### What changed

- **For you** (`#/Foryou`): tonight's pick, *Because you finished X*, *By mood*, *The people behind it*, *Worth a rewatch*, *Waiting in Plan to Watch* and *How picks are made*, in both modes. Each card shows the reason that counted most, with *Plan* and *Not interested*, each with Undo.
- **With fewer than 5 finished series** the page says how many are missing and why, and shows the plan. Kaeru has a scene of his own there (`tasting`).
- **AniList** is asked what people liked after a series the user finished or scored: 25 in one request, at most 50 series a day, each once in 7 days, never while a game runs in Gaming mode, and not at all with another main tracker.
- **Added to the contract:** the commands `foryou_get`, `reco_dismiss_set` and `reco_dismiss_clear`, and migration `0051_reco_dismissals.sql` (`schema-v24-reco-dismissals.sql`). The settings `recommendations.enabled` and `recommendations.useScores` were in the schema already and are on the page.

Checked: all Rust tests (1043 passed, 20 that are only run by hand skipped), with 16 new ones, one of which counts zero requests in Local; clippy, TypeScript and Biome. The page was looked at in a browser with made-up data: both modes, light and dark, English and Spanish, wide and narrow, with many series, few and none, switched off, and with an error. One question with 50 public IDs was sent to AniList by hand, to see that it answers many series at once. Not tried: the real app with a library that has 5 finished series.

---

## v1.61 · 1 Jan 2027 — Calendar: a timeline, a month and filters

**Why:** Yassett asked for the parts of the prototype's Calendar that were missing (D-117).

### What changed

- **Timeline** is what the Calendar opens with: the week on the hours of the day, with a line where now is. *Week* is as before.
- **Month** shows the covers of each day and a ring around a finale. Pressing a day shows what is on it.
- **Filters:** *TV*, *ONA* and *Movie* for anime, and *On my sources* for both modes. One that nothing fits says so, with *Show everything*.
- **On your sources** is said of an episode that a source had and that is not here yet.
- **Added to the contract:** the command `calendar_found`. No migration, no new setting.

Checked: all Rust tests (1027 passed, 20 that are only run by hand skipped), with a new one for `calendar_found`; clippy, TypeScript and Biome. The page was looked at in a browser with made-up data: every view in light and dark, in English and Spanish, wide and narrow, with many series, one and none. Not tried: the real app with a real library.

---

## v1.60 · 1 Jan 2027 — Music is M11, the milestones after it move up, and For you joins M09

**Why:** Yassett asked (1 Jan 2027) for Music to be Milestone 11, for every later milestone to move one number higher, and for For you to be part of M09 (D-116).

### What changed

- **New M11, Music** (`build/11-music.md`): F80, F81 and F130 from `reference/music.md`. Anime only. Enten plays the user's own files and links out; it never bundles, downloads or proxies music. The Music part of Favorites (`theme_likes`, F157) moves here from the collections milestone. Not started.
- **Renumbered:** every milestone from the old 11 up is one number higher. Sync is M12, Android M13, MVP polish M14, and so on up to Your circle, now M31. The skipped number moves from M29 to M30. Build files were renamed to match (`11-sync.md` → `12-sync.md`, …, `17b-mihon-companion.md` → `18b-mihon-companion.md`, `30-your-circle.md` → `31-your-circle.md`), and live references in `AGENTS.md`, `STATUS.md`, `README.md`, the build files and the reference and human docs were updated. `CHANGELOG.md`, `DECISIONS.md` and `MERGE-NOTES.md` keep the old numbers as history; D-116 has the mapping. The dropped player follow-up "M18b" (D-104) is now called "the player follow-up M18b", because M18b is now the Mihon companion.
- **For you (F57) is step 7 of M09** (`reference/trackers-rules.md` §15 and `build/09-rules-scheduling.md`). Steps 1–6 are built; step 7 is not started.
- Only docs changed. Code comments and migrations still use the old numbers.

## v1.59 · 1 Jan 2027 — M09 step 6: sources that fail, and Search

**Why:** the last step of the approved contract (D-115): a rule goes on when its source is down, and Search finds what is written another way.

### What changed

- **Sources behind others.** A rule with sources of its own can have a second list, *When those do not answer*. They are asked while none of the first ones answers, after three tries, and it goes back when one does. Following and the Series page say so.
- **A source that was removed** keeps its chip in the rule as *A source you removed*. Before, such a rule asked nobody and nothing said why.
- **Search asks more.** The number counted the other way (26, or season 2 episode 1) and other names of the series, at most three questions in all. Later seasons are only counted with AniList as the main tracker, because no other tells the order of a story yet. The results say what was asked besides, with *Only what I typed*.
- **Leave out.** `-720p`, `-dub`, a group or `-"two words"` becomes a chip on Enter. There is a box for it among the filters too. It is in the address and in saved searches.
- **Pasted links.** A magnet, the address of a `.torrent`, or a link to a series on AniList, MyAnimeList or Kitsu says what it is and what can be done with it. Nothing is asked or opened before a press.
- **Enter starts a new search at once,** also while another one still runs, because the other names can make one take a few seconds longer.
- **Signs on results:** *Matches your rule*, *On disk*, *Watched* or *Read*, and *BD, you have WEB*.
- **Added to the contract:** the command `search_signs`; `SearchFilters.exclude` and `exact`; `also` on `enten:search-results`; `series_open` takes the words of a Kitsu link. No migration, no new setting.

**Checked 1 Jan 2027:** 1017 Rust tests, clippy, types, contrast (144 pairs), and the pages in a browser with made-up data: light and dark, English and Spanish, anime and manga, three widths. The hero of Search has the same height as before. In the real app, hidden, with two made-up sources on the same computer: the first one stopped answering, the second took over and its episode reached the Library; when the first one answered again, the rule went back to it in the same look and left the other's release alone. A pasted `.torrent` address reached the Library after one press and nothing was asked before it. *BD, you have WEB*, *On disk* and *Matches your rule* were on the right releases. With AniList, *attack on titan 26* also asked for S02E01, *60* for S04E01 and *frieren 30* for S02E02; a link to AniList opened its series, and one to Kitsu was found by its words.

That run found three mistakes, all put right: the whole story was asked from AniList, which took longer than a search waits; a source that failed only the other names counted as one that does not answer; and Enter was ignored until the last of the other answers had come. The last one was checked again in the browser only.

**Not tried yet:** a real source that goes down, chapters of a real manga with a second source, a magnet pasted in the real app (only the `.torrent` address), and MyAnimeList, which waits for the client ID. With Kitsu, MyAnimeList or Local as the main tracker only the number of a first season is turned.

---

## v1.58 · 31 Dec 2026 — M09 step 5: groups, people, the next ones ready, speed by the hour

**Why:** step 5 of the approved contract (D-115): more that comes by itself, and only where the user said so.

### What changed

- **Groups.** *Follow* on a release in Search, or by name on Following. What a group brings out is in the Radar. Two switches, both off at first: its releases for the series in the library, and new series too. Each counts from the moment it is turned on.
- **People.** *Follow* on a studio, an author or a voice. Once a day Enten looks whether there is a new work, shows it on Following and says it in a notification, which can be switched off for each. Nothing is downloaded.
- **Following** has the tab *Groups and people*. It is also there when no series is followed.
- **Keep the next ones ready** in Settings → Downloads: up to 3 episodes and 10 chapters of what is being watched or read. Off at first.
- **Speed by the hour** in Settings → Network: a week of half hours to paint full, slow or paused, with the pointer or the keyboard. Downloads says what the hour does and until when, with *Full speed for 1 h* and *until tomorrow*.
- **Added to the contract:** `PersonFollow` has `nameNative` and `fresh`; `people_follow_set` takes `seen` and answers `null`; `PowerStatus` has `week`, `weekUntil` and `weekSkippedUntil`, and the reason `week`.
- **Settings:** `bandwidth.week`, `slowDownKbps` and `slowUpKbps` are new. `prefetch.enabled` begins off, `mangaNext` with 1, and `minFreeGb` is gone.
- **New commands:** `groups_followed`, `group_follow_set`, `people_follows`, `people_follow_set`. No migration.

**Checked 31 Dec 2026:** 988 Rust tests, clippy, types, contrast (144 pairs). In the real app, hidden, with a made-up source on the same computer: a group that is only followed fetched nothing, and with its switch on its next release reached the Library; one episode ahead was fetched and not the one after it; the paused week held at once, *Full speed for 1 h* lifted it, and the slow week followed. A real studio from AniList was followed. That run found two mistakes, both put right: unfollowing a group also took what it had fetched out of the Radar, and the week was a little too wide for its card at 1280 px.

**Not tried yet:** a new work of a real person (the notification is only tested with made-up answers), a real group from a real source, chapters ahead in the real app, a new series from a group in the real app, and the slow speed measured on a real download: the one in the test had nobody to download from.

---

## v1.57 · 31 Dec 2026 — M09 step 4: Following, Calendar and Radar

**Why:** step 4 of the approved contract (D-115): what comes out, when, and what Enten made of it.

### What changed

- **Following** shows what is out next with a countdown, what waits for a yes or a no, and what is new until *Mark as seen*. Its tabs are *This week*, *Rules* (each as a sentence, to change, rest or unfollow) and *Radar* (expected, and what came out in the last 14 days with the reason). *Run now* looks right away.
- **Calendar** shows today, a week of it, the season by weekday, and the next five with a countdown. *Mine*, *Planned* and *All*. The bell on a picture follows the series.
- **Manga, and everything in Local, has dates:** from the usual gap between the releases of a series, once three are known. They say *about*. Home uses them too.
- **The sidebar** lists what is followed and counts what is new.
- **Added to the contract:** migration 0050 (`release_dates`, in `schema-v23-release-dates.sql`), because the rhythm needs something to learn from; and `NextUnit.number` can be `null`, when a tracker says when and not which episode.
- **New commands:** `following_overview`, `following_seen`, `radar_list`, `calendar_list`. `following_seen` takes the place of writing `following.lastSeen` with `settings_set`.
- *Groups and people* has no tab until step 5.

**Checked 31 Dec 2026:** the whole Rust suite and clippy. Migration 0050 on a copy of a library in use: nothing else changed. The pages in a browser with made-up data: light and dark, English and Spanish, anime and manga, none, one and six series, late answers, three widths. A hidden real app in *Local* with a made-up source: an episode was filed by itself and showed on Following, Calendar, Home and the sidebar; *Mark as seen* and *Run now* did what they say.

**Not tried yet:** a public source, a whole season from AniList on the new Calendar, manga in the real app, macOS and Linux.

---

## v1.56 · 31 Dec 2026 — M09 step 3: following a series, and its rule

**Why:** step 3 of the approved contract (D-115): a series is followed once, and the next episode or chapter is there by itself, checked and filed.

### What changed

- ***Follow*** is on the Series page. The rule reads as a sentence, and its dialog has the groups in order with how long each waits, quality, languages, words, whole seasons, better versions, sources and *Try it*, which shows what the rule would do and downloads nothing. *Why not?* shows what was decided and why. *Unfollow* has *Undo*.
- **Settings → Downloads → Following:** how often Enten looks (15 minutes), whether what it finds is downloaded or waits for a yes, and the defaults of each mode.
- **A better version** replaces a file only when Enten fetched that file by itself and nobody has watched or read it. The old one goes to the recycle bin after the new one is in the Library.
- **`trackers-rules.md` §7:** a release with a program beside the video is never fetched automatically. By hand Enten asks first; a rule has nobody to ask, so it takes the next best release.
- **Migration 0049** (`schema-v22-rules.sql`). **New commands:** `rules_*` and `release_prefs_*`, and the event `enten:rules`; `series_follow` is gone from `ipc.md`, `rules_save` does it. New settings: `downloads.autoGrab`, `following.checkEveryMin`.
- Followed groups, people, the next ones ready and backup sources have their tables and fields already and do nothing yet.

**Checked 31 Dec 2026:** all Rust tests; 0049 on a copy of the real database; every new dialog in a browser with made-up data, in light and dark, English and Spanish; and a separate app with its own data and a source of its own on this computer: *Follow*, *Try it*, the episode filed by itself, a release with a program refused and the next best one taken, the app stopped while a better version was coming, and the old file in the recycle bin after it. The files of those downloads were laid ready, so nothing came over a network. Not tried: manga in the real app, a real source, macOS and Linux.

**Known:** a better version gets ` (1)` in its name when the old file has the same name, because the old one goes only after the new one is filed.

---

## v1.55 · 31 Dec 2026 — M09 step 2: AniList, MyAnimeList, Kitsu or Local

**Why:** step 2 of the approved contract (D-115): the user picks who tells Enten about series.

### What changed

- **Settings → Sources & sync** and Setup's *Sources* step pick the main tracker. Only that one is asked. **Local** asks nobody, not even for a picture: titles, numbers and covers come from the files (`cover.*`, `folder.*`, else the first page), and no tracker's date is shown.
- **Changing it loses nothing.** Each series gets its new facts when it is opened. One the tracker does not know for certain keeps what it has, says whose that is, and offers *Pick it*.
- **The ID map** (Fribb/anime-lists, ODbL 1.0, named in *About*) is fetched only after a yes.
- **MyAnimeList is built and shown as *Not in this version*** until there is a client ID. *Use my own client ID* is in Settings.
- **`trackers-rules.md` §2 is corrected** after what they really answer: seasons are for anime only with MyAnimeList and Kitsu, and Kitsu seldom says when the next episode airs, so Enten works it out and marks it *about*. §3: MyAnimeList probably wants a fixed return address.
- **New commands:** `trackers_status`, `trackers_set_main`, `trackers_set_client_id`, `trackers_map_update`, `series_id_set`. `SeriesDetail.anilist` is now `freshness`, with `factsFrom` and `ids`. `nextAiring` has `about`. New setting `trackers.main`. No migration.

**Checked 31 Dec 2026:** all Rust tests; every place that changed, in a browser with made-up data, in light and dark, with a few in Spanish; and a separate app with its own data against the real AniList and Kitsu: match, open, details, season, genres, pictures, fetching the ID map, a made-up file with its own cover in Local, and back to AniList. Not tried: a real answer from MyAnimeList (there is no client ID yet), macOS and Linux.

---

## v1.54 · 31 Dec 2026 — M09: the contract, and step 1, trackers and IDs

**Why:** Yassett approved the contract of M09 with every suggestion in it (D-115), and one client ID of Enten's own for MyAnimeList (D-114).

### What changed

- **`reference/trackers-rules.md`** is new: who tells Enten about series, following, rules, safety, and the order it is built in.
- **Step 1 is built.** A series has its IDs in `series_external_ids`, one per tracker (**migration 0048**, in `schema-v21-trackers.sql`). `series.anilist_id`, `mal_id` and `kitsu_id` get a copy and nobody reads them.
- **Commands** name a series by `seriesRef: { provider, id }` instead of `anilistId`: `series_match_pick`, `series_open`, `library_match`, `library_add`, `series_merge`, `series_split`, and the types `SeriesCard`, `LibraryItem` and `SeriesPart`. New error: `tracker_unavailable`.
- AniList is asked as before and is still the only tracker. A MyAnimeList ID that AniList says later is now kept too, and two entries with the same one no longer get in each other's way.

**Checked 31 Dec 2026:** all Rust tests; the same tests once more with the old columns left empty, to see that nothing reads them; 0048 on a copy of a real library; Search, Series, People and Library in a browser with made-up data. Not tried: macOS and Linux.

---

## v1.53 · 31 Dec 2026 — The column beside a series moves with the page

**Why:** Yassett asked for it: the wheel over the column scrolled the column and not the page, and an icon of the strip opened all the cards.

### What changed

- **`reference/library.md`, the Series page:** the column beside has no scroll of its own. Taller than the window, it moves with the page until its last card is in sight, and back until its first is.
- A press on an episode brings its release options back in sight without moving the page.
- An icon of the strip opens its own card and folds the others, for that visit.
- Fixed: with the sidebar open, opening the column from the strip moved the whole app to the left and left a black strip at the right.
- No new command and no migration.

**Checked 31 Dec 2026:** in a browser with made-up data: a column shorter and longer than the page, 1100 to 1600 px, the wheel, the keyboard and reduced motion. Yassett tried it in the app. Not tried: macOS and Linux.

---

## v1.52 · 31 Dec 2026 — Roadmap & milestone specs after M08, M10 and M18

**Why:** Sync the docs with the real repo state at `e44e6faa` (v1.51, migrations through `0047_safety_known.sql`, decisions through `D-102`) and write the newly approved milestone specs before starting M09.

### What changed

- **New decisions `D-103`–`D-113`** in `DECISIONS.md`. All new migrations referenced start at **`0048`**.
- **`build/09-rules-scheduling.md` (rewritten) & `reference/sync.md`:** pluggable trackers & metadata live inside M09 (no separate M08b); launch providers AniList, MAL, Kitsu, Local (migrating 666 Rust `anilist` refs to `series_external_ids` + Fribb ID maps; MangaBaka & others later); adds follow a release group, release radar, scanlator priority with fallback, prefetch (from M18/M10), F121 safety checks, F178 backup source failover, and F187–F189 search signals.
- **New milestone specs:**
  - `build/06d-windows-integration.md` (M06d, Windows 11 integration)
  - `build/17b-mihon-companion.md` (M17b, Mihon companion; Suwayomi external URL vs managed sidecar left explicitly open)
  - `build/23-cli-daemon.md` (M23, headless CLI & daemon)
  - `build/24-watch-read-care.md` (M24, watch and read with care)
  - `build/25-automations-alerts.md` (M25, automations & alerts + Discord Rich Presence)
  - `build/26-device-sync.md` (M26, own-device sync without cloud + Wi-Fi library streaming to phone/TV + M30 Phase 3 host)
  - `build/27-import-apps.md` (M27, move in from anywhere: Taiga, Seanime, Jellyfin/Plex, Stremio, Kodi)
  - `build/28-owned-collection.md` (M28, physical collection tracker, gaps, wishlist, Android ISBN scan, official links)
  - `build/30-your-circle.md` (M30, Your circle Phase 1 + Phase 2; M29 intentionally skipped)
- **Updated existing specs:** `build/14-visual-polish.md` (4 Ghost of Tsushima palettes + Custom Theme Maker F177, reader thumbnail strip, F180), `build/15-perf-a11y.md` (resource diet), `build/16-i18n-updates.md` (portable mode), `build/17-source-kit.md` (optional Debrid F185, F178/F179, source-death resilience), `build/18-player-libmpv.md` (M18b dropped, prefetch → M09), `build/21-collections-cleanup.md` (orphaned downloads, sub-categories, fan-edit mapping, F181–F184), `reference/home.md` (*Build your own section*, D-106).
- **New reference contract:** `reference/rc22-leftovers.md` (rebased v1.19 leftovers after excluding items already built in M08/M10/M18).
- **Updated indexes:** `AGENTS.md`, `STATUS.md`, `README.md`.

---

Dates are America/Santo_Domingo (UTC-4). Newest first. The decisions behind each change, with dates, are in [`DECISIONS.md`](DECISIONS.md); what is in the code is in [`STATUS.md`](STATUS.md).

---

## v1.51 · 31 Dec 2026 — Release options begin with what you have

**Why:** Yassett asked for it: whoever has the episode comes to play it, and the list of the others was in the way.

### What changed

- **`reference/library.md`, the Series page:** when the file that is here is one of the releases, only that one shows, and *Other versions* opens the rest. A line says when there is a better one.
- The releases can be put in order by the best, the most shared, the newest or the lightest. A press on one opens its whole name, who lists it, its link and its page.
- The column beside is wider, and the choice of sources does not fall to a second row any more.
- No new command and no migration.

**Checked 31 Dec 2026:** in a browser with made-up releases: with the file among them, with a better one, with a file no source lists, with nothing here, with a single release; one, two, three and five sources, anime and manga, dark and light, English and Spanish, 1300 to 1920 px. Not tried: the built app, macOS and Linux.

---

## v1.50 · 31 Dec 2026 — Finding your way among the episodes

**Why:** Yassett asked for a friendlier *Numbers* view, views that move more, and a better filter in the episodes of a series.

### What changed

- **`reference/library.md`, the Series page:** the episodes or chapters can be narrowed to the ones to watch, on this computer, not here, watched or not out yet, and a long series has a field that finds by number, by several numbers or by title.
- ***Numbers*** has bigger tiles in rows of ten, a key, and a row above that stays on the picked number instead of following the pointer. Several can be picked and marked together, with one Undo. Two presses play or open.
- Cards, rows and tiles glide to their new places when the view, the order or the filter changes.
- The order is *By number* or *By what is new*: when an episode or chapter came out, or when its file came to this computer, whichever is later. `LibraryFile` in **`reference/ipc.md`** has `addedAt` for it.
- No new command and no migration.

**Checked 31 Dec 2026:** in a browser with made-up data: 1, 12, 30, 60 and 1100 episodes, anime and manga, dark and light, English and Spanish, 760 to 1600 px, with the keyboard, with reduced motion, and marking several with Undo. Not tried: the built app, macOS and Linux.

---

## v1.49 · 31 Dec 2026 — Subtitles that fit the sound, and all their lines

**Why:** Yassett picked them from what was left for M18.

### What changed

- **`reference/player.md` §3:** *Fit to the sound* moves subtitles that were made for another release to the voices, and *All the lines* (`T`) lists the dialogue to read, search and jump from. Two commands in `ipc.md`, `player_lines` and `player_fit_subtitles`.
- **Corrected:** a video of the Library that belongs to no series forgot its audio, subtitles, speed, delays and picture when it was closed. It remembers them now.
- The delay in the panels says who keeps it: the series, this episode, this video, or only these subtitles.
- **Migrations 0044 and 0045**, in `schema-v20-player-lines.sql`.
- **Decision:** D-102.

**Checked 31 Dec 2026:** the fitting on 26 real episodes before it was built and on four again with the finished code. In the built app with real episodes: fitting, refusing, *Undo*, every line, the search, the spoiler shield, English and Spanish, 900 px. Not tried: *All the lines* with a download that still arrives, a film of two hours, macOS and Linux.

---

## v1.48 · 31 Dec 2026 — Stronger safety checks

**Why:** the next milestone lets Enten download by itself, and nobody looks at the files first (D-101).

### What changed

- **`reference/safety-more.md`** is new: the contract for F121, approved the same day and built. Enten looks into ZIP, CBZ and EPUB files, finds a program by its first bytes whatever its name is, marks downloads as from the internet for Windows, and remembers what failed, so the same download or the same file is held back the next time.
- **`reference/ipc.md`** has `safety_known_list`, `safety_known_remove`, `safety_mark_bad` and `safety_scanner`, and `safety_scan` takes a direct download too. **`settings.schema.json`** has `safety.markOfTheWeb` and `safety.hashList`, both on. Migration 0047.
- **`reference/safety.md`**: a password in an archive is held back instead of warned about.
- **Corrected:** `files_bin` passed over a file that has no series.

**Checked 31 Dec 2026** with the Rust tests, and in a hidden copy of the app against a second client. Not checked: Defender with something it really finds, the real ClamAV, macOS and Linux.

---

## v1.47 · 31 Dec 2026 — *Not a series*, and your progress in one card

**Why:** Yassett asked for both. A video that belongs to no series stayed on the *Unsorted* page for good, and the strip with your progress on the Series page was mostly empty.

### What changed

- **`reference/library.md` §6.18:** *Not a series* for one name or several, with an Undo and a list to put them back.
- **`reference/library.md` §6.2:** *Your progress* has the count, then the time left, what is on disk, a date to finish by and when you were last here, and your score and AniList's on one scale.
- **`reference/ipc.md`:** `library_leave_out` is new, and `library_unsorted` takes `leftOut`. **Migration 0046** adds `files.left_out_at`. The number leaves room for 0044 and 0045, which are being built.

**Checked 31 Dec 2026** with the Rust tests, and in the mocked preview: 1, 12, 28 and 1100 episodes, a manga without a known end, not in the library, finished, dark and light, English and Spanish, narrow and wide. Yassett tried both in the app, the card in its first layout. Not looked at: macOS and Linux.

---

## v1.46 · 31 Dec 2026 — A page for the files that need a series

**Why:** Yassett asked for it, for anime and for manga. It was a dialog in the Library, one name after the other.

### What changed

- **`reference/library.md` §6.18** is new: `#/Library/Unsorted`, in the sidebar under Library with its count. One press agrees with what Enten suggests, a row opens to its files and to a search, and several names can be settled together.
- `?unsorted=1` on the Library is gone. *Needs a look*, *To do* on Home and the line in the Library lead to the page.
- No new command and no migration.

**Checked 31 Dec 2026** in the mocked preview: 1, 4 and 250 names, both modes, dark and light, English and Spanish, 900 px, the keyboard, loading, a failure, a pick that fails, a folder that is offline, and nothing left. Not looked at: the built app with real files, macOS and Linux.

---

## v1.45 · 31 Dec 2026 — Quick edit is part of the card

**Why:** Yassett asked for it: the panel stood under the card as a box of its own, over the next row.

### What changed

- **`reference/library.md` §6.8:** what shows when you point at a card stands on the foot of its cover, in every style with a cover and in all three sizes. Only *Poster* had that. *Spine*, *Ticket*, *Catalogue* and *Compact* get a drawer that slides out from under the card.
- Covers are wider, so it fits: fewer in a row. The button says where you left off (*Resume E3 at 1:42*) where the cover is wide enough.
- **Corrected:** the drawer of a series with missing episodes went past the lower edge of the window.

**Checked 31 Dec 2026** in the mocked preview: all thirteen styles, the three sizes, *Compact*, 900 px, manga in English and light, the pointer and the keyboard. Not looked at: the built app, macOS and Linux.

---

## v1.44 · 31 Dec 2026 — Light novels

**Why:** the third and last step of M10.

### What changed

- **`reference/novel.md`** is new: the contract for light novels (F127), approved the same day and built. Scroll or pages, three sizes, paper, sepia and night, notes beside their numbers, bookmarks, and the place kept as a paragraph.
- **A novel and its manga** are told apart when a file looks for its series, although AniList gives both the same name. What is filed already stays.
- **`reference/ipc.md`** has `reader_place`, `reader_part`, `reader_marks` and `reader_mark`, and **`settings.schema.json`** four more keys under `reader.novel`. Migration 0043.
- An EPUB of pictures opens in the reader for pages. PDF, CBR and CB7 still open in the user's own program.