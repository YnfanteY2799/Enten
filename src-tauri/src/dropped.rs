//! Files dropped on the window (F171).
//!
//! The webview handles drops itself, so that magnet links can be dropped too, and a dropped file arrives as bytes with
//! no path. It is written here, and the commands that read a file by its path take it from there like any other.

use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use crate::error::IpcError;

/// Under the app data folder. Emptied at every start.
pub const FOLDER: &str = "dropped";

/// What may be dropped, and how big it can be. A `.torrent` is small; a backup holds a whole library.
const KINDS: [(&str, usize); 6] = [
    ("torrent", 16 << 20),
    // Sources page §4a: a manifest, a shared list or a repository index, and a `.enten` package.
    ("json", 4 << 20),
    ("enten", 20 << 20),
    ("enten-backup", 1 << 30),
    ("tachibk", 1 << 30),
    ("zip", 1 << 30),
];

/// Saves a dropped file and returns where it is. Only its extension is kept from its name: the bytes name the rest.
pub fn save(folder: &Path, name: &str, bytes: &[u8]) -> Result<PathBuf, IpcError> {
    let lower = name.to_ascii_lowercase();
    let Some((extension, max)) = KINDS
        .into_iter()
        .find(|(extension, _)| lower.ends_with(&format!(".{extension}")))
    else {
        return Err(IpcError::new(
            "drop_kind",
            "Only .torrent files, Enten or Mihon backups and source files can be dropped here.",
        ));
    };
    if bytes.is_empty() || bytes.len() > max {
        return Err(IpcError::new("drop_size", "That file is empty or too big."));
    }
    let digest = Sha256::digest(bytes);
    let path = folder.join(format!("{}.{extension}", hex::encode(&digest[..12])));
    std::fs::create_dir_all(folder).map_err(io)?;
    std::fs::write(&path, bytes).map_err(io)?;
    Ok(path)
}

/// What the last run left behind. A drop is used at once, so none of it is still needed.
pub fn clear(app_data: &Path) {
    let _ = std::fs::remove_dir_all(app_data.join(FOLDER));
}

fn io(e: std::io::Error) -> IpcError {
    IpcError::new("disk_io", e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_kind_and_nothing_else_of_the_name() {
        let dir = tempfile::tempdir().unwrap();
        let path = save(dir.path(), r"..\..\Frieren 01.TORRENT", b"d4:infoe").unwrap();
        assert_eq!(path.parent(), Some(dir.path()));
        assert_eq!(path.extension().unwrap(), "torrent");
        assert_eq!(std::fs::read(&path).unwrap(), b"d4:infoe");
        let backup = save(dir.path(), "library.enten-backup", b"PK").unwrap();
        assert!(backup.to_string_lossy().ends_with(".enten-backup"));
    }

    #[test]
    fn refuses_other_kinds_and_empty_files() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(
            save(dir.path(), "setup.exe", b"MZ").unwrap_err().code,
            "drop_kind"
        );
        assert_eq!(
            save(dir.path(), "torrent", b"x").unwrap_err().code,
            "drop_kind"
        );
        assert_eq!(
            save(dir.path(), "a.torrent", b"").unwrap_err().code,
            "drop_size"
        );
    }
}
