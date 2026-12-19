//! F96 peer blocklists: fetch/parse P2P (and gzip), cache, merge into librqbit IpRanges.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::time::{Duration, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::json;
use tokio::sync::{Mutex, MutexGuard};
use uuid::Uuid;

use crate::error::IpcError;
use crate::settings::{
    BlocklistEntry, BlocklistSourceKind, BlocklistsSettings, Settings, SettingsStore,
};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const FETCH_TIMEOUT: Duration = Duration::from_secs(120);
/// Cap on a list, both as downloaded and unpacked. The large public ones are near 20 MB.
const MAX_LIST_BYTES: usize = 128 * 1024 * 1024;

/// One installed list as returned by `blocklist_*` commands.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Blocklist {
    pub id: String,
    pub name: String,
    pub src: String,
    pub kind: BlocklistSourceKind,
    pub enabled: bool,
    pub ranges: u64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BlocklistStats {
    pub ranges: u64,
    pub blocked_session: u64,
}

/// Runtime blocklist store. Parsed ranges live in cached `.p2p` files under app data.
pub struct BlocklistStore {
    root: PathBuf,
    /// Held from reading the installed lists until the session has loaded the result.
    edits: Mutex<()>,
}

impl BlocklistStore {
    pub fn new(app_data: &Path) -> Self {
        Self {
            root: app_data.join("blocklists"),
            edits: Mutex::new(()),
        }
    }

    pub fn ensure_dir(&self) -> Result<(), IpcError> {
        std::fs::create_dir_all(&self.root).map_err(|e| IpcError::new("disk_io", e.to_string()))
    }

    pub fn cache_path(&self, id: &str) -> PathBuf {
        self.root.join(format!("{id}.p2p"))
    }

    /// `blocked_session` comes from librqbit's session counters (caller passes it).
    pub fn stats(&self, settings: &BlocklistsSettings, blocked_session: u64) -> BlocklistStats {
        let ranges = settings
            .lists
            .iter()
            .filter(|l| l.enabled)
            .filter_map(|l| self.read_range_count(&l.id).ok())
            .sum();
        BlocklistStats {
            ranges,
            blocked_session,
        }
    }

    pub fn list(&self, settings: &BlocklistsSettings) -> Vec<Blocklist> {
        settings
            .lists
            .iter()
            .map(|entry| {
                let ranges = self.read_range_count(&entry.id).unwrap_or(0);
                let updated_at = self
                    .cache_path(&entry.id)
                    .metadata()
                    .ok()
                    .and_then(|m| m.modified().ok())
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map_or(0, |d| d.as_millis() as i64);
                Blocklist {
                    id: entry.id.clone(),
                    name: entry.name.clone().unwrap_or_else(|| guess_name(&entry.src)),
                    src: entry.src.clone(),
                    kind: entry.kind,
                    enabled: entry.enabled,
                    ranges,
                    updated_at,
                }
            })
            .collect()
    }

