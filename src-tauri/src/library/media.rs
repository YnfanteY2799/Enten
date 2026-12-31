//! What the files of the library are, and whether all of each is there (`docs/reference/library.md` §6.14-2 and -11).
//! Each file is looked at once, in the background, and again when it changes.

use std::collections::{BTreeSet, HashMap};
use std::fs::File;
use std::io::{ErrorKind, sink};
use std::path::{Path, PathBuf};

use serde::Serialize;
use sqlx::Row;
use sqlx::sqlite::SqliteRow;

use super::layout::{base_of, ext_of, is_main, is_page, is_subtitle, strip_ext};
use super::sorting::LibraryFile;
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::player::watch::probe::{Line, Looked, Whole, language};
use crate::settings::Mode;

/// An episode that lasts less than this part of what AniList says has something missing.
const SHORT: f64 = 0.6;
/// A first episode is often two in one.
const LONG: f64 = 2.6;
/// Below this AniList's length says too little.
const TELLS: f64 = 300.0;

/// A file to look at.
#[derive(Debug, Clone)]
pub(super) struct Due {
    pub id: i64,
    pub path: PathBuf,
    pub size: i64,
    pub mtime: i64,
    pub series_id: i64,
    pub mode: Mode,
    /// It was not looked at yet.
    pub look: bool,
    /// Nor was a picture taken out of it.
    pub frame: bool,
}

/// The main files of the library that were not looked at as they are now, the newest first.
pub(super) async fn due(db: &Db, look: bool, frames: bool) -> Result<Vec<Due>, IpcError> {
    let rows = sqlx::query_as::<_, (i64, String, i64, i64, i64, String, bool, bool)>(
        "SELECT f.id, f.path, f.size_bytes, f.mtime, f.series_id, s.mode, ?1 AND (m.file_id IS NULL OR m.looked_at = 0) AS look, \
           ?2 AND s.mode = 'anime' AND p.file_id IS NULL AS frame FROM files f JOIN series s ON s.id = f.series_id \
         LEFT JOIN file_media m ON m.file_id = f.id AND m.size_bytes = f.size_bytes AND m.mtime = f.mtime \
         LEFT JOIN file_frames p ON p.file_id = f.id AND p.size_bytes = f.size_bytes AND p.mtime = f.mtime \
         WHERE f.missing_at IS NULL AND (look OR frame) ORDER BY f.id DESC",
    )
    .bind(look)
    .bind(frames)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|(id, path, size, mtime, series_id, mode, look, frame)| {
            let mode = Mode::from_label(&mode);
            is_main(mode, &path).then(|| Due {
                id,
                path: PathBuf::from(path),
                size,
                mtime,
                series_id,
                mode,
                look,
                frame,
            })
        })
        .collect())
}

/// Nothing is known of these any more: they are looked at again. `mode`: all of them.
pub(super) async fn forget(db: &Db, mode: Mode) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE file_media SET mtime = -1 WHERE file_id IN \
           (SELECT f.id FROM files f JOIN series s ON s.id = f.series_id WHERE s.mode = ?1)",
    )
    .bind(mode.as_str());
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// These have other subtitles now. What is known of them stays until they were looked at again.
pub(super) async fn again(db: &Db, file_ids: &[i64]) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE file_media SET looked_at = 0 WHERE file_id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(file_ids));
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// The videos these subtitles are for.
pub(super) async fn videos_of(db: &Db, file_ids: &[i64]) -> Result<Vec<i64>, IpcError> {
    let rows: Vec<(i64, String, bool)> = sqlx::query_as(
        "WITH picked(id) AS (SELECT value FROM json_each(?1)) \
         SELECT id, path, id IN (SELECT id FROM picked) FROM files \
         WHERE missing_at IS NULL AND series_id IN (SELECT series_id FROM files WHERE id IN (SELECT id FROM picked))",
    )
    .bind(json_ids(file_ids))
    .fetch_all(&db.reader)
    .await?;
    let gone: Vec<&str> = rows
        .iter()
        .filter(|row| row.2 && is_subtitle(&row.1))
        .map(|row| row.1.as_str())
        .collect();
    let is_for = |video: &str, subtitle: &str| {
        Path::new(video).parent() == Path::new(subtitle).parent()
            && base_of(subtitle)
                .strip_prefix(strip_ext(base_of(video)))
                .is_some_and(|rest| rest.starts_with('.'))
    };
    Ok(rows
        .iter()
        .filter(|row| !row.2 && is_main(Mode::Anime, &row.1))
        .filter(|row| gone.iter().any(|subtitle| is_for(&row.1, subtitle)))
        .map(|row| row.0)
        .collect())
}

