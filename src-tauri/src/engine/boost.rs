//! Who holds a download slot, and in which order the rest waits: queue order and priorities (F82), "boost what's next" (F166).
//!
//! Pure. `mod.rs` reads the rows, asks for a [`Plan`] and carries it out.
//!
//! What's next is the earliest episode or chapter of a series that is still on its way. Once the library
//! knows what was watched (M08), a row the user is already past can be left out before it gets here.

use std::cmp::Reverse;
use std::collections::{HashMap, HashSet};

use super::types::{TorrentState, TransferPriority};
use crate::parse;
use crate::settings::{Mode, QueueOrder, QueueOrders};

/// This close to done, a download keeps its slot: stopping it would free the slot later than letting it finish.
const NEARLY_DONE: f64 = 0.9;

/// A row that is downloading or waiting in line.
#[derive(Debug, Clone)]
pub struct LineRow {
    pub id: i64,
    pub infohash: String,
    pub name: String,
    pub mode: Mode,
    pub state: TorrentState,
    pub queue_pos: Option<i64>,
    pub priority: TransferPriority,
    /// The user put it where it is.
    pub hand_placed: bool,
    pub boosted: bool,
    /// False while it waits for disk space: it cannot use a slot.
    pub can_start: bool,
    /// 0 to 1.
    pub fraction: f64,
    /// Unix seconds. Newest first reads it.
    pub added_at: i64,
    /// `None` while unknown: such a row goes after every known size.
    pub size_bytes: Option<i64>,
}

/// Smaller goes first.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Rank {
    High,
    Next,
    Rest,
    Low,
}

#[derive(Debug, Default, PartialEq)]
pub struct Plan {
    /// Waiting rows, front first.
    pub line: Vec<i64>,
    /// What's next of each series that has more behind it.
    pub boosted: HashSet<i64>,
    /// A running row whose slot belongs to the front of the line.
    pub yields: Option<i64>,
}

impl Plan {
    /// `boost` is `downloads.autoPriorityNext`. Without it only priorities count.
    /// `orders` sorts each mode's waiting rows first; priorities and boost then work on that order.
    /// Hand-placed rows keep their place only in the user's own order: Newest and Smallest re-sort everything.
    pub fn new(rows: &[LineRow], boost: bool, orders: QueueOrders) -> Self {
        let units: HashMap<i64, Unit> = rows
            .iter()
            .filter_map(|row| Some((row.id, Unit::of(row)?)))
            .collect();
        let (next, boosted) = if boost {
            whats_next(rows, &units)
        } else {
            Default::default()
        };
        let rank = |row: &LineRow| match row.priority {
            TransferPriority::High => Rank::High,
            TransferPriority::Low => Rank::Low,
            TransferPriority::Normal if next.contains(&row.id) => Rank::Next,
            TransferPriority::Normal => Rank::Rest,
        };

        let mut waiting: Vec<&LineRow> = rows
            .iter()
            .filter(|row| row.state == TorrentState::Queued)
            .collect();
        waiting.sort_by_key(|row| (row.queue_pos, row.id));
        sort_by_order(&mut waiting, orders);
        let by_hand = |row: &LineRow| row.hand_placed && orders.of(row.mode) == QueueOrder::Manual;
        let mut free: Vec<&LineRow> = waiting
            .iter()
            .copied()
            .filter(|row| !by_hand(row))
            .collect();
        if boost {
            sort_within_series(&mut free, &units);
        }
        free.sort_by_key(|row| rank(row));
        let mut free = free.into_iter();
        let line: Vec<&LineRow> = waiting
            .iter()
            .map(|row| {
                if by_hand(row) {
                    row
                } else {
                    free.next().unwrap_or(row)
                }
            })
            .collect();

        let front = line.iter().find(|row| row.can_start);
        let yields = front.and_then(|front| {
            rows.iter()
                .filter(|row| {
                    row.state == TorrentState::Downloading
                        && !by_hand(row)
                        && row.fraction < NEARLY_DONE
                        && rank(row) > rank(front)
                })
                .max_by(|a, b| {
                    rank(a)
                        .cmp(&rank(b))
                        .then(b.fraction.total_cmp(&a.fraction))
                })
                .map(|row| row.id)
        });
        Self {
            line: line.iter().map(|row| row.id).collect(),
            boosted,
            yields,
        }
    }
}

