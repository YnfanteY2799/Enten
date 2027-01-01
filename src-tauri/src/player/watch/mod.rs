//! The built-in player (M18, F37, F108). Contract: `docs/reference/player.md`.
//!
//! One thing plays at a time. A file of the Library is followed by the same [`Sitting`] as VLC and mpv, so progress is
//! kept the same way. Any other video only remembers where it was left.

mod added;
mod anime4k;
mod aniskip;
mod arriving;
mod capture;
mod encode;
mod find;
mod fitted;
mod gpu;
mod heard;
mod kinds;
mod lines;
mod marks;
mod mpv;
mod opened;
mod picture;
mod pip;
pub(crate) mod probe;
mod sound;
mod style;
#[cfg_attr(not(windows), path = "surface_none.rs")]
mod surface;
mod tracks;
mod voices;

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};

use parking_lot::{Mutex, RwLock};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Listener, Manager, WebviewWindow};
use tokio::sync::mpsc::UnboundedReceiver;
use tokio::sync::watch;

pub use self::added::AddedHere;
pub use self::anime4k::{Applied, Preset};
use self::anime4k::{Drops, Facts};
use self::arriving::{Coming, Running};
pub use self::capture::{remove as remove_capture, small_of};
use self::fitted::Fit;
pub use self::fitted::Fitted;
pub use self::kinds::{KINDS as VIDEO_KINDS, is_video_name};
use self::lines::Known;
pub use self::lines::Lines;
pub use self::marks::{Chapter, MarkType, SkipMark};
use self::mpv::{Mpv, Signal};
use self::opened::{Habit, Owner};
pub use self::picture::Picture;
pub use self::sound::Dialogue;
pub use self::style::Style;
use self::surface::Surface;
use self::tracks::{Choice, Pick};
pub use self::tracks::{Track, TrackKind};
use super::control::{Control, Now, Seen};
use super::session::{Kept, Sitting};
use super::{Item, PlayerKind, captures, check, frames, item, name_of, start_of, watched_at};
use crate::db::Db;
use crate::engine::Torrent;
use crate::engine::arriving::{Begins, Found};
use crate::error::IpcError;
use crate::library::emit_changed;
use crate::lock::library_events_allowed;
use crate::settings::{Mode, Settings, SettingsStore};
use crate::sources::SourceEngine;

const EVENT: &str = "enten:watch";
const EVENT_OPEN: &str = "enten:open-video";
/// A file that has not opened by then does not.
const OPENS_WITHIN: Duration = Duration::from_secs(20);
const TICK: Duration = Duration::from_millis(250);
/// How often a video outside the Library is written down, and the battery looked at.
const SAVE_EVERY: Duration = Duration::from_secs(5);
/// mpv is asked this often whether it still answers, and is given up after so many misses in a row. One alone means nothing:
/// the computer may have slept in between.
const ANSWERS_WITHIN: Duration = Duration::from_secs(3);
const MISSES: u32 = 5;
const SLOWEST: f64 = 0.25;
const FASTEST: f64 = 4.0;
/// Sound and subtitles go this far ahead or behind.
const LATEST_MS: i64 = 60_000;
/// Shorter, and mpv would only jump.
const SHORTEST_LOOP_S: f64 = 0.2;
/// The video goes first: what is not marked is looked for once it runs.
const FINDS_AFTER: Duration = Duration::from_secs(3);
/// What a receiver can decode itself.
const UNTOUCHED: &str = "ac3,eac3,dts,dts-hd,truehd";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchState {
    pub file_id: Option<i64>,
    pub name: String,
    pub unit_id: Option<i64>,
    pub series_id: Option<i64>,
    pub paused: bool,
    /// Its last picture stands still.
    pub ended: bool,
    pub position_s: f64,
    pub duration_s: Option<f64>,
    /// Over 100: louder than the file.
    pub volume: f64,
    /// How far it goes.
    pub loudest: f64,
    pub muted: bool,
    pub speed: f64,
    pub delays: Delays,
    /// The part that plays again and again. With only A, B is still to come.
    pub r#loop: Loop,
    pub tracks: Vec<Track>,
    pub marks: Vec<SkipMark>,
    pub chapters: Vec<Chapter>,
    pub anime4k: Preset,
    pub picture: Shown,
    pub video: Option<Video>,
    pub sound: Sound,
    /// It is still being downloaded (F120).
    pub arriving: Option<Coming>,
}

