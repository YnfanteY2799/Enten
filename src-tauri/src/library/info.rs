//! The info file, `.enten/series.json` in the folder of a series (D-88, `docs/reference/library.md` §6.13-7): which
//! series the folder is of, so that it is known again on another computer, or after a rebuild, without asking AniList.
//!
//! Folders get copied and shared: nothing about the user is in it, and what one says is not trusted blindly.

use std::collections::hash_map::DefaultHasher;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::hash::{Hash, Hasher};
use std::io::Read;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::filing::blocking;
use super::inside::Inside;
use super::layout::{is_main, is_page, mode_of};
use super::names::{Called, above_extras, called, is_a_part, names_a_series};
use super::scan::{Root, is_away};
use crate::db::{Db, path_key};
use crate::error::IpcError;
use crate::parse::normalize_title;
use crate::series::title_key;
use crate::settings::Mode;
use crate::trackers::ids::anilist_id_sql;
use crate::trackers::media::{Media, MediaTitle};

const FOLDER: &str = ".enten";
const FILE: &str = "series.json";
const PART: &str = "series.json.part";
const VERSION: u32 = 1;
/// More than this is not one of ours.
const MOST: u64 = 64 * 1024;
const MOST_CHARS: usize = 300;
const MOST_NAMES: usize = 60;
const MOST_SYNONYMS: usize = 20;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub(super) struct Info {
    /// The version of this file. It also says that Enten wrote it.
    enten: u32,
    pub mode: Mode,
    pub anilist: i64,
    /// The user's own title.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default)]
    series: Facts,
    /// What the names of the files here say, as Enten reads them. "Berserk" can be more than one series.
    #[serde(default)]
    names: BTreeSet<Name>,
}

/// What AniList says of the series, for when it cannot be asked.
#[derive(Debug, Clone, Default, PartialEq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Facts {
    #[serde(skip_serializing_if = "Option::is_none")]
    romaji: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    english: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    native: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    synonyms: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    format: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    year: Option<i64>,
    /// Episodes or chapters.
    #[serde(skip_serializing_if = "Option::is_none")]
    units: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    volumes: Option<i64>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    adult: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub(super) struct Name {
    name: String,
    #[serde(default = "first", skip_serializing_if = "is_first")]
    season: u32,
}

fn first() -> u32 {
    1
}

#[allow(clippy::trivially_copy_pass_by_ref)] // serde asks for a reference
fn is_first(season: &u32) -> bool {
    *season == 1
}

/// What an info file says about a file beside it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Claim {
    /// Its name is one of the series, or it has none of its own.
    Sure,
    /// It has a name the file does not know. AniList is asked about that one first.
    Maybe,
    No,
}

/// What a file calls its series, with the season. `None` when it only has a number.
fn name_of(called: &Called, inside: Option<&Inside>) -> Option<Name> {
    let told = inside.and_then(|inside| inside.series.as_deref());
    let name = match told.filter(|_| called.borrowed || called.key.is_empty()) {
        Some(series) => normalize_title(series),
        None => called.key.clone(),
    };
    (!name.is_empty()).then(|| Name {
        name,
        season: called.season.unwrap_or(1),
    })
}

impl Info {
    fn titles(&self) -> impl Iterator<Item = (String, u32)> {
        let facts = &self.series;
        [&facts.romaji, &facts.english, &facts.native]
            .into_iter()
            .flatten()
            .chain(&facts.synonyms)
            .filter_map(|title| title_key(title, self.mode))
    }

