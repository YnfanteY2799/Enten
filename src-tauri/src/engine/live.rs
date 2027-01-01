//! librqbit [`Session`] wrapper. Owns the live torrents and maps our lower-case
//! hex infohash to the in-session handle.

use std::collections::{HashMap, HashSet};
use std::net::{Ipv6Addr, SocketAddr};
use std::num::NonZeroU32;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime};

use parking_lot::RwLock;

use librqbit::api::TorrentIdOrHash;
use librqbit::dht::DhtPersistenceConfig;
use librqbit::limits::LimitsConfig;
use librqbit::{
    AddTorrent, AddTorrentOptions, AddTorrentResponse, ConnectionOptions, DhtSessionConfig,
    ListOnlyResponse, ListenerOptions, ManagedTorrent, ManagedTorrentState, Session,
    SessionOptions, SessionPersistenceConfig,
};

use super::disk;
use super::guard::{self, AdapterId};
use super::shared::SharedFiles;
use super::types::{
    AddSource, BackendStats, MetaFile, PeerInfo, PieceFile, PieceMap, TorrentDetails,
    TorrentMetadata,
};
use crate::error::IpcError;
use crate::settings::Downloads;

type Handle = Arc<ManagedTorrent>;

/// How long a magnet may look for a peer that has the metadata. A dead magnet never finds one.
const METADATA_TIMEOUT: Duration = Duration::from_secs(90);

/// How long a magnet's file list is kept after it came in (see [`Resolved`]).
const RESOLVED_TTL: Duration = Duration::from_secs(15 * 60);

/// File lists kept at once. Each holds one `.torrent`'s bytes, a few KB to a few MB.
const RESOLVED_MAX: usize = 32;

/// What peers sent for a magnet: its metadata, the `.torrent` bytes built from it, and the peers seen.
///
/// Why kept: a Get from Search inspects the magnet for Safety, then `torrent_add` inspects it again
/// and the add needs the bytes. Asking peers each time made one Get wait up to three times
/// [`METADATA_TIMEOUT`], and a slow swarm then never started.
struct Resolved {
    meta: TorrentMetadata,
    torrent_bytes: Vec<u8>,
    seen_peers: Vec<SocketAddr>,
    only_files: Option<Vec<usize>>,
    at: Instant,
}

/// How often a resumed torrent is looked at while its files are still being checked.
const CHECK_POLL: Duration = Duration::from_millis(200);

/// More pieces than this are folded into shared cells: the map is sent once a second.
const MAX_PIECE_CELLS: u32 = 1600;

/// The busiest peers of one torrent that are listed.
const MAX_LISTED_PEERS: usize = 100;

/// Identity of the merged blocklist file. A rewrite with new content changes the key.
#[derive(Clone, PartialEq, Eq)]
struct BlocklistKey {
    path: PathBuf,
    len: u64,
    modified: Option<SystemTime>,
}

impl BlocklistKey {
    fn of(path: &Path) -> Option<Self> {
        let meta = std::fs::metadata(path).ok()?;
        Some(Self {
            path: path.to_path_buf(),
            len: meta.len(),
            modified: meta.modified().ok(),
        })
    }
}

#[derive(Clone, PartialEq, Eq)]
struct ListenCfg {
    port: u16,
    upnp: bool,
    /// DHT and local discovery. librqbit reads both when the session opens.
    dht: bool,
    /// Default peer limit of each torrent, also read when the session opens.
    max_peers: usize,
    bind: Option<String>,
    /// The bound adapter as it was when the session opened.
    adapter: Option<AdapterId>,
    /// socks5 / socks5h URL for peer connections. May hold credentials: never log it.
    proxy_url: Option<String>,
    blocklist: Option<BlocklistKey>,
}

impl ListenCfg {
    fn new(downloads: &Downloads, proxy_url: Option<String>, blocklist: Option<&Path>) -> Self {
        let bind = downloads.bound_interface().map(str::to_owned);
        Self {
            port: downloads.port.unwrap_or(0),
            upnp: downloads.upnp,
            dht: downloads.dht,
            max_peers: downloads.max_peers as usize,
            adapter: bind.as_deref().and_then(guard::adapter_id),
            bind,
            proxy_url,
            blocklist: blocklist.and_then(BlocklistKey::of),
        }
    }
}

#[derive(Clone)]
pub struct LiveBackend {
    app_data: PathBuf,
    /// Where the files of filed torrents are.
    shared: SharedFiles,
    /// The error is why there is no session: a fixed port in use, a bound adapter that is missing.
    /// Every call returns it until a retry opens one. Falling back to other listen settings
    /// instead could send traffic outside the adapter or proxy the user chose.
    sessions: Arc<RwLock<Result<Arc<Session>, IpcError>>>,
    /// Held across a listen restart so an add cannot land on the session being stopped.
    op: Arc<tokio::sync::Mutex<()>>,
    listen: Arc<parking_lot::Mutex<ListenCfg>>,
    /// Speed limits of single torrents by infohash, in KiB/s. librqbit does not save them.
    limits: Arc<parking_lot::Mutex<HashMap<String, u32>>>,
    /// Magnet file lists by infohash, so inspect and add ask the peers once.
    resolved: Arc<parking_lot::Mutex<HashMap<String, Arc<Resolved>>>>,
}

impl LiveBackend {
    /// Starts a persistent session under `<app_data>/session`, downloading into
    /// `<app_data>/incomplete`. Speed limits, port, UPnP, proxy and blocklist come from settings.
    /// A session that cannot open leaves the backend closed; see [`Self::is_open`].
    pub async fn new(
        app_data: &Path,
        downloads: &Downloads,
        proxy_url: Option<String>,
        blocklist: Option<&Path>,
        shared: SharedFiles,
    ) -> Self {
        let cfg = ListenCfg::new(downloads, proxy_url, blocklist);
        let session = open_session(app_data, downloads, &cfg, &shared).await;
        if let Err(e) = &session {
            tracing::warn!(error = %e.message, "torrent session did not open; it will be retried");
        }
        Self {
            app_data: app_data.to_path_buf(),
            shared,
            sessions: Arc::new(RwLock::new(session)),
            op: Arc::new(tokio::sync::Mutex::new(())),
            listen: Arc::new(parking_lot::Mutex::new(cfg)),
            limits: Arc::default(),
            resolved: Arc::default(),
        }
    }

    fn session(&self) -> Result<Arc<Session>, IpcError> {
        self.sessions.read().clone()
    }

    pub fn is_open(&self) -> bool {
        self.sessions.read().is_ok()
    }

    pub fn set_rate_limits(&self, downloads: &Downloads) {
        let Ok(session) = self.session() else {
            return;
        };
        session
            .ratelimits
            .set_download_bps(kib_to_bps(downloads.limit_down_kbps));
        session
            .ratelimits
            .set_upload_bps(kib_to_bps(downloads.limit_up_kbps));
    }

