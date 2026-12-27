//! Where each file of a release goes in the library, and what it is (`docs/reference/library.md` §1).
//! Pure functions: nothing here reads the disk or the database.

use std::path::PathBuf;

use serde_json::json;

use super::inside::Inside;
use crate::parse::{NumRange, ParsedRelease, parse};
use crate::settings::Mode;

const VIDEO: [&str; 8] = ["mkv", "mp4", "webm", "avi", "mov", "m2ts", "ts", "m4v"];
const BOOK: [&str; 6] = ["cbz", "zip", "cbr", "cb7", "pdf", "epub"];
const IMAGE: [&str; 6] = ["png", "jpg", "jpeg", "webp", "avif", "gif"];
const SUBTITLE: [&str; 8] = ["srt", "ass", "ssa", "sub", "idx", "mks", "vtt", "sup"];

/// A full path stays under this many bytes. Windows counts UTF-16 units, never more than the UTF-8 bytes.
const MAX_PATH: usize = 240;
/// The series folder, so every file of a series lands in the same one.
const MAX_FOLDER: usize = 100;
/// A shortened title keeps at least this much, even when the path then passes [`MAX_PATH`].
const MIN_TITLE: usize = 16;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UnitKind {
    Episode,
    Chapter,
    Volume,
}

impl UnitKind {
    /// The text in `units.kind`.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Episode => "episode",
            Self::Chapter => "chapter",
            Self::Volume => "volume",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct UnitRef {
    pub kind: UnitKind,
    pub number: f64,
    /// The last one in a file that holds several.
    pub to: Option<f64>,
    /// The volume a chapter belongs to, when the name says so.
    pub volume: Option<i64>,
}

/// What filing needs to know about a series.
#[derive(Debug, Clone, PartialEq)]
pub struct SeriesName {
    pub id: i64,
    /// The name Enten shows.
    pub title: String,
    /// A film, a one-shot, or anything else with a single episode or chapter: its file needs no number.
    pub single: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Place {
    /// Under the mode's folder.
    pub path: PathBuf,
    pub unit: Option<UnitRef>,
    /// `files.quality`.
    pub quality: Option<String>,
}

/// One place per file, in the order of `files`. Those are paths inside the release, as the torrent has them.
/// `root_len` is the length of the mode's folder, for the path limit.
pub fn layout(
    mode: Mode,
    series: Option<&SeriesName>,
    release: &str,
    files: &[String],
    root_len: usize,
) -> Vec<Place> {
    layout_told(mode, series, release, files, &[], root_len)
}

/// [`layout`], with what the files say about themselves, in the same order. It may be shorter.
pub fn layout_told(
    mode: Mode,
    series: Option<&SeriesName>,
    release: &str,
    files: &[String],
    told: &[Option<Inside>],
    root_len: usize,
) -> Vec<Place> {
    let Some(series) = series else {
        let folder = format!("Unsorted/{}", cut(&clean(strip_ext(release)), MAX_FOLDER));
        return files
            .iter()
            .map(|file| kept(&folder, file, root_len))
            .collect();
    };
    let whole = parse(release, mode);
    let title = cut(&clean(&series.title), MAX_FOLDER).to_string();
    let main = |ext: &str| match mode {
        Mode::Anime => VIDEO.contains(&ext),
        Mode::Manga => BOOK.contains(&ext),
    };
    let alone = files.iter().filter(|file| is_main(mode, file)).count() == 1;
    let ctx = Ctx {
        mode,
        title: &title,
        whole: &whole,
        season: whole.season.or_else(|| parse(&series.title, mode).season),
        single: series.single && alone,
        root_len,
    };
    let mut places: Vec<Option<Place>> = files
        .iter()
        .enumerate()
        .map(|(n, file)| {
            let ext = ext_of(file);
            if main(&ext) {
                ctx.main_file(file, &ext, told.get(n).and_then(Option::as_ref))
            } else if mode == Mode::Manga && IMAGE.contains(&ext.as_str()) {
                ctx.page(file, release, alone)
            } else {
                None
            }
        })
        .collect();
    for (index, file) in files.iter().enumerate() {
        if places[index].is_none() && SUBTITLE.contains(&ext_of(file).as_str()) {
            places[index] = beside_its_video(file, files, &places);
        }
    }
    let extras = format!("{title}/Extras");
    places
        .into_iter()
        .zip(files)
        .map(|(place, file)| place.unwrap_or_else(|| kept(&extras, file, root_len)))
        .collect()
}

/// What a file name says about the mode it belongs to.
pub fn mode_of(path: &str) -> Option<Mode> {
    let ext = ext_of(path);
    if VIDEO.contains(&ext.as_str()) {
        return Some(Mode::Anime);
    }
    (BOOK.contains(&ext.as_str()) || is_page(path)).then_some(Mode::Manga)
}

/// True for a file that holds an episode, a chapter or a volume by itself.
pub fn is_main(mode: Mode, path: &str) -> bool {
    let ext = ext_of(path);
    match mode {
        Mode::Anime => VIDEO.contains(&ext.as_str()),
        Mode::Manga => BOOK.contains(&ext.as_str()),
    }
}

pub fn is_book(path: &str) -> bool {
    BOOK.contains(&ext_of(path).as_str())
}

pub(super) fn is_subtitle(path: &str) -> bool {
    SUBTITLE.contains(&ext_of(path).as_str())
}

/// True for an image: one page of a chapter that is a folder.
pub fn is_page(path: &str) -> bool {
    IMAGE.contains(&ext_of(path).as_str())
}

struct Ctx<'a> {
    mode: Mode,
    title: &'a str,
    whole: &'a ParsedRelease,
    season: Option<u32>,
    single: bool,
    root_len: usize,
}

impl Ctx<'_> {
    /// An episode, a volume or a chapter in one file.
    fn main_file(&self, file: &str, ext: &str, told: Option<&Inside>) -> Option<Place> {
        let name = base_of(file);
        let parsed = parse(name, self.mode);
        let unit = self.unit(strip_ext(name), &parsed, told)?;
        let group = parsed.group.as_ref().or(self.whole.group.as_ref());
        let res = parsed
            .resolution
            .as_ref()
            .or(self.whole.resolution.as_ref());
        let tags: String = [group, res]
            .into_iter()
            .flatten()
            .map(|tag| format!("[{}]", clean(tag)))
            .collect();
        let tags = if tags.is_empty() {
            tags
        } else {
            format!(" {tags}")
        };
        let (folder, end) = match unit.kind {
            UnitKind::Episode if self.single => (String::new(), format!("{tags}.{ext}")),
            UnitKind::Episode => {
                let season = parsed.season.or(self.season).unwrap_or(1);
                let number = span("E", &unit, 2);
                (
                    format!("/Season {season:02}"),
                    format!(" - S{season:02}{number}{tags}.{ext}"),
                )
            }
            UnitKind::Volume => (String::new(), format!(" {}.{ext}", span("v", &unit, 2))),
            UnitKind::Chapter => (
                "/Chapters".to_string(),
                format!(" {}.{ext}", span("c", &unit, 3)),
            ),
        };
        let folder = format!("{}{folder}", self.title);
        let room = MAX_PATH.saturating_sub(self.root_len + folder.len() + end.len() + 2);
        let title = cut(self.title, room.max(MIN_TITLE));
        Some(Place {
            path: PathBuf::from(folder).join(format!("{title}{end}")),
            unit: Some(unit),
            quality: Some(quality_of(&parsed, self.whole)),
        })
    }