    /// Waits for a running edit to finish. Do not hold this during a download.
    pub async fn lock_edits(&self) -> MutexGuard<'_, ()> {
        self.edits.lock().await
    }

    /// Applies `change` to the saved lists. Keep the guard until the session has reloaded,
    /// so an older edit cannot load its lists over a newer one.
    pub async fn edit(
        &self,
        store: &SettingsStore,
        change: impl FnOnce(&mut Vec<BlocklistEntry>) -> Result<(), IpcError>,
    ) -> Result<(MutexGuard<'_, ()>, Settings), IpcError> {
        let guard = self.lock_edits().await;
        let mut lists = store.get().await?.network.blocklists.lists;
        change(&mut lists)?;
        let settings = store
            .set(json!({ "network": { "blocklists": { "lists": lists } } }))
            .await?;
        Ok((guard, settings))
    }

    /// Fetches or reads `src`, validates it and writes `blocklists/<id>.p2p`.
    /// The returned entry is not in the settings yet.
    pub async fn fetch_new(
        &self,
        src: String,
        kind: BlocklistSourceKind,
        proxy_url: Option<&str>,
    ) -> Result<BlocklistEntry, IpcError> {
        self.ensure_dir()?;
        let id = Uuid::new_v4().to_string();
        let bytes = load_bytes(&src, kind, proxy_url).await?;
        let text = ranges_to_p2p(&parse_and_validate(&bytes)?);
        tokio::fs::write(self.cache_path(&id), text)
            .await
            .map_err(|e| IpcError::new("disk_io", e.to_string()))?;
        Ok(BlocklistEntry {
            id,
            name: Some(guess_name(&src)),
            src,
            kind,
            enabled: true,
        })
    }

    /// Deletes the cached copy of a list that is not installed.
    pub fn forget(&self, id: &str) {
        let _ = std::fs::remove_file(self.cache_path(id));
    }

    /// Refreshes one list or all. A list that fails keeps its previous cache file and does not
    /// stop the others; the error names every list that failed.
    pub async fn refresh(
        &self,
        settings: &BlocklistsSettings,
        id: Option<&str>,
        proxy_url: Option<&str>,
    ) -> Result<(), IpcError> {
        self.ensure_dir()?;
        let mut failed = Vec::new();
        for entry in settings
            .lists
            .iter()
            .filter(|l| id.is_none_or(|want| want == l.id))
        {
            if let Err(e) = self.refresh_one(entry, proxy_url).await {
                tracing::warn!(id = %entry.id, error = %e.message, "blocklist refresh failed; keeping previous");
                let name = entry.name.clone().unwrap_or_else(|| guess_name(&entry.src));
                failed.push(format!("{name}: {}", e.message));
            }
        }
        if failed.is_empty() {
            Ok(())
        } else {
            Err(bad_list(failed.join("; ")))
        }
    }

    async fn refresh_one(
        &self,
        entry: &BlocklistEntry,
        proxy_url: Option<&str>,
    ) -> Result<(), IpcError> {
        let bytes = load_bytes(&entry.src, entry.kind, proxy_url).await?;
        let text = ranges_to_p2p(&parse_and_validate(&bytes)?);
        tokio::fs::write(self.cache_path(&entry.id), text)
            .await
            .map_err(|e| IpcError::new("disk_io", e.to_string()))
    }

    /// Merges enabled cached lists into one file path for librqbit `IpRanges::load_from_file`.
    pub async fn merged_cache_path(
        &self,
        settings: &BlocklistsSettings,
    ) -> Result<Option<PathBuf>, IpcError> {
        if !settings.enabled {
            return Ok(None);
        }
        self.ensure_dir()?;
        let mut merged = String::new();
        let mut any = false;
        for entry in settings.lists.iter().filter(|l| l.enabled) {
            let path = self.cache_path(&entry.id);
            if let Ok(text) = tokio::fs::read_to_string(&path).await {
                merged.push_str(&text);
                if !merged.ends_with('\n') {
                    merged.push('\n');
                }
                any = true;
            }
        }
        if !any {
            return Ok(None);
        }
        let out = self.root.join("_merged.p2p");
        // Unchanged content keeps its mtime, so the session only restarts when the lists really changed.
        let unchanged = tokio::fs::read_to_string(&out)
            .await
            .is_ok_and(|old| old == merged);
        if !unchanged {
            tokio::fs::write(&out, merged)
                .await
                .map_err(|e| IpcError::new("disk_io", e.to_string()))?;
        }
        Ok(Some(out))
    }

    fn read_range_count(&self, id: &str) -> Result<u64, IpcError> {
        let text = std::fs::read_to_string(self.cache_path(id))
            .map_err(|e| IpcError::new("disk_io", e.to_string()))?;
        Ok(text.lines().filter(|l| parse_p2p_line(l).is_some()).count() as u64)
    }
}

