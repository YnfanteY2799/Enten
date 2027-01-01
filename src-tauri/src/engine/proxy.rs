//! F100 SOCKS5 / HTTP proxy helpers for librqbit + `proxy_test`.

use std::time::{Duration, Instant};

use serde::Serialize;

use crate::error::IpcError;
use crate::keychain;
use crate::settings::{ProxyKind, ProxySettings};
use crate::sources::Bind;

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
    let scheme = if settings.remote_dns {
        "socks5h"
    } else {
        "socks5"
    };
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
            format!("{}:{}@", urlencoding_lite(user), urlencoding_lite(pass))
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

/// The page that the test asks for through the proxy.
const PROBE: &str = "https://example.com/";

/// Connects through the proxy (or fails closed). Does not fall back to direct. `bind` is the adapter that downloads
/// are bound to (F93): the way to the proxy goes through it too, and the test is refused while it is down.
pub async fn test(settings: &ProxySettings, password: Option<&str>, bind: Bind) -> ProxyTestResult {
    if settings.kind == ProxyKind::None || settings.host.is_empty() {
        return ProxyTestResult {
            ok: false,
            latency_ms: None,
            error: Some(IpcError::new("proxy_failed", "proxy is not configured")),
        };
    }
    let Some(url) =
        http_proxy_url(settings, password).or_else(|| peer_proxy_url(settings, password))
    else {
        return ProxyTestResult {
            ok: false,
            latency_ms: None,
            error: Some(IpcError::new("proxy_failed", "proxy switches are all off")),
        };
    };
    let started = Instant::now();
    let failed = |e: &dyn std::fmt::Display| IpcError::new("proxy_failed", e.to_string());
    let client = url::Url::parse(PROBE)
        .map_err(|e| failed(&e))
        .and_then(|probe| bind.builder_for(Some(&url), &probe))
        .and_then(|builder| {
            let builder = builder.timeout(Duration::from_secs(8));
            builder.build().map_err(|e| failed(&e))
        });
    let client = match client {
        Ok(c) => c,
        Err(error) => {
            return ProxyTestResult {
                ok: false,
                latency_ms: None,
                error: Some(error),
            };
        }
    };
    // Reachability probe through the proxy; any HTTP response means the tunnel works.
    match client.get(PROBE).send().await {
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

    #[tokio::test]
    async fn the_test_goes_through_the_adapter_or_not_at_all() {
        use tokio::io::AsyncReadExt;

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let settings = ProxySettings {
            kind: ProxyKind::Http,
            host: "127.0.0.1".into(),
            port: listener.local_addr().unwrap().port(),
            ..Default::default()
        };
        // Down: refused before the proxy is asked, also one on this computer.
        let refused = test(&settings, None, Bind::Down).await;
        assert_eq!(refused.error.unwrap().code, "vpn_down");
        let nobody = tokio::time::timeout(Duration::from_millis(50), listener.accept());
        assert!(nobody.await.is_err());

        // A proxy on this computer is reached without the adapter. No adapter has this address: bound to it,
        // nothing would arrive.
        let adapter = Bind::To("192.0.2.7".parse().unwrap(), None);
        let proxy = async {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut asked = vec![0; 256];
            let read = socket.read(&mut asked).await.unwrap();
            String::from_utf8_lossy(&asked[..read]).into_owned()
        };
        let (asked, answer) = tokio::join!(proxy, test(&settings, None, adapter));
        assert!(asked.starts_with("CONNECT example.com:443"), "{asked}");
        // This proxy hangs up, and the test says so.
        assert_eq!(answer.error.unwrap().code, "proxy_failed");
    }

    #[test]
    fn none_kind_yields_no_url() {
        let settings = ProxySettings::default();
        assert!(peer_proxy_url(&settings, None).is_none());
    }
}
