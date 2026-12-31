//! The pages of a chapter or a volume: a CBZ, or a folder of images (`docs/reference/reader.md` §1). Nothing is unpacked to the disk, and no
//! file is held open: each page is read when it is asked for.

use std::cmp::Ordering;
use std::fs::File;
use std::io::{BufReader, ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use zip::ZipArchive;
use zip::result::ZipError;

use crate::error::IpcError;
use crate::library::{is_page, manga_of};
use crate::series::pictures::kind_of;

/// Counted as it comes out: what an archive says about its size can be a lie.
const MOST_BYTES: u64 = 64 * 1024 * 1024;
const MOST_PAGES: usize = 10_000;
const MOST_PIXELS: u64 = 100_000_000;
const MOST_INFO: u64 = 1024 * 1024;
/// How much of a picture is read to learn its size. A photo can have a small one of itself before it.
const HEADS: [u64; 2] = [16 * 1024, 1024 * 1024];

type Archive = ZipArchive<BufReader<File>>;

/// Why a book does not open, or a page does not come.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Trouble {
    /// The file is not there, or it is another one now.
    Gone,
    /// Not a kind that Enten reads.
    Kind,
    Password,
    /// No pages in it.
    Empty,
    Broken,
}

impl From<Trouble> for IpcError {
    fn from(trouble: Trouble) -> Self {
        match trouble {
            Trouble::Gone => IpcError::new("file_missing", "the file is not where it was"),
            Trouble::Kind => IpcError::new("reader_kind", "Enten does not read this kind of file"),
            Trouble::Password => IpcError::new("reader_password", "the file has a password"),
            Trouble::Empty => IpcError::new("reader_empty", "there are no pages in it"),
            Trouble::Broken => IpcError::new("reader_broken", "the file cannot be read"),
        }
    }
}

impl From<std::io::Error> for Trouble {
    fn from(e: std::io::Error) -> Self {
        match e.kind() {
            ErrorKind::NotFound | ErrorKind::PermissionDenied => Trouble::Gone,
            _ => Trouble::Broken,
        }
    }
}

