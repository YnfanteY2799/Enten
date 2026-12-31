//! Release-title parser (M02). Pure: no I/O except fixture loads in tests.

mod lang;
mod normalize;

use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};

pub use lang::{Languages, detect as detect_languages};
use normalize::fold_fullwidth_digits;
pub(crate) use normalize::is_cjk_kana_or_hangul;
pub use normalize::{normalize_title, without_marks};

use crate::settings::Mode;

/// Real release containers — never treat `H.264` / `H.265` as an extension.
const CONTAINER_EXTS: &[&str] = &[
    "mkv", "mp4", "avi", "m4v", "ts", "m2ts", "wmv", "mov", "webm", "flv", "mpg", "mpeg", "ogm",
    "iso", "cbz", "cbr", "cb7", "pdf", "epub", "zip", "rar", "7z",
];

/// Inclusive numeric span. Chapters may use `.5`; episodes mostly whole numbers.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NumRange {
    pub start: f64,
    pub end: f64,
}

impl NumRange {
    fn single(value: f64) -> Self {
        Self {
            start: value,
            end: value,
        }
    }

    fn span(start: f64, end: f64) -> Self {
        Self { start, end }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedRelease {
    pub kind: Mode,
    pub title: String,
    pub alt_titles: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub season: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub episodes: Option<NumRange>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chapters: Option<NumRange>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub volumes: Option<NumRange>,
    pub is_batch: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resolution: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub video_codec: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subs_lang: Option<String>,
    /// Audio and subtitle languages the name states (`lang.rs`).
    #[serde(default, skip_serializing_if = "Languages::is_empty")]
    pub languages: Languages,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub group: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub crc: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extension: Option<String>,
    pub extras: Vec<String>,
}

/// Parses a release name for `mode`. Side-effect free.
pub fn parse(title: &str, mode: Mode) -> ParsedRelease {
    let languages = lang::detect(&decode_basic_entities(title));
    let mut work = fold_fullwidth_digits(&decode_basic_entities(title.trim()));
    let extension = take_extension(&mut work);
    let crc = take_crc(&mut work);
    if mode == Mode::Anime {
        space_dotted_name(&mut work);
    }

    let mut tags = TagBag::default();
    let mut version = None;

    let group_leading = take_leading_group(&mut work);
    // The bracket that closes the name: `… Kira [SEV]` names the group there when none leads.
    let mut end_bracket: Option<String> = None;
    let mut peeled = false;

    // Peel brackets/parens before `|` so RHS tags (`v01-03 (group)`) stay attached to the string.
    loop {
        let len_before = work.len();
        if let Some(token) = take_trailing_bracket(&mut work) {
            if !peeled {
                end_bracket = Some(token.clone());
            }
            peeled = true;
            apply_manga_bracket_or_token(&token, mode, &mut tags);
            continue;
        }
        if let Some(token) = take_trailing_paren(&mut work) {
            peeled = true;
            if mode == Mode::Manga
                && tags.group.is_none()
                && looks_like_group_name(&token)
                && parse_leading_episode_range_token(&token).is_none()
                && !looks_like_native_alt(&token)
            {
                tags.group = Some(token);
                continue;
            }
            apply_token(&token, mode, &mut tags);
            continue;
        }
        if work.len() == len_before {
            break;
        }
    }

    work = strip_inline_media_brackets(&work, mode, &mut tags);
    let (mut work, mut early_alts) = split_alt_titles(&work);

    let mut episodes = None;
    let mut chapters = None;
    let mut volumes = None;
    let mut group = group_leading;

    match mode {
        Mode::Anime => {
            strip_trailing_media_words(&mut work, &mut tags);
            if group.is_none() {
                group = take_trailing_scene_group(&mut work, &mut tags);
            }
            if group.is_none() {
                group = end_bracket.and_then(|token| take_end_bracket_group(&token, &mut tags));
            }
            if let Some(ep) = take_anime_episode(&mut work, &mut tags) {
                episodes = Some(NumRange::span(ep.number, ep.to.unwrap_or(ep.number)));
                tags.is_batch |= ep.to.is_some();
                if let Some(v) = ep.version {
                    version = Some(v);
                }
            } else if let Some(range) = tags.num_bag.take() {
                episodes = Some(range);
                tags.is_batch = true;
            } else if let Some(range) = take_anime_episode_range(&mut work) {
                episodes = Some(range);
                tags.is_batch = true;
            }
            if tags.season.is_none() {
                tags.season = take_season_from_title(&mut work);
            }
            {
                let lower = work.to_ascii_lowercase();
                if lower.contains("batch") || lower.contains("complete") {
                    tags.is_batch = true;
                    work = remove_word_ci(&work, "batch");
                    work = remove_word_ci(&work, "complete");
                }
            }
            if episodes.is_none() && tags.season.is_some() {
                tags.is_batch = true;
            }
            if !tags.title_done {
                strip_trailing_media_words(&mut work, &mut tags);
                strip_episode_tail_words(&mut work, &mut tags);
            }
            // `Show S02 COMPLETE 1080p`: the season only ends the name once the tags after it are gone.
            if tags.season.is_none()
                && let Some(season) = take_trailing_sxx(&mut work)
            {
                tags.season = Some(season);
                tags.is_batch |= episodes.is_none();
            }
        }
        Mode::Manga => {
            if let Some(range) = take_japanese_volume(&mut work) {
                volumes = Some(range);
                if range.start != range.end {
                    tags.is_batch = true;
                }
            }
            if volumes.is_none()
                && let Some(range) = take_volume_range(&mut work)
            {
                volumes = Some(range);
                if range.start != range.end {
                    tags.is_batch = true;
                }
            }
            if volumes.is_none()
                && let Some(range) = tags.num_bag.take()
            {
                volumes = Some(range);
                tags.is_batch = range.start != range.end;
            }
            if volumes.is_none()
                && let Some(range) = pull_volumes_from_alts(&mut early_alts)
            {
                volumes = Some(range);
                tags.is_batch = range.start != range.end;
            }
            if let Some(range) = take_chapter_range(&mut work) {
                chapters = Some(range);
                tags.is_batch = true;
            } else if let Some((ch, ver)) = take_chapter(&mut work) {
                chapters = Some(NumRange::single(ch));
                if let Some(v) = ver {
                    version = Some(v);
                }
            } else if chapters.is_none() && volumes.is_none() {
                if let Some(range) = take_trailing_bare_range(&mut work) {
                    volumes = Some(range);
                    tags.is_batch = range.start != range.end;
                } else if let Some(ch) = take_trailing_bare_number(&mut work) {
                    chapters = Some(NumRange::single(ch));
                }
            }
            if group.is_none() {
                group = tags.group.take();
            }
            if group.is_none() {
                group = take_trailing_group_name(&mut work);
            }
            if group.is_none()
                && let Some(idx) = tags
                    .extras
                    .iter()
                    .rposition(|item| looks_like_group_name(item))
            {
                group = Some(tags.extras.remove(idx));
            }
        }
    }

    let cleaned = collapse_title(&work);
    early_alts.append(&mut tags.alt_titles);
    early_alts.retain(|a| !a.is_empty());
    let (title, early_alts) = flatten_slash_titles(cleaned, early_alts);
    let (title, early_alts) = promote_title_if_empty(title, early_alts);
    let group = group.or(tags.group.take());
    ParsedRelease {
        kind: mode,
        title,
        alt_titles: early_alts,
        season: tags.season,
        episodes,
        chapters,
        volumes,
        is_batch: tags.is_batch,
        resolution: tags.resolution,
        video_codec: tags.video_codec,
        source: tags.source,
        audio: tags.audio,
        subs_lang: tags.subs_lang,
        languages,
        group,
        version,
        crc,
        extension,
        extras: tags.extras,
    }
}

#[derive(Default)]
struct TagBag {
    resolution: Option<String>,
    video_codec: Option<String>,
    source: Option<String>,
    audio: Option<String>,
    subs_lang: Option<String>,
    is_batch: bool,
    season: Option<u32>,
    extras: Vec<String>,
    alt_titles: Vec<String>,
    /// Bracket/paren numeric bag — anime episodes or manga volumes after peel.
    num_bag: Option<NumRange>,
    group: Option<String>,
    /// The title was cut off before `S02E03`: a last word like "Special" belongs to it.
    title_done: bool,
}

fn take_extension(work: &mut String) -> Option<String> {
    let (stem, ext) = work.rsplit_once('.')?;
    if ext.is_empty() || !ext.chars().all(|c| c.is_ascii_alphanumeric()) {
        return None;
    }
    let ext = ext.to_ascii_lowercase();
    if !CONTAINER_EXTS.iter().any(|c| *c == ext) {
        return None;
    }
    *work = stem.trim().to_owned();
    Some(ext)
}

/// `Show.S02E03.1080p.H.264-GRP`: the dots of a scene name are spaces, except inside `5.1`, `170.5` and `H.264`.
fn space_dotted_name(work: &mut String) {
    if work.contains(char::is_whitespace) || work.matches('.').count() < 2 {
        return;
    }
    let chars: Vec<char> = work.chars().collect();
    let digit = |at: Option<usize>| {
        at.and_then(|at| chars.get(at))
            .is_some_and(char::is_ascii_digit)
    };
    let codec =
        |at: usize| matches!(chars[at - 1], 'H' | 'h') && chars[at + 1..].starts_with(&['2', '6']);
    *work = (0..chars.len())
        .map(|at| {
            let decimal = digit(at.checked_sub(1)) && digit(Some(at + 1)) && !digit(Some(at + 2));
            if chars[at] != '.' || decimal || at > 0 && codec(at) {
                chars[at]
            } else {
                ' '
            }
        })
        .collect::<String>()
        .trim()
        .to_owned();
    // "x264-GRP" is one word to the tag reader, and the group would go with it.
    if let Some((head, last)) = work.rsplit_once('-')
        && looks_like_scene_group(last)
    {
        *work = format!("{head} -{last}");
    }
}

fn take_crc(work: &mut String) -> Option<String> {
    let bytes = work.as_bytes();
    // [A1B2C3D4] at end
    if work.len() >= 10 {
        let start = work.len() - 10;
        if bytes[start] == b'[' && bytes[work.len() - 1] == b']' {
            let inner = &work[start + 1..work.len() - 1];
            if inner.len() == 8 && inner.chars().all(|c| c.is_ascii_hexdigit()) {
                let crc = inner.to_ascii_uppercase();
                *work = work[..start].trim_end().to_owned();
                return Some(crc);
            }
        }
    }
    None
}

fn take_leading_group(work: &mut String) -> Option<String> {
    let trimmed = work.trim_start();
    if !trimmed.starts_with('[') {
        return None;
    }
    let end = trimmed.find(']')?;
    let inner = &trimmed[1..end];
    if inner.is_empty() || is_media_tag(inner) || looks_like_crc(inner) {
        return None;
    }
    let group = inner.trim().to_owned();
    *work = trimmed[end + 1..].trim_start().to_owned();
    Some(group)
}

fn take_trailing_bracket(work: &mut String) -> Option<String> {
    let trimmed = work.trim_end();
    if !trimmed.ends_with(']') {
        return None;
    }
    let start = trimmed.rfind('[')?;
    let inner = trimmed[start + 1..trimmed.len() - 1].trim().to_owned();
    *work = trimmed[..start].trim_end().to_owned();
    Some(inner)
}

fn take_trailing_paren(work: &mut String) -> Option<String> {
    let trimmed = work.trim_end();
    if !trimmed.ends_with(')') {
        return None;
    }
    let mut depth = 0i32;
    for (i, ch) in trimmed.char_indices().rev() {
        match ch {
            ')' => depth += 1,
            '(' => {
                depth -= 1;
                if depth == 0 {
                    let inner = trimmed[i + ch.len_utf8()..trimmed.len() - 1]
                        .trim()
                        .to_owned();
                    *work = trimmed[..i].trim_end().to_owned();
                    return Some(inner);
                }
            }
            _ => {}
        }
    }
    None
}

/// Words seen in a closing bracket that are not a group: `[Uncensored]`, `[END]`.
const NOT_GROUPS: [&str; 18] = [
    "uncensored",
    "censored",
    "uncut",
    "remastered",
    "remux",
    "dub",
    "dubbed",
    "sub",
    "subbed",
    "raw",
    "end",
    "fin",
    "final",
    "ova",
    "oad",
    "ona",
    "movie",
    "special",
];

/// The closing bracket as the group, when it was set aside as an unknown word and looks like a name.
fn take_end_bracket_group(token: &str, tags: &mut TagBag) -> Option<String> {
    let t = token.trim();
    if !can_be_group(t) {
        return None;
    }
    let at = tags.extras.iter().rposition(|extra| extra == t)?;
    Some(tags.extras.remove(at))
}

/// What is in a bracket looks like the name of a group. `HEVC` does too: that is for the tags.
pub(crate) fn can_be_group(t: &str) -> bool {
    (2..=16).contains(&t.len())
        && t.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        && t.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
        && t.chars().any(|c| c.is_ascii_uppercase())
        && !NOT_GROUPS.contains(&t.to_ascii_lowercase().as_str())
        && looks_like_group_name(t)
}

fn take_trailing_group_name(work: &mut String) -> Option<String> {
    let trimmed = work.trim_end();
    // " - Group" at end — single token only so "Show - Cool Subtitle" stays title.
    if let Some(idx) = trimmed.rfind(" - ") {
        let candidate = trimmed[idx + 3..].trim();
        if !candidate.is_empty()
            && !candidate.contains(' ')
            && !candidate.chars().any(|c| c.is_ascii_digit())
            && looks_like_group_name(candidate)
        {
            let group = candidate.to_owned();
            *work = trimmed[..idx].trim_end().to_owned();
            return Some(group);
        }
    }
    None
}

fn apply_token(token: &str, mode: Mode, tags: &mut TagBag) {
    if let Some(range) = parse_leading_episode_range_token(token) {
        tags.num_bag = Some(range);
        tags.is_batch = true;
        return;
    }

    // Native / English title alts: `(ゲルぴよ)`, `(Goodbye, Lara)` — keep whole, don't comma-split.
    if looks_like_native_alt(token) {
        tags.alt_titles.push(token.to_owned());
        return;
    }

    // `(Show (2026), Multi-Subs)` → handle each comma part once the outer match is peeled.
    if token.contains(',') {
        for part in token.split(',') {
            let part = part.trim();
            if !part.is_empty() {
                apply_token(part, mode, tags);
            }
        }
        return;
    }

    let lower = token.to_ascii_lowercase();

    if matches!(lower.as_str(), "batch" | "complete" | "weekly") {
        if lower != "weekly" {
            tags.is_batch = true;
        } else {
            tags.extras.push(token.to_owned());
        }
        return;
    }
    if let Some(s) = parse_season_token(token) {
        tags.season = Some(s);
        return;
    }
    if matches!(
        lower.as_str(),
        "digital" | "official" | "colored" | "webtoon"
    ) {
        tags.extras.push(token.to_owned());
        return;
    }
    if mode == Mode::Manga && lower.chars().all(|c| c.is_ascii_digit()) && token.len() == 4 {
        tags.extras.push(token.to_owned());
        return;
    }

    // Compound tags: "1080p CR WEBRip HEVC AAC", "WEB.1080p.AV1", "Dual Audio".
    let parts: Vec<&str> = token
        .split(|c: char| c.is_whitespace() || c == '.' || c == '_')
        .filter(|p| !p.is_empty())
        .collect();
    let mut hit = false;
    for part in &parts {
        if let Some(res) = parse_resolution(part) {
            tags.resolution = Some(res);
            hit = true;
        }
        if let Some(codec) = parse_codec(part) {
            tags.video_codec = Some(codec);
            hit = true;
        }
        if let Some(src) = parse_source(part) {
            tags.source = Some(src);
            hit = true;
        }
        if let Some(a) = parse_audio(part) {
            tags.audio = Some(a);
            hit = true;
        }
        if is_subs_token(part) {
            tags.subs_lang = Some((*part).to_owned());
            hit = true;
        }
        if matches!(
            part.to_ascii_lowercase().as_str(),
            "10bit" | "10-bit" | "8bit" | "8-bit"
        ) {
            hit = true;
        }
    }
    if let Some(a) = parse_audio(token) {
        tags.audio = Some(a);
        hit = true;
    }
    if is_subs_token(token) {
        tags.subs_lang = Some(token.to_owned());
        hit = true;
    }
    if hit {
        return;
    }
    if !is_media_tag(token) && !looks_like_crc(token) {
        if looks_like_title_fragment(token) {
            tags.alt_titles.push(token.to_owned());
        } else {
            tags.extras.push(token.to_owned());
        }
    }
}

fn strip_inline_media_brackets(work: &str, mode: Mode, tags: &mut TagBag) -> String {
    let mut out = String::with_capacity(work.len());
    let mut rest = work;
    while let Some(start) = rest.find('[') {
        out.push_str(&rest[..start]);
        let Some(end_rel) = rest[start..].find(']') else {
            out.push_str(rest);
            return out;
        };
        let end = start + end_rel;
        apply_manga_bracket_or_token(&rest[start + 1..end], mode, tags);
        rest = &rest[end + 1..];
    }
    out.push_str(rest);
    out
}

struct TakenEpisode {
    number: f64,
    /// `S01E01-E02`: the last one in the file.
    to: Option<f64>,
    version: Option<u32>,
}

fn take_anime_episode(work: &mut String, tags: &mut TagBag) -> Option<TakenEpisode> {
    // `Episode 05`: a name can start with its number, as files in a series' own folder do.
    let bare = work.to_ascii_lowercase();
    if ["episode ", "ep", "e"].iter().any(|word| {
        bare.strip_prefix(word)
            .is_some_and(|rest| rest.trim_start().starts_with(|c: char| c.is_ascii_digit()))
    }) {
        work.insert(0, ' ');
    }
    let patterns: &[(&str, bool)] = &[
        (" - ", false),
        (" episode ", false),
        (" ep ", false),
        (" ep", true),
        (" e", true),
        (" #", false),
    ];
    for (marker, require_digit_glue) in patterns {
        if let Some(idx) = find_last_episode_marker(work, marker, *require_digit_glue) {
            let after = work[idx + marker.len()..].trim_start();
            if let Some((num, ver, consumed)) = read_number_version(after) {
                let end = idx + marker.len() + (after.len() - after[consumed..].len());
                let rem = work[end..].trim_start();
                if rem_allows_episode(rem) {
                    let mut new_work = work[..idx].trim_end().to_owned();
                    if !rem.is_empty() {
                        new_work.push(' ');
                        new_work.push_str(rem);
                    }
                    *work = new_work;
                    return Some(TakenEpisode {
                        number: num,
                        to: None,
                        version: ver,
                    });
                }
            }
        }
    }
    if let Some(taken) = find_sxxexx(work, tags).or_else(|| find_nxnn(work, tags)) {
        return Some(taken);
    }
    if let Some((num, idx, len)) = find_japanese_episode(work) {
        let mut new_work = String::with_capacity(work.len() - len);
        new_work.push_str(&work[..idx]);
        new_work.push_str(&work[idx + len..]);
        *work = new_work;
        return Some(TakenEpisode {
            number: num,
            to: None,
            version: None,
        });
    }
    None
}

fn rem_allows_episode(rem: &str) -> bool {
    if rem.is_empty() || rem.starts_with('(') || rem.starts_with('[') {
        return true;
    }
    rem.split_whitespace().all(|w| {
        is_episode_tail_word(w)
            || is_scene_site_tag(w)
            || absorb_media_word(w, &mut TagBag::default())
    })
}

fn is_episode_tail_word(w: &str) -> bool {
    matches!(
        w.to_ascii_lowercase().as_str(),
        "uncensored"
            | "censored"
            | "end"
            | "fin"
            | "final"
            | "ova"
            | "ona"
            | "oad"
            | "special"
            | "sp"
            | "movie"
            | "film"
            | "part"
            | "nc"
    )
}

fn strip_episode_tail_words(work: &mut String, tags: &mut TagBag) {
    loop {
        let trimmed = work.trim_end();
        let Some((head, last)) = trimmed.rsplit_once(|c: char| c.is_whitespace()) else {
            break;
        };
        if !is_episode_tail_word(last) {
            break;
        }
        tags.extras.push(last.to_owned());
        *work = head.trim_end().to_owned();
    }
}

fn find_last_episode_marker(work: &str, marker: &str, require_digit_after: bool) -> Option<usize> {
    let lower = work.to_ascii_lowercase();
    let mut last = None;
    let mut search = 0;
    while let Some(rel) = lower[search..].find(marker) {
        let idx = search + rel;
        let after = &work[idx + marker.len()..];
        let ok = if require_digit_after {
            after
                .chars()
                .next()
                .is_some_and(|c| c.is_ascii_digit() || c.eq_ignore_ascii_case(&'p'))
        } else {
            after.chars().next().is_some_and(|c| c.is_ascii_digit())
        };
        if ok {
            last = Some(idx);
        }
        search = idx + marker.len();
    }
    last
}

fn take_anime_episode_range(work: &mut String) -> Option<NumRange> {
    // 01-28, 01~28, E01-E28
    let re_candidates = [("e", true), ("ep", true), ("", false)];
    for (prefix, _) in re_candidates {
        if let Some((start, end, from, to)) = find_range(work, prefix) {
            let mut new_work = work[..from].trim_end().to_owned();
            let rem = work[to..].trim_start();
            if !rem.is_empty() {
                new_work.push(' ');
                new_work.push_str(rem);
            }
            *work = new_work;
            return Some(NumRange::span(start, end));
        }
    }
    None
}

fn find_range(work: &str, prefix: &str) -> Option<(f64, f64, usize, usize)> {
    let lower = work.to_ascii_lowercase();
    // Char boundaries only — byte steps panic on Ω / CJK in titles.
    for (i, _) in lower.char_indices() {
        let slice = &lower[i..];
        let (offset, rest) = if prefix.is_empty() {
            (0, slice)
        } else if let Some(stripped) = slice.strip_prefix(prefix) {
            (prefix.len(), stripped)
        } else {
            continue;
        };
        let Some((a, a_len)) = read_int_prefix(rest) else {
            continue;
        };
        let after_a = &rest[a_len..];
        if !(after_a.starts_with('-') || after_a.starts_with('~')) {
            continue;
        }
        let after_sep = after_a[1..].strip_prefix(prefix).unwrap_or(&after_a[1..]);
        if let Some((b, b_len)) = read_int_prefix(after_sep)
            && b >= a
            && !is_year_span(a, b)
        {
            let to = i + offset + a_len + 1 + (after_a.len() - 1 - after_sep.len()) + b_len;
            return Some((a as f64, b as f64, i, to));
        }
    }
    None
}

fn read_int_prefix(s: &str) -> Option<(u32, usize)> {
    let mut len = 0;
    for c in s.chars() {
        if c.is_ascii_digit() {
            len += 1;
        } else {
            break;
        }
    }
    if len == 0 {
        return None;
    }
    let n: u32 = s[..len].parse().ok()?;
    Some((n, len))
}

fn find_sxxexx(work: &mut String, tags: &mut TagBag) -> Option<TakenEpisode> {
    let lower = work.to_ascii_lowercase();
    for (i, ch) in lower.char_indices() {
        if ch != 's' {
            continue;
        }
        let after_s = &lower[i + ch.len_utf8()..];
        let Some((season, s_len)) = read_int_prefix(after_s) else {
            continue;
        };
        let after_season = &after_s[s_len..];
        if !after_season.starts_with('e') {
            continue;
        }
        let after_e = &after_season[1..];
        let Some((ep, e_len)) = read_int_prefix(after_e) else {
            continue;
        };
        let mut end = i + ch.len_utf8() + s_len + 1 + e_len;
        let mut ver = None;
        if let Some(rest) = lower.get(end..)
            && let Some(after_v) = rest.strip_prefix('v')
            && let Some((v, v_len)) = read_int_prefix(after_v)
        {
            ver = Some(v);
            end += 1 + v_len;
        }
        let mut to = None;
        if let Some(rest) = lower.get(end..)
            && let Some(after) = rest.strip_prefix("-e").or_else(|| rest.strip_prefix('e'))
            && let Some((last, len)) = read_int_prefix(after)
            && last > ep
        {
            to = Some(last as f64);
            end += rest.len() - after.len() + len;
        }
        let ok_before = i == 0
            || !work[..i]
                .chars()
                .next_back()
                .is_some_and(|c| c.is_ascii_alphanumeric());
        if !ok_before {
            continue;
        }
        end_title(work, i, end, tags);
        tags.season.get_or_insert(season);
        return Some(TakenEpisode {
            number: ep as f64,
            to,
            version: ver,
        });
    }
    None
}

/// `Show - 1x05`.
fn find_nxnn(work: &mut String, tags: &mut TagBag) -> Option<TakenEpisode> {
    static NXNN: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"(?i)(?:^|\s)(\d{1,2})x(\d{2,3})(?:\s|$)").ok());
    let (season, episode, from, to) = {
        let found = NXNN.as_ref()?.captures(work)?;
        let whole = found.get(0)?;
        (
            found[1].parse().ok()?,
            found[2].parse().ok()?,
            whole.start(),
            whole.end(),
        )
    };
    end_title(work, from, to, tags);
    tags.season.get_or_insert(season);
    Some(TakenEpisode {
        number: episode,
        to: None,
        version: None,
    })
}

