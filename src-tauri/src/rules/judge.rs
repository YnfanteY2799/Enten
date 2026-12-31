//! What a rule thinks of a release. Pure, so every case can be tested with a clock that stands still.

use super::names::Found;
use super::types::{ANY, Audio, Batches, GroupWait, ReleasePrefs, TRUSTED};
use crate::parse::ParsedRelease;
use crate::settings::Mode;
use crate::sources::{self, SearchHit};

pub const MINUTE: i64 = 60_000;
pub const HOUR: i64 = 60 * MINUTE;
pub const DAY: i64 = 24 * HOUR;
/// A BD comes out months after the last episode.
const BD_DAYS: i64 = 180;

/// A release of a followed series.
#[derive(Debug, Clone)]
pub struct Candidate {
    pub hit: SearchHit,
    /// Every source that has it.
    pub sources: Vec<String>,
    /// The language of the source, for names that say none.
    pub lang: String,
    pub parsed: ParsedRelease,
    pub found: Found,
    pub seen_at: i64,
}

impl Candidate {
    pub fn published(&self) -> Option<i64> {
        self.hit.published_unix.map(|at| at * 1000)
    }

    pub fn is_bd(&self) -> bool {
        self.parsed.source.as_deref() == Some("BD")
    }

    pub fn version(&self) -> i64 {
        self.parsed.version.map_or(1, i64::from).max(1)
    }

    pub fn tier(&self) -> &'static str {
        if self.is_bd() { "bd" } else { "web" }
    }
}

/// The name of a group as it is compared.
pub fn group_key(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn same_codec(codec: Option<&str>, wanted: &str) -> bool {
    let plain = |codec: &str| match group_key(codec).as_str() {
        "h265" | "x265" | "hevc" => "hevc".to_string(),
        "h264" | "x264" | "avc" => "avc".to_string(),
        other => other.to_string(),
    };
    codec.is_some_and(|codec| plain(codec) == plain(wanted))
}

/// Why a release is not what the rule asks for. The groups are another question: they can only be a matter of time.
pub fn unfit(want: &ReleasePrefs, one: &Candidate) -> Option<&'static str> {
    let (hit, parsed) = (&one.hit, &one.parsed);
    if hit.remake {
        return Some("remake");
    }
    if want.trusted_only == Some(true) && !hit.trusted {
        return Some("untrusted");
    }
    // A source that does not say how many is let through, as in Search.
    if let (Some(least), Some(seeders)) = (want.min_seeders, hit.seeders)
        && i64::from(seeders) < least
    {
        return Some("seeders");
    }
    // A series can say "any" where the mode says 1080p.
    if let Some(wanted) = want.resolution.as_deref().filter(|wanted| *wanted != "any")
        && !sources::has_quality(&hit.title, parsed, want.mode, wanted)
    {
        return Some("resolution");
    }
    let codec = parsed.video_codec.as_deref();
    if want
        .codec_include
        .as_deref()
        .is_some_and(|wanted| !same_codec(codec, wanted))
        || want
            .codec_exclude
            .as_deref()
            .is_some_and(|unwanted| same_codec(codec, unwanted))
    {
        return Some("codec");
    }
    let audio = match want.audio {
        Some(Audio::Dual) => Some("dual"),
        Some(Audio::Jp) => Some("ja"),
        Some(Audio::Any) | None => None,
    };
    if audio.is_some_and(|wanted| !sources::has_audio(&parsed.languages, wanted)) {
        return Some("audio");
    }
    if let Some(wanted) = want.sub_lang.as_deref().filter(|lang| *lang != "any")
        && !sources::has_subs(
            &parsed.languages,
            wanted,
            hit.category.as_deref(),
            &one.lang,
        )
    {
        return Some("subs");
    }
    let title = hit.title.to_lowercase();
    let has = |word: &String| title.contains(&word.trim().to_lowercase());
    if !want.words_in.iter().all(has) || want.words_out.iter().any(has) {
        return Some("words");
    }
    None
}

/// The place of a release in the list of groups, and how long it has to wait there. `None`: nobody asked for it.
pub fn group_place(
    groups: &[GroupWait],
    group: Option<&str>,
    trusted: bool,
) -> Option<(usize, i64)> {
    if groups.is_empty() {
        return Some((0, 0));
    }
    let key = group.map(group_key);
    let at = groups.iter().position(|one| match one.name.as_str() {
        ANY => true,
        TRUSTED => trusted,
        name => key.as_deref() == Some(group_key(name).as_str()),
    })?;
    Some((at, groups[at].after_min.max(0) * MINUTE))
}