/// In milliseconds. More: later than the picture.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Delays {
    pub audio: i64,
    pub subs: i64,
    /// That of the subtitles is only for this episode, and the series has another.
    pub only_here: bool,
    /// The subtitles that are shown were fitted to the sound.
    pub fitted: bool,
    /// A line is shown at its own time by this, plus the delay.
    pub stretch: f64,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Loop {
    pub from_s: Option<f64>,
    pub to_s: Option<f64>,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Shown {
    #[serde(flatten)]
    pub picture: Picture,
    /// The stripes of a recording are being taken out.
    pub cleaned: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Video {
    pub width: i64,
    pub height: i64,
    pub codec: String,
    pub hardware: bool,
    pub hdr: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Sound {
    /// Empty: the usual one.
    pub device: String,
    /// It goes to the receiver as it is in the file.
    pub untouched: bool,
    pub dialogue: Dialogue,
}

#[derive(Debug, Clone, Serialize)]
pub struct AudioDevice {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "do", rename_all = "lowercase", rename_all_fields = "camelCase")]
pub enum PlayerAction {
    Play,
    Pause,
    /// The next one is about to start, so this one counts as watched (F43).
    Finish,
    Seek {
        to_s: f64,
    },
    Volume {
        percent: f64,
    },
    Mute {
        on: bool,
    },
    /// Voices stand out from music and effects.
    Dialogue {
        level: Dialogue,
    },
    /// `once`: only for now, as while a key is held. Otherwise the series keeps it.
    Speed {
        rate: f64,
        #[serde(default)]
        once: bool,
    },
    /// More: later than the picture.
    Delay {
        of: TrackKind,
        ms: i64,
    },
    /// Whether the delay of the subtitles is only for this episode.
    OnlyHere {
        on: bool,
    },
    /// The subtitles that are shown go back to where they were before they were fitted.
    Unfit,
    /// One picture on or back. It stands still after that.
    Frame {
        forward: bool,
    },
    /// Plays from A to B again and again. Without both ends it goes on as usual.
    Loop {
        from_s: Option<f64>,
        to_s: Option<f64>,
    },
    Audio {
        track: Option<i64>,
    },
    Subs {
        track: Option<i64>,
    },
    /// How the subtitles look. The page keeps it in the settings.
    Style {
        style: Style,
    },
    /// All of it, also what stays the same. The series keeps it.
    Picture {
        picture: Picture,
    },
    Device {
        id: String,
    },
}

/// What to play: a file of the Library, or any video by its path.
#[derive(Debug, Clone)]
pub enum Target {
    File(i64),
    Path(PathBuf),
    /// A file of a download that still arrives, by the id of the download and its place in it.
    Arriving(i64, Option<u32>),
}

/// What plays now. Managed by Tauri.
#[derive(Clone, Default)]
pub struct Watching(Arc<Inner>);

/// A part of the window, in its own pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Place {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

impl Place {
    fn whole(width: i32, height: i32) -> Self {
        Self {
            x: 0,
            y: 0,
            width,
            height,
        }
    }

    /// Small enough to be a mistake, or larger than any screen.
    fn is_sane(self) -> bool {
        let side = 16..=16_384;
        side.contains(&self.width) && side.contains(&self.height)
    }
}

#[derive(Default)]
struct Inner {
    /// Starting and stopping take turns.
    turn: tokio::sync::Mutex<()>,
    /// Counts what was asked for. Whoever waits for a download gives up when it changes.
    asked: watch::Sender<u64>,
    now: Mutex<Option<Arc<Session>>>,
    /// The video Windows started Enten with, until the page asks.
    waiting: Mutex<Option<String>>,
    /// Where the mini-player is (F165). `None`: the video has the whole window.
    place: Mutex<Option<Place>>,
    /// A clip or a GIF is on its way.
    writes: tokio::sync::Mutex<()>,
    /// The files whose opening and ending are looked for now.
    finding: Mutex<HashSet<i64>>,
    /// How the window was before picture in picture.
    pip: tokio::sync::Mutex<Option<pip::Before>>,
}

struct Session {
    app: AppHandle,
    db: Db,
    mpv: Arc<Mpv>,
    surface: Surface,
    /// A download moves when it is filed.
    path: RwLock<PathBuf>,
    name: String,
    /// Empty: a video outside the Library, or one that is not in it yet.
    item: OnceLock<Item>,
    /// It began while it was still being downloaded.
    running: Option<Running>,
    /// The download is paused or waits in line.
    held: AtomicBool,
    /// `true` once the download is in the Library.
    filed: watch::Sender<bool>,
    marks: Mutex<Vec<SkipMark>>,
    anime4k: Mutex<Upscale>,
    picture: Mutex<Picture>,
    loud: Mutex<Loud>,
    rules: Rules,
    /// `true` once it should end.
    end: watch::Sender<bool>,
    /// `true` once all of it is over.
    over: watch::Sender<bool>,
    changed: AtomicBool,
    /// What the page was told last, without the position.
    told: Mutex<Value>,
    /// The user goes on to the next one.
    done: Arc<AtomicBool>,
    /// The page knows that the receiver does not take the sound as it is.
    decoded: AtomicBool,
    /// The delay of the subtitles is only for this file.
    only_here: AtomicBool,
    /// What the series had when it opened, in milliseconds.
    series_delay: i64,
    /// The delay of the subtitles that were not fitted to the sound, in milliseconds.
    plain_delay: AtomicI64,
    fits: Mutex<Vec<Fit>>,
    /// Every line of the subtitles that are shown, once they were read.
    known: Mutex<Option<Known>>,
    /// The file is read by a second player: one at a time.
    reads: tokio::sync::Mutex<()>,
    /// Where it was told to go, until it is there.
    aim: Mutex<Option<Aim>>,
}

/// A jump. In a recording (`.ts`, `.m2ts`) mpv can come out at the next whole picture, seconds after the moment that was
/// asked for. Then it has to begin to read earlier.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Aim {
    to_s: f64,
    since: Instant,
    /// How many of [`EARLIER_S`] were tried.
    tries: usize,
}

impl Aim {
    fn at(to_s: f64) -> Self {
        Self {
            to_s,
            since: Instant::now(),
            tries: 0,
        }
    }

    /// Whether it came out too late. What was played since does not count.
    fn missed(&self, position_s: f64, played_s: f64) -> bool {
        position_s > self.to_s + played_s + LATE_S
    }
}

/// How much earlier it begins to read, one after the other. Most recordings have a whole picture every second or two.
const EARLIER_S: [&str; 2] = ["3", "12"];
const LATE_S: f64 = 1.0;
/// mpv begins to jump within this.
const JUMPS_AFTER: Duration = Duration::from_millis(150);

struct Upscale {
    asked: Preset,
    applied: Preset,
    drops: Drops,
}

/// What is done to the sound beside mpv's own volume.
struct Loud {
    /// Over 100 mpv is at 100, and the rest is done by a filter.
    percent: f64,
    dialogue: Dialogue,
    /// The filters mpv has.
    filters: String,
}

#[derive(Debug, Clone, Copy)]
struct Rules {
    off_on_battery: bool,
    off_on_drops: bool,
    integrated: bool,
    /// Sound should go to the receiver as it is.
    untouched: bool,
    /// How loud it may get, in percent.
    loudest: f64,
}

fn flag(settings: &Settings, path: &str, default: bool) -> bool {
    look(settings, path)
        .and_then(Value::as_bool)
        .unwrap_or(default)
}

fn word(settings: &Settings, path: &str) -> String {
    look(settings, path)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_owned()
}

/// `player` is not a typed section, so what is needed is read here (`subtitles/preferAudio`).
fn look<'a>(settings: &'a Settings, path: &str) -> Option<&'a Value> {
    let mut parts = path.split('/');
    let first = settings.player.get(parts.next()?)?;
    parts.try_fold(first, |value, part| value.get(part))
}

fn languages(settings: &Settings, path: &str, default: &str) -> Vec<String> {
    match look(settings, path).and_then(Value::as_array) {
        Some(list) => list
            .iter()
            .filter_map(Value::as_str)
            .map(str::to_owned)
            .collect(),
        None => vec![default.to_owned()],
    }
}

/// How loud it may get. 100: not louder than the file.
fn loudest(settings: &Settings) -> f64 {
    let most = word(settings, "volumeBoostMax").parse().unwrap_or(150.0);
    if flag(settings, "audioUntouched", false) {
        100.0
    } else {
        f64::clamp(most, 100.0, sound::LOUDEST)
    }
}

fn volume_of(settings: &Settings) -> f64 {
    look(settings, "volume")
        .and_then(Value::as_f64)
        .unwrap_or(100.0)
        .clamp(0.0, loudest(settings))
}

fn seconds(ms: i64) -> String {
    format!("{:.3}", ms as f64 / 1000.0)
}

/// The options mpv starts with, without the window it draws in.
fn options(settings: &Settings) -> Vec<(&'static str, String)> {
    let volume = volume_of(settings).min(100.0);
    let hint = if word(settings, "hdr") == "sdr" {
        "no"
    } else {
        "auto"
    };
    let device = word(settings, "audioDevice");
    let mut options = vec![
        ("idle", "yes".into()),
        ("keep-open", "yes".into()),
        ("pause", "yes".into()),
        ("hwdec", "auto-safe".into()),
        ("osd-level", "0".into()),
        ("sub-auto", "exact".into()),
        ("volume-max", "100".into()),
        ("volume", volume.to_string()),
        ("target-colorspace-hint", hint.into()),
        (
            "audio-device",
            if device.is_empty() {
                "auto".into()
            } else {
                device
            },
        ),
        ("audio-fallback-to-null", "yes".into()),
        ("audio-client-name", "Enten".into()),
    ];
    let style = settings.player.get("subtitles");
    let style = style.and_then(|style| Style::deserialize(style).ok());
    options.extend(style.unwrap_or_default().options());
    if flag(settings, "audioUntouched", false) {
        options.push(("audio-spdif", UNTOUCHED.into()));
        options.push(("audio-exclusive", "yes".into()));
    }
    options
}

fn resources(app: &AppHandle) -> Result<PathBuf, IpcError> {
    if cfg!(not(windows)) {
        return Err(IpcError::new(
            "player_unsupported",
            "Enten's own player is only for Windows so far",
        ));
    }
    let folder = app
        .path()
        .resource_dir()
        .map_err(|e| IpcError::new("player_missing", e.to_string()))?;
    mpv::file(&folder)
        .ok_or_else(|| IpcError::new("player_missing", "libmpv did not come with this Enten"))
}

/// Whether this copy of Enten can play by itself.
pub fn available(app: &AppHandle) -> bool {
    resources(app).is_ok()
}

pub(super) async fn settings_of(app: &AppHandle) -> Result<Arc<Settings>, IpcError> {
    app.try_state::<SettingsStore>()
        .ok_or_else(|| IpcError::new("settings_io", "settings are not loaded"))?
        .get()
        .await
}