    pub fn claim(&self, called: &Called, inside: Option<&Inside>) -> Claim {
        let name = name_of(called, inside);
        let is_title = |name: &Name| {
            self.titles()
                .any(|(key, season)| key == name.name && season == name.season)
        };
        // As anywhere else, only a title says enough about a file without a number. A film needs none.
        let counted = called.unit.is_some() || called.extra || self.series.units == Some(1);
        // A novel in the folder of its manga, with the same name.
        let is_other = inside.is_some_and(|inside| inside.novel)
            && self.series.format.as_deref() != Some("NOVEL");
        if let Some(name) = &name
            && !is_other
            && (is_title(name) || counted && self.names.contains(name))
        {
            return Claim::Sure;
        }
        // Episode 3 of the second season is not in the first one, whatever folder it is in.
        let season = called.season.unwrap_or(1);
        let mut seasons = self.names.iter().map(|name| name.season).peekable();
        let fits = called.extra || seasons.peek().is_none() || seasons.any(|one| one == season);
        // The name of a folder can be changed by anyone, and this file went along.
        let own = name.is_some()
            && (!called.borrowed || inside.is_some_and(|inside| inside.series.is_some()));
        match (fits, own) {
            (false, _) => Claim::No,
            (true, false) if counted => Claim::Sure,
            (true, _) => Claim::Maybe,
        }
    }

    /// Enough of a series to show it before AniList is asked. `None` when nothing in here has a title.
    pub fn media(&self) -> Option<Media> {
        let facts = self.series.clone();
        let titles = [&facts.romaji, &facts.english, &facts.native];
        titles.into_iter().flatten().next()?;
        let (episodes, chapters) = match self.mode {
            Mode::Anime => (facts.units, None),
            Mode::Manga => (None, facts.units),
        };
        Some(Media {
            id: self.anilist,
            format: facts.format,
            episodes,
            chapters,
            volumes: facts.volumes,
            season_year: facts.year,
            title: MediaTitle {
                romaji: facts.romaji,
                english: facts.english,
                native: facts.native,
            },
            synonyms: facts.synonyms,
            is_adult: facts.adult,
            ..Media::default()
        })
    }

    /// Anyone can have written it.
    fn cleaned(mut self) -> Option<Self> {
        if self.enten == 0 || !(1..1_000_000_000).contains(&self.anilist) {
            return None;
        }
        let line = |text: Option<String>| {
            let text = text?;
            let text: Vec<&str> = text
                .split(|c: char| c.is_whitespace() || c.is_control())
                .filter(|word| !word.is_empty())
                .collect();
            let text: String = text.join(" ").chars().take(MOST_CHARS).collect();
            (!text.is_empty()).then_some(text)
        };
        let count = |number: Option<i64>| number.filter(|n| (1..100_000).contains(n));
        self.title = line(self.title);
        let facts = &mut self.series;
        for title in [&mut facts.romaji, &mut facts.english, &mut facts.native] {
            *title = line(title.take());
        }
        facts.synonyms = std::mem::take(&mut facts.synonyms)
            .into_iter()
            .filter_map(|title| line(Some(title)))
            .take(MOST_SYNONYMS)
            .collect();
        facts.format = facts.format.take().filter(|format| {
            format.len() <= 20
                && format
                    .bytes()
                    .all(|byte| byte.is_ascii_uppercase() || byte == b'_')
        });
        facts.year = facts.year.filter(|year| (1900..2200).contains(year));
        facts.units = count(facts.units);
        facts.volumes = count(facts.volumes);
        self.names = std::mem::take(&mut self.names)
            .into_iter()
            .filter(|name| !name.name.is_empty() && name.name.chars().count() <= MOST_CHARS)
            .take(MOST_NAMES)
            .collect();
        Some(self)
    }
}

/// The folder itself, never a link to somewhere else.
fn home_in(folder: &Path) -> Option<PathBuf> {
    let home = folder.join(FOLDER);
    std::fs::symlink_metadata(&home)
        .is_ok_and(|meta| meta.is_dir())
        .then_some(home)
}

/// The info file of a folder, when there is one that makes sense.
fn read(folder: &Path) -> Option<Info> {
    let path = home_in(folder)?.join(FILE);
    let meta = std::fs::symlink_metadata(&path).ok()?;
    if !meta.is_file() || meta.len() > MOST || is_away(&meta) {
        return None;
    }
    let mut bytes = Vec::new();
    std::fs::File::open(&path)
        .ok()?
        .take(MOST)
        .read_to_end(&mut bytes)
        .ok()?;
    serde_json::from_slice::<Info>(&bytes).ok()?.cleaned()
}

