//! Watching a download while it arrives (F120): what has to be there and checked before the first picture, and how the video
//! becomes an episode of the Library once the download is filed.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::runtime::Handle;
use tokio::sync::watch;

use super::mpv::{Mpv, SOURCE, Source};
use super::{EVENT, Session, added, check, flag, looks_right, opened, settings_of, word};
use crate::db::Db;
use crate::engine::arriving::{Arrival, Arrived, Cut, Feed, Found, Phase, filed_as};
use crate::engine::{Torrent, TorrentEngine, TorrentState};
use crate::error::IpcError;
use crate::library::{Step, emit_changed, keep_progress, units_in};
use crate::lock::library_events_allowed;
use crate::player::{PlayerKind, item, watched_at};
use crate::safety::{Os, ScanDecision, contained_path, scan_file};
use crate::settings::{Mode, SafetyLevel, Settings};

/// What the checks look at.
const START: usize = 256 * 1024;
/// Where most videos say how to jump in them.
const END: u64 = 1024 * 1024;
/// How often the page hears how far it is.
const TELLS: Duration = Duration::from_secs(1);

/// What plays while it still arrives.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Coming {
    pub torrent_id: i64,
    pub index: u32,
    pub stage: Stage,
    /// The video stands still until more is here.
    pub waiting: bool,
    /// The rest is here before it is needed, if it goes on like this. `None`: nobody knows yet.
    pub keeps_up: Option<bool>,
    #[serde(flatten)]
    pub arrived: Arrived,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Stage {
    Arriving,
    /// The download is paused or waits in line, so nothing more comes.
    Paused,
    /// All of it is here, and the Safety Check looks at it.
    Checking,
}

/// mpv does not jump while it waits for a part of the file, so the wait is ended: once the jump is on its way, and not again
/// when it reads from the new place.
const NUDGES: Duration = Duration::from_millis(20);
const NUDGES_FOR: Duration = Duration::from_secs(2);
/// Before the end, a stop there is only a part that was missing.
const LAST_S: f64 = 3.0;

/// Nothing is said about a jump that is done within this.
const SHORT_JUMP: Duration = Duration::from_millis(700);

/// What is waited for before the first picture.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Waits {
    Start,
    Check,
}

/// The download a [`Session`] plays.
pub(super) struct Running {
    pub arrival: Arrival,
    pub cut: Arc<Cut>,
    /// Where the user wants to be. Only the last one counts: while a bar is dragged they come faster than they are done.
    pub wish: watch::Sender<f64>,
}

impl Source for Feed {
    fn size(&self) -> u64 {
        Feed::size(self)
    }

    fn go_to(&mut self, at: u64) {
        Feed::go_to(self, at);
    }

    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        Feed::read(self, buf)
    }

    fn cut(&self) -> Box<dyn Fn() + Send + Sync> {
        let cut = Feed::cut(self);
        Box::new(move || cut.end())
    }
}

impl Running {
    pub fn new(arrival: Arrival) -> Self {
        Self {
            arrival,
            cut: Arc::default(),
            wish: watch::Sender::new(0.0),
        }
    }

    /// Goes where [`Self::wish`] says, one jump after the other.
    pub async fn jumps(&self, mpv: &Arc<Mpv>) {
        let mut wish = self.wish.subscribe();
        while wish.changed().await.is_ok() {
            let to = *wish.borrow_and_update();
            let (mpv, cut) = (Arc::clone(mpv), Arc::clone(&self.cut));
            let parts = self.arrival.arrived().parts;
            let done = tokio::task::spawn_blocking(move || jump(&mpv, &cut, &parts, to)).await;
            if let Ok(Err(e)) = done {
                tracing::debug!(error = %e.message, "a jump in a download failed");
            }
        }
    }

