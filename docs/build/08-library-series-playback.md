# M08 — Library, Series, and external playback

> **Closed 30 Dec 2026.** What was never tried is at the end of *Acceptance criteria*.
>
> Scope set by **D-77**, sharing and filing by **D-76**, Share by **D-78**. Contracts approved by Yassett on 25 Dec 2026.

## Goal

Finished, safe downloads are filed into the library, show up in Library and Series, and open in the user's own player with progress kept (F6, F7, F20). Manga is filed and tracked too; its reader is M10.

## Context

- **`docs/reference/library.md`** — the contract. Read it first
- `docs/reference/ipc.md` → *Library, series, progress*; `docs/reference/schema-v11-library.sql` (migration 0018)
- SPEC-technical §3.4 (Series), §5.1 (players), §10 (templates)
- `docs/reference/library-following.md` §3, `rc19-screens.md`, `people.md`, `favorites.md`; design RC-19

## Scope

**In:** filing, sharing from the library, Share a file (D-78), scan, Unsorted; Library in one design (F114, F155, D-79), card styles you can edit (F172), quick edit (F167) and an editor for each series; Series page (F7), mark up to here (F163), Previously (F162), release comparison (F164), credits and People pages (F149); player and progress (F20, F124); hearts on series (F157); Plan to Watch / Read (F67); Home: Continue frames (F160), Tonight (F161), real library data; Search: library first (F168); `qb_import`'s `matchLibrary`; the sidebar's Library card.

**Added 27 Dec 2026 (D-88):** the sixteen things of `library.md` §6.13, with categories, more folders, name templates and the watch order.

**Out:** see `library.md` §7. In short: *watchable now* and streaming, reader, Follow and rules, trackers, collections that fill themselves by a rule.

## Tasks

1. **Base.** Migration 0018. Typed `library`, `player`, `home` and `search` settings, `shareWhenDone`. Types in `src/api/Library`, `Series`, `Player`, `People`.
2. **Filing and sharing.** Match, templates, move, `Unsorted`, retry; the librqbit storage factory; file what is in `completed`; then *Share* (`share_create`).
3. **Scan.** Launch, folder watcher (2 s), missing and moved files, a folder that is offline. With `library_scan`, `library_unsorted` and `library_match`; their buttons come with task 4. *(Built 26 Dec 2026.)*
4. **Library page.** *(Built 26 Dec 2026 in three designs, made one the same day: D-79, `library.md` §6.5; then its look: D-80, §6.6, D-82, §6.7, D-83, §6.8, D-84, §6.9, D-85, §6.10, and D-86, §6.11.)*
5. **Series page.** Both layouts, release options, *Get missing*, comparison, mark up to here, Previously. *(Built 26 Dec 2026: `library.md` §6.2.)*
6. **Player.** VLC, then mpv, then MPC-HC / BE; IINA, PotPlayer and custom. Progress and history. *(Built 26 Dec 2026: `library.md` §5. VLC, mpv and MPC-HC were tested for real.)*
7. **People.** Credits, index and profile. *(Built 26 Dec 2026: `library.md` §6.3.)*
8. **What was waiting.** Home, Search, Plan, sidebar, qBittorrent matching, Tonight, then Continue frames. *(Built 26 Dec 2026: `library.md` §6.4.)*

9. **Seven more things** (D-87, `library.md` §6.12): select several, *How long do you have?*, own covers, finish by a date, duplicates, lost files, sharing a whole series. *(Built 27 Dec 2026.)*

10. **Sixteen more** (D-88, `library.md` §6.13). *(Built 29 Dec 2026.)*
11. **Twelve more** (D-93, `library.md` §6.14): gaps, *Check files*, join and split, export and import, hidden categories, *Free up space*, watched again, places, cleanup rules, pictures from the videos, badges, play queue. *(Built 29 Dec 2026.)*
12. **Polish and more** (D-94, `library.md` §6.15): *Needs a look*, the folding hero, automatic backups, the play queue on Home, *Add a subtitle…*, *File details*, and the fixes that came with them. *(Built 29 Dec 2026.)*
13. **Five last things** (D-96, `library.md` §6.16): backups in a folder of your own, subtitles for a season, a series with Ctrl K, a chapter in your own manga program, *Recently removed*. *(Built 29 Dec 2026.)*
14. **Four from the plan** (D-98, `library.md` §6.17): the spoiler shield, favorite people, filler and recaps, and from the anime to the manga. *(Built 30 Dec 2026.)*

## Acceptance criteria

