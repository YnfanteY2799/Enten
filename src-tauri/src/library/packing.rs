//! *Pack image folders* (`docs/reference/library.md` §6.13-12): a chapter that arrives as a folder of images, as one CBZ.
//!
//! The same images always make the same file, byte for byte. That is how one that was packed before is known again.

use std::collections::{BTreeMap, HashSet};
use std::fs::File;
use std::io::{BufReader, BufWriter, Error, ErrorKind, Read, Write};
use std::path::{Path, PathBuf};

use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, DateTime, ZipArchive, ZipWriter};

use super::filing::{Incoming, Release, blocking};
use super::layout::{base_of, clean, folders_of, is_book, is_page, unit_of};
use super::scan::{FEWEST_PAGES, is_hidden};
use crate::engine::disk;
use crate::parse::parse;
use crate::settings::{Mode, Storage};

const PIECE: usize = 1024 * 1024;

/// What a file that packs a folder says about itself.
pub(super) fn is_comic_info(path: &str) -> bool {
    base_of(path).eq_ignore_ascii_case("ComicInfo.xml")
}

/// Packs these files into `to`, reads it back and compares it with them. What is in `to` after an error is for the
/// caller to delete. `on` hears of every piece, first written and then read back, and stops it with `false`.
pub(super) fn pack(
    files: &[PathBuf],
    to: &Path,
    on: &mut dyn FnMut(u64) -> bool,
) -> std::io::Result<()> {
    let mut heard = |n: usize| match on(n as u64) {
        true => Ok(()),
        false => Err(Error::new(ErrorKind::Interrupted, "stopped")),
    };
    let mut buf = vec![0u8; PIECE];
    let mut zip = ZipWriter::new(BufWriter::new(File::create(to)?));
    for path in files {
        let mut file = File::open(path)?;
        let options = SimpleFileOptions::default()
            // Images are compressed already.
            .compression_method(CompressionMethod::Stored)
            .last_modified_time(DateTime::default())
            .unix_permissions(0o644)
            .large_file(file.metadata()?.len() >= u64::from(u32::MAX));
        zip.start_file(name_of(path), options)?;
        loop {
            let n = file.read(&mut buf)?;
            if n == 0 {
                break;
            }
            zip.write_all(&buf[..n])?;
            heard(n)?;
        }
    }
    let out = zip.finish()?.into_inner().map_err(|e| e.into_error())?;
    out.sync_all()?;
    drop(out);

    let different = || Error::new(ErrorKind::InvalidData, "the packed file is different");
    let mut archive = ZipArchive::new(BufReader::new(File::open(to)?))?;
    if archive.len() != files.len() {
        return Err(different());
    }
    let mut other = vec![0u8; PIECE];
    for (n, path) in files.iter().enumerate() {
        let mut packed = archive.by_index(n)?;
        let mut file = File::open(path)?;
        if packed.size() != file.metadata()?.len() {
            return Err(different());
        }
        loop {
            let n = file.read(&mut buf)?;
            if n == 0 {
                break;
            }
            packed.read_exact(&mut other[..n])?;
            if buf[..n] != other[..n] {
                return Err(different());
            }
            heard(n)?;
        }
    }
    Ok(())
}

/// Every one of these files is in the CBZ, as it is.
pub(super) fn holds(book: &Path, files: &[PathBuf]) -> std::io::Result<bool> {
    let mut archive = ZipArchive::new(BufReader::new(File::open(book)?))?;
    for path in files {
        let Some(at) = archive.index_for_name(&name_of(path)) else {
            return Ok(false);
        };
        let mut packed = archive.by_index(at)?;
        if packed.size() != path.metadata()?.len() {
            return Ok(false);
        }
        let (mut one, mut other) = (Vec::new(), Vec::new());
        packed.read_to_end(&mut one)?;
        File::open(path)?.read_to_end(&mut other)?;
        if one != other {
            return Ok(false);
        }
    }
    Ok(true)
}

fn name_of(path: &Path) -> String {
    base_of(&path.to_string_lossy()).to_string()
}

/// A folder of a release that is a chapter or a volume.
#[derive(Debug, PartialEq)]
struct Chapter {
    /// What its file is called, inside the release.
    path: String,
    /// Its images in their order, and then what it says about itself.
    files: Vec<String>,
    /// All that has no place of its own any more, once it is packed.
    instead: HashSet<String>,
}

