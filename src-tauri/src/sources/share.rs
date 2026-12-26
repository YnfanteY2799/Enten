//! F88 share list: export / import-read / import-apply (no secrets).

use std::collections::HashSet;
use std::path::Path;

use chrono::Utc;

use super::manifest::Manifest;
use super::persist;
use super::redact::{SECRET_KEYS, redact_url};
use super::types::{
    ExportedPrefs, ExportedRepo, ExportedSource, ExportedSources, ImportApplyResult, ImportRead,
    ImportRepoRow, ImportSourceRow, SourcePrefs,
};
use crate::db::Db;
use crate::error::IpcError;
use crate::settings::Mode;

const KEY_PLACEHOLDER: &str = "{apikey}";

pub async fn export_list(db: &Db) -> Result<ExportedSources, IpcError> {
    let repos = persist::list_repos(db).await?;
    let sources = persist::list_loaded(db, None).await?;
    let saved = persist::prefs_rows(db).await?;
    let mut out_sources = Vec::with_capacity(sources.len());
    for (source, manifest) in sources {
        let prefs = persist::row_to_prefs(saved.get(&source.id), &source, &manifest);
        let url = feed_url(&source.settings, manifest);
        out_sources.push(ExportedSource {
            id: source.id,
            name: source.name,
            mode: source.mode.as_str().into(),
            type_: source.type_.as_str().into(),
            lang: source.lang,
            url,
            repo: source.repo_url,
            version: source.version,
            order: source.priority,
            enabled: source.enabled,
            pinned: prefs.pin,
            prefs: ExportedPrefs {
                use_for: prefs.use_for,
                lang: prefs.lang,
                quality: prefs.quality,
                groups: prefs.groups,
                rate: prefs.rate_rps,
            },
            categories: prefs.categories,
            trusted_only: prefs.trusted_only,
            min_seeders: prefs.min_seeders,
        });
    }
    Ok(ExportedSources {
        format: "enten-sources".into(),
        version: 1,
        exported: Utc::now().format("%Y-%m-%d").to_string(),
        repos: repos
            .into_iter()
            .map(|r| ExportedRepo {
                url: r.url,
                name: r.name,
                signed: r.signed,
            })
            .collect(),
        sources: out_sources,
    })
}

/// Writes a list where the user chose to save it (the system's save dialog asks before replacing a file).
///
/// It goes to a neighbour first and is then moved into place, so a full disk never leaves half a list where a good one was.
/// Only a `.json` path is taken: the path comes from the page, which has no business writing any other kind of file.
pub async fn save_list(data: &ExportedSources, path: &Path) -> Result<(), IpcError> {
    if data.format != "enten-sources" || data.version != 1 {
        return Err(IpcError::new(
            "import_invalid",
            "That isn’t an Enten sources list.",
        ));
    }
    let json = path
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("json"));
    if !json || !path.is_absolute() {
        return Err(IpcError::new(
            "share_name",
            "Give the file a name that ends in .json.",
        ));
    }
    let text = serde_json::to_string_pretty(data)
        .map_err(|e| IpcError::new("import_invalid", e.to_string()))?;
    let part = path.with_extension("json.part");
    let written = match tokio::fs::write(&part, text).await {
        Ok(()) => tokio::fs::rename(&part, path).await,
        Err(e) => Err(e),
    };
    if let Err(e) = written {
        let _ = tokio::fs::remove_file(&part).await;
        return Err(IpcError::new("disk_io", e.to_string()));
    }
    Ok(())
}

