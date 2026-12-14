# M05 — Safety Check (F31)

## Goal

Every torrent is inspected before payload download. Suspicious files are deselected or blocked. Completed files land in quarantine, are type-checked, and are scanned with the OS tool when one exists.

## Context

- `docs/reference/safety.md` (source of truth)
- `docs/reference/schema-v2-safety.sql` (already migrated in M01)
- `docs/reference/ipc.md` (`torrent_inspect`, `safety_*`, `enten:safety-status`)
- `docs/human/EXTENSIONS.md` for rationale only

## Scope

**In:** `safety::evaluate`, magic-byte check, Windows MpCmdRun path, macOS quarantine xattr, quarantine folder, IPC, events, persistence on `torrent_files` and `safety_events`.

**Out:** Downloads badges UI (M07), Settings → Safety UI (M06/M13), ClamAV, blocklists, AMSI, revocation (M17+).

## Tasks

1. Implement `safety::evaluate` exactly as `safety.md` (levels, extension lists, double extensions, type mismatch, archives, size heuristics, remake/trusted hints).
2. Wire `torrent_add` to run evaluate after inspect unless the caller already passes a `SafetyReport`. Honour `selected` / `fileIndexes`.
3. Download destination for unverified files: `<app_data>/quarantine/<infohash>/`.
4. Magic-byte check on completed files (`safety.md` table). `MZ` is always `fail`.
5. Windows: resolve `MpCmdRun.exe` and run `-Scan -ScanType 3 -File`. Map exit 0 → `pass`, 2 or vanished file → `fail`, missing binary / not elevated → `scan_unavailable`. Never UAC-prompt per file.
6. macOS: set `com.apple.quarantine` on written files. Do not claim content scanning happened.
7. Linux/Android/iOS: no false scanner; `scan_unavailable` if `scanEnabled` and no tool, still perform allowlist + magic bytes.
8. IPC: `safety_evaluate`, `safety_scan`, `safety_events`. Event `enten:safety-status`.
9. Policy table or constants MUST be versioned (a simple `POLICY_VERSION: u32 = 1` is enough) so M13+ can tighten lists without a schema change.

## Acceptance criteria

- A metadata list containing `episode.mkv` and `setup.exe` in balanced: exe is `deselect`, mkv is `allow`, torrent is not blocked.
- The same list in strict: torrent `blocked` is true.
- `film.mkv.exe` is treated as a double extension / executable, not as Matroska.
- A temp file starting with `MZ` but named `.mkv` fails type check and stays in quarantine.
- With Defender absent (or in CI), scan result is `scan_unavailable`, not `pass`.
- `off` still refuses to mark a `.exe` as a library-ready media file.

## Tests

Pure tests for `evaluate` and `magic_kind`. Temp-file tests for type check. Skip live Defender with `#[cfg(windows)]` + availability probe.

## Verification

```bash
cd src-tauri && cargo test safety::
```

## Done when

All listed acceptance tests pass. Engine adds respect the report.
