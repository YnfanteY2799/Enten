//! What the Series page shows that a search does not ask for: the synopsis, the score, the related series, and the title
//! and date of each episode. Kept in `series.metadata_json` under `detail`, and asked for again after a day.

use std::collections::HashMap;
use std::sync::{Arc, LazyLock};
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use regex::Regex;
use serde::{Deserialize, Serialize};
use sqlx::SqliteConnection;

use super::{SeriesMatcher, knowing, relations, upsert_series};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::settings::Mode;
use crate::trackers::media::{Edges, Media, MediaDetail, MediaRecommendation, MediaStaff, Nodes};
use crate::trackers::{Provider, SeriesRef};

/// AniList's data is a day old at most.
const FRESH_MS: i64 = 24 * 60 * 60 * 1000;
/// After AniList did not answer, it is left alone for this long.
const RETRY: Duration = Duration::from_secs(60);
/// Series to try next that are kept. The page shows fewer: some may be finished, or hidden.
const RECOMMENDED: usize = 18;

/// Whether what the page shows of AniList is new.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Freshness {
    Fresh,
    /// It was asked, and `enten:library-changed` follows.
    Asking,
    /// It did not answer. What is shown is what it said before.
    Failed,
    /// It does not have the series, or nobody can say which one it is. The page offers *Pick it*.
    Unknown,
}

/// `$.detail` in `series.metadata_json`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Detail {
    /// When the tracker said this.
    pub at: i64,
    /// Which one it was.
    pub from: Provider,
    pub synopsis: Option<String>,
    pub score: Option<i64>,
    pub author: Option<String>,
    pub related: Vec<Related>,
    /// `None`: it was asked before Enten knew this question.
    pub recommended: Option<Vec<Recommended>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Related {
    /// AniList's own word: `SEQUEL`, `ADAPTATION` …
    pub relation: String,
    pub mode: Mode,
    pub media: Media,
}

/// What people who liked the series say to try next. Always of its own mode.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Recommended {
    pub votes: i64,
    pub media: Media,
}

/// What was recommended beside another series: AniList said it once, and is not asked now.
pub(super) async fn recommended_once(
    db: &Db,
    mode: Mode,
    series: &SeriesRef,
) -> Result<Option<Media>, IpcError> {
    let Some(id) = series.anilist_id() else {
        return Ok(None);
    };
    let media: Option<String> = sqlx::query_scalar(
        "SELECT json_extract(one.value, '$.media') FROM series s, json_each(s.metadata_json, '$.detail.recommended') one \
         WHERE s.mode = ?1 AND json_extract(one.value, '$.media.id') = ?2 \
         UNION ALL \
         SELECT json_extract(one.value, '$.media') FROM series s, json_each(s.metadata_json, '$.tips.recommended') one \
         WHERE s.mode = ?1 AND json_extract(one.value, '$.media.id') = ?2 LIMIT 1",
    )
    .bind(mode.as_str())
    .bind(id)
    .fetch_optional(&db.reader)
    .await?;
    Ok(media.and_then(|media| serde_json::from_str(&media).ok()))
}

/// The series AniList is being asked about, and the ones it did not answer for.
#[derive(Clone, Default)]
pub struct Asked(Arc<Mutex<HashMap<i64, Option<Instant>>>>);

impl Asked {
    /// True when the caller is to ask now. `None` in the map is a question on its way.
    pub(super) fn begin(&self, series_id: i64) -> Result<(), Freshness> {
        let mut asked = self.0.lock();
        match asked.get(&series_id) {
            Some(None) => Err(Freshness::Asking),
            Some(Some(failed)) if failed.elapsed() < RETRY => Err(Freshness::Failed),
            _ => {
                asked.insert(series_id, None);
                Ok(())
            }
        }
    }

    /// Ends what [`Self::begin`] began, when it is dropped.
    pub(super) fn question(&self, series_id: i64) -> Question {
        Question {
            asked: self.clone(),
            series_id,
            answered: false,
        }
    }