/// Takes `S02E03` out of the name. What follows it is the episode's own title, not the show's.
fn end_title(work: &mut String, from: usize, to: usize, tags: &mut TagBag) {
    let before = work[..from].trim_end().trim_end_matches('-').trim_end();
    let mut after = work[to..].trim().to_owned();
    if before.is_empty() {
        *work = after.trim_start_matches('-').trim_start().to_owned();
        return;
    }
    let before = before.to_owned();
    // "S01E08 (WebRip) / 凶乱令嬢": other names of the show, not of the episode.
    if after.contains('/') || after.starts_with('(') {
        *work = format!("{before} - {after}");
        return;
    }
    tags.title_done = true;
    strip_trailing_media_words(&mut after, tags);
    strip_episode_tail_words(&mut after, tags);
    let after = after.trim_matches(|c: char| c == '-' || c.is_whitespace());
    if !after.is_empty() {
        tags.extras.push(after.to_owned());
    }
    *work = before;
}

fn find_japanese_episode(work: &str) -> Option<(f64, usize, usize)> {
    // 第28話
    let chars: Vec<char> = work.chars().collect();
    for i in 0..chars.len() {
        if chars[i] != '第' {
            continue;
        }
        let mut j = i + 1;
        let mut num = String::new();
        while j < chars.len() && (chars[j].is_ascii_digit() || chars[j] == '.') {
            num.push(chars[j]);
            j += 1;
        }
        if num.is_empty() {
            continue;
        }
        if j < chars.len() && chars[j] == '話' {
            let value: f64 = num.parse().ok()?;
            let start_byte = work.char_indices().nth(i)?.0;
            let end_byte = work
                .char_indices()
                .nth(j + 1)
                .map(|(b, _)| b)
                .unwrap_or(work.len());
            return Some((value, start_byte, end_byte - start_byte));
        }
    }
    None
}

