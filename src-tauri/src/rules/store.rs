//! What the rules keep in the database.

use std::collections::{HashMap, HashSet};

use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use super::judge::{DAY, group_key};
use super::plan::Key;
use super::types::{
    Audio, Batches, Decision, FollowRule, GroupWait, NextUnit, Origin, ReleasePrefs, RuleDecision,
    RuleRow, UnitName,
};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::series::{card_of, series_columns};
use crate::settings::Mode;

/// Decisions are kept this long.
const KEEP_DAYS: i64 = 14;
/// `rules_log` answers this many at a time.
const PAGE: i64 = 50;

fn text<T: serde::Serialize>(value: &T) -> String {
    serde_json::to_string(value).unwrap_or_else(|_| "[]".into())
}

fn list<T: serde::de::DeserializeOwned>(raw: &str) -> Vec<T> {
    serde_json::from_str(raw).unwrap_or_default()
}

// ── what a release has to be ────────────────────────────────────────────

/// The names of `release_prefs.groups` since 0001.
#[derive(serde::Serialize, serde::Deserialize)]
struct StoredGroup {
    name: String,
    #[serde(default)]
    fallback_after_min: i64,
}

fn read_prefs(row: &SqliteRow) -> Result<ReleasePrefs, sqlx::Error> {
    let groups: String = row.try_get("groups")?;
    let audio: Option<String> = row.try_get("audio")?;
    let batches: Option<String> = row.try_get("batch_policy")?;
    let trusted: Option<i64> = row.try_get("trusted_only")?;
    let volumes: Option<i64> = row.try_get("prefer_volumes")?;
    Ok(ReleasePrefs {
        mode: Mode::from_label(&row.try_get::<String, _>("mode")?),
        series_id: row.try_get("series_id")?,
        groups: list::<StoredGroup>(&groups)
            .into_iter()
            .map(|one| GroupWait {
                name: one.name,
                after_min: one.fallback_after_min,
            })
            .collect(),
        resolution: row.try_get("resolution")?,
        codec_include: row.try_get("codec_include")?,
        codec_exclude: row.try_get("codec_exclude")?,
        audio: audio.as_deref().and_then(Audio::of),
        sub_lang: row.try_get("sub_lang")?,
        words_in: list(&row.try_get::<String, _>("keywords_in")?),
        words_out: list(&row.try_get::<String, _>("keywords_out")?),
        min_seeders: row.try_get("min_seeders")?,
        trusted_only: trusted.map(|on| on != 0),
        batches: batches.as_deref().and_then(Batches::of),
        upgrade_v2: row.try_get("upgrade_v2")?,
        upgrade_group: row.try_get("upgrade_group")?,
        upgrade_bd: row.try_get("upgrade_bd")?,
        upgrade_window_h: row.try_get("upgrade_window_h")?,
        prefer_volumes: volumes.map(|on| on != 0),
    })
}

/// The defaults of a mode, and those of the series that have their own.
pub async fn all_prefs(
    db: &Db,
    mode: Mode,
) -> Result<(ReleasePrefs, HashMap<i64, ReleasePrefs>), IpcError> {
    let rows = sqlx::query("SELECT * FROM release_prefs WHERE mode = ?1")
        .bind(mode.as_str())
        .fetch_all(&db.reader)
        .await?;
    let (mut base, mut own) = (ReleasePrefs::plain(mode), HashMap::new());
    for row in &rows {
        let prefs = read_prefs(row)?;
        match prefs.series_id {
            Some(id) => {
                own.insert(id, prefs);
            }
            None => base = prefs,
        }
    }
    Ok((base, own))
}

/// The ones of a series when it has any, or those of the mode.
pub async fn prefs_of(
    db: &Db,
    mode: Mode,
    series_id: Option<i64>,
) -> Result<Option<ReleasePrefs>, IpcError> {
    let row = sqlx::query("SELECT * FROM release_prefs WHERE mode = ?1 AND series_id IS ?2")
        .bind(mode.as_str())
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?;
    Ok(row.as_ref().map(read_prefs).transpose()?)
}

