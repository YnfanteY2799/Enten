//! Finds the opening and the ending of the episode that plays, when neither its file nor the user says where they are (F42).
//!
//! AniSkip goes first when it is allowed. Else its sound is laid over that of the episodes beside it (`heard`), which needs
//! no connection, and the user is asked once whether the part is the opening.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use reqwest::Client;
use sqlx::Row;
use sqlx::sqlite::SqliteRow;

use super::heard::{self, Pair, Prints, Span};
use super::marks::MarkType;
use super::{Session, Watching, aniskip, probe};
use crate::db::{Db, Priority};
use crate::error::IpcError;

/// So many other episodes are compared. The opening changes in the middle of a season, and the first and the last episode
/// often have none.
const OTHERS: i64 = 4;

/// One search, for the video that plays.
pub(super) struct Search {
    pub db: Db,
    pub watching: Watching,
    pub session: Arc<Session>,
    pub episode: Episode,
    pub library: PathBuf,
    /// `None`: AniSkip is not asked.
    pub client: Option<Client>,
    /// Compares the sound.
    pub hears: bool,
}

/// A file with one episode in it.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Episode {
    file_id: i64,
    unit_id: i64,
    path: PathBuf,
    size: i64,
    mtime: i64,
}

fn episode(row: &SqliteRow) -> Result<Episode, sqlx::Error> {
    Ok(Episode {
        file_id: row.try_get("id")?,
        unit_id: row.try_get("unit_id")?,
        path: PathBuf::from(row.try_get::<String, _>("path")?),
        size: row.try_get("size_bytes")?,
        mtime: row.try_get("mtime")?,
    })
}

/// The file, when it holds one episode of a series.
pub(super) async fn of_file(db: &Db, file_id: i64) -> Result<Option<Episode>, IpcError> {
    let row = sqlx::query(
        "SELECT f.id, f.unit_id, f.path, f.size_bytes, f.mtime FROM files f JOIN units u ON u.id = f.unit_id \
         WHERE f.id = ?1 AND u.kind = 'episode' AND f.unit_to IS NULL AND f.missing_at IS NULL",
    )
    .bind(file_id)
    .fetch_optional(&db.reader)
    .await?;
    Ok(row.as_ref().map(episode).transpose()?)
}

/// The episodes beside it that are here, the closest first.
async fn beside(db: &Db, one: &Episode) -> Result<Vec<Episode>, IpcError> {
    let rows = sqlx::query(
        "SELECT MIN(f.id) AS id, f.unit_id, f.path, f.size_bytes, f.mtime FROM files f JOIN units u ON u.id = f.unit_id \
         JOIN units here ON here.id = ?1 \
         WHERE u.series_id = here.series_id AND u.kind = here.kind AND u.id <> here.id \
           AND f.unit_to IS NULL AND f.missing_at IS NULL AND f.superseded_by IS NULL \
         GROUP BY u.id ORDER BY ABS(u.number - here.number), u.number DESC LIMIT ?2",
    )
    .bind(one.unit_id)
    .bind(OTHERS)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows.iter().map(episode).collect::<Result<_, _>>()?)
}

fn numbers(bytes: &[u8]) -> Vec<u32> {
    let whole = bytes.as_chunks().0;
    whole.iter().map(|four| u32::from_le_bytes(*four)).collect()
}

fn bytes(numbers: &[u32]) -> Vec<u8> {
    numbers.iter().flat_map(|one| one.to_le_bytes()).collect()
}

/// What was read of it before, while the file is still the same.
async fn kept(db: &Db, one: &Episode) -> Result<Option<Prints>, IpcError> {
    let row = sqlx::query(
        "SELECT head, tail, tail_from_s FROM sound_prints WHERE file_id = ?1 AND size_bytes = ?2 AND mtime = ?3",
    )
    .bind(one.file_id)
    .bind(one.size)
    .bind(one.mtime)
    .fetch_optional(&db.reader)
    .await?;
    let Some(row) = row else { return Ok(None) };
    Ok(Some(Prints {
        head: numbers(&row.try_get::<Vec<u8>, _>("head")?),
        tail: numbers(&row.try_get::<Vec<u8>, _>("tail")?),
        tail_from_s: row.try_get("tail_from_s")?,
    }))
}