fn take_season_from_title(work: &mut String) -> Option<u32> {
    let lower = work.to_ascii_lowercase();
    for (pattern, parser) in [
        ("season ", "after"),
        ("2nd season", "2"),
        ("3rd season", "3"),
        ("1st season", "1"),
        ("4th season", "4"),
        ("5th season", "5"),
        ("第二季", "2"),
        ("第一季", "1"),
        ("第三季", "3"),
        ("第四季", "4"),
        ("第五季", "5"),
    ] {
        if let Some(idx) = lower.find(pattern) {
            let season = if parser == "after" {
                let after = &lower[idx + pattern.len()..];
                read_int_prefix(after).map(|(n, _)| n)?
            } else {
                parser.parse().ok()?
            };
            let end = if parser == "after" {
                let after = &work[idx + pattern.len()..];
                let (_, nlen) = read_int_prefix(&after.to_ascii_lowercase())?;
                idx + pattern.len() + nlen
            } else {
                idx + pattern.len()
            };
            let mut new_work = work[..idx].to_owned();
            new_work.push_str(work[end..].trim_start());
            *work = new_work.trim().to_owned();
            return Some(season);
        }
    }
    // Trailing bare `S1` / `S01` (batch packs without episode).
    take_trailing_sxx(work)
}

fn take_trailing_sxx(work: &mut String) -> Option<u32> {
    let trimmed = work.trim_end();
    let lower = trimmed.to_ascii_lowercase();
    let (head, last) = lower.rsplit_once(|c: char| c.is_whitespace())?;
    let rest = last.strip_prefix('s')?;
    if rest.is_empty() || !rest.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let season: u32 = rest.parse().ok()?;
    // Map byte offset via lower → original: same layout for ASCII `S1`.
    let head_len = head.len();
    *work = trimmed[..head_len].trim_end().to_owned();
    Some(season)
}

