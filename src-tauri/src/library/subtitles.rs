//! *Add a subtitle…* (`docs/reference/library.md` §6.15): subtitles from anywhere on this computer go beside a video of
//! the library, with its name, so that any player finds them. They are copied; the old ones stay where they are.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;

use super::adding::bring::check;
use super::adding::{Refused, mismatch};
use super::filing::{Settled, admit, blocking, copy_checked, free_path};
use super::layout::{base_of, ext_of, is_main, is_subtitle, strip_ext};
use super::moving::{Halt, same_bytes, subtitles_of, why};
use crate::db::{Db, json_ids, path_key};
use crate::error::IpcError;
use crate::settings::{Mode, Safety};

/// More than this for one video is a mistake.
const MOST: usize = 50;

#[derive(Debug, Clone, Deserialize)]
pub struct NewSubtitle {
    pub path: String,
    /// `en`, `es`. `None`: nobody said.
    pub lang: Option<String>,
}

/// `AddedSubtitles` in `ipc.md`.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddedSubtitles {
    /// How many went in. A pair of `.idx` and `.sub` is one.
    pub added: usize,
    /// Their rows, for *Undo*.
    pub file_ids: Vec<i64>,
    pub left: Vec<Refused>,
}

/// The video, and the series it is of.
pub(super) async fn video(db: &Db, file_id: i64) -> Result<(PathBuf, Option<i64>), IpcError> {
    let row: Option<(String, Option<i64>)> =
        sqlx::query_as("SELECT path, series_id FROM files WHERE id = ?1 AND missing_at IS NULL")
            .bind(file_id)
            .fetch_optional(&db.reader)
            .await?;
    let Some((path, series)) = row else {
        return Err(IpcError::new("file_missing", "the video is not there"));
    };
    if !is_main(Mode::Anime, &path) {
        return Err(IpcError::new("invalid_args", "that is no video"));
    }
    Ok((PathBuf::from(path), series))
}

/// `filing`: held while a file gets its name.
pub(super) async fn add(
    db: &Db,
    safety: &Safety,
    filing: &Mutex<()>,
    file_id: i64,
    picks: Vec<NewSubtitle>,
) -> Result<AddedSubtitles, IpcError> {
    if picks.is_empty() || picks.len() > MOST {
        return Err(IpcError::new("invalid_args", "too many files, or none"));
    }
    let bad = |pick: &NewSubtitle| {
        !Path::new(&pick.path).is_absolute() || !pick.lang.as_deref().is_none_or(is_language)
    };
    if picks.iter().any(bad) {
        return Err(IpcError::new("invalid_args", "that is no subtitle"));
    }
    let (video, series) = video(db, file_id).await?;
    let there = video.clone();
    if !blocking(move || Ok(there.is_file())).await? {
        return Err(IpcError::new("file_missing", "the video is not there"));
    }

    let mut out = AddedSubtitles::default();
    let mut done: Vec<String> = Vec::new();
    for NewSubtitle { path, lang } in picks {
        // Its other half was picked too.
        if done.contains(&path_key(&path)) {
            continue;
        }
        let source = PathBuf::from(&path);
        let pieces = blocking(move || Ok(pieces_of(&source))).await?;
        done.extend(pieces.iter().map(|one| path_key(&one.to_string_lossy())));
        match bring(db, safety, filing, &video, series, &pieces, lang).await {
            Ok(ids) => {
                out.added += 1;
                out.file_ids.extend(ids);
            }
            Err(Halt::Stays(reason) | Halt::Ends(reason)) => {
                out.left.push(Refused { path, reason })
            }
            Err(Halt::Stopped) => break,
        }
    }
    Ok(out)
}

/// What keeps one out that stays where it is and is only shown (F44). `None`: nothing.
pub(crate) async fn look_at(
    db: &Db,
    safety: &Safety,
    path: &str,
    lang: Option<&str>,
) -> Result<Option<String>, IpcError> {
    if !Path::new(path).is_absolute() || !lang.is_none_or(is_language) {
        return Err(IpcError::new("invalid_args", "that is no subtitle"));
    }
    if !is_subtitle(path) {
        return Ok(Some("not_subtitle".into()));
    }
    let source = PathBuf::from(path);
    for piece in blocking(move || Ok(pieces_of(&source))).await? {
        let one = std::iter::once(&piece);
        match check(db, safety, &piece, one, std::future::pending()).await {
            Ok(()) => {}
            Err(Halt::Stays(reason) | Halt::Ends(reason)) => return Ok(Some(reason)),
            Err(Halt::Stopped) => return Ok(Some("file_missing".into())),
        }
    }
    Ok(None)
}

/// It is there, and is what its name says.
pub(crate) async fn is_still(path: &Path) -> bool {
    let path = path.to_path_buf();
    let looked = blocking(move || {
        let is_named = is_subtitle(&path.to_string_lossy());
        Ok(is_named && pieces_of(&path).iter().all(|one| mismatch(one).is_none()))
    });
    looked.await.unwrap_or(false)
}

