//! Following a series (F10, F25): Enten fetches what comes out by itself. Contract: `docs/reference/trackers-rules.md`
//! §5–§7.
//!
//! One look asks each source once for its newest page, and all rules look at that. It is written down before a download is
//! added, so nothing comes twice, also when Enten closes in the middle.

mod agenda;
mod ahead;
mod ask;
mod better;
pub mod commands;
mod dates;
mod delays;
mod facts;
mod groups;
mod judge;
mod names;
mod picks;
mod plan;
mod signs;
mod standby;
mod store;
mod take;
#[cfg(test)]
mod tests;
mod types;

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicI64, Ordering};
use std::time::Duration;

use parking_lot::Mutex;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Notify;

pub(crate) use self::dates::{Rhythm, rhythms};
pub(crate) use self::names::{is_part, season_in};
pub use self::store::{mode_of, remove_rule, restore_rule, save_prefs};
pub use self::types::{
    CalendarItem, CalendarList, FollowRule, FollowedGroup, FollowingOverview, GroupDelay, Origin,
    Pick, PickedBy, RadarItem, ReleasePrefs, RuleDecision, RuleRow, RulesEvent, SeasonPick,
    SeriesFound, Started,
};

use self::ahead::{Searched, Target};
use self::ask::{Before, Keeps, Pool, Titles};
use self::groups::Group;
use self::judge::{Candidate, DAY, MINUTE, group_key};
use self::names::Book;
use self::plan::{Facts, Key, Plan, key};
use self::standby::{Standby, Stood};
use self::store::{AutoUnit, By, Note, Ruled};
use self::take::{MOST_TRIES, Took, note_of};
use self::types::{Decision, UnitName};
use crate::clock::now_ms;
use crate::db::Db;
use crate::engine::TorrentEngine;
use crate::error::IpcError;
use crate::lock::library_events_allowed;
use crate::quiet;
use crate::series::{Form, SeriesMatcher};
use crate::settings::{Mode, SettingsStore};
use crate::sources::SourceEngine;

const EVENT: &str = "enten:rules";
/// Enten has more to do right after it starts.
const START_AFTER: Duration = Duration::from_secs(45);
/// A release that is this old is not taken from memory.
const REMEMBER: i64 = 15 * DAY;
/// An episode of which a release was seen, and none was good enough, is searched by name this long.
const PENDING: i64 = 3 * DAY;

/// What a look may do, from the settings.
#[derive(Debug, Clone)]
pub struct Means {
    pub hide18: bool,
    /// `downloads.autoGrab`: off leaves everything to the user.
    pub auto_grab: bool,
    pub max_active: u32,
    /// `library.preferVolumes`.
    pub prefer_volumes: bool,
    /// How many of the next episodes, and of the next chapters, are kept ready. 0: none are.
    pub ready: (usize, usize),
    pub app_data: PathBuf,
}

impl Means {
    fn ready(&self, mode: Mode) -> usize {
        match mode {
            Mode::Anime => self.ready.0,
            Mode::Manga => self.ready.1,
        }
    }
}

/// What a look works with. `now` stands still while it runs, and in tests.
pub struct Hands<'a> {
    pub app: Option<&'a AppHandle>,
    pub db: &'a Db,
    pub sources: &'a SourceEngine,
    pub engine: &'a TorrentEngine,
    /// Says which series a new name is. Without it a group brings in no new series.
    pub matcher: Option<&'a SeriesMatcher>,
    pub means: Means,
    pub now: i64,
}

/// What is looked at before its time.
#[derive(Debug, Default)]
struct Asked {
    modes: HashSet<Mode>,
    /// The series whose names are searched also when nothing is new.
    by_name: HashSet<i64>,
    /// Somebody is followed now.
    people: bool,
    /// The user wants it, so it does not wait for the game to end.
    by_user: bool,
}

#[derive(Default)]
struct Inner {
    /// One look at a time.
    turn: tokio::sync::Mutex<()>,
    pools: Mutex<HashMap<Mode, Pool>>,
    /// What was on the newest page of each source.
    pages: Mutex<HashMap<String, HashSet<String>>>,
    /// Releases that did not answer, and when they may be asked again.
    resting: Mutex<HashMap<String, i64>>,
    /// Until when an episode waits for a better group, by series.
    waits: Mutex<HashMap<(i64, Key), i64>>,
    /// The followed groups whose name was searched since Enten started.
    met: Mutex<HashSet<(Mode, String)>>,
    /// Which series the names are that groups brought out. `None`: nobody is sure.
    named: Mutex<HashMap<(Form, String), Option<i64>>>,
    /// What the sources had of the next ones, by series.
    ahead: Mutex<HashMap<(Mode, i64), Searched>>,
    /// The rules whose first sources did not answer at the last look.
    stood: Mutex<Stood>,
    asked: Mutex<Asked>,
    wake: Notify,
    /// When all sources are asked next. 0: not known yet.
    next_look: AtomicI64,
}

#[derive(Clone, Default)]
pub struct Rules(Arc<Inner>);

/// How a look ended.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Looked {
    pub queued: usize,
    pub waiting: usize,
}

impl Inner {
    fn rests(&self, release: &str, now: i64) -> bool {
        self.resting.lock().get(release).is_some_and(|at| *at > now)
    }

