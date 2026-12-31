//! Tests of the info files.

use super::super::scan::scan;
use super::*;
use crate::db::{self, Priority};

struct Rig {
    dir: tempfile::TempDir,
    db: Db,
    kept: Kept,
}

impl Rig {
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for name in ["Anime", "Manga"] {
            std::fs::create_dir_all(dir.path().join(name)).unwrap();
        }
        let rig = Self {
            dir,
            db,
            kept: Kept::default(),
        };
        rig.run(
            "INSERT INTO series (id, mode, anilist_id, title_romaji, title_user, created_at, updated_at) VALUES \
             (1, 'anime', 101, 'Frieren', 'My elf', 0, 0), (2, 'anime', 102, 'Vinland Saga', NULL, 0, 0), \
             (3, 'anime', 103, 'Vinland Saga Season 2', NULL, 0, 0), (4, 'manga', 104, 'Berserk', NULL, 0, 0), \
             (5, 'anime', NULL, 'Not on AniList', NULL, 0, 0)",
        )
        .await;
        rig.run(crate::trackers::ids::FROM_COLUMNS).await;
        rig
    }

    async fn run(&self, sql: &str) {
        let sql = sql.to_string();
        self.db
            .write(Priority::User, move |conn| {
                Box::pin(async move {
                    sqlx::raw_sql(sqlx::AssertSqlSafe(sql))
                        .execute(&mut *conn)
                        .await?;
                    Ok(())
                })
            })
            .await
            .unwrap();
    }

    fn at(&self, path: &str) -> PathBuf {
        self.dir.path().join(path)
    }

    fn roots(&self) -> Vec<Root> {
        let root = |mode, name: &str| Root::new(mode, &self.at(name).to_string_lossy());
        vec![root(Mode::Anime, "Anime"), root(Mode::Manga, "Manga")]
    }

    /// Files with the series they have, after a scan.
    async fn put(&self, files: &[(&str, i64)]) {
        for (path, _) in files {
            let path = self.at(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, path.to_string_lossy().as_bytes()).unwrap();
        }
        scan(&self.db, &self.roots(), None, true).await.unwrap();
        for (path, series) in files {
            let path: PathBuf = self.at(path).components().collect();
            let query = sqlx::query("UPDATE files SET series_id = NULLIF(?2, 0) WHERE path = ?1")
                .bind(path.to_string_lossy().into_owned())
                .bind(series);
            assert_eq!(
                self.db
                    .execute(Priority::User, query)
                    .await
                    .unwrap()
                    .rows_affected(),
                1,
                "{path:?}"
            );
        }
    }

    async fn settle(&mut self) -> (usize, usize) {
        settle(&self.db, self.roots(), &mut self.kept)
            .await
            .unwrap()
    }

    /// Every folder with an info file, and the entry in it.
    fn infos(&self) -> Vec<(String, i64)> {
        let mut found = Vec::new();
        let mut folders = vec![self.dir.path().to_path_buf()];
        while let Some(folder) = folders.pop() {
            if let Some(info) = read(&folder) {
                let below = folder.strip_prefix(self.dir.path()).unwrap();
                found.push((below.to_string_lossy().replace('\\', "/"), info.anilist));
            }
            for entry in std::fs::read_dir(&folder).unwrap().flatten() {
                if entry.path().is_dir() {
                    folders.push(entry.path());
                }
            }
        }
        found.sort();
        found
    }
}

fn is(folder: &str, anilist: i64) -> (String, i64) {
    (folder.to_string(), anilist)
}