    /// An image in a folder that is a chapter or a volume.
    fn page(&self, file: &str, release: &str, beside_a_book: bool) -> Option<Place> {
        let folders = folders_of(file);
        let named = match folders.last() {
            Some(folder) => folder,
            None if beside_a_book => return None,
            None => release,
        };
        let unit = self.unit(named, &parse(named, self.mode), None)?;
        let folder = match unit.kind {
            UnitKind::Volume => format!("{} {}", self.title, span("v", &unit, 2)),
            _ => format!("Chapters/{}", span("c", &unit, 3)),
        };
        Some(Place {
            path: PathBuf::from(self.title)
                .join(folder)
                .join(clean(base_of(file))),
            unit: Some(unit),
            quality: None,
        })
    }

    fn unit(&self, name: &str, parsed: &ParsedRelease, told: Option<&Inside>) -> Option<UnitRef> {
        let named = unit_of(self.mode, name, parsed);
        told.map_or(named, |inside| inside.complete(named))
            .or_else(|| (self.single && !is_bonus(name)).then(|| only_unit(self.mode)))
    }
}

/// The episode, chapter or volume a name says it holds. `name` has no extension.
pub(super) fn unit_of(mode: Mode, name: &str, parsed: &ParsedRelease) -> Option<UnitRef> {
    let of = |kind, range: NumRange| UnitRef {
        kind,
        number: range.start,
        to: (range.end > range.start).then_some(range.end),
        volume: None,
    };
    match mode {
        Mode::Anime if is_bonus(name) => None,
        Mode::Anime => parsed
            .episodes
            .or_else(|| only_number(name))
            .map(|range| of(UnitKind::Episode, range)),
        Mode::Manga => match (parsed.volumes, parsed.chapters) {
            // "v05 (c023-030)" is a volume that lists its chapters.
            (Some(volume), Some(chapters)) if chapters.start == chapters.end => Some(UnitRef {
                volume: Some(volume.start as i64),
                ..of(UnitKind::Chapter, chapters)
            }),
            (Some(volume), _) => Some(of(UnitKind::Volume, volume)),
            (None, Some(chapters)) => Some(of(UnitKind::Chapter, chapters)),
            (None, None) => only_number(name).map(|range| of(UnitKind::Chapter, range)),
        },
    }
}