/// Each mode's waiting rows trade places among themselves into its queue order. The other mode keeps its places:
/// both modes wait in one line.
fn sort_by_order(line: &mut [&LineRow], orders: QueueOrders) {
    for mode in [Mode::Anime, Mode::Manga] {
        let order = orders.of(mode);
        if order == QueueOrder::Manual {
            continue;
        }
        let places: Vec<usize> = (0..line.len())
            .filter(|place| line[*place].mode == mode)
            .collect();
        let mut rows: Vec<&LineRow> = places.iter().map(|place| line[*place]).collect();
        match order {
            QueueOrder::Newest => rows.sort_by_key(|row| Reverse((row.added_at, row.id))),
            QueueOrder::Smallest => {
                rows.sort_by_key(|row| (row.size_bytes.unwrap_or(i64::MAX), row.id))
            }
            QueueOrder::Manual => {}
        }
        for (place, row) in places.iter().zip(rows) {
            line[*place] = row;
        }
    }
}

/// The running row to stop when a slot has to be freed for something the user asked for.
pub fn first_to_yield(rows: &[LineRow], boost: bool) -> Option<&LineRow> {
    let next = if boost {
        let units = rows
            .iter()
            .filter_map(|row| Some((row.id, Unit::of(row)?)))
            .collect();
        whats_next(rows, &units).0
    } else {
        HashSet::new()
    };
    rows.iter()
        .filter(|row| row.state == TorrentState::Downloading)
        .max_by_key(|row| {
            (
                row.priority == TransferPriority::Low,
                !row.hand_placed,
                row.priority == TransferPriority::Normal,
                !next.contains(&row.id),
                row.id,
            )
        })
}

/// The rows the user moved: the fewest whose removal leaves the rest in its old order.
pub fn moved_by_hand(before: &[i64], after: &[i64]) -> Vec<i64> {
    let old_place: HashMap<i64, usize> = before.iter().copied().zip(0..).collect();
    let places: Vec<(i64, usize)> = after
        .iter()
        .filter_map(|id| Some((*id, *old_place.get(id)?)))
        .collect();
    // Longest run that kept its order. The queue is short, so the plain quadratic way is enough.
    let mut best: Vec<(usize, Option<usize>)> = Vec::with_capacity(places.len());
    for (i, (_, place)) in places.iter().enumerate() {
        let before = (0..i)
            .filter(|j| places[*j].1 < *place)
            .max_by_key(|j| best[*j].0);
        best.push((before.map_or(1, |j| best[j].0 + 1), before));
    }
    let mut kept = HashSet::new();
    let mut at = (0..best.len()).max_by_key(|i| best[*i].0);
    while let Some(i) = at {
        kept.insert(places[i].0);
        at = best[i].1;
    }
    places
        .iter()
        .map(|(id, _)| *id)
        .filter(|id| !kept.contains(id))
        .collect()
}

/// Where a release sits in its series.
#[derive(Debug, Clone, PartialEq)]
struct Unit {
    series: String,
    season: u32,
    number: f64,
}

impl Unit {
    /// `None` for a film or anything else without an episode, chapter or volume number.
    fn of(row: &LineRow) -> Option<Self> {
        let release = parse::parse(&row.name, row.mode);
        // Volume 42 and chapter 370 of one manga are two lines: neither number says which comes first.
        let (kind, range) = match (release.episodes, release.chapters, release.volumes) {
            (Some(range), _, _) => ("e", range),
            (_, Some(range), _) => ("c", range),
            (_, _, Some(range)) => ("v", range),
            _ => return None,
        };
        Some(Self {
            series: format!("{kind}:{}", parse::normalize_title(&release.title)),
            season: release.season.unwrap_or(1),
            number: range.start,
        })
    }

    fn order(&self, other: &Self) -> std::cmp::Ordering {
        self.season
            .cmp(&other.season)
            .then(self.number.total_cmp(&other.number))
    }
}

/// The first row of every series, and those of them with more of the series behind it.
fn whats_next(rows: &[LineRow], units: &HashMap<i64, Unit>) -> (HashSet<i64>, HashSet<i64>) {
    let mut by_series: HashMap<&str, Vec<i64>> = HashMap::new();
    let mut next = HashSet::new();
    for row in rows
        .iter()
        .filter(|row| row.can_start && row.priority != TransferPriority::Low)
    {
        match units.get(&row.id) {
            Some(unit) => by_series.entry(&unit.series).or_default().push(row.id),
            // A film is all there is of it.
            None => {
                next.insert(row.id);
            }
        }
    }
    let mut boosted = HashSet::new();
    for ids in by_series.values() {
        let Some(first) = ids.iter().copied().min_by(|a, b| units[a].order(&units[b])) else {
            continue;
        };
        next.insert(first);
        if ids.iter().any(|id| units[id].order(&units[&first]).is_gt()) {
            boosted.insert(first);
        }
    }
    (next, boosted)
}

