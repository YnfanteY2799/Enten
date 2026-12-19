use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::Row;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection, SqlitePoolOptions};
use zip::ZipArchive;
use zip::write::SimpleFileOptions;

use crate::db::{Db, Priority};
use crate::error::IpcError;

const FORMAT: u32 = 1;
const PENDING_DIR: &str = "pending-restore";
const CLEAR_PRE_RESTORE: &str = "clear-pre-restore";
/// Uncompressed cap per backup entry. A zip bomb otherwise expands until the process dies.
const MAX_ENTRY_BYTES: u64 = 512 * 1024 * 1024;

/// Row counts shown before a restore. Taken from the backup db after forward migrations.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupCounts {
    pub series: i64,
    pub rules: i64,
    pub sources: i64,
    pub history: i64,
}

/// Summary returned by `backup_import` (and embedded in `manifest.json` on export).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
    pub format: u32,
    pub app: String,
    pub schema: i64,
    pub created_at: i64,
    pub device: String,
    pub counts: BackupCounts,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub path: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub summary: BackupSummary,
    pub applied: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestFile {
    format: u32,
    app: String,
    schema: i64,
    created_at: i64,
    device: String,
    // `counts` is in the file for humans; we recompute after migrating the copy.
    sha256: ManifestHashes,
}

#[derive(Debug, Deserialize)]
struct ManifestHashes {
    #[serde(rename = "enten.db")]
    enten_db: String,
    #[serde(rename = "settings.json")]
    settings_json: String,
}

/// Snapshots the live db and settings into `dest` (file or directory).
pub async fn export(db: &Db, settings_path: &Path, dest: &Path) -> Result<ExportResult, IpcError> {
    let settings_bytes = tokio::fs::read(settings_path).await.map_err(io)?;
    let staging = staging_dir()?;
    let db_snap = staging.join("enten.db");
    let db_snap_str = db_snap.to_string_lossy().replace('\\', "/");

    let (filename_stamp, counts, schema) = db
        .write_plain(Priority::User, move |conn| {
            Box::pin(async move {
                sqlx::query("VACUUM INTO ?")
                    .bind(&db_snap_str)
                    .execute(&mut *conn)
                    .await?;
                let stamp: String = sqlx::query_scalar("SELECT strftime('%Y-%m-%d-%H%M', 'now')")
                    .fetch_one(&mut *conn)
                    .await?;
                let counts = count_rows(conn).await?;
                let schema = schema_version(conn).await?;
                Ok((stamp, counts, schema))
            })
        })
        .await
        .map_err(db_err)?;

    let db_bytes = tokio::fs::read(&db_snap).await.map_err(io)?;
    let out = resolve_export_path(dest, &filename_stamp)?;
    if let Some(parent) = out.parent() {
        tokio::fs::create_dir_all(parent).await.map_err(io)?;
    }

    let created_at = unix_ms();
    let device = device_name();
    let app = env!("CARGO_PKG_VERSION").to_owned();
    let manifest = serde_json::json!({
        "format": FORMAT,
        "app": app,
        "schema": schema,
        "createdAt": created_at,
        "device": device,
        "counts": counts,
        "sha256": {
            "enten.db": sha256_bytes(&db_bytes),
            "settings.json": sha256_bytes(&settings_bytes),
        }
    });
    let manifest_bytes =
        serde_json::to_vec_pretty(&manifest).map_err(|e| invalid(e.to_string()))?;

    let out_clone = out.clone();
    tokio::task::spawn_blocking(move || {
        write_zip(
            &out_clone,
            &[
                ("enten.db", db_bytes.as_slice()),
                ("settings.json", settings_bytes.as_slice()),
                ("manifest.json", manifest_bytes.as_slice()),
            ],
        )
    })
    .await
    .map_err(|e| IpcError::new("backup", e.to_string()))?
    .map_err(|e| IpcError::new("backup", e))?;

    let _ = tokio::fs::remove_dir_all(&staging).await;
    let bytes = tokio::fs::metadata(&out).await.map_err(io)?.len();
    Ok(ExportResult {
        path: out.to_string_lossy().into_owned(),
        bytes,
    })
}

