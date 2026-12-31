//! Looks at the files of the library, one at a time and only while nothing plays.

use std::collections::BTreeSet;
use std::path::Path;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};

use super::Library;
use crate::db::Db;
use crate::engine::TorrentEngine;
use crate::error::IpcError;
use crate::library::duplicates::Cleaned;
use crate::library::edit::{self, Files};
use crate::library::filing::blocking;
use crate::library::frames::{self, Frames};
use crate::library::media::{self, Due, Health, Wants};
use crate::library::scan::is_away;
use crate::library::subtitles::{self, AddedSubtitles, NewSubtitle};
use crate::library::{emit_changed, modes_of, paths_of, places};
use crate::player::watch::{Watching, probe};
use crate::settings::{Mode, SettingsStore};

/// After the last change in the library.
const AFTER: Duration = Duration::from_secs(5);
/// Between two files nobody asked to have checked.
const REST: Duration = Duration::from_millis(300);
/// While something plays.
const WAIT: Duration = Duration::from_secs(15);
/// The page hears of what was found this often.
const TELL_EVERY: Duration = Duration::from_secs(12);

impl Library {
    pub(super) async fn keep_media(&self, app: &AppHandle, db: &Db) {
        loop {
            self.0.media_due.notified().await;
            tokio::time::sleep(AFTER).await;
            self.0.looking.store(true, Ordering::Release);
            let done = self.look_at_files(app, db).await;
            self.0.looking.store(false, Ordering::Release);
            if let Err(e) = done {
                tracing::warn!(error = %e.message, "the files were not looked at");
            }
        }
    }

    async fn look_at_files(&self, app: &AppHandle, db: &Db) -> Result<(), IpcError> {
        let library = probe::library(app);
        let frames = app.state::<Frames>();
        frames.tidy(db).await?;
        let now = app.state::<SettingsStore>().get().await?.library.clone();
        let asked = self.0.asked.load(Ordering::Acquire);
        let mut prober = None;
        let mut seen: BTreeSet<(bool, i64)> = BTreeSet::new();
        let mut told = Instant::now();
        let mut left: Vec<Due> = media::due(db, asked || now.check_files, now.stills).await?;
        left.reverse();
        while let Some(due) = left.pop() {
            let asked = self.0.asked.load(Ordering::Acquire);
            let settings = app.state::<SettingsStore>().get().await?;
            let look = due.look && (asked || settings.library.check_files);
            let frame = due.frame && settings.library.stills;
            if !look && !frame {
                continue;
            }
            while app.state::<Watching>().is_playing() {
                prober = None;
                tokio::time::sleep(WAIT).await;
            }
            let path = due.path.clone();
            // One that is only in the cloud would be downloaded, and one that is gone is for the scan.
            let here =
                blocking(move || Ok(path.metadata().is_ok_and(|meta| !is_away(&meta)))).await?;
            if !here {
                continue;
            }
            let looked = match (due.mode, &library) {
                (Mode::Manga, _) => {
                    let path = due.path.clone();
                    match blocking(move || Ok(media::look_at_book(&path))).await? {
                        Some(looked) => Some(looked),
                        None => continue,
                    }
                }
                (Mode::Anime, Some(library)) => {
                    let one = match prober.take() {
                        Some(one) => one,
                        None => probe::Prober::new(library)?,
                    };
                    let one = prober.insert(one);
                    let looked = if look {
                        Some(one.look(&due.path).await)
                    } else {
                        None
                    };
                    let broken = |looked: &probe::Looked| looked.whole == probe::Whole::Broken;
                    let broken = looked.as_ref().is_some_and(broken);
                    let this = (due.id, due.size, due.mtime);
                    let found = frame && !broken && frames.still(one, &due.path, this).await;
                    // One that was moved or replaced meanwhile says nothing about itself.
                    if (broken || (frame && !found)) && !due.path.exists() {
                        continue;
                    }
                    if frame {
                        frames::keep(db, this, found).await?;
                    }
                    looked
                }
                (Mode::Anime, None) => continue,
            };
            if look {
                media::keep(db, &due, looked).await?;
            }
            seen.insert((due.mode == Mode::Manga, due.series_id));
            if told.elapsed() > TELL_EVERY {
                tell(app, &mut seen);
                told = Instant::now();
            }
            if !asked {
                tokio::time::sleep(REST).await;
            }
        }
        self.0.asked.store(false, Ordering::Release);
        tell(app, &mut seen);
        Ok(())
    }

