//! F104 import from qBittorrent's `BT_backup`.
//!
//! With `matchLibrary`, a torrent whose series is sure joins the library where its files are (`match_imports`).
//!
//! ponytail: matching goes on after the import has answered, and is not picked up again when Enten closes before it is
//! done. Ceiling: thousands of torrents, at one AniList question every two seconds. Upgrade: a column that says a match
//! is wanted.
//!
//! ponytail: fastresume contributes `save_path`, paused, category and tags. File state is
//! "does this path exist at the expected size", not qB's piece bitfield. librqbit cannot
//! ingest that blob. `overwrite` plus the files already on disk makes librqbit hash them
//! on add (`initial_check`). Ceiling: a full-size corrupt file looks finished until that hash.
//! Upgrade: feed qB's `pieces` bitfield only if librqbit grows an API for it.
//!
//! This module never talks to qBittorrent's Web API and never pauses qB.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use super::TorrentEngine;
use super::disk;
use super::persist;
use super::types::{AddSource, MetaFile, TorrentMetadata, TorrentState};
use crate::db::Db;
use crate::error::IpcError;
use crate::lock::library_events_allowed;
use crate::settings::Settings;

/// `qb_detect` payload. `version` stays empty: qB does not store it beside `BT_backup`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QbDetect {
    pub found: bool,
    pub path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
}

/// One torrent in a qBittorrent backup, after the on-disk existence check.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QbItem {
    pub infohash: String,
    pub name: String,
    pub save_path: String,
    pub size_bytes: i64,
    pub progress: f64,
    pub state: QbState,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub category: Option<String>,
    pub tags: Vec<String>,
}

/// How complete the files at the qB save path are.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum QbState {
    Seeding,
    Done,
    Partial,
    Missing,
}

/// `qb_import` result. `reason` is a short code (`duplicate`, `missing`, `invalid`,
/// `not_in_backup`, `disk_reserve`) or the add error text.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QbImportResult {
    pub imported: u32,
    pub skipped: Vec<QbSkip>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QbSkip {
    pub infohash: String,
    pub reason: String,
}

/// `enten:qb-import` payload.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct QbImportEvent {
    done: u32,
    total: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    current: Option<String>,
}

struct QbReady {
    item: QbItem,
    output: PathBuf,
    files: Vec<MetaFile>,
    torrent_file: PathBuf,
    present_bytes: i64,
}

#[derive(Default)]
struct Resume {
    save_path: Option<String>,
    qbt_save_path: Option<String>,
    paused: bool,
    category: Option<String>,
    tags: Vec<String>,
}

/// First existing default `BT_backup`. Android's candidate list is empty, so `found` is false.
pub fn detect() -> QbDetect {
    let path = candidate_dirs().into_iter().find(|dir| dir.is_dir());
    QbDetect {
        found: path.is_some(),
        path: path.map(|dir| dir.to_string_lossy().into_owned()),
        version: None,
    }
}

/// `path` overrides the default backup. Missing folders are `qb_not_found`.
pub fn resolve_backup(path: Option<&str>) -> Result<PathBuf, IpcError> {
    if cfg!(target_os = "android") {
        let _ = path;
        return Err(not_found());
    }
    if let Some(raw) = path.map(str::trim).filter(|value| !value.is_empty()) {
        let dir = PathBuf::from(raw);
        if dir.is_dir() {
            return Ok(dir);
        }
        return Err(not_found());
    }
    candidate_dirs()
        .into_iter()
        .find(|dir| dir.is_dir())
        .ok_or_else(not_found)
}

pub fn scan(backup: &Path) -> Result<Vec<QbItem>, IpcError> {
    let mut items: Vec<QbItem> = load_backup(backup)?
        .into_iter()
        .map(|ready| ready.item)
        .collect();
    items.sort_by_key(|a| a.name.to_lowercase());
    Ok(items)
}

