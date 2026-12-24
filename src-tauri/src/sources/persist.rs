use std::time::{SystemTime, UNIX_EPOCH};

use sqlx::{Row, SqliteConnection};

use super::health;
use super::manifest::{Manifest, parse_manifest};
use super::types::{Repo, Source, SourceMode, SourcePrefs, SourceType};
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

pub async fn list_sources(db: &Db, mode: Option<Mode>) -> Result<Vec<Source>, IpcError> {
    let records = sqlx::query(
        "SELECT id, mode, type, name, version, repo_url, enabled, priority, settings_json, manifest_json, \
         CASE WHEN sources.repo_url IS NULL \
           THEN (sources.signer_fp IS NULL AND sources.id NOT LIKE 'user.%') \
           ELSE COALESCE((SELECT CASE WHEN signed = 0 THEN 1 ELSE 0 END FROM repos WHERE url = sources.repo_url), 0) \
         END AS unsigned_flag, \
         COALESCE((SELECT pin FROM source_prefs WHERE source_id = sources.id), 0) AS pin_flag, \
         (SELECT COUNT(*) FROM follow_rules fr WHERE fr.deleted_at IS NULL \
           AND EXISTS (SELECT 1 FROM json_each(fr.source_ids) WHERE value = sources.id)) AS title_count \
         FROM sources WHERE deleted_at IS NULL ORDER BY priority ASC",
    )
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;

    let mut out = Vec::new();
    for r in records {
        let id: String = r.try_get("id").map_err(db_err)?;
        let manifest_json: String = r.try_get("manifest_json").map_err(db_err)?;
        let settings = match seal_stored(db, &id, &manifest_json, stored_settings(&r)?).await {
            Ok((_, settings)) => settings,
            // One source saved by another version must not hide all the others.
            Err(e) if e.code == "manifest_invalid" => {
                tracing::warn!(%id, error = %e.message, "leaving out a source with an invalid manifest");
                continue;
            }
            Err(e) => return Err(e),
        };
        let source = row_to_source(
            &r,
            health::status_for(db, &id).await?,
            settings,
            &manifest_json,
        )?;
        if let Some(m) = mode
            && !source.mode.matches(m)
        {
            continue;
        }
        out.push(source);
    }
    Ok(out)
}

pub async fn insert_source(
    db: &Db,
    manifest: &Manifest,
    manifest_json: &str,
    repo_url: Option<&str>,
    settings: serde_json::Value,
) -> Result<Source, IpcError> {
    let settings = super::secrets::seal(manifest, &manifest.id, settings).await?;
    let sha = sha256_hex(manifest_json.as_bytes());
    let now = now_secs();
    let priority = next_priority(db, manifest.mode).await?;
    let settings_s = settings.to_string();
    let id = manifest.id.clone();
    let name = manifest.name.clone();
    let version = manifest.version.clone();
    let mode = mode_str(manifest.mode).to_string();
    let type_ = type_str(manifest.type_).to_string();
    let repo = repo_url.map(str::to_string);
    let manifest_owned = manifest_json.to_string();

    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            insert_source_conn(
                conn,
                SourceInsert {
                    id: &id,
                    mode: &mode,
                    type_: &type_,
                    name: &name,
                    version: &version,
                    repo_url: repo.as_deref(),
                    manifest_json: &manifest_owned,
                    sha: &sha,
                    priority,
                    settings_json: &settings_s,
                    now,
                },
            )
            .await
        })
    })
    .await
    .map_err(db_err)?;

    get_source(db, &manifest.id).await
}

