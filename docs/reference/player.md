# The built-in player (F37, F108, the player half of F99)

> **Contract for Milestone 18, approved by Yassett on 29 Dec 2026**, with migration 0023 and the LGPL libmpv shipped with Enten. Decisions: M18 before M09–M13 (D-91), a player for any video file on the computer (D-92). What is in the code is in [`../STATUS.md`](../STATUS.md).

## 1. What the test showed (29 Dec 2026)

A small Tauri app with the crate versions of Enten's `Cargo.lock`, on Windows 11 with an RTX 5070 Laptop GPU and a made-up 1080p 10-bit HEVC episode.

| Question | Result |
|---|---|
| Does the page draw over the video? | Yes, half-transparent parts too. mpv draws in a child window of the main window, placed under WebView2, and the page's background is transparent only while something plays. The child must **not** have `WS_CLIPSIBLINGS`, or it stays black. The main window does not need `transparent` |
| Hardware decoding | `d3d11va`, no dropped frames |
| Styled subtitles, tracks, chapters, seeking, stills | Work |
| Resizing, and opening it eight times in a row | Work. The page is opaque again afterwards |
| CPU, 17 s side by side with the page idle | 8.1 % of one core, against 8.8 % for mpv alone. The target is at most 10 % extra |
| Anime4K, 1080p to 2200 × 1240 | Presets switch without a restart. In the 5 s after a switch, 4 frames were dropped with Fast, 3 with Balanced and 15 with Quality |

**The same with the finished page** (optimized build, two rounds of 18 s beside mpv alone, a game running on the same computer): 7.0 % and 6.3 % of one core against 7.4 % and 8.1 %. The page itself uses less than 1 %.

The library also says that it plays H.264, HEVC, AV1, VP9, VC-1 and MPEG-2, and AAC, FLAC, Opus, AC-3, E-AC-3, DTS and TrueHD sound.

**On the laptop's own HDR screen** (29 Dec 2026, made-up videos, light measured from Enten's window with Windows' capture):

| Question | Result |
|---|---|
| HDR10 with HDR on in Windows, brightness slider at 30 % | 100, 203, 400 and 1000 nits asked: 100, 205, 401 and 981 shown |
| HDR10 and HLG with HDR off, and *Always convert* | Converted, all ten steps of grey apart from each other, the colours right |
| HDR switched on or off in Windows while it plays | Followed at once |
| The brightness slider moved while it plays | **Not followed** until the video is opened again. Windows gives a laptop screen less room above white the higher the slider is (160 nits at 100 %, 1748 at 30 %), and mpv reads that only when it starts or HDR is switched |
| Picture subtitles, PGS and VobSub | Shown, also after a jump into the middle of a line. The language is remembered for the next episode |
| Screen scale 100, 125, 150, 200 and 250 %, changed while it plays | The video fills the window and no control is cut off |

