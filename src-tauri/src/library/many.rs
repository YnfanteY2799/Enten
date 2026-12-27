//! `library_set_many`: one change for several series (F71). All of them are changed, or none.

use std::collections::{HashMap, HashSet};

use super::edit::{MAX_TAGS, clean_tags, put_favorite, put_status, take_out, wrong};
use super::items::{self, LibraryItem, ListStatus, words};
use super::modes_of;
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::settings::Mode;

/// What changes in each of them. What is left out stays.
#[derive(Debug, Clone, Default)]
pub struct ManyChange {
    pub status: Option<ListStatus>,
    pub add_tags: Vec<String>,
    pub remove_tags: Vec<String>,
    pub favorite: Option<bool>,
    /// Out of the library. Files, progress and history stay.
    pub remove: bool,
}

const MOST_SERIES: usize = 2000;

fn not_found() -> IpcError {
    IpcError::new("not_found", "one of these series is not in the library")
}

/// `tags` without the ones to take away, and with the new ones at the end. `None`: that is more than a series can have.
fn with_tags(tags: Vec<String>, add: &[String], remove: &HashSet<String>) -> Option<Vec<String>> {
    let mut out: Vec<String> = tags
        .into_iter()
        .filter(|tag| !remove.contains(&tag.to_lowercase()))
        .collect();
    let have: HashSet<String> = out.iter().map(|tag| tag.to_lowercase()).collect();
    out.extend(
        add.iter()
            .filter(|tag| !have.contains(&tag.to_lowercase()))
            .cloned(),
    );
    (out.len() <= MAX_TAGS).then_some(out)
}

/// Changes them in the order they are given, which is the order new favorites and planned series go in. Answers with their mode.
pub(super) async fn set_many(
    db: &Db,
    series_ids: Vec<i64>,
    change: ManyChange,
) -> Result<Mode, IpcError> {
    let mut seen = HashSet::new();
    let ids: Vec<i64> = series_ids
        .into_iter()
        .filter(|id| seen.insert(*id))
        .collect();
    if ids.is_empty() || ids.len() > MOST_SERIES {
        return Err(wrong("1 to 2000 series at once"));
    }
    let add = clean_tags(&change.add_tags)?;
    let remove_tags: HashSet<String> = change
        .remove_tags
        .iter()
        .map(|tag| tag.trim().to_lowercase())
        .collect();
    let mode = match modes_of(db, &ids).await?.as_slice() {
        [mode] => *mode,
        [] => return Err(not_found()),
        _ => return Err(wrong("one mode at a time")),
    };
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let rows: Vec<(i64, Option<String>)> = sqlx::query_as(
                "SELECT series_id, tags FROM library_items \
                 WHERE deleted_at IS NULL AND series_id IN (SELECT value FROM json_each(?1))",
            )
            .bind(json_ids(&ids))
            .fetch_all(&mut *conn)
            .await?;
            // Every reason to say no comes before the first write.
            if rows.len() != ids.len() {
                return Ok(Err(not_found()));
            }
            let mut tags: HashMap<i64, String> = HashMap::new();
            if !add.is_empty() || !remove_tags.is_empty() {
                for (id, raw) in rows {
                    let Some(next) = with_tags(words(raw), &add, &remove_tags) else {
                        return Ok(Err(wrong("a series has at most 20 tags")));
                    };
                    tags.insert(id, serde_json::json!(next).to_string());
                }
            }
            let now = now_ms();
            for id in ids {
                if let Some(status) = change.status {
                    put_status(conn, id, status, now).await?;
                }
                if let Some(tags) = tags.remove(&id) {
                    sqlx::query("UPDATE library_items SET tags = ?2 WHERE series_id = ?1")
                        .bind(id)
                        .bind(tags)
                        .execute(&mut *conn)
                        .await?;
                }
                if let Some(on) = change.favorite {
                    put_favorite(conn, mode, id, on).await?;
                }
                if change.remove {
                    take_out(conn, id, now).await?;
                }
                sqlx::query("UPDATE library_items SET updated_at = ?2 WHERE series_id = ?1")
                    .bind(id)
                    .bind(now)
                    .execute(&mut *conn)
                    .await?;
            }
            Ok(Ok(mode))
        })
    })
    .await?
}

