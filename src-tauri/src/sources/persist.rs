use std::collections::HashMap;

use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use super::health;
use super::manifest::{Manifest, parse_manifest};
use super::types::{
    CategoryChoice, Health, Repo, RepoProblem, RepoProblemKind, Source, SourceKey, SourceMode,
    SourcePermissions, SourcePrefs, SourceType,
};
use crate::clock::now_secs;
use crate::db::{Db, Priority, flag};
use crate::error::IpcError;
use crate::settings::Mode;

/// The columns `row_to_source` reads, plus the rest of the query.
macro_rules! select_sources {
    ($rest:literal) => {
        concat!(
            "SELECT id, mode, type, name, version, repo_url, enabled, priority, settings_json, manifest_json, \
             CASE WHEN sources.repo_url IS NULL \
               THEN (sources.signer_fp IS NULL AND sources.id NOT LIKE 'user.%') \
               ELSE COALESCE((SELECT CASE WHEN signed = 0 THEN 1 ELSE 0 END FROM repos WHERE url = sources.repo_url), 0) \
             END AS unsigned_flag, \
             COALESCE((SELECT pin FROM source_prefs WHERE source_id = sources.id), 0) AS pin_flag, \
             (SELECT COUNT(*) FROM follow_rules fr WHERE fr.deleted_at IS NULL \
               AND EXISTS (SELECT 1 FROM json_each(fr.source_ids) WHERE value = sources.id)) AS title_count, \
             COALESCE((SELECT found_count FROM source_prefs WHERE source_id = sources.id), 0) AS found_count, \
             (SELECT found_at FROM source_prefs WHERE source_id = sources.id) AS found_at, \
             COALESCE((SELECT compared_count FROM source_prefs WHERE source_id = sources.id), 0) AS compared_count, \
             COALESCE((SELECT added_count FROM source_prefs WHERE source_id = sources.id), 0) AS added_count \
             FROM sources ",
            $rest
        )
    };
}

/// The columns `row_to_prefs` reads, plus the rest of the query.
macro_rules! select_prefs {
    ($rest:literal) => {
        concat!(
            "SELECT source_id, pin, use_for, lang, quality, groups_json, allow_nsfw, rate_rps FROM source_prefs ",
            $rest
        )
    };
}

/// The columns `row_to_repo` reads, plus the rest of the query. SQLite counts the plugins, so a list of
/// repositories does not read every whole index.
macro_rules! select_repos {
    ($rest:literal) => {
        concat!(
            "SELECT url, name, public_key, signed, fetched_at, refresh_kind, refresh_error, refresh_failed_at, offered_key, \
             CASE WHEN json_valid(index_json) THEN json_array_length(index_json, '$.plugins') END AS plugin_count, \
             (SELECT auto_update FROM repo_prefs WHERE repo_url = repos.url) AS auto_pref \
             FROM repos ",
            $rest
        )
    };
}

pub async fn list_sources(db: &Db, mode: Option<Mode>) -> Result<Vec<Source>, IpcError> {
    let loaded = list_loaded(db, mode).await?;
    Ok(loaded.into_iter().map(|(source, _)| source).collect())
}

