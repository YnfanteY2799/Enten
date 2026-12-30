//! The part of two episodes that sounds the same (F42): the opening near the start, the ending near the end.
//!
//! Nothing is heard and nothing leaves the computer: libmpv writes the sound of both ends of a file, Chromaprint makes about
//! eight numbers a second of it, and the numbers of two episodes are laid over each other at every distance.

use std::path::Path;

use rusty_chromaprint::{Configuration, Fingerprinter};

use super::encode;
use crate::error::IpcError;

/// What Chromaprint works with inside, so nothing is made again.
const RATE: u32 = 11_025;
/// One number stands for this long.
const ITEM_S: f64 = 4096.0 / 3.0 / RATE as f64;
/// Each number is made of 2.6 s of sound from its beginning, and is alike as soon as about half of that is the music. So the
/// first one that is alike begins this much before the music. Measured against the sound itself, on real episodes.
const EARLY_S: f64 = 1.1;
/// And the last one ends this much before the music does.
const SHORT_S: f64 = 0.2;

/// An opening comes within the first eight minutes, and in a short episode within the first part of it.
const HEAD_S: f64 = 480.0;
const HEAD_PART: f64 = 0.4;
/// The ending, a scene after it and the preview.
const TAIL_S: f64 = 360.0;
/// Shorter episodes have nothing to compare.
const SHORTEST_S: f64 = 150.0;

/// Openings of short series are half a minute long. Longer than the last, it is more than an opening.
const LENGTHS_S: std::ops::RangeInclusive<f64> = 25.0..=160.0;
/// Of the 32 bits of a number, so many differ on average within the same music. By chance it is 16.
const ALIKE: u32 = 8;
/// So many numbers in a row are looked at together: one alone says little.
const TOGETHER: usize = 16;
/// Looked at together, what comes just before and after the music seems to belong to it. At both ends one alone has to be
/// closer than this. By chance that happens once in forty times.
const ALIKE_ALONE: u32 = 10;

/// Both ends of a file as numbers.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Prints {
    pub head: Vec<u32>,
    pub tail: Vec<u32>,
    /// Where the second begins.
    pub tail_from_s: f64,
}

/// In seconds of the episode.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) struct Span {
    pub start_s: f64,
    pub end_s: f64,
}

/// Where the same part is, in one episode and in the other.
pub(super) type Pair = (Span, Span);

pub(super) fn opening(one: &Prints, other: &Prints) -> Option<Pair> {
    shared(&one.head, &other.head, 0.0, 0.0)
}

pub(super) fn ending(one: &Prints, other: &Prints) -> Option<Pair> {
    shared(&one.tail, &other.tail, one.tail_from_s, other.tail_from_s)
}

/// The longest part both have, as long as an opening can be.
fn shared(one: &[u32], other: &[u32], one_from_s: f64, other_from_s: f64) -> Option<Pair> {
    let (first, second, length) = longest(one, other)?;
    let length_s = length as f64 * ITEM_S;
    if !LENGTHS_S.contains(&length_s) {
        return None;
    }
    let span = |from_s: f64, at: usize| {
        let begins_s = from_s + at as f64 * ITEM_S;
        Span {
            // At the very beginning of the file there is nothing before it.
            start_s: if at == 0 {
                begins_s
            } else {
                begins_s + EARLY_S
            },
            end_s: begins_s + length_s + SHORT_S,
        }
    };
    Some((span(one_from_s, first), span(other_from_s, second)))
}

/// Where it begins in each, and how many numbers it has.
fn longest(one: &[u32], other: &[u32]) -> Option<(usize, usize, usize)> {
    let mut best = None;
    let mut most = 0;
    for late in 0..one.len() + other.len() {
        // `one` begins later, or `other` does.
        let first = late.saturating_sub(other.len());
        let second = other.len().saturating_sub(late);
        let (a, b) = (&one[first.min(one.len())..], &other[second..]);
        if a.len().min(b.len()) <= most {
            continue;
        }
        if let Some((at, length)) = run(a, b)
            && length > most
        {
            most = length;
            best = Some((first + at, second + at, length));
        }
    }
    best
}