/// Where files of the library are, in the order of `ids`.
pub(crate) async fn places_of(db: &Db, ids: &[i64]) -> Result<Vec<PathBuf>, IpcError> {
    let paths: Vec<String> = sqlx::query_scalar(
        "SELECT files.path FROM json_each(?1) AS asked JOIN files ON files.id = asked.value ORDER BY asked.key",
    )
    .bind(json_ids(ids))
    .fetch_all(&db.reader)
    .await?;
    Ok(paths.into_iter().map(PathBuf::from).collect())
}

/// Letters, as in a language tag. mpv takes nothing else between two dots for one.
fn is_language(lang: &str) -> bool {
    (2..=3).contains(&lang.len()) && lang.bytes().all(|one| one.is_ascii_lowercase())
}

/// A file, and what it does not work without: `.idx` says when, and `.sub` has the pictures.
fn pieces_of(path: &Path) -> Vec<PathBuf> {
    let other = match ext_of(&path.to_string_lossy()).as_str() {
        "idx" => "sub",
        "sub" => "idx",
        _ => return vec![path.to_path_buf()],
    };
    let beside = [other.to_string(), other.to_uppercase()]
        .map(|ext| path.with_extension(ext))
        .into_iter()
        .find(|beside| beside.is_file());
    std::iter::once(path.to_path_buf()).chain(beside).collect()
}

async fn bring(
    db: &Db,
    safety: &Safety,
    filing: &Mutex<()>,
    video: &Path,
    series: Option<i64>,
    pieces: &[PathBuf],
    lang: Option<String>,
) -> Result<Vec<i64>, Halt> {
    if !is_subtitle(&pieces[0].to_string_lossy()) {
        return Err(Halt::Stays("not_subtitle".into()));
    }
    let (first, beside) = (pieces[0].clone(), video.to_path_buf());
    let known = blocking(move || {
        let mut known = subtitles_of(&beside).into_iter();
        // One that cannot be read now is not the same.
        Ok(known.any(|(there, _)| same_bytes(&first, &there).unwrap_or(false)))
    });
    if known.await? {
        return Err(Halt::Stays("already_there".into()));
    }
    for piece in pieces {
        let one = std::iter::once(piece);
        check(db, safety, piece, one, std::future::pending()).await?;
    }

    let mut parts: Vec<(PathBuf, String)> = Vec::with_capacity(pieces.len());
    for (n, piece) in pieces.iter().enumerate() {
        let part = video.with_file_name(format!(".enten-subtitle-{n}.part"));
        let (from, to) = (piece.clone(), part.clone());
        parts.push((part, ext_of(&piece.to_string_lossy())));
        let copied =
            blocking(move || Ok(copy_checked(&from, &to, &mut |_| true).map_err(|e| why(&e))));
        if let Err(reason) = copied.await? {
            discard(parts.into_iter().map(|one| one.0).collect()).await;
            return Err(Halt::Stays(reason));
        }
    }

    let _filing = filing.lock().await;
    let video = video.to_path_buf();
    let moving = parts.clone();
    let named = blocking(move || Ok(name(&video, lang.as_deref(), &moving).map_err(|e| why(&e))));
    let named = match named.await? {
        Ok(named) => named,
        Err(reason) => {
            discard(parts.into_iter().map(|one| one.0).collect()).await;
            return Err(Halt::Stays(reason));
        }
    };
    let settled = named.iter().map(|path| Settled {
        path: path.clone(),
        unit: None,
        quality: None,
    });
    match admit(db, series, settled.collect()).await {
        Ok(ids) => Ok(ids),
        Err(e) => {
            discard(named).await;
            Err(e.into())
        }
    }
}

/// Gives the parts the name of the video, all with the same one. Where they are now.
fn name(
    video: &Path,
    lang: Option<&str>,
    parts: &[(PathBuf, String)],
) -> std::io::Result<Vec<PathBuf>> {
    let stem = strip_ext(base_of(&video.to_string_lossy())).to_string();
    let place = |name: &str| -> Vec<PathBuf> {
        let called = parts.iter().map(|(_, ext)| format!("{name}.{ext}"));
        called.map(|name| video.with_file_name(name)).collect()
    };
    let named = names(&stem, lang)
        .map(|name| place(&name))
        .find(|named| named.iter().all(|path| !path.exists()))
        .unwrap_or_else(|| place(&stem).into_iter().map(free_path).collect());
    for (at, ((part, _), to)) in parts.iter().zip(&named).enumerate() {
        if let Err(e) = std::fs::rename(part, to) {
            for gone in &named[..at] {
                let _ = std::fs::remove_file(gone);
            }
            return Err(e);
        }
    }
    Ok(named)
}

/// `Name`, `Name.es`, and when there is one already `Name.es-x-b`, `Name.es-x-c`. mpv only finds a subtitle when nothing
/// but a language follows the name of the video, and `x` is how such a tag says something of its own.
fn names<'a>(stem: &'a str, lang: Option<&'a str>) -> impl Iterator<Item = String> + 'a {
    let first = match lang {
        Some(lang) => format!("{stem}.{lang}"),
        None => stem.to_string(),
    };
    let lang = lang.unwrap_or("und");
    let more = ('b'..='z').map(move |letter| format!("{stem}.{lang}-x-{letter}"));
    std::iter::once(first).chain(more)
}

