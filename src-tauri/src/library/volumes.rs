//! *Prefer volumes* (`docs/reference/library.md` §6.13-12): the loose chapters that a volume has inside.
//!
//! A volume says so itself, in the names of its pages or in its `ComicInfo.xml`. One that says nothing has none.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::PathBuf;
use std::sync::LazyLock;

use regex::Regex;

use super::duplicates::{self, Which};
use super::layout::{base_of, folders_of, is_page};
use super::scan::FEWEST_PAGES;
use crate::db::{Db, json_ids, path_key};
use crate::error::IpcError;
use crate::settings::Mode;

/// A volume with more chapters than this is a mistake.
const MOST: usize = 100;

/// "c041", "ch. 41" or "Chapter 41.5". A single "c" needs its number right after it.
fn chapter_of(text: &str) -> Option<f64> {
    static CHAPTER: LazyLock<Option<Regex>> = LazyLock::new(|| {
        Regex::new(
            r"(?i)(?:^|[^a-z0-9])(?:c|(?:chapter|chap|ch)[ ._-]*)(\d{1,4}(?:\.\d{1,2})?)(?:$|[^a-z0-9])",
        )
        .ok()
    });
    // The last one: a title can sound like a chapter too.
    let found = CHAPTER.as_ref()?.captures_iter(text).last()?;
    found[1].parse().ok()
}

/// The chapters the names of the pages say. One needs some pages: a cover can carry the number of a chapter.
pub(super) fn in_names<'a>(names: impl IntoIterator<Item = &'a str>) -> Vec<f64> {
    let mut pages: BTreeMap<u32, usize> = BTreeMap::new();
    for name in names.into_iter().filter(|name| is_page(name)) {
        let own = chapter_of(super::layout::strip_ext(base_of(name)));
        let number = own.or_else(|| folders_of(name).into_iter().rev().find_map(chapter_of));
        if let Some(number) = number {
            *pages.entry((number * 100.0).round() as u32).or_default() += 1;
        }
    }
    let pages = pages
        .into_iter()
        .filter(|(_, count)| *count >= FEWEST_PAGES);
    pages.map(|(number, _)| f64::from(number) / 100.0).collect()
}

/// The chapters the bookmarks of a `ComicInfo.xml` say: each starts at a page, and goes on until the next one.
pub(super) fn in_bookmarks(marks: &[(usize, String)], pages: usize) -> Vec<f64> {
    let ends = marks.iter().skip(1).map(|(page, _)| *page).chain([pages]);
    marks
        .iter()
        .zip(ends)
        .filter(|((start, _), end)| end.saturating_sub(*start) >= FEWEST_PAGES)
        .filter_map(|((_, text), _)| chapter_of(text))
        .collect()
}

/// Whether what a volume says can be the numbers of the series. One that starts again at chapter 1 counts by itself.
fn makes_sense(volume: f64, chapters: &[f64]) -> bool {
    chapters.len() <= MOST && (volume <= 1.0 || chapters.iter().all(|chapter| *chapter > 1.0))
}

/// The volumes that have a chapter which is here on its own too.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Within {
    /// The number of the first of them.
    pub volume: f64,
    /// Its file, or the first page of its folder.
    pub file: i64,
    /// `units.id` of each volume, with that file.
    pub all: Vec<(i64, i64)>,
}

#[derive(Default)]
struct Volume {
    unit: i64,
    file: i64,
    series: i64,
    number: f64,
    /// `None`: its pages are files, and their names say it.
    says: Option<Vec<f64>>,
    pages: Vec<String>,
}