impl TorrentEngine {
    /// Inserts each hash at its qB folder and asks librqbit to recheck in place.
    /// Duplicates and missing files are skipped. A second run skips what the first inserted.
    /// `path` is the backup folder the hashes were scanned from; `None` is the default one.
    #[allow(clippy::too_many_arguments)]
    pub async fn import_existing(
        &self,
        app: &AppHandle,
        db: &Db,
        settings: &Settings,
        infohashes: Vec<String>,
        keep_seeding: bool,
        match_library: bool,
        path: Option<&str>,
    ) -> Result<QbImportResult, IpcError> {
        let backup = resolve_backup(path)?;
        let ready = load_backup(&backup)?;
        let mut by_hash: HashMap<String, QbReady> = HashMap::with_capacity(ready.len());
        for item in ready {
            by_hash.entry(item.item.infohash.clone()).or_insert(item);
        }

        let total = infohashes.len() as u32;
        emit_import(
            app,
            &QbImportEvent {
                done: 0,
                total,
                current: None,
            },
        );

        let mut imported = Vec::new();
        let mut skipped = Vec::new();
        for (index, raw) in infohashes.iter().enumerate() {
            let hash = raw.trim().to_ascii_lowercase();
            let current = by_hash.get(&hash).map(|row| row.item.name.clone());
            emit_import(
                app,
                &QbImportEvent {
                    done: index as u32,
                    total,
                    current,
                },
            );
            match self
                .import_one(app, db, settings, &by_hash, &hash, keep_seeding)
                .await
            {
                Ok(id) => imported.push(id),
                Err(reason) => skipped.push(QbSkip {
                    infohash: if hash.is_empty() { raw.clone() } else { hash },
                    reason,
                }),
            }
        }
        emit_import(
            app,
            &QbImportEvent {
                done: total,
                total,
                current: None,
            },
        );
        let count = imported.len() as u32;
        if match_library && count > 0 {
            let (engine, app, db) = (self.clone(), app.clone(), db.clone());
            tauri::async_runtime::spawn(
                async move { engine.match_imports(&app, &db, imported).await },
            );
        }
        Ok(QbImportResult {
            imported: count,
            skipped,
        })
    }

