//! F87 Move titles: the followed titles whose rule names a source, and moving them to another one.
//!
//! A follow rule lists the sources it asks in `follow_rules.source_ids`; `[]` means every
//! auto-download source, so such a rule does not *use* one source in particular and never shows here.

use serde::{Deserialize, Serialize};
use sqlx::Row;

use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

/// A followed title that uses the source being moved from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TitleUse {
    pub series_id: i64,
    pub title: String,
    pub search_terms: Vec<String>,
}

/// One row of `sources_match_titles`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TitleMatch {
    pub series_id: i64,
    /// The name the user sees: their own, else the English, else the romaji title.
    pub title: String,
    /// A search on the target source returned at least one release for one of its search terms.
    pub found: bool,
}

/// What `sources_move_titles` did.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MoveTitlesResult {
    pub moved: u32,
    /// Series whose rule no longer names the source moved from (or has no rule).
    pub skipped: Vec<i64>,
}

/// The followed titles of `mode` whose rule names `source_id`, by title.
pub async fn titles_using(db: &Db, mode: Mode, source_id: &str) -> Result<Vec<TitleUse>, IpcError> {
    let mode_s = match mode {
        Mode::Anime => "anime",
        Mode::Manga => "manga",
    };
    let rows = sqlx::query(
        "SELECT fr.series_id, COALESCE(s.title_user, s.title_english, s.title_romaji) AS title, \
         fr.search_terms FROM follow_rules fr JOIN series s ON s.id = fr.series_id \
         WHERE fr.deleted_at IS NULL AND s.mode = ?1 \
           AND EXISTS (SELECT 1 FROM json_each(fr.source_ids) WHERE value = ?2) \
         ORDER BY title COLLATE NOCASE",
    )
    .bind(mode_s)
    .bind(source_id)
    .fetch_all(&db.reader)
    .await
    .map_err(db_err)?;
    rows.iter()
        .map(|r| {
            let terms: String = r.try_get("search_terms").map_err(db_err)?;
            Ok(TitleUse {
                series_id: r.try_get("series_id").map_err(db_err)?,
                title: r.try_get("title").map_err(db_err)?,
                search_terms: serde_json::from_str(&terms).unwrap_or_default(),
            })
        })
        .collect()
}

/// Rewrites the rules of `series_ids` so they ask `to` where they asked `from`, in one transaction.
/// Nothing already downloaded changes.
pub async fn move_titles(
    db: &Db,
    from: &str,
    to: &str,
    series_ids: &[i64],
) -> Result<MoveTitlesResult, IpcError> {
    let from = from.to_string();
    let to = to.to_string();
    let ids = series_ids.to_vec();
    let now = now_secs();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let mut done = MoveTitlesResult::default();
            for id in ids {
                let row = sqlx::query(
                    "SELECT source_ids FROM follow_rules WHERE series_id = ?1 AND deleted_at IS NULL",
                )
                .bind(id)
                .fetch_optional(&mut *conn)
                .await?;
                let Some(row) = row else {
                    done.skipped.push(id);
                    continue;
                };
                let json: String = row.try_get("source_ids")?;
                let Some(next) = swapped(&json, &from, &to) else {
                    done.skipped.push(id);
                    continue;
                };
                sqlx::query(
                    "UPDATE follow_rules SET source_ids = ?2, updated_at = ?3 WHERE series_id = ?1",
                )
                .bind(id)
                .bind(next)
                .bind(now)
                .execute(&mut *conn)
                .await?;
                done.moved += 1;
            }
            Ok(done)
        })
    })
    .await
    .map_err(db_err)
}

/// `source_ids` with `from` taken out and `to` in its place (once), or `None` if it did not name `from`.
fn swapped(json: &str, from: &str, to: &str) -> Option<String> {
    let ids: Vec<String> = serde_json::from_str(json).ok()?;
    if !ids.iter().any(|id| id == from) {
        return None;
    }
    let mut next: Vec<String> = Vec::with_capacity(ids.len());
    for id in ids {
        let id = if id == from { to.to_string() } else { id };
        if !next.contains(&id) {
            next.push(id);
        }
    }
    serde_json::to_string(&next).ok()
}

fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn db_err(e: impl std::fmt::Display) -> IpcError {
    IpcError::new("db", e.to_string())
}

#[cfg(test)]
mod tests {
    use super::swapped;

    #[test]
    fn swapping_keeps_the_place_and_never_doubles_a_source() {
        assert_eq!(
            swapped(r#"["a","b"]"#, "a", "c").as_deref(),
            Some(r#"["c","b"]"#)
        );
        assert_eq!(
            swapped(r#"["a","b"]"#, "a", "b").as_deref(),
            Some(r#"["b"]"#)
        );
        assert_eq!(swapped(r#"["b"]"#, "a", "c"), None);
        assert_eq!(swapped("[]", "a", "c"), None);
    }
}
