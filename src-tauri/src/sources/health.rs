use std::collections::HashMap;

use sqlx::{Row, sqlite::SqliteRow};

use super::fail;
use super::types::{Health, HealthCheck, SourceHealthSnapshot};
use crate::clock::now_secs;
use crate::db::{Db, Priority, flag};
use crate::error::IpcError;

/// Checks kept per source: the lanes draw them all (four days of the default hourly check).
const RING: i64 = 96;
/// The newest checks the source is judged on (ok / slow / failing) and its figures are counted from: a
/// day at the default schedule, so a source that recovers reads well again the same day.
const RECENT: usize = 24;
/// Checks in a row that settle it: this many misses is failing, this many answers is back.
const STEADY: usize = 3;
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
    .await?;
    Ok(())
}

/// The newest `limit` checks of one source, newest first.
async fn checks_of(db: &Db, source_id: &str, limit: i64) -> Result<Vec<HealthCheck>, IpcError> {
    let rows = sqlx::query(
        "SELECT at, ok, latency_ms, error FROM source_health \
         WHERE source_id = ?1 ORDER BY at DESC, id DESC LIMIT ?2",
    )
    .bind(source_id)
    .bind(limit)
    .fetch_all(&db.reader)
    .await?;
    rows.iter().map(row_to_check).collect()
}

/// `checks_of` for every source at once, by source id.
async fn checks_by_source(
    db: &Db,
    limit: i64,
) -> Result<HashMap<String, Vec<HealthCheck>>, IpcError> {
    let rows = sqlx::query(
        "SELECT source_id, at, ok, latency_ms, error FROM ( \
           SELECT *, ROW_NUMBER() OVER (PARTITION BY source_id ORDER BY at DESC, id DESC) AS place FROM source_health \
         ) WHERE place <= ?1 ORDER BY source_id, place",
    )
    .bind(limit)
    .fetch_all(&db.reader)
    .await?;
    let mut out: HashMap<String, Vec<HealthCheck>> = HashMap::new();
    for row in &rows {
        out.entry(row.try_get("source_id")?)
            .or_default()
            .push(row_to_check(row)?);
    }
    Ok(out)
}

fn row_to_check(row: &SqliteRow) -> Result<HealthCheck, IpcError> {
    let error: Option<String> = row.try_get("error")?;
    Ok(HealthCheck {
        reason: error.as_deref().map(fail::reason),
        at: row.try_get("at")?,
        ok: flag(row, "ok")?,
        latency_ms: row
            .try_get::<Option<i64>, _>("latency_ms")?
            .map(|n| n as u32),
        error,
    })
}

pub async fn status_for(db: &Db, source_id: &str) -> Result<Health, IpcError> {
    Ok(judge(&checks_of(db, source_id, RECENT as i64).await?))
}

/// Whether a source that had stopped answering can be trusted again: its newest `STEADY` checks all got an answer, as
/// many in a row as it takes to call one failing.
pub async fn answers_again(db: &Db, source_id: &str) -> Result<bool, IpcError> {
    let checks = checks_of(db, source_id, STEADY as i64).await?;
    Ok(checks.len() == STEADY && checks.iter().all(|check| check.ok))
}

/// `status_for` every source that was ever checked, by id.
pub async fn statuses(db: &Db) -> Result<HashMap<String, Health>, IpcError> {
    let checks = checks_by_source(db, RECENT as i64).await?;
    Ok(checks
        .into_iter()
        .map(|(id, checks)| (id, judge(&checks)))
        .collect())
}

/// `checks` are the newest `RECENT`, newest first. A source nobody checked yet counts as well.
fn judge(checks: &[HealthCheck]) -> Health {
    if checks.iter().take_while(|check| !check.ok).count() >= STEADY {
        return Health::Failing;
    }
    let any_timeout = checks.iter().take(3).any(|check| {
        check
            .error
            .as_ref()
            .is_some_and(|e| e.contains("timeout") || e.contains("timed out"))
    });
    if any_timeout || median(&answer_times(checks)).is_some_and(|ms| ms >= 600) {
        Health::Slow
    } else {
        Health::Ok
    }
}

/// How long each check that got an answer took.
fn answer_times(checks: &[HealthCheck]) -> Vec<u32> {
    checks
        .iter()
        .filter(|check| check.ok)
        .filter_map(|check| check.latency_ms)
        .collect()
}

fn median(times: &[u32]) -> Option<u32> {
    let mut sorted = times.to_vec();
    sorted.sort_unstable();
    sorted.get(sorted.len() / 2).copied()
}

/// One snapshot per source of `ids`, in that order.
pub async fn snapshots(
    db: &Db,
    ids: impl IntoIterator<Item = String>,
) -> Result<Vec<SourceHealthSnapshot>, IpcError> {
    let mut checks = checks_by_source(db, RING).await?;
    Ok(ids
        .into_iter()
        .map(|id| {
            let own = checks.remove(&id).unwrap_or_default();
            snapshot(id, own)
        })
        .collect())
}

/// The last `RING` checks for one source as spark heights (0 = fail) and as checks, newest last; the
/// figures (`check_count`, `answered_pct`, `median_ms`) count only the newest `RECENT`.
/// `checks` arrive newest first.
fn snapshot(id: String, mut checks: Vec<HealthCheck>) -> SourceHealthSnapshot {
    let recent = &checks[..checks.len().min(RECENT)];
    let times = answer_times(recent);
    let answered_pct = (times.len() * 100)
        .checked_div(recent.len())
        .unwrap_or_default() as u32;
    let check_count = recent.len() as u32;
    let median_ms = median(&times);

    checks.reverse();
    let last = checks.last();
    let failed = last.filter(|check| !check.ok);
    let mut history = vec![0.0; (RING as usize).saturating_sub(checks.len())];
    history.extend(
        checks
            .iter()
            .map(|check| spark_height(check.ok, check.latency_ms)),
    );
    SourceHealthSnapshot {
        id,
        history,
        last_error: failed.and_then(|check| check.error.clone()),
        last_reason: failed.and_then(|check| check.reason.clone()),
        checked_at: last.map_or(0, |check| check.at),
        check_count,
        answered_pct,
        median_ms,
        last_latency_ms: last
            .filter(|check| check.ok)
            .and_then(|check| check.latency_ms),
        last_ok: last.is_some_and(|check| check.ok),
        checks,
    }
}

fn spark_height(ok: bool, latency_ms: Option<u32>) -> f64 {
    if !ok {
        return 0.0;
    }
    let ms = f64::from(latency_ms.unwrap_or(0));
    ((SPARK_LATENCY_CAP_MS - ms.min(SPARK_LATENCY_CAP_MS)) / SPARK_LATENCY_CAP_MS)
        .clamp(SPARK_OK_FLOOR, 1.0)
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
        let snap = snapshots(&db, ["h3".to_string()]).await.unwrap().remove(0);
        assert_eq!(snap.history.len(), RING as usize);
        assert_eq!(snap.history[95], 0.0);
        assert!(snap.history[94] >= SPARK_OK_FLOOR);
        assert_eq!(snap.last_error.as_deref(), Some("timed out after 8 s"));
        let reason = snap.last_reason.expect("a failed check is sorted");
        assert_eq!(
            (reason.kind, reason.seconds),
            (fail::FailKind::Timeout, Some(8))
        );
        assert!(snap.checks[0].reason.is_none());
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
        let snap = snapshots(&db, ["h4".to_string()]).await.unwrap().remove(0);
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
