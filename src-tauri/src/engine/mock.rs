//! In-memory backend for unit tests. Never touches the network or disk.

use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;

use parking_lot::Mutex;

use super::types::{AddSource, BackendStats, TorrentMetadata};
use crate::error::IpcError;

#[derive(Clone)]
struct MockTorrent {
    meta: TorrentMetadata,
    paused: bool,
    finished: bool,
    done_bytes: i64,
    /// Since it last started, like the real one.
    sent_bytes: i64,
    only_files: Option<Vec<usize>>,
}

#[derive(Default)]
struct MockInner {
    /// Metadata the test preloads, keyed by source (magnet string / file path).
    fixtures: HashMap<String, TorrentMetadata>,
    /// Added torrents keyed by infohash.
    torrents: HashMap<String, MockTorrent>,
    /// Every `remove` call, so tests can assert the `delete_files` flag.
    removals: Vec<(String, bool)>,
    /// Speed limits by infohash, in KiB/s.
    limits: HashMap<String, u32>,
    /// While set, `add` waits for it, like a magnet that is still looking for peers.
    refuses: bool,
    add_wait: Option<Arc<tokio::sync::Notify>>,
}

/// Test double for [`super::live::LiveBackend`].
#[derive(Clone, Default)]
pub struct MockBackend {
    inner: Arc<Mutex<MockInner>>,
}

fn key(src: &AddSource) -> String {
    match src {
        AddSource::Magnet(m) => m.clone(),
        AddSource::TorrentFile(p) => p.to_string_lossy().into_owned(),
    }
}

fn not_live() -> IpcError {
    IpcError::new("not_found", "torrent is not live")
}

impl MockBackend {
    /// Preloads the metadata `inspect` should return for a given source.
    pub fn add_fixture(&self, src: &AddSource, meta: TorrentMetadata) {
        self.inner.lock().fixtures.insert(key(src), meta);
    }

    pub fn add_magnet(&self, magnet: &str, meta: TorrentMetadata) {
        self.add_fixture(&AddSource::Magnet(magnet.to_string()), meta);
    }

    /// Makes every later `add` wait until the returned handle is notified.
    pub fn hold_adds(&self) -> Arc<tokio::sync::Notify> {
        let wait = Arc::new(tokio::sync::Notify::new());
        self.inner.lock().add_wait = Some(Arc::clone(&wait));
        wait
    }

    /// Every later `add` fails.
    pub fn refuse_adds(&self) {
        self.inner.lock().refuses = true;
    }

    /// What a torrent it holds was told to get.
    pub fn only_files(&self, infohash: &str) -> Option<Vec<usize>> {
        self.inner.lock().torrents.get(infohash)?.only_files.clone()
    }

    /// The `(infohash, delete_files)` of every `remove` call, in order.
    pub fn removals(&self) -> Vec<(String, bool)> {
        self.inner.lock().removals.clone()
    }

    /// Whether a torrent is currently held (not removed) and paused.
    pub fn is_paused(&self, infohash: &str) -> Option<bool> {
        self.inner.lock().torrents.get(infohash).map(|t| t.paused)
    }

    /// Pretends this much has arrived.
    pub fn set_done(&self, infohash: &str, done_bytes: i64) {
        if let Some(t) = self.inner.lock().torrents.get_mut(infohash) {
            t.done_bytes = done_bytes;
        }
    }

    /// Pretends this much was shared since it last started.
    pub fn set_sent(&self, infohash: &str, sent_bytes: i64) {
        if let Some(t) = self.inner.lock().torrents.get_mut(infohash) {
            t.sent_bytes = sent_bytes;
        }
    }

    pub fn limit(&self, infohash: &str) -> Option<u32> {
        self.inner.lock().limits.get(infohash).copied()
    }

    pub fn set_limit(&self, infohash: &str, kbps: Option<u32>) {
        let mut inner = self.inner.lock();
        // The real one has to start the torrent again for a new limit.
        if let Some(t) = inner.torrents.get_mut(infohash) {
            t.sent_bytes = 0;
        }
        match kbps {
            Some(kbps) => inner.limits.insert(infohash.to_string(), kbps),
            None => inner.limits.remove(infohash),
        };
    }

    pub async fn inspect(&self, src: &AddSource) -> Result<TorrentMetadata, IpcError> {
        self.inner
            .lock()
            .fixtures
            .get(&key(src))
            .cloned()
            .ok_or_else(|| IpcError::new("torrent_metadata", "no mock fixture for this source"))
    }

    pub async fn add(
        &self,
        src: &AddSource,
        meta: &TorrentMetadata,
        _output: &Path,
        only_files: Option<Vec<usize>>,
        paused: bool,
    ) -> Result<(), IpcError> {
        let _ = src;
        let wait = self.inner.lock().add_wait.clone();
        if let Some(wait) = wait {
            wait.notified().await;
        }
        if self.inner.lock().refuses {
            return Err(IpcError::new("torrent_add", "refused"));
        }
        self.inner.lock().torrents.insert(
            meta.infohash.clone(),
            MockTorrent {
                meta: meta.clone(),
                paused,
                finished: false,
                done_bytes: 0,
                sent_bytes: 0,
                only_files,
            },
        );
        Ok(())
    }

    pub async fn pause(&self, infohash: &str) -> Result<(), IpcError> {
        let mut inner = self.inner.lock();
        let t = inner.torrents.get_mut(infohash).ok_or_else(not_live)?;
        t.paused = true;
        t.sent_bytes = 0;
        Ok(())
    }

    pub async fn resume(&self, infohash: &str) -> Result<(), IpcError> {
        let mut inner = self.inner.lock();
        let t = inner.torrents.get_mut(infohash).ok_or_else(not_live)?;
        t.paused = false;
        Ok(())
    }

    pub async fn remove(&self, infohash: &str, delete_files: bool) -> Result<(), IpcError> {
        let mut inner = self.inner.lock();
        inner.torrents.remove(infohash);
        inner.removals.push((infohash.to_string(), delete_files));
        Ok(())
    }

    pub async fn set_files(&self, infohash: &str, selected: &[usize]) -> Result<(), IpcError> {
        if let Some(t) = self.inner.lock().torrents.get_mut(infohash) {
            t.only_files = Some(selected.to_vec());
        }
        Ok(())
    }

    pub fn contains(&self, infohash: &str) -> bool {
        self.inner.lock().torrents.contains_key(infohash)
    }

    pub fn stats(&self, infohash: &str) -> Option<BackendStats> {
        let inner = self.inner.lock();
        let t = inner.torrents.get(infohash)?;
        let total = t.meta.total_bytes;
        Some(BackendStats {
            progress_bytes: if t.finished { total } else { t.done_bytes },
            total_bytes: total,
            uploaded_bytes: t.sent_bytes,
            finished: t.finished,
            ..BackendStats::default()
        })
    }
}
