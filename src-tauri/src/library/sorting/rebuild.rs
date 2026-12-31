//! *Rebuild library* (`docs/reference/library.md` §6.13-8): the files of a mode are read again as if they were new. All of
//! it is worked out first and written at once, so stopping it leaves the library as it was.
//!
//! What the library already says of a file is no evidence, or an old mistake would hold itself up. Not even the info file
//! that Enten wrote from it. What the user picked is, and so is the place a download was filed in.

use std::collections::hash_map::Entry;

use super::super::filing::blocking;
use super::super::inside::{look_inside, name_chapters};
use super::super::job::{Found, Left, Meter, Spot};
use super::super::scan::is_there;
use super::*;
use crate::series::complete_units_of;
use crate::trackers::ids::anilist_id_sql;

/// Files that are opened before the page hears of it.
const CHUNK: usize = 32;

/// What it would do.
pub(in crate::library) struct Plan {
    changes: Vec<Change>,
    /// Of another series or episode, by the first file of each.
    moved: Vec<(i64, Left)>,
    /// They have the series they had, because nothing said it again.
    pub kept: Vec<Left>,
    /// The user's own titles that info files know: series, title and AniList id.
    titles: Vec<(i64, String, i64)>,
    /// Names an info file gave a series for.
    told: Vec<(String, i64)>,
    /// Folders that are not connected.
    pub away: Vec<PathBuf>,
}

struct Change {
    id: i64,
    path: String,
    was: Option<i64>,
    now: i64,
    unit: NewUnit,
    /// Only what its name says now. The rest is still true: the name of the release said it.
    quality: Option<String>,
    /// What the file says inside, when it could be opened.
    inside: Option<String>,
}

#[derive(Clone, Copy)]
enum NewUnit {
    /// Its name has no number, which is no reason to forget the one it has.
    Same,
    Is(Option<UnitRef>),
}

/// The unit of a file, as its row says.
struct OldUnit {
    kind: String,
    number: f64,
    to: Option<f64>,
}

impl OldUnit {
    fn is(&self, unit: &UnitRef) -> bool {
        self.kind == unit.kind.as_str() && self.number == unit.number && self.to == unit.to
    }
}

/// Keeps in mind what [`Desk::recognize`] finds.
struct Finds<'a> {
    meter: &'a Meter,
    /// Series by file.
    given: HashMap<i64, i64>,
    unanswered: HashSet<i64>,
    known: Vec<(String, i64)>,
    titles: Vec<(i64, String, i64)>,
    told: Vec<(String, i64)>,
}

impl Take for Finds<'_> {
    fn at(&mut self, items: &[Item]) {
        let name = items.first().map(|item| base_of(&thing(item)).to_string());
        let count = things(items);
        self.meter.count(|job| {
            job.done += count;
            job.name = name;
        });
    }

    async fn take(
        &mut self,
        _mode: Mode,
        series_id: i64,
        items: Vec<Item>,
        told: bool,
    ) -> Result<(), IpcError> {
        if told {
            let names = keys_of(&items).into_iter();
            self.told.extend(names.map(|name| (name, series_id)));
        }
        let titled = items.iter().filter_map(|item| item.info.as_ref());
        if let Some((title, anilist)) = titled
            .filter_map(|info| Some((info.title.clone()?, info.anilist)))
            .next()
        {
            self.titles.push((series_id, title, anilist));
        }
        for item in items {
            self.known.push((path_key(&item.path), series_id));
            self.given.insert(item.id, series_id);
        }
        Ok(())
    }

    fn unanswered(&mut self, items: Vec<Item>) {
        self.unanswered.extend(items.iter().map(|item| item.id));
    }

    async fn known(&mut self) -> Result<&[(String, i64)], IpcError> {
        Ok(&self.known)
    }
}

/// A chapter made of images is one thing: its folder.
fn thing(item: &Item) -> String {
    let folder = Path::new(&item.path).parent().filter(|_| item.page());
    folder.map_or_else(
        || item.path.clone(),
        |folder| folder.to_string_lossy().into_owned(),
    )
}

fn things(items: &[Item]) -> usize {
    let all: HashSet<String> = items.iter().map(|item| path_key(&thing(item))).collect();
    all.len()
}

