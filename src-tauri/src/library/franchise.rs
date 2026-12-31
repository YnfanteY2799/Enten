//! Seasons as one card, and the watch order (D-88 16). What belongs together is in `series::relations`; this puts the
//! library and the user's own order on it.

use std::collections::{HashMap, HashSet};

use serde::Serialize;

use super::edit::wrong;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::series::relations::{Graph, Part, Tie, media_of};
use crate::series::{SeriesCard, card_of, covers, series_columns};
use crate::settings::Mode;
use crate::trackers::ids::{anilist_id_sql, series_of_anilist_sql};

/// `franchise_groups`: series of the library that are one story, in order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Franchise {
    /// The series that has been known here the longest.
    pub id: i64,
    /// What the first part is called.
    pub title: String,
    pub series_ids: Vec<i64>,
}

/// `StoryPart` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoryPart {
    /// Who it is in the story, which is AniList's whoever the main tracker is.
    pub anilist_id: i64,
    /// AniList's word for it, next to the part that leads to it. Empty for the series itself.
    pub relation: String,
    pub series: SeriesCard,
    /// A spin-off, another version, or one the user keeps apart. They come after the others.
    pub apart: bool,
}

/// What `franchise_set` changes.
#[derive(Debug, Clone, Default)]
pub struct StoryChange {
    pub apart: Option<bool>,
    /// AniList's ids in the user's order. `Some(None)` is by date again.
    pub order: Option<Option<Vec<i64>>>,
}

