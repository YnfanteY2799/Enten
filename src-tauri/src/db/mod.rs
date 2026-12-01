use std::future::Future;
use std::path::Path;
use std::pin::Pin;
use std::time::Duration;

use sqlx::sqlite::{
    SqliteConnectOptions, SqliteConnection, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous,
};
use sqlx::{ConnectOptions, SqlitePool};
use tokio::sync::{mpsc, oneshot};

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
}

impl Db {
    /// Runs `work` on the writer task and returns its result.
    pub async fn write<T, F>(&self, priority: Priority, work: F) -> Result<T, sqlx::Error>
    where
        T: Send + 'static,
        F: for<'c> FnOnce(&'c mut SqliteConnection) -> BoxFut<'c, Result<T, sqlx::Error>>
            + Send
            + 'static,
    {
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

/// Runs jobs one at a time. `biased` checks the user lane first. It cannot stop a
/// running job, so a user write waits for at most the one background job in progress.
async fn run_writer(
    mut conn: SqliteConnection,
    mut user: mpsc::Receiver<Job>,
    mut background: mpsc::Receiver<Job>,
) {
    loop {
        let job = tokio::select! {
            biased;
            Some(job) = user.recv() => job,
            Some(job) = background.recv() => job,
            else => break,
        };
        job(&mut conn).await;
    }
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
    sqlx::migrate!("./migrations").run(&mut conn).await?;

    let (user, user_rx) = mpsc::channel(QUEUE_DEPTH);
    let (background, background_rx) = mpsc::channel(QUEUE_DEPTH);
    tokio::spawn(run_writer(conn, user_rx, background_rx));

    let reader = SqlitePoolOptions::new()
        .max_connections(4)
        .connect_with(options.read_only(true))
        .await?;

    Ok(Db {
        reader,
        user,
        background,
    })
}
