//! What failed before, and what the user called bad (F121). It is never sent anywhere.

use std::fs::File;
use std::io::Read;
use std::path::Path;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::{Safety, SafetyLevel};

use super::policy::SafetyReport;

/// The user said so, with *This file is bad*.
pub const BY_USER: &str = "user";

/// A program, a trick or the antivirus. What is only broken, locked or gone may be fine the next time.
const FOR_GOOD: &[&str] = &[
    "program",
    "dangerous_extension",
    "archive_program",
    "archive_lies",
    "path_escape",
    "defender_threat",
    "file_quarantined_by_defender",
    "antivirus_threat",
];

pub(super) fn is_for_good(reason: &str) -> bool {
    FOR_GOOD.contains(&reason)
}

/// One row of the list in Settings → Safety.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Known {
    pub id: i64,
    pub name: String,
    pub reason: String,
    /// `None` for a whole download.
    pub size_bytes: Option<i64>,
    pub at: i64,
}

/// Why a download that is about to begin was held back the last time.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct HeldBefore {
    pub reason: String,
    pub at: i64,
}

/// A bad file, as another one is compared with it.
#[derive(Debug, Clone, sqlx::FromRow)]
pub(super) struct BadFile {
    pub sha256: String,
    pub size_bytes: i64,
    pub reason: String,
}

/// Newest first.
pub async fn list(db: &Db) -> Result<Vec<Known>, IpcError> {
    let rows = sqlx::query_as(
        "SELECT id, name, reason, size_bytes, at FROM safety_known ORDER BY at DESC, id DESC",
    );
    Ok(rows.fetch_all(&db.reader).await?)
}

pub async fn forget(db: &Db, ids: &[i64]) -> Result<(), IpcError> {
    let ids = serde_json::to_string(ids).unwrap_or_default();
    let query =
        sqlx::query("DELETE FROM safety_known WHERE id IN (SELECT value FROM json_each(?1))");
    db.execute(Priority::User, query.bind(ids)).await?;
    Ok(())
}

pub async fn remember_torrent(
    db: &Db,
    infohash: &str,
    name: &str,
    reason: &str,
) -> Result<(), IpcError> {
    let query = sqlx::query(
        "INSERT INTO safety_known (infohash, name, reason, at) VALUES (?1, ?2, ?3, ?4) \
         ON CONFLICT (infohash) DO UPDATE SET name = excluded.name, reason = excluded.reason, at = excluded.at",
    );
    let query = query
        .bind(infohash.to_ascii_lowercase())
        .bind(name.to_owned())
        .bind(reason.to_owned())
        .bind(now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// A file by its SHA-256 and its size, as [`fingerprint`] gives them.
pub async fn remember_file(
    db: &Db,
    (sha256, size): (String, i64),
    name: &str,
    reason: &str,
) -> Result<(), IpcError> {
    let query = sqlx::query(
        "INSERT INTO safety_known (sha256, size_bytes, name, reason, at) VALUES (?1, ?2, ?3, ?4, ?5) \
         ON CONFLICT (sha256) DO UPDATE SET name = excluded.name, reason = excluded.reason, at = excluded.at",
    );
    let query = query
        .bind(sha256)
        .bind(size)
        .bind(name.to_owned())
        .bind(reason.to_owned())
        .bind(now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Tells a report that this download was held back before. It stops one that Enten would fetch by itself, and in Strict
/// any. Otherwise the user decides.
pub async fn recall(
    db: &Db,
    safety: &Safety,
    report: &mut SafetyReport,
    by_itself: bool,
) -> Result<(), IpcError> {
    if !safety.hash_list {
        return Ok(());
    }
    let query = sqlx::query_as("SELECT reason, at FROM safety_known WHERE infohash = ?1");
    let query = query.bind(report.infohash.to_ascii_lowercase());
    let Some(before) = query.fetch_optional(&db.reader).await? else {
        return Ok(());
    };
    report.held_before = Some(before);
    report.warnings.push("held_before".into());
    report.blocked |= by_itself || safety.level == SafetyLevel::Strict;
    Ok(())
}

pub(super) async fn bad_files(db: &Db) -> Result<Vec<BadFile>, IpcError> {
    let rows = sqlx::query_as(
        "SELECT sha256, size_bytes, reason FROM safety_known WHERE sha256 IS NOT NULL",
    );
    Ok(rows.fetch_all(&db.reader).await?)
}

/// The remembered file that this one is. It is only read when one has exactly its size.
pub(super) fn same_as<'k>(path: &Path, known: &'k [BadFile]) -> Option<&'k BadFile> {
    let size = std::fs::metadata(path).ok()?.len() as i64;
    if !known.iter().any(|bad| bad.size_bytes == size) {
        return None;
    }
    let (sha256, _) = fingerprint(path).ok()?;
    known.iter().find(|bad| bad.sha256 == sha256)
}

/// The SHA-256 of a whole file, and how large it is.
pub fn fingerprint(path: &Path) -> std::io::Result<(String, i64)> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut piece = vec![0u8; 1 << 20];
    let mut size = 0;
    loop {
        let n = file.read(&mut piece)?;
        if n == 0 {
            return Ok((hex::encode(hasher.finalize()), size));
        }
        hasher.update(&piece[..n]);
        size += n as i64;
    }
}