/// Settings for a manifest that replaces the installed one: its defaults under what the user
/// already set. A secret stays only while the manifest asks for no new host, because the
/// secret goes to whatever host the manifest names.
async fn carry_settings(db: &Db, manifest: &Manifest) -> Result<serde_json::Value, IpcError> {
    let mut merged = manifest.default_settings();
    let row = sqlx::query(
        "SELECT manifest_json, settings_json FROM sources WHERE id = ?1 AND deleted_at IS NULL",
    )
    .bind(&manifest.id)
    .fetch_optional(&db.reader)
    .await
    .map_err(db_err)?;
    let Some(row) = row else {
        return Ok(serde_json::Value::Object(merged));
    };
    let old_manifest: String = row.try_get("manifest_json").map_err(db_err)?;
    let old_hosts = parse_manifest(&old_manifest)
        .map(|old| old.allow_hosts())
        .unwrap_or_default();
    let same_hosts = manifest
        .allow_hosts()
        .iter()
        .all(|host| old_hosts.contains(host));
    if let serde_json::Value::Object(stored) = stored_settings(&row)? {
        for (key, value) in stored {
            if same_hosts || !super::secrets::is_secret_value(manifest, &key, &value) {
                merged.insert(key, value);
            }
        }
    }
    Ok(serde_json::Value::Object(merged))
}

/// Update an existing source manifest in place (keeps enabled, priority and the user's
/// settings), or insert if missing.
pub async fn replace_source_manifest(
    db: &Db,
    manifest: &Manifest,
    manifest_json: &str,
    repo_url: Option<&str>,
) -> Result<Source, IpcError> {
    let settings = carry_settings(db, manifest).await?;
    let settings = super::secrets::seal(manifest, &manifest.id, settings).await?;
    let sha = sha256_hex(manifest_json.as_bytes());
    let now = now_secs();
    let priority = next_priority(db, manifest.mode).await?;
    let settings_s = settings.to_string();
    let id = manifest.id.clone();
    let name = manifest.name.clone();
    let version = manifest.version.clone();
    let mode = mode_str(manifest.mode).to_string();
    let type_ = type_str(manifest.type_).to_string();
    let repo = repo_url.map(str::to_string);
    let manifest_owned = manifest_json.to_string();

    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let updated = sqlx::query(
                "UPDATE sources SET mode = ?1, type = ?2, name = ?3, version = ?4, repo_url = ?5, \
                 manifest_json = ?6, manifest_sha = ?7, settings_json = ?8, updated_at = ?9, deleted_at = NULL \
                 WHERE id = ?10",
            )
            .bind(&mode)
            .bind(&type_)
            .bind(&name)
            .bind(&version)
            .bind(repo.as_deref())
            .bind(&manifest_owned)
            .bind(&sha)
            .bind(&settings_s)
            .bind(now)
            .bind(&id)
            .execute(&mut *conn)
            .await?;
            if updated.rows_affected() == 0 {
                insert_source_conn(
                    conn,
                    SourceInsert {
                        id: &id,
                        mode: &mode,
                        type_: &type_,
                        name: &name,
                        version: &version,
                        repo_url: repo.as_deref(),
                        manifest_json: &manifest_owned,
                        sha: &sha,
                        priority,
                        settings_json: &settings_s,
                        now,
                    },
                )
                .await?;
            }
            Ok(())
        })
    })
    .await
    .map_err(db_err)?;

    get_source(db, &manifest.id).await
}

pub async fn get_source(db: &Db, id: &str) -> Result<Source, IpcError> {
    let row = sqlx::query(
        "SELECT id, mode, type, name, version, repo_url, enabled, priority, settings_json, manifest_json, \
         CASE WHEN sources.repo_url IS NULL \
           THEN (sources.signer_fp IS NULL AND sources.id NOT LIKE 'user.%') \
           ELSE COALESCE((SELECT CASE WHEN signed = 0 THEN 1 ELSE 0 END FROM repos WHERE url = sources.repo_url), 0) \
         END AS unsigned_flag, \
         COALESCE((SELECT pin FROM source_prefs WHERE source_id = sources.id), 0) AS pin_flag, \
         (SELECT COUNT(*) FROM follow_rules fr WHERE fr.deleted_at IS NULL \
           AND EXISTS (SELECT 1 FROM json_each(fr.source_ids) WHERE value = sources.id)) AS title_count \
         FROM sources WHERE id = ?1 AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(&db.reader)
    .await
    .map_err(db_err)?
    .ok_or_else(|| IpcError::new("not_found", format!("source `{id}` not found")))?;
    let settings = stored_settings(&row)?;
    let manifest_json: String = row.try_get("manifest_json").map_err(db_err)?;
    let (_, settings) = seal_stored(db, id, &manifest_json, settings).await?;
    let health = health::status_for(db, id).await?;
    row_to_source(&row, health, settings, &manifest_json)
}

struct SourceInsert<'a> {
    id: &'a str,
    mode: &'a str,
    type_: &'a str,
    name: &'a str,
    version: &'a str,
    repo_url: Option<&'a str>,
    manifest_json: &'a str,
    sha: &'a str,
    priority: i64,
    settings_json: &'a str,
    now: i64,
}

