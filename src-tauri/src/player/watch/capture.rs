//! Stills, clips and GIFs of what plays (F45). They are saved to a folder of the user's and, a still, copied. Nothing leaves the computer.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::Deserialize;
use tauri::image::Image;
use tauri::{AppHandle, Manager};
use tauri_plugin_clipboard_manager::ClipboardExt;

use super::encode::{self, ClipFormat, Form, LoopFormat, Part};
use super::style::Style;
use super::{Session, Watching, look, resources, settings_of, tracks};
use crate::error::IpcError;
use crate::library::plain_name;
use crate::player::captures::{self, Capture, CaptureKind, Taken};
use crate::settings::Settings;

/// Longer is a video, not a clip.
const LONGEST_CLIP_S: f64 = 120.0;
const SHORTEST_S: f64 = 0.2;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
enum StillFormat {
    #[default]
    Png,
    Jpg,
    Webp,
}

/// What a still shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
enum StillSource {
    Video,
    #[default]
    Subtitles,
    /// As large as it is on the screen, with Anime4K.
    Window,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Loops {
    format: LoopFormat,
    max_seconds: f64,
    width: u32,
    fps: u32,
}

impl Default for Loops {
    fn default() -> Self {
        Self {
            format: LoopFormat::Gif,
            max_seconds: 8.0,
            width: 480,
            fps: 15,
        }
    }
}

/// `player.capture`
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Rules {
    /// Empty: `Enten` in the pictures of this user.
    folder: String,
    still_format: StillFormat,
    still_source: StillSource,
    copy_to_clipboard: bool,
    clip_format: ClipFormat,
    gif: Loops,
}

impl Default for Rules {
    fn default() -> Self {
        Self {
            folder: String::new(),
            still_format: StillFormat::Png,
            still_source: StillSource::Subtitles,
            copy_to_clipboard: true,
            clip_format: ClipFormat::Mp4,
            gif: Loops::default(),
        }
    }
}

impl Rules {
    fn of(settings: &Settings) -> Self {
        look(settings, "capture")
            .and_then(|capture| Self::deserialize(capture).ok())
            .unwrap_or_default()
    }

    fn form(&self, kind: CaptureKind) -> Form {
        match kind {
            CaptureKind::Gif => Form::Loop {
                format: self.gif.format,
                width: self.gif.width.clamp(240, 720),
                fps: self.gif.fps.clamp(5, 30),
            },
            _ => Form::Clip(self.clip_format),
        }
    }

    /// The part that is taken, no longer than its kind may be.
    fn part(&self, kind: CaptureKind, from_s: f64, to_s: f64) -> Result<(f64, f64), IpcError> {
        let most = match kind {
            CaptureKind::Gif => self.gif.max_seconds.clamp(1.0, 15.0),
            _ => LONGEST_CLIP_S,
        };
        let from = from_s.max(0.0);
        if !from_s.is_finite() || !to_s.is_finite() || to_s - from < SHORTEST_S {
            return Err(IpcError::new("invalid_args", "that part is too short"));
        }
        Ok((from, to_s.min(from + most)))
    }
}

/// `14m32s`, or `1h02m05s`.
fn moment(at: f64) -> String {
    let at = at.max(0.0) as u64;
    let (hours, minutes, seconds) = (at / 3600, at / 60 % 60, at % 60);
    match hours {
        0 => format!("{minutes:02}m{seconds:02}s"),
        _ => format!("{hours}h{minutes:02}m{seconds:02}s"),
    }
}

/// A name that is still free, with a number when it has to.
fn free(folder: &Path, name: &str, extension: &str) -> PathBuf {
    let file = |name: &str| folder.join(format!("{name}.{extension}"));
    let first = file(name);
    if !first.exists() {
        return first;
    }
    (2..)
        .map(|n| file(&format!("{name} ({n})")))
        .find(|path| !path.exists())
        .unwrap_or(first)
}

fn failed(e: impl std::fmt::Display) -> IpcError {
    IpcError::new("capture_failed", e.to_string())
}

fn images(app: &AppHandle) -> Result<PathBuf, IpcError> {
    Ok(app.path().app_data_dir().map_err(failed)?.join("images"))
}

impl Session {
    /// Where it goes: a folder for each series, and names that say what it is of and when. Never where the video itself is.
    async fn place(&self, rules: &Rules, at: f64, extension: &str) -> Result<PathBuf, IpcError> {
        let root = if rules.folder.trim().is_empty() {
            let pictures = self.app.path().picture_dir().map_err(failed)?;
            pictures.join("Enten")
        } else {
            PathBuf::from(rules.folder.trim())
        };
        if !root.is_absolute() {
            return Err(failed("the folder for captures is not a whole path"));
        }
        let item = self.item.get();
        let series = item.and_then(|item| item.title.as_deref()).map(plain_name);
        let folder = match &series {
            Some(series) => root.join(series),
            None => root,
        };
        tokio::fs::create_dir_all(&folder).await.map_err(failed)?;
        let unit = item.and_then(|item| item.unit.as_ref());
        let name = [
            Some(series.unwrap_or_else(|| plain_name(&self.name))),
            unit.map(|unit| format!("E{:0>2}", unit.number)),
            Some(moment(at)),
        ];
        let name = name.into_iter().flatten().collect::<Vec<_>>().join(" - ");
        Ok(free(&folder, &name, extension))
    }

