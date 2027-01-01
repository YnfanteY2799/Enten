# Library, Series and playback (M08) · docs v1.17

> **Contract for Milestone 08, approved by Yassett on 25 Dec 2026.** Decisions: sharing, filing and `Unsorted` (**D-76**), scope (**D-77**), Share (**D-78**), one Library (**D-79**, **D-80**, **D-82**, **D-83**, **D-84**, **D-85**, **D-86**), seven more things for it (**D-87**), sixteen more (**D-88**). Commands and types: [`ipc.md`](ipc.md) → *Library, series, progress*. Tables: [`schema-v11-library.sql`](schema-v11-library.sql) (migration 0018; it has shipped, so later changes go in the next free number: 0019 is Home's widgets). Screens: [`library-following.md`](library-following.md), [`rc19-screens.md`](rc19-screens.md), SPEC-technical §3.4, §5.1, §10.

## 1. Filing

A finished download goes from quarantine **straight into the library**. `<app data>/completed` is no longer used.

1. The Safety Check passes. Until the files are filed the row stays `scanning`.
2. **Which series:** the one the download was got for (`torrents.series_id` / `http_transfers.series_id`), else F2 matching on the release name. A name with marks on its letters that AniList finds nothing for, like `Pokémon`, is asked for again without them. Confidence ≥ 0.85, or the user's own pick, counts as sure. AniList has an entry per season, so a release that names a season above 1 only matches an entry that names the same one; without it, the release goes to `Unsorted`.
3. **Where:**

| File | Goes to (under `folders.<mode>`) |
|---|---|
| Episode | `{Title}/Season {season:02}/{Title} - S{season:02}E{ep:02} [{group}][{res}].{ext}` |
| Volume | `{Title}/{Title} v{vol:02}.{ext}` |
| Chapter | `{Title}/Chapters/{Title} c{ch:03}.{ext}` (decimals kept: `c170.5`) |
| Folder of images | `{Title}/Chapters/c{ch:03}/`, or `{Title}/{Title} v{vol:02}/` for a volume; file names kept. Each image has its own `files` row |
| A film, or a series of one unit | `{Title}/{Title} [{group}][{res}].{ext}` |
| Subtitles | Beside their video, with its new name |
| Anything else in the torrent | `{Title}/Extras/`, relative path kept |
| No sure series | `Unsorted/{release name}/`, names and folders kept |

- `{Title}` is AniList's English title, else the romaji one. A title of the user's own is only for showing (§6.5): no file is named by it.
- `{season}` is the one in the release name, else the one in the series' own title (*Season 2*), else 1. The episode number stays as released; Enten does not guess at absolute numbering.
- An empty tag leaves no brackets. Characters Windows refuses, trailing dots and spaces, and reserved names (`CON`, `NUL` …) are replaced on every OS. The title is shortened when the full path would pass 240 characters.
- An existing file is never overwritten: the new one gets ` (1)`.
4. **How:** a rename on the same drive. On another drive: copy to a temporary name beside the target, compare size and hash, rename, then delete the source. The disk guard (F102) is asked first.
5. Each file gets its `files` row just **before** it moves, with `missing_at` set; the mark goes once the file is there. A crash halfway continues where it stopped, and only what is not filed yet is checked again.
6. The series joins the library as *Watching / Reading* if it is not in it. A planned series becomes *Watching / Reading* when its first unit is **started**, not when it arrives.
7. `enten:download-completed` then carries `seriesId` and `unitIds`.

**If filing fails** (folder missing, disk full, no permission) the files stay in quarantine, the row becomes `error` as `filing: <reason>`, and *Try again* is `torrent_resume` / `direct_resume`: nothing is downloaded again, and the VPN guard does not hold it back.

**Never moved or renamed:** files the user put in the folders, and files imported from qBittorrent. They are linked where they are.

**Once, on the first start with M08:** everything in `<app data>/completed` is filed by these rules, then the empty folder is removed.

## 2. Sharing

Off by default. `downloads.shareWhenDone` (default `false`) replaces `downloads.stopWhenDone`, which is dropped when settings load, so existing installs stop sharing too.

- **On**, or `share: true` for one download: the torrent is shared **from the library file**. No second copy, no link. `seedRatio`, `seedHours`, `seedAction` and *Share until* work as before.
- **Off** means sharing ends when the download finishes. While it downloads, a torrent still uploads pieces: that is how BitTorrent works, and Settings says so.
- **Private trackers** follow the same switch. The add sheet warns that the tracker counts the ratio and offers *Share this one*. `seedPrivate` still means: once shared, a private torrent ignores the goal.
- **qBittorrent import** keeps its own choice: *Keep seeding* writes `share` for those torrents. Imported torrents already sharing when M08 first starts keep sharing.
- A shared file that is deleted or changed stops that torrent's sharing. The rest of the library is untouched. A file renamed in the library keeps being shared: the next scan updates its path.

**How (checked 25 Dec 2026 with librqbit 9.1.0 on Windows):** a session-wide storage factory maps each torrent file to `files.path` through `files.torrent_file_id`, and falls back to librqbit's own storage for a torrent that is not filed. Bits of a shared torrent that the library does not have (files left out, shared pieces) sit in `<app data>/shared/<infohash>`, and go when sharing ends. It opens files read-only. It must report itself as `FilesystemStorageFactory` in `is_type_id`, because the JSON session refuses any other storage. A two-file torrent, moved and renamed with its download folder deleted, was shared to a second client with identical bytes, after a restart, and after a rename while sharing. Also tested in the build: a torrent with only some files selected, and a file open in another program while shared. **Still to test:** padding files.

### 2.1 Share a file (D-78)

*Share* on a library file gives a magnet link to send to someone. `share_create` picks one of two ways:

| The file | What Share does |
|---|---|
| Came from a torrent | Gives that torrent's **original** magnet and shares it from the library. The link joins people who already share it |
| Placed by hand, a direct download, or its torrent left the list | Makes a **new** torrent of that file (or folder of images). A new torrent has nobody else in it: only this computer has the file until someone finishes it |

- **Where:** *Share* beside *Watch* on the Series page, in the menu of an episode, chapter, volume or extra file, and in the Library in quick edit, on a line of the List and in *A look inside*. It is there when a file of the series is here. The dialog has a list to pick which file; it starts with the next one, or the one its menu was opened on.
- One file at a time. A new torrent has no tracker: people find it through DHT, so with `downloads.dht` off it answers `share_needs_dht`.
- A file from a private tracker answers `share_private`: its magnet does not work outside the tracker. *Share after it finishes* still works for it.
- It is shared until the user stops it (`seedUntil: "never"`): from *What you share* in the Library, from *Share* on that file, or from Downloads › Sharing (§6.10). Removing a **new** torrent never deletes the library file, even with *delete files*. The original torrent brought its files, so removing it with *delete files* deletes them.
- Enten sends the link nowhere: no index site, no upload. Whoever has the link can download the file.
- The dialog says, before it makes the link: Enten has to stay open; one of the two sides needs an open port; it is not private (others in the torrent see this computer's IP address, and DHT records it); the user is the one distributing the file.

## 3. Scan

*Built 26 Dec 2026 (`library/scan.rs`, `names.rs`, `sorting.rs`, `service.rs`).*

- Runs at launch, on *Scan now*, and 2 s after the last file-system change in either folder. While something keeps changing (a long copy) it runs once a minute.
- New files are parsed and matched like downloads, but only **linked**: a scan never moves, renames or deletes a file the user placed. Without a sure match they are listed as *Unsorted* wherever they are.
- A file that is gone gets `missing_at`; it is not forgotten. One that turns up elsewhere with the same hash keeps its row, with its series and unit.
- A folder that cannot be reached (drive unplugged) marks **nothing** missing; the scan names the mode in `offline`. Enten looks for it again every 30 s and scans when it is back. The same goes for a single subfolder it may not read. On Linux and macOS a folder that is suddenly empty counts as a drive that is not mounted.
- Playable: `mkv mp4 webm avi mov m2ts ts m4v`. Readable: `cbz zip cbr cb7 pdf epub` and folders of images. Other files are ignored unless a download brought them. Hidden files and folders (a dot in front) are skipped.
- **A folder of images** is a chapter when no book is beside the images, and the folder has a number (`c012`, `Chapter 12`, `012`) or holds three images or more and no other folder. Anything else is a cover.
- A series the user removed from the library stays out: its new files are linked to it, and it does not come back by itself.

**What a file is called.** The file name decides. When it starts with its number (`01 - The Journey.mkv`, `S01E04.mkv`, `Episode 05.mkv`) or has no title, the nearest folder that names a series does. Folders that only sort are passed over: `Season 02` (which gives the season), `Chapters`, `v05`, `Movies`, `Downloads` and the like. What is in `Extras`, `Specials` or `Season 00` belongs to the series and is no episode, and the folders inside it (`Extras/NCOP`) name no series. The title of an episode or a chapter after its number is not part of the series (`Frieren - 03 - A Real Hero`, `Vagabond c014 - The Duel`). A name with a title that AniList is not sure of asks the folder too (§6.13-5), and a CBZ can say its series, chapter and title itself (§6.13-6). A folder can have an info file that names its series without AniList (§6.13-7).

**When matching is tried.** Launch and *Scan now* try every file without a series; a change in the folder tries only the new and moved ones. AniList answers one name every two seconds, so *Scan now* answers after 10 s at most and the rest arrives through `enten:library-changed`. When AniList does not answer, the user's own picks still work and the next launch or *Scan now* asks again.

**Unsorted:** the files without a series have a page of their own (§6.18), and *3 files need a series* leads to it. A chapter made of images is one line. *Pick series* (`library_match`) links the files, remembers the pick for their names (`series_aliases`; a season above 1 apart from the first), and files those that came from a download, with their subtitles. For files the user placed, or moved out of where Enten had put them, it only links. A file that is open in a player is linked and stays where it is.

- It also **corrects** a file that has the wrong series. The old series leaves the library when nothing else had put it there: no other files, progress, score, tags or favourite.
- An unsorted download is filed by itself once its series is sure.

**Limits**

- A shared file that was renamed **while Enten was closed** keeps its row, but its torrent stops sharing: librqbit opens it before the scan. *Share* starts it again.
- Pages placed by hand have no hash. A moved page is found by its name, size and date.
- Files that are only in the cloud (OneDrive) are not read, because reading one downloads it. They have no hash either.
- While Enten runs, it holds the folders it watches. Windows may say that a USB drive with one of them is in use.
- Some network drives do not report changes. Launch and *Scan now* find them.

## 4. Units and progress

| State | When |
|---|---|
| `watched` | completed (*read* in manga) |
| `in_progress` | started, not completed |
| `on_disk` | a file that is not missing |
| `downloading` | a download that is not finished has it |
| `upcoming` | not out yet |
| `missing` | out, and none of the above |

The first that fits wins, in this order: watched, in progress, on disk, downloading, upcoming, missing. `file` and `download` are sent too, so a watched episode still shows that it is on disk. *Available* is `missing` plus a release in the page's own search results; Rust does not send it.

- Units come from AniList's count, the files on disk, and the next airing. A count AniList does not have (most ongoing manga) shows only what is known.
- Watched at `player.watchedAt` (default 85 %), or where the ending starts when the file's chapters say so.
- Progress is written at most every 5 s and once when the player closes. `history` gets `started` once per sitting and `completed` once.
- *Mark watched / read up to here* (F163) and *Remove* wait for the undo toast, then run (`removeLater`).

## 5. Player

- `player.external.kind` is `none` until the user picks. The first *Watch* lists what `player_detect` found, and the choice is saved. *Open with* on a series saves one for that series.
- Started directly by path with an argument list: never through a shell or the OS file association (D-64 c). Only a file that is in `files`, is not missing, and did not fail Safety.

| Player | Follows playback | Order |
|---|---|---|
| VLC | HTTP on `127.0.0.1`, a free port and a random password per launch, every 2 s | First: it is on the build machine |
| mpv | JSON IPC over a named pipe / socket | Second |
| MPC-HC / BE | Window messages (`/slave`), Windows only | Third; same |
| IINA | mpv's IPC | Written, untested without a Mac |
| PotPlayer | Its window is asked where it is (`WM_USER`, `player/pot.rs`), Windows only | Fourth; tested with a stand-in only |
| custom | Only knows when it closes | Asks *Finished episode 27?* |

- **PotPlayer** has no official words for this; Enten uses the numbers that remote controls for it use: `0x5002` the length, `0x5004` where it is, `0x5006` whether it plays. It counts only while its title has the name of the file, or, when the user changed what the title shows, while the length is the same: by itself PotPlayer goes on to the next file of the folder. When it does not answer, the user is asked, as with *custom*.
- **Where the programs are:** the usual folders, and then what Windows knows (`App Paths` and `Applications` in the registry). A program the user shows Enten is kept for its player (`player.external.paths`), so a series can have mpv while everything else opens in VLC, each from anywhere.
- **Options of your own** for each player (`player.external.options`), such as `--fullscreen`. Enten's come after them, so the place is still kept.
- Without a position, closing the player asks, pre-answered from the time it was open against the episode's length.
- **Continue frames (F160):** the player takes the picture of the stop point (VLC's and mpv's snapshot commands), kept in `<app data>/images/frames`, replaced each time, deleted once the unit is watched. No ffmpeg. Proven with VLC. For MPC-HC, MPC-BE and PotPlayer, which give none, Enten takes it from the file with its own libmpv (Windows). Without a picture the row shows the banner. `home.continueFrames` turns it off.

*Built 26 Dec 2026 (`src-tauri/src/player/`, `src/components/session/parts/player/`).*

- **What was tested:** VLC 3.0.24 on Windows, for real: resume, position, pause, the ending chapter, a file with two episodes, the picture, folders with accents. mpv (10 Dec 2026 build) and MPC-HC 2.8.7 the same way on 27 Dec 2026, with portable copies; MPC-HC gives no picture. PotPlayer is not on the build machine: `player::tests::potplayer_is_followed` (`ENTEN_TEST_POT`) ran on 29 Dec 2026 against a small program that answers like it. MPC-BE, IINA and PotPlayer are written from their documentation and tested only against stand-ins.
- **MPC-HC / BE talk to a window of Enten's** that is never shown (`player/slave.rs`), so they open no port and Windows Firewall has nothing to ask. Only the first player that connects to it is heard. Their web interface is not used: by default it answers the whole network and lists folders of the disk.
- **VLC serves one page of Enten's own** (`now.json`), not its web interface, on `127.0.0.1` behind a password made for each launch. Nothing in the user's VLC settings changes. It is started inside that page's folder, because VLC cannot serve a path with an accent in it.
- **The picture** is taken every minute and on pause, with the user's own snapshot settings put back right after and VLC's text off for that moment.
- **When it counts as watched:** at `player.watchedAt`, or when a chapter named as the ending starts in the second half, whichever is first. Then the position is cleared and every episode in the file is marked.
- **What is written:** the position every 5 s and when the player closes. Closed within 5 s leaves no trace. History gets `started` once per sitting and `completed`, with the player's name.
- **A player that cannot be followed** asks when it closes, unless it was open for less than a minute. The likely answer is the filled button; closing the question writes nothing.
- **The same file twice** starts nothing: the dialog that says what plays comes back.
- **The first *Watch*** shows the players found, *Another program...*, and where to get VLC when there is none. A program chosen by hand is recognized by its name. Settings › Playback has the same choice, its arguments (`{file}`, `{start}`, `{title}`), the percent and the pictures.
- **The size of the picture** is the player's own. VLC takes none at all when it is asked for a smaller one through that page. Home shows it: §6.4.

## 6. Screens

- **Library:** one design, with cards you can edit (D-79, instead of the three of F154). Tabs, find, filter, sort and view are worked out in the page from one `library_list`. Card styles (F172), quick edit, badge and *aired* sort (F167). Franchise cards came with D-88 (§6.13-16). Collections are not shown until M22.
  Built 26 Dec 2026: §6.1, §6.5 and, how it looks now, §6.6 (D-80) §6.7 (D-82), §6.8 (D-83), §6.9 (D-84), §6.10 (D-85) and §6.11 (D-86).
- **Order of the favorites (F157):** the Favorites tab opens in *My order*. *Change order* makes it a list: drag by the handle, Space and the arrows, or the arrow buttons.
- **Series** `#/Series/:id`: SPEC-technical §3.4. A series card anywhere calls `series_open` first, which gives a series its id without adding it to the library. Built 26 Dec 2026: §6.2. Release options and *Get missing* use `search_query`; release comparison (F164) sets two or three of those results side by side, so neither needs a command.
- **Not shown until it works:** *Follow* (M09). *Read* opens Enten's reader ([reader.md](reader.md)).
- **Previously (F162):** after 14 days away from a started series: where you stopped, when, and the titles of the last three units you finished. No plot recap: AniList has no episode summaries, and the prototype's text is mock.
- **People (F149):** `#/People`, `#/People/:id`, reached from a series' credits. Initials and silhouettes, never portraits (AGENTS rule 10). Fetched when opened, cached 30 days. Following a person and alerts come with M09. Built 26 Dec 2026: §6.3.
- **Home and Search** built 26 Dec 2026: §6.4.
- **Home:** Tonight (F161) picks one unwatched thing on disk for *half an hour*, *an hour or two* and *a long night*, from known lengths (anime) or page counts (manga). *Welcome back* names the unit. Series cards open the Series page.
- **Search:** library matches first (F168, `search.libraryFirst`) and Plan to Watch / Read (F67).
- **18+:** with `security.hide18` on, Rust leaves adult series out of every answer here. With it off, matching may also ask AniList for adult titles.

### 6.1 The Library page

*Built 26 Dec 2026 (`src/components/pages/Library/`, `library/items.rs`, `edit.rs`).*

- **Address:** `?tab=`, `?q=`, `?show=`, `?format=`, `?tag=`, `?settings=1` (the gear, §6.8) and `?edit=<seriesId>`. View, sort, the badge and *The hero follows the card* are `library.*` settings; style, size and what a card shows are kept per mode. They are also in Settings › Appearance.
- **What it counts:** episodes or chapters; volumes when a manga has no chapters. Specials never count. A file with two episodes counts for both. A missing file does not count.
- **Quick edit:** status, score, heart, *Remove*. Status has Undo. *Remove* waits for the undo toast.
- ***Delete files too*** asks first, then sends the files to the recycle bin and stops sharing them. When a drive has no bin or a file is in use, the series stays and the page says so. Nothing is ever deleted for good.
- **Removing without deleting** keeps the files and the progress. Scans leave the series out until it is added again.
- **Keyboard:** the shelf is one tab stop. Arrows, Home and End move inside it, *E* edits the series. The hero stays with the card that has the focus until the mouse really moves.
- **Unsorted** groups the files of one release, so one pick links them all. What names the group is what AniList was asked for, not the name of each file: volumes often have a name of their own, as in `v08 - Gold & Silver v01`.

**Differs from the prototype until later:** the hero (now §6.9) offers *Watch* or *Resume* when the next episode is on this computer, or *Find*, which opens the Series page on that unit. A chapter that is here has *Read* since M10. No History link (M14), no franchises or Collections (M22). The hero shows facts in place of a synopsis: `library_list` has none.

### 6.2 The Series page

*Built 26 Dec 2026 (`src/components/pages/Series/`, `library/detail.rs`, `progress.rs`, `series/detail.rs`, `units.rs`).*

- **Address:** `#/Series/:id`, with `?u=28` (the unit the release picker is on), `&kind=volume` when it is not the counted kind, `?tab=volumes|specials|packs|extras` and `?compare=1`.
- **How you get there:** cards in the Library and on Home, the series over Search's results, a related series or adaptation. A series of the other mode switches the app over; switching mode by hand leaves for that mode's Library.
- **Units:** `complete()` makes a row for every episode, chapter and volume AniList counts. It runs once for the whole library when the app starts, then for each series as its facts arrive. A rule for every reader of `units`: a row does not mean a file.
- **AniList facts** are kept in `series.metadata_json.$.detail`. They are asked for again after 24 h, or when an episode has aired since. The page shows the old ones until then.
- **Main button:** *Watch E17*, or *Resume E17 at 12:30*; while it plays, where it is. Without a file it gets the best release; while it downloads it opens Downloads. A chapter that is here has *Read*.
- **Watching another episode:** the round button on its card, or *Watch*, *Resume* and *Watch from the start* in its menu. *More* has *Open this series with*, once a player is picked and there is another one.
- **Release options** asks the sources with `search_query` for the picked unit and keeps what is this series and covers the unit. The best is the first: a single release before a batch, then your sources' order, trusted groups and seeders. The quality switch narrows it. With two sources or more, the *Sources* list picks which are asked (`filters.onlySources`): the others get no request, so the card does not wait for them. The choice goes out when the list closes, holds for *Get* and *Get missing* too, and is kept on this device, one for anime and one for manga. *Get* goes through Safety and sends `seriesId`, so the file is filed here.
- ***Get missing*** lists what is out and not on disk, in one batch or one by one from mostly the same group. Safety looks at each; what it doubts is asked at the end.
- ***Mark up to here*** is in the menu of an episode or chapter. It shows at once and is written when the undo toast ends.
- ***These files are another series*** moves the files to the right one with `library_match`, which remembers the names.
- **Credits:** one row under the units: studio, staff, characters and their voices. Someone with two parts is there once. Each opens a profile (§6.3).
- ***Share...*** says what it means first (Enten stays open, a port, not private), then makes the link.

**Second round (D-89), built 27 Dec 2026:**

- **Your progress** is a card with the count, the time left, AniList's score and yours. The list below shows which ones: a track with one mark per episode said the same and was taken out (Yassett, 30 Dec 2026). − and + change the count by one, and pressing the number lets you type another. It is one change with one Undo once the pressing stops. A count higher than before marks the next ones; a lower one unmarks the last ones.
- ***Edit progress*** is a window with the shelf, the count, your score and the two dates, saved together with one Undo. What follows by itself is shown before saving, with the rules of `library/progress.rs`: the first one moves *Up next* to *Watching* and sets the start date, the last one of a series that has ended finishes it, and one fewer opens it again. A series that is not in the Library joins it. Marking an episode, or watching it to the end, still does all of this alone.
- **Your progress** is one card under the hero (`parts/{FactsStrip,ScoreScale}.tsx`, 31 Dec 2026), in three parts:
  - **The count,** with one more, one fewer and *Edit progress*.
  - **What helps to decide:** the time left, how many are on disk with *Get the missing*, a date to finish by in one press (or the date you set and what it takes a day), and when you were last here. The numbers follow the count while it changes, before it is saved.
  - **The score:** yours fills a scale from 0 to 10, AniList's is a mark on it, and the words say how far apart they are.
  - There is no chart of the episodes here. One was built and taken out the same day: the count and the list of episodes say it already.
- **The bar at the top** has the name (press it to go up), the parts of the page, the count, *Edit progress*, the shelf, the heart, *More* and the main button, with your progress as a line under them. What does not fit goes away; the name, the count and the main button stay.
- **A release you already have** is marked *You have it* and has *Play* where the others have *Get*; *Read* for a chapter; its percent while it comes down. It is found by the torrent that brought the file (`LibraryFile.infohash`), else by its name, or by group, resolution and size together. The comparison does the same.
- **What you have comes first** (Yassett, 31 Dec 2026): when the file that is here is one of the releases, the card shows only that one, with *Play*, and the others wait behind *Other versions*. Pressed, the card has everything: the quality, the sources, the order and the list; *Only the one I have* puts them away again. Another episode begins with its own. When the sources have a better one than yours, a line says which. When nothing is here, or no source lists the file, all of it shows at once.
- **The releases can be in another order**: the best, the most shared, the newest or the lightest first. It is kept on this device. The one you have stays on top.
- **A press on a release** opens its row: the whole name, who lists it, seeders and leechers, *Copy link* and *Open its page*. The same in *Batches*.
- **Asking the sources again** empties the list and shows Kaeru going through the drawers until they answer.
- **The column beside** is 416 px wide in a window of 1536 px or more and 360 px under that. The quality, the sources and the order stay in one row, whatever is picked. It folds card by card, or whole into a strip of icons while the page widens. What you fold is kept on this device, for every series. In a narrow window the cards are under each other and only fold one by one.
- ***Detailed info*** is one card for what was *On disk* and the list of facts: size and files, how many of those that are out, quality, group, folder and *Get missing*; studio or author, season, status, dates, next one, format, length, genres and other names; when you added, started and finished it and last watched it. A row without an answer is left out.
- **Episode cards** have a round check, *Play* or *Get* and *More* on the card. One that is not here is printed in dots, and fills in as it comes down. The next one says so.
- ***Synopsis*** is a section of its own, as wide as the page.
- **Three views** (Yassett, 30 Dec 2026), beside the order: **cards**, **list** (one row each, with its picture for an episode and everything that can be done with it; two columns in a wide window) and **numbers** (tiles in rows of ten, a hundred a page, five in a row when it is narrow: each state has its own look, and a key says which is which). The picked number is above them as a row with all its buttons, and stays in sight while the tiles scroll; it does not follow the pointer, which only brings up the name and the state. Two presses play or open it. *Select*, Ctrl and a press, or Shift for all between two, pick several, to mark them watched or not in one go, with one Undo; one that is not out yet is never marked as watched. Anime begins with cards and manga with the list. The view is kept on this device, one for each mode, also for *Specials*.
- **Only some of them** (31 Dec 2026): over the views, *All*, *To watch*, *On this computer*, *Not here*, *Watched* and *Not out yet*, each with its count. A button that would leave nothing or everything is not there, and with fewer than six there are none. The choice is in the address (`?show=todo`, `here`, `missing`, `watched`, `soon`), and is forgotten when nothing is left in it. With more than 24 a field finds by number (*12*), by several (*26-38, 44*) or by title. A title that the spoiler shield hides is not searched. Not for a series counted in volumes.
- **Two orders** (31 Dec 2026), kept on this device for each mode: *By number* and *By what is new*. The arrow turns the order around, and the menu beside it has both choices. What is new goes by the later of two dates: when it came out, and when its file came to this computer. AniList has no dates for chapters, so for those it is the first release of that chapter that a source lists. In this order each one says its date, *Out 14 Nov* or *Arrived 14 Nov*. Those of one day go by number; what has no date goes after them, and what is not out yet is last, whichever way it is sorted. Without a single date there is only the order by number.
- **They move to their new places** when the view, the order or the filter changes, or the grid gets another number of columns: the same episode glides from its card to its row or its tile, and one that was not there comes in from below. With reduced motion they are there at once.
- **Turning a page** glides to the height of the next one, and the page goes to the side it lies on. The window only scrolls when the top of the list is out of sight.

**After the second round (D-90), built 27 Dec 2026:**

- **The column beside has no scroll of its own.** Taller than the window, it moves with the page, down until its last card is in sight and up until its first is, so the wheel does the same wherever the pointer is. A press on an episode brings its release options back in sight without moving the page. An icon of the strip opens its own card and folds the others, for that visit.
- **Comparing is a window**, *Compare: Episode 17*. It opens from the card *Release options*, from the menu of an episode (*Compare with the best release*, or *Compare the releases* when you have none) and with `?compare=1`. The first column is your own file, also when no source lists it any more. A line on top says whether what you have is the best one; the same group and quality count as the same release. Up to three at a time, the best value of a row in green, and a row nobody has an answer for is left out. Each column has *Play* or *Get*.
- ***If you liked this, you would like*** is a row under *Before and after it*, at most 12 series: what people on AniList recommend for this one, the most votes first. Only the same mode and one entry per franchise, the earliest. Left out: what is already in *Before and after it*, what you finished or dropped, and 18+ when it is hidden. A card has its votes, the genres both share, its shelf when it has one, and *+* to put it in *Up next*, with Undo. It comes with the same request as the rest of the series, so there is none more; a series asked before this is asked once again. It is not F57, which is about your whole library and comes later.

**Differs from the prototype on purpose:** *Plan* becomes the shelf menu (Watching, Up next, Finished...) once the series is in the library; your score is stars; an episode's date is under its title; *Get missing* asks how before it starts; a manga's backdrop is its cover out of focus, so the text stays readable.

**Left out until later:** *Follow* (M09), trackers (M12), incognito (M14), Music and SeaDex.

**Known limit:** AniList has no chapter count for a manga that is still coming out. Its list has only what is on disk, and the picker shows everything the sources have.

### 6.3 People

*Built 26 Dec 2026 (`src/components/pages/People/`, `Series/parts/CreditsRow.tsx`, `series/people.rs` and `series/people/`, `trackers/anilist/people.rs`).*

- **Address:** `#/People?kind=staff&q=saito` and `#/People/:id`. Reached from a series' credits and from *People* under Library in the sidebar.
- **Who is kept:** the main studios, 18 staff roles (director, script, music...), and main and supporting characters with their Japanese voices. For manga, who wrote it (author) or drew it (artist), and the characters. Translators, letterers, assistants and background characters are left out. AniList sends at most 25 staff and 25 characters a series.
- **Where:** `people` and `people_credits`. When a series was asked about is in `series.metadata_json.$.credits.at`. A profile's works are in `app_state` under `people:<id>`, and dropped after 60 days without a new answer.
- **The index** counts only the library. The first time it is open, Enten asks about every series it has no credits for, eight in one request, so the lists grow while you look. After a failure it rests for a minute.
- **A profile** shows what comes next, the works in your library, who they work with there, then the works that are not in your library. AniList sends the 25 newest and the 25 best known; your own series are always there. A bio has no links, and what AniList marks as a spoiler is cut.
- **Modes:** the same human is one person in anime and another in manga. A profile of the other mode only offers to switch.
- **18+:** with `security.hide18` on, adult series are not shown and not counted, and someone who is only in those is not in the index.
- **No portraits:** Enten never asks AniList for the picture of a person or a character.

**Differs from the prototype on purpose:** no *Following* tab, *Follow*, hearts or alerts yet (M09, and `favorites_*` for people after M08); no *Founded* or birthplace; the works that are not in the library have their own section, because *In your anime* would not be true of them.

### 6.4 Home and Search

*Built 26 Dec 2026 (`home/tonight.rs`, `home/shelf.rs`, `library/order.rs`, `Home/parts/Tonight.tsx`, `Search/parts/PlanToWatch.tsx`).*

- **Continue (F160):** the picture the episode was left at, else the banner. One click on the card resumes it in the player; its name opens the series. Wide cards, the list and Spotlight have the play button. The other card styles open the series.
- **Tonight (F161)** is under the Continue row, and goes with it: no Continue section, no Tonight. It offers *30 min* (up to 30), *1–2 h* (45 to 120) and *A long night* (150 to 300 minutes): what you are in the middle of first, then the plan. Units have to be on disk, one after another. Each length gets a series of its own when there are enough. A length nothing fits says so; when none fits, Tonight is not shown. `home.tonight` turns it off.
- **Minutes:** an episode's own length, else 24. A chapter's pages at three a minute, else 7. A volume 60, and volumes count only when no chapter is on disk.
- **Plan to Watch / Read (F67)** on Search: *My order*, *Priority*, *Shortest*, *Newest*; a star; drag, Space and the arrows, or the arrow buttons; find releases; remove with Undo; *Start the next one*. It shows 12, or 4 beside results. Home shows the same list, and its order is the one set here. Removing takes the series out of the library; its files stay.
- **Library first (F168):** the series a search names are listed over the results, and their releases go first. Names are compared as whole words, by the English, romaji and Japanese titles.
- **Settings:** Settings › Playback has the pictures and Tonight. Settings › Sources & sync has the plan, library first and past searches (`search.*`).
- **Home is asked again** when the library changes. Missing files do not count as on disk.
- **qBittorrent import** with *Add them to the library*: each torrent's series is looked up after the import, one name every two seconds. When it is sure and the download is whole, its files join the library where they are (`origin` `import`); nothing is moved. When it is not sure, the torrent stays in Downloads only.
- **Manga:** *Start* in Tonight opens the reader (M10).

### 6.5 One Library, and cards you can edit (D-79)

*Approved and built 26 Dec 2026 (`src/components/pages/Library/`, `library/edit.rs`, `progress.rs`, `settings.rs`). Types: `ipc.md` and `settings.schema.json`.*

**One design.** *Original*, *RC-18* and *New* became one page. The switch at the top is gone, in Settings too. What stayed of each:

| From | Stayed | Went |
|---|---|---|
| Original | the pond, its sentence and the chart of the real shelf; the book card, as a sixth card style; the filters *Unwatched* and *Downloaded*; sort by size | its own tabs and its own sort |
| RC-18 | the tags | its poster: *Poster* already is one |
| New | the art that follows what you point at, the Favorites row and *My order*, card styles, views, sort | its wide hero |

**The page, from the top:**

1. Title, *Scan now*, and the notices (a drive that is away, files that need a series).
2. **Hero:** one ink card. Left: how the shelf stands, in a sentence. Right: the art of the series you left off at, with *Resume* or *Find*, the heart and *Edit*; it changes to the series you point at when `library.hoverCard` is on. Below, in the water: every series by how far along it is. In a narrow window the art goes under the sentence.
3. **Favorites** row. Not on the Favorites tab, and not while something is searched or filtered.
4. **Toolbar**, which stays at the top while you scroll: tabs, *Find in your library*, *Filter*, sort, view, *Edit cards*.
5. The shelf.

- **Tabs:** All, Watching / Reading, Finished, Up next, Favorites; *Paused* and *Dropped* only while they have something. The numbers are the ones of what is searched and filtered.
- **Find:** looks in every title of a series (yours, English, romaji, Japanese) and in your tags. In the address as `?q=`.
- **Filter:** unwatched, on this computer, still airing, format, genres and your tags. What is on stands beside the toolbar as chips you can take away, with *Clear all*.
- **Sort:** as now, plus *Recently added* and *Size on disk*.

**Edit cards** (now in the gear's sheet, §6.8) opens over the shelf, and the shelf changes as you choose. Saved for anime and manga apart:

- **Style:** Poster, Spine, Banner, Info, Minimal, Book. Each is drawn with one of your own series.
- **Size:** small, medium or large, for the Grid view.
- **What it shows:** next episode, progress line, count, year and format, genres, your score and Japanese title. The unwatched badge is here too, one switch for both modes. What a style has no room for is off and says why.
- ***Back to the start*** puts the mode's defaults back, with Undo.

**Edit a series** (`?edit=<seriesId>`) is a panel at the side. It opens from the pencil in quick edit, in the hero and in the list, with *E* on a card, and from *More* on the Series page. Quick edit stays for one-click changes.

- **Fields:** your own title, your tags (it offers the ones you already use), status, score, episodes watched, the dates you started and finished, the heart, and *Remove from library*.
- **Saving:** each change shows at once and is saved when you leave the field. Fewer or more episodes watched waits for the undo toast, because it changes many at once.
- **Your title is only for showing.** Folders, matching and searches keep AniList's names, so a nickname cannot break them. Empty: AniList's title is back. The folder name is `series_name` in `library/mod.rs`; the names a release is searched and matched by are `namesOf` in `Series/utils/releases.ts`.

**Settings** (`library.*`):

| Key | Values | Default |
|---|---|---|
| `cardStyle.anime`, `.manga` | gained `book` | poster, spine |
| `cardSize.anime`, `.manga` (new) | small · medium · large | medium |
| `cardShow.anime`, `.manga` (new) | list of `next` · `progress` · `count` · `facts` · `genres` · `score` · `native` | next, progress |
| `sort` | gained `added` · `size` | recent |

`unwatchedBadge`, `hoverCard` and `view` are as they were. `design` was taken out: an old settings file or backup that has it still opens, and the key is dropped when it is read.

**Commands:** `library_set` takes `title`, `tags`, `startedAt` and `completedAt` too; `units_set_done` is new. `LibraryItem` and `SeriesCard` gained the titles and dates the editor needs.

**No migration:** `series.title_user`, `library_items.tags`, `started_at` and `completed_at` have been in the database since 0001.

**Not in this:** your own cover picture (F128), changing several series at once (F71), collections and franchises (M22), and the switch of Following (M09), which keeps `following.design` until it is decided there.

**Done when:**

1. The page has one design, and settings and backups from before still open.
2. Everything in the table above that stays can be reached.
3. A change in *Edit cards* shows on the shelf at once and is there after a restart, for its mode only.
4. A series with your own title is still filed, matched and searched by AniList's names.
5. Each field of *Edit a series* is there after a restart, and a failed save is taken back and says so.
6. All of it works with the keyboard alone, in both themes, both languages, at 900 px and with reduced motion.

**Checked 26 Dec 2026.** 1, 3 and 5 in a copy of the app with its own data and an old settings file, before and after a restart; the failed save of 5 in the mocked preview. 4 by a unit test for the folder name, not with a real download. 2 and 6 in the mocked preview, with real keys and pointer. Not run: macOS and Linux.

### 6.6 The shelf over the water (D-80)

> **How it looks changed on 27 Dec 2026: §6.7.** What it can do is still this.

*Approved by Yassett and built on 26 Dec 2026 (`src/components/pages/Library/`, `series/facts.rs`, `settings.rs`). A clickable proposal with real series went with it; it is not part of the repo. It takes the place of the pond, the bar and the card styles of §6.5; *Edit a series* stays as it is there.*

**Why:** the page works, but it looks like any media app: a card in a card, a box of pills, the same poster in every slot. And three yes/no filters are not enough to find something in a large library.

**The page, from the top:**

1. **The stage** goes to the edges of the page instead of sitting in a card. The picture of the series you left off at, or point at, is printed in the mode's ink, gets its colour to the right, and lies upside down in the water. In the water stands every series, as tall as it is far along; the one shown is lit. With more series than fit, one column stands for several.
2. **The tabs** are words in Mincho on the page, not in a box, with their counts. Your own shelves come after them.
3. **The drawers** are the filter: one strip like a catalogue cabinet, with *find* first and then a drawer each for *Genre*, *Year*, *Length*, *How far*, *Yours*, *Made by* and *Score*. A drawer that is set says what it is set to, in ink, with a × to clear it. Pressing one opens it under the strip; the next one slides in from its side. *Esc* closes it. While the shelf scrolls the strip stays, lower.
4. **What came out:** how many series, *Clear*, *Keep as a shelf*; then *Order*, *Shelves*, *Cards* and *Pick for me*. *Cards* opens the eleven styles as small real cards, with the layout and *Edit cards* under them.
5. **The shelf.** Covers stand on a plank of ink. Its bright part is how far along the series is.

**Changing tab:** the brush line stretches from the old word to the new one and lets go, and the new word grows. Cards that leave drop off the shelf, cards that stay glide to their new place, new ones are dealt from the side of the tab you went to. About half a second. A second press does not wait for the first. With reduced motion everything is simply there. The stretching line goes into the shared `Tabs`, so every page with an underline has it; the cards are the Library's.

**Filters:** each choice has the count it would leave. A press is *with*, a second one *without*, a third one takes it away.

| Drawer | What is in it |
|---|---|
| Genre | genres and your tags, each with a line for how much of the shelf has it |
| Year | a chart of the library by year: drag over it, or type two years. For anime the season too |
| Length | drawn as books, thicker when longer: 13 or fewer, 14 to 26, 27 to 100, over 100 or no end yet |
| How far | drawn as covers in water: not started, started, nearly done, finished, untouched for 3 months |
| Yours | something unwatched here, on this computer, nothing here, favorites, no score yet, still coming out |
| Made by | format, and studio or author with a field to find one |
| Score | two charts, yours and AniList's: press a bar for *at least* |

Within a drawer, choices of the same kind add up (*TV or film*); genres and tags all have to fit; drawers narrow each other.

**Order**, besides the six there are: newest, closest to the end, shortest, AniList's score. **Shelves:** one, or one per genre, decade, studio or author, stage.

**Also new:**

- **Your own shelves.** *Keep as a shelf* gives a filter a name and a tab. It fills itself. Rename, move and remove from its menu, with Undo. At most 12 a mode. Collections you fill by hand stay in M22.
- **Pick for me** is a box of sticks, as at a shrine: one for each unfinished series on the shelf now, at most 15 at a time, picked at random. Three ways: *Shake the box*, grab the box and shake it yourself, or pull a stick out. The sticks rattle as the box moves, one works itself out, leaps, turns in the air and clatters on the floor (a small simulation, not a film, so no two are the same). Then it stands up, turns and opens as a paper slip with the series' name beside its cover, with *Watch* or *Find*, and *Put it back*. Never the same one twice in a row. The arrows go along the sticks and *Enter* takes one; with reduced motion the slip is simply there. Screen readers hear the name when it is out.
- **A look inside:** *Space* on a card opens a small sheet with the synopsis, the next episodes and *Watch*, without leaving the shelf. The arrows go to the next series while it is open.
- ***Share*** a file of a series without opening its page (§2.1).
- **What waits:** the hours of unwatched episodes that are on this computer.

**Card styles.** Eleven, instead of six. All show the same facts (*Edit cards*), keyboard focus does what the pointer does, and with reduced motion the moving ones stand still in their finished state.

| Still | |
|---|---|
| **Poster** | the plain one: the cover on the plank |
| **Obi** 帯 | the cover with a Japanese book's paper band: title, name in Japanese, next and progress |
| **Spine** 背 | as wide as the series is long, heights that differ, a band when something is unwatched, 済 when finished |
| **Ticket** 券 | a cinema ticket: the wide art, a bar code whose dark bars are what you watched, the next episode on the stub |
| **Catalogue** 目 | a library card: facts on ruled paper, the cover clipped on, a stamp per episode |
| **Upright** 縦 | the Japanese name as a poster, beside a strip of the cover |

| Moving | |
|---|---|
| **Print** 版 | the cover in two inks; its colour spreads from where you point |
| **Depth** 奥 | art, cover and title at three distances, which shift as you move |
| **Foil** 箔 | a trading card that tilts, with waves of foil in the light; a gold edge when finished |
| **Waterline** 水 | the water rises as you watch: a series you have not started is dry, a finished one is under it whole (until 31 Dec 2026 it was the other way round). The water always moves: the cover bends in it, with caustics, rays and bubbles, more when you point at it |
| **Tide** 潮 | the same water in ordered dither, and the cover printed in it in three tones of the sea (since 31 Dec 2026) |
| **Book** 本 | in **3D**: as thick as the series is long; it turns and opens on a page with the next episode |

- *Banner*, *Info*, *Minimal* and the old *Book* go. Saved choices become *Ticket*, *Catalogue*, *Upright* and *Book*. Home keeps its own card styles.
- The 3D is the browser's own, so there is no new library and nothing for the graphics card at rest. Only the card you point at moves, except *Waterline* and *Tide*, whose water moves on every card in view: *Waterline* with one WebGL painter for all cards, 30 times a second, *Tide* 12 times a second. *Print* draws a cover once and keeps it. Goal: 500 series scroll without dropped frames.

**Settings** (`library.*`): `cardStyle` is one of `poster`, `obi`, `spine`, `ticket`, `catalogue`, `upright`, `print`, `depth`, `foil`, `waterline`, `tide`, `book`; old values are changed when the file is read. `sort` gains `year`, `nearest`, `short`, `anilist`. New: `group.anime` and `.manga` (`none` · `genre` · `decade` · `maker` · `stage`, default `none`), and `shelves`, a list of `{ id, mode, name, filter, sort, group }` in your order, where `filter` is the text of the address.

**Types:** `LibraryItem` gains `studio: string | null` (the author for manga), `season: string | null`, `averageScore: number | null`, `minutes: number | null`. No new command and no migration: they are in `series` and its `metadata_json`. AniList's score and minutes are only known today for a series whose page was opened, so the Library asks for the missing ones in the background, many in one request, and keeps them. Until then a series counts as *not known* and is not left out in silence: the filter says how many.

**Not in this:** your own cover picture (F128), changing several at once (F71), collections and franchises (M22).

**Done when:**

1. Every filter, order and shelf above works together, is in the address, and Back undoes one step.
2. Your own shelves are there after a restart and in a backup, and old settings files still open with their card style changed over.
3. Each of the eleven styles works in Grid, List and Compact, in three sizes, both themes and both modes, with long names, no cover and no known length.
4. 500 series: typing, changing tab and scrolling stay smooth.
5. All of it with the keyboard alone, in both languages, at 900 px and with reduced motion.

**Checked 26 Dec 2026.** 2 in a copy of the app with its own data: an old settings file, a restart, and a backup taken and restored; there too, a link made by *Share* from *A look inside*, and AniList's scores coming in by themselves. 1, 3, 4 and 5 in the mocked preview with real covers, keys and pointer: 3 not in every combination of style, layout, size, theme and mode; 5 with samples of each. With 500 series the middle frame takes 8.5 ms in every style; *Spine*, *Book* and *Waterline* have single frames of 40 to 75 ms, measured without a graphics card. The other person's download from a link was tested with the engine, not on this screen. Not run: macOS and Linux.

### 6.7 The Library in the app's own design (D-82)

*Asked for by Yassett on 27 Dec 2026, after feedback that the page "does not look good enough" and "goes far away from the clean design of other screens". Everything §6.6 can do stays. Where the two differ in looks, this one holds.*

**Why:** Home, Search, Sources and Downloads share one language: a title row, one rounded card on the pond, quiet tabs, round pills, pictures with round corners. The Library had its own: a picture from edge to edge, a chart without a legend, tabs in Mincho, a cabinet with brass handles and square covers.

**The page, from the top:**

1. **Title row**, as on every page: *Library* 書庫 with *Scan now*.
2. **The hero** is the Koi Ink card with one series in it: the one you left off at, or the one you point at, with where you are, how far that is in dithered ink, and *Watch* or *Find*. Its cover is on the right. Up to three others you are on stand beside it, smaller; pressing one brings it forward. The line on top says how many series there are, how many are in progress and how much waits here. *Files need a series* is a pill beside it. The card keeps one height, so the shelf does not move while you point along it.
3. **Tabs** as on Downloads, with counts. The line still stretches from one to the next. Your own shelves have a bookmark.
4. **The filter** is *Find* and seven pills. One that is set says to what and has a ×. A press opens its choices in a card under the pills. *Length* and *How far* are drawn plainly: more books, and a cover filled as far as you are. *Esc* closes it.
5. **The line:** the count, *Clear* and *Keep as a shelf*; *Order*, *Shelves*, *Cards* and *Pick for me*. In a narrow window a filtered line leaves out the three words in front of the choices, so it stays one row.
6. **The shelf.** The eleven styles stay, with the app's round corners. Progress is a thin line under the cover instead of a plank, and what waits is a round count.

**Gone:** the stage and its columns, the drawer cabinet, the plank, the paper flag.

No setting, command or address changes.

**Checked 27 Dec 2026** in the mocked preview with real covers: all eleven styles in Grid, a List, both themes, both modes, Spanish at 900 px, an empty library, nothing found; pointing, the arrows, *Esc*, Back; text contrast. With 500 series, scrolling without a graphics card, the middle frame takes about 8.5 ms in *Poster* and *Spine* and 17 ms in *Waterline*. *Waterline* was at 8.6 before in a 1280 px window: five covers fit in a row there now instead of four, so more water moves at once. With as many covers in a row it costs the same as before. Not looked at again: every style in every size and in Compact, and the page in the built app.

### 6.8 The filter, the panel of a card and the gear (D-83)

*Asked for by Yassett on 27 Dec 2026. Where it differs from §6.6 and §6.7, this one holds.*

1. **The filter stands above the tabs.** Its open choices push the tabs and the shelf down. The counts on the tabs still follow the filter.
2. **The panel of a card** (quick edit, F167) starts with what you most likely want: *Watch* or *Find*, or *A look inside* when nothing is next, with the heart beside it. Under it the shelf the series is on, as one strip with a drawing and a word for each, and a line with your stars, *A look inside*, the pencil, *Share* and the bin. It has the colours of the theme. **It is part of the card** (31 Dec 2026): in Grid it stands on the foot of the cover, white on dark, in every style with a cover, and only the shelf the series is on has its word. On *Depth* and *Foil* it turns with the card. *Spine*, *Ticket*, *Catalogue* and *Compact* have no room for it: there it is a drawer that slides out from under the card, in the colours of the theme and at least as wide as the card. The drawer says the name only where the card does not (*Spine* and *Compact*), and goes up over the card when there is no room under it. Covers are wider for it: at least 9.5, 12.5 and 16 rem in small, medium and large (before: 7.75, 10.5 and 14.5).
3. **The line** has *Order*, *Pick for me* and a gear.
4. **The gear** opens *Library settings* (`?settings=1`), a sheet as on Downloads and Sources. *The shelf*: Layout, *Shelves*, and whether the hero follows the card. *Cards*: the eleven styles drawn with one of your own series, the size, what cards show, the badge, and *Reset*. It takes the place of the *Cards* menu and of *Edit cards* (`?cards=1`). The shelf behind it is not blurred, because it changes as you choose. Each change has an undo toast; *Shelves* is a step in the address, so Back undoes it.
5. *Waterline* is a little clearer under water, so the cover can still be made out there.

No setting or command changes.

**Checked 27 Dec 2026** in the mocked preview: the panel in *Poster*, *Waterline*, *Spine*, *Ticket* and *Foil* in Compact, with four and five shelves, on a finished series, in both themes and in black, both modes, English and Spanish, at 900 px; from the keyboard; the sheet opened, used, undone with Ctrl+Z and closed; text contrast. In a narrow window the sheet covered part of the undo toast; since 27 Dec 2026 undo toasts stand over sheets. Not looked at: the built app.

### 6.9 A hero about the library, the years and more dither (D-84)

*Asked for by Yassett on 27 Dec 2026: "I want each screen hero to be useful according to the screen we are in". Where it differs from §6.7 and §6.8, this one holds.*

**Why:** the hero showed the series you left off at, large, with *Resume*. Home does that already. In the Library the question is what you have and what you can watch now.

1. **The hero, left:** what is ready on this computer and about how long it takes ("39 episodes here, about 21 hours"), in how many series, and the series closest to its end. *Show them* leaves only those on the shelf; the same button shows everything again. Beside it, one small button goes on with the series you were on last. With nothing on this computer it says how many series there are and how many are in progress, and that small button becomes the main one.
2. **The hero, right:** where every series stands, as one dithered water: *Not started*, *Started*, *Nearly done*, *Finished*, *Left alone* (untouched for 3 months). It is higher where there are more, with up to three covers afloat, the last touched in front. Each series is in one part only, so the five add up to the library. A press shows exactly those on the shelf, on *All*, in place of any other filter; a second press shows everything. It is in the address (`?far=`), so Back undoes it.
3. **Pointing at a card** (*The hero follows the card*) shows that series on the left as before, and lights its part on the right.
4. **The line on top:** how many series, and how much room they take. *Files need a series* stays beside it.
5. **Year** lists the years the open tab has, each with a cover and how many series, by decade. A press shows that year, or the whole decade; another press takes it off. *From* and *to* are for anything between, from three years on. With one year there is nothing to choose, and it says so ("Everything on this shelf is from 2026"). The seasons have a drawing each. A chart of the years was tried first and dropped the same day: with one year it was one large bar that said nothing.
6. **Dither on the page:** how far you are is a line of dithered ink on every card and in the List.

No setting, command or address changes.

**Checked 27 Dec 2026** in the mocked preview: both modes, light, dark and black, English, and Spanish at 900 px, 1920 px, 1, 18 and 500 series, nothing on this computer, reduced motion; each press and Back; the parts of the water and the years from the keyboard; *Year* with 1, 4 and 16 years; text contrast. The line of progress was looked at in *Poster*, *Spine*, *Print*, *Depth*, *Foil* and *Upright* and in the List. Not looked at: the built app.

### 6.10 Stop sharing, a hero with three views, a wave and Enso (D-85)

*Asked for by Yassett on 27 Dec 2026. Where it differs from §6.7 to §6.9, this one holds.*

1. **What you share.** A pill in the hero, *Sharing 2*, is there while something of the open library is shared. It opens a list (`?shared=1`): the series, the file or torrent, whether it is your own link or the original torrent, how many are connected and what was sent; *Copy link*, *Stop sharing*, and *Stop all*. *Share* on a card is lit when something of that series is shared, and *Yours › Shared* in the filter leaves only those.
   - Stopping works at once: it writes `share: false` with `torrent_set_options`, and the files stay. It does not wait for an undo toast, which a dialog would cover. The row stays until the list closes, with *Share again*, which gives the same link.
   - *Share* on a file that is shared already (Library and Series page) shows its state, *Copy link* and *Stop sharing* instead of offering to make the link again. The button on the Series page says *Sharing*.
   - A torrent of several files stops as a whole, and the dialog says how many files that is.
2. **The hero has three views**, with a switch (`?hero=space`, `?hero=week`), as one water that walks to its new heights:
   - *Progress*: what §6.9 describes.
   - *Space*: how much the library takes, about how much of that you have watched, and how full the drive is that downloads use. The water shows the four largest series and the rest; a press on one shows it with the bin, *Share* and a way back. *Show what I watched* filters the shelf (*Yours › Something watched here*), and *Largest first* sorts it. What you watched is an estimate: the files of a series are taken as equally large.
   - *This week*: what comes out in the next seven days, day by day, with the next three by name. A press on a day shows only that day.
   - *Space* is there when something is on this computer, and *This week* when a series has a date.
3. **The words under the water** stand on solid ground, larger and in full contrast. The part that is picked is filled.
4. **A wave.** Each time a choice of the filter changes, a dithered wave runs over the shelf from where you pressed, and the cards bob as it comes by. Taking a choice off lets it run home. Typing sends none, and neither does reduced motion.
5. ***Enso* 円**, a twelfth card style and the first of the moving ones: the cover through a round window in a wall of its colour, and around it the circle of a brush, which closes as you get to the end. A koi swims where you are. Pointing at it opens the window over the whole card. The defaults do not change (*Poster*, *Spine*).
6. ***Find*** has a row of its own over the pills, as wide as the page and larger.
7. **No dither behind the page.** D-84 put mist there; Yassett had it removed the same day. The hero, the wave, the cards and the lines of progress keep theirs.
8. **The filter opens and closes in one motion.** The card with the choices follows the height of what is in it when it opens, when another filter takes its place and when it closes, and the tabs and the shelf move with it. Before, they jumped once it was gone. The pills glide when one beside them changes width. With reduced motion it is there and gone at once.

New: the value `enso` of `library.cardStyle`, and `LibraryItem.shares` (`ipc.md`). No new command.

**Checked 27 Dec 2026** in the mocked preview: the three views with 2 and 18 series, in both modes, light, dark and black, and Spanish; nothing shared and nothing airing; stopping one, *Share again*, *Stop all*, and the same from a series; the wave out and home, and with reduced motion; *Enso* in Grid, Compact and List, medium and large; the hero and the dialogs from the keyboard; text contrast. With 500 series, scrolling without a graphics card, the middle frame takes about 13 ms in *Enso*, 17 ms in *Waterline* and 8 ms in *Poster*. Not looked at: the built app, and stopping a real share from these buttons (the engine's part has its own tests).

### 6.11 The wave changes the shelf, tags on their own, and gold for favorites (D-86)

*Asked for by Yassett on 27 Dec 2026. Where it differs from §6.7 to §6.10, this one holds.*

1. **The wave does the work.** Before, the shelf had already changed when the wave ran over it. Now each card changes as the wave comes by: one that leaves falls apart into dots, a new one is printed out of them, and one that stays glides along its row. A card that goes to another row is printed there instead of flying over the others. The wave is thinner and takes 0.8 s, so the names under it can be read. A tab keeps its own way of changing.
2. **The shelf is in sight.** Opening a filter brings the strip to the top of the window when there is little room under it; before, the shelf was often below the window. The wheel stops it. Closing the filter does not scroll.
3. **A press counts at once.** The chip and the shelf no longer wait for the address, so quick presses are not lost. Back still undoes one step at a time.
4. ***Tag*** is a filter of its own, beside *Genre*. The address (`?tag=`) and saved shelves stay as they were. *Yours* gains *No tags yet*.
5. **Favorites are mended with gold** (金継ぎ, *kintsugi*). In the Grid and in Compact, a favorite has a gold seam over the corner of its cover, in every card style; pressing the heart draws it. In the List the heart is the mark, as before. Screen readers hear *Favorite* after the title.
6. **The alcove** (床の間) opens the Favorites tab: your first three, in your order, the first one large with its score, where you are, since when you have it and *Watch* or *Find*. The rest follow on the shelf. It is there in *My order*, without a filter and without *Shelves*. One favorite takes all of it.

No new setting or command. `library.mine` in the address gains `untagged`.

**Checked 27 Dec 2026** in the mocked preview: a filter on, *without* and off, four presses in a row, Back, with something typed, with 18 and 500 series, and with reduced motion; the alcove with 1, 2 and 3 favorites, in both modes, light and dark, at 900 px in Spanish and at 1700 px; the seam in all twelve card styles and in Compact. Not looked at: the built app.

### 6.12 Seven more things for the Library (D-87)

> **Approved by Yassett on 27 Dec 2026 (D-87).** Commands and types: [`ipc.md`](ipc.md). They are built one after the other; a line under each says when it was, and how it was checked.

**In the order they are built:**

| # | What | New command | Stored |
|---|---|---|---|
| 1 | Select several (F71) | `library_set_many` | – |
| 2 | *How long do you have?* | – | – |
| 3 | Your own covers (F128) | `series_cover_set` | table `series_covers` |
| 4 | Finish by a date (part of F51) | – | column `library_items.finish_by` |
| 5 | Duplicates (F40) | `duplicates_list`, `duplicates_clean`, `duplicates_keep` | table `cleanup_keep` |
| 6 | Get lost files back (F60) | `lost_list`, `lost_restore`, `lost_forget` | – |
| 7 | Share a whole series | `share_create_many`, `share_cancel` | – |

**1. Select several.** *Select* on the line over the shelf, or Ctrl + click on a card. A press then picks a card instead of opening it, Shift picks up to it, and *Esc* ends it. A bar at the foot says how many and has *All shown*, status, *Add a tag*, *Take a tag away*, the heart and *Remove*.

- It works on what the filter shows, so *Tag: finished* then *All shown* is two presses. The alcove gives its three back to the shelf meanwhile.
- One undo for all of it. It shows at once and is saved when the toast ends, as *Remove* does today. All of it is saved, or none.
- *Remove* keeps the files. Several series are never sent to the bin at once.
- *Finished* changes the status, as in quick edit. It does not mark episodes watched.
- The undo messages stand over the bar, and over an open sheet or dialog (they were hidden behind it before). The lock screen and the privacy curtain stand over everything.

*Built 27 Dec 2026* (`library/many.rs`, `parts/several/`). Checked in a separate copy of the app with real data: status, heart and *Remove* with Undo, saved when the message ends, and nothing changed when one series is refused. With 500 series, *All* takes 0.25 s. In the mocked preview: a failed save, Shift, the keyboard alone, manga, the List, 900 px in Spanish, reduced motion.

**2. How long do you have?** *Pick for me* gets a row on top: *Any*, *20 min*, *40 min*, *1 h*, *2 h*. The box then holds only series whose next episode is on this computer and fits, and the slip says what: *E17 and E18, 47 min*. An episode you are in the middle of counts for what is left. A chapter counts as seven minutes, as elsewhere. When nothing fits, it says so and offers the next longer time that something fits in.

- *Any* is as before: every unfinished series on the shelf. The time is kept while the page is open and is not a setting.
- A volume counts as an hour, as in *Tonight*. The row of episodes ends where one is missing, is done, or a number is left out (chapter 10.5), so *E17 to E20* is always true.

*Built 27 Dec 2026* (`ready` in `library/items.rs`, `utils/evening.ts`, `PickTime`, `PickNone`). Checked in the same copy (*1 h*: *E1 and E2, 48 min*), and in the mocked preview: an episode in progress, nothing that fits, nothing here at all, Spanish and light, reduced motion.

**3. Your own covers.** In *Edit a series*: *Choose a picture*, or paste or drop one. You place it in a 2:3 frame; *AniList's cover* brings the old one back, and there is Undo.

- The page cuts and shrinks it to 600 × 900 and sends only that. Rust takes a JPEG of at most 400 KB and refuses anything else.
- It is kept in the database, so a backup has it. It never leaves this computer, and it shows wherever the series has a cover.
- The page gets it through an address of the app's own, which `img-src` in the content policy allows: `http://enten-cover.localhost/<seriesId>?v=<updated_at>` on Windows and Android, `enten-cover://localhost/…` elsewhere. A new picture is a new address. As text inside `library_list`, five hundred covers would weigh too much.
- While Enten is locked, that address answers nothing (403).
- *Escape* while placing puts only the picture away. A file that is not a picture says so, and SVG is not taken.
- A picture from an episode or a page of a chapter waits for Enten's own player and reader (M19, M10).

*Built 27 Dec 2026* (migration 0020, `series/covers.rs`, `utils/picture.ts`, `parts/editor/`). Checked in the separate copy: an older database moved to 0020, the cover on Library, Series and Home and in the printed card style, in the answer Search uses, after a restart, and back from a backup. Search itself was not seen with one: the copy has no sources. In the mocked preview: choose, paste, drop, drag, arrows, size, wrong files, Undo, a failed save, manga in Spanish and light at 900 px, reduced motion. The lock is covered by a test. Not checked on macOS and Linux.

**4. Finish by a date.** In *Edit a series* and *A look inside*: *Finish by*, with a date. Enten says what that takes: *2 a day, about 48 min*. The card and *This week* in the hero say it while it runs, and *Yours* gains *With a date*.

- It is counted from what is left today, so a day without watching raises it. A date that passed says so and offers another one.
- A series without a known end counts what is out so far. It never downloads anything and sends no notice.
- Fewer than one a day is *1 every 3 days*. More than a day has says so. While a series airs, only what is out by that day counts, with how many come later; AniList dates the next episode, and the others are taken a week apart.
- Without a date, or once it has passed, it offers some: at one, two or three a day (more for a long series), or the day it ends.
- A card says it in place of *Next*: *E17 · 2 a day*, or *E17 · was due 20 Dec*. A paused or dropped series keeps its date, and nothing says it meanwhile. A finished one has no field.
- *This week* is there as soon as one series has a date. Its day in the water has the cover, the ones still running stand before the late ones.

*Built 27 Dec 2026* (`utils/finish.ts`, `parts/editor/FinishField.tsx`). Checked in the separate copy with real data: saved, counted again after 14 episodes were marked, and there after a restart. The counting was checked over a missed day, midnight, a change of the clock and a new year, in three time zones. In the mocked preview: an airing series, no known end, a date that passed, a wrong date, a failed save, *With a date*, manga in Spanish and light at 900 px, the arrows inside the date in *A look inside*.

**5. Duplicates.** In *Space*: *4.2 GB in duplicates*, when there are any. It opens a list (`?duplicates=1`) by series: each episode with its files, their quality, group and size.

- **What is a duplicate:** two or more files of the same episode, chapter or volume that are here. A file with several episodes is not a duplicate of one of them, nor a volume of its chapters.
- **What it proposes to keep:** the highest resolution, then the newer version (v2), then the larger file. You can pick another, or *Keep both*, which is remembered.
- **Nothing goes before you press** *Send 6 files to the bin*. They go to the recycle bin, never for good. Rust checks again that one file of each stays, and refuses otherwise.
- A file that is being shared is not marked, and says that removing it stops the sharing. One that came from qBittorrent is not marked either: qBittorrent may still use it.
- Of a favorite nothing is marked by itself while `storage.favourites` is on (D-67). *Mark the others* does it in one press.
- A name without a resolution cannot be compared by it. Such a file counts as the best when it is larger than the best one with a resolution, and else as the lowest.
- The file that stays has to be on the disk with the size it had, and be another file than the one that goes, also when a link leads to it. If not, nothing is sent and the folder is scanned again. All of it is checked before the first file goes.
- Subtitles Enten filed with a video go with it, unless two videos share their name. A chapter of images counts as one file and goes with its folder.
- The bin gives the room back when it is emptied, and the message says so.
- With only *Keep both* left, *Space* says *Duplicates you keep: 3*, and that opens the same list.

*Built 27 Dec 2026* (`library/duplicates.rs`, `parts/duplicates/`, `utils/useDuplicates.ts`). Checked in the separate copy with made-up files, through the page: seven sent to the Windows bin, a v2 kept over the older file, a shared one whose sharing stopped, one held open by another program that stayed until it was free, one restored from the bin that was offered again, and *Keep both* after a restart. Refused with nothing touched: every file of an episode, the only one, and a copy taken away just before the press. Tests cover chapters of images, subtitles, a file with two episodes, links to the same file, a drive that is away and files that came from a torrent. In the mocked preview: each error, 800 duplicates, the keyboard alone, manga in Spanish and light at 900 px, reduced motion. A chapter folder was not sent to the real bin, and macOS and Linux were not checked.

**6. Get lost files back.** When a scan finds files gone, a line says so: *3 episodes are not where they were*. It opens a list (`?lost=1`) by series, and nothing starts by itself.

- With the original torrent still known, *Get it back* downloads only those files again. They pass the Safety Check and are filed as any download.
- Else it opens *Get missing* with only those numbers (`#/Series/:id?get=<unit ids>`), also of episodes you have watched. With several series, each gets a button for it.
- *I deleted them* takes them off the list. Files you send to the bin from Enten are never on it, and neither are files on a drive that is not connected.
- **How a torrent brings one back:** it returns to Downloads with only the lost files selected, into quarantine. It never opens the files that are still in the library. The first and last piece of a file also hold a bit of its neighbours; that bit arrives too and is thrown away. The file goes back to the path it had, and a torrent that was shared is shared again.
- Taking that download away, also with its files, leaves the rest of the torrent in the library. The lost file is on the list again.
- An episode that another file has is not lost. A chapter of images is one line, and is lost as soon as one of its pages is. A subtitle alone is not listed; it comes back with its video.
- An episode that had two files, both lost, is one line: with the file its torrent can bring, else the larger one.
- An opening or another extra can only come back with its torrent. Else it can only be taken off the list.
- *I deleted them* waits for its undo. It forgets the files, not the episodes: they count as missing, and what you watched stays watched.

*Built 27 Dec 2026* (`library/lost.rs`, `engine/again.rs`, `parts/lost/`, `utils/useLost.ts`). Checked in the separate copy with a real torrent on one computer (three made-up episodes), through the page: one deleted episode came back with the same bytes while its neighbours kept theirs and their dates, also after the app was closed halfway; one without a torrent opened *Get missing* with only its number; nobody sharing it, and that download then deleted with its files; *I deleted them*. In the mocked preview: each error, a part that is refused, Undo, several series, 800 files, the keyboard alone, manga in Spanish and light at 900 px, reduced motion. Tests cover a drive that is away, chapters of images and files that are back. Not tried for real: a torrent known only by its magnet, a private tracker, a torrent from qBittorrent, chapters of images, an unplugged drive, macOS and Linux.

**7. Share a whole series.** *Share* gets *All of it* beside the list of files, and you can untick some.

- When all of them came from one torrent, and you left out nothing of it, you get its original link. Else Enten makes a new torrent of the chosen files, in the folders they have in the library. It copies and moves nothing.
- Making it means reading every file once: minutes for a large series. It shows how far it is, and can be stopped.
- The rules of §2.1 hold: off until you press it, the same warnings, *Stop sharing* in the same list. Files from a private tracker are left out, and it says how many.
- The link has what was in it that day. Episodes that come later need a new link.
- **What is in it:** the ticked files, with the subtitles that came with their episodes and every page of their chapters. The torrent has the name of the series' folder and the paths from there. A file from anywhere else in the computer goes in with its name only: a link never says where things are here.
- Each file keeps the torrent that brought it, so its own link and *Get it back* work as before. What is in the new link is in `shared_files`.
- Closing the dialog does not stop the reading. A message says when the link is ready, with *Copy*, and the dialog finds it again. *Stop making it* leaves nothing behind.
- The same files again give the same link, without reading them again unless one changed.
- When a file of a new link goes, or changes, its sharing ends: nobody else has that part. Make a new one for the rest. An original torrent can still be shared with what is left of it, and what is gone is not downloaded again in secret.
- One ticked file is the same as *One file*.

*Built 27 Dec 2026* (`library/whole.rs`, `engine/whole.rs`, `parts/ShareAll.tsx`, `utils/useShareAll.ts`). Checked in the separate copy with 16 made-up files (3.4 GB), through the page: stopped halfway, made with the dialog closed, downloaded by a second client on the same computer with identical bytes and folders, stopped and made again in 0.2 s, shared again after a restart, ended when an episode was deleted outside Enten, and a series removed with its files while its link was shared. In the mocked preview: errors, files left out, the original link, the keyboard alone, manga in Spanish and light at 900 px, reduced motion. Tests cover chapters of images, private trackers, files from other folders and a series of one torrent. DHT was off in that copy, so a link found by someone over the internet was not tried. Neither were a real private tracker, macOS and Linux.

**Types:** in [`ipc.md`](ipc.md) → *Library, series, progress*.

**Migration 0020** (`schema-v12-library-more.sql`), with all three parts at once:

```sql
CREATE TABLE series_covers (            -- F128
  series_id  INTEGER PRIMARY KEY REFERENCES series(id) ON DELETE CASCADE,
  image      BLOB NOT NULL,             -- JPEG, 600 x 900 at most
  color      TEXT,                      -- for spines and backgrounds, as cover_color
  updated_at INTEGER NOT NULL
) STRICT;
CREATE TABLE cleanup_keep (             -- F40 "Keep both"
  unit_id    INTEGER PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
) STRICT;
ALTER TABLE library_items ADD COLUMN finish_by INTEGER;
```

No new setting.

**Migration 0021** (`schema-v13-shared-files.sql`, approved by Yassett on 27 Dec 2026), for *Share a whole series*. `files.torrent_file_id` can only name one torrent, and that stays the one that brought the file:

```sql
CREATE TABLE shared_files (
  torrent_file_id INTEGER PRIMARY KEY REFERENCES torrent_files(id) ON DELETE CASCADE,
  file_id         INTEGER REFERENCES files(id) ON DELETE SET NULL   -- NULL: the library forgot it, the link is not whole
) STRICT;
CREATE INDEX idx_shared_files_file ON shared_files(file_id);
```

**Not in this:** bin after watching by itself and *Free up space* (F21, M14), release preferences for what to keep (F25, M09), a plan over many series with hours a week (the rest of F51), Collections (M22).

**Done when:**

1. Fifty series change status with one undo, and a failed save changes none of them.
2. *40 min* never offers something that is not here or does not fit.
3. An own cover is there after a restart and after restoring a backup, and on every page.
4. A date gives the right number a day with a known end, without one, and once it has passed.
5. Cleaning never leaves an episode without a file, also when a file goes missing between the list and the press.
6. A deleted episode comes back without touching the others, and an unplugged drive puts nothing on the list.
7. A second client downloads a whole series with identical bytes from the link.
8. All of it with the keyboard alone, in both languages and modes, at 900 px, with 2 and with 500 series.

### 6.13 Sixteen more things for the Library (D-88)

> **Approved by Yassett on 27 Dec 2026 (D-88).** Commands and types: [`ipc.md`](ipc.md). They are built one after the other; a line under each says when it was, and how it was checked.

**In the order they are built:**

| # | What | Comes from |
|---|---|---|
| 1 | Categories | F39, the part you fill by hand (was M22) |
| 2 | A note on a series | new |
| 3 | More than one folder per mode | new |
| 4 | Change the Library folder, move a series | new |
| 5 | Use the folder's name to recognize a file | new |
| 6 | `ComicInfo.xml` | SPEC-technical §10 |
| 7 | An info file in each series folder | SPEC-technical §10 |
| 8 | Rebuild library | SPEC-technical §10 |
| 9 | Choose how files are named | SPEC-technical §10 |
| 10 | Tidy names | new |
| 11 | Drop videos and manga to add them | extends F171 |
| 12 | Pack image folders, prefer volumes | SPEC-technical §10 |
| 13 | Covers that work offline | new |
| 14 | Remember how much you shared | F103 |
| 15 | Play from the keyboard | `library-following.md` §3 |
| 16 | Seasons as one card, and the watch order | F115 (was M22), F54 and F75 (were Polished) |

**Settings gets its own group, *Library* (書庫, `?g=library`)**, as in RC-19: folders, names, manga, upkeep. What the shelf looks like stays under *Appearance*, with a link between the two.

**One long job at a time.** Moving, tidying, adding and rebuilding show how far they are in a message that stays while you use the app, and can be stopped. Scans wait until the job ends. Downloads go on, and are filed in the new folder.

**1. Categories.** Shelves you fill yourself: *Comfort rewatch*, *With friends*. They are tabs after the Library's own ones and before your own shelves, which fill themselves from a filter.

- *New category* is at the end of the tabs, a plus once there is one. Rename, move, order and remove are in its menu. A name has 1 to 40 characters and is used once per mode. At most 40 a mode; the ones that do not fit on the line go in *More*.
- A series can be in several, or in none. You put it in from quick edit, *Edit a series*, the Series page and *Select several*, each with *New category* in the list.
- Its order is yours, with *Change order*: drag, or Space and the arrows, as for the favorites. Any other order can be picked, and each category remembers its own.
- *New series go here* can be on for one category of each mode.
- *Category* is also a drawer of the filter, with *with* and *without*, so a shelf that fills itself can use it. *Ctrl + K* opens a category by its name.
- Removing a category removes no series, and has Undo. A series that leaves the library and comes back is in its categories again.
- They are in the backup. They download nothing: rules per category are M09.
- The address of one is `?tab=cat-<id>`. The filter narrows it like any tab, and *Keep as a shelf* there keeps the category in the filter, by its id, so a new name changes nothing.

**Built 27 Dec 2026.** Commands with tests; the page in the mocked preview (dark and light, English and Spanish, manga, 900 px, reduced motion, keyboard, 500 series) and in the running app (making, filling, ordering and removing one, a new series, one that left and came back, the backup).

**2. A note on a series.** One private note, up to 2000 characters, plain text: *stopped at the festival arc*. It is on the Series page, in *Edit a series* and in *A look inside*. A small mark on the card says there is one, and *Find* looks in it. It is saved as you type and never leaves this computer. Notes per episode and reviews are the Journal (F52).

- The mark is a slip of paper at the top of the card, a ribbon out of the book on *Spine*, and a small note beside the title in the List. Resting on it shows the first lines. Screen readers hear *Has a note*.
- It is saved 0.6 s after the last letter, and at once when you leave the field or close what it is in. It keeps its lines, and the space at its end is dropped. The last 200 characters are counted down.
- A series that leaves the library and comes back has its note again.

**Built 27 Dec 2026** (`library/edit.rs`, `parts/NoteField.tsx`, `parts/faces/NoteSlip.tsx`, `Series/parts/NoteCard.tsx`). In the mocked preview: all twelve card styles and the List, a note at the limit, an empty one, the arrows and Esc while typing, manga, Spanish and light at 900 px, reduced motion. In the running app: written in all three places, left at once after typing, found with *Find*, over the limit, there after a restart, and back with a series that had left.

**3. More than one folder per mode.** Settings › Library › *Folders* lists them with files, size and free space, and says which one is not connected.

- One is the **main** folder: new series are filed there. The others are read and watched like it (§3). At most 8 more a mode.
- A new episode of a series that Enten filed in another folder goes there, beside the rest. While that drive is away, it goes to the main one.
- Refused: a folder that holds another library folder or is inside one, one of the other mode, Enten's own data, the Windows folder.
- Taking a folder away deletes nothing on the disk. It says how many series and files leave the Library, and that sharing them stops. Progress, notes and categories stay. Adding it again brings the files back.
- What was known of its files (series, episode, quality, the download they came with) is kept in `app_state` under `folder:<mode>:<path>`, and comes back as it was, also while its drive is away. A series leaves the shelf when it has no file in another folder. *Undo* adds the folder again.
- *Enten filed it there* is a file that came with a download. With as many in two folders, the main one. What waited in `Unsorted` goes to the same place once it has a series.
- A folder that is away marks nothing missing, and the other folders are scanned as always.

**Built 27 Dec 2026** (`library/folders.rs`, `Settings/sub-settings/LibrarySection.tsx`, `Settings/parts/library/`). Tests cover what is kept and comes back, where new episodes go, what is refused and a folder that is away. In the running app, with made-up files: added and read, taken out with the files untouched, back with *Undo* (status, note and a series picked by hand), away while the app ran, there and watched after a restart. In the mocked preview: each error, nine folders, the keyboard alone, manga in Spanish and light at 1000 px, 900 px, reduced motion. Not tried for real: a download filed in another folder, a drive that is unplugged (the folder was renamed instead), a network share, macOS and Linux.

**4. Change the Library folder.** *Change* on the main folder of a mode asks what to do with what is in the old one:

| Choice | What happens |
|---|---|
| **Move it** | The files of the Library go to the new folder, in the same folders and with the same names |
| **Leave it there** | The old folder stays in the list as one more folder, so everything still works |

- Before it starts, it says how many files and GB, whether they fit (`storage.reserveGb` counts), and whether it is quick (same drive) or a copy.
- Each file moves as in §1-4: copied to a temporary name, compared, renamed, and only then deleted from the old place. A file is always whole in one place, and the database knows which. *Stop* and a crash leave it so, and the next start offers to go on.
- Sharing goes on from the new place. A file that is open in a player is tried again at the end.
- **What stays behind:** files Enten does not know, and files qBittorrent may still use. It says how many. If any file of the Library stays, the old folder stays in the list. An empty old folder is removed.
- *Run setup again* asks the same question. Today it changes the folder and stops watching the old one without saying so.
- **Move a series:** with two folders or more, the menu of a series and *Select several* have *Move files to…*, by the same rules.
- A subtitle with the name of its video goes with it, also when Enten has no row for it. Files that are marked missing point to the new folder, so they are found when they come back there.
- The new main folder may be one of the others in the list. With nothing in the old one there is no question, and a folder like *Videos* or *Downloads* itself is never removed. Hidden and system files are left alone and not listed.
- The settings change first, so both folders are part of the library until the old one is empty. One file at a time is written down before it moves (`library:step`), and that one is finished or undone before anything is read after a crash.

**Built 27 Dec 2026** (`library/moving.rs`, `library/job.rs`, `ui/cards/folder/MoveQuestion.tsx`, `session/parts/library/`, `Library/parts/MoveDialog.tsx`). Tests stop it at every point of a rename and of a copy. In the running app, with 42 made-up files (890 MB) whose contents were compared after each step: to a network path and back (a real copy), ended by force in the middle of a 700 MB file, *Go on* after the restart, *Stop* in the middle of a file, a file held open by another program, no room at the start and in the middle, the same drive from Settings, *Leave them there* from Setup, one series from its page, and a series that another program was downloading from Enten while it was moved twice. In the mocked preview: each state of the message, the refusals, nine folders, Spanish and light, 900 px, the keyboard, reduced motion. Not tried for real: two physical drives, one that is unplugged during a copy (tests only), qBittorrent's own files (tests only), a chapter of images (tests only), macOS and Linux.

**5. The folder's name.** Today `Odd Taxi/my own NAME odd taxi - 08.mkv` is *Unsorted*, because the file has a name of its own and nothing matches it.

- The file's name is still tried first. When Enten is not sure, it tries the nearest folder that names a series, and takes only the number from the file.
- When both are sure and differ, the file's name wins.
- Without a number it stays *Unsorted*, with the folder's series as the first suggestion.
- The folder is the nearest one with a title. `Season 2`, `v05`, `Winter 2026`, *Romance*, *Favorites* and the like have none, and the folder of the Library itself is never read.
- AniList being sure of a folder's name is not enough, because people also call folders *Old* or *Rainy days*. It also has to be a title of the series (or one picked for it), or have a word in common with the file, or hold only files of that series. A folder with files of two other series is a collection.
- When AniList cannot be asked about the file's name, the folder waits as well. A download in `Unsorted` goes by the name of its release, as before.
- The file is linked and never moved or renamed. The list of *Unsorted* says the folder of each file.

**Built 27 Dec 2026** (`library/names.rs`, `library/sorting.rs`). Tests cover the order, seasons, a chapter of images, folders that only sort or only sound like a series, stray files and collections. In the running app, with made-up names and the real AniList: *Vinland Saga / Season 2*, *Cowboy Bebop* and *Mushishi* gave their files a series and an episode, a file with a series of its own kept it, *Romance* and *Rainy evenings* gave none, and the ones without a number stayed with the right suggestion first. The list was checked in the mocked preview. A folder called like two series (*Berserk*) gets the one AniList puts first, as a file with that name does.

**6. `ComicInfo.xml`.** Read from CBZ files when they are scanned or filed. Enten never writes in a file you own.

- The file name decides; `ComicInfo` fills in what it does not say: series, volume, chapter, title of the chapter. A `Web` address of AniList names the series for sure.
- At most 1 MB of it is read, and a broken one is ignored. CBR and CB7 are not opened.
- **A novel or a manga** (31 Dec 2026): both often have the same name on AniList. An EPUB with text belongs to the entry that is a novel, everything else to one that is not. When there is only the other kind, the file waits in *Files that need a series*, with that one as the first suggestion. What the user picks wins, and is remembered apart for both ([novel.md](novel.md) §2).
- **Which series**, in this order: the user's own pick, the AniList address, the file name (for a download, the name of its release), `Series`, the folder. A file whose name is only a number or a word like *book* or *scan* has no name of its own.
- **Which chapter:** the name, then `Number`, then `Volume`. A `Volume` of 1000 or more is a year, as some comics write it, and is ignored. A chapter that has no volume in its name takes it from `Volume`.
- **The title** is filled in where the chapter has none, without its number (`Vol.1 Ch.2 - A Rainy Lesson` is *A Rainy Lesson*). When a file goes to another series, the title it brought goes with it.
- It is read once and kept in `files.inside`; a file that changed is read again. A file that is only in the cloud is not opened. Folders of images have none.

**Built 27 Dec 2026** (`library/inside.rs`). Tests cover the order, broken and too large files, UTF-16, several addresses, a changed file, and filing. In the running app, with made-up CBZ files and the real AniList: files called `scan_0001`, `012` and `zz page dump` got their series, chapter and title, two downloads were filed by what they say, and the Series page shows the titles. Not tried: files made by real programs (Komga, ComicTagger, Kavita).

**Found while building:** two entries of AniList can match a name equally well, and Enten took the first: *Trigun* went to a prototype, and *Mushishi* to a book that has it as another name. Now the one more people have in their lists goes first (`series/matching.rs`). This is for every match, downloads too. Files that already have a series keep it; *These files are another series* corrects them.

**7. An info file.** `.enten/series.json` in the folder of each series: the AniList number, the mode, and your own title if it has one. Also what AniList says of the series (titles, format, year, how many episodes) and the names of the files there, as Enten reads them. No progress, notes or anything about you, because folders get copied and shared.

- With it, a library is recognized again without asking AniList: on another computer, after *Rebuild*, or after a folder comes back.
- Only in folders that hold one series, and never in one that came from qBittorrent. It is never part of a link you share, and one that comes inside a download is thrown away.
- `library.seriesFile` turns it off, and offers to delete the ones there are (`library_info_clear`: only files Enten wrote, and it says how many went).

```json
{
  "enten": 1,
  "mode": "anime",
  "anilist": 154587,
  "title": "Frieren",
  "series": { "romaji": "Sousou no Frieren", "english": "Frieren: Beyond Journey’s End", "native": "葬送のフリーレン", "synonyms": ["Frieren at the Funeral"], "format": "TV", "year": 2023, "units": 28 },
  "names": [{ "name": "sousou no frieren" }, { "name": "sousou no frieren", "season": 2 }]
}
```

- **What it decides.** A file whose name is in it, or that only has a number, gets its series at once. A name it does not know is asked to AniList first, and the info file is used when AniList is not sure. The user's own pick and an AniList address in `ComicInfo.xml` go before it.
- A file without a number is only taken when its name is a title of the series, or when the series is one film. A season that no name in the file has is not taken.
- **Where it is.** In the folder that has the title, above `Season 01` or `Chapters`. A folder with files of two series, one that only sorts (*Romance*), `Unsorted` and the folder of the Library itself have none. When a series moves, its info file goes along, and a folder with nothing else in it is removed.
- It is written 3 s after the Library changes, and only when something in it is new. Names of files that went stay in it. On Windows its folder is hidden.
- **What it says is not trusted.** At most 64 KB is read, each value is checked, and one that Enten cannot read, or that a later version wrote, is left as it is. A link to another place is not followed.
- Your own title comes back only for a series that was never in this Library. After that, the Library knows better.
- Without internet the series is shown with what the file has. The cover and the rest are asked when AniList answers.
- A folder that is not connected gets its file when it is back. Deleting them says how many folders were away.

**Built 27 Dec 2026** (`library/info.rs`, `Settings/parts/library/InfoFilesRow.tsx`). Tests cover where it goes, folders of qBittorrent, a drive that is away, files that make no sense, and one inside a torrent, shared or not. In the running app, with made-up files: an empty Enten without internet gave 34 files their series and episode in 9 s, with a title given by hand; covers came once it had internet; a series was moved with its file; all were deleted from the running app and written again. In the mocked preview: the question in Settings, some that could not be deleted, a folder away, Spanish and light at 760 px, the keyboard. Not tried: a real download with one inside, a real import from qBittorrent, macOS and Linux.

**8. Rebuild library.** Reads every file of the mode again as if it were new: name, `ComicInfo`, info file, series and episode. For when the Library does not say what is on the disk.

- **Kept:** progress, history, status, score, tags, notes, categories, favorites, covers, your own picks of a series, and which torrent brought a file.
- It is all or nothing: a stop or an error leaves the Library as it was. A folder that is not connected is left alone.
- At the end: *412 files, 29 series. 3 files moved to another episode, 2 need a series*, with the list.

How it is told (added while building):

- **Where:** Settings › Library › *Upkeep*, for the mode you are in. It says first what stays and what can change. Pressing *Rebuild now* starts it, and the message of §6.13's long job says how far it is.
- **What counts:** the name, what is inside a comic, the folder, and what AniList says. What the Library already says does not, and neither does the info file Enten wrote from it: an old mistake would hold itself up. An info file that says *another* series counts.
- **Your own picks stay**, also when you later picked another series for the same name, and so does a series that came from an info file on an empty Library. A download that is still where Enten filed it keeps its series. For this `series_aliases.source` also has `before` (a pick that another one replaced) and `told` (an info file said it).
- **When nothing says a series**, a file keeps the one it had, with its new number if its name has one. The list says whether its name says nothing or AniList did not answer. A file whose name has lost its number keeps the episode.
- No file is moved, renamed or deleted. Only what waits in *Unsorted* goes to its series, as after any scan. *Tidy names* is for the rest.
- Subtitles go with their video. An episode that only a wrong name had made goes away, unless you watched it.
- A series that is left without files leaves the shelf only when nothing of yours is on it: a status, score, note, tag, date, own title or cover, a favorite, progress, or a category you fill by hand. *Pick series* does the same.
- It is not kept across a restart: it has changed nothing until the very end. While a move waits to go on, it does not start (`job_running`).

**Built 27 Dec 2026** (`library/sorting/rebuild.rs`, `library/job.rs`, `Settings/parts/library/RebuildRow.tsx`, `session/parts/library/`). Tests cover what is kept, renamed files, picks and info files, names that say nothing, AniList not answering, a folder that is away, files in *Unsorted* and what is left on the shelf. In the running app, with made-up files and the real AniList: two renamed files went to their right series and episode, four that an older version had filed wrongly were corrected, and progress, history, notes, picks, covers and favorites stayed the same; *Stop*, and ending the app by force at file 25 of 49, changed nothing; a second rebuild found nothing to change; a drive that is away was left alone. In the mocked preview: the question in Settings, running, the list at the end, an error, manga in light, English, 900 px. Not tried for real: an empty database, files waiting in *Unsorted* (tests only), macOS and Linux.

**9. How files are named.** Four templates, in Settings › Library › *Names*: episode, film, volume, chapter. The ones of §1 are the default, and *Back to Enten's* brings them back.

- Pieces: `{title}` `{season}` `{ep}` `{vol}` `{ch}` `{unit}` (its title) `{group}` `{res}` `{year}`; `{ep:03}` for three digits; `/` for a folder. They are buttons, so nobody has to type them.
- The preview is made by the same code that files, with files of your own library: a long title, a decimal chapter, no group.
- Refused, with the reason: without `{title}`, without the number of its kind, a path that leaves the folder, and one Enten could not read back to the same episode.
- It counts for what is filed from then on. For the rest there is *Tidy names*.

How it is told (added while building):

- **Where:** Settings › Library › *Names*, the two templates of the mode you are in. *Change* opens the field with the pieces that fit that kind, up to three files of your library with their new names, and *Save*. *Save* is off while there is something to correct. Enter saves, Esc closes.
- **Which pieces:** `{season}` and `{ep}` only for episodes, `{vol}` for manga, `{ch}` for chapters, `{res}` for anime, `{unit}` for all but films, the rest for all. At most 200 characters and 6 folders.
- **A piece without an answer is left out**, with its brackets, its dash or the letter before it: `{title} - {ep:02} - {unit} [{group}]` is *Berserk - 07* when nobody gave the episode a title. A folder that would be empty is left out too. `{unit}` is the title AniList or `ComicInfo.xml` has.
- **Read back:** `{title} {ep}` is refused, because *Mob Psycho 100 05* does not say where the title ends. `Unsorted`, hidden folders, `..`, a drive and `\` are a path that leaves the folder.
- **A path that is too long** loses the title of the episode first, then part of the series' title.
- **Folders of images** are named as the file would be. With Enten's own template a chapter stays `Chapters/c012`, as in §1.
- **Extras** go to `Extras` in the folder of the series, wherever the template has it. A template with no folder for the series (`Films/{title}`) gives them `{Title}/Extras`, and has no info file.
- **What was filed before keeps its name**, and is still known as filed by Enten: *Pick series* moves it, and an *Unsorted* download goes to its place. For this the last 12 sets that named a file are kept in `app_state` (`library:names`).
- A template that does not hold, in a `settings.json` changed by hand, is replaced by Enten's own.

**Built 27 Dec 2026** (`library/naming.rs`, `library/naming/preview.rs`, `Settings/parts/library/NamesGroup.tsx`, `NameEditor.tsx`). Tests cover each piece with and without an answer, what is refused and why, long paths, folders of images, extras, and files named by an earlier template. In the running app, with made-up downloads and the real AniList: an episode went to `Shows/Frieren - Beyond Journey’s End (2023)/` with its title, its subtitle beside it and its opening in `Extras`; a film to `Films/`; a chapter got the title in its `ComicInfo.xml`; after the template was changed the next episode followed the new one, *Pick series* still moved the earlier one with its subtitle, and a rebuild kept every series and episode. In the mocked preview: each error, the pieces, the keyboard alone, Spanish and light at 900 px, manga. Not tried for real: sharing a whole series from a folder like `Shows/…` (tests only), macOS and Linux.

**10. Tidy names.** Renames files that are there, with the templates of 9. It works on one series, several, or all of a mode.

- First a list of every file with its old and new name. You can untick some. Nothing changes before you press *Rename 24 files*.
- Files stay in the library folder they are in. Subtitles go with their video. Nothing is ever overwritten, and folders left empty go.
- Files Enten did not file are not ticked by itself: they are yours. Files qBittorrent may still use cannot be ticked, and it says why.
- *Undo* puts every name back. It is there until the next time you tidy, also after a restart.

How it is told (added while building):

- **Where:** Settings › Library › *Names*, for a whole mode; *Select several* in the Library; *More* on the Series page. All three open the same dialog.
- **The dialog** lists the files by series, each with its old and new name. With several series each shows its first lines, and *Show 20 more* the rest. *Tick all* works on one series, *Tick every file* on the whole list.
- **The new name is made from what the library knows of a file**: its series, its episode, group and resolution. The old name does not matter, so it is also for files with a name of another program.
- **Extras** keep their own names. When the folder of their series is another one now, they are one line, and go together.
- **A chapter made of images** is renamed as a folder, with everything in it.
- **Two files that want the same name:** the second gets ` (1)`. Two that have each other's name swap them.
- **A folder that is not connected:** its files are in the list, cannot be ticked, and it says why. The others go.
- **It runs as the one long job**, with *Stop* and *Go on*. A file that is open is tried once more at the end. What kept its name is listed with the reason.
- ***Undo*** is in the message at the end, and in the dialog with the date. A file you moved or renamed since is left alone. One that cannot go back now, because it is open or its old name is taken, stays in *Undo* for another try. When nothing got a new name, the *Undo* of the time before stays.
- *Pick series* still moves a file that was tidied. When its release does not say the episode, the file is only linked, and stays where it is.

**Built 28 Dec 2026** (`library/sorting/tidy.rs`, `library/tidying.rs`, `Library/parts/tidy/`, `Settings/parts/library/TidyNamesRow.tsx`). Tests cover episodes with subtitles, films, volumes, folders of images, extras, names that are taken, files that swap names, a file that is open, a drive that is away, a stop, *Undo* in parts, and *Pick series* after it. In the running app, with made-up files: 35 anime files were renamed and the one another program had open kept its name; after a restart *Undo* put every file back, with progress, history and lists as they were; the app was ended by force at file 29 of 40, *Go on* did the rest and *Undo* put all 40 back; 12 manga files the same from the message, with one drive away. In the mocked preview: the three places it opens from, 4000 files, errors, the keyboard, Spanish and light at 900 px, manga. Not tried for real: a file that is being shared, macOS and Linux.

**11. Drop to add.** Drop videos, manga or whole folders on the window. A dialog groups them by series, with Enten's guess, and you can pick another.

- *Copy* or *Move*: it starts on *Copy*, so what you dropped stays where it was.
- They pass the same checks as a download, and are filed and named like one. What is not a video, manga or subtitle is left out and listed.
- Files that are already in a library folder are not copied: only their series is asked.
- *Add files…* in the Library does the same with a picker, for the keyboard. A torrent in the same drop goes to Downloads, as before.
- **Where a dropped file is:** the page only gets its content, which is no good for 2 GB. On Windows, WebView2 says the place (`ICoreWebView2File::Path`, proved 29 Dec 2026). On Linux the drop says it. On macOS only *Add files…* works.

How it is told (added while building):

- **The dialog** has one line per series: its cover, *Episodes 1–12, 14*, how many files, their size, how many of those you have already, and *Another series*. A line can be unticked. Names Enten does not know come first, with *Pick series*; without one they wait in *Unsorted*.
- **It looks at one mode.** When a drop only has things for the other mode, it turns to that one by itself. When it has both, it says so and one press turns it.
- **What is left out** is one closed line with a count. Opened, it says why: not a video, manga or subtitle; not what its name says; subtitles without their video; no permission; for the other library.
- **A subtitle** goes in with the video it is named after, and gets its name. A chapter made of images comes whole or not at all.
- **The checks** are those of a download (§1, Safety): the type by its content, then the scan of the system, once per file or per folder of images. A file with a threat stays out and in its place, and is in the Safety log. At *Strict* one that could not be scanned stays out too.
- **The same file twice:** what is in the library already, byte for byte, is not added again, wherever it is.
- **It runs as the one long job**, with *Stop* and *Go on*, also after Enten was closed in the middle. A file is copied under a hidden name first and gets its own when it is whole, so half a file is never in the library.
- **Move** renames on the same drive. Between drives it copies, and deletes the old one only after the new one was compared with it. Folders of the drop left empty go.
- **What you pick is remembered**, as with *Pick series*.
- **Names AniList has to be asked about** take about two seconds each, which is its limit. The dialog says how many files it has looked at, and closing it stops the asking.
- More than 50,000 files in one drop is refused.

**Built 29 Dec 2026** (`src-tauri/src/drop_paths.rs`, `library/adding.rs`, `library/adding/bring.rs`, `library/sorting/added.rs`, `library/service/adding.rs`; `src/utils/functions/dropPlaces.ts`, `src/components/session/parts/add/`, `Library/parts/AddFilesMenu.tsx`). Tests cover what goes in and what stays out, subtitles, chapters of images, the same file twice, *Copy* and *Move* on one drive and between two, a stop, a crash, a folder that is away, and what a pick remembers. In the running app, with made-up files dropped on the window: a 2 GB video without its content passing through the page, a folder, and a name with special characters; the app was ended by force in the middle of the 2 GB, *Go on* did the rest, and what was dropped had not changed; the same drop again added nothing and said why; manga dropped while on anime was moved to the manga library with a chapter of images; a file from *Unsorted* got its series; a torrent in the same drop went to Downloads. In the mocked preview: errors, 40 series at once, the keyboard, Spanish and light, 900 px, manga. Not tried for real: the picker of *Add files…* (it is the one Settings uses), a file with a threat, *Move* between two physical drives, macOS and Linux.

**12. Manga files.**

- **Pack image folders** (`library.packCbz`, off): a chapter that arrives as a folder of images is filed as one CBZ. Only what Enten files, never folders you placed. A download that is going to be shared is not packed, because its torrent needs the images as they were.
- **Prefer volumes** (`library.preferVolumes`, off): when a volume arrives, the loose chapters it has inside go to the recycle bin. Which ones it has is read from the volume itself (`c041` in the names of its pages, or `ComicInfo`). If it does not say, nothing goes.
- It keeps chapters of a favorite (D-67), one you are in the middle of, and shared ones. What you read stays read.
- With the setting off, *Duplicates* lists those chapters, and you decide.
- **Changed from the SPEC:** the recycle bin in place of a `.replaced` folder that is deleted after 7 days. Nothing is deleted for good by itself, as in *Duplicates*.

How it is told (added while building):

- **Where:** Settings › Library › *Manga files*, in manga only. Both count for what arrives from then on.
- **What is packed:** a folder of images whose name has a chapter or a volume, and the only folder of images of a release without books when it has three or more. Pictures beside a book, covers and art stay as they are. *Drop to add* packs what you add too.
- **How:** the images go in as they are, not compressed again, and a `ComicInfo.xml` beside them goes in too. The file is read back and compared with the images before they go. The same images always make the same file, so a chapter that is here already is known. When packing fails, the images are filed as they came.
- **Sharing a packed chapter** makes a new torrent, because the one it came from needs the images. One that came from a private tracker cannot be shared.
- **A volume says its chapters** with at least three pages of each. The bookmarks of a `ComicInfo.xml` count when they say a chapter. A volume after the first that says it has chapter 1 counts its own chapters again, and is not believed. Neither is one with more than 100.
- **What stays when a volume comes**, besides the above: what you chose to keep in *Duplicates* or *Finish by a date*, a file with more than one chapter, one of qBittorrent, and one outside your folders. Favorites follow `storage.favourites`.
- **A message** says the series, the volume and how many chapters went. They can be brought back from the recycle bin, and the next scan finds them.
- **In *Duplicates*** the chapter says *Volume 5 has it*, and all of its loose files can go. *Keep both* keeps them.
- **Volumes that were here before** are read once more for their chapters, in the first scan after the update (`app_state`, `library:chapters`).

**Built 29 Dec 2026** (`library/packing.rs`, `library/volumes.rs`, `library/duplicates.rs`, `library/service.rs`; `Settings/parts/library/MangaFilesGroup.tsx`, `components/session/parts/library/VolumeNotice.tsx`). Tests cover what is packed and what is not, the same images twice, a stop and a crash in the middle, how a volume says its chapters, and each thing that stays. In the running app, with made-up files and the real recycle bin: two folders dropped on the window became CBZ files with their `ComicInfo.xml`; with *Prefer volumes* off, a new volume took nothing and *Duplicates* offered its two chapters; with it on, the chapters of a volume went, and the one being read, one the volume does not have, those of a favorite and those of a volume that says nothing stayed; of three downloads, the shared one stayed as images, and the others, one of them a volume made of images, were packed. In the mocked preview: dark and light, English and Spanish, 900 px. Not tried for real: sharing a packed file with DHT on, a private tracker, macOS and Linux.

**13. Covers that work offline.** The covers and wide pictures of the series in your library are kept in `<app data>/images/series`, and the page gets them from the app's own address, as your own covers (§6.12-3).

- They are fetched once in the background, two at a time, and again only when AniList changes one. They go through the proxy (F100); today the page asks for them past it.
- Series that are not in the library still come from AniList. A picture of a series that left goes after 30 days.
- They are not in the backup: Enten can fetch them again. Settings says how much room they take.
- While Enten is locked, the address answers nothing.

How it works (added while building):

- **The address** is `enten-cover…/<series>/cover` or `/banner`, and only series of the library have it. After `v` it has the name AniList gave the picture, so a new picture is a new address and a new file.
- **One that is not here yet** is fetched when a page asks for it, and those come before the ones in the background, up to six at once. The background starts 15 seconds after Enten and looks again when the library changes and every six hours: covers first, then the wide pictures, the series used last first.
- **Without a connection** Enten asks once, and then not again for 30 seconds, so a shelf does not wait for each cover. The background tries again after ten minutes. What did not come shows as today: the colour of the series and its first letter.
- **The 30 days** count from the last day a series of the library needed the picture, also for one that AniList changed. They are read from the date of the file.
- **Only AniList's own picture address is fetched,** at most 10 MB, and only a JPEG, PNG, WebP or GIF by its content is kept.
- **Not kept:** pictures of people, of related series and of what you search for.
- **The media panel of the system** cannot open the app's own addresses, so it gets the file.
- **Where:** Settings › Library › *Upkeep*, *Covers that work without internet*. There is nothing to turn on.

**Built 29 Dec 2026** (`series/pictures.rs`, `series/covers.rs`; `Settings/parts/library/PicturesRow.tsx`). Tests cover which series get the app's address, one picture asked for by several at once, one AniList does not have, a connection that is away, a file that is not whole, the 30 days, and the lock. In the running app, with 23 series and AniList's real pictures: all 46 came (7 MB) and the page asked AniList for none itself; started again with a proxy that does not answer and AniList blocked for the page, every kept cover was there and nothing went past the proxy; a missing one came by itself once the connection was back. In the mocked preview: the row in Settings, dark and light, English and Spanish, 900 px. Not tried for real: the 30 days (the tests move the clock), the lock with a real PIN, the media panel, macOS and Linux.

**14. How much you shared.** The count goes on after a restart, in `torrents.uploaded_bytes`, written every 30 s and when Enten closes. *Stop sharing at 1.0* then means what it says. Before, it started from zero each time, so a torrent could share for ever.

- When you share a torrent again after it reached its goal, the goal counts from there, and remembers that too.
- *What you share* and Downloads say the total: *4.2 GB, 1.3 times its size*. What was shared before this is not known and counts as zero.

How it works (added while building):

- **What counts.** librqbit counts from zero each time a torrent starts: after a restart, a pause, a new speed limit, or when the network adapter comes back. Enten looks once a second and adds up what each count grew by.
- **When it is written.** Every 30 seconds, when Enten closes, and before a torrent stops, gets a new limit or leaves the session. When Enten is ended by force, or Windows shuts down, up to 30 seconds are lost.
- **The goal counts everything,** also what was sent while the torrent was still downloading, as other clients do. A pause by hand does not start it again; before, it did.
- **Shared again after its goal,** it counts from there (`torrents.seed_from`). So does one that is past its goal already when you share it again, because the goal was lowered or it was stopped by hand. The hours of the goal count from the moment you share it again, as before.
- **Where the total is:** *What you share* (also for a paused one, and one you just stopped), the rows of Downloads that are shared or done, and the detail sheet, *Shared*. Under a tenth of its size only the bytes are shown.
- **Not known:** what qBittorrent had sent of a torrent that was imported.

**Built 29 Dec 2026** (`engine/sent.rs`, `engine/persist.rs`, `engine/net.rs`, `lib.rs`; `src/utils/functions/sentWords.ts`, `Library/parts/SharedRow.tsx`, `Downloads/parts/DownloadsRow.tsx`, `DownloadDetailSheet.tsx`). Tests cover a count that begins again, a restart, a goal reached over two sessions, sharing again after the goal and after a restart in between, a pause by hand, a goal that was lowered, a new limit, and *Remove* at the goal. In the running app, with a second client on the same computer: three downloads of a torrent counted three times its size, also when the window was closed within the 30 seconds; after a restart, with 2 as its goal, it stopped at once; shared again and ended by force, it stopped at exactly five times its size; a transfer of 26 MB whose limit was changed halfway lost nothing. In the mocked preview: both pages, dark and light, English and Spanish, 800 to 1280 px. Not tried for real: other people on the internet, a private tracker, Windows shutting down, macOS and Linux.

**15. Play from the keyboard.** `P` on a card, focused or under the pointer, does what its button does: *Watch E12*, or *Find E12* when it is not here. Manga that is here opens in your manga program (§6.16-3).

- **Changed from the docs:** they also give *Space* to it. *Space* already opens *A look inside* (§6.6), and stays so. The note on the shortcuts says both.

How it works (added while building):

- **Which card:** the one under the pointer or the one with the focus, whichever was reached last. The large favorites at the top of *Favorites* count too.
- **In *A look inside*** `P` does what the button there does.
- **Nothing next:** a message says so, as *Nothing to watch next in Demon Slayer.*
- **It stays out** while you type, while a list, a menu or a window is open, while *Select* is on, and with Ctrl, Alt or ⌘.
- **The note** is a line under the shelf with all its keys: the arrows, Enter, `P`, Space and `E`; with *Select* on, the arrows and Space. It is not there on narrow windows and touch screens. The tooltip of *Watch E12* on a card names the key.

**Built 29 Dec 2026** (`Library/utils/usePlayKey.ts`, `useGoOn.ts`, `play.ts`; `Library/parts/ShelfKeys.tsx`, `GoOnButton.tsx`, `LookInside.tsx`). The button and the key ask the same function what comes next. Tried in the running app with real key presses: an episode that is here (it asks which player, as none was picked), one that is not, a card under the pointer, and a chapter that is here. In the mocked preview also: nothing next, the favorites, *A look inside*, the pointer after the keyboard and the other way round, the search field, an open window, *Select*, a drop-down list, Ctrl, dark and light, English and Spanish.

**16. Seasons as one card, and the watch order.** Both use AniList's relations.

- **One card:** the parts of one story in the Library (seasons, films, side stories, recaps) share a card with a stack behind it and *3 parts*. It shows the part you would go on with. A press opens it in place (`?franchise=<id>`), in order.
- Only parts that the tab and the filter show are in it. One part alone is a normal card. Counts, the hero and *All* still count series.
- *Keep it apart* takes a series out of its group, for when AniList joins too much. `library.groupFranchises` turns it all off (default on, as in the SPEC).
- Spin-offs and other versions of the same story keep their own card, and anime and manga never share one.
- **Watch order** (*Reading order* for manga) on the Series page: the whole story as a line, by date of release, with format, year, how far you are, and whether it is in the Library. A part that is not has *Plan*. *Plan the rest* puts all the missing ones in *Planned*, in that order.
- *My order* lets you drag them, and is kept. Films and extras can be hidden. Spin-offs and other versions are shown apart. It takes the place of *Related* for the parts it has.
- AniList has no order by story, so Enten does not claim one.
- Relations are asked 50 series at a time, up to three steps away, and kept 7 days. Without internet, what is known is used.

How it works (added while building):

- **What makes one story:** AniList's *prequel*, *sequel*, *side story*, *summary* and, for anime, *compilation*. A *parent* counts only when that one does not call this one a spin-off: AniList says *parent* in both cases. Manga compilations stay out, because they are collections of stories that have nothing to do with each other. A card of a story is called like its first part.
- **The part it shows** is the one you are in, else the first that is not over, else the first. What the card says and what its buttons do is about that part. It stands where the first of its parts stands in the order you picked.
- **Open**, the parts are in a tray under the row of the card, in the card style you have. The tray has *Watch order*, *Keep one apart* and *Put together*. Escape closes it, and the focus goes back to the card. The arrows go through the parts too.
- **While *Select* is on** every series has its own card, because it picks series. The three large ones on top of *Favorites* stand by themselves too.
- ***Keep it apart*** is in the tray, on the Series page under the line, and *Edit a series* has the way back. It has an Undo. A series that is kept apart still has its place in the line of its own page. On the pages of the others it is with the spin-offs.
- **The line** says how far you are with a dot: done, begun, in the library, not in it. More than 14 parts show the ones around this series, and *Show all*. *Films and extras* are in sight until you hide them, and that is kept on this computer for every series. The last episodes of a story can be a special (*Attack on Titan: The Final Chapters*): those are not extras.
- ***Plan the rest*** adds what is in sight, one after the other. Its Undo takes all of them out again.
- ***My order*** is one for the story, whichever part you change it from. *By date again* goes back.
- **When it is asked:** the series of the library in the background, and the one you open when its page is asked. Each time, AniList is asked up to three steps further than what is known. So a very long story is complete after a while, not at once.
- **In a narrow *List*** the buttons of a line come over its end, so that the names have room.
- **Without internet**, *Plan* and *Plan the rest* use what AniList said about a part before, however old.

**Built 29 Dec 2026** (`series/relations.rs`, `library/franchise.rs`; `Library/utils/stacks.ts`, `Library/parts/stacks/`, `ShelfGrid.tsx`; `Series/parts/story/`, `Series/utils/useStory.ts`). Tests cover what joins and what does not, spin-offs that call the main story their parent, manga compilations, the seven days, three steps, a relation AniList takes back, *Keep it apart*, an order of your own, and planning a part without internet. In the running app, with the real AniList: the six other parts of *Mob Psycho 100* planned with one press were one card of seven, and eighteen series again with grouping off; one part kept apart and an order of one's own were still there after a restart and after AniList was asked again; *Trigun* and *Trigun Maximum* for manga, with two spin-offs beside them; the keyboard alone; without internet, the cards and the line from what was known. In the mocked preview: all twelve card styles, the List and Compact, 2 and 500 series, groups that arrive late, *Select*, filters and tabs, dark and light, English and Spanish, 900 px, reduced motion. Not tried for real: a story longer than three steps, macOS and Linux.

**Commands and types** (24 commands, one event): [`ipc.md`](ipc.md) → *Library, sixteen more*.

**Settings** (6 new keys; `library.groupFranchises` is already in the schema):

| Key | Default |
|---|---|
| `folders.more.anime`, `folders.more.manga` | `[]` |
| `library.names` | the four templates of §1 |
| `library.seriesFile` | `true` |
| `library.packCbz` | `false` |
| `library.preferVolumes` | `false` |

**Migration 0022** (`schema-v14-library-sixteen.sql`), all of it at once:

```sql
CREATE TABLE collections (               -- 1. The app says "category". M22 adds the ones that fill themselves
  id         INTEGER PRIMARY KEY,
  mode       TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  name       TEXT NOT NULL COLLATE NOCASE,
  position   INTEGER NOT NULL,
  sort       TEXT NOT NULL DEFAULT 'mine',
  takes_new  INTEGER NOT NULL DEFAULT 0 CHECK (takes_new IN (0, 1)),
  created_at INTEGER NOT NULL,
  UNIQUE (mode, name)
) STRICT;
CREATE UNIQUE INDEX collections_takes_new ON collections(mode) WHERE takes_new = 1;
CREATE TABLE collection_items (
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  series_id     INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL,
  PRIMARY KEY (collection_id, series_id)
) STRICT;
CREATE INDEX collection_items_series ON collection_items(series_id);

ALTER TABLE library_items ADD COLUMN note TEXT;                                -- 2
ALTER TABLE files ADD COLUMN inside TEXT CHECK (inside IS NULL OR json_valid(inside));   -- 6, 12: what ComicInfo and the pages say
ALTER TABLE torrents ADD COLUMN seed_from INTEGER NOT NULL DEFAULT 0;          -- 14: uploaded_bytes when it was last shared again

CREATE TABLE picture_cache (             -- 13. Can be fetched again
  series_id  INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('cover','banner')),
  url        TEXT NOT NULL,              -- the AniList address it came from
  bytes      INTEGER NOT NULL,
  fetched_at INTEGER NOT NULL,
  PRIMARY KEY (series_id, kind)
) STRICT;

CREATE TABLE relation_nodes (            -- 16. AniList's facts of each part, also of ones that are not in the library
  anilist_id INTEGER PRIMARY KEY,
  mode       TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  media      TEXT NOT NULL CHECK (json_valid(media)),
  asked_at   INTEGER                     -- NULL: only seen beside another one, its own relations are not known
) STRICT;
CREATE TABLE relation_edges (
  from_anilist_id INTEGER NOT NULL REFERENCES relation_nodes(anilist_id) ON DELETE CASCADE,
  to_anilist_id   INTEGER NOT NULL REFERENCES relation_nodes(anilist_id) ON DELETE CASCADE,
  relation_type   TEXT NOT NULL,
  PRIMARY KEY (from_anilist_id, to_anilist_id, relation_type)
) STRICT;
CREATE INDEX relation_edges_to ON relation_edges(to_anilist_id);
CREATE TABLE franchise_prefs (           -- the user's own: kept when AniList is asked again
  anilist_id INTEGER PRIMARY KEY,
  position   INTEGER,                    -- "My order"
  apart      INTEGER NOT NULL DEFAULT 0 CHECK (apart IN (0, 1))
) STRICT;
```

The job that is running and the last tidy are kept in `app_state`, which is there already.

**Not in this:** categories that fill themselves by a rule and AniList's custom lists (F132, F140), downloads per category (M09), `.nfo` files for media servers, hardlinks (F61), an order by story, writing `ComicInfo`, noticing what you play outside Enten.

**Done when:**

1. A series is in two categories, each in its own order, after a restart and after restoring a backup.
2. A library moves to another drive while one file is shared and another is playing; it is stopped halfway, the app is killed halfway, and no file is lost, doubled or cut.
3. *Leave it there* changes nothing on the disk, and every episode still plays.
4. With an empty database, *Rebuild* over folders with info files brings every series back without asking AniList who they are. With a full one, progress, notes and picks are the same before and after.
5. Every name the templates make is read back to the same episode, and *Undo* of a tidy gives every old name back.
6. A dropped 2 GB video is filed without its content passing through the page.
7. *Prefer volumes* sends nothing when the volume does not say what it has, and never the last copy of a chapter.
8. Without internet, every cover of the Library is there after a restart.
9. A torrent that shared 0.6 of its size shares 0.4 more after a restart, and then stops.
10. Two seasons and a film are one card, and three with grouping off. *Keep it apart* stays after AniList is asked again.
11. All of it with the keyboard alone, in both languages and modes, at 900 px, with 2 and with 500 series.

### 6.14 Twelve more things for the Library (D-93)

> **Asked for by Yassett on 29 Dec 2026 (D-93).** The list was the approval; the details below were decided while building. Commands and types: [`ipc.md`](ipc.md).

| # | What |
|---|---|
| 1 | Missing episode gaps |
| 2 | File health check |
| 3 | Merge and split entries |
| 4 | Export and import |
| 5 | Hidden categories behind the lock |
| 6 | Free up space |
| 7 | Rewatch count and episode history |
| 8 | Where specials and OVAs go |
| 9 | Cleanup rules |
| 10 | Episode thumbnails and seek previews |
| 11 | Language and quality badges and filters |
| 12 | Play queue across series |

### 1. Missing episode gaps

A card says *E7, E10 missing*; numbers in a row are one, *E7–9*. The Series page says it above the episodes, quick edit and *A look inside* under the title. *Find* opens *Get missing* with only those numbers (`/Series/:id?get=gaps`). *Yours* in the filter has *Gaps in the middle*.

- A gap is a whole number that is out, not here, not watched and not on its way, **between** the first and the last one that is here or watched. What comes after the last one is *Get missing*, as before; what comes before the first one was never wanted. Halves and specials are never a gap.
- A dropped series has none.
- A chapter that is in a volume you have is not missing. While Enten does not know which volume a chapter is in, and you have volumes, it does not say it is missing.
- AniList has no count for most manga that still come out. Then the numbers between two files are added when they are filed. More than 400 at once is a number that was read wrong, and adds nothing.

**Built 29 Dec 2026** (`library/items.rs`, `series/units.rs`, `Library/parts/GapsLink.tsx`, `Series/parts/GapStrip.tsx`). Tests, and the pages in the mocked preview.

### 2. File health check

Settings › Library › *Upkeep* › *Check files*. Enten looks at each file once, in the background, and again when its size or date changes. The list says by series what is wrong, and *Find another*, *It is fine* and *Recycle bin* are what can be done.

| It says | When |
|---|---|
| Does not open | libmpv, or the ZIP of a book, cannot read it, or there is no picture or page in it |
| Ends too early | going near its end comes out far before that: a download that was cut off |
| Damaged in the middle | going to 20, 40, 60 or 80 % comes out somewhere else, or some pages do not add up |
| So long, and it should be about so long | less than 60 % or more than 2.6 times AniList's length, when that is 5 minutes or more. Not for a file with several episodes |
| No sound in it | no audio track |
| Not in your language, Subtitles only in … | none of *Languages you hear* or *read* (Settings › Playback), and all its tracks say their language. No subtitle track is not a problem: they may be in the picture. A video you can hear in your own language needs none |

- One file at a time, 0.3 s apart, about 0.15 s each. Never while the built-in player plays. A file that is only in the cloud is not read, and nothing is kept open.
- *Look at new files by itself* (`library.checkFiles`, on) stops it. *Check all again* looks at once at every file of the mode.
- Books are read to their end: each page has to add up. Only CBZ and ZIP; a PDF, an EPUB or a RAR is left out.
- *It is fine* keeps a file off the list until its size changes. *1 you called fine* shows those.
- What goes to the recycle bin takes its subtitles, or the other pages of its chapter, with it. What was watched stays watched, and sharing ends first.
- Videos need the libmpv that comes with Enten, so for now only on Windows. Elsewhere the list says so.
- On the Series page a file has its badges (11), and one that does not play to its end says so.

**Built 29 Dec 2026** (`library/media.rs`, `library/service/health.rs`, `player/watch/probe.rs`, `Library/parts/health/`, `Settings/parts/library/HealthRow.tsx`; migration 0026). The probe was run on real files: a good one, one cut in half (MKV and MP4), one with zeros in the middle, one of only zeros, one in HDR.

### 3. Join and split

AniList has an entry per season, and a show on disk can be one. *Join with another entry…* and *Split off a part…* are in *More* on the Series page.

- **A rule, not a rename.** `series_parts` keeps one row per joined or split part: which numbers of which entry belong where. Everything that finds out what a file is (filing a download, the scan, *Pick series*, *Rebuild library*, adopting what qBittorrent has) goes on finding the AniList entry it always found, and asks the rules last. So files that come later land in the right place too, and no file is moved or renamed.
- **Join.** The other entry goes on inside this series: its episode 1 becomes the one after the last here, or the number the user picks. Files that already count on (`13` … `24` of an entry with 12) keep their numbers. Units, progress, history, files and extras move. The series is as long as the parts together, and its airing dates are those of the last part. What this one lacks (score, note, tags, categories, the earlier dates) comes over, and the other one leaves the shelf with everything on it kept for the way back.
- **Split.** A range of numbers becomes another entry, counted from 1 or from the number the user picks.
- **Taking it back** is in the toast and in the strip above the facts of both pages. Numbers that came later go back as well.
- Refused: two that are joined already, numbers that both have files or progress at, an anime with a manga. Otherwise nobody could tell them apart again.
- *Find* for a number of a joined part looks for the part's own name and number, then for this series' name, and files what it gets under the part.

### 4. Export and import

Settings → Library → *Your list as a file*.

- **Export** writes one file where the user says: *JSON* (everything), *CSV* (one line per entry, for a spreadsheet) or *MyAnimeList XML* (anime or manga, one a file, as MyAnimeList has it). In the JSON: ids of AniList and MyAnimeList, titles, status, progress, score, note, own tags, categories, favourite, times seen again, dates, and which numbers were watched when.
- A joined series (§6.14.3) goes out as the entries it is made of, so any other app can read it. Files on disk, their paths and torrents are not in it. Hidden categories (§6.14.5) are only in it while they are shown.
- What MyAnimeList does not have is named after the export.
- **Import** reads the same three, also a `.gz` as MyAnimeList gives it. It first says what it found: how many, how many are in the library already, and which ones have no id and are left out. Then the user picks: *Only add what is missing* (as it comes) or *Also change what I have*.
- **Progress is never taken away**: a list that is behind does not unmark an episode. Files never change.
- Entries that only have a MyAnimeList id are asked for at AniList, 50 at a time and through its limiter. What it does not know is named at the end.
- Before an import that changes what is there, the library is written to `<app data>/lists/library-<date>.json`, and the dialog says where.
- A CSV cell that would start a formula in a spreadsheet gets a `'` before it, and loses it again when read back.

### 5. Hidden categories

*Hidden behind the lock* is in the menu of a category. The gear of the Library has *Hidden categories*, which shows them and hides them again.

- **With a PIN**, a hidden category and every series in it are out of sight from the start of the app: Home, the Library with its counts, tabs and filters, favourites, stories, duplicates, lost files, *Check files*, *Tidy names*, people, the season list and the Series page (`not_found`). An export leaves them out too.
- **They are shown** with the PIN or Windows Hello, and stay until Enten locks or closes, or until *Hide again*. Unlocking Enten does not show them. A wrong PIN counts as one on the lock screen, with the same pauses.
- **Without a PIN** nothing is hidden, since nothing could show it again. The row links to Settings → Security. Taking the PIN away, or recovering from a forgotten one, brings them back into sight.
- While they are hidden the row does not say how many there are.
- A series that is also in a category in sight is still hidden.
- A hidden category does not take the new series.
- *Download finished* does not name a download of a hidden series, and neither does it one of an adult series while *Hide 18+* is on: it says that a download is ready.
- **Not hidden**: Downloads, the files and folders on disk, and what a player shows. This keeps eyes off the shelf. It encrypts nothing.

### 6. Free up space

*Free up space…* is in *Space* at the top of the Library (`#/Library?space=1`).

- It lists the series that have something watched on this computer, the most bytes first, with how many files, when the last one was watched, and how many are being shared. First only the finished ones; *All* also has the ones you are in the middle of.
- A file counts when **every** episode or chapter in it is done. Extras belong to no episode and stay.
- **Recycle bin** takes only those files, with their subtitles. They stay marked as watched. One that is being shared stops, as with any file that goes.
- **Move to another folder…** is the move of §6.13 and takes the whole series. With a single folder there is a link to add one.
- Nothing is marked to begin with. *Mark all but favourites* does what it says; a favourite can still be marked by hand.

### 7. Watched again, and when

- **Watch it again** (*More* on the Series page, or the status *Rewatching* anywhere) begins the series from nothing: the progress goes to the side in `rewatches.before`, and the history stays. Up next starts at the first episode.
- **It counts by itself.** When the last episode is watched again the series is *Watched*, `repeat_count` goes up by one, and the date it was first finished stays. *Watched* set by hand counts too, if everything that was done before was seen again.
- **Leaving it before the end** (*Stop watching it again*, or back to the status it had) puts everything back as it was and counts nothing. Paused or dropped, it waits. So Undo in the toast loses nothing.
- Unmarking an episode of a series that was just finished again goes on with that time. It takes away only the dates of that time.
- What was done before still counts in the numbers of Home and in an export while a rewatch goes on.
- **When you watched it…** lists every episode or chapter with its day, apart for each time through the series. What was marked by hand says so: that is when it was marked. A player that finishes an episode that was done already writes the new date down.
- *Times watched again* in *Edit* is for the times before Enten. *Detailed info* shows it.
- The JSON of §6.14.4 has every date (`times`), and an import puts back the ones that are not there.

### 8. Specials and OVAs in their place

- *Comes after…* in the menu of a special gives it a place between the episodes: after E12, or 0 for before the first. *Place in another series…* (*More* on the Series page) does it for an OVA or a film that is an entry of its own; the other series is picked from your library.
- Once the last episode you have done is the one before that place, it is what comes next: on the card, in the hero, in *A look inside*, in *Pick for me* and on the Series page. Of another series the button says its name.
- **It never stands in the way.** An episode you are in the middle of goes first, one that is not on this computer is not suggested, and once you watched something after the place it is not asked for again.
- A place after the last episode makes it come next when the series is finished.
- One thing has one place. It keeps its own progress, status and page: only the suggestion changes. The Series page lists what has a place, with *Take out*, and the other one says where it goes.
- A dropped, hidden or adult series (while *Hide 18+* is on) is not suggested through another one.
- *Tonight* on Home follows places too: `E12–E13 + Its OVA`. An OVA that has a place is not offered there by itself before its turn. *Continue* only has what was begun, so places do not change it.

### 9. Cleanup rules

*Settings → Library → Upkeep → Cleanup rules* (`#/Library?clean=1`), *Cleanup rule…* in the menu of a category and in *More* on a Series page. There is none to begin with.

- A rule says after how many days what you watched goes, and how many of the last ones stay. It starts with 7 days and the last 2.
- **The nearest counts:** the one of the series, else of its categories, else the one for the whole mode. Of two categories, what leaves the most: *Never* before any, else the more days and the more that stay. *Never* on a series or a category keeps it out of a wider rule.
- **What always stays:** favorites, a file that is being shared (until that is over), one with an episode in it that is not done, one with no date of when it was done, extras, and everything of a series that is not in the library. While a series is watched again only what was done this time counts.
- A file that came after its episode was watched counts from when it came (`files.added_at`), so getting something again to watch it once more is safe.
- Before it is saved the rule says what would go now, how much and of which series. Two minutes later the first ones go, so *Undo* is always in time; after that once an hour. Nothing goes while Enten's player plays.
- Files go to the recycle bin with their subtitles, and what was watched stays marked. A drive that is away or a file that is open waits for the next time.
- **The weekly note** is a line at the top of the Library: how many files and how much since the last one, with *See what went*. The list has the last 90 days.
- One rule is for one mode. Hidden categories and their series are not in the lists while they are out of sight; their rules are still followed.

### 10. Pictures of the episodes, and previews on the seek bar

- **On the Series page** each episode of an anime shows a picture out of its own video. One without a file, or whose video gave none, shows a piece of the series' art, as before.
- The picture is taken at about a third of the video. When that moment is of a single colour (a black frame), three others are tried and the best one stays. HDR is brought to normal colours.
- It is made by the same background work as *Check files* (§2): one file at a time, the newest first, never while Enten's player plays, and never for a file that is only in the cloud.
- *Settings → Library → Pictures from the videos*: *A picture for each episode* (`library.stills`, on), *Blur what you haven't watched* (`library.blurStills`, off; the picture gets clear once the episode is begun) and *Preview on the seek bar* (`library.seekPreviews`, on).
- **On the seek bar** of Enten's player, pointing shows the time, and for a file of the Library a small picture of that moment, one every ten seconds. They begin to be made three seconds after the video opens, coarse to fine: until one is there, the nearest one before it that is there is shown.
- They are files in `images/frames`, in a folder for each file with its size and date in the name. A video that was replaced gets new ones. The pictures along the bar stay for the 40 videos that were opened last; all of a video goes when Enten no longer knows the file. Nothing of it is in a backup: it can be made again.
- They are given out under the scheme of the covers, `/frame/…`, and not while Enten is locked.
- Not: pictures for manga, for films in Home, or with a player that is not Enten's. They need the bundled libmpv, so for now only Windows.

**Done when:** (1) a new episode has its own picture a moment after it is filed; (2) with the blur on, an episode that was not begun is blurred, and one that was is not; (3) pointing at the bar shows the time and that moment; (4) both are off with their switch; (5) deleting the folder `images/frames` brings the pictures back after the next look.

### 11. Language and quality badges and filters

*Dual*, *Dub*, *Soft subs*, *Hardsubs*, *4K*, *1080p*, *720p*, *SD*, *HEVC*, *AV1*, *HDR* and *10-bit*, read from the files by the check of 2, never from their names.

- On a card, up to three, the ones that tell releases apart first. *Quality and language* in the gear turns them off or on; new installations have them on. A library whose card choices were saved before has to turn them on once. *Detailed info* on the Series page has them all.
- A series has a badge when more than half of its videos do.
- *Files* is a drawer of the filter: language and subtitles, picture, and format of the video, with *with* and *without*, so a shelf of your own can use them. Only for anime.
- *Dual*: Japanese and another language. *Dub*: no Japanese, and every track says its language. *Hardsubs* is a video without a subtitle track that is not a dub: they are in the picture, or there are none, and Enten cannot tell which.
- An episode whose file does not play to its end says so under its picture.

**Built 29 Dec 2026** (`library/media.rs`, `Library/parts/MarkChips.tsx`, `Library/parts/drawers/Tray.tsx`).

### 12. Play queue

What to watch tonight, one after the other, from any series. It is not *Plan to Watch*: that one is a list of series, this one of episodes.

- **Into it:** *Play next* (before all the others) and *Add to queue* (at the end) with a right click on an episode; the queue button beside *Watch* in quick edit and in *A look inside*, for the next episode of a series; and *Next one to queue* in *Select*, for all that are picked. An episode that is still being downloaded can be in it.
- **The queue** opens from its line at the top of the Library (`#/Library?queue=1`): how long it is and when it ends if you start now. Drag it into order, take one out, start any of them, or empty it. Every change has *Undo*.
- **What plays next** is decided in one place, `Watch/utils/useNext.ts`: first the queue; then, in the series that plays, what has its place there (section 8) or the next episode; after an OVA the series it goes in goes on. The button *Next*, the keys, the media keys and auto-play follow it. What the user put in the queue is no gap, so auto-play does not stop for a missing episode before it. The *Episodes* panel of the player shows the queue on top.
- With a player outside Enten, the note that an episode was watched offers the first of the queue.
- An episode leaves the queue when it is watched, also when it is marked by hand. The queue stays when Enten closes. At most 500.
- Only anime. The reader (M10) can use the same table for chapters.

### 6.15 Polish and four more things (29 Dec 2026)

*Asked for by Yassett on 29 Dec 2026. Automatic backups came with them: SPEC §17.5.*

1. **The hero folds** to its first line with the caret at its corner, and stays so (`library.heroFolded`). The shelf then starts about 280 px higher. What needs a look, what is shared and the queue stay in that line.
2. **Needs a look** is one list (`?check=1`) of what is not right: files that are not where they were, that have something wrong, that have no series, or that are here twice. A pill in the hero says how many there are and opens it; when it is only one kind, the pill says which and opens that one. Each line opens the place that settles it (`?lost=1`, `?health=1`, `/Library/Unsorted`, `?duplicates=1`), and Back returns to the list. What is kept on purpose or was called fine does not count. It takes the place of the line about lost files over the hero and of the pill for files without a series. *To do* on Home also has the lost and the damaged ones.
3. **Order** is a menu like the other controls of its line. *More* on a Series page is grouped, and any menu stays inside the window and scrolls.
4. **The play queue** is a section of Home (`play_queue`, *home.md*), in its order: what is next, how long each one is, and which are not on this computer. It is offered in *Add a section*; nobody's Home changes by itself.
5. **Add a subtitle…** in the menu of an episode takes subtitles from anywhere on this computer. The language is read from the name of each file and can be changed. They are checked as anything that is added (§6.13-11) and copied beside the video with its name and the language: `Name.es.srt`. A second one in the same language is `Name.es-x-b.srt`, because mpv finds nothing where more than a language follows the name (tried with libmpv: `Name.es (1).srt` and `Name.es-419.srt` are not found). An `.idx` goes with its `.sub`. What is there already with the same content does not go in twice. *Undo* sends the copies to the recycle bin. The video is looked at again after either, so its badges are right.
6. **File details** in the menu of an episode, a chapter, a volume or an extra: the picture, how long, how big, the group, when it came, where it is, each audio track and each subtitle inside, and the subtitles that lie beside it. Those can be sent to the recycle bin there. A video that was not looked at yet says so. A chapter has its pages.

### 6.16 Five last things (29 Dec 2026)

*Asked for by Yassett on 29 Dec 2026 (D-96), before M08 closes. The first one, a folder of your own for the backups, is in SPEC §17.5.*

1. **Subtitles for a season.** *More → Files → Add subtitles for the season…* on a series takes several files, and so does dropping them on its page. Each one gets its episode from the number in its name, and its language as in §6.15-5; both are shown and can be changed before anything is copied, and one language can be given to all.
   - Without a number that is clearly an episode, a single loose one counts (`frieren 03 english signs.srt`), but only when the series has an episode with it: it can be part of the title.
   - When a file has a number the series does not count to (a second season whose files go on from the first), the numbers in the names of the videos decide.
   - A file without an episode is at the top and stays out until it gets one. When its episode has no video here, it says so.
   - They go in episode by episode, checked and named as in §6.15-5. One that cannot go in keeps nobody else out: it stays in the list with the reason, and can go to another episode. One *Undo* takes all of them away.
   - Dropped anywhere else, a subtitle is a file like any other for *Drop to add*, which now says where it belongs.
2. **A series with Ctrl K.** Two letters or more also look in the titles of the series of the mode you are in: its own, the English, the Japanese and the one you gave it, without minding accents. A title that begins with it comes first, then one with a word that does, then any other; among equals, the one you were at last. Up to six show with their covers, before the commands, unless a command begins with what is typed. *Enter* opens it. The first two also have what comes next: *Watch E12*, or *Find E12* when it is not here. What is hidden is not found.
3. **A chapter in your own manga program.** Since M10 *Read* opens Enten's own reader, and this is for what it does not read, or for everything when `reader.builtin` is off ([reader.md](reader.md) §5). *Read Ch. 12* takes the place of *Show in its folder* on a series, and is in the menu of a chapter, a volume or another book, on the cards of the Library, in *P* and in Ctrl K.
   - The first time it asks which program: the ones Enten finds (YACReader, CDisplayEx, NeeView, Honeyview, SumatraPDF; MComix and Zathura on Linux), the one the computer uses for such files, or any other. *Settings → Reader* changes it (`reader.external`).
   - The file is looked at first, like a video before it plays: what is not what it says does not open.
   - Such a program does not say how far you got. Enten says so when it asks, and marks nothing as read by itself.
4. **Recently removed.** A series that was taken out can come back after its *Undo* is gone: `#/Library?removed=1`, from the gear of the Library, and from its empty shelf when something was removed. The last one is first, 200 at most, each with its shelf, how far you were, your score, when it went and how many of its files are still here.
   - *Bring it back* gives it its progress, score, dates, notes and categories as they were. A planned one goes last in the plan.
   - Files that went to the recycle bin stay there: Enten says so, and a scan finds them once they are restored.
   - Not in the list: a series that went with its folder (adding the folder brings it back) or into another series (*Undo* on that one), and whatever is hidden.

*All five were tried on 29 Dec 2026 in the running app, on Windows, with a small test library. The manga program was a stand-in: no real one was on that computer.*

### 6.17 Four from the plan (30 Dec 2026)

*Asked for by Yassett on 30 Dec 2026 (D-98). They were planned for later and wait for nothing.*

1. **The spoiler shield (F46).** *Settings → General → Spoiler shield*, off until it is switched on. It hides what you have not watched or read: the **title** (*Episode 12* takes its place), the **picture** (blurred, and so is the preview on the seek bar past the point you reached) and the **synopsis** of a series in your library that you have not finished. Each of the three can be switched off.
   - The next one keeps its title and picture, unless `spoilers.revealNext` is off.
   - *More → Spoiler shield* on a series: as in Settings, on, or off for this one.
   - A series you finished before has nothing to hide, unless you switch it on for that one.
   - *Show title and picture* in the menu of an episode shows one until Enten closes. A hidden synopsis has *Show it*.
   - It counts on the series page, on Home, in the queue and in Enten's player. A series that is not in your library keeps its synopsis, so you can choose what to watch.
   - Not hidden: the names of files and folders in *File details*, the names of chapters inside a video, and characters who only come later.
2. **Favorite people (the rest of F157).** The heart is on the profile and the tile of a character, a studio, staff, a voice actor, an author or an artist, with *Undo* on taking it away.
   - *People → Favorites* (`#/People?kind=favorites`) has a list for each kind, in your order: drag by the handle, or Space and the arrows. A voice actor is among the staff, and an artist among the authors, as on AniList.
   - The *Favorites* tab of the Library shows them in a row below the series.
   - Whoever is in none of your series any more stays. Whoever is only in series that are hidden does not show.
3. **Filler and recaps (F27, F76).** You say what an episode of an anime is: **canon**, **mixed**, **filler** or **recap**. Nothing is looked up, because no service publishes it.
   - *Canon or filler* in the menu of an episode, or *More → Filler guide* for many at once: the numbers as a guide writes them, `26-38, 44`. What is no episode of the series stays in the field and is named. *Undo* on each.
   - Marked episodes have a tag, and the page has a strip with the runs of the season.
   - **Skip filler and recaps** is in *Settings → General → Filler* (`filler.skip`, off) and can be different for one series, in its guide. What is skipped is not next, not in *Play next* and auto-play, not a gap, not missing, not in *Tonight*, and not in the way of finishing the series. It stays where it is and can still be played. One you had begun goes on.
   - *Get missing* leaves them out and offers *Get filler and recaps too*.
   - Nothing is deleted by a mark. Joining two entries of a series keeps the marks.
   - One definition for all: the view `skipped`.
4. **From the anime to the manga (F53).** You say the last chapter of the manga that the anime tells, on either page. Nobody publishes this, so Enten does not guess it.
   - **You finished the anime:** *The manga goes on at chapter 88*, and *Go on from chapter 88* opens the manga there. When it is not said yet and no sequel follows, it asks once on the page: *Open the manga* or *Say where the anime ends*.
   - **On the manga,** when you finished the anime and have read less than it tells: *Mark up to chapter 87 as read*. When you have read all it tells: *Open the anime*.
   - Each adaptation says *Anime up to ch. 87*, or offers to say it. *Forget it* takes it back, with *Undo*.
   - The two libraries stay apart: what is kept is two series and a number.

### 6.18 Files that need a series (31 Dec 2026)

*Asked for by Yassett on 31 Dec 2026. `src/components/pages/Library/Unsorted.tsx`, `parts/unsorted/`, `utils/{unsorted,useUnsorted}.ts`. Commands: `library_unsorted`, `library_match` and `library_leave_out`.*

`#/Library/Unsorted`, *Unsorted 未整理* under Library in the sidebar with the number of files, takes the place of the dialog. It follows the mode of the app; when the other mode has some too, a button at the top says how many and goes there. The line in the Library, *Needs a look*, *To do* on Home and what a rebuild leaves behind lead to it.

- **The hero** says how many files wait under how many names. Its water has three parts, by how sure Enten is of its first suggestion: *Likely* (0.75 or more), *Maybe*, *No suggestion*. A press on a part leaves only those (`?show=`).
- **A row is a name**, with its episodes, files, size and folder, and beside it the series Enten suggests. *It's this one* agrees. Each row waits only for its own pick, so the next can be pressed at once, and the focus goes to the next row: with the keyboard, *Enter* after *Enter*.
- ***Another*** opens the row: every file, which can be watched or read there or shown in its folder, the other suggestions, and a search by another name. A row without a suggestion asks AniList for its name when it opens: what AniList answered is kept for a day only.
- **Several at once:** ticked names get their own suggestions, or one series for all of them, for releases that each call it something else. *Look over the likely ones* ticks those and shows them; nothing is saved before the second press. Only what the list shows is changed.
- With six names or more there is a search (`?q=`, by name, file, folder or suggested series) and an order (`?sort=files`).
- A pick that fails stays in the list, and the message says which and why. There is no Undo: *These files are another series* on the Series page corrects a pick, and the message has *Open* to go there.
- ***Not a series*** is for what will never have one: a video of your own, a scan. It is in sight in a row without a suggestion, in the opened row of the others, and in the bar for several names. The files stay where they are. They are not listed, counted or matched any more, also not after a scan. It has an Undo, and all of them are folded at the foot of the page, each with *Put back*. A chapter made of images goes whole. Picking a series for such a file ends it too. Migration 0046, `files.left_out_at`.

## 7. Not in M08

| What | Waits for |
|---|---|
| Reading while it downloads (F120) | Built with M10 (`reader.md` §9), as watching is (`player.md` §3) |
| Follow, rules, people's alerts | M09 |
| Tracker status, favourites sync | M12 |
| History page, incognito. *Free up space* (F21) and cleanup rules are built here (§6.14) | M14 |
| Collections that fill themselves by a rule, and the ones of trackers (rest of F39, F132, F140) | M22, M12 |
| Music among the favorites (F157) | F81 (M11 since D-116) |
| Community lists for filler and for where an anime ends (F27, F53) | The trust code of source lists |
| Filler that counts as watched on a tracker (`filler.countAsWatched`) | M12 |
| Automatic downloads that leave filler out (F76) | M09: they use the view `skipped` |
| Hardlink / reflink filing (F61) | Post-MVP. Sharing no longer needs it |
