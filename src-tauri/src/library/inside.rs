//! What a manga file says about itself: `ComicInfo.xml` in a CBZ (`docs/reference/library.md` §6.13-6). It only fills in
//! what the name of the file does not say. Read once and kept in `files.inside`; `{}` is a file that says nothing.

use std::collections::BTreeMap;
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use sqlx::SqliteConnection;

use super::filing::blocking;
use super::layout::{UnitKind, UnitRef, base_of, ext_of};
use super::scan::is_away;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::parse::normalize_title;
use crate::settings::Mode;

/// A `ComicInfo.xml` that is larger is not one.
const MOST: u64 = 1024 * 1024;
const MOST_CHARS: usize = 300;
/// Files that are read before the next write.
const CHUNK: usize = 32;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Inside {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub series: Option<String>,
    /// The chapter, and the last one when there are several.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub number: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub volume: Option<i64>,
    /// Of the chapter, without its number.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anilist: Option<i64>,
}

impl Inside {
    /// `named` is what the name of the file says, and it wins.
    pub fn complete(&self, named: Option<UnitRef>) -> Option<UnitRef> {
        match named {
            Some(unit) if unit.kind == UnitKind::Chapter && unit.to.is_none() => Some(UnitRef {
                volume: unit.volume.or(self.volume),
                ..unit
            }),
            Some(unit) => Some(unit),
            None => match (self.number, self.volume) {
                (Some(number), volume) => Some(UnitRef {
                    kind: UnitKind::Chapter,
                    number,
                    to: self.to,
                    volume: volume.filter(|_| self.to.is_none()),
                }),
                (None, Some(volume)) => Some(UnitRef {
                    kind: UnitKind::Volume,
                    number: volume as f64,
                    to: None,
                    volume: None,
                }),
                (None, None) => None,
            },
        }
    }
}

/// The AniList entry that all of these name, when they agree.
pub(super) fn only_id<'a>(told: impl IntoIterator<Item = &'a Inside>) -> Option<i64> {
    let mut ids = told.into_iter().filter_map(|inside| inside.anilist);
    let first = ids.next()?;
    ids.all(|id| id == first).then_some(first)
}

/// The series that all of these name, when they agree.
pub(super) fn only_series<'a>(told: impl IntoIterator<Item = &'a Inside>) -> Option<String> {
    let names: BTreeMap<String, &str> = told
        .into_iter()
        .filter_map(|inside| inside.series.as_deref())
        .map(|name| (normalize_title(name), name))
        .collect();
    let mut names = names.into_values();
    names
        .next()
        .filter(|_| names.next().is_none())
        .map(String::from)
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "PascalCase")]
struct ComicInfo {
    title: Option<String>,
    series: Option<String>,
    number: Option<String>,
    volume: Option<String>,
    web: Option<String>,
}

/// One line without control characters. `None` for an empty one.
fn line(text: Option<String>) -> Option<String> {
    let text = text?;
    let words: Vec<&str> = text
        .split(|c: char| c.is_whitespace() || c.is_control())
        .filter(|word| !word.is_empty())
        .collect();
    let line: String = words.join(" ").chars().take(MOST_CHARS).collect();
    (!line.is_empty()).then_some(line)
}

/// `Vol.1 Ch.5 - The Journey` is "The Journey", and `Chapter 5` has no title.
fn chapter_title(title: &str) -> Option<String> {
    static COUNT: LazyLock<Option<Regex>> = LazyLock::new(|| {
        Regex::new(
            concat!(
                r"(?i)^(?:",
                r"(?:(?:volume|vol|v)[ ._-]*\d+[ ,._:-]*)?(?:chapter|chap|ch|episode|ep|c|#)[ ._-]*\d+(?:\.\d+)?",
                r"|(?:volume|vol|v)[ ._-]*\d+",
                r"|第\d+(?:\.\d+)?[話巻]",
                r"|\d+(?:\.\d+)?$",
                r")(?:[ :.–—-]+|$)",
            )
        )
        .ok()
    });
    let rest = match COUNT.as_ref().and_then(|count| count.find(title)) {
        Some(count) => &title[count.end()..],
        None => title,
    };
    let rest = rest.trim();
    (!rest.is_empty()).then(|| rest.to_string())
}

