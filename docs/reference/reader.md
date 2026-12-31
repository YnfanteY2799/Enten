# The built-in reader (F8)

> **Contract for Milestone 10, approved by Yassett on 31 Dec 2026.** M10 comes before M09 (D-100). All three steps of §8 are built. Light novels have a contract of their own: [`novel.md`](novel.md). Where this file differs from `build/10-reader.md`, this one wins. What is in the code is in [`../STATUS.md`](../STATUS.md).

## 1. What it reads

| Kind | In Enten's reader |
|---|---|
| `cbz`, `zip` | Yes |
| A folder of images that the Library knows as a chapter or volume | Yes |
| `epub` | Yes: with text as a novel ([`novel.md`](novel.md)), with only pictures as pages. Not with copy protection |
| `cbr`, `cb7`, `pdf` | No. *Read* opens them in the program of `reader.external`, as today, and asks for one when none is picked |

- **Pages:** `jpg`, `png`, `webp`, `avif` and `gif`. What a page is comes from its first bytes, not from its name. Everything else in an archive is left alone, and an SVG is never a page.
- **Order:** by folder, then by name, with numbers read as numbers: 1, 2, 10, 11.
- **Nothing is unpacked to the disk.** Each page is read out of the archive when it is asked for. The file is never changed.
- **A page that is broken** or missing shows a card with its number and *Try again*. The others go on.
- **With a password:** Enten says so and does not open it (D-64).
- **Only books of the Library,** and those of a download that still arrives (§9). Any other comic on the computer is not part of M10.

## 2. The page

**Route:** `#/Read/:fileId`, and `?page=` to begin at one. A download that still arrives: `#/Read/Arriving/:torrentId/:index`, without `index` its first book. Laid out as the reader of RC-19: the collapsed rail at the side without writing `settings.sidebar`, the pages on a dark ground, a bar at the top, and panels at the right.

**The bar at the top:** back, series and chapter, *Paged* or *Webtoon*, *Auto / Single / Double*, the heart of the series, full screen. **At the bottom:** the page, how many there are, and a scrubber with small pictures. It runs from right to left when the pages do. Both go away after 2 s without a movement, and come back with the mouse, a tap in the middle or any focus.

**Panels**, only the ones that work:

- *Reading mode*: direction, first page alone, fit, space between pages and width (webtoon), background.
- *Chapters*: every chapter or volume that is here, how far each one is, and which ones are missing. When this one is here more than once, whose copy is read (§9).

**Different from the prototype on purpose:** no *Image tools* (F49) and no *Bookmarks* (F50) until they are built. On a narrow window the bar at the bottom does not cover the page.

### Paged

- One page, or two side by side. *Auto* shows two when both fit at a readable size. A wide page is always alone.
- **First page alone:** on at first, so that the pages that belong together meet. Remembered for the series.
- **Fit:** the whole page, its width, its real size, or smart (a wide page by its width). `Ctrl` + wheel and pinch zoom, a double click goes in and out, and a page that is larger than the window is dragged.
- **Edges:** a click at the left or the right turns the page, the middle shows the bars. It can be switched off.

### Webtoon

- One long strip. The space between pages is none, small or large; the width goes from 40 to 100 % of the window.
- The page you are on is the one in the middle of the window.
- The size of every page is known before it is drawn, so the strip does not jump.

### Which one it begins with

The first that says something counts:

1. what the user picked for this series;
2. `Manga` in `ComicInfo.xml`;
3. the country on AniList: Japan is paged from right to left, Korea and China are webtoon;
4. the pages: when most are more than twice as high as wide, it is webtoon;
5. `reader.direction`; with `auto`, paged from right to left.

### Keys

| Key | |
|---|---|
| ← → | Turn the page, the way it looks on the screen |
| J, Space, Page Down / K, Shift + Space, Page Up | Forward / back, whatever the direction. A page that is larger than the window is scrolled first |
| ↑ ↓ | A little up or down |
| Home, End | First and last page |
| N / P | Next / previous chapter. With one missing in between, N shows the card at the end first. In a webtoon it lies over the pages. The place stays, so this never counts as read |
| D | One or two pages |
| W | Paged or webtoon |
| A | It goes on by itself, or stops (§9) |
| F, Esc | Full screen; Esc closes a panel first, then the card over a webtoon, then full screen, then the reader |
| ? | The list of keys |