/// Rows of one series trade places among themselves until they are in episode order. Other rows keep theirs.
fn sort_within_series(line: &mut [&LineRow], units: &HashMap<i64, Unit>) {
    let mut places: HashMap<&str, Vec<usize>> = HashMap::new();
    for (place, row) in line.iter().enumerate() {
        if let Some(unit) = units.get(&row.id) {
            places.entry(&unit.series).or_default().push(place);
        }
    }
    for places in places.values() {
        let mut rows: Vec<&LineRow> = places.iter().map(|place| line[*place]).collect();
        rows.sort_by(|a, b| units[&a.id].order(&units[&b.id]));
        for (place, row) in places.iter().zip(rows) {
            line[*place] = row;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MINE: QueueOrders = QueueOrders {
        anime: QueueOrder::Manual,
        manga: QueueOrder::Manual,
    };

    fn row(id: i64, name: &str) -> LineRow {
        LineRow {
            id,
            infohash: id.to_string(),
            name: name.to_string(),
            mode: Mode::Anime,
            state: TorrentState::Queued,
            queue_pos: Some(id),
            priority: TransferPriority::Normal,
            hand_placed: false,
            boosted: false,
            can_start: true,
            fraction: 0.0,
            added_at: id,
            size_bytes: Some(100),
        }
    }

    fn running(id: i64, name: &str) -> LineRow {
        LineRow {
            state: TorrentState::Downloading,
            queue_pos: None,
            ..row(id, name)
        }
    }

    fn ep(number: u32) -> String {
        format!("[SubsPlease] Dandadan - {number:02} (1080p)")
    }

    #[test]
    fn the_next_episode_of_each_series_goes_first() {
        let rows = [
            row(1, &ep(21)),
            row(2, &ep(20)),
            row(3, "[SubsPlease] Frieren - 05 (1080p)"),
            row(4, &ep(19)),
        ];
        let plan = Plan::new(&rows, true, MINE);
        assert_eq!(plan.line, vec![4, 3, 2, 1]);
        // Frieren has nothing behind it, so there is nothing to boost it over.
        assert_eq!(plan.boosted, HashSet::from([4]));
        assert_eq!(Plan::new(&rows, false, MINE).line, vec![1, 2, 3, 4]);
        assert!(Plan::new(&rows, false, MINE).boosted.is_empty());
    }

    #[test]
    fn the_next_episode_takes_the_slot_of_a_later_one() {
        let mut rows = vec![running(1, &ep(21)), running(2, &ep(20)), row(3, &ep(19))];
        assert_eq!(Plan::new(&rows, true, MINE).yields, Some(2));
        rows[1].fraction = 0.4;
        assert_eq!(Plan::new(&rows, true, MINE).yields, Some(1));
        assert_eq!(Plan::new(&rows, false, MINE).yields, None);

        // Nearly done, or started by hand: both stay.
        rows[0].fraction = 0.95;
        rows[1].hand_placed = true;
        assert_eq!(Plan::new(&rows, true, MINE).yields, None);
    }

    #[test]
    fn two_next_episodes_do_not_take_slots_from_each_other() {
        let rows = [
            running(1, "[SubsPlease] Frieren - 05 (1080p)"),
            row(2, &ep(19)),
            row(3, &ep(20)),
        ];
        assert_eq!(Plan::new(&rows, true, MINE).yields, None);
    }

    #[test]
    fn a_row_moved_by_hand_stays_where_it_is() {
        let mut rows = vec![row(1, &ep(21)), row(2, &ep(20)), row(3, &ep(19))];
        rows[0].hand_placed = true;
        let plan = Plan::new(&rows, true, MINE);
        assert_eq!(plan.line, vec![1, 3, 2]);
        assert_eq!(plan.boosted, HashSet::from([3]));
    }

    #[test]
    fn priority_beats_boost_and_low_lets_the_others_go() {
        let mut rows = vec![
            row(1, &ep(19)),
            row(2, &ep(20)),
            row(3, "[SubsPlease] Frieren - 05 (1080p)"),
            running(4, "[SubsPlease] Bocchi the Rock - 01 (1080p)"),
        ];
        rows[1].priority = TransferPriority::High;
        rows[2].priority = TransferPriority::Low;
        rows[3].priority = TransferPriority::Low;
        let plan = Plan::new(&rows, false, MINE);
        assert_eq!(plan.line, vec![2, 1, 3]);
        assert_eq!(plan.yields, Some(4));
        rows[3].priority = TransferPriority::Normal;
        assert_eq!(Plan::new(&rows, false, MINE).yields, Some(4));
    }

    #[test]
    fn a_row_without_disk_space_is_not_next() {
        let mut rows = vec![row(1, &ep(19)), row(2, &ep(20)), row(3, &ep(21))];
        rows[0].can_start = false;
        assert_eq!(Plan::new(&rows, true, MINE).boosted, HashSet::from([2]));
    }

    #[test]
    fn seasons_and_volumes_are_kept_apart() {
        let rows = [
            row(1, "[SubsPlease] Frieren S2 - 01 (1080p)"),
            row(2, "[SubsPlease] Frieren - 28 (1080p)"),
        ];
        assert_eq!(Plan::new(&rows, true, MINE).line, vec![2, 1]);

        let manga = ["Berserk v42 (Digital)", "Berserk c370"].map(|name| LineRow {
            mode: Mode::Manga,
            ..row(1, name)
        });
        let [volume, chapter] = manga.map(|row| Unit::of(&row).unwrap());
        assert_ne!(volume.series, chapter.series);
    }

    #[test]
    fn newest_and_smallest_sort_each_mode_on_its_own() {
        let sized = |id: i64, mode: Mode, size: Option<i64>| LineRow {
            mode,
            size_bytes: size,
            ..row(id, &format!("Film {id}"))
        };
        let rows = [
            sized(1, Mode::Anime, Some(300)),
            sized(2, Mode::Manga, Some(900)),
            sized(3, Mode::Anime, None),
            sized(4, Mode::Anime, Some(100)),
            sized(5, Mode::Manga, Some(50)),
        ];
        let anime = |order| QueueOrders {
            anime: order,
            manga: QueueOrder::Manual,
        };
        assert_eq!(Plan::new(&rows, false, MINE).line, vec![1, 2, 3, 4, 5]);
        // Manga rows 2 and 5 keep their places.
        assert_eq!(
            Plan::new(&rows, false, anime(QueueOrder::Newest)).line,
            vec![4, 2, 3, 1, 5]
        );
        assert_eq!(
            Plan::new(&rows, false, anime(QueueOrder::Smallest)).line,
            vec![4, 2, 1, 3, 5]
        );
        let both = QueueOrders {
            anime: QueueOrder::Smallest,
            manga: QueueOrder::Smallest,
        };
        assert_eq!(Plan::new(&rows, false, both).line, vec![4, 5, 1, 3, 2]);
    }

    #[test]
    fn a_sorted_order_moves_hand_placed_rows_too_but_not_past_priority() {
        let rows = [
            LineRow {
                hand_placed: true,
                ..row(1, "Film 1")
            },
            row(2, "Film 2"),
            LineRow {
                priority: TransferPriority::High,
                ..row(3, "Film 3")
            },
            row(4, "Film 4"),
        ];
        let newest = QueueOrders {
            anime: QueueOrder::Newest,
            manga: QueueOrder::Manual,
        };
        // Mine: row 1 stays first, the high one goes ahead of the rest.
        assert_eq!(Plan::new(&rows, false, MINE).line, vec![1, 3, 2, 4]);
        assert_eq!(Plan::new(&rows, false, newest).line, vec![3, 4, 2, 1]);
    }

    #[test]
    fn one_drag_moves_one_row() {
        assert_eq!(moved_by_hand(&[1, 2, 3, 4], &[4, 1, 2, 3]), vec![4]);
        assert_eq!(moved_by_hand(&[1, 2, 3, 4], &[2, 3, 1, 4]), vec![1]);
        assert!(moved_by_hand(&[1, 2, 3], &[1, 2, 3]).is_empty());
        assert!(moved_by_hand(&[], &[1]).is_empty());
    }

    #[test]
    fn a_user_start_stops_the_least_wanted_download() {
        let mut rows = vec![
            running(1, &ep(19)),
            running(2, &ep(20)),
            running(3, "[SubsPlease] Frieren - 05 (1080p)"),
        ];
        assert_eq!(first_to_yield(&rows, true).unwrap().id, 2);
        rows[0].priority = TransferPriority::Low;
        assert_eq!(first_to_yield(&rows, true).unwrap().id, 1);
    }
}
