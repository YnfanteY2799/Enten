//! The seasons, films and side stories that make one story (D-88 16, `library.md` §6.13), from AniList's relations.
//!
//! AniList only names the parts next to an entry, so they are asked step by step, many entries in one request, and kept
//! for a week. What the user says about them (`franchise_prefs`) is apart, and stays when AniList is asked again.

use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};

use sqlx::SqliteConnection;

use super::SeriesMatcher;
use super::facts::PER_REQUEST;
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::settings::Mode;
use crate::trackers::SeriesRef;
use crate::trackers::anilist::AniStory;
use crate::trackers::ids::anilist_id_sql;
use crate::trackers::media::{Edges, Media, MediaRelation};

const FRESH_MS: i64 = 7 * 24 * 60 * 60 * 1000;
/// How far from a series AniList is asked. Each step is one more round of requests.
const STEPS: usize = 3;
/// No story is this long. It only keeps a mistake on AniList from joining everything.
const MOST_PARTS: usize = 200;

/// How two entries belong together.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Tie {
    /// Parts of one story.
    Story,
    /// A spin-off, or another version of the same story.
    Apart,
    /// One says the other is its main story, which spin-offs say too. The other one has not been asked.
    Unsure,
}

#[derive(Debug, Clone, Default)]
struct Node {
    asked_at: Option<i64>,
    /// Sorts by date: the year, the month and the day. A part of a date that is not known comes after the known ones.
    starts: Option<(i64, u32, u32)>,
}

/// One entry of a story, seen from where the reading began.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Part {
    pub anilist_id: i64,
    /// AniList's word for it, next to the part that led to it. Empty for the first.
    pub relation: String,
    pub tie: Tie,
}

/// What the user said about an entry.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(crate) struct Pref {
    pub position: Option<i64>,
    pub apart: bool,
}

/// Everything known about how the entries of a mode belong together.
#[derive(Debug, Default)]
pub(crate) struct Graph {
    mode: Option<Mode>,
    nodes: HashMap<i64, Node>,
    /// What an entry says of the ones next to it.
    edges: HashMap<i64, BTreeMap<i64, Vec<String>>>,
    /// Who names an entry.
    named_by: HashMap<i64, HashSet<i64>>,
    prefs: HashMap<i64, Pref>,
}

/// The words this keeps. The others (`ADAPTATION`, `CHARACTER`, `OTHER` …) say nothing about a story.
fn is_kept(relation: &str) -> bool {
    is_story(relation, None) || matches!(relation, "PARENT" | "SPIN_OFF" | "ALTERNATIVE")
}

fn is_story(relation: &str, mode: Option<Mode>) -> bool {
    match relation {
        "PREQUEL" | "SEQUEL" | "SIDE_STORY" | "SUMMARY" => true,
        // Of an anime it is a recap. Of a manga it is a book of short stories that have nothing to do with each other.
        "COMPILATION" | "CONTAINS" => mode != Some(Mode::Manga),
        _ => false,
    }
}

/// The word the other one would use.
fn turned(relation: &str) -> &str {
    match relation {
        "PREQUEL" => "SEQUEL",
        "SEQUEL" => "PREQUEL",
        "PARENT" => "SIDE_STORY",
        "COMPILATION" => "CONTAINS",
        "CONTAINS" => "COMPILATION",
        "SIDE_STORY" | "SUMMARY" | "SPIN_OFF" => "PARENT",
        other => other,
    }
}

