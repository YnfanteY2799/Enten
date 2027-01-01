use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::error::IpcError;
use crate::series::pictures::Room;
use crate::settings::Storage;

const GIB: u64 = 1024 * 1024 * 1024;

/// Root for in-progress downloads: `<app_data>/incomplete`.
pub fn incomplete_root(app_data: &Path) -> PathBuf {
    app_data.join("incomplete")
}

/// Root for unverified downloads: `<app_data>/quarantine`.
pub fn quarantine_root(app_data: &Path) -> PathBuf {
    app_data.join("quarantine")
}

/// Where finished downloads stayed before there was a library: `<app_data>/completed`. Emptied on the first start
/// that finds it, and never made again.
pub fn completed_root(app_data: &Path) -> PathBuf {
    app_data.join("completed")
}

/// Per-torrent download folder under `.incomplete`.
pub fn incomplete_dir(app_data: &Path, infohash: &str) -> PathBuf {
    incomplete_root(app_data).join(infohash)
}

/// Per-torrent quarantine folder: `<app_data>/quarantine/<infohash>`.
pub fn quarantine_dir(app_data: &Path, infohash: &str) -> PathBuf {
    quarantine_root(app_data).join(infohash)
}

/// The bits of unwanted files that a torrent shared from the library still needs: `<app_data>/shared/<infohash>`.
pub fn rest_dir(app_data: &Path, infohash: &str) -> PathBuf {
    app_data.join("shared").join(infohash)
}

/// Creates the incomplete and quarantine roots if they are missing.
pub fn ensure_dirs(app_data: &Path) -> Result<(), IpcError> {
    std::fs::create_dir_all(incomplete_root(app_data)).map_err(io)?;
    std::fs::create_dir_all(quarantine_root(app_data)).map_err(io)?;
    Ok(())
}

/// Free space, to a non-privileged user, on the volume holding `path`.
pub fn free_space(path: &Path) -> Result<u64, IpcError> {
    fs4::available_space(path).map_err(io)
}

/// Names the drive that holds `path`, or will: two paths with the same answer are on one drive. `None` when no part of
/// the path is there.
pub fn drive_of(path: &Path) -> Option<String> {
    let there = path.ancestors().find(|folder| folder.is_dir())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        Some(std::fs::metadata(there).ok()?.dev().to_string())
    }
    #[cfg(not(unix))]
    {
        // The real path: a folder can be a link to another drive.
        let real = std::fs::canonicalize(there).ok()?;
        let first = real.components().next()?;
        Some(first.as_os_str().to_string_lossy().to_uppercase())
    }
}

pub fn reserve_bytes(storage: &Storage) -> u64 {
    u64::from(Storage::clamp_reserve(storage.reserve_gb)) * GIB
}

/// A download may start only if the volume keeps the reserve **and** can hold
/// what the selected files need: `free - needed >= reserve`.
pub fn disk_ok(free_bytes: u64, needed_bytes: u64, reserve: u64) -> bool {
    free_bytes.saturating_sub(needed_bytes) >= reserve && free_bytes >= needed_bytes
}

/// Returns `disk_reserve` when the volume under `path` cannot take `needed_bytes`
/// while keeping `storage.reserveGb` free.
pub fn check_space(path: &Path, needed_bytes: i64, storage: &Storage) -> Result<(), IpcError> {
    let free = free_space(path)?;
    let needed = needed_bytes.max(0) as u64;
    let reserve = reserve_bytes(storage);
    if disk_ok(free, needed, reserve) {
        return Ok(());
    }
    let free_gb = free as f64 / GIB as f64;
    let need_gb = (needed + reserve) as f64 / GIB as f64;
    Err(IpcError {
        code: "disk_reserve".into(),
        message: format!(
            "need {need_gb:.1} GB free (incl. {} GB reserve), but only {free_gb:.1} GB are free",
            storage.reserve_gb
        ),
        details: Some(serde_json::json!({
            "needGb": need_gb,
            "freeGb": free_gb,
            "reserveGb": storage.reserve_gb,
        })),
    })
}