fn parse_leading_episode_range_token(token: &str) -> Option<NumRange> {
    // `01-54TV全集+剧场版` / `01-12` — reject year spans like `2021-2026`.
    let (a, a_len) = read_int_prefix(token)?;
    let rest = &token[a_len..];
    if !(rest.starts_with('-') || rest.starts_with('~')) {
        return None;
    }
    let (b, _) = read_int_prefix(&rest[1..])?;
    if b < a || is_year_span(a, b) {
        return None;
    }
    Some(NumRange::span(a as f64, b as f64))
}

fn is_year_like(n: u32) -> bool {
    (1900..=2100).contains(&n)
}

fn is_year_span(a: u32, b: u32) -> bool {
    is_year_like(a) && is_year_like(b)
}

fn is_year_f64(n: f64) -> bool {
    n.fract() == 0.0 && is_year_like(n as u32)
}

/// Of `Pokémon Adventures v08 - Gold & Silver v01` it is volume 8. What comes after the dash is the part of the story, which
/// counts its own volumes.
fn take_volume_with_a_name(work: &mut String) -> Option<NumRange> {
    let lower = work.to_ascii_lowercase();
    let mut found: Vec<(usize, usize, u32)> = ["volume ", "vol. ", "vol ", "vol.", "vol", "v"]
        .into_iter()
        .flat_map(|marker| {
            let lower = &lower;
            markers_before_digit(lower, marker)
                .into_iter()
                .filter_map(move |at| {
                    let digits = at + marker.len();
                    let (number, len) = read_int_prefix(&lower[digits..])?;
                    Some((at, digits + len, number))
                })
        })
        .collect();
    found.sort_unstable();
    let (&(start, after, number), &(second, end, _)) = (found.first()?, found.last()?);
    if second <= after {
        return None;
    }
    let between = lower[after..second].trim_start();
    // "v01 - v05" names two volumes.
    let named = ["- ", "– ", "— "]
        .iter()
        .find_map(|dash| between.strip_prefix(dash))
        .is_some_and(|name| name.chars().any(char::is_alphanumeric));
    if !named || !lower[after..].starts_with(' ') {
        return None;
    }
    remove_span(work, start, end);
    Some(NumRange::single(f64::from(number)))
}

fn take_volume_range(work: &mut String) -> Option<NumRange> {
    if let Some(range) = take_volume_with_a_name(work) {
        return Some(range);
    }
    let lower = work.to_ascii_lowercase();
    // v01-41, v01, vol. 1, volume 01
    for marker in ["volume ", "vol. ", "vol ", "vol.", "vol", "v"] {
        if let Some(idx) = find_marker_before_digit(&lower, marker) {
            let after = &lower[idx + marker.len()..];
            if let Some((a, a_len)) = read_int_prefix(after) {
                let rest = &after[a_len..];
                if rest.starts_with('-') || rest.starts_with('~') {
                    let rest2 = &rest[1..];
                    if let Some((b, b_len)) = read_int_prefix(rest2) {
                        let end = idx + marker.len() + a_len + 1 + b_len;
                        remove_span(work, idx, end);
                        return Some(NumRange::span(a as f64, b as f64));
                    }
                }
                let end = idx + marker.len() + a_len;
                remove_span(work, idx, end);
                return Some(NumRange::single(a as f64));
            }
        }
    }
    None
}

fn take_chapter(work: &mut String) -> Option<(f64, Option<u32>)> {
    let lower = work.to_ascii_lowercase();
    for marker in ["chapter ", "ch. ", "ch ", "ch.", "ch", "c", "#"] {
        if let Some(idx) = find_marker_before_digit(&lower, marker) {
            let after = &work[idx + marker.len()..];
            if let Some((num, ver, consumed)) = read_number_version(after) {
                // avoid eating "complete" via bare "c"
                if marker == "c" && after.len() > consumed {
                    let next = after[consumed..].chars().next();
                    if next.is_some_and(|c| c.is_ascii_alphabetic()) {
                        continue;
                    }
                }
                remove_span(work, idx, idx + marker.len() + consumed);
                return Some((num, ver));
            }
        }
    }
    None
}

fn take_chapter_range(work: &mut String) -> Option<NumRange> {
    let lower = work.to_ascii_lowercase();
    for marker in ["c", "ch", "ch.", "chapter "] {
        // Of "c14-c15" the first marker starts the range.
        for idx in markers_before_digit(&lower, marker) {
            let after = &lower[idx + marker.len()..];
            if let Some((a, a_len)) = read_int_prefix(after) {
                let rest = after[a_len..].trim_start();
                let spaced = rest.len() < after.len() - a_len;
                if rest.starts_with('-') || rest.starts_with('~') {
                    let second = rest[1..].trim_start();
                    // strip optional second marker
                    let rest2 = second
                        .strip_prefix("chapter ")
                        .or_else(|| second.strip_prefix("ch."))
                        .or_else(|| second.strip_prefix("ch"))
                        .or_else(|| second.strip_prefix('c'))
                        .unwrap_or(second);
                    // "c014 - 100 Enemies" is one chapter, "c014 - c015" are two.
                    if spaced && rest2.len() == second.len() {
                        continue;
                    }
                    if let Some((b, b_len)) = read_int_prefix(rest2).filter(|(b, _)| *b > a) {
                        let sep_and_prefix = after.len() - rest2.len() - a_len;
                        let end = idx + marker.len() + a_len + sep_and_prefix + b_len;
                        remove_span(work, idx, end);
                        return Some(NumRange::span(a as f64, b as f64));
                    }
                }
            }
        }
    }
    None
}

fn find_marker_before_digit(lower: &str, marker: &str) -> Option<usize> {
    markers_before_digit(lower, marker).pop()
}

fn markers_before_digit(lower: &str, marker: &str) -> Vec<usize> {
    let mut search = 0;
    let mut found = Vec::new();
    while let Some(rel) = lower[search..].find(marker) {
        let idx = search + rel;
        let after = &lower[idx + marker.len()..];
        if after.chars().next().is_some_and(|c| c.is_ascii_digit()) {
            // "Mach2" is no chapter 2.
            if marker.len() == 1 || matches!(marker, "ch" | "ch." | "vol" | "vol.") {
                let ok_before = idx == 0
                    || lower
                        .as_bytes()
                        .get(idx - 1)
                        .is_some_and(|b| !b.is_ascii_alphanumeric());
                if ok_before {
                    found.push(idx);
                }
            } else {
                found.push(idx);
            }
        }
        search = idx + marker.len();
    }
    found
}

fn remove_span(work: &mut String, start: usize, end: usize) {
    let end = end.min(work.len());
    let start = start.min(end);
    let mut new_work = String::with_capacity(work.len() - (end - start));
    new_work.push_str(&work[..start]);
    new_work.push_str(&work[end..]);
    *work = collapse_spaces_owned(new_work);
}

fn collapse_spaces_owned(input: String) -> String {
    collapse_title(&input)
}

fn read_number_version(s: &str) -> Option<(f64, Option<u32>, usize)> {
    let mut i = 0;
    let bytes = s.as_bytes();
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i == 0 {
        return None;
    }
    if i < bytes.len() && bytes[i] == b'.' {
        let mut j = i + 1;
        let frac_start = j;
        while j < bytes.len() && bytes[j].is_ascii_digit() {
            j += 1;
        }
        if j > frac_start {
            i = j;
        }
    }
    let num: f64 = s[..i].parse().ok()?;
    let mut ver = None;
    let mut consumed = i;
    if consumed < bytes.len() && (bytes[consumed] == b'v' || bytes[consumed] == b'V') {
        let after = &s[consumed + 1..];
        if let Some((v, vlen)) = read_int_prefix(after) {
            ver = Some(v);
            consumed += 1 + vlen;
        }
    }
    Some((num, ver, consumed))
}

fn parse_season_token(token: &str) -> Option<u32> {
    let lower = token.to_ascii_lowercase();
    if let Some(rest) = lower.strip_prefix("season ") {
        return read_int_prefix(rest.trim()).map(|(n, _)| n);
    }
    if let Some(rest) = lower.strip_prefix('s')
        && !rest.is_empty()
        && rest.chars().all(|c| c.is_ascii_digit())
    {
        return rest.parse().ok();
    }
    None
}

fn parse_resolution(token: &str) -> Option<String> {
    let t = token.to_ascii_lowercase().replace(' ', "");
    if t == "4k" || t == "2160p" {
        return Some("2160p".into());
    }
    for res in ["480p", "540p", "576p", "720p", "1080p", "1440p", "2160p"] {
        if t == res || t.contains(res) {
            return Some(res.into());
        }
    }
    if let Some(h) = parse_wxh_height(&t) {
        return Some(format!("{h}p"));
    }
    None
}

fn parse_wxh_height(t: &str) -> Option<u32> {
    let (sep_at, sep_len) = t.char_indices().find_map(|(i, c)| match c {
        'x' | '×' => Some((i, c.len_utf8())),
        _ => None,
    })?;
    let (w, h) = (
        t[..sep_at].parse::<u32>().ok()?,
        t[sep_at + sep_len..].parse::<u32>().ok()?,
    );
    if !(320..=7680).contains(&w) || !(240..=4320).contains(&h) {
        return None;
    }
    Some(h)
}

