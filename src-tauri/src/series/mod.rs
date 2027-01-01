//! Series matching for Search (F2): which AniList entry a typed title means, how sure Enten is, and the user's own picks.
//!
//! A pick is kept in `series_aliases` (source `user`) against the normalized title, so the same words find the same series next time.
//! Automatic matches are not written anywhere: AniList's answer is cached in memory for a day, and the `series` table only gains
//! rows the user chose.

pub mod also;
pub mod covers;
pub mod detail;
mod facts;
mod knowing;
mod local;
pub mod matching;
pub(crate) mod parts;
pub mod people;
pub mod pictures;
pub(crate) mod relations;
#[cfg(test)]
mod switching;
mod tips;
mod units;

pub(crate) use self::units::complete as complete_units_of;
pub use self::units::complete_all as complete_units;
pub use self::units::fill_all as fill_unit_holes;
pub(crate) use self::units::fill_holes;

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, LazyLock};

use parking_lot::Mutex;
use regex::Regex;
use serde::Serialize;
use serde_json::json;
use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

pub(crate) use self::knowing::{Unknown, mark as mark_unknown};
use self::matching::{AUTO_LINK, OFFER, rank, rank_as, sure};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::parse::{self, normalize_title};
use crate::settings::Mode;
use crate::trackers::ids::{self, Ids, Origin, id_at_sql};
use crate::trackers::media::{Media, PartialDate, Season, TrailerSite};
use crate::trackers::{
    Main, MetadataProvider, PER_PAGE, Provider, SeriesRef, Trackers, did_not_answer, map,
};

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NextAiring {
    /// Unix milliseconds, like every time in the database.
    pub at: i64,
    pub unit: i64,
    /// Worked out from the weekday, and not said by the tracker.
    pub about: bool,
}

/// A series as Search shows it: the match banner and the Pick series list.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SeriesCard {
    /// What a tracker calls it. `None` for a series that no tracker was asked about.
    pub series_ref: Option<SeriesRef>,
    /// The local row, when the user has picked this series before.
    pub series_id: Option<i64>,
    /// The user's own title, else the English one when AniList has one, else romaji.
    pub title: String,
    pub title_english: Option<String>,
    pub title_romaji: Option<String>,
    pub title_native: Option<String>,
    pub format: Option<String>,
    pub status: Option<String>,
    pub season: Option<String>,
    pub year: Option<i64>,
    pub episodes: Option<i64>,
    pub chapters: Option<i64>,
    pub volumes: Option<i64>,
    pub cover: Option<String>,
    pub cover_color: Option<String>,
    pub banner: Option<String>,
    pub studio: Option<String>,
    pub genres: Vec<String>,
    pub next_airing: Option<NextAiring>,
    /// AniList's ID, whoever the main tracker is: the relations of a series are kept by it.
    #[serde(skip)]
    pub anilist: Option<i64>,
}

/// One *Wander by genre* tile on Search: an AniList genre and its most popular series, most popular first.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GenreShelf {
    /// AniList's own genre name ("Sci-Fi"). The page translates it.
    pub genre: String,
    pub series: Vec<SeriesCard>,
}

/// One series of a season's chart.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SeasonSeries {
    #[serde(flatten)]
    pub series: SeriesCard,
    /// Either can be known only to the month or the year.
    pub starts: Option<PartialDate>,
    pub ends: Option<PartialDate>,
    /// In your library or followed.
    pub mine: bool,
    /// What the people of the tracker give it, 0 to 100. Most have none before they start.
    pub score: Option<i64>,
    pub trailer: Option<Trailer>,
}

/// Where the trailer of a series is. Nothing is loaded from there: the user opens it in the browser.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Trailer {
    pub site: TrailerSite,
    pub id: String,
}

/// The genres Search offers, in tile order. AniList genres only: torrent sources cannot search by genre, so a tile lists series to
/// search for instead. Ecchi and Hentai are left out.
pub const WANDER_GENRES: [&str; 8] = [
    "Fantasy",
    "Drama",
    "Action",
    "Supernatural",
    "Mystery",
    "Romance",
    "Sci-Fi",
    "Comedy",
];

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SeriesCandidate {
    pub series: SeriesCard,
    pub confidence: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SeriesMatch {
    pub series: SeriesCard,
    /// 0 to 1. A pick is 1.
    pub confidence: f64,
    /// At or above 0.85, or picked: the banner states it. Below: the banner asks.
    pub linked: bool,
    /// The user chose this series for these words.
    pub picked: bool,
    /// AniList's top five, best first, for Pick series. Empty when AniList could not be asked.
    pub candidates: Vec<SeriesCandidate>,
    /// Everything AniList has with that name, best first, at most fifty: seasons, films, specials. `series` is among them.
    pub named: Vec<SeriesCard>,
}

impl SeriesMatch {
    pub fn cards_mut(&mut self) -> impl Iterator<Item = &mut SeriesCard> {
        let candidates = self.candidates.iter_mut().map(|one| &mut one.series);
        std::iter::once(&mut self.series)
            .chain(candidates)
            .chain(&mut self.named)
    }
}

impl SeriesCard {
    pub(crate) fn anilist_id(&self) -> Option<i64> {
        self.anilist
    }

    /// Both are of one series.
    pub(crate) fn is(&self, other: &Self) -> bool {
        match (&self.series_ref, &other.series_ref) {
            (Some(one), Some(two)) => one == two,
            _ => self.series_id.is_some() && self.series_id == other.series_id,
        }
    }

    pub(crate) fn from_media(media: &Media, series_id: Option<i64>) -> Self {
        let romaji = media.title.romaji.clone();
        Self {
            series_ref: Some(media.series_ref()),
            series_id,
            title: media
                .title
                .english
                .clone()
                .or_else(|| romaji.clone())
                .unwrap_or_default(),
            title_english: media.title.english.clone(),
            title_romaji: romaji,
            title_native: media.title.native.clone(),
            format: media.format.clone(),
            status: media.status.clone(),
            season: media.season.clone(),
            year: media.season_year,
            episodes: media.episodes,
            chapters: media.chapters,
            volumes: media.volumes,
            cover: media.cover_image.as_ref().and_then(|c| c.large.clone()),
            cover_color: media.cover_image.as_ref().and_then(|c| c.color.clone()),
            banner: media.banner_image.clone(),
            studio: media
                .studios
                .as_ref()
                .and_then(|s| s.nodes.first())
                .map(|n| n.name.clone()),
            genres: media.genres.clone(),
            next_airing: media.next_airing_episode.as_ref().and_then(|next| {
                Some(NextAiring {
                    at: next.airing_at * 1000,
                    unit: next.episode?,
                    about: next.about,
                })
            }),
            anilist: media.series_ref().anilist_id(),
        }
    }
}

/// The title part of a query and its normalized key. `None` for a query with no title in it ("1080p", "batch").
pub fn title_of(query: &str, mode: Mode) -> Option<(String, String)> {
    let parsed = parse::parse(query, mode);
    let title = parsed.title.trim().to_string();
    let key = normalize_title(&title);
    (!key.is_empty()).then_some((title, key))
}

/// The season a series title names: "Season 3", "3rd Season", "S3".
fn season_of(title: &str) -> Option<u32> {
    static NTH: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"(?i)\b(\d{1,2})(?:st|nd|rd|th) season\b").ok());
    NTH.as_ref()
        .and_then(|nth| nth.captures(title))
        .and_then(|found| found[1].parse().ok())
        .or_else(|| parse::parse(title, Mode::Anime).season)
}

