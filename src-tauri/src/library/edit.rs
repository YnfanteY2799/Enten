//! What the user changes about a series: its status and score, whether it is a favorite, and taking it out of the library.

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};

use sqlx::SqliteConnection;

use super::again;
use super::filing::count_files;
use super::info::is_its_folder;
use super::items::ListStatus;
use super::layout::is_page;
use super::remove_empty_parents;
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids, path_key};
use crate::error::IpcError;
use crate::settings::Mode;

/// What `library_set` changes. What is `None` stays as it is; `Some(None)` takes the score, the title, the date or the note away.
#[derive(Debug, Clone, Default)]
pub struct Change {
    pub status: Option<ListStatus>,
    pub score: Option<Option<f64>>,
    /// The user's own title. It is only for showing: folders and matching keep AniList's.
    pub title: Option<Option<String>>,
    pub tags: Option<Vec<String>>,
    pub started_at: Option<Option<i64>>,
    pub completed_at: Option<Option<i64>>,
    /// The day the user wants to be done by.
    pub finish_by: Option<Option<i64>>,
    /// The user's private note. It never leaves this computer.
    pub note: Option<Option<String>>,
    /// How often it was seen again to the end.
    pub repeats: Option<i64>,
}

/// The last moment of the year 9999. A page cannot write a later one.
const LAST_DATE: i64 = 253_402_300_799_999;

const MOST_REPEATS: i64 = 999;
const MAX_TITLE: usize = 200;
const MAX_NOTE: usize = 2000;
pub(super) const MAX_TAGS: usize = 20;
const MAX_TAG: usize = 40;

pub(super) fn wrong(message: &str) -> IpcError {
    IpcError::new("invalid_args", message)
}

fn clean_title(title: &str) -> Result<String, IpcError> {
    let title = title.trim();
    if title.is_empty() || title.chars().count() > MAX_TITLE {
        return Err(wrong("a title has 1 to 200 characters"));
    }
    Ok(title.to_string())
}

/// The note as it is kept: its lines stay, and one of only space is none.
fn clean_note(note: &str) -> Result<Option<String>, IpcError> {
    let note = note.replace("\r\n", "\n");
    let note = note.trim_end();
    if note.chars().count() > MAX_NOTE {
        return Err(wrong("a note has at most 2000 characters"));
    }
    Ok((!note.trim_start().is_empty()).then(|| note.to_string()))
}

/// The tags as they are kept: without space around them, and the same word once whatever its capitals.
pub(super) fn clean_tags(tags: &[String]) -> Result<Vec<String>, IpcError> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for tag in tags {
        let tag = tag.trim();
        if tag.is_empty() || tag.chars().count() > MAX_TAG {
            return Err(wrong("a tag has 1 to 40 characters"));
        }
        if seen.insert(tag.to_lowercase()) {
            out.push(tag.to_string());
        }
    }
    if out.len() > MAX_TAGS {
        return Err(wrong("a series has at most 20 tags"));
    }
    Ok(out)
}

/// The mode of a series, or `not_found`.
pub(super) async fn mode_of(db: &Db, series_id: i64) -> Result<Mode, IpcError> {
    let mode: Option<String> = sqlx::query_scalar("SELECT mode FROM series WHERE id = ?1")
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?;
    mode.map(|mode| Mode::from_label(&mode))
        .ok_or_else(|| IpcError::new("not_found", "that series is not known"))
}