/// What the user typed, without what means nothing.
fn tidy(mut prefs: ReleasePrefs) -> ReleasePrefs {
    let words = |list: Vec<String>| -> Vec<String> {
        let mut out: Vec<String> = Vec::new();
        for word in list {
            let word = word.trim().to_string();
            if !word.is_empty() && !out.contains(&word) {
                out.push(word);
            }
        }
        out
    };
    let some = |text: Option<String>| text.filter(|text| !text.trim().is_empty());
    prefs.words_in = words(prefs.words_in);
    prefs.words_out = words(prefs.words_out);
    prefs.resolution = some(prefs.resolution);
    prefs.codec_include = some(prefs.codec_include);
    prefs.codec_exclude = some(prefs.codec_exclude);
    prefs.sub_lang = some(prefs.sub_lang);
    prefs.min_seeders = prefs.min_seeders.filter(|least| *least > 0);
    prefs.upgrade_window_h = prefs.upgrade_window_h.clamp(1, 24 * 14);
    let mut seen = HashSet::new();
    prefs.groups.retain_mut(|one| {
        one.name = one.name.trim().to_string();
        // A month: longer is never.
        one.after_min = one.after_min.clamp(0, 30 * 24 * 60);
        !one.name.is_empty() && seen.insert(group_key(&one.name) + &star(&one.name))
    });
    prefs
}

/// `*any` and a group that is called "any" are not the same.
fn star(name: &str) -> String {
    name.chars().filter(|c| *c == '*').collect()
}

async fn write_prefs(conn: &mut SqliteConnection, prefs: &ReleasePrefs) -> Result<(), sqlx::Error> {
    let groups: Vec<StoredGroup> = prefs
        .groups
        .iter()
        .map(|one| StoredGroup {
            name: one.name.clone(),
            fallback_after_min: one.after_min,
        })
        .collect();
    sqlx::query("DELETE FROM release_prefs WHERE mode = ?1 AND series_id IS ?2")
        .bind(prefs.mode.as_str())
        .bind(prefs.series_id)
        .execute(&mut *conn)
        .await?;
    sqlx::query(
        "INSERT INTO release_prefs (mode, series_id, groups, resolution, codec_include, codec_exclude, audio, sub_lang, \
           keywords_in, keywords_out, min_seeders, trusted_only, batch_policy, upgrade_v2, upgrade_group, upgrade_bd, \
           upgrade_window_h, prefer_volumes) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
    )
    .bind(prefs.mode.as_str())
    .bind(prefs.series_id)
    .bind(text(&groups))
    .bind(&prefs.resolution)
    .bind(&prefs.codec_include)
    .bind(&prefs.codec_exclude)
    .bind(prefs.audio.map(Audio::as_str))
    .bind(&prefs.sub_lang)
    .bind(text(&prefs.words_in))
    .bind(text(&prefs.words_out))
    .bind(prefs.min_seeders)
    .bind(prefs.trusted_only)
    .bind(prefs.batches.map(Batches::as_str))
    .bind(prefs.upgrade_v2)
    .bind(prefs.upgrade_group)
    .bind(prefs.upgrade_bd)
    .bind(prefs.upgrade_window_h)
    .bind(prefs.prefer_volumes)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

pub async fn save_prefs(db: &Db, prefs: ReleasePrefs) -> Result<ReleasePrefs, IpcError> {
    let prefs = tidy(prefs);
    if let Some(id) = prefs.series_id {
        known_series(db, id, prefs.mode).await?;
    }
    let row = prefs.clone();
    db.write(Priority::User, move |conn| {
        Box::pin(async move { write_prefs(conn, &row).await })
    })
    .await?;
    Ok(prefs)
}

async fn known_series(db: &Db, id: i64, mode: Mode) -> Result<(), IpcError> {
    let known: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM series WHERE id = ?1 AND mode = ?2)")
            .bind(id)
            .bind(mode.as_str())
            .fetch_one(&db.reader)
            .await?;
    if known {
        Ok(())
    } else {
        Err(IpcError::new("not_found", "that series is not known"))
    }
}

pub async fn mode_of(db: &Db, series_id: i64) -> Result<Mode, IpcError> {
    let mode: Option<String> = sqlx::query_scalar("SELECT mode FROM series WHERE id = ?1")
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?;
    mode.map(|mode| Mode::from_label(&mode))
        .ok_or_else(|| IpcError::new("not_found", "that series is not known"))
}

// ── the rules ───────────────────────────────────────────────────────────

/// Why the releases of a series are looked at.
#[derive(Debug, Clone)]
pub enum By {
    Rule,
    /// Groups that are fetched from, by key. `ask`: why the user is asked first.
    Groups {
        ids: HashMap<String, i64>,
        ask: Option<&'static str>,
    },
    /// The next ones, and nothing else.
    Ahead(HashSet<Key>),
}

/// A rule as a look needs it, or what stands for one where there is none.
#[derive(Debug, Clone)]
pub struct Ruled {
    /// `None`: there is no rule.
    pub id: Option<i64>,
    pub rule: FollowRule,
    pub created_at: i64,
    /// `None`: it was never looked at, or it was changed since.
    pub last_poll_at: Option<i64>,
    pub by: By,
}

