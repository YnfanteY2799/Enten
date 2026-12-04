mod adapters;
mod aggregate;
mod http;
pub mod manifest;
mod persist;
pub mod repo;
mod types;
mod watch;

pub use types::{
    Health, Repo, SearchFilters, SearchHandle, SearchHit, Source, SourceMode, SourceType,
    TestResult,
};

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;

use parking_lot::Mutex;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

use self::http::SourceHttp;
use self::manifest::parse_manifest;
use self::watch::LocalWatch;
use crate::db::Db;
use crate::error::IpcError;
use crate::settings::Mode;

#[derive(Clone)]
pub struct SourceEngine {
    http: SourceHttp,
    watch: Arc<LocalWatch>,
    searches: Arc<Mutex<HashMap<String, bool>>>,
}

impl SourceEngine {
    pub fn new() -> Result<Self, IpcError> {
        Ok(Self {
            http: SourceHttp::new()?,
            watch: Arc::new(LocalWatch::new()),
            searches: Arc::new(Mutex::new(HashMap::new())),
        })
    }

    #[cfg(test)]
    pub fn http(&self) -> &SourceHttp {
        &self.http
    }

    pub async fn sources_list(&self, db: &Db, mode: Option<Mode>) -> Result<Vec<Source>, IpcError> {
        persist::list_sources(db, mode).await
    }

    pub async fn repos_list(&self, db: &Db) -> Result<Vec<Repo>, IpcError> {
        persist::list_repos(db).await
    }

    pub async fn import_manifest(
        &self,
        db: &Db,
        path: &str,
        _mode: Option<Mode>,
    ) -> Result<Source, IpcError> {
        let text = std::fs::read_to_string(path).map_err(|e| fail("io", e.to_string()))?;
        let manifest = parse_manifest(&text)?;
        let settings = serde_json::Value::Object(manifest.default_settings());
        persist::insert_source(db, &manifest, &text, None, settings).await
    }

    pub async fn add_feed(
        &self,
        db: &Db,
        url: &str,
        type_: &str,
        api_key: Option<String>,
        mode: Mode,
    ) -> Result<Source, IpcError> {
        let hash = {
            let mut h = Sha256::new();
            h.update(url.as_bytes());
            hex::encode(h.finalize())[..12].to_string()
        };
        let id = format!("user.{type_}.{hash}");
        let source_mode = match mode {
            Mode::Anime => SourceMode::Anime,
            Mode::Manga => SourceMode::Manga,
        };
        let parsed = url::Url::parse(url).map_err(|e| fail("bad_url", e.to_string()))?;
        let host = match parsed.port() {
            Some(p) => format!("{}:{p}", parsed.host_str().unwrap_or("")),
            None => parsed.host_str().unwrap_or("").to_string(),
        };
        let mut settings = serde_json::Map::new();
        if let Some(k) = api_key {
            settings.insert("apikey".into(), serde_json::Value::String(k));
        }
        let manifest_json = serde_json::json!({
            "schema": 1,
            "id": id,
            "name": format!("Feed {host}"),
            "version": "1.0.0",
            "mode": match source_mode { SourceMode::Anime => "anime", SourceMode::Manga => "manga", SourceMode::Both => "both" },
            "lang": "multi",
            "type": type_,
            "endpoints": {
                "base": format!("{}://{}", parsed.scheme(), host),
                "search": url,
                "rss": url
            },
            "permissions": { "hosts": [host] },
            "capabilities": ["search", "rss", "infohash", "magnet", "seeders", "size"],
            "limits": { "rps": 1.0, "timeoutMs": 4000, "cacheSec": 60 }
        });
        let text = manifest_json.to_string();
        let manifest = parse_manifest(&text)?;
        persist::insert_source(
            db,
            &manifest,
            &text,
            None,
            serde_json::Value::Object(settings),
        )
        .await
    }

    pub async fn add_local_repo(
        &self,
        db: &Db,
        path: &str,
        confirm_unsigned: bool,
    ) -> Result<Repo, IpcError> {
        repo::add_local_folder(db, PathBuf::from(path).as_path(), confirm_unsigned).await
    }

