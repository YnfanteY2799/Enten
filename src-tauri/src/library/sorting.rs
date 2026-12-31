//! Gives the files in the library a series (`docs/reference/library.md` §3): Enten's own guess after a scan, and
//! *Pick series*. A file the user placed is only linked. One a download brought also moves to its series' folder.

mod added;
mod rebuild;
mod tidy;

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};

use serde::Serialize;
use sqlx::SqliteConnection;
use tokio::sync::Mutex;

pub use self::added::AddUnit;
pub(super) use self::added::{Batch, Fresh, Waiting};
pub use self::tidy::TidyFile;
pub(super) use self::tidy::{Line, numbered, tidy};
use super::filing::{blocking, count_files, ensure_units, free_path, join_library, move_file};
use super::folders::home;
use super::info::{Claim, Info, Shelves};
use super::inside::{self, Inside};
use super::layout::{
    Place, SeriesName, UnitRef, base_of, folders_of, is_book, is_main, is_page, layout_told,
    mode_of, only_unit, strip_ext,
};
use super::merging::{self, landed};
use super::names::{Above, Called, called, share_a_word};
use super::naming::Naming;
use super::scan::{Root, inside};
use super::{remove_empty_parents, series_name};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids, path_key};
use crate::error::IpcError;
use crate::parse::{ParsedRelease, normalize_title, parse};
use crate::series::matching::AUTO_LINK;
use crate::series::parts::Rules;
use crate::series::{Form, SeriesCandidate, SeriesMatcher, remember_told, season_key, title_of};
use crate::settings::{Mode, Storage};
use crate::trackers::{SeriesRef, did_not_answer};

/// `LibraryFile` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryFile {
    pub id: i64,
    pub path: String,
    pub name: String,
    pub bytes: i64,
    pub missing: bool,
    pub origin: String,
    pub resolution: Option<String>,
    pub group: Option<String>,
    pub unit_to: Option<f64>,
    /// Of the torrent that brought it, so its release can be told among the others. Only on the page of a series.
    pub infohash: Option<String>,
    /// What it speaks and how it looks (D-93), as far as it was looked at. On the page of a series and in the check.
    pub marks: Vec<&'static str>,
    /// `broken`, `cut` or `holes`.
    pub problem: Option<&'static str>,
    /// The address of a picture out of it (D-93). Only on the page of a series.
    pub still: Option<String>,
    /// When it came to this computer, in Unix ms. Only on the page of a series, and `None` for one that was here before Enten kept it.
    pub added_at: Option<i64>,
}

/// One line of *files need a series*. A chapter that is a folder of images is one line, with the id of its first page.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnsortedFile {
    pub file: LibraryFile,
    pub parsed: ParsedRelease,
    /// From what AniList answered today. Empty when it was not asked about this name yet.
    pub candidates: Vec<SeriesCandidate>,
}

/// `library_match`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Matched {
    pub series_id: i64,
    pub linked: usize,
    pub filed: usize,
    /// The series these files had before.
    #[serde(skip)]
    pub left: Vec<i64>,
}

/// A row of `files` that is there, with the download that brought it.
#[derive(Debug, Clone)]
struct Item {
    id: i64,
    path: String,
    size: i64,
    origin: String,
    series_id: Option<i64>,
    mode: Mode,
    /// Under the mode's folder, or its last folders when it is somewhere else.
    below: String,
    root: PathBuf,
    brought: Option<Release>,
    inside: Option<Inside>,
    /// The info file above it. Only for a file the user placed that has no series.
    info: Option<Info>,
    /// The user said it is no series.
    left_out: bool,
}

/// The download a file came with.
#[derive(Debug, Clone)]
struct Release {
    key: String,
    name: String,
    /// The file's path inside it.
    inner: String,
}

/// What files that belong together are asked about as.
fn form_of(items: &[Item]) -> Form {
    let Some(first) = items.first() else {
        return Form::Anime;
    };
    let files = items
        .iter()
        .map(|item| (item.path.as_str(), item.inside.as_ref()));
    match first.mode == Mode::Manga && inside::are_novel(files) {
        true => Form::Novel,
        false => first.mode.into(),
    }
}

impl Item {
    fn form(&self) -> Form {
        form_of(std::slice::from_ref(self))
    }

    fn page(&self) -> bool {
        self.mode == Mode::Manga && is_page(&self.path)
    }

    fn folder(&self) -> String {
        let folder = Path::new(&self.path).parent();
        path_key(&folder.unwrap_or(Path::new("")).to_string_lossy())
    }

    fn called(&self) -> Called {
        let mut called = match Path::new(&self.below).parent().filter(|_| self.page()) {
            Some(folder) => called(self.mode, &folder.to_string_lossy()),
            None => called(self.mode, &self.below),
        };
        if let Some(inside) = self.inside.as_ref().filter(|_| !called.extra) {
            called.unit = inside.complete(called.unit);
            called.whole &= called.unit.is_none();
        }
        called
    }

    fn claim(&self, called: &Called) -> Claim {
        let info = self.info.as_ref();
        info.map_or(Claim::No, |info| info.claim(called, self.inside.as_ref()))
    }

    /// The folder that can say the series when the name does not, and its key.
    fn above(&self) -> Option<(Above, String)> {
        // One that a download brought is asked for by the name of its release.
        if self.root.as_os_str().is_empty() || self.in_unsorted() {
            return None;
        }
        let above = self.called().above?;
        let below: PathBuf = Path::new(&self.below)
            .components()
            .take(above.depth)
            .collect();
        let folder = path_key(&self.root.join(below).to_string_lossy());
        Some((above, folder))
    }

    /// Where filing leaves what it has no series for.
    fn in_unsorted(&self) -> bool {
        self.brought.is_some()
            && folders_of(&self.below).first() == Some(&"Unsorted")
            && folders_of(&self.below).len() > 1
    }
}

/// Files that share a name, and so a series.
struct Group {
    title: String,
    season: Option<u32>,
    /// The AniList entry the files name themselves.
    anilist: Option<i64>,
    /// The info file of their folder, when it knows their name.
    info: Option<Info>,
    /// The series the files say inside, when `title` is only that of their folder.
    told: Option<String>,
    mode: Mode,
    items: Vec<Item>,
}

/// Files whose names say nothing AniList knows, and that say their series themselves.
struct Told {
    series: String,
    mode: Mode,
    items: Vec<Item>,
}

/// Files in one folder whose own names say nothing AniList knows.
struct Shelf {
    above: Above,
    /// `path_key` of the folder.
    folder: String,
    mode: Mode,
    items: Vec<Item>,
}

/// The user's own title from an info file, for a series that was never in this library.
const TITLE_BACK: &str = "UPDATE series SET title_user = ?2 WHERE id = ?1 AND title_user IS NULL \
   AND NOT EXISTS (SELECT 1 FROM library_items WHERE series_id = ?1) \
   AND EXISTS (SELECT 1 FROM series_external_ids WHERE series_id = ?1 AND provider = 'anilist' AND external_id = CAST(?3 AS TEXT))";

/// What becomes of the files that [`Desk::recognize`] knows.
trait Take {
    /// It is at these files now.
    fn at(&mut self, _items: &[Item]) {}

    /// False once nobody waits for the answer any more.
    fn goes_on(&self) -> bool {
        true
    }

    /// `told`: an info file said it, and nothing else.
    async fn take(
        &mut self,
        mode: Mode,
        series_id: i64,
        items: Vec<Item>,
        told: bool,
    ) -> Result<(), IpcError>;

    /// AniList did not answer about these.
    fn unanswered(&mut self, _items: Vec<Item>) {}

    /// Path and series of every file that has one.
    async fn known(&mut self) -> Result<&[(String, i64)], IpcError>;
}

/// Writes each series as it is found.
struct Give<'a, F> {
    desk: &'a Desk<'a>,
    linked: F,
    /// Read when the first folder asks.
    known: Option<Vec<(String, i64)>>,
}

impl<F: FnMut(Mode, i64)> Take for Give<'_, F> {
    async fn take(
        &mut self,
        mode: Mode,
        series_id: i64,
        items: Vec<Item>,
        told: bool,
    ) -> Result<(), IpcError> {
        let names = if told { keys_of(&items) } else { Vec::new() };
        let paths: Vec<String> = items.iter().map(|item| path_key(&item.path)).collect();
        if self.desk.give(series_id, items).await? {
            if let Some(known) = &mut self.known {
                known.extend(paths.into_iter().map(|path| (path, series_id)));
            }
            (self.linked)(mode, series_id);
            self.desk.remember(series_id, names).await?;
        }
        Ok(())
    }

    async fn known(&mut self) -> Result<&[(String, i64)], IpcError> {
        if self.known.is_none() {
            self.known = Some(self.desk.known().await?);
        }
        Ok(self.known.as_deref().unwrap_or_default())
    }
}

/// What sorting works with. Without a `client` it only knows the user's picks and today's answers.
pub(super) struct Desk<'a> {
    pub db: &'a Db,
    pub roots: &'a [Root],
    pub storage: &'a Storage,
    pub matcher: &'a SeriesMatcher,
    pub client: Option<&'a reqwest::Client>,
    /// The info files are read (`library.seriesFile`).
    pub infos: bool,
    /// Filing's own lock: two moves must not choose the same free name.
    pub moving: &'a Mutex<()>,
    /// How files are named, now and before.
    pub naming: &'a Naming,
}

