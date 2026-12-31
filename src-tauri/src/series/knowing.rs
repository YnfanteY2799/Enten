//! Which entry of the main tracker a series is, when it was known by another one before (`trackers-rules.md` §4). The first that
//! answers counts: an ID it has, what the tracker says itself, the ID map, then the same title, kind and year. Otherwise nobody
//! guesses, and the page offers *Pick it*.

use serde::{Deserialize, Serialize};

use super::matching::{AUTO_LINK, similarity};
use super::{SeriesMatcher, title_key};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::parse::normalize_title;
use crate::settings::Mode;
use crate::trackers::ids::{self, Origin, anilist_id_sql};
use crate::trackers::media::Media;
use crate::trackers::{Provider, SeriesRef, map};

/// It is not looked for again before that: the tracker may have it one day.
const AGAIN_MS: i64 = 24 * 60 * 60 * 1000;

/// `$.unknown` in `series.metadata_json`: the main tracker does not have the series, or nobody can say which one it is.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Unknown {
    pub by: Provider,
    pub at: i64,
    /// The user said that it is none of its entries. Then it is never looked for.
    #[serde(default)]
    pub user: bool,
}

impl Unknown {
    pub fn holds(&self, provider: Provider, now: i64) -> bool {
        self.by == provider && (self.user || now - self.at < AGAIN_MS)
    }
}

/// What a series is, to find it by its title.
struct Known {
    romaji: Option<String>,
    english: Option<String>,
    format: Option<String>,
    year: Option<i64>,
}

fn year_of(media: &Media) -> Option<i64> {
    let started = media.start_date.and_then(|date| date.year).map(i64::from);
    media.season_year.or(started)
}

impl Known {
    /// The one entry with this title, of this kind and this year. `None` when two of them fit as well.
    fn among(&self, title: &str, found: &[Media]) -> Option<i64> {
        let (Some(format), Some(year)) = (&self.format, self.year) else {
            return None;
        };
        let title = normalize_title(title);
        // Without what a search gives its first answer on top: here the order says nothing.
        let sure = |one: &Media| {
            let titles = one.titles();
            // "Trigun" is all of its words in "Trigun Stampede", and still another title.
            let all = titles.map(|other| {
                let (score, covered) = similarity(&title, &normalize_title(other));
                score.min(covered)
            });
            all.fold(0.0, f64::max)
        };
        let mut same: Vec<(f64, i64)> = found
            .iter()
            .filter(|one| one.format.as_ref() == Some(format) && year_of(one) == Some(year))
            .map(|one| (sure(one), one.id))
            .filter(|(sure, _)| *sure >= AUTO_LINK)
            .collect();
        same.sort_by(|a, b| b.0.total_cmp(&a.0));
        let (best, id) = *same.first()?;
        let alone = same.get(1).is_none_or(|(next, _)| *next < best);
        alone.then_some(id)
    }
}

impl SeriesMatcher {
    /// What the main tracker calls a series. It is found out, and kept, when that is not known yet.
    pub(super) async fn recognise(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        series_id: i64,
        provider: Provider,
    ) -> Result<Option<i64>, IpcError> {
        let known = ids::of(&db.reader, series_id).await?;
        if let Some(own) = known.at(provider) {
            return Ok(own.id.parse().ok());
        }
        let tracker = self.main(db);
        for other in known.all() {
            if let Some(id) = tracker.id_for(client, mode, other).await? {
                return keep(db, mode, series_id, provider, id, Origin::Provider).await;
            }
        }
        for other in known.all() {
            if let Some(id) = map::lead(&db.reader, mode, other, provider).await? {
                return keep(db, mode, series_id, provider, id, Origin::Map).await;
            }
        }
        type Row = (
            Option<String>,
            Option<String>,
            Option<String>,
            Option<i64>,
            Option<i64>,
        );
        let row: Option<Row> = sqlx::query_as(
            concat!(
                "SELECT title_romaji, title_english, format, season_year, \
                   (SELECT json_extract(n.media, '$.startDate.year') FROM relation_nodes n WHERE n.anilist_id = ",
                anilist_id_sql!("s"),
                ") FROM series s WHERE s.id = ?1",
            ),
        )
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await?;
        let Some((romaji, english, format, year, started)) = row else {
            return Ok(None);
        };
        let this = Known {
            romaji,
            english,
            format,
            // AniList has no season for a manga.
            year: year.or(started),
        };
        for title in [&this.romaji, &this.english].into_iter().flatten() {
            let key = normalize_title(title);
            if key.is_empty() {
                continue;
            }
            let found = tracker.named(client, mode, &key, title).await?;
            if let Some(id) = this.among(title, &found) {
                return keep(db, mode, series_id, provider, id, Origin::Title).await;
            }
        }
        Ok(None)
    }

