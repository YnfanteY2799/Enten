//! Several files of the same episode, chapter or volume (F40, `docs/reference/library.md` §6.12-5): which one to keep,
//! and the others to the recycle bin. One file of each always stays.

use std::cmp::Reverse;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use serde::Serialize;
use sqlx::Row;

use super::edit::Files;
use super::filing::blocking;
use super::layout::{base_of, is_main, is_page, is_subtitle, strip_ext};
use super::scan::drive_is_there;
use super::sorting::LibraryFile;
use super::volumes::{Within, loose};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids, path_key};
use crate::error::IpcError;
use crate::settings::Mode;

/// `Duplicate` in `ipc.md`: one episode, chapter or volume with more than one file.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Duplicate {
    pub series_id: i64,
    pub unit_id: i64,
    pub kind: String,
    pub number: f64,
    /// The file it proposes to keep.
    pub keep: i64,
    /// The user said that all of them stay.
    pub keep_both: bool,
    /// The best first.
    pub files: Vec<DuplicateFile>,
    /// The volume that has this chapter. Then `keep` is that volume, and is not one of `files`.
    pub within: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DuplicateFile {
    /// With its subtitles in `bytes`. A chapter of images is one, with the path of its folder.
    #[serde(flatten)]
    pub file: LibraryFile,
    /// It is shared now, or was when sharing was paused.
    pub shared: bool,
}

/// `duplicates_clean`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Cleaned {
    pub removed: usize,
    pub freed: i64,
}

/// A row of `files`.
#[derive(Debug, Clone)]
struct Part {
    id: i64,
    path: PathBuf,
    size: i64,
}

/// A whole episode, chapter or volume: a file, or all the pages in one folder.
#[derive(Debug, Clone)]
pub(super) struct Whole {
    pub file: LibraryFile,
    shared: bool,
    resolution: Option<u32>,
    version: i64,
    /// What it cannot be without.
    parts: Vec<Part>,
    /// Its subtitles. They go when it goes.
    along: Vec<Part>,
}

#[derive(Debug, Clone)]
pub(super) struct Held {
    pub series_id: i64,
    pub unit_id: i64,
    kind: String,
    number: f64,
    pub keep_both: bool,
    pub copies: Vec<Whole>,
}

impl Whole {
    /// Without being asked: nobody else uses it, and it is in one of these folders.
    pub fn may_go(&self, roots: &[PathBuf]) -> bool {
        let in_library = |part: &Part| roots.iter().any(|root| part.path.starts_with(root));
        !self.shared && self.file.origin != "import" && self.parts.iter().all(in_library)
    }
}

pub(super) enum Which {
    /// Those with more than one row, in the library of a mode.
    Several {
        mode: Mode,
        hide18: bool,
    },
    Units(Vec<i64>),
}

