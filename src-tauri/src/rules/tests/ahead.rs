//! The next ones ready.

use super::*;

impl Rig {
    /// Watched until `seen`, and with these on the disk.
    pub(super) async fn watching(ready: usize, seen: i64, held: &[i64]) -> Self {
        let mut rig = Self::new().await;
        rig.ready = (ready, ready);
        rig.sql(
            "INSERT INTO library_items (series_id, list_status, added_at, updated_at) VALUES (1, 'current', 1, 1);",
        )
        .await;
        for number in 1..=24 {
            rig.sql(&format!(
                "INSERT INTO units (id, series_id, kind, number) VALUES ({number}, 1, 'episode', {number})"
            ))
            .await;
        }
        if seen > 0 {
            rig.sql(&format!(
                "INSERT INTO progress (unit_id, completed, fraction, updated_at) VALUES ({seen}, 1, 1, 1)"
            ))
            .await;
        }
        for number in held {
            rig.sql(&format!(
                "INSERT INTO files (path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES ('C:/x/{number}.mkv', 1, 1, 1, {number}, 1)"
            ))
            .await;
        }
        rig
    }
}

fn episode(number: i64) -> String {
    format!("[Aki] Kage Post - {number:02} (1080p)")
}

fn all_out(rig: &Rig, until: i64) {
    let items: Vec<Item> = (1..=until)
        .map(|number| item(&episode(number), NOW - (40 - number) * DAY))
        .collect();
    rig.lists_at(HOST, &[], &items);
}

#[tokio::test]
async fn off_it_fetches_nothing() {
    let rig = Rig::watching(0, 4, &[]).await;
    all_out(&rig, 12);
    assert_eq!(rig.look().await, Looked::default());
    assert!(rig.said().await.is_empty());
}

#[tokio::test]
async fn the_next_ones_are_there_and_no_more() {
    let rig = Rig::watching(2, 4, &[5]).await;
    all_out(&rig, 12);
    assert_eq!(rig.look().await.queued, 1);
    assert_eq!(rig.look().await.queued, 0);
    assert_eq!(rig.got().await, [episode(6)]);
    let by: String = rig.one("SELECT picked_by FROM torrents").await;
    assert_eq!(by, "prefetch");
    assert_eq!(rig.said().await, [format!("grab match: {}", episode(6))]);
    // One more was begun: one more is fetched.
    rig.sql(
        "INSERT INTO progress (unit_id, completed, fraction, updated_at) VALUES (5, 0, 0.1, 2)",
    )
    .await;
    rig.look().await;
    assert_eq!(rig.got().await, [episode(6), episode(7)]);
}

#[tokio::test]
async fn filler_and_what_is_not_out_is_passed_over() {
    let rig = Rig::watching(3, 4, &[]).await;
    all_out(&rig, 12);
    rig.sql(&format!(
        "UPDATE units SET marker = 'filler' WHERE id = 5; \
         INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES ('filler.skip', '1', 0); \
         UPDATE series SET next_airing_at = {}, next_airing_unit = 8",
        NOW + DAY
    ))
    .await;
    rig.look().await;
    assert_eq!(rig.got().await, [episode(6), episode(7)]);
}

#[tokio::test]
async fn an_old_episode_does_not_wait_for_a_group_as_a_new_one_does() {
    let rig = Rig::watching(1, 4, &[]).await;
    rig.sql("INSERT INTO release_prefs (mode, groups) VALUES ('anime', '[{\"name\":\"Haru\",\"fallback_after_min\":0},{\"name\":\"*any\",\"fallback_after_min\":600}]')")
        .await;
    all_out(&rig, 12);
    rig.look().await;
    assert_eq!(rig.got().await, [episode(5)]);
}

#[tokio::test]
async fn a_rule_that_rests_stops_it_and_one_that_is_on_goes_first() {
    for (enabled, got) in [(false, vec![]), (true, vec![episode(5), episode(6)])] {
        let rig = Rig::watching(3, 4, &[]).await;
        rig.follow(|rule| {
            rule.enabled = enabled;
            rule.start_from = Some(7.0);
        })
        .await;
        all_out(&rig, 6);
        rig.look().await;
        assert_eq!(rig.got().await, got);
    }
}

#[tokio::test]
async fn only_what_is_being_watched_and_is_in_sight() {
    for sql in [
        "UPDATE library_items SET list_status = 'planning'",
        "UPDATE library_items SET deleted_at = 1",
        "UPDATE series SET metadata_json = json_object('adult', json('true'))",
        "UPDATE series SET total_units = 4",
    ] {
        let rig = Rig::watching(1, 4, &[]).await;
        rig.sql(sql).await;
        all_out(&rig, 12);
        rig.look().await;
        assert!(rig.got().await.is_empty(), "{sql}");
    }
}

#[tokio::test]
async fn the_names_are_searched_again_after_some_hours() {
    let mut rig = Rig::watching(1, 4, &[]).await;
    all_out(&rig, 4);
    rig.look().await;
    all_out(&rig, 5);
    rig.now += HOUR;
    rig.look().await;
    assert!(rig.got().await.is_empty(), "the sources are left alone");
    rig.now += 6 * HOUR;
    rig.look().await;
    assert_eq!(rig.got().await, [episode(5)]);
}

#[tokio::test]
async fn when_enten_may_fetch_nothing_by_itself_it_asks() {
    let mut rig = Rig::watching(1, 4, &[]).await;
    rig.auto_grab = false;
    all_out(&rig, 12);
    assert_eq!(rig.look().await.waiting, 1);
    let asks = store::open(&rig.db, Mode::Anime, true).await.unwrap();
    assert_eq!(asks[0].reason, "auto_off");
    rig.restart();
    rig.rules
        .answer(&rig.hands(), asks[0].id.unwrap(), true)
        .await
        .unwrap();
    assert_eq!(rig.got().await, [episode(5)]);
    let by: String = rig.one("SELECT picked_by FROM torrents").await;
    assert_eq!(by, "prefetch");
}