pub async fn import_read(db: &Db, text: &str) -> Result<ImportRead, IpcError> {
    let (data, skipped_secrets) = parse_exported(text)?;
    let existing_ids: HashSet<String> = persist::list_sources(db, None)
        .await?
        .into_iter()
        .map(|s| s.id)
        .collect();
    let existing_repos: HashSet<String> = persist::list_repos(db)
        .await?
        .into_iter()
        .map(|r| r.url)
        .collect();

    let mut new_sources = 0u32;
    let mut existing_sources = 0u32;
    let mut rows = Vec::with_capacity(data.sources.len());
    for source in &data.sources {
        let already = existing_ids.contains(&source.id);
        if already {
            existing_sources += 1;
        } else {
            new_sources += 1;
        }
        rows.push(ImportSourceRow {
            id: source.id.clone(),
            name: source.name.clone(),
            mode: source.mode.clone(),
            type_: source.type_.clone(),
            lang: source.lang.clone(),
            already_here: already,
        });
    }

    let mut new_repos = 0u32;
    let mut repo_rows = Vec::with_capacity(data.repos.len());
    for repo in &data.repos {
        let already = existing_repos.contains(&repo.url);
        if !already {
            new_repos += 1;
        }
        repo_rows.push(ImportRepoRow {
            url: repo.url.clone(),
            name: repo.name.clone(),
            already_here: already,
        });
    }

    Ok(ImportRead {
        data,
        new_sources,
        existing_sources,
        new_repos,
        skipped_secrets,
        sources: rows,
        repos: repo_rows,
    })
}

/// Apply picked sources. Repos are listed in the preview but not auto-added (F85 look required).
/// A feed with a URL is recreated via the same path as Add feed. JSON, HTML and WASM sources need
/// their manifest, which the list does not carry, so a new one is counted as skipped.
///
/// `replace` removes every source the picked rows did not keep or create, and only after those
/// are in place. When none of them is, the list is left as it was.
pub async fn import_apply(
    engine: &super::SourceEngine,
    db: &Db,
    data: ExportedSources,
    pick: &[String],
    replace: bool,
) -> Result<ImportApplyResult, IpcError> {
    if data.format != "enten-sources" || data.version != 1 {
        return Err(IpcError::new(
            "import_invalid",
            "That isn’t an Enten sources list.",
        ));
    }

    let pick_set: HashSet<&str> = pick.iter().map(String::as_str).collect();
    let mut selected: Vec<&ExportedSource> = data
        .sources
        .iter()
        .filter(|s| pick_set.contains(s.id.as_str()))
        .collect();
    selected.sort_by_key(|s| s.order);

    let existing: HashSet<String> = persist::list_sources(db, None)
        .await?
        .into_iter()
        .map(|s| s.id)
        .collect();

    let mut result = ImportApplyResult {
        added: 0,
        updated: 0,
        skipped: 0,
    };
    let mut kept: Vec<String> = Vec::with_capacity(selected.len());

    for source in selected {
        let feed_url = source
            .url
            .as_deref()
            .filter(|url| !url.is_empty() && matches!(source.type_.as_str(), "rss" | "torznab"));
        let same_feed = feed_url.map(|url| super::feed_id(&source.type_, url));
        let here = [Some(source.id.clone()), same_feed]
            .into_iter()
            .flatten()
            .find(|id| existing.contains(id));
        let id = match (here, feed_url) {
            (Some(id), _) => {
                result.updated += 1;
                id
            }
            (None, Some(url)) => {
                let mode = Mode::from_label(&source.mode);
                let name = Some(source.name.clone());
                match engine
                    .add_feed(db, url, &source.type_, None, mode, name)
                    .await
                {
                    Ok(created) => {
                        result.added += 1;
                        created.id
                    }
                    Err(e) => {
                        tracing::warn!(id = %source.id, error = %e.message, "importing a source failed");
                        result.skipped += 1;
                        continue;
                    }
                }
            }
            (None, None) => {
                result.skipped += 1;
                continue;
            }
        };
        let _ = persist::set_prefs(db, &id, prefs_from_exported(source)).await;
        let _ = persist::set_enabled(db, &id, source.enabled, false).await;
        kept.push(id);
    }

    if replace {
        if kept.is_empty() {
            return Err(IpcError::new(
                "import_empty",
                "None of these sources can be added here, so your list was left as it is.",
            ));
        }
        for id in existing.iter().filter(|id| !kept.contains(id)) {
            persist::remove_source(db, id).await?;
        }
        persist::reorder(db, Mode::Anime, &kept).await?;
    }
    Ok(result)
}

