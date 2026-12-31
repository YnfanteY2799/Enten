//! Files that are not where they were (F60, `docs/reference/library.md` §6.12-6): which episodes, chapters and volumes
//! are gone with them, and how each can come back.

use std::collections::hash_map::Entry;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use serde::Serialize;
use sqlx::Row;

use super::filing::{blocking, count_files, units_of};
use super::layout::{base_of, is_main, is_page, is_subtitle};
use super::scan::drive_is_there;
use super::sorting::LibraryFile;
use crate::db::{Db, Priority, json_ids, path_key};
use crate::engine::{TorrentEngine, Wanted};
use crate::error::IpcError;
use crate::settings::Mode;

/// `LostFile` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LostFile {
    pub series_id: i64,
    /// `None` for a file that is no episode, chapter or volume: an opening, for example.
    pub unit_id: Option<i64>,
    pub kind: Option<String>,
    pub number: Option<f64>,
    /// A chapter of images is one, with the path of its folder.
    pub file: LibraryFile,
    pub from: Source,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    /// The download that brought it can bring it again.
    Torrent,
    /// Another release has to be found.
    Search,
}

/// `lost_restore`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Restored {
    pub started: usize,
    pub search: Vec<i64>,
}

/// A torrent, and the place of a file in it.
type InTorrent = (i64, u32);

/// A lost file with every row of `files` it is made of: its pages, and its subtitles.
#[derive(Debug, Clone)]
pub(super) struct Lost {
    pub shown: LostFile,
    pub rows: Vec<i64>,
    /// Empty when no torrent can bring it.
    torrent: Vec<InTorrent>,
    paths: Vec<PathBuf>,
}

/// What is here of a series: these numbers, in this folder.
struct Here {
    from: f64,
    to: f64,
    folder: String,
    page: bool,
}