/// AniList has an entry per season. One that names none is the first.
fn names_season(titles: &mut dyn Iterator<Item = &str>, season: u32) -> bool {
    titles.filter_map(season_of).max().unwrap_or(1) == season
}

/// What makes a release and a series the same: the words of the title, and the season it names.
pub(crate) fn title_key(title: &str, mode: Mode) -> Option<(String, u32)> {
    Some((title_of(title, mode)?.1, season_of(title).unwrap_or(1)))
}

/// What the files are whose name is asked about. A novel and its manga often have the same one, and for AniList both are manga.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Form {
    Anime,
    Manga,
    Novel,
}

impl From<Mode> for Form {
    fn from(mode: Mode) -> Self {
        match mode {
            Mode::Anime => Self::Anime,
            Mode::Manga => Self::Manga,
        }
    }
}

impl Form {
    /// What a normalized title never has in it.
    const NOVEL: &str = " +novel";

    pub fn mode(self) -> Mode {
        match self {
            Self::Anime => Mode::Anime,
            Self::Manga | Self::Novel => Mode::Manga,
        }
    }

    /// The words of a novel are searched and remembered apart from those of a manga.
    pub(crate) fn key(self, key: String) -> String {
        match self {
            Self::Novel => key + Self::NOVEL,
            Self::Anime | Self::Manga => key,
        }
    }

    /// The words alone.
    pub(crate) fn words(key: &str) -> &str {
        key.strip_suffix(Self::NOVEL).unwrap_or(key)
    }

    fn fits(self, media: &Media) -> bool {
        let novel = media.format.as_deref() == Some("NOVEL");
        self == Self::Anime || novel == (self == Self::Novel)
    }
}

/// Who is asking for a name now, by the mode and the words.
type Naming = HashMap<(Mode, String), Arc<tokio::sync::Mutex<()>>>;

#[derive(Default)]
pub struct SeriesMatcher {
    trackers: Trackers,
    asked: detail::Asked,
    facts: facts::Turns,
    /// The stories of the library, and the one of an open Series page.
    stories: facts::Turns,
    story_asked: detail::Asked,
    people: people::Questions,
    /// What For you asks (`tips.rs`).
    tips: facts::Turns,
    /// A search asks for its words twice at the same moment: for the banner, and for what else to ask the sources.
    naming: Mutex<Naming>,
}

impl SeriesMatcher {
    pub fn trackers(&self) -> &Trackers {
        &self.trackers
    }

    /// The tracker that is asked: the main one.
    fn main(&self, db: &Db) -> &dyn MetadataProvider {
        self.trackers.of(db.main())
    }

    /// What AniList said, for tests that put it there.
    #[cfg(test)]
    pub(crate) fn anilist(&self) -> &crate::trackers::Answers {
        self.trackers.of(Main::Anilist).answers()
    }

    /// Stores the entries the main tracker has for these IDs of MyAnimeList.
    pub async fn store_mal(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        ids: &[i64],
    ) -> Result<(), IpcError> {
        let found = self.main(db).by_mal_ids(client, mode, ids).await?;
        self.store_all(db, mode, found).await
    }

    /// *Wander by genre*: each of `WANDER_GENRES` with its most popular series in `mode`, from one cached AniList request.
    pub async fn by_genre(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
    ) -> Result<Vec<GenreShelf>, IpcError> {
        let shelves = self.main(db).genres(client, mode, &WANDER_GENRES).await?;
        Ok(shelves
            .into_iter()
            .map(|(genre, media)| GenreShelf {
                genre,
                series: media
                    .iter()
                    .map(|m| SeriesCard::from_media(m, None))
                    .collect(),
            })
            .collect())
    }

    /// What starts in a season, the most awaited first, from one cached AniList request. The ones that are yours say so.
    pub async fn season(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        season: Season,
        year: i32,
    ) -> Result<Vec<SeasonSeries>, IpcError> {
        let media = self.main(db).season_of(client, mode, season, year).await?;
        let mine: Vec<(i64, i64)> = sqlx::query_as(concat!(
            "SELECT ",
            id_at_sql!("s", "?2"),
            " AS there, s.id FROM series s \
             WHERE s.mode = ?1 AND there IS NOT NULL AND s.id NOT IN (SELECT series_id FROM veiled) \
               AND (EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL) \
                    OR EXISTS (SELECT 1 FROM follow_rules fr WHERE fr.series_id = s.id AND fr.enabled = 1 AND fr.deleted_at IS NULL))",
        ))
        .bind(mode.as_str())
        .bind(db.main().as_str())
        .fetch_all(&db.reader)
        .await?;
        Ok(media
            .iter()
            .map(|one| {
                let id = mine
                    .iter()
                    .find(|(there, _)| *there == one.id)
                    .map(|&(_, id)| id);
                SeasonSeries {
                    series: SeriesCard::from_media(one, id),
                    starts: one.start_date,
                    ends: one.end_date,
                    mine: id.is_some(),
                    score: one.average_score,
                    trailer: one.trailer.as_ref().and_then(|trailer| {
                        let (site, id) = trailer.read()?;
                        Some(Trailer {
                            site,
                            id: id.to_string(),
                        })
                    }),
                }
            })
            .collect())
    }