    async fn import_one(
        &self,
        app: &AppHandle,
        db: &Db,
        settings: &Settings,
        by_hash: &HashMap<String, QbReady>,
        hash: &str,
        keep_seeding: bool,
    ) -> Result<i64, String> {
        if !is_infohash(hash) {
            return Err("invalid".to_owned());
        }
        let Some(ready) = by_hash.get(hash) else {
            return Err("not_in_backup".to_owned());
        };
        if ready.item.state == QbState::Missing {
            return Err("missing".to_owned());
        }

        if persist::get_by_infohash(db, hash)
            .await
            .map_err(|err| err.message)?
            .is_some()
        {
            return Err("duplicate".to_owned());
        }

        let remaining = (ready.item.size_bytes - ready.present_bytes).max(0);
        let mut waiting_space = false;
        if remaining > 0 {
            match disk::check_space(&ready.output, remaining, &settings.storage) {
                Ok(()) => {}
                Err(err) if err.code == "disk_reserve" && !settings.storage.preflight => {
                    waiting_space = true;
                }
                Err(err) if err.code == "disk_reserve" => return Err("disk_reserve".to_owned()),
                Err(err) => {
                    tracing::warn!(error = %err.message, "qb import skipped the disk check");
                }
            }
        }

        let copy = store_torrent_copy(&self.app_data, hash, &ready.torrent_file)
            .map_err(|err| err.message)?;

        let max_active = settings.downloads.max_active.get();
        let mode = settings.mode.as_str();
        let save_path = ready.output.to_string_lossy().into_owned();
        let meta = TorrentMetadata {
            infohash: hash.to_owned(),
            name: ready.item.name.clone(),
            total_bytes: ready.item.size_bytes,
            files: ready.files.clone(),
            private: false,
        };
        let complete = matches!(ready.item.state, QbState::Done | QbState::Seeding);

        let (id, paused) = {
            let _gate = self.gate.lock().await;
            if persist::get_by_infohash(db, hash)
                .await
                .map_err(|err| err.message)?
                .is_some()
            {
                remove_torrent_copy(&self.app_data, hash);
                return Err("duplicate".to_owned());
            }
            let hold = self
                .start_is_held(settings.downloads.guard_block_start)
                .await;
            let active = persist::count_active(db).await.map_err(|err| err.message)?;
            let (state, paused, needs_queue) = import_state(
                complete,
                keep_seeding,
                hold,
                waiting_space,
                active < max_active,
            );
            let queue_pos = if needs_queue {
                Some(
                    persist::next_queue_pos(db)
                        .await
                        .map_err(|err| err.message)?,
                )
            } else {
                None
            };
            let id =
                match persist::insert(db, &meta, None, &save_path, state, queue_pos, mode).await {
                    Ok(id) => id,
                    Err(err) => {
                        remove_torrent_copy(&self.app_data, hash);
                        return Err(err.message);
                    }
                };
            // *Keep seeding* is its own answer, whatever Settings says.
            let noted = match persist::insert_files(db, id, &meta.files).await {
                Ok(()) => {
                    persist::set_purpose(
                        db,
                        id,
                        super::Purpose {
                            share: Some(keep_seeding),
                            ..Default::default()
                        },
                    )
                    .await
                }
                Err(err) => Err(err),
            };
            if let Err(err) = noted {
                let _ = persist::remove(db, id).await;
                remove_torrent_copy(&self.app_data, hash);
                return Err(err.message);
            }
            let done = if complete {
                ready.item.size_bytes
            } else {
                ready.present_bytes
            };
            if complete && keep_seeding && !hold {
                if let Err(err) = persist::set_seeding(db, id, done, &save_path).await {
                    let _ = persist::remove(db, id).await;
                    remove_torrent_copy(&self.app_data, hash);
                    return Err(err.message);
                }
            } else if let Err(err) = persist::set_done_bytes(db, id, done).await {
                let _ = persist::remove(db, id).await;
                remove_torrent_copy(&self.app_data, hash);
                return Err(err.message);
            }
            if waiting_space
                && let Err(err) = persist::update_state(
                    db,
                    id,
                    TorrentState::Queued,
                    Some(super::WAITING_SPACE.to_owned()),
                )
                .await
            {
                let _ = persist::remove(db, id).await;
                remove_torrent_copy(&self.app_data, hash);
                return Err(err.message);
            }
            (id, paused)
        };

        if let Err(err) = self
            .backend
            .add(
                &AddSource::TorrentFile(copy),
                &meta,
                &ready.output,
                None,
                paused,
            )
            .await
        {
            let _gate = self.gate.lock().await;
            let _ = persist::remove(db, id).await;
            remove_torrent_copy(&self.app_data, hash);
            return Err(err.message);
        }

        let settled = self
            .settle_added(
                Some(app),
                db,
                max_active,
                id,
                hash,
                settings.downloads.guard_block_start,
            )
            .await;
        if let Ok(torrent) = settled {
            let kind = if torrent.state == TorrentState::Queued {
                "queued"
            } else {
                "state"
            };
            self.emit_event(Some(app), &torrent, kind);
        }
        Ok(id)
    }
}

/// `(state, paused, needs a queue slot)`.
fn import_state(
    complete: bool,
    keep_seeding: bool,
    hold: bool,
    waiting_space: bool,
    slot_free: bool,
) -> (TorrentState, bool, bool) {
    if complete && keep_seeding && !hold {
        return (TorrentState::Seeding, false, false);
    }
    if complete {
        return (TorrentState::Paused, true, false);
    }
    if waiting_space || hold || !slot_free {
        return (TorrentState::Queued, true, true);
    }
    (TorrentState::Downloading, false, false)
}

fn load_backup(backup: &Path) -> Result<Vec<QbReady>, IpcError> {
    let entries =
        std::fs::read_dir(backup).map_err(|err| IpcError::new("qb_scan", err.to_string()))?;
    let mut out = Vec::new();
    for entry in entries {
        let Ok(entry) = entry else {
            continue;
        };
        let path = entry.path();
        if !path.is_file() || !is_torrent_file(&path) {
            continue;
        }
        match read_ready(&path) {
            Ok(Some(ready)) => out.push(ready),
            Ok(None) => {}
            Err(err) => {
                tracing::warn!(path = %path.display(), error = %err, "skipping a qB torrent")
            }
        }
    }
    Ok(out)
}

