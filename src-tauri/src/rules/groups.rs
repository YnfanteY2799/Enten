//! Groups that are followed (F25). What they bring out is shown. It is fetched only where the user said so (§8).

use std::collections::{BTreeMap, HashMap, HashSet};

use super::ask::Release;
use super::judge::{Candidate, DAY, group_key};
use super::names::{Book, Read, is_novel};
use super::store::{self, By, Note, Ruled};
use super::types::{Decision, FollowRule, FollowedGroup, Origin, ReleasePrefs};
use super::{Hands, Inner, Took};
use crate::clock::now_ms;
use crate::db::{Db, Priority, json_ids};
use crate::error::IpcError;
use crate::library;
use crate::parse::normalize_title;
use crate::series::Form;
use crate::settings::Mode;
use crate::trackers::did_not_answer;

/// More new series than this in one look are asked about.
const MOST_NEW: usize = 5;
/// The tracker is asked about this many names in one look.
const MOST_NAMES: usize = 10;
/// What came out before is no news. A day less than the decisions are kept, so that nothing is written down twice.
const NEWS: i64 = 13 * DAY;

#[derive(Debug, Clone)]
pub struct Group {
    pub id: i64,
    pub name: String,
    pub key: String,
    pub download: bool,
    pub new_series: bool,
    /// What came out before is only shown.
    pub since: i64,
}

pub async fn groups(db: &Db, mode: Mode) -> Result<Vec<Group>, IpcError> {
    type Row = (i64, String, String, bool, bool, i64);
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT id, name, key, download, download AND new_series, created_at FROM followed_groups WHERE mode = ?1 \
         ORDER BY name COLLATE NOCASE",
    )
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(id, name, key, download, new_series, since)| Group {
            id,
            name,
            key,
            download,
            new_series,
            since,
        })
        .collect())
}

/// `groups_followed`.
pub async fn followed(db: &Db, mode: Mode) -> Result<Vec<FollowedGroup>, IpcError> {
    let drops: Vec<(String, i64)> = sqlx::query_as(
        "SELECT release_group, MAX(COALESCE(published_at, at)) FROM rule_decisions \
         WHERE mode = ?1 AND release_group IS NOT NULL GROUP BY release_group",
    )
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;
    let last = |key: &str| {
        let of = drops.iter().filter(|(name, _)| group_key(name) == key);
        of.map(|(_, at)| *at).max()
    };
    Ok(groups(db, mode)
        .await?
        .into_iter()
        .map(|one| FollowedGroup {
            last_drop_at: last(&one.key),
            id: one.id,
            mode,
            name: one.name,
            download: one.download,
            new_series: one.new_series,
        })
        .collect())
}

/// What is said of a group. What is `None` stays as it is.
#[derive(Debug, Clone, Default)]
pub struct Change {
    pub follow: bool,
    pub download: Option<bool>,
    pub new_series: Option<bool>,
}