impl Ruled {
    /// For a series that is fetched without a rule.
    pub fn without(series_id: i64, prefs: Option<ReleasePrefs>, by: By) -> Self {
        Self {
            id: None,
            rule: FollowRule {
                series_id,
                enabled: true,
                names: Vec::new(),
                source_ids: Vec::new(),
                backup_source_ids: Vec::new(),
                start_from: Some(0.0),
                prefs,
            },
            created_at: 0,
            last_poll_at: Some(0),
            by,
        }
    }

    pub fn origin(&self) -> Origin {
        match self.by {
            By::Rule => Origin::Rule,
            By::Groups { .. } => Origin::Group,
            By::Ahead(_) => Origin::Prefetch,
        }
    }

    pub fn group_id(&self, group: Option<&str>) -> Option<i64> {
        match &self.by {
            By::Groups { ids, .. } => ids.get(&group_key(group?)).copied(),
            _ => None,
        }
    }
}

fn read_rule(row: &SqliteRow) -> Result<Ruled, sqlx::Error> {
    Ok(Ruled {
        id: Some(row.try_get("id")?),
        rule: FollowRule {
            series_id: row.try_get("series_id")?,
            enabled: row.try_get("enabled")?,
            names: list(&row.try_get::<String, _>("search_terms")?),
            source_ids: list(&row.try_get::<String, _>("source_ids")?),
            backup_source_ids: list(&row.try_get::<String, _>("backup_source_ids")?),
            start_from: row.try_get("start_from")?,
            prefs: None,
        },
        created_at: row.try_get("created_at")?,
        last_poll_at: row.try_get("last_poll_at")?,
        by: By::Rule,
    })
}

/// The rules of a mode, of series that are in the library.
pub async fn rules(db: &Db, mode: Mode) -> Result<Vec<Ruled>, IpcError> {
    let rows = sqlx::query(
        "SELECT fr.* FROM follow_rules fr JOIN series s ON s.id = fr.series_id \
         WHERE s.mode = ?1 AND fr.deleted_at IS NULL \
           AND EXISTS (SELECT 1 FROM library_items li WHERE li.series_id = s.id AND li.deleted_at IS NULL) \
         ORDER BY fr.id",
    )
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;
    let (_, mut own) = all_prefs(db, mode).await?;
    let mut out = Vec::with_capacity(rows.len());
    for row in &rows {
        let mut one = read_rule(row)?;
        one.rule.prefs = own.remove(&one.rule.series_id);
        out.push(one);
    }
    Ok(out)
}

pub async fn rule(db: &Db, series_id: i64) -> Result<Option<Ruled>, IpcError> {
    let row = sqlx::query("SELECT * FROM follow_rules WHERE series_id = ?1 AND deleted_at IS NULL")
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?;
    let Some(row) = row else {
        return Ok(None);
    };
    let mut one = read_rule(&row)?;
    let mode = mode_of(db, series_id).await?;
    one.rule.prefs = prefs_of(db, mode, Some(series_id)).await?;
    Ok(Some(one))
}

/// The page shows the first whole number it takes. 10.01 is "after 10", so that a chapter 10.5 counts.
pub fn shown(mut rule: FollowRule) -> FollowRule {
    rule.start_from = rule.start_from.map(f64::ceil);
    rule
}