    /// The series a query names, or `None` when it names none Enten can offer.
    pub async fn find(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        query: &str,
    ) -> Result<Option<SeriesMatch>, IpcError> {
        let Some((title, key)) = title_of(query, mode) else {
            return Ok(None);
        };
        let picked = picked_series(db, mode, &key).await?;
        if db.main() == Main::Local {
            return local::find(db, mode, &key, picked).await;
        }
        let found = match self.named_once(db, client, mode, &key, &title).await {
            Ok(found) => found,
            // A pick still shows offline; a guess needs AniList.
            Err(_) if picked.is_some() => Vec::new(),
            Err(e) => return Err(e),
        };
        let named = cards(&key, &found);
        // The guess is made as it is for a release, so both mean the same series.
        let ranked = rank(&key, first(&found));
        let candidates: Vec<SeriesCandidate> = ranked
            .iter()
            .map(|(media, confidence)| SeriesCandidate {
                series: SeriesCard::from_media(media, None),
                confidence: *confidence,
            })
            .collect();
        if let Some(mut series) = picked {
            // Fresher than the stored row (next episode, cover) when AniList just answered for it.
            if let Some(media) = found
                .iter()
                .find(|media| Some(media.series_ref()) == series.series_ref)
            {
                series = SeriesCard::from_media(media, series.series_id);
            }
            return Ok(Some(SeriesMatch {
                series,
                confidence: 1.0,
                linked: true,
                picked: true,
                candidates,
                named,
            }));
        }
        let Some((best, confidence)) = ranked.first() else {
            return Ok(None);
        };
        if *confidence < OFFER {
            return Ok(None);
        }
        Ok(Some(SeriesMatch {
            series: SeriesCard::from_media(best, None),
            confidence: *confidence,
            linked: *confidence >= AUTO_LINK,
            picked: false,
            candidates,
            named,
        }))
    }

    /// Who asks for the same words second waits for the answer to the first, which is remembered.
    async fn named_once(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        key: &str,
        title: &str,
    ) -> Result<Vec<Media>, IpcError> {
        let at = (mode, key.to_string());
        let turn = Arc::clone(self.naming.lock().entry(at.clone()).or_default());
        let held = turn.lock().await;
        let found = self.main(db).named(client, mode, key, title).await;
        drop(held);
        self.naming.lock().remove(&at);
        found
    }

    /// The local series a release name means, stored when it is new. `None` when nobody can be sure: a match below
    /// [`AUTO_LINK`], or AniList not answering for words the user has not picked a series for.
    pub async fn resolve(
        &self,
        db: &Db,
        client: &reqwest::Client,
        form: impl Into<Form>,
        release: &str,
    ) -> Result<Option<i64>, IpcError> {
        let form = form.into();
        let mode = form.mode();
        let Some((title, _)) = title_of(release, mode) else {
            return Ok(None);
        };
        let season = parse::parse(release, mode).season;
        match self
            .resolve_title(db, Some(client), form, &title, season)
            .await
        {
            Err(e) if did_not_answer(&e) => {
                tracing::warn!(error = %e.message, "matching a release needs AniList");
                Ok(None)
            }
            other => other,
        }
    }

    /// [`Self::resolve`] for a title that is known already. An error of [`did_not_answer`] means it could not be asked;
    /// without a `client` only the picks and the answers of today count.
    pub async fn resolve_title(
        &self,
        db: &Db,
        client: Option<&reqwest::Client>,
        form: impl Into<Form>,
        title: &str,
        season: Option<u32>,
    ) -> Result<Option<i64>, IpcError> {
        let form = form.into();
        let mode = form.mode();
        let key = normalize_title(title);
        if key.is_empty() {
            return Ok(None);
        }
        // AniList has an entry per season, and the key has no season in it. A season that finds no entry of its own
        // is not sure: episode 12 of season 3 must not become episode 12 of season 1.
        let season = season.unwrap_or(1);
        let search_key = form.key(season_key(&key, season));
        if let Some(id) = self.picked(db, form, title, Some(season)).await? {
            return Ok(Some(id));
        }
        if db.main() == Main::Local {
            return local::resolve(db, form, title, season, client.is_some()).await;
        }
        let tracker = self.main(db);
        let found = match client {
            Some(client) => {
                let search_title = if season > 1 {
                    format!("{title} Season {season}")
                } else {
                    title.to_string()
                };
                tracker
                    .search(client, form, &search_key, &search_title)
                    .await?
            }
            None => tracker
                .answers()
                .cached(mode, &search_key)
                .unwrap_or_default(),
        };
        let of_season = |media: &Media| names_season(&mut media.titles(), season);
        match sure(form, &key, &found, of_season) {
            Some(media) => self.store(db, mode, media).await.map(Some),
            None => Ok(None),
        }
    }

    async fn store(&self, db: &Db, mode: Mode, media: Media) -> Result<i64, IpcError> {
        let id = db
            .write(Priority::User, move |conn| {
                Box::pin(async move { upsert_series(conn, mode, &media).await })
            })
            .await?;
        Ok(id)
    }

    /// Stores what AniList said of several entries.
    pub async fn store_all(&self, db: &Db, mode: Mode, found: Vec<Media>) -> Result<(), IpcError> {
        db.write(Priority::User, move |conn| {
            Box::pin(async move {
                for media in &found {
                    upsert_series(conn, mode, media).await?;
                }
                Ok(())
            })
        })
        .await?;
        Ok(())
    }

    /// The series the user picked for this title, when they did.
    pub async fn picked(
        &self,
        db: &Db,
        form: impl Into<Form>,
        title: &str,
        season: Option<u32>,
    ) -> Result<Option<i64>, IpcError> {
        let form = form.into();
        let own = self.picked_as(db, form, title, season).await?;
        if form != Form::Novel || own.is_some() {
            return Ok(own.and_then(|card| card.series_id));
        }
        // Picked on Search, or before novels were told apart.
        let card = self.picked_as(db, Form::Manga, title, season).await?;
        let card = card.filter(|card| card.format.as_deref() == Some("NOVEL"));
        Ok(card.and_then(|card| card.series_id))
    }

