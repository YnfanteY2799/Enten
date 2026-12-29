//! Categories (D-88): shelves the user fills by hand. The tables call them collections, as the plan for M21 does.

use std::collections::{HashMap, HashSet};

use serde::Serialize;
use sqlx::SqliteConnection;

use super::edit::wrong;
use super::order::arranged;
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::settings::{LibrarySort, Mode};

/// As many tabs as anyone can find their way in.
const MOST: i64 = 40;
const NAME_LETTERS: usize = 40;
const MOST_SERIES: usize = 2000;
/// The order the user gave it.
const MINE: &str = "mine";

/// `Category` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: i64,
    pub mode: Mode,
    pub name: String,
    /// `mine`, or one of `library.sort`.
    pub sort: String,
    /// A series that joins the library goes in it.
    pub takes_new: bool,
    /// Out of sight, with its series, until the PIN or Windows Hello (`hidden.rs`).
    pub hidden: bool,
    /// Series of the library in it.
    pub count: i64,
}

/// A category a series is in, and its place there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct InCategory {
    pub id: i64,
    pub position: i64,
}

/// What `category_save` changes. What is left out stays.
#[derive(Debug, Clone, Default)]
pub struct CategoryChange {
    pub name: String,
    pub sort: Option<String>,
    pub takes_new: Option<bool>,
    pub hidden: Option<bool>,
}

fn not_found() -> IpcError {
    IpcError::new("not_found", "that category is not there")
}

/// The categories of a mode, without the hidden ones while they are out of sight.
pub(super) async fn list(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<Category>, IpcError> {
    read(db, mode, hide18, None).await
}

async fn read(
    db: &Db,
    mode: Mode,
    hide18: bool,
    only: Option<i64>,
) -> Result<Vec<Category>, IpcError> {
    let rows: Vec<(i64, String, String, bool, bool, i64)> = sqlx::query_as(
        "SELECT c.id, c.name, c.sort, c.takes_new, c.hidden, \
                (SELECT COUNT(*) FROM collection_items ci JOIN library_items li ON li.series_id = ci.series_id JOIN series s ON s.id = ci.series_id \
                 WHERE ci.collection_id = c.id AND li.deleted_at IS NULL \
                   AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled)) AS count \
         FROM collections c WHERE c.mode = ?1 \
           AND CASE WHEN ?3 IS NOT NULL THEN c.id = ?3 \
                    ELSE c.hidden = 0 OR NOT EXISTS (SELECT 1 FROM app_state WHERE key = 'veil' AND value = '1') END \
         ORDER BY c.position, c.id",
    )
    .bind(mode.as_str())
    .bind(hide18)
    .bind(only)
    .fetch_all(&db.reader)
    .await?;
    let read = |(id, name, sort, takes_new, hidden, count)| Category {
        id,
        mode,
        name,
        sort,
        takes_new,
        hidden,
        count,
    };
    Ok(rows.into_iter().map(read).collect())
}

/// Which categories each series is in, by its id.
pub(super) async fn by_series(
    conn: &mut SqliteConnection,
    mode: Option<&str>,
    only: Option<i64>,
) -> Result<HashMap<i64, Vec<InCategory>>, sqlx::Error> {
    let rows: Vec<(i64, i64, i64)> = sqlx::query_as(
        "SELECT ci.series_id, ci.collection_id, ci.position FROM collection_items ci JOIN collections c ON c.id = ci.collection_id \
         WHERE (?1 IS NULL OR c.mode = ?1) AND (?2 IS NULL OR ci.series_id = ?2) ORDER BY c.position, c.id",
    )
    .bind(mode)
    .bind(only)
    .fetch_all(&mut *conn)
    .await?;
    let mut out: HashMap<i64, Vec<InCategory>> = HashMap::new();
    for (series_id, id, position) in rows {
        out.entry(series_id)
            .or_default()
            .push(InCategory { id, position });
    }
    Ok(out)
}

async fn mode_of(conn: &mut SqliteConnection, id: i64) -> Result<Option<Mode>, sqlx::Error> {
    let mode: Option<String> = sqlx::query_scalar("SELECT mode FROM collections WHERE id = ?1")
        .bind(id)
        .fetch_optional(&mut *conn)
        .await?;
    Ok(mode.map(|mode| Mode::from_label(&mode)))
}

fn clean_name(name: &str) -> Result<String, IpcError> {
    let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
    if name.is_empty() || name.chars().count() > NAME_LETTERS {
        return Err(wrong("a category has a name of 1 to 40 characters"));
    }
    Ok(name)
}

/// `category_save`. Without an `id` it makes one, at the end.
pub(super) async fn save(
    db: &Db,
    id: Option<i64>,
    mode: Mode,
    change: CategoryChange,
) -> Result<Category, IpcError> {
    let name = clean_name(&change.name)?;
    if let Some(sort) = &change.sort
        && sort != MINE
        && serde_json::from_value::<LibrarySort>(serde_json::json!(sort)).is_err()
    {
        return Err(wrong("that is not an order"));
    }
    let saved = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let have: Vec<(i64, String)> =
                    sqlx::query_as("SELECT id, name FROM collections WHERE mode = ?1")
                        .bind(mode.as_str())
                        .fetch_all(&mut *conn)
                        .await?;
                // SQLite only knows the capitals of A to Z.
                let lower = name.to_lowercase();
                if have.iter().any(|(other, taken)| Some(*other) != id && taken.to_lowercase() == lower) {
                    return Ok(Err(IpcError::new("name_taken", "there is a category with that name")));
                }
                let id = match id {
                    Some(id) if have.iter().any(|(one, _)| *one == id) => id,
                    Some(_) => return Ok(Err(not_found())),
                    None if have.len() as i64 >= MOST => {
                        return Ok(Err(wrong("40 categories a mode is the most")));
                    }
                    None => sqlx::query(
                        "INSERT INTO collections (mode, name, position, created_at) \
                         SELECT ?1, ?2, COALESCE(MAX(position) + 1, 0), ?3 FROM collections WHERE mode = ?1",
                    )
                    .bind(mode.as_str())
                    .bind(&name)
                    .bind(now_ms())
                    .execute(&mut *conn)
                    .await?
                    .last_insert_rowid(),
                };
                if change.takes_new == Some(true) {
                    // One a mode.
                    sqlx::query("UPDATE collections SET takes_new = 0 WHERE mode = ?1 AND id <> ?2")
                        .bind(mode.as_str())
                        .bind(id)
                        .execute(&mut *conn)
                        .await?;
                }
                sqlx::query(
                    "UPDATE collections SET name = ?2, sort = COALESCE(?3, sort), hidden = COALESCE(?5, hidden), \
                       takes_new = CASE WHEN COALESCE(?5, hidden) THEN 0 ELSE COALESCE(?4, takes_new) END WHERE id = ?1",
                )
                .bind(id)
                .bind(&name)
                .bind(change.sort)
                .bind(change.takes_new)
                .bind(change.hidden)
                .execute(&mut *conn)
                .await?;
                Ok(Ok(id))
            })
        })
        .await??;
    read(db, mode, false, Some(saved))
        .await?
        .pop()
        .ok_or_else(not_found)
}