**On integrated graphics** (AMD Radeon 860M, the same day, with Windows' *Power saving* choice for the test app; the chip then does the decoding and the drawing):

| Question | Result |
|---|---|
| 1080p, and 4K HEVC 10-bit at 60 frames | No dropped frames. The 4K one uses 56 % of the chip's decoder |
| Anime4K, 1080p to 2538 × 1484 | *Fast* drops no frames and uses about 19 % of the chip. *Quality* is held at *Fast* |
| HDR10 and HLG | The same light as on the NVIDIA chip |
| The chip switched off while a video plays | A decoding thread of libmpv waits for ever, and mpv with it. Enten used to hang along; now §3 *When libmpv hangs* |

**Not tested:** sound sent to a receiver, battery, moving the window between an HDR screen and another one, Dolby Vision, macOS and Linux.

## 2. libmpv

- **Build:** `mpv-dev-lgpl-x86_64` of `zhongfly/mpv-winbuild`. mpv reports `-Dgpl=false`; the build recipe takes out FFmpeg's `--enable-gpl` and the GPL-only libraries. libmpv is then LGPL-2.1+ and its FFmpeg LGPL-3. The makers do not guarantee it, so the chain is checked again before the first public release.
- **Size:** 30 MB packed, 104 MB unpacked.
- **How it gets here:** a script downloads one pinned version and checks its SHA-256. The DLL is not committed. That project deletes old releases, so a copy has to be kept somewhere before Enten is distributed.
- **How it is used:** loaded from its own file the first time something plays, never linked in, so anyone can replace it. The license texts and where the source is go in About. Anime4K's shaders (MIT) ship with their license.
- **Closed in:** no config files, no scripts (its built-in ones too), no `yt-dlp` and no network. Only the video and the subtitle files beside it are opened, so playlists (`m3u`, `cue`, `edl` and the like) are refused.

### What Enten does not do, for legal reasons

- **No copy protection is broken.** Enten has no decryption library and no keys, does not look for any on the computer, and does not say where to get them.
- **No GPL parts in the build.**

## 3. What it does

### Any video

- **The rule (D-92):** Enten plays video files that are already on the computer. It does not play discs, copies of a disc as a folder, or `.iso` files, and mpv's own ways to open a disc are never used.
- **Two ways in, one player.** A file of the Library plays with everything below. Any other video plays too: it does not join the Library, is not looked up on AniList, and is in no list, history or statistic of either mode. A path that belongs to a file of the Library plays as that file.
- **How it is opened:** *Open a video…* in the Library and in ⌘K; dropping it on the window (*Only play it* in the dialog of *Drop to add*, D-88; on the Watch page it plays at once); and *Open with Enten* in Windows. The last one is a switch in Settings → Playback, off by default. It adds Enten to the *Open with* list for this user and never makes it the default program.
- **Dropping:** *Drop to add* (D-88) gives the real path of a dropped file, so a whole film plays from where it is.
- **What it remembers:** where it was left, its audio and subtitles, their delays, its speed and how its picture is shown, for the 200 opened last. *Forget opened videos* in Settings → Playback deletes that.
- **Kinds:** `mkv mp4 m4v mov webm avi m2ts mts ts wmv flv mpg mpeg vob ogv ogm 3gp`, also on a network share. The Safety Check of the file type runs first. While Enten is locked nothing opens; it waits for the unlock.
- **What plays:** H.264, HEVC and AV1, also in 10 bits and HDR10, VP8, VP9, VVC, MPEG-1, 2 and 4, Xvid and DivX 3, WMV, H.263, Theora, ProRes, MJPEG and FFV1, with AAC, AC-3, E-AC-3, DTS, TrueHD, FLAC, ALAC, Opus, Vorbis, MP3, MP2, WMA and PCM.
- **Jumps in a recording** (`.ts`, `.mts`, `.m2ts`): mpv can come out at the next whole picture, seconds too late. Enten looks where it came out and goes again from further back (`Aim`).

### Picture and sound at home

- **HDR:** `auto` sends HDR to a screen that has it on in Windows and converts it for one that does not. `sdr` always converts.
- **Sound device:** any the computer has, changed while it plays. When it goes away, sound moves to the usual one and Enten says so.
- **To a receiver:** AC-3, E-AC-3, DTS, DTS-HD and TrueHD untouched, off by default. Volume and speed do nothing then, so their controls say why. When the device refuses, Enten decodes the sound itself and says so.
- The receiver needs real equipment to check. Until someone has tried one, Settings calls it *not tested yet*. HDR was measured on a real screen (§1).

### Watching

- **Route:** `#/Watch/:fileId`, and `#/Watch` for a video outside the Library, laid out as RC-19's unified player with only the panels that work: *Episodes* (only for a series), *Subtitles & audio*, *Sound*, *Picture & Anime4K*, *Open in another player*, *Safety checks*, *File info*.
- **When it is used for the Library:** `player.builtin` on, or *Open with → Enten* for one series. It stays off by default. When no player is picked yet, the dialog offers Enten first.
- **Before it plays:** the same Safety Check, *Hide 18+* and lock rules as `player_open`.
- **Progress:** the code that follows VLC and mpv now (`player/session.rs`) gets its readings from libmpv. Resume, *watched*, history, *Continue* pictures and `enten:player` stay the same. A video outside the Library sends no `enten:player`.
- **Tracks:** the audio and subtitles picked are remembered for the series by language and name, and *no subtitles* too. A video of the Library that belongs to no series keeps its own, with its speed, its delays and how its picture is shown. The first episode follows `player.subtitles.preferAudio` / `preferSubs`.
- **Skip intro and ending:** `player.skip.mode` and `types` decide between a button, automatic with Undo, and off. It never goes past the end. Where they are is under *Openings and endings*.
- **Anime4K:** Off, Fast, Balanced, Quality; `Ctrl+4`. Off on battery and for HDR or 4K. When frames keep dropping it goes one preset down, then off, and says so; the first 2 s after a switch do not count. Integrated graphics get Fast at most. Off when Enten starts with reduced motion.
- **Media keys (F99):** play, pause, next, previous and stop work, and the system panel shows the episode.
- **Keys:** Space, ← → 10 s, ↑ ↓ volume, F, M, C, T, N next, Esc, and those under *Extras*. `?` opens the list of all of them, also from the panel *Playback*. The mouse wheel over the video changes the volume, 5 % a notch; one turn stops at 100 %, the next goes on. Every control has a name and a focus ring.
- **Lock:** playback pauses and the video is hidden. While a video plays, the idle time of `security.autoLock` does not run: nobody touches anything during an episode. It starts once the video is paused or over.
- **When libmpv hangs,** as when the graphics driver goes away: nothing asks it from the main thread or holds up a shared one, so Enten goes on. After about 15 s without an answer the video is closed without it, and the page says *The video stopped* with *Try again*, which goes on from the last place written down (every 5 s). What it was in the middle of stays in memory until Enten closes. Locking hides the video before it pauses it.
- **Secure screen:** with `security.secureScreen` on, the curtain also covers a playing video when the window loses focus. That is what the setting is for; whoever watches beside other work turns it off.
- **The shell behind it** stops while Watch is open (`<Activity>` in `ShellFrame`), so nothing hidden costs the video its time.

### Openings and endings (F42)

**Where they are known from.** For each kind the first one that has it counts:

1. the chapters of the file;
2. what the user marked in this episode (panel *Episodes*; it needs an episode of the Library);
3. AniSkip, when it is allowed;
4. the same sound in another episode;
5. what the user marked in an earlier episode of the series. It comes last because openings move: in one real season they began anywhere between 0:10 and 2:14.

**By their sound** (`player.skip.detect`, on). Nothing leaves the computer.

- It begins 3 s after an episode starts to play, and only when something is missing. A second libmpv writes the sound of the first 8 min (at most 40 % of the file) and the last 6 min, and Chromaprint makes numbers out of it (`heard.rs`). They are compared with up to four neighbours of the series, the nearest first. About 1 to 1.5 s for a file, once; the numbers are kept until the file changes.
- A part counts when it is 25 to 160 s long in both. Files under 150 s, specials and files with more than one episode are left out.
- **It asks first.** *Is this the opening?* with *Yes, skip it* and *No*, which can be undone. The answer is for the series: *yes* counts for every part within 15 s of that length, *no* for those within 4 s, and the last word wins. After *yes* it is skipped like any other. A new opening of another length is asked about again.
- Until then the part is pale on the seek bar, with a question mark. It is never skipped by itself, and the next episode does not start at it. The panel *Episodes* takes the answer too.
- **Measured** on 12 real episodes: an opening in 10, an ending in 11, and nothing that was not one. In the episode whose sound was measured by hand, both were within 0.2 s.

**AniSkip** (`player.skip.aniskip`, off). It learns the MAL number, the episode, its length, and the internet address. Never while Enten or the series is incognito; what is known already is still used then. Only whole episode numbers. A season that was joined to another asks with its own number. Only times for a release within 20 s of this length count. It is asked again after 30 days, or 7 when it knew nothing. Enten sends no marks to it. The switch is in Settings → Playback and in the panel *Episodes*, and *Safety checks* says it while it is on.

### Extras (F123)

- **Speed:** 0.5× to 3× in the panel *Playback*, or `+` and `−`. The series keeps it, a video outside the Library keeps its own, and 1× means that nothing is kept.
- **Hold to go faster:** Space or the picture, longer than 350 ms. It plays at `player.holdSpeed` (2×) and goes back to the speed from before. The series does not keep that one. Because of this Space does its work when it is let go, not when it goes down.
- **Repeat a part (A-B):** `L` marks where it begins, where it ends, and stops it. When the end is marked it goes back at once. It is not remembered.
- **One picture at a time:** `,` back and `.` on. The video stands still after that.
- **Chapters** of the file are on the seek bar and in *Playback*. Page Up goes to the next one, Page Down back.
- **Delays:** sound in the panel *Sound* (50 ms a press), subtitles under *Subtitles & audio* (`player.subtitles.stepMs`, 100 ms) or with `Z` earlier and `X` later. Kept like the speed. *Only for this episode* under the subtitles keeps theirs for this file alone; the series gets back what it had when the file was opened. Switched off again, the series takes what this episode has.
- **Picture in picture:** `P` makes Enten's window small (its longer side 480 px), without a frame and over all others, at the bottom right of its screen. The picture moves it and its edges change its size. It goes on with the next episode. The window is put back with `P`, when the video is closed, when Enten locks and when something goes wrong.
- **Stop by itself:** in 15, 30 or 60 min, also in the middle of an episode, or after this episode, and then nothing starts after it. It pauses and Enten stays open. In the panel *Playback*. It goes on counting with the next episode and in the mini-player, and is forgotten when the player closes.
- **Not built:** Discord Rich Presence.

### Louder, and clearer voices (F147)

- **Past 100 %:** up to `player.volumeBoostMax` (100, 150 or 200; 150 at first). 150 % is 7 dB more than the file, 200 % 12 dB. A limiter at −0.4 dB holds back the loudest parts. mpv puts its own volume after its filters, so it stays at 100 % and a filter before the limiter does the rest.
- **On purpose:** the key ↑ stops at 100 %, also when it is held; the next press goes on. The number is amber above it, in the panel and beside the clock.
- **Clearer voices:** off, more, most, with `D` or in the panel *Sound*; `player.dialogue`, for everything that is watched. Stereo: less rumble, more of 2 to 4 kHz, and quiet and loud closer together. Measured on a real episode, 30 s: a loudness range of 7.1 LU became 5.5 and 4.3. Surround sound: its middle channel, where the voices are, goes up and the others down.
- Nothing of it works on sound that goes to a receiver untouched. The volume stops at 100 % then, and the panel says why.

### The picture

In the panel *Picture & Anime4K*. It only changes what is on the screen, never the file. A series keeps it like its speed, and a video outside the Library keeps its own.

- **Fill the window** (`W`): no black bars, and what does not fit is cut off. Off, the whole picture is seen.
- **Zoom:** 100 to 200 %. For black bars that are part of the video itself.
- **Shape:** as in the file, 4:3, 16:9 or 2.35:1. For a video that says the wrong one and looks too wide or too narrow.
- **Remove stripes:** many TV recordings and DVDs hold two half pictures in one, which shows as stripes on what moves. *Automatic*, the usual, takes them out where the file says that it is like that, and leaves every other video alone. *Always* and *Never* are for a file that says it wrong. The panel says when it is at work.
- **Styled subtitles** (`ass`) stay whole when the picture is cut off. Signs that are placed on the picture stay on it.
- Clips and GIFs get the shape, and no stripes. They always have the whole picture.

### Subtitles as you like them (F44)

- **Size** 50 to 250 %, **height** (100 % is at the bottom), a **font** that every Windows has, an **outline**, and a **dark box** behind the lines. In the panel *Subtitles & audio*, where the video shows it at once, and in Settings → Playback with a line to see it on. It counts for everything that is watched.
- **Styled subtitles** (`ass`, most anime) are drawn whole, with the fonts in the file. Of the above only size and height change them. *Also for styled subtitles* (`forceStyle`) puts font, outline and box over their dialogue too; signs that are placed on the picture stay.
- **Two kinds in one language:** all the dialogue comes first, or only signs and songs (`preferFull`), for who understands what is said. It only decides the first episode; after that the series goes by what was picked.
- **Timing** is under *Extras*. It is kept for the series, or for one episode.
- Subtitle files beside the video with its name play too.
- **Fit to the sound,** in the same panel, for subtitles made for another release: too early, too late, or drifting away. Enten goes through the whole file once, 2 to 20 s for an episode, while the video goes on. It hears how loud the voices are, lays the lines over them at every distance up to two minutes and at the speeds of cinema and television (23.976, 24 and 25 pictures a second), and takes the place where they fit.
  - **It is all on this computer.** No words are understood, and the sound is a file of its own only until that is done.
  - **It says no** when no place is clearly the right one, as for the subtitles of another episode, and when the beginning and the end want different places, as for another cut. Then nothing changes.
  - It is kept for these subtitles of this video: the others, and the next episode, stay as they were. The delay still moves them a little. *Undo* and *Undo the fit* bring back what was there.
  - It needs text and the whole video, so not picture subtitles (PGS, VobSub) and not a download that still arrives.
- **All the lines** (`T`, or from the same panel): the whole dialogue with its times. A press goes there, a search looks without accents and capitals, and the list follows the video until it is scrolled by hand.
  - With the spoiler shield (F46) the lines past the furthest point that was played are not on the page, also not for the search. A button shows them.
  - Of a download that still arrives there are the lines it came past, and more as it plays. Picture subtitles have none, and it says so.
- **Added while it plays:** *Add subtitles…* in the panel, or drop the files on the video. The first one is shown at once, and *Undo* takes them out again. The file check, and the antivirus when it is on, look at them first. The language comes from the name of the file.
  - An episode of the Library gets a copy beside its video, as with *Add a subtitle…* on the Series page (`library.md` §6.15).
  - For a video outside the Library nothing is written to its folder. The file stays where it is, and Enten finds it again the next time that video is opened, until *Forget opened videos*. One that is gone is left out.
  - While a download arrives it is the same. Once the download is in the Library, its episode gets the copy.

### The next episode (F43)

- **When:** at the ending, when at most 20 s follow it and skipping endings is not off. Without one, at the end of the file. A card at the bottom right counts down (`player.autoplay.countdownSec`, 8 s) with *Play now* and *Cancel*; Esc cancels too. The countdown waits while the video is paused.
- **It counts as watched** when the next one starts, also when that is at the ending.
- **Still watching?** comes instead of the countdown after `stillWatchingAfter` episodes in a row (4; 0 is never) without a key or a click.
- **An episode that is missing** in between is named, and nothing starts by itself. With auto-play off the card comes at the very end and only offers.
- One place decides what is next (`useNext.ts`; the play queue goes first, `library.md` §6.14.12), for the card, the button, `N` and the media keys.
- **Filler and recaps** are passed over when they are skipped (F27, `library.md` §6.17-3), here and in the list of episodes.
- **Not built:** downloading the next episodes ahead.

### The mini-player (F165)

- **When:** a video that plays goes on at the bottom right (320 × 180) when its page is left. One that is paused or over closes, as does everything with `player.miniPlayer` off. The button *Mini-player* takes a paused one along too.
- **The same video,** never a second one: `player_place` moves the window it is drawn in, and the shell has a hole there (`useCorner.ts`). Coming back to its page does not start it again.
- **What it has:** play and pause, back to the full player (or a double click), close, how far it is, and the card of the next episode. The media keys work too.
- **Where:** drag it to any corner, or use its button. It keeps the corner until Enten closes.
- It closes when nothing follows and when another player opens. Closing picture in picture closes the video and leaves no mini-player.

### Capture (F45)

- **`S` takes a still** of the picture on the screen, in the size of the video, with its subtitles (`stillSource`: also without them, or as large as the window with Anime4K). It is saved and copied, so it can be pasted at once.
- **A clip** is the last 15 s, a **GIF** the last 5 s, or the part between `I` and `O`: at most 120 s, and `gif.maxSeconds` for a GIF. They are in the panel *Capture*.
- **How:** a second libmpv writes the file while the video goes on (`encode.rs`), from a safe copy of the settings of the first: the same track, subtitles and look. HDR becomes SDR. One at a time. A 15 s clip of a 720p episode took 1.5 s, a 5 s GIF 4 s.
- **Where:** a folder for each series, in `Pictures/Enten` or a folder of the user's: `Frieren - E05 - 14m32s.png`. Nothing is uploaded and nothing about the computer is written into the file.
- **The gallery** *Captures* on the Series page has them all, with a note, *Watch from here* and *Remove*. Removing sends the file to the recycle bin after the undo.
- A video outside the Library can be captured too; it has no gallery.
- **Not built:** finding out what anime a still is from (F56).

### Watching while it downloads (F120)

- **From where:** *Watch* in the menu and in the details of a download, for every video of a pack too, and *Watchable now* (F166) on a download whose video can begin. Route: `#/Watch/Arriving/:torrentId/:index`; without `index` it is the first episode of the download. A paused download goes on when it is watched.
- **When it begins:** the start of the file is here, it is a video and what its name says (D-64), and the antivirus has looked at what arrived. `player.streamSafety` `balanced` leaves that last one out. At the strict safety level, no antivirus means it does not begin. Meanwhile the page says what it waits for.
- **How it reads:** libmpv asks Enten for the bytes (`mpv_stream_cb_add_ro`), and Enten reads them from the torrent, which fetches what is read first. There is no web address and no open port (`engine/arriving.rs`, `mpv.rs`).
- **Jumping** works anywhere: that part then comes first. The lighter part of the seek bar is what is here. A jump to a part that is missing lands on the next whole picture, and only the last of several jumps counts.
- **When it stands still** it says why: the part is on its way, or the download is paused. The chip at the top has how much is here, and that it is slower than the video when it is. *File info* has *Go on downloading*.
- **When all of it is here** the Safety Check looks at the whole file as always. The file moves to the Library while the video goes on, and from then on it is an episode: progress, marks, *Next*. If the check refuses it, the video closes and the page says so.
- **Where it was left** is kept until then, and becomes the progress of the episode. Removing the download forgets it.
- A still works while it arrives. A clip waits for the whole file.
- An MP4 with its index at the end needs that end first, so it begins a little later.
- **Only in Enten's own player,** on Windows. Other players would need a web address on this computer.
- **Reading** while it downloads: `reader.md` §9.

### After M18

Watch party and casting.

**Not planned:** Blu-ray and DVD in any form other than an ordinary video file, `.iso` files, and a Library for films and series that are not anime. Enten is built around two modes and AniList, so that last one is a decision of its own. macOS and Linux keep external players until someone can test there.

## 4. Commands and events

| Command | Args | Result |
|---|---|---|
| `player_start` | `{ fileId: number; startS?: number } \| { path: string; startS?: number } \| { torrentId: number; index?: number }` | `WatchState`. Closes what was playing. Errors: those of `player_open`, `player_missing` (no libmpv), `player_unsupported` (this system), `video_kind` (not one of the kinds in §3). `torrentId` answers when the download can begin, which may take long; `player_stop`, another start or the lock end the wait with `cancelled`. Its own errors: `stream_off`, `download_gone`, `download_failed`, `file_threat`, `scan_missing` |
| `player_state` | none | `WatchState \| null` |
| `player_do` | `{ action: PlayerAction }` | `null`. `not_playing` |
| `player_stop` | none | `null`, once the position is written |
| `player_add_subtitles` | `{ files: { path: string; lang: string \| null }[] }` | `AddedSubtitles & { paths: string[] }` (`subtitle_add` in `ipc.md`, with the same reasons in `left`). At most 20. The first one that goes in is shown. `fileIds` has the copies of an episode of the Library, and is empty for another video. Errors: `not_playing`, `invalid_args`, `file_missing` |
| `player_drop_subtitles` | `{ paths: string[] }` | `null`. For *Undo*, with the `paths` from before: they leave the player and are not remembered. No file is deleted: the copies go with `files_bin`. `not_playing` |
| `player_lines` | none | `{ lines: { startS: number; endS: number; text: string }[]; whole: boolean }`: the subtitles that are shown, each line at its own time. On the screen it comes at `startS * delays.stretch + delays.subs / 1000`. The first time, the file is read from its beginning to its end. `whole: false`: only those that are known so far. Errors: `not_playing`, `no_subtitles`, `subtitle_pictures`, `lines_failed` |
| `player_fit_subtitles` | none | `{ ms: number; stretch: number }`, once the subtitles that are shown are where they belong. Errors: those of `player_lines`, `fit_arriving` (the video is still downloading), `fit_unsure`, `fit_other_cut` |
| `player_pip` | `{ on: boolean }` | `null`. `not_playing` |
| `player_place` | `{ part: { x: number; y: number; width: number; height: number } \| null }` | `null`. In pixels of the window; `invalid_args` for a side under 16. `null` is the whole window. It holds for the next video too, until `player_stop` |
| `capture_still` | none | `Capture`. Saved, and copied when `copyToClipboard` is on. Errors: `not_playing`, `capture_failed` |
| `capture_clip` | `{ gif: boolean; fromS: number; toS: number }` | `Capture`, when it is written. Errors: `not_playing`, `invalid_args` (under 0.2 s), `capture_busy` (one is on its way), `clip_arriving` (the video is still downloading), `capture_failed` |
| `captures_list` | `{ seriesId: number }` | `Capture[]`, the newest first |
| `capture_note` | `{ id: number; note: string }` | `null`. At most 2000 characters; empty takes it away. `not_found`, `invalid_args` |
| `capture_remove` | `{ id: number }` | `null`. Its file goes to the recycle bin. `not_found`, `capture_failed` |
| `player_audio_devices` | none | `{ id: string; name: string }[]` |
| `player_opened_with` | none | `string \| null`: the video Windows started Enten with. Answers once |
| `player_forget_opened` | none | `null` |
| `player_anime4k` | as in `ipc.md` | as in `ipc.md` |
| `skip_mark_set` | `{ unitId: number; type: "op" \| "ed"; startS: number; endS: number }` | `SkipMark[]` |
| `skip_mark_clear` | `{ unitId: number; type: "op" \| "ed" }` | `SkipMark[]` |
| `skip_mark_answer` | `{ unitId: number; type: "op" \| "ed"; yes: boolean \| null }` | `SkipMark[]`. What the user says of a part that was found by its sound; `null` takes the answer back |
| `skip_marks_find` | `{ private: boolean }` | `null`, at once. Looks for what the episode that plays is missing; what it finds comes with `enten:watch`. `private`: AniSkip is not asked |

```ts
type PlayerAction =
  | { do: "play" | "pause" }
  | { do: "finish" }                         // the next one is about to start: this one is written down as watched
  | { do: "seek"; toS: number }
  | { do: "volume"; percent: number }        // 0 to state.loudest; over 100 it is louder than the file
  | { do: "dialogue"; level: "off" | "more" | "most" }
  | { do: "mute"; on: boolean }
  | { do: "speed"; rate: number; once?: boolean }                     // 0.25–4. once: the series does not keep it
  | { do: "delay"; of: "audio" | "subs"; ms: number }                 // more: later than the picture; at most a minute
  | { do: "onlyhere"; on: boolean }                                   // the delay of the subtitles is for this file
  | { do: "unfit" }                                                   // the subtitles that are shown go back to before player_fit_subtitles
  | { do: "frame"; forward: boolean }
  | { do: "loop"; fromS: number | null; toS: number | null }          // both null: off. invalid_args under 0.2 s
  | { do: "audio" | "subs"; track: number | null }
  | { do: "style"; style: { size: number; position: number; font: string; outline: boolean; background: boolean; forceStyle: boolean } }
  | { do: "picture"; picture: Picture }       // all of it, also what stays the same
  | { do: "device"; id: string };            // "" is the usual one
type Picture = {
  fill: boolean;                            // no black bars
  zoom: number;                             // percent, 100 to 200
  shape: "file" | "4:3" | "16:9" | "2.35:1";
  lines: "auto" | "on" | "off";             // whether the stripes of a recording are taken out
};
type SkipMark = {
  type: "op" | "ed" | "recap"; startS: number; endS: number;
  origin: "chapters" | "user" | "aniskip" | "detected";   // detected: another episode has the same sound
  confirmed: boolean;                                     // false: found by its sound, and nobody said yet that it is one
};
type Capture = {
  id: number | null; seriesId: number | null;             // null: of a video outside the Library, it is in no gallery
  unit: { kind: string; number: number } | null;
  kind: "still" | "clip" | "gif";
  path: string; positionS: number; durationS: number | null;   // null: a still
  note: string | null; createdAt: number;
  missing: boolean;                                       // its file is not there any more
  picture: string | null;                                 // a small one; with /whole after it the still or the GIF itself
};
type WatchState = {
  fileId: number | null;                     // null: a video outside the Library
  name: string; unitId: number | null; seriesId: number | null;
  paused: boolean; ended: boolean; positionS: number; durationS: number | null;   // ended: its last picture stands still
  volume: number; loudest: number; muted: boolean; speed: number;
  tracks: { id: number; kind: "audio" | "subs"; lang: string | null; title: string | null; selected: boolean }[];
  delays: {
    audio: number; subs: number;
    onlyHere: boolean;                       // that of the subtitles is for this file
    fitted: boolean; stretch: number;        // the subtitles that are shown were fitted; their times are multiplied by stretch
  };
  loop: { fromS: number | null; toS: number | null };
  marks: SkipMark[];
  chapters: { title: string; startS: number }[];   // title is empty when it has none
  anime4k: "off" | "fast" | "balanced" | "quality";
  picture: Picture & { cleaned: boolean };   // cleaned: stripes are being taken out
  video: { width: number; height: number; codec: string; hardware: boolean; hdr: boolean } | null;
  sound: { device: string; untouched: boolean; dialogue: "off" | "more" | "most" };
  arriving: Arriving | null;                 // null: all of it is in the Library, or it never was a download
};
type Arriving = {
  torrentId: number; index: number;
  stage: "arriving" | "paused" | "checking"; // checking: all of it is here, and the Safety Check looks at it
  waiting: boolean;                          // the video stands still until more is here
  keepsUp: boolean | null;                   // the rest is here before it is needed; null: nobody knows yet
  fraction: number; parts: [number, number][];   // what is here, both 0 to 1 of the file
  bps: number; peers: number;
};
```

`enten:watch` sends `WatchState` on every change, and only `{ positionS }` four times a second while it plays; the other forms are in `ipc.md`. A download sends `{ waits, fraction, bps, peers }` twice a second until it begins, `{ arriving }` every second while it plays, and `{ failed }` right before it closes for that reason. `player_open` takes an optional `player`: *Open in another player* uses it for one time. `enten:open-video` (`{ path: string }`) says that a video was opened from Windows while Enten runs. `PlayerKind` gains `"enten"`.

## 5. Database and settings

**Migration 0023**

```sql
-- series_prefs is made again so that player_kind can also be 'enten'. Every row is kept.
--   new: audio_track TEXT, sub_track TEXT   JSON {"lang","title"} or {"off":true}; NULL: nothing was picked
CREATE TABLE skip_markers (   -- as drafted in schema-v4-polished-draft.sql; M18 writes only origin = 'user'
  id INTEGER PRIMARY KEY,
  unit_id INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('op','ed','recap','mixed-op','mixed-ed')),
  start_s REAL NOT NULL,
  end_s REAL NOT NULL CHECK (end_s > start_s),
  origin TEXT NOT NULL CHECK (origin IN ('chapters','user','aniskip','detected')),
  confirmed INTEGER NOT NULL DEFAULT 0,
  fetched_at INTEGER NOT NULL
) STRICT;
CREATE INDEX skip_markers_unit ON skip_markers(unit_id, type);
CREATE TABLE opened_videos (  -- videos outside the Library; only the 200 opened last are kept
  path_key    TEXT PRIMARY KEY,
  position_s  REAL NOT NULL DEFAULT 0,
  duration_s  REAL,
  audio_track TEXT CHECK (audio_track IS NULL OR json_valid(audio_track)),
  sub_track   TEXT CHECK (sub_track IS NULL OR json_valid(sub_track)),
  opened_at   INTEGER NOT NULL
) STRICT;
```

**Migration 0024** (F123): `series_prefs` and `opened_videos` gain `speed` (0.25 to 4), `audio_delay_ms` and `sub_delay_ms`. `NULL` is as usual.

**Migration 0025** (F45): `captures`: `series_id`, `unit_id`, `kind`, `path`, `position_s`, `duration_s`, `note`, `created_at`. The files belong to the user, so a series that is removed leaves them alone.

**Migration 0034** (F42): `sound_prints` (both ends of a file as numbers, with its size and date), `skip_verdicts` (what the user said, by series, kind and length) and `skip_lookups` (when AniSkip was asked). What is found goes into `skip_markers`.

**Migration 0035** (F123): `file_delays`, the subtitle delay of one file. Both are in `schema-v17-player-more.sql`.

**Migration 0039** (F44): `opened_videos` gains `sub_files`, the subtitles that were added to a video outside the Library, as `[{ path, lang }]`. In `schema-v19-player-picture.sql`.

**Migration 0040** (F37): `series_prefs` and `opened_videos` gain `picture`, the `Picture` of §4. `NULL` is as in the file. In the same draft.

**Migration 0044**: `file_prefs`, what was picked for a video of the Library that belongs to no series: tracks, speed, delays and picture, as in `series_prefs`. When it gets a series, that one goes by its own.

**Migration 0045** (F44): `file_prefs` and `opened_videos` gain `sub_fits`, the subtitles that were fitted to the sound, as `[{ lang, title, beside, ms, stretch }]`. An episode of a series has its fits in `file_prefs` too: they belong to one file. Both are in `schema-v20-player-lines.sql`.

**New settings**

| Key | Values | Default |
|---|---|---|
| `player.volume` | 0–200 | 100 |
| `player.volumeBoostMax` | `"100"`, `"150"`, `"200"` | `"150"` |
| `player.dialogue` | `off`, `more`, `most` | `off` |
| `player.hdr` | `auto`, `sdr` | `auto` |
| `player.audioDevice` | an id, empty for the usual one | empty |
| `player.audioUntouched` | on, off | off |
| `player.openWith` | on, off | off |
| `player.holdSpeed` | 1.25–4 | 2 |

The others exist in `settings.schema.json`: `player.builtin`, `skip.mode`, `skip.types`, `skip.detect`, `skip.aniskip`, `subtitles.preferAudio`, `subtitles.*`, `autoplay.*`, `anime4k.*`, `capture.*`, `mediaControls.*`. New under `capture`: `clipFormat` (`mp4`, `webm`) and `gif.format` (`gif`, `webp`).

## 6. How it is checked

- Tests in Rust: marks from chapters and from the user, choosing tracks, stepping Anime4K down, migration 0023 on a database with rows, and progress against what the external players write for the same readings.
- A made-up episode played by the real libmpv: start to end, resume, tracks remembered in the next one, skip, lock in the middle.
- A made-up video outside the Library: opened from the dialog, dropped, and from a second start of Enten; resumed, and nothing of it in the Library, the history or on Home.
- That a playlist, a web address, a disc and an `.iso` are refused, and that the player makes no connection.
- The real app beside Yassett's, with its own data and on the second monitor.
- The CPU comparison again, with the real page.
- That Enten goes on when libmpv hangs: its decoding threads held in the real app, then *Try again*, the lock, and closing Enten.
- One made-up video for each kind in §3 and each codec there, 42 in all, on 29 Dec 2026: each one opened on the page, jumped to a moment and went on, had its sound, and the window was measured to show its picture. VC-1 and RealVideo could not be made here and were not tried.
- Openings and endings by their sound: in tests with made-up music, on 12 real episodes, and in the real app with six made-up ones, from the question to skipping by itself. AniSkip was asked for real for one episode.
- Watching while it downloads: made-up videos from a second torrent client on the same computer that was kept slow. In the test and in the real app: the start, jumps to missing parts, a paused download, a pack, an MP4 with its index at the end, the move to the Library while it plays (also in the mini-player), a program that calls itself a video, the lock at several moments, and Enten closed and started again. At 1 MB/s a jump to a missing part took under 3 s. Not tried: a real swarm with many peers.
- *Fit to the sound*: with the first sketch of it on 26 real episodes in Japanese with their own subtitles, moved by up to a minute and made for six other speeds, all came back to within 0.2 s; the lines of 208 wrong episodes were all refused. The finished code was within 0.1 s on four of them, for two also with the English dub as the sound. Of short clips (5 to 12 minutes) 17 of 78 were refused although they fit. A place that was cut in the middle was seen in about 9 of 10. In the real app: subtitles 12.5 s late and ones for another speed, in the Library and outside it; a sound that begins 2.5 s after the picture; the wrong episode and picture subtitles, which are refused; all of it again after a restart. Not tried: a film of two hours, and the lines of a download that still arrives.
- By people, not by a test: a receiver.