    fn end(&self, series_id: i64, answered: bool) {
        let mut asked = self.0.lock();
        if answered {
            asked.remove(&series_id);
        } else {
            asked.insert(series_id, Some(Instant::now()));
        }
    }
}

/// Ends a question when it is dropped too, so that a panic or a stop never leaves a series *asking* for ever.
pub(super) struct Question {
    asked: Asked,
    series_id: i64,
    pub(super) answered: bool,
}

impl Drop for Question {
    fn drop(&mut self) {
        self.asked.end(self.series_id, self.answered);
    }
}

impl Detail {
    /// Of another tracker, old, without something the page asks for now, or an episode has aired since it was said.
    fn is_stale(&self, main: Provider, next_airing_at: Option<i64>, now: i64) -> bool {
        self.from != main
            || now - self.at > FRESH_MS
            || main == Provider::Anilist && self.recommended.is_none()
            || next_airing_at.is_some_and(|at| self.at < at && at <= now)
    }
}

impl SeriesMatcher {
    /// Says how new `detail` is. When it is old, `ask` is called: it has to run [`Self::refresh`].
    pub fn freshness(
        &self,
        series_id: i64,
        detail: Option<&Detail>,
        next_airing_at: Option<i64>,
        main: Provider,
        ask: impl FnOnce(),
    ) -> Freshness {
        if detail.is_some_and(|detail| !detail.is_stale(main, next_airing_at, now_ms())) {
            return Freshness::Fresh;
        }
        match self.asked.begin(series_id) {
            Ok(()) => {
                ask();
                Freshness::Asking
            }
            Err(state) => state,
        }
    }

    /// Asks the main tracker about a series and keeps the answer. Call it from `freshness` only.
    pub async fn refresh(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        series_id: i64,
    ) -> Result<(), IpcError> {
        let mut question = self.asked.question(series_id);
        let Some(provider) = db.main().provider() else {
            question.answered = true;
            return Ok(());
        };
        let there = self
            .recognise(db, client, mode, series_id, provider)
            .await?;
        let found = match there {
            Some(there) => self.main(db).detail(client, mode, there).await?,
            None => None,
        };
        match found {
            // The user may have changed the main tracker while this one was asked.
            Some(found) if db.main().provider() == Some(provider) => {
                keep(db, mode, found).await?;
            }
            Some(_) => {}
            None => self.is_unknown(db, series_id, provider).await?,
        }
        question.answered = true;
        Ok(())
    }
}

/// Stores an answer: the series itself, `$.detail`, and what is known of each episode.
pub(crate) async fn keep(db: &Db, mode: Mode, found: MediaDetail) -> Result<i64, IpcError> {
    let id = db
        .write(Priority::User, move |conn| {
            Box::pin(async move { write(conn, mode, &found).await })
        })
        .await?;
    Ok(id)
}

