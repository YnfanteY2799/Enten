//! Plays a library file in the user's own player and keeps how far they got (M08, F20, F124).
//! Contract: `docs/reference/library.md` §5.
//!
//! The player is started directly, with an argument list: never through a shell, and never through what the system opens
//! the file with (D-64 c).

mod captures;
mod chapters;
mod control;
mod found;
mod frames;
mod launch;
#[cfg(windows)]
mod pot;
mod session;
#[cfg(windows)]
mod slave;
pub mod watch;

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use sqlx::Row;
use tauri::{AppHandle, Emitter, Manager};

pub use self::captures::{
    Capture, CaptureKind, of_series as captures_of, set_note as set_capture_note,
    whole as whole_capture,
};
#[cfg(target_os = "linux")]
pub(crate) use self::found::on_path;
#[cfg(target_os = "windows")]
pub(crate) use self::found::registered;
pub use self::found::{PlayerFound, detect};
use self::launch::Launch;
use self::session::{Kept, Sitting};
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::library::{emit_changed, mode_of_file, units_in};
use crate::lock::library_events_allowed;
use crate::safety::{ScanDecision, check_file_type};
use crate::settings::{Mode, Settings, SettingsStore};

/// `PlayerKind` in `ipc.md`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PlayerKind {
    /// The one in Enten (M18).
    Enten,
    Mpv,
    Vlc,
    MpcHc,
    Potplayer,
    Iina,
    Custom,
}

impl PlayerKind {
    const ALL: [Self; 7] = [
        Self::Enten,
        Self::Vlc,
        Self::Mpv,
        Self::MpcHc,
        Self::Potplayer,
        Self::Iina,
        Self::Custom,
    ];

    /// The text in the database, in `settings.json` and over IPC.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Enten => "enten",
            Self::Mpv => "mpv",
            Self::Vlc => "vlc",
            Self::MpcHc => "mpc-hc",
            Self::Potplayer => "potplayer",
            Self::Iina => "iina",
            Self::Custom => "custom",
        }
    }

    fn from_label(label: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.as_str() == label)
    }

    /// Whether Enten can read where it is.
    pub fn follows(self) -> bool {
        self != Self::Custom
    }
}

/// `player.external`: the player the user picked.
#[derive(Debug, Clone, Default, PartialEq)]
struct Picked {
    kind: Option<PlayerKind>,
    path: String,
    args: String,
    /// The program the user showed Enten for each player, also for those that are not the picked one now.
    paths: HashMap<PlayerKind, PathBuf>,
    /// What each player is started with besides what it needs, such as `--fullscreen`.
    options: HashMap<PlayerKind, String>,
}

impl Picked {
    /// The one the user showed Enten, when it is still there.
    fn shown(&self, kind: PlayerKind) -> Option<&PathBuf> {
        self.paths.get(&kind).filter(|path| path.is_file())
    }
}

/// `player` is not a typed section yet, so what Enten needs is read here. A value it does not know counts as not set.
fn picked(settings: &Settings) -> Picked {
    let external = settings.player.get("external");
    let text = |key: &str| {
        external
            .and_then(|external| external.get(key))
            .and_then(|value| value.as_str())
            .unwrap_or_default()
            .to_owned()
    };
    Picked {
        kind: PlayerKind::from_label(&text("kind")),
        path: text("path"),
        args: text("args"),
        paths: texts(external, "paths")
            .into_iter()
            .map(|(kind, path)| (kind, PathBuf::from(path)))
            .filter(|(_, path)| path.is_absolute())
            .collect(),
        options: texts(external, "options"),
    }
}

/// A text for each player, as in `{ "mpv": "…" }`. Enten itself is no program, and what is empty counts as not set.
fn texts(external: Option<&serde_json::Value>, key: &str) -> HashMap<PlayerKind, String> {
    let given = external
        .and_then(|external| external.get(key))
        .and_then(|value| value.as_object());
    given
        .into_iter()
        .flatten()
        .filter_map(|(kind, text)| Some((PlayerKind::from_label(kind)?, text.as_str()?.trim())))
        .filter(|(kind, text)| *kind != PlayerKind::Enten && !text.is_empty())
        .map(|(kind, text)| (kind, text.to_owned()))
        .collect()
}

