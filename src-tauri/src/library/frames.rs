//! Pictures out of the videos (D-93): one for each episode, and small ones along the bar of the player.
//!
//! They are files in `images/frames`, one folder for each video as it is now. All of them can be made again.
//!
//! The folder is shared: the picture an episode was left at (`player/frames.rs`) is a file in it, and while one is taken a
//! folder `new-<unit>` too. Only what `key` names belongs to this file.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use serde::Serialize;
use tauri::{AppHandle, Manager};

use super::filing::{blocking, failed};
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::player::watch::{Watching, probe};
use crate::quiet;
use crate::series::covers::cover_base;

/// Between two pictures along the bar.
const STEP_S: f64 = 10.0;
/// The bar is made in rounds: every eighth first, so that there is something near everywhere soon.
const ROUNDS: [usize; 4] = [8, 4, 2, 1];
/// The video has begun by then.
const AFTER: Duration = Duration::from_secs(3);
/// Between two pictures, for the video that plays.
const REST: Duration = Duration::from_millis(30);
/// So many videos keep the ones along their bar.
const KEPT: usize = 40;
/// Where one is taken: past the opening, and before anything that gives the end away.
const PLACES: [f64; 4] = [0.35, 0.5, 0.22, 0.12];
/// One of a single colour is smaller than this.
const PLAIN: u64 = 5 * 1024;

/// Where the pictures are, and whose bar is being made.
#[derive(Debug)]
pub struct Frames {
    folder: PathBuf,
    making: parking_lot::Mutex<HashSet<i64>>,
}

/// `BarFrames` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BarFrames {
    /// The address of one, up to its number.
    pub base: String,
    pub step_s: f64,
    pub count: usize,
}

/// The name of the folder of a video as it is now.
fn key(id: i64, size: i64, mtime: i64) -> String {
    format!("{id}-{size:x}-{mtime:x}")
}

/// Whether `key` made this name. Anything else in the folder is of the player, and not for `tidy`.
fn is_key(name: &str) -> bool {
    let hex = |part: &str| !part.is_empty() && part.chars().all(|c| c.is_ascii_hexdigit());
    name.split('-').count() == 3 && name.split('-').all(hex)
}

/// The address of the picture of an episode.
pub(super) fn still_url(id: i64, size: i64, mtime: i64) -> String {
    format!("{}frame/{}/0", cover_base!(), key(id, size, mtime))
}

impl Frames {
    pub fn new(app_data: &Path) -> Self {
        Self {
            folder: app_data.join("images").join("frames"),
            making: parking_lot::Mutex::default(),
        }
    }

    /// The file behind `/frame/<key>/<name>`. Only names this file made.
    pub fn file_of(&self, path: &str) -> Option<PathBuf> {
        let (key, name) = path.strip_prefix("/frame/")?.split_once('/')?;
        let plain = |text: &str, also: fn(char) -> bool| {
            !text.is_empty()
                && text.len() <= 64
                && text.chars().all(|c| c.is_ascii_hexdigit() || also(c))
        };
        (plain(key, |c| c == '-') && plain(name, |c| c == 's'))
            .then(|| self.folder.join(key).join(format!("{name}.jpg")))
    }

    /// Takes the picture of an episode. `prober` has nothing open.
    pub(super) async fn still(
        &self,
        prober: &mut probe::Prober,
        path: &Path,
        (id, size, mtime): (i64, i64, i64),
    ) -> bool {
        let folder = self.folder.join(key(id, size, mtime));
        if tokio::fs::create_dir_all(&folder).await.is_err() {
            return false;
        }
        let (part, whole) = (folder.join("part.jpg"), folder.join("0.jpg"));
        let mut best = 0;
        if let Ok(length) = prober.open_for_frames(path, 480).await {
            for place in PLACES {
                if !prober.frame(length * place, &part).await {
                    continue;
                }
                let bytes = tokio::fs::metadata(&part)
                    .await
                    .map_or(0, |meta| meta.len());
                if bytes > best && tokio::fs::rename(&part, &whole).await.is_ok() {
                    best = bytes;
                }
                if best > PLAIN {
                    break;
                }
            }
        }
        prober.shut();
        let _ = tokio::fs::remove_file(&part).await;
        best > 0
    }

    /// Makes the ones along the bar, coarse to fine.
    async fn bar(&self, library: &Path, path: &Path, folder: &Path) -> Result<(), IpcError> {
        let mut prober = probe::Prober::new(library)?;
        let length = prober
            .open_for_frames(path, 240)
            .await
            .map_err(|why| IpcError::new("file_broken", why))?;
        for number in order(count_of(length)) {
            let to = folder.join(format!("s{number}.jpg"));
            if tokio::fs::try_exists(&to).await.unwrap_or(false) {
                continue;
            }
            let part = folder.join("spart.jpg");
            if prober.frame(number as f64 * STEP_S, &part).await {
                tokio::fs::rename(&part, &to).await.map_err(unsaved)?;
            }
            tokio::time::sleep(REST).await;
        }
        tokio::fs::write(folder.join("bar"), b"")
            .await
            .map_err(unsaved)?;
        Ok(())
    }

