use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use reqwest::Client;
use reqwest::header::{ETAG, IF_MODIFIED_SINCE, IF_NONE_MATCH, LAST_MODIFIED, LOCATION};
use url::Url;

use crate::error::IpcError;

/// Hard cap on a single response body (search/probe/repo index).
const MAX_BODY_BYTES: usize = 16 * 1024 * 1024;
/// Soft cap on cached URL entries; expired rows are dropped first.
const CACHE_MAX_ENTRIES: usize = 256;

#[derive(Clone)]
pub struct SourceHttp {
    /// Swappable so F100 can change the proxy without rebuilding rate/ETag caches.
    client: Arc<Mutex<Client>>,
    next_ok: Arc<Mutex<HashMap<String, Instant>>>,
    cache: Arc<Mutex<HashMap<String, Cached>>>,
    /// Test hook: exact URL → canned response (skips live HTTP).
    #[cfg(test)]
    fixtures: Arc<Mutex<HashMap<String, Fixture>>>,
}

struct Cached {
    body: Vec<u8>,
    expires: Instant,
    etag: Option<String>,
    last_modified: Option<String>,
}

#[cfg(test)]
#[derive(Clone)]
enum Fixture {
    Body {
        bytes: Vec<u8>,
        etag: Option<String>,
        last_modified: Option<String>,
    },
    NotModified,
}

impl SourceHttp {
    pub fn new() -> Result<Self, IpcError> {
        Self::with_proxy_url(None)
    }

    /// Builds a client; when `proxy_url` is set (socks5 / socks5h / http), all source traffic uses it.
    pub fn with_proxy_url(proxy_url: Option<&str>) -> Result<Self, IpcError> {
        Ok(Self {
            client: Arc::new(Mutex::new(build_client(proxy_url)?)),
            next_ok: Arc::new(Mutex::new(HashMap::new())),
            cache: Arc::new(Mutex::new(HashMap::new())),
            #[cfg(test)]
            fixtures: Arc::new(Mutex::new(HashMap::new())),
        })
    }

    /// The current client, proxy included (F100). Cheap: a `Client` is a handle. For callers with their own request shape, like AniList's POST.
    pub fn client(&self) -> Client {
        self.client.lock().clone()
    }

    /// Swaps the HTTP client for a new proxy (F100). Rate limits and ETag cache stay.
    pub fn apply_proxy(&self, proxy_url: Option<&str>) -> Result<(), IpcError> {
        *self.client.lock() = build_client(proxy_url)?;
        Ok(())
    }

    #[cfg(test)]
    pub fn set_fixture(&self, url: &str, body: impl Into<Vec<u8>>) {
        self.fixtures.lock().insert(
            url.to_string(),
            Fixture::Body {
                bytes: body.into(),
                etag: None,
                last_modified: None,
            },
        );
    }

    #[cfg(test)]
    pub fn set_fixture_with_validators(
        &self,
        url: &str,
        body: impl Into<Vec<u8>>,
        etag: Option<&str>,
        last_modified: Option<&str>,
    ) {
        self.fixtures.lock().insert(
            url.to_string(),
            Fixture::Body {
                bytes: body.into(),
                etag: etag.map(str::to_string),
                last_modified: last_modified.map(str::to_string),
            },
        );
    }

    #[cfg(test)]
    pub fn set_fixture_not_modified(&self, url: &str) {
        self.fixtures
            .lock()
            .insert(url.to_string(), Fixture::NotModified);
    }

