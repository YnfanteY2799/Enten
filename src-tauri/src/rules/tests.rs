//! One rule at a time, with a clock that stands still, a source that answers from memory and a torrent engine without a
//! network.

use std::collections::HashSet;

use super::judge::{DAY, HOUR, MINUTE};
use super::types::{Audio, Batches, GroupWait};
use super::*;
use crate::db::{self, Priority};
use crate::engine::mock::MockBackend;
use crate::engine::{MetaFile, TorrentMetadata};
use crate::parse::parse;

/// 1 January 2027, 12:00 UTC.
const NOW: i64 = 1_798_804_800_000;
const MKV: &[u8] = &[0x1A, 0x45, 0xDF, 0xA3, 1, 2, 3, 4, 5, 6];
const HOST: &str = "https://a.example";

#[derive(Clone)]
struct Item {
    title: String,
    at: i64,
    trusted: bool,
    remake: bool,
    seeders: u32,
}

fn item(title: &str, at: i64) -> Item {
    Item {
        title: title.into(),
        at,
        trusted: false,
        remake: false,
        seeders: 9,
    }
}

/// Every name has an infohash of its own.
fn hash(title: &str) -> String {
    let mut sum: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in title.bytes() {
        sum = (sum ^ u64::from(byte)).wrapping_mul(0x100_0000_01b3);
    }
    format!("{sum:016x}{sum:016x}{:08x}", sum as u32)
}

fn feed(items: &[Item]) -> String {
    let mut out = String::from(
        r#"<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:nyaa="https://nyaa.si/xmlns/nyaa"><channel><title>A</title>"#,
    );
    for one in items {
        let date = chrono::DateTime::from_timestamp_millis(one.at)
            .unwrap()
            .to_rfc2822();
        let yes = |on: bool| if on { "Yes" } else { "No" };
        out += &format!(
            "<item><title>{}</title><guid>{HOST}/view/{}</guid><pubDate>{date}</pubDate><nyaa:seeders>{}</nyaa:seeders>\
             <nyaa:infoHash>{}</nyaa:infoHash><nyaa:trusted>{}</nyaa:trusted><nyaa:remake>{}</nyaa:remake></item>",
            one.title,
            hash(&one.title),
            one.seeders,
            hash(&one.title),
            yes(one.trusted),
            yes(one.remake),
        );
    }
    out + "</channel></rss>"
}

struct Rig {
    dir: tempfile::TempDir,
    db: Db,
    sources: SourceEngine,
    mock: MockBackend,
    engine: TorrentEngine,
    rules: Rules,
    matcher: SeriesMatcher,
    now: i64,
    auto_grab: bool,
    hide18: bool,
    ready: (usize, usize),
    names: Vec<&'static str>,
}

const SERIES: i64 = 1;

impl Rig {
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let sources = SourceEngine::new().unwrap();
        let mock = MockBackend::default();
        let engine = TorrentEngine::with_mock(mock.clone(), dir.path().to_path_buf());
        let rig = Self {
            dir,
            db,
            sources,
            mock,
            engine,
            rules: Rules::default(),
            matcher: SeriesMatcher::default(),
            now: NOW,
            auto_grab: true,
            hide18: true,
            ready: (0, 0),
            names: vec!["Kage Post", "Kage no Post"],
        };
        rig.source("test.a", HOST).await;
        rig.sql(
            "INSERT INTO series (id, mode, title_romaji, title_english, status, total_units, created_at, updated_at) \
               VALUES (1, 'anime', 'Kage no Post', 'Kage Post', 'RELEASING', 24, 0, 0);",
        )
        .await;
        rig
    }

    async fn source(&self, id: &str, base: &str) {
        let manifest = serde_json::json!({
            "schema": 1, "id": id, "name": id, "version": "1.0.0", "mode": "both", "lang": "en", "type": "rss",
            "endpoints": { "base": base, "search": format!("{base}/?q={{query}}") },
            "permissions": { "hosts": [url::Url::parse(base).unwrap().host_str().unwrap()] },
            "capabilities": ["search", "rss", "infohash", "seeders", "trusted"],
            "categories": [
                { "id": "a", "label": "Anime", "mode": "anime", "default": true },
                { "id": "m", "label": "Manga", "mode": "manga", "default": true }
            ],
            "limits": { "rps": 5.0, "timeoutMs": 2000, "cacheSec": 0 }
        });
        let path = self.dir.path().join(format!("{id}.json"));
        std::fs::write(&path, manifest.to_string()).unwrap();
        self.sources
            .import_manifest(&self.db, path.to_str().unwrap(), None)
            .await
            .unwrap();
    }

    async fn sql(&self, sql: &str) {
        let sql = sql.to_string();
        self.db
            .write(Priority::User, move |conn| {
                Box::pin(async move {
                    sqlx::raw_sql(sqlx::AssertSqlSafe(sql))
                        .execute(conn)
                        .await?;
                    Ok(())
                })
            })
            .await
            .unwrap();
    }

    async fn one<T>(&self, sql: &'static str) -> T
    where
        T: Send + Unpin + for<'r> sqlx::Decode<'r, sqlx::Sqlite> + sqlx::Type<sqlx::Sqlite>,
    {
        sqlx::query_scalar(sql)
            .fetch_one(&self.db.reader)
            .await
            .unwrap()
    }

    /// The newest page, and what a search for a name finds, are these.
    fn lists(&self, items: &[Item]) {
        self.lists_at(HOST, items, items);
    }

    fn lists_at(&self, base: &str, page: &[Item], found: &[Item]) {
        let http = self.sources.http();
        http.set_fixture(&format!("{base}/?q="), feed(page));
        for name in &self.names {
            let query: String = url::form_urlencoded::byte_serialize(name.as_bytes()).collect();
            for query in [query.clone(), query.replace('+', "%20")] {
                http.set_fixture(&format!("{base}/?q={query}"), feed(found));
            }
        }
        for one in page.iter().chain(found) {
            self.holds(&one.title, &[&format!("{}.mkv", one.title)]);
        }
    }

    /// What is inside a release.
    fn holds(&self, title: &str, files: &[&str]) {
        let hash = hash(title);
        self.mock.add_magnet(
            &format!("magnet:?xt=urn:btih:{hash}"),
            TorrentMetadata {
                infohash: hash.clone(),
                name: title.into(),
                total_bytes: 10 * files.len() as i64,
                files: files
                    .iter()
                    .enumerate()
                    .map(|(index, path)| MetaFile {
                        index: index as u32,
                        path: (*path).into(),
                        size_bytes: 10,
                        selected: true,
                    })
                    .collect(),
                private: false,
            },
        );
    }

    fn hands(&self) -> Hands<'_> {
        Hands {
            app: None,
            db: &self.db,
            sources: &self.sources,
            engine: &self.engine,
            matcher: Some(&self.matcher),
            means: Means {
                hide18: self.hide18,
                auto_grab: self.auto_grab,
                max_active: 9,
                prefer_volumes: false,
                ready: self.ready,
                app_data: self.dir.path().to_path_buf(),
            },
            now: self.now,
        }
    }

    async fn follow(&self, change: impl FnOnce(&mut FollowRule)) -> FollowRule {
        let mut rule = rule(SERIES);
        change(&mut rule);
        let saved = save(&self.db, rule).await.unwrap();
        // Made now, by the clock that stands still.
        self.sql(&format!(
            "UPDATE follow_rules SET created_at = {}",
            self.now
        ))
        .await;
        saved
    }

    async fn look(&self) -> Looked {
        self.look_for(Mode::Anime).await
    }

    async fn look_for(&self, mode: Mode) -> Looked {
        self.rules
            .look(&self.hands(), mode, &HashSet::new())
            .await
            .unwrap()
    }

    /// The names of what was added, in order.
    async fn got(&self) -> Vec<String> {
        sqlx::query_scalar("SELECT name FROM torrents ORDER BY id")
            .fetch_all(&self.db.reader)
            .await
            .unwrap()
    }

    /// The decisions as `decision reason: title`, the newest first.
    async fn said(&self) -> Vec<String> {
        let log = store::log(&self.db, Mode::Anime, None, None, true)
            .await
            .unwrap();
        log.iter()
            .map(|one| format!("{} {}: {}", one.decision.as_str(), one.reason, one.title))
            .collect()
    }

    async fn state(&self, number: f64) -> String {
        let units = store::auto_units(&self.db, SERIES).await.unwrap();
        let found = units.into_iter().find(|unit| unit.number == number);
        found.map(|unit| unit.state).unwrap_or_default()
    }

    /// Enten is closed and started again.
    fn restart(&mut self) {
        self.rules = Rules::default();
    }

    async fn finish(&self, title: &str, bytes: &[u8]) {
        let id: i64 = sqlx::query_scalar("SELECT id FROM torrents WHERE infohash = ?1")
            .bind(hash(title))
            .fetch_one(&self.db.reader)
            .await
            .unwrap();
        self.engine.finish(&self.db, id, bytes).await;
    }
}