/// True for a file of Enten that a download brought with it. It speaks of somebody else's library.
pub(super) fn is_info(path: &str) -> bool {
    path.split(['/', '\\'])
        .any(|part| part.eq_ignore_ascii_case(FOLDER))
}

/// The info files above some files. Each folder is looked into once.
#[derive(Default)]
pub(super) struct Shelves(HashMap<PathBuf, Option<Info>>);

impl Shelves {
    /// The nearest one between a file and the folder of the library, which never has one.
    pub fn above(&mut self, path: &Path, root: &Path, mode: Mode) -> Option<Info> {
        let mut folder = path.parent();
        while let Some(at) = folder.filter(|at| at.starts_with(root) && *at != root) {
            let found = self
                .0
                .entry(at.to_path_buf())
                .or_insert_with(|| read(at).filter(|info| info.mode == mode));
            if found.is_some() {
                return found.clone();
            }
            folder = at.parent();
        }
        None
    }
}

/// Takes the info file out of a folder that has nothing else, so that the folder can go. Any other file stops it.
pub(super) fn let_go(folder: &Path) {
    let Some(home) = home_in(folder) else { return };
    let only = std::fs::read_dir(folder).is_ok_and(|mut entries| {
        entries.all(|entry| entry.is_ok_and(|entry| entry.file_name() == FOLDER))
    });
    if only {
        remove(&home);
    }
}

pub(super) fn is_its_folder(name: &std::ffi::OsStr) -> bool {
    name == FOLDER
}

/// False when it could not go. Only what Enten puts there.
fn remove(home: &Path) -> bool {
    let _ = std::fs::remove_file(home.join(PART));
    let gone = match std::fs::remove_file(home.join(FILE)) {
        Ok(()) => true,
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
    };
    let _ = std::fs::remove_dir(home);
    gone
}

fn write(folder: &Path, info: &Info) -> std::io::Result<()> {
    let home = folder.join(FOLDER);
    if home_in(folder).is_none() {
        std::fs::create_dir(&home)?;
        hide(&home);
    }
    let mut text = serde_json::to_string_pretty(info)?;
    text.push('\n');
    let part = home.join(PART);
    std::fs::write(&part, text)?;
    std::fs::rename(&part, home.join(FILE)).inspect_err(|_| {
        let _ = std::fs::remove_file(&part);
    })
}

/// A dot hides it everywhere but on Windows.
#[cfg(windows)]
fn hide(folder: &Path) {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::Storage::FileSystem::{FILE_ATTRIBUTE_HIDDEN, SetFileAttributesW};
    use windows::core::PCWSTR;

    let path: Vec<u16> = folder.as_os_str().encode_wide().chain([0]).collect();
    // SAFETY: `path` ends with a zero and outlives the call.
    if let Err(e) = unsafe { SetFileAttributesW(PCWSTR(path.as_ptr()), FILE_ATTRIBUTE_HIDDEN) } {
        tracing::debug!(error = %e, "the folder of an info file is not hidden");
    }
}

#[cfg(not(windows))]
fn hide(_: &Path) {}

/// A file of the library that is there.
#[derive(Debug, Clone, Hash)]
struct Row {
    path: String,
    series_id: Option<i64>,
    import: bool,
    inside: Option<String>,
}

/// What Enten knows of a series that can have an info file.
#[derive(Debug, Clone, Hash)]
struct Known {
    anilist: i64,
    mode: Mode,
    title: Option<String>,
    facts: Facts,
}

/// The files of a folder, and of the ones in it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Holds {
    One(i64),
    Several,
}

struct Folder {
    path: PathBuf,
    holds: Holds,
    /// Something in it came from qBittorrent.
    import: bool,
}

/// What was there the last time, so that a change of one series does not read every folder again.
#[derive(Default)]
pub(super) struct Kept {
    last: Option<u64>,
    /// `None`: there is none in it, and there should be none.
    folders: HashMap<String, Option<Info>>,
}

impl Kept {
    /// After folders moved, or files went away.
    pub fn forget(&mut self) {
        *self = Self::default();
    }
}

type Series = HashMap<i64, Known>;