/// *It is fine*, or not any more.
pub(super) async fn fine(db: &Db, file_ids: &[i64], fine: bool) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE file_media SET fine_at = ?2 WHERE file_id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(file_ids))
    .bind(fine.then(now_ms));
    db.execute(Priority::User, query).await?;
    Ok(())
}

pub(super) async fn keep(db: &Db, due: &Due, looked: Option<Looked>) -> Result<(), IpcError> {
    let looked = looked.unwrap_or_else(unread);
    let json = |lines: &[Line]| serde_json::to_string(lines).unwrap_or_else(|_| "[]".into());
    let whole = if looked.error.as_deref() == Some(UNREAD) {
        "unread"
    } else {
        label(looked.whole)
    };
    let query = sqlx::query(
        "INSERT INTO file_media (file_id, size_bytes, mtime, looked_at, whole, error, duration_s, width, height, codec, depth, hdr, audio, subs) \
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14 WHERE EXISTS (SELECT 1 FROM files WHERE id = ?1) \
         ON CONFLICT (file_id) DO UPDATE SET \
           fine_at = CASE WHEN file_media.size_bytes = excluded.size_bytes THEN file_media.fine_at END, \
           size_bytes = excluded.size_bytes, mtime = excluded.mtime, looked_at = excluded.looked_at, whole = excluded.whole, \
           error = excluded.error, duration_s = excluded.duration_s, width = excluded.width, height = excluded.height, \
           codec = excluded.codec, depth = excluded.depth, hdr = excluded.hdr, audio = excluded.audio, subs = excluded.subs",
    )
    .bind(due.id)
    .bind(due.size)
    .bind(due.mtime)
    .bind(now_ms())
    .bind(whole)
    .bind(looked.error.filter(|why| why != UNREAD))
    .bind(looked.duration_s)
    .bind(looked.width)
    .bind(looked.height)
    .bind(looked.codec)
    .bind(looked.depth)
    .bind(looked.hdr)
    .bind(json(&looked.audio))
    .bind(json(&looked.subs));
    db.execute(Priority::Background, query).await?;
    Ok(())
}

const UNREAD: &str = "unread";

fn label(whole: Whole) -> &'static str {
    match whole {
        Whole::Ok => "ok",
        Whole::Broken => "broken",
        Whole::Cut => "cut",
        Whole::Holes => "holes",
    }
}

fn only(whole: Whole, error: Option<String>) -> Looked {
    Looked {
        whole,
        error,
        duration_s: None,
        width: None,
        height: None,
        codec: None,
        depth: None,
        hdr: None,
        audio: Vec::new(),
        subs: Vec::new(),
    }
}

fn unread() -> Looked {
    only(Whole::Ok, Some(UNREAD.into()))
}

/// Reads a book to its end: a ZIP says of each page what it has to add up to. `None` when it is not there.
pub(super) fn look_at_book(path: &Path) -> Option<Looked> {
    if !matches!(ext_of(&path.to_string_lossy()).as_str(), "cbz" | "zip") {
        return Some(unread());
    }
    let file = match File::open(path) {
        Ok(file) => file,
        Err(e) if e.kind() == ErrorKind::NotFound => return None,
        Err(e) => return Some(only(Whole::Broken, Some(e.to_string()))),
    };
    let mut book = match zip::ZipArchive::new(std::io::BufReader::new(file)) {
        Ok(book) => book,
        Err(e) => return Some(only(Whole::Broken, Some(e.to_string()))),
    };
    let (mut pages, mut bad, mut why) = (0, 0, None);
    for at in 0..book.len() {
        let mut entry = match book.by_index(at) {
            Ok(entry) => entry,
            Err(e) => {
                bad += 1;
                why = Some(e.to_string());
                continue;
            }
        };
        let name = entry
            .name()
            .map(|name| name.into_owned())
            .unwrap_or_default();
        if !is_page(&name) {
            continue;
        }
        pages += 1;
        match std::io::copy(&mut entry, &mut sink()) {
            Ok(size) if size > 0 => {}
            Ok(_) => {
                bad += 1;
                why = Some(name);
            }
            Err(e) => {
                bad += 1;
                why = Some(format!("{name}: {e}"));
            }
        }
    }
    Some(match (pages, bad) {
        (0, _) => only(Whole::Broken, why.or_else(|| Some("no pages".into()))),
        (_, 0) => only(Whole::Ok, None),
        (pages, bad) if bad >= pages => only(Whole::Broken, why),
        _ => only(Whole::Holes, why),
    })
}

