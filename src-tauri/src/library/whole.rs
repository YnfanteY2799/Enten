//! What a link for a whole series has in it (D-87, `docs/reference/library.md` §6.12-7): which files of the library,
//! and the folders others get them in.

use std::collections::{HashMap, HashSet};
use std::path::{Component, Path, PathBuf};

use tauri::AppHandle;

use super::layout::{base_of, clean, is_page, is_subtitle};
use super::naming::Homes;
use super::{naming, paths_of, places};
use crate::db::{Db, path_key};
use crate::error::IpcError;
use crate::settings::Mode;

pub struct Whole {
    /// The folder others get.
    pub name: String,
    pub mode: Mode,
    pub files: Vec<WholeFile>,
    /// Torrents that also brought something the user left out, or something of another series.
    pub partial: HashSet<i64>,
}

#[derive(Debug, Clone)]
pub struct WholeFile {
    pub id: i64,
    pub path: PathBuf,
    /// The torrent that brought it, while that one is still in the list.
    pub torrent_id: Option<i64>,
    /// Enten packed it: that torrent has its images, and cannot share this file.
    pub packed: bool,
    /// A line of the list. The other pages of its chapter and its subtitles come along with it.
    pub listed: bool,
    /// Folders and name in the torrent. Never where this computer has it.
    pub inside: Vec<String>,
}