async fn discard(paths: Vec<PathBuf>) {
    let _ = blocking(move || {
        for path in paths {
            let _ = std::fs::remove_file(path);
        }
        Ok(())
    })
    .await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, Priority};
    use crate::settings::SafetyLevel;

    fn pick(path: &Path, lang: Option<&str>) -> NewSubtitle {
        NewSubtitle {
            path: path.to_string_lossy().into_owned(),
            lang: lang.map(String::from),
        }
    }

    #[tokio::test]
    async fn subtitles_go_beside_the_video_with_its_name() {
        let dir = tempfile::tempdir().unwrap();
        let (library, picked) = (dir.path().join("library"), dir.path().join("picked"));
        std::fs::create_dir_all(&library).unwrap();
        std::fs::create_dir_all(&picked).unwrap();
        let video = library.join("One - 01.mkv");
        std::fs::write(&video, b"video").unwrap();
        let db = db::open(&dir.path().join("enten.db")).await.unwrap();
        let path = video.to_string_lossy().into_owned();
        db.write(Priority::User, |conn| {
            Box::pin(async move {
                sqlx::raw_sql(
                    "INSERT INTO series (id, mode, title_romaji, created_at, updated_at) VALUES (1, 'anime', 'One', 0, 0); \
                     INSERT INTO units (id, series_id, kind, number) VALUES (1, 1, 'episode', 1);",
                )
                .execute(&mut *conn)
                .await?;
                sqlx::query("INSERT INTO files (id, path, size_bytes, mtime, series_id, unit_id, seen_at) VALUES (1, ?1, 5, 7, 1, 1, 0)")
                    .bind(path)
                    .execute(&mut *conn)
                    .await?;
                Ok(())
            })
        })
        .await
        .unwrap();
        let safety = Safety {
            level: SafetyLevel::Balanced,
            scan_enabled: false,
            blocklist_urls: Vec::new(),
            mark_of_the_web: true,
            hash_list: true,
        };
        let file = |name: &str, body: &[u8]| {
            let path = picked.join(name);
            std::fs::write(&path, body).unwrap();
            path
        };
        let one = file("whatever.srt", b"1");
        let two = file("better.srt", b"2");
        let idx = file("dvd.idx", b"3");
        let sub = file("dvd.sub", b"4");
        let program = file("bad.srt", b"MZ\x90\x00\x03");
        let text = file("read me.txt", b"5");
        let filing = Mutex::new(());
        let picks = vec![
            pick(&one, Some("es")),
            pick(&two, Some("es")),
            pick(&idx, None),
            pick(&sub, None),
            pick(&program, Some("en")),
            pick(&text, None),
        ];
        let added = add(&db, &safety, &filing, 1, picks).await.unwrap();
        assert_eq!((added.added, added.file_ids.len()), (3, 4));
        let left: Vec<_> = added.left.iter().map(|one| one.reason.as_str()).collect();
        assert_eq!(left, ["type_mismatch", "not_subtitle"]);
        let mut names: Vec<String> = std::fs::read_dir(&library)
            .unwrap()
            .map(|one| one.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        assert_eq!(
            names,
            [
                "One - 01.es-x-b.srt",
                "One - 01.es.srt",
                "One - 01.idx",
                "One - 01.mkv",
                "One - 01.sub"
            ],
            "nothing half is left"
        );
        assert!(one.is_file(), "the picked one stays");
        let rows: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM files WHERE series_id = 1 AND unit_id IS NULL AND missing_at IS NULL",
        )
        .fetch_one(&db.reader)
        .await
        .unwrap();
        assert_eq!(rows, 4, "none of them is an episode");

        let again = add(&db, &safety, &filing, 1, vec![pick(&one, Some("en"))]).await;
        let again = again.unwrap();
        assert_eq!(
            (again.added, again.left[0].reason.as_str()),
            (0, "already_there")
        );
        let code = |answer: Result<AddedSubtitles, IpcError>| answer.unwrap_err().code;
        let gone = add(&db, &safety, &filing, 9, vec![pick(&one, None)]).await;
        assert_eq!(code(gone), "file_missing");
        let odd = add(&db, &safety, &filing, 1, vec![pick(&one, Some("../x"))]).await;
        assert_eq!(code(odd), "invalid_args");
    }

    /// `ENTEN_TEST_LIBMPV` is the folder with `mpv/libmpv-2.dll`, `ENTEN_TEST_SUBTITLES` a video with subtitles beside it.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "needs libmpv"]
    async fn the_player_finds_them() {
        let from = |name: &str| PathBuf::from(std::env::var(name).unwrap());
        let mpv = crate::player::watch::probe::in_folder(&from("ENTEN_TEST_LIBMPV")).unwrap();
        let mut prober = crate::player::watch::probe::Prober::new(&mpv).unwrap();
        for line in prober.look(&from("ENTEN_TEST_SUBTITLES")).await.subs {
            println!("{line:?}");
        }
    }
}
