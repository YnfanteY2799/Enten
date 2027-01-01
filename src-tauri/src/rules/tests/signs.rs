//! What the results of a search are to the user.

use super::super::signs::{Shown, Signs, signs};
use super::*;
use crate::sources::SearchHit;

fn hit(title: &str) -> SearchHit {
    SearchHit {
        title: title.into(),
        magnet: None,
        torrent_url: None,
        infohash: None,
        size_bytes: None,
        seeders: Some(5),
        leechers: None,
        published_unix: None,
        trusted: false,
        remake: false,
        category: None,
        details_url: None,
        source_id: "test.a".into(),
        also_on: Vec::new(),
        source_count: 1,
        rank: 0,
    }
}

impl Rig {
    async fn signs(&self, titles: &[&str]) -> Vec<Signs> {
        self.signs_of(titles.iter().map(|title| hit(title)).collect())
            .await
    }

    async fn signs_of(&self, hits: Vec<SearchHit>) -> Vec<Signs> {
        let shown = hits
            .into_iter()
            .map(|hit| Shown {
                key: hit.title.clone(),
                hit,
            })
            .collect();
        signs(&self.db, Mode::Anime, shown, self.hide18, false)
            .await
            .unwrap()
    }

    /// Episodes 1 to 6: the first three are on the disk, and the first two were watched.
    async fn with_some() -> Self {
        let rig = Self::watching(0, 0, &[1, 2, 3]).await;
        rig.sql(
            "INSERT INTO progress (unit_id, completed, fraction, updated_at) VALUES (1, 1, 1, 1), (2, 1, 1, 1);",
        )
        .await;
        rig
    }
}

fn says(signs: &[Signs]) -> Vec<String> {
    let word = |on: bool, word: &str| {
        if on {
            format!(" {word}")
        } else {
            String::new()
        }
    };
    signs
        .iter()
        .map(|one| {
            format!(
                "{}:{}{}{}{}",
                one.key,
                word(one.rule, "rule"),
                word(one.on_disk, "disk"),
                word(one.watched, "watched"),
                one.better_than
                    .as_ref()
                    .map(|have| format!(" bd over {have}"))
                    .unwrap_or_default()
            )
        })
        .collect()
}

#[tokio::test]
async fn what_is_here_and_what_was_watched_is_said() {
    let rig = Rig::with_some().await;
    let all = [
        "[Aki] Kage Post - 01 (1080p)",
        "[Aki] Kage Post - 03 (1080p)",
        "[Aki] Kage Post - 04 (1080p)",
        "[Aki] Kage Post - 01-03 (1080p) [Batch]",
        "[Aki] Kage Post - 01-04 (1080p) [Batch]",
        "[Aki] Something Else - 01 (1080p)",
    ];
    assert_eq!(
        says(&rig.signs(&all).await),
        [
            "[Aki] Kage Post - 01 (1080p): disk watched",
            "[Aki] Kage Post - 03 (1080p): disk",
            "[Aki] Kage Post - 01-03 (1080p) [Batch]: disk",
        ],
        "only when all of it is there"
    );
}

#[tokio::test]
async fn a_disc_is_better_than_a_file_that_is_known_to_be_no_disc() {
    let rig = Rig::with_some().await;
    rig.sql(
        r#"UPDATE files SET quality = '{"source":"WEB"}' WHERE unit_id = 1; UPDATE files SET quality = '{"source":"BD"}' WHERE unit_id = 2;"#,
    )
    .await;
    let all = [
        "[Aki] Kage Post - 01 (BD 1080p)",
        "[Aki] Kage Post - 02 (BD 1080p)",
        "[Aki] Kage Post - 03 (BD 1080p)",
        "[Aki] Kage Post - 04 (BD 1080p)",
        "[Aki] Kage Post - 01 (WEB 1080p)",
    ];
    assert_eq!(
        says(&rig.signs(&all).await),
        [
            "[Aki] Kage Post - 01 (BD 1080p): disk watched bd over WEB",
            "[Aki] Kage Post - 02 (BD 1080p): disk watched",
            "[Aki] Kage Post - 03 (BD 1080p): disk",
            "[Aki] Kage Post - 01 (WEB 1080p): disk watched",
        ]
    );
}

#[tokio::test]
async fn what_the_rule_asks_for_is_said_and_nothing_of_a_paused_one() {
    let rig = Rig::with_some().await;
    rig.follow(|rule| {
        rule.source_ids = vec!["test.b".into()];
        rule.backup_source_ids = vec!["test.a".into()];
        rule.prefs = asking(|prefs| {
            prefs.resolution = Some("1080p".into());
            prefs.groups = groups(&[("Aki", 0)]);
            prefs.batches = Some(Batches::Never);
        });
    })
    .await;
    let all = [
        "[Aki] Kage Post - 05 (1080p)",
        "[Aki] Kage Post - 05 (720p)",
        "[Haru] Kage Post - 05 (1080p)",
        "[Aki] Kage Post - 05-06 (1080p) [Batch]",
    ];
    assert_eq!(
        says(&rig.signs(&all).await),
        ["[Aki] Kage Post - 05 (1080p): rule"]
    );
    let mut elsewhere = hit(all[0]);
    elsewhere.source_id = "test.c".into();
    assert!(rig.signs_of(vec![elsewhere.clone()]).await.is_empty());
    elsewhere.also_on = vec!["test.b".into()];
    assert_eq!(rig.signs_of(vec![elsewhere]).await.len(), 1);
    rig.sql("UPDATE follow_rules SET enabled = 0").await;
    assert!(rig.signs(&all).await.is_empty());
}

#[tokio::test]
async fn a_hidden_series_says_nothing() {
    let rig = Rig::with_some().await;
    let one = ["[Aki] Kage Post - 01 (1080p)"];
    assert_eq!(rig.signs(&one).await.len(), 1);
    rig.sql("UPDATE series SET metadata_json = '{\"adult\":true}' WHERE id = 1")
        .await;
    assert!(rig.signs(&one).await.is_empty());
    rig.sql(
        "UPDATE series SET metadata_json = '{}' WHERE id = 1; \
         INSERT INTO collections (id, mode, name, hidden, position, created_at) VALUES (1, 'anime', 'Mine', 1, 0, 0); \
         INSERT INTO collection_items (collection_id, series_id, position) VALUES (1, 1, 0); \
         INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES ('veil', '1', 0);",
    )
    .await;
    assert!(rig.signs(&one).await.is_empty());
}