fn anilist_id(web: &str) -> Option<i64> {
    static ENTRY: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"(?i)\banilist\.co/manga/(\d{1,9})\b").ok());
    let mut ids = ENTRY
        .as_ref()?
        .captures_iter(web)
        .filter_map(|found| found[1].parse::<i64>().ok());
    let first = ids.next().filter(|id| *id > 0)?;
    ids.all(|id| id == first).then_some(first)
}

/// A count that makes sense. `Volume` is the year in the files of some comics, and -1 or -100000 is "none".
fn count(text: &str, most: f64) -> Option<f64> {
    let number: f64 = text.trim().parse().ok()?;
    (number.is_finite() && (0.0..most).contains(&number)).then_some(number)
}

fn text_of(bytes: &[u8]) -> Option<String> {
    let wide = |of: fn([u8; 2]) -> u16| {
        let units: Vec<u16> = bytes[2..]
            .as_chunks::<2>()
            .0
            .iter()
            .map(|pair| of(*pair))
            .collect();
        String::from_utf16(&units).ok()
    };
    match bytes {
        [0xFF, 0xFE, ..] => wide(u16::from_le_bytes),
        [0xFE, 0xFF, ..] => wide(u16::from_be_bytes),
        _ => {
            let bytes = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
            Some(String::from_utf8_lossy(bytes).into_owned())
        }
    }
}

/// `None` for one that is broken.
fn parse(bytes: &[u8]) -> Option<Inside> {
    let info: ComicInfo = quick_xml::de::from_str(&text_of(bytes)?).ok()?;
    let numbers = info.number.as_deref().and_then(|text| {
        if let Some(number) = count(text, 10_000.0) {
            return Some((number, None));
        }
        let (from, to) = text.split_once('-')?;
        let (from, to) = (count(from, 10_000.0)?, count(to, 10_000.0)?);
        (from < to).then_some((from, Some(to)))
    });
    let volume = info.volume.as_deref().and_then(|text| count(text, 1000.0));
    Some(Inside {
        series: line(info.series),
        number: numbers.map(|(number, _)| number),
        to: numbers.and_then(|(_, to)| to),
        volume: volume
            .filter(|volume| *volume >= 1.0 && volume.fract() == 0.0)
            .map(|volume| volume as i64),
        title: line(info.title).as_deref().and_then(chapter_title),
        anilist: info.web.as_deref().and_then(anilist_id),
    })
}

fn is_zip(path: &str) -> bool {
    matches!(ext_of(path).as_str(), "cbz" | "zip")
}

/// `None` when it cannot be opened now, or reading it would download it.
pub(super) fn look_inside(path: &Path) -> Option<Inside> {
    if !is_zip(&path.to_string_lossy()) || is_away(&std::fs::metadata(path).ok()?) {
        return None;
    }
    let file = File::open(path).ok()?;
    let found = || {
        let mut archive = zip::ZipArchive::new(std::io::BufReader::new(file)).ok()?;
        let name = archive
            .file_names()
            .filter_map(Result::ok)
            .filter(|name| base_of(name).eq_ignore_ascii_case("ComicInfo.xml"))
            .min_by_key(|name| name.len())?
            .into_owned();
        let mut bytes = Vec::new();
        // Counted as it comes out: what the archive says about its size can be a lie.
        archive
            .by_name(&name)
            .ok()?
            .take(MOST + 1)
            .read_to_end(&mut bytes)
            .ok()?;
        (bytes.len() as u64 <= MOST)
            .then(|| parse(&bytes))
            .flatten()
    };
    Some(found().unwrap_or_default())
}

/// What each file of a release says, before it is filed. Empty for anime.
pub(super) async fn of_release(
    mode: Mode,
    folder: &Path,
    files: impl Iterator<Item = &str>,
) -> Vec<Option<Inside>> {
    if mode != Mode::Manga {
        return Vec::new();
    }
    let paths: Vec<Option<PathBuf>> = files
        .map(|file| crate::safety::contained_path(folder, file))
        .collect();
    let read = blocking(move || {
        Ok(paths
            .into_iter()
            .map(|path| look_inside(&path?))
            .collect::<Vec<_>>())
    });
    read.await.unwrap_or_default()
}