    /// Keeps that the main tracker does not have a series.
    pub(super) async fn is_unknown(
        &self,
        db: &Db,
        series_id: i64,
        provider: Provider,
    ) -> Result<(), IpcError> {
        let unknown = Unknown {
            by: provider,
            at: now_ms(),
            user: false,
        };
        db.write(Priority::Background, move |conn| {
            Box::pin(async move { mark(conn, series_id, Some(&unknown)).await })
        })
        .await?;
        Ok(())
    }
}

/// The local series that a new entry is, when no ID says so: one that no entry of that tracker is, with the same title, kind and
/// year. One that was made from the names of files has neither kind nor year. Its title says the season, and has to be the same.
pub(super) async fn same_here(
    conn: &mut sqlx::SqliteConnection,
    mode: Mode,
    media: &Media,
) -> Result<Option<i64>, sqlx::Error> {
    type Row = (
        i64,
        Option<String>,
        Option<String>,
        Option<String>,
        Option<i64>,
        bool,
    );
    let there: Vec<Row> = sqlx::query_as(
        "SELECT s.id, s.title_romaji, s.title_english, s.format, s.season_year, s.metadata_from = 'local' \
         FROM series s WHERE s.mode = ?1 AND s.metadata_from IS NOT NULL AND s.id NOT IN (SELECT series_id FROM veiled) \
           AND NOT EXISTS (SELECT 1 FROM series_external_ids e WHERE e.series_id = s.id AND e.provider = ?2) ORDER BY s.id",
    )
    .bind(mode.as_str())
    .bind(media.provider.as_str())
    .fetch_all(conn)
    .await?;
    let novel = |format: Option<&str>| format == Some("NOVEL");
    let mut same = there
        .into_iter()
        .filter(|(_, romaji, english, format, year, local)| {
            if *local && novel(format.as_deref()) != novel(media.format.as_deref()) {
                return false;
            }
            let mut titles = [romaji, english].into_iter().flatten();
            if *local {
                return titles.any(|title| {
                    let key = title_key(title, mode);
                    key.is_some() && media.titles().any(|other| title_key(other, mode) == key)
                });
            }
            let this = Known {
                romaji: None,
                english: None,
                format: format.clone(),
                year: *year,
            };
            titles.any(|title| this.among(title, std::slice::from_ref(media)).is_some())
        });
    let first = same.next();
    // Two that fit as well: nobody can say which one.
    Ok(first.filter(|_| same.next().is_none()).map(|(id, ..)| id))
}

/// Writes `$.unknown`, or takes it away.
pub(crate) async fn mark(
    conn: &mut sqlx::SqliteConnection,
    series_id: i64,
    unknown: Option<&Unknown>,
) -> Result<(), sqlx::Error> {
    let unknown = serde_json::to_string(&unknown).unwrap_or_else(|_| "null".into());
    sqlx::query(
        "UPDATE series SET metadata_json = json_patch(COALESCE(metadata_json, '{}'), json_object('unknown', json(?2))) WHERE id = ?1",
    )
    .bind(series_id)
    .bind(unknown)
    .execute(conn)
    .await?;
    Ok(())
}

/// `None` when another series is that entry already: then this one is not.
async fn keep(
    db: &Db,
    mode: Mode,
    series_id: i64,
    provider: Provider,
    id: i64,
    origin: Origin,
) -> Result<Option<i64>, IpcError> {
    let own = SeriesRef::new(provider, id);
    let kept = db
        .write(Priority::User, move |conn| {
            Box::pin(async move { ids::give(conn, series_id, mode, &own, origin).await })
        })
        .await?;
    Ok(kept.then_some(id))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::trackers::media::MediaTitle;

    #[test]
    fn a_title_needs_its_kind_and_its_year_too() {
        let entry = |id, title: &str, format: &str, year| Media {
            id,
            title: MediaTitle {
                romaji: Some(title.into()),
                ..MediaTitle::default()
            },
            format: Some(format.into()),
            season_year: Some(year),
            ..Media::default()
        };
        let this = |year| Known {
            romaji: Some("Trigun".into()),
            english: None,
            format: Some("TV".into()),
            year,
        };
        let found = [
            entry(1, "Trigun", "MOVIE", 1998),
            entry(2, "Trigun", "TV", 1998),
            entry(3, "Trigun Stampede", "TV", 2023),
        ];
        assert_eq!(this(Some(1998)).among("Trigun", &found), Some(2));
        assert_eq!(
            this(Some(2023)).among("Trigun", &found),
            None,
            "not that one"
        );
        assert_eq!(
            this(None).among("Trigun", &found),
            None,
            "nobody knows the year"
        );
        let twice = [
            entry(2, "Trigun", "TV", 1998),
            entry(4, "Trigun", "TV", 1998),
        ];
        // Nobody can say which of the two.
        assert_eq!(this(Some(1998)).among("Trigun", &twice), None);
    }
}
