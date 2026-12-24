use std::time::{SystemTime, UNIX_EPOCH};

use sqlx::Row;

use super::types::{Health, HealthCheck, SourceHealthSnapshot};
use crate::db::{Db, Priority};
use crate::error::IpcError;

/// Checks kept per source: the lanes draw them all (four days of the default hourly check).
const RING: i64 = 96;
/// The newest checks the source is judged on (ok / slow / failing) and its figures are counted from: a
/// day at the default schedule, so a source that recovers reads well again the same day.
const RECENT: usize = 24;
/// Spark: faster answers draw taller bars; anything over 2 s sits at the floor.
const SPARK_LATENCY_CAP_MS: f64 = 2_000.0;
const SPARK_OK_FLOOR: f64 = 0.12;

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
            // Keep the last `RING` rows per source.
            sqlx::query(
                "DELETE FROM source_health WHERE source_id = ?1 AND id NOT IN ( \
                   SELECT id FROM source_health WHERE source_id = ?1 ORDER BY at DESC, id DESC LIMIT ?2 \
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
    .map_err(|e| IpcError::new("db", e.to_string()))?;
    Ok(())
}

pub async fn status_for(db: &Db, source_id: &str) -> Result<Health, IpcError> {
    let rows = sqlx::query(
        "SELECT ok, latency_ms, error FROM source_health \
         WHERE source_id = ?1 ORDER BY at DESC, id DESC LIMIT ?2",
    )
    .bind(source_id)
    .bind(RECENT as i64)
    .fetch_all(&db.reader)
    .await
    .map_err(|e| IpcError::new("db", e.to_string()))?;

    if rows.is_empty() {
        return Ok(Health::Ok);
    }

    let fail_streak = rows
        .iter()
        .take_while(|r| r.get::<i64, _>("ok") == 0)
        .count();
    if fail_streak >= 3 {
        return Ok(Health::Failing);
    }

    let recent: Vec<_> = rows.iter().take(3).collect();
    let any_timeout = recent.iter().any(|r| {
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

/// The last `RING` checks for one source as spark heights (0 = fail) and as checks, newest last; the
/// figures (`check_count`, `answered_pct`, `median_ms`) count only the newest `RECENT`.
pub async fn snapshot_for(db: &Db, source_id: &str) -> Result<SourceHealthSnapshot, IpcError> {
    let rows = sqlx::query(
        "SELECT at, ok, latency_ms, error FROM source_health \
         WHERE source_id = ?1 ORDER BY at DESC, id DESC LIMIT ?2",
    )
    .bind(source_id)
    .bind(RING)
    .fetch_all(&db.reader)
    .await
    .map_err(|e| IpcError::new("db", e.to_string()))?;

    let checked_at = rows.first().map(|r| r.get::<i64, _>("at")).unwrap_or(0);
    let last_ok = rows
        .first()
        .map(|r| r.get::<i64, _>("ok") == 1)
        .unwrap_or(false);
    let last_latency_ms = rows.first().and_then(|r| {
        if r.get::<i64, _>("ok") == 1 {
            r.try_get::<Option<i64>, _>("latency_ms")
                .ok()
                .flatten()
                .map(|n| n as u32)
        } else {
            None
        }
    });
    let last_error = rows.first().and_then(|r| {
        if r.get::<i64, _>("ok") == 0 {
            r.try_get::<Option<String>, _>("error").ok().flatten()
        } else {
            None
        }
    });

    let recent = &rows[..rows.len().min(RECENT)];
    let check_count = recent.len() as u32;
    let ok_latencies: Vec<i64> = recent
        .iter()
        .filter_map(|r| {
            if r.get::<i64, _>("ok") == 1 {
                r.try_get::<Option<i64>, _>("latency_ms").ok().flatten()
            } else {
                None
            }
        })
        .collect();
    let answered = ok_latencies.len() as u32;
    let answered_pct = if check_count == 0 {
        0
    } else {
        ((answered as u64 * 100) / u64::from(check_count)) as u32
    };
    let mut sorted = ok_latencies;
    sorted.sort_unstable();
    let median_ms = if sorted.is_empty() {
        None
    } else {
        Some(sorted[sorted.len() / 2] as u32)
    };

    // Query is newest-first; reverse so history is oldest → newest (newest last).
    let mut history: Vec<f64> = rows
        .iter()
        .rev()
        .map(|r| {
            let ok = r.get::<i64, _>("ok") == 1;
            let latency = r.try_get::<Option<i64>, _>("latency_ms").ok().flatten();
            spark_height(ok, latency)
        })
        .collect();
    let checks: Vec<HealthCheck> = rows
        .iter()
        .rev()
        .map(|r| HealthCheck {
            at: r.get::<i64, _>("at"),
            ok: r.get::<i64, _>("ok") == 1,
            latency_ms: r
                .try_get::<Option<i64>, _>("latency_ms")
                .ok()
                .flatten()
                .map(|n| n as u32),
            error: r.try_get::<Option<String>, _>("error").ok().flatten(),
        })
        .collect();
    if history.len() < RING as usize {
        let pad = RING as usize - history.len();
        let mut padded = vec![0.0; pad];
        padded.append(&mut history);
        history = padded;
    }

    Ok(SourceHealthSnapshot {
        id: source_id.to_string(),
        history,
        last_error,
        checked_at,
        check_count,
        answered_pct,
        median_ms,
        last_latency_ms,
        last_ok,
        checks,
    })
}

fn spark_height(ok: bool, latency_ms: Option<i64>) -> f64 {
    if !ok {
        return 0.0;
    }
    let ms = latency_ms.unwrap_or(0) as f64;
    ((SPARK_LATENCY_CAP_MS - ms.min(SPARK_LATENCY_CAP_MS)) / SPARK_LATENCY_CAP_MS)
        .clamp(SPARK_OK_FLOOR, 1.0)
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    #[tokio::test]
    async fn health_failing_after_three_errors() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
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
            record_probe(&db, "h1", false, None, Some(500), Some("timeout"))
                .await
                .unwrap();
        }
        assert_eq!(status_for(&db, "h1").await.unwrap(), Health::Failing);
    }

    #[tokio::test]
    async fn spark_history_pads_and_maps_fail_to_zero() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(Priority::User, |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO sources (id, mode, type, name, manifest_json, enabled, priority, settings_json, installed_at, updated_at) \
                     VALUES ('h3', 'anime', 'rss', 'H', '{\"schema\":1}', 1, 0, '{}', 0, 0)",
                )
                .execute(&mut *conn)
                .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        record_probe(&db, "h3", true, Some(200), Some(200), None)
            .await
            .unwrap();
        record_probe(
            &db,
            "h3",
            false,
            Some(8000),
            None,
            Some("timed out after 8 s"),
        )
        .await
        .unwrap();
        let snap = snapshot_for(&db, "h3").await.unwrap();
        assert_eq!(snap.history.len(), RING as usize);
        assert_eq!(snap.history[95], 0.0);
        assert!(snap.history[94] >= SPARK_OK_FLOOR);
        assert_eq!(snap.last_error.as_deref(), Some("timed out after 8 s"));
        assert_eq!(snap.check_count, 2);
        assert_eq!(snap.answered_pct, 50);
        assert!(!snap.last_ok);
        assert_eq!(snap.checks.len(), 2);
        assert!(snap.checks[0].ok);
        assert_eq!(snap.checks[0].latency_ms, Some(200));
        assert!(!snap.checks[1].ok);
        assert_eq!(snap.checks[1].error.as_deref(), Some("timed out after 8 s"));
    }

    #[tokio::test]
    async fn the_ring_keeps_96_checks_and_judges_on_the_newest_24() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        db.write(Priority::User, |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO sources (id, mode, type, name, manifest_json, enabled, priority, settings_json, installed_at, updated_at) \
                     VALUES ('h4', 'anime', 'rss', 'H', '{\"schema\":1}', 1, 0, '{}', 0, 0)",
                )
                .execute(&mut *conn)
                .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        // Days of slow answers, then a day of quick ones.
        for _ in 0..80 {
            record_probe(&db, "h4", true, Some(900), Some(200), None)
                .await
                .unwrap();
        }
        for _ in 0..RECENT {
            record_probe(&db, "h4", true, Some(150), Some(200), None)
                .await
                .unwrap();
        }
        let snap = snapshot_for(&db, "h4").await.unwrap();
        assert_eq!(snap.history.len(), RING as usize);
        assert_eq!(snap.checks.len(), RING as usize);
        assert_eq!(snap.checks[0].latency_ms, Some(900));
        assert_eq!(snap.check_count, RECENT as u32);
        assert_eq!(snap.median_ms, Some(150));
        assert_eq!(snap.answered_pct, 100);
        assert_eq!(status_for(&db, "h4").await.unwrap(), Health::Ok);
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
