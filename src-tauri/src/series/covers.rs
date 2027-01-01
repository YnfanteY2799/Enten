//! The user's own covers (F128): kept in the database, and shown wherever the series has a cover.
//!
//! The page gets one through an address of the app's own, so the lists stay small. That of the tracker stays in `series.cover_url`.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use base64::{Engine, engine::general_purpose::STANDARD as BASE64};
use reqwest::Client;
use tauri::http::{Response, StatusCode, header};
use tauri::{AppHandle, Manager};
use tokio::io::AsyncReadExt;

use super::SeriesCard;
use super::pictures::{Kind, Miss, Pictures, asked_for, beside, kind_of, url_of};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;
use crate::library::{Frames, own_folders};
use crate::lock::LockService;
use crate::player::{watch::small_of, whole_capture};
use crate::settings::Mode;
use crate::sources::SourceEngine;
use crate::trackers::ids::{Ids, ids_sql};
use crate::trackers::{Provider, SeriesRef};

/// The scheme of the addresses. `tauri.conf.json` allows it under `img-src`.
pub const SCHEME: &str = "enten-cover";

/// Where a picture is, up to the number of its series. The webviews of Windows and Android only know `http` addresses.
#[cfg(any(windows, target_os = "android"))]
macro_rules! cover_base {
    () => {
        "http://enten-cover.localhost/"
    };
}
#[cfg(not(any(windows, target_os = "android")))]
macro_rules! cover_base {
    () => {
        "enten-cover://localhost/"
    };
}
pub(crate) use cover_base;

/// The cover to show of `series s`: the user's own, else the tracker's, which is kept here for the library, else what lies beside
/// its files.
macro_rules! cover_sql {
    () => {
        concat!(
            "COALESCE((SELECT '",
            $crate::series::covers::cover_base!(),
            "' || own.series_id || '?v=' || own.updated_at FROM series_covers own WHERE own.series_id = s.id), ",
            $crate::series::pictures::tracker_cover_sql!(),
            ", (SELECT '",
            $crate::series::covers::cover_base!(),
            "' || s.id || '/file?v=' || kept.on_disk_bytes FROM library_items kept \
               WHERE kept.series_id = s.id AND kept.deleted_at IS NULL AND kept.on_disk_bytes > 0))"
        )
    };
}
pub(crate) use cover_sql;

/// The colour that goes with [`cover_sql`].
macro_rules! cover_color_sql {
    () => {
        "COALESCE((SELECT own.color FROM series_covers own WHERE own.series_id = s.id), s.cover_color)"
    };
}
pub(crate) use cover_color_sql;

const MOST_BYTES: usize = 400 * 1024;
const MOST_WIDE: u16 = 600;
const MOST_HIGH: u16 = 900;

fn wrong(message: &str) -> IpcError {
    IpcError::new("invalid_args", message)
}

/// Width and height of a JPEG, from its frame header. `None` when it is not a whole one.
fn jpeg_size(bytes: &[u8]) -> Option<(u16, u16)> {
    if !bytes.starts_with(&[0xff, 0xd8, 0xff]) || !bytes.ends_with(&[0xff, 0xd9]) {
        return None;
    }
    let two = |at: usize| Some(u16::from_be_bytes([*bytes.get(at)?, *bytes.get(at + 1)?]));
    let mut at = 2;
    loop {
        if *bytes.get(at)? != 0xff {
            return None;
        }
        match *bytes.get(at + 1)? {
            0xff => at += 1,
            // The frame headers. C4, C8 and CC are other things.
            0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf => {
                return Some((two(at + 7)?, two(at + 5)?));
            }
            // The picture began without saying how large it is.
            0xda => return None,
            _ => at += 2 + usize::from(two(at + 2)?.max(2)),
        }
    }
}

fn is_color(color: &str) -> bool {
    color.len() == 7
        && color.starts_with('#')
        && color[1..].bytes().all(|one| one.is_ascii_hexdigit())
}

