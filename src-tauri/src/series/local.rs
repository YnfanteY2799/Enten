//! Finding series when the main tracker is *Local*: among the ones that are known, and by the names of the files for new ones.

use sqlx::{Row, SqliteConnection};

use super::matching::{OFFER, similarity};
use super::{
    Form, SeriesCandidate, SeriesCard, SeriesMatch, card_of, point_at, season_key, series_columns,
    title_key,
};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::parse::normalize_title;
use crate::settings::Mode;
use crate::trackers::ids;
use crate::trackers::{PER_PAGE, SeriesRef};

/// As much as Search shows of a name.
const MOST: usize = 50;
/// What a file and a series are called may differ by a letter, and no more: nobody is there who knows other names.
const SAME: f64 = 0.95;
/// From here on Search says that it is that series.
const LINKED: f64 = super::AUTO_LINK;

struct Entry {
    id: i64,
    novel: bool,
    titles: Vec<String>,
}

async fn entries(db: &Db, mode: Mode) -> Result<Vec<Entry>, sqlx::Error> {
    sqlx::query(
        "SELECT id, format, title_user, title_romaji, title_english, title_native, COALESCE(synonyms, '[]') AS synonyms FROM series \
         WHERE mode = ?1 AND id NOT IN (SELECT series_id FROM veiled) \
           AND NOT COALESCE(json_extract(metadata_json, '$.adult'), 0) ORDER BY id",
    )
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?
    .iter()
    .map(|row| {
        let own = ["title_user", "title_romaji", "title_english", "title_native"];
        let mut titles = Vec::new();
        for column in own {
            titles.extend(row.try_get::<Option<String>, _>(column)?);
        }
        let synonyms: String = row.try_get("synonyms")?;
        titles.extend(serde_json::from_str::<Vec<String>>(&synonyms).unwrap_or_default());
        titles.retain(|title| !title.trim().is_empty());
        let format: Option<String> = row.try_get("format")?;
        Ok(Entry {
            id: row.try_get("id")?,
            novel: format.as_deref() == Some("NOVEL"),
            titles,
        })
    })
    .collect()
}

fn bare(key: &str) -> String {
    key.replace(' ', "")
}

/// The series a title means. `make`: a title that is new gets one, for a file that is there.
pub(super) async fn resolve(
    db: &Db,
    form: Form,
    title: &str,
    season: u32,
    make: bool,
) -> Result<Option<i64>, IpcError> {
    let mode = form.mode();
    let key = normalize_title(title);
    let of = entries(db, mode).await?;
    let same = |entry: &Entry, close: bool| {
        entry.novel == (form == Form::Novel)
            && entry
                .titles
                .iter()
                .filter_map(|title| title_key(title, mode))
                .any(|(words, its)| {
                    let fits = bare(&words) == bare(&key);
                    its == season && (fits || close && similarity(&key, &words).0 >= SAME)
                })
    };
    let exact = of.iter().find(|entry| same(entry, false));
    if let Some(entry) = exact.or_else(|| of.iter().find(|entry| same(entry, true))) {
        return Ok(Some(entry.id));
    }
    if !make || key.chars().filter(|one| one.is_alphanumeric()).count() < 2 {
        return Ok(None);
    }
    let title = title.trim();
    let title = if season > 1 {
        format!("{title} Season {season}")
    } else {
        title.to_string()
    };
    let id = db
        .write(Priority::User, move |conn| {
            Box::pin(async move { new(conn, form, &title).await })
        })
        .await?;
    Ok(Some(id))
}

/// A series that only has the name of its files. Its episodes and chapters are theirs too.
async fn new(conn: &mut SqliteConnection, form: Form, title: &str) -> Result<i64, sqlx::Error> {
    let now = now_ms();
    sqlx::query_scalar(
        "INSERT INTO series (mode, format, title_romaji, synonyms, metadata_from, created_at, updated_at) \
         VALUES (?1, ?2, ?3, '[]', 'local', ?4, ?4) RETURNING id",
    )
    .bind(form.mode().as_str())
    .bind((form == Form::Novel).then_some("NOVEL"))
    .bind(title)
    .bind(now)
    .fetch_one(conn)
    .await
}

