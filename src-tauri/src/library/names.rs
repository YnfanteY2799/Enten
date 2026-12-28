//! Which series and which episode, chapter or volume a file in the library folders is, from its name and the folders
//! it is in (`docs/reference/library.md` §3). Pure functions.

use std::sync::LazyLock;

use regex::Regex;

use super::layout::{
    UnitKind, UnitRef, base_of, folders_of, is_bonus, quality_of, strip_ext, unit_of,
};
use crate::parse::{can_be_group, normalize_title, parse};
use crate::series::title_of;
use crate::settings::Mode;

/// Folders people sort by. They name no series.
const SORTING: [&str; 95] = [
    "action",
    "adventure",
    "airing",
    "anime",
    "animes",
    "bd",
    "bluray",
    "books",
    "chapters",
    "comedy",
    "comics",
    "completados",
    "complete",
    "completed",
    "completos",
    "current",
    "descargas",
    "download",
    "downloads",
    "drama",
    "dropped",
    "dub",
    "dubbed",
    "fantasy",
    "favorites",
    "favoritos",
    "favourites",
    "film",
    "films",
    "finished",
    "horror",
    "isekai",
    "josei",
    "library",
    "manga",
    "mangas",
    "mecha",
    "media",
    "misc",
    "movie",
    "movies",
    "music",
    "mystery",
    "new",
    "new folder",
    "nueva carpeta",
    "old",
    "on hold",
    "ona",
    "onas",
    "other",
    "others",
    "otros",
    "ova",
    "ovas",
    "paused",
    "peliculas",
    "películas",
    "pendientes",
    "plan to read",
    "plan to watch",
    "planning",
    "psychological",
    "read",
    "reading",
    "romance",
    "sci-fi",
    "seasons",
    "seinen",
    "series",
    "shojo",
    "shonen",
    "shoujo",
    "shounen",
    "slice of life",
    "sports",
    "sub",
    "subbed",
    "temp",
    "terminados",
    "thriller",
    "tmp",
    "to read",
    "to watch",
    "torrents",
    "tv",
    "tv series",
    "tv shows",
    "unsorted",
    "video",
    "videos",
    "viendo",
    "vistos",
    "watched",
    "watching",
];

/// Folders for what comes with a series but is not one of its episodes.
const EXTRAS: [&str; 15] = [
    "bonus",
    "bonuses",
    "cd",
    "cds",
    "creditless",
    "extra",
    "extras",
    "featurettes",
    "menus",
    "nc",
    "ost",
    "scans",
    "sp",
    "special",
    "specials",
];

/// What people and scanners call a file when they do not say what it is. The folder knows better.
const PLAIN: [&str; 31] = [
    "archive",
    "book",
    "capitulo",
    "capítulo",
    "chapter",
    "comic",
    "document",
    "episode",
    "episodio",
    "file",
    "film",
    "image",
    "images",
    "manga",
    "movie",
    "new",
    "page",
    "pages",
    "pelicula",
    "película",
    "raw",
    "release",
    "scan",
    "scans",
    "tomo",
    "unknown",
    "untitled",
    "video",
    "vol",
    "volume",
    "volumen",
];

/// What a path says about its file.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Called {
    pub title: String,
    /// The normalized title. Empty when nothing names a series.
    pub key: String,
    pub season: Option<u32>,
    pub unit: Option<UnitRef>,
    /// The name has no number, and says nothing else either: the file can be a whole film.
    pub whole: bool,
    /// It comes with the series and is no episode or chapter of it.
    pub extra: bool,
    pub quality: String,
    /// The title is that of a folder: the file's own name has none.
    pub borrowed: bool,
    /// The nearest folder with a title, when the file has another one of its own.
    pub above: Option<Above>,
}

/// The series a folder names.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Above {
    pub title: String,
    pub key: String,
    pub season: Option<u32>,
    /// The folder is this many below the mode's folder.
    pub depth: usize,
}