fn parse_codec(token: &str) -> Option<String> {
    let t = token.to_ascii_lowercase();
    if t.contains("av1") {
        return Some("AV1".into());
    }
    if t.contains("hevc") || t.contains("x265") || t.contains("h.265") || t.contains("h265") {
        return Some("HEVC".into());
    }
    if t.contains("x264") || t.contains("h.264") || t.contains("h264") || t.contains("avc") {
        return Some("AVC".into());
    }
    None
}

fn parse_source(token: &str) -> Option<String> {
    let t = token.to_ascii_lowercase();
    if t.contains("web-dl") || t == "web" || t.contains("webrip") {
        return Some("WEB".into());
    }
    if t.contains("blu-ray") || t.contains("bluray") || t == "bd" || t.contains("bdrip") {
        return Some("BD".into());
    }
    None
}

fn parse_audio(token: &str) -> Option<String> {
    let t = token.to_ascii_lowercase().replace([' ', '_'], "-");
    if t.contains("dual") {
        return Some("Dual-Audio".into());
    }
    if t.contains("flac") {
        return Some("FLAC".into());
    }
    if t.contains("aac") {
        return Some("AAC".into());
    }
    if t.contains("opus") {
        return Some("Opus".into());
    }
    if t.contains("ddp") || t.contains("eac3") || t == "ac3" {
        return Some("DDP".into());
    }
    None
}

fn is_subs_token(token: &str) -> bool {
    let t = token.to_ascii_lowercase().replace([' ', '_'], "-");
    matches!(
        t.as_str(),
        "eng"
            | "english"
            | "english-dub"
            | "eng-subs"
            | "english-sub"
            | "jpn"
            | "japanese"
            | "multisub"
            | "multi-sub"
            | "multi-subs"
            | "multiple-subtitle"
            | "multi-audio"
            | "multi"
    ) || t.contains("multisub")
        || t.contains("multi-sub")
}

fn is_media_tag(token: &str) -> bool {
    parse_resolution(token).is_some()
        || parse_codec(token).is_some()
        || parse_source(token).is_some()
        || parse_audio(token).is_some()
        || parse_season_token(token).is_some()
        || is_subs_token(token)
        || matches!(
            token.to_ascii_lowercase().as_str(),
            "batch" | "complete" | "weekly" | "10bit" | "8bit" | "10-bit" | "8-bit"
        )
        || looks_like_crc(token)
}

fn looks_like_native_alt(token: &str) -> bool {
    let t = token.trim();
    if t.is_empty() || looks_like_crc(t) || is_media_tag(t) {
        return false;
    }
    let lower = t.to_ascii_lowercase();
    if matches!(
        lower.as_str(),
        "digital" | "official" | "colored" | "webtoon" | "dub" | "raw" | "ona" | "ova" | "oad"
    ) {
        return false;
    }
    // Reject pure quality bags even with commas.
    if lower.contains("web-dl")
        || lower.contains("webrip")
        || lower.contains("bdrip")
        || lower.contains("1080")
        || lower.contains("720")
        || lower.contains("hevc")
        || lower.contains("x264")
        || lower.contains("x265")
        || lower.contains("multi-sub")
        || lower.contains("dual")
    {
        return false;
    }
    let has_cjk = t.chars().any(is_cjk_kana_or_hangul);
    if has_cjk {
        return t.len() < 300;
    }
    if t.contains(' ') {
        return t.chars().any(|c| c.is_alphabetic()) && t.len() >= 5 && t.len() < 300;
    }
    // Single-word Latin alt (`Gwangjang`) — not group ids with digits/punctuation.
    t.len() >= 4 && t.len() < 40 && t.chars().all(|c| c.is_ascii_alphabetic())
}

fn looks_like_title_fragment(token: &str) -> bool {
    looks_like_native_alt(token) || token.contains('/')
}

fn is_mostly_latin(s: &str) -> bool {
    let mut letters = 0usize;
    let mut latin = 0usize;
    for c in s.chars() {
        if c.is_alphabetic() {
            letters += 1;
            if c.is_ascii_alphabetic() {
                latin += 1;
            }
        }
    }
    letters > 0 && latin * 2 >= letters
}

/// `JP / English / CN` → prefer Latin as title, rest as alts.
/// Only spaced ` / ` counts — keeps `Fate/Grand Order` and `2026/12/01` intact.
fn split_slash_titles(work: &str) -> (String, Vec<String>) {
    if !work.contains(" / ") {
        return (collapse_title(work), Vec::new());
    }
    let mut parts: Vec<String> = work
        .split(" / ")
        .map(collapse_title)
        .filter(|p| !p.is_empty())
        .collect();
    if parts.len() <= 1 {
        return (collapse_title(work), Vec::new());
    }
    let title_idx = parts.iter().position(|p| is_mostly_latin(p)).unwrap_or(0);
    let title = parts.remove(title_idx);
    (title, parts)
}

fn flatten_slash_titles(title: String, alts: Vec<String>) -> (String, Vec<String>) {
    // Keep the primary title (often JP/CN). Only re-pick Latin when splitting `a / b` inside it.
    let (title, from_title) = split_slash_titles(&title);
    let mut flat_alts = from_title;
    for item in alts {
        let (head, rest) = split_slash_titles(&item);
        if !head.is_empty() {
            flat_alts.push(strip_vol_suffix_from_alt(&head));
        }
        for r in rest {
            flat_alts.push(strip_vol_suffix_from_alt(&r));
        }
    }
    flat_alts.retain(|a| !a.is_empty() && a != &title);
    (title, flat_alts)
}

fn strip_vol_suffix_from_alt(alt: &str) -> String {
    let lower = alt.to_ascii_lowercase();
    if let Some(idx) = lower.rfind(" vol ") {
        return collapse_title(&alt[..idx]);
    }
    if let Some(idx) = lower.rfind(" volume ") {
        return collapse_title(&alt[..idx]);
    }
    collapse_title(alt)
}

