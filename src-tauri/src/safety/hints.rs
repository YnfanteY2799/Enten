use std::collections::HashMap;
use std::sync::Arc;

use parking_lot::Mutex;

use super::policy::TrustFlags;

/// How many infohashes we remember. A search that outgrows this drops the oldest
/// arbitrary key. ponytail: not LRU. Ceiling: a few hundred hits per session.
const CAP: usize = 512;

/// Trust flags observed while searching. `torrent_add` reads these so the webview
/// cannot set `trusted` itself. A pasted magnet that never appeared in a search
/// stays untrusted.
#[derive(Clone, Default)]
pub struct ReleaseHints {
    inner: Arc<Mutex<HashMap<String, TrustFlags>>>,
}

impl ReleaseHints {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn record(&self, infohash: &str, trusted: bool, remake: bool) {
        if infohash.is_empty() {
            return;
        }
        let key = infohash.to_ascii_lowercase();
        let mut map = self.inner.lock();
        if map.len() >= CAP && !map.contains_key(&key) {
            if let Some(old) = map.keys().next().cloned() {
                map.remove(&old);
            }
        }
        map.insert(
            key,
            TrustFlags {
                trusted,
                remake,
                auto_download: false,
            },
        );
    }

    pub fn get(&self, infohash: &str) -> TrustFlags {
        self.inner
            .lock()
            .get(&infohash.to_ascii_lowercase())
            .copied()
            .unwrap_or_default()
    }
}