async fn insert_source_conn(
    conn: &mut SqliteConnection,
    row: SourceInsert<'_>,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO sources (id, mode, type, name, version, repo_url, manifest_json, manifest_sha, \
         enabled, priority, settings_json, installed_at, updated_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9, ?10, ?11, ?11)",
    )
    .bind(row.id)
    .bind(row.mode)
    .bind(row.type_)
    .bind(row.name)
    .bind(row.version)
    .bind(row.repo_url)
    .bind(row.manifest_json)
    .bind(row.sha)
    .bind(row.priority)
    .bind(row.settings_json)
    .bind(row.now)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

pub async fn load_manifest(db: &Db, id: &str) -> Result<(Manifest, serde_json::Value), IpcError> {
    let row = sqlx::query(
        "SELECT manifest_json, settings_json FROM sources WHERE id = ?1 AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(&db.reader)
    .await
    .map_err(db_err)?
    .ok_or_else(|| IpcError::new("not_found", format!("source `{id}` not found")))?;
    let mj: String = row.try_get("manifest_json").map_err(db_err)?;
    let sj: String = row.try_get("settings_json").map_err(db_err)?;
    let settings: serde_json::Value =
        serde_json::from_str(&sj).unwrap_or_else(|_| serde_json::json!({}));
    let (manifest, sealed) = seal_stored(db, id, &mj, settings).await?;
    Ok((manifest, super::secrets::reveal(&sealed).await?))
}

/// The hosts each installed source's manifest may reach, by id, read without touching its settings.
pub async fn installed_hosts(
    db: &Db,
) -> Result<std::collections::HashMap<String, Vec<String>>, IpcError> {
    let rows = sqlx::query("SELECT id, manifest_json FROM sources WHERE deleted_at IS NULL")
        .fetch_all(&db.reader)
        .await
        .map_err(db_err)?;
    let mut out = std::collections::HashMap::new();
    for r in rows {
        let id: String = r.try_get("id").map_err(db_err)?;
        let json: String = r.try_get("manifest_json").map_err(db_err)?;
        if let Ok(manifest) = parse_manifest(&json) {
            out.insert(id, manifest.allow_hosts());
        }
    }
    Ok(out)
}

/// The source's manifest and settings with the requests per second it may use: its sheet's own rate,
/// else the manifest's limit slowed to `default_rps` (`sources.rate`).
///
/// Why the default never speeds a source up: the manifest's `limits.rps` is what its host allows, and
/// only a rate the user set on that source may go past it (`source-manifest.v1.json`, `limits.rps`).
pub async fn load_for_request(
    db: &Db,
    id: &str,
    default_rps: u32,
) -> Result<(Manifest, serde_json::Value), IpcError> {
    let (mut manifest, settings) = load_manifest(db, id).await?;
    let rate: Option<Option<i64>> =
        sqlx::query_scalar("SELECT rate_rps FROM source_prefs WHERE source_id = ?1")
            .bind(id)
            .fetch_optional(&db.reader)
            .await
            .map_err(db_err)?;
    manifest.limits.rps = match rate.flatten() {
        Some(rate) => rate as f64,
        None => manifest.limits.rps.min(f64::from(default_rps)),
    };
    Ok((manifest, settings))
}

pub async fn set_enabled(db: &Db, id: &str, enabled: bool) -> Result<Source, IpcError> {
    let now = now_secs();
    let en = if enabled { 1i64 } else { 0 };
    let id_owned = id.to_string();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "UPDATE sources SET enabled = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
            )
            .bind(en)
            .bind(now)
            .bind(&id_owned)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)?;
    get_source(db, id).await
}

