use std::cell::LazyCell;
use std::collections::HashMap;
use std::ops::Deref;
use std::sync::LazyLock;

use regex::Regex;

use super::types::{RawRelease, SearchFilters, SearchHit, SourcePrefs};
use crate::engine::magnet::infohash_from_magnet;
use crate::parse::{Languages, ParsedRelease};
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
    fn rank(&self, title: &str, parsed: &impl Deref<Target = ParsedRelease>) -> i32 {
        let prefs = &self.prefs;
        if prefs.quality == "any" && prefs.groups.is_empty() && prefs.lang == "any" {
            return 0;
        }
        let lower = title.to_lowercase();
        let quality = match prefs.quality.to_ascii_lowercase().as_str() {
            "any" => false,
            "4k" => parsed.resolution.as_deref() == Some("2160p"),
            "digital" => lower.contains("digital"),
            "scans" => lower.contains("scan"),
            want => resolution_matches(parsed.resolution.as_deref().unwrap_or(""), want),
        };
        let group = parsed
            .group
            .as_ref()
            .is_some_and(|g| prefs.groups.iter().any(|want| want.eq_ignore_ascii_case(g)));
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

fn hash_of(r: &RawRelease) -> Option<String> {
    r.infohash
        .clone()
        .or_else(|| infohash_from_magnet(r.magnet.as_deref()?).ok())
        .map(|h| h.to_ascii_lowercase())
}

/// What tells two sources they list the same release: its infohash, and its name with only letters and digits kept, for a
/// source that gives no infohash. One in common is enough.
pub fn release_ids(r: &RawRelease) -> Vec<String> {
    let name = words(&r.title).collect::<String>();
    hash_of(r)
        .into_iter()
        .chain([format!("name:{name}")])
        .collect()
}

/// Whether a title has every word of `query`, in any order. For a feed that cannot be searched.
pub fn has_words(title: &str, query: &str) -> bool {
    let title: Vec<String> = words(title).collect();
    words(query).all(|wanted| title.contains(&wanted))
}

fn words(text: &str) -> impl Iterator<Item = String> + '_ {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(str::to_lowercase)
}

/// Fold a new batch of raw hits into the running merge maps (no full re-clone of prior raw).
/// Returns how many of them passed the source's rules and the filters, merged ones included.
pub fn fold_into(
    by_hash: &mut HashMap<String, SearchHit>,
    no_hash: &mut Vec<SearchHit>,
    raw: Vec<RawRelease>,
    filters: &SearchFilters,
    mode: Mode,
    rules: &SourceRules,
) -> usize {
    let mut kept = 0usize;
    for r in raw {
        if !rules.allows(&r) {
            continue;
        }
        // Read the first time the filters or the ranking ask, and only once for both.
        let parsed = LazyCell::new(|| crate::parse::parse(&r.title, mode));
        if !passes_filters(&r, &parsed, filters, mode, &rules.lang) {
            continue;
        }
        kept += 1;
        let rank = rules.rank(&r.title, &parsed);

        let hash = hash_of(&r);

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
                // `None` is less than any number.
                existing.seeders = existing.seeders.max(hit.seeders);
                existing.leechers = existing.leechers.max(hit.leechers);
                existing.rank = existing.rank.max(hit.rank);
                existing.trusted = existing.trusted || hit.trusted;
                existing.published_unix = [existing.published_unix, hit.published_unix]
                    .into_iter()
                    .flatten()
                    .min();
                if existing.magnet.is_none() {
                    existing.magnet = hit.magnet;
                }
                if existing.torrent_url.is_none() {
                    existing.torrent_url = hit.torrent_url;
                }
            }
        }
    }
    kept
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