    /// `health_list`.
    pub async fn health(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        hide18: bool,
    ) -> Result<Health, IpcError> {
        let settings = app.state::<SettingsStore>().get().await?;
        let (audio, subs) = probe::preferred(&settings);
        let mut health = media::list(db, mode, hide18, &Wants { audio, subs }).await?;
        health.running = self.0.looking.load(Ordering::Acquire);
        health.able = mode == Mode::Manga || probe::library(app).is_some();
        Ok(health)
    }

    /// `health_check`: all of them again, now.
    pub async fn check_health(&self, db: &Db, mode: Mode) -> Result<(), IpcError> {
        media::forget(db, mode).await?;
        self.0.asked.store(true, Ordering::Release);
        self.0.media_due.notify_one();
        Ok(())
    }

    /// `health_fine`.
    pub async fn call_fine(
        &self,
        app: &AppHandle,
        db: &Db,
        file_ids: &[i64],
        fine: bool,
    ) -> Result<(), IpcError> {
        media::fine(db, file_ids, fine).await?;
        let going = media::along(db, file_ids).await?;
        self.tell_of(app, db, going.iter().filter_map(|one| one.2)).await
    }

    /// `files_bin`: files to the recycle bin, with their subtitles. What was watched of them stays.
    pub async fn bin_files(
        &self,
        app: &AppHandle,
        db: &Db,
        file_ids: &[i64],
    ) -> Result<Cleaned, IpcError> {
        if file_ids.is_empty() {
            return Err(IpcError::new("invalid_args", "no file was picked"));
        }
        // As in `remove`.
        let _scanning = self.0.scanning.lock().await;
        let engine = app.state::<TorrentEngine>();
        let _moving = engine.filing_lock().lock().await;
        let (folders, _) = places(Some(app), Path::new("")).await?;
        let going = media::along(db, file_ids).await?;
        let videos = media::videos_of(db, file_ids).await?;
        let series: BTreeSet<i64> = going.iter().filter_map(|one| one.2).collect();
        let cleaned = Cleaned {
            removed: going.len(),
            freed: going.iter().map(|one| one.3).sum(),
        };
        let files = Files::new(going.into_iter().map(|one| (one.0, one.1)).collect());
        engine.library_changed(Some(app), db, &files.ids()).await?;
        let list: Vec<i64> = series.iter().copied().collect();
        let binned = edit::bin_files(db, paths_of(&folders), list, files, |paths| {
            trash::delete_all(paths).map_err(|e| e.to_string())
        })
        .await;
        self.look_again(db, &videos).await?;
        self.tell_of(app, db, series.into_iter()).await?;
        binned.map(|()| cleaned)
    }

    /// `subtitle_add`: subtitles from anywhere go beside this video. Those that did not are named.
    pub async fn add_subtitles(
        &self,
        app: &AppHandle,
        db: &Db,
        file_id: i64,
        files: Vec<NewSubtitle>,
    ) -> Result<AddedSubtitles, IpcError> {
        let settings = app.state::<SettingsStore>().get().await?;
        let engine = app.state::<TorrentEngine>();
        let added =
            subtitles::add(db, &settings.safety, engine.filing_lock(), file_id, files).await?;
        if added.added > 0 {
            self.look_again(db, &[file_id]).await?;
            let (_, series) = subtitles::video(db, file_id).await?;
            self.tell_of(app, db, series.into_iter()).await?;
        }
        Ok(added)
    }

    async fn look_again(&self, db: &Db, videos: &[i64]) -> Result<(), IpcError> {
        if !videos.is_empty() {
            media::again(db, videos).await?;
            self.0.media_due.notify_one();
        }
        Ok(())
    }

    async fn tell_of(
        &self,
        app: &AppHandle,
        db: &Db,
        series: impl Iterator<Item = i64>,
    ) -> Result<(), IpcError> {
        let series: Vec<i64> = series.collect::<BTreeSet<_>>().into_iter().collect();
        for mode in modes_of(db, &series).await? {
            emit_changed(app, mode, &series);
        }
        Ok(())
    }
}

fn tell(app: &AppHandle, seen: &mut BTreeSet<(bool, i64)>) {
    for (manga, mode) in [(false, Mode::Anime), (true, Mode::Manga)] {
        let ids: Vec<i64> = seen
            .iter()
            .filter(|one| one.0 == manga)
            .map(|one| one.1)
            .collect();
        if !ids.is_empty() {
            emit_changed(app, mode, &ids);
        }
    }
    seen.clear();
}
