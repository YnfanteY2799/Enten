//! How filed files are named (`docs/reference/library.md` §6.13-9): the four templates of `library.names`.
//! Pure functions, but for the list of templates that were used before.

mod preview;

use std::path::{Path, PathBuf};

use regex::Regex;
use serde::Serialize;

use super::layout::{
    MAX_FOLDER, MAX_PATH, MIN_TITLE, UnitKind, UnitRef, clean, cut, folders_of, padded,
};
use super::names::{called, names_a_series};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::parse::normalize_title;
use crate::series::title_of;
use crate::settings::{LibraryNames, Mode};

pub use self::preview::NamePreview;
pub(super) use self::preview::preview;

/// The title of an episode or a chapter.
const MAX_UNIT: usize = 80;
const MAX_TEMPLATE: usize = 200;
const MAX_FOLDERS: usize = 6;
/// `app_state`: templates of the user's that named files.
const USED: &str = "library:names";
const MOST_USED: usize = 12;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Named {
    Episode,
    Film,
    Volume,
    Chapter,
}

impl Named {
    pub const ALL: [Self; 4] = [Self::Episode, Self::Film, Self::Volume, Self::Chapter];

    pub fn mode(self) -> Mode {
        match self {
            Self::Episode | Self::Film => Mode::Anime,
            Self::Volume | Self::Chapter => Mode::Manga,
        }
    }

    fn may_have(self, piece: Piece) -> bool {
        match piece {
            Piece::Title | Piece::Group | Piece::Year => true,
            Piece::Res => self.mode() == Mode::Anime,
            Piece::Unit => self != Self::Film,
            Piece::Season | Piece::Ep => self == Self::Episode,
            Piece::Vol => self.mode() == Mode::Manga,
            Piece::Ch => self == Self::Chapter,
        }
    }

