# Changelog — Enten docs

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

---

## v1.43 · 31 Dec 2026 — The water rises as you watch, and *Tide*

**Why:** Yassett saw that the water of *Waterline* did not show how far a series is: what was left was under it, so 1 of 12 looked almost full. They also asked for more realistic water, and for a dithered one.

### What changed

- **`reference/library.md` §6.6:** the water rises from the foot of the cover. Not started is dry, half way is half, finished is under water whole. The same in *List*. *Enso*, the *How far* filter and *Tide* on Home already filled this way.
- **The water is painted in WebGL2:** the cover bends in it and loses its red with the depth, and there are caustics, rays, bubbles and a surface that mirrors what stands over it. One painter for all cards. Without WebGL2 it is plain water at the same height.
- ***Tide* 潮**, a thirteenth card style: the same water in ordered dither. New value `tide` of `library.cardStyle`; no new command. An older Enten does not know it.

**Checked 31 Dec 2026** in the mocked preview: both cards at 0, 1, 6, 11 and 12 of 12 and 3 of 1100, in Grid and *List*, dark and light, English and Spanish, the pointer, an episode more, and reduced motion. With 52 cards in sight on Windows no frame was dropped. Not looked at: the built app, macOS and Linux.

---

## v1.42 · 31 Dec 2026 — Reading while it downloads, and names AniList did not find

**Why:** the second step of M10. And Yassett had 63 volumes of one manga that asked for a series one by one.

### What changed

- **`reference/reader.md` §9** says how the second step works: reading while it downloads (F120), a page that goes on by itself (F125), whose copy of a chapter is read (F126), and the time left (F153). Migration 0042, event `enten:read`, new `reader.*` keys.
- **Corrected:** volumes with a name of their own (`v01 - Red and Blue`) were each a group in *Files that need a series*. They are one now.
- **Corrected:** `v08 - Gold & Silver v01` is volume 8. It was filed as volume 1, like every first volume of a part.
- **Corrected:** AniList finds nothing for a name with marks on its letters, not even `Pokémon Adventures`. Enten asks again without them, so such a download finds its series by itself.

---

## v1.41 · 31 Dec 2026 — M10 before M09, and the reader

**Why:** Yassett starts with M10, because M09 is being rewritten (D-100).

### What changed

- **`reference/reader.md`** is new: the contract for the reader (F8), approved the same day. Its first step is built; the time left, auto-scroll, copies by group, reading while it downloads and light novels are not.
- **`reference/ipc.md`** has `reader_start`, `reader_at`, `reader_stop` and `reader_set`, and **`settings.schema.json`** the new `reader.*` keys. Migration 0041 keeps how each series is read. New crate: `imagesize` (MIT).
- **Home** writes a volume as `V1`. It said `C1`, as if it were a chapter.

---

## v1.40 · 30 Dec 2026 — Subtitles while watching, and the picture

**Why:** Yassett asked what was still missing in M18 and could add value, and picked these two (D-99).

### What changed

- **F44, subtitles:** they can be added while a video plays, from the panel or by dropping them on it. `player_add_subtitles`, `player_drop_subtitles`, migration 0039.
- **The picture (F37):** fill the window (`W`), zoom, shape, and no stripes in old TV and DVD recordings. Kept for a series, or for a video outside the Library. The panel *Anime4K* is *Picture & Anime4K* now. `PlayerAction` has `picture`, and so has `WatchState`. Migration 0040.
- **Corrected:** clips and GIFs take the subtitles from the same file as the player, also when several lie beside the video.
- **Corrected:** a GIF, a WebP or the small picture of a clip from a DVD came out squashed.
- **Corrected:** `STATUS.md` still said that HDR, integrated graphics, picture subtitles and screen scales had not been tried in the player.

---

## v1.39 · 30 Dec 2026 — Search shows every series with the name, and releases can ask fewer sources

**Why:** Yassett searched *gintama* and got only the first series, not all the related ones as on any anime page. The release options of a series waited for the slowest source, and their spinner was not one of the app's own.

### What changed

- **Search:** under the match, *More with this name* shows everything AniList has with that name: seasons, films, specials. One row, and *Show all*. A cover opens the series' page, and what is in the library says so.
- *Pick series* uses the same covers. It no longer opens by itself below 0.85, because a pick is remembered and new downloads are filed by it; the banner says *Best guess* there.
- `series_match` also gives `named`, at most fifty. The guess is still made from the first five, so downloads are filed as before.
- **Series page:** *Release options* has a list of sources. Only the ticked ones are asked (`SearchFilters.onlySources`, `ipc.md`; `library.md`).
- **Search page:** its source chips and *Sources* list do the same now: before, they only hid rows and every source was still asked. *Fresh from your sources* follows too. The choice is kept for each mode, and *Ask all sources* is there when nothing is found.
- **Every refresh button** shows the dithered loader while it asks (`src/components/ui/dither/RefreshIcon.tsx`). With reduced motion the arrow stays still.
- **Corrected:** in development the release options could ask for ever when the page opened, because the search of the episode was stopped together with the one of the series.

---

## v1.38 · 30 Dec 2026 — M08 is closed

**Why:** all tests and the whole acceptance list passed in the running app, and Yassett asked to mark it as done then.

### What changed

- `STATUS.md` and `AGENTS.md`: Milestones 00–08 are closed. M09 is next.
- `build/08-library-series-playback.md`: what was checked on 30 Dec 2026, and what was never tried.
- The Series page shows episodes and chapters as cards, as a list or as numbers, and remembers it for each mode (`library.md`).

---

## v1.37 · 30 Dec 2026 — More files of a finished download

**Why:** Yassett could not get another file of a torrent once the first one was done, without removing it and searching for it again.

### What changed

- **Corrected:** the files of a finished download can be ticked in its details, and only those are downloaded. `torrent_set_files` does it, and `torrent_details` also says what is here and what the Safety Check keeps out.
- **Corrected:** how far a stopped download is counts only the files that were picked.

---

## v1.36 · 30 Dec 2026 — Spoilers, favorite people, filler, and on to the manga

**Why:** Yassett asked what else the docs name that could be built before M08 closes, and approved these four (D-98). `library.md` §6.17.

### What changed

- **The spoiler shield (F46):** titles, pictures and synopses of what you have not seen are hidden, for all series or one. Off until you switch it on. `spoilers_list`, `series_set_spoilers`, `spoilers.*`.
- **Favorite people (F157):** the heart also works for characters, studios, staff and authors. `people_favorites`; `favorite_set`, `favorites_list` and `favorites_reorder` take their kinds.
- **Filler and recaps (F27, F76):** mark episodes one by one or as a list, and skip filler and recaps everywhere at once. `units_set_marker`, `series_set_skip`, `filler.skip`. `player.autoplay.canonOnly` is gone: it was never built, and this switch does the same.
- **From the anime to the manga (F53):** say once at which chapter the anime ends, and both pages lead to the other at the right place. `series_link_set`.
- Migrations 0036, 0037 and 0038 (`schema-v18-library-four.sql`).
- **Corrected:** `player.md` said that skipping filler was not built in auto-play. It is now.
- **Corrected:** a series page went on with the first episode you had not seen, also when you had begun a later one. It goes on with the one you had begun, as the Library, Home and Ctrl K do.

---

## v1.35 · 29 Dec 2026 — Watch while it downloads

**Why:** Yassett asked for it as the next step of M18 (D-97).

### What changed

- **F120, the video half:** Enten's own player plays a download before all of it is here, and goes on when the file moves to the Library. `player.md` §3. Reading while it downloads stays with M10.
- **F166 is complete:** *Watchable now* on a download, and *Watch* in its menu and details.
- `player_start` takes `torrentId` and `index`; `WatchState.arriving`; three new forms of `enten:watch`; `TorrentStats.watchable`. `player.streamWhileDownloading` and `player.streamSafety` are in Settings → Playback and do something now. No new command and no migration.
- **Corrected:** the lock screen did not show while a video had the window. Since Enten's own player came (v1.29), a lock during an episode left it black, without a place for the PIN.

