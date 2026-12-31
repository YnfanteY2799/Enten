//! The ID map: which AniList, MyAnimeList and Kitsu IDs are one anime. It is the list of Fribb/anime-lists (ODbL 1.0), which has no
//! manga. It is only fetched when the user says so, and only the three IDs are kept (`id_map`).

use std::time::Duration;

use serde::{Deserialize, Serialize};
use sqlx::SqliteExecutor;

use super::{Provider, SeriesRef};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

/// The smaller of its two files with every ID, about 6 MB.
const ADDRESS: &str =
    "https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-mini.json";
const TIMEOUT: Duration = Duration::from_secs(120);
const MOST_BYTES: usize = 40 * 1024 * 1024;
/// It has 40,000. One with much less is not the list.
const FEWEST: usize = if cfg!(test) { 2 } else { 10_000 };
const AT: &str = "trackers.map";
/// SQLite takes only so many values in one statement, and the writer has other work too.
const AT_ONCE: usize = 2000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct MapStatus {
    pub entries: i64,
    pub at: i64,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
struct Row {
    #[serde(default)]
    anilist_id: Option<i64>,
    #[serde(default)]
    mal_id: Option<i64>,
    #[serde(default)]
    kitsu_id: Option<i64>,
}

/// `None`: it was never fetched.
pub async fn status(db: &Db) -> Result<Option<MapStatus>, IpcError> {
    let at: Option<i64> =
        sqlx::query_scalar("SELECT CAST(value AS INTEGER) FROM app_state WHERE key = ?1")
            .bind(AT)
            .fetch_optional(&db.reader)
            .await?;
    let Some(at) = at else { return Ok(None) };
    let entries = sqlx::query_scalar("SELECT COUNT(*) FROM id_map")
        .fetch_one(&db.reader)
        .await?;
    Ok(Some(MapStatus { entries, at }))
}

/// Fetches the list, and keeps it in the place of the one before. The old one stays when anything goes wrong.
pub async fn update(db: &Db, client: &reqwest::Client) -> Result<MapStatus, IpcError> {
    keep(db, &fetch(client, ADDRESS).await?).await
}

async fn fetch(client: &reqwest::Client, address: &str) -> Result<Vec<u8>, IpcError> {
    let gone = |e: reqwest::Error| IpcError::new("map_unreachable", e.without_url().to_string());
    let mut answer = client
        .get(address)
        .timeout(TIMEOUT)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(gone)?;
    let mut bytes = Vec::new();
    while let Some(chunk) = answer.chunk().await.map_err(gone)? {
        if bytes.len() + chunk.len() > MOST_BYTES {
            return Err(IpcError::new("map_wrong", "the list of IDs is too large"));
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

async fn keep(db: &Db, list: &[u8]) -> Result<MapStatus, IpcError> {
    let wrong = |message: String| IpcError::new("map_wrong", message);
    let mut rows: Vec<Row> = serde_json::from_slice(list).map_err(|e| wrong(e.to_string()))?;
    // One ID alone leads nowhere.
    rows.retain(|row| {
        let ids = [row.anilist_id, row.mal_id, row.kitsu_id];
        ids.iter().flatten().count() > 1 && ids.iter().flatten().all(|&id| id > 0)
    });
    if rows.len() < FEWEST {
        return Err(wrong("that is not the list of IDs".into()));
    }
    let entries = rows.len() as i64;
    let at = now_ms();
    let parts = rows
        .chunks(AT_ONCE)
        .map(serde_json::to_string)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| wrong(e.to_string()))?;
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM id_map").execute(&mut *conn).await?;
            for part in parts {
                sqlx::query(
                    "INSERT INTO id_map (anilist_id, mal_id, kitsu_id) \
                     SELECT json_extract(value, '$.anilist_id'), json_extract(value, '$.mal_id'), json_extract(value, '$.kitsu_id') \
                     FROM json_each(?1)",
                )
                .bind(part)
                .execute(&mut *conn)
                .await?;
            }
            sqlx::query("INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES (?1, ?2, ?2)")
                .bind(AT)
                .bind(at)
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await?;
    Ok(MapStatus { entries, at })
}

/// What `to` calls an anime that `from` names. `None` when the map does not know, or when it leads to several from either side.
pub async fn lead<'e>(
    on: impl SqliteExecutor<'e>,
    mode: Mode,
    from: &SeriesRef,
    to: Provider,
) -> Result<Option<i64>, sqlx::Error> {
    macro_rules! lead {
        ($from:literal, $to:literal) => {
            concat!(
                "SELECT MIN(there.",
                $to,
                ") FROM id_map here JOIN id_map there ON there.",
                $to,
                " = here.",
                $to,
                " \
                 WHERE here.",
                $from,
                " = ?1 HAVING COUNT(DISTINCT there.",
                $to,
                ") = 1 AND COUNT(DISTINCT there.",
                $from,
                ") = 1"
            )
        };
    }
    let (Mode::Anime, Ok(id)) = (mode, from.id.parse::<i64>()) else {
        return Ok(None);
    };
    let sql = match (from.provider, to) {
        (Provider::Anilist, Provider::Mal) => lead!("anilist_id", "mal_id"),
        (Provider::Anilist, Provider::Kitsu) => lead!("anilist_id", "kitsu_id"),
        (Provider::Mal, Provider::Anilist) => lead!("mal_id", "anilist_id"),
        (Provider::Mal, Provider::Kitsu) => lead!("mal_id", "kitsu_id"),
        (Provider::Kitsu, Provider::Anilist) => lead!("kitsu_id", "anilist_id"),
        (Provider::Kitsu, Provider::Mal) => lead!("kitsu_id", "mal_id"),
        _ => return Ok(None),
    };
    sqlx::query_scalar(sql).bind(id).fetch_optional(on).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    const LIST: &str = r#"[
        {"type":"TV","anidb_id":1,"anilist_id":290,"kitsu_id":265,"mal_id":290,"imdb_id":["tt1"],"season":{"tvdb":1}},
        {"type":"TV","anilist_id":154587,"kitsu_id":46474,"mal_id":52991},
        {"type":"TV","anilist_id":1,"kitsu_id":10,"mal_id":100},
        {"type":"TV","anilist_id":1,"kitsu_id":11,"mal_id":100},
        {"type":"OVA","anilist_id":2,"mal_id":200},
        {"type":"OVA","anilist_id":3,"mal_id":200},
        {"type":"OVA","anidb_id":7}
    ]"#;

    #[tokio::test]
    async fn the_list_is_kept_whole_or_not_at_all() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        assert_eq!(status(&db).await.unwrap(), None);
        let kept = keep(&db, LIST.as_bytes()).await.unwrap();
        assert_eq!(
            kept.entries, 6,
            "the one without two of the three IDs is left out"
        );
        for wrong in ["[]", "<html>", r#"{"a":1}"#] {
            assert_eq!(
                keep(&db, wrong.as_bytes()).await.unwrap_err().code,
                "map_wrong"
            );
        }
        assert_eq!(status(&db).await.unwrap(), Some(kept));
        // Again: not twice.
        assert_eq!(keep(&db, LIST.as_bytes()).await.unwrap().entries, 6);
        assert_eq!(status(&db).await.unwrap().unwrap().entries, 6);
    }

    #[tokio::test]
    async fn it_decides_only_when_it_leads_to_one() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        keep(&db, LIST.as_bytes()).await.unwrap();
        let lead = async |from: Provider, id, to| {
            super::lead(&db.reader, Mode::Anime, &SeriesRef::new(from, id), to)
                .await
                .unwrap()
        };
        use Provider::{Anilist, Kitsu, Mal};
        assert_eq!(lead(Mal, 52991, Kitsu).await, Some(46474));
        assert_eq!(lead(Kitsu, 46474, Anilist).await, Some(154587));
        assert_eq!(lead(Anilist, 154587, Mal).await, Some(52991));
        assert_eq!(lead(Anilist, 1, Kitsu).await, None, "two of them");
        assert_eq!(
            lead(Anilist, 1, Mal).await,
            Some(100),
            "twice the same is one"
        );
        assert_eq!(lead(Mal, 200, Anilist).await, None, "two of them");
        assert_eq!(lead(Anilist, 2, Mal).await, None, "another one has it too");
        assert_eq!(lead(Mal, 9, Kitsu).await, None);
        assert_eq!(lead(Mal, 5, Mal).await, None);
        let manga = SeriesRef::new(Mal, 52991);
        let manga = super::lead(&db.reader, Mode::Manga, &manga, Kitsu).await;
        assert_eq!(manga.unwrap(), None, "the map has no manga");
    }
}
