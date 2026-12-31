//! Videos outside the Library: where each was left and what was picked, for the ones opened last.

use std::path::Path;

use sqlx::query::Query;
use sqlx::sqlite::{SqliteArguments, SqliteRow};
use sqlx::{AssertSqlSafe, Row, Sqlite};

use super::added::Elsewhere;
use super::fitted::{self, Fit};
use super::picture::Picture;
use super::tracks::{Pick, TrackKind};
use crate::db::{Db, Priority, path_key};
use crate::error::IpcError;

const KEPT: i64 = 200;

/// What was picked for a series, or for a video without one. `None`: as usual.
#[derive(Debug, Clone, Default, PartialEq)]
pub(super) struct Picks {
    pub audio: Option<Pick>,
    pub subs: Option<Pick>,
    pub speed: Option<f64>,
    pub audio_delay_ms: Option<i64>,
    pub sub_delay_ms: Option<i64>,
    pub picture: Option<Picture>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub(super) struct Left {
    pub position_s: f64,
    pub picks: Picks,
}

/// How something is watched, beside its tracks (F123).
#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Habit {
    Speed(f64),
    /// In milliseconds. More: later.
    Delay(TrackKind, i64),
    Picture(Picture),
}

impl Habit {
    fn column(self) -> &'static str {
        match self {
            Self::Speed(_) => "speed",
            Self::Delay(TrackKind::Audio, _) => "audio_delay_ms",
            Self::Delay(TrackKind::Subs, _) => "sub_delay_ms",
            Self::Picture(_) => "picture",
        }
    }

    /// Its place is `?2`. As usual means that nothing is kept.
    fn bind(self, query: Bound) -> Bound {
        match self {
            Self::Speed(rate) => query.bind(Some(rate).filter(|rate| (rate - 1.0).abs() > 0.001)),
            Self::Delay(_, ms) => query.bind(Some(ms).filter(|ms| *ms != 0)),
            Self::Picture(picture) => query.bind(picture.kept()),
        }
    }
}

type Bound = Query<'static, Sqlite, SqliteArguments>;

const PICKS: &str = "audio_track, sub_track, speed, audio_delay_ms, sub_delay_ms, picture";

fn picks(row: &SqliteRow) -> Result<Picks, sqlx::Error> {
    Ok(Picks {
        audio: read(row.try_get("audio_track")?),
        subs: read(row.try_get("sub_track")?),
        speed: row.try_get("speed")?,
        audio_delay_ms: row.try_get("audio_delay_ms")?,
        sub_delay_ms: row.try_get("sub_delay_ms")?,
        picture: row
            .try_get::<Option<String>, _>("picture")?
            .and_then(|text| serde_json::from_str(&text).ok()),
    })
}

fn key(path: &Path) -> String {
    path_key(&path.to_string_lossy())
}

/// Notes that it was opened, and says where it was left.
pub(super) async fn open(db: &Db, path: &Path) -> Result<Left, IpcError> {
    let (key, now) = (key(path), crate::clock::now_ms());
    let row = sqlx::query(AssertSqlSafe(format!(
        "SELECT position_s, {PICKS} FROM opened_videos WHERE path_key = ?1"
    )))
    .bind(key.clone())
    .fetch_optional(&db.reader)
    .await?;
    let left = match row {
        Some(row) => Left {
            position_s: row.try_get("position_s")?,
            picks: picks(&row)?,
        },
        None => Left::default(),
    };
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            sqlx::query(
                "INSERT INTO opened_videos (path_key, opened_at) VALUES (?1, ?2) \
                 ON CONFLICT (path_key) DO UPDATE SET opened_at = excluded.opened_at",
            )
            .bind(key)
            .bind(now)
            .execute(&mut *conn)
            .await?;
            sqlx::query(
                "DELETE FROM opened_videos WHERE path_key NOT IN \
                 (SELECT path_key FROM opened_videos ORDER BY opened_at DESC, rowid DESC LIMIT ?1)",
            )
            .bind(KEPT)
            .execute(conn)
            .await?;
            Ok(())
        })
    })
    .await?;
    Ok(left)
}