---

## v1.34 · 29 Dec 2026 — Five last things for M08

**Why:** Yassett asked what else could be added before M08 closes, and approved these five (D-96). `library.md` §6.16.

### What changed

- **Backups in a folder you pick**, with how many to keep (`storage.backupFolder`, `storage.backupKeep`). One that fails, or a folder that is away, says so. `backup_trouble`, `backup_now`; `backup_list` takes a folder.
- **Subtitles for a season**: several files at once, from the menu or dropped on the series, each matched to its episode by its name and checked before it is copied.
- **A series with Ctrl K**, with *Watch E12* or *Find E12* beside it.
- **A chapter in your own manga program**, until M10. `reader_detect`, `reader_open`, `reader.external`.
- **Recently removed**: `library_removed`, `library_restore`.
- No migration.

---

## v1.33 · 29 Dec 2026 — Openings by their sound, and four small things for the player

**Why:** Yassett asked what could still add value to M18, and picked these (D-95).

### What changed

- **Openings and endings (F42)** are found by comparing the sound of two episodes on the computer. Enten asks once for each series. AniSkip can be asked too, when it is switched on. `player.md` §3, migration 0034 (`sound_prints`, `skip_verdicts`, `skip_lookups`), `skip_mark_answer`, `skip_marks_find`; `SkipMark` gains `confirmed` and two origins.
- `player.skip.detect` is on by default; it was off in the draft.
- **Only for this episode** under the subtitle delay. Migration 0035 (`file_delays`), `delays.onlyHere`, the action `onlyhere`.
- **Stop by itself**, **all keys** on `?`, and **the mouse wheel** for the volume. No setting and no migration.

---

## v1.32 · 29 Dec 2026 — M08 polished

**Why:** Yassett asked for what was still rough in M08, and for five more things (D-94).

### What changed

- The contract is `library.md` §6.15.
- **Backups by themselves.** Every week, and before an update of the database or a restore (SPEC §17.5). `backup_list`, `app_restart`, `storage.backupEvery`. Restoring says what is in the file first.
- **Needs a look.** One list of what is lost, damaged, without a series or here twice (`?check=1`). `UnsortedPill` is gone, and *To do* on Home also has the lost and the damaged ones.
- **The play queue on Home.** A new kind of section, `play_queue`. No migration: `home_blocks.type` takes it.
- **Add a subtitle…** and **File details** in the menu of an episode. `subtitle_add`, `file_details`.
- The hero of the Library folds (`library.heroFolded`). *Order* is a menu. *More* on a Series page is grouped, and long menus scroll.
- *Tonight* puts specials and OVAs in their place. *Download finished* does not name a series that is out of sight. The dialog before a download says in words what is wrong with which file.
- Corrected: `STATUS.md` said F115 was not built, and `ipc.md` that Enten's own player was not.

---

## v1.31 · 29 Dec 2026 — Twelve more things for the Library

**Why:** Yassett asked for twelve additions to M08 (D-93).

### What changed

- The contract is `library.md` §6.14, written as each one is built.
- *Missing episode gaps*: `LibraryItem` has `counted` and `gaps`.
- *Check files*: migration 0026 (`file_media`), `health_list`, `health_check`, `health_fine`, `files_bin`, and `library.checkFiles`.
- *Badges*: `library.cardShow` takes `marks`, and the filter has *Files* (`res` and `mark` in the address).
- **Join and split.** Two AniList entries that are one show on disk can be one series here, and a folder that holds two series can be two. Later downloads follow, no file moves, and it can be taken back.
- **Export and import.** Your list as JSON, CSV or the XML of MyAnimeList, and back. `library_export`, `library_import_look`, `library_import`, `enten:list-progress`.
- **Hidden categories.** Out of sight with their series until the PIN or Windows Hello. Migration 0028 (`collections.hidden`, the view `veiled`), `hidden_status`, `hidden_show`, `hidden_hide`.
- **Free up space.** What is watched and still here, by size, to another folder or the recycle bin. `space_list`.
- **Watched again.** *Rewatching* starts from nothing, counts at the end and gives everything back when it is left. *When you watched it* has every date. Migration 0029 (`rewatches`, the view `done_before`), `series_history`, `repeats`.
- **Specials and OVAs in their place.** *After E12*, and it comes next at the right time. Migration 0030 (`placements`), `placement_set`.
- **Cleanup rules.** What was watched goes to the recycle bin after some days, by series, category or mode, with a weekly note. Migration 0031 (`cleanup_rules`, `cleaned_files`, `files.added_at`), `cleanup_list`, `cleanup_look`, `cleanup_set`, `cleanup_told`.
- **Play queue.** Episodes of any series, one after the other; Enten's player and auto-play follow it. Migration 0032 (`play_queue`), `queue_list`, `queue_add`, `queue_set`.
- **Pictures of the episodes.** Out of the video itself on the Series page, blurred if wanted, and small ones on the seek bar of Enten's player. Migration 0033 (`file_frames`), `frames_ask`, `library.stills`, `library.blurStills`, `library.seekPreviews`.

---

## v1.30 · 29 Dec 2026 — What the player was waited for

**Why:** Yassett asked for the features that only waited for Enten's own player.

### What changed

- **F123, player extras:** `player.md` §3 *Extras*, migration 0024, the command `player_pip`, the setting `player.holdSpeed`.
- **F147, volume boost and clearer voices:** `player.volume` goes to 200, `player.volumeBoostMax` works, `player.dialogue` is new.
- **F44, subtitle tools:** the keys of `player.subtitles` work, `player.subtitles.position` is new.
- **F43, the next episode:** the keys of `player.autoplay` work, all but `canonOnly`. Downloading ahead (`prefetch`) is not part of it.
- **F165, the mini-player:** the command `player_place`; `player.miniPlayer` works.
- **F45, capture:** stills, clips and GIFs, and a gallery on the Series page. Migration 0025 (`captures`), `capture_still`, `capture_clip`, `captures_list`, `capture_note`, `capture_remove`; `player.capture` works and has `clipFormat` and `gif.format`. `stillSource` starts at `subtitles`. No FFmpeg program is needed: libmpv writes them.
- **F124, external players:** PotPlayer is followed too, players are found wherever Windows says they are, `player.external` has `paths` and `options`, and MPC-HC, MPC-BE and PotPlayer get a picture of where they were left (`library.md` §5).

---

## v1.29 · 29 Dec 2026 — Enten's own player

**Why:** Yassett asked for M18 before the milestones in between, and for a player that takes any video on the computer (D-91, D-92).

### What changed

- `reference/player.md` is new: the contract of M18, what the test showed, and what Enten does not do for legal reasons.
- Migration 0023 (`schema-v15-player.sql`), ten commands and two events in `ipc.md`, five keys under `player` in `settings.schema.json`. `player_open` takes an optional `player`, for *Open in another player*.
- The idle time of the lock does not run while a video plays (`player.md` §3).

---

## v1.28 · 27 Dec 2026 — The Series page, second round

**Why:** Yassett used the page and asked for nine changes.

### What changed

- **D-89:** *Edit progress* and a quick count take the place of the strip *Mark as watched up to here*; a release you have says *Play*; the side column folds; *On disk* and the facts are one card, *Detailed info*; new episode cards, facts and top bar; *Synopsis* is a section. The rules are in `library.md` §6.2, *Second round*.
- `LibraryFile` has `infohash`, filled in by `series_get` only.
- **D-90:** the side column has no scrollbar, comparing releases is a window opened from the card and from the menu of an episode, and *If you liked this, you would like* is a new row. `SeriesDetail` has `recommended`. The rules are in `library.md` §6.2, *After the second round*.

---

## v1.27 · 27 Dec 2026 — Sixteen more things for the Library

**Why:** what the SPEC gave M08 and was not built (name templates, *Rebuild*, info files), and what Mihon and Kavita have that a library needs, categories first.

### What changed

