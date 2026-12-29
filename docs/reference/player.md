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

The library also says that it plays H.264, HEVC, AV1, VP9, VC-1 and MPEG-2, and AAC, FLAC, Opus, AC-3, E-AC-3, DTS and TrueHD sound.

**Not tested:** integrated graphics (Windows did not offer the AMD chip), HDR, sound sent to a receiver, picture subtitles (PGS, VobSub), battery, more than one screen scale, macOS and Linux.

## 2. libmpv

- **Build:** `mpv-dev-lgpl-x86_64` of `zhongfly/mpv-winbuild`. mpv reports `-Dgpl=false`; the build recipe takes out FFmpeg's `--enable-gpl` and the GPL-only libraries. libmpv is then LGPL-2.1+ and its FFmpeg LGPL-3. The makers do not guarantee it, so the chain is checked again before the first public release.
- **Size:** 30 MB packed, 104 MB unpacked.
- **How it gets here:** a script downloads one pinned version and checks its SHA-256. The DLL is not committed. That project deletes old releases, so a copy has to be kept somewhere before Enten is distributed.
- **How it is used:** loaded from its own file the first time something plays, never linked in, so anyone can replace it. The license texts and where the source is go in About. Anime4K's shaders (MIT) ship with their license.
- **Closed in:** no config files, no scripts, no `yt-dlp` and no network. Only the video and the subtitle files beside it are opened, so playlists (`m3u`, `cue`, `edl` and the like) are refused.

### What Enten does not do, for legal reasons

- **No copy protection is broken.** Enten has no decryption library and no keys, does not look for any on the computer, and does not say where to get them.
- **No GPL parts in the build.**

## 3. What it does

### Any video

- **The rule (D-92):** Enten plays video files that are already on the computer. It does not play discs, copies of a disc as a folder, or `.iso` files, and mpv's own ways to open a disc are never used.
- **Two ways in, one player.** A file of the Library plays with everything below. Any other video plays too: it does not join the Library, is not looked up on AniList, and is in no list, history or statistic of either mode. A path that belongs to a file of the Library plays as that file.
- **How it is opened:** *Open a video…* in the Library and in ⌘K; dropping it on the window; and *Open with Enten* in Windows. The last one is a switch in Settings → Playback, off by default. It adds Enten to the *Open with* list for this user and never makes it the default program.
- **Dropping:** the page gets a dropped file as bytes without its path, which cannot work for a whole film. WebView2 can hand the path to Rust (`postMessageWithAdditionalObjects`). This is tested first; if it does not work, a dropped video opens the file dialog.
- **What it remembers:** where it was left, and its audio and subtitles, for the 200 opened last. *Forget opened videos* in Settings → Playback deletes that.
- **Kinds:** `mkv mp4 m4v mov webm avi m2ts mts ts wmv flv mpg mpeg vob ogv ogm 3gp`, also on a network share. The Safety Check of the file type runs first. While Enten is locked nothing opens; it waits for the unlock.

### Picture and sound at home

- **HDR:** `auto` sends HDR to a screen that has it on in Windows and converts it for one that does not. `sdr` always converts.
- **Sound device:** any the computer has, changed while it plays. When it goes away, sound moves to the usual one and Enten says so.
- **To a receiver:** AC-3, E-AC-3, DTS, DTS-HD and TrueHD untouched, off by default. Volume and speed do nothing then, so their controls say why. When the device refuses, Enten decodes the sound itself and says so.
- HDR and the receiver need real equipment to check. Until someone has tried them, Settings calls them *not tested yet*.

### Watching

- **Route:** `#/Watch/:fileId`, and `#/Watch` for a video outside the Library, laid out as RC-19's unified player with only the panels that work: *Episodes* (only for a series), *Subtitles & audio*, *Sound*, *Anime4K*, *Open in another player*, *Safety checks*, *File info*.
- **When it is used for the Library:** `player.builtin` on, or *Open with → Enten* for one series. It stays off by default. When no player is picked yet, the dialog offers Enten first.
- **Before it plays:** the same Safety Check, *Hide 18+* and lock rules as `player_open`.
- **Progress:** the code that follows VLC and mpv now (`player/session.rs`) gets its readings from libmpv. Resume, *watched*, history, *Continue* pictures and `enten:player` stay the same. A video outside the Library sends no `enten:player`.
- **Tracks:** the audio and subtitles picked are remembered for the series by language and name, and *no subtitles* too. The first episode follows `player.subtitles.preferAudio` / `preferSubs`.
- **Skip intro and ending:** from the file's chapters, else from marks the user sets in the player. Setting marks needs an episode of the Library. A mark also counts for later episodes of the series without their own. `player.skip.mode` and `types` decide between a button, automatic with Undo, and off. It never goes past the end.
- **Anime4K:** Off, Fast, Balanced, Quality; `Ctrl+4`. Off on battery and for HDR or 4K. When frames keep dropping it goes one preset down, then off, and says so; the first 2 s after a switch do not count. Integrated graphics get Fast at most. Off when Enten starts with reduced motion.
- **Media keys (F99):** play, pause, next, previous and stop work, and the system panel shows the episode.
- **Keys:** Space, ← → 10 s, ↑ ↓ volume, F, M, C, N next, Esc. Every control has a name and a focus ring.
- **Lock:** playback pauses and the video is hidden.