    fn rest(&self, release: String, until: i64) {
        self.resting.lock().insert(release, until);
    }
}

async fn hands<'a>(
    app: &'a AppHandle,
    db: &'a Db,
    sources: &'a SourceEngine,
    engine: &'a TorrentEngine,
) -> Result<Hands<'a>, IpcError> {
    let settings = app.state::<SettingsStore>().get().await?;
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| IpcError::new("path", e.to_string()))?;
    let ready = if settings.readies_unmetered_only() && crate::engine::metered() {
        (0, 0)
    } else {
        (
            settings.keeps_ready(Mode::Anime),
            settings.keeps_ready(Mode::Manga),
        )
    };
    Ok(Hands {
        app: Some(app),
        db,
        sources,
        engine,
        matcher: Some(app.state::<SeriesMatcher>().inner()),
        means: Means {
            hide18: settings.hide18(),
            auto_grab: settings.downloads.auto_grab,
            max_active: settings.downloads.max_active.get(),
            prefer_volumes: settings.library.prefer_volumes,
            ready,
            app_data,
        },
        now: now_ms(),
    })
}

/// Those of these units whose series is followed with volumes instead of chapters.
pub(crate) async fn volumes_first(db: &Db, units: &[i64]) -> Result<Vec<i64>, IpcError> {
    Ok(sqlx::query_scalar(
        "SELECT u.id FROM units u JOIN series s ON s.id = u.series_id \
         JOIN follow_rules fr ON fr.series_id = s.id AND fr.deleted_at IS NULL \
         LEFT JOIN release_prefs own ON own.series_id = s.id \
         LEFT JOIN release_prefs base ON base.series_id IS NULL AND base.mode = s.mode \
         WHERE u.id IN (SELECT value FROM json_each(?1)) AND u.kind = 'volume' \
           AND COALESCE(own.prefer_volumes, base.prefer_volumes, 0) = 1",
    )
    .bind(crate::db::json_ids(units))
    .fetch_all(&db.reader)
    .await?)
}

/// A download that Enten fetched by itself was filed, or was held back.
pub fn arrived(app: &AppHandle, picked: bool) {
    if picked && let Some(rules) = app.try_state::<Rules>() {
        rules.settle_soon(app);
    }
}

impl Rules {
    /// Looks every `following.checkEveryMin` minutes, and when something asks for it.
    pub fn start(&self, app: AppHandle, db: Db) {
        let rules = self.clone();
        tauri::async_runtime::spawn(async move {
            tokio::select! {
                () = tokio::time::sleep(START_AFTER) => {}
                () = rules.0.wake.notified() => rules.0.wake.notify_one(),
            }
            let mut next = last_look(&db).await + every(&app).await;
            loop {
                rules.0.next_look.store(next, Ordering::Relaxed);
                let due = next.min(rules.next_wait());
                let wait = (due - now_ms()).max(0) as u64;
                tokio::select! {
                    () = tokio::time::sleep(Duration::from_millis(wait)) => {}
                    () = rules.0.wake.notified() => {}
                }
                let by_user = rules.0.asked.lock().by_user;
                if !by_user {
                    quiet::over().await;
                    // The adapter that everything leaves through is down (F93): the look waits until it is back.
                    app.state::<SourceEngine>().http().until_up().await;
                }
                let asked = std::mem::take(&mut *rules.0.asked.lock());
                let all = now_ms() >= due;
                // First: the page reads what is new of them when the looks are done.
                if all || asked.people {
                    look_at_people(&app, &db).await;
                }
                for mode in [Mode::Anime, Mode::Manga] {
                    if !all && !asked.modes.contains(&mode) {
                        continue;
                    }
                    if let Err(e) = rules.look_now(&app, &db, mode, &asked.by_name).await {
                        tracing::warn!(mode = mode.as_str(), error = %e.message, "a look for the rules failed");
                    }
                }
                if all {
                    next = now_ms() + every(&app).await;
                }
            }
        });
    }

    /// When the first episode that waits for a group has waited long enough. Never sooner than in a minute.
    fn next_wait(&self) -> i64 {
        let first = self.0.waits.lock().values().copied().min();
        first.map_or(i64::MAX, |at| at.max(now_ms() + MINUTE))
    }

    async fn look_now(
        &self,
        app: &AppHandle,
        db: &Db,
        mode: Mode,
        by_name: &HashSet<i64>,
    ) -> Result<(), IpcError> {
        let (sources, engine) = (app.state::<SourceEngine>(), app.state::<TorrentEngine>());
        let hands = hands(app, db, &sources, &engine).await?;
        let tell = |state, looked: Looked| {
            if library_events_allowed(app) {
                let event = RulesEvent {
                    mode,
                    state,
                    queued: looked.queued,
                    waiting: looked.waiting,
                };
                let _ = app.emit(EVENT, event);
            }
        };
        tell("looking", Looked::default());
        let looked = self.look(&hands, mode, by_name).await;
        // Said also when it failed: the page waits for it.
        tell("done", *looked.as_ref().unwrap_or(&Looked::default()));
        looked.map(|_| ())
    }

