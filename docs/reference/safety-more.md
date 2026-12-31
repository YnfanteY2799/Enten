# Stronger safety checks (F121, D-64)

> **Contract, approved by Yassett and built on 31 Dec 2026 (D-101).** What came out differently is in §9, and what was checked in §8. It adds to [`safety.md`](safety.md), which counts for everything that is not said here. It wins over F121 in `polished-features.md` and over D-64 (b) to (f) where they differ (§9).

**Why now:** with M09 Enten downloads by itself, and nobody looks at the files before they are in the Library.

## 1. The nine points, and what is there today

| F121 | Before | Here |
|---|---|---|
| First bytes against the ending | Video, ZIP, EPUB, RAR and PDF. AVI, CB7 and pictures are not compared | §2 |
| A look inside archives | Only while a CBZ is read before it is whole. A finished one passes with anything in it | §3 |
| More endings, and names that trick the eye | 19 endings. The other endings are kept out too, because only video, subtitles and books get in | §2 |
| Never the computer's own program | Kept, with one way the user picks (§9) | – |
| The list of files with their kinds before the download | Built in Search and in Downloads | – |
| The Windows mark "came from the internet" | Not there | §4 |
| Antivirus by itself where there is one | Windows | §5 |
| Remembering what failed | Only a log | §6 |
| Archives with a password | Not noticed. They go to the Library and do not open | §3 |

## 2. Names and first bytes

- **Always kept out, at every level:** a file that begins like a program or a shortcut, whatever its name says. Before, that was only a Windows program. New: programs of Linux and macOS, scripts that begin with `#!`, Windows shortcuts, installers (`.msi`) and cabinets.
- **Also compared:** AVI, CB7 and pictures. A picture may be any kind of picture, because many groups name them wrong. One that is no picture at all is only a broken page, as today, and holds nothing back.
- **Comic archives by what they are:** a `.cbr` that is really a ZIP, or the other way round, is common and does no harm. It used to be held back. Now it passes, and gets the look of §3 if it is a ZIP.
- **More endings of programs:** among others `.msix .appx .hta .cpl .pif .reg .vbe .wsh .msc .scf .chm .appimage .run .pkg .iso .img .vhd`. They stayed out before as well. New is that the message says *a program*, and that §3 knows them.
- **Names that trick the eye:** signs that turn the direction of the letters around, so that `gpj.exe` looks like `exe.jpg`, and signs nobody can see. Such a file is kept out, and Strict refuses the download. Arabic, Hebrew and Persian names and emoji do not need these signs and are not touched.
- **Names Windows cannot keep:** with a colon, `Re:Made-up - 01.mkv` becomes an empty file called `Re`, and the episode is hidden behind it (tried on 31 Dec 2026). On Windows such a file is kept out before the download, and the message says why. The same goes for `< > " | ? *`, which Windows refuses. It is no danger, so in Strict the rest of the release still comes.
- **Nothing left:** when every file of a release is kept out, it cannot be added, and the dialog says so.

## 3. Inside archives

- **Which:** ZIP, CBZ and EPUB, when a download is finished and before it goes to the Library. Only the list in the archive and the first bytes of each file are read. Nothing is unpacked to the disk.
- **Held back:** a program, a script or a shortcut in it, by its name or by its first bytes, and an archive inside the archive.
- **Not held back:** notes, web links and pages that groups add as adverts. In an EPUB also scripts, which the format allows. Enten never runs any of them. Nor is `Thumbs.db`, which Windows leaves beside pictures and which begins like an installer. A name that ends in `.com` is mostly the address of a group: such a file is only held back when its first bytes are a program.
- **With a password:** held back, and the message says so. Neither Enten nor the antivirus can look into it, and the reader could not open it.
- **CBR and CB7** cannot be looked into: there is no reader for them that Enten may use and ship. Balanced lets them pass and says *Could not look inside* in the details. Strict holds them back. The same goes for a ZIP that is broken or packed in a way Enten does not read.
- **An archive that lies** about its size or has more than 20 000 files is held back. So is one where two files share the same bytes.
- **With the level *Off*** only a program in it is held back.

## 4. The mark of Windows

- Every finished download gets the mark that a browser would give it. If someone later opens such a file, or a program that was in it, Windows knows that it came from the internet and warns.
- It says *internet* and nothing else: not from where, and not that it was Enten.
- It is set in quarantine, before the check, and again after a copy to another drive. The date of the file stays the same, because the Library uses it.
- Files the user brings along are not marked. Nor is what is in the Library already.
- Only drives with NTFS keep it. On others nothing happens and nothing is said.
- Enten's own player and reader do not care about it. **What it costs:** Windows can ask before other programs open the file, and newer versions of Windows show no preview of it in the Explorer.
- Settings → Safety: *Mark downloads as from the internet*, on.

## 5. The antivirus

- **Windows:** as today. Another antivirus than Defender watches the files by itself.
- **Linux and macOS:** when ClamAV is installed, Enten asks it: first `clamdscan`, then `clamscan`. macOS keeps its own mark as well.
- **Without one,** Settings → Safety says that there is none, instead of only leaving it out. As before, Strict then lets nothing into the Library.
- **What it does not see:** `clamscan` takes files up to 2 GB. It passes over a larger one without a word. `clamdscan` goes by the settings of the computer.

