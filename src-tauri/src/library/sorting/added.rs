//! *Drop to add* (`docs/reference/library.md` §6.13-11): which series the files that are about to come in are of. Said by
//! the same evidence as for a file that is in the library already.

use super::super::layout::UnitKind;
use super::*;
use crate::series::{SeriesCard, card_of, series_columns};

/// A file outside of the library, or one that is in a folder of it.
#[derive(Debug, Clone)]
pub(in crate::library) struct Fresh {
    pub path: String,
    /// The folders below this one can say the series.
    pub base: PathBuf,
    pub size: u64,
    /// It is in a folder of the library.
    pub here: bool,
}

/// One episode, chapter or volume of the drop.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct AddUnit {
    pub kind: &'static str,
    pub number: f64,
    /// The library has a file for it.
    pub have: bool,
}

/// Files of one series, or with one name.
#[derive(Debug, Clone)]
pub(in crate::library) struct Batch {
    pub here: bool,
    /// The name the files say.
    pub title: String,
    pub guess: Option<SeriesCard>,
    pub candidates: Vec<SeriesCandidate>,
    pub units: Vec<AddUnit>,
    /// The files, and the folder of a chapter made of images once.
    pub paths: Vec<String>,
    /// Of each of `paths`.
    pub bytes: u64,
}

/// Who waits for the answer. AniList is asked every two seconds, so a drop with many new series takes a while.
pub(in crate::library) struct Waiting<'a> {
    /// Files looked at, and all of them.
    pub tell: &'a (dyn Fn(usize, usize) + Sync),
    pub goes_on: &'a (dyn Fn() -> bool + Sync),
}

/// Keeps in mind what [`Desk::recognize`] finds.
struct Finds<'a> {
    waiting: &'a Waiting<'a>,
    done: usize,
    total: usize,
    given: HashMap<i64, i64>,
    known: Vec<(String, i64)>,
}

impl Take for Finds<'_> {
    fn at(&mut self, items: &[Item]) {
        if self.goes_on() {
            (self.waiting.tell)(self.done, self.total);
        }
        self.done += items.len();
    }

    fn goes_on(&self) -> bool {
        (self.waiting.goes_on)()
    }

    async fn take(
        &mut self,
        _mode: Mode,
        series_id: i64,
        items: Vec<Item>,
        _told: bool,
    ) -> Result<(), IpcError> {
        for item in items {
            self.known.push((path_key(&item.path), series_id));
            self.given.insert(item.id, series_id);
        }
        Ok(())
    }

    async fn known(&mut self) -> Result<&[(String, i64)], IpcError> {
        Ok(&self.known)
    }
}

/// Files of one series, or with one name: the series, the name they say, and themselves.
type Together = (Option<i64>, String, Vec<Item>);

