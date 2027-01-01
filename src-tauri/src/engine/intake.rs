//! F3 open-in-Enten + drop folder.
//!
//! Two ways a magnet or `.torrent` reaches Enten from the OS: (a) argv on a cold
//! launch and single-instance secondary args while running, (b) a watched drop
//! folder. Each candidate becomes a pending `intake_items` row and an
//! `enten:intake` event; the Add sheet (UI, later) confirms it through the normal
//! `torrent_add` path. Safety Check runs inside `add`, not here.
//!
//! ponytail: OS scheme / file-association registration is a stub
//! ([`sync_os_handlers`]); it lands with `tauri-plugin-deep-link` + bundle
//! associations in a later pass so adding a plugin does not fight Windows/CI now.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, UNIX_EPOCH};

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::Row;
use sqlx::sqlite::SqliteRow;
use tauri::{AppHandle, Emitter};
use tokio::sync::mpsc;
use tracing::warn;

use super::TorrentEngine;
use super::magnet;
use super::types::AddSource;
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Settings;

/// F3 hard limit: a `.torrent` file is at most 10 MB.
pub const MAX_TORRENT_BYTES: u64 = 10 * 1024 * 1024;
/// F3 hard limit: a magnet URI (or the magnet inside a `.magnet` / `.txt`) is at most 8 KB.
pub const MAX_MAGNET_BYTES: usize = 8 * 1024;
/// A dropped file must hold the same size for this long before we read it.
const STABLE_FOR: Duration = Duration::from_secs(2);
/// How often the debounce poll re-stats a tracked drop-folder file.
const STABLE_POLL: Duration = Duration::from_millis(500);

/// `intake_items.kind`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum IntakeKind {
    Magnet,
    Torrent,
}

impl IntakeKind {
    fn as_str(self) -> &'static str {
        match self {
            IntakeKind::Magnet => "magnet",
            IntakeKind::Torrent => "torrent",
        }
    }

    fn parse(s: &str) -> Result<Self, IpcError> {
        match s {
            "magnet" => Ok(IntakeKind::Magnet),
            "torrent" => Ok(IntakeKind::Torrent),
            other => Err(IpcError::new("db", format!("bad intake kind `{other}`"))),
        }
    }
}

/// `intake_items.status`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum IntakeStatus {
    Pending,
    Added,
    Rejected,
}

impl IntakeStatus {
    fn as_str(self) -> &'static str {
        match self {
            IntakeStatus::Pending => "pending",
            IntakeStatus::Added => "added",
            IntakeStatus::Rejected => "rejected",
        }
    }

    fn parse(s: &str) -> Result<Self, IpcError> {
        match s {
            "pending" => Ok(IntakeStatus::Pending),
            "added" => Ok(IntakeStatus::Added),
            "rejected" => Ok(IntakeStatus::Rejected),
            other => Err(IpcError::new("db", format!("bad intake status `{other}`"))),
        }
    }
}

/// One `intake_items` row. `ref_` is the infohash (magnet) or the file name
/// (torrent) only — never a full path, which must stay out of the DB and logs.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IntakeItem {
    pub id: i64,
    pub kind: IntakeKind,
    #[serde(rename = "ref")]
    pub ref_: String,
    pub status: IntakeStatus,
    pub created_at: i64,
}

/// The resolved source behind a pending item, kept in memory so `intake_confirm`
/// can run `torrent_add` without ever persisting the full magnet or path.
///
/// ponytail: in-memory only. Ceiling: a restart clears the queue, so pending
/// rows from a previous session can no longer be confirmed and must be re-added.
/// Upgrade path: a small keychain-backed side table keyed by item id.
#[derive(Clone)]
struct PendingIntake {
    source: AddSource,
    /// Drop-folder file to clean up after a successful add, if any.
    origin_file: Option<PathBuf>,
    after_add: AfterAdd,
}

/// Intake state owned by [`TorrentEngine`]: the drop-folder watcher and the
/// pending-source map.
pub struct Intake {
    watcher: DropFolderWatcher,
    pending: Mutex<HashMap<i64, PendingIntake>>,
}

impl Intake {
    pub fn new() -> Self {
        Self {
            watcher: DropFolderWatcher::new(),
            pending: Mutex::new(HashMap::new()),
        }
    }
}

impl Default for Intake {
    fn default() -> Self {
        Self::new()
    }
}

/// `settings.intake`, parsed leniently (unknown / missing keys fall back to
/// schema defaults — matching the loader's rule-7 leniency).
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct IntakeConfig {
    pub register_magnet: bool,
    pub register_torrent_files: bool,
    pub drop_folder: DropFolderConfig,
}

