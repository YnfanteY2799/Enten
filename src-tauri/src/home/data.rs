use sqlx::Row;
use sqlx::sqlite::SqliteRow;

use super::persist;
use super::types::{CachedPayload, HomeBlockItem, HomeBlockPayload, HomeBlockType, HomeUnit};
use crate::clock::now_ms;
use crate::db::Db;
use crate::error::{IpcError, db_err};
use crate::settings::Mode;

fn ttl_ms(kind: HomeBlockType) -> i64 {
    match kind {
        HomeBlockType::RecentlyDownloaded | HomeBlockType::Continue | HomeBlockType::Hero => 30_000,
        HomeBlockType::FollowedNew | HomeBlockType::AiringToday | HomeBlockType::SourceLatest => {
            15 * 60_000
        }
        _ => 30 * 60_000,
    }
}

fn empty_payload(block_id: &str, reason: &str, fetched_at: i64) -> HomeBlockPayload {
    HomeBlockPayload {
        block_id: block_id.to_string(),
        stale: false,
        fetched_at,
        items: Vec::new(),
        empty_reason: Some(reason.into()),
        error: None,
    }
}

fn from_cache(
    block_id: &str,
    fetched_at: i64,
    expires_at: i64,
    cached: CachedPayload,
    now: i64,
) -> HomeBlockPayload {
    HomeBlockPayload {
        block_id: block_id.to_string(),
        stale: now > expires_at,
        fetched_at,
        items: cached.items,
        empty_reason: cached.empty_reason,
        error: cached.error,
    }
}

/// A card for a series, from a row with `series_id`, `title` and `poster`.
fn series_item(
    row: &SqliteRow,
    subtitle: Option<String>,
    unit: Option<HomeUnit>,
) -> Option<HomeBlockItem> {
    Some(HomeBlockItem {
        series_id: Some(row.try_get("series_id").ok()?),
        source_id: None,
        title: row.try_get("title").ok()?,
        subtitle,
        poster: row.try_get("poster").ok()?,
        magnet: None,
        infohash: None,
        safety_badge: None,
        unit,
    })
}

/// `#5` when the row knows which unit airs next.
fn next_unit(row: &SqliteRow) -> Option<String> {
    // Read as an `Option`: a plain f64 turns an empty column into 0.
    let number: Option<f64> = row.try_get("next_unit").ok()?;
    number.map(|number| format!("#{number}"))
}

async fn continue_items(db: &Db, mode: Mode, limit: u32) -> Result<Vec<HomeBlockItem>, IpcError> {
    let mut conn = db.reader.acquire().await.map_err(db_err)?;
    // One row per series. With a lone MAX, SQLite takes the other columns from the row that has it: the unit touched last.
    let rows = sqlx::query(
        "SELECT s.id AS series_id, \
                COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title, \
                s.cover_url AS poster, \
                p.fraction AS fraction, u.kind AS unit_kind, u.number AS unit_number, \
                MAX(p.updated_at) AS last_at \
         FROM library_items li \
         JOIN series s ON s.id = li.series_id \
         JOIN units u ON u.series_id = s.id \
         JOIN progress p ON p.unit_id = u.id \
         WHERE s.mode = ? AND li.deleted_at IS NULL AND li.list_status = 'current' \
           AND p.completed = 0 AND p.fraction > 0 \
         GROUP BY s.id \
         ORDER BY last_at DESC \
         LIMIT ?",
    )
    .bind(mode.as_str())
    .bind(limit as i64)
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;

    Ok(rows
        .iter()
        .filter_map(|row| {
            let fraction: f64 = row.try_get("fraction").unwrap_or(0.0);
            let percent = format!("{}%", (fraction * 100.0).round() as i64);
            let unit = row
                .try_get("unit_kind")
                .ok()
                .zip(row.try_get("unit_number").ok())
                .map(|(kind, number)| HomeUnit { kind, number });
            series_item(row, Some(percent), unit)
        })
        .collect())
}