impl Desk<'_> {
    /// Tries to find a series for the files that have none: the ones in `only`, or all. `linked` hears of every
    /// series that got files.
    pub async fn sort(
        &self,
        only: Option<&[i64]>,
        mut linked: impl FnMut(Mode, i64),
    ) -> Result<(), IpcError> {
        for id in inside::read(self.db, only).await? {
            linked(Mode::Manga, id);
        }
        let only: Option<HashSet<i64>> = only.map(|ids| ids.iter().copied().collect());
        let mut waiting = items(self.db, self.roots, false).await?;
        if self.infos {
            waiting = with_infos(waiting).await?;
        }
        let mut give = Give {
            desk: self,
            linked,
            known: None,
        };
        self.recognize(waiting, only.as_ref(), &mut give).await
    }

    /// Which series each of these is of, best evidence first. `take` hears of the ones that are sure.
    async fn recognize(
        &self,
        waiting: Vec<Item>,
        only: Option<&HashSet<i64>>,
        take: &mut impl Take,
    ) -> Result<(), IpcError> {
        let mut client = self.client;
        let mut unknown: Vec<Item> = Vec::new();
        for group in groups(waiting) {
            let asked =
                only.is_none_or(|only| group.items.iter().any(|item| only.contains(&item.id)));
            if !asked {
                continue;
            }
            let Group {
                title,
                season,
                anilist,
                info,
                told,
                mode,
                items,
            } = group;
            take.at(&items);
            if !take.goes_on() {
                return Ok(());
            }
            let form = form_of(&items);
            let mut found = self.matcher.picked(self.db, form, &title, season).await?;
            if let Some(id) = anilist.filter(|_| found.is_none()) {
                found = self
                    .adopt(&mut client, mode, &SeriesRef::anilist(id))
                    .await?;
            }
            let mut by_info = false;
            if let Some(info) = info.filter(|_| found.is_none()) {
                found = self.known_by(&mut client, &info).await?;
                by_info = found.is_some();
            }
            if let Some(series) = told.filter(|_| found.is_none()) {
                found = self.find(&mut client, form, &series, None).await?;
                if found.is_none() && !self.matcher.was_asked(self.db, form, &series, None) {
                    take.unanswered(items);
                    continue;
                }
            }
            if found.is_none() {
                found = self.find(&mut client, form, &title, season).await?;
            }
            match found {
                Some(id) => take.take(mode, id, items, by_info).await?,
                // The file's name goes first, so without an answer for it the folder has to wait too.
                None if title.is_empty()
                    || self.matcher.was_asked(self.db, form, &title, season) =>
                {
                    unknown.extend(items);
                }
                None => take.unanswered(items),
            }
        }

        let (told, mut unknown) = told(unknown);
        for Told {
            series,
            mode,
            items,
        } in told
        {
            if !take.goes_on() {
                return Ok(());
            }
            let form = form_of(&items);
            match self.find(&mut client, form, &series, None).await? {
                Some(id) => take.take(mode, id, items, false).await?,
                None if self.matcher.was_asked(self.db, form, &series, None) => {
                    unknown.extend(items)
                }
                None => take.unanswered(items),
            }
        }

        let (claimed, rest) = claimed(unknown);
        unknown = rest;
        for (info, items) in claimed {
            if !take.goes_on() {
                return Ok(());
            }
            match self.known_by(&mut client, &info).await? {
                Some(id) => take.take(info.mode, id, items, true).await?,
                None => unknown.extend(items),
            }
        }

        for shelf in shelves(unknown) {
            if !take.goes_on() {
                return Ok(());
            }
            let Above { title, season, .. } = &shelf.above;
            let form = form_of(&shelf.items);
            let found = self.find(&mut client, form, title, *season).await?;
            let Some(id) = found else {
                if !self.matcher.was_asked(self.db, form, title, *season) {
                    take.unanswered(shelf.items);
                }
                continue;
            };
            let sure = self.sure_of(&shelf, id, take.known().await?).await?;
            if !sure.is_empty() {
                take.take(shelf.mode, id, sure, false).await?;
            }
        }
        Ok(())
    }

    /// `client` is gone once AniList does not answer. The next scan asks again, and picks still work.
    async fn find(
        &self,
        client: &mut Option<&reqwest::Client>,
        form: Form,
        title: &str,
        season: Option<u32>,
    ) -> Result<Option<i64>, IpcError> {
        let find = async |client| {
            self.matcher
                .resolve_title(self.db, client, form, title, season)
                .await
        };
        match find(*client).await {
            Err(e) if did_not_answer(&e) => {
                tracing::warn!(error = %e.message, "matching the library needs the main tracker");
                *client = None;
                find(None).await
            }
            other => other,
        }
    }

    /// The series an info file is of. What it says is enough without AniList.
    async fn known_by(
        &self,
        client: &mut Option<&reqwest::Client>,
        info: &Info,
    ) -> Result<Option<i64>, IpcError> {
        match info.media() {
            Some(media) => {
                let id = self.matcher.adopt_told(self.db, info.mode, media).await?;
                Ok(Some(id))
            }
            None => {
                let series = SeriesRef::anilist(info.anilist);
                self.adopt(client, info.mode, &series).await
            }
        }
    }

    /// The series of an entry. `None` when there is no such entry, or nobody to ask.
    async fn adopt(
        &self,
        client: &mut Option<&reqwest::Client>,
        mode: Mode,
        series: &SeriesRef,
    ) -> Result<Option<i64>, IpcError> {
        match self.matcher.adopt(self.db, *client, mode, series).await {
            Err(e) if did_not_answer(&e) => {
                tracing::warn!(error = %e.message, "matching the library needs the main tracker");
                *client = None;
                Ok(None)
            }
            Err(e) if e.code == "not_found" || e.code == "tracker_unavailable" => Ok(None),
            other => other.map(Some),
        }
    }

    /// False when nothing was left to give the series to.
    async fn give(&self, series_id: i64, items: Vec<Item>) -> Result<bool, IpcError> {
        let Some(series) = series_name(self.db, series_id).await? else {
            return Ok(false);
        };
        let _moving = self.moving.lock().await;
        let items = self.still_unsorted(items).await?;
        if items.is_empty() {
            return Ok(false);
        }
        for info in items.iter().filter_map(|item| item.info.as_ref()) {
            if info.title.is_some() {
                self.title_back(series_id, info).await?;
                break;
            }
        }
        let moves: Vec<bool> = items.iter().map(Item::in_unsorted).collect();
        self.link(&series, &items, &moves, false).await?;
        Ok(true)
    }

    /// The user's own title, for a series that was never in this library. Later the library knows better.
    async fn title_back(&self, series_id: i64, info: &Info) -> Result<(), IpcError> {
        let query = sqlx::query(TITLE_BACK)
            .bind(series_id)
            .bind(info.title.clone())
            .bind(info.anilist);
        self.db.execute(Priority::User, query).await?;
        Ok(())
    }

    /// The names a series was given for by an info file. A guess would not find them again.
    async fn remember(&self, series_id: i64, names: Vec<String>) -> Result<(), IpcError> {
        if names.is_empty() {
            return Ok(());
        }
        self.db
            .write(Priority::User, move |conn| {
                Box::pin(async move {
                    for name in names {
                        remember_told(conn, &name, series_id).await?;
                    }
                    Ok(())
                })
            })
            .await?;
        Ok(())
    }

    /// Path and series of every file that has one.
    async fn known(&self) -> Result<Vec<(String, i64)>, IpcError> {
        let rows: Vec<(String, i64)> =
            sqlx::query_as("SELECT path, series_id FROM files WHERE series_id IS NOT NULL")
                .fetch_all(&self.db.reader)
                .await?;
        Ok(rows
            .into_iter()
            .map(|(path, id)| (path_key(&path), id))
            .collect())
    }

    /// The files of a folder that are of the series it names. AniList being sure of a folder's name is not enough:
    /// people also call folders "Old" or "Rainy days". It has to be a title of the series, or have a word in common
    /// with the file, or hold only that series; and never when it holds two others and none of that one.
    async fn sure_of(
        &self,
        shelf: &Shelf,
        series_id: i64,
        known: &[(String, i64)],
    ) -> Result<Vec<Item>, IpcError> {
        let beside: HashSet<i64> = known
            .iter()
            .filter(|(path, _)| inside(path, &shelf.folder))
            .map(|(_, id)| *id)
            .collect();
        let Above {
            title, season, key, ..
        } = &shelf.above;
        // One stray file says little. Another season beside it is no surprise when the folder says which one this is.
        if season.is_none() && beside.len() > 1 && !beside.contains(&series_id) {
            return Ok(Vec::new());
        }
        let all = beside.iter().eq([&series_id])
            || self
                .matcher
                .is_a_title_of(self.db, title, *season, series_id)
                .await?;
        Ok(shelf
            .items
            .iter()
            .filter(|item| {
                let called = item.called();
                // Without a number nobody knows which episode it is, or that it is one.
                called.unit.is_some() && (all || share_a_word(&called.key, key))
            })
            .cloned()
            .collect())
    }

    /// AniList takes its time. What the user picked or moved meanwhile is left alone.
    async fn still_unsorted(&self, mut items: Vec<Item>) -> Result<Vec<Item>, IpcError> {
        let ids: Vec<i64> = items.iter().map(|item| item.id).collect();
        let rows: Vec<(i64, String)> = sqlx::query_as(
            "SELECT id, path FROM files WHERE series_id IS NULL AND missing_at IS NULL AND left_out_at IS NULL \
               AND id IN (SELECT value FROM json_each(?1))",
        )
        .bind(json_ids(&ids))
        .fetch_all(&self.db.reader)
        .await?;
        let rows: HashMap<i64, String> = rows.into_iter().collect();
        items.retain(|item| rows.get(&item.id) == Some(&item.path));
        Ok(items)
    }

    /// *Pick series*: the user says which series these files are, for now and for the next ones with that name.
    pub async fn pick(
        &self,
        mode: Mode,
        ids: &[i64],
        series: &SeriesRef,
    ) -> Result<Matched, IpcError> {
        let series_id = self
            .matcher
            .adopt(self.db, self.client, mode, series)
            .await?;
        let series = series_name(self.db, series_id)
            .await?
            .ok_or_else(|| IpcError::new("not_found", "that series is not known"))?;
        let _moving = self.moving.lock().await;
        let all = items(self.db, self.roots, true).await?;
        let chosen = with_companions(mode, ids, all);
        if chosen.is_empty() {
            return Err(IpcError::new(
                "not_found",
                "those files are not in the library",
            ));
        }
        for (title, season, form) in names_of(&chosen) {
            self.matcher
                .remember_pick(self.db, form, &title, season, series_id)
                .await?;
        }

        let mut left: Vec<i64> = chosen.iter().filter_map(|item| item.series_id).collect();
        left.sort_unstable();
        left.dedup();
        left.retain(|id| *id != series_id);
        let mut moves = Vec::with_capacity(chosen.len());
        for item in &chosen {
            moves.push(self.filed_here(item).await?);
        }
        let filed = self.link(&series, &chosen, &moves, true).await?;
        let series_id = merging::rules(self.db).await?.whole(series_id);
        left.retain(|id| *id != series_id);
        let old = left.clone();
        self.db
            .write(Priority::User, move |conn| {
                Box::pin(async move {
                    for id in old {
                        leave_shelf(conn, id).await?;
                    }
                    Ok(())
                })
            })
            .await?;
        Ok(Matched {
            series_id,
            linked: chosen.len(),
            filed,
            left,
        })
    }

    /// True when a download brought the file and it is still where Enten put it. One the user moved since is theirs.
    async fn filed_here(&self, item: &Item) -> Result<bool, IpcError> {
        let Some(release) = &item.brought else {
            return Ok(false);
        };
        let Some(id) = item.series_id else {
            return Ok(item.in_unsorted());
        };
        let Some(series) = series_name(self.db, id).await? else {
            return Ok(false);
        };
        if placed(item, release, &series, self.naming).is_some() {
            return Ok(true);
        }
        // Its next name is made from its release. One that does not say the episode would lose it.
        let place = layout_told(
            item.mode,
            Some(&series),
            &release.name,
            std::slice::from_ref(&release.inner),
            std::slice::from_ref(&item.inside),
            &self.naming.now,
            item.root.as_os_str().len(),
        )
        .pop();
        Ok(place.is_some_and(|place| place.unit.is_some())
            && tidy::tidied(self.db, item, &series, self.naming).await?)
    }

    /// Writes the series and the unit of each file, and moves those that `moves` says. Returns how many moved.
    /// A file that cannot move, because a player has it open for example, is linked where it is.
    async fn link(
        &self,
        series: &SeriesName,
        items: &[Item],
        moves: &[bool],
        by_user: bool,
    ) -> Result<usize, IpcError> {
        // A film is one file. Its extras do not count, and two films in one series are not both number 1.
        let films = items
            .iter()
            .filter(|item| is_main(item.mode, &item.path) && item.called().whole);
        let single = series.single && films.count() == 1;
        // What waited in *Unsorted* goes beside the rest of its series.
        let home = match items.first() {
            Some(first) => home(self.db, self.roots, first.mode, series.id).await?,
            None => None,
        };
        let root_of = |item: &Item| match &home {
            Some(home) if item.in_unsorted() => home.clone(),
            _ => item.root.clone(),
        };
        let mut places: Vec<Option<Place>> = vec![None; items.len()];
        for (release, at) in releases(items, moves) {
            let names: Vec<String> = at
                .iter()
                .filter_map(|&n| Some(items[n].brought.as_ref()?.inner.clone()))
                .collect();
            let told: Vec<Option<Inside>> = at.iter().map(|&n| items[n].inside.clone()).collect();
            let first = &items[at[0]];
            let root_len = root_of(first).as_os_str().len();
            let found = layout_told(
                first.mode,
                Some(series),
                &release,
                &names,
                &told,
                &self.naming.now,
                root_len,
            );
            for (n, place) in at.into_iter().zip(found) {
                places[n] = Some(place);
            }
        }

        let series_id = series.id;
        let mut links = Vec::with_capacity(items.len());
        for (item, place) in items.iter().zip(&places) {
            links.push(match place {
                Some(place) => Link {
                    id: item.id,
                    unit: place.unit,
                    quality: place.quality.clone(),
                },
                None => {
                    let called = item.called();
                    let whole = called.whole && single && is_main(item.mode, &item.path);
                    let known = is_main(item.mode, &item.path) || item.page();
                    Link {
                        id: item.id,
                        unit: called
                            .unit
                            .or_else(|| whole.then(|| only_unit(item.mode)))
                            .filter(|_| known),
                        quality: (known && !item.page()).then_some(called.quality),
                    }
                }
            });
        }
        self.db
            .write(Priority::User, move |conn| {
                Box::pin(async move { write_links(conn, series_id, links, by_user).await })
            })
            .await?;

        let mut filed = 0;
        for (item, place) in items.iter().zip(places) {
            let Some(place) = place else { continue };
            match self.relocate(item, &root_of(item), &place.path).await {
                Ok(moved) => filed += usize::from(moved),
                Err(e) => {
                    tracing::warn!(path = item.path, error = %e.message, "a sorted file stays where it is");
                }
            }
        }
        Ok(filed)
    }

    /// Moves one file. Its row says where it goes before it goes, and that it is not there yet: after a crash the
    /// next scan finds the file by its bytes, wherever it is.
    async fn relocate(&self, item: &Item, root: &Path, place: &Path) -> Result<bool, IpcError> {
        let source = PathBuf::from(&item.path);
        let wanted: PathBuf = root.join(place).components().collect();
        if path_key(&wanted.to_string_lossy()) == path_key(&item.path) {
            return Ok(false);
        }
        let target = free_path(wanted);
        let to = target.to_string_lossy().into_owned();
        self.point_row(item.id, to, true).await?;
        if let Err(e) = move_file(&source, &target, root, self.storage, item.id).await {
            self.point_row(item.id, item.path.clone(), false).await?;
            return Err(e);
        }
        let query = sqlx::query("UPDATE files SET missing_at = NULL WHERE id = ?1").bind(item.id);
        self.db.execute(Priority::User, query).await?;
        let roots: Vec<PathBuf> = self.roots.iter().map(|root| root.path.clone()).collect();
        remove_empty_parents(&source, &roots);
        Ok(true)
    }

    async fn point_row(&self, id: i64, path: String, moving: bool) -> Result<(), IpcError> {
        let missing_at = moving.then(now_ms);
        self.db
            .write(Priority::User, move |conn| {
                Box::pin(async move {
                    // What was at that path once is gone from the disk: `free_path` looked.
                    sqlx::query(
                        "DELETE FROM files WHERE path = ?1 AND id <> ?2 AND missing_at IS NOT NULL",
                    )
                    .bind(&path)
                    .bind(id)
                    .execute(&mut *conn)
                    .await?;
                    sqlx::query("UPDATE files SET path = ?1, missing_at = ?2 WHERE id = ?3")
                        .bind(path)
                        .bind(missing_at)
                        .bind(id)
                        .execute(&mut *conn)
                        .await?;
                    Ok(())
                })
            })
            .await?;
        Ok(())
    }
}