    /// What mpv opens by [`address`].
    pub fn supply(&self) -> impl Fn() -> std::io::Result<Box<dyn Source>> + Send + Sync + 'static {
        let (arrival, cut, run) = (
            self.arrival.clone(),
            Arc::clone(&self.cut),
            Handle::current(),
        );
        move || {
            let feed = run.block_on(arrival.open(Arc::new(cut.for_another())))?;
            Ok(Box::new(feed) as Box<dyn Source>)
        }
    }

    /// mpv shows the name of nothing, but goes by its ending.
    pub fn address(&self) -> String {
        let ending = self.arrival.path.extension().unwrap_or_default();
        format!("{SOURCE}video.{}", ending.to_string_lossy())
    }
}

fn jump(mpv: &Mpv, cut: &Cut, parts: &[(f64, f64)], to: f64) -> Result<(), IpcError> {
    let length = mpv.number("duration").unwrap_or(0.0);
    let before = cut.moves();
    mpv.command(&["seek", &format!("{to:.3}"), way(parts, to, length)])?;
    let began = Instant::now();
    let mut still = 0;
    while began.elapsed() < NUDGES_FOR && still < 3 && cut.moves() == before {
        std::thread::sleep(NUDGES);
        if mpv.is("seeking") {
            still = 0;
            cut.turn(before);
        } else {
            still += 1;
        }
    }
    Ok(())
}

/// To the moment itself when it is here. Otherwise to the last full picture before it: everything from there on would have to
/// arrive first, and that can be ten seconds of video.
fn way(parts: &[(f64, f64)], to: f64, length: f64) -> &'static str {
    let at = |s: f64| (s / length.max(1.0)).clamp(0.0, 1.0);
    let (from, until) = (at(to - 10.0), at(to + 1.0));
    if parts.iter().any(|part| part.0 <= from && part.1 >= until) {
        "absolute+exact"
    } else {
        "absolute+keyframes"
    }
}