/// The known series that look like the words of a search, the likest first.
async fn like(db: &Db, mode: Mode, key: &str) -> Result<Vec<SeriesCandidate>, IpcError> {
    let mut found: Vec<(i64, f64)> = entries(db, mode)
        .await?
        .iter()
        .map(|entry| {
            let close = entry.titles.iter();
            let close = close.map(|title| similarity(key, &normalize_title(title)).0);
            (
                entry.id,
                (close.fold(0.0, f64::max) * 100.0).round() / 100.0,
            )
        })
        .filter(|(_, close)| *close >= OFFER)
        .collect();
    found.sort_by(|a, b| b.1.total_cmp(&a.1));
    found.truncate(MOST);
    let ids: Vec<i64> = found.iter().map(|(id, _)| *id).collect();
    let rows = sqlx::query(concat!(
        "SELECT ",
        series_columns!(),
        " FROM series s WHERE s.id IN (SELECT value FROM json_each(?1))",
    ))
    .bind(json_ids(&ids))
    .fetch_all(&db.reader)
    .await?;
    let cards: Vec<SeriesCard> = rows
        .iter()
        .map(|row| card_of(row, db.main()))
        .collect::<Result<_, _>>()?;
    Ok(found
        .into_iter()
        .filter_map(|(id, confidence)| {
            let series = cards
                .iter()
                .find(|card| card.series_id == Some(id))?
                .clone();
            Some(SeriesCandidate { series, confidence })
        })
        .collect())
}

/// [`super::SeriesMatcher::find`] among the series that are known.
pub(super) async fn find(
    db: &Db,
    mode: Mode,
    key: &str,
    picked: Option<SeriesCard>,
) -> Result<Option<SeriesMatch>, IpcError> {
    let mut candidates = like(db, mode, key).await?;
    let named: Vec<SeriesCard> = candidates.iter().map(|one| one.series.clone()).collect();
    candidates.truncate(PER_PAGE);
    let is_picked = picked.is_some();
    let best = match picked {
        Some(series) => SeriesCandidate {
            series,
            confidence: 1.0,
        },
        None => match candidates.first() {
            Some(first) => first.clone(),
            None => return Ok(None),
        },
    };
    Ok(Some(SeriesMatch {
        linked: is_picked || best.confidence >= LINKED,
        series: best.series,
        confidence: best.confidence,
        picked: is_picked,
        candidates,
        named,
    }))
}

/// [`super::SeriesMatcher::pick`] of a series that is known.
pub(super) async fn pick(
    db: &Db,
    mode: Mode,
    key: &str,
    series: &SeriesRef,
) -> Result<SeriesMatch, IpcError> {
    let not_found = || IpcError::new("not_found", "that series is not known");
    let id = ids::find(&db.reader, mode, series)
        .await?
        .ok_or_else(not_found)?;
    let words = key.to_string();
    db.write(Priority::User, move |conn| {
        Box::pin(async move { point_at(conn, mode, &season_key(&words, 1), id).await })
    })
    .await?;
    let picked = super::picked_series(db, mode, key).await?;
    find(db, mode, key, picked).await?.ok_or_else(not_found)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::series::SeriesMatcher;
    use crate::trackers::Main;

    #[tokio::test]
    async fn a_file_makes_a_series_once_and_search_finds_it() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        db.set_main(Main::Local);
        let client = reqwest::Client::new();
        let matcher = SeriesMatcher::default();
        let resolve =
            async |form: Form, name: &str| matcher.resolve(&db, &client, form, name).await.unwrap();

        let first = resolve(Form::Anime, "[Group] Sousou no Frieren - 01 (1080p).mkv").await;
        assert!(first.is_some());
        assert_eq!(
            resolve(Form::Anime, "Sousou.no.Frieren.S01E02.1080p.mkv").await,
            first
        );
        let second = resolve(Form::Anime, "[Group] Sousou no Frieren S2 - 01 (1080p).mkv").await;
        assert_ne!(second, first, "a season is a series of its own");
        assert_eq!(
            resolve(Form::Anime, "Sousou no Frieren S02E02.mkv").await,
            second
        );
        // The novel and the manga of a story have one name.
        let manga = resolve(Form::Manga, "Overlord v01 (Digital).cbz").await;
        let novel = resolve(Form::Novel, "Overlord v01.epub").await;
        assert_ne!(manga, novel);
        // Only asking makes nothing.
        let title = "Never seen";
        assert_eq!(
            matcher
                .resolve_title(&db, None, Form::Anime, title, None)
                .await
                .unwrap(),
            None
        );
        assert!(
            matcher.was_asked(&db, Form::Anime, title, None),
            "there is nobody to wait for"
        );

        let titles: Vec<String> = sqlx::query_scalar(
            "SELECT title_romaji FROM series WHERE metadata_from = 'local' ORDER BY id",
        )
        .fetch_all(&db.reader)
        .await
        .unwrap();
        assert_eq!(
            titles,
            [
                "Sousou no Frieren",
                "Sousou no Frieren Season 2",
                "Overlord",
                "Overlord"
            ]
        );

        let found = matcher
            .find(&db, &client, Mode::Anime, "frieren")
            .await
            .unwrap()
            .unwrap();
        assert_eq!(found.named.len(), 2);
        assert_eq!(
            (found.series.series_id, found.series.series_ref),
            (first, None)
        );
        assert!(
            matcher
                .find(&db, &client, Mode::Anime, "one piece")
                .await
                .unwrap()
                .is_none()
        );
        assert_eq!(matcher.trackers().asked(), Vec::<String>::new());
    }
}
