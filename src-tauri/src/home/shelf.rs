//! The library sections (F68). One query reads the mode's library, and each section is a rule over those rows.

use std::cmp::{Ordering, Reverse};
use std::collections::HashMap;
use std::sync::{Arc, LazyLock};

use sqlx::Row;
use sqlx::sqlite::SqliteRow;
use tokio::sync::{Mutex, watch};

use super::data::{card_columns, series_item};
use super::types::{
    FilterSort, FilterStatus, HomeBlockConfig, HomeBlockItem, HomeBlockType, HomeFilter, HomeNote,
    HomeSeed, Section,
};
use crate::db::Db;
use crate::error::IpcError;
use crate::settings::Mode;

/// Minutes of one unit when nothing says how long it is.
pub(super) fn unit_minutes(mode: Mode) -> f64 {
    match mode {
        Mode::Anime => 24.0,
        Mode::Manga => 7.0,
    }
}

/// The unit a mode counts in.
pub fn unit_kind(mode: Mode) -> &'static str {
    match mode {
        Mode::Anime => "episode",
        Mode::Manga => "chapter",
    }
}

/// Chapters in a volume, roughly.
const VOLUME_CHAPTERS: u32 = 9;

/// One library series with what the sections ask about.
#[derive(Debug, Clone, Default)]
pub struct ShelfRow {
    pub card: HomeBlockItem,
    pub status: String,
    pub score: Option<f64>,
    pub year: Option<i64>,
    /// Genres first, then the user's own tags.
    pub genres: Vec<String>,
    /// Length of the series, when it is known.
    pub total: Option<u32>,
    /// Units Enten knows of.
    pub known: u32,
    pub done: u32,
    /// Filler and recaps that are passed over, and not seen.
    pub skipped: u32,
    /// Units begun and not finished.
    pub started: u32,
    /// Unfinished units with a file.
    pub on_disk: u32,
    /// Manga: chapters to the end of the volume being read, when chapters say their volume.
    pub volume_left: Option<u32>,
    pub minutes: Option<f64>,
    pub added_at: i64,
    /// Last watched or read.
    pub touched_at: Option<i64>,
    /// Its place in the plan (`plan_order`).
    pub plan: Option<i64>,
}

impl ShelfRow {
    fn left(&self) -> Option<u32> {
        self.total
            .map(|total| total.saturating_sub(self.done + self.skipped))
    }

    fn begun(&self) -> bool {
        self.done > 0 || self.started > 0
    }

    /// Begun, not put away, and not at the end.
    fn in_progress(&self) -> bool {
        matches!(self.status.as_str(), "current" | "repeating")
            && self.begun()
            && self.left() != Some(0)
    }

    fn progress(&self) -> Option<f64> {
        self.total
            .filter(|&total| total > 0)
            .map(|total| (f64::from(self.done) / f64::from(total)).min(1.0))
    }

    fn has_genre(&self, genre: &str) -> bool {
        self.genres
            .iter()
            .any(|one| one.eq_ignore_ascii_case(genre))
    }

    fn recent(&self) -> i64 {
        self.touched_at.unwrap_or(0).max(self.added_at)
    }

    fn item(&self, note: Option<HomeNote>) -> HomeBlockItem {
        HomeBlockItem {
            progress: self.progress().filter(|_| self.begun()),
            note,
            ..self.card.clone()
        }
    }

    /// How far along it is, or how long it is when it was never begun.
    fn standing(&self) -> Option<HomeNote> {
        match (self.begun(), self.left()) {
            (true, Some(count)) if count > 0 => Some(HomeNote::Left { count }),
            _ => self
                .total
                .or(Some(self.known))
                .filter(|&n| n > 0)
                .map(|count| HomeNote::Length {
                    count,
                    year: self.year,
                }),
        }
    }
}

fn count(row: &SqliteRow, column: &str) -> Result<u32, sqlx::Error> {
    let value: Option<i64> = row.try_get(column)?;
    Ok(value.and_then(|n| u32::try_from(n).ok()).unwrap_or(0))
}

