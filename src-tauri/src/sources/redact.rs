//! What counts as a login in a source's settings and URLs, and how one is taken out of a URL.

/// Setting names that hold a login. Compared in lower case, anywhere in the name.
pub const SECRET_KEYS: &[&str] = &[
    "apikey",
    "api_key",
    "password",
    "cookie",
    "token",
    "secret",
    "authorization",
];

/// Takes logins out of a URL: the `user:pass@` part goes, and the value of a key-like query
/// parameter becomes `mask`. Works on the text, because a feed URL is a template and may hold `{query}`.
pub fn redact_url(url: &str, mask: &str) -> String {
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
                format!("{key}={mask}")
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

/// `apikey`, `passkey`, `rsskey`, `torrent_pass`, `auth`, `token` and the like, also when the name is
/// percent-encoded.
fn is_login_param(key: &str) -> bool {
    let key = url::form_urlencoded::parse(key.as_bytes())
        .next()
        .map_or_else(String::new, |(name, _)| name.to_ascii_lowercase());
    key == "auth"
        || key.ends_with("key")
        || key.ends_with("pass")
        || SECRET_KEYS.iter().any(|secret| key.contains(secret))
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
            assert_eq!(redact_url(url, "{apikey}"), want);
        }
    }

    /// A failing private feed shows its error on the Sources page and in the log.
    #[test]
    fn errors_carry_no_login() {
        for (url, want) in [
            (
                "https://t.example/rss?passkey=s3cret&cat=1",
                "https://t.example/rss?passkey=***&cat=1",
            ),
            (
                "https://t.example/rss?rsskey=s3cret&auth=s3cret",
                "https://t.example/rss?rsskey=***&auth=***",
            ),
            (
                "https://me:pw@t.example/api?api%5Fkey=s3cret&q=a+b",
                "https://t.example/api?api%5Fkey=***&q=a+b",
            ),
        ] {
            assert_eq!(redact_url(url, "***"), want);
        }
    }
}