/// Follows a series: writes its rule, and puts it on the shelf when it is not there.
pub async fn save_rule(db: &Db, rule: FollowRule) -> Result<FollowRule, IpcError> {
    let id = rule.series_id;
    let mode = mode_of(db, id).await?;
    let bad = |message: &str| IpcError::new("invalid_args", message);
    if rule
        .start_from
        .is_some_and(|from| !from.is_finite() || !(0.0..=100_000.0).contains(&from))
    {
        return Err(bad("that is no number to start from"));
    }
    if rule.prefs.as_ref().is_some_and(|prefs| prefs.mode != mode) {
        return Err(bad("those are of the other mode"));
    }
    let names: Vec<String> = rule
        .names
        .iter()
        .map(|name| name.trim().to_string())
        .filter(|name| !name.is_empty())
        .collect();
    // A rule that asks all of them needs none behind them, and nobody stands behind themselves.
    let mut rule = rule;
    let first = rule.source_ids.clone();
    rule.backup_source_ids
        .retain(|id| !first.is_empty() && !first.contains(id));
    let prefs = rule.prefs.clone().map(|prefs| {
        tidy(ReleasePrefs {
            series_id: Some(id),
            ..prefs
        })
    });
    let before = self::rule(db, id).await?;
    // The number was only shown rounded.
    let start_from = match before.as_ref().and_then(|one| one.rule.start_from) {
        Some(kept) if rule.start_from == Some(kept.ceil()) => Some(kept),
        _ => rule.start_from,
    };
    let same_search = before.as_ref().is_some_and(|one| {
        one.rule.names == names && one.rule.source_ids == rule.source_ids && one.rule.enabled
    });
    let row = rule.clone();
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let now = now_ms();
            let changed = sqlx::query(
                "UPDATE follow_rules SET enabled = ?2, search_terms = ?3, source_ids = ?4, backup_source_ids = ?5, \
                   start_from = ?6, updated_at = ?7, last_poll_at = CASE WHEN ?8 THEN last_poll_at END \
                 WHERE series_id = ?1 AND deleted_at IS NULL",
            )
            .bind(id)
            .bind(row.enabled)
            .bind(text(&names))
            .bind(text(&row.source_ids))
            .bind(text(&row.backup_source_ids))
            .bind(start_from)
            .bind(now)
            .bind(same_search)
            .execute(&mut *conn)
            .await?;
            if changed.rows_affected() == 0 {
                // One that was removed before comes back through a trigger: nothing can be read from the insert.
                sqlx::query(
                    "INSERT INTO follow_rules (series_id, enabled, search_terms, source_ids, backup_source_ids, start_from, \
                       created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
                )
                .bind(id)
                .bind(row.enabled)
                .bind(text(&names))
                .bind(text(&row.source_ids))
                .bind(text(&row.backup_source_ids))
                .bind(start_from)
                .bind(now)
                .execute(&mut *conn)
                .await?;
            }
            match &prefs {
                Some(prefs) => write_prefs(conn, prefs).await?,
                None => {
                    sqlx::query("DELETE FROM release_prefs WHERE series_id = ?1")
                        .bind(id)
                        .execute(&mut *conn)
                        .await?;
                }
            }
            crate::library::put_on_shelf(conn, id).await
        })
    })
    .await?;
    let saved = self::rule(db, id).await?;
    saved
        .map(|one| shown(one.rule))
        .ok_or_else(|| IpcError::new("not_found", "the rule was not kept"))
}

pub async fn remove_rule(db: &Db, series_id: i64) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE follow_rules SET deleted_at = ?2, updated_at = ?2 WHERE series_id = ?1 AND deleted_at IS NULL",
    )
    .bind(series_id)
    .bind(now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Undo of *Unfollow*: the rule as it was.
pub async fn restore_rule(db: &Db, series_id: i64) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE follow_rules SET deleted_at = NULL, updated_at = ?2 WHERE series_id = ?1 AND deleted_at IS NOT NULL",
    )
    .bind(series_id)
    .bind(now_ms());
    if db.execute(Priority::User, query).await?.rows_affected() == 0 {
        return Err(IpcError::new("not_found", "there is no rule to bring back"));
    }
    Ok(())
}

/// The rules with their series, and what comes next of each.
pub async fn rows(
    db: &Db,
    mode: Mode,
    hide18: bool,
    mut nexts: HashMap<i64, NextUnit>,
) -> Result<Vec<RuleRow>, IpcError> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        series_columns!(),
        " FROM follow_rules fr JOIN series s ON s.id = fr.series_id \
         WHERE s.mode = ?1 AND fr.deleted_at IS NULL AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) \
           AND s.id NOT IN (SELECT series_id FROM veiled) \
         ORDER BY COALESCE(NULLIF(s.title_user, ''), NULLIF(s.title_english, ''), s.title_romaji) COLLATE NOCASE",
    ))
    .bind(mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    let mut rules: HashMap<i64, FollowRule> = self::rules(db, mode)
        .await?
        .into_iter()
        .map(|one| (one.rule.series_id, shown(one.rule)))
        .collect();
    let mut out = Vec::new();
    for row in &rows {
        let series = card_of(row, db.main())?;
        let Some(rule) = series.series_id.and_then(|id| rules.remove(&id)) else {
            continue;
        };
        let last = last_decision(db, rule.series_id).await?;
        out.push(RuleRow {
            next: nexts.remove(&rule.series_id),
            series,
            rule,
            last,
            on_backup: false,
        });
    }
    Ok(out)
}

pub async fn polled(db: &Db, ids: &[i64], at: i64) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE follow_rules SET last_poll_at = ?2 WHERE id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(ids))
    .bind(at);
    db.execute(Priority::Background, query).await?;
    Ok(())
}

/// Where a rule begins, found out in its first look. A number the user set stays.
pub async fn begin_at(db: &Db, id: i64, from: f64) -> Result<(), IpcError> {
    let query =
        sqlx::query("UPDATE follow_rules SET start_from = ?2 WHERE id = ?1 AND start_from IS NULL")
            .bind(id)
            .bind(from);
    db.execute(Priority::Background, query).await?;
    Ok(())
}