fn words(raw: &str) -> Vec<String> {
    serde_json::from_str(raw).unwrap_or_default()
}

/// What was read last of one library, with the writes that came after it.
struct Kept {
    seen: watch::Receiver<u64>,
    mode: Mode,
    hide18: bool,
    rows: Arc<[ShelfRow]>,
}

/// The library of one mode. `hide18` leaves adult series out.
///
/// Home asks once for each of its sections, all at the same time. The first one reads, the others wait here for its
/// answer, and it stays good until something is written.
pub async fn load(db: &Db, mode: Mode, hide18: bool) -> Result<Arc<[ShelfRow]>, IpcError> {
    static KEPT: LazyLock<Mutex<Vec<Kept>>> = LazyLock::new(Mutex::default);
    let mut kept = KEPT.lock().await;
    // Before the read: a write that lands in between is then one it has not seen.
    let seen = db.written();
    // A database that was closed, and what is not true any more.
    kept.retain(|one| matches!(one.seen.has_changed(), Ok(false)));
    let same =
        |one: &&Kept| one.mode == mode && one.hide18 == hide18 && one.seen.same_channel(&seen);
    if let Some(one) = kept.iter().find(same) {
        return Ok(Arc::clone(&one.rows));
    }
    let rows: Arc<[ShelfRow]> = read(db, mode, hide18).await?.into();
    kept.push(Kept {
        seen,
        mode,
        hide18,
        rows: Arc::clone(&rows),
    });
    Ok(rows)
}

