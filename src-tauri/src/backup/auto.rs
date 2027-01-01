//! The backups Enten makes by itself (SPEC §17.5): one every week or as often as `storage.backupEvery` says, one before a new version changes the database, and
//! one before a restore. They are normal `.enten-backup` files in `<app data>/backups`; the first kind goes to the folder of
//! `storage.backupFolder` when there is one. When that is not there, it is made here meanwhile.

use std::fs::File;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Serialize;
use serde_json::json;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
use sqlx::{ConnectOptions, Connection};
use tauri::{AppHandle, Emitter, Manager};
use zip::ZipArchive;

use super::{
    BackupCounts, BackupSummary, ExportResult, Snapshot, db_err, device_name,
    latest_migration_version, pack, schema_version, snapshot,
};
use crate::clock::now_ms;
use crate::db::Db;
use crate::error::IpcError;
use crate::player::watch::Watching;
use crate::quiet;
use crate::settings::{BackupEvery, SettingsStore, Storage};

const FOLDER: &str = "backups";
/// After a start there is enough to do.
const FIRST_LOOK: Duration = Duration::from_secs(3 * 60);
const LOOK_EVERY: Duration = Duration::from_secs(20 * 60);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Why {
    /// It was time.
    Time,
    /// Before a new version changed the database.
    Update,
    /// Before a restore took its place.
    Restore,
}

impl Why {
    const ALL: [Self; 3] = [Self::Time, Self::Update, Self::Restore];

    /// How its file name ends.
    fn mark(self) -> &'static str {
        match self {
            Self::Time => "auto",
            Self::Update => "before-update",
            Self::Restore => "before-restore",
        }
    }
}

/// So many of the last ones before an update, and before a restore, stay.
const KEPT_BEFORE: usize = 2;

/// `Backup` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    pub path: String,
    pub why: Why,
    pub created_at: i64,
    pub bytes: u64,
    pub app: String,
    /// The computer it was made on. Several can share a folder.
    pub device: String,
    pub counts: BackupCounts,
}

/// `BackupTrouble` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Trouble {
    /// `away`: the folder is not there, and the backups are made in Enten's own. `failed`: there was none.
    pub kind: &'static str,
    pub detail: Option<String>,
}

/// What was wrong the last time Enten looked. Nothing when the last one is where it belongs.
#[derive(Default)]
pub struct Troubles(parking_lot::Mutex<Option<Trouble>>);

impl Troubles {
    pub fn now(&self) -> Option<Trouble> {
        self.0.lock().clone()
    }

    /// Whether this is news.
    fn set(&self, trouble: Option<Trouble>) -> bool {
        let mut now = self.0.lock();
        let kind = |one: &Option<Trouble>| one.as_ref().map(|one| one.kind);
        let news = trouble.is_some() && kind(&now) != kind(&trouble);
        *now = trouble;
        news
    }
}

/// Where the ones go that are made because it was time.
#[derive(Debug, PartialEq, Eq)]
struct Place {
    folder: PathBuf,
    /// Somebody picked it: other computers can have theirs there too.
    picked: bool,
    /// It is not the one that was picked, because that one is not there.
    away: bool,
}

impl Place {
    fn of(app_data: &Path, picked: Option<&str>) -> Self {
        let picked = picked.filter(|path| !path.is_empty()).map(PathBuf::from);
        // It is never made: an unplugged drive can leave its letter to another one.
        match picked {
            Some(folder) if folder.is_dir() => Self {
                folder,
                picked: true,
                away: false,
            },
            other => Self {
                folder: folder(app_data),
                picked: false,
                away: other.is_some(),
            },
        }
    }

    /// The ones in it that Enten made because it was time, on this computer.
    fn mine(&self) -> Vec<Backup> {
        let mut all = inside(&self.folder);
        all.retain(|one| one.why == Why::Time && (!self.picked || one.device == device_name()));
        all
    }
}

fn folder(app_data: &Path) -> PathBuf {
    app_data.join(FOLDER)
}

