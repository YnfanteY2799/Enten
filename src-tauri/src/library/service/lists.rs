//! `library_export`, `library_import_look` and `library_import`.

use std::path::PathBuf;

use chrono::Local;
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

use super::Library;
use crate::db::Db;
use crate::error::IpcError;
use crate::library::emit_changed;
use crate::library::filing::blocking;
use crate::library::lists::{
    self, Entry, ListExported, ListFormat, ListImported, ListLook, Placed,
};
use crate::series::SeriesMatcher;
use crate::settings::Mode;
use crate::sources::SourceEngine;
use crate::trackers::did_not_answer;

/// AniList gives a page of this many at most.
const PER_REQUEST: usize = 50;
const BOTH: [Mode; 2] = [Mode::Anime, Mode::Manga];

/// Only what the two dialogs offer: a page must not name any file of the computer.
fn checked(path: &str, endings: &[&str]) -> Result<PathBuf, IpcError> {
    let path = PathBuf::from(path);
    let ending = path
        .extension()
        .map(|ending| ending.to_string_lossy().to_lowercase());
    if !path.is_absolute() || !ending.is_some_and(|ending| endings.contains(&ending.as_str())) {
        return Err(IpcError::new("invalid_args", "that is no file of a list"));
    }
    Ok(path)
}

async fn read(path: &str) -> Result<(ListFormat, Vec<Entry>), IpcError> {
    let path = checked(path, &["json", "csv", "xml", "gz"])?;
    let read = blocking(move || {
        Ok(std::fs::read(&path)
            .map_err(|e| IpcError::new("list_unreadable", e.to_string()))
            .and_then(|bytes| lists::read(&bytes)))
    });
    read.await?
}

async fn save(path: PathBuf, text: String) -> Result<(), IpcError> {
    blocking(move || {
        // The old file stays whole until the new one is.
        let half = path.with_extension("part");
        std::fs::write(&half, text)?;
        std::fs::rename(&half, &path)
    })
    .await
}

impl Library {
    /// `modes` has both or one. MyAnimeList has a list for each.
    pub async fn export(
        &self,
        db: &Db,
        path: &str,
        format: ListFormat,
        modes: &[Mode],
    ) -> Result<ListExported, IpcError> {
        if modes.is_empty() || format == ListFormat::Mal && modes.len() != 1 {
            return Err(IpcError::new("invalid_args", "one list a file"));
        }
        let ending = match format {
            ListFormat::Json => "json",
            ListFormat::Csv => "csv",
            ListFormat::Mal => "xml",
        };
        let path = checked(path, &[ending])?;
        let entries = lists::gather(db, modes).await?;
        let (text, series, left) = lists::write(format, entries)?;
        let shown = path.to_string_lossy().into_owned();
        save(path, text).await?;
        Ok(ListExported {
            path: shown,
            series,
            left,
        })
    }

    pub async fn look_at_list(&self, db: &Db, path: &str) -> Result<ListLook, IpcError> {
        let (format, entries) = read(path).await?;
        let total = entries.len();
        let anime = entries.iter().filter(|one| one.mode == Mode::Anime).count();
        let (placed, unknown) = lists::place(db, entries).await?;
        let mut here = 0;
        for mode in BOTH {
            let ids: Vec<i64> = placed
                .iter()
                .filter(|one| one.entry.mode == mode)
                .map(|one| one.series_id)
                .collect();
            here += lists::in_library(db, &ids).await?;
        }
        let nameless: Vec<String> = unknown
            .iter()
            .filter(|one| one.anilist_id.is_none() && one.mal_id.is_none())
            .map(|one| one.title.clone())
            .collect();
        let to_ask = unknown
            .iter()
            .filter(|one| one.anilist_id.is_none())
            .count()
            - nameless.len();
        Ok(ListLook {
            format,
            total,
            anime,
            manga: total - anime,
            known: here,
            to_ask,
            nameless,
        })
    }