/// Verifies and migrates a backup. With `confirm`, stages it for swap on the next launch.
pub async fn import(
    app_data: &Path,
    archive: &Path,
    confirm: bool,
) -> Result<ImportResult, IpcError> {
    let staging = staging_dir()?;
    // Always wipe staging — hash/schema failures used to leak temp dirs.
    struct StagingGuard(PathBuf);
    impl Drop for StagingGuard {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }
    let _staging_guard = StagingGuard(staging.clone());

    let archive = archive.to_path_buf();
    let staging_for_zip = staging.clone();
    tokio::task::spawn_blocking(move || unzip_backup(&archive, &staging_for_zip))
        .await
        .map_err(|e| IpcError::new("backup", e.to_string()))?
        .map_err(|e| IpcError::new("backup_invalid", e))?;

    let db_path = staging.join("enten.db");
    let settings_path = staging.join("settings.json");
    let manifest_path = staging.join("manifest.json");

    let manifest_text = tokio::fs::read_to_string(&manifest_path)
        .await
        .map_err(io)?;
    let manifest: ManifestFile =
        serde_json::from_str(&manifest_text).map_err(|e| invalid(format!("manifest.json: {e}")))?;
    if manifest.format != FORMAT {
        return Err(invalid(format!(
            "unsupported backup format {}",
            manifest.format
        )));
    }

    let db_hash = sha256_file(&db_path).await?;
    let settings_hash = sha256_file(&settings_path).await?;
    if db_hash != manifest.sha256.enten_db {
        return Err(invalid("enten.db hash does not match the manifest"));
    }
    if settings_hash != manifest.sha256.settings_json {
        return Err(invalid("settings.json hash does not match the manifest"));
    }

    let our_latest = latest_migration_version();
    if manifest.schema > our_latest {
        return Err(IpcError::new(
            "backup_schema",
            format!(
                "backup schema {} is newer than this app ({our_latest})",
                manifest.schema
            ),
        ));
    }

    // Migrate the copy in place so the summary matches what will run after the swap.
    let (counts, schema) = migrate_and_summarise(&db_path).await?;

    let summary = BackupSummary {
        format: manifest.format,
        app: manifest.app,
        schema,
        created_at: manifest.created_at,
        device: manifest.device,
        counts,
    };

    if !confirm {
        return Ok(ImportResult {
            summary,
            applied: false,
        });
    }

    let pending = app_data.join(PENDING_DIR);
    if pending.exists() {
        tokio::fs::remove_dir_all(&pending).await.map_err(io)?;
    }
    tokio::fs::create_dir_all(&pending).await.map_err(io)?;
    // Move both into pending before returning success — partial pending is cleaned on next launch.
    tokio::fs::rename(&db_path, pending.join("enten.db"))
        .await
        .map_err(io)?;
    if let Err(e) = tokio::fs::rename(&settings_path, pending.join("settings.json")).await {
        let _ = tokio::fs::remove_dir_all(&pending).await;
        return Err(io(e));
    }

    Ok(ImportResult {
        summary,
        applied: true,
    })
}