fn rule(series_id: i64) -> FollowRule {
    FollowRule {
        series_id,
        enabled: true,
        names: Vec::new(),
        source_ids: Vec::new(),
        backup_source_ids: Vec::new(),
        start_from: None,
        prefs: None,
    }
}

fn groups(list: &[(&str, i64)]) -> Vec<GroupWait> {
    list.iter()
        .map(|(name, after_min)| GroupWait {
            name: (*name).into(),
            after_min: *after_min,
        })
        .collect()
}

fn asking(change: impl FnOnce(&mut ReleasePrefs)) -> Option<ReleasePrefs> {
    let mut prefs = ReleasePrefs::plain(Mode::Anime);
    change(&mut prefs);
    Some(prefs)
}

mod ahead;
mod groups;
mod signs;
mod standby;

const EP4: &str = "[Aki] Kage Post - 04 (1080p)";
const EP5: &str = "[Aki] Kage Post - 05 (1080p)";
const EP5_OTHER: &str = "[Haru] Kage Post - 05 (1080p)";

#[tokio::test]
async fn a_new_rule_takes_what_comes_out_from_now_on_and_only_once() {
    let mut rig = Rig::new().await;
    rig.follow(|_| {}).await;
    let on_shelf: i64 = rig.one("SELECT COUNT(*) FROM library_items").await;
    assert_eq!(on_shelf, 1, "a followed series is in the library");

    rig.lists(&[
        item("[Aki] Kage Post - 03 (1080p)", NOW - 9 * DAY),
        item(EP4, NOW - 2 * DAY),
    ]);
    assert_eq!(rig.look().await.queued, 0);
    assert!(rig.got().await.is_empty());
    let shown = get(&rig.db, SERIES).await.unwrap().unwrap();
    assert_eq!(shown.start_from, Some(5.0), "from episode 5");

    rig.now += HOUR;
    rig.lists(&[
        item(EP5_OTHER, NOW + 40 * MINUTE),
        item(EP5, NOW + 30 * MINUTE),
        item(EP4, NOW - 2 * DAY),
    ]);
    assert_eq!(rig.look().await.queued, 1);
    let got = rig.got().await;
    assert_eq!(got.len(), 1);
    let (by, of): (String, i64) = sqlx::query_as(
        "SELECT picked_by, rule_id FROM torrents JOIN follow_rules fr ON fr.id = rule_id",
    )
    .fetch_one(&rig.db.reader)
    .await
    .unwrap();
    assert_eq!((by.as_str(), of), ("rule", 1));

    // Not with the next look, not after a restart, and not when the user takes it out.
    assert_eq!(rig.look().await.queued, 0);
    rig.restart();
    assert_eq!(rig.look().await.queued, 0);
    let id: i64 = rig.one("SELECT id FROM torrents").await;
    rig.engine.remove(None, &rig.db, 9, id, true).await.unwrap();
    rig.restart();
    assert_eq!(rig.look().await.queued, 0);
    assert!(rig.got().await.is_empty());
}

#[tokio::test]
async fn an_episode_waits_for_the_better_group_also_over_a_restart() {
    let mut rig = Rig::new().await;
    rig.follow(|rule| {
        rule.start_from = Some(5.0);
        rule.prefs = asking(|prefs| {
            prefs.groups = groups(&[("Mitsu", 0), ("Haru", 30), ("*trusted", 360)]);
        });
    })
    .await;
    // Whoever made it, the time begins with the first one.
    rig.lists(&[item(EP5, NOW)]);
    rig.look().await;
    assert_eq!(rig.state(5.0).await, "seen");
    assert_eq!(rig.said().await, [format!("skip group: {EP5}")]);

    rig.now += 10 * MINUTE;
    rig.lists(&[item(EP5_OTHER, rig.now), item(EP5, NOW)]);
    assert_eq!(rig.look().await.queued, 0);
    let log = rig
        .rules
        .log(&rig.db, Mode::Anime, Some(SERIES), None, true)
        .await
        .unwrap();
    assert_eq!(log[0].decision, Decision::Wait);
    assert_eq!(log[0].until, Some(NOW + 30 * MINUTE));

    rig.restart();
    rig.now = NOW + 29 * MINUTE;
    assert_eq!(rig.look().await.queued, 0);
    rig.now = NOW + 30 * MINUTE;
    assert_eq!(rig.look().await.queued, 1);
    assert_eq!(rig.got().await, [EP5_OTHER]);
}

#[tokio::test]
async fn after_a_restart_every_rule_that_waits_is_asked_by_name() {
    let mut rig = Rig::new().await;
    rig.names.push("Yoru Cafe");
    rig.sql(
        "INSERT INTO series (id, mode, title_romaji, status, total_units, created_at, updated_at) \
           VALUES (2, 'anime', 'Yoru Cafe', 'RELEASING', 12, 0, 0);",
    )
    .await;
    let only_haru = asking(|prefs| prefs.groups = groups(&[("Haru", 0)]));
    let mut other = rule(2);
    (other.start_from, other.prefs) = (Some(5.0), only_haru.clone());
    save(&rig.db, other).await.unwrap();
    rig.follow(|rule| (rule.start_from, rule.prefs) = (Some(5.0), only_haru))
        .await;
    rig.lists(&[item(EP5, NOW), item("[Aki] Yoru Cafe - 05 (1080p)", NOW)]);
    assert_eq!(rig.look().await.queued, 0);

    // The wanted group is not on the newest page, and the page goes back to the last look: only a search for the
    // name of a series finds its own.
    let (ours, theirs) = (EP5_OTHER, "[Haru] Yoru Cafe - 05 (1080p)");
    let page = [item("[Aki] Hoshi no Uta - 01 (1080p)", NOW)];
    rig.now += 10 * MINUTE;
    rig.names = vec!["Kage Post", "Kage no Post"];
    rig.lists_at(HOST, &page, &[item(ours, rig.now)]);
    rig.names = vec!["Yoru Cafe"];
    rig.lists_at(HOST, &page, &[item(theirs, rig.now)]);
    // While the first ones are in memory, nobody asks by name.
    assert_eq!(rig.look().await.queued, 0);
    rig.restart();
    assert_eq!(rig.look().await.queued, 2, "{:?}", rig.said().await);
    let mut got = rig.got().await;
    got.sort();
    assert_eq!(got, [ours, theirs]);
}

#[tokio::test]
async fn what_waits_is_read_for_all_the_rules_at_once() {
    let rig = Rig::new().await;
    rig.sql(
        "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (2, 'anime', 'B', 0, 0), (3, 'anime', 'C', 0, 0); \
         INSERT INTO auto_units (series_id, kind, number, first_seen_at, state) VALUES \
           (1, 'episode', 4, 50, 'seen'), (1, 'episode', 5, 100, 'seen'), (1, 'episode', 6, 100, 'taken'), \
           (2, 'episode', 1, 100, 'seen'), (3, 'episode', 9, 100, 'seen');",
    )
    .await;
    // Not what was seen too long ago, what was taken, or what is of a series that was not asked about.
    let waiting = store::seen_since(&rig.db, &[1, 2], 50).await.unwrap();
    let mut waiting: Vec<(i64, f64)> = waiting
        .iter()
        .map(|unit| (unit.series_id, unit.number))
        .collect();
    waiting.sort_by(|a, b| a.partial_cmp(b).unwrap());
    assert_eq!(waiting, [(1, 5.0), (2, 1.0)]);
    let nobody = store::seen_since(&rig.db, &[], 0).await.unwrap();
    assert!(nobody.is_empty());
}

