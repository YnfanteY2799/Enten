#[cfg(test)]
mod leftover;
mod path;

pub(crate) use path::{cmp as path_cmp, storage_key as path_key};

use std::future::Future;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::Path;
use std::pin::Pin;
use std::sync::{Arc, Mutex as StdMutex};
use std::task::Poll;
use std::time::Duration;

use parking_lot::RwLock;
use sqlx::query::Query;
use sqlx::sqlite::{
    SqliteArguments, SqliteConnectOptions, SqliteConnection, SqliteJournalMode, SqlitePoolOptions,
    SqliteQueryResult, SqliteRow, SqliteSynchronous,
};
use sqlx::{ConnectOptions, Connection, Row, Sqlite, SqlitePool};
use tokio::sync::{mpsc, oneshot, watch};
use tokio::task::Id;

use crate::trackers::Main;

/// Queue depth per lane. A full lane makes the caller wait instead of growing memory.
const QUEUE_DEPTH: usize = 64;

/// Which lane a write uses. The writer task always drains `User` before `Background`.
#[derive(Clone, Copy)]
pub enum Priority {
    User,
    Background,
}

type BoxFut<'c, T> = Pin<Box<dyn Future<Output = T> + Send + 'c>>;
type Job = Box<dyn for<'c> FnOnce(&'c mut SqliteConnection) -> BoxFut<'c, ()> + Send>;

/// Reads go through a small pool (WAL lets them run beside a write). Writes go
/// through a channel to one task that owns the only write connection.
#[derive(Clone)]
pub struct Db {
    pub reader: SqlitePool,
    user: mpsc::Sender<Job>,
    background: mpsc::Sender<Job>,
    writer: Arc<StdMutex<Option<Id>>>,
    main: Arc<RwLock<Main>>,
    /// How many times what a read answers may have changed: the write jobs that ended, and the changes of the main
    /// tracker.
    written: Arc<watch::Sender<u64>>,
}

impl Db {
    /// The main tracker. It is here because every read has to know which of its IDs a series is named by, and whose pictures
    /// and dates may be shown. It is set from `trackers.main` when Enten starts, and when that changes.
    pub fn main(&self) -> Main {
        *self.main.read()
    }

    pub fn set_main(&self, main: Main) {
        *self.main.write() = main;
        // A read answers something else now.
        self.written.send_modify(|count| *count += 1);
    }

    /// Changes when a write job ends, before the one who asked for it hears, and when the main tracker changes. Nothing
    /// else changes what a read answers, so what was read stays true until then.
    pub fn written(&self) -> watch::Receiver<u64> {
        self.written.subscribe()
    }

    /// Runs `work` on the writer task inside one transaction and returns its result.
    /// An error or a panic in `work` undoes every statement it ran.
    ///
    /// Do not await another `Db::write` from inside `work`, including across
    /// `tokio::spawn`. Same-task re-entry returns an error. A spawned child that
    /// `work` awaits still deadlocks: the writer is busy until `work` finishes.
    pub async fn write<T, F>(&self, priority: Priority, work: F) -> Result<T, sqlx::Error>
    where
        T: Send + 'static,
        F: for<'c> FnOnce(&'c mut SqliteConnection) -> BoxFut<'c, Result<T, sqlx::Error>>
            + Send
            + 'static,
    {
        self.write_plain(priority, move |conn| {
            Box::pin(async move {
                let mut tx = conn.begin().await?;
                match work(&mut tx).await {
                    Ok(out) => {
                        tx.commit().await?;
                        Ok(out)
                    }
                    Err(e) => {
                        tx.rollback().await?;
                        Err(e)
                    }
                }
            })
        })
        .await
    }

    /// Runs one statement on the writer. SQLite makes a single statement all or nothing by itself,
    /// so it needs no transaction around it.
    pub async fn execute(
        &self,
        priority: Priority,
        query: Query<'static, Sqlite, SqliteArguments>,
    ) -> Result<SqliteQueryResult, sqlx::Error> {
        self.write_plain(priority, move |conn| Box::pin(query.execute(conn)))
            .await
    }

    /// `write` without the transaction, for a single statement (`execute`) and for the few that
    /// SQLite refuses inside one (`VACUUM`).
    pub async fn write_plain<T, F>(&self, priority: Priority, work: F) -> Result<T, sqlx::Error>
    where
        T: Send + 'static,
        F: for<'c> FnOnce(&'c mut SqliteConnection) -> BoxFut<'c, Result<T, sqlx::Error>>
            + Send
            + 'static,
    {
        if writer_is_current(&self.writer) {
            return Err(sqlx::Error::Protocol(
                "Db::write called from the writer task".into(),
            ));
        }
        let (reply, result) = oneshot::channel();
        let written = Arc::clone(&self.written);
        let job: Job = Box::new(move |conn| {
            Box::pin(async move {
                let done = work(conn).await;
                written.send_modify(|count| *count += 1);
                let _ = reply.send(done);
            })
        });
        let lane = match priority {
            Priority::User => &self.user,
            Priority::Background => &self.background,
        };
        lane.send(job)
            .await
            .map_err(|_| sqlx::Error::WorkerCrashed)?;
        result.await.map_err(|_| sqlx::Error::WorkerCrashed)?
    }
}

