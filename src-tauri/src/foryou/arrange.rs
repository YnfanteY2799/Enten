//! The pick for tonight and the shelves, out of what [`super::gather`] read.

use std::cmp::Reverse;
use std::collections::HashSet;

use chrono::{Datelike, Local, TimeZone};

use super::gather::{Candidate, Facts, Hand, Shelved};
use super::points::{Case, Taste, WEIGHTS, case, shared, standing};
use super::{Because, ForYou, Maker, Mood, MoodShelf, NEEDED, Pick, Reason, name_of, word_of};

const SHELF: usize = 8;
/// *Because you finished* this many.
const SEEDS: usize = 2;
/// One card alone is no shelf.
const FEWEST: usize = 2;
const MAKERS: usize = 4;
const AGAIN: usize = 4;
const PLAN: usize = 5;
/// Tonight's pick is another one each day, of this many that are nearly as good as the best.
const TURNS: usize = 5;
const NEARLY: f64 = 0.75;
/// What stands beside the reason in the hero.
const MORE: usize = 4;
const DAY: i64 = 24 * 60 * 60 * 1000;
/// So soon after the end nobody begins again.
const TOO_SOON: i64 = 30 * DAY;
const LONG_AGO: i64 = 180 * DAY;

/// A candidate with what speaks for it.
struct Ranked<'a> {
    one: &'a Candidate,
    case: Case,
}

/// The number of the day it is where the user is.
pub fn day_of(now: i64) -> i32 {
    let here = Local.timestamp_millis_opt(now).single();
    here.map_or(0, |here| here.num_days_from_ce())
}

/// `kept`: what tonight's pick is already, by [`super::name_of`].
pub fn arrange(facts: &Facts, now: i64, kept: Option<&str>) -> ForYou {
    let finished = facts.finished();
    let mut page = ForYou {
        on: facts.wishes.on,
        finished: finished.len(),
        needed: NEEDED,
        tonight: None,
        because: Vec::new(),
        moods: Vec::new(),
        makers: Vec::new(),
        again: Vec::new(),
        plan: Vec::new(),
        dismissed: facts.dismissed,
        weights: WEIGHTS,
    };
    if !page.on {
        return page;
    }
    page.plan = plan(facts);
    if page.finished < NEEDED {
        return page;
    }

    let taste = Taste::of(facts);
    let mut ranked: Vec<Ranked<'_>> = facts
        .candidates
        .iter()
        .map(|one| Ranked {
            one,
            case: case(facts, &taste, one),
        })
        .filter(|one| one.case.reason().is_some() && one.case.total > 0.0)
        .collect();
    // They came by title, and the order of equals stays.
    ranked.sort_by(|a, b| b.case.total.total_cmp(&a.case.total));

    let first = tonight(facts, &ranked, now, kept);
    if let Some(at) = first {
        let chosen = ranked.remove(at);
        page.tonight = Some(whole(facts, &chosen));
    }
    page.because = because(facts, &finished, &ranked);
    page.again = again(facts, &finished, now);
    page.moods = moods(facts, &ranked, &page.again);
    page.makers = makers(facts, &ranked);
    page
}

fn pick(facts: &Facts, one: &Candidate, reason: Reason) -> Pick {
    let own = one.shelved.map(|at| &facts.shelf[at]);
    Pick {
        series: one.card.clone(),
        status: own.map(|own| own.status.clone()),
        reason,
        more: Vec::new(),
        start: own.and_then(|own| own.start.clone()),
    }
}

/// By its strongest reason.
fn plain(facts: &Facts, one: &Ranked<'_>) -> Option<Pick> {
    Some(pick(facts, one.one, one.case.reason()?.clone()))
}

/// By any of its names: it can have joined the library since, or another tracker became the main one.
fn is_named(facts: &Facts, one: &Candidate, name: &str) -> bool {
    let refs = one.shelved.map_or(&[][..], |at| &facts.shelf[at].refs);
    refs.iter().any(|one| word_of(one) == name) || name_of(&one.card).is_some_and(|own| own == name)
}

