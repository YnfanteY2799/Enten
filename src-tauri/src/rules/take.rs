//! Fetches a release: the same way as by hand, never less careful than *Balanced*, and never twice.

use super::judge::Candidate;
use super::plan::Plan;
use super::store::{self, Note, Ruled, Taking};
use super::types::{Decision, PickedBy};
use super::{Hands, Inner, ask};
use crate::engine::{Purpose, Torrent, stalled_magnet};
use crate::error::IpcError;
use crate::library;
use crate::settings::Mode;

/// A release that did not answer is not asked again before this.
const TRY_AGAIN: i64 = 60 * super::judge::MINUTE;
/// How many releases of one episode the Safety Check may hold back before the user is asked.
pub const MOST_TRIES: i64 = 3;

/// How taking one episode ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Took {
    Yes,
    /// Nothing that could be taken. The next look tries again.
    No,
    /// It waits for the user.
    Asked,
    /// Nothing fits on the disk any more.
    NoSpace,
}

/// Why a release was not added.
enum Refusal {
    Held(String),
    NoSpace,
    /// Nobody answers, or the address is wrong. Later perhaps.
    Later(&'static str),
    /// What is inside is something else.
    Other,
}

impl From<IpcError> for Refusal {
    fn from(e: IpcError) -> Self {
        match e.code.as_str() {
            "safety_blocked" => Self::Held("blocked".into()),
            "disk_reserve" => Self::NoSpace,
            code => {
                tracing::debug!(code, error = %e.message, "a rule could not fetch a release");
                Self::Later("no_answer")
            }
        }
    }
}

pub fn note_of(
    mode: Mode,
    one: &Ruled,
    release: &Candidate,
    unit: (String, f64),
    decision: Decision,
    reason: &str,
) -> Note {
    Note {
        mode,
        origin: one.origin(),
        rule_id: one.id,
        group_id: one.group_id(release.parsed.group.as_deref()),
        series_id: Some(one.rule.series_id),
        unit: Some(unit),
        source_id: Some(release.hit.source_id.clone()),
        infohash: release.hit.infohash.clone(),
        group: release.parsed.group.clone(),
        title: release.hit.title.clone(),
        decision,
        reason: reason.into(),
        published_at: release.published(),
    }
}

impl Inner {
    /// Takes the best release of a plan, or the next one when it is held back.
    pub(super) async fn take(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        one: &Ruled,
        plan: &Plan<'_>,
    ) -> Result<Took, IpcError> {
        let Some((kind, number)) = plan.units.first().cloned() else {
            return Ok(Took::No);
        };
        let unit = || (kind.clone(), number);
        let series_id = one.rule.series_id;
        let held = store::held_back(hands.db, series_id).await?;
        let known = store::auto_units(hands.db, series_id).await?;
        let mut tries = known
            .iter()
            .find(|auto| auto.kind == kind && auto.number == number)
            .map_or(0, |auto| auto.tries);
        let mut last = None;
        for release in &plan.options {
            let id = ask::id_of(&release.hit);
            let was_held = held.contains(&id) || held.contains(&release.hit.title);
            if was_held || self.rests(&id, hands.now) {
                continue;
            }
            if tries >= MOST_TRIES && plan.upgrade.is_none() {
                break;
            }
            let decision = match plan.upgrade {
                Some(_) => Decision::Upgrade,
                None => Decision::Grab,
            };
            let note =
                |decision, reason: &str| note_of(mode, one, release, unit(), decision, reason);
            match self.fetch(hands, mode, one, plan, release).await {
                Ok(_) => {
                    let reason = plan.upgrade.unwrap_or("match");
                    store::note(hands.db, vec![note(decision, reason)], hands.now).await?;
                    return Ok(Took::Yes);
                }
                Err(Refusal::Held(reason)) => {
                    store::note(hands.db, vec![note(Decision::Hold, &reason)], hands.now).await?;
                    if plan.upgrade.is_none() {
                        store::put_back(hands.db, series_id, plan.units.clone(), "seen", true)
                            .await?;
                    }
                    tries += 1;
                    last = Some(*release);
                }
                Err(Refusal::NoSpace) => {
                    if plan.upgrade.is_none() {
                        store::put_back(hands.db, series_id, plan.units.clone(), "seen", false)
                            .await?;
                    }
                    store::note(hands.db, vec![note(Decision::Wait, "no_space")], hands.now)
                        .await?;
                    return Ok(Took::NoSpace);
                }
                Err(refusal) => {
                    if plan.upgrade.is_none() {
                        store::put_back(hands.db, series_id, plan.units.clone(), "seen", false)
                            .await?;
                    }
                    let (reason, again) = match refusal {
                        Refusal::Later(reason) => (reason, hands.now + TRY_AGAIN),
                        // What is in it does not change.
                        _ => ("other_inside", i64::MAX),
                    };
                    self.rest(id, again);
                    store::note(hands.db, vec![note(Decision::Skip, reason)], hands.now).await?;
                }
            }
        }
        if tries >= MOST_TRIES && plan.upgrade.is_none() {
            let asked = last.or(plan.options.first().copied());
            if let Some(release) = asked {
                self.ask_user(hands, mode, one, plan, release, "held_back")
                    .await?;
                return Ok(Took::Asked);
            }
        }
        Ok(Took::No)
    }

