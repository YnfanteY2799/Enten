//! What the Library filters by and a search does not ask for: AniList's score, the minutes of an episode and who wrote a
//! manga (`library.md` §6.6). The Series page keeps them in `$.detail`; for the series whose page was never opened they
//! are asked here, many in one request, and kept in `$.facts`.

use std::time::{Duration, Instant};

use parking_lot::Mutex;
use serde::Serialize;
use sqlx::Row;

use super::SeriesMatcher;
use super::detail::author_of;
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;
use crate::trackers::anilist::AniFacts;
use crate::trackers::ids::anilist_id_sql;

/// AniList gives a page of this many at most.
pub(super) const PER_REQUEST: usize = 50;
/// A score moves slowly.
const FRESH_MS: i64 = 30 * 24 * 60 * 60 * 1000;
/// After AniList did not answer, it is left alone for this long.
const RETRY: Duration = Duration::from_secs(10 * 60);

/// `$.facts` in `series.metadata_json`. Also kept for a series AniList does not have, so that it is not asked again and again.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Facts {
    pub at: i64,
    pub score: Option<i64>,
    pub author: Option<String>,
}

#[derive(Debug, Clone, Copy, Default)]
struct Turn {
    busy: bool,
    failed: Option<Instant>,
}

/// One question at a time for each mode.
#[derive(Default)]
pub struct Turns(Mutex<[Turn; 2]>);

impl Turns {
    /// `None` while it is asking already, or shortly after AniList did not answer.
    pub(super) fn turn(&self, mode: Mode) -> Option<Asking<'_>> {
        self.begin(mode).then_some(Asking {
            turns: self,
            mode,
            answered: false,
        })
    }

    fn begin(&self, mode: Mode) -> bool {
        let mut turns = self.0.lock();
        let turn = &mut turns[usize::from(mode == Mode::Manga)];
        if turn.busy || turn.failed.is_some_and(|at| at.elapsed() < RETRY) {
            return false;
        }
        turn.busy = true;
        true
    }

    fn end(&self, mode: Mode, answered: bool) {
        self.0.lock()[usize::from(mode == Mode::Manga)] = Turn {
            busy: false,
            failed: (!answered).then(Instant::now),
        };
    }
}

/// Ends the turn when it is dropped too, so that a stop halfway never leaves a mode busy for ever.
pub(super) struct Asking<'a> {
    turns: &'a Turns,
    mode: Mode,
    answered: bool,
}

impl Asking<'_> {
    pub(super) fn answered(&mut self) {
        self.answered = true;
    }
}

impl Drop for Asking<'_> {
    fn drop(&mut self) {
        self.turns.end(self.mode, self.answered);
    }
}

impl SeriesMatcher {
    /// Asks AniList for what the library of `mode` does not know yet. `each` is called with the series of every answer.
    /// Does nothing while it is asking already, or shortly after AniList did not answer.
    pub async fn fill_facts(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        each: impl Fn(&[i64]),
    ) -> Result<(), IpcError> {
        let Some(mut asking) = self.facts.turn(mode) else {
            return Ok(());
        };
        for some in missing(db, mode, now_ms()).await?.chunks(PER_REQUEST) {
            let ids: Vec<i64> = some.iter().map(|&(_, anilist_id)| anilist_id).collect();
            let found = self.anilist.facts(client, mode, &ids).await?;
            keep(db, some.to_vec(), found).await?;
            let changed: Vec<i64> = some.iter().map(|&(id, _)| id).collect();
            each(&changed);
        }
        asking.answered();
        Ok(())
    }
}

/// The series of the library, and their AniList ids, that neither the Series page nor this knows about.
async fn missing(db: &Db, mode: Mode, now: i64) -> Result<Vec<(i64, i64)>, IpcError> {
    let rows = sqlx::query(
        concat!(
            "SELECT s.id, ",
            anilist_id_sql!("s"),
            " AS anilist_id FROM library_items li JOIN series s ON s.id = li.series_id \
         WHERE li.deleted_at IS NULL AND s.mode = ?1 AND ",
            anilist_id_sql!("s"),
            " IS NOT NULL \
           AND MAX(COALESCE(json_extract(s.metadata_json, '$.detail.at'), 0), COALESCE(json_extract(s.metadata_json, '$.facts.at'), 0)) < ?2 \
         ORDER BY s.id",
        ),
    )
    .bind(mode.as_str())
    .bind(now - FRESH_MS)
    .fetch_all(&db.reader)
    .await?;
    rows.iter()
        .map(|row| Ok((row.try_get("id")?, row.try_get("anilist_id")?)))
        .collect::<Result<_, sqlx::Error>>()
        .map_err(IpcError::from)
}