    pub async fn import(
        &self,
        app: &AppHandle,
        db: &Db,
        path: &str,
        replace: bool,
    ) -> Result<ListImported, IpcError> {
        let _idle = self.claim().await?;
        let (_, entries) = read(path).await?;
        let total = entries.len();
        let tell = |done: usize| {
            let _ = app.emit(
                "enten:list-progress",
                json!({ "done": done, "total": total }),
            );
        };
        tell(0);
        let before = if replace {
            Some(self.keep_list(app, db).await?)
        } else {
            None
        };
        let (mut placed, unknown) = lists::place(db, entries).await?;
        let (told, unknown): (Vec<Entry>, Vec<Entry>) = unknown
            .into_iter()
            .partition(|one| one.anilist_id.is_some());
        let matcher = app.state::<SeriesMatcher>();
        // An AniList id is enough: what AniList says of it comes later.
        for entry in told {
            let Some(media) = entry.media() else { continue };
            let series_id = matcher.adopt_told(db, entry.mode, media).await?;
            placed.push(Placed { series_id, entry });
        }
        let (asked, mut left) = ask(app, db, unknown).await?;
        placed.extend(asked);
        let mut done = lists::put(db, placed, replace, tell).await?;
        left.sort_unstable();
        done.left = left;
        done.before = before;
        tell(total);
        for mode in BOTH {
            emit_changed(app, mode, &[]);
        }
        let (app, db) = (app.clone(), db.clone());
        tauri::async_runtime::spawn(async move { complete(&app, &db).await });
        Ok(done)
    }

    /// The library as it is, beside the database: an import that replaces can be taken back with it.
    async fn keep_list(&self, app: &AppHandle, db: &Db) -> Result<String, IpcError> {
        let failed = |e: String| IpcError::new("internal", e);
        let folder = app
            .path()
            .app_data_dir()
            .map_err(|e| failed(e.to_string()))?
            .join("lists");
        std::fs::create_dir_all(&folder).map_err(|e| failed(e.to_string()))?;
        let name = format!("library-{}.json", Local::now().format("%Y-%m-%d-%H%M%S"));
        let path = folder.join(name).to_string_lossy().into_owned();
        self.export(db, &path, ListFormat::Json, &BOTH).await?;
        Ok(path)
    }
}

/// Finds the entries by their MyAnimeList id. The titles of the ones that were not found come second.
async fn ask(
    app: &AppHandle,
    db: &Db,
    unknown: Vec<Entry>,
) -> Result<(Vec<Placed>, Vec<String>), IpcError> {
    let client = app.state::<SourceEngine>().http().client();
    let matcher = app.state::<SeriesMatcher>();
    for mode in BOTH {
        let ids: Vec<i64> = unknown
            .iter()
            .filter(|one| one.mode == mode)
            .filter_map(|one| one.mal_id)
            .collect();
        for some in ids.chunks(PER_REQUEST) {
            match matcher.store_mal(db, &client, mode, some).await {
                Ok(()) => {}
                Err(e) if !did_not_answer(&e) => return Err(e),
                Err(e) => {
                    // The ones found so far are kept, and the rest is named.
                    tracing::warn!(error = %e.message, "AniList did not answer about a list");
                    break;
                }
            }
        }
    }
    let (placed, left) = lists::place(db, unknown).await?;
    Ok((placed, left.into_iter().map(|one| one.title).collect()))
}

async fn complete(app: &AppHandle, db: &Db) {
    let client = app.state::<SourceEngine>().http().client();
    let matcher = app.state::<SeriesMatcher>();
    for mode in BOTH {
        let told = |ids: &[i64]| emit_changed(app, mode, ids);
        if let Err(e) = matcher.complete_told(db, &client, mode, told).await {
            tracing::warn!(error = %e.message, "the series of a list have no facts yet");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_lists_can_be_named() {
        assert!(checked("C:\\a\\list.JSON", &["json"]).is_ok() || cfg!(not(windows)));
        assert!(checked("list.json", &["json"]).is_err());
        assert!(checked("C:\\a\\enten.db", &["json", "csv"]).is_err());
    }
}