/// The ones of `series_ids` that are in the library.
pub(super) async fn these(
    db: &Db,
    mode: Mode,
    series_ids: &[i64],
) -> Result<Vec<LibraryItem>, IpcError> {
    let wanted: HashSet<i64> = series_ids.iter().copied().collect();
    let mut all = items::list(db, mode, false).await?;
    all.retain(|item| wanted.contains(&item.series_id));
    Ok(all)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES \
             (1, 'anime', 'One', 0, 0), (2, 'anime', 'Two', 0, 0), (3, 'manga', 'Three', 0, 0), (4, 'anime', 'Four', 0, 0)",
            "INSERT INTO library_items (series_id, list_status, tags, added_at, updated_at) VALUES \
             (1, 'current', '[\"Cozy\"]', 0, 0), (2, 'current', '[]', 0, 0), (3, 'current', '[]', 0, 0)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        (dir, db)
    }

    async fn all(db: &Db) -> Vec<LibraryItem> {
        items::list(db, Mode::Anime, false).await.unwrap()
    }

    fn tagged(add: &[&str], remove: &[&str]) -> ManyChange {
        let own = |tags: &[&str]| tags.iter().map(|tag| tag.to_string()).collect();
        ManyChange {
            add_tags: own(add),
            remove_tags: own(remove),
            ..ManyChange::default()
        }
    }

    #[tokio::test]
    async fn several_change_at_once_in_the_order_they_are_given() {
        let (_dir, db) = open().await;
        let change = ManyChange {
            status: Some(ListStatus::Planning),
            favorite: Some(true),
            ..tagged(&["later", "COZY"], &[])
        };
        let mode = set_many(&db, vec![2, 1, 2], change).await.unwrap();
        assert_eq!(mode, Mode::Anime);
        let items = these(&db, mode, &[1, 2]).await.unwrap();
        let of = |id| items.iter().find(|item| item.series_id == id).unwrap();
        assert!(items.iter().all(|item| item.status == "planning"));
        // The same word with other capitals is the tag that is there.
        assert_eq!(of(1).tags, ["Cozy", "later"]);
        assert_eq!(of(2).tags, ["later", "COZY"]);
        assert!(of(2).favorite < of(1).favorite);
        let place = |id| of(id).plan.as_ref().unwrap().position;
        assert!(place(2) < place(1));

        set_many(&db, vec![1, 2], tagged(&[], &["cozy"]))
            .await
            .unwrap();
        assert!(all(&db).await.iter().all(|item| item.tags == ["later"]));
    }

    #[tokio::test]
    async fn when_one_cannot_change_none_does() {
        let (_dir, db) = open().await;
        let status = || ManyChange {
            status: Some(ListStatus::Dropped),
            ..ManyChange::default()
        };
        let code = |result: Result<Mode, IpcError>| result.unwrap_err().code;
        // Not in the library, not known at all, and of the other mode.
        assert_eq!(code(set_many(&db, vec![1, 4], status()).await), "not_found");
        assert_eq!(code(set_many(&db, vec![1, 9], status()).await), "not_found");
        assert_eq!(
            code(set_many(&db, vec![1, 3], status()).await),
            "invalid_args"
        );
        assert_eq!(code(set_many(&db, vec![], status()).await), "invalid_args");
        // Twenty fit in the one without tags, and are one too many for the other.
        let twenty: Vec<String> = (0..20).map(|n| format!("t{n}")).collect();
        let change = ManyChange {
            add_tags: twenty,
            ..status()
        };
        assert_eq!(
            code(set_many(&db, vec![2, 1], change).await),
            "invalid_args"
        );
        let items = all(&db).await;
        assert!(items.iter().all(|item| item.status == "current"));
        assert_eq!(items.iter().map(|item| item.tags.len()).sum::<usize>(), 1);
    }

    #[tokio::test]
    async fn removing_several_keeps_the_heart_and_their_progress() {
        let (_dir, db) = open().await;
        let loved = ManyChange {
            favorite: Some(true),
            ..ManyChange::default()
        };
        set_many(&db, vec![1, 2], loved).await.unwrap();
        let gone = ManyChange {
            remove: true,
            ..ManyChange::default()
        };
        set_many(&db, vec![1, 2], gone.clone()).await.unwrap();
        assert!(all(&db).await.is_empty());
        let hearts: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM favorites")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(hearts, 2);
        assert_eq!(
            set_many(&db, vec![1], gone).await.unwrap_err().code,
            "not_found"
        );
    }
}