async fn keep(db: &Db, asked: Vec<(i64, i64)>, found: Vec<AniFacts>) -> Result<(), IpcError> {
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            let at = now_ms();
            for (id, anilist_id) in asked {
                let one = found.iter().find(|one| one.id == anilist_id);
                let facts = Facts {
                    at,
                    score: one.and_then(|one| one.average_score),
                    author: one.and_then(|one| author_of(one.staff.as_ref())),
                };
                sqlx::query(
                    "UPDATE series SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.facts', json(?2)) WHERE id = ?1",
                )
                .bind(id)
                .bind(serde_json::to_string(&facts).unwrap_or_else(|_| "{}".into()))
                .execute(&mut *conn)
                .await?;
                if let Some(minutes) = one.and_then(|one| one.duration).filter(|&minutes| minutes > 0) {
                    // A file that was read knows better.
                    sqlx::query(
                        "UPDATE units SET duration_s = ?2 WHERE series_id = ?1 AND kind = 'episode' AND duration_s IS NULL",
                    )
                    .bind(id)
                    .bind(minutes * 60)
                    .execute(&mut *conn)
                    .await?;
                }
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    #[tokio::test]
    async fn only_what_is_not_known_is_asked_and_kept_once() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let now = now_ms();
        db.write(Priority::User, move |conn| {
            Box::pin(async move {
                let opened = format!("{{\"detail\":{{\"at\":{now},\"score\":90}}}}");
                sqlx::query("INSERT INTO series (id, mode, anilist_id, title_romaji, metadata_json, created_at, updated_at) VALUES \
                             (1, 'anime', 11, 'Never opened', '{\"genres\":[\"Drama\"]}', 0, 0), (2, 'anime', 12, 'Opened', ?1, 0, 0), \
                             (3, 'anime', NULL, 'Not on AniList', NULL, 0, 0), (4, 'manga', 14, 'Other mode', NULL, 0, 0), \
                             (5, 'anime', 15, 'Gone from AniList', NULL, 0, 0), (6, 'anime', 16, 'Not in the library', NULL, 0, 0)")
                    .bind(opened)
                    .execute(&mut *conn)
                    .await?;
                sqlx::query(crate::trackers::ids::FROM_COLUMNS).execute(&mut *conn).await?;
                sqlx::query("INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 0, 0), (2, 0, 0), (3, 0, 0), (4, 0, 0), (5, 0, 0)")
                    .execute(&mut *conn)
                    .await?;
                sqlx::query("INSERT INTO units (series_id, kind, number, duration_s) VALUES (1, 'episode', 1, 1500), (1, 'episode', 2, NULL)")
                    .execute(&mut *conn)
                    .await?;
                Ok(())
            })
        })
        .await
        .unwrap();

        let asked = missing(&db, Mode::Anime, now).await.unwrap();
        assert_eq!(asked, [(1, 11), (5, 15)]);
        let answer = AniFacts {
            id: 11,
            average_score: Some(84),
            duration: Some(24),
            staff: None,
        };
        keep(&db, asked, vec![answer]).await.unwrap();
        assert!(missing(&db, Mode::Anime, now).await.unwrap().is_empty());
        // A month later it is asked again.
        let later = now_ms() + FRESH_MS + 1;
        assert_eq!(missing(&db, Mode::Anime, later).await.unwrap().len(), 3);

        let kept: (i64, String) = sqlx::query_as(
            "SELECT json_extract(metadata_json, '$.facts.score'), json_extract(metadata_json, '$.genres[0]') FROM series WHERE id = 1",
        )
        .fetch_one(&db.reader)
        .await
        .unwrap();
        assert_eq!(kept, (84, "Drama".to_string()));
        let lengths: Vec<(i64,)> =
            sqlx::query_as("SELECT duration_s FROM units WHERE series_id = 1 ORDER BY number")
                .fetch_all(&db.reader)
                .await
                .unwrap();
        assert_eq!(lengths, [(1500,), (1440,)]);
    }

    #[test]
    fn a_mode_asks_once_at_a_time_and_rests_after_a_failure() {
        let turns = Turns::default();
        assert!(turns.begin(Mode::Anime));
        assert!(!turns.begin(Mode::Anime));
        assert!(
            turns.begin(Mode::Manga),
            "the modes do not wait for each other"
        );
        turns.end(Mode::Anime, true);
        assert!(turns.begin(Mode::Anime));
        turns.end(Mode::Anime, false);
        assert!(!turns.begin(Mode::Anime));
    }
}