#[tokio::test]
async fn the_first_group_is_taken_at_once() {
    let rig = Rig::new().await;
    rig.follow(|rule| {
        rule.start_from = Some(5.0);
        rule.prefs = asking(|prefs| prefs.groups = groups(&[("Haru", 0), ("*any", 60)]));
    })
    .await;
    rig.lists(&[item(EP5, NOW), item(EP5_OTHER, NOW)]);
    rig.look().await;
    assert_eq!(rig.got().await, [EP5_OTHER]);
}

#[tokio::test]
async fn more_than_five_at_once_wait_for_the_user() {
    let mut rig = Rig::new().await;
    rig.follow(|rule| rule.start_from = Some(1.0)).await;
    let six: Vec<Item> = (1..=6)
        .map(|n| item(&format!("[Aki] Kage Post - {n:02} (1080p)"), NOW))
        .collect();
    rig.lists(&six);
    let looked = rig.look().await;
    assert_eq!((looked.queued, looked.waiting), (0, 6));
    assert!(
        rig.said()
            .await
            .iter()
            .all(|one| one.starts_with("ask too_many"))
    );
    // Asked once.
    rig.look().await;
    assert_eq!(rig.said().await.len(), 6);

    // Yes to one, no to another, and neither is asked again.
    let log = store::log(&rig.db, Mode::Anime, Some(SERIES), None, true)
        .await
        .unwrap();
    let ask = |number: f64| {
        let is_it =
            |one: &&RuleDecision| one.unit.as_ref().is_some_and(|unit| unit.number == number);
        log.iter().find(is_it).unwrap().id.unwrap()
    };
    rig.restart();
    rig.rules
        .answer(&rig.hands(), ask(1.0), true)
        .await
        .unwrap();
    rig.rules
        .answer(&rig.hands(), ask(2.0), false)
        .await
        .unwrap();
    assert_eq!(rig.got().await, ["[Aki] Kage Post - 01 (1080p)"]);
    assert_eq!(rig.state(2.0).await, "refused");
    let again = rig.rules.answer(&rig.hands(), ask(2.0), true).await;
    assert_eq!(again.unwrap_err().code, "not_found");
    rig.now += HOUR;
    assert_eq!(rig.look().await.waiting, 4);
    assert_eq!(rig.got().await.len(), 1);
}

#[tokio::test]
async fn without_auto_grab_everything_waits() {
    let mut rig = Rig::new().await;
    rig.auto_grab = false;
    rig.follow(|rule| rule.start_from = Some(5.0)).await;
    rig.lists(&[item(EP5, NOW)]);
    let looked = rig.look().await;
    assert_eq!((looked.queued, looked.waiting), (0, 1));
    assert_eq!(rig.said().await, [format!("ask auto_off: {EP5}")]);
}

#[tokio::test]
async fn a_refused_release_is_followed_by_the_next_best_and_the_third_asks() {
    let rig = Rig::new().await;
    rig.follow(|rule| rule.start_from = Some(5.0)).await;
    let bad: Vec<Item> = ["Aki", "Haru", "Mitsu", "Yoru"]
        .iter()
        .zip([40, 30, 20, 10])
        .map(|(group, seeders)| Item {
            seeders,
            ..item(&format!("[{group}] Kage Post - 05 (1080p)"), NOW)
        })
        .collect();
    rig.lists(&bad);
    for one in &bad[..3] {
        rig.holds(
            &one.title,
            &[&format!("{}.mkv", one.title), "Kage Post - 05.mkv.exe"],
        );
    }
    let looked = rig.look().await;
    assert_eq!((looked.queued, looked.waiting), (0, 1));
    assert!(rig.got().await.is_empty(), "{:?}", rig.said().await);
    let said = rig.said().await;
    assert!(said[0].starts_with("ask held_back"), "{said:?}");
    assert_eq!(said.iter().filter(|one| one.starts_with("hold")).count(), 3);

    // A yes does not get past the check either. It goes on waiting, and the question stays the newest word on it.
    let ask = store::log(&rig.db, Mode::Anime, None, None, true)
        .await
        .unwrap()[0]
        .id
        .unwrap();
    let answer = rig.rules.answer(&rig.hands(), ask, true).await;
    assert_eq!(answer.unwrap_err().code, "not_taken");
    assert!(rig.got().await.is_empty());
    assert_eq!(rig.state(5.0).await, "waiting");
    assert!(rig.said().await[0].starts_with("ask held_back"));

    // The user got one by hand: there is nothing to ask any more.
    rig.sql(
        "INSERT INTO torrents (infohash, name, mode, state, save_path, size_bytes, added_at, series_id) \
           VALUES ('aa', '[Yoru] Kage Post - 05 (1080p)', 'anime', 'downloading', '', 1, 0, 1); \
         INSERT INTO torrent_files (torrent_id, index_in_torrent, relative_path, size_bytes, selected) \
           VALUES (last_insert_rowid(), 0, '[Yoru] Kage Post - 05 (1080p).mkv', 1, 1);",
    )
    .await;
    assert_eq!(rig.look().await.waiting, 0);
}

#[tokio::test]
async fn what_fails_the_check_after_the_download_is_replaced_and_never_fetched_again() {
    let mut rig = Rig::new().await;
    rig.follow(|rule| rule.start_from = Some(5.0)).await;
    let first = Item {
        seeders: 90,
        ..item(EP5, NOW)
    };
    rig.lists(&[first, item(EP5_OTHER, NOW)]);
    rig.look().await;
    assert_eq!(rig.got().await, [EP5]);
    // A program with the name of a video. The level is Off, and it counts as Balanced.
    rig.finish(EP5, b"MZ\x90\x00 this is a program").await;
    let error: Option<String> = rig.one("SELECT error FROM torrents").await;
    assert!(error.is_some_and(|error| error.starts_with("safety:")));

    rig.now += 15 * MINUTE;
    rig.look().await;
    assert_eq!(rig.got().await, [EP5, EP5_OTHER]);
    let known: i64 = rig
        .one("SELECT COUNT(*) FROM safety_known WHERE infohash IS NOT NULL")
        .await;
    assert_eq!(known, 1);
    rig.look().await;
    assert_eq!(rig.got().await.len(), 2);
}

#[tokio::test]
async fn a_corrected_version_replaces_the_first_one_once() {
    let mut rig = Rig::new().await;
    let two = "[Aki] Kage Post - 05v2 (1080p)";
    let three = "[Aki] Kage Post - 05v3 (1080p)";
    rig.follow(|rule| rule.start_from = Some(5.0)).await;
    rig.lists(&[item(EP5, NOW)]);
    rig.look().await;
    rig.finish(EP5, MKV).await;

    rig.now += 2 * HOUR;
    rig.lists(&[item(two, rig.now), item(EP5, NOW)]);
    rig.look().await;
    assert_eq!(rig.got().await, [EP5, two]);
    assert!(rig.said().await[0].starts_with("upgrade v2"));
    // Nothing goes before the new one is filed.
    assert!(better::outdated(&rig.db).await.unwrap().is_empty());
    rig.finish(two, MKV).await;
    let old: Vec<i64> = better::outdated(&rig.db).await.unwrap();
    assert_eq!(old.len(), 1);
    let of: String = sqlx::query_scalar(
        "SELECT t.name FROM files f JOIN torrents t ON t.id = f.torrent_id WHERE f.id = ?1",
    )
    .bind(old[0])
    .fetch_one(&rig.db.reader)
    .await
    .unwrap();
    assert_eq!(of, EP5);

    rig.now += HOUR;
    rig.lists(&[item(three, rig.now), item(two, NOW), item(EP5, NOW)]);
    rig.look().await;
    assert_eq!(rig.got().await.len(), 2, "once for each episode and kind");

    // What was begun is not replaced.
    rig.sql("INSERT INTO progress (unit_id, fraction, completed, updated_at) SELECT unit_id, 0.2, 0, 0 FROM files LIMIT 1")
        .await;
    assert!(better::outdated(&rig.db).await.unwrap().is_empty());
}

