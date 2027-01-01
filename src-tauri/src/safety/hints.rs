use std::collections::HashMap;
use std::sync::Arc;

use parking_lot::Mutex;

use super::policy::TrustFlags;

/// How many infohashes we remember. One search over many sources can show a few thousand results, and all of them
/// must still be known when the user adds one. Past this, the half that was seen longest ago is forgotten.
const CAP: usize = 8192;

/// Trust flags observed while searching. `torrent_add` reads these so the webview
/// cannot set `trusted` itself. A pasted magnet that never appeared in a search
/// stays untrusted.
#[derive(Clone, Default)]
pub struct ReleaseHints {
    inner: Arc<Mutex<Seen>>,
}

#[derive(Default)]
struct Seen {
    /// The flags of an infohash, and the count of `clock` when it was seen last.
    flags: HashMap<String, (TrustFlags, u64)>,
    clock: u64,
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
        let flags = TrustFlags {
            trusted,
            remake,
            auto_download: false,
        };
        let mut seen = self.inner.lock();
        seen.clock += 1;
        let now = seen.clock;
        seen.flags.insert(key, (flags, now));
        if seen.flags.len() > CAP {
            // Half of them at once, so this is not done for every result that follows.
            let mut stamps: Vec<u64> = seen.flags.values().map(|(_, stamp)| *stamp).collect();
            let middle = stamps.len() / 2;
            let (_, cut, _) = stamps.select_nth_unstable(middle);
            let cut = *cut;
            seen.flags.retain(|_, (_, stamp)| *stamp >= cut);
        }
    }

    pub fn get(&self, infohash: &str) -> TrustFlags {
        self.inner
            .lock()
            .flags
            .get(&infohash.to_ascii_lowercase())
            .map(|(flags, _)| *flags)
            .unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_large_search_keeps_the_mark_of_every_result() {
        let hints = ReleaseHints::new();
        for n in 0..6000 {
            hints.record(&format!("hash{n}"), true, false);
        }
        assert!((0..6000).all(|n| hints.get(&format!("HASH{n}")).trusted));
    }

    #[test]
    fn what_was_seen_longest_ago_is_forgotten_first() {
        let hints = ReleaseHints::new();
        for n in 0..CAP {
            hints.record(&format!("hash{n}"), true, false);
        }
        // The first one is in the list of the search again.
        hints.record("hash0", true, false);
        hints.record("new", true, false);
        assert!(hints.get("new").trusted);
        assert!(hints.get("hash0").trusted);
        assert!(hints.get(&format!("hash{}", CAP - 1)).trusted);
        assert!(!hints.get("hash1").trusted);
        assert!(hints.inner.lock().flags.len() <= CAP);
    }
}
