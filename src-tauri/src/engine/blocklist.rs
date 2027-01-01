//! F96 peer blocklists: fetch/parse P2P (and gzip), cache, merge into librqbit IpRanges.

use std::borrow::Cow;
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::json;
use tokio::sync::{Mutex, MutexGuard};
use uuid::Uuid;

use crate::error::IpcError;
use crate::settings::{
    BlocklistEntry, BlocklistSourceKind, BlocklistsSettings, Settings, SettingsStore,
};
use crate::sources::Bind;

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
    /// By id: how many ranges a cached list has, for the file with this date and size. A list is 20 MB, and the
    /// settings page asks for the counts each time it opens.
    counts: parking_lot::Mutex<HashMap<String, (FileStamp, u64)>>,
}

/// When a file was written, and how large it is: another file has another one.
type FileStamp = (Option<SystemTime>, u64);

fn stamp_of(path: &Path) -> Option<FileStamp> {
    let meta = path.metadata().ok()?;
    Some((meta.modified().ok(), meta.len()))
}

impl BlocklistStore {
    pub fn new(app_data: &Path) -> Self {
        Self {
            root: app_data.join("blocklists"),
            edits: Mutex::new(()),
            counts: parking_lot::Mutex::default(),
        }
    }

    pub fn ensure_dir(&self) -> Result<(), IpcError> {
        std::fs::create_dir_all(&self.root).map_err(disk_io)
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
            .map(|l| self.count_ranges(&l.id))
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
                let updated_at = self
                    .cache_path(&entry.id)
                    .metadata()
                    .ok()
                    .and_then(|m| m.modified().ok())
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map_or(0, |d| d.as_millis() as i64);
                Blocklist {
                    id: entry.id.clone(),
                    name: name_of(entry),
                    src: entry.src.clone(),
                    kind: entry.kind,
                    enabled: entry.enabled,
                    ranges: self.count_ranges(&entry.id),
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
    ) -> Result<(MutexGuard<'_, ()>, Arc<Settings>), IpcError> {
        let guard = self.lock_edits().await;
        let mut lists = store.get().await?.network.blocklists.lists.clone();
        change(&mut lists)?;
        let settings = store
            .set(json!({ "network": { "blocklists": { "lists": lists } } }))
            .await?;
        Ok((guard, settings))
    }

    /// Fetches or reads `src`, validates it and writes `blocklists/<id>.p2p`.
    /// The returned entry is not in the settings yet. `bind` is the adapter that a download leaves through (F93).
    pub async fn fetch_new(
        &self,
        src: String,
        kind: BlocklistSourceKind,
        proxy_url: Option<&str>,
        bind: Bind,
    ) -> Result<BlocklistEntry, IpcError> {
        self.ensure_dir()?;
        let id = Uuid::new_v4().to_string();
        self.store_list(&id, &src, kind, proxy_url, bind).await?;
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
        self.counts.lock().remove(id);
    }

    /// Refreshes one list or all. A list that fails keeps its previous cache file and does not
    /// stop the others; the error names every list that failed.
    pub async fn refresh(
        &self,
        settings: &BlocklistsSettings,
        id: Option<&str>,
        proxy_url: Option<&str>,
        bind: Bind,
    ) -> Result<(), IpcError> {
        self.ensure_dir()?;
        let mut failed = Vec::new();
        for entry in settings
            .lists
            .iter()
            .filter(|l| id.is_none_or(|want| want == l.id))
        {
            let stored = self.store_list(&entry.id, &entry.src, entry.kind, proxy_url, bind);
            if let Err(e) = stored.await {
                tracing::warn!(id = %entry.id, error = %e.message, "blocklist refresh failed; keeping previous");
                failed.push(format!("{}: {}", name_of(entry), e.message));
            }
        }
        if failed.is_empty() {
            Ok(())
        } else {
            Err(bad_list(failed.join("; ")))
        }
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
            tokio::fs::write(&out, merged).await.map_err(disk_io)?;
        }
        Ok(Some(out))
    }

    /// How many ranges a cached list has, 0 when it is not there. The count is known from when the list was written.
    /// Only after a start of Enten is the file read once: every range was checked then, so its lines only need
    /// counting.
    fn count_ranges(&self, id: &str) -> u64 {
        let path = self.cache_path(id);
        let Some(stamp) = stamp_of(&path) else {
            return 0;
        };
        if let Some((counted, count)) = self.counts.lock().get(id)
            && *counted == stamp
        {
            return *count;
        }
        let count = std::fs::read(&path).map_or(0, |bytes| {
            bytes.iter().filter(|&&byte| byte == b'\n').count() as u64
        });
        self.counts.lock().insert(id.to_string(), (stamp, count));
        count
    }