    /// Takes a direct download's bytes from the same limit the torrents share.
    /// Without a session there are no torrents either, and nothing holds the limit.
    pub async fn take_download(&self, bytes: usize) {
        let Ok(session) = self.session() else {
            return;
        };
        let mut left = bytes as u32;
        // The limiter refuses more than one second's worth at once.
        while let Some(limit) = session.ratelimits.get_download_bps() {
            let Some(part) = NonZeroU32::new(left.min(limit.get())) else {
                return;
            };
            if session.ratelimits.prepare_for_download(part).await.is_err() {
                return;
            }
            left -= part.get();
        }
    }

    /// Restarts the session when the listen port, UPnP, DHT, peer limit, bind interface, peer proxy or
    /// blocklist changed. Returns whether a new session is now in place (callers re-add from SQLite).
    pub async fn apply_listen(
        &self,
        downloads: &Downloads,
        proxy_url: Option<String>,
        blocklist: Option<&Path>,
    ) -> Result<bool, IpcError> {
        let mut next = ListenCfg::new(downloads, proxy_url, blocklist);
        if cfg!(windows) && next.bind.is_some() && next.adapter.is_none() {
            // Settings still save while the VPN is down. The session opens when it is back.
            *self.listen.lock() = next;
            self.close_if_adapter_lost().await;
            return Ok(false);
        }
        {
            // While the adapter is down its session is kept: it cannot send anything,
            // and a new one could not open.
            let current = self.listen.lock();
            if next.adapter.is_none() && next.bind == current.bind {
                next.adapter = current.adapter.clone();
            }
        }
        self.apply_cfg(downloads, next).await
    }

    /// Windows only, where librqbit cannot bind its sockets to the adapter: without it they would
    /// go on over the normal connection. Stopping the session also ends DHT and tracker traffic,
    /// which a pause does not. Takes no lock a slow add could hold. Returns whether it closed.
    pub async fn close_if_adapter_lost(&self) -> bool {
        let bind = self.listen.lock().bind.clone();
        if !cfg!(windows) || bind.is_none_or(|name| guard::interface_up(&name)) {
            return false;
        }
        let old = std::mem::replace(&mut *self.sessions.write(), Err(adapter_down()));
        // `adapter_changed` then reports the adapter as soon as it is back.
        self.listen.lock().adapter = None;
        let Ok(old) = old else {
            return false;
        };
        old.stop().await;
        true
    }

    /// True when the bound adapter is up but is not the one the session opened on.
    pub fn adapter_changed(&self) -> bool {
        let (bind, opened_on) = {
            let current = self.listen.lock();
            (current.bind.clone(), current.adapter.clone())
        };
        bind.as_deref()
            .and_then(guard::adapter_id)
            .is_some_and(|now| opened_on != Some(now))
    }

    /// Swaps the blocklist only, keeping the current listen and proxy settings.
    /// `Session::blocklist` is a plain field behind an `Arc`, so a live swap is impossible:
    /// the file is read when the session opens, which means a changed list restarts the session.
    pub async fn apply_blocklist(
        &self,
        downloads: &Downloads,
        path: Option<&Path>,
    ) -> Result<bool, IpcError> {
        let mut next = self.listen.lock().clone();
        next.blocklist = path.and_then(BlocklistKey::of);
        self.apply_cfg(downloads, next).await
    }

    async fn apply_cfg(&self, downloads: &Downloads, next: ListenCfg) -> Result<bool, IpcError> {
        if self.is_open() && *self.listen.lock() == next {
            return Ok(false);
        }
        let _op = self.op.lock().await;
        if self.is_open() && *self.listen.lock() == next {
            return Ok(false);
        }
        if let Ok(old) = self.session() {
            old.stop().await;
        }
        let session = open_session(&self.app_data, downloads, &next, &self.shared).await;
        let opened = session.as_ref().map(|_| true).map_err(Clone::clone);
        *self.listen.lock() = next;
        *self.sessions.write() = session;
        opened
    }

    pub async fn inspect(&self, src: &AddSource) -> Result<TorrentMetadata, IpcError> {
        Ok(self.resolve(src).await?.meta.clone())
    }

    /// Reads the metadata without starting anything. A magnet waits for peers, so this never
    /// runs under `op`: that would hold back pause, resume and the VPN guard.
    async fn resolve(&self, src: &AddSource) -> Result<Arc<Resolved>, IpcError> {
        let key = match src {
            AddSource::Magnet(m) => super::magnet::infohash_from_magnet(m).ok(),
            AddSource::TorrentFile(_) => None,
        };
        if let Some(key) = &key {
            let mut kept = self.resolved.lock();
            kept.retain(|_, r| r.at.elapsed() < RESOLVED_TTL);
            if let Some(hit) = kept.get(key) {
                return Ok(Arc::clone(hit));
            }
        }
        let r = self.fetch_list(src).await?;
        let resolved = Arc::new(Resolved {
            meta: metadata_from_list_only(&r),
            torrent_bytes: r.torrent_bytes.to_vec(),
            seen_peers: r.seen_peers,
            only_files: r.only_files,
            at: Instant::now(),
        });
        if let Some(key) = key {
            let mut kept = self.resolved.lock();
            if kept.len() >= RESOLVED_MAX
                && let Some(oldest) = kept
                    .iter()
                    .min_by_key(|(_, r)| r.at)
                    .map(|(k, _)| k.clone())
            {
                kept.remove(&oldest);
            }
            kept.insert(key, Arc::clone(&resolved));
        }
        Ok(resolved)
    }

    async fn fetch_list(&self, src: &AddSource) -> Result<ListOnlyResponse, IpcError> {
        let add = build_add(src)?;
        let session = self.session()?;
        let opts = AddTorrentOptions {
            list_only: true,
            ..Default::default()
        };
        let resp = tokio::time::timeout(METADATA_TIMEOUT, session.add_torrent(add, Some(opts)))
            .await
            .map_err(|_| {
                IpcError::new(
                    "torrent_metadata",
                    "no peer sent the torrent's file list in time",
                )
            })?
            .map_err(|e| IpcError::new("torrent_metadata", e.to_string()))?;
        match resp {
            AddTorrentResponse::ListOnly(r) => Ok(r),
            // list_only returns before the add path, so these are unreachable in practice.
            _ => Err(IpcError::new(
                "torrent_metadata",
                "inspect unexpectedly started a download",
            )),
        }
    }

    pub async fn add(
        &self,
        src: &AddSource,
        meta: &TorrentMetadata,
        output: &Path,
        only_files: Option<Vec<usize>>,
        paused: bool,
    ) -> Result<(), IpcError> {
        // The bytes built from a magnet carry its trackers, so the add below needs no network.
        let (add, only_files, peers) = match src {
            AddSource::Magnet(_) => {
                let r = self.resolve(src).await?;
                (
                    AddTorrent::from_bytes(r.torrent_bytes.clone()),
                    only_files.or_else(|| r.only_files.clone()),
                    r.seen_peers.clone(),
                )
            }
            AddSource::TorrentFile(_) => (build_add(src)?, only_files, Vec::new()),
        };
        let _op = self.op.lock().await;
        let resp = self
            .session()?
            .add_torrent(
                add,
                Some(AddTorrentOptions {
                    paused,
                    overwrite: true,
                    output_folder: Some(output.to_string_lossy().into_owned()),
                    only_files,
                    initial_peers: Some(peers),
                    ratelimits: self.limit_of(&meta.infohash),
                    ..Default::default()
                }),
            )
            .await
            .map_err(|e| IpcError::new("torrent_add", e.to_string()))?;
        if resp.into_handle().is_none() {
            return Err(IpcError::new("torrent_add", "session returned no handle"));
        }
        Ok(())
    }

