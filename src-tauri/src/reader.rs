//! Reading. Enten's own reader is in `book` and `sitting` (`docs/reference/reader.md`). This file opens a chapter or a volume in the manga program
//! the user picked (`reader.external`, `docs/reference/library.md` §6.16). Such a program does not say how far one got, so nothing is marked as
//! read here.

pub(crate) mod arriving;
mod book;
mod novel;
mod places;
pub mod sitting;

pub use self::novel::text::{Block, Spot};
pub use self::places::Mark;

#[cfg(test)]
pub(crate) use self::novel::tests::epub;

pub(crate) use self::book::{
    begins_with, first_page, folder_of, is_archive, is_epub, is_novel, natural,
};

use std::path::{Path, PathBuf};
use std::process::Stdio;

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;
use tokio::process::Command;

use crate::db::Db;
use crate::error::IpcError;
use crate::library::mode_of_file;
use crate::player;
use crate::settings::{Mode, Settings, SettingsStore};

/// `ReaderFound` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReaderFound {
    pub name: String,
    pub path: String,
}

/// `ReaderOpened` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ReaderOpened {
    /// `None`: the program this computer uses for such files.
    pub name: Option<String>,
}

/// What opens a chapter.
#[derive(Debug, PartialEq)]
enum Way {
    /// Whatever this computer opens such files with.
    System,
    Program(PathBuf),
}

/// The programs for comics this computer has. It only looks at paths; nothing is started.
pub fn detect() -> Vec<ReaderFound> {
    first_of_each(places(), |path| path.is_file())
}

fn first_of_each(
    places: Vec<(&'static str, PathBuf)>,
    is_there: impl Fn(&Path) -> bool,
) -> Vec<ReaderFound> {
    let mut found: Vec<ReaderFound> = Vec::new();
    for (name, path) in places {
        if found.iter().any(|one| one.name == name) || !is_there(&path) {
            continue;
        }
        found.push(ReaderFound {
            name: name.to_owned(),
            path: path.to_string_lossy().into_owned(),
        });
    }
    found
}

/// They all open CBZ files.
#[cfg(target_os = "windows")]
fn places() -> Vec<(&'static str, PathBuf)> {
    const KNOWN: [(&str, &str, &str); 5] = [
        ("YACReader", "YACReader", "YACReader.exe"),
        ("CDisplayEx", "CDisplayEx", "CDisplayEx.exe"),
        ("NeeView", "NeeView", "NeeView.exe"),
        ("Honeyview", "Honeyview", "Honeyview.exe"),
        ("SumatraPDF", "SumatraPDF", "SumatraPDF.exe"),
    ];
    let base = |name: &str| std::env::var_os(name).map(PathBuf::from);
    let local = base("LOCALAPPDATA");
    let programs: Vec<PathBuf> = ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)"]
        .into_iter()
        .filter_map(base)
        .chain(local.iter().map(|dir| dir.join("Programs")))
        .chain(local.clone())
        .collect();
    KNOWN
        .into_iter()
        .flat_map(|(name, folder, file)| {
            let usual = programs.iter().map(move |dir| dir.join(folder).join(file));
            let told = player::registered(file);
            usual.chain(told).map(move |path| (name, path))
        })
        .collect()
}

#[cfg(target_os = "macos")]
fn places() -> Vec<(&'static str, PathBuf)> {
    let home = std::env::var_os("HOME").map(|home| PathBuf::from(home).join("Applications"));
    [PathBuf::from("/Applications")]
        .into_iter()
        .chain(home)
        .map(|dir| {
            (
                "YACReader",
                dir.join("YACReader.app/Contents/MacOS/YACReader"),
            )
        })
        .collect()
}