fn decode_basic_entities(input: &str) -> String {
    input
        .replace("&#039;", "'")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

fn apply_manga_bracket_or_token(token: &str, mode: Mode, tags: &mut TagBag) {
    if mode == Mode::Manga {
        // `[Romaji Title vol 01-09]` → alt + optional volumes.
        if let Some(range) = volume_range_in_text(token) {
            if tags.num_bag.is_none() {
                tags.num_bag = Some(range);
                if range.start != range.end {
                    tags.is_batch = true;
                }
            }
            let name = strip_vol_suffix_from_alt(token);
            if looks_like_native_alt(&name) || looks_like_title_fragment(&name) {
                tags.alt_titles.push(name);
                return;
            }
        }
        if token.eq_ignore_ascii_case("jp")
            || token.eq_ignore_ascii_case("epub")
            || token.to_ascii_lowercase().starts_with("digital")
            || token.to_ascii_lowercase().starts_with("manga ")
        {
            tags.extras.push(token.to_owned());
            return;
        }
    }
    apply_token(token, mode, tags);
}

fn volume_range_in_text(text: &str) -> Option<NumRange> {
    let lower = text.to_ascii_lowercase();
    for marker in [" vol ", " volume ", " vols ", "vol.", "vol "] {
        if let Some(idx) = lower.find(marker) {
            let after = &lower[idx + marker.len()..];
            let after = after.trim_start_matches(['.', ' ']);
            if let Some((a, a_len)) = read_int_prefix(after) {
                let rest = &after[a_len..];
                if (rest.starts_with('-') || rest.starts_with('~'))
                    && let Some((b, _)) = read_int_prefix(&rest[1..])
                {
                    return Some(NumRange::span(a as f64, b as f64));
                }
                return Some(NumRange::single(a as f64));
            }
        }
    }
    // 第01-09巻 inside a bracket alt
    japanese_volume_in_text(text)
}

fn take_japanese_volume(work: &mut String) -> Option<NumRange> {
    let range = japanese_volume_in_text(work)?;
    // Remove the 第…巻 span from work.
    let chars: Vec<(usize, char)> = work.char_indices().collect();
    for i in 0..chars.len() {
        if chars[i].1 != '第' {
            continue;
        }
        let start = chars[i].0;
        let mut j = i + 1;
        while j < chars.len()
            && (chars[j].1.is_ascii_digit()
                || chars[j].1 == '-'
                || chars[j].1 == '~'
                || chars[j].1 == '－')
        {
            j += 1;
        }
        if j < chars.len() && chars[j].1 == '巻' {
            let end = if j + 1 < chars.len() {
                chars[j + 1].0
            } else {
                work.len()
            };
            remove_span(work, start, end);
            return Some(range);
        }
    }
    Some(range)
}

fn japanese_volume_in_text(text: &str) -> Option<NumRange> {
    let chars: Vec<char> = text.chars().collect();
    for i in 0..chars.len() {
        if chars[i] != '第' {
            continue;
        }
        let mut j = i + 1;
        let mut num = String::new();
        while j < chars.len() && chars[j].is_ascii_digit() {
            num.push(chars[j]);
            j += 1;
        }
        if num.is_empty() {
            continue;
        }
        let start: f64 = num.parse().ok()?;
        if j < chars.len() && (chars[j] == '-' || chars[j] == '~' || chars[j] == '－') {
            j += 1;
            let mut num2 = String::new();
            while j < chars.len() && chars[j].is_ascii_digit() {
                num2.push(chars[j]);
                j += 1;
            }
            if num2.is_empty() || j >= chars.len() || chars[j] != '巻' {
                continue;
            }
            let end: f64 = num2.parse().ok()?;
            return Some(NumRange::span(start, end));
        }
        if j < chars.len() && chars[j] == '巻' {
            return Some(NumRange::single(start));
        }
    }
    None
}

fn take_trailing_bare_number(work: &mut String) -> Option<f64> {
    let trimmed = work.trim_end();
    let (head, last) = trimmed.rsplit_once(|c: char| c.is_whitespace())?;
    if last.is_empty() || !last.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let n: f64 = last.parse().ok()?;
    // Years are extras/context, not chapter numbers (`… November 2026`).
    if n <= 0.0 || is_year_f64(n) {
        return None;
    }
    *work = head.trim_end().to_owned();
    Some(n)
}

fn take_trailing_bare_range(work: &mut String) -> Option<NumRange> {
    let trimmed = work.trim_end();
    let (head, last) = trimmed.rsplit_once(|c: char| c.is_whitespace())?;
    let (a, a_len) = read_int_prefix(last)?;
    let rest = &last[a_len..];
    if !(rest.starts_with('-') || rest.starts_with('~')) {
        return None;
    }
    let (b, b_len) = read_int_prefix(&rest[1..])?;
    if b < a || a_len + 1 + b_len != last.len() || is_year_span(a, b) {
        return None;
    }
    *work = head.trim_end().to_owned();
    Some(NumRange::span(a as f64, b as f64))
}

fn pull_volumes_from_alts(alts: &mut [String]) -> Option<NumRange> {
    for alt in alts.iter_mut() {
        let mut tmp = alt.clone();
        if let Some(range) = take_volume_range(&mut tmp) {
            *alt = collapse_title(&tmp);
            return Some(range);
        }
        if let Some(range) = volume_range_in_text(alt) {
            *alt = strip_vol_suffix_from_alt(alt);
            return Some(range);
        }
    }
    None
}

fn promote_title_if_empty(title: String, mut alts: Vec<String>) -> (String, Vec<String>) {
    if !title.is_empty() {
        return (title, alts);
    }
    if alts.is_empty() {
        return (title, alts);
    }
    let idx = alts.iter().position(|p| is_mostly_latin(p)).unwrap_or(0);
    let promoted = alts.remove(idx);
    (promoted, alts)
}

fn split_alt_titles(work: &str) -> (String, Vec<String>) {
    // Only split on `|` outside () / [].
    let mut parts = Vec::new();
    let mut buf = String::new();
    let mut depth = 0i32;
    for ch in work.chars() {
        match ch {
            '(' | '[' => {
                depth += 1;
                buf.push(ch);
            }
            ')' | ']' => {
                depth = depth.saturating_sub(1);
                buf.push(ch);
            }
            '|' if depth == 0 => {
                let piece = buf.trim();
                if !piece.is_empty() {
                    parts.push(piece.to_owned());
                }
                buf.clear();
            }
            _ => buf.push(ch),
        }
    }
    let piece = buf.trim();
    if !piece.is_empty() {
        parts.push(piece.to_owned());
    }
    if parts.len() <= 1 {
        return (collapse_title(work), Vec::new());
    }
    let title = parts.remove(0);
    (title, parts)
}

/// Scene-style tails: `1080p CR WEB-DL AAC2.0 H.264-VARYG`.
/// Peels release tags off the end of the title: `1080p BDRip x265 FLAC 2.0`.
///
/// Trap: a short capitalised word (`AMZN`, `NF`, but also `Lock`, `Piece`) only goes when real tags stand next to it.
/// Alone it is part of the title: `Blue Lock` stays `Blue Lock`.
fn strip_trailing_media_words(work: &mut String, tags: &mut TagBag) {
    let mut took_tag = false;
    let mut took_uploader = false;
    loop {
        let trimmed = work.trim_end();
        if trimmed.is_empty() {
            *work = String::new();
            return;
        }
        let Some((head, last)) = trimmed.rsplit_once(|c: char| c.is_whitespace()) else {
            if absorb_tag_word(trimmed, tags) || (took_tag && is_site_word(trimmed)) {
                *work = String::new();
            }
            return;
        };
        let head = head.trim_end();
        // Split `H.264-VARYG` into codec + keep `-VARYG` glued for the group pass.
        if let Some((left, right)) = last.rsplit_once('-')
            && looks_like_scene_group(right)
            && absorb_tag_word(left, tags)
        {
            *work = format!("{head} -{right}");
            took_tag = true;
            continue;
        }
        if absorb_tag_word(last, tags) {
            *work = head.to_owned();
            took_tag = true;
            continue;
        }
        let tags_before = tag_run(head);
        // `FLAC 2.0`: the channel layout belongs to the audio before it.
        if is_channel_layout(last) && tags_before > 0 {
            *work = head.to_owned();
            continue;
        }
        if (took_tag || tags_before > 0) && (take_opus(last, tags) || is_site_word(last)) {
            *work = head.to_owned();
            continue;
        }
        // `… x265 FLAC Vyndros`: one name after a run of tags is who made it, not the title.
        if !took_tag && !took_uploader && tags_before >= 2 && is_uploader_word(last) {
            tags.extras.push(last.to_owned());
            *work = head.to_owned();
            took_uploader = true;
            continue;
        }
        break;
    }
    *work = work.trim().to_owned();
}

/// How many words at the end of `text` are release tags.
fn tag_run(text: &str) -> usize {
    text.split_whitespace()
        .rev()
        .take_while(|w| is_channel_layout(w) || absorb_tag_word(w, &mut TagBag::default()))
        .count()
}

/// `2.0`, `5.1`, `7.1`.
fn is_channel_layout(word: &str) -> bool {
    let b = word.as_bytes();
    b.len() == 3 && (b'1'..=b'9').contains(&b[0]) && b[1] == b'.' && b[2].is_ascii_digit()
}

/// A plain name: letters, maybe a hyphen, no digits.
fn is_uploader_word(word: &str) -> bool {
    let w = word.trim();
    (2..=16).contains(&w.len())
        && w.chars().all(|c| c.is_ascii_alphabetic() || c == '-')
        && w.chars().next().is_some_and(|c| c.is_ascii_alphabetic())
        && !is_media_tag(w)
}

/// A word that can only be a release tag: resolution, codec, source, audio, subtitles, bit depth.
fn absorb_tag_word(word: &str, tags: &mut TagBag) -> bool {
    let w = word.trim();
    if w.is_empty() {
        return false;
    }
    let lower = w.to_ascii_lowercase();
    if let Some(res) = parse_resolution(w) {
        tags.resolution = Some(res);
        return true;
    }
    if let Some(codec) = parse_codec(w) {
        tags.video_codec = Some(codec);
        return true;
    }
    if let Some(src) = parse_source(w) {
        tags.source = Some(src);
        return true;
    }
    // `Opus` is also a word in titles (`Magnum Opus`): it needs a tag beside it, see `take_opus`.
    if let Some(a) = whole_audio_word(w)
        && a != "Opus"
    {
        tags.audio = Some(a);
        return true;
    }
    if is_subs_token(w) {
        tags.subs_lang = Some(w.to_owned());
        return true;
    }
    matches!(
        lower.as_str(),
        "multi" | "10bit" | "8bit" | "10-bit" | "8-bit" | "tv"
    )
}

/// An audio tag that is the whole word: `FLAC`, `AAC2.0`, `EAC3`, `DDP5.1`, `Dual-Audio`. Never one inside a title word (`Isaac`, `Individual`).
fn whole_audio_word(word: &str) -> Option<String> {
    let lower = word
        .trim_matches(|c: char| c.is_whitespace() || matches!(c, '(' | ')' | '[' | ']' | ','))
        .to_ascii_lowercase();
    if matches!(lower.as_str(), "dual" | "dual-audio" | "dualaudio") {
        return Some("Dual-Audio".into());
    }
    let letters = lower.trim_end_matches(|c: char| c.is_ascii_digit() || c == '.');
    if !letters.chars().all(|c| c.is_ascii_alphabetic()) {
        return None;
    }
    match letters {
        "aac" | "flac" | "opus" | "ddp" | "eac" | "ac" => parse_audio(&lower),
        _ => None,
    }
}

/// `Opus` as the audio tag, only when tags stand next to it.
fn take_opus(word: &str, tags: &mut TagBag) -> bool {
    if whole_audio_word(word).as_deref() != Some("Opus") {
        return false;
    }
    tags.audio = Some("Opus".into());
    true
}

/// Streaming sites and short all-letter tags (`CR`, `AMZN`, `NF`). Title words look the same, so these need tags beside them.
fn is_site_word(word: &str) -> bool {
    let lower = word.trim().to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "cr" | "adn"
            | "hidive"
            | "bilibili"
            | "iq"
            | "amzn"
            | "nf"
            | "hmax"
            | "dsnp"
            | "atvp"
            | "pcok"
            | "hulu"
            | "stan"
            | "viki"
            | "abema"
            | "tver"
            | "nhk"
            | "fod"
            | "unext"
            | "dmm"
            | "wowow"
            | "sg"
            | "sg.web"
    ) || is_scene_site_tag(word)
}

/// Any release tag, the site words included. For checks where a lone word is enough.
fn absorb_media_word(word: &str, tags: &mut TagBag) -> bool {
    absorb_tag_word(word, tags) || is_site_word(word)
}

fn is_scene_site_tag(w: &str) -> bool {
    let t = w.trim();
    let len = t.len();
    // Letters/dots only — digits would eat `S01E17` / episode tails.
    (2..=6).contains(&len)
        && t.chars().all(|c| c.is_ascii_alphabetic() || c == '.')
        && t.chars().any(|c| c.is_ascii_uppercase())
        && parse_codec(t).is_none()
        && parse_source(t).is_none()
}

