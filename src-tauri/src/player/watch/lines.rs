//! Every line of the subtitles that are shown (F44): to read, to search, to jump to, and to lay over the sound (`voices`).
//!
//! mpv knows the lines it has come past. So a second one, without a window and without being heard, goes through the whole
//! file as fast as it can be read. A file of subtitles is read whole at once, and there the one that plays knows them all.

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::sync::mpsc::UnboundedReceiver;

use super::mpv::{Mpv, Signal};
use super::tracks::{self, Track, TrackKind};
use super::{Session, Watching, loaded, probe, voices};
use crate::error::IpcError;

/// A film on a slow drive. An episode takes 2 to 20 s.
const READ_WITHIN: Duration = Duration::from_secs(240);
const SOUND_WITHIN: Duration = Duration::from_secs(30);
const POLL: Duration = Duration::from_millis(40);
/// A sign that moves is written once for every picture. Two of the same, this close, are one.
const TOUCHING_S: f64 = 0.1;
/// More is no dialogue any more.
const MOST: usize = 20_000;
/// Subtitles that are pictures have no words.
const PICTURES: [&str; 4] = ["hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle", "xsub"];

/// At its own time. On the screen it comes at this, times `delays.stretch`, plus `delays.subs`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub start_s: f64,
    pub end_s: f64,
    pub text: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Lines {
    pub lines: Vec<Line>,
    /// `false`: only those that are known so far.
    pub whole: bool,
}

/// What was read of the subtitles that are shown, while they are.
pub(super) struct Known {
    track: i64,
    lines: Vec<Line>,
}

/// What to read, and from where.
pub(super) struct Script {
    pub video: PathBuf,
    pub subs: i64,
    /// The file they are in, when that is not the video.
    pub subs_from: Option<String>,
    /// The sound goes here, as [`voices::RATE`] says. Its number, and the file.
    pub sound: Option<(i64, PathBuf)>,
}

/// As mpv lists them.
#[derive(Deserialize)]
struct Listed {
    #[serde(default)]
    text: String,
    start: Option<f64>,
    end: Option<f64>,
}

/// `sub-lines` of mpv, in order, and each sign once.
fn tidy(list: &str) -> Vec<Line> {
    let listed: Vec<Listed> = serde_json::from_str(list).unwrap_or_default();
    let mut all: Vec<Line> = listed
        .into_iter()
        .filter_map(|one| {
            let text = one.text.trim();
            let (start_s, end_s) = (one.start?, one.end?);
            (!text.is_empty() && end_s > start_s).then(|| Line {
                start_s,
                end_s,
                text: text.to_owned(),
            })
        })
        .collect();
    all.sort_by(|a, b| a.start_s.total_cmp(&b.start_s));
    let mut out: Vec<Line> = Vec::new();
    for line in all {
        let same =
            out.iter_mut().rev().take(12).find(|before| {
                before.text == line.text && line.start_s <= before.end_s + TOUCHING_S
            });
        match same {
            Some(before) => before.end_s = before.end_s.max(line.end_s),
            None => out.push(line),
        }
    }
    out.truncate(MOST);
    out
}

impl Script {
    /// The lines, and where in the video the sound begins.
    pub async fn read(&self, library: &Path) -> Result<(Vec<Line>, f64), IpcError> {
        let mut options: Vec<(&'static str, String)> = vec![
            ("vid", "no".into()),
            ("sid", self.subs.to_string()),
            ("sub-auto", "no".into()),
            ("pause", "yes".into()),
            ("keep-open", "yes".into()),
            ("cache", "no".into()),
        ];
        match &self.sound {
            Some((track, to)) => options.extend([
                ("aid", track.to_string()),
                ("ao", "pcm".into()),
                ("ao-pcm-file", to.to_string_lossy().into_owned()),
                ("ao-pcm-waveheader", "no".into()),
                ("audio-format", "s16".into()),
                ("audio-channels", "mono".into()),
                ("audio-samplerate", voices::RATE.to_string()),
            ]),
            None => options.extend([("ao", "null".into()), ("ao-null-untimed", "yes".into())]),
        }
        let library = library.to_path_buf();
        let made = tokio::task::spawn_blocking(move || Mpv::new(&library, &options)).await;
        let (mpv, mut signals) = made.map_err(|e| failed(&e.to_string()))??;
        let read = tokio::time::timeout(READ_WITHIN, self.through(&mpv, &mut signals)).await;
        mpv.close();
        // Then the file with the sound is whole too.
        while signals.recv().await.is_some() {}
        read.unwrap_or_else(|_| Err(failed("it took too long")))
    }

    async fn through(
        &self,
        mpv: &Mpv,
        signals: &mut UnboundedReceiver<Signal>,
    ) -> Result<(Vec<Line>, f64), IpcError> {
        if let Some(file) = &self.subs_from {
            mpv.command(&["change-list", "sub-files", "append", file])?;
        }
        loaded(mpv, &self.video.to_string_lossy(), signals).await?;
        let from_s = if self.sound.is_some() {
            sound_begins(mpv).await?
        } else {
            0.0
        };
        mpv.set("pause", "no")?;
        while !mpv.is("eof-reached") {
            tokio::time::sleep(POLL).await;
        }
        Ok((tidy(&mpv.get("sub-lines").unwrap_or_default()), from_s))
    }
}

