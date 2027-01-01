//! Kitsu, asked anonymously over its JSON:API. What it answers was recorded on 31 Dec 2026 (`fixtures/`).
//!
//! It gives twenty entries at once at most, has seasons for anime only, and says when the next episode comes for a few long
//! shows, but never which one it is.

use std::collections::HashMap;
use std::time::Duration;

use chrono::{DateTime, NaiveDate};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use url::Url;

use super::line::Line;
use super::media::{
    Media, MediaCover, MediaDetail, MediaFacts, MediaStudio, MediaStudios, MediaTitle,
    MediaTrailer, Season, genre_of, season_of, weekly,
};
use super::{Answers, MetadataProvider, Provider, SeriesRef, Told};
use crate::clock::now_ms;
use crate::error::IpcError;
use crate::series::Form;
use crate::settings::Mode;

const ENDPOINT: &str = "https://kitsu.app/api/edge";
/// Where Kitsu has its pictures.
pub const PICTURES: &str = "https://media.kitsu.app/";
/// Kitsu names no limit.
const SPACING: Duration = Duration::from_secs(1);
/// More than this is answered with an error.
const PAGE: usize = 20;
const PER_GENRE: usize = 6;

const INCLUDE: [(&str, &str); 4] = [
    ("fields[categories]", "title"),
    ("fields[mappings]", "externalSite,externalId"),
    ("fields[mediaProductions]", "role,company"),
    ("fields[producers]", "name"),
];
const ANIME_FIELDS: &str = "canonicalTitle,titles,abbreviatedTitles,synopsis,averageRating,userCount,startDate,endDate,nextRelease,ageRating,subtype,status,posterImage,coverImage,episodeCount,episodeLength,youtubeVideoId,nsfw,categories,mappings,productions";
const MANGA_FIELDS: &str = "canonicalTitle,titles,abbreviatedTitles,synopsis,averageRating,userCount,startDate,endDate,ageRating,subtype,status,posterImage,coverImage,chapterCount,volumeCount,categories,mappings";

#[derive(Deserialize)]
struct Envelope<A> {
    #[serde(default = "Vec::new")]
    data: Vec<Resource<A>>,
    #[serde(default)]
    included: Vec<Resource<Included>>,
}

#[derive(Deserialize)]
struct Resource<A> {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    attributes: A,
    #[serde(default)]
    relationships: HashMap<String, Relationship>,
}