impl From<ZipError> for Trouble {
    fn from(e: ZipError) -> Self {
        match e {
            ZipError::Io(e) => e.into(),
            ZipError::InvalidPassword
            | ZipError::UnsupportedArchive(ZipError::PASSWORD_REQUIRED) => Trouble::Password,
            _ => Trouble::Broken,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
enum Place {
    /// Which file of the archive.
    Inside(usize),
    File(PathBuf),
}

#[derive(Debug, Clone, PartialEq)]
pub struct Page {
    place: Place,
    /// `None`: the picture does not say.
    pub size: Option<(u32, u32)>,
    pub broken: bool,
}

#[derive(Debug)]
pub struct Book {
    /// The archive, with its length and date. `None` for a folder.
    archive: Option<(PathBuf, u64, Option<SystemTime>)>,
    pub pages: Vec<Page>,
    /// `Manga` in its `ComicInfo.xml`.
    pub manga: Option<String>,
}

impl Book {
    /// `path` is the archive, or one page of a folder: that is how the library knows a chapter that is a folder.
    pub fn open(path: &Path) -> Result<Self, Trouble> {
        let name = path.to_string_lossy();
        let ext = path.extension().unwrap_or_default().to_ascii_lowercase();
        let book = if is_page(&name) {
            Self::of_folder(path.parent().ok_or(Trouble::Gone)?)?
        } else if ext == "cbz" || ext == "zip" {
            Self::of_archive(path)?
        } else {
            return Err(Trouble::Kind);
        };
        match book.pages.len() {
            0 => Err(Trouble::Empty),
            1..=MOST_PAGES => Ok(book),
            _ => Err(Trouble::Broken),
        }
    }

    fn of_folder(folder: &Path) -> Result<Self, Trouble> {
        let mut found: Vec<(Vec<String>, String, PathBuf)> = std::fs::read_dir(folder)?
            .flatten()
            .filter_map(|entry| {
                let name = entry.file_name().to_string_lossy().into_owned();
                let is_file = entry.metadata().is_ok_and(|meta| meta.is_file());
                (is_file && is_shown(&name)).then(|| (Vec::new(), name, entry.path()))
            })
            .take(MOST_PAGES + 1)
            .collect();
        in_order(&mut found);
        let pages = found.into_iter().map(|(.., path)| {
            let (size, broken) = look(|most| Ok(some_of(File::open(&path)?, most)?));
            Page {
                place: Place::File(path),
                size,
                broken,
            }
        });
        let pages = pages.collect();
        let info = File::open(folder.join("ComicInfo.xml")).ok();
        let info = info.and_then(|file| some_of(file, MOST_INFO).ok());
        Ok(Self {
            archive: None,
            pages,
            manga: info.as_deref().and_then(manga_of),
        })
    }

    fn of_archive(path: &Path) -> Result<Self, Trouble> {
        let file = File::open(path)?;
        let stamp = stamp(&file)?;
        let mut archive = ZipArchive::new(BufReader::new(file))?;
        let mut found = Vec::new();
        let mut info: Option<(usize, usize)> = None;
        for at in 0..archive.len() {
            let Some(Ok(name)) = archive.name_for_index(at) else {
                continue;
            };
            let mut parts: Vec<String> = name.split(['/', '\\']).map(String::from).collect();
            let Some(own) = parts.pop() else { continue };
            if own.eq_ignore_ascii_case("ComicInfo.xml") {
                // The one that lies highest speaks for the whole file.
                if info.is_none_or(|(deep, _)| parts.len() < deep) {
                    info = Some((parts.len(), at));
                }
            } else if is_shown(&own) && !parts.iter().any(|part| is_junk(part)) {
                found.push((parts, own, at));
            }
        }
        if found.len() > MOST_PAGES {
            return Err(Trouble::Broken);
        }
        in_order(&mut found);
        let mut pages = Vec::with_capacity(found.len());
        for (.., at) in found {
            let mut locked = false;
            let (size, broken) = look(|most| {
                let head = inside(&mut archive, at, most);
                locked |= head == Err(Trouble::Password);
                head
            });
            if locked {
                return Err(Trouble::Password);
            }
            pages.push(Page {
                place: Place::Inside(at),
                size,
                broken,
            });
        }
        let info = info.and_then(|(_, at)| inside(&mut archive, at, MOST_INFO).ok());
        Ok(Self {
            archive: Some((path.to_path_buf(), stamp.0, stamp.1)),
            pages,
            manga: info.as_deref().and_then(manga_of),
        })
    }

    /// The picture of a page, and what its first bytes say it is.
    pub fn read(&self, page: usize) -> Result<(Vec<u8>, &'static str), Trouble> {
        let page = self.pages.get(page).ok_or(Trouble::Gone)?;
        if page.broken {
            return Err(Trouble::Broken);
        }
        let bytes = match (&page.place, &self.archive) {
            (Place::File(path), _) => some_of(File::open(path)?, MOST_BYTES + 1)?,
            (Place::Inside(at), Some((path, bytes, date))) => {
                let file = File::open(path)?;
                // Another file has its name now, and other pages in these places.
                if stamp(&file)? != (*bytes, *date) {
                    return Err(Trouble::Gone);
                }
                let mut archive = ZipArchive::new(BufReader::new(file))?;
                inside(&mut archive, *at, MOST_BYTES + 1)?
            }
            (Place::Inside(_), None) => return Err(Trouble::Gone),
        };
        if bytes.len() as u64 > MOST_BYTES {
            return Err(Trouble::Broken);
        }
        let kind = picture(&bytes).ok_or(Trouble::Broken)?;
        Ok((bytes, kind))
    }
}

fn stamp(file: &File) -> std::io::Result<(u64, Option<SystemTime>)> {
    let meta = file.metadata()?;
    Ok((meta.len(), meta.modified().ok()))
}

/// The first bytes, at most this many.
fn some_of(from: impl Read, most: u64) -> std::io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    from.take(most).read_to_end(&mut bytes)?;
    Ok(bytes)
}

fn inside(archive: &mut Archive, at: usize, most: u64) -> Result<Vec<u8>, Trouble> {
    Ok(some_of(archive.by_index(at)?, most)?)
}

/// Hidden, or what a Mac puts beside each file. `.` and `..` only say where a file is.
fn is_junk(name: &str) -> bool {
    let hidden = name.starts_with('.') && !matches!(name, "." | "..");
    hidden || name.eq_ignore_ascii_case("__MACOSX")
}

fn is_shown(name: &str) -> bool {
    is_page(name) && !is_junk(name)
}

/// The kinds of pictures a page can be, by its first bytes.
fn picture(bytes: &[u8]) -> Option<&'static str> {
    if let Some(kind) = kind_of(bytes) {
        return Some(kind);
    }
    let brand = bytes.get(4..12)?;
    matches!(brand, b"ftypavif" | b"ftypavis").then_some("image/avif")
}

/// How large a page is, and whether it is no picture at all.
fn look(mut head: impl FnMut(u64) -> Result<Vec<u8>, Trouble>) -> (Option<(u32, u32)>, bool) {
    for most in HEADS {
        let Ok(bytes) = head(most) else {
            return (None, true);
        };
        if picture(&bytes).is_none() {
            return (None, true);
        }
        if let Ok(size) = imagesize::blob_size(&bytes) {
            let (width, height) = (size.width as u64, size.height as u64);
            let fits = width > 0 && height > 0 && width.saturating_mul(height) <= MOST_PIXELS;
            return match (u32::try_from(width), u32::try_from(height)) {
                (Ok(width), Ok(height)) if fits => (Some((width, height)), false),
                _ => (None, true),
            };
        }
        if (bytes.len() as u64) < most {
            break;
        }
    }
    (None, false)
}

/// By folder, then by name.
fn in_order<T>(found: &mut [(Vec<String>, String, T)]) {
    found.sort_by(|one, other| {
        let folders = one.0.iter().zip(&other.0);
        folders
            .map(|(one, other)| natural(one, other))
            .find(|order| order.is_ne())
            .unwrap_or_else(|| one.0.len().cmp(&other.0.len()))
            .then_with(|| {
                // `page` comes before `page-1`, whatever the ending.
                let stem = |name: &str| name.rsplit_once('.').map_or(0, |(stem, _)| stem.len());
                natural(&one.1[..stem(&one.1)], &other.1[..stem(&other.1)])
            })
            .then_with(|| natural(&one.1, &other.1))
    });
}

/// The way people count: 1, 2, 10. Capital letters make no difference unless nothing else does.
fn natural(one: &str, other: &str) -> Ordering {
    let (mut a, mut b) = (one, other);
    loop {
        let (Some(x), Some(y)) = (a.chars().next(), b.chars().next()) else {
            return a.len().cmp(&b.len()).then_with(|| one.cmp(other));
        };
        if x.is_ascii_digit() && y.is_ascii_digit() {
            let (m, n) = (number(&mut a), number(&mut b));
            let order = m.len().cmp(&n.len()).then_with(|| m.cmp(n));
            if order.is_ne() {
                return order;
            }
        } else {
            let order = x.to_lowercase().cmp(y.to_lowercase());
            if order.is_ne() {
                return order;
            }
            (a, b) = (&a[x.len_utf8()..], &b[y.len_utf8()..]);
        }
    }
}

/// Takes the digits off the front, without the zeros they begin with.
fn number<'a>(text: &mut &'a str) -> &'a str {
    let end = text
        .find(|c: char| !c.is_ascii_digit())
        .unwrap_or(text.len());
    let (digits, rest) = text.split_at(end);
    *text = rest;
    digits.trim_start_matches('0')
}

