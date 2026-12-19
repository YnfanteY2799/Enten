//! F88 share list: export / import-read / import-apply (no secrets).

use std::collections::HashSet;

use chrono::Utc;

use super::persist;
use super::types::{
    ExportedPrefs, ExportedRepo, ExportedSource, ExportedSources, ImportApplyResult, ImportRead,
    ImportRepoRow, ImportSourceRow, SourceMode, SourcePrefs, SourceType,
};
use crate::db::Db;
use crate::error::IpcError;
use crate::settings::Mode;

const SECRET_KEYS: &[&str] = &[
    "apikey",
    "apiKey",
    "api_key",
    "password",
    "cookie",
    "cookies",
    "token",
    "secret",
    "authorization",
];

pub async fn export_list(db: &Db) -> Result<ExportedSources, IpcError> {
    let repos = persist::list_repos(db).await?;
    let sources = persist::list_sources(db, None).await?;
    let mut out_sources = Vec::with_capacity(sources.len());
    for source in sources {
        let prefs = persist::get_prefs(db, &source.id).await.unwrap_or_default();
        let url = feed_url_for_source(db, &source.id, &source.settings).await;
        let lang = persist::load_manifest(db, &source.id)
            .await
            .ok()
            .map(|(m, _)| m.lang)
            .unwrap_or_else(|| "any".into());
        out_sources.push(ExportedSource {
            id: source.id,
            name: source.name,
            mode: mode_str(source.mode).into(),
            type_: type_str(source.type_).into(),
            lang,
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
            categories: Vec::new(),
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
                let mode = parse_mode(&source.mode);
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
        let _ = persist::set_enabled(db, &id, source.enabled).await;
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

async fn feed_url_for_source(db: &Db, id: &str, settings: &serde_json::Value) -> Option<String> {
    if let Some(url) = settings
        .get("url")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
    {
        return Some(redact_url(url));
    }
    let (manifest, _) = persist::load_manifest(db, id).await.ok()?;
    manifest
        .endpoints
        .rss
        .or(manifest.endpoints.search)
        .filter(|s| !s.is_empty())
        .map(|url| redact_url(&url))
}

/// Takes logins out of a feed URL: the `user:pass@` part and key-like query values. The value
/// becomes `{apikey}`, which the importing app fills from the source's own key setting.
/// Works on the text, because a feed URL is a template and may hold `{query}`.
fn redact_url(url: &str) -> String {
    let (scheme, rest) = url.split_once("://").unwrap_or(("", url));
    let host_end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let rest = match rest[..host_end].rfind('@') {
        Some(at) => &rest[at + 1..],
        None => rest,
    };
    let mut out = if scheme.is_empty() {
        String::new()
    } else {
        format!("{scheme}://")
    };
    let Some((path, query)) = rest.split_once('?') else {
        out.push_str(rest);
        return out;
    };
    let (query, fragment) = match query.split_once('#') {
        Some((query, fragment)) => (query, Some(fragment)),
        None => (query, None),
    };
    let query: Vec<String> = query
        .split('&')
        .map(|pair| match pair.split_once('=') {
            Some((key, value)) if !value.is_empty() && is_login_param(key) => {
                format!("{key}={{apikey}}")
            }
            _ => pair.to_string(),
        })
        .collect();
    out.push_str(path);
    out.push('?');
    out.push_str(&query.join("&"));
    if let Some(fragment) = fragment {
        out.push('#');
        out.push_str(fragment);
    }
    out
}

/// `apikey`, `passkey`, `rsskey`, `torrent_pass`, `auth`, `token` and the like.
fn is_login_param(key: &str) -> bool {
    let key = key.to_ascii_lowercase();
    key == "auth"
        || key.ends_with("key")
        || key.ends_with("pass")
        || SECRET_KEYS
            .iter()
            .any(|secret| key.contains(&secret.to_ascii_lowercase()))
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
    }
}

fn mode_str(mode: SourceMode) -> &'static str {
    match mode {
        SourceMode::Anime => "anime",
        SourceMode::Manga => "manga",
        SourceMode::Both => "both",
    }
}

fn type_str(type_: SourceType) -> &'static str {
    match type_ {
        SourceType::Rss => "rss",
        SourceType::Torznab => "torznab",
        SourceType::Json => "json",
        SourceType::Html => "html",
        SourceType::Wasm => "wasm",
    }
}

fn parse_mode(mode: &str) -> Mode {
    match mode {
        "manga" => Mode::Manga,
        _ => Mode::Anime,
    }
}

#[cfg(test)]
mod tests {
    use super::redact_url;

    #[test]
    fn exported_urls_carry_no_login() {
        for (url, want) in [
            (
                "https://t.example/api?t=search&apikey=s3cret&q={query}",
                "https://t.example/api?t=search&apikey={apikey}&q={query}",
            ),
            (
                "https://me:pw@t.example/rss?torrent_pass=x#top",
                "https://t.example/rss?torrent_pass={apikey}#top",
            ),
            (
                "https://t.example/api?apikey={apikey}&keywords=a@b",
                "https://t.example/api?apikey={apikey}&keywords=a@b",
            ),
            ("https://t.example/a@b/rss", "https://t.example/a@b/rss"),
        ] {
            assert_eq!(redact_url(url), want);
        }
    }
}