    /// Away with the folders of videos that Enten no longer knows or that changed, and with the bars that were not used for the
    /// longest time. A picture that somebody deleted is made again.
    pub(super) async fn tidy(&self, db: &Db) -> Result<(), IpcError> {
        // A file on a drive that is not here keeps its own.
        let known = sqlx::query_as::<_, (i64, i64, i64, bool)>(
            "SELECT f.id, f.size_bytes, f.mtime, p.found IS 1 FROM files f \
             LEFT JOIN file_frames p ON p.file_id = f.id AND p.size_bytes = f.size_bytes AND p.mtime = f.mtime",
        )
        .fetch_all(&db.reader)
        .await?;
        let folder = self.folder.clone();
        let gone = blocking(move || {
            let keys = known.iter().map(|one| key(one.0, one.1, one.2)).collect();
            if folder.is_dir() {
                tidy(&folder, &keys)?;
            }
            let gone = known.into_iter().filter(|&(id, size, mtime, found)| {
                found && !folder.join(key(id, size, mtime)).join("0.jpg").exists()
            });
            Ok(gone.map(|one| one.0).collect::<Vec<i64>>())
        })
        .await?;
        for id in gone {
            let query = sqlx::query("DELETE FROM file_frames WHERE file_id = ?1").bind(id);
            db.execute(Priority::Background, query).await?;
        }
        Ok(())
    }
}

fn unsaved(e: std::io::Error) -> IpcError {
    failed(&e.to_string())
}

fn count_of(length: f64) -> usize {
    (length / STEP_S).floor() as usize + 1
}

/// Each number once, coarse to fine.
fn order(count: usize) -> Vec<usize> {
    let mut out: Vec<usize> = Vec::with_capacity(count);
    for (round, step) in ROUNDS.into_iter().enumerate() {
        let before = round.checked_sub(1).map(|round| ROUNDS[round]);
        out.extend(
            (0..count)
                .step_by(step)
                .filter(|number| before.is_none_or(|before| number % before != 0)),
        );
    }
    out
}

fn tidy(folder: &Path, known: &HashSet<String>) -> std::io::Result<()> {
    let mut bars: Vec<(SystemTime, PathBuf)> = Vec::new();
    for one in std::fs::read_dir(folder)? {
        let one = one?;
        let name = one.file_name();
        let name = name.to_string_lossy();
        if !is_key(&name) {
            continue;
        }
        if !known.contains(name.as_ref()) {
            std::fs::remove_dir_all(one.path())?;
        } else if let Ok(meta) = std::fs::metadata(one.path().join("bar")) {
            bars.push((meta.modified()?, one.path()));
        }
    }
    bars.sort_by_key(|bar| std::cmp::Reverse(bar.0));
    for (_, folder) in bars.into_iter().skip(KEPT) {
        for one in std::fs::read_dir(folder)? {
            let one = one?;
            let name = one.file_name();
            if name != "0.jpg" {
                std::fs::remove_file(one.path())?;
            }
        }
    }
    Ok(())
}

/// Writes down whether there is a picture.
pub(super) async fn keep(
    db: &Db,
    (id, size, mtime): (i64, i64, i64),
    found: bool,
) -> Result<(), IpcError> {
    let query = sqlx::query(
        "INSERT INTO file_frames (file_id, size_bytes, mtime, found) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM files WHERE id = ?1) \
         ON CONFLICT (file_id) DO UPDATE SET size_bytes = excluded.size_bytes, mtime = excluded.mtime, found = excluded.found",
    )
    .bind(id)
    .bind(size)
    .bind(mtime)
    .bind(found);
    db.execute(Priority::Background, query).await?;
    Ok(())
}