/// Where Enten put a file that a download brought, when it is still there. `None` for one the user moved since. The
/// names may have changed since then, and the title of an episode is often known only later.
fn placed(item: &Item, release: &Release, series: &SeriesName, naming: &Naming) -> Option<Place> {
    let inner = [release.inner.clone()];
    let root_len = item.root.as_os_str().len();
    let told = [item.inside.clone()];
    let here = path_key(&item.path);
    // A subtitle alone has no video to go beside, so only its folder says where it was put.
    let companion = !is_main(item.mode, &item.path) && !item.page();
    let untitled = SeriesName {
        unit_titles: Vec::new(),
        ..series.clone()
    };
    let known: &[&SeriesName] = if series.unit_titles.is_empty() {
        &[&untitled]
    } else {
        &[series, &untitled]
    };
    for names in naming.all() {
        for series in known {
            let name = &release.name;
            let mut places = layout_told(
                item.mode,
                Some(series),
                name,
                &inner,
                &told,
                names,
                root_len,
            );
            let place = places.pop()?;
            let put = item.root.join(&place.path);
            let beside = || {
                let home = home_of_extra(&place.path);
                let home = path_key(&item.root.join(home).to_string_lossy());
                let shared = || {
                    let mut folders = names.shared(item.mode).into_iter();
                    folders.any(|folder| {
                        let folder: PathBuf = item.root.join(folder).components().collect();
                        path_key(&folder.to_string_lossy()) == item.folder()
                    })
                };
                inside(&here, &home) || shared()
            };
            if path_key(&put.to_string_lossy()) == here || companion && beside() {
                return Some(place);
            }
        }
    }
    None
}

/// The folder of the series, of a file in its `Extras`.
fn home_of_extra(place: &Path) -> PathBuf {
    let parts: Vec<_> = place.components().collect();
    let extras = parts
        .iter()
        .skip(1)
        .position(|part| part.as_os_str() == "Extras");
    parts[..extras.map_or(1, |at| at + 1).min(parts.len())]
        .iter()
        .collect()
}

/// The items that move, by the release they came with.
fn releases(items: &[Item], moves: &[bool]) -> Vec<(String, Vec<usize>)> {
    let mut found: BTreeMap<&str, (String, Vec<usize>)> = BTreeMap::new();
    for (n, item) in items.iter().enumerate() {
        if let Some(release) = item.brought.as_ref().filter(|_| moves[n]) {
            found
                .entry(&release.key)
                .or_insert_with(|| (release.name.clone(), Vec::new()))
                .1
                .push(n);
        }
    }
    found.into_values().collect()
}

struct Link {
    id: i64,
    unit: Option<UnitRef>,
    quality: Option<String>,
}

async fn write_links(
    conn: &mut SqliteConnection,
    series_id: i64,
    links: Vec<Link>,
    by_user: bool,
) -> Result<(), sqlx::Error> {
    let ids: Vec<i64> = links.iter().map(|link| link.id).collect();
    let rules = Rules::read(conn).await?;
    let mut has: Vec<i64> = Vec::new();
    for link in links {
        // An entry that is part of another one here, or a number that is.
        let (series_id, unit) = landed(&rules, series_id, link.unit);
        if !has.contains(&series_id) {
            has.push(series_id);
        }
        // A title that came from this file goes with it.
        sqlx::query(
            "UPDATE units SET title = NULL WHERE id = (SELECT unit_id FROM files WHERE id = ?1 AND series_id IS NOT ?2) AND ?3 \
               AND title = (SELECT json_extract(inside, '$.title') FROM files WHERE id = ?1)",
        )
        .bind(link.id)
        .bind(series_id)
        .bind(by_user)
        .execute(&mut *conn)
        .await?;
        let units = match &unit {
            Some(unit) => ensure_units(conn, series_id, unit).await?,
            None => Vec::new(),
        };
        // The user may have picked another series while Enten was asking AniList.
        sqlx::query(
            "UPDATE files SET series_id = ?2, unit_id = ?3, unit_to = ?4, quality = COALESCE(?5, quality), left_out_at = NULL \
             WHERE id = ?1 AND (series_id IS NULL OR ?6)",
        )
        .bind(link.id)
        .bind(series_id)
        .bind(units.first())
        .bind(unit.and_then(|unit| unit.to))
        .bind(link.quality)
        .bind(by_user)
        .execute(&mut *conn)
        .await?;
    }
    inside::name_chapters(conn, &ids).await?;
    for id in has {
        shelve(conn, id, by_user).await?;
    }
    Ok(())
}

/// Puts a series with files on the shelf. One the user took out of the library stays out until they ask for it. One that
/// left with a folder does not.
async fn shelve(
    conn: &mut SqliteConnection,
    series_id: i64,
    by_user: bool,
) -> Result<(), sqlx::Error> {
    let removed: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM library_items WHERE series_id = ?1 AND deleted_at IS NOT NULL \
           AND NOT EXISTS (SELECT 1 FROM app_state WHERE key LIKE 'folder:%' AND updated_at = deleted_at))",
    )
    .bind(series_id)
    .fetch_one(&mut *conn)
    .await?;
    if removed && !by_user {
        count_files(conn, series_id).await
    } else {
        join_library(conn, series_id).await
    }
}

/// Takes a series off the shelf when nothing but the files that just left had put it there.
pub(super) async fn leave_shelf(
    conn: &mut SqliteConnection,
    series_id: i64,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "DELETE FROM library_items WHERE series_id = ?1 AND deleted_at IS NULL AND list_status = 'current' \
           AND score IS NULL AND favourite = 0 AND tags = '[]' AND started_at IS NULL AND completed_at IS NULL \
           AND finish_by IS NULL AND COALESCE(note, '') = '' \
           AND NOT EXISTS (SELECT 1 FROM series WHERE id = ?1 AND COALESCE(title_user, '') <> '') \
           AND NOT EXISTS (SELECT 1 FROM series_covers WHERE series_id = ?1) \
           AND NOT EXISTS (SELECT 1 FROM collection_items i JOIN collections c ON c.id = i.collection_id \
             WHERE i.series_id = ?1 AND c.takes_new = 0) \
           AND NOT EXISTS (SELECT 1 FROM files WHERE series_id = ?1) \
           AND NOT EXISTS (SELECT 1 FROM progress p JOIN units u ON u.id = p.unit_id WHERE u.series_id = ?1) \
           AND NOT EXISTS (SELECT 1 FROM favorites WHERE kind = 'series' AND ref = ?1)",
    )
    .bind(series_id)
    .execute(&mut *conn)
    .await?;
    count_files(conn, series_id).await
}

/// The files that are there: the ones without a series, or all of them.
async fn items(db: &Db, roots: &[Root], all: bool) -> Result<Vec<Item>, IpcError> {
    type Raw = (
        i64,
        String,
        i64,
        String,
        Option<i64>,
        Option<i64>,
        Option<String>,
        Option<String>,
        Option<i64>,
        Option<String>,
        Option<String>,
        bool,
    );
    let rows: Vec<Raw> = sqlx::query_as(
        "SELECT f.id, f.path, f.size_bytes, f.origin, f.series_id, tf.torrent_id, tf.relative_path, t.name, h.id, h.filename, f.inside, \
                f.left_out_at IS NOT NULL \
         FROM files f LEFT JOIN torrent_files tf ON tf.id = f.torrent_file_id \
         LEFT JOIN torrents t ON t.id = tf.torrent_id LEFT JOIN http_transfers h ON h.file_id = f.id \
         WHERE f.missing_at IS NULL AND (f.series_id IS NULL OR ?1) GROUP BY f.id ORDER BY f.path",
    )
    .bind(all)
    .fetch_all(&db.reader)
    .await?;
    let mut items = Vec::with_capacity(rows.len());
    for row in rows {
        let (id, path, size, origin, series_id, torrent, inner, name, transfer, direct, ..) = row;
        let (.., inside, left_out) = row;
        let key = path_key(&path);
        let root = Root::of(roots, &key, mode_of(&path));
        let Some(mode) = root.map(|root| root.mode).or_else(|| mode_of(&path)) else {
            continue;
        };
        let below = match root {
            Some(root) => {
                let skip = root.path.components().count();
                Path::new(&path).components().skip(skip).collect()
            }
            None => last_of(&path, 3),
        };
        let below: String = below.to_string_lossy().into_owned();
        let brought = (origin == "download" && root.is_some()).then(|| {
            let base = base_of(&path).to_string();
            let folders = folders_of(&below);
            match (torrent, inner, name, transfer, direct) {
                (Some(id), Some(inner), Some(name), ..) => Release {
                    key: format!("t{id}"),
                    name,
                    inner,
                },
                (_, _, _, Some(id), Some(name)) => Release {
                    key: format!("h{id}"),
                    name,
                    inner: base,
                },
                // The download left the list, and its files stayed.
                _ if folders.len() > 1 && folders[0] == "Unsorted" => {
                    let mut inner = folders[2..].to_vec();
                    inner.push(&base);
                    Release {
                        key: format!("u{}", folders[1].to_lowercase()),
                        name: folders[1].to_string(),
                        inner: inner.join("/"),
                    }
                }
                _ => Release {
                    key: format!("f{id}"),
                    name: base.clone(),
                    inner: base,
                },
            }
        });
        items.push(Item {
            id,
            path,
            size,
            origin,
            series_id,
            mode,
            below,
            root: root.map(|root| root.path.clone()).unwrap_or_default(),
            brought,
            inside: inside.and_then(|inside| serde_json::from_str(&inside).ok()),
            info: None,
            left_out,
        });
    }
    Ok(items)
}