/// `list_sources`, each with the manifest its row holds. Reading one checks it against the schema, so a
/// caller that needs both should not read it a second time.
pub async fn list_loaded(db: &Db, mode: Option<Mode>) -> Result<Vec<(Source, Manifest)>, IpcError> {
    let records = sqlx::query(select_sources!(
        "WHERE deleted_at IS NULL ORDER BY priority ASC"
    ))
    .fetch_all(&db.reader)
    .await?;
    let health = health::statuses(db).await?;

    let mut out = Vec::with_capacity(records.len());
    for r in &records {
        if let Some(m) = mode
            && !parse_mode(&r.try_get::<String, _>("mode")?)?.matches(m)
        {
            continue;
        }
        let id: String = r.try_get("id")?;
        let health = health.get(&id).copied().unwrap_or(Health::Ok);
        match row_to_source(db, r, health).await {
            Ok(loaded) => out.push(loaded),
            // One source saved by another version must not hide all the others.
            Err(e) if e.code == "manifest_invalid" => {
                tracing::warn!(%id, error = %e.message, "leaving out a source with an invalid manifest");
            }
            Err(e) => return Err(e),
        }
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
    let row = source_row(db, manifest, manifest_json, repo_url, settings).await?;
    db.write(Priority::User, move |conn| {
        Box::pin(async move { insert_source_conn(conn, &row).await })
    })
    .await?;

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
    .await?;
    let Some(row) = row else {
        return Ok(serde_json::Value::Object(merged));
    };
    let old_manifest: String = row.try_get("manifest_json")?;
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
    let row = source_row(db, manifest, manifest_json, repo_url, settings).await?;
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let updated = sqlx::query(
                "UPDATE sources SET mode = ?1, type = ?2, name = ?3, version = ?4, repo_url = ?5, \
                 manifest_json = ?6, manifest_sha = ?7, settings_json = ?8, updated_at = ?9, deleted_at = NULL \
                 WHERE id = ?10",
            )
            .bind(row.mode)
            .bind(row.type_)
            .bind(&row.name)
            .bind(&row.version)
            .bind(row.repo_url.as_deref())
            .bind(&row.manifest_json)
            .bind(&row.sha)
            .bind(&row.settings_json)
            .bind(row.now)
            .bind(&row.id)
            .execute(&mut *conn)
            .await?;
            if updated.rows_affected() == 0 {
                insert_source_conn(conn, &row).await?;
            }
            Ok(())
        })
    })
    .await?;

    get_source(db, &manifest.id).await
}

pub async fn get_source(db: &Db, id: &str) -> Result<Source, IpcError> {
    Ok(load(db, id).await?.0)
}

/// One source with the manifest its row holds.
async fn load(db: &Db, id: &str) -> Result<(Source, Manifest), IpcError> {
    let row = sqlx::query(select_sources!("WHERE id = ?1 AND deleted_at IS NULL"))
        .bind(id)
        .fetch_optional(&db.reader)
        .await?
        .ok_or_else(|| source_not_found(id))?;
    row_to_source(db, &row, health::status_for(db, id).await?).await
}

fn source_not_found(id: &str) -> IpcError {
    IpcError::new("not_found", format!("source `{id}` not found"))
}

/// What a source's row holds when its manifest is written.
struct SourceRow {
    id: String,
    mode: &'static str,
    type_: &'static str,
    name: String,
    version: String,
    repo_url: Option<String>,
    manifest_json: String,
    sha: String,
    /// Last in line. A source that is already there keeps its place.
    priority: i64,
    settings_json: String,
    now: i64,
}

/// The row for a manifest, with the secrets in its settings sealed.
async fn source_row(
    db: &Db,
    manifest: &Manifest,
    manifest_json: &str,
    repo_url: Option<&str>,
    settings: serde_json::Value,
) -> Result<SourceRow, IpcError> {
    let settings = super::secrets::seal(manifest, &manifest.id, settings).await?;
    Ok(SourceRow {
        id: manifest.id.clone(),
        mode: manifest.mode.as_str(),
        type_: manifest.type_.as_str(),
        name: manifest.name.clone(),
        version: manifest.version.clone(),
        repo_url: repo_url.map(str::to_string),
        manifest_json: manifest_json.to_string(),
        sha: sha256_hex(manifest_json.as_bytes()),
        priority: next_priority(db, manifest.mode).await?,
        settings_json: settings.to_string(),
        now: now_secs(),
    })
}

async fn insert_source_conn(
    conn: &mut SqliteConnection,
    row: &SourceRow,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO sources (id, mode, type, name, version, repo_url, manifest_json, manifest_sha, \
         enabled, priority, settings_json, installed_at, updated_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9, ?10, ?11, ?11)",
    )
    .bind(&row.id)
    .bind(row.mode)
    .bind(row.type_)
    .bind(&row.name)
    .bind(&row.version)
    .bind(row.repo_url.as_deref())
    .bind(&row.manifest_json)
    .bind(&row.sha)
    .bind(row.priority)
    .bind(&row.settings_json)
    .bind(row.now)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// The manifest of an installed source, without its settings.