/// mpv goes on reading what is there while the video waits, and every jump asks for its own place: what mpv kept of the
/// file would only hide that something is missing.
pub(super) fn options() -> [(&'static str, String); 5] {
    [
        ("cache", "yes".into()),
        ("cache-pause-wait", "2".into()),
        ("demuxer-seekable-cache", "no".into()),
        ("demuxer-max-bytes", "64MiB".into()),
        ("demuxer-max-back-bytes", "0".into()),
    ]
}

/// Whether the rest comes before it is needed.
fn keeps_up(rest_bytes: f64, bps: i64, left_s: f64) -> Option<bool> {
    if rest_bytes <= 0.0 {
        return Some(true);
    }
    (bps > 0).then(|| rest_bytes / bps as f64 <= left_s)
}

async fn is_hidden(db: &Db, series_id: Option<i64>, hide18: bool) -> Result<bool, IpcError> {
    let Some(series) = series_id.filter(|_| hide18) else {
        return Ok(false);
    };
    let adult: Option<bool> = sqlx::query_scalar(
        "SELECT COALESCE(json_extract(metadata_json, '$.adult'), 0) FROM series WHERE id = ?1",
    )
    .bind(series)
    .fetch_optional(&db.reader)
    .await?;
    Ok(adult.unwrap_or(false))
}

/// Ends when `turn` changes: the page was left, or something else is started.
async fn unless_left<T>(
    turn: &mut watch::Receiver<u64>,
    work: impl Future<Output = Result<T, IpcError>>,
) -> Result<T, IpcError> {
    tokio::select! {
        done = work => done,
        _ = turn.changed() => Err(left()),
    }
}

fn left() -> IpcError {
    IpcError::new("cancelled", "it was left before it began")
}

/// Waits until a download can be watched: its first part is here, is the video its name says, and is let through by the
/// scanner when the user wants that. Nothing of it was given to mpv before.
pub(super) async fn begin(
    app: &AppHandle,
    db: &Db,
    (torrent_id, index): (i64, Option<u32>),
    turn: &mut watch::Receiver<u64>,
) -> Result<Found, IpcError> {
    let settings = settings_of(app).await?;
    if !flag(&settings, "streamWhileDownloading", true) {
        return Err(IpcError::new(
            "stream_off",
            "watching while it downloads is switched off",
        ));
    }
    let engine = app
        .try_state::<TorrentEngine>()
        .ok_or_else(|| IpcError::new("not_found", "no downloads"))?;
    let arrival = match engine.arrival(db, torrent_id, index).await? {
        Found::Arriving(arrival) => arrival,
        filed => return Ok(filed),
    };
    if is_hidden(db, arrival.series_id, settings.hide18()).await? {
        return Err(IpcError::new("not_found", "that download is not here"));
    }
    engine.wake(app, db, torrent_id).await?;
    let told = tell_while_waiting(app.clone(), (*arrival).clone());
    let ready = unless_left(turn, ready(&arrival, &settings, &told.1)).await;
    told.0.abort();
    ready?;
    if !library_events_allowed(app) {
        return Err(left());
    }
    // It can take a while, and be filed meanwhile.
    if *arrival.phase.borrow() == Phase::Filed
        && let Some(id) = filed_as(db, torrent_id, arrival.index).await?
    {
        return Ok(Found::Filed(id));
    }
    Ok(Found::Arriving(arrival))
}

fn tell_while_waiting(
    app: AppHandle,
    arrival: Arrival,
) -> (tauri::async_runtime::JoinHandle<()>, watch::Sender<Waits>) {
    let (sender, stage) = watch::channel(Waits::Start);
    let task = tauri::async_runtime::spawn(async move {
        let mut turns = tokio::time::interval(TELLS / 2);
        loop {
            turns.tick().await;
            if library_events_allowed(&app) {
                let arrived = arrival.arrived();
                let told = serde_json::json!({
                    "waits": *stage.borrow(), "fraction": arrived.fraction, "bps": arrived.bps, "peers": arrived.peers,
                });
                let _ = app.emit(EVENT, told);
            }
        }
    });
    (task, sender)
}

async fn ready(
    arrival: &Arrival,
    settings: &Settings,
    stage: &watch::Sender<Waits>,
) -> Result<(), IpcError> {
    let gone = |e: std::io::Error| match &*arrival.phase.borrow() {
        Phase::Failed(reason) => IpcError::new("file_threat", reason.clone()),
        Phase::Gone => IpcError::new("download_gone", "the download was removed"),
        _ => IpcError::new("file_missing", e.to_string()),
    };
    let mut start = arrival.open(Arc::default()).await.map_err(gone)?;
    // The end is asked for at the same time. It has to be there before the first jump, not before the first picture.
    let own = arrival.clone();
    let end = tauri::async_runtime::spawn(async move {
        if let Ok(mut end) = own.open(Arc::default()).await {
            end.go_to(end.size().saturating_sub(END));
            let _ = end.to_the_end().await;
        }
    });
    let checked = async {
        start.begins(START).await.map_err(gone)?;
        check(&arrival.path).await?;
        looks_right(&arrival.path).await?;
        let safety = &settings.safety;
        let scans = safety.scan_enabled && safety.level != SafetyLevel::Off;
        if scans && word(settings, "streamSafety") != "balanced" {
            stage.send_replace(Waits::Check);
            let scan = scan_file(&arrival.path, Os::current()).await;
            let refused = match scan.decision {
                ScanDecision::Fail => Some("file_threat"),
                ScanDecision::ScanUnavailable if safety.level == SafetyLevel::Strict => {
                    Some("scan_missing")
                }
                _ => None,
            };
            if let Some(code) = refused {
                return Err(IpcError::new(code, scan.reason.unwrap_or_default()));
            }
        }
        Ok(())
    };
    let checked = checked.await;
    if checked.is_err() {
        end.abort();
    }
    checked
}

impl Session {
    /// Parts of the file may be missing.
    pub(super) fn is_arriving(&self) -> bool {
        let phase = self.running.as_ref().map(|running| &running.arrival.phase);
        phase.is_some_and(|phase| !matches!(&*phase.borrow(), Phase::Checking | Phase::Filed))
    }

    /// Whether the video stands at its end. What still arrives can also stop because a part was missing.
    pub(super) fn is_over(&self) -> bool {
        self.mpv.is("eof-reached") && self.stopped_early().is_none()
    }

    /// A jump takes so long that the place it goes to is not here.
    fn is_on_its_way(&self) -> bool {
        let aim = *self.aim.lock();
        aim.is_some_and(|aim| aim.since.elapsed() > SHORT_JUMP) && self.mpv.is("seeking")
    }

    /// Where it stopped although there is more.
    fn stopped_early(&self) -> Option<f64> {
        if !self.is_arriving() || !self.mpv.is("eof-reached") {
            return None;
        }
        let length = self.mpv.number("duration")?;
        self.mpv
            .number("time-pos")
            .filter(|at| *at < length - LAST_S)
    }

    pub(super) fn coming(&self) -> Option<Coming> {
        let running = self
            .running
            .as_ref()
            .filter(|_| self.item.get().is_none())?;
        let arrived = running.arrival.arrived();
        let number = |name| self.mpv.number(name);
        let size = running.arrival.size as f64;
        let left_s = number("duration").map(|duration| {
            (duration - number("time-pos").unwrap_or(0.0)).max(0.0) / number("speed").unwrap_or(1.0)
        });
        let whole = matches!(
            &*running.arrival.phase.borrow(),
            Phase::Checking | Phase::Filed
        );
        Some(Coming {
            torrent_id: running.arrival.torrent_id,
            index: running.arrival.index,
            stage: if whole {
                Stage::Checking
            } else if self.held.load(std::sync::atomic::Ordering::Relaxed) {
                Stage::Paused
            } else {
                Stage::Arriving
            },
            waiting: self.mpv.is("paused-for-cache") || self.is_on_its_way(),
            keeps_up: left_s
                .and_then(|left| keeps_up(size * (1.0 - arrived.fraction), arrived.bps, left)),
            arrived,
        })
    }

    /// Goes along with the download until it is filed or gone.
    pub(super) async fn accompany(self: Arc<Self>) {
        let Some(running) = &self.running else { return };
        let mut phase = running.arrival.phase.clone();
        let mut turns = tokio::time::interval(TELLS);
        turns.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            let now = phase.borrow_and_update().clone();
            let over = match now {
                Phase::Arriving => None,
                Phase::Checking => {
                    self.changed
                        .store(true, std::sync::atomic::Ordering::Relaxed);
                    None
                }
                Phase::Filed => {
                    self.is_filed(&running.arrival).await;
                    return;
                }
                Phase::Failed(_) => Some("file_threat"),
                Phase::Gone => Some("download_gone"),
            };
            if let Some(code) = over {
                self.say(serde_json::json!({ "failed": code }));
                self.end.send_replace(true);
                return;
            }
            tokio::select! {
                changed = phase.changed() => if changed.is_err() { return },
                _ = turns.tick() => {
                    let state = running.arrival.state(&self.db).await;
                    let held = matches!(state, Some(TorrentState::Paused | TorrentState::Queued));
                    self.held.store(held, std::sync::atomic::Ordering::Relaxed);
                    let own = Arc::clone(&self);
                    // mpv is asked, and may take its time.
                    let looked = tokio::task::spawn_blocking(move || {
                        if let (Some(at), Some(running)) = (own.stopped_early(), &own.running) {
                            running.wish.send_replace(at);
                        }
                        own.coming()
                    });
                    if let Ok(Some(coming)) = looked.await {
                        self.say(serde_json::json!({ "arriving": coming }));
                    }
                }
            }
        }
    }

    fn say(&self, told: serde_json::Value) {
        if library_events_allowed(&self.app) {
            let _ = self.app.emit(EVENT, told);
        }
    }

    /// It is a file of the Library now, and the same video goes on as that episode.
    async fn is_filed(&self, arrival: &Arrival) {
        let found = async {
            let settings = settings_of(&self.app).await?;
            let Some(id) = filed_as(&self.db, arrival.torrent_id, arrival.index).await? else {
                return Ok(None);
            };
            item(&self.db, id, settings.hide18()).await.map(Some)
        };
        match found.await {
            Ok(Some(item)) => {
                *self.path.write() = item.path.clone();
                let _ = self.item.set(item);
                self.filed.send_replace(true);
                self.marks_changed().await;
            }
            Ok(None) => {}
            Err(e) => {
                tracing::warn!(error = %e.message, "a video that arrived is not in the Library");
            }
        }
    }
}