async fn read(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<ShelfRow>, IpcError> {
    let mut conn = db.reader.acquire().await?;
    let rows = sqlx::query(concat!(
        "SELECT ",
        card_columns!(),
        ", s.season_year, s.total_units, json_extract(s.metadata_json, '$.genres') AS genres, \
           li.list_status, li.score, li.tags, li.added_at, po.position AS plan, \
           u.known, u.done, u.skipped, u.started, u.on_disk, u.seconds, u.touched_at, vl.chapters AS volume_left \
         FROM library_items li \
         JOIN series s ON s.id = li.series_id \
         LEFT JOIN plan_order po ON po.series_id = s.id \
         LEFT JOIN ( \
           SELECT un.series_id, COUNT(*) AS known, SUM(COALESCE(p.completed, 0)) AS done, \
                  SUM(COALESCE(p.completed, 0) = 0 AND un.id IN (SELECT unit_id FROM skipped)) AS skipped, \
                  SUM(COALESCE(p.completed, 0) = 0 AND COALESCE(p.fraction, 0) > 0) AS started, \
                  SUM(COALESCE(p.completed, 0) = 0 AND EXISTS ( \
                    SELECT 1 FROM files f WHERE f.unit_id = un.id AND f.superseded_by IS NULL AND f.missing_at IS NULL)) AS on_disk, \
                  AVG(un.duration_s) AS seconds, MAX(p.updated_at) AS touched_at \
           FROM units un JOIN series us ON us.id = un.series_id LEFT JOIN progress p ON p.unit_id = un.id \
           WHERE us.mode = ?1 AND un.kind = ?2 \
           GROUP BY un.series_id \
         ) u ON u.series_id = s.id \
         LEFT JOIN ( \
           SELECT series_id, chapters, MIN(volume) FROM ( \
             SELECT v.series_id, v.volume, COUNT(*) AS chapters \
             FROM units v JOIN series vs ON vs.id = v.series_id LEFT JOIN progress q ON q.unit_id = v.id \
             WHERE ?1 = 'manga' AND vs.mode = ?1 AND v.kind = ?2 AND v.volume IS NOT NULL AND COALESCE(q.completed, 0) = 0 \
             GROUP BY v.series_id, v.volume) \
           GROUP BY series_id \
         ) vl ON vl.series_id = s.id \
         WHERE s.mode = ?1 AND li.deleted_at IS NULL \
           AND NOT (?3 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled)",
    ))
    .bind(mode.as_str())
    .bind(unit_kind(mode))
    .bind(hide18)
    .fetch_all(&mut *conn)
    .await?;

    rows.iter()
        .map(|row| {
            let mut genres = row
                .try_get::<Option<String>, _>("genres")?
                .map(|raw| words(&raw))
                .unwrap_or_default();
            for tag in words(&row.try_get::<String, _>("tags")?) {
                if !genres.iter().any(|one| one.eq_ignore_ascii_case(&tag)) {
                    genres.push(tag);
                }
            }
            Ok(ShelfRow {
                card: series_item(row)?,
                status: row.try_get("list_status")?,
                score: row.try_get("score")?,
                year: row.try_get("season_year")?,
                genres,
                total: Some(count(row, "total_units")?).filter(|&n| n > 0),
                known: count(row, "known")?,
                done: count(row, "done")?,
                skipped: count(row, "skipped")?,
                started: count(row, "started")?,
                on_disk: count(row, "on_disk")?,
                volume_left: Some(count(row, "volume_left")?).filter(|&n| n > 0),
                minutes: row
                    .try_get::<Option<f64>, _>("seconds")?
                    .map(|seconds| seconds / 60.0),
                added_at: row.try_get("added_at")?,
                touched_at: row.try_get("touched_at")?,
                plan: row.try_get("plan")?,
            })
        })
        .collect()
}

/// Rows that pass `keep`, in the order of `key`. Titles break a tie, so the order never flickers.
fn sorted<K: Ord>(
    rows: &[ShelfRow],
    keep: impl Fn(&ShelfRow) -> bool,
    key: impl Fn(&ShelfRow) -> K,
) -> Vec<&ShelfRow> {
    let mut picked: Vec<&ShelfRow> = rows.iter().filter(|row| keep(row)).collect();
    picked.sort_by(|a, b| {
        key(a)
            .cmp(&key(b))
            .then_with(|| a.card.title.cmp(&b.card.title))
    });
    picked
}

/// The best liked first; a series without a score comes after every one with.
fn by_liking(a: &ShelfRow, b: &ShelfRow) -> Ordering {
    let score = |row: &ShelfRow| row.score.unwrap_or(-1.0);
    score(b)
        .total_cmp(&score(a))
        .then_with(|| b.recent().cmp(&a.recent()))
        .then_with(|| a.card.title.cmp(&b.card.title))
}

/// The library's genres and tags, the most common first.
pub fn genres(rows: &[ShelfRow]) -> Vec<String> {
    let mut seen: HashMap<String, (String, usize)> = HashMap::new();
    for genre in rows.iter().flat_map(|row| &row.genres) {
        seen.entry(genre.to_lowercase())
            .or_insert_with(|| (genre.clone(), 0))
            .1 += 1;
    }
    let mut out: Vec<(String, usize)> = seen.into_values().collect();
    out.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    out.into_iter().map(|(genre, _)| genre).collect()
}

/// Series to start *Because you liked* from: begun ones that have genres to compare.
fn seed_rows(rows: &[ShelfRow]) -> Vec<&ShelfRow> {
    let mut picked: Vec<&ShelfRow> = rows
        .iter()
        .filter(|row| {
            !row.genres.is_empty()
                && row.status != "dropped"
                && (row.begun() || row.status == "completed")
        })
        .collect();
    picked.sort_by(|a, b| by_liking(a, b));
    picked
}

pub fn seeds(rows: &[ShelfRow]) -> Vec<HomeSeed> {
    seed_rows(rows)
        .into_iter()
        .filter_map(|row| {
            Some(HomeSeed {
                series_id: row.card.series_id?,
                title: row.card.title.clone(),
            })
        })
        .collect()
}

fn tonight(row: &ShelfRow, mode: Mode) -> (u32, u32) {
    let most = match mode {
        Mode::Anime => 2,
        Mode::Manga => 4,
    };
    let count = row.left().unwrap_or(most).clamp(1, most);
    let minutes = f64::from(count) * row.minutes.unwrap_or_else(|| unit_minutes(mode));
    (count, minutes.round() as u32)
}

fn to_finale(row: &ShelfRow) -> Option<u32> {
    row.volume_left.or_else(|| row.left())
}

fn because(rows: &[ShelfRow], config: &HomeBlockConfig) -> Section {
    let offered = seed_rows(rows);
    // The seed may have left the library, or none was picked yet: the best liked one stands in.
    let Some(seed) = offered
        .iter()
        .find(|row| row.card.series_id == config.seed_series_id)
        .or_else(|| offered.first())
    else {
        return Section::default();
    };
    let shared = |row: &ShelfRow| -> Vec<String> {
        row.genres
            .iter()
            .filter(|genre| seed.has_genre(genre))
            .cloned()
            .collect()
    };
    let mut near: Vec<(&ShelfRow, Vec<String>)> = rows
        .iter()
        .filter(|row| {
            row.card.series_id != seed.card.series_id
                && !matches!(row.status.as_str(), "completed" | "dropped")
        })
        .map(|row| (row, shared(row)))
        .filter(|(_, genres)| !genres.is_empty())
        .collect();
    near.sort_by(|(a, x), (b, y)| y.len().cmp(&x.len()).then_with(|| by_liking(a, b)));
    let items = near
        .into_iter()
        .map(|(row, genres)| row.item(Some(HomeNote::Shares { genres })))
        .collect();
    Section {
        about: Some(seed.card.title.clone()),
        ..Section::cut(items, config.limit)
    }
}

fn custom(rows: &[ShelfRow], filter: &HomeFilter) -> Vec<HomeBlockItem> {
    let genre = filter.genre.as_deref().map(str::trim).unwrap_or("");
    let mut picked: Vec<&ShelfRow> = rows
        .iter()
        .filter(|row| match filter.status {
            FilterStatus::Any => true,
            FilterStatus::Active => matches!(row.status.as_str(), "current" | "repeating"),
            FilterStatus::Planned => row.status == "planning",
            FilterStatus::Completed => row.status == "completed",
        })
        .filter(|row| genre.is_empty() || row.has_genre(genre))
        .filter(|row| {
            filter
                .min_year
                .is_none_or(|min| row.year.is_some_and(|year| year >= min))
        })
        .filter(|row| !filter.unwatched_only || !row.begun())
        .collect();
    picked.sort_by(|a, b| {
        let titles = || {
            a.card
                .title
                .to_lowercase()
                .cmp(&b.card.title.to_lowercase())
        };
        match filter.sort {
            FilterSort::Recent => b.recent().cmp(&a.recent()),
            FilterSort::Title => Ordering::Equal,
            FilterSort::Year => b.year.cmp(&a.year),
            FilterSort::Progress => {
                let done = |row: &ShelfRow| row.progress().unwrap_or(0.0);
                done(b).total_cmp(&done(a))
            }
        }
        .then_with(titles)
    });
    picked
        .into_iter()
        .map(|row| row.item(row.standing()))
        .collect()
}

/// What *Pick for me* draws from: what you planned or are in the middle of, shuffled by `seed` so a large library is not cut to the same few.
pub fn to_pick(rows: &[ShelfRow], seed: u64) -> Vec<HomeBlockItem> {
    let shuffled = |row: &ShelfRow| {
        let id = row.card.series_id.unwrap_or(0).unsigned_abs();
        // splitmix64: neighbours in the library end up far apart.
        let mut x = id.wrapping_add(seed).wrapping_mul(0x9E37_79B9_7F4A_7C15);
        x = (x ^ (x >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        x ^ (x >> 27)
    };
    sorted(
        rows,
        |row| {
            matches!(row.status.as_str(), "planning" | "current" | "repeating")
                && row.left() != Some(0)
        },
        shuffled,
    )
    .into_iter()
    .map(|row| row.item(row.standing()))
    .collect()
}

/// What a library section shows. `None` for a type that is not read from the library.
pub fn section(
    rows: &[ShelfRow],
    kind: HomeBlockType,
    config: &HomeBlockConfig,
    mode: Mode,
) -> Option<Section> {
    let picked: Vec<HomeBlockItem> = match kind {
        // The user's order, the same as on Search. One without a place comes after, the first planned first.
        HomeBlockType::PlanList => sorted(
            rows,
            |row| row.status == "planning",
            |row| (row.plan.unwrap_or(i64::MAX), row.added_at),
        )
        .into_iter()
        .map(|row| row.item(row.standing()))
        .collect(),
        HomeBlockType::RecentlyAdded => sorted(rows, |_| true, |row| Reverse(row.added_at))
            .into_iter()
            .map(|row| row.item(Some(HomeNote::Added { at: row.added_at })))
            .collect(),
        HomeBlockType::AlmostDone => sorted(
            rows,
            |row| {
                row.in_progress()
                    && row
                        .left()
                        .zip(row.total)
                        .is_some_and(|(left, total)| left <= (total / 4).max(4))
            },
            ShelfRow::left,
        )
        .into_iter()
        .map(|row| row.item(row.standing()))
        .collect(),
        HomeBlockType::Tonight30 => sorted(rows, ShelfRow::in_progress, |row| {
            (tonight(row, mode).1, row.left().unwrap_or(u32::MAX))
        })
        .into_iter()
        .map(|row| {
            let (count, minutes) = tonight(row, mode);
            row.item(Some(HomeNote::Tonight { count, minutes }))
        })
        .collect(),
        HomeBlockType::FinaleSoon => sorted(
            rows,
            |row| row.in_progress() && to_finale(row).is_some_and(|left| (1..=3).contains(&left)),
            to_finale,
        )
        .into_iter()
        .map(|row| row.item(to_finale(row).map(|count| HomeNote::Finale { count })))
        .collect(),
        HomeBlockType::ReadyOffline => {
            sorted(rows, |row| row.on_disk > 0, |row| Reverse(row.on_disk))
                .into_iter()
                .map(|row| row.item(Some(HomeNote::OnDisk { count: row.on_disk })))
                .collect()
        }
        HomeBlockType::UnreadVolumes => {
            let least = match mode {
                Mode::Anime => 6,
                Mode::Manga => VOLUME_CHAPTERS,
            };
            sorted(rows, |row| row.on_disk >= least, |row| Reverse(row.on_disk))
                .into_iter()
                .map(|row| {
                    row.item(Some(HomeNote::Unread {
                        count: row.on_disk,
                        volumes: (mode == Mode::Manga).then_some(row.on_disk / VOLUME_CHAPTERS),
                    }))
                })
                .collect()
        }
        HomeBlockType::ByGenre => {
            // Until one is picked, the genre the library has most of.
            let genre = config
                .genre
                .clone()
                .filter(|genre| !genre.trim().is_empty())
                .or_else(|| genres(rows).into_iter().next())?;
            let mut found: Vec<&ShelfRow> =
                rows.iter().filter(|row| row.has_genre(&genre)).collect();
            found.sort_by(|a, b| by_liking(a, b));
            let items = found
                .into_iter()
                .map(|row| row.item(row.standing()))
                .collect();
            return Some(Section {
                about: Some(genre),
                ..Section::cut(items, config.limit)
            });
        }
        HomeBlockType::BecauseYou => return Some(because(rows, config)),
        HomeBlockType::CustomFilter => custom(rows, &config.filter.clone().unwrap_or_default()),
        _ => return None,
    };
    Some(Section::cut(picked, config.limit))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(id: i64, title: &str, status: &str, done: u32, total: u32) -> ShelfRow {
        ShelfRow {
            card: HomeBlockItem {
                series_id: Some(id),
                title: title.into(),
                ..HomeBlockItem::default()
            },
            status: status.into(),
            total: Some(total).filter(|&n| n > 0),
            done,
            added_at: id,
            ..ShelfRow::default()
        }
    }

    fn show(rows: &[ShelfRow], kind: HomeBlockType, mode: Mode) -> Vec<(String, Option<HomeNote>)> {
        show_with(rows, kind, &HomeBlockConfig::for_type(kind), mode)
    }

    fn show_with(
        rows: &[ShelfRow],
        kind: HomeBlockType,
        config: &HomeBlockConfig,
        mode: Mode,
    ) -> Vec<(String, Option<HomeNote>)> {
        section(rows, kind, config, mode)
            .unwrap()
            .items
            .into_iter()
            .map(|item| (item.title, item.note))
            .collect()
    }

    fn titles(found: Vec<(String, Option<HomeNote>)>) -> Vec<String> {
        found.into_iter().map(|(title, _)| title).collect()
    }

    /// `home.md`: in progress with at most max(4, 25 %) units left, the fewest first.
    #[test]
    fn almost_done_counts_what_is_left() {
        let rows = [
            row(1, "Four of twelve left", "current", 8, 12),
            row(2, "Five of twelve left", "current", 7, 12),
            row(3, "A quarter of a long one", "current", 75, 100),
            row(4, "One left", "repeating", 11, 12),
            row(5, "Finished", "current", 12, 12),
            row(6, "Put away", "paused", 11, 12),
            row(7, "Not begun", "current", 0, 3),
            row(8, "Length not known", "current", 30, 0),
        ];
        let found = show(&rows, HomeBlockType::AlmostDone, Mode::Anime);
        let left = |count| Some(HomeNote::Left { count });
        assert_eq!(
            found,
            [
                ("One left".to_string(), left(1)),
                ("Four of twelve left".to_string(), left(4)),
                ("A quarter of a long one".to_string(), left(25)),
            ]
        );
    }

    #[test]
    fn tonight_fits_half_an_hour_and_starts_with_the_shortest() {
        let mut short = row(1, "Shorts", "current", 1, 12);
        short.minutes = Some(5.0);
        let rows = [
            row(2, "Two more", "current", 5, 12),
            row(3, "The last one", "current", 11, 12),
            short,
        ];
        let note = |count, minutes| Some(HomeNote::Tonight { count, minutes });
        assert_eq!(
            show(&rows, HomeBlockType::Tonight30, Mode::Anime),
            [
                ("Shorts".to_string(), note(2, 10)),
                ("The last one".to_string(), note(1, 24)),
                ("Two more".to_string(), note(2, 48)),
            ]
        );
        let manga = [row(1, "Long manga", "current", 30, 0)];
        assert_eq!(
            show(&manga, HomeBlockType::Tonight30, Mode::Manga)[0].1,
            note(4, 28)
        );
    }

    #[test]
    fn a_finale_is_three_units_away_and_a_volume_counts_first() {
        let mut volume = row(1, "End of the volume", "current", 40, 200);
        volume.volume_left = Some(2);
        let rows = [
            volume,
            row(2, "Season end", "current", 11, 12),
            row(3, "Too far", "current", 5, 12),
        ];
        let note = |count| Some(HomeNote::Finale { count });
        assert_eq!(
            show(&rows, HomeBlockType::FinaleSoon, Mode::Manga),
            [
                ("Season end".to_string(), note(1)),
                ("End of the volume".to_string(), note(2)),
            ]
        );
    }

    #[test]
    fn the_plan_is_in_the_users_order() {
        let at = |id, plan| ShelfRow {
            plan,
            ..row(id, &format!("{id}"), "planning", 0, 12)
        };
        let rows = [at(1, None), at(2, Some(4)), at(3, Some(1)), at(4, None)];
        let found = titles(show(&rows, HomeBlockType::PlanList, Mode::Anime));
        assert_eq!(found, ["3", "2", "1", "4"]);
    }

    #[test]
    fn batches_and_volumes_need_enough_on_disk() {
        let on_disk = |id, title: &str, n| ShelfRow {
            on_disk: n,
            ..row(id, title, "planning", 0, 0)
        };
        let rows = [
            on_disk(1, "Three volumes", 27),
            on_disk(2, "Eight", 8),
            on_disk(3, "None", 0),
        ];
        assert_eq!(
            show(&rows, HomeBlockType::UnreadVolumes, Mode::Manga),
            [(
                "Three volumes".to_string(),
                Some(HomeNote::Unread {
                    count: 27,
                    volumes: Some(3)
                })
            )]
        );
        assert_eq!(
            titles(show(&rows, HomeBlockType::UnreadVolumes, Mode::Anime)),
            ["Three volumes", "Eight"]
        );
        assert_eq!(
            titles(show(&rows, HomeBlockType::ReadyOffline, Mode::Anime)),
            ["Three volumes", "Eight"]
        );
    }

    #[test]
    fn genre_and_because_you_work_before_anything_is_picked() {
        let with = |mut one: ShelfRow, genres: &[&str], score| {
            one.genres = genres.iter().map(|genre| genre.to_string()).collect();
            one.score = score;
            one
        };
        let rows = [
            with(
                row(1, "Liked", "completed", 12, 12),
                &["Drama", "Fantasy"],
                Some(9.5),
            ),
            with(
                row(2, "Near", "planning", 0, 12),
                &["Fantasy", "drama"],
                None,
            ),
            with(
                row(3, "Less near", "current", 2, 12),
                &["Fantasy", "Action"],
                Some(8.0),
            ),
            with(row(4, "Far", "planning", 0, 12), &["Comedy"], None),
            with(
                row(5, "Dropped", "dropped", 1, 12),
                &["Drama", "Fantasy"],
                Some(2.0),
            ),
        ];
        assert_eq!(genres(&rows)[..2], ["Fantasy", "Drama"]);

        let config = HomeBlockConfig::for_type(HomeBlockType::ByGenre);
        let fantasy = section(&rows, HomeBlockType::ByGenre, &config, Mode::Anime).unwrap();
        assert_eq!(fantasy.about.as_deref(), Some("Fantasy"));
        assert_eq!(fantasy.total, 4);

        let mut config = HomeBlockConfig::for_type(HomeBlockType::BecauseYou);
        let because = section(&rows, HomeBlockType::BecauseYou, &config, Mode::Anime).unwrap();
        assert_eq!(because.about.as_deref(), Some("Liked"));
        assert_eq!(
            because
                .items
                .iter()
                .map(|item| item.title.as_str())
                .collect::<Vec<_>>(),
            ["Near", "Less near"]
        );
        config.seed_series_id = Some(3);
        let because = section(&rows, HomeBlockType::BecauseYou, &config, Mode::Anime).unwrap();
        assert_eq!(because.about.as_deref(), Some("Less near"));
        assert_eq!(because.items[0].title, "Near");
    }

    #[test]
    fn a_custom_filter_narrows_sorts_and_counts_before_the_limit() {
        let year = |mut one: ShelfRow, year| {
            one.year = Some(year);
            one
        };
        let rows = [
            year(row(1, "b old", "completed", 12, 12), 2009),
            year(row(2, "a new", "completed", 24, 24), 2024),
            year(row(3, "c newer", "completed", 1, 1), 2025),
            year(row(4, "planned", "planning", 0, 12), 2025),
        ];
        let mut config = HomeBlockConfig::for_type(HomeBlockType::CustomFilter);
        config.limit = 1;
        config.filter = Some(HomeFilter {
            status: FilterStatus::Completed,
            min_year: Some(2010),
            sort: FilterSort::Year,
            ..HomeFilter::default()
        });
        let found = section(&rows, HomeBlockType::CustomFilter, &config, Mode::Anime).unwrap();
        assert_eq!((found.items.len(), found.total), (1, 2));
        assert_eq!(found.items[0].title, "c newer");

        config.limit = 6;
        config.filter = Some(HomeFilter {
            unwatched_only: true,
            ..HomeFilter::default()
        });
        assert_eq!(
            titles(show_with(
                &rows,
                HomeBlockType::CustomFilter,
                &config,
                Mode::Anime
            )),
            ["planned"]
        );
    }

    /// The query itself: progress, files, tags, the volume being read, and only this mode's live library.
    #[tokio::test]
    async fn the_shelf_reads_the_library_as_it_is() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                for sql in [
                    "INSERT INTO series (id, mode, title_romaji, title_english, total_units, metadata_json, created_at, updated_at) VALUES \
                     (1, 'manga', 'Romaji', 'English', 30, '{\"genres\":[\"Drama\"]}', 0, 0), \
                     (2, 'manga', 'Bare', NULL, NULL, NULL, 0, 0), \
                     (3, 'anime', 'Other mode', NULL, 12, NULL, 0, 0), \
                     (4, 'manga', 'Removed', NULL, 12, NULL, 0, 0), (5, 'manga', 'Adult', NULL, 12, '{\"adult\":true}', 0, 0)",
                    "INSERT INTO library_items (series_id, tags, added_at, updated_at, deleted_at) VALUES \
                     (1, '[\"cosy\",\"drama\"]', 5, 0, NULL), (2, '[]', 6, 0, NULL), (3, '[]', 7, 0, NULL), (4, '[]', 8, 0, 9), (5, '[]', 9, 0, NULL)",
                    "INSERT INTO plan_order (series_id, position) VALUES (2, 3)",
                    "INSERT INTO units (id, series_id, kind, number, volume, duration_s) VALUES \
                     (1, 1, 'chapter', 1, 1, NULL), (2, 1, 'chapter', 2, 1, NULL), (3, 1, 'chapter', 3, 1, NULL), \
                     (4, 1, 'chapter', 4, 2, NULL), (5, 1, 'volume', 1, NULL, NULL)",
                    "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (1, 1, 1, 100), (2, 0.5, 0, 200)",
                    "INSERT INTO files (id, path, size_bytes, mtime, unit_id, seen_at) VALUES \
                     (1, 'a', 1, 0, 1, 0), (2, 'b', 1, 0, 2, 0), (3, 'c', 1, 0, 3, 0), (4, 'd', 1, 0, 3, 0)",
                    "UPDATE files SET superseded_by = 4 WHERE id = 3",
                    "INSERT INTO files (id, path, size_bytes, mtime, unit_id, seen_at, missing_at) VALUES (5, 'gone', 1, 0, 4, 0, 1)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();

        let kept = load(&db, Mode::Manga, true).await.unwrap();
        let mut rows = kept.to_vec();
        rows.sort_by_key(|row| row.card.series_id);
        assert_eq!(rows.len(), 2);
        let first = &rows[0];
        assert_eq!(first.card.title, "English");
        assert_eq!(first.card.romaji.as_deref(), Some("Romaji"));
        assert_eq!(first.genres, ["Drama", "cosy"]);
        assert_eq!((first.known, first.done, first.started), (4, 1, 1));
        assert_eq!(first.on_disk, 2);
        assert_eq!(first.volume_left, Some(2));
        assert_eq!(first.touched_at, Some(200));
        let bare = &rows[1];
        assert_eq!((bare.total, bare.known, bare.volume_left), (None, 0, None));
        assert_eq!((bare.touched_at, bare.plan), (None, Some(3)));

        // Nothing was written since: the same answer, and not read again. A write ends that.
        let again = load(&db, Mode::Manga, true).await.unwrap();
        assert!(Arc::ptr_eq(&kept, &again));
        assert_eq!(load(&db, Mode::Manga, false).await.unwrap().len(), 3);
        let gone = sqlx::query("UPDATE library_items SET deleted_at = 1 WHERE series_id = 2");
        db.execute(crate::db::Priority::User, gone).await.unwrap();
        assert_eq!(load(&db, Mode::Manga, true).await.unwrap().len(), 1);
        assert_eq!(load(&db, Mode::Manga, false).await.unwrap().len(), 2);
    }
}