pub async fn load_manifest(db: &Db, id: &str) -> Result<Manifest, IpcError> {
    let json: String = sqlx::query_scalar(
        "SELECT manifest_json FROM sources WHERE id = ?1 AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(&db.reader)
    .await?
    .ok_or_else(|| source_not_found(id))?;
    parse_manifest(&json)
}

/// The source's manifest and settings with the requests per second it may use, see [`for_request`].
pub async fn load_for_request(
    db: &Db,
    id: &str,
    default_rps: u32,
) -> Result<(Manifest, serde_json::Value), IpcError> {
    let row = sqlx::query(
        "SELECT manifest_json, settings_json, \
         (SELECT rate_rps FROM source_prefs WHERE source_id = sources.id) AS rate_rps \
         FROM sources WHERE id = ?1 AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(&db.reader)
    .await?
    .ok_or_else(|| source_not_found(id))?;
    let manifest_json: String = row.try_get("manifest_json")?;
    let (manifest, sealed) = seal_stored(db, id, &manifest_json, stored_settings(&row)?).await?;
    for_request(manifest, &sealed, row.try_get("rate_rps")?, default_rps).await
}

/// Readies a source for a request: its settings with the secrets in them, and the rate of its own
/// sheet, else the manifest's limit slowed to `default_rps` (`sources.rate`).
///
/// Why the default never speeds a source up: the manifest's `limits.rps` is what its host allows, and
/// only a rate the user set on that source may go past it (`source-manifest.v1.json`, `limits.rps`).
pub async fn for_request(
    mut manifest: Manifest,
    settings: &serde_json::Value,
    rate: Option<u32>,
    default_rps: u32,
) -> Result<(Manifest, serde_json::Value), IpcError> {
    manifest.limits.rps = match rate {
        Some(rate) => f64::from(rate),
        None => manifest.limits.rps.min(f64::from(default_rps)),
    };
    Ok((manifest, super::secrets::reveal(settings).await?))
}

/// Switches a source on or off. `until_it_answers` rests it only until the schedule finds it answering again; every other
/// switch takes that wish back.
///
/// It lives in `settings_json` beside the source's other choices, so it goes with the source and needs no column.
pub async fn set_enabled(
    db: &Db,
    id: &str,
    enabled: bool,
    until_it_answers: bool,
) -> Result<Source, IpcError> {
    let query = sqlx::query(
        "UPDATE sources SET enabled = ?1, updated_at = ?2, settings_json = CASE WHEN ?4 \
           THEN json_set(settings_json, '$.waitsToAnswer', json('true')) \
           ELSE json_remove(settings_json, '$.waitsToAnswer') END \
         WHERE id = ?3 AND deleted_at IS NULL",
    )
    .bind(enabled)
    .bind(now_secs())
    .bind(id)
    .bind(until_it_answers && !enabled);
    db.execute(Priority::User, query).await?;
    get_source(db, id).await
}

/// Switches a source that rests until it answers back on. `false` when it no longer waits: the user may have changed their
/// mind while the check ran.
pub async fn wake(db: &Db, id: &str) -> Result<bool, IpcError> {
    let query = sqlx::query(
        "UPDATE sources SET enabled = 1, updated_at = ?1, \
           settings_json = json_remove(settings_json, '$.waitsToAnswer') \
         WHERE id = ?2 AND deleted_at IS NULL AND enabled = 0 \
           AND json_extract(settings_json, '$.waitsToAnswer') = 1",
    )
    .bind(now_secs())
    .bind(id);
    Ok(db
        .execute(Priority::Background, query)
        .await?
        .rows_affected()
        == 1)
}

/// A feed added in Enten as Torznab: it can always be given a key, whether or not one came with it.
fn is_torznab_feed(manifest: &Manifest) -> bool {
    manifest.type_ == SourceType::Torznab && manifest.id.starts_with("user.")
}

/// The keys `manifest` can be given and which of them it has.
fn source_keys(manifest: &Manifest, settings: &serde_json::Value) -> Vec<SourceKey> {
    let mut keys: Vec<SourceKey> = super::secrets::defs(manifest)
        .map(|def| SourceKey {
            key: def.key.clone(),
            label: def.label.clone(),
            set: super::secrets::is_given(settings, &def.key),
            required: def.required,
        })
        .collect();
    if keys.is_empty() && is_torznab_feed(manifest) {
        // Added before Enten took a key out of the address: it may still stand there.
        let written = manifest.endpoints.search.as_deref();
        keys.push(SourceKey {
            key: super::FEED_KEY.into(),
            label: super::FEED_KEY_LABEL.into(),
            set: written
                .is_some_and(|url| super::adapters::torznab_template(url, false).1.is_some()),
            required: false,
        });
    }
    keys
}

/// Gives a source its key, or takes it away when `value` is empty. The other settings stay as they are.
///
/// A Torznab feed also gets a place for the key in its address: Enten used to keep the address as it was pasted, and a key
/// typed beside a bare endpoint was never sent.
pub async fn set_key(db: &Db, id: &str, key: &str, value: &str) -> Result<Source, IpcError> {
    let row = sqlx::query(
        "SELECT manifest_json, settings_json FROM sources WHERE id = ?1 AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(&db.reader)
    .await?
    .ok_or_else(|| source_not_found(id))?;
    let mut text: String = row.try_get("manifest_json")?;
    let mut manifest = parse_manifest(&text)?;
    if key == super::FEED_KEY && is_torznab_feed(&manifest) {
        text = super::with_feed_key(&text)?;
        manifest = parse_manifest(&text)?;
    }
    if !super::secrets::defs(&manifest).any(|def| def.key == key) {
        return Err(IpcError::new(
            "no_such_key",
            format!("this source has no key called `{key}`"),
        ));
    }
    let mut settings = stored_settings(&row)?;
    if let Some(all) = settings.as_object_mut() {
        all.insert(key.to_string(), value.trim().into());
    }
    let sealed = super::secrets::seal(&manifest, id, settings).await?;
    let query = sqlx::query(
        "UPDATE sources SET manifest_json = ?1, manifest_sha = ?2, settings_json = ?3, updated_at = ?4 \
         WHERE id = ?5 AND deleted_at IS NULL",
    )
    .bind(&text)
    .bind(sha256_hex(text.as_bytes()))
    .bind(sealed.to_string())
    .bind(now_secs())
    .bind(id);
    db.execute(Priority::User, query).await?;
    get_source(db, id).await
}

/// §4a: the author key a live source was installed with. `None`: no such source; `Some(None)`: installed, not pinned.
pub async fn signer_pin(db: &Db, id: &str) -> Result<Option<Option<String>>, IpcError> {
    let pin =
        sqlx::query_scalar("SELECT signer_fp FROM sources WHERE id = ?1 AND deleted_at IS NULL")
            .bind(id)
            .fetch_optional(&db.reader)
            .await?;
    Ok(pin)
}

/// §4a: pins (or clears) the author key of a source installed from a file.
pub async fn set_signer_pin(db: &Db, id: &str, signer_fp: Option<&str>) -> Result<(), IpcError> {
    let query =
        sqlx::query("UPDATE sources SET signer_fp = ?1 WHERE id = ?2 AND deleted_at IS NULL")
            .bind(signer_fp)
            .bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Which source found a download (Search's *Get*): tags the torrent with it if it has no source yet, and only then
/// counts it in the source's lasting tally, so adding the same torrent again counts once. A source that is not
/// installed changes nothing. Returns whether it counted.
pub async fn record_found(db: &Db, source_id: &str, torrent_id: i64) -> Result<bool, IpcError> {
    let sid = source_id.to_string();
    let now = now_secs();
    let counted = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let tagged = sqlx::query(
                    "UPDATE torrents SET source_id = ?1 WHERE id = ?2 AND source_id IS NULL \
                     AND EXISTS (SELECT 1 FROM sources WHERE id = ?1 AND deleted_at IS NULL)",
                )
                .bind(&sid)
                .bind(torrent_id)
                .execute(&mut *conn)
                .await?
                .rows_affected()
                    == 1;
                if tagged {
                    sqlx::query(
                        "INSERT INTO source_prefs (source_id, found_count, found_at) VALUES (?1, 1, ?2) \
                         ON CONFLICT(source_id) DO UPDATE SET \
                           found_count = found_count + 1, found_at = excluded.found_at",
                    )
                    .bind(&sid)
                    .bind(now)
                    .execute(&mut *conn)
                    .await?;
                }
                Ok(tagged)
            })
        })
        .await?;
    Ok(counted)
}

/// Counts one finished search for each source in `outcomes`: it was compared with the others, and `true` when it had a
/// release no other source had (see `compared_outcomes`). One transaction, at background priority.
pub async fn record_compared(db: &Db, outcomes: Vec<(String, bool)>) -> Result<(), IpcError> {
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            for (id, added) in &outcomes {
                sqlx::query(
                    "INSERT INTO source_prefs (source_id, compared_count, added_count) \
                     SELECT ?1, 1, ?2 WHERE EXISTS (SELECT 1 FROM sources WHERE id = ?1) \
                     ON CONFLICT(source_id) DO UPDATE SET \
                       compared_count = compared_count + 1, added_count = added_count + excluded.added_count",
                )
                .bind(id)
                .bind(i64::from(*added))
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

pub async fn remove_source(db: &Db, id: &str) -> Result<(), IpcError> {
    let query = sqlx::query("UPDATE sources SET deleted_at = ?1 WHERE id = ?2")
        .bind(now_secs())
        .bind(id);
    db.execute(Priority::User, query).await?;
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
    .await?;
    list_sources(db, Some(mode)).await
}

pub async fn update_settings(
    db: &Db,
    id: &str,
    settings: serde_json::Value,
) -> Result<Source, IpcError> {
    let manifest = load_manifest(db, id).await?;
    let sealed = super::secrets::seal(&manifest, id, settings).await?;
    write_settings_json(db, id, &sealed).await?;
    get_source(db, id).await
}

pub async fn get_prefs(db: &Db, id: &str) -> Result<SourcePrefs, IpcError> {
    // Ensure the source exists (and is not soft-deleted).
    let (source, manifest) = load(db, id).await?;
    let row = sqlx::query(select_prefs!("WHERE source_id = ?1"))
        .bind(id)
        .fetch_optional(&db.reader)
        .await?;
    Ok(row_to_prefs(row.as_ref(), &source, &manifest))
}

/// Every saved `source_prefs` row by source id, for [`row_to_prefs`].
pub async fn prefs_rows(db: &Db) -> Result<HashMap<String, SqliteRow>, IpcError> {
    let rows = sqlx::query(select_prefs!("")).fetch_all(&db.reader).await?;
    rows.into_iter()
        .map(|row| Ok((row.try_get("source_id")?, row)))
        .collect()
}

/// What a source's sheet shows. A source nobody opened the sheet of has no row.
pub fn row_to_prefs(row: Option<&SqliteRow>, source: &Source, manifest: &Manifest) -> SourcePrefs {
    let mut prefs = SourcePrefs::default();
    if let Some(r) = row {
        prefs.pin = r.get::<i64, _>("pin") != 0;
        prefs.use_for = r.try_get("use_for").unwrap_or_else(|_| "both".into());
        prefs.lang = r.try_get("lang").unwrap_or_else(|_| "any".into());
        prefs.quality = r.try_get("quality").unwrap_or_else(|_| "any".into());
        let groups_s: String = r.try_get("groups_json").unwrap_or_else(|_| "[]".into());
        prefs.groups = serde_json::from_str(&groups_s).unwrap_or_default();
        prefs.allow_nsfw = r.get::<i64, _>("allow_nsfw") != 0;
        prefs.rate_rps = r.try_get("rate_rps").ok().flatten();
    }
    let setting = |key: &str, old_key: &str| {
        let settings = &source.settings;
        settings.get(key).or_else(|| settings.get(old_key))
    };
    prefs.trusted_only = setting("trustedOnly", "trusted_only")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    prefs.min_seeders = setting("minSeeders", "min_seeders")
        .and_then(|v| v.as_u64())
        .unwrap_or(0) as u32;
    prefs.category_choices = category_choices(manifest, source.mode);
    prefs.categories = picked_categories(manifest, source.mode, &source.settings);
    // allow18 in settings stays the live filter; prefer the prefs row when present.
    if !prefs.allow_nsfw {
        prefs.allow_nsfw = source
            .settings
            .get("allow18")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
    }
    prefs
}

/// *What it may do* (F86): how it runs, the hosts it may reach, and whose key stands behind it.
pub async fn permissions(db: &Db, id: &str) -> Result<SourcePermissions, IpcError> {
    let (source, manifest) = load(db, id).await?;
    let signer = match source.repo_url.as_deref() {
        Some(url) => {
            let row = sqlx::query("SELECT signed, public_key FROM repos WHERE url = ?1")
                .bind(url)
                .fetch_optional(&db.reader)
                .await?;
            row.filter(|r| r.get::<i64, _>("signed") != 0)
                .and_then(|r| r.try_get::<Option<String>, _>("public_key").ok().flatten())
                .and_then(|key| super::repo::fingerprint_hex16(&key))
        }
        // The pin is the whole key in hex; show its first 16 digits like a repository's.
        None => signer_pin(db, id).await?.flatten().and_then(|hex| {
            let hex = hex.get(..16)?;
            Some(super::repo::group_hex16(hex))
        }),
    };
    Ok(SourcePermissions {
        tier: if source.type_ == SourceType::Wasm {
            2
        } else {
            1
        },
        hosts: manifest.allow_hosts(),
        signer,
        unsigned: source.unsigned,
    })
}

/// The manifest's categories that fit a source of `mode` (a `both` source sees them all).
fn category_choices(manifest: &Manifest, mode: SourceMode) -> Vec<CategoryChoice> {
    manifest
        .categories
        .iter()
        .filter(|c| match (mode, c.mode) {
            (SourceMode::Both, _) | (_, None) => true,
            (mode, Some(m)) => m == mode,
        })
        .map(|c| CategoryChoice {
            id: c.id.clone(),
            label: c.label.clone(),
            mode: c.mode.map(|m| m.as_str().to_string()),
            default: c.default,
        })
        .collect()
}

/// Ids of the manifest's categories named in `wanted`, by id or by label (a shared list may carry
/// either), in the manifest's order, each once. Anything else is dropped.
pub(super) fn known_categories(manifest: &Manifest, wanted: &[String]) -> Vec<String> {
    manifest
        .categories
        .iter()
        .filter(|c| {
            wanted
                .iter()
                .any(|w| *w == c.id || w.eq_ignore_ascii_case(&c.label))
        })
        .map(|c| c.id.clone())
        .collect()
}

/// The source's picked categories that it can still ask (`settings_json.categories`).
pub(super) fn picked_categories(
    manifest: &Manifest,
    mode: SourceMode,
    settings: &serde_json::Value,
) -> Vec<String> {
    let wanted: Vec<String> = settings
        .get("categories")
        .and_then(|v| v.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default();
    let fits: Vec<String> = category_choices(manifest, mode)
        .into_iter()
        .map(|c| c.id)
        .collect();
    known_categories(manifest, &wanted)
        .into_iter()
        .filter(|id| fits.contains(id))
        .collect()
}

pub async fn set_prefs(db: &Db, id: &str, prefs: SourcePrefs) -> Result<SourcePrefs, IpcError> {
    let (source, manifest) = load(db, id).await?;
    let use_for = match prefs.use_for.as_str() {
        known @ ("search" | "auto" | "both") => known,
        _ => "both",
    };
    let lang = match prefs.lang.as_str() {
        known @ ("en" | "es" | "ja" | "any") => known,
        _ => "any",
    };
    let quality = match prefs.quality.as_str() {
        blank if blank.trim().is_empty() => "any",
        quality => quality,
    };
    let query = sqlx::query(
        "INSERT INTO source_prefs (source_id, pin, use_for, lang, quality, groups_json, allow_nsfw, rate_rps) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) \
         ON CONFLICT(source_id) DO UPDATE SET \
           pin = excluded.pin, use_for = excluded.use_for, lang = excluded.lang, \
           quality = excluded.quality, groups_json = excluded.groups_json, \
           allow_nsfw = excluded.allow_nsfw, rate_rps = excluded.rate_rps",
    )
    .bind(id)
    .bind(prefs.pin)
    .bind(use_for)
    .bind(lang)
    .bind(quality)
    .bind(serde_json::Value::from(prefs.groups.as_slice()).to_string())
    .bind(prefs.allow_nsfw)
    .bind(prefs.rate_rps.map(|n| n.clamp(1, 10)));
    db.execute(Priority::User, query).await?;

    // Keep F33 visibility in sync with the sheet switch. None of these keys is a secret.
    let mut settings = source.settings;
    if let Some(obj) = settings.as_object_mut() {
        let picks = known_categories(&manifest, &prefs.categories);
        obj.insert("allow18".into(), prefs.allow_nsfw.into());
        obj.insert("trustedOnly".into(), prefs.trusted_only.into());
        obj.insert("minSeeders".into(), prefs.min_seeders.into());
        obj.insert("categories".into(), picks.into());
    }
    write_settings_json(db, id, &settings).await?;

    get_prefs(db, id).await
}

async fn write_settings_json(
    db: &Db,
    id: &str,
    settings: &serde_json::Value,
) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE sources SET settings_json = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
    )
    .bind(settings.to_string())
    .bind(now_secs())
    .bind(id);
    db.execute(Priority::User, query).await?;
    Ok(())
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

fn stored_settings(row: &SqliteRow) -> Result<serde_json::Value, IpcError> {
    let settings_s: String = row.try_get("settings_json")?;
    Ok(serde_json::from_str(&settings_s).unwrap_or_else(|_| serde_json::json!({})))
}

pub async fn list_repos(db: &Db) -> Result<Vec<Repo>, IpcError> {
    let rows = sqlx::query(select_repos!("WHERE deleted_at IS NULL"))
        .fetch_all(&db.reader)
        .await?;
    rows.iter().map(row_to_repo).collect()
}

pub async fn upsert_repo(
    db: &Db,
    url: &str,
    name: &str,
    public_key: Option<&str>,
    signed: bool,
    index_json: &str,
) -> Result<Repo, IpcError> {
    let query = sqlx::query(
        "INSERT INTO repos (url, name, public_key, signed, index_json, fetched_at, added_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6) \
         ON CONFLICT(url) DO UPDATE SET \
           name=excluded.name, public_key=excluded.public_key, signed=excluded.signed, \
           index_json=excluded.index_json, fetched_at=excluded.fetched_at, deleted_at=NULL, \
           refresh_kind=NULL, refresh_error=NULL, refresh_failed_at=NULL, offered_key=NULL",
    )
    .bind(url)
    .bind(name)
    .bind(public_key)
    .bind(signed)
    .bind(index_json)
    .bind(now_secs());
    db.execute(Priority::User, query).await?;
    get_repo(db, url).await
}

/// Notes why refreshing `url` failed (migration 0014); a good refresh clears it again (`upsert_repo`). The run keeps
/// the time of its first failure.
pub async fn record_repo_problem(
    db: &Db,
    url: &str,
    kind: RepoProblemKind,
    error: &str,
    offered_key: Option<&str>,
) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE repos SET refresh_kind = ?2, refresh_error = ?3, offered_key = ?4, \
           refresh_failed_at = COALESCE(refresh_failed_at, ?5) \
         WHERE url = ?1 AND deleted_at IS NULL",
    )
    .bind(url)
    .bind(kind.as_str())
    .bind(error)
    .bind(offered_key)
    .bind(now_secs());
    db.execute(Priority::Background, query).await?;
    Ok(())
}

pub async fn get_repo(db: &Db, url: &str) -> Result<Repo, IpcError> {
    let row = sqlx::query(select_repos!("WHERE url = ?1 AND deleted_at IS NULL"))
        .bind(url)
        .fetch_optional(&db.reader)
        .await?
        .ok_or_else(|| repo_not_found(url))?;
    row_to_repo(&row)
}

fn repo_not_found(url: &str) -> IpcError {
    IpcError::new("not_found", format!("repo `{url}` not found"))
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
    .await?
    .ok_or_else(|| repo_not_found(url))?;
    Ok(RepoPin {
        signed: flag(&row, "signed")?,
        public_key: optional_text(&row, "public_key"),
        index_json: optional_text(&row, "index_json"),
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
    .await?;
    Ok(())
}

async fn next_priority(db: &Db, mode: SourceMode) -> Result<i64, IpcError> {
    let next = sqlx::query_scalar(
        "SELECT COALESCE(MAX(priority), -1) + 1 FROM sources \
         WHERE deleted_at IS NULL AND (mode = ?1 OR mode = 'both')",
    )
    .bind(mode.as_str())
    .fetch_one(&db.reader)
    .await?;
    Ok(next)
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    hex::encode(Sha256::digest(bytes))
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

/// The text of a column that can be empty.
///
/// Trap: `try_get(..).ok()` reads a plain `String`, and SQLite hands an empty column over as `""`.
fn optional_text(row: &SqliteRow, column: &str) -> Option<String> {
    row.try_get::<Option<String>, _>(column).ok().flatten()
}

/// Reads a row of `select_sources!` and the manifest in it, sealing a secret an older version left in SQLite.
async fn row_to_source(
    db: &Db,
    r: &SqliteRow,
    health: Health,
) -> Result<(Source, Manifest), IpcError> {
    let id: String = r.try_get("id")?;
    let manifest_json: String = r.try_get("manifest_json")?;
    let (manifest, settings) = seal_stored(db, &id, &manifest_json, stored_settings(r)?).await?;
    let source = Source {
        id,
        name: r.try_get("name")?,
        mode: parse_mode(&r.try_get::<String, _>("mode")?)?,
        type_: parse_type(&r.try_get::<String, _>("type")?)?,
        version: optional_text(r, "version"),
        repo_url: optional_text(r, "repo_url"),
        enabled: flag(r, "enabled")?,
        priority: r.try_get("priority")?,
        health,
        waits_to_answer: settings.get("waitsToAnswer") == Some(&serde_json::Value::Bool(true)),
        keys: source_keys(&manifest, &settings),
        ineligible: None,
        settings,
        unsigned: flag(r, "unsigned_flag").unwrap_or(false),
        lang: manifest.lang.clone(),
        pinned: flag(r, "pin_flag").unwrap_or(false),
        nsfw: manifest.is_adult(),
        title_count: r.try_get::<i64, _>("title_count").unwrap_or(0) as u32,
        found_count: r.try_get::<i64, _>("found_count").unwrap_or(0) as u32,
        found_at: r.try_get::<Option<i64>, _>("found_at").ok().flatten(),
        searches_compared: r.try_get::<i64, _>("compared_count").unwrap_or(0) as u32,
        searches_added: r.try_get::<i64, _>("added_count").unwrap_or(0) as u32,
    };
    Ok((source, manifest))
}

fn row_to_repo(r: &SqliteRow) -> Result<Repo, IpcError> {
    let url: String = r.try_get("url")?;
    let local = url.starts_with("file:") || std::path::Path::new(&url).exists();
    Ok(Repo {
        url,
        name: r.try_get("name")?,
        signed: flag(r, "signed")?,
        public_key: optional_text(r, "public_key"),
        plugin_count: r.try_get::<Option<i64>, _>("plugin_count")?.unwrap_or(0) as u32,
        local,
        fetched_at: r.try_get::<Option<i64>, _>("fetched_at").ok().flatten(),
        auto_update: r
            .try_get::<Option<i64>, _>("auto_pref")
            .ok()
            .flatten()
            .map(|n| n != 0),
        problem: repo_problem(r),
    })
}

fn repo_problem(r: &SqliteRow) -> Option<RepoProblem> {
    let kind = RepoProblemKind::parse(&optional_text(r, "refresh_kind")?)?;
    let error = optional_text(r, "refresh_error").unwrap_or_default();
    Some(RepoProblem {
        kind,
        since: r
            .try_get::<Option<i64>, _>("refresh_failed_at")
            .ok()
            .flatten()
            .unwrap_or_default(),
        reason: (kind == RepoProblemKind::Failing).then(|| super::fail::reason(&error)),
        fingerprint: optional_text(r, "offered_key")
            .as_deref()
            .and_then(super::repo::fingerprint_hex16),
        error,
    })
}

/// Remote repositories whose index is older than `age`, or was never fetched.
pub async fn remote_repos_older_than(
    db: &Db,
    age: std::time::Duration,
) -> Result<Vec<Repo>, IpcError> {
    let before = now_secs().saturating_sub(age.as_secs() as i64);
    let mut repos = list_repos(db).await?;
    repos.retain(|repo| !repo.local && repo.fetched_at.is_none_or(|at| at < before));
    Ok(repos)
}

/// F85: the repository's own *Auto-update*.
pub async fn set_repo_auto_update(db: &Db, url: &str, auto: bool) -> Result<Repo, IpcError> {
    get_repo(db, url).await?;
    let query = sqlx::query(
        "INSERT INTO repo_prefs (repo_url, auto_update) VALUES (?1, ?2) \
         ON CONFLICT(repo_url) DO UPDATE SET auto_update = excluded.auto_update",
    )
    .bind(url)
    .bind(auto);
    db.execute(Priority::User, query).await?;
    get_repo(db, url).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::Connection;
    use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};

    #[test]
    fn wasm_type_roundtrip_and_legacy_extension_read() {
        assert_eq!(SourceType::Wasm.as_str(), "wasm");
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
