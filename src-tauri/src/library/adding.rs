//! *Drop to add* (`docs/reference/library.md` §6.13-11): files and folders from anywhere on this computer come into the
//! library. [`gather`] looks at what was dropped, and [`bring`] files it.

pub(super) mod bring;

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::info;
use super::layout::{base_of, is_book, is_main, is_page, is_subtitle, mode_of, strip_ext};
use super::moving::made_by_system;
use super::names::called;
use super::packing::is_comic_info;
use super::scan::{FEWEST_PAGES, Root, inside, is_away, is_hidden};
use super::sorting::{AddUnit, Batch, Fresh};
use crate::db::path_key;
use crate::error::IpcError;
use crate::safety::{ScanDecision, check_file_type};
use crate::series::{SeriesCandidate, SeriesCard};
use crate::settings::Mode;
use crate::trackers::SeriesRef;

/// More files than this in one drop is somebody's whole drive.
const MOST: usize = 50_000;
/// Of what is left out, this many are named.
const MOST_NAMED: usize = 200;

/// `AddLook` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddLook {
    pub groups: Vec<AddGroup>,
    /// What does not go in. The first ones.
    pub refused: Vec<Refused>,
    pub refused_count: usize,
    /// How many of those are of the other mode.
    pub other_mode: usize,
}

/// `AddGroup` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddGroup {
    /// The files, a chapter made of images as its folder, and the subtitles that go along.
    pub paths: Vec<String>,
    /// Without the subtitles.
    pub files: usize,
    pub in_library: bool,
    pub title: String,
    pub guess: Option<SeriesCard>,
    pub candidates: Vec<SeriesCandidate>,
    pub units: Vec<AddUnit>,
    pub bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Refused {
    pub path: String,
    pub reason: String,
}

/// One group, with the series the user wants it in. `None`: it waits in *Unsorted*.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddPick {
    pub paths: Vec<String>,
    pub series_ref: Option<SeriesRef>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AddHow {
    /// What was dropped stays where it is.
    Copy,
    Move,
}

/// What is in a drop.
#[derive(Debug, Default)]
pub(super) struct Gathered {
    pub files: Vec<Fresh>,
    /// Each with the video it belongs to.
    subtitles: Vec<(Fresh, String)>,
    refused: Vec<Refused>,
    other_mode: usize,
    /// The folders that were dropped whole.
    pub folders: Vec<PathBuf>,
}

impl Gathered {
    fn refuse(&mut self, path: &Path, reason: &str) {
        self.other_mode += usize::from(reason == "other_mode");
        self.refused.push(Refused {
            path: path.to_string_lossy().into_owned(),
            reason: reason.into(),
        });
    }

    /// With `library.packCbz`, what a folder of images says about itself goes in with them.
    pub fn told_along(&mut self) {
        let folder = |path: &str| Path::new(path).parent().map(Path::to_path_buf);
        let packed: HashSet<PathBuf> = self
            .files
            .iter()
            .filter(|file| !file.here && is_page(&file.path))
            .filter_map(|file| folder(&file.path))
            .collect();
        self.refused.retain(|one| {
            !is_comic_info(&one.path) || folder(&one.path).is_none_or(|of| !packed.contains(&of))
        });
    }

    pub fn answer(self, batches: Vec<Batch>) -> AddLook {
        let mut beside: HashMap<String, Vec<&Fresh>> = HashMap::new();
        for (subtitle, video) in &self.subtitles {
            beside.entry(path_key(video)).or_default().push(subtitle);
        }
        let groups = batches
            .into_iter()
            .map(|batch| {
                let along: Vec<&Fresh> = batch
                    .paths
                    .iter()
                    .filter_map(|path| beside.get(&path_key(path)))
                    .flatten()
                    .copied()
                    .collect();
                let more: u64 = along.iter().map(|one| one.size).sum();
                let files = batch.paths.len();
                let mut paths = batch.paths;
                paths.extend(along.into_iter().map(|one| one.path.clone()));
                AddGroup {
                    paths,
                    files,
                    in_library: batch.here,
                    title: batch.title,
                    guess: batch.guess,
                    candidates: batch.candidates,
                    units: batch.units,
                    bytes: batch.bytes + more,
                }
            })
            .collect();
        let mut refused = self.refused;
        let refused_count = refused.len();
        refused.truncate(MOST_NAMED);
        AddLook {
            groups,
            refused,
            refused_count,
            other_mode: self.other_mode,
        }
    }
}

