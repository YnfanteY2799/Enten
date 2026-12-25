# M08 — Library, Series, and external playback

## Goal

Completed, safety-passed files are renamed into the library templates, show up in Library and Series, and can be opened in an external player with progress (F6, F7, F20). Filing also covers manga files (reader is M10).

## Context

- SPEC §5.1 (player table), §10 (templates), §3.4 (Series)
- `docs/reference/design-system.md` Library, Series, player-launch
- `docs/reference/ipc.md` library, series, progress, player_open

## Scope

**In:** library scan (launch + 2 s debounce FS events), templates, Library UI, Series page (anime and manga layouts), player launch dialog, progress channels for mpv / IINA / VLC / MPC-HC as in §5.1 (implement the platforms you are building on; stub and document others), `enten:download-completed` → file + match units.

**Out:** Built-in libmpv (M18), reader chrome (M10), follow rules (M09), incognito UI (M13).

## Tasks

1. After Safety pass, move files from quarantine into:
   - Anime: `{Anime}/{Title}/Season {season:02}/{Title} - S{season:02}E{ep:02} [{group}][{res}].{ext}`
   - Manga volumes / chapters: SPEC §10.
   Non-episode extras → `{Title}/Extras/`. Atomic replace on upgrade later (M09).
2. `library_scan` walks the two roots, matches names via the parser, updates `files` / `library_items`. Hand-placed files are picked up, never moved without consent.
3. Library UI: anime grid, manga shelf, tabs, filters, progress.
4. Series page per §3.4 and the PNGs. Ambient hero. Episode/chapter states: watched / in progress / on disk / downloading / available / missing. "Get missing" reuses M07 Get.
5. `player_open`: launch the configured player with a localhost-only control channel as §5.1. Debounce progress writes (5 s). Prompt fallback when no channel exists. Player-launch dialog copy matches the prototype.
6. Bind progress to `progress` and `history` (`started` / `completed`).

## Acceptance criteria

- A finished, clean episode appears in the correct folder and in Library after scan.
- Series lists the unit as on disk and as in progress after a mocked playback position of 10%.
- Hand-dropped file in the library root appears after scan without being renamed (until the user confirms a rename, which MAY be deferred if not in the prototype — do not rename silently).
- Closing the player writes a final progress value.
- Mode switch shows the other library, never a mixed grid.

## Tests

- Template rendering unit tests.
- Scan of a temp folder with two synthetic files.
- Progress debounce test.

## Verification

```bash
cd src-tauri && cargo test library::
bun run typecheck
```

## Done when

Library and Series match RC-03 structure, and Watch opens the external player with progress stored.

## RC-19 additions (docs v1.16)

- **F154 Design switcher** (`library.design`, `following.design`; D-70), **F155 Library New** (hero follows hover / focus, Favorites shelf + tab, `library.sort` incl. *aired*), **F167** quick edit (status, score, heart, remove + undo), unwatched badge (`library.unwatchedBadge`), **F172** card styles (`library.cardStyle`, D-71).
- Series page: **F162** Previously…, **F163** mark up to here, **F149** credits → People.
- Home: **F160** Continue row with frames (`home.continueFrames`), **F161** Tonight (`home.tonight`).

## Moved here from M07 (25 Dec 2026)

- **F166** *watchable now* on Downloads: needs the player and the D-64 checks.
- **F168** library matches first in Search (`search.libraryFirst`): needs the library.
- Home waits on this milestone for library data, `plan_order`, the unit in *Welcome back*, and series cards that open the Series page (they open Search for now).
- Finished downloads stay in `<app data>/completed` until task 1 files them.
- `qb_import`'s `matchLibrary` and the sidebar's Library card are empty until the library exists.