// ── what was fetched ────────────────────────────────────────────────────

#[derive(Debug, Clone, Default, PartialEq, sqlx::FromRow)]
pub struct AutoUnit {
    pub series_id: i64,
    pub kind: String,
    pub number: f64,
    pub first_seen_at: i64,
    pub state: String,
    pub infohash: Option<String>,
    pub release_group: Option<String>,
    pub version: Option<i64>,
    pub tier: Option<String>,
    pub tries: i64,
    pub taken_at: Option<i64>,
    pub replaced_at: Option<i64>,
}

pub async fn auto_units(db: &Db, series_id: i64) -> Result<Vec<AutoUnit>, IpcError> {
    Ok(
        sqlx::query_as("SELECT * FROM auto_units WHERE series_id = ?1")
            .bind(series_id)
            .fetch_all(&db.reader)
            .await?,
    )
}

/// Of these series, the units of which a release was seen since `since` and none was taken. One question for all of
/// them.
pub async fn seen_since(db: &Db, series: &[i64], since: i64) -> Result<Vec<AutoUnit>, IpcError> {
    Ok(sqlx::query_as(
        "SELECT * FROM auto_units WHERE state = 'seen' AND first_seen_at > ?1 \
         AND series_id IN (SELECT value FROM json_each(?2))",
    )
    .bind(since)
    .bind(json_ids(series))
    .fetch_all(&db.reader)
    .await?)
}