#[derive(Deserialize)]
struct Relationship {
    data: Option<Linked>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Linked {
    Many(Vec<Link>),
    One(Link),
}

#[derive(Deserialize)]
struct Link {
    #[serde(rename = "type")]
    kind: String,
    id: String,
}

impl<A> Resource<A> {
    fn links(&self, name: &str) -> &[Link] {
        match self
            .relationships
            .get(name)
            .and_then(|one| one.data.as_ref())
        {
            Some(Linked::Many(links)) => links,
            Some(Linked::One(link)) => std::slice::from_ref(link),
            None => &[],
        }
    }
}

/// Categories have a title, mappings a site and an ID, productions a role, and producers a name.
#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Included {
    title: Option<String>,
    external_site: Option<String>,
    external_id: Option<String>,
    role: Option<String>,
    name: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Entry {
    canonical_title: Option<String>,
    titles: HashMap<String, Option<String>>,
    abbreviated_titles: Option<Vec<Option<String>>>,
    synopsis: Option<String>,
    /// "88.88".
    average_rating: Option<String>,
    user_count: Option<i64>,
    start_date: Option<String>,
    end_date: Option<String>,
    next_release: Option<String>,
    age_rating: Option<String>,
    subtype: Option<String>,
    status: Option<String>,
    poster_image: Option<Image>,
    cover_image: Option<Image>,
    episode_count: Option<i64>,
    episode_length: Option<i64>,
    youtube_video_id: Option<String>,
    chapter_count: Option<i64>,
    volume_count: Option<i64>,
    nsfw: Option<bool>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Image {
    medium: Option<String>,
    large: Option<String>,
    original: Option<String>,
}

pub struct Kitsu {
    line: Line,
    answers: Answers,
}

impl Default for Kitsu {
    fn default() -> Self {
        Self {
            line: Line::new(Provider::Kitsu, SPACING),
            answers: Answers::default(),
        }
    }
}

fn kind(mode: Mode) -> &'static str {
    mode.as_str()
}

/// What Kitsu calls the IDs of another tracker.
fn site(mode: Mode, other: Provider) -> Option<String> {
    let name = match other {
        Provider::Mal => "myanimelist",
        Provider::Anilist => "anilist",
        Provider::Kitsu => return None,
    };
    Some(format!("{name}/{}", kind(mode)))
}

fn day(text: Option<&String>) -> Option<NaiveDate> {
    text?.parse().ok()
}

fn words(text: Option<&String>) -> Option<String> {
    text.map(|text| text.trim())
        .filter(|text| !text.is_empty())
        .map(str::to_string)
}

fn score(rating: Option<&String>) -> Option<i64> {
    let rating: f64 = rating?.parse().ok()?;
    (rating > 0.0).then_some(rating.round() as i64)
}

/// The entry in the words of AniList, which the whole app has.
fn media(
    mode: Mode,
    one: &Resource<Entry>,
    of: &HashMap<(&str, &str), &Resource<Included>>,
) -> Option<Media> {
    let entry = &one.attributes;
    let title = |names: &[&str]| {
        names
            .iter()
            .find_map(|name| words(entry.titles.get(*name).and_then(Option::as_ref)))
    };
    let included = |name: &str| {
        one.links(name)
            .iter()
            .filter_map(|link| of.get(&(link.kind.as_str(), link.id.as_str())).copied())
            .collect::<Vec<_>>()
    };
    let mapped = |provider| {
        let site = site(mode, provider)?;
        let mut ids = included("mappings")
            .into_iter()
            .filter(|one| one.attributes.external_site.as_ref() == Some(&site))
            .filter_map(|one| one.attributes.external_id.as_ref()?.parse::<i64>().ok());
        // One can have two: then it does not say which.
        let first = ids.next()?;
        ids.all(|id| id == first).then_some(first)
    };
    let subtype = entry
        .subtype
        .as_deref()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let country = match subtype.as_str() {
        "manhwa" => Some("KR"),
        "manhua" => Some("CN"),
        _ => None,
    };
    let format = match subtype.as_str() {
        "tv" => Some("TV"),
        "movie" => Some("MOVIE"),
        "ova" => Some("OVA"),
        "ona" => Some("ONA"),
        "special" => Some("SPECIAL"),
        "music" => Some("MUSIC"),
        "novel" => Some("NOVEL"),
        "oneshot" => Some("ONE_SHOT"),
        "manga" | "manhwa" | "manhua" | "doujin" | "oel" => Some("MANGA"),
        _ => None,
    };
    let status = match entry.status.as_deref() {
        Some("current") => Some("RELEASING"),
        Some("finished") => Some("FINISHED"),
        Some("tba" | "unreleased" | "upcoming") => Some("NOT_YET_RELEASED"),
        _ => None,
    };
    let (starts, ends) = (day(entry.start_date.as_ref()), day(entry.end_date.as_ref()));
    let episodes = entry.episode_count.filter(|&count| count > 0);
    let on_air = mode == Mode::Anime
        && matches!(status, Some("RELEASING" | "NOT_YET_RELEASED"))
        && matches!(format, Some("TV" | "ONA"));
    let said = entry
        .next_release
        .as_deref()
        .and_then(|at| DateTime::parse_from_rfc3339(at).ok())
        .map(|at| at.timestamp());
    let next = starts
        .filter(|_| on_air)
        .and_then(|starts| weekly(starts, said, None, episodes, now_ms()));
    let season = starts.filter(|_| mode == Mode::Anime).map(season_of);
    let studio = included("productions")
        .into_iter()
        .filter(|one| one.attributes.role.as_deref() == Some("studio"))
        .find_map(|one| {
            let link = one.links("company").first()?;
            let company = of.get(&(link.kind.as_str(), link.id.as_str()))?;
            company.attributes.name.clone()
        });
    let mut genres: Vec<String> = included("categories")
        .iter()
        .filter_map(|one| genre_of(one.attributes.title.as_deref()?))
        .map(str::to_string)
        .collect();
    genres.sort();
    let native = match country {
        Some("KR") => title(&["ko_kr", "ja_jp"]),
        Some("CN") => title(&["zh_cn", "zh_tw", "ja_jp"]),
        _ => title(&["ja_jp"]),
    };
    let picture = |image: &Option<Image>, wide: bool| {
        let image = image.as_ref()?;
        let sizes = if wide {
            [&image.large, &image.original]
        } else {
            [&image.large, &image.medium]
        };
        sizes.into_iter().flatten().next().cloned()
    };
    Some(Media {
        provider: Provider::Kitsu,
        id: one.id.parse().ok()?,
        id_mal: mapped(Provider::Mal),
        id_anilist: mapped(Provider::Anilist),
        format: format.map(str::to_string),
        status: status.map(str::to_string),
        episodes,
        chapters: entry.chapter_count.filter(|&count| count > 0),
        volumes: entry.volume_count.filter(|&count| count > 0),
        season: season.map(|(season, _)| season.as_str().to_string()),
        season_year: season.map(|(_, year)| i64::from(year)),
        country_of_origin: country.map(str::to_string),
        title: MediaTitle {
            romaji: title(&["en_jp", "en_kr", "en_cn"])
                .or_else(|| words(entry.canonical_title.as_ref())),
            english: title(&["en", "en_us"]),
            native,
        },
        synonyms: entry
            .abbreviated_titles
            .iter()
            .flatten()
            .filter_map(|one| words(one.as_ref()))
            .collect(),
        cover_image: Some(MediaCover {
            large: picture(&entry.poster_image, false),
            color: None,
        }),
        banner_image: picture(&entry.cover_image, true),
        studios: studio.map(|name| MediaStudios {
            nodes: vec![MediaStudio { name }],
        }),
        next_airing_episode: next,
        genres,
        is_adult: entry.nsfw == Some(true) || entry.age_rating.as_deref() == Some("R18"),
        popularity: entry.user_count,
        start_date: starts.map(Into::into),
        end_date: ends.map(Into::into),
        average_score: score(entry.average_rating.as_ref()),
        trailer: entry.youtube_video_id.as_ref().map(|id| MediaTrailer {
            id: Some(id.clone()),
            site: Some("youtube".into()),
        }),
    })
}

impl Kitsu {
    pub(super) fn line(&self) -> &Line {
        &self.line
    }