#[tokio::test]
async fn a_better_group_comes_only_within_the_hours() {
    for (later, expected) in [(HOUR, 2), (7 * HOUR, 1)] {
        let mut rig = Rig::new().await;
        rig.follow(|rule| {
            rule.start_from = Some(5.0);
            rule.prefs = asking(|prefs| prefs.groups = groups(&[("Haru", 0), ("*any", 0)]));
        })
        .await;
        rig.lists(&[item(EP5, NOW)]);
        rig.look().await;
        rig.now += later;
        rig.lists(&[item(EP5_OTHER, rig.now), item(EP5, NOW)]);
        rig.look().await;
        assert_eq!(rig.got().await.len(), expected);
    }
}

#[tokio::test]
async fn what_is_here_or_passed_over_is_not_taken() {
    let rig = Rig::new().await;
    rig.sql(
        "INSERT INTO units (id, series_id, kind, number, marker) VALUES (5, 1, 'episode', 5, NULL), (6, 1, 'episode', 6, 'filler'), \
           (7, 1, 'episode', 7, NULL), (8, 1, 'episode', 8, NULL); \
         INSERT INTO files (path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES ('C:/x/5.mkv', 1, 0, 1, 5, 0); \
         INSERT INTO progress (unit_id, fraction, completed, updated_at) VALUES (7, 1, 1, 0); \
         INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES ('filler.skip', '1', 0);",
    )
    .await;
    rig.follow(|rule| rule.start_from = Some(5.0)).await;
    let mut all: Vec<Item> = (5..=8)
        .map(|n| item(&format!("[Aki] Kage Post - {n:02} (1080p)"), NOW))
        .collect();
    all.push(Item {
        remake: true,
        ..item("[Bad] Kage Post - 09 (1080p)", NOW)
    });
    // By hand, and on its way.
    let by_hand = "[Haru] Kage Post - 10 (720p)";
    all.push(item("[Aki] Kage Post - 10 (1080p)", NOW));
    rig.lists(&all);
    rig.holds(by_hand, &[&format!("{by_hand}.mkv")]);
    let magnet = format!("magnet:?xt=urn:btih:{}", hash(by_hand));
    let purpose = crate::engine::Purpose {
        series_id: Some(SERIES),
        ..Default::default()
    };
    rig.engine
        .add(None, &rig.db, 9, Some(magnet), None, None, purpose)
        .await
        .unwrap();
    rig.look().await;
    assert_eq!(rig.got().await, [by_hand, "[Aki] Kage Post - 08 (1080p)"]);
    let said = rig.said().await.join("\n");
    for reason in [
        "skip on_disk: [Aki] Kage Post - 05",
        "skip filler: [Aki] Kage Post - 06",
        "skip watched: [Aki] Kage Post - 07",
        "skip remake: [Bad] Kage Post - 09",
        "skip in_queue: [Aki] Kage Post - 10",
    ] {
        assert!(said.contains(reason), "{reason} is not in\n{said}");
    }
}

/// Episode `number` of the second season is what the user follows. The first one has 24.
async fn second_season(rig: &Rig, known: bool) {
    rig.sql(
        "UPDATE series SET status = 'FINISHED'; \
         INSERT INTO series (id, mode, title_romaji, title_english, status, total_units, created_at, updated_at) \
           VALUES (2, 'anime', 'Kage no Post 2nd Season', 'Kage Post Season 2', 'RELEASING', 12, 0, 0); \
         INSERT INTO series_external_ids (series_id, provider, mode, external_id, origin) \
           VALUES (1, 'anilist', 'anime', '11', 'provider'), (2, 'anilist', 'anime', '12', 'provider');",
    )
    .await;
    if known {
        rig.sql(
            r#"INSERT INTO relation_nodes (anilist_id, mode, media, asked_at) VALUES
                 (11, 'anime', '{"id":11,"title":{"romaji":"Kage no Post"},"format":"TV","episodes":24}', 1),
                 (12, 'anime', '{"id":12,"title":{"romaji":"Kage no Post 2nd Season"},"format":"TV","episodes":12}', 1);
               INSERT INTO relation_edges (from_anilist_id, to_anilist_id, relation_type) VALUES (12, 11, 'PREQUEL'), (11, 12, 'SEQUEL');"#,
        )
        .await;
    }
    let mut second = rule(2);
    second.start_from = Some(5.0);
    save(&rig.db, second).await.unwrap();
}

#[tokio::test]
async fn an_absolute_number_is_the_episode_of_its_season_and_is_filed_as_that() {
    let rig = Rig::new().await;
    second_season(&rig, true).await;
    let absolute = "[Aki] Kage Post - 29 (1080p)";
    let named = "[Haru] Kage Post S2 - 06 (1080p)";
    rig.lists(&[
        item(absolute, NOW),
        item(named, NOW),
        // Of the first season.
        item("[Aki] Kage Post - 07 (1080p)", NOW),
        item("[Aki] Kage Post S1 - 08 (1080p)", NOW),
        // There is no such episode.
        item("[Aki] Kage Post S2 - 40 (1080p)", NOW),
    ]);
    rig.look().await;
    let mut got = rig.got().await;
    got.sort();
    assert_eq!(got, [absolute, named], "{:?}", rig.said().await);
    let coming = crate::library::units_coming(&rig.db, 2).await.unwrap();
    assert_eq!(coming, [("episode", 5.0, 5.0), ("episode", 6.0, 6.0)]);
    rig.finish(absolute, MKV).await;
    let filed: (i64, f64) = sqlx::query_as(
        "SELECT u.series_id, u.number FROM files f JOIN units u ON u.id = f.unit_id",
    )
    .fetch_one(&rig.db.reader)
    .await
    .unwrap();
    assert_eq!(filed, (2, 5.0));
    let path: String = rig.one("SELECT path FROM files").await;
    assert!(path.contains("S02E05"), "{path}");
}

#[tokio::test]
async fn an_absolute_number_is_not_guessed() {
    let rig = Rig::new().await;
    second_season(&rig, false).await;
    rig.lists(&[
        item("[Aki] Kage Post - 29 (1080p)", NOW),
        item("[Aki] Kage Post S2 - 05 (1080p)", NOW),
    ]);
    rig.look().await;
    assert_eq!(rig.got().await, ["[Aki] Kage Post S2 - 05 (1080p)"]);
    let said = rig.said().await.join("\n");
    assert!(
        said.contains("skip not_sure: [Aki] Kage Post - 29"),
        "{said}"
    );
}

#[tokio::test]
async fn an_absolute_number_counts_every_season_before_for_each_rule() {
    let rig = Rig::new().await;
    second_season(&rig, true).await;
    // A third season, and a film between it and the second that counts for nothing.
    rig.sql(
        r#"INSERT INTO series (id, mode, title_romaji, title_english, status, total_units, created_at, updated_at)
             VALUES (3, 'anime', 'Kage no Post 3rd Season', 'Kage Post Season 3', 'RELEASING', 12, 0, 0);
           INSERT INTO series_external_ids (series_id, provider, mode, external_id, origin)
             VALUES (3, 'anilist', 'anime', '13', 'provider');
           INSERT INTO relation_nodes (anilist_id, mode, media, asked_at) VALUES
             (13, 'anime', '{"id":13,"title":{"romaji":"Kage no Post 3rd Season"},"format":"TV","episodes":12}', 1),
             (20, 'anime', '{"id":20,"title":{"romaji":"Kage no Post: The Letter"},"format":"MOVIE","episodes":1}', 1);
           INSERT INTO relation_edges (from_anilist_id, to_anilist_id, relation_type) VALUES
             (13, 20, 'PREQUEL'), (20, 13, 'SEQUEL'), (20, 12, 'PREQUEL'), (12, 20, 'SEQUEL');"#,
    )
    .await;
    let mut third = rule(3);
    third.start_from = Some(5.0);
    save(&rig.db, third).await.unwrap();
    // 24 before the second season, and 36 before the third.
    let (of_second, of_third) = (
        "[Aki] Kage Post - 29 (1080p)",
        "[Aki] Kage Post - 41 (1080p)",
    );
    rig.lists(&[item(of_second, NOW), item(of_third, NOW)]);
    rig.look().await;
    let mut got = rig.got().await;
    got.sort();
    assert_eq!(got, [of_second, of_third], "{:?}", rig.said().await);
    for series in [2, 3] {
        let coming = crate::library::units_coming(&rig.db, series).await.unwrap();
        assert_eq!(coming, [("episode", 5.0, 5.0)], "{series}");
    }
}