/// The sound of a file can begin later than its picture. mpv says 0 for `time-pos` until it has come to it.
async fn sound_begins(mpv: &Mpv) -> Result<f64, IpcError> {
    let begins = async {
        loop {
            if let Some(at) = mpv.number("audio-pts") {
                return at;
            }
            tokio::time::sleep(POLL).await;
        }
    };
    let begins = tokio::time::timeout(SOUND_WITHIN, begins).await;
    begins.map_err(|_| failed("its sound does not begin"))
}

fn failed(why: &str) -> IpcError {
    IpcError::new("lines_failed", why)
}

impl Session {
    /// The subtitles that are shown. They have words.
    pub(super) fn written(&self) -> Result<(Vec<Track>, Track), IpcError> {
        let tracks = self.tracks();
        let shown = tracks
            .iter()
            .find(|track| track.kind == TrackKind::Subs && track.selected)
            .cloned()
            .ok_or_else(|| IpcError::new("no_subtitles", "no subtitles are shown"))?;
        let codec = self.mpv.get("current-tracks/sub/codec");
        if codec.is_some_and(|codec| PICTURES.contains(&codec.as_str())) {
            return Err(IpcError::new(
                "subtitle_pictures",
                "these subtitles are pictures",
            ));
        }
        Ok((tracks, shown))
    }

    /// Reads the file from its beginning to its end. It is given up when the video closes.
    pub(super) async fn read(
        &self,
        library: &Path,
        tracks: &[Track],
        sound: Option<(i64, PathBuf)>,
    ) -> Result<(Vec<Line>, f64), IpcError> {
        let (Some(subs), subs_from) = tracks::in_a_copy(tracks) else {
            return Err(IpcError::new("no_subtitles", "no subtitles are shown"));
        };
        let script = Script {
            video: self.file(),
            subs,
            subs_from,
            sound,
        };
        let mut end = self.end.subscribe();
        tokio::select! {
            read = script.read(library) => read,
            _ = end.wait_for(|end| *end) => Err(IpcError::new("not_playing", "nothing plays")),
        }
    }

    pub(super) fn know(&self, track: i64, lines: Vec<Line>) {
        *self.known.lock() = Some(Known { track, lines });
    }

    /// Those that the player has come past, or all of them when they are in a file of their own.
    fn so_far(&self) -> Vec<Line> {
        tidy(&self.mpv.get("sub-lines").unwrap_or_default())
    }
}

impl Watching {
    /// Every line of the subtitles that are shown.
    pub async fn lines(&self, app: &tauri::AppHandle) -> Result<Lines, IpcError> {
        let session = self.playing()?;
        let (tracks, shown) = session.written()?;
        if shown.external.is_some() {
            let lines = session.so_far();
            return Ok(Lines { lines, whole: true });
        }
        let has_sound = tracks.iter().any(|one| one.kind == TrackKind::Audio);
        // The file is not all here yet, or nothing would take a second player through it.
        let library = match probe::library(app) {
            Some(library) if session.coming().is_none() && has_sound => library,
            _ => {
                let lines = session.so_far();
                return Ok(Lines {
                    lines,
                    whole: false,
                });
            }
        };
        let _one = session.reads.lock().await;
        let known = session.known.lock().as_ref().and_then(|known| {
            let same = known.track == shown.id;
            same.then(|| known.lines.clone())
        });
        let lines = match known {
            Some(lines) => lines,
            None => {
                let (lines, _) = session.read(&library, &tracks, None).await?;
                session.know(shown.id, lines.clone());
                lines
            }
        };
        Ok(Lines { lines, whole: true })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sign_that_moves_is_one_line() {
        let list = r#"[
            {"text":"Later","start":20.0,"end":22.0},
            {"text":"SHOP","start":10.0,"end":10.04},
            {"text":"Who is it?","start":10.02,"end":12.0},
            {"text":"SHOP","start":10.04,"end":10.08},
            {"text":"SHOP","start":10.12,"end":11.0},
            {"text":"  ","start":1.0,"end":2.0},
            {"text":"no end","start":1.0},
            {"text":"SHOP","start":30.0,"end":31.0}
        ]"#;
        let lines = tidy(list);
        let read: Vec<_> = lines
            .iter()
            .map(|line| (line.text.as_str(), line.start_s, line.end_s))
            .collect();
        assert_eq!(
            read,
            [
                ("SHOP", 10.0, 11.0),
                ("Who is it?", 10.02, 12.0),
                ("Later", 20.0, 22.0),
                ("SHOP", 30.0, 31.0)
            ]
        );
        assert!(tidy("").is_empty() && tidy("nonsense").is_empty());
    }

