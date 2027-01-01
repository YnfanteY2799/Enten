//! The sources behind the first ones of a rule.

use std::collections::HashMap;

use super::*;

const BEHIND: &str = "https://b.example";

impl Rig {
    /// `test.a` is the only source of the rule, and `test.b` is behind it.
    async fn with_backup(first: &[&str]) -> Self {
        let rig = Self::new().await;
        rig.source("test.b", BEHIND).await;
        rig.lists_at(BEHIND, &[], &[]);
        rig.follow(|rule| {
            rule.start_from = Some(5.0);
            rule.source_ids = first.iter().map(|id| (*id).into()).collect();
            rule.backup_source_ids = vec!["test.b".into()];
        })
        .await;
        rig
    }

    /// The source does not answer.
    fn breaks(&self, base: &str) {
        let http = self.sources.http();
        http.set_fixture_broken(&format!("{base}/?q="));
        for name in &self.names {
            let query: String = url::form_urlencoded::byte_serialize(name.as_bytes()).collect();
            for query in [query.clone(), query.replace('+', "%20")] {
                http.set_fixture_broken(&format!("{base}/?q={query}"));
            }
        }
    }

    async fn misses(&self, id: &str, times: usize) {
        for _ in 0..times {
            self.sql(&format!(
                "INSERT INTO source_health (source_id, at, ok, error) VALUES ('{id}', unixepoch(), 0, 'HTTP 503')"
            ))
            .await;
        }
    }

    async fn on_backup(&self) -> bool {
        let rows = self.rules.rows(&self.db, Mode::Anime, true).await.unwrap();
        rows[0].on_backup
    }
}

#[tokio::test]
async fn the_ones_behind_are_asked_after_three_misses_and_not_before() {
    let mut rig = Rig::with_backup(&["test.a"]).await;
    rig.breaks(HOST);
    rig.lists_at(BEHIND, &[item(EP5, NOW)], &[item(EP5, NOW)]);
    rig.misses("test.a", 2).await;
    assert!(!rig.on_backup().await);
    // This is the third one.
    assert_eq!(rig.look().await.queued, 0);
    assert!(rig.on_backup().await);

    rig.now += 15 * MINUTE;
    assert_eq!(rig.look().await.queued, 1);
    assert_eq!(rig.got().await, [EP5]);
    assert!(rig.on_backup().await);
}

#[tokio::test]
async fn what_came_out_while_nobody_answered_is_searched_by_name_once() {
    let mut rig = Rig::with_backup(&["test.a"]).await;
    rig.lists(&[]);
    rig.look().await;
    // Another rule asks the one behind, so its newest page is known up to now.
    store::keep_looks(&rig.db, &HashMap::from([("test.b".into(), NOW)]), NOW)
        .await
        .unwrap();
    rig.breaks(HOST);
    rig.misses("test.a", 3).await;
    let other = item("[Aki] Something Else - 01 (1080p)", NOW - DAY);
    rig.lists_at(BEHIND, &[other], &[item(EP5, NOW - DAY)]);
    rig.now += 15 * MINUTE;
    assert_eq!(rig.look().await.queued, 1);
    assert_eq!(rig.rules.0.stood.lock().get(&SERIES).unwrap(), &["test.b"]);
}

#[tokio::test]
async fn it_goes_back_when_one_of_the_first_ones_answers() {
    let mut rig = Rig::with_backup(&["test.a"]).await;
    rig.breaks(HOST);
    rig.misses("test.a", 3).await;
    rig.look().await;
    assert!(rig.on_backup().await);

    // Both have something: only what the first one has counts from now on, also at this look.
    rig.now += 15 * MINUTE;
    rig.lists_at(HOST, &[item(EP5, rig.now)], &[item(EP5, rig.now)]);
    let more = [item("[Aki] Kage Post - 06 (1080p)", rig.now)];
    rig.lists_at(BEHIND, &more, &more);
    assert_eq!(rig.look().await.queued, 1);
    assert_eq!(rig.got().await, [EP5]);
    assert!(!rig.on_backup().await);
    assert!(rig.rules.0.stood.lock().is_empty());

    rig.now += 15 * MINUTE;
    assert_eq!(rig.look().await.queued, 0);
}

#[tokio::test]
async fn one_of_the_first_that_answers_is_enough() {
    let rig = Rig::with_backup(&["test.a", "test.c"]).await;
    rig.source("test.c", "https://c.example").await;
    rig.lists_at("https://c.example", &[], &[]);
    rig.breaks(HOST);
    rig.misses("test.a", 3).await;
    rig.lists_at(BEHIND, &[item(EP5, NOW)], &[item(EP5, NOW)]);
    assert!(!rig.on_backup().await);
    assert_eq!(rig.look().await.queued, 0);
}

#[tokio::test]
async fn the_ones_behind_are_asked_when_the_first_ones_are_off_or_gone() {
    for first in ["test.a", "test.gone"] {
        let mut rig = Rig::with_backup(&[first]).await;
        rig.lists(&[]);
        rig.sql("UPDATE sources SET enabled = 0 WHERE id = 'test.a'")
            .await;
        rig.lists_at(BEHIND, &[item(EP5, NOW)], &[item(EP5, NOW)]);
        assert!(rig.on_backup().await, "{first}");
        rig.restart();
        assert_eq!(rig.look().await.queued, 1, "{first}");
    }
}

#[tokio::test]
async fn a_rule_says_so_only_when_somebody_stands_in() {
    let rig = Rig::with_backup(&["test.a"]).await;
    rig.misses("test.a", 3).await;
    assert!(rig.on_backup().await);
    rig.sql("UPDATE sources SET enabled = 0 WHERE id = 'test.b'")
        .await;
    assert!(!rig.on_backup().await, "the one behind is off");
    rig.sql(
        "UPDATE sources SET enabled = 1 WHERE id = 'test.b'; UPDATE follow_rules SET enabled = 0;",
    )
    .await;
    assert!(!rig.on_backup().await, "the rule is paused");
}

#[tokio::test]
async fn nobody_stands_behind_a_rule_that_asks_all_or_behind_themselves() {
    let rig = Rig::new().await;
    let saved = rig
        .follow(|rule| rule.backup_source_ids = vec!["test.b".into()])
        .await;
    assert!(saved.backup_source_ids.is_empty());
    let saved = rig
        .follow(|rule| {
            rule.source_ids = vec!["test.a".into()];
            rule.backup_source_ids = vec!["test.a".into(), "test.b".into()];
        })
        .await;
    assert_eq!(saved.backup_source_ids, ["test.b"]);
}

#[tokio::test]
async fn the_next_ones_and_a_dry_run_come_from_the_ones_behind_too() {
    let mut rig = Rig::watching(1, 4, &[]).await;
    rig.source("test.b", BEHIND).await;
    let rule = rig
        .follow(|rule| {
            rule.start_from = Some(9.0);
            rule.source_ids = vec!["test.a".into()];
            rule.backup_source_ids = vec!["test.b".into()];
        })
        .await;
    rig.breaks(HOST);
    rig.lists_at(BEHIND, &[], &[item(EP5, NOW - DAY)]);
    assert!(rig.rules.dry_run(&rig.hands(), rule.clone()).await.is_err());
    rig.misses("test.a", 3).await;
    let would = rig.rules.dry_run(&rig.hands(), rule).await.unwrap();
    assert_eq!(would.len(), 1);
    rig.now += MINUTE;
    assert_eq!(rig.look().await.queued, 1);
    assert_eq!(rig.got().await, [EP5]);
}