/// A path as it was given, checked: a video, on this computer or a share, that is there and is what its name says.
async fn video_at(path: &Path) -> Result<PathBuf, IpcError> {
    let text = path.to_string_lossy();
    let kind = || IpcError::new("video_kind", "Enten does not play that kind of file");
    if !path.is_absolute() || text.contains("://") || !is_video_name(path) {
        return Err(kind());
    }
    let path = PathBuf::from(text.strip_prefix(r"\\?\").unwrap_or(&text));
    if !tokio::fs::metadata(&path)
        .await
        .is_ok_and(|file| file.is_file())
    {
        return Err(IpcError::new("file_missing", "the file is not there"));
    }
    check(&path).await?;
    looks_right(&path).await?;
    Ok(path)
}

async fn looks_right(path: &Path) -> Result<(), IpcError> {
    let own = path.to_path_buf();
    let looked = tokio::task::spawn_blocking(move || kinds::is_video(&own)).await;
    match looked {
        Ok(Ok(true)) => Ok(()),
        Ok(Ok(false)) => Err(IpcError::new(
            "file_unsafe",
            "it is not the video its name says",
        )),
        _ => Err(IpcError::new("file_missing", "the file did not answer")),
    }
}

async fn in_library(db: &Db, path: &Path) -> Result<Option<i64>, IpcError> {
    // `files.path` compares with `ENTEN_PATH`.
    Ok(
        sqlx::query_scalar("SELECT id FROM files WHERE path = ?1 AND missing_at IS NULL")
            .bind(path.to_string_lossy().into_owned())
            .fetch_optional(&db.reader)
            .await?,
    )
}

impl Watching {
    /// Closes when Enten locks, and passes on what Windows opens.
    pub fn install(&self, app: &AppHandle) {
        let (own, handle) = (self.clone(), app.clone());
        app.listen("enten:lock-changed", move |event| {
            let locked = serde_json::from_str::<Value>(event.payload())
                .is_ok_and(|payload| payload["locked"] == Value::Bool(true));
            let Some(session) = own.current() else {
                // A download that is waited for would open its picture above the lock.
                if locked {
                    own.ask();
                }
                return;
            };
            let (own, app) = (own.clone(), handle.clone());
            tauri::async_runtime::spawn(async move {
                // Hidden first: that does not wait for mpv.
                session.surface.show(&app, !locked).await;
                if locked {
                    session.pause();
                    // The lock needs room for its keys.
                    own.whole(&app).await;
                }
            });
        });
        self.opened_with(app, std::env::args().skip(1));
    }

    /// A video among what Enten was started with. A second start hands its own over.
    pub fn opened_with(&self, app: &AppHandle, args: impl IntoIterator<Item = String>) {
        let video = args
            .into_iter()
            .find(|arg| Path::new(arg).is_absolute() && is_video_name(Path::new(arg)));
        if let Some(path) = video {
            self.offer(app, path);
        }
    }

    /// The page takes it with `player_opened_with`: at once, or after the unlock.
    pub fn offer(&self, app: &AppHandle, path: String) {
        *self.0.waiting.lock() = Some(path.clone());
        if library_events_allowed(app) {
            let _ = app.emit(EVENT_OPEN, serde_json::json!({ "path": path }));
        }
    }

    pub fn take_opened_with(&self) -> Option<String> {
        self.0.waiting.lock().take()
    }

    pub fn is_playing(&self) -> bool {
        self.current().is_some()
    }

    fn current(&self) -> Option<Arc<Session>> {
        self.0.now.lock().clone()
    }

    fn playing(&self) -> Result<Arc<Session>, IpcError> {
        self.current()
            .ok_or_else(|| IpcError::new("not_playing", "nothing plays"))
    }

    /// The mini-player is there, or the video has the whole window again. The next video starts in the same place.
    pub async fn place(&self, app: &AppHandle, part: Option<Place>) -> Result<(), IpcError> {
        if part.is_some_and(|part| !part.is_sane()) {
            return Err(IpcError::new("invalid_args", "no place for a video"));
        }
        *self.0.place.lock() = part;
        if let Some(session) = self.current() {
            session.surface.place(app, part).await;
        }
        Ok(())
    }

    /// The main window has a new size. On the main thread. The mini-player is moved by the page.
    pub fn resized(&self, width: u32, height: u32) {
        if self.0.place.lock().is_none()
            && let Some(session) = self.current()
            && let (Ok(width), Ok(height)) = (width.try_into(), height.try_into())
        {
            session.surface.fit(Place::whole(width, height));
        }
    }

    /// The window goes to the tray.
    pub fn pause(&self) {
        if let Some(session) = self.current() {
            session.pause();
        }
    }

    pub async fn start(
        &self,
        app: &AppHandle,
        db: &Db,
        target: Target,
        start_s: Option<f64>,
    ) -> Result<WatchState, IpcError> {
        let mut asked = self.ask();
        // What was playing closes at once. The rest may take a while, and whatever is asked for next comes first.
        if let Target::Arriving(..) = target {
            let _turn = self.0.turn.lock().await;
            self.finish().await;
        }
        let (target, running) = match target {
            Target::Arriving(id, index) => {
                match arriving::begin(app, db, (id, index), &mut asked).await? {
                    Found::Filed(file) => (Target::File(file), None),
                    Found::Arriving(arrival) => (
                        Target::Path(arrival.path.clone()),
                        Some(Running::new(*arrival)),
                    ),
                }
            }
            target => (target, None),
        };
        let _turn = self.0.turn.lock().await;
        self.finish().await;
        let library = resources(app)?;
        let settings = settings_of(app).await?;
        let file_id = match &target {
            Target::File(id) => Some(*id),
            Target::Path(path) if running.is_none() => in_library(db, path).await?,
            _ => None,
        };
        let (path, item) = match (file_id, target) {
            (Some(id), _) => {
                let item = item(db, id, settings.hide18()).await?;
                check(&item.path).await?;
                looks_right(&item.path).await?;
                (item.path.clone(), Some(item))
            }
            (None, Target::Path(path)) if running.is_some() => (path, None),
            (None, Target::Path(path)) => (video_at(&path).await?, None),
            (None, Target::File(_) | Target::Arriving(..)) => {
                return Err(IpcError::new("not_found", "no such file"));
            }
        };
        let mark = watched_at(&settings);
        let (left_at, picks) = match &item {
            Some(item) => {
                let picks = opened::of(db, owner_of(item)).await?;
                (start_of(item, mark), picks)
            }
            None => {
                let left = opened::open(db, &path).await?;
                let series = running
                    .as_ref()
                    .and_then(|running| running.arrival.series_id);
                match series {
                    Some(series) => {
                        let picks = opened::of(db, Owner::Series(series)).await?;
                        (left.position_s, picks)
                    }
                    None => (left.position_s, left.picks),
                }
            }
        };
        let own_delay = match file_id {
            Some(id) => opened::delay_of_file(db, id).await?,
            None => None,
        };
        let series_delay = picks.sub_delay_ms.unwrap_or(0);
        let plain_delay = own_delay.unwrap_or(series_delay);
        let fits = match file_id {
            Some(id) => opened::fits_of_file(db, id).await?,
            None => opened::fits(db, &path).await?,
        };
        let start = start_s
            .filter(|start| start.is_finite() && *start >= 0.0)
            .unwrap_or(left_at);

        let surface = Surface::open(app).await?;
        let place = *self.0.place.lock();
        if place.is_some() {
            surface.place(app, place).await;
        }
        let picture = picks.picture.unwrap_or_default().sane();
        let mut options = options(&settings);
        options.extend(picture.options());
        options.extend([
            ("wid", surface.number().to_string()),
            ("vo", "gpu-next".into()),
            ("gpu-context", "d3d11".into()),
            ("start", format!("{start:.3}")),
            ("speed", picks.speed.unwrap_or(1.0).to_string()),
            ("audio-delay", seconds(picks.audio_delay_ms.unwrap_or(0))),
            ("sub-delay", seconds(plain_delay)),
        ]);
        if running.is_some() {
            options.extend(arriving::options());
        }
        // Loading the library the first time takes a moment.
        let made = tokio::task::spawn_blocking(move || Mpv::new(&library, &options)).await;
        let (mpv, mut signals) = match made {
            Ok(Ok(made)) => made,
            failed => {
                surface.close(app).await;
                return Err(match failed {
                    Ok(Err(e)) => e,
                    _ => IpcError::new("player_failed", "libmpv did not start"),
                });
            }
        };
        let opens = async {
            let address = running
                .as_ref()
                .map_or_else(|| path.to_string_lossy().into_owned(), Running::address);
            match &running {
                Some(running) => {
                    mpv.serve(running.supply())?;
                    // It waits for what it needs of the download.
                    tokio::select! {
                        opened = loaded(&mpv, &address, &mut signals) => opened,
                        _ = asked.changed() => Err(IpcError::new("cancelled", "it was left before it began")),
                    }
                }
                None => tokio::time::timeout(OPENS_WITHIN, loaded(&mpv, &address, &mut signals))
                    .await
                    .unwrap_or_else(|_| {
                        Err(IpcError::new(
                            "player_failed",
                            "the file did not open in time",
                        ))
                    }),
            }
        };
        if let Err(e) = opens.await {
            mpv.close();
            while signals.recv().await.is_some() {}
            surface.close(app).await;
            return Err(e);
        }
        let name = item.as_ref().map_or_else(
            || {
                path.file_stem()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into_owned()
            },
            name_of,
        );
        let asked = look(&settings, "anime4k/preset")
            .and_then(|preset| Preset::deserialize(preset).ok())
            .unwrap_or_default();
        let session = Arc::new(Session {
            app: app.clone(),
            db: db.clone(),
            mpv,
            surface,
            path: RwLock::new(path),
            name,
            item: item.map(OnceLock::from).unwrap_or_default(),
            running,
            held: AtomicBool::new(false),
            filed: watch::Sender::new(false),
            marks: Mutex::default(),
            anime4k: Mutex::new(Upscale {
                asked,
                applied: Preset::Off,
                drops: Drops::new(Instant::now()),
            }),
            picture: Mutex::new(picture),
            loud: Mutex::new(Loud {
                percent: volume_of(&settings),
                dialogue: look(&settings, "dialogue")
                    .and_then(|level| Dialogue::deserialize(level).ok())
                    .unwrap_or_default(),
                filters: String::new(),
            }),
            rules: Rules {
                off_on_battery: flag(&settings, "anime4k/offOnBattery", true),
                off_on_drops: flag(&settings, "anime4k/offOnDrops", true),
                integrated: gpu::is_integrated(),
                untouched: flag(&settings, "audioUntouched", false),
                loudest: loudest(&settings),
            },
            end: watch::Sender::new(false),
            over: watch::Sender::new(false),
            changed: AtomicBool::new(false),
            told: Mutex::default(),
            done: Arc::default(),
            decoded: AtomicBool::new(false),
            only_here: AtomicBool::new(own_delay.is_some()),
            series_delay,
            plain_delay: AtomicI64::new(plain_delay),
            fits: Mutex::new(fits),
            known: Mutex::default(),
            reads: tokio::sync::Mutex::default(),
            aim: Mutex::new((start > 0.0).then(|| Aim::at(start))),
        });
        if session.item.get().is_none() {
            let added = opened::subtitles(db, &session.file())
                .await
                .unwrap_or_default();
            session.bring_back(added).await;
        }
        let prefer = |path, default| languages(&settings, path, default);
        session.pick_tracks(
            picks.audio.as_ref(),
            picks.subs.as_ref(),
            &prefer("subtitles/preferAudio", "ja"),
            &prefer("subtitles/preferSubs", "en"),
            flag(&settings, "subtitles/preferFull", true),
        );
        if let Err(e) = session.retime() {
            tracing::warn!(error = %e.message, "the subtitles stay at their usual time");
        }
        session.read_marks().await;
        session.shape_sound();
        session.upscale(asked);
        *self.0.now.lock() = Some(Arc::clone(&session));
        crate::desktop::page::settle(app);
        self.run(&session, signals, &settings, mark, start);
        // From here on the lock finds it. Before, it did not.
        if library_events_allowed(app) {
            let _ = session.mpv.set("pause", "no");
        } else {
            session.surface.show(app, false).await;
        }
        Ok(session.state())
    }

    /// Everything that goes on beside it until it ends.
    fn run(
        &self,
        session: &Arc<Session>,
        signals: UnboundedReceiver<Signal>,
        settings: &Settings,
        mark: f64,
        start: f64,
    ) {
        let kept = tauri::async_runtime::spawn(Arc::clone(session).keep(settings, mark, start));
        let ticks = tauri::async_runtime::spawn(Arc::clone(session).tick());
        let goes_along = tauri::async_runtime::spawn(Arc::clone(session).accompany());
        let own = Arc::clone(session);
        let jumps = tauri::async_runtime::spawn(async move {
            if let Some(running) = &own.running {
                running.jumps(&own.mpv).await;
            }
        });
        let (own, session) = (self.clone(), Arc::clone(session));
        tauri::async_runtime::spawn(async move {
            let mpv = Arc::clone(&session.mpv);
            let ask = move || {
                mpv.is("pause");
            };
            tokio::select! {
                // mpv has closed, by itself or because it was asked to.
                () = session.listen(signals) => {
                    session.end.send_replace(true);
                    let _ = kept.await;
                }
                // It hangs, as when the graphics driver goes away. What it was in the middle of stays behind; where the
                // video was is known to within `SAVE_EVERY`.
                () = silent(ask, ANSWERS_WITHIN) => {
                    tracing::warn!("libmpv does not answer any more, so the video is closed without it");
                    session.end.send_replace(true);
                    kept.abort();
                }
            }
            ticks.abort();
            goes_along.abort();
            jumps.abort();
            session.surface.close(&session.app).await;
            own.0.now.lock().take();
            crate::desktop::page::settle(&session.app);
            let _ = session.app.emit(EVENT, Value::Null);
            session.over.send_replace(true);
        });
    }

    /// Whoever waits for a download gives up, and the next one can.
    fn ask(&self) -> watch::Receiver<u64> {
        self.0.asked.send_modify(|asked| *asked += 1);
        self.0.asked.subscribe()
    }

    async fn finish(&self) {
        let Some(session) = self.current() else {
            return;
        };
        session.end.send_replace(true);
        let mut over = session.over.subscribe();
        let _ = over.wait_for(|over| *over).await;
    }

    /// Answers once the position is written.
    pub async fn stop(&self, app: &AppHandle) {
        self.ask();
        let _turn = self.0.turn.lock().await;
        self.finish().await;
        *self.0.place.lock() = None;
        self.whole(app).await;
    }

    /// Never on the main thread: mpv may take its time, and the window would stand still.
    pub async fn state(&self) -> Option<WatchState> {
        let session = self.current()?;
        tokio::task::spawn_blocking(move || session.state())
            .await
            .ok()
    }

    pub async fn act(&self, action: PlayerAction) -> Result<(), IpcError> {
        let session = self.playing()?;
        let mpv = &session.mpv;
        let sane = |value: f64, from: f64, to: f64| {
            value
                .is_finite()
                .then(|| value.clamp(from, to).to_string())
                .ok_or_else(|| IpcError::new("invalid_args", "that is no number"))
        };
        match action {
            PlayerAction::Play => mpv.set("pause", "no"),
            PlayerAction::Pause => mpv.set("pause", "yes"),
            PlayerAction::Finish => {
                session.done.store(true, Ordering::Relaxed);
                Ok(())
            }
            PlayerAction::Seek { to_s } => {
                let end = mpv.number("duration").unwrap_or(f64::MAX);
                session.go(&sane(to_s, 0.0, end)?)
            }
            PlayerAction::Volume { percent } => {
                let percent = sane(percent, 0.0, session.rules.loudest)?;
                session.set_volume(percent.parse().unwrap_or(100.0))
            }
            PlayerAction::Dialogue { level } => {
                session.loud.lock().dialogue = level;
                session.shape_sound();
                session.changed.store(true, Ordering::Relaxed);
                Ok(())
            }
            PlayerAction::Mute { on } => mpv.set("mute", if on { "yes" } else { "no" }),
            PlayerAction::Speed { rate, once } => {
                let rate = sane(rate, SLOWEST, FASTEST)?;
                mpv.set("speed", &rate)?;
                match rate.parse() {
                    Ok(rate) if !once => session.habit(Habit::Speed(rate)).await,
                    _ => Ok(()),
                }
            }
            PlayerAction::Delay { of, ms } => {
                let ms = ms.clamp(-LATEST_MS, LATEST_MS);
                match of {
                    TrackKind::Audio => mpv.set("audio-delay", &seconds(ms))?,
                    TrackKind::Subs => {
                        let tracks = session.tracks();
                        let shown = tracks
                            .iter()
                            .find(|track| track.kind == of && track.selected);
                        // What was fitted is only moved a little.
                        if let (Some(fit), Some(shown)) = (session.fit(&tracks), shown) {
                            let moved = Fitted {
                                ms,
                                stretch: fit.stretch,
                            };
                            return session.set_fit(shown, Some(moved)).await;
                        }
                        session.plain_delay.store(ms, Ordering::Relaxed);
                        mpv.set("sub-delay", &seconds(ms))?;
                    }
                }
                match session.own_file(of) {
                    Some(file_id) => opened::delay_file(&session.db, file_id, Some(ms)).await,
                    None => session.habit(Habit::Delay(of, ms)).await,
                }
            }
            PlayerAction::OnlyHere { on } => session.only_here(on).await,
            PlayerAction::Unfit => {
                let (_, shown) = session.written()?;
                session.set_fit(&shown, None).await
            }
            PlayerAction::Frame { forward } => {
                mpv.command(&[if forward {
                    "frame-step"
                } else {
                    "frame-back-step"
                }])?;
                // While it stands still, nothing else tells where it is.
                session.changed.store(true, Ordering::Relaxed);
                Ok(())
            }
            PlayerAction::Loop { from_s, to_s } => {
                let end = mpv.number("duration").unwrap_or(f64::MAX);
                let place = |at: Option<f64>| match at {
                    Some(at) => sane(at, 0.0, end),
                    None => Ok("no".into()),
                };
                let (from, to) = (place(from_s)?, place(to_s)?);
                if let (Some(from), Some(to)) = (from_s, to_s)
                    && to - from < SHORTEST_LOOP_S
                {
                    return Err(IpcError::new("invalid_args", "B comes after A"));
                }
                mpv.set("ab-loop-a", &from)?;
                mpv.set("ab-loop-b", &to)?;
                // mpv only goes back as it passes B, and B is mostly where it is now.
                let past = mpv.number("time-pos").is_some_and(|now| Some(now) >= to_s);
                if from_s.is_some() && to_s.is_some() && past {
                    return session.go(&from);
                }
                Ok(())
            }
            PlayerAction::Audio { track } => session.pick(TrackKind::Audio, track).await,
            PlayerAction::Subs { track } => session.pick(TrackKind::Subs, track).await,
            PlayerAction::Style { style } => style
                .options()
                .iter()
                .try_for_each(|(name, value)| mpv.set(name, value)),
            PlayerAction::Picture { picture } => {
                let picture = picture.sane();
                picture
                    .options()
                    .iter()
                    .try_for_each(|(name, value)| mpv.set(name, value))?;
                *session.picture.lock() = picture;
                session.changed.store(true, Ordering::Relaxed);
                session.habit(Habit::Picture(picture)).await
            }
            PlayerAction::Device { id } => {
                mpv.set("audio-device", if id.is_empty() { "auto" } else { &id })
            }
        }
    }

    /// The window is as it was before picture in picture.
    async fn whole(&self, app: &AppHandle) {
        if let Err(e) = self.set_pip(app, false).await {
            tracing::warn!(error = %e.message, "putting the window back failed");
        }
    }

    /// Enten's window becomes small, over the others, and is put back. It goes on with the next episode.
    pub async fn set_pip(&self, app: &AppHandle, on: bool) -> Result<(), IpcError> {
        let mut before = self.0.pip.lock().await;
        if !on {
            return match before.take() {
                Some(before) => pip::close(app, before).await,
                None => Ok(()),
            };
        }
        if before.is_none() {
            let session = self.playing()?;
            let picture = tokio::task::spawn_blocking(move || {
                let number = |name| session.mpv.number(name).unwrap_or(0.0);
                (number("video-params/dw"), number("video-params/dh"))
            });
            let picture = picture
                .await
                .map_err(|e| IpcError::new("internal", e.to_string()))?;
            *before = Some(pip::open(app, picture).await?);
        }
        Ok(())
    }

    pub async fn anime4k(&self, preset: Preset) -> Result<Applied, IpcError> {
        let session = self.playing()?;
        tokio::task::spawn_blocking(move || session.upscale(preset))
            .await
            .map_err(|e| IpcError::new("internal", e.to_string()))
    }

    /// The marks changed for an episode. What plays reads them again.
    async fn marks_of(&self, db: &Db, unit_id: i64) -> Result<Vec<SkipMark>, IpcError> {
        if let Some(session) = self.current()
            && session.unit() == Some(unit_id)
        {
            session.read_marks().await;
            session.tell();
            return Ok(session.marks.lock().clone());
        }
        marks::known_of(db, unit_id).await
    }

    pub async fn set_mark(
        &self,
        db: &Db,
        unit_id: i64,
        kind: MarkType,
        start_s: f64,
        end_s: f64,
    ) -> Result<Vec<SkipMark>, IpcError> {
        marks::set(db, unit_id, kind, start_s, end_s).await?;
        self.marks_of(db, unit_id).await
    }

    pub async fn clear_mark(
        &self,
        db: &Db,
        unit_id: i64,
        kind: MarkType,
    ) -> Result<Vec<SkipMark>, IpcError> {
        marks::clear(db, unit_id, kind).await?;
        self.marks_of(db, unit_id).await
    }

    /// The user says whether the part that was found is the opening, or the ending.
    pub async fn answer_mark(
        &self,
        db: &Db,
        unit_id: i64,
        kind: MarkType,
        yes: Option<bool>,
    ) -> Result<Vec<SkipMark>, IpcError> {
        marks::answer(db, unit_id, kind, yes).await?;
        self.marks_of(db, unit_id).await
    }

    /// Looks for the opening and the ending of what plays, beside it. The page hears of them with `enten:watch`.
    ///
    /// `private`: nothing is asked elsewhere, as while Enten is incognito.
    pub async fn find_marks(
        &self,
        app: &AppHandle,
        db: &Db,
        private: bool,
    ) -> Result<(), IpcError> {
        let session = self.playing()?;
        let settings = settings_of(app).await?;
        if word(&settings, "skip/mode") == "off" {
            return Ok(());
        }
        let Some(file_id) = session.item.get().map(|item| item.file_id) else {
            return Ok(());
        };
        let asks = flag(&settings, "skip/aniskip", false) && !private;
        let Some(episode) = find::of_file(db, file_id).await? else {
            return Ok(());
        };
        let search = find::Search {
            db: db.clone(),
            watching: self.clone(),
            session,
            episode,
            library: resources(app)?,
            client: asks.then(|| app.state::<SourceEngine>().http().client()),
            hears: flag(&settings, "skip/detect", true),
        };
        if !self.0.finding.lock().insert(file_id) {
            return Ok(());
        }
        let own = self.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(FINDS_AFTER).await;
            if let Err(e) = search.run().await {
                tracing::warn!(error = %e.message, "looking for the opening failed");
            }
            own.0.finding.lock().remove(&file_id);
        });
        Ok(())
    }

    pub async fn audio_devices(&self, app: &AppHandle) -> Result<Vec<AudioDevice>, IpcError> {
        if let Some(session) = self.current() {
            return Ok(devices(&session.mpv));
        }
        let library = resources(app)?;
        tokio::task::spawn_blocking(move || {
            let (mpv, _signals) =
                Mpv::new(&library, &[("vo", "null".into()), ("idle", "yes".into())])?;
            let found = devices(&mpv);
            mpv.close();
            Ok(found)
        })
        .await
        .map_err(|e| IpcError::new("internal", e.to_string()))?
    }
}