fn looks_like_scene_group(token: &str) -> bool {
    let t = token.trim();
    t.len() >= 3
        && t.len() <= 12
        && t.chars().all(|c| c.is_ascii_alphanumeric())
        && t.chars().any(|c| c.is_ascii_uppercase())
        && !absorb_media_word(t, &mut TagBag::default())
        && !is_episode_number(t)
}

/// "Show - S02E03" and "S02E03-E04" end in an episode, not in a group.
fn is_episode_number(token: &str) -> bool {
    find_sxxexx(&mut token.to_owned(), &mut TagBag::default()).is_some()
        || token
            .strip_prefix(['E', 'e'])
            .is_some_and(|rest| rest.chars().all(|c| c.is_ascii_digit()))
}

fn take_trailing_scene_group(work: &mut String, tags: &mut TagBag) -> Option<String> {
    let trimmed = work.trim_end();
    if let Some((head, last)) = trimmed.rsplit_once('-') {
        let last = last.trim().to_owned();
        if looks_like_scene_group(&last) {
            *work = head.trim_end().to_owned();
            strip_trailing_media_words(work, tags);
            return Some(last);
        }
    }
    None
}

fn looks_like_crc(token: &str) -> bool {
    token.len() == 8 && token.chars().all(|c| c.is_ascii_hexdigit())
}

fn looks_like_group_name(token: &str) -> bool {
    let lower = token.to_ascii_lowercase();
    if matches!(
        lower.as_str(),
        "digital"
            | "official"
            | "colored"
            | "webtoon"
            | "batch"
            | "complete"
            | "jp"
            | "en"
            | "fr"
            | "epub"
            | "raw"
    ) {
        return false;
    }
    if token.chars().all(|c| c.is_ascii_digit()) {
        return false; // years
    }
    // `2025-2026` year spans are not groups.
    if let Some((a, a_len)) = read_int_prefix(token) {
        let rest = &token[a_len..];
        if (rest.starts_with('-') || rest.starts_with('~'))
            && let Some((b, b_len)) = read_int_prefix(&rest[1..])
            && a_len + 1 + b_len == token.len()
            && (is_year_span(a, b) || is_year_like(a) || is_year_like(b))
        {
            return false;
        }
    }
    if token.len() <= 2 && token.chars().all(|c| c.is_ascii_alphabetic()) {
        return false;
    }
    !token.is_empty() && token.len() < 40
}

fn remove_word_ci(work: &str, word: &str) -> String {
    let mut out = String::with_capacity(work.len());
    for w in work.split_whitespace() {
        if w.eq_ignore_ascii_case(word) {
            continue;
        }
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(w);
    }
    out
}