fn passes_filters(
    r: &RawRelease,
    parsed: &impl Deref<Target = ParsedRelease>,
    filters: &SearchFilters,
    mode: Mode,
    source_lang: &str,
) -> bool {
    if filters.trusted_only == Some(true) && !r.trusted {
        return false;
    }
    if let Some(min) = filters.min_seeders
        && r.seeders.unwrap_or(0) < min
    {
        return false;
    }
    if filters.wants_language() {
        let langs = crate::parse::detect_languages(&r.title);
        if let Some(want) = filters.audio.as_deref()
            && !audio_matches(&langs, want)
        {
            return false;
        }
        if let Some(want) = filters.subs.as_deref()
            && !subs_matches(&langs, want, r.category.as_deref(), source_lang)
        {
            return false;
        }
    }
    if let Some(ref want) = filters.resolution
        && !has_quality(&r.title, parsed, mode, want)
    {
        return false;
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
    !filters
        .left_out()
        .any(|word| is_named(&r.title, parsed, mode, word))
}

/// A release has what is left out: that resolution, a dub, or those words in a row.
fn is_named(
    title: &str,
    parsed: &impl Deref<Target = ParsedRelease>,
    mode: Mode,
    unwanted: &str,
) -> bool {
    static RESOLUTION: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"(?i)^(?:\d{3,4}p|480|720|1080|2160|4k)$").ok());
    let unwanted = unwanted.to_lowercase();
    if manga_quality(mode, &unwanted).is_some()
        || RESOLUTION
            .as_ref()
            .is_some_and(|one| one.is_match(&unwanted))
    {
        let height = if unwanted == "4k" { "2160p" } else { &unwanted };
        return has_quality(title, parsed, mode, height);
    }
    let title: Vec<String> = words(title).collect();
    if matches!(unwanted.as_str(), "dub" | "dubs" | "dubbed") {
        return title
            .iter()
            .any(|word| matches!(word.as_str(), "dub" | "dubs" | "dubbed"));
    }
    let unwanted: Vec<String> = words(&unwanted).collect();
    !unwanted.is_empty() && title.windows(unwanted.len()).any(|some| some == unwanted)
}

/// Whether a release has the resolution, or for manga the kind of images, that was asked for.
pub(crate) fn has_quality(title: &str, parsed: &ParsedRelease, mode: Mode, want: &str) -> bool {
    match manga_quality(mode, want) {
        Some(word) => title.to_ascii_lowercase().contains(word),
        None => resolution_matches(parsed.resolution.as_deref().unwrap_or(""), want),
    }
}

/// `es` takes every Spanish; `es-419` and `es-ES` take their own and a Spanish the name does not narrow.
fn lang_matches(code: &str, want: &str) -> bool {
    if want == "es" {
        return code == "es" || code.starts_with("es-");
    }
    code == want || want.starts_with("es-") && code == "es"
}

fn names(list: &[String], want: &str) -> bool {
    list.iter().any(|code| lang_matches(code, want))
}

/// A name that says nothing about audio carries the original (Japanese); `Dual Audio` alone is
/// Japanese and English, as on Nyaa's English-translated releases.
pub(crate) fn audio_matches(l: &Languages, want: &str) -> bool {
    let any_audio = l.dual_audio || l.multi_audio;
    match want {
        "dual" => any_audio,
        "ja" => {
            l.audio.is_empty() || any_audio || names(&l.audio, "ja") || names(&l.unspecified, "ja")
        }
        "en" => {
            names(&l.audio, "en")
                || names(&l.unspecified, "en")
                || l.dual_audio && l.audio.iter().all(|c| c == "ja" || c == "en")
        }
        _ => names(&l.audio, want) || names(&l.unspecified, want),
    }
}

/// Multi-sub releases (Crunchyroll's, mostly) carry English and both Spanish tracks. A name that
/// names no subtitles takes them from the category (`Anime - English-translated`) or the source's language.
pub(crate) fn subs_matches(
    l: &Languages,
    want: &str,
    category: Option<&str>,
    source_lang: &str,
) -> bool {
    if want == "multi" {
        return l.multi_subs || l.subs.len() >= 3;
    }
    if l.multi_subs || names(&l.subs, want) || names(&l.unspecified, want) {
        return true;
    }
    if !l.subs.is_empty() {
        return false;
    }
    let category = category.unwrap_or("").to_ascii_lowercase();
    let implied = if category.contains("non-english") || category.contains("raw") {
        None
    } else if category.contains("english-translated") {
        Some("en")
    } else if matches!(source_lang, "en" | "es") {
        Some(source_lang)
    } else {
        None
    };
    implied.is_some_and(|code| lang_matches(code, want))
}