/// The first release of these was seen now. One that is known keeps its time.
pub async fn first_seen(
    db: &Db,
    series_id: i64,
    units: Vec<(String, f64)>,
    at: i64,
) -> Result<(), IpcError> {
    if units.is_empty() {
        return Ok(());
    }
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            for (kind, number) in units {
                sqlx::query(
                    "INSERT INTO auto_units (series_id, kind, number, first_seen_at, state) VALUES (?1, ?2, ?3, ?4, 'seen') \
                     ON CONFLICT DO NOTHING",
                )
                .bind(series_id)
                .bind(kind)
                .bind(number)
                .bind(at)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// The release that is being taken, for the units it brings.
#[derive(Debug, Clone)]
pub struct Taking {
    pub series_id: i64,
    pub units: Vec<(String, f64)>,
    pub infohash: String,
    pub group: Option<String>,
    pub version: i64,
    pub tier: &'static str,
    pub upgrade: bool,
}

/// Written before the download is added, so that a crash in between does not fetch it twice. For a better version the row
/// goes on saying what is there: only [`taken`] changes it.
pub async fn adding(db: &Db, taking: &Taking, at: i64) -> Result<(), IpcError> {
    if taking.upgrade {
        return Ok(());
    }
    set_units(db, taking.clone(), "adding", at).await
}

pub async fn taken(db: &Db, taking: &Taking, at: i64) -> Result<(), IpcError> {
    set_units(db, taking.clone(), "taken", at).await
}

async fn set_units(db: &Db, taking: Taking, state: &'static str, at: i64) -> Result<(), IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            for (kind, number) in &taking.units {
                sqlx::query(
                    "INSERT INTO auto_units (series_id, kind, number, first_seen_at, state, infohash, release_group, version, \
                       tier, taken_at, replaced_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?4, CASE WHEN ?10 THEN ?4 END) \
                     ON CONFLICT (series_id, kind, number) DO UPDATE SET state = excluded.state, infohash = excluded.infohash, \
                       release_group = excluded.release_group, version = excluded.version, tier = excluded.tier, \
                       taken_at = excluded.taken_at, replaced_at = COALESCE(excluded.replaced_at, replaced_at)",
                )
                .bind(taking.series_id)
                .bind(kind)
                .bind(number)
                .bind(at)
                .bind(state)
                .bind(taking.infohash.to_ascii_lowercase())
                .bind(&taking.group)
                .bind(taking.version)
                .bind(taking.tier)
                .bind(taking.upgrade)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// Sets units to `seen` again, or to what the user has to say something about. `failed`: another try was used up.
pub async fn put_back(
    db: &Db,
    series_id: i64,
    units: Vec<(String, f64)>,
    state: &'static str,
    failed: bool,
) -> Result<(), IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            for (kind, number) in units {
                sqlx::query(
                    "UPDATE auto_units SET state = ?4, infohash = NULL, tries = tries + ?5, taken_at = NULL \
                     WHERE series_id = ?1 AND kind = ?2 AND number = ?3",
                )
                .bind(series_id)
                .bind(kind)
                .bind(number)
                .bind(state)
                .bind(i64::from(failed))
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

pub async fn reset_tries(
    db: &Db,
    series_id: i64,
    units: Vec<(String, f64)>,
) -> Result<(), IpcError> {
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            for (kind, number) in units {
                sqlx::query(
                    "UPDATE auto_units SET tries = 0 WHERE series_id = ?1 AND kind = ?2 AND number = ?3",
                )
                .bind(series_id)
                .bind(kind)
                .bind(number)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// Enten closed while a download was added: it is there, or it was never taken.
pub async fn settle_adding(db: &Db) -> Result<(), IpcError> {
    let query = sqlx::query(
        "UPDATE auto_units SET \
           state = CASE WHEN EXISTS (SELECT 1 FROM torrents t WHERE t.infohash = auto_units.infohash) THEN 'taken' ELSE 'seen' END, \
           infohash = (SELECT t.infohash FROM torrents t WHERE t.infohash = auto_units.infohash) \
         WHERE state = 'adding'",
    );
    db.execute(Priority::Background, query).await?;
    Ok(())
}

/// A download that Enten fetched by itself and that the Safety Check held back when it was there.
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct Refused {
    pub series_id: i64,
    pub kind: String,
    pub number: f64,
    pub tries: i64,
    pub release_group: Option<String>,
    pub infohash: String,
    /// The name it had at the source.
    pub title: String,
    pub source_id: Option<String>,
    pub picked_by: String,
    pub rule_id: Option<i64>,
    pub group_id: Option<i64>,
    /// The one before it is still on the disk.
    pub has_file: bool,
}

pub async fn refused(db: &Db, mode: Mode) -> Result<Vec<Refused>, IpcError> {
    Ok(sqlx::query_as(
        "SELECT a.series_id, a.kind, a.number, a.tries, a.release_group, t.infohash, t.source_id, \
                COALESCE((SELECT d.title FROM rule_decisions d WHERE d.series_id = a.series_id AND d.kind = a.kind \
                  AND d.number = a.number AND d.decision IN ('grab', 'upgrade') ORDER BY d.id DESC LIMIT 1), t.name) AS title, \
                t.picked_by, t.rule_id, \
                (SELECT d.group_id FROM rule_decisions d WHERE d.series_id = a.series_id AND d.kind = a.kind \
                  AND d.number = a.number AND d.decision IN ('grab', 'upgrade') ORDER BY d.id DESC LIMIT 1) AS group_id, \
                EXISTS (SELECT 1 FROM files f JOIN units u ON u.id = f.unit_id WHERE u.series_id = a.series_id \
                  AND u.kind = a.kind AND u.number = a.number AND f.missing_at IS NULL) AS has_file \
         FROM auto_units a JOIN torrents t ON t.infohash = a.infohash \
         WHERE a.state = 'taken' AND t.mode = ?1 AND t.picked_by IS NOT NULL AND t.state = 'error' AND t.error LIKE 'safety:%' \
         ORDER BY a.series_id, a.number",
    )
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?)
}

// ── the log ─────────────────────────────────────────────────────────────

/// What was decided about a release.
#[derive(Debug, Clone)]
pub struct Note {
    pub mode: Mode,
    pub origin: Origin,
    pub rule_id: Option<i64>,
    pub group_id: Option<i64>,
    /// `None`: a group brought out something that is not in the library.
    pub series_id: Option<i64>,
    pub unit: Option<(String, f64)>,
    pub source_id: Option<String>,
    pub infohash: Option<String>,
    pub group: Option<String>,
    pub title: String,
    pub decision: Decision,
    pub reason: String,
    pub published_at: Option<i64>,
}

/// Writes down what was not said of the same release before.
pub async fn note(db: &Db, notes: Vec<Note>, at: i64) -> Result<(), IpcError> {
    if notes.is_empty() {
        return Ok(());
    }
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            for one in notes {
                let (kind, number) = one.unit.unzip();
                sqlx::query(
                    "INSERT INTO rule_decisions (mode, origin, rule_id, group_id, series_id, kind, number, source_id, infohash, \
                       release_group, title, decision, reason, published_at, at) \
                     SELECT ?1, ?14, (SELECT id FROM follow_rules WHERE id = ?2), (SELECT id FROM followed_groups WHERE id = ?15), \
                       ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13 \
                     WHERE NOT EXISTS (SELECT 1 FROM rule_decisions WHERE series_id IS ?3 AND kind IS ?4 AND number IS ?5 \
                       AND title = ?9 AND decision = ?10 AND reason = ?11)",
                )
                .bind(one.mode.as_str())
                .bind(one.rule_id)
                .bind(one.series_id)
                .bind(kind)
                .bind(number)
                .bind(one.source_id)
                .bind(one.infohash)
                .bind(one.group)
                .bind(one.title)
                .bind(one.decision.as_str())
                .bind(one.reason)
                .bind(one.published_at)
                .bind(at)
                .bind(one.origin.as_str())
                .bind(one.group_id)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// What is older than two weeks goes, unless it still waits for the user.
pub async fn prune(db: &Db, now: i64) -> Result<(), IpcError> {
    let query = sqlx::query(
        "DELETE FROM rule_decisions WHERE at < ?1 AND NOT (decision = 'ask' AND EXISTS (SELECT 1 FROM auto_units a \
           WHERE a.series_id = rule_decisions.series_id AND a.kind = rule_decisions.kind AND a.number = rule_decisions.number \
             AND a.state = 'waiting'))",
    )
    .bind(now - KEEP_DAYS * DAY);
    db.execute(Priority::Background, query).await?;
    Ok(())
}

/// Not of a series that is out of sight. What is not in the library is judged by its source. `$hide` leaves out 18+.
macro_rules! in_sight {
    ($hide:literal) => {
        concat!(
            "NOT (",
            $hide,
            " AND (COALESCE(json_extract(s.metadata_json, '$.adult'), 0) OR d.series_id IS NULL AND d.source_id IN \
               (SELECT id FROM sources WHERE json_extract(manifest_json, '$.nsfw') = 1 \
                  OR json_extract(manifest_json, '$.contentWarning') = 'adult'))) \
             AND (d.series_id IS NULL OR d.series_id NOT IN (SELECT series_id FROM veiled)) "
        )
    };
}

macro_rules! decisions {
    ($($rest:expr),+) => {
        concat!(
            "SELECT d.id, d.origin, d.group_id, d.series_id, d.kind, d.number, d.title, d.release_group, d.source_id, d.decision, \
                    d.reason, d.published_at, d.at, d.infohash, EXISTS (SELECT 1 FROM auto_units a WHERE a.series_id = d.series_id \
                      AND a.kind = d.kind AND a.number = d.number AND a.state = 'waiting') AS open FROM rule_decisions d ",
            $($rest),+
        )
    };
}

fn read_decision(row: &SqliteRow) -> Result<RuleDecision, sqlx::Error> {
    let kind: Option<String> = row.try_get("kind")?;
    let number: Option<f64> = row.try_get("number")?;
    Ok(RuleDecision {
        id: Some(row.try_get("id")?),
        origin: Origin::of(&row.try_get::<String, _>("origin")?).unwrap_or(Origin::Rule),
        series_id: row.try_get("series_id")?,
        unit: kind
            .zip(number)
            .map(|(kind, number)| UnitName { kind, number }),
        title: row.try_get("title")?,
        group: row.try_get("release_group")?,
        source_id: row.try_get("source_id")?,
        decision: Decision::of(&row.try_get::<String, _>("decision")?),
        reason: row.try_get("reason")?,
        until: None,
        published_at: row.try_get("published_at")?,
        at: row.try_get("at")?,
    })
}

/// 50 decisions, the newest first, from before the one with the ID `before`.
pub async fn log(
    db: &Db,
    mode: Mode,
    series_id: Option<i64>,
    before: Option<i64>,
    hide18: bool,
) -> Result<Vec<RuleDecision>, IpcError> {
    let rows = sqlx::query(decisions!(
        "LEFT JOIN series s ON s.id = d.series_id \
         WHERE d.mode = ?1 AND (?2 IS NULL OR d.series_id = ?2) AND (?3 IS NULL OR d.id < ?3) AND ",
        in_sight!("?4"),
        "ORDER BY d.id DESC LIMIT ?5"
    ))
    .bind(mode.as_str())
    .bind(series_id)
    .bind(before)
    .bind(hide18)
    .bind(PAGE)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows.iter().map(read_decision).collect::<Result<_, _>>()?)
}

/// What came out of what is followed, the newest first: one decision for each episode, the last that says something. With
/// `before`, the page after the decision with that ID. With `since`, only what nothing was known of before that time, and
/// not what a group brought out that is only shown.
pub async fn came_out(
    db: &Db,
    mode: Mode,
    before: Option<i64>,
    since: Option<i64>,
    hide18: bool,
) -> Result<Vec<RuleDecision>, IpcError> {
    let rows = sqlx::query(decisions!(
        "JOIN (SELECT id, ROW_NUMBER() OVER (PARTITION BY series_id, kind, number, CASE WHEN series_id IS NULL THEN title END \
                        ORDER BY decision IN ('skip', 'seen') AND reason <> 'refused', id DESC) AS place, \
                      MIN(at) OVER (PARTITION BY series_id, kind, number, CASE WHEN series_id IS NULL THEN title END) AS first_at \
               FROM rule_decisions WHERE mode = ?1 AND (decision = 'seen' OR series_id IS NOT NULL AND number IS NOT NULL)) one \
           ON one.id = d.id \
         LEFT JOIN series s ON s.id = d.series_id \
         WHERE one.place = 1 AND (?2 IS NULL OR d.id < ?2) \
           AND (?3 IS NULL OR (one.first_at > ?3 AND d.reason <> 'refused' AND d.decision <> 'seen')) AND ",
        in_sight!("?4"),
        "ORDER BY d.id DESC LIMIT ?5"
    ))
    .bind(mode.as_str())
    .bind(before)
    .bind(since)
    .bind(hide18)
    .bind(PAGE)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows.iter().map(read_decision).collect::<Result<_, _>>()?)
}

/// What waits for the user: the last question about each episode.
pub async fn open(db: &Db, mode: Mode, hide18: bool) -> Result<Vec<RuleDecision>, IpcError> {
    let rows = sqlx::query(decisions!(
        "JOIN series s ON s.id = d.series_id \
         WHERE d.mode = ?1 AND d.decision = 'ask' AND open \
           AND NOT EXISTS (SELECT 1 FROM rule_decisions later WHERE later.series_id = d.series_id AND later.kind = d.kind \
             AND later.number = d.number AND later.decision = 'ask' AND later.id > d.id) \
           AND NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) \
           AND d.series_id NOT IN (SELECT series_id FROM veiled) \
         ORDER BY d.series_id, d.kind, d.number"
    ))
    .bind(mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows.iter().map(read_decision).collect::<Result<_, _>>()?)
}

/// The last thing a rule did, or else the last one it passed over.
async fn last_decision(db: &Db, series_id: i64) -> Result<Option<RuleDecision>, IpcError> {
    let row = sqlx::query(decisions!(
        "WHERE d.series_id = ?1 ORDER BY d.decision = 'skip', d.id DESC LIMIT 1"
    ))
    .bind(series_id)
    .fetch_optional(&db.reader)
    .await?;
    Ok(row.as_ref().map(read_decision).transpose()?)
}

/// A decision, with what the page does not need.
pub struct Kept {
    pub said: RuleDecision,
    pub infohash: Option<String>,
    pub group_id: Option<i64>,
    /// It still waits for an answer.
    pub open: bool,
}

pub async fn decision(db: &Db, id: i64) -> Result<Option<Kept>, IpcError> {
    let row = sqlx::query(decisions!("WHERE d.id = ?1"))
        .bind(id)
        .fetch_optional(&db.reader)
        .await?;
    let Some(row) = row else {
        return Ok(None);
    };
    let said = read_decision(&row)?;
    Ok(Some(Kept {
        open: said.decision == Decision::Ask && row.try_get::<bool, _>("open")?,
        infohash: row.try_get("infohash")?,
        group_id: row.try_get("group_id")?,
        said,
    }))
}

/// The releases that were held back, by infohash and by name: they are not tried again.
pub async fn held_back(db: &Db, series_id: i64) -> Result<HashSet<String>, IpcError> {
    let rows: Vec<(String, Option<String>)> = sqlx::query_as(
        "SELECT title, infohash FROM rule_decisions WHERE series_id = ?1 AND decision = 'hold'",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows
        .into_iter()
        .flat_map(|(title, infohash)| [Some(title), infohash])
        .flatten()
        .collect())
}

pub async fn waiting(db: &Db, mode: Mode) -> Result<usize, IpcError> {
    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM auto_units a JOIN series s ON s.id = a.series_id WHERE a.state = 'waiting' AND s.mode = ?1",
    )
    .bind(mode.as_str())
    .fetch_one(&db.reader)
    .await?;
    Ok(count as usize)
}

// ── small things to remember ────────────────────────────────────────────

/// When each source last showed its newest page, in milliseconds.
pub async fn looks(db: &Db) -> Result<HashMap<String, i64>, IpcError> {
    let raw: Option<String> =
        sqlx::query_scalar("SELECT value FROM app_state WHERE key = 'rules.looks'")
            .fetch_optional(&db.reader)
            .await?;
    Ok(raw
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default())
}

pub async fn keep_looks(db: &Db, looks: &HashMap<String, i64>, at: i64) -> Result<(), IpcError> {
    let query = sqlx::query(
        "INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES ('rules.looks', ?1, ?2)",
    )
    .bind(text(looks))
    .bind(at);
    db.execute(Priority::Background, query).await?;
    Ok(())
}