/// What was seen of a file, for the page.
#[derive(Debug, Clone)]
pub(super) struct Media {
    whole: String,
    error: Option<String>,
    pub duration_s: Option<f64>,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub codec: Option<String>,
    pub depth: Option<i64>,
    pub hdr: Option<String>,
    pub audio: Vec<Line>,
    pub subs: Vec<Line>,
    fine: bool,
}

/// The columns [`Media::read`] wants, of a `file_media m` that is joined with [`media_join!`].
macro_rules! media_columns {
    () => {
        "m.whole, m.error, m.duration_s AS media_s, m.width, m.height, m.codec, m.depth, m.hdr, m.audio, m.subs, m.fine_at"
    };
}
macro_rules! media_join {
    () => {
        " LEFT JOIN file_media m ON m.file_id = f.id AND m.size_bytes = f.size_bytes AND m.mtime = f.mtime "
    };
}
pub(super) use {media_columns, media_join};

impl Media {
    pub fn read(row: &SqliteRow) -> Result<Option<Self>, sqlx::Error> {
        let Some(whole) = row.try_get::<Option<String>, _>("whole")? else {
            return Ok(None);
        };
        let lines = |name| -> Result<Vec<Line>, sqlx::Error> {
            let raw: Option<String> = row.try_get(name)?;
            Ok(raw
                .and_then(|raw| serde_json::from_str(&raw).ok())
                .unwrap_or_default())
        };
        Ok(Some(Self {
            whole,
            error: row.try_get("error")?,
            duration_s: row.try_get("media_s")?,
            width: row.try_get("width")?,
            height: row.try_get("height")?,
            codec: row.try_get("codec")?,
            depth: row.try_get("depth")?,
            hdr: row.try_get("hdr")?,
            audio: lines("audio")?,
            subs: lines("subs")?,
            fine: row.try_get::<Option<i64>, _>("fine_at")?.is_some(),
        }))
    }

    /// Badges: what it speaks, what it has to read, and its picture.
    pub fn marks(&self) -> Vec<&'static str> {
        let Some(codec) = self.codec.as_deref() else {
            return Vec::new();
        };
        let mut marks = Vec::new();
        let spoken = languages(&self.audio);
        let japanese = spoken.contains("ja");
        if japanese && spoken.len() > 1 {
            marks.push("dual");
        } else if !japanese && !spoken.is_empty() && self.audio.iter().all(|one| one.lang.is_some())
        {
            marks.push("dub");
        }
        if !self.subs.is_empty() {
            marks.push("softsubs");
        } else if !marks.contains(&"dub") {
            marks.push("hardsubs");
        }
        let (width, height) = (self.width.unwrap_or(0), self.height.unwrap_or(0));
        marks.push(match () {
            () if width >= 3200 || height >= 1800 => "2160p",
            () if width >= 1800 || height >= 1000 => "1080p",
            () if width >= 1200 || height >= 700 => "720p",
            () => "sd",
        });
        match codec {
            "hevc" => marks.push("hevc"),
            "av1" => marks.push("av1"),
            _ => {}
        }
        if self.hdr.is_some() {
            marks.push("hdr");
        }
        if self.depth.is_some_and(|depth| depth >= 10) {
            marks.push("10bit");
        }
        marks
    }

    fn problems(&self, wants: &Wants, expected: Option<f64>) -> Vec<Problem> {
        let mut out = Vec::new();
        let mut add = |kind, detail: Option<String>| out.push(Problem { kind, detail });
        match self.whole.as_str() {
            "broken" => add("broken", self.error.clone()),
            "cut" => add("cut", None),
            "holes" => add("holes", self.error.clone()),
            _ => {}
        }
        if self.codec.is_none() || self.whole == "broken" {
            return out;
        }
        if let Some((length, expected)) = self
            .duration_s
            .zip(expected)
            .filter(|(_, expected)| *expected >= TELLS)
        {
            if length < expected * SHORT {
                add("short", None);
            } else if length > expected * LONG {
                add("long", None);
            }
        }
        let known = |lines: &[Line]| lines.iter().all(|one| one.lang.is_some());
        let has = |lines: &[Line], wanted: &[String]| {
            let there = languages(lines);
            wanted.iter().any(|lang| there.contains(&language(lang)))
        };
        if self.audio.is_empty() {
            add("silent", None);
        } else if !wants.audio.is_empty() && known(&self.audio) && !has(&self.audio, &wants.audio) {
            add("audio", None);
        }
        // A file without a track may have them in its picture. One in the language of the reader needs none.
        let readable = has(&self.subs, &wants.subs) || has(&self.audio, &wants.subs);
        if !wants.subs.is_empty() && !self.subs.is_empty() && known(&self.subs) && !readable {
            add("subs", None);
        }
        out
    }
}

