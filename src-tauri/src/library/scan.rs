//! Compares the library folders with the `files` table (`docs/reference/library.md` §3): what is new, what moved, what
//! is gone. It only reads the disk. Matching the new files to a series comes after, in `sorting.rs`.

use std::collections::{BTreeMap, HashSet};
use std::fs::Metadata;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use sqlx::SqliteConnection;

use super::filing::{blocking, count_files, look_at, mtime_of};
use super::layout::{base_of, is_book, is_main, is_page};
use super::names::called;
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids, path_key};
use crate::error::IpcError;
use crate::settings::Mode;

/// Files read and written in one go, so a big first scan shows up bit by bit and never holds the database.
const CHUNK: usize = 32;
/// A folder without a number needs this many images to be a chapter. Fewer are covers.
pub(super) const FEWEST_PAGES: usize = 3;

#[derive(Debug, Clone)]
pub(super) struct Root {
    pub mode: Mode,
    pub path: PathBuf,
}

impl Root {
    /// Through its parts, so every path below it has the separators of this OS.
    pub fn new(mode: Mode, path: &str) -> Self {
        Self {
            mode,
            path: Path::new(path).components().collect(),
        }
    }

    pub fn is(&self, path: &Path) -> bool {
        path_key(&self.path.to_string_lossy()) == path_key(&path.to_string_lossy())
    }

    pub fn holds(&self, key: &str) -> bool {
        inside(key, &path_key(&self.path.to_string_lossy()))
    }

    /// The folder of the library a file is in. With both modes in one folder, `kind` decides: that of the file.
    pub fn of<'a>(roots: &'a [Self], key: &str, kind: Option<Mode>) -> Option<&'a Self> {
        roots
            .iter()
            .filter(|root| root.holds(key))
            .max_by_key(|root| (kind == Some(root.mode), root.path.components().count()))
    }
}

/// What a scan found, by `files.id`.
#[derive(Debug, Default)]
pub(super) struct Report {
    pub added: Vec<i64>,
    /// Files that are somewhere else now. Their rows went with them.
    pub moved: Vec<i64>,
    pub missing: usize,
    /// Files that were missing or have other bytes now.
    pub refreshed: usize,
    pub offline: Vec<Mode>,
    /// The series that have files among these.
    pub series: Vec<i64>,
    /// Files that are gone, or not the same any more. They cannot be shared any more.
    pub lost: Vec<i64>,
    /// A file could not be opened: something is still writing it.
    pub again: bool,
}

impl Report {
    pub fn changed(&self) -> bool {
        self.missing + self.refreshed + self.added.len() + self.moved.len() > 0
    }
}

struct Row {
    id: i64,
    path: String,
    key: String,
    size: i64,
    mtime: i64,
    hash: Option<String>,
    missing: bool,
    series_id: Option<i64>,
}

#[derive(Debug, Clone)]
struct Found {
    path: String,
    size: i64,
    mtime: i64,
    /// An episode, a book or a page of a chapter. Anything else only counts when it has a row.
    wanted: bool,
    page: bool,
    /// The bytes are not on this computer (OneDrive). Reading them would download the file.
    away: bool,
}

/// One pass over all of `roots`.
#[cfg(test)]
pub(super) async fn scan(
    db: &Db,
    roots: &[Root],
    only: Option<Mode>,
    full: bool,
) -> Result<Report, IpcError> {
    scan_in(db, roots, only, full, None).await
}