/// With Enten's window, on the main thread: windows belong to the one that made them, and only it answers for them.
async fn on_window<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&WebviewWindow) -> T + Send + 'static,
) -> Result<T, IpcError> {
    let failed = |e: String| IpcError::new("player_failed", format!("no window: {e}"));
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| failed("Enten has none".into()))?;
    let (tell, told) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = tell.send(work(&window));
    })
    .map_err(|e| failed(e.to_string()))?;
    told.await.map_err(|e| failed(e.to_string()))
}

/// What a file that still arrives begins with.
pub(crate) fn begins_with(path: &Path) -> std::io::Result<Begins> {
    kinds::begins_with(path)
}

/// As if a video outside the Library had been left there.
#[cfg(test)]
pub(crate) async fn left_at(db: &Db, path: &Path, position_s: f64, duration_s: f64) {
    opened::open(db, path).await.unwrap();
    opened::note(db, path, position_s, duration_s)
        .await
        .unwrap();
}

/// A download was filed: where it was left while it arrived goes to its episodes (F120).
pub(crate) async fn filed(app: Option<&AppHandle>, db: &Db, torrent: &Torrent, root: &Path) {
    let playing = app
        .and_then(|app| app.try_state::<Watching>())
        .and_then(|watching| watching.current())
        .map(|session| session.file());
    if let Err(e) = arriving::keep_places(app, db, torrent, root, playing).await {
        tracing::warn!(id = torrent.id, error = %e.message, "keeping where a download was left failed");
    }
}