    async fn ask<A: DeserializeOwned>(
        &self,
        client: &reqwest::Client,
        path: &str,
        params: &[(&str, &str)],
    ) -> Result<Envelope<A>, IpcError> {
        let url = Url::parse_with_params(&format!("{ENDPOINT}/{path}"), params)
            .map_err(|e| self.line.error("error", e.to_string()))?;
        let request = client
            .get(url)
            .header(reqwest::header::ACCEPT, "application/vnd.api+json");
        let text = self.line.text(request).await?;
        serde_json::from_str(&text).map_err(|e| self.line.unexpected(&e))
    }

    /// The entries of one answer, in its order, each with what a search leaves out.
    async fn entries(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        which: &[(&str, &str)],
        many: usize,
    ) -> Result<Vec<MediaDetail>, IpcError> {
        let (fields, include) = match mode {
            Mode::Anime => (
                ("fields[anime]", ANIME_FIELDS),
                "categories,mappings,productions.company",
            ),
            Mode::Manga => (("fields[manga]", MANGA_FIELDS), "categories,mappings"),
        };
        let limit = many.min(PAGE).to_string();
        let mut params = which.to_vec();
        params.extend([
            ("page[limit]", limit.as_str()),
            fields,
            ("include", include),
        ]);
        params.extend(INCLUDE);
        let found: Envelope<Entry> = self.ask(client, kind(mode), &params).await?;
        let of: HashMap<(&str, &str), &Resource<Included>> = found
            .included
            .iter()
            .map(|one| ((one.kind.as_str(), one.id.as_str()), one))
            .collect();
        Ok(found
            .data
            .iter()
            .filter_map(|one| {
                let entry = &one.attributes;
                Some(MediaDetail {
                    media: media(mode, one, &of)?,
                    description: words(entry.synopsis.as_ref()),
                    average_score: score(entry.average_rating.as_ref()),
                    duration: entry.episode_length.filter(|&minutes| minutes > 0),
                    ..MediaDetail::default()
                })
            })
            .collect())
    }

    /// The entry a link names by words: `kitsu.app/anime/sousou-no-frieren`.
    pub async fn by_slug(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        slug: &str,
    ) -> Result<Option<Media>, IpcError> {
        let which = [("filter[slug]", slug)];
        let found = self.entries(client, mode, &which, 1).await?;
        Ok(found.into_iter().next().map(|one| one.media))
    }

    /// Without 18+, as every search is.
    async fn shelf(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        which: &[(&str, &str)],
        many: usize,
    ) -> Result<Vec<Media>, IpcError> {
        let found = self.entries(client, mode, which, PAGE).await?;
        Ok(found
            .into_iter()
            .map(|one| one.media)
            .filter(|one| !one.is_adult)
            .take(many)
            .collect())
    }

