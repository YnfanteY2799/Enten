//! What else a search asks (F187): the number counted the other way, and the other names of the series.
//!
//! Nothing is guessed. The names are those of the series the words mean, and a number is only turned when it is known
//! how many episodes the seasons before it have.

use std::collections::HashSet;
use std::sync::LazyLock;
use std::time::{Duration, Instant};

use regex::Regex;

use super::relations::{self, Graph};
use super::{SeriesMatch, SeriesMatcher, title_of};
use crate::clock::now_ms;
use crate::db::Db;
use crate::error::IpcError;
use crate::parse;
use crate::rules::{is_part, season_in};
use crate::settings::Mode;
use crate::trackers::media::Media;

/// A source is asked no more than this besides what was typed.
const MOST: usize = 3;
/// No story has more parts. It only ends a circle.
const MOST_PARTS: usize = 40;
/// Requests to AniList for one search. What it says is kept, so the next search goes on from there.
const MOST_ASKS: usize = 8;
/// No new request after this long: the names are not kept waiting for a number.
const PATIENCE: Duration = Duration::from_secs(8);

/// The words of a query that are not the title.
#[derive(Debug, Default, PartialEq)]
struct Rest {
    /// "05", "S02E03", "2nd Season", "vol 3".
    number: String,
    /// A group, a resolution.
    others: String,
}

/// As they are, because a compared title has no season in it.
fn words(text: &str) -> HashSet<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(str::to_lowercase)
        .collect()
}

/// "Frieren 30": the words before a bare number, and the number. It can also be a part of the title, as in "Zom 100".
fn tail(title: &str) -> Option<(&str, f64)> {
    let (name, number) = title.rsplit_once(' ')?;
    let is_number = (1..=4).contains(&number.len()) && number.chars().all(|c| c.is_ascii_digit());
    let number = number.parse().ok().filter(|_| is_number)?;
    Some((name.trim_end_matches([' ', '-']), number))
}

impl Rest {
    fn of(query: &str, title: &str) -> Self {
        static NUMBER: LazyLock<Option<Regex>> = LazyLock::new(|| {
            Regex::new(
                r"(?ix)^(?: s\d{1,2}(?:e\d{1,4}(?:v\d)?)? | \#?\d{1,4}(?:\.\d)?(?:v\d)?(?:-\d{1,4})? | \d{1,2}(?:st|nd|rd|th)
                    | (?:e|ep|episode|c|ch|chapter|v|vol|volume)\.?(?:\d{1,4}(?:\.\d)?(?:-\d{1,4})?)? | season )$",
            )
            .ok()
        });
        let of_title = words(title);
        let (mut number, mut others) = (Vec::new(), Vec::new());
        for token in query.split_whitespace() {
            let token = token.trim_matches(['[', ']', '(', ')', '{', '}']);
            let own = words(token);
            if own.is_empty() || own.is_subset(&of_title) {
                continue;
            }
            let is_quality = matches!(token, "480" | "720" | "1080" | "2160");
            if !is_quality && NUMBER.as_ref().is_some_and(|number| number.is_match(token)) {
                number.push(token);
            } else {
                others.push(token);
            }
        }
        Self {
            number: number.join(" "),
            others: others.join(" "),
        }
    }
}

/// One part of a story: a season, or the second half of one.
#[derive(Debug, Clone)]
struct Piece {
    season: u32,
    titles: Vec<String>,
    episodes: Option<f64>,
}

fn is_serial(media: &Media) -> bool {
    matches!(
        media.format.as_deref(),
        Some("TV" | "TV_SHORT" | "ONA") | None
    )
}

/// The only one of these that goes on with the story. A film between two seasons is passed through.
async fn step(db: &Db, near: &[i64]) -> Result<Option<Media>, IpcError> {
    let known = relations::media_of(db, near).await?;
    let (serials, others): (Vec<Media>, Vec<Media>) = known.into_values().partition(is_serial);
    let mut those = if serials.is_empty() { others } else { serials };
    Ok(those.pop().filter(|_| those.is_empty()))
}

