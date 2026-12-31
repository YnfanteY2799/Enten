//! Moves the files of a finished download into the library (`docs/reference/library.md` §1).
//!
//! Each file gets its `files` row, marked missing, before it moves, and loses the mark once it is there.
//! A crash in between leaves enough to finish the move on the next start, and nothing that looks filed is not.

use std::fs::{File, Metadata};
use std::io::{ErrorKind, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use sha2::{Digest, Sha256};
use sqlx::SqliteConnection;

use super::inside::{self, Inside};
use super::layout::{Place, SeriesName, UnitRef, layout_told};
use super::merging::landed;
use super::naming::Names;
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::engine::disk;
use crate::error::IpcError;
use crate::series::parts::Rules;
use crate::settings::{Mode, Storage};

/// The fast hash reads this much of each end of a file.
const HASH_EDGE: u64 = 1024 * 1024;

/// The download the files came with.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum From {
    Torrent(i64),
    Direct(i64),
    /// No row any more: the user took the download off the list and kept its files.
    Nowhere,
}

pub struct Incoming {
    /// Its path inside the release.
    pub path: String,
    /// `None` for a direct download, and for a chapter Enten packed: the torrent has its images, not this file.
    pub torrent_file_id: Option<i64>,
}

pub struct Release<'a> {
    pub mode: Mode,
    pub name: &'a str,
    pub from: From,
    /// Where the files are now.
    pub folder: &'a Path,
    pub files: Vec<Incoming>,
    /// Chapters made of images go in as one CBZ each.
    pub pack: bool,
}

#[derive(Debug, Default, PartialEq)]
pub struct Filed {
    pub series_id: Option<i64>,
    pub unit_ids: Vec<i64>,
}

/// Files a whole release under `root`, the mode's folder. Files that are in the library already are left alone,
/// so calling it again finishes what an earlier call started. `told` is what each file says about itself.
pub(super) async fn file(
    db: &Db,
    root: &Path,
    storage: &Storage,
    series: Option<&SeriesName>,
    release: Release<'_>,
    told: &[Option<Inside>],
    names: &Names,
) -> Result<Filed, IpcError> {
    let files: Vec<String> = release.files.iter().map(|file| file.path.clone()).collect();
    let root_len = root.as_os_str().len();
    let places = layout_told(
        release.mode,
        series,
        release.name,
        &files,
        told,
        names,
        root_len,
    );
    let mut unit_ids = Vec::new();
    for (incoming, place) in release.files.iter().zip(places) {
        let source = crate::safety::contained_path(release.folder, &incoming.path)
            .ok_or_else(|| failed("bad_path"))?;
        let filed = file_one(
            db,
            root,
            storage,
            series,
            release.from,
            incoming,
            &source,
            place,
        )
        .await?;
        for id in filed {
            if !unit_ids.contains(&id) {
                unit_ids.push(id);
            }
        }
    }
    let series_id = match series.map(|series| series.id) {
        Some(id) => Some(join_with(db, id, unit_ids.clone()).await?),
        None => None,
    };
    Ok(Filed {
        series_id,
        unit_ids,
    })
}

/// Puts the series on the shelf that these units are of: with a series that is part of another one that is not `id`.
/// Answers with the one that has most to do with them.
async fn join_with(db: &Db, id: i64, unit_ids: Vec<i64>) -> Result<i64, IpcError> {
    let joined = db
        .write(Priority::User, move |conn| {
            Box::pin(async move { join_units(conn, id, &unit_ids).await })
        })
        .await?;
    Ok(joined)
}

async fn join_units(
    conn: &mut SqliteConnection,
    id: i64,
    unit_ids: &[i64],
) -> Result<i64, sqlx::Error> {
    let of: Vec<i64> = sqlx::query_scalar(
        "SELECT series_id FROM units WHERE id IN (SELECT value FROM json_each(?1)) GROUP BY series_id ORDER BY COUNT(*) DESC",
    )
    .bind(crate::db::json_ids(unit_ids))
    .fetch_all(&mut *conn)
    .await?;
    let first = match of.first() {
        Some(&first) => first,
        None => Rules::read(conn).await?.whole(id),
    };
    for id in of.into_iter().filter(|id| *id != first) {
        join_library(conn, id).await?;
    }
    join_library(conn, first).await?;
    Ok(first)
}