fn languages(lines: &[Line]) -> BTreeSet<String> {
    lines
        .iter()
        .filter_map(|one| one.lang.as_deref())
        .map(language)
        .collect()
}

/// The languages the user picked for the player.
#[derive(Debug, Clone, Default)]
pub(super) struct Wants {
    pub audio: Vec<String>,
    pub subs: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Problem {
    /// `broken`, `cut`, `holes`, `short`, `long`, `silent`, `audio`, `subs`.
    pub kind: &'static str,
    pub detail: Option<String>,
}

/// `HealthFile` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthFile {
    pub series_id: i64,
    pub unit_id: Option<i64>,
    pub kind: Option<String>,
    pub number: Option<f64>,
    pub file: LibraryFile,
    pub problems: Vec<Problem>,
    pub duration_s: Option<f64>,
    pub expected_s: Option<f64>,
    pub audio: Vec<String>,
    pub subs: Vec<String>,
    /// The user said that it is fine.
    pub fine: bool,
}

/// `health_list`.
#[derive(Debug, Clone, Serialize)]
pub struct Health {
    /// Files that were looked at as they are now, of all that can be.
    pub checked: usize,
    pub total: usize,
    /// They are being looked at.
    pub running: bool,
    /// False when this copy of Enten cannot look into videos.
    pub able: bool,
    pub files: Vec<HealthFile>,
}