impl Desk<'_> {
    /// Sorts videos, books and pages into batches. Changes nothing but the series AniList names, which are only stored.
    pub async fn batches(
        &self,
        mode: Mode,
        files: Vec<Fresh>,
        waiting: &Waiting<'_>,
    ) -> Result<Vec<Batch>, IpcError> {
        let mut rows: HashMap<String, Item> = HashMap::new();
        if files.iter().any(|file| file.here) {
            let all = items(self.db, self.roots, true).await?.into_iter();
            rows.extend(all.map(|item| (path_key(&item.path), item)));
        }
        let mut finds = Finds {
            waiting,
            done: 0,
            total: 0,
            given: HashMap::new(),
            known: Vec::new(),
        };
        let (mut all, mut asked) = (Vec::with_capacity(files.len()), Vec::new());
        for (n, file) in files.into_iter().enumerate() {
            let row = rows.remove(&path_key(&file.path)).filter(|_| file.here);
            let here = file.here;
            let item = row.unwrap_or_else(|| fresh_item(mode, -(n as i64) - 1, file));
            if let Some(id) = item.series_id {
                finds.known.push((path_key(&item.path), id));
                finds.given.insert(item.id, id);
            }
            all.push((here, item));
        }
        let mut read = blocking(move || {
            for (_, item) in &mut all {
                if item.id < 0 && is_book(&item.path) {
                    item.inside = inside::look_inside(Path::new(&item.path));
                }
            }
            Ok(all)
        })
        .await?;
        for (_, item) in &read {
            if !finds.given.contains_key(&item.id) {
                asked.push(item.clone());
            }
        }
        if self.infos {
            asked = with_infos(asked).await?;
        }
        finds.total = asked.len();
        self.recognize(asked, None, &mut finds).await?;
        if !(waiting.goes_on)() {
            return Err(IpcError::new("cancelled", "nobody waits for this any more"));
        }

        // Those of one series first, by where they are. The others by the name they say.
        let mut found: BTreeMap<(bool, bool, String), Together> = BTreeMap::new();
        read.sort_by(|a, b| a.1.path.cmp(&b.1.path));
        for (here, item) in read {
            let series = finds.given.get(&item.id).copied();
            let (title, season) = said(&item);
            let key = match series {
                Some(id) => format!("{id}"),
                None => format!("{} {}", normalize_title(&title), season.unwrap_or(1)),
            };
            found
                .entry((here, series.is_none(), key))
                .or_insert_with(|| (series, title, Vec::new()))
                .2
                .push(item);
        }
        let mut batches = Vec::with_capacity(found.len());
        for ((here, ..), (series, title, items)) in found {
            batches.push(self.batch(here, series, title, &items).await?);
        }
        batches.sort_by_cached_key(|batch| {
            let title = batch
                .guess
                .as_ref()
                .map_or(&batch.title, |card| &card.title);
            (batch.here, batch.guess.is_some(), title.to_lowercase())
        });
        Ok(batches)
    }

    async fn batch(
        &self,
        here: bool,
        series: Option<i64>,
        title: String,
        items: &[Item],
    ) -> Result<Batch, IpcError> {
        let guess = match series {
            Some(id) => self.card(id).await?,
            None => None,
        };
        let candidates = items
            .iter()
            .map(|item| {
                let (title, season) = said(item);
                offers(
                    self.db,
                    self.matcher,
                    item,
                    self.matcher.guesses(self.db, item.form(), &title, season),
                )
            })
            .find(|found| !found.is_empty())
            .unwrap_or_default();
        let had: Vec<(String, f64)> = match series {
            Some(id) if !here => self.units_here(id).await?,
            _ => Vec::new(),
        };
        let mut units: Vec<AddUnit> = Vec::new();
        for unit in items.iter().filter_map(|item| item.called().unit) {
            for number in numbers_of(&unit) {
                let kind = unit.kind.as_str();
                if !units
                    .iter()
                    .any(|one| one.kind == kind && one.number == number)
                {
                    let have = had.iter().any(|had| had.0 == kind && had.1 == number);
                    units.push(AddUnit { kind, number, have });
                }
            }
        }
        let rank = |kind: &str| UnitKind::of(kind) != Some(UnitKind::Volume);
        units.sort_by(|a, b| {
            (rank(a.kind), a.kind)
                .cmp(&(rank(b.kind), b.kind))
                .then(a.number.total_cmp(&b.number))
        });
        let mut paths: Vec<String> = Vec::new();
        let mut folders: HashSet<String> = HashSet::new();
        for item in items {
            if !item.page() {
                paths.push(item.path.clone());
            } else if folders.insert(item.folder()) {
                let folder = Path::new(&item.path).parent().unwrap_or(Path::new(""));
                paths.push(folder.to_string_lossy().into_owned());
            }
        }
        Ok(Batch {
            here,
            title,
            guess,
            candidates,
            units,
            paths,
            bytes: items.iter().map(|item| item.size.max(0) as u64).sum(),
        })
    }

    async fn card(&self, id: i64) -> Result<Option<SeriesCard>, IpcError> {
        let row = sqlx::query(concat!(
            "SELECT ",
            series_columns!(),
            " FROM series s WHERE s.id = ?1"
        ))
        .bind(id)
        .fetch_optional(&self.db.reader)
        .await?;
        Ok(row
            .as_ref()
            .map(|row| card_of(row, self.db.main()))
            .transpose()?)
    }

    /// The episodes, chapters and volumes of a series that have a file.
    async fn units_here(&self, series_id: i64) -> Result<Vec<(String, f64)>, IpcError> {
        let units = sqlx::query_as(
            "SELECT DISTINCT u.kind, u.number FROM files f JOIN units first ON first.id = f.unit_id \
             JOIN units u ON u.series_id = first.series_id AND u.kind = first.kind \
               AND u.number BETWEEN first.number AND COALESCE(f.unit_to, first.number) \
             WHERE f.series_id = ?1 AND f.missing_at IS NULL",
        )
        .bind(series_id)
        .fetch_all(&self.db.reader)
        .await?;
        Ok(units)
    }

    /// Remembers which series the user picked for the names of these files. Not when Enten thinks so by itself: there is
    /// nothing to learn from that, and a name in memory wins over what AniList says later.
    pub async fn remember_picks(
        &self,
        mode: Mode,
        files: Vec<Fresh>,
        series_id: i64,
    ) -> Result<(), IpcError> {
        let items: Vec<Item> = blocking(move || {
            let items = files.into_iter().enumerate().map(|(n, file)| {
                let mut item = fresh_item(mode, -(n as i64) - 1, file);
                item.inside = inside::look_inside(Path::new(&item.path));
                item
            });
            Ok(items.collect())
        })
        .await?;
        // A folder outside of the library can be called anything.
        let named: Vec<Item> = items
            .into_iter()
            .filter(|item| !item.called().borrowed)
            .collect();
        for (title, season, form) in names_of(&named) {
            let known = self
                .matcher
                .resolve_title(self.db, None, form, &title, season)
                .await?;
            if known != Some(series_id) {
                self.matcher
                    .remember_pick(self.db, form, &title, season, series_id)
                    .await?;
            }
        }
        Ok(())
    }
}

fn fresh_item(mode: Mode, id: i64, file: Fresh) -> Item {
    let skip = file.base.components().count();
    let below: PathBuf = Path::new(&file.path).components().skip(skip).collect();
    Item {
        id,
        size: file.size as i64,
        origin: "manual".into(),
        series_id: None,
        mode,
        below: below.to_string_lossy().into_owned(),
        root: file.base,
        brought: None,
        inside: None,
        info: None,
        left_out: false,
        path: file.path,
    }
}

/// The name a file goes by, as the user reads it.
fn said(item: &Item) -> (String, Option<u32>) {
    let released = item.brought.as_ref().filter(|_| item.in_unsorted());
    if let Some(named) = released.and_then(|release| release_title(item.mode, &release.name)) {
        return named;
    }
    let called = item.called();
    if !called.key.is_empty() {
        return (called.title, called.season);
    }
    if let Some(above) = called.above {
        return (above.title, above.season);
    }
    let folder = folders_of(&item.below).last().map(|name| name.to_string());
    (folder.unwrap_or_default(), None)
}

fn numbers_of(unit: &UnitRef) -> Vec<f64> {
    // As many as filing writes down.
    const MOST: usize = 400;
    let mut numbers = vec![unit.number];
    let mut next = unit.number.floor() + 1.0;
    while unit.to.is_some_and(|to| next <= to) && numbers.len() < MOST {
        numbers.push(next);
        next += 1.0;
    }
    numbers
}

#[cfg(test)]
mod tests;