    /// Looks at one mode now, because the user did something. With a series, its names are searched also when nothing is
    /// new.
    pub fn look_soon(&self, mode: Mode, series_id: Option<i64>) {
        {
            let mut asked = self.0.asked.lock();
            asked.modes.insert(mode);
            asked.by_name.extend(series_id);
            asked.by_user = true;
        }
        self.0.wake.notify_one();
    }

    /// Someone is followed now: what they made until now is known soon.
    pub fn people_soon(&self) {
        self.0.asked.lock().people = true;
        self.0.wake.notify_one();
    }

    /// After a download of a rule ended: the old file of a better version goes, and one that was held back is followed by
    /// the next best.
    fn settle_soon(&self, app: &AppHandle) {
        let (rules, app) = (self.clone(), app.clone());
        tauri::async_runtime::spawn(async move {
            if let Err(e) = rules.settle(&app).await {
                tracing::warn!(error = %e.message, "settling what a rule fetched failed");
            }
        });
    }

    async fn settle(&self, app: &AppHandle) -> Result<(), IpcError> {
        let db = app.state::<Db>();
        let (sources, engine) = (app.state::<SourceEngine>(), app.state::<TorrentEngine>());
        let hands = hands(app, &db, &sources, &engine).await?;
        let _turn = self.0.turn.lock().await;
        better::settle(&hands).await?;
        for mode in [Mode::Anime, Mode::Manga] {
            if self.0.held_after(&hands, mode).await? {
                self.0.asked.lock().modes.insert(mode);
                self.0.wake.notify_one();
            }
        }
        Ok(())
    }

    /// One look at the rules of a mode.
    pub async fn look(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        by_name: &HashSet<i64>,
    ) -> Result<Looked, IpcError> {
        let _turn = self.0.turn.lock().await;
        self.0.look(hands, mode, by_name).await
    }

    /// `rules_dry_run`: what the rule would have done with the last two weeks. It takes nothing and writes nothing down.
    pub async fn dry_run(
        &self,
        hands: &Hands<'_>,
        rule: FollowRule,
    ) -> Result<Vec<RuleDecision>, IpcError> {
        self.0.dry_run(hands, rule).await
    }

    /// `rules_answer`: takes what waits, or lets it go for good.
    pub async fn answer(
        &self,
        hands: &Hands<'_>,
        decision_id: i64,
        take: bool,
    ) -> Result<(), IpcError> {
        let _turn = self.0.turn.lock().await;
        self.0.answer(hands, decision_id, take).await
    }

    /// `rules_log`, with until when something waits.
    pub async fn log(
        &self,
        db: &Db,
        mode: Mode,
        series_id: Option<i64>,
        before: Option<i64>,
        hide18: bool,
    ) -> Result<Vec<RuleDecision>, IpcError> {
        let mut log = store::log(db, mode, series_id, before, hide18).await?;
        for one in &mut log {
            self.with_until(one);
        }
        Ok(log)
    }

    /// `rules_list`.
    pub async fn rows(&self, db: &Db, mode: Mode, hide18: bool) -> Result<Vec<RuleRow>, IpcError> {
        let nexts = agenda::nexts(db, mode, hide18, now_ms()).await?;
        let mut rows = store::rows(db, mode, hide18, nexts).await?;
        let standby = Standby::load(db, mode, hide18).await?;
        for row in &mut rows {
            row.on_backup = row.rule.enabled && standby.stands_in(&row.rule);
        }
        for last in rows.iter_mut().filter_map(|row| row.last.as_mut()) {
            self.with_until(last);
        }
        Ok(rows)
    }

    /// `following_overview`. `seen`: when the user last said they saw everything.
    pub async fn overview(
        &self,
        db: &Db,
        mode: Mode,
        hide18: bool,
        seen: Option<i64>,
        now: i64,
    ) -> Result<FollowingOverview, IpcError> {
        let next = self.0.next_look.load(Ordering::Relaxed);
        let mut out = agenda::overview(db, mode, hide18, seen, next, now).await?;
        self.say_until(&mut out.fresh);
        Ok(out)
    }

    /// `radar_list`.
    pub async fn radar(
        &self,
        db: &Db,
        mode: Mode,
        before: Option<i64>,
        hide18: bool,
        now: i64,
    ) -> Result<Vec<RadarItem>, IpcError> {
        let mut out = agenda::radar(db, mode, before, hide18, now).await?;
        self.say_until(&mut out);
        Ok(out)
    }

    fn say_until(&self, items: &mut [RadarItem]) {
        for item in items {
            if let RadarItem::Out { decision, .. } = item {
                self.with_until(decision);
            }
        }
    }

    fn with_until(&self, one: &mut RuleDecision) {
        if one.decision != Decision::Wait {
            return;
        }
        if let (Some(series), Some(unit)) = (one.series_id, &one.unit) {
            let waits = self.0.waits.lock();
            one.until = waits.get(&(series, key(&unit.kind, unit.number))).copied();
        }
    }
}

/// Says what is new of the people who are followed. It is with the looks at the sources, so that it rests when they do.
async fn look_at_people(app: &AppHandle, db: &Db) {
    let client = app.state::<SourceEngine>().http().client();
    let matcher = app.state::<SeriesMatcher>();
    match matcher.look_at_people(db, &client, now_ms()).await {
        Ok(news) if news.is_empty() => {}
        Ok(news) => {
            crate::desktop::notify_new_works(app, &news).await;
        }
        Err(e) => tracing::warn!(error = %e.message, "looking at who is followed failed"),
    }
}