/// `player.watchedAt`, from 0 to 1.
fn watched_at(settings: &Settings) -> f64 {
    let percent = settings.player.get("watchedAt").and_then(|v| v.as_f64());
    percent.unwrap_or(85.0).clamp(50.0, 100.0) / 100.0
}

/// Which program opens it: the one picked for the series, or the one for everything.
fn choose(
    settings: &Settings,
    series: Option<PlayerKind>,
) -> Result<(PlayerKind, PathBuf), IpcError> {
    let everything = picked(settings);
    let own = settings.player.get("builtin").and_then(|on| on.as_bool()) == Some(true);
    let kind = series
        .or(own.then_some(PlayerKind::Enten))
        .or(everything.kind)
        .ok_or_else(|| IpcError::new("player_not_set", "no player is picked yet"))?;
    // It is no program.
    if kind == PlayerKind::Enten {
        return Ok((kind, PathBuf::new()));
    }
    if everything.kind == Some(kind) && !everything.path.is_empty() {
        let path = PathBuf::from(&everything.path);
        return if path.is_file() {
            Ok((kind, path))
        } else {
            Err(gone(kind))
        };
    }
    if let Some(path) = everything.shown(kind) {
        return Ok((kind, path.clone()));
    }
    detect()
        .into_iter()
        .find(|found| found.kind == kind)
        .map(|found| (kind, PathBuf::from(found.path)))
        .ok_or_else(|| gone(kind))
}

/// The players of this computer, with Enten's own first when it can play.
pub async fn players(app: &AppHandle) -> Result<Vec<PlayerFound>, IpcError> {
    let own = watch::available(app).then(|| PlayerFound {
        kind: PlayerKind::Enten,
        name: "Enten".into(),
        path: String::new(),
        follows: true,
    });
    let settings = watch::settings_of(app).await?;
    let others = tokio::task::spawn_blocking(move || with_shown(detect(), &picked(&settings)))
        .await
        .map_err(|e| IpcError::new("internal", e.to_string()))?;
    Ok(own.into_iter().chain(others).collect())
}

/// What was found, with the programs the user showed Enten. Theirs go first.
fn with_shown(mut found: Vec<PlayerFound>, picked: &Picked) -> Vec<PlayerFound> {
    for kind in PlayerKind::ALL {
        let Some(path) = picked.shown(kind) else {
            continue;
        };
        let path = path.to_string_lossy().into_owned();
        match found.iter_mut().find(|one| one.kind == kind) {
            Some(one) => one.path = path,
            None => found.push(PlayerFound {
                kind,
                name: found::name_of(kind, &path),
                path,
                follows: kind.follows(),
            }),
        }
    }
    found
}

fn gone(kind: PlayerKind) -> IpcError {
    IpcError::new(
        "player_not_found",
        format!("{} is not where it was", kind.as_str()),
    )
}

/// The episode a file is, as the page names it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Playing {
    pub kind: String,
    pub number: f64,
}

/// A file of the library that is about to be opened.
#[derive(Debug, Clone)]
struct Item {
    file_id: i64,
    path: PathBuf,
    series_id: Option<i64>,
    title: Option<String>,
    unit: Option<Playing>,
    /// Every episode in the file, the first one first.
    units: Vec<i64>,
    /// How long AniList says it is.
    length_s: Option<f64>,
    /// Where it was left, and whether it was watched before.
    left_at: Option<f64>,
    fraction: f64,
    picked: Option<PlayerKind>,
}