/// A download was removed (F120).
pub(crate) async fn removed(db: &Db, torrent: &Torrent) {
    if let Err(e) = arriving::forget_places(db, torrent).await {
        tracing::warn!(id = torrent.id, error = %e.message, "forgetting where a download was left failed");
    }
}

/// Forgets the videos outside the Library.
pub async fn forget_opened(db: &Db) -> Result<(), IpcError> {
    opened::forget(db).await
}

fn devices(mpv: &Mpv) -> Vec<AudioDevice> {
    #[derive(Deserialize)]
    struct Listed {
        name: String,
        description: String,
    }
    let listed: Vec<Listed> = mpv
        .get("audio-device-list")
        .and_then(|list| serde_json::from_str(&list).ok())
        .unwrap_or_default();
    listed
        .into_iter()
        .filter(|one| one.name.starts_with("wasapi/"))
        .map(|one| AudioDevice {
            id: one.name,
            name: one.description,
        })
        .collect()
}

/// Until `ask` stays without an answer. Each question has a thread of its own, so it holds up nothing else.
async fn silent(ask: impl Fn() + Clone + Send + 'static, within: Duration) {
    loop {
        let mut answer = tokio::task::spawn_blocking(ask.clone());
        let mut missed = 0;
        while tokio::time::timeout(within, &mut answer).await.is_err() {
            missed += 1;
            if missed == MISSES {
                return;
            }
        }
        tokio::time::sleep(within).await;
    }
}