    /// Pausing a torrent that is not running is fine; librqbit calls it an error.
    pub async fn pause(&self, infohash: &str) -> Result<(), IpcError> {
        let _op = self.op.lock().await;
        let handle = self.handle(infohash)?;
        if !is_stopped(&handle) {
            stop(&self.session()?, &handle).await?;
        }
        // Looked at after the stop: the file check can end during it.
        if !is_parked(&handle) {
            return Ok(());
        }
        // librqbit has no call that pauses a parked torrent, so it goes back in, paused.
        self.put_back(infohash, handle, true, "torrent_pause").await
    }

    /// Resuming a torrent that already runs is fine; librqbit calls it an error.
    pub async fn resume(&self, infohash: &str) -> Result<(), IpcError> {
        let _op = self.op.lock().await;
        let handle = self.handle(infohash)?;
        if is_live(&handle) {
            return Ok(());
        }
        let checking =
            handle.with_state(|state| matches!(state, ManagedTorrentState::Initializing(_)));
        let session = self.session()?;
        start(&session, &handle).await?;
        if checking {
            tokio::spawn(start_after_check(session, Arc::clone(&self.op), handle));
        }
        Ok(())
    }

    pub async fn remove(&self, infohash: &str, delete_files: bool) -> Result<(), IpcError> {
        let _op = self.op.lock().await;
        let id = torrent_id(infohash)?;
        self.session()?
            .delete(id, delete_files)
            .await
            .map_err(|e| IpcError::new("torrent_remove", e.to_string()))
    }

    fn limit_of(&self, infohash: &str) -> LimitsConfig {
        let key = infohash.to_ascii_lowercase();
        LimitsConfig {
            download_bps: kib_to_bps(self.limits.lock().get(&key).map(|kib| i64::from(*kib))),
            upload_bps: None,
        }
    }

    /// The limits of a new session, which knows none: what is added from here on gets its own. Then the torrents that
    /// the session loaded by itself are taken out and put back one by one, in the background, because that is the only
    /// way librqbit takes a limit. With many of them it takes a while, and the start of Enten does not wait for it.
    pub fn restore_limits(&self, limits: Vec<(String, u32)>) {
        {
            let mut known = self.limits.lock();
            for (hash, kbps) in &limits {
                known.insert(hash.to_ascii_lowercase(), *kbps);
            }
        }
        let backend = self.clone();
        tauri::async_runtime::spawn(async move {
            for (hash, _) in limits {
                // The limit may have changed meanwhile, or be gone: the one that is known now is given.
                let kbps = backend
                    .limits
                    .lock()
                    .get(&hash.to_ascii_lowercase())
                    .copied();
                if let Err(e) = backend.set_limit(&hash, kbps).await {
                    tracing::warn!(infohash = %hash, error = %e.message, "limiting a torrent failed");
                }
            }
        });
    }

    /// Limits one torrent. Every later `add` of it gets the same limit.
    ///
    /// librqbit reads a torrent's limit once, when it is added, so this takes the torrent out and puts it
    /// back.
    pub async fn set_limit(&self, infohash: &str, kbps: Option<u32>) -> Result<(), IpcError> {
        let key = infohash.to_ascii_lowercase();
        match kbps {
            Some(kbps) => self.limits.lock().insert(key, kbps),
            None => self.limits.lock().remove(&key),
        };
        let _op = self.op.lock().await;
        let Ok(handle) = self.handle(infohash) else {
            return Ok(());
        };
        let paused = handle.is_paused();
        self.put_back(infohash, handle, paused, "torrent_limit")
            .await
    }

    /// Takes a torrent out of the session and puts it back, paused or not. The caller holds `op`.
    ///
    /// Its list of finished pieces goes along: without it every file would be read from disk again.
    async fn put_back(
        &self,
        infohash: &str,
        handle: Handle,
        paused: bool,
        code: &'static str,
    ) -> Result<(), IpcError> {
        let key = infohash.to_ascii_lowercase();
        let failed = |e: String| IpcError::new(code, e);
        let session = self.session()?;
        let api = librqbit::api::Api::new(Arc::clone(&session), None);
        let id: TorrentIdOrHash = handle.info_hash().into();
        let bytes = handle
            .with_metadata(|meta| meta.torrent_bytes.clone())
            .map_err(|e| failed(e.to_string()))?;
        let have_file = self.app_data.join("session").join(format!("{key}.bitv"));
        let have = match api.api_dump_haves(id) {
            Ok((have, _)) => Some(have.as_raw_slice().to_vec()),
            // Still being checked: the list of the last run is on disk.
            Err(_) => tokio::fs::read(&have_file).await.ok(),
        };
        let opts = AddTorrentOptions {
            paused,
            overwrite: true,
            output_folder: Some(handle.output_folder().to_string_lossy().into_owned()),
            only_files: handle.only_files(),
            trackers: Some(
                handle
                    .shared()
                    .trackers
                    .iter()
                    .map(ToString::to_string)
                    .collect(),
            ),
            // The same peers again, so the download does not have to look for them.
            initial_peers: Some(
                api.api_peer_stats(id, Default::default())
                    .map(|snap| snap.peers.keys().filter_map(|a| a.parse().ok()).collect())
                    .unwrap_or_default(),
            ),
            ratelimits: self.limit_of(infohash),
            ..Default::default()
        };
        drop(handle);
        session
            .delete(id, false)
            .await
            .map_err(|e| failed(e.to_string()))?;
        if let Some(have) = have
            && let Err(e) = tokio::fs::write(&have_file, have).await
        {
            tracing::warn!(error = %e, "keeping the finished pieces failed; the files are checked again");
        }
        session
            .add_torrent(AddTorrent::from_bytes(bytes), Some(opts))
            .await
            .map(drop)
            .map_err(|e| failed(e.to_string()))
    }