/// The longest stretch in which two rows of numbers are alike.
fn run(one: &[u32], other: &[u32]) -> Option<(usize, usize)> {
    let apart: Vec<u32> = one
        .iter()
        .zip(other)
        .map(|(a, b)| (a ^ b).count_ones())
        .collect();
    let limit = ALIKE * TOGETHER as u32;
    let mut best: Option<(usize, usize)> = None;
    let mut since = None;
    let mut sum: u32 = apart.iter().take(TOGETHER).sum();
    for at in 0..=apart.len().checked_sub(TOGETHER)? {
        if at > 0 {
            sum = sum - apart[at - 1] + apart[at + TOGETHER - 1];
        }
        if sum <= limit {
            let from = *since.get_or_insert(at);
            let length = at + TOGETHER - from;
            if best.is_none_or(|(_, most)| length > most) {
                best = Some((from, length));
            }
        } else {
            since = None;
        }
    }
    let (from, length) = best?;
    let inside = &apart[from..from + length];
    let first = inside.iter().position(|one| *one <= ALIKE_ALONE)?;
    let last = inside.iter().rposition(|one| *one <= ALIKE_ALONE)?;
    Some((from + first, last + 1 - first))
}

/// The numbers of a piece of sound: one channel, [`RATE`] times a second.
fn prints_of(sound: &[i16]) -> Vec<u32> {
    let config = Configuration::preset_test2();
    let mut printer = Fingerprinter::new(&config);
    if printer.start(RATE, 1).is_err() {
        return Vec::new();
    }
    printer.consume(sound);
    printer.finish();
    printer.fingerprint().to_vec()
}

/// Reads both ends of a file. `None`: it is too short to have an opening.
pub(super) async fn read(
    library: &Path,
    video: &Path,
    duration_s: f64,
    scratch: &Path,
) -> Result<Option<Prints>, IpcError> {
    if duration_s < SHORTEST_S {
        return Ok(None);
    }
    let head_s = HEAD_S.min(duration_s * HEAD_PART);
    let tail_from_s = duration_s - TAIL_S.min(duration_s * HEAD_PART);
    let head = part(library, video, 0.0, head_s, scratch).await?;
    let tail = part(library, video, tail_from_s, duration_s, scratch).await?;
    Ok(Some(Prints {
        head,
        tail,
        tail_from_s,
    }))
}