/// The user removed a download, so nothing of it is remembered. The files that are in the Library are not meant.
pub(super) async fn forget_places(db: &Db, torrent: &Torrent) -> Result<(), IpcError> {
    let root = Path::new(&torrent.save_path);
    for file in &torrent.files {
        if let Some(path) = contained_path(root, &file.path) {
            opened::take(db, &path).await?;
        }
    }
    Ok(())
}

/// A download is in the Library. Where it was left while it arrived becomes the progress of its episodes.
pub(super) async fn keep_places(
    app: Option<&AppHandle>,
    db: &Db,
    torrent: &Torrent,
    root: &Path,
    playing: Option<PathBuf>,
) -> Result<(), IpcError> {
    let settings = match app {
        Some(app) => settings_of(app).await.ok(),
        None => None,
    };
    let enough = settings.map_or(0.85, |settings| watched_at(&settings));
    let mut touched = false;
    for file in torrent.files.iter().filter(|file| file.selected) {
        let Some(path) = contained_path(root, &file.path) else {
            continue;
        };
        let Some(taken) = opened::take(db, &path).await? else {
            continue;
        };
        let Some(id) = filed_as(db, torrent.id, file.index).await? else {
            continue;
        };
        if let Some(app) = app {
            added::take_along(app, db, id, taken.subtitles);
        }
        let (position_s, duration_s) = (taken.position_s, taken.duration_s);
        if duration_s <= 0.0 || position_s < 5.0 {
            continue;
        }
        let fraction = (position_s / duration_s).clamp(0.0, 1.0);
        let done = fraction >= enough;
        let units = units_in(db, id).await?;
        for unit in units.iter().take(if done { units.len() } else { 1 }) {
            let step = Step {
                position_s: (!done).then_some(position_s),
                fraction: if done { 1.0 } else { fraction },
                completed: done.then_some(true),
                // What plays now says so itself.
                begins: playing.as_ref() != Some(&path),
                player: Some(PlayerKind::Enten.as_str()),
                ..Step::default()
            };
            keep_progress(db, *unit, step).await?;
            touched = true;
        }
    }
    if let Some(app) = app.filter(|_| touched) {
        emit_changed(app, Mode::Anime, &[]);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_says_whether_the_rest_comes_in_time() {
        // 600 MB at 1 MB/s, and 10 or 9 minutes to go.
        assert_eq!(keeps_up(600e6, 1_000_000, 600.0), Some(true));
        assert_eq!(keeps_up(600e6, 1_000_000, 540.0), Some(false));
        assert_eq!(keeps_up(600e6, 0, 540.0), None);
        assert_eq!(keeps_up(0.0, 0, 0.0), Some(true));
    }

    #[test]
    fn a_jump_goes_to_a_full_picture_when_the_place_is_not_here() {
        let parts = [(0.0, 0.2), (0.5, 0.8)];
        assert_eq!(way(&parts, 100.0, 1000.0), "absolute+exact");
        assert_eq!(way(&parts, 0.0, 1000.0), "absolute+exact");
        // It is here, but not what lies before it.
        assert_eq!(way(&parts, 505.0, 1000.0), "absolute+keyframes");
        assert_eq!(way(&parts, 520.0, 1000.0), "absolute+exact");
        assert_eq!(way(&parts, 300.0, 1000.0), "absolute+keyframes");
        assert_eq!(way(&[], 5.0, 0.0), "absolute+keyframes");
    }

    #[tokio::test]
    async fn leaving_ends_the_wait() {
        let turns = watch::Sender::new(0_u64);
        let mut turn = turns.subscribe();
        let waits = unless_left(&mut turn, std::future::pending::<Result<(), IpcError>>());
        let (ended, ()) = tokio::join!(waits, async {
            turns.send_modify(|turn| *turn += 1);
        });
        assert_eq!(ended.unwrap_err().code, "cancelled");
        let done = unless_left(&mut turn, async { Ok(7) }).await;
        assert_eq!(done.unwrap(), 7);
    }
}