fn parse_exported(text: &str) -> Result<(ExportedSources, u32), IpcError> {
    let mut value: serde_json::Value = serde_json::from_str(text.trim())
        .map_err(|_| IpcError::new("import_invalid", "That isn’t valid JSON."))?;
    let skipped = strip_secret_fields(&mut value);
    let data: ExportedSources = serde_json::from_value(value).map_err(|_| {
        IpcError::new(
            "import_invalid",
            "That isn’t an Enten sources list (need format enten-sources, version 1).",
        )
    })?;
    if data.format != "enten-sources" || data.version != 1 {
        return Err(IpcError::new(
            "import_invalid",
            "That isn’t an Enten sources list (need format enten-sources, version 1).",
        ));
    }
    Ok((data, skipped))
}

fn strip_secret_fields(value: &mut serde_json::Value) -> u32 {
    let mut skipped = 0u32;
    match value {
        serde_json::Value::Object(map) => {
            let keys: Vec<String> = map.keys().cloned().collect();
            for key in keys {
                let lower = key.to_ascii_lowercase();
                if SECRET_KEYS.iter().any(|s| lower.contains(s)) {
                    map.remove(&key);
                    skipped += 1;
                    continue;
                }
                if let Some(child) = map.get_mut(&key) {
                    skipped += strip_secret_fields(child);
                }
            }
        }
        serde_json::Value::Array(items) => {
            for item in items {
                skipped += strip_secret_fields(item);
            }
        }
        _ => {}
    }
    skipped
}

/// A key in the URL becomes `{apikey}`, which the importing app fills from the source's own key setting.
fn feed_url(settings: &serde_json::Value, manifest: Manifest) -> Option<String> {
    if let Some(url) = settings
        .get("url")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
    {
        return Some(redact_url(url, KEY_PLACEHOLDER));
    }
    manifest
        .endpoints
        .rss
        .or(manifest.endpoints.search)
        .filter(|s| !s.is_empty())
        .map(|url| redact_url(&url, KEY_PLACEHOLDER))
}

fn prefs_from_exported(source: &ExportedSource) -> SourcePrefs {
    SourcePrefs {
        pin: source.pinned,
        use_for: source.prefs.use_for.clone(),
        lang: source.prefs.lang.clone(),
        quality: source.prefs.quality.clone(),
        groups: source.prefs.groups.clone(),
        allow_nsfw: false,
        rate_rps: source.prefs.rate,
        trusted_only: source.trusted_only,
        min_seeders: source.min_seeders,
        categories: source.categories.clone(),
        category_choices: Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list(name: &str) -> ExportedSources {
        ExportedSources {
            format: "enten-sources".into(),
            version: 1,
            exported: "2026-12-26".into(),
            repos: vec![ExportedRepo {
                url: "https://repo.example/index.min.json".into(),
                name: name.into(),
                signed: true,
            }],
            sources: Vec::new(),
        }
    }

    #[tokio::test]
    async fn a_saved_list_reads_back_and_replaces_the_old_one() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("enten-sources.JSON");
        save_list(&list("Old"), &path).await.unwrap();
        save_list(&list("Répo"), &path).await.unwrap();
        let (read, skipped) = parse_exported(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!((read.repos[0].name.as_str(), skipped), ("Répo", 0));
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[tokio::test]
    async fn only_a_full_json_path_is_written() {
        let dir = tempfile::tempdir().unwrap();
        for path in [
            dir.path().join("list.exe"),
            dir.path().join("list"),
            "list.json".into(),
        ] {
            let error = save_list(&list("Repo"), &path).await.unwrap_err();
            assert_eq!(error.code, "share_name");
        }
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 0);
    }

    #[tokio::test]
    async fn a_save_that_fails_keeps_what_was_there() {
        let dir = tempfile::tempdir().unwrap();
        // A folder with the file's name: the list is written beside it and then cannot take its place.
        let path = dir.path().join("taken.json");
        std::fs::create_dir(&path).unwrap();
        std::fs::write(path.join("inside"), b"x").unwrap();
        let error = save_list(&list("Repo"), &path).await.unwrap_err();
        assert_eq!(error.code, "disk_io");
        assert!(path.join("inside").exists());
        assert!(!dir.path().join("taken.json.part").exists());
        let missing = dir.path().join("nowhere").join("list.json");
        assert_eq!(
            save_list(&list("Repo"), &missing).await.unwrap_err().code,
            "disk_io"
        );
    }
}