    /// The number it cannot be without.
    fn number(self) -> Option<Piece> {
        match self {
            Self::Episode => Some(Piece::Ep),
            Self::Film => None,
            Self::Volume => Some(Piece::Vol),
            Self::Chapter => Some(Piece::Ch),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Wrong {
    NoTitle,
    NoNumber,
    BadPath,
    NotReadBack,
    UnknownPiece,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Piece {
    Title,
    Season,
    Ep,
    Vol,
    Ch,
    Unit,
    Group,
    Res,
    Year,
}

impl Piece {
    fn of(name: &str) -> Option<Self> {
        Some(match name {
            "title" => Self::Title,
            "season" => Self::Season,
            "ep" => Self::Ep,
            "vol" => Self::Vol,
            "ch" => Self::Ch,
            "unit" => Self::Unit,
            "group" => Self::Group,
            "res" => Self::Res,
            "year" => Self::Year,
            _ => return None,
        })
    }

    fn counts(self) -> bool {
        matches!(self, Self::Season | Self::Ep | Self::Vol | Self::Ch)
    }
}

#[derive(Debug, Clone, PartialEq)]
enum Part {
    Text(String),
    /// A piece, and the digits its number has at least.
    Piece(Piece, usize),
}

/// What a name is made of.
#[derive(Debug, Clone)]
pub(super) struct Facts<'a> {
    /// One name that every OS accepts.
    pub title: &'a str,
    pub year: Option<i64>,
    pub season: u32,
    pub unit: Option<&'a UnitRef>,
    /// The title of the episode or the chapter.
    pub unit_title: Option<&'a str>,
    pub group: Option<&'a str>,
    pub res: Option<&'a str>,
}

#[derive(Debug, Clone, PartialEq)]
struct Template {
    /// The folders, and the name without its extension.
    parts: Vec<Vec<Part>>,
    /// One of Enten's own.
    standard: bool,
}

/// Four templates that hold.
#[derive(Debug, Clone, PartialEq)]
pub struct Names {
    episode: Template,
    film: Template,
    volume: Template,
    chapter: Template,
}

/// The templates in use, and those that named files before.
#[derive(Debug, Clone, Default, PartialEq)]
pub(super) struct Naming {
    pub now: Names,
    pub before: Vec<Names>,
}

impl Default for Names {
    fn default() -> Self {
        Self::of(&LibraryNames::default())
    }
}

impl Naming {
    /// Reads the templates that were used before. Nothing of the user's is asked of a library that has no app.
    pub async fn load(db: &Db, now: &LibraryNames) -> Result<Self, IpcError> {
        let used = used(db).await?;
        let before = used.iter().map(Names::of).chain([Names::default()]);
        let now = Names::of(now);
        let mut known: Vec<Names> = Vec::new();
        for names in before {
            if names != now && !known.contains(&names) {
                known.push(names);
            }
        }
        Ok(Self { now, before: known })
    }

    /// The one in use first.
    pub fn all(&self) -> impl Iterator<Item = &Names> {
        std::iter::once(&self.now).chain(&self.before)
    }

    /// Finds the folder of a series in a path, also one below the folders that a template puts above every series.
    pub fn homes(&self, mode: Mode) -> Homes {
        let mut deep: Vec<Vec<Regex>> = self
            .all()
            .flat_map(|names| Named::ALL.map(|kind| (kind, names.template(kind))))
            .filter(|(kind, _)| kind.mode() == mode)
            .filter_map(|(_, template)| template.home().filter(|home| home.len() > 1))
            .filter_map(|home| home.iter().map(|folder| pattern(folder)).collect())
            .collect();
        deep.sort_by_key(|home| std::cmp::Reverse(home.len()));
        Homes { mode, deep }
    }
}

/// See [`Naming::homes`].
pub(super) struct Homes {
    mode: Mode,
    /// What each folder looks like, down to the one of the series.
    deep: Vec<Vec<Regex>>,
}

impl Homes {
    /// How many of these folders lead to that of the series, itself included. `folders` are the ones below the mode's.
    pub fn depth(&self, folders: &[&str]) -> usize {
        let is = |home: &&Vec<Regex>| {
            home.len() <= folders.len()
                && home
                    .iter()
                    .zip(folders)
                    .all(|(like, name)| like.is_match(name))
                && names_a_series(self.mode, folders[home.len() - 1])
        };
        self.deep.iter().find(is).map_or(1, Vec::len)
    }

    /// The folder of the series a file is in. `None` when it lies in the mode's own.
    pub fn of(&self, path: &Path, root: &Path) -> Option<PathBuf> {
        let below = path.strip_prefix(root).ok()?.to_string_lossy();
        let folders = folders_of(&below);
        let home = folders.get(..self.depth(&folders))?;
        Some(root.join(home.iter().collect::<PathBuf>()))
    }
}

/// What a folder of a template can be called.
fn pattern(folder: &[Part]) -> Option<Regex> {
    let like: String = folder
        .iter()
        .map(|part| match part {
            Part::Text(text) => regex::escape(text.trim()).replace(' ', r"\s+"),
            Part::Piece(Piece::Season, _) => r"\s*\d+\s*".to_string(),
            Part::Piece(Piece::Year, _) => r"\s*(?:\d{4})?\s*".to_string(),
            Part::Piece(..) => ".*".to_string(),
        })
        .collect();
    Regex::new(&format!("(?i)^{like}$")).ok()
}

async fn used(db: &Db) -> Result<Vec<LibraryNames>, IpcError> {
    let saved: Option<String> = sqlx::query_scalar("SELECT value FROM app_state WHERE key = ?1")
        .bind(USED)
        .fetch_optional(&db.reader)
        .await?;
    Ok(saved
        .and_then(|saved| serde_json::from_str(&saved).ok())
        .unwrap_or_default())
}

/// Called before these templates name something, so what they name is still known as Enten's when they change.
pub(super) async fn remember(db: &Db, names: &LibraryNames) -> Result<(), IpcError> {
    let mut known = used(db).await?;
    if *names == LibraryNames::default() || known.first() == Some(names) {
        return Ok(());
    }
    known.retain(|one| one != names);
    known.insert(0, names.clone());
    known.truncate(MOST_USED);
    let value = serde_json::to_string(&known)
        .map_err(|e| IpcError::new("internal", format!("the names cannot be kept: {e}")))?;
    let query = sqlx::query(
        "INSERT INTO app_state (key, value, updated_at) VALUES (?1, ?2, ?3) \
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .bind(USED)
    .bind(value)
    .bind(now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

fn text_of(names: &LibraryNames, kind: Named) -> &str {
    match kind {
        Named::Episode => &names.episode,
        Named::Film => &names.film,
        Named::Volume => &names.volume,
        Named::Chapter => &names.chapter,
    }
}

impl Names {
    /// One that does not hold is Enten's own instead: the page refuses it, but the settings can be edited by hand.
    pub fn of(names: &LibraryNames) -> Self {
        let standard = LibraryNames::default();
        let read = |kind| {
            let text = text_of(names, kind);
            let ours = text_of(&standard, kind);
            let mut template = Template::checked(kind, text).unwrap_or_else(|wrong| {
                tracing::warn!(?kind, ?wrong, "a name template is not used");
                Template::ours(ours)
            });
            template.standard = template.parts == Template::ours(ours).parts;
            template
        };
        Self {
            episode: read(Named::Episode),
            film: read(Named::Film),
            volume: read(Named::Volume),
            chapter: read(Named::Chapter),
        }
    }

    /// What is wrong with a template.
    pub fn check(kind: Named, text: &str) -> Result<(), Wrong> {
        Template::checked(kind, text).map(|_| ())
    }

    fn template(&self, kind: Named) -> &Template {
        match kind {
            Named::Episode => &self.episode,
            Named::Film => &self.film,
            Named::Volume => &self.volume,
            Named::Chapter => &self.chapter,
        }
    }

    /// The path of a file under the mode's folder. `root_len` is the length of that folder.
    pub fn file(&self, kind: Named, facts: &Facts, ext: &str, root_len: usize) -> PathBuf {
        let end = format!(".{ext}");
        let mut path = self.template(kind).fitted(facts, end.len(), root_len);
        if let Some(name) = path.last_mut() {
            name.push_str(&end);
        }
        path.join("/").into()
    }

    /// The folder of a chapter or a volume that is made of images. Enten's own name for a chapter is short: the title is
    /// in the folder above.
    pub fn folder(&self, kind: Named, facts: &Facts, root_len: usize) -> PathBuf {
        let template = self.template(kind);
        if kind == Named::Chapter
            && template.standard
            && let Some(unit) = facts.unit
        {
            return PathBuf::from(facts.title).join(format!("Chapters/c{}", number(unit, 3, "c")));
        }
        // The names of the images need room too.
        let path = template.fitted(facts, 16, root_len);
        path.join("/").into()
    }

    /// The folder of the series: down to the first one with its title. One of its own when the template has none.
    pub fn home(&self, kind: Named, facts: &Facts) -> PathBuf {
        let folders = self.template(kind).home().unwrap_or_default();
        let folders: Vec<String> = folders
            .iter()
            .map(|folder| render(folder, facts))
            .filter(|folder| !folder.is_empty())
            .collect();
        if folders.is_empty() {
            facts.title.into()
        } else {
            folders.join("/").into()
        }
    }

    /// The folders where files lie next to those of other series, because the template makes none for each.
    pub fn shared(&self, mode: Mode) -> Vec<PathBuf> {
        Named::ALL
            .into_iter()
            .filter(|kind| kind.mode() == mode)
            .map(|kind| self.template(kind))
            .filter(|template| template.home().is_none())
            .map(Template::above)
            .collect()
    }
}

impl Template {
    /// Enten's own. They are tested.
    fn ours(text: &str) -> Self {
        Self {
            parts: parts_of(text).unwrap_or_default(),
            standard: true,
        }
    }

    fn checked(kind: Named, text: &str) -> Result<Self, Wrong> {
        let parts = parts_of(text)?;
        let pieces: Vec<(Piece, usize)> = parts
            .iter()
            .flatten()
            .filter_map(|part| match part {
                Part::Piece(piece, width) => Some((*piece, *width)),
                Part::Text(_) => None,
            })
            .collect();
        if pieces.iter().any(|(piece, _)| !kind.may_have(*piece)) {
            return Err(Wrong::UnknownPiece);
        }
        let has = |wanted| pieces.iter().any(|(piece, _)| *piece == wanted);
        if !has(Piece::Title) {
            return Err(Wrong::NoTitle);
        }
        if !fits(text) {
            return Err(Wrong::BadPath);
        }
        if kind.number().is_some_and(|number| !has(number)) {
            return Err(Wrong::NoNumber);
        }
        let template = Self {
            parts,
            standard: false,
        };
        if template.reads_back(kind) {
            Ok(template)
        } else {
            Err(Wrong::NotReadBack)
        }
    }

    /// The folders down to the first one with the title. `None` when the title is only in the name of the file.
    fn home(&self) -> Option<&[Vec<Part>]> {
        let folders = &self.parts[..self.parts.len().saturating_sub(1)];
        let titled = folders.iter().position(|folder| {
            folder
                .iter()
                .any(|part| matches!(part, Part::Piece(Piece::Title, _)))
        })?;
        let home = &folders[..=titled];
        // `{ep} {title}/…` is a folder for each episode.
        let counts = home.iter().flatten().any(|part| {
            matches!(part, Part::Piece(piece, _) if *piece != Piece::Season && (piece.counts() || *piece == Piece::Unit))
        });
        (!counts).then_some(home)
    }

    /// The folders before the first piece, which are the same for every series.
    fn above(&self) -> PathBuf {
        let folders = &self.parts[..self.parts.len().saturating_sub(1)];
        let same: Vec<String> = folders
            .iter()
            .map_while(|folder| match folder.as_slice() {
                [Part::Text(text)] => Some(clean(text)),
                _ => None,
            })
            .collect();
        same.join("/").into()
    }

    /// The folders and the name, shortened to leave room for `end` bytes: first the title of the episode, then the one
    /// of the series, but only in the name of the file. Its folder is the same for all its files.
    fn fitted(&self, facts: &Facts, end: usize, root_len: usize) -> Vec<String> {
        let unit_title = facts.unit_title.map(|title| {
            let title = clean(title);
            cut(&title, MAX_UNIT).to_string()
        });
        let mut facts = Facts {
            unit_title: unit_title.as_deref().filter(|title| *title != "_"),
            ..facts.clone()
        };
        let over = |path: &[String]| {
            let long: usize = path.iter().map(|part| part.len() + 1).sum();
            (root_len + long + end).saturating_sub(MAX_PATH)
        };
        let mut path = self.rendered(&facts, facts.title);
        if let Some(title) = facts.unit_title.filter(|_| over(&path) > 0) {
            let room = title.len().saturating_sub(over(&path));
            // A few letters say nothing.
            facts.unit_title = (room >= MIN_TITLE).then(|| cut(title, room));
            path = self.rendered(&facts, facts.title);
        }
        if over(&path) > 0 {
            let room = facts.title.len().saturating_sub(over(&path));
            path = self.rendered(&facts, cut(facts.title, room.max(MIN_TITLE)));
        }
        path
    }

    /// `title` is the one in the name of the file.
    fn rendered(&self, facts: &Facts, title: &str) -> Vec<String> {
        let last = self.parts.len().saturating_sub(1);
        let mut path: Vec<String> = Vec::with_capacity(self.parts.len());
        for (at, part) in self.parts.iter().enumerate() {
            let name = if at == last {
                let facts = Facts {
                    title,
                    ..facts.clone()
                };
                render(part, &facts)
            } else {
                render(part, facts)
            };
            if !name.is_empty() {
                path.push(name);
            } else if at == last {
                path.push(title.to_string());
            }
        }
        path
    }

    /// Enten finds the same series and the same number in the names this makes, so they are not lost when all the
    /// library is read again.
    fn reads_back(&self, kind: Named) -> bool {
        let mode = kind.mode();
        let of = |number, to| {
            Some(UnitRef {
                kind: match kind {
                    Named::Episode | Named::Film => UnitKind::Episode,
                    Named::Volume => UnitKind::Volume,
                    Named::Chapter => UnitKind::Chapter,
                },
                number,
                to,
                volume: None,
            })
        };
        let units: Vec<Option<UnitRef>> = match kind {
            Named::Film => vec![None],
            Named::Episode | Named::Volume => vec![of(3.0, None), of(12.0, None), of(105.0, None)],
            Named::Chapter => vec![
                of(3.0, None),
                of(12.0, None),
                of(105.0, None),
                of(12.5, None),
            ],
        };
        let details = [
            (Some("Kira"), Some("1080p"), Some("A Real Hero"), Some(2023)),
            (None, None, None, None),
        ];
        let ext = if mode == Mode::Anime { "mkv" } else { "cbz" };
        ["Frieren", "Mob Psycho 100"].into_iter().all(|title| {
            units.iter().all(|unit| {
                details.iter().all(|&(group, res, unit_title, year)| {
                    let facts = Facts {
                        title,
                        year,
                        season: 1,
                        unit: unit.as_ref(),
                        unit_title,
                        group,
                        res,
                    };
                    let path = format!("{}.{ext}", self.fitted(&facts, 4, 0).join("/"));
                    let called = called(mode, &path);
                    let says = |unit: &UnitRef| (unit.kind, unit.number, unit.to);
                    // A folder called "Mob Psycho 100" is "mob psycho" for manga, and that finds it too.
                    let folder = title_of(title, mode).map(|(_, key)| key);
                    let ours =
                        |key: &str| key == normalize_title(title) || Some(key) == folder.as_deref();
                    // A name with a title nobody knows asks the folder.
                    let above = called.above.as_ref().is_some_and(|above| ours(&above.key));
                    !called.extra
                        && called.unit.as_ref().map(says) == unit.as_ref().map(says)
                        && (ours(&called.key) || above)
                })
            })
        })
    }
}

/// A path that stays where it belongs, and that a scan sees.
fn fits(text: &str) -> bool {
    let folders: Vec<&str> = text.split('/').map(str::trim).collect();
    let drive = text.as_bytes().get(1) == Some(&b':');
    let odd = |part: &str| part.is_empty() || part.starts_with('.');
    text.len() <= MAX_TEMPLATE
        && folders.len() <= MAX_FOLDERS + 1
        && !drive
        && !text.contains('\\')
        && !text.chars().any(char::is_control)
        && !folders.iter().any(|part| odd(part))
        // What has no series yet is there.
        && !(folders.len() > 1 && folders[0].eq_ignore_ascii_case("unsorted"))
}

fn parts_of(text: &str) -> Result<Vec<Vec<Part>>, Wrong> {
    text.split('/').map(pieces_of).collect()
}

fn pieces_of(text: &str) -> Result<Vec<Part>, Wrong> {
    let mut parts = Vec::new();
    let mut rest = text;
    while !rest.is_empty() {
        let open = rest.find(['{', '}']).unwrap_or(rest.len());
        if open > 0 {
            parts.push(Part::Text(rest[..open].to_string()));
        }
        let Some(inner) = rest[open..].strip_prefix('{') else {
            if open < rest.len() {
                return Err(Wrong::UnknownPiece);
            }
            break;
        };
        let end = inner.find('}').ok_or(Wrong::UnknownPiece)?;
        let (name, width) = match inner[..end].split_once(':') {
            Some((name, width)) => (name, Some(width)),
            None => (&inner[..end], None),
        };
        let piece = Piece::of(name).ok_or(Wrong::UnknownPiece)?;
        let width = match width {
            None => 1,
            Some(width) if piece.counts() => match width.trim_start_matches('0').parse() {
                Ok(width @ 1..=4) => width,
                _ => return Err(Wrong::UnknownPiece),
            },
            Some(_) => return Err(Wrong::UnknownPiece),
        };
        parts.push(Part::Piece(piece, width));
        rest = &inner[end + 1..];
    }
    Ok(parts)
}

/// `05`, `01-E02` after an `E`, `01-03` after anything else.
fn number(unit: &UnitRef, width: usize, before: &str) -> String {
    let first = padded(unit.number, width);
    match unit.to {
        Some(to) if before.ends_with('E') => format!("{first}-E{}", padded(to, width)),
        Some(to) => format!("{first}-{}", padded(to, width)),
        None => first,
    }
}

/// What a piece of a name became.
#[derive(Debug, PartialEq)]
enum Bit {
    Text(String),
    Value(String),
    /// Nothing is known for it.
    Gone,
}

fn is_mark(c: char) -> bool {
    matches!(c, '-' | '–' | '—' | '_' | '.' | ',' | '~' | '+')
}

fn is_between(c: char) -> bool {
    c.is_whitespace() || is_mark(c)
}

/// One folder, or the name. A piece without an answer takes its brackets, its letter and its dash with it.
fn render(parts: &[Part], facts: &Facts) -> String {
    let mut bits: Vec<Bit> = Vec::with_capacity(parts.len());
    for part in parts {
        bits.push(match part {
            Part::Text(text) => Bit::Text(text.clone()),
            Part::Piece(piece, width) => {
                let before = match bits.last() {
                    Some(Bit::Text(text)) => text.as_str(),
                    _ => "",
                };
                match value(*piece, *width, facts, before) {
                    Some(value) => Bit::Value(value),
                    None => Bit::Gone,
                }
            }
        });
    }
    while let Some(at) = bits.iter().position(|bit| *bit == Bit::Gone) {
        drop_gone(&mut bits, at);
    }
    let whole: String = bits
        .into_iter()
        .map(|bit| match bit {
            Bit::Text(text) | Bit::Value(text) => text,
            Bit::Gone => String::new(),
        })
        .collect();
    if whole.trim().is_empty() {
        String::new()
    } else {
        clean(&whole)
    }
}

fn value(piece: Piece, width: usize, facts: &Facts, before: &str) -> Option<String> {
    let of = |kind| facts.unit.filter(|unit| unit.kind == kind);
    let tag = |text: Option<&str>| {
        let text = text.map(clean)?;
        (text != "_").then_some(text)
    };
    match piece {
        Piece::Title => Some(facts.title.to_string()),
        Piece::Season => Some(padded(f64::from(facts.season), width)),
        Piece::Ep => Some(number(of(UnitKind::Episode)?, width, before)),
        Piece::Ch => Some(number(of(UnitKind::Chapter)?, width, before)),
        Piece::Vol => match of(UnitKind::Volume) {
            Some(volume) => Some(number(volume, width, before)),
            None => Some(padded(facts.unit?.volume? as f64, width)),
        },
        Piece::Unit => facts
            .unit_title
            .filter(|title| !title.is_empty())
            .map(String::from),
        Piece::Group => tag(facts.group),
        Piece::Res => tag(facts.res),
        Piece::Year => facts.year.map(|year| year.to_string()),
    }
}

/// The letter or the word right before a number that is not there: the `v` of `v{vol}`.
fn without_label(text: &str) -> &str {
    let glued = text.trim_end_matches('#');
    let glued = glued.trim_end_matches(char::is_alphabetic);
    if glued.len() < text.len() {
        return glued;
    }
    let word = text.trim_end_matches([' ', '.']);
    let before = word.trim_end_matches(char::is_alphabetic);
    let known = ["season", "vol", "volume", "v", "s"];
    if known.contains(&word[before.len()..].to_lowercase().as_str()) {
        before
    } else {
        text
    }
}

fn drop_gone(bits: &mut Vec<Bit>, at: usize) {
    let text = |bit: Option<&Bit>| match bit {
        Some(Bit::Text(text)) => Some(text.clone()),
        _ => None,
    };
    let (left, right) = (
        at.checked_sub(1).and_then(|at| text(bits.get(at))),
        text(bits.get(at + 1)),
    );
    let (has_left, has_right) = (left.is_some(), right.is_some());
    // Nothing but text can be next to it, or the name starts or ends there.
    let starts = at == 0 || (at == 1 && has_left);
    let ends = at + 1 == bits.len() || (at + 2 == bits.len() && has_right);
    let next_gone = !has_right && bits.get(at + 1) == Some(&Bit::Gone)
        || has_right && bits.get(at + 2) == Some(&Bit::Gone);
    let (mut left, mut right) = (left.unwrap_or_default(), right.unwrap_or_default());

    // Two that are missing with only a dash between them are one.
    if next_gone && right.chars().all(is_between) {
        bits.drain(at + 1..=at + 1 + usize::from(has_right));
        return;
    }
    left = without_label(&left).to_string();
    right = right.trim_start_matches(['話', '巻']).to_string();
    for (open, close) in [('[', ']'), ('(', ')')] {
        let inner = (
            left.trim_end().strip_suffix(open),
            right.trim_start().strip_prefix(close),
        );
        if let (Some(before), Some(after)) = inner {
            (left, right) = (before.to_string(), after.to_string());
            break;
        }
    }
    let opened = left.trim_end().ends_with(['[', '(']);
    let first = opened || (starts && left.trim().is_empty());
    let bare = left.trim_end_matches(is_between);
    if first {
        left = left.trim_end().to_string();
        right = right.trim_start_matches(is_between).to_string();
    } else if left[bare.len()..].contains(is_mark) {
        left = bare.to_string();
        if !(right.is_empty() && ends)
            && !right.starts_with([' ', ']', ')'])
            && !right.starts_with(is_mark)
        {
            right.insert(0, ' ');
        }
    }
    let mut put = Vec::with_capacity(1);
    let joined = left + &right;
    if !joined.is_empty() {
        put.push(Bit::Text(joined));
    }
    let from = at - usize::from(has_left);
    bits.splice(from..=at + usize::from(has_right), put);
}

#[cfg(test)]
mod tests;
