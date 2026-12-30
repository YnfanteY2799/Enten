//! The job of *Drop to add*: checks each file as a download is checked, copies or moves it to the place its series has, and
//! gives it its rows.
//!
//! What is copied goes to a hidden name first, and is only called by its own once it was read back. A chapter made of
//! images comes in whole or not at all. So a crash leaves nothing half in the library, and going on starts from what is
//! there: a file that came in already is known by its content.

use std::collections::{BTreeMap, HashMap};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;

use super::super::filing::{Seen, Settled, admit, blocking, copy_checked, free_path, look_at};
use super::super::folders::home;
use super::super::inside::{Inside, look_inside, said_beside};
use super::super::job::{JOB, JobState, Meter, PART, forget, keep, kept};
use super::super::layout::{
    Place, base_of, folders_of, is_book, is_main, is_page, is_subtitle, layout_told, strip_ext,
};
use super::super::moving::{
    Halt, Kept, can_delete, delete, ends_or_stays, has_files, same_bytes, why,
};
use super::super::names::called;
use super::super::naming::Names;
use super::super::packing::{holds, is_comic_info, pack};
use super::super::scan::{Root, is_hidden, is_there};
use super::super::sorting::numbered;
use super::super::tidying::with_stem_of;
use super::super::{remove_empty_parents, series_name};
use super::{AddHow, mismatch, video_of};
use crate::db::{Db, path_key};
use crate::engine::disk;
use crate::error::IpcError;
use crate::safety::{Os, SafetyEventDraft, ScanDecision, record_events, scan_file};
use crate::settings::{Mode, Safety, SafetyLevel, Storage};

const KEEP_EVERY: Duration = Duration::from_secs(5);
/// What is being copied is called this, where it is going to be.
const PART_NAME: &str = ".enten-add.part";

/// What is kept of the job, with the series of each group.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(in crate::library) struct Adding {
    pub groups: Vec<(Option<i64>, Vec<String>)>,
    pub how: AddHow,
    /// The last row before it started. Those after it are its own.
    pub after: i64,
    /// Folders that were dropped whole. They go too once they are empty.
    pub folders: Vec<PathBuf>,
    /// It was stopped, or Enten ended: some of the files are where they belong.
    pub again: bool,
}

/// One episode, chapter or volume with what goes along.
#[derive(Debug)]
struct Thing {
    /// The file, or the folder of a chapter made of images.
    path: PathBuf,
    folder: bool,
    series: Option<i64>,
    root: PathBuf,
    /// The pages go in as one CBZ, and all of them have its place.
    packed: bool,
    /// The file and its subtitles, or the pages.
    files: Vec<Source>,
}

#[derive(Debug, Clone)]
struct Source {
    path: PathBuf,
    size: u64,
    place: Place,
}

impl Thing {
    fn bytes(&self) -> u64 {
        self.files.iter().map(|file| file.size).sum()
    }
}

pub(in crate::library) struct Adder<'a> {
    pub db: &'a Db,
    pub roots: &'a [Root],
    pub storage: &'a Storage,
    pub safety: &'a Safety,
    pub names: &'a Names,
    pub meter: Arc<Meter>,
    /// Held while a file gets its name, so downloads are filed in between.
    pub filing: &'a Mutex<()>,
    /// `library.packCbz`.
    pub pack: bool,
    /// Copies also what could be renamed, as between two drives.
    #[cfg(test)]
    pub crosses: bool,
}

/// As a download is checked: what it is, and then what the computer's own scanner says.
pub(in crate::library) async fn check<'p>(
    db: &Db,
    safety: &Safety,
    thing: &Path,
    files: impl Iterator<Item = &'p PathBuf>,
    stopped: impl Future<Output = ()>,
) -> Result<(), Halt> {
    let files: Vec<PathBuf> = files.cloned().collect();
    let wrong = blocking(move || {
        let mut files = files.into_iter();
        Ok(files.find_map(|file| Some((mismatch(&file)?, file))))
    })
    .await?;
    if let Some((reason, file)) = wrong {
        if reason == "type_mismatch" {
            record(db, &file, "type_check", ScanDecision::Fail, reason, "none").await;
        }
        return Err(Halt::Stays(reason.into()));
    }
    if !safety.scan_enabled || safety.level == SafetyLevel::Off {
        return Ok(());
    }
    let result = tokio::select! {
        result = scan_file(thing, Os::current()) => result,
        () = stopped => return Err(Halt::Stopped),
    };
    let reason = match result.decision {
        ScanDecision::Fail => "threat",
        ScanDecision::ScanUnavailable if safety.level == SafetyLevel::Strict => "not_checked",
        _ => return Ok(()),
    };
    let said = result.reason.as_deref().unwrap_or(reason);
    record(db, thing, "os_scan", result.decision, said, &result.scanner).await;
    Err(Halt::Stays(reason.into()))
}