### After M18

1. **Subtitle tools (F44):** size, font, position, and timing remembered per series.
2. The countdown to the next episode (F43), clips (F45), the mini-player (F165), streaming (F120), AniSkip and detection (F42), watch party, casting and volume boost.

**Not planned:** Blu-ray and DVD in any form other than an ordinary video file, `.iso` files, and a Library for films and series that are not anime. Enten is built around two modes and AniList, so that last one is a decision of its own. macOS and Linux keep external players until someone can test there.

## 4. Commands and events

| Command | Args | Result |
|---|---|---|
| `player_start` | `{ fileId: number; startS?: number } \| { path: string; startS?: number }` | `WatchState`. Closes what was playing. Errors: those of `player_open`, `player_missing` (no libmpv), `player_unsupported` (this system), `video_kind` (not one of the kinds in §3) |
| `player_state` | none | `WatchState \| null` |
| `player_do` | `{ action: PlayerAction }` | `null`. `not_playing` |
| `player_stop` | none | `null`, once the position is written |
| `player_audio_devices` | none | `{ id: string; name: string }[]` |
| `player_opened_with` | none | `string \| null`: the video Windows started Enten with. Answers once |
| `player_forget_opened` | none | `null` |
| `player_anime4k` | as in `ipc.md` | as in `ipc.md` |
| `skip_mark_set` | `{ unitId: number; type: "op" \| "ed"; startS: number; endS: number }` | `SkipMark[]` |
| `skip_mark_clear` | `{ unitId: number; type: "op" \| "ed" }` | `SkipMark[]` |

```ts
type PlayerAction =
  | { do: "play" | "pause" }
  | { do: "seek"; toS: number }
  | { do: "volume"; percent: number }        // 0–100
  | { do: "mute"; on: boolean }
  | { do: "speed"; rate: number }            // 0.5–2
  | { do: "audio" | "subs"; track: number | null }
  | { do: "device"; id: string };            // "" is the usual one
type SkipMark = { type: "op" | "ed" | "recap"; startS: number; endS: number; origin: "chapters" | "user" };
type WatchState = {
  fileId: number | null;                     // null: a video outside the Library
  name: string; unitId: number | null; seriesId: number | null;
  paused: boolean; positionS: number; durationS: number | null;
  volume: number; muted: boolean; speed: number;
  tracks: { id: number; kind: "audio" | "subs"; lang: string | null; title: string | null; selected: boolean }[];
  marks: SkipMark[];
  anime4k: "off" | "fast" | "balanced" | "quality";
  video: { width: number; height: number; codec: string; hardware: boolean; hdr: boolean } | null;
  sound: { device: string; untouched: boolean };
};
```

`enten:watch` sends `WatchState` on every change, and `positionS` four times a second while it plays. `enten:open-video` (`{ path: string }`) says that a video was dropped, or opened from Windows while Enten runs. `PlayerKind` gains `"enten"`.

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

**Five new settings**

| Key | Values | Default |
|---|---|---|
| `player.volume` | 0–100 | 100 |
| `player.hdr` | `auto`, `sdr` | `auto` |
| `player.audioDevice` | an id, empty for the usual one | empty |
| `player.audioUntouched` | on, off | off |
| `player.openWith` | on, off | off |

The others exist in `settings.schema.json`: `player.builtin`, `skip.mode`, `skip.types`, `subtitles.preferAudio`, `subtitles.preferSubs`, `anime4k.*`, `mediaControls.*`.

## 6. How it is checked

- Tests in Rust: marks from chapters and from the user, choosing tracks, stepping Anime4K down, migration 0023 on a database with rows, and progress against what the external players write for the same readings.
- A made-up episode played by the real libmpv: start to end, resume, tracks remembered in the next one, skip, lock in the middle.
- A made-up video outside the Library: opened from the dialog, dropped, and from a second start of Enten; resumed, and nothing of it in the Library, the history or on Home.
- That a playlist, a web address, a disc and an `.iso` are refused, and that the player makes no connection.
- The real app beside Yassett's, with its own data and on the second monitor.
- The CPU comparison again, with the real page.
- By people, not by a test: an HDR screen, a receiver, and integrated graphics.
