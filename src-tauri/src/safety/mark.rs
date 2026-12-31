//! The mark that Windows gives to what comes from the internet (F121). It is a second stream of the file, called
//! `Zone.Identifier`, and only NTFS keeps it.

use std::path::Path;

/// Marks a finished download, as a browser would. Its date stays as it was: the Library goes by it.
pub fn mark(path: &Path) {
    #[cfg(windows)]
    if let Err(e) = windows::write(path) {
        // A drive with another file system has no place for it.
        tracing::debug!(path = %path.display(), error = %e, "a download has no mark");
    }
    #[cfg(not(windows))]
    let _ = path;
}

/// The copy of a marked file is marked too. A copy that is made byte by byte leaves the mark behind.
pub(crate) fn carry(from: &Path, to: &Path) {
    #[cfg(windows)]
    if windows::has(from) {
        mark(to);
    }
    #[cfg(not(windows))]
    let _ = (from, to);
}

#[cfg(windows)]
mod windows {
    use std::ffi::OsString;
    use std::fs::File;
    use std::path::{Path, PathBuf};

    /// 3 is the internet. Not from where, and not that it was Enten.
    const MARK: &str = "[ZoneTransfer]\r\nZoneId=3\r\n";

    pub(super) fn stream(path: &Path) -> PathBuf {
        let mut name = OsString::from(path);
        name.push(":Zone.Identifier");
        name.into()
    }

    pub(super) fn has(path: &Path) -> bool {
        File::open(stream(path)).is_ok()
    }

    pub(super) fn write(path: &Path) -> std::io::Result<()> {
        // Without the file, Windows would make an empty one to put the mark on.
        let date = std::fs::metadata(path)?.modified()?;
        std::fs::write(stream(path), MARK)?;
        File::options().write(true).open(path)?.set_modified(date)
    }
}

#[cfg(all(test, windows))]
mod tests {
    use std::time::{Duration, SystemTime};

    use super::*;

    #[test]
    fn a_file_is_marked_and_keeps_its_date_and_its_bytes() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("Frieren - 01.mkv");
        std::fs::write(&path, b"video").unwrap();
        let date = SystemTime::UNIX_EPOCH + Duration::from_secs(1_600_000_000);
        let file = std::fs::File::options().write(true).open(&path).unwrap();
        file.set_modified(date).unwrap();
        drop(file);

        mark(&path);
        mark(&path);
        let said = std::fs::read_to_string(windows::stream(&path)).unwrap();
        assert_eq!(said, "[ZoneTransfer]\r\nZoneId=3\r\n");
        assert_eq!(std::fs::metadata(&path).unwrap().modified().unwrap(), date);
        assert_eq!(std::fs::read(&path).unwrap(), b"video");

        let moved = dir.path().join("moved.mkv");
        std::fs::rename(&path, &moved).unwrap();
        assert!(windows::has(&moved));
    }

    #[test]
    fn a_copy_has_the_mark_only_when_the_first_one_had_it() {
        let dir = tempfile::tempdir().unwrap();
        let at = |name: &str| dir.path().join(name);
        for name in ["own.mkv", "own copy.mkv", "got.mkv", "got copy.mkv"] {
            std::fs::write(at(name), b"video").unwrap();
        }
        mark(&at("got.mkv"));
        carry(&at("own.mkv"), &at("own copy.mkv"));
        carry(&at("got.mkv"), &at("got copy.mkv"));
        assert!(!windows::has(&at("own copy.mkv")));
        assert!(windows::has(&at("got copy.mkv")));
    }

    #[test]
    fn a_file_that_is_gone_does_not_come_back_empty() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("gone.mkv");
        mark(&path);
        assert!(!path.exists());
    }
}
