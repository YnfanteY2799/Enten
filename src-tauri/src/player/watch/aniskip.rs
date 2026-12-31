//! Asks AniSkip where the opening, the ending and the recap of an episode are (F42). Only with `player.skip.aniskip` on, which
//! is off at first: it learns the MyAnimeList number of the series, the number of the episode and how long it is.

use std::time::Duration;

use reqwest::{Client, StatusCode};
use serde::Deserialize;
use sqlx::Row;

use super::marks::MarkType;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::trackers::ids::mal_id_sql;

const ADDRESS: &str = "https://api.aniskip.com/v2/skip-times";
const TIMEOUT: Duration = Duration::from_secs(10);
/// Nobody says how often it may be asked, so it is once a second at most.
const SPACING: Duration = Duration::from_secs(1);
/// What was cut otherwise has its opening elsewhere.
const NEAR_S: f64 = 20.0;
const DAY_MS: i64 = 24 * 60 * 60 * 1000;
const FOUND_FOR_MS: i64 = 30 * DAY_MS;
const NOTHING_FOR_MS: i64 = 7 * DAY_MS;

#[derive(Debug, Deserialize)]
struct Answer {
    #[serde(default)]
    results: Vec<Found>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Found {
    interval: Interval,
    skip_type: String,
    episode_length: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Interval {
    start_time: f64,
    end_time: f64,
}

/// Of each kind the one of the release that is closest in length.
fn closest(answer: Answer, duration_s: f64) -> Vec<(MarkType, f64, f64)> {
    let mut found = answer.results;
    let apart = |one: &Found| (one.episode_length - duration_s).abs();
    found.retain(|one| apart(one) <= NEAR_S);
    found.sort_by(|a, b| apart(a).total_cmp(&apart(b)));
    let mut parts: Vec<(MarkType, f64, f64)> = Vec::new();
    for one in found {
        let kind = match one.skip_type.as_str() {
            "op" => MarkType::Op,
            "ed" => MarkType::Ed,
            "recap" => MarkType::Recap,
            _ => continue,
        };
        let Interval {
            start_time,
            end_time,
        } = one.interval;
        let sane = start_time >= 0.0 && end_time - start_time >= 1.0 && start_time < duration_s;
        if sane && parts.iter().all(|(known, ..)| *known != kind) {
            parts.push((kind, start_time, end_time));
        }
    }
    parts
}

/// What MyAnimeList calls the episode: the number of the series and of the episode in it. Parts that were joined to a series
/// (`series_parts`) count as they did before.
async fn numbers(db: &Db, unit_id: i64) -> Result<Option<(i64, i64)>, IpcError> {
    let row = sqlx::query(concat!(
        "SELECT COALESCE(",
        mal_id_sql!("p"),
        ", ",
        mal_id_sql!("s"),
        ") AS mal_id, u.number - COALESCE(m.shift, 0) AS number, m.id IS NOT NULL AS joined, ",
        mal_id_sql!("p"),
        " AS own \
         FROM units u JOIN series s ON s.id = u.series_id \
         LEFT JOIN series_parts m ON m.kind = 'merge' AND m.into_id = s.id AND m.unit = 'episode' \
           AND u.number >= m.first AND (m.last IS NULL OR u.number <= m.last) \
         LEFT JOIN series p ON p.id = m.from_id \
         WHERE u.id = ?1 AND u.kind = 'episode' AND s.mode = 'anime'",
    ))
    .bind(unit_id)
    .fetch_optional(&db.reader)
    .await?;
    let Some(row) = row else { return Ok(None) };
    if row.try_get::<bool, _>("joined")? && row.try_get::<Option<i64>, _>("own")?.is_none() {
        return Ok(None);
    }
    let number: f64 = row.try_get("number")?;
    let mal: Option<i64> = row.try_get("mal_id")?;
    // 5.5 is an episode that only the release counts.
    Ok(mal
        .filter(|mal| *mal > 0 && number >= 1.0 && number.fract() == 0.0)
        .map(|mal| (mal, number as i64)))
}

/// Whether it was asked not long ago, for a release of this length.
async fn is_known(db: &Db, unit_id: i64, duration_s: f64) -> Result<bool, IpcError> {
    let row = sqlx::query(
        "SELECT duration_s, looked_at, EXISTS (SELECT 1 FROM skip_markers m WHERE m.unit_id = l.unit_id AND m.origin = 'aniskip') AS found \
         FROM skip_lookups l WHERE unit_id = ?1",
    )
    .bind(unit_id)
    .fetch_optional(&db.reader)
    .await?;
    let Some(row) = row else { return Ok(false) };
    let length: f64 = row.try_get("duration_s")?;
    let age = crate::clock::now_ms() - row.try_get::<i64, _>("looked_at")?;
    let lasts = if row.try_get("found")? {
        FOUND_FOR_MS
    } else {
        NOTHING_FOR_MS
    };
    Ok((length - duration_s).abs() < 2.0 && age < lasts)
}

async fn keep(
    db: &Db,
    unit_id: i64,
    duration_s: f64,
    parts: Vec<(MarkType, f64, f64)>,
) -> Result<(), IpcError> {
    let now = crate::clock::now_ms();
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM skip_markers WHERE unit_id = ?1 AND origin = 'aniskip'")
                .bind(unit_id)
                .execute(&mut *conn)
                .await?;
            for (kind, start_s, end_s) in parts {
                sqlx::query(
                    "INSERT INTO skip_markers (unit_id, type, start_s, end_s, origin, confirmed, fetched_at) \
                     VALUES (?1, ?2, ?3, ?4, 'aniskip', 1, ?5)",
                )
                .bind(unit_id)
                .bind(kind.as_str())
                .bind(start_s)
                .bind(end_s)
                .bind(now)
                .execute(&mut *conn)
                .await?;
            }
            sqlx::query(
                "INSERT INTO skip_lookups (unit_id, duration_s, looked_at) VALUES (?1, ?2, ?3) \
                 ON CONFLICT (unit_id) DO UPDATE SET duration_s = excluded.duration_s, looked_at = excluded.looked_at",
            )
            .bind(unit_id)
            .bind(duration_s)
            .bind(now)
            .execute(conn)
            .await?;
            Ok(())
        })
    })
    .await?;
    Ok(())
}

