//! A series as a tracker tells of it, whichever that is. The names of the fields are AniList's, whose answers read straight into
//! these, and `relation_nodes.media` keeps them like that.

use chrono::{Datelike, Duration, NaiveDate, NaiveTime, Weekday};
use serde::{Deserialize, Serialize};

use super::{Provider, SeriesRef};

/// A date that may only be known in part.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct PartialDate {
    pub year: Option<i32>,
    pub month: Option<u32>,
    pub day: Option<u32>,
}

impl From<NaiveDate> for PartialDate {
    fn from(day: NaiveDate) -> Self {
        Self {
            year: Some(day.year()),
            month: Some(day.month()),
            day: Some(day.day()),
        }
    }
}

/// The quarters the anime year is cut in. AniList files a series under the one it starts in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Season {
    Winter,
    Spring,
    Summer,
    Fall,
}

impl Season {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Winter => "WINTER",
            Self::Spring => "SPRING",
            Self::Summer => "SUMMER",
            Self::Fall => "FALL",
        }
    }

    pub fn first_month(self) -> i32 {
        self as i32 * 3 + 1
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaTitle {
    pub romaji: Option<String>,
    pub english: Option<String>,
    pub native: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaCover {
    pub large: Option<String>,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct MediaStudio {
    pub name: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct MediaStudios {
    #[serde(default)]
    pub nodes: Vec<MediaStudio>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaAiring {
    /// Unix seconds.
    pub airing_at: i64,
    /// `None`: a tracker that knows when, and not which one.
    pub episode: Option<i64>,
    /// Worked out from the weekday, and not said by the tracker.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub about: bool,
}

/// The sites a trailer is opened at.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TrailerSite {
    Youtube,
    Dailymotion,
}

/// A trailer as the tracker names it. Both are as they were sent: see [`Self::read`].
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct MediaTrailer {
    pub id: Option<String>,
    pub site: Option<String>,
}

impl MediaTrailer {
    /// Where it is, when it is at a site Enten knows and its ID can go into an address.
    pub fn read(&self) -> Option<(TrailerSite, &str)> {
        let site = match self.site.as_deref()? {
            "youtube" => TrailerSite::Youtube,
            "dailymotion" => TrailerSite::Dailymotion,
            _ => return None,
        };
        let id = self.id.as_deref()?;
        let plain = |c: char| c.is_ascii_alphanumeric() || matches!(c, '-' | '_');
        ((1..=32).contains(&id.len()) && id.chars().all(plain)).then_some((site, id))
    }
}

/// One entry, with only the fields Search shows.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Media {
    /// Whose entry it is. AniList's answers do not say, and neither does what was kept before there were others.
    #[serde(default)]
    pub provider: Provider,
    /// The ID at that tracker.
    pub id: i64,
    pub id_mal: Option<i64>,
    /// AniList's ID, when it is another tracker that says so.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id_anilist: Option<i64>,
    pub format: Option<String>,
    pub status: Option<String>,
    pub episodes: Option<i64>,
    pub chapters: Option<i64>,
    pub volumes: Option<i64>,
    pub season: Option<String>,
    pub season_year: Option<i64>,
    pub country_of_origin: Option<String>,
    #[serde(default)]
    pub title: MediaTitle,
    #[serde(default)]
    pub synonyms: Vec<String>,
    pub cover_image: Option<MediaCover>,
    pub banner_image: Option<String>,
    pub studios: Option<MediaStudios>,
    pub next_airing_episode: Option<MediaAiring>,
    #[serde(default)]
    pub genres: Vec<String>,
    #[serde(default)]
    pub is_adult: bool,
    /// How many people have it in a list. Two entries can have the same title.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub popularity: Option<i64>,
    /// Only a season's chart, the Series page and the parts of a story ask for this one, and only the first for `end_date`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start_date: Option<PartialDate>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end_date: Option<PartialDate>,
    /// 0 to 100. Only a season's chart asks for this one and the next.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub average_score: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trailer: Option<MediaTrailer>,
}

impl Media {
    pub fn series_ref(&self) -> SeriesRef {
        SeriesRef::new(self.provider, self.id)
    }

    /// Every title the tracker knows, for matching.
    pub fn titles(&self) -> impl Iterator<Item = &str> {
        [&self.title.romaji, &self.title.english, &self.title.native]
            .into_iter()
            .flatten()
            .map(String::as_str)
            .chain(self.synonyms.iter().map(String::as_str))
    }
}

/// The season an anime starts in, and its year. What begins in the last days before one is of that one already.
pub fn season_of(starts: NaiveDate) -> (Season, i32) {
    let day = starts + Duration::days(11);
    let season = match day.month() {
        1..=3 => Season::Winter,
        4..=6 => Season::Spring,
        7..=9 => Season::Summer,
        _ => Season::Fall,
    };
    (season, day.year())
}

/// The genres AniList has, which are the ones the app has words for.
const GENRES: [&str; 18] = [
    "Action",
    "Adventure",
    "Comedy",
    "Drama",
    "Ecchi",
    "Fantasy",
    "Horror",
    "Mahou Shoujo",
    "Mecha",
    "Music",
    "Mystery",
    "Psychological",
    "Romance",
    "Sci-Fi",
    "Slice of Life",
    "Sports",
    "Supernatural",
    "Thriller",
];

/// What AniList calls a genre of another tracker. `None` for the many things others call one: *Shounen*, *Elf*, *Award Winning*.
pub fn genre_of(name: &str) -> Option<&'static str> {
    let name = match name {
        "Science Fiction" => "Sci-Fi",
        "Magical Girl" => "Mahou Shoujo",
        "Suspense" => "Thriller",
        other => other,
    };
    GENRES
        .into_iter()
        .find(|own| own.eq_ignore_ascii_case(name))
}

const WEEK: i64 = 7 * 24 * 60 * 60;
/// Longer than two seasons, and nobody can count the weeks any more: a show rests, or has two in one week.
const COUNTED_WEEKS: i64 = 26;

/// When the next episode of a weekly show comes. `said`: the time the tracker gave, in Unix seconds. Without it, it is worked out from
/// the weekday and the time in Japan it is shown at, or from the day it began, and marked `about`.
///
/// Which episode it is, is counted from the first day, and only when that is not long ago.
pub fn weekly(
    starts: NaiveDate,
    said: Option<i64>,
    slot: Option<(Weekday, NaiveTime)>,
    episodes: Option<i64>,
    now_ms: i64,
) -> Option<MediaAiring> {
    let now = now_ms / 1000;
    let said = said.filter(|&at| at > now);
    let japan = |day: NaiveDate, time: NaiveTime| {
        (day.and_time(time) - Duration::hours(9))
            .and_utc()
            .timestamp()
    };
    let first = match slot {
        Some((day, time)) => {
            // "Fridays at 01:30" is written for the night of the Thursday it starts.
            let ahead =
                (7 + day.num_days_from_monday() - starts.weekday().num_days_from_monday()) % 7;
            let days = if ahead > 3 {
                i64::from(ahead) - 7
            } else {
                i64::from(ahead)
            };
            japan(starts + Duration::days(days), time)
        }
        // Only the day is known. Noon there is the same day nearly everywhere.
        None => japan(starts, NaiveTime::from_hms_opt(12, 0, 0)?),
    };
    let weeks = |at: i64| (at - first + WEEK / 2).div_euclid(WEEK);
    let at = said.unwrap_or_else(|| {
        let gone = (now - first).div_euclid(WEEK) + 1;
        first + gone.max(0) * WEEK
    });
    let number = weeks(at) + 1;
    let counted = weeks(at) < COUNTED_WEEKS;
    if said.is_none() && episodes.is_some_and(|last| number > last) {
        return None;
    }
    // Without a time or a weekday from the tracker, only the first weeks can be guessed.
    if said.is_none() && slot.is_none() && !counted {
        return None;
    }
    let known = counted && number > 0 && episodes.is_none_or(|last| number <= last);
    Some(MediaAiring {
        airing_at: at,
        episode: known.then_some(number),
        about: said.is_none(),
    })
}

/// What the Series page asks for: the entry, and what a search does not ask for.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaDetail {
    #[serde(flatten)]
    pub media: Media,
    pub description: Option<String>,
    pub average_score: Option<i64>,
    /// Minutes of one episode.
    pub duration: Option<i64>,
    pub streaming_episodes: Option<Vec<MediaStreaming>>,
    pub airing_schedule: Option<Nodes<MediaAiring>>,
    pub staff: Option<Edges<MediaStaff>>,
    pub relations: Option<Edges<MediaRelation>>,
    pub recommendations: Option<Nodes<MediaRecommendation>>,
}

/// What the Library filters by, of one entry.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaFacts {
    pub id: i64,
    pub average_score: Option<i64>,
    /// Minutes of one episode.
    pub duration: Option<i64>,
    pub staff: Option<Edges<MediaStaff>>,
}