/// §4a: the author key a live source was installed with. `None`: no such source; `Some(None)`: installed, not pinned.
pub async fn signer_pin(db: &Db, id: &str) -> Result<Option<Option<String>>, IpcError> {
    let row = sqlx::query("SELECT signer_fp FROM sources WHERE id = ?1 AND deleted_at IS NULL")
        .bind(id)
        .fetch_optional(&db.reader)
        .await
        .map_err(db_err)?;
    row.map(|row| row.try_get::<Option<String>, _>("signer_fp"))
        .transpose()
        .map_err(db_err)
}

/// §4a: pins (or clears) the author key of a source installed from a file.
pub async fn set_signer_pin(db: &Db, id: &str, signer_fp: Option<&str>) -> Result<(), IpcError> {
    let id_owned = id.to_string();
    let fp = signer_fp.map(str::to_string);
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("UPDATE sources SET signer_fp = ?1 WHERE id = ?2 AND deleted_at IS NULL")
                .bind(&fp)
                .bind(&id_owned)
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

pub async fn remove_source(db: &Db, id: &str) -> Result<(), IpcError> {
    let now = now_secs();
    let id_owned = id.to_string();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("UPDATE sources SET deleted_at = ?1 WHERE id = ?2")
                .bind(now)
                .bind(&id_owned)
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)?;
    Ok(())
}