fn read_ready(torrent_path: &Path) -> Result<Option<QbReady>, String> {
    let resume_path = torrent_path.with_extension("fastresume");
    if !resume_path.is_file() {
        return Ok(None);
    }
    let torrent_bytes = std::fs::read(torrent_path).map_err(|err| err.to_string())?;
    let resume_bytes = std::fs::read(&resume_path).map_err(|err| err.to_string())?;
    let parsed = librqbit::torrent_from_bytes(&torrent_bytes).map_err(|err| err.to_string())?;
    let hash = parsed.info_hash.as_string().to_ascii_lowercase();
    let info = parsed.info.data.validate().map_err(|err| err.to_string())?;
    let resume = parse_resume(&resume_bytes).map_err(|()| "fastresume".to_owned())?;
    let name = info
        .name()
        .map(|value| value.into_owned())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| hash.clone());
    let multi = info
        .info()
        .files
        .as_ref()
        .is_some_and(|files| !files.is_empty());

    let mut files = Vec::new();
    let mut on_disk = Vec::new();
    let mut content: u64 = 0;
    for (index, file) in info.iter_file_details().enumerate() {
        if file.attrs().padding {
            continue;
        }
        files.push(MetaFile {
            index: index as u32,
            path: file.filename.to_vec().join("/"),
            size_bytes: i64::try_from(file.len).unwrap_or(i64::MAX),
            selected: true,
        });
        content = content.saturating_add(file.len);
        on_disk.push((file.filename.to_pathbuf(), file.len));
    }

    let bases = save_bases(&resume);
    let (output, present) = pick_output(&bases, &name, multi, &on_disk);
    let present_bytes = i64::try_from(present).unwrap_or(i64::MAX);
    let size_bytes = i64::try_from(content).unwrap_or(i64::MAX);
    let progress = if content == 0 {
        0.0
    } else {
        (present as f64 / content as f64).clamp(0.0, 1.0)
    };
    let state = if content == 0 || present == 0 {
        QbState::Missing
    } else if present < content {
        QbState::Partial
    } else if resume.paused {
        QbState::Done
    } else {
        QbState::Seeding
    };
    let save_path = resume
        .save_path
        .clone()
        .or(resume.qbt_save_path.clone())
        .unwrap_or_default();

    Ok(Some(QbReady {
        item: QbItem {
            infohash: hash,
            name,
            save_path,
            size_bytes,
            progress,
            state,
            category: resume.category,
            tags: resume.tags,
        },
        output,
        files,
        torrent_file: torrent_path.to_path_buf(),
        present_bytes,
    }))
}

fn pick_output(
    bases: &[PathBuf],
    name: &str,
    multi: bool,
    files: &[(PathBuf, u64)],
) -> (PathBuf, u64) {
    let mut best_path = bases.first().cloned().unwrap_or_default();
    let mut best = 0u64;
    let mut seen = false;
    for base in bases {
        let mut options = vec![base.clone()];
        if multi && !name.is_empty() {
            options.push(base.join(name));
        }
        for option in options {
            let score = bytes_present(&option, files);
            if !seen || score > best {
                seen = true;
                best = score;
                best_path = option;
            }
        }
    }
    (best_path, best)
}

fn bytes_present(root: &Path, files: &[(PathBuf, u64)]) -> u64 {
    let mut sum = 0u64;
    for (relative, expected) in files {
        if *expected == 0 {
            continue;
        }
        let path = root.join(relative);
        let Ok(meta) = std::fs::metadata(&path) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        sum = sum.saturating_add(meta.len().min(*expected));
    }
    sum
}