async fn rows(db: &Db) -> Result<(Vec<Row>, Series), IpcError> {
    let files: Vec<(String, Option<i64>, bool, Option<String>)> = sqlx::query_as(
        "SELECT path, series_id, origin = 'import', inside FROM files WHERE missing_at IS NULL ORDER BY path",
    )
    .fetch_all(&db.reader)
    .await?;
    let files = files
        .into_iter()
        .map(|(path, series_id, import, inside)| Row {
            path,
            series_id,
            import,
            inside,
        })
        .collect();
    let series: Vec<sqlx::sqlite::SqliteRow> = sqlx::query(
        concat!(
            "SELECT s.id, s.mode, ",
            anilist_id_sql!("s"),
            " AS anilist_id, NULLIF(s.title_user, '') AS title_user, s.title_romaji, s.title_english, s.title_native, s.format, s.season_year, \
           s.total_units, s.total_volumes, COALESCE(s.synonyms, '[]') AS synonyms, COALESCE(json_extract(s.metadata_json, '$.adult'), 0) = 1 AS adult \
         FROM series s WHERE ",
            anilist_id_sql!("s"),
            " > 0 AND s.id IN (SELECT series_id FROM files WHERE missing_at IS NULL)",
        ),
    )
    .fetch_all(&db.reader)
    .await?;
    let mut known = HashMap::with_capacity(series.len());
    for row in series {
        use sqlx::Row as _;
        let text = |name: &str| -> Result<Option<String>, sqlx::Error> {
            Ok(row
                .try_get::<Option<String>, _>(name)?
                .filter(|text| !text.is_empty()))
        };
        let mut synonyms: Vec<String> =
            serde_json::from_str(&row.try_get::<String, _>("synonyms")?).unwrap_or_default();
        synonyms.truncate(MOST_SYNONYMS);
        let facts = Facts {
            romaji: text("title_romaji")?,
            english: text("title_english")?,
            native: text("title_native")?,
            synonyms,
            format: text("format")?,
            year: row.try_get("season_year")?,
            units: row.try_get("total_units")?,
            volumes: row.try_get("total_volumes")?,
            adult: row.try_get("adult")?,
        };
        known.insert(
            row.try_get("id")?,
            Known {
                anilist: row.try_get("anilist_id")?,
                mode: Mode::from_label(&row.try_get::<String, _>("mode")?),
                title: text("title_user")?,
                facts,
            },
        );
    }
    Ok((files, known))
}

/// A file with a series, by the folders below the library's one.
struct Placed<'a> {
    row: &'a Row,
    root: &'a Root,
    below: Vec<String>,
}

impl Placed<'_> {
    /// The folder `depth` levels below the library's one.
    fn folder(&self, depth: usize) -> PathBuf {
        let mut path = self.root.path.clone();
        path.extend(&self.below[..depth]);
        path
    }
}

fn key_of(path: &Path) -> String {
    path_key(&path.to_string_lossy())
}

