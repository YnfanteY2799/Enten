//! What the user said of the series of a season in the planner (F74, §9).

use super::types::{Pick, SeasonPick};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::trackers::media::Season;
use crate::trackers::{Provider, SeriesRef};

/// `season_picks`, in the order they were made.
pub async fn picks(db: &Db, season: Season, year: i32) -> Result<Vec<SeasonPick>, IpcError> {
    let rows: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT provider, external_id, pick FROM season_picks WHERE season = ?1 AND year = ?2 ORDER BY decided_at, rowid",
    )
    .bind(season.as_str())
    .bind(year)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|(provider, id, pick)| {
            Some(SeasonPick {
                series_ref: SeriesRef {
                    provider: Provider::from_label(&provider)?,
                    id,
                },
                pick: Pick::of(&pick)?,
            })
        })
        .collect())
}

/// `season_pick_set`. `None` takes it back.
pub async fn set(
    db: &Db,
    season: Season,
    year: i32,
    series: SeriesRef,
    pick: Option<Pick>,
) -> Result<(), IpcError> {
    let query = match pick {
        Some(_) => sqlx::query(
            "INSERT INTO season_picks (season, year, provider, external_id, pick, decided_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) \
             ON CONFLICT (season, year, provider, external_id) DO UPDATE SET pick = excluded.pick, decided_at = excluded.decided_at",
        ),
        None => sqlx::query(
            "DELETE FROM season_picks WHERE season = ?1 AND year = ?2 AND provider = ?3 AND external_id = ?4",
        ),
    };
    let query = query
        .bind(season.as_str())
        .bind(year)
        .bind(series.provider.as_str())
        .bind(series.id);
    let query = match pick {
        Some(pick) => query.bind(pick.as_str()).bind(now_ms()),
        None => query,
    };
    db.execute(Priority::User, query).await?;
    Ok(())
}
