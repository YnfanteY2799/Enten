//! What the user changes about a series: its status and score, whether it is a favorite, and taking it out of the library.

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};

use sqlx::SqliteConnection;

use super::filing::count_files;
use super::items::ListStatus;
use super::layout::is_page;
use super::remove_empty_parents;
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids, path_key};
use crate::error::IpcError;
use crate::settings::Mode;

/// What `library_set` changes. What is `None` stays as it is; `score: Some(None)` takes the score away.
#[derive(Debug, Clone, Copy, Default)]
pub struct Change {
    pub status: Option<ListStatus>,
    pub score: Option<Option<f64>>,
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
    let Change { status, score } = change;
    if score
        .flatten()
        .is_some_and(|score| !(0.0..=10.0).contains(&score))
    {
        return Err(IpcError::new("invalid_args", "a score goes from 0 to 10"));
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
            }
            if let Some(score) = score {
                sqlx::query("UPDATE library_items SET score = ?2 WHERE series_id = ?1")
                    .bind(series_id)
                    .bind(score)
                    .execute(&mut *conn)
                    .await?;
            }
            count_files(conn, series_id).await
        })
    })
    .await?;
    Ok(())
}

/// A planned series goes to the end of the plan, unless it has a place from before.
async fn plan_last(conn: &mut SqliteConnection, series_id: i64) -> Result<(), sqlx::Error> {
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
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// The files of a series, as they go to the bin.
#[derive(Debug, Default)]
pub(super) struct Files {
    rows: Vec<(i64, PathBuf)>,
    /// `torrent_files` that cannot be shared once these are gone.
    pub shared: Vec<i64>,
}

pub(super) async fn files_of(db: &Db, series_id: i64) -> Result<Files, IpcError> {
    let rows: Vec<(i64, String, Option<i64>)> =
        sqlx::query_as("SELECT id, path, torrent_file_id FROM files WHERE series_id = ?1")
            .bind(series_id)
            .fetch_all(&db.reader)
            .await?;
    Ok(Files {
        shared: rows.iter().filter_map(|row| row.2).collect(),
        rows: rows
            .into_iter()
            .map(|(id, path, _)| (id, PathBuf::from(path)))
            .collect(),
    })
}

/// Sends the files of a series to the bin and forgets the ones that went. `bin` takes paths and says why it could not.
///
/// Nothing is ever deleted for good: a drive without a bin is an error, and its files stay.
pub(super) async fn bin_files(
    db: &Db,
    roots: [PathBuf; 2],
    series_id: i64,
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
            count_files(conn, series_id).await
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
fn whole_folders(paths: Vec<PathBuf>) -> Vec<PathBuf> {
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
                entry.is_ok_and(|entry| ours.contains(&path_key(&entry.path().to_string_lossy())))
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
        Box::pin(async move {
            sqlx::query(
                "UPDATE library_items SET deleted_at = ?2, updated_at = ?2 WHERE series_id = ?1 AND deleted_at IS NULL",
            )
            .bind(series_id)
            .bind(now_ms())
            .execute(&mut *conn)
            .await?;
            sqlx::query("DELETE FROM plan_order WHERE series_id = ?1")
                .bind(series_id)
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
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
        bin_files(&db, roots.clone(), 3, files, move |paths| {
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
        let failed = bin_files(&db, roots, 3, files, |paths| {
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
        let failed = bin_files(&db, roots, 3, files, delete).await.unwrap_err();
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
