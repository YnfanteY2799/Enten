//! Why a check or a search got no answer, sorted so the Sources page can say it in plain words (F83). The stored text
//! stays as it was and is shown whole under the sheet's *Details*.
//!
//! Every message sorted here is written by Enten itself (`http.rs`, `adapters.rs`, the probe and search timeouts), so
//! the sorting reads the stored text: checks stored before the kinds existed get one too, and no column is needed.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FailKind {
    /// No answer within the wait (`seconds`).
    Timeout,
    /// The server answered with an error status (`status`).
    Http,
    /// A Torznab server that did not take the key: missing, wrong or no longer allowed.
    BadKey,
    /// The feed is not valid RSS (or Torznab's XML).
    BadFeed,
    /// The answer is not valid JSON.
    BadJson,
    /// The server's name could not be found.
    NoHost,
    /// The server could not be reached: refused, reset, or sent Enten round in redirects.
    Unreachable,
    /// The secure connection failed (certificate or handshake).
    Tls,
    /// It tried to reach a site outside its list.
    BlockedHost,
    /// The answer was larger than Enten reads.
    TooLarge,
    /// The source's own file has a mistake (a missing endpoint, field or selector).
    BrokenSource,
    /// A WASM extension, before Milestone 17.
    NeedsLater,
    /// Anything else: the plain words say it stopped with an error, *Details* says which.
    Other,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FailReason {
    pub kind: FailKind,
    /// The HTTP status, for `http`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<u16>,
    /// How long it waited, for `timeout`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seconds: Option<u32>,
}

impl FailReason {
    fn of(kind: FailKind) -> Self {
        Self {
            kind,
            status: None,
            seconds: None,
        }
    }
}

/// What kind of failure `message` describes.
pub fn reason(message: &str) -> FailReason {
    let lower = message.to_ascii_lowercase();
    if let Some(seconds) = waited(&lower) {
        return FailReason {
            seconds,
            ..FailReason::of(FailKind::Timeout)
        };
    }
    if let Some(status) = http_status(message) {
        return FailReason {
            status: Some(status),
            ..FailReason::of(FailKind::Http)
        };
    }
    // Torznab's own codes: 100 wrong key, 101 account suspended, 102 not enough rights.
    let kind = if [
        "torznab error 100:",
        "torznab error 101:",
        "torznab error 102:",
    ]
    .iter()
    .any(|refused| lower.starts_with(refused))
    {
        FailKind::BadKey
    } else if lower.contains("not on the source allowlist") || lower.starts_with("scheme `") {
        FailKind::BlockedHost
    } else if lower.starts_with("response larger than") {
        FailKind::TooLarge
    } else if message.starts_with("RSS/XML:") || message.starts_with("caps XML:") {
        FailKind::BadFeed
    } else if message.starts_with("JSON:") {
        FailKind::BadJson
    } else if lower.contains("wasm sources are not supported") {
        FailKind::NeedsLater
    } else if [
        "dns error",
        "no such host",
        "failed to lookup address",
        "name or service not known",
    ]
    .iter()
    .any(|needle| lower.contains(needle))
    {
        FailKind::NoHost
    } else if lower.contains("certificate") || lower.contains("handshake") {
        FailKind::Tls
    } else if [
        "error sending request",
        "connection refused",
        "connection reset",
        "connection closed",
        "too many redirects",
        "redirect without location",
    ]
    .iter()
    .any(|needle| lower.contains(needle))
    {
        FailKind::Unreachable
    } else if lower.starts_with("fields.")
        || lower.contains("endpoint")
        || lower.contains("missing fields")
        || lower.contains("selector required")
        || lower.contains("fields.items")
    {
        FailKind::BrokenSource
    } else {
        FailKind::Other
    };
    FailReason::of(kind)
}

