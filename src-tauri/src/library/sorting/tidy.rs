//! *Tidy names* (`docs/reference/library.md` §6.13-10): which files of the library would be called something else by the
//! templates in use. A name is made from what the library knows of a file, not from the name it has.

use super::super::layout::{MAX_FOLDER, UnitKind, clean, cut, ext_of};
use super::super::moving::{Step, subtitles_of};
use super::super::names::names_a_series;
use super::super::naming::{Facts, Named, Names};
use super::super::scan::is_there;
use super::*;

/// `tidy_list` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TidyFile {
    /// The file, the first page of a chapter made of images, or the first of the extras of a series.
    pub file_id: i64,
    pub series_id: i64,
    pub title: String,
    /// Both below the folder of the library, with `/`.
    pub from: String,
    pub to: String,
    /// Enten put it where it is.
    pub ticked: bool,
    /// Why it cannot be renamed: qBittorrent may still use it, or its folder is not connected.
    pub locked: Option<&'static str>,
    /// Subtitles that go with it.
    pub along: usize,
    /// The extras of a series are one line.
    pub count: usize,
}

/// One line of the list, and what it takes to do it.
#[derive(Debug, Clone)]
pub(in crate::library) struct Line {
    pub file: TidyFile,
    pub root: PathBuf,
    pub steps: Vec<Step>,
    /// The name without a number. Extras have one each, in their steps.
    pub want: Option<PathBuf>,
    /// A torrent reads one of them.
    pub shared: bool,
}

/// What the row of a file says about it.
#[derive(Debug, Clone, Default, sqlx::FromRow)]
pub(super) struct Row {
    id: i64,
    kind: Option<String>,
    number: Option<f64>,
    unit_to: Option<f64>,
    volume: Option<i64>,
    grp: Option<String>,
    res: Option<String>,
    shared: bool,
}

impl Row {
    fn unit(&self) -> Option<UnitRef> {
        Some(UnitRef {
            kind: UnitKind::of(self.kind.as_deref()?)?,
            number: self.number?,
            to: self.unit_to,
            volume: self.volume,
        })
    }
}

/// A file, or a chapter made of images, that has a name of its own.
struct Known<'a> {
    item: &'a Item,
    row: &'a Row,
    series: &'a SeriesName,
    unit: UnitRef,
    kind: Named,
    season: u32,
}

impl Known<'_> {
    /// Below the folder of the library. `titled`: with the title of the episode.
    fn place(&self, names: &Names, titled: bool) -> PathBuf {
        let title = clean(&self.series.title);
        let inside = self.item.inside.as_ref();
        let told = inside.filter(|_| self.unit.kind == UnitKind::Chapter && self.unit.to.is_none());
        let unit_title = self
            .series
            .title_of(&self.unit)
            .or_else(|| told.and_then(|inside| inside.title.as_deref()));
        let facts = Facts {
            title: cut(&title, MAX_FOLDER),
            year: self.series.year,
            season: self.season,
            unit: Some(&self.unit),
            unit_title: unit_title.filter(|_| titled),
            group: self.row.grp.as_deref(),
            res: self.row.res.as_deref(),
        };
        let root_len = self.item.root.as_os_str().len();
        if self.item.page() {
            names.folder(self.kind, &facts, root_len)
        } else {
            let ext = ext_of(&self.item.path);
            names.file(self.kind, &facts, &ext, root_len)
        }
    }

    /// It has the name that one of the templates makes, so Enten gave it.
    fn named_by(&self, naming: &Naming) -> bool {
        let here = path_key(&thing_of(self.item).to_string_lossy());
        naming.all().any(|names| {
            [true, false].into_iter().any(|titled| {
                let place = self.item.root.join(self.place(names, titled));
                path_key(&place.to_string_lossy()) == here
            })
        })
    }
}

/// The file, or the folder of a chapter made of images.
fn thing_of(item: &Item) -> PathBuf {
    let path = Path::new(&item.path);
    match path.parent().filter(|_| item.page()) {
        Some(folder) => folder.to_path_buf(),
        None => path.to_path_buf(),
    }
}

/// Everything of one series that is here.
struct Ours<'a> {
    series: &'a SeriesName,
    items: Vec<&'a Item>,
}

impl Ours<'_> {
    /// A film with an episode 2 is none.
    fn single(&self, rows: &HashMap<i64, Row>) -> bool {
        self.series.single
            && self.items.iter().all(|item| {
                let unit = rows.get(&item.id).and_then(Row::unit);
                unit.is_none_or(|unit| unit.number == 1.0 && unit.to.is_none())
            })
    }
}