async fn record(
    db: &Db,
    file: &Path,
    stage: &str,
    decision: ScanDecision,
    reason: &str,
    scanner: &str,
) {
    let event = SafetyEventDraft {
        infohash: None,
        torrent_id: None,
        torrent_file_id: None,
        file_path: Some(file.to_string_lossy().into_owned()),
        stage: stage.into(),
        decision: decision.as_str().into(),
        reason: Some(reason.into()),
        scanner: Some(scanner.into()),
    };
    if let Err(e) = record_events(db, vec![event]).await {
        tracing::warn!(error = %e.message, "a check of an added file was not written down");
    }
}

impl Adder<'_> {
    /// `added` hears of every series that got files.
    pub async fn run(
        &self,
        plan: &Kept,
        adding: &Adding,
        mut added: impl FnMut(i64),
    ) -> Result<JobState, IpcError> {
        let mode = plan.mode();
        let mut things = Vec::new();
        for (series, paths) in &adding.groups {
            let root = self.root_for(mode, *series).await?;
            things.extend(self.things(mode, *series, &root, paths).await?);
        }
        let drives = match self.open(mode, &things).await? {
            Ok(drives) => drives,
            Err(folder) => {
                self.meter
                    .count(|job| job.leave(&folder.to_string_lossy(), "folder_offline"));
                return Ok(JobState::Failed);
            }
        };
        self.meter.count(|job| {
            job.done = 0;
            job.bytes = 0;
            job.total = things.len();
            job.total_bytes = things.iter().map(Thing::bytes).sum();
        });

        let mut state = JobState::Done;
        let mut left: Vec<(PathBuf, String)> = Vec::new();
        let mut written: Option<Instant> = None;
        for (at, thing) in things.iter().enumerate() {
            if self.meter.stopping() {
                state = JobState::Stopped;
                break;
            }
            if written.is_none_or(|at| at.elapsed() >= KEEP_EVERY) {
                written = Some(Instant::now());
                let now = Kept {
                    job: self.meter.job(),
                    ..plan.clone()
                };
                keep(self.db, JOB, &now).await?;
            }
            let name = base_of(&thing.path.to_string_lossy()).to_string();
            let base = self.meter.job().bytes;
            self.meter.count(|job| job.name = Some(name));
            let drive = drives.get(&thing.root).cloned().flatten();
            let went = self.bring(mode, adding, thing, drive).await;
            if went.is_err() {
                // The folder that was made for it.
                let wanted = path_in(&thing.root, &thing.files[0].place.path);
                sweep(&wanted, &thing.root).await;
            }
            self.meter.count(|job| job.bytes = base + thing.bytes());
            match went {
                Ok(stayed) => {
                    self.meter.count(|job| job.done += 1);
                    left.extend(stayed);
                    // The page hears once for each series.
                    let last = things
                        .get(at + 1)
                        .is_none_or(|next| next.series != thing.series);
                    if let Some(id) = thing.series.filter(|_| last) {
                        added(id);
                    }
                }
                Err(Halt::Stays(reason)) => left.push((thing.path.clone(), reason)),
                Err(Halt::Stopped) => {
                    self.meter.count(|job| job.bytes = base);
                    state = JobState::Stopped;
                    break;
                }
                Err(Halt::Ends(reason)) => {
                    self.meter.count(|job| job.bytes = base);
                    left.push((thing.path.clone(), reason));
                    state = JobState::Failed;
                    break;
                }
            }
        }
        forget(self.db, PART).await?;
        if adding.how == AddHow::Move {
            self.clear(adding, &things).await?;
        }
        self.meter.count(|job| {
            job.name = None;
            job.left.clear();
            job.left_count = 0;
            for (path, reason) in &left {
                job.leave(&path.to_string_lossy(), reason);
            }
        });
        Ok(state)
    }

    /// The folder of the library for a series, or for what waits in *Unsorted*.
    pub async fn root_for(&self, mode: Mode, series: Option<i64>) -> Result<PathBuf, IpcError> {
        let home = match series {
            Some(id) => home(self.db, self.roots, mode, id).await?,
            None => None,
        };
        let main = self.roots.iter().find(|root| root.mode == mode);
        home.or_else(|| main.map(|root| root.path.clone()))
            .ok_or_else(|| IpcError::new("folder_offline", "there is no folder for this mode"))
    }

    /// Makes the folders it needs. The drive of each, or the one that is not there.
    async fn open(
        &self,
        mode: Mode,
        things: &[Thing],
    ) -> Result<Result<HashMap<PathBuf, Option<String>>, PathBuf>, IpcError> {
        let mut drives = HashMap::new();
        for thing in things {
            if drives.contains_key(&thing.root) {
                continue;
            }
            let root = Root::new(mode, &thing.root.to_string_lossy());
            let known = has_files(self.db, &root).await?;
            let path = thing.root.clone();
            let drive = blocking(move || {
                let there = is_there(&path, known) && std::fs::create_dir_all(&path).is_ok();
                Ok(there.then(|| disk::drive_of(&path)))
            })
            .await?;
            let Some(drive) = drive else {
                return Ok(Err(thing.root.clone()));
            };
            drives.insert(thing.root.clone(), drive);
        }
        Ok(Ok(drives))
    }

    /// Where each of these files goes. A subtitle goes with its video.
    async fn things(
        &self,
        mode: Mode,
        series: Option<i64>,
        root: &Path,
        paths: &[String],
    ) -> Result<Vec<Thing>, IpcError> {
        let name = match series {
            Some(id) => series_name(self.db, id).await?,
            None => None,
        };
        let series = name.as_ref().map(|name| name.id);
        let given: Vec<PathBuf> = paths.iter().map(PathBuf::from).collect();
        let pack = self.pack;
        let read = blocking(move || Ok(expand(mode, given, pack))).await?;

        // By the folder they are in: what its name says is true of all of them.
        let mut releases: BTreeMap<String, Vec<usize>> = BTreeMap::new();
        for (at, one) in read.iter().enumerate() {
            let own = one.folder || name.is_none();
            let folder = if own {
                one.path.clone()
            } else {
                one.path.parent().unwrap_or(&one.path).to_path_buf()
            };
            let key = path_key(&folder.to_string_lossy());
            releases.entry(key).or_default().push(at);
        }
        let mut places: Vec<Vec<Place>> = vec![Vec::new(); read.len()];
        for members in releases.into_values() {
            let first = &read[members[0]];
            let release = if first.folder && name.is_some() {
                base_of(&first.path.to_string_lossy()).to_string()
            } else if name.is_some() {
                let folder = first.path.parent().unwrap_or(Path::new(""));
                base_of(&folder.to_string_lossy()).to_string()
            } else {
                release_name(mode, &first.path)
            };
            let mut files: Vec<String> = Vec::new();
            let mut told: Vec<Option<Inside>> = Vec::new();
            for &at in &members {
                let own = read[at].files.iter().take(read[at].places());
                for (n, (path, _)) in own.enumerate() {
                    files.push(match read[at].packed {
                        true => format!("{}.cbz", base_of(&read[at].path.to_string_lossy())),
                        false => base_of(&path.to_string_lossy()).to_string(),
                    });
                    told.push(read[at].told.clone().filter(|_| n == 0));
                }
            }
            let mut found = layout_told(
                mode,
                name.as_ref(),
                &release,
                &files,
                &told,
                self.names,
                root.as_os_str().len(),
            )
            .into_iter();
            for at in members {
                places[at] = found.by_ref().take(read[at].places()).collect();
            }
        }
        Ok(read
            .into_iter()
            .zip(places)
            .map(|(one, places)| {
                let own = base_of(&one.path.to_string_lossy()).to_string();
                let places: Vec<Place> = match one.packed {
                    true => places.into_iter().cycle().take(one.files.len()).collect(),
                    false => places,
                };
                let files = one.files.into_iter().zip(places);
                Thing {
                    files: files
                        .map(|((path, size), mut place)| {
                            // Pages without a number go with the extras, and are still one thing there.
                            let page = one.folder && !one.packed;
                            if let (true, true, None) = (page, series.is_some(), place.unit) {
                                let page = place.path.file_name().map(PathBuf::from);
                                place.path.set_file_name(&own);
                                place.path.push(page.unwrap_or_default());
                            }
                            Source { path, size, place }
                        })
                        .collect(),
                    path: one.path,
                    folder: one.folder,
                    packed: one.packed,
                    series,
                    root: root.to_path_buf(),
                }
            })
            .collect())
    }

    /// Checks one thing and files it. Answers with what of it stayed behind all the same.
    async fn bring(
        &self,
        mode: Mode,
        adding: &Adding,
        thing: &Thing,
        drive: Option<String>,
    ) -> Result<Vec<(PathBuf, String)>, Halt> {
        let (path, root) = (thing.path.clone(), thing.root.clone());
        let (there, at_home) = blocking(move || {
            // An unplugged drive can leave its folder behind, on the drive of the system.
            let at_home = root.is_dir() && disk::drive_of(&root) == drive;
            Ok((path.exists(), at_home))
        })
        .await?;
        if !at_home {
            return Err(Halt::Ends("folder_offline".into()));
        }
        if !there || thing.files.is_empty() {
            // Moved before it was stopped.
            if adding.again && adding.how == AddHow::Move {
                return Ok(Vec::new());
            }
            return Err(Halt::Stays("file_missing".into()));
        }
        if let Some(twin) = self.twin(thing).await? {
            // Its own only when it goes on: two of a drop can be the same file.
            if !adding.again || twin.id <= adding.after {
                return Err(Halt::Stays("already_there".into()));
            }
            if adding.how == AddHow::Move {
                return Ok(self.finish_move(thing, &twin.path).await?);
            }
            return Ok(Vec::new());
        }
        self.check(&thing.path, thing.files.iter().map(|file| &file.path))
            .await?;
        if thing.packed {
            return self.bring_packed(adding, thing).await;
        }
        if thing.folder {
            return self.bring_folder(adding.how, thing).await;
        }

        let mut files = thing.files.iter();
        let Some(main) = files.next() else {
            return Ok(Vec::new());
        };
        let wanted = path_in(&thing.root, &main.place.path);
        let (now, mut left) = self.bring_file(adding.how, thing, main, &wanted).await?;
        for file in files {
            // The one it goes with can have got a number.
            let beside = path_in(&thing.root, &file.place.path);
            let beside = with_stem_of(&beside, &wanted, &now);
            let went = async {
                self.check(&file.path, std::iter::once(&file.path)).await?;
                self.bring_file(adding.how, thing, file, &beside).await
            };
            match went.await {
                Ok((_, stayed)) => left.extend(stayed),
                Err(Halt::Stays(reason)) => left.push((file.path.clone(), reason)),
                Err(end) => return Err(end),
            }
        }
        debug_assert!(is_main(mode, &main.path.to_string_lossy()));
        Ok(left)
    }

    /// Ends when the job is stopped.
    async fn check<'p>(
        &self,
        thing: &Path,
        files: impl Iterator<Item = &'p PathBuf>,
    ) -> Result<(), Halt> {
        check(self.db, self.safety, thing, files, self.meter.stopped()).await
    }

    /// The same file in the library, wherever it is and whatever it is called there.
    async fn twin(&self, thing: &Thing) -> Result<Option<Twin>, Halt> {
        let first = thing.files[0].path.clone();
        let seen = blocking(move || Ok(look_at(&first).map_err(|e| why(&e))))
            .await?
            .map_err(Halt::Stays)?;
        let rows = self.known(&seen).await?;
        let pages = thing.folder.then_some(thing.files.len());
        let twin = blocking(move || {
            let mut rows = rows.into_iter();
            // Two chapters can start with the same page.
            Ok(rows.find(|twin| {
                twin.path.is_file()
                    && pages.is_none_or(|pages| {
                        let folder = twin.path.parent().unwrap_or(&twin.path);
                        pages_in(folder).len() == pages
                    })
            }))
        })
        .await?;
        Ok(twin)
    }

    /// It is in the library, and only the old one has to go.
    async fn finish_move(
        &self,
        thing: &Thing,
        twin: &Path,
    ) -> Result<Vec<(PathBuf, String)>, IpcError> {
        let twin = twin.to_path_buf();
        let folder = thing.folder;
        let files: Vec<PathBuf> = thing.files.iter().map(|file| file.path.clone()).collect();
        blocking(move || {
            let mut left = Vec::new();
            for (n, file) in files.into_iter().enumerate() {
                let same = if folder {
                    let page = file.file_name().unwrap_or_default();
                    let page = twin.with_file_name(page);
                    page.is_file() && same_bytes(&file, &page)?
                } else {
                    n == 0 && same_bytes(&file, &twin)?
                };
                let gone = if same { delete(&file) } else { Ok(()) };
                if !same || gone.is_err() {
                    left.push((file, "not_deleted".to_string()));
                }
            }
            Ok(left)
        })
        .await
    }

    /// Where it is now, and the old one when it could not be deleted.
    async fn bring_file(
        &self,
        how: AddHow,
        thing: &Thing,
        file: &Source,
        wanted: &Path,
    ) -> Result<(PathBuf, Vec<(PathBuf, String)>), Halt> {
        make_parent(wanted).await?;
        let settled = |path: &Path| Settled {
            path: path.to_path_buf(),
            unit: file.place.unit,
            quality: file.place.quality.clone(),
        };
        if how == AddHow::Move {
            let _filing = self.filing.lock().await;
            let to = free_path(wanted.to_path_buf());
            if self.rename(&file.path, &to).await? {
                if let Err(e) = admit(self.db, thing.series, vec![settled(&to)]).await {
                    self.put_back(&to, &file.path).await;
                    return Err(e.into());
                }
                return Ok((to, Vec::new()));
            }
        }
        let part = wanted.with_file_name(PART_NAME);
        self.copy(how, thing, &[(file.path.clone(), part.clone())])
            .await?;
        let to = {
            let _filing = self.filing.lock().await;
            let to = free_path(wanted.to_path_buf());
            self.name(&part, &to).await?;
            if let Err(e) = admit(self.db, thing.series, vec![settled(&to)]).await {
                discard(&to).await;
                return Err(e.into());
            }
            to
        };
        let old = std::slice::from_ref(&file.path);
        Ok((to, self.let_go(how, old).await?))
    }

    /// A chapter made of images, at once.
    async fn bring_folder(
        &self,
        how: AddHow,
        thing: &Thing,
    ) -> Result<Vec<(PathBuf, String)>, Halt> {
        let first = path_in(&thing.root, &thing.files[0].place.path);
        let wanted = first.parent().unwrap_or(&thing.root).to_path_buf();
        make_parent(&wanted).await?;
        let settled = |folder: &Path, own: bool| -> Vec<Settled> {
            let files = thing.files.iter();
            files
                .map(|file| {
                    let named = if own { &file.path } else { &file.place.path };
                    Settled {
                        path: folder.join(named.file_name().unwrap_or_default()),
                        unit: file.place.unit,
                        quality: file.place.quality.clone(),
                    }
                })
                .collect()
        };
        if how == AddHow::Move {
            let (folder, pages) = (thing.path.clone(), thing.files.len());
            // With anything else in it, the folder is not only a chapter.
            let only = blocking(move || {
                let all = std::fs::read_dir(folder)?.count();
                Ok(all == pages)
            })
            .await?;
            let _filing = self.filing.lock().await;
            let to = free_folder(&wanted);
            if only && self.rename(&thing.path, &to).await? {
                if let Err(e) = admit(self.db, thing.series, settled(&to, true)).await {
                    self.put_back(&to, &thing.path).await;
                    return Err(e.into());
                }
                return Ok(Vec::new());
            }
        }
        let part = wanted.with_file_name(PART_NAME);
        let copies: Vec<(PathBuf, PathBuf)> = settled(&part, false)
            .into_iter()
            .zip(&thing.files)
            .map(|(to, file)| (file.path.clone(), to.path))
            .collect();
        self.copy(how, thing, &copies).await?;
        {
            let _filing = self.filing.lock().await;
            let to = free_folder(&wanted);
            self.name(&part, &to).await?;
            if let Err(e) = admit(self.db, thing.series, settled(&to, false)).await {
                discard(&to).await;
                return Err(e.into());
            }
        }
        let old: Vec<PathBuf> = thing.files.iter().map(|file| file.path.clone()).collect();
        self.let_go(how, &old).await
    }

    /// A chapter made of images, as one file.
    async fn bring_packed(
        &self,
        adding: &Adding,
        thing: &Thing,
    ) -> Result<Vec<(PathBuf, String)>, Halt> {
        let place = &thing.files[0].place;
        let old: Vec<PathBuf> = thing.files.iter().map(|file| file.path.clone()).collect();
        let moves = adding.how == AddHow::Move;
        if adding.again && moves && self.came_packed(adding, thing.series, &old).await? {
            return self.let_go(adding.how, &old).await;
        }
        let wanted = path_in(&thing.root, &place.path);
        make_parent(&wanted).await?;
        let part = wanted.with_file_name(PART_NAME);
        let pages = old.clone();
        self.write(thing, part.clone(), move |part, on| {
            for page in pages.iter().filter(|_| moves) {
                can_delete(page)?;
            }
            pack(&pages, part, on)
        })
        .await?;
        // The same images make the same file: one that came in before is known by it.
        match self.packed_twin(&part).await {
            Ok(None) => {}
            Ok(Some(twin)) => {
                discard(&part).await;
                if !adding.again || twin.id <= adding.after {
                    return Err(Halt::Stays("already_there".into()));
                }
                return self.let_go(adding.how, &old).await;
            }
            Err(e) => {
                discard(&part).await;
                return Err(e);
            }
        }
        {
            let _filing = self.filing.lock().await;
            let to = free_path(wanted);
            self.name(&part, &to).await?;
            let settled = Settled {
                path: to.clone(),
                unit: place.unit,
                quality: place.quality.clone(),
            };
            if let Err(e) = admit(self.db, thing.series, vec![settled]).await {
                discard(&to).await;
                return Err(e.into());
            }
        }
        self.let_go(adding.how, &old).await
    }

    /// It ended while the images were being deleted: those that are left are in a file of this job.
    async fn came_packed(
        &self,
        adding: &Adding,
        series: Option<i64>,
        left: &[PathBuf],
    ) -> Result<bool, Halt> {
        let books: Vec<String> = sqlx::query_scalar(
            "SELECT path FROM files WHERE id > ?1 AND series_id IS ?2 AND missing_at IS NULL AND path LIKE '%.cbz'",
        )
        .bind(adding.after)
        .bind(series)
        .fetch_all(&self.db.reader)
        .await
        .map_err(IpcError::from)?;
        let left = left.to_vec();
        let came = blocking(move || {
            let mut books = books.iter();
            Ok(books.any(|book| holds(Path::new(book), &left).unwrap_or(false)))
        });
        Ok(came.await?)
    }

    /// Another file of the library with all of its bytes.
    async fn packed_twin(&self, part: &Path) -> Result<Option<Twin>, Halt> {
        let path = part.to_path_buf();
        let seen = blocking(move || look_at(&path)).await?;
        let rows = self.known(&seen).await?;
        let part = part.to_path_buf();
        let twin = blocking(move || {
            let mut rows = rows.into_iter();
            Ok(rows.find(|twin| same_bytes(&part, &twin.path).unwrap_or(false)))
        });
        Ok(twin.await?)
    }

    /// The files of the library that look the same.
    async fn known(&self, seen: &Seen) -> Result<Vec<Twin>, IpcError> {
        let rows: Vec<(i64, String)> = sqlx::query_as(
            "SELECT id, path FROM files WHERE hash = ?1 AND size_bytes = ?2 AND missing_at IS NULL ORDER BY id",
        )
        .bind(&seen.hash)
        .bind(seen.size)
        .fetch_all(&self.db.reader)
        .await?;
        let twins = rows.into_iter().map(|(id, path)| Twin {
            id,
            path: PathBuf::from(path),
        });
        Ok(twins.collect())
    }

    /// Copies one file, or the pages of a chapter, to the hidden name. Nothing is left of it after an error.
    async fn copy(
        &self,
        how: AddHow,
        thing: &Thing,
        copies: &[(PathBuf, PathBuf)],
    ) -> Result<(), Halt> {
        let Some(part) = copies.first().map(|(_, to)| match thing.folder {
            true => to.parent().unwrap_or(to).to_path_buf(),
            false => to.clone(),
        }) else {
            return Ok(());
        };
        let (copies, folder) = (copies.to_vec(), thing.folder);
        self.write(thing, part, move |part, on| {
            if folder {
                std::fs::create_dir(part)?;
            }
            for (from, to) in &copies {
                // Before the whole of it is copied for nothing.
                if how == AddHow::Move {
                    can_delete(from)?;
                }
                copy_checked(from, to, on)?;
            }
            Ok(())
        })
        .await
    }

    /// Makes `part` with `work`, which says every piece it wrote and every piece it read back. Nothing is left of it
    /// after an error.
    async fn write(
        &self,
        thing: &Thing,
        part: PathBuf,
        work: impl FnOnce(&Path, &mut dyn FnMut(u64) -> bool) -> std::io::Result<()> + Send + 'static,
    ) -> Result<(), Halt> {
        disk::check_space(&thing.root, thing.bytes() as i64, self.storage).map_err(|e| {
            Halt::Ends(if e.code == "disk_reserve" {
                "disk_full".into()
            } else {
                e.message
            })
        })?;
        keep(self.db, PART, &(&part, &thing.root)).await?;
        let meter = self.meter.clone();
        let base = meter.job().bytes;
        let copied = blocking(move || {
            remove_part(&part);
            let mut passed = 0;
            let made = work(&part, &mut |n| {
                // Written and read back: each is half of the work.
                passed += n;
                meter.count(|job| job.bytes = base + passed / 2);
                !meter.stopping()
            });
            Ok(made.map_err(|e| {
                remove_part(&part);
                match e.kind() {
                    ErrorKind::Interrupted => None,
                    _ => Some(why(&e)),
                }
            }))
        })
        .await?;
        copied.map_err(|why| match why {
            Some(why) => ends_or_stays(why),
            None => Halt::Stopped,
        })
    }

    /// False when it is on another drive.
    async fn rename(&self, from: &Path, to: &Path) -> Result<bool, Halt> {
        #[cfg(test)]
        if self.crosses {
            return Ok(false);
        }
        let (from, to) = (from.to_path_buf(), to.to_path_buf());
        let renamed = blocking(move || {
            Ok(match std::fs::rename(&from, &to) {
                Ok(()) => Ok(true),
                Err(e) if e.kind() == ErrorKind::CrossesDevices => Ok(false),
                // Windows says this of a folder that would go to another drive.
                Err(_) if disk::drive_of(&from) != disk::drive_of(&to) => Ok(false),
                Err(e) => Err(why(&e)),
            })
        })
        .await?;
        renamed.map_err(ends_or_stays)
    }

    async fn name(&self, part: &Path, to: &Path) -> Result<(), Halt> {
        let (part, to) = (part.to_path_buf(), to.to_path_buf());
        let named = blocking(move || {
            Ok(std::fs::rename(&part, &to).map_err(|e| {
                remove_part(&part);
                why(&e)
            }))
        })
        .await?;
        named.map_err(ends_or_stays)
    }

    async fn put_back(&self, now: &Path, old: &Path) {
        let (from, to) = (now.to_path_buf(), old.to_path_buf());
        if let Err(e) = blocking(move || std::fs::rename(from, to)).await {
            tracing::warn!(path = %now.display(), error = %e.message, "an added file could not go back");
        }
    }

    /// Deletes what was moved by copying it.
    async fn let_go(&self, how: AddHow, old: &[PathBuf]) -> Result<Vec<(PathBuf, String)>, Halt> {
        if how == AddHow::Copy {
            return Ok(Vec::new());
        }
        let old = old.to_vec();
        let left = blocking(move || {
            let stays = old.into_iter().rev().filter(|file| delete(file).is_err());
            Ok(stays.map(|file| (file, "not_deleted".into())).collect())
        });
        Ok(left.await?)
    }

    /// The folders that were dropped whole and are empty now, and those in them.
    async fn clear(&self, adding: &Adding, things: &[Thing]) -> Result<(), IpcError> {
        let tops: Vec<PathBuf> = adding
            .folders
            .iter()
            .filter_map(|folder| Some(folder.parent()?.to_path_buf()))
            .collect();
        let files: Vec<PathBuf> = things
            .iter()
            .flat_map(|thing| thing.files.iter().map(|file| file.path.clone()))
            .chain(things.iter().map(|thing| thing.path.clone()))
            .collect();
        let folders = adding.folders.clone();
        blocking(move || {
            for file in files.iter().filter(|file| !file.exists()) {
                if folders.iter().any(|folder| file.starts_with(folder)) {
                    remove_empty_parents(file, &tops);
                }
            }
            Ok(())
        })
        .await
    }
}