    pub async fn get(
        &self,
        url: &str,
        hosts: &[String],
        rps: f64,
        timeout_ms: u64,
        cache_sec: u64,
    ) -> Result<Vec<u8>, IpcError> {
        let parsed = Url::parse(url).map_err(|e| IpcError::new("bad_url", e.to_string()))?;
        ensure_allowed(&parsed, hosts)?;

        #[cfg(test)]
        if let Some(fx) = self.fixtures.lock().get(url).cloned() {
            return self.apply_fixture(url, fx, cache_sec);
        }

        let host_key = host_key(&parsed);
        throttle(&self.next_ok, &host_key, rps).await;

        let (etag, last_modified, stale_body) = {
            let cache = self.cache.lock();
            match cache.get(url) {
                Some(hit) if hit.expires > Instant::now() && cache_sec > 0 => {
                    return Ok(hit.body.clone());
                }
                Some(hit) => (
                    hit.etag.clone(),
                    hit.last_modified.clone(),
                    Some(hit.body.clone()),
                ),
                None => (None, None, None),
            }
        };

        let mut current = url.to_string();
        let mut redirects = 0u32;
        let mut attempt = 0u32;
        loop {
            attempt += 1;
            let mut req = self
                .client
                .lock()
                .get(&current)
                .timeout(Duration::from_millis(timeout_ms.max(1)));
            if let Some(ref tag) = etag {
                req = req.header(IF_NONE_MATCH, tag.as_str());
            }
            if let Some(ref lm) = last_modified {
                req = req.header(IF_MODIFIED_SINCE, lm.as_str());
            }

            let resp = req
                .send()
                .await
                .map_err(|e| IpcError::new("network", redact_reqwest(e)))?;
            let status = resp.status();

            if status.is_redirection() {
                redirects += 1;
                if redirects > 5 {
                    return Err(IpcError::new(
                        "network",
                        format!("too many redirects for {}", redact_url(url)),
                    ));
                }
                let loc = resp
                    .headers()
                    .get(LOCATION)
                    .and_then(|v| v.to_str().ok())
                    .ok_or_else(|| {
                        IpcError::new(
                            "network",
                            format!("redirect without Location for {}", redact_url(&current)),
                        )
                    })?;
                let next = Url::parse(loc)
                    .or_else(|_| Url::parse(&current).and_then(|base| base.join(loc)))
                    .map_err(|e| IpcError::new("bad_url", e.to_string()))?;
                ensure_allowed(&next, hosts)?;
                current = next.to_string();
                attempt = 0;
                continue;
            }

            if status.as_u16() == 304 {
                return self.serve_not_modified(url, stale_body, etag, last_modified, cache_sec);
            }
            if status.as_u16() == 429 || status.is_server_error() {
                if attempt >= 3 {
                    return Err(IpcError::new(
                        "network",
                        format!("HTTP {status} after retries for {}", redact_url(url)),
                    ));
                }
                let backoff = Duration::from_millis(200 * u64::from(attempt) * u64::from(attempt));
                tokio::time::sleep(backoff).await;
                continue;
            }
            if !status.is_success() {
                return Err(IpcError::new(
                    "network",
                    format!("HTTP {status} for {}", redact_url(url)),
                ));
            }
            ensure_allowed(resp.url(), hosts)?;
            let new_etag = resp
                .headers()
                .get(ETAG)
                .and_then(|v| v.to_str().ok())
                .map(str::to_string);
            let new_lm = resp
                .headers()
                .get(LAST_MODIFIED)
                .and_then(|v| v.to_str().ok())
                .map(str::to_string);
            if let Some(cl) = resp.content_length()
                && cl > MAX_BODY_BYTES as u64
            {
                return Err(IpcError::new(
                    "network",
                    format!(
                        "response larger than {MAX_BODY_BYTES} bytes for {}",
                        redact_url(url)
                    ),
                ));
            }
            let body = read_body_capped(resp).await?;
            self.store_cache(url, body.clone(), new_etag, new_lm, cache_sec);
            return Ok(body);
        }
    }