/// F21 alert floor (separate from the hard reserve).
pub fn below_alert(free_bytes: u64, storage: &Storage) -> bool {
    free_bytes < u64::from(storage.alert_below_gb) * GIB
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskStatus {
    pub free_gb: f64,
    /// The size of the drive.
    pub total_gb: f64,
    pub reserve_gb: u32,
    pub waiting: Vec<i64>,
    /// The same for two paths on one drive. Only good for comparing.
    pub drive: String,
    /// What the pictures of the library take. Only when no folder is asked about.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pictures: Option<Room>,
}

pub fn status(path: &Path, storage: &Storage, waiting: Vec<i64>) -> Result<DiskStatus, IpcError> {
    // The folder Enten proposes is only made when something is filed.
    let path = path
        .ancestors()
        .find(|folder| folder.is_dir())
        .ok_or_else(|| IpcError::new("folder_offline", "that folder cannot be reached"))?;
    let free = free_space(path)?;
    Ok(DiskStatus {
        free_gb: free as f64 / GIB as f64,
        total_gb: fs4::total_space(path).map_err(io)? as f64 / GIB as f64,
        reserve_gb: Storage::clamp_reserve(storage.reserve_gb),
        waiting,
        drive: drive_of(path).unwrap_or_default(),
        pictures: None,
    })
}

/// The first file or folder inside `dir`, by name. Revealing it opens `dir` itself with it selected, where
/// revealing `dir` would open its parent, full of folders named by hash.
pub fn first_entry(dir: &Path) -> Option<PathBuf> {
    let mut entries: Vec<PathBuf> = std::fs::read_dir(dir)
        .ok()?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .collect();
    entries.sort();
    entries.into_iter().next()
}

/// Removes `dir` and the folders in it, as long as no file is left.
pub fn remove_empty_dirs(dir: &Path) {
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            remove_empty_dirs(&entry.path());
        }
    }
    let _ = std::fs::remove_dir(dir);
}

/// Removes every folder the app keeps for a torrent (used when the user deletes files).
/// What is in the library is not here. A download that was half done can be many gigabytes in thousands of files, so
/// this does not run on the threads that serve the app.
pub async fn remove_files(app_data: &Path, infohash: &str) {
    let folders = [
        incomplete_dir(app_data, infohash),
        quarantine_dir(app_data, infohash),
        completed_root(app_data).join(infohash),
        rest_dir(app_data, infohash),
    ];
    for folder in folders {
        let _ = tokio::fs::remove_dir_all(folder).await;
    }
}

fn io(e: std::io::Error) -> IpcError {
    IpcError::new("disk_io", e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Spec F102 / D-57: default reserve is 15 GB (configurable 5–500, step 5).
    const DEFAULT_RESERVE_GB: u32 = 15;

    #[test]
    fn rejects_under_the_reserve() {
        // 20 GiB free, 10 GiB torrent, 15 GiB reserve → 20 - 10 = 10 < 15.
        assert!(!disk_ok(
            20 * GIB,
            10 * GIB,
            DEFAULT_RESERVE_GB as u64 * GIB
        ));
    }

    #[test]
    fn accepts_with_reserve_and_room() {
        assert!(disk_ok(50 * GIB, 10 * GIB, DEFAULT_RESERVE_GB as u64 * GIB));
    }

    #[test]
    fn rejects_when_too_small_for_the_torrent() {
        assert!(!disk_ok(
            10 * GIB,
            20 * GIB,
            DEFAULT_RESERVE_GB as u64 * GIB
        ));
    }

    #[test]
    fn clamp_reserve_steps() {
        assert_eq!(Storage::clamp_reserve(7), 5);
        assert_eq!(Storage::clamp_reserve(16), 15);
        assert_eq!(Storage::clamp_reserve(600), 500);
    }
}