/// The loose chapters of these series that a volume has inside, by `units.id`.
pub(super) async fn loose(db: &Db, series: &[i64]) -> Result<HashMap<i64, Within>, IpcError> {
    let ids = json_ids(series);
    type Row = (i64, String, i64, i64, f64, Option<String>);
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT f.id, f.path, u.id, u.series_id, u.number, json_extract(f.inside, '$.chapters') \
         FROM files f JOIN units u ON u.id = f.unit_id \
         WHERE u.series_id IN (SELECT value FROM json_each(?1)) AND u.kind = 'volume' AND f.missing_at IS NULL \
           AND COALESCE(f.unit_to, u.number) <= u.number ORDER BY u.number, f.id",
    )
    .bind(&ids)
    .fetch_all(&db.reader)
    .await?;
    let mut volumes: Vec<Volume> = Vec::new();
    let mut folders: HashMap<String, usize> = HashMap::new();
    for (file, path, unit, series, number, says) in rows {
        let volume = Volume {
            unit,
            file,
            series,
            number,
            ..Volume::default()
        };
        if !is_page(&path) {
            let says = says.and_then(|says| serde_json::from_str(&says).ok());
            volumes.push(Volume {
                says: Some(says.unwrap_or_default()),
                ..volume
            });
            continue;
        }
        let folder = path_key(&folders_of(&path).join("/"));
        let at = *folders.entry(folder).or_insert_with(|| {
            volumes.push(volume);
            volumes.len() - 1
        });
        volumes[at].pages.push(base_of(&path).to_string());
    }

    let mut held: HashMap<(i64, u32), Vec<&Volume>> = HashMap::new();
    let says: Vec<Vec<f64>> = volumes
        .iter()
        .map(|volume| match &volume.says {
            Some(says) => says.clone(),
            None => in_names(volume.pages.iter().map(String::as_str)),
        })
        .collect();
    for (volume, chapters) in volumes.iter().zip(&says) {
        if !makes_sense(volume.number, chapters) {
            continue;
        }
        for chapter in chapters {
            let key = (volume.series, (chapter * 100.0).round() as u32);
            held.entry(key).or_default().push(volume);
        }
    }
    if held.is_empty() {
        return Ok(HashMap::new());
    }
    let chapters: Vec<(i64, i64, f64, Option<i64>)> = sqlx::query_as(
        "SELECT u.id, u.series_id, u.number, u.volume FROM units u \
         WHERE u.series_id IN (SELECT value FROM json_each(?1)) AND u.kind = 'chapter' \
           AND EXISTS (SELECT 1 FROM files f WHERE f.unit_id = u.id AND f.missing_at IS NULL)",
    )
    .bind(&ids)
    .fetch_all(&db.reader)
    .await?;
    Ok(chapters
        .into_iter()
        .filter_map(|(unit, series, number, of)| {
            let mut volumes = held
                .get(&(series, (number * 100.0).round() as u32))?
                .clone();
            // The chapter knows its volume, and it is another one.
            volumes.retain(|volume| of.is_none_or(|of| of as f64 == volume.number));
            let first = volumes.first()?;
            let within = Within {
                volume: first.number,
                file: first.file,
                all: volumes.iter().map(|one| (one.unit, one.file)).collect(),
            };
            Some((unit, within))
        })
        .collect())
}