#[cfg(target_os = "linux")]
fn places() -> Vec<(&'static str, PathBuf)> {
    [
        ("YACReader", "YACReader"),
        ("MComix", "mcomix"),
        ("Zathura", "zathura"),
    ]
    .into_iter()
    .flat_map(|(name, file)| {
        player::on_path(file)
            .into_iter()
            .map(move |path| (name, path))
    })
    .collect()
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
fn places() -> Vec<(&'static str, PathBuf)> {
    Vec::new()
}

fn choose(settings: &Settings) -> Result<Way, IpcError> {
    let external = settings.reader.get("external");
    let text = |key: &str| {
        external
            .and_then(|external| external.get(key))
            .and_then(|value| value.as_str())
            .unwrap_or_default()
    };
    match text("kind") {
        "system" => Ok(Way::System),
        "program" => {
            let path = PathBuf::from(text("path"));
            if path.is_absolute() && path.is_file() {
                Ok(Way::Program(path))
            } else {
                Err(IpcError::new(
                    "reader_not_found",
                    "the program is not where it was",
                ))
            }
        }
        _ => Err(IpcError::new("reader_not_set", "no program is picked yet")),
    }
}

/// Where the file is, when it is a book of the library that may be shown.
async fn book(db: &Db, file_id: i64, hide18: bool) -> Result<PathBuf, IpcError> {
    let unknown = || IpcError::new("not_found", "that file is not in the library");
    let (path, adult): (String, bool) = sqlx::query_as(
        "SELECT f.path, COALESCE(json_extract(s.metadata_json, '$.adult'), 0) \
         FROM files f LEFT JOIN series s ON s.id = f.series_id WHERE f.id = ?1",
    )
    .bind(file_id)
    .fetch_optional(&db.reader)
    .await?
    .ok_or_else(unknown)?;
    if hide18 && adult {
        return Err(unknown());
    }
    if mode_of_file(&path) != Some(Mode::Manga) {
        return Err(IpcError::new("invalid_args", "that file is not a book"));
    }
    let path = PathBuf::from(path);
    let there = path.clone();
    // Not `missing_at`: a drive that is back is seen here before the library noticed.
    let there = tokio::task::spawn_blocking(move || there.is_file()).await;
    if !there.unwrap_or(false) {
        return Err(IpcError::new(
            "file_missing",
            "the file is not where it was. It may be on a drive that is not connected.",
        ));
    }
    Ok(path)
}

/// `reader_open`. The file is looked at first, as every file that Enten opens.
pub async fn open(app: &AppHandle, db: &Db, file_id: i64) -> Result<ReaderOpened, IpcError> {
    let settings = app.state::<SettingsStore>().get().await?;
    let path = book(db, file_id, settings.hide18()).await?;
    if crate::library::is_page(&path.to_string_lossy()) {
        return Err(IpcError::new(
            "reader_loose",
            "a folder of pictures only opens in Enten",
        ));
    }
    let way = choose(&settings)?;
    player::check(&path).await?;
    let failed = |e: String| IpcError::new("reader_failed", e);
    match way {
        Way::System => {
            let file = path.to_string_lossy().into_owned();
            app.opener()
                .open_path(file, None::<&str>)
                .map_err(|e| failed(e.to_string()))?;
            Ok(ReaderOpened { name: None })
        }
        Way::Program(program) => {
            start(&program, &path).map_err(|e| failed(e.to_string()))?;
            let name = program.file_stem().unwrap_or_default();
            Ok(ReaderOpened {
                name: Some(name.to_string_lossy().into_owned()),
            })
        }
    }
}

/// It stays open when Enten closes.
fn start(program: &Path, file: &Path) -> std::io::Result<()> {
    let mut child = Command::new(program)
        .arg(file)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(false)
        .spawn()?;
    // Somebody has to wait for it, or Linux and macOS keep its entry after it closed.
    tauri::async_runtime::spawn(async move {
        let _ = child.wait().await;
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, Priority};
    use serde_json::json;

    async fn with(external: serde_json::Value) -> Settings {
        let mut settings = player::tests::settings(json!({})).await;
        settings.reader.insert("external".into(), external);
        settings
    }

    #[tokio::test]
    async fn a_program_has_to_be_picked_and_still_be_there() {
        let me = std::env::current_exe().unwrap();
        let mine = json!({ "kind": "program", "path": me.to_string_lossy() });
        let system = json!({ "kind": "system" });
        assert_eq!(choose(&with(mine).await).unwrap(), Way::Program(me));
        assert_eq!(choose(&with(system).await).unwrap(), Way::System);
        for (external, code) in [
            (json!(null), "reader_not_set"),
            (json!({ "kind": "none" }), "reader_not_set"),
            (
                json!({ "kind": "program", "path": "/no/such/reader" }),
                "reader_not_found",
            ),
            // A name alone would start whatever has it on the PATH.
            (
                json!({ "kind": "program", "path": "cmd.exe" }),
                "reader_not_found",
            ),
        ] {
            assert_eq!(choose(&with(external).await).unwrap_err().code, code);
        }
    }

    #[test]
    fn each_program_shows_once_and_only_when_it_is_there() {
        let places = vec![
            ("A", PathBuf::from("/1/a")),
            ("A", PathBuf::from("/2/a")),
            ("A", PathBuf::from("/3/a")),
            ("B", PathBuf::from("/1/b")),
        ];
        let found = first_of_each(places, |path| !path.starts_with("/1"));
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].path, PathBuf::from("/2/a").to_string_lossy());
    }

    #[tokio::test]
    async fn only_books_of_the_library_are_opened() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let chapter = dir.path().join("Berserk - c001.cbz");
        std::fs::write(&chapter, b"PK").unwrap();
        for (id, path) in [
            (1, chapter.clone()),
            (2, dir.path().join("Berserk - c002.cbz")),
            (3, dir.path().join("Frieren - 01.mkv")),
        ] {
            let row = sqlx::query(
                "INSERT INTO files (id, path, size_bytes, mtime, seen_at) VALUES (?1, ?2, 1, 1, 1)",
            );
            let row = row.bind(id).bind(path.to_string_lossy().into_owned());
            db.execute(Priority::User, row).await.unwrap();
        }
        assert_eq!(book(&db, 1, false).await.unwrap(), chapter);
        let row = sqlx::query("UPDATE files SET missing_at = 1 WHERE id = 1");
        db.execute(Priority::User, row).await.unwrap();
        assert!(book(&db, 1, false).await.is_ok(), "it is back already");
        for (id, code) in [(2, "file_missing"), (3, "invalid_args"), (4, "not_found")] {
            assert_eq!(book(&db, id, false).await.unwrap_err().code, code);
        }
    }
}