/// Every lost file of the library, by series and number. `mode`: only of that one.
pub(super) async fn list(
    db: &Db,
    engine: &TorrentEngine,
    roots: &[PathBuf],
    mode: Option<Mode>,
    hide18: bool,
) -> Result<Vec<Lost>, IpcError> {
    // A row without a size is a file that is being filed right now. One that a newer file replaced is not missed.
    let rows = sqlx::query(
        "SELECT f.id, f.path, f.size_bytes, f.origin, f.unit_id, f.unit_to, f.series_id, f.torrent_id, u.kind, u.number, s.mode, \
                json_extract(f.quality, '$.res') AS res, json_extract(f.quality, '$.group') AS grp, tf.index_in_torrent, \
                COALESCE(tf.selected, 0) AS selected \
         FROM files f JOIN series s ON s.id = f.series_id LEFT JOIN units u ON u.id = f.unit_id \
         LEFT JOIN torrent_files tf ON tf.id = f.torrent_file_id AND tf.torrent_id = f.torrent_id \
         WHERE f.missing_at IS NOT NULL AND f.superseded_by IS NULL AND f.size_bytes > 0 AND (?1 IS NULL OR s.mode = ?1) \
           AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled) \
           AND EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL) \
         ORDER BY f.series_id, u.kind, u.number, f.path",
    )
    .bind(mode.map(Mode::as_str))
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    if rows.is_empty() {
        return Ok(Vec::new());
    }

    let mut torrents: HashMap<i64, Option<Known>> = HashMap::new();
    let mut coming: HashSet<i64> = HashSet::new();
    let mut lost: Vec<Lost> = Vec::new();
    let mut chapters: HashMap<(i64, String), usize> = HashMap::new();
    let mut subtitles: Vec<(Option<i64>, i64, Option<InTorrent>)> = Vec::new();
    for row in &rows {
        let id: i64 = row.try_get("id")?;
        let path: String = row.try_get("path")?;
        let series_id: i64 = row.try_get("series_id")?;
        let unit_id: Option<i64> = row.try_get("unit_id")?;
        let mode = Mode::from_label(&row.try_get::<String, _>("mode")?);
        let mut brought = None;
        if let Some(torrent) = row.try_get::<Option<i64>, _>("torrent_id")? {
            if let Entry::Vacant(new) = torrents.entry(torrent) {
                new.insert(known(db, engine, torrent).await?);
            }
            let index: Option<u32> = row.try_get("index_in_torrent")?;
            if let (Some(Some(known)), Some(index)) = (torrents.get(&torrent), index) {
                // It is on its way back.
                if known.fetching && row.try_get("selected")? {
                    coming.extend(unit_id);
                    continue;
                }
                brought = known.can_bring.then_some((torrent, index));
            }
        }
        if is_subtitle(&path) {
            subtitles.push((unit_id, id, brought));
            continue;
        }
        let page = mode == Mode::Manga && is_page(&path);
        if !page && !is_main(mode, &path) {
            continue;
        }
        let bytes: i64 = row.try_get("size_bytes")?;
        let folder = Path::new(&path).parent().filter(|_| page);
        let shown = folder.map_or(path.clone(), |folder| folder.to_string_lossy().into_owned());
        if page {
            let key = (unit_id.unwrap_or_default(), path_key(&shown));
            if let Some(&at) = chapters.get(&key) {
                let chapter = &mut lost[at];
                chapter.shown.file.bytes += bytes;
                chapter.rows.push(id);
                chapter.paths.push(PathBuf::from(path));
                match brought {
                    Some(brought) => chapter.torrent.push(brought),
                    // One page that cannot come back: then another release is better than half a chapter.
                    None => chapter.shown.from = Source::Search,
                }
                continue;
            }
            chapters.insert(key, lost.len());
        }
        lost.push(Lost {
            shown: LostFile {
                series_id,
                unit_id,
                kind: row.try_get("kind")?,
                number: row.try_get("number")?,
                from: match brought {
                    Some(_) => Source::Torrent,
                    None => Source::Search,
                },
                file: LibraryFile {
                    id,
                    name: base_of(&shown).to_string(),
                    path: shown,
                    bytes,
                    missing: true,
                    origin: row.try_get("origin")?,
                    resolution: row.try_get("res")?,
                    group: row.try_get("grp")?,
                    unit_to: row.try_get("unit_to")?,
                    infohash: None,
                    marks: Vec::new(),
                    problem: None,
                    still: None,
                    added_at: None,
                },
            },
            rows: vec![id],
            torrent: brought.into_iter().collect(),
            paths: vec![PathBuf::from(path)],
        });
    }
    for (unit, id, brought) in subtitles {
        let owner = lost
            .iter_mut()
            .find(|one| unit.is_some() && one.shown.unit_id == unit);
        if let Some(owner) = owner {
            owner.rows.push(id);
            owner.torrent.extend(brought);
        }
    }
    let here = here(db, &lost).await?;
    // Neither is another lost file of an episode that is on its way.
    lost.retain(|one| {
        !is_here(one, &here) && one.shown.unit_id.is_none_or(|unit| !coming.contains(&unit))
    });
    let roots = roots.to_vec();
    let gone = blocking(move || Ok(really_gone(lost, &roots))).await?;
    Ok(one_each(gone))
}

/// What the engine says of the torrent of a file.
struct Known {
    /// It downloads, or waits to.
    fetching: bool,
    can_bring: bool,
}

async fn known(db: &Db, engine: &TorrentEngine, id: i64) -> Result<Option<Known>, IpcError> {
    let Some((torrent, magnet)) = engine.torrent(db, id).await? else {
        return Ok(None);
    };
    Ok(Some(Known {
        fetching: engine.is_fetching(&torrent),
        can_bring: engine.can_readd(&torrent.infohash, magnet),
    }))
}