impl Desk<'_> {
    /// Changes nothing but the series AniList names, which are only stored. `folder_offline` when no folder of the mode
    /// is connected.
    pub async fn plan_rebuild(&self, mode: Mode, meter: &Meter) -> Result<Plan, IpcError> {
        let mut all = items(self.db, self.roots, true).await?;
        all.retain(|item| item.mode == mode);
        let away = self.away(mode, &all).await?;
        let worth = worth_sorting(&all);

        let mut finds = Finds {
            meter,
            given: HashMap::new(),
            unanswered: HashSet::new(),
            known: Vec::new(),
            titles: Vec::new(),
            told: Vec::new(),
        };
        let (mut mains, mut beside) = (Vec::new(), Vec::new());
        for (item, worth) in all.into_iter().zip(worth) {
            // qBittorrent's say their series themselves, and what waits in *Unsorted* has to move: that is for later.
            let not_now = item.root.as_os_str().is_empty()
                || away.contains(&item.root)
                || item.origin == "import" && item.series_id.is_some()
                || item.in_unsorted() && item.series_id.is_none();
            match item.series_id {
                Some(id) if not_now => finds.known.push((path_key(&item.path), id)),
                _ if not_now => {}
                _ if worth => mains.push(item),
                Some(_) => beside.push(item),
                None => {}
            }
        }
        let total = things(&mains);
        meter.say(|job| job.total = total);

        let (mut mains, read) = read_inside(mains, meter).await?;
        if self.infos {
            mains = with_infos(mains).await?;
            let ids = self.anilist_ids(mode).await?;
            for item in &mut mains {
                let has = item.series_id.and_then(|id| ids.get(&id));
                if item.info.as_ref().map(|info| info.anilist) == has.copied() {
                    item.info = None;
                }
            }
        }

        let remembered = SeriesMatcher::remembered(self.db, mode).await?;
        let mut names = Names::default();
        let mut places: HashMap<i64, Place> = HashMap::new();
        let mut asked = Vec::new();
        let mut settled = Vec::new();
        for item in &mains {
            let Some(id) = item.series_id else {
                asked.push(item.clone());
                continue;
            };
            let picked = keys_of(std::slice::from_ref(item)).into_iter().any(|name| {
                // A novel could be picked before its words were kept apart.
                let plain = Form::words(&name).to_owned();
                remembered.contains(&(plain, id)) || remembered.contains(&(name, id))
            });
            let place = match (&item.brought, names.of(self.db, id).await?) {
                (Some(release), Some(series)) => placed(item, release, series, self.naming),
                _ => None,
            };
            let filed = place.is_some();
            if let Some(place) = place {
                places.insert(item.id, place);
            }
            if picked || filed {
                settled.push(item.clone());
                finds.given.insert(item.id, id);
                finds.known.push((path_key(&item.path), id));
            } else {
                asked.push(item.clone());
            }
        }
        let count = things(&settled);
        meter.count(|job| job.done += count);
        self.recognize(asked, None, &mut finds).await?;

        let mut plan = Plan {
            changes: Vec::new(),
            moved: Vec::new(),
            kept: Vec::new(),
            titles: std::mem::take(&mut finds.titles),
            told: std::mem::take(&mut finds.told),
            away,
        };
        self.work_out(&mut plan, mains, beside, &read, &finds, &places, &mut names)
            .await?;
        Ok(plan)
    }

    async fn away(&self, mode: Mode, all: &[Item]) -> Result<Vec<PathBuf>, IpcError> {
        let roots: Vec<(PathBuf, bool)> = self
            .roots
            .iter()
            .filter(|root| root.mode == mode)
            .map(|root| {
                let known = all.iter().any(|item| item.root == root.path);
                (root.path.clone(), known)
            })
            .collect();
        let count = roots.len();
        let away: Vec<PathBuf> = blocking(move || {
            let away = roots
                .into_iter()
                .filter(|(path, known)| !is_there(path, *known));
            Ok(away.map(|(path, _)| path).collect())
        })
        .await?;
        if count > 0 && away.len() == count {
            return Err(IpcError::new(
                "folder_offline",
                "the folders of the library cannot be reached",
            ));
        }
        Ok(away)
    }

    async fn anilist_ids(&self, mode: Mode) -> Result<HashMap<i64, i64>, IpcError> {
        let rows: Vec<(i64, i64)> = sqlx::query_as(concat!(
            "SELECT s.id, ",
            anilist_id_sql!("s"),
            " FROM series s WHERE s.mode = ?1 AND ",
            anilist_id_sql!("s"),
            " IS NOT NULL",
        ))
        .bind(mode.as_str())
        .fetch_all(&self.db.reader)
        .await?;
        Ok(rows.into_iter().collect())
    }

    async fn old_units(&self) -> Result<HashMap<i64, OldUnit>, IpcError> {
        let rows: Vec<(i64, String, f64, Option<f64>)> = sqlx::query_as(
            "SELECT f.id, u.kind, u.number, f.unit_to FROM files f JOIN units u ON u.id = f.unit_id",
        )
        .fetch_all(&self.db.reader)
        .await?;
        Ok(rows
            .into_iter()
            .map(|(id, kind, number, to)| (id, OldUnit { kind, number, to }))
            .collect())
    }

    /// Turns what was found into what is written, and what is said about it.
    #[allow(clippy::too_many_arguments)] // all of it is one step of the plan
    async fn work_out(
        &self,
        plan: &mut Plan,
        mains: Vec<Item>,
        beside: Vec<Item>,
        read: &HashMap<i64, String>,
        finds: &Finds<'_>,
        places: &HashMap<i64, Place>,
        names: &mut Names,
    ) -> Result<(), IpcError> {
        let old = self.old_units().await?;
        let rules = merging::rules(self.db).await?;
        let now = |item: &Item| finds.given.get(&item.id).copied().or(item.series_id);
        // As in `link`: a film is the only file of its series that has no number.
        let mut films: HashMap<i64, usize> = HashMap::new();
        for item in &mains {
            if let Some(id) = now(item)
                && is_main(item.mode, &item.path)
                && item.called().whole
            {
                *films.entry(id).or_default() += 1;
            }
        }

        let mut said: HashSet<String> = HashSet::new();
        let mut followed: HashMap<String, Vec<(String, i64, NewUnit)>> = HashMap::new();
        for item in &mains {
            let Some(id) = now(item) else { continue };
            let single = names.of(self.db, id).await?.is_some_and(|s| s.single);
            let given = finds.given.contains_key(&item.id);
            // What was put into another series is no other series, and its name has the number it had before.
            let joined = item.series_id.filter(|held| {
                rules.parts_of(*held).any(|rule| rule.from_id == id)
                    || !given && rules.parts_of(*held).next().is_some()
            });
            let same = item.series_id == Some(id) || joined.is_some();
            let (unit, quality) = match places.get(&item.id).filter(|_| same) {
                Some(place) => (NewUnit::Is(place.unit), place.quality.clone()),
                None => {
                    let called = item.called();
                    let whole = called.whole
                        && single
                        && films.get(&id) == Some(&1)
                        && is_main(item.mode, &item.path);
                    let unit = called.unit.or_else(|| whole.then(|| only_unit(item.mode)));
                    let unit = match unit {
                        None if same && !called.extra => NewUnit::Same,
                        unit => NewUnit::Is(unit),
                    };
                    (unit, (!item.page()).then_some(called.quality))
                }
            };
            let (id, unit) = match unit {
                NewUnit::Same => (joined.unwrap_or(id), unit),
                _ if !given && joined.is_some() => (id, NewUnit::Same),
                NewUnit::Is(unit) => {
                    let (id, unit) = landed(&rules, id, unit);
                    (id, NewUnit::Is(unit))
                }
            };
            let same = item.series_id == Some(id);
            followed
                .entry(item.folder())
                .or_default()
                .push((stem_of(item), id, unit));

            let before = old.get(&item.id);
            let other_unit = match unit {
                NewUnit::Same => false,
                NewUnit::Is(Some(unit)) => before.is_none_or(|before| !before.is(&unit)),
                NewUnit::Is(None) => before.is_some(),
            };
            let path = thing(item);
            if item.series_id.is_some() && said.insert(path_key(&path)) {
                let reason = match (same, given) {
                    (false, _) => Some("other_series"),
                    _ if other_unit => Some("other_episode"),
                    (true, true) => None,
                    _ if finds.unanswered.contains(&item.id) => Some("not_asked"),
                    _ => Some("unsure"),
                };
                if let Some(reason) = reason {
                    let mut left = Left {
                        path,
                        reason: reason.to_string(),
                        was: None,
                        now: None,
                    };
                    if reason.starts_with("other") {
                        left.was = Some(Spot {
                            series: names.title(self.db, item.series_id).await?,
                            kind: before.map(|unit| unit.kind.clone()),
                            number: before.map(|unit| unit.number),
                            to: before.and_then(|unit| unit.to),
                        });
                        let unit = match unit {
                            NewUnit::Is(unit) => unit,
                            NewUnit::Same => None,
                        };
                        left.now = Some(Spot {
                            series: names.title(self.db, Some(id)).await?,
                            kind: unit.map(|unit| unit.kind.as_str().to_string()),
                            number: unit.map(|unit| unit.number),
                            to: unit.and_then(|unit| unit.to),
                        });
                        plan.moved.push((item.id, left));
                    } else {
                        plan.kept.push(left);
                    }
                }
            }
            plan.changes.push(Change {
                id: item.id,
                path: item.path.clone(),
                was: item.series_id,
                now: id,
                unit,
                quality,
                inside: read.get(&item.id).cloned(),
            });
        }

        // Subtitles go with their video, and the rest of a folder with its files when those are all of one series.
        for item in beside {
            let Some(mains) = followed.get(&item.folder()) else {
                continue;
            };
            let stem = stem_of(&item);
            let video = mains
                .iter()
                .filter(|(video, ..)| {
                    stem.strip_prefix(video.as_str())
                        .is_some_and(|rest| !rest.starts_with(char::is_alphanumeric))
                })
                .max_by_key(|(video, ..)| video.len());
            let (now, unit) = match video {
                Some(&(_, id, unit)) => (id, unit),
                None if mains.iter().all(|(_, id, _)| *id == mains[0].1) => {
                    (mains[0].1, NewUnit::Is(None))
                }
                None => continue,
            };
            // One that has no episode of its own does not get one now.
            let unit = match unit {
                _ if !old.contains_key(&item.id) => NewUnit::Is(None),
                NewUnit::Is(None) if item.series_id == Some(now) => NewUnit::Same,
                unit => unit,
            };
            plan.changes.push(Change {
                id: item.id,
                path: item.path,
                was: item.series_id,
                now,
                unit,
                quality: None,
                inside: None,
            });
        }
        Ok(())
    }

    /// Writes it, all or nothing. What the user or a download changed since it was worked out is left alone. Answers with
    /// what is of another series or episode now.
    pub async fn write_rebuild(&self, plan: Plan) -> Result<Vec<Left>, IpcError> {
        let Plan {
            changes,
            moved,
            titles,
            told,
            ..
        } = plan;
        let written = self
            .db
            .write(Priority::User, move |conn| {
                Box::pin(async move { write_all(conn, changes, titles, told).await })
            })
            .await?;
        Ok(moved
            .into_iter()
            .filter(|(id, _)| written.contains(id))
            .map(|(_, left)| left)
            .collect())
    }

    /// The files of a mode that have a series, and how many series those are.
    pub async fn count(&self, mode: Mode) -> Result<Found, IpcError> {
        let mut all = items(self.db, self.roots, true).await?;
        all.retain(|item| item.mode == mode && item.series_id.is_some());
        all.retain(|item| item.page() || is_main(mode, &item.path));
        let series: HashSet<i64> = all.iter().filter_map(|item| item.series_id).collect();
        Ok(Found {
            files: things(&all),
            series: series.len(),
            ..Found::default()
        })
    }
}

