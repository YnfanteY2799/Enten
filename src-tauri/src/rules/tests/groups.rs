//! Groups that are followed.

use super::super::groups::{Change, followed, set};
use super::*;
use crate::trackers::media::{Media, MediaTitle};

const AKI5: &str = "[Aki] Kage Post - 05 (1080p)";
const AKI5_SMALL: &str = "[Aki] Kage Post - 05 (720p)";
const OTHER: &str = "[Aki] Mori no Uta - 03 (1080p)";

const ONLY_SHOWN: Change = Change {
    follow: true,
    download: None,
    new_series: None,
};

impl Rig {
    async fn with_group(change: Change) -> Self {
        let mut rig = Self::new().await;
        rig.names.push("Aki");
        rig.group(Mode::Anime, "Aki", change).await;
        rig
    }

    async fn group(&self, mode: Mode, name: &str, change: Change) {
        set(&self.db, mode, name, change).await.unwrap();
        self.sql(&format!(
            "UPDATE followed_groups SET created_at = {}",
            self.now - HOUR
        ))
        .await;
    }

    async fn on_shelf(&self, id: i64, status: &str) {
        self.sql(&format!(
            "INSERT OR REPLACE INTO library_items (series_id, list_status, added_at, updated_at) VALUES ({id}, '{status}', 1, 1)"
        ))
        .await;
    }

    async fn groups(&self, mode: Mode) -> Vec<(String, bool, bool, Option<i64>)> {
        let all = followed(&self.db, mode).await.unwrap();
        all.into_iter()
            .map(|one| (one.name, one.download, one.new_series, one.last_drop_at))
            .collect()
    }

    /// What the radar has, the newest first.
    async fn drops(&self, hide18: bool) -> Vec<String> {
        let radar = self
            .rules
            .radar(&self.db, Mode::Anime, None, hide18, self.now);
        let out = radar.await.unwrap();
        out.into_iter()
            .filter_map(|one| match one {
                RadarItem::Out { decision, series } => Some(format!(
                    "{} {} {}: {}",
                    decision.origin.as_str(),
                    decision.decision.as_str(),
                    decision.reason,
                    series.map_or(decision.title, |series| series.title)
                )),
                RadarItem::Expected { .. } => None,
            })
            .collect()
    }

    /// The tracker knows this one by its name.
    fn knows(&self, id: i64, title: &str) {
        let media = Media {
            id,
            title: MediaTitle {
                romaji: Some(title.into()),
                ..MediaTitle::default()
            },
            episodes: Some(12),
            status: Some("RELEASING".into()),
            ..Media::default()
        };
        let key = crate::parse::normalize_title(title);
        self.matcher
            .anilist()
            .remember(Mode::Anime, &key, vec![media]);
    }
}

fn takes(new_series: bool) -> Change {
    Change {
        follow: true,
        download: Some(true),
        new_series: Some(new_series),
    }
}

#[tokio::test]
async fn a_group_that_is_only_followed_shows_what_came_out_and_fetches_nothing() {
    let rig = Rig::with_group(ONLY_SHOWN).await;
    rig.on_shelf(SERIES, "current").await;
    let at = NOW - 10 * MINUTE;
    rig.lists(&[
        item(AKI5, at),
        item(AKI5_SMALL, at),
        item(OTHER, at - MINUTE),
        item("[Aki] Mori no Uta - 03 (720p)", at),
        item("[Haru] Mori no Uta - 03 (1080p)", at),
        item("[Aki] Kage Post - 01 (1080p)", NOW - 30 * DAY),
    ]);
    for _ in 0..2 {
        assert_eq!(rig.look().await, Looked::default());
    }
    rig.rules
        .look(&rig.hands(), Mode::Anime, &HashSet::new())
        .await
        .unwrap();
    assert_eq!(rig.got().await, Vec::<String>::new());
    let mut radar = rig.drops(true).await;
    radar.sort();
    assert_eq!(radar.len(), 2, "one for each thing: {radar:?}");
    assert_eq!(radar[0], "group seen group_shown: Kage Post");
    assert!(radar[1].starts_with("group seen group_shown: [Aki] Mori no Uta - 03"));
    assert_eq!(
        rig.groups(Mode::Anime).await,
        [("Aki".to_string(), false, false, Some(at))]
    );
    // It is no news for the page that says what came out of what is followed, and the sources were looked at.
    let overview = rig
        .rules
        .overview(&rig.db, Mode::Anime, true, None, NOW)
        .await
        .unwrap();
    assert!(overview.fresh.is_empty());
    assert_eq!(overview.last_look_at, Some(NOW));
    assert!(overview.waiting.is_empty());
}