async fn write(
    conn: &mut SqliteConnection,
    mode: Mode,
    found: &MediaDetail,
) -> Result<i64, sqlx::Error> {
    let id = upsert_series(conn, mode, &found.media).await?;
    let mut detail = read(found, mode);
    if found.relations.is_none() && found.media.provider != Provider::Anilist {
        // Only AniList says what belongs together. What it said stays.
        let before: Option<String> = sqlx::query_scalar(
            "SELECT json_extract(metadata_json, '$.detail') FROM series WHERE id = ?1",
        )
        .bind(id)
        .fetch_one(&mut *conn)
        .await?;
        let before: Option<Detail> = before.and_then(|raw| serde_json::from_str(&raw).ok());
        if let Some(before) = before {
            detail.related = before.related;
            detail.recommended = before.recommended.or(detail.recommended);
        }
    }
    knowing::mark(conn, id, None).await?;
    let detail = serde_json::to_string(&detail).unwrap_or_else(|_| "{}".into());
    // Set and not merged: `json_patch` would keep a synopsis that AniList took away.
    sqlx::query(
        "UPDATE series SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.detail', json(?2)) WHERE id = ?1",
    )
    .bind(id)
    .bind(detail)
    .execute(&mut *conn)
    .await?;
    if let Some(all) = &found.relations {
        relations::keep(conn, mode, &found.media, Some(all), now_ms()).await?;
    }
    if mode == Mode::Manga {
        return Ok(id);
    }
    for airing in found
        .airing_schedule
        .iter()
        .flat_map(|all| all.nodes.iter().flatten().flatten())
    {
        sqlx::query("UPDATE units SET aired_at = ?3 WHERE series_id = ?1 AND kind = 'episode' AND number = ?2")
            .bind(id)
            .bind(airing.episode.map(|episode| episode as f64))
            .bind(airing.airing_at * 1000)
            .execute(&mut *conn)
            .await?;
    }
    if let Some(minutes) = found.duration.filter(|&minutes| minutes > 0) {
        // A file that was read knows better.
        sqlx::query(
            "UPDATE units SET duration_s = ?2 WHERE series_id = ?1 AND kind = 'episode' AND duration_s IS NULL",
        )
        .bind(id)
        .bind(minutes * 60)
        .execute(&mut *conn)
        .await?;
    }
    let listed = found
        .streaming_episodes
        .iter()
        .flatten()
        .filter_map(|one| one.title.as_deref());
    for (number, title) in episode_titles(listed, found.media.episodes) {
        sqlx::query(
            "UPDATE units SET title = ?3 WHERE series_id = ?1 AND kind = 'episode' AND number = ?2",
        )
        .bind(id)
        .bind(number)
        .bind(title)
        .execute(&mut *conn)
        .await?;
    }
    Ok(id)
}

fn read(found: &MediaDetail, mode: Mode) -> Detail {
    let related = found
        .relations
        .iter()
        .flat_map(|all| all.edges.iter().flatten().flatten())
        .filter_map(|edge| {
            let node = edge.node.as_ref()?;
            Some(Related {
                relation: edge.relation_type.clone()?,
                mode: match node.kind.as_deref()? {
                    "ANIME" => Mode::Anime,
                    "MANGA" => Mode::Manga,
                    _ => return None,
                },
                media: node.media.clone(),
            })
        })
        .collect();
    Detail {
        at: now_ms(),
        from: found.media.provider,
        synopsis: found
            .description
            .as_deref()
            .map(plain)
            .filter(|text| !text.is_empty()),
        score: found.average_score,
        author: author_of(found.staff.as_ref()),
        related,
        recommended: Some(recommended(found.recommendations.as_ref(), mode)),
    }
}

/// The best liked first. AniList has an entry for each season, and people vote for all of them: of one franchise only the
/// earliest is kept, in the place of the best liked one.
pub(super) fn recommended(
    all: Option<&Nodes<MediaRecommendation>>,
    mode: Mode,
) -> Vec<Recommended> {
    let kind = if mode == Mode::Manga {
        "MANGA"
    } else {
        "ANIME"
    };
    let mut kept: Vec<(String, Recommended)> = Vec::new();
    for one in all
        .iter()
        .flat_map(|all| all.nodes.iter().flatten().flatten())
    {
        let votes = one.rating.unwrap_or(0);
        let Some(next) = one
            .media_recommendation
            .as_ref()
            .filter(|next| votes > 0 && next.kind.as_deref() == Some(kind))
        else {
            continue;
        };
        let media = &next.media;
        let name = media.title.romaji.as_ref().or(media.title.english.as_ref());
        let franchise = franchise(name.map(String::as_str).unwrap_or_default());
        let year = |media: &Media| (media.season_year.unwrap_or(i64::MAX), media.id);
        if let Some((_, first)) = kept.iter_mut().find(|(named, _)| *named == franchise) {
            if year(media) < year(&first.media) {
                first.media = media.clone();
            }
        } else {
            let media = media.clone();
            kept.push((franchise, Recommended { votes, media }));
        }
    }
    kept.truncate(RECOMMENDED);
    kept.into_iter()
        .map(|(_, mut one)| {
            // Only for matching file names.
            one.media.synonyms.clear();
            one
        })
        .collect()
}