#[tokio::test]
async fn each_series_has_one_in_its_own_folder() {
    let mut rig = Rig::new().await;
    rig.put(&[
        ("Anime/Romance/Frieren/Season 01/Frieren - 01.mkv", 1),
        ("Anime/Vinland Saga/Season 1/01.mkv", 2),
        ("Anime/Vinland Saga/Season 2/01.mkv", 3),
        ("Anime/Vinland Saga/Season 2/Odd name - 02.mkv", 3),
        ("Anime/loose.mkv", 1),
        ("Anime/Favorites/Frieren - 02.mkv", 1),
        ("Anime/Private/Private - 01.mkv", 5),
        ("Manga/Berserk/Chapters/c012/1.jpg", 4),
        ("Manga/Berserk/Chapters/c012/2.jpg", 4),
        ("Manga/Berserk/Berserk v01.cbz", 4),
    ])
    .await;
    assert_eq!(rig.settle().await, (4, 0));
    assert_eq!(
        rig.infos(),
        [
            is("Anime/Romance/Frieren", 101),
            is("Anime/Vinland Saga/Season 1", 102),
            is("Anime/Vinland Saga/Season 2", 103),
            is("Manga/Berserk", 104),
        ]
    );
    // Nothing about the user but the title they gave it.
    let text = std::fs::read_to_string(rig.at("Anime/Romance/Frieren/.enten/series.json")).unwrap();
    let json: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(
        json,
        serde_json::json!({
            "enten": 1, "mode": "anime", "anilist": 101, "title": "My elf",
            "series": { "romaji": "Frieren" }, "names": [{ "name": "frieren" }]
        })
    );
    let second = read(&rig.at("Anime/Vinland Saga/Season 2")).unwrap();
    let names: Vec<(&str, u32)> = second
        .names
        .iter()
        .map(|name| (name.name.as_str(), name.season))
        .collect();
    assert_eq!(names, [("odd name", 2), ("vinland saga", 2)]);
    // A scan does not see them, and nothing is written twice.
    let report = scan(&rig.db, &rig.roots(), None, true).await.unwrap();
    assert!(!report.changed());
    assert_eq!(rig.settle().await, (0, 0));
    rig.kept.forget();
    assert_eq!(rig.settle().await, (0, 0));
}

#[tokio::test]
async fn a_folder_that_holds_two_series_has_none() {
    let mut rig = Rig::new().await;
    rig.put(&[("Anime/Vinland Saga/Vinland Saga - 01.mkv", 2)])
        .await;
    rig.settle().await;
    assert_eq!(rig.infos(), [is("Anime/Vinland Saga", 102)]);
    // A file that waits for a series is no other series.
    rig.put(&[("Anime/Vinland Saga/what is this.mkv", 0)]).await;
    rig.settle().await;
    assert_eq!(rig.infos(), [is("Anime/Vinland Saga", 102)]);
    rig.put(&[("Anime/Vinland Saga/Season 2/01.mkv", 3)]).await;
    assert_eq!(rig.settle().await, (1, 1));
    assert_eq!(rig.infos(), [is("Anime/Vinland Saga/Season 2", 103)]);
    assert!(!rig.at("Anime/Vinland Saga/.enten").exists());
}

#[tokio::test]
async fn one_with_only_extras_left_keeps_it_in_its_own_folder() {
    let mut rig = Rig::new().await;
    rig.put(&[("Anime/Frieren/Extras/NCOP/Frieren - NCOP1.mkv", 1)])
        .await;
    rig.settle().await;
    assert_eq!(rig.infos(), [is("Anime/Frieren", 101)]);
}

#[tokio::test]
async fn a_folder_of_qbittorrent_is_left_as_it_is() {
    let mut rig = Rig::new().await;
    rig.put(&[
        ("Anime/Frieren/Frieren - 01.mkv", 1),
        ("Anime/Vinland Saga/Vinland Saga - 01.mkv", 2),
    ])
    .await;
    let theirs = r#"{"enten":1,"mode":"anime","anilist":7}"#;
    std::fs::create_dir(rig.at("Anime/Frieren/.enten")).unwrap();
    std::fs::write(rig.at("Anime/Frieren/.enten/series.json"), theirs).unwrap();
    rig.run("UPDATE files SET origin = 'import' WHERE series_id = 1")
        .await;
    rig.settle().await;
    let both = [is("Anime/Frieren", 7), is("Anime/Vinland Saga", 102)];
    assert_eq!(rig.infos(), both);
    let cleared = clear(&rig.db, rig.roots()).await.unwrap();
    assert_eq!((cleared.removed, cleared.left, cleared.offline), (1, 0, 0));
    assert_eq!(rig.infos(), [is("Anime/Frieren", 7)]);
}