/// Reads the info files above the files the user placed. What qBittorrent has is not looked at.
async fn with_infos(mut items: Vec<Item>) -> Result<Vec<Item>, IpcError> {
    blocking(move || {
        let mut shelves = Shelves::default();
        for item in &mut items {
            let placed = !item.root.as_os_str().is_empty()
                && item.origin != "import"
                && folders_of(&item.below).first() != Some(&"Unsorted");
            if placed {
                let path = item.root.join(&item.below);
                item.info = shelves.above(&path, &item.root, item.mode);
            }
        }
        Ok(items)
    })
    .await
}

/// The files a folder's info file can answer for, now that nothing else did, and the rest. Without a number nobody
/// knows which episode it is.
fn claimed(items: Vec<Item>) -> (Vec<(Info, Vec<Item>)>, Vec<Item>) {
    let mut claimed: BTreeMap<(i64, bool), (Info, Vec<Item>)> = BTreeMap::new();
    let mut rest = Vec::new();
    for item in items {
        let called = item.called();
        let info = item
            .info
            .clone()
            .filter(|_| item.claim(&called) == Claim::Maybe && called.unit.is_some());
        let Some(info) = info else {
            rest.push(item);
            continue;
        };
        claimed
            .entry((info.anilist, info.mode == Mode::Manga))
            .or_insert_with(|| (info, Vec::new()))
            .1
            .push(item);
    }
    (claimed.into_values().collect(), rest)
}

fn last_of(path: &str, count: usize) -> PathBuf {
    let parts: Vec<_> = Path::new(path).components().collect();
    parts[parts.len().saturating_sub(count).max(1).min(parts.len())..]
        .iter()
        .collect()
}

/// Leaves only what can have a series by itself, and was not left out by the user.
fn worth_sorting(items: &[Item]) -> Vec<bool> {
    let able = able(items);
    items
        .iter()
        .zip(able)
        .map(|(item, able)| able && !item.left_out)
        .collect()
}

/// Videos, books, and pages that are not the cover of a book. One that is left out still says which book a cover is of.
fn able(items: &[Item]) -> Vec<bool> {
    let books: HashSet<String> = items
        .iter()
        .filter(|item| is_book(&item.path))
        .map(Item::folder)
        .collect();
    items
        .iter()
        .map(|item| {
            is_main(item.mode, &item.path) || item.page() && !books.contains(&item.folder())
        })
        .collect()
}

/// The name of a release says more than the names of its files: "[Kira] Dandadan S2" with "01.mkv" in it.
fn release_title(mode: Mode, name: &str) -> Option<(String, Option<u32>)> {
    let (title, _) = title_of(name, mode)?;
    let season = (mode == Mode::Anime).then(|| parse(name, mode).season);
    Some((title, season.flatten()))
}

fn groups(items: Vec<Item>) -> Vec<Group> {
    let worth = worth_sorting(&items);
    // A whole release goes together, with its subtitles and the rest.
    let releases: HashSet<String> = items
        .iter()
        .zip(&worth)
        .filter(|(item, worth)| **worth && item.in_unsorted())
        .filter_map(|(item, _)| Some(item.brought.as_ref()?.key.clone()))
        .collect();
    let mut groups: BTreeMap<String, Group> = BTreeMap::new();
    // One that is left out does not go along with its release either.
    let taken = items
        .into_iter()
        .zip(worth)
        .filter(|(item, _)| !item.left_out);
    for (item, worth) in taken {
        let release = item
            .brought
            .as_ref()
            .filter(|release| item.in_unsorted() && releases.contains(&release.key));
        let mut told = None;
        let mut info = None;
        let (key, named) = match release {
            Some(release) => {
                let named = release_title(item.mode, &release.name)
                    .or_else(|| worth.then(|| item.called()).map(|c| (c.title, c.season)));
                (format!("0{}", release.key), named)
            }
            None if worth => {
                let called = item.called();
                let anilist = item.inside.as_ref().and_then(|inside| inside.anilist);
                let series = item
                    .inside
                    .as_ref()
                    .and_then(|inside| inside.series.clone());
                info = item
                    .info
                    .clone()
                    .filter(|_| item.claim(&called) == Claim::Sure);
                let speaks = anilist.is_some() || series.is_some() || info.is_some();
                if called.key.is_empty() && !speaks {
                    continue;
                }
                let season = called.season.unwrap_or(1);
                let anilist = anilist.unwrap_or_default();
                told = series.filter(|_| called.borrowed);
                let inside = told.as_deref().map(normalize_title).unwrap_or_default();
                (
                    format!(
                        "1{:?} {season} {} {anilist} {} {inside}",
                        item.form(),
                        called.key,
                        info.as_ref().map(|info| info.anilist).unwrap_or_default()
                    ),
                    Some((called.title, called.season)),
                )
            }
            None => continue,
        };
        let group = groups.entry(key).or_insert_with(|| Group {
            title: String::new(),
            season: None,
            anilist: None,
            info,
            told,
            mode: item.mode,
            items: Vec::new(),
        });
        if group.title.is_empty()
            && let Some((title, season)) = named
        {
            (group.title, group.season) = (title, season);
        }
        group.items.push(item);
    }
    let mut groups: Vec<Group> = groups.into_values().collect();
    for group in &mut groups {
        group.anilist = inside::only_id(group.items.iter().filter_map(|item| item.inside.as_ref()));
    }
    groups
}

/// The files that name a series themselves, by that name, and the rest. A release in `Unsorted` goes as one.
fn told(items: Vec<Item>) -> (Vec<Told>, Vec<Item>) {
    let release_of = |item: &Item| {
        let release = item.brought.as_ref().filter(|_| item.in_unsorted());
        release.map(|release| release.key.clone())
    };
    let mut releases: HashMap<String, Vec<Inside>> = HashMap::new();
    for item in &items {
        if let (Some(key), Some(inside)) = (release_of(item), &item.inside) {
            releases.entry(key).or_default().push(inside.clone());
        }
    }
    let mut told: BTreeMap<(String, Form), Told> = BTreeMap::new();
    let mut rest = Vec::new();
    for item in items {
        let series = match release_of(&item) {
            Some(key) => releases.get(&key).and_then(inside::only_series),
            None => item.inside.as_ref().and_then(|i| i.series.clone()),
        };
        let Some(series) = series else {
            rest.push(item);
            continue;
        };
        told.entry((normalize_title(&series), item.form()))
            .or_insert_with(|| Told {
                series,
                mode: item.mode,
                items: Vec::new(),
            })
            .items
            .push(item);
    }
    (told.into_values().collect(), rest)
}

/// By the folder that names a series.
fn shelves(items: Vec<Item>) -> Vec<Shelf> {
    let mut shelves: BTreeMap<(String, u32, Form), Shelf> = BTreeMap::new();
    for item in items {
        let Some((above, folder)) = item.above() else {
            continue;
        };
        shelves
            .entry((folder.clone(), above.season.unwrap_or(1), item.form()))
            .or_insert_with(|| Shelf {
                above,
                folder,
                mode: item.mode,
                items: Vec::new(),
            })
            .items
            .push(item);
    }
    shelves.into_values().collect()
}

/// What AniList said about the name of a file. In front of it the series the file says itself, or that of its folder,
/// when that one is sure.
fn offers(
    db: &Db,
    matcher: &SeriesMatcher,
    item: &Item,
    mut own: Vec<SeriesCandidate>,
) -> Vec<SeriesCandidate> {
    let told = item.inside.as_ref().and_then(|i| i.series.as_deref());
    let told = told.map(|series| matcher.guesses(db, item.form(), series, None));
    let folder = item
        .above()
        .map(|(above, _)| matcher.guesses(db, item.form(), &above.title, above.season));
    let others: Vec<Vec<SeriesCandidate>> = [told, folder].into_iter().flatten().collect();
    let sure = others
        .iter()
        .filter_map(|found| found.first())
        .find(|first| first.confidence >= AUTO_LINK);
    if let Some(first) = sure {
        own.retain(|other| !other.series.is(&first.series));
        own.insert(0, first.clone());
    }
    if own.is_empty() {
        own = others
            .into_iter()
            .find(|found| !found.is_empty())
            .unwrap_or_default();
    }
    own
}

/// The files the user chose, with what goes along: the other pages of a chapter, the subtitles of an episode, and
/// the rest of a release once all of its episodes are chosen.
fn with_companions(mode: Mode, ids: &[i64], all: Vec<Item>) -> Vec<Item> {
    let all: Vec<Item> = all.into_iter().filter(|item| item.mode == mode).collect();
    let picked = |item: &Item| ids.contains(&item.id);
    let folders: HashSet<String> = all
        .iter()
        .filter(|item| picked(item) && item.page())
        .map(Item::folder)
        .collect();
    let release = |item: &Item| item.brought.as_ref().map(|r| r.key.clone());
    let main = |item: &Item| is_main(item.mode, &item.path) || item.page();
    let mut whole: HashSet<String> = all
        .iter()
        .filter(|item| picked(item))
        .filter_map(release)
        .collect();
    for item in all.iter().filter(|item| main(item) && !picked(item)) {
        if let Some(key) = release(item)
            && !(item.page() && folders.contains(&item.folder()))
        {
            whole.remove(&key);
        }
    }
    let stems: Vec<(String, String)> = all
        .iter()
        .filter(|item| picked(item) && is_main(item.mode, &item.path))
        .map(|item| (item.folder(), stem_of(item)))
        .collect();
    let goes_along = |item: &Item| {
        if item.page() && folders.contains(&item.folder()) {
            return true;
        }
        if main(item) || item.brought.is_none() {
            return false;
        }
        release(item).is_some_and(|key| whole.contains(&key))
            || stems
                .iter()
                .any(|(folder, stem)| *folder == item.folder() && stem_of(item).starts_with(stem))
    };
    all.iter()
        .filter(|item| picked(item) || goes_along(item))
        .cloned()
        .collect()
}

fn stem_of(item: &Item) -> String {
    strip_ext(base_of(&item.path)).to_lowercase()
}

/// The names to remember a pick for: those of the files, and those of the releases they came with.
fn names_of(items: &[Item]) -> Vec<(String, Option<u32>, Form)> {
    let mut names = BTreeMap::new();
    for item in items
        .iter()
        .filter(|item| is_main(item.mode, &item.path) || item.page())
    {
        let called = item.called();
        let release = item
            .brought
            .as_ref()
            .and_then(|release| release_title(item.mode, &release.name));
        let told = item.inside.as_ref().and_then(|i| i.series.clone());
        let told = told.map(|series| (series, None));
        // The name of a folder is not remembered when the files in it can tell.
        let own = (told.is_none() || !called.borrowed).then_some((called.title, called.season));
        for (title, season) in [own, release, told].into_iter().flatten() {
            let key = normalize_title(&title);
            let form = item.form();
            names
                .entry((key, season.unwrap_or(1), form))
                .or_insert((title, season, form));
        }
    }
    names.into_values().collect()
}

/// [`names_of`], as they are remembered.
fn keys_of(items: &[Item]) -> Vec<String> {
    let names = names_of(items).into_iter();
    names
        .map(|(title, season, form)| {
            (
                season_key(&normalize_title(&title), season.unwrap_or(1)),
                form,
            )
        })
        .filter(|(key, _)| !key.is_empty())
        .map(|(key, form)| form.key(key))
        .collect()
}