/// Gives every file of a release its row where it lies. A file that has a series already keeps it.
pub(super) async fn link(
    db: &Db,
    series: &SeriesName,
    release: Release<'_>,
    told: &[Option<Inside>],
) -> Result<Filed, IpcError> {
    let names: Vec<String> = release.files.iter().map(|file| file.path.clone()).collect();
    // Only the units are read: these files stay where they are.
    let places = layout_told(
        release.mode,
        Some(series),
        release.name,
        &names,
        told,
        &Names::default(),
        0,
    );
    let mut paths = Vec::with_capacity(names.len());
    for name in &names {
        let path = crate::safety::contained_path(release.folder, name)
            .ok_or_else(|| failed("bad_path"))?;
        paths.push(path);
    }
    let looked = blocking(move || {
        paths
            .into_iter()
            .map(|path| Ok((look_at(&path)?, path)))
            .collect::<std::io::Result<Vec<_>>>()
    })
    .await?;
    let torrent_id = match release.from {
        From::Torrent(id) => Some(id),
        _ => None,
    };
    let rows: Vec<_> = release
        .files
        .into_iter()
        .zip(places)
        .zip(looked)
        .map(|((file, place), (seen, path))| (file.torrent_file_id, place, seen, path))
        .collect();
    let series_id = series.id;
    let (ids, unit_ids, series_id) = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let mut all = Vec::new();
                let mut ids: Vec<i64> = Vec::new();
                let rules = Rules::read(conn).await?;
                for (torrent_file_id, place, seen, path) in rows {
                    let (series_id, unit) = landed(&rules, series_id, place.unit);
                    let units = match &unit {
                        Some(unit) => ensure_units(conn, series_id, unit).await?,
                        None => Vec::new(),
                    };
                    let id = sqlx::query_scalar(
                        "INSERT INTO files (path, size_bytes, mtime, hash, series_id, unit_id, unit_to, torrent_id, torrent_file_id, \
                                            quality, origin, seen_at) \
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, (SELECT id FROM torrents WHERE id = ?8), \
                                 (SELECT id FROM torrent_files WHERE id = ?9), ?10, 'import', ?11) \
                         ON CONFLICT (path) DO UPDATE SET size_bytes = excluded.size_bytes, mtime = excluded.mtime, hash = excluded.hash, \
                           unit_id = CASE WHEN series_id IS NULL THEN excluded.unit_id ELSE unit_id END, \
                           unit_to = CASE WHEN series_id IS NULL THEN excluded.unit_to ELSE unit_to END, \
                           series_id = COALESCE(series_id, excluded.series_id), quality = COALESCE(quality, excluded.quality), \
                           torrent_id = excluded.torrent_id, torrent_file_id = excluded.torrent_file_id, missing_at = NULL \
                         RETURNING id",
                    )
                    .bind(path.to_string_lossy().into_owned())
                    .bind(seen.size)
                    .bind(seen.mtime)
                    .bind(seen.hash)
                    .bind(series_id)
                    .bind(units.first())
                    .bind(unit.and_then(|unit| unit.to))
                    .bind(torrent_id)
                    .bind(torrent_file_id)
                    .bind(place.quality)
                    .bind(now_ms())
                    .fetch_one(&mut *conn)
                    .await?;
                    ids.push(id);
                    all.extend(units);
                }
                let series_id = join_units(conn, series_id, &all).await?;
                Ok((ids, all, series_id))
            })
        })
        .await?;
    inside::read(db, Some(&ids)).await?;
    Ok(Filed {
        series_id: Some(series_id),
        unit_ids,
    })
}