/// `group_follow_set`.
pub async fn set(db: &Db, mode: Mode, name: &str, change: Change) -> Result<(), IpcError> {
    let name = name.trim().to_string();
    let key = group_key(&name);
    if key.is_empty() {
        return Err(IpcError::new("invalid_args", "that is no name of a group"));
    }
    if !change.follow {
        // What was only shown goes with it. What was fetched or asked stays: it says where a file came from, and an
        // episode that waits for a yes would wait without a question.
        db.write(Priority::User, move |conn| {
            Box::pin(async move {
                sqlx::query(
                    "UPDATE rule_decisions SET group_id = NULL WHERE decision IN ('grab', 'upgrade', 'ask') \
                       AND group_id IN (SELECT id FROM followed_groups WHERE mode = ?1 AND key = ?2)",
                )
                .bind(mode.as_str())
                .bind(&key)
                .execute(&mut *conn)
                .await?;
                sqlx::query("DELETE FROM followed_groups WHERE mode = ?1 AND key = ?2")
                    .bind(mode.as_str())
                    .bind(&key)
                    .execute(&mut *conn)
                    .await
            })
        })
        .await?;
        return Ok(());
    }
    // Switched on, it counts from then on: nothing that was only shown until now is fetched.
    let query = sqlx::query(
        "INSERT INTO followed_groups (mode, name, key, download, new_series, created_at) \
           VALUES (?1, ?2, ?3, COALESCE(?4, 0), COALESCE(?5, 0), ?6) \
         ON CONFLICT (mode, key) DO UPDATE SET \
           created_at = CASE WHEN ?4 > download OR ?5 > new_series THEN ?6 ELSE created_at END, \
           download = COALESCE(?4, download), new_series = COALESCE(?5, new_series)",
    )
    .bind(mode.as_str())
    .bind(name)
    .bind(key)
    .bind(change.download)
    .bind(change.new_series)
    .bind(now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// What the library says of a series.
#[derive(Debug, Clone, Default, sqlx::FromRow)]
struct Shelf {
    id: i64,
    /// `None`: it is not there.
    status: Option<String>,
    /// It was there, and the user took it out.
    removed: bool,
    out_of_sight: bool,
    /// Also one that rests.
    has_rule: bool,
}

async fn shelf(db: &Db, ids: &[i64], hide18: bool) -> Result<HashMap<i64, Shelf>, IpcError> {
    let rows: Vec<Shelf> = sqlx::query_as(
        "SELECT s.id, CASE WHEN li.deleted_at IS NULL THEN li.list_status END AS status, \
                li.deleted_at IS NOT NULL AS removed, \
                s.id IN (SELECT series_id FROM veiled) \
                  OR ?2 AND COALESCE(json_extract(s.metadata_json, '$.adult'), 0) AS out_of_sight, \
                EXISTS (SELECT 1 FROM follow_rules fr WHERE fr.series_id = s.id AND fr.deleted_at IS NULL) AS has_rule \
         FROM series s LEFT JOIN library_items li ON li.series_id = s.id \
         WHERE s.id IN (SELECT value FROM json_each(?1))",
    )
    .bind(json_ids(ids))
    .bind(hide18)
    .fetch_all(&db.reader)
    .await?;
    Ok(rows.into_iter().map(|one| (one.id, one)).collect())
}

/// What was shown already: the names, and for what is not in the library also what it is.
#[derive(Default)]
struct Told {
    titles: HashSet<String>,
    things: HashSet<String>,
}

/// Three sizes of one episode are one piece of news.
fn thing(mode: Mode, title: &str, group: Option<&str>) -> String {
    let parsed = crate::parse::parse(title, mode);
    let unit = library::unit_named(mode, title);
    let (kind, from, to) = unit.unwrap_or(("", 0.0, 0.0));
    format!(
        "{}|{}|{}|{kind}|{from}|{to}",
        group.map(group_key).unwrap_or_default(),
        normalize_title(&parsed.title),
        parsed.season.unwrap_or(1),
    )
}

async fn told(db: &Db, mode: Mode) -> Result<Told, IpcError> {
    let rows: Vec<(String, Option<String>, bool)> = sqlx::query_as(
        "SELECT title, release_group, series_id IS NULL FROM rule_decisions WHERE mode = ?1 AND decision = 'seen'",
    )
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;
    let mut out = Told::default();
    for (title, group, unknown) in rows {
        if unknown {
            out.things.insert(thing(mode, &title, group.as_deref()));
        }
        out.titles.insert(title);
    }
    Ok(out)
}

/// One release of a followed group.
struct Drop<'a> {
    release: Release,
    group: &'a Group,
    /// It came out since the group is fetched from.
    counts: bool,
    /// The series it could be of.
    ids: Vec<i64>,
}

impl Drop<'_> {
    fn note(
        &self,
        mode: Mode,
        series_id: Option<i64>,
        unit: Option<(String, f64)>,
        why: &str,
    ) -> Note {
        let (hit, parsed) = (&self.release.hit, &self.release.parsed);
        Note {
            mode,
            origin: Origin::Group,
            rule_id: None,
            group_id: Some(self.group.id),
            series_id,
            unit,
            source_id: Some(hit.source_id.clone()),
            infohash: hit.infohash.clone(),
            group: parsed.group.clone(),
            title: hit.title.clone(),
            decision: Decision::Seen,
            reason: why.into(),
            published_at: self.release.published(),
        }
    }
}

