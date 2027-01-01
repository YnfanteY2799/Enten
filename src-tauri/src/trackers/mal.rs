//! MyAnimeList, asked for its public facts with a client ID: Enten's own, or the user's (`trackers-rules.md` §3).
//!
//! The IDs of Enten come in when it is built, from `ENTEN_MAL_CLIENT_ID`. Without one MyAnimeList is *Not in this version*.
//! The shapes here are the documented ones: without an ID no real answer could be recorded yet.
//!
//! It has no way to ask for several entries at once, and seasons for anime only.

use std::time::{Duration, Instant};

use chrono::{NaiveDate, NaiveTime, Weekday};
use parking_lot::Mutex;
use reqwest::StatusCode;
use serde::Deserialize;
use serde::de::DeserializeOwned;
use url::Url;

use super::line::Line;
use super::media::{
    Edges, Media, MediaCover, MediaDetail, MediaFacts, MediaPerson, MediaPersonName, MediaStaff,
    MediaStudio, MediaStudios, MediaTitle, PartialDate, Season, genre_of, season_of, weekly,
};
use super::{Answers, MetadataProvider, Provider, SeriesRef, Told};
use crate::clock::now_ms;
use crate::error::IpcError;
use crate::series::Form;
use crate::settings::Mode;

const ENDPOINT: &str = "https://api.myanimelist.net/v2";
/// Where MyAnimeList has its pictures.
pub const PICTURES: [&str; 2] = [
    "https://cdn.myanimelist.net/",
    "https://api-cdn.myanimelist.net/",
];
/// MyAnimeList names no limit. One a second is what others found to be safe.
const SPACING: Duration = Duration::from_secs(1);
/// After it refused the ID. It refuses without saying why, so it may only have been too much at once.
const REFUSED_FOR: Duration = Duration::from_secs(60 * 60);
/// What it takes to search for: from three letters on.
const SHORTEST: usize = 3;
const LONGEST: usize = 64;
/// A search with novels looks through this many for them.
const WITH_NOVELS: usize = 25;
/// What goes on from an earlier season is among them, and is left out.
const PER_SEASON: usize = 100;
/// So many of them are shown, as of AniList.
const SHOWN: usize = 50;
const PER_GENRE: usize = 6;
/// It cannot be asked for a genre. Its most popular series have theirs, so the shelves are made of these.
const POPULAR: usize = 200;

/// Enten's own.
const BUILT_IN: Option<&str> = option_env!("ENTEN_MAL_CLIENT_ID");

const FIELDS: &str =
    "alternative_titles,start_date,end_date,mean,num_list_users,nsfw,media_type,status,genres";
const ANIME_FIELDS: &str = "num_episodes,start_season,broadcast,studios,rating";
const MANGA_FIELDS: &str = "num_volumes,num_chapters";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClientId {
    Enten,
    Own,
}

pub struct Mal {
    line: Line,
    answers: Answers,
    built_in: Option<String>,
    own: Mutex<Option<String>>,
    refused: Mutex<Option<Instant>>,
}

impl Default for Mal {
    fn default() -> Self {
        // A test has one when it says so, whatever the build has.
        let built_in = BUILT_IN.filter(|id| !cfg!(test) && !id.trim().is_empty());
        Self {
            line: Line::new(Provider::Mal, SPACING),
            answers: Answers::default(),
            built_in: built_in.map(|id| id.trim().to_string()),
            own: Mutex::default(),
            refused: Mutex::default(),
        }
    }
}

#[derive(Deserialize)]
struct Listed {
    #[serde(default = "Vec::new")]
    data: Vec<Node<Entry>>,
}