struct Twin {
    id: i64,
    path: PathBuf,
}

/// One of the paths of a group, with what is there now.
struct Read {
    path: PathBuf,
    folder: bool,
    /// With the size of each. The file itself comes first.
    files: Vec<(PathBuf, u64)>,
    /// A folder that goes in as one CBZ. What it says about itself is the last of its files.
    packed: bool,
    told: Option<Inside>,
}

impl Read {
    /// How many files it is in the library.
    fn places(&self) -> usize {
        if self.packed {
            self.files.len().min(1)
        } else {
            self.files.len()
        }
    }
}

fn expand(mode: Mode, given: Vec<PathBuf>, pack: bool) -> Vec<Read> {
    let size = |path: &Path| std::fs::metadata(path).map(|meta| meta.len()).unwrap_or(0);
    let (beside, given): (Vec<PathBuf>, Vec<PathBuf>) = given
        .into_iter()
        .partition(|path| mode == Mode::Anime && is_subtitle(&path.to_string_lossy()));
    let mut found: Vec<Read> = given
        .into_iter()
        .map(|path| {
            let folder = path.is_dir() || !is_main(mode, &path.to_string_lossy());
            let mut files = if folder {
                pages_in(&path)
            } else {
                vec![(path.clone(), size(&path))]
            };
            let mut told = (!folder && is_book(&path.to_string_lossy()))
                .then(|| look_inside(&path))
                .flatten();
            let packed = pack && folder && !files.is_empty();
            if let Some(info) = packed.then(|| info_in(&path)).flatten() {
                told = said_beside(&info, files.len());
                files.push((info.clone(), size(&info)));
            }
            Read {
                told,
                packed,
                path,
                folder,
                files,
            }
        })
        .collect();
    let videos: Vec<PathBuf> = found.iter().map(|one| one.path.clone()).collect();
    for subtitle in beside {
        if let Some(at) = video_of(&subtitle, &videos).filter(|_| subtitle.is_file()) {
            let bytes = size(&subtitle);
            found[at].files.push((subtitle, bytes));
        }
    }
    found
}

