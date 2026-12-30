//! Clips, GIFs and small pictures (F45). A second libmpv writes them beside the one that plays: it has the decoders, the subtitles and the
//! encoders already, so there is no FFmpeg program to bring along.

use std::path::Path;
use std::time::Duration;

use serde::Deserialize;

use super::mpv::{Mpv, Signal};
use crate::error::IpcError;

/// Nobody waits longer for a clip of at most two minutes.
const DONE_WITHIN: Duration = Duration::from_secs(10 * 60);

/// Clips are for sharing: no wider than Full HD.
const WIDEST: u32 = 1920;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum ClipFormat {
    #[default]
    Mp4,
    Webm,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum LoopFormat {
    #[default]
    Gif,
    Webp,
}

/// What comes out.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Form {
    Clip(ClipFormat),
    /// A moving picture without sound.
    Loop {
        format: LoopFormat,
        width: u32,
        fps: u32,
    },
    /// One small JPEG, for the gallery.
    Small,
}

impl Form {
    pub fn extension(self) -> &'static str {
        match self {
            Self::Clip(ClipFormat::Mp4) => "mp4",
            Self::Clip(ClipFormat::Webm) => "webm",
            Self::Loop {
                format: LoopFormat::Gif,
                ..
            } => "gif",
            Self::Loop {
                format: LoopFormat::Webp,
                ..
            } => "webp",
            Self::Small => "jpg",
        }
    }
}