#[tokio::test]
async fn a_group_fetches_what_is_in_the_library_once_and_only_from_then_on() {
    let rig = Rig::with_group(takes(false)).await;
    rig.on_shelf(SERIES, "planning").await;
    rig.lists(&[
        item(AKI5, NOW - 10 * MINUTE),
        item(AKI5_SMALL, NOW - 10 * MINUTE),
        item(EP4, NOW - 2 * DAY),
        item("[Haru] Kage Post - 06 (1080p)", NOW - MINUTE),
        item(OTHER, NOW - 10 * MINUTE),
    ]);
    assert_eq!(rig.look().await.queued, 1);
    rig.look().await;
    assert_eq!(rig.got().await, [AKI5]);
    let by: (String, Option<i64>) = sqlx::query_as("SELECT picked_by, rule_id FROM torrents")
        .fetch_one(&rig.db.reader)
        .await
        .unwrap();
    assert_eq!(by, ("group".to_string(), None));
    let said = rig.said().await;
    assert!(said.contains(&format!("grab match: {AKI5}")), "{said:?}");
    assert!(
        said.contains(&format!("seen group_before: {EP4}")),
        "{said:?}"
    );
    assert!(
        said.contains(&format!("seen group_new: {OTHER}")),
        "{said:?}"
    );
    let groups: i64 = rig
        .one("SELECT COUNT(*) FROM rule_decisions WHERE group_id IS NOT NULL")
        .await;
    assert_eq!(groups, said.len() as i64);

    // Not followed any more: what was only shown goes, what it fetched stays and is still said.
    set(&rig.db, Mode::Anime, "aki", Change::default())
        .await
        .unwrap();
    assert!(rig.groups(Mode::Anime).await.is_empty());
    assert_eq!(rig.said().await, [format!("grab match: {AKI5}")]);
    assert_eq!(rig.drops(true).await, ["group grab match: Kage Post"]);
    assert_eq!(rig.got().await, [AKI5]);
}

#[tokio::test]
async fn a_group_leaves_alone_what_has_a_rule_or_is_not_on_the_list() {
    for (status, rule, why) in [
        ("paused", None, "group_list"),
        ("current", Some(false), "group_rule"),
    ] {
        let rig = Rig::with_group(takes(true)).await;
        rig.on_shelf(SERIES, status).await;
        if let Some(enabled) = rule {
            rig.follow(|rule| rule.enabled = enabled).await;
        }
        rig.lists(&[item(AKI5, NOW - MINUTE)]);
        rig.look().await;
        assert_eq!(rig.got().await, Vec::<String>::new());
        assert_eq!(rig.said().await, [format!("seen {why}: {AKI5}")]);
    }
    // The rule looks after it, with what it asks for.
    let rig = Rig::with_group(takes(true)).await;
    rig.follow(|rule| {
        rule.start_from = Some(1.0);
        rule.prefs = asking(|prefs| prefs.groups = groups(&[("Haru", 0)]));
    })
    .await;
    rig.lists(&[item(AKI5, NOW - MINUTE)]);
    rig.look().await;
    assert_eq!(rig.said().await, [format!("skip group: {AKI5}")]);
}

#[tokio::test]
async fn what_is_out_of_sight_is_neither_shown_nor_fetched() {
    let mut rig = Rig::with_group(takes(true)).await;
    rig.on_shelf(SERIES, "current").await;
    rig.sql("UPDATE series SET metadata_json = json_object('adult', json('true'))")
        .await;
    rig.lists(&[item(AKI5, NOW - MINUTE)]);
    rig.look().await;
    assert!(rig.got().await.is_empty());
    assert!(rig.said().await.is_empty());

    // A hidden category.
    rig.sql(
        "UPDATE series SET metadata_json = NULL; \
         INSERT INTO collections (id, mode, name, position, hidden, created_at) VALUES (1, 'anime', 'x', 0, 1, 0); \
         INSERT INTO collection_items (collection_id, series_id, position) VALUES (1, 1, 0); \
         INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES ('veil', '1', 0);",
    )
    .await;
    rig.look().await;
    assert!(rig.got().await.is_empty());
    assert!(rig.said().await.is_empty());

    // What nobody knows comes from a source that is 18+: it is gone with the others when 18+ is hidden again.
    rig.sql("UPDATE sources SET manifest_json = json_set(manifest_json, '$.nsfw', json('true')), settings_json = json_object('allow18', json('true'))")
        .await;
    rig.hide18 = false;
    rig.matcher
        .anilist()
        .remember(Mode::Anime, "mori no uta", Vec::new());
    rig.lists(&[item(OTHER, NOW - MINUTE)]);
    rig.now += HOUR;
    rig.look().await;
    assert_eq!(rig.drops(false).await.len(), 1);
    assert!(rig.drops(true).await.is_empty());
}

#[tokio::test]
async fn a_group_belongs_to_one_mode() {
    let rig = Rig::with_group(takes(true)).await;
    rig.on_shelf(SERIES, "current").await;
    rig.lists(&[item(AKI5, NOW - MINUTE)]);
    assert_eq!(rig.look_for(Mode::Manga).await, Looked::default());
    assert!(rig.groups(Mode::Manga).await.is_empty());
    assert!(rig.said().await.is_empty());
    assert!(rig.got().await.is_empty());
}

