use std::path::{Path, PathBuf};

use crate::error::IpcError;

/// Spec §8: warn when free space drops under 5 GB. We use 5 GiB as the floor.
const MIN_FREE_BYTES: u64 = 5 * 1024 * 1024 * 1024;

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

/// A download may start only if the volume keeps the 5 GiB floor **and** can
/// hold what the selected files need. `free < floor || free < needed` → low disk.
pub fn disk_ok(free_bytes: u64, needed_bytes: u64) -> bool {
    free_bytes >= MIN_FREE_BYTES && free_bytes >= needed_bytes
}

/// Returns `low_disk` when the volume under `path` cannot take `needed_bytes`.
pub fn check_space(path: &Path, needed_bytes: i64) -> Result<(), IpcError> {
    let free = free_space(path)?;
    let needed = needed_bytes.max(0) as u64;
    if disk_ok(free, needed) {
        return Ok(());
    }
    Err(IpcError::new(
        "low_disk",
        format!(
            "need {needed} bytes with a {MIN_FREE_BYTES}-byte floor, but only {free} bytes are free"
        ),
    ))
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

/// Removes a torrent's in-progress / quarantine folder (used when the user deletes files).
pub fn remove_incomplete(app_data: &Path, infohash: &str) {
    let _ = std::fs::remove_dir_all(incomplete_dir(app_data, infohash));
    let _ = std::fs::remove_dir_all(quarantine_dir(app_data, infohash));
}

fn io(e: std::io::Error) -> IpcError {
    IpcError::new("disk_io", e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const GIB: u64 = 1024 * 1024 * 1024;

    #[test]
    fn rejects_under_the_floor() {
        // Plenty for the torrent, but under the 5 GiB headroom floor.
        assert!(!disk_ok(2 * GIB, 100 * 1024));
    }

    #[test]
    fn rejects_when_too_small_for_the_torrent() {
        assert!(!disk_ok(10 * GIB, 20 * GIB));
    }

    #[test]
    fn accepts_with_headroom_and_room_for_the_torrent() {
        assert!(disk_ok(50 * GIB, 20 * GIB));
    }
}