/// The one episode or chapter of a film or a one-shot.
pub(super) fn only_unit(mode: Mode) -> UnitRef {
    UnitRef {
        kind: match mode {
            Mode::Anime => UnitKind::Episode,
            Mode::Manga => UnitKind::Chapter,
        },
        number: 1.0,
        to: None,
        volume: None,
    }
}

/// `files.quality`: what the file name says, else what the release name says.
pub(super) fn quality_of(parsed: &ParsedRelease, whole: &ParsedRelease) -> String {
    json!({
        "res": parsed.resolution.as_ref().or(whole.resolution.as_ref()),
        "codec": parsed.video_codec.as_ref().or(whole.video_codec.as_ref()),
        "group": parsed.group.as_ref().or(whole.group.as_ref()),
        "version": parsed.version,
        "source": parsed.source.as_ref().or(whole.source.as_ref()),
    })
    .to_string()
}

/// "07" or "07.5": a name that is nothing but its number.
fn only_number(name: &str) -> Option<NumRange> {
    let name = name.trim();
    let plain = name.len() <= 6 && name.starts_with(|c: char| c.is_ascii_digit());
    let value = plain.then(|| name.parse::<f64>().ok()).flatten()?;
    Some(NumRange {
        start: value,
        end: value,
    })
}

/// Openings, endings, menus and trailers carry numbers, but they are not episodes.
pub(super) fn is_bonus(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower
        .split(|c: char| !c.is_alphanumeric())
        .map(|word| word.trim_end_matches(|c: char| c.is_ascii_digit()))
        .any(|word| {
            matches!(
                word,
                "ncop" | "nced" | "creditless" | "menu" | "trailer" | "pv" | "cm" | "preview"
            )
        })
}