/// `Some(seconds)` when the message is a timeout: "timed out after 8 s", "… after 8000ms", or a bare "timeout"
/// (`None` inside when it does not say how long).
fn waited(lower: &str) -> Option<Option<u32>> {
    if let Some(at) = lower.find("timed out after ") {
        let rest = &lower[at + "timed out after ".len()..];
        let digits: String = rest.chars().take_while(char::is_ascii_digit).collect();
        let n = digits.parse::<u32>().ok();
        let unit = rest[digits.len()..].trim_start();
        let seconds = if unit.starts_with("ms") {
            n.map(|ms| ms.div_ceil(1000))
        } else {
            n
        };
        return Some(seconds);
    }
    (lower == "timeout" || lower.contains("operation timed out")).then_some(None)
}

/// The status of "HTTP 403 Forbidden for …" (`http.rs`), when it is an error (4xx or 5xx).
fn http_status(message: &str) -> Option<u16> {
    let at = message.find("HTTP ")?;
    let digits: String = message[at + 5..].chars().take(3).collect();
    digits
        .parse::<u16>()
        .ok()
        .filter(|status| (400..600).contains(status))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kind(message: &str) -> FailKind {
        reason(message).kind
    }

    #[test]
    fn timeouts_say_how_long_they_waited() {
        assert_eq!(reason("timed out after 8 s").seconds, Some(8));
        assert_eq!(
            reason("source `nyaa` timed out after 8000ms").seconds,
            Some(8)
        );
        assert_eq!(reason("source `x` timed out after 7500ms").seconds, Some(8));
        assert_eq!(kind("timeout"), FailKind::Timeout);
        assert_eq!(reason("timeout").seconds, None);
    }

    #[test]
    fn an_error_status_is_kept_and_a_304_is_not_one() {
        let forbidden = reason("HTTP 403 Forbidden for https://example.org/rss?key=***");
        assert_eq!(
            (forbidden.kind, forbidden.status),
            (FailKind::Http, Some(403))
        );
        assert_eq!(
            reason("HTTP 503 Service Unavailable after retries for https://x/").status,
            Some(503)
        );
        assert_eq!(
            kind("HTTP 304 with empty cache for https://x/"),
            FailKind::Other
        );
    }

    #[test]
    fn enten_s_own_messages_each_find_their_kind() {
        assert_eq!(kind("RSS/XML: unexpected end of file"), FailKind::BadFeed);
        assert_eq!(kind("caps XML: invalid tag"), FailKind::BadFeed);
        assert_eq!(
            kind("JSON: expected value at line 1 column 1"),
            FailKind::BadJson
        );
        assert_eq!(
            kind("host `evil.example` is not on the source allowlist"),
            FailKind::BlockedHost
        );
        assert_eq!(
            kind("scheme `ftp` is not allowed (http/https only)"),
            FailKind::BlockedHost
        );
        assert_eq!(
            kind("response larger than 8388608 bytes for https://x/"),
            FailKind::TooLarge
        );
        assert_eq!(
            kind("WASM sources are not supported yet (Milestone 17)"),
            FailKind::NeedsLater
        );
        assert_eq!(kind("no `search` endpoint"), FailKind::BrokenSource);
        assert_eq!(kind("fields.title needs path"), FailKind::BrokenSource);
        assert_eq!(
            kind("too many redirects for https://x/"),
            FailKind::Unreachable
        );
        assert_eq!(kind("something nobody planned for"), FailKind::Other);
    }

    #[test]
    fn a_network_error_is_told_by_its_cause() {
        let dns = "error sending request for url (https://x/): client error (Connect): dns error: No such host is known. (os error 11001)";
        assert_eq!(kind(dns), FailKind::NoHost);
        let tls = "error sending request for url (https://x/): client error (Connect): invalid peer certificate: Expired";
        assert_eq!(kind(tls), FailKind::Tls);
        let refused = "error sending request for url (https://x/): client error (Connect): tcp connect error: Connection refused (os error 111)";
        assert_eq!(kind(refused), FailKind::Unreachable);
    }

    #[test]
    fn it_reaches_the_page_in_camel_case() {
        let json =
            serde_json::to_value(reason("HTTP 429 Too Many Requests for https://x/")).unwrap();
        assert_eq!(json, serde_json::json!({ "kind": "http", "status": 429 }));
        let json = serde_json::to_value(reason("dns error")).unwrap();
        assert_eq!(json, serde_json::json!({ "kind": "noHost" }));
    }
}