fn pattern(cell: &'static LazyLock<Option<Regex>>) -> Option<&'static Regex> {
    cell.as_ref()
}

/// `Season 02`, `S2`.
fn season_folder(name: &str) -> Option<u32> {
    static SEASON: LazyLock<Option<Regex>> = LazyLock::new(|| {
        Regex::new(r"(?i)^(?:season|saison|staffel|temporada|s)[ ._-]*(\d{1,2})$").ok()
    });
    pattern(&SEASON)?.captures(name.trim())?[1].parse().ok()
}

/// `Winter 2026`, `2026 Fall`: a season of the year.
fn season_of_the_year(name: &str) -> bool {
    static YEARLY: LazyLock<Option<Regex>> = LazyLock::new(|| {
        let season = "(?:winter|spring|summer|fall|autumn|invierno|primavera|verano|otoño)";
        Regex::new(&format!(
            r"(?i)^(?:{season}[ ._-]*(?:\d{{4}})?|\d{{4}}[ ._-]*{season})$"
        ))
        .ok()
    });
    pattern(&YEARLY).is_some_and(|yearly| yearly.is_match(name.trim()))
}

/// `012`, `c012`, `Volume 05`, `第12話`.
fn numbered_folder(name: &str) -> bool {
    static NUMBER: LazyLock<Option<Regex>> = LazyLock::new(|| {
        Regex::new(
            r"(?i)^(?:(?:chapter|chap|ch|c|volume|vol|v)[ ._-]*|第)?\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*[話巻]?$",
        )
        .ok()
    });
    pattern(&NUMBER).is_some_and(|number| number.is_match(name.trim()))
}

/// The number a name starts with: `01 - The Journey`, `S01E01 - …`, `Episode 05`.
fn leading_number(name: &str) -> Option<f64> {
    static LEADING: LazyLock<Option<Regex>> = LazyLock::new(|| {
        Regex::new(
            r"(?i)^\s*(?:\[[^\]]*\]\s*)?(?:s\d{1,2}[ ._-]*e|\d{1,2}x|episode|ep|e|chapter|chap|ch|c|volume|vol|v|第)?[ ._#-]*(\d{1,4}(?:\.\d)?)(?:v\d)?(?:$|[^\d\p{L}]|[話巻])",
        )
        .ok()
    });
    pattern(&LEADING)?.captures(name)?[1].parse().ok()
}

fn is_in(list: &[&str], name: &str) -> bool {
    list.contains(&name.trim().to_lowercase().as_str())
}

/// The title a folder names, with its season. `None` for one that only sorts.
fn folder_title(mode: Mode, name: &str) -> Option<(String, String, Option<u32>)> {
    let sorts = is_in(&SORTING, name)
        || is_in(&EXTRAS, name)
        || season_folder(name).is_some()
        || season_of_the_year(name)
        || numbered_folder(name);
    if sorts {
        return None;
    }
    let (title, key) = title_of(name, mode)?;
    Some((title, key, parse(name, mode).season))
}

/// The folder has a title of its own, and does not only sort.
pub(super) fn names_a_series(mode: Mode, folder: &str) -> bool {
    folder_title(mode, folder).is_some()
}

/// How many of the folders can name the series: `Extras/NCOP` holds extras, and is no series called *NCOP*.
pub(super) fn above_extras<T: AsRef<str>>(folders: &[T]) -> usize {
    folders
        .iter()
        .position(|folder| holds_extras(folder.as_ref()))
        .filter(|at| *at > 0)
        .unwrap_or(folders.len())
}

fn holds_extras(folder: &str) -> bool {
    is_in(&EXTRAS, folder) || season_folder(folder) == Some(0)
}

/// `Season 02`, `v05`: a part of the series the folder above is of.
pub(super) fn is_a_part(folder: &str) -> bool {
    season_folder(folder).is_some() || numbered_folder(folder)
}

/// Both name the same thing in part: "my own odd taxi" and "odd taxi". Short words say nothing.
pub(super) fn share_a_word(a: &str, b: &str) -> bool {
    let words = |key: &str| -> Vec<String> {
        key.split(' ')
            .filter(|word| word.len() > 3)
            .map(String::from)
            .collect()
    };
    let (a_words, b_words) = (words(a), words(b));
    a_words.iter().any(|word| b_words.contains(word)) || {
        let (a, b) = (a.replace(' ', ""), b.replace(' ', ""));
        b.len() > 3 && a.contains(&b)
    }
}

/// `Frieren - 03 - A Real Hero [Kira]` as `Frieren - 03 [Kira]`. A single digit can be part of a title (*Film - 2 - The
/// Return*), so then a folder has to name the series the same.
fn without_unit_title(name: &str, folders: &[&str]) -> Option<String> {
    static TITLED: LazyLock<Option<Regex>> = LazyLock::new(|| {
        Regex::new(r"^(.*\S)\s+[-–—]\s+(\d{1,4}(?:\.\d)?)(v\d)?\s+[-–—]\s+([^\[(]*)(.*)$").ok()
    });
    let found = pattern(&TITLED)?.captures(name)?;
    let (title, number) = (&found[1], &found[2]);
    let key = |name: &str| title_of(name, Mode::Anime).map(|(_, key)| key);
    let same = || folders.iter().any(|folder| key(folder) == key(title));
    (number.len() > 1 || same()).then(|| {
        let version = found.get(3).map_or("", |version| version.as_str());
        format!("{title} - {number}{version} {}", &found[5])
    })
}

/// `Vagabond v02 c014 - The Duel (Digital)` as `Vagabond v02 c014 (Digital)`. With nothing before the number, a folder has
/// to name the series: the words after it could be the title.
fn without_chapter_title(name: &str, folders: &[&str]) -> Option<String> {
    static TITLED: LazyLock<Option<Regex>> = LazyLock::new(|| {
        let number = r"(?:volume|vol\.?|v|chapter|ch\.?|c)\s?\d+(?:\.\d+)?";
        Regex::new(&format!(
            r"(?i)^((?:.*?\S\s+)??)({number}(?:\s+{number})*)\s+[-–—]\s+([^\[(]*)(.*)$"
        ))
        .ok()
    });
    let found = pattern(&TITLED)?.captures(name)?;
    let (before, number, title) = (&found[1], &found[2], found[3].trim());
    // "c014 - 015" and "c014 - c015" are two chapters.
    let range = title
        .trim_start_matches(|c: char| c.is_ascii_alphabetic() || c == '.')
        .trim_start();
    let range = !range.is_empty() && range.bytes().all(|b| b.is_ascii_digit() || b == b'.');
    let known = !before.is_empty()
        || folders
            .iter()
            .any(|folder| names_a_series(Mode::Manga, folder));
    (known && !range).then(|| format!("{before}{number} {}", &found[4]))
}

/// The group of `… [Kira][1080p]`, which is how Enten names a file.
fn group_before_quality(name: &str, mode: Mode) -> Option<String> {
    let (rest, last) = name.trim_end().strip_suffix(']')?.rsplit_once('[')?;
    let lines = last.strip_suffix('p')?;
    let quality = lines.len() >= 3 && lines.bytes().all(|byte| byte.is_ascii_digit());
    let (_, group) = rest.trim_end().strip_suffix(']')?.rsplit_once('[')?;
    let group = group.trim();
    if !quality || !can_be_group(group) {
        return None;
    }
    let tag = parse(&format!("Title - 01 [{group}]"), mode);
    let known = tag.video_codec.is_some() || tag.source.is_some() || tag.audio.is_some();
    (!known).then(|| group.to_string())
}

/// `path` is under the mode's folder. For a chapter that is a folder of images it is the path of that folder.
pub(super) fn called(mode: Mode, path: &str) -> Called {
    let name = strip_ext(base_of(path));
    let folders = folders_of(path);
    let parsed = parse(base_of(path), mode);
    let titled = match mode {
        Mode::Anime if parsed.episodes.is_some() => None,
        Mode::Anime => without_unit_title(name, &folders),
        Mode::Manga => without_chapter_title(name, &folders),
    };
    let (name, parsed) = match &titled {
        Some(name) => (name.as_str(), parse(name, mode)),
        None => (name, parsed),
    };
    let mut parsed = parsed;
    if parsed.group.is_none() {
        parsed.group = group_before_quality(name, mode);
    }
    let full = titled.as_deref().unwrap_or(base_of(path));
    // "012" is no title. "86 - 01" has one.
    let own = title_of(full, mode).filter(|_| name.contains('-') || !numbered_folder(name));
    let extra = folders.iter().any(|folder| holds_extras(folder)) || parsed.season == Some(0);
    let unit = unit_of(mode, name, &parsed).filter(|_| !extra);
    let named = folders[..above_extras(&folders)]
        .iter()
        .enumerate()
        .rev()
        .find_map(|(at, folder)| folder_title(mode, folder).map(|found| (at + 1, *folder, found)));
    let depth = named.as_ref().map(|(depth, ..)| *depth);
    let folder = named.map(|(_, folder, found)| (folder, found));
    let own = own.filter(|(_, key)| folder.is_none() || !is_in(&PLAIN, key));

    // "91 Days - 03" starts with a number too, but that one is its title.
    let number = leading_number(name);
    let number_is_title = unit.is_some()
        && own
            .as_ref()
            .is_some_and(|(title, _)| title.starts_with(|c: char| c.is_ascii_digit()));
    let from_folder = extra || own.is_none() || (number.is_some() && !number_is_title);

    let season_above = folders
        .iter()
        .rev()
        .find_map(|folder| season_folder(folder));
    let whole = folder.as_ref().map(|(folder, _)| parse(folder, mode));
    let quality = quality_of(&parsed, whole.as_ref().unwrap_or(&parsed));
    let folder = folder.map(|(_, found)| found);
    let above = folder.clone().zip(depth);
    let (title, key, of_folder, used_folder) = match (folder, own) {
        (Some((title, key, season)), _) if from_folder => (title, key, season, true),
        (Some((_, key, season)), Some(own)) => {
            let same = key == own.1;
            (own.0, own.1, season.filter(|_| same), false)
        }
        (None, Some(own)) => (own.0, own.1, None, false),
        // "86/Season 01/S01E03": the only name is a number.
        (_, None) => {
            let bare = folders
                .iter()
                .rev()
                .find(|folder| mode == Mode::Anime && normalize_title(folder).len() > 1)
                .filter(|folder| folder.trim().bytes().all(|byte| byte.is_ascii_digit()));
            let title = bare.map(|folder| folder.trim().to_string());
            let title = title.unwrap_or_default();
            (title.clone(), title, None, false)
        }
    };
    let season = match mode {
        Mode::Anime => parsed.season.or(season_above).or(of_folder),
        Mode::Manga => None,
    };
    let above = above
        .filter(|((_, other, _), _)| !used_folder && *other != key)
        .map(|((title, key, of_folder), depth)| Above {
            title,
            key,
            season: match mode {
                Mode::Anime => parsed.season.or(season_above).or(of_folder),
                Mode::Manga => None,
            },
            depth,
        });
    // A year at the front is not an episode.
    let counted = number.filter(|n| used_folder && !extra && !(1900.0..2100.0).contains(n));
    let unit = unit.or_else(|| {
        let number = counted.filter(|_| !is_bonus(name))?;
        Some(UnitRef {
            kind: match mode {
                Mode::Anime => UnitKind::Episode,
                Mode::Manga => UnitKind::Chapter,
            },
            number,
            to: None,
            volume: None,
        })
    });
    Called {
        title,
        key,
        season: season.filter(|season| *season > 0),
        whole: unit.is_none() && !extra && !is_bonus(name),
        unit,
        extra,
        quality,
        borrowed: used_folder,
        above,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Key, season and first unit.
    fn anime(path: &str) -> (String, Option<u32>, Option<f64>) {
        let called = called(Mode::Anime, path);
        (called.key, called.season, called.unit.map(|u| u.number))
    }

    fn manga(path: &str) -> (String, Option<&'static str>, Option<f64>) {
        let called = called(Mode::Manga, path);
        (
            called.key,
            called.unit.map(|u| u.kind.as_str()),
            called.unit.map(|u| u.number),
        )
    }

    fn is(key: &str, season: Option<u32>, unit: Option<f64>) -> (String, Option<u32>, Option<f64>) {
        (key.to_string(), season, unit)
    }

    #[test]
    fn a_name_that_says_it_all_wins_over_its_folders() {
        let kept = is("frieren", Some(2), Some(3.0));
        assert_eq!(anime("Frieren - S02E03 [Kira][1080p].mkv"), kept);
        assert_eq!(
            anime("Frieren/Season 02/Frieren - S02E03 [Kira][1080p].mkv"),
            kept
        );
        assert_eq!(anime("Downloads/2026/Frieren - S02E03.mkv"), kept);
        assert_eq!(anime(r"Watching\Frieren\Frieren - S02E03.mkv"), kept);
    }

    #[test]
    fn the_title_of_the_episode_is_not_part_of_the_series() {
        let third = is("frieren", None, Some(3.0));
        assert_eq!(anime("Frieren - 03 - A Real Hero.mkv"), third);
        assert_eq!(
            anime("Frieren/Frieren - 03v2 - A Real Hero [Kira][1080p].mkv"),
            third
        );
        assert_eq!(anime("Frieren/Frieren - 3 - A Real Hero.mkv"), third);
        assert_eq!(
            anime("91 Days/91 Days - 03 - A Real Hero.mkv"),
            is("91 days", None, Some(3.0))
        );
        let called = called(Mode::Anime, "Frieren - 03 - A Real Hero [Kira][1080p].mkv");
        assert!(called.quality.contains("Kira"), "{}", called.quality);
        let quality = |name: &str| super::called(Mode::Anime, name).quality;
        assert!(quality("Frieren - S01E03 [Kira][1080p].mkv").contains("Kira"));
        assert!(!quality("Frieren - S01E03 [HEVC][1080p].mkv").contains("group\":\"HEVC"));
        assert!(!quality("Frieren - S01E03 [Uncensored][1080p].mkv").contains("Uncensored"));
        // The second film of something, not its second episode.
        assert_eq!(anime("Rebuild - 2 - You Can Not Advance.mkv").2, None);
    }

    #[test]
    fn the_title_of_the_chapter_is_not_part_of_the_series() {
        let is = |name: &str| {
            let called = called(Mode::Manga, name);
            let unit = called.unit.map(|unit| (unit.number, unit.to));
            (called.key, unit)
        };
        let duel = ("vagabond".to_string(), Some((14.0, None)));
        for name in [
            "Vagabond c014 - The Duel - at Dawn.cbz",
            "Vagabond/v02/Vagabond c014 - The Duel - at Dawn.cbz",
            "Vagabond/Vagabond v02 c014 - The Duel (Digital).cbz",
            "Vagabond/Vol.02 Ch.014 - The Duel.cbz",
            "Vagabond/Chapter 14 - 100 Enemies.cbz",
        ] {
            assert_eq!(is(name), duel, "{name}");
        }
        // Without a folder the words after the number can be the title.
        assert_eq!(is("v02 - Vagabond.cbz").0, "vagabond");
        let two = is("Vagabond c014 - c015.cbz");
        assert_eq!(two, is("Vagabond c014-c015.cbz"));
    }

    #[test]
    fn a_name_that_starts_with_its_number_asks_the_folder() {
        assert_eq!(anime("Frieren/01.mkv"), is("frieren", None, Some(1.0)));
        assert_eq!(
            anime("Frieren/Season 02/03 - The Journey.mkv"),
            is("frieren", Some(2), Some(3.0))
        );
        assert_eq!(
            anime("Frieren/S01E04 - The Land Where Souls Rest.mkv"),
            is("frieren", Some(1), Some(4.0))
        );
        assert_eq!(
            anime("[Kira] Frieren (1080p)/Episode 05.mkv"),
            is("frieren", None, Some(5.0))
        );
    }

    #[test]
    fn a_title_can_be_a_number() {
        assert_eq!(anime("91 Days - 03.mkv").0, "91 days");
        assert_eq!(anime("Downloads/91 Days - 03.mkv").0, "91 days");
        assert_eq!(anime("91 Days/91 Days - 03.mkv").2, Some(3.0));
        assert_eq!(anime("86/86 - 01.mkv"), is("86", None, Some(1.0)));
        assert_eq!(
            anime("86/Season 01/S01E03.mkv"),
            is("86", Some(1), Some(3.0))
        );
    }

    #[test]
    fn the_season_of_the_folder_counts() {
        assert_eq!(
            anime("Dandadan S2/Dandadan - 01.mkv"),
            is("dandadan", Some(2), Some(1.0))
        );
        assert_eq!(
            anime("Dandadan/S2/Dandadan - 01.mkv"),
            is("dandadan", Some(2), Some(1.0))
        );
    }

    #[test]
    fn extras_belong_to_the_series_and_are_no_episode() {
        assert_eq!(
            anime("Frieren/Extras/Interview 01.mkv"),
            is("frieren", None, None)
        );
        assert_eq!(
            anime("Frieren/Season 00/S00E01.mkv"),
            is("frieren", None, None)
        );
        assert_eq!(anime("Frieren/Frieren - NCOP1.mkv").2, None);
        // What is in Extras has folders of its own.
        for name in [
            "Frieren/Extras/NCOP/01.mkv",
            "Frieren/Specials/Making of/02.mkv",
        ] {
            assert_eq!(anime(name), is("frieren", None, None), "{name}");
        }
        assert_eq!(anime("Extras/Frieren/01.mkv"), is("frieren", None, None));
        assert!(!called(Mode::Anime, "Frieren/Extras/Interview.mkv").whole);
        assert!(called(Mode::Anime, "A Silent Voice (2016) [1080p].mkv").whole);
    }

    #[test]
    fn a_folder_that_says_something_else_is_kept_beside_the_title() {
        let above = |path: &str| {
            let above = called(Mode::Anime, path).above?;
            Some((above.key, above.season, above.depth))
        };
        let is = |key: &str, season, depth| Some((key.to_string(), season, depth));
        assert_eq!(
            above("Odd Taxi/my own NAME - 08.mkv"),
            is("odd taxi", None, 1)
        );
        assert_eq!(
            above("Mine/Odd Taxi/Season 2/my own NAME - 08.mkv"),
            is("odd taxi", Some(2), 2)
        );
        // The same title, no title of its own, or a folder that only sorts.
        assert_eq!(above("Odd Taxi/Odd Taxi - 08.mkv"), None);
        assert_eq!(above("Odd Taxi/08.mkv"), None);
        assert_eq!(above("my own NAME - 08.mkv"), None);
        for sorts in ["Romance", "Winter 2026", "2026 Fall", "Favorites", "Vistos"] {
            assert_eq!(above(&format!("{sorts}/my own NAME - 08.mkv")), None);
        }
    }

    #[test]
    fn words_in_common() {
        assert!(share_a_word("my own name odd taxi", "odd taxi"));
        assert!(share_a_word("oddtaxi mine", "odd taxi"));
        assert!(!share_a_word("my own name", "odd taxi"));
        assert!(!share_a_word("one of the two", "one the"));
    }

    #[test]
    fn nothing_that_names_a_series_is_no_title() {
        assert_eq!(anime("01.mkv").0, "");
        assert_eq!(anime("Season 01/01.mkv").0, "");
    }

    #[test]
    fn manga_files_and_folders_of_images() {
        let of = |key: &str, kind: &'static str, number: f64| {
            (key.to_string(), Some(kind), Some(number))
        };
        assert_eq!(
            manga("Berserk/Berserk v07.cbz"),
            of("berserk", "volume", 7.0)
        );
        assert_eq!(manga("Berserk/v07.cbz"), of("berserk", "volume", 7.0));
        assert_eq!(
            manga("Witch Hat/Chapters/c012"),
            of("witch hat", "chapter", 12.0)
        );
        assert_eq!(
            manga("Witch Hat/Chapters/Witch Hat c170.5.cbz"),
            of("witch hat", "chapter", 170.5)
        );
        assert_eq!(
            manga("Witch Hat/Chapter 012"),
            of("witch hat", "chapter", 12.0)
        );
        assert_eq!(manga("Witch Hat/012"), of("witch hat", "chapter", 12.0));
    }
}