#[allow(clippy::too_many_arguments)]
async fn file_one(
    db: &Db,
    root: &Path,
    storage: &Storage,
    series: Option<&SeriesName>,
    from: From,
    incoming: &Incoming,
    source: &Path,
    place: Place,
) -> Result<Vec<i64>, IpcError> {
    let here = source.is_file();
    // Through its parts, so the path has the separators of this OS.
    let wanted: PathBuf = root.join(&place.path).components().collect();
    let started = match (from, incoming.torrent_file_id) {
        (From::Torrent(id), None) if here => packed_before(db, id, source, &wanted).await?,
        (_, torrent_file_id) => started(db, from, torrent_file_id).await?,
    };
    let (file_id, target, unit_ids) = match started {
        Some(row) if row.there => return units_of(db, row.id).await,
        Some(row) => (row.id, PathBuf::from(row.path), None),
        None if !here => return Err(failed("file_missing")),
        None => {
            let target = free_path(wanted);
            let row = Reserve {
                path: target.to_string_lossy().into_owned(),
                from,
                torrent_file_id: incoming.torrent_file_id,
                series_id: series.map(|series| series.id),
                unit: place.unit,
                quality: place.quality,
            };
            let (id, units) = db
                .write(Priority::User, move |conn| {
                    Box::pin(async move { reserve(conn, row).await })
                })
                .await?;
            (id, target, Some(units))
        }
    };
    if here {
        if let Err(e) = move_file(source, &target, root, storage, file_id).await {
            // Still in quarantine: the library must not list it. A lost file that comes back stays known as lost.
            let query = sqlx::query("DELETE FROM files WHERE id = ?1 AND (?2 OR size_bytes = 0)")
                .bind(file_id)
                .bind(unit_ids.is_some());
            db.execute(Priority::User, query).await?;
            return Err(e);
        }
    } else if !target.is_file() {
        return Err(failed("file_missing"));
    }
    if !arrived(db, file_id, &target).await? {
        // The user removed the download with its files while this one was moving.
        let _ = std::fs::remove_file(&target);
        return Err(failed("removed"));
    }
    match unit_ids {
        Some(ids) => Ok(ids),
        None => units_of(db, file_id).await,
    }
}

struct Started {
    id: i64,
    path: String,
    there: bool,
}

/// The row of an earlier try.
async fn started(
    db: &Db,
    from: From,
    torrent_file_id: Option<i64>,
) -> Result<Option<Started>, IpcError> {
    let row: Option<(i64, String, Option<i64>)> = match (from, torrent_file_id) {
        (From::Direct(id), _) => {
            sqlx::query_as(
                "SELECT f.id, f.path, f.missing_at FROM http_transfers h JOIN files f ON f.id = h.file_id \
                 WHERE h.id = ?1",
            )
            .bind(id)
            .fetch_optional(&db.reader)
            .await?
        }
        (_, Some(id)) => {
            sqlx::query_as("SELECT id, path, missing_at FROM files WHERE torrent_file_id = ?1")
                .bind(id)
                .fetch_optional(&db.reader)
                .await?
        }
        _ => None,
    };
    Ok(row.map(|(id, path, missing_at)| Started {
        id,
        path,
        there: missing_at.is_none(),
    }))
}

/// The row of a chapter that an earlier try packed: it is there with the same content, or it was on its way to `wanted`.
async fn packed_before(
    db: &Db,
    torrent_id: i64,
    source: &Path,
    wanted: &Path,
) -> Result<Option<Started>, IpcError> {
    let path = source.to_path_buf();
    let seen = blocking(move || look_at(&path)).await?;
    let row: Option<(i64, String, Option<i64>)> = sqlx::query_as(
        "SELECT id, path, missing_at FROM files WHERE torrent_id = ?1 AND torrent_file_id IS NULL \
           AND (missing_at IS NULL AND hash = ?2 OR missing_at IS NOT NULL AND size_bytes = 0 AND path = ?3) \
         ORDER BY missing_at IS NOT NULL LIMIT 1",
    )
    .bind(torrent_id)
    .bind(seen.hash)
    .bind(wanted.to_string_lossy().into_owned())
    .fetch_optional(&db.reader)
    .await?;
    Ok(row.map(|(id, path, missing_at)| Started {
        id,
        path,
        there: missing_at.is_none(),
    }))
}

