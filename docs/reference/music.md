# Music (F80) and theme playlists (F81): agent spec

**Docs v1.6 · 4 Dec 2026 · design RC-11.** Yassett asked (t58u): "into the Anime details, can we add a section in which the users can see the ost, opening and endings ? and also, make it so, the users are able to form their own opening/ending playlist ?" Anime only. **F80** Music on the series page · Polished (Arc 11, with F75 / F55). **F81** theme playlists · Polished (Arc 11). Effort: F80 M (≈ 2 d), F81 M (≈ 2 d).

## 1. No-piracy stance, for music too
Enten bundles **no audio and no video** and hosts nothing. Music is metadata plus playback of what the user already has:
1. the theme **inside the user's own episode files** (found by chapter marks named OP / ED / Opening / Ending, or by an audio fingerprint match against the first and last minutes of other episodes of the same season);
2. a file or link the user adds by hand (a local `.flac` / `.mp3`, or a URL they own);
3. otherwise a **link out** to the AnimeThemes.moe page. Enten does not download, cache or proxy AnimeThemes media.
This matches the torrent and DDL stance: Enten ships zero sources and zero content, and what users fetch is their responsibility.

## 2. Metadata provider: AnimeThemes.moe (opt-in)
- Setting `music.animethemes` (default **off**): "Fetch openings and endings from AnimeThemes.moe". When it's off, the Music tab explains what turning it on does and shows anything the user added by hand.
- API: `GET https://api.animethemes.moe/anime?filter[has]=resources&filter[site]=AniList&filter[external_id]={anilistId}&include=animethemes.animethemeentries,animethemes.song.artists` → for each `animetheme`: `type` (OP / ED), `sequence`, `slug`, `song.title`, `song.artists[].name`, entries with `episodes` ("1-16"), `nsfw`, `spoiler`, `version`. Map to `music_themes` (below). Season = the AniList entry the theme belongs to (relations via F54).
- Rate: ≤ 1 request / s, cached 7 days, ETag. User-Agent `Enten/<version> (+local app)`. Network ledger entry: host `api.animethemes.moe`, purpose "theme titles and artists", data sent = AniList id only.
- `nsfw` / `spoiler` flags: NSFW themes are hidden when `security.hide18` is on; spoiler themes show "Spoiler · tap to show" when spoiler shield is on.
- **OST** albums: from AniList / MusicBrainz metadata the user turns on (`music.musicbrainz`, off by default); otherwise only albums found in the user's own folders (`*/OST/*`, tags `ALBUM` + `ARTIST`).

