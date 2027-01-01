//! Cleanup rules (D-93): "watched episodes go after 7 days, the last 2 stay". To the recycle bin, and never of a favorite.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use super::seen::{self, SeenFile};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;

pub(super) const DAY: i64 = 86_400_000;
/// How often the note comes.
const WEEK: i64 = 7 * DAY;
/// How long what went is remembered.
const REMEMBERED: i64 = 90 * DAY;

/// `CleanupRule` in `ipc.md`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct Rule {
    /// Nothing goes, whatever a wider rule says.
    pub never: bool,
    /// After it was watched or read.
    pub days: i64,
    /// So many of the last ones stay.
    pub keep: i64,
}

impl Rule {
    /// Of two, what leaves the most.
    fn careful(self, other: Self) -> Self {
        Self {
            never: self.never || other.never,
            days: self.days.max(other.days),
            keep: self.keep.max(other.keep),
        }
    }
}

/// What a rule is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Scope {
    Mode,
    Category(i64),
    Series(i64),
}

impl Scope {
    pub fn of(series_id: Option<i64>, collection_id: Option<i64>) -> Result<Self, IpcError> {
        match (series_id, collection_id) {
            (None, None) => Ok(Self::Mode),
            (None, Some(id)) => Ok(Self::Category(id)),
            (Some(id), None) => Ok(Self::Series(id)),
            _ => Err(IpcError::new("invalid_args", "a series or a category")),
        }
    }

    /// (series, category)
    fn ids(self) -> (Option<i64>, Option<i64>) {
        match self {
            Self::Mode => (None, None),
            Self::Category(id) => (None, Some(id)),
            Self::Series(id) => (Some(id), None),
        }
    }
}

/// The rules of a mode and what they need to know of its series.
struct Book {
    rules: HashMap<Scope, Rule>,
    /// By series.
    categories: HashMap<i64, Vec<i64>>,
    favorites: HashSet<i64>,
}

impl Book {
    async fn read(db: &Db, mode: Mode) -> Result<Self, IpcError> {
        let rows = sqlx::query_as::<_, (Option<i64>, Option<i64>, bool, i64, i64)>(
            "SELECT series_id, collection_id, never, days, keep FROM cleanup_rules WHERE mode = ?1",
        )
        .bind(mode.as_str())
        .fetch_all(&db.reader)
        .await?;
        let mut rules = HashMap::new();
        for (series, category, never, days, keep) in rows {
            rules.insert(Scope::of(series, category)?, Rule { never, days, keep });
        }
        let shelved: Vec<(i64, i64)> = sqlx::query_as(
            "SELECT ci.series_id, ci.collection_id FROM collection_items ci JOIN collections c ON c.id = ci.collection_id WHERE c.mode = ?1",
        )
        .bind(mode.as_str())
        .fetch_all(&db.reader)
        .await?;
        let mut categories: HashMap<i64, Vec<i64>> = HashMap::new();
        for (series, category) in shelved {
            categories.entry(series).or_default().push(category);
        }
        let favorites =
            sqlx::query_scalar("SELECT ref FROM favorites WHERE mode = ?1 AND kind = 'series'")
                .bind(mode.as_str())
                .fetch_all(&db.reader)
                .await?
                .into_iter()
                .collect();
        Ok(Self {
            rules,
            categories,
            favorites,
        })
    }

    /// The rule a series follows, and where it comes from: its own, else the most careful of its categories, else the one for all.
    fn rule(&self, series: i64) -> Option<(Rule, Vec<Scope>)> {
        let own = Scope::Series(series);
        if let Some(rule) = self.rules.get(&own) {
            return Some((*rule, vec![own]));
        }
        let shelves: Vec<Scope> = self
            .categories
            .get(&series)
            .into_iter()
            .flatten()
            .map(|id| Scope::Category(*id))
            .filter(|scope| self.rules.contains_key(scope))
            .collect();
        if let Some(rule) = shelves
            .iter()
            .filter_map(|scope| self.rules.get(scope).copied())
            .reduce(Rule::careful)
        {
            return Some((rule, shelves));
        }
        self.rules
            .get(&Scope::Mode)
            .map(|rule| (*rule, vec![Scope::Mode]))
    }