    async fn picked_as(
        &self,
        db: &Db,
        form: Form,
        title: &str,
        season: Option<u32>,
    ) -> Result<Option<SeriesCard>, IpcError> {
        let mode = form.mode();
        let key = normalize_title(title);
        let season = season.unwrap_or(1);
        if season > 1 {
            let own = picked_series(db, mode, &form.key(season_key(&key, season))).await?;
            if own.as_ref().is_some_and(|card| card.series_id.is_some()) {
                return Ok(own);
            }
        }
        let Some(card) = picked_series(db, mode, &form.key(key)).await? else {
            return Ok(None);
        };
        // Someone who picked a series for a name without a season meant that series.
        let meant = season == 1 || {
            let titles = [Some(card.title.as_str()), card.title_romaji.as_deref()];
            names_season(&mut titles.into_iter().flatten(), season)
        };
        Ok(meant.then_some(card))
    }

    /// The local id of an entry that an info file names. One Enten does not know yet is stored with what the file says,
    /// and [`Self::complete_told`] asks AniList about it later.
    pub async fn adopt_told(&self, db: &Db, mode: Mode, media: Media) -> Result<i64, IpcError> {
        if let Some(id) = ids::find(&db.reader, mode, &media.series_ref()).await? {
            return Ok(id);
        }
        let id = db
            .write(Priority::User, move |conn| {
                Box::pin(async move {
                    let id = upsert_series(conn, mode, &media).await?;
                    sqlx::query("UPDATE series SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.told', json('true')) WHERE id = ?1")
                        .bind(id)
                        .execute(&mut *conn)
                        .await?;
                    Ok(id)
                })
            })
            .await?;
        Ok(id)
    }

    /// Asks AniList about the series that were only known from an info file, many at once. `each` is called with the
    /// ones of every answer.
    pub async fn complete_told(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        each: impl Fn(&[i64]),
    ) -> Result<(), IpcError> {
        let told: Vec<(i64, i64)> = sqlx::query_as(concat!(
            "SELECT s.id, ",
            id_at_sql!("s", "?2"),
            " AS there FROM series s WHERE s.mode = ?1 AND there IS NOT NULL \
               AND json_extract(s.metadata_json, '$.told') = 1 ORDER BY s.id",
        ))
        .bind(mode.as_str())
        .bind(db.main().as_str())
        .fetch_all(&db.reader)
        .await?;
        for some in told.chunks(facts::PER_REQUEST) {
            let asked: Vec<i64> = some.iter().map(|&(_, there)| there).collect();
            let found = self.main(db).by_ids(client, mode, &asked).await?;
            let ids: Vec<i64> = some.iter().map(|&(id, _)| id).collect();
            let all = json_ids(&ids);
            db.write(Priority::Background, move |conn| {
                Box::pin(async move {
                    for media in &found {
                        upsert_series(conn, mode, media).await?;
                    }
                    // Also the ones AniList does not have, so that they are not asked for again and again.
                    sqlx::query("UPDATE series SET metadata_json = json_remove(metadata_json, '$.told') WHERE id IN (SELECT value FROM json_each(?1))")
                        .bind(all)
                        .execute(&mut *conn)
                        .await?;
                    Ok(())
                })
            })
            .await?;
            each(&ids);
        }
        Ok(())
    }

    /// AniList answered today about this title, whatever it said.
    pub fn was_asked(
        &self,
        db: &Db,
        form: impl Into<Form>,
        title: &str,
        season: Option<u32>,
    ) -> bool {
        // Nobody has to answer: what is known now is all there is.
        if db.main() == Main::Local {
            return true;
        }
        let form = form.into();
        let key = season_key(&normalize_title(title), season.unwrap_or(1));
        let answers = self.main(db).answers();
        answers.cached(form.mode(), &form.key(key)).is_some()
    }