/// What goes when these units arrived: the files of the chapters that a volume among them has inside, by series and
/// volume. `spare_favorites`: `storage.favourites`. Only what is in a folder of the library goes.
pub(super) async fn going(
    db: &Db,
    units: &[i64],
    roots: &[PathBuf],
    spare_favorites: bool,
) -> Result<Vec<(i64, f64, Vec<i64>)>, IpcError> {
    let arrived: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT u.id, u.series_id FROM units u JOIN series s ON s.id = u.series_id \
         WHERE u.id IN (SELECT value FROM json_each(?1)) AND u.kind = 'volume' AND s.mode = ?2 \
           AND NOT (?3 AND EXISTS (SELECT 1 FROM favorites f WHERE f.mode = s.mode AND f.kind = 'series' AND f.ref = s.id))",
    )
    .bind(json_ids(units))
    .bind(Mode::Manga.as_str())
    .bind(spare_favorites)
    .fetch_all(&db.reader)
    .await?;
    if arrived.is_empty() {
        return Ok(Vec::new());
    }
    let volumes: HashSet<i64> = arrived.iter().map(|(unit, _)| *unit).collect();
    let mut series: Vec<i64> = arrived.into_iter().map(|(_, series)| series).collect();
    series.sort_unstable();
    series.dedup();
    let mut within = loose(db, &series).await?;
    within.retain(|_, within| within.all.iter().any(|(unit, _)| volumes.contains(unit)));
    let chapters: Vec<i64> = within.keys().copied().collect();
    let open: HashSet<i64> = sqlx::query_scalar(
        "SELECT unit_id FROM progress WHERE completed = 0 AND (fraction > 0 OR page > 0) \
           AND unit_id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(&chapters))
    .fetch_all(&db.reader)
    .await?
    .into_iter()
    .collect();
    let mut going: Vec<(i64, f64, Vec<i64>)> = Vec::new();
    for unit in duplicates::held(db, Which::Units(chapters)).await? {
        let Some(within) = within.get(&unit.unit_id) else {
            continue;
        };
        if unit.keep_both || open.contains(&unit.unit_id) {
            continue;
        }
        let files = unit.copies.iter().filter(|copy| copy.may_go(roots));
        let files: Vec<i64> = files.map(|copy| copy.file.id).collect();
        if files.is_empty() {
            continue;
        }
        match going
            .iter_mut()
            .find(|(series, number, _)| *series == unit.series_id && *number == within.volume)
        {
            Some((.., all)) => all.extend(files),
            None => going.push((unit.series_id, within.volume, files)),
        }
    }
    Ok(going)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, Priority};

    #[test]
    fn the_names_of_the_pages_say_the_chapters() {
        let pages = |name: &str, count: usize| -> Vec<String> {
            (1..=count)
                .map(|n| name.replace('#', &format!("{n:03}")))
                .collect()
        };
        let of = |names: &[Vec<String>]| in_names(names.concat().iter().map(String::as_str));
        assert_eq!(
            of(&[
                pages("Title - c041 (v05) - p# [dig].jpg", 20),
                pages("Title - c041.5 (v05) - p# [dig].jpg", 4),
                pages("Title - c042 (v05) - p# [dig].jpg", 20),
                // A cover with a number is not the chapter, and an extra is not either.
                pages("Title - c043 (v05) - p# [dig].jpg", 1),
                pages("Title - c042x1 (v05) - p# [dig].jpg", 9),
            ]),
            [41.0, 41.5, 42.0]
        );
        assert_eq!(
            of(&[
                pages("Vol 5/Chapter 12 - Rain/#.png", 3),
                pages("Vol 5/Ch.13/#.png", 3)
            ]),
            [12.0, 13.0]
        );
        // Pages without chapters, words that only look like one, and what is no image.
        assert!(
            of(&[
                pages("#.jpg", 200),
                pages("Abc 12 #.jpg", 9),
                pages("Comic#.jpg", 9),
                pages("c012/#.txt", 9)
            ])
            .is_empty()
        );
        // The number nearest to the page.
        assert_eq!(of(&[pages("Area c51/c007/#.jpg", 3)]), [7.0]);
    }

    struct Rig {
        dir: tempfile::TempDir,
        db: Db,
    }

    impl Rig {
        /// Volume 5 (unit 5) says it has the chapters 41 and 42 (units 41, 42). 43 is not in it.
        async fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let db = db::open(&dir.path().join("enten.db")).await.unwrap();
            let rig = Self { dir, db };
            rig.run(
                "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'manga', 'One', 0, 0); \
                 INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 0, 0); \
                 INSERT INTO units (id, series_id, kind, number) VALUES (5, 1, 'volume', 5), (6, 1, 'volume', 6), \
                   (41, 1, 'chapter', 41), (42, 1, 'chapter', 42), (43, 1, 'chapter', 43), (1, 1, 'chapter', 1);",
            )
            .await;
            rig.put(5, 5, "One v05.cbz", 90, "[41, 42]").await;
            for n in [41, 42, 43, 1] {
                rig.put(n, n, &format!("One c{n:03}.cbz"), 10, "").await;
            }
            rig
        }

        async fn run(&self, sql: &str) {
            let sql = sql.to_string();
            let write = self.db.write(Priority::User, move |conn| {
                Box::pin(async move {
                    sqlx::raw_sql(sqlx::AssertSqlSafe(sql))
                        .execute(&mut *conn)
                        .await?;
                    Ok(())
                })
            });
            write.await.unwrap();
        }

        async fn put(&self, id: i64, unit: i64, name: &str, size: usize, chapters: &str) {
            let path = self.dir.path().join("Manga").join(name);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, vec![id as u8; size]).unwrap();
            let query = sqlx::query(
                "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at, inside) VALUES (?1, ?2, ?3, 0, 1, ?4, 0, ?5)",
            )
            .bind(id)
            .bind(path.to_string_lossy().into_owned())
            .bind(size as i64)
            .bind(unit)
            .bind(match chapters {
                "" => "{}".to_string(),
                some => format!("{{\"chapters\": {some}}}"),
            });
            self.db.execute(Priority::User, query).await.unwrap();
        }

        async fn going(&self, units: &[i64]) -> Vec<(i64, f64, Vec<i64>)> {
            let roots = [self.dir.path().join("Manga")];
            going(&self.db, units, &roots, true).await.unwrap()
        }
    }

    #[tokio::test]
    async fn what_a_new_volume_has_goes_and_the_rest_stays() {
        let rig = Rig::new().await;
        assert_eq!(rig.going(&[5]).await, [(1, 5.0, vec![41, 42])]);
        // Only when it is the volume that came.
        assert_eq!(rig.going(&[41, 6]).await, []);
        let plan = duplicates::plan(&rig.db, &[41, 42]).await.unwrap();
        plan.check().await.unwrap();
        assert_eq!(plan.ids(), [41, 42]);
        // The volume and its chapters at once: nothing would be left of them.
        let all = duplicates::plan(&rig.db, &[5, 41]).await;
        assert_eq!(all.unwrap_err().code, "last_copy");
        assert_eq!(
            duplicates::plan(&rig.db, &[43]).await.unwrap_err().code,
            "last_copy"
        );
        // The volume is not whole on the disk any more.
        std::fs::write(rig.dir.path().join("Manga/One v05.cbz"), b"half").unwrap();
        assert_eq!(plan.check().await.unwrap_err().code, "last_copy");
    }

    #[tokio::test]
    async fn what_is_used_stays() {
        for (keeps, going) in [
            (
                "INSERT INTO favorites (mode, kind, ref, created_at) VALUES ('manga', 'series', 1, 0)",
                vec![],
            ),
            (
                "INSERT INTO progress (unit_id, page, pages, fraction, updated_at) VALUES (41, 4, 20, 0.2, 0)",
                vec![42],
            ),
            (
                "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (41, 1, 1, 0)",
                vec![41, 42],
            ),
            (
                "INSERT INTO cleanup_keep (unit_id, created_at) VALUES (42, 0)",
                vec![41],
            ),
            ("UPDATE files SET origin = 'import' WHERE id = 41", vec![42]),
            (
                "UPDATE files SET path = 'C:/elsewhere/One c041.cbz' WHERE id = 41",
                vec![42],
            ),
            // The chapter is of another volume, says AniList.
            ("UPDATE units SET volume = 6 WHERE id = 42", vec![41]),
            (
                "INSERT INTO torrents (id, infohash, name, save_path, state, added_at) VALUES (1, 'aa', 'x', '', 'seeding', 0); \
              INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) VALUES (1, 1, 0, 'x', 1); \
              UPDATE files SET torrent_file_id = 1, torrent_id = 1 WHERE id = 42",
                vec![41],
            ),
            // A volume that counts its own chapters again.
            (
                "UPDATE files SET inside = '{\"chapters\": [1, 41, 42]}' WHERE id = 5",
                vec![],
            ),
            ("UPDATE files SET inside = '{}' WHERE id = 5", vec![]),
        ] {
            let rig = Rig::new().await;
            rig.run(keeps).await;
            let files: Vec<i64> = rig
                .going(&[5])
                .await
                .into_iter()
                .flat_map(|one| one.2)
                .collect();
            assert_eq!(files, going, "{keeps}");
        }
    }

    #[tokio::test]
    async fn duplicates_lists_them_with_their_volume() {
        let rig = Rig::new().await;
        // A volume of images says it with the names of its pages, and 41 is here twice.
        for n in 1..=3 {
            rig.put(60 + n, 6, &format!("One v06/c043 p{n}.jpg"), 5, "")
                .await;
        }
        rig.put(90, 41, "One c041 (1).cbz", 12, "").await;
        let list = duplicates::list(&rig.db, Mode::Manga, false).await.unwrap();
        let short: Vec<_> = list
            .iter()
            .map(|one| {
                let files: Vec<i64> = one.files.iter().map(|file| file.file.id).collect();
                (one.unit_id, one.within, one.keep, files)
            })
            .collect();
        assert_eq!(
            short,
            [
                (41, Some(5.0), 5, vec![90, 41]),
                (42, Some(5.0), 5, vec![42]),
                (43, Some(6.0), 61, vec![43]),
            ]
        );
        assert_eq!(
            duplicates::list(&rig.db, Mode::Anime, false)
                .await
                .unwrap()
                .len(),
            0
        );
        let gone = duplicates::plan(&rig.db, &[41, 90, 43]).await.unwrap();
        gone.check().await.unwrap();
    }
}