    /// What goes now, by series. With `only`, of the series that follow that one.
    fn due(&self, files: Vec<SeenFile>, only: Option<Scope>, now: i64) -> Vec<Vec<SeenFile>> {
        let mut out = Vec::new();
        for files in files.chunk_by(|a, b| a.series_id == b.series_id) {
            let series = files[0].series_id;
            let Some((rule, from)) = self.rule(series) else {
                continue;
            };
            if rule.never
                || self.favorites.contains(&series)
                || only.is_some_and(|only| !from.contains(&only))
            {
                continue;
            }
            // The last ones by when they were done, and by number when that was at once.
            let mut last: Vec<(Option<i64>, usize, i64)> = files
                .iter()
                .enumerate()
                .map(|(place, file)| (file.at, place, file.unit_id))
                .collect();
            last.sort_unstable_by(|a, b| b.cmp(a));
            let mut stay: Vec<i64> = Vec::new();
            for (_, _, unit) in last {
                if stay.len() as i64 >= rule.keep {
                    break;
                }
                if !stay.contains(&unit) {
                    stay.push(unit);
                }
            }
            let go: Vec<SeenFile> = files
                .iter()
                .filter(|file| {
                    // One that is being shared waits until that is over.
                    !file.shared
                        && !stay.contains(&file.unit_id)
                        && file.at.is_some_and(|at| {
                            at.max(file.added_at.unwrap_or(0)) + rule.days * DAY <= now
                        })
                })
                .cloned()
                .collect();
            if !go.is_empty() {
                out.push(go);
            }
        }
        out
    }
}

/// What goes now in a mode, by series.
pub(super) async fn due(db: &Db, mode: Mode) -> Result<Vec<Vec<SeenFile>>, IpcError> {
    let book = Book::read(db, mode).await?;
    if book.rules.is_empty() {
        return Ok(Vec::new());
    }
    let files = seen::files(db, mode, false).await?;
    Ok(book.due(files, None, now_ms()))
}

/// `CleanupLook` in `ipc.md`: what a rule would send to the recycle bin now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Look {
    pub files: usize,
    pub bytes: i64,
    /// The most bytes first.
    pub series: Vec<LookSeries>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LookSeries {
    pub series_id: i64,
    pub files: usize,
    pub bytes: i64,
}

/// `cleanup_look`: before it is saved.
pub async fn look(
    db: &Db,
    mode: Mode,
    hide18: bool,
    scope: Scope,
    rule: Rule,
) -> Result<Look, IpcError> {
    check(rule)?;
    let mut book = Book::read(db, mode).await?;
    book.rules.insert(scope, rule);
    let veiled: Vec<i64> = sqlx::query_scalar("SELECT series_id FROM veiled")
        .fetch_all(&db.reader)
        .await?;
    let mut files = seen::files(db, mode, hide18).await?;
    files.retain(|file| !veiled.contains(&file.series_id));
    let mut series: Vec<LookSeries> = book
        .due(files, Some(scope), now_ms())
        .into_iter()
        .map(|files| LookSeries {
            series_id: files[0].series_id,
            files: files.len(),
            bytes: files.iter().map(|file| file.bytes).sum(),
        })
        .collect();
    series.sort_by_key(|one| (std::cmp::Reverse(one.bytes), one.series_id));
    Ok(Look {
        files: series.iter().map(|one| one.files).sum(),
        bytes: series.iter().map(|one| one.bytes).sum(),
        series,
    })
}

fn check(rule: Rule) -> Result<(), IpcError> {
    if (0..=3650).contains(&rule.days) && (0..=999).contains(&rule.keep) {
        return Ok(());
    }
    Err(IpcError::new(
        "invalid_args",
        "0 to 3650 days, and 0 to 999 that stay",
    ))
}

