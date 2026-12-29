//! The orders the user makes by hand: Plan to Watch / Read (F67) and the favorite series (F157).

use std::collections::HashSet;

use sqlx::SqliteConnection;

use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::settings::Mode;

/// `have` in the order of `wanted`. What `wanted` leaves out keeps its order and goes last; what is not in `have` is
/// skipped, so an answer the page kept too long cannot bring anything back.
pub(super) fn arranged(have: &[i64], wanted: &[i64]) -> Vec<i64> {
    let known: HashSet<i64> = have.iter().copied().collect();
    let mut placed = HashSet::new();
    wanted
        .iter()
        .chain(have)
        .copied()
        .filter(|id| known.contains(id) && placed.insert(*id))
        .collect()
}

/// The planned series of a mode, in the user's order. One that has no place yet comes after, the first planned first.
async fn planned(conn: &mut SqliteConnection, mode: Mode) -> Result<Vec<i64>, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT s.id FROM library_items li JOIN series s ON s.id = li.series_id LEFT JOIN plan_order po ON po.series_id = s.id \
         WHERE s.mode = ?1 AND li.deleted_at IS NULL AND li.list_status = 'planning' \
         ORDER BY po.position IS NULL, po.position, li.added_at, s.id",
    )
    .bind(mode.as_str())
    .fetch_all(&mut *conn)
    .await
}

/// `plan_reorder`.
pub(super) async fn reorder_plan(db: &Db, mode: Mode, wanted: Vec<i64>) -> Result<(), IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let order = arranged(&planned(conn, mode).await?, &wanted);
            // `key` is the place in the list, from 0.
            sqlx::query(
                "INSERT INTO plan_order (series_id, position) SELECT value, key FROM json_each(?1) WHERE true \
                 ON CONFLICT (series_id) DO UPDATE SET position = excluded.position",
            )
            .bind(json_ids(&order))
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// `plan_star`. Its place does not change.
pub(super) async fn star(
    db: &Db,
    mode: Mode,
    series_id: i64,
    starred: bool,
) -> Result<(), IpcError> {
    let known = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let order = planned(conn, mode).await?;
                if !order.contains(&series_id) {
                    return Ok(false);
                }
                sqlx::query(
                    "INSERT INTO plan_order (series_id, position, starred) VALUES (?1, ?2, ?3) \
                     ON CONFLICT (series_id) DO UPDATE SET starred = excluded.starred",
                )
                .bind(series_id)
                .bind(order.len() as i64)
                .bind(starred)
                .execute(&mut *conn)
                .await?;
                Ok(true)
            })
        })
        .await?;
    known
        .then_some(())
        .ok_or_else(|| IpcError::new("not_found", "that series is not in the plan"))
}

const FAVORITES: &str = "SELECT f.ref FROM favorites f JOIN series s ON s.id = f.ref \
     WHERE f.mode = ?1 AND f.kind = 'series' \
       AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled) \
     ORDER BY f.position, f.created_at, f.ref";

/// `favorites_list`, for series.
pub async fn favorites(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<i64>, IpcError> {
    let ids = sqlx::query_scalar(FAVORITES)
        .bind(mode.as_str())
        .bind(hide18)
        .fetch_all(&db.reader)
        .await?;
    Ok(ids)
}

/// `favorites_reorder`, for series.
pub(super) async fn reorder_favorites(
    db: &Db,
    mode: Mode,
    wanted: Vec<i64>,
) -> Result<(), IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let have: Vec<i64> = sqlx::query_scalar(FAVORITES)
                .bind(mode.as_str())
                .bind(false)
                .fetch_all(&mut *conn)
                .await?;
            sqlx::query(
                "UPDATE favorites SET position = j.key FROM json_each(?1) j \
                 WHERE favorites.mode = ?2 AND favorites.kind = 'series' AND favorites.ref = j.value",
            )
            .bind(json_ids(&arranged(&have, &wanted)))
            .bind(mode.as_str())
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
    use super::*;

    #[test]
    fn what_the_page_did_not_know_of_goes_last() {
        assert_eq!(arranged(&[1, 2, 3, 4], &[3, 9, 1, 3]), [3, 1, 2, 4]);
        assert_eq!(arranged(&[1, 2], &[]), [1, 2]);
    }

    /// Both lists: the order holds, the other mode is left alone, and a star does not move anything.
    #[tokio::test]
    async fn the_orders_are_kept_per_mode() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(Priority::User, move |conn| {
            Box::pin(async move {
                for sql in [
                    "INSERT INTO series (id, mode, title_romaji, metadata_json, created_at, updated_at) VALUES \
                     (1, 'anime', 'One', NULL, 0, 0), (2, 'anime', 'Two', NULL, 0, 0), (3, 'anime', 'Three', '{\"adult\":true}', 0, 0), \
                     (4, 'manga', 'Four', NULL, 0, 0), (5, 'anime', 'Watching', NULL, 0, 0)",
                    "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES \
                     (1, 'planning', 1, 0), (2, 'planning', 2, 0), (3, 'planning', 3, 0), (4, 'planning', 4, 0), (5, 'current', 5, 0)",
                    "INSERT INTO plan_order (series_id, position) VALUES (4, 7)",
                    "INSERT INTO favorites (mode, kind, ref, position, created_at) VALUES \
                     ('anime', 'series', 1, 0, 0), ('anime', 'series', 3, 1, 0), ('anime', 'series', 5, 2, 0), ('manga', 'series', 4, 0, 0)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();

        reorder_plan(&db, Mode::Anime, vec![3, 4, 5, 1])
            .await
            .unwrap();
        star(&db, Mode::Anime, 2, true).await.unwrap();
        let plan: Vec<(i64, i64, bool)> =
            sqlx::query_as("SELECT series_id, position, starred FROM plan_order ORDER BY position")
                .fetch_all(&db.reader)
                .await
                .unwrap();
        assert_eq!(
            plan,
            [(3, 0, false), (1, 1, false), (2, 2, true), (4, 7, false)]
        );
        for stranger in [4, 5] {
            let refused = star(&db, Mode::Anime, stranger, true).await;
            assert_eq!(refused.unwrap_err().code, "not_found");
        }

        reorder_favorites(&db, Mode::Anime, vec![5, 1])
            .await
            .unwrap();
        assert_eq!(favorites(&db, Mode::Anime, false).await.unwrap(), [5, 1, 3]);
        assert_eq!(favorites(&db, Mode::Anime, true).await.unwrap(), [5, 1]);
        assert_eq!(favorites(&db, Mode::Manga, true).await.unwrap(), [4]);
    }
}