/// Runs at process start, before the db is opened.
///
/// 1. Clears a previous launch's `*.pre-restore` files when marked.
/// 2. If `pending-restore/` is present, moves the live files aside and installs the backup.
pub fn apply_pending_on_launch(app_data: &Path) -> Result<(), IpcError> {
    let clear_marker = app_data.join(CLEAR_PRE_RESTORE);
    if clear_marker.exists() {
        let pre_db = app_data.join("enten.db.pre-restore");
        let _ = std::fs::remove_file(&pre_db);
        let _ = std::fs::remove_file(path_with_suffix(&pre_db, "-wal"));
        let _ = std::fs::remove_file(path_with_suffix(&pre_db, "-shm"));
        let _ = std::fs::remove_file(app_data.join("settings.json.pre-restore"));
        let _ = std::fs::remove_file(&clear_marker);
    }

    let pending = app_data.join(PENDING_DIR);
    let pending_db = pending.join("enten.db");
    let pending_settings = pending.join("settings.json");
    // Incomplete pending (only one file) from a crashed confirm — discard.
    if pending.exists() && (!pending_db.is_file() || !pending_settings.is_file()) {
        let _ = std::fs::remove_dir_all(&pending);
        return Ok(());
    }
    if !pending_db.is_file() || !pending_settings.is_file() {
        return Ok(());
    }

    let live_db = app_data.join("enten.db");
    let live_settings = app_data.join("settings.json");
    let pre_db = app_data.join("enten.db.pre-restore");
    let pre_settings = app_data.join("settings.json.pre-restore");
    let live_wal = path_with_suffix(&live_db, "-wal");
    let live_shm = path_with_suffix(&live_db, "-shm");
    let pre_wal = path_with_suffix(&pre_db, "-wal");
    let pre_shm = path_with_suffix(&pre_db, "-shm");

    // Park the live database and its WAL together. Deleting the WAL first drops
    // commits that exist only there if a later rename fails and we roll back.
    let mut parked_db = false;
    let mut parked_wal = false;
    let mut parked_shm = false;
    let mut parked_settings = false;
    let rollback = |parked_db: bool, parked_wal: bool, parked_shm: bool, parked_settings: bool| {
        if parked_db {
            let _ = std::fs::rename(&pre_db, &live_db);
        }
        if parked_wal {
            let _ = std::fs::rename(&pre_wal, &live_wal);
        }
        if parked_shm {
            let _ = std::fs::rename(&pre_shm, &live_shm);
        }
        if parked_settings {
            let _ = std::fs::rename(&pre_settings, &live_settings);
        }
    };

    if live_db.exists() {
        std::fs::rename(&live_db, &pre_db).map_err(io)?;
        parked_db = true;
    }
    if live_wal.is_file() {
        if let Err(e) = std::fs::rename(&live_wal, &pre_wal) {
            rollback(parked_db, parked_wal, parked_shm, parked_settings);
            return Err(io(e));
        }
        parked_wal = true;
    }
    if live_shm.is_file() {
        if let Err(e) = std::fs::rename(&live_shm, &pre_shm) {
            rollback(parked_db, parked_wal, parked_shm, parked_settings);
            return Err(io(e));
        }
        parked_shm = true;
    }
    if live_settings.exists() {
        if let Err(e) = std::fs::rename(&live_settings, &pre_settings) {
            rollback(parked_db, parked_wal, parked_shm, parked_settings);
            return Err(io(e));
        }
        parked_settings = true;
    }

    if let Err(e) = std::fs::rename(&pending_db, &live_db) {
        rollback(parked_db, parked_wal, parked_shm, parked_settings);
        return Err(io(e));
    }
    if let Err(e) = std::fs::rename(&pending_settings, &live_settings) {
        let _ = std::fs::remove_file(&live_db);
        rollback(parked_db, parked_wal, parked_shm, parked_settings);
        return Err(io(e));
    }
    let _ = std::fs::remove_dir_all(&pending);
    std::fs::write(&clear_marker, b"1").map_err(io)?;
    Ok(())
}

fn path_with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    name.push_str(suffix);
    path.with_file_name(name)
}

fn resolve_export_path(dest: &Path, stamp: &str) -> Result<PathBuf, IpcError> {
    let name = format!("Enten-{stamp}.enten-backup");
    if dest.is_dir() || dest.to_string_lossy().ends_with(std::path::MAIN_SEPARATOR) {
        return Ok(dest.join(name));
    }
    match dest.extension().and_then(|e| e.to_str()) {
        Some("enten-backup") => Ok(dest.to_path_buf()),
        _ => Ok(dest.join(name)),
    }
}

fn write_zip(path: &Path, files: &[(&str, &[u8])]) -> Result<(), String> {
    let file = File::create(path).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipWriter::new(file);
    let options = SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated)
        .unix_permissions(0o644);
    for (name, bytes) in files {
        zip.start_file(*name, options).map_err(|e| e.to_string())?;
        zip.write_all(bytes).map_err(|e| e.to_string())?;
    }
    zip.finish().map_err(|e| e.to_string())?;
    Ok(())
}

fn read_entry_capped(entry: &mut impl Read) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = entry.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        if out.len() as u64 + n as u64 > MAX_ENTRY_BYTES {
            return Err(format!(
                "backup entry exceeds {MAX_ENTRY_BYTES} uncompressed bytes"
            ));
        }
        out.extend_from_slice(&buf[..n]);
    }
    Ok(out)
}