impl Graph {
    pub async fn load(db: &Db, mode: Mode) -> Result<Self, IpcError> {
        type NodeRow = (i64, Option<i64>, Option<i64>, Option<i64>, Option<i64>);
        let mut tx = db.reader.begin().await?;
        let nodes: Vec<NodeRow> = sqlx::query_as(
            "SELECT anilist_id, asked_at, COALESCE(json_extract(media, '$.startDate.year'), json_extract(media, '$.seasonYear')), \
                    json_extract(media, '$.startDate.month'), json_extract(media, '$.startDate.day') \
             FROM relation_nodes WHERE mode = ?1",
        )
        .bind(mode.as_str())
        .fetch_all(&mut *tx)
        .await?;
        let edges: Vec<(i64, i64, String)> = sqlx::query_as(
            "SELECT e.from_anilist_id, e.to_anilist_id, e.relation_type FROM relation_edges e \
             JOIN relation_nodes f ON f.anilist_id = e.from_anilist_id JOIN relation_nodes t ON t.anilist_id = e.to_anilist_id \
             WHERE f.mode = ?1 AND t.mode = ?1 ORDER BY 1, 2, 3",
        )
        .bind(mode.as_str())
        .fetch_all(&mut *tx)
        .await?;
        let prefs: Vec<(i64, Option<i64>, bool)> =
            sqlx::query_as("SELECT anilist_id, position, apart FROM franchise_prefs")
                .fetch_all(&mut *tx)
                .await?;
        tx.commit().await?;

        let mut graph = Self {
            mode: Some(mode),
            ..Self::default()
        };
        for (id, asked_at, year, month, day) in nodes {
            let part = |part: Option<i64>| part.and_then(|part| u32::try_from(part).ok());
            let starts =
                year.map(|year| (year, part(month).unwrap_or(99), part(day).unwrap_or(99)));
            graph.nodes.insert(id, Node { asked_at, starts });
        }
        for (from, to, relation) in edges {
            let next = graph.edges.entry(from).or_default();
            next.entry(to).or_default().push(relation);
            graph.named_by.entry(to).or_default().insert(from);
        }
        graph.prefs = prefs
            .into_iter()
            .map(|(id, position, apart)| (id, Pref { position, apart }))
            .collect();
        Ok(graph)
    }

    pub fn pref(&self, id: i64) -> Pref {
        self.prefs.get(&id).copied().unwrap_or_default()
    }

    fn said(&self, from: i64, to: i64) -> &[String] {
        let next = self.edges.get(&from).and_then(|next| next.get(&to));
        next.map(Vec::as_slice).unwrap_or_default()
    }

    /// How two belong together, from what both say. A spin-off calls the main story its parent, as a side story does:
    /// only the main story says which it is.
    fn tie(&self, a: i64, b: i64) -> Option<Tie> {
        let (ours, theirs) = (self.said(a, b), self.said(b, a));
        let any = |word: &dyn Fn(&str) -> bool| ours.iter().chain(theirs).any(|one| word(one));
        if any(&|one| matches!(one, "SPIN_OFF" | "ALTERNATIVE")) {
            return Some(Tie::Apart);
        }
        if any(&|one| is_story(one, self.mode)) {
            return Some(Tie::Story);
        }
        let asked = |id: i64| {
            self.nodes
                .get(&id)
                .is_some_and(|node| node.asked_at.is_some())
        };
        let parent = |words: &[String]| words.iter().any(|one| one == "PARENT");
        if parent(ours) || parent(theirs) {
            let main = if parent(ours) { b } else { a };
            return Some(if asked(main) { Tie::Story } else { Tie::Unsure });
        }
        None
    }

    /// What `to` is for `from`, in AniList's words.
    fn word(&self, from: i64, to: i64) -> String {
        let words = self.said(from, to);
        // Of two words the one that keeps it apart is the one that counts.
        let said = words
            .iter()
            .find(|one| matches!(one.as_str(), "SPIN_OFF" | "ALTERNATIVE"))
            .or_else(|| words.first());
        match (said, self.said(to, from).first()) {
            (Some(word), _) => word.clone(),
            (None, Some(word)) => turned(word).to_string(),
            (None, None) => String::new(),
        }
    }

    fn near(&self, id: i64) -> Vec<(i64, Tie)> {
        let named = self.edges.get(&id).into_iter().flat_map(BTreeMap::keys);
        let mut near: Vec<i64> = named
            .chain(self.named_by.get(&id).into_iter().flatten())
            .copied()
            .collect();
        near.sort_unstable();
        near.dedup();
        near.into_iter()
            .filter(|&other| other != id)
            .filter_map(|other| Some((other, self.tie(id, other)?)))
            .collect()
    }

    /// Whether AniList was asked what is next to an entry.
    pub fn was_asked(&self, id: i64) -> bool {
        self.nodes
            .get(&id)
            .is_some_and(|node| node.asked_at.is_some())
    }

    /// AniList was not asked about it for a week.
    pub fn is_old(&self, id: i64, now: i64) -> bool {
        let asked = self.nodes.get(&id).and_then(|node| node.asked_at);
        asked.is_none_or(|at| now - at > FRESH_MS)
    }

