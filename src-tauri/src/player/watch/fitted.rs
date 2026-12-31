//! *Fit to the sound* (F44): subtitles that were made for another release come too early or too late, or drift away. Enten
//! listens to the whole video, finds where their lines belong (`voices`), and keeps that for these subtitles of this video.

use std::sync::atomic::Ordering;

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

use super::tracks::{Track, TrackKind};
use super::voices::{self, Place};
use super::{Session, Watching, opened, resources, seconds};
use crate::error::IpcError;

/// Where the lines of some subtitles belong, in one video.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Fit {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    lang: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    title: Option<String>,
    /// They are in a file of their own.
    #[serde(default)]
    beside: bool,
    /// More: later.
    pub ms: i64,
    /// Their times are multiplied by it.
    pub stretch: f64,
}

impl Fit {
    fn new(track: &Track, ms: i64, stretch: f64) -> Self {
        Self {
            lang: track.lang.clone(),
            title: track.title.clone(),
            beside: track.external.is_some(),
            ms,
            stretch,
        }
    }

    fn is_of(&self, track: &Track) -> bool {
        self.beside == track.external.is_some()
            && self.lang == track.lang
            && self.title == track.title
    }
}

/// What was done.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Fitted {
    /// How much later than their own times the lines come now.
    pub ms: i64,
    /// 1 is as they were written.
    pub stretch: f64,
}

/// `null` in the database when nothing is fitted.
pub(super) fn written(fits: &[Fit]) -> Option<String> {
    (!fits.is_empty())
        .then(|| serde_json::to_string(fits).ok())
        .flatten()
}

pub(super) fn read(text: Option<String>) -> Vec<Fit> {
    let fits: Vec<Fit> = text
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    // Nothing else comes from here, and mpv would take any number.
    let sane = |fit: &Fit| fit.stretch.is_finite() && (0.8..=1.25).contains(&fit.stretch);
    fits.into_iter().filter(sane).collect()
}

impl Session {
    /// How the subtitles that are shown were fitted.
    pub(super) fn fit(&self, tracks: &[Track]) -> Option<Fit> {
        let shown = tracks
            .iter()
            .find(|track| track.kind == TrackKind::Subs && track.selected)?;
        let fits = self.fits.lock();
        fits.iter().find(|fit| fit.is_of(shown)).cloned()
    }

    /// Each has its own time: the subtitles that are shown now come where they belong.
    pub(super) fn retime(&self) -> Result<(), IpcError> {
        let fit = self.fit(&self.tracks());
        let (ms, stretch) = fit.map_or_else(
            || (self.plain_delay.load(Ordering::Relaxed), 1.0),
            |fit| (fit.ms, fit.stretch),
        );
        self.mpv.set("sub-speed", &stretch.to_string())?;
        self.mpv.set("sub-delay", &seconds(ms))?;
        self.changed.store(true, Ordering::Relaxed);
        Ok(())
    }

    /// `None`: they go by the delay of the series again.
    pub(super) async fn set_fit(
        &self,
        track: &Track,
        fitted: Option<Fitted>,
    ) -> Result<(), IpcError> {
        let fits = {
            let mut fits = self.fits.lock();
            fits.retain(|fit| !fit.is_of(track));
            fits.extend(fitted.map(|to| Fit::new(track, to.ms, to.stretch)));
            fits.clone()
        };
        self.retime()?;
        match self.item.get() {
            Some(item) => opened::set_fits_of_file(&self.db, item.file_id, &fits).await,
            None => opened::set_fits(&self.db, &self.file(), &fits).await,
        }
    }
}

impl Watching {
    /// Listens to the video and puts the subtitles that are shown where they belong. It takes a few seconds.
    pub async fn fit_subtitles(&self, app: &AppHandle) -> Result<Fitted, IpcError> {
        let session = self.playing()?;
        let (tracks, shown) = session.written()?;
        if session.coming().is_some() {
            return Err(IpcError::new(
                "fit_arriving",
                "the video is still being downloaded",
            ));
        }
        let unsure = || IpcError::new("fit_unsure", "no place is clearly the right one");
        let heard = tracks
            .iter()
            .find(|track| track.kind == TrackKind::Audio && track.selected)
            .ok_or_else(unsure)?;
        let library = resources(app)?;
        let _one = session.reads.lock().await;
        let scratch = std::env::temp_dir().join(format!("enten-{}.pcm", uuid::Uuid::new_v4()));
        let sound = Some((heard.id, scratch.clone()));
        let read = session.read(&library, &tracks, sound).await;
        let bytes = tokio::fs::read(&scratch).await;
        let _ = tokio::fs::remove_file(&scratch).await;
        let (lines, from_s) = read?;
        let bytes = bytes.map_err(|e| IpcError::new("lines_failed", e.to_string()))?;
        let times: Vec<_> = lines.iter().map(|one| (one.start_s, one.end_s)).collect();
        session.know(shown.id, lines);
        let place = tokio::task::spawn_blocking(move || voices::place(&bytes, from_s, &times))
            .await
            .map_err(|e| IpcError::new("internal", e.to_string()))?;
        let fitted = match place {
            Place::Fits { later_s, speed } => Fitted {
                ms: (later_s * 1000.0).round() as i64,
                stretch: speed,
            },
            Place::OtherCut => {
                return Err(IpcError::new(
                    "fit_other_cut",
                    "the beginning belongs somewhere else than the end",
                ));
            }
            Place::Unsure => return Err(unsure()),
        };
        session.set_fit(&shown, Some(fitted)).await?;
        Ok(fitted)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn track(lang: Option<&str>, title: &str, beside: Option<&str>) -> Track {
        Track {
            id: 1,
            kind: TrackKind::Subs,
            lang: lang.map(Into::into),
            title: Some(title.into()),
            selected: true,
            forced: false,
            external: beside.map(Into::into),
        }
    }

    #[test]
    fn a_fit_belongs_to_one_of_the_subtitles() {
        let added = track(Some("es"), "es.srt", Some(r"C:\a.es.srt"));
        let fits = vec![Fit::new(&added, 8300, 25.0 / 24.0)];
        let back = read(written(&fits));
        assert_eq!(back, fits);
        assert!(back[0].is_of(&added));
        assert!(!back[0].is_of(&track(Some("es"), "es.srt", None)));
        assert!(!back[0].is_of(&track(Some("en"), "es.srt", Some(r"C:\a.srt"))));
        assert_eq!(written(&[]), None);
        assert!(read(Some("nonsense".into())).is_empty());
        assert!(read(Some(r#"[{"ms":1,"stretch":900}]"#.into())).is_empty());
    }
}