async fn loaded(
    mpv: &Mpv,
    address: &str,
    signals: &mut UnboundedReceiver<Signal>,
) -> Result<(), IpcError> {
    mpv.command(&["loadfile", address])?;
    while let Some(signal) = signals.recv().await {
        match signal {
            Signal::Loaded => return Ok(()),
            Signal::Failed(e) => return Err(IpcError::new("player_failed", e)),
            Signal::Changed => {}
        }
    }
    Err(IpcError::new("player_failed", "libmpv closed"))
}

/// An episode goes by its series, any other file of the Library by itself.
fn owner_of(item: &Item) -> Owner {
    let own = Owner::File(item.file_id);
    item.series_id.map_or(own, Owner::Series)
}

/// Where mpv is, for [`Sitting`].
pub(super) struct Inside {
    mpv: Arc<Mpv>,
}

impl Inside {
    pub fn look(&self) -> Seen {
        match (self.mpv.number("time-pos"), self.mpv.number("duration")) {
            (Some(position_s), Some(duration_s)) if duration_s > 0.0 => Seen::At(Now {
                position_s: position_s.max(0.0),
                duration_s,
                paused: self.mpv.is("pause"),
            }),
            _ => Seen::Silent,
        }
    }

    pub async fn picture(&self, path: PathBuf) -> Option<()> {
        let mpv = Arc::clone(&self.mpv);
        tokio::task::spawn_blocking(move || {
            mpv.command(&[
                "no-osd",
                "screenshot-to-file",
                &path.to_string_lossy(),
                "video",
            ])
            .ok()
        })
        .await
        .ok()?
    }
}

impl Session {
    /// Does not wait for it.
    fn pause(&self) {
        let mpv = Arc::clone(&self.mpv);
        tauri::async_runtime::spawn_blocking(move || {
            let _ = mpv.set("pause", "yes");
        });
    }

    fn unit(&self) -> Option<i64> {
        self.item.get()?.units.first().copied()
    }

    /// Also of a download that is not filed yet.
    fn series(&self) -> Option<i64> {
        match self.item.get() {
            Some(item) => item.series_id,
            None => self.running.as_ref()?.arrival.series_id,
        }
    }

    /// Whose way of watching it is. `None`: a video outside the Library, which has its own.
    fn owner(&self) -> Option<Owner> {
        match self.item.get() {
            Some(item) => Some(owner_of(item)),
            None => self.series().map(Owner::Series),
        }
    }

    fn file(&self) -> PathBuf {
        self.path.read().clone()
    }

