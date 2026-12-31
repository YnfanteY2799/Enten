//! Writing what a list says into the library.

use std::collections::HashMap;

use sqlx::SqliteConnection;

use super::{Entry, ListImported};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::library::edit::{plan_last, put_favorite};
use crate::library::filing::join_library;
use crate::library::items::ListStatus;
use crate::series::parts::Rules;
use crate::settings::Mode;
use crate::trackers::ids::{anilist_id_sql, mal_id_sql};

/// Entries that are written at once. The rest of the app gets its turn in between.
const AT_ONCE: usize = 50;
/// More than any series has.
const MOST_UNITS: u32 = 5000;

/// An entry of a list and the series it is.
#[derive(Debug, Clone)]
pub(in crate::library) struct Placed {
    pub series_id: i64,
    pub entry: Entry,
}

/// The local series of the entries that are known here, by either id. The others stay in the second list.
pub(in crate::library) async fn place(
    db: &Db,
    entries: Vec<Entry>,
) -> Result<(Vec<Placed>, Vec<Entry>), IpcError> {
    let rows: Vec<(i64, String, Option<i64>, Option<i64>)> = sqlx::query_as(concat!(
        "SELECT s.id, s.mode, ",
        anilist_id_sql!("s"),
        ", ",
        mal_id_sql!("s"),
        " FROM series s",
    ))
    .fetch_all(&db.reader)
    .await?;
    let (mut anilist, mut mal) = (HashMap::new(), HashMap::new());
    for (id, mode, anilist_id, mal_id) in rows {
        let mode = Mode::from_label(&mode) == Mode::Manga;
        anilist_id.map(|there| anilist.insert((mode, there), id));
        mal_id.map(|there| mal.insert((mode, there), id));
    }
    let (mut placed, mut unknown) = (Vec::new(), Vec::new());
    for entry in entries {
        let mode = entry.mode == Mode::Manga;
        let by_anilist = entry.anilist_id.map(|id| anilist.get(&(mode, id)));
        // An id AniList has settles it. The other one can be shared by two entries there.
        let found = by_anilist.unwrap_or_else(|| mal.get(&(mode, entry.mal_id?)));
        match found {
            Some(&series_id) => placed.push(Placed { series_id, entry }),
            None => unknown.push(entry),
        }
    }
    Ok((placed, unknown))
}

/// How many of these are in the library.
pub(in crate::library) async fn in_library(db: &Db, ids: &[i64]) -> Result<usize, IpcError> {
    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM library_items WHERE deleted_at IS NULL AND series_id IN ( \
           SELECT COALESCE((SELECT into_id FROM series_parts WHERE kind = 'merge' AND from_id = value), value) FROM json_each(?1))",
    )
    .bind(crate::db::json_ids(ids))
    .fetch_one(&db.reader)
    .await?;
    Ok(usize::try_from(count).unwrap_or_default())
}

/// `replace`: what the list says goes over what is there. What was watched stays watched either way.
pub(in crate::library) async fn put(
    db: &Db,
    placed: Vec<Placed>,
    replace: bool,
    each: impl Fn(usize),
) -> Result<ListImported, IpcError> {
    let mut done = ListImported::default();
    let mut count = 0;
    for some in placed.chunks(AT_ONCE) {
        let some = some.to_vec();
        count += some.len();
        let (added, changed, kept) = db
            .write(Priority::User, move |conn| {
                Box::pin(async move {
                    let rules = Rules::read(conn).await?;
                    let (mut added, mut changed, mut kept) = (0, 0, 0);
                    for one in some {
                        match put_one(conn, &rules, one, replace).await? {
                            Did::Added => added += 1,
                            Did::Changed => changed += 1,
                            Did::Kept => kept += 1,
                        }
                    }
                    Ok((added, changed, kept))
                })
            })
            .await?;
        done.added += added;
        done.changed += changed;
        done.kept += kept;
        each(count);
    }
    Ok(done)
}

enum Did {
    Added,
    Changed,
    Kept,
}

async fn put_one(
    conn: &mut SqliteConnection,
    rules: &Rules,
    Placed { series_id, entry }: Placed,
    replace: bool,
) -> Result<Did, sqlx::Error> {
    let now = now_ms();
    // Joined with another series here: its numbers go there, and the shelf of the whole is not for a part to say.
    let whole = rules.whole(series_id);
    let there: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM library_items WHERE series_id = ?1 AND deleted_at IS NULL)",
    )
    .bind(whole)
    .fetch_one(&mut *conn)
    .await?;
    if there && !replace {
        return Ok(Did::Kept);
    }
    join_library(conn, whole).await?;
    if whole == series_id {
        put_facts(conn, series_id, &entry, there, now).await?;
    }
    put_units(conn, rules, series_id, &entry, now).await?;
    Ok(if there { Did::Changed } else { Did::Added })
}

