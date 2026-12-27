//! More than one folder for each mode (`docs/reference/library.md` §6.13-3): what is in them, adding one and taking one
//! away.
//!
//! A folder that is taken away keeps its rows in `app_state`, under `folder:<mode>:<path>`. When the folder is in the
//! library again they come back as they were, with the series and episodes the user picked.

use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::{Component, Path, PathBuf};

use serde::Serialize;
use sqlx::SqliteConnection;

use super::edit::take_out;
use super::filing::{blocking, count_files};
use super::layout::is_page;
use super::scan::{Root, inside, is_there};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids, path_key};
use crate::engine::disk;
use crate::error::IpcError;
use crate::settings::Mode;

/// Beside the main one, for each mode.
pub(super) const MOST: usize = 8;

/// `library_folders`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryFolder {
    pub mode: Mode,
    pub path: String,
    /// New series are filed here.
    pub main: bool,
    /// False while its drive is away.
    pub online: bool,
    /// A chapter made of images counts as one.
    pub files: usize,
    /// The series that have files here.
    pub series: usize,
    pub bytes: i64,
    pub free_bytes: Option<u64>,
}

/// The folders of a mode, the main one first.
pub(super) async fn list(
    db: &Db,
    roots: &[Root],
    mode: Mode,
) -> Result<Vec<LibraryFolder>, IpcError> {
    let rows: Vec<(String, i64, Option<i64>)> =
        sqlx::query_as("SELECT path, size_bytes, series_id FROM files WHERE missing_at IS NULL")
            .fetch_all(&db.reader)
            .await?;
    let roots: Vec<Root> = roots
        .iter()
        .filter(|root| root.mode == mode)
        .cloned()
        .collect();
    blocking(move || Ok(count(&roots, &rows))).await
}

fn count(roots: &[Root], rows: &[(String, i64, Option<i64>)]) -> Vec<LibraryFolder> {
    #[derive(Default)]
    struct In {
        files: usize,
        pages: HashSet<String>,
        series: HashSet<i64>,
        bytes: i64,
    }
    let mut found: Vec<In> = roots.iter().map(|_| In::default()).collect();
    for (path, bytes, series) in rows {
        let key = path_key(path);
        let holder = (0..roots.len())
            .filter(|&at| roots[at].holds(&key))
            .max_by_key(|&at| roots[at].path.components().count());
        let Some(at) = holder else { continue };
        let one = &mut found[at];
        match Path::new(path).parent().filter(|_| is_page(path)) {
            Some(chapter) => {
                one.pages.insert(path_key(&chapter.to_string_lossy()));
            }
            None => one.files += 1,
        }
        one.series.extend(series);
        one.bytes += bytes;
    }
    let mut folders = Vec::with_capacity(roots.len());
    for (at, (root, one)) in roots.iter().zip(found).enumerate() {
        let files = one.files + one.pages.len();
        let online = is_there(&root.path, files > 0);
        // The main folder is only made when something is filed.
        let nearest = root.path.ancestors().find(|folder| folder.is_dir());
        folders.push(LibraryFolder {
            mode: root.mode,
            path: root.path.to_string_lossy().into_owned(),
            main: at == 0,
            online,
            files,
            series: one.series.len(),
            bytes: one.bytes,
            free_bytes: nearest
                .filter(|_| online)
                .and_then(|folder| disk::free_space(folder).ok()),
        });
    }
    folders
}

