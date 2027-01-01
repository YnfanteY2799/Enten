//! The people behind the series (F149, D-66; `docs/reference/library.md` §6.3): who is credited in a series, everyone
//! credited in the library, and one person's profile.
//!
//! Anime and manga never mix: the same human is one person in each. Credits are kept in `people` and `people_credits`,
//! the works of a profile that was opened in `app_state` under `people:<id>`, both for 30 days.

pub mod follow;
mod keep;
mod loved;
mod read;
#[cfg(test)]
mod tests;

use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

pub use self::follow::{PersonFollow, follows};
pub(crate) use self::keep::works_of;
use self::keep::{keep_credits, keep_profile, kept, without_credits};
pub use self::loved::{FavoriteKind, favorites, reorder, set_favorite};
pub use self::read::list;
use self::read::{by_ids, credits_in, profile};
use super::{SeriesCard, SeriesMatcher};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;
use crate::trackers::anilist::people::Profile;
use crate::trackers::ids::anilist_id_sql;

const FRESH_MS: i64 = 30 * 24 * 60 * 60 * 1000;
/// After AniList did not answer, the library's credits are left alone for this long.
const RETRY: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PersonKind {
    Studio,
    Staff,
    Author,
    Artist,
    Character,
    Va,
}

impl PersonKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Studio => "studio",
            Self::Staff => "staff",
            Self::Author => "author",
            Self::Artist => "artist",
            Self::Character => "character",
            Self::Va => "va",
        }
    }

    fn from_label(label: &str) -> Self {
        match label {
            "studio" => Self::Studio,
            "author" => Self::Author,
            "artist" => Self::Artist,
            "character" => Self::Character,
            "va" => Self::Va,
            _ => Self::Staff,
        }
    }

    fn profile(self) -> Profile {
        match self {
            Self::Studio => Profile::Studio,
            Self::Staff | Self::Author | Self::Artist => Profile::Staff,
            Self::Va => Profile::Voice,
            Self::Character => Profile::Character,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    pub id: i64,
    pub mode: Mode,
    pub kind: PersonKind,
    pub name: String,
    pub name_native: Option<String>,
    /// What they are credited with most, in AniList's words. Not for characters and voice actors.
    pub role: Option<String>,
    /// How many series of the library they are in.
    pub in_library: i64,
    /// A character's series in the library.
    pub series_title: Option<String>,
    /// The user has a heart for them.
    pub favorite: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SeriesCredit {
    pub person: Person,
    /// "Director", or `MAIN` / `SUPPORTING` for a character and their voice.
    pub role: String,
    /// Who a voice actor speaks for.
    pub character: Option<Person>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Work {
    /// More than one is written "Director, Script".
    pub role: String,
    pub character: Option<String>,
    pub series: SeriesCard,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Known {
    Fresh,
    /// AniList did not answer. What is shown is what was kept, and the credits of the library.
    Failed,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonDetail {
    pub person: Person,
    pub bio: Option<String>,
    pub anilist: Known,
    /// Newest first.
    pub works: Vec<Work>,
    /// Soonest first.
    pub upcoming: Vec<SeriesCard>,
    /// For a character, their voices. For a voice actor, also their characters.
    pub worked_with: Vec<Person>,
}

/// What keeps the same question from being asked twice at once.
#[derive(Default)]
pub struct Questions {
    credits: tokio::sync::Mutex<()>,
    profile: tokio::sync::Mutex<()>,
    /// Going through the library, for each mode.
    library: [tokio::sync::Mutex<()>; 2],
    failed: parking_lot::Mutex<Option<Instant>>,
}

fn not_found() -> IpcError {
    IpcError::new("not_found", "that person or series is not known")
}

fn is_fresh(at: Option<i64>) -> bool {
    at.is_some_and(|at| now_ms() - at < FRESH_MS)
}

impl SeriesMatcher {
    /// `series_credits`. Asks AniList the first time, and again after 30 days.
    pub async fn credits(
        &self,
        db: &Db,
        client: &reqwest::Client,
        series_id: i64,
        hide18: bool,
    ) -> Result<Vec<SeriesCredit>, IpcError> {
        let _one = self.people.credits.lock().await;
        let (mode, anilist_id, at, adult): (String, Option<i64>, Option<i64>, bool) = sqlx::query_as(
            concat!(
                "SELECT s.mode, ",
                anilist_id_sql!("s"),
                ", json_extract(s.metadata_json, '$.credits.at'), COALESCE(json_extract(s.metadata_json, '$.adult'), 0) \
             FROM series s WHERE s.id = ?1",
            ),
        )
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?
        .ok_or_else(not_found)?;
        if hide18 && adult {
            return Err(not_found());
        }
        let mode = Mode::from_label(&mode);
        // Only AniList knows people. While it is not the main tracker, what is known is all there is.
        let anilist = self.trackers.anilist(db.main());
        if let (Some(anilist), Some(anilist_id)) = (anilist, anilist_id.filter(|_| !is_fresh(at))) {
            let asked = vec![(series_id, anilist_id)];
            let answer = match anilist.credits(client, mode, &[anilist_id]).await {
                Ok(found) => keep_credits(db, Priority::User, mode, asked, found).await,
                Err(e) => Err(e),
            };
            // What was kept before is better than an error.
            if let Err(e) = answer
                && at.is_none()
            {
                return Err(e);
            }
        }
        credits_in(db, series_id, hide18).await
    }

    /// Asks AniList who made the series of the library that nobody opened yet, newest first. `each` hears which ones have
    /// their credits now. Does nothing while it is running, and rests for a minute after a failure.
    pub async fn fill_library(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        each: impl Fn(&[i64]),
    ) -> Result<(), IpcError> {
        let Some(anilist) = self.trackers.anilist(db.main()) else {
            return Ok(());
        };
        let Ok(_one) = self.people.library[usize::from(mode == Mode::Manga)].try_lock() else {
            return Ok(());
        };
        if (*self.people.failed.lock()).is_some_and(|at| at.elapsed() < RETRY) {
            return Ok(());
        }
        loop {
            let asked = without_credits(db, mode).await?;
            if asked.is_empty() {
                return Ok(());
            }
            let (series, ids): (Vec<i64>, Vec<i64>) = asked.iter().copied().unzip();
            let found = match anilist.credits(client, mode, &ids).await {
                Ok(found) => found,
                Err(e) => {
                    *self.people.failed.lock() = Some(Instant::now());
                    return Err(e);
                }
            };
            keep_credits(db, Priority::Background, mode, asked, found).await?;
            each(&series);
        }
    }

    /// `people_get`. When AniList cannot be reached it is what was kept, and the credits of the library.
    pub async fn person(
        &self,
        db: &Db,
        client: &reqwest::Client,
        id: i64,
        hide18: bool,
    ) -> Result<PersonDetail, IpcError> {
        let _one = self.people.profile.lock().await;
        let person = by_ids(db, hide18, &[id])
            .await?
            .remove(&id)
            .ok_or_else(not_found)?;
        let mut known = kept(db, id).await?;
        let mut anilist = Known::Fresh;
        if let Some(tracker) = self.trackers.anilist(db.main())
            && !is_fresh(known.as_ref().map(|known| known.at))
        {
            anilist = Known::Failed;
            let anilist_id: Option<i64> =
                sqlx::query_scalar("SELECT anilist_id FROM people WHERE id = ?1")
                    .bind(id)
                    .fetch_one(&db.reader)
                    .await?;
            if let Some(anilist_id) = anilist_id {
                let of = person.kind.profile();
                match tracker.profile(client, person.mode, of, anilist_id).await {
                    Ok(Some(found)) => {
                        keep_profile(db, id, found).await?;
                        known = kept(db, id).await?;
                        anilist = Known::Fresh;
                    }
                    Ok(None) => {}
                    Err(e) => {
                        tracing::warn!(error = %e.message, "asking AniList about a person failed");
                    }
                }
            }
        }
        let works = known.map(|known| known.works).unwrap_or_default();
        profile(db, id, works, anilist, hide18).await
    }
}