/// Changes a series, and puts it in the library when it is not there. A new one without a status is *Watching*.
pub(super) async fn set(db: &Db, series_id: i64, change: Change) -> Result<(), IpcError> {
    let Change {
        status,
        score,
        title,
        tags,
        started_at,
        completed_at,
        finish_by,
        note,
        repeats,
    } = change;
    if repeats.is_some_and(|repeats| !(0..=MOST_REPEATS).contains(&repeats)) {
        return Err(wrong("seen again 0 to 999 times"));
    }
    if score
        .flatten()
        .is_some_and(|score| !(0.0..=10.0).contains(&score))
    {
        return Err(wrong("a score goes from 0 to 10"));
    }
    if [started_at, completed_at, finish_by]
        .into_iter()
        .flatten()
        .flatten()
        .any(|at| !(0..=LAST_DATE).contains(&at))
    {
        return Err(wrong("a date is from 1970 to 9999"));
    }
    let title = title
        .map(|title| title.as_deref().map(clean_title).transpose())
        .transpose()?;
    let note = note
        .map(|note| note.as_deref().map(clean_note).transpose())
        .transpose()?
        .map(Option::flatten);
    let tags = tags
        .as_deref()
        .map(clean_tags)
        .transpose()?
        .map(|tags| serde_json::json!(tags).to_string());
    if started_at.is_some() || completed_at.is_some() {
        let saved: Option<(Option<i64>, Option<i64>)> = sqlx::query_as(
            "SELECT started_at, completed_at FROM library_items WHERE series_id = ?1 AND deleted_at IS NULL",
        )
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?;
        let (started, completed) = saved.unwrap_or_default();
        let dates = started_at
            .unwrap_or(started)
            .zip(completed_at.unwrap_or(completed));
        if dates.is_some_and(|(started, completed)| completed < started) {
            return Err(wrong("a series is not finished before it is started"));
        }
    }
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let now = now_ms();
            // A trigger revives a removed series, so nothing is read back from the insert.
            sqlx::query(
                "INSERT INTO library_items (series_id, list_status, added_at, updated_at) SELECT ?1, 'current', ?2, ?2 \
                 WHERE NOT EXISTS (SELECT 1 FROM library_items WHERE series_id = ?1 AND deleted_at IS NULL)",
            )
            .bind(series_id)
            .bind(now)
            .execute(&mut *conn)
            .await?;
            if let Some(status) = status {
                put_status(conn, series_id, status, now).await?;
            }
            if let Some(score) = score {
                sqlx::query("UPDATE library_items SET score = ?2 WHERE series_id = ?1")
                    .bind(series_id)
                    .bind(score)
                    .execute(&mut *conn)
                    .await?;
            }
            if let Some(title) = title {
                sqlx::query("UPDATE series SET title_user = ?2, updated_at = ?3 WHERE id = ?1")
                    .bind(series_id)
                    .bind(title)
                    .bind(now)
                    .execute(&mut *conn)
                    .await?;
            }
            if let Some(tags) = tags {
                sqlx::query("UPDATE library_items SET tags = ?2 WHERE series_id = ?1")
                    .bind(series_id)
                    .bind(tags)
                    .execute(&mut *conn)
                    .await?;
            }
            if let Some(note) = note {
                sqlx::query("UPDATE library_items SET note = ?2 WHERE series_id = ?1")
                    .bind(series_id)
                    .bind(note)
                    .execute(&mut *conn)
                    .await?;
            }
            if let Some(repeats) = repeats {
                sqlx::query("UPDATE library_items SET repeat_count = ?2 WHERE series_id = ?1")
                    .bind(series_id)
                    .bind(repeats)
                    .execute(&mut *conn)
                    .await?;
            }
            // After the status, which dates a series by itself.
            sqlx::query(
                "UPDATE library_items SET started_at = CASE WHEN ?2 THEN ?3 ELSE started_at END, \
                   completed_at = CASE WHEN ?4 THEN ?5 ELSE completed_at END, \
                   finish_by = CASE WHEN ?6 THEN ?7 ELSE finish_by END \
                 WHERE series_id = ?1 AND (?2 OR ?4 OR ?6)",
            )
            .bind(series_id)
            .bind(started_at.is_some())
            .bind(started_at.flatten())
            .bind(completed_at.is_some())
            .bind(completed_at.flatten())
            .bind(finish_by.is_some())
            .bind(finish_by.flatten())
            .execute(&mut *conn)
            .await?;
            count_files(conn, series_id).await
        })
    })
    .await?;
    Ok(())
}