    fn taken(&self, kind: CaptureKind, path: PathBuf, at: f64, length: Option<f64>) -> Taken {
        let item = self.item.get();
        Taken {
            series_id: self.series(),
            unit_id: self.unit(),
            unit: item.and_then(|item| item.unit.clone()),
            kind,
            path,
            position_s: at,
            duration_s: length,
        }
    }

    /// How it plays now, for the second mpv.
    fn part(&self, settings: &Settings, subtitles: bool, (from_s, to_s): (f64, f64)) -> Part {
        let number = |name: &str| self.mpv.get(name).and_then(|id| id.parse::<i64>().ok());
        let state = self.state();
        let style = look(settings, "subtitles").and_then(|style| Style::deserialize(style).ok());
        let mut looks = style.unwrap_or_default().options();
        looks.extend(self.picture.lock().of_the_file());
        for name in ["sub-delay", "sub-speed", "audio-delay"] {
            if let Some(delay) = self.mpv.get(name) {
                looks.push((name, delay));
            }
        }
        let (subs, subs_from) = tracks::in_a_copy(&self.tracks());
        Part {
            from_s,
            to_s,
            audio: number("current-tracks/audio/id"),
            subs: subs.filter(|_| subtitles),
            subs_from: subs_from.filter(|_| subtitles),
            hdr: state.video.as_ref().is_some_and(|video| video.hdr),
            height: state.video.as_ref().map_or(0, |video| video.height),
            looks,
        }
    }

    /// Writes it down and makes its small picture, which it can do without.
    async fn keep_capture(
        &self,
        library: &Path,
        settings: &Settings,
        taken: Taken,
    ) -> Result<Capture, IpcError> {
        let at = taken.position_s;
        let mut capture = captures::add(&self.db, taken).await?;
        if let (Some(id), Ok(images)) = (capture.id, images(&self.app)) {
            let small = captures::small(&images, id);
            if let Some(folder) = small.parent() {
                let _ = tokio::fs::create_dir_all(folder).await;
            }
            // What still arrives has holes, so the picture that was just saved is made smaller instead.
            let (from, at) = if self.is_arriving() {
                (PathBuf::from(&capture.path), 0.0)
            } else {
                (self.file(), at)
            };
            let part = self.part(settings, false, (at, at));
            if let Err(e) = encode::write(library, &from, Form::Small, &part, &small).await {
                tracing::warn!(error = %e.message, "the small picture of a capture failed");
                capture.picture = None;
            }
        }
        Ok(capture)
    }
}

/// Copies a PNG as a picture, not as a file.
fn copy(app: &AppHandle, png: &Path) -> Result<(), IpcError> {
    let bytes = std::fs::read(png).map_err(failed)?;
    let image = Image::from_bytes(&bytes).map_err(failed)?;
    app.clipboard().write_image(&image).map_err(failed)
}

impl Watching {
    /// `S`: the picture of the moment, saved and copied.
    pub async fn still(&self, app: &AppHandle) -> Result<Capture, IpcError> {
        let session = self.playing()?;
        let library = resources(app)?;
        let settings = settings_of(app).await?;
        let rules = Rules::of(&settings);
        let at = session.mpv.number("time-pos").unwrap_or(0.0);
        let extension = match rules.still_format {
            StillFormat::Png => "png",
            StillFormat::Jpg => "jpg",
            StillFormat::Webp => "webp",
        };
        let path = session.place(&rules, at, extension).await?;
        let (own, to) = (Arc::clone(&session), path.clone());
        tokio::task::spawn_blocking(move || own.shoot(&rules, &to))
            .await
            .map_err(failed)??;
        let taken = session.taken(CaptureKind::Still, path, at, None);
        session.keep_capture(&library, &settings, taken).await
    }