#[tokio::test]
async fn seasons_that_were_put_together_count_on() {
    let rig = Rig::new().await;
    second_season(&rig, false).await;
    rig.sql(
        "INSERT INTO series_parts (kind, from_id, into_id, unit, first, shift, shift_volumes, shift_specials, created_at) \
           VALUES ('merge', 2, 1, 'episode', 1, 24, 0, 0, 0); \
         UPDATE series SET total_units = 36, status = 'RELEASING' WHERE id = 1; \
         UPDATE follow_rules SET deleted_at = 1; UPDATE library_items SET deleted_at = 1 WHERE series_id = 2;",
    )
    .await;
    rig.follow(|rule| rule.start_from = Some(29.0)).await;
    let part = "[Aki] Kage Post S2 - 05 (1080p)";
    let whole = "[Haru] Kage Post - 29 (1080p)";
    rig.lists(&[
        item(part, NOW),
        item(whole, NOW),
        item("[Aki] Kage Post - 30 (1080p)", NOW),
    ]);
    rig.look().await;
    assert_eq!(
        rig.got().await.len(),
        2,
        "05 of the second and 29 are the same one"
    );
    let first = rig.got().await[0].clone();
    rig.finish(&first, MKV).await;
    let filed: (i64, f64) = sqlx::query_as(
        "SELECT u.series_id, u.number FROM files f JOIN units u ON u.id = f.unit_id",
    )
    .fetch_one(&rig.db.reader)
    .await
    .unwrap();
    assert_eq!(filed, (1, 29.0), "{first}");
}

#[tokio::test]
async fn a_name_that_two_series_have_is_not_certain_until_the_user_says_so() {
    let rig = Rig::new().await;
    rig.sql(
        "INSERT INTO series (id, mode, title_romaji, status, total_units, created_at, updated_at) \
           VALUES (3, 'anime', 'Kage Post', 'RELEASING', 24, 0, 0); \
         INSERT INTO library_items (series_id, added_at, updated_at) VALUES (3, 0, 0);",
    )
    .await;
    rig.follow(|rule| rule.start_from = Some(5.0)).await;
    rig.lists(&[item(EP5, NOW)]);
    rig.look().await;
    assert_eq!(rig.said().await, [format!("skip not_sure: {EP5}")]);
    rig.sql("INSERT INTO series_aliases (normalized, series_id, source) VALUES ('kage post', 1, 'user')")
        .await;
    rig.look().await;
    assert_eq!(rig.got().await, [EP5]);

    // And the other way round.
    let other = Rig::new().await;
    other
        .sql(
            "INSERT INTO series (id, mode, title_romaji, status, created_at, updated_at) VALUES (3, 'anime', 'Other', 'RELEASING', 0, 0); \
             INSERT INTO series_aliases (normalized, series_id, source) VALUES ('kage post', 3, 'user');",
        )
        .await;
    other.follow(|rule| rule.start_from = Some(5.0)).await;
    other.lists(&[item(EP5, NOW)]);
    other.look().await;
    assert!(other.got().await.is_empty());
}

#[tokio::test]
async fn a_name_that_lies_about_what_is_inside_is_not_taken() {
    let rig = Rig::new().await;
    rig.follow(|rule| rule.start_from = Some(5.0)).await;
    rig.lists(&[item(EP5, NOW)]);
    rig.holds(EP5, &["[Aki] Something Else - 11 (1080p).mkv"]);
    assert_eq!(rig.look().await.queued, 0);
    assert_eq!(rig.said().await, [format!("skip other_inside: {EP5}")]);
    assert_eq!(rig.state(5.0).await, "seen");
}

#[tokio::test]
async fn a_download_that_could_not_be_added_is_given_back() {
    let mut rig = Rig::new().await;
    rig.follow(|rule| rule.start_from = Some(5.0)).await;
    rig.lists(&[item(EP5, NOW)]);
    rig.mock.refuse_adds();
    assert_eq!(rig.look().await.queued, 0);
    assert_eq!(rig.state(5.0).await, "seen");
    assert!(rig.got().await.is_empty());

    // Closed in the middle: with the download there it was taken, and without it was not.
    rig.sql("UPDATE auto_units SET state = 'adding', infohash = 'gone'")
        .await;
    rig.restart();
    store::settle_adding(&rig.db).await.unwrap();
    assert_eq!(rig.state(5.0).await, "seen");
    rig.sql(
        "INSERT INTO torrents (infohash, name, mode, save_path, state, added_at) VALUES ('here', 'x', 'anime', 'x', 'queued', 0); \
         UPDATE auto_units SET state = 'adding', infohash = 'here'",
    )
    .await;
    store::settle_adding(&rig.db).await.unwrap();
    assert_eq!(rig.state(5.0).await, "taken");
}

#[tokio::test]
async fn whole_seasons_come_only_when_they_are_wanted() {
    let pack = "[Aki] Kage Post (01-12) (1080p) [Batch]";
    let files: Vec<String> = (1..=12)
        .map(|n| format!("pack/[Aki] Kage Post - {n:02} (1080p).mkv"))
        .collect();
    let files: Vec<&str> = files.iter().map(String::as_str).collect();
    for (policy, expected) in [(None, 0), (Some(Batches::WhenBehind), 1)] {
        let rig = Rig::new().await;
        rig.follow(|rule| {
            rule.start_from = Some(10.0);
            rule.prefs = asking(|prefs| prefs.batches = policy);
        })
        .await;
        rig.lists(&[item(pack, NOW)]);
        rig.holds(pack, &files);
        rig.look().await;
        assert_eq!(rig.got().await.len(), expected, "{:?}", rig.said().await);
        if expected == 1 {
            // Only what is missing.
            assert_eq!(rig.mock.only_files(&hash(pack)), Some(vec![9, 10, 11]));
            assert_eq!(rig.state(12.0).await, "taken");
            assert_eq!(rig.state(9.0).await, "");
        }
    }
}

#[tokio::test]
async fn only_the_file_of_the_episode_is_fetched() {
    let rig = Rig::new().await;
    rig.follow(|rule| rule.start_from = Some(5.0)).await;
    rig.lists(&[item(EP5, NOW)]);
    rig.holds(
        EP5,
        &[
            "[Aki] Kage Post - 04 (1080p).mkv",
            "[Aki] Kage Post - 05 (1080p).mkv",
        ],
    );
    rig.look().await;
    assert_eq!(rig.mock.only_files(&hash(EP5)), Some(vec![1]));
}