/// What was watched to the end, or only begun, starts again. A row that was forgotten meanwhile stays forgotten.
pub(super) async fn leave(
    db: &Db,
    path: &Path,
    position_s: f64,
    duration_s: f64,
) -> Result<(), IpcError> {
    let over = duration_s > 0.0 && position_s >= duration_s * 0.95;
    let position_s = if over || position_s < 5.0 {
        0.0
    } else {
        position_s
    };
    note(db, path, position_s, duration_s).await
}

/// Where it is, also at the end: a download that is not in the Library yet can have been watched already (F120).
pub(super) async fn note(
    db: &Db,
    path: &Path,
    position_s: f64,
    duration_s: f64,
) -> Result<(), IpcError> {
    db.execute(
        Priority::Background,
        sqlx::query(
            "UPDATE opened_videos SET position_s = ?2, duration_s = ?3 WHERE path_key = ?1",
        )
        .bind(key(path))
        .bind(position_s)
        .bind(duration_s),
    )
    .await?;
    Ok(())
}

pub(super) async fn picked(
    db: &Db,
    path: &Path,
    kind: TrackKind,
    pick: &Pick,
) -> Result<(), IpcError> {
    let sql = match kind {
        TrackKind::Audio => "UPDATE opened_videos SET audio_track = ?2 WHERE path_key = ?1",
        TrackKind::Subs => "UPDATE opened_videos SET sub_track = ?2 WHERE path_key = ?1",
    };
    db.execute(
        Priority::User,
        sqlx::query(sql).bind(key(path)).bind(written(pick)),
    )
    .await?;
    Ok(())
}

/// The subtitles that were added to it and lie elsewhere (F44).
pub(super) async fn subtitles(db: &Db, path: &Path) -> Result<Vec<Elsewhere>, IpcError> {
    let query = "SELECT sub_files FROM opened_videos WHERE path_key = ?1";
    let kept: Option<Option<String>> = sqlx::query_scalar(query)
        .bind(key(path))
        .fetch_optional(&db.reader)
        .await?;
    Ok(elsewhere(kept.flatten()))
}

pub(super) async fn set_subtitles(
    db: &Db,
    path: &Path,
    subtitles: &[Elsewhere],
) -> Result<(), IpcError> {
    let kept = (!subtitles.is_empty())
        .then(|| serde_json::to_string(subtitles).ok())
        .flatten();
    let query = sqlx::query("UPDATE opened_videos SET sub_files = ?2 WHERE path_key = ?1");
    db.execute(Priority::User, query.bind(key(path)).bind(kept))
        .await?;
    Ok(())
}

/// Its subtitles that were fitted to its sound.
pub(super) async fn fits(db: &Db, path: &Path) -> Result<Vec<Fit>, IpcError> {
    let query = "SELECT sub_fits FROM opened_videos WHERE path_key = ?1";
    let kept: Option<Option<String>> = sqlx::query_scalar(query)
        .bind(key(path))
        .fetch_optional(&db.reader)
        .await?;
    Ok(fitted::read(kept.flatten()))
}