/// One pass over `roots`. With `only`, just that mode's folder. `full` also notes which files were seen.
///
/// With `within`, only those places are looked at, where something is known to have changed: a file, a folder, or one
/// that is not there any more. Whatever else the library holds is not read and stays as it is. `None` is everywhere.
pub(super) async fn scan_in(
    db: &Db,
    roots: &[Root],
    only: Option<Mode>,
    full: bool,
    within: Option<Vec<PathBuf>>,
) -> Result<Report, IpcError> {
    // Before the walk: a file that arrives in between is then new, and its insert finds the row filing wrote.
    let rows = rows(db).await?;
    let all = roots.to_vec();
    let Looked {
        changed,
        gone,
        fresh,
        seen,
        offline,
    } = blocking(move || Ok(look(&all, rows, only, within.as_deref()))).await?;
    let mut report = Report {
        offline,
        ..Report::default()
    };

    for chunk in changed.chunks(CHUNK) {
        let found: Vec<(Found, bool)> = chunk
            .iter()
            .map(|(row, found)| (found.clone(), !found.page || row.hash.is_some()))
            .collect();
        let hashes = hashes(found, &mut report).await?;
        let mut writes = Vec::new();
        for ((row, _), seen) in chunk.iter().zip(hashes) {
            let Some(seen) = seen else { continue };
            let other = row.hash.is_some() && seen.hash.is_some() && row.hash != seen.hash;
            if other {
                report.lost.push(row.id);
            }
            report.series.extend(row.series_id);
            report.refreshed += 1;
            writes.push(Write::Refresh(row.id, seen));
        }
        write(db, writes).await?;
    }

    let mut gone = gone;
    for chunk in fresh.chunks(CHUNK) {
        let found: Vec<(Found, bool)> = chunk
            .iter()
            .map(|found| {
                let maybe_moved = gone.iter().any(|row| row.size == found.size);
                (found.clone(), !found.page || maybe_moved)
            })
            .collect();
        let hashes = hashes(found, &mut report).await?;
        let mut writes = Vec::new();
        for (found, seen) in chunk.iter().zip(hashes) {
            let Some(seen) = seen else { continue };
            if let Some(row) = take_moved(&mut gone, &seen) {
                report.series.extend(row.series_id);
                writes.push(Write::Move(row.id, seen));
            } else if found.wanted {
                writes.push(Write::Add(seen));
            }
        }
        let done = write(db, writes).await?;
        report.added.extend(done.added);
        report.moved.extend(done.moved);
    }

    let lost: Vec<Row> = gone.into_iter().filter(|row| !row.missing).collect();
    report.missing = lost.len();
    for row in &lost {
        report.series.extend(row.series_id);
        report.lost.push(row.id);
    }
    report.series.sort_unstable();
    report.series.dedup();
    let series = report.series.clone();
    let seen = if full { seen } else { Vec::new() };
    if !lost.is_empty() || !series.is_empty() || !seen.is_empty() {
        let lost: Vec<(i64, String)> = lost.into_iter().map(|row| (row.id, row.path)).collect();
        db.write(Priority::Background, move |conn| {
            Box::pin(async move { finish(conn, lost, series, seen).await })
        })
        .await?;
    }
    Ok(report)
}

async fn finish(
    conn: &mut SqliteConnection,
    lost: Vec<(i64, String)>,
    series: Vec<i64>,
    seen: Vec<i64>,
) -> Result<(), sqlx::Error> {
    let now = now_ms();
    for (id, path) in lost {
        // Filing may have taken the row for another file since.
        sqlx::query(
            "UPDATE files SET missing_at = ?1 WHERE id = ?2 AND path = ?3 AND missing_at IS NULL",
        )
        .bind(now)
        .bind(id)
        .bind(path)
        .execute(&mut *conn)
        .await?;
    }
    for id in series {
        count_files(conn, id).await?;
    }
    if !seen.is_empty() {
        sqlx::query("UPDATE files SET seen_at = ?1 WHERE id IN (SELECT value FROM json_each(?2))")
            .bind(now)
            .bind(json_ids(&seen))
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

async fn rows(db: &Db) -> Result<Vec<Row>, IpcError> {
    type Raw = (
        i64,
        String,
        i64,
        i64,
        Option<String>,
        Option<i64>,
        Option<i64>,
    );
    let rows: Vec<Raw> = sqlx::query_as(
        "SELECT id, path, size_bytes, mtime, hash, missing_at, series_id FROM files ORDER BY id",
    )
    .fetch_all(&db.reader)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(id, path, size, mtime, hash, missing_at, series_id)| Row {
            id,
            key: path_key(&path),
            path,
            size,
            mtime,
            hash,
            missing: missing_at.is_some(),
            series_id,
        })
        .collect())
}

struct Looked {
    /// Back again, or not the same as before.
    changed: Vec<(Row, Found)>,
    /// Not there, now or since an earlier scan.
    gone: Vec<Row>,
    fresh: Vec<Found>,
    seen: Vec<i64>,
    offline: Vec<Mode>,
}

