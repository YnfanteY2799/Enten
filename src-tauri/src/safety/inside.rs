//! A look into a finished archive (F121): its list, and the first bytes of each file in it. Nothing is unpacked to the disk.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use zip::result::ZipError;
use zip::{CompressionMethod, ZipArchive};

use super::policy::{file_ext, is_program_name};
use super::scan::{HEAD, MediaKind, magic_kind};

/// A volume has a few hundred. More are there to choke whoever opens it.
const MOST_FILES: usize = 20_000;
/// Deflate cannot do better than 1032 to 1.
const MOST_DEFLATE: u64 = 1_032;
/// What a very small file may be off by.
const SLACK: u64 = 1_024;

const ARCHIVES: &[&str] = &[
    "zip", "cbz", "rar", "cbr", "7z", "cb7", "epub", "tar", "gz", "xz",
];

/// What a look into an archive found.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Look {
    Fine,
    /// Broken, or packed in a way Enten has no reader for.
    Unread,
    Held {
        reason: &'static str,
        /// The file in the archive that it is about.
        name: Option<String>,
    },
}

impl Look {
    fn held(reason: &'static str, name: impl Into<Option<String>>) -> Self {
        let name = name.into();
        Look::Held { reason, name }
    }
}

/// Looks into a ZIP, a CBZ or an EPUB. A program counts for more than anything else that is wrong.
pub(super) fn look(path: &Path) -> Look {
    let Ok(file) = File::open(path) else {
        return Look::Unread;
    };
    let Ok(mut archive) = ZipArchive::new(Near::new(file)) else {
        return Look::Unread;
    };
    if archive.len() > MOST_FILES {
        return Look::held("archive_lies", None);
    }
    let is_book = file_ext(&path.to_string_lossy()).as_deref() == Some("epub");
    let mut others = None;
    let mut spans = Vec::with_capacity(archive.len());
    let mut is_whole = true;
    for at in in_order(&archive) {
        match look_at(&mut archive, at, is_book) {
            Ok(One::Fine(span)) => spans.push(span),
            Ok(One::Held("archive_program", name)) => return Look::held("archive_program", name),
            Ok(One::Held(reason, name)) => {
                others.get_or_insert((reason, name));
            }
            Err(_) => is_whole = false,
        }
    }
    if let Some((reason, name)) = others {
        return Look::held(reason, name);
    }
    spans.sort_unstable();
    if spans.windows(2).any(|two| two[0].1 > two[1].0) {
        return Look::held("archive_lies", None);
    }
    if is_whole { Look::Fine } else { Look::Unread }
}

/// As they lie in the file, so that the drive reads forward.
fn in_order<R: Read + Seek>(archive: &ZipArchive<R>) -> Vec<usize> {
    let mut order: Vec<usize> = (0..archive.len()).collect();
    order.sort_by_key(|at| {
        let entry = archive.by_index_data(*at);
        entry.map_or(0, |entry| entry.header_start())
    });
    order
}