pub(super) async fn units_of(db: &Db, file_id: i64) -> Result<Vec<i64>, IpcError> {
    let ids = sqlx::query_scalar(
        "SELECT u.id FROM files f JOIN units first ON first.id = f.unit_id \
         JOIN units u ON u.series_id = first.series_id AND u.kind = first.kind \
           AND u.number BETWEEN first.number AND COALESCE(f.unit_to, first.number) \
         WHERE f.id = ?1 ORDER BY u.number",
    )
    .bind(file_id)
    .fetch_all(&db.reader)
    .await?;
    Ok(ids)
}

struct Reserve {
    path: String,
    from: From,
    torrent_file_id: Option<i64>,
    series_id: Option<i64>,
    unit: Option<UnitRef>,
    quality: Option<String>,
}

/// Writes the row of a file that is about to move, and the units it holds. A row left by a file that is no longer on
/// disk at that path is taken over.
async fn reserve(
    conn: &mut SqliteConnection,
    row: Reserve,
) -> Result<(i64, Vec<i64>), sqlx::Error> {
    let rules = Rules::read(conn).await?;
    let (series_id, unit) = match row.series_id.map(|id| landed(&rules, id, row.unit)) {
        Some((id, unit)) => (Some(id), unit),
        None => (None, row.unit),
    };
    let units = match (series_id, unit) {
        (Some(series_id), Some(unit)) => ensure_units(conn, series_id, &unit).await?,
        _ => Vec::new(),
    };
    let torrent_id = match row.from {
        From::Torrent(id) => Some(id),
        _ => None,
    };
    // A download can leave the list while its files are on the way. They are filed all the same.
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO files (path, size_bytes, mtime, series_id, unit_id, unit_to, torrent_id, torrent_file_id, quality, \
                            origin, seen_at, missing_at) \
         VALUES (?1, 0, 0, ?2, ?3, ?4, (SELECT id FROM torrents WHERE id = ?5), \
                 (SELECT id FROM torrent_files WHERE id = ?6), ?7, 'download', ?8, ?8) \
         ON CONFLICT (path) DO UPDATE SET hash = NULL, inside = NULL, series_id = excluded.series_id, unit_id = excluded.unit_id, \
           unit_to = excluded.unit_to, torrent_id = excluded.torrent_id, torrent_file_id = excluded.torrent_file_id, \
           quality = excluded.quality, superseded_by = NULL, origin = 'download', missing_at = excluded.missing_at \
         RETURNING id",
    )
    .bind(row.path)
    .bind(series_id)
    .bind(units.first())
    .bind(unit.and_then(|unit| unit.to))
    .bind(torrent_id)
    .bind(row.torrent_file_id)
    .bind(row.quality)
    .bind(now_ms())
    .fetch_one(&mut *conn)
    .await?;
    if let From::Direct(transfer) = row.from {
        sqlx::query("UPDATE http_transfers SET file_id = ?1 WHERE id = ?2")
            .bind(id)
            .bind(transfer)
            .execute(&mut *conn)
            .await?;
    }
    Ok((id, units))
}

/// A file that is in its place in the library already.
pub(super) struct Settled {
    pub path: PathBuf,
    pub unit: Option<UnitRef>,
    pub quality: Option<String>,
}

/// Gives files the rows a download would have given them, all or none, and their series its place on the shelf. Those rows.
pub(super) async fn admit(
    db: &Db,
    series_id: Option<i64>,
    files: Vec<Settled>,
) -> Result<Vec<i64>, IpcError> {
    let looked = blocking(move || {
        files
            .into_iter()
            .map(|file| Ok((look_at(&file.path)?, file)))
            .collect::<std::io::Result<Vec<_>>>()
    })
    .await?;
    let ids = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let mut ids = Vec::with_capacity(looked.len());
                for (seen, file) in looked {
                    let row = Reserve {
                        path: file.path.to_string_lossy().into_owned(),
                        from: From::Nowhere,
                        torrent_file_id: None,
                        series_id,
                        unit: file.unit,
                        quality: file.quality,
                    };
                    let (id, _) = reserve(conn, row).await?;
                    sqlx::query(ARRIVED)
                        .bind(id)
                        .bind(seen.size)
                        .bind(seen.mtime)
                        .bind(seen.hash)
                        .bind(now_ms())
                        .execute(&mut *conn)
                        .await?;
                    ids.push(id);
                }
                if let Some(id) = series_id {
                    join_library(conn, id).await?;
                }
                Ok(ids)
            })
        })
        .await?;
    inside::read(db, Some(&ids)).await?;
    Ok(ids)
}