async fn put_facts(
    conn: &mut SqliteConnection,
    series_id: i64,
    entry: &Entry,
    there: bool,
    now: i64,
) -> Result<(), sqlx::Error> {
    let tags = serde_json::json!(entry.tags).to_string();
    let score = entry
        .score
        .filter(|score| score.is_finite() && *score > 0.0)
        .map(|score| score.min(10.0));
    // What the list does not say stays as it is.
    sqlx::query(
        "UPDATE library_items SET list_status = ?2, score = COALESCE(?3, score), started_at = COALESCE(?4, started_at), \
           completed_at = CASE WHEN ?2 = 'completed' THEN COALESCE(?5, completed_at) ELSE ?5 END, finish_by = COALESCE(?6, finish_by), \
           note = COALESCE(NULLIF(?7, ''), note), repeat_count = MAX(repeat_count, ?8), \
           tags = (SELECT json_group_array(value) FROM (SELECT value FROM json_each(tags) UNION SELECT value FROM json_each(?9))), \
           added_at = CASE WHEN ?10 THEN added_at ELSE COALESCE(?11, added_at) END, updated_at = ?12 \
         WHERE series_id = ?1",
    )
    .bind(series_id)
    .bind(entry.status.as_str())
    .bind(score)
    .bind(entry.started_at)
    .bind(entry.completed_at)
    .bind(entry.finish_by)
    .bind(entry.note.as_deref().map(|note| note.chars().take(2000).collect::<String>()))
    .bind(entry.repeats.clamp(0, 999))
    .bind(tags)
    .bind(there)
    .bind(entry.added_at)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    if entry.status == ListStatus::Planning {
        plan_last(conn, series_id).await?;
    }
    if let Some(title) = entry
        .title_user
        .as_deref()
        .map(str::trim)
        .filter(|title| !title.is_empty())
    {
        sqlx::query("UPDATE series SET title_user = ?2 WHERE id = ?1")
            .bind(series_id)
            .bind(title)
            .execute(&mut *conn)
            .await?;
    }
    if entry.favorite {
        put_favorite(conn, entry.mode, series_id, true).await?;
    }
    for name in entry
        .categories
        .iter()
        .map(|name| name.trim())
        .filter(|name| !name.is_empty())
    {
        // One that is there is used, and up to forty are made.
        sqlx::query(
            "INSERT INTO collections (mode, name, position, created_at) \
             SELECT ?1, ?2, COALESCE(MAX(position) + 1, 0), ?3 FROM collections WHERE mode = ?1 \
             HAVING COUNT(*) < 40 AND NOT EXISTS (SELECT 1 FROM collections WHERE mode = ?1 AND name = ?2)",
        )
        .bind(entry.mode.as_str())
        .bind(name)
        .bind(now)
        .execute(&mut *conn)
        .await?;
        sqlx::query(
            "INSERT OR IGNORE INTO collection_items (collection_id, series_id, position) \
             SELECT c.id, ?3, (SELECT COALESCE(MAX(position) + 1, 0) FROM collection_items WHERE collection_id = c.id) \
             FROM collections c WHERE c.mode = ?1 AND c.name = ?2",
        )
        .bind(entry.mode.as_str())
        .bind(name)
        .bind(series_id)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

async fn put_units(
    conn: &mut SqliteConnection,
    rules: &Rules,
    series_id: i64,
    entry: &Entry,
    now: i64,
) -> Result<(), sqlx::Error> {
    let main = if entry.mode == Mode::Manga {
        "chapter"
    } else {
        "episode"
    };
    let mut units: Vec<(&str, f64, Option<i64>)> = entry
        .watched
        .iter()
        .filter(|one| one.number.is_finite() && one.number >= 0.0)
        .filter(|one| match one.kind.as_str() {
            "volume" => entry.mode == Mode::Manga,
            "special" => true,
            kind => kind == main,
        })
        .map(|one| (one.kind.as_str(), one.number, one.at))
        .collect();
    if units.is_empty() {
        let first =
            |kind, count: u32| (1..=count.min(MOST_UNITS)).map(move |n| (kind, f64::from(n), None));
        units.extend(first(main, entry.done));
        if entry.mode == Mode::Manga {
            units.extend(first("volume", entry.done_volumes));
        }
    }
    for (kind, number, at) in units {
        let (series_id, shift) = rules.land(series_id, Some((kind, number)));
        let at = at.or(entry.completed_at).unwrap_or(now);
        sqlx::query(
            "INSERT INTO units (series_id, kind, number) VALUES (?1, ?2, ?3) ON CONFLICT (series_id, kind, number) DO NOTHING",
        )
        .bind(series_id)
        .bind(kind)
        .bind(number + shift as f64)
        .execute(&mut *conn)
        .await?;
        sqlx::query(
            "INSERT INTO progress (unit_id, fraction, completed, completed_at, updated_at) \
             SELECT id, 1, 1, ?4, ?4 FROM units WHERE series_id = ?1 AND kind = ?2 AND number = ?3 \
             ON CONFLICT (unit_id) DO UPDATE SET fraction = 1, completed = 1, completed_at = excluded.completed_at, \
               position_s = NULL, page = NULL, updated_at = excluded.updated_at WHERE completed = 0",
        )
        .bind(series_id)
        .bind(kind)
        .bind(number + shift as f64)
        .bind(at)
        .execute(&mut *conn)
        .await?;
    }
    for one in &entry.times {
        let Some(at) = one.at.filter(|at| (0..=now).contains(at)) else {
            continue;
        };
        // One that is not known was not watched here either, and a time that is there is not a second one.
        let (series_id, shift) = rules.land(series_id, Some((&one.kind, one.number)));
        sqlx::query(
            "INSERT INTO history (unit_id, series_id, event, at) SELECT u.id, u.series_id, 'completed', ?4 FROM units u \
             WHERE u.series_id = ?1 AND u.kind = ?2 AND u.number = ?3 AND NOT EXISTS ( \
               SELECT 1 FROM history h WHERE h.unit_id = u.id AND h.event = 'completed' AND h.at = ?4 AND h.deleted_at IS NULL)",
        )
        .bind(series_id)
        .bind(&one.kind)
        .bind(one.number + shift as f64)
        .bind(at)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}
