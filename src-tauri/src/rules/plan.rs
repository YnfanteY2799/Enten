//! From the releases of a series to what is taken. Pure, like `judge.rs`: what is known comes in, nothing is asked.

use std::collections::{BTreeMap, HashMap, HashSet};

use super::judge::{
    Candidate, DAY, Have, Pick, better, group_place, has_place, is_main, pick, unfit, wants_batch,
};
use super::store::AutoUnit;
use super::types::{Decision, ReleasePrefs};
use crate::settings::Mode;

/// An episode, a chapter or a volume. The bits of the number, so that it can be a key.
pub type Key = (String, u64);

pub fn key(kind: &str, number: f64) -> Key {
    (kind.to_string(), number.to_bits())
}

/// More than this of one series in one look is odd.
pub const MOST_AT_ONCE: usize = 5;

/// What is known of a followed series.
#[derive(Debug, Clone, Default)]
pub struct Facts {
    /// The first number it takes, and the first volume.
    pub start: f64,
    pub volumes_from: f64,
    /// On the disk, or on their way: kind, first and last.
    pub held: Vec<(String, f64, f64)>,
    pub coming: Vec<(String, f64, f64)>,
    /// Filler and recaps that are passed over.
    pub skipped: HashSet<Key>,
    pub finished: HashSet<Key>,
    /// Begun or finished: such a file is not replaced.
    pub begun: HashSet<Key>,
    pub autos: HashMap<Key, AutoUnit>,
    pub ended: bool,
    /// When the last episode came out, once it did.
    pub finale: Option<i64>,
    pub takes_volumes: bool,
    /// A manga that is only counted in volumes.
    pub only_volumes: bool,
    /// Nothing but these.
    pub only: Option<HashSet<Key>>,
}

pub fn within(spans: &[(String, f64, f64)], kind: &str, number: f64) -> bool {
    spans
        .iter()
        .any(|(one, from, to)| one == kind && number >= *from && number <= *to)
}

impl Facts {
    /// Why one is not wanted, whoever made the release. Better versions are another question.
    fn why_not(&self, mode: Mode, kind: &str, number: f64) -> Option<&'static str> {
        let is_volume = kind == "volume";
        let one = key(kind, number);
        if self.only.as_ref().is_some_and(|only| !only.contains(&one)) {
            return Some("before_start");
        }
        if is_volume && !self.takes_volumes {
            return Some("volume");
        }
        if is_main(mode, kind) && self.only_volumes {
            return Some("chapter");
        }
        let first = if is_volume {
            self.volumes_from
        } else {
            self.start
        };
        if number < first {
            return Some("before_start");
        }
        let auto = self.autos.get(&one).map(|auto| auto.state.as_str());
        match auto {
            Some("taken" | "adding") => return Some("taken"),
            Some("refused") => return Some("refused"),
            Some("waiting") => return Some("waiting"),
            _ => {}
        }
        if within(&self.held, kind, number) {
            return Some("on_disk");
        }
        if within(&self.coming, kind, number) {
            return Some("in_queue");
        }
        if self.finished.contains(&one) {
            return Some("watched");
        }
        self.skipped.contains(&one).then_some("filler")
    }

    fn have(&self, kind: &str, number: f64) -> Option<Have> {
        let one = key(kind, number);
        let auto = self
            .autos
            .get(&one)
            .filter(|auto| auto.state == "taken" && !self.begun.contains(&one))?;
        Some(Have {
            group: auto.release_group.clone(),
            version: auto.version.unwrap_or(1),
            is_bd: auto.tier.as_deref() == Some("bd"),
            taken_at: auto.taken_at?,
            was_replaced: auto.replaced_at.is_some(),
        })
    }
}

/// One download.
#[derive(Debug, Clone)]
pub struct Plan<'a> {
    pub units: Vec<(String, f64)>,
    /// The best first.
    pub options: Vec<&'a Candidate>,
    /// It replaces what is there, and why.
    pub upgrade: Option<&'static str>,
}

/// What was thought of one release.
#[derive(Debug, Clone)]
pub struct Verdict<'a> {
    pub one: &'a Candidate,
    pub unit: (String, f64),
    pub decision: Decision,
    pub reason: &'static str,
    pub until: Option<i64>,
}

#[derive(Debug, Default)]
pub struct Thought<'a> {
    pub plans: Vec<Plan<'a>>,
    pub verdicts: Vec<Verdict<'a>>,
    /// Wanted, and seen now. The wait for a group begins.
    pub seen: Vec<(String, f64)>,
}

/// The numbers a release has. A chapter 10.5 between two whole ones is not known.
fn numbers(one: &Candidate) -> Vec<f64> {
    if one.found.is_one() {
        return vec![one.found.from];
    }
    let (from, to) = (one.found.from.ceil() as i64, one.found.to.floor() as i64);
    (from..=to.min(from + 5000)).map(|n| n as f64).collect()
}