#[tokio::test]
async fn a_dry_run_says_what_it_would_have_done_and_writes_nothing() {
    let rig = Rig::new().await;
    let mut tried = rule(SERIES);
    tried.prefs = asking(|prefs| {
        prefs.groups = groups(&[("Haru", 0), ("Aki", 30)]);
        prefs.resolution = Some("1080p".into());
    });
    let at = NOW - 2 * DAY;
    rig.lists(&[
        item("[Aki] Kage Post - 06 (1080p)", NOW - 10 * MINUTE),
        item("[Yoru] Kage Post - 05 (1080p)", at),
        item("[Haru] Kage Post - 05 (720p)", at),
        item(EP5, at),
        item("[Haru] Kage Post - 04 (1080p)", at - 7 * DAY + 20 * MINUTE),
        item(EP4, at - 7 * DAY),
        item("[Haru] Kage Post - 02 (1080p)", at - 21 * DAY),
        item("[Haru] Another Show - 02 (1080p)", at),
    ]);
    let would = rig.rules.dry_run(&rig.hands(), tried).await.unwrap();
    let said: Vec<String> = would
        .iter()
        .map(|one| format!("{} {}: {}", one.decision.as_str(), one.reason, one.title))
        .collect();
    let mut expected = vec![
        "wait group: [Aki] Kage Post - 06 (1080p)".to_string(),
        "skip group: [Yoru] Kage Post - 05 (1080p)".into(),
        "skip resolution: [Haru] Kage Post - 05 (720p)".into(),
        format!("grab match: {EP5}"),
        "grab match: [Haru] Kage Post - 04 (1080p)".into(),
        format!("skip taken: {EP4}"),
    ];
    let mut said_sorted = said.clone();
    said_sorted.sort();
    expected.sort();
    assert_eq!(said_sorted, expected);
    assert_eq!(would[0].until, Some(NOW + 20 * MINUTE));
    let written: i64 = rig
        .one("SELECT (SELECT COUNT(*) FROM rule_decisions) + (SELECT COUNT(*) FROM auto_units) + (SELECT COUNT(*) FROM follow_rules) \
              + (SELECT COUNT(*) FROM torrents) + (SELECT COUNT(*) FROM library_items)")
        .await;
    assert_eq!(written, 0);
}

#[tokio::test]
async fn a_rule_asks_only_its_own_sources() {
    let rig = Rig::new().await;
    rig.source("test.b", "https://b.example").await;
    rig.follow(|rule| {
        rule.start_from = Some(5.0);
        rule.source_ids = vec!["test.b".into()];
    })
    .await;
    rig.lists(&[item(EP5, NOW)]);
    rig.lists_at("https://b.example", &[], &[item(EP5_OTHER, NOW)]);
    rig.look().await;
    assert_eq!(rig.got().await, [EP5_OTHER]);
}

#[tokio::test]
async fn a_rule_that_rests_or_is_removed_takes_nothing_and_undo_brings_it_back() {
    let rig = Rig::new().await;
    rig.lists(&[item(EP5, NOW)]);
    rig.follow(|rule| {
        rule.start_from = Some(5.0);
        rule.enabled = false;
        rule.names = vec!["Shadow Mail".into()];
        rule.prefs = asking(|prefs| prefs.audio = Some(Audio::Dual));
    })
    .await;
    assert_eq!(rig.look().await, Looked::default());
    remove_rule(&rig.db, SERIES).await.unwrap();
    assert!(get(&rig.db, SERIES).await.unwrap().is_none());
    restore_rule(&rig.db, SERIES).await.unwrap();
    let back = get(&rig.db, SERIES).await.unwrap().unwrap();
    assert_eq!(back.names, ["Shadow Mail"]);
    assert_eq!(back.prefs.unwrap().audio, Some(Audio::Dual));
    assert!(!back.enabled);
    // Followed again, it begins anew.
    remove_rule(&rig.db, SERIES).await.unwrap();
    let new = save(&rig.db, rule(SERIES)).await.unwrap();
    assert_eq!((new.start_from, new.prefs, new.enabled), (None, None, true));
}

#[tokio::test]
async fn a_manga_takes_chapters_and_volumes_when_it_is_told_to() {
    for (volumes, expected) in [(None, 1), (Some(true), 2)] {
        let mut rig = Rig::new().await;
        rig.names = vec!["Umi no Tegami"];
        rig.sql(
            "INSERT INTO series (id, mode, title_romaji, status, created_at, updated_at) VALUES (7, 'manga', 'Umi no Tegami', 'RELEASING', 0, 0);",
        )
        .await;
        let mut followed = rule(7);
        followed.start_from = Some(40.0);
        followed.prefs = Some(ReleasePrefs {
            prefer_volumes: volumes,
            ..ReleasePrefs::plain(Mode::Manga)
        });
        save(&rig.db, followed).await.unwrap();
        rig.sql(&format!("UPDATE follow_rules SET created_at = {NOW}"))
            .await;
        let chapter = "Umi no Tegami c041 (Digital) (Kiri)";
        let volume = "Umi no Tegami v05 (Digital) (Kiri)";
        rig.lists(&[
            item(volume, NOW + 1000),
            item(chapter, NOW),
            item("Umi no Tegami v04 (Digital) (Kiri)", NOW - DAY),
            item("Umi no Tegami v06 (Light Novel) (Kiri)", NOW + 1000),
        ]);
        for title in [chapter, volume] {
            rig.holds(title, &[&format!("{title}.cbz")]);
        }
        rig.look_for(Mode::Manga).await;
        let mut got = rig.got().await;
        got.sort();
        assert_eq!(got.len(), expected, "{got:?}");
        assert_eq!(got[0], chapter);
        if expected == 2 {
            assert_eq!(got[1], volume);
        }
    }
}

#[test]
fn a_release_is_judged_by_everything_the_rule_says() {
    let release = |title: &str| judge::Candidate {
        hit: crate::sources::SearchHit {
            title: title.into(),
            magnet: None,
            torrent_url: None,
            infohash: None,
            size_bytes: None,
            seeders: Some(3),
            leechers: None,
            published_unix: None,
            trusted: false,
            remake: false,
            category: None,
            details_url: None,
            source_id: "a".into(),
            also_on: Vec::new(),
            source_count: 1,
            rank: 0,
        },
        sources: vec!["a".into()],
        lang: "en".into(),
        parsed: parse(title, Mode::Anime),
        found: names::Found {
            series_id: 1,
            kind: "episode",
            from: 5.0,
            to: 5.0,
            entry: 1,
            said: 5.0,
        },
        seen_at: 0,
    };
    let plain = release("[Aki] Kage Post - 05 [1080p][HEVC]");
    let judged = |change: fn(&mut ReleasePrefs)| {
        let prefs = asking(change).unwrap();
        judge::unfit(&prefs, &plain)
    };
    assert_eq!(judged(|_| {}), None);
    assert_eq!(judged(|want| want.resolution = Some("1080p".into())), None);
    assert_eq!(
        judged(|want| want.resolution = Some("720p".into())),
        Some("resolution")
    );
    assert_eq!(
        judged(|want| want.codec_include = Some("x265".into())),
        None
    );
    assert_eq!(
        judged(|want| want.codec_exclude = Some("HEVC".into())),
        Some("codec")
    );
    assert_eq!(judged(|want| want.audio = Some(Audio::Dual)), Some("audio"));
    assert_eq!(judged(|want| want.audio = Some(Audio::Jp)), None);
    assert_eq!(
        judged(|want| want.sub_lang = Some("es".into())),
        Some("subs")
    );
    assert_eq!(judged(|want| want.sub_lang = Some("en".into())), None);
    assert_eq!(judged(|want| want.words_in = vec!["hevc".into()]), None);
    assert_eq!(
        judged(|want| want.words_out = vec!["hevc".into()]),
        Some("words")
    );
    assert_eq!(judged(|want| want.min_seeders = Some(4)), Some("seeders"));
    assert_eq!(
        judged(|want| want.trusted_only = Some(true)),
        Some("untrusted")
    );

    // "Haru-Subs" and "harusubs" are one group, and nobody is let in who is not in the list.
    let list = groups(&[("Haru-Subs", 0), ("*trusted", 60)]);
    assert_eq!(
        judge::group_place(&list, Some("harusubs"), false),
        Some((0, 0))
    );
    assert_eq!(
        judge::group_place(&list, Some("Aki"), true),
        Some((1, HOUR))
    );
    assert_eq!(judge::group_place(&list, Some("Aki"), false), None);
    assert_eq!(judge::group_place(&list, None, false), None);

    // A BD comes later than the hours, and only once the series is over.
    let bd = release("[Aki] Kage Post - 05 [BD 1080p]");
    let have = judge::Have {
        group: Some("Haru".into()),
        version: 1,
        is_bd: false,
        taken_at: NOW,
        was_replaced: false,
    };
    let want = asking(|want| want.upgrade_bd = true).unwrap();
    let at = |finale: Option<i64>| judge::better(&want, &have, &bd, finale, NOW + 90 * DAY);
    assert_eq!(at(Some(NOW)), Some("bd"));
    assert_eq!(at(None), None);
    assert_eq!(at(Some(NOW - 100 * DAY)), None);
}