struct Seen {
    path: PathBuf,
    base: PathBuf,
    size: u64,
}

/// Reads what was dropped, and sorts out what can go into this mode's library. `own` is where Enten keeps its own
/// things. `too_many` when it is no drop of some files.
pub(super) fn gather(
    mode: Mode,
    dropped: &[String],
    roots: &[Root],
    own: &Path,
) -> Result<Gathered, IpcError> {
    let mut found = Gathered::default();
    let mut seen = Vec::new();
    for path in tops(dropped) {
        // The folder around it can say the series, also of a file that was dropped alone.
        let above = path.parent().unwrap_or(&path).to_path_buf();
        match std::fs::metadata(&path) {
            Ok(meta) if meta.is_dir() => {
                walk(&path, &above, &mut seen, &mut found)?;
                found.folders.push(path);
            }
            Ok(meta) => seen.push(Seen {
                base: above.parent().unwrap_or(&above).to_path_buf(),
                size: meta.len(),
                path,
            }),
            Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => {
                found.refuse(&path, "no_permission");
            }
            Err(_) => found.refuse(&path, "file_missing"),
        }
    }

    let own = path_key(&own.to_string_lossy());
    let mut by_folder: BTreeMap<PathBuf, Vec<Seen>> = BTreeMap::new();
    let mut above: HashSet<PathBuf> = HashSet::new();
    for one in seen {
        let folder = one.path.parent().unwrap_or(&one.path).to_path_buf();
        for parent in folder.ancestors().skip(1) {
            if !parent.starts_with(&one.base) || !above.insert(parent.to_path_buf()) {
                break;
            }
        }
        by_folder.entry(folder).or_default().push(one);
    }
    let mut subtitles = Vec::new();
    let mut images: Vec<PathBuf> = Vec::new();
    for (folder, files) in by_folder {
        let named = |one: &Seen| one.path.to_string_lossy().into_owned();
        let pages = files.iter().filter(|one| is_page(&named(one))).count();
        let book = files.iter().any(|one| is_book(&named(one)));
        let enough = pages >= FEWEST_PAGES && !above.contains(&folder);
        // As a scan tells a chapter from a cover.
        let chapter = pages > 0 && !book && (enough || numbered(&folder, &files));
        let mut whole_folder = None;
        for one in files {
            let name = named(&one);
            let key = path_key(&name);
            let root = Root::of(roots, &key, mode_of(&name));
            let fresh = Fresh {
                path: name.clone(),
                base: root.map_or(one.base, |root| root.path.clone()),
                size: one.size,
                here: root.is_some(),
            };
            let page = is_page(&name);
            let reason = if root.is_none() && inside(&key, &own) {
                "own"
            } else if is_main(mode, &name) || mode == Mode::Manga && page && chapter {
                if root.is_some_and(|root| root.mode != mode) {
                    "other_mode"
                } else if let Some(reason) = (!fresh.here).then(|| wrong(&one.path)).flatten() {
                    reason
                } else {
                    found.files.push(fresh);
                    continue;
                }
            } else if fresh.here {
                // What else is in the library stays as it is.
                continue;
            } else if mode == Mode::Anime && is_subtitle(&name) {
                subtitles.push(fresh);
                continue;
            } else if page && chapter {
                whole_folder = Some("other_mode");
                continue;
            } else if !page && mode_of(&name).is_some_and(|of| of != mode) {
                "other_mode"
            } else {
                "not_media"
            };
            if page && (reason == "other_mode" || reason == "own") {
                whole_folder = Some(reason);
                continue;
            }
            found.refuse(&one.path, reason);
        }
        match whole_folder {
            Some("other_mode") => images.push(folder),
            Some(reason) => found.refuse(&folder, reason),
            None => {}
        }
    }
    // Beside videos they are scans and artwork, and no reason to look at the drop as manga.
    for folder in images {
        let reason = if found.files.is_empty() {
            "other_mode"
        } else {
            "not_media"
        };
        found.refuse(&folder, reason);
    }

    let videos: Vec<PathBuf> = found
        .files
        .iter()
        .filter(|file| !file.here && is_main(Mode::Anime, &file.path))
        .map(|file| PathBuf::from(&file.path))
        .collect();
    for subtitle in subtitles {
        let path = PathBuf::from(&subtitle.path);
        match (video_of(&path, &videos), wrong(&path)) {
            (_, Some(reason)) => found.refuse(&path, reason),
            (Some(at), None) => {
                let video = videos[at].to_string_lossy().into_owned();
                found.subtitles.push((subtitle, video));
            }
            (None, None) => found.refuse(&path, "no_video"),
        }
    }
    // The page offers to look again in the other mode, so those are not lost among readmes.
    found
        .refused
        .sort_by_key(|one| (one.reason != "other_mode", one.path.clone()));
    Ok(found)
}