fn verdict<'a>(
    one: &'a Candidate,
    decision: Decision,
    reason: &'static str,
    until: Option<i64>,
) -> Verdict<'a> {
    Verdict {
        one,
        unit: (one.found.kind.to_string(), one.found.from),
        decision,
        reason,
        until,
    }
}

/// Looks at every release of one series. `now` is also when a release that was not seen before is seen.
pub fn think<'a>(
    mode: Mode,
    facts: &Facts,
    want: &ReleasePrefs,
    all: &[&'a Candidate],
    now: i64,
) -> Thought<'a> {
    let first_seen = |kind: &str, number: f64| {
        let auto = facts.autos.get(&key(kind, number));
        auto.map_or(now, |auto| auto.first_seen_at)
    };
    let mut out = Thought::default();
    let mut brought: HashSet<Key> = HashSet::new();

    // Whole seasons first: what they bring does not have to come one by one.
    let mut packs: Vec<(Vec<(String, f64)>, &Candidate)> = Vec::new();
    for one in all.iter().filter(|one| !one.found.is_one()) {
        if let Some(reason) = unfit(want, one) {
            out.verdicts
                .push(verdict(one, Decision::Skip, reason, None));
            continue;
        }
        let kind = one.found.kind;
        let better: Vec<(String, f64)> = numbers(one)
            .into_iter()
            .filter(|number| {
                facts
                    .have(kind, *number)
                    .is_some_and(|have| better(want, &have, one, facts.finale, now) == Some("bd"))
            })
            .map(|number| (kind.to_string(), number))
            .collect();
        if !better.is_empty() {
            out.plans.push(Plan {
                units: better,
                options: vec![one],
                upgrade: Some("bd"),
            });
            continue;
        }
        let missing: Vec<(String, f64)> = numbers(one)
            .into_iter()
            .filter(|number| facts.why_not(mode, kind, *number).is_none())
            .map(|number| (kind.to_string(), number))
            .collect();
        if missing.is_empty() {
            let reason = facts
                .why_not(mode, kind, one.found.to)
                .unwrap_or("before_start");
            out.verdicts
                .push(verdict(one, Decision::Skip, reason, None));
        } else if !wants_batch(want, missing.len(), facts.ended) {
            out.verdicts
                .push(verdict(one, Decision::Skip, "batch", None));
        } else if !has_place(want, one) {
            out.verdicts
                .push(verdict(one, Decision::Skip, "group", None));
        } else {
            packs.push((missing, one));
        }
    }
    // The one that brings the most. The others stand behind it.
    packs.sort_by_key(|(missing, _)| std::cmp::Reverse(missing.len()));
    if let Some((most, _)) = packs.first().cloned() {
        let same: Vec<&Candidate> = packs
            .iter()
            .filter(|(missing, _)| *missing == most)
            .map(|(_, one)| *one)
            .collect();
        let began = most
            .iter()
            .map(|(kind, number)| first_seen(kind, *number))
            .min();
        match pick(want, &same, began.unwrap_or(now), now) {
            Pick::Now(options) => {
                brought.extend(most.iter().map(|(kind, number)| key(kind, *number)));
                out.seen.extend(most.iter().cloned());
                out.plans.push(Plan {
                    units: most,
                    options,
                    upgrade: None,
                });
            }
            Pick::Later(until, one) => {
                out.seen.extend(most);
                out.verdicts
                    .push(verdict(one, Decision::Wait, "group", Some(until)));
            }
            Pick::Never => {}
        }
    }

    let mut singles: BTreeMap<(String, i64), Vec<&Candidate>> = BTreeMap::new();
    for one in all.iter().filter(|one| one.found.is_one()) {
        let at = (
            one.found.kind.to_string(),
            (one.found.from * 1000.0).round() as i64,
        );
        singles.entry(at).or_default().push(one);
    }
    for ones in singles.into_values() {
        let Some(first) = ones.first() else {
            continue;
        };
        let (kind, number) = (first.found.kind, first.found.from);
        let unit = (kind.to_string(), number);
        if brought.contains(&key(kind, number)) {
            continue;
        }
        if let Some(reason) = facts.why_not(mode, kind, number) {
            let mut upgrades: Vec<(&'static str, &Candidate)> = Vec::new();
            if reason == "taken"
                && let Some(have) = facts.have(kind, number)
            {
                let one_better = |one: &&'a Candidate| {
                    Some((better(want, &have, one, facts.finale, now)?, *one))
                };
                upgrades = ones.iter().filter_map(one_better).collect();
            }
            for one in &ones {
                if upgrades.iter().any(|(_, up)| std::ptr::eq(*up, *one)) {
                    continue;
                }
                // That another one was taken says less than what is wrong with this one.
                let own = unfit(want, one).or_else(|| (!has_place(want, one)).then_some("group"));
                let reason = own.filter(|_| reason == "taken").unwrap_or(reason);
                out.verdicts
                    .push(verdict(one, Decision::Skip, reason, None));
            }
            // The place in the list of groups counts for these too, but there is nothing to wait for.
            let options: Vec<&Candidate> = upgrades.iter().map(|(_, one)| *one).collect();
            if let Pick::Now(options) = pick(want, &options, 0, now)
                && let Some(why) = options.first().and_then(|best| {
                    let found = upgrades.iter().find(|(_, one)| std::ptr::eq(*one, *best));
                    found.map(|(why, _)| *why)
                })
            {
                out.plans.push(Plan {
                    units: vec![unit],
                    options,
                    upgrade: Some(why),
                });
            }
            continue;
        }
        // Whoever made it: the wait for a better group counts from here.
        out.seen.push(unit.clone());
        let mut fitting: Vec<&Candidate> = Vec::new();
        for one in &ones {
            let reason = unfit(want, one).or_else(|| (!has_place(want, one)).then_some("group"));
            match reason {
                Some(reason) => {
                    out.verdicts
                        .push(verdict(one, Decision::Skip, reason, None));
                }
                None => fitting.push(one),
            }
        }
        match pick(want, &fitting, first_seen(kind, number), now) {
            Pick::Now(options) => out.plans.push(Plan {
                units: vec![unit],
                options,
                upgrade: None,
            }),
            Pick::Later(until, one) => {
                out.verdicts
                    .push(verdict(one, Decision::Wait, "group", Some(until)));
            }
            Pick::Never => {}
        }
    }
    out
}