- **D-88:** the contract of `library.md` §6.13 is approved. Commands and types are in `ipc.md` → *Library, sixteen more*; six keys in `settings.schema.json`; migration 0022 in `schema-v14-library-sixteen.sql`.
- *Categories* are built (`library.md` §6.13-1). Their order is changed as the one of the favorites, and *New series go here* is a trigger of migration 0022.
- *A note on a series* is built (`library.md` §6.13-2): on the Series page, in *Edit a series* and in *A look inside*, with a slip of paper on the card.
- *More than one folder per mode* is built (`library.md` §6.13-3): `library_folders`, `library_folder_add`, `library_folder_remove` and `folders.more`. Settings has the group *Library* (`?g=library`).
- *Change the Library folder* and *Move files to…* are built (`library.md` §6.13-4): `library_folder_set`, `library_move`, `library_job`, `library_job_stop`, `library_job_resume`. Added while building: `drive` in `disk_status`, `leftCount` in `LibraryJob`, and the rules for subtitles and missing files.
- A file whose name says nothing gets the series of its folder (`library.md` §6.13-5). No new command.
- `ComicInfo.xml` is read from CBZ files (`library.md` §6.13-6). No new command. Between two AniList entries that match a name equally well, the one more people have in their lists goes first.
- *Seasons as one card, and the watch order* are built (`library.md` §6.13-16), the last of the sixteen: `franchise_groups` and `franchise_set`. Added while building: `LibraryItem` has `apart`. F115 and F75 are done with it.
- *Play from the keyboard* is built (`library.md` §6.13-15): `P` on a card or in *A look inside*, and a line with the keys under the shelf.
- *Remember how much you shared* is built (`library.md` §6.13-14): `Torrent` has `uploadedBytes`, and the one in `TorrentStats` is the total too. No new command. Changed: a pause by hand no longer starts the ratio again.
- *Covers that work offline* are built (`library.md` §6.13-13): the pictures of the library have an address of the app's own. No new command: `disk_status` says how much room they take, in `pictures`.
- *Pack image folders* and *Prefer volumes* are built (`library.md` §6.13-12), both off. No new command: `Duplicate` has `within`, and `enten:library-changed` can carry `binned`, for the message that says what went.
- *Drop to add* is built (`library.md` §6.13-11): `library_add_look`, `library_add`, and the events `enten:add-look` and `enten:drop-paths` (Windows). Changed from the contract: `library_add_look` answers with an `AddLook`, so what is left out is one list with the reason of each; `AddGroup` gains `files`, `title`, `candidates` and `units[].have`. F171 takes videos, manga and folders too.
- *Tidy names* is built (`library.md` §6.13-10): `tidy_list`, `tidy_run`, `tidy_undo`. `tidy_list` also answers with the last tidy that can be undone, and `TidyFile` has `title`, `along` and `count`. Corrected: files are named by AniList's title, not by one of the user's own.
- *How files are named* is built (`library.md` §6.13-9): `library.names` and `library_names_preview`. Better reading of names: the title of an episode or a chapter after its number, `Vol.02 Ch.014`, `VOL02`, `c14-c15`, and the group in `[Kira][1080p]`.
- *Rebuild library* is built (`library.md` §6.13-8): `library_rebuild`. `LibraryJob` has `found`, and its list says what a file was and is now. `series_aliases.source` also has `before` and `told`. *Pick series* no longer takes a series off the shelf that has a note, a date, a cover or a title of yours.
- The info file `.enten/series.json` is written and read (`library.md` §6.13-7). Approved additions: it also has AniList's facts of the series and the names of the files, and the command `library_info_clear` deletes them.

---

## v1.26 · 27 Dec 2026 — Seven more things for the Library

**Why:** M08 is meant to be complete when it closes, and changing fifty series one by one, or finding two copies of an episode, had no answer.

### What changed

- **D-87:** the contract of v1.25 is approved: select several, *How long do you have?*, own covers, finish by a date, duplicates, lost files and sharing a whole series (`library.md` §6.12). Its commands and types are in `ipc.md`.
- `library_set_many` also has `remove`, so that removing several is all or nothing like the rest.
- Own covers (F128) are built, with migration 0020 (`schema-v12-library-more.sql`). `LibraryItem` also has `anilistCover`, so that the page can show the old cover again before it is saved.
- *Finish by a date* is built. `LibraryItem` also has `out`, for a series without a known end. Its rules for airing series, late dates and paused ones are in `library.md` §6.12-4.
- *Share a whole series* is built, with one table more than the contract had: `shared_files`, migration 0021 (`schema-v13-shared-files.sql`, approved by Yassett). `ShareLink` also has `leftOut`.
- *Lost files* (F60) are built. One file of a finished torrent can be fetched again, and `library.md` §6.12-6 says how. `lost_restore` has its errors in `ipc.md`.
- *Duplicates* (F40) are built. Rules for favorites, files from qBittorrent, names without a resolution and subtitles are in `library.md` §6.12-5.
- `library.md` §6.12-2: a volume counts as an hour, and a row of episodes ends where a number is left out.
- Undo messages stand over sheets and dialogs. The lock screen and the privacy curtain stand over everything again, as `security-lock.md` §1 says: an open sheet covered them.
- While Enten is locked, the keyboard stays on the lock screen: before, Tab and shortcuts such as Ctrl+K reached the page behind (`security-lock.md` §1.3).
- `STATUS.md` no longer lists finished parts of M08 as not built.
- MPC-HC and MPC-BE are followed over window messages and no longer over their web interface, which answered every computer in the network (`library.md` §5).

---

## v1.25 · 27 Dec 2026 — A wave that changes the shelf, tags and gold

**Why:** the shelf had already changed when the wave came, tags were hidden under *Genre*, and favorites looked like the rest.

### What changed

- **D-86:** the wave takes cards apart and prints new ones, and the shelf is in sight while you filter; *Tag* is a filter of its own; a gold seam and an alcove for favorites (`library.md` §6.11).
- **Proposed, waiting for approval:** select several, *How long do you have?*, own covers, finish by a date, duplicates, lost files and sharing a whole series (`library.md` §6.12).

---

## v1.24 · 27 Dec 2026 — Stop sharing from the Library

**Why:** what you share could only be stopped in Downloads, and the words under the hero's water were hard to read.

### What changed

- **D-85:** *What you share*, with *Stop sharing*; Progress, Space and This week in the Library's hero; a wave when a filter changes; the card style *Enso*; a larger *Find*; the filter opens and closes in one motion, and the mist behind the page is gone (`library.md` §6.10). `ipc.md`: `LibraryItem.shares`. `settings.schema.json`: `enso`.

---

## v1.23 · 27 Dec 2026 — A hero for each screen

**Why:** the Library's hero showed the same as Home's.

### What changed

- **D-84:** each hero answers the question of its own screen (`design-system.md`, *What each hero is for*). The Library's says what is ready here and where every series stands, and both filter the shelf; *Year* is redrawn; more dither on the page (`library.md` §6.9).

---

## v1.22 · 27 Dec 2026 — The Library's filter, panel and gear

**Why:** Yassett asked for a better panel on the cards, the filter above the tabs, and a settings sheet as on the other screens.

### What changed

- **D-83:** the filter stands above the tabs, a gear opens *Library settings* with Layout, *Shelves* and the cards, and quick edit starts with *Watch* or *Find* (`library.md` §6.8).

---

## v1.21 · 27 Dec 2026 — The Library in the app's own design

**Why:** the Library had a look of its own, far from the clean one of the other screens.

### What changed

- **D-82:** the usual title row, one card on the pond with the series you left off at, quiet tabs, filter pills, and round corners on every card style (`library.md` §6.7). It can do the same as before.

---

## v1.20 · 26 Dec 2026 — The Library as a shelf over the water

**Why:** the Library worked, but it looked like any media app, three yes/no filters were not enough to find something in a large library, and *Share* was hidden in a menu.

### What changed

