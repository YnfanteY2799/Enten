//! Test folders that Windows could not remove.
//!
//! Trap: a test makes its folder with `tempfile` and opens a database in it. When the test ends the folder
//! is removed, but the database closes a moment later, and Windows does not delete an open file. `tempfile`
//! says nothing about it. Each run of the tests left more than 500 folders and about 1 GB in the temp
//! folder.
//!
//! So [`note`] keeps the folder of every database a test opens, and removes what is left of it when the
//! thread of the test ends. The runtime of the test is gone by then, and the database with it.

use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// How often a folder is tried. The database closes on a thread of its own, a moment after the runtime.
const TRIES: u32 = 400;

const PAUSE: Duration = Duration::from_millis(5);

thread_local! {
    static NOTED: Noted = const { Noted(RefCell::new(Vec::new())) };
}

struct Noted(RefCell<Vec<PathBuf>>);

impl Drop for Noted {
    fn drop(&mut self) {
        remove(self.0.get_mut());
    }
}

/// Keeps the folder of a test's database, to remove it when the thread of the test ends.
pub fn note(database: &Path) {
    let Some(folder) = database.parent().filter(|folder| is_of_a_test(folder)) else {
        return;
    };
    if on_the_thread_of_a_test() {
        let _ = NOTED.try_with(|noted| noted.0.borrow_mut().push(folder.to_path_buf()));
    }
}

/// True for a folder that `tempfile::tempdir()` made.
fn is_of_a_test(folder: &Path) -> bool {
    let named = folder.file_name().and_then(|name| name.to_str());
    folder.parent() == Some(std::env::temp_dir().as_path())
        && named.is_some_and(|name| name.starts_with(".tmp"))
}

/// True on the thread that the test harness made for one test, which it names after the test.
///
/// Trap: only that thread ends after the test and after all the test owns. A thread of the runtime, or
/// one the test made, can end while the test still uses the folder.
fn on_the_thread_of_a_test() -> bool {
    std::thread::current()
        .name()
        .is_some_and(|name| name.contains("::"))
}

fn remove(folders: &mut Vec<PathBuf>) {
    for _ in 0..TRIES {
        folders.retain(|folder| folder.exists() && std::fs::remove_dir_all(folder).is_err());
        if folders.is_empty() {
            return;
        }
        std::thread::sleep(PAUSE);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What `#[tokio::test]` does, on a thread named like the one of a test.
    fn a_test_with_a_database(thread: &str) -> PathBuf {
        let (tell, told) = std::sync::mpsc::channel();
        let test = move || {
            let runtime = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .unwrap();
            runtime.block_on(async {
                let dir = tempfile::tempdir().unwrap();
                let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
                let one = sqlx::query_scalar::<_, i64>("SELECT 1");
                assert_eq!(one.fetch_one(&db.reader).await.unwrap(), 1);
                std::fs::write(dir.path().join("a file of the test"), b"x").unwrap();
                tell.send(dir.path().to_path_buf()).unwrap();
            });
        };
        let thread = std::thread::Builder::new().name(thread.into());
        thread.spawn(test).unwrap().join().unwrap();
        told.recv().unwrap()
    }

    #[test]
    fn the_folder_of_a_test_is_gone_when_the_test_ends() {
        let folder = a_test_with_a_database("some::tests::a_test");
        assert!(!folder.exists(), "{} is left", folder.display());
    }

    #[test]
    fn only_a_folder_that_tempfile_made_is_noted() {
        let temp = std::env::temp_dir();
        assert!(is_of_a_test(&temp.join(".tmpAb12Cd")));
        assert!(!is_of_a_test(&temp.join("Enten")));
        assert!(!is_of_a_test(&temp.join(".tmpAb12Cd").join("Manga")));
        assert!(!is_of_a_test(Path::new("C:/Users/me/.tmpAb12Cd")));
    }
}