#[tokio::test]
async fn a_new_series_joins_with_what_came_out() {
    let rig = Rig::with_group(takes(true)).await;
    rig.knows(77, "Mori no Uta");
    // Nobody answers for the third one.
    let unsure = "[Aki] Something Else - 02 (1080p)";
    rig.matcher
        .anilist()
        .remember(Mode::Anime, "something else", Vec::new());
    rig.lists(&[
        item("[Aki] Mori no Uta - 02 (1080p)", NOW - 7 * DAY),
        item(OTHER, NOW - MINUTE),
        item(unsure, NOW - MINUTE),
    ]);
    assert_eq!(rig.look().await.queued, 1);
    assert_eq!(rig.got().await, [OTHER]);
    let shelf: Vec<(String, String)> = sqlx::query_as(
        "SELECT s.title_romaji, li.list_status FROM library_items li JOIN series s ON s.id = li.series_id",
    )
    .fetch_all(&rig.db.reader)
    .await
    .unwrap();
    assert_eq!(shelf, [("Mori no Uta".to_string(), "current".to_string())]);
    let said = rig.said().await;
    assert!(
        said.contains(&format!("seen group_unknown: {unsure}")),
        "{said:?}"
    );

    // The user takes it out: it does not come back.
    rig.sql("UPDATE library_items SET deleted_at = 1").await;
    let next = "[Aki] Mori no Uta - 04 (1080p)";
    rig.lists(&[item(next, NOW - MINUTE)]);
    rig.look().await;
    assert_eq!(rig.got().await, [OTHER]);
    assert!(
        rig.said()
            .await
            .contains(&format!("seen group_new: {next}"))
    );
}

#[tokio::test]
async fn too_many_new_series_wait_for_the_user_and_join_when_they_say_yes() {
    let rig = Rig::with_group(takes(true)).await;
    let names =
        ["Umi", "Kawa", "Yama", "Hoshi", "Tsuki", "Kumo"].map(|one| format!("{one} Gatari"));
    let items: Vec<Item> = names
        .iter()
        .map(|name| item(&format!("[Aki] {name} - 01 (1080p)"), NOW - MINUTE))
        .collect();
    for (at, name) in names.iter().enumerate() {
        rig.knows(100 + at as i64, name);
    }
    rig.lists(&items);
    for _ in 0..2 {
        assert_eq!(
            rig.look().await,
            Looked {
                queued: 0,
                waiting: 6
            }
        );
    }
    let shelf: i64 = rig.one("SELECT COUNT(*) FROM library_items").await;
    assert_eq!(shelf, 0);
    let asks = store::open(&rig.db, Mode::Anime, true).await.unwrap();
    assert_eq!(asks.len(), 6);
    assert!(asks.iter().all(|one| one.reason == "many_new"));
    let (yes, no) = (asks[0].id.unwrap(), asks[1].id.unwrap());
    rig.rules.answer(&rig.hands(), yes, true).await.unwrap();
    rig.rules.answer(&rig.hands(), no, false).await.unwrap();
    assert_eq!(rig.got().await, [asks[0].title.clone()]);
    let shelf: Vec<i64> = sqlx::query_scalar("SELECT series_id FROM library_items")
        .fetch_all(&rig.db.reader)
        .await
        .unwrap();
    assert_eq!(shelf, [asks[0].series_id.unwrap()]);
    assert_eq!(rig.look().await.waiting, 4);

    // The questions outlive the group, so nothing waits without one.
    set(&rig.db, Mode::Anime, "Aki", Change::default())
        .await
        .unwrap();
    let left = store::open(&rig.db, Mode::Anime, true).await.unwrap();
    assert_eq!(left.len(), 4);
    let (yes, no) = (left[0].id.unwrap(), left[1].id.unwrap());
    rig.rules.answer(&rig.hands(), yes, true).await.unwrap();
    rig.rules.answer(&rig.hands(), no, false).await.unwrap();
    assert!(rig.got().await.contains(&left[0].title));
    assert_eq!(
        store::open(&rig.db, Mode::Anime, true).await.unwrap().len(),
        2
    );
}

#[tokio::test]
async fn a_switch_counts_from_when_it_is_switched_on() {
    let rig = Rig::with_group(ONLY_SHOWN).await;
    let since = || async {
        let at: i64 = rig.one("SELECT created_at FROM followed_groups").await;
        at
    };
    let was = since().await;
    set(&rig.db, Mode::Anime, "AKI", ONLY_SHOWN).await.unwrap();
    assert_eq!(since().await, was);
    set(&rig.db, Mode::Anime, "Aki", takes(false))
        .await
        .unwrap();
    assert_ne!(since().await, was);
    assert_eq!(
        rig.groups(Mode::Anime).await,
        [("Aki".to_string(), true, false, None)]
    );
    for bad in ["", "  ", "[]"] {
        assert!(set(&rig.db, Mode::Anime, bad, ONLY_SHOWN).await.is_err());
    }
}