- **D-80:** a stage from edge to edge, tabs as words, seven drawers to filter by, shelves of your own, eleven card styles (one in 3D), *Pick for me* and *A look inside* (`library.md` §6.6).
- **D-78:** *Share* has a button on the Series page and in the Library, and its dialog lets you pick which file.
- **Settings schema:** `library.group` and `library.shelves` added; `cardStyle` has eleven values and the old ones are changed over; `sort` gained `year`, `nearest`, `short` and `anilist`. Old files and backups still open.
- **IPC:** `LibraryItem` gained `studio`, `season`, `averageScore` and `minutes`. No new command, no migration.

---

## v1.19 · 26 Dec 2026 — 18+ sources on the Sources page

**Why:** with the 18+ filter on, the Sources page left 18+ sources out without a word, so a repository looked as if nothing had been added to it.

### What changed

- **D-81:** the page lists and installs 18+ sources with the filter on, and marks them *Ineligible* (`sources-page.md` §6.5). Search, Home and the sidebar still leave them out.
- **IPC:** `sources_list` takes `all`; `Source` gained `ineligible`; `sources_available`, `sources_update_all` and `repos_check_updates` include 18+ sources; `sources_try_search` refuses an ineligible one. No migration, no new command.

---

## v1.18 · 26 Dec 2026 — One Library, and cards you can edit

**Why:** three designs of the same page meant three sets of tabs and sorts, and none had everything. What a card says could not be chosen, and a series' tags, dates and title could not be changed at all.

### What changed

- **D-79:** *Original*, *RC-18* and *New* are one page (`library.md` §6.5). F154 is now about Following only.
- **Settings schema:** `library.design` taken out; `library.cardSize` and `library.cardShow` added, per mode; `cardStyle` gained `book`; `sort` gained `added` and `size`. Old files and backups still open.
- **IPC:** `library_set` takes `title`, `tags`, `startedAt` and `completedAt`. New `units_set_done`. `LibraryItem` gained `titleUser`, `titleEnglish`, `startedAt` and `completedAt`; `SeriesCard` gained `titleEnglish`. No migration.

---

## v1.17 · 25 Dec 2026 — M08 contracts: Library, Series, playback

**Why:** M07 is closed and M08 had commands without types, no filing rules for sharing, and features labelled phase 3 by mistake.

### What changed

- **New contract** `reference/library.md` (approved the same day) and `reference/schema-v11-library.sql`, the proposed migration 0018. `ipc.md` has the types of every Library, Series, player, People and Tonight command.
- **D-76:** sharing is off by default and reads the library file; `completed` is retired; `Unsorted` for what has no sure series.
- **D-77:** M08 takes what belongs to it and depends on no other milestone. *Watchable now* moves to streaming (F120).
- **D-78:** *Share* a library file as a magnet link (`share_create`).
- **Settings schema:** `downloads.shareWhenDone` (replaces `stopWhenDone`), `player.watchedAt`.
- **Built the same day:** tasks 1–2 of M08 (filing, sharing). Retrying a download that could not be filed is `torrent_resume` / `direct_resume`, so `library_file_download` was dropped. A release of season 2 or later only matches the AniList entry of its own season.
- **Built 26 Dec 2026:** task 3 (the scan). `library.md` §3 now has how a file is named after its folders, when images are a chapter, when matching is tried, and the limits. The parser reads `Show - S02E03 [Group][1080p]`, `S01E01-E02`, `1x05`, `Episode 05` and names with dots, for downloads too.
- **Built 26 Dec 2026:** task 4 (the Library page), with `library_list`, `library_set`, `library_remove` and `favorite_set`. `library.md` §6.1 has what the page counts, what *Remove* does with files, and what it leaves out until later. `library.*` is typed in `settings.rs`. New error `trash_failed`; `library_set` takes `score: null` to clear a score. The dead *Collections* link left the sidebar (M21).
- **Built 26 Dec 2026:** task 5 (the Series page), with `series_open`, `series_get`, `progress_set` and `units_mark_upto`. `SeriesDetail` gained `mode`, `author`, `anilist` and `counted`. `library.md` §6.2 has how the page works, where it differs from the prototype and what it leaves out.
- **Built 26 Dec 2026:** task 6 (the player), with `player_detect`, `player_open` and `series_set_player`. `enten:player` gained `unitIds`, `seriesId`, `title`, `unit`, `player`, `watched` and the state `paused`; `player_open` answers `launched: false` when the file is open already. MPC gets its web port at launch, so the user turns nothing on. `library.md` §5 has how each player is followed and what was tested.
- **Built 26 Dec 2026:** task 7 (People), with `series_credits`, `people_list` and `people_get`. `Person` gained `seriesTitle` and `PersonDetail` gained `anilist`. `library.md` §6.3 has who is kept, when AniList is asked and what waits for M09.
- **Built 26 Dec 2026:** task 8 (what was waiting), with `plan_reorder`, `plan_star`, `favorites_list`, `favorites_reorder` and `home_tonight`; `qb_import` matches the library. The units of `TonightPick` gained `kind`, because a volume is not a chapter. `library.md` §6.4 has how Home and Search use the library.
- **Dropped:** `release_compare`, and the `tab` / `filters` args of `library_list`: the page already has the data.

---

## v1.16 · 13 Dec 2026 — RC-19: People, Journal, Watch Party, one player, Design switcher, Favorites, daily touches, card styles, Settings search

**Why:** Yassett asked for these from t102u to t108u and gave the go-ahead (pt108u: "go ahead, if anything comes up, I think we will have the RC-20").

### What changed

- **Design RC-19** (`design/rc-19/enten-rc19.html`): F149–F174. Contract `reference/rc19-screens.md`.
- **New contracts:** `watch-party.md` (D-68), `people.md` (D-66), `favorites.md` (D-67).
- **Decisions D-65…D-74:** scope and phase placement; People model; Favorites; Watch Party protocol; unified player and streaming gate; Design switcher; card styles; Settings search; inbox / undo / drop; setup steps.
- **Migration 0007 draft** `schema-v10-rc19-draft.sql`: `people`, `people_credits`, `people_follows`, `favorites`, `notifications.mode` / `archived_at`.
- **Settings schema:** new sections `ui`, `people`, `favorites`, `home`; new keys in `library` (design, cardStyle, hoverCard, sort, unwatchedBadge), `following` (design, newSince, newSinceReset), `party` (enabled, network, reactions, missingEpisode, waitForAll, keepChat; guestControl default → host), `player` (streamWhileDownloading, streamSafety, miniPlayer, external, volumeBoostMax, cast), `reader` (spreads, timeEstimate, readWhileDownloading, novel), `downloads` (groupBySeries, autoPriorityNext, readyAt), `search` (recent, libraryFirst), `storage.favourites`, `notifications.inbox`, `intake.dropAnywhere`. Each with its Rust field.
- **Roadmap:** `ROADMAP-PHASES.md` §8 places F149–F174 in phases 1, 2, 3 and 5.
- **Build docs:** RC-19 notes in 06, 06b, 07, 08, 09, 10, 11, 18, 19, 21.
- **Prompt:** `REIMPLEMENT-PROMPT-v1.16.md`.

---

## v1.15 · 13 Dec 2026 — RC-18: Library, Following, sidebar sub-menus, kaomoji, blur strength; the approved backlog in phases

**Why:** Yassett asked (t95u–t100u) for a livelier Library and Following, sub-menus, Mihon-style kaomoji, more blur, and approved a long backlog (streaming, safety, formats, the most complete player, external players, light novels, Home life, global music, Journal, People, Discover, tracker extras, Kitsu, LAN sync, reading aids; casting, volume boost and accessibility last). t101u: "Yeah, go ahead".

### What changed