    /// The pieces, peers and trackers of one torrent. Empty while it is not in the session.
    pub fn details(&self, infohash: &str) -> TorrentDetails {
        let (Ok(handle), Ok(session)) = (self.handle(infohash), self.session()) else {
            return TorrentDetails::default();
        };
        let private = self.is_private(infohash);
        let dht_nodes = session.get_dht().filter(|_| !private).map(|dht| {
            let stats = dht.stats();
            (stats.routing_table_size + stats.routing_table_size_v6) as u32
        });
        let api = librqbit::api::Api::new(session, None);
        let id: TorrentIdOrHash = handle.info_hash().into();
        let pieces = api.api_dump_haves(id).ok().and_then(|(have, total)| {
            let have: Vec<bool> = have.iter().by_vals().take(total as usize).collect();
            handle
                .with_metadata(|meta| {
                    let files: Vec<FileSpan> = meta
                        .file_infos
                        .iter()
                        .map(|file| FileSpan {
                            first: file.piece_range.start,
                            end: file.piece_range.end,
                            offset: file.offset_in_torrent,
                            len: file.len,
                        })
                        .collect();
                    piece_map(&have, meta.lengths().default_piece_length(), &files)
                })
                .ok()
        });
        let mut peers: Vec<PeerInfo> = api
            .api_peer_stats(id, Default::default())
            .map(|snap| {
                snap.peers
                    .into_iter()
                    .map(|(address, peer)| PeerInfo {
                        address,
                        client: peer.client_name,
                        down_bytes: peer.counters.fetched_bytes as i64,
                        up_bytes: peer.counters.uploaded_bytes as i64,
                        incoming: peer.counters.incoming_connections > 0,
                    })
                    .collect()
            })
            .unwrap_or_default();
        peers.sort_by(|a, b| {
            (b.down_bytes + b.up_bytes)
                .cmp(&(a.down_bytes + a.up_bytes))
                .then_with(|| a.address.cmp(&b.address))
        });
        peers.truncate(MAX_LISTED_PEERS);
        let mut trackers: Vec<String> = handle
            .shared()
            .trackers
            .iter()
            .map(ToString::to_string)
            .collect();
        trackers.sort_unstable();
        TorrentDetails {
            magnet: String::new(),
            folder: None,
            pieces,
            peers,
            trackers,
            dht_nodes,
            private,
            ..TorrentDetails::default()
        }
    }

    /// Reads a file while it arrives (F120). The pieces after its position are asked for first.
    pub async fn stream(
        &self,
        infohash: &str,
        index: usize,
    ) -> Result<Box<dyn super::arriving::Stream>, IpcError> {
        let opened = self.handle(infohash)?.stream(index).await;
        let stream = opened.map_err(|e| IpcError::new("torrent_stream", e.to_string()))?;
        Ok(Box::new(stream))
    }

    pub fn parts_of(&self, infohash: &str, index: usize) -> Vec<(f64, f64)> {
        let (Ok(handle), Ok(session)) = (self.handle(infohash), self.session()) else {
            return Vec::new();
        };
        let api = librqbit::api::Api::new(session, None);
        let Ok((have, _)) = api.api_dump_haves(handle.info_hash().into()) else {
            return Vec::new();
        };
        handle
            .with_metadata(|meta| {
                let file = meta.file_infos.get(index)?;
                let span = FileSpan {
                    first: file.piece_range.start,
                    end: file.piece_range.end,
                    offset: file.offset_in_torrent,
                    len: file.len,
                };
                let here = |piece: u32| have.get(piece as usize).is_some_and(|have| *have);
                Some(parts(here, meta.lengths().default_piece_length(), &span))
            })
            .ok()
            .flatten()
            .unwrap_or_default()
    }

    pub async fn set_files(&self, infohash: &str, selected: &[usize]) -> Result<(), IpcError> {
        let _op = self.op.lock().await;
        let handle = self.handle(infohash)?;
        let set: HashSet<usize> = selected.iter().copied().collect();
        self.session()?
            .update_only_files(&handle, &set)
            .await
            .map_err(|e| IpcError::new("torrent_set_files", e.to_string()))
    }

    pub fn contains(&self, infohash: &str) -> bool {
        self.handle(infohash).is_ok()
    }

    pub fn infohashes(&self) -> Vec<String> {
        let Ok(session) = self.session() else {
            return Vec::new();
        };
        session.with_torrents(|iter| {
            iter.map(|(_, handle)| handle.info_hash().as_string())
                .collect()
        })
    }

    pub fn stats(&self, infohash: &str) -> Option<BackendStats> {
        let handle = self.handle(infohash).ok()?;
        let s = handle.stats();
        let (download_bps, upload_bps, peers, seeds) = match &s.live {
            Some(l) => (
                l.download_speed.as_bytes() as i64,
                l.upload_speed.as_bytes() as i64,
                l.snapshot.peer_stats.live,
                l.snapshot.peer_stats.live_seeders,
            ),
            None => (0, 0, 0, 0),
        };
        Some(BackendStats {
            progress_bytes: s.progress_bytes as i64,
            total_bytes: s.total_bytes as i64,
            uploaded_bytes: s.uploaded_bytes as i64,
            download_bps,
            upload_bps,
            peers,
            seeds,
            finished: s.finished,
            checking: handle
                .with_state(|state| matches!(state, ManagedTorrentState::Initializing(_))),
            file_progress: s.file_progress.iter().map(|b| *b as i64).collect(),
        })
    }

    /// Sum of per-peer `incoming_connections` on live torrents.
    /// ponytail: walks every peer row once a second. Ceiling: a large swarm.
    /// Upgrade path: a session-level inbound counter.
    pub fn inbound_connections(&self) -> u64 {
        let Ok(session) = self.session() else {
            return 0;
        };
        let hashes: Vec<_> = session
            .with_torrents(|torrents| torrents.map(|(_, handle)| handle.info_hash()).collect());
        let api = librqbit::api::Api::new(session, None);
        hashes
            .into_iter()
            .map(|hash| inbound_for(&api, hash.into()))
            .sum()
    }

    /// Reads the info-dict `private` bit from a live torrent (F103 `seedPrivate`).
    /// The `.torrent` of a magnet whose file list came in, trackers included.
    pub fn torrent_file(&self, infohash: &str) -> Option<Vec<u8>> {
        let kept = self.resolved.lock();
        let resolved = kept.get(&infohash.to_ascii_lowercase())?;
        Some(resolved.torrent_bytes.clone())
    }

    /// Why librqbit gave up on a torrent: a file that is gone or was changed, a full disk.
    pub fn failure(&self, infohash: &str) -> Option<String> {
        self.handle(infohash).ok()?.with_state(|state| match state {
            ManagedTorrentState::Error(e) => Some(e.to_string()),
            _ => None,
        })
    }

    /// Leaves the note librqbit leaves itself once it checked a torrent: every piece is here. It still tries some of
    /// them, at least one of each file, and reads everything when one is wrong or it cannot use the note.
    pub fn trust(&self, infohash: &str, pieces: usize) {
        let mut bits = vec![0xff_u8; pieces.div_ceil(8)];
        if let Some(last) = bits.last_mut().filter(|_| !pieces.is_multiple_of(8)) {
            *last = 0xff << (8 - pieces % 8);
        }
        let note = self
            .app_data
            .join("session")
            .join(format!("{infohash}.bitv"));
        if let Err(e) = std::fs::write(note, bits) {
            tracing::debug!(error = %e, "a new torrent will be read again");
        }
    }