/// The folders of images to pack: those with a number, and the only one of a release without books.
fn chapters(release: &str, files: &[Incoming]) -> Vec<Chapter> {
    let mut folders: BTreeMap<String, Vec<usize>> = BTreeMap::new();
    let mut above: HashSet<String> = HashSet::new();
    for (n, file) in files.iter().enumerate() {
        let parts = folders_of(&file.path);
        for depth in 0..parts.len() {
            above.insert(parts[..depth].join("/"));
        }
        folders.entry(parts.join("/")).or_default().push(n);
    }
    let has_page = |members: &[usize]| members.iter().any(|&n| is_page(&files[n].path));
    let only = folders.values().filter(|members| has_page(members)).count() == 1
        && !files.iter().any(|file| is_book(&file.path));
    folders
        .iter()
        .filter_map(|(folder, members)| {
            let seen = |n: &&usize| !is_hidden(base_of(&files[**n].path));
            let mut pages: Vec<usize> = members
                .iter()
                .filter(seen)
                .filter(|n| is_page(&files[**n].path))
                .copied()
                .collect();
            let books = members.iter().any(|&n| is_book(&files[n].path));
            if pages.is_empty() || books || above.contains(folder) {
                return None;
            }
            let numbered = || {
                let name = base_of(folder);
                !folder.is_empty()
                    && unit_of(Mode::Manga, name, &parse(name, Mode::Manga)).is_some()
            };
            if !(only && pages.len() >= FEWEST_PAGES || numbered()) {
                return None;
            }
            let path = match folder.is_empty() {
                true => format!("{}.cbz", clean(release)),
                false => format!("{folder}.cbz"),
            };
            // Something of the release has that name.
            if files
                .iter()
                .any(|file| file.path.eq_ignore_ascii_case(&path))
            {
                return None;
            }
            pages.sort_by(|a, b| files[*a].path.cmp(&files[*b].path));
            let info = members.iter().find(|&&n| is_comic_info(&files[n].path));
            let images = members.iter().filter(|&&n| is_page(&files[n].path));
            let named = |n: &usize| files[*n].path.clone();
            Some(Chapter {
                path,
                files: pages.iter().chain(info).map(named).collect(),
                instead: images.chain(info).map(named).collect(),
            })
        })
        .collect()
}

/// Packs the chapters of a release where they are, before they are filed. One that cannot be packed is filed as it came.
/// The images stay in the folder of the download, which goes once all of it is filed: so a crash loses nothing, and the
/// next try packs them again.
pub(super) async fn pack_release(release: &mut Release<'_>, storage: &Storage) {
    for chapter in chapters(release.name, &release.files) {
        let place = |path: &String| crate::safety::contained_path(release.folder, path);
        let files: Option<Vec<PathBuf>> = chapter.files.iter().map(place).collect();
        let (Some(files), Some(to)) = (files, place(&chapter.path)) else {
            continue;
        };
        let (folder, storage) = (release.folder.to_path_buf(), storage.clone());
        let packed = blocking(move || {
            let mut bytes = 0;
            for file in &files {
                bytes += std::fs::metadata(file)?.len();
            }
            disk::check_space(&folder, bytes as i64, &storage)
                .map_err(|e| Error::other(e.message))?;
            pack(&files, &to, &mut |_| true).inspect_err(|_| {
                let _ = std::fs::remove_file(&to);
            })
        })
        .await;
        if let Err(e) = packed {
            tracing::warn!(chapter = %chapter.path, error = %e.message, "a chapter was not packed");
            continue;
        }
        let mut file = Some(Incoming {
            path: chapter.path,
            torrent_file_id: None,
        });
        release.files = std::mem::take(&mut release.files)
            .into_iter()
            .filter_map(|one| match chapter.instead.contains(&one.path) {
                true => file.take(),
                false => Some(one),
            })
            .collect();
    }
}

#[cfg(test)]
mod tests {
    use super::super::filing::{From, file};
    use super::super::layout::SeriesName;
    use super::super::naming::Names;
    use super::*;
    use crate::db::{self, Db, Priority};