fn place_of(want: &ReleasePrefs, one: &Candidate) -> Option<(usize, i64)> {
    group_place(&want.groups, one.parsed.group.as_deref(), one.hit.trusted)
}

/// The best one first, of those that are good enough by now.
fn sort_best(want: &ReleasePrefs, ones: &mut [&Candidate]) {
    let lines = |one: &Candidate| match one.parsed.resolution.as_deref() {
        Some("1080p") => 0,
        Some("1440p") => 1,
        Some("720p") => 2,
        Some("2160p") => 3,
        Some(_) => 5,
        None => 4,
    };
    ones.sort_by_key(|one| {
        (
            place_of(want, one).map_or(usize::MAX, |(at, _)| at),
            std::cmp::Reverse(one.hit.rank),
            // Two of what was asked for do not differ by it.
            lines(one),
            std::cmp::Reverse(one.version()),
            !one.hit.trusted,
            std::cmp::Reverse(one.hit.seeders),
            one.hit.published_unix,
        )
    });
}

#[derive(Debug)]
pub enum Pick<'a> {
    /// Good enough now, the best first.
    Now(Vec<&'a Candidate>),
    /// The first one that will be, and when.
    Later(i64, &'a Candidate),
    Never,
}

/// What to take of one episode or chapter. `first_seen` is when its first release was seen, whoever made it.
pub fn pick<'a>(
    want: &ReleasePrefs,
    fitting: &[&'a Candidate],
    first_seen: i64,
    now: i64,
) -> Pick<'a> {
    let placed = fitting
        .iter()
        .filter_map(|one| Some((first_seen + place_of(want, one)?.1, *one)));
    let (ready, later): (Vec<_>, Vec<_>) = placed.partition(|(from, _)| *from <= now);
    let mut ready: Vec<&Candidate> = ready.into_iter().map(|(_, one)| one).collect();
    if !ready.is_empty() {
        sort_best(want, &mut ready);
        return Pick::Now(ready);
    }
    match later.into_iter().min_by_key(|(from, _)| *from) {
        Some((from, one)) => Pick::Later(from, one),
        None => Pick::Never,
    }
}

pub fn has_place(want: &ReleasePrefs, one: &Candidate) -> bool {
    place_of(want, one).is_some()
}

/// Whether a release with several is wanted, that would bring `missing` of them.
pub fn wants_batch(want: &ReleasePrefs, missing: usize, ended: bool) -> bool {
    match want.batches {
        Some(Batches::WhenBehind) => missing >= 2,
        Some(Batches::PreferFinished) => ended && missing >= 2,
        Some(Batches::Never) | None => false,
    }
}

/// The release that Enten fetched for an episode.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Have {
    pub group: Option<String>,
    pub version: i64,
    pub is_bd: bool,
    pub taken_at: i64,
    pub was_replaced: bool,
}

/// What makes a release better than the one that was taken. `finale` is when the last episode came out, once it did.
pub fn better(
    want: &ReleasePrefs,
    have: &Have,
    one: &Candidate,
    finale: Option<i64>,
    now: i64,
) -> Option<&'static str> {
    if unfit(want, one).is_some() || !has_place(want, one) {
        return None;
    }
    let key = |group: Option<&str>| group.map(group_key).filter(|key| !key.is_empty());
    if want.upgrade_bd
        && one.is_bd()
        && !have.is_bd
        && finale.is_some_and(|at| now >= at && now - at <= BD_DAYS * DAY)
    {
        return Some("bd");
    }
    // Within the hours a mistake is corrected in. Afterwards it is what the user watches.
    if now - have.taken_at > want.upgrade_window_h.max(0) * HOUR || one.is_bd() != have.is_bd {
        return None;
    }
    let ours = key(have.group.as_deref());
    let theirs = key(one.parsed.group.as_deref());
    if want.upgrade_v2 && ours.is_some() && ours == theirs && have.version == 1 && one.version() > 1
    {
        return Some("v2");
    }
    if want.upgrade_group && !have.was_replaced && !want.groups.is_empty() && ours != theirs {
        // Whether the one that is here was from a trusted uploader is not known any more: it counts as if it was.
        let ours = group_place(&want.groups, have.group.as_deref(), true);
        let ours = ours.map_or(usize::MAX, |(at, _)| at);
        if place_of(want, one).is_some_and(|(at, _)| at < ours) {
            return Some("better_group");
        }
    }
    None
}

/// The number a mode counts in, as its names have it.
pub fn is_main(mode: Mode, kind: &str) -> bool {
    kind == super::names::main_kind(mode)
}
