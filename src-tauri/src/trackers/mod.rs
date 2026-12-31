//! Who tells Enten about series, and what each of them calls one. Contract: `docs/reference/trackers-rules.md`.
//!
//! [`MetadataProvider`] is what all of them can be asked, and [`Trackers::of`] gives the one that is asked: the main one, and
//! never another. [`ids`] keeps the IDs of all of them, [`map`] the list that leads from one to another.

pub mod anilist;
mod answers;
pub mod ids;
pub mod kitsu;
mod line;
pub mod local;
pub mod mal;
pub mod map;
pub mod media;
pub mod service;

use std::future::Future;
use std::pin::Pin;

use serde::{Deserialize, Serialize};

use self::anilist::AniList;
pub use self::answers::{Answers, PER_PAGE, name_key};
use self::kitsu::Kitsu;
#[cfg(test)]
pub(crate) use self::line::Script;
use self::local::Local;
use self::mal::Mal;
use self::media::{Media, MediaDetail, MediaFacts, Season};
use crate::error::IpcError;
use crate::series::Form;
use crate::settings::Mode;

/// A tracker that has IDs. *Local* has none, so it is not here.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    #[default]
    Anilist,
    Mal,
    Kitsu,
}

impl Provider {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Anilist => "anilist",
            Self::Mal => "mal",
            Self::Kitsu => "kitsu",
        }
    }

    pub fn from_label(label: &str) -> Option<Self> {
        [Self::Anilist, Self::Mal, Self::Kitsu]
            .into_iter()
            .find(|one| one.as_str() == label)
    }

    /// For what is written in the log.
    pub fn name(self) -> &'static str {
        match self {
            Self::Anilist => "AniList",
            Self::Mal => "MyAnimeList",
            Self::Kitsu => "Kitsu",
        }
    }
}

/// `Provider` in `ipc.md`: who tells Enten about series. With `Local` nobody outside does.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Main {
    #[default]
    Anilist,
    Mal,
    Kitsu,
    Local,
}

impl Main {
    pub const ALL: [Self; 4] = [Self::Anilist, Self::Mal, Self::Kitsu, Self::Local];

    pub fn as_str(self) -> &'static str {
        self.provider().map_or("local", Provider::as_str)
    }

    /// `None` for Local, which has no IDs.
    pub fn provider(self) -> Option<Provider> {
        match self {
            Self::Anilist => Some(Provider::Anilist),
            Self::Mal => Some(Provider::Mal),
            Self::Kitsu => Some(Provider::Kitsu),
            Self::Local => None,
        }
    }

    /// Whether a picture may be asked for: only one of the main tracker's own.
    pub fn may_fetch(self, picture: &str) -> bool {
        let from: &[&str] = match self {
            Self::Anilist => &[anilist::anilist_pictures!()],
            Self::Mal => &mal::PICTURES,
            Self::Kitsu => &[kitsu::PICTURES],
            Self::Local => &[],
        };
        from.iter().any(|from| picture.starts_with(from))
    }

    /// The address of a picture as a page may have it: none of a tracker that is not asked.
    pub fn shown(self, picture: Option<String>) -> Option<String> {
        picture.filter(|url| !url.starts_with("https://") || self.may_fetch(url))
    }
}

/// Whether `series.$column` is the address of a picture at one of the trackers.
macro_rules! picture_sql {
    ($column:literal) => {
        concat!(
            "(s.",
            $column,
            " LIKE '",
            $crate::trackers::anilist::anilist_pictures!(),
            "%' OR s.",
            $column,
            " LIKE 'https://media.kitsu.app/%' OR s.",
            $column,
            " LIKE 'https://cdn.myanimelist.net/%' OR s.",
            $column,
            " LIKE 'https://api-cdn.myanimelist.net/%')"
        )
    };
}
pub(crate) use picture_sql;

/// [`picture_sql`], for an address.
pub(crate) fn is_picture(url: &str) -> bool {
    Main::ALL.into_iter().any(|main| main.may_fetch(url))
}

/// `SeriesRef` in `ipc.md`: a series by the ID a tracker has for it. For MyAnimeList and Kitsu it only counts with a mode.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct SeriesRef {
    pub provider: Provider,
    pub id: String,
}