/// `rules_get`.
pub async fn get(db: &Db, series_id: i64) -> Result<Option<FollowRule>, IpcError> {
    Ok(store::rule(db, series_id)
        .await?
        .map(|one| store::shown(one.rule)))
}

/// `rules_save`.
pub async fn save(db: &Db, rule: FollowRule) -> Result<FollowRule, IpcError> {
    store::save_rule(db, rule).await
}

/// `release_prefs_get`. Those of a series without its own are the ones of the mode.
pub async fn prefs(db: &Db, mode: Mode, series_id: Option<i64>) -> Result<ReleasePrefs, IpcError> {
    if series_id.is_some()
        && let Some(own) = store::prefs_of(db, mode, series_id).await?
    {
        return Ok(own);
    }
    let base = store::prefs_of(db, mode, None).await?;
    Ok(base.unwrap_or_else(|| ReleasePrefs::plain(mode)))
}

async fn every(app: &AppHandle) -> i64 {
    let settings = app.state::<SettingsStore>().get().await;
    settings.map_or(15, |settings| settings.look_every_min()) * MINUTE
}

async fn last_look(db: &Db) -> i64 {
    let looks = store::looks(db).await.unwrap_or_default();
    looks.values().copied().max().unwrap_or(0)
}

/// What a rule asks for, with the defaults of its mode.
fn wanted(rule: &FollowRule, base: &ReleasePrefs) -> ReleasePrefs {
    match rule.prefs.clone() {
        Some(own) => own.over(base),
        None => base.clone(),
    }
}

/// An old episode does not wait for a better group as a new one does: everybody who makes it was there long ago.
fn began_when_out(facts: &mut Facts, units: &HashSet<Key>, all: &[&Candidate]) {
    for unit in units {
        let number = f64::from_bits(unit.1);
        let of = all.iter().filter(|one| one.found.has(&unit.0, number));
        if let Some(out) = of.filter_map(|one| one.published()).min() {
            let auto = facts.autos.entry(unit.clone()).or_insert_with(|| AutoUnit {
                first_seen_at: out,
                state: "seen".into(),
                ..AutoUnit::default()
            });
            auto.first_seen_at = auto.first_seen_at.min(out);
        }
    }
}

fn asks_source(rule: &FollowRule, sources: &[String]) -> bool {
    rule.source_ids.is_empty() || rule.source_ids.iter().any(|id| sources.contains(id))
}

impl Inner {
    /// Asks the sources and puts what is of these rules and groups in memory. Answers with the series whose names were
    /// searched everywhere they are asked and the sources that answered, and `None` when nobody did.
    async fn gather(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        book: &Book,
        rules: &[Ruled],
        groups: &[Group],
        by_name: &HashSet<i64>,
    ) -> Result<Option<(HashSet<i64>, HashSet<String>)>, IpcError> {
        let met = |one: &Group| self.met.lock().contains(&(mode, one.key.clone()));
        let of_groups: Vec<Titles> = groups
            .iter()
            .map(|one| Titles {
                series_id: None,
                queries: vec![one.name.clone()],
                always: !met(one),
            })
            .collect();
        let keys: HashSet<String> = groups.iter().map(|one| one.key.clone()).collect();
        let sources = hands
            .sources
            .automatic(hands.db, mode, hands.means.hide18)
            .await?;
        let mut looks = store::looks(hands.db).await?;
        let mut asks = Vec::new();
        for source in sources {
            let id = source.id().to_string();
            let titles: Vec<Titles> = rules
                .iter()
                .filter(|one| asks_source(&one.rule, std::slice::from_ref(&id)))
                .map(|one| Titles {
                    series_id: Some(one.rule.series_id),
                    queries: book.queries(one.rule.series_id).to_vec(),
                    always: one.last_poll_at.is_none() || by_name.contains(&one.rule.series_id),
                })
                .chain(of_groups.iter().cloned())
                .collect();
            if titles.is_empty() {
                continue;
            }
            let before = Before {
                at: looks.get(&id).copied(),
                page: self.pages.lock().get(&id).cloned().unwrap_or_default(),
            };
            asks.push((source, Some(before), titles));
        }
        let answers = ask::ask(hands.sources, hands.db, mode, asks).await?;
        if !answers.iter().any(|answer| answer.answered) {
            return Ok(None);
        }
        self.met
            .lock()
            .extend(groups.iter().map(|one| (mode, one.key.clone())));
        let mut searched = HashSet::new();
        for one in rules {
            let mut asked = answers.iter().filter(|answer| {
                answer.answered && asks_source(&one.rule, std::slice::from_ref(&answer.source_id))
            });
            let id = one.rule.series_id;
            // A new rule begins once every source that answers was searched for it: that says what is old.
            let ready = match one.last_poll_at {
                Some(_) => asked.next().is_some(),
                None => {
                    let mut any = false;
                    asked.all(|answer| {
                        any = true;
                        answer.searched.contains(&id)
                    }) && any
                }
            };
            if ready {
                searched.insert(id);
            }
        }
        let mut answered = HashSet::new();
        for answer in answers {
            if answer.answered {
                answered.insert(answer.source_id.clone());
            }
            if answer.has_page {
                looks.insert(answer.source_id.clone(), hands.now);
                self.pages
                    .lock()
                    .insert(answer.source_id.clone(), answer.page);
            }
            let mut pools = self.pools.lock();
            let pool = pools.entry(mode).or_default();
            let keeps = Keeps {
                mode,
                book,
                groups: &keys,
            };
            for hit in answer.hits {
                pool.put(hit, &answer.lang, keeps, hands.now);
            }
        }
        if let Some(pool) = self.pools.lock().get_mut(&mode) {
            pool.forget_before(hands.now - REMEMBER);
        }
        store::keep_looks(hands.db, &looks, hands.now).await?;
        Ok(Some((searched, answered)))
    }