/// `chosen`: ids as `series_get` gives them. A chapter of images has the one of its first page.
pub async fn whole(
    app: Option<&AppHandle>,
    db: &Db,
    app_data: &Path,
    series_id: i64,
    chosen: &[i64],
) -> Result<Whole, IpcError> {
    let series: Option<(String, String)> = sqlx::query_as(
        "SELECT mode, COALESCE(NULLIF(title_english, ''), title_romaji) FROM series WHERE id = ?1",
    )
    .bind(series_id)
    .fetch_optional(&db.reader)
    .await?;
    let (mode, title) =
        series.ok_or_else(|| IpcError::new("not_found", "that series is not there"))?;
    let mode = Mode::from_label(&mode);
    type Row = (i64, String, Option<i64>, Option<i64>, bool);
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT f.id, f.path, f.unit_id, COALESCE(tf.torrent_id, f.torrent_id), \
                tf.id IS NULL AND f.torrent_id IS NOT NULL FROM files f \
         LEFT JOIN torrent_files tf ON tf.id = f.torrent_file_id \
         WHERE f.series_id = ?1 AND f.missing_at IS NULL AND f.size_bytes > 0 ORDER BY f.id",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;

    let wanted: HashSet<i64> = chosen.iter().copied().collect();
    let folder_of = |path: &str| {
        let folder = Path::new(path).parent()?;
        (mode == Mode::Manga && is_page(path)).then(|| path_key(&folder.to_string_lossy()))
    };
    let mut units: HashSet<i64> = HashSet::new();
    let mut chapters: HashSet<String> = HashSet::new();
    let mut found = 0;
    for (id, path, unit, ..) in &rows {
        if wanted.contains(id) {
            found += 1;
            units.extend(unit);
            chapters.extend(folder_of(path));
        }
    }
    if found == 0 || found < wanted.len() {
        return Err(IpcError::new("file_missing", "The file is not there."));
    }

    let (folders, _) = places(app, app_data).await?;
    let roots = paths_of(&folders);
    let homes = naming(app, db).await?.homes(mode);
    // Windows spells the same folder in more than one way.
    let mut names: HashMap<String, String> = HashMap::new();
    let mut taken: HashSet<String> = HashSet::new();
    let mut partial: HashSet<i64> = HashSet::new();
    let mut files = Vec::new();
    for (id, path, unit, torrent_id, packed) in rows {
        let subtitle = is_subtitle(&path);
        let along = match folder_of(&path) {
            Some(folder) => chapters.contains(&folder),
            None => subtitle && unit.is_some_and(|unit| units.contains(&unit)),
        };
        let listed = wanted.contains(&id);
        if !listed && !along {
            partial.extend(torrent_id.filter(|_| !subtitle));
            continue;
        }
        let (series_folder, inside) = place(&roots, &homes, &path, mode);
        if let Some(folder) = series_folder {
            names.entry(path_key(&folder)).or_insert(folder);
        }
        files.push(WholeFile {
            id,
            path: PathBuf::from(path),
            torrent_id,
            packed,
            listed,
            inside: free(inside, &mut taken),
        });
    }
    let elsewhere: Vec<i64> = sqlx::query_scalar(
        "SELECT DISTINCT tf.torrent_id FROM files f JOIN torrent_files tf ON tf.id = f.torrent_file_id \
         WHERE f.missing_at IS NULL AND f.series_id IS NOT ?1",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    partial.extend(elsewhere);
    files.sort_by_cached_key(|file| file.inside.join("/").to_lowercase());
    let mut names = names.into_values();
    let name = match (names.next(), names.next()) {
        (Some(only), None) => only,
        _ => clean(&title),
    };
    Ok(Whole {
        name,
        mode,
        files,
        partial,
    })
}

/// The series' folder in the library, and the path from there. A file from anywhere else only has its name, and a page
/// its chapter: the folders of this computer are nobody's business.
fn place(
    roots: &[PathBuf],
    homes: &Homes,
    path: &str,
    mode: Mode,
) -> (Option<String>, Vec<String>) {
    let path_of = Path::new(path);
    let under = roots
        .iter()
        .filter(|root| path_of.starts_with(root))
        .max_by_key(|root| root.components().count())
        .and_then(|root| path_of.strip_prefix(root).ok());
    if let Some(under) = under {
        let mut parts: Vec<String> = under
            .components()
            .filter_map(|part| match part {
                Component::Normal(name) => Some(name.to_string_lossy().into_owned()),
                _ => None,
            })
            .collect();
        if parts.len() > 1 && !parts[0].eq_ignore_ascii_case("Unsorted") {
            let folders: Vec<&str> = parts[..parts.len() - 1]
                .iter()
                .map(String::as_str)
                .collect();
            let inside = parts.split_off(homes.depth(&folders));
            return (parts.pop(), inside);
        }
    }
    let name = base_of(path).to_string();
    let chapter = path_of
        .parent()
        .and_then(Path::file_name)
        .filter(|_| mode == Mode::Manga && is_page(path));
    match chapter {
        Some(chapter) => (None, vec![chapter.to_string_lossy().into_owned(), name]),
        None => (None, vec![name]),
    }
}

/// Two files from different places can have the same name. Windows sees no difference between upper and lower case.
fn free(mut inside: Vec<String>, taken: &mut HashSet<String>) -> Vec<String> {
    let name = inside.pop().unwrap_or_default();
    let (stem, ext) = match name.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => (stem, format!(".{ext}")),
        _ => (name.as_str(), String::new()),
    };
    let mut tried = name.clone();
    let mut number = 1;
    loop {
        inside.push(tried);
        if taken.insert(inside.join("/").to_lowercase()) {
            return inside;
        }
        inside.pop();
        tried = format!("{stem} ({number}){ext}");
        number += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, Priority};

    struct Rig {
        dir: tempfile::TempDir,
        db: Db,
    }

    impl Rig {
        async fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let db = db::open(&dir.path().join("enten.db")).await.unwrap();
            let rig = Self { dir, db };
            for sql in [
                "INSERT INTO series (id, mode, title_romaji, title_english, title_user, created_at, updated_at) VALUES \
                 (1, 'anime', 'Ichi', 'One: The Show', 'My secret name', 0, 0), (2, 'manga', 'Two', NULL, NULL, 0, 0)",
                "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2), \
                 (11, 2, 'chapter', 1), (12, 2, 'chapter', 2)",
                "INSERT INTO torrents (id, infohash, name, save_path, state, added_at) VALUES (1, 'aa', 'Pack', 'x', 'completed', 0)",
                "INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) VALUES \
                 (1, 1, 0, '1.mkv', 10), (2, 1, 1, '2.mkv', 10)",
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

        /// A file of a series: id, unit, path, and the torrent file that brought it.
        async fn put(&self, series: i64, files: &[(i64, Option<i64>, &str, Option<i64>)]) {
            for (id, unit, path, torrent_file) in files {
                let query = sqlx::query(
                    "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, torrent_file_id, seen_at) \
                     VALUES (?1, ?2, 10, 0, ?3, ?4, ?5, 0)",
                )
                .bind(id)
                .bind(self.at(path))
                .bind(series)
                .bind(unit)
                .bind(torrent_file);
                self.db.execute(Priority::User, query).await.unwrap();
            }
        }

        fn at(&self, path: &str) -> String {
            let path: PathBuf = self.dir.path().join(path).components().collect();
            path.to_string_lossy().into_owned()
        }

        async fn whole(&self, series: i64, chosen: &[i64]) -> Whole {
            whole(None, &self.db, self.dir.path(), series, chosen)
                .await
                .unwrap()
        }
    }

    fn inside(whole: &Whole) -> Vec<(i64, String)> {
        let line = |file: &WholeFile| (file.id, file.inside.join("/"));
        whole.files.iter().map(line).collect()
    }

    #[tokio::test]
    async fn keeps_the_folders_of_the_library_and_takes_the_subtitles_along() {
        let rig = Rig::new().await;
        rig.put(
            1,
            &[
                (1, Some(1), "Anime/One - The Show/Season 01/E01.mkv", None),
                (2, Some(2), "Anime/One - The Show/Season 01/E02.mkv", None),
                (3, Some(2), "Anime/One - The Show/Season 01/E02.ass", None),
                (4, Some(1), "Anime/One - The Show/Season 01/E01.ass", None),
                (5, None, "Anime/One - The Show/Extras/NCOP.mkv", None),
            ],
        )
        .await;
        let some = rig.whole(1, &[2, 5]).await;
        assert_eq!(some.name, "One - The Show");
        assert_eq!(
            inside(&some),
            [
                (5, "Extras/NCOP.mkv".to_string()),
                (3, "Season 01/E02.ass".to_string()),
                (2, "Season 01/E02.mkv".to_string()),
            ]
        );
        assert_eq!(some.files.iter().filter(|file| file.listed).count(), 2);
    }

    #[tokio::test]
    async fn a_file_from_elsewhere_says_nothing_about_this_computer() {
        let rig = Rig::new().await;
        rig.put(
            1,
            &[
                (1, Some(1), "Private/Yo/qb/E01.mkv", None),
                (2, Some(2), "Anime/Unsorted/Some release/e01.mkv", None),
                (3, None, "Anime/loose.mkv", None),
            ],
        )
        .await;
        let all = rig.whole(1, &[1, 2, 3]).await;
        assert_eq!(
            all.name, "One - The Show",
            "never the user's own name for it"
        );
        assert_eq!(
            inside(&all),
            [
                (2, "e01 (1).mkv".to_string()),
                (1, "E01.mkv".to_string()),
                (3, "loose.mkv".to_string()),
            ]
        );
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn one_folder_spelled_two_ways_is_one() {
        let rig = Rig::new().await;
        rig.put(
            1,
            &[
                (1, Some(1), "Anime/Ichi/1.mkv", None),
                (2, Some(2), "Anime/ICHI/2.mkv", None),
            ],
        )
        .await;
        assert_eq!(rig.whole(1, &[1, 2]).await.name, "Ichi");
    }

    #[tokio::test]
    async fn a_chapter_of_images_comes_whole_and_with_its_folder() {
        let rig = Rig::new().await;
        rig.put(
            2,
            &[
                (1, Some(11), "Manga/Two/Chapters/c001/1.jpg", None),
                (2, Some(11), "Manga/Two/Chapters/c001/2.jpg", None),
                (3, Some(12), "Manga/Two/Chapters/c002/1.jpg", None),
                (4, Some(12), "Elsewhere/c002/1.jpg", None),
            ],
        )
        .await;
        let one = rig.whole(2, &[1, 4]).await;
        assert_eq!(one.name, "Two");
        assert_eq!(
            inside(&one),
            [
                (4, "c002/1.jpg".to_string()),
                (1, "Chapters/c001/1.jpg".to_string()),
                (2, "Chapters/c001/2.jpg".to_string()),
            ]
        );
    }

    #[tokio::test]
    async fn knows_which_torrents_are_only_there_in_part() {
        let rig = Rig::new().await;
        rig.put(
            1,
            &[
                (1, Some(1), "Anime/One/1.mkv", Some(1)),
                (2, Some(2), "Anime/One/2.mkv", Some(2)),
            ],
        )
        .await;
        assert!(rig.whole(1, &[1, 2]).await.partial.is_empty());
        assert!(rig.whole(1, &[1]).await.partial.contains(&1));
        rig.run("UPDATE files SET series_id = 2 WHERE id = 2").await;
        assert!(rig.whole(1, &[1]).await.partial.contains(&1));
        // One that is gone cannot be left out.
        rig.run("UPDATE files SET missing_at = 1 WHERE id = 2")
            .await;
        assert!(rig.whole(1, &[1]).await.partial.is_empty());
        for chosen in [&[1, 2][..], &[], &[99]] {
            let gone = whole(None, &rig.db, rig.dir.path(), 1, chosen).await;
            assert_eq!(gone.err().unwrap().code, "file_missing");
        }
    }
}