async fn item(db: &Db, file_id: i64, hide18: bool) -> Result<Item, IpcError> {
    let unknown = || IpcError::new("not_found", "that file is not in the library");
    let row = sqlx::query(
        "SELECT f.path, f.missing_at IS NOT NULL AS missing, f.series_id, f.unit_id, u.kind, u.number, u.duration_s, \
                p.position_s, COALESCE(p.fraction, 0.0) AS fraction, \
                COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title, \
                COALESCE(json_extract(s.metadata_json, '$.adult'), 0) AS adult, \
                (SELECT player_kind FROM series_prefs WHERE series_id = f.series_id) AS picked \
         FROM files f LEFT JOIN units u ON u.id = f.unit_id LEFT JOIN progress p ON p.unit_id = f.unit_id \
           LEFT JOIN series s ON s.id = f.series_id WHERE f.id = ?1",
    )
    .bind(file_id)
    .fetch_optional(&db.reader)
    .await?
    .ok_or_else(unknown)?;
    if hide18 && row.try_get::<bool, _>("adult")? {
        return Err(unknown());
    }
    let path: String = row.try_get("path")?;
    if mode_of_file(&path) != Some(Mode::Anime) {
        return Err(IpcError::new("invalid_args", "that file is not a video"));
    }
    let path = PathBuf::from(path);
    if row.try_get::<bool, _>("missing")? || !path.is_file() {
        return Err(IpcError::new(
            "file_missing",
            "the file is not where it was. It may be on a drive that is not connected.",
        ));
    }
    let kind: Option<String> = row.try_get("kind")?;
    let number: Option<f64> = row.try_get("number")?;
    let picked: Option<String> = row.try_get("picked")?;
    Ok(Item {
        file_id,
        path,
        series_id: row.try_get("series_id")?,
        title: row.try_get("title")?,
        unit: kind
            .zip(number)
            .map(|(kind, number)| Playing { kind, number }),
        units: units_in(db, file_id).await?,
        length_s: row
            .try_get::<Option<i64>, _>("duration_s")?
            .map(|seconds| seconds as f64),
        left_at: row.try_get("position_s")?,
        fraction: row.try_get("fraction")?,
        picked: picked.and_then(|kind| PlayerKind::from_label(&kind)),
    })
}

/// Where to go on. What was watched to the end starts again, and so does what was only just begun.
fn start_of(item: &Item, watched_at: f64) -> f64 {
    let left = item.left_at.unwrap_or(0.0);
    if item.fraction >= watched_at || left < 5.0 {
        0.0
    } else {
        left
    }
}

/// `enten:player`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerEvent {
    pub file_id: i64,
    /// `None` for a file that is no episode, an opening for example.
    pub unit_id: Option<i64>,
    /// Every episode in the file, `unit_id` first.
    pub unit_ids: Vec<i64>,
    pub series_id: Option<i64>,
    pub title: Option<String>,
    pub unit: Option<Playing>,
    pub player: PlayerKind,
    pub state: PlayState,
    /// With `ask`: where it must be by the time it was open.
    pub position_s: Option<f64>,
    pub duration_s: Option<f64>,
    /// The player gave no position, so the user has to say whether they finished it.
    pub ask: bool,
    /// It was watched to the end in this sitting.
    pub watched: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PlayState {
    Opening,
    Playing,
    Paused,
    Ended,
}

/// `player_open`.
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Launched {
    pub launched: bool,
    pub player: PlayerKind,
}

/// The files that are open in a player now. Managed by Tauri.
#[derive(Clone, Default)]
pub struct Players(Arc<Mutex<HashSet<i64>>>);

impl Players {
    /// A file of the library is open in the user's player now.
    pub fn is_open(&self) -> bool {
        !self.0.lock().is_empty()
    }