    /// Leaves a plan to the user.
    pub(super) async fn ask_user(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        one: &Ruled,
        plan: &Plan<'_>,
        release: &Candidate,
        reason: &str,
    ) -> Result<(), IpcError> {
        let series_id = one.rule.series_id;
        store::first_seen(hands.db, series_id, plan.units.clone(), hands.now).await?;
        store::put_back(hands.db, series_id, plan.units.clone(), "waiting", false).await?;
        let notes = plan
            .units
            .iter()
            .map(|unit| note_of(mode, one, release, unit.clone(), Decision::Ask, reason))
            .collect();
        store::note(hands.db, notes, hands.now).await
    }

    async fn fetch(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        one: &Ruled,
        plan: &Plan<'_>,
        release: &Candidate,
    ) -> Result<Torrent, Refusal> {
        let (magnet, file) = self.link(hands, release).await?;
        let hit = &release.hit;
        if let Some(hash) = hit.infohash.as_deref() {
            hands.engine.hint(hash, hit.trusted, hit.remake);
        }
        let meta = hands.engine.inspect(magnet.clone(), file.clone()).await?;
        hands.engine.hint(&meta.infohash, hit.trusted, hit.remake);
        let names: Vec<String> = meta.files.iter().map(|file| file.path.clone()).collect();
        let inside =
            library::units_inside(hands.db, mode, release.found.entry, &meta.name, &names).await?;
        let picked = pick_files(plan, release, &inside).ok_or(Refusal::Other)?;
        let indexes = (picked.len() < meta.files.len()).then(|| {
            picked
                .iter()
                .map(|&at| meta.files[at].index as usize)
                .collect()
        });
        let taking = Taking {
            series_id: one.rule.series_id,
            units: plan.units.clone(),
            infohash: meta.infohash.clone(),
            group: release.parsed.group.clone(),
            version: release.version(),
            tier: release.tier(),
            upgrade: plan.upgrade.is_some(),
        };
        store::adding(hands.db, &taking, hands.now).await?;
        let purpose = Purpose {
            // The entry the name says: what was put together moves on from there by itself.
            series_id: Some(release.found.entry),
            share: None,
            by: Some(PickedBy {
                origin: one.origin(),
                rule_id: one.id,
            }),
        };
        let torrent = hands
            .engine
            .add(
                hands.app,
                hands.db,
                hands.means.max_active,
                magnet,
                file,
                indexes,
                purpose,
            )
            .await?;
        store::taken(hands.db, &taking, hands.now).await?;
        if let Err(e) = hands
            .sources
            .record_found(hands.db, &hit.source_id, torrent.id)
            .await
        {
            tracing::warn!(error = %e.message, "noting which source found a download failed");
        }
        Ok(torrent)
    }

    /// Its `.torrent` file, which says at once what is inside, or else its magnet.
    async fn link(
        &self,
        hands: &Hands<'_>,
        release: &Candidate,
    ) -> Result<(Option<String>, Option<String>), Refusal> {
        let hit = &release.hit;
        let magnet = stalled_magnet(hit);
        let url = hit.torrent_url.as_deref().map(str::trim);
        if let Some(url) = url.filter(|url| !url.is_empty()) {
            let dir = hands.means.app_data.join("fetched");
            let client = hands.sources.http().client();
            match crate::sources::torrent_file::fetch(&client, &dir, url).await {
                Ok(path) => return Ok((None, Some(path.to_string_lossy().into_owned()))),
                Err(e) if magnet.is_none() => return Err(e.into()),
                Err(_) => {}
            }
        }
        match magnet {
            Some(magnet) => Ok((Some(magnet), None)),
            None => Err(Refusal::Later("no_link")),
        }
    }
}

/// The files of a release that bring what is wanted, by their place in it. `None` when it is not inside: the name of a
/// release can say something else than its files.
fn pick_files(
    plan: &Plan<'_>,
    release: &Candidate,
    inside: &[Option<(&'static str, f64, f64)>],
) -> Option<Vec<usize>> {
    // What its files would be called for each episode that is wanted.
    let moved = release.found.from - release.found.said;
    let wanted = |(kind, from, to): (&str, f64, f64)| {
        plan.units.iter().any(|(one, number)| {
            let of = |number: f64| one == kind && number >= from && number <= to;
            of(*number) || of(*number - moved)
        })
    };
    let main: Vec<usize> = (0..inside.len())
        .filter(|&at| inside[at].is_some())
        .collect();
    let good: Vec<usize> = main
        .iter()
        .copied()
        .filter(|&at| inside[at].is_some_and(wanted))
        .collect();
    if good.is_empty() {
        return None;
    }
    if good.len() == main.len() {
        return Some((0..inside.len()).collect());
    }
    Some(good)
}