/// `frames_ask`: the ones along the bar of a video that plays. They are made from now on, if they are not there.
pub async fn ask(app: &AppHandle, db: &Db, file_id: i64) -> Result<Option<BarFrames>, IpcError> {
    let row: Option<(String, i64, i64, Option<f64>)> = sqlx::query_as(
        "SELECT f.path, f.size_bytes, f.mtime, m.duration_s FROM files f \
         LEFT JOIN file_media m ON m.file_id = f.id AND m.size_bytes = f.size_bytes AND m.mtime = f.mtime \
         WHERE f.id = ?1 AND f.missing_at IS NULL",
    )
    .bind(file_id)
    .fetch_optional(&db.reader)
    .await?;
    let Some((path, size, mtime, length)) = row else {
        return Err(IpcError::new("not_found", "that file is not there"));
    };
    let Some(library) = probe::library(app) else {
        return Ok(None);
    };
    let frames = app.state::<Frames>();
    let key = key(file_id, size, mtime);
    let folder = frames.folder.join(&key);
    let found = BarFrames {
        base: format!("{}frame/{key}/s", cover_base!()),
        step_s: STEP_S,
        // While its length is not known, the page goes by what the player says.
        count: length.map_or(0, count_of),
    };
    let done = folder.join("bar");
    if tokio::fs::try_exists(&done).await.unwrap_or(false) {
        // Used now: it stays longer than the others.
        let _ = tokio::fs::write(&done, b"").await;
        return Ok(Some(found));
    }
    if !frames.making.lock().insert(file_id) {
        return Ok(Some(found));
    }
    tokio::fs::create_dir_all(&folder).await.map_err(unsaved)?;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(AFTER).await;
        let frames = app.state::<Frames>();
        // Closed again, or a game runs beside it: they are made the next time.
        if app.state::<Watching>().is_playing()
            && !quiet::is_on()
            && let Err(e) = frames.bar(&library, Path::new(&path), &folder).await
        {
            tracing::warn!(error = %e.message, "the pictures along the bar were not made");
        }
        frames.making.lock().remove(&file_id);
    });
    Ok(Some(found))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coarse_to_fine_and_each_once() {
        let found = order(13);
        assert_eq!(found, [0, 8, 4, 12, 2, 6, 10, 1, 3, 5, 7, 9, 11]);
        assert_eq!(order(1), [0]);
        assert_eq!(count_of(1440.0), 145);
    }

    #[test]
    fn only_names_of_its_own() {
        let frames = Frames::new(Path::new("data"));
        let file = frames.file_of("/frame/12-ff-18c/s7").unwrap();
        assert!(file.ends_with("images/frames/12-ff-18c/s7.jpg"));
        assert_eq!(
            still_url(12, 255, 396).rsplit("/frame/").next(),
            Some("12-ff-18c/0")
        );
        for wrong in [
            "/frame/../0",
            "/frame/12-ff-18c/..",
            "/frame/12-ff-18c/a/b",
            "/frame/12-ff-18c/",
            "/frame/C:/0",
            "/12",
        ] {
            assert_eq!(frames.file_of(wrong), None, "{wrong}");
        }
    }

    #[test]
    fn what_is_gone_goes_and_old_bars_too() {
        let dir = tempfile::tempdir().unwrap();
        let mut known = HashSet::new();
        for n in 0..=KEPT {
            let folder = dir.path().join(format!("{n}-1-1"));
            std::fs::create_dir(&folder).unwrap();
            for name in ["0.jpg", "s0.jpg", "bar"] {
                std::fs::write(folder.join(name), b"x").unwrap();
            }
            let at = SystemTime::UNIX_EPOCH + Duration::from_secs(n as u64 * 60);
            let bar = std::fs::File::options()
                .write(true)
                .open(folder.join("bar"));
            bar.unwrap().set_modified(at).unwrap();
            known.insert(format!("{n}-1-1"));
        }
        known.remove("7-1-1");
        std::fs::create_dir(dir.path().join("99-1-1")).unwrap();
        std::fs::write(dir.path().join("99-1-1").join("bar"), b"").unwrap();
        known.insert("99-1-1".into());
        tidy(dir.path(), &known).unwrap();
        assert!(!dir.path().join("7-1-1").exists());
        // The oldest bar went, its picture did not.
        assert!(!dir.path().join("0-1-1").join("s0.jpg").exists());
        assert!(dir.path().join("0-1-1").join("0.jpg").exists());
        assert!(dir.path().join("1-1-1").join("s0.jpg").exists());
    }

    /// `ENTEN_TEST_LIBMPV` and `ENTEN_TEST_MEDIA`, as in `probe.rs`.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "needs libmpv"]
    async fn real_videos_give_their_pictures() {
        let folder = |name: &str| PathBuf::from(std::env::var(name).unwrap());
        let mpv = probe::in_folder(&folder("ENTEN_TEST_LIBMPV")).unwrap();
        let media = folder("ENTEN_TEST_MEDIA");
        let dir = tempfile::tempdir().unwrap();
        let frames = Frames::new(dir.path());
        let mut prober = probe::Prober::new(&mpv).unwrap();
        for (id, name, found) in [
            (1, "ok.mkv", true),
            (2, "hdr.mkv", true),
            (3, "a.mp4", true),
            (4, "trash.mkv", false),
        ] {
            let begun = std::time::Instant::now();
            let got = frames
                .still(&mut prober, &media.join(name), (id, 1, 1))
                .await;
            println!("{name} {:?}", begun.elapsed());
            assert_eq!(got, found, "{name}");
            let file = frames.file_of(&format!("/frame/{id}-1-1/0")).unwrap();
            assert_eq!(file.exists(), found, "{name}");
        }
        let bar = dir.path().join("bar");
        std::fs::create_dir(&bar).unwrap();
        let begun = std::time::Instant::now();
        frames
            .bar(&mpv, &media.join("long.mkv"), &bar)
            .await
            .unwrap();
        println!("bar {:?}", begun.elapsed());
        for number in 0..=5 {
            let size = bar.join(format!("s{number}.jpg")).metadata().unwrap().len();
            assert!((500..60_000).contains(&size), "{number}: {size}");
        }
        assert!(bar.join("bar").exists());
    }
}