/// Reads the files that were not read yet: these, or all. Answers with the series whose chapters got a title.
pub(super) async fn read(db: &Db, only: Option<&[i64]>) -> Result<Vec<i64>, IpcError> {
    let files: Vec<(i64, String)> = sqlx::query_as(
        "SELECT id, path FROM files WHERE inside IS NULL AND missing_at IS NULL \
           AND (path LIKE '%.cbz' OR path LIKE '%.zip') \
           AND (?1 IS NULL OR id IN (SELECT value FROM json_each(?1))) ORDER BY path",
    )
    .bind(only.map(json_ids))
    .fetch_all(&db.reader)
    .await?;
    let mut series = Vec::new();
    for chunk in files.chunks(CHUNK) {
        let chunk = chunk.to_vec();
        let read: Vec<(i64, String, Inside)> = blocking(move || {
            Ok(chunk
                .into_iter()
                .filter_map(|(id, path)| {
                    let inside = look_inside(Path::new(&path))?;
                    Some((id, path, inside))
                })
                .collect())
        })
        .await?;
        if read.is_empty() {
            continue;
        }
        let named = db
            .write(Priority::Background, move |conn| {
                Box::pin(async move {
                    let mut ids = Vec::with_capacity(read.len());
                    for (id, path, inside) in read {
                        let inside = serde_json::to_string(&inside)
                            .map_err(|e| sqlx::Error::Encode(e.into()))?;
                        sqlx::query("UPDATE files SET inside = ?2 WHERE id = ?1 AND path = ?3")
                            .bind(id)
                            .bind(inside)
                            .bind(path)
                            .execute(&mut *conn)
                            .await?;
                        ids.push(id);
                    }
                    name_chapters(conn, &ids).await
                })
            })
            .await?;
        series.extend(named);
    }
    series.sort_unstable();
    series.dedup();
    Ok(series)
}

/// Gives the chapters of these files the title the files say, where they have none. Answers with their series.
pub(super) async fn name_chapters(
    conn: &mut SqliteConnection,
    files: &[i64],
) -> Result<Vec<i64>, sqlx::Error> {
    sqlx::query_scalar(
        "UPDATE units SET title = (SELECT json_extract(f.inside, '$.title') FROM files f \
           WHERE f.unit_id = units.id AND f.unit_to IS NULL AND json_extract(f.inside, '$.title') IS NOT NULL ORDER BY f.id LIMIT 1) \
         WHERE title IS NULL AND kind = 'chapter' AND id IN (SELECT unit_id FROM files \
           WHERE id IN (SELECT value FROM json_each(?1)) AND unit_to IS NULL AND json_extract(inside, '$.title') IS NOT NULL) \
         RETURNING series_id",
    )
    .bind(json_ids(files))
    .fetch_all(conn)
    .await
}

#[cfg(test)]
pub(super) mod tests {
    use std::io::Write;

    use super::*;

