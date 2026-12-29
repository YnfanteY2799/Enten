//! Files that were watched or read: what *Free up space* and the cleanup rules (D-93) are about.

use serde::Serialize;
use sqlx::FromRow;

use crate::db::Db;
use crate::error::IpcError;
use crate::settings::Mode;

/// A file whose every episode or chapter is done.
#[derive(Debug, Clone, PartialEq, FromRow)]
pub(super) struct SeenFile {
    pub id: i64,
    pub path: String,
    pub series_id: i64,
    /// The first one in it.
    pub unit_id: i64,
    pub bytes: i64,
    /// When the last of them was done. `None`: nobody wrote that down.
    pub at: Option<i64>,
    /// When the file came. `None`: before Enten wrote that down.
    pub added_at: Option<i64>,
    /// Somebody can be getting it from here.
    pub shared: bool,
}

/// The whole files of a mode where everything in them is done, by series and number. Extras belong to no episode and are not here.
pub(super) async fn files(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<SeenFile>, IpcError> {
    let files = sqlx::query_as(concat!(
        "SELECT f.id, f.path, u.series_id, u.id AS unit_id, f.size_bytes AS bytes, f.added_at, \
           (SELECT MAX(p.completed_at) FROM units w JOIN progress p ON p.unit_id = w.id \
            WHERE w.series_id = u.series_id AND w.kind = u.kind AND w.number BETWEEN u.number AND COALESCE(f.unit_to, u.number)) AS at, ",
        shared_sql!(),
        " AS shared \
         FROM files f JOIN units u ON u.id = f.unit_id JOIN series s ON s.id = u.series_id \
         WHERE s.mode = ?1 AND f.missing_at IS NULL AND f.size_bytes > 0 \
           AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) \
           AND EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL) \
           AND NOT EXISTS (SELECT 1 FROM units w LEFT JOIN progress p ON p.unit_id = w.id \
                           WHERE w.series_id = u.series_id AND w.kind = u.kind \
                             AND w.number BETWEEN u.number AND COALESCE(f.unit_to, u.number) AND COALESCE(p.completed, 0) = 0) \
         ORDER BY u.series_id, u.kind, u.number, f.id",
    ))
    .bind(mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    Ok(files)
}

/// `SeenFiles` in `ipc.md`: what is done of one series and still here.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeenFiles {
    pub series_id: i64,
    pub file_ids: Vec<i64>,
    pub bytes: i64,
    /// The last time something of it was done.
    pub at: Option<i64>,
    /// How many of the files are shared now.
    pub shared: usize,
}

/// `space_list`: the series with something watched on this computer, the most bytes first.
pub async fn space(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<SeenFiles>, IpcError> {
    let veiled: Vec<i64> = sqlx::query_scalar("SELECT series_id FROM veiled")
        .fetch_all(&db.reader)
        .await?;
    let mut all: Vec<SeenFiles> = Vec::new();
    for file in files(db, mode, hide18).await? {
        if veiled.contains(&file.series_id) {
            continue;
        }
        if all
            .last()
            .is_none_or(|last| last.series_id != file.series_id)
        {
            all.push(SeenFiles {
                series_id: file.series_id,
                file_ids: Vec::new(),
                bytes: 0,
                at: None,
                shared: 0,
            });
        }
        if let Some(series) = all.last_mut() {
            series.file_ids.push(file.id);
            series.bytes += file.bytes;
            series.at = series.at.max(file.at);
            series.shared += usize::from(file.shared);
        }
    }
    all.sort_by_key(|series| (std::cmp::Reverse(series.bytes), series.series_id));
    Ok(all)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, Priority};

    #[tokio::test]
    async fn only_whole_files_that_are_done_the_largest_series_first() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, metadata_json, created_at, updated_at) VALUES \
             (1, 'anime', 'Small', NULL, 0, 0), (2, 'anime', 'Large', NULL, 0, 0), (3, 'anime', 'Adult', '{\"adult\":true}', 0, 0), \
             (4, 'anime', 'Taken off', NULL, 0, 0), (5, 'manga', 'Book', NULL, 0, 0)",
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) SELECT id, 'completed', 0, 0 FROM series",
            "UPDATE library_items SET deleted_at = 1 WHERE series_id = 4",
            "INSERT INTO units (id, series_id, kind, number) VALUES (11, 1, 'episode', 1), (12, 1, 'episode', 2), (13, 1, 'episode', 3), \
             (21, 2, 'episode', 1), (22, 2, 'episode', 2), (31, 3, 'episode', 1), (41, 4, 'episode', 1), (51, 5, 'chapter', 1)",
            "INSERT INTO progress (unit_id, completed, completed_at, updated_at) VALUES (11, 1, 5, 5), (12, 1, 9, 9), (13, 0, NULL, 3), \
             (21, 1, 7, 7), (31, 1, 1, 1), (41, 1, 1, 1), (51, 1, 1, 1)",
            "INSERT INTO files (id, series_id, unit_id, unit_to, path, size_bytes, mtime, seen_at, missing_at) VALUES \
             (1, 1, 11, NULL, 'a', 10, 0, 0, NULL), (2, 1, 12, NULL, 'b', 10, 0, 0, NULL), \
             (3, 1, 13, NULL, 'c', 10, 0, 0, NULL), (4, 2, 21, NULL, 'd', 90, 0, 0, NULL), \
             (5, 2, 21, 2, 'e', 90, 0, 0, NULL), (6, 2, NULL, NULL, 'extra', 90, 0, 0, NULL), \
             (7, 2, 21, NULL, 'gone', 90, 0, 0, 1), (8, 3, 31, NULL, 'f', 5, 0, 0, NULL), \
             (9, 4, 41, NULL, 'g', 500, 0, 0, NULL), (10, 5, 51, NULL, 'h', 500, 0, 0, NULL)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        let of = |series_id, file_ids, bytes, at| SeenFiles {
            series_id,
            file_ids,
            bytes,
            at: Some(at),
            shared: 0,
        };
        // Not `e`: episode 2 of the other one is in it and was not watched.
        let (large, small) = (of(2, vec![4], 90, 7), of(1, vec![1, 2], 20, 9));
        let found = space(&db, Mode::Anime, true).await.unwrap();
        assert_eq!(found, [large.clone(), small.clone()]);
        let found = space(&db, Mode::Anime, false).await.unwrap();
        assert_eq!(found, [large, small, of(3, vec![8], 5, 1)]);
    }
}