fn look(roots: &[Root], rows: Vec<Row>, only: Option<Mode>, within: Option<&[PathBuf]>) -> Looked {
    let mut files: BTreeMap<String, Found> = BTreeMap::new();
    let mut blind: Vec<String> = Vec::new();
    let mut offline = Vec::new();
    let mut away: Vec<&Path> = Vec::new();
    // The folders that are walked, when they are not all of them. A row outside them is not asked about.
    let mut walked_only: Option<Vec<String>> = within.map(|_| Vec::new());
    let skipped = |root: &Root| only.is_some_and(|mode| mode != root.mode);
    for root in roots.iter().filter(|root| !skipped(root)) {
        let from = match within {
            Some(changed) => starts(root, changed),
            None => vec![root.path.clone()],
        };
        if from.is_empty() {
            continue;
        }
        if let Some(keys) = &mut walked_only {
            keys.extend(
                from.iter()
                    .map(|folder| path_key(&folder.to_string_lossy())),
            );
        }
        let known = rows.iter().any(|row| !row.missing && root.holds(&row.key));
        match walk(root, known, from) {
            Some(walked) => {
                blind.extend(walked.blind);
                for found in walked.files {
                    let wanted = found.wanted;
                    files
                        .entry(path_key(&found.path))
                        .and_modify(|before| before.wanted |= wanted)
                        .or_insert(found);
                }
            }
            None => {
                away.push(&root.path);
                if !offline.contains(&root.mode) {
                    offline.push(root.mode);
                }
            }
        }
    }

    let mut looked = Looked {
        changed: Vec::new(),
        gone: Vec::new(),
        fresh: Vec::new(),
        seen: Vec::new(),
        offline,
    };
    for row in rows {
        let outside = |keys: &Vec<String>| !keys.iter().any(|folder| inside(&row.key, folder));
        if walked_only.as_ref().is_some_and(outside) {
            continue;
        }
        let holders: Vec<&Root> = roots.iter().filter(|root| root.holds(&row.key)).collect();
        let found = match files.remove(&row.key) {
            Some(found) => Some(found),
            None if holders.is_empty() && only.is_some() => continue,
            None if holders
                .iter()
                .any(|root| skipped(root) || away.contains(&root.path.as_path()))
                || blind.iter().any(|folder| inside(&row.key, folder)) =>
            {
                continue;
            }
            // Hidden ones and those outside the folders are asked for one by one.
            None => match std::fs::metadata(&row.path) {
                Ok(meta) if meta.is_file() => {
                    Some(seen_file(row.path.clone(), &meta, false, false))
                }
                Ok(_) => None,
                Err(e) if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => {
                    let reachable = match holders.first() {
                        Some(root) => root.path.is_dir(),
                        None => drive_is_there(Path::new(&row.path)),
                    };
                    if !reachable {
                        continue;
                    }
                    None
                }
                Err(_) => continue,
            },
        };
        match found {
            Some(found) => {
                looked.seen.push(row.id);
                if row.missing || row.size != found.size || row.mtime != found.mtime {
                    looked.changed.push((row, found));
                }
            }
            None => looked.gone.push(row),
        }
    }
    let gone_sizes: HashSet<i64> = looked.gone.iter().map(|row| row.size).collect();
    looked.fresh = files
        .into_values()
        .filter(|found| found.size > 0 && (found.wanted || gone_sizes.contains(&found.size)))
        .collect();
    looked
}

/// False for a path on a drive that is not plugged in.
pub(super) fn drive_is_there(path: &Path) -> bool {
    if cfg!(windows) {
        path.ancestors().last().is_some_and(Path::exists)
    } else {
        // An empty mount point looks like a folder without the file.
        path.parent().is_some_and(Path::exists)
    }
}

/// True when `key` is below the folder `root`. Both are path keys.
pub(super) fn inside(key: &str, root: &str) -> bool {
    key.strip_prefix(root).is_some_and(|rest| {
        root.ends_with(std::path::MAIN_SEPARATOR) || rest.starts_with(std::path::MAIN_SEPARATOR)
    })
}

#[derive(Default)]
struct Walked {
    files: Vec<Found>,
    /// Folders that could not be read. Nothing below them is missing.
    blind: Vec<String>,
}

/// False when a library folder cannot be reached. `known` says that files were there before.
pub(super) fn is_there(folder: &Path, known: bool) -> bool {
    match std::fs::read_dir(folder) {
        // A drive that is not mounted leaves an empty folder behind on Linux and macOS.
        Ok(mut entries) => !(cfg!(unix) && known && entries.next().is_none()),
        // The folder Enten proposes is only made when something is filed.
        Err(e) if e.kind() == ErrorKind::NotFound && !known => {
            folder.parent().is_some_and(Path::is_dir)
        }
        Err(_) => false,
    }
}

/// Where to walk in `root` for what changed at `changed`: a folder itself, and for anything else the nearest folder
/// above it that is there. One inside another is walked with it.
fn starts(root: &Root, changed: &[PathBuf]) -> Vec<PathBuf> {
    let mut found: BTreeMap<String, PathBuf> = BTreeMap::new();
    for path in changed {
        let path: PathBuf = path.components().collect();
        if !root.is(&path) && !root.holds(&path_key(&path.to_string_lossy())) {
            continue;
        }
        // Every path below the folder is built on the way the folder is spelled. One that is spelled another way
        // stands for all of it.
        let mut at = match path.starts_with(&root.path) {
            true => path.as_path(),
            false => root.path.as_path(),
        };
        while at != root.path && !at.is_dir() {
            at = at.parent().unwrap_or(&root.path);
        }
        if through_a_link(&root.path, at) {
            at = &root.path;
        }
        found.insert(path_key(&at.to_string_lossy()), at.to_path_buf());
    }
    let keys: Vec<String> = found.keys().cloned().collect();
    found.retain(|key, _| !keys.iter().any(|other| other != key && inside(key, other)));
    found.into_values().collect()
}

/// True when `folder` is reached through a link below `root`. Only the walk from the top knows which links it follows.
fn through_a_link(root: &Path, folder: &Path) -> bool {
    let is_link = |at: &Path| {
        at.symlink_metadata()
            .is_ok_and(|meta| meta.file_type().is_symlink())
    };
    folder.ancestors().take_while(|at| *at != root).any(is_link)
}

