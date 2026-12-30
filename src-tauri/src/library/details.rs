//! *File details* (`docs/reference/library.md` §6.15): what one file of the library is, and what lies beside it.

use std::fs::File;
use std::path::{Path, PathBuf};

use serde::Serialize;
use sqlx::Row;

use super::adding::bring::pages_in;
use super::filing::blocking;
use super::layout::{base_of, ext_of, is_page};
use super::media::{Media, media_columns, media_join};
use super::moving::subtitles_of;
use crate::db::Db;
use crate::error::IpcError;
use crate::player::watch::probe::Line;

/// `FileDetails` in `ipc.md`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDetails {
    pub id: i64,
    pub path: String,
    pub name: String,
    /// Of all its pages, for a chapter made of images.
    pub bytes: i64,
    pub added_at: Option<i64>,
    pub group: Option<String>,
    /// Pages of a chapter or volume. `None` when Enten cannot count them.
    pub pages: Option<usize>,
    /// What is in a video. `None` until it was looked at.
    pub video: Option<VideoDetails>,
    pub beside: Vec<BesideFile>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoDetails {
    pub duration_s: Option<f64>,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub codec: Option<String>,
    pub depth: Option<i64>,
    /// `pq`, `hlg`, `dv`.
    pub hdr: Option<String>,
    pub(crate) audio: Vec<Line>,
    /// Only the ones inside it.
    pub(crate) subs: Vec<Line>,
}

/// A subtitle with the name of the video.
#[derive(Debug, Clone, Serialize)]
pub struct BesideFile {
    /// `None`: put there by hand, and not scanned yet.
    pub id: Option<i64>,
    pub name: String,
    /// What its name says, as `es`.
    pub lang: Option<String>,
}

pub async fn details(db: &Db, file_id: i64) -> Result<FileDetails, IpcError> {
    let row = sqlx::query(concat!(
        "SELECT f.id, f.path, f.size_bytes, f.added_at, json_extract(f.quality, '$.group') AS grp, ",
        media_columns!(),
        " FROM files f ",
        media_join!(),
        "WHERE f.id = ?1 AND f.missing_at IS NULL",
    ))
    .bind(file_id)
    .fetch_optional(&db.reader)
    .await?;
    let Some(row) = row else {
        return Err(IpcError::new("file_missing", "the file is not there"));
    };
    let path: String = row.try_get("path")?;
    let on_disk = PathBuf::from(&path);
    let (pages, all, beside) = blocking(move || {
        let (pages, all) = pages_of(&on_disk);
        Ok((pages, all, subtitles_of(&on_disk)))
    })
    .await?;

    let video = Media::read(&row)?.filter(|media| media.codec.is_some());
    let video = video.map(|media| VideoDetails {
        duration_s: media.duration_s,
        width: media.width,
        height: media.height,
        codec: media.codec,
        depth: media.depth,
        hdr: media.hdr,
        audio: media.audio,
        subs: media
            .subs
            .into_iter()
            .filter(|line| !beside.iter().any(|(_, rest)| is_that(line, rest)))
            .collect(),
    });

    let mut files = Vec::with_capacity(beside.len());
    for (path, rest) in beside {
        let path = path.to_string_lossy().into_owned();
        let id = sqlx::query_scalar("SELECT id FROM files WHERE path = ?1 AND missing_at IS NULL")
            .bind(&path)
            .fetch_optional(&db.reader)
            .await?;
        files.push(BesideFile {
            id,
            name: base_of(&path).to_string(),
            lang: said(&rest),
        });
    }
    files.sort_by(|a, b| a.name.cmp(&b.name));

    Ok(FileDetails {
        id: row.try_get("id")?,
        name: base_of(&path).to_string(),
        path,
        bytes: all.map_or(row.try_get("size_bytes")?, |all| all as i64),
        added_at: row.try_get("added_at")?,
        group: row.try_get("grp")?,
        pages,
        video,
        beside: files,
    })
}

/// mpv lists what lies beside a video too, and calls it by the end of its name: `es.srt`, or `srt` alone.
fn is_that(line: &Line, rest: &str) -> bool {
    let rest = rest.trim_start_matches('.');
    line.title
        .as_deref()
        .is_some_and(|title| title.eq_ignore_ascii_case(rest))
}