fn tonight(facts: &Facts, ranked: &[Ranked<'_>], now: i64, kept: Option<&str>) -> Option<usize> {
    let same = kept.and_then(|name| ranked.iter().position(|one| is_named(facts, one.one, name)));
    if same.is_some() {
        return same;
    }
    let best = ranked.first()?.case.total;
    let near = ranked
        .iter()
        .take(TURNS)
        .take_while(|one| one.case.total >= best * NEARLY)
        .count();
    Some(usize::try_from(day_of(now)).unwrap_or(0) % near)
}

/// With what else speaks for it.
fn whole(facts: &Facts, chosen: &Ranked<'_>) -> Pick {
    let mut parts = chosen.case.parts.iter().map(|(_, reason)| reason.clone());
    let reason = parts.next().unwrap_or(Reason::Week);
    let mut more: Vec<Reason> = Vec::new();
    if let Reason::Liked { title, .. } | Reason::After { title } = &reason
        && let Some(seed) = facts.shelf.iter().find(|one| one.card.title == *title)
    {
        let mut genres = shared(&chosen.one.card.genres, &seed.card.genres);
        genres.truncate(2);
        if !genres.is_empty() {
            let title = title.clone();
            more.push(Reason::Shares { title, genres });
        }
    }
    more.extend(parts);
    more.truncate(MORE - 1);
    let card = &chosen.one.card;
    more.extend(
        card.episodes
            .or(card.chapters)
            .map(|count| Reason::Length { count }),
    );
    Pick {
        more,
        ..pick(facts, chosen.one, reason)
    }
}

fn because(facts: &Facts, finished: &[usize], ranked: &[Ranked<'_>]) -> Vec<Because> {
    let mut out: Vec<Because> = Vec::new();
    let mut used: HashSet<usize> = HashSet::new();
    for &at in finished {
        if out.len() == SEEDS {
            break;
        }
        let seed = &facts.shelf[at];
        let mut near: Vec<(usize, f64, Reason)> = ranked
            .iter()
            .enumerate()
            .filter(|(place, _)| !used.contains(place))
            .filter_map(|(place, one)| {
                let (points, reason) = beside(seed, at, one.one)?;
                Some((place, points, reason))
            })
            .collect();
        near.sort_by(|(_, a, _), (_, b, _)| b.total_cmp(a));
        near.truncate(SHELF);
        if near.len() < FEWEST {
            continue;
        }
        used.extend(near.iter().map(|(place, ..)| *place));
        out.push(Because {
            series: seed.card.clone(),
            picks: near
                .into_iter()
                .map(|(place, _, reason)| pick(facts, ranked[place].one, reason))
                .collect(),
        });
    }
    out
}

/// What ties one to a series, and how much.
fn beside(seed: &Shelved, at: usize, one: &Candidate) -> Option<(f64, Reason)> {
    let title = || seed.card.title.clone();
    let mut parts: Vec<(f64, Reason)> = Vec::new();
    if one.after == Some(at) {
        parts.push((WEIGHTS.after, Reason::After { title: title() }));
    }
    if let Some(&(_, votes)) = one.tips.iter().find(|(from, _)| *from == at) {
        let points = WEIGHTS.liked * standing(votes, seed);
        let title = title();
        parts.push((points, Reason::Liked { title, votes }));
    }
    let genres = shared(&one.card.genres, &seed.card.genres);
    // One genre alone is in half of everything.
    if genres.len() > 1 {
        let most = one.card.genres.len().max(seed.card.genres.len()) as f64;
        let points = WEIGHTS.genres * genres.len() as f64 / most;
        let title = title();
        parts.push((points, Reason::Shares { title, genres }));
    }
    let mut case = Case::of(parts, 0.0);
    (!case.parts.is_empty()).then(|| case.parts.swap_remove(0))
}

impl Mood {
    const ALL: [Self; 3] = [Self::Quiet, Self::Tense, Self::Light];

    /// One of the first has to be there, and none of the others.
    fn genres(self) -> (&'static [&'static str], &'static [&'static str]) {
        match self {
            Self::Quiet => (
                &["Slice of Life", "Romance", "Music", "Drama"],
                &["Action", "Horror", "Thriller", "Mecha", "Psychological"],
            ),
            Self::Tense => (
                &["Thriller", "Horror", "Psychological", "Mystery", "Action"],
                &["Slice of Life", "Comedy"],
            ),
            Self::Light => (
                &["Comedy"],
                &["Horror", "Thriller", "Psychological", "Drama"],
            ),
        }
    }

    fn fits(self, genres: &[String]) -> bool {
        let (one_of, none_of) = self.genres();
        let has = |names: &[&str]| genres.iter().any(|genre| names.contains(&genre.as_str()));
        has(one_of) && !has(none_of)
    }
}