/// Every folder of the library with files in it, and the info that belongs in some of them.
fn wanted(
    roots: &[Root],
    rows: &[Row],
    series: &Series,
) -> (HashMap<String, Folder>, BTreeMap<String, Info>) {
    let mut placed = Vec::new();
    for row in rows {
        let key = path_key(&row.path);
        let Some(root) = Root::of(roots, &key, mode_of(&row.path)) else {
            continue;
        };
        let skip = root.path.components().count();
        let mut below: Vec<String> = Path::new(&row.path)
            .components()
            .skip(skip)
            .map(|part| part.as_os_str().to_string_lossy().into_owned())
            .collect();
        below.pop();
        placed.push(Placed { row, root, below });
    }

    let mut folders: HashMap<String, Folder> = HashMap::new();
    for one in &placed {
        // Without a series it says nothing: it can still get this one.
        let Some(id) = one.row.series_id else {
            continue;
        };
        for depth in 1..=one.below.len() {
            let path = one.folder(depth);
            let folder = folders.entry(key_of(&path)).or_insert(Folder {
                path,
                holds: Holds::One(id),
                import: false,
            });
            if folder.holds != Holds::One(id) {
                folder.holds = Holds::Several;
            }
            folder.import |= one.row.import;
        }
    }

    // By series and by the highest folder that has nothing of another one.
    let mut groups: BTreeMap<(i64, String), Vec<&Placed>> = BTreeMap::new();
    for one in &placed {
        let Some(id) = one
            .row
            .series_id
            .filter(|id| series.get(id).is_some_and(|s| s.mode == one.root.mode))
        else {
            continue;
        };
        let top = (1..=one.below.len()).find_map(|depth| {
            let key = key_of(&one.folder(depth));
            let folder = folders.get(&key)?;
            (folder.holds == Holds::One(id) && !folder.import).then_some(key)
        });
        if let Some(top) = top {
            groups.entry((id, top)).or_default().push(one);
        }
    }

    let mut infos = BTreeMap::new();
    for ((id, top), files) in groups {
        let (Some(folder), Some(known)) = (home_of(&top, &files), series.get(&id)) else {
            continue;
        };
        let info = Info {
            enten: VERSION,
            mode: known.mode,
            anilist: known.anilist,
            title: known.title.clone(),
            series: known.facts.clone(),
            names: files.iter().filter_map(|one| its_name(one)).collect(),
        };
        // As it is read back, so that both are the same.
        if let Some(info) = info.cleaned() {
            infos.insert(key_of(&folder), info);
        }
    }
    (folders, infos)
}

fn its_name(file: &Placed) -> Option<Name> {
    let page = file.root.mode == Mode::Manga && is_page(&file.row.path);
    if !page && !is_main(file.root.mode, &file.row.path) {
        return None;
    }
    let base = Path::new(&file.row.path).file_name()?.to_string_lossy();
    let below = match (page, file.below.join("/")) {
        (true, folder) => folder,
        (false, folder) if folder.is_empty() => base.into_owned(),
        (false, folder) => format!("{folder}/{base}"),
    };
    let called = called(file.root.mode, &below);
    let inside: Option<Inside> = file
        .row
        .inside
        .as_deref()
        .and_then(|inside| serde_json::from_str(inside).ok());
    name_of(&called, inside.as_ref()).filter(|_| !called.extra)
}

/// The folder of a series: the lowest one with all its files, or the one above it that has a title. `Season 01` and
/// `Chapters` are parts of a folder, and *Romance* is where it is kept.
fn home_of(top: &str, files: &[&Placed]) -> Option<PathBuf> {
    let first = files.first()?;
    let shared = files.iter().fold(first.below.len(), |shared, one| {
        let same = |(a, b): &(&String, &String)| path_key(a) == path_key(b);
        let common = first.below.iter().zip(&one.below).take_while(same).count();
        shared.min(common)
    });
    let mode = first.root.mode;
    let within = (1..=shared)
        .rev()
        .take_while(|depth| key_of(&first.folder(*depth)).len() >= top.len());
    let series = above_extras(&first.below);
    let titled = within
        .clone()
        .filter(|depth| *depth <= series)
        .find(|depth| names_a_series(mode, &first.below[depth - 1]));
    let part = || {
        within
            .clone()
            .next()
            .filter(|depth| is_a_part(&first.below[depth - 1]))
    };
    titled.or_else(part).map(|depth| first.folder(depth))
}