    /// `title` is one of the series' own, or one the user picked it for. A guess can be sure with less.
    pub async fn is_a_title_of(
        &self,
        db: &Db,
        title: &str,
        season: Option<u32>,
        series_id: i64,
    ) -> Result<bool, IpcError> {
        let key = normalize_title(title);
        let picked: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM series_aliases WHERE series_id = ?1 AND source = 'user' AND normalized IN (?2, ?3, ?4, ?5))",
        )
        .bind(series_id)
        .bind(&key)
        .bind(season_key(&key, season.unwrap_or(1)))
        .bind(Form::Novel.key(key.clone()))
        .bind(Form::Novel.key(season_key(&key, season.unwrap_or(1))))
        .fetch_one(&db.reader)
        .await?;
        if picked {
            return Ok(true);
        }
        type Titles = (Option<String>, Option<String>, Option<String>, String);
        let titles: Option<Titles> = sqlx::query_as(
            "SELECT title_romaji, title_english, title_native, COALESCE(synonyms, '[]') FROM series WHERE id = ?1",
        )
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?;
        let Some((romaji, english, native, synonyms)) = titles else {
            return Ok(false);
        };
        let synonyms: Vec<String> = serde_json::from_str(&synonyms).unwrap_or_default();
        let bare = |key: &str| key.replace(' ', "");
        Ok([romaji, english, native]
            .into_iter()
            .flatten()
            .chain(synonyms)
            .any(|title| bare(&normalize_title(&title)) == bare(&key)))
    }

    /// What AniList said today about a title, best first. Empty when it was not asked: this never waits for it.
    pub fn guesses(
        &self,
        db: &Db,
        form: impl Into<Form>,
        title: &str,
        season: Option<u32>,
    ) -> Vec<SeriesCandidate> {
        let form = form.into();
        let key = normalize_title(title);
        let asked = form.key(season_key(&key, season.unwrap_or(1)));
        let answers = self.main(db).answers();
        let found = answers.cached(form.mode(), &asked).unwrap_or_default();
        offered(rank_as(form, &key, &found))
    }

    /// The local id of an entry. One Enten does not know yet is asked for and stored.
    pub async fn adopt(
        &self,
        db: &Db,
        client: Option<&reqwest::Client>,
        mode: Mode,
        series: &SeriesRef,
    ) -> Result<i64, IpcError> {
        if let Some(id) = ids::find(&db.reader, mode, series).await? {
            return Ok(id);
        }
        if series.provider == Provider::Kitsu && series.id.parse::<i64>().is_err() {
            return self.adopt_slug(db, client, mode, series).await;
        }
        if Some(series.provider) != db.main().provider() {
            return self.adopt_other(db, client, mode, series).await;
        }
        let there: i64 = series
            .id
            .parse()
            .map_err(|_| IpcError::new("invalid_args", "that is no ID"))?;
        let tracker = self.main(db);
        let known = match tracker.answers().cached_id(mode, there) {
            Some(media) => Some(media),
            None => relations::seen(db, mode, series, false).await?,
        };
        let media = match (known, client) {
            (Some(media), _) => Some(media),
            (None, None) => None,
            (None, Some(client)) => match tracker.by_ids(client, mode, &[there]).await {
                Ok(found) => found.into_iter().next(),
                // It does not answer: what it said once will do.
                Err(error) => match relations::seen(db, mode, series, true).await? {
                    Some(media) => Some(media),
                    None => return Err(error),
                },
            },
        };
        let media = media
            .ok_or_else(|| IpcError::new("not_found", "the tracker does not have that series"))?;
        self.store(db, mode, media).await
    }

    /// The entry a link to Kitsu names by words. Only Kitsu knows which one that is, and it says what the others call it.
    async fn adopt_slug(
        &self,
        db: &Db,
        client: Option<&reqwest::Client>,
        mode: Mode,
        series: &SeriesRef,
    ) -> Result<i64, IpcError> {
        let (Some(main), Some(client)) = (db.main().provider(), client) else {
            return Err(series.unavailable());
        };
        let found = self.trackers.kitsu.by_slug(client, mode, &series.id);
        let media = found
            .await?
            .ok_or_else(|| IpcError::new("not_found", "Kitsu does not have that series"))?;
        let own = media.series_ref();
        let at = |provider, id: Option<i64>| id.map(|id| SeriesRef::new(provider, id));
        let others = [
            at(Provider::Anilist, media.id_anilist),
            at(Provider::Mal, media.id_mal),
        ];
        for known in std::iter::once(&own).chain(others.iter().flatten()) {
            if let Some(id) = ids::find(&db.reader, mode, known).await? {
                return Ok(id);
            }
        }
        if main == Provider::Kitsu {
            return self.store(db, mode, media).await;
        }
        let there = others
            .into_iter()
            .flatten()
            .find(|one| one.provider == main);
        Box::pin(self.adopt(db, Some(client), mode, &there.unwrap_or(own))).await
    }

    /// The entry of a tracker that is not the main one, and so is not asked: with what it said once, else by what the main one
    /// calls the same series.
    async fn adopt_other(
        &self,
        db: &Db,
        client: Option<&reqwest::Client>,
        mode: Mode,
        series: &SeriesRef,
    ) -> Result<i64, IpcError> {
        let known = match relations::seen(db, mode, series, true).await? {
            Some(media) => Some(media),
            None => detail::recommended_once(db, mode, series).await?,
        };
        if let Some(media) = known {
            return self.store(db, mode, media).await;
        }
        let (Some(provider), Some(client)) = (db.main().provider(), client) else {
            return Err(series.unavailable());
        };
        let tracker = self.main(db);
        let there = match tracker.id_for(client, mode, series).await? {
            Some(id) => Some(id),
            None => map::lead(&db.reader, mode, series, provider).await?,
        };
        let there = there.ok_or_else(|| series.unavailable())?;
        let own = SeriesRef::new(provider, there);
        let id = Box::pin(self.adopt(db, Some(client), mode, &own)).await?;
        let series = series.clone();
        db.write(Priority::User, move |conn| {
            Box::pin(async move { ids::give(conn, id, mode, &series, Origin::Provider).await })
        })
        .await?;
        Ok(id)
    }

    /// Points the words of a file name at a series the user chose. A season above 1 is remembered apart, and so is a novel.
    pub async fn remember_pick(
        &self,
        db: &Db,
        form: impl Into<Form>,
        title: &str,
        season: Option<u32>,
        series_id: i64,
    ) -> Result<(), IpcError> {
        let form = form.into();
        let mode = form.mode();
        let key = normalize_title(title);
        if key.is_empty() {
            return Ok(());
        }
        let key = form.key(season_key(&key, season.unwrap_or(1)));
        db.write(Priority::User, move |conn| {
            Box::pin(async move { point_at(conn, mode, &key, series_id).await })
        })
        .await?;
        Ok(())
    }

    /// The words of names that a series was given for by the user, now or before another pick for the same words, or by
    /// an info file. A guess is not among them.
    pub(crate) async fn remembered(
        db: &Db,
        mode: Mode,
    ) -> Result<HashSet<(String, i64)>, IpcError> {
        let rows: Vec<(String, i64)> = sqlx::query_as(
            "SELECT a.normalized, a.series_id FROM series_aliases a JOIN series s ON s.id = a.series_id \
             WHERE s.mode = ?1 AND a.source IN ('user', 'before', 'told')",
        )
        .bind(mode.as_str())
        .fetch_all(&db.reader)
        .await?;
        Ok(rows.into_iter().collect())
    }

    /// Keeps the user's choice for these words: stores the series and points the words at it.
    pub async fn pick(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        query: &str,
        series: &SeriesRef,
    ) -> Result<SeriesMatch, IpcError> {
        let Some((title, key)) = title_of(query, mode) else {
            return Err(IpcError::new(
                "invalid",
                "that search has no title to match",
            ));
        };
        if db.main() == Main::Local {
            return local::pick(db, mode, &key, series).await;
        }
        let found = self.main(db).named(client, mode, &key, &title).await?;
        let Some(media) = found
            .iter()
            .find(|media| media.series_ref() == *series)
            .cloned()
        else {
            return Err(IpcError::new(
                "not_found",
                "that series is not among the candidates for this search",
            ));
        };
        let series_id = save_pick(db, mode, &key, &media).await?;
        let candidates = candidates(&key, first(&found));
        Ok(SeriesMatch {
            series: SeriesCard::from_media(&media, Some(series_id)),
            confidence: 1.0,
            linked: true,
            picked: true,
            candidates,
            named: cards(&key, &found),
        })
    }

    /// Forgets the user's choice for these words. Enten guesses again next time.
    pub async fn unpick(&self, db: &Db, mode: Mode, query: &str) -> Result<(), IpcError> {
        let Some((_, key)) = title_of(query, mode) else {
            return Ok(());
        };
        let mode_s = mode.as_str();
        db.write(Priority::User, move |conn| {
            Box::pin(async move {
                forget_pick(conn, mode_s, &key).await?;
                Ok(())
            })
        })
        .await
        .map_err(IpcError::from)
    }
}

/// Remembers that an info file said the series of these words ([`season_key`]). It is no pick: other files with that
/// name are still asked about.
pub(crate) async fn remember_told(
    conn: &mut SqliteConnection,
    key: &str,
    series_id: i64,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO series_aliases (normalized, series_id, source) VALUES (?1, ?2, 'told') ON CONFLICT DO NOTHING",
    )
    .bind(key)
    .bind(series_id)
    .execute(conn)
    .await?;
    Ok(())
}