    /// A clip or a GIF, from A to B.
    pub async fn clip(
        &self,
        app: &AppHandle,
        kind: CaptureKind,
        from_s: f64,
        to_s: f64,
    ) -> Result<Capture, IpcError> {
        let session = self.playing()?;
        // One at a time: each uses as much of the computer as it gets.
        let _turn = self
            .0
            .writes
            .try_lock()
            .map_err(|_| IpcError::new("capture_busy", "another clip is on its way"))?;
        let library = resources(app)?;
        let settings = settings_of(app).await?;
        let rules = Rules::of(&settings);
        let (from, to) = rules.part(kind, from_s, to_s)?;
        let form = rules.form(kind);
        let subtitles = rules.still_source != StillSource::Video;
        if session.is_arriving() {
            return Err(IpcError::new("clip_arriving", "it is not all here yet"));
        }
        let part = session.part(&settings, subtitles, (from, to));
        let path = session.place(&rules, from, form.extension()).await?;
        encode::write(&library, &session.file(), form, &part, &path).await?;
        let taken = session.taken(kind, path, from, Some(to - from));
        session.keep_capture(&library, &settings, taken).await
    }
}

impl Session {
    fn shoot(&self, rules: &Rules, to: &Path) -> Result<(), IpcError> {
        let source = match rules.still_source {
            StillSource::Video => "video",
            StillSource::Subtitles => "subtitles",
            StillSource::Window => "window",
        };
        let shot = |path: &Path| {
            let file = path.to_string_lossy();
            self.mpv
                .command(&["no-osd", "screenshot-to-file", &file, source])
                .map_err(|e| failed(e.message))
        };
        shot(to)?;
        if !rules.copy_to_clipboard {
            return Ok(());
        }
        // It is saved. When it cannot be copied, that is no reason to say that it failed.
        let copied = if rules.still_format == StillFormat::Png {
            copy(&self.app, to)
        } else {
            let png = std::env::temp_dir().join(format!("enten-{}.png", uuid::Uuid::new_v4()));
            let copied = shot(&png).and_then(|()| copy(&self.app, &png));
            let _ = std::fs::remove_file(&png);
            copied
        };
        if let Err(e) = copied {
            tracing::warn!(error = %e.message, "copying a still failed");
        }
        Ok(())
    }
}

/// Takes one out of the gallery. Its file goes to the recycle bin.
pub async fn remove(app: &AppHandle, db: &crate::db::Db, id: i64) -> Result<(), IpcError> {
    let bin = |path: PathBuf| trash::delete(path).map_err(|e| e.to_string());
    captures::remove(db, &images(app)?, id, bin).await
}

/// The small picture of a capture, for the page.
pub fn small_of(app: &AppHandle, id: i64) -> Option<PathBuf> {
    Some(captures::small(&images(app).ok()?, id))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rules(json: serde_json::Value) -> Rules {
        serde_json::from_value(json).unwrap()
    }

    #[test]
    fn a_name_says_what_it_is_of_and_when_and_never_takes_the_place_of_another() {
        assert_eq!(moment(872.9), "14m32s");
        assert_eq!(moment(3725.0), "1h02m05s");
        assert_eq!(moment(-1.0), "00m00s");
        let dir = tempfile::tempdir().unwrap();
        let first = free(dir.path(), "A - E01 - 14m32s", "png");
        std::fs::write(&first, b"x").unwrap();
        let second = free(dir.path(), "A - E01 - 14m32s", "png");
        assert!(second.ends_with("A - E01 - 14m32s (2).png"));
        std::fs::write(&second, b"x").unwrap();
        assert!(free(dir.path(), "A - E01 - 14m32s", "png").ends_with("A - E01 - 14m32s (3).png"));
    }

    #[test]
    fn a_part_is_no_longer_than_its_kind_may_be() {
        let usual = rules(serde_json::json!({}));
        assert_eq!(usual, Rules::default());
        let gif = |from, to| usual.part(CaptureKind::Gif, from, to);
        assert_eq!(gif(10.0, 15.0).unwrap(), (10.0, 15.0));
        assert_eq!(gif(10.0, 60.0).unwrap(), (10.0, 18.0));
        assert_eq!(gif(-3.0, 4.0).unwrap(), (0.0, 4.0));
        assert!(gif(10.0, 10.1).is_err());
        assert!(gif(12.0, 10.0).is_err());
        assert!(gif(f64::NAN, 10.0).is_err());
        let clip = usual.part(CaptureKind::Clip, 0.0, 900.0).unwrap();
        assert_eq!(clip, (0.0, LONGEST_CLIP_S));
        // Whatever the file of the settings says, a GIF stays a GIF.
        let vast =
            rules(serde_json::json!({ "gif": { "maxSeconds": 900, "width": 9000, "fps": 500 } }));
        assert_eq!(
            vast.part(CaptureKind::Gif, 0.0, 900.0).unwrap(),
            (0.0, 15.0)
        );
        let Form::Loop { width, fps, .. } = vast.form(CaptureKind::Gif) else {
            panic!("no loop");
        };
        assert_eq!((width, fps), (720, 30));
    }
}