/// `series_cover_set`. `None` brings AniList's cover back.
pub(crate) async fn set(
    db: &Db,
    series_id: i64,
    image: Option<&str>,
    color: Option<String>,
) -> Result<(), IpcError> {
    let image = image
        .map(|image| {
            let heavy = || wrong("a cover has at most 400 KB");
            // Before it is decoded: this many letters can only be a larger one.
            if image.len() > MOST_BYTES.div_ceil(3) * 4 {
                return Err(heavy());
            }
            let bytes = BASE64
                .decode(image)
                .map_err(|_| wrong("the cover is not base64"))?;
            if bytes.len() > MOST_BYTES {
                return Err(heavy());
            }
            match jpeg_size(&bytes) {
                Some((1..=MOST_WIDE, 1..=MOST_HIGH)) => Ok(bytes),
                _ => Err(wrong("a cover is a JPEG of at most 600 x 900")),
            }
        })
        .transpose()?;
    if color.as_deref().is_some_and(|color| !is_color(color)) {
        return Err(wrong("a colour is #rrggbb"));
    }
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            let Some(image) = image else {
                sqlx::query("DELETE FROM series_covers WHERE series_id = ?1")
                    .bind(series_id)
                    .execute(&mut *conn)
                    .await?;
                return Ok(());
            };
            // Always later than the last one, or the page would keep the picture it has under that address.
            sqlx::query(
                "INSERT INTO series_covers (series_id, image, color, updated_at) VALUES (?1, ?2, ?3, ?4) \
                 ON CONFLICT (series_id) DO UPDATE SET image = excluded.image, color = excluded.color, \
                   updated_at = MAX(excluded.updated_at, series_covers.updated_at + 1)",
            )
            .bind(series_id)
            .bind(image)
            .bind(color)
            .bind(now_ms())
            .execute(&mut *conn)
            .await?;
            Ok(())
        })
    })
    .await
    .map_err(IpcError::from)
}

/// Puts the user's own covers on cards that came from a tracker, and takes the pictures off them that may not be fetched now.
/// `mode` is that of the IDs. AniList's count without it.
pub(crate) async fn dress<'a>(
    db: &Db,
    mode: Mode,
    cards: impl Iterator<Item = &'a mut SeriesCard>,
) -> Result<(), IpcError> {
    let own: Vec<(bool, Option<String>, String, Option<String>)> = sqlx::query_as(concat!(
        "SELECT s.mode = ?1, ",
        ids_sql!("s"),
        ", ",
        cover_sql!(),
        ", ",
        cover_color_sql!(),
        " FROM series_covers c JOIN series s ON s.id = c.series_id",
    ))
    .bind(mode.as_str())
    .fetch_all(&db.reader)
    .await?;
    let main = db.main();
    let mut covers: HashMap<SeriesRef, (String, Option<String>)> = HashMap::new();
    for (same, ids, cover, color) in own {
        for one in Ids::read(ids.as_deref()).all() {
            if same || one.provider == Provider::Anilist {
                covers.insert(one.clone(), (cover.clone(), color.clone()));
            }
        }
    }
    for card in cards {
        card.cover = main.shown(card.cover.take());
        card.banner = main.shown(card.banner.take());
        if let Some((cover, color)) = card.series_ref.as_ref().and_then(|one| covers.get(one)) {
            card.cover = Some(cover.clone());
            card.cover_color.clone_from(color);
        }
    }
    Ok(())
}

/// The file when it is a picture. Whatever stands in that place now, only a picture is given out, and its first bytes
/// say so before the rest is read: the other file can be of any size.
async fn picture_at(file: &Path) -> Option<Vec<u8>> {
    let mut opened = tokio::fs::File::open(file).await.ok()?;
    let mut bytes = Vec::new();
    (&mut opened).take(16).read_to_end(&mut bytes).await.ok()?;
    kind_of(&bytes)?;
    opened.read_to_end(&mut bytes).await.ok()?;
    Some(bytes)
}