impl IntakeConfig {
    pub fn from_settings(settings: &Settings) -> Self {
        serde_json::from_value(Value::Object(settings.intake.clone())).unwrap_or_default()
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DropFolderConfig {
    enabled: bool,
    path: Option<String>,
    action: DropAction,
    after_add: AfterAdd,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
enum DropAction {
    /// Park the item in the inbox and wait for the user (default).
    #[default]
    Ask,
    /// Add it straight away.
    Add,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
enum AfterAdd {
    /// Move the processed file into a `processed/` subfolder (default).
    #[default]
    Move,
    Delete,
    Leave,
}

/// Opt-in OS registration for the `magnet:` scheme and the `.torrent` file type.
///
/// ponytail: stub. Enten never silently takes over a handler, so until the
/// deep-link plugin + bundle file associations (desktop) and intent filters
/// (Android, M12) land, this only logs intent when the user has opted in.
/// Ceiling: nothing is registered yet. Upgrade path: `tauri-plugin-deep-link`.
pub fn sync_os_handlers(
    register_magnet: bool,
    register_torrent_files: bool,
) -> Result<(), IpcError> {
    if register_magnet || register_torrent_files {
        tracing::info!(
            register_magnet,
            register_torrent_files,
            "intake: OS handler registration requested; deferred to tauri-plugin-deep-link (TODO F3)"
        );
    }
    Ok(())
}

// --- enqueue -------------------------------------------------------------------

/// Validates a magnet (≤ 8 KB, parseable) and records a pending `magnet` row
/// keyed by its infohash. Returns the row and the source to run later.
pub async fn enqueue_magnet(
    db: &Db,
    app: Option<&AppHandle>,
    magnet_uri: &str,
) -> Result<(IntakeItem, AddSource), IpcError> {
    if magnet_uri.len() > MAX_MAGNET_BYTES {
        return Err(IpcError::new(
            "intake_too_large",
            format!(
                "magnet is {} bytes; limit is {MAX_MAGNET_BYTES}",
                magnet_uri.len()
            ),
        ));
    }
    let infohash = magnet::infohash_from_magnet(magnet_uri)?;
    let item = insert(db, IntakeKind::Magnet, &infohash, IntakeStatus::Pending).await?;
    emit_intake(app, &item);
    Ok((item, AddSource::Magnet(magnet_uri.to_string())))
}

/// Validates a `.torrent` path (≤ 10 MB) and records a pending `torrent` row
/// keyed by its file name only. Returns the row and the source to run later.
pub async fn enqueue_torrent_path(
    db: &Db,
    app: Option<&AppHandle>,
    path: &Path,
) -> Result<(IntakeItem, AddSource), IpcError> {
    let meta = std::fs::metadata(path).map_err(io)?;
    if meta.len() > MAX_TORRENT_BYTES {
        return Err(IpcError::new(
            "intake_too_large",
            format!(
                "torrent is {} bytes; limit is {MAX_TORRENT_BYTES}",
                meta.len()
            ),
        ));
    }
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("torrent")
        .to_string();
    let item = insert(db, IntakeKind::Torrent, &name, IntakeStatus::Pending).await?;
    emit_intake(app, &item);
    Ok((item, AddSource::TorrentFile(path.to_path_buf())))
}

// --- drop folder ---------------------------------------------------------------

/// Watches one folder and hands settled files to [`process_file`]. Off unless
/// `intake.dropFolder.enabled` and a real directory is configured.
pub struct DropFolderWatcher {
    inner: Mutex<Option<WatchState>>,
}

struct WatchState {
    _watcher: RecommendedWatcher,
    poller: tauri::async_runtime::JoinHandle<()>,
}

impl Drop for WatchState {
    fn drop(&mut self) {
        // Stops the poll loop (and releases the engine clone it holds) on restart.
        self.poller.abort();
    }
}

impl DropFolderWatcher {
    fn new() -> Self {
        Self {
            inner: Mutex::new(None),
        }
    }

    /// (Re)starts the watcher from `cfg`. Replacing the old `WatchState` aborts the
    /// previous poll loop. `engine` is cloned into the loop for the `add` action.
    /// `revived` are the refs of [`expire_pending`]: their files wait again.
    fn set(
        &self,
        engine: TorrentEngine,
        app: AppHandle,
        db: Db,
        cfg: DropFolderConfig,
        revived: HashSet<String>,
    ) -> Result<(), IpcError> {
        let mut guard = self.inner.lock();
        *guard = None;
        if !cfg.enabled {
            return Ok(());
        }
        let Some(path) = cfg.path.as_deref().map(str::trim).filter(|p| !p.is_empty()) else {
            return Ok(());
        };
        let path = PathBuf::from(path);
        if !path.is_dir() {
            return Err(IpcError::new(
                "intake_watch",
                format!("drop folder does not exist: {}", path.display()),
            ));
        }

        let (tx, rx) = mpsc::unbounded_channel::<PathBuf>();
        let watched = path.clone();
        let mut watcher =
            notify::recommended_watcher(move |res: Result<notify::Event, notify::Error>| {
                let Ok(event) = res else {
                    return;
                };
                if !matches!(
                    event.kind,
                    EventKind::Create(_) | EventKind::Modify(_) | EventKind::Any
                ) {
                    return;
                }
                for p in event.paths {
                    if is_candidate(&watched, &p) {
                        let _ = tx.send(p);
                    }
                }
            })
            .map_err(|e| IpcError::new("intake_watch", e.to_string()))?;
        watcher
            .watch(&path, RecursiveMode::NonRecursive)
            .map_err(|e| IpcError::new("intake_watch", e.to_string()))?;

        // ponytail: the loop holds an engine clone, so engine -> Intake -> watcher
        // -> loop -> engine is a cycle. The managed engine is immortal, and a
        // restart drops this WatchState (aborting the loop), so it never grows.
        let already = Already {
            folder: path,
            revived,
        };
        let poller = tauri::async_runtime::spawn(run_poller(
            engine,
            app,
            db,
            rx,
            already,
            cfg.action,
            cfg.after_add,
        ));
        *guard = Some(WatchState {
            _watcher: watcher,
            poller,
        });
        Ok(())
    }
}

/// What the watcher cannot hear of: the files that were in the folder before it started.
struct Already {
    folder: PathBuf,
    /// Refs that waited for an answer when Enten closed.
    revived: HashSet<String>,
}

/// The files in the drop folder that nobody handled yet. They came while Enten was closed, or
/// while the folder was not watched. One that was added or rejected before, and did not change
/// since, is not taken again: with `afterAdd: leave` every file stays where it is.
async fn waiting_files(db: &Db, already: Already) -> Vec<PathBuf> {
    let handled = sqlx::query_as::<_, (String, i64)>(
        "SELECT ref, MAX(created_at) FROM intake_items WHERE status IN ('added', 'rejected') GROUP BY ref",
    )
    .fetch_all(&db.reader)
    .await;
    let handled: HashMap<String, i64> = match handled {
        Ok(rows) => rows
            .into_iter()
            .filter(|(ref_, _)| !already.revived.contains(ref_))
            .collect(),
        Err(e) => {
            warn!(error = %e, "intake: reading what was handled failed");
            return Vec::new();
        }
    };
    let look = move || {
        let entries = std::fs::read_dir(&already.folder).ok()?;
        let there: Vec<PathBuf> = entries
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.is_file() && is_candidate(&already.folder, path))
            .collect();
        let refs: Vec<String> = there.iter().filter_map(|path| ref_of(path)).collect();
        let waiting = there
            .into_iter()
            .filter(|path| !was_handled(path, &handled));
        Some((waiting.collect(), refs))
    };
    // A folder that cannot be read says nothing of what is in it.
    let Some((waiting, refs)) = tokio::task::spawn_blocking(look).await.ok().flatten() else {
        return Vec::new();
    };
    forget_old(db, refs, now_ms() - REMEMBERED_MS).await;
    waiting
}

/// How long a row stays after it was answered.
const REMEMBERED_MS: i64 = 90 * 24 * 60 * 60 * 1000;

/// Forgets the rows that were answered before `before`, so the table does not only grow. Not the ones of `there`, the
/// files that are in the drop folder now: without its row, a file that was left there would be taken again.
///
/// ponytail: only with a drop folder. Without one nothing says which rows a folder could need later, and they stay.
async fn forget_old(db: &Db, there: Vec<String>, before: i64) {
    let forgot = db
        .write(Priority::Background, move |conn| {
            Box::pin(async move {
                sqlx::query(
                    "DELETE FROM intake_items WHERE status IN ('added', 'rejected') AND created_at < ?1 \
                     AND ref NOT IN (SELECT value FROM json_each(?2))",
                )
                .bind(before)
                .bind(json!(there).to_string())
                .execute(&mut *conn)
                .await
            })
        })
        .await;
    if let Err(e) = forgot {
        warn!(error = %e, "intake: forgetting old rows failed");
    }
}

/// `handled`: when the last row of a ref was written.
fn was_handled(path: &Path, handled: &HashMap<String, i64>) -> bool {
    let Some(at) = ref_of(path).and_then(|ref_| handled.get(&ref_).copied()) else {
        return false;
    };
    let changed = std::fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map_or(i64::MAX, |since| since.as_millis() as i64);
    changed <= at
}

/// What the row of a dropped file is keyed by: its name, or the infohash of the magnet in it.
fn ref_of(path: &Path) -> Option<String> {
    if ext_lower(path).as_deref() == Some("torrent") {
        return path.file_name()?.to_str().map(str::to_string);
    }
    if file_len(path)? as usize > MAX_MAGNET_BYTES {
        return None;
    }
    let text = std::fs::read_to_string(path).ok()?;
    magnet::infohash_from_magnet(magnet_from_text(&text)?).ok()
}

/// The rows that waited for an answer when Enten closed. What they pointed to was kept in
/// memory only, so nobody can confirm them any more: they are over. Returns their refs.
async fn expire_pending(db: &Db, before: i64) -> HashSet<String> {
    let expired = db
        .write(Priority::Background, move |conn| {
            Box::pin(async move {
                sqlx::query_scalar::<_, String>(
                    "UPDATE intake_items SET status = 'rejected' WHERE status = 'pending' AND created_at < ?1 RETURNING ref",
                )
                .bind(before)
                .fetch_all(&mut *conn)
                .await
            })
        })
        .await;
    match expired {
        Ok(refs) => refs.into_iter().collect(),
        Err(e) => {
            warn!(error = %e, "intake: closing what waited before failed");
            HashSet::new()
        }
    }
}

/// Debounce loop: track each candidate's size, process it once it has been
/// size-stable for [`STABLE_FOR`].
async fn run_poller(
    engine: TorrentEngine,
    app: AppHandle,
    db: Db,
    mut rx: mpsc::UnboundedReceiver<PathBuf>,
    already: Already,
    action: DropAction,
    after_add: AfterAdd,
) {
    let mut tracked: HashMap<PathBuf, (u64, Instant)> = HashMap::new();
    for path in waiting_files(&db, already).await {
        let size = file_len(&path).unwrap_or(0);
        tracked.insert(path, (size, Instant::now()));
    }
    let mut interval = tokio::time::interval(STABLE_POLL);
    interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    loop {
        tokio::select! {
            maybe = rx.recv() => {
                let Some(p) = maybe else { break };
                let size = file_len(&p).unwrap_or(0);
                tracked.insert(p, (size, Instant::now()));
            }
            // With nothing to wait for, only a new file wakes this up.
            _ = interval.tick(), if !tracked.is_empty() => {
                let now = Instant::now();
                let mut ready: Vec<PathBuf> = Vec::new();
                tracked.retain(|p, (last, changed)| match file_len(p) {
                    None => false,
                    Some(size) => match settle(*last, now.duration_since(*changed), size) {
                        Settle::Changed => {
                            *last = size;
                            *changed = now;
                            true
                        }
                        Settle::Waiting => true,
                        Settle::Ready => {
                            ready.push(p.clone());
                            false
                        }
                    },
                });
                for p in ready {
                    // A metadata fetch must not freeze the debounce loop.
                    let engine = engine.clone();
                    let app = app.clone();
                    let db = db.clone();
                    tauri::async_runtime::spawn(async move {
                        process_file(&engine, &app, &db, &p, action, after_add).await;
                    });
                }
            }
        }
    }
}

/// Classifies a settled drop-folder file, records it, and either parks it (ask)
/// or adds it now (add). Best-effort: a rejected file only warns.
async fn process_file(
    engine: &TorrentEngine,
    app: &AppHandle,
    db: &Db,
    path: &Path,
    action: DropAction,
    after_add: AfterAdd,
) {
    let enqueued = match classify_and_enqueue(db, Some(app), path).await {
        Ok(ok) => ok,
        Err(e) => {
            warn!(error = %e.message, "intake: dropped file rejected");
            return;
        }
    };
    let (item, source) = enqueued;
    let origin = Some(path.to_path_buf());
    match action {
        DropAction::Ask => {
            engine.intake_stash(item.id, source, origin, after_add);
        }
        DropAction::Add => {
            let max_active = super::max_active(app).await;
            let (magnet, torrent_path) = source_args(&source);
            match engine
                .add(
                    Some(app),
                    db,
                    max_active,
                    magnet,
                    torrent_path,
                    None,
                    super::Purpose::default(),
                )
                .await
            {
                Ok(_) => {
                    let _ = set_status(db, item.id, IntakeStatus::Added).await;
                    if let Some(file) = origin {
                        apply_after_add(&file, after_add);
                    }
                }
                Err(e) => {
                    warn!(error = %e.message, "intake: drop-folder auto-add failed");
                    let _ = set_status(db, item.id, IntakeStatus::Rejected).await;
                }
            }
        }
    }
}

/// Reads a settled file by extension: `.torrent` as a torrent, `.magnet` / `.txt`
/// as a text file holding a magnet.
async fn classify_and_enqueue(
    db: &Db,
    app: Option<&AppHandle>,
    path: &Path,
) -> Result<(IntakeItem, AddSource), IpcError> {
    match ext_lower(path).as_deref() {
        Some("torrent") => enqueue_torrent_path(db, app, path).await,
        Some("magnet") | Some("txt") => {
            let meta = std::fs::metadata(path).map_err(io)?;
            if meta.len() as usize > MAX_MAGNET_BYTES {
                return Err(IpcError::new(
                    "intake_too_large",
                    format!(
                        "magnet file is {} bytes; limit is {MAX_MAGNET_BYTES}",
                        meta.len()
                    ),
                ));
            }
            let text = std::fs::read_to_string(path).map_err(io)?;
            let magnet = magnet_from_text(&text)
                .ok_or_else(|| IpcError::new("intake_no_magnet", "no magnet link in file"))?;
            enqueue_magnet(db, app, magnet).await
        }
        _ => Err(IpcError::new(
            "intake_unsupported",
            "unsupported drop file type",
        )),
    }
}

/// Moves the processed file into `processed/`, deletes it, or leaves it. Best-effort.
fn apply_after_add(file: &Path, after: AfterAdd) {
    match after {
        AfterAdd::Leave => {}
        AfterAdd::Delete => {
            let _ = std::fs::remove_file(file);
        }
        AfterAdd::Move => {
            let Some(dir) = file.parent() else {
                return;
            };
            let processed = dir.join("processed");
            if std::fs::create_dir_all(&processed).is_err() {
                return;
            }
            if let Some(name) = file.file_name() {
                let _ = std::fs::rename(file, processed.join(name));
            }
        }
    }
}

/// Whether a watched path is an intake candidate (right extension, not already
/// inside the `processed/` of this drop folder). The folder itself may be inside
/// a `processed` of the user: only what is below it counts.
fn is_candidate(folder: &Path, p: &Path) -> bool {
    let below = p.strip_prefix(folder).unwrap_or(p);
    if below != p && below.components().any(|c| c.as_os_str() == "processed") {
        return false;
    }
    matches!(
        ext_lower(p).as_deref(),
        Some("torrent") | Some("magnet") | Some("txt")
    )
}

/// Debounce decision for one tracked file. `since` is how long its size has been
/// unchanged; `current` is the size now.
#[derive(Debug, PartialEq, Eq)]
enum Settle {
    Changed,
    Waiting,
    Ready,
}

fn settle(last: u64, since: Duration, current: u64) -> Settle {
    if current != last {
        Settle::Changed
    } else if since >= STABLE_FOR {
        Settle::Ready
    } else {
        Settle::Waiting
    }
}

// --- argv / single-instance ----------------------------------------------------

enum ArgCandidate {
    Magnet(String),
    Torrent(PathBuf),
}

fn classify_arg(arg: &str) -> Option<ArgCandidate> {
    if arg.starts_with("magnet:") {
        return Some(ArgCandidate::Magnet(arg.to_string()));
    }
    let p = Path::new(arg);
    if ext_lower(p).as_deref() == Some("torrent") && p.is_file() {
        return Some(ArgCandidate::Torrent(p.to_path_buf()));
    }
    None
}

// --- persistence ---------------------------------------------------------------

async fn insert(
    db: &Db,
    kind: IntakeKind,
    ref_: &str,
    status: IntakeStatus,
) -> Result<IntakeItem, IpcError> {
    let ref_ = ref_.to_string();
    let now = now_ms();
    let added = db
        .execute(
            Priority::User,
            sqlx::query(
                "INSERT INTO intake_items (kind, ref, status, created_at) VALUES (?1, ?2, ?3, ?4)",
            )
            .bind(kind.as_str())
            .bind(ref_.clone())
            .bind(status.as_str())
            .bind(now),
        )
        .await?;
    Ok(IntakeItem {
        id: added.last_insert_rowid(),
        kind,
        ref_,
        status,
        created_at: now,
    })
}

/// Pending first, then recently processed, newest within each. Capped so the
/// inbox query stays cheap.
pub async fn list(db: &Db) -> Result<Vec<IntakeItem>, IpcError> {
    let rows = sqlx::query(
        "SELECT id, kind, ref, status, created_at FROM intake_items \
         ORDER BY (status = 'pending') DESC, created_at DESC, id DESC LIMIT 200",
    )
    .fetch_all(&db.reader)
    .await?;
    rows.iter().map(row_to_item).collect()
}

pub async fn get(db: &Db, id: i64) -> Result<IntakeItem, IpcError> {
    let row =
        sqlx::query("SELECT id, kind, ref, status, created_at FROM intake_items WHERE id = ?1")
            .bind(id)
            .fetch_optional(&db.reader)
            .await?
            .ok_or_else(|| IpcError::new("not_found", format!("intake item {id} not found")))?;
    row_to_item(&row)
}

async fn set_status(db: &Db, id: i64, status: IntakeStatus) -> Result<(), IpcError> {
    db.execute(
        Priority::User,
        sqlx::query("UPDATE intake_items SET status = ?1 WHERE id = ?2")
            .bind(status.as_str())
            .bind(id),
    )
    .await?;
    Ok(())
}

fn row_to_item(row: &SqliteRow) -> Result<IntakeItem, IpcError> {
    let kind: String = row.try_get("kind")?;
    let status: String = row.try_get("status")?;
    Ok(IntakeItem {
        id: row.try_get("id")?,
        kind: IntakeKind::parse(&kind)?,
        ref_: row.try_get("ref")?,
        status: IntakeStatus::parse(&status)?,
        created_at: row.try_get("created_at")?,
    })
}

// --- helpers -------------------------------------------------------------------

fn source_args(source: &AddSource) -> (Option<String>, Option<String>) {
    match source {
        AddSource::Magnet(m) => (Some(m.clone()), None),
        AddSource::TorrentFile(p) => (None, Some(p.to_string_lossy().into_owned())),
    }
}

fn emit_intake(app: Option<&AppHandle>, item: &IntakeItem) {
    if let Some(app) = app
        && crate::lock::library_events_allowed(app)
    {
        let _ = app.emit("enten:intake", json!({ "item": item }));
    }
}

/// First whitespace-delimited token that looks like a magnet URI.
fn magnet_from_text(text: &str) -> Option<&str> {
    text.split_whitespace().find(|t| t.starts_with("magnet:"))
}

fn ext_lower(p: &Path) -> Option<String> {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
}

fn file_len(p: &Path) -> Option<u64> {
    std::fs::metadata(p).ok().map(|m| m.len())
}

fn io(e: std::io::Error) -> IpcError {
    IpcError::new("io", e.to_string())
}

// === TorrentEngine intake API ==================================================
//
// Lives here (not in mod.rs) so the whole F3 surface is one module. These methods
// bridge the engine's queue/add logic to the intake persistence above.

impl TorrentEngine {
    /// Called once from app setup: scan this launch's argv, then start the drop
    /// folder from the loaded settings.
    pub fn start_intake(&self, app: AppHandle, db: Db, settings: &Settings) {
        // Rows older than this are of an earlier run.
        let started = now_ms();
        let args: Vec<String> = std::env::args().skip(1).collect();
        self.enqueue_cli_args(Some(&app), &db, &args);
        let cfg = IntakeConfig::from_settings(settings);
        if let Err(e) = sync_os_handlers(cfg.register_magnet, cfg.register_torrent_files) {
            warn!(error = %e.message, "intake: OS handler sync failed");
        }
        let engine = self.clone();
        tauri::async_runtime::spawn(async move {
            let revived = expire_pending(&db, started).await;
            let watcher = &engine.intake.watcher;
            if let Err(e) = watcher.set(engine.clone(), app, db, cfg.drop_folder, revived) {
                warn!(error = %e.message, "intake: drop folder watch failed");
            }
        });
    }

    /// Syncs OS handlers (stub) and (re)starts the drop folder. Called at boot and
    /// whenever `settings_set` touches `intake`.
    pub fn apply_intake_settings(&self, app: &AppHandle, db: &Db, settings: &Settings) {
        let cfg = IntakeConfig::from_settings(settings);
        if let Err(e) = sync_os_handlers(cfg.register_magnet, cfg.register_torrent_files) {
            warn!(error = %e.message, "intake: OS handler sync failed");
        }
        let watcher = &self.intake.watcher;
        let nothing = HashSet::new();
        if let Err(e) = watcher.set(
            self.clone(),
            app.clone(),
            db.clone(),
            cfg.drop_folder,
            nothing,
        ) {
            warn!(error = %e.message, "intake: drop folder watch failed");
        }
    }

    /// Enqueues any magnets / `.torrent` paths found in `args` as pending items
    /// (the Add sheet confirms them — argv/OS handoffs never auto-add).
    pub fn enqueue_cli_args(&self, app: Option<&AppHandle>, db: &Db, args: &[String]) {
        for raw in args {
            let Some(candidate) = classify_arg(raw.trim()) else {
                continue;
            };
            let engine = self.clone();
            let db = db.clone();
            let app = app.cloned();
            tauri::async_runtime::spawn(async move {
                let app_ref = app.as_ref();
                let enqueued = match candidate {
                    ArgCandidate::Magnet(m) => enqueue_magnet(&db, app_ref, &m).await,
                    ArgCandidate::Torrent(p) => enqueue_torrent_path(&db, app_ref, &p).await,
                };
                match enqueued {
                    Ok((item, source)) => {
                        engine.intake_stash(item.id, source, None, AfterAdd::Leave)
                    }
                    Err(e) => warn!(error = %e.message, "intake: ignored CLI arg"),
                }
            });
        }
    }

    fn intake_stash(
        &self,
        id: i64,
        source: AddSource,
        origin_file: Option<PathBuf>,
        after_add: AfterAdd,
    ) {
        self.intake.pending.lock().insert(
            id,
            PendingIntake {
                source,
                origin_file,
                after_add,
            },
        );
    }

    pub async fn intake_list(&self, db: &Db) -> Result<Vec<IntakeItem>, IpcError> {
        list(db).await
    }

    pub async fn intake_reject(&self, db: &Db, id: i64) -> Result<IntakeItem, IpcError> {
        set_status(db, id, IntakeStatus::Rejected).await?;
        self.intake.pending.lock().remove(&id);
        get(db, id).await
    }

    /// Inspect + add a parked item through the normal queue, then mark it `added`
    /// and run its `afterAdd`. The pending entry survives an add failure so the
    /// user can retry.
    pub async fn intake_confirm(
        &self,
        app: Option<&AppHandle>,
        db: &Db,
        max_active: u32,
        id: i64,
    ) -> Result<super::Torrent, IpcError> {
        let pending = self
            .intake
            .pending
            .lock()
            .get(&id)
            .cloned()
            .ok_or_else(|| {
                IpcError::new(
                    "intake_gone",
                    "this intake item is no longer available; re-add the magnet or file",
                )
            })?;
        let (magnet, torrent_path) = source_args(&pending.source);
        let torrent = self
            .add(
                app,
                db,
                max_active,
                magnet,
                torrent_path,
                None,
                super::Purpose::default(),
            )
            .await?;
        set_status(db, id, IntakeStatus::Added).await?;
        self.intake.pending.lock().remove(&id);
        if let Some(file) = pending.origin_file {
            apply_after_add(&file, pending.after_add);
        }
        Ok(torrent)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    const IH: &str = "abcdef0123456789abcdef0123456789abcdef01";

    async fn temp() -> (Db, tempfile::TempDir) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        (db, dir)
    }

    fn magnet_for(infohash: &str) -> String {
        format!("magnet:?xt=urn:btih:{infohash}")
    }

    #[tokio::test]
    async fn rejects_oversized_magnet() {
        let (db, _dir) = temp().await;
        let huge = format!("{}&dn={}", magnet_for(IH), "x".repeat(MAX_MAGNET_BYTES));
        let err = enqueue_magnet(&db, None, &huge).await.unwrap_err();
        assert_eq!(err.code, "intake_too_large");
        // Nothing persisted.
        assert!(list(&db).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn rejects_oversized_torrent() {
        let (db, dir) = temp().await;
        let path = dir.path().join("big.torrent");
        let f = std::fs::File::create(&path).unwrap();
        // Sparse: sets the reported length without writing 10 MB of bytes.
        f.set_len(MAX_TORRENT_BYTES + 1).unwrap();
        let err = enqueue_torrent_path(&db, None, &path).await.unwrap_err();
        assert_eq!(err.code, "intake_too_large");
        assert!(list(&db).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn enqueue_magnet_persists_pending_row() {
        let (db, _dir) = temp().await;
        let (item, source) = enqueue_magnet(&db, None, &magnet_for(IH)).await.unwrap();
        assert_eq!(item.kind, IntakeKind::Magnet);
        assert_eq!(item.status, IntakeStatus::Pending);
        // `ref` is the normalised infohash, never the full magnet.
        assert_eq!(item.ref_, IH);
        assert!(matches!(source, AddSource::Magnet(_)));

        let rows = list(&db).await.unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].id, item.id);
        assert_eq!(rows[0].status, IntakeStatus::Pending);

        // Rejecting flips the status.
        let fetched = get(&db, item.id).await.unwrap();
        assert_eq!(fetched.status, IntakeStatus::Pending);
        set_status(&db, item.id, IntakeStatus::Rejected)
            .await
            .unwrap();
        assert_eq!(
            get(&db, item.id).await.unwrap().status,
            IntakeStatus::Rejected
        );
    }

    #[test]
    fn size_stable_debounce() {
        // Size changed: reset the clock.
        assert_eq!(settle(10, Duration::from_secs(5), 20), Settle::Changed);
        // Same size, not long enough yet.
        assert_eq!(settle(10, Duration::from_millis(1500), 10), Settle::Waiting);
        // Same size, held for the full window.
        assert_eq!(settle(10, STABLE_FOR, 10), Settle::Ready);
        assert_eq!(settle(10, Duration::from_secs(3), 10), Settle::Ready);
    }

    #[test]
    fn a_drop_folder_inside_a_folder_named_processed_still_takes_files() {
        let folder = Path::new("drops").join("processed").join("torrents");
        assert!(is_candidate(&folder, &folder.join("a.torrent")));
        assert!(is_candidate(&folder, &folder.join("a.magnet")));
        assert!(!is_candidate(&folder, &folder.join("a.mkv")));
        // What Enten moved away after it was added.
        let moved = folder.join("processed").join("a.torrent");
        assert!(!is_candidate(&folder, &moved));
    }

    #[tokio::test]
    async fn what_came_while_enten_was_closed_is_taken_once() {
        let (db, dir) = temp().await;
        let folder = dir.path().join("drop");
        std::fs::create_dir_all(folder.join("processed")).unwrap();
        for name in ["new.torrent", "done.torrent", "waited.torrent", "notes.mkv"] {
            std::fs::write(folder.join(name), b"d4:infod4:name1:aee").unwrap();
        }
        std::fs::write(folder.join("link.magnet"), magnet_for(IH)).unwrap();
        std::fs::write(folder.join("processed").join("old.torrent"), b"x").unwrap();
        // Handled in an earlier run, and the files did not change since.
        let later = now_ms() + 60_000;
        for (kind, ref_, status) in [
            ("torrent", "done.torrent", "added"),
            ("magnet", IH, "rejected"),
            ("torrent", "waited.torrent", "pending"),
        ] {
            let query = sqlx::query(
                "INSERT INTO intake_items (kind, ref, status, created_at) VALUES (?1, ?2, ?3, ?4)",
            );
            let query = query.bind(kind).bind(ref_).bind(status).bind(later);
            db.execute(Priority::User, query).await.unwrap();
        }
        // Answered long ago. One of them is of a file that was left in the folder.
        let long_ago = now_ms() - REMEMBERED_MS - 60_000;
        for ref_ in ["left.torrent", "long-gone.torrent"] {
            let query = sqlx::query(
                "INSERT INTO intake_items (kind, ref, status, created_at) VALUES ('torrent', ?1, 'added', ?2)",
            );
            db.execute(Priority::User, query.bind(ref_).bind(long_ago))
                .await
                .unwrap();
        }
        let left = folder.join("left.torrent");
        std::fs::write(&left, b"d4:infod4:name1:aee").unwrap();
        let then = std::time::SystemTime::now() - Duration::from_secs(100 * 24 * 60 * 60);
        let file = std::fs::File::options().write(true).open(&left).unwrap();
        file.set_modified(then).unwrap();
        drop(file);
        let revived = expire_pending(&db, later + 1).await;
        assert_eq!(revived, HashSet::from(["waited.torrent".to_string()]));
        let pending = list(&db).await.unwrap();
        assert!(
            pending
                .iter()
                .all(|item| item.status != IntakeStatus::Pending)
        );

        let already = Already {
            folder: folder.clone(),
            revived,
        };
        let mut waiting = waiting_files(&db, already).await;
        waiting.sort();
        assert_eq!(
            waiting,
            [folder.join("new.torrent"), folder.join("waited.torrent")]
        );
        // The old row of the file that is still there is kept, or the file would be taken again. The other one is
        // forgotten.
        let mut rows: Vec<String> = list(&db)
            .await
            .unwrap()
            .into_iter()
            .map(|item| item.ref_)
            .collect();
        rows.sort();
        assert_eq!(rows, [IH, "done.torrent", "left.torrent", "waited.torrent"]);
    }

    #[test]
    fn magnet_extracted_from_text() {
        let text = "# saved link\nmagnet:?xt=urn:btih:abc  trailing\n";
        assert_eq!(magnet_from_text(text), Some("magnet:?xt=urn:btih:abc"));
        assert_eq!(magnet_from_text("no link here"), None);
    }
}