fn writer_is_current(writer: &StdMutex<Option<Id>>) -> bool {
    let Some(current) = tokio::task::try_id() else {
        return false;
    };
    writer
        .lock()
        .map(|guard| guard.as_ref() == Some(&current))
        .unwrap_or(false)
}

/// Runs jobs one at a time. `biased` checks the user lane first. It cannot stop a
/// running job, so a user write waits for at most the one background job in progress.
/// A panic in one job rolls the connection back and the task keeps taking jobs.
async fn run_writer(
    mut conn: SqliteConnection,
    mut user: mpsc::Receiver<Job>,
    mut background: mpsc::Receiver<Job>,
    writer: Arc<StdMutex<Option<Id>>>,
) {
    if let Some(id) = tokio::task::try_id()
        && let Ok(mut guard) = writer.lock()
    {
        *guard = Some(id);
    }
    loop {
        let job = tokio::select! {
            biased;
            Some(job) = user.recv() => job,
            Some(job) = background.recv() => job,
            else => break,
        };
        let panicked = {
            let mut job = std::pin::pin!(job(&mut conn));
            std::future::poll_fn(|cx| {
                match catch_unwind(AssertUnwindSafe(|| job.as_mut().poll(cx))) {
                    Ok(Poll::Pending) => Poll::Pending,
                    Ok(Poll::Ready(())) => Poll::Ready(false),
                    Err(payload) => {
                        tracing::error!("{}", panic_message(&payload));
                        Poll::Ready(true)
                    }
                }
            })
            .await
        };
        if panicked {
            let _ = sqlx::query("ROLLBACK").execute(&mut conn).await;
        }
    }
}

fn panic_message(payload: &Box<dyn std::any::Any + Send>) -> String {
    if let Some(message) = payload.downcast_ref::<&str>() {
        return (*message).to_owned();
    }
    if let Some(message) = payload.downcast_ref::<String>() {
        return message.clone();
    }
    "writer job panicked".to_owned()
}

/// Opens `enten.db`, applies the WAL and safety pragmas, runs the migrations and starts the writer task.
pub async fn open(path: &Path) -> Result<Db, sqlx::Error> {
    #[cfg(test)]
    leftover::note(path);
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Normal)
        .foreign_keys(true)
        .busy_timeout(Duration::from_millis(5000));

    let mut conn = options.connect().await?;
    // Registered on every connection. `ENTEN_PATH` in the migrations is this collation.
    {
        let mut handle = conn.lock_handle().await?;
        handle.create_collation("ENTEN_PATH", path::cmp)?;
    }
    sqlx::migrate!("./migrations").run(&mut conn).await?;

    let (user, user_rx) = mpsc::channel(QUEUE_DEPTH);
    let (background, background_rx) = mpsc::channel(QUEUE_DEPTH);
    let writer = Arc::new(StdMutex::new(None));
    tokio::spawn(run_writer(
        conn,
        user_rx,
        background_rx,
        Arc::clone(&writer),
    ));

    let reader = SqlitePoolOptions::new()
        .max_connections(4)
        .after_connect(|conn, _meta| {
            Box::pin(async move {
                let mut handle = conn.lock_handle().await?;
                handle.create_collation("ENTEN_PATH", path::cmp)?;
                Ok(())
            })
        })
        .connect_with(options.read_only(true))
        .await?;

    Ok(Db {
        reader,
        user,
        background,
        writer,
        main: Arc::default(),
        written: Arc::new(watch::channel(0).0),
    })
}