/// `/12` is the user's own cover, `/12/cover` and `/12/banner` are the tracker's, and `/12/file` is what
/// lies beside its files. `/capture/12` is the small picture of a capture (F45).
async fn picture(
    lock: &LockService,
    db: &Db,
    (pictures, client): (&Pictures, &Client),
    captures: impl FnOnce(i64) -> Option<PathBuf>,
    roots: &[PathBuf],
    path: &str,
) -> Result<Vec<u8>, StatusCode> {
    // Nothing of the library is given out while Enten is locked.
    lock.require_unlocked().map_err(|_| StatusCode::FORBIDDEN)?;
    if let Some(id) = path.strip_prefix("/capture/") {
        // `/capture/12/whole` is what was captured, not its small picture.
        if let Some(id) = id.strip_suffix("/whole").and_then(|id| id.parse().ok()) {
            let file = whole_capture(db, id).await.ok_or(StatusCode::NOT_FOUND)?;
            return picture_at(&file).await.ok_or(StatusCode::NOT_FOUND);
        }
        let file = id
            .parse()
            .ok()
            .and_then(captures)
            .ok_or(StatusCode::NOT_FOUND)?;
        return tokio::fs::read(file)
            .await
            .map_err(|_| StatusCode::NOT_FOUND);
    }
    let lying = async |series: i64| {
        beside::of_files(db, series, roots)
            .await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
            .ok_or(StatusCode::NOT_FOUND)
    };
    if let Some(series) = path.trim_matches('/').strip_suffix("/file") {
        return lying(series.parse().map_err(|_| StatusCode::NOT_FOUND)?).await;
    }
    if let Some((series, kind)) = asked_for(path) {
        let url = url_of(db, series, kind)
            .await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
            .ok_or(StatusCode::NOT_FOUND)?;
        let client = db.main().may_fetch(&url).then_some(client);
        return match pictures.give(client, &url).await {
            Ok(given) => Ok(given),
            // It never comes while that is so.
            Err(_) if client.is_none() && kind == Kind::Cover => lying(series).await,
            Err(Miss::Away(_)) => Err(StatusCode::BAD_GATEWAY),
            Err(Miss::Wrong(_)) => Err(StatusCode::NOT_FOUND),
        };
    }
    let series_id: i64 = path
        .trim_matches('/')
        .parse()
        .map_err(|_| StatusCode::NOT_FOUND)?;
    sqlx::query_scalar("SELECT image FROM series_covers WHERE series_id = ?1")
        .bind(series_id)
        .fetch_optional(&db.reader)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
        .ok_or(StatusCode::NOT_FOUND)
}

/// `/frame/<video>/<which>`: a picture out of a video.
async fn frame(lock: &LockService, frames: &Frames, path: &str) -> Result<Vec<u8>, StatusCode> {
    lock.require_unlocked().map_err(|_| StatusCode::FORBIDDEN)?;
    let file = frames.file_of(path).ok_or(StatusCode::NOT_FOUND)?;
    tokio::fs::read(file)
        .await
        .map_err(|_| StatusCode::NOT_FOUND)
}

