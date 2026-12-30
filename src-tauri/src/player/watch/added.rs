//! *Add subtitles…* while something plays (F44). An episode of the Library gets a copy beside its video, as from the Series
//! page. For any other video nothing is written to its folder: the subtitles stay where they are, and Enten remembers where.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use super::tracks::{Track, TrackKind};
use super::{Session, Watching, opened, settings_of};
use crate::db::{Db, path_key};
use crate::error::IpcError;
use crate::library::{self, AddedSubtitles, Library, NewSubtitle, Refused};

/// For one video. The oldest are forgotten.
const KEPT: usize = 20;

/// Subtitles that lie somewhere else than their video.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub(super) struct Elsewhere {
    pub path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lang: Option<String>,
}

impl From<Elsewhere> for NewSubtitle {
    fn from(Elsewhere { path, lang }: Elsewhere) -> Self {
        Self { path, lang }
    }
}

/// `subtitle_add`, and what the player needs to take them away again.
#[derive(Debug, Clone, Default, Serialize)]
pub struct AddedHere {
    #[serde(flatten)]
    pub added: AddedSubtitles,
    /// As the player has them, for `player_drop_subtitles`.
    pub paths: Vec<String>,
}

fn is_same(one: &str, other: &str) -> bool {
    path_key(one) == path_key(other)
}

/// Those there were with the new ones after them, each once.
fn joined(before: Vec<Elsewhere>, new: &[Elsewhere]) -> Vec<Elsewhere> {
    let mut all = before;
    all.retain(|old| !new.iter().any(|one| is_same(&one.path, &old.path)));
    all.extend(new.iter().cloned());
    let over = all.len().saturating_sub(KEPT);
    all.split_off(over)
}

/// Of `.idx` and `.sub` mpv opens the first and finds the other.
fn without_halves(paths: Vec<PathBuf>) -> Vec<PathBuf> {
    let is = |path: &Path, ending: &str| {
        path.extension()
            .is_some_and(|own| own.eq_ignore_ascii_case(ending))
    };
    let stem = |path: &Path| path_key(&path.with_extension("").to_string_lossy());
    let whole: Vec<String> = paths
        .iter()
        .filter(|path| is(path, "idx"))
        .map(|path| stem(path))
        .collect();
    paths
        .into_iter()
        .filter(|path| !(is(path, "sub") && whole.contains(&stem(path))))
        .collect()
}

impl Watching {
    /// The first one is shown, also when the player has it already. That one is not new, so *Undo* leaves it.
    pub async fn add_subtitles(
        &self,
        app: &AppHandle,
        db: &Db,
        files: Vec<NewSubtitle>,
    ) -> Result<AddedHere, IpcError> {
        if files.is_empty() || files.len() > KEPT {
            return Err(IpcError::new("invalid_args", "too many files, or none"));
        }
        let session = self.playing()?;
        let mut out = AddedHere::default();
        let mut shown = None;
        let file_id = session.item.get().map(|item| item.file_id);
        if let Some(file_id) = file_id {
            let library = app.state::<Library>();
            out.added = library.add_subtitles(app, db, file_id, files).await?;
            let copies = library::places_of(db, &out.added.file_ids).await?;
            for path in without_halves(copies) {
                session.give(&path, None).await?;
                out.paths.push(path.to_string_lossy().into_owned());
            }
            shown = out.paths.first().cloned();
        } else {
            let safety = settings_of(app).await?.safety.clone();
            let mut new = Vec::new();
            for NewSubtitle { path, lang } in files {
                if session.track_from(&path).is_some() {
                    shown.get_or_insert_with(|| path.clone());
                    let reason = "already_there".into();
                    out.added.left.push(Refused { path, reason });
                    continue;
                }
                let refused = library::look_at_subtitle(db, &safety, &path, lang.as_deref());
                if let Some(reason) = refused.await? {
                    out.added.left.push(Refused { path, reason });
                    continue;
                }
                let one = Elsewhere { path, lang };
                session.give(Path::new(&one.path), Some(&one)).await?;
                shown.get_or_insert_with(|| one.path.clone());
                out.paths.push(one.path.clone());
                new.push(one);
            }
            out.added.added = new.len();
            if !new.is_empty() {
                let video = session.file();
                let before = opened::subtitles(db, &video).await?;
                opened::set_subtitles(db, &video, &joined(before, &new)).await?;
            }
        }
        if let Some(shown) = shown
            && let Some(track) = session.track_from(&shown)
        {
            session.pick(TrackKind::Subs, Some(track.id)).await?;
        }
        Ok(out)
    }