- A finished, clean episode is in the right folder and in the Library without a manual scan, and nothing is left in quarantine or `completed`.
- With sharing off, a finished torrent is not in the session. With it on, a second client gets identical bytes from the renamed file, also after a restart.
- *Share* on a file from a torrent gives its original magnet; on any other file it makes a torrent a second client can download with identical bytes.
- A download with no sure series lands in `Unsorted`; picking the series files it.
- A file dropped into the folder appears after the scan and is never renamed.
- An unplugged drive marks nothing missing.
- Closing VLC at 90 % marks the episode watched without asking; closing at 10 % leaves it in progress, and Watch resumes there.
- Switching mode shows the other library, never a mixed one. With *Hide 18+* on, no adult series is in any answer.
- Every string is in English and Spanish. The grid is one tab stop.
- The eight points under *Done when* in `library.md` §6.12.

**Checked 26 Dec 2026** in the running app on Windows: a copy with its own data, a second copy as the second client over loopback, a virtual drive to unplug, and a portable VLC. All pass. Two things it found were fixed the same day: *Recently downloaded* and the Home hero showed downloads of adult series with *Hide 18+* on, and in Spanish *Batch* and AniList's genre names were in English (now `genreName` in `src/utils/i18n/genre.ts`, seen in the mocked preview). Not run: a move between two real drives, macOS and Linux.

**Checked again 27 Dec 2026** with everything of D-79 to D-87, in the running app on Windows with made-up files: filing, *Unsorted* and picking, a dropped file, sharing off and on with a second client also after a restart, *Share* for an original and a whole series (eight files, identical), a virtual drive unplugged and back, playing with mpv closed at 9 % and past 90 %, both modes, *Hide 18+*, several series at once with one wrong one in it, an own cover after a restart, the last copy refused in *Duplicates*. The water hero, *Enso*, the alcove and *Stop sharing* were seen there too. All pass. Not run this time: a cleaned duplicate and a lost file coming back (checked the same day when they were built), 500 series, the lock with a real PIN, two real drives, macOS and Linux.

**Checked again 29 Dec 2026** with everything of D-88 and D-93, in the running app on Windows with new data and made-up files. *The acceptance list:* filing, *Unsorted* and picking, a dropped file, sharing off and on with a second client, also after a restart; *Share* for an original, for an own file and for a whole series (seven files, identical); a virtual drive unplugged (nothing missing, removing with files refused) and back; VLC closed at 7 % (it went on from 7.9 s) and past 90 %; *Hide 18+* in every list, the new ones too; several series at once with a wrong one in it; an own cover after a restart; the last copy refused. *D-93:* a cut and a damaged video found, badges, missing numbers, a picture for each video, HDR too, and the ones along the bar; the play queue; another series placed after E1; the history; the list saved and read in its three formats; *Mob Psycho 100* joined with its second season and taken apart; a cleanup rule that sent one file to the recycle bin and kept the last one. Not run: a hidden category with a real PIN (the test copy shares the keychain), two physical drives, macOS and Linux. Of `library.md` §6.13, the points on renaming, rebuilding, moving folders and dropping files rely on the checks of 27 to 29 December, when each was built.

**Checked again 30 Dec 2026, to close it,** in the running app on Windows with new data and made-up files, after 775 Rust tests, clippy, the type check and the contrast check passed. *The acceptance list:*

- Two finished downloads went to their series by themselves, and nothing stayed behind. One without a sure series waited in *Unsorted* until it was picked. Dropped files were found and not renamed.
- With sharing off, a second client was refused. With it on, only a download that finished after that was shared. An original, an own file and a whole series (six files) arrived with identical bytes; the original also after a restart. *Stop all* refused the second client at once, and the files stayed.
- A virtual drive unplugged: nothing missing, and removing with files refused.
- VLC closed at 6 % (it went on from there) and past 90 % (watched).
- Both modes apart. With *Hide 18+* on, no list and no page gave the adult series.
- Several series at once with a wrong one in it, an own cover and a finish date after a restart, and the last copy refused in *Duplicates*.

*D-98 and the new views:* cards, list and numbers, kept after a reload; turning a page glides both ways; filler skipped in what comes next; the shield hides a title and blurs a picture; a favorite studio only in its own mode; where the anime ends, on both pages.

The shares of own files were checked in a test build that makes the torrent with DHT off, so that nothing left the computer. Finding such a share through DHT was not tried.

**Never tried:** macOS and Linux; a move between two physical drives; PotPlayer and a real manga program (only stand-ins), MPC-BE and IINA; a hidden category with a real PIN (the test copy shares the keychain).

## Tests

- Templates: seasons, decimals, missing tags, refused characters, long paths, a name already taken.
- Filing: same drive, copy path, a crash between two files, full disk.
- Sharing: a partial torrent, a file open elsewhere, a file deleted while shared; Share for an original, a new and a private torrent, and with DHT off.
- Scan: new, missing, moved, offline folder.
- Progress: the 5 s debounce, the watched threshold, the final write.
- Migration 0018 over a database with data.

## Verification

```bash
cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings
bun run check && bun run lint
```

## Done when

Library and Series match RC-19's structure, *Watch* opens the player and progress is kept, and the acceptance list passes in the running app.
