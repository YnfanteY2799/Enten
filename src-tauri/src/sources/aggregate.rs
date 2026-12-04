use std::collections::HashMap;

use super::adapters::infohash_from_magnet;
use super::types::{RawRelease, SearchFilters, SearchHit};

/// Merge by lower-case infohash. Items without infohash stay unmerged (per source).
pub fn aggregate(raw: Vec<RawRelease>, filters: &SearchFilters) -> Vec<SearchHit> {
    let mut by_hash: HashMap<String, SearchHit> = HashMap::new();
    let mut no_hash: Vec<SearchHit> = Vec::new();

    for r in raw {
        if filters.trusted_only == Some(true) && !r.trusted {
            continue;
        }
        if let Some(min) = filters.min_seeders
            && r.seeders.unwrap_or(0) < min
        {
            continue;
        }

        let hash = r
            .infohash
            .clone()
            .or_else(|| r.magnet.as_deref().and_then(infohash_from_magnet))
            .map(|h| h.to_ascii_lowercase());

        let hit = SearchHit {
            title: r.title,
            magnet: r.magnet,
            torrent_url: r.torrent_url,
            infohash: hash.clone(),
            size_bytes: r.size_bytes,
            seeders: r.seeders,
            leechers: r.leechers,
            published_unix: r.published_unix,
            trusted: r.trusted,
            remake: r.remake,
            category: r.category,
            details_url: r.details_url,
            source_id: r.source_id,
            also_on: Vec::new(),
            source_count: 1,
        };

        let Some(h) = hash else {
            no_hash.push(hit);
            continue;
        };

        match by_hash.get_mut(&h) {
            None => {
                by_hash.insert(h, hit);
            }
            Some(existing) => {
                if existing.source_id != hit.source_id
                    && !existing.also_on.contains(&hit.source_id)
                {
                    existing.also_on.push(hit.source_id.clone());
                    existing.source_count += 1;
                }
                existing.seeders = max_opt(existing.seeders, hit.seeders);
                existing.leechers = max_opt(existing.leechers, hit.leechers);
                existing.trusted = existing.trusted || hit.trusted;
                existing.published_unix = min_opt(existing.published_unix, hit.published_unix);
                if existing.magnet.is_none() {
                    existing.magnet = hit.magnet;
                }
                if existing.torrent_url.is_none() {
                    existing.torrent_url = hit.torrent_url;
                }
            }
        }
    }

    let mut out: Vec<SearchHit> = by_hash.into_values().collect();
    out.extend(no_hash);
    out.sort_by(|a, b| {
        b.trusted
            .cmp(&a.trusted)
            .then(b.seeders.unwrap_or(0).cmp(&a.seeders.unwrap_or(0)))
            .then(b.published_unix.unwrap_or(0).cmp(&a.published_unix.unwrap_or(0)))
    });
    out
}

fn max_opt(a: Option<u32>, b: Option<u32>) -> Option<u32> {
    match (a, b) {
        (Some(x), Some(y)) => Some(x.max(y)),
        (Some(x), None) => Some(x),
        (None, Some(y)) => Some(y),
        (None, None) => None,
    }
}

fn min_opt(a: Option<i64>, b: Option<i64>) -> Option<i64> {
    match (a, b) {
        (Some(x), Some(y)) => Some(x.min(y)),
        (Some(x), None) => Some(x),
        (None, Some(y)) => Some(y),
        (None, None) => None,
    }
}
