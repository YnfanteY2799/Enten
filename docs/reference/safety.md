# Safety Check (F31) — agent spec

Narrative: `docs/human/EXTENSIONS.md` §5–6. This file is the behaviour an agent MUST implement in Milestone 05.

## Placement

The Safety Check lives in `src-tauri/src/safety/`. It is **not** part of a source adapter. Every torrent, from every source, including a pasted magnet, goes through it.

Default `settings.safety.level` is `"balanced"`.

Even when level is `"off"`: MUST NOT auto-open or execute a non-media file.

## Pipeline

1. `torrent_inspect` uses librqbit `AddTorrentOptions { list_only: true, .. }` and returns `TorrentMetadata` (names, sizes, infohash) without fetching payload.
2. `safety_evaluate` applies the pre-download policy and returns a `SafetyReport`.
3. `torrent_add` uses that report: deselected indexes are not downloaded. In `strict`, a single `block` cancels the add (unless the user overrides from the UI).
4. Selected files download into the **quarantine** folder, not the library root. Path: `<app_data>/quarantine/<infohash>/` (same volume as the destination when possible).
5. After each file completes: magic-byte type check, then the OS scanner if `scanEnabled` and a scanner exists.
6. On pass: move into the library template path (SPEC §10). Emit `enten:download-completed`.
7. On fail or `scan_unavailable` in `strict`: leave in quarantine, badge the row, do not mark the unit "on disk" as ready.

Write every decision to `safety_events`. Persist per-file decisions on `torrent_files`.

## Pre-download policy

**Skip (balanced) or block the torrent (strict):**

- Extensions (case-insensitive): `.exe .scr .bat .cmd .com .msi .lnk .ps1 .vbs .js .jse .wsf .jar .apk .dmg .app .sh .deb .rpm`
- Since F121 also installers, scripts, shortcuts and disk images such as `.msix .appx .hta .cpl .pif .reg .vbe .wsh .msc .scf .chm .dll .appimage .run .pkg .iso .img .vhd` (the whole list is `DANGEROUS_EXTS` in `policy.rs`), with dots and spaces at the end of the name left out
- Names with signs that turn the direction around or that nobody can see (F121)
- Double extensions that hide a payload, e.g. `ep01.mkv.exe`
- Name tokens: `codec`, `k-lite`, `setup`, `install`, `crack`, `keygen`, `autorun` (match as whole path segments or obvious prefixes, not inside a show title if avoidable)
- Type mismatch with the current mode:
  - anime allows: `.mkv .mp4 .avi .webm .m4v .mov` plus subs `.srt .ass .ssa .sub .idx .mks` and small `.txt` / `.nfo`
  - manga allows: `.cbz .cbr .cb7 .pdf .epub` and images `.png .jpg .jpeg .webp .avif .gif`
- A video torrent that is only an archive (`.zip .rar .7z .iso`), or a manga torrent that is an `.exe`

**Warn (balanced) or block (strict):**

- Archives sitting next to video files
- Size heuristics (tune in a versioned policy, defaults): a titled "1080p episode" `< 50 MiB` or `> 30 GiB`; a "single chapter" `> 400 MiB`
- `remake = true` when the add came from auto-download

**Hints, not a free pass:** source `trusted = true` may soften a size warning in balanced. It MUST NOT allow an executable.

If metadata-only fails: balanced pauses and asks; strict does not start the payload.

## Magic bytes (type check)

Do not invent exotic formats. Check the start of the file:

| Kind | Signature |
|---|---|
| Matroska / WebM | `1A 45 DF A3` at offset 0 |
| MP4-family | `ftyp` at offset 4 |
| ZIP / CBZ / EPUB | `50 4B 03 04` (EPUB MUST also have a `mimetype` entry) |
| RAR / CBR | `52 61 72 21` |
| 7z / CB7 | `37 7A BC AF 27 1C` |
| AVI | `RIFF`, and `AVI ` at offset 8 |
| PDF | `%PDF` |
| Something to run | `MZ`, ELF, Mach-O, `#!`, a Windows shortcut, an installer (OLE), a cabinet: always a failure, with the reason `program` |

`.cbz`, `.cbr` and `.cb7` may be any of the three kinds of archive. A mismatch (`episode.mkv` that is a PDF) stays in quarantine with decision `fail` / reason `type_mismatch`. Do not rewrite file contents. Do not "clean" a video.

## OS scanners (do not invent APIs)

**Windows (MVP).** Try Microsoft Defender:

```
MpCmdRun.exe -Scan -ScanType 3 -File "<path>"
```

Resolve the binary from `%ProgramData%\Microsoft\Windows Defender\Platform\<latest>\` or `%ProgramFiles%\Windows Defender`. Official `-Scan` exit codes: `0` (clean or remediated), `2` (not remediated, user action, or error). Microsoft documents this tool as elevated; if the scan cannot run, decision is `scan_unavailable`, never a silent pass. Do not prompt for admin on every episode. If the file vanishes into Defender's own quarantine, treat as `fail`. AMSI is not the MVP default (see EXTENSIONS.md).

**macOS (MVP).** Set `com.apple.quarantine` on files Enten writes so Gatekeeper / XProtect apply if something is executed. This is not a general MKV content scanner. Say so in the UI copy.

**Linux and macOS (F121).** When ClamAV is installed: `clamdscan`, and `clamscan` when the daemon does not answer. Do not bundle ClamAV. Only tried with a stand-in.

**Android / iOS (MVP).** No file-AV API is specified. Rely on the allowlist, magic bytes, never execute, never auto-open non-media. Play Protect scans apps, not videos. Settings MUST state this limit.

## UI

Settings → Safety: Strict / Balanced / Off, plus "scan when available". Downloads rows show badges: `Safety: N files skipped`, `Archive, not downloaded`, `Waiting for scan`, `Scan passed`, `Blocked`, `Scan unavailable`. File lists show deselected names and reasons.

## Rust sketch

```rust
pub fn evaluate(meta: &TorrentMetadata, mode: Mode, level: SafetyLevel, flags: TrustFlags) -> SafetyReport;
pub async fn scan_file(path: &Path, os: Os) -> ScanResult;
pub fn magic_kind(head: &[u8]) -> Option<MediaKind>;
```

## v1.15 additions (F121, D-64)

**Built on 31 Dec 2026. The contract is [`safety-more.md`](safety-more.md), and it wins over the paragraph below.**

The nine malware additions and the streaming checks are specified in `polished-features.md` §2.22 (F121) and D-64: magic bytes vs extension, archive listing, longer blocklist with RTL / trailing-dot tricks, no OS default handler, file list with type badges before download, Mark-of-the-Web, antivirus pass on by default when a scanner is present (all desktops), local hash list + report flag, password-protected archive warning. Watching while it downloads (F120) only starts after checks 1–2 pass on the first pieces, and with `player.streamSafety` `strict` after the antivirus has looked at them. The file stays in quarantine while it plays, and the whole Safety Check still decides whether it goes to the Library (`player.md` §3).