fn known<'a>(
    item: &'a Item,
    row: &'a Row,
    series: &'a SeriesName,
    single: bool,
) -> Option<Known<'a>> {
    let unit = row.unit()?;
    if !is_main(item.mode, &item.path) && !item.page() {
        return None;
    }
    let called = item.called();
    let kind = match unit.kind {
        UnitKind::Episode if single => Named::Film,
        UnitKind::Episode => Named::Episode,
        UnitKind::Volume => Named::Volume,
        UnitKind::Chapter => Named::Chapter,
    };
    let volume = called.unit.and_then(|unit| unit.volume);
    Some(Known {
        item,
        row,
        series,
        unit: UnitRef {
            volume: volume.or(unit.volume),
            ..unit
        },
        kind,
        season: called
            .season
            .or_else(|| parse(&series.title, item.mode).season)
            .unwrap_or(1),
    })
}

/// True when Enten gave this file the name it has with *Tidy names*, whatever its release was called.
pub(super) async fn tidied(
    db: &Db,
    item: &Item,
    series: &SeriesName,
    naming: &Naming,
) -> Result<bool, IpcError> {
    let rows = rows(db, Some(&[item.id])).await?;
    let found = rows.get(&item.id).is_some_and(|row| {
        let single = series.single && row.number == Some(1.0) && row.unit_to.is_none();
        known(item, row, series, single).is_some_and(|known| known.named_by(naming))
    });
    Ok(found)
}

async fn rows(db: &Db, ids: Option<&[i64]>) -> Result<HashMap<i64, Row>, IpcError> {
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT f.id, u.kind, u.number, f.unit_to, u.volume, json_extract(f.quality, '$.group') AS grp, \
           json_extract(f.quality, '$.res') AS res, \
           f.torrent_file_id IS NOT NULL OR EXISTS (SELECT 1 FROM shared_files WHERE file_id = f.id) AS shared \
         FROM files f LEFT JOIN units u ON u.id = f.unit_id \
         WHERE f.missing_at IS NULL AND f.series_id IS NOT NULL AND (?1 IS NULL OR f.id IN (SELECT value FROM json_each(?1)))",
    )
    .bind(ids.map(json_ids))
    .fetch_all(&db.reader)
    .await?;
    Ok(rows.into_iter().map(|row| (row.id, row)).collect())
}

/// Something that gets another name, before it is known whether that one is free.
struct Wish {
    /// Where it should be.
    want: PathBuf,
    /// Where it is.
    from: PathBuf,
    line: Line,
    /// Several files that keep their names below another folder.
    extras: bool,
}

/// Every file of a mode that the templates would call something else, or only those of `series`. `only`: the lines with
/// one of these files, as if the others were not to change.
pub(in crate::library) async fn tidy(
    db: &Db,
    roots: &[Root],
    naming: &Naming,
    mode: Mode,
    series: Option<&[i64]>,
    only: Option<&HashSet<i64>>,
) -> Result<Vec<Line>, IpcError> {
    let all = items(db, roots, true).await?;
    let rows = rows(db, None).await?;
    let mut by_series: BTreeMap<i64, Vec<&Item>> = BTreeMap::new();
    for item in &all {
        let Some(id) = item.series_id.filter(|_| item.mode == mode) else {
            continue;
        };
        let asked = series.is_none_or(|ids| ids.contains(&id));
        if asked && !item.root.as_os_str().is_empty() {
            by_series.entry(id).or_default().push(item);
        }
    }
    // What lies in each folder, of any series.
    let mut folders: HashMap<String, Vec<&Item>> = HashMap::new();
    for item in &all {
        folders.entry(item.folder()).or_default().push(item);
    }
    let mut wishes = Vec::new();
    for (id, items) in by_series {
        if let Some(series) = series_name(db, id).await? {
            let ours = Ours {
                series: &series,
                items,
            };
            wishes.extend(of_series(&ours, &rows, &folders, naming, mode));
        }
    }
    if let Some(only) = only {
        wishes.retain(|wish| wish.line.steps.iter().any(|step| only.contains(&step.id)));
    }
    blocking(move || {
        lock_offline(&mut wishes);
        Ok(settled(wishes))
    })
    .await
}

