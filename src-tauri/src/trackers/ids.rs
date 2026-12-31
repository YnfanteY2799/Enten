//! The IDs of series at the trackers: one per tracker and series (`series_external_ids`). Everything that looks for a series by
//! an ID, or gives it one, goes through here.
//!
//! `series.anilist_id`, `mal_id` and `kitsu_id` get a copy until a migration after M11 takes them out. Nothing reads them.

use std::collections::BTreeMap;

use sqlx::{SqliteConnection, SqliteExecutor};

use super::{Main, Provider, SeriesRef, map};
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

/// The ID that the tracker in the parameter `$provider` has for `series $series`, as a number, or NULL.
macro_rules! id_at_sql {
    ($series:literal, $provider:literal) => {
        concat!(
            "(SELECT CAST(ids.external_id AS INTEGER) FROM series_external_ids ids WHERE ids.series_id = ",
            $series,
            ".id AND ids.provider = ",
            $provider,
            ")"
        )
    };
}
pub(crate) use id_at_sql;

/// Every ID of `series $series`, for [`Ids::read`].
macro_rules! ids_sql {
    ($series:literal) => {
        concat!(
            "(SELECT json_group_object(ids.provider, ids.external_id) FROM series_external_ids ids WHERE ids.series_id = ",
            $series,
            ".id)"
        )
    };
}
pub(crate) use ids_sql;

/// The IDs of one series, by tracker.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Ids(Vec<SeriesRef>);

impl Ids {
    /// From [`ids_sql`].
    pub fn read(json: Option<&str>) -> Self {
        let found: BTreeMap<String, String> = json
            .and_then(|json| serde_json::from_str(json).ok())
            .unwrap_or_default();
        Self(
            found
                .into_iter()
                .filter_map(|(provider, id)| {
                    let provider = Provider::from_label(&provider)?;
                    Some(SeriesRef { provider, id })
                })
                .collect(),
        )
    }

    pub fn at(&self, provider: Provider) -> Option<&SeriesRef> {
        self.0.iter().find(|one| one.provider == provider)
    }

    /// What the series is named by: the ID of the main tracker, else any it has.
    pub fn named(&self, main: Main) -> Option<&SeriesRef> {
        main.provider()
            .and_then(|main| self.at(main))
            .or_else(|| self.0.first())
    }

    pub fn anilist(&self) -> Option<i64> {
        self.at(Provider::Anilist).and_then(SeriesRef::anilist_id)
    }

    pub fn all(&self) -> &[SeriesRef] {
        &self.0
    }
}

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
    /// The user picked it. It counts more than all others.
    User,
    /// A tracker said it: its own, or the one it knows another tracker has.
    Provider,
    /// The ID map led there.
    Map,
    /// The title, the kind and the year are the same.
    Title,
}