pub async fn reorder(db: &Db, mode: Mode, ids: &[String]) -> Result<Vec<Source>, IpcError> {
    let now = now_secs();
    let ids_owned = ids.to_vec();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            for (i, id) in ids_owned.iter().enumerate() {
                sqlx::query(
                    "UPDATE sources SET priority = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
                )
                .bind(i as i64)
                .bind(now)
                .bind(id)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await
    .map_err(db_err)?;
    list_sources(db, Some(mode)).await
}

pub async fn update_settings(
    db: &Db,
    id: &str,
    settings: serde_json::Value,
) -> Result<Source, IpcError> {
    let (manifest, _) = load_manifest(db, id).await?;
    let sealed = super::secrets::seal(&manifest, id, settings).await?;
    write_settings_json(db, id, &sealed).await?;
    get_source(db, id).await
}

pub async fn get_prefs(db: &Db, id: &str) -> Result<SourcePrefs, IpcError> {
    // Ensure the source exists (and is not soft-deleted).
    let source = get_source(db, id).await?;
    let row = sqlx::query(
        "SELECT pin, use_for, lang, quality, groups_json, allow_nsfw, rate_rps \
         FROM source_prefs WHERE source_id = ?1",
    )
    .bind(id)
    .fetch_optional(&db.reader)
    .await
    .map_err(db_err)?;

    let mut prefs = SourcePrefs::default();
    if let Some(r) = row {
        prefs.pin = r.get::<i64, _>("pin") != 0;
        prefs.use_for = r
            .try_get::<String, _>("use_for")
            .unwrap_or_else(|_| "both".into());
        prefs.lang = r
            .try_get::<String, _>("lang")
            .unwrap_or_else(|_| "any".into());
        prefs.quality = r
            .try_get::<String, _>("quality")
            .unwrap_or_else(|_| "any".into());
        let groups_s: String = r.try_get("groups_json").unwrap_or_else(|_| "[]".into());
        prefs.groups = serde_json::from_str(&groups_s).unwrap_or_default();
        prefs.allow_nsfw = r.get::<i64, _>("allow_nsfw") != 0;
        prefs.rate_rps = r
            .try_get::<Option<i64>, _>("rate_rps")
            .ok()
            .flatten()
            .map(|n| n as u32);
    }
    prefs.trusted_only = source
        .settings
        .get("trustedOnly")
        .or_else(|| source.settings.get("trusted_only"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    prefs.min_seeders = source
        .settings
        .get("minSeeders")
        .or_else(|| source.settings.get("min_seeders"))
        .and_then(|v| v.as_u64())
        .unwrap_or(0) as u32;
    // allow18 in settings stays the live filter; prefer the prefs row when present.
    if !prefs.allow_nsfw {
        prefs.allow_nsfw = source
            .settings
            .get("allow18")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
    }
    Ok(prefs)
}

pub async fn set_prefs(db: &Db, id: &str, prefs: SourcePrefs) -> Result<SourcePrefs, IpcError> {
    let _ = get_source(db, id).await?;
    let use_for = match prefs.use_for.as_str() {
        "search" | "auto" | "both" => prefs.use_for.clone(),
        _ => "both".into(),
    };
    let lang = match prefs.lang.as_str() {
        "en" | "es" | "ja" | "any" => prefs.lang.clone(),
        _ => "any".into(),
    };
    let quality = if prefs.quality.trim().is_empty() {
        "any".into()
    } else {
        prefs.quality.clone()
    };
    let rate = prefs.rate_rps.map(|n| n.clamp(1, 10) as i64);
    let groups_json = serde_json::to_string(&prefs.groups).unwrap_or_else(|_| "[]".into());
    let pin = if prefs.pin { 1i64 } else { 0 };
    let allow = if prefs.allow_nsfw { 1i64 } else { 0 };
    let sid = id.to_string();
    let use_o = use_for.clone();
    let lang_o = lang.clone();
    let quality_o = quality.clone();
    let groups_o = groups_json.clone();

    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "INSERT INTO source_prefs (source_id, pin, use_for, lang, quality, groups_json, allow_nsfw, rate_rps) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) \
                 ON CONFLICT(source_id) DO UPDATE SET \
                   pin = excluded.pin, use_for = excluded.use_for, lang = excluded.lang, \
                   quality = excluded.quality, groups_json = excluded.groups_json, \
                   allow_nsfw = excluded.allow_nsfw, rate_rps = excluded.rate_rps",
            )
            .bind(&sid)
            .bind(pin)
            .bind(&use_o)
            .bind(&lang_o)
            .bind(&quality_o)
            .bind(&groups_o)
            .bind(allow)
            .bind(rate)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)?;

    // Keep F33 visibility in sync with the sheet switch.
    let mut settings = {
        let (_, s) = load_manifest(db, id).await?;
        s
    };
    if let Some(obj) = settings.as_object_mut() {
        obj.insert("allow18".into(), serde_json::Value::Bool(prefs.allow_nsfw));
        obj.insert(
            "trustedOnly".into(),
            serde_json::Value::Bool(prefs.trusted_only),
        );
        obj.insert(
            "minSeeders".into(),
            serde_json::Value::Number(prefs.min_seeders.into()),
        );
    }
    let _ = update_settings(db, id, settings).await?;

    get_prefs(db, id).await
}

async fn write_settings_json(
    db: &Db,
    id: &str,
    settings: &serde_json::Value,
) -> Result<(), IpcError> {
    let now = now_secs();
    let id_owned = id.to_string();
    let settings_s = settings.to_string();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "UPDATE sources SET settings_json = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
            )
            .bind(&settings_s)
            .bind(now)
            .bind(&id_owned)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)
}

/// Moves a plaintext secret out of SQLite. Returns the sealed document.
async fn seal_stored(
    db: &Db,
    id: &str,
    manifest_json: &str,
    settings: serde_json::Value,
) -> Result<(super::manifest::Manifest, serde_json::Value), IpcError> {
    let manifest = parse_manifest(manifest_json)?;
    if !super::secrets::has_plaintext(&manifest, &settings) {
        return Ok((manifest, settings));
    }
    let sealed = super::secrets::seal(&manifest, id, settings).await?;
    write_settings_json(db, id, &sealed).await?;
    Ok((manifest, sealed))
}

fn stored_settings(row: &sqlx::sqlite::SqliteRow) -> Result<serde_json::Value, IpcError> {
    let settings_s: String = row.try_get("settings_json").map_err(db_err)?;
    Ok(serde_json::from_str(&settings_s).unwrap_or_else(|_| serde_json::json!({})))
}