A screen reader hears the page after it was turned. With reduced motion nothing slides.

## 3. How far you are

- **Saved** 500 ms after the page changed, and at once when the reader closes, Enten locks or another chapter opens. It opens again at that page. In a webtoon also at that height, until Enten is closed.
- **Read** when the last page is on the screen, or from `reader.readAt` (95 %) of the pages. A chapter that was read before and is opened again begins at the first page and stays read.
- **A key that is held** stops at the end of the chapter.
- **After the last volume** come the chapters that are in none yet.
- **A file with several chapters** counts as today: finishing it marks all of them, as with a video that has two episodes.
- **At the end** a card shows the next one that is here, and goes on with the next page turn. When one is missing in between, the card says which one and offers *Find it*. It never passes over a missing chapter without saying so.
- **Duplicates:** when a chapter is here twice, the copy that the Library uses is the one that is read, unless the user picked a group for the series (§9).
- History, *Continue*, statistics, the play queue and *Up next* follow from the same code as for episodes. The history says `reader`.

## 4. Safety, lock and speed

- **Before it opens:** the Safety Check of the file type, *Hide 18+* and the lock, as in `reader_open`.
- **The pictures** come over a scheme of Enten's own, `enten-page`, as covers do: no web address and no open port. A page is only given for a book that is open, and never while Enten is locked. The answer is always sent as the kind of picture its bytes say, with `no-store`.
- **Limits**, counted while it is read, because an archive can lie about its size: 64 MB for a page, 10 000 pages for a book, 100 megapixels for a picture. A page over them is a broken page.
- **Lock:** the pages are hidden and taken out of the window. After the unlock it is the same page.
- **Secure screen** covers the reader as it covers everything else.
- **Speed:** three pages ahead and one behind are ready, in a webtoon two windows. A page that is ready shows in under 50 ms. Decoded pictures stay under 300 MB: those far away are let go.
- **The file is not held.** It can be moved or deleted while it is read. The page then says that the file is gone.

## 5. Which program opens a chapter

- `reader.builtin`, on at first: *Read* opens Enten's reader. Off: the program of `reader.external`, as today.
- *Open in YACReader* (or whichever is picked) stays in the menu of a chapter and in the reader itself.
- A program that was picked before is kept, but it is no longer what *Read* opens. Settings → Reader says so, with the switch.

## 6. Commands

`reader_open` keeps meaning the user's own program (D-96). The two rows for M10 in `ipc.md`, `reader_open` and `reader_list_pages`, were never built and are replaced by these:

| Command | Args | Result |
|---|---|---|
| `reader_start` | `{ fileId: number; exact?: boolean } \| { torrentId: number; index?: number }` | `ReaderSession`. Closes the one that was open, unless this one does not open. `exact`: this copy, whoever else's is usually read. Errors: `not_found`, `file_missing`, `file_unsafe`, `invalid_args` (no book), `reader_kind` (not one Enten reads), `reader_password`, `reader_empty` (no pages), `reader_broken`, `reader_protected` and `reader_text` (novel.md). `torrentId` answers when the first page can be shown, which may take long; `reader_stop`, another start or the lock end the wait with `cancelled`. Its own errors: `stream_off`, `download_gone`, `download_failed`, `file_threat`, `scan_missing`, `reader_not_yet` (it holds more than pages and notes, so it waits for the whole check) |
| `reader_at` | `{ session: string; page: number }` | `Progress \| null`: the last page that is on the screen, from 0. `null` for a file without a chapter. It also writes while Enten is locked, and then answers `null`. `reader_closed` when that session is over |
| `reader_stop` | `{ session: string \| null }` | `null`. Without a session: whatever is open or still waited for |
| `reader_set` | `{ seriesId: number; mode?; direction?; firstAlone?; group?; scrollSpeed?; turnSeconds? }` | `ReaderLook`. Only what is given changes. `null` in a field goes back to what Enten finds out, or to the setting |

