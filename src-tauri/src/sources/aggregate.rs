use std::collections::HashMap;

use super::adapters::infohash_from_magnet;
use super::types::{RawRelease, SearchFilters, SearchHit};
use crate::settings::Mode;

/// Fold a new batch of raw hits into the running merge maps (no full re-clone of prior raw).
pub fn fold_into(
    by_hash: &mut HashMap<String, SearchHit>,
    no_hash: &mut Vec<SearchHit>,
    raw: Vec<RawRelease>,
    filters: &SearchFilters,
    mode: Mode,
) {
    for r in raw {
        if !passes_filters(&r, filters, mode) {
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
                if existing.source_id != hit.source_id && !existing.also_on.contains(&hit.source_id)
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
}

pub fn sorted_snapshot(
    by_hash: &HashMap<String, SearchHit>,
    no_hash: &[SearchHit],
) -> Vec<SearchHit> {
    let mut out: Vec<SearchHit> = by_hash.values().cloned().collect();
    out.extend(no_hash.iter().cloned());
    out.sort_by(|a, b| {
        b.trusted
            .cmp(&a.trusted)
            .then(b.seeders.unwrap_or(0).cmp(&a.seeders.unwrap_or(0)))
            .then(
                b.published_unix
                    .unwrap_or(0)
                    .cmp(&a.published_unix.unwrap_or(0)),
            )
    });
    out
}

fn passes_filters(r: &RawRelease, filters: &SearchFilters, mode: Mode) -> bool {
    if filters.trusted_only == Some(true) && !r.trusted {
        return false;
    }
    if let Some(min) = filters.min_seeders
        && r.seeders.unwrap_or(0) < min
    {
        return false;
    }
    let needs_parse =
        filters.resolution.is_some() || filters.group.is_some() || filters.batches.is_some();
    if !needs_parse {
        return true;
    }
    let parsed = crate::parse::parse(&r.title, mode);
    if let Some(ref want) = filters.resolution {
        let got = parsed.resolution.as_deref().unwrap_or("");
        if !resolution_matches(got, want) {
            return false;
        }
    }
    if let Some(ref want) = filters.group {
        match &parsed.group {
            Some(g) if g.eq_ignore_ascii_case(want) => {}
            _ => return false,
        }
    }
    if let Some(want_batch) = filters.batches
        && parsed.is_batch != want_batch
    {
        return false;
    }
    true
}

fn resolution_matches(got: &str, want: &str) -> bool {
    let g = got.trim_end_matches(['p', 'P']);
    let w = want.trim_end_matches(['p', 'P']);
    g.eq_ignore_ascii_case(w) || got.eq_ignore_ascii_case(want)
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

#[cfg(test)]
mod tests {
    use super::*;

    fn raw(title: &str, trusted: bool, seeders: u32) -> RawRelease {
        RawRelease {
            title: title.into(),
            magnet: None,
            torrent_url: None,
            infohash: Some(format!("{:040}", title.len())),
            size_bytes: None,
            seeders: Some(seeders),
            leechers: None,
            published_unix: None,
            trusted,
            remake: false,
            category: None,
            details_url: None,
            source_id: "t".into(),
        }
    }

    #[test]
    fn filters_resolution_group_and_batches() {
        let items = vec![
            raw("[SubsPlease] Show - 01 (1080p)", true, 10),
            raw("[Erai] Show - 01 (720p)", true, 5),
            raw("[SubsPlease] Show - 01-12 [Batch]", true, 20),
        ];
        let filters = SearchFilters {
            resolution: Some("1080".into()),
            group: Some("SubsPlease".into()),
            batches: Some(false),
            ..SearchFilters::default()
        };
        let mut by_hash = HashMap::new();
        let mut no_hash = Vec::new();
        fold_into(&mut by_hash, &mut no_hash, items, &filters, Mode::Anime);
        let hits = sorted_snapshot(&by_hash, &no_hash);
        assert_eq!(hits.len(), 1);
        assert!(hits[0].title.contains("1080p"));
        assert!(!hits[0].title.to_ascii_lowercase().contains("batch"));
    }
}