/// Walks `root` from the folders in `from` down: the folder itself for all of it. `None` when the folder cannot be
/// reached. `known` says that files were there before.
fn walk(root: &Root, known: bool, from: Vec<PathBuf>) -> Option<Walked> {
    if !is_there(&root.path, known) {
        return None;
    }
    let mut walked = Walked::default();
    if !root.path.is_dir() {
        return Some(walked);
    }
    let mut linked: Vec<PathBuf> = std::fs::canonicalize(&root.path).into_iter().collect();
    let mut folders = from;
    while let Some(folder) = folders.pop() {
        let Ok(entries) = std::fs::read_dir(&folder) else {
            walked.blind.push(path_key(&folder.to_string_lossy()));
            continue;
        };
        let first = walked.files.len();
        let (mut has_book, mut has_folder) = (false, false);
        for entry in entries {
            let Ok(entry) = entry else {
                walked.blind.push(path_key(&folder.to_string_lossy()));
                break;
            };
            let name = entry.file_name();
            let Some(name) = name.to_str().filter(|name| !is_hidden(name)) else {
                continue;
            };
            let path = entry.path();
            let link = entry.file_type().is_ok_and(|kind| kind.is_symlink());
            let meta = if link {
                std::fs::metadata(&path)
            } else {
                entry.metadata()
            };
            let Ok(meta) = meta else { continue };
            if meta.is_dir() {
                has_folder = true;
                if !link || leads_elsewhere(&path, &mut linked) {
                    folders.push(path);
                }
                continue;
            }
            has_book |= is_book(name);
            let page = root.mode == Mode::Manga && is_page(name);
            let wanted = is_main(root.mode, name);
            let path = path.to_string_lossy().into_owned();
            walked.files.push(seen_file(path, &meta, wanted, page));
        }
        let pages = walked.files[first..].iter().filter(|f| f.page).count();
        if pages > 0 && !has_book && folder != root.path {
            let numbered = || {
                let below = folder.strip_prefix(&root.path).unwrap_or(&folder);
                called(root.mode, &below.to_string_lossy()).unit.is_some()
            };
            if (pages >= FEWEST_PAGES && !has_folder) || numbered() {
                for found in &mut walked.files[first..] {
                    found.wanted |= found.page;
                }
            }
        }
    }
    Some(walked)
}

/// Hidden and system folders, and the copies filing has not finished (`.enten-7.part`).
pub(super) fn is_hidden(name: &str) -> bool {
    name.starts_with('.')
        || name.eq_ignore_ascii_case("$RECYCLE.BIN")
        || name.eq_ignore_ascii_case("System Volume Information")
}

/// True once for each place outside the ones already walked: a link to a folder above itself has no end.
fn leads_elsewhere(link: &Path, linked: &mut Vec<PathBuf>) -> bool {
    let Ok(target) = std::fs::canonicalize(link) else {
        return false;
    };
    let new = !linked
        .iter()
        .any(|seen| target.starts_with(seen) || seen.starts_with(&target));
    if new {
        linked.push(target);
    }
    new
}

fn seen_file(path: String, meta: &Metadata, wanted: bool, page: bool) -> Found {
    Found {
        path,
        size: meta.len() as i64,
        mtime: mtime_of(meta),
        wanted,
        page,
        away: is_away(meta),
    }
}

#[cfg(windows)]
pub(crate) fn is_away(meta: &Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const OFFLINE: u32 = 0x1000;
    const RECALL_ON_OPEN: u32 = 0x4_0000;
    const RECALL_ON_DATA_ACCESS: u32 = 0x40_0000;
    meta.file_attributes() & (OFFLINE | RECALL_ON_OPEN | RECALL_ON_DATA_ACCESS) != 0
}

#[cfg(not(windows))]
pub(crate) fn is_away(_: &Metadata) -> bool {
    false
}

/// What goes in the row.
struct Seen {
    path: String,
    size: i64,
    mtime: i64,
    hash: Option<String>,
}

/// Reads the files that need a hash. `None` for one that cannot be opened now.
async fn hashes(
    files: Vec<(Found, bool)>,
    report: &mut Report,
) -> Result<Vec<Option<Seen>>, IpcError> {
    let seen = blocking(move || {
        Ok(files
            .into_iter()
            .map(|(found, hash)| {
                if !hash || found.away {
                    return Some(Seen {
                        path: found.path,
                        size: found.size,
                        mtime: found.mtime,
                        hash: None,
                    });
                }
                let seen = look_at(Path::new(&found.path)).ok()?;
                Some(Seen {
                    path: found.path,
                    size: seen.size,
                    mtime: seen.mtime,
                    hash: Some(seen.hash),
                })
            })
            .collect::<Vec<_>>())
    })
    .await?;
    report.again |= seen.iter().any(Option::is_none);
    Ok(seen)
}