/// The seasons of a story from the first one on, as far as it is certain which is which, and the entry to ask AniList about to know more.
async fn seasons(
    db: &Db,
    graph: &Graph,
    anilist: i64,
    mode: Mode,
    now: i64,
) -> Result<(Option<Vec<Piece>>, Option<i64>), IpcError> {
    let mut seen = HashSet::from([anilist]);
    let mut first = anilist;
    loop {
        // One that was never asked about could have others before it.
        if !graph.was_asked(first) {
            return Ok((None, Some(first)));
        }
        let earlier = graph.prequels(first);
        if earlier.is_empty() {
            break;
        }
        match step(db, &earlier).await? {
            Some(one) if seen.insert(one.id) && seen.len() <= MOST_PARTS => first = one.id,
            _ => return Ok((None, None)),
        }
    }
    let mut ask = None;
    let mut is_last = false;
    let mut out: Vec<Piece> = Vec::new();
    let mut seen = HashSet::new();
    let mut at = first;
    while seen.insert(at) && seen.len() <= MOST_PARTS {
        let known = relations::media_of(db, &[at]).await?;
        let Some(media) = known.get(&at) else {
            break;
        };
        if is_serial(media) {
            let titles: Vec<String> = media.titles().map(str::to_string).collect();
            let mut season = season_in(&titles, mode);
            let is_end = titles.iter().any(|one| says_final(one));
            if let Some(last) = out.last().filter(|_| is_end && season == 1) {
                // "The Final Season" is the next one, and its later parts are the same one.
                season = last.season + u32::from(!is_last);
            }
            let is_more = is_last && is_end;
            is_last = is_end;
            let follows = match out.last() {
                None => season == 1,
                Some(last) => {
                    season == last.season + 1
                        || season == last.season && (is_more || is_part(&titles, mode))
                }
            };
            if !follows {
                break;
            }
            out.push(Piece {
                season,
                titles,
                episodes: media.episodes.filter(|n| *n > 0).map(|n| n as f64),
            });
        }
        let later = graph.sequels(at);
        // What others say of it could leave one out.
        if !graph.was_asked(at) || later.is_empty() && graph.is_old(at, now) {
            ask = Some(at);
            break;
        }
        match step(db, &later).await? {
            Some(next) => at = next.id,
            None => break,
        }
    }
    Ok(((!out.is_empty()).then_some(out), ask))
}

fn says_final(title: &str) -> bool {
    title.to_lowercase().contains("final season")
}

/// How many episodes the seasons before this one have.
fn before(pieces: &[Piece], season: u32) -> Option<f64> {
    let has = pieces.iter().any(|one| one.season == season);
    let earlier = pieces.iter().take_while(|one| one.season < season);
    earlier
        .map(|one| one.episodes)
        .sum::<Option<f64>>()
        .filter(|_| has)
}

/// The season of an episode that is counted through all of them, and its number there.
fn in_season(pieces: &[Piece], number: f64) -> Option<(u32, f64)> {
    let mut sum = 0.0;
    for one in pieces {
        sum += one.episodes?;
        if number <= sum {
            return Some((one.season, number - before(pieces, one.season)?));
        }
    }
    None
}

fn seasonal(season: u32, number: f64) -> String {
    format!("S{season:02}E{number:02}")
}

/// The questions, without those whose answer another one already has in it.
struct Questions {
    asked: Vec<HashSet<String>>,
    others: String,
    out: Vec<String>,
}

impl Questions {
    fn new(query: &str, others: String) -> Self {
        Self {
            asked: vec![words(query)],
            others,
            out: Vec::new(),
        }
    }

    fn add(&mut self, name: &str, number: &str) {
        let text = [name, number, &self.others]
            .into_iter()
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        let own = words(&text);
        // Sources list what has every word, so more words find a part of the same.
        if self.out.len() == MOST || self.asked.iter().any(|known| known.is_subset(&own)) {
            return;
        }
        self.asked.push(own);
        self.out.push(text);
    }
}