    fn incoming(paths: &[&str]) -> Vec<Incoming> {
        let file = |(n, path): (usize, &&str)| Incoming {
            path: path.to_string(),
            torrent_file_id: Some(n as i64 + 1),
        };
        paths.iter().enumerate().map(file).collect()
    }

    fn packed(release: &str, paths: &[&str]) -> Vec<(String, Vec<String>)> {
        let found = chapters(release, &incoming(paths));
        found.into_iter().map(|one| (one.path, one.files)).collect()
    }

    #[test]
    fn a_chapter_is_a_folder_with_a_number_or_the_only_one() {
        let two = packed(
            "Berserk",
            &[
                "c001/2.jpg",
                "c001/1.jpg",
                "c001/ComicInfo.xml",
                "Berserk 002/1.png",
                "Artwork/a.jpg",
                "Artwork/b.jpg",
                "Artwork/c.jpg",
                "cover.jpg",
            ],
        );
        let of = |path: &str, files: &[&str]| {
            (
                path.to_string(),
                files.iter().map(|f| f.to_string()).collect::<Vec<_>>(),
            )
        };
        assert_eq!(
            two,
            [
                of("Berserk 002.cbz", &["Berserk 002/1.png"]),
                of(
                    "c001.cbz",
                    &["c001/1.jpg", "c001/2.jpg", "c001/ComicInfo.xml"]
                ),
            ]
        );
        // The images of the release itself, when they are all of it.
        let alone = packed("One: Shot", &["1.jpg", "2.jpg", "3.jpg", "read me.txt"]);
        assert_eq!(alone[0].1, ["1.jpg", "2.jpg", "3.jpg"]);
        assert!(alone[0].0.ends_with(".cbz") && !alone[0].0.contains(':'));
        for none in [
            // Covers, and pictures beside books or above other folders.
            &["cover.jpg", "back.jpg"][..],
            &["1.jpg", "2.jpg", "3.jpg", "v01.cbz"],
            &["v01/cover.jpg", "v01/c001/a.txt"],
            &["c001/1.jpg", "c001/c001.cbz"],
            // Something has its name already.
            &["c001/1.jpg", "C001.cbz"],
        ] {
            assert_eq!(packed("Berserk", none), [], "{none:?}");
        }
    }

    #[test]
    fn the_same_images_make_the_same_file_and_a_changed_one_is_noticed() {
        let dir = tempfile::tempdir().unwrap();
        let at = |name: &str| dir.path().join(name);
        std::fs::write(at("1.jpg"), vec![7u8; 3 * PIECE / 2]).unwrap();
        std::fs::write(at("2.jpg"), b"two").unwrap();
        let pages = [at("1.jpg"), at("2.jpg")];
        let mut heard = 0;
        pack(&pages, &at("a.cbz"), &mut |n| {
            heard += n;
            true
        })
        .unwrap();
        assert_eq!(heard, 2 * (3 * PIECE as u64 / 2 + 3));
        // Touched, and copied somewhere else: still the same.
        File::options()
            .write(true)
            .open(at("1.jpg"))
            .unwrap()
            .set_modified(std::time::UNIX_EPOCH)
            .unwrap();
        pack(&pages, &at("b.cbz"), &mut |_| true).unwrap();
        assert!(std::fs::read(at("a.cbz")).unwrap() == std::fs::read(at("b.cbz")).unwrap());
        let mut names = ZipArchive::new(File::open(at("a.cbz")).unwrap()).unwrap();
        assert_eq!(names.by_index(1).unwrap().name().unwrap(), "2.jpg");

        // Changed between the writing and the reading.
        let two = at("2.jpg");
        let mut times = 0;
        let changed = pack(&pages, &at("c.cbz"), &mut |_| {
            times += 1;
            if times == 4 {
                std::fs::write(&two, b"TWO").unwrap();
            }
            true
        });
        assert_eq!(changed.unwrap_err().kind(), ErrorKind::InvalidData);
        let stopped = pack(&pages, &at("d.cbz"), &mut |_| false);
        assert_eq!(stopped.unwrap_err().kind(), ErrorKind::Interrupted);
        assert!(pack(&[at("gone.jpg")], &at("e.cbz"), &mut |_| true).is_err());
    }

    struct Rig {
        dir: tempfile::TempDir,
        db: Db,
        storage: Storage,
    }