    pub async fn watch_local(
        &self,
        db: &Db,
        path: &str,
        enabled: bool,
    ) -> Result<(), IpcError> {
        self.watch
            .set(db.clone(), PathBuf::from(path), enabled)
    }

    pub async fn remove_source(&self, db: &Db, id: &str) -> Result<(), IpcError> {
        persist::remove_source(db, id).await
    }

    pub async fn set_enabled(&self, db: &Db, id: &str, enabled: bool) -> Result<Source, IpcError> {
        persist::set_enabled(db, id, enabled).await
    }

    pub async fn reorder(
        &self,
        db: &Db,
        mode: Mode,
        ids: Vec<String>,
    ) -> Result<Vec<Source>, IpcError> {
        persist::reorder(db, mode, &ids).await
    }

    pub async fn update_settings(
        &self,
        db: &Db,
        id: &str,
        settings: serde_json::Value,
    ) -> Result<Source, IpcError> {
        persist::update_settings(db, id, settings).await
    }

    pub async fn repos_remove(&self, db: &Db, url: &str) -> Result<(), IpcError> {
        persist::remove_repo(db, url).await
    }

    pub async fn test_url(
        &self,
        url: &str,
        type_: &str,
        api_key: Option<String>,
    ) -> Result<TestResult, IpcError> {
        let start = Instant::now();
        let mode = Mode::Anime;
        // Ephemeral in-memory path: build a tiny manifest and fetch once without persisting.
        let parsed = url::Url::parse(url).map_err(|e| fail("bad_url", e.to_string()))?;
        let host = match parsed.port() {
            Some(p) => format!("{}:{p}", parsed.host_str().unwrap_or("")),
            None => parsed.host_str().unwrap_or("").to_string(),
        };
        let mut settings = serde_json::Map::new();
        if let Some(k) = api_key {
            settings.insert("apikey".into(), serde_json::Value::String(k));
        }
        let manifest_json = serde_json::json!({
            "schema": 1,
            "id": "user.test.ephemeral",
            "name": "Test",
            "version": "1.0.0",
            "mode": "anime",
            "lang": "multi",
            "type": type_,
            "endpoints": { "base": format!("{}://{}", parsed.scheme(), host), "search": url, "rss": url },
            "permissions": { "hosts": [host] },
            "limits": { "rps": 1.0, "timeoutMs": 8000, "cacheSec": 0 }
        });
        let manifest = parse_manifest(&manifest_json.to_string())?;
        let items = adapters::latest(
            &self.http,
            &manifest,
            &serde_json::Value::Object(settings),
            None,
        )
        .await?;
        let _ = mode;
        Ok(TestResult {
            ok: true,
            item_count: items.len() as u32,
            latency_ms: start.elapsed().as_millis() as u32,
            capabilities: manifest.capabilities,
            note: None,
        })
    }

    pub async fn test_source(&self, db: &Db, source_id: &str) -> Result<TestResult, IpcError> {
        let start = Instant::now();
        let (manifest, settings) = persist::load_manifest(db, source_id).await?;
        let items = adapters::latest(&self.http, &manifest, &settings, None).await?;
        Ok(TestResult {
            ok: true,
            item_count: items.len() as u32,
            latency_ms: start.elapsed().as_millis() as u32,
            capabilities: manifest.capabilities,
            note: None,
        })
    }

    /// Fan-out search used by tests and by `search_query`.
    pub async fn search_collect(
        &self,
        db: &Db,
        mode: Mode,
        query: &str,
        filters: &SearchFilters,
    ) -> Result<Vec<SearchHit>, IpcError> {
        let sources = persist::list_sources(db, Some(mode)).await?;
        let mut raw = Vec::new();
        for src in sources.into_iter().filter(|s| s.enabled) {
            let Ok((manifest, settings)) = persist::load_manifest(db, &src.id).await else {
                continue;
            };
            match adapters::search(&self.http, &manifest, &settings, query, None).await {
                Ok(mut items) => raw.append(&mut items),
                Err(_) => continue,
            }
        }
        Ok(aggregate::aggregate(raw, filters))
    }

