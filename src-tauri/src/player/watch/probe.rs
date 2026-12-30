//! What a video file is, without playing it (D-93): its length, its sound and subtitles, its picture, and whether all of it
//! is there. The same libmpv, without a window and without sound.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tokio::sync::mpsc::UnboundedReceiver;
use tokio::time::timeout;

use super::mpv::{Mpv, Signal};
pub(crate) use super::tracks::language;
use super::{languages, resources};
use crate::error::IpcError;
use crate::settings::Settings;

/// A file on a slow drive still opens in this time.
const OPENS_WITHIN: Duration = Duration::from_secs(30);
const PICTURE_WITHIN: Duration = Duration::from_secs(8);
const SEEKS_WITHIN: Duration = Duration::from_secs(12);
const POLL: Duration = Duration::from_millis(20);
/// Where it is looked at: a file that stopped half way has a length and nothing after a point.
const PLACES: [f64; 5] = [0.2, 0.4, 0.6, 0.8, 0.96];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Whole {
    Ok,
    /// It does not open.
    Broken,
    /// It says it is longer than it is.
    Cut,
    /// Something in the middle is not there.
    Holes,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub(crate) struct Line {
    pub lang: Option<String>,
    pub title: Option<String>,
    pub codec: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Looked {
    pub whole: Whole,
    /// What the player said about one that does not open.
    pub error: Option<String>,
    pub duration_s: Option<f64>,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub codec: Option<String>,
    pub depth: Option<i64>,
    /// `pq`, `hlg` or `dv`.
    pub hdr: Option<&'static str>,
    pub audio: Vec<Line>,
    pub subs: Vec<Line>,
}

#[derive(Deserialize)]
struct Listed {
    #[serde(rename = "type")]
    kind: String,
    lang: Option<String>,
    title: Option<String>,
    codec: Option<String>,
    #[serde(rename = "demux-w")]
    width: Option<i64>,
    #[serde(rename = "demux-h")]
    height: Option<i64>,
    #[serde(default)]
    albumart: bool,
    #[serde(rename = "dolby-vision-profile")]
    dolby: Option<i64>,
}

/// libmpv, when this copy of Enten has it.
pub(crate) fn library(app: &AppHandle) -> Option<PathBuf> {
    resources(app).ok()
}

/// The same, for a test that says where it is.
#[cfg(test)]
pub(crate) fn in_folder(folder: &Path) -> Option<PathBuf> {
    super::mpv::file(folder)
}

/// The languages the user wants to hear and to read, the first one first.
pub(crate) fn preferred(settings: &Settings) -> (Vec<String>, Vec<String>) {
    (
        languages(settings, "subtitles/preferAudio", "ja"),
        languages(settings, "subtitles/preferSubs", "en"),
    )
}

/// One mpv that opens files one after the other.
pub(crate) struct Prober {
    mpv: Arc<Mpv>,
    signals: UnboundedReceiver<Signal>,
}

impl Drop for Prober {
    fn drop(&mut self) {
        self.mpv.close();
    }
}

impl Prober {
    pub fn new(library: &Path) -> Result<Self, IpcError> {
        let options = [
            ("vo", "null"),
            ("ao", "null"),
            ("idle", "yes"),
            ("pause", "yes"),
            ("keep-open", "yes"),
            ("hwdec", "no"),
            ("sub-auto", "exact"),
            // It runs beside everything else.
            ("vd-lavc-threads", "2"),
            ("demuxer-max-bytes", "16MiB"),
            ("demuxer-readahead-secs", "0"),
            ("screenshot-jpeg-quality", "72"),
        ];
        let options = options.map(|(name, value)| (name, value.to_owned()));
        let (mpv, signals) = Mpv::new(library, &options)?;
        Ok(Self { mpv, signals })
    }

    /// Opens a file. The error is what mpv says of it.
    async fn open(&mut self, path: &Path) -> Result<(), String> {
        while self.signals.try_recv().is_ok() {}
        let sent = self
            .mpv
            .command(&["loadfile", &path.to_string_lossy(), "replace"]);
        sent.map_err(|e| e.message)?;
        let opened = timeout(OPENS_WITHIN, async {
            loop {
                match self.signals.recv().await {
                    Some(Signal::Loaded) => return Ok(()),
                    Some(Signal::Failed(why)) => return Err(why),
                    Some(Signal::Changed) => {}
                    None => return Err("libmpv closed".into()),
                }
            }
        });
        opened
            .await
            .unwrap_or_else(|_| Err("it did not open in time".into()))
    }

    async fn until(&self, within: Duration, ready: impl Fn(&Mpv) -> bool) -> bool {
        let start = Instant::now();
        while !ready(&self.mpv) {
            if start.elapsed() > within {
                return false;
            }
            tokio::time::sleep(POLL).await;
        }
        true
    }

    /// Goes to a moment and says where it came out.
    async fn go(&self, to: f64) -> Option<f64> {
        self.mpv
            .command(&["seek", &format!("{to:.3}"), "absolute+keyframes"])
            .ok()?;
        // mpv begins a moment later.
        tokio::time::sleep(POLL).await;
        let came = |mpv: &Mpv| !mpv.is("seeking") && mpv.number("time-pos").is_some();
        self.until(SEEKS_WITHIN, came).await;
        self.mpv.number("time-pos")
    }

    pub async fn look(&mut self, path: &Path) -> Looked {
        let looked = self.look_into(path).await;
        // Nothing is kept open: the file may have to move.
        let _ = self.mpv.command(&["stop"]);
        looked
    }

    /// How long a file is. `None`: it does not open, or nobody knows.
    pub async fn length(&mut self, path: &Path) -> Option<f64> {
        let opened = self.open(path).await;
        let length = self.mpv.number("duration");
        self.shut();
        opened.ok()?;
        length.filter(|length| *length > 0.0)
    }

    /// Opens a video to take pictures of this width out of it, and says how long it is.
    pub async fn open_for_frames(&mut self, path: &Path, wide: u32) -> Result<f64, String> {
        self.open(path).await?;
        let shown = |mpv: &Mpv| mpv.number("video-params/w").is_some();
        if !self.until(PICTURE_WITHIN, shown).await {
            return Err("the picture cannot be read".into());
        }
        let hdr = matches!(
            self.mpv.get("video-params/gamma").as_deref(),
            Some("pq" | "hlg")
        );
        // Without the second, HDR is grey and pale on a normal screen.
        let filter = if hdr {
            format!(
                "lavfi=[scale={wide}:-2,zscale=t=linear:npl=203,format=gbrpf32le,tonemap=hable:desat=0,\
                 zscale=p=bt709:t=bt709:m=bt709:r=tv,format=yuv420p]"
            )
        } else {
            format!("scale={wide}:-2")
        };
        self.mpv.set("vf", &filter).map_err(|e| e.message)?;
        self.mpv
            .number("duration")
            .filter(|&length| length > 0.0)
            .ok_or_else(|| "nobody knows how long it is".into())
    }

    /// Writes the picture nearest to a moment.
    pub async fn frame(&self, at: f64, to: &Path) -> bool {
        if self.go(at).await.is_none() {
            return false;
        }
        self.mpv
            .command(&["screenshot-to-file", &to.to_string_lossy(), "video"])
            .is_ok()
            && to.is_file()
    }

    /// Nothing is kept open: the file may have to move.
    pub fn shut(&self) {
        let _ = self.mpv.command(&["stop"]);
        let _ = self.mpv.set("vf", "");
    }

    async fn look_into(&mut self, path: &Path) -> Looked {
        let mut looked = Looked {
            whole: Whole::Ok,
            error: None,
            duration_s: None,
            width: None,
            height: None,
            codec: None,
            depth: None,
            hdr: None,
            audio: Vec::new(),
            subs: Vec::new(),
        };
        if let Err(why) = self.open(path).await {
            looked.whole = Whole::Broken;
            looked.error = Some(why);
            return looked;
        }
        let list = self.mpv.get("track-list").unwrap_or_default();
        let list: Vec<Listed> = serde_json::from_str(&list).unwrap_or_default();
        for one in list {
            let line = Line {
                lang: one.lang.filter(|lang| !lang.is_empty() && lang != "und"),
                title: one.title.filter(|title| !title.is_empty()),
                codec: one.codec.clone(),
            };
            match one.kind.as_str() {
                "audio" => looked.audio.push(line),
                "sub" => looked.subs.push(line),
                "video" if !one.albumart && looked.codec.is_none() => {
                    looked.codec = one.codec;
                    looked.width = one.width;
                    looked.height = one.height;
                    looked.hdr = one.dolby.map(|_| "dv");
                }
                _ => {}
            }
        }
        looked.duration_s = self.mpv.number("duration");
        if looked.codec.is_none() {
            looked.whole = Whole::Broken;
            looked.error = Some("there is no picture in it".into());
            return looked;
        }
        let shown = |mpv: &Mpv| mpv.number("video-params/w").is_some();
        if !self.until(PICTURE_WITHIN, shown).await {
            looked.whole = Whole::Broken;
            looked.error = Some("the picture cannot be read".into());
            return looked;
        }
        looked.depth = self
            .mpv
            .get("video-params/pixelformat")
            .and_then(|format| depth(&format));
        if looked.hdr.is_none() {
            looked.hdr = match self.mpv.get("video-params/gamma").as_deref() {
                Some("pq") => Some("pq"),
                Some("hlg") => Some("hlg"),
                _ => None,
            };
        }
        if let Some(length) = looked.duration_s.filter(|&length| length >= 20.0) {
            let mut came = Vec::with_capacity(PLACES.len());
            for place in PLACES {
                came.push(self.go(length * place).await);
            }
            looked.whole = whole(length, &came);
        }
        looked
    }
}

/// `yuv420p10`, `p010`, `yuv420p`.
fn depth(format: &str) -> Option<i64> {
    let deep = [("10", 10), ("12", 12), ("16", 16)];
    let name = format.trim_end_matches(['l', 'b', 'e']);
    let found = deep.iter().find(|(end, _)| name.ends_with(end));
    Some(found.map_or(8, |(_, bits)| *bits))
}

/// Where it came out, against where it was sent. A picture that stands alone comes only every few seconds.
fn whole(length: f64, came: &[Option<f64>]) -> Whole {
    let near = (length * 0.04).clamp(8.0, 40.0);
    let far = |(place, came): (&f64, &Option<f64>)| {
        came.is_none_or(|came| (came - place * length).abs() > near)
    };
    let last = PLACES.iter().zip(came).next_back();
    if last.is_some_and(|(place, came)| came.is_none_or(|came| place * length - came > near)) {
        Whole::Cut
    } else if PLACES.iter().zip(came).any(far) {
        Whole::Holes
    } else {
        Whole::Ok
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn where_it_came_out_says_whether_it_is_whole() {
        let at = |list: [f64; 5]| whole(1440.0, &list.map(Some));
        assert_eq!(at([285.0, 570.0, 860.0, 1150.0, 1380.0]), Whole::Ok);
        assert_eq!(at([285.0, 570.0, 700.0, 700.0, 700.0]), Whole::Cut);
        assert_eq!(at([285.0, 900.0, 900.0, 1150.0, 1380.0]), Whole::Holes);
        assert_eq!(
            whole(1440.0, &[Some(285.0), None, None, None, None]),
            Whole::Cut
        );
        assert_eq!(depth("yuv420p10le"), Some(10));
        assert_eq!(depth("p010"), Some(10));
        assert_eq!(depth("yuv420p"), Some(8));
    }

    /// `ENTEN_TEST_LIBMPV` is the folder with `mpv/libmpv-2.dll`, `ENTEN_TEST_MEDIA` the one with the files.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "needs libmpv"]
    async fn real_files_say_what_they_are() {
        let folder = |name: &str| PathBuf::from(std::env::var(name).unwrap());
        let mpv = super::super::mpv::file(&folder("ENTEN_TEST_LIBMPV")).unwrap();
        let media = folder("ENTEN_TEST_MEDIA");
        let mut prober = Prober::new(&mpv).unwrap();
        for (name, expected) in [
            ("ok.mkv", Whole::Ok),
            ("trash.mkv", Whole::Broken),
            ("long.mkv", Whole::Ok),
            ("cut.mkv", Whole::Cut),
            ("holes.mkv", Whole::Holes),
            ("a.mp4", Whole::Ok),
            ("cut.mp4", Whole::Broken),
            ("hdr.mkv", Whole::Ok),
        ] {
            let start = Instant::now();
            let looked = prober.look(&media.join(name)).await;
            println!("{name} {:?} {looked:?}", start.elapsed());
            assert_eq!(looked.whole, expected, "{name}");
        }
        let hdr = prober.look(&media.join("hdr.mkv")).await;
        assert_eq!(
            (hdr.codec.as_deref(), hdr.depth, hdr.hdr),
            (Some("hevc"), Some(10), Some("pq"))
        );
        let ok = prober.look(&media.join("ok.mkv")).await;
        let langs: Vec<_> = ok.audio.iter().map(|one| one.lang.as_deref()).collect();
        assert_eq!(langs, [Some("jpn"), Some("eng")]);
        assert_eq!(ok.subs.len(), 2);
    }
}