fn bad_list(message: impl Into<String>) -> IpcError {
    IpcError::new("bad_blocklist", message)
}

async fn load_bytes(
    src: &str,
    kind: BlocklistSourceKind,
    proxy_url: Option<&str>,
) -> Result<Vec<u8>, IpcError> {
    match kind {
        BlocklistSourceKind::File => tokio::fs::read(src)
            .await
            .map_err(|e| bad_list(e.to_string())),
        BlocklistSourceKind::Url => {
            let mut builder = reqwest::Client::builder()
                .connect_timeout(CONNECT_TIMEOUT)
                .timeout(FETCH_TIMEOUT);
            if let Some(url) = proxy_url {
                let proxy = reqwest::Proxy::all(url)
                    .map_err(|e| IpcError::new("proxy_failed", e.to_string()))?;
                builder = builder.proxy(proxy);
            }
            let client = builder.build().map_err(|e| bad_list(e.to_string()))?;
            // The URL can hold a subscription key, so it stays out of the error text.
            let network = |e: reqwest::Error| bad_list(e.without_url().to_string());
            let mut resp = client.get(src).send().await.map_err(network)?;
            if !resp.status().is_success() {
                return Err(bad_list(format!("HTTP {}", resp.status())));
            }
            let mut body = Vec::new();
            while let Some(chunk) = resp.chunk().await.map_err(network)? {
                if body.len() + chunk.len() > MAX_LIST_BYTES {
                    return Err(bad_list("the list is too large"));
                }
                body.extend_from_slice(&chunk);
            }
            Ok(body)
        }
    }
}

#[derive(Debug, Clone)]
enum IpRange {
    V4(Ipv4Addr, Ipv4Addr),
    V6(Ipv6Addr, Ipv6Addr),
}

/// Parses P2P text, gzip'd P2P, eMule text DAT, or PeerGuardian-style binary DAT.
fn parse_and_validate(bytes: &[u8]) -> Result<Vec<IpRange>, IpcError> {
    let raw = if bytes.len() >= 2 && bytes[0] == 0x1f && bytes[1] == 0x8b {
        decompress_gzip(bytes)?
    } else {
        bytes.to_vec()
    };
    if looks_binary(&raw) {
        return parse_dat_binary(&raw);
    }
    let text = String::from_utf8(raw)
        .map_err(|e| IpcError::new("bad_blocklist", format!("not UTF-8 text: {e}")))?;
    let mut ranges = Vec::new();
    for (idx, line) in text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        match parse_p2p_line(trimmed).or_else(|| parse_emule_dat_line(trimmed)) {
            Some(range) => ranges.push(range),
            None => {
                return Err(IpcError::new(
                    "bad_blocklist",
                    format!("corrupt line {}: {trimmed}", idx + 1),
                ));
            }
        }
    }
    if ranges.is_empty() {
        return Err(IpcError::new("bad_blocklist", "list has no IP ranges"));
    }
    Ok(ranges)
}

fn looks_binary(raw: &[u8]) -> bool {
    raw.iter().take(64).any(|&b| b == 0)
}