#[cfg(test)]
pub(super) mod tests {
    use std::io::Write;

    use super::*;

    /// The start of a PNG of this size, which is all that is looked at.
    pub fn png(width: u32, height: u32) -> Vec<u8> {
        let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
        bytes.extend(width.to_be_bytes());
        bytes.extend(height.to_be_bytes());
        bytes.extend([8, 6, 0, 0, 0, 0, 0, 0, 0]);
        bytes
    }

    pub fn cbz(path: &Path, files: &[(&str, Vec<u8>)]) {
        let mut zip = zip::ZipWriter::new(File::create(path).unwrap());
        for (name, bytes) in files {
            let options = zip::write::SimpleFileOptions::default();
            zip.start_file(*name, options).unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap();
    }

    fn widths(book: &Book) -> Vec<u32> {
        let sizes = book.pages.iter().map(|page| page.size.unwrap_or((0, 0)));
        sizes.map(|(width, _)| width).collect()
    }

    #[test]
    fn pages_are_counted_the_way_people_count() {
        let mut names: Vec<(Vec<String>, String, ())> = [
            "ch 10/1.jpg",
            "page11.jpg",
            "Page2.jpg",
            "ch 2/10.jpg",
            "page1.jpg",
            "page10.jpg",
            "ch 2/9.jpg",
            "page-1.jpg",
            "page.png",
            "page002b.jpg",
        ]
        .iter()
        .map(|name| {
            let mut parts: Vec<String> = name.split('/').map(String::from).collect();
            let own = parts.pop().unwrap();
            (parts, own, ())
        })
        .collect();
        in_order(&mut names);
        let names: Vec<&str> = names.iter().map(|(_, name, ())| name.as_str()).collect();
        assert_eq!(
            names,
            [
                "page.png",
                "page-1.jpg",
                "page1.jpg",
                "Page2.jpg",
                "page002b.jpg",
                "page10.jpg",
                "page11.jpg",
                "9.jpg",
                "10.jpg",
                "1.jpg"
            ]
        );
    }

    #[test]
    fn a_cbz_gives_its_pages_and_nothing_else() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.cbz");
        let info = b"<ComicInfo><Manga>YesAndRightToLeft</Manga></ComicInfo>".to_vec();
        cbz(
            &path,
            &[
                ("10.png", png(10, 20)),
                ("2.png", png(2, 20)),
                ("../../1.png", png(1, 20)),
                ("__MACOSX/._2.png", png(9, 9)),
                ("ComicInfo.xml", info),
                ("setup.exe", b"MZ".to_vec()),
                ("11.jpg", b"<svg onload='x'/>".to_vec()),
                ("12.png", png(50_000, 50_000)),
            ],
        );
        let book = Book::open(&path).unwrap();
        // One that says it lies outside is only a name here: nothing is ever written.
        let broken: Vec<bool> = book.pages.iter().map(|page| page.broken).collect();
        assert_eq!(widths(&book), [2, 10, 0, 0, 1]);
        assert_eq!(broken, [false, false, true, true, false]);
        assert_eq!(book.manga.as_deref(), Some("YesAndRightToLeft"));
        assert_eq!(book.read(0).unwrap(), (png(2, 20), "image/png"));
        assert_eq!(book.read(2), Err(Trouble::Broken));
        assert_eq!(book.read(5), Err(Trouble::Gone));
        // It is not held: it can go away, or become another file.
        cbz(&path, &[("1.png", png(7, 7))]);
        assert_eq!(book.read(0), Err(Trouble::Gone));
        std::fs::remove_file(&path).unwrap();
        assert_eq!(book.read(0), Err(Trouble::Gone));
    }