/// Manga has no resolution: its quality is `digital` or `scan`, and the release name says which. The
/// word to look for, or `None` when `want` is a resolution.
fn manga_quality(mode: Mode, want: &str) -> Option<&'static str> {
    match (mode, want.to_ascii_lowercase().as_str()) {
        (Mode::Manga, "digital") => Some("digital"),
        (Mode::Manga, "scan" | "scans") => Some("scan"),
        _ => None,
    }
}

fn resolution_matches(got: &str, want: &str) -> bool {
    let g = got.trim_end_matches(['p', 'P']);
    let w = want.trim_end_matches(['p', 'P']);
    g.eq_ignore_ascii_case(w) || got.eq_ignore_ascii_case(want)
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
        assert!(
            spanish.rank(
                best,
                &LazyCell::new(|| crate::parse::parse(best, Mode::Anime))
            ) < 0
        );
    }

    fn nyaa(title: &str, category: &str) -> RawRelease {
        RawRelease {
            category: Some(category.into()),
            ..raw(title, false, 10)
        }
    }

    fn language_pick(audio: Option<&str>, subs: Option<&str>) -> Vec<String> {
        const EN: &str = "Anime - English-translated";
        const NON_EN: &str = "Anime - Non-English-translated";
        let items = vec![
            nyaa(
                "[SubsPlease] Sousou no Frieren - 10 (1080p) [ABCD1234].mkv",
                EN,
            ),
            nyaa(
                "[Kakumei Subs] Sousou no Frieren - 08 [Web 1080p][HEVC 10bit][Sub. Español Latino]",
                NON_EN,
            ),
            nyaa(
                "[ToonsHub] Frieren - 12 (Multi-Audio 1080p x264 AAC) [Multi-Subs] (English, Japanese, Spanish, French Dubs)",
                EN,
            ),
            nyaa(
                "[Yameii] Frieren - S02E10 [English Dub] [CR WEB-DL 1080p H264 AAC] [60B4DD4F]",
                EN,
            ),
            nyaa(
                "[Salieri] Frieren - Beyond Journey's End S2 - BD (1080p) (HDR) [Dual Audio]",
                EN,
            ),
            nyaa("Kenyuu Densetsu Yaiba 1993 Audio Latino DVDRIP", NON_EN),
        ];
        let filters = SearchFilters {
            audio: audio.map(Into::into),
            subs: subs.map(Into::into),
            ..SearchFilters::default()
        };
        let (mut by_hash, mut no_hash) = (HashMap::new(), Vec::new());
        fold_into(
            &mut by_hash,
            &mut no_hash,
            items,
            &filters,
            Mode::Anime,
            &rules(SourcePrefs::default()),
        );
        let mut out: Vec<String> = sorted_snapshot(&by_hash, &no_hash)
            .into_iter()
            .map(|hit| hit.title.split_whitespace().next().unwrap_or("").to_owned())
            .collect();
        out.sort();
        out
    }

    #[test]
    fn audio_and_subtitle_filters() {
        // Spanish audio: the dub list and "Audio Latino", not the Spanish subtitles.
        assert_eq!(language_pick(Some("es"), None), ["Kenyuu", "[ToonsHub]"]);
        assert_eq!(
            language_pick(Some("es-419"), None),
            ["Kenyuu", "[ToonsHub]"]
        );
        assert!(
            language_pick(Some("es-ES"), None)
                .iter()
                .all(|t| t == "[ToonsHub]")
        );
        assert_eq!(
            language_pick(Some("en"), None),
            ["[Salieri]", "[ToonsHub]", "[Yameii]"]
        );
        assert_eq!(
            language_pick(Some("dual"), None),
            ["[Salieri]", "[ToonsHub]"]
        );
        assert!(!language_pick(Some("ja"), None).contains(&"[Yameii]".to_owned()));
        // Spanish subtitles: stated, or a multi-sub release.
        assert_eq!(
            language_pick(None, Some("es-419")),
            ["[Kakumei", "[ToonsHub]"]
        );
        // English subtitles: the English-translated category stands in for a name that says nothing.
        assert_eq!(
            language_pick(None, Some("en")),
            ["[Salieri]", "[SubsPlease]", "[ToonsHub]", "[Yameii]"]
        );
        assert_eq!(language_pick(Some("es"), Some("es")), ["[ToonsHub]"]);
    }

    #[test]
    fn what_is_left_out_is_a_resolution_a_dub_or_whole_words() {
        let left = |unwanted: &[&str], mode: Mode, titles: &[&str]| {
            let filters = SearchFilters {
                exclude: Some(unwanted.iter().map(|one| (*one).into()).collect()),
                ..SearchFilters::default()
            };
            let items = titles.iter().map(|title| raw(title, false, 5)).collect();
            let (mut by_hash, mut no_hash) = (HashMap::new(), Vec::new());
            let rules = rules(SourcePrefs::default());
            fold_into(&mut by_hash, &mut no_hash, items, &filters, mode, &rules);
            let mut left: Vec<String> = by_hash.into_values().map(|hit| hit.title).collect();
            left.sort();
            left
        };
        let all = [
            "[Aki] Kage Post - 05 (1080p) [HEVC]",
            "[Haru] Kage Post - 05 (720p)",
            "[Natsu] Kage Post - 05 (1280x720)",
            "[Fuyu] Kage Post - 05 (1080p) [English Dubbed]",
            "[Dubious] Kage Post - 05 (1080p) Multi Sub",
        ];
        let anime = |unwanted: &[&str]| left(unwanted, Mode::Anime, &all);
        assert_eq!(anime(&["720p"]), [all[0], all[4], all[3]]);
        assert_eq!(anime(&["720"]), anime(&["720p"]));
        // `Dubious` is a name, and not a dub.
        assert_eq!(anime(&["dub"]), [all[0], all[4], all[1], all[2]]);
        assert_eq!(anime(&["hevc", "720p", "Dub"]), [all[4]]);
        assert_eq!(anime(&["multi sub"]), [all[0], all[3], all[1], all[2]]);
        assert_eq!(anime(&["sub multi", " ", "hev"]).len(), all.len());
        let manga = ["Kage Post v01 (Digital)", "Kage Post c12 [Scans]"];
        assert_eq!(left(&["scans"], Mode::Manga, &manga), [manga[0]]);
    }

    #[test]
    fn manga_quality_reads_the_name() {
        let pick = |want: &str| {
            let filters = SearchFilters {
                resolution: Some(want.into()),
                ..SearchFilters::default()
            };
            let items = vec![
                raw("[Group] Sousou no Frieren v01 (Digital) (1r0n)", false, 5),
                raw("Sousou no Frieren - Chapter 120 [Scans]", false, 5),
                raw("Frieren c121", false, 5),
            ];
            let (mut by_hash, mut no_hash) = (HashMap::new(), Vec::new());
            fold_into(
                &mut by_hash,
                &mut no_hash,
                items,
                &filters,
                Mode::Manga,
                &rules(SourcePrefs::default()),
            );
            sorted_snapshot(&by_hash, &no_hash)
                .into_iter()
                .map(|hit| hit.title)
                .collect::<Vec<_>>()
        };
        assert_eq!(
            pick("digital"),
            ["[Group] Sousou no Frieren v01 (Digital) (1r0n)"]
        );
        assert_eq!(pick("scan"), ["Sousou no Frieren - Chapter 120 [Scans]"]);
    }
}
