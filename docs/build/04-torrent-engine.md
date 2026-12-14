# M04 — Torrent engine (librqbit)

## Goal

Add, pause, resume, remove, and queue torrents inside the app. Metadata-only inspect works (needed by M05). Stats stream at 1 Hz.

## Context

- SPEC-technical.md §8
- `docs/reference/ipc.md` torrent commands and `enten:torrent-stats` / `enten:torrent-event`
- `docs/reference/schema-v1.sql` tables `torrents`, `files` (library files); `torrent_files` is filled in M05

## Scope

**In:** librqbit session in `<app_data>/session/`, inspect, add, pause/resume/remove, queue (max active default 3), selective files, persist across restart, IPC + events, download into `<root>/.incomplete/` then move (move-to-library and rename templates are finalized in M08; in M04 move out of `.incomplete` into a staging completed folder is enough).

**Out:** Safety policy (M05), Downloads UI (M07), UPnP polish can be basic but the hook MUST exist.

## Tasks

1. Add `librqbit` and start a session on app bootstrap. Persist session state.
2. `torrent_inspect` MUST use list-only / metadata-only (librqbit `AddTorrentOptions { list_only: true, .. }`). 120 s timeout with a visible `metadata` state if added for real.
3. Implement `torrent_add`, `torrent_list`, `torrent_pause`, `torrent_resume`, `torrent_remove` (`deleteFiles` flag), `torrent_reorder`, `torrent_set_files`.
4. Queue: `settings.downloads.maxActive` (default 3). FIFO plus manual reorder.
5. Emit `enten:torrent-stats` at 1 Hz with progress, rates, peers, ETA, piece bitfield, per-file progress.
6. Speed limits from settings applied within 1 s (if librqbit supports them; if a setting cannot be honoured, return a clear error and document it — do not fake it).
7. Warn path: if free space is under 5 GB or under the torrent size, return an `IpcError` code `low_disk` (UI in M07).
8. Magnet validation before add.

## Acceptance criteria

- Inspecting a local `.torrent` test file returns the file list without writing payload files larger than metadata.
- Add → pause → process restart → resume continues (use a small public-domain or self-made torrent in tests, or a mocked session). Do not commit copyrighted media.
- Removing with `deleteFiles: false` keeps files; `true` deletes them.
- Stats events fire while a download is active.

## Tests

Unit tests with a tiny synthetic torrent if feasible; otherwise an integration test behind a feature flag and a mocked `Engine` trait. Prefer a trait now so M05 can test Safety without the network.

## Verification

```bash
cd src-tauri && cargo test engine::
```

## Done when

Inspect, add, pause, resume, remove, and stats events work against the engine trait and, if the environment allows, against librqbit.

## Added in docs v1.0: open-in-Enten + drop folder (F3, MVP, S)

Contract: `docs/reference/polished-features.md` F3 (open-in-Enten + drop folder). Register the `magnet:` scheme and `.torrent` type **only when the user opts in**; hand off through the existing single-instance path; show the Add sheet with the F31 Safety result **before anything starts**; watch one optional folder (size-stable for 2 s, ≤ 10 MB torrents, magnets ≤ 8 KB). Table: `intake_items` in `docs/reference/schema-v4-mvp-additions.sql`. Android intent filters land in M12. Do not add other v1.0 features here.