/// The `ComicInfo.xml` of a folder of images.
fn info_in(folder: &Path) -> Option<PathBuf> {
    let mut entries = std::fs::read_dir(folder).ok()?.flatten();
    let info = entries.find(|entry| is_comic_info(&entry.file_name().to_string_lossy()))?;
    info.metadata().ok()?.is_file().then(|| info.path())
}

/// The images right in a folder, as they are read.
pub(in crate::library) fn pages_in(folder: &Path) -> Vec<(PathBuf, u64)> {
    let Ok(entries) = std::fs::read_dir(folder) else {
        return Vec::new();
    };
    let mut pages: Vec<(PathBuf, u64)> = entries
        .flatten()
        .filter(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            is_page(&name) && !is_hidden(&name)
        })
        .filter_map(|entry| {
            let meta = entry.metadata().ok()?;
            meta.is_file().then(|| (entry.path(), meta.len()))
        })
        .collect();
    pages.sort();
    pages
}

/// The name of the folder in *Unsorted*. The next scan asks for the series with it, so it has to say one: "Kaguya-sama 01"
/// for `Kaguya-sama/01.mkv`.
fn release_name(mode: Mode, thing: &Path) -> String {
    let whole = thing.to_string_lossy();
    let own = if is_main(mode, &whole) {
        strip_ext(base_of(&whole))
    } else {
        base_of(&whole)
    };
    let mut name = own.to_string();
    for folder in folders_of(&whole).into_iter().rev().take(2) {
        if !called(mode, &format!("{name}.x")).key.is_empty() {
            return name;
        }
        name = format!("{folder} {name}");
    }
    if called(mode, &format!("{name}.x")).key.is_empty() {
        own.to_string()
    } else {
        name
    }
}