fn of_series(
    ours: &Ours,
    rows: &HashMap<i64, Row>,
    folders: &HashMap<String, Vec<&Item>>,
    naming: &Naming,
    mode: Mode,
) -> Vec<Wish> {
    let single = ours.single(rows);
    let mut wishes = Vec::new();
    let mut chapters: HashSet<String> = HashSet::new();
    let mut kind = None;
    for item in &ours.items {
        let Some(row) = rows.get(&item.id) else {
            continue;
        };
        let Some(known) = known(item, row, ours.series, single) else {
            continue;
        };
        kind = kind.or(Some(known.kind));
        let mut together = vec![*item];
        if item.page() {
            if !chapters.insert(item.folder()) {
                continue;
            }
            let inside = folders.get(&item.folder()).cloned().unwrap_or_default();
            // It goes as a whole, so all of it has to be this chapter.
            let one = item.folder() != path_key(&item.root.to_string_lossy())
                && inside.iter().all(|page| {
                    page.page()
                        && page.series_id == item.series_id
                        && rows.get(&page.id).and_then(Row::unit) == row.unit()
                });
            if !one {
                continue;
            }
            together = inside;
        }
        let from = thing_of(item);
        let want = item.root.join(known.place(&naming.now, true));
        if same(&want, &from) {
            wishes.push(wish(&known, &together, rows, want, from, false));
            continue;
        }
        let ours = item.brought.as_ref().is_some_and(|release| {
            placed(item, release, ours.series, naming).is_some() || known.named_by(naming)
        });
        wishes.push(wish(&known, &together, rows, want, from, ours));
    }
    let kind = kind.unwrap_or(match mode {
        Mode::Anime if single => Named::Film,
        Mode::Anime => Named::Episode,
        Mode::Manga => Named::Chapter,
    });
    wishes.extend(extras(ours, rows, naming, mode, kind));
    wishes
}

const OFFLINE: &str = "folder_offline";

/// The files of a folder that cannot be reached stay in the list, and the others can go. Reads the disk.
fn lock_offline(wishes: &mut [Wish]) {
    let mut there: HashMap<PathBuf, bool> = HashMap::new();
    for Wish { line, .. } in wishes {
        let look = || is_there(&line.root, true);
        if !*there.entry(line.root.clone()).or_insert_with(look) {
            line.file.locked = Some(OFFLINE);
            line.file.ticked = false;
        }
    }
}

fn same(a: &Path, b: &Path) -> bool {
    let key = |path: &Path| path_key(&path.components().collect::<PathBuf>().to_string_lossy());
    key(a) == key(b)
}

fn locked(items: &[&Item]) -> Option<&'static str> {
    let theirs = items.iter().any(|item| item.origin == "import");
    theirs.then_some("qbittorrent")
}

fn wish(
    known: &Known,
    together: &[&Item],
    rows: &HashMap<i64, Row>,
    want: PathBuf,
    from: PathBuf,
    ours: bool,
) -> Wish {
    let item = known.item;
    let locked = locked(together);
    Wish {
        line: Line {
            file: TidyFile {
                file_id: item.id,
                series_id: known.series.id,
                title: known.series.title.clone(),
                from: String::new(),
                to: String::new(),
                ticked: ours && locked.is_none(),
                locked,
                along: 0,
                count: 1,
            },
            root: item.root.clone(),
            steps: vec![Step {
                id: item.id,
                from: from.clone(),
                to: want.clone(),
                beside: Vec::new(),
                folder: item.page(),
            }],
            want: Some(want.clone()),
            shared: together
                .iter()
                .any(|one| rows.get(&one.id).is_some_and(|row| row.shared)),
        },
        want,
        from,
        extras: false,
    }
}

/// What lies in the *Extras* of the series goes along when its folder is another one: a line for each of those folders.
fn extras(
    ours: &Ours,
    rows: &HashMap<i64, Row>,
    naming: &Naming,
    mode: Mode,
    kind: Named,
) -> Vec<Wish> {
    let title = clean(&ours.series.title);
    let facts = Facts {
        title: cut(&title, MAX_FOLDER),
        year: ours.series.year,
        season: parse(&ours.series.title, mode).season.unwrap_or(1),
        unit: None,
        unit_title: None,
        group: None,
        res: None,
    };
    let home = naming.now.home(kind, &facts).join("Extras");
    let mut found: BTreeMap<String, (PathBuf, Vec<&Item>)> = BTreeMap::new();
    for item in &ours.items {
        if rows.get(&item.id).is_none_or(|row| row.unit().is_some()) {
            continue;
        }
        let folders = folders_of(&item.below);
        let at = folders
            .iter()
            .position(|folder| folder.eq_ignore_ascii_case("extras"));
        let Some(at) = at.filter(|at| *at > 0 && names_a_series(mode, folders[at - 1])) else {
            continue;
        };
        let folder = item.root.join(folders[..=at].iter().collect::<PathBuf>());
        let key = path_key(&folder.to_string_lossy());
        let files = &mut found.entry(key).or_insert((folder, Vec::new())).1;
        files.push(item);
    }
    let lines = found.into_values().filter_map(|(folder, files)| {
        let first = *files.first()?;
        let want = first.root.join(&home);
        if same(&want, &folder) {
            return None;
        }
        let steps = files.iter().map(|item| {
            let from = PathBuf::from(&item.path);
            let skip = folder.components().count();
            let below: PathBuf = from.components().skip(skip).collect();
            Step {
                id: item.id,
                to: want.join(below),
                from,
                beside: Vec::new(),
                folder: false,
            }
        });
        let locked = locked(&files);
        let ours_all = files.iter().all(|item| {
            let release = item.brought.as_ref();
            release.is_some_and(|release| placed(item, release, ours.series, naming).is_some())
        });
        Some(Wish {
            line: Line {
                file: TidyFile {
                    file_id: first.id,
                    series_id: ours.series.id,
                    title: ours.series.title.clone(),
                    from: String::new(),
                    to: String::new(),
                    ticked: ours_all && locked.is_none(),
                    locked,
                    along: 0,
                    count: files.len(),
                },
                root: first.root.clone(),
                steps: steps.collect(),
                want: None,
                shared: files
                    .iter()
                    .any(|one| rows.get(&one.id).is_some_and(|row| row.shared)),
            },
            want,
            from: folder,
            extras: true,
        })
    });
    lines.collect()
}