impl Inner {
    /// Looks at what the followed groups brought out. `book` has the names of the library, and `ruled` the series that a
    /// rule looks after. Answers like `look_at`.
    pub(super) async fn look_at_groups(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        groups: &[Group],
        book: &Book,
        ruled: &HashSet<i64>,
    ) -> Result<(usize, bool), IpcError> {
        let keys: HashSet<String> = groups.iter().map(|one| one.key.clone()).collect();
        let releases = {
            let pools = self.pools.lock();
            let pool = pools.get(&mode);
            pool.map(|pool| pool.of_groups(&keys)).unwrap_or_default()
        };
        let mut told = told(hands.db, mode).await?;
        let since = hands.now - NEWS;
        let mut drops: Vec<Drop<'_>> = Vec::new();
        let mut names: HashMap<i64, HashSet<String>> = HashMap::new();
        let mut asked = 0;
        for release in releases {
            let Some(group) = release
                .group()
                .and_then(|key| groups.iter().find(|one| one.key == key))
            else {
                continue;
            };
            let published = release.published();
            if release.seen_at < since || published.is_some_and(|at| at < since) {
                continue;
            }
            let counts = group.download && published.is_some_and(|at| at >= group.since);
            if !counts && told.titles.contains(&release.hit.title) {
                continue;
            }
            let mut ids = book.could_be(&release.parsed, mode);
            if ids.iter().any(|id| ruled.contains(id)) {
                // Its rule says what happens with it.
                continue;
            }
            if ids.is_empty()
                && counts
                && group.new_series
                && library::unit_named(mode, &release.hit.title).is_some()
            {
                let Some(found) = self.named(hands, mode, &release, &mut asked).await? else {
                    continue;
                };
                if let Some(id) = found {
                    let title = release.parsed.title.clone();
                    names.entry(id).or_default().insert(title);
                    ids.push(id);
                }
            }
            drops.push(Drop {
                release,
                group,
                counts,
                ids,
            });
        }
        if drops.is_empty() {
            return Ok((0, false));
        }

        // The numbers are read as for a rule.
        let ids: HashSet<i64> = drops.iter().flat_map(|one| one.ids.clone()).collect();
        let (mut base, mut own) = store::all_prefs(hands.db, mode).await?;
        // The user chose the group: nobody else is waited for.
        base.groups.clear();
        let standing: Vec<FollowRule> = ids
            .iter()
            .map(|id| {
                let mut rule = Ruled::without(*id, None, By::Rule).rule;
                rule.names = names.remove(id).unwrap_or_default().into_iter().collect();
                rule
            })
            .collect();
        let book = Book::load(hands.db, mode, &standing).await?;
        let read: Vec<Read> = drops
            .iter()
            .map(|one| book.read(&one.release.hit.title, &one.release.parsed, mode))
            .collect();
        let found = read.iter().filter_map(|one| match one {
            Read::Found(place) => Some(place.series_id),
            _ => None,
        });
        let ids: Vec<i64> = ids.iter().copied().chain(found).collect();
        let shelf = shelf(hands.db, &ids, hands.means.hide18).await?;

        let mut notes = Vec::new();
        let mut wanted: BTreeMap<i64, Vec<Candidate>> = BTreeMap::new();
        for (drop, read) in drops.iter().zip(read) {
            let mut of = drop.ids.iter().filter_map(|id| shelf.get(id));
            if of.any(|one| one.out_of_sight) {
                continue;
            }
            let Read::Found(place) = read else {
                let series = match drop.ids.as_slice() {
                    [one] => Some(*one),
                    _ => None,
                };
                let why = match (drop.group.download, drop.group.new_series) {
                    (false, _) => "group_shown",
                    (true, false) if drop.ids.is_empty() => "group_new",
                    _ => "group_unknown",
                };
                let title = &drop.release.hit.title;
                let unit = library::unit_named(mode, title)
                    .map(|(kind, from, _)| (kind.to_string(), from));
                let group = drop.release.parsed.group.as_deref();
                if series.is_none() && !told.things.insert(thing(mode, title, group)) {
                    continue;
                }
                notes.push(drop.note(mode, series, unit, why));
                continue;
            };
            let id = place.series_id;
            if ruled.contains(&id) {
                continue;
            }
            let Some(known) = shelf.get(&id).filter(|known| !known.out_of_sight) else {
                continue;
            };
            let listed = ["current", "repeating", "planning"];
            let why = match known.status.as_deref() {
                _ if !drop.group.download => "group_shown",
                _ if !drop.counts => "group_before",
                _ if known.has_rule => "group_rule",
                Some(status) if listed.contains(&status) => "",
                Some(_) => "group_list",
                None if known.removed || !drop.group.new_series => "group_new",
                None => "",
            };
            if why.is_empty() {
                wanted.entry(id).or_default().push(drop.release.at(place));
            } else {
                let unit = Some((place.kind.to_string(), place.from));
                notes.push(drop.note(mode, Some(id), unit, why));
            }
        }
        store::note(hands.db, notes, hands.now).await?;

        let is_new = |id: &i64| shelf.get(id).is_some_and(|one| one.status.is_none());
        let mut news = 0;
        for id in wanted.keys().filter(|id| is_new(id)) {
            let known = store::auto_units(hands.db, *id).await?;
            news += usize::from(!known.iter().any(|unit| unit.state == "waiting"));
        }
        let ids: HashMap<String, i64> = groups
            .iter()
            .filter(|one| one.download)
            .map(|one| (one.key.clone(), one.id))
            .collect();
        let mut queued = 0;
        for (id, releases) in &wanted {
            let prefs = own.remove(id).map(|own| ReleasePrefs {
                groups: Vec::new(),
                ..own
            });
            let by = By::Groups {
                ids: ids.clone(),
                ask: (is_new(id) && news > MOST_NEW).then_some("many_new"),
            };
            let one = Ruled::without(*id, prefs, by);
            let mine: Vec<&Candidate> = releases.iter().collect();
            let (took, full) = self.look_at(hands, mode, &one, &base, &mine).await?;
            queued += took;
            if full {
                return Ok((queued, true));
            }
        }
        Ok((queued, false))
    }