fn collapse_title(work: &str) -> String {
    let mut out = String::with_capacity(work.len());
    let mut gap = false;
    for c in work.chars() {
        if c.is_whitespace() {
            gap = !out.is_empty();
        } else {
            if gap {
                out.push(' ');
                gap = false;
            }
            out.push(c);
        }
    }
    out.trim_matches(|c: char| matches!(c, '-' | '_' | '.' | ' '))
        .to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Debug, Deserialize)]
    struct FixtureRow {
        input: String,
        expect: ParsedRelease,
    }

    fn assert_fixtures(json: &str, mode: Mode) {
        let rows: Vec<FixtureRow> = serde_json::from_str(json).expect("fixture json");
        assert!(!rows.is_empty(), "fixture table is empty");
        for row in rows {
            let got = parse(&row.input, mode);
            assert_eq!(
                got,
                row.expect,
                "parse mismatch\ninput: {}\ngot:    {}\nexpect: {}",
                row.input,
                serde_json::to_string(&got).unwrap_or_default(),
                serde_json::to_string(&row.expect).unwrap_or_default()
            );
        }
    }

    #[test]
    fn anime_fixture_table() {
        assert_fixtures(include_str!("fixtures/anime.json"), Mode::Anime);
    }

    #[test]
    fn manga_fixture_table() {
        assert_fixtures(include_str!("fixtures/manga.json"), Mode::Manga);
    }

    #[test]
    fn spec_subsplease_frieren() {
        let p = parse(
            "[SubsPlease] Sousou no Frieren - 28 (1080p) [7F3A91C2].mkv",
            Mode::Anime,
        );
        assert_eq!(p.group.as_deref(), Some("SubsPlease"));
        assert_eq!(p.title, "Sousou no Frieren");
        assert_eq!(p.episodes, Some(NumRange::single(28.0)));
        assert_eq!(p.resolution.as_deref(), Some("1080p"));
        assert_eq!(p.crc.as_deref(), Some("7F3A91C2"));
        assert_eq!(p.extension.as_deref(), Some("mkv"));
    }

    #[test]
    fn spec_judas_frieren_batch() {
        let p = parse(
            "[Judas] Sousou no Frieren (Season 1) [1080p][HEVC x265 10bit] (Batch)",
            Mode::Anime,
        );
        assert_eq!(p.group.as_deref(), Some("Judas"));
        assert_eq!(p.title, "Sousou no Frieren");
        assert_eq!(p.season, Some(1));
        assert!(p.is_batch);
        assert_eq!(p.resolution.as_deref(), Some("1080p"));
        assert_eq!(p.video_codec.as_deref(), Some("HEVC"));
        // Episode span is only set when the filename has a range ("when known").
        assert!(p.episodes.is_none());
    }

    #[test]
    fn uploader_word_and_end_bracket_group() {
        let p = parse(
            "Grand Blue S02 [2025] COMPLETE 1080p BDRip x265 FLAC 2.0 Kira [SEV]",
            Mode::Anime,
        );
        assert_eq!(p.title, "Grand Blue");
        assert_eq!(p.group.as_deref(), Some("SEV"));
        assert_eq!(p.season, Some(2));
        assert!(p.is_batch);
        assert_eq!(p.resolution.as_deref(), Some("1080p"));
        assert_eq!(p.source.as_deref(), Some("BD"));
        assert_eq!(p.video_codec.as_deref(), Some("HEVC"));
        assert_eq!(p.audio.as_deref(), Some("FLAC"));
    }

    #[test]
    fn short_title_words_are_not_site_tags() {
        assert_eq!(
            parse("[Group] Blue Lock - 03 [1080p]", Mode::Anime).title,
            "Blue Lock"
        );
        let p = parse(
            "[NanakoRaws] One Piece - 998 (BS8 TV 1080p HEVC AAC)",
            Mode::Anime,
        );
        assert_eq!(p.title, "One Piece");
        let p = parse("Blue Lock S01 1080p AMZN WEB-DL DDP2.0 H.264", Mode::Anime);
        assert_eq!(p.title, "Blue Lock");
        assert_eq!(p.season, Some(1));
    }

    #[test]
    fn audio_words_inside_title_words_are_title() {
        assert_eq!(
            parse("[Group] Magnum Opus - 03 [1080p]", Mode::Anime).title,
            "Magnum Opus"
        );
        assert_eq!(
            parse("[Group] Magnum Opus Ride - 03 [1080p]", Mode::Anime).title,
            "Magnum Opus Ride"
        );
        assert_eq!(
            parse("[Group] The Binding of Isaac - 01 [1080p]", Mode::Anime).title,
            "The Binding of Isaac"
        );
        let p = parse("Some Show S01 1080p BDRip x265 Opus", Mode::Anime);
        assert_eq!(p.title, "Some Show");
        assert_eq!(p.audio.as_deref(), Some("Opus"));
    }

    #[test]
    fn a_long_uploader_name_after_tags_leaves_the_title() {
        let p = parse(
            "Grand Blue S02 COMPLETE 1080p BDRip x265 FLAC 2.0 Vyndros",
            Mode::Anime,
        );
        assert_eq!(p.title, "Grand Blue");
        assert!(p.extras.iter().any(|e| e == "Vyndros"));
    }

    #[test]
    fn end_bracket_words_that_are_not_groups() {
        let p = parse("Some Show S01 1080p WEB x264 [Uncensored]", Mode::Anime);
        assert_eq!(p.group, None);
        let p = parse("[Leading] Some Show - 01 [1080p] [SEV]", Mode::Anime);
        assert_eq!(p.group.as_deref(), Some("Leading"));
    }

    #[test]
    fn a_chapter_marker_without_a_space() {
        for name in ["Vagabond Vol.02 Ch.014", "Vagabond v02 ch14"] {
            let p = parse(name, Mode::Manga);
            assert_eq!(p.title, "Vagabond", "{name}");
            assert_eq!(p.volumes, Some(NumRange::single(2.0)), "{name}");
            assert_eq!(p.chapters, Some(NumRange::single(14.0)), "{name}");
        }
        assert_eq!(parse("Mach2", Mode::Manga).title, "Mach2");
        let range = Some(NumRange::span(14.0, 15.0));
        for name in [
            "Vagabond ch14-15",
            "Vagabond c14-15",
            "Vagabond c14-c15",
            "Vagabond Ch.14-Ch.15",
            "Vagabond c14 - c15",
        ] {
            assert_eq!(parse(name, Mode::Manga).chapters, range, "{name}");
        }
    }

    #[test]
    fn spec_dandadan_chapter() {
        let p = parse("Dandadan c178 (2026) (Digital) (1r0n)", Mode::Manga);
        assert_eq!(p.title, "Dandadan");
        assert_eq!(p.chapters, Some(NumRange::single(178.0)));
        assert_eq!(p.group.as_deref(), Some("1r0n"));
        assert!(p.extras.iter().any(|e| e == "Digital"));
        assert!(p.extras.iter().any(|e| e == "2026"));
    }

    #[test]
    fn spec_berserk_volumes() {
        let p = parse("Berserk v01-41 (Digital) (danke-Empire)", Mode::Manga);
        assert_eq!(p.title, "Berserk");
        assert_eq!(p.volumes, Some(NumRange::span(1.0, 41.0)));
        assert!(p.is_batch);
        assert_eq!(p.group.as_deref(), Some("danke-Empire"));
    }

    #[test]
    fn maps_4k_and_version() {
        let p = parse("[Group] Show - 07v2 (4K).mkv", Mode::Anime);
        assert_eq!(p.episodes, Some(NumRange::single(7.0)));
        assert_eq!(p.version, Some(2));
        assert_eq!(p.resolution.as_deref(), Some("2160p"));
    }

    #[test]
    fn normalize_unifies_ou() {
        assert_eq!(normalize_title("Shōgun"), "shougun");
        assert_eq!(normalize_title("Shogun Season 1"), "shogun");
    }

    #[test]
    fn a_volume_with_a_name_of_its_own_counts_before_the_dash() {
        for (name, title, volume) in [
            (
                "Pokémon Adventures v08 - Gold & Silver v01 (2018) (Digital) (Fan).cbz",
                "Pokémon Adventures",
                8.0,
            ),
            (
                "Pokémon Adventures v56 - X•Y v01 (2022) (Digital) (Fan).cbz",
                "Pokémon Adventures",
                56.0,
            ),
            (
                "Pokémon Adventures v54 - Black 2 & White 2 v03 (2021) (Digital) (Fan).cbz",
                "Pokémon Adventures",
                54.0,
            ),
            ("Berserk Vol. 3 - Golden Age Vol. 1.cbz", "Berserk", 3.0),
        ] {
            let parsed = parse(name, Mode::Manga);
            assert_eq!(parsed.volumes, Some(NumRange::single(volume)), "{name}");
            assert_eq!(parsed.title, title, "{name}");
        }
        // Nothing between them: two volumes, whatever that was read as before.
        assert_ne!(
            parse("Berserk v01 - v05 (Digital).cbz", Mode::Manga).volumes,
            Some(NumRange::single(1.0))
        );
    }

    #[test]
    fn a_name_without_its_marks_keeps_everything_else() {
        assert_eq!(without_marks("Pokémon Adventures"), "Pokemon Adventures");
        assert_eq!(without_marks("Poke\u{301}mon"), "Pokemon");
        assert_eq!(without_marks("Shōgun: Çà & Là"), "Shogun: Ca & La");
        assert_eq!(without_marks("葬送のフリーレン ガ"), "葬送のフリーレン ガ");
    }

    #[test]
    fn normalize_keeps_cjk() {
        assert_eq!(normalize_title("葬送のフリーレン"), "葬送のフリーレン");
        assert_eq!(normalize_title("アオのハコ Season 2"), "アオのハコ");
        assert_eq!(normalize_title("青之箱 第二季"), "青之箱");
        assert_eq!(normalize_title("광장"), "광장");
    }

    #[test]
    fn h264_is_codec_not_extension() {
        let p = parse(
            "[ToonsHub] Shin Tennis no Ouji-sama S05E10 1080p AMZN WEB-DL DDP2.0 H.264",
            Mode::Anime,
        );
        assert_eq!(p.extension, None);
        assert_eq!(p.video_codec.as_deref(), Some("AVC"));
        assert_eq!(p.resolution.as_deref(), Some("1080p"));
        assert_eq!(p.episodes, Some(NumRange::single(10.0)));
        assert_eq!(p.season, Some(5));
        assert!(!p.title.contains("1080p"));
        assert!(!p.title.contains("AMZN"));
    }

    #[test]
    fn year_is_not_a_manga_chapter() {
        let p = parse(
            "Monthly Emaqi Volumes Update - November 2026 (Digital) (Rillant)",
            Mode::Manga,
        );
        assert!(p.chapters.is_none(), "year must not be a chapter: {:?}", p);
        assert!(p.title.contains("2026") || p.extras.iter().any(|e| e == "2026"));
    }

    #[test]
    fn pipe_rhs_still_yields_volumes() {
        let p = parse(
            "Saigo no Elf | The Last Elf v01-03 (2025-2026) (Digital) (group)",
            Mode::Manga,
        );
        assert_eq!(p.volumes, Some(NumRange::span(1.0, 3.0)));
        assert_ne!(p.group.as_deref(), Some("2025-2026"));
        assert!(
            p.extras.iter().any(|e| e.contains("2025")) || p.title.contains("2025"),
            "year span should not become volumes: {:?}",
            p
        );
    }

    /// How files in a library folder are named: Enten's own way, Plex's, and what people type.
    #[test]
    fn library_file_names() {
        for (name, title, season, episode) in [
            (
                "Frieren - S02E03 [Kira][1080p].mkv",
                "Frieren",
                Some(2),
                3.0,
            ),
            ("Frieren - S02E03.mkv", "Frieren", Some(2), 3.0),
            ("Frieren - S01E05v2.mkv", "Frieren", Some(1), 5.0),
            ("Frieren - S02E03 - The Title.mkv", "Frieren", Some(2), 3.0),
            (
                "Frieren.S02E03.1080p.WEB.x264-Kitsune.mkv",
                "Frieren",
                Some(2),
                3.0,
            ),
            (
                "Frieren.S01E03.Killing.Magic.DDP5.1.H.264-Kitsune.mkv",
                "Frieren",
                Some(1),
                3.0,
            ),
            ("Frieren - 1x05.mkv", "Frieren", Some(1), 5.0),
            ("Frieren Ep 05.mkv", "Frieren", None, 5.0),
            ("S01E05.mkv", "", Some(1), 5.0),
            ("Episode 05.mkv", "", None, 5.0),
            ("E05.mkv", "", None, 5.0),
        ] {
            let p = parse(name, Mode::Anime);
            assert_eq!(p.title, title, "{name}");
            assert_eq!(p.season, season, "{name}");
            assert_eq!(p.episodes, Some(NumRange::single(episode)), "{name}");
        }
        let scene = parse("Frieren.S02E03.1080p.WEB.x264-Kitsune.mkv", Mode::Anime);
        assert_eq!(scene.group.as_deref(), Some("Kitsune"));
        assert_eq!(parse("Eden.mkv", Mode::Anime).title, "Eden");
        assert_eq!(parse("Re.Zero.mkv", Mode::Anime).title, "Re.Zero");
        let two = parse("Frieren - S01E01-E02 [Kira].mkv", Mode::Anime);
        assert_eq!(two.episodes, Some(NumRange::span(1.0, 2.0)));
        assert_eq!(two.title, "Frieren");
    }

    #[test]
    fn uncensored_suffix_still_takes_episode() {
        let p = parse("Title - 09 Uncensored (1080p)", Mode::Anime);
        assert_eq!(p.episodes, Some(NumRange::single(9.0)));
        assert_eq!(p.resolution.as_deref(), Some("1080p"));
    }

    #[test]
    fn fullwidth_japanese_episode() {
        let p = parse("名探偵プリキュア！ 第２８話", Mode::Anime);
        assert_eq!(p.episodes, Some(NumRange::single(28.0)));
    }

    #[test]
    fn wxh_resolution() {
        let p = parse("[G] Show - 01 (1280x720).mkv", Mode::Anime);
        assert_eq!(p.resolution.as_deref(), Some("720p"));
    }

    /// `REWRITE_FIXTURES=1 cargo test -p enten-app rewrite_fixtures -- --ignored`
    #[test]
    #[ignore = "run manually to rebaseline fixture expects after parser changes"]
    fn rewrite_fixtures() {
        fn rewrite(path: &str, mode: Mode) {
            #[derive(Deserialize)]
            struct Row {
                input: String,
            }
            #[derive(Serialize)]
            struct Out {
                input: String,
                expect: ParsedRelease,
            }
            let full = Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
            let rows: Vec<Row> =
                serde_json::from_str(&std::fs::read_to_string(&full).unwrap()).unwrap();
            let out: Vec<Out> = rows
                .into_iter()
                .map(|r| Out {
                    expect: parse(&r.input, mode),
                    input: r.input,
                })
                .collect();
            let text = serde_json::to_string_pretty(&out).unwrap();
            std::fs::write(full, text + "\n").unwrap();
        }
        use std::path::Path;
        rewrite("src/parse/fixtures/anime.json", Mode::Anime);
        rewrite("src/parse/fixtures/manga.json", Mode::Manga);
    }

    #[test]
    fn jp_paren_and_slash_become_alts() {
        let p = parse(
            "[Gecko] GelPiyo - S01E17 (ゲルぴよ) [TVER.WEB-DL 1080P AVC, AAC][4E186538]",
            Mode::Anime,
        );
        assert_eq!(p.title, "GelPiyo");
        assert!(p.alt_titles.iter().any(|a| a == "ゲルぴよ"));
        assert_eq!(p.episodes, Some(NumRange::single(17.0)));

        let p = parse(
            "[AI-Raws] 葬送のフリーレン / Frieren: Beyond Journey`s End / 葬送的芙莉莲 S1 [BDRip 1080p]",
            Mode::Anime,
        );
        assert!(
            p.title.contains("Frieren") || p.alt_titles.iter().any(|a| a.contains("Frieren")),
            "latin title should surface: {:?}",
            p
        );
        assert!(
            p.alt_titles.iter().any(|a| a.contains("フリーレン")) || p.title.contains("フリーレン"),
            "jp should surface: {:?}",
            p
        );
        assert_eq!(p.season, Some(1));
        assert!(p.is_batch);
    }
}