pub(super) async fn list(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<Duplicate>, IpcError> {
    let mut units = held(db, Which::Several { mode, hide18 }).await?;
    units.retain(|unit| unit.copies.len() > 1);
    let within = match mode {
        Mode::Manga => within(db, hide18).await?,
        Mode::Anime => HashMap::new(),
    };
    if !within.is_empty() {
        units.retain(|unit| !within.contains_key(&unit.unit_id));
        let chapters = within.keys().copied().collect();
        units.extend(held(db, Which::Units(chapters)).await?);
        units.retain(|unit| !unit.copies.is_empty());
        units.sort_by(|a, b| {
            let key = |unit: &Held| (unit.series_id, unit.kind.clone());
            key(a).cmp(&key(b)).then(a.number.total_cmp(&b.number))
        });
    }
    Ok(units
        .into_iter()
        .map(|held| Duplicate {
            keep: match within.get(&held.unit_id) {
                Some(volume) => volume.file,
                None => held.copies[0].file.id,
            },
            within: within.get(&held.unit_id).map(|volume| volume.volume),
            series_id: held.series_id,
            unit_id: held.unit_id,
            kind: held.kind,
            number: held.number,
            keep_both: held.keep_both,
            files: held
                .copies
                .into_iter()
                .map(|copy| DuplicateFile {
                    file: copy.file,
                    shared: copy.shared,
                })
                .collect(),
        })
        .collect())
}

/// The loose chapters of the library that a volume has too.
async fn within(db: &Db, hide18: bool) -> Result<HashMap<i64, Within>, IpcError> {
    let series: Vec<i64> = sqlx::query_scalar(
        "SELECT s.id FROM series s WHERE s.mode = 'manga' AND NOT (?1 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled) \
           AND EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL) \
           AND EXISTS (SELECT 1 FROM units u JOIN files f ON f.unit_id = u.id \
                       WHERE u.series_id = s.id AND u.kind = 'volume' AND f.missing_at IS NULL)",
    )
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    loose(db, &series).await
}

/// *Keep both*, or offer them again.
pub(super) async fn keep(db: &Db, unit_id: i64, keep: bool) -> Result<(), IpcError> {
    let query = if keep {
        sqlx::query("INSERT INTO cleanup_keep (unit_id, created_at) VALUES (?1, ?2) ON CONFLICT (unit_id) DO NOTHING")
            .bind(unit_id)
            .bind(now_ms())
    } else {
        sqlx::query("DELETE FROM cleanup_keep WHERE unit_id = ?1").bind(unit_id)
    };
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Every whole file of the units, the best first.
pub(super) async fn held(db: &Db, which: Which) -> Result<Vec<Held>, IpcError> {
    let (mode, hide18, only) = match which {
        Which::Several { mode, hide18 } => (Some(mode.as_str()), hide18, None),
        Which::Units(ids) => (None, false, Some(json_ids(&ids))),
    };
    let rows = sqlx::query(concat!(
        "SELECT f.id, f.path, f.size_bytes, f.origin, f.unit_id, f.unit_to, u.series_id, u.kind, u.number, s.mode, \
                json_extract(f.quality, '$.res') AS res, json_extract(f.quality, '$.group') AS grp, \
                COALESCE(json_extract(f.quality, '$.version'), 1) AS version, \
                EXISTS (SELECT 1 FROM cleanup_keep k WHERE k.unit_id = u.id) AS keep_both, \
                EXISTS (SELECT 1 FROM torrent_files tf JOIN torrents t ON t.id = tf.torrent_id \
                        WHERE (tf.id = f.torrent_file_id OR tf.id IN (SELECT torrent_file_id FROM shared_files WHERE file_id = f.id)) \
                        AND (t.state = 'seeding' OR (t.state = 'paused' AND t.completed_at IS NOT NULL))) AS shared \
         FROM files f JOIN units u ON u.id = f.unit_id JOIN series s ON s.id = u.series_id \
         WHERE f.missing_at IS NULL AND CASE WHEN ?3 IS NOT NULL THEN f.unit_id IN (SELECT value FROM json_each(?3)) ELSE \
             s.mode = ?1 AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled) \
             AND EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL) \
             AND f.unit_id IN (SELECT unit_id FROM files WHERE unit_id IS NOT NULL AND missing_at IS NULL \
                               GROUP BY unit_id HAVING COUNT(*) > 1) END \
         ORDER BY u.series_id, u.kind, u.number, f.id",
    ))
    .bind(mode)
    .bind(hide18)
    .bind(only)
    .fetch_all(&db.reader)
    .await?;

    let mut units: Vec<Held> = Vec::new();
    let mut subtitles: Vec<Part> = Vec::new();
    let mut folders: HashMap<String, usize> = HashMap::new();
    for row in &rows {
        let unit_id: i64 = row.try_get("unit_id")?;
        let number: f64 = row.try_get("number")?;
        if units.last().is_none_or(|unit| unit.unit_id != unit_id) {
            if let Some(unit) = units.last_mut() {
                give_subtitles(unit, std::mem::take(&mut subtitles));
            }
            folders.clear();
            units.push(Held {
                series_id: row.try_get("series_id")?,
                unit_id,
                kind: row.try_get("kind")?,
                number,
                keep_both: row.try_get("keep_both")?,
                copies: Vec::new(),
            });
        }
        let Some(unit) = units.last_mut() else {
            continue;
        };
        let path: String = row.try_get("path")?;
        let part = Part {
            id: row.try_get("id")?,
            path: PathBuf::from(&path),
            size: row.try_get("size_bytes")?,
        };
        if is_subtitle(&path) {
            subtitles.push(part);
            continue;
        }
        let mode = Mode::from_label(&row.try_get::<String, _>("mode")?);
        let page = mode == Mode::Manga && is_page(&path);
        let unit_to: Option<f64> = row.try_get("unit_to")?;
        // One with several episodes is not a second copy of the first of them.
        if (!page && !is_main(mode, &path)) || unit_to.is_some_and(|to| to > number) {
            continue;
        }
        let shared: bool = row.try_get("shared")?;
        let folder = part.path.parent().filter(|_| page);
        let path = folder.map_or(path.clone(), |folder| folder.to_string_lossy().into_owned());
        if page {
            if let Some(&at) = folders.get(&path_key(&path)) {
                let copy = &mut unit.copies[at];
                copy.file.bytes += part.size;
                copy.shared |= shared;
                copy.parts.push(part);
                continue;
            }
            folders.insert(path_key(&path), unit.copies.len());
        }
        let resolution: Option<String> = row.try_get("res")?;
        unit.copies.push(Whole {
            resolution: resolution.as_deref().and_then(lines),
            version: row.try_get("version")?,
            shared,
            file: LibraryFile {
                id: part.id,
                name: base_of(&path).to_string(),
                path,
                bytes: part.size,
                missing: false,
                origin: row.try_get("origin")?,
                resolution,
                group: row.try_get("grp")?,
                unit_to,
                infohash: None,
                marks: Vec::new(),
                problem: None,
            },
            parts: vec![part],
            along: Vec::new(),
        });
    }
    if let Some(unit) = units.last_mut() {
        give_subtitles(unit, subtitles);
    }
    for unit in &mut units {
        best_first(&mut unit.copies);
    }
    Ok(units)
}

/// "1080p" is 1080.
fn lines(resolution: &str) -> Option<u32> {
    resolution.trim_end_matches(['p', 'i']).parse().ok()
}

/// The highest resolution, then the newer version, then the larger file. One whose name says no resolution cannot be
/// compared by it: it counts as the best one's when it is larger than that, and else as the lowest.
fn best_first(copies: &mut [Whole]) {
    let rank = |copy: &Whole, lines: u32| {
        (
            Reverse(lines),
            Reverse(copy.version),
            Reverse(copy.file.bytes),
            copy.file.id,
        )
    };
    let best = copies
        .iter()
        .filter_map(|copy| Some((copy.resolution?, copy)))
        .min_by_key(|(lines, copy)| rank(copy, *lines))
        .map(|(lines, copy)| (lines, copy.file.bytes));
    copies.sort_by_key(|copy| {
        let lines = copy.resolution.unwrap_or(match best {
            Some((lines, bytes)) if copy.file.bytes > bytes => lines,
            _ => 0,
        });
        rank(copy, lines)
    });
}

/// "E01.mkv" has "E01.ass" and "E01.en.ass" beside it. Two videos with one name share them, and then nobody has them.
fn give_subtitles(unit: &mut Held, subtitles: Vec<Part>) {
    for subtitle in subtitles {
        let name = stem(&subtitle.path);
        let mut owners = unit.copies.iter_mut().filter(|copy| {
            let Some(video) = copy.parts.first().map(|part| &part.path) else {
                return false;
            };
            let same_folder = video.parent() == subtitle.path.parent();
            let rest = name.strip_prefix(&stem(video)).map(str::to_string);
            same_folder && rest.is_some_and(|rest| rest.is_empty() || rest.starts_with('.'))
        });
        if let (Some(owner), None) = (owners.next(), owners.next()) {
            owner.file.bytes += subtitle.size;
            owner.along.push(subtitle);
        }
    }
}

fn stem(path: &Path) -> String {
    strip_ext(base_of(&path.to_string_lossy())).to_lowercase()
}

/// What goes to the bin, and what stays of the same episodes.
#[derive(Debug, Clone)]
pub(super) struct Plan {
    gone: Vec<Whole>,
    /// The other copies of each episode.
    stay: Vec<Vec<Whole>>,
    pub series: Vec<i64>,
}

fn last_copy() -> IpcError {
    IpcError::new("last_copy", "an episode would be left without a file")
}

/// What sending these files to the bin takes. A file that is not known any more has nothing left to send.
pub(super) async fn plan(db: &Db, file_ids: &[i64]) -> Result<Plan, IpcError> {
    if file_ids.is_empty() {
        return Err(IpcError::new("invalid_args", "no file was picked"));
    }
    let known: Vec<(i64, Option<i64>)> = sqlx::query_as(
        "SELECT id, unit_id FROM files WHERE missing_at IS NULL AND id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(file_ids))
    .fetch_all(&db.reader)
    .await?;
    // A file of no episode has no other copy.
    let units: Option<Vec<i64>> = known.iter().map(|(_, unit)| *unit).collect();
    let mut units = held(db, Which::Units(units.ok_or_else(last_copy)?)).await?;
    let picked: HashSet<i64> = known.into_iter().map(|(id, _)| id).collect();
    let mut series: Vec<i64> = units.iter().map(|unit| unit.series_id).collect();
    series.dedup();
    // A volume that has a chapter is another copy of it.
    let within = loose(db, &series).await?;
    let volumes = units.iter().filter_map(|unit| within.get(&unit.unit_id));
    let volumes: Vec<i64> = volumes
        .flat_map(|within| within.all.iter().map(|(unit, _)| *unit))
        .collect();
    let volumes = held(db, Which::Units(volumes)).await?;
    for unit in &mut units {
        let Some(within) = within.get(&unit.unit_id) else {
            continue;
        };
        let has = |copy: &&Whole| {
            within.all.iter().any(|(_, file)| *file == copy.file.id)
                && !copy.parts.iter().any(|part| picked.contains(&part.id))
        };
        let copies = volumes.iter().flat_map(|volume| &volume.copies);
        unit.copies.extend(copies.filter(has).cloned());
    }
    let mut plan = Plan {
        gone: Vec::new(),
        stay: Vec::new(),
        series,
    };
    let mut found = 0;
    for unit in units {
        let (gone, stay): (Vec<_>, Vec<_>) = unit
            .copies
            .into_iter()
            .partition(|copy| copy.parts.iter().any(|part| picked.contains(&part.id)));
        found += gone
            .iter()
            .flat_map(|copy| &copy.parts)
            .filter(|part| picked.contains(&part.id))
            .count();
        plan.gone.extend(gone);
        plan.stay.push(stay);
    }
    // A subtitle, or a file with several episodes.
    if found < picked.len() || plan.stay.iter().any(Vec::is_empty) {
        return Err(last_copy());
    }
    Ok(plan)
}

impl Plan {
    /// Looks at the disk: of each episode, one of the others is really there, as it was when it was last looked at.
    pub async fn check(&self) -> Result<(), IpcError> {
        let plan = self.clone();
        blocking(move || Ok(plan.look())).await?
    }

    fn look(&self) -> Result<(), IpcError> {
        let away = |copy: &Whole| {
            copy.parts
                .iter()
                .any(|part| !part.path.exists() && !drive_is_there(&part.path))
        };
        let offline = || IpcError::new("folder_offline", "a drive cannot be reached");
        if self.gone.iter().any(away) {
            return Err(offline());
        }
        // Two paths can lead to one file, through a link: then there is only one copy.
        let going: HashSet<PathBuf> = self
            .gone
            .iter()
            .flat_map(|copy| &copy.parts)
            .filter_map(|part| std::fs::canonicalize(&part.path).ok())
            .collect();
        let is_there = |part: &Part| {
            std::fs::metadata(&part.path)
                .is_ok_and(|meta| meta.is_file() && meta.len() == part.size as u64)
                && std::fs::canonicalize(&part.path).is_ok_and(|path| !going.contains(&path))
        };
        for stay in &self.stay {
            if stay.iter().any(|copy| copy.parts.iter().all(is_there)) {
                continue;
            }
            return Err(if stay.iter().any(away) {
                offline()
            } else {
                last_copy()
            });
        }
        Ok(())
    }

    /// Every file that goes.
    pub fn ids(&self) -> Vec<i64> {
        self.parts().map(|part| part.id).collect()
    }

    fn parts(&self) -> impl Iterator<Item = &Part> {
        self.gone
            .iter()
            .flat_map(|copy| copy.parts.iter().chain(&copy.along))
    }

    /// The files, and what the disk gets back when all of them go. One that is gone already frees nothing.
    pub fn files(&self) -> (Files, Cleaned) {
        let rows = self.parts().map(|part| (part.id, part.path.clone()));
        let there = self.parts().filter(|part| part.path.exists());
        let cleaned = Cleaned {
            removed: self.gone.len(),
            freed: there.map(|part| part.size).sum(),
        };
        (Files::new(rows.collect()), cleaned)
    }
}

#[cfg(test)]
mod tests {
    use super::super::edit::bin_files;
    use super::super::items::one;
    use super::*;
    use crate::db;

    /// Two folders on the disk, *One* with episodes and *Two* with volumes and chapters.
    struct Rig {
        dir: tempfile::TempDir,
        db: Db,
    }

    impl Rig {
        async fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let db = db::open(&dir.path().join("enten.db")).await.unwrap();
            for folder in ["Anime", "Manga"] {
                std::fs::create_dir_all(dir.path().join(folder)).unwrap();
            }
            let rig = Self { dir, db };
            for sql in [
                "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES \
                 (1, 'anime', 'One', 0, 0), (2, 'manga', 'Two', 0, 0)",
                "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 0, 0), (2, 0, 0)",
                "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2), \
                 (3, 1, 'episode', 3), (11, 2, 'volume', 1), (12, 2, 'chapter', 1), (13, 2, 'chapter', 2)",
            ] {
                rig.run(sql).await;
            }
            rig
        }

        async fn run(&self, sql: &'static str) {
            let query = sqlx::query(sql);
            self.db.execute(Priority::User, query).await.unwrap();
        }

        fn at(&self, path: &str) -> PathBuf {
            self.dir.path().join(path)
        }

        /// A file of `size` bytes, and its row.
        async fn put(&self, id: i64, unit: i64, path: &str, size: usize, quality: &str) {
            let path = self.at(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, vec![b'x'; size]).unwrap();
            let query = sqlx::query(
                "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at, quality) \
                 VALUES (?1, ?2, ?3, 0, (SELECT series_id FROM units WHERE id = ?4), ?4, 0, ?5)",
            )
            .bind(id)
            .bind(path.to_string_lossy().into_owned())
            .bind(size as i64)
            .bind(unit)
            .bind((!quality.is_empty()).then(|| quality.to_string()));
            self.db.execute(Priority::User, query).await.unwrap();
        }

        async fn list(&self, mode: Mode) -> Vec<(i64, bool, Vec<i64>)> {
            let found = list(&self.db, mode, false).await.unwrap();
            found
                .iter()
                .map(|one| {
                    let files: Vec<i64> = one.files.iter().map(|file| file.file.id).collect();
                    assert_eq!(files.first(), Some(&one.keep));
                    (one.unit_id, one.keep_both, files)
                })
                .collect()
        }

        /// As `Library::clean_duplicates`, with a bin that deletes.
        async fn clean(&self, ids: &[i64]) -> Result<Cleaned, IpcError> {
            let plan = plan(&self.db, ids).await?;
            plan.check().await?;
            let (files, cleaned) = plan.files();
            let roots = [self.at("Anime"), self.at("Manga")];
            bin_files(
                &self.db,
                roots.to_vec(),
                plan.series.clone(),
                files,
                |paths| {
                    for path in paths {
                        let gone = if path.is_dir() {
                            std::fs::remove_dir_all(path)
                        } else {
                            std::fs::remove_file(path)
                        };
                        gone.map_err(|e| e.to_string())?;
                    }
                    Ok(())
                },
            )
            .await?;
            Ok(cleaned)
        }

        async fn rows(&self) -> Vec<i64> {
            sqlx::query_scalar("SELECT id FROM files ORDER BY id")
                .fetch_all(&self.db.reader)
                .await
                .unwrap()
        }

        /// Refused, and nothing is touched.
        async fn refuses(&self, ids: &[i64], code: &str) {
            let before = self.rows().await;
            let there = |rig: &Self| {
                let mut found = Vec::new();
                let mut folders = vec![rig.dir.path().to_path_buf()];
                while let Some(folder) = folders.pop() {
                    for entry in std::fs::read_dir(folder).unwrap() {
                        let path = entry.unwrap().path();
                        if path.is_dir() {
                            folders.push(path.clone());
                        }
                        if !path.to_string_lossy().contains("enten.db") {
                            found.push(path);
                        }
                    }
                }
                found.sort();
                found
            };
            let disk = there(self);
            assert_eq!(self.clean(ids).await.unwrap_err().code, code, "{ids:?}");
            assert_eq!(self.rows().await, before);
            assert_eq!(there(self), disk);
        }
    }

    #[tokio::test]
    async fn the_best_file_comes_first() {
        let rig = Rig::new().await;
        // Resolution before size.
        rig.put(1, 1, "Anime/a.mkv", 900, r#"{"res":"720p"}"#).await;
        rig.put(2, 1, "Anime/b.mkv", 500, r#"{"res":"1080p"}"#)
            .await;
        rig.put(3, 1, "Anime/c.mkv", 100, r#"{"res":"2160p"}"#)
            .await;
        // The newer version before size, then size, then the one that was here first.
        rig.put(
            4,
            2,
            "Anime/d.mkv",
            900,
            r#"{"res":"1080p","version":null}"#,
        )
        .await;
        rig.put(5, 2, "Anime/e.mkv", 100, r#"{"res":"1080p","version":2}"#)
            .await;
        rig.put(6, 2, "Anime/f.mkv", 900, r#"{"res":"1080p"}"#)
            .await;
        // Names without a resolution: a large one may be the best there is, a small one is not.
        rig.put(7, 3, "Anime/g.mkv", 500, r#"{"res":"1080p"}"#)
            .await;
        rig.put(8, 3, "Anime/h.mkv", 900, "").await;
        rig.put(9, 3, "Anime/i.mkv", 100, "").await;
        rig.put(10, 3, "Anime/j.mkv", 950, r#"{"res":"720p"}"#)
            .await;
        assert_eq!(
            rig.list(Mode::Anime).await,
            [
                (1, false, vec![3, 2, 1]),
                (2, false, vec![5, 4, 6]),
                (3, false, vec![8, 7, 10, 9]),
            ]
        );
    }

    #[tokio::test]
    async fn only_whole_files_of_the_same_episode_that_are_here() {
        let rig = Rig::new().await;
        // One file with two episodes, and one of them alone.
        rig.put(1, 1, "Anime/E01-E02.mkv", 9, "").await;
        rig.put(2, 1, "Anime/E01.mkv", 9, "").await;
        rig.run("UPDATE files SET unit_to = 2 WHERE id = 1").await;
        // One that is gone, and a video with its subtitles.
        rig.put(3, 2, "Anime/E02.mkv", 9, "").await;
        rig.put(4, 2, "Anime/E02 other.mkv", 9, "").await;
        rig.run("UPDATE files SET missing_at = 1 WHERE id = 4")
            .await;
        rig.put(5, 3, "Anime/E03.mkv", 9, "").await;
        rig.put(6, 3, "Anime/E03.ass", 9, "").await;
        assert!(rig.list(Mode::Anime).await.is_empty());
        for (ids, code) in [
            (&[2][..], "last_copy"),
            (&[1], "last_copy"),
            (&[3], "last_copy"),
            (&[6], "last_copy"),
            (&[], "invalid_args"),
        ] {
            rig.refuses(ids, code).await;
        }

        // A volume is not its chapter, and the modes never mix.
        rig.put(21, 11, "Manga/v01.cbz", 9, "").await;
        rig.put(22, 12, "Manga/c001.cbz", 9, "").await;
        rig.put(23, 12, "Manga/c001 other.cbz", 8, "").await;
        assert_eq!(rig.list(Mode::Manga).await, [(12, false, vec![22, 23])]);
        assert!(rig.list(Mode::Anime).await.is_empty());

        // Out of the library, there is nothing to say about it.
        rig.run("UPDATE library_items SET deleted_at = 1 WHERE series_id = 2")
            .await;
        assert!(rig.list(Mode::Manga).await.is_empty());
    }

    #[tokio::test]
    async fn the_others_go_with_their_subtitles_and_one_stays() {
        let rig = Rig::new().await;
        rig.put(1, 1, "Anime/One/E01 720p.mkv", 50, r#"{"res":"720p"}"#)
            .await;
        rig.put(2, 1, "Anime/One/E01 720p.en.ass", 5, "").await;
        rig.put(3, 1, "Anime/One/E01.mkv", 100, r#"{"res":"1080p"}"#)
            .await;
        rig.put(4, 1, "Anime/One/E01.ass", 6, "").await;
        rig.put(5, 1, "Anime/Old/E01.avi", 40, r#"{"res":"480p"}"#)
            .await;
        rig.put(6, 2, "Anime/One/E02.mkv", 100, "").await;
        let found = list(&rig.db, Mode::Anime, false).await.unwrap();
        let sizes: Vec<i64> = found[0].files.iter().map(|file| file.file.bytes).collect();
        assert_eq!(sizes, [106, 55, 40]);

        rig.refuses(&[1, 3, 5], "last_copy").await;
        // One episode that cannot stops the others too.
        rig.refuses(&[1, 6], "last_copy").await;

        let cleaned = rig.clean(&[1, 5]).await.unwrap();
        assert_eq!((cleaned.removed, cleaned.freed), (2, 95));
        assert_eq!(rig.rows().await, [3, 4, 6]);
        assert!(rig.at("Anime/One/E01.mkv").exists() && rig.at("Anime/One/E01.ass").exists());
        assert!(!rig.at("Anime/Old").exists(), "an empty folder goes too");
        let item = one(&rig.db, 1).await.unwrap().unwrap();
        assert_eq!((item.on_disk, item.bytes), (2, 206));
        assert!(rig.list(Mode::Anime).await.is_empty());
        // Pressed again with an old list.
        rig.refuses(&[3], "last_copy").await;
        assert_eq!(rig.clean(&[1]).await.unwrap().removed, 0);
    }

    #[tokio::test]
    async fn a_copy_that_is_not_what_it_was_does_not_count() {
        let rig = Rig::new().await;
        rig.put(1, 1, "Anime/a.mkv", 50, "").await;
        rig.put(2, 1, "Anime/b.mkv", 100, "").await;
        // Deleted by hand between the list and the press.
        std::fs::remove_file(rig.at("Anime/b.mkv")).unwrap();
        rig.refuses(&[1], "last_copy").await;
        // Cut short.
        std::fs::write(rig.at("Anime/b.mkv"), b"x").unwrap();
        rig.refuses(&[1], "last_copy").await;
        // A folder with its name.
        std::fs::remove_file(rig.at("Anime/b.mkv")).unwrap();
        std::fs::create_dir(rig.at("Anime/b.mkv")).unwrap();
        rig.refuses(&[1], "last_copy").await;
        // The one to go was deleted by hand, and the other is fine: its row goes, and nothing is freed.
        rig.put(3, 1, "Anime/c.mkv", 70, "").await;
        std::fs::remove_file(rig.at("Anime/a.mkv")).unwrap();
        let cleaned = rig.clean(&[1]).await.unwrap();
        assert_eq!((cleaned.removed, cleaned.freed), (1, 0));
        assert_eq!(rig.rows().await, [2, 3]);
    }

    #[tokio::test]
    async fn two_ways_to_one_file_are_one_copy() {
        let rig = Rig::new().await;
        rig.put(1, 1, "Anime/real/a.mkv", 50, "").await;
        let folder = rig.at("Anime");
        let (real, link) = (folder.join("real"), folder.join("link"));
        #[cfg(unix)]
        std::os::unix::fs::symlink(&real, &link).unwrap();
        #[cfg(windows)]
        {
            let made = std::process::Command::new("cmd")
                .args(["/C", "mklink", "/J"])
                .args([&link, &real])
                .output()
                .unwrap();
            assert!(made.status.success());
        }
        rig.run("INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES (2, 'x', 50, 0, 1, 1, 0)")
            .await;
        let query = sqlx::query("UPDATE files SET path = ?1 WHERE id = 2")
            .bind(link.join("a.mkv").to_string_lossy().into_owned());
        rig.db.execute(Priority::User, query).await.unwrap();
        for id in [1, 2] {
            let failed = rig.clean(&[id]).await.unwrap_err();
            assert_eq!(failed.code, "last_copy");
        }
        assert!(real.join("a.mkv").exists());
    }

    #[tokio::test]
    async fn a_chapter_of_images_is_one_file() {
        let rig = Rig::new().await;
        for page in 1..=3 {
            let (one, two) = (
                format!("Manga/Two/A/{page}.jpg"),
                format!("Manga/Two/B/{page}.jpg"),
            );
            rig.put(page, 12, &one, 10, "").await;
            rig.put(page + 10, 12, &two, 20, "").await;
            // Alone, so not a duplicate whatever its pages.
            rig.put(page + 20, 13, &format!("Manga/Two/C/{page}.jpg"), 10, "")
                .await;
        }
        assert_eq!(rig.list(Mode::Manga).await, [(12, false, vec![11, 1])]);
        rig.refuses(&[21], "last_copy").await;
        // A page is missing in the one that would stay.
        std::fs::rename(rig.at("Manga/Two/B/2.jpg"), rig.at("page")).unwrap();
        rig.refuses(&[1], "last_copy").await;
        std::fs::rename(rig.at("page"), rig.at("Manga/Two/B/2.jpg")).unwrap();
        let cleaned = rig.clean(&[1]).await.unwrap();
        assert_eq!((cleaned.removed, cleaned.freed), (1, 30));
        assert!(!rig.at("Manga/Two/A").exists() && rig.at("Manga/Two/B/3.jpg").exists());
    }

    #[tokio::test]
    async fn keep_both_is_remembered_and_shared_files_say_so() {
        let rig = Rig::new().await;
        rig.put(1, 1, "Anime/a.mkv", 50, "").await;
        rig.put(2, 1, "Anime/b.mkv", 100, "").await;
        for sql in [
            "INSERT INTO torrents (id, infohash, name, save_path, state, added_at, completed_at) VALUES (1, 'a', 'a', '', 'seeding', 0, 1)",
            "INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) VALUES (7, 1, 0, 'a.mkv', 50)",
            "UPDATE files SET torrent_file_id = 7 WHERE id = 1",
        ] {
            rig.run(sql).await;
        }
        let shared = async || -> Vec<bool> {
            let found = list(&rig.db, Mode::Anime, false).await.unwrap();
            found[0].files.iter().map(|file| file.shared).collect()
        };
        assert_eq!(shared().await, [false, true]);
        assert_eq!(plan(&rig.db, &[1]).await.unwrap().ids(), [1]);
        rig.run("UPDATE torrents SET state = 'completed'").await;
        assert_eq!(shared().await, [false, false]);
        // A link for the whole series has the other one.
        for sql in [
            "INSERT INTO torrents (id, infohash, name, save_path, state, added_at, completed_at) VALUES (2, 'b', 'b', '', 'seeding', 0, 1)",
            "INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) VALUES (8, 2, 0, 'b.mkv', 100)",
            "INSERT INTO shared_files (torrent_file_id, file_id) VALUES (8, 2)",
        ] {
            rig.run(sql).await;
        }
        assert_eq!(shared().await, [true, false]);

        for on in [true, true, false] {
            keep(&rig.db, 1, on).await.unwrap();
            assert_eq!(rig.list(Mode::Anime).await, [(1, on, vec![2, 1])]);
        }
    }

    #[tokio::test]
    async fn a_drive_that_is_away_loses_nothing() {
        let rig = Rig::new().await;
        rig.put(1, 1, "Anime/a.mkv", 50, "").await;
        rig.put(2, 1, "Anime/b.mkv", 100, "").await;
        std::fs::rename(rig.at("Anime"), rig.at("away")).unwrap();
        let failed = rig.clean(&[1]).await.unwrap_err();
        // On Windows the drive of a test is always there: then the other copy is what is missing.
        assert!(["folder_offline", "last_copy"].contains(&failed.code.as_str()));
        assert_eq!(rig.rows().await, [1, 2]);
        #[cfg(windows)]
        if let Some(letter) = ('E'..='Z').find(|d| !Path::new(&format!("{d}:\\")).exists()) {
            std::fs::rename(rig.at("away"), rig.at("Anime")).unwrap();
            let query = sqlx::query("UPDATE files SET path = ?1 WHERE id = 2")
                .bind(format!("{letter}:\\b.mkv"));
            rig.db.execute(Priority::User, query).await.unwrap();
            for id in [1, 2] {
                rig.refuses(&[id], "folder_offline").await;
            }
        }
    }
}