    #[test]
    fn a_folder_is_a_book_too() {
        let dir = tempfile::tempdir().unwrap();
        for (name, width) in [("1.png", 1), ("2.png", 2), ("10.png", 10)] {
            std::fs::write(dir.path().join(name), png(width, 5)).unwrap();
        }
        std::fs::write(dir.path().join("notes.txt"), "x").unwrap();
        let book = Book::open(&dir.path().join("10.png")).unwrap();
        assert_eq!(widths(&book), [1, 2, 10]);
        assert_eq!(book.read(2).unwrap().0, png(10, 5));
    }

    #[test]
    fn what_cannot_be_read_says_why() {
        let dir = tempfile::tempdir().unwrap();
        let at = |name: &str| dir.path().join(name);
        cbz(&at("empty.cbz"), &[("readme.txt", b"x".to_vec())]);
        std::fs::write(at("broken.cbz"), b"PK\x03\x04 no").unwrap();
        // The flag that says a file is encrypted, in both places where a zip has it.
        cbz(&at("locked.cbz"), &[("1.png", png(1, 1))]);
        let mut bytes = std::fs::read(at("locked.cbz")).unwrap();
        bytes[6] |= 1;
        let central = bytes.windows(4).position(|w| w == b"PK\x01\x02").unwrap();
        bytes[central + 8] |= 1;
        std::fs::write(at("locked.cbz"), bytes).unwrap();
        for (name, trouble) in [
            ("empty.cbz", Trouble::Empty),
            ("broken.cbz", Trouble::Broken),
            ("locked.cbz", Trouble::Password),
            ("gone.cbz", Trouble::Gone),
            ("other.cbr", Trouble::Kind),
        ] {
            assert_eq!(Book::open(&at(name)).unwrap_err(), trouble, "{name}");
        }
    }

    #[test]
    fn a_page_that_is_larger_than_it_should_be_does_not_come() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.cbz");
        let mut bomb = png(10, 10);
        bomb.resize(MOST_BYTES as usize + 1, 0);
        cbz(&path, &[("1.png", bomb)]);
        // It lies about its size: the archive says 10 bytes.
        let mut bytes = std::fs::read(&path).unwrap();
        let central = bytes.windows(4).position(|w| w == b"PK\x01\x02").unwrap();
        bytes[central + 24..central + 28].copy_from_slice(&10u32.to_le_bytes());
        std::fs::write(&path, bytes).unwrap();
        let book = Book::open(&path).unwrap();
        assert_eq!(book.read(0), Err(Trouble::Broken));
    }
}