fn save_bases(resume: &Resume) -> Vec<PathBuf> {
    let mut bases = Vec::new();
    if let Some(path) = resume
        .save_path
        .as_deref()
        .filter(|value| !value.is_empty())
    {
        bases.push(PathBuf::from(path));
    }
    if let Some(path) = resume
        .qbt_save_path
        .as_deref()
        .filter(|value| !value.is_empty())
    {
        let path = PathBuf::from(path);
        if !bases.iter().any(|base| base == &path) {
            bases.push(path);
        }
    }
    bases
}

pub(super) fn torrent_copy_path(app_data: &Path, infohash: &str) -> PathBuf {
    app_data
        .join("torrents")
        .join(format!("{}.torrent", infohash.to_ascii_lowercase()))
}

pub(super) fn store_torrent_copy(
    app_data: &Path,
    infohash: &str,
    src: &Path,
) -> Result<PathBuf, IpcError> {
    let dest = torrent_copy_path(app_data, infohash);
    // Copying a file onto itself empties it on some systems; a re-add from the copy needs nothing.
    if dest == src {
        return Ok(dest);
    }
    if let Some(dir) = dest.parent() {
        std::fs::create_dir_all(dir).map_err(|err| IpcError::new("qb_import", err.to_string()))?;
    }
    std::fs::copy(src, &dest).map_err(|err| IpcError::new("qb_import", err.to_string()))?;
    Ok(dest)
}

pub(super) fn store_torrent_bytes(
    app_data: &Path,
    infohash: &str,
    bytes: &[u8],
) -> Result<(), IpcError> {
    let dest = torrent_copy_path(app_data, infohash);
    let io = |err: std::io::Error| IpcError::new("torrent_file", err.to_string());
    if let Some(dir) = dest.parent() {
        std::fs::create_dir_all(dir).map_err(io)?;
    }
    std::fs::write(&dest, bytes).map_err(io)
}

pub(super) fn remove_torrent_copy(app_data: &Path, infohash: &str) {
    let _ = std::fs::remove_file(torrent_copy_path(app_data, infohash));
}

fn is_torrent_file(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("torrent"))
}

fn is_infohash(value: &str) -> bool {
    (value.len() == 40 || value.len() == 64) && value.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn not_found() -> IpcError {
    IpcError::new(
        "qb_not_found",
        "qBittorrent's BT_backup folder was not found",
    )
}

fn emit_import(app: &AppHandle, event: &QbImportEvent) {
    if library_events_allowed(app) {
        let _ = app.emit("enten:qb-import", event);
    }
}

#[cfg(windows)]
fn candidate_dirs() -> Vec<PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .map(|root| vec![PathBuf::from(root).join("qBittorrent").join("BT_backup")])
        .unwrap_or_default()
}

#[cfg(target_os = "macos")]
fn candidate_dirs() -> Vec<PathBuf> {
    home_dir()
        .map(|home| vec![home.join("Library/Application Support/qBittorrent/BT_backup")])
        .unwrap_or_default()
}

#[cfg(all(unix, not(target_os = "macos"), not(target_os = "android")))]
fn candidate_dirs() -> Vec<PathBuf> {
    let mut out = Vec::new();
    let data = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|path| !path.as_os_str().is_empty())
        .or_else(|| home_dir().map(|home| home.join(".local/share")));
    if let Some(data) = data {
        out.push(data.join("qBittorrent").join("BT_backup"));
    }
    if let Some(home) = home_dir() {
        out.push(home.join(".var/app/org.qbittorrent.qBittorrent/data/qBittorrent/BT_backup"));
    }
    out
}

#[cfg(target_os = "android")]
fn candidate_dirs() -> Vec<PathBuf> {
    Vec::new()
}

#[cfg(all(not(windows), not(target_os = "android")))]
fn home_dir() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .filter(|path| !path.as_os_str().is_empty())
}

