//! What people on AniList say to try next, for the series the user finished or scored (F57, `docs/reference/trackers-rules.md` §15).
//!
//! The Series page keeps it in `$.detail`. For the series whose page was not opened for a week it is asked here, many in one
//! request, with what comes before and after them, and kept in `$.tips`.

use serde::Serialize;
use sqlx::Row;

use super::detail::{Recommended, recommended};
use super::{SeriesMatcher, relations};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::settings::Mode;
use crate::trackers::ids::anilist_id_sql;
use crate::trackers::media::MediaDetail;

const DAY: i64 = 24 * 60 * 60 * 1000;
const FRESH_MS: i64 = 7 * DAY;
/// No more series than this are asked about in a day, of both modes together (F57).
const A_DAY: i64 = 50;
/// Each brings up to 25 others along.
const PER_REQUEST: usize = 25;
const ASKED: &str = "foryou.asked";

/// `$.tips` in `series.metadata_json`. Also kept for a series AniList does not have, so that it is not asked again and again.
#[derive(Debug, Default, Serialize)]
struct Tips {
    at: i64,
    recommended: Vec<Recommended>,
}

impl SeriesMatcher {
    /// Asks AniList about `wanted`, the first ones first, as far as it did not say this week. `each` hears which ones it
    /// answered for. Does nothing while another tracker is the main one, while it is asking already, or shortly after AniList
    /// did not answer.
    pub async fn fill_tips(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        wanted: &[i64],
        each: impl Fn(&[i64]),
    ) -> Result<(), IpcError> {
        if self.trackers.anilist(db.main()).is_none() {
            return Ok(());
        }
        let Some(mut asking) = self.tips.turn(mode) else {
            return Ok(());
        };
        let now = now_ms();
        let due = due(db, wanted, now).await?;
        for some in due.chunks(PER_REQUEST) {
            // Asked each time: the main tracker can change in between.
            let Some(anilist) = self.trackers.anilist(db.main()) else {
                break;
            };
            let ids: Vec<i64> = some.iter().map(|&(_, there)| there).collect();
            let found = anilist.tips(client, mode, &ids).await?;
            keep(db, mode, some.to_vec(), found, now).await?;
            let changed: Vec<i64> = some.iter().map(|&(id, _)| id).collect();
            each(&changed);
        }
        asking.answered();
        Ok(())
    }
}

/// The series of `wanted` that are to be asked about today, and what AniList calls them.
async fn due(db: &Db, wanted: &[i64], now: i64) -> Result<Vec<(i64, i64)>, IpcError> {
    let asked: Option<i64> = sqlx::query_scalar(
        "SELECT json_extract(value, '$.count') FROM app_state WHERE key = ?1 AND json_extract(value, '$.day') = ?2",
    )
    .bind(ASKED)
    .bind(now / DAY)
    .fetch_optional(&db.reader)
    .await?;
    let rows = sqlx::query(concat!(
        "SELECT s.id, ",
        anilist_id_sql!("s"),
        " AS there FROM json_each(?1) one JOIN series s ON s.id = one.value \
         WHERE there IS NOT NULL AND MAX(COALESCE(json_extract(s.metadata_json, '$.tips.at'), 0), \
           CASE WHEN json_extract(s.metadata_json, '$.detail.recommended') IS NULL THEN 0 \
                ELSE COALESCE(json_extract(s.metadata_json, '$.detail.at'), 0) END) < ?2 \
         ORDER BY one.key LIMIT ?3",
    ))
    .bind(json_ids(wanted))
    .bind(now - FRESH_MS)
    .bind((A_DAY - asked.unwrap_or(0)).max(0))
    .fetch_all(&db.reader)
    .await?;
    let due = rows
        .iter()
        .map(|row| Ok((row.try_get("id")?, row.try_get("there")?)))
        .collect::<Result<_, sqlx::Error>>()?;
    Ok(due)
}

async fn keep(
    db: &Db,
    mode: Mode,
    asked: Vec<(i64, i64)>,
    found: Vec<MediaDetail>,
    now: i64,
) -> Result<(), IpcError> {
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            for (id, there) in &asked {
                let one = found.iter().find(|one| one.media.id == *there);
                let tips = Tips {
                    at: now,
                    recommended: recommended(one.and_then(|one| one.recommendations.as_ref()), mode),
                };
                sqlx::query(
                    "UPDATE series SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.tips', json(?2)) WHERE id = ?1",
                )
                .bind(id)
                .bind(serde_json::to_string(&tips).unwrap_or_else(|_| "{}".into()))
                .execute(&mut *conn)
                .await?;
                if let Some(one) = one {
                    relations::keep(conn, mode, &one.media, one.relations.as_ref(), now).await?;
                }
            }
            sqlx::query(
                "INSERT INTO app_state (key, value, updated_at) VALUES (?1, json_object('day', ?2, 'count', ?3), ?4) \
                 ON CONFLICT (key) DO UPDATE SET updated_at = excluded.updated_at, value = json_object('day', ?2, 'count', \
                   ?3 + CASE WHEN json_extract(value, '$.day') = ?2 THEN json_extract(value, '$.count') ELSE 0 END)",
            )
            .bind(ASKED)
            .bind(now / DAY)
            .bind(asked.len() as i64)
            .bind(now)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await?;
    Ok(())
}