pub async fn list_repos(db: &Db) -> Result<Vec<Repo>, IpcError> {
    let rows = sqlx::query(
        "SELECT url, name, public_key, signed, index_json, fetched_at, \
         (SELECT auto_update FROM repo_prefs WHERE repo_url = repos.url) AS auto_pref \
         FROM repos WHERE deleted_at IS NULL",
    )
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(row_to_repo(&r)?);
    }
    Ok(out)
}

pub async fn upsert_repo(
    db: &Db,
    url: &str,
    name: &str,
    public_key: Option<&str>,
    signed: bool,
    index_json: &str,
) -> Result<Repo, IpcError> {
    let now = now_secs();
    let url_o = url.to_string();
    let name_o = name.to_string();
    let pk = public_key.map(str::to_string);
    let index_o = index_json.to_string();
    let signed_i = if signed { 1i64 } else { 0 };
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "INSERT INTO repos (url, name, public_key, signed, index_json, fetched_at, added_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6) \
                 ON CONFLICT(url) DO UPDATE SET \
                   name=excluded.name, public_key=excluded.public_key, signed=excluded.signed, \
                   index_json=excluded.index_json, fetched_at=excluded.fetched_at, deleted_at=NULL",
            )
            .bind(&url_o)
            .bind(&name_o)
            .bind(pk.as_deref())
            .bind(signed_i)
            .bind(&index_o)
            .bind(now)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)?;
    get_repo(db, url).await
}

pub async fn get_repo(db: &Db, url: &str) -> Result<Repo, IpcError> {
    let row = sqlx::query(
        "SELECT url, name, public_key, signed, index_json, fetched_at, \
         (SELECT auto_update FROM repo_prefs WHERE repo_url = repos.url) AS auto_pref \
         FROM repos WHERE url = ?1 AND deleted_at IS NULL",
    )
    .bind(url)
    .fetch_optional(&db.reader)
    .await
    .map_err(db_err)?
    .ok_or_else(|| IpcError::new("not_found", format!("repo `{url}` not found")))?;
    row_to_repo(&row)
}

/// Trust material for refresh: pinned TOFU key + last index (for announced `nextPublicKey`).
pub struct RepoPin {
    pub signed: bool,
    pub public_key: Option<String>,
    pub index_json: Option<String>,
}

pub async fn get_repo_pin(db: &Db, url: &str) -> Result<RepoPin, IpcError> {
    let row = sqlx::query(
        "SELECT public_key, signed, index_json FROM repos WHERE url = ?1 AND deleted_at IS NULL",
    )
    .bind(url)
    .fetch_optional(&db.reader)
    .await
    .map_err(db_err)?
    .ok_or_else(|| IpcError::new("not_found", format!("repo `{url}` not found")))?;
    Ok(RepoPin {
        signed: row.try_get::<i64, _>("signed").map_err(db_err)? != 0,
        public_key: row.try_get("public_key").ok(),
        index_json: row.try_get("index_json").ok(),
    })
}

pub async fn remove_repo(db: &Db, url: &str) -> Result<(), IpcError> {
    let now = now_secs();
    let url_o = url.to_string();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("UPDATE repos SET deleted_at = ?1 WHERE url = ?2")
                .bind(now)
                .bind(&url_o)
                .execute(&mut *conn)
                .await?;
            // Adding it again starts from `sources.autoUpdate`, like a repository never seen.
            sqlx::query("DELETE FROM repo_prefs WHERE repo_url = ?1")
                .bind(&url_o)
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)?;
    Ok(())
}

async fn next_priority(db: &Db, mode: SourceMode) -> Result<i64, IpcError> {
    let mode_s = mode_str(mode);
    let row = sqlx::query(
        "SELECT COALESCE(MAX(priority), -1) + 1 AS p FROM sources \
         WHERE deleted_at IS NULL AND (mode = ?1 OR mode = 'both')",
    )
    .bind(mode_s)
    .fetch_one(&db.reader)
    .await
    .map_err(db_err)?;
    row.try_get("p").map_err(db_err)
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let mut h = Sha256::new();
    h.update(bytes);
    hex::encode(h.finalize())
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn mode_str(m: SourceMode) -> &'static str {
    match m {
        SourceMode::Anime => "anime",
        SourceMode::Manga => "manga",
        SourceMode::Both => "both",
    }
}