    pub fn is_private(&self, infohash: &str) -> bool {
        self.handle(infohash)
            .ok()
            .and_then(|handle| handle.with_metadata(|m| m.info.info().private).ok())
            .unwrap_or(false)
    }

    /// Peers refused by the session blocklist this process (incoming + outgoing).
    pub fn blocked_peers(&self) -> u64 {
        let Ok(session) = self.session() else {
            return 0;
        };
        let snap = session.stats_snapshot();
        snap.counters.blocked_incoming + snap.counters.blocked_outgoing
    }

    fn handle(&self, infohash: &str) -> Result<Handle, IpcError> {
        self.session()?
            .get(torrent_id(infohash)?)
            .ok_or_else(|| IpcError::new("not_found", format!("torrent `{infohash}` is not live")))
    }
}

fn is_live(handle: &Handle) -> bool {
    handle.with_state(|state| matches!(state, ManagedTorrentState::Live(_)))
}

/// Starts a torrent that a look just before found not running.
///
/// Trap: when a file check ends, librqbit starts the torrent by itself, also between that look and this
/// call. The torrent runs then, and librqbit calls the start an error: an add failed with "torrent is
/// already live" that way.
async fn start(session: &Arc<Session>, handle: &Handle) -> Result<(), IpcError> {
    match session.unpause(handle).await {
        Err(e) if !is_live(handle) => Err(IpcError::new("torrent_resume", e.to_string())),
        _ => Ok(()),
    }
}

fn is_stopped(handle: &Handle) -> bool {
    handle.with_state(|state| {
        matches!(
            state,
            ManagedTorrentState::Paused(_) | ManagedTorrentState::Error(_)
        )
    })
}

/// Stops a torrent that a look just before found running, or in its file check.
///
/// Trap: a torrent added paused parks itself when its file check ends, also between that look and this
/// call. It is stopped then, and librqbit calls the stop an error.
async fn stop(session: &Arc<Session>, handle: &Handle) -> Result<(), IpcError> {
    match session.pause(handle).await {
        Err(e) if !is_stopped(handle) => Err(IpcError::new("torrent_pause", e.to_string())),
        _ => Ok(()),
    }
}

/// True for a torrent that was resumed during its file check, once the check has ended: librqbit leaves
/// it stopped, and [`start_after_check`] starts it.
///
/// Trap: to librqbit this torrent is not paused. A pause that leaves it like this is lost: the wait
/// starts it, a new speed limit starts it, and so does the next run of the app.
fn is_parked(handle: &Handle) -> bool {
    !handle.is_paused()
        && handle.with_state(|state| matches!(state, ManagedTorrentState::Paused(_)))
}

/// A torrent added paused parks itself when its file check ends, even if it was resumed during
/// the check. This starts it then, unless something paused it again in the meantime.
///
/// Trap: it looks and starts with `op` held, as every pause does. Without it a pause that came between
/// the look and the start was lost.
async fn start_after_check(session: Arc<Session>, op: Arc<tokio::sync::Mutex<()>>, handle: Handle) {
    loop {
        {
            let _op = op.lock().await;
            if is_parked(&handle) {
                if let Err(e) = start(&session, &handle).await {
                    tracing::warn!(error = %e.message, "starting a torrent after its file check failed");
                }
                return;
            }
            let checking =
                handle.with_state(|state| matches!(state, ManagedTorrentState::Initializing(_)));
            if handle.is_paused() || !checking {
                return;
            }
        }
        tokio::time::sleep(CHECK_POLL).await;
    }
}

/// Where one file lies in the torrent.
struct FileSpan {
    first: u32,
    end: u32,
    offset: u64,
    len: u64,
}

/// Which parts of a file are here, both ends 0 to 1.
fn parts(here: impl Fn(u32) -> bool, piece_bytes: u32, file: &FileSpan) -> Vec<(f64, f64)> {
    let len = file.len.max(1) as f64;
    let at = |piece: u32| {
        let byte = (u64::from(piece) * u64::from(piece_bytes)).saturating_sub(file.offset);
        (byte as f64 / len).min(1.0)
    };
    let mut parts: Vec<(f64, f64)> = Vec::new();
    for piece in (file.first..file.end).filter(|piece| here(*piece)) {
        let (from, to) = (at(piece), at(piece + 1));
        match parts.last_mut() {
            Some(last) if last.1 >= from => last.1 = to,
            _ => parts.push((from, to)),
        }
    }
    parts
}

fn piece_map(have: &[bool], piece_bytes: u32, files: &[FileSpan]) -> PieceMap {
    let total = have.len() as u32;
    let pieces_per_cell = total.div_ceil(MAX_PIECE_CELLS).max(1);
    let here = |pieces: &[bool]| pieces.iter().filter(|have| **have).count();
    let files = files
        .iter()
        .zip(0..)
        .map(|(file, index)| {
            let run = have
                .get(file.first as usize..file.end as usize)
                .map_or(0, |pieces| pieces.iter().take_while(|have| **have).count());
            // The first piece can start in the file before this one, and the last can end in the next.
            let reached = (u64::from(file.first) + run as u64) * u64::from(piece_bytes);
            PieceFile {
                index,
                first_piece: file.first,
                end_piece: file.end,
                ready_bytes: reached.saturating_sub(file.offset).min(file.len) as i64,
            }
        })
        .collect();
    PieceMap {
        total,
        have: here(have) as u32,
        piece_bytes,
        pieces_per_cell,
        cells: have
            .chunks(pieces_per_cell as usize)
            .map(|pieces| (here(pieces) * 100 / pieces.len()) as u8)
            .collect(),
        files,
    }
}

fn inbound_for(api: &librqbit::api::Api, id: librqbit::api::TorrentIdOrHash) -> u64 {
    // "all" keeps a peer who already disconnected, so a connection between ticks is still visible.
    let filter: librqbit::http_api_types::PeerStatsFilter =
        serde_json::from_str(r#"{"state":"all"}"#).unwrap_or_default();
    let Ok(snap) = api.api_peer_stats(id, filter) else {
        return 0;
    };
    snap.peers
        .values()
        .map(|peer| u64::from(peer.counters.incoming_connections))
        .sum()
}

fn torrent_id(infohash: &str) -> Result<TorrentIdOrHash, IpcError> {
    TorrentIdOrHash::parse(infohash)
        .map_err(|_| IpcError::new("not_found", format!("torrent `{infohash}` is not live")))
}

/// Reads the torrent source into an owned `AddTorrent` so no lifetime leaks out.
fn build_add(src: &AddSource) -> Result<AddTorrent<'static>, IpcError> {
    match src {
        AddSource::Magnet(m) => Ok(AddTorrent::from_url(m.clone())),
        AddSource::TorrentFile(p) => {
            let bytes =
                std::fs::read(p).map_err(|e| IpcError::new("torrent_file", e.to_string()))?;
            Ok(AddTorrent::from_bytes(bytes))
        }
    }
}