enum One {
    /// Where its bytes begin and end.
    Fine((u64, u64)),
    Held(&'static str, String),
}

fn look_at<R: Read + Seek>(
    archive: &mut ZipArchive<R>,
    at: usize,
    is_book: bool,
) -> Result<One, ZipError> {
    let entry = archive.by_index_data(at)?;
    // Only bytes that are no text make the name fail. It is still worth a look.
    let name = entry.name().map_or_else(
        |_| String::from_utf8_lossy(entry.name_raw()).into_owned(),
        |name| name.into_owned(),
    );
    if entry.is_dir() || entry.size() == 0 {
        return Ok(One::Fine((0, 0)));
    }
    let own = name.rsplit(['/', '\\']).next().unwrap_or_default();
    if is_program_in(own, is_book) {
        return Ok(One::Held("archive_program", name));
    }
    if entry.encrypted() {
        return Ok(One::Held("archive_password", name));
    }
    if lies(entry.compression(), entry.size(), entry.compressed_size()) {
        return Ok(One::Held("archive_lies", name));
    }
    let is_packed = file_ext(own).is_some_and(|ext| ARCHIVES.contains(&ext.as_str()));
    let is_thumbs = own.eq_ignore_ascii_case("Thumbs.db");
    let mut file = archive.by_index(at)?;
    let mut head = Vec::with_capacity(HEAD);
    let start = file.data_start().unwrap_or_default();
    let end = start.saturating_add(file.compressed_size());
    file.by_ref().take(HEAD as u64).read_to_end(&mut head)?;
    Ok(match magic_kind(&head) {
        // Windows leaves it beside pictures. It begins like an installer.
        Some(MediaKind::Program) if !is_thumbs => One::Held("archive_program", name),
        Some(MediaKind::Zip | MediaKind::Rar | MediaKind::SevenZip) => {
            One::Held("archive_nested", name)
        }
        _ if is_packed => One::Held("archive_nested", name),
        _ => One::Fine((start, end)),
    })
}

/// By its name. An EPUB may have scripts, which Enten never runs. What ends in `.com` is mostly the address of a group, and
/// a program with that ending is still found by its first bytes.
fn is_program_in(own: &str, is_book: bool) -> bool {
    match file_ext(own).as_deref() {
        Some("com") => false,
        Some("js") if is_book => false,
        _ => is_program_name(own),
    }
}

/// Whether the two sizes in the list cannot both be true.
fn lies(how: CompressionMethod, size: u64, packed: u64) -> bool {
    match how {
        CompressionMethod::Stored => size != packed,
        CompressionMethod::Deflated => {
            size > packed.saturating_mul(MOST_DEFLATE).saturating_add(SLACK)
                || packed > size.saturating_add(size / 100).saturating_add(SLACK)
        }
        _ => false,
    }
}

/// Reads a file in small pieces, and keeps the last one when it is asked for something near: a page of a comic is its
/// header and 16 bytes, and `BufReader` forgets what it has at every seek.
struct Near<R> {
    from: R,
    piece: Box<[u8]>,
    /// Where the piece begins, and how much of it is filled.
    begins: u64,
    filled: usize,
    at: u64,
}

impl<R> Near<R> {
    fn new(from: R) -> Self {
        Self {
            from,
            piece: vec![0; 4096].into_boxed_slice(),
            begins: 0,
            filled: 0,
            at: 0,
        }
    }
}

impl<R: Read + Seek> Read for Near<R> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let is_here = self.at >= self.begins && self.at < self.begins + self.filled as u64;
        if !is_here {
            self.from.seek(SeekFrom::Start(self.at))?;
            self.filled = 0;
            self.filled = self.from.read(&mut self.piece)?;
            self.begins = self.at;
        }
        let from = (self.at - self.begins) as usize;
        let n = buf.len().min(self.filled - from);
        buf[..n].copy_from_slice(&self.piece[from..from + n]);
        self.at += n as u64;
        Ok(n)
    }
}

impl<R: Read + Seek> Seek for Near<R> {
    fn seek(&mut self, to: SeekFrom) -> std::io::Result<u64> {
        self.at = match to {
            SeekFrom::Start(at) => at,
            SeekFrom::Current(by) => self.at.checked_add_signed(by).ok_or_else(before)?,
            SeekFrom::End(by) => {
                let end = self.from.seek(SeekFrom::End(0))?;
                end.checked_add_signed(by).ok_or_else(before)?
            }
        };
        Ok(self.at)
    }
}

fn before() -> std::io::Error {
    std::io::Error::new(std::io::ErrorKind::InvalidInput, "before the start")
}

#[cfg(test)]
mod tests {
    use std::io::{Cursor, Write};

    use zip::write::SimpleFileOptions;

    use super::*;

    const PAGE: &[u8] = b"\x89PNG\r\n\x1a\n a page of a comic";

    fn packed(files: &[(&str, &[u8])], how: CompressionMethod) -> Vec<u8> {
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (name, body) in files {
            let options = SimpleFileOptions::default().compression_method(how);
            zip.start_file(*name, options).unwrap();
            zip.write_all(body).unwrap();
        }
        zip.finish().unwrap().into_inner()
    }

