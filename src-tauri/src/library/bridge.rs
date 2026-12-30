//! From the anime to the manga and back (F53): the last chapter an anime tells, as the user says it. The modes stay apart: a link is two
//! ids and a number.

use serde::Serialize;
use sqlx::FromRow;

use super::edit::wrong;
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;

/// More chapters than any manga has.
const MOST: f64 = 100_000.0;

/// `SeriesLink` in `ipc.md`: the same story in the other mode, seen from the page of one of them.
#[derive(Debug, Clone, PartialEq, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SeriesLink {
    /// The other one.
    pub series_id: i64,
    /// The last chapter the anime tells.
    pub covered_through: f64,
    /// The last number that is done in the other one.
    pub at: Option<f64>,
    /// The other one was watched or read to its end.
    pub finished: bool,
}

/// `series_link_set`: `None` forgets it. The two can come in any order.
pub(super) async fn set(
    db: &Db,
    one: i64,
    other: i64,
    covered_through: Option<f64>,
) -> Result<(), IpcError> {
    if covered_through.is_some_and(|last| !(last > 0.0 && last <= MOST)) {
        return Err(wrong("that is no chapter"));
    }
    let pair: Option<(i64, i64)> = sqlx::query_as(
        "SELECT a.id, m.id FROM series a JOIN series m ON a.mode = 'anime' AND m.mode = 'manga' \
         WHERE (a.id, m.id) IN (VALUES (?1, ?2), (?2, ?1)) \
           AND a.id NOT IN (SELECT series_id FROM veiled) AND m.id NOT IN (SELECT series_id FROM veiled)",
    )
    .bind(one)
    .bind(other)
    .fetch_optional(&db.reader)
    .await?;
    let Some((anime, manga)) = pair else {
        return Err(IpcError::new(
            "not_found",
            "those are not an anime and a manga",
        ));
    };
    let query = match covered_through {
        Some(last) => sqlx::query(
            "INSERT INTO series_links (anime_series_id, manga_series_id, covered_through, updated_at) VALUES (?1, ?2, ?3, ?4) \
             ON CONFLICT (anime_series_id, manga_series_id) DO UPDATE SET \
               covered_through = excluded.covered_through, origin = 'user', updated_at = excluded.updated_at",
        )
        .bind(anime)
        .bind(manga)
        .bind(last)
        .bind(now_ms()),
        None => sqlx::query(
            "DELETE FROM series_links WHERE anime_series_id = ?1 AND manga_series_id = ?2",
        )
        .bind(anime)
        .bind(manga),
    };
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// The links of one series, the one that tells the least first.
pub(super) async fn of_series(
    db: &Db,
    series_id: i64,
    hide18: bool,
) -> Result<Vec<SeriesLink>, IpcError> {
    let links = sqlx::query_as(
        "SELECT s.id AS series_id, l.covered_through, \
           (SELECT MAX(u.number) FROM units u JOIN progress p ON p.unit_id = u.id \
              WHERE u.series_id = s.id AND p.completed = 1 AND u.kind IN ('episode', 'chapter')) AS at, \
           COALESCE((SELECT li.list_status IN ('completed', 'repeating') FROM library_items li \
              WHERE li.series_id = s.id AND li.deleted_at IS NULL), 0) AS finished \
         FROM series_links l JOIN series s \
           ON s.id = CASE ?1 WHEN l.anime_series_id THEN l.manga_series_id ELSE l.anime_series_id END \
         WHERE ?1 IN (l.anime_series_id, l.manga_series_id) \
           AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled) \
         ORDER BY l.covered_through, s.id",
    )
    .bind(series_id)
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    Ok(links)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, metadata_json, created_at, updated_at) VALUES \
             (1, 'anime', 'Season 1', NULL, 0, 0), (2, 'anime', 'Season 2', '{\"adult\":true}', 0, 0), (3, 'manga', 'Book', NULL, 0, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 12), (2, 3, 'chapter', 90), (3, 3, 'volume', 95)",
            "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (1, 1, 1, 0), (2, 1, 1, 0), (3, 1, 1, 0)",
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (1, 'completed', 0, 0), (3, 'current', 0, 0)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        (dir, db)
    }

    #[tokio::test]
    async fn an_anime_and_its_manga_know_of_each_other() {
        let (_dir, db) = open().await;
        let link = |series_id, covered_through, at, finished| SeriesLink {
            series_id,
            covered_through,
            at,
            finished,
        };
        // From either page.
        set(&db, 1, 3, Some(80.0)).await.unwrap();
        set(&db, 3, 1, Some(87.0)).await.unwrap();
        set(&db, 3, 2, Some(40.0)).await.unwrap();
        assert_eq!(
            of_series(&db, 1, true).await.unwrap(),
            [link(3, 87.0, Some(90.0), false)]
        );
        assert_eq!(
            of_series(&db, 3, false).await.unwrap(),
            [link(2, 40.0, None, false), link(1, 87.0, Some(12.0), true)]
        );
        assert_eq!(of_series(&db, 3, true).await.unwrap().len(), 1);

        set(&db, 1, 3, None).await.unwrap();
        assert!(of_series(&db, 1, false).await.unwrap().is_empty());
        db.execute(
            Priority::User,
            sqlx::query("DELETE FROM series WHERE id = 2"),
        )
        .await
        .unwrap();
        assert!(of_series(&db, 3, false).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn two_of_one_mode_or_no_chapter_are_refused() {
        let (_dir, db) = open().await;
        assert_eq!(
            set(&db, 1, 2, Some(5.0)).await.unwrap_err().code,
            "not_found"
        );
        assert_eq!(
            set(&db, 1, 9, Some(5.0)).await.unwrap_err().code,
            "not_found"
        );
        for last in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            assert!(set(&db, 1, 3, Some(last)).await.is_err());
        }
    }
}