impl SeriesRef {
    pub fn new(provider: Provider, id: i64) -> Self {
        Self {
            provider,
            id: id.to_string(),
        }
    }

    pub fn anilist(id: i64) -> Self {
        Self::new(Provider::Anilist, id)
    }

    /// AniList's ID. `None` when it is one of another tracker.
    pub fn anilist_id(&self) -> Option<i64> {
        (self.provider == Provider::Anilist)
            .then(|| self.id.parse().ok())
            .flatten()
    }

    /// What has to be asked of a tracker that Enten does not talk to yet.
    pub fn unavailable(&self) -> IpcError {
        IpcError::new(
            "tracker_unavailable",
            format!("{} cannot be asked", self.provider.as_str()),
        )
    }
}

/// An answer on its way.
pub type Told<'a, T> = Pin<Box<dyn Future<Output = Result<T, IpcError>> + Send + 'a>>;

/// What Enten asks a tracker. A new one implements this, and gets a name in [`Provider`] and [`Main`].
///
/// It takes the HTTP client of the sources on every call, so the F100 proxy applies here too.
pub trait MetadataProvider: Send + Sync {
    /// What it said today.
    fn answers(&self) -> &Answers;

    /// Its search, best match first: at most `many`, without 18+, and for [`Form::Novel`] the novels with that name too.
    fn look<'a>(
        &'a self,
        client: &'a reqwest::Client,
        form: Form,
        title: &'a str,
        many: usize,
    ) -> Told<'a, Vec<Media>>;

    /// Entries by its own IDs. The ones it does not have are left out.
    fn by_ids<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<Media>>;

    /// Its entries for the IDs of MyAnimeList.
    fn by_mal_ids<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<Media>>;

    /// Its own ID for what another tracker calls `other`, when it says so itself.
    fn id_for<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        other: &'a SeriesRef,
    ) -> Told<'a, Option<i64>>;

    /// Everything the Series page shows of one entry.
    fn detail<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        id: i64,
    ) -> Told<'a, Option<MediaDetail>>;

    /// What the Library filters by, of up to fifty entries.
    fn facts<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        ids: &'a [i64],
    ) -> Told<'a, Vec<MediaFacts>>;

    /// The most popular series of each genre, in the order given. The names are AniList's.
    fn by_genre<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        genres: &'a [&'a str],
    ) -> Told<'a, Vec<(String, Vec<Media>)>>;

    /// What starts in a season, the most awaited first. Empty where it has no seasons.
    fn season<'a>(
        &'a self,
        client: &'a reqwest::Client,
        mode: Mode,
        season: Season,
        year: i32,
    ) -> Told<'a, Vec<Media>>;
}

/// Everything with a name on Search. AniList gives fifty at most, and "gintama" has 27.
const PER_NAME: usize = 50;

impl dyn MetadataProvider + '_ {
    /// Searches for `title`, best match first. `key` is the cache key: the normalized title, as [`Form::key`] has it.
    pub async fn search(
        &self,
        client: &reqwest::Client,
        form: Form,
        key: &str,
        title: &str,
    ) -> Result<Vec<Media>, IpcError> {
        let mode = form.mode();
        if let Some(hit) = self.answers().cached(mode, key) {
            return Ok(hit);
        }
        let media = self.look(client, form, title, PER_PAGE).await?;
        self.answers().remember(mode, key, media.clone());
        Ok(media)
    }

    /// Everything it has with a name, best match first: the seasons, the films and the specials too. When it does not
    /// answer, what [`Self::search`] was told today will do.
    pub async fn named(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        key: &str,
        title: &str,
    ) -> Result<Vec<Media>, IpcError> {
        if let Some(hit) = self.answers().cached(mode, &name_key(key)) {
            return Ok(hit);
        }
        match self.look(client, mode.into(), title, PER_NAME).await {
            Ok(media) => {
                self.answers().remember_named(mode, key, media.clone());
                Ok(media)
            }
            Err(e) => self.answers().cached(mode, key).ok_or(e),
        }
    }

    /// [`Self::season`], cached like a title.
    pub async fn season_of(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        season: Season,
        year: i32,
    ) -> Result<Vec<Media>, IpcError> {
        let key = format!("\u{0}season:{}:{year}", season.as_str());
        if let Some(hit) = self.answers().cached(mode, &key) {
            return Ok(hit);
        }
        let media = self.season(client, mode, season, year).await?;
        self.answers().remember(mode, &key, media.clone());
        Ok(media)
    }

    /// [`Self::by_genre`], each genre cached on its own.
    pub async fn genres(
        &self,
        client: &reqwest::Client,
        mode: Mode,
        genres: &[&str],
    ) -> Result<Vec<(String, Vec<Media>)>, IpcError> {
        let key = |genre: &str| format!("\u{0}genre:{genre}");
        let cached: Option<Vec<_>> = genres
            .iter()
            .map(|genre| {
                let hit = self.answers().cached(mode, &key(genre))?;
                Some(((*genre).to_string(), hit))
            })
            .collect();
        if let Some(hit) = cached {
            return Ok(hit);
        }
        let shelves = self.by_genre(client, mode, genres).await?;
        for (genre, media) in &shelves {
            self.answers().remember(mode, &key(genre), media.clone());
        }
        Ok(shelves)
    }
}

