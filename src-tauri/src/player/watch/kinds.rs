//! Which files the built-in player opens (`docs/reference/player.md` §3): video files on the computer, and nothing that
//! leads somewhere else, such as a playlist.

use std::fs::File;
use std::io::Read;
use std::path::Path;

use crate::engine::arriving::Begins;

pub const KINDS: [&str; 17] = [
    "mkv", "mp4", "m4v", "mov", "webm", "avi", "m2ts", "mts", "ts", "wmv", "flv", "mpg", "mpeg",
    "vob", "ogv", "ogm", "3gp",
];

/// Enough for a few packets of a transport stream.
const HEAD: u64 = 2048;

pub fn is_video_name(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| KINDS.contains(&extension.to_ascii_lowercase().as_str()))
}

/// Whether the file starts like a video. A playlist with the name of a video would make mpv open what it lists.
pub(super) fn is_video(path: &Path) -> std::io::Result<bool> {
    let mut head = Vec::new();
    File::open(path)?.take(HEAD).read_to_end(&mut head)?;
    Ok(starts_like_video(&head))
}

/// The same, and whether it can begin before all of it is here (F120).
pub(super) fn begins_with(path: &Path) -> std::io::Result<Begins> {
    let mut head = Vec::new();
    File::open(path)?.take(HEAD).read_to_end(&mut head)?;
    Ok(if !starts_like_video(&head) {
        Begins::Wrong
    } else if head.get(4..8) == Some(b"ftyp") && !head.windows(4).any(|four| four == b"moov") {
        Begins::NeedsItsEnd
    } else {
        Begins::Plays
    })
}

fn starts_like_video(head: &[u8]) -> bool {
    let atom = head.get(4..8).unwrap_or_default();
    head.starts_with(&[0x1A, 0x45, 0xDF, 0xA3])
        || [&b"ftyp"[..], b"moov", b"mdat", b"free", b"wide", b"skip"].contains(&atom)
        || (head.starts_with(b"RIFF") && head.get(8..11) == Some(b"AVI"))
        || head.starts_with(&[0x30, 0x26, 0xB2, 0x75])
        || head.starts_with(b"FLV\x01")
        || head.starts_with(b"OggS")
        || head.starts_with(&[0, 0, 1, 0xBA])
        || head.starts_with(&[0, 0, 1, 0xB3])
        || is_transport_stream(head)
}

/// Every packet starts with the same byte. A recording can begin in the middle of one.
fn is_transport_stream(head: &[u8]) -> bool {
    [188, 192, 204].into_iter().any(|step| {
        (0..step).any(|from| (0..5).all(|packet| head.get(from + packet * step) == Some(&0x47)))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn packets(step: usize, from: usize) -> Vec<u8> {
        let mut bytes = vec![0; from + step * 6];
        for packet in 0..6 {
            bytes[from + packet * step] = 0x47;
        }
        bytes
    }

    #[test]
    fn a_video_is_known_by_how_it_starts() {
        for head in [
            &[0x1A, 0x45, 0xDF, 0xA3, 1][..],
            b"\0\0\0\x20ftypisom",
            b"RIFF\0\0\0\0AVI LIST",
            b"FLV\x01\x05",
            b"OggS\0",
            &[0, 0, 1, 0xBA, 0x44],
        ] {
            assert!(starts_like_video(head), "{head:?}");
        }
        assert!(starts_like_video(&packets(188, 0)));
        assert!(starts_like_video(&packets(192, 4)));
        assert!(starts_like_video(&packets(188, 71)));
    }

    #[test]
    fn what_leads_somewhere_else_is_no_video() {
        for head in [
            &b"#EXTM3U\nhttp://example.com/a.ts"[..],
            b"[playlist]\nFile1=http://example.com",
            b"# mpv EDL v0\nhttp://example.com",
            b"<?xml version=\"1.0\"?>",
            b"RIFF\0\0\0\0WAVE",
            b"GGGGGGGG",
            b"MZ",
            b"",
        ] {
            assert!(!starts_like_video(head), "{head:?}");
        }
    }

    #[test]
    fn only_the_kinds_of_the_contract() {
        for name in ["a.mkv", "B.M2TS", "c.3gp"] {
            assert!(is_video_name(Path::new(name)), "{name}");
        }
        for name in ["a.iso", "a.m3u8", "a.mpls", "a.cue", "a.exe", "mkv", "BDMV"] {
            assert!(!is_video_name(Path::new(name)), "{name}");
        }
    }
}
