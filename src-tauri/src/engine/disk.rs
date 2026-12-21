use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::error::IpcError;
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

/// Staging root for finished torrents: `<app_data>/completed`.
/// ponytail: M04/M05 stage here after safety pass; M08 does the real library rename + move.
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

/// Creates the incomplete, quarantine and completed roots if they are missing.
pub fn ensure_dirs(app_data: &Path) -> Result<(), IpcError> {
    std::fs::create_dir_all(incomplete_root(app_data)).map_err(io)?;
    std::fs::create_dir_all(quarantine_root(app_data)).map_err(io)?;
    std::fs::create_dir_all(completed_root(app_data)).map_err(io)?;
    Ok(())
}

/// Free space, to a non-privileged user, on the volume holding `path`.
pub fn free_space(path: &Path) -> Result<u64, IpcError> {
    fs4::available_space(path).map_err(io)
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
    pub reserve_gb: u32,
    pub waiting: Vec<i64>,
}

pub fn status(path: &Path, storage: &Storage, waiting: Vec<i64>) -> Result<DiskStatus, IpcError> {
    let free = free_space(path)?;
    Ok(DiskStatus {
        free_gb: free as f64 / GIB as f64,
        reserve_gb: Storage::clamp_reserve(storage.reserve_gb),
        waiting,
    })
}

/// Moves a finished torrent's folder from quarantine (or `.incomplete`) to the completed staging
/// root. Best-effort: a missing source (e.g. unit tests with no real files) is a no-op.
pub fn stage_completed(app_data: &Path, infohash: &str) -> Result<(), IpcError> {
    let q = quarantine_dir(app_data, infohash);
    let from = if q.exists() {
        q
    } else {
        incomplete_dir(app_data, infohash)
    };
    if !from.exists() {
        return Ok(());
    }
    let to = completed_root(app_data).join(infohash);
    if let Some(parent) = to.parent() {
        std::fs::create_dir_all(parent).map_err(io)?;
    }
    let _ = std::fs::remove_dir_all(&to);
    std::fs::rename(&from, &to).map_err(io)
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

/// Removes every folder the app keeps for a torrent: in progress, quarantined and finished
/// (used when the user deletes files).
pub fn remove_files(app_data: &Path, infohash: &str) {
    let _ = std::fs::remove_dir_all(incomplete_dir(app_data, infohash));
    let _ = std::fs::remove_dir_all(quarantine_dir(app_data, infohash));
    let _ = std::fs::remove_dir_all(completed_root(app_data).join(infohash));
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