/// *Not a series*: these files are not matched and not listed until they are put back with `out: false`. What goes along with
/// them is what goes along with a pick. Returns how many.
pub(super) async fn leave_out(
    db: &Db,
    roots: &[Root],
    mode: Mode,
    ids: &[i64],
    out: bool,
) -> Result<usize, IpcError> {
    let chosen: Vec<i64> = with_companions(mode, ids, items(db, roots, false).await?)
        .iter()
        .map(|item| item.id)
        .collect();
    if chosen.is_empty() {
        return Err(IpcError::new(
            "not_found",
            "those files do not wait for a series",
        ));
    }
    db.execute(
        Priority::User,
        sqlx::query(
            "UPDATE files SET left_out_at = CASE WHEN ?2 THEN ?3 END \
             WHERE series_id IS NULL AND id IN (SELECT value FROM json_each(?1))",
        )
        .bind(json_ids(&chosen))
        .bind(out)
        .bind(now_ms()),
    )
    .await?;
    Ok(chosen.len())
}

/// The files of a mode that have no series, one line for each folder of images. With `left_out`, those the user said are none.
pub(super) async fn unsorted(
    db: &Db,
    roots: &[Root],
    mode: Mode,
    matcher: &SeriesMatcher,
    left_out: bool,
) -> Result<Vec<UnsortedFile>, IpcError> {
    let items = items(db, roots, false).await?;
    let able = able(&items);
    let mut lines: Vec<UnsortedFile> = Vec::new();
    let mut folders: BTreeMap<String, usize> = BTreeMap::new();
    for item in items
        .into_iter()
        .zip(able)
        .filter(|(item, able)| *able && item.mode == mode && item.left_out == left_out)
        .map(|(item, _)| item)
    {
        let path = if item.page() {
            let folder = item.folder();
            if let Some(&at) = folders.get(&folder) {
                lines[at].file.bytes += item.size;
                continue;
            }
            folders.insert(folder, lines.len());
            let folder = Path::new(&item.path).parent().unwrap_or(Path::new(""));
            folder.to_string_lossy().into_owned()
        } else {
            item.path.clone()
        };
        let called = item.called();
        let name = base_of(&path).to_string();
        let mut parsed = parse(&name, mode);
        // As filing asks for it, so the answer it got is found again.
        let (title, season) = item
            .brought
            .as_ref()
            .filter(|_| item.in_unsorted())
            .and_then(|release| release_title(mode, &release.name))
            .unwrap_or((called.title, called.season));
        // The line says the name it is asked about. The names of the files of one release can each have their own:
        // `v01 - Red and Blue`, `v08 - Gold & Silver`.
        if !title.trim().is_empty() {
            parsed.title.clone_from(&title);
            parsed.season = season;
        }
        lines.push(UnsortedFile {
            candidates: offers(
                db,
                matcher,
                &item,
                matcher.guesses(db, item.form(), &title, season),
            ),
            file: LibraryFile {
                id: item.id,
                name,
                path,
                bytes: item.size,
                missing: false,
                origin: item.origin,
                resolution: parsed.resolution.clone(),
                group: parsed.group.clone(),
                unit_to: None,
                infohash: None,
                marks: Vec::new(),
                problem: None,
                still: None,
                added_at: None,
            },
            parsed,
        });
    }
    Ok(lines)
}

#[cfg(test)]
mod tests {
    use super::super::inside::tests::cbz;
    use super::super::scan::scan;
    use super::*;
    use crate::db;
    use crate::trackers::ids::anilist_id_sql;
    use crate::trackers::media::{Media, MediaTitle};

    pub(in crate::library::sorting) struct Rig {
        pub dir: tempfile::TempDir,
        pub db: Db,
        pub roots: Vec<Root>,
        storage: Storage,
        pub matcher: SeriesMatcher,
        pub naming: Naming,
        moving: Mutex<()>,
    }

    pub(in crate::library::sorting) fn media(id: i64, title: &str) -> Media {
        Media {
            id,
            title: MediaTitle {
                english: Some(title.into()),
                ..Default::default()
            },
            ..Default::default()
        }
    }

    impl Rig {
        pub async fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let db = db::open(&dir.path().join("enten.db")).await.unwrap();
            let root = |mode, name: &str| {
                let path = dir.path().join(name);
                std::fs::create_dir_all(&path).unwrap();
                Root::new(mode, &path.to_string_lossy())
            };
            let roots = vec![root(Mode::Anime, "Anime"), root(Mode::Manga, "Manga")];
            Self {
                dir,
                db,
                roots,
                storage: Storage {
                    reserve_gb: 5,
                    ..Storage::default()
                },
                matcher: SeriesMatcher::default(),
                naming: Naming::default(),
                moving: Mutex::new(()),
            }
        }