fn metadata_from_list_only(r: &ListOnlyResponse) -> TorrentMetadata {
    let infohash = r.info_hash.as_string();
    let name = r
        .info
        .name()
        .map(|n| n.into_owned())
        .unwrap_or_else(|| infohash.clone());
    let total_bytes = r.info.lengths().total_length() as i64;
    let files = r
        .info
        .iter_file_details()
        .enumerate()
        .map(|(index, d)| MetaFile {
            index: index as u32,
            path: d.filename.to_string(),
            size_bytes: d.len as i64,
            // Padding only lines files up with pieces. It never reaches the disk.
            selected: !d.attrs().padding,
        })
        .collect();
    TorrentMetadata {
        infohash,
        name,
        total_bytes,
        files,
        private: r.info.info().private,
    }
}

async fn open_session(
    app_data: &Path,
    downloads: &Downloads,
    listen_cfg: &ListenCfg,
    shared: &SharedFiles,
) -> Result<Arc<Session>, IpcError> {
    // On Windows this keeps incoming peers on the adapter; elsewhere `bind_device_name` does.
    let listen_ip = match (&listen_cfg.bind, &listen_cfg.adapter) {
        (Some(_), adapter) if cfg!(windows) => adapter
            .as_ref()
            .and_then(AdapterId::ip)
            .ok_or_else(adapter_down)?,
        _ => Ipv6Addr::UNSPECIFIED.into(),
    };
    let session_dir = app_data.join("session");
    std::fs::create_dir_all(&session_dir).map_err(io)?;
    let output = disk::incomplete_root(app_data);
    std::fs::create_dir_all(&output).map_err(io)?;
    let blocklist_url = match &listen_cfg.blocklist {
        Some(key) => Some(
            url::Url::from_file_path(&key.path)
                .map_err(|()| IpcError::new("bad_blocklist", "blocklist path is not absolute"))?
                .to_string(),
        ),
        None => None,
    };
    // The default file is shared by every rqbit app of this user, and so is the port stored in it:
    // a second app, or a dev build beside the installed one, could not open its session.
    let dht_file = session_dir.join("dht.json");
    let opts = SessionOptions {
        dht: listen_cfg.dht.then(|| DhtSessionConfig {
            persistence: Some(DhtPersistenceConfig {
                config_filename: Some(dht_file),
                ..Default::default()
            }),
            ..Default::default()
        }),
        disable_local_service_discovery: !listen_cfg.dht,
        peer_limit: Some(listen_cfg.max_peers),
        persistence: Some(SessionPersistenceConfig::Json {
            folder: Some(session_dir),
        }),
        fastresume: true,
        listen: Some(ListenerOptions {
            listen_addr: (listen_ip, listen_cfg.port).into(),
            enable_upnp_port_forwarding: listen_cfg.upnp,
            ..Default::default()
        }),
        ratelimits: LimitsConfig {
            download_bps: kib_to_bps(downloads.limit_down_kbps),
            upload_bps: kib_to_bps(downloads.limit_up_kbps),
        },
        // librqbit refuses to open with this on Windows; see `close_if_adapter_lost`.
        bind_device_name: listen_cfg.bind.clone().filter(|_| !cfg!(windows)),
        connect: listen_cfg
            .proxy_url
            .clone()
            .map(|proxy_url| ConnectionOptions {
                proxy_url: Some(proxy_url),
                ..Default::default()
            }),
        blocklist_url,
        default_storage_factory: Some(shared.storage()),
        ..Default::default()
    };
    Session::new_with_opts(output, opts)
        .await
        .map_err(|e| IpcError::new("torrent_session", e.to_string()))
}

fn adapter_down() -> IpcError {
    IpcError::new("torrent_session", "the chosen network adapter is down")
}

/// Settings store down/up limits in KiB/s; librqbit's rate limiter wants bytes/s.
/// ponytail: KiB/s is the assumed unit for `limit_*_kbps`; `0`/absent means unlimited.
fn kib_to_bps(kib: Option<i64>) -> Option<NonZeroU32> {
    let kib = kib?;
    if kib <= 0 {
        return None;
    }
    let bps = (kib as u64).saturating_mul(1024).min(u32::MAX as u64) as u32;
    NonZeroU32::new(bps)
}

fn io(e: std::io::Error) -> IpcError {
    IpcError::new("torrent_session", e.to_string())
}
#[cfg(test)]
mod tests {
    use super::*;

    fn bound_to(adapter: &str) -> Downloads {
        serde_json::from_value(serde_json::json!({
            "maxActive": 3, "seedRatio": 1.0, "seedHours": 48, "upnp": false,
            "bindInterface": adapter, "killSwitch": true,
        }))
        .unwrap()
    }