/// What the rule would have done with each of these, had it been there when they came out. `now` is when they were asked
/// for.
pub fn would<'a>(
    mode: Mode,
    facts: &Facts,
    want: &ReleasePrefs,
    all: &[&'a Candidate],
    now: i64,
) -> Vec<Verdict<'a>> {
    let mut facts = Facts {
        start: 0.0,
        volumes_from: 0.0,
        ..facts.clone()
    };
    // What Enten fetched already is on the disk or on its way, and says so.
    facts.autos.clear();
    let out_at = |one: &Candidate| one.published().unwrap_or(one.seen_at).min(now);
    let mut ones: Vec<&'a Candidate> = all.to_vec();
    ones.sort_by_key(|one| out_at(one));

    // The clock moves to every moment at which something could happen, and the rule looks.
    let mut moments: Vec<i64> = Vec::new();
    let mut began: HashMap<Key, i64> = HashMap::new();
    for one in &ones {
        let at = out_at(one);
        moments.push(at);
        for number in numbers(one) {
            let first = *began.entry(key(one.found.kind, number)).or_insert(at);
            let waits = group_place(&want.groups, one.parsed.group.as_deref(), one.hit.trusted);
            if let Some((_, after)) = waits {
                moments.push((first + after).max(at));
            }
        }
    }
    moments.retain(|at| *at <= now);
    moments.push(now);
    moments.sort_unstable();
    moments.dedup();

    let mut out: Vec<Verdict<'a>> = Vec::new();
    let same = |a: &Verdict<'a>, one: &Candidate| std::ptr::eq(a.one, one);
    for at in moments {
        let known: Vec<&'a Candidate> = ones
            .iter()
            .copied()
            .filter(|one| out_at(one) <= at)
            .collect();
        let thought = think(mode, &facts, want, &known, at);
        for (kind, number) in thought.seen {
            facts
                .autos
                .entry(key(&kind, number))
                .or_insert_with(|| AutoUnit {
                    kind,
                    number,
                    first_seen_at: at,
                    state: "seen".into(),
                    ..AutoUnit::default()
                });
        }
        for verdict in thought.verdicts {
            match out.iter_mut().find(|before| same(before, verdict.one)) {
                // What was taken stays taken. Of the others the last word counts.
                Some(before) if matches!(before.decision, Decision::Grab | Decision::Upgrade) => {}
                Some(before) => *before = verdict,
                None => out.push(verdict),
            }
        }
        for plan in thought.plans {
            let Some(best) = plan.options.first() else {
                continue;
            };
            let taken = Verdict {
                one: best,
                unit: (best.found.kind.to_string(), best.found.from),
                decision: if plan.upgrade.is_some() {
                    Decision::Upgrade
                } else {
                    Decision::Grab
                },
                reason: plan.upgrade.unwrap_or("match"),
                until: None,
            };
            out.retain(|before| !same(before, best));
            out.push(taken);
            for other in plan.options.iter().skip(1) {
                if !out.iter().any(|before| same(before, other)) {
                    out.push(verdict(other, Decision::Skip, "taken", None));
                }
            }
            for (kind, number) in plan.units {
                let auto = facts.autos.entry(key(&kind, number)).or_default();
                auto.replaced_at = plan.upgrade.map(|_| at);
                auto.state = "taken".into();
                auto.release_group = best.parsed.group.clone();
                auto.version = Some(best.version());
                auto.tier = Some(best.tier().into());
                auto.taken_at = Some(at);
            }
        }
    }
    out.sort_by_key(|one| std::cmp::Reverse(out_at(one.one)));
    out
}

/// How far back a dry run looks.
pub const DRY_DAYS: i64 = 14;

pub fn is_recent(one: &Candidate, now: i64) -> bool {
    one.published().is_none_or(|at| at >= now - DRY_DAYS * DAY)
}