/// PeerGuardian / eMule binary DAT: packed IPv4 start+end (network byte order), 8 bytes each.
/// Optional leading 4-byte count (when the rest divides evenly as 4+8n).
fn parse_dat_binary(raw: &[u8]) -> Result<Vec<IpRange>, IpcError> {
    let body = if raw.len() >= 4 {
        let count = u32::from_be_bytes([raw[0], raw[1], raw[2], raw[3]]) as usize;
        if count > 0 && raw.len() == 4 + count * 8 {
            &raw[4..]
        } else if raw.len().is_multiple_of(8) {
            raw
        } else {
            return Err(IpcError::new(
                "bad_blocklist",
                "binary DAT length is not a multiple of 8",
            ));
        }
    } else {
        return Err(IpcError::new("bad_blocklist", "binary DAT is too short"));
    };
    if body.is_empty() || body.len() % 8 != 0 {
        return Err(IpcError::new(
            "bad_blocklist",
            "binary DAT has no complete IP ranges",
        ));
    }
    let mut ranges = Vec::with_capacity(body.len() / 8);
    for chunk in body.as_chunks::<8>().0 {
        let start = Ipv4Addr::from(u32::from_be_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
        let end = Ipv4Addr::from(u32::from_be_bytes([chunk[4], chunk[5], chunk[6], chunk[7]]));
        if start <= end {
            ranges.push(IpRange::V4(start, end));
        }
    }
    if ranges.is_empty() {
        return Err(IpcError::new(
            "bad_blocklist",
            "binary DAT has no IP ranges",
        ));
    }
    Ok(ranges)
}

/// eMule text DAT: `a.b.c.d - e.f.g.h , level , description`
fn parse_emule_dat_line(line: &str) -> Option<IpRange> {
    let (range_part, _) = line.split_once(',')?;
    let (start, end) = range_part.split_once('-')?;
    match (
        IpAddr::from_str(start.trim()).ok()?,
        IpAddr::from_str(end.trim()).ok()?,
    ) {
        (IpAddr::V4(a), IpAddr::V4(b)) if a <= b => Some(IpRange::V4(a, b)),
        (IpAddr::V6(a), IpAddr::V6(b)) if a <= b => Some(IpRange::V6(a, b)),
        _ => None,
    }
}

fn parse_p2p_line(line: &str) -> Option<IpRange> {
    let line = line.trim();
    if line.starts_with('#') || line.is_empty() {
        return None;
    }
    let is_ipv6 = line.matches(':').count() > 2;
    let (_name, ips) = if is_ipv6 {
        line.split_once(':')?
    } else {
        line.rsplit_once(':')?
    };
    let (start, end) = ips.split_once('-')?;
    match (
        IpAddr::from_str(start.trim()).ok()?,
        IpAddr::from_str(end.trim()).ok()?,
    ) {
        (IpAddr::V4(a), IpAddr::V4(b)) if a <= b => Some(IpRange::V4(a, b)),
        (IpAddr::V6(a), IpAddr::V6(b)) if a <= b => Some(IpRange::V6(a, b)),
        _ => None,
    }
}

fn ranges_to_p2p(ranges: &[IpRange]) -> String {
    let mut out = String::new();
    for (i, range) in ranges.iter().enumerate() {
        match range {
            IpRange::V4(a, b) => out.push_str(&format!("r{i}:{a}-{b}\n")),
            IpRange::V6(a, b) => out.push_str(&format!("r{i}:{a}-{b}\n")),
        }
    }
    out
}

fn decompress_gzip(bytes: &[u8]) -> Result<Vec<u8>, IpcError> {
    use std::io::Read;
    let mut out = Vec::new();
    flate2::read::GzDecoder::new(bytes)
        .take(MAX_LIST_BYTES as u64 + 1)
        .read_to_end(&mut out)
        .map_err(|e| bad_list(format!("gzip: {e}")))?;
    if out.len() > MAX_LIST_BYTES {
        return Err(bad_list("the list is too large"));
    }
    Ok(out)
}

fn guess_name(src: &str) -> String {
    Path::new(src)
        .file_stem()
        .and_then(|s| s.to_str())
        .map(str::to_owned)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Blocklist".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_p2p_and_rejects_corrupt() {
        let good = b"Evil:1.2.3.0-1.2.3.255\nNice:10.0.0.1-10.0.0.1\n";
        let ranges = parse_and_validate(good).expect("parses");
        assert_eq!(ranges.len(), 2);

        let bad = b"Evil:1.2.3.0-1.2.3.255\nnot-a-range\n";
        let err = parse_and_validate(bad).expect_err("corrupt");
        assert_eq!(err.code, "bad_blocklist");
        assert!(err.message.contains("line 2"));
    }

    #[test]
    fn empty_list_rejected() {
        let err = parse_and_validate(b"# only comments\n\n").expect_err("empty");
        assert_eq!(err.code, "bad_blocklist");
    }

    #[test]
    fn parses_emule_dat_text() {
        let text = b"1.2.3.0 - 1.2.3.255 , 000 , Bogon\n10.0.0.1 - 10.0.0.1 , 127 , Solo\n";
        let ranges = parse_and_validate(text).expect("emule dat");
        assert_eq!(ranges.len(), 2);
    }

    #[test]
    fn parses_binary_dat_with_count_header() {
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&1u32.to_be_bytes());
        bytes.extend_from_slice(&u32::from(Ipv4Addr::new(1, 2, 3, 0)).to_be_bytes());
        bytes.extend_from_slice(&u32::from(Ipv4Addr::new(1, 2, 3, 255)).to_be_bytes());
        let ranges = parse_and_validate(&bytes).expect("binary dat");
        assert_eq!(ranges.len(), 1);
        match &ranges[0] {
            IpRange::V4(a, b) => {
                assert_eq!(*a, Ipv4Addr::new(1, 2, 3, 0));
                assert_eq!(*b, Ipv4Addr::new(1, 2, 3, 255));
            }
            IpRange::V6(..) => panic!("expected v4"),
        }
    }

    #[test]
    fn a_gzip_that_unpacks_too_large_is_rejected() {
        use std::io::Write;
        let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
        let block = vec![b'#'; 1 << 20];
        for _ in 0..=MAX_LIST_BYTES >> 20 {
            gz.write_all(&block).unwrap();
        }
        let err = parse_and_validate(&gz.finish().unwrap()).unwrap_err();
        assert!(err.message.contains("too large"));
    }

    fn entry(id: &str) -> BlocklistEntry {
        BlocklistEntry {
            id: id.into(),
            name: None,
            src: format!("{id}.p2p"),
            kind: BlocklistSourceKind::File,
            enabled: true,
        }
    }

    #[tokio::test]
    async fn an_edit_waits_for_the_one_before_it() {
        let dir = tempfile::tempdir().unwrap();
        let settings = SettingsStore::new(
            dir.path().join("settings.json"),
            crate::settings::Folders {
                anime: "a".into(),
                manga: "m".into(),
            },
        );
        let store = BlocklistStore::new(dir.path());
        let add = |id: &'static str| {
            store.edit(&settings, move |lists| {
                lists.push(entry(id));
                Ok(())
            })
        };
        let (first, _) = add("one").await.unwrap();
        let mut second = Box::pin(add("two"));
        let early = tokio::time::timeout(Duration::from_millis(50), &mut second).await;
        assert!(early.is_err());
        drop(first);
        let (_guard, saved) = second.await.unwrap();
        let ids: Vec<_> = saved
            .network
            .blocklists
            .lists
            .iter()
            .map(|l| l.id.as_str())
            .collect();
        assert_eq!(ids, ["one", "two"]);
    }

    #[tokio::test]
    async fn refresh_names_the_list_that_failed_and_updates_the_rest() {
        let dir = tempfile::tempdir().unwrap();
        let store = BlocklistStore::new(dir.path());
        let good = dir.path().join("good.p2p");
        std::fs::write(&good, "Evil:1.2.3.0-1.2.3.255\n").unwrap();
        let list = |id: &str, src: &Path| BlocklistEntry {
            name: Some(id.into()),
            src: src.to_string_lossy().into(),
            ..entry(id)
        };
        let lists = BlocklistsSettings {
            enabled: true,
            lists: vec![
                list("broken", &dir.path().join("absent.p2p")),
                list("good", &good),
            ],
            ..Default::default()
        };
        let err = store.refresh(&lists, None, None).await.unwrap_err();
        assert!(err.message.starts_with("broken: "));
        assert!(!err.message.contains("good: "));
        assert!(store.cache_path("good").exists());
    }
}