pub(super) async fn groups(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<Franchise>, IpcError> {
    let mine: Vec<(i64, i64, String)> = sqlx::query_as(
        concat!(
            "SELECT ",
            anilist_id_sql!("s"),
            ", s.id, COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) \
         FROM library_items li JOIN series s ON s.id = li.series_id \
         WHERE li.deleted_at IS NULL AND s.mode = ?1 AND ",
            anilist_id_sql!("s"),
            " IS NOT NULL \
           AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled) ORDER BY s.id",
        ),
    )
    .bind(mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    let graph = Graph::load(db, mode).await?;
    let known: HashMap<i64, (i64, &str)> = mine
        .iter()
        .map(|(there, id, title)| (*there, (*id, title.as_str())))
        .collect();
    let mut seen = HashSet::new();
    let mut found = Vec::new();
    for (there, id, _) in &mine {
        if seen.contains(there) {
            continue;
        }
        let story = graph.story(*there);
        let parts = story.iter().filter(|part| part.tie == Tie::Story);
        let mut here: Vec<i64> = parts
            .map(|part| part.anilist_id)
            .filter(|part| known.contains_key(part))
            .collect();
        seen.extend(here.iter().copied());
        here.retain(|&part| !graph.pref(part).apart);
        if here.len() < 2 {
            continue;
        }
        graph.arrange(&mut here);
        let parts: Vec<(i64, &str)> = here
            .iter()
            .filter_map(|part| known.get(part))
            .copied()
            .collect();
        found.push(Franchise {
            id: parts.iter().map(|&(id, _)| id).min().unwrap_or(*id),
            title: parts
                .first()
                .map(|&(_, title)| title.to_string())
                .unwrap_or_default(),
            series_ids: parts.iter().map(|&(id, _)| id).collect(),
        });
    }
    Ok(found)
}

/// The whole story of a series in the order to watch it, then what is apart from it, both also with parts that are not
/// in the library. Empty when AniList knows no other part.
pub(super) async fn story(
    db: &Db,
    mode: Mode,
    anilist_id: i64,
    hide18: bool,
) -> Result<Vec<StoryPart>, IpcError> {
    let graph = Graph::load(db, mode).await?;
    let (line, apart) = line_of(&graph, anilist_id);
    if line.len() < 2 {
        return Ok(Vec::new());
    }
    let ids: Vec<i64> = line
        .iter()
        .chain(&apart)
        .map(|part| part.anilist_id)
        .collect();
    let mut media = media_of(db, &ids).await?;
    let mut mine: HashMap<i64, SeriesCard> = sqlx::query(concat!(
        "SELECT ",
        series_columns!(),
        " FROM series s WHERE s.mode = ?1 AND s.id IN ",
        series_of_anilist_sql!("?2"),
    ))
    .bind(mode.as_str())
    .bind(json_ids(&ids))
    .fetch_all(&db.reader)
    .await?
    .iter()
    .filter_map(|row| {
        card_of(row, db.main())
            .map(|card| Some((card.anilist_id()?, card)))
            .transpose()
    })
    .collect::<Result<_, _>>()?;
    let mut parts: Vec<StoryPart> = Vec::new();
    for (part, is_apart) in line
        .into_iter()
        .map(|part| (part, false))
        .chain(apart.into_iter().map(|part| (part, true)))
    {
        let there = media.remove(&part.anilist_id);
        let myself = part.anilist_id == anilist_id;
        if hide18 && !myself && there.as_ref().is_some_and(|media| media.is_adult) {
            continue;
        }
        let year = there
            .as_ref()
            .and_then(|media| Some(i64::from(media.start_date?.year?)));
        let card = mine
            .remove(&part.anilist_id)
            .or_else(|| there.map(|media| SeriesCard::from_media(&media, None)));
        // AniList named it once and has it no more.
        let Some(mut series) = card.filter(|card| !card.title.is_empty()) else {
            continue;
        };
        // AniList has no season for a manga, and none for many films.
        series.year = series.year.or(year);
        parts.push(StoryPart {
            anilist_id: part.anilist_id,
            relation: part.relation,
            series,
            apart: is_apart,
        });
    }
    if parts.iter().filter(|part| !part.apart).count() < 2 {
        return Ok(Vec::new());
    }
    covers::dress(db, mode, parts.iter_mut().map(|part| &mut part.series)).await?;
    Ok(parts)
}

/// The parts of a story in order, and what is apart from it by date. The series itself is always a part.
fn line_of(graph: &Graph, anilist_id: i64) -> (Vec<Part>, Vec<Part>) {
    let (line, apart): (Vec<Part>, Vec<Part>) =
        graph.story(anilist_id).into_iter().partition(|part| {
            let kept = part.anilist_id != anilist_id && graph.pref(part.anilist_id).apart;
            part.tie == Tie::Story && !kept
        });
    (in_order(graph, line), in_order(graph, apart))
}

fn in_order(graph: &Graph, parts: Vec<Part>) -> Vec<Part> {
    let mut ids: Vec<i64> = parts.iter().map(|part| part.anilist_id).collect();
    graph.arrange(&mut ids);
    let mut by_id: HashMap<i64, Part> = parts
        .into_iter()
        .map(|part| (part.anilist_id, part))
        .collect();
    ids.iter().filter_map(|id| by_id.remove(id)).collect()
}

/// `franchise_set`. Says the mode of the series.
pub(super) async fn set(db: &Db, series_id: i64, change: StoryChange) -> Result<Mode, IpcError> {
    let found: Option<(String, Option<i64>)> = sqlx::query_as(concat!(
        "SELECT s.mode, ",
        anilist_id_sql!("s"),
        " FROM series s WHERE s.id = ?1",
    ))
    .bind(series_id)
    .fetch_optional(&db.reader)
    .await?;
    let (mode, anilist_id) =
        found.ok_or_else(|| IpcError::new("not_found", "that series is not known"))?;
    let mode = Mode::from_label(&mode);
    let anilist_id =
        anilist_id.ok_or_else(|| wrong("a series that is not on AniList has no story"))?;
    let mut line: Vec<i64> = Vec::new();
    if let Some(order) = &change.order {
        let graph = Graph::load(db, mode).await?;
        line = line_of(&graph, anilist_id)
            .0
            .iter()
            .map(|part| part.anilist_id)
            .collect();
        let wanted = order.as_deref().unwrap_or_default();
        let once: HashSet<&i64> = wanted.iter().collect();
        if once.len() != wanted.len() || wanted.iter().any(|id| !line.contains(id)) {
            return Err(wrong("the order names something that is not of this story"));
        }
    }
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            if let Some(apart) = change.apart {
                sqlx::query("INSERT INTO franchise_prefs (anilist_id, apart) VALUES (?1, ?2) ON CONFLICT (anilist_id) DO UPDATE SET apart = excluded.apart")
                    .bind(anilist_id)
                    .bind(apart)
                    .execute(&mut *conn)
                    .await?;
            }
            if let Some(order) = change.order {
                sqlx::query("UPDATE franchise_prefs SET position = NULL WHERE anilist_id IN (SELECT value FROM json_each(?1))")
                    .bind(json_ids(&line))
                    .execute(&mut *conn)
                    .await?;
                for (position, id) in (0i64..).zip(order.unwrap_or_default()) {
                    sqlx::query("INSERT INTO franchise_prefs (anilist_id, position) VALUES (?1, ?2) ON CONFLICT (anilist_id) DO UPDATE SET position = excluded.position")
                        .bind(id)
                        .bind(position)
                        .execute(&mut *conn)
                        .await?;
                }
            }
            sqlx::query("DELETE FROM franchise_prefs WHERE position IS NULL AND apart = 0")
                .execute(&mut *conn)
                .await?;
            Ok(())
        })
    })
    .await?;
    Ok(mode)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::library::items;

    /// Series 1 to 4 are a first season, a film, a second season and a spin-off; 5 is another story. 3 is not in the
    /// library, and 15 (AniList's id) is a third season nobody here knows.
    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, anilist_id, title_romaji, title_user, season_year, metadata_json, created_at, updated_at) VALUES \
             (1, 'anime', 11, 'One', NULL, 2010, NULL, 0, 0), (2, 'anime', 12, 'Film', 'My film', 2011, NULL, 0, 0), \
             (3, 'anime', 13, 'Two', NULL, 2012, NULL, 0, 0), (4, 'anime', 14, 'Aside', NULL, 2013, NULL, 0, 0), \
             (5, 'anime', 20, 'Other', NULL, 2010, NULL, 0, 0), (6, 'anime', NULL, 'Not on AniList', NULL, 2010, NULL, 0, 0)",
            crate::trackers::ids::FROM_COLUMNS,
            "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 0, 0), (2, 0, 0), (4, 0, 0), (5, 0, 0), (6, 0, 0)",
            "INSERT INTO relation_nodes (anilist_id, mode, media, asked_at) VALUES \
             (11, 'anime', '{\"id\":11,\"startDate\":{\"year\":2010}}', 1), (12, 'anime', '{\"id\":12,\"startDate\":{\"year\":2011}}', 1), \
             (13, 'anime', '{\"id\":13,\"startDate\":{\"year\":2012}}', 1), (14, 'anime', '{\"id\":14}', 1), \
             (15, 'anime', '{\"id\":15,\"title\":{\"romaji\":\"Three\"},\"startDate\":{\"year\":2014},\"isAdult\":true}', NULL)",
            "INSERT INTO relation_edges (from_anilist_id, to_anilist_id, relation_type) VALUES \
             (11, 12, 'SIDE_STORY'), (11, 13, 'SEQUEL'), (13, 15, 'SEQUEL'), (11, 14, 'SPIN_OFF')",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        (dir, db)
    }

    fn names(parts: &[StoryPart]) -> Vec<(&str, bool)> {
        let name = |part: &StoryPart| (part.series.anilist_id().unwrap(), part.apart);
        parts
            .iter()
            .map(|part| {
                let (id, apart) = name(part);
                let short = match id {
                    11 => "one",
                    12 => "film",
                    13 => "two",
                    14 => "aside",
                    15 => "three",
                    _ => "?",
                };
                (short, apart)
            })
            .collect()
    }

    fn apart(apart: bool) -> StoryChange {
        StoryChange {
            apart: Some(apart),
            order: None,
        }
    }

    fn order(order: Option<Vec<i64>>) -> StoryChange {
        StoryChange {
            apart: None,
            order: Some(order),
        }
    }

    #[tokio::test]
    async fn the_parts_in_the_library_are_one_group_until_one_is_kept_apart() {
        let (_dir, db) = open().await;
        let group = Franchise {
            id: 1,
            title: "One".into(),
            series_ids: vec![1, 2],
        };
        assert_eq!(groups(&db, Mode::Anime, false).await.unwrap(), [group]);
        assert!(groups(&db, Mode::Manga, false).await.unwrap().is_empty());

        db.execute(
            Priority::User,
            sqlx::query(
                "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (3, 0, 0)",
            ),
        )
        .await
        .unwrap();
        let ids = async |db: &Db| {
            let groups = groups(db, Mode::Anime, false).await.unwrap();
            groups
                .into_iter()
                .map(|one| one.series_ids)
                .collect::<Vec<_>>()
        };
        assert_eq!(ids(&db).await, [vec![1, 2, 3]]);
        // The one in the middle leaves, and the others stay together.
        assert_eq!(set(&db, 1, apart(true)).await.unwrap(), Mode::Anime);
        assert_eq!(ids(&db).await, [vec![2, 3]]);
        let item = items::one(&db, 1).await.unwrap().unwrap();
        assert!(item.apart);
        set(&db, 1, apart(false)).await.unwrap();
        assert_eq!(ids(&db).await, [vec![1, 2, 3]]);
        let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM franchise_prefs")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(left, 0);
    }

    #[tokio::test]
    async fn the_story_has_the_parts_that_are_not_here_and_the_spin_offs_last() {
        let (_dir, db) = open().await;
        let all = story(&db, Mode::Anime, 11, false).await.unwrap();
        assert_eq!(
            names(&all),
            [
                ("one", false),
                ("film", false),
                ("two", false),
                ("three", false),
                ("aside", true)
            ]
        );
        assert_eq!(all[1].series.title, "My film");
        assert_eq!(
            (all[3].series.series_id, all[3].series.year),
            (None, Some(2014))
        );
        // Adult parts are hidden, and what follows them is not lost.
        let clean = story(&db, Mode::Anime, 12, true).await.unwrap();
        assert_eq!(
            names(&clean),
            [
                ("one", false),
                ("film", false),
                ("two", false),
                ("aside", true)
            ]
        );
        assert!(
            story(&db, Mode::Anime, 20, false).await.unwrap().is_empty(),
            "alone"
        );

        set(&db, 2, apart(true)).await.unwrap();
        let without = story(&db, Mode::Anime, 11, false).await.unwrap();
        assert_eq!(names(&without)[3..], [("film", true), ("aside", true)]);
        // On its own page it is still in its place.
        let own = story(&db, Mode::Anime, 12, false).await.unwrap();
        assert_eq!(names(&own)[1], ("film", false));
    }

    #[tokio::test]
    async fn the_users_order_is_kept_and_only_takes_parts_of_the_story() {
        let (_dir, db) = open().await;
        set(&db, 1, order(Some(vec![13, 11, 12, 15])))
            .await
            .unwrap();
        let mine = story(&db, Mode::Anime, 12, false).await.unwrap();
        assert_eq!(
            names(&mine)[..4],
            [
                ("two", false),
                ("one", false),
                ("film", false),
                ("three", false)
            ]
        );
        let group = groups(&db, Mode::Anime, false).await.unwrap();
        assert_eq!(group[0].series_ids, [1, 2]);
        for odd in [vec![11, 11], vec![11, 14], vec![20]] {
            let refused = set(&db, 1, order(Some(odd))).await.unwrap_err();
            assert_eq!(refused.code, "invalid_args");
        }
        // By date again, from any part.
        set(&db, 2, order(None)).await.unwrap();
        let dated = story(&db, Mode::Anime, 11, false).await.unwrap();
        assert_eq!(names(&dated)[0], ("one", false));
        let code = |refused: Result<Mode, IpcError>| refused.unwrap_err().code;
        assert_eq!(code(set(&db, 6, apart(true)).await), "invalid_args");
        assert_eq!(code(set(&db, 99, apart(true)).await), "not_found");
    }
}