```ts
type ReaderSession = {
  session: string;                 // a new one each time
  address: string;                 // the picture of a page is at this address + its number, from 0
  file: { id: number | null; name: string };                      // null: it still arrives
  series: { id: number; title: string; favorite: boolean } | null;
  unit: { id: number | null; kind: "chapter" | "volume"; number: number; to: number | null; title: string | null } | null;
  pages: { width: number | null; height: number | null; broken: boolean }[];
  at: number;                      // where to begin
  look: ReaderLook;                // what the user picked
  found: { mode: "paged" | "webtoon"; direction: "rtl" | "ltr"; from: "comicinfo" | "country" | "pages" | "book" | "setting" };
  previous: ReaderNext | null;
  next: ReaderNext | null;
  copies: { fileId: number; group: string | null; name: string }[]; // of this chapter; empty when there is only one
  arriving: ReaderArriving | null;
  text: NovelBook | null;          // a light novel (novel.md §7), and then pages is empty
};
type ReaderLook = {
  mode: "paged" | "webtoon" | null; direction: "rtl" | "ltr" | null; firstAlone: boolean | null;
  group: string | null;            // whose copy is read
  scrollSpeed: number | null;      // 1–40, percent of the height of the window in a second
  turnSeconds: number | null;      // 3–120
};
type ReaderNext = {
  fileId: number | null; index: number | null;                    // without a file: that place in the same download
  number: number; to: number | null; kind: "chapter" | "volume"; title: string | null; missing: number[];
};
type ReaderArriving = {
  torrentId: number; index: number;
  stage: "arriving" | "paused" | "checking";                      // checking: all of it is here, and the Safety Check looks at it
  fraction: number; parts: [number, number][];                    // what is here, from 0 to 1
  bps: number; peers: number;
};
```

**Event `enten:read`,** only for a download: `{ waits: "start" | "check"; fraction; bps; peers }` twice a second until it opens, `{ session; arriving: ReaderArriving }` every second, `{ session; filed: ReaderSession }` when it is a file of the Library and the same pages go on, and `{ session; failed: string }` right before it closes for that reason.

Rust works out the fraction and whether it is read, so `progress_set` does not change.

## 7. Database and settings

**Migration 0041:**

```sql
ALTER TABLE series_prefs ADD COLUMN reader_mode TEXT CHECK (reader_mode IS NULL OR reader_mode IN ('paged','webtoon'));
ALTER TABLE series_prefs ADD COLUMN reader_direction TEXT CHECK (reader_direction IS NULL OR reader_direction IN ('rtl','ltr'));
ALTER TABLE series_prefs ADD COLUMN reader_first_alone INTEGER CHECK (reader_first_alone IS NULL OR reader_first_alone IN (0, 1));
```

**Migration 0042** (step 2): `series_prefs.reader_group` (text), `reader_scroll_speed` (1–40), `reader_turn_seconds` (3–120), and the table `arriving_pages`: how far a book was read while it still arrived. It goes with the download.

`progress.page` and `progress.pages` are there since 0001.

| Key | Values | Default |
|---|---|---|
| `reader.builtin` | on, off | on |
| `reader.readAt` | 50–100 | 95 |
| `reader.fit` | `page`, `width`, `original`, `smart` | `smart` |
| `reader.gap` | `none`, `small`, `large` | `none` |
| `reader.stripWidth` | 40–100 | 60 |
| `reader.background` | `black`, `ink`, `paper`, `white`, `theme` | `black` |
| `reader.edges` | on, off | on |
| `reader.readWhileDownloading` | on, off | on |
| `reader.autoScrollSpeed` | 1–40, percent of the height of the window in a second | 8 |
| `reader.autoTurnSeconds` | 3–120 | 15 |
| `reader.timeEstimate` | on, off | on |

`reader.direction`, `reader.spreads` and `reader.external` are in `settings.schema.json` already.

**New crate:** `imagesize` (MIT, all Rust), which reads the size of a picture from its first bytes.