    /// Opens a file of the library in the user's player, where it was left, and follows it until it closes. `with`: in
    /// this one, only now.
    pub async fn open(
        &self,
        app: &AppHandle,
        db: &Db,
        file_id: i64,
        start_s: Option<f64>,
        with: Option<PlayerKind>,
    ) -> Result<Launched, IpcError> {
        let settings = app
            .try_state::<SettingsStore>()
            .ok_or_else(|| IpcError::new("settings_io", "settings are not loaded"))?
            .get()
            .await?;
        let item = item(db, file_id, settings.hide18()).await?;
        check(&item.path).await?;
        let (kind, program) = choose(&settings, with.or(item.picked))?;
        if kind == PlayerKind::Enten {
            // The page opens it (`player_start`), now that nothing speaks against it.
            return if watch::available(app) {
                Ok(Launched {
                    launched: true,
                    player: kind,
                })
            } else {
                Err(gone(kind))
            };
        }
        let mark = watched_at(&settings);
        let start = start_s
            .filter(|start| start.is_finite() && *start >= 0.0)
            .unwrap_or_else(|| start_of(&item, mark));
        // The same file twice would write two positions into one place.
        if !self.0.lock().insert(file_id) {
            return Ok(Launched {
                launched: false,
                player: kind,
            });
        }
        let dirs = app.path().app_data_dir();
        let started = dirs
            .map_err(|e| IpcError::new("player_failed", e.to_string()))
            .and_then(|dir| {
                let picked = picked(&settings);
                let launch = Launch {
                    kind,
                    program: &program,
                    file: &item.path,
                    title: &name_of(&item),
                    start_s: start,
                    template: &picked.args,
                    options: picked.options.get(&kind).map_or("", String::as_str),
                    dir: &dir.join("player"),
                };
                Ok((launch::start(&launch)?, dir))
            });
        let ((mut child, control), dir) = match started {
            Ok(started) => started,
            Err(e) => {
                self.0.lock().remove(&file_id);
                return Err(e);
            }
        };
        let sitting = Sitting {
            done: Arc::default(),
            db: db.clone(),
            kind,
            start_s: start,
            watched_at: mark,
            frames: (settings.home.continue_frames && !item.units.is_empty())
                .then(|| dir.join("images").join("frames")),
            library: watch::probe::library(app),
            item,
        };
        let (open, app, db) = (self.0.clone(), app.clone(), db.clone());
        tauri::async_runtime::spawn(async move {
            let series = sitting.item.series_id;
            // The app may lock itself while an episode plays. How it ended waits for the unlock.
            let late = Mutex::new(None);
            sitting
                .follow(
                    async move {
                        let _ = child.wait().await;
                    },
                    control,
                    |kept| match kept {
                        Kept::Event(event) => {
                            if library_events_allowed(&app) {
                                let _ = app.emit("enten:player", event);
                            } else if event.state == PlayState::Ended {
                                *late.lock() = Some(event);
                            }
                        }
                        Kept::Changed => emit_changed(&app, Mode::Anime, series.as_slice()),
                    },
                )
                .await;
            open.lock().remove(&file_id);
            frames::sweep(&db, &dir.join("images").join("frames")).await;
            if let Some(event) = late.into_inner() {
                while !library_events_allowed(&app) {
                    tokio::time::sleep(Duration::from_secs(2)).await;
                }
                let _ = app.emit("enten:player", event);
            }
        });
        Ok(Launched {
            launched: true,
            player: kind,
        })
    }
}

fn name_of(item: &Item) -> String {
    let file = || {
        item.path
            .file_stem()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default()
    };
    match (&item.title, &item.unit) {
        (Some(title), Some(unit)) => format!("{title} - {}", unit.number),
        _ => file(),
    }
}

/// The Safety Check of the moment: a file that is not what its name says does not open. One that was put in the folder by
/// hand was never looked at before.
pub(crate) async fn check(path: &Path) -> Result<(), IpcError> {
    let path = path.to_path_buf();
    let looked = tokio::task::spawn_blocking(move || check_file_type(&path));
    // A drive that is asleep takes a while; one that hangs is let go.
    let Ok(Ok((decision, reason))) = tokio::time::timeout(Duration::from_secs(20), looked).await
    else {
        return Err(IpcError::new("file_missing", "the file did not answer"));
    };
    match decision {
        ScanDecision::Fail => Err(IpcError::new(
            "file_unsafe",
            format!("it failed the Safety Check: {}", reason.unwrap_or_default()),
        )),
        _ => Ok(()),
    }
}

/// `series_set_player`: *Open with*. `None` goes back to the player for everything.
pub async fn set_for_series(
    app: &AppHandle,
    db: &Db,
    series_id: i64,
    kind: Option<PlayerKind>,
) -> Result<(), IpcError> {
    save_for_series(db, series_id, kind).await?;
    emit_changed(app, Mode::Anime, &[series_id]);
    Ok(())
}

async fn save_for_series(
    db: &Db,
    series_id: i64,
    kind: Option<PlayerKind>,
) -> Result<(), IpcError> {
    let known: Option<String> = sqlx::query_scalar("SELECT mode FROM series WHERE id = ?1")
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?;
    if known.as_deref() != Some("anime") {
        return Err(IpcError::new("not_found", "that series is not an anime"));
    }
    db.execute(
        Priority::User,
        sqlx::query(
            "INSERT INTO series_prefs (series_id, player_kind, updated_at) VALUES (?1, ?2, ?3) \
             ON CONFLICT (series_id) DO UPDATE SET player_kind = excluded.player_kind, updated_at = excluded.updated_at",
        )
        .bind(series_id)
        .bind(kind.map(PlayerKind::as_str))
        .bind(crate::clock::now_ms()),
    )
    .await?;
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests;