// ── what the pages show ─────────────────────────────────────────────────

/// `title number state`, with a `~` when the day is only worked out.
fn lines(items: &[CalendarItem]) -> Vec<String> {
    items
        .iter()
        .map(|one| {
            let state = serde_json::to_value(one.state).unwrap();
            format!(
                "{} {}{} {}",
                one.series.title,
                if one.next.about { "~" } else { "" },
                one.next.number.unwrap_or(0.0),
                state.as_str().unwrap()
            )
        })
        .collect()
}

impl Rig {
    async fn calendar(&self, mode: Mode, list: CalendarList, days: (i64, i64)) -> Vec<String> {
        self.calendar_with(mode, list, days, Vec::new()).await
    }

    async fn calendar_with(
        &self,
        mode: Mode,
        list: CalendarList,
        (from, to): (i64, i64),
        others: Vec<crate::series::SeriesCard>,
    ) -> Vec<String> {
        let span = agenda::Span::new(self.now + from * DAY, self.now + to * DAY).unwrap();
        let found = agenda::calendar(&self.db, mode, span, list, others, true, self.now).await;
        lines(&found.unwrap())
    }

    async fn radar(&self, before: Option<i64>) -> Vec<RadarItem> {
        let found = self
            .rules
            .radar(&self.db, Mode::Anime, before, true, self.now);
        found.await.unwrap()
    }
}

fn radar_lines(items: &[RadarItem]) -> Vec<String> {
    items
        .iter()
        .map(|one| match one {
            RadarItem::Expected { item } => lines(std::slice::from_ref(item)).remove(0),
            RadarItem::Out { decision, series } => format!(
                "{} {}: {} {}",
                series.as_ref().unwrap().title,
                decision.unit.as_ref().unwrap().number,
                decision.decision.as_str(),
                decision.reason
            ),
        })
        .collect()
}

#[tokio::test]
async fn the_releases_of_a_manga_say_when_the_next_chapter_comes() {
    let mut rig = Rig::new().await;
    rig.sql(
        "INSERT INTO series (id, mode, title_romaji, status, created_at, updated_at) VALUES (7, 'manga', 'Umi no Tegami', 'RELEASING', 0, 0);",
    )
    .await;
    save(&rig.db, rule(7)).await.unwrap();
    rig.names = vec!["Umi no Tegami"];
    let chapter =
        |n: u32, days: i64| item(&format!("Umi no Tegami - c{n:03} (en)"), NOW - days * DAY);
    rig.lists(&[chapter(41, 9), chapter(40, 16)]);
    rig.look_for(Mode::Manga).await;
    let week = (-10, 8);
    assert!(
        rig.calendar(Mode::Manga, CalendarList::Mine, week)
            .await
            .is_empty(),
        "two releases are not enough"
    );

    rig.lists(&[
        chapter(42, 2),
        chapter(41, 9),
        // Somebody else uploads an old one again: the first time counts.
        item("Umi no Tegami - c040 (en) [Other]", NOW - DAY),
    ]);
    let newest = "Umi no Tegami - c042 (en)";
    rig.holds(newest, &[&format!("{newest}.cbz")]);
    rig.now += 2 * HOUR;
    rig.look_for(Mode::Manga).await;
    let dates: i64 = rig.one("SELECT COUNT(*) FROM release_dates").await;
    assert_eq!(dates, 3);
    assert_eq!(
        rig.calendar(Mode::Manga, CalendarList::Mine, week).await,
        [
            "Umi no Tegami 41 expected",
            "Umi no Tegami 42 downloading",
            "Umi no Tegami ~43 expected"
        ]
    );
    let rows = agenda::nexts(&rig.db, Mode::Manga, true, rig.now)
        .await
        .unwrap();
    assert_eq!(rows[&7].at, NOW + 5 * DAY);
    assert!(rows[&7].about);
    // It goes on like that, and nothing of it is in the other mode.
    assert_eq!(
        rig.calendar(Mode::Manga, CalendarList::Mine, (4, 20)).await,
        [
            "Umi no Tegami ~43 expected",
            "Umi no Tegami ~44 expected",
            "Umi no Tegami ~45 expected"
        ]
    );
    assert!(
        rig.calendar(Mode::Anime, CalendarList::All, week)
            .await
            .is_empty()
    );
    assert!(
        rig.calendar(Mode::Manga, CalendarList::Plan, week)
            .await
            .is_empty()
    );
}

#[tokio::test]
async fn what_the_sources_had_is_what_a_rule_saw_or_what_was_downloaded() {
    let rig = Rig::new().await;
    on_air(&rig).await;
    rig.follow(|one| one.start_from = Some(5.0)).await;
    rig.lists(&[item(EP4, NOW - 6 * DAY)]);
    rig.look().await;
    // Nobody follows 2. Its first two came in one file from a source, and the third one from elsewhere.
    rig.sql(
        "INSERT INTO units (id, series_id, kind, number) VALUES (901, 2, 'episode', 1), (902, 2, 'episode', 2), (903, 2, 'episode', 3); \
         INSERT INTO torrents (id, infohash, name, mode, save_path, state, added_at, source_id) VALUES \
           (901, 'from-a-source', 'x', 'anime', 'x', 'completed', 0, (SELECT id FROM sources LIMIT 1)), (902, 'by-hand', 'x', 'anime', 'x', 'completed', 0, NULL); \
         INSERT INTO files (path, size_bytes, mtime, series_id, unit_id, unit_to, torrent_id, seen_at) VALUES \
           ('a', 1, 0, 2, 901, 2, 901, 0), ('b', 1, 0, 2, 903, NULL, 902, 0);",
    )
    .await;
    let found = async |mode| {
        let all = dates::found(&rig.db, mode).await.unwrap();
        all.into_iter()
            .map(|one| (one.series_id, one.numbers))
            .collect::<Vec<_>>()
    };
    assert_eq!(
        found(Mode::Anime).await,
        [(SERIES, vec![4.0]), (2, vec![1.0, 2.0])]
    );
    assert!(found(Mode::Manga).await.is_empty());
    rig.sql(
        "INSERT INTO collections (id, name, mode, hidden, position, created_at) VALUES (1, 'x', 'anime', 1, 0, 0); \
         INSERT INTO collection_items (collection_id, series_id, position) VALUES (1, 2, 0); \
         INSERT INTO app_state (key, value, updated_at) VALUES ('veil', '1', 0)",
    )
    .await;
    assert_eq!(found(Mode::Anime).await, [(SERIES, vec![4.0])]);
}

#[tokio::test]
async fn a_dry_run_keeps_no_dates() {
    let rig = Rig::new().await;
    rig.follow(|_| {}).await;
    rig.lists(&[item(EP4, NOW - DAY)]);
    rig.rules.dry_run(&rig.hands(), rule(SERIES)).await.unwrap();
    let dates: i64 = rig.one("SELECT COUNT(*) FROM release_dates").await;
    assert_eq!(dates, 0);
}

/// Episode 5 was on two hours ago, and 6 is in a week.
async fn on_air(rig: &Rig) {
    rig.sql(&format!(
        "UPDATE series SET next_airing_at = {}, next_airing_unit = 6 WHERE id = 1; \
         INSERT INTO series (id, mode, title_romaji, status, total_units, next_airing_at, next_airing_unit, metadata_json, created_at, updated_at) VALUES \
           (2, 'anime', 'Planned', 'RELEASING', 12, {soon}, 3, '{{}}', 0, 0), (3, 'anime', 'Dropped', 'RELEASING', 12, {soon}, 3, '{{}}', 0, 0), \
           (4, 'anime', 'Adult', 'RELEASING', 12, {soon}, 3, '{{\"adult\":true}}', 0, 0), (5, 'anime', 'Looked up', 'RELEASING', 12, {soon}, 3, '{{}}', 0, 0); \
         INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES \
           (2, 'planning', 0, 0), (3, 'dropped', 0, 0), (4, 'current', 0, 0);",
        NOW + 7 * DAY - 2 * HOUR,
        soon = NOW + DAY,
    ))
    .await;
}