/// The status, with the date it was started or finished when it has none. *Watching again* begins from nothing (`again.rs`).
pub(super) async fn put_status(
    conn: &mut SqliteConnection,
    series_id: i64,
    status: ListStatus,
    now: i64,
) -> Result<(), sqlx::Error> {
    let was: Option<String> =
        sqlx::query_scalar("SELECT list_status FROM library_items WHERE series_id = ?1")
            .bind(series_id)
            .fetch_optional(&mut *conn)
            .await?;
    if let Some(was) = was.filter(|was| was != status.as_str()) {
        if status == ListStatus::Repeating {
            again::start(conn, series_id, &was, now).await?;
        } else {
            again::leave(conn, series_id, status, now).await?;
        }
    }
    sqlx::query(
        "UPDATE library_items SET list_status = ?2, \
           started_at = CASE WHEN ?2 IN ('current','repeating') THEN COALESCE(started_at, ?3) ELSE started_at END, \
           completed_at = CASE WHEN ?2 = 'completed' THEN COALESCE(completed_at, ?3) ELSE completed_at END \
         WHERE series_id = ?1",
    )
    .bind(series_id)
    .bind(status.as_str())
    .bind(now)
    .execute(&mut *conn)
    .await?;
    if status == ListStatus::Planning {
        plan_last(conn, series_id).await?;
    }
    Ok(())
}

/// A planned series goes to the end of the plan, unless it has a place from before.
pub(super) async fn plan_last(
    conn: &mut SqliteConnection,
    series_id: i64,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO plan_order (series_id, position) SELECT ?1, COALESCE(( \
           SELECT MAX(p.position) + 1 FROM plan_order p JOIN series s ON s.id = p.series_id \
           WHERE s.mode = (SELECT mode FROM series WHERE id = ?1)), 0) \
         WHERE true ON CONFLICT (series_id) DO NOTHING",
    )
    .bind(series_id)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// The heart. A new favorite goes last.
pub(super) async fn set_favorite(
    db: &Db,
    mode: Mode,
    series_id: i64,
    on: bool,
) -> Result<(), IpcError> {
    if mode_of(db, series_id).await? != mode {
        return Err(IpcError::new(
            "not_found",
            "that series is in the other mode",
        ));
    }
    db.write(Priority::User, move |conn| {
        Box::pin(put_favorite(conn, mode, series_id, on))
    })
    .await?;
    Ok(())
}

pub(super) async fn put_favorite(
    conn: &mut SqliteConnection,
    mode: Mode,
    series_id: i64,
    on: bool,
) -> Result<(), sqlx::Error> {
    let query = if on {
        sqlx::query(
            "INSERT INTO favorites (mode, kind, ref, position, created_at) \
             SELECT ?1, 'series', ?2, COALESCE((SELECT MAX(position) + 1 FROM favorites WHERE mode = ?1 AND kind = 'series'), 0), ?3 \
             WHERE true ON CONFLICT (mode, kind, ref) DO NOTHING",
        )
        .bind(mode.as_str())
        .bind(series_id)
        .bind(now_ms())
    } else {
        sqlx::query("DELETE FROM favorites WHERE mode = ?1 AND kind = 'series' AND ref = ?2")
            .bind(mode.as_str())
            .bind(series_id)
    };
    query.execute(&mut *conn).await?;
    Ok(())
}

/// Files, as they go to the bin.
#[derive(Debug, Default)]
pub(super) struct Files {
    rows: Vec<(i64, PathBuf)>,
}

impl Files {
    pub fn new(rows: Vec<(i64, PathBuf)>) -> Self {
        Self { rows }
    }

    pub fn ids(&self) -> Vec<i64> {
        self.rows.iter().map(|row| row.0).collect()
    }
}

pub(super) async fn files_of(db: &Db, series_id: i64) -> Result<Files, IpcError> {
    let rows: Vec<(i64, String)> =
        sqlx::query_as("SELECT id, path FROM files WHERE series_id = ?1")
            .bind(series_id)
            .fetch_all(&db.reader)
            .await?;
    Ok(Files {
        rows: rows
            .into_iter()
            .map(|(id, path)| (id, PathBuf::from(path)))
            .collect(),
    })
}

