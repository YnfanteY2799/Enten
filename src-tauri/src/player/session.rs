//! One sitting: from the moment a player opens until it closes.

use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use super::control::{Control, Now, Seen};
use super::frames::Spare;
use super::{Item, PlayState, PlayerEvent, PlayerKind, chapters, frames};
use crate::db::Db;
use crate::library::{Step, keep_progress};

/// How often the player is asked.
const LOOK_EVERY: Duration = Duration::from_secs(2);
/// How often the position is written, and told to the page.
const SAVE_EVERY: Duration = Duration::from_secs(5);
/// How often the picture is taken while it plays. Pausing takes one too.
const FRAME_EVERY: Duration = Duration::from_secs(60);
/// A player is where it was told to start by then.
const JUMPS_WITHIN: Duration = Duration::from_secs(10);
/// Closed again within this: the user is not asked whether they finished it.
const GLANCE: Duration = Duration::from_secs(60);

pub(super) struct Sitting {
    pub db: Db,
    pub item: Item,
    pub kind: PlayerKind,
    pub start_s: f64,
    pub watched_at: f64,
    /// Where pictures go. `None`: none are taken.
    pub frames: Option<PathBuf>,
    /// Enten's libmpv, for the pictures of a player that gives none.
    pub library: Option<PathBuf>,
    /// The user goes on to the next one, so this one is done, wherever it is (F43).
    pub done: Arc<AtomicBool>,
}

pub(super) enum Kept {
    Event(PlayerEvent),
    /// The library reads differently now.
    Changed,
}

/// What to write, worked out from one reading after the other.
#[derive(Debug, Default)]
struct Watch {
    /// The part of an episode that counts as all of it.
    watched_at: f64,
    /// Where its ending starts.
    ending_s: Option<f64>,
    began: Option<Instant>,
    saved: Option<(Instant, f64)>,
    last: Option<Now>,
    watched: bool,
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Write {
    /// The first of this sitting has `first`.
    Position {
        step: Position,
        first: bool,
    },
    Watched,
}

#[derive(Debug, Clone, Copy, PartialEq)]
struct Position {
    position_s: f64,
    fraction: f64,
}

impl Watch {
    /// Where the rest does not matter any more.
    fn enough(&self, duration_s: f64) -> f64 {
        let mark = duration_s * self.watched_at;
        self.ending_s
            // An "ending" in the first half is something else.
            .filter(|ending| *ending >= duration_s / 2.0)
            .map_or(mark, |ending| ending.min(mark))
    }

    fn see(&mut self, now: Now, at: Instant) -> Option<Write> {
        self.last = Some(now);
        let began = *self.began.get_or_insert(at);
        if self.watched {
            return None;
        }
        if now.position_s >= self.enough(now.duration_s) {
            self.watched = true;
            return Some(Write::Watched);
        }
        let since = self.saved.map_or(began, |(at, _)| at);
        (at.duration_since(since) >= SAVE_EVERY)
            .then(|| self.save(now, at))
            .flatten()
    }

    /// The player closed. What came after the last write still counts.
    fn close(&mut self, at: Instant) -> Option<Write> {
        let (now, began) = (self.last?, self.began?);
        if self.watched || at.duration_since(began) < SAVE_EVERY {
            return None;
        }
        self.save(now, at)
    }