/// The ones that can be read, here and in the folder that was picked, the newest first.
pub fn list(app_data: &Path, picked: Option<&str>) -> Vec<Backup> {
    let place = Place::of(app_data, picked);
    let mut found = inside(&folder(app_data));
    if place.picked {
        found.extend(inside(&place.folder));
    }
    found.sort_by(|a, b| b.created_at.cmp(&a.created_at).then(a.path.cmp(&b.path)));
    found.dedup_by(|a, b| a.path == b.path);
    found
}

fn inside(folder: &Path) -> Vec<Backup> {
    let entries = std::fs::read_dir(folder).into_iter().flatten().flatten();
    let mut found: Vec<Backup> = entries.filter_map(|entry| read(&entry.path())).collect();
    found.sort_by_key(|one| std::cmp::Reverse(one.created_at));
    found
}

fn read(path: &Path) -> Option<Backup> {
    let stem = path.file_name()?.to_str()?.strip_suffix(".enten-backup")?;
    let why = Why::ALL
        .into_iter()
        .find(|why| stem.ends_with(&format!("-{}", why.mark())))?;
    let mut zip = ZipArchive::new(File::open(path).ok()?).ok()?;
    let manifest: BackupSummary =
        serde_json::from_reader(zip.by_name("manifest.json").ok()?).ok()?;
    Some(Backup {
        path: path.to_string_lossy().into_owned(),
        why,
        created_at: manifest.created_at,
        bytes: path.metadata().ok()?.len(),
        app: manifest.app,
        device: manifest.device,
        counts: manifest.counts,
    })
}

async fn write(
    app_data: &Path,
    to: &Path,
    why: Why,
    conn: &mut SqliteConnection,
) -> Result<ExportResult, IpcError> {
    let shot: Snapshot = snapshot(conn, &app_data.join("settings.json")).await?;
    let to = to.join(format!("Enten-{}-{}.enten-backup", shot.stamp, why.mark()));
    pack(shot, to).await
}

/// Of these, so many of the last ones stay.
fn let_go(mut all: Vec<Backup>, most: usize) {
    let now = now_ms();
    // One from a clock that was ahead would stay for ever, and push out the new ones.
    all.sort_by_key(|one| one.created_at > now);
    for old in all.into_iter().skip(most) {
        if let Err(e) = std::fs::remove_file(&old.path) {
            tracing::warn!(error = %e, "an old backup could not be deleted");
        }
    }
}

/// Writes one here, and only then lets the oldest ones of its kind go.
async fn keep_before(
    app_data: &Path,
    why: Why,
    conn: &mut SqliteConnection,
) -> Result<ExportResult, IpcError> {
    let folder = folder(app_data);
    let made = write(app_data, &folder, why, conn).await?;
    let mut all = inside(&folder);
    all.retain(|one| one.why == why);
    let_go(all, KEPT_BEFORE);
    Ok(made)
}

/// The one for which it was time.
async fn keep(
    app_data: &Path,
    place: &Place,
    most: usize,
    conn: &mut SqliteConnection,
) -> Result<ExportResult, IpcError> {
    let made = write(app_data, &place.folder, Why::Time, conn).await?;
    let_go(place.mine(), most);
    Ok(made)
}

/// `backup_now`: one more, in this folder or in Enten's own. Whoever picks a folder knows at once that it works.
pub async fn now(
    app: &AppHandle,
    db: &Db,
    app_data: &Path,
    picked: Option<&str>,
) -> Result<ExportResult, IpcError> {
    if picked.is_some_and(|path| !Path::new(path).is_absolute()) {
        return Err(IpcError::new("invalid_args", "that is no whole path"));
    }
    let place = Place::of(app_data, picked);
    if place.away {
        return Err(IpcError::new("folder_offline", "that folder is not there"));
    }
    let settings = app.state::<SettingsStore>().get().await?;
    let mut conn = db.reader.acquire().await.map_err(db_err)?;
    let made = keep(app_data, &place, settings.storage.keeps(), &mut conn).await?;
    app.state::<Troubles>().set(None);
    Ok(made)
}

