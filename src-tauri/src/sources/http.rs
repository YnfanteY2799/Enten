use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use reqwest::Client;
use reqwest::header::{ETAG, IF_MODIFIED_SINCE, IF_NONE_MATCH, LAST_MODIFIED};
use url::Url;

use crate::error::IpcError;

#[derive(Clone)]
pub struct SourceHttp {
    client: Client,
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
        let client = Client::builder()
            .user_agent("Enten/0.1 (local; +https://enten.app)")
            .redirect(reqwest::redirect::Policy::custom(|attempt| {
                if attempt.previous().len() >= 5 {
                    attempt.stop()
                } else {
                    attempt.follow()
                }
            }))
            .build()
            .map_err(|e| fail("http", e.to_string()))?;
        Ok(Self {
            client,
            next_ok: Arc::new(Mutex::new(HashMap::new())),
            cache: Arc::new(Mutex::new(HashMap::new())),
            #[cfg(test)]
            fixtures: Arc::new(Mutex::new(HashMap::new())),
        })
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
        let parsed = Url::parse(url).map_err(|e| fail("bad_url", e.to_string()))?;
        ensure_allowed(&parsed, hosts)?;

        #[cfg(test)]
        if let Some(fx) = self.fixtures.lock().get(url).cloned() {
            return self.apply_fixture(url, fx, cache_sec);
        }

        let host_key = host_key(&parsed);
        throttle(&self.next_ok, &host_key, rps).await;

        let (fresh_hit, etag, last_modified, stale_body) = {
            let cache = self.cache.lock();
            match cache.get(url) {
                Some(hit) if hit.expires > Instant::now() && cache_sec > 0 => {
                    return Ok(hit.body.clone());
                }
                Some(hit) => (
                    false,
                    hit.etag.clone(),
                    hit.last_modified.clone(),
                    Some(hit.body.clone()),
                ),
                None => (false, None, None, None),
            }
        };
        let _ = fresh_hit;

        let mut attempt = 0u32;
        loop {
            attempt += 1;
            let mut req = self
                .client
                .get(url)
                .timeout(Duration::from_millis(timeout_ms.max(1)));
            if let Some(ref tag) = etag {
                req = req.header(IF_NONE_MATCH, tag.as_str());
            }
            if let Some(ref lm) = last_modified {
                req = req.header(IF_MODIFIED_SINCE, lm.as_str());
            }

            let resp = req.send().await.map_err(|e| fail("network", e.to_string()))?;
            let status = resp.status();
            if status.as_u16() == 304 {
                return self.serve_not_modified(url, stale_body, etag, last_modified, cache_sec);
            }
            if status.as_u16() == 429 || status.is_server_error() {
                if attempt >= 3 {
                    return Err(fail(
                        "network",
                        format!("HTTP {status} after retries for {url}"),
                    ));
                }
                let backoff = Duration::from_millis(200 * u64::from(attempt) * u64::from(attempt));
                tokio::time::sleep(backoff).await;
                continue;
            }
            if !status.is_success() {
                return Err(fail("network", format!("HTTP {status} for {url}")));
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
            let body = resp
                .bytes()
                .await
                .map_err(|e| fail("network", e.to_string()))?
                .to_vec();
            self.store_cache(url, body.clone(), new_etag, new_lm, cache_sec);
            return Ok(body);
        }
    }

    #[cfg(test)]
    fn apply_fixture(
        &self,
        url: &str,
        fx: Fixture,
        cache_sec: u64,
    ) -> Result<Vec<u8>, IpcError> {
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
                        fail("network", format!("HTTP 304 with empty cache for {url}"))
                    })?;
                    (hit.body.clone(), hit.etag.clone(), hit.last_modified.clone())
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
        let body = body.ok_or_else(|| fail("network", format!("HTTP 304 with empty cache for {url}")))?;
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
        self.cache.lock().insert(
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

fn host_key(url: &Url) -> String {
    let host = url.host_str().unwrap_or("").to_string();
    match url.port() {
        Some(p) => format!("{host}:{p}"),
        None => host,
    }
}

pub fn ensure_allowed(url: &Url, hosts: &[String]) -> Result<(), IpcError> {
    let key = host_key(url);
    let host_only = url.host_str().unwrap_or("").to_string();
    let ok = hosts.iter().any(|h| host_matches(h, &key, &host_only));
    if ok {
        Ok(())
    } else {
        Err(fail(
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
        return host_only == rest || host_only.ends_with(&format!(".{rest}"));
    }
    false
}

async fn throttle(map: &Mutex<HashMap<String, Instant>>, host: &str, rps: f64) {
    let gap = if rps <= 0.0 {
        Duration::from_secs(1)
    } else {
        Duration::from_secs_f64(1.0 / rps)
    };
    let wait = {
        let mut g = map.lock();
        let now = Instant::now();
        let next = g.get(host).copied().unwrap_or(now);
        if next > now {
            let w = next - now;
            g.insert(host.to_string(), next + gap);
            Some(w)
        } else {
            g.insert(host.to_string(), now + gap);
            None
        }
    };
    if let Some(w) = wait {
        tokio::time::sleep(w).await;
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

    #[tokio::test]
    async fn fixture_304_serves_cached_body() {
        let http = SourceHttp::new().unwrap();
        let url = "https://example.com/feed.xml";
        let hosts = vec!["example.com".into()];
        http.set_fixture_with_validators(url, b"v1", Some("\"abc\""), Some("Wed, 01 Jan 2025 00:00:00 GMT"));
        let first = http.get(url, &hosts, 10.0, 1000, 1).await.unwrap();
        assert_eq!(first, b"v1");
        // Expire soft TTL by using cache_sec=0 on next call but keep validators via NotModified fixture.
        http.set_fixture_not_modified(url);
        // Force cache entry stale: overwrite expires by storing with tiny ttl then sleeping — or just
        // call apply_fixture NotModified path which reads body from cache regardless of expiry.
        let second = http.get(url, &hosts, 10.0, 1000, 0).await.unwrap();
        assert_eq!(second, b"v1");
    }
}
