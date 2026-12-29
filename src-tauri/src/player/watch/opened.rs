//! Videos outside the Library: where each was left and what was picked, for the ones opened last.

use std::path::Path;

use sqlx::Row;

use super::tracks::{Pick, TrackKind};
use crate::db::{Db, Priority, path_key};
use crate::error::IpcError;

const KEPT: i64 = 200;

#[derive(Debug, Clone, Default, PartialEq)]
pub(super) struct Left {
    pub position_s: f64,
    pub audio: Option<Pick>,
    pub subs: Option<Pick>,
}

fn key(path: &Path) -> String {
    path_key(&path.to_string_lossy())
}

/// Notes that it was opened, and says where it was left.
pub(super) async fn open(db: &Db, path: &Path) -> Result<Left, IpcError> {
    let (key, now) = (key(path), crate::clock::now_ms());
    let row = sqlx::query(
        "SELECT position_s, audio_track, sub_track FROM opened_videos WHERE path_key = ?1",
    )
    .bind(key.clone())
    .fetch_optional(&db.reader)
    .await?;
    let left = match row {
        Some(row) => Left {
            position_s: row.try_get("position_s")?,
            audio: read(row.try_get("audio_track")?),
            subs: read(row.try_get("sub_track")?),
        },
        None => Left::default(),
    };
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "INSERT INTO opened_videos (path_key, opened_at) VALUES (?1, ?2) \
                 ON CONFLICT (path_key) DO UPDATE SET opened_at = excluded.opened_at",
            )
            .bind(key)
            .bind(now)
            .execute(&mut *conn)
            .await?;
            sqlx::query(
                "DELETE FROM opened_videos WHERE path_key NOT IN \
                 (SELECT path_key FROM opened_videos ORDER BY opened_at DESC, rowid DESC LIMIT ?1)",
            )
            .bind(KEPT)
            .execute(conn)
            .await?;
            Ok(())
        })
    })
    .await?;
    Ok(left)
}

/// What was watched to the end, or only begun, starts again. A row that was forgotten meanwhile stays forgotten.
pub(super) async fn leave(
    db: &Db,
    path: &Path,
    position_s: f64,
    duration_s: f64,
) -> Result<(), IpcError> {
    let over = duration_s > 0.0 && position_s >= duration_s * 0.95;
    let position_s = if over || position_s < 5.0 {
        0.0
    } else {
        position_s
    };
    db.execute(
        Priority::Background,
        sqlx::query(
            "UPDATE opened_videos SET position_s = ?2, duration_s = ?3 WHERE path_key = ?1",
        )
        .bind(key(path))
        .bind(position_s)
        .bind(duration_s),
    )
    .await?;
    Ok(())
}

pub(super) async fn picked(
    db: &Db,
    path: &Path,
    kind: TrackKind,
    pick: &Pick,
) -> Result<(), IpcError> {
    let sql = match kind {
        TrackKind::Audio => "UPDATE opened_videos SET audio_track = ?2 WHERE path_key = ?1",
        TrackKind::Subs => "UPDATE opened_videos SET sub_track = ?2 WHERE path_key = ?1",
    };
    db.execute(
        Priority::User,
        sqlx::query(sql).bind(key(path)).bind(written(pick)),
    )
    .await?;
    Ok(())
}

pub(super) async fn forget(db: &Db) -> Result<(), IpcError> {
    db.execute(Priority::User, sqlx::query("DELETE FROM opened_videos"))
        .await?;
    Ok(())
}

/// What was picked for a series.
pub(super) async fn of_series(
    db: &Db,
    series_id: i64,
) -> Result<(Option<Pick>, Option<Pick>), IpcError> {
    let row = sqlx::query("SELECT audio_track, sub_track FROM series_prefs WHERE series_id = ?1")
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?;
    Ok(match row {
        Some(row) => (
            read(row.try_get("audio_track")?),
            read(row.try_get("sub_track")?),
        ),
        None => (None, None),
    })
}

pub(super) async fn picked_for_series(
    db: &Db,
    series_id: i64,
    kind: TrackKind,
    pick: &Pick,
) -> Result<(), IpcError> {
    let sql = match kind {
        TrackKind::Audio => {
            "INSERT INTO series_prefs (series_id, audio_track, updated_at) VALUES (?1, ?2, ?3) \
             ON CONFLICT (series_id) DO UPDATE SET audio_track = excluded.audio_track, updated_at = excluded.updated_at"
        }
        TrackKind::Subs => {
            "INSERT INTO series_prefs (series_id, sub_track, updated_at) VALUES (?1, ?2, ?3) \
             ON CONFLICT (series_id) DO UPDATE SET sub_track = excluded.sub_track, updated_at = excluded.updated_at"
        }
    };
    let query = sqlx::query(sql)
        .bind(series_id)
        .bind(written(pick))
        .bind(crate::clock::now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

fn read(text: Option<String>) -> Option<Pick> {
    serde_json::from_str(&text?).ok()
}

fn written(pick: &Pick) -> String {
    serde_json::to_string(pick).unwrap_or_else(|_| "{}".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    #[tokio::test]
    async fn it_goes_on_where_it_was_left_until_it_is_forgotten() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let film = dir.path().join("Film.mkv");
        assert_eq!(open(&db, &film).await.unwrap(), Left::default());
        leave(&db, &film, 600.0, 6000.0).await.unwrap();
        let off = Pick {
            off: true,
            ..Pick::default()
        };
        picked(&db, &film, TrackKind::Subs, &off).await.unwrap();
        let left = open(&db, &film).await.unwrap();
        assert_eq!(
            (left.position_s, left.audio, left.subs),
            (600.0, None, Some(off))
        );
        // The end, and a glance.
        for position in [5900.0, 2.0] {
            leave(&db, &film, position, 6000.0).await.unwrap();
            assert_eq!(open(&db, &film).await.unwrap().position_s, 0.0);
        }
        forget(&db).await.unwrap();
        leave(&db, &film, 600.0, 6000.0).await.unwrap();
        let kept: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM opened_videos")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(kept, 0);
    }

    #[tokio::test]
    async fn only_the_last_ones_are_kept() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for number in 0..KEPT + 3 {
            open(&db, &dir.path().join(format!("{number}.mkv")))
                .await
                .unwrap();
        }
        let kept: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM opened_videos")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(kept, KEPT);
    }
}