    /// The series that a name means, when the tracker is sure. The outer `None`: it was not asked, and is later.
    async fn named(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        release: &Release,
        asked: &mut usize,
    ) -> Result<Option<Option<i64>>, IpcError> {
        let Some(matcher) = hands.matcher else {
            return Ok(None);
        };
        let form = if mode == Mode::Manga && is_novel(&release.hit.title) {
            Form::Novel
        } else {
            Form::from(mode)
        };
        let (title, season) = (&release.parsed.title, release.parsed.season);
        let key = (
            form,
            format!("{} {}", normalize_title(title), season.unwrap_or(1)),
        );
        if let Some(known) = self.named.lock().get(&key) {
            return Ok(Some(*known));
        }
        if *asked >= MOST_NAMES {
            return Ok(None);
        }
        let client = hands.sources.http().client();
        match matcher
            .resolve_title(hands.db, Some(&client), form, title, season)
            .await
        {
            Ok(found) => {
                *asked += 1;
                self.named.lock().insert(key, found);
                Ok(Some(found))
            }
            Err(e) if did_not_answer(&e) => {
                // Nor will it about the next one.
                *asked = MOST_NAMES;
                Ok(None)
            }
            Err(e) => Err(e),
        }
    }

    /// A series that a group brought in is in the library from its first download on.
    pub(super) async fn joins(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        one: &Ruled,
        took: Took,
    ) -> Result<(), IpcError> {
        if took != Took::Yes || !matches!(one.by, By::Groups { .. }) {
            return Ok(());
        }
        let id = one.rule.series_id;
        hands
            .db
            .write(Priority::Background, move |conn| {
                Box::pin(async move { library::put_on_shelf(conn, id).await })
            })
            .await?;
        if let Some(app) = hands.app {
            library::emit_changed(app, mode, &[id]);
        }
        Ok(())
    }
}