/// Where the next episodes of a series go when that is not the main folder: beside the ones Enten filed. The main one
/// while that drive is away.
pub(super) async fn home(
    db: &Db,
    roots: &[Root],
    mode: Mode,
    series_id: i64,
) -> Result<Option<PathBuf>, IpcError> {
    let roots: Vec<&Root> = roots.iter().filter(|root| root.mode == mode).collect();
    if roots.len() < 2 {
        return Ok(None);
    }
    let paths: Vec<String> = sqlx::query_scalar(
        "SELECT path FROM files WHERE series_id = ?1 AND origin = 'download' AND missing_at IS NULL",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    let mut filed: HashMap<usize, usize> = HashMap::new();
    for path in paths {
        let key = path_key(&path);
        if let Some(at) = roots.iter().position(|root| root.holds(&key)) {
            *filed.entry(at).or_default() += 1;
        }
    }
    // With as many in two of them, the first one: the main one is before the others.
    let most = filed
        .into_iter()
        .max_by_key(|&(at, files)| (files, std::cmp::Reverse(at)))
        .filter(|&(at, _)| at > 0)
        .map(|(at, _)| roots[at].path.clone());
    Ok(most.filter(|folder| folder.is_dir()))
}

/// The folder as it is written down, when it can join the others. `ours`: folders of Enten and of the system. `aside`: it
/// was in the library before, so it can come back while its drive is away.
pub(super) fn check(
    path: &str,
    roots: &[Root],
    ours: &[PathBuf],
    aside: bool,
) -> Result<PathBuf, IpcError> {
    let refused = |why: &str| IpcError::new("folder_refused", why);
    let path: PathBuf = Path::new(path.trim()).components().collect();
    let up = path
        .components()
        .any(|part| matches!(part, Component::ParentDir));
    if !path.is_absolute() || up {
        return Err(refused("that is not the whole path of a folder"));
    }
    if !path.is_dir() && !aside {
        return Err(IpcError::new(
            "folder_offline",
            "that folder cannot be reached",
        ));
    }
    if ours.iter().any(|own| overlap(own, &path)) {
        return Err(refused("that folder is not for videos or manga"));
    }
    if roots.iter().any(|root| overlap(&root.path, &path)) {
        return Err(IpcError::new(
            "folder_overlaps",
            "that folder is in the library already, or holds one that is",
        ));
    }
    Ok(path)
}

/// True for the same folder, and when one is inside the other. Also through a link.
fn overlap(a: &Path, b: &Path) -> bool {
    let touch = |a: &Path, b: &Path| {
        let (a, b) = (
            path_key(&a.to_string_lossy()),
            path_key(&b.to_string_lossy()),
        );
        a == b || inside(&a, &b) || inside(&b, &a)
    };
    let real = |path: &Path| std::fs::canonicalize(path).ok();
    touch(a, b) || matches!((real(a), real(b)), (Some(a), Some(b)) if touch(&a, &b))
}

/// Folders that are never the library's, whatever the user picks.
pub(super) fn not_for_media(app_data: &Path) -> Vec<PathBuf> {
    let mut ours = vec![app_data.to_path_buf()];
    if cfg!(windows) {
        ours.extend(std::env::var_os("SystemRoot").map(PathBuf::from));
    } else {
        ours.extend(["/System", "/usr", "/etc", "/bin"].map(PathBuf::from));
    }
    ours
}

fn state_key(mode: Mode, folder: &Path) -> String {
    let path = path_key(&folder.to_string_lossy());
    format!("folder:{}:{path}", mode.as_str())
}

/// The rows of the files in a folder, also of the ones that are missing. Not those another folder of the library has.
pub(super) async fn files_in(
    db: &Db,
    folder: &Root,
    others: &[Root],
) -> Result<Vec<i64>, IpcError> {
    let rows: Vec<(i64, String)> = sqlx::query_as("SELECT id, path FROM files")
        .fetch_all(&db.reader)
        .await?;
    Ok(rows
        .into_iter()
        .filter(|(_, path)| {
            let key = path_key(path);
            folder.holds(&key) && !others.iter().any(|root| root.holds(&key))
        })
        .map(|(id, _)| id)
        .collect())
}

/// Puts the rows of a folder aside, and takes the series that have nothing anywhere else out of the library.
/// Nothing on the disk is touched. Answers with every series that had files there.
pub(super) async fn put_aside(
    db: &Db,
    folder: &Root,
    file_ids: Vec<i64>,
) -> Result<Vec<i64>, IpcError> {
    let key = state_key(folder.mode, &folder.path);
    let path = folder.path.to_string_lossy().into_owned();
    let series = db
        .write(Priority::User, move |conn| {
            Box::pin(async move { put_rows_aside(conn, key, path, json_ids(&file_ids)).await })
        })
        .await?;
    Ok(series)
}

async fn put_rows_aside(
    conn: &mut SqliteConnection,
    key: String,
    path: String,
    ids: String,
) -> Result<Vec<i64>, sqlx::Error> {
    let now = now_ms();
    let series: Vec<i64> = sqlx::query_scalar(
        "SELECT DISTINCT series_id FROM files WHERE series_id IS NOT NULL AND id IN (SELECT value FROM json_each(?1))",
    )
    .bind(&ids)
    .fetch_all(&mut *conn)
    .await?;
    let leaving: Vec<i64> = sqlx::query_scalar(
        "SELECT l.series_id FROM library_items l WHERE l.deleted_at IS NULL \
           AND EXISTS (SELECT 1 FROM files WHERE series_id = l.series_id AND missing_at IS NULL \
                         AND id IN (SELECT value FROM json_each(?1))) \
           AND NOT EXISTS (SELECT 1 FROM files WHERE series_id = l.series_id AND missing_at IS NULL \
                             AND id NOT IN (SELECT value FROM json_each(?1)))",
    )
    .bind(&ids)
    .fetch_all(&mut *conn)
    .await?;
    sqlx::query(
        "INSERT OR REPLACE INTO app_state (key, value, updated_at) \
         SELECT ?1, json_object('path', ?2, 'series', json(?3), 'files', json(( \
           SELECT json_group_array(json_object('path', f.path, 'size', f.size_bytes, 'mtime', f.mtime, 'hash', f.hash, \
             'series', f.series_id, 'unit', f.unit_id, 'unitTo', f.unit_to, 'torrent', f.torrent_id, \
             'torrentFile', f.torrent_file_id, 'quality', f.quality, 'origin', f.origin, 'inside', f.inside, \
             'missing', f.missing_at, 'transfer', (SELECT id FROM http_transfers WHERE file_id = f.id))) \
           FROM files f WHERE f.id IN (SELECT value FROM json_each(?4))))), ?5",
    )
    .bind(key)
    .bind(path)
    .bind(json_ids(&leaving))
    .bind(&ids)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    sqlx::query("DELETE FROM files WHERE id IN (SELECT value FROM json_each(?1))")
        .bind(&ids)
        .execute(&mut *conn)
        .await?;
    for id in &series {
        count_files(conn, *id).await?;
    }
    for id in leaving {
        take_out(conn, id, now).await?;
    }
    Ok(series)
}

/// True when what was in this folder is kept.
pub(super) async fn is_aside(db: &Db, mode: Mode, path: &str) -> Result<bool, IpcError> {
    let key = state_key(mode, &Root::new(mode, path).path);
    let found = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM app_state WHERE key = ?1)")
        .bind(key)
        .fetch_one(&db.reader)
        .await?;
    Ok(found)
}