/// Series by id, asked for once.
#[derive(Default)]
struct Names(HashMap<i64, Option<SeriesName>>);

impl Names {
    async fn of(&mut self, db: &Db, id: i64) -> Result<Option<&SeriesName>, IpcError> {
        let name = match self.0.entry(id) {
            Entry::Occupied(known) => known.into_mut(),
            Entry::Vacant(asked) => asked.insert(series_name(db, id).await?),
        };
        Ok(name.as_ref())
    }

    async fn title(&mut self, db: &Db, id: Option<i64>) -> Result<String, IpcError> {
        let Some(id) = id else {
            return Ok(String::new());
        };
        let series = self.of(db, id).await?;
        Ok(series
            .map(|series| series.title.clone())
            .unwrap_or_default())
    }
}

/// Opens the comics again. Answers with what each one that could be opened says, as it is stored.
async fn read_inside(
    mut items: Vec<Item>,
    meter: &Meter,
) -> Result<(Vec<Item>, HashMap<i64, String>), IpcError> {
    let mut read = HashMap::new();
    let books: Vec<usize> = (0..items.len())
        .filter(|&n| items[n].mode == Mode::Manga && is_book(&items[n].path))
        .collect();
    for chunk in books.chunks(CHUNK) {
        let paths: Vec<PathBuf> = chunk
            .iter()
            .map(|&n| items[n].path.clone().into())
            .collect();
        let name = paths
            .first()
            .map(|path| base_of(&path.to_string_lossy()).to_string());
        meter.count(|job| job.name = name);
        let found: Vec<Option<Inside>> =
            blocking(move || Ok(paths.iter().map(|path| look_inside(path)).collect())).await?;
        for (&n, inside) in chunk.iter().zip(found) {
            let Some(inside) = inside else { continue };
            let text = serde_json::to_string(&inside)
                .map_err(|e| IpcError::new("internal", e.to_string()))?;
            read.insert(items[n].id, text);
            items[n].inside = Some(inside);
        }
    }
    Ok((items, read))
}