/// The dropped paths, without those that are in another one.
fn tops(dropped: &[String]) -> Vec<PathBuf> {
    let mut paths: Vec<PathBuf> = dropped
        .iter()
        .map(|path| Path::new(path).components().collect::<PathBuf>())
        .filter(|path| path.is_absolute())
        .collect();
    paths.sort_by_key(|path| path.components().count());
    let mut tops: Vec<PathBuf> = Vec::new();
    for path in paths {
        let key = path_key(&path.to_string_lossy());
        let known = tops.iter().any(|top| {
            let top = path_key(&top.to_string_lossy());
            top == key || inside(&key, &top)
        });
        if !known {
            tops.push(path);
        }
    }
    tops
}

/// Links are not followed: they can lead out of what the user dropped, and in circles.
fn walk(
    top: &Path,
    base: &Path,
    seen: &mut Vec<Seen>,
    found: &mut Gathered,
) -> Result<(), IpcError> {
    let mut folders = vec![top.to_path_buf()];
    while let Some(folder) = folders.pop() {
        let Ok(entries) = std::fs::read_dir(&folder) else {
            found.refuse(&folder, "no_permission");
            continue;
        };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            let skip = kind.is_symlink() || is_hidden(&name) || made_by_system(&name);
            if skip || info::is_info(&name) {
                continue;
            }
            if kind.is_dir() {
                folders.push(entry.path());
                continue;
            }
            seen.push(Seen {
                path: entry.path(),
                base: base.to_path_buf(),
                size: entry.metadata().map(|meta| meta.len()).unwrap_or_default(),
            });
            if seen.len() > MOST {
                return Err(IpcError::new(
                    "too_many",
                    "that is more than can be added at once",
                ));
            }
        }
    }
    Ok(())
}

fn numbered(folder: &Path, files: &[Seen]) -> bool {
    let below = files
        .first()
        .and_then(|one| folder.strip_prefix(&one.base).ok());
    below.is_some_and(|below| {
        let called = called(Mode::Manga, &below.to_string_lossy());
        called.unit.is_some()
    })
}

/// [`mismatch`], for a look. A file that is only in the cloud would be fetched whole for its first bytes: that is left
/// for when it comes in.
fn wrong(path: &Path) -> Option<&'static str> {
    let away = std::fs::metadata(path).is_ok_and(|meta| is_away(&meta));
    if away { None } else { mismatch(path) }
}

/// Why a file is not what its name says, as for a download.
pub(super) fn mismatch(path: &Path) -> Option<&'static str> {
    match check_file_type(path) {
        (ScanDecision::Pass, _) => None,
        (_, Some(reason)) if reason == "file_missing" => Some(match path.exists() {
            true => "no_permission",
            false => "file_missing",
        }),
        (_, Some(reason)) if reason == "read_error" => Some("no_permission"),
        _ => Some("type_mismatch"),
    }
}

/// The video a subtitle is named after, the nearest one when several are.
pub(super) fn video_of(subtitle: &Path, videos: &[PathBuf]) -> Option<usize> {
    let stem = |path: &Path| strip_ext(base_of(&path.to_string_lossy())).to_string();
    let name = stem(subtitle);
    let near = |video: &Path| {
        let (a, b) = (subtitle.components(), video.components());
        a.zip(b).take_while(|(a, b)| a == b).count()
    };
    videos
        .iter()
        .enumerate()
        .filter(|(_, video)| name.starts_with(&stem(video)))
        .max_by_key(|(_, video)| (stem(video).len(), near(video)))
        .map(|(at, _)| at)
}

#[cfg(test)]
mod tests;
