use std::collections::HashMap;

use super::adapters::infohash_from_magnet;
use super::types::{RawRelease, SearchFilters, SearchHit, SourcePrefs};
use crate::settings::Mode;

/// What one source's sheet asks of its results.
pub struct SourceRules {
    pub prefs: SourcePrefs,
    /// `lang` of the source manifest, for titles that do not name a language.
    pub lang: String,
}

impl SourceRules {
    /// Trusted only and minimum seeders drop a row. A source that reports no seeders is let
    /// through, or the setting would hide all of it.
    fn allows(&self, r: &RawRelease) -> bool {
        (r.trusted || !self.prefs.trusted_only)
            && r.seeders.is_none_or(|n| n >= self.prefs.min_seeders)
    }

    /// Preferences only move a row: up for the quality and the groups, down below everything
    /// else for another language.
    fn rank(&self, title: &str, mode: Mode) -> i32 {
        let prefs = &self.prefs;
        if prefs.quality == "any" && prefs.groups.is_empty() && prefs.lang == "any" {
            return 0;
        }
        let parsed = crate::parse::parse(title, mode);
        let lower = title.to_lowercase();
        let quality = match prefs.quality.to_ascii_lowercase().as_str() {
            "any" => false,
            "4k" => parsed.resolution.as_deref() == Some("2160p"),
            "digital" => lower.contains("digital"),
            "scans" => lower.contains("scan"),
            want => resolution_matches(parsed.resolution.as_deref().unwrap_or(""), want),
        };
        let group = parsed.group.is_some_and(|g| {
            prefs
                .groups
                .iter()
                .any(|want| want.eq_ignore_ascii_case(&g))
        });
        let lang = parsed
            .subs_lang
            .as_deref()
            .and_then(title_lang)
            .unwrap_or(&self.lang);
        let other_lang =
            prefs.lang != "any" && matches!(lang, "en" | "es" | "ja") && lang != prefs.lang;
        i32::from(quality) + i32::from(group) - 4 * i32::from(other_lang)
    }
}

/// Language behind a `subs_lang` tag of the title parser.
fn title_lang(tag: &str) -> Option<&'static str> {
    let tag = tag.to_lowercase();
    if tag.contains("multi") {
        Some("multi")
    } else if tag.starts_with("eng") {
        Some("en")
    } else if tag.starts_with("j") {
        Some("ja")
    } else {
        None
    }
}

/// Fold a new batch of raw hits into the running merge maps (no full re-clone of prior raw).
pub fn fold_into(
    by_hash: &mut HashMap<String, SearchHit>,
    no_hash: &mut Vec<SearchHit>,
    raw: Vec<RawRelease>,
    filters: &SearchFilters,
    mode: Mode,
    rules: &SourceRules,
) {
    for r in raw {
        if !rules.allows(&r) || !passes_filters(&r, filters, mode) {
            continue;
        }
        let rank = rules.rank(&r.title, mode);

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
            rank,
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
                existing.rank = existing.rank.max(hit.rank);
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
        b.rank
            .cmp(&a.rank)
            .then(b.trusted.cmp(&a.trusted))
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
        fold_into(
            &mut by_hash,
            &mut no_hash,
            items,
            &filters,
            Mode::Anime,
            &rules(SourcePrefs::default()),
        );
        let hits = sorted_snapshot(&by_hash, &no_hash);
        assert_eq!(hits.len(), 1);
        assert!(hits[0].title.contains("1080p"));
        assert!(!hits[0].title.to_ascii_lowercase().contains("batch"));
    }

    fn rules(prefs: SourcePrefs) -> SourceRules {
        SourceRules {
            prefs,
            lang: "en".into(),
        }
    }

    fn titles(prefs: SourcePrefs, items: Vec<RawRelease>) -> Vec<String> {
        let (mut by_hash, mut no_hash) = (HashMap::new(), Vec::new());
        fold_into(
            &mut by_hash,
            &mut no_hash,
            items,
            &SearchFilters::default(),
            Mode::Anime,
            &rules(prefs),
        );
        sorted_snapshot(&by_hash, &no_hash)
            .into_iter()
            .map(|hit| hit.title)
            .collect()
    }

    #[test]
    fn source_prefs_rank_and_filter() {
        let best = "[SubsPlease] Show - 01 (1080p)";
        let items = || {
            vec![
                raw("[Other] Show - 01 (720p)", true, 500),
                raw(best, false, 10),
                raw("[Another] Show - 01 (480p)", false, 1),
            ]
        };
        // A preference reorders and hides nothing.
        let prefer = SourcePrefs {
            quality: "1080p".into(),
            groups: vec!["subsplease".into()],
            ..SourcePrefs::default()
        };
        let got = titles(prefer, items());
        assert_eq!((got.len(), got[0].as_str()), (3, best));

        let strict = SourcePrefs {
            min_seeders: 5,
            ..SourcePrefs::default()
        };
        assert_eq!(titles(strict, items()).len(), 2);
        let trusted = SourcePrefs {
            trusted_only: true,
            ..SourcePrefs::default()
        };
        assert_eq!(titles(trusted, items()).len(), 1);

        // Every title here is taken to be in the source's own language.
        let spanish = rules(SourcePrefs {
            lang: "es".into(),
            ..SourcePrefs::default()
        });
        assert!(spanish.rank(best, Mode::Anime) < 0);
    }
}