    async fn look(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        by_name: &HashSet<i64>,
    ) -> Result<Looked, IpcError> {
        store::settle_adding(hands.db).await?;
        store::prune(hands.db, hands.now).await?;
        self.held_after(hands, mode).await?;
        facts::settle_waiting(hands.db, mode).await?;
        better::settle(hands).await?;
        self.resting.lock().retain(|_, at| *at > hands.now);
        self.waits.lock().retain(|_, at| *at > hands.now);

        let mut rules = store::rules(hands.db, mode).await?;
        let ahead = ahead::targets(hands, mode, &rules).await?;
        rules.retain(|one| one.rule.enabled);
        self.keep_waits(&rules, &ahead, mode, hands.db).await?;
        let groups = groups::groups(hands.db, mode).await?;
        let (mut queued, mut full) = (0, false);
        if !rules.is_empty() || !groups.is_empty() {
            (queued, full) = self
                .look_at_news(hands, mode, &rules, &groups, by_name)
                .await?;
        }
        if !full {
            queued += self.look_ahead(hands, mode, &ahead).await?.0;
        }
        Ok(Looked {
            queued,
            waiting: store::waiting(hands.db, mode).await?,
        })
    }

    /// What is new of these rules and groups. Answers like [`Self::look_at`].
    async fn look_at_news(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        rules: &[Ruled],
        groups: &[Group],
        by_name: &HashSet<i64>,
    ) -> Result<(usize, bool), IpcError> {
        let named: Vec<FollowRule> = rules.iter().map(|one| one.rule.clone()).collect();
        let book = Book::load(hands.db, mode, &named).await?;
        let mut by_name = by_name.clone();
        by_name.extend(self.pending(hands, mode, &book, rules).await?);
        let standby = Standby::load(hands.db, mode, hands.means.hide18).await?;
        let mut asking = rules.to_vec();
        for one in asking.iter_mut().filter(|one| standby.stands_in(&one.rule)) {
            let (id, behind) = (one.rule.series_id, &one.rule.backup_source_ids);
            // What came out while nobody answered is not on a newest page any more.
            if self.stood.lock().get(&id) != Some(behind) {
                by_name.insert(id);
            }
            one.rule = standby::with_backup(&one.rule);
        }
        let gathered = self
            .gather(hands, mode, &book, &asking, groups, &by_name)
            .await?;
        let Some((searched, answered)) = gathered else {
            // Nobody answered: what is in memory was looked at before.
            return Ok((0, false));
        };
        for (one, first) in asking.iter_mut().zip(rules) {
            let id = first.rule.series_id;
            if !standby.stands_in(&first.rule) || standby::is_back(&first.rule, &answered) {
                one.rule.source_ids.clone_from(&first.rule.source_ids);
                self.stood.lock().remove(&id);
            } else if searched.contains(&id) {
                let behind = first.rule.backup_source_ids.clone();
                self.stood.lock().insert(id, behind);
            }
        }
        let rules = asking.as_slice();
        let (found, missed) = {
            let pools = self.pools.lock();
            pools
                .get(&mode)
                .map(|pool| pool.read(mode, &book))
                .unwrap_or_default()
        };
        let mut notes = Vec::new();
        for (series, release, reason) in missed {
            let rule = rules.iter().find(|one| one.rule.series_id == series);
            if let Some(one) = rule.filter(|one| asks_source(&one.rule, &release.sources)) {
                notes.push(Note {
                    mode,
                    origin: Origin::Rule,
                    rule_id: one.id,
                    group_id: None,
                    series_id: Some(series),
                    unit: None,
                    source_id: Some(release.hit.source_id.clone()),
                    infohash: release.hit.infohash.clone(),
                    group: release.parsed.group.clone(),
                    title: release.hit.title.clone(),
                    decision: Decision::Skip,
                    reason: reason.into(),
                    published_at: release.hit.published_unix.map(|at| at * 1000),
                });
            }
        }
        store::note(hands.db, notes, hands.now).await?;

        let (base, _) = store::all_prefs(hands.db, mode).await?;
        let (mut queued, mut full) = (0, false);
        let mut polled = Vec::new();
        for one in rules
            .iter()
            .filter(|one| searched.contains(&one.rule.series_id))
        {
            let mine: Vec<&Candidate> = found
                .iter()
                .filter(|release| release.found.series_id == one.rule.series_id)
                .filter(|release| asks_source(&one.rule, &release.sources))
                .collect();
            polled.extend(one.id);
            let took = self.look_at(hands, mode, one, &base, &mine).await?;
            queued += took.0;
            full = took.1;
            if full {
                // Nothing more fits: the others wait too.
                break;
            }
        }
        store::polled(hands.db, &polled, hands.now).await?;
        if !full && !groups.is_empty() {
            let ruled = rules.iter().map(|one| one.rule.series_id).collect();
            let took = self
                .look_at_groups(hands, mode, groups, &book, &ruled)
                .await?;
            queued += took.0;
            full = took.1;
        }
        Ok((queued, full))
    }