async fn recently_downloaded(
    db: &Db,
    mode: Mode,
    limit: u32,
) -> Result<Vec<HomeBlockItem>, IpcError> {
    let mut conn = db.reader.acquire().await.map_err(db_err)?;
    let rows = sqlx::query(
        "SELECT name, infohash, magnet, completed_at \
         FROM torrents \
         WHERE mode = ? AND state IN ('completed', 'seeding') \
         ORDER BY COALESCE(completed_at, added_at) DESC \
         LIMIT ?",
    )
    .bind(mode.as_str())
    .bind(limit as i64)
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;

    Ok(rows
        .iter()
        .filter_map(|row| {
            let title: String = row.try_get("name").ok()?;
            let infohash: String = row.try_get("infohash").ok()?;
            let magnet: Option<String> = row.try_get("magnet").ok()?;
            Some(HomeBlockItem {
                series_id: None,
                source_id: None,
                title,
                subtitle: None,
                poster: None,
                magnet,
                infohash: Some(infohash),
                safety_badge: Some("unchecked".into()),
                unit: None,
            })
        })
        .collect())
}

async fn hero_items(db: &Db, mode: Mode, limit: u32) -> Result<Vec<HomeBlockItem>, IpcError> {
    // Spotlight: prefer continue, then recently downloaded.
    let mut items = continue_items(db, mode, limit).await?;
    if items.len() < limit as usize {
        let extra = recently_downloaded(db, mode, limit).await?;
        for item in extra {
            if items.len() >= limit as usize {
                break;
            }
            if items.iter().any(|i| i.title == item.title) {
                continue;
            }
            items.push(item);
        }
    }
    Ok(items)
}

async fn followed_new(db: &Db, mode: Mode, limit: u32) -> Result<Vec<HomeBlockItem>, IpcError> {
    let mut conn = db.reader.acquire().await.map_err(db_err)?;
    // Followed series with a recent unit air date (last 14 days) or next airing soon.
    let now = now_ms();
    let since = now - 14 * 24 * 60 * 60 * 1000;
    let rows = sqlx::query(
        "SELECT s.id AS series_id, \
                COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title, \
                s.cover_url AS poster, \
                s.next_airing_unit AS next_unit \
         FROM follow_rules fr \
         JOIN series s ON s.id = fr.series_id \
         WHERE s.mode = ? AND fr.enabled = 1 AND fr.deleted_at IS NULL \
           AND (s.next_airing_at IS NOT NULL OR EXISTS ( \
                 SELECT 1 FROM units u WHERE u.series_id = s.id AND u.aired_at >= ? \
               )) \
         ORDER BY COALESCE(s.next_airing_at, 0) DESC \
         LIMIT ?",
    )
    .bind(mode.as_str())
    .bind(since)
    .bind(limit as i64)
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;

    Ok(rows
        .iter()
        .filter_map(|row| series_item(row, next_unit(row), None))
        .collect())
}

/// Start of `now`'s calendar day and of the next one, in ms. The zone of `now` decides the day.
fn day_bounds<Tz: chrono::TimeZone>(now: &chrono::DateTime<Tz>) -> (i64, i64) {
    let today = now.date_naive();
    let start_of = |day: chrono::NaiveDate| {
        // A clock change can skip midnight: the day then starts an hour later.
        (0..3)
            .filter_map(|hour| day.and_hms_opt(hour, 0, 0))
            .find_map(|time| now.timezone().from_local_datetime(&time).earliest())
            .map_or_else(|| now.timestamp_millis(), |time| time.timestamp_millis())
    };
    (start_of(today), start_of(today.succ_opt().unwrap_or(today)))
}

async fn airing_today(db: &Db, mode: Mode, limit: u32) -> Result<Vec<HomeBlockItem>, IpcError> {
    let mut conn = db.reader.acquire().await.map_err(db_err)?;
    let (start, end) = day_bounds(&chrono::Local::now());
    let rows = sqlx::query(
        "SELECT s.id AS series_id, \
                COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) AS title, \
                s.cover_url AS poster, \
                s.next_airing_unit AS next_unit \
         FROM series s \
         WHERE s.mode = ? AND s.next_airing_at IS NOT NULL \
           AND s.next_airing_at >= ? AND s.next_airing_at < ? \
           AND (EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL) \
                OR EXISTS (SELECT 1 FROM follow_rules fr WHERE fr.series_id = s.id AND fr.enabled = 1 AND fr.deleted_at IS NULL)) \
         ORDER BY s.next_airing_at ASC \
         LIMIT ?",
    )
    .bind(mode.as_str())
    .bind(start)
    .bind(end)
    .bind(limit as i64)
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;

    Ok(rows
        .iter()
        .filter_map(|row| series_item(row, next_unit(row), None))
        .collect())
}

