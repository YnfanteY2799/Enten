//! What speaks for a series, and how much: a small blend, not a model.

use std::collections::HashMap;

use serde::Serialize;

use super::Reason;
use super::gather::{Candidate, Facts, Shelved};

/// The most each of them can give. The page shows them on demand.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Weights {
    pub after: f64,
    pub liked: f64,
    pub genres: f64,
    pub maker: f64,
    pub here: f64,
    pub planned: f64,
    pub week: f64,
}

pub const WEIGHTS: Weights = Weights {
    after: 5.0,
    liked: 4.0,
    genres: 3.0,
    maker: 2.5,
    here: 1.5,
    planned: 1.0,
    week: 0.5,
};

/// A genre below this share of the time says little in a sentence.
const SHARE_SAID: u32 = 10;

/// What the user likes, from what they finished, began, scored and dropped.
pub struct Taste {
    /// -1 to 1.
    genres: HashMap<String, f64>,
    /// Percent of the time.
    shares: HashMap<String, u32>,
}

/// How much a series of the library says for its genres. Below 0: against them.
fn says(facts: &Facts, one: &Shelved) -> f64 {
    if one.status == "dropped" {
        return -1.0;
    }
    let heart = if one.loved { 0.5 } else { 0.0 };
    let base = match one.score.filter(|_| facts.wishes.scores) {
        // A six is neither.
        Some(score) => (score - 6.0) / 3.0,
        None if one.finished() => 0.7,
        None if one.begun() => 0.3,
        None => return heart,
    };
    base + heart
}

impl Taste {
    pub fn of(facts: &Facts) -> Self {
        let mut genres: HashMap<String, f64> = HashMap::new();
        let mut minutes: HashMap<String, f64> = HashMap::new();
        let mut all = 0.0;
        for one in &facts.shelf {
            let says = says(facts, one);
            all += one.minutes;
            for genre in &one.card.genres {
                *genres.entry(genre.clone()).or_default() += says;
                *minutes.entry(genre.clone()).or_default() += one.minutes;
            }
        }
        let most = genres
            .values()
            .fold(1.0_f64, |most, one| most.max(one.abs()));
        for one in genres.values_mut() {
            *one /= most;
        }
        let share = |minutes: f64| (minutes * 100.0 / all).round() as u32;
        let shares = minutes
            .into_iter()
            .filter(|_| all > 0.0)
            .map(|(genre, minutes)| (genre, share(minutes)))
            .collect();
        Self { genres, shares }
    }

    fn genre(&self, name: &str) -> f64 {
        self.genres.get(name).copied().unwrap_or(0.0)
    }
}

/// What speaks for one series, the strongest first, and the sum.
#[derive(Debug, Clone)]
pub struct Case {
    pub total: f64,
    pub parts: Vec<(f64, Reason)>,
}

impl Case {
    pub fn of(mut parts: Vec<(f64, Reason)>, against: f64) -> Self {
        parts.sort_by(|(a, _), (b, _)| b.total_cmp(a));
        Self {
            total: parts.iter().map(|(points, _)| points).sum::<f64>() - against,
            parts,
        }
    }

    pub fn reason(&self) -> Option<&Reason> {
        self.parts.first().map(|(_, reason)| reason)
    }
}

/// The genres two series have in common, in the order of the first.
pub fn shared(one: &[String], two: &[String]) -> Vec<String> {
    one.iter()
        .filter(|genre| two.contains(genre))
        .cloned()
        .collect()
}

/// How much of `votes` a tip has of the best one beside the same series. Votes fall off fast, so the root of it.
pub fn standing(votes: i64, seed: &Shelved) -> f64 {
    let most = seed
        .tips
        .iter()
        .map(|tip| tip.votes)
        .max()
        .unwrap_or(votes)
        .max(1);
    (votes as f64 / most as f64).clamp(0.0, 1.0).sqrt()
}

