//! F100 SOCKS5 / HTTP proxy helpers for librqbit + `proxy_test`.

use std::time::Instant;

use serde::Serialize;

use crate::error::IpcError;
use crate::keychain;
use crate::settings::{ProxyKind, ProxySettings};

pub const PROXY_SECRET_REF: &str = "enten:proxy";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyTestResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub latency_ms: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<IpcError>,
}

/// Builds a socks5 / socks5h / http proxy URL for librqbit `ConnectionOptions::proxy_url`.
pub fn peer_proxy_url(settings: &ProxySettings, password: Option<&str>) -> Option<String> {
    if settings.kind != ProxyKind::Socks5 || !settings.peers || settings.host.is_empty() {
        return None;
    }
    let scheme = if settings.remote_dns { "socks5h" } else { "socks5" };
    Some(format_proxy_url(scheme, settings, password))
}

/// URL for HTTP clients (sources, AniList, tracker APIs) when `sources` is on.
pub fn http_proxy_url(settings: &ProxySettings, password: Option<&str>) -> Option<String> {
    if !settings.sources || settings.host.is_empty() {
        return None;
    }
    let scheme = match settings.kind {
        ProxyKind::None => return None,
        ProxyKind::Socks5 => {
            if settings.remote_dns {
                "socks5h"
            } else {
                "socks5"
            }
        }
        ProxyKind::Http => "http",
    };
    Some(format_proxy_url(scheme, settings, password))
}

fn format_proxy_url(scheme: &str, settings: &ProxySettings, password: Option<&str>) -> String {
    let auth = match (&settings.username, password) {
        (Some(user), Some(pass)) if !user.is_empty() => {
            format!(
                "{}:{}@",
                urlencoding_lite(user),
                urlencoding_lite(pass)
            )
        }
        (Some(user), _) if !user.is_empty() => format!("{}@", urlencoding_lite(user)),
        _ => String::new(),
    };
    format!("{scheme}://{auth}{}:{}", settings.host, settings.port)
}

/// Minimal encode for user/pass in a proxy URL (no full percent-encoding crate).
fn urlencoding_lite(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

pub async fn store_password(password: Option<&str>) -> Result<(), IpcError> {
    match password {
        Some(pass) if !pass.is_empty() => keychain::set(PROXY_SECRET_REF, pass).await,
        _ => {
            let _ = keychain::delete(PROXY_SECRET_REF).await;
            Ok(())
        }
    }
}

pub async fn load_password() -> Result<Option<String>, IpcError> {
    keychain::get(PROXY_SECRET_REF).await
}

/// Connects through the proxy (or fails closed). Does not fall back to direct.
pub async fn test(settings: &ProxySettings, password: Option<&str>) -> ProxyTestResult {
    if settings.kind == ProxyKind::None || settings.host.is_empty() {
        return ProxyTestResult {
            ok: false,
            latency_ms: None,
            error: Some(IpcError::new("proxy_failed", "proxy is not configured")),
        };
    }
    let Some(url) = http_proxy_url(settings, password).or_else(|| peer_proxy_url(settings, password))
    else {
        return ProxyTestResult {
            ok: false,
            latency_ms: None,
            error: Some(IpcError::new("proxy_failed", "proxy switches are all off")),
        };
    };
    let started = Instant::now();
    let client = match reqwest::Client::builder()
        .proxy(match reqwest::Proxy::all(&url) {
            Ok(p) => p,
            Err(e) => {
                return ProxyTestResult {
                    ok: false,
                    latency_ms: None,
                    error: Some(IpcError::new("proxy_failed", e.to_string())),
                };
            }
        })
        .timeout(std::time::Duration::from_secs(8))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return ProxyTestResult {
                ok: false,
                latency_ms: None,
                error: Some(IpcError::new("proxy_failed", e.to_string())),
            };
        }
    };
    // Reachability probe through the proxy; any HTTP response means the tunnel works.
    match client.get("https://example.com/").send().await {
        Ok(_) => ProxyTestResult {
            ok: true,
            latency_ms: Some(started.elapsed().as_millis() as u64),
            error: None,
        },
        Err(e) => ProxyTestResult {
            ok: false,
            latency_ms: None,
            error: Some(IpcError::new("proxy_failed", e.to_string())),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn socks5h_url_with_auth() {
        let settings = ProxySettings {
            kind: ProxyKind::Socks5,
            host: "127.0.0.1".into(),
            port: 9050,
            username: Some("u".into()),
            peers: true,
            trackers: true,
            sources: true,
            remote_dns: true,
            fail_closed: true,
        };
        assert_eq!(
            peer_proxy_url(&settings, Some("p")).as_deref(),
            Some("socks5h://u:p@127.0.0.1:9050")
        );
    }

    #[test]
    fn none_kind_yields_no_url() {
        let settings = ProxySettings::default();
        assert!(peer_proxy_url(&settings, None).is_none());
    }
}