/// The episodes, chapters and volumes that are here, of the series that lost some.
async fn here(db: &Db, lost: &[Lost]) -> Result<HashMap<(i64, String), Vec<Here>>, IpcError> {
    let series: HashSet<i64> = lost.iter().map(|one| one.shown.series_id).collect();
    let rows: Vec<(i64, String, f64, Option<f64>, String)> = sqlx::query_as(
        "SELECT u.series_id, u.kind, u.number, f.unit_to, f.path FROM files f JOIN units u ON u.id = f.unit_id \
         WHERE f.missing_at IS NULL AND f.superseded_by IS NULL AND u.series_id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(&series.into_iter().collect::<Vec<_>>()))
    .fetch_all(&db.reader)
    .await?;
    let mut here: HashMap<(i64, String), Vec<Here>> = HashMap::new();
    for (series_id, kind, from, to, path) in rows {
        if is_subtitle(&path) {
            continue;
        }
        let folder = Path::new(&path).parent().unwrap_or(Path::new(""));
        here.entry((series_id, kind)).or_default().push(Here {
            from,
            to: to.unwrap_or(from).max(from),
            folder: path_key(&folder.to_string_lossy()),
            page: is_page(&path),
        });
    }
    Ok(here)
}

/// True when other files have all of it. The pages left in the folder of a chapter do not: some of it is gone.
fn is_here(lost: &Lost, here: &HashMap<(i64, String), Vec<Here>>) -> bool {
    let (Some(kind), Some(first)) = (&lost.shown.kind, lost.shown.number) else {
        return false;
    };
    let Some(here) = here.get(&(lost.shown.series_id, kind.clone())) else {
        return false;
    };
    let folder = path_key(&lost.shown.file.path);
    let last = lost.shown.file.unit_to.unwrap_or(first).max(first);
    let mut number = first;
    loop {
        let has = |one: &Here| {
            one.from <= number && number <= one.to && !(one.page && one.folder == folder)
        };
        if !here.iter().any(has) {
            return false;
        }
        number = number.floor() + 1.0;
        if number > last {
            return true;
        }
    }
}

/// Without what is there again, and what is on a drive or in a folder that cannot be reached now.
fn really_gone(lost: Vec<Lost>, roots: &[PathBuf]) -> Vec<Lost> {
    let roots: Vec<(&PathBuf, bool)> = roots.iter().map(|root| (root, root.is_dir())).collect();
    let gone = |path: &PathBuf| {
        let reachable = match roots.iter().find(|(root, _)| path.starts_with(root)) {
            Some((_, there)) => *there,
            None => drive_is_there(path),
        };
        reachable && !path.exists()
    };
    lost.into_iter()
        .filter(|one| one.paths.iter().any(gone))
        .collect()
}

/// An episode that was here in two files is lost once: with the file its torrent can bring, else the larger one.
/// *I deleted them* is about both.
fn one_each(lost: Vec<Lost>) -> Vec<Lost> {
    let mut out: Vec<Lost> = Vec::new();
    let mut units: HashMap<(i64, Option<u64>), usize> = HashMap::new();
    for mut one in lost {
        let Some(unit) = one.shown.unit_id else {
            out.push(one);
            continue;
        };
        let to = one.shown.file.unit_to.map(f64::to_bits);
        let Some(&at) = units.get(&(unit, to)) else {
            units.insert((unit, to), out.len());
            out.push(one);
            continue;
        };
        let rank = |one: &Lost| (one.shown.from == Source::Torrent, one.shown.file.bytes);
        let known = &mut out[at];
        if rank(&one) > rank(known) {
            std::mem::swap(known, &mut one);
        }
        known.rows.extend(one.rows);
    }
    out
}

/// *Get it back*: starts the torrents that can bring some of these, and names the units to look for elsewhere.
/// `lost` are the ones that were asked for.
pub(super) async fn restore(
    app: Option<&tauri::AppHandle>,
    db: &Db,
    engine: &TorrentEngine,
    max_active: u32,
    lost: &[Lost],
) -> Result<Restored, IpcError> {
    let mut restored = Restored::default();
    let mut wanted: Vec<Wanted> = Vec::new();
    for one in lost {
        if one.shown.from == Source::Search {
            for unit in units_of(db, one.shown.file.id).await? {
                if !restored.search.contains(&unit) {
                    restored.search.push(unit);
                }
            }
            continue;
        }
        for &(torrent_id, index) in &one.torrent {
            match wanted
                .iter_mut()
                .find(|wanted| wanted.torrent_id == torrent_id)
            {
                Some(wanted) if wanted.files.contains(&index) => {}
                Some(wanted) => wanted.files.push(index),
                None => wanted.push(Wanted {
                    torrent_id,
                    files: vec![index],
                }),
            }
        }
    }
    if wanted.is_empty() {
        return Ok(restored);
    }
    let started = engine.fetch_again(app, db, max_active, wanted).await?;
    restored.started = lost
        .iter()
        .filter(|one| one.shown.from == Source::Torrent)
        .filter(|one| one.torrent.iter().all(|(id, _)| started.contains(id)))
        .count();
    Ok(restored)
}

/// *I deleted them*. Only the rows go, and only of files that are still gone.
pub(super) async fn forget(db: &Db, lost: &[Lost]) -> Result<(), IpcError> {
    let rows: Vec<i64> = lost.iter().flat_map(|one| one.rows.clone()).collect();
    let mut series: Vec<i64> = lost.iter().map(|one| one.shown.series_id).collect();
    series.dedup();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM files WHERE missing_at IS NOT NULL AND id IN (SELECT value FROM json_each(?1))")
                .bind(json_ids(&rows))
                .execute(&mut *conn)
                .await?;
            for id in series {
                count_files(conn, id).await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    struct Rig {
        dir: tempfile::TempDir,
        db: Db,
        engine: TorrentEngine,
    }

    /// A file by id: its unit, its path, and the torrent file that brought it.
    type Seed<'a> = (i64, Option<i64>, &'a str, Option<i64>);

    impl Rig {
        /// Torrent 1 brought episodes 1 to 3 and can be added again. Torrent 2 has no magnet and no file.
        async fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let db = db::open(&dir.path().join("enten.db")).await.unwrap();
            for folder in ["Anime", "Manga"] {
                std::fs::create_dir_all(dir.path().join(folder)).unwrap();
            }
            let engine = TorrentEngine::quiet(dir.path().to_path_buf());
            let rig = Self { dir, db, engine };
            for sql in [
                "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES \
                 (1, 'anime', 'One', 0, 0), (2, 'manga', 'Two', 0, 0), (3, 'anime', 'Removed', 0, 0)",
                "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 0, 0), (2, 0, 0)",
                "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2), \
                 (3, 1, 'episode', 3), (11, 2, 'chapter', 1), (31, 3, 'episode', 1)",
                "INSERT INTO torrents (id, infohash, name, magnet, save_path, state, added_at, completed_at, mode) VALUES \
                 (1, 'aa', 'Pack', 'magnet:?xt=urn:btih:aa', 'x', 'completed', 0, 1, 'anime'), \
                 (2, 'bb', 'Other', NULL, 'x', 'completed', 0, 1, 'anime')",
                "INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes, selected) VALUES \
                 (1, 1, 0, '1.mkv', 10, 1), (2, 1, 1, '2.mkv', 10, 1), (3, 1, 2, '3.mkv', 10, 1), (4, 2, 0, '4.mkv', 10, 1)",
            ] {
                rig.run(sql).await;
            }
            rig
        }

        async fn run(&self, sql: &'static str) {
            self.db
                .execute(Priority::User, sqlx::query(sql))
                .await
                .unwrap();
        }

        /// Rows of lost files. Nothing is on the disk.
        async fn lost(&self, files: &[Seed<'_>]) {
            for (id, unit, path, torrent_file) in files {
                let query = sqlx::query(
                    "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, torrent_file_id, torrent_id, seen_at, \
                                        missing_at) \
                     VALUES (?1, ?2, 10, 0, CASE WHEN ?2 LIKE '%Manga%' THEN 2 ELSE 1 END, ?3, ?4, \
                             (SELECT torrent_id FROM torrent_files WHERE id = ?4), 0, 1)",
                )
                .bind(id)
                .bind(self.at(path).to_string_lossy().into_owned())
                .bind(unit)
                .bind(torrent_file);
                self.db.execute(Priority::User, query).await.unwrap();
            }
        }

        fn at(&self, path: &str) -> PathBuf {
            self.dir.path().components().collect::<PathBuf>().join(path)
        }

        async fn all(&self, mode: Option<Mode>) -> Vec<Lost> {
            let roots = [self.at("Anime"), self.at("Manga")];
            list(&self.db, &self.engine, &roots, mode, false)
                .await
                .unwrap()
        }

        async fn ids(&self) -> Vec<(i64, Source)> {
            let all = self.all(None).await;
            all.iter()
                .map(|one| (one.shown.file.id, one.shown.from))
                .collect()
        }
    }

    use Source::{Search, Torrent};

    #[tokio::test]
    async fn lists_what_is_gone_and_how_it_comes_back() {
        let rig = Rig::new().await;
        rig.lost(&[
            (1, Some(1), "Anime/1.mkv", Some(1)),
            (2, Some(2), "Anime/2.mkv", Some(4)),
            (3, Some(3), "Anime/3.mkv", None),
            (4, None, "Anime/NCOP.mkv", Some(3)),
            (5, None, "Anime/info.nfo", None),
        ])
        .await;
        assert_eq!(
            rig.ids().await,
            [(4, Torrent), (1, Torrent), (2, Search), (3, Search)]
        );
        // Of the other mode, taken out of the library, being filed now, and replaced by a better one.
        assert!(rig.all(Some(Mode::Manga)).await.is_empty());
        rig.run("UPDATE files SET size_bytes = 0 WHERE id = 1")
            .await;
        rig.run("UPDATE files SET superseded_by = 3 WHERE id = 2")
            .await;
        assert_eq!(rig.ids().await, [(4, Torrent), (3, Search)]);
        rig.run("UPDATE library_items SET deleted_at = 1").await;
        assert!(rig.ids().await.is_empty());
    }

    #[tokio::test]
    async fn another_file_of_the_same_episode_means_nothing_is_lost() {
        let rig = Rig::new().await;
        rig.lost(&[
            (1, Some(1), "Anime/1-2.mkv", None),
            (2, Some(1), "Anime/1.mkv", None),
            (3, Some(2), "Anime/2.mkv", None),
            (4, Some(2), "Anime/2.ass", None),
        ])
        .await;
        rig.run("UPDATE files SET unit_to = 2 WHERE id = 1").await;
        assert_eq!(rig.ids().await.len(), 3);
        // One of the two episodes is here, and then both, in two files.
        rig.run("UPDATE files SET missing_at = NULL WHERE id = 2")
            .await;
        assert_eq!(rig.ids().await, [(1, Search), (3, Search)]);
        rig.run("UPDATE files SET missing_at = NULL WHERE id = 3")
            .await;
        assert!(rig.ids().await.is_empty(), "a subtitle alone is not listed");
        // Subtitles that stayed are no episode.
        rig.run(
            "UPDATE files SET missing_at = CASE id WHEN 4 THEN NULL ELSE 1 END WHERE id IN (3, 4)",
        )
        .await;
        assert_eq!(rig.ids().await, [(1, Search), (3, Search)]);
    }

    #[tokio::test]
    async fn an_episode_that_had_two_files_is_lost_once() {
        let rig = Rig::new().await;
        rig.lost(&[
            (1, Some(1), "Anime/1 a.mkv", None),
            (2, Some(1), "Anime/1 b.mkv", Some(1)),
            (3, Some(1), "Anime/1 c.mkv", None),
        ])
        .await;
        rig.run("UPDATE files SET size_bytes = 99 WHERE id = 3")
            .await;
        assert_eq!(rig.ids().await, [(2, Torrent)]);
        forget(&rig.db, &rig.all(None).await).await.unwrap();
        assert!(rig.ids().await.is_empty());
    }

    #[tokio::test]
    async fn a_drive_that_is_away_has_lost_nothing_and_a_file_that_is_back_is_not_lost() {
        let rig = Rig::new().await;
        rig.lost(&[(1, Some(1), "Anime/1.mkv", None)]).await;
        std::fs::write(rig.at("Anime/1.mkv"), b"back").unwrap();
        assert!(rig.ids().await.is_empty());
        std::fs::remove_file(rig.at("Anime/1.mkv")).unwrap();
        assert_eq!(rig.ids().await.len(), 1);
        std::fs::remove_dir(rig.at("Anime")).unwrap();
        assert!(rig.ids().await.is_empty());
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn an_import_on_a_drive_that_is_not_plugged_in_is_not_lost() {
        let rig = Rig::new().await;
        let free = ('D'..='Z').rev().find(|letter| {
            let root = format!("{letter}:\\");
            !Path::new(&root).exists()
        });
        let path = format!("{}:\\qb\\1.mkv", free.unwrap());
        rig.lost(&[(1, Some(1), &path, Some(1))]).await;
        assert!(rig.ids().await.is_empty());
    }

    #[tokio::test]
    async fn a_chapter_of_images_is_one_and_needs_all_of_its_pages() {
        let rig = Rig::new().await;
        rig.lost(&[
            (1, Some(11), "Manga/Two/c1/1.jpg", Some(1)),
            (2, Some(11), "Manga/Two/c1/2.jpg", Some(2)),
            (3, Some(11), "Manga/Two/c1/3.jpg", Some(3)),
        ])
        .await;
        let all = rig.all(Some(Mode::Manga)).await;
        assert_eq!(all.len(), 1);
        assert_eq!((all[0].rows.len(), all[0].shown.file.bytes), (3, 30));
        assert_eq!(all[0].shown.file.name, "c1");
        // The pages that stayed are not the chapter.
        rig.run("UPDATE files SET missing_at = NULL WHERE id = 1")
            .await;
        assert_eq!(rig.ids().await, [(2, Torrent)]);
        // One of them can only be found elsewhere, so the whole chapter is.
        rig.run("UPDATE files SET torrent_file_id = NULL, torrent_id = NULL WHERE id = 3")
            .await;
        assert_eq!(rig.ids().await, [(2, Search)]);
    }

    #[tokio::test]
    async fn gets_back_from_the_torrent_and_names_the_rest() {
        let rig = Rig::new().await;
        rig.lost(&[
            (1, Some(1), "Anime/1.mkv", Some(1)),
            (2, Some(2), "Anime/2-3.mkv", None),
            (3, Some(1), "Anime/1 old.mkv", None),
        ])
        .await;
        rig.run("UPDATE files SET unit_to = 3 WHERE id = 2").await;
        rig.run("UPDATE files SET size_bytes = 9 WHERE id = 3")
            .await;
        let lost = rig.all(None).await;
        let restored = restore(None, &rig.db, &rig.engine, 3, &lost).await.unwrap();
        assert_eq!(
            restored,
            Restored {
                started: 1,
                search: vec![2, 3]
            }
        );
        // It is on its way, so it is off the list, until the download is taken away.
        assert_eq!(rig.ids().await, [(2, Search)]);
        rig.engine.remove(None, &rig.db, 3, 1, false).await.unwrap();
        assert_eq!(rig.ids().await, [(1, Search), (2, Search)]);
    }

    #[tokio::test]
    async fn forgetting_takes_only_the_rows_of_what_is_gone() {
        let rig = Rig::new().await;
        rig.lost(&[
            (1, Some(1), "Anime/1.mkv", Some(1)),
            (2, Some(1), "Anime/1.ass", None),
            (3, Some(2), "Anime/2.mkv", Some(2)),
        ])
        .await;
        let mut lost = rig.all(None).await;
        lost.retain(|one| one.shown.file.id == 1);
        forget(&rig.db, &lost).await.unwrap();
        assert_eq!(rig.ids().await, [(3, Torrent)]);
        let rows: Vec<i64> = sqlx::query_scalar("SELECT id FROM files")
            .fetch_all(&rig.db.reader)
            .await
            .unwrap();
        assert_eq!(rows, [3]);
        // Back between the list and the press.
        let lost = rig.all(None).await;
        rig.run("UPDATE files SET missing_at = NULL WHERE id = 3")
            .await;
        forget(&rig.db, &lost).await.unwrap();
        let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM files")
            .fetch_one(&rig.db.reader)
            .await
            .unwrap();
        assert_eq!(left, 1);
    }
}