/// Gives each its place. Two that want the same one get ` (1)`, as when they are filed. The place of one that goes away
/// is free. Reads the disk.
fn settled(wishes: Vec<Wish>) -> Vec<Line> {
    let key = |path: &Path| path_key(&path.components().collect::<PathBuf>().to_string_lossy());
    let mut taken: HashSet<String> = HashSet::new();
    let (stay, go): (Vec<Wish>, Vec<Wish>) = wishes
        .into_iter()
        .partition(|wish| same(&wish.want, &wish.from));
    taken.extend(stay.iter().map(|wish| key(&wish.want)));
    // Those that cannot be ticked stay too.
    let leaves: HashSet<String> = go
        .iter()
        .filter(|wish| wish.line.file.locked.is_none())
        .map(|wish| key(&wish.from))
        .collect();
    let mut lines = Vec::new();
    for Wish {
        want,
        from,
        mut line,
        extras,
    } in go
    {
        let offline = line.file.locked == Some(OFFLINE);
        let to = if extras {
            // Folders with the same name become one. Its files look for a free name each.
            want
        } else {
            let free = |path: &PathBuf| {
                let key = key(path);
                !taken.contains(&key)
                    && (offline || same(path, &from) || leaves.contains(&key) || !path.exists())
            };
            let folder = line.steps[0].folder;
            (0u32..)
                .map(|n| numbered(&want, n, folder))
                .find(free)
                .unwrap_or(want)
        };
        if same(&to, &from) {
            taken.insert(key(&to));
            continue;
        }
        if !extras {
            taken.insert(key(&to));
            let step = &mut line.steps[0];
            step.to = to.components().collect();
            if !step.folder && !offline {
                step.beside = beside(&step.from, &step.to);
                line.file.along = step.beside.len();
            }
        }
        let shown = |path: &Path| {
            let below = path.strip_prefix(&line.root).unwrap_or(path);
            let parts: Vec<_> = below
                .components()
                .map(|part| part.as_os_str().to_string_lossy())
                .collect();
            parts.join("/")
        };
        line.file.from = shown(&from);
        line.file.to = shown(&to);
        lines.push(line);
    }
    lines
}

/// The `n`th name for something whose own is taken.
pub(in crate::library) fn numbered(path: &Path, n: u32, folder: bool) -> PathBuf {
    if n == 0 {
        return path.to_path_buf();
    }
    let part = |part: Option<&std::ffi::OsStr>| {
        part.map(|part| part.to_string_lossy().into_owned())
            .unwrap_or_default()
    };
    if folder {
        return path.with_file_name(format!("{} ({n})", part(path.file_name())));
    }
    let ext = path
        .extension()
        .map(|_| format!(".{}", part(path.extension())));
    let (stem, ext) = (part(path.file_stem()), ext.unwrap_or_default());
    path.with_file_name(format!("{stem} ({n}){ext}"))
}

/// The subtitles of a video, with the names they get when it is called `to`.
fn beside(from: &Path, to: &Path) -> Vec<(PathBuf, PathBuf)> {
    let Some(stem) = to.file_stem() else {
        return Vec::new();
    };
    subtitles_of(from)
        .into_iter()
        .map(|(path, rest)| {
            let name = format!("{}{rest}", stem.to_string_lossy());
            (path, to.with_file_name(name))
        })
        .collect()
}