    /// Fetches or reads a list, validates it and writes its cache file.
    async fn store_list(
        &self,
        id: &str,
        src: &str,
        kind: BlocklistSourceKind,
        proxy_url: Option<&str>,
        bind: Bind,
    ) -> Result<(), IpcError> {
        let bytes = load_bytes(src, kind, proxy_url, bind).await?;
        let path = self.cache_path(id);
        // A large list has hundreds of thousands of lines: too much work for an async thread.
        let counted = tokio::task::spawn_blocking(move || {
            let ranges = parse_and_validate(&bytes)?;
            std::fs::write(&path, ranges_to_p2p(&ranges)).map_err(disk_io)?;
            Ok::<_, IpcError>(stamp_of(&path).map(|stamp| (stamp, ranges.len() as u64)))
        })
        .await
        .map_err(|e| IpcError::new("disk_io", e.to_string()))??;
        let mut counts = self.counts.lock();
        match counted {
            Some(counted) => counts.insert(id.to_string(), counted),
            None => counts.remove(id),
        };
        Ok(())
    }
}

fn disk_io(e: std::io::Error) -> IpcError {
    IpcError::new("disk_io", e.to_string())
}

fn bad_list(message: impl Into<String>) -> IpcError {
    IpcError::new("bad_blocklist", message)
}