#[tokio::test]
async fn what_changes_is_written_again_and_old_names_stay() {
    let mut rig = Rig::new().await;
    rig.put(&[("Anime/Frieren/Sousou - 01.mkv", 1)]).await;
    rig.settle().await;
    rig.run("UPDATE series SET title_user = NULL WHERE id = 1")
        .await;
    std::fs::remove_file(rig.at("Anime/Frieren/Sousou - 01.mkv")).unwrap();
    rig.put(&[("Anime/Frieren/Frieren - 02.mkv", 1)]).await;
    rig.settle().await;
    let info = read(&rig.at("Anime/Frieren")).unwrap();
    assert_eq!((info.title.as_deref(), info.names.len()), (None, 2));
    // Another series: its names are not those of the first one.
    rig.run("UPDATE files SET series_id = 2").await;
    rig.settle().await;
    let info = read(&rig.at("Anime/Frieren")).unwrap();
    assert_eq!((info.anilist, info.names.len()), (102, 1));
}

#[tokio::test]
async fn a_drive_that_is_away_gets_its_file_when_it_is_back() {
    let mut rig = Rig::new().await;
    rig.put(&[("Anime/Frieren/Frieren - 01.mkv", 1)]).await;
    std::fs::rename(rig.at("Anime"), rig.at("away")).unwrap();
    assert_eq!(rig.settle().await, (0, 0));
    assert_eq!(clear(&rig.db, rig.roots()).await.unwrap().offline, 1);
    std::fs::rename(rig.at("away"), rig.at("Anime")).unwrap();
    assert_eq!(rig.settle().await, (1, 0));
}

#[test]
fn what_makes_no_sense_is_not_read_nor_touched() {
    let dir = tempfile::tempdir().unwrap();
    let home = dir.path().join(".enten");
    std::fs::create_dir(&home).unwrap();
    let write_down = |text: &str| std::fs::write(home.join(FILE), text).unwrap();
    let large = format!(
        r#"{{"enten":1,"mode":"anime","anilist":1,"title":"{}"}}"#,
        "a".repeat(70_000)
    );
    for wrong in [
        "",
        "not json",
        r#"{"mode":"anime","anilist":1}"#,
        r#"{"enten":1,"mode":"anime","anilist":-5}"#,
        r#"{"enten":1,"mode":"film","anilist":5}"#,
        &large,
    ] {
        write_down(wrong);
        assert!(read(dir.path()).is_none(), "{wrong:.40}");
        assert!(matches!(set(dir.path(), None), Ok(Set::Same)));
        assert_eq!(std::fs::read_to_string(home.join(FILE)).unwrap(), wrong);
    }
    // From a later version: read, and left as it is.
    write_down(
        r#"{"enten":2,"mode":"anime","anilist":5,"title":" a\nb ","new":[1],"series":{"format":"<b>","units":-4,"more":1}}"#,
    );
    let info = read(dir.path()).unwrap();
    assert_eq!(info.title.as_deref(), Some("a b"));
    assert_eq!(info.series, Facts::default());
    assert!(matches!(set(dir.path(), None), Ok(Set::Same)));
    assert!(info.media().is_none());
}

#[test]
fn an_empty_folder_can_go_and_one_with_something_stays() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().to_path_buf();
    let folder = root.join("Frieren");
    let fill = || {
        std::fs::create_dir_all(folder.join(FOLDER)).unwrap();
        std::fs::write(folder.join(FOLDER).join(FILE), "{}").unwrap();
    };
    fill();
    let gone = folder.join("Frieren - 01.mkv");
    super::super::remove_empty_parents(&gone, std::slice::from_ref(&root));
    assert!(!folder.exists() && root.exists());

    fill();
    std::fs::write(folder.join("cover.jpg"), "mine").unwrap();
    super::super::remove_empty_parents(&gone, std::slice::from_ref(&root));
    assert!(folder.join(FOLDER).join(FILE).exists());
    std::fs::remove_file(folder.join("cover.jpg")).unwrap();
    // Something that is not of Enten in its own folder.
    std::fs::write(folder.join(FOLDER).join("mine.txt"), "mine").unwrap();
    super::super::remove_empty_parents(&gone, std::slice::from_ref(&root));
    assert!(folder.join(FOLDER).join("mine.txt").exists());
}