/// A subtitle named after its video goes next to it, so players find it.
fn beside_its_video(file: &str, files: &[String], places: &[Option<Place>]) -> Option<Place> {
    let stem = strip_ext(base_of(file));
    let (video, place) = files
        .iter()
        .zip(places)
        .filter_map(|(other, place)| Some((other, place.as_ref()?)))
        .filter(|(other, _)| VIDEO.contains(&ext_of(other).as_str()))
        .filter(|(other, _)| stem.starts_with(strip_ext(base_of(other))))
        .max_by_key(|(other, _)| base_of(other).len())?;
    // "….en" of "….en.ass"
    let rest = &stem[strip_ext(base_of(video)).len()..];
    let new_stem = place.path.file_stem()?.to_string_lossy();
    Some(Place {
        path: place
            .path
            .with_file_name(format!("{new_stem}{}.{}", clean_tail(rest), ext_of(file))),
        unit: None,
        quality: None,
    })
}

/// A file that keeps its name and its folders.
fn kept(folder: &str, file: &str, root_len: usize) -> Place {
    let mut path = PathBuf::from(folder);
    for part in folders_of(file) {
        path.push(cut(&clean(part), MAX_FOLDER));
    }
    let name = clean(base_of(file));
    let ext = ext_of(&name);
    let end = if ext.is_empty() {
        String::new()
    } else {
        format!(".{ext}")
    };
    let used = root_len + path.as_os_str().len() + end.len() + 2;
    let stem = cut(
        strip_ext(&name),
        MAX_PATH.saturating_sub(used).max(MIN_TITLE),
    );
    path.push(format!("{stem}{end}"));
    Place {
        path,
        unit: None,
        quality: None,
    }
}

/// `E01`, `E01-E02`, `v01-03`, `c170.5`.
fn span(letter: &str, unit: &UnitRef, width: usize) -> String {
    let start = padded(unit.number, width);
    match unit.to {
        Some(to) if letter == "E" => format!("E{start}-E{}", padded(to, width)),
        Some(to) => format!("{letter}{start}-{}", padded(to, width)),
        None => format!("{letter}{start}"),
    }
}

fn padded(number: f64, width: usize) -> String {
    let text = number.to_string();
    let whole = text.split('.').next().unwrap_or_default().len();
    format!("{}{text}", "0".repeat(width.saturating_sub(whole)))
}

fn parts(path: &str) -> impl DoubleEndedIterator<Item = &str> {
    path.split(['/', '\\'])
        .filter(|part| !matches!(*part, "" | "." | ".."))
}

pub(super) fn base_of(path: &str) -> &str {
    parts(path).next_back().unwrap_or_default()
}

pub(super) fn folders_of(path: &str) -> Vec<&str> {
    let mut all: Vec<&str> = parts(path).collect();
    all.pop();
    all
}

/// Lower case, without the dot. Empty when what follows the last dot does not look like one.
pub(super) fn ext_of(path: &str) -> String {
    let name = base_of(path);
    match name.rsplit_once('.') {
        Some((stem, ext))
            if !stem.is_empty()
                && (1..=5).contains(&ext.len())
                && ext.bytes().all(|byte| byte.is_ascii_alphanumeric()) =>
        {
            ext.to_ascii_lowercase()
        }
        _ => String::new(),
    }
}

/// Without the extension of a file Enten knows: a release name can end in ".264" or ".5".
pub(super) fn strip_ext(name: &str) -> &str {
    let ext = ext_of(name);
    let known = [&VIDEO[..], &BOOK[..], &IMAGE[..], &SUBTITLE[..]]
        .iter()
        .any(|list| list.contains(&ext.as_str()));
    // `kept` puts the extension back, so there any extension may go.
    if known || (!ext.is_empty() && ext.bytes().all(|byte| byte.is_ascii_alphabetic())) {
        &name[..name.len() - ext.len() - 1]
    } else {
        name
    }
}