/// Sends files of these series to the bin and forgets the ones that went. `bin` takes paths and says why it could not.
///
/// Nothing is ever deleted for good: a drive without a bin is an error, and its files stay.
pub(super) async fn bin_files(
    db: &Db,
    roots: Vec<PathBuf>,
    series_ids: Vec<i64>,
    files: Files,
    bin: impl FnOnce(&[PathBuf]) -> Result<(), String> + Send + 'static,
) -> Result<(), IpcError> {
    let work = move || {
        // A drive that is not there has not lost its files.
        if files.rows.iter().any(|(_, path)| {
            roots
                .iter()
                .any(|root| path.starts_with(root) && !root.is_dir())
        }) {
            return Err(IpcError::new(
                "folder_offline",
                "the library folder cannot be reached",
            ));
        }
        let there: Vec<PathBuf> = files
            .rows
            .iter()
            .map(|(_, path)| path.clone())
            .filter(|path| path.exists())
            .collect();
        let refused = if there.is_empty() {
            None
        } else {
            bin(&whole_folders(there)).err()
        };
        let (left, gone): (Vec<_>, Vec<_>) =
            files.rows.into_iter().partition(|(_, path)| path.exists());
        for (_, path) in &gone {
            remove_empty_parents(path, &roots);
        }
        let gone: Vec<i64> = gone.into_iter().map(|(id, _)| id).collect();
        Ok((gone, left.len(), refused))
    };
    let (gone, left, refused) = tokio::task::spawn_blocking(work)
        .await
        .map_err(|e| IpcError::new("internal", e.to_string()))??;
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM files WHERE id IN (SELECT value FROM json_each(?1))")
                .bind(json_ids(&gone))
                .execute(&mut *conn)
                .await?;
            for id in series_ids {
                count_files(conn, id).await?;
            }
            Ok(())
        })
    })
    .await?;
    if left > 0 {
        let why = refused.unwrap_or_default();
        tracing::warn!(left, error = %why, "files could not go to the bin");
        return Err(IpcError::new("trash_failed", why));
    }
    Ok(())
}

/// A chapter of images goes as one folder, when nothing else is in it.
pub(super) fn whole_folders(paths: Vec<PathBuf>) -> Vec<PathBuf> {
    let ours: HashSet<String> = paths
        .iter()
        .map(|path| path_key(&path.to_string_lossy()))
        .collect();
    let mut whole: BTreeMap<PathBuf, bool> = BTreeMap::new();
    let mut out = Vec::new();
    for path in paths {
        let folder = path
            .parent()
            .filter(|_| is_page(&path.to_string_lossy()))
            .map(Path::to_path_buf);
        let Some(folder) = folder else {
            out.push(path);
            continue;
        };
        if let Some(&all) = whole.get(&folder) {
            if !all {
                out.push(path);
            }
            continue;
        }
        let all = std::fs::read_dir(&folder).is_ok_and(|mut entries| {
            entries.all(|entry| {
                entry.is_ok_and(|entry| {
                    is_its_folder(&entry.file_name())
                        || ours.contains(&path_key(&entry.path().to_string_lossy()))
                })
            })
        });
        out.push(if all { folder.clone() } else { path });
        whole.insert(folder, all);
    }
    out
}

/// Takes a series out of the library. Progress, history and the heart stay, and scans leave it out from now on.
pub(super) async fn remove(db: &Db, series_id: i64) -> Result<(), IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(take_out(conn, series_id, now_ms()))
    })
    .await?;
    Ok(())
}