    /// A CBZ with a page and, when `info` is not empty, a `ComicInfo.xml` with this in it.
    pub fn cbz(path: &Path, info: &str) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let mut zip = zip::ZipWriter::new(File::create(path).unwrap());
        let options = zip::write::SimpleFileOptions::default();
        zip.start_file("001.jpg", options).unwrap();
        zip.write_all(path.to_string_lossy().as_bytes()).unwrap();
        if !info.is_empty() {
            zip.start_file("ComicInfo.xml", options).unwrap();
            zip.write_all(b"<?xml version=\"1.0\"?><ComicInfo xmlns:xsi=\"http://x\">")
                .unwrap();
            zip.write_all(info.as_bytes()).unwrap();
            zip.write_all(b"</ComicInfo>").unwrap();
        }
        zip.finish().unwrap();
    }

    fn info(text: &str) -> Option<Inside> {
        parse(format!("<ComicInfo>{text}</ComicInfo>").as_bytes())
    }

    #[test]
    fn what_it_says_and_what_makes_no_sense() {
        let said = info(
            "<Series> Witch &amp; Hat\n Atelier </Series><Number>12.5</Number><Volume>3</Volume><Title>Ch. 12.5: The Rain</Title>\
             <Web>https://mangadex.org/title/1 https://anilist.co/manga/105398/Witch</Web>\
             <Pages><Page Image=\"0\" Type=\"FrontCover\"/></Pages><Count></Count>",
        );
        assert_eq!(
            said,
            Some(Inside {
                series: Some("Witch & Hat Atelier".into()),
                number: Some(12.5),
                to: None,
                volume: Some(3),
                title: Some("The Rain".into()),
                anilist: Some(105398),
            })
        );
        // The year of a comic, "none", an anime, and two entries.
        for nothing in [
            "",
            "<Series/><Number></Number><Volume>2016</Volume>",
            "<Number>-1</Number><Volume>-100000</Volume><Title>Chapter 7</Title>",
            "<Number>NaN</Number><Web>https://anilist.co/anime/1</Web>",
            "<Web>https://anilist.co/manga/1 https://anilist.co/manga/2</Web>",
        ] {
            assert_eq!(info(nothing), Some(Inside::default()), "{nothing}");
        }
        let several = info("<Number>4-6</Number>").unwrap();
        assert_eq!((several.number, several.to), (Some(4.0), Some(6.0)));
        // Broken ones.
        assert_eq!(info("<Series>Half"), None);
        assert_eq!(info("<Series>&unknown;</Series>"), None);
        let wide: Vec<u8> = [0xFF, 0xFE]
            .into_iter()
            .chain(
                "<ComicInfo><Series>魔女</Series></ComicInfo>"
                    .encode_utf16()
                    .flat_map(u16::to_le_bytes),
            )
            .collect();
        assert_eq!(parse(&wide).unwrap().series.as_deref(), Some("魔女"));
    }

    #[test]
    fn titles_lose_their_number() {
        let of = |title: &str| chapter_title(title);
        assert_eq!(
            of("Vol.1 Ch.5 - The Journey").as_deref(),
            Some("The Journey")
        );
        assert_eq!(of("Chapter 5: 100 Days").as_deref(), Some("100 Days"));
        assert_eq!(of("第12話 雨").as_deref(), Some("雨"));
        assert_eq!(of("12 Angry Men").as_deref(), Some("12 Angry Men"));
        assert_eq!(of("Chance").as_deref(), Some("Chance"));
        for none in ["Chapter 5", "12", "Vol. 3", "#4", "第12話"] {
            assert_eq!(of(none), None, "{none}");
        }
    }

    #[test]
    fn the_name_wins_and_the_rest_is_filled_in() {
        let unit = |kind, number, volume| UnitRef {
            kind,
            number,
            to: None,
            volume,
        };
        let inside = Inside {
            number: Some(9.0),
            volume: Some(2),
            ..Inside::default()
        };
        assert_eq!(
            inside.complete(Some(unit(UnitKind::Chapter, 5.0, None))),
            Some(unit(UnitKind::Chapter, 5.0, Some(2)))
        );
        let volume = Some(unit(UnitKind::Volume, 1.0, None));
        assert_eq!(inside.complete(volume), volume);
        assert_eq!(
            inside.complete(None),
            Some(unit(UnitKind::Chapter, 9.0, Some(2)))
        );
        let only_volume = Inside {
            volume: Some(4),
            ..Inside::default()
        };
        assert_eq!(
            only_volume.complete(None),
            Some(unit(UnitKind::Volume, 4.0, None))
        );
        assert_eq!(Inside::default().complete(None), None);
    }

    #[test]
    fn a_file_is_looked_into_without_trusting_it() {
        let dir = tempfile::tempdir().unwrap();
        let at = |name: &str| dir.path().join(name);
        cbz(&at("a.cbz"), "<Series>Berserk</Series>");
        assert_eq!(
            look_inside(&at("a.cbz")).unwrap().series.as_deref(),
            Some("Berserk")
        );
        cbz(&at("plain.cbz"), "");
        cbz(
            &at("large.cbz"),
            &format!(
                "<Series>Berserk</Series><Notes>{}</Notes>",
                " ".repeat(1 << 20)
            ),
        );
        std::fs::write(at("no.cbz"), b"not a zip").unwrap();
        for nothing in ["plain.cbz", "large.cbz", "no.cbz"] {
            assert_eq!(
                look_inside(&at(nothing)),
                Some(Inside::default()),
                "{nothing}"
            );
        }
        std::fs::write(at("other.cbr"), b"Rar!").unwrap();
        assert_eq!(look_inside(&at("other.cbr")), None);
        assert_eq!(look_inside(&at("gone.cbz")), None);
    }
}