/// The rows of every unit a file holds, the first one first.
pub(super) async fn ensure_units(
    conn: &mut SqliteConnection,
    series_id: i64,
    unit: &UnitRef,
) -> Result<Vec<i64>, sqlx::Error> {
    // A name that says 1-9999 is a mistake, not ten thousand episodes.
    const MOST: usize = 400;
    let mut numbers = vec![unit.number];
    if let Some(to) = unit.to {
        let mut next = unit.number.floor() + 1.0;
        while next <= to && numbers.len() < MOST {
            numbers.push(next);
            next += 1.0;
        }
    }
    let mut ids = Vec::with_capacity(numbers.len());
    for number in numbers {
        let id: i64 = sqlx::query_scalar(
            "INSERT INTO units (series_id, kind, number, volume) VALUES (?1, ?2, ?3, ?4) \
             ON CONFLICT (series_id, kind, number) DO UPDATE SET volume = COALESCE(volume, excluded.volume) \
             RETURNING id",
        )
        .bind(series_id)
        .bind(unit.kind.as_str())
        .bind(number)
        .bind(unit.volume)
        .fetch_one(&mut *conn)
        .await?;
        ids.push(id);
    }
    Ok(ids)
}

const ARRIVED: &str = "UPDATE files SET missing_at = NULL, size_bytes = ?2, mtime = ?3, hash = ?4, seen_at = ?5 WHERE id = ?1";

/// Takes the missing mark off. False when the row is gone.
async fn arrived(db: &Db, file_id: i64, target: &Path) -> Result<bool, IpcError> {
    let path = target.to_path_buf();
    let seen = blocking(move || look_at(&path)).await?;
    let query = sqlx::query(ARRIVED)
        .bind(file_id)
        .bind(seen.size)
        .bind(seen.mtime)
        .bind(seen.hash)
        .bind(now_ms());
    let there = db.execute(Priority::User, query).await?.rows_affected() > 0;
    if there {
        inside::read(db, Some(&[file_id])).await?;
    }
    Ok(there)
}

/// Puts a series on the shelf as *Watching* / *Reading* unless it has a place already, and counts its files again.
/// `library_items` revives a removed series with a trigger, so this reads nothing back from the insert.
pub(super) async fn join_library(
    conn: &mut SqliteConnection,
    series_id: i64,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO library_items (series_id, list_status, added_at, updated_at) \
         SELECT ?1, 'current', ?2, ?2 \
         WHERE NOT EXISTS (SELECT 1 FROM library_items WHERE series_id = ?1 AND deleted_at IS NULL)",
    )
    .bind(series_id)
    .bind(now_ms())
    .execute(&mut *conn)
    .await?;
    crate::series::fill_holes(conn, series_id).await?;
    count_files(conn, series_id).await
}

/// `library_items.on_disk_*`, from the rows of the files that are there.
pub(super) async fn count_files(
    conn: &mut SqliteConnection,
    series_id: i64,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE library_items SET updated_at = ?2, \
           on_disk_units = (SELECT COUNT(DISTINCT unit_id) FROM files WHERE series_id = ?1 AND missing_at IS NULL), \
           on_disk_bytes = (SELECT COALESCE(SUM(size_bytes), 0) FROM files WHERE series_id = ?1 AND missing_at IS NULL) \
         WHERE series_id = ?1",
    )
    .bind(series_id)
    .bind(now_ms())
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// `path`, or with ` (1)`, ` (2)` … when something is there already.
pub(super) fn free_path(path: PathBuf) -> PathBuf {
    if !path.exists() {
        return path;
    }
    let stem = path
        .file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .unwrap_or_default();
    let ext = path
        .extension()
        .map(|ext| format!(".{}", ext.to_string_lossy()))
        .unwrap_or_default();
    (1u32..)
        .map(|n| path.with_file_name(format!("{stem} ({n}){ext}")))
        .find(|candidate| !candidate.exists())
        .unwrap_or(path)
}