    fn state(&self) -> WatchState {
        let mpv = &self.mpv;
        let number = |name| mpv.number(name);
        let ms = |seconds: Option<f64>| (seconds.unwrap_or(0.0) * 1000.0).round() as i64;
        // On its own: a lock taken inside the value below is held until all of it is there.
        let (volume, dialogue) = {
            let loud = self.loud.lock();
            (loud.percent, loud.dialogue)
        };
        let picture = *self.picture.lock();
        let tracks = self.tracks();
        let size = number("video-params/w").zip(number("video-params/h"));
        WatchState {
            file_id: self.item.get().map(|item| item.file_id),
            name: self.name.clone(),
            unit_id: self.unit(),
            series_id: self.series(),
            paused: mpv.is("pause"),
            ended: self.is_over(),
            position_s: number("time-pos").unwrap_or(0.0).max(0.0),
            duration_s: number("duration"),
            volume,
            loudest: self.rules.loudest,
            muted: mpv.is("mute"),
            speed: number("speed").unwrap_or(1.0),
            delays: Delays {
                audio: ms(number("audio-delay")),
                subs: ms(number("sub-delay")),
                only_here: self.only_here.load(Ordering::Relaxed),
                fitted: self.fit(&tracks).is_some(),
                stretch: number("sub-speed").unwrap_or(1.0),
            },
            r#loop: Loop {
                from_s: number("ab-loop-a"),
                to_s: number("ab-loop-b"),
            },
            tracks,
            marks: self.marks.lock().clone(),
            chapters: self.chapters(),
            anime4k: self.anime4k.lock().applied,
            picture: Shown {
                picture,
                cleaned: mpv.is("deinterlace-active"),
            },
            video: size.map(|(width, height)| Video {
                width: width as i64,
                height: height as i64,
                codec: mpv.get("video-format").unwrap_or_default(),
                hardware: mpv
                    .get("hwdec-current")
                    .is_some_and(|by| !by.is_empty() && by != "no"),
                hdr: self.hdr(),
            }),
            sound: Sound {
                device: mpv
                    .get("audio-device")
                    .filter(|id| id != "auto")
                    .unwrap_or_default(),
                untouched: mpv
                    .get("audio-out-params/format")
                    .is_some_and(|format| format.starts_with("spdif")),
                dialogue,
            },
            arriving: self.coming(),
        }
    }

    fn hdr(&self) -> bool {
        matches!(
            self.mpv.get("video-params/gamma").as_deref(),
            Some("pq" | "hlg")
        )
    }

    fn tracks(&self) -> Vec<Track> {
        tracks::read(&self.mpv.get("track-list").unwrap_or_default())
    }

    fn chapters(&self) -> Vec<Chapter> {
        marks::chapters(&self.mpv.get("chapter-list").unwrap_or_default())
    }

    /// mpv says of some values that they may have changed with every picture. Only the position goes then.
    fn tell(&self) {
        if !library_events_allowed(&self.app) {
            return;
        }
        let state = self.state();
        let position = serde_json::json!({ "positionS": state.position_s });
        let Ok(all) = serde_json::to_value(state) else {
            return;
        };
        let mut rest = all.clone();
        if let Some(rest) = rest.as_object_mut() {
            rest.remove("positionS");
        }
        let same = std::mem::replace(&mut *self.told.lock(), rest.clone()) == rest;
        let _ = self.app.emit(EVENT, if same { position } else { all });
    }

    fn pick_tracks(
        &self,
        audio: Option<&Pick>,
        subs: Option<&Pick>,
        prefer_audio: &[String],
        prefer_subs: &[String],
        full: bool,
    ) {
        let tracks = self.tracks();
        for (kind, property, pick, prefer) in [
            (TrackKind::Audio, "aid", audio, prefer_audio),
            (TrackKind::Subs, "sid", subs, prefer_subs),
        ] {
            let result = match tracks::choose(
                &tracks,
                kind,
                pick,
                prefer,
                full || kind == TrackKind::Audio,
            ) {
                Choice::Leave => Ok(()),
                Choice::Off => self.mpv.set(property, "no"),
                Choice::Track(id) => self.mpv.set(property, &id.to_string()),
            };
            if let Err(e) = result {
                tracing::warn!(error = %e.message, property, "picking a track failed");
            }
        }
    }

    /// The user picked a track. The next episode gets the same.
    async fn pick(&self, kind: TrackKind, track: Option<i64>) -> Result<(), IpcError> {
        let tracks = self.tracks();
        let found = tracks
            .iter()
            .find(|one| one.kind == kind && Some(one.id) == track);
        if track.is_some() && found.is_none() {
            return Err(IpcError::new("invalid_args", "the video has no such track"));
        }
        let property = match kind {
            TrackKind::Audio => "aid",
            TrackKind::Subs => "sid",
        };
        self.mpv.set(
            property,
            &track.map_or_else(|| "no".into(), |id| id.to_string()),
        )?;
        if kind == TrackKind::Subs {
            self.retime()?;
        }
        let Some(pick) = Pick::of(found) else {
            return Ok(());
        };
        match self.owner() {
            Some(owner) => opened::picked_of(&self.db, owner, kind, &pick).await,
            None => opened::picked(&self.db, &self.file(), kind, &pick).await,
        }
    }

    /// The file, when this delay is only for it.
    fn own_file(&self, of: TrackKind) -> Option<i64> {
        let only = of == TrackKind::Subs && self.only_here.load(Ordering::Relaxed);
        self.item.get().filter(|_| only).map(|item| item.file_id)
    }

    /// The delay there is now is only for this episode, and the series has what it had before. Or it is for all of them.
    async fn only_here(&self, on: bool) -> Result<(), IpcError> {
        let Some(item) = self.item.get().filter(|item| item.series_id.is_some()) else {
            return Err(IpcError::new(
                "invalid_args",
                "it is no episode of a series",
            ));
        };
        if self.only_here.swap(on, Ordering::Relaxed) == on {
            return Ok(());
        }
        let now = self.plain_delay.load(Ordering::Relaxed);
        let (own, series) = if on {
            (Some(now), self.series_delay)
        } else {
            (None, now)
        };
        opened::delay_file(&self.db, item.file_id, own).await?;
        self.habit(Habit::Delay(TrackKind::Subs, series)).await?;
        self.changed.store(true, Ordering::Relaxed);
        Ok(())
    }

    /// The next episode is watched the same way, or this file the next time.
    async fn habit(&self, habit: Habit) -> Result<(), IpcError> {
        match self.owner() {
            Some(owner) => opened::habit_of(&self.db, owner, habit).await,
            None => opened::habit(&self.db, &self.file(), habit).await,
        }
    }

    fn set_volume(&self, percent: f64) -> Result<(), IpcError> {
        let layout = self.layout();
        let there = {
            let mut loud = self.loud.lock();
            loud.percent = percent;
            let now = sound::filters(percent, loud.dialogue, &layout);
            !now.is_empty() && !loud.filters.is_empty()
        };
        self.mpv.set("volume", &percent.min(100.0).to_string())?;
        if there {
            // The filter is there already: only its number changes, so nothing is heard of it.
            let gain = format!("{:.4}", sound::gain(percent));
            let words = ["af-command", sound::LABEL, "volume", &gain, sound::GAIN];
            self.mpv.command(&words)?;
            let mut loud = self.loud.lock();
            loud.filters = sound::filters(percent, loud.dialogue, &layout);
        } else {
            self.shape_sound();
        }
        self.changed.store(true, Ordering::Relaxed);
        Ok(())
    }

    /// The channels of the file: "stereo", "5.1(side)".
    fn layout(&self) -> String {
        self.mpv.get("audio-params/channels").unwrap_or_default()
    }

    /// Gives mpv the filters the sound needs, when it has others.
    fn shape_sound(&self) {
        // What goes to a receiver as it is cannot be shaped.
        if self.rules.untouched {
            return;
        }
        let mut loud = self.loud.lock();
        let filters = sound::filters(loud.percent, loud.dialogue, &self.layout());
        if filters == loud.filters {
            return;
        }
        match self.mpv.set("af", &filters) {
            Ok(()) => loud.filters = filters,
            Err(e) => tracing::warn!(error = %e.message, "shaping the sound failed"),
        }
    }

    async fn read_marks(&self) {
        let duration = self.mpv.number("duration").unwrap_or(0.0);
        let chapters = self.chapters();
        let known = match self.unit() {
            Some(unit) => marks::known_of(&self.db, unit).await.unwrap_or_else(|e| {
                tracing::warn!(error = %e.message, "reading the marks of an episode failed");
                Vec::new()
            }),
            None => Vec::new(),
        };
        *self.marks.lock() =
            marks::joined(marks::from_chapters(&chapters, duration), known, duration);
    }

    /// They are read again, and the page hears of it.
    async fn marks_changed(&self) {
        self.read_marks().await;
        self.changed.store(true, Ordering::Relaxed);
    }

    /// Neither the file nor anybody else says where it is. A mark of an earlier episode is only a guess.
    fn missing(&self) -> Vec<MarkType> {
        let marks = self.marks.lock();
        let is_there = |kind| marks.iter().any(|mark| mark.kind == kind && !mark.guessed);
        [MarkType::Op, MarkType::Ed]
            .into_iter()
            .filter(|kind| !is_there(*kind))
            .collect()
    }

    fn facts(&self) -> Facts {
        Facts {
            height: self.mpv.number("video-params/h").unwrap_or(0.0) as i64,
            hdr: self.hdr(),
            on_battery: crate::engine::on_battery(),
            off_on_battery: self.rules.off_on_battery,
            integrated: self.rules.integrated,
        }
    }

    /// The user asked for a preset.
    fn upscale(&self, asked: Preset) -> Applied {
        self.anime4k.lock().asked = asked;
        let applied = anime4k::allowed(asked, self.facts());
        self.apply(applied.applied);
        applied
    }

    fn apply(&self, preset: Preset) {
        let mut now = self.anime4k.lock();
        if now.applied == preset {
            return;
        }
        let folder = self
            .app
            .path()
            .app_data_dir()
            .map(|dir| dir.join("player").join("anime4k"));
        let files = folder
            .map_err(|e| e.to_string())
            .and_then(|folder| anime4k::files(preset, &folder).map_err(|e| e.to_string()));
        let done = files.and_then(|files| {
            let list = |words: &[&str]| self.mpv.command(words).map_err(|e| e.message);
            list(&["change-list", "glsl-shaders", "clr", ""])?;
            files.iter().try_for_each(|file| {
                list(&[
                    "change-list",
                    "glsl-shaders",
                    "append",
                    &file.to_string_lossy(),
                ])
            })
        });
        match done {
            Ok(()) => now.applied = preset,
            Err(e) => tracing::warn!(error = e, "switching Anime4K failed"),
        }
        now.drops = Drops::new(Instant::now());
        drop(now);
        self.changed.store(true, Ordering::Relaxed);
    }

    /// One preset down when the computer cannot keep up, and off when it goes on battery.
    fn ease(&self, battery_due: bool) {
        let (asked, applied, struggles) = {
            let mut now = self.anime4k.lock();
            let total = self.mpv.number("frame-drop-count").unwrap_or(0.0) as i64;
            let struggles = now.applied != Preset::Off && now.drops.see(total, Instant::now());
            (now.asked, now.applied, struggles)
        };
        let (preset, reason) = if struggles && self.rules.off_on_drops {
            (anime4k::one_down(applied), "drops")
        } else if battery_due && applied != Preset::Off {
            let allowed = anime4k::allowed(asked, self.facts());
            if allowed.reason != Some(anime4k::Held::Battery) {
                return;
            }
            (Preset::Off, "battery")
        } else {
            return;
        };
        self.apply(preset);
        if library_events_allowed(&self.app) {
            let told = serde_json::json!({ "anime4k": preset, "reason": reason });
            let _ = self.app.emit(EVENT, told);
        }
    }

    /// Until mpv has closed. It is asked to once the session should end.
    async fn listen(&self, mut signals: UnboundedReceiver<Signal>) {
        while let Some(signal) = signals.recv().await {
            match signal {
                Signal::Changed => self.changed.store(true, Ordering::Relaxed),
                Signal::Loaded => {}
                Signal::Failed(e) => {
                    tracing::warn!(error = e, "a video stopped");
                    self.end.send_replace(true);
                }
            }
        }
    }

    fn go(&self, to: &str) -> Result<(), IpcError> {
        *self.aim.lock() = to.parse().ok().map(Aim::at);
        if let Some(running) = self.running.as_ref().filter(|_| self.is_arriving())
            && let Ok(to) = to.parse()
        {
            running.wish.send_replace(to);
            return Ok(());
        }
        self.mpv.command(&["seek", to, "absolute+exact"])
    }

    /// Goes again, from further back, when a jump came out too late.
    fn check_aim(&self) {
        let mut aim = self.aim.lock();
        let Some(now) = *aim else {
            return;
        };
        if now.since.elapsed() < JUMPS_AFTER || self.mpv.is("seeking") {
            return;
        }
        let Some(position) = self.mpv.number("time-pos") else {
            return;
        };
        let speed = self.mpv.number("speed").unwrap_or(1.0);
        let played = now.since.elapsed().as_secs_f64() * speed;
        let earlier = EARLIER_S.get(now.tries);
        *aim = None;
        if let Some(earlier) = earlier.filter(|_| now.missed(position, played)) {
            // It stays for the next jumps in this file.
            let _ = self.mpv.set("hr-seek-demuxer-offset", earlier);
            let to = now.to_s.to_string();
            if self.mpv.command(&["seek", &to, "absolute+exact"]).is_ok() {
                *aim = Some(Aim {
                    since: Instant::now(),
                    tries: now.tries + 1,
                    ..now
                });
            }
        }
    }

    /// Four times a second: where it is, and what changed.
    async fn tick(self: Arc<Self>) {
        let mut turns = tokio::time::interval(TICK);
        turns.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        let mut looked = Instant::now();
        loop {
            turns.tick().await;
            self.check_aim();
            let paused = self.mpv.is("pause");
            if self.changed.swap(false, Ordering::Relaxed) {
                self.keep_sound();
                self.tell();
            } else if !paused && library_events_allowed(&self.app) {
                let position = self.mpv.number("time-pos").unwrap_or(0.0).max(0.0);
                let _ = self
                    .app
                    .emit(EVENT, serde_json::json!({ "positionS": position }));
            }
            if !paused {
                let due = looked.elapsed() >= SAVE_EVERY;
                if due {
                    looked = Instant::now();
                }
                self.ease(due);
            }
        }
    }

    /// The device went away, or does not take the sound as it is. mpv then plays to nothing, or decodes it itself.
    fn keep_sound(&self) {
        // Another track can have other channels.
        self.shape_sound();
        let picked = self.mpv.get("audio-device").is_some_and(|id| id != "auto");
        if picked && self.mpv.get("current-ao").as_deref() == Some("null") {
            let _ = self.mpv.set("audio-device", "auto");
            // Changed while mpv still gets ready, the picture would stand still until the next jump.
            let _ = self.mpv.command(&["seek", "0", "relative+exact"]);
            self.warn("device");
        }
        let out = self.mpv.get("audio-out-params/format");
        let codec = self.mpv.get("audio-codec-name").unwrap_or_default();
        if self.rules.untouched
            && out.is_some_and(|format| !format.starts_with("spdif"))
            && UNTOUCHED.split(',').any(|one| one == codec)
            && !self.decoded.swap(true, Ordering::Relaxed)
        {
            self.warn("untouched");
        }
    }

    fn warn(&self, reason: &str) {
        if library_events_allowed(&self.app) {
            let _ = self
                .app
                .emit(EVENT, serde_json::json!({ "reason": reason }));
        }
    }

    /// Keeps how far it got until it ends, then lets mpv close.
    fn keep(
        self: Arc<Self>,
        settings: &Settings,
        watched_at: f64,
        start_s: f64,
    ) -> impl Future<Output = ()> + Send + 'static {
        let images = self
            .app
            .path()
            .app_data_dir()
            .ok()
            .map(|dir| dir.join("images").join("frames"));
        let frames = images.clone().filter(|_| settings.home.continue_frames);
        async move {
            let mut end = self.end.subscribe();
            let closed = async move {
                let _ = end.wait_for(|end| *end).await;
            };
            tokio::pin!(closed);
            let mut start_s = start_s;
            if self.item.get().is_none() {
                let mut filed = self.filed.subscribe();
                let filed = async move {
                    let _ = filed.wait_for(|filed| *filed).await;
                };
                let over = self.remember(&mut closed, filed).await;
                if !over {
                    start_s = self.mpv.number("time-pos").unwrap_or(start_s);
                }
            }
            // A download that was filed while it played goes on as an episode.
            if let Some(item) = self.item.get().filter(|_| !*self.end.borrow()) {
                self.follow(item.clone(), watched_at, start_s, frames, closed)
                    .await;
            }
            if let (Some(_), Some(images)) = (self.item.get(), images) {
                frames::sweep(&self.db, &images).await;
                if let Some(images) = images.parent()
                    && let Err(e) = captures::sweep(&self.db, images).await
                {
                    tracing::warn!(error = %e.message, "tidying the pictures of captures failed");
                }
            }
            self.mpv.close();
        }
    }

    async fn follow(
        &self,
        item: Item,
        watched_at: f64,
        start_s: f64,
        frames: Option<PathBuf>,
        closed: impl Future<Output = ()>,
    ) {
        let series = item.series_id;
        let sitting = Sitting {
            library: None,
            db: self.db.clone(),
            kind: PlayerKind::Enten,
            start_s,
            watched_at,
            frames: frames.filter(|_| !item.units.is_empty()),
            done: Arc::clone(&self.done),
            item,
        };
        let control = Control::Enten(Inside {
            mpv: Arc::clone(&self.mpv),
        });
        sitting
            .follow(closed, control, |kept| match kept {
                Kept::Event(event) => {
                    // Nothing is told while Enten is locked. The page asks again after the unlock.
                    if library_events_allowed(&self.app) {
                        let _ = self.app.emit("enten:player", event);
                    }
                }
                Kept::Changed => emit_changed(&self.app, Mode::Anime, series.as_slice()),
            })
            .await;
    }

    /// Until it closes, which is `true`, or is in the Library.
    async fn remember(
        &self,
        closed: impl Future<Output = ()>,
        filed: impl Future<Output = ()>,
    ) -> bool {
        let inside = Inside {
            mpv: Arc::clone(&self.mpv),
        };
        let mut turns = tokio::time::interval(SAVE_EVERY);
        turns.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        turns.tick().await;
        tokio::pin!(closed, filed);
        loop {
            let over = tokio::select! {
                () = &mut closed => true,
                () = &mut filed => return false,
                _ = turns.tick() => false,
            };
            if let Seen::At(now) = inside.look() {
                let (path, at, length) = (self.file(), now.position_s, now.duration_s);
                let kept = if self.running.is_some() {
                    opened::note(&self.db, &path, at, length).await
                } else {
                    opened::leave(&self.db, &path, at, length).await
                };
                if let Err(e) = kept {
                    tracing::warn!(error = %e.message, "keeping where a video was left failed");
                }
            }
            if over {
                return true;
            }
        }
    }
}

#[cfg(test)]
mod tests;
