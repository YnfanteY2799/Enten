//! What a tracker said today. Kept in memory for a day: `series` only gets what the user chose, or a file is of.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use parking_lot::Mutex;

use super::media::Media;
use crate::settings::Mode;

/// The build doc's 24 h cache for anonymous lookups.
const CACHE_TTL: Duration = Duration::from_secs(24 * 60 * 60);
const CACHE_MAX: usize = 256;
/// F2 shows the top five candidates.
pub const PER_PAGE: usize = 5;

struct Cached {
    at: Instant,
    media: Vec<Media>,
}

/// Keyed by (is manga, normalized title): the two modes never share an answer.
#[derive(Default)]
pub struct Answers(Mutex<HashMap<(bool, String), Cached>>);

/// The cache key of everything with a name. A NUL never appears in a normalized title, so it cannot meet a search.
pub fn name_key(key: &str) -> String {
    format!("\u{0}name:{key}")
}

impl Answers {
    /// Cached results for a normalized title, if they are still fresh.
    pub fn cached(&self, mode: Mode, key: &str) -> Option<Vec<Media>> {
        self.0
            .lock()
            .get(&(mode == Mode::Manga, key.to_string()))
            .filter(|hit| hit.at.elapsed() < CACHE_TTL)
            .map(|hit| hit.media.clone())
    }

    /// Stores results under a normalized title. Also how tests stand in for the network.
    pub fn remember(&self, mode: Mode, key: &str, media: Vec<Media>) {
        let mut cache = self.0.lock();
        if cache.len() >= CACHE_MAX {
            cache.retain(|_, hit| hit.at.elapsed() < CACHE_TTL);
            if cache.len() >= CACHE_MAX
                && let Some(oldest) = cache
                    .iter()
                    .min_by_key(|(_, hit)| hit.at)
                    .map(|(k, _)| k.clone())
            {
                cache.remove(&oldest);
            }
        }
        cache.insert(
            (mode == Mode::Manga, key.to_string()),
            Cached {
                at: Instant::now(),
                media,
            },
        );
    }

    /// Stores everything with a name. Its first ones answer a search too, so a release got from there is not asked about again.
    pub fn remember_named(&self, mode: Mode, key: &str, media: Vec<Media>) {
        let first = media.iter().take(PER_PAGE).cloned().collect();
        self.remember(mode, key, first);
        self.remember(mode, &name_key(key), media);
    }

    /// One entry, when today's answers have it.
    pub fn cached_id(&self, mode: Mode, id: i64) -> Option<Media> {
        self.0
            .lock()
            .iter()
            .filter(|((manga, _), hit)| {
                *manga == (mode == Mode::Manga) && hit.at.elapsed() < CACHE_TTL
            })
            .flat_map(|(_, hit)| &hit.media)
            .find(|media| media.id == id)
            .cloned()
    }
}