/// Resolve items for one block, honouring cache unless `refresh`.
pub async fn block_data(
    db: &Db,
    mode: Mode,
    block_id: &str,
    refresh: bool,
) -> Result<HomeBlockPayload, IpcError> {
    let block = persist::get_block(db, mode, block_id).await?;
    let now = now_ms();

    if block.type_.is_tracker() {
        return Ok(empty_payload(block_id, "no_tracker", now));
    }

    if !refresh
        && let Some((fetched_at, expires_at, cached)) = persist::cache_get(db, block_id).await?
        && now <= expires_at
    {
        return Ok(from_cache(block_id, fetched_at, expires_at, cached, now));
    }

    let limit = block.config.limit.clamp(1, 24);
    let items = match block.type_ {
        HomeBlockType::Hero => hero_items(db, mode, limit).await?,
        HomeBlockType::Continue => continue_items(db, mode, limit).await?,
        HomeBlockType::FollowedNew => followed_new(db, mode, limit).await?,
        HomeBlockType::RecentlyDownloaded => recently_downloaded(db, mode, limit).await?,
        HomeBlockType::AiringToday => airing_today(db, mode, limit).await?,
        // Full source fan-out is Search; Home MVP shows an empty "no items" until a dedicated latest probe lands.
        HomeBlockType::SourceLatest => Vec::new(),
        // Answered above, before the cache.
        HomeBlockType::TrackerTrending
        | HomeBlockType::TrackerSeasonal
        | HomeBlockType::TrackerList => Vec::new(),
    };
    let no_source = block.type_ == HomeBlockType::SourceLatest
        && block.config.source_id.as_deref().unwrap_or("").is_empty();
    let empty_reason = items
        .is_empty()
        .then(|| if no_source { "no_source" } else { "no_items" }.to_string());

    let cached = CachedPayload {
        items: items.clone(),
        empty_reason: empty_reason.clone(),
        error: None,
    };
    let expires_at = now + ttl_ms(block.type_);
    let _ = persist::cache_put(db, block_id, now, expires_at, &cached).await;

    Ok(HomeBlockPayload {
        block_id: block_id.to_string(),
        stale: false,
        fetched_at: now,
        items,
        empty_reason,
        error: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::home::types::HomeBlock;

    #[test]
    fn today_is_the_day_on_the_users_clock() {
        // 22:30 on the 18th in UTC-5 is already the 19th in UTC.
        let now = chrono::DateTime::parse_from_rfc3339("2026-12-18T22:30:00-05:00").unwrap();
        let (start, end) = day_bounds(&now);
        let at = |text: &str| {
            chrono::DateTime::parse_from_rfc3339(text)
                .unwrap()
                .timestamp_millis()
        };
        assert_eq!(start, at("2026-12-18T00:00:00-05:00"));
        assert_eq!(end, at("2026-12-19T00:00:00-05:00"));
    }

    /// A series Search only looked up is not yours: Airing today lists the library and what you follow.
    #[tokio::test]
    async fn airing_today_is_only_your_series() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let (start, _) = day_bounds(&chrono::Local::now());
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO series (id, mode, anilist_id, title_romaji, next_airing_at, next_airing_unit, created_at, updated_at) \
                     VALUES (1, 'anime', 10, 'Looked up', ?1, 5, 0, 0), (2, 'anime', 11, 'In the library', ?1, 3, 0, 0)",
                )
                .bind(start + 60_000)
                .execute(&mut *conn)
                .await?;
                sqlx::query("INSERT INTO library_items (series_id, added_at, updated_at) VALUES (2, 0, 0)")
                    .execute(&mut *conn)
                    .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        let items = airing_today(&db, Mode::Anime, 8).await.unwrap();
        assert_eq!(
            items
                .iter()
                .map(|item| item.title.as_str())
                .collect::<Vec<_>>(),
            ["In the library"]
        );
    }

    /// SQLite reads an empty number as 0, so a series with no known next episode must not say `#0`.
    #[tokio::test]
    async fn no_known_next_episode_shows_no_number() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                for sql in [
                    "INSERT INTO series (id, mode, title_romaji, next_airing_at, next_airing_unit, created_at, updated_at) \
                     VALUES (1, 'anime', 'Known', 20, 12.5, 0, 0), (2, 'anime', 'Not known', 10, NULL, 0, 0)",
                    "INSERT INTO follow_rules (series_id, search_terms, created_at, updated_at) \
                     VALUES (1, '[]', 0, 0), (2, '[]', 0, 0)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let items = followed_new(&db, Mode::Anime, 8).await.unwrap();
        let subtitles: Vec<_> = items.iter().map(|item| item.subtitle.as_deref()).collect();
        assert_eq!(subtitles, [Some("#12.5"), None]);
    }

    /// A saved layout comes back as it was, and every empty block says why it is empty.
    #[tokio::test]
    async fn an_empty_block_says_why() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let mut blocks = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        for (type_, source_id) in [
            (HomeBlockType::SourceLatest, None),
            (HomeBlockType::SourceLatest, Some("nyaa")),
            (HomeBlockType::TrackerList, None),
        ] {
            let mut block = blocks[1].clone();
            block.id = String::new();
            block.type_ = type_;
            block.config.source_id = source_id.map(Into::into);
            blocks.push(block);
        }
        let saved = persist::save_layout(&db, Mode::Anime, blocks)
            .await
            .unwrap();
        let listed = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        let json = |blocks: &[HomeBlock]| serde_json::to_string(blocks).unwrap();
        assert_eq!(json(&listed), json(&saved));

        let mut reasons = Vec::new();
        for block in &listed {
            let data = block_data(&db, Mode::Anime, &block.id, true).await.unwrap();
            reasons.push(data.empty_reason.unwrap());
        }
        assert_eq!(reasons[..5], ["no_items"; 5]);
        assert_eq!(reasons[5..], ["no_source", "no_items", "no_tracker"]);

        let reset = persist::reset_layout(&db, Mode::Anime).await.unwrap();
        let listed = persist::list_blocks(&db, Mode::Anime).await.unwrap();
        assert_eq!(listed.len(), 5);
        assert_eq!(json(&listed), json(&reset));
    }

    /// The welcome on Home names the unit of the first card, so it has to be the one touched last.
    #[tokio::test]
    async fn continue_names_the_unit_you_touched_last() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(crate::db::Priority::User, move |conn| {
            Box::pin(async move {
                for sql in [
                    "INSERT INTO series (id, mode, anilist_id, title_romaji, created_at, updated_at) \
                     VALUES (1, 'anime', 10, 'Older', 0, 0), (2, 'anime', 11, 'Newer', 0, 0)",
                    "INSERT INTO library_items (series_id, added_at, updated_at) VALUES (1, 0, 0), (2, 0, 0)",
                    "INSERT INTO units (id, series_id, kind, number) VALUES \
                     (1, 1, 'episode', 3), (2, 2, 'episode', 6), (3, 2, 'episode', 7), (4, 2, 'episode', 8)",
                    "INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES \
                     (1, 0.5, 0, 100), (2, 0.9, 0, 200), (3, 0.4, 0, 400), (4, 0.1, 0, 300)",
                ] {
                    sqlx::query(sql).execute(&mut *conn).await?;
                }
                Ok(())
            })
        })
        .await
        .unwrap();
        let items = continue_items(&db, Mode::Anime, 3).await.unwrap();
        let unit = |number| {
            Some(HomeUnit {
                kind: "episode".into(),
                number,
            })
        };
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].title, "Newer");
        assert_eq!(items[0].unit, unit(7.0));
        assert_eq!(items[0].subtitle.as_deref(), Some("40%"));
        assert_eq!(items[1].unit, unit(3.0));
    }
}