/// What was not begun first, and then what is worth another time.
fn moods(facts: &Facts, ranked: &[Ranked<'_>], again: &[Pick]) -> Vec<MoodShelf> {
    Mood::ALL
        .into_iter()
        .map(|mood| {
            let new = ranked
                .iter()
                .filter(|one| mood.fits(&one.one.card.genres))
                .filter_map(|one| plain(facts, one));
            let old = again
                .iter()
                .filter(|one| mood.fits(&one.series.genres))
                .cloned();
            MoodShelf {
                mood,
                picks: new.chain(old).take(SHELF).collect(),
            }
        })
        .filter(|shelf| !shelf.picks.is_empty())
        .collect()
}

/// Who the user follows, and who they keep coming back to. Without something to go on with there is nothing to say.
fn makers(facts: &Facts, ranked: &[Ranked<'_>]) -> Vec<Maker> {
    let mut order: Vec<(usize, &Hand)> = facts
        .hands
        .iter()
        .enumerate()
        .filter(|(_, hand)| hand.followed || hand.seen > 1)
        .collect();
    order.sort_by_key(|(_, hand)| {
        (
            Reverse(hand.seen + if hand.followed { 2 } else { 0 }),
            hand.name.clone(),
        )
    });
    let mut used: HashSet<usize> = HashSet::new();
    let mut out = Vec::new();
    for (at, hand) in order {
        if out.len() == MAKERS {
            break;
        }
        let next = ranked
            .iter()
            .enumerate()
            .find(|(place, one)| one.one.hands.contains(&at) && !used.contains(place));
        let Some((place, one)) = next else {
            continue;
        };
        used.insert(place);
        let reason = Reason::Maker {
            name: hand.name.clone(),
            studio: hand.studio,
            seen: hand.seen,
            followed: hand.followed,
        };
        out.push(Maker {
            person_id: hand.person_id,
            name: hand.name.clone(),
            studio: hand.studio,
            seen: hand.seen,
            followed: hand.followed,
            next: pick(facts, one.one, reason),
        });
    }
    out
}

/// *Worth a rewatch*.
fn again(facts: &Facts, finished: &[usize], now: i64) -> Vec<Pick> {
    let mut all: Vec<(Case, &Shelved)> = finished
        .iter()
        .filter(|at| !facts.left.contains(at))
        .map(|&at| (at, &facts.shelf[at]))
        .filter(|(_, one)| one.status == "completed")
        .filter_map(|(at, one)| {
            let since = one.completed_at.map(|then| now - then);
            let mut parts = Vec::new();
            if let Some(&then) = facts.coming.get(&at) {
                parts.push((3.0, Reason::Coming { at: then }));
            }
            if since.is_none_or(|since| since > TOO_SOON) {
                if let Some(score) = one
                    .score
                    .filter(|&score| facts.wishes.scores && score >= 8.0)
                {
                    parts.push((score / 5.0, Reason::Score { score }));
                }
                if one.loved {
                    parts.push((1.9, Reason::Loved));
                }
                if let (Some(since), Some(at)) =
                    (since.filter(|&since| since > LONG_AGO), one.completed_at)
                {
                    let years = since as f64 / (365 * DAY) as f64;
                    parts.push((years.min(1.5), Reason::Finished { at }));
                }
            }
            // What the user gave a bad score does not become good with time.
            let bad = facts.wishes.scores && one.score.is_some_and(|score| score < 7.0);
            (!parts.is_empty() && !bad).then(|| (Case::of(parts, 0.0), one))
        })
        .collect();
    all.sort_by(|(a, _), (b, _)| b.total.total_cmp(&a.total));
    all.into_iter()
        .take(AGAIN)
        .filter_map(|(case, one)| {
            Some(Pick {
                series: one.card.clone(),
                status: Some(one.status.clone()),
                reason: case.reason()?.clone(),
                more: Vec::new(),
                start: one.start.clone(),
            })
        })
        .collect()
}

/// The first ones of the plan, in its order.
fn plan(facts: &Facts) -> Vec<Pick> {
    let mut all: Vec<(usize, &Shelved)> = facts
        .shelf
        .iter()
        .enumerate()
        .filter(|(_, one)| one.status == "planning")
        .collect();
    all.sort_by_key(|(_, one)| (one.plan, one.id));
    all.into_iter()
        .zip(1_u32..)
        .filter(|((at, _), _)| !facts.left.contains(at))
        .take(PLAN)
        .map(|((_, one), place)| Pick {
            series: one.card.clone(),
            status: Some(one.status.clone()),
            reason: Reason::Planned { place },
            more: Vec::new(),
            start: one.start.clone(),
        })
        .collect()
}