    fn look_into(name: &str, bytes: &[u8]) -> Look {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(name);
        std::fs::write(&path, bytes).unwrap();
        look(&path)
    }

    fn comic(files: &[(&str, &[u8])]) -> Look {
        look_into("a.cbz", &packed(files, CompressionMethod::Deflated))
    }

    fn held(reason: &'static str, name: &str) -> Look {
        Look::held(reason, name.to_string())
    }

    #[test]
    fn a_comic_with_its_notes_and_adverts_is_fine() {
        let files: &[(&str, &[u8])] = &[
            ("Vol 1/001.png", PAGE),
            ("Vol 1/002.jpg", b"no picture at all"),
            ("ComicInfo.xml", b"<ComicInfo/>"),
            (
                "Thumbs.db",
                &[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1],
            ),
            ("more at scans.example.com", b"come and visit"),
            (
                "Website.url",
                b"[InternetShortcut]\r\nURL=https://scans.example",
            ),
            ("credits.html", b"<html></html>"),
            ("empty.exe", b""),
        ];
        assert_eq!(comic(files), Look::Fine);
        assert_eq!(
            look_into("a.cbz", &packed(files, CompressionMethod::Stored)),
            Look::Fine
        );
    }

    #[test]
    fn a_program_is_found_by_its_name_and_by_its_first_bytes() {
        for name in ["x/setup.exe", "read me.lnk", "a.png.js", "b.hta", "c.exe. "] {
            let found = comic(&[("001.png", PAGE), (name, b"anything")]);
            assert_eq!(found, held("archive_program", name), "{name}");
        }
        let starts: [&[u8]; 6] = [
            b"MZ\x90\x00",
            b"\x7FELF\x02\x01",
            b"#!/bin/sh\n",
            &[0xCF, 0xFA, 0xED, 0xFE, 7, 0],
            &[0x4C, 0, 0, 0, 1, 0x14, 2, 0, 0],
            b"MSCF\0\0",
        ];
        for start in starts {
            let found = comic(&[("001.png", PAGE), ("002.png", start)]);
            assert_eq!(found, held("archive_program", "002.png"), "{start:?}");
        }
        assert_eq!(
            comic(&[("scans.com", b"MZ\x90\x00")]),
            held("archive_program", "scans.com")
        );
    }

    #[test]
    fn an_archive_in_an_archive_is_held_and_a_program_beside_it_counts_for_more() {
        let inner = packed(&[("001.png", PAGE)], CompressionMethod::Stored);
        assert_eq!(
            comic(&[("Vol 2.cbz", &inner)]),
            held("archive_nested", "Vol 2.cbz")
        );
        assert_eq!(
            comic(&[("002.png", &inner)]),
            held("archive_nested", "002.png")
        );
        assert_eq!(
            comic(&[("a.7z", b"anything")]),
            held("archive_nested", "a.7z")
        );
        let both = comic(&[("a.zip", &inner), ("b.exe", b"MZ")]);
        assert_eq!(both, held("archive_program", "b.exe"));
    }

    #[test]
    fn a_book_may_have_scripts_but_no_programs() {
        let book: &[(&str, &[u8])] = &[
            ("mimetype", b"application/epub+zip"),
            ("OEBPS/page.js", b"let a = 1"),
            ("OEBPS/a.xhtml", b"<html/>"),
        ];
        let bytes = packed(book, CompressionMethod::Deflated);
        assert_eq!(look_into("a.epub", &bytes), Look::Fine);
        assert_eq!(
            look_into("a.cbz", &bytes),
            held("archive_program", "OEBPS/page.js")
        );
        let with = packed(&[("OEBPS/a.sh", b"rm")], CompressionMethod::Deflated);
        assert_eq!(
            look_into("a.epub", &with),
            held("archive_program", "OEBPS/a.sh")
        );
    }