/// `.es-x-b.srt` is `es`.
fn said(rest: &str) -> Option<String> {
    let (tag, _) = rest.trim_start_matches('.').rsplit_once('.')?;
    let primary = tag.split('-').next()?.to_lowercase();
    let known = (2..=3).contains(&primary.len()) && primary.bytes().all(|b| b.is_ascii_lowercase());
    (known && primary != "und").then_some(primary)
}

/// How many pages there are, and how big they are when each is a file.
fn pages_of(path: &Path) -> (Option<usize>, Option<u64>) {
    let name = path.to_string_lossy();
    if is_page(&name) {
        let pages = pages_in(path.parent().unwrap_or(path));
        let all = pages.iter().map(|one| one.1).sum();
        return (Some(pages.len()), Some(all));
    }
    if !matches!(ext_of(&name).as_str(), "cbz" | "zip") {
        return (None, None);
    }
    let book = File::open(path)
        .ok()
        .and_then(|file| zip::ZipArchive::new(std::io::BufReader::new(file)).ok());
    let pages = book.map(|book| {
        let names = book.file_names();
        names.flatten().filter(|name| is_page(name)).count()
    });
    (pages, None)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, Priority};

    #[tokio::test]
    async fn a_video_says_what_is_in_it_and_what_lies_beside_it() {
        let dir = tempfile::tempdir().unwrap();
        let place = |name: &str| dir.path().join(name).to_string_lossy().into_owned();
        for name in [
            "One - 01.mkv",
            "One - 01.srt",
            "One - 01.es-x-b.ass",
            "One - 010.srt",
            "1.jpg",
            "2.jpg",
        ] {
            std::fs::write(place(name), name).unwrap();
        }
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let (video, subtitle, page) =
            (place("One - 01.mkv"), place("One - 01.srt"), place("1.jpg"));
        db.write(Priority::User, |conn| {
            Box::pin(async move {
                sqlx::query(
                    "INSERT INTO files (id, path, size_bytes, mtime, seen_at, added_at, quality) VALUES \
                     (1, ?1, 5, 7, 0, 99, '{\"group\":\"Lab\"}'), (2, ?2, 5, 7, 0, 0, NULL), (3, ?3, 5, 7, 0, 0, NULL)",
                )
                .bind(video)
                .bind(subtitle)
                .bind(page)
                .execute(&mut *conn)
                .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        let first = details(&db, 1).await.unwrap();
        assert!(first.video.is_none(), "nobody looked at it yet");
        assert_eq!(
            (first.added_at, first.group.as_deref()),
            (Some(99), Some("Lab"))
        );
        let beside: Vec<_> = first
            .beside
            .iter()
            .map(|one| (one.id, one.name.as_str(), one.lang.as_deref()))
            .collect();
        assert_eq!(
            beside,
            [
                (None, "One - 01.es-x-b.ass", Some("es")),
                (Some(2), "One - 01.srt", None)
            ],
            "episode 010 has its own"
        );

        let subs = r#"[{"lang":"eng","title":"Full","codec":"ass"},{"lang":null,"title":"srt","codec":"subrip"},{"lang":"es-x-b","title":"es-x-b.ass","codec":"ass"}]"#;
        let query = sqlx::query(
            "INSERT INTO file_media (file_id, size_bytes, mtime, looked_at, whole, duration_s, width, height, codec, depth, audio, subs) \
             VALUES (1, 5, 7, 1, 'ok', 1440.0, 1920, 1080, 'hevc', 10, '[{\"lang\":\"jpn\",\"title\":null,\"codec\":\"flac\"}]', ?1)",
        )
        .bind(subs);
        db.execute(Priority::User, query).await.unwrap();
        let video = details(&db, 1).await.unwrap().video.unwrap();
        assert_eq!((video.width, video.depth), (Some(1920), Some(10)));
        assert_eq!(video.audio.len(), 1);
        let inside: Vec<_> = video.subs.iter().map(|one| one.title.as_deref()).collect();
        assert_eq!(inside, [Some("Full")], "the others are the files beside it");

        let chapter = details(&db, 3).await.unwrap();
        assert_eq!((chapter.pages, chapter.bytes), (Some(2), 10));
        assert_eq!(details(&db, 9).await.unwrap_err().code, "file_missing");
    }
}