pub(super) async fn move_file(
    source: &Path,
    target: &Path,
    root: &Path,
    storage: &Storage,
    file_id: i64,
) -> Result<(), IpcError> {
    let folder = target.parent().unwrap_or(root).to_path_buf();
    let (from, to) = (source.to_path_buf(), target.to_path_buf());
    let other_drive = blocking(move || {
        std::fs::create_dir_all(&folder)?;
        match std::fs::rename(&from, &to) {
            Err(e) if e.kind() == ErrorKind::CrossesDevices => Ok(true),
            other => other.map(|()| false),
        }
    })
    .await?;
    if other_drive {
        copy_over(source, target, root, storage, file_id).await
    } else {
        Ok(())
    }
}

/// The move to another drive: a copy, when there is room for it.
async fn copy_over(
    source: &Path,
    target: &Path,
    root: &Path,
    storage: &Storage,
    file_id: i64,
) -> Result<(), IpcError> {
    let size = std::fs::metadata(source).map_err(reason)?.len();
    disk::check_space(root, size as i64, storage).map_err(|e| {
        if e.code == "disk_reserve" {
            failed("disk_full")
        } else {
            e
        }
    })?;
    let part = target.with_file_name(format!(".enten-{file_id}.part"));
    let (from, to) = (source.to_path_buf(), target.to_path_buf());
    blocking(move || {
        copy_whole(&from, &part, &to, &mut |_| true)?;
        // Something has it open: one file, where it was.
        std::fs::remove_file(&from).inspect_err(|_| {
            let _ = std::fs::remove_file(&to);
        })
    })
    .await
}

/// Copies to `part`, reads it back, and only then gives it its name. The source stays. Nothing is left behind when it
/// fails. `on` hears of every piece, first written and then read back, and stops the copy with `false`.
pub(super) fn copy_whole(
    from: &Path,
    part: &Path,
    to: &Path,
    on: &mut dyn FnMut(u64) -> bool,
) -> std::io::Result<()> {
    let copied = copy_checked(from, part, on).and_then(|()| std::fs::rename(part, to));
    if copied.is_err() {
        let _ = std::fs::remove_file(part);
    }
    copied
}

/// [`copy_whole`] without the name at the end. What is in `part` after an error is for the caller to delete.
pub(super) fn copy_checked(
    from: &Path,
    part: &Path,
    on: &mut dyn FnMut(u64) -> bool,
) -> std::io::Result<()> {
    let mut heard = |n: usize| match on(n as u64) {
        true => Ok(()),
        false => Err(std::io::Error::new(ErrorKind::Interrupted, "stopped")),
    };
    let mut source = File::open(from)?;
    let before = source.metadata()?;
    let mut out = File::create(part)?;
    let mut sent = Sha256::new();
    let mut buf = vec![0u8; HASH_EDGE as usize];
    loop {
        let n = source.read(&mut buf)?;
        if n == 0 {
            break;
        }
        sent.update(&buf[..n]);
        out.write_all(&buf[..n])?;
        heard(n)?;
    }
    let after = source.metadata()?;
    if (before.len(), before.modified().ok()) != (after.len(), after.modified().ok()) {
        return Err(std::io::Error::new(
            ErrorKind::InvalidData,
            "the file changed while it was copied",
        ));
    }
    if let Ok(modified) = after.modified() {
        let _ = out.set_modified(modified);
    }
    out.sync_all()?;
    drop(out);
    crate::safety::carry_mark(from, part);
    let mut copy = File::open(part)?;
    let mut kept = Sha256::new();
    loop {
        let n = copy.read(&mut buf)?;
        if n == 0 {
            break;
        }
        kept.update(&buf[..n]);
        heard(n)?;
    }
    if sent.finalize() != kept.finalize() {
        return Err(std::io::Error::new(
            ErrorKind::InvalidData,
            "the copy is different",
        ));
    }
    Ok(())
}