    #[cfg(test)]
    fn apply_fixture(&self, url: &str, fx: Fixture, cache_sec: u64) -> Result<Vec<u8>, IpcError> {
        match fx {
            Fixture::Body {
                bytes,
                etag,
                last_modified,
            } => {
                self.store_cache(url, bytes.clone(), etag, last_modified, cache_sec.max(1));
                Ok(bytes)
            }
            Fixture::NotModified => {
                let (body, etag, lm) = {
                    let cache = self.cache.lock();
                    let hit = cache.get(url).ok_or_else(|| {
                        IpcError::new(
                            "network",
                            format!("HTTP 304 with empty cache for {}", redact_url(url)),
                        )
                    })?;
                    (
                        hit.body.clone(),
                        hit.etag.clone(),
                        hit.last_modified.clone(),
                    )
                };
                self.serve_not_modified(url, Some(body), etag, lm, cache_sec.max(1))
            }
        }
    }

    fn serve_not_modified(
        &self,
        url: &str,
        body: Option<Vec<u8>>,
        etag: Option<String>,
        last_modified: Option<String>,
        cache_sec: u64,
    ) -> Result<Vec<u8>, IpcError> {
        let body = body.ok_or_else(|| {
            IpcError::new(
                "network",
                format!("HTTP 304 with empty cache for {}", redact_url(url)),
            )
        })?;
        self.store_cache(url, body.clone(), etag, last_modified, cache_sec.max(1));
        Ok(body)
    }

    fn store_cache(
        &self,
        url: &str,
        body: Vec<u8>,
        etag: Option<String>,
        last_modified: Option<String>,
        cache_sec: u64,
    ) {
        if cache_sec == 0 && etag.is_none() && last_modified.is_none() {
            return;
        }
        let ttl = if cache_sec > 0 { cache_sec } else { 60 };
        let mut cache = self.cache.lock();
        if cache.len() >= CACHE_MAX_ENTRIES {
            let now = Instant::now();
            cache.retain(|_, v| v.expires > now);
            if cache.len() >= CACHE_MAX_ENTRIES {
                // ponytail: drop arbitrary keys when every entry is still fresh; LRU is the upgrade.
                let overflow = cache.len() + 1 - CACHE_MAX_ENTRIES;
                let drop_keys: Vec<String> = cache.keys().take(overflow).cloned().collect();
                for k in drop_keys {
                    cache.remove(&k);
                }
            }
        }
        cache.insert(
            url.to_string(),
            Cached {
                body,
                expires: Instant::now() + Duration::from_secs(ttl),
                etag,
                last_modified,
            },
        );
    }
}