/// Before the database is opened by a version that changes it. A database that has nothing yet needs none.
pub async fn before_update(app_data: &Path) -> Result<bool, IpcError> {
    let path = app_data.join("enten.db");
    if !path.is_file() || !app_data.join("settings.json").is_file() {
        return Ok(false);
    }
    let mut conn = SqliteConnectOptions::new()
        .filename(&path)
        .connect()
        .await
        .map_err(db_err)?;
    let known: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE name = '_sqlx_migrations')",
    )
    .fetch_one(&mut conn)
    .await
    .map_err(db_err)?;
    let changes = known && {
        let version = schema_version(&mut conn).await.map_err(db_err)?;
        version > 0 && version < latest_migration_version()
    };
    let made = match changes {
        true => {
            {
                let mut handle = conn.lock_handle().await.map_err(db_err)?;
                handle
                    .create_collation("ENTEN_PATH", crate::db::path_cmp)
                    .map_err(db_err)?;
            }
            keep_before(app_data, Why::Update, &mut conn)
                .await
                .map(|_| true)
        }
        false => Ok(false),
    };
    conn.close().await.map_err(db_err)?;
    made
}

/// Before a restore is put in the place of what is there.
pub async fn before_restore(db: &Db, app_data: &Path) -> Result<ExportResult, IpcError> {
    let mut conn = db.reader.acquire().await.map_err(db_err)?;
    keep_before(app_data, Why::Restore, &mut conn).await
}

/// `made`: when the ones before were made. One from a clock that was ahead does not count.
fn is_due(made: impl Iterator<Item = i64>, now: i64, every: BackupEvery) -> bool {
    let last = made.filter(|&at| at <= now).max();
    every.days().is_some_and(|days| {
        let every = days * 24 * 60 * 60 * 1000;
        last.is_none_or(|last| now - last >= every)
    })
}

/// Makes one when it is time. Only the folder it belongs in counts, so one that is back gets its own at once.
async fn look(db: &Db, app_data: &Path, storage: &Storage) -> Result<Option<Trouble>, IpcError> {
    if storage.backup_every == BackupEvery::Off {
        return Ok(None);
    }
    let place = Place::of(app_data, storage.backup_folder.as_deref());
    let made = place.mine().into_iter().map(|one| one.created_at);
    if is_due(made, now_ms(), storage.backup_every) {
        let mut conn = db.reader.acquire().await.map_err(db_err)?;
        keep(app_data, &place, storage.keeps(), &mut conn).await?;
    }
    Ok(place.away.then(|| Trouble {
        kind: "away",
        detail: storage.backup_folder.clone(),
    }))
}

/// Says so when it did not go well, once.
async fn see(app: &AppHandle, db: &Db, app_data: &Path) {
    let settings = match app.state::<SettingsStore>().get().await {
        Ok(settings) if settings.setup_done => settings,
        _ => return,
    };
    let trouble = look(db, app_data, &settings.storage)
        .await
        .unwrap_or_else(|e| {
            tracing::warn!(error = %e.message, "the automatic backup failed");
            Some(Trouble {
                kind: "failed",
                detail: Some(e.message),
            })
        });
    let told = trouble.as_ref().map(|one| one.kind);
    let news = app.state::<Troubles>().set(trouble);
    let _ = app.emit(
        "enten:backup-looked",
        json!({ "news": told.filter(|_| news) }),
    );
}

