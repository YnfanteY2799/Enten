//! For you (F57): one pick for tonight and a few shelves, each card with the reason it was picked. Contract:
//! `docs/reference/trackers-rules.md` §15.
//!
//! Worked out here, from what the user finished, scored and dropped. [`gather`] reads it, [`points`] says what speaks for a
//! series, [`arrange`] makes the shelves. Each thing that speaks for one has points of its own, and the one with the most is
//! the reason that is shown.

mod arrange;
pub mod commands;
mod dismissed;
mod gather;
mod points;
#[cfg(test)]
mod tests;
mod tonight;

use serde::{Deserialize, Serialize};

pub use self::dismissed::{clear as clear_dismissed, set as set_dismissed};
use crate::db::Db;
use crate::error::IpcError;
use crate::series::{SeriesCard, covers};
use crate::settings::{Mode, Settings};
use crate::trackers::SeriesRef;

/// With fewer finished series nothing can be said of somebody's taste.
pub const NEEDED: usize = 5;

/// What For you goes by.
#[derive(Debug, Clone, Copy)]
pub struct Wishes {
    /// `recommendations.enabled`.
    pub on: bool,
    /// `recommendations.useScores`.
    pub scores: bool,
    /// `security.hide18`.
    pub hide18: bool,
}

impl Wishes {
    pub fn of(settings: &Settings) -> Self {
        let says = |key: &str| settings.recommendations.get(key).and_then(|v| v.as_bool());
        Self {
            on: says("enabled").unwrap_or(true),
            scores: says("useScores").unwrap_or(true),
            hide18: settings.hide18(),
        }
    }
}

/// What speaks for a series.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum Reason {
    /// It goes on with one the user finished.
    After {
        title: String,
    },
    /// People on AniList who liked `title` say so.
    Liked {
        title: String,
        votes: i64,
    },
    /// Of the same genres as `title`.
    Shares {
        title: String,
        genres: Vec<String>,
    },
    /// `share`: how much of the user's time goes to the genre, in percent.
    Genre {
        genre: String,
        share: u32,
    },
    /// `seen`: how many of theirs the user finished. `followed`: the user follows them, or has a heart for them.
    Maker {
        name: String,
        studio: bool,
        seen: u32,
        followed: bool,
    },
    /// So many of its episodes or chapters are on this computer.
    Here {
        count: u32,
    },
    /// Its place in the plan.
    Planned {
        place: u32,
    },
    /// Something of it came out at a source in the last week.
    Week,
    Length {
        count: i64,
    },
    /// What the user gave it.
    Score {
        score: f64,
    },
    Loved,
    Finished {
        at: i64,
    },
    /// What goes on with it comes then. Unix milliseconds.
    Coming {
        at: i64,
    },
}

/// The first episode or chapter, when it is here.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Start {
    pub file_id: i64,
    pub kind: String,
    pub number: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Pick {
    pub series: SeriesCard,
    /// Where it is on the shelf, when it is there.
    pub status: Option<String>,
    /// What it was ranked by.
    pub reason: Reason,
    /// What else speaks for it, the strongest first. Only tonight's pick has them.
    pub more: Vec<Reason>,
    pub start: Option<Start>,
}

/// *Because you finished X*.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Because {
    pub series: SeriesCard,
    pub picks: Vec<Pick>,
}

/// Groups of genres, and not a model.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Mood {
    Quiet,
    Tense,
    Light,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MoodShelf {
    pub mood: Mood,
    pub picks: Vec<Pick>,
}

/// A studio, or who writes or draws.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Maker {
    /// Their page. `None` for one that only a name is known of.
    pub person_id: Option<i64>,
    pub name: String,
    pub studio: bool,
    pub seen: u32,
    pub followed: bool,
    pub next: Pick,
}

/// `ForYou` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ForYou {
    /// `recommendations.enabled`. Off: there is nothing but `finished` and `dismissed`.
    pub on: bool,
    /// How many the user finished in this mode. With fewer than `needed` there is only `plan`.
    pub finished: usize,
    pub needed: usize,
    pub tonight: Option<Pick>,
    pub because: Vec<Because>,
    pub moods: Vec<MoodShelf>,
    pub makers: Vec<Maker>,
    pub again: Vec<Pick>,
    pub plan: Vec<Pick>,
    /// How many the user said are not for them.
    pub dismissed: i64,
    pub weights: points::Weights,
}

impl ForYou {
    fn cards_mut(&mut self) -> impl Iterator<Item = &mut SeriesCard> {
        let because = self.because.iter_mut().flat_map(|one| {
            std::iter::once(&mut one.series)
                .chain(one.picks.iter_mut().map(|pick| &mut pick.series))
        });
        let picks = self
            .tonight
            .iter_mut()
            .chain(self.moods.iter_mut().flat_map(|one| &mut one.picks))
            .chain(self.makers.iter_mut().map(|one| &mut one.next))
            .chain(&mut self.again)
            .chain(&mut self.plan)
            .map(|pick| &mut pick.series);
        because.chain(picks)
    }
}

/// A series as the page names it, also one that has no row here.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Named {
    pub series_ref: Option<SeriesRef>,
    pub series_id: Option<i64>,
}

/// One word for a series: what a tracker calls it, else its row.
fn name_of(card: &SeriesCard) -> Option<String> {
    match (&card.series_ref, card.series_id) {
        (Some(one), _) => Some(word_of(one)),
        (None, Some(id)) => Some(format!("{}:{id}", dismissed::LOCAL)),
        (None, None) => None,
    }
}

fn word_of(one: &SeriesRef) -> String {
    format!("{}:{}", one.provider.as_str(), one.id)
}

/// `foryou_get`, and the series that AniList is to be asked about, the best liked first.
pub async fn get(
    db: &Db,
    mode: Mode,
    wishes: Wishes,
    now: i64,
) -> Result<(ForYou, Vec<i64>), IpcError> {
    let facts = gather::read(db, mode, wishes, now).await?;
    let wanted = facts.seeds();
    let day = arrange::day_of(now);
    let kept = tonight::read(db, mode, day).await?;
    let mut page = arrange::arrange(&facts, now, kept.as_deref());
    if let Some(name) = page.tonight.as_ref().and_then(|pick| name_of(&pick.series))
        && kept.as_ref() != Some(&name)
    {
        tonight::keep(db, mode, day, name).await?;
    }
    covers::dress(db, mode, page.cards_mut()).await?;
    let asks = wishes.on && page.finished >= NEEDED;
    Ok((page, if asks { wanted } else { Vec::new() }))
}