async fn read_body_capped(mut resp: reqwest::Response) -> Result<Vec<u8>, IpcError> {
    let mut body = Vec::new();
    loop {
        let chunk = resp
            .chunk()
            .await
            .map_err(|e| IpcError::new("network", redact_reqwest(e)))?;
        let Some(chunk) = chunk else {
            break;
        };
        if body.len().saturating_add(chunk.len()) > MAX_BODY_BYTES {
            return Err(IpcError::new(
                "network",
                format!("response larger than {MAX_BODY_BYTES} bytes"),
            ));
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

fn build_client(proxy_url: Option<&str>) -> Result<Client, IpcError> {
    // Manual redirects in `get` so every hop is allowlist + scheme checked.
    let mut builder = Client::builder()
        .user_agent("Enten/0.1 (local; +https://enten.app)")
        .redirect(reqwest::redirect::Policy::none());
    if let Some(url) = proxy_url.filter(|u| !u.is_empty()) {
        let proxy =
            reqwest::Proxy::all(url).map_err(|e| IpcError::new("proxy_failed", e.to_string()))?;
        builder = builder.proxy(proxy);
    }
    builder
        .build()
        .map_err(|e| IpcError::new("http", e.to_string()))
}

fn redact_reqwest(err: reqwest::Error) -> String {
    let mut msg = err.to_string();
    if let Some(url) = err.url() {
        let raw = url.as_str();
        msg = msg.replace(raw, &redact_url(raw));
    }
    msg
}

/// Drops query values that carry credentials before an error string leaves this module.
fn redact_url(url: &str) -> String {
    let Ok(mut parsed) = Url::parse(url) else {
        return url.to_string();
    };
    if parsed.query().is_none() {
        return parsed.to_string();
    }
    let pairs: Vec<(String, String)> = parsed
        .query_pairs()
        .map(|(key, value)| {
            let key = key.into_owned();
            let value = if secret_param(&key) {
                "***".to_string()
            } else {
                value.into_owned()
            };
            (key, value)
        })
        .collect();
    parsed.set_query(None);
    {
        let mut query = parsed.query_pairs_mut();
        for (key, value) in &pairs {
            query.append_pair(key, value);
        }
    }
    parsed.to_string()
}

fn secret_param(key: &str) -> bool {
    let key = key.to_ascii_lowercase();
    matches!(
        key.as_str(),
        "apikey" | "api_key" | "token" | "password" | "pass" | "secret" | "key"
    ) || key.contains("apikey")
        || key.contains("token")
        || key.contains("password")
        || key.contains("secret")
}

fn host_key(url: &Url) -> String {
    let host = url.host_str().unwrap_or("").to_string();
    match url.port() {
        Some(p) => format!("{host}:{p}"),
        None => host,
    }
}

pub fn ensure_allowed(url: &Url, hosts: &[String]) -> Result<(), IpcError> {
    if url.scheme() != "http" && url.scheme() != "https" {
        return Err(IpcError::new(
            "network_denied",
            format!("scheme `{}` is not allowed (http/https only)", url.scheme()),
        ));
    }
    let key = host_key(url);
    let host_only = url.host_str().unwrap_or("");
    let ok = hosts.iter().any(|h| host_matches(h, &key, host_only));
    if ok {
        Ok(())
    } else {
        Err(IpcError::new(
            "network_denied",
            format!("host `{key}` is not on the source allowlist"),
        ))
    }
}

fn host_matches(rule: &str, key: &str, host_only: &str) -> bool {
    if rule == key || rule == host_only {
        return true;
    }
    if let Some(rest) = rule.strip_prefix("*.") {
        return host_only == rest
            || host_only
                .strip_suffix(rest)
                .is_some_and(|prefix| prefix.ends_with('.'));
    }
    false
}

async fn throttle(map: &Mutex<HashMap<String, Instant>>, host: &str, rps: f64) {
    let gap = if rps <= 0.0 {
        Duration::from_secs(1)
    } else {
        Duration::from_secs_f64(1.0 / rps)
    };
    let wait_until = {
        let mut g = map.lock();
        let now = Instant::now();
        let start = g.get(host).copied().unwrap_or(now).max(now);
        g.insert(host.to_string(), start + gap);
        start
    };
    let now = Instant::now();
    if wait_until > now {
        tokio::time::sleep(wait_until - now).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn fixture_304_serves_cached_body() {
        let http = SourceHttp::new().unwrap();
        let url = "https://example.com/feed.xml";
        let hosts = vec!["example.com".into()];
        http.set_fixture_with_validators(
            url,
            b"v1",
            Some("\"abc\""),
            Some("Wed, 01 Jan 2025 00:00:00 GMT"),
        );
        let first = http.get(url, &hosts, 10.0, 1000, 1).await.unwrap();
        assert_eq!(first, b"v1");
        http.set_fixture_not_modified(url);
        let second = http.get(url, &hosts, 10.0, 1000, 0).await.unwrap();
        assert_eq!(second, b"v1");
    }

    #[test]
    fn scheme_denied() {
        let url = Url::parse("file:///tmp/x").unwrap();
        let err = ensure_allowed(&url, &["tmp".into()]).unwrap_err();
        assert_eq!(err.code, "network_denied");
    }

    #[test]
    fn private_ip_requires_exact_allowlist_entry() {
        let url = Url::parse("http://192.168.1.20:9696/api").unwrap();
        // Redirect/hop to LAN is denied unless the IP (or host:port) is allowlisted — Torznab LAN stays opt-in.
        assert_eq!(
            ensure_allowed(&url, &["nyaa.si".into()]).unwrap_err().code,
            "network_denied"
        );
        assert!(ensure_allowed(&url, &["192.168.1.20:9696".into()]).is_ok());
    }
}
