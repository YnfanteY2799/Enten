//! The IDs of series at the trackers: one per tracker and series (`series_external_ids`). Everything that looks for a series by
//! an ID, or gives it one, goes through here.
//!
//! `series.anilist_id`, `mal_id` and `kitsu_id` get a copy until a migration after M11 takes them out. Nothing reads them.

use sqlx::{SqliteConnection, SqliteExecutor};

use super::{Provider, SeriesRef};
use crate::settings::Mode;

/// The ID that a tracker has for `series $series`, as a number, or NULL.
macro_rules! id_sql {
    ($series:literal, $provider:literal) => {
        concat!(
            "(SELECT CAST(ids.external_id AS INTEGER) FROM series_external_ids ids WHERE ids.series_id = ",
            $series,
            ".id AND ids.provider = '",
            $provider,
            "')"
        )
    };
}
pub(crate) use id_sql;

macro_rules! anilist_id_sql {
    ($series:literal) => {
        $crate::trackers::ids::id_sql!($series, "anilist")
    };
}
pub(crate) use anilist_id_sql;

macro_rules! mal_id_sql {
    ($series:literal) => {
        $crate::trackers::ids::id_sql!($series, "mal")
    };
}
pub(crate) use mal_id_sql;

/// The local ids of the series whose AniList IDs are in the JSON array `$list`.
macro_rules! series_of_anilist_sql {
    ($list:literal) => {
        concat!(
            "(SELECT ids.series_id FROM json_each(",
            $list,
            ") one CROSS JOIN series_external_ids ids \
               WHERE ids.provider = 'anilist' AND ids.mode IN ('anime','manga') AND ids.external_id = CAST(one.value AS TEXT))"
        )
    };
}
pub(crate) use series_of_anilist_sql;

/// Where an ID comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Origin {
    /// A tracker said it: its own, or the one it knows another tracker has.
    Provider,
}

impl Origin {
    fn as_str(self) -> &'static str {
        match self {
            Self::Provider => "provider",
        }
    }
}

/// The local series with this ID.
pub async fn find<'e>(
    on: impl SqliteExecutor<'e>,
    mode: Mode,
    series: &SeriesRef,
) -> Result<Option<i64>, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT series_id FROM series_external_ids WHERE provider = ?1 AND mode = ?2 AND external_id = ?3",
    )
    .bind(series.provider.as_str())
    .bind(mode.as_str())
    .bind(&series.id)
    .fetch_optional(on)
    .await
}

/// Gives a series an ID, unless it has one of that tracker already or another series has this one. Says whether it did.
pub async fn give(
    conn: &mut SqliteConnection,
    series_id: i64,
    mode: Mode,
    series: &SeriesRef,
    origin: Origin,
) -> Result<bool, sqlx::Error> {
    let done = sqlx::query(
        "INSERT INTO series_external_ids (series_id, provider, mode, external_id, origin) VALUES (?1, ?2, ?3, ?4, ?5) \
         ON CONFLICT DO NOTHING",
    )
    .bind(series_id)
    .bind(series.provider.as_str())
    .bind(mode.as_str())
    .bind(&series.id)
    .bind(origin.as_str())
    .execute(&mut *conn)
    .await?;
    if done.rows_affected() == 0 {
        return Ok(false);
    }
    let copy = match series.provider {
        Provider::Anilist => "UPDATE series SET anilist_id = CAST(?2 AS INTEGER) WHERE id = ?1",
        Provider::Mal => "UPDATE series SET mal_id = CAST(?2 AS INTEGER) WHERE id = ?1",
        Provider::Kitsu => "UPDATE series SET kitsu_id = CAST(?2 AS INTEGER) WHERE id = ?1",
    };
    sqlx::query(copy)
        .bind(series_id)
        .bind(&series.id)
        .execute(conn)
        .await?;
    Ok(true)
}