impl Origin {
    fn as_str(self) -> &'static str {
        match self {
            Self::User => "user",
            Self::Provider => "provider",
            Self::Map => "map",
            Self::Title => "title",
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

/// Every ID of a series.
pub async fn of<'e>(on: impl SqliteExecutor<'e>, series_id: i64) -> Result<Ids, sqlx::Error> {
    let json: Option<String> = sqlx::query_scalar(concat!(
        "SELECT ",
        ids_sql!("s"),
        " FROM series s WHERE s.id = ?1"
    ))
    .bind(series_id)
    .fetch_optional(on)
    .await?
    .flatten();
    Ok(Ids::read(json.as_deref()))
}

/// The local series that a new entry is, by what is known of the same series elsewhere: the IDs the entry names itself, then the
/// ID map. Never one that has an ID of that tracker already, for that is another entry.
pub async fn known_as(
    conn: &mut SqliteConnection,
    mode: Mode,
    entry: &SeriesRef,
    named: &[SeriesRef],
) -> Result<Option<i64>, sqlx::Error> {
    let mut others = named.to_vec();
    for to in [Provider::Anilist, Provider::Mal, Provider::Kitsu] {
        if let Some(id) = map::lead(&mut *conn, mode, entry, to).await? {
            others.push(SeriesRef::new(to, id));
        }
    }
    for other in others.iter().filter(|one| one.provider != entry.provider) {
        let Some(id) = find(&mut *conn, mode, other).await? else {
            continue;
        };
        if of(&mut *conn, id).await?.at(entry.provider).is_none() {
            return Ok(Some(id));
        }
    }
    Ok(None)
}

/// Puts the ID the user picked in the place of the one a series has, or takes it away. `Err` is the series that has it.
pub async fn set(
    conn: &mut SqliteConnection,
    series_id: i64,
    mode: Mode,
    provider: Provider,
    id: Option<i64>,
) -> Result<Result<(), i64>, sqlx::Error> {
    let series = id.map(|id| SeriesRef::new(provider, id));
    if let Some(series) = &series
        && let Some(other) = find(&mut *conn, mode, series).await?
        && other != series_id
    {
        return Ok(Err(other));
    }
    sqlx::query("DELETE FROM series_external_ids WHERE series_id = ?1 AND provider = ?2")
        .bind(series_id)
        .bind(provider.as_str())
        .execute(&mut *conn)
        .await?;
    match &series {
        Some(series) => {
            give(conn, series_id, mode, series, Origin::User).await?;
        }
        None => copy(conn, series_id, provider, None).await?,
    }
    Ok(Ok(()))
}

/// What `series` keeps of it in its old column.
async fn copy(
    conn: &mut SqliteConnection,
    series_id: i64,
    provider: Provider,
    id: Option<&str>,
) -> Result<(), sqlx::Error> {
    sqlx::query(match provider {
        Provider::Anilist => "UPDATE series SET anilist_id = CAST(?2 AS INTEGER) WHERE id = ?1",
        Provider::Mal => "UPDATE series SET mal_id = CAST(?2 AS INTEGER) WHERE id = ?1",
        Provider::Kitsu => "UPDATE series SET kitsu_id = CAST(?2 AS INTEGER) WHERE id = ?1",
    })
    .bind(series_id)
    .bind(id)
    .execute(conn)
    .await?;
    Ok(())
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
    copy(conn, series_id, series.provider, Some(&series.id)).await?;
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

    #[test]
    fn a_series_is_named_by_the_main_tracker() {
        let ids = Ids::read(Some(r#"{"mal":"5","anilist":"7"}"#));
        assert_eq!(
            ids.named(Main::Mal),
            Some(&SeriesRef::new(Provider::Mal, 5))
        );
        assert_eq!(ids.named(Main::Kitsu), Some(&SeriesRef::anilist(7)));
        assert_eq!(ids.named(Main::Local), Some(&SeriesRef::anilist(7)));
        assert_eq!(ids.anilist(), Some(7));
        assert_eq!(Ids::read(None).named(Main::Anilist), None);
    }

    #[tokio::test]
    async fn the_user_decides_which_id_it_is() {
        let (_dir, db) = rig().await;
        gives(&db, 1, Mode::Anime, SeriesRef::new(Provider::Kitsu, 5)).await;
        gives(&db, 2, Mode::Anime, SeriesRef::new(Provider::Kitsu, 6)).await;
        let set = async |id| {
            db.write(Priority::User, move |conn| {
                Box::pin(async move { set(conn, 1, Mode::Anime, Provider::Kitsu, id).await })
            })
            .await
            .unwrap()
        };
        assert_eq!(set(Some(6)).await, Err(2), "the other one has it");
        assert_eq!(set(Some(9)).await, Ok(()));
        let ids = of(&db.reader, 1).await.unwrap();
        assert_eq!(ids.all(), [SeriesRef::new(Provider::Kitsu, 9)]);
        let origin: String =
            sqlx::query_scalar("SELECT origin FROM series_external_ids WHERE series_id = 1")
                .fetch_one(&db.reader)
                .await
                .unwrap();
        assert_eq!(origin, "user");
        assert_eq!(set(None).await, Ok(()));
        assert_eq!(of(&db.reader, 1).await.unwrap(), Ids::default());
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
