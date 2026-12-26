//! A row for every episode, chapter and volume AniList counts, so that what is next and what is missing can be said of
//! a series with nothing on disk.

use sqlx::SqliteConnection;

use crate::db::{Db, Priority};
use crate::error::IpcError;

/// A series this long is a wrong count.
const MOST: i64 = 5000;

/// Adds the rows a series lacks, up to AniList's count or the next one to air. Rows past the count go when nothing is
/// known of them: AniList corrects its counts.
pub(super) async fn complete(
    conn: &mut SqliteConnection,
    series_id: i64,
) -> Result<(), sqlx::Error> {
    type Counts = (String, Option<i64>, Option<i64>, Option<f64>);
    let row: Option<Counts> = sqlx::query_as(
        "SELECT mode, total_units, total_volumes, next_airing_unit FROM series WHERE id = ?1",
    )
    .bind(series_id)
    .fetch_optional(&mut *conn)
    .await?;
    let Some((mode, units, volumes, next)) = row else {
        return Ok(());
    };
    let (main, volumes) = if mode == "manga" {
        ("chapter", volumes)
    } else {
        ("episode", None)
    };
    let next = next.map(|unit| unit as i64);
    for (kind, total, last) in [(main, units, next), ("volume", volumes, None)] {
        let known = total.filter(|&total| (1..=MOST).contains(&total));
        let Some(count) = known.max(last.filter(|&last| (1..=MOST).contains(&last))) else {
            continue;
        };
        sqlx::query(
            "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?3) \
             INSERT INTO units (series_id, kind, number) SELECT ?1, ?2, i FROM n WHERE true \
             ON CONFLICT (series_id, kind, number) DO NOTHING",
        )
        .bind(series_id)
        .bind(kind)
        .bind(count)
        .execute(&mut *conn)
        .await?;
        if known.is_some() {
            sqlx::query(
                "DELETE FROM units WHERE series_id = ?1 AND kind = ?2 AND number > ?3 \
                   AND NOT EXISTS (SELECT 1 FROM files f WHERE f.unit_id = units.id) \
                   AND NOT EXISTS (SELECT 1 FROM progress p WHERE p.unit_id = units.id) \
                   AND NOT EXISTS (SELECT 1 FROM history h WHERE h.unit_id = units.id)",
            )
            .bind(series_id)
            .bind(kind)
            .bind(count)
            .execute(&mut *conn)
            .await?;
        }
    }
    Ok(())
}

/// [`complete`] for every series that was stored before Enten kept these rows.
pub async fn complete_all(db: &Db) -> Result<(), IpcError> {
    let ids: Vec<i64> = sqlx::query_scalar(
        "SELECT id FROM (SELECT id, total_volumes, max(COALESCE(total_units, 0), COALESCE(next_airing_unit, 0)) AS last FROM series) s \
         WHERE last > (SELECT COUNT(*) FROM units u WHERE u.series_id = s.id AND u.kind IN ('episode', 'chapter') \
                         AND u.number BETWEEN 1 AND last AND u.number = CAST(u.number AS INTEGER)) \
            OR total_volumes > (SELECT COUNT(*) FROM units u WHERE u.series_id = s.id AND u.kind = 'volume' \
                                  AND u.number BETWEEN 1 AND total_volumes)",
    )
    .fetch_all(&db.reader)
    .await?;
    if ids.is_empty() {
        return Ok(());
    }
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            for id in ids {
                complete(conn, id).await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn numbers(db: &Db, series: i64, kind: &str) -> Vec<f64> {
        sqlx::query_scalar(
            "SELECT number FROM units WHERE series_id = ?1 AND kind = ?2 ORDER BY number",
        )
        .bind(series)
        .bind(kind)
        .fetch_all(&db.reader)
        .await
        .unwrap()
    }

    #[tokio::test]
    async fn every_unit_anilist_counts_has_a_row_and_a_wrong_one_goes() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, total_units, total_volumes, next_airing_unit, created_at, updated_at) VALUES \
             (1, 'anime', 'Counted', 3, NULL, NULL, 0, 0), (2, 'anime', 'Airing', NULL, NULL, 4, 0, 0), \
             (3, 'manga', 'Both', 2, 1, NULL, 0, 0), (4, 'manga', 'Unknown', NULL, NULL, NULL, 0, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 2), (2, 1, 'episode', 9), (3, 1, 'episode', 12)",
            "INSERT INTO progress (unit_id, fraction, updated_at) VALUES (3, 0.5, 0)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        complete_all(&db).await.unwrap();
        // 9 is past the end and nothing is known of it. 12 was begun.
        assert_eq!(numbers(&db, 1, "episode").await, [1.0, 2.0, 3.0, 12.0]);
        assert_eq!(numbers(&db, 2, "episode").await, [1.0, 2.0, 3.0, 4.0]);
        assert_eq!(numbers(&db, 3, "chapter").await, [1.0, 2.0]);
        assert_eq!(numbers(&db, 3, "volume").await, [1.0]);
        assert!(numbers(&db, 4, "chapter").await.is_empty());
    }
}