fn type_str(t: SourceType) -> &'static str {
    match t {
        SourceType::Rss => "rss",
        SourceType::Torznab => "torznab",
        SourceType::Json => "json",
        SourceType::Html => "html",
        SourceType::Wasm => "wasm",
    }
}

fn parse_mode(s: &str) -> Result<SourceMode, IpcError> {
    match s {
        "anime" => Ok(SourceMode::Anime),
        "manga" => Ok(SourceMode::Manga),
        "both" => Ok(SourceMode::Both),
        other => Err(IpcError::new("db", format!("bad mode `{other}`"))),
    }
}

fn parse_type(s: &str) -> Result<SourceType, IpcError> {
    match s {
        "rss" => Ok(SourceType::Rss),
        "torznab" => Ok(SourceType::Torznab),
        "json" => Ok(SourceType::Json),
        "html" => Ok(SourceType::Html),
        "wasm" | "extension" => Ok(SourceType::Wasm),
        other => Err(IpcError::new("db", format!("bad type `{other}`"))),
    }
}

fn row_to_source(
    r: &sqlx::sqlite::SqliteRow,
    health: super::types::Health,
    settings: serde_json::Value,
    manifest_json: &str,
) -> Result<Source, IpcError> {
    let mode_s: String = r.try_get("mode").map_err(db_err)?;
    let type_s: String = r.try_get("type").map_err(db_err)?;
    let unsigned_flag: i64 = r.try_get("unsigned_flag").unwrap_or(0);
    let pin_flag: i64 = r.try_get("pin_flag").unwrap_or(0);
    Ok(Source {
        id: r.try_get("id").map_err(db_err)?,
        name: r.try_get("name").map_err(db_err)?,
        mode: parse_mode(&mode_s)?,
        type_: parse_type(&type_s)?,
        version: r.try_get("version").ok(),
        repo_url: r.try_get("repo_url").ok(),
        enabled: r.try_get::<i64, _>("enabled").map_err(db_err)? != 0,
        priority: r.try_get("priority").map_err(db_err)?,
        health,
        settings,
        unsigned: unsigned_flag != 0,
        pinned: pin_flag != 0,
        nsfw: nsfw_from_manifest(manifest_json),
        title_count: r.try_get::<i64, _>("title_count").unwrap_or(0) as u32,
    })
}

fn nsfw_from_manifest(manifest_json: &str) -> bool {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(manifest_json) else {
        return false;
    };
    if value.get("nsfw").and_then(|v| v.as_bool()) == Some(true) {
        return true;
    }
    value.get("contentWarning").and_then(|v| v.as_str()) == Some("adult")
}

fn row_to_repo(r: &sqlx::sqlite::SqliteRow) -> Result<Repo, IpcError> {
    let index_json: Option<String> = r.try_get("index_json").ok();
    let plugin_count = index_json
        .as_deref()
        .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
        .and_then(|v| {
            v.get("plugins")
                .and_then(|p| p.as_array())
                .map(|a| a.len() as u32)
        })
        .unwrap_or(0);
    let url: String = r.try_get("url").map_err(db_err)?;
    let local = url.starts_with("file:") || std::path::Path::new(&url).exists();
    Ok(Repo {
        url,
        name: r.try_get("name").map_err(db_err)?,
        signed: r.try_get::<i64, _>("signed").map_err(db_err)? != 0,
        public_key: r.try_get("public_key").ok(),
        plugin_count,
        local,
        fetched_at: r.try_get::<Option<i64>, _>("fetched_at").ok().flatten(),
        auto_update: r
            .try_get::<Option<i64>, _>("auto_pref")
            .ok()
            .flatten()
            .map(|n| n != 0),
    })
}