async fn load_bytes(
    src: &str,
    kind: BlocklistSourceKind,
    proxy_url: Option<&str>,
    bind: Bind,
) -> Result<Vec<u8>, IpcError> {
    match kind {
        BlocklistSourceKind::File => tokio::fs::read(src)
            .await
            .map_err(|e| bad_list(e.to_string())),
        BlocklistSourceKind::Url => {
            // F93: out through the adapter that downloads are bound to, or not at all while it is down.
            let url = url::Url::parse(src).map_err(|e| bad_list(e.to_string()))?;
            let client = bind
                .builder_for(proxy_url, &url)?
                .connect_timeout(CONNECT_TIMEOUT)
                .timeout(FETCH_TIMEOUT)
                .build()
                .map_err(|e| bad_list(e.to_string()))?;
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

/// First and last address, both of the same family.
type IpRange = (IpAddr, IpAddr);

/// Parses P2P text, gzip'd P2P, eMule text DAT, or PeerGuardian-style binary DAT.
///
/// A public list has hundreds of thousands of lines, written by many hands: a name in an old 8-bit encoding, a comment
/// in another style, a line that was cut. Only the range of a line must be right, and a line that has none is left
/// out. A file where most lines have none is not a blocklist, and is refused.
fn parse_and_validate(bytes: &[u8]) -> Result<Vec<IpRange>, IpcError> {
    let raw = if bytes.starts_with(&[0x1f, 0x8b]) {
        Cow::Owned(decompress_gzip(bytes)?)
    } else {
        Cow::Borrowed(bytes)
    };
    if looks_binary(&raw) {
        return parse_dat_binary(&raw);
    }
    let mut ranges = Vec::new();
    let (mut left_out, mut first) = (0usize, None);
    for (idx, line) in raw.split(|&byte| byte == b'\n').enumerate() {
        // The addresses are plain ASCII. What else a name is written in does not matter.
        let line = String::from_utf8_lossy(line);
        let trimmed = line.trim().trim_start_matches('\u{feff}');
        let is_comment = ["#", "//", ";"]
            .iter()
            .any(|mark| trimmed.starts_with(mark));
        if trimmed.is_empty() || is_comment {
            continue;
        }
        match parse_p2p_line(trimmed).or_else(|| parse_emule_dat_line(trimmed)) {
            Some(range) => ranges.push(range),
            None => {
                left_out += 1;
                first.get_or_insert(idx + 1);
            }
        }
    }
    match first {
        None if ranges.is_empty() => Err(bad_list("list has no IP ranges")),
        Some(line) if left_out > ranges.len() => Err(bad_list(format!(
            "this is not a list of IP ranges: {left_out} lines are none, the first is line {line}"
        ))),
        Some(line) => {
            tracing::warn!(
                left_out,
                first = line,
                "lines of a blocklist that are no IP range were left out"
            );
            Ok(ranges)
        }
        None => Ok(ranges),
    }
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
            return Err(bad_list("binary DAT length is not a multiple of 8"));
        }
    } else {
        return Err(bad_list("binary DAT is too short"));
    };
    if body.is_empty() || body.len() % 8 != 0 {
        return Err(bad_list("binary DAT has no complete IP ranges"));
    }
    let mut ranges = Vec::with_capacity(body.len() / 8);
    for chunk in body.as_chunks::<8>().0 {
        let start = Ipv4Addr::from(u32::from_be_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
        let end = Ipv4Addr::from(u32::from_be_bytes([chunk[4], chunk[5], chunk[6], chunk[7]]));
        if start <= end {
            ranges.push((start.into(), end.into()));
        }
    }
    if ranges.is_empty() {
        return Err(bad_list("binary DAT has no IP ranges"));
    }
    Ok(ranges)
}

/// eMule text DAT: `a.b.c.d - e.f.g.h , level , description`
fn parse_emule_dat_line(line: &str) -> Option<IpRange> {
    parse_range(line.split_once(',')?.0)
}

/// P2P text: `name:a.b.c.d-e.f.g.h`. More than two colons mean the addresses are IPv6.
fn parse_p2p_line(line: &str) -> Option<IpRange> {
    let is_ipv6 = line.matches(':').count() > 2;
    let (_name, ips) = if is_ipv6 {
        line.split_once(':')?
    } else {
        line.rsplit_once(':')?
    };
    parse_range(ips)
}

/// `first-last`, in order and of one family.
fn parse_range(ips: &str) -> Option<IpRange> {
    let (start, end) = ips.split_once('-')?;
    let start: IpAddr = start.trim().parse().ok()?;
    let end: IpAddr = end.trim().parse().ok()?;
    (start.is_ipv4() == end.is_ipv4() && start <= end).then_some((start, end))
}

/// One range per line, which is what `count_ranges` counts.
fn ranges_to_p2p(ranges: &[IpRange]) -> String {
    use std::fmt::Write;
    let mut out = String::with_capacity(ranges.len() * 32);
    for (i, (start, end)) in ranges.iter().enumerate() {
        // Writing to a string cannot fail.
        let _ = writeln!(out, "r{i}:{start}-{end}");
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

fn name_of(entry: &BlocklistEntry) -> String {
    entry.name.clone().unwrap_or_else(|| guess_name(&entry.src))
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

        let bad = b"Evil:1.2.3.0-1.2.3.255\nnot-a-range\n<html>\n";
        let err = parse_and_validate(bad).expect_err("corrupt");
        assert_eq!(err.code, "bad_blocklist");
        assert!(err.message.contains("line 2"));
        let err = parse_and_validate(b"<html>\n<body>\n").expect_err("a page");
        assert!(err.message.contains("line 1"));
    }

    #[test]
    fn a_line_that_is_no_range_is_left_out_and_the_rest_is_taken() {
        let mut list = Vec::new();
        list.extend(b"\xef\xbb\xbf1.2.3.0 - 1.2.3.255 , 000 , First\r\n");
        // A name in Latin-1, which is no UTF-8.
        list.extend(b"Soci\xe9t\xe9 G\xe9n\xe9rale:10.0.0.1-10.0.0.9\r\n");
        list.extend(b"// a comment in another style\r\n; and one more\r\n");
        list.extend(b"Fine:10.1.0.1-10.1.0.9\r\n");
        // The download ended in the middle of a line.
        list.extend(b"Cut:10.2.0.1-10.2");
        let ranges = parse_and_validate(&list).expect("the good lines are taken");
        assert_eq!(ranges.len(), 3);
        assert_eq!(ranges[0].0, Ipv4Addr::new(1, 2, 3, 0));
        assert_eq!(ranges[1].1, Ipv4Addr::new(10, 0, 0, 9));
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
        assert_eq!(ranges[0].0, Ipv4Addr::new(1, 2, 3, 0));
        assert_eq!(ranges[0].1, Ipv4Addr::new(1, 2, 3, 255));
    }

    #[test]
    fn a_range_is_in_order_and_of_one_family() {
        assert!(parse_p2p_line("Six:2001:db8::1-2001:db8::ff").is_some());
        assert!(parse_p2p_line("Backwards:1.2.3.9-1.2.3.1").is_none());
        assert!(parse_p2p_line("Mixed:1.2.3.4-::1").is_none());
    }

    #[tokio::test]
    async fn a_stored_list_counts_its_ranges_and_not_its_comments() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("list.txt");
        std::fs::write(
            &src,
            "# mine\n\nA:1.2.3.0-1.2.3.255\nB:2001:db8::1-2001:db8::2",
        )
        .unwrap();
        let store = BlocklistStore::new(dir.path());
        let src = src.to_string_lossy().into_owned();
        let kind = BlocklistSourceKind::File;
        let entry = store.fetch_new(src, kind, None, Bind::Free).await.unwrap();
        // Known from when it was written: the file is not read to count.
        assert_eq!(store.counts.lock().get(&entry.id).map(|one| one.1), Some(2));
        assert_eq!(store.count_ranges(&entry.id), 2);
        assert_eq!(store.count_ranges("missing"), 0);

        // After a start nothing is known. The file is counted once, and then not again.
        let again = BlocklistStore::new(dir.path());
        assert_eq!(again.count_ranges(&entry.id), 2);
        again.counts.lock().get_mut(&entry.id).unwrap().1 = 7;
        assert_eq!(again.count_ranges(&entry.id), 7);
        // Another file in its place is counted again.
        std::fs::write(again.cache_path(&entry.id), "r0:1.2.3.0-1.2.3.255\n").unwrap();
        assert_eq!(again.count_ranges(&entry.id), 1);
        again.forget(&entry.id);
        assert_eq!(again.count_ranges(&entry.id), 0);
        assert!(again.counts.lock().is_empty());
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
                more: Default::default(),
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

    /// Gives `answer` to one request.
    async fn answer_once(listener: tokio::net::TcpListener, answer: &str) {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut request = vec![0; 4096];
        let _ = socket.read(&mut request).await.unwrap();
        socket.write_all(answer.as_bytes()).await.unwrap();
    }

    #[tokio::test]
    async fn a_list_is_not_downloaded_while_the_adapter_is_down() {
        let dir = tempfile::tempdir().unwrap();
        let store = BlocklistStore::new(dir.path());
        let url = BlocklistSourceKind::Url;
        // Refused before anything is sent, a question to a name server too.
        let outside = "https://lists.example/level1.gz".to_string();
        let refused = store
            .fetch_new(outside.clone(), url, None, Bind::Down)
            .await;
        assert_eq!(refused.unwrap_err().code, "vpn_down");

        // A list that is installed keeps the copy it has, and the error says why.
        store.ensure_dir().unwrap();
        std::fs::write(store.cache_path("level1"), "r0:9.9.9.0-9.9.9.255\n").unwrap();
        let lists = BlocklistsSettings {
            enabled: true,
            lists: vec![BlocklistEntry {
                name: Some("level1".into()),
                src: outside,
                kind: url,
                ..entry("level1")
            }],
            ..Default::default()
        };
        let err = store.refresh(&lists, None, None, Bind::Down).await;
        assert!(err.unwrap_err().message.contains("not connected"));
        assert_eq!(store.count_ranges("level1"), 1);

        // A file of the user, and a list that is served on this computer, do not leave it.
        let file = dir.path().join("mine.p2p");
        std::fs::write(&file, "Mine:1.2.3.0-1.2.3.255\n").unwrap();
        let file = file.to_string_lossy().into_owned();
        let kind = BlocklistSourceKind::File;
        assert!(store.fetch_new(file, kind, None, Bind::Down).await.is_ok());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let here = format!("http://{}/list.p2p", listener.local_addr().unwrap());
        let list = "HTTP/1.1 200 OK\r\ncontent-length: 23\r\nconnection: close\r\n\r\nEvil:1.2.3.0-1.2.3.255\n";
        let (_, fetched) = tokio::join!(
            answer_once(listener, list),
            store.fetch_new(here, url, None, Bind::Down)
        );
        assert_eq!(store.count_ranges(&fetched.unwrap().id), 1);

        // But it is not followed to a host outside, where the adapter would be needed.
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let here = format!("http://{}/list.p2p", listener.local_addr().unwrap());
        let away = "HTTP/1.1 302 Found\r\nlocation: http://192.0.2.7/list.p2p\r\ncontent-length: 0\r\nconnection: close\r\n\r\n";
        let (_, sent_on) = tokio::join!(
            answer_once(listener, away),
            store.fetch_new(here, url, None, Bind::Down)
        );
        assert_eq!(sent_on.unwrap_err().code, "bad_blocklist");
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
        let err = store
            .refresh(&lists, None, None, Bind::Free)
            .await
            .unwrap_err();
        assert!(err.message.starts_with("broken: "));
        assert!(!err.message.contains("good: "));
        assert!(store.cache_path("good").exists());
    }
}
