# Light novels in the reader (F127, F153)

> **Contract for step 3 of Milestone 10, approved by Yassett on 31 Dec 2026, and built.** It adds to [`reader.md`](reader.md), which counts for everything that is not said here. It wins over F127 and F153 in `polished-features.md` where they differ (§9). What is in the code is in [`../STATUS.md`](../STATUS.md).

## 1. What it reads

| Kind | In Enten's reader |
|---|---|
| `epub` with text, version 2 or 3 | Yes, as a novel |
| `epub` that is only pictures (many Japanese manga) | Yes, in the reader for pages, in the order of the book |
| `epub` with copy protection | No. Enten says so. Protection is never removed |
| `pdf`, `cbr`, `cb7`, `mobi`, `azw3`, `txt` | No. As before, *Read* opens what the Library knows in the program of `reader.external` |

- Fonts that a book only scrambles are no protection. Enten does not use them, so such a book opens.
- Nothing is unpacked to the disk, and the file is never changed.
- **While it downloads** a novel is not read. There is more in it than pages, so it waits for the whole Safety Check (D-64).

## 2. Which series it belongs to

A novel and its manga often have the same name on AniList: *The Apothecary Diaries* is 99026 as a novel and 99022 as a manga. Today the more popular one wins.

- An EPUB with text goes to the entry that is a novel, everything else to one that is not. When there is only the other kind, the file is not sure and waits in *Files that need a series*, with it as the first suggestion.
- What the user picked always wins. A pick for a novel and one for the manga of the same name are remembered apart.
- What is filed already stays where it is.
- **It counts in volumes**, or in chapters when the file says so, as any other book. Progress, *Continue*, history, statistics, lists and *Next* need nothing new.

## 3. The page

The same route, `#/Read/:fileId`, with the same bars, rail, keys and way back. Laid out as the novel reader of RC-19: one column of text, at most 38 em wide, with 1.8 between the lines, the title of the chapter in the heading font.

The bars, the tools and the panels take the colours of the page, so nothing black lies over paper.

**The bar at the top:** back, series, volume and chapter, the text size *S / M / L*, *Paper / Sepia / Night*, the bookmark, the heart, full screen. **At the bottom:** how far the volume is, a scrubber with the chapters marked on it, and the time left in the chapter.

**Panels:**

- *Contents*: the chapters of the book, the one you are in, and the bookmarks.
- *Volumes*: what *Chapters* is for a manga.
- *Text*: scroll or pages, font, space between lines, width.

**Scroll or pages:** scroll at first, one chapter after another without a break. *Pages* shows one column, or two when both fit, and turns like a book, from left to right. The wheel turns one page, and every file of the book begins on a new one.

**Pictures** of the book stand where they belong. A click makes one as large as the window.

**After the end** comes the card of what is next, as for a manga. *N* with a volume missing in between shows it over the text. The place stays, so looking what comes next never counts as having read this one.

**Notes and links:** a note opens in a small card beside its number. A link inside the book goes there, and *Back to where you were* returns. A link to the internet is only text.

**Furigana** and vertical dots are shown. Vertical writing is not: such a book is read in lines.

### Keys

Those of `reader.md`, except:

| Key | |
|---|---|
| J, Space / K, Shift + Space | A screen forward / back |
| N / P | Next / previous volume |
| [ / ] | Previous / next chapter of the book |
| + / − | Larger / smaller text |
| B | Bookmark here, or take it away |
| W | Scroll or pages |

`A` goes on by itself, as in `reader.md` §9. The number is the same as for a webtoon, but a novel moves that far in ten seconds and not in one: 8 % is about 14 lines a minute. `D` does nothing.

## 4. How far you are

- **Counted in letters**, not in pages, so it does not change with the size of the text or the window.
- **The place** is the paragraph at the top of the screen. The book opens again there, also with another font or on another screen. With pages it is the first paragraph that begins on the page, so opening and closing never walks back.
- **Read** when the end of the text is on the screen, or from `reader.readAt`. The colophon, the adverts and the notes at the back do not have to be read: the end is that of the last chapter in the contents.
- **Time left** is for the chapter and learned as for manga, in letters a minute, apart from the other two.

## 5. Bookmarks

- `B` or the button keeps the paragraph at the top, with its first words. As many as one likes. With one on the screen, `B` takes it away.
- They are listed in *Contents*, open with a click, and are removed with *Undo*.
- They belong to the volume, not to the file: another copy of the same volume has them too, at the same part of the text.
- Only for novels. Bookmarks for manga pages are F50, and notes are not part of this.

## 6. Safety

**The book never brings its own page into Enten.** Rust reads the text and gives the window a plain list: paragraphs, headings, italics, bold, furigana, lists, tables, pictures, notes. The window draws that with its own parts.

- So scripts, styles, fonts, forms, frames, videos and SVG of the book are never loaded, and nothing in it can reach the internet. The content rules of the window (CSP) stay as they are.
- Lost with that is the look the publisher gave the book. Kept is what carries meaning: centred text, breaks between scenes, small capitals, indents of letters and poems.
- **Limits**, counted while it is read: 32 MB for a chapter, 5 000 files, 200 MB of text, 64 MB and 100 megapixels for a picture. A name that leads out of the book is ignored.
- The Safety Check, *Hide 18+*, the lock and *Secure screen* work as in `reader.md` §4. While Enten is locked, neither text nor pictures are given.

## 7. Commands, tables and settings

