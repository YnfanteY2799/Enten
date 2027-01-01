# M11 — Music: openings, endings, soundtracks and theme playlists (F80, F81, F130)

> Added in docs v1.60 (1 Jan 2027, D-116). Yassett asked for Music to be Milestone 11 (1 Jan 2027). Every milestone that was 11 or higher moved up by one; tracker sync is now **M12** (`12-sync.md`). **Not started.**

## Goal

A place for the songs of the anime you have: the openings, endings and soundtrack of a series, played from your own files, and playlists of themes in your own order. Anime only. Enten bundles, downloads and proxies no music: it plays the user's own files and links out (`AGENTS.md` §10 rule 14).

## Context

- Contract: `docs/reference/music.md` (F80, F81, and the F130 redesign with the global strip). Design base: RC-11 for music; RC-19 for Favorites (F157).
- Draft schema: `docs/reference/schema-v7-music-draft.sql` (`music_themes`, `music_local`, `playlists`, `playlist_items`, `theme_likes`). It is a draft, not a migration.
- Settings already in `docs/reference/settings.schema.json`: `music.animethemes` (off), `music.musicbrainz` (off), `music.detectInFiles` (on), `music.linkOut` (on).
- Favorites: `docs/reference/favorites.md`. Series and people are built (M08, D-98). The **Music** tab of Favorites is the *Liked* list of themes (`theme_likes`, F81), so it is built here (D-116).
- Already in the code that Music can use: the built-in player (now M19) and its chapter reading; Chromaprint sound prints for finding openings and endings (`sound_prints`, migration 0034, `rusty-chromaprint`); the relations of a series (`relation_nodes`, `relation_edges`, M08); the tracker layer of M09 (`series_external_ids`).
- What exists on screen: the sidebar's *More* group lists **Music** (`nav.music`, 音楽), but there is no `Music` folder in `src/components/pages/` and no `/Music` route, so `#/Music` falls through to `SoonPage`.
- Decisions: D-116 (Music is M11; music favourites move here), D-55 (single user), D-67 (F157).

## Scope

**In:**

1. **Themes of a series (F80).** The teaser *Music 音楽* on the anime Series page, and *More → Music* (`#/Series/<id>/More?tab=music`): hero, *In your files*, openings and endings by season, soundtrack, empty state, and the footer sentence on where sound comes from (`music.md` §3).
2. **Where the sound comes from** (`music.md` §1), in this order: the theme inside the user's own episode files (chapter marks named OP / ED / Opening / Ending, then an audio fingerprint match), a file or link the user adds by hand, otherwise a link out to the AnimeThemes.moe page. Never a download, cache or proxy of AnimeThemes media.
3. **Metadata, opt-in** (`music.md` §2): AnimeThemes.moe only when `music.animethemes` is on (≤ 1 request / s, cached 7 days, ETag, AniList id only). OST albums from MusicBrainz only when `music.musicbrainz` is on, otherwise only albums in the user's own folders. NSFW themes hidden while `security.hide18` is on; spoiler themes behind *Spoiler · tap to show* when the spoiler shield is on.
4. **Theme playlists (F81):** `#/Music` and `#/Music/<id>`. Hero, *Kept for you* (*All openings from Following*, *Liked themes*, *In your files*), *Your playlists* with cover mosaics, *Every theme*; the playlist page with drag and ↑ / ↓ reorder, rename, delete with Undo; export as `.m3u` (local themes as the episode file with start and stop times, anything else as a link to its AnimeThemes page) and *Share list* as plain text (`music.md` §4).
5. **Music mini-player and the global strip (F80 §3, F130):** plays local audio by seeking the built-in player into the episode file, or plays a local audio file; hidden on Watch / Read; the strip in the shell keeps playing across screens and pauses when the player opens. The F130 Music page look: now-playing hero, season carousel, per-season playlists.
6. **Liked themes and the Music tab of Favorites (F157, moved here from the collections milestone, now M22):** `theme_likes`, one heart on music rows, the Music tab in anime only, and the rule that cleanup and *Free up space* skip the files of liked themes while `storage.favourites` is on (D-67).

**Out:**

- Anything that bundles, downloads, caches or proxies music or video. No Enten-run music service.
- Manga mode: in manga mode `#/Music` says "Music lives on the anime side." and offers to switch. Anime and manga never mix.
- Syncing likes or playlists to a tracker (F158 belongs to M12).
- Profiles: there are none (D-55).

## Tasks

1. Migration with the next free number at build time (it is `0051` on 1 Jan 2027, but M09 work is still going on), from `schema-v7-music-draft.sql`: `music_themes`, `music_local`, `playlists`, `playlist_items`, `theme_likes`. Add the copy to `docs/reference/` and the commands to `ipc.md` in the same change.
2. Find themes in the user's files: chapter marks first, then the Chromaprint match on the first and last minutes, as `music.md` §5 says. Background job `music_locate`.
3. AnimeThemes.moe client behind `music.animethemes`, and MusicBrainz behind `music.musicbrainz`. AnimeThemes is asked by AniList id: take it from `series_external_ids` (M09). A series without an AniList id, and **Local** as the main tracker, use only the user's files and what the user added by hand, with no request. Add both hosts to the network ledger if they are not there.
4. Series page teaser and *More → Music*.
5. `#/Music`, `#/Music/<id>`, playlists, reorder, export.
6. Mini-player and global strip, built on the built-in player.
7. `theme_like`, the Music tab of Favorites, and the cleanup rule for liked themes.
8. Add the `/Music` and `/Music/:id` routes, and the `/Series/:id/More` music tab, in `src/components/pages/index.tsx`.

## Acceptance criteria

- No request leaves the computer for music unless `music.animethemes` or `music.musicbrainz` is on, and in Local mode none at all. No media is ever downloaded, cached or proxied.
- A theme found by chapters or by sound plays from the episode file at the right time; *Jump to OP in E5* opens the player at that time.
- Without a local file, Play opens the AnimeThemes page in the browser when `music.linkOut` is on.
- Playlists can be made, filled from two series, reordered by drag and by the buttons, renamed, shuffled, repeated, exported as `.m3u` with start times, and deleted with Undo.
- A liked theme shows in *Liked themes* and in the Music tab of Favorites, and its file is skipped by cleanup while `storage.favourites` is on.
- With *Hide 18+* on, only themes of series the user may see are listed. In manga mode the page offers to switch to anime.
- Playlists and likes belong to the one user.

## Tests

- Unit tests for chapter-name matching (OP / ED / Opening / Ending), the fingerprint match on fixtures, `.m3u` export (local file with times, link out otherwise), playlist reorder, and the 18+ filter.
- A test that counts network calls: zero with both metadata switches off, and zero in Local mode.
- `tools/music-check.mjs` as described in `music.md` §6, if it is still wanted.

## Verification

```bash
cd src-tauri && cargo test music::
bunx tsc --noEmit && bunx biome check .
```

## Done when

The Music entry of the sidebar opens `#/Music`, an anime Series page shows its themes and plays the ones in the user's files, playlists and liked themes work and survive a restart, and nothing is bundled, downloaded or proxied.