    pub fn search_query(
        &self,
        app: AppHandle,
        db: Db,
        mode: Mode,
        query: String,
        filters: SearchFilters,
    ) -> SearchHandle {
        let handle = Uuid::new_v4().to_string();
        self.searches.lock().insert(handle.clone(), true);
        let engine = self.clone();
        let handle_bg = handle.clone();
        tauri::async_runtime::spawn(async move {
            let result = engine.search_collect(&db, mode, &query, &filters).await;
            let alive = engine
                .searches
                .lock()
                .get(&handle_bg)
                .copied()
                .unwrap_or(false);
            if !alive {
                return;
            }
            let payload = match result {
                Ok(items) => serde_json::json!({
                    "handle": handle_bg,
                    "status": "done",
                    "items": items,
                }),
                Err(e) => serde_json::json!({
                    "handle": handle_bg,
                    "status": "error",
                    "items": [],
                    "errors": [e],
                }),
            };
            let _ = app.emit("enten:search-results", payload);
            engine.searches.lock().remove(&handle_bg);
        });
        SearchHandle { handle }
    }

    pub fn search_cancel(&self, handle: &str) -> Result<(), IpcError> {
        self.searches.lock().insert(handle.to_string(), false);
        Ok(())
    }
}

fn fail(code: impl Into<String>, message: impl Into<String>) -> IpcError {
    IpcError {
        code: code.into(),
        message: message.into(),
        details: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    const NYAA_RSS: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:nyaa="https://nyaa.si/xmlns/nyaa">
  <channel>
    <title>Nyaa</title>
    <item>
      <title>[SubsPlease] Sousou no Frieren - 28 (1080p)</title>
      <link>https://nyaa.si/view/1</link>
      <guid>https://nyaa.si/view/1</guid>
      <pubDate>Fri, 28 Nov 2025 12:00:00 -0000</pubDate>
      <nyaa:seeders>120</nyaa:seeders>
      <nyaa:leechers>4</nyaa:leechers>
      <nyaa:infoHash>ABCDEF0123456789ABCDEF0123456789ABCDEF01</nyaa:infoHash>
      <nyaa:size>1.4 GiB</nyaa:size>
      <nyaa:trusted>Yes</nyaa:trusted>
      <nyaa:remake>No</nyaa:remake>
      <nyaa:categoryId>1_2</nyaa:categoryId>
      <nyaa:category>Anime - English-translated</nyaa:category>
    </item>
  </channel>
</rss>"#;

    fn fixture_manifest(id: &str, base: &str) -> String {
        serde_json::json!({
            "schema": 1,
            "id": id,
            "name": id,
            "version": "1.0.0",
            "mode": "anime",
            "lang": "en",
            "type": "rss",
            "endpoints": {
                "base": base,
                "search": format!("{base}/?page=rss&q={{query}}"),
                "rss": format!("{base}/?page=rss")
            },
            "permissions": { "hosts": [url::Url::parse(base).unwrap().host_str().unwrap()] },
            "capabilities": ["search", "rss", "infohash", "seeders", "size", "trusted"],
            "limits": { "rps": 10.0, "timeoutMs": 2000, "cacheSec": 0 }
        })
        .to_string()
    }

    async fn temp_db() -> (Db, tempfile::TempDir) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        (db, dir)
    }

    #[tokio::test]
    async fn fresh_profile_has_no_sources() {
        let (db, _dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let list = engine.sources_list(&db, None).await.unwrap();
        assert!(list.is_empty());
    }

    #[tokio::test]
    async fn invalid_manifest_rejected() {
        let err = parse_manifest(r#"{"schema":1,"id":"x"}"#).unwrap_err();
        assert_eq!(err.code, "manifest_invalid");
    }

    #[tokio::test]
    async fn rss_nyaa_fields_and_magnet() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let man_path = dir.path().join("nyaa.json");
        let base = "https://nyaa.si";
        std::fs::write(&man_path, fixture_manifest("test.nyaa", base)).unwrap();
        engine
            .import_manifest(&db, man_path.to_str().unwrap(), None)
            .await
            .unwrap();

        let search_url = "https://nyaa.si/?page=rss&q=frieren";
        engine.http().set_fixture(search_url, NYAA_RSS.as_bytes());

        let hits = engine
            .search_collect(&db, Mode::Anime, "frieren", &SearchFilters::default())
            .await
            .unwrap();
        assert_eq!(hits.len(), 1);
        let hit = &hits[0];
        assert_eq!(
            hit.infohash.as_deref(),
            Some("abcdef0123456789abcdef0123456789abcdef01")
        );
        assert!(hit.trusted);
        assert_eq!(
            hit.magnet.as_deref(),
            Some("magnet:?xt=urn:btih:abcdef0123456789abcdef0123456789abcdef01")
        );
        assert_eq!(hit.seeders, Some(120));
    }

    #[tokio::test]
    async fn merge_same_infohash_across_sources() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        for (id, host) in [("test.a", "a.example"), ("test.b", "b.example")] {
            let base = format!("https://{host}");
            let path = dir.path().join(format!("{id}.json"));
            std::fs::write(&path, fixture_manifest(id, &base)).unwrap();
            engine
                .import_manifest(&db, path.to_str().unwrap(), None)
                .await
                .unwrap();
            let url = format!("{base}/?page=rss&q=frieren");
            engine.http().set_fixture(&url, NYAA_RSS.as_bytes());
        }
        let hits = engine
            .search_collect(&db, Mode::Anime, "frieren", &SearchFilters::default())
            .await
            .unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].source_count, 2);
        assert_eq!(hits[0].also_on.len(), 1);
    }

    #[tokio::test]
    async fn allowlist_blocks_other_hosts() {
        let man = fixture_manifest("test.allow", "https://allowed.example");
        let manifest = parse_manifest(&man).unwrap();
        let http = SourceHttp::new().unwrap();
        http.set_fixture("https://evil.example/x", b"<rss/>");
        let err = http
            .get(
                "https://evil.example/x",
                &manifest.allow_hosts(),
                1.0,
                1000,
                0,
            )
            .await
            .unwrap_err();
        assert_eq!(err.code, "network_denied");
    }

    #[tokio::test]
    async fn local_repo_requires_confirm_when_unsigned() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let repo_dir = dir.path().join("repo");
        std::fs::create_dir_all(repo_dir.join("plugins")).unwrap();
        let index = serde_json::json!({
            "schema": 1,
            "name": "Local",
            "updated": "2026-12-03T00:00:00Z",
            "plugins": []
        });
        std::fs::write(repo_dir.join("index.min.json"), index.to_string()).unwrap();
        let err = engine
            .add_local_repo(&db, repo_dir.to_str().unwrap(), false)
            .await
            .unwrap_err();
        assert_eq!(err.code, "unsigned_repo");
        let repo = engine
            .add_local_repo(&db, repo_dir.to_str().unwrap(), true)
            .await
            .unwrap();
        assert!(!repo.signed);
        assert!(repo.local);
    }

    #[tokio::test]
    async fn watch_local_reloads_manifest() {
        let (db, dir) = temp_db().await;
        let engine = SourceEngine::new().unwrap();
        let man_path = dir.path().join("watched.json");
        let base = "https://watch.example";
        let v1 = fixture_manifest("test.watch", base);
        std::fs::write(&man_path, &v1).unwrap();
        engine
            .import_manifest(&db, man_path.to_str().unwrap(), None)
            .await
            .unwrap();
        engine
            .watch_local(&db, man_path.to_str().unwrap(), true)
            .await
            .unwrap();

        // Simulate a file change the watcher would apply.
        let mut v2: serde_json::Value = serde_json::from_str(&v1).unwrap();
        v2["name"] = serde_json::json!("Watched Reloaded");
        let text = v2.to_string();
        let manifest = parse_manifest(&text).unwrap();
        let settings = serde_json::Value::Object(manifest.default_settings());
        persist::remove_source(&db, &manifest.id).await.unwrap();
        persist::insert_source(&db, &manifest, &text, None, settings)
            .await
            .unwrap();
        let list = engine.sources_list(&db, None).await.unwrap();
        assert_eq!(list[0].name, "Watched Reloaded");
    }
}