/// "Mushoku Tensei II: Isekai Ittara Honki Dasu" as "mushoku tensei": the name without its subtitle and its season.
fn franchise(title: &str) -> String {
    static SEASON: LazyLock<Option<Regex>> = LazyLock::new(|| {
        Regex::new(r"(?i)\s+(?:(?:the\s+)?(?:\d+(?:st|nd|rd|th)|final)\s+season|(?:season|part|cour)\s+\d+|II|III|IV|V|VI|\d)$").ok()
    });
    let mut name = title.split(": ").next().unwrap_or(title).trim();
    while let Some(found) = SEASON.as_ref().and_then(|season| season.find(name)) {
        name = name[..found.start()].trim_end();
    }
    name.to_lowercase()
}

/// "Story & Art", "Story", "Original Creator": whoever the story is by.
pub(super) fn author_of(staff: Option<&Edges<MediaStaff>>) -> Option<String> {
    let named = || {
        staff
            .iter()
            .flat_map(|all| all.edges.iter().flatten().flatten())
            .filter_map(|edge| {
                Some((
                    edge.role.as_deref()?.to_lowercase(),
                    edge.node.as_ref()?.name.as_ref()?.full.clone()?,
                ))
            })
    };
    named()
        .find(|(role, _)| role.starts_with("story"))
        .or_else(|| named().find(|(role, _)| role.starts_with("original")))
        .map(|(_, name)| name)
}

/// "Episode 12 - A Real Hero" as (12, "A Real Hero"). A later season that counts on from the first (29 to 38 of a
/// season with ten) is counted from 1.
fn episode_titles<'a>(
    listed: impl Iterator<Item = &'a str>,
    total: Option<i64>,
) -> Vec<(f64, String)> {
    static NAMED: LazyLock<Option<Regex>> = LazyLock::new(|| {
        Regex::new(r"(?i)^\s*(?:episode|ep\.?)\s*(\d{1,4}(?:\.\d)?)\s*[-–—:]\s*(\S.*)$").ok()
    });
    let Some(named) = NAMED.as_ref() else {
        return Vec::new();
    };
    let mut titles: Vec<(f64, String)> = listed
        .filter_map(|text| {
            let found = named.captures(text)?;
            Some((found[1].parse().ok()?, plain(&found[2])))
        })
        .collect();
    let first = titles
        .iter()
        .map(|(number, _)| *number)
        .fold(f64::INFINITY, f64::min);
    if let Some(total) = total
        && first.is_finite()
        && first > total as f64
    {
        for (number, _) in &mut titles {
            *number -= first - 1.0;
        }
    }
    titles
}

