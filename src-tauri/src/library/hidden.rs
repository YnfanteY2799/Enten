//! Hidden categories (D-93): out of sight, with their series, until the PIN or Windows Hello.
//!
//! The view `veiled` has the series that nobody is to see now, and every list of the library leaves them out. This keeps the
//! switch behind it, `app_state.veil`, as the lock says. Without a PIN there is nothing to ask for, so nothing is hidden.

use serde::Serialize;
use tauri::{AppHandle, Manager};

use super::emit_changed;
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::lock::LockService;
use crate::settings::Mode;

/// `HiddenStatus` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct HiddenStatus {
    /// They are in sight.
    pub shown: bool,
    /// There is a PIN. Without one they are always in sight.
    pub pin: bool,
    /// Windows Hello can be asked too.
    pub passkey: bool,
    /// How many of this mode there are. Not said while they are out of sight.
    pub count: Option<i64>,
}

async fn put(db: &Db, on: bool) -> Result<bool, IpcError> {
    let changed = db
        .write(Priority::User, move |conn| {
            Box::pin(async move {
                let was: bool = sqlx::query_scalar(
                    "SELECT EXISTS (SELECT 1 FROM app_state WHERE key = 'veil' AND value = '1')",
                )
                .fetch_one(&mut *conn)
                .await?;
                if was != on {
                    sqlx::query(
                        "INSERT INTO app_state (key, value, updated_at) VALUES ('veil', ?1, ?2) \
                         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                    )
                    .bind(if on { "1" } else { "0" })
                    .bind(now_ms())
                    .execute(&mut *conn)
                    .await?;
                }
                Ok(was != on)
            })
        })
        .await?;
    Ok(changed)
}

/// Makes the lists what the lock says. `true`: they are not what they were.
pub async fn settle(db: &Db, lock: &LockService) -> Result<bool, IpcError> {
    let mut changed = false;
    loop {
        let on = lock.veils();
        changed |= put(db, on).await?;
        // It can lock while this waits for its turn to write.
        if lock.veils() == on {
            return Ok(changed);
        }
    }
}

async fn count(db: &Db, mode: Mode) -> Result<i64, IpcError> {
    let count =
        sqlx::query_scalar("SELECT COUNT(*) FROM collections WHERE hidden = 1 AND mode = ?1")
            .bind(mode.as_str())
            .fetch_one(&db.reader)
            .await?;
    Ok(count)
}

/// Says so to the modes that have a hidden category.
async fn tell(app: &AppHandle, db: &Db) -> Result<(), IpcError> {
    for mode in [Mode::Anime, Mode::Manga] {
        if count(db, mode).await? > 0 {
            emit_changed(app, mode, &[]);
        }
    }
    Ok(())
}

/// After the lock changed: on its own task, so that locking never waits for the database.
///
/// Trap: nothing is told while it is locked, so what the window had read before is still there when it opens. That is why this
/// tells it at every unlock, not only when the switch turned.
pub fn settle_soon(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let (Some(db), Some(lock)) = (app.try_state::<Db>(), app.try_state::<LockService>()) else {
            return;
        };
        let done = async {
            settle(&db, &lock).await?;
            tell(&app, &db).await
        };
        if let Err(error) = done.await {
            tracing::warn!(error = %error.message, "the hidden categories could not follow the lock");
        }
    });
}

/// After the user showed or hid them: the lists are right when this answers.
pub async fn settle_now(app: &AppHandle, db: &Db, lock: &LockService) -> Result<(), IpcError> {
    settle(db, lock).await?;
    tell(app, db).await
}

pub async fn status(
    db: &Db,
    lock: &LockService,
    mode: Mode,
    passkey: bool,
) -> Result<HiddenStatus, IpcError> {
    let shown = !lock.veils();
    let pin = lock.has_pin();
    Ok(HiddenStatus {
        shown,
        pin,
        passkey: pin && passkey,
        count: if shown {
            Some(count(db, mode).await?)
        } else {
            None
        },
    })
}

#[cfg(test)]
mod tests {
    use super::super::{categories, duplicates, franchise, items, order};
    use super::*;
    use crate::db;

    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES \
             (1, 'anime', 'One', 0, 0), (2, 'anime', 'Two', 0, 0)",
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (1, 'current', 0, 0), (2, 'current', 0, 0)",
            "INSERT INTO collections (id, mode, name, position, created_at, hidden) VALUES \
             (1, 'anime', 'Everyone', 0, 0, 0), (2, 'anime', 'Mine', 1, 0, 1)",
            "INSERT INTO collection_items (collection_id, series_id, position) VALUES (1, 1, 0), (1, 2, 1), (2, 2, 0)",
            "INSERT INTO favorites (mode, kind, ref, position, created_at) VALUES ('anime', 'series', 2, 0, 0)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        (dir, db)
    }

    async fn seen(db: &Db) -> (usize, Vec<(String, i64)>, usize) {
        let all = items::list(db, Mode::Anime, false).await.unwrap().len();
        let categories = categories::list(db, Mode::Anime, false).await.unwrap();
        let favorites = order::favorites(db, Mode::Anime, false).await.unwrap();
        let named = categories.into_iter().map(|one| (one.name, one.count));
        (all, named.collect(), favorites.len())
    }

    #[tokio::test]
    async fn out_of_every_list_until_it_is_shown() {
        let (_dir, db) = open().await;
        let all = vec![("Everyone".to_string(), 2), ("Mine".to_string(), 1)];
        // No PIN: nothing to ask for.
        assert!(!settle(&db, &LockService::held(false)).await.unwrap());
        assert_eq!(seen(&db).await, (2, all.clone(), 1));

        assert!(settle(&db, &LockService::held(true)).await.unwrap());
        assert!(!settle(&db, &LockService::held(true)).await.unwrap());
        assert_eq!(seen(&db).await, (1, vec![("Everyone".to_string(), 1)], 0));
        assert!(
            franchise::groups(&db, Mode::Anime, false)
                .await
                .unwrap()
                .is_empty()
        );
        assert!(
            duplicates::list(&db, Mode::Anime, false)
                .await
                .unwrap()
                .is_empty()
        );
        // What is done to a series still answers with it.
        assert!(items::one(&db, 2).await.unwrap().is_some());

        assert!(settle(&db, &LockService::held(false)).await.unwrap());
        assert_eq!(seen(&db).await, (2, all, 1));
    }

    #[tokio::test]
    async fn a_hidden_category_does_not_take_the_new_ones() {
        let (_dir, db) = open().await;
        let change = |hidden, takes_new| categories::CategoryChange {
            name: "Mine".into(),
            hidden,
            takes_new,
            ..Default::default()
        };
        let save = |change| categories::save(&db, Some(2), Mode::Anime, change);
        assert!(!save(change(None, Some(true))).await.unwrap().takes_new);
        let open = save(change(Some(false), Some(true))).await.unwrap();
        assert!(open.takes_new && !open.hidden);
        settle(&db, &LockService::held(true)).await.unwrap();
        // It goes out of sight, and the answer still says what it is.
        let gone = save(change(Some(true), None)).await.unwrap();
        assert!(gone.hidden && !gone.takes_new);
    }
}