#[derive(Deserialize)]
struct Node<T> {
    node: T,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Entry {
    id: i64,
    title: Option<String>,
    main_picture: Option<Picture>,
    alternative_titles: Option<Titles>,
    /// "2017-10-23", "2017-10" or "2017".
    start_date: Option<String>,
    end_date: Option<String>,
    synopsis: Option<String>,
    mean: Option<f64>,
    num_list_users: Option<i64>,
    nsfw: Option<String>,
    media_type: Option<String>,
    status: Option<String>,
    genres: Vec<Named>,
    num_episodes: Option<i64>,
    start_season: Option<StartSeason>,
    broadcast: Option<Broadcast>,
    /// Seconds.
    average_episode_duration: Option<i64>,
    rating: Option<String>,
    studios: Vec<Named>,
    num_volumes: Option<i64>,
    num_chapters: Option<i64>,
    authors: Vec<Author>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Picture {
    medium: Option<String>,
    large: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Titles {
    synonyms: Vec<String>,
    en: Option<String>,
    ja: Option<String>,
}

#[derive(Deserialize)]
struct Named {
    name: String,
}

#[derive(Deserialize)]
struct StartSeason {
    year: i32,
    season: Season,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Broadcast {
    day_of_the_week: Option<String>,
    start_time: Option<String>,
}

#[derive(Deserialize)]
struct Author {
    node: Option<Person>,
    role: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Person {
    first_name: String,
    last_name: String,
}

fn words(text: Option<&String>) -> Option<String> {
    text.map(|text| text.trim())
        .filter(|text| !text.is_empty())
        .map(str::to_string)
}

fn date(text: Option<&String>) -> Option<PartialDate> {
    let mut parts = text?.split('-');
    Some(PartialDate {
        year: Some(parts.next()?.parse().ok()?),
        month: parts.next().and_then(|month| month.parse().ok()),
        day: parts.next().and_then(|day| day.parse().ok()),
    })
}

/// 0 is what it says when it does not know.
fn count(number: Option<i64>) -> Option<i64> {
    number.filter(|&number| number > 0)
}

/// The entry in the words of AniList, which the whole app has.
fn media(mode: Mode, entry: &Entry) -> Media {
    let titles = entry.alternative_titles.as_ref();
    let kind = entry.media_type.as_deref().unwrap_or_default();
    let format = match kind {
        "tv" => Some("TV"),
        "movie" => Some("MOVIE"),
        "ova" => Some("OVA"),
        "ona" => Some("ONA"),
        "special" | "tv_special" => Some("SPECIAL"),
        "music" => Some("MUSIC"),
        "light_novel" | "novel" => Some("NOVEL"),
        "one_shot" => Some("ONE_SHOT"),
        "manga" | "manhwa" | "manhua" | "doujinshi" | "oel" => Some("MANGA"),
        _ => None,
    };
    let status = match entry.status.as_deref() {
        Some("currently_airing" | "currently_publishing") => Some("RELEASING"),
        Some("finished_airing" | "finished") => Some("FINISHED"),
        Some("not_yet_aired" | "not_yet_published") => Some("NOT_YET_RELEASED"),
        Some("on_hiatus") => Some("HIATUS"),
        Some("discontinued") => Some("CANCELLED"),
        _ => None,
    };
    let starts: Option<NaiveDate> = entry.start_date.as_deref().and_then(|day| day.parse().ok());
    let on_air = mode == Mode::Anime
        && matches!(status, Some("RELEASING" | "NOT_YET_RELEASED"))
        && matches!(format, Some("TV" | "ONA"));
    let slot = entry.broadcast.as_ref().and_then(|slot| {
        let day: Weekday = slot.day_of_the_week.as_deref()?.parse().ok()?;
        let time = slot.start_time.as_deref()?;
        Some((day, NaiveTime::parse_from_str(time, "%H:%M").ok()?))
    });
    let episodes = count(entry.num_episodes);
    let next = starts
        .filter(|_| on_air)
        .and_then(|starts| weekly(starts, None, slot, episodes, now_ms()));
    let season = entry
        .start_season
        .as_ref()
        .map(|one| (one.season, one.year))
        .or_else(|| starts.filter(|_| mode == Mode::Anime).map(season_of));
    let picture = entry.main_picture.as_ref();
    Media {
        provider: Provider::Mal,
        id: entry.id,
        id_mal: Some(entry.id),
        format: format.map(str::to_string),
        status: status.map(str::to_string),
        episodes,
        chapters: count(entry.num_chapters),
        volumes: count(entry.num_volumes),
        season: season.map(|(season, _)| season.as_str().to_string()),
        season_year: season.map(|(_, year)| i64::from(year)),
        country_of_origin: match kind {
            "manhwa" => Some("KR".into()),
            "manhua" => Some("CN".into()),
            _ => None,
        },
        title: MediaTitle {
            romaji: words(entry.title.as_ref()),
            english: words(titles.and_then(|titles| titles.en.as_ref())),
            native: words(titles.and_then(|titles| titles.ja.as_ref())),
        },
        synonyms: titles
            .map(|titles| titles.synonyms.clone())
            .unwrap_or_default(),
        cover_image: Some(MediaCover {
            large: picture.and_then(|one| one.large.clone().or_else(|| one.medium.clone())),
            color: None,
        }),
        studios: (!entry.studios.is_empty()).then(|| MediaStudios {
            nodes: entry
                .studios
                .iter()
                .map(|one| MediaStudio {
                    name: one.name.clone(),
                })
                .collect(),
        }),
        next_airing_episode: next,
        genres: entry
            .genres
            .iter()
            .filter_map(|one| genre_of(&one.name))
            .map(str::to_string)
            .collect(),
        is_adult: entry.nsfw.as_deref() == Some("black") || entry.rating.as_deref() == Some("rx"),
        popularity: entry.num_list_users,
        start_date: date(entry.start_date.as_ref()),
        end_date: date(entry.end_date.as_ref()),
        average_score: score(entry),
        ..Media::default()
    }
}

/// Of a hundred, as the others count.
fn score(entry: &Entry) -> Option<i64> {
    let mean = entry.mean.filter(|&mean| mean > 0.0)?;
    Some((mean * 10.0).round() as i64)
}

fn detail(mode: Mode, entry: &Entry) -> MediaDetail {
    let staff = entry.authors.iter().map(|one| {
        let person = one.node.as_ref();
        let full = person.map(|person| format!("{} {}", person.first_name, person.last_name));
        Some(MediaStaff {
            role: one.role.clone(),
            node: Some(MediaPerson {
                name: Some(MediaPersonName {
                    full: full
                        .map(|name| name.trim().to_string())
                        .filter(|name| !name.is_empty()),
                }),
            }),
        })
    });
    MediaDetail {
        media: media(mode, entry),
        description: words(entry.synopsis.as_ref()),
        average_score: score(entry),
        // Under a minute is a minute.
        duration: count(entry.average_episode_duration).map(|seconds| (seconds / 60).max(1)),
        staff: Some(Edges {
            edges: Some(staff.collect()),
        }),
        ..MediaDetail::default()
    }
}

impl Mal {
    pub(super) fn line(&self) -> &Line {
        &self.line
    }

    /// Whose ID is used. `None`: MyAnimeList cannot be asked.
    pub fn client(&self) -> Option<ClientId> {
        if self.own.lock().is_some() {
            return Some(ClientId::Own);
        }
        self.built_in.as_ref().map(|_| ClientId::Enten)
    }

    /// The user's own ID, or `None` for Enten's.
    pub fn use_own(&self, id: Option<String>) {
        *self.own.lock() = id;
        *self.refused.lock() = None;
    }

    pub fn is_refused(&self) -> bool {
        self.refused
            .lock()
            .is_some_and(|at| at.elapsed() < REFUSED_FOR)
    }

    fn id(&self) -> Option<String> {
        self.own.lock().clone().or_else(|| self.built_in.clone())
    }

    /// `None`: there is no such thing.
    async fn ask<T: DeserializeOwned>(
        &self,
        client: &reqwest::Client,
        path: &str,
        params: &[(&str, &str)],
    ) -> Result<Option<T>, IpcError> {
        let refused = || {
            self.line
                .error("refused", "MyAnimeList refused the client ID")
        };
        let id = self.id().ok_or_else(|| {
            self.line
                .error("no_client_id", "there is no client ID for MyAnimeList")
        })?;
        if self.is_refused() {
            return Err(refused());
        }
        let url = Url::parse_with_params(&format!("{ENDPOINT}/{path}"), params)
            .map_err(|e| self.line.error("error", e.to_string()))?;
        let request = client.get(url).header("X-MAL-CLIENT-ID", id);
        let (status, text) = self.line.ask(request).await?;
        match status {
            StatusCode::NOT_FOUND => Ok(None),
            StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
                *self.refused.lock() = Some(Instant::now());
                tracing::warn!(%status, "MyAnimeList refused the client ID");
                Err(refused())
            }
            status if status.is_success() => serde_json::from_str(&text)
                .map(Some)
                .map_err(|e| self.line.unexpected(&e)),
            status => Err(self
                .line
                .error("error", format!("MyAnimeList answered {status}"))),
        }
    }

    async fn list(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        path: &str,
        which: &[(&str, &str)],
        many: usize,
    ) -> Result<Vec<Media>, IpcError> {
        let (limit, fields) = (many.to_string(), fields(mode));
        let mut params = which.to_vec();
        params.extend([("limit", limit.as_str()), ("fields", fields.as_str())]);
        let found: Option<Listed> = self.ask(client, path, &params).await?;
        Ok(found
            .into_iter()
            .flat_map(|found| found.data)
            .map(|one| media(mode, &one.node))
            .filter(|one| !one.is_adult)
            .collect())
    }

    async fn whole(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        id: i64,
    ) -> Result<Option<MediaDetail>, IpcError> {
        let more = match mode {
            Mode::Anime => "average_episode_duration",
            Mode::Manga => "authors{first_name,last_name}",
        };
        let fields = format!("{},synopsis,{more}", fields(mode));
        let path = format!("{}/{id}", mode.as_str());
        let found: Option<Entry> = self.ask(client, &path, &[("fields", &fields)]).await?;
        Ok(found.map(|entry| detail(mode, &entry)))
    }

    async fn each(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        ids: &[i64],
    ) -> Result<Vec<MediaDetail>, IpcError> {
        let mut found = Vec::with_capacity(ids.len());
        for &id in ids {
            found.extend(self.whole(client, mode, id).await?);
        }
        Ok(found)
    }
}

fn fields(mode: Mode) -> String {
    let own = match mode {
        Mode::Anime => ANIME_FIELDS,
        Mode::Manga => MANGA_FIELDS,
    };
    format!("{FIELDS},{own}")
}

impl MetadataProvider for Mal {
    fn answers(&self) -> &Answers {
        &self.answers
    }

    fn look<'a>(
        &'a self,
        client: &'a reqwest::Client,
        form: Form,
        title: &'a str,
        many: usize,
    ) -> Told<'a, Vec<Media>> {
        Box::pin(async move {
            let title: String = title.trim().chars().take(LONGEST).collect();
            if title.chars().count() < SHORTEST {
                return Ok(Vec::new());
            }
            let ask = if form == Form::Novel {
                many.max(WITH_NOVELS)
            } else {
                many
            };
            let mode = form.mode();
            let which = [("q", title.trim())];
            let found = self.list(client, mode, mode.as_str(), &which, ask).await?;
            let novel = |one: &Media| form == Form::Novel && one.format.as_deref() == Some("NOVEL");
            Ok(found
                .into_iter()
                .enumerate()
                .filter(|(at, one)| *at < many || novel(one))
                .map(|(_, one)| one)
                .collect())
        })
    }

    fn by_ids<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<Media>> {
        Box::pin(async move {
            let found = self.each(client, mode, ids).await?;
            Ok(found.into_iter().map(|one| one.media).collect())
        })
    }

    fn by_mal_ids<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<Media>> {
        self.by_ids(client, mode, ids)
    }

    /// It names no other tracker.
    fn id_for<'a>(
        &'a self,
        _: &'a reqwest::Client,
        _: Mode,
        _: &'a SeriesRef,
    ) -> Told<'a, Option<i64>> {
        Box::pin(std::future::ready(Ok(None)))
    }