    /// The parts of its story that come right before an entry.
    pub fn prequels(&self, id: i64) -> Vec<i64> {
        self.next_to(id, "PREQUEL")
    }

    /// The entries that come right after this one.
    pub fn sequels(&self, id: i64) -> Vec<i64> {
        self.next_to(id, "SEQUEL")
    }

    fn next_to(&self, id: i64, relation: &str) -> Vec<i64> {
        self.near(id)
            .into_iter()
            .filter(|(to, tie)| *tie == Tie::Story && self.word(id, *to) == relation)
            .map(|(to, _)| to)
            .collect()
    }

    /// The whole story of an entry, itself first, and after it the spin-offs and other versions next to its parts.
    pub fn story(&self, id: i64) -> Vec<Part> {
        let mut parts = vec![Part {
            anilist_id: id,
            relation: String::new(),
            tie: Tie::Story,
        }];
        let mut seen = HashSet::from([id]);
        let mut beside: Vec<Part> = Vec::new();
        let mut at = 0;
        while at < parts.len() {
            let from = parts[at].anilist_id;
            at += 1;
            for (to, tie) in self.near(from) {
                let part = || Part {
                    anilist_id: to,
                    relation: self.word(from, to),
                    tie,
                };
                match tie {
                    Tie::Story if parts.len() < MOST_PARTS => {
                        if seen.insert(to) {
                            parts.push(part());
                        }
                    }
                    Tie::Apart => beside.push(part()),
                    _ => {}
                }
            }
        }
        for part in beside {
            // One that is a part all the same, by another way, is a part.
            if seen.insert(part.anilist_id) {
                parts.push(part);
            }
        }
        parts
    }

    /// Puts entries in the user's order, and the ones that have no place in it by date: after the last one that came out
    /// before them.
    pub fn arrange(&self, ids: &mut Vec<i64>) {
        let starts = |id: i64| {
            let known = self.nodes.get(&id).and_then(|node| node.starts);
            (known.unwrap_or((i64::MAX, 0, 0)), id)
        };
        let (mut placed, mut others): (Vec<i64>, Vec<i64>) = ids
            .iter()
            .partition(|&&id| self.pref(id).position.is_some());
        placed.sort_by_key(|&id| (self.pref(id).position, id));
        others.sort_by_key(|&id| starts(id));
        for id in others {
            let after = placed.iter().rposition(|&one| starts(one) < starts(id));
            placed.insert(after.map_or(0, |at| at + 1), id);
        }
        *ids = placed;
    }

    /// The entries `step` steps from any of `from` that AniList has not been asked about for a week.
    fn due(&self, from: &[i64], step: usize, now: i64) -> Vec<i64> {
        let mut far: HashMap<i64, usize> = from.iter().map(|&id| (id, 0)).collect();
        let mut line: VecDeque<i64> = from.iter().copied().collect();
        while let Some(id) = line.pop_front() {
            let next = far.get(&id).copied().unwrap_or_default() + 1;
            if next > step {
                continue;
            }
            for (to, _) in self.near(id).iter().filter(|(_, tie)| *tie != Tie::Apart) {
                far.entry(*to).or_insert_with(|| {
                    line.push_back(*to);
                    next
                });
            }
        }
        let mut due: Vec<i64> = far
            .into_iter()
            .filter(|(id, at)| *at == step && self.is_old(*id, now))
            .map(|(id, _)| id)
            .collect();
        due.sort_unstable();
        due
    }

    fn is_due(&self, from: &[i64], now: i64) -> bool {
        (0..STEPS).any(|step| !self.due(from, step, now).is_empty())
    }
}