/// The words a season is searched and remembered under. AniList has an entry per season.
pub(crate) fn season_key(key: &str, season: u32) -> String {
    if season > 1 {
        format!("{key} season {season}")
    } else {
        key.to_string()
    }
}

/// The ones a guess is made from.
fn first(found: &[Media]) -> &[Media] {
    &found[..found.len().min(PER_PAGE)]
}

/// Everything with a name, best first. AniList gives a season only to anime, so the others get the year they started.
fn cards(key: &str, found: &[Media]) -> Vec<SeriesCard> {
    rank(key, found)
        .iter()
        .map(|(media, _)| {
            let mut card = SeriesCard::from_media(media, None);
            let started = media.start_date.and_then(|date| date.year);
            card.year = card.year.or(started.map(i64::from));
            card
        })
        .collect()
}

fn candidates(key: &str, found: &[Media]) -> Vec<SeriesCandidate> {
    offered(rank(key, found))
}

fn offered(ranked: Vec<(Media, f64)>) -> Vec<SeriesCandidate> {
    ranked
        .into_iter()
        .map(|(media, confidence)| SeriesCandidate {
            series: SeriesCard::from_media(&media, None),
            confidence,
        })
        .collect()
}

/// The columns `card_of` reads, of `series` as `s`.
macro_rules! series_columns {
    () => {
        concat!(
            "s.id, s.mode, ",
            $crate::trackers::ids::ids_sql!("s"),
            " AS ids, s.format, s.title_user, s.title_romaji, s.title_english, s.title_native, s.status, s.season, \
             s.season_year, s.total_units, s.total_volumes, s.next_airing_at, s.next_airing_unit, s.metadata_json, ",
            $crate::series::pictures::banner_sql!(),
            " AS banner_url, ",
            $crate::series::covers::cover_sql!(),
            " AS cover_url, ",
            $crate::series::covers::cover_color_sql!(),
            " AS cover_color",
        )
    };
}
pub(crate) use series_columns;

/// The card of a stored series, from a row with [`series_columns`]: named by the main tracker, and without the pictures and dates of
/// one that is not asked.
pub(crate) fn card_of(row: &SqliteRow, main: Main) -> Result<SeriesCard, sqlx::Error> {
    let ids = Ids::read(row.try_get::<Option<String>, _>("ids")?.as_deref());
    let mode = Mode::from_label(&row.try_get::<String, _>("mode")?);
    let meta: serde_json::Value = row
        .try_get::<Option<String>, _>("metadata_json")?
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();
    let romaji: Option<String> = row.try_get("title_romaji")?;
    let english: Option<String> = row.try_get("title_english")?;
    let title = [row.try_get("title_user")?, english.clone(), romaji.clone()]
        .into_iter()
        .flatten()
        .find(|title: &String| !title.is_empty());
    let units: Option<i64> = row.try_get("total_units")?;
    let next_at: Option<i64> = row.try_get("next_airing_at")?;
    let next_unit: Option<f64> = row.try_get("next_airing_unit")?;
    Ok(SeriesCard {
        series_ref: ids.named(main).cloned(),
        series_id: Some(row.try_get("id")?),
        title: title.unwrap_or_default(),
        title_english: english.filter(|title| !title.is_empty()),
        title_romaji: romaji,
        title_native: row.try_get("title_native")?,
        format: row.try_get("format")?,
        status: row.try_get("status")?,
        season: row.try_get("season")?,
        year: row.try_get("season_year")?,
        episodes: units.filter(|_| mode == Mode::Anime),
        chapters: units.filter(|_| mode == Mode::Manga),
        volumes: row.try_get("total_volumes")?,
        cover: main.shown(row.try_get("cover_url")?),
        cover_color: row.try_get("cover_color")?,
        banner: main.shown(row.try_get("banner_url")?),
        studio: meta
            .get("studio")
            .and_then(|v| v.as_str())
            .map(str::to_string),
        genres: meta
            .get("genres")
            .and_then(|v| v.as_array())
            .map(|list| {
                list.iter()
                    .filter_map(|g| g.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default(),
        next_airing: next_at
            .zip(next_unit)
            .filter(|_| main != Main::Local)
            .map(|(at, unit)| NextAiring {
                at,
                unit: unit as i64,
                about: meta.get("about").is_some_and(|about| about == true),
            }),
        anilist: ids.anilist(),
    })
}

async fn picked_series(db: &Db, mode: Mode, key: &str) -> Result<Option<SeriesCard>, IpcError> {
    let row = sqlx::query(concat!(
        "SELECT ",
        series_columns!(),
        " FROM series_aliases a JOIN series s ON s.id = a.series_id \
         WHERE a.normalized = ? AND a.source = 'user' AND s.mode = ? LIMIT 1",
    ))
    .bind(key)
    .bind(mode.as_str())
    .fetch_optional(&db.reader)
    .await?;
    Ok(row
        .as_ref()
        .map(|row| card_of(row, db.main()))
        .transpose()?)
}

async fn forget_pick(
    conn: &mut SqliteConnection,
    mode_s: &str,
    key: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "DELETE FROM series_aliases WHERE normalized = ? AND source IN ('user', 'before') \
         AND series_id IN (SELECT id FROM series WHERE mode = ?)",
    )
    .bind(key)
    .bind(mode_s)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// Stores (or refreshes) the series row and points `key` at it, replacing an earlier pick for the same words.
async fn save_pick(db: &Db, mode: Mode, key: &str, media: &Media) -> Result<i64, IpcError> {
    let key = key.to_string();
    let media = media.clone();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let series_id = upsert_series(conn, mode, &media).await?;
            point_at(conn, mode, &key, series_id).await?;
            Ok(series_id)
        })
    })
    .await
    .map_err(IpcError::from)
}

async fn point_at(
    conn: &mut SqliteConnection,
    mode: Mode,
    key: &str,
    series_id: i64,
) -> Result<(), sqlx::Error> {
    // What the user said before still holds for the files that have it.
    sqlx::query(
        "UPDATE series_aliases SET source = 'before' WHERE normalized = ? AND source = 'user' \
         AND series_id IN (SELECT id FROM series WHERE mode = ?)",
    )
    .bind(key)
    .bind(mode.as_str())
    .execute(&mut *conn)
    .await?;
    sqlx::query("INSERT OR REPLACE INTO series_aliases (normalized, series_id, source) VALUES (?, ?, 'user')")
        .bind(key)
        .bind(series_id)
        .execute(&mut *conn)
        .await?;
    Ok(())
}

