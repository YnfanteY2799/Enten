//! What the user took in Enten's own player (F45): the rows behind *Captures* on the Series page. The files are the user's own.

use std::path::{Path, PathBuf};

use serde::Serialize;
use sqlx::Row;

use super::Playing;
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::series::covers::cover_base;

/// As the note of a series.
const LONGEST_NOTE: usize = 2000;
/// What the page may get in one piece.
const MOST_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum CaptureKind {
    Still,
    Clip,
    Gif,
}

impl CaptureKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Still => "still",
            Self::Clip => "clip",
            Self::Gif => "gif",
        }
    }

    fn from_label(label: &str) -> Self {
        match label {
            "clip" => Self::Clip,
            "gif" => Self::Gif,
            _ => Self::Still,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Capture {
    /// `None`: of a video outside the Library, which has no gallery.
    pub id: Option<i64>,
    pub series_id: Option<i64>,
    pub unit: Option<Playing>,
    pub kind: CaptureKind,
    pub path: PathBuf,
    pub position_s: f64,
    /// `None` for a still.
    pub duration_s: Option<f64>,
    pub note: Option<String>,
    pub created_at: i64,
    /// The file was moved or deleted.
    pub missing: bool,
    /// The address of a small picture of it.
    pub picture: Option<String>,
}

/// What was taken, before it has a row.
#[derive(Debug, Clone)]
pub(super) struct Taken {
    pub series_id: Option<i64>,
    pub unit_id: Option<i64>,
    pub unit: Option<Playing>,
    pub kind: CaptureKind,
    pub path: PathBuf,
    pub position_s: f64,
    pub duration_s: Option<f64>,
}

/// The small picture of a capture, in Enten's own data.
pub(super) fn small(images: &Path, id: i64) -> PathBuf {
    images.join("captures").join(format!("{id}.jpg"))
}

fn picture_of(id: i64) -> String {
    format!("{}capture/{id}", cover_base!())
}

/// Writes it down. One of a video outside the Library is only a file.
pub(super) async fn add(db: &Db, taken: Taken) -> Result<Capture, IpcError> {
    let created_at = now_ms();
    let id = match taken.series_id {
        Some(series_id) => {
            let query = sqlx::query(
                "INSERT INTO captures (series_id, unit_id, kind, path, position_s, duration_s, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            )
            .bind(series_id)
            .bind(taken.unit_id)
            .bind(taken.kind.as_str())
            .bind(taken.path.to_string_lossy().into_owned())
            .bind(taken.position_s)
            .bind(taken.duration_s)
            .bind(created_at);
            Some(db.execute(Priority::User, query).await?.last_insert_rowid())
        }
        None => None,
    };
    Ok(Capture {
        id,
        series_id: taken.series_id,
        unit: taken.unit,
        kind: taken.kind,
        path: taken.path,
        position_s: taken.position_s,
        duration_s: taken.duration_s,
        note: None,
        created_at,
        missing: false,
        picture: id.map(picture_of),
    })
}

/// The captures of a series, the newest first.
pub async fn of_series(db: &Db, series_id: i64) -> Result<Vec<Capture>, IpcError> {
    let rows = sqlx::query(
        "SELECT c.id, c.kind, c.path, COALESCE(c.position_s, 0.0) AS position_s, c.duration_s, c.note, c.created_at, \
                u.kind AS unit_kind, u.number AS unit_number \
         FROM captures c LEFT JOIN units u ON u.id = c.unit_id WHERE c.series_id = ?1 ORDER BY c.created_at DESC, c.id DESC",
    )
    .bind(series_id)
    .fetch_all(&db.reader)
    .await?;
    let mut all = Vec::with_capacity(rows.len());
    for row in rows {
        let id: i64 = row.try_get("id")?;
        let kind: String = row.try_get("kind")?;
        let unit: Option<String> = row.try_get("unit_kind")?;
        let number: Option<f64> = row.try_get("unit_number")?;
        let path = PathBuf::from(row.try_get::<String, _>("path")?);
        all.push(Capture {
            id: Some(id),
            series_id: Some(series_id),
            unit: unit
                .zip(number)
                .map(|(kind, number)| Playing { kind, number }),
            kind: CaptureKind::from_label(&kind),
            missing: !tokio::fs::try_exists(&path).await.unwrap_or(false),
            path,
            position_s: row.try_get("position_s")?,
            duration_s: row.try_get("duration_s")?,
            note: row.try_get("note")?,
            created_at: row.try_get("created_at")?,
            picture: Some(picture_of(id)),
        });
    }
    Ok(all)
}

/// The still or the GIF itself, for the page. A clip is played, not shown.
pub async fn whole(db: &Db, id: i64) -> Option<PathBuf> {
    let path: Option<String> =
        sqlx::query_scalar("SELECT path FROM captures WHERE id = ?1 AND kind <> 'clip'")
            .bind(id)
            .fetch_optional(&db.reader)
            .await
            .ok()?;
    let path = PathBuf::from(path?);
    let file = tokio::fs::metadata(&path).await.ok()?;
    (file.is_file() && file.len() <= MOST_BYTES).then_some(path)
}

/// An empty note is none.
pub async fn set_note(db: &Db, id: i64, note: &str) -> Result<(), IpcError> {
    let note: String = note.trim().chars().take(LONGEST_NOTE).collect();
    let query = sqlx::query("UPDATE captures SET note = NULLIF(?2, '') WHERE id = ?1")
        .bind(id)
        .bind(note);
    match db.execute(Priority::User, query).await?.rows_affected() {
        0 => Err(gone()),
        _ => Ok(()),
    }
}

fn gone() -> IpcError {
    IpcError::new("not_found", "no such capture")
}

/// Takes it out of the gallery. `bin`: what happens to its file, which goes to the recycle bin and never away for good.
pub(super) async fn remove<F>(db: &Db, images: &Path, id: i64, bin: F) -> Result<(), IpcError>
where
    F: FnOnce(PathBuf) -> Result<(), String> + Send + 'static,
{
    let path: String = sqlx::query_scalar("SELECT path FROM captures WHERE id = ?1")
        .bind(id)
        .fetch_optional(&db.reader)
        .await?
        .ok_or_else(gone)?;
    let path = PathBuf::from(path);
    if tokio::fs::try_exists(&path).await.unwrap_or(false) {
        tokio::task::spawn_blocking(move || bin(path))
            .await
            .map_err(|e| IpcError::new("internal", e.to_string()))?
            .map_err(|e| IpcError::new("capture_failed", e))?;
    }
    let query = sqlx::query("DELETE FROM captures WHERE id = ?1").bind(id);
    db.execute(Priority::User, query).await?;
    let _ = tokio::fs::remove_file(small(images, id)).await;
    Ok(())
}

/// Small pictures without a row: their series is gone.
pub(super) async fn sweep(db: &Db, images: &Path) -> Result<(), IpcError> {
    let kept: Vec<i64> = sqlx::query_scalar("SELECT id FROM captures")
        .fetch_all(&db.reader)
        .await?;
    let Ok(mut files) = tokio::fs::read_dir(images.join("captures")).await else {
        return Ok(());
    };
    while let Ok(Some(file)) = files.next_entry().await {
        let name = file.file_name().to_string_lossy().into_owned();
        let id = name
            .strip_suffix(".jpg")
            .and_then(|id| id.parse::<i64>().ok());
        if id.is_some_and(|id| !kept.contains(&id)) {
            let _ = tokio::fs::remove_file(file.path()).await;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        for sql in [
            "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'A', 0, 0)",
            "INSERT INTO units (id, series_id, kind, number) VALUES (5, 1, 'episode', 3)",
        ] {
            db.execute(Priority::User, sqlx::query(sql)).await.unwrap();
        }
        (dir, db)
    }

    fn taken(series_id: Option<i64>, path: PathBuf) -> Taken {
        Taken {
            series_id,
            unit_id: series_id.map(|_| 5),
            unit: None,
            kind: CaptureKind::Gif,
            path,
            position_s: 12.5,
            duration_s: Some(5.0),
        }
    }

    #[tokio::test]
    async fn the_gallery_has_what_was_taken_with_its_notes() {
        let (dir, db) = open().await;
        let file = dir.path().join("a.gif");
        std::fs::write(&file, b"GIF89a").unwrap();
        let one = add(&db, taken(Some(1), file.clone())).await.unwrap();
        let two = add(&db, taken(Some(1), dir.path().join("gone.gif")))
            .await
            .unwrap();
        assert_eq!(whole(&db, one.id.unwrap()).await, Some(file.clone()));
        assert_eq!(whole(&db, two.id.unwrap()).await, None);
        // Of a video outside the Library: a file, and nothing more.
        let other = add(&db, taken(None, file.clone())).await.unwrap();
        assert_eq!((other.id, other.picture), (None, None));

        set_note(&db, one.id.unwrap(), "  the jump ").await.unwrap();
        let all = of_series(&db, 1).await.unwrap();
        assert_eq!(all.len(), 2);
        let first = all.iter().find(|c| c.id == one.id).unwrap();
        assert_eq!(first.note.as_deref(), Some("the jump"));
        assert_eq!(first.unit.as_ref().map(|unit| unit.number), Some(3.0));
        assert!(!first.missing);
        assert!(all.iter().any(|c| c.id == two.id && c.missing));
        set_note(&db, one.id.unwrap(), " ").await.unwrap();
        assert!(set_note(&db, 99, "x").await.is_err());
        assert!(
            of_series(&db, 1)
                .await
                .unwrap()
                .iter()
                .all(|c| c.note.is_none())
        );
    }

    #[tokio::test]
    async fn one_that_is_removed_goes_to_the_bin_and_its_small_picture_goes_away() {
        let (dir, db) = open().await;
        let file = dir.path().join("a.gif");
        std::fs::write(&file, b"GIF89a").unwrap();
        let id = add(&db, taken(Some(1), file)).await.unwrap().id.unwrap();
        let picture = small(dir.path(), id);
        std::fs::create_dir_all(picture.parent().unwrap()).unwrap();
        std::fs::write(&picture, b"x").unwrap();

        // The bin refuses: everything stays.
        let refused = remove(&db, dir.path(), id, |_| Err("no".into())).await;
        assert!(refused.is_err());
        assert_eq!(of_series(&db, 1).await.unwrap().len(), 1);

        let binned = |path: PathBuf| std::fs::remove_file(path).map_err(|e| e.to_string());
        remove(&db, dir.path(), id, binned).await.unwrap();
        assert!(of_series(&db, 1).await.unwrap().is_empty());
        assert!(!picture.exists());
        assert!(remove(&db, dir.path(), id, |_| Ok(())).await.is_err());
    }

    #[tokio::test]
    async fn small_pictures_go_with_their_series() {
        let (dir, db) = open().await;
        let id = add(&db, taken(Some(1), "a.gif".into())).await.unwrap().id;
        let (kept, lost) = (small(dir.path(), id.unwrap()), small(dir.path(), 77));
        std::fs::create_dir_all(kept.parent().unwrap()).unwrap();
        for file in [&kept, &lost] {
            std::fs::write(file, b"x").unwrap();
        }
        sweep(&db, dir.path()).await.unwrap();
        assert!(kept.exists() && !lost.exists());
    }
}