fn unzip_backup(archive: &Path, dest: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dest).map_err(|e| e.to_string())?;
    let file = File::open(archive).map_err(|e| e.to_string())?;
    let mut zip = ZipArchive::new(file).map_err(|e| e.to_string())?;
    for name in ["enten.db", "settings.json", "manifest.json"] {
        let mut entry = zip
            .by_name(name)
            .map_err(|_| format!("backup is missing {name}"))?;
        let mut out = File::create(dest.join(name)).map_err(|e| e.to_string())?;
        let buf = read_entry_capped(&mut entry)?;
        out.write_all(&buf).map_err(|e| e.to_string())?;
    }
    Ok(())
}

async fn migrate_and_summarise(path: &Path) -> Result<(BackupCounts, i64), IpcError> {
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(false)
        .foreign_keys(true);
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .after_connect(|conn, _meta| {
            Box::pin(async move {
                let mut handle = conn.lock_handle().await?;
                handle.create_collation("ENTEN_PATH", crate::db::path_cmp)?;
                Ok(())
            })
        })
        .connect_with(options)
        .await
        .map_err(db_err)?;
    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .map_err(|e| IpcError::new("backup_db", e.to_string()))?;
    let mut conn = pool.acquire().await.map_err(db_err)?;
    let counts = count_rows(&mut conn).await.map_err(db_err)?;
    let schema = schema_version(&mut conn).await.map_err(db_err)?;
    drop(conn);
    pool.close().await;
    Ok((counts, schema))
}

async fn count_rows(conn: &mut SqliteConnection) -> Result<BackupCounts, sqlx::Error> {
    let series = sqlx::query_scalar("SELECT COUNT(*) FROM series")
        .fetch_one(&mut *conn)
        .await?;
    let rules = sqlx::query_scalar("SELECT COUNT(*) FROM follow_rules WHERE deleted_at IS NULL")
        .fetch_one(&mut *conn)
        .await?;
    let sources = sqlx::query_scalar("SELECT COUNT(*) FROM sources WHERE deleted_at IS NULL")
        .fetch_one(&mut *conn)
        .await?;
    let history = sqlx::query_scalar("SELECT COUNT(*) FROM history WHERE deleted_at IS NULL")
        .fetch_one(&mut *conn)
        .await?;
    Ok(BackupCounts {
        series,
        rules,
        sources,
        history,
    })
}

async fn schema_version(conn: &mut SqliteConnection) -> Result<i64, sqlx::Error> {
    let row = sqlx::query("SELECT COALESCE(MAX(version), 0) AS v FROM _sqlx_migrations")
        .fetch_one(&mut *conn)
        .await?;
    row.try_get("v")
}

fn latest_migration_version() -> i64 {
    // Derived from the same embed `migrate!` uses — no hand-synced constant.
    sqlx::migrate!("./migrations")
        .migrations
        .iter()
        .map(|m| m.version)
        .max()
        .unwrap_or(0)
}

fn staging_dir() -> Result<PathBuf, IpcError> {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    let dir = std::env::temp_dir().join(format!("enten-backup-{stamp}"));
    std::fs::create_dir_all(&dir).map_err(io)?;
    Ok(dir)
}

fn sha256_bytes(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(digest.len() * 2);
    for byte in digest {
        use std::fmt::Write as _;
        let _ = write!(out, "{byte:02x}");
    }
    out
}

async fn sha256_file(path: &Path) -> Result<String, IpcError> {
    let bytes = tokio::fs::read(path).await.map_err(io)?;
    Ok(sha256_bytes(&bytes))
}

fn device_name() -> String {
    #[cfg(windows)]
    {
        std::env::var("COMPUTERNAME").unwrap_or_else(|_| "unknown".into())
    }
    #[cfg(not(windows))]
    {
        std::env::var("HOSTNAME")
            .or_else(|_| std::env::var("HOST"))
            .unwrap_or_else(|_| "unknown".into())
    }
}

fn unix_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64)
}

fn io(e: std::io::Error) -> IpcError {
    IpcError::new("backup_io", e.to_string())
}

fn db_err(e: sqlx::Error) -> IpcError {
    IpcError::new("backup_db", e.to_string())
}

fn invalid(message: impl Into<String>) -> IpcError {
    IpcError::new("backup_invalid", message)
}