fn path_in(root: &Path, place: &Path) -> PathBuf {
    // Through its parts, so the path has the separators of this OS.
    root.join(place).components().collect()
}

/// `path`, or with ` (1)`, ` (2)` … when there is such a folder already: the pages of two chapters do not mix.
fn free_folder(path: &Path) -> PathBuf {
    (0u32..)
        .map(|n| numbered(path, n, true))
        .find(|path| !path.exists())
        .unwrap_or_else(|| path.to_path_buf())
}

async fn make_parent(path: &Path) -> Result<(), Halt> {
    let folder = path.parent().unwrap_or(path).to_path_buf();
    let made = blocking(move || Ok(std::fs::create_dir_all(folder).map_err(|e| why(&e)))).await?;
    made.map_err(ends_or_stays)
}

/// A copy the library does not take after all.
async fn discard(path: &Path) {
    let path = path.to_path_buf();
    let _ = blocking(move || {
        remove_part(&path);
        Ok(())
    })
    .await;
}

/// The folders above `path` that are empty, up to the library folder `root`.
async fn sweep(path: &Path, root: &Path) {
    let (path, root) = (path.to_path_buf(), root.to_path_buf());
    let _ = blocking(move || {
        remove_empty_parents(&path, &[root]);
        Ok(())
    })
    .await;
}

fn remove_part(path: &Path) {
    let _ = if path.is_dir() {
        std::fs::remove_dir_all(path)
    } else {
        std::fs::remove_file(path)
    };
}

/// Deletes the copy that was being made when Enten ended, and the folder it was the only thing in.
pub(in crate::library) async fn clean_up(db: &Db) -> Result<(), IpcError> {
    let Some((part, root)) = kept::<(PathBuf, PathBuf)>(db, PART).await? else {
        return Ok(());
    };
    if part.file_name().is_some_and(|name| name == PART_NAME) {
        discard(&part).await;
        sweep(&part, &root).await;
    }
    forget(db, PART).await
}
