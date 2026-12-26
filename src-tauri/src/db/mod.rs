mod path;

pub(crate) use path::{cmp as path_cmp, storage_key as path_key};

use std::future::Future;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::Path;
use std::pin::Pin;
use std::sync::{Arc, Mutex as StdMutex};
use std::task::Poll;
use std::time::Duration;

use sqlx::query::Query;
use sqlx::sqlite::{
    SqliteArguments, SqliteConnectOptions, SqliteConnection, SqliteJournalMode, SqlitePoolOptions,
    SqliteQueryResult, SqliteRow, SqliteSynchronous,
};
use sqlx::{ConnectOptions, Connection, Row, Sqlite, SqlitePool};
use tokio::sync::{mpsc, oneshot};
use tokio::task::Id;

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
}

impl Db {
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
        let job: Job = Box::new(move |conn| {
            Box::pin(async move {
                let _ = reply.send(work(conn).await);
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