/// One name that every OS accepts.
pub(super) fn clean(name: &str) -> String {
    let name = clean_tail(&name.replace(": ", " - "));
    let words: Vec<&str> = name.split_whitespace().collect();
    let name = words.join(" ");
    let name = name.trim_end_matches(['.', ' ']);
    if name.is_empty() {
        return "_".to_string();
    }
    let stem = name
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    let numbered = |device: &str| {
        stem.strip_prefix(device)
            .is_some_and(|n| n.len() == 1 && n.bytes().all(|byte| (b'1'..=b'9').contains(&byte)))
    };
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || numbered("COM")
        || numbered("LPT");
    if reserved {
        format!("_{name}")
    } else {
        name.to_string()
    }
}

/// The characters Windows refuses, replaced.
fn clean_tail(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_control() && !matches!(c, '?' | '*'))
        .map(|c| match c {
            '"' => '\'',
            ':' | '/' | '\\' | '|' | '<' | '>' => '-',
            other => other,
        })
        .collect()
}

/// At most `max` bytes, never in the middle of a character, and no space or dot at the end.
fn cut(text: &str, max: usize) -> &str {
    if text.len() <= max {
        return text;
    }
    let mut end = max;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].trim_end_matches(['.', ' '])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn series(title: &str) -> SeriesName {
        SeriesName {
            id: 1,
            title: title.into(),
            single: false,
        }
    }

    fn paths(
        mode: Mode,
        series: Option<&SeriesName>,
        release: &str,
        files: &[&str],
    ) -> Vec<String> {
        let files: Vec<String> = files.iter().map(ToString::to_string).collect();
        layout(mode, series, release, &files, 20)
            .into_iter()
            .map(|place| place.path.to_string_lossy().replace('\\', "/"))
            .collect()
    }

    fn one(mode: Mode, title: &str, file: &str) -> String {
        paths(mode, Some(&series(title)), file, &[file]).remove(0)
    }

    #[test]
    fn an_episode_gets_season_number_group_and_resolution() {
        assert_eq!(
            one(
                Mode::Anime,
                "Frieren",
                "[Kira] Sousou no Frieren - 05 (1080p) [ABCD1234].mkv"
            ),
            "Frieren/Season 01/Frieren - S01E05 [Kira][1080p].mkv"
        );
        assert_eq!(
            one(Mode::Anime, "Frieren", "Sousou no Frieren S02E03.mkv"),
            "Frieren/Season 02/Frieren - S02E03.mkv"
        );
    }

    #[test]
    fn the_season_falls_back_to_the_release_then_to_the_series() {
        assert_eq!(
            paths(
                Mode::Anime,
                Some(&series("Dandadan")),
                "[Kira] Dandadan S2 (1080p)",
                &["Dandadan - 01.mkv", "02.mkv"],
            ),
            [
                "Dandadan/Season 02/Dandadan - S02E01 [Kira][1080p].mkv",
                "Dandadan/Season 02/Dandadan - S02E02 [Kira][1080p].mkv",
            ]
        );
        assert_eq!(
            one(Mode::Anime, "Dandadan Season 2", "[Kira] Dandadan - 04.mkv"),
            "Dandadan Season 2/Season 02/Dandadan Season 2 - S02E04 [Kira].mkv"
        );
    }

    #[test]
    fn a_double_episode_keeps_both_numbers() {
        let files = ["Show - 01-02 (720p).mkv".to_string()];
        let place = layout(Mode::Anime, Some(&series("Show")), "Show", &files, 20).remove(0);
        assert_eq!(
            place.path,
            PathBuf::from("Show/Season 01").join("Show - S01E01-E02 [720p].mkv")
        );
        assert_eq!(place.unit.map(|u| (u.number, u.to)), Some((1.0, Some(2.0))));
    }

    #[test]
    fn openings_and_other_files_go_to_extras_and_subtitles_stay_with_their_video() {
        assert_eq!(
            paths(
                Mode::Anime,
                Some(&series("Show")),
                "[Kira] Show (1080p)",
                &[
                    "Show - 01.mkv",
                    "Show - 01.en.ass",
                    "Bonus/Show - NCOP1.mkv",
                    "notes.txt",
                ],
            ),
            [
                "Show/Season 01/Show - S01E01 [Kira][1080p].mkv",
                "Show/Season 01/Show - S01E01 [Kira][1080p].en.ass",
                "Show/Extras/Bonus/Show - NCOP1.mkv",
                "Show/Extras/notes.txt",
            ]
        );
    }

    #[test]
    fn a_film_needs_no_number() {
        let film = SeriesName {
            single: true,
            ..series("A Silent Voice")
        };
        let files = ["[Kira] Koe no Katachi (1080p).mkv".to_string()];
        let place = layout(Mode::Anime, Some(&film), &files[0], &files, 20).remove(0);
        assert_eq!(
            place.path,
            PathBuf::from("A Silent Voice").join("A Silent Voice [Kira][1080p].mkv")
        );
        assert_eq!(place.unit.map(|unit| unit.number), Some(1.0));
    }

    #[test]
    fn manga_volumes_chapters_and_decimals() {
        assert_eq!(
            one(Mode::Manga, "Berserk", "Berserk v07 (Digital).cbz"),
            "Berserk/Berserk v07.cbz"
        );
        assert_eq!(
            one(Mode::Manga, "Witch Hat", "Witch Hat c170.5.cbz"),
            "Witch Hat/Chapters/Witch Hat c170.5.cbz"
        );
        assert_eq!(
            one(Mode::Manga, "Witch Hat", "Witch Hat c7.cbz"),
            "Witch Hat/Chapters/Witch Hat c007.cbz"
        );
    }

    #[test]
    fn a_folder_of_images_is_one_chapter() {
        let files = ["Chapter 012/001.jpg", "Chapter 012/002.jpg"].map(String::from);
        let places = layout(Mode::Manga, Some(&series("Show")), "Show", &files, 20);
        assert_eq!(
            places[1].path,
            PathBuf::from("Show").join("Chapters/c012").join("002.jpg")
        );
        assert!(
            places
                .iter()
                .all(|place| place.unit.is_some_and(|unit| unit.number == 12.0))
        );
    }

    #[test]
    fn without_a_series_nothing_is_renamed() {
        assert_eq!(
            paths(
                Mode::Anime,
                None,
                "[Kira] Unknown - 01.mkv",
                &["[Kira] Unknown - 01.mkv", "sub/a.ass"]
            ),
            [
                "Unsorted/[Kira] Unknown - 01/[Kira] Unknown - 01.mkv",
                "Unsorted/[Kira] Unknown - 01/sub/a.ass",
            ]
        );
    }

    #[test]
    fn names_windows_refuses_are_replaced() {
        assert_eq!(clean("Re:Zero: Who? <Me>"), "Re-Zero - Who -Me-");
        assert_eq!(clean("Kaguya-sama..."), "Kaguya-sama");
        assert_eq!(clean("con"), "_con");
        assert_eq!(clean("com1.txt"), "_com1.txt");
        assert_eq!(clean("Company"), "Company");
        assert_eq!(clean("???"), "_");
        // Nothing climbs out of the folder.
        assert_eq!(
            paths(Mode::Anime, None, "..", &["../../evil.txt"]),
            ["Unsorted/_/evil.txt"]
        );
    }

    #[test]
    fn long_titles_are_shortened_to_fit() {
        let title = "あ".repeat(120);
        let files = ["[Kira] Show - 01 (1080p).mkv".to_string()];
        let place = layout(Mode::Anime, Some(&series(&title)), "Show", &files, 60).remove(0);
        assert!(60 + place.path.as_os_str().len() < MAX_PATH);
        assert!(
            place
                .path
                .to_string_lossy()
                .ends_with("S01E01 [Kira][1080p].mkv")
        );
    }
}