pub(super) async fn take_out(
    conn: &mut SqliteConnection,
    series_id: i64,
    now: i64,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE library_items SET deleted_at = ?2, updated_at = ?2 WHERE series_id = ?1 AND deleted_at IS NULL",
    )
    .bind(series_id)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    sqlx::query("DELETE FROM plan_order WHERE series_id = ?1")
        .bind(series_id)
        .execute(&mut *conn)
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::items::{list, one};
    use super::*;
    use crate::db;

    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        run(
            &db,
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES \
             (1, 'anime', 'One', 0, 0), (2, 'anime', 'Two', 0, 0), (3, 'manga', 'Three', 0, 0)",
        )
        .await;
        (dir, db)
    }

    async fn run(db: &Db, sql: &'static str) {
        db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
    }

    fn status(status: ListStatus) -> Change {
        Change {
            status: Some(status),
            ..Change::default()
        }
    }

    #[tokio::test]
    async fn a_status_or_a_score_changes_alone_and_adds_the_series() {
        let (_dir, db) = open().await;
        set(&db, 1, status(ListStatus::Planning)).await.unwrap();
        set(&db, 2, status(ListStatus::Planning)).await.unwrap();
        let score = |score| Change {
            score: Some(score),
            ..Change::default()
        };
        set(&db, 1, score(Some(8.5))).await.unwrap();
        let first = one(&db, 1).await.unwrap().unwrap();
        assert_eq!(
            (first.status.as_str(), first.score),
            ("planning", Some(8.5))
        );
        let second = one(&db, 2).await.unwrap().unwrap();
        assert_eq!(
            (first.plan.unwrap().position, second.plan.unwrap().position),
            (0, 1)
        );

        set(&db, 1, score(None)).await.unwrap();
        set(&db, 1, status(ListStatus::Current)).await.unwrap();
        let first = one(&db, 1).await.unwrap().unwrap();
        assert_eq!((first.status.as_str(), first.score), ("current", None));
        assert!(first.plan.is_none(), "only a planned series has a place");
        assert_eq!(
            set(&db, 1, score(Some(11.0))).await.unwrap_err().code,
            "invalid_args"
        );
    }

    #[tokio::test]
    async fn the_day_to_be_done_by_changes_alone() {
        let (_dir, db) = open().await;
        let by = |at| Change {
            finish_by: Some(at),
            ..Change::default()
        };
        set(&db, 1, by(Some(500))).await.unwrap();
        set(&db, 1, status(ListStatus::Paused)).await.unwrap();
        let item = one(&db, 1).await.unwrap().unwrap();
        assert_eq!((item.finish_by, item.completed_at), (Some(500), None));
        for wrong in [-1, LAST_DATE + 1, i64::MAX] {
            assert_eq!(
                set(&db, 1, by(Some(wrong))).await.unwrap_err().code,
                "invalid_args"
            );
        }
        assert_eq!(one(&db, 1).await.unwrap().unwrap().finish_by, Some(500));
        set(&db, 1, by(None)).await.unwrap();
        assert_eq!(one(&db, 1).await.unwrap().unwrap().finish_by, None);
    }

    #[tokio::test]
    async fn a_note_keeps_its_lines_and_comes_back_with_the_series() {
        let (_dir, db) = open().await;
        let note = |text: Option<&str>| Change {
            note: Some(text.map(str::to_string)),
            ..Change::default()
        };
        let saved = async || one(&db, 1).await.unwrap().unwrap().note;
        set(&db, 1, note(Some("stopped at\r\n\r\nthe festival arc \n")))
            .await
            .unwrap();
        assert_eq!(
            saved().await.as_deref(),
            Some("stopped at\n\nthe festival arc")
        );
        set(&db, 1, status(ListStatus::Paused)).await.unwrap();
        assert!(saved().await.is_some(), "another change leaves it");

        let most = "字".repeat(MAX_NOTE);
        set(&db, 1, note(Some(&most))).await.unwrap();
        let error = set(&db, 1, note(Some(&format!("{most}!"))))
            .await
            .unwrap_err();
        assert_eq!(error.code, "invalid_args");
        assert_eq!(saved().await, Some(most.clone()));

        db.execute(
            Priority::User,
            sqlx::query("UPDATE library_items SET deleted_at = 1 WHERE series_id = 1"),
        )
        .await
        .unwrap();
        set(&db, 1, Change::default()).await.unwrap();
        assert_eq!(saved().await, Some(most), "it was only out of the library");

        set(&db, 1, note(Some(" \n "))).await.unwrap();
        assert_eq!(saved().await, None);
    }

    #[tokio::test]
    async fn the_users_own_title_tags_and_dates() {
        let (_dir, db) = open().await;
        set(
            &db,
            1,
            Change {
                title: Some(Some("  My One ".into())),
                tags: Some(["Rewatch", " cozy", "rewatch"].map(String::from).to_vec()),
                started_at: Some(Some(10)),
                completed_at: Some(Some(20)),
                ..Change::default()
            },
        )
        .await
        .unwrap();
        let item = one(&db, 1).await.unwrap().unwrap();
        assert_eq!(
            (item.title.as_str(), item.title_romaji.as_str()),
            ("My One", "One")
        );
        assert_eq!(item.title_user.as_deref(), Some("My One"));
        assert_eq!(item.tags, ["Rewatch", "cozy"]);
        assert_eq!((item.started_at, item.completed_at), (Some(10), Some(20)));
        // Folders and matching never see it.
        let name = super::super::series_name(&db, 1).await.unwrap().unwrap();
        assert_eq!(name.title, "One");

        // One thing alone leaves the others.
        let dates = |started_at, completed_at| Change {
            started_at,
            completed_at,
            ..Change::default()
        };
        set(&db, 1, dates(None, Some(None))).await.unwrap();
        let back = Change {
            title: Some(None),
            ..Change::default()
        };
        set(&db, 1, back).await.unwrap();
        let item = one(&db, 1).await.unwrap().unwrap();
        assert_eq!((item.title.as_str(), item.title_user), ("One", None));
        assert_eq!((item.started_at, item.completed_at), (Some(10), None));
        assert_eq!(item.tags.len(), 2);

        let title = |title: String| Change {
            title: Some(Some(title)),
            ..Change::default()
        };
        let tags = |tags: Vec<String>| Change {
            tags: Some(tags),
            ..Change::default()
        };
        for bad in [
            title("  ".into()),
            title("x".repeat(201)),
            tags(vec![String::new()]),
            tags(vec!["x".repeat(41)]),
            tags((0..21).map(|n| n.to_string()).collect()),
            dates(None, Some(Some(9))),
            dates(Some(Some(-1)), None),
        ] {
            let error = set(&db, 1, bad).await.unwrap_err();
            assert_eq!(error.code, "invalid_args");
        }
    }

    #[tokio::test]
    async fn a_removed_series_comes_back_only_when_the_user_says_so() {
        let (_dir, db) = open().await;
        set(&db, 1, status(ListStatus::Completed)).await.unwrap();
        set_favorite(&db, Mode::Anime, 1, true).await.unwrap();
        remove(&db, 1).await.unwrap();
        assert!(list(&db, Mode::Anime, false).await.unwrap().is_empty());
        set(&db, 1, status(ListStatus::Current)).await.unwrap();
        let back = one(&db, 1).await.unwrap().unwrap();
        assert_eq!((back.status.as_str(), back.favorite), ("current", Some(0)));
    }

    #[tokio::test]
    async fn favorites_keep_their_order_and_their_mode() {
        let (_dir, db) = open().await;
        for id in [2, 1, 2] {
            set_favorite(&db, Mode::Anime, id, true).await.unwrap();
        }
        let order = async || -> Vec<i64> {
            sqlx::query_scalar("SELECT ref FROM favorites WHERE mode = 'anime' ORDER BY position")
                .fetch_all(&db.reader)
                .await
                .unwrap()
        };
        assert_eq!(order().await, [2, 1]);
        set_favorite(&db, Mode::Anime, 2, false).await.unwrap();
        assert_eq!(order().await, [1]);
        let other = set_favorite(&db, Mode::Anime, 3, true).await.unwrap_err();
        assert_eq!(other.code, "not_found");
    }

    fn delete(paths: &[PathBuf]) -> Result<(), String> {
        for path in paths {
            let done = if path.is_dir() {
                std::fs::remove_dir_all(path)
            } else {
                std::fs::remove_file(path)
            };
            done.map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    async fn with_files(dir: &Path, db: &Db) -> [PathBuf; 2] {
        let roots = [dir.join("Anime"), dir.join("Manga")];
        let chapter = roots[1].join("Three").join("Chapters").join("c001");
        std::fs::create_dir_all(&chapter).unwrap();
        std::fs::create_dir_all(&roots[0]).unwrap();
        for (id, path) in [
            (1, chapter.join("1.jpg")),
            (2, chapter.join("2.jpg")),
            (3, roots[1].join("Three").join("Three v01.cbz")),
        ] {
            std::fs::write(&path, b"x").unwrap();
            let query = sqlx::query(
                "INSERT INTO files (id, path, size_bytes, mtime, series_id, seen_at) VALUES (?1, ?2, 1, 0, 3, 0)",
            )
            .bind(id)
            .bind(path.to_string_lossy().into_owned());
            db.execute(Priority::User, query).await.unwrap();
        }
        roots
    }

    async fn rows(db: &Db) -> i64 {
        sqlx::query_scalar("SELECT COUNT(*) FROM files")
            .fetch_one(&db.reader)
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn files_go_to_the_bin_with_their_folders() {
        let (dir, db) = open().await;
        let roots = with_files(dir.path(), &db).await;
        let files = files_of(&db, 3).await.unwrap();
        let sent = std::sync::Arc::new(parking_lot::Mutex::new(Vec::new()));
        let seen = sent.clone();
        bin_files(&db, roots.to_vec(), vec![3], files, move |paths| {
            seen.lock().extend(paths.to_vec());
            delete(paths)
        })
        .await
        .unwrap();
        // The two pages went as the folder they were in.
        assert_eq!(sent.lock().len(), 2);
        assert_eq!(rows(&db).await, 0);
        assert!(roots[1].is_dir() && !roots[1].join("Three").exists());
    }

    #[tokio::test]
    async fn a_file_that_cannot_go_keeps_its_row() {
        let (dir, db) = open().await;
        let roots = with_files(dir.path(), &db).await;
        let files = files_of(&db, 3).await.unwrap();
        let failed = bin_files(&db, roots.to_vec(), vec![3], files, |paths| {
            let folder: Vec<PathBuf> = paths.iter().filter(|path| path.is_dir()).cloned().collect();
            delete(&folder)?;
            Err("in use".into())
        })
        .await
        .unwrap_err();
        assert_eq!(failed.code, "trash_failed");
        assert_eq!(rows(&db).await, 1);
    }

    #[tokio::test]
    async fn a_drive_that_is_away_loses_nothing() {
        let (dir, db) = open().await;
        let roots = with_files(dir.path(), &db).await;
        std::fs::rename(&roots[1], dir.path().join("away")).unwrap();
        let files = files_of(&db, 3).await.unwrap();
        let failed = bin_files(&db, roots.to_vec(), vec![3], files, delete)
            .await
            .unwrap_err();
        assert_eq!(failed.code, "folder_offline");
        assert_eq!(rows(&db).await, 3);
    }

    /// The real bin of this computer. Run by hand: it leaves nothing behind.
    #[test]
    #[ignore = "uses the recycle bin of this computer"]
    #[cfg(any(windows, target_os = "linux"))]
    fn the_real_bin_takes_a_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("enten-bin-test.txt");
        std::fs::write(&path, b"x").unwrap();
        trash::delete_all([&path]).unwrap();
        assert!(!path.exists());
        let ours: Vec<_> = trash::os_limited::list()
            .unwrap()
            .into_iter()
            .filter(|item| item.name.to_string_lossy() == "enten-bin-test.txt")
            .collect();
        assert_eq!(ours.len(), 1);
        trash::os_limited::purge_all(&ours).unwrap();
    }
}