/// What the app answers under its own scheme.
pub async fn answer(app: &AppHandle, path: &str) -> Response<Vec<u8>> {
    let states = (
        app.try_state::<LockService>(),
        app.try_state::<Db>(),
        app.try_state::<Pictures>(),
        app.try_state::<SourceEngine>(),
    );
    let found = match states {
        (Some(lock), ..) if path.starts_with("/frame/") => match app.try_state::<Frames>() {
            Some(frames) => frame(&lock, &frames, path).await,
            None => Err(StatusCode::SERVICE_UNAVAILABLE),
        },
        (Some(lock), Some(db), Some(pictures), Some(sources)) => {
            let client = sources.http().client();
            let captures = |id| small_of(app, id);
            let roots = own_folders(app).await.unwrap_or_default();
            picture(&lock, &db, (&pictures, &client), captures, &roots, path).await
        }
        // Still starting.
        _ => Err(StatusCode::SERVICE_UNAVAILABLE),
    };
    let (status, body) = match found {
        Ok(image) => (StatusCode::OK, image),
        Err(status) => (status, Vec::new()),
    };
    let kind = kind_of(&body).unwrap_or("application/octet-stream");
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_TYPE, header::HeaderValue::from_static(kind));
    // The page reads the pixels for its dithered prints. Only this app's own pages know the scheme.
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        header::HeaderValue::from_static("*"),
    );
    // Not written to the webview's own cache on disk: it would outlive the cover, and the lock.
    headers.insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-store"),
    );
    response
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    /// The start and the end of a JPEG, with a comment before its frame header.
    fn jpeg(wide: u16, high: u16) -> Vec<u8> {
        let mut out = vec![
            0xff, 0xd8, 0xff, 0xfe, 0, 4, 1, 2, 0xff, 0xff, 0xc2, 0, 17, 8,
        ];
        out.extend(high.to_be_bytes());
        out.extend(wide.to_be_bytes());
        out.extend([0, 0, 0xff, 0xd9]);
        out
    }

    #[tokio::test]
    async fn a_capture_is_given_whole_and_another_file_in_its_place_is_not_read() {
        let dir = tempfile::tempdir().unwrap();
        let (picture, other) = (dir.path().join("a.jpg"), dir.path().join("b.jpg"));
        let mut whole = jpeg(600, 900);
        whole.extend(vec![7u8; 5000]);
        std::fs::write(&picture, &whole).unwrap();
        std::fs::write(&other, vec![b'x'; 5000]).unwrap();
        assert_eq!(picture_at(&picture).await, Some(whole));
        assert_eq!(picture_at(&other).await, None);
        // Shorter than what is looked at, and not there at all.
        std::fs::write(&other, b"GIF8").unwrap();
        assert_eq!(picture_at(&other).await.as_deref(), Some(&b"GIF8"[..]));
        assert_eq!(picture_at(&dir.path().join("none.jpg")).await, None);
    }

    #[test]
    fn only_a_whole_jpeg_has_a_size() {
        assert_eq!(jpeg_size(&jpeg(600, 900)), Some((600, 900)));
        assert_eq!(jpeg_size(b"\x89PNG\r\n\x1a\n"), None);
        assert_eq!(jpeg_size(b""), None);
        let whole = jpeg(600, 900);
        for cut in 0..whole.len() {
            assert_eq!(jpeg_size(&whole[..cut]), None, "cut at {cut}");
        }
        assert_eq!(jpeg_size(&[0xff, 0xd8, 0xff, 0xda, 0, 2, 0xff, 0xd9]), None);
    }

    async fn open() -> (tempfile::TempDir, Db) {
        let dir = tempfile::tempdir().unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        db.execute(
            Priority::User,
            sqlx::query(
                "INSERT INTO series (id, mode, anilist_id, title_romaji, cover_url, cover_color, created_at, updated_at) VALUES \
                 (1, 'anime', 11, 'One', 'https://a/1.jpg', '#111111', 0, 0), (2, 'anime', 12, 'Two', 'https://a/2.jpg', NULL, 0, 0)",
            ),
        )
        .await
        .unwrap();
        db.execute(
            Priority::User,
            sqlx::query(crate::trackers::ids::FROM_COLUMNS),
        )
        .await
        .unwrap();
        (dir, db)
    }

    async fn shown(db: &Db, id: i64) -> (String, Option<String>) {
        sqlx::query_as(concat!(
            "SELECT ",
            cover_sql!(),
            ", ",
            cover_color_sql!(),
            " FROM series s WHERE s.id = ?1"
        ))
        .bind(id)
        .fetch_one(&db.reader)
        .await
        .unwrap()
    }

    #[tokio::test]
    async fn an_own_cover_takes_the_place_of_anilists_until_it_is_given_back() {
        let (_dir, db) = open().await;
        let image = BASE64.encode(jpeg(600, 900));
        set(&db, 1, Some(&image), Some("#a0b1c2".into()))
            .await
            .unwrap();
        let (first, color) = shown(&db, 1).await;
        assert!(first.starts_with(concat!(cover_base!(), "1?v=")), "{first}");
        assert_eq!(color.as_deref(), Some("#a0b1c2"));
        assert_eq!(shown(&db, 2).await.0, "https://a/2.jpg");

        // Right after it: the address has to be another one. Without a colour it is AniList's.
        set(&db, 1, Some(&image), None).await.unwrap();
        let (second, color) = shown(&db, 1).await;
        assert_ne!(first, second);
        assert_eq!(color.as_deref(), Some("#111111"));

        set(&db, 1, None, None).await.unwrap();
        assert_eq!(shown(&db, 1).await.0, "https://a/1.jpg");
    }

    #[tokio::test]
    async fn a_picture_is_given_out_only_while_enten_is_unlocked() {
        let (dir, db) = open().await;
        let bytes = jpeg(300, 450);
        let from = (&Pictures::new(dir.path()), &Client::new());
        set(&db, 1, Some(&BASE64.encode(&bytes)), None)
            .await
            .unwrap();
        let (open, locked) = (LockService::held(false), LockService::held(true));
        assert_eq!(
            picture(&open, &db, from, |_| None, &[], "/1").await,
            Ok(bytes)
        );
        // The covers of these two are not at AniList, so nobody is asked for them.
        for path in [
            "/2",
            "/99",
            "/",
            "/x",
            "/1/2",
            "/../1",
            "/1/cover",
            "/1/banner",
            "/99/cover",
            "/capture/3",
            "/capture/../1",
        ] {
            assert_eq!(
                picture(&open, &db, from, |_| None, &[], path).await,
                Err(StatusCode::NOT_FOUND),
                "{path}"
            );
        }
        for path in ["/1", "/2", "/1/cover"] {
            assert_eq!(
                picture(&locked, &db, from, |_| None, &[], path).await,
                Err(StatusCode::FORBIDDEN)
            );
        }
    }

    #[tokio::test]
    async fn anything_else_is_refused() {
        let (_dir, db) = open().await;
        let code = |result: Result<(), IpcError>| result.unwrap_err().code;
        let of = |bytes: &[u8]| BASE64.encode(bytes);
        for image in [
            of(b"<svg/>"),
            of(&jpeg(601, 900)),
            of(&jpeg(600, 901)),
            of(&jpeg(0, 900)),
            "not base64!".to_string(),
        ] {
            assert_eq!(
                code(set(&db, 1, Some(&image), None).await),
                "invalid_args",
                "{image}"
            );
        }
        let mut heavy = jpeg(600, 900);
        heavy.truncate(heavy.len() - 2);
        heavy.resize(MOST_BYTES, 0);
        heavy.extend([0xff, 0xd9]);
        assert_eq!(
            code(set(&db, 1, Some(&of(&heavy)), None).await),
            "invalid_args"
        );
        let fine = of(&jpeg(600, 900));
        for color in ["red", "#12345", "#12345é"] {
            assert_eq!(
                code(set(&db, 1, Some(&fine), Some(color.into())).await),
                "invalid_args"
            );
        }
        assert_eq!(shown(&db, 1).await.0, "https://a/1.jpg");
    }

    #[tokio::test]
    async fn cards_from_anilist_get_the_own_cover_too() {
        let (_dir, db) = open().await;
        let image = BASE64.encode(jpeg(300, 450));
        set(&db, 2, Some(&image), Some("#222222".into()))
            .await
            .unwrap();
        let card = |anilist_id| -> SeriesCard {
            let media = serde_json::from_value(serde_json::json!({ "id": anilist_id })).unwrap();
            SeriesCard::from_media(&media, None)
        };
        let mut cards = [card(11), card(12), card(13)];
        dress(&db, Mode::Anime, cards.iter_mut()).await.unwrap();
        assert_eq!((&cards[0].cover, &cards[2].cover), (&None, &None));
        assert!(cards[1].cover.as_ref().unwrap().contains("/2?v="));
        assert_eq!(cards[1].cover_color.as_deref(), Some("#222222"));
    }
}