    /// The series of which an episode waits for a release, and none of its releases is in memory: Enten was started again.
    async fn pending(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        book: &Book,
        rules: &[Ruled],
    ) -> Result<Vec<i64>, IpcError> {
        let found = {
            let pools = self.pools.lock();
            pools
                .get(&mode)
                .map(|pool| pool.read(mode, book).0)
                .unwrap_or_default()
        };
        let mut out = Vec::new();
        for one in rules {
            let id = one.rule.series_id;
            let units = store::auto_units(hands.db, id).await?;
            let lost = units.iter().any(|auto| {
                auto.state == "seen"
                    && auto.first_seen_at > hands.now - PENDING
                    && !found.iter().any(|release| {
                        release.found.series_id == id && release.found.has(&auto.kind, auto.number)
                    })
            });
            if lost {
                out.push(id);
            }
        }
        Ok(out)
    }

    /// Forgets the waits of rules that rest or are gone.
    async fn keep_waits(
        &self,
        rules: &[Ruled],
        ahead: &[Target],
        mode: Mode,
        db: &Db,
    ) -> Result<(), IpcError> {
        let ids: HashSet<i64> = rules
            .iter()
            .chain(ahead.iter().map(|one| &one.one))
            .map(|one| one.rule.series_id)
            .collect();
        let waiting: HashSet<i64> = self.waits.lock().keys().map(|(id, _)| *id).collect();
        for id in waiting {
            if !ids.contains(&id) && mode_of(db, id).await.is_ok_and(|one| one != mode) {
                continue;
            }
            if !ids.contains(&id) {
                self.waits.lock().retain(|(one, _), _| *one != id);
            }
        }
        Ok(())
    }

    /// Looks at the releases of one series. Answers with how many downloads were added, and whether the disk is full.
    async fn look_at(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        one: &Ruled,
        base: &ReleasePrefs,
        all: &[&Candidate],
    ) -> Result<(usize, bool), IpcError> {
        let id = one.rule.series_id;
        dates::keep(hands.db, id, all, hands.now).await?;
        delays::keep(hands.db, id, all, hands.now).await?;
        let want = wanted(&one.rule, base);
        let mut facts = facts::facts(hands.db, mode, id, &want, hands.means.prefer_volumes).await?;
        let floor = facts::volume_floor(&facts, one, all);
        facts.volumes_from = floor + 0.01;
        facts.start = match one.rule.start_from {
            Some(from) => from,
            None => {
                let from = facts::floor(hands.db, mode, one, all).await? + 0.01;
                if let Some(rule) = one.id {
                    store::begin_at(hands.db, rule, from).await?;
                }
                from
            }
        };
        if facts.only_volumes && one.rule.start_from.is_some() {
            facts.volumes_from = facts.start;
        }
        if let By::Ahead(units) = &one.by {
            facts.volumes_from = 0.0;
            began_when_out(&mut facts, units, all);
            facts.only = Some(units.clone());
        }
        let thought = plan::think(mode, &facts, &want, all, hands.now);
        store::first_seen(hands.db, id, thought.seen.clone(), hands.now).await?;
        {
            let mut waits = self.waits.lock();
            // The others of the series are not looked at now.
            waits.retain(|(series, unit), _| {
                *series != id
                    || match &one.by {
                        By::Ahead(units) => !units.contains(unit),
                        _ => f64::from_bits(unit.1) < facts.start,
                    }
            });
            for verdict in &thought.verdicts {
                if let Some(until) = verdict.until {
                    waits.insert((id, key(&verdict.unit.0, verdict.unit.1)), until);
                }
            }
        }
        let notes = thought
            .verdicts
            .iter()
            // What came out before the rule is no news, and neither is what waits for the user or was let go.
            .filter(|verdict| !matches!(verdict.reason, "before_start" | "waiting" | "refused"))
            // Every old season of it is no news either.
            .filter(|verdict| !matches!(one.by, By::Ahead(_)) || verdict.one.found.is_one())
            .map(|verdict| {
                note_of(
                    mode,
                    one,
                    verdict.one,
                    verdict.unit.clone(),
                    verdict.decision,
                    verdict.reason,
                )
            })
            .collect();
        store::note(hands.db, notes, hands.now).await?;

        let news = thought.plans.iter().filter(|plan| plan.upgrade.is_none());
        let too_many = news.count() > plan::MOST_AT_ONCE && !matches!(one.by, By::Ahead(_));
        let first = match &one.by {
            By::Groups { ask, .. } => *ask,
            _ => None,
        };
        let mut queued = 0;
        for plan in &thought.plans {
            let asks = match plan.upgrade {
                None if first.is_some() => first,
                None if too_many => Some("too_many"),
                None if !hands.means.auto_grab => Some("auto_off"),
                // The one that is there is good enough to ask nothing.
                Some(_) if !hands.means.auto_grab => continue,
                _ => None,
            };
            if let Some(reason) = asks {
                if let Some(best) = plan.options.first() {
                    self.ask_user(hands, mode, one, plan, best, reason).await?;
                }
                continue;
            }
            let took = self.take(hands, mode, one, plan).await?;
            self.joins(hands, mode, one, took).await?;
            match took {
                Took::Yes => queued += 1,
                Took::NoSpace => return Ok((queued, true)),
                Took::No | Took::Asked => {}
            }
        }
        Ok((queued, false))
    }