/// Every tracker Enten can ask.
#[derive(Default)]
pub struct Trackers {
    anilist: AniList,
    pub mal: Mal,
    pub kitsu: Kitsu,
    local: Local,
}

impl Trackers {
    pub fn of(&self, main: Main) -> &dyn MetadataProvider {
        match main {
            Main::Anilist => &self.anilist,
            Main::Mal => &self.mal,
            Main::Kitsu => &self.kitsu,
            Main::Local => &self.local,
        }
    }

    /// For what only AniList has: people, relations and recommendations. `None` while another one is the main tracker.
    pub fn anilist(&self, main: Main) -> Option<&AniList> {
        (main == Main::Anilist).then_some(&self.anilist)
    }

    pub fn rests(&self, provider: Provider) -> bool {
        match provider {
            Provider::Anilist => self.anilist.line().rests(),
            Provider::Mal => self.mal.line().rests(),
            Provider::Kitsu => self.kitsu.line().rests(),
        }
    }

    #[cfg(test)]
    pub(crate) fn script(&self, provider: Provider) -> &Script {
        match provider {
            Provider::Anilist => &self.anilist.line().script,
            Provider::Mal => &self.mal.line().script,
            Provider::Kitsu => &self.kitsu.line().script,
        }
    }

    /// Every question to a tracker so far.
    #[cfg(test)]
    pub(crate) fn asked(&self) -> Vec<String> {
        let lines = [self.anilist.line(), self.mal.line(), self.kitsu.line()];
        lines.iter().flat_map(|line| line.script.asked()).collect()
    }
}

/// True when an error says that a tracker did not answer, and asking again later may work.
pub fn did_not_answer(error: &IpcError) -> bool {
    ["anilist_", "mal_", "kitsu_"]
        .iter()
        .any(|of| error.code.starts_with(of))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pictures_come_from_the_main_tracker_only() {
        let anilist = "https://s4.anilist.co/file/a.jpg".to_string();
        let own = "http://enten-cover.localhost/1/cover".to_string();
        assert!(Main::Anilist.may_fetch(&anilist));
        for main in [Main::Mal, Main::Kitsu, Main::Local] {
            assert_eq!(main.shown(Some(anilist.clone())), None, "{main:?}");
            assert_eq!(main.shown(Some(own.clone())), Some(own.clone()));
        }
        assert!(!Main::Kitsu.may_fetch("https://media.kitsu.app.example/a.jpg"));
    }

    #[test]
    fn a_ref_reads_and_writes_as_the_contract_has_it() {
        let one: SeriesRef = serde_json::from_str(r#"{"provider":"mal","id":"5"}"#).unwrap();
        assert_eq!(one, SeriesRef::new(Provider::Mal, 5));
        assert_eq!(one.anilist_id(), None);
        assert_eq!(SeriesRef::anilist(7).anilist_id(), Some(7));
        assert_eq!(
            serde_json::to_string(&SeriesRef::anilist(7)).unwrap(),
            r#"{"provider":"anilist","id":"7"}"#
        );
        assert!(serde_json::from_str::<SeriesRef>(r#"{"provider":"local","id":"5"}"#).is_err());
    }
}
