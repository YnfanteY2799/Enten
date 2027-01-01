//! Get from a source's `.torrent` link. The file carries the trackers and the file list, so the
//! inspect and the add need no peers. A bare `magnet:?xt=urn:btih:…` (what Nyaa's RSS gives) has
//! neither and waits on DHT for both.
//!
//! The file is kept under `<app data>/fetched/` for a while, keyed by the URL, so inspect and add
//! fetch it once between them.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use sha2::{Digest, Sha256};

use super::http::SourceHttp;
use crate::error::IpcError;

/// Real torrent files are a few hundred KB; a season batch with thousands of pieces stays far below.
const MAX_BYTES: usize = 8 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(20);
/// Long enough for a Safety confirm between inspect and add.
const KEEP_FOR: Duration = Duration::from_secs(30 * 60);
/// Older files are swept on the next fetch.
const SWEEP_AFTER: Duration = Duration::from_secs(24 * 60 * 60);

fn fetch_err(message: impl Into<String>) -> IpcError {
    IpcError::new("torrent_url", message.into())
}

/// Where a URL's file is kept.
pub fn path_for(dir: &Path, url: &str) -> PathBuf {
    let digest = hex::encode(Sha256::digest(url.as_bytes()));
    dir.join(format!("{}.torrent", &digest[..32]))
}

/// A bencoded dictionary with an `info` key: enough to turn away an HTML error page.
fn looks_like_torrent(bytes: &[u8]) -> bool {
    bytes.first() == Some(&b'd') && bytes.windows(6).any(|w| w == b"4:info")
}

fn age(path: &Path) -> Option<Duration> {
    let modified = std::fs::metadata(path).ok()?.modified().ok()?;
    SystemTime::now().duration_since(modified).ok()
}

fn sweep(dir: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if age(&path).is_some_and(|a| a > SWEEP_AFTER) {
            let _ = std::fs::remove_file(path);
        }
    }
}

/// Downloads `url` into `dir` and returns the file's path. A file fetched in the last
/// [`KEEP_FOR`] is returned as it is.
///
/// Errors use the code `torrent_url`, so the page can fall back to the magnet. A link of a source that leads into the
/// network of this computer is one of them ([`SourceHttp::check_link`]).
pub async fn fetch(http: &SourceHttp, dir: &Path, url: &str) -> Result<PathBuf, IpcError> {
    let parsed = url::Url::parse(url.trim())
        .map_err(|_| IpcError::new("invalid_args", "torrentUrl is not a URL"))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(IpcError::new(
            "invalid_args",
            "torrentUrl must be an http or https link",
        ));
    }
    let path = path_for(dir, url.trim());
    let kept = age(&path).is_some_and(|a| a < KEEP_FOR);
    if !kept {
        // Before anything is asked, a name server too. The magnet is tried then, and the VPN guard holds that like
        // every download.
        http.may_leave(&parsed)
            .map_err(|e| IpcError::new("torrent_url", e.message))?;
    }
    http.check_link(url.trim(), &parsed).await?;
    if kept {
        return Ok(path);
    }

    let mut response = http
        .client_for(&parsed)
        .get(parsed)
        .timeout(TIMEOUT)
        .send()
        .await
        .map_err(|e| fetch_err(e.to_string()))?;
    let status = response.status();
    if !status.is_success() {
        return Err(fetch_err(format!("the source answered {status}")));
    }
    if response
        .content_length()
        .is_some_and(|n| n > MAX_BYTES as u64)
    {
        return Err(fetch_err("the torrent file is too large"));
    }
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| fetch_err(e.to_string()))?
    {
        body.extend_from_slice(&chunk);
        if body.len() > MAX_BYTES {
            return Err(fetch_err("the torrent file is too large"));
        }
    }
    if !looks_like_torrent(&body) {
        return Err(fetch_err("the link did not return a torrent file"));
    }

    tokio::fs::create_dir_all(dir)
        .await
        .map_err(|e| fetch_err(e.to_string()))?;
    sweep(dir);
    // Written whole before the rename, so a reader never sees half a file.
    let partial = path.with_extension("part");
    tokio::fs::write(&partial, &body)
        .await
        .map_err(|e| fetch_err(e.to_string()))?;
    tokio::fs::rename(&partial, &path)
        .await
        .map_err(|e| fetch_err(e.to_string()))?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tells_a_torrent_from_a_page() {
        assert!(looks_like_torrent(b"d8:announce3:url4:infod4:name1:aee"));
        assert!(!looks_like_torrent(b"<!DOCTYPE html><html>"));
        assert!(!looks_like_torrent(b"d8:announce3:urle"));
    }

    #[test]
    fn one_file_per_url() {
        let dir = Path::new("x");
        assert_eq!(
            path_for(dir, "https://nyaa.si/download/1.torrent"),
            path_for(dir, "https://nyaa.si/download/1.torrent")
        );
        assert_ne!(
            path_for(dir, "https://nyaa.si/download/1.torrent"),
            path_for(dir, "https://nyaa.si/download/2.torrent")
        );
    }

    #[tokio::test]
    async fn refuses_other_schemes() {
        let dir = tempfile::tempdir().unwrap();
        let err = fetch(
            &SourceHttp::new().unwrap(),
            dir.path(),
            "file:///etc/passwd",
        )
        .await
        .unwrap_err();
        assert_eq!(err.code, "invalid_args");
    }

    #[tokio::test]
    async fn keeps_a_fresh_file() {
        let dir = tempfile::tempdir().unwrap();
        let url = "https://example.invalid/a.torrent";
        std::fs::write(path_for(dir.path(), url), b"d4:infod4:name1:aee").unwrap();
        // example.invalid never resolves, so only the kept file can answer.
        let path = fetch(&SourceHttp::new().unwrap(), dir.path(), url)
            .await
            .unwrap();
        assert_eq!(path, path_for(dir.path(), url));
    }
}