`reader_start`, `reader_stop`, `reader_set` and `enten:read` stay as they are. `ReaderSession` gains `text: NovelBook | null`; with it, `pages` is empty.

| Command | Args | Result |
|---|---|---|
| `reader_part` | `{ session: string; part: number }` | `NovelBlock[]`, the text of one file of the book. `reader_closed`, `reader_broken` |
| `reader_place` | `{ session: string; part: number; block: number; seen: boolean }` | `Progress \| null`. `seen`: the end of the last chapter is on the screen |
| `reader_marks` | `{ unitId: number }` | `NovelMark[]`. While that volume is open, a bookmark that was put into another copy is looked for by its words |
| `reader_mark` | `{ session: string; part: number; block: number; on: boolean }` | `NovelMark[]` |

```ts
type Spot = { part: number; block: number };                         // a paragraph: which file of the book, and which block in it
type NovelBook = {
  parts: { letters: number }[];                                      // in the order of the book
  contents: (Spot & { title: string; depth: number; from: number })[]; // from: letters before it
  end: Spot;                                                         // of the last chapter
  letters: number;                                                   // up to the end
  at: Spot;                                                          // where it was left
};
type NovelMark = Spot & { id: number; words: string; at: number };   // at: when, in ms

type NovelBlock = { letters: number } & (                            // without spaces; a note has none
  | { kind: "text"; spans: NovelSpan[]; align?: "center" | "right"; indent: number; flush: boolean }
  | { kind: "head"; spans: NovelSpan[]; level: number }
  | { kind: "item"; spans: NovelSpan[]; depth: number; mark: string | null }
  | { kind: "table"; rows: { head: boolean; spans: NovelSpan[] }[][] }
  | { kind: "picture"; picture: number; alt: string; width: number | null; height: number | null }
  | { kind: "break"; mark: string }                                  // "": only room
  | { kind: "note"; spans: NovelSpan[] });                           // only shown in its card
type NovelSpan = {
  text: string;                                                      // may have line breaks; what is not so is left out
  italic?; bold?; caps?; dots?; strike?; sup?; sub?: true;
  ruby?: string;
  to?: Spot;                                                         // a link inside the book
  note?: Spot & { count: number };                                   // the number of a note, and how many blocks it has
  picture?: number;                                                  // a small one between the letters
};
```

The picture with a number is at `address` + that number, as the pages of a manga are. `ReaderSession.found.from` can also be `"book"`: an EPUB of pictures says which way it is read.

New errors: `reader_protected` (copy protection) and `reader_text` (no text in it).

**Migration 0043:** the table `novel_places` (file, part, block) and the table `novel_marks` (unit, part, block, first words, when). `progress` keeps the fraction as before.

| Key | Values | Default |
|---|---|---|
| `reader.novel.size` | `s`, `m`, `l`: 16, 18, 21 px | `m` |
| `reader.novel.theme` | `paper`, `sepia`, `night` | `paper` |
| `reader.novel.flow` | `scroll`, `pages` | `scroll` |
| `reader.novel.font` | `serif`, `sans` | `sans` |
| `reader.novel.spacing` | `close`, `normal`, `wide` | `normal` |
| `reader.novel.width` | `narrow`, `normal`, `wide` | `normal` |

The first two are in the schema already. *Paper* follows the colours of the app, as in RC-19. All six are in Settings → Reader too.

**New crates:** none is built that was not before. `ego-tree` is named in `Cargo.toml` now, because the text is read from the tree of `scraper`, which has always used it.

## 8. How it is checked

- **Tests in Rust:** books made in the test, EPUB 2 and 3; the order of the parts; contents from both kinds of list; a broken paragraph; a script, a style, a frame and a remote picture that must not come through; protection; an archive that lies about its size; a book of pictures; a novel and a manga with the same name; the place after the text size changed; migration 0043 on a database with rows.
- **In the real app**, hidden and with its own data: scroll and pages, closed in the middle and opened again with another size, a note, a link and back, bookmarks, the lock, the next volume, in English and Spanish.
- **Measured:** how long a volume of 500 000 letters takes to open, and the memory while scrolling through it.
- The texts are made up, or old enough to be free.

**Checked 31 Dec 2026** on Windows, in a hidden copy of the app with its own data and made-up books: all of the list above. Not checked with real eyes on a screen: how fast *by itself* feels, and full screen.

| Measured, in a build for testing | |
|---|---|
| 514 000 letters in 30 files: from the press to the first text | 0.8 to 1.2 s |
| The same text in one file | 1.4 s |
| Scrolling through all of it | the memory stays the same, with about 80 paragraphs in the window |
| Scrolling back up, 219 steps | nothing jumps |

**Never tried:** a real light novel, which is where odd files turn up, macOS and Linux, and a screen reader.

## 9. Where it differs from what was written before

| Before | Here | Why |
|---|---|---|
| F127: shown in a sandboxed frame with scripts off | Drawn by Enten from a cleaned list | Nothing of the book runs or loads at all, and the keys, the theme, the place and the screen reader work like everywhere else |
| F127: a new kind of unit, `novel` | Volumes and chapters | AniList counts novels in volumes. A new kind would touch every list and every statistic for nothing |
| RC-19: the title, the time left and the percentage in one bar at the top | Two bars, as in the reader for manga | One reader, not two |
| RC-19: scroll only | Scroll, or pages | F127 asks for both |
| F127: free sizes and margins | Three steps each | As in RC-19. Finer presets are F148 |

**Not in it:** PDF (F122), dictionaries and Japanese reading help, reading aloud, searching in the book, notes, vertical writing.