    /// Needs libmpv and the episode of the other tests: it has English and Spanish subtitles.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "needs ENTEN_TEST_LIBMPV and ENTEN_TEST_EPISODE"]
    async fn the_whole_script_is_read() {
        let of = |name: &str| PathBuf::from(std::env::var(name).unwrap());
        let library = probe::in_folder(&of("ENTEN_TEST_LIBMPV")).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let beside = dir.path().join("Ñandú 日本.srt");
        std::fs::write(
            &beside,
            "1\n00:00:05,000 --> 00:00:06,000\nuno\n\n2\n00:00:50,500 --> 00:00:52,000\n<i>dos</i>\n",
        )
        .unwrap();
        let sound = dir.path().join("sound.pcm");
        let mut script = Script {
            video: of("ENTEN_TEST_EPISODE"),
            subs: 1,
            subs_from: None,
            sound: Some((1, sound.clone())),
        };
        let (lines, from_s) = script.read(&library).await.unwrap();
        assert!(!lines.is_empty() && from_s < 0.2, "{lines:?} {from_s}");
        let heard_s =
            std::fs::metadata(&sound).unwrap().len() as f64 / 2.0 / f64::from(voices::RATE);
        assert!((heard_s - 60.0).abs() < 1.0, "{heard_s}");
        // The file beside it comes after the two in the video.
        (script.subs, script.sound) = (3, None);
        script.subs_from = Some(beside.to_string_lossy().into_owned());
        let (lines, _) = script.read(&library).await.unwrap();
        let read: Vec<_> = lines
            .iter()
            .map(|one| (one.text.as_str(), one.start_s))
            .collect();
        assert_eq!(read, [("uno", 5.0), ("dos", 50.5)]);
    }

    /// Its sound begins 2.5 s after its picture (`ENTEN_TEST_LATE_SOUND`).
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "needs ENTEN_TEST_LIBMPV and ENTEN_TEST_LATE_SOUND"]
    async fn a_sound_that_begins_late_is_known() {
        let of = |name: &str| PathBuf::from(std::env::var(name).unwrap());
        let library = probe::in_folder(&of("ENTEN_TEST_LIBMPV")).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let script = Script {
            video: of("ENTEN_TEST_LATE_SOUND"),
            subs: 1,
            subs_from: None,
            sound: Some((1, dir.path().join("sound.pcm"))),
        };
        let (_, from_s) = script.read(&library).await.unwrap();
        assert!((from_s - 2.5).abs() < 0.1, "{from_s}");
    }

    /// Real episodes, `;` between them, each with `|` and the number of subtitles that belong to it. Every sound of it is tried, so also a dub. It says what it finds.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "needs ENTEN_TEST_LIBMPV and ENTEN_TEST_SPOKEN"]
    async fn real_episodes_are_fitted() {
        let library = PathBuf::from(std::env::var("ENTEN_TEST_LIBMPV").unwrap());
        let library = probe::in_folder(&library).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let videos = std::env::var("ENTEN_TEST_SPOKEN").unwrap();
        let mut all = Vec::new();
        for (at, video) in videos.split(';').enumerate() {
            let (video, subs) = video.split_once('|').unwrap();
            for track in 1..=2 {
                let to = dir.path().join(format!("{at}-{track}.pcm"));
                let script = Script {
                    video: video.into(),
                    subs: subs.parse().unwrap(),
                    subs_from: None,
                    sound: Some((track, to.clone())),
                };
                let begun = std::time::Instant::now();
                let Ok((lines, from_s)) = script.read(&library).await else {
                    continue; // It has no second sound.
                };
                let read = begun.elapsed();
                let Ok(sound) = std::fs::read(to) else {
                    continue;
                };
                let times: Vec<_> = lines.iter().map(|one| (one.start_s, one.end_s)).collect();
                all.push((format!("{at}, sound {track}"), sound, from_s, times, read));
            }
        }
        for (name, sound, from_s, lines, read) in &all {
            let moved = |by: f64, speed: f64| -> Vec<(f64, f64)> {
                let to = |at: f64| (at - by) / speed;
                lines.iter().map(|(a, b)| (to(*a), to(*b))).collect()
            };
            let begun = std::time::Instant::now();
            let own = voices::place(sound, *from_s, lines);
            let took = begun.elapsed();
            let late = voices::place(sound, *from_s, &moved(12.5, 1.0));
            let slow = voices::place(sound, *from_s, &moved(-3.0, 25.0 / 24.0));
            eprintln!(
                "{name}: {} lines, read {read:.1?}, {took:.1?}\n  own {own:?}\n  12.5 s {late:?}\n  -3 s, 1.0417 {slow:?}",
                lines.len()
            );
            for (other, .., wrong, _) in all.iter().filter(|(_, _, _, other, _)| other != lines) {
                let wrong = voices::place(sound, *from_s, wrong);
                eprintln!("  lines of {other}: {wrong:?}");
            }
        }
    }
}