    async fn whole(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        ids: &[i64],
    ) -> Result<Vec<MediaDetail>, IpcError> {
        let mut found = Vec::with_capacity(ids.len());
        for some in ids.chunks(PAGE) {
            let ids = joined(some);
            let which = [("filter[id]", ids.as_str())];
            found.extend(self.entries(client, mode, &which, PAGE).await?);
        }
        Ok(found)
    }

    /// Kitsu's IDs of what another tracker calls `ids`.
    async fn mapped(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        other: Provider,
        ids: &[i64],
    ) -> Result<Vec<i64>, IpcError> {
        let Some(site) = site(mode, other) else {
            return Ok(Vec::new());
        };
        let mut found = Vec::new();
        for some in ids.chunks(PAGE) {
            let ids = joined(some);
            let which = [
                ("filter[externalSite]", site.as_str()),
                ("filter[externalId]", ids.as_str()),
                ("include", "item"),
                (
                    match mode {
                        Mode::Anime => "fields[anime]",
                        Mode::Manga => "fields[manga]",
                    },
                    "canonicalTitle",
                ),
                ("page[limit]", "20"),
            ];
            let answer: Envelope<Included> = self.ask(client, "mappings", &which).await?;
            let items = answer.data.iter().flat_map(|one| one.links("item"));
            found.extend(
                items
                    .filter(|item| item.kind == kind(mode))
                    .filter_map(|item| item.id.parse::<i64>().ok()),
            );
        }
        found.sort_unstable();
        found.dedup();
        Ok(found)
    }
}

fn joined(ids: &[i64]) -> String {
    let ids: Vec<String> = ids.iter().map(i64::to_string).collect();
    ids.join(",")
}

impl MetadataProvider for Kitsu {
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
            let named = [("filter[text]", title)];
            let mut found = self.shelf(client, form.mode(), &named, many).await?;
            if form == Form::Novel {
                let novels = [("filter[text]", title), ("filter[subtype]", "novel")];
                for novel in self.shelf(client, form.mode(), &novels, many).await? {
                    if found.iter().all(|one| one.id != novel.id) {
                        found.push(novel);
                    }
                }
            }
            Ok(found)
        })
    }

    fn by_ids<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<Media>> {
        Box::pin(async move {
            let found = self.whole(client, mode, ids).await?;
            Ok(found.into_iter().map(|one| one.media).collect())
        })
    }

    fn by_mal_ids<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<Media>> {
        Box::pin(async move {
            let own = self.mapped(client, mode, Provider::Mal, ids).await?;
            self.by_ids(client, mode, &own).await
        })
    }

    fn id_for<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        other: &'a SeriesRef,
    ) -> Told<'a, Option<i64>> {
        Box::pin(async move {
            let Ok(id) = other.id.parse::<i64>() else {
                return Ok(None);
            };
            let own = self.mapped(client, mode, other.provider, &[id]).await?;
            Ok(match own[..] {
                [one] => Some(one),
                _ => None,
            })
        })
    }

    fn detail<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        id: i64,
    ) -> Told<'a, Option<MediaDetail>> {
        Box::pin(async move {
            let found = self.whole(client, mode, &[id]).await?;
            Ok(found.into_iter().find(|one| one.media.id == id))
        })
    }

    fn facts<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<MediaFacts>> {
        Box::pin(async move {
            let found = self.whole(client, mode, ids).await?;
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
            let mut shelves = Vec::with_capacity(genres.len());
            for genre in genres {
                let slug = match *genre {
                    "Sci-Fi" => "science-fiction".to_string(),
                    other => other.to_ascii_lowercase().replace(' ', "-"),
                };
                let which = [
                    ("filter[categories]", slug.as_str()),
                    ("sort", "-userCount"),
                ];
                let media = self.shelf(client, mode, &which, PER_GENRE).await?;
                shelves.push(((*genre).to_string(), media));
            }
            Ok(shelves)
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
            let (season, year) = (season.as_str().to_ascii_lowercase(), year.to_string());
            let which = [
                ("filter[season]", season.as_str()),
                ("filter[seasonYear]", year.as_str()),
                ("filter[subtype]", "TV,ONA"),
                ("sort", "-userCount"),
            ];
            self.shelf(client, mode, &which, PAGE).await
        })
    }
}

#[cfg(test)]
mod tests;