    fn loopback() -> String {
        if_addrs::get_if_addrs()
            .unwrap()
            .into_iter()
            .find(|iface| iface.is_loopback())
            .unwrap()
            .name
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn a_lost_adapter_closes_the_session_until_it_is_back() {
        let dir = tempfile::tempdir().unwrap();
        let downloads = bound_to(&loopback());
        let backend =
            LiveBackend::new(dir.path(), &downloads, None, None, SharedFiles::default()).await;
        let session = backend.session().unwrap();
        assert!(session.listen_addr().unwrap().ip().is_loopback());
        assert!(!backend.close_if_adapter_lost().await);

        backend.listen.lock().bind = Some("no-such-vpn".into());
        assert!(backend.close_if_adapter_lost().await);
        assert!(!backend.is_open());
        assert!(
            session
                .get_dht()
                .unwrap()
                .cancellation_token()
                .is_cancelled()
        );
        // Saving settings meanwhile is no error and opens nothing.
        let gone = bound_to("no-such-vpn");
        assert!(!backend.apply_listen(&gone, None, None).await.unwrap());
        assert!(!backend.is_open());

        backend.listen.lock().bind = Some(loopback());
        assert!(backend.adapter_changed());
        assert!(backend.apply_listen(&downloads, None, None).await.unwrap());
        assert!(backend.is_open() && !backend.adapter_changed());
    }

    #[cfg(windows)]
    #[test]
    fn windows_accepts_the_route_watch() {
        guard::watch_routes().unwrap();
    }

    #[test]
    fn the_parts_of_a_file_say_where_its_holes_are() {
        // It begins in the middle of piece 2 and ends in piece 6; a piece is 10 bytes.
        let file = FileSpan {
            first: 2,
            end: 7,
            offset: 25,
            len: 40,
        };
        let of = |have: &[u32]| parts(|piece| have.contains(&piece), 10, &file);
        assert_eq!(of(&[]), []);
        assert_eq!(of(&[2, 3, 4, 5, 6]), [(0.0, 1.0)]);
        assert_eq!(of(&[2, 3, 6]), [(0.0, 0.375), (0.875, 1.0)]);
        // The neighbours do not count.
        assert_eq!(of(&[0, 1, 7]), []);
    }

    #[test]
    fn the_piece_map_folds_long_torrents_and_finds_what_can_play() {
        let span = |first, end, offset, len| FileSpan {
            first,
            end,
            offset,
            len,
        };
        // Two files that share piece 2. Piece 3 is missing.
        let files = [span(0, 3, 0, 25), span(2, 5, 25, 25)];
        let map = piece_map(&[true, true, true, false, true], 10, &files);
        assert_eq!((map.total, map.have, map.pieces_per_cell), (5, 4, 1));
        assert_eq!(map.cells, vec![100, 100, 100, 0, 100]);
        assert_eq!(map.files[0].ready_bytes, 25);
        assert_eq!(map.files[1].ready_bytes, 5);

        let mut long = vec![false; 4000];
        long[0] = true;
        let map = piece_map(&long, 10, &[]);
        assert_eq!((map.pieces_per_cell, map.cells.len()), (3, 1334));
        assert_eq!(map.cells[0], 33);
        assert!(piece_map(&[], 10, &[]).cells.is_empty());
    }

    #[tokio::test]
    async fn a_missing_adapter_keeps_the_session_closed() {
        let dir = tempfile::tempdir().unwrap();
        let backend = LiveBackend::new(
            dir.path(),
            &bound_to("no-such-vpn"),
            None,
            None,
            SharedFiles::default(),
        )
        .await;
        assert!(!backend.is_open());
        assert!(!backend.adapter_changed());
    }

    #[tokio::test]
    async fn a_session_reopens_when_its_adapter_comes_back_different() {
        let dir = tempfile::tempdir().unwrap();
        let downloads = bound_to(&loopback());
        let backend =
            LiveBackend::new(dir.path(), &downloads, None, None, SharedFiles::default()).await;
        assert!(backend.is_open() && !backend.adapter_changed());
        backend.listen.lock().adapter = None;
        assert!(backend.adapter_changed());
        assert!(backend.apply_listen(&downloads, None, None).await.unwrap());
        assert!(!backend.adapter_changed());
    }

    #[tokio::test]
    async fn a_session_that_cannot_open_is_retried() {
        let dir = tempfile::tempdir().unwrap();
        let downloads: Downloads = serde_json::from_value(serde_json::json!({
            "maxActive": 3, "seedRatio": 1.0, "seedHours": 48, "upnp": false,
        }))
        .unwrap();
        // A file where the session folder belongs makes the open fail on every OS.
        let blocked = dir.path().join("session");
        std::fs::write(&blocked, b"").unwrap();

        let backend =
            LiveBackend::new(dir.path(), &downloads, None, None, SharedFiles::default()).await;
        assert!(!backend.is_open());
        let hash = "a".repeat(40);
        assert_eq!(
            backend.pause(&hash).await.unwrap_err().code,
            "torrent_session"
        );

        // The same settings open it once the cause is gone.
        std::fs::remove_file(&blocked).unwrap();
        assert!(backend.apply_listen(&downloads, None, None).await.unwrap());
        assert!(backend.is_open());
        assert!(!backend.apply_listen(&downloads, None, None).await.unwrap());
    }

    #[tokio::test]
    async fn two_sessions_can_run_side_by_side() {
        let (a, b) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let downloads: Downloads = serde_json::from_value(serde_json::json!({
            "maxActive": 3, "seedRatio": 1.0, "seedHours": 48, "upnp": false,
        }))
        .unwrap();
        let first =
            LiveBackend::new(a.path(), &downloads, None, None, SharedFiles::default()).await;
        let second =
            LiveBackend::new(b.path(), &downloads, None, None, SharedFiles::default()).await;
        assert!(first.is_open() && second.is_open());
    }

    #[tokio::test]
    async fn a_magnet_without_peers_does_not_block_other_calls() {
        let dir = tempfile::tempdir().unwrap();
        let downloads: Downloads = serde_json::from_value(serde_json::json!({
            "maxActive": 3, "seedRatio": 1.0, "seedHours": 48, "upnp": false,
        }))
        .unwrap();
        let backend =
            LiveBackend::new(dir.path(), &downloads, None, None, SharedFiles::default()).await;
        let hash = "a".repeat(40);
        let magnet = AddSource::Magnet(format!("magnet:?xt=urn:btih:{hash}"));
        let looking = backend.inspect(&magnet);
        let paused = async {
            tokio::time::sleep(Duration::from_millis(100)).await;
            tokio::time::timeout(Duration::from_secs(2), backend.pause(&hash)).await
        };
        tokio::select! {
            _ = looking => panic!("nobody seeds this hash"),
            result = paused => assert_eq!(result.unwrap().unwrap_err().code, "not_found"),
        }
    }

    #[tokio::test]
    async fn a_new_speed_limit_keeps_the_pieces_and_the_pause() {
        let dir = tempfile::tempdir().unwrap();
        let files = dir.path().join("files");
        std::fs::create_dir_all(&files).unwrap();
        std::fs::write(files.join("x.mkv"), vec![7u8; 8 << 20]).unwrap();
        let made = librqbit::create_torrent(
            &files.join("x.mkv"),
            librqbit::CreateTorrentOptions::default(),
            &librqbit::spawn_utils::BlockingSpawner::new(1),
        )
        .await
        .unwrap();
        let file = dir.path().join("x.torrent");
        std::fs::write(&file, made.as_bytes().unwrap()).unwrap();
        let hash = made.info_hash().as_string();
        let downloads: Downloads = serde_json::from_value(serde_json::json!({
            "maxActive": 3, "seedRatio": 1.0, "seedHours": 48, "upnp": false,
        }))
        .unwrap();
        let backend =
            LiveBackend::new(dir.path(), &downloads, None, None, SharedFiles::default()).await;
        let source = AddSource::TorrentFile(file);
        let meta = backend.inspect(&source).await.unwrap();
        backend
            .add(&source, &meta, &files, None, true)
            .await
            .unwrap();
        let checked = || async {
            let handle = backend.handle(&hash).unwrap();
            handle.wait_until_initialized().await.unwrap();
        };
        checked().await;
        let before = backend.details(&hash).pieces.unwrap();
        assert!(before.total > 0 && before.have == before.total);
        assert_eq!(before.files[0].ready_bytes, 8 << 20);

        // The limit writes the list of finished pieces back itself.
        let bitv = dir.path().join("session").join(format!("{hash}.bitv"));
        std::fs::remove_file(&bitv).unwrap();
        backend.set_limit(&hash, Some(512)).await.unwrap();
        assert!(bitv.is_file());
        checked().await;
        let handle = backend.handle(&hash).unwrap();
        assert!(handle.is_paused());
        assert_eq!(
            backend.details(&hash).pieces.unwrap().have,
            before.have,
            "the pieces were not kept"
        );
        assert_eq!(
            backend.limit_of(&hash).download_bps,
            NonZeroU32::new(512 * 1024)
        );
        backend.set_limit(&hash, None).await.unwrap();
        assert_eq!(backend.limit_of(&hash).download_bps, None);
        assert!(backend.contains(&hash));
        // A torrent that is not in the session only remembers its limit.
        backend.set_limit(&"b".repeat(40), Some(1)).await.unwrap();

        // At the start the limits are known at once, before any torrent is put back.
        backend.restore_limits(vec![(hash.to_ascii_uppercase(), 256)]);
        assert_eq!(
            backend.limit_of(&hash).download_bps,
            NonZeroU32::new(256 * 1024)
        );
        // And the torrent comes back with its limit and its pieces, while nobody waits for it.
        std::fs::remove_file(&bitv).unwrap();
        for _ in 0..200 {
            if bitv.is_file() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
        assert!(bitv.is_file(), "the torrent was not put back");
    }

    /// A session with one torrent whose file is whole on disk. `paused` is how it was added.
    async fn with_one(dir: &Path, paused: bool) -> (LiveBackend, Handle) {
        let files = dir.join("files");
        std::fs::create_dir_all(&files).unwrap();
        std::fs::write(files.join("x.mkv"), vec![7u8; 1 << 20]).unwrap();
        let made = librqbit::create_torrent(
            &files.join("x.mkv"),
            librqbit::CreateTorrentOptions::default(),
            &librqbit::spawn_utils::BlockingSpawner::new(1),
        )
        .await
        .unwrap();
        let file = dir.join("x.torrent");
        std::fs::write(&file, made.as_bytes().unwrap()).unwrap();
        let downloads: Downloads = serde_json::from_value(serde_json::json!({
            "maxActive": 3, "seedRatio": 1.0, "seedHours": 48, "upnp": false,
        }))
        .unwrap();
        let backend = LiveBackend::new(dir, &downloads, None, None, SharedFiles::default()).await;
        let source = AddSource::TorrentFile(file);
        let meta = backend.inspect(&source).await.unwrap();
        backend
            .add(&source, &meta, &files, None, paused)
            .await
            .unwrap();
        let handle = backend.handle(&made.info_hash().as_string()).unwrap();
        (backend, handle)
    }

    /// Waits until librqbit has moved the torrent there by itself.
    async fn until(handle: &Handle, there: fn(&ManagedTorrentState) -> bool) {
        let moved = async {
            while !handle.with_state(there) {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        };
        tokio::time::timeout(Duration::from_secs(10), moved)
            .await
            .expect("the torrent never got there");
    }

    #[tokio::test]
    async fn a_torrent_that_started_by_itself_is_not_an_error_to_start() {
        let dir = tempfile::tempdir().unwrap();
        let (backend, handle) = with_one(dir.path(), false).await;
        // As if the file check ended right after `resume` looked.
        until(&handle, |state| {
            matches!(state, ManagedTorrentState::Live(_))
        })
        .await;
        start(&backend.session().unwrap(), &handle).await.unwrap();
        assert!(is_live(&handle) && !handle.is_paused());
    }

    #[tokio::test]
    async fn a_torrent_that_parked_by_itself_is_not_an_error_to_stop() {
        let dir = tempfile::tempdir().unwrap();
        let (backend, handle) = with_one(dir.path(), true).await;
        // As if the file check ended right after `pause` looked.
        until(&handle, |state| {
            matches!(state, ManagedTorrentState::Paused(_))
        })
        .await;
        stop(&backend.session().unwrap(), &handle).await.unwrap();
        assert!(is_stopped(&handle) && handle.is_paused());
    }

    /// A torrent that was resumed during its file check, after the check: librqbit has parked it.
    async fn parked() -> (tempfile::TempDir, LiveBackend, Handle) {
        for _ in 0..10 {
            let dir = tempfile::tempdir().unwrap();
            let (backend, handle) = with_one(dir.path(), true).await;
            // What `resume` does, without the wait that starts it later.
            let session = backend.session().unwrap();
            session.unpause(&handle).await.unwrap();
            until(&handle, |state| {
                !matches!(state, ManagedTorrentState::Initializing(_))
            })
            .await;
            // A check that ended before the resume leaves it running: once more then.
            if is_parked(&handle) {
                return (dir, backend, handle);
            }
        }
        panic!("the file check ended before the resume, ten times");
    }

    #[tokio::test]
    async fn a_pause_right_after_the_file_check_is_not_lost() {
        let (_dir, backend, handle) = parked().await;
        let hash = handle.info_hash().as_string();
        backend.pause(&hash).await.unwrap();
        // The wait looks after the pause, and finds nothing to start.
        let (session, op) = (backend.session().unwrap(), Arc::clone(&backend.op));
        start_after_check(session, op, handle).await;

        let now = backend.handle(&hash).unwrap();
        now.wait_until_initialized().await.unwrap();
        assert!(is_stopped(&now), "it runs");
        assert!(
            now.is_paused(),
            "librqbit starts it with the next run of the app"
        );
        let pieces = backend.details(&hash).pieces.unwrap();
        assert_eq!(pieces.have, pieces.total, "the pieces were not kept");
    }

    #[tokio::test]
    async fn the_start_after_a_file_check_waits_for_the_call_that_runs() {
        let (_dir, backend, handle) = parked().await;
        let running = backend.op.clone().lock_owned().await;
        let (session, op) = (backend.session().unwrap(), Arc::clone(&backend.op));
        let wait = tokio::spawn(start_after_check(session, op, Arc::clone(&handle)));
        tokio::time::sleep(Duration::from_millis(100)).await;
        assert!(is_parked(&handle), "it started during another call");
        drop(running);
        wait.await.unwrap();
        assert!(is_live(&handle));
    }

    #[tokio::test]
    async fn a_resume_during_the_file_check_still_starts_the_torrent() {
        let dir = tempfile::tempdir().unwrap();
        let files = dir.path().join("files");
        std::fs::create_dir_all(&files).unwrap();
        std::fs::write(files.join("x.mkv"), vec![7u8; 8 << 20]).unwrap();
        let made = librqbit::create_torrent(
            &files.join("x.mkv"),
            librqbit::CreateTorrentOptions::default(),
            &librqbit::spawn_utils::BlockingSpawner::new(1),
        )
        .await
        .unwrap();
        let file = dir.path().join("x.torrent");
        std::fs::write(&file, made.as_bytes().unwrap()).unwrap();
        let hash = made.info_hash().as_string();
        let downloads: Downloads = serde_json::from_value(serde_json::json!({
            "maxActive": 3, "seedRatio": 1.0, "seedHours": 48, "upnp": false,
        }))
        .unwrap();
        let backend =
            LiveBackend::new(dir.path(), &downloads, None, None, SharedFiles::default()).await;
        let source = AddSource::TorrentFile(file);
        let meta = backend.inspect(&source).await.unwrap();
        backend
            .add(&source, &meta, &files, None, true)
            .await
            .unwrap();
        backend.resume(&hash).await.unwrap();

        let handle = backend.handle(&hash).unwrap();
        let live = async {
            while !handle.with_state(|state| matches!(state, ManagedTorrentState::Live(_))) {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        };
        tokio::time::timeout(Duration::from_secs(10), live)
            .await
            .expect("the torrent never started");
        assert!(backend.stats(&hash).unwrap().finished);
    }
}