## 3. F80 · Music on the anime series page
- **Teaser** on `#/Series/<id>` (anime only), after the release tabs: Mincho "Music 音楽" and one sentence: "Opens with “Yuusha” by YOASOBI, ends with “Anytime Anywhere” by milet." Then two play chips (OP1 / ED1) and *All 4 themes and the OST →*.
- **More → Music** (`#/Series/<id>/More?tab=music`):
  - **Hero** (音): "The songs of Frieren", followed by a sentence like "Two openings and two endings, and a six-track soundtrack by Evan Call. Three of them are already in your files, so they play without a download." Buttons: *Play the themes*, *Your playlists*. Right: an **In your files** card. Each row is a theme, its episode, time range and how it was found ("Episode 5 · 1:30–3:00 · found by chapters"), with a *Jump to OP in E5* button that opens the player at that time (`#/Watch/<id>?ep=5&at=90`).
  - **By season** (第1期 / 第2期 when there's more than one season): Openings and Endings side by side. Each row has a play button, `OP1` in mono, the title · artist, "Episodes 1–16" + one line of colour, "in your files", the duration, a heart and **+** (add to playlist).
  - **Soundtrack** (劇伴): album card (cover, title, artist, track count, length) and its tracks, with the same row actions.
  - Empty state: "No themes for Mononoke yet." plus what AnimeThemes would fill in.
  - Footer sentence on where sound comes from (§1).
- **Mini-player** (mock in the demo; real in the app): a floating bar at the bottom right, above the tab bar on phones. It shows the cover, title · artist, the source ("from your file, E5 at 1:42" or "no file yet · would open AnimeThemes.moe"), an ink progress line, shuffle, previous, play/pause, next, like and repeat (off → all → one), plus "2 of 4 · Frieren · Season 1". It is hidden on Watch / Read, closes when the profile changes, and pages get bottom padding while it's open. In the app it plays local audio by seeking mpv / the internal player into the episode file (`--start` / `--end`), or plays a local audio file.

## 4. F81 · Theme playlists (`#/Music`, `#/Music/<id>`)
- Sidebar → **Music** (anime). In manga mode the page says "Music lives on the anime side." and offers to switch.
- **Hero** (歌): "Openings and endings, in your order." Actions: *New playlist* (inline name field + *Create*, Enter works, no form) and *Shuffle everything*.
- **Kept for you** (auto-playlists, rebuilt live, read-only):
  - *All openings from Following*: every OP of followed series.
  - *Liked themes*: everything you hearted.
  - *In your files*: themes found inside episode files.
- **Your playlists**: cards with a **cover mosaic** of the first four series (one cover if there are fewer than four, a note icon if empty). "saved on this computer".
- **Every theme**: all themes you may see (18+ follows Settings → Security).
- **Playlist page**:
  - Header: a 160 px mosaic, name, "Four themes, about 6 min." and the buttons *Play*, *Shuffle on/off*, *Repeat off/all/one*, *Export / share*, *Rename* (inline field + Save, Enter works) and *Delete* (two steps; the toast has Undo).
  - Rows can be **dragged** (HTML5 drag; a grip on desktop) or moved with **↑ / ↓ buttons** (keyboard and touch). A hint sentence explains both.
- **Export**:
  - `.m3u` (EXTM3U). Local themes are written as the episode file with `#EXTVLCOPT:start-time` / `stop-time`; anything else becomes a link to its AnimeThemes page, never a media URL.
  - **Share list**: plain text ("1. Yuusha · YOASOBI (Frieren OP1)"), copied to the clipboard. No files, no media links.
  - In the demo, *Save .m3u* is a Blob download; sandboxed viewers block it, so a text box and *Copy* are always shown.
- **One user (D-55).** Playlists and likes belong to you, with no `profile_id`. With *Hide 18+* on, only themes of series you may see are listed.

## 5. Data (app)
```sql
-- schema-v7-music-draft.sql (excerpt)
CREATE TABLE music_themes (
  id INTEGER PRIMARY KEY, series_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('OP','ED','IN','OST')),
  sequence INTEGER NOT NULL, season INTEGER NOT NULL DEFAULT 1, title TEXT NOT NULL, artists TEXT NOT NULL,
  ep_from INTEGER, ep_to INTEGER, album TEXT, duration_s INTEGER, nsfw INTEGER NOT NULL DEFAULT 0, spoiler INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL CHECK (source IN ('animethemes','musicbrainz','user','files')), external_slug TEXT, fetched_at INTEGER
);
CREATE TABLE music_local (            -- where a theme sits in the user's own files
  theme_id INTEGER NOT NULL REFERENCES music_themes(id) ON DELETE CASCADE, file_id INTEGER NOT NULL,
  start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, method TEXT NOT NULL CHECK (method IN ('chapters','audio_match','user')),
  PRIMARY KEY (theme_id, file_id)
);
CREATE TABLE playlists (id INTEGER PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE playlist_items (playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE, theme_id INTEGER NOT NULL, pos INTEGER NOT NULL, PRIMARY KEY (playlist_id, pos));
CREATE TABLE theme_likes (theme_id INTEGER NOT NULL PRIMARY KEY);
```
IPC: `music_for_series(id)`, `music_locate(series_id)` (background job: chapter scan, then fingerprint), `playlist_list/create/rename/delete/move/add/remove`, `theme_like`, `playlist_export_m3u(id) -> String`. Detection: read chapters with `ffprobe`-equivalent Matroska parsing in Rust (`matroska` crate), and for the audio match use Chromaprint (`rusty-chromaprint`) on 0–4 min and the last 4 min, matching ≥ 2 episodes.

## 6. Checks
`tools/music-check.mjs` scripts the teaser → More → Music; OPs, EDs, OST and episode ranges; play, next, pause and like; *Jump to OP in E5* landing on `#/Watch/frieren?ep=5&at=90`; create a playlist; add from two series; reorder with the ↓ button and by drag; rename; shuffle and repeat; play; `.m3u` export with start times; both auto-playlists; playlists are kept for the one user; and delete. It runs top level at 1440 and 390 wide and in `<iframe sandbox="allow-scripts">` (src and srcdoc).

## v1.15: global strip and Music redesign (F130)

A mini strip in the shell keeps the current theme playing across screens and mode switches; the Music page gets a now-playing hero, season carousel and per-season playlists. Contract: `polished-features.md` §2.22 (F130). Same sourcing rules as F80 / F81.