- **Design RC-18** (`design/rc-18/enten-rc18.html`): F113–F119. Contract `reference/library-following.md`.
- **D-60** blur strength (Small 4 / Medium 8 / High 14 px, default High; High may soften hero backdrops; still a pre-blurred still layer, opacity only).
- **D-61** iPhone / iPad out of scope (Milestone 22 and Arc 9 withdrawn).
- **D-62** RC-18 screen rules and keys (`library.view`, `library.groupFranchises`, `following.view`, `following.lastSeen`; sidebar groups in device UI state).
- **D-63** approved backlog **F120–F148** in seven phases (`ROADMAP-PHASES.md` §7; contracts `polished-features.md` §2.22):
  1. **RC-18 delta:** F113 Blur strength, F114 Library, redesigned, F115 Franchise grouping, F116 Following, redesigned, F117 Kaomoji empty states, F118 Sidebar sub-menus, F119 Follow a studio or author
  2. **Play and read while it downloads, safely:** F121 Malware hardening, F120 Watch or read while downloading, F122 File formats, F124 External players, F123 Player extras, F125 Reader auto-scroll and auto page turn, F126 Skip duplicate chapters, F127 Light novels (EPUB), F128 Custom covers
  3. **Home, library life and people:** F129 Home blocks, F130 Music, redesigned, with a global strip, F131 Journal screen, F132 Themed collections, F55, F133 People page
  4. **Discover and community:** F134 Discover, F135 Blended suggestions, F136 News feeds (RSS), F137 Community reviews
  5. **Trackers, import and sync:** F138 Review and notes sync, F139 MAL tags, priority and comments, F140 Tracker categories → collections, F141 Tracker episode offset, F142 Kitsu list import, F143 Kotatsu / Komikku import + CSV export, F144 LAN sync PC ↔ Android
  6. **Reading aids:** F145 Japanese reading aids
  7. **Last:** F146 Cast to a TV, F147 Volume boost, F148 Small accessibility touches
- **D-64** safety for streaming + the nine malware additions (antivirus on by default when a scanner is present).
- **Later list fixed:** subtitle download, debrid, Cloudflare / captcha / login sites, Suwayomi bridge, TypeScript authoring, out-of-process WASM host. "WASM plugins" removed from Later (F65 is approved). **Dropped for now:** extra sync services. **Not picked:** dual subtitles + Anki, local metadata editing.
- **OS unlock** confirmed as F33 `security.passkey` (note in `security-lock.md`).
- **Settings schema:** `theme.blurLevel`, `library`, `following`. **IPC:** `franchise_groups`, `following_overview`, `people_follows`, `people_follow_set` (`ipc.md`).
- **Prompt:** `REIMPLEMENT-PROMPT-v1.15.md` (RC-18 delta only).

---

## v1.14 · 12 Dec 2026 — RC-17.1: blur in transitions, small and conditional

**Why:** Yassett (t90u) asked why Enten can't have blur in animations and whether it is a Linux issue tied to specific versions; (t91u) agreed to a small point update instead of a full RC: allow blur on Windows and macOS on small elements at 2–6 px; on Linux keep fade and slide by default with blur as an opt-in setting, reading the WebKitGTK version at runtime; prefer a pre-blurred layer whose opacity alone animates.

### What changed