/// Brings back what was put aside of the folders that are in the library now. The scan that comes after it looks at the
/// files. True when there was something.
pub(super) async fn bring_back(db: &Db, roots: &[Root]) -> Result<bool, IpcError> {
    let aside: Vec<(String, String)> = sqlx::query_as(
        "SELECT key, json_extract(value, '$.path') FROM app_state WHERE key LIKE 'folder:%'",
    )
    .fetch_all(&db.reader)
    .await?;
    let ready: Vec<String> = aside
        .into_iter()
        .filter(|(key, path)| {
            let folder = path_key(path);
            roots.iter().any(|root| {
                let same = root.is(Path::new(path)) || root.holds(&folder);
                same && key.starts_with(&format!("folder:{}:", root.mode.as_str()))
            })
        })
        .map(|(key, _)| key)
        .collect();
    if ready.is_empty() {
        return Ok(false);
    }
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            for key in ready {
                bring_rows_back(conn, &key).await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(true)
}

async fn bring_rows_back(conn: &mut SqliteConnection, key: &str) -> Result<(), sqlx::Error> {
    // What is gone from the other tables meanwhile, a download the user cleared for example, is left out.
    sqlx::query(
        "INSERT INTO files (path, size_bytes, mtime, hash, series_id, unit_id, unit_to, torrent_id, torrent_file_id, \
                                      quality, origin, inside, missing_at, seen_at) \
         SELECT value ->> 'path', value ->> 'size', value ->> 'mtime', value ->> 'hash', \
           (SELECT id FROM series WHERE id = value ->> 'series'), (SELECT id FROM units WHERE id = value ->> 'unit'), \
           CAST(value ->> 'unitTo' AS REAL), (SELECT id FROM torrents WHERE id = value ->> 'torrent'), \
           (SELECT id FROM torrent_files WHERE id = value ->> 'torrentFile'), value ->> 'quality', value ->> 'origin', \
           value ->> 'inside', value ->> 'missing', ?2 \
         FROM json_each((SELECT value FROM app_state WHERE key = ?1), '$.files') WHERE true ON CONFLICT DO NOTHING",
    )
    .bind(key)
    .bind(now_ms())
    .execute(&mut *conn)
    .await?;
    sqlx::query(
        "UPDATE http_transfers SET file_id = f.id \
         FROM json_each((SELECT value FROM app_state WHERE key = ?1), '$.files') kept JOIN files f ON f.path = kept.value ->> 'path' \
         WHERE http_transfers.id = kept.value ->> 'transfer' AND file_id IS NULL",
    )
    .bind(key)
    .execute(&mut *conn)
    .await?;
    // One the user took out since, or that is back already, is left as it is.
    sqlx::query(
        "UPDATE library_items SET deleted_at = NULL, updated_at = ?2 \
         WHERE deleted_at = (SELECT updated_at FROM app_state WHERE key = ?1) \
           AND series_id IN (SELECT value FROM json_each((SELECT value FROM app_state WHERE key = ?1), '$.series'))",
    )
    .bind(key)
    .bind(now_ms())
    .execute(&mut *conn)
    .await?;
    let series: BTreeSet<i64> = sqlx::query_scalar(
        "SELECT DISTINCT value ->> 'series' FROM json_each((SELECT value FROM app_state WHERE key = ?1), '$.files') \
         WHERE value ->> 'series' IS NOT NULL",
    )
    .bind(key)
    .fetch_all(&mut *conn)
    .await?
    .into_iter()
    .collect();
    for id in series {
        count_files(conn, id).await?;
    }
    sqlx::query("DELETE FROM app_state WHERE key = ?1")
        .bind(key)
        .execute(&mut *conn)
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::scan::scan;
    use super::*;
    use crate::db;

    struct Rig {
        dir: tempfile::TempDir,
        db: Db,
        roots: Vec<Root>,
    }

    impl Rig {
        /// `Main` and `More` for anime, `Manga` for manga, and three series.
        async fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let db = db::open(&dir.path().join("enten.db")).await.unwrap();
            let folders = [
                (Mode::Anime, "Main"),
                (Mode::Anime, "More"),
                (Mode::Manga, "Manga"),
            ];
            let roots = folders.map(|(mode, name)| {
                let path = dir.path().join(name);
                std::fs::create_dir_all(&path).unwrap();
                Root::new(mode, &path.to_string_lossy())
            });
            let rig = Self {
                dir,
                db,
                roots: roots.to_vec(),
            };
            rig.run(
                "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES \
                   (1, 'anime', 'One', 0, 0), (2, 'anime', 'Two', 0, 0), (3, 'manga', 'Three', 0, 0); \
                 INSERT INTO units (id, series_id, kind, number) VALUES (11, 1, 'episode', 1), (12, 1, 'episode', 2), \
                   (21, 2, 'episode', 1), (22, 2, 'episode', 2);",
            )
            .await;
            rig
        }

        async fn run(&self, sql: &'static str) {
            self.db
                .write(Priority::User, move |conn| {
                    Box::pin(async move {
                        sqlx::raw_sql(sql).execute(&mut *conn).await?;
                        Ok(())
                    })
                })
                .await
                .unwrap();
        }

        fn put(&self, path: &str) {
            let path = self.dir.path().join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, path.to_string_lossy().as_bytes()).unwrap();
        }

        async fn text(&self, sql: &'static str) -> String {
            let rows: Vec<String> = sqlx::query_scalar(sql)
                .fetch_all(&self.db.reader)
                .await
                .unwrap();
            rows.join(" ")
        }

        async fn shelf(&self) -> String {
            self.text(
                "SELECT series_id || ':' || on_disk_units || CASE WHEN deleted_at IS NULL THEN '' ELSE ' out' END \
                 FROM library_items ORDER BY series_id",
            )
            .await
        }

        /// One series in `More` only, and one in both.
        async fn filled(&self) {
            for path in [
                "More/One/a.mkv",
                "More/One/b.mkv",
                "More/Two/a.mkv",
                "Main/Two/b.mkv",
            ] {
                self.put(path);
            }
            scan(&self.db, &self.roots, None, true).await.unwrap();
            self.run(
                "UPDATE files SET series_id = 1, unit_id = 11, unit_to = 1.5, quality = '{\"res\":\"1080p\"}', origin = 'import' \
                   WHERE path LIKE '%One%a.mkv'; \
                 UPDATE files SET series_id = 1, unit_id = 12 WHERE path LIKE '%One%b.mkv'; \
                 UPDATE files SET series_id = 2, unit_id = 21 WHERE path LIKE '%Two%a.mkv'; \
                 UPDATE files SET series_id = 2, unit_id = 22 WHERE path LIKE '%Two%b.mkv'; \
                 INSERT INTO library_items (series_id, list_status, score, note, on_disk_units, added_at, updated_at) VALUES \
                   (1, 'paused', 8, 'kept', 2, 5, 5), (2, 'current', NULL, NULL, 2, 5, 5);",
            )
            .await;
        }

        async fn aside(&self) -> Vec<i64> {
            let (more, others) = (
                &self.roots[1],
                [self.roots[0].clone(), self.roots[2].clone()],
            );
            let files = files_in(&self.db, more, &others).await.unwrap();
            put_aside(&self.db, more, files).await.unwrap()
        }
    }

    const FILES: &str = "SELECT replace(substr(path, length(path) - 8), '\\', '/') || '=' || series_id || ',' || unit_id || ',' \
         || COALESCE(unit_to, '') || ',' || COALESCE(quality, '') || ',' || origin || ',' || (missing_at IS NOT NULL) \
         FROM files ORDER BY path";

    #[tokio::test]
    async fn a_folder_that_comes_back_brings_everything_with_it() {
        let rig = Rig::new().await;
        rig.filled().await;
        let before = rig.text(FILES).await;
        assert_eq!(rig.aside().await, [1, 2]);
        // On the disk nothing happened, and the series with a file somewhere else stays.
        assert!(rig.dir.path().join("More/One/a.mkv").is_file());
        let more = rig.roots[1].path.to_string_lossy().into_owned();
        assert!(is_aside(&rig.db, Mode::Anime, &more).await.unwrap());
        assert!(!is_aside(&rig.db, Mode::Manga, &more).await.unwrap());
        assert_eq!(rig.shelf().await, "1:0 out 2:1");
        let left = [rig.roots[0].clone(), rig.roots[2].clone()];
        assert!(!bring_back(&rig.db, &left).await.unwrap());
        scan(&rig.db, &left, None, true).await.unwrap();
        assert_eq!(
            rig.text("SELECT path FROM files")
                .await
                .matches("Two")
                .count(),
            1
        );

        assert!(bring_back(&rig.db, &rig.roots).await.unwrap());
        let report = scan(&rig.db, &rig.roots, None, true).await.unwrap();
        assert!(!report.changed());
        assert_eq!(rig.text(FILES).await, before);
        assert_eq!(rig.shelf().await, "1:2 2:2");
        let kept = "SELECT list_status || score || note FROM library_items WHERE series_id = 1";
        assert_eq!(rig.text(kept).await, "paused8.0kept");
        assert_eq!(
            rig.text("SELECT key FROM app_state WHERE key LIKE 'folder:%'")
                .await,
            ""
        );
        assert!(!bring_back(&rig.db, &rig.roots).await.unwrap());
    }

    #[tokio::test]
    async fn what_changed_while_the_folder_was_away_is_seen() {
        let rig = Rig::new().await;
        rig.filled().await;
        rig.aside().await;
        std::fs::remove_file(rig.dir.path().join("More/One/b.mkv")).unwrap();
        rig.put("More/One/c.mkv");
        // The user takes a series out that the folder did not.
        rig.run("UPDATE library_items SET deleted_at = 7 WHERE series_id = 2")
            .await;
        bring_back(&rig.db, &rig.roots).await.unwrap();
        let report = scan(&rig.db, &rig.roots, None, true).await.unwrap();
        assert_eq!((report.missing, report.added.len()), (1, 1));
        assert_eq!(rig.shelf().await, "1:1 2:2 out");
    }

    #[tokio::test]
    async fn a_folder_inside_a_new_one_comes_back_too() {
        let rig = Rig::new().await;
        rig.filled().await;
        rig.aside().await;
        let other_mode = [Root::new(Mode::Manga, &rig.dir.path().to_string_lossy())];
        assert!(!bring_back(&rig.db, &other_mode).await.unwrap());
        let above = [Root::new(Mode::Anime, &rig.dir.path().to_string_lossy())];
        assert!(bring_back(&rig.db, &above).await.unwrap());
        assert_eq!(rig.shelf().await, "1:2 2:2");
    }

    #[tokio::test]
    async fn new_episodes_go_beside_the_ones_enten_filed() {
        let rig = Rig::new().await;
        rig.filled().await;
        let home = async |id| home(&rig.db, &rig.roots, Mode::Anime, id).await.unwrap();
        // The user's own files say nothing.
        assert_eq!(home(1).await, None);
        rig.run("UPDATE files SET origin = 'download'").await;
        assert_eq!(home(1).await, Some(rig.roots[1].path.clone()));
        // One in each: the main one.
        assert_eq!(home(2).await, None);
        assert_eq!(home(3).await, None);
        std::fs::rename(rig.dir.path().join("More"), rig.dir.path().join("away")).unwrap();
        assert_eq!(home(1).await, None);
    }

    #[tokio::test]
    async fn a_folder_that_is_away_hides_nothing_of_the_others() {
        let rig = Rig::new().await;
        rig.filled().await;
        std::fs::rename(rig.dir.path().join("More"), rig.dir.path().join("away")).unwrap();
        std::fs::remove_file(rig.dir.path().join("Main/Two/b.mkv")).unwrap();
        let report = scan(&rig.db, &rig.roots, None, true).await.unwrap();
        assert_eq!((report.missing, report.offline), (1, vec![Mode::Anime]));
        let shown = list(&rig.db, &rig.roots, Mode::Anime).await.unwrap();
        let shown: Vec<_> = shown
            .iter()
            .map(|one| {
                (
                    one.main,
                    one.online,
                    one.files,
                    one.series,
                    one.free_bytes.is_some(),
                )
            })
            .collect();
        assert_eq!(
            shown,
            [(true, true, 0, 0, true), (false, false, 3, 2, false)]
        );
    }

    #[tokio::test]
    async fn a_chapter_of_images_counts_as_one_file() {
        let rig = Rig::new().await;
        for page in ["1.jpg", "2.jpg", "3.jpg"] {
            rig.put(&format!("Manga/Three/c001/{page}"));
        }
        rig.put("Manga/Three/v01.cbz");
        scan(&rig.db, &rig.roots, None, true).await.unwrap();
        let shown = list(&rig.db, &rig.roots, Mode::Manga).await.unwrap();
        assert_eq!((shown.len(), shown[0].files, shown[0].main), (1, 2, true));
        assert!(shown[0].bytes > 0);
    }

    #[test]
    fn only_a_folder_of_its_own_can_join() {
        let dir = tempfile::tempdir().unwrap();
        let at = |name: &str| dir.path().join(name);
        for name in ["Shows/Old", "New", "data"] {
            std::fs::create_dir_all(at(name)).unwrap();
        }
        let roots = [Root::new(Mode::Anime, &at("Shows").to_string_lossy())];
        let ours = [at("data")];
        let code = |path: &Path| match check(&path.to_string_lossy(), &roots, &ours, false) {
            Ok(_) => "ok".to_string(),
            Err(e) => e.code,
        };
        assert_eq!(code(&at("New")), "ok");
        assert_eq!(code(&at("Shows")), "folder_overlaps");
        assert_eq!(code(&at("Shows/Old")), "folder_overlaps");
        assert_eq!(code(&at("data")), "folder_refused");
        // It holds both, and what is Enten's is said first.
        assert_eq!(code(dir.path()), "folder_refused");
        assert_eq!(code(&at("nowhere")), "folder_offline");
        let away = at("nowhere").to_string_lossy().into_owned();
        assert!(check(&away, &roots, &ours, true).is_ok());
        assert_eq!(code(Path::new("New")), "folder_refused");
        assert_eq!(code(&at("New/../Shows")), "folder_refused");
        if cfg!(windows) {
            let shouted = at("SHOWS").to_string_lossy().to_uppercase();
            assert_eq!(code(Path::new(&shouted)), "folder_overlaps");
            let system = std::env::var("SystemRoot").unwrap();
            let refused = check(&system, &roots, &not_for_media(&at("data")), false);
            assert_eq!(refused.unwrap_err().code, "folder_refused");
        }
    }
}