async fn part(
    library: &Path,
    video: &Path,
    from_s: f64,
    to_s: f64,
    scratch: &Path,
) -> Result<Vec<u32>, IpcError> {
    let written = encode::sound(library, video, from_s, to_s, RATE, scratch).await;
    let bytes = tokio::fs::read(scratch).await;
    let _ = tokio::fs::remove_file(scratch).await;
    written?;
    let bytes = bytes.map_err(|e| IpcError::new("player_failed", e.to_string()))?;
    tokio::task::spawn_blocking(move || {
        let sound: Vec<i16> = bytes
            .as_chunks()
            .0
            .iter()
            .map(|two| i16::from_le_bytes(*two))
            .collect();
        prints_of(&sound)
    })
    .await
    .map_err(|e| IpcError::new("internal", e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Numbers without any order, always the same ones.
    fn noise(seed: u64, count: usize) -> Vec<u32> {
        (1..=count as u64)
            .map(|at| {
                let mixed = (seed << 32 | at).wrapping_mul(0x9E37_79B9_7F4A_7C15);
                let mixed = (mixed ^ (mixed >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
                ((mixed ^ (mixed >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB) >> 32) as u32
            })
            .collect()
    }

    fn items(seconds: f64) -> usize {
        (seconds / ITEM_S) as usize
    }

    /// The same music, coded once more: a few of the bits are others.
    fn again(music: &[u32], seed: u64) -> Vec<u32> {
        let other = noise(seed, music.len() * 3);
        let flips = other.as_chunks::<3>().0.iter();
        music
            .iter()
            .zip(flips)
            .map(|(one, [a, b, c])| one ^ (a & b & c))
            .collect()
    }

    fn near(is: f64, expected: f64) {
        assert!((is - expected).abs() < 0.8, "{is} is not {expected}");
    }

    #[test]
    fn the_opening_is_found_where_it_is_in_each() {
        let music = noise(7, items(87.0));
        let one = [noise(1, items(60.0)), music.clone(), noise(3, items(300.0))].concat();
        let other = [
            noise(4, items(133.0)),
            again(&music, 5),
            noise(6, items(200.0)),
        ]
        .concat();
        let (here, there) = shared(&one, &other, 0.0, 1000.0).unwrap();
        near(here.start_s, 60.0 + EARLY_S);
        near(here.end_s, 60.0 + 87.0 + SHORT_S);
        near(there.start_s, 1133.0 + EARLY_S);
        near(there.end_s, 1133.0 + 87.0 + SHORT_S);
    }

    #[test]
    fn what_is_no_opening_is_not_found() {
        let of = |seconds: f64| {
            let music = noise(7, items(seconds));
            let one = [noise(1, items(60.0)), music.clone(), noise(3, items(90.0))].concat();
            let other = [noise(4, items(20.0)), music, noise(6, items(90.0))].concat();
            shared(&one, &other, 0.0, 0.0)
        };
        // A jingle, and the same episode twice.
        assert_eq!(of(12.0), None);
        assert_eq!(of(300.0), None);
        assert!(of(30.0).is_some());
        assert_eq!(shared(&noise(1, 900), &noise(2, 900), 0.0, 0.0), None);
        assert_eq!(shared(&[], &noise(2, 900), 0.0, 0.0), None);
        assert_eq!(shared(&[1, 2, 3], &[1, 2, 3], 0.0, 0.0), None);
    }

    /// A melody with overtones: every note is a third of a second.
    fn tune(seed: u64, seconds: usize) -> Vec<i16> {
        let notes = noise(seed, seconds * 3 + 1);
        (0..seconds * RATE as usize)
            .map(|at| {
                let note = notes[at * 3 / RATE as usize] % 24;
                let pitch = 220.0 * 2f64.powf(f64::from(note) / 12.0);
                let turn = at as f64 / f64::from(RATE) * pitch * std::f64::consts::TAU;
                ((turn.sin() + (turn * 2.0).sin() * 0.5) * 9000.0) as i16
            })
            .collect()
    }

    #[test]
    fn sound_becomes_numbers_that_can_be_compared() {
        let music = tune(7, 40);
        let one = prints_of(&[tune(1, 20), music.clone(), tune(2, 20)].concat());
        let other = prints_of(&[tune(3, 31), music, tune(4, 9)].concat());
        let expected = (80.0 - 2.6) / ITEM_S;
        assert!((one.len() as f64 - expected).abs() < 3.0, "{}", one.len());
        let (here, there) = shared(&one, &other, 0.0, 0.0).unwrap();
        near(here.start_s, 20.0);
        near(here.end_s, 60.0);
        near(there.start_s, 31.0);
    }

    /// Needs libmpv and a folder with episodes of one series. It says what it finds; whoever runs it knows what is right.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "needs ENTEN_TEST_LIBMPV and ENTEN_TEST_SERIES"]
    async fn real_episodes_share_their_opening() {
        let folder = |name: &str| std::path::PathBuf::from(std::env::var(name).unwrap());
        let library = super::super::mpv::file(&folder("ENTEN_TEST_LIBMPV")).unwrap();
        let mut episodes: Vec<_> = std::fs::read_dir(folder("ENTEN_TEST_SERIES"))
            .unwrap()
            .filter_map(|one| Some(one.ok()?.path()))
            .filter(|path| super::super::is_video_name(path))
            .collect();
        episodes.sort();
        let dir = tempfile::tempdir().unwrap();
        let begun = std::time::Instant::now();
        let mut all = tokio::task::JoinSet::new();
        for (at, episode) in episodes.into_iter().enumerate() {
            let (library, scratch) = (library.clone(), dir.path().join(format!("{at}.pcm")));
            all.spawn(async move {
                let mut prober = super::super::probe::Prober::new(&library).unwrap();
                let length = prober.length(&episode).await.unwrap();
                let prints = read(&library, &episode, length, &scratch).await.unwrap();
                (at + 1, prints.unwrap())
            });
        }
        let mut all = all.join_all().await;
        all.sort_by_key(|one| one.0);
        eprintln!("read in {:?}", begun.elapsed());
        let show = |pair: Option<Pair>| {
            pair.map_or("-".to_owned(), |(a, b)| {
                format!(
                    "{:.1}-{:.1} / {:.1}-{:.1}",
                    a.start_s, a.end_s, b.start_s, b.end_s
                )
            })
        };
        for two in all.windows(2) {
            let [(at, one), (other_at, other)] = two else {
                continue;
            };
            let (op, ed) = (show(opening(one, other)), show(ending(one, other)));
            eprintln!("{at:>2} {other_at:>2}  op {op}  ed {ed}");
        }
    }
}