/// Keeps what AniList said of an entry and the ones next to it. The caller has to have `media` of `mode`.
pub(super) async fn keep(
    conn: &mut SqliteConnection,
    mode: Mode,
    media: &Media,
    relations: Option<&Edges<MediaRelation>>,
    now: i64,
) -> Result<(), sqlx::Error> {
    node(conn, mode, media, Some(now)).await?;
    sqlx::query("DELETE FROM relation_edges WHERE from_anilist_id = ?1")
        .bind(media.id)
        .execute(&mut *conn)
        .await?;
    let kind = if mode == Mode::Manga {
        "MANGA"
    } else {
        "ANIME"
    };
    for edge in relations
        .iter()
        .flat_map(|all| all.edges.iter().flatten().flatten())
    {
        let (Some(relation), Some(next)) = (&edge.relation_type, &edge.node) else {
            continue;
        };
        if !is_kept(relation) || next.kind.as_deref() != Some(kind) || next.media.id == media.id {
            continue;
        }
        node(conn, mode, &next.media, None).await?;
        sqlx::query("INSERT INTO relation_edges (from_anilist_id, to_anilist_id, relation_type) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING")
            .bind(media.id)
            .bind(next.media.id)
            .bind(relation)
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

async fn node(
    conn: &mut SqliteConnection,
    mode: Mode,
    media: &Media,
    asked_at: Option<i64>,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO relation_nodes (anilist_id, mode, media, asked_at) VALUES (?1, ?2, ?3, ?4) \
         ON CONFLICT (anilist_id) DO UPDATE SET media = excluded.media, asked_at = COALESCE(excluded.asked_at, asked_at)",
    )
    .bind(media.id)
    .bind(mode.as_str())
    .bind(serde_json::to_string(media).unwrap_or_else(|_| "{}".into()))
    .bind(asked_at)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// What is kept of entries, by their AniList id.
pub(crate) async fn media_of(db: &Db, ids: &[i64]) -> Result<HashMap<i64, Media>, IpcError> {
    let rows: Vec<(i64, String)> = sqlx::query_as(
        "SELECT anilist_id, media FROM relation_nodes WHERE anilist_id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(ids))
    .fetch_all(&db.reader)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|(id, media)| Some((id, serde_json::from_str(&media).ok()?)))
        .collect())
}

/// One entry that was seen beside another in the last week. Then it does not have to be asked for. `old`: also when it
/// was longer ago.
pub(super) async fn seen(
    db: &Db,
    mode: Mode,
    series: &SeriesRef,
    old: bool,
) -> Result<Option<Media>, IpcError> {
    let Some(id) = series.anilist_id() else {
        return Ok(None);
    };
    let media: Option<String> = sqlx::query_scalar(
        "SELECT n.media FROM relation_nodes n WHERE n.anilist_id = ?1 AND n.mode = ?2 AND json_extract(n.media, '$.title.romaji') <> '' \
           AND MAX(COALESCE(n.asked_at, 0), COALESCE((SELECT MAX(f.asked_at) FROM relation_edges e JOIN relation_nodes f \
               ON f.anilist_id = e.from_anilist_id WHERE e.to_anilist_id = n.anilist_id), 0)) > ?3",
    )
    .bind(id)
    .bind(mode.as_str())
    .bind(if old { 0 } else { now_ms() - FRESH_MS })
    .fetch_optional(&db.reader)
    .await?;
    Ok(media.and_then(|media| serde_json::from_str(&media).ok()))
}

impl SeriesMatcher {
    /// Asks AniList for the parts of every story in the library of `mode` that are not known, or old. `each` is called
    /// after every step that brought something. Does nothing while it is asking already, or shortly after AniList did
    /// not answer.
    pub async fn fill_stories(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        each: impl Fn(),
    ) -> Result<(), IpcError> {
        if self.trackers.anilist(db.main()).is_none() {
            return Ok(());
        }
        let Some(mut asking) = self.stories.turn(mode) else {
            return Ok(());
        };
        let mine: Vec<i64> = sqlx::query_scalar(concat!(
            "SELECT ",
            anilist_id_sql!("s"),
            " FROM library_items li JOIN series s ON s.id = li.series_id \
             WHERE li.deleted_at IS NULL AND s.mode = ?1 AND ",
            anilist_id_sql!("s"),
            " IS NOT NULL",
        ))
        .bind(mode.as_str())
        .fetch_all(&db.reader)
        .await?;
        self.ask_relations(db, client, mode, &mine, each).await?;
        asking.answered();
        Ok(())
    }

    /// Whether the story of a series has parts to ask about. Then `ask` is called: it has to run [`Self::fill_story`].
    pub async fn story_due(
        &self,
        db: &Db,
        mode: Mode,
        (series_id, anilist_id): (i64, i64),
        ask: impl FnOnce(),
    ) -> Result<(), IpcError> {
        if self.trackers.anilist(db.main()).is_none() {
            return Ok(());
        }
        let known = Graph::load(db, mode).await?;
        if known.is_due(&[anilist_id], now_ms()) && self.story_asked.begin(series_id).is_ok() {
            ask();
        }
        Ok(())
    }

    /// Asks for the whole story of a series. Call it from `story_due` only.
    pub async fn fill_story(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        (series_id, anilist_id): (i64, i64),
        each: impl Fn(),
    ) -> Result<(), IpcError> {
        let mut question = self.story_asked.question(series_id);
        self.ask_relations(db, client, mode, &[anilist_id], each)
            .await?;
        question.answered = true;
        Ok(())
    }

    /// Asks what is next to one entry, and nothing further away. `false`: AniList is not the main tracker.
    pub(super) async fn ask_next_to(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        anilist_id: i64,
    ) -> Result<bool, IpcError> {
        let Some(anilist) = self.trackers.anilist(db.main()) else {
            return Ok(false);
        };
        let found = anilist.relations(client, mode, &[anilist_id]).await?;
        answered(db, mode, vec![anilist_id], found).await?;
        Ok(true)
    }

    async fn ask_relations(
        &self,
        db: &Db,
        client: &reqwest::Client,
        mode: Mode,
        from: &[i64],
        each: impl Fn(),
    ) -> Result<(), IpcError> {
        for step in 0..STEPS {
            // Asked each time: the main tracker can change in between.
            let Some(anilist) = self.trackers.anilist(db.main()) else {
                return Ok(());
            };
            let due = Graph::load(db, mode).await?.due(from, step, now_ms());
            for some in due.chunks(PER_REQUEST) {
                let found = anilist.relations(client, mode, some).await?;
                answered(db, mode, some.to_vec(), found).await?;
            }
            if !due.is_empty() {
                each();
            }
        }
        Ok(())
    }
}

pub(super) async fn answered(
    db: &Db,
    mode: Mode,
    asked: Vec<i64>,
    found: Vec<AniStory>,
) -> Result<(), IpcError> {
    db.write(Priority::Background, move |conn| {
        Box::pin(async move {
            let now = now_ms();
            for one in &found {
                keep(conn, mode, &one.media, one.relations.as_ref(), now).await?;
            }
            // AniList has no such entry: it is not asked for again until next week.
            for id in asked.iter().filter(|&&id| found.iter().all(|one| one.media.id != id)) {
                let nobody = Media { id: *id, ..Media::default() };
                sqlx::query(
                    "INSERT INTO relation_nodes (anilist_id, mode, media, asked_at) VALUES (?1, ?2, ?3, ?4) \
                     ON CONFLICT (anilist_id) DO UPDATE SET asked_at = excluded.asked_at",
                )
                .bind(id)
                .bind(mode.as_str())
                .bind(serde_json::to_string(&nobody).unwrap_or_else(|_| "{}".into()))
                .bind(now)
                .execute(&mut *conn)
                .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::trackers::media::{MediaRelated, MediaTitle, PartialDate};

    fn entry(id: i64, year: i32) -> Media {
        Media {
            id,
            title: MediaTitle {
                romaji: Some(format!("Part {id}")),
                ..MediaTitle::default()
            },
            start_date: Some(PartialDate {
                year: Some(year),
                month: Some(4),
                day: None,
            }),
            ..Media::default()
        }
    }

    fn says(id: i64, year: i32, next: &[(&str, i64, i32)]) -> AniStory {
        let edges = next.iter().map(|&(relation, id, year)| {
            Some(MediaRelation {
                relation_type: Some(relation.into()),
                node: Some(MediaRelated {
                    kind: Some(if id >= 900 { "MANGA" } else { "ANIME" }.into()),
                    media: entry(id, year),
                }),
            })
        });
        AniStory {
            media: entry(id, year),
            relations: Some(Edges {
                edges: Some(edges.collect()),
            }),
        }
    }

    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        (dir, db)
    }

    async fn told(db: &Db, mode: Mode, all: Vec<AniStory>) -> Graph {
        let ids = all.iter().map(|one| one.media.id).collect();
        answered(db, mode, ids, all).await.unwrap();
        Graph::load(db, mode).await.unwrap()
    }

    fn line(graph: &Graph, id: i64, tie: Tie) -> Vec<(i64, String)> {
        let parts = graph.story(id).into_iter().filter(|part| part.tie == tie);
        parts.map(|part| (part.anilist_id, part.relation)).collect()
    }

    fn named(parts: &[(i64, &str)]) -> Vec<(i64, String)> {
        parts
            .iter()
            .map(|&(id, word)| (id, word.to_string()))
            .collect()
    }

    #[tokio::test]
    async fn a_story_is_its_seasons_films_and_recaps_and_not_its_spin_offs() {
        let (_dir, db) = open().await;
        let first = says(
            1,
            2010,
            &[
                ("SEQUEL", 2, 2012),
                ("SUMMARY", 3, 2011),
                ("SPIN_OFF", 4, 2013),
                ("ALTERNATIVE", 5, 2009),
                ("CHARACTER", 6, 2020),
                ("ADAPTATION", 900, 2008),
                ("SIDE_STORY", 901, 2008),
            ],
        );
        let second = says(2, 2012, &[("PREQUEL", 1, 2010), ("SIDE_STORY", 7, 2014)]);
        let graph = told(&db, Mode::Anime, vec![first, second]).await;
        let whole = named(&[(1, ""), (2, "SEQUEL"), (3, "SUMMARY"), (7, "SIDE_STORY")]);
        assert_eq!(line(&graph, 1, Tie::Story), whole);
        let beside = named(&[(4, "SPIN_OFF"), (5, "ALTERNATIVE")]);
        assert_eq!(line(&graph, 1, Tie::Apart), beside);
        // From another part: the same ones, by the words of that side.
        let whole = named(&[(7, ""), (2, "PARENT"), (1, "PREQUEL"), (3, "SUMMARY")]);
        assert_eq!(line(&graph, 7, Tie::Story), whole);
        // The manga beside it is not in this mode at all.
        assert!(!graph.nodes.contains_key(&901));
    }

    #[tokio::test]
    async fn a_spin_off_that_calls_the_main_story_its_parent_stays_apart() {
        let (_dir, db) = open().await;
        let spin_off = || says(10, 2009, &[("PARENT", 11, 2008), ("SEQUEL", 12, 2013)]);
        let graph = told(&db, Mode::Anime, vec![spin_off()]).await;
        // Nobody knows yet whether it is a side story, so it is not joined, and it is asked next.
        assert_eq!(
            line(&graph, 10, Tie::Story),
            named(&[(10, ""), (12, "SEQUEL")])
        );
        assert_eq!(graph.due(&[10], 1, now_ms()), [11, 12]);
        let main = says(11, 2008, &[("SPIN_OFF", 10, 2009)]);
        let graph = told(&db, Mode::Anime, vec![main]).await;
        assert_eq!(line(&graph, 10, Tie::Story).len(), 2);
        assert_eq!(line(&graph, 10, Tie::Apart), named(&[(11, "PARENT")]));
        // Its own story is not asked about from here.
        assert_eq!(graph.due(&[10], 1, now_ms()), [12]);
        // With a side story the same word joins them.
        let main = says(11, 2008, &[("SIDE_STORY", 10, 2009)]);
        let graph = told(&db, Mode::Anime, vec![main]).await;
        assert_eq!(line(&graph, 11, Tie::Story).len(), 3);
    }

    #[tokio::test]
    async fn a_book_of_short_stories_does_not_join_them() {
        let (_dir, db) = open().await;
        let book = |id: i64| {
            let mut book = says(id, 2021, &[]);
            let story = |id: i64| {
                Some(MediaRelation {
                    relation_type: Some("CONTAINS".into()),
                    node: Some(MediaRelated {
                        kind: Some("MANGA".into()),
                        media: entry(id, 2014),
                    }),
                })
            };
            book.relations = Some(Edges {
                edges: Some(vec![story(951), None, story(952)]),
            });
            book
        };
        let graph = told(&db, Mode::Manga, vec![book(950)]).await;
        assert_eq!(graph.story(950).len(), 1);
        let film = says(1, 2010, &[("COMPILATION", 2, 2011)]);
        let graph = told(&db, Mode::Anime, vec![film]).await;
        assert_eq!(graph.story(2).len(), 2);
    }

    #[tokio::test]
    async fn a_week_later_and_three_steps_away() {
        let (_dir, db) = open().await;
        let now = now_ms();
        let chain = |id: i64| says(id, 2000, &[("SEQUEL", id + 1, 2001)]);
        let graph = Graph::load(&db, Mode::Anime).await.unwrap();
        assert_eq!(graph.due(&[1], 0, now), [1]);
        let graph = told(&db, Mode::Anime, vec![chain(1)]).await;
        assert!(graph.due(&[1], 0, now).is_empty());
        assert_eq!(graph.due(&[1], 1, now), [2]);
        let graph = told(&db, Mode::Anime, vec![chain(2), chain(3)]).await;
        // The fourth is known, and three steps away: nobody asks what comes after it.
        assert_eq!(graph.story(1).len(), 4);
        assert!(!graph.is_due(&[1], now));
        assert!(graph.is_due(&[2], now));
        assert!(graph.is_due(&[1], now + FRESH_MS + 60_000));
        // One AniList does not have is asked once.
        answered(&db, Mode::Anime, vec![77], Vec::new())
            .await
            .unwrap();
        let graph = Graph::load(&db, Mode::Anime).await.unwrap();
        assert!(!graph.is_due(&[77], now));
        assert!(
            seen(&db, Mode::Anime, &SeriesRef::anilist(77), true)
                .await
                .unwrap()
                .is_none()
        );
        // One that was seen beside another does not have to be asked for to be planned.
        let beside = seen(&db, Mode::Anime, &SeriesRef::anilist(4), false)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(beside.title.romaji.as_deref(), Some("Part 4"));
        assert!(
            seen(&db, Mode::Manga, &SeriesRef::anilist(4), true)
                .await
                .unwrap()
                .is_none()
        );
    }

    #[tokio::test]
    async fn without_internet_an_old_answer_is_enough_to_plan_a_part() {
        let (_dir, db) = open().await;
        told(
            &db,
            Mode::Anime,
            vec![says(1, 2010, &[("SEQUEL", 2, 2012)])],
        )
        .await;
        db.write(Priority::User, |conn| {
            Box::pin(async move {
                sqlx::query("UPDATE relation_nodes SET asked_at = 1000")
                    .execute(conn)
                    .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        assert!(
            seen(&db, Mode::Anime, &SeriesRef::anilist(2), false)
                .await
                .unwrap()
                .is_none()
        );
        let dead = reqwest::Client::builder()
            .proxy(reqwest::Proxy::all("http://127.0.0.1:9").unwrap())
            .build()
            .unwrap();
        let matcher = SeriesMatcher::default();
        let id = matcher
            .adopt(&db, Some(&dead), Mode::Anime, &SeriesRef::anilist(2))
            .await
            .unwrap();
        let title: String = sqlx::query_scalar("SELECT title_romaji FROM series WHERE id = ?1")
            .bind(id)
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(title, "Part 2");
        let unknown = matcher
            .adopt(&db, Some(&dead), Mode::Anime, &SeriesRef::anilist(55))
            .await;
        assert_eq!(unknown.unwrap_err().code, "anilist_unreachable");
    }

    #[tokio::test]
    async fn what_anilist_takes_back_is_gone() {
        let (_dir, db) = open().await;
        let graph = told(
            &db,
            Mode::Anime,
            vec![says(1, 2010, &[("SEQUEL", 2, 2012)])],
        )
        .await;
        assert_eq!(graph.story(2).len(), 2);
        let graph = told(&db, Mode::Anime, vec![says(1, 2010, &[])]).await;
        assert_eq!(graph.story(1).len(), 1);
    }

    #[test]
    fn a_new_part_finds_its_place_in_the_users_order() {
        let mut graph = Graph::default();
        for (id, year) in [(1, 2010), (2, 2012), (3, 2008), (4, 2011), (5, 2007)] {
            let starts = Some((year, 1, 1));
            graph.nodes.insert(
                id,
                Node {
                    asked_at: None,
                    starts,
                },
            );
        }
        let mut ids = vec![1, 2, 3, 4, 5, 6];
        graph.arrange(&mut ids);
        assert_eq!(ids, [5, 3, 1, 4, 2, 6], "by date, the unknown one last");
        for (position, id) in [(0, 1), (1, 3), (2, 2)] {
            let position = Some(position);
            graph.prefs.insert(
                id,
                Pref {
                    position,
                    apart: false,
                },
            );
        }
        graph.arrange(&mut ids);
        assert_eq!(ids, [5, 1, 3, 4, 2, 6]);
    }
}