fn parse_resume(bytes: &[u8]) -> Result<Resume, ()> {
    let mut cur = Cur { buf: bytes, at: 0 };
    if cur.peek()? != b'd' {
        return Err(());
    }
    cur.at += 1;
    let mut resume = Resume::default();
    while cur.peek()? != b'e' {
        let key = String::from_utf8_lossy(cur.take_bytes()?).into_owned();
        match key.as_str() {
            "save_path" => resume.save_path = Some(decode(cur.take_bytes()?)),
            "qBt-savePath" => resume.qbt_save_path = Some(decode(cur.take_bytes()?)),
            "qBt-category" => resume.category = nonempty(decode(cur.take_bytes()?)),
            "paused" => resume.paused = cur.take_int()? != 0,
            "qBt-tags" => resume.tags = cur.take_tags()?,
            _ => cur.skip(0)?,
        }
    }
    Ok(resume)
}

fn decode(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

fn nonempty(value: String) -> Option<String> {
    if value.is_empty() { None } else { Some(value) }
}

fn split_tags(value: &str) -> Vec<String> {
    value
        .split(',')
        .map(str::trim)
        .filter(|tag| !tag.is_empty())
        .map(str::to_owned)
        .collect()
}

struct Cur<'a> {
    buf: &'a [u8],
    at: usize,
}

impl<'a> Cur<'a> {
    fn peek(&self) -> Result<u8, ()> {
        self.buf.get(self.at).copied().ok_or(())
    }

    fn take_bytes(&mut self) -> Result<&'a [u8], ()> {
        let start = self.at;
        while self.peek()? != b':' {
            if !self.peek()?.is_ascii_digit() {
                return Err(());
            }
            self.at += 1;
            if self.at - start > 12 {
                return Err(());
            }
        }
        if self.at == start {
            return Err(());
        }
        let len: usize = std::str::from_utf8(&self.buf[start..self.at])
            .ok()
            .and_then(|text| text.parse().ok())
            .ok_or(())?;
        self.at += 1;
        let end = self.at.checked_add(len).ok_or(())?;
        if end > self.buf.len() {
            return Err(());
        }
        let bytes = &self.buf[self.at..end];
        self.at = end;
        Ok(bytes)
    }

    fn take_int(&mut self) -> Result<i64, ()> {
        if self.peek()? != b'i' {
            return Err(());
        }
        self.at += 1;
        let start = self.at;
        if self.peek()? == b'-' {
            self.at += 1;
        }
        let digits = self.at;
        while self.peek()? != b'e' {
            if !self.peek()?.is_ascii_digit() {
                return Err(());
            }
            self.at += 1;
            if self.at - start > 20 {
                return Err(());
            }
        }
        if self.at == digits {
            return Err(());
        }
        let value = std::str::from_utf8(&self.buf[start..self.at])
            .ok()
            .and_then(|text| text.parse().ok())
            .ok_or(())?;
        self.at += 1;
        Ok(value)
    }

    fn take_tags(&mut self) -> Result<Vec<String>, ()> {
        match self.peek()? {
            digit if digit.is_ascii_digit() => Ok(split_tags(&decode(self.take_bytes()?))),
            b'l' => {
                self.at += 1;
                let mut tags = Vec::new();
                while self.peek()? != b'e' {
                    if self.peek()?.is_ascii_digit() {
                        let tag = decode(self.take_bytes()?);
                        if !tag.is_empty() {
                            tags.push(tag);
                        }
                    } else {
                        self.skip(0)?;
                    }
                }
                self.at += 1;
                Ok(tags)
            }
            _ => {
                self.skip(0)?;
                Ok(Vec::new())
            }
        }
    }

    fn skip(&mut self, depth: u8) -> Result<(), ()> {
        if depth > 32 {
            return Err(());
        }
        match self.peek()? {
            b'i' => {
                self.take_int()?;
            }
            digit if digit.is_ascii_digit() => {
                self.take_bytes()?;
            }
            b'l' => {
                self.at += 1;
                while self.peek()? != b'e' {
                    self.skip(depth + 1)?;
                }
                self.at += 1;
            }
            b'd' => {
                self.at += 1;
                while self.peek()? != b'e' {
                    self.take_bytes()?;
                    self.skip(depth + 1)?;
                }
                self.at += 1;
            }
            _ => return Err(()),
        }
        Ok(())
    }
}