async fn ask(client: &Client, address: &str, length: f64) -> Result<Answer, IpcError> {
    let failed = |e: reqwest::Error| IpcError::new("network", e.to_string());
    let address = format!("{address}?types=op&types=ed&types=recap&episodeLength={length:.3}");
    let answer = client
        .get(address)
        .timeout(TIMEOUT)
        .send()
        .await
        .map_err(failed)?;
    // How it says that it knows nothing.
    if answer.status() == StatusCode::NOT_FOUND {
        return Ok(Answer { results: vec![] });
    }
    answer
        .error_for_status()
        .map_err(failed)?
        .json()
        .await
        .map_err(failed)
}

/// Asks once in a while and keeps what it says. `true`: there is something new. Without a connection it is asked the next time.
pub(super) async fn look(
    db: &Db,
    client: &Client,
    unit_id: i64,
    duration_s: f64,
) -> Result<bool, IpcError> {
    look_at(db, client, ADDRESS, unit_id, duration_s).await
}

async fn look_at(
    db: &Db,
    client: &Client,
    address: &str,
    unit_id: i64,
    duration_s: f64,
) -> Result<bool, IpcError> {
    let Some((mal, number)) = numbers(db, unit_id).await? else {
        return Ok(false);
    };
    if is_known(db, unit_id, duration_s).await? {
        return Ok(false);
    }
    let address = format!("{address}/{mal}/{number}");
    let mut parts = closest(ask(client, &address, duration_s).await?, duration_s);
    if parts.is_empty() {
        tokio::time::sleep(SPACING).await;
        // Of any length: what it has may be a few seconds off.
        parts = closest(ask(client, &address, 0.0).await?, duration_s);
    }
    let found = !parts.is_empty();
    keep(db, unit_id, duration_s, parts).await?;
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    const REAL: &str = r#"{"found":true,"results":[
        {"interval":{"startTime":4.977,"endTime":94.977},"skipType":"op","skipId":"a","episodeLength":1441},
        {"interval":{"startTime":20,"endTime":110},"skipType":"op","skipId":"b","episodeLength":1435},
        {"interval":{"startTime":1326.032,"endTime":1416.032},"skipType":"ed","skipId":"c","episodeLength":1450.616},
        {"interval":{"startTime":0,"endTime":30},"skipType":"mixed-op","skipId":"d","episodeLength":1441},
        {"interval":{"startTime":1,"endTime":31},"skipType":"recap","skipId":"e","episodeLength":1500}],
        "message":"Successfully found skip times","statusCode":200}"#;
    const NOTHING: &str =
        r#"{"found":false,"results":[],"message":"No skip times found","statusCode":404}"#;

    #[test]
    fn the_release_that_is_closest_in_length_counts() {
        let read = |text| serde_json::from_str::<Answer>(text).unwrap();
        assert_eq!(
            closest(read(REAL), 1441.0),
            [
                (MarkType::Op, 4.977, 94.977),
                (MarkType::Ed, 1326.032, 1416.032)
            ]
        );
        assert_eq!(closest(read(REAL), 1436.0)[0].1, 20.0);
        assert_eq!(closest(read(REAL), 700.0), []);
        assert_eq!(closest(read(NOTHING), 1441.0), []);
    }

    async fn library() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, anilist_id, mal_id, title_romaji, status, created_at, updated_at) VALUES \
             (1, 'anime', 1, 100, 'A', 'FINISHED', 0, 0), (2, 'anime', 2, 200, 'B', 'FINISHED', 0, 0), (3, 'anime', 3, NULL, 'C', 'FINISHED', 0, 0)",
            crate::trackers::ids::FROM_COLUMNS,
            "INSERT INTO units (id, series_id, kind, number) VALUES (10, 1, 'episode', 3), (11, 1, 'episode', 14), (12, 1, 'episode', 5.5), \
             (13, 1, 'special', 1), (30, 3, 'episode', 1)",
            "INSERT INTO series_parts (kind, from_id, into_id, unit, first, last, shift, created_at) VALUES ('merge', 2, 1, 'episode', 13, 24, 12, 0)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        (dir, db)
    }

    #[tokio::test]
    async fn a_joined_season_is_asked_for_by_its_own_number() {
        let (_dir, db) = library().await;
        for (unit, expected) in [
            (10, Some((100, 3))),
            (11, Some((200, 2))),
            (12, None),
            (13, None),
            (30, None),
        ] {
            assert_eq!(numbers(&db, unit).await.unwrap(), expected, "{unit}");
        }
    }

    /// Answers each request with the next text, and gives back the first lines.
    fn server(
        listener: TcpListener,
        answers: Vec<(u16, &'static str)>,
    ) -> tokio::task::JoinHandle<Vec<String>> {
        tokio::spawn(async move {
            let mut asked = Vec::new();
            for (code, text) in answers {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut request = vec![0; 4096];
                let read = socket.read(&mut request).await.unwrap();
                let request = String::from_utf8_lossy(&request[..read]);
                asked.push(request.lines().next().unwrap_or_default().to_owned());
                let answer = format!(
                    "HTTP/1.1 {code} X\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{text}",
                    text.len()
                );
                socket.write_all(answer.as_bytes()).await.unwrap();
            }
            asked
        })
    }

    #[tokio::test]
    async fn it_is_asked_once_and_what_it_says_is_kept() {
        let (_dir, db) = library().await;
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let asked = server(listener, vec![(404, NOTHING), (200, REAL)]);
        let client = Client::new();
        assert!(look_at(&db, &client, &address, 10, 1441.0).await.unwrap());
        let asked = asked.await.unwrap();
        assert_eq!(
            asked[0],
            "GET /100/3?types=op&types=ed&types=recap&episodeLength=1441.000 HTTP/1.1"
        );
        assert!(asked[1].contains("episodeLength=0.000"), "{}", asked[1]);
        let kept: Vec<(String, f64)> = sqlx::query_as(
            "SELECT type, start_s FROM skip_markers WHERE unit_id = 10 AND origin = 'aniskip' ORDER BY start_s",
        )
        .fetch_all(&db.reader)
        .await
        .unwrap();
        assert_eq!(kept, [("op".into(), 4.977), ("ed".into(), 1326.032)]);
        // Nobody answers there any more, so asking again would be an error.
        assert!(!look_at(&db, &client, &address, 10, 1441.0).await.unwrap());
        assert!(look_at(&db, &client, &address, 10, 1300.0).await.is_err());
    }
}