pub(super) struct Seen {
    pub size: i64,
    /// Unix milliseconds.
    pub mtime: i64,
    pub hash: String,
}

/// Size, time and the fast hash that finds a moved file again: both ends of it and its size.
pub(super) fn look_at(path: &Path) -> std::io::Result<Seen> {
    let mut file = File::open(path)?;
    let meta = file.metadata()?;
    let size = meta.len();
    let mut hasher = Sha256::new();
    let mut edge = Vec::new();
    Read::by_ref(&mut file)
        .take(HASH_EDGE)
        .read_to_end(&mut edge)?;
    hasher.update(&edge);
    if size > HASH_EDGE {
        file.seek(SeekFrom::Start(
            size.saturating_sub(HASH_EDGE).max(HASH_EDGE),
        ))?;
        edge.clear();
        file.take(HASH_EDGE).read_to_end(&mut edge)?;
        hasher.update(&edge);
    }
    hasher.update(size.to_le_bytes());
    Ok(Seen {
        size: size as i64,
        mtime: mtime_of(&meta),
        hash: hex::encode(hasher.finalize()),
    })
}

/// Unix milliseconds.
pub(super) fn mtime_of(meta: &Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|at| at.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |since| since.as_millis() as i64)
}

pub(super) async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> std::io::Result<T> + Send + 'static,
) -> Result<T, IpcError> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|e| failed(&e.to_string()))?
        .map_err(reason)
}

pub(super) fn failed(reason: &str) -> IpcError {
    IpcError::new("filing", reason)
}

