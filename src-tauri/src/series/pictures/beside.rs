//! The cover a series has on the disk itself: `cover.*` or `folder.*` beside its files, else the first page of its first book. It is
//! for the series no tracker has given a picture for (`docs/reference/trackers-rules.md` §2, *Local*).

use std::path::{Path, PathBuf};

use super::{MOST_BYTES, blocking, kind_of};
use crate::db::Db;
use crate::error::IpcError;
use crate::library::is_away;
use crate::reader;

/// `Season 1` lies in the folder of its series.
const UP: usize = 2;
const MOST_FOLDERS: usize = 8;

/// The folders of a series, that hold nothing of another one. The nearest to its first file comes first.
async fn folders(
    db: &Db,
    series: i64,
    files: &[String],
    roots: &[PathBuf],
) -> Result<Vec<PathBuf>, IpcError> {
    let mut found: Vec<PathBuf> = Vec::new();
    for file in files {
        let above = Path::new(file).ancestors().skip(1).take(UP);
        for folder in above {
            if found.len() == MOST_FOLDERS {
                return Ok(found);
            }
            if roots.iter().any(|root| root == folder) {
                break;
            }
            if found.iter().any(|one| one == folder) {
                continue;
            }
            let inside = format!("{}{}", folder.display(), std::path::MAIN_SEPARATOR);
            let shared: bool = sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM files WHERE substr(path, 1, length(?1)) = ?1 AND missing_at IS NULL \
                   AND series_id IS NOT NULL AND series_id <> ?2)",
            )
            .bind(inside)
            .bind(series)
            .fetch_one(&db.reader)
            .await?;
            if shared {
                break;
            }
            found.push(folder.to_path_buf());
        }
    }
    Ok(found)
}

/// `cover.*` before `folder.*`.
fn lying_in(folder: &Path) -> Option<Vec<u8>> {
    let mut named: Vec<(bool, PathBuf)> = std::fs::read_dir(folder)
        .ok()?
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            let name = path.file_stem()?.to_string_lossy().to_ascii_lowercase();
            let is_cover = name == "cover";
            let meta = entry.metadata().ok()?;
            let fits = meta.is_file() && meta.len() <= MOST_BYTES as u64 && !is_away(&meta);
            (fits && (is_cover || name == "folder")).then_some((!is_cover, path))
        })
        .collect();
    named.sort();
    named.into_iter().find_map(|(_, path)| {
        let bytes = std::fs::read(path).ok()?;
        kind_of(&bytes).is_some().then_some(bytes)
    })
}

/// `None`: it is drawn from the title.
pub(in crate::series) async fn of_files(
    db: &Db,
    series: i64,
    roots: &[PathBuf],
) -> Result<Option<Vec<u8>>, IpcError> {
    let files: Vec<String> = sqlx::query_scalar(
        "SELECT f.path FROM files f LEFT JOIN units u ON u.id = f.unit_id \
         WHERE f.series_id = ?1 AND f.missing_at IS NULL AND f.superseded_by IS NULL \
         ORDER BY u.number IS NULL, u.number, f.path LIMIT 200",
    )
    .bind(series)
    .fetch_all(&db.reader)
    .await?;
    let folders = folders(db, series, &files, roots).await?;
    blocking(move || {
        let lying = folders.iter().find_map(|folder| lying_in(folder));
        lying.or_else(|| {
            let first = Path::new(files.first()?);
            let here = std::fs::metadata(first).is_ok_and(|meta| !is_away(&meta));
            let page = here.then(|| reader::first_page(first)).flatten()?;
            (page.len() <= MOST_BYTES && kind_of(&page).is_some()).then_some(page)
        })
    })
    .await
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use super::*;
    use crate::db::{self, Priority};

    const COVER: &[u8] = &[0xff, 0xd8, 0xff, 0xe0, 1];
    const FOLDER: &[u8] = &[0xff, 0xd8, 0xff, 0xe0, 2];
    const PAGE: &[u8] = &[0xff, 0xd8, 0xff, 0xe0, 3];

    struct Rig {
        dir: tempfile::TempDir,
        db: Db,
    }

    impl Rig {
        async fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let db = db::open(&dir.path().join("enten.db")).await.unwrap();
            let rig = Self { dir, db };
            for id in [1_i64, 2] {
                rig.db
                    .execute(
                        Priority::User,
                        sqlx::query("INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (?1, 'manga', 'A', 0, 0)").bind(id),
                    )
                    .await
                    .unwrap();
            }
            rig
        }

        fn at(&self, path: &str) -> PathBuf {
            path.split('/')
                .fold(self.dir.path().join("library"), |at, part| at.join(part))
        }

        fn lay(&self, path: &str, bytes: &[u8]) {
            let at = self.at(path);
            std::fs::create_dir_all(at.parent().unwrap()).unwrap();
            std::fs::write(at, bytes).unwrap();
        }

        /// A file of a series.
        async fn file(&self, series: i64, path: &str, bytes: &[u8]) {
            self.lay(path, bytes);
            let at = self.at(path).to_string_lossy().into_owned();
            self.db
                .execute(
                    Priority::User,
                    sqlx::query("INSERT INTO files (series_id, path, size_bytes, mtime, seen_at) VALUES (?1, ?2, 1, 0, 0)")
                        .bind(series)
                        .bind(at),
                )
                .await
                .unwrap();
        }

        async fn cover(&self, series: i64) -> Option<Vec<u8>> {
            let roots = [self.dir.path().join("library")];
            of_files(&self.db, series, &roots).await.unwrap()
        }
    }

    fn book() -> Vec<u8> {
        let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        let plain = zip::write::SimpleFileOptions::default();
        for (name, bytes) in [("002.jpg", COVER), ("001.jpg", PAGE)] {
            zip.start_file(name, plain).unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap().into_inner()
    }

    #[tokio::test]
    async fn a_picture_beside_the_files_is_the_cover() {
        let rig = Rig::new().await;
        rig.file(1, "One/Volume 1/a.cbz", &book()).await;
        rig.file(2, "Two/b.txt", b"").await;
        // Of the whole library, and of nobody.
        rig.lay("cover.jpg", COVER);
        assert_eq!(rig.cover(1).await.as_deref(), Some(PAGE), "its first page");
        assert_eq!(rig.cover(2).await, None);
        rig.lay("One/Folder.JPG", FOLDER);
        assert_eq!(rig.cover(1).await.as_deref(), Some(FOLDER));
        rig.lay("One/cover.png", b"no picture");
        assert_eq!(rig.cover(1).await.as_deref(), Some(FOLDER));
        rig.lay("One/cover.jpg", COVER);
        assert_eq!(rig.cover(1).await.as_deref(), Some(COVER));
    }

    #[tokio::test]
    async fn a_folder_two_series_share_has_no_cover_for_either() {
        let rig = Rig::new().await;
        rig.file(1, "Mixed/a.txt", b"").await;
        rig.file(2, "Mixed/b.txt", b"").await;
        rig.lay("Mixed/cover.jpg", COVER);
        assert_eq!((rig.cover(1).await, rig.cover(2).await), (None, None));
    }
}
