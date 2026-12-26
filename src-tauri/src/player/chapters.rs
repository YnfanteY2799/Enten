//! Where the ending of an episode starts, when a Matroska file has chapters with names. Any other file has no answer.

use std::fs::File;
use std::io::{self, BufReader, Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::LazyLock;

use regex::Regex;

const SEGMENT: u32 = 0x1853_8067;
const SEEK_HEAD: u32 = 0x114D_9B74;
const SEEK: u32 = 0x4DBB;
const SEEK_ID: u32 = 0x53AB;
const SEEK_POSITION: u32 = 0x53AC;
const CHAPTERS: u32 = 0x1043_A770;
const EDITION: u32 = 0x45B9;
const ATOM: u32 = 0xB6;
const ATOM_START: u32 = 0x91;
const ATOM_DISPLAY: u32 = 0x80;
const ATOM_NAME: u32 = 0x85;
const CLUSTER: u32 = 0x1F43_B675;

/// No list of chapters is bigger, so a broken file cannot ask for all the memory.
const MOST_BYTES: u64 = 1 << 20;
/// Parts of the file looked at before its chapters.
const MOST_PARTS: usize = 64;

static ENDING: LazyLock<Option<Regex>> = LazyLock::new(|| {
    Regex::new(r"(?i)^\W*(ed\s?\d*|ending|end(ing)? (credits|theme|song)|(closing )?credits|closing|エンディング)\b").ok()
});

/// Seconds from the start.
pub(super) fn ending_of(path: &Path) -> Option<f64> {
    let mut file = BufReader::new(File::open(path).ok()?);
    let chapters = read(&mut file).ok()??;
    let named = ENDING.as_ref()?;
    chapters
        .into_iter()
        .filter(|(_, name)| named.is_match(name))
        .map(|(start, _)| start)
        .reduce(f64::max)
}

type Chapter = (f64, String);

fn read(file: &mut (impl Read + Seek)) -> io::Result<Option<Vec<Chapter>>> {
    let (id, size) = head(file)?;
    // The header of the file, then the segment that holds everything.
    if id != 0x1A45_DFA3 {
        return Ok(None);
    }
    skip(file, size)?;
    let (id, _) = head(file)?;
    if id != SEGMENT {
        return Ok(None);
    }
    let base = file.stream_position()?;
    for _ in 0..MOST_PARTS {
        let (id, size) = head(file)?;
        match id {
            CHAPTERS => return Ok(Some(list(&body(file, size)?))),
            SEEK_HEAD => {
                let index = body(file, size)?;
                let Some(at) = place(&index) else { continue };
                let here = file.stream_position()?;
                file.seek(SeekFrom::Start(base.saturating_add(at)))?;
                let (id, size) = head(file)?;
                if id == CHAPTERS {
                    return Ok(Some(list(&body(file, size)?)));
                }
                file.seek(SeekFrom::Start(here))?;
            }
            // From here on it is video.
            CLUSTER => return Ok(None),
            _ => skip(file, size)?,
        }
    }
    Ok(None)
}

fn body(file: &mut impl Read, size: u64) -> io::Result<Vec<u8>> {
    if size > MOST_BYTES {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut bytes = Vec::new();
    file.take(size).read_to_end(&mut bytes)?;
    Ok(bytes)
}

fn skip(file: &mut impl Seek, size: u64) -> io::Result<()> {
    let size = i64::try_from(size).map_err(|_| io::ErrorKind::InvalidData)?;
    file.seek(SeekFrom::Current(size)).map(|_| ())
}

/// What an element is and how long it is.
fn head(file: &mut impl Read) -> io::Result<(u32, u64)> {
    let id = number(file, 4, true)?;
    let size = number(file, 8, false)?;
    Ok((
        u32::try_from(id).map_err(|_| io::ErrorKind::InvalidData)?,
        size,
    ))
}

/// A number that says itself how many bytes it has: the zeros in front of its first one.
fn number(file: &mut impl Read, most: u32, keep_mark: bool) -> io::Result<u64> {
    let mut byte = [0u8];
    file.read_exact(&mut byte)?;
    let zeros = byte[0].leading_zeros();
    if zeros >= most {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let first = u64::from(byte[0]);
    let mut value = if keep_mark {
        first
    } else {
        first & ((1 << (7 - zeros)) - 1)
    };
    for _ in 0..zeros {
        file.read_exact(&mut byte)?;
        value = value << 8 | u64::from(byte[0]);
    }
    Ok(value)
}

/// The elements inside one. It stops at the first that does not fit.
fn parts(mut bytes: &[u8]) -> Vec<(u32, &[u8])> {
    let mut parts = Vec::new();
    while let Ok((id, size)) = head(&mut bytes) {
        let Some((part, rest)) = usize::try_from(size)
            .ok()
            .and_then(|size| bytes.split_at_checked(size))
        else {
            break;
        };
        parts.push((id, part));
        bytes = rest;
    }
    parts
}

fn whole(bytes: &[u8]) -> u64 {
    bytes
        .iter()
        .take(8)
        .fold(0, |value, byte| value << 8 | u64::from(*byte))
}

fn child(bytes: &[u8], wanted: u32) -> Option<&[u8]> {
    parts(bytes)
        .into_iter()
        .find(|(id, _)| *id == wanted)
        .map(|(_, part)| part)
}

/// Where the index says the chapters are, from the start of the segment.
fn place(index: &[u8]) -> Option<u64> {
    parts(index)
        .into_iter()
        .filter(|(id, _)| *id == SEEK)
        .find(|(_, seek)| child(seek, SEEK_ID).map(whole) == Some(u64::from(CHAPTERS)))
        .and_then(|(_, seek)| child(seek, SEEK_POSITION).map(whole))
}

fn list(chapters: &[u8]) -> Vec<Chapter> {
    let mut found = Vec::new();
    for (id, edition) in parts(chapters) {
        if id != EDITION {
            continue;
        }
        for (id, atom) in parts(edition) {
            let name = child(atom, ATOM_DISPLAY).and_then(|shown| child(shown, ATOM_NAME));
            if let (ATOM, Some(start), Some(name)) = (id, child(atom, ATOM_START), name) {
                found.push((
                    whole(start) as f64 / 1e9,
                    String::from_utf8_lossy(name).into_owned(),
                ));
            }
        }
    }
    found
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;

    fn element(id: u32, body: &[u8]) -> Vec<u8> {
        let mut bytes: Vec<u8> = id
            .to_be_bytes()
            .into_iter()
            .skip_while(|byte| *byte == 0)
            .collect();
        // Eight bytes long, as muxers write what they fill in later.
        bytes.extend((1u64 << 56 | body.len() as u64).to_be_bytes());
        bytes.extend(body);
        bytes
    }

    /// A Matroska file with nothing but chapters.
    pub fn matroska(chapters: &[(f64, &str)], indexed: bool) -> Vec<u8> {
        let atoms: Vec<u8> = chapters
            .iter()
            .flat_map(|(start, name)| {
                let start = ((start * 1e9) as u64).to_be_bytes();
                let shown = element(ATOM_DISPLAY, &element(ATOM_NAME, name.as_bytes()));
                element(ATOM, &[element(ATOM_START, &start), shown].concat())
            })
            .collect();
        let chapters = element(CHAPTERS, &element(EDITION, &atoms));
        let mut file = element(0x1A45_DFA3, &[]);
        let inside = if indexed {
            let index = |at: u64| {
                let id = element(SEEK_ID, &CHAPTERS.to_be_bytes());
                let at = element(SEEK_POSITION, &at.to_be_bytes());
                element(SEEK_HEAD, &element(SEEK, &[id, at].concat()))
            };
            let cluster = element(CLUSTER, &[7; 40]);
            let at = index(0).len() + cluster.len();
            [index(at as u64), cluster, chapters].concat()
        } else {
            [element(0x1549_A966, &[1; 9]), chapters].concat()
        };
        file.extend(element(SEGMENT, &inside));
        file
    }

    fn ending(bytes: &[u8]) -> Option<f64> {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.mkv");
        std::fs::write(&path, bytes).unwrap();
        ending_of(&path)
    }

    #[test]
    fn the_ending_is_found_before_and_behind_the_video() {
        let names = [
            (0.0, "Prologue"),
            (90.0, "OP"),
            (1310.5, "ED"),
            (1400.0, "Preview"),
        ];
        assert_eq!(ending(&matroska(&names, false)), Some(1310.5));
        assert_eq!(ending(&matroska(&names, true)), Some(1310.5));
    }

    #[test]
    fn only_a_name_that_says_so_is_an_ending() {
        for name in [
            "Ending",
            "ED2",
            "End Credits",
            "- Credits -",
            "エンディング",
        ] {
            assert_eq!(
                ending(&matroska(&[(9.0, name)], false)),
                Some(9.0),
                "{name}"
            );
        }
        for name in [
            "Edward",
            "Part B",
            "Chapter 05",
            "The end of an era",
            "Endless",
        ] {
            assert_eq!(ending(&matroska(&[(9.0, name)], false)), None, "{name}");
        }
    }

    #[test]
    fn a_broken_file_has_no_answer() {
        let whole = matroska(&[(9.0, "Ending")], true);
        for length in 0..whole.len() - 1 {
            let _ = ending(&whole[..length]);
        }
        assert_eq!(ending(b"not a video"), None);
        assert_eq!(ending(&[]), None);
    }
}