/// Keeps what was read. What another file of this episode had is not true any more.
async fn keep(db: &Db, one: &Episode, prints: &Prints) -> Result<(), IpcError> {
    let one = one.clone();
    let (head, tail, from) = (bytes(&prints.head), bytes(&prints.tail), prints.tail_from_s);
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM skip_markers WHERE unit_id = ?1 AND origin = 'detected'")
                .bind(one.unit_id)
                .execute(&mut *conn)
                .await?;
            // The file can be gone by now.
            sqlx::query(
                "INSERT INTO sound_prints (file_id, size_bytes, mtime, head, tail, tail_from_s) \
                 SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE EXISTS (SELECT 1 FROM files WHERE id = ?1) \
                 ON CONFLICT (file_id) DO UPDATE SET size_bytes = excluded.size_bytes, mtime = excluded.mtime, \
                   head = excluded.head, tail = excluded.tail, tail_from_s = excluded.tail_from_s",
            )
            .bind(one.file_id)
            .bind(one.size)
            .bind(one.mtime)
            .bind(head)
            .bind(tail)
            .bind(from)
            .execute(conn)
            .await?;
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// Both ends of an episode, read now or before. `None`: there is nothing to compare.
async fn prints(db: &Db, library: &Path, one: &Episode) -> Result<Option<Prints>, IpcError> {
    if let Some(prints) = kept(db, one).await? {
        return Ok(Some(prints));
    }
    let Some(duration_s) = probe::Prober::new(library)?.length(&one.path).await else {
        return Ok(None);
    };
    let scratch = std::env::temp_dir().join(format!("enten-{}.pcm", uuid::Uuid::new_v4()));
    let prints = heard::read(library, &one.path, duration_s, &scratch).await?;
    if let Some(prints) = &prints {
        keep(db, one, prints).await?;
    }
    Ok(prints)
}

/// Writes down where a part is. What is there already for the other episode stays.
async fn found(db: &Db, kind: MarkType, places: [(i64, Span); 2]) -> Result<(), IpcError> {
    let now = crate::clock::now_ms();
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            for (unit_id, Span { start_s, end_s }) in places {
                sqlx::query(
                    "INSERT INTO skip_markers (unit_id, type, start_s, end_s, origin, fetched_at) SELECT ?1, ?2, ?3, ?4, 'detected', ?5 \
                     WHERE EXISTS (SELECT 1 FROM units WHERE id = ?1) \
                       AND NOT EXISTS (SELECT 1 FROM skip_markers WHERE unit_id = ?1 AND type = ?2 AND origin = 'detected')",
                )
                .bind(unit_id)
                .bind(kind.as_str())
                .bind(start_s)
                .bind(end_s)
                .bind(now)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// What was found in a file that is another one now is not true any more. `true`: there was something.
async fn forget_old(db: &Db, one: &Episode) -> Result<bool, IpcError> {
    let gone = db
        .execute(
            Priority::Background,
            sqlx::query(
                "DELETE FROM skip_markers WHERE unit_id = ?1 AND origin = 'detected' AND NOT EXISTS \
                 (SELECT 1 FROM sound_prints WHERE file_id = ?2 AND size_bytes = ?3 AND mtime = ?4)",
            )
            .bind(one.unit_id)
            .bind(one.file_id)
            .bind(one.size)
            .bind(one.mtime),
        )
        .await?;
    Ok(gone.rows_affected() > 0)
}

impl Search {
    /// Nobody waits for it once something else plays.
    fn goes_on(&self) -> bool {
        let now = self.watching.current();
        now.is_some_and(|now| Arc::ptr_eq(&now, &self.session))
    }

    pub async fn run(&self) -> Result<(), IpcError> {
        if !self.goes_on() {
            return Ok(());
        }
        let (db, one) = (&self.db, &self.episode);
        if forget_old(db, one).await? {
            self.session.marks_changed().await;
        }
        if let Some(client) = &self.client
            && !self.session.missing().is_empty()
        {
            let duration_s = self.session.mpv.number("duration").unwrap_or(0.0);
            match aniskip::look(db, client, one.unit_id, duration_s).await {
                Ok(true) => self.session.marks_changed().await,
                Ok(false) => {}
                Err(e) => tracing::warn!(error = %e.message, "AniSkip did not answer"),
            }
        }
        if self.hears {
            self.hear().await?;
        }
        Ok(())
    }

    /// Compares it with the episodes beside it, until nothing is missing.
    async fn hear(&self) -> Result<(), IpcError> {
        let (db, one) = (&self.db, &self.episode);
        if self.session.missing().is_empty() {
            return Ok(());
        }
        let others = beside(db, one).await?;
        if others.is_empty() {
            return Ok(());
        }
        let Some(own) = prints(db, &self.library, one).await? else {
            return Ok(());
        };
        for other in others {
            let missing = self.session.missing();
            if missing.is_empty() || !self.goes_on() {
                return Ok(());
            }
            let theirs = match prints(db, &self.library, &other).await {
                Ok(Some(theirs)) => theirs,
                Ok(None) => continue,
                Err(e) => {
                    tracing::warn!(error = %e.message, "the sound of an episode was not read");
                    continue;
                }
            };
            for (kind, (here, there)) in compare(own.clone(), theirs, missing).await? {
                found(db, kind, [(one.unit_id, here), (other.unit_id, there)]).await?;
                self.session.marks_changed().await;
            }
        }
        Ok(())
    }
}

async fn compare(
    one: Prints,
    other: Prints,
    kinds: Vec<MarkType>,
) -> Result<Vec<(MarkType, Pair)>, IpcError> {
    tokio::task::spawn_blocking(move || {
        let look = |kind| match kind {
            MarkType::Op => heard::opening(&one, &other),
            MarkType::Ed => heard::ending(&one, &other),
            MarkType::Recap => None,
        };
        let found = kinds
            .into_iter()
            .filter_map(|kind| Some((kind, look(kind)?)));
        found.collect()
    })
    .await
    .map_err(|e| IpcError::new("internal", e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::player::watch::marks::{self, Origin};

    /// A series with six episodes, and files for them that are not on the disk.
    async fn library() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, anilist_id, title_romaji, status, created_at, updated_at) VALUES \
             (1, 'anime', 1, 'A', 'FINISHED', 0, 0), (2, 'anime', 2, 'B', 'FINISHED', 0, 0)",
            crate::trackers::ids::FROM_COLUMNS,
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2), (3, 1, 'episode', 3), \
             (4, 1, 'episode', 4), (5, 1, 'episode', 5), (6, 1, 'episode', 6), (7, 1, 'special', 3), (8, 2, 'episode', 3)",
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) \
             SELECT id, 'C:/a/' || id || '.mkv', 10, 20, series_id, id, 0 FROM units",
            // Two versions of the second, and the fifth is not here.
            "INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES (20, 'C:/a/2b.mkv', 10, 20, 1, 2, 0)",
            "UPDATE files SET superseded_by = 20 WHERE id = 2",
            "UPDATE files SET missing_at = 1 WHERE id = 5",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        (dir, db)
    }

    async fn at(db: &Db, file_id: i64) -> Episode {
        of_file(db, file_id).await.unwrap().unwrap()
    }

    fn span(start_s: f64, end_s: f64) -> Span {
        Span { start_s, end_s }
    }

    async fn shown(db: &Db, unit: i64) -> Vec<(MarkType, f64, Origin, bool)> {
        let marks = marks::known_of(db, unit).await.unwrap();
        marks
            .iter()
            .map(|one| (one.kind, one.start_s, one.origin, one.confirmed))
            .collect()
    }

    #[tokio::test]
    async fn it_is_compared_with_the_episodes_beside_it() {
        let (_dir, db) = library().await;
        let others = beside(&db, &at(&db, 3).await).await.unwrap();
        let files: Vec<i64> = others.iter().map(|one| one.file_id).collect();
        assert_eq!(files, [4, 20, 1, 6]);
        // A special has no opening of its own.
        assert_eq!(of_file(&db, 7).await.unwrap(), None);
        assert_eq!(of_file(&db, 5).await.unwrap(), None);
    }

    #[tokio::test]
    async fn one_answer_is_enough_for_the_series() {
        let (_dir, db) = library().await;
        let op = MarkType::Op;
        found(&db, op, [(1, span(10.0, 99.0)), (2, span(60.0, 149.5))])
            .await
            .unwrap();
        assert_eq!(shown(&db, 1).await, [(op, 10.0, Origin::Detected, false)]);
        marks::answer(&db, 1, op, Some(true)).await.unwrap();
        assert_eq!(shown(&db, 2).await, [(op, 60.0, Origin::Detected, true)]);
        // Something much shorter is another question.
        found(&db, op, [(3, span(0.0, 30.0)), (4, span(5.0, 35.0))])
            .await
            .unwrap();
        assert_eq!(shown(&db, 3).await, [(op, 0.0, Origin::Detected, false)]);
        marks::answer(&db, 3, op, Some(false)).await.unwrap();
        assert_eq!(shown(&db, 4).await, []);
        assert_eq!(shown(&db, 2).await.len(), 1);
        marks::answer(&db, 3, op, None).await.unwrap();
        assert_eq!(shown(&db, 4).await, [(op, 5.0, Origin::Detected, false)]);
        let nothing = marks::answer(&db, 6, op, Some(true)).await.unwrap_err();
        assert_eq!(nothing.code, "not_found");
    }

    #[tokio::test]
    async fn the_mark_of_this_episode_goes_before_one_that_was_found_and_that_before_an_earlier_one()
     {
        let (_dir, db) = library().await;
        let op = MarkType::Op;
        marks::set(&db, 1, op, 12.0, 100.0).await.unwrap();
        assert_eq!(shown(&db, 3).await, [(op, 12.0, Origin::User, true)]);
        found(&db, op, [(1, span(10.0, 99.0)), (3, span(60.0, 149.0))])
            .await
            .unwrap();
        assert_eq!(shown(&db, 1).await, [(op, 12.0, Origin::User, true)]);
        assert_eq!(shown(&db, 3).await, [(op, 60.0, Origin::Detected, false)]);
        // It is not one, so the mark from before is as good as it gets.
        marks::answer(&db, 3, op, Some(false)).await.unwrap();
        assert_eq!(shown(&db, 3).await, [(op, 12.0, Origin::User, true)]);
    }

    #[tokio::test]
    async fn what_was_read_counts_while_the_file_is_the_same() {
        let (_dir, db) = library().await;
        let mut one = at(&db, 3).await;
        let prints = Prints {
            head: vec![1, u32::MAX, 0xABCD_1234],
            tail: vec![],
            tail_from_s: 1080.5,
        };
        keep(&db, &one, &prints).await.unwrap();
        found(
            &db,
            MarkType::Ed,
            [(3, span(1300.0, 1390.0)), (4, span(1200.0, 1290.0))],
        )
        .await
        .unwrap();
        assert_eq!(kept(&db, &one).await.unwrap(), Some(prints));
        assert!(!forget_old(&db, &one).await.unwrap());
        one.size += 1;
        assert_eq!(kept(&db, &one).await.unwrap(), None);
        assert!(forget_old(&db, &one).await.unwrap());
        assert_eq!(shown(&db, 3).await, []);
    }
}