    /// What the Safety Check held back after it was downloaded: the next best one is tried, or the user is asked. Answers
    /// whether there was any.
    async fn held_after(&self, hands: &Hands<'_>, mode: Mode) -> Result<bool, IpcError> {
        let refused = store::refused(hands.db, mode).await?;
        for one in &refused {
            let unit = (one.kind.clone(), one.number);
            let note = |decision, reason: &str| Note {
                mode,
                origin: Origin::of(&one.picked_by).unwrap_or(Origin::Rule),
                rule_id: one.rule_id,
                group_id: one.group_id,
                series_id: Some(one.series_id),
                unit: Some(unit.clone()),
                source_id: one.source_id.clone(),
                infohash: Some(one.infohash.clone()),
                group: one.release_group.clone(),
                title: one.title.clone(),
                decision,
                reason: reason.into(),
                published_at: None,
            };
            let mut notes = vec![note(Decision::Hold, "check_failed")];
            // A better version that is not: the one before it is still there.
            let state = if one.has_file {
                "taken"
            } else if one.tries + 1 >= MOST_TRIES {
                notes.push(note(Decision::Ask, "held_back"));
                "waiting"
            } else {
                "seen"
            };
            store::put_back(
                hands.db,
                one.series_id,
                vec![unit.clone()],
                state,
                !one.has_file,
            )
            .await?;
            store::note(hands.db, notes, hands.now).await?;
        }
        Ok(!refused.is_empty())
    }

    /// The releases with the names of a rule, from its own sources, or from those behind them while they do not answer.
    async fn search(
        &self,
        hands: &Hands<'_>,
        mode: Mode,
        book: &Book,
        rule: &FollowRule,
    ) -> Result<(Pool, bool), IpcError> {
        let titles = Titles {
            series_id: Some(rule.series_id),
            queries: book.queries(rule.series_id).to_vec(),
            always: true,
        };
        let hide18 = hands.means.hide18;
        let sources = hands.sources.automatic(hands.db, mode, hide18).await?;
        let now = Standby::load(hands.db, mode, hide18).await?.now(rule);
        let asks = sources
            .into_iter()
            .filter(|source| asks_source(&now, &[source.id().to_string()]))
            .map(|source| (source, None, vec![titles.clone()]))
            .collect();
        let mut answers = ask::ask(hands.sources, hands.db, mode, asks).await?;
        answers.retain(|answer| answer.answered);
        let who: HashSet<String> = answers.iter().map(|one| one.source_id.clone()).collect();
        if standby::is_back(rule, &who) {
            answers.retain(|answer| asks_source(rule, std::slice::from_ref(&answer.source_id)));
        }
        let answered = !answers.is_empty();
        let mut pool = Pool::default();
        let keeps = Keeps {
            mode,
            book,
            groups: &HashSet::new(),
        };
        for answer in answers {
            for hit in answer.hits {
                pool.put(hit, &answer.lang, keeps, hands.now);
            }
        }
        Ok((pool, answered))
    }

    async fn dry_run(
        &self,
        hands: &Hands<'_>,
        rule: FollowRule,
    ) -> Result<Vec<RuleDecision>, IpcError> {
        let id = rule.series_id;
        let mode = mode_of(hands.db, id).await?;
        let (base, _) = store::all_prefs(hands.db, mode).await?;
        let want = wanted(&rule, &base);
        // The others count too: a name that two of them have is not certain.
        let mut named: Vec<FollowRule> = store::rules(hands.db, mode)
            .await?
            .into_iter()
            .map(|one| one.rule)
            .filter(|one| one.series_id != id)
            .collect();
        named.push(rule.clone());
        let book = Book::load(hands.db, mode, &named).await?;
        let (pool, answered) = self.search(hands, mode, &book, &rule).await?;
        if !answered {
            return Err(IpcError::new("no_source", "no source answered"));
        }
        let (found, missed) = pool.read(mode, &book);
        let mine: Vec<&Candidate> = found
            .iter()
            .filter(|one| one.found.series_id == id && plan::is_recent(one, hands.now))
            .collect();
        let facts: Facts =
            facts::facts(hands.db, mode, id, &want, hands.means.prefer_volumes).await?;
        let mut out: Vec<RuleDecision> = plan::would(mode, &facts, &want, &mine, hands.now)
            .into_iter()
            .map(|verdict| RuleDecision {
                id: None,
                origin: Origin::Rule,
                series_id: Some(id),
                unit: Some(UnitName {
                    kind: verdict.unit.0,
                    number: verdict.unit.1,
                }),
                title: verdict.one.hit.title.clone(),
                group: verdict.one.parsed.group.clone(),
                source_id: Some(verdict.one.hit.source_id.clone()),
                decision: verdict.decision,
                reason: verdict.reason.into(),
                until: verdict.until,
                published_at: verdict.one.published(),
                at: hands.now,
            })
            .collect();
        for (_, release, reason) in missed.into_iter().filter(|(series, ..)| *series == id) {
            let published = release.hit.published_unix.map(|at| at * 1000);
            if published.is_some_and(|at| at < hands.now - plan::DRY_DAYS * DAY) {
                continue;
            }
            out.push(RuleDecision {
                id: None,
                origin: Origin::Rule,
                series_id: Some(id),
                unit: None,
                group: release.parsed.group.clone(),
                source_id: Some(release.hit.source_id.clone()),
                title: release.hit.title,
                decision: Decision::Skip,
                reason: reason.into(),
                until: None,
                published_at: published,
                at: hands.now,
            });
        }
        out.sort_by_key(|one| std::cmp::Reverse(one.published_at));
        Ok(out)
    }

