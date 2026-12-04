use std::time::{SystemTime, UNIX_EPOCH};

use sqlx::Row;

use super::types::Health;
use crate::db::{Db, Priority};
use crate::error::IpcError;

const RING: i64 = 24;

pub async fn record_probe(
    db: &Db,
    source_id: &str,
    ok: bool,
    latency_ms: Option<u32>,
    http_status: Option<i64>,
    error: Option<&str>,
) -> Result<(), IpcError> {
    let at = now_secs();
    let sid = source_id.to_string();
    let err = error.map(str::to_string);
    let ok_i = if ok { 1i64 } else { 0 };
    let lat = latency_ms.map(|v| v as i64);
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "INSERT INTO source_health (source_id, at, ok, latency_ms, http_status, error) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            )
            .bind(&sid)
            .bind(at)
            .bind(ok_i)
            .bind(lat)
            .bind(http_status)
            .bind(err.as_deref())
            .execute(&mut *conn)
            .await?;
            // Keep last 24 rows per source.
            sqlx::query(
                "DELETE FROM source_health WHERE source_id = ?1 AND id NOT IN ( \
                   SELECT id FROM source_health WHERE source_id = ?1 ORDER BY at DESC LIMIT ?2 \
                 )",
            )
            .bind(&sid)
            .bind(RING)
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(|e| fail("db", e.to_string()))?;
    Ok(())
}

pub async fn status_for(db: &Db, source_id: &str) -> Result<Health, IpcError> {
    let rows = sqlx::query(
        "SELECT ok, latency_ms, error FROM source_health \
         WHERE source_id = ?1 ORDER BY at DESC LIMIT ?2",
    )
    .bind(source_id)
    .bind(RING)
    .fetch_all(&db.reader)
    .await
    .map_err(|e| fail("db", e.to_string()))?;

    if rows.is_empty() {
        return Ok(Health::Ok);
    }

    let last3: Vec<_> = rows.iter().take(3).collect();
    let last3_failed = last3.len() == 3 && last3.iter().all(|r| r.get::<i64, _>("ok") == 0);
    if last3_failed {
        return Ok(Health::Failing);
    }

    let any_timeout = last3.iter().any(|r| {
        let err: Option<String> = r.try_get("error").ok().flatten();
        err.is_some_and(|e| e.contains("timeout") || e.contains("timed out"))
    });

    let mut latencies: Vec<i64> = rows
        .iter()
        .filter_map(|r| {
            if r.get::<i64, _>("ok") == 1 {
                r.try_get::<Option<i64>, _>("latency_ms").ok().flatten()
            } else {
                None
            }
        })
        .collect();
    latencies.sort_unstable();
    let p50 = if latencies.is_empty() {
        0
    } else {
        latencies[latencies.len() / 2]
    };

    if any_timeout || p50 >= 600 {
        Ok(Health::Slow)
    } else {
        Ok(Health::Ok)
    }
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn fail(code: impl Into<String>, message: impl Into<String>) -> IpcError {
    IpcError {
        code: code.into(),
        message: message.into(),
        details: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    #[tokio::test]
    async fn health_failing_after_three_errors() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        // Need a source row for FK — insert minimal via SQL bypassing revive complexity.
        sqlx::query(
            "INSERT INTO sources (id, mode, type, name, manifest_json, enabled, priority, settings_json, installed_at, updated_at) \
             VALUES ('h1', 'anime', 'rss', 'H', '{}', 1, 0, '{}', 0, 0)",
        )
        .execute(&db.reader)
        .await
        .ok();
        // FK may require writer — use write path
        db.write(Priority::User, |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO sources (id, mode, type, name, manifest_json, enabled, priority, settings_json, installed_at, updated_at) \
                     VALUES ('h1', 'anime', 'rss', 'H', '{\"schema\":1}', 1, 0, '{}', 0, 0)",
                )
                .execute(&mut *conn)
                .await?;
                Ok(())
            })
        })
        .await
        .unwrap();

        for _ in 0..3 {
            record_probe(&db, "h1", false, None, Some(500), Some("timeout")).await.unwrap();
        }
        assert_eq!(status_for(&db, "h1").await.unwrap(), Health::Failing);
    }

    #[tokio::test]
    async fn health_slow_on_high_p50() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(Priority::User, |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO sources (id, mode, type, name, manifest_json, enabled, priority, settings_json, installed_at, updated_at) \
                     VALUES ('h2', 'anime', 'rss', 'H', '{\"schema\":1}', 1, 0, '{}', 0, 0)",
                )
                .execute(&mut *conn)
                .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        for _ in 0..5 {
            record_probe(&db, "h2", true, Some(800), Some(200), None)
                .await
                .unwrap();
        }
        assert_eq!(status_for(&db, "h2").await.unwrap(), Health::Slow);
    }
}