/// Remote repositories whose index is older than `age`, or was never fetched.
pub async fn remote_repos_older_than(
    db: &Db,
    age: std::time::Duration,
) -> Result<Vec<Repo>, IpcError> {
    let before = now_secs().saturating_sub(age.as_secs() as i64);
    let rows = sqlx::query(
        "SELECT url, name, public_key, signed, index_json, fetched_at, \
         (SELECT auto_update FROM repo_prefs WHERE repo_url = repos.url) AS auto_pref \
         FROM repos WHERE deleted_at IS NULL AND (fetched_at IS NULL OR fetched_at < ?1)",
    )
    .bind(before)
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    let repos: Result<Vec<Repo>, IpcError> = rows.iter().map(row_to_repo).collect();
    Ok(repos?.into_iter().filter(|repo| !repo.local).collect())
}

/// F85: the repository's own *Auto-update*.
pub async fn set_repo_auto_update(db: &Db, url: &str, auto: bool) -> Result<Repo, IpcError> {
    get_repo(db, url).await?;
    let url_o = url.to_string();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "INSERT INTO repo_prefs (repo_url, auto_update) VALUES (?1, ?2) \
                 ON CONFLICT(repo_url) DO UPDATE SET auto_update = excluded.auto_update",
            )
            .bind(&url_o)
            .bind(i64::from(auto))
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(db_err)?;
    get_repo(db, url).await
}

fn db_err(e: sqlx::Error) -> IpcError {
    IpcError::new("db", e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::Connection;
    use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};

    #[test]
    fn wasm_type_roundtrip_and_legacy_extension_read() {
        assert_eq!(type_str(SourceType::Wasm), "wasm");
        assert_eq!(parse_type("wasm").unwrap(), SourceType::Wasm);
        assert_eq!(parse_type("extension").unwrap(), SourceType::Wasm);
    }

    #[tokio::test]
    async fn migration_0005_renames_extension_to_wasm() {
        let mut conn = SqliteConnection::connect_with(
            &SqliteConnectOptions::new()
                .in_memory(true)
                .foreign_keys(true),
        )
        .await
        .unwrap();
        {
            let mut handle = conn.lock_handle().await.unwrap();
            handle
                .create_collation("ENTEN_PATH", crate::db::path_cmp)
                .unwrap();
        }

        // Apply 0001..0004 as an existing pre-v1.9 database.
        for sql in [
            include_str!("../../migrations/0001_init.sql"),
            include_str!("../../migrations/0002_safety.sql"),
            include_str!("../../migrations/0003_home.sql"),
            include_str!("../../migrations/0004_mvp_additions.sql"),
        ] {
            sqlx::raw_sql(sql).execute(&mut conn).await.unwrap();
        }

        // Seed one legacy `extension` row, one `rss` row, and a dependent `source_health` row.
        sqlx::query(
            "INSERT INTO sources (id, mode, type, name, manifest_json, priority, installed_at, updated_at)
             VALUES ('legacy.ext', 'anime', 'extension', 'Legacy', '{}', 0, 1, 1),
                    ('keep.rss', 'anime', 'rss', 'Feed', '{}', 1, 1, 1)",
        )
        .execute(&mut conn)
        .await
        .unwrap();
        sqlx::query("INSERT INTO source_health (source_id, at, ok) VALUES ('legacy.ext', 1, 1)")
            .execute(&mut conn)
            .await
            .unwrap();

        // Apply 0005_source_type_wasm.sql.
        sqlx::raw_sql(include_str!("../../migrations/0005_source_type_wasm.sql"))
            .execute(&mut conn)
            .await
            .unwrap();

        let ext_type: String =
            sqlx::query_scalar("SELECT type FROM sources WHERE id = 'legacy.ext'")
                .fetch_one(&mut conn)
                .await
                .unwrap();
        assert_eq!(ext_type, "wasm");

        let source_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sources")
            .fetch_one(&mut conn)
            .await
            .unwrap();
        assert_eq!(source_count, 2);

        let health_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM source_health")
            .fetch_one(&mut conn)
            .await
            .unwrap();
        assert_eq!(health_count, 1);

        let fk_violations = sqlx::query("PRAGMA foreign_key_check")
            .fetch_all(&mut conn)
            .await
            .unwrap();
        assert!(
            fk_violations.is_empty(),
            "PRAGMA foreign_key_check must be empty"
        );
    }
}