/// Looks now and then whether it is time for the next one. Not while something plays or a game runs.
pub fn start(app: AppHandle, db: Db) {
    tauri::async_runtime::spawn(async move {
        let Ok(app_data) = app.path().app_data_dir().map_err(|e| {
            tracing::warn!(error = %e, "there is no folder for backups");
        }) else {
            return;
        };
        tokio::time::sleep(FIRST_LOOK).await;
        loop {
            quiet::over().await;
            if !app.state::<Watching>().is_playing() {
                see(&app, &db, &app_data).await;
            }
            tokio::time::sleep(LOOK_EVERY).await;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn app(dir: &Path) -> Db {
        std::fs::write(dir.join("settings.json"), "{}").unwrap();
        crate::db::open(&dir.join("enten.db")).await.unwrap()
    }

    fn older(dir: &Path, name: &str, created_at: i64) {
        older_on(dir, &folder(dir).join(name), created_at, None);
    }

    fn older_on(dir: &Path, to: &Path, created_at: i64, device: Option<&str>) {
        let from = &list(dir, None)[0].path;
        let mut zip = ZipArchive::new(File::open(from).unwrap()).unwrap();
        let mut manifest: serde_json::Value =
            serde_json::from_reader(zip.by_name("manifest.json").unwrap()).unwrap();
        manifest["createdAt"] = created_at.into();
        if let Some(device) = device {
            manifest["device"] = device.into();
        }
        let bytes = serde_json::to_vec(&manifest).unwrap();
        let part = super::super::Part::Bytes(bytes.as_slice());
        super::super::write_zip(to, &[("manifest.json", part)]).unwrap();
    }

    #[tokio::test]
    async fn the_last_ones_stay_and_each_kind_counts_for_itself() {
        let dir = tempfile::tempdir().unwrap();
        let db = app(dir.path()).await;
        before_restore(&db, dir.path()).await.unwrap();
        for day in 1..=7 {
            older(dir.path(), &format!("Enten-{day}-auto.enten-backup"), day);
        }
        // Not one of ours: it stays, and is not in the list.
        std::fs::write(folder(dir.path()).join("mine.enten-backup"), "x").unwrap();

        let mut conn = db.reader.acquire().await.unwrap();
        keep(dir.path(), &Place::of(dir.path(), None), 5, &mut conn)
            .await
            .unwrap();
        let left = list(dir.path(), None);
        let times: Vec<i64> = left
            .iter()
            .filter(|one| one.why == Why::Time)
            .map(|one| one.created_at)
            .collect();
        assert_eq!(times[1..], [7, 6, 5, 4]);
        assert_eq!(left.len(), 6);
        assert!(folder(dir.path()).join("mine.enten-backup").exists());
        // Nothing half written is left.
        let parts = std::fs::read_dir(folder(dir.path())).unwrap().flatten();
        assert_eq!(parts.count(), 7);
    }

    #[tokio::test]
    async fn a_new_version_keeps_the_old_database_first() {
        let dir = tempfile::tempdir().unwrap();
        assert!(!before_update(dir.path()).await.unwrap());
        let db = app(dir.path()).await;
        // Nothing changes.
        assert!(!before_update(dir.path()).await.unwrap());

        db.write(crate::db::Priority::User, |conn| {
            Box::pin(async move {
                sqlx::query("DELETE FROM _sqlx_migrations WHERE version = (SELECT MAX(version) FROM _sqlx_migrations)")
                    .execute(&mut *conn)
                    .await?;
                sqlx::query("INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'Kept', 0, 0)")
                    .execute(&mut *conn)
                    .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        assert!(before_update(dir.path()).await.unwrap());
        let made = list(dir.path(), None);
        assert_eq!((made.len(), made[0].why), (1, Why::Update));
        assert_eq!(made[0].counts.series, 1);
    }

    #[tokio::test]
    async fn what_was_kept_can_be_restored_and_what_was_there_is_kept_too() {
        let dir = tempfile::tempdir().unwrap();
        let db = app(dir.path()).await;
        let add = |id: i64| {
            db.write(crate::db::Priority::User, move |conn| {
                Box::pin(async move {
                    sqlx::query("INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (?1, 'anime', 'S', 0, 0)")
                        .bind(id)
                        .execute(&mut *conn)
                        .await?;
                    Ok(())
                })
            })
        };
        add(1).await.unwrap();
        let mut conn = db.reader.acquire().await.unwrap();
        keep(dir.path(), &Place::of(dir.path(), None), 5, &mut conn)
            .await
            .unwrap();
        drop(conn);
        add(2).await.unwrap();

        let from = PathBuf::from(&list(dir.path(), None)[0].path);
        let seen = super::super::import(&db, dir.path(), &from, false)
            .await
            .unwrap();
        assert_eq!((seen.applied, seen.summary.counts.series), (false, 1));
        assert_eq!(list(dir.path(), None).len(), 1);
        // It was unpacked beside the database, and nothing of that stays.
        let unpacked = |entry: &std::fs::DirEntry| {
            let name = entry.file_name();
            name.to_string_lossy().starts_with("restore-staging-")
        };
        let left = std::fs::read_dir(dir.path()).unwrap().flatten();
        assert_eq!(left.filter(unpacked).count(), 0);

        let done = super::super::import(&db, dir.path(), &from, true)
            .await
            .unwrap();
        assert!(done.applied);
        let before = &list(dir.path(), None)[0];
        assert_eq!((before.why, before.counts.series), (Why::Restore, 2));

        db.reader.close().await;
        let waiting = dir.path().join("pending-restore/enten.db");
        assert!(waiting.is_file());
    }

    #[tokio::test]
    async fn a_folder_that_was_picked_gets_them_and_enten_has_them_while_it_is_away() {
        let dir = tempfile::tempdir().unwrap();
        let db = app(dir.path()).await;
        let other = dir.path().join("synced");
        let picked = other.to_string_lossy().into_owned();
        let storage = Storage {
            backup_folder: Some(picked.clone()),
            backup_keep: 2,
            ..Storage::default()
        };
        let see = || look(&db, dir.path(), &storage);
        let trouble = see().await.unwrap().unwrap();
        assert_eq!(
            (trouble.kind, trouble.detail.as_ref()),
            ("away", Some(&picked))
        );
        assert!(!other.exists(), "it is not made");
        assert_eq!(inside(&folder(dir.path())).len(), 1);
        assert!(see().await.unwrap().is_some());
        assert_eq!(inside(&folder(dir.path())).len(), 1, "it is not time again");

        std::fs::create_dir(&other).unwrap();
        assert_eq!(see().await.unwrap(), None);
        assert_eq!(
            inside(&other).len(),
            1,
            "it was made as soon as it was back"
        );
        assert_eq!(list(dir.path(), Some(&picked)).len(), 2);

        // Another computer has its own there.
        for (name, day, device) in [("a", 1, "Other"), ("b", 2, "Other"), ("c", 3, "Other")] {
            let to = other.join(format!("Enten-{name}-auto.enten-backup"));
            older_on(dir.path(), &to, day, Some(device));
        }
        for day in [4, 5] {
            older_on(
                dir.path(),
                &other.join(format!("Enten-{day}-auto.enten-backup")),
                day,
                None,
            );
        }
        let place = Place::of(dir.path(), Some(&picked));
        let mut conn = db.reader.acquire().await.unwrap();
        keep(dir.path(), &place, 2, &mut conn).await.unwrap();
        assert_eq!(place.mine().len(), 2);
        let left = inside(&other);
        assert_eq!(left.iter().filter(|one| one.device == "Other").count(), 3);

        let troubles = Troubles::default();
        assert!(troubles.set(Some(trouble.clone())));
        assert!(!troubles.set(Some(trouble)), "once is enough");
        assert!(!troubles.set(None));
    }

    #[test]
    fn it_is_time_once_a_week_and_never_when_off() {
        const DAY: i64 = 24 * 60 * 60 * 1000;
        let now = 100 * DAY;
        let due = |made: &[i64], every| is_due(made.iter().copied(), now, every);
        assert!(due(&[], BackupEvery::Week));
        assert!(!due(&[now - 20 * DAY, now - 6 * DAY], BackupEvery::Week));
        assert!(due(&[now - 7 * DAY], BackupEvery::Week));
        assert!(due(&[now - DAY], BackupEvery::Day));
        // The clock was a year ahead when one was made.
        assert!(due(&[now + 365 * DAY], BackupEvery::Week));
        assert!(!due(&[now + 365 * DAY, now], BackupEvery::Week));
        assert!(!due(&[], BackupEvery::Off));
    }
}
