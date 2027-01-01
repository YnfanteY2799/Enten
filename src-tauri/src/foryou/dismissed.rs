//! *Not interested*.

use std::collections::HashSet;

use super::Named;
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;
use crate::trackers::SeriesRef;
use crate::trackers::ids;

/// What a series that no tracker knows is kept under.
pub const LOCAL: &str = "local";

/// Every series of a mode that is not for the user.
pub struct Dismissed(HashSet<(String, String)>);

impl Dismissed {
    pub async fn read(db: &Db, mode: Mode) -> Result<Self, IpcError> {
        let all: Vec<(String, String)> =
            sqlx::query_as("SELECT provider, external_id FROM reco_dismissals WHERE mode = ?1")
                .bind(mode.as_str())
                .fetch_all(&db.reader)
                .await?;
        Ok(Self(all.into_iter().collect()))
    }

    pub fn count(&self) -> i64 {
        self.0.len() as i64
    }

    /// By any of its IDs: the main tracker can have been another one then.
    pub fn has(&self, refs: &[SeriesRef], series_id: Option<i64>) -> bool {
        let has = |provider: &str, id: String| self.0.contains(&(provider.to_string(), id));
        refs.iter()
            .any(|one| has(one.provider.as_str(), one.id.clone()))
            || series_id.is_some_and(|id| has(LOCAL, id.to_string()))
    }
}

/// `reco_dismiss_set`. Undo takes back whatever it was kept under.
pub async fn set(db: &Db, mode: Mode, series: &Named, on: bool) -> Result<(), IpcError> {
    let mut names: Vec<(String, String)> = Vec::new();
    let mut add = |one: &SeriesRef| names.push((one.provider.as_str().into(), one.id.clone()));
    if let Some(one) = &series.series_ref {
        add(one);
    }
    if let Some(id) = series.series_id {
        for one in ids::of(&db.reader, id).await?.all() {
            add(one);
        }
        names.push((LOCAL.into(), id.to_string()));
    }
    if names.is_empty() {
        return Err(IpcError::new("invalid_args", "no series was named"));
    }
    if on {
        names.truncate(1);
    }
    let mode = mode.as_str();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            for (provider, id) in names {
                let query = if on {
                    sqlx::query(
                        "INSERT INTO reco_dismissals (mode, provider, external_id, dismissed_at) VALUES (?1, ?2, ?3, ?4) \
                         ON CONFLICT DO NOTHING",
                    )
                } else {
                    sqlx::query(
                        "DELETE FROM reco_dismissals WHERE mode = ?1 AND provider = ?2 AND external_id = ?3 AND ?4 IS NOT NULL",
                    )
                };
                query
                    .bind(mode)
                    .bind(provider)
                    .bind(id)
                    .bind(now_ms())
                    .execute(&mut *conn)
                    .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// `reco_dismiss_clear`: all of a mode count again.
pub async fn clear(db: &Db, mode: Mode) -> Result<(), IpcError> {
    let query = sqlx::query("DELETE FROM reco_dismissals WHERE mode = ?1").bind(mode.as_str());
    db.execute(Priority::User, query).await?;
    Ok(())
}