/// Stores what AniList says about a series, or refreshes it, and returns its local id.
async fn upsert_series(
    conn: &mut SqliteConnection,
    mode: Mode,
    media: &Media,
) -> Result<i64, sqlx::Error> {
    let mode_s = mode.as_str();
    let now = now_ms();
    let card = SeriesCard::from_media(media, None);
    let units = if mode_s == "anime" {
        media.episodes
    } else {
        media.chapters
    };
    // Merged with what is there: a search must not take away what the Series page asked for (`detail`).
    let meta = json!({ "studio": card.studio, "genres": card.genres, "adult": media.is_adult, "told": null,
        "about": media.next_airing_episode.as_ref().filter(|next| next.about).map(|_| true) });
    let series = media.series_ref();
    let mut known = ids::find(&mut *conn, mode, &series).await?;
    // The one its IDs count with.
    let mut of = mode;
    if known.is_none() && series.provider == Provider::Anilist {
        // AniList counts anime and manga together. A list or an info file can have the wrong one of the two.
        let other = match mode {
            Mode::Anime => Mode::Manga,
            Mode::Manga => Mode::Anime,
        };
        known = ids::find(&mut *conn, other, &series).await?;
        if known.is_some() {
            of = other;
        }
    }
    let mal = media.id_mal.map(|id| SeriesRef::new(Provider::Mal, id));
    let anilist = media.id_anilist.map(SeriesRef::anilist);
    let others: Vec<SeriesRef> = [mal, anilist].into_iter().flatten().collect();
    if known.is_none() {
        known = ids::known_as(&mut *conn, mode, &series, &others).await?;
    }
    if known.is_none() {
        known = knowing::same_here(&mut *conn, mode, media).await?;
    }
    let next = media.next_airing_episode.as_ref();
    let id: i64 = sqlx::query_scalar(
                "INSERT INTO series (id, mode, format, title_romaji, title_english, title_native, synonyms, status, season, \
                   season_year, total_units, total_volumes, cover_url, banner_url, cover_color, country, next_airing_at, next_airing_unit, \
                   metadata_json, metadata_from, metadata_at, created_at, updated_at) \
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
                 ON CONFLICT (id) DO UPDATE SET format = excluded.format, title_romaji = excluded.title_romaji, \
                   title_english = excluded.title_english, title_native = excluded.title_native, synonyms = excluded.synonyms, \
                   status = excluded.status, season = excluded.season, season_year = excluded.season_year, total_units = excluded.total_units, \
                   total_volumes = excluded.total_volumes, cover_url = excluded.cover_url, banner_url = excluded.banner_url, \
                   cover_color = excluded.cover_color, country = excluded.country, next_airing_at = excluded.next_airing_at, \
                   next_airing_unit = excluded.next_airing_unit, metadata_json = json_patch(COALESCE(series.metadata_json, '{}'), excluded.metadata_json), metadata_from = excluded.metadata_from, metadata_at = excluded.metadata_at, \
                   updated_at = excluded.updated_at \
                 RETURNING id",
            )
            .bind(known)
            .bind(mode_s)
            .bind(&media.format)
            .bind(media.title.romaji.clone().unwrap_or_else(|| card.title.clone()))
            .bind(&media.title.english)
            .bind(&media.title.native)
            .bind(serde_json::to_string(&media.synonyms).unwrap_or_else(|_| "[]".into()))
            .bind(&media.status)
            .bind(&media.season)
            .bind(media.season_year)
            .bind(units)
            .bind(media.volumes)
            .bind(&card.cover)
            .bind(&card.banner)
            .bind(&card.cover_color)
            .bind(&media.country_of_origin)
            .bind(next.map(|next| next.airing_at * 1000))
            .bind(next.and_then(|next| next.episode).map(|unit| unit as f64))
            .bind(meta.to_string())
            .bind(series.provider.as_str())
            .bind(now)
            .bind(now)
            .bind(now)
            .fetch_one(&mut *conn)
            .await?;
    for one in std::iter::once(&series).chain(&others) {
        ids::give(conn, id, of, one, Origin::Provider).await?;
    }
    parts::keep_own(conn, id).await?;
    units::complete(conn, id).await?;
    parts::settle(conn, id).await?;
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::trackers::ids::anilist_id_sql;
    use crate::trackers::media::MediaTitle;

    fn media(id: i64, romaji: &str, english: &str) -> Media {
        Media {
            id,
            title: MediaTitle {
                romaji: Some(romaji.into()),
                english: Some(english.into()),
                native: None,
            },
            genres: vec!["Drama".into()],
            ..Default::default()
        }
    }

    #[test]
    fn a_query_without_a_title_matches_nothing() {
        assert!(title_of("1080p", Mode::Anime).is_none());
        assert_eq!(
            title_of("frieren 1080p", Mode::Anime)
                .map(|(_, key)| key)
                .as_deref(),
            Some("frieren")
        );
    }

    #[tokio::test]
    async fn a_pick_wins_over_the_guess_and_can_be_forgotten() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let client = reqwest::Client::new();
        let matcher = SeriesMatcher::default();
        let (_, key) = title_of("blue", Mode::Anime).unwrap();
        matcher.anilist().remember_named(
            Mode::Anime,
            &key,
            vec![
                media(1, "Blue Lock", "Blue Lock"),
                media(2, "Ao no Hako", "Blue Box"),
            ],
        );

        let guess = matcher
            .find(&db, &client, Mode::Anime, "blue")
            .await
            .unwrap()
            .unwrap();
        assert_eq!(guess.series.anilist_id(), Some(1));
        assert!(!guess.picked);
        assert_eq!(guess.candidates.len(), 2);

        let picked = matcher
            .pick(&db, &client, Mode::Anime, "blue", &SeriesRef::anilist(2))
            .await
            .unwrap();
        assert!(picked.picked && picked.series.series_id.is_some());
        let again = matcher
            .find(&db, &client, Mode::Anime, "blue")
            .await
            .unwrap()
            .unwrap();
        assert_eq!(again.series.anilist_id(), Some(2));
        assert!(again.picked && again.linked);
        // Manga keeps its own words.
        matcher.anilist().remember_named(Mode::Manga, &key, vec![]);
        assert!(
            matcher
                .find(&db, &client, Mode::Manga, "blue")
                .await
                .unwrap()
                .is_none()
        );

        matcher.unpick(&db, Mode::Anime, "blue").await.unwrap();
        let after = matcher
            .find(&db, &client, Mode::Anime, "blue")
            .await
            .unwrap()
            .unwrap();
        assert_eq!(after.series.anilist_id(), Some(1));
    }

    #[tokio::test]
    async fn a_name_brings_all_that_has_it_and_a_release_still_asks_about_five() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let client = reqwest::Client::new();
        let matcher = SeriesMatcher::default();
        let mut found = vec![media(1, "Gintama", "Gintama")];
        found.extend((2..=8).map(|id| media(id, &format!("Gintama: Movie {id}"), "Gintama")));
        found[7].start_date = Some(PartialDate {
            year: Some(2026),
            ..Default::default()
        });
        matcher
            .anilist()
            .remember_named(Mode::Anime, "gintama", found);

        let all = matcher
            .find(&db, &client, Mode::Anime, "gintama 1080p")
            .await
            .unwrap()
            .unwrap();
        assert_eq!(all.series.anilist_id(), Some(1));
        assert_eq!((all.candidates.len(), all.named.len()), (5, 8));
        let last = all
            .named
            .iter()
            .find(|one| one.anilist_id() == Some(8))
            .unwrap();
        assert_eq!(last.year, Some(2026));
        assert_eq!(matcher.guesses(&db, Mode::Anime, "Gintama", None).len(), 5);

        // One that is not among the first five can be picked too, and the rest stay.
        let picked = matcher
            .pick(&db, &client, Mode::Anime, "gintama", &SeriesRef::anilist(8))
            .await
            .unwrap();
        assert_eq!(
            (picked.series.anilist_id(), picked.named.len()),
            (Some(8), 8)
        );
    }

    #[test]
    fn a_title_names_its_season() {
        assert_eq!(season_of("One-Punch Man Season 3"), Some(3));
        assert_eq!(season_of("Dr. Stone 2nd Season"), Some(2));
        assert_eq!(season_of("One Punch Man"), None);
    }

    #[tokio::test]
    async fn a_release_finds_the_entry_of_its_own_season() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let client = reqwest::Client::new();
        let matcher = SeriesMatcher::default();
        let release = "[SubsPlease] One-Punch Man S3 - 12 (480p) [ADF7399D].mkv";
        let (_, key) = title_of(release, Mode::Anime).unwrap();
        let first = media(1, "One Punch Man", "One-Punch Man");
        let third = media(3, "One Punch Man 3", "One-Punch Man Season 3");
        let of = async |id: Option<i64>| -> Option<i64> {
            sqlx::query_scalar(concat!(
                "SELECT ",
                anilist_id_sql!("s"),
                " FROM series s WHERE s.id = ?1"
            ))
            .bind(id?)
            .fetch_one(&db.reader)
            .await
            .unwrap()
        };
        let third_key = format!("{key} season 3");
        matcher
            .anilist()
            .remember(Mode::Anime, &third_key, vec![first.clone()]);
        let resolve = async |name: &str| matcher.resolve(&db, &client, Mode::Anime, name).await;
        assert_eq!(resolve(release).await.unwrap(), None);

        let both = vec![first, third];
        matcher
            .anilist()
            .remember(Mode::Anime, &third_key, both.clone());
        assert_eq!(of(resolve(release).await.unwrap()).await, Some(3));
        matcher
            .anilist()
            .remember(Mode::Anime, &key, both.into_iter().rev().collect());
        let plain = "[SubsPlease] One-Punch Man - 12 (480p).mkv";
        assert_eq!(of(resolve(plain).await.unwrap()).await, Some(1));
    }

    #[tokio::test]
    async fn a_pick_must_be_a_candidate() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let matcher = SeriesMatcher::default();
        matcher.anilist().remember_named(
            Mode::Anime,
            "frieren",
            vec![media(1, "Sousou no Frieren", "Frieren")],
        );
        let err = matcher
            .pick(
                &db,
                &reqwest::Client::new(),
                Mode::Anime,
                "frieren",
                &SeriesRef::anilist(99),
            )
            .await
            .unwrap_err();
        assert_eq!(err.code, "not_found");
    }

    #[tokio::test]
    async fn an_answer_keeps_the_ids_and_who_said_it() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let keep = async |mode, id, mal| {
            let one = Media {
                id_mal: mal,
                ..media(id, "Frieren", "Frieren")
            };
            db.write(Priority::User, move |conn| {
                Box::pin(async move { upsert_series(conn, mode, &one).await })
            })
            .await
            .unwrap()
        };
        let first = keep(Mode::Anime, 1, None).await;
        assert_eq!(keep(Mode::Anime, 1, Some(50)).await, first, "said later");
        // AniList has this ID once. MyAnimeList can have one for two of its entries: the first one keeps it.
        assert_eq!(keep(Mode::Manga, 1, Some(50)).await, first);
        let second = keep(Mode::Anime, 2, Some(50)).await;
        assert_ne!(second, first);

        type Row = (i64, String, String, String);
        let ids: Vec<Row> = sqlx::query_as(
            "SELECT series_id, provider, mode, external_id FROM series_external_ids ORDER BY 1, 2",
        )
        .fetch_all(&db.reader)
        .await
        .unwrap();
        let row = |id: i64, provider: &str, there: &str| -> Row {
            (id, provider.into(), "anime".into(), there.into())
        };
        assert_eq!(
            ids,
            [
                row(first, "anilist", "1"),
                row(first, "mal", "50"),
                row(second, "anilist", "2"),
            ]
        );
        let from: Vec<String> = sqlx::query_scalar("SELECT DISTINCT metadata_from FROM series")
            .fetch_all(&db.reader)
            .await
            .unwrap();
        assert_eq!(from, ["anilist"]);
    }

    #[test]
    fn a_card_names_its_series_as_the_contract_has_it() {
        let card = SeriesCard::from_media(&media(7, "Frieren", "Frieren"), None);
        let card = serde_json::to_value(card).unwrap();
        assert_eq!(
            card["seriesRef"],
            json!({ "provider": "anilist", "id": "7" })
        );
        assert!(card.get("anilistId").is_none());
    }
}