/// `category_remove`. Its series stay in the library.
pub(super) async fn remove(db: &Db, id: i64) -> Result<Mode, IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let mode = mode_of(conn, id).await?;
            sqlx::query("DELETE FROM collections WHERE id = ?1")
                .bind(id)
                .execute(&mut *conn)
                .await?;
            Ok(mode)
        })
    })
    .await?
    .ok_or_else(not_found)
}

/// `categories_reorder`. One it leaves out goes last.
pub(super) async fn reorder(db: &Db, mode: Mode, wanted: Vec<i64>) -> Result<(), IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let have: Vec<i64> = sqlx::query_scalar(
                "SELECT id FROM collections WHERE mode = ?1 ORDER BY position, id",
            )
            .bind(mode.as_str())
            .fetch_all(&mut *conn)
            .await?;
            // `key` is the place in the list, from 0.
            sqlx::query("UPDATE collections SET position = j.key FROM json_each(?1) j WHERE collections.id = j.value")
                .bind(json_ids(&arranged(&have, &wanted)))
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// `category_put`: puts series in it, at the end and in the order given, or takes them out. All of them, or none.
pub(super) async fn put(
    db: &Db,
    id: i64,
    series_ids: Vec<i64>,
    on: bool,
) -> Result<Mode, IpcError> {
    let mut seen = HashSet::new();
    let ids: Vec<i64> = series_ids
        .into_iter()
        .filter(|id| seen.insert(*id))
        .collect();
    if ids.is_empty() || ids.len() > MOST_SERIES {
        return Err(wrong("1 to 2000 series at once"));
    }
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let Some(mode) = mode_of(conn, id).await? else {
                return Ok(Err(not_found()));
            };
            let ids_json = json_ids(&ids);
            if !on {
                sqlx::query("DELETE FROM collection_items WHERE collection_id = ?1 AND series_id IN (SELECT value FROM json_each(?2))")
                    .bind(id)
                    .bind(ids_json)
                    .execute(&mut *conn)
                    .await?;
                return Ok(Ok(mode));
            }
            let modes: Vec<String> = sqlx::query_scalar(
                "SELECT s.mode FROM library_items li JOIN series s ON s.id = li.series_id \
                 WHERE li.deleted_at IS NULL AND s.id IN (SELECT value FROM json_each(?1))",
            )
            .bind(&ids_json)
            .fetch_all(&mut *conn)
            .await?;
            if modes.len() != ids.len() {
                return Ok(Err(IpcError::new("not_found", "one of these series is not in the library")));
            }
            if modes.iter().any(|one| one != mode.as_str()) {
                return Ok(Err(wrong("a category has series of its own mode")));
            }
            sqlx::query(
                "INSERT INTO collection_items (collection_id, series_id, position) \
                 SELECT ?1, j.value, j.key + (SELECT COALESCE(MAX(position) + 1, 0) FROM collection_items WHERE collection_id = ?1) \
                 FROM json_each(?2) j WHERE true ON CONFLICT DO NOTHING",
            )
            .bind(id)
            .bind(ids_json)
            .execute(&mut *conn)
            .await?;
            Ok(Ok(mode))
        })
    })
    .await?
}

