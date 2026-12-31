//! Asks the sources: each for its newest page, and for the names of a series only when that is not enough.

use std::collections::{HashMap, HashSet};

use tokio::task::JoinSet;

use super::judge::Candidate;
use super::names::{Book, Read};
use crate::db::Db;
use crate::error::IpcError;
use crate::parse::{ParsedRelease, normalize_title, parse};
use crate::settings::Mode;
use crate::sources::{SearchFilters, SearchHit, Searchable, SourceEngine};

/// A release with the name of a followed series.
#[derive(Debug, Clone)]
pub struct Release {
    pub hit: SearchHit,
    pub sources: Vec<String>,
    pub lang: String,
    pub parsed: ParsedRelease,
    pub seen_at: i64,
}

/// The same release at two sources has the same infohash, or else the same name.
pub fn id_of(hit: &SearchHit) -> String {
    match &hit.infohash {
        Some(hash) if !hash.trim().is_empty() => hash.trim().to_ascii_lowercase(),
        _ => format!("name:{}", normalize_title(&hit.title)),
    }
}

/// The releases of the last days, by what they are.
#[derive(Debug, Default)]
pub struct Pool(HashMap<String, Release>);

impl Pool {
    pub fn put(&mut self, hit: SearchHit, lang: &str, mode: Mode, book: &Book, now: i64) {
        let id = id_of(&hit);
        if let Some(known) = self.0.get_mut(&id) {
            if !known.sources.contains(&hit.source_id) {
                known.sources.push(hit.source_id.clone());
            }
            known.hit.trusted |= hit.trusted;
            known.hit.remake |= hit.remake;
            known.hit.seeders = hit.seeders.max(known.hit.seeders);
            known.hit.magnet = known.hit.magnet.take().or(hit.magnet);
            known.hit.torrent_url = known.hit.torrent_url.take().or(hit.torrent_url);
            return;
        }
        let parsed = parse(&hit.title, mode);
        if book.read(&hit.title, &parsed, mode) == Read::Other {
            return;
        }
        self.0.insert(
            id,
            Release {
                sources: vec![hit.source_id.clone()],
                lang: lang.to_string(),
                parsed,
                seen_at: now,
                hit,
            },
        );
    }

    pub fn forget_before(&mut self, at: i64) {
        self.0.retain(|_, one| one.seen_at >= at);
    }

    /// What each of them is by now: the names can have changed since.
    pub fn read(
        &self,
        mode: Mode,
        book: &Book,
    ) -> (Vec<Candidate>, Vec<(i64, Release, &'static str)>) {
        let (mut found, mut missed) = (Vec::new(), Vec::new());
        for one in self.0.values() {
            match book.read(&one.hit.title, &one.parsed, mode) {
                Read::Found(place) => found.push(Candidate {
                    hit: one.hit.clone(),
                    sources: one.sources.clone(),
                    lang: one.lang.clone(),
                    parsed: one.parsed.clone(),
                    found: place,
                    seen_at: one.seen_at,
                }),
                Read::Miss(series, reason) => missed.push((series, one.clone(), reason)),
                Read::Other => {}
            }
        }
        found.sort_by(|a, b| a.hit.title.cmp(&b.hit.title));
        (found, missed)
    }
}

/// What one source is asked besides its newest page.
#[derive(Debug, Clone)]
pub struct Titles {
    pub series_id: i64,
    pub queries: Vec<String>,
    /// Also when the page reaches back to the last look.
    pub always: bool,
}

/// What one source said.
#[derive(Debug, Default)]
pub struct Answer {
    pub source_id: String,
    pub lang: String,
    pub hits: Vec<SearchHit>,
    /// It showed its newest page.
    pub has_page: bool,
    /// It said something, also when that was nothing new.
    pub answered: bool,
    /// The series whose names it was asked for.
    pub searched: HashSet<i64>,
    /// The names on its page, to see the next time that nothing is missing between the two.
    pub page: HashSet<String>,
}

/// When a source was looked at, and what was on its page then.
#[derive(Debug, Clone, Default)]
pub struct Before {
    pub at: Option<i64>,
    pub page: HashSet<String>,
}

/// Whether the page goes back to the last look, so that nothing came and went in between.
fn reaches(page: &[SearchHit], before: &Before) -> bool {
    let Some(at) = before.at else {
        return false;
    };
    page.iter().any(|hit| {
        hit.published_unix.is_some_and(|out| out * 1000 <= at) || before.page.contains(&id_of(hit))
    })
}

async fn ask_one(
    engine: SourceEngine,
    db: Db,
    mode: Mode,
    source: Searchable,
    before: Option<Before>,
    titles: Vec<Titles>,
) -> Answer {
    let mut out = Answer {
        source_id: source.id().to_string(),
        lang: source.lang().to_string(),
        ..Answer::default()
    };
    let filters = SearchFilters::default();
    let mut covered = false;
    if let Some(before) = before {
        match engine
            .latest_of(&db, mode, source.clone(), "", &filters)
            .await
        {
            Ok(page) => {
                covered = reaches(&page, &before);
                out.answered = true;
                out.has_page = !page.is_empty();
                out.page = page.iter().map(id_of).collect();
                out.hits = page;
            }
            Err(e) => {
                tracing::debug!(source = %out.source_id, error = %e.message, "a source has no newest page");
            }
        }
    }
    for one in titles.iter().filter(|one| one.always || !covered) {
        let mut all = true;
        for query in &one.queries {
            match engine
                .latest_of(&db, mode, source.clone(), query, &filters)
                .await
            {
                Ok(hits) => {
                    out.answered = true;
                    out.hits.extend(hits);
                }
                Err(e) => {
                    all = false;
                    tracing::debug!(source = %out.source_id, error = %e.message, "a source did not answer a rule");
                    // It says nothing to anybody: the others do not have to wait for it.
                    if !out.answered {
                        return out;
                    }
                }
            }
        }
        if all {
            out.searched.insert(one.series_id);
        }
    }
    out
}

/// Asks these sources at the same time, each at its own pace. `before` is `None` to ask only for names.
pub async fn ask(
    engine: &SourceEngine,
    db: &Db,
    mode: Mode,
    sources: Vec<(Searchable, Option<Before>, Vec<Titles>)>,
) -> Result<Vec<Answer>, IpcError> {
    let mut running = JoinSet::new();
    for (source, before, titles) in sources {
        running.spawn(ask_one(
            engine.clone(),
            db.clone(),
            mode,
            source,
            before,
            titles,
        ));
    }
    let mut out = Vec::new();
    while let Some(done) = running.join_next().await {
        match done {
            Ok(answer) => out.push(answer),
            Err(e) => tracing::warn!(error = %e, "asking a source for the rules failed"),
        }
    }
    out.sort_by(|a, b| a.source_id.cmp(&b.source_id));
    Ok(out)
}