/// The row of the file that is at `seen` now. The same bytes; without a hash, the same name, size and time.
fn take_moved(gone: &mut Vec<Row>, seen: &Seen) -> Option<Row> {
    let same_name = |row: &Row| base_of(&row.key) == base_of(&path_key(&seen.path));
    let same = |row: &Row| {
        row.size == seen.size
            && match (&row.hash, &seen.hash) {
                (Some(a), Some(b)) => a == b,
                _ => row.mtime == seen.mtime && same_name(row),
            }
    };
    let at = gone
        .iter()
        .position(|row| same(row) && same_name(row))
        .or_else(|| gone.iter().position(same))?;
    Some(gone.remove(at))
}

enum Write {
    Add(Seen),
    Move(i64, Seen),
    Refresh(i64, Seen),
}

#[derive(Default)]
struct Written {
    added: Vec<i64>,
    moved: Vec<i64>,
}

async fn write(db: &Db, writes: Vec<Write>) -> Result<Written, IpcError> {
    if writes.is_empty() {
        return Ok(Written::default());
    }
    let written = db
        .write(Priority::Background, move |conn| {
            Box::pin(async move {
                let mut written = Written::default();
                for write in writes {
                    match write {
                        Write::Add(seen) => written.added.extend(add(conn, seen).await?),
                        Write::Move(id, seen) => {
                            if place(conn, id, seen).await? {
                                written.moved.push(id);
                            }
                        }
                        Write::Refresh(id, seen) => {
                            place(conn, id, seen).await?;
                        }
                    }
                }
                Ok(written)
            })
        })
        .await?;
    Ok(written)
}

/// `None` when filing has just written that row itself.
async fn add(conn: &mut SqliteConnection, seen: Seen) -> Result<Option<i64>, sqlx::Error> {
    sqlx::query_scalar(
        "INSERT INTO files (path, size_bytes, mtime, hash, origin, seen_at) VALUES (?1, ?2, ?3, ?4, 'manual', ?5) \
         ON CONFLICT (path) DO NOTHING RETURNING id",
    )
    .bind(seen.path)
    .bind(seen.size)
    .bind(seen.mtime)
    .bind(seen.hash)
    .bind(now_ms())
    .fetch_optional(conn)
    .await
}