pub(super) async fn set_fits(db: &Db, path: &Path, fits: &[Fit]) -> Result<(), IpcError> {
    let query = sqlx::query("UPDATE opened_videos SET sub_fits = ?2 WHERE path_key = ?1");
    let query = query.bind(key(path)).bind(fitted::written(fits));
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// Also of an episode: they belong to one file, never to its series.
pub(super) async fn fits_of_file(db: &Db, file_id: i64) -> Result<Vec<Fit>, IpcError> {
    let query = "SELECT sub_fits FROM file_prefs WHERE file_id = ?1";
    let kept: Option<Option<String>> = sqlx::query_scalar(query)
        .bind(file_id)
        .fetch_optional(&db.reader)
        .await?;
    Ok(fitted::read(kept.flatten()))
}

pub(super) async fn set_fits_of_file(db: &Db, file_id: i64, fits: &[Fit]) -> Result<(), IpcError> {
    let query = Owner::File(file_id)
        .upsert("sub_fits")
        .bind(fitted::written(fits))
        .bind(crate::clock::now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

fn elsewhere(text: Option<String>) -> Vec<Elsewhere> {
    text.and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

/// What was known of a video that is in the Library now, or gone.
#[derive(Debug, Clone, Default, PartialEq)]
pub(super) struct Taken {
    pub position_s: f64,
    pub duration_s: f64,
    pub picks: Picks,
    pub subtitles: Vec<Elsewhere>,
}

/// It is forgotten here.
pub(super) async fn take(db: &Db, path: &Path) -> Result<Option<Taken>, IpcError> {
    let key = key(path);
    let row = sqlx::query(AssertSqlSafe(format!(
        "SELECT position_s, duration_s, sub_files, {PICKS} FROM opened_videos WHERE path_key = ?1"
    )))
    .bind(key.clone())
    .fetch_optional(&db.reader)
    .await?;
    let Some(row) = row else { return Ok(None) };
    let query = sqlx::query("DELETE FROM opened_videos WHERE path_key = ?1").bind(key);
    db.execute(Priority::User, query).await?;
    Ok(Some(Taken {
        position_s: row.try_get("position_s")?,
        duration_s: row.try_get::<Option<f64>, _>("duration_s")?.unwrap_or(0.0),
        picks: picks(&row)?,
        subtitles: elsewhere(row.try_get("sub_files")?),
    }))
}

pub(super) async fn forget(db: &Db) -> Result<(), IpcError> {
    db.execute(Priority::User, sqlx::query("DELETE FROM opened_videos"))
        .await?;
    Ok(())
}

/// Whose way of watching it is, in the Library.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Owner {
    Series(i64),
    /// A file that belongs to no series.
    File(i64),
}

impl Owner {
    /// Its table, the column that names it, and its number.
    fn place(self) -> (&'static str, &'static str, i64) {
        match self {
            Self::Series(id) => ("series_prefs", "series_id", id),
            Self::File(id) => ("file_prefs", "file_id", id),
        }
    }

    /// Changes one column. Its value is `?2`.
    fn upsert(self, column: &str) -> Bound {
        let (table, key, id) = self.place();
        let sql = format!(
            "INSERT INTO {table} ({key}, {column}, updated_at) VALUES (?1, ?2, ?3) \
             ON CONFLICT ({key}) DO UPDATE SET {column} = excluded.{column}, updated_at = excluded.updated_at"
        );
        sqlx::query(AssertSqlSafe(sql)).bind(id)
    }
}

/// What was picked for it.
pub(super) async fn of(db: &Db, owner: Owner) -> Result<Picks, IpcError> {
    let (table, key, id) = owner.place();
    let row = sqlx::query(AssertSqlSafe(format!(
        "SELECT {PICKS} FROM {table} WHERE {key} = ?1"
    )))
    .bind(id)
    .fetch_optional(&db.reader)
    .await?;
    Ok(row.as_ref().map(picks).transpose()?.unwrap_or_default())
}

pub(super) async fn habit(db: &Db, path: &Path, habit: Habit) -> Result<(), IpcError> {
    let sql = format!(
        "UPDATE opened_videos SET {} = ?2 WHERE path_key = ?1",
        habit.column()
    );
    let query = habit.bind(sqlx::query(AssertSqlSafe(sql)).bind(key(path)));
    db.execute(Priority::User, query).await?;
    Ok(())
}

pub(super) async fn habit_of(db: &Db, owner: Owner, habit: Habit) -> Result<(), IpcError> {
    let query = habit
        .bind(owner.upsert(habit.column()))
        .bind(crate::clock::now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// How late the subtitles of this file are, when it goes its own way.
pub(super) async fn delay_of_file(db: &Db, file_id: i64) -> Result<Option<i64>, IpcError> {
    let query = "SELECT sub_delay_ms FROM file_delays WHERE file_id = ?1";
    Ok(sqlx::query_scalar(query)
        .bind(file_id)
        .fetch_optional(&db.reader)
        .await?)
}

/// `None`: it goes with its series again.
pub(super) async fn delay_file(db: &Db, file_id: i64, ms: Option<i64>) -> Result<(), IpcError> {
    let query = match ms {
        Some(ms) => sqlx::query(
            "INSERT INTO file_delays (file_id, sub_delay_ms) VALUES (?1, ?2) \
             ON CONFLICT (file_id) DO UPDATE SET sub_delay_ms = excluded.sub_delay_ms",
        )
        .bind(file_id)
        .bind(ms),
        None => sqlx::query("DELETE FROM file_delays WHERE file_id = ?1").bind(file_id),
    };
    db.execute(Priority::User, query).await?;
    Ok(())
}

pub(super) async fn picked_of(
    db: &Db,
    owner: Owner,
    kind: TrackKind,
    pick: &Pick,
) -> Result<(), IpcError> {
    let column = match kind {
        TrackKind::Audio => "audio_track",
        TrackKind::Subs => "sub_track",
    };
    let query = owner
        .upsert(column)
        .bind(written(pick))
        .bind(crate::clock::now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// A download that is in the Library now is watched as it was before. With a series it goes by that.
pub(super) async fn hand_over(db: &Db, file_id: i64, picks: &Picks) -> Result<(), IpcError> {
    if *picks == Picks::default() {
        return Ok(());
    }
    let query = sqlx::query(
        "INSERT INTO file_prefs (file_id, audio_track, sub_track, speed, audio_delay_ms, sub_delay_ms, picture, updated_at) \
         SELECT id, ?2, ?3, ?4, ?5, ?6, ?7, ?8 FROM files WHERE id = ?1 AND series_id IS NULL \
         ON CONFLICT (file_id) DO NOTHING",
    )
    .bind(file_id)
    .bind(picks.audio.as_ref().map(written))
    .bind(picks.subs.as_ref().map(written))
    .bind(picks.speed)
    .bind(picks.audio_delay_ms)
    .bind(picks.sub_delay_ms)
    .bind(picks.picture.and_then(Picture::kept))
    .bind(crate::clock::now_ms());
    db.execute(Priority::User, query).await?;
    Ok(())
}

fn read(text: Option<String>) -> Option<Pick> {
    serde_json::from_str(&text?).ok()
}

fn written(pick: &Pick) -> String {
    serde_json::to_string(pick).unwrap_or_else(|_| "{}".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    #[tokio::test]
    async fn it_goes_on_where_it_was_left_until_it_is_forgotten() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let film = dir.path().join("Film.mkv");
        assert_eq!(open(&db, &film).await.unwrap(), Left::default());
        leave(&db, &film, 600.0, 6000.0).await.unwrap();
        let off = Pick {
            off: true,
            ..Pick::default()
        };
        picked(&db, &film, TrackKind::Subs, &off).await.unwrap();
        let left = open(&db, &film).await.unwrap();
        assert_eq!(
            (left.position_s, left.picks.audio, left.picks.subs),
            (600.0, None, Some(off))
        );
        // The end, and a glance.
        for position in [5900.0, 2.0] {
            leave(&db, &film, position, 6000.0).await.unwrap();
            assert_eq!(open(&db, &film).await.unwrap().position_s, 0.0);
        }
        forget(&db).await.unwrap();
        leave(&db, &film, 600.0, 6000.0).await.unwrap();
        let kept: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM opened_videos")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(kept, 0);
    }

    async fn a_file(db: &Db, series: Option<i64>) {
        let sql = "INSERT INTO files (id, path, size_bytes, mtime, seen_at, series_id) VALUES (1, 'C:/a.mkv', 1, 1, 0, ?1) \
                   ON CONFLICT DO UPDATE SET series_id = excluded.series_id";
        db.execute(Priority::User, sqlx::query(sql).bind(series))
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn a_download_without_a_series_is_watched_as_before_once_it_is_filed() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        db.execute(
            Priority::User,
            sqlx::query("INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'A', 0, 0)"),
        )
        .await
        .unwrap();
        let film = dir.path().join("Film.mkv");
        let spanish = Pick {
            lang: Some("es".into()),
            title: Some("Film.es.srt".into()),
            off: false,
        };
        open(&db, &film).await.unwrap();
        picked(&db, &film, TrackKind::Subs, &spanish).await.unwrap();
        habit(&db, &film, Habit::Speed(1.5)).await.unwrap();
        let taken = take(&db, &film).await.unwrap().unwrap();
        // An episode goes by its series, which knows it already.
        a_file(&db, Some(1)).await;
        hand_over(&db, 1, &taken.picks).await.unwrap();
        assert_eq!(of(&db, Owner::File(1)).await.unwrap(), Picks::default());
        a_file(&db, None).await;
        hand_over(&db, 1, &taken.picks).await.unwrap();
        let picks = of(&db, Owner::File(1)).await.unwrap();
        assert_eq!((picks.subs, picks.speed), (Some(spanish), Some(1.5)));
        // It goes with its file.
        db.execute(Priority::User, sqlx::query("DELETE FROM files"))
            .await
            .unwrap();
        assert_eq!(of(&db, Owner::File(1)).await.unwrap(), Picks::default());
    }

    #[tokio::test]
    async fn how_it_is_watched_is_kept_until_it_is_as_usual() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let film = dir.path().join("Film.mkv");
        open(&db, &film).await.unwrap();
        db.execute(
            Priority::User,
            sqlx::query("INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'A', 0, 0)"),
        )
        .await
        .unwrap();
        a_file(&db, None).await;
        let owners = [Owner::Series(1), Owner::File(1)];
        for owner in owners {
            assert_eq!(of(&db, owner).await.unwrap(), Picks::default());
        }
        for (rate, kept) in [(1.25, Some(1.25)), (1.0, None)] {
            habit(&db, &film, Habit::Speed(rate)).await.unwrap();
            assert_eq!(open(&db, &film).await.unwrap().picks.speed, kept);
            for owner in owners {
                habit_of(&db, owner, Habit::Speed(rate)).await.unwrap();
                assert_eq!(of(&db, owner).await.unwrap().speed, kept);
            }
        }
        for (ms, kept) in [(-250, Some(-250)), (0, None)] {
            let late = Habit::Delay(TrackKind::Subs, ms);
            habit(&db, &film, late).await.unwrap();
            let left = open(&db, &film).await.unwrap().picks;
            assert_eq!((left.sub_delay_ms, left.audio_delay_ms), (kept, None));
            for owner in owners {
                habit_of(&db, owner, late).await.unwrap();
                assert_eq!(of(&db, owner).await.unwrap().sub_delay_ms, kept);
            }
        }
        let filled = Picture {
            fill: true,
            ..Picture::default()
        };
        for (picture, kept) in [(filled, Some(filled)), (Picture::default(), None)] {
            habit(&db, &film, Habit::Picture(picture)).await.unwrap();
            assert_eq!(open(&db, &film).await.unwrap().picks.picture, kept);
            for owner in owners {
                habit_of(&db, owner, Habit::Picture(picture)).await.unwrap();
                assert_eq!(of(&db, owner).await.unwrap().picture, kept);
            }
        }
    }

    #[tokio::test]
    async fn one_file_can_have_a_delay_of_its_own() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        a_file(&db, None).await;
        // 0 is an answer too: the others are late, this one is not.
        for ms in [Some(400), Some(0), None] {
            delay_file(&db, 1, ms).await.unwrap();
            assert_eq!(delay_of_file(&db, 1).await.unwrap(), ms);
        }
    }

    #[tokio::test]
    async fn what_was_fitted_is_kept_for_its_file() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let film = dir.path().join("Film.mkv");
        a_file(&db, None).await;
        open(&db, &film).await.unwrap();
        let text = r#"[{"lang":"es","title":"es.srt","beside":true,"ms":8300,"stretch":1.0}]"#;
        let fits = fitted::read(Some(text.into()));
        for kept in [fits, Vec::new()] {
            set_fits(&db, &film, &kept).await.unwrap();
            assert_eq!(super::fits(&db, &film).await.unwrap(), kept);
            set_fits_of_file(&db, 1, &kept).await.unwrap();
            assert_eq!(fits_of_file(&db, 1).await.unwrap(), kept);
        }
    }

    #[tokio::test]
    async fn subtitles_from_elsewhere_go_with_their_video() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let film = dir.path().join("Film.mkv");
        let subs = [Elsewhere {
            path: r"D:\subs\ñ.srt".into(),
            lang: Some("es".into()),
        }];
        // Nothing is kept of a video that was forgotten meanwhile.
        set_subtitles(&db, &film, &subs).await.unwrap();
        assert!(subtitles(&db, &film).await.unwrap().is_empty());
        open(&db, &film).await.unwrap();
        set_subtitles(&db, &film, &subs).await.unwrap();
        assert_eq!(subtitles(&db, &film).await.unwrap(), subs);
        let taken = take(&db, &film).await.unwrap().unwrap();
        assert_eq!(taken.subtitles, subs);
        assert_eq!(take(&db, &film).await.unwrap(), None);
    }

    #[tokio::test]
    async fn only_the_last_ones_are_kept() {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for number in 0..KEPT + 3 {
            open(&db, &dir.path().join(format!("{number}.mkv")))
                .await
                .unwrap();
        }
        let kept: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM opened_videos")
            .fetch_one(&db.reader)
            .await
            .unwrap();
        assert_eq!(kept, KEPT);
    }
}