    fn save(&mut self, now: Now, at: Instant) -> Option<Write> {
        if self
            .saved
            .is_some_and(|(_, position)| (position - now.position_s).abs() < 0.5)
        {
            return None;
        }
        let first = self.saved.is_none();
        self.saved = Some((at, now.position_s));
        let fraction = (now.position_s / now.duration_s).clamp(0.0, 1.0);
        Some(Write::Position {
            step: Position {
                position_s: now.position_s,
                fraction,
            },
            first,
        })
    }
}

impl Sitting {
    /// `closed` answers once the player is closed, or, for Enten's own, once it is about to be.
    pub async fn follow(
        self,
        closed: impl Future<Output = ()>,
        control: Control,
        tell: impl Fn(Kept),
    ) {
        let opened = Instant::now();
        tell(Kept::Event(self.event(PlayState::Opening, None)));
        let path = self.item.path.clone();
        let ending = tokio::task::spawn_blocking(move || chapters::ending_of(&path));
        let mut watch = Watch {
            watched_at: self.watched_at,
            ending_s: ending.await.ok().flatten(),
            ..Watch::default()
        };
        let mut told: Option<(Instant, bool)> = None;
        let mut framed: Option<Instant> = None;
        let mut turns = tokio::time::interval(LOOK_EVERY);
        turns.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        tokio::pin!(closed);
        loop {
            tokio::select! {
                () = &mut closed => break,
                _ = turns.tick() => {}
            }
            let Seen::At(now) = control.look(&self.item.path).await else {
                continue;
            };
            // It says 0 for a moment before it jumps to where it was told to start.
            if watch.last.is_none()
                && self.start_s >= 1.0
                && now.position_s < 1.0
                && opened.elapsed() < JUMPS_WITHIN
            {
                continue;
            }
            let at = Instant::now();
            if let Some(write) = watch.see(now, at) {
                self.keep(write, &tell).await;
            }
            let paused_now = now.paused && told.is_none_or(|(_, paused)| !paused);
            if told.is_none_or(|(last, paused)| {
                paused != now.paused || at.duration_since(last) >= SAVE_EVERY
            }) {
                told = Some((at, now.paused));
                let state = if now.paused {
                    PlayState::Paused
                } else {
                    PlayState::Playing
                };
                tell(Kept::Event(PlayerEvent {
                    watched: watch.watched,
                    ..self.event(state, Some(now))
                }));
            }
            // The row the picture belongs to is there from the first write on.
            let due = framed.is_none_or(|last| at.duration_since(last) >= FRAME_EVERY);
            if let (Some(folder), Some(unit)) = (&self.frames, self.item.units.first())
                && watch.saved.is_some()
                && !watch.watched
                && (due || paused_now)
            {
                framed = Some(at);
                let spare = Spare {
                    library: self.library.as_deref(),
                    file: &self.item.path,
                    at_s: now.position_s,
                };
                frames::take(&self.db, &control, folder, *unit, spare).await;
            }
        }
        // Enten's own is still there, so the last two seconds are not lost.
        if let (Control::Enten(_), Seen::At(now)) = (&control, control.look(&self.item.path).await)
            && let Some(write) = watch.see(now, Instant::now())
        {
            self.keep(write, &tell).await;
        }
        control.clean();
        if self.done.load(Ordering::Relaxed) && !std::mem::replace(&mut watch.watched, true) {
            self.keep(Write::Watched, &tell).await;
        }
        if let Some(write) = watch.close(Instant::now()) {
            self.keep(write, &tell).await;
        }
        tell(Kept::Changed);
        tell(Kept::Event(self.ended(&watch, opened.elapsed())));
    }

    /// How it ended. A player that never said where it was leaves it to the user, unless it was only open for a moment:
    /// then it was a mistake, or it handed the file to a window that was open already.
    fn ended(&self, watch: &Watch, open_for: Duration) -> PlayerEvent {
        let ask = watch.last.is_none() && open_for >= GLANCE && !self.item.units.is_empty();
        let ended = self.event(PlayState::Ended, watch.last);
        PlayerEvent {
            ask,
            watched: watch.watched,
            position_s: if ask {
                let by_now = self.start_s + open_for.as_secs_f64();
                Some(
                    self.item
                        .length_s
                        .map_or(by_now, |length| by_now.min(length)),
                )
            } else {
                ended.position_s
            },
            duration_s: ended.duration_s.or(self.item.length_s),
            ..ended
        }
    }