/// A 0/1 column.
pub fn flag(row: &SqliteRow, column: &str) -> Result<bool, sqlx::Error> {
    Ok(row.try_get::<i64, _>(column)? != 0)
}

/// Ids as the JSON list a statement reads with `json_each`.
pub fn json_ids(ids: &[i64]) -> String {
    serde_json::Value::from(ids).to_string()
}

/// Parks every Home block for `mode` at `position + 1_000_000`.
///
/// SQLite checks `UNIQUE (mode, position)` immediately, so two blocks cannot
/// trade positions in place. Call this inside the write job, then assign the
/// final positions. Those finals have to stay below 1_000_000.
pub async fn shift_home_positions(
    conn: &mut SqliteConnection,
    mode: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE home_blocks SET position = position + 1000000 WHERE mode = ?")
        .bind(mode)
        .execute(&mut *conn)
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn repos(db: &Db) -> i64 {
        sqlx::query_scalar("SELECT COUNT(*) FROM repos")
            .fetch_one(&db.reader)
            .await
            .unwrap()
    }

    const INSERT: &str =
        "INSERT INTO repos (url, name, signed, added_at) VALUES ('https://r.example', 'R', 0, 1)";

    /// Everything an older version kept is there after 0018, and the new columns are empty.
    #[tokio::test]
    async fn the_library_migration_keeps_what_was_there() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("enten.db");
        let mut conn = SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true)
            .foreign_keys(true)
            .collation("ENTEN_PATH", path::cmp)
            .connect()
            .await
            .unwrap();
        let mut before = sqlx::migrate!("./migrations");
        before.migrations.to_mut().retain(|one| one.version < 18);
        before.run(&mut conn).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'Frieren', 0, 0); \
             INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1); \
             INSERT INTO library_items (series_id, list_status, favourite, score, added_at, updated_at) VALUES (1, 'paused', 1, 9, 0, 0); \
             INSERT INTO torrents (id, infohash, name, save_path, state, added_at) VALUES (1, 'aa', 'Frieren - 01', 'C:\\in', 'completed', 0); \
             INSERT INTO torrent_files (id, torrent_id, index_in_torrent, relative_path, size_bytes) VALUES (1, 1, 0, '01.mkv', 10); \
             INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, torrent_id, seen_at) VALUES (1, 'C:\\in\\01.mkv', 10, 0, 1, 1, 1, 0); \
             INSERT INTO progress (unit_id, position_s, fraction, updated_at) VALUES (1, 300, 0.25, 0); \
             INSERT INTO http_transfers (mode, key, url, host, filename, state, added_at) VALUES ('manga', 'k', 'https://h.example/v01.cbz', 'h.example', 'v01.cbz', 'paused', 0);",
        )
        .execute(&mut conn)
        .await
        .unwrap();
        conn.close().await.unwrap();

        let db = open(&path).await.unwrap();
        let kept: (String, f64, f64, String, String) = sqlx::query_as(
            "SELECT l.list_status, l.score, p.position_s, t.name, h.filename \
             FROM library_items l JOIN files f ON f.series_id = l.series_id JOIN progress p ON p.unit_id = f.unit_id \
             JOIN torrents t ON t.id = f.torrent_id JOIN torrent_files tf ON tf.torrent_id = t.id, http_transfers h",
        )
        .fetch_one(&db.reader)
        .await
        .unwrap();
        assert_eq!(
            kept,
            (
                "paused".into(),
                9.0,
                300.0,
                "Frieren - 01".into(),
                "v01.cbz".into()
            )
        );
        let new: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM files f, torrents t, progress p, http_transfers h \
             WHERE f.missing_at IS NULL AND f.torrent_file_id IS NULL AND t.series_id IS NULL AND t.share IS NULL \
             AND p.frame_path IS NULL AND h.series_id IS NULL AND h.file_id IS NULL",
        )
        .fetch_one(&db.reader)
        .await
        .unwrap();
        assert_eq!(new, 1);
        let broken = sqlx::query("PRAGMA foreign_key_check").fetch_all(&db.reader);
        assert!(broken.await.unwrap().is_empty());
    }

    /// Every series has the IDs after 0048 that it had before, and it still says who told about it.
    #[tokio::test]
    async fn the_trackers_migration_keeps_every_id() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("enten.db");
        let mut conn = SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true)
            .foreign_keys(true)
            .collation("ENTEN_PATH", path::cmp)
            .connect()
            .await
            .unwrap();
        let mut before = sqlx::migrate!("./migrations");
        before.migrations.to_mut().retain(|one| one.version < 48);
        before.run(&mut conn).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO series (id, mode, anilist_id, mal_id, kitsu_id, title_romaji, metadata_json, created_at, updated_at) VALUES \
             (1, 'anime', 154587, 52991, 46474, 'Frieren', '{}', 0, 0), (2, 'manga', 30002, 52991, NULL, 'Berserk', '{}', 0, 0), \
             (3, 'anime', NULL, NULL, NULL, 'By hand', NULL, 0, 0);",
        )
        .execute(&mut conn)
        .await
        .unwrap();
        conn.close().await.unwrap();

        let db = open(&path).await.unwrap();
        let ids: Vec<(i64, String, String, String, String)> = sqlx::query_as(
            "SELECT series_id, provider, mode, external_id, origin FROM series_external_ids ORDER BY 1, 2",
        )
        .fetch_all(&db.reader)
        .await
        .unwrap();
        let row = |id: i64, provider: &str, mode: &str, there: &str| {
            let [provider, mode, there] = [provider, mode, there].map(str::to_string);
            (id, provider, mode, there, "provider".to_string())
        };
        assert_eq!(
            ids,
            [
                row(1, "anilist", "anime", "154587"),
                row(1, "kitsu", "anime", "46474"),
                row(1, "mal", "anime", "52991"),
                row(2, "anilist", "manga", "30002"),
                row(2, "mal", "manga", "52991"),
            ]
        );
        let from: Vec<Option<String>> =
            sqlx::query_scalar("SELECT metadata_from FROM series ORDER BY id")
                .fetch_all(&db.reader)
                .await
                .unwrap();
        let anilist = Some("anilist".to_string());
        assert_eq!(from, [anilist.clone(), anilist, None]);
        let broken = sqlx::query("PRAGMA foreign_key_check").fetch_all(&db.reader);
        assert!(broken.await.unwrap().is_empty());
    }

    /// A rule and what it decided are still there after 0049, and following again wakes the old rule.
    #[tokio::test]
    async fn the_rules_migration_keeps_rules_and_decisions() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("enten.db");
        let mut conn = SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true)
            .foreign_keys(true)
            .collation("ENTEN_PATH", path::cmp)
            .connect()
            .await
            .unwrap();
        let mut before = sqlx::migrate!("./migrations");
        before.migrations.to_mut().retain(|one| one.version < 49);
        before.run(&mut conn).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'manga', 'A', 0, 0); \
             INSERT INTO follow_rules (id, series_id, search_terms, source_ids, created_at, updated_at, deleted_at) VALUES (4, 1, '[]', '[\"old\"]', 0, 0, 5); \
             INSERT INTO rule_decisions (rule_id, infohash, title, decision, reason, at) VALUES (4, 'aa', 'A - 01', 'grab', 'match', 3); \
             INSERT INTO torrents (infohash, name, save_path, state, added_at) VALUES ('aa', 'A - 01', '', 'seeding', 0);",
        )
        .execute(&mut conn)
        .await
        .unwrap();
        conn.close().await.unwrap();

        let db = open(&path).await.unwrap();
        let kept: (String, String, i64, i64, String, i64) = sqlx::query_as(
            "SELECT mode, origin, rule_id, series_id, decision, at FROM rule_decisions",
        )
        .fetch_one(&db.reader)
        .await
        .unwrap();
        assert_eq!(
            kept,
            ("manga".into(), "rule".into(), 4, 1, "grab".into(), 3)
        );
        let by_hand: Option<String> = sqlx::query_scalar("SELECT picked_by FROM torrents")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(by_hand, None);

        let again = "INSERT INTO follow_rules (series_id, search_terms, source_ids, backup_source_ids, created_at, updated_at) \
                     VALUES (1, '[]', '[\"new\"]', '[\"backup\"]', 9, 9)";
        db.execute(Priority::User, sqlx::query(again))
            .await
            .unwrap();
        let rules: Vec<(i64, String, String, Option<i64>)> = sqlx::query_as(
            "SELECT id, source_ids, backup_source_ids, deleted_at FROM follow_rules",
        )
        .fetch_all(&db.reader)
        .await
        .unwrap();
        assert_eq!(
            rules,
            [(4, "[\"new\"]".into(), "[\"backup\"]".into(), None)]
        );
        let broken = sqlx::query("PRAGMA foreign_key_check").fetch_all(&db.reader);
        assert!(broken.await.unwrap().is_empty());
    }

    /// What was set for a series is still there after 0041, and it is read the way Enten finds out.
    #[tokio::test]
    async fn the_reader_migration_keeps_what_was_picked() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("enten.db");
        let mut conn = SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true)
            .foreign_keys(true)
            .collation("ENTEN_PATH", path::cmp)
            .connect()
            .await
            .unwrap();
        let mut before = sqlx::migrate!("./migrations");
        before.migrations.to_mut().retain(|one| one.version < 41);
        before.run(&mut conn).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'manga', 'A', 0, 0); \
             INSERT INTO series_prefs (series_id, spoiler_shield, updated_at) VALUES (1, 1, 7);",
        )
        .execute(&mut conn)
        .await
        .unwrap();
        conn.close().await.unwrap();

        let db = open(&path).await.unwrap();
        type Row = (i64, i64, Option<String>, Option<String>, Option<i64>);
        let kept: Row = sqlx::query_as(
            "SELECT spoiler_shield, updated_at, reader_mode, reader_direction, reader_first_alone FROM series_prefs",
        )
        .fetch_one(&db.reader)
        .await
        .unwrap();
        assert_eq!(kept, (1, 7, None, None, None));
        let wrong = "UPDATE series_prefs SET reader_mode = 'scroll'";
        let refused = db.execute(Priority::User, sqlx::query(wrong)).await;
        assert!(refused.is_err());
    }

    /// How a series is read is still there after 0042, and only a speed that makes sense is kept.
    #[tokio::test]
    async fn the_second_reader_migration_keeps_what_was_picked() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("enten.db");
        let mut conn = SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true)
            .foreign_keys(true)
            .collation("ENTEN_PATH", path::cmp)
            .connect()
            .await
            .unwrap();
        let mut before = sqlx::migrate!("./migrations");
        before.migrations.to_mut().retain(|one| one.version < 42);
        before.run(&mut conn).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'manga', 'A', 0, 0); \
             INSERT INTO series_prefs (series_id, reader_mode, updated_at) VALUES (1, 'webtoon', 7);",
        )
        .execute(&mut conn)
        .await
        .unwrap();
        conn.close().await.unwrap();

        let db = open(&path).await.unwrap();
        type Row = (String, Option<String>, Option<i64>, Option<i64>);
        let kept: Row = sqlx::query_as(
            "SELECT reader_mode, reader_group, reader_scroll_speed, reader_turn_seconds FROM series_prefs",
        )
        .fetch_one(&db.reader)
        .await
        .unwrap();
        assert_eq!(kept, ("webtoon".into(), None, None, None));
        for wrong in [
            "UPDATE series_prefs SET reader_scroll_speed = 0",
            "UPDATE series_prefs SET reader_turn_seconds = 121",
        ] {
            let refused = db.execute(Priority::User, sqlx::query(wrong)).await;
            assert!(refused.is_err(), "{wrong}");
        }
    }

    /// What was read is still there after 0043, and a place goes with its file, a bookmark with its volume.
    #[tokio::test]
    async fn the_novels_migration_keeps_what_was_read() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("enten.db");
        let mut conn = SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true)
            .foreign_keys(true)
            .collation("ENTEN_PATH", path::cmp)
            .connect()
            .await
            .unwrap();
        let mut before = sqlx::migrate!("./migrations");
        before.migrations.to_mut().retain(|one| one.version < 43);
        before.run(&mut conn).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'manga', 'A', 0, 0); \
             INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'volume', 1); \
             INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES (1, 'a.epub', 1, 1, 1, 1, 1); \
             INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (1, 0.5, 0, 7);",
        )
        .execute(&mut conn)
        .await
        .unwrap();
        conn.close().await.unwrap();

        let db = open(&path).await.unwrap();
        let count = async |sql: &'static str| -> i64 {
            sqlx::query_scalar(sql).fetch_one(&db.reader).await.unwrap()
        };
        assert_eq!(
            count("SELECT COUNT(*) FROM progress WHERE fraction = 0.5").await,
            1
        );
        let run = async |sql: &'static str| db.execute(Priority::User, sqlx::query(sql)).await;
        run("INSERT INTO novel_places VALUES (1, 2, 3, 8)")
            .await
            .unwrap();
        run("INSERT INTO novel_marks (unit_id, file_id, part, block, fraction, words, at) VALUES (1, 1, 2, 3, 0.5, 'x', 8)").await.unwrap();
        assert!(run("UPDATE novel_marks SET fraction = 2").await.is_err());
        run("DELETE FROM files").await.unwrap();
        assert_eq!(count("SELECT COUNT(*) FROM novel_places").await, 0);
        assert_eq!(
            count("SELECT COUNT(*) FROM novel_marks WHERE file_id IS NULL").await,
            1
        );
        run("DELETE FROM progress").await.unwrap();
        run("DELETE FROM units").await.unwrap();
        assert_eq!(count("SELECT COUNT(*) FROM novel_marks").await, 0);
    }

    /// The players picked per series are still there after 0023, and Enten can be one.
    #[tokio::test]
    async fn the_player_migration_keeps_what_was_picked() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("enten.db");
        let mut conn = SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true)
            .foreign_keys(true)
            .collation("ENTEN_PATH", path::cmp)
            .connect()
            .await
            .unwrap();
        let mut before = sqlx::migrate!("./migrations");
        before.migrations.to_mut().retain(|one| one.version < 23);
        before.run(&mut conn).await.unwrap();
        sqlx::raw_sql(
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'A', 0, 0), (2, 'anime', 'B', 0, 0); \
             INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1); \
             INSERT INTO series_prefs (series_id, player_kind, updated_at) VALUES (1, 'vlc', 7), (2, NULL, 8);",
        )
        .execute(&mut conn)
        .await
        .unwrap();
        conn.close().await.unwrap();

        let db = open(&path).await.unwrap();
        type Row = (i64, Option<String>, Option<String>, Option<String>, i64);
        let kept: Vec<Row> = sqlx::query_as(
            "SELECT series_id, player_kind, audio_track, sub_track, updated_at FROM series_prefs ORDER BY series_id",
        )
        .fetch_all(&db.reader)
        .await
        .unwrap();
        assert_eq!(
            kept,
            [
                (1, Some("vlc".into()), None, None, 7),
                (2, None, None, None, 8)
            ]
        );
        let write = |sql| db.execute(Priority::User, sqlx::query(sql));
        assert!(
            write("UPDATE series_prefs SET player_kind = 'enten' WHERE series_id = 2")
                .await
                .is_ok()
        );
        assert!(
            write("UPDATE series_prefs SET player_kind = 'other' WHERE series_id = 2")
                .await
                .is_err()
        );
        assert!(
            write("UPDATE series_prefs SET sub_track = 'no json' WHERE series_id = 2")
                .await
                .is_err()
        );
        let marked = "INSERT INTO skip_markers (unit_id, type, start_s, end_s, origin, fetched_at) VALUES (1, 'op', 5, 95, 'user', 0)";
        assert!(write(marked).await.is_ok());
        // A series that goes takes its picks and marks along.
        assert!(write("DELETE FROM series WHERE id = 1").await.is_ok());
        let left: i64 = sqlx::query_scalar(
            "SELECT (SELECT COUNT(*) FROM skip_markers) * 10 + (SELECT COUNT(*) FROM series_prefs)",
        )
        .fetch_one(&db.reader)
        .await
        .unwrap();
        assert_eq!(left, 1);
        let broken = sqlx::query("PRAGMA foreign_key_check").fetch_all(&db.reader);
        assert!(broken.await.unwrap().is_empty());
    }

    /// 0024: how a series is watched starts as usual, and nothing out of reach gets in.
    #[tokio::test]
    async fn the_way_a_series_is_watched_starts_as_usual() {
        let dir = tempfile::tempdir().unwrap();
        let db = open(&dir.path().join("enten.db")).await.unwrap();
        let write = |sql| db.execute(Priority::User, sqlx::query(sql));
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'A', 0, 0)",
            "INSERT INTO series_prefs (series_id, updated_at) VALUES (1, 0)",
            "INSERT INTO opened_videos (path_key, opened_at) VALUES ('a', 0)",
        ] {
            write(sql).await.unwrap();
        }
        type Row = (Option<f64>, Option<i64>, Option<i64>);
        for sql in [
            "SELECT speed, audio_delay_ms, sub_delay_ms FROM series_prefs",
            "SELECT speed, audio_delay_ms, sub_delay_ms FROM opened_videos",
        ] {
            let row: Row = sqlx::query_as(sql).fetch_one(&db.reader).await.unwrap();
            assert_eq!(row, (None, None, None));
        }
        assert!(write("UPDATE series_prefs SET speed = 1.25").await.is_ok());
        assert!(write("UPDATE series_prefs SET speed = 40").await.is_err());
        assert!(write("UPDATE opened_videos SET speed = 0").await.is_err());
    }

    #[tokio::test]
    async fn a_write_is_heard_of_before_it_answers() {
        let dir = tempfile::tempdir().unwrap();
        let db = open(&dir.path().join("enten.db")).await.unwrap();
        let other = open(&dir.path().join("other.db")).await.unwrap();
        let mut written = db.written();
        repos(&db).await;
        assert!(!written.has_changed().unwrap());
        db.execute(Priority::User, sqlx::query(INSERT))
            .await
            .unwrap();
        assert!(written.has_changed().unwrap());
        written.borrow_and_update();
        assert!(!written.has_changed().unwrap());
        assert!(written.same_channel(&db.clone().written()));
        assert!(!written.same_channel(&other.written()));
    }

    #[tokio::test]
    async fn a_failed_or_panicking_write_leaves_nothing_behind() {
        let dir = tempfile::tempdir().unwrap();
        let db = open(&dir.path().join("enten.db")).await.unwrap();

        let failed = db
            .write(Priority::User, |conn| {
                Box::pin(async move {
                    sqlx::query(INSERT).execute(&mut *conn).await?;
                    sqlx::query("not sql").execute(&mut *conn).await?;
                    Ok(())
                })
            })
            .await;
        assert!(failed.is_err());
        assert_eq!(repos(&db).await, 0);

        let panicked: Result<(), _> = db
            .write(Priority::User, |conn| {
                Box::pin(async move {
                    sqlx::query(INSERT).execute(&mut *conn).await?;
                    panic!("in a write job");
                })
            })
            .await;
        assert!(panicked.is_err());
        assert_eq!(repos(&db).await, 0);

        db.write(Priority::User, |conn| {
            Box::pin(async move {
                sqlx::query(INSERT).execute(&mut *conn).await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        assert_eq!(repos(&db).await, 1);
    }
}