/// `category_arrange`: its own order. A series it leaves out goes last.
pub(super) async fn arrange(db: &Db, id: i64, wanted: Vec<i64>) -> Result<Mode, IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let Some(mode) = mode_of(conn, id).await? else {
                return Ok(None);
            };
            let have: Vec<i64> = sqlx::query_scalar(
                "SELECT series_id FROM collection_items WHERE collection_id = ?1 ORDER BY position, series_id",
            )
            .bind(id)
            .fetch_all(&mut *conn)
            .await?;
            sqlx::query(
                "UPDATE collection_items SET position = j.key FROM json_each(?2) j \
                 WHERE collection_items.collection_id = ?1 AND collection_items.series_id = j.value",
            )
            .bind(id)
            .bind(json_ids(&arranged(&have, &wanted)))
            .execute(&mut *conn)
            .await?;
            Ok(Some(mode))
        })
    })
    .await?
    .ok_or_else(not_found)
}

#[cfg(test)]
mod tests {
    use super::super::items;
    use super::*;
    use crate::db;

    async fn run(db: &Db, sql: &'static str) {
        db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
    }

    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        run(
            &db,
            "INSERT INTO series (id, mode, title_romaji, metadata_json, created_at, updated_at) VALUES \
             (1, 'anime', 'One', NULL, 0, 0), (2, 'anime', 'Two', '{\"adult\":true}', 0, 0), (3, 'anime', 'Three', NULL, 0, 0), \
             (4, 'manga', 'Four', NULL, 0, 0), (5, 'anime', 'Known only', NULL, 0, 0)",
        )
        .await;
        run(
            &db,
            "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 0, 0), (2, 0, 0), (3, 0, 0), (4, 0, 0)",
        )
        .await;
        (dir, db)
    }

    fn named(name: &str) -> CategoryChange {
        CategoryChange {
            name: name.into(),
            ..CategoryChange::default()
        }
    }

    async fn new(db: &Db, mode: Mode, name: &str) -> i64 {
        save(db, None, mode, named(name)).await.unwrap().id
    }

    fn code<T: std::fmt::Debug>(result: Result<T, IpcError>) -> String {
        result.unwrap_err().code
    }

    /// The series in a category, in its own order.
    async fn inside(db: &Db, id: i64) -> Vec<i64> {
        let mut all: Vec<(i64, i64)> = items::list(db, Mode::Anime, false)
            .await
            .unwrap()
            .iter()
            .filter_map(|item| {
                let there = item.categories.iter().find(|one| one.id == id)?;
                Some((there.position, item.series_id))
            })
            .collect();
        all.sort_unstable();
        all.into_iter().map(|(_, id)| id).collect()
    }

    #[tokio::test]
    async fn a_name_is_there_once_a_mode() {
        let (_dir, db) = open().await;
        let first = new(&db, Mode::Anime, "  Año   nuevo ").await;
        assert_eq!(
            list(&db, Mode::Anime, false).await.unwrap()[0].name,
            "Año nuevo"
        );
        assert_eq!(
            code(save(&db, None, Mode::Anime, named("AÑO NUEVO")).await),
            "name_taken"
        );
        new(&db, Mode::Manga, "Año nuevo").await;
        // Its own name with other capitals is not taken.
        let again = save(&db, Some(first), Mode::Anime, named("AÑO nuevo"))
            .await
            .unwrap();
        assert_eq!((again.id, again.name.as_str()), (first, "AÑO nuevo"));
        assert_eq!(
            code(save(&db, None, Mode::Anime, named("  ")).await),
            "invalid_args"
        );
        assert_eq!(
            code(save(&db, None, Mode::Anime, named(&"é".repeat(41))).await),
            "invalid_args"
        );
        // Of the other mode, and one that is not there.
        assert_eq!(
            code(save(&db, Some(first), Mode::Manga, named("X")).await),
            "not_found"
        );
        assert_eq!(
            code(save(&db, Some(99), Mode::Anime, named("X")).await),
            "not_found"
        );
        for n in 1..MOST {
            new(&db, Mode::Anime, &format!("c{n}")).await;
        }
        assert_eq!(
            code(save(&db, None, Mode::Anime, named("one more")).await),
            "invalid_args"
        );
    }

    #[tokio::test]
    async fn a_series_is_in_several_each_in_its_own_order() {
        let (_dir, db) = open().await;
        let (a, b) = (
            new(&db, Mode::Anime, "A").await,
            new(&db, Mode::Anime, "B").await,
        );
        put(&db, a, vec![3, 1, 3], true).await.unwrap();
        put(&db, a, vec![1, 2], true).await.unwrap();
        put(&db, b, vec![1], true).await.unwrap();
        assert_eq!(inside(&db, a).await, [3, 1, 2]);
        assert_eq!(inside(&db, b).await, [1]);
        arrange(&db, a, vec![2, 9, 3]).await.unwrap();
        assert_eq!(inside(&db, a).await, [2, 3, 1]);

        // One that cannot go in keeps all of them out.
        for (ids, why) in [
            (vec![2, 5], "not_found"),
            (vec![2, 4], "invalid_args"),
            (vec![], "invalid_args"),
        ] {
            assert_eq!(code(put(&db, b, ids, true).await), why);
        }
        assert_eq!(code(put(&db, 99, vec![1], true).await), "not_found");
        assert_eq!(inside(&db, b).await, [1]);
        put(&db, a, vec![3, 2], false).await.unwrap();
        assert_eq!(inside(&db, a).await, [1]);

        // An adult series is not counted while they are hidden.
        put(&db, b, vec![2], true).await.unwrap();
        let count = |all: Vec<Category>| all.iter().find(|one| one.id == b).unwrap().count;
        assert_eq!(count(list(&db, Mode::Anime, false).await.unwrap()), 2);
        assert_eq!(count(list(&db, Mode::Anime, true).await.unwrap()), 1);

        reorder(&db, Mode::Anime, vec![b]).await.unwrap();
        let order: Vec<i64> = list(&db, Mode::Anime, false)
            .await
            .unwrap()
            .iter()
            .map(|one| one.id)
            .collect();
        assert_eq!(order, [b, a]);
        assert_eq!(remove(&db, a).await.unwrap(), Mode::Anime);
        assert_eq!(code(remove(&db, a).await), "not_found");
        assert_eq!(items::list(&db, Mode::Anime, false).await.unwrap().len(), 3);
    }

    #[tokio::test]
    async fn new_series_go_in_the_one_that_takes_them() {
        let (_dir, db) = open().await;
        let (a, b) = (
            new(&db, Mode::Anime, "A").await,
            new(&db, Mode::Anime, "B").await,
        );
        let takes = |name: &str| CategoryChange {
            takes_new: Some(true),
            sort: Some("title".into()),
            ..named(name)
        };
        save(&db, Some(a), Mode::Anime, takes("A")).await.unwrap();
        save(&db, Some(b), Mode::Anime, takes("B")).await.unwrap();
        let all = list(&db, Mode::Anime, false).await.unwrap();
        assert_eq!(
            all.iter().map(|one| one.takes_new).collect::<Vec<_>>(),
            [false, true]
        );
        // A name alone leaves the rest as it was.
        let kept = save(&db, Some(b), Mode::Anime, named("Bee")).await.unwrap();
        assert!(kept.takes_new && kept.sort == "title");
        let odd = CategoryChange {
            sort: Some("sideways".into()),
            ..named("Bee")
        };
        assert_eq!(
            code(save(&db, Some(b), Mode::Anime, odd).await),
            "invalid_args"
        );

        put(&db, a, vec![1], true).await.unwrap();
        run(
            &db,
            "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (5, 0, 0)",
        )
        .await;
        assert_eq!(inside(&db, b).await, [5]);
        // One that left and comes back is where it was, and is not new.
        run(
            &db,
            "UPDATE library_items SET deleted_at = 1 WHERE series_id = 1",
        )
        .await;
        assert!(inside(&db, a).await.is_empty());
        run(
            &db,
            "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 0, 0)",
        )
        .await;
        assert_eq!(
            (inside(&db, a).await, inside(&db, b).await),
            (vec![1], vec![5])
        );
    }
}