    /// *Undo*. The copies of an episode are the caller's: `files_bin` has them.
    pub async fn drop_subtitles(&self, db: &Db, paths: Vec<String>) -> Result<(), IpcError> {
        let session = self.playing()?;
        for path in &paths {
            while let Some(track) = session.track_from(path) {
                session
                    .mpv
                    .command(&["sub-remove", &track.id.to_string()])?;
            }
        }
        if session.item.get().is_none() {
            let video = session.file();
            let mut kept = opened::subtitles(db, &video).await?;
            kept.retain(|one| !paths.iter().any(|path| is_same(path, &one.path)));
            opened::set_subtitles(db, &video, &kept).await?;
        }
        Ok(())
    }
}

impl Session {
    /// mpv reads the file, which is on the disk and may be slow. One that it has already is not there twice.
    async fn give(
        self: &Arc<Self>,
        path: &Path,
        named: Option<&Elsewhere>,
    ) -> Result<(), IpcError> {
        let own = Arc::clone(self);
        let path = path.to_path_buf();
        let lang = named.map(|one| one.lang.clone().unwrap_or_default());
        tokio::task::spawn_blocking(move || own.load(&path, lang.as_deref()))
            .await
            .map_err(|e| IpcError::new("internal", e.to_string()))?
    }

    /// `lang`: of one that lies elsewhere, which also gets a name. mpv reads both out of the names of the others.
    fn load(&self, path: &Path, lang: Option<&str>) -> Result<(), IpcError> {
        let path_text = path.to_string_lossy();
        if self.track_from(&path_text).is_some() {
            return Ok(());
        }
        let mut words = vec!["sub-add", &*path_text, "auto"];
        let name = path.file_stem().unwrap_or_default().to_string_lossy();
        if let Some(lang) = lang {
            words.push(&name);
            if !lang.is_empty() {
                words.push(lang);
            }
        }
        self.mpv.command(&words)
    }

    /// Those that were added the last time and are still there.
    pub(super) async fn bring_back(self: &Arc<Self>, subtitles: Vec<Elsewhere>) {
        for one in subtitles {
            let path = PathBuf::from(&one.path);
            if !library::is_still_subtitle(&path).await {
                continue;
            }
            if let Err(e) = self.give(&path, Some(&one)).await {
                tracing::warn!(error = %e.message, "subtitles that were added before did not open");
            }
        }
    }

    fn track_from(&self, path: &str) -> Option<Track> {
        let from = |track: &Track| {
            let own = track.external.as_deref();
            track.kind == TrackKind::Subs && own.is_some_and(|own| is_same(own, path))
        };
        self.tracks().into_iter().find(from)
    }
}

/// A download came into the Library: what was added while it arrived is copied beside its video, like any other.
pub(super) fn take_along(app: &AppHandle, db: &Db, file_id: i64, subtitles: Vec<Elsewhere>) {
    if subtitles.is_empty() {
        return;
    }
    let (app, db) = (app.clone(), db.clone());
    // On its own: whoever files the download may still hold what this waits for.
    tauri::async_runtime::spawn(async move {
        let files = subtitles.into_iter().map(NewSubtitle::from).collect();
        let library = app.state::<Library>();
        match library.add_subtitles(&app, &db, file_id, files).await {
            Ok(added) if added.left.is_empty() => {}
            Ok(added) => {
                tracing::warn!(
                    left = added.left.len(),
                    "subtitles of a download stayed out"
                );
            }
            Err(e) => {
                tracing::warn!(error = %e.message, "subtitles of a download were not copied");
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(path: &str, lang: Option<&str>) -> Elsewhere {
        Elsewhere {
            path: path.into(),
            lang: lang.map(String::from),
        }
    }

    #[test]
    fn the_same_file_is_kept_once_and_the_oldest_go() {
        let before = vec![at(r"C:\subs\One.srt", None), at(r"C:\subs\Two.srt", None)];
        let new = [at("C:/subs/one.srt", Some("es"))];
        let all = joined(before, &new);
        assert_eq!(all.len(), 2);
        assert_eq!(all[1], new[0]);
        let many = (0..KEPT + 3).map(|n| at(&format!(r"C:\{n}.srt"), None));
        let all = joined(many.collect(), &[at(r"C:\last.srt", None)]);
        assert_eq!(all.len(), KEPT);
        assert_eq!(
            (all[0].path.as_str(), all[KEPT - 1].path.as_str()),
            (r"C:\4.srt", r"C:\last.srt")
        );
    }

    #[test]
    fn pictures_and_their_times_are_one() {
        let paths = [r"C:\a.sub", r"C:\A.idx", r"C:\b.sub", r"C:\c.srt"];
        let left = without_halves(paths.iter().map(PathBuf::from).collect());
        assert_eq!(
            left,
            [r"C:\A.idx", r"C:\b.sub", r"C:\c.srt"].map(PathBuf::from)
        );
    }
}