/// Puts a row at a path. False when another row is there already.
async fn place(conn: &mut SqliteConnection, id: i64, seen: Seen) -> Result<bool, sqlx::Error> {
    let done = sqlx::query(
        "UPDATE OR IGNORE files SET path = ?2, size_bytes = ?3, mtime = ?4, hash = COALESCE(?5, hash), seen_at = ?6, \
                inside = CASE WHEN size_bytes = ?3 AND (?5 IS NULL OR hash IS ?5) THEN inside END, missing_at = NULL WHERE id = ?1",
    )
    .bind(id)
    .bind(seen.path)
    .bind(seen.size)
    .bind(seen.mtime)
    .bind(seen.hash)
    .bind(now_ms())
    .execute(conn)
    .await?;
    Ok(done.rows_affected() > 0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    struct Rig {
        dir: tempfile::TempDir,
        db: Db,
        roots: [Root; 2],
    }

    impl Rig {
        async fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let db = db::open(&dir.path().join("enten.db")).await.unwrap();
            let root = |mode, name: &str| {
                let path = dir.path().join(name);
                std::fs::create_dir_all(&path).unwrap();
                Root::new(mode, &path.to_string_lossy())
            };
            let roots = [root(Mode::Anime, "Anime"), root(Mode::Manga, "Manga")];
            Self { dir, db, roots }
        }

        fn put(&self, path: &str, bytes: &[u8]) -> PathBuf {
            let path = self.dir.path().join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, bytes).unwrap();
            path
        }

        async fn scan(&self) -> Report {
            scan(&self.db, &self.roots, None, true).await.unwrap()
        }

        /// Every row as its path below the test folder and whether it is missing.
        async fn rows(&self) -> Vec<(i64, String, bool)> {
            let rows: Vec<(i64, String, Option<i64>)> =
                sqlx::query_as("SELECT id, path, missing_at FROM files ORDER BY path")
                    .fetch_all(&self.db.reader)
                    .await
                    .unwrap();
            rows.into_iter()
                .map(|(id, path, missing)| {
                    let below = Path::new(&path).strip_prefix(self.dir.path()).unwrap();
                    let below = below.to_string_lossy().replace('\\', "/");
                    (id, below, missing.is_some())
                })
                .collect()
        }

        async fn paths(&self) -> Vec<String> {
            self.rows().await.into_iter().map(|row| row.1).collect()
        }

        /// A look at these places only, the way the watchers ask for it.
        async fn scan_in(&self, within: &[&str]) -> Report {
            let within = within.iter().map(|one| self.dir.path().join(one)).collect();
            scan_in(&self.db, &self.roots, None, false, Some(within))
                .await
                .unwrap()
        }
    }

    #[tokio::test]
    async fn a_look_at_one_place_leaves_the_rest_as_it_is() {
        let rig = Rig::new().await;
        rig.put("Anime/a/01.mkv", b"one");
        let far = rig.put("Anime/b/01.mkv", b"far");
        rig.put("Manga/S/c001/1.jpg", b"page");
        rig.scan().await;

        // Something changes in two places, and only one of them is named.
        rig.put("Anime/a/02.mkv", b"two");
        rig.put("Anime/b/02.mkv", b"new and far");
        std::fs::remove_file(&far).unwrap();
        let report = rig.scan_in(&["Anime/a/02.mkv"]).await;
        assert_eq!((report.added.len(), report.missing), (1, 0));
        assert_eq!(
            rig.rows()
                .await
                .into_iter()
                .map(|row| (row.1, row.2))
                .collect::<Vec<_>>(),
            [
                ("Anime/a/01.mkv".to_string(), false),
                ("Anime/a/02.mkv".to_string(), false),
                ("Anime/b/01.mkv".to_string(), false),
                ("Manga/S/c001/1.jpg".to_string(), false),
            ]
        );
        assert!(!rig.scan_in(&["Anime/a"]).await.changed());
        // A place outside the library says nothing.
        assert!(!rig.scan_in(&["Elsewhere/x.mkv"]).await.changed());

        // The other place, by its folder. The same answer as a look at everything.
        let report = rig.scan_in(&["Anime/b"]).await;
        assert_eq!((report.added.len(), report.missing), (1, 1));
        assert!(!rig.scan().await.changed());
    }

    #[tokio::test]
    async fn a_look_at_two_places_finds_what_moved_between_them() {
        let rig = Rig::new().await;
        let one = rig.put("Anime/a/s1/01.mkv", b"one");
        rig.put("Anime/a/s1/02.mkv", b"two");
        rig.put("Manga/S/c001/1.jpg", b"page");
        rig.put("Manga/S/c001/2.jpg", b"page two");
        rig.put("Manga/S/c001/3.jpg", b"page three");
        rig.scan().await;
        let before = rig.rows().await;

        // A file goes to a new folder, and a folder gets another name: what is gone is named with what is new.
        std::fs::create_dir_all(rig.dir.path().join("Anime/b")).unwrap();
        std::fs::rename(&one, rig.dir.path().join("Anime/b/01.mkv")).unwrap();
        std::fs::rename(
            rig.dir.path().join("Manga/S/c001"),
            rig.dir.path().join("Manga/S/c002"),
        )
        .unwrap();
        let report = rig
            .scan_in(&[
                "Anime/a/s1/01.mkv",
                "Anime/b/01.mkv",
                "Manga/S/c001",
                "Manga/S/c002",
            ])
            .await;
        assert_eq!(
            (report.moved.len(), report.missing, report.added.len()),
            (4, 0, 0)
        );
        let mut ids: Vec<i64> = rig.rows().await.into_iter().map(|row| row.0).collect();
        ids.sort_unstable();
        assert_eq!(ids, before.iter().map(|row| row.0).collect::<Vec<_>>());
        assert_eq!(
            rig.paths().await,
            [
                "Anime/a/s1/02.mkv",
                "Anime/b/01.mkv",
                "Manga/S/c002/1.jpg",
                "Manga/S/c002/2.jpg",
                "Manga/S/c002/3.jpg"
            ]
        );
        assert!(!rig.scan().await.changed());

        // A whole folder goes, with the folder it was in: the nearest one that is left is looked at.
        std::fs::remove_dir_all(rig.dir.path().join("Manga/S")).unwrap();
        let report = rig.scan_in(&["Manga/S/c002/1.jpg", "Manga/S/c002"]).await;
        assert_eq!(report.missing, 3);
        assert!(!rig.scan().await.changed());
    }

    #[tokio::test]
    async fn new_pages_are_a_chapter_in_a_look_at_their_folder_too() {
        let rig = Rig::new().await;
        rig.put("Manga/S/v01.cbz", b"book");
        rig.scan().await;
        for page in ["1.jpg", "2.jpg", "3.jpg"] {
            rig.put(&format!("Manga/S/Extra/{page}"), page.as_bytes());
        }
        // Beside a book they are its covers, here as everywhere.
        rig.put("Manga/S/cover.jpg", b"cover");
        let report = rig.scan_in(&["Manga/S/Extra", "Manga/S/cover.jpg"]).await;
        assert_eq!(report.added.len(), 3);
        assert!(!rig.scan().await.changed());
    }

    #[test]
    fn a_look_starts_at_the_folders_that_are_there() {
        let dir = tempfile::tempdir().unwrap();
        let top = dir.path().join("Anime");
        std::fs::create_dir_all(top.join("a").join("s1")).unwrap();
        std::fs::create_dir_all(top.join("b")).unwrap();
        std::fs::write(top.join("b").join("1.mkv"), b"x").unwrap();
        let root = Root::new(Mode::Anime, &top.to_string_lossy());
        let at = |changed: &[PathBuf]| starts(&root, changed);
        // A folder itself, the folder of a file, and the nearest one that is left of what is gone.
        assert_eq!(at(&[top.join("a").join("s1")]), [top.join("a").join("s1")]);
        assert_eq!(at(&[top.join("b").join("1.mkv")]), [top.join("b")]);
        assert_eq!(
            at(&[top.join("a").join("gone").join("1.mkv")]),
            [top.join("a")]
        );
        // One inside another is walked with it, and the same one once.
        let both = [top.join("a").join("s1"), top.join("a"), top.join("a")];
        assert_eq!(at(&both), [top.join("a")]);
        let whole = std::slice::from_ref(&top);
        assert_eq!(at(&[top.join("gone.mkv"), top.join("b")]), whole);
        assert!(at(&[dir.path().join("Manga").join("x")]).is_empty());
    }

    #[tokio::test]
    async fn new_files_get_a_row_and_a_second_scan_changes_nothing() {
        let rig = Rig::new().await;
        rig.put("Anime/Frieren/01.mkv", b"one");
        rig.put("Anime/Frieren/notes.txt", b"text");
        rig.put("Anime/Frieren/cover.jpg", b"cover");
        rig.put("Anime/Frieren/.enten-3.part", b"half");
        rig.put("Anime/.trash/old.mkv", b"hidden");
        rig.put("Anime/empty.mkv", b"");
        rig.put("Manga/Berserk/v01.cbz", b"book");
        rig.put("Manga/Berserk/film.mkv", b"not manga");
        let first = rig.scan().await;
        assert_eq!(first.added.len(), 2);
        assert_eq!(
            rig.paths().await,
            ["Anime/Frieren/01.mkv", "Manga/Berserk/v01.cbz"]
        );
        let origin: Vec<String> = sqlx::query_scalar("SELECT DISTINCT origin FROM files")
            .fetch_all(&rig.db.reader)
            .await
            .unwrap();
        assert_eq!(origin, ["manual"]);
        assert!(!rig.scan().await.changed());
    }

    #[tokio::test]
    async fn images_are_pages_only_when_their_folder_is_a_chapter() {
        let rig = Rig::new().await;
        for page in ["001.jpg", "002.jpg"] {
            rig.put(
                &format!("Manga/Witch Hat/Chapters/c012/{page}"),
                page.as_bytes(),
            );
            rig.put(&format!("Manga/One Shot/{page}"), page.as_bytes());
        }
        rig.put("Manga/One Shot/003.jpg", b"3");
        rig.put("Manga/Witch Hat/cover.jpg", b"cover");
        for name in ["a.jpg", "b.jpg", "c.jpg", "v01.cbz"] {
            rig.put(&format!("Manga/Berserk/{name}"), name.as_bytes());
        }
        rig.put("Manga/loose.jpg", b"x");
        rig.scan().await;
        assert_eq!(
            rig.paths().await,
            [
                "Manga/Berserk/v01.cbz",
                "Manga/One Shot/001.jpg",
                "Manga/One Shot/002.jpg",
                "Manga/One Shot/003.jpg",
                "Manga/Witch Hat/Chapters/c012/001.jpg",
                "Manga/Witch Hat/Chapters/c012/002.jpg",
            ]
        );
    }

    #[tokio::test]
    async fn a_moved_file_keeps_its_row_and_a_lost_one_is_marked() {
        let rig = Rig::new().await;
        let one = rig.put("Anime/a/01.mkv", b"one");
        let two = rig.put("Anime/a/02.mkv", b"two");
        rig.put("Manga/S/c001/1.jpg", b"page");
        rig.scan().await;
        let before = rig.rows().await;

        std::fs::create_dir_all(rig.dir.path().join("Anime/b")).unwrap();
        std::fs::rename(&one, rig.dir.path().join("Anime/b/other name.mkv")).unwrap();
        std::fs::rename(
            rig.dir.path().join("Manga/S/c001"),
            rig.dir.path().join("Manga/S/c002"),
        )
        .unwrap();
        std::fs::remove_file(&two).unwrap();
        let report = rig.scan().await;
        assert_eq!(
            (report.moved.len(), report.missing, report.added.len()),
            (2, 1, 0)
        );
        assert_eq!(
            rig.rows().await,
            [
                (before[1].0, "Anime/a/02.mkv".to_string(), true),
                (before[0].0, "Anime/b/other name.mkv".to_string(), false),
                (before[2].0, "Manga/S/c002/1.jpg".to_string(), false),
            ]
        );
        // Still gone: nothing new to say.
        assert!(!rig.scan().await.changed());

        // It comes back somewhere else.
        rig.put("Anime/c/02.mkv", b"two");
        assert_eq!(rig.scan().await.moved, [before[1].0]);
        assert_eq!(rig.rows().await.len(), 3);
    }

    #[tokio::test]
    async fn a_copy_is_a_new_file() {
        let rig = Rig::new().await;
        rig.put("Anime/01.mkv", b"one");
        rig.scan().await;
        rig.put("Anime/copy/01.mkv", b"one");
        let report = rig.scan().await;
        assert_eq!((report.added.len(), report.moved.len()), (1, 0));
    }

    #[tokio::test]
    async fn a_folder_that_is_not_there_loses_nothing() {
        let rig = Rig::new().await;
        rig.put("Anime/01.mkv", b"one");
        rig.put("Manga/v01.cbz", b"book");
        rig.scan().await;
        std::fs::rename(rig.dir.path().join("Anime"), rig.dir.path().join("away")).unwrap();
        std::fs::remove_file(rig.dir.path().join("Manga/v01.cbz")).unwrap();
        // An empty folder on Linux and macOS could be a drive that is not mounted.
        rig.put("Manga/readme.txt", b"text");
        let report = rig.scan().await;
        assert_eq!(report.offline, [Mode::Anime]);
        assert_eq!(report.missing, 1);
        let missing: Vec<bool> = rig.rows().await.into_iter().map(|row| row.2).collect();
        assert_eq!(missing, [false, true]);
        std::fs::rename(rig.dir.path().join("away"), rig.dir.path().join("Anime")).unwrap();
        assert!(!rig.scan().await.changed());
    }

    #[tokio::test]
    async fn a_folder_never_made_is_empty_and_not_offline() {
        let rig = Rig::new().await;
        std::fs::remove_dir(rig.dir.path().join("Manga")).unwrap();
        assert!(rig.scan().await.offline.is_empty());
    }

    #[tokio::test]
    async fn one_mode_leaves_the_other_alone() {
        let rig = Rig::new().await;
        let film = rig.put("Anime/01.mkv", b"one");
        rig.put("Manga/v01.cbz", b"book");
        rig.scan().await;
        std::fs::remove_file(film).unwrap();
        rig.put("Anime/02.mkv", b"two");
        let report = scan(&rig.db, &rig.roots, Some(Mode::Manga), true)
            .await
            .unwrap();
        assert!(!report.changed());
        assert_eq!(rig.scan().await.missing, 1);
    }

    #[tokio::test]
    async fn a_file_that_filing_is_moving_is_not_taken() {
        let rig = Rig::new().await;
        // Filing wrote its row, and the file is still on its way.
        let target = rig.roots[0].path.join("Frieren").join("01.mkv");
        let insert = sqlx::query(
            "INSERT INTO files (path, size_bytes, mtime, origin, seen_at, missing_at) VALUES (?1, 0, 0, 'download', 1, 1)",
        )
        .bind(target.to_string_lossy().into_owned());
        rig.db.execute(Priority::User, insert).await.unwrap();
        assert!(!rig.scan().await.changed());
        // It arrives while the scan looks at the folder.
        rig.put("Anime/Frieren/01.mkv", b"one");
        let report = rig.scan().await;
        assert!(report.added.is_empty());
        let rows: Vec<(String, Option<i64>)> =
            sqlx::query_as("SELECT origin, missing_at FROM files")
                .fetch_all(&rig.db.reader)
                .await
                .unwrap();
        assert_eq!(rows, [("download".to_string(), None)]);
    }

    #[tokio::test]
    async fn a_changed_or_lost_file_ends_the_sharing_of_its_torrent() {
        let rig = Rig::new().await;
        for name in ["1.mkv", "2.mkv", "3.mkv"] {
            rig.put(&format!("Anime/{name}"), name.as_bytes());
        }
        rig.scan().await;
        rig.db
            .write(Priority::User, |conn| {
                Box::pin(async move {
                    sqlx::raw_sql(
                        "INSERT INTO torrents (id, infohash, name, magnet, save_path, state, added_at) \
                           VALUES (1, 'aa', 't', '', '', 'completed', 1); \
                         INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) \
                           SELECT id, 1, id, path, 5 FROM files; \
                         UPDATE files SET torrent_file_id = id",
                    )
                    .execute(&mut *conn)
                    .await?;
                    Ok(())
                })
            })
            .await
            .unwrap();
        let ids: Vec<i64> = rig.rows().await.into_iter().map(|row| row.0).collect();
        rig.put("Anime/1.mkv", b"other bytes");
        std::fs::remove_file(rig.dir.path().join("Anime/2.mkv")).unwrap();
        std::fs::rename(
            rig.dir.path().join("Anime/3.mkv"),
            rig.dir.path().join("Anime/three.mkv"),
        )
        .unwrap();
        let report = rig.scan().await;
        assert_eq!(report.lost, [ids[0], ids[1]]);
        assert_eq!(report.moved, [ids[2]]);
    }

    #[test]
    fn a_folder_is_not_inside_one_that_only_starts_the_same() {
        let sep = std::path::MAIN_SEPARATOR;
        assert!(inside(&format!("a{sep}b"), "a"));
        assert!(!inside(&format!("ab{sep}c"), "a"));
        assert!(inside(&format!("d:{sep}x"), &format!("d:{sep}")));
    }
}