impl From<MediaDetail> for MediaFacts {
    fn from(one: MediaDetail) -> Self {
        Self {
            id: one.media.id,
            average_score: one.average_score,
            duration: one.duration,
            staff: one.staff,
        }
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct MediaStreaming {
    /// "Episode 12 - A Real Hero".
    pub title: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Nodes<T> {
    pub nodes: Option<Vec<Option<T>>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Edges<T> {
    pub edges: Option<Vec<Option<T>>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MediaStaff {
    pub role: Option<String>,
    pub node: Option<MediaPerson>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MediaPerson {
    pub name: Option<MediaPersonName>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MediaPersonName {
    pub full: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaRelation {
    pub relation_type: Option<String>,
    pub node: Option<MediaRelated>,
}

/// What people who liked an entry say to try next.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaRecommendation {
    /// Votes for it, less the ones against.
    pub rating: Option<i64>,
    /// `None` when AniList took the entry away.
    pub media_recommendation: Option<MediaRelated>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MediaRelated {
    /// ANIME or MANGA.
    #[serde(rename = "type")]
    pub kind: Option<String>,
    #[serde(flatten)]
    pub media: Media,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(text: &str) -> i64 {
        chrono::DateTime::parse_from_rfc3339(text)
            .unwrap()
            .timestamp()
    }

    #[test]
    fn a_weekly_show_is_counted_from_its_first_day() {
        let starts = NaiveDate::from_ymd_opt(2026, 10, 2).unwrap(); // a Friday
        let half_past_one = NaiveTime::from_hms_opt(1, 30, 0).unwrap();
        let slot = Some((Weekday::Sat, half_past_one));
        let next = |said, slot, episodes, now: &str| {
            weekly(starts, said, slot, episodes, at(now) * 1000)
                .map(|one| (one.airing_at, one.episode, one.about))
        };
        // The night of Friday to Saturday in Japan.
        assert_eq!(
            next(None, slot, Some(12), "2026-10-20T00:00:00Z"),
            Some((at("2026-10-24T01:30:00+09:00"), Some(4), true))
        );
        assert_eq!(
            next(None, slot, Some(12), "2026-09-01T00:00:00Z"),
            Some((at("2026-10-03T01:30:00+09:00"), Some(1), true)),
            "before it began it is the first one"
        );
        assert_eq!(
            next(None, slot, Some(12), "2026-12-30T00:00:00Z"),
            None,
            "it is over"
        );
        // Only the day: noon in Japan.
        assert_eq!(
            next(None, None, None, "2026-10-20T00:00:00Z"),
            Some((at("2026-10-23T12:00:00+09:00"), Some(4), true))
        );
        assert_eq!(next(None, None, None, "2027-12-30T00:00:00Z"), None);
        let said = at("2026-10-23T18:00:00+09:00");
        assert_eq!(
            next(Some(said), None, None, "2026-10-20T00:00:00Z"),
            Some((said, Some(4), false))
        );
        // Nobody can count One Piece.
        let starts = NaiveDate::from_ymd_opt(1999, 10, 20).unwrap();
        let sunday = at("2027-01-03T09:30:00+09:00");
        let long = weekly(
            starts,
            Some(sunday),
            None,
            None,
            at("2026-12-31T00:00:00Z") * 1000,
        )
        .unwrap();
        assert_eq!(
            (long.airing_at, long.episode, long.about),
            (sunday, None, false)
        );
    }

    #[test]
    fn genres_and_seasons_have_the_names_of_anilist() {
        assert_eq!(genre_of("Science Fiction"), Some("Sci-Fi"));
        assert_eq!(genre_of("Slice of Life"), Some("Slice of Life"));
        assert_eq!(genre_of("Shounen"), None);
        let of = |y, m, d| season_of(NaiveDate::from_ymd_opt(y, m, d).unwrap());
        assert_eq!(of(2026, 12, 31), (Season::Winter, 2027));
        assert_eq!(of(2026, 12, 1), (Season::Fall, 2026));
        assert_eq!(of(2023, 9, 29), (Season::Fall, 2023));
    }
}