## 6. What Enten remembers

- **A download that failed** because of a program, a trick or the antivirus is remembered with the hash of its torrent. Adding it again, by hand or by itself, says *This one was held back before* and why. By itself it is never fetched. By hand it can be, except in Strict. A file that came straight from a host is remembered by its link.
- **The file** is remembered with its SHA-256 and its size. Another torrent with the same file is then held back too, also when no antivirus is there. A new file is only hashed when a remembered one has exactly its size, so normally this costs nothing. The antivirus looks at the whole folder, so in a download of several files only the download is remembered.
- **What failed for another reason** is not remembered: a broken file, a password, a file that is gone.
- ***This file is bad*** in the menu of a download and of a file in Series: for something that is not what it says. It goes to the recycle bin and is remembered, with *Undo*: nothing happens until the message with it is gone. A download is offered it once it is finished. Of one with several files only the download is remembered, because nobody knows which file is meant.
- All of it stays on this computer. There is no server and nothing is sent.
- Settings → Safety shows how many there are, with a list where each one can be taken out. *Remember what failed* can be switched off; then nothing is compared and nothing new is added, and *This file is bad* is not offered.
- *Check again* does not get past the list. Take it off there first.

## 7. What the user sees

- **A download that is held back** says which file and why, in words. The rest of the download stays with it in quarantine, as before.
- *Check again* and *Remove* are beside it. There is no button to let it through anyway.
- In the details, *Checked* says what was looked at: the first bytes, inside the archive, the antivirus.
- The messages are in English and Spanish.

## 8. For the build

```sql
-- 0047
CREATE TABLE safety_known (
  id          INTEGER PRIMARY KEY,
  infohash    TEXT UNIQUE,          -- of a torrent
  sha256      TEXT UNIQUE,          -- of a file
  size_bytes  INTEGER,
  name        TEXT NOT NULL,
  reason      TEXT NOT NULL,        -- the code of safety/, or 'user'
  at          INTEGER NOT NULL,
  CHECK ((infohash IS NULL) <> (sha256 IS NULL)),
  CHECK (sha256 IS NULL OR size_bytes IS NOT NULL)
);
CREATE INDEX idx_safety_known_size ON safety_known(size_bytes) WHERE sha256 IS NOT NULL;
```

| Command | Args | Returns |
|---|---|---|
| `safety_known_list` | – | What is remembered, newest first |
| `safety_known_remove` | `{ ids: number[] }` | null |
| `safety_mark_bad` | `{ torrentId: number } \| { directId: number } \| { fileId: number }` | null |
| `safety_scan` | `{ torrentId: number } \| { directId: number }` | Of a torrent the report. A direct download is checked in the background: null |
| `safety_scanner` | – | `{ name: string \| null }`: the antivirus that would be asked |

Settings: `safety.markOfTheWeb` and `safety.hashList`, both on. `SafetyReport` gets the new reasons and `heldBefore`. No new crates. A held row has `safety: <reason>`, or `safety: <reason>: <file>`, with the file in an archive behind it (`Vol 1.cbz/setup.exe`).

**In the code:** `src-tauri/src/safety/` has `policy.rs` (names), `scan.rs` (first bytes, Defender), `inside.rs` (archives), `clam.rs`, `known.rs` (what is remembered) and `mark.rs`. `scan_files` in `mod.rs` puts them in order.

**Checked** (31 Dec 2026, Windows)

- Tests with files made in the test: each kind of program under a wrong name, a comic archive with a program in it, one with a password, one in another, one that lies about its size, an EPUB with a script, a `.cbr` that is a ZIP, names with signs nobody can see, the same bad file in two torrents, a direct download checked again, and the mark with the date before and after.
- A stand-in program for ClamAV.
- In a hidden copy of the app with its own data, against a second client on the same computer: a comic with a program in it was held back, the same file in another download too, a sound one passed Defender and arrived in the library with the mark and its date, one with a password was held back, and a `.cbr` came through as *Could not look inside*. *Check again*, the list in Settings, the warning before a download, the refusal in Strict and *This file is bad* with its Undo.
- **How long** the look takes: 200 volumes of 200 pages in 0.8 to 1.4 seconds, in a build that is not optimized.

**Not checked:** Defender with something it really finds (that needs EICAR, the harmless file made for such tests, and shows a notice of a threat on the screen), the real ClamAV, macOS and Linux, and a real swarm.

## 9. Differences from the older docs

| Older | Here | Why |
|---|---|---|
| D-64 (c): never the computer's own program | Stays possible for PDF, CBR and CB7, when the user picks *what this computer uses* (D-96) | The user chose it, and the first bytes are checked before |
| D-64 (f): warn about a password | Held back | Nobody can look inside, and it would not open |
| F121: a list of file hashes | Also of torrents | Only that can stop a download before it begins |
| F121: `safety_hashes` | `safety_known` | One table for both |

**Not in here:** lists of bad torrents from the internet (`safety.blocklistUrls`), a look into PDF files, and letting one through by hand.