- **D-59** (supersedes D-46's blanket ban; D-54 still bans animated scale and shadow). Full text in `DECISIONS.md`.
- **F112 · Blur effects · v1.x:** Settings → Appearance → *Blur effects*: Auto / On / Off (`theme.blurEffects`, default `auto`).
- **Setting:** `theme.blurEffects` in `settings.schema.json`. The repo's `Settings` has no `appearance` section; `Theme` is typed with `deny_unknown_fields`, so it gains `blur_effects: BlurEffects` (`#[serde(default)]`). No migration.
- **IPC:** new read-only command `platform_info` → `{ platform: "windows" | "macos" | "linux" | "other", webkitgtk: { major, minor, micro } | null }` (`ipc.md`).
- **Design rules:** `design-system.md` motion line, SPEC-technical, `build/06b` note, AGENTS rule 18.
- **Prototype:** RC-17.1 (`design/rc-17.1/enten-rc17-1.html`): the setting, a prototype-only platform simulator, and the pre-blurred fade-in on the Setup step swap and the Recap card entrance. New `blur-check.mjs`.
- **Prompt:** `REIMPLEMENT-PROMPT-v1.14.md` (only this delta).

---

## v1.13 · 12 Dec 2026 — RC-17: the road so far comes alive, and a Recap story

**Why:** Yassett (t89u): "can we improve this component and make it more dynamic, has a 'hovered item aware decorations', and even more dynamic variants, also, let's add a 'Recap' functionality on this session, that makes a really well animated 'Spotify Wrapped' like animation/thing". The component is Stats → *The road so far* (道).

### What changed

- **Design RC-17** (`design/rc-17/`): Stats → *The road so far* lights up toward the cover you hover, focus or tap (the road fills to it, neighbours lift, the month label is underlined, a detail chip shows units · hours · score · status, the rest dims, an ink ensō circles the stop) and has four layouts: **Road**, **Mountain path**, **Seasons**, **Constellation**, with draw-on entry and gliding changes. **Recap 2026** opens a nine-card full-screen story at `#/Stats/recap`.
- **New IDs:** **F109** road variants + hover (v1.x), **F110** Recap story (v1.x), **F111** Recap share image (Polished). All with Milestone 20.
- **New contract:** `reference/stats-road-recap.md` (layouts, decorations, cards, controls, look, data, aggregation SQL, settings, tests).
- **IPC:** `stats_road`, `stats_recap`, `stats_recap_export` (`ipc.md`, Milestone 20). No new table, no migration.
- **Settings:** `stats.roadVariant` (`auto` · road · path · seasons · stars), `stats.recapAutoplay` (default on).
- **Decision:** D-58. Updated: `polished-features.md` §2.19, `SPEC-technical.md`, `build/20-stats-recap.md`, `human/SPEC.md`, the roadmaps, `AGENTS.md`, `OVERVIEW.md`, `STATUS.md`, `design-system.md`, READMEs.
- **Prompt:** `REIMPLEMENT-PROMPT-v1.13.md` (same order as v1.12, plus the M20 part for F109–F111).
- **Checks:** new `road-check.mjs` and `recap-check.mjs`; contrast adds the Recap pairs.

---

## v1.12 · 12 Dec 2026 — RC-16: single user (no profiles), passive port check, configurable disk reserve

**Why:** Yassett (pt87u): "Remove the profile thing, I don't see it useful when from the beginning Enten is a single main user app", and he answered the open questions: the shortcuts are fine (`Ctrl+Alt+E` / `Ctrl+Alt+P`), and the disk-guard reserve should be configurable, 15 GB by default.

### What changed

**Decisions (D-55 … D-57, `DECISIONS.md`; D-57 also records that the scale effects stay and that the prototype is a base, not a pixel-perfect clone)**
- **D-55 · Enten is a single-user app.** Profiles are removed completely: the picker and "Who's watching?", the Profile screen, household management, profile PINs, per-profile 18+ and library, the `profiles` / `library_membership` tables, every `profile_id`, `x-profileScoped`, overlay files, `profiles_*` IPC, `profiles.*` settings, the 0007 / 0008 profile migrations and Setup's name / colour / "other people" controls. Accessibility, download folders, device sync, Home layout, look and preferences are app-wide. The **app lock stays** as an optional PIN (no password mode, no per-profile unlock). Settings → **Devices** replaces Household. Supersedes D-48, D-49 and the profile parts of D-42…D-45 and D-47.
- **D-56 · The port check (F94) is passive.** The port is reachable when inbound peer connections were seen; none seen is a warning, never "closed"; UPnP / NAT-PMP status stays; no outside service.
- **D-57 · Confirmed:** `Ctrl+Alt+E` / `Ctrl+Alt+P` (F107) and D-50 (Network as the 11th Settings group). **New setting:** `storage.reserveGb` is user-configurable in Settings → Downloads → Disk guard (default 15, min 5, max 500, step 5).

**Features:** F63 and F91 withdrawn. F90 is Setup → **Lock** (None / PIN). F92 is lock settings (Security) plus Devices. F94 passive. F102 configurable.

**Contracts**
- `reference/security-lock.md` (new; replaces `security-profiles.md`): the PIN-only lock, triggers, recovery, the single 18+ switch, what is app-wide, and **what to delete from the repo** (the `sessionStore` profile placeholder, `ProfileSwitcher`, `ProfileAvatar`, `SidebarProfile`, the lock screen's avatar and "Welcome back").
- `ipc.md`: lock commands are PIN-only (`lock_set_pin`, no `lock_set_secret`); every `profiles_*` command, `ProfileIsOwner`, `TooManyProfiles` and `enten:profile-switched` are gone; new `enten:lock-changed`; `net_check_run` is passive.
- `settings.schema.json`: no `profiles` object, no `x-profileScoped`, no `security.method` / `perProfileUnlock`; `storage.reserveGb` has `minimum 5`, `maximum 500`, `multipleOf 5`, default 15.
- SQL drafts: `schema-v10-profiles-lock-draft.sql` and `schema-v11-profile-sync-draft.sql` **deleted** (no 0007 / 0008); `schema-v7-profiles-music-draft.sql` renamed `schema-v7-music-draft.sql`; v4 polished, v7, v8 and v9 lost their `profiles`, `profile_settings`, `library_membership` and every `profile_id` (primary keys shortened). The next migration number is 0007, unreserved.
- `polished-features.md`, `SPEC-technical.md`, `human/SPEC.md`, the roadmaps, `AGENTS.md` (rule 18), `OVERVIEW.md`, `STATUS.md` (the "vs the code" table now says to turn the `sessionStore` profile placeholder into a plain lock session), `download-controls.md`, `music.md`, `sources-page.md`, `design-system.md`.
- `build/06b-setup-profiles-lock.md` → `build/06b-setup-lock.md` (lock only, no migration).

**Prototype RC-16** (`design/rc-16/`): no profile menu, picker, Profile screen or Household; Setup's fifth step is Lock; the lock screen shows the Enten mark and the pad; Settings → Devices; Network shows a passive port status and the connection check reads "Inbound connections on port 51413"; Disk guard has a 15 GB (5–500) stepper; `?g=household` redirects to Devices. The map says F63 and F91 were withdrawn.

**Checks (RC-16):** `tools/verify-rc16.sh` (routes ×4, setup, lock, music, downloads, sources, system, contrast), `tools/migration-check.py` (real 0001–0006 + every draft, no `profile` anywhere), `tools/schema-check.mjs` (profile keys rejected, reserve 5–500). `profile-check.mjs` and `perprofile-check.mjs` were removed.

**Closed (t88u):** the decorative scale micro-interactions stay (D-57 d); no open questions are left. Also noted: the RC prototype is a design base and reference, not a pixel-perfect spec, and his repo's look wins.

**Zip:** `design/rc-15/` html and PNGs were archived out of the zip to stay under 25 MB; `design/rc-16/` is the canonical design.

---

## v1.11 · 12 Dec 2026 — RC-15: network, desktop and player features (F93–F108), no kids profiles, per-profile accessibility / folders / Home / sync

**Why:** Yassett (12 Dec 2026): asked what Enten is missing as a torrent app (t82u–t83u), then picked VPN guard, connection check, stalled release swap, peer blocklists, tray icon, download-finish behaviour and OS media controls, and asked to remove everything about kids profiles (t84u); then approved the rest of the list (proxy, laptop & metered, disk guard, seeding rules, qBittorrent import, start with the system, clipboard magnets, global shortcuts, Anime4K) and said go ahead (pt85u). Later the same morning (07:18 UTC-4) he decided that each profile has its own accessibility settings, download folder, device sync and Home layout.

### What changed

**Decisions (D-48 … D-54, `DECISIONS.md`)**: kids profiles removed (D-48; D-43/D-45 parts struck through); accessibility, download folders, Home layout and sync are per profile, with seeding of new profiles and the folder rules (D-49); where F93–F108 live in Settings, including the real app's new 11th group **Network** (D-50); merges — F102 ⊂ F21, F103 ⊂ F82, F93 formalises `bindInterface` / `killSwitch`, F101 supersedes `bandwidth.pauseOnMetered`, `desktop.autostart` / `desktop.closeToTray` replace the prototype's `general.*` keys (D-51); milestones (D-52); safe defaults (D-53); no blur, scale or shadow in transitions (D-54).

**New feature IDs (16)**: F93 VPN guard · F94 Connection check · F95 Stalled release swap · F96 Peer blocklists · F97 Tray icon · F98 When downloads finish · F99 OS media controls · F100 Proxy · F101 Laptop & metered · F102 Disk guard · F103 When sharing ends · F104 Import from qBittorrent · F105 Start with the system · F106 Clipboard magnets · F107 Global shortcuts · F108 Anime4K. MVP: F93, F97, F102, F103, F105; Polished: F108; the rest v1.x. Full specs in `polished-features.md` §2.17; table in `human/ROADMAP-PHASES.md` §4.9.

**New files**
- `build/04b-engine-network.md` — M04b engine follow-up: F93, F96, F100–F103, Settings → Network.
- `build/06c-desktop-integration.md` — M06c desktop integration: F97, F98, F99 (OS half), F105–F107.
- `reference/schema-v11-profile-sync-draft.sql` — becomes `0008_profile_sync.sql` with M11: sync tables keyed by `profile_id`.

**Changed files**
- `reference/schema-v10-profiles-lock-draft.sql` (0007) — no `kids` / `max_rating`; `home_blocks` rebuilt with `profile_id` and `UNIQUE(profile_id, mode, position)`; `torrents.profile_id` + index + `profiles_delete_torrents` trigger (torrents go to the owner; files untouched). Applied on top of the real `0001`…`0006` from `dd1dc2f`, then `0008`, in SQLite (`design/rc-15/checks/verify-migrations.txt`).
- `reference/settings.schema.json` — root `x-profileScoped` (`accessibility.*`, `folders.*`; Home and sync are tables); `accessibility.reduceMotion`, `announce`; `profiles.kidsMax` removed; `downloads.guardAutoResume`, `guardBlockStart`, `seedAction`, `seedPrivate`, `stalledAfterMin`, `stalledAction`; `storage.reserveGb`, `preflight`; `bandwidth.pauseOnMetered` deprecated; `intake.clipboard`; `player.anime4k`, `player.mediaControls`; new `network` (proxy, blocklists), `power`, `desktop` objects.
- `reference/ipc.md` — profiles without kids; `profiles_create` seeds, `profiles_delete` hands torrents to the owner; per-profile resolution paragraph; new sections *Network, power and seeding* (M04b / M07), *Desktop integration* (M06c), *Player* (M18); new errors and events.
- `reference/security-profiles.md` — new §00 (D-48, D-49); kids removed; 18+ chain 3 steps; scope table with no open rows; §5 no open questions; §7 RC-15 checks.
- `reference/polished-features.md` — §2.17 (F93–F108 with settings / IPC / DB / OS / acceptance; F90–F92 changes); network ledger rows (blocklist URLs, the opt-in outside port checker, the proxy).
- `build/06b-setup-profiles-lock.md` — no kids; D-49 tasks (overlay resolution, seeding, `home_blocks` / `torrents.profile_id`, switch applies accessibility / Home / folders), acceptance and tests; design → RC-15.
- `build/07-search-downloads.md` (+ F94, F95, F104), `build/18-player-libmpv.md` (+ F108, F99 player half).
- `AGENTS.md` — milestone map (06c, 04b; 07/18 notes), rule 18 (D-40…D-54), the download-controls rule without kids.
- `STATUS.md` — M06b revised, M06c and M04b rows, a v1.11-vs-code table (incl. `deny_unknown_fields` in `settings.rs` and the localStorage accessibility path).
- `human/SPEC.md`, `human/ROADMAP-MVP.md`, `human/ROADMAP-PHASES.md`, `design-system.md`, `download-controls.md`, `sources-page.md`, `music.md` — F93–F108, profile tabs, kids lines removed.

**Design**: `design/rc-15/` (in the zip only): `enten-rc15.html`, screenshots, checks (routes ×4 passes, setup, lock, music, downloads, sources, profiles, per-profile, system 116 asserts, contrast for 17 palettes, migrations, schema). `design/rc-14/` html and screenshots moved out of the zip to keep it under 25 MB (its README and checks stay).

### Code follow-up
Use `enten-rc15-implement-prompt.md` (next to the zip, and inside it as `REIMPLEMENT-PROMPT-v1.11.md`). Order: 06b (with D-48/D-49) → 06c → 04b → 07 → 18. Migrations: `0007_profiles.sql` (new file from the v10 draft) now; `0008_profile_sync.sql` with M11. F93–F108 need no migration.

## v1.10 · 12 Dec 2026 — profiles and the lock in Setup, a Profile screen, lock settings; the repo as source of truth

**Why:** Yassett (12 Dec 2026, GAP-20): the app has users, a profile switcher and a lock screen, but Setup, Settings and a profile screen don't use them; he is almost done with M06 at `dd1dc2f`, has 2 Setup steps, and there is a new icon. Follow-up (t81u): treat the current Enten code as the source of truth (e.g. the LISS FormStepper was dropped as too heavy) and make the new pages look like Enten. Design **RC-14** is canonical from this release.

### What changed

**Decisions (D-40 … D-47, `DECISIONS.md`)**: repo as source of truth (D-40); no FormStepper, the repo's light kit for new pages (D-41); seven-step Setup with *You* (D-42); Profile screen + Security / Household settings (D-43); lock method, triggers, wrong-try pause, profile-PIN unlock, curtain, honest forgot (D-44); the 18+ chain (D-45); no blur in transitions (D-46); icon v7.1, M PLUS fonts, migration 0007 next (D-47). D-14 narrowed.

**New feature IDs**: F90 Setup → You (MVP), F91 Profile screen (Polished; screen in the MVP shell), F92 Lock and profile settings (MVP). `polished-features.md` §2.16, index rows, roadmaps §4.8.

**New files**
- `build/06b-setup-profiles-lock.md` — new milestone between 06 and 07: Setup 2–6, migration 0007, `lock_*` / `profiles_*`, session-store swap, Security / Household, Profile screen, OS hooks, tests.
- `reference/schema-v10-profiles-lock-draft.sql` — becomes `0007_profiles.sql`; verified on 12 Dec 2026 by applying `0001`…`0006` from `dd1dc2f` and then the draft in SQLite 3.46 on an empty database (owner insert, owner-delete trigger, kids ≤ PG-13 check, empty `foreign_key_check`); a populated-database test is part of M06b.

**Changed files**
- `STATUS.md` — read at `dd1dc2f`; Setup 2/6, placeholder session store, no lock settings; M06b row; a v1.10-vs-code table.
- `security-profiles.md` — §0 (what RC-14 changed), §1.2 triggers table, §1.5 commands and keychain refs (`enten:lock`, `enten:profile:<id>:pin`, following `keychain.rs`), §2.4 the 18+ chain, §2.5 scope table, §5 open questions, §6 checks.
- `ipc.md` — registered list updated to the 36 commands at `dd1dc2f`; new *Lock and profiles* table and error variants.
- `settings.schema.json` — `security.method` (pin | password), `autoLock` (idle only, default 5), `lockOnStart`, `lockOnMinimize`, `lockOnSystemLock`, `perProfileUnlock`; `profiles.default`, `newLibrary`, `kidsMax`; wording.
- Setup without FormStepper in `build/06-theme-shell.md`, `design-system.md`, `SPEC-technical.md`, `human/SPEC.md`, `AGENTS.md` (dependency list and milestone map).
- `design-system.md` — the Enten kit (setting cards, rows, segmented, switch with a 75 % off track), the RC-14 screen index, the v7.1 icon.

**Design**: `design/rc-14/` (in the zip only): `enten-rc14.html`, screenshots, contrast for 17 palettes × light / dark / OLED (0 failures; the repo switch's 60 % off track fails 3:1 on light bases, RC-14 uses 75 %). The JKAnime example is labelled **WASM** now (was "script").

### Code follow-up
Use `enten-rc14-implement-prompt.md` (next to the zip). Migration: new file `0007_profiles.sql` only.

## v1.9 · 9 Dec 2026 — sources and extensions revised; docs moved into the repo

**Why:** between 6 and 9 Dec Yassett asked for manual installs of sources (including non-torrent sites like JKAnime), rejected JavaScript / QuickJS sources for security and public perception, asked how Mihon does it, picked WASM and `.enten`, and set the order: torrents first, then JKAnime, Cloudflare later. v1.9 writes those decisions into every doc, removes the contradictions, and makes the set easier to follow. No new feature IDs and no new design (RC-13 stays canonical).

### What changed

**Decisions (D-30 … D-39, `DECISIONS.md`)**
- QuickJS / JavaScript sources are withdrawn (D-30). F65 is now **WASM sources**; F66 resolvers are WASM too.
- Two tiers (D-31): Tier 1 JSON manifests (`rss`, `torznab`, `json`, `html`, now with `kind: "ddl"` for direct downloads); Tier 2 **`wasm`** — a wasmtime component, host functions only, no WASI, fuel + epoch + memory limits, compiled locally.
- The package is a signed **`.enten`** zip (D-31/D-32). Unsigned manual installs are allowed behind a strong warning; signed packages pin the author key; repos pin their key; new hosts always ask again.
- Authoring: Rust SDK + `enten-source` CLI first, TypeScript later (D-33); generic theme parsers that name no site (D-34).
- Order (D-35): finish torrents, then JKAnime (v1.x Arc 4). Cloudflare / captcha / login sites deferred; download-first stays (D-36).
- Words (D-37): *extension* = the installed package; *source* = one site inside it. Manifest `type: "extension"` is renamed **`wasm`**.
- Install from a file (D-38): pick or drag `.enten`, `.json`, `enten-sources.json` or a repo index; everything goes through one preview / permission sheet.
- The docs live in the repo's `docs/` and each release replaces them; designs live only in the docs zip (D-39).

**New files**
- `docs/STATUS.md` — what is built, per milestone, checked against HEAD `55cd5e6`.
- `docs/DECISIONS.md` — every settled decision with its date and where it came from.
- `docs/CHANGELOG.md` — this file (the version history that used to sit in `README.md`).
- `docs/reference/enten-package.md` — the `.enten` package, signatures, WASM contract and limits, host functions, WIT worlds, install sheet, trust rules, planned IPC and errors.
- `docs/reference/extensions-research.md` — the Mihon / Aniyomi research (background, not a contract).
- `docs/reference/schema/examples/wasm-torrent.json` (was `extension.json`) and `wasm-ddl.json`.

**Removed files**
- `docs/reference/schema/examples/script-source.js` and `resolver.js` (JavaScript sources are withdrawn).
- `docs/reference/schema/examples/extension.json` (renamed to `wasm-torrent.json`).

**Schemas (all changes additive: every manifest valid in v1.8 is still valid. Verified 9 Dec 2026: with v1.9 in the repo, `cargo test` = 58 passed, 1 ignored, 0 failed)**
- `source-manifest.v1.json`: `type` adds `wasm` (keeps `extension` as a deprecated alias); new `kind` (`torrent` | `ddl`); `author`, `contentWarning`; `wasm.abi` adds `enten:anime-source@1`, `enten:manga-source@1`; capabilities add `latest`, `episodes`, `chapters`, `links`; fields add `link`, `episode`, `quality` (a `ddl` manifest maps `link` instead of `magnet`).
- `repo-index.v1.json`: `type` adds `wasm`; `package`, `packageSha256`, `hosts`, `contentWarning`; `wasm` entries must carry `package`, `packageSha256` and `hosts`.
- `examples/ddl.json` rewritten as a valid `json` + `ddl` manifest; `index.min.json` gains a package entry; `schema/README.md` rewritten.
- `schema-v5-sources-draft.sql`: no `script` kind; `script_sha256` → `package_sha256` + `signer_fp`. `schema-v9-sources-page-draft.sql`: `script_sha256` → `package_sha256`. `settings.schema.json`: wording.

**Edited docs (wording and contracts brought in line)**
- `README.md` — now the start-here index (what to read, in what order, for a person and for an agent).
- `AGENTS.md` — points to `STATUS.md` instead of a stale repo table; warns about the schema files the code embeds; settled decision 9 (QuickJS) marked superseded; new rule 17 for sources and extensions; Milestone 17 renamed; the long design-history paragraph shortened.
- `OVERVIEW.md` — new extension diagram (file / feed / repo → one sheet → Tier 1 or Tier 2), status and doc map updated.
- `reference/sources.md` — words, what is built, `wasm` type, install from a file, the WASM tier, a rewritten direct-download section (Tier 1 or Tier 2), WASM resolvers.
- `reference/SPEC-technical.md` — 1.9 header; F65/F66 rows; type table (`wasm`, `kind`); §18.9 points to `enten-package.md`; §6.7 and §19 "Later" rows.
- `reference/polished-features.md` — F64–F66 and F79/F85/F86 wording; new §2.15; risk 12.
- `reference/sources-page.md` — new §4a *Install from a file*; QuickJS / script wording removed; IPC rows and an acceptance item.
- `reference/ipc.md` — lists the 33 commands registered today; marks the rest *planned*; resolves the duplicate `repos_add` (the built `{ url, confirmUnsigned? }` is the contract; the trust tick is UI-side after `repos_preview`); adds `intake_*` (built) and the planned `sources_read_file`, `sources_install_package`, `sources_permissions`.
- `reference/mihon-compat.md` — `entenUrl` packages are manifests or `.enten`; Aniyomi mapping wording.
- `reference/README.md` — complete file index, grouped; which files the code embeds; built migrations vs drafts.
- `human/SPEC.md`, `human/EXTENSIONS.md` (new §12), `human/ROADMAP-POLISHED.md`, `human/ROADMAP-PHASES.md` — friendly wording of the same changes.
- `build/03-sources.md` — status note; tasks 11 (rename) and 12 (install from a file); acceptance item.
- `build/17-source-kit.md` — rewritten: spike → wasmtime host → `.enten` with code → SDK/CLI → HTTP transfers → WASM resolvers → Safety+.
- `MERGE-NOTES.md` — v1.9 entry.

### Code follow-up

Only one v1.9 change touches code that already exists: **the manifest type `extension` → `wasm`.** Everything else in v1.9 (WASM runtime, `.enten` with code, DDL downloads, resolvers, install from a file) is not built yet and is new work in its milestone. The re-implementation prompt for agents is kept outside the repo (in the docs zip, next to `docs/`).

Where `extension` lives in code today (HEAD `55cd5e6`):

| File | What to change |
|---|---|
| `src-tauri/src/sources/types.rs` | `SourceType::Extension` → `SourceType::Wasm`, with `#[serde(alias = "extension")]` so old manifests still parse; it serialises as `"wasm"` |
| `src-tauri/src/sources/manifest.rs` (~line 136) | the guard (error code `unsupported_source`, "not supported yet (Milestone 17)") checks `SourceType::Wasm`; message says "WASM sources" |
| `src-tauri/src/sources/adapters.rs` (~line 161) | match arm → `SourceType::Wasm` |
| `src-tauri/src/sources/persist.rs` (~lines 451, 470) | write `"wasm"`; read both `"wasm"` and `"extension"` as `Wasm` |
| `src-tauri/migrations/0005_source_type_wasm.sql` (new) | rebuild `sources` so the CHECK is `type IN ('rss','torznab','json','html','wasm')` and `UPDATE … SET type = 'wasm' WHERE type = 'extension'`. **Never edit `0001_init.sql`.** Follow SQLite's 12-step table-rebuild procedure (foreign keys off, copy, drop, rename, recreate indexes and triggers, `foreign_key_check`) |
| `src/api/Sources/index.ts` (line 7) | type union `… \| "wasm"` instead of `"extension"` |

Checks:
1. `cd src-tauri && cargo test` — all existing tests pass (58 passed + 1 ignored at HEAD `55cd5e6`, checked 9 Dec 2026 with the v1.9 docs), plus new ones: a `type: "wasm"` manifest and a `type: "extension"` manifest are both refused with the same `unsupported_source` "not supported yet (Milestone 17)" error; `persist` round-trips `Wasm` as `"wasm"` and reads a legacy `"extension"` row; the migration turns an `extension` row into `wasm` on a database created by 0001–0004.
2. `bun run typecheck` and `bun run lint` pass.
3. `rg -n "Extension\b|\"extension\"" src-tauri/src src` finds only the serde alias, the legacy read in `persist.rs` and comments.
4. Later, once no stored data uses it: drop `extension` from the schema `type` enum (a docs change; the code then keeps only the alias).

Do not, in this change: add wasmtime or any script engine; bundle any source; create or name a public repo; touch unrelated UI files.

### Open (for Yassett)
- Exact WASM limits and the wasmtime binary-size cost per OS — decided in the Milestone 17 spike.
- Whether *install from a file* (Tier 1 only) is built now with the Sources page work, or waits for Milestone 17. The docs place it in Milestone 03 task 12 / the Sources page, "when scheduled".
- The RC-13 prototype still labels the JKAnime source "script"; read it as "WASM". No design change was made in v1.9.

---

## Earlier versions (condensed from the old README)

- **v1.8 · 5 Dec 2026** — design **RC-13**: the Sources page (F83–F89: health, order and *Search asks*, repositories you look inside before you trust, per-source sheet, Move titles, Share your list, comfort). `sources-page.md`, `schema-v9-sources-page-draft.sql`, six `sources.*` settings, IPC additions.
- **v1.7 · 4 Dec 2026** — design **RC-12**: F82 Download controls on the Downloads page. `download-controls.md`, `schema-v8-download-controls-draft.sql`, keys under `downloads`, `bandwidth`, `directSources`, `storage`, `notifications`.
- **v1.6 · 4 Dec 2026** — design **RC-11**: Search redesigned; F33 lock and F63 profiles (`security-profiles.md`); F80 Music and F81 theme playlists (`music.md`); `schema-v7-profiles-music-draft.sql`.
- **v1.5 · 4 Dec 2026** — design **RC-10**: Following, Library, Downloads redesigned; F68 ready-made Home sections; F16 Continue fixed in sandboxed viewers.
- **v1.4 · 4 Dec 2026** — design **RC-09**: History journal (F19/F72), For you shelf (F57), Setup fixed end to end (F16). No new IDs.
- **v1.3 · 3 Dec 2026** — Yassett's decisions: F73–F79 phases, SeaDex opt-in, filler from own marks + user lists, QuickJS for F65 (*withdrawn in v1.9*). Design **RC-08** (Stats, Calendar, ink-tide transition), 17 palettes.
- **v1.2 · 3 Dec 2026** — F73–F79 (SeaDex, season planner, watch order, filler guide, calendar views, stats profile, direct source on the Series page); Frieren v2 + Journey palettes; design **RC-07**.
- **v1.1 · 3 Dec 2026** — F64–F72 (direct-download / script sources and resolvers, Plan to Watch on Search, Home section builder, OLED, search filters, Library list + bulk, History filters + CSV); Frieren palette; design **RC-06**.
- **v1.0.2** — design **RC-05**: every feature F1–F63 clickable; eleven palettes; PascalCase routes; 淵天 icon.
- **v1.0.1** — Yassett's own repo-docs edits merged (`MERGE-NOTES.md`).
- **v1.0** — F35–F63 specified; the MVP grows only by F3 open-in-Enten, F35 and the F36 slice.
- **Before v1.0** — F31 Safety Check, F32 Configurable Home, F33 Security & privacy, F34 Mihon compatibility; designs RC-03.1 and RC-04.