pub fn case(facts: &Facts, taste: &Taste, one: &Candidate) -> Case {
    let mut parts: Vec<(f64, Reason)> = Vec::new();
    let mut against = 0.0;
    let title = |at: usize| facts.shelf[at].card.title.clone();

    if let Some(at) = one.after {
        // Somebody who finished it and did not like it has less use for the next part.
        let liking = facts.liking(&facts.shelf[at]);
        parts.push((WEIGHTS.after * liking, Reason::After { title: title(at) }));
    }

    let points = |&(at, votes): &(usize, i64)| {
        let seed = &facts.shelf[at];
        facts.liking(seed) * standing(votes, seed)
    };
    if let Some(best) = one
        .tips
        .iter()
        .max_by(|a, b| points(a).total_cmp(&points(b)))
    {
        // More than one of the user's series leads there.
        let others = one.tips.len().saturating_sub(1).min(3) as f64 / 3.0;
        let liked = (points(best) * 0.8 + others * 0.2) * WEIGHTS.liked;
        let reason = Reason::Liked {
            title: title(best.0),
            votes: best.1,
        };
        parts.push((liked, reason));
    }

    let genres = &one.card.genres;
    if !genres.is_empty() {
        let mean = genres.iter().map(|name| taste.genre(name)).sum::<f64>() / genres.len() as f64;
        if mean > 0.0 {
            if let Some(reason) = of_genres(facts, taste, genres) {
                parts.push((mean * WEIGHTS.genres, reason));
            }
        } else {
            against = -mean * WEIGHTS.genres;
        }
    }

    let hand = one.hands.iter().map(|&at| &facts.hands[at]);
    let worth = |followed: bool, seen: u32| {
        let seen = if seen > 1 {
            f64::from(seen.min(5)) / 5.0
        } else {
            0.0
        };
        if followed { 1.0 } else { seen }
    };
    if let Some(hand) = hand
        .filter(|hand| worth(hand.followed, hand.seen) > 0.0)
        .max_by(|a, b| worth(a.followed, a.seen).total_cmp(&worth(b.followed, b.seen)))
    {
        let reason = Reason::Maker {
            name: hand.name.clone(),
            studio: hand.studio,
            seen: hand.seen,
            followed: hand.followed,
        };
        parts.push((worth(hand.followed, hand.seen) * WEIGHTS.maker, reason));
    }

    if let Some(own) = one.shelved.map(|at| &facts.shelf[at]) {
        if own.start.is_some() {
            parts.push((WEIGHTS.here, Reason::Here { count: own.held }));
        }
        if own.status == "planning" {
            let before = facts
                .shelf
                .iter()
                .filter(|other| {
                    other.status == "planning" && (other.plan, other.id) < (own.plan, own.id)
                })
                .count();
            let place = u32::try_from(before + 1).unwrap_or(u32::MAX);
            parts.push((WEIGHTS.planned, Reason::Planned { place }));
        }
    }
    if one.this_week {
        parts.push((WEIGHTS.week, Reason::Week));
    }
    Case::of(parts, against)
}

/// The genre they like most of it, or the finished series it has the most in common with when none takes much of their time.
fn of_genres(facts: &Facts, taste: &Taste, genres: &[String]) -> Option<Reason> {
    let best = genres
        .iter()
        .filter(|name| taste.genre(name) > 0.0)
        .max_by(|a, b| taste.genre(a).total_cmp(&taste.genre(b)))?;
    let share = taste.shares.get(best).copied().unwrap_or(0);
    if share >= SHARE_SAID {
        return Some(Reason::Genre {
            genre: best.clone(),
            share,
        });
    }
    let near = facts.finished().into_iter().map(|at| {
        let seed = &facts.shelf[at].card;
        (shared(genres, &seed.genres), seed)
    });
    // The first of the same: they are in the order of liking.
    let (genres, seed) = near.reduce(|best, one| {
        if one.0.len() > best.0.len() {
            one
        } else {
            best
        }
    })?;
    (!genres.is_empty()).then(|| Reason::Shares {
        title: seed.title.clone(),
        genres,
    })
}