pub(super) async fn list(
    db: &Db,
    mode: Mode,
    hide18: bool,
    wants: &Wants,
) -> Result<Health, IpcError> {
    let rows = sqlx::query(concat!(
        "SELECT f.id, f.path, f.size_bytes, f.origin, f.series_id, f.unit_id, f.unit_to, u.kind, u.number, u.duration_s, \
                json_extract(f.quality, '$.res') AS res, json_extract(f.quality, '$.group') AS grp, ",
        media_columns!(),
        " FROM files f JOIN series s ON s.id = f.series_id LEFT JOIN units u ON u.id = f.unit_id ",
        media_join!(),
        "WHERE s.mode = ?1 AND f.missing_at IS NULL AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled) \
           AND EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL) \
         ORDER BY f.series_id, u.kind, u.number, f.path",
    ))
    .bind(mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    let mut health = Health {
        checked: 0,
        total: 0,
        running: false,
        able: true,
        files: Vec::new(),
    };
    for row in &rows {
        let path: String = row.try_get("path")?;
        if !is_main(mode, &path) {
            continue;
        }
        health.total += 1;
        let Some(media) = Media::read(row)? else {
            continue;
        };
        health.checked += 1;
        let unit_to: Option<f64> = row.try_get("unit_to")?;
        let expected = row
            .try_get::<Option<i64>, _>("duration_s")?
            .filter(|_| unit_to.is_none())
            .map(|length| length as f64);
        let problems = media.problems(wants, expected);
        let Some(first) = problems.first() else {
            continue;
        };
        health.files.push(HealthFile {
            series_id: row.try_get("series_id")?,
            unit_id: row.try_get("unit_id")?,
            kind: row.try_get("kind")?,
            number: row.try_get("number")?,
            file: LibraryFile {
                id: row.try_get("id")?,
                name: base_of(&path).to_string(),
                path,
                bytes: row.try_get("size_bytes")?,
                missing: false,
                origin: row.try_get("origin")?,
                resolution: row.try_get("res")?,
                group: row.try_get("grp")?,
                unit_to,
                infohash: None,
                marks: media.marks(),
                problem: Some(first.kind),
                still: None,
                added_at: None,
            },
            problems,
            duration_s: media.duration_s,
            expected_s: expected,
            audio: languages(&media.audio).into_iter().collect(),
            subs: languages(&media.subs).into_iter().collect(),
            fine: media.fine,
        });
    }
    Ok(health)
}

/// What a file on the page of a series says of itself. Only what stops it from playing is a problem there.
pub(super) fn told(media: Option<&Media>) -> (Vec<&'static str>, Option<&'static str>) {
    let Some(media) = media else {
        return (Vec::new(), None);
    };
    let problem = match media.whole.as_str() {
        "broken" => Some("broken"),
        "cut" => Some("cut"),
        "holes" => Some("holes"),
        _ => None,
    };
    (media.marks(), problem.filter(|_| !media.fine))
}

/// The badges of each series: what most of its videos are.
pub(super) async fn marks_by_series(
    conn: &mut sqlx::SqliteConnection,
    only: Option<i64>,
) -> Result<HashMap<i64, Vec<&'static str>>, sqlx::Error> {
    // Written twice: `(?1 IS NULL OR f.series_id = ?1)` reads every file to find those of one series.
    macro_rules! marks_sql {
        ($which:literal) => {
            concat!(
                "SELECT f.series_id, ",
                media_columns!(),
                " FROM files f JOIN file_media m ON m.file_id = f.id AND m.size_bytes = f.size_bytes AND m.mtime = f.mtime \
                 WHERE f.missing_at IS NULL AND f.superseded_by IS NULL AND m.codec IS NOT NULL AND ",
                $which,
            )
        };
    }
    let rows = sqlx::query(match only {
        Some(_) => marks_sql!("f.series_id = ?1"),
        None => marks_sql!("f.series_id IS NOT NULL AND ?1 IS NULL"),
    })
    .bind(only)
    .fetch_all(&mut *conn)
    .await?;
    let mut counts: HashMap<i64, (usize, HashMap<&'static str, usize>)> = HashMap::new();
    for row in &rows {
        let Some(media) = Media::read(row)? else {
            continue;
        };
        let (videos, marks) = counts.entry(row.try_get("series_id")?).or_default();
        *videos += 1;
        for mark in media.marks() {
            *marks.entry(mark).or_default() += 1;
        }
    }
    Ok(counts
        .into_iter()
        .map(|(series, (videos, marks))| {
            let most = MARKS
                .into_iter()
                .filter(|mark| marks.get(mark).is_some_and(|&count| count * 2 > videos))
                .collect();
            (series, most)
        })
        .collect())
}

/// In the order they are shown.
const MARKS: [&str; 12] = [
    "2160p", "1080p", "720p", "sd", "hdr", "10bit", "hevc", "av1", "dual", "dub", "softsubs",
    "hardsubs",
];

/// Whole files and what goes with them: a chapter of images has its other pages, a video its subtitles. A file without a
/// series is one of them too.
pub(super) async fn along(
    db: &Db,
    file_ids: &[i64],
) -> Result<Vec<(i64, PathBuf, Option<i64>, i64)>, IpcError> {
    type FileRow = (i64, String, Option<i64>, i64, bool);
    let rows: Vec<FileRow> = sqlx::query_as(
        "WITH picked(id) AS (SELECT value FROM json_each(?1)) \
         SELECT f.id, f.path, f.series_id, f.size_bytes, f.id IN (SELECT id FROM picked) FROM files f \
         WHERE f.missing_at IS NULL AND (f.series_id IN (SELECT series_id FROM files WHERE id IN (SELECT id FROM picked)) \
          OR (f.series_id IS NULL AND EXISTS (SELECT 1 FROM files p WHERE p.id IN (SELECT id FROM picked) AND p.series_id IS NULL)))",
    )
    .bind(json_ids(file_ids))
    .fetch_all(&db.reader)
    .await?;
    let place = |path: &str| {
        let path = Path::new(path);
        let folder = path.parent().map(Path::to_path_buf);
        let stem = path
            .file_stem()
            .map(|stem| stem.to_string_lossy().to_lowercase());
        (folder, stem.unwrap_or_default())
    };
    let picked: Vec<_> = rows
        .iter()
        .filter(|row| row.4)
        .map(|row| (is_page(&row.1), place(&row.1)))
        .collect();
    let others: Vec<_> = rows
        .iter()
        .filter(|row| !row.4 && !is_subtitle(&row.1) && !is_page(&row.1))
        .map(|row| place(&row.1))
        .collect();
    let goes = |row: &FileRow| {
        let (folder, stem) = place(&row.1);
        if row.4 {
            return true;
        }
        if is_page(&row.1) {
            return picked.iter().any(|(page, (at, _))| *page && *at == folder);
        }
        let of = |(at, name): &(Option<PathBuf>, String)| {
            *at == folder
                && stem
                    .strip_prefix(name.as_str())
                    .is_some_and(|rest| rest.is_empty() || rest.starts_with('.'))
        };
        is_subtitle(&row.1)
            && picked.iter().any(|(page, one)| !page && of(one))
            && !others.iter().any(of)
    };
    Ok(rows
        .iter()
        .filter(|row| goes(row))
        .map(|row| (row.0, PathBuf::from(&row.1), row.2, row.3))
        .collect())
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use super::*;
    use crate::db;

    fn line(lang: Option<&str>) -> Line {
        Line {
            lang: lang.map(String::from),
            title: None,
            codec: None,
        }
    }

    fn media(audio: &[Option<&str>], subs: &[Option<&str>]) -> Media {
        Media {
            whole: "ok".into(),
            error: None,
            duration_s: Some(1440.0),
            width: Some(1920),
            height: Some(804),
            codec: Some("hevc".into()),
            depth: Some(10),
            hdr: None,
            audio: audio.iter().copied().map(line).collect(),
            subs: subs.iter().copied().map(line).collect(),
            fine: false,
        }
    }

    #[test]
    fn badges_say_what_it_speaks_and_how_it_looks() {
        let of = |audio: &[Option<&str>], subs: &[Option<&str>]| {
            media(audio, subs).marks()[..2].join(" ")
        };
        assert_eq!(
            of(&[Some("jpn"), Some("eng")], &[Some("eng")]),
            "dual softsubs"
        );
        assert_eq!(
            of(&[Some("ja")], &[]),
            "hardsubs 1080p",
            "a film is not 1080 high"
        );
        assert_eq!(
            of(&[Some("eng")], &[]),
            "dub 1080p",
            "a dub needs no subtitles"
        );
        assert_eq!(
            of(&[None], &[Some("eng")]),
            "softsubs 1080p",
            "nobody knows what it speaks"
        );
        assert_eq!(media(&[Some("ja")], &[]).marks()[2..], ["hevc", "10bit"]);
    }

    #[test]
    fn only_what_is_known_is_a_problem() {
        let wants = Wants {
            audio: vec!["ja".into()],
            subs: vec!["es".into()],
        };
        let kinds = |media: &Media, expected| -> Vec<&str> {
            let found = media.problems(&wants, expected);
            found.into_iter().map(|one| one.kind).collect()
        };
        let good = media(&[Some("jpn")], &[Some("spa")]);
        assert!(kinds(&good, Some(1420.0)).is_empty());
        assert_eq!(kinds(&good, Some(2900.0)), ["short"]);
        assert_eq!(kinds(&good, Some(420.0)), ["long"]);
        assert!(kinds(&good, Some(60.0)).is_empty());
        assert_eq!(
            kinds(&media(&[Some("eng")], &[Some("eng")]), None),
            ["audio", "subs"]
        );
        assert!(
            kinds(&media(&[None], &[None]), None).is_empty(),
            "not known is not missing"
        );
        assert!(
            kinds(&media(&[Some("jpn")], &[]), None).is_empty(),
            "it may have them in its picture"
        );
        assert_eq!(
            kinds(&media(&[Some("spa")], &[Some("eng")]), None),
            ["audio"],
            "it is in the reader's own language"
        );
        assert_eq!(kinds(&media(&[], &[Some("spa")]), None), ["silent"]);
        let cut = Media {
            whole: "cut".into(),
            ..good
        };
        assert_eq!(kinds(&cut, None), ["cut"]);
    }

    #[test]
    fn a_book_is_read_to_its_end() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.cbz");
        let mut book = zip::ZipWriter::new(File::create(&path).unwrap());
        let stored = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored);
        for page in ["1.jpg", "2.jpg"] {
            book.start_file(page, stored).unwrap();
            book.write_all(page.repeat(200).as_bytes()).unwrap();
        }
        book.finish().unwrap();
        assert_eq!(look_at_book(&path).unwrap().whole, Whole::Ok);

        let good = std::fs::read(&path).unwrap();
        let mut bad = good.clone();
        bad[300] ^= 0xff;
        std::fs::write(&path, &bad).unwrap();
        let looked = look_at_book(&path).unwrap();
        assert_eq!(looked.whole, Whole::Holes, "one page does not add up");
        assert!(looked.error.unwrap().starts_with("1.jpg"));

        std::fs::write(&path, &good[..good.len() / 2]).unwrap();
        assert_eq!(look_at_book(&path).unwrap().whole, Whole::Broken);
        assert!(look_at_book(&dir.path().join("none.cbz")).is_none());
        let other = look_at_book(&dir.path().join("a.pdf")).unwrap();
        assert_eq!(other.error.as_deref(), Some(UNREAD));
    }

    #[tokio::test]
    async fn a_file_is_looked_at_once_and_again_when_it_changes() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(Priority::User, |conn| {
            Box::pin(async move {
                sqlx::raw_sql(
                    "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'One', 0, 0); \
                     INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 0, 0); \
                     INSERT INTO units (id, series_id, kind, number, duration_s) VALUES (1, 1, 'episode', 1, 1440), (2, 1, 'episode', 2, 1440); \
                     INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES \
                       (1, 'x/One - 01.mkv', 5, 7, 1, 1, 0), (2, 'x/One - 02.mkv', 5, 7, 1, 2, 0), (3, 'x/One - 01.en.ass', 5, 7, 1, 1, 0);",
                )
                .execute(&mut *conn)
                .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        let ids = |list: &[Due]| -> Vec<i64> { list.iter().map(|one| one.id).collect() };
        let waiting = due(&db, true, false).await.unwrap();
        assert_eq!(ids(&waiting), [2, 1], "not the subtitles");
        let looked = |whole| Looked {
            duration_s: Some(600.0),
            codec: Some("h264".into()),
            audio: vec![line(Some("jpn"))],
            ..only(whole, None)
        };
        keep(&db, &waiting[0], Some(looked(Whole::Ok)))
            .await
            .unwrap();
        keep(&db, &waiting[1], Some(looked(Whole::Cut)))
            .await
            .unwrap();
        assert!(due(&db, true, false).await.unwrap().is_empty());

        let wants = Wants::default();
        let health = list(&db, Mode::Anime, true, &wants).await.unwrap();
        assert_eq!((health.checked, health.total), (2, 2));
        let kinds =
            |one: &HealthFile| -> Vec<&str> { one.problems.iter().map(|p| p.kind).collect() };
        let found: Vec<_> = health
            .files
            .iter()
            .map(|one| (one.file.id, kinds(one)))
            .collect();
        assert_eq!(found, [(1, vec!["cut", "short"]), (2, vec!["short"])]);

        fine(&db, &[1], true).await.unwrap();
        assert!(list(&db, Mode::Anime, true, &wants).await.unwrap().files[0].fine);
        forget(&db, Mode::Anime).await.unwrap();
        assert_eq!(ids(&due(&db, true, false).await.unwrap()), [2, 1]);
        assert_eq!(
            list(&db, Mode::Anime, true, &wants).await.unwrap().checked,
            0
        );

        let going = along(&db, &[1]).await.unwrap();
        let going: Vec<i64> = going.into_iter().map(|one| one.0).collect();
        assert_eq!(going, [1, 3], "its subtitles go with it");

        keep(&db, &waiting[1], Some(looked(Whole::Ok)))
            .await
            .unwrap();
        assert_eq!(videos_of(&db, &[3]).await.unwrap(), [1]);
        assert!(videos_of(&db, &[1, 3]).await.unwrap().is_empty());
        again(&db, &[1]).await.unwrap();
        assert_eq!(ids(&due(&db, true, false).await.unwrap()), [2, 1]);
        let health = list(&db, Mode::Anime, true, &wants).await.unwrap();
        assert_eq!(health.checked, 1, "what was seen of it is still there");

        db.write(Priority::User, |conn| {
            Box::pin(async move {
                sqlx::query("UPDATE files SET series_id = NULL, unit_id = NULL")
                    .execute(&mut *conn)
                    .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        let loose = along(&db, &[1]).await.unwrap();
        let loose: Vec<i64> = loose.into_iter().map(|one| one.0).collect();
        assert_eq!(loose, [1, 3], "a file without a series goes too");
    }
}
