//! F87 Move titles: the followed titles whose rule names a source, and moving them to another one.
//!
//! A follow rule lists the sources it asks in `follow_rules.source_ids`; `[]` means every
//! auto-download source, so such a rule does not *use* one source in particular and never shows here.

use serde::{Deserialize, Serialize};
use sqlx::Row;

use crate::clock::now_ms;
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
    let rows = sqlx::query(
        "SELECT fr.series_id, COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title, \
         fr.search_terms FROM follow_rules fr JOIN series s ON s.id = fr.series_id \
         WHERE fr.deleted_at IS NULL AND s.mode = ?1 \
           AND EXISTS (SELECT 1 FROM json_each(fr.source_ids) WHERE value = ?2) \
         ORDER BY title COLLATE NOCASE",
    )
    .bind(mode.as_str())
    .bind(source_id)
    .fetch_all(&db.reader)
    .await?;
    rows.iter()
        .map(|r| {
            let terms: String = r.try_get("search_terms")?;
            let title: String = r.try_get("title")?;
            // The titles of the series always count, whatever names the rule has beside them.
            let mut search_terms: Vec<String> = serde_json::from_str(&terms).unwrap_or_default();
            if !search_terms.contains(&title) {
                search_terms.push(title.clone());
            }
            Ok(TitleUse {
                series_id: r.try_get("series_id")?,
                title,
                search_terms,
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
    let now = now_ms();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let mut done = MoveTitlesResult::default();
            for id in ids {
                let row = sqlx::query(
                    "SELECT source_ids, backup_source_ids FROM follow_rules WHERE series_id = ?1 AND deleted_at IS NULL",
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
                // The one that is first now does not stand behind itself.
                let behind = without(&row.try_get::<String, _>("backup_source_ids")?, &to);
                sqlx::query(
                    "UPDATE follow_rules SET source_ids = ?2, updated_at = ?3, backup_source_ids = ?4 WHERE series_id = ?1",
                )
                .bind(id)
                .bind(next)
                .bind(now)
                .bind(behind)
                .execute(&mut *conn)
                .await?;
                done.moved += 1;
            }
            Ok(done)
        })
    })
    .await
    .map_err(IpcError::from)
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

/// A list of sources without this one.
fn without(json: &str, gone: &str) -> String {
    let mut ids: Vec<String> = serde_json::from_str(json).unwrap_or_default();
    ids.retain(|id| id != gone);
    serde_json::json!(ids).to_string()
}

#[cfg(test)]
mod tests {
    use super::{swapped, without};

    #[test]
    fn the_first_one_does_not_stand_behind_itself() {
        assert_eq!(without(r#"["b","c"]"#, "b"), r#"["c"]"#);
        assert_eq!(without("[]", "b"), "[]");
    }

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