/// The series a query means, with what in it is the name.
pub struct Meant {
    pub found: SeriesMatch,
    typed: String,
    /// A bare number at its end that is not a part of the name.
    tail: Option<f64>,
}

impl SeriesMatcher {
    /// [`Self::find`], also for a name with a bare number behind it: "Frieren 30".
    pub async fn meant(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        query: &str,
    ) -> Result<Option<Meant>, IpcError> {
        let Some((title, _)) = title_of(query, mode) else {
            return Ok(None);
        };
        let whole = self.find(db, client, mode, query).await?;
        if let Some((name, number)) = tail(&title) {
            let is_named = |found: &SeriesMatch| {
                let card = &found.series;
                let titles = [&card.title_romaji, &card.title_english, &card.title_native];
                let own = titles.into_iter().flatten().chain([&card.title]);
                own.flat_map(|one| words(one))
                    .any(|word| word.parse() == Ok(number))
            };
            let known = whole.as_ref().filter(|found| found.linked);
            let (is_name, is_picked) = (
                known.is_some_and(is_named),
                known.is_some_and(|one| one.picked),
            );
            let other = if is_name {
                None
            } else if is_picked {
                whole.clone()
            } else {
                let found = self.find(db, client, mode, name).await?;
                found.filter(|one| one.linked)
            };
            if let Some(found) = other {
                return Ok(Some(Meant {
                    found,
                    typed: name.to_string(),
                    tail: Some(number),
                }));
            }
        }
        Ok(whole.map(|found| Meant {
            found,
            typed: title,
            tail: None,
        }))
    }

    /// What to ask the sources besides `query`. Empty when it is not certain which series the words mean.
    pub async fn also(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        query: &str,
    ) -> Result<Vec<String>, IpcError> {
        let parsed = parse::parse(query, mode);
        // The name of a file, or the signs that a source reads.
        if parsed.crc.is_some() || parsed.extension.is_some() || query.contains(['"', '|']) {
            return Ok(Vec::new());
        }
        let Some(meant) = self.meant(db, client, mode, query).await? else {
            return Ok(Vec::new());
        };
        let Meant { found, typed, tail } = meant;
        if !found.linked {
            return Ok(Vec::new());
        }
        let card = found.series;
        let titles: Vec<String> = [&card.title_romaji, &card.title_english]
            .into_iter()
            .flatten()
            .cloned()
            .collect();
        let rest = Rest::of(query, &typed);
        let mut names = titles.clone();
        // The same number, counted the other way.
        let mut turned: Option<String> = None;
        if mode == Mode::Anime {
            let number = parsed
                .episodes
                .as_ref()
                .filter(|range| {
                    range.start == range.end && range.start >= 1.0 && range.start.fract() == 0.0
                })
                .map(|range| range.start)
                .or(tail.filter(|number| *number >= 1.0));
            let is_first = season_in(&titles, mode) == 1;
            let pieces = match (number, card.anilist) {
                (Some(number), Some(anilist)) => {
                    let is_enough = |pieces: &[Piece]| match parsed.season {
                        Some(season) if season > 1 => before(pieces, season).is_some(),
                        None if is_first => in_season(pieces, number).is_some(),
                        _ => true,
                    };
                    self.pieces(db, client, anilist, mode, is_enough).await?
                }
                _ => None,
            };
            turned = match (parsed.season, number) {
                (Some(1), Some(number)) => Some(format!("{number:02}")),
                (Some(season), Some(number)) => pieces
                    .as_deref()
                    .and_then(|pieces| before(pieces, season))
                    .map(|before| format!("{:02}", before + number)),
                // "X II - 05": whether that counts the first season is not certain.
                (None, Some(_))
                    if !is_first || season_in(std::slice::from_ref(&typed), mode) > 1 =>
                {
                    None
                }
                (None, Some(number)) => match pieces.as_deref() {
                    Some(pieces) => in_season(pieces, number),
                    None => card
                        .episodes
                        .is_some_and(|total| number <= total as f64)
                        .then_some((1, number)),
                }
                .map(|(season, number)| seasonal(season, number)),
                (Some(season), None) if season > 1 => Some(format!("S{season:02}")),
                _ => None,
            };
            // Later seasons are listed under the name of the first one.
            if let Some(first) = pieces.as_ref().and_then(|pieces| pieces.first()) {
                names.splice(0..0, first.titles.iter().take(2).cloned());
            }
        }
        let mut ask = Questions::new(query, rest.others);
        if let Some(turned) = &turned {
            ask.add(&typed, turned);
        }
        for name in names {
            let Some((name, key)) = title_of(&name, mode) else {
                continue;
            };
            // Sources list releases by names in Latin letters.
            if !key.chars().any(|c| c.is_ascii_alphanumeric()) {
                continue;
            }
            ask.add(&name, &rest.number);
            if let Some(turned) = &turned {
                ask.add(&name, turned);
            }
        }
        Ok(ask.out)
    }