    fn detail<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        id: i64,
    ) -> Told<'a, Option<MediaDetail>> {
        Box::pin(self.whole(client, mode, id))
    }

    fn facts<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<MediaFacts>> {
        Box::pin(async move {
            let found = self.each(client, mode, ids).await?;
            Ok(found.into_iter().map(MediaFacts::from).collect())
        })
    }

    fn by_genre<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        genres: &'a [&'a str],
    ) -> Told<'a, Vec<(String, Vec<Media>)>> {
        Box::pin(async move {
            let path = format!("{}/ranking", mode.as_str());
            let which = [("ranking_type", "bypopularity")];
            let popular = self.list(client, mode, &path, &which, POPULAR).await?;
            let shelf = |genre: &str| {
                let has = |one: &&Media| one.genres.iter().any(|own| own == genre);
                popular
                    .iter()
                    .filter(has)
                    .take(PER_GENRE)
                    .cloned()
                    .collect()
            };
            Ok(genres
                .iter()
                .map(|genre| ((*genre).to_string(), shelf(genre)))
                .collect())
        })
    }

    fn season<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        season: Season,
        year: i32,
    ) -> Told<'a, Vec<Media>> {
        Box::pin(async move {
            if mode == Mode::Manga {
                return Ok(Vec::new());
            }
            let name = season.as_str().to_ascii_lowercase();
            let path = format!("anime/season/{year}/{name}");
            let which = [("sort", "anime_num_list_users")];
            let found = self.list(client, mode, &path, &which, PER_SEASON).await?;
            // It lists what goes on from an earlier season too.
            let starts = |one: &Media| {
                one.season.as_deref() == Some(season.as_str())
                    && one.season_year == Some(i64::from(year))
                    && matches!(one.format.as_deref(), Some("TV" | "ONA"))
            };
            Ok(found.into_iter().filter(starts).take(SHOWN).collect())
        })
    }
}

#[cfg(test)]
mod tests;