    async fn answer(
        &self,
        hands: &Hands<'_>,
        decision_id: i64,
        take: bool,
    ) -> Result<(), IpcError> {
        let gone = || IpcError::new("not_found", "that does not wait any more");
        let kept = store::decision(hands.db, decision_id)
            .await?
            .ok_or_else(gone)?;
        let store::Kept {
            said: asked,
            infohash,
            group_id,
            open,
        } = kept;
        let (Some(id), Some(unit)) = (asked.series_id.filter(|_| open), asked.unit.clone()) else {
            return Err(gone());
        };
        let mode = mode_of(hands.db, id).await?;
        let one = match asked.origin {
            Origin::Rule => store::rule(hands.db, id).await?.ok_or_else(gone)?,
            Origin::Group => {
                let key = asked.group.as_deref().map(group_key);
                let by = By::Groups {
                    ids: key.zip(group_id).into_iter().collect(),
                    ask: None,
                };
                Ruled::without(id, None, by)
            }
            Origin::Prefetch => Ruled::without(id, None, By::Ahead(HashSet::new())),
        };
        let units = vec![(unit.kind.clone(), unit.number)];
        if !take {
            store::put_back(hands.db, id, units.clone(), "refused", false).await?;
            let note = Note {
                mode,
                origin: asked.origin,
                rule_id: one.id,
                group_id,
                series_id: Some(id),
                unit: units.into_iter().next(),
                source_id: asked.source_id,
                infohash,
                group: asked.group,
                title: asked.title,
                decision: Decision::Skip,
                reason: "refused".into(),
                published_at: asked.published_at,
            };
            return store::note(hands.db, vec![note], hands.now).await;
        }
        let mut named: Vec<FollowRule> = store::rules(hands.db, mode)
            .await?
            .into_iter()
            .map(|one| one.rule)
            .collect();
        if named.iter().all(|other| other.series_id != id) {
            named.push(one.rule.clone());
        }
        let book = Book::load(hands.db, mode, &named).await?;
        let is_it = |release: &Candidate| {
            let hash = release.hit.infohash.as_deref();
            release.found.series_id == id
                && (release.hit.title == asked.title
                    || infohash.is_some() && hash == infohash.as_deref())
        };
        let known = {
            let pools = self.pools.lock();
            let found = pools.get(&mode).map(|pool| pool.read(mode, &book).0);
            found.unwrap_or_default().into_iter().find(&is_it)
        };
        let release = match known {
            Some(release) => release,
            // Enten was closed since. Its address was not kept, so it is searched again.
            None => {
                let every = standby::with_backup(&one.rule);
                let (pool, _) = self.search(hands, mode, &book, &every).await?;
                let found = pool.read(mode, &book).0.into_iter().find(&is_it);
                found.ok_or_else(|| IpcError::new("release_gone", "no source has it any more"))?
            }
        };
        // The ones that were asked about for the same release came together.
        let autos = store::auto_units(hands.db, id).await?;
        let units: Vec<(String, f64)> = autos
            .iter()
            .filter(|auto| auto.state == "waiting" && release.found.has(&auto.kind, auto.number))
            .map(|auto| (auto.kind.clone(), auto.number))
            .collect();
        let plan = Plan {
            units: if units.is_empty() {
                vec![(unit.kind, unit.number)]
            } else {
                units
            },
            options: vec![&release],
            upgrade: None,
        };
        // The user looked at it: how often it was tried before does not count.
        store::reset_tries(hands.db, id, plan.units.clone()).await?;
        self.resting.lock().remove(&ask::id_of(&release.hit));
        let took = self.take(hands, mode, &one, &plan).await?;
        self.joins(hands, mode, &one, took).await?;
        if took == Took::Yes {
            return Ok(());
        }
        store::put_back(hands.db, id, plan.units, "waiting", false).await?;
        Err(match took {
            Took::NoSpace => IpcError::new("disk_reserve", "there is not enough space"),
            _ => IpcError::new("not_taken", "that release could not be fetched"),
        })
    }
}
