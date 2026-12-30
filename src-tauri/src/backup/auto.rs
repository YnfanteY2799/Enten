//! The backups Enten makes by itself (SPEC §17.5): one every week or as often as `storage.backupEvery` says, one before a new version changes the database, and
//! one before a restore. They are normal `.enten-backup` files in `<app data>/backups`.

use std::fs::File;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Serialize;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
use sqlx::{ConnectOptions, Connection};
use tauri::{AppHandle, Manager};
use zip::ZipArchive;

use super::{
    BackupCounts, BackupSummary, ExportResult, Snapshot, db_err, latest_migration_version, pack,
    schema_version, snapshot,
};
use crate::clock::now_ms;
use crate::db::Db;
use crate::error::IpcError;
use crate::player::watch::Watching;
use crate::settings::{BackupEvery, SettingsStore};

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

    /// So many of the last ones stay.
    fn keep(self) -> usize {
        match self {
            Self::Time => 5,
            Self::Update | Self::Restore => 2,
        }
    }
}

/// `Backup` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    pub path: String,
    pub why: Why,
    pub created_at: i64,
    pub bytes: u64,
    pub app: String,
    pub counts: BackupCounts,
}

fn folder(app_data: &Path) -> PathBuf {
    app_data.join(FOLDER)
}

/// The ones that can be read, the newest first.
pub fn list(app_data: &Path) -> Vec<Backup> {
    let Ok(entries) = std::fs::read_dir(folder(app_data)) else {
        return Vec::new();
    };
    let mut found: Vec<Backup> = entries
        .flatten()
        .filter_map(|entry| read(&entry.path()))
        .collect();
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
        counts: manifest.counts,
    })
}

/// Writes one, and only then lets the oldest ones of its kind go.
async fn keep(
    app_data: &Path,
    why: Why,
    conn: &mut SqliteConnection,
) -> Result<ExportResult, IpcError> {
    let shot: Snapshot = snapshot(conn, &app_data.join("settings.json")).await?;
    let to = folder(app_data).join(format!("Enten-{}-{}.enten-backup", shot.stamp, why.mark()));
    let made = pack(shot, to).await?;
    let now = now_ms();
    let mut all = list(app_data);
    all.retain(|one| one.why == why);
    // One from a clock that was ahead would stay for ever, and push out the new ones.
    all.sort_by_key(|one| one.created_at > now);
    for old in all.into_iter().skip(why.keep()) {
        if let Err(e) = std::fs::remove_file(&old.path) {
            tracing::warn!(error = %e, "an old backup could not be deleted");
        }
    }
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
            keep(app_data, Why::Update, &mut conn).await.map(|_| true)
        }
        false => Ok(false),
    };
    conn.close().await.map_err(db_err)?;
    made
}

/// Before a restore is put in the place of what is there.
pub async fn before_restore(db: &Db, app_data: &Path) -> Result<ExportResult, IpcError> {
    let mut conn = db.reader.acquire().await.map_err(db_err)?;
    keep(app_data, Why::Restore, &mut conn).await
}

/// `made`: when the ones before were made. One from a clock that was ahead does not count.
fn is_due(made: impl Iterator<Item = i64>, now: i64, every: BackupEvery) -> bool {
    let last = made.filter(|&at| at <= now).max();
    every.days().is_some_and(|days| {
        let every = days * 24 * 60 * 60 * 1000;
        last.is_none_or(|last| now - last >= every)
    })
}

async fn look(app: &AppHandle, db: &Db, app_data: &Path) -> Result<(), IpcError> {
    let settings = app.state::<SettingsStore>().get().await?;
    let made = list(app_data)
        .into_iter()
        .filter(|one| one.why == Why::Time)
        .map(|one| one.created_at);
    let busy = app.state::<Watching>().is_playing();
    if busy || !settings.setup_done || !is_due(made, now_ms(), settings.storage.backup_every) {
        return Ok(());
    }
    let mut conn = db.reader.acquire().await.map_err(db_err)?;
    keep(app_data, Why::Time, &mut conn).await.map(|_| ())
}

/// Looks now and then whether it is time for the next one. Not while something plays.
pub fn start(app: AppHandle, db: Db) {
    tauri::async_runtime::spawn(async move {
        let Ok(app_data) = app.path().app_data_dir().map_err(|e| {
            tracing::warn!(error = %e, "there is no folder for backups");
        }) else {
            return;
        };
        tokio::time::sleep(FIRST_LOOK).await;
        loop {
            if let Err(e) = look(&app, &db, &app_data).await {
                tracing::warn!(error = %e.message, "the automatic backup failed");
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
        let from = &list(dir)[0].path;
        let to = folder(dir).join(name);
        let mut zip = ZipArchive::new(File::open(from).unwrap()).unwrap();
        let mut manifest: serde_json::Value =
            serde_json::from_reader(zip.by_name("manifest.json").unwrap()).unwrap();
        manifest["createdAt"] = created_at.into();
        let bytes = serde_json::to_vec(&manifest).unwrap();
        super::super::write_zip(&to, &[("manifest.json", bytes.as_slice())]).unwrap();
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
        keep(dir.path(), Why::Time, &mut conn).await.unwrap();
        let left = list(dir.path());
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
        let made = list(dir.path());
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
        keep(dir.path(), Why::Time, &mut conn).await.unwrap();
        drop(conn);
        add(2).await.unwrap();

        let from = PathBuf::from(&list(dir.path())[0].path);
        let seen = super::super::import(&db, dir.path(), &from, false)
            .await
            .unwrap();
        assert_eq!((seen.applied, seen.summary.counts.series), (false, 1));
        assert_eq!(list(dir.path()).len(), 1);

        let done = super::super::import(&db, dir.path(), &from, true)
            .await
            .unwrap();
        assert!(done.applied);
        let before = &list(dir.path())[0];
        assert_eq!((before.why, before.counts.series), (Why::Restore, 2));

        db.reader.close().await;
        let waiting = dir.path().join("pending-restore/enten.db");
        assert!(waiting.is_file());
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