/// Which part of the video, and how it plays.
#[derive(Debug, Clone, Default)]
pub(super) struct Part {
    pub from_s: f64,
    pub to_s: f64,
    /// mpv's own numbers. `None`: without.
    pub audio: Option<i64>,
    pub subs: Option<i64>,
    pub hdr: bool,
    /// Of the picture, in pixels. 0 when it is not known.
    pub height: i64,
    /// The file the subtitles are in, when that is not the video. `subs` is then their number with only that file beside it.
    pub subs_from: Option<String>,
    /// How the subtitles look, and the delays.
    pub looks: Vec<(&'static str, String)>,
}

/// HDR as an ordinary picture. White stays where it is, and only what is brighter is pressed together.
const TO_SDR: &str = "lavfi=[zscale=t=linear:npl=203,format=gbrpf32le,tonemap=mobius:param=0.6:desat=0,\
                      zscale=p=bt709:t=bt709:m=bt709:r=tv,format=yuv420p]";

/// Smaller, and with square pixels: a picture or a GIF cannot say that its pixels are wide, as those of a DVD are.
fn small(width: u32) -> String {
    format!("scale=w='trunc(min({width},iw*sar)/2)*2':h='trunc(ow/dar/2)*2':flags=lanczos")
}

/// The filters, one after the other. The subtitles come before anything gets smaller, or a GIF with its 256 colours would have none.
fn filters(form: Form, part: &Part) -> String {
    let mut all = Vec::new();
    if part.hdr {
        all.push(TO_SDR.to_owned());
    }
    if part.subs.is_some() {
        all.push("sub".into());
    }
    all.push(match form {
        Form::Clip(_) => {
            format!("lavfi=[scale=w='min({WIDEST},iw)':h=-2:flags=lanczos,format=yuv420p]")
        }
        Form::Loop {
            format: LoopFormat::Gif,
            width,
            fps,
        } => format!(
            "lavfi=[fps={fps},{},setsar=1,format=rgb24,split[a][b];\
             [a]palettegen=stats_mode=single[p];[b][p]paletteuse=new=1:dither=bayer:bayer_scale=4]",
            small(width)
        ),
        // Every program reads the colours of a WebP the old way.
        Form::Loop { width, fps, .. } => format!(
            "lavfi=[fps={fps},{}:out_color_matrix=bt601:out_range=tv,setsar=1,format=yuv420p]",
            small(width)
        ),
        Form::Small => format!(
            "lavfi=[{}:out_color_matrix=bt601:out_range=pc,setsar=1,format=yuvj420p]",
            small(480)
        ),
    });
    all.join(",")
}

fn options(form: Form, part: &Part, to: &Path) -> Vec<(&'static str, String)> {
    let track = |id: Option<i64>| id.map_or_else(|| "no".into(), |id| id.to_string());
    let sound = matches!(form, Form::Clip(_))
        .then_some(part.audio)
        .flatten();
    let mut options: Vec<(&'static str, String)> = vec![
        ("o", to.to_string_lossy().into_owned()),
        // It closes by itself.
        ("idle", "once".into()),
        ("hwdec", "auto-copy-safe".into()),
        // Only the file in `subs_from`: with all of them the numbers could be others.
        ("sub-auto", "no".into()),
        // A line that began before the part is still there.
        ("demuxer-mkv-subtitle-preroll", "yes".into()),
        ("start", format!("{:.3}", part.from_s)),
        ("sid", track(part.subs)),
        ("aid", track(sound)),
        ("audio-channels", "stereo".into()),
        ("vf", filters(form, part)),
    ];
    if form == Form::Small {
        options.push(("frames", "1".into()));
    } else {
        options.push(("end", format!("{:.3}", part.to_s)));
    }
    let of: &[(&'static str, &str)] = match form {
        Form::Clip(ClipFormat::Mp4) => &[
            ("of", "mp4"),
            ("ofopts", "movflags=+faststart"),
            ("ovc", "h264_mf"),
            ("oac", "aac"),
            ("oacopts", "b=192000"),
        ],
        Form::Clip(ClipFormat::Webm) => &[
            ("of", "webm"),
            ("ovc", "libvpx-vp9"),
            (
                "ovcopts",
                "crf=31,b=0,deadline=realtime,cpu-used=6,row-mt=1",
            ),
            ("oac", "libopus"),
            ("oacopts", "b=128000"),
        ],
        Form::Loop {
            format: LoopFormat::Gif,
            ..
        } => &[("of", "gif"), ("ovc", "gif")],
        Form::Loop { .. } => &[
            ("of", "webp"),
            ("ofopts", "loop=0"),
            ("ovc", "libwebp_anim"),
            ("ovcopts", "quality=75"),
        ],
        Form::Small => &[
            ("of", "image2"),
            // Its name is no pattern.
            ("ofopts", "update=1"),
            ("ovc", "mjpeg"),
        ],
    };
    options.extend(of.iter().map(|(name, value)| (*name, (*value).to_owned())));
    if form == Form::Clip(ClipFormat::Mp4) {
        let bits = if part.height > 720 {
            10_000_000
        } else if part.height > 480 {
            6_000_000
        } else {
            3_000_000
        };
        options.push(("ovcopts", format!("b={bits}")));
    }
    options.extend(part.looks.iter().cloned());
    options
}

/// Writes the part to `to`, which is only there once all of it is.
pub(super) async fn write(
    library: &Path,
    video: &Path,
    form: Form,
    part: &Part,
    to: &Path,
) -> Result<(), IpcError> {
    let mut unfinished = to.as_os_str().to_owned();
    unfinished.push(".part");
    let unfinished = Path::new(&unfinished);
    let mut options = options(form, part, unfinished);
    options.extend(run_up(video));
    let written = run(library, video, options, part.subs_from.as_deref()).await;
    let bytes = tokio::fs::metadata(unfinished)
        .await
        .map_or(0, |file| file.len());
    let result = match written {
        Ok(()) if bytes > 0 => tokio::fs::rename(unfinished, to)
            .await
            .map_err(|e| failed(&e.to_string())),
        Ok(()) => Err(failed("nothing was written")),
        Err(e) => Err(e),
    };
    if result.is_err() {
        let _ = tokio::fs::remove_file(unfinished).await;
    }
    result
}

/// Writes the sound of a part as plain numbers: one channel, 16 bits. As fast as it can be read, and nothing is heard.
pub(super) async fn sound(
    library: &Path,
    video: &Path,
    from_s: f64,
    to_s: f64,
    rate: u32,
    to: &Path,
) -> Result<(), IpcError> {
    let mut options = vec![
        ("ao", "pcm".into()),
        ("ao-pcm-file", to.to_string_lossy().into_owned()),
        ("ao-pcm-waveheader", "no".into()),
        ("idle", "once".into()),
        ("vid", "no".into()),
        ("sid", "no".into()),
        // The song is the same in every language, but not always what is said over it.
        ("alang", "ja,jpn".into()),
        ("audio-format", "s16".into()),
        ("audio-channels", "mono".into()),
        ("audio-samplerate", rate.to_string()),
        ("start", format!("{from_s:.3}")),
        ("end", format!("{to_s:.3}")),
    ];
    options.extend(run_up(video));
    run(library, video, options, None).await
}

/// In a recording mpv can come out at the next whole picture, after the one that was asked for, unless it begins to read
/// earlier (`Aim`).
fn run_up(video: &Path) -> Option<(&'static str, String)> {
    let kind = video.extension()?.to_string_lossy().to_ascii_lowercase();
    ["ts", "mts", "m2ts"]
        .contains(&kind.as_str())
        .then(|| ("hr-seek-demuxer-offset", "12".into()))
}

fn failed(why: &str) -> IpcError {
    IpcError::new("capture_failed", why)
}

async fn run(
    library: &Path,
    video: &Path,
    options: Vec<(&'static str, String)>,
    subs_from: Option<&str>,
) -> Result<(), IpcError> {
    let library = library.to_path_buf();
    let made = tokio::task::spawn_blocking(move || Mpv::new(&library, &options)).await;
    let (mpv, mut signals) = made.map_err(|e| failed(&e.to_string()))??;
    let beside = subs_from.map_or(Ok(()), |file| {
        mpv.command(&["change-list", "sub-files", "append", file])
    });
    let begun = beside.and_then(|()| mpv.command(&["loadfile", &video.to_string_lossy()]));
    if begun.is_err() {
        mpv.close();
    }
    // The channel ends when mpv has closed, and by then the file is whole.
    let done = async {
        let mut wrong = None;
        while let Some(signal) = signals.recv().await {
            if let Signal::Failed(e) = signal {
                wrong = Some(failed(&e));
            }
        }
        wrong.map_or(Ok(()), Err)
    };
    let done = tokio::time::timeout(DONE_WITHIN, done).await;
    match done {
        Ok(done) => begun.and(done),
        Err(_) => {
            mpv.close();
            Err(failed("it took too long"))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn part() -> Part {
        Part {
            from_s: 10.0,
            to_s: 15.5,
            audio: Some(1),
            subs: Some(2),
            hdr: false,
            height: 1080,
            looks: vec![("sub-delay", "0.5".into())],
            ..Part::default()
        }
    }

    fn value(options: &[(&'static str, String)], name: &str) -> Option<String> {
        let found = options.iter().rev().find(|(one, _)| *one == name);
        found.map(|(_, value)| value.clone())
    }

    #[test]
    fn a_recording_is_read_from_further_back() {
        assert!(run_up(Path::new("a.M2TS")).is_some());
        assert_eq!(run_up(Path::new("a.mkv")), None);
    }

    #[test]
    fn a_clip_has_its_sound_and_a_loop_has_none() {
        let to = Path::new("a.part");
        let clip = options(Form::Clip(ClipFormat::Mp4), &part(), to);
        assert_eq!(value(&clip, "aid").as_deref(), Some("1"));
        assert_eq!(value(&clip, "start").as_deref(), Some("10.000"));
        assert_eq!(value(&clip, "end").as_deref(), Some("15.500"));
        assert_eq!(value(&clip, "sub-delay").as_deref(), Some("0.5"));
        let gif = Form::Loop {
            format: LoopFormat::Gif,
            width: 480,
            fps: 15,
        };
        let gif = options(gif, &part(), to);
        assert_eq!(value(&gif, "aid").as_deref(), Some("no"));
        assert_eq!(value(&gif, "of").as_deref(), Some("gif"));
    }

    /// Needs libmpv and an episode, as the other tests of the real player do.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "needs ENTEN_TEST_LIBMPV and ENTEN_TEST_EPISODE"]
    async fn every_form_is_written_whole() {
        let library = super::super::mpv::file(Path::new(
            &std::env::var("ENTEN_TEST_LIBMPV").expect("set ENTEN_TEST_LIBMPV"),
        ))
        .expect("no libmpv there");
        let video = std::env::var("ENTEN_TEST_EPISODE").expect("set ENTEN_TEST_EPISODE");
        let dir = tempfile::tempdir().unwrap();
        let part = Part {
            from_s: 10.0,
            to_s: 12.0,
            audio: Some(1),
            subs: Some(1),
            height: 1080,
            ..Part::default()
        };
        let moving = |format| Form::Loop {
            format,
            width: 320,
            fps: 10,
        };
        let forms: [(Form, usize, &[u8]); 5] = [
            (Form::Clip(ClipFormat::Mp4), 4, b"ftyp"),
            (Form::Clip(ClipFormat::Webm), 0, &[0x1a, 0x45, 0xdf, 0xa3]),
            (moving(LoopFormat::Gif), 0, b"GIF89a"),
            (moving(LoopFormat::Webp), 8, b"WEBP"),
            (Form::Small, 0, &[0xff, 0xd8, 0xff]),
        ];
        for (form, at, magic) in forms {
            // Not only in English, and with what a pattern would take for its own.
            let to = dir
                .path()
                .join(format!("Ñandú 日本 100%d.{}", form.extension()));
            let begun = std::time::Instant::now();
            write(&library, Path::new(&video), form, &part, &to)
                .await
                .unwrap_or_else(|e| panic!("{form:?}: {}", e.message));
            let bytes = std::fs::read(&to).unwrap();
            eprintln!("{form:?}: {} bytes, {:?}", bytes.len(), begun.elapsed());
            assert!(bytes[at..].starts_with(magic), "{form:?}");
            assert!(!dir.path().join(format!("{}.part", to.display())).exists());
        }
        let nowhere = Path::new("nothing-here.mkv");
        let to = dir.path().join("none.mp4");
        let failed = write(&library, nowhere, Form::Clip(ClipFormat::Mp4), &part, &to).await;
        assert!(failed.is_err() && !to.exists());
    }

    #[test]
    fn the_subtitles_are_drawn_on_an_ordinary_picture_before_it_gets_smaller() {
        let mut part = part();
        part.hdr = true;
        let all = filters(Form::Small, &part);
        let at = |text: &str| all.find(text).unwrap();
        assert!(at("tonemap") < at(",sub,"));
        assert!(at(",sub,") < at("scale=w="));
        part.hdr = false;
        part.subs = None;
        let all = filters(Form::Small, &part);
        assert!(all.starts_with("lavfi=[scale"), "{all}");
    }

    #[test]
    fn a_picture_and_a_loop_have_square_pixels() {
        let moving = |format| Form::Loop {
            format,
            width: 480,
            fps: 15,
        };
        for form in [
            Form::Small,
            moving(LoopFormat::Gif),
            moving(LoopFormat::Webp),
        ] {
            let all = filters(form, &part());
            assert!(all.contains("iw*sar") && all.contains("setsar=1"), "{all}");
        }
        // A video can say how wide its pixels are, and keeps them.
        assert!(!filters(Form::Clip(ClipFormat::Mp4), &part()).contains("sar"));
    }
}
