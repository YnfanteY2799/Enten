//! *Recently removed* (`docs/reference/library.md` §6.16): what the user took out of the library, and the way back. The row of a series stays when it
//! goes (`deleted_at`), with its score, its note, its dates and its categories; its progress and its history are never touched.

use serde::Serialize;

use super::edit::{mode_of, plan_last};
use super::filing::count_files;
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::series::covers::{cover_color_sql, cover_sql};
use crate::settings::Mode;

/// Nobody looks for one that is further back than this.
const MOST: i64 = 200;

/// `RemovedSeries` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct RemovedSeries {
    pub series_id: i64,
    pub title: String,
    pub cover: Option<String>,
    pub cover_color: Option<String>,
    pub year: Option<i64>,
    pub status: String,
    pub score: Option<f64>,
    /// Episodes or chapters that were watched or read.
    pub done: i64,
    pub removed_at: i64,
    /// Its files that are still on this computer.
    pub files: i64,
}

/// A series also goes when its folder leaves the library, or when it is joined to another one. Both have a way back of
/// their own, and both note the same moment.
macro_rules! by_the_user {
    () => {
        "li.deleted_at IS NOT NULL \
         AND NOT EXISTS (SELECT 1 FROM app_state a WHERE a.key LIKE 'folder:%' AND a.updated_at = li.deleted_at) \
         AND NOT EXISTS (SELECT 1 FROM series_parts p WHERE p.kind = 'merge' AND p.from_id = li.series_id)"
    };
}

/// The last one first.
pub async fn list(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<RemovedSeries>, IpcError> {
    let mut rows: Vec<RemovedSeries> = sqlx::query_as(concat!(
        "SELECT li.series_id, COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title, ",
        cover_sql!(),
        " AS cover, ",
        cover_color_sql!(),
        " AS cover_color, s.season_year AS year, li.list_status AS status, li.score, li.deleted_at AS removed_at, \
           (SELECT COUNT(*) FROM progress p JOIN units u ON u.id = p.unit_id WHERE u.series_id = s.id AND p.completed = 1 AND u.kind <> 'special') AS done, \
           (SELECT COUNT(*) FROM files f WHERE f.series_id = s.id AND f.missing_at IS NULL) AS files \
         FROM library_items li JOIN series s ON s.id = li.series_id WHERE ",
        by_the_user!(),
        " AND s.mode = ?1 AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) \
           AND s.id NOT IN (SELECT series_id FROM veiled) \
         ORDER BY li.deleted_at DESC, s.id LIMIT ?3"
    ))
    .bind(mode.as_str())
    .bind(hide18)
    .bind(MOST)
    .fetch_all(&db.reader)
    .await?;
    for row in &mut rows {
        row.cover = db.main().shown(row.cover.take());
    }
    Ok(rows)
}

/// Puts one back as it was. A planned one goes last: its place in the plan is somebody else's by now.
pub(super) async fn restore(db: &Db, series_id: i64) -> Result<Mode, IpcError> {
    let mode = mode_of(db, series_id).await?;
    let back = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let status: Option<String> = sqlx::query_scalar(concat!(
                    "UPDATE library_items AS li SET deleted_at = NULL, updated_at = ?2 WHERE li.series_id = ?1 AND ",
                    by_the_user!(),
                    " RETURNING list_status"
                ))
                .bind(series_id)
                .bind(now_ms())
                .fetch_optional(&mut *conn)
                .await?;
                if status.as_deref() == Some("planning") {
                    plan_last(conn, series_id).await?;
                }
                if status.is_some() {
                    count_files(conn, series_id).await?;
                }
                Ok(status.is_some())
            })
        })
        .await?;
    match back {
        true => Ok(mode),
        false => Err(IpcError::new(
            "not_found",
            "that series is not one that was removed",
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::super::edit::{Change, remove, set};
    use super::super::items::{ListStatus, one};
    use super::*;
    use crate::db;

    async fn run(db: &Db, sql: &'static str) {
        db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
    }

    async fn titles(db: &Db, hide18: bool) -> Vec<String> {
        let rows = list(db, Mode::Anime, hide18).await.unwrap();
        rows.into_iter().map(|one| one.title).collect()
    }

    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        run(
            &db,
            "INSERT INTO series (id, mode, title_romaji, metadata_json, created_at, updated_at) VALUES \
             (1, 'anime', 'One', '{}', 0, 0), (2, 'anime', 'Two', '{\"adult\":true}', 0, 0), (3, 'manga', 'Three', '{}', 0, 0)",
        )
        .await;
        (dir, db)
    }

    #[tokio::test]
    async fn one_comes_back_as_it_was() {
        let (_dir, db) = open().await;
        let as_it_was = Change {
            status: Some(ListStatus::Planning),
            score: Some(Some(8.5)),
            note: Some(Some("With Ana".into())),
            tags: Some(vec!["cosy".into()]),
            ..Change::default()
        };
        set(&db, 1, as_it_was).await.unwrap();
        run(
            &db,
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1), (2, 1, 'episode', 2)",
        )
        .await;
        run(
            &db,
            "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (1, 1.0, 1, 0)",
        )
        .await;
        run(
            &db,
            "INSERT INTO files (path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES ('/a/1.mkv', 9, 0, 1, 1, 0)",
        )
        .await;
        assert_eq!(list(&db, Mode::Anime, false).await.unwrap(), []);
        assert_eq!(restore(&db, 1).await.unwrap_err().code, "not_found");

        remove(&db, 1).await.unwrap();
        let gone = list(&db, Mode::Anime, false).await.unwrap();
        assert_eq!(gone.len(), 1);
        assert_eq!(
            (gone[0].done, gone[0].files, gone[0].score),
            (1, 1, Some(8.5))
        );

        assert_eq!(restore(&db, 1).await.unwrap(), Mode::Anime);
        assert_eq!(list(&db, Mode::Anime, false).await.unwrap(), []);
        let back = one(&db, 1).await.unwrap().unwrap();
        assert_eq!(back.status, "planning");
        assert_eq!((back.score, back.done), (Some(8.5), 1));
        assert_eq!(back.note.as_deref(), Some("With Ana"));
        assert_eq!(back.tags, ["cosy"]);
        assert!(back.plan.is_some());
        assert_eq!(back.bytes, 9);
    }

    #[tokio::test]
    async fn only_what_the_user_took_out_and_may_see_is_listed() {
        let (_dir, db) = open().await;
        run(
            &db,
            "INSERT INTO library_items (series_id, added_at, updated_at, deleted_at) VALUES (1, 0, 0, 5), (2, 0, 0, 9), (3, 0, 0, 7)",
        )
        .await;
        assert_eq!(titles(&db, false).await, ["Two", "One"]);
        assert_eq!(titles(&db, true).await, ["One"]);
        // It left with its folder, and comes back with it.
        run(
            &db,
            "INSERT INTO app_state (key, value, updated_at) VALUES ('folder:/a', '{}', 5)",
        )
        .await;
        assert_eq!(titles(&db, false).await, ["Two"]);
        assert_eq!(restore(&db, 1).await.unwrap_err().code, "not_found");
        // It is a part of another one now.
        run(
            &db,
            "INSERT INTO series_parts (kind, from_id, into_id, unit, first, shift, created_at) VALUES ('merge', 2, 1, 'episode', 1, 0, 9)",
        )
        .await;
        assert!(titles(&db, false).await.is_empty());
    }
}