/// Why a file did not move, in the words the row keeps after `filing: `.
pub(super) fn reason(e: std::io::Error) -> IpcError {
    match e.kind() {
        ErrorKind::NotFound => failed("folder_missing"),
        ErrorKind::PermissionDenied => failed("no_permission"),
        ErrorKind::StorageFull => failed("disk_full"),
        _ => failed(&e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::super::inside::tests::cbz;
    use super::*;
    use crate::db;

    #[test]
    fn a_copy_is_checked_before_the_source_goes() {
        let dir = tempfile::tempdir().unwrap();
        let (from, part, to) = (
            dir.path().join("a.mkv"),
            dir.path().join(".part"),
            dir.path().join("b.mkv"),
        );
        let bytes: Vec<u8> = (0..3_000_000u32).map(|n| (n % 251) as u8).collect();
        std::fs::write(&from, &bytes).unwrap();
        copy_whole(&from, &part, &to, &mut |_| true).unwrap();
        assert!(from.is_file(), "the source goes last");
        assert_eq!(std::fs::read(&to).unwrap(), bytes);
        assert!(!part.exists());
    }

    #[test]
    fn a_copy_that_is_stopped_leaves_nothing_behind() {
        let dir = tempfile::tempdir().unwrap();
        let at = |name: &str| dir.path().join(name);
        std::fs::write(at("a.mkv"), vec![7; 3_000_000]).unwrap();
        // While it is written, and while it is read back.
        for pieces in [1, 4] {
            let mut left = pieces;
            let stopped = copy_whole(&at("a.mkv"), &at(".part"), &at("b.mkv"), &mut |_| {
                left -= 1;
                left > 0
            });
            assert_eq!(stopped.unwrap_err().kind(), ErrorKind::Interrupted);
            assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
        }
    }

    #[tokio::test]
    async fn a_full_disk_keeps_the_source_and_says_why() {
        let dir = tempfile::tempdir().unwrap();
        let (from, to) = (dir.path().join("a.mkv"), dir.path().join("b.mkv"));
        std::fs::write(&from, b"mine").unwrap();
        // No drive has this much room to keep free.
        let full = Storage {
            reserve_gb: u32::MAX,
            ..Storage::default()
        };
        let refused = copy_over(&from, &to, dir.path(), &full, 1).await;
        assert_eq!(refused.unwrap_err().message, "disk_full");
        assert_eq!(std::fs::read(&from).unwrap(), b"mine");
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
        // It filled up during the copy.
        let filled = reason(ErrorKind::StorageFull.into());
        assert_eq!(filled.message, "disk_full");
    }

    #[test]
    fn the_fast_hash_sees_both_ends_and_the_size() {
        let dir = tempfile::tempdir().unwrap();
        let hash = |bytes: &[u8]| {
            let path = dir.path().join("x");
            std::fs::write(&path, bytes).unwrap();
            look_at(&path).unwrap().hash
        };
        let mut bytes = vec![0u8; 2_500_000];
        let plain = hash(&bytes);
        assert_eq!(plain, hash(&bytes));
        bytes[2_499_999] = 1;
        assert_ne!(plain, hash(&bytes));
        assert_ne!(hash(&[0; 10]), hash(&[0; 11]));
    }

    #[tokio::test]
    async fn a_taken_name_gets_a_number_and_a_dead_row_is_used_again() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let root = dir.path().join("Anime");
        let folder = dir.path().join("in");
        let storage = Storage {
            reserve_gb: 5,
            ..Storage::default()
        };
        let bring = async || {
            std::fs::create_dir_all(&folder).unwrap();
            std::fs::write(folder.join("a.mkv"), b"new").unwrap();
            let release = Release {
                mode: Mode::Anime,
                name: "a",
                from: From::Nowhere,
                folder: &folder,
                files: vec![Incoming {
                    path: "a.mkv".into(),
                    torrent_file_id: None,
                }],
                pack: false,
            };
            file(&db, &root, &storage, None, release, &[], &Names::default())
                .await
                .unwrap();
        };
        let unsorted = root.join("Unsorted/a");
        std::fs::create_dir_all(&unsorted).unwrap();
        std::fs::write(unsorted.join("a.mkv"), b"mine").unwrap();
        bring().await;
        assert_eq!(std::fs::read(unsorted.join("a.mkv")).unwrap(), b"mine");
        assert_eq!(std::fs::read(unsorted.join("a (1).mkv")).unwrap(), b"new");

        // Deleted outside Enten, then downloaded again.
        std::fs::remove_file(unsorted.join("a (1).mkv")).unwrap();
        bring().await;
        let rows: Vec<Option<i64>> = sqlx::query_scalar("SELECT missing_at FROM files")
            .fetch_all(&db.reader)
            .await
            .unwrap();
        assert_eq!(rows, [None]);
        let path: String = sqlx::query_scalar("SELECT path FROM files")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert!(!cfg!(windows) || !path.contains('/'), "{path}");
    }

    #[tokio::test]
    async fn a_comic_is_filed_by_the_chapter_it_says() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(Priority::User, |conn| {
            Box::pin(async move {
                sqlx::raw_sql(
                    "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'manga', 'Berserk', 1, 1)",
                )
                .execute(&mut *conn)
                .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        let folder = dir.path().join("in");
        cbz(
            &folder.join("x9.cbz"),
            "<Number>21</Number><Volume>3</Volume><Title>Ch. 21: The Brand</Title>",
        );
        let told = inside::of_release(Mode::Manga, &folder, ["x9.cbz"].into_iter()).await;
        let series = SeriesName {
            id: 1,
            title: "Berserk".into(),
            ..SeriesName::default()
        };
        let release = Release {
            mode: Mode::Manga,
            name: "x9",
            from: From::Nowhere,
            folder: &folder,
            files: vec![Incoming {
                path: "x9.cbz".into(),
                torrent_file_id: None,
            }],
            pack: false,
        };
        let storage = Storage {
            reserve_gb: 5,
            ..Storage::default()
        };
        let root = dir.path().join("Manga");
        file(
            &db,
            &root,
            &storage,
            Some(&series),
            release,
            &told,
            &Names::default(),
        )
        .await
        .unwrap();
        let (path, number, title): (String, f64, String) = sqlx::query_as(
            "SELECT f.path, u.number, u.title FROM files f JOIN units u ON u.id = f.unit_id",
        )
        .fetch_one(&db.reader)
        .await
        .unwrap();
        assert!(path.ends_with("Berserk c021.cbz"), "{path}");
        assert_eq!((number, title.as_str()), (21.0, "The Brand"));
    }
}