/// Puts the info files where they belong and takes away the ones that do not any more. Nothing is read when the
/// library is as it was the last time.
pub(super) async fn settle(
    db: &Db,
    roots: Vec<Root>,
    kept: &mut Kept,
) -> Result<(usize, usize), IpcError> {
    let (rows, series) = rows(db).await?;
    let mut hash = DefaultHasher::new();
    rows.hash(&mut hash);
    let mut sorted: Vec<_> = series.iter().collect();
    sorted.sort_unstable_by_key(|(id, _)| **id);
    sorted.hash(&mut hash);
    for root in &roots {
        (root.mode.as_str(), &root.path).hash(&mut hash);
    }
    let hash = hash.finish();
    if kept.last == Some(hash) {
        return Ok((0, 0));
    }
    let mut before = std::mem::take(&mut kept.folders);
    let (after, written, removed, away) = blocking(move || {
        let (folders, mut infos) = wanted(&roots, &rows, &series);
        let mut after = HashMap::with_capacity(folders.len());
        let (mut written, mut removed, mut away) = (0, 0, false);
        for (key, folder) in folders {
            let info = infos.remove(&key);
            let known = before.remove(&key);
            if known.as_ref() == Some(&info) || folder.import {
                after.insert(key, info);
                continue;
            }
            // Not there: a drive that is away. It is looked at again when it is back.
            if !folder.path.is_dir() {
                away = true;
                continue;
            }
            match set(&folder.path, info.as_ref()) {
                Ok(Set::Same) => {}
                Ok(Set::Written) => written += 1,
                Ok(Set::Removed) => removed += 1,
                Err(e) => {
                    tracing::warn!(folder = %folder.path.display(), error = %e, "an info file could not be kept");
                }
            }
            after.insert(key, info);
        }
        Ok((after, written, removed, away))
    })
    .await?;
    kept.folders = after;
    kept.last = (!away).then_some(hash);
    Ok((written, removed))
}

enum Set {
    Same,
    Written,
    Removed,
}

fn set(folder: &Path, info: Option<&Info>) -> std::io::Result<Set> {
    let there = read(folder);
    let home = home_in(folder);
    let path = home.as_ref().map(|home| home.join(FILE));
    let taken = path.is_some_and(|path| std::fs::symlink_metadata(path).is_ok());
    // Something Enten cannot read is not Enten's, or a later version wrote it.
    let foreign = taken && there.as_ref().is_none_or(|there| there.enten > VERSION);
    if foreign {
        return Ok(Set::Same);
    }
    let Some(info) = info else {
        return Ok(match home.filter(|_| taken) {
            Some(home) if remove(&home) => Set::Removed,
            _ => Set::Same,
        });
    };
    let mut info = info.clone();
    if let Some(there) = there {
        // The names of files that went, or that have no series yet, are still names of this one.
        if there.anilist == info.anilist && there.mode == info.mode {
            for name in &there.names {
                if info.names.len() < MOST_NAMES {
                    info.names.insert(name.clone());
                }
            }
        }
        if there == info {
            return Ok(Set::Same);
        }
    }
    write(folder, &info)?;
    Ok(Set::Written)
}

/// `library_info_clear`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Cleared {
    pub removed: usize,
    /// Could not be deleted.
    pub left: usize,
    /// Folders of the library that are not connected.
    pub offline: usize,
}

/// Deletes every info file of the library. Where something came from qBittorrent, what is there is not Enten's.
pub(super) async fn clear(db: &Db, roots: Vec<Root>) -> Result<Cleared, IpcError> {
    let (rows, series) = rows(db).await?;
    blocking(move || {
        let (folders, _) = wanted(&roots, &rows, &series);
        let theirs: HashSet<&String> = folders
            .iter()
            .filter(|(_, folder)| folder.import)
            .map(|(key, _)| key)
            .collect();
        let mut cleared = Cleared::default();
        let mut looked: HashSet<String> = HashSet::new();
        for root in &roots {
            if !root.path.is_dir() {
                cleared.offline += 1;
                continue;
            }
            let mut left = vec![root.path.clone()];
            while let Some(folder) = left.pop() {
                let key = key_of(&folder);
                if !looked.insert(key.clone()) {
                    continue;
                }
                let ours = folder != root.path && !theirs.contains(&key) && read(&folder).is_some();
                if let Some(home) = home_in(&folder).filter(|_| ours) {
                    if remove(&home) {
                        cleared.removed += 1;
                    } else {
                        cleared.left += 1;
                    }
                }
                let Ok(entries) = std::fs::read_dir(&folder) else {
                    continue;
                };
                for entry in entries.flatten() {
                    // A link is not followed: it can lead anywhere.
                    let is_dir = entry.file_type().is_ok_and(|kind| kind.is_dir());
                    if is_dir && !entry.file_name().to_string_lossy().starts_with('.') {
                        left.push(entry.path());
                    }
                }
            }
        }
        Ok(cleared)
    })
    .await
}

#[cfg(test)]
mod tests;