## 8. The steps

1. **The reader:** everything above.
2. **Then:** the time that is left, learned on this computer (`reader.timeEstimate`, F153); auto-scroll and pages that turn by themselves (F125); which group's copy of a chapter is read (F126); reading while it downloads (F120), for CBZ and folders and with the gate of D-64. How each works is in §9.
3. **Last, with a contract of its own:** light novels (EPUB, F127), in [`novel.md`](novel.md).

**Not in M10:** PDF, CBR and CB7. The docs name both pdf.js and pdfium for PDF, and that is decided with F122. Image tools (F49), bookmarks (F50), incognito (M13), trackers (M11) and Android (M12).

## 9. Step 2

### Reading while it downloads (F120)

- **From where:** *Read* in the menu and in the details of a download, for every book of a pack too, and *Readable now* on a download as soon as the start of its first book is here. The list of the pages, at the end of an archive, is fetched first when it is opened, which takes a moment more. A paused download goes on when it is read.
- **What:** CBZ, ZIP and folders of images. The others wait until they are filed.
- **When it begins:** the list of its pages and the start of the first page are here, it is what its name says, and the antivirus has looked at what arrived. `player.streamSafety` `balanced` leaves that last one out. At the strict safety level, no antivirus means it does not begin. An archive with anything but pages and notes in it waits for the whole check. Meanwhile the page says what it waits for.
- **How:** the torrent fetches what is read first: the page on the screen, then the ones after it. There is no web address and no open port.
- **A page that is not here yet** has its place and a spinner, and comes by itself. Jumping works anywhere: that part then comes first.
- **The chip at the top** says how much is here, or that the download is paused. A click lets it go on.
- **When all of it is here** the Safety Check looks at the whole file as always. The file moves to the Library while one reads, and the same page stays on the screen. From then on it is a chapter. If the check refuses it, it closes and the page says so.
- **Where it was left** is kept until then, and becomes the progress of the chapter. Removing the download forgets it.
- **Next and previous** also find the other books of the same download, before they are filed.

### By itself (F125)

- `A`, or the button at the bottom: a webtoon moves, and pages turn after some seconds. The speed is in *Reading mode*, for the series, and in Settings → Reader for all of them.
- A click on the page, the wheel or any key stops it. So do the end of the chapter, the lock and a window that is not seen. It waits while a panel is open and while a page is not here yet.
- It never opens the next chapter. The screen does not go to sleep as long as it runs.
- It also runs with reduced motion, because somebody starts it. Pages then change without sliding.

### Whose copy (F126)

- When a chapter is here more than once, the panel *Chapters* lists the copies with their groups. The one that is picked is read, and its group is the one for the whole series: next and previous take that group's copy wherever there is one. Where there is none, it is the Library's.
- *Read* on one file, in the list of files of a chapter, opens that file, whoever's it is.
- Nothing is deleted. For that there is *Duplicates*.

### Time left (F153)

- *About 6 min left* beside the page number, for the rest of the chapter. It says nothing until it saw ten turns.
- It learns from the time between two turns, for pages and for webtoons apart. Leafing through, being away and jumping do not count, nor does what turns by itself.
- Only two numbers are kept, on this computer (`localStorage`, `enten.pace`). They are in no backup, and switching it off forgets them.

## 10. How it is checked

- **Tests in Rust:** the order of pages; a CBZ made in the test with 5 PNGs; a folder; an archive that lies about its size; one with a password; names that lead out of the archive; a picture that is something else; which mode it begins with; next, previous and what is missing; the page and *read* after closing; migrations 0041 and 0042 on a database with rows. For step 2: a CBZ and a folder read from a slow client on the same computer, filed while they are read, left before and after, refused, and a pack.
- **In the real app**, beside the user's, with its own data and on the second monitor: paged, two pages and webtoon, closed in the middle and opened again, the lock in the middle, the file moved while it is read, on to the next chapter, and the sidebar as it was afterwards.
- **Measured:** how long a page that is ready takes to show, and the memory with a volume of 200 pages.
- **Pictures** in tests are made up, never pages of a real manga.