    /// The seasons of the story, as many as are needed. AniList answers once in two seconds, so it is asked from one season to the next, and
    /// no more once the number has its place.
    async fn pieces(
        &self,
        db: &Db,
        client: &reqwest::Client,
        anilist: i64,
        mode: Mode,
        is_enough: impl Fn(&[Piece]) -> bool,
    ) -> Result<Option<Vec<Piece>>, IpcError> {
        let begun = Instant::now();
        let mut asked = HashSet::new();
        loop {
            let graph = Graph::load(db, mode).await?;
            let (pieces, next) = seasons(db, &graph, anilist, mode, now_ms()).await?;
            let Some(next) = next.filter(|_| !pieces.as_deref().is_some_and(&is_enough)) else {
                return Ok(pieces);
            };
            let is_over = begun.elapsed() > PATIENCE || asked.len() == MOST_ASKS;
            if is_over || !asked.insert(next) {
                return Ok(pieces);
            }
            match self.ask_next_to(db, client, mode, next).await {
                Ok(true) => {}
                Ok(false) => return Ok(pieces),
                Err(e) => {
                    tracing::debug!(error = %e.message, "nobody said which seasons a series has");
                    return Ok(pieces);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::series::relations::answered;
    use crate::trackers::anilist::AniStory;
    use crate::trackers::media::{Edges, MediaRelated, MediaRelation, MediaTitle};

    fn media(id: i64, romaji: &str, english: &str, episodes: Option<i64>, format: &str) -> Media {
        Media {
            id,
            title: MediaTitle {
                romaji: Some(romaji.into()),
                english: Some(english.into()),
                ..MediaTitle::default()
            },
            episodes,
            format: Some(format.into()),
            ..Media::default()
        }
    }

    fn says(one: &Media, next: &[(&str, &Media)]) -> AniStory {
        let edges = next.iter().map(|(relation, other)| {
            Some(MediaRelation {
                relation_type: Some((*relation).into()),
                node: Some(MediaRelated {
                    kind: Some("ANIME".into()),
                    media: (*other).clone(),
                }),
            })
        });
        AniStory {
            media: one.clone(),
            relations: Some(Edges {
                edges: Some(edges.collect()),
            }),
        }
    }

    struct Rig {
        _dir: tempfile::TempDir,
        db: Db,
        matcher: SeriesMatcher,
    }

    impl Rig {
        async fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let db = db::open(&dir.path().join("enten.db")).await.unwrap();
            let rig = Self {
                _dir: dir,
                db,
                matcher: SeriesMatcher::default(),
            };
            let one = media(1, "Kage no Post", "The Shadow Mail", Some(24), "TV");
            let film = media(5, "Kage no Post: Fuyu", "Winter Mail", Some(1), "MOVIE");
            let two = media(
                2,
                "Kage no Post 2nd Season",
                "The Shadow Mail Season 2",
                Some(12),
                "TV",
            );
            let half = media(
                3,
                "Kage no Post 2nd Season Part 2",
                "The Shadow Mail Season 2 Part 2",
                Some(12),
                "TV",
            );
            let end = media(4, "Kage no Post: Saigo", "The Last Mail", Some(10), "TV");
            let all = vec![
                says(&one, &[("SEQUEL", &film)]),
                says(&film, &[("PREQUEL", &one), ("SEQUEL", &two)]),
                says(&two, &[("PREQUEL", &film), ("SEQUEL", &half)]),
                says(&half, &[("PREQUEL", &two), ("SEQUEL", &end)]),
                says(&end, &[("PREQUEL", &half)]),
            ];
            answered(&rig.db, Mode::Anime, vec![1, 2, 3, 4, 5], all)
                .await
                .unwrap();
            rig.knows("kage no post", vec![one.clone(), two.clone()]);
            rig.knows("shadow mail", vec![one.clone()]);
            rig.knows("the shadow mail", vec![one.clone()]);
            rig.knows("kage no post saigo", vec![end]);
            for number in ["5", "30", "50"] {
                rig.knows(&format!("kage no post {number}"), vec![]);
            }
            let zom = media(9, "Zom 100", "Zom 100: Bucket List", Some(12), "TV");
            answered(&rig.db, Mode::Anime, vec![9], vec![says(&zom, &[])])
                .await
                .unwrap();
            rig.knows("zom 100", vec![zom]);
            rig.knows("zom", vec![one]);
            rig
        }

        fn knows(&self, key: &str, found: Vec<Media>) {
            self.matcher
                .anilist()
                .remember_named(Mode::Anime, key, found);
        }

        async fn also(&self, query: &str) -> Vec<String> {
            let client = reqwest::Client::new();
            self.matcher
                .also(&self.db, &client, Mode::Anime, query)
                .await
                .unwrap()
        }
    }

    #[tokio::test]
    async fn absolute_and_seasonal_numbers_find_each_other() {
        let rig = Rig::new().await;
        assert_eq!(
            rig.also("Kage no Post 30").await[..1],
            ["Kage no Post S02E06"]
        );
        // The second half of a season goes on counting.
        assert_eq!(
            rig.also("Kage no Post - 40").await[..1],
            ["Kage no Post S02E16"]
        );
        assert_eq!(
            rig.also("Kage no Post S02E06").await[..1],
            ["Kage no Post 30"]
        );
        assert_eq!(
            rig.also("Kage no Post S01E05").await[..1],
            ["Kage no Post 05"]
        );
        assert_eq!(
            rig.also("Kage no Post 5").await[..1],
            ["Kage no Post S01E05"]
        );
    }

    #[tokio::test]
    async fn a_number_nobody_can_place_is_not_turned() {
        let rig = Rig::new().await;
        // What comes after the second season does not say which season it is.
        for query in [
            "Kage no Post 50",
            "Kage no Post S03E02",
            "Kage no Post 01-12",
        ] {
            let also = rig.also(query).await;
            let number = Rest::of(query, "Kage no Post").number;
            assert!(also.iter().all(|one| one.ends_with(&number)), "{also:?}");
        }
    }

    #[tokio::test]
    async fn a_story_is_asked_about_only_as_far_as_the_number_needs() {
        let rig = Rig::new().await;
        let one = media(20, "Long Post", "Long Post", Some(25), "TV");
        let two = media(
            21,
            "Long Post Season 2",
            "Long Post Season 2",
            Some(12),
            "TV",
        );
        let end = media(
            22,
            "Long Post: The Final Season",
            "Long Post Final Season",
            Some(16),
            "TV",
        );
        let more = media(
            23,
            "Long Post: The Final Season Part 2",
            "Long Post Final Season Part 2",
            Some(12),
            "TV",
        );
        let now = now_ms();
        let story = async |from: i64| {
            let graph = Graph::load(&rig.db, Mode::Anime).await.unwrap();
            seasons(&rig.db, &graph, from, Mode::Anime, now)
                .await
                .unwrap()
        };
        let keep = async |asked: i64, all: Vec<AniStory>| {
            answered(&rig.db, Mode::Anime, vec![asked], all)
                .await
                .unwrap();
        };
        keep(20, vec![says(&one, &[("SEQUEL", &two)])]).await;
        // One answer places 26, and the second season is the one to ask about next.
        let (pieces, next) = story(20).await;
        assert_eq!(in_season(&pieces.unwrap(), 26.0), Some((2, 1.0)));
        assert_eq!(next, Some(21));
        keep(21, vec![says(&two, &[("PREQUEL", &one), ("SEQUEL", &end)])]).await;
        keep(
            22,
            vec![says(&end, &[("PREQUEL", &two), ("SEQUEL", &more)])],
        )
        .await;
        keep(23, vec![says(&more, &[("PREQUEL", &end)])]).await;
        // The final season is the third one, and its second part goes on counting.
        let (pieces, next) = story(20).await;
        let pieces = pieces.unwrap();
        assert_eq!(in_season(&pieces, 38.0), Some((3, 1.0)));
        assert_eq!(in_season(&pieces, 54.0), Some((3, 17.0)));
        assert_eq!(before(&pieces, 3), Some(37.0));
        assert_eq!(next, None);
    }

    #[tokio::test]
    async fn the_other_names_are_asked_with_the_rest_of_the_words() {
        let rig = Rig::new().await;
        assert_eq!(
            rig.also("Kage no Post 30 1080p").await,
            [
                "Kage no Post S02E06 1080p",
                "The Shadow Mail 30 1080p",
                "The Shadow Mail S02E06 1080p"
            ]
        );
        assert_eq!(rig.also("Kage no Post").await, ["The Shadow Mail"]);
        assert_eq!(
            rig.also("Kage no Post Season 2").await,
            [
                "Kage no Post S02",
                "The Shadow Mail Season 2",
                "The Shadow Mail S02"
            ]
        );
    }

    #[tokio::test]
    async fn what_has_all_the_words_already_is_not_asked_again() {
        let rig = Rig::new().await;
        // "The Shadow Mail" would only find a part of the same.
        assert_eq!(rig.also("shadow mail").await, ["Kage no Post"]);
    }

    #[tokio::test]
    async fn the_name_of_a_file_and_the_signs_of_a_source_are_left_alone() {
        let rig = Rig::new().await;
        for query in [
            "[Aki] Kage no Post - 30 [1A2B3C4D].mkv",
            "\"Kage no Post\"",
            "Kage no Post (30|31)",
            "1080p",
        ] {
            assert!(rig.also(query).await.is_empty(), "{query}");
        }
    }

    #[tokio::test]
    async fn a_number_in_the_name_is_no_episode() {
        let rig = Rig::new().await;
        assert!(rig.also("Zom 100").await.is_empty());
        assert_eq!(rig.also("Zom 100 - 05").await, ["Zom 100 S01E05"]);
        let client = reqwest::Client::new();
        let meant = rig
            .matcher
            .meant(&rig.db, &client, Mode::Anime, "Kage no Post 30")
            .await
            .unwrap()
            .unwrap();
        assert_eq!(meant.found.series.anilist, Some(1));
    }

    #[test]
    fn the_rest_of_a_query_is_its_number_and_other_words() {
        let rest = |query: &str, title: &str| {
            let rest = Rest::of(query, title);
            (rest.number, rest.others)
        };
        let is = |number: &str, others: &str| (number.to_string(), others.to_string());
        assert_eq!(rest("Zom 100 05 1080p", "Zom 100"), is("05", "1080p"));
        assert_eq!(rest("[Aki] Kage Post - 05", "Kage Post"), is("05", "Aki"));
        assert_eq!(rest("Kage Post vol 3", "Kage Post"), is("vol 3", ""));
        assert_eq!(rest("Kage Post 1080", "Kage Post"), is("", "1080"));
    }
}