#[tokio::test]
async fn the_calendar_says_how_far_along_each_episode_is() {
    let rig = Rig::new().await;
    on_air(&rig).await;
    rig.follow(|one| one.start_from = Some(4.0)).await;
    let days = (-8, 8);
    assert_eq!(
        rig.calendar(Mode::Anime, CalendarList::Mine, days).await,
        [
            "Kage Post 4 waiting",
            // Nobody follows it: that it is out says nothing about a download.
            "Planned 2 expected",
            "Kage Post 5 waiting",
            "Planned 3 expected",
            "Kage Post 6 expected"
        ]
    );
    rig.lists(&[item(EP4, NOW - 6 * DAY), item(EP5, NOW - HOUR)]);
    assert_eq!(rig.look().await.queued, 2);
    rig.finish(EP4, MKV).await;
    assert_eq!(
        rig.calendar(Mode::Anime, CalendarList::Mine, (-8, 1)).await,
        [
            "Kage Post 4 ready",
            "Planned 2 expected",
            "Kage Post 5 downloading"
        ]
    );
    assert_eq!(
        rig.calendar(Mode::Anime, CalendarList::Plan, days).await,
        ["Planned 2 expected", "Planned 3 expected"]
    );
    let all = rig.calendar(Mode::Anime, CalendarList::All, (0, 2)).await;
    assert_eq!(all, ["Dropped 3 expected", "Planned 3 expected"]);

    // In Local no date of a tracker counts.
    rig.db.set_main(crate::trackers::Main::Local);
    assert!(
        rig.calendar(Mode::Anime, CalendarList::Mine, days)
            .await
            .is_empty()
    );
}

#[tokio::test]
async fn all_has_the_season_too_and_nothing_twice() {
    let rig = Rig::new().await;
    on_air(&rig).await;
    rig.sql("UPDATE series SET anilist_id = id * 10;").await;
    rig.sql(crate::trackers::ids::FROM_COLUMNS).await;
    let card = |id: i64, title: &str, airs: bool| {
        let media: crate::trackers::media::Media = serde_json::from_value(serde_json::json!({
            "id": id, "title": { "romaji": title }, "episodes": 12,
            "nextAiringEpisode": airs.then(|| serde_json::json!({ "airingAt": (NOW + DAY) / 1000, "episode": 7 })),
        }))
        .unwrap();
        crate::series::SeriesCard::from_media(&media, None)
    };
    let season = vec![
        card(20, "Planned", true),
        card(90, "Of the season", true),
        card(90, "Of the season", true),
        card(91, "No date", false),
    ];
    assert_eq!(
        rig.calendar_with(Mode::Anime, CalendarList::All, (0, 2), season.clone())
            .await,
        [
            "Dropped 3 expected",
            "Of the season 7 expected",
            "Planned 3 expected"
        ]
    );
    let mine = rig.calendar_with(Mode::Anime, CalendarList::Mine, (0, 2), season);
    assert_eq!(mine.await, ["Planned 3 expected"]);
}

#[tokio::test]
async fn a_range_of_days_has_to_make_sense() {
    for (from, to) in [
        (NOW, NOW),
        (NOW, NOW - DAY),
        (NOW, NOW + 400 * DAY),
        (i64::MIN, i64::MAX),
    ] {
        assert!(agenda::Span::new(from, to).is_err());
    }
}

#[tokio::test]
async fn the_radar_has_one_line_for_each_episode() {
    let mut rig = Rig::new().await;
    on_air(&rig).await;
    rig.follow(|one| {
        one.start_from = Some(4.0);
        one.prefs = asking(|want| want.resolution = Some("1080p".into()));
    })
    .await;
    rig.lists(&[
        item(EP4, NOW - 6 * DAY),
        item(EP5, NOW - HOUR),
        item(EP5_OTHER, NOW - HOUR),
        item("[Haru] Kage Post - 06 (480p)", NOW - MINUTE),
    ]);
    rig.look().await;
    let found = radar_lines(&rig.radar(None).await);
    assert_eq!(found[0], "Kage Post 6 waiting", "{found:?}");
    let mut out = found[1..].to_vec();
    out.sort();
    assert_eq!(out.len(), 3, "{out:?}");
    assert!(out[0].starts_with("Kage Post 4: grab"), "{out:?}");
    assert!(out[1].starts_with("Kage Post 5: grab"), "{out:?}");
    assert_eq!(out[2], "Kage Post 6: skip resolution");

    // The next page begins after the last one of this.
    let page = rig.radar(None).await;
    let RadarItem::Out { decision, .. } = &page[1] else {
        panic!("{found:?}")
    };
    let after = radar_lines(&rig.radar(decision.id).await);
    assert_eq!(after, found[2..]);

    // New is what nothing was known of before, and a better version of an old one is not.
    let fresh = async |rig: &Rig, seen| {
        let all = rig
            .rules
            .overview(&rig.db, Mode::Anime, true, seen, rig.now);
        all.await.unwrap()
    };
    let first = fresh(&rig, None).await;
    assert_eq!(first.fresh.len(), 3);
    assert!(first.waiting.is_empty());
    assert_eq!(
        lines(&first.next.into_iter().collect::<Vec<_>>()),
        Vec::<String>::new()
    );
    assert!(fresh(&rig, Some(rig.now)).await.fresh.is_empty());
    assert_eq!(first.last_look_at, Some(rig.now));
    let seen = Some(rig.now);
    rig.now += HOUR;
    rig.lists(&[
        item("[Aki] Kage Post - 05v2 (1080p)", rig.now),
        item("[Aki] Kage Post - 07 (1080p)", rig.now),
    ]);
    rig.look().await;
    let found = radar_lines(&fresh(&rig, seen).await.fresh);
    assert_eq!(found.len(), 1, "{found:?}");
    assert!(found[0].starts_with("Kage Post 7: grab"));
}

#[tokio::test]
async fn the_overview_says_what_is_next_and_what_waits() {
    let mut rig = Rig::new().await;
    on_air(&rig).await;
    rig.auto_grab = false;
    rig.follow(|one| one.start_from = Some(5.0)).await;
    let overview = async |rig: &Rig| {
        let all = rig
            .rules
            .overview(&rig.db, Mode::Anime, true, None, rig.now);
        all.await.unwrap()
    };
    let before = overview(&rig).await;
    assert_eq!(lines(&[before.next.unwrap()]), ["Kage Post 6 expected"]);
    assert_eq!((before.last_look_at, before.next_look_at), (None, None));
    // 1 January 2027 is a Friday: 5 is in this week, and 6 in the next one.
    assert_eq!(lines(&before.week), ["Kage Post 5 waiting"]);

    rig.lists(&[item(EP5, NOW - HOUR)]);
    rig.look().await;
    let after = overview(&rig).await;
    assert_eq!(after.waiting.len(), 1);
    assert_eq!(after.waiting[0].reason, "auto_off");
    assert_eq!(radar_lines(&after.fresh), ["Kage Post 5: ask auto_off"]);

    // The user says no: it does not wait, and it is not new either.
    let id = after.waiting[0].id.unwrap();
    rig.rules.answer(&rig.hands(), id, false).await.unwrap();
    let last = overview(&rig).await;
    assert!(last.waiting.is_empty() && last.fresh.is_empty());
    assert_eq!(
        radar_lines(&rig.radar(None).await),
        ["Kage Post 6 expected", "Kage Post 5: skip refused"]
    );

    // A rule that rests expects nothing.
    rig.sql("UPDATE follow_rules SET enabled = 0").await;
    let rests = overview(&rig).await;
    assert!(rests.next.is_none() && rests.week.is_empty());
}