    impl Rig {
        async fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let db = db::open(&dir.path().join("enten.db")).await.unwrap();
            for sql in [
                "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'manga', 'Berserk', 0, 0)",
                "INSERT INTO torrents (id, infohash, name, save_path, state, added_at) VALUES (1, 'aa', 'Berserk', '', 'scanning', 0)",
                "INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) VALUES \
                 (1, 1, 0, 'c001/1.jpg', 4), (2, 1, 1, 'c001/2.jpg', 4), (3, 1, 2, 'c002/1.jpg', 4)",
            ] {
                db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
            }
            let rig = Self {
                dir,
                db,
                storage: Storage {
                    reserve_gb: 5,
                    ..Storage::default()
                },
            };
            for (n, page) in ["c001/1.jpg", "c001/2.jpg", "c002/1.jpg"]
                .iter()
                .enumerate()
            {
                let path = rig.dir.path().join("in").join(page);
                std::fs::create_dir_all(path.parent().unwrap()).unwrap();
                std::fs::write(path, [n as u8; 4]).unwrap();
            }
            rig
        }

        async fn file(&self, series: Option<&SeriesName>) {
            let folder = self.dir.path().join("in");
            let mut release = Release {
                mode: Mode::Manga,
                name: "Berserk",
                from: From::Torrent(1),
                folder: &folder,
                files: incoming(&["c001/1.jpg", "c001/2.jpg", "c002/1.jpg"]),
                pack: true,
            };
            pack_release(&mut release, &self.storage).await;
            let root = self.dir.path().join("Manga");
            let names = Names::default();
            file(&self.db, &root, &self.storage, series, release, &[], &names)
                .await
                .unwrap();
        }

        async fn rows(&self) -> Vec<(String, Option<f64>, Option<i64>, bool)> {
            let rows: Vec<(String, Option<f64>, Option<i64>, bool)> = sqlx::query_as(
                "SELECT f.path, u.number, f.torrent_id, f.missing_at IS NULL FROM files f LEFT JOIN units u ON u.id = f.unit_id \
                 ORDER BY f.path",
            )
            .fetch_all(&self.db.reader)
            .await
            .unwrap();
            let root = self.dir.path().join("Manga");
            rows.into_iter()
                .map(|(path, number, torrent, there)| {
                    assert_eq!(Path::new(&path).is_file(), there);
                    let short = Path::new(&path).strip_prefix(&root).unwrap();
                    (
                        short.to_string_lossy().replace('\\', "/"),
                        number,
                        torrent,
                        there,
                    )
                })
                .collect()
        }
    }

    #[tokio::test]
    async fn a_download_is_filed_as_cbz_and_a_second_try_adds_nothing() {
        let rig = Rig::new().await;
        let berserk = SeriesName {
            id: 1,
            title: "Berserk".into(),
            ..SeriesName::default()
        };
        let expected = vec![
            (
                "Berserk/Chapters/Berserk c001.cbz".to_string(),
                Some(1.0),
                Some(1),
                true,
            ),
            (
                "Berserk/Chapters/Berserk c002.cbz".to_string(),
                Some(2.0),
                Some(1),
                true,
            ),
        ];
        rig.file(Some(&berserk)).await;
        assert_eq!(rig.rows().await, expected);
        // Enten closed before the download was written down as done.
        rig.file(Some(&berserk)).await;
        assert_eq!(rig.rows().await, expected);
        // And while a file was on its way: its row is there, and the file came or did not.
        for gone in [false, true] {
            let half = sqlx::query(
                "UPDATE files SET missing_at = 1, size_bytes = 0, hash = NULL WHERE path LIKE '%c002.cbz'",
            );
            rig.db.execute(Priority::User, half).await.unwrap();
            if gone {
                std::fs::remove_file(rig.dir.path().join("Manga").join(&expected[1].0)).unwrap();
            }
            rig.file(Some(&berserk)).await;
            assert_eq!(rig.rows().await, expected);
        }
    }

    #[tokio::test]
    async fn without_a_series_it_waits_as_a_cbz() {
        let rig = Rig::new().await;
        rig.file(None).await;
        let paths: Vec<String> = rig.rows().await.into_iter().map(|row| row.0).collect();
        assert_eq!(
            paths,
            ["Unsorted/Berserk/c001.cbz", "Unsorted/Berserk/c002.cbz"]
        );
    }
}