/// `json_patch` takes away what is null.
fn without_nulls(quality: &str) -> String {
    let mut said: serde_json::Map<String, serde_json::Value> =
        serde_json::from_str(quality).unwrap_or_default();
    said.retain(|_, value| !value.is_null());
    serde_json::Value::Object(said).to_string()
}

async fn write_all(
    conn: &mut SqliteConnection,
    changes: Vec<Change>,
    titles: Vec<(i64, String, i64)>,
    told: Vec<(String, i64)>,
) -> Result<HashSet<i64>, sqlx::Error> {
    for (series_id, title, anilist) in titles {
        sqlx::query(TITLE_BACK)
            .bind(series_id)
            .bind(title)
            .bind(anilist)
            .execute(&mut *conn)
            .await?;
    }
    for (name, series_id) in told {
        remember_told(conn, &name, series_id).await?;
    }

    let mut written = HashSet::new();
    let (mut has, mut left) = (HashSet::new(), HashSet::new());
    let mut old_units = Vec::new();
    for change in changes {
        let row: Option<(Option<i64>,)> = sqlx::query_as(
            "SELECT unit_id FROM files WHERE id = ?1 AND path = ?2 AND series_id IS ?3 AND missing_at IS NULL",
        )
        .bind(change.id)
        .bind(&change.path)
        .bind(change.was)
        .fetch_optional(&mut *conn)
        .await?;
        let Some((old_unit,)) = row else { continue };
        // A title that came from this file goes, and comes back if the file still says it.
        sqlx::query(
            "UPDATE units SET title = NULL WHERE id = ?2 AND kind = 'chapter' \
               AND title = (SELECT json_extract(inside, '$.title') FROM files WHERE id = ?1)",
        )
        .bind(change.id)
        .bind(old_unit)
        .execute(&mut *conn)
        .await?;
        let (unit, to) = match change.unit {
            NewUnit::Is(Some(unit)) => {
                let units = ensure_units(conn, change.now, &unit).await?;
                (units.first().copied(), unit.to)
            }
            NewUnit::Is(None) | NewUnit::Same => (None, None),
        };
        sqlx::query(
            "UPDATE files SET series_id = ?2, unit_id = CASE WHEN ?3 THEN unit_id ELSE ?4 END, \
               unit_to = CASE WHEN ?3 THEN unit_to ELSE ?5 END, quality = json_patch(COALESCE(quality, '{}'), COALESCE(?6, '{}')), inside = COALESCE(?7, inside) \
             WHERE id = ?1",
        )
        .bind(change.id)
        .bind(change.now)
        .bind(matches!(change.unit, NewUnit::Same))
        .bind(unit)
        .bind(to)
        .bind(change.quality.as_deref().map(without_nulls))
        .bind(change.inside)
        .execute(&mut *conn)
        .await?;
        written.insert(change.id);
        has.insert(change.now);
        left.extend(change.was.filter(|was| *was != change.now));
        old_units.extend(old_unit);
    }

    for id in &has {
        shelve(conn, *id, false).await?;
    }
    for id in left {
        leave_shelf(conn, id).await?;
    }
    // An episode that only a wrong name had made. The ones AniList counts come back.
    let gone: Vec<i64> = sqlx::query_scalar(
        "DELETE FROM units WHERE id IN (SELECT value FROM json_each(?1)) \
           AND title IS NULL AND aired_at IS NULL AND marker IS NULL \
           AND NOT EXISTS (SELECT 1 FROM files WHERE unit_id = units.id) \
           AND NOT EXISTS (SELECT 1 FROM progress WHERE unit_id = units.id) \
           AND NOT EXISTS (SELECT 1 FROM history WHERE unit_id = units.id) \
           AND NOT EXISTS (SELECT 1 FROM cleanup_keep WHERE unit_id = units.id) RETURNING series_id",
    )
    .bind(json_ids(&old_units))
    .fetch_all(&mut *conn)
    .await?;
    for id in gone.into_iter().collect::<HashSet<i64>>() {
        complete_units_of(conn, id).await?;
    }
    let ids: Vec<i64> = written.iter().copied().collect();
    name_chapters(conn, &ids).await?;
    Ok(written)
}

#[cfg(test)]
mod tests;