/// For tests that write into `series` themselves: gives the IDs in its columns their rows, as 0048 did.
#[cfg(test)]
pub(crate) const FROM_COLUMNS: &str = "INSERT INTO series_external_ids (series_id, provider, mode, external_id, origin) \
     SELECT id, 'anilist', mode, CAST(anilist_id AS TEXT), 'provider' FROM series WHERE anilist_id IS NOT NULL \
     UNION ALL SELECT id, 'mal', mode, CAST(mal_id AS TEXT), 'provider' FROM series WHERE mal_id IS NOT NULL";

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};

    use regex::Regex;

    use super::*;
    use crate::db::{self, Db, Priority};

    async fn rig() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        db.execute(
            Priority::User,
            sqlx::query(
                "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES \
                 (1, 'anime', 'One', 0, 0), (2, 'anime', 'Two', 0, 0), (3, 'manga', 'Book', 0, 0)",
            ),
        )
        .await
        .unwrap();
        (dir, db)
    }

    async fn gives(db: &Db, series_id: i64, mode: Mode, series: SeriesRef) -> bool {
        db.write(Priority::User, move |conn| {
            Box::pin(async move { give(conn, series_id, mode, &series, Origin::Provider).await })
        })
        .await
        .unwrap()
    }

    #[tokio::test]
    async fn an_id_belongs_to_one_series_of_a_mode() {
        let (_dir, db) = rig().await;
        let five = SeriesRef::new(Provider::Mal, 5);
        assert!(gives(&db, 1, Mode::Anime, five.clone()).await);
        assert!(!gives(&db, 2, Mode::Anime, five.clone()).await, "taken");
        let six = SeriesRef::new(Provider::Mal, 6);
        assert!(!gives(&db, 1, Mode::Anime, six.clone()).await, "it has one");
        // MyAnimeList counts manga apart, so the same number is another series.
        assert!(gives(&db, 3, Mode::Manga, five.clone()).await);

        let of = async |mode, series: &SeriesRef| find(&db.reader, mode, series).await.unwrap();
        assert_eq!(of(Mode::Anime, &five).await, Some(1));
        assert_eq!(of(Mode::Manga, &five).await, Some(3));
        assert_eq!(of(Mode::Anime, &six).await, None);
        assert_eq!(of(Mode::Anime, &SeriesRef::anilist(5)).await, None);

        let copies: Vec<Option<i64>> = sqlx::query_scalar("SELECT mal_id FROM series ORDER BY id")
            .fetch_all(&db.reader)
            .await
            .unwrap();
        assert_eq!(copies, [Some(5), None, Some(5)]);
    }

    #[tokio::test]
    async fn the_ids_go_with_their_series() {
        let (_dir, db) = rig().await;
        gives(&db, 1, Mode::Anime, SeriesRef::anilist(9)).await;
        db.execute(
            Priority::User,
            sqlx::query("DELETE FROM series WHERE id = 1"),
        )
        .await
        .unwrap();
        assert!(gives(&db, 2, Mode::Anime, SeriesRef::anilist(9)).await);
    }

    fn sources(folder: &Path, into: &mut Vec<PathBuf>) {
        for one in std::fs::read_dir(folder).unwrap() {
            let path = one.unwrap().path();
            if path.is_dir() {
                sources(&path, into);
            } else if path.extension().is_some_and(|ext| ext == "rs") {
                into.push(path);
            }
        }
    }

    /// The code of a file without its tests, which are always at the end.
    fn code(path: &Path) -> Option<String> {
        let name = path.to_string_lossy().replace('\\', "/");
        if name.ends_with("tests.rs") || name.contains("/tests/") {
            return None;
        }
        let text = std::fs::read_to_string(path).unwrap();
        let end = Regex::new(r"(?m)^#\[cfg\(test\)\]\r?\n(pub(\(\w+\))? )?mod ").unwrap();
        let end = end.find(&text).map_or(text.len(), |found| found.start());
        Some(text[..end].to_string())
    }

    /// Only the module of AniList has its address, and nobody reads the old columns.
    #[test]
    fn anilist_is_known_in_one_place() {
        let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let address = Regex::new(r"anilist\\?\.co\b").unwrap();
        let column = Regex::new(
            r#"\b[sp]\.(anilist|mal|kitsu)_id\b|\b(anilist|mal|kitsu)_id\b[^;"]*\bFROM series\b|\bFROM series\b[^;"]*\b(anilist|mal|kitsu)_id\b"#,
        )
        .unwrap();
        let label = Regex::new(r"\bAS (anilist|mal|kitsu)_id\b").unwrap();
        let mut files = Vec::new();
        sources(&src, &mut files);
        assert!(files.len() > 100);
        for path in files {
            let Some(code) = code(&path) else { continue };
            let name = path.strip_prefix(&src).unwrap().to_string_lossy();
            let name = name.replace('\\', "/");
            if !name.starts_with("trackers/anilist") {
                assert!(!address.is_match(&code), "{name} has an address of AniList");
            }
            if name == "trackers/ids.rs" {
                continue;
            }
            // The name an answer gives its own column is not one of `series`.
            let code = label.replace_all(&code, "");
            for found in column.find_iter(&code) {
                // `people` has a column with that name too, and is called `p` there.
                let people = name == "series/people/read.rs" && found.as_str() == "p.anilist_id";
                assert!(people, "{name} reads an old column: {}", found.as_str());
            }
        }
    }
}