/// AniList's text without its HTML.
pub(super) fn plain(text: &str) -> String {
    static BREAK: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"(?i)\s*<br\s*/?>\s*").ok());
    static TAG: LazyLock<Option<Regex>> = LazyLock::new(|| Regex::new(r"(?i)</?[a-z][^<>]*>").ok());
    static LINES: LazyLock<Option<Regex>> = LazyLock::new(|| Regex::new(r"\n{3,}").ok());
    let swap = |rule: &Option<Regex>, text: &str, with: &str| match rule {
        Some(rule) => rule.replace_all(text, with).into_owned(),
        None => text.to_string(),
    };
    let text = swap(&BREAK, text, "\n");
    let text = swap(&TAG, &text, "");
    // `&amp;` last, or "&amp;lt;" would become a tag.
    let text = [
        ("&quot;", "\""),
        ("&#039;", "'"),
        ("&#39;", "'"),
        ("&apos;", "'"),
        ("&nbsp;", " "),
        ("&mdash;", "—"),
        ("&ndash;", "–"),
        ("&hellip;", "…"),
        ("&rsquo;", "’"),
        ("&lt;", "<"),
        ("&gt;", ">"),
        ("&amp;", "&"),
    ]
    .into_iter()
    .fold(text, |text, (code, sign)| text.replace(code, sign));
    swap(&LINES, text.trim(), "\n\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::trackers::media::{
        MediaAiring, MediaPerson, MediaPersonName, MediaRelated, MediaRelation, MediaStreaming,
        MediaTitle,
    };

    fn frieren() -> MediaDetail {
        let title = |romaji: &str| MediaTitle {
            romaji: Some(romaji.into()),
            ..MediaTitle::default()
        };
        let staff = |role: &str, name: &str| {
            Some(MediaStaff {
                role: Some(role.into()),
                node: Some(MediaPerson {
                    name: Some(MediaPersonName {
                        full: Some(name.into()),
                    }),
                }),
            })
        };
        MediaDetail {
            media: Media {
                id: 9,
                title: title("Frieren"),
                episodes: Some(3),
                ..Media::default()
            },
            description: Some("<i>An elf</i> &amp; time.<br><br>\n(Source)".into()),
            average_score: Some(90),
            duration: Some(24),
            streaming_episodes: Some(vec![MediaStreaming {
                title: Some("Episode 2 - Magic...".into()),
            }]),
            airing_schedule: Some(Nodes {
                nodes: Some(vec![Some(MediaAiring {
                    airing_at: 5,
                    episode: Some(3),
                    about: false,
                })]),
            }),
            staff: Some(Edges {
                edges: Some(vec![
                    staff("Director", "Someone Else"),
                    staff("Original Story", "The Author"),
                ]),
            }),
            relations: Some(Edges {
                edges: Some(vec![Some(MediaRelation {
                    relation_type: Some("SOURCE".into()),
                    node: Some(MediaRelated {
                        kind: Some("MANGA".into()),
                        media: Media {
                            id: 10,
                            title: title("The manga"),
                            ..Media::default()
                        },
                    }),
                })]),
            }),
            recommendations: None,
        }
    }

    #[test]
    fn what_to_try_next_has_one_of_each_franchise_and_only_its_own_mode() {
        let node = |votes: i64, kind: &str, id: i64, romaji: &str, year: i64| {
            serde_json::json!({ "rating": votes, "mediaRecommendation":
                { "type": kind, "id": id, "seasonYear": year, "title": { "romaji": romaji }, "synonyms": ["x"] } })
        };
        let answer = serde_json::json!({ "nodes": [
            node(9, "ANIME", 1, "Violet Evergarden", 2018),
            node(8, "ANIME", 3, "Mushoku Tensei II: Isekai Ittara Honki Dasu", 2023),
            node(7, "ANIME", 2, "Mushoku Tensei: Isekai Ittara Honki Dasu", 2021),
            node(6, "MANGA", 4, "A manga", 2000),
            { "rating": 5, "mediaRecommendation": null },
            node(4, "ANIME", 5, "Shingeki no Kyojin 3rd Season Part 2", 2019),
            node(3, "ANIME", 6, "Shingeki no Kyojin", 2013),
            node(2, "ANIME", 7, "86", 2021),
            node(-1, "ANIME", 8, "Nobody likes it", 2021),
        ] });
        let answer: Nodes<MediaRecommendation> = serde_json::from_value(answer).unwrap();
        let found = recommended(Some(&answer), Mode::Anime);
        let ids: Vec<_> = found.iter().map(|one| (one.media.id, one.votes)).collect();
        assert_eq!(ids, [(1, 9), (2, 8), (6, 4), (7, 2)]);
        assert!(found[0].media.synonyms.is_empty());
        assert!(recommended(None, Mode::Anime).is_empty());
        assert_eq!(
            franchise("Re:Zero kara Hajimeru II"),
            "re:zero kara hajimeru"
        );
    }

    #[tokio::test]
    async fn an_answer_is_kept_and_a_later_search_does_not_erase_it() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
        let id = keep(&db, Mode::Anime, frieren()).await.unwrap();
        db.write(Priority::User, move |conn| {
            Box::pin(async move { upsert_series(conn, Mode::Anime, &frieren().media).await })
        })
        .await
        .unwrap();
        let raw: String = sqlx::query_scalar(
            "SELECT json_extract(metadata_json, '$.detail') FROM series WHERE id = ?1",
        )
        .bind(id)
        .fetch_one(&db.reader)
        .await
        .unwrap();
        let detail: Detail = serde_json::from_str(&raw).unwrap();
        assert_eq!(
            detail.synopsis.as_deref(),
            Some("An elf & time.\n\n(Source)")
        );
        assert_eq!(
            (detail.score, detail.author.as_deref()),
            (Some(90), Some("The Author"))
        );
        assert_eq!(
            (detail.related[0].mode, detail.related[0].media.id),
            (Mode::Manga, 10)
        );
        type Row = (f64, Option<String>, Option<i64>, Option<i64>);
        let units: Vec<Row> = sqlx::query_as(
            "SELECT number, title, aired_at, duration_s FROM units WHERE series_id = ?1 ORDER BY number",
        )
        .bind(id)
        .fetch_all(&db.reader)
        .await
        .unwrap();
        assert_eq!(
            units,
            [
                (1.0, None, None, Some(1440)),
                (2.0, Some("Magic...".into()), None, Some(1440)),
                (3.0, None, Some(5000), Some(1440)),
            ]
        );
    }

    #[test]
    fn a_season_that_counts_on_starts_at_one() {
        let titles = |list: &[&str], total| episode_titles(list.iter().copied(), total);
        assert_eq!(
            titles(&["Episode 30 - B", "Episode 29 - A", "Trailer"], Some(10)),
            [(2.0, "B".to_string()), (1.0, "A".to_string())]
        );
        assert_eq!(
            titles(&["Episode 4 - D"], Some(10)),
            [(4.0, "D".to_string())]
        );
        assert_eq!(titles(&["Episode 4 - D"], None)[0].0, 4.0);
    }

    #[test]
    fn a_series_is_asked_about_once_and_rests_after_a_failure() {
        let matcher = SeriesMatcher::default();
        let mut times = 0;
        let mut look = |detail: Option<&Detail>, airs| {
            let state = matcher.freshness(1, detail, airs, Provider::Anilist, || times += 1);
            (state, times)
        };
        let now = now_ms();
        let new = Detail {
            at: now - 1000,
            recommended: Some(Vec::new()),
            ..Detail::default()
        };
        assert_eq!(look(Some(&new), Some(now + 5000)), (Freshness::Fresh, 0));
        assert_eq!(look(None, None), (Freshness::Asking, 1));
        assert_eq!(look(None, None), (Freshness::Asking, 1));
        matcher.asked.end(1, false);
        assert_eq!(look(None, None), (Freshness::Failed, 1));
        matcher.asked.end(1, true);
        // An episode aired since AniList was asked.
        let mut again = 0;
        let state = matcher.freshness(1, Some(&new), Some(now - 500), Provider::Anilist, || {
            again += 1
        });
        assert_eq!((state, again), (Freshness::Asking, 1));
        // From before there was anything to try next.
        let old = Detail {
            recommended: None,
            ..new
        };
        assert!(old.is_stale(Provider::Anilist, None, now));
        // Another main tracker asks for its own, and has nothing to try next.
        assert!(old.is_stale(Provider::Kitsu, None, now));
        let of_kitsu = Detail {
            from: Provider::Kitsu,
            ..old
        };
        assert!(!of_kitsu.is_stale(Provider::Kitsu, None, now));
    }
}