        pub fn put(&self, path: &str) {
            let path = self.dir.path().join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, path.to_string_lossy().as_bytes()).unwrap();
        }

        /// A CBZ with this in its `ComicInfo.xml`.
        pub fn comic(&self, path: &str, info: &str) {
            cbz(&self.dir.path().join(path), info);
        }

        /// An EPUB with text.
        pub fn novel(&self, path: &str) {
            let path = self.dir.path().join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            crate::reader::epub(&path, &[("1.xhtml", "<p>Once upon a time.</p>")], &[]);
        }

        /// The titles of the chapters, by file name.
        pub async fn titles(&self) -> Vec<(String, Option<String>)> {
            let rows: Vec<(String, Option<String>)> = sqlx::query_as(
                "SELECT f.path, u.title FROM files f JOIN units u ON u.id = f.unit_id ORDER BY f.path",
            )
            .fetch_all(&self.db.reader)
            .await
            .unwrap();
            let name = |path: &str| {
                Path::new(path)
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .into()
            };
            rows.into_iter()
                .map(|(path, title)| (name(&path), title))
                .collect()
        }

        /// What AniList would answer for these words.
        pub fn answer(&self, mode: Mode, key: &str, found: &[Media]) {
            self.matcher.anilist().remember(mode, key, found.to_vec());
        }

        pub fn desk(&self) -> Desk<'_> {
            Desk {
                db: &self.db,
                roots: &self.roots,
                storage: &self.storage,
                matcher: &self.matcher,
                client: None,
                infos: true,
                moving: &self.moving,
                naming: &self.naming,
            }
        }

        pub async fn scan(&self) {
            scan(&self.db, &self.roots, None, true).await.unwrap();
        }

        pub async fn sort(&self) -> Vec<i64> {
            let mut linked = Vec::new();
            self.desk()
                .sort(None, |_, id| linked.push(id))
                .await
                .unwrap();
            linked
        }

        pub async fn run(&self, sql: &'static str) {
            self.db
                .write(Priority::User, move |conn| {
                    Box::pin(async move {
                        sqlx::raw_sql(sql).execute(&mut *conn).await?;
                        Ok(())
                    })
                })
                .await
                .unwrap();
        }

        /// Path, AniList id and unit of every file that is there.
        pub async fn files(&self) -> Vec<(String, Option<i64>, Option<f64>)> {
            let rows: Vec<(String, Option<i64>, Option<f64>)> = sqlx::query_as(concat!(
                "SELECT f.path, ",
                anilist_id_sql!("s"),
                ", u.number FROM files f LEFT JOIN series s ON s.id = f.series_id \
                 LEFT JOIN units u ON u.id = f.unit_id WHERE f.missing_at IS NULL ORDER BY f.path"
            ))
            .fetch_all(&self.db.reader)
            .await
            .unwrap();
            rows.into_iter()
                .map(|(path, series, unit)| {
                    let path = Path::new(&path);
                    assert!(path.is_file(), "{path:?}");
                    let below = path.strip_prefix(self.dir.path()).unwrap();
                    let below = below.to_string_lossy().replace('\\', "/");
                    (below, series, unit)
                })
                .collect()
        }

        /// AniList id, episodes on disk and whether it was removed, of every series on the shelf.
        pub async fn shelf(&self) -> Vec<(i64, i64, bool)> {
            sqlx::query_as(concat!(
                "SELECT ",
                anilist_id_sql!("s"),
                ", l.on_disk_units, l.deleted_at IS NOT NULL FROM library_items l \
                 JOIN series s ON s.id = l.series_id ORDER BY 1"
            ))
            .fetch_all(&self.db.reader)
            .await
            .unwrap()
        }

        pub async fn ids(&self, like: &str) -> Vec<i64> {
            sqlx::query_scalar("SELECT id FROM files WHERE path LIKE ?1 ORDER BY path")
                .bind(like.to_string())
                .fetch_all(&self.db.reader)
                .await
                .unwrap()
        }

        /// Marks what is under `Unsorted` as brought by a download that is not in the list any more.
        pub async fn downloaded(&self) {
            self.run("UPDATE files SET origin = 'download' WHERE path LIKE '%Unsorted%'")
                .await;
        }
    }

    pub(in crate::library::sorting) fn at(
        path: &str,
        series: i64,
        unit: f64,
    ) -> (String, Option<i64>, Option<f64>) {
        (path.to_string(), Some(series), Some(unit))
    }

    #[tokio::test]
    async fn what_waited_in_unsorted_goes_beside_its_series_in_another_folder() {
        let mut rig = Rig::new().await;
        let more = rig.dir.path().join("More");
        rig.roots
            .push(Root::new(Mode::Anime, &more.to_string_lossy()));
        rig.put("More/Frieren/Frieren - 01.mkv");
        rig.scan().await;
        rig.answer(Mode::Anime, "frieren", &[media(1, "Frieren")]);
        rig.sort().await;
        rig.run("UPDATE files SET origin = 'download'").await;
        rig.put("Anime/Unsorted/Frieren - 02/Frieren - 02.mkv");
        rig.scan().await;
        rig.downloaded().await;
        rig.sort().await;
        let files = rig.files().await;
        assert_eq!(files.len(), 2);
        assert!(
            files.iter().all(|(path, series, _)| {
                path.starts_with("More/Frieren/") && *series == Some(1)
            })
        );
        assert!(!rig.roots[0].path.join("Unsorted").exists());
    }

    #[tokio::test]
    async fn a_series_that_left_with_a_folder_is_back_with_its_next_file() {
        let rig = Rig::new().await;
        rig.put("Anime/Frieren - 01.mkv");
        rig.scan().await;
        rig.answer(Mode::Anime, "frieren", &[media(1, "Frieren")]);
        rig.sort().await;
        rig.run(
            "UPDATE library_items SET deleted_at = 5; \
             INSERT INTO app_state (key, value, updated_at) VALUES ('folder:anime:x', '{}', 5);",
        )
        .await;
        rig.put("Anime/Frieren - 02.mkv");
        rig.scan().await;
        rig.sort().await;
        assert_eq!(rig.shelf().await, [(1, 2, false)]);
    }

    #[tokio::test]
    async fn files_the_user_placed_are_linked_and_never_moved() {
        let rig = Rig::new().await;
        rig.put("Anime/My shows/Frieren/01 - The Journey's End.mkv");
        rig.put("Anime/My shows/Frieren/02.mkv");
        rig.put("Anime/Unknown thing - 01.mkv");
        rig.put("Manga/Berserk/v07.cbz");
        rig.put("Manga/Berserk/c012/1.jpg");
        rig.put("Manga/Berserk/c012/2.jpg");
        rig.scan().await;
        rig.answer(Mode::Anime, "frieren", &[media(1, "Frieren")]);
        rig.answer(Mode::Manga, "berserk", &[media(2, "Berserk")]);
        rig.answer(Mode::Anime, "unknown thing", &[media(3, "Something else")]);
        assert_eq!(rig.sort().await.len(), 2);
        assert_eq!(
            rig.files().await,
            [
                at("Anime/My shows/Frieren/01 - The Journey's End.mkv", 1, 1.0),
                at("Anime/My shows/Frieren/02.mkv", 1, 2.0),
                ("Anime/Unknown thing - 01.mkv".to_string(), None, None),
                at("Manga/Berserk/c012/1.jpg", 2, 12.0),
                at("Manga/Berserk/c012/2.jpg", 2, 12.0),
                at("Manga/Berserk/v07.cbz", 2, 7.0),
            ]
        );
        assert_eq!(rig.shelf().await, [(1, 2, false), (2, 2, false)]);
        assert!(rig.sort().await.is_empty());
    }

    #[tokio::test]
    async fn the_folder_says_the_series_when_the_name_does_not() {
        let rig = Rig::new().await;
        let weird = "Anime/Mine/Odd Taxi/my own NAME - 08.mkv";
        rig.put(weird);
        rig.put("Anime/Mine/Odd Taxi/my own NAME.mkv");
        rig.put("Anime/Mine/Odd Taxi/Frieren - 02.mkv");
        rig.put("Anime/Mine/Odd Taxi/Odd Taxi - 01.mkv");
        rig.put("Anime/Odd Taxi/Season 2/my own NAME - 03.mkv");
        rig.put("Manga/Berserk/my scans 12/1.jpg");
        rig.put("Manga/Berserk/my scans 12/2.jpg");
        rig.scan().await;
        rig.answer(Mode::Anime, "odd taxi", &[media(1, "ODDTAXI")]);
        rig.answer(
            Mode::Anime,
            "odd taxi season 2",
            &[media(4, "Odd Taxi Season 2")],
        );
        rig.answer(Mode::Anime, "frieren", &[media(2, "Frieren")]);
        rig.answer(Mode::Manga, "berserk", &[media(3, "Berserk")]);
        // The file's own name was not asked about yet: the folder waits.
        rig.sort().await;
        assert!(rig.files().await.contains(&(weird.into(), None, None)));

        rig.answer(Mode::Anime, "my own name", &[media(9, "Something else")]);
        rig.answer(Mode::Anime, "my own name season 2", &[]);
        rig.answer(Mode::Manga, "my scans", &[]);
        rig.sort().await;
        assert_eq!(
            rig.files().await,
            [
                at("Anime/Mine/Odd Taxi/Frieren - 02.mkv", 2, 2.0),
                at(weird, 1, 8.0),
                ("Anime/Mine/Odd Taxi/my own NAME.mkv".into(), None, None),
                at("Anime/Mine/Odd Taxi/Odd Taxi - 01.mkv", 1, 1.0),
                at("Anime/Odd Taxi/Season 2/my own NAME - 03.mkv", 4, 3.0),
                at("Manga/Berserk/my scans 12/1.jpg", 3, 12.0),
                at("Manga/Berserk/my scans 12/2.jpg", 3, 12.0),
            ]
        );
        // The one without a number has the folder's series first, and AniList's own idea after it.
        let lines = unsorted(&rig.db, &rig.roots, Mode::Anime, &rig.matcher, false)
            .await
            .unwrap();
        let offered: Vec<i64> = lines[0]
            .candidates
            .iter()
            .filter_map(|one| one.series.anilist_id())
            .collect();
        assert_eq!((lines.len(), offered), (1, vec![1, 9]));
    }

    #[tokio::test]
    async fn a_comic_says_what_its_name_does_not() {
        let rig = Rig::new().await;
        let berserk = "<Series>Berserk</Series>";
        rig.comic(
            "Manga/x/scan_a.cbz",
            &format!("{berserk}<Number>3</Number><Title>Chapter 3: The Brand</Title>"),
        );
        rig.comic(
            "Manga/x/scan_b.cbz",
            &format!("{berserk}<Volume>2</Volume>"),
        );
        // The name wins, for the series and for the number.
        rig.comic(
            "Manga/x/Vagabond c005.cbz",
            &format!("{berserk}<Number>9</Number><Title>Kojiro</Title>"),
        );
        // Unless the address of AniList is in it.
        rig.comic(
            "Manga/x/Vagabond c006.cbz",
            "<Web>https://anilist.co/manga/3/Pluto</Web>",
        );
        // Says its series, and no number.
        rig.comic("Manga/x/scan_c.cbz", berserk);
        rig.comic(
            "Manga/x/scan_d.cbz",
            "<Series>Nobody knows</Series><Number>1</Number>",
        );
        rig.scan().await;
        for (key, id, title) in [
            ("berserk", 1, "Berserk"),
            ("vagabond", 2, "Vagabond"),
            ("pluto", 3, "Pluto"),
        ] {
            rig.answer(Mode::Manga, key, &[media(id, title)]);
        }
        // Until its own name was asked about, what is inside waits.
        rig.sort().await;
        let waits = ("Manga/x/scan_b.cbz".into(), None, None);
        assert!(rig.files().await.contains(&waits));
        for name in ["scan a", "scan b", "scan c", "scan d", "nobody knows"] {
            rig.answer(Mode::Manga, name, &[]);
        }
        rig.sort().await;
        assert_eq!(
            rig.files().await,
            [
                at("Manga/x/scan_a.cbz", 1, 3.0),
                at("Manga/x/scan_b.cbz", 1, 2.0),
                ("Manga/x/scan_c.cbz".into(), Some(1), None),
                ("Manga/x/scan_d.cbz".into(), None, None),
                at("Manga/x/Vagabond c005.cbz", 2, 5.0),
                at("Manga/x/Vagabond c006.cbz", 3, 6.0),
            ]
        );
        assert_eq!(
            rig.titles().await,
            [
                ("scan_a.cbz".into(), Some("The Brand".into())),
                ("scan_b.cbz".into(), None),
                ("Vagabond c005.cbz".into(), Some("Kojiro".into())),
                ("Vagabond c006.cbz".into(), None),
            ]
        );
    }

    #[tokio::test]
    async fn a_name_that_says_nothing_leaves_it_to_the_comic_and_then_to_the_folder() {
        let rig = Rig::new().await;
        rig.comic("Manga/Tablet/012.cbz", "<Series>Berserk</Series>");
        rig.comic("Manga/Tablet/013.cbz", "<Series>Nobody knows</Series>");
        rig.comic("Manga/Pluto/book.cbz", "<Volume>4</Volume>");
        rig.scan().await;
        // Each of these words is a series too.
        for (key, id, title) in [
            ("tablet", 1, "Tablet"),
            ("berserk", 2, "Berserk"),
            ("pluto", 3, "Pluto"),
            ("book", 4, "Book"),
        ] {
            rig.answer(Mode::Manga, key, &[media(id, title)]);
        }
        rig.sort().await;
        assert_eq!(
            rig.files().await,
            [
                at("Manga/Pluto/book.cbz", 3, 4.0),
                at("Manga/Tablet/012.cbz", 2, 12.0),
                ("Manga/Tablet/013.cbz".into(), None, None),
            ]
        );
        rig.answer(Mode::Manga, "nobody knows", &[]);
        rig.sort().await;
        assert_eq!(rig.files().await[2], at("Manga/Tablet/013.cbz", 1, 13.0));
        // A pick there is for that series, not for all there is in the folder.
        let ids = rig.ids("%013.cbz").await;
        rig.desk()
            .pick(Mode::Manga, &ids, &SeriesRef::anilist(3))
            .await
            .unwrap();
        rig.comic("Manga/Tablet/014.cbz", "<Series>Berserk</Series>");
        rig.comic("Manga/Tablet/015.cbz", "<Series>Nobody knows</Series>");
        rig.scan().await;
        rig.sort().await;
        let files = rig.files().await;
        assert!(files.contains(&at("Manga/Tablet/014.cbz", 2, 14.0)));
        assert!(files.contains(&at("Manga/Tablet/015.cbz", 3, 15.0)));
    }

    #[tokio::test]
    async fn what_the_user_picked_goes_before_what_a_comic_says() {
        let rig = Rig::new().await;
        rig.answer(Mode::Manga, "berserk", &[media(1, "Berserk")]);
        rig.answer(Mode::Manga, "pluto", &[media(3, "Pluto")]);
        let info = |number: u32| {
            format!(
                "<Series>Some scans</Series><Number>{number}</Number><Title>One</Title>\
                 <Web>https://anilist.co/manga/3</Web>"
            )
        };
        rig.comic("Manga/x/Odd c001.cbz", &info(1));
        rig.scan().await;
        rig.sort().await;
        assert_eq!(rig.files().await, [at("Manga/x/Odd c001.cbz", 3, 1.0)]);
        let ids = rig.ids("%").await;
        rig.desk()
            .pick(Mode::Manga, &ids, &SeriesRef::anilist(1))
            .await
            .unwrap();
        // The title went with the file: the chapter it left has none.
        let left: Vec<(i64, Option<String>)> = sqlx::query_as(concat!(
            "SELECT ",
            anilist_id_sql!("s"),
            ", u.title FROM units u JOIN series s ON s.id = u.series_id ORDER BY 1"
        ))
        .fetch_all(&rig.db.reader)
        .await
        .unwrap();
        assert_eq!(left.last(), Some(&(3, None)));
        assert_eq!(left.first(), Some(&(1, Some("One".into()))));
        // The next one with that name, whatever it says.
        rig.comic("Manga/x/Odd c002.cbz", &info(2));
        rig.scan().await;
        rig.sort().await;
        assert_eq!(rig.files().await[1], at("Manga/x/Odd c002.cbz", 1, 2.0));
    }

    #[tokio::test]
    async fn a_novel_goes_to_the_novel_and_its_manga_to_the_manga() {
        let rig = Rig::new().await;
        let of = |id, title, format: &str| Media {
            format: Some(format.into()),
            popularity: Some(id),
            ..media(id, title)
        };
        let both = [of(26, "Apothecary", "NOVEL"), of(99, "Apothecary", "MANGA")];
        rig.answer(Mode::Manga, "apothecary", &both);
        rig.answer(Mode::Manga, "apothecary +novel", &both);
        // Only as one of the two.
        rig.answer(Mode::Manga, "pluto +novel", &[of(3, "Pluto", "MANGA")]);
        rig.answer(Mode::Manga, "overlord", &[of(4, "Overlord", "NOVEL")]);
        rig.novel("Manga/x/Apothecary v01.epub");
        rig.put("Manga/x/Apothecary v01.cbz");
        rig.novel("Manga/x/Pluto v01.epub");
        rig.put("Manga/x/Overlord v01.cbz");
        rig.scan().await;
        rig.sort().await;
        let none = |path: &str| (path.to_string(), None, None);
        assert_eq!(
            rig.files().await,
            [
                at("Manga/x/Apothecary v01.cbz", 99, 1.0),
                at("Manga/x/Apothecary v01.epub", 26, 1.0),
                none("Manga/x/Overlord v01.cbz"),
                none("Manga/x/Pluto v01.epub"),
            ]
        );
        let waiting = unsorted(&rig.db, &rig.roots, Mode::Manga, &rig.matcher, false)
            .await
            .unwrap();
        let first: Vec<i64> = waiting
            .iter()
            .filter_map(|one| one.candidates[0].series.anilist_id())
            .collect();
        assert_eq!(first, [4, 3]);

        // What the user says counts for the next ones of the same kind, and for no others.
        let ids = rig.ids("%Pluto%").await;
        rig.desk()
            .pick(Mode::Manga, &ids, &SeriesRef::anilist(3))
            .await
            .unwrap();
        rig.answer(Mode::Manga, "pluto", &[of(5, "Pluto", "MANGA")]);
        rig.novel("Manga/x/Pluto v02.epub");
        rig.put("Manga/x/Pluto v03.cbz");
        rig.scan().await;
        rig.sort().await;
        let files = rig.files().await;
        assert!(
            files.contains(&at("Manga/x/Pluto v02.epub", 3, 2.0)),
            "{files:?}"
        );
        assert!(
            files.contains(&at("Manga/x/Pluto v03.cbz", 5, 3.0)),
            "{files:?}"
        );
    }

    #[tokio::test]
    async fn an_info_file_says_the_series_without_asking_anybody() {
        let rig = Rig::new().await;
        let info = |folder: &str, json: &str| {
            let home = rig.dir.path().join(folder).join(".enten");
            std::fs::create_dir_all(&home).unwrap();
            std::fs::write(home.join("series.json"), json).unwrap();
        };
        // "Berserk" was corrected by hand on another computer.
        info(
            "Manga/Berserk",
            r#"{"enten":1,"mode":"manga","anilist":22,"title":"The other one",
                "series":{"romaji":"Boushoku no Berserk","format":"MANGA","adult":true},"names":[{"name":"berserk"}]}"#,
        );
        info(
            "Anime/Vinland Saga",
            r#"{"enten":1,"mode":"anime","anilist":31,"series":{"romaji":"Vinland Saga"},"names":[{"name":"vinland saga"}]}"#,
        );
        // Of the other mode.
        info(
            "Anime/Pluto",
            r#"{"enten":1,"mode":"manga","anilist":9,"series":{"romaji":"Pluto"}}"#,
        );
        rig.put("Manga/Berserk/Berserk v01.cbz");
        rig.put("Manga/Berserk/012.cbz");
        rig.put("Manga/Berserk/Pluto v02.cbz");
        rig.put("Manga/Berserk/my scans c003.cbz");
        // One of its names, and nobody knows which chapter.
        rig.put("Manga/Berserk/Berserk.cbz");
        rig.put("Anime/Vinland Saga/Vinland Saga - 01.mkv");
        rig.put("Anime/Vinland Saga/Vinland Saga S02E01.mkv");
        rig.put("Anime/Pluto/Pluto - 01.mkv");
        rig.scan().await;
        rig.sort().await;
        let mut wanted = vec![
            ("Anime/Pluto/Pluto - 01.mkv".to_string(), None, None),
            at("Anime/Vinland Saga/Vinland Saga - 01.mkv", 31, 1.0),
            (
                "Anime/Vinland Saga/Vinland Saga S02E01.mkv".to_string(),
                None,
                None,
            ),
            at("Manga/Berserk/012.cbz", 22, 12.0),
            at("Manga/Berserk/Berserk v01.cbz", 22, 1.0),
            ("Manga/Berserk/Berserk.cbz".to_string(), None, None),
            ("Manga/Berserk/my scans c003.cbz".to_string(), None, None),
            ("Manga/Berserk/Pluto v02.cbz".to_string(), None, None),
        ];
        assert_eq!(rig.files().await, wanted);
        // The title is back, and it hides what is for adults before AniList is asked.
        let row: (String, String, i64, i64) = sqlx::query_as(
            "SELECT title_user, format, json_extract(metadata_json, '$.adult'), json_extract(metadata_json, '$.told') FROM series \
             WHERE id = (SELECT series_id FROM series_external_ids WHERE external_id = '22')",
        )
        .fetch_one(&rig.db.reader)
        .await
        .unwrap();
        assert_eq!(row, ("The other one".into(), "MANGA".into(), 1, 1));

        // The names it does not know are asked about first.
        rig.answer(Mode::Manga, "pluto", &[media(9, "Pluto")]);
        rig.answer(Mode::Manga, "my scans", &[]);
        rig.sort().await;
        wanted[6] = at("Manga/Berserk/my scans c003.cbz", 22, 3.0);
        wanted[7] = at("Manga/Berserk/Pluto v02.cbz", 9, 2.0);
        assert_eq!(rig.files().await, wanted);
        // What the user picks here goes before it. A title the user takes away does not come back.
        let ids = rig.ids("%Berserk v01.cbz").await;
        rig.desk()
            .pick(Mode::Manga, &ids, &SeriesRef::anilist(9))
            .await
            .unwrap();
        rig.run("UPDATE series SET title_user = NULL").await;
        rig.put("Manga/Berserk/Berserk v02.cbz");
        rig.put("Manga/Berserk/013.cbz");
        rig.scan().await;
        rig.sort().await;
        let files = rig.files().await;
        assert!(files.contains(&at("Manga/Berserk/Berserk v02.cbz", 9, 2.0)));
        let titles: i64 = sqlx::query_scalar("SELECT COUNT(title_user) FROM series")
            .fetch_one(&rig.db.reader)
            .await
            .unwrap();
        assert_eq!(titles, 0);
    }

    #[tokio::test]
    async fn a_comic_that_changed_is_read_again() {
        let rig = Rig::new().await;
        rig.answer(Mode::Manga, "berserk", &[media(1, "Berserk")]);
        rig.comic("Manga/Berserk c001.cbz", "");
        rig.scan().await;
        rig.sort().await;
        assert_eq!(rig.titles().await[0].1, None);
        rig.comic(
            "Manga/Berserk c001.cbz",
            "<Title>The Black Swordsman</Title>",
        );
        rig.scan().await;
        // Told, so an open page shows the title.
        assert_eq!(rig.sort().await.len(), 1);
        assert_eq!(
            rig.titles().await[0].1.as_deref(),
            Some("The Black Swordsman")
        );
        assert!(rig.sort().await.is_empty());
    }

    #[tokio::test]
    async fn an_unsorted_download_of_comics_is_filed_by_what_they_say() {
        let rig = Rig::new().await;
        let folder = "Manga/Unsorted/release-77";
        let info = |number: u32| format!("<Series>Berserk</Series><Number>{number}</Number>");
        rig.comic(&format!("{folder}/aa.cbz"), &info(1));
        rig.comic(&format!("{folder}/bb.cbz"), &info(2));
        rig.scan().await;
        rig.downloaded().await;
        rig.answer(Mode::Manga, "berserk", &[media(1, "Berserk")]);
        for name in ["release 77", "release", "aa", "bb"] {
            rig.answer(Mode::Manga, name, &[]);
        }
        rig.sort().await;
        let files = rig.files().await;
        let units: Vec<_> = files.iter().map(|file| (file.1, file.2)).collect();
        assert_eq!(
            units,
            [(Some(1), Some(1.0)), (Some(1), Some(2.0))],
            "{files:?}"
        );
        assert!(
            files
                .iter()
                .all(|file| file.0.starts_with("Manga/Berserk/")),
            "{files:?}"
        );
    }

    #[tokio::test]
    async fn a_folder_that_only_sounds_like_a_series_needs_more() {
        let rig = Rig::new().await;
        rig.put("Anime/Rainy/my own NAME - 08.mkv");
        rig.scan().await;
        rig.answer(Mode::Anime, "my own name", &[]);
        rig.answer(Mode::Anime, "rainy", &[media(1, "Rainy Boy")]);
        rig.answer(Mode::Anime, "frieren", &[media(2, "Frieren")]);
        assert!(rig.sort().await.is_empty());
        // A word in common.
        rig.put("Anime/Rainy/a rainy thing - 03.mkv");
        rig.scan().await;
        rig.answer(Mode::Anime, "a rainy thing", &[]);
        assert_eq!(rig.sort().await.len(), 1);
        // And now the files beside it say so.
        assert_eq!(rig.sort().await.len(), 1);
        assert_eq!(
            rig.files().await,
            [
                at("Anime/Rainy/a rainy thing - 03.mkv", 1, 3.0),
                at("Anime/Rainy/my own NAME - 08.mkv", 1, 8.0),
            ]
        );
        // A title of the series, with one stray file; and a collection that is called like a series.
        rig.put("Anime/Berserk/Frieren - 01.mkv");
        rig.put("Anime/Berserk/my own NAME - 05.mkv");
        rig.put("Anime/Another/Frieren - 02.mkv");
        rig.put("Anime/Another/Trigun - 01.mkv");
        rig.put("Anime/Another/my own NAME - 05.mkv");
        rig.scan().await;
        rig.answer(Mode::Anime, "berserk", &[media(5, "Berserk")]);
        rig.answer(Mode::Anime, "trigun", &[media(6, "Trigun")]);
        rig.answer(Mode::Anime, "another", &[media(7, "Another")]);
        rig.sort().await;
        let files = rig.files().await;
        assert!(files.contains(&at("Anime/Berserk/my own NAME - 05.mkv", 5, 5.0)));
        assert!(files.contains(&("Anime/Another/my own NAME - 05.mkv".into(), None, None)));
    }

    #[tokio::test]
    async fn a_series_the_user_removed_is_not_brought_back() {
        let rig = Rig::new().await;
        rig.put("Anime/Frieren - 01.mkv");
        rig.scan().await;
        rig.answer(Mode::Anime, "frieren", &[media(1, "Frieren")]);
        rig.sort().await;
        rig.run("UPDATE library_items SET deleted_at = 5").await;
        rig.put("Anime/Frieren - 02.mkv");
        rig.scan().await;
        rig.sort().await;
        assert_eq!(rig.files().await[1], at("Anime/Frieren - 02.mkv", 1, 2.0));
        assert_eq!(rig.shelf().await, [(1, 2, true)]);
        // Picking it by hand is asking for it.
        let ids = rig.ids("%02.mkv").await;
        rig.desk()
            .pick(Mode::Anime, &ids, &SeriesRef::anilist(1))
            .await
            .unwrap();
        assert_eq!(rig.shelf().await, [(1, 2, false)]);
    }

    #[tokio::test]
    async fn an_unsorted_download_is_filed_once_its_series_is_sure() {
        let rig = Rig::new().await;
        let folder = "Anime/Unsorted/[Kira] Sousou (1080p)";
        for name in ["Sousou - 01.mkv", "Sousou - 02.mkv"] {
            rig.put(&format!("{folder}/{name}"));
        }
        rig.scan().await;
        rig.put(&format!("{folder}/Sousou - 01.en.ass"));
        rig.put(&format!("{folder}/notes.txt"));
        // Those two have rows because filing wrote them.
        for name in ["Sousou - 01.en.ass", "notes.txt"] {
            let path = rig.dir.path().join(folder).join(name);
            let path: PathBuf = path.components().collect();
            let insert = sqlx::query(
                "INSERT INTO files (path, size_bytes, mtime, origin, seen_at) VALUES (?1, 1, 1, 'download', 1)",
            )
            .bind(path.to_string_lossy().into_owned());
            rig.db.execute(Priority::User, insert).await.unwrap();
        }
        rig.downloaded().await;
        rig.sort().await;
        assert!(rig.files().await.iter().all(|file| file.1.is_none()));

        rig.answer(Mode::Anime, "frieren", &[media(1, "Frieren")]);
        let lines = unsorted(&rig.db, &rig.roots, Mode::Anime, &rig.matcher, false)
            .await
            .unwrap();
        assert_eq!(lines.len(), 2);
        let ids: Vec<i64> = lines.iter().map(|line| line.file.id).collect();
        let done = rig
            .desk()
            .pick(Mode::Anime, &ids, &SeriesRef::anilist(1))
            .await
            .unwrap();
        assert_eq!((done.linked, done.filed), (4, 4));
        assert_eq!(
            rig.files().await,
            [
                ("Anime/Frieren/Extras/notes.txt".to_string(), Some(1), None),
                (
                    "Anime/Frieren/Season 01/Frieren - S01E01 [Kira][1080p].en.ass".to_string(),
                    Some(1),
                    None
                ),
                at(
                    "Anime/Frieren/Season 01/Frieren - S01E01 [Kira][1080p].mkv",
                    1,
                    1.0
                ),
                at(
                    "Anime/Frieren/Season 01/Frieren - S01E02 [Kira][1080p].mkv",
                    1,
                    2.0
                ),
            ]
        );
        assert!(!rig.roots[0].path.join("Unsorted").exists());
        // The next one with that name needs nobody.
        rig.put("Anime/Unsorted/[Kira] Sousou - 03 (1080p)/[Kira] Sousou - 03 (1080p).mkv");
        rig.scan().await;
        rig.downloaded().await;
        rig.sort().await;
        assert!(rig.files().await.contains(&at(
            "Anime/Frieren/Season 01/Frieren - S01E03 [Kira][1080p].mkv",
            1,
            3.0
        )));
    }

    #[tokio::test]
    async fn a_wrong_series_can_be_corrected() {
        let rig = Rig::new().await;
        let name = "[Kira] One-Punch Man S3 - 12 (480p).mkv";
        rig.put("Anime/One-Punch Man/Season 03/One-Punch Man - S03E12 [Kira][480p].mkv");
        rig.put("Anime/Mine/One-Punch Man S3 - 01.mkv");
        rig.scan().await;
        rig.answer(
            Mode::Anime,
            "x",
            &[
                media(1, "One-Punch Man"),
                media(3, "One-Punch Man Season 3"),
            ],
        );
        // An older version took both for the first season.
        let all = rig.ids("%").await;
        rig.desk()
            .pick(Mode::Anime, &all, &SeriesRef::anilist(1))
            .await
            .unwrap();
        rig.run("DELETE FROM series_aliases").await;
        rig.run(
            "INSERT INTO torrents (id, infohash, name, magnet, save_path, state, added_at) \
               VALUES (1, 'aa', '[Kira] One-Punch Man S3 - 12 (480p).mkv', '', '', 'completed', 1); \
             INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) \
               VALUES (1, 1, 0, '[Kira] One-Punch Man S3 - 12 (480p).mkv', 5); \
             UPDATE files SET torrent_file_id = 1, torrent_id = 1, origin = 'download' WHERE path LIKE '%S03E12%'",
        )
        .await;
        assert_eq!(rig.shelf().await, [(1, 2, false)]);

        let done = rig
            .desk()
            .pick(Mode::Anime, &all, &SeriesRef::anilist(3))
            .await
            .unwrap();
        assert_eq!((done.linked, done.filed, done.left.len()), (2, 1, 1));
        assert_eq!(
            rig.files().await,
            [
                at("Anime/Mine/One-Punch Man S3 - 01.mkv", 3, 1.0),
                at(
                    "Anime/One-Punch Man Season 3/Season 03/One-Punch Man Season 3 - S03E12 [Kira][480p].mkv",
                    3,
                    12.0
                ),
            ]
        );
        // Nothing else had put the first season on the shelf.
        assert_eq!(rig.shelf().await, [(3, 2, false)]);
        let client = reqwest::Client::new();
        let next = rig
            .matcher
            .resolve(&rig.db, &client, Mode::Anime, name)
            .await
            .unwrap();
        assert_eq!(next, Some(done.series_id));
    }

    #[tokio::test]
    async fn a_file_that_was_tidied_still_follows_its_series() {
        let rig = Rig::new().await;
        // *Tidy names* made these from what the library knows. The first release says more, the other nothing.
        rig.put("Anime/One-Punch Man/Season 03/One-Punch Man - S03E12.mkv");
        rig.put("Anime/One-Punch Man/Season 03/One-Punch Man - S03E11.mkv");
        rig.scan().await;
        rig.answer(
            Mode::Anime,
            "x",
            &[
                media(1, "One-Punch Man"),
                media(3, "One-Punch Man Season 3"),
            ],
        );
        let all = rig.ids("%").await;
        rig.desk()
            .pick(Mode::Anime, &all, &SeriesRef::anilist(1))
            .await
            .unwrap();
        rig.run(
            "INSERT INTO torrents (id, infohash, name, magnet, save_path, state, added_at) \
               VALUES (1, 'aa', '[Kira] One-Punch Man S3 - 12 (480p).mkv', '', '', 'completed', 1), \
                      (2, 'bb', 'opm.batch', '', '', 'completed', 1); \
             INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) \
               VALUES (1, 1, 0, '[Kira] One-Punch Man S3 - 12 (480p).mkv', 5), (2, 2, 0, 'opm.batch/video.mkv', 5); \
             UPDATE files SET torrent_file_id = 1, torrent_id = 1, origin = 'download' WHERE path LIKE '%E12%'; \
             UPDATE files SET torrent_file_id = 2, torrent_id = 2, origin = 'download' WHERE path LIKE '%E11%'",
        )
        .await;
        let done = rig
            .desk()
            .pick(Mode::Anime, &all, &SeriesRef::anilist(3))
            .await
            .unwrap();
        assert_eq!((done.linked, done.filed, done.left.len()), (2, 1, 1));
        assert_eq!(
            rig.files().await,
            [
                at(
                    "Anime/One-Punch Man Season 3/Season 03/One-Punch Man Season 3 - S03E12 [Kira][480p].mkv",
                    3,
                    12.0
                ),
                at(
                    "Anime/One-Punch Man/Season 03/One-Punch Man - S03E11.mkv",
                    3,
                    11.0
                ),
            ]
        );
    }

    #[tokio::test]
    async fn a_download_the_user_moved_is_only_linked() {
        let rig = Rig::new().await;
        rig.put("Anime/Best of/Frieren - 01.mkv");
        rig.scan().await;
        rig.run("UPDATE files SET origin = 'download'").await;
        rig.answer(Mode::Anime, "frieren", &[media(1, "Frieren")]);
        rig.sort().await;
        assert_eq!(
            rig.files().await,
            [at("Anime/Best of/Frieren - 01.mkv", 1, 1.0)]
        );
    }

    #[tokio::test]
    async fn a_film_is_its_only_episode_and_an_extra_is_none() {
        let rig = Rig::new().await;
        rig.put("Anime/A Silent Voice (2016)/A Silent Voice (2016) [1080p].mkv");
        rig.put("Anime/A Silent Voice (2016)/Extras/Interview.mkv");
        rig.scan().await;
        let film = Media {
            format: Some("MOVIE".into()),
            episodes: Some(1),
            ..media(1, "A Silent Voice")
        };
        rig.answer(Mode::Anime, "a silent voice", &[film]);
        rig.sort().await;
        let units: Vec<Option<f64>> = rig.files().await.into_iter().map(|f| f.2).collect();
        assert_eq!(units, [Some(1.0), None]);
    }

    #[tokio::test]
    async fn a_chapter_of_images_is_one_line_and_is_picked_whole() {
        let rig = Rig::new().await;
        for page in ["1.jpg", "2.jpg", "3.jpg"] {
            rig.put(&format!("Manga/Obscure/c004/{page}"));
        }
        rig.put("Manga/Other v01.cbz");
        rig.scan().await;
        let lines = unsorted(&rig.db, &rig.roots, Mode::Manga, &rig.matcher, false)
            .await
            .unwrap();
        let names: Vec<&str> = lines.iter().map(|line| line.file.name.as_str()).collect();
        assert_eq!(names, ["c004", "Other v01.cbz"]);
        assert!(
            unsorted(&rig.db, &rig.roots, Mode::Anime, &rig.matcher, false)
                .await
                .unwrap()
                .is_empty()
        );
        rig.answer(Mode::Manga, "y", &[media(9, "Obscure")]);
        let done = rig
            .desk()
            .pick(Mode::Manga, &[lines[0].file.id], &SeriesRef::anilist(9))
            .await
            .unwrap();
        assert_eq!((done.linked, done.filed), (3, 0));
        assert_eq!(rig.shelf().await, [(9, 1, false)]);
    }

    /// *Not a series*: it is not listed and not matched, also not with a sure answer, until it is put back. A pick ends it too.
    #[tokio::test]
    async fn what_is_left_out_waits_for_nothing() {
        let rig = Rig::new().await;
        rig.put("Anime/Home videos/Birthday - 01.mkv");
        rig.put("Anime/Other - 01.mkv");
        for page in ["1.jpg", "2.jpg"] {
            rig.put(&format!("Manga/My drawings/c001/{page}"));
        }
        rig.scan().await;
        let lines = async |mode, out| -> Vec<(i64, String)> {
            let found = unsorted(&rig.db, &rig.roots, mode, &rig.matcher, out).await;
            let found = found.unwrap().into_iter();
            found.map(|line| (line.file.id, line.file.name)).collect()
        };
        let leave = async |mode, id, out| leave_out(&rig.db, &rig.roots, mode, &[id], out).await;

        // A folder of images goes whole.
        let drawings = lines(Mode::Manga, false).await[0].0;
        assert_eq!(leave(Mode::Manga, drawings, true).await.unwrap(), 2);
        assert!(lines(Mode::Manga, false).await.is_empty());
        assert_eq!(lines(Mode::Manga, true).await.len(), 1);

        let waiting = lines(Mode::Anime, false).await;
        let (birthday, _) = waiting
            .iter()
            .find(|(_, name)| name.starts_with("Birthday"))
            .cloned()
            .unwrap();
        leave(Mode::Anime, birthday, true).await.unwrap();
        rig.answer(Mode::Anime, "birthday", &[media(1, "Birthday")]);
        rig.answer(Mode::Anime, "other", &[media(2, "Other")]);
        rig.scan().await;
        rig.sort().await;
        assert!(lines(Mode::Anime, false).await.is_empty());
        assert_eq!(
            lines(Mode::Anime, true).await,
            [(birthday, "Birthday - 01.mkv".to_string())]
        );

        // Put back, it is matched like any other.
        leave(Mode::Anime, birthday, false).await.unwrap();
        assert_eq!(lines(Mode::Anime, false).await.len(), 1);
        rig.sort().await;
        assert!(lines(Mode::Anime, false).await.is_empty());
        // It has a series now, so it cannot be left out.
        let refused = leave(Mode::Anime, birthday, true).await.unwrap_err();
        assert_eq!(refused.code, "not_found");

        // The user can still say what one that was left out is.
        rig.answer(Mode::Manga, "y", &[media(9, "Drawings")]);
        let picked = rig
            .desk()
            .pick(Mode::Manga, &[drawings], &SeriesRef::anilist(9))
            .await
            .unwrap();
        assert_eq!(picked.linked, 2);
        assert!(lines(Mode::Manga, true).await.is_empty());
    }

    /// Volumes of one manga whose names each say the part of the story they are.
    #[tokio::test]
    async fn volumes_with_a_name_of_their_own_are_one_series() {
        const PARTS: [&str; 4] = [
            "v01 - Red and Blue v01 (2018)",
            "v02 - Red and Blue v02 (2018)",
            "v08 - Gold & Silver v01 (2018)",
            "v56 - X•Y v01 (2022)",
        ];
        const PACK: &str = "Pokémon Adventures (Digital) (Fan)";
        for place in ["Unsorted, listed", "Unsorted", "placed"] {
            let rig = Rig::new().await;
            let below = if place == "placed" { "" } else { "Unsorted/" };
            for part in PARTS {
                rig.comic(
                    &format!("Manga/{below}{PACK}/Pokémon Adventures {part} (Digital) (Fan).cbz"),
                    "<ComicInfo/>",
                );
            }
            rig.scan().await;
            rig.downloaded().await;
            if place == "Unsorted, listed" {
                rig.run(
                    "INSERT INTO torrents (id, infohash, name, magnet, save_path, state, added_at, mode) \
                       VALUES (1, 'aa', 'Pokémon Adventures (Digital) (Fan)', '', '', 'completed', 1, 'manga'); \
                     INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) \
                       SELECT id, 1, id, substr(path, instr(path, 'Pokémon Adventures (Digital)')), 5 FROM files; \
                     UPDATE files SET torrent_file_id = id, torrent_id = 1",
                )
                .await;
            }
            let lines = unsorted(&rig.db, &rig.roots, Mode::Manga, &rig.matcher, false)
                .await
                .unwrap();
            let names: Vec<_> = lines
                .iter()
                .map(|line| (line.parsed.title.as_str(), line.parsed.season))
                .collect();
            assert_eq!(names, [("Pokémon Adventures", None); 4], "{place}");

            rig.answer(
                Mode::Manga,
                "pokemon adventures",
                &[media(30928, "Pokémon Adventures")],
            );
            rig.sort().await;
            let units: Vec<_> = rig
                .files()
                .await
                .into_iter()
                .map(|(_, series, unit)| (series, unit))
                .collect();
            let wanted = [1.0, 2.0, 8.0, 56.0].map(|unit| (Some(30928), Some(unit)));
            assert_eq!(units, wanted, "{place}");
        }
    }

    #[tokio::test]
    async fn picking_nothing_or_an_unknown_series_is_an_error() {
        let rig = Rig::new().await;
        rig.answer(Mode::Anime, "x", &[media(1, "Frieren")]);
        let code = async |ids: &[i64], id| {
            let done = rig
                .desk()
                .pick(Mode::Anime, ids, &SeriesRef::anilist(id))
                .await;
            done.unwrap_err().code
        };
        assert_eq!(code(&[7], 1).await, "not_found");
        assert_eq!(code(&[7], 2).await, "not_found");
    }
}