    /// Changes the list of an archive of one file: `at` counts from the start of its line.
    fn listed(mut bytes: Vec<u8>, at: usize, new: &[u8]) -> Vec<u8> {
        let line = bytes.windows(4).position(|w| w == b"PK\x01\x02").unwrap();
        bytes[line + at..line + at + new.len()].copy_from_slice(new);
        bytes
    }

    #[test]
    fn a_password_is_said() {
        let mut bytes = packed(&[("001.png", PAGE)], CompressionMethod::Stored);
        bytes[6] |= 1;
        let bytes = listed(bytes, 8, &[1]);
        assert_eq!(
            look_into("a.cbz", &bytes),
            held("archive_password", "001.png")
        );
    }

    #[test]
    fn one_that_lies_about_its_size_is_held() {
        for how in [CompressionMethod::Stored, CompressionMethod::Deflated] {
            let bytes = packed(&[("001.png", PAGE)], how);
            let larger = listed(bytes, 24, &900_000_000u32.to_le_bytes());
            assert_eq!(
                look_into("a.cbz", &larger),
                held("archive_lies", "001.png"),
                "{how:?}"
            );
        }
        // Random bytes do not get smaller, so 60 KB of them cannot be a file of 10 bytes.
        let noise: Vec<u8> = (0..60_000u32)
            .map(|n| (n.wrapping_mul(2_654_435_761) >> 13) as u8)
            .collect();
        let bytes = packed(&[("001.png", &noise)], CompressionMethod::Deflated);
        let smaller = listed(bytes, 24, &10u32.to_le_bytes());
        assert_eq!(
            look_into("a.cbz", &smaller),
            held("archive_lies", "001.png")
        );
    }

    #[test]
    fn two_files_of_the_same_bytes_are_a_trick() {
        let bytes = packed(
            &[("1.png", PAGE), ("2.png", PAGE)],
            CompressionMethod::Stored,
        );
        let lines: Vec<usize> = (0..bytes.len() - 4)
            .filter(|at| bytes[*at..].starts_with(b"PK\x01\x02"))
            .collect();
        let mut both = bytes;
        let first = both[lines[0] + 42..lines[0] + 46].to_vec();
        both[lines[1] + 42..lines[1] + 46].copy_from_slice(&first);
        assert_eq!(look_into("a.cbz", &both), Look::held("archive_lies", None));
    }

    #[test]
    fn too_many_files_are_held_and_a_broken_one_is_only_not_read() {
        let names: Vec<String> = (0..=MOST_FILES).map(|n| n.to_string()).collect();
        let files: Vec<(&str, &[u8])> = names.iter().map(|n| (n.as_str(), &b""[..])).collect();
        let bytes = packed(&files, CompressionMethod::Stored);
        assert_eq!(look_into("a.cbz", &bytes), Look::held("archive_lies", None));
        assert_eq!(look_into("a.cbz", b"PK\x03\x04 no"), Look::Unread);
    }

    /// The aim is a second for 200 volumes (`docs/reference/safety-more.md` §8). Run it with `--ignored --nocapture`.
    #[test]
    #[ignore = "it measures, and writes 2 GB"]
    fn how_long_200_volumes_take() {
        let dir = tempfile::tempdir().unwrap();
        let page: Vec<u8> = PAGE.iter().copied().cycle().take(50_000).collect();
        let names: Vec<String> = (0..200).map(|n| format!("{n:03}.png")).collect();
        let files: Vec<(&str, &[u8])> = names.iter().map(|n| (n.as_str(), &page[..])).collect();
        let bytes = packed(&files, CompressionMethod::Stored);
        let volumes: Vec<_> = (0..200)
            .map(|n| dir.path().join(format!("{n}.cbz")))
            .collect();
        for volume in &volumes {
            std::fs::write(volume, &bytes).unwrap();
        }
        let begin = std::time::Instant::now();
        assert!(volumes.iter().all(|volume| look(volume) == Look::Fine));
        println!("200 volumes of 200 pages: {:?}", begin.elapsed());
    }
}