/// `cleanup_set`. `None` takes the rule away.
pub(super) async fn put(
    db: &Db,
    mode: Mode,
    scope: Scope,
    rule: Option<Rule>,
) -> Result<(), IpcError> {
    if let Some(rule) = rule {
        check(rule)?;
    }
    let (series, category) = scope.ids();
    let fits: bool = sqlx::query_scalar(
        "SELECT (?1 IS NULL OR EXISTS (SELECT 1 FROM series WHERE id = ?1 AND mode = ?3)) \
            AND (?2 IS NULL OR EXISTS (SELECT 1 FROM collections WHERE id = ?2 AND mode = ?3))",
    )
    .bind(series)
    .bind(category)
    .bind(mode.as_str())
    .fetch_one(&db.reader)
    .await?;
    if !fits {
        return Err(IpcError::new(
            "not_found",
            "that series or category is not there",
        ));
    }
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM cleanup_rules WHERE mode = ?1 AND series_id IS ?2 AND collection_id IS ?3")
                .bind(mode.as_str())
                .bind(series)
                .bind(category)
                .execute(&mut *conn)
                .await?;
            if let Some(rule) = rule {
                sqlx::query("INSERT INTO cleanup_rules (mode, series_id, collection_id, never, days, keep) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
                    .bind(mode.as_str())
                    .bind(series)
                    .bind(category)
                    .bind(rule.never)
                    .bind(rule.days)
                    .bind(rule.keep)
                    .execute(&mut *conn)
                    .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// Writes down what went: of `files`, the ones that the library does not have any more.
pub(super) async fn went(db: &Db, files: Vec<SeenFile>) -> Result<(), IpcError> {
    let now = now_ms();
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            sqlx::query("DELETE FROM cleaned_files WHERE at < ?1")
                .bind(now - REMEMBERED)
                .execute(&mut *conn)
                .await?;
            for file in files {
                let name = Path::new(&file.path).file_name().map_or_else(
                    || file.path.clone(),
                    |name| name.to_string_lossy().into_owned(),
                );
                sqlx::query(
                    "INSERT INTO cleaned_files (series_id, name, bytes, at) SELECT ?1, ?2, ?3, ?4 \
                     WHERE NOT EXISTS (SELECT 1 FROM files WHERE id = ?5)",
                )
                .bind(file.series_id)
                .bind(name)
                .bind(file.bytes)
                .bind(now)
                .bind(file.id)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// `CleanupLine` in `ipc.md`: a rule and what it is for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub series_id: Option<i64>,
    pub collection_id: Option<i64>,
    /// Of the series or the category.
    pub name: Option<String>,
    #[serde(flatten)]
    #[sqlx(flatten)]
    pub rule: Rule,
}

/// A file that went.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Went {
    pub series_id: i64,
    pub title: String,
    pub name: String,
    pub bytes: i64,
    pub at: i64,
}

/// What went since the last note.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, FromRow)]
pub struct Note {
    pub files: i64,
    pub bytes: i64,
    /// The first of them.
    pub since: i64,
}

/// `Cleanup` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Cleanup {
    /// The one for all first, then the categories, then the series.
    pub rules: Vec<Line>,
    /// In the last 90 days, the last one first.
    pub went: Vec<Went>,
    /// Once a week, until it was seen.
    pub note: Option<Note>,
}

/// Not adult while those are hidden, and not of a hidden category.
macro_rules! in_sight {
    () => {
        "NOT (?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0)) AND s.id NOT IN (SELECT series_id FROM veiled)"
    };
}

macro_rules! title_sql {
    () => {
        "COALESCE(NULLIF(s.title_user, \'\'), NULLIF(s.title_english, \'\'), s.title_romaji)"
    };
}

/// `cleanup_list`.
pub async fn list(db: &Db, mode: Mode, hide18: bool) -> Result<Cleanup, IpcError> {
    let rules = sqlx::query_as(concat!(
        "SELECT r.series_id, r.collection_id, COALESCE(c.name, ", title_sql!(), ") AS name, r.never, r.days, r.keep \
         FROM cleanup_rules r LEFT JOIN collections c ON c.id = r.collection_id LEFT JOIN series s ON s.id = r.series_id \
         WHERE r.mode = ?1 AND (COALESCE(c.hidden, 0) = 0 OR NOT EXISTS (SELECT 1 FROM app_state WHERE key = 'veil' AND value = '1')) AND (s.id IS NULL OR (", in_sight!(), ")) \
         ORDER BY r.series_id IS NOT NULL, r.collection_id IS NOT NULL, c.position, name COLLATE NOCASE",
    ))
    .bind(mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    let went = sqlx::query_as(concat!(
        "SELECT w.series_id, ",
        title_sql!(),
        " AS title, w.name, w.bytes, w.at FROM cleaned_files w JOIN series s ON s.id = w.series_id \
         WHERE s.mode = ?1 AND ",
        in_sight!(),
        " ORDER BY w.at DESC, w.id DESC LIMIT 200",
    ))
    .bind(mode.as_str())
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    let note: Option<Note> = sqlx::query_as(concat!(
        "SELECT COUNT(*) AS files, SUM(w.bytes) AS bytes, MIN(w.at) AS since FROM cleaned_files w JOIN series s ON s.id = w.series_id \
         WHERE s.mode = ?1 AND ", in_sight!(), " AND w.told = 0 HAVING MIN(w.at) <= ?3",
    ))
    .bind(mode.as_str())
    .bind(hide18)
    .bind(now_ms() - WEEK)
    .fetch_optional(&db.reader)
    .await?;
    Ok(Cleanup { rules, went, note })
}

/// `cleanup_told`: the note was seen.
pub async fn told(db: &Db, mode: Mode) -> Result<(), IpcError> {
    db.execute(
        Priority::User,
        sqlx::query("UPDATE cleaned_files SET told = 1 WHERE told = 0 AND series_id IN (SELECT id FROM series WHERE mode = ?1)")
            .bind(mode.as_str()),
    )
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    const NOW: i64 = 100 * DAY;

    fn file(id: i64, series_id: i64, unit_id: i64, days_ago: i64) -> SeenFile {
        SeenFile {
            id,
            path: format!("D:/x/{id}.mkv"),
            series_id,
            unit_id,
            bytes: 10,
            at: Some(NOW - days_ago * DAY),
            added_at: None,
            shared: false,
        }
    }

    fn rule(days: i64, keep: i64) -> Rule {
        Rule {
            never: false,
            days,
            keep,
        }
    }

    fn book(rules: &[(Scope, Rule)]) -> Book {
        Book {
            rules: rules.iter().copied().collect(),
            categories: HashMap::from([(1, vec![7, 8]), (2, vec![7])]),
            favorites: HashSet::from([9]),
        }
    }

    fn ids(found: Vec<Vec<SeenFile>>) -> Vec<i64> {
        found.into_iter().flatten().map(|file| file.id).collect()
    }

    #[test]
    fn the_days_the_last_ones_and_the_favorites() {
        let book = book(&[(Scope::Mode, rule(7, 2))]);
        // Four done long ago, and one of them in two versions.
        let mut files = vec![
            file(1, 3, 31, 20),
            file(2, 3, 32, 19),
            file(3, 3, 32, 19),
            file(4, 3, 33, 18),
            file(5, 3, 34, 18),
        ];
        assert_eq!(ids(book.due(files.clone(), None, NOW)), [1, 2, 3]);
        // Shared, without a date, and one that came to be watched again.
        files[0].shared = true;
        files[1].at = None;
        files[2].added_at = Some(NOW - DAY);
        assert!(book.due(files, None, NOW).is_empty());
        let recent = vec![file(1, 3, 31, 6), file(2, 3, 32, 5), file(3, 3, 33, 4)];
        assert!(book.due(recent, None, NOW).is_empty());
        let favorite = (1..9).map(|n| file(n, 9, n, 50)).collect();
        assert!(book.due(favorite, None, NOW).is_empty());
    }

    #[test]
    fn the_nearest_rule_counts_and_of_two_the_careful_one() {
        let never = Rule {
            never: true,
            ..rule(0, 0)
        };
        let mut book = book(&[
            (Scope::Mode, rule(0, 0)),
            (Scope::Category(7), rule(30, 0)),
            (Scope::Category(8), rule(1, 3)),
        ]);
        assert_eq!(book.rule(1).unwrap().0, rule(30, 3));
        assert_eq!(book.rule(2).unwrap().0, rule(30, 0));
        assert_eq!(book.rule(3).unwrap().0, rule(0, 0));
        book.rules.insert(Scope::Series(3), never);
        let files = vec![file(1, 2, 21, 40), file(2, 3, 31, 40), file(3, 4, 41, 40)];
        assert_eq!(ids(book.due(files.clone(), None, NOW)), [1, 3]);
        assert_eq!(ids(book.due(files, Some(Scope::Mode), NOW)), [3]);
    }

    #[tokio::test]
    async fn rules_are_kept_and_the_note_comes_after_a_week() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'One', 0, 0), (2, 'manga', 'Book', 0, 0)",
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (1, 'completed', 0, 0)",
            "INSERT INTO collections (id, mode, name, position, created_at) VALUES (7, 'anime', 'Weekly', 0, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (11, 1, 'episode', 1), (12, 1, 'episode', 2)",
            "INSERT INTO progress (unit_id, completed, completed_at, updated_at) VALUES (11, 1, 5, 5), (12, 1, 6, 6)",
            "INSERT INTO files (id, series_id, unit_id, path, size_bytes, mtime, seen_at) VALUES \
             (1, 1, 11, 'D:/a/1.mkv', 10, 0, 0), (2, 1, 12, 'D:/a/2.mkv', 20, 0, 0)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        let run = |sql: &'static str| db.execute(Priority::User, sqlx::query(sql));
        put(&db, Mode::Anime, Scope::Mode, Some(rule(7, 1)))
            .await
            .unwrap();
        // They came a moment ago.
        assert!(due(&db, Mode::Anime).await.unwrap().is_empty());
        run("UPDATE files SET added_at = NULL").await.unwrap();
        let go = due(&db, Mode::Anime).await.unwrap();
        assert_eq!(go[0][0].id, 1);
        assert!(due(&db, Mode::Manga).await.unwrap().is_empty());

        let all = look(&db, Mode::Anime, true, Scope::Series(1), rule(0, 0))
            .await
            .unwrap();
        assert_eq!((all.files, all.bytes, all.series.len()), (2, 30, 1));
        put(&db, Mode::Anime, Scope::Series(1), Some(rule(1, 0)))
            .await
            .unwrap();
        put(&db, Mode::Anime, Scope::Series(1), Some(rule(2, 5)))
            .await
            .unwrap();
        put(&db, Mode::Anime, Scope::Category(7), Some(rule(3, 0)))
            .await
            .unwrap();
        let names = |found: &Cleanup| -> Vec<Option<String>> {
            found.rules.iter().map(|line| line.name.clone()).collect()
        };
        let found = list(&db, Mode::Anime, true).await.unwrap();
        assert_eq!(
            names(&found),
            [None, Some("Weekly".into()), Some("One".into())]
        );
        assert_eq!(found.rules[2].rule, rule(2, 5));
        put(&db, Mode::Anime, Scope::Series(1), None).await.unwrap();
        run("UPDATE collections SET hidden = 1").await.unwrap();
        run("INSERT INTO app_state (key, value, updated_at) VALUES ('veil', '1', 0) ON CONFLICT (key) DO UPDATE SET value = '1'").await.unwrap();
        assert_eq!(names(&list(&db, Mode::Anime, true).await.unwrap()), [None]);

        // One that could not go to the bin is still in the library, and is not written down.
        let go: Vec<SeenFile> = go.into_iter().flatten().collect();
        went(&db, go.clone()).await.unwrap();
        assert!(list(&db, Mode::Anime, true).await.unwrap().went.is_empty());
        run("DELETE FROM files WHERE id = 1").await.unwrap();
        went(&db, go).await.unwrap();
        let found = list(&db, Mode::Anime, true).await.unwrap();
        assert_eq!(
            (found.went[0].name.as_str(), found.went[0].bytes),
            ("1.mkv", 10)
        );
        assert_eq!(found.note, None);
        run("UPDATE cleaned_files SET at = at - 8 * 86400000")
            .await
            .unwrap();
        let note = list(&db, Mode::Anime, true).await.unwrap().note.unwrap();
        assert_eq!((note.files, note.bytes), (1, 10));
        told(&db, Mode::Anime).await.unwrap();
        assert_eq!(list(&db, Mode::Anime, true).await.unwrap().note, None);

        for (scope, rule, code) in [
            (Scope::Series(2), rule(1, 1), "not_found"),
            (Scope::Category(9), rule(1, 1), "not_found"),
            (Scope::Mode, rule(-1, 1), "invalid_args"),
        ] {
            let error = put(&db, Mode::Anime, scope, Some(rule)).await.unwrap_err();
            assert_eq!(error.code, code);
        }
    }
}