    async fn keep(&self, write: Write, tell: &impl Fn(Kept)) {
        let player = Some(self.kind.as_str());
        let (units, step, loud) = match write {
            Write::Watched => (
                // Two episodes in one file are both done.
                self.item.units.as_slice(),
                Step {
                    fraction: 1.0,
                    completed: Some(true),
                    player,
                    ..Step::default()
                },
                true,
            ),
            Write::Position { step, first } => (
                self.item.units.get(..1).unwrap_or_default(),
                Step {
                    position_s: Some(step.position_s),
                    fraction: step.fraction,
                    begins: first,
                    player,
                    ..Step::default()
                },
                first,
            ),
        };
        for unit in units {
            if let Err(e) = keep_progress(&self.db, *unit, step).await {
                tracing::warn!(error = %e.message, "keeping where an episode is failed");
            }
        }
        if loud {
            tell(Kept::Changed);
        }
    }

    fn event(&self, state: PlayState, now: Option<Now>) -> PlayerEvent {
        let item = &self.item;
        PlayerEvent {
            file_id: item.file_id,
            unit_id: item.units.first().copied(),
            unit_ids: item.units.clone(),
            series_id: item.series_id,
            title: item.title.clone(),
            unit: item.unit.clone(),
            player: self.kind,
            state,
            position_s: now.map(|now| now.position_s),
            duration_s: now.map(|now| now.duration_s),
            ask: false,
            watched: false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn now(position_s: f64) -> Now {
        Now {
            position_s,
            duration_s: 1000.0,
            paused: false,
        }
    }

    fn watch(ending_s: Option<f64>) -> (Watch, Instant) {
        let watch = Watch {
            watched_at: 0.85,
            ending_s,
            ..Watch::default()
        };
        (watch, Instant::now())
    }

    fn position(position_s: f64, first: bool) -> Option<Write> {
        let step = Position {
            position_s,
            fraction: position_s / 1000.0,
        };
        Some(Write::Position { step, first })
    }

    #[test]
    fn it_is_written_every_five_seconds_and_when_it_closes() {
        let (mut watch, from) = watch(None);
        let at = |seconds| from + Duration::from_secs(seconds);
        assert_eq!(watch.see(now(100.0), at(0)), None);
        assert_eq!(watch.see(now(104.0), at(4)), None);
        assert_eq!(watch.see(now(106.0), at(6)), position(106.0, true));
        assert_eq!(watch.see(now(108.0), at(8)), None);
        assert_eq!(watch.see(now(112.0), at(12)), position(112.0, false));
        // Paused: there is nothing new to write.
        assert_eq!(watch.see(now(112.0), at(60)), None);
        assert_eq!(watch.see(now(114.0), at(62)), position(114.0, false));
        assert_eq!(watch.see(now(116.0), at(64)), None);
        assert_eq!(watch.close(at(65)), position(116.0, false));
    }

    #[test]
    fn opened_by_mistake_leaves_no_trace() {
        let (mut watch, from) = watch(None);
        assert_eq!(watch.close(from), None);
        watch.see(now(1.0), from);
        assert_eq!(watch.close(from + Duration::from_secs(3)), None);
    }

    #[test]
    fn the_mark_or_the_ending_finishes_it_once() {
        let (mut plain, from) = watch(None);
        assert_eq!(plain.see(now(849.0), from), None);
        assert_eq!(plain.see(now(850.0), from), Some(Write::Watched));
        assert_eq!(plain.see(now(900.0), from + SAVE_EVERY), None);
        assert_eq!(plain.close(from + GLANCE), None);

        let (mut early, _) = watch(Some(800.0));
        assert_eq!(early.see(now(800.0), from), Some(Write::Watched));
        // Something named "ending" near the start is not one, and one after the mark does not hold it up.
        for not_it in [Some(300.0), Some(950.0)] {
            assert_eq!(watch(not_it).0.enough(1000.0), 850.0);
        }
    }
}
