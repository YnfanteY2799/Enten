//! Where the opening, the ending and the recap are: from the chapters of the file, else from marks the user set on this
//! episode or an earlier one.

use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use sqlx::Row;

use crate::db::{Db, Priority};
use crate::error::IpcError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MarkType {
    Op,
    Ed,
    Recap,
}

impl MarkType {
    pub(super) fn as_str(self) -> &'static str {
        match self {
            Self::Op => "op",
            Self::Ed => "ed",
            Self::Recap => "recap",
        }
    }

    fn from_label(label: &str) -> Option<Self> {
        Some(match label {
            "op" => Self::Op,
            "ed" => Self::Ed,
            "recap" => Self::Recap,
            _ => return None,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Origin {
    Chapters,
    User,
    AniSkip,
    /// The same sound is in another episode.
    Detected,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkipMark {
    #[serde(rename = "type")]
    pub kind: MarkType,
    pub start_s: f64,
    pub end_s: f64,
    pub origin: Origin,
    /// `false`: it was found by its sound, and nobody has said yet that it is one.
    pub confirmed: bool,
    /// It was marked on an earlier episode, and may be elsewhere in this one.
    #[serde(skip)]
    pub guessed: bool,
}

/// Found parts are about as long as one the user said yes to: the logo before an opening is sometimes the same too.
const YES_WITHIN_S: f64 = 15.0;
const NO_WITHIN_S: f64 = 4.0;

/// An opening is about 90 seconds. A chapter with the name of one that is much longer holds more than that.
const LENGTHS: std::ops::RangeInclusive<f64> = 10.0..=240.0;

type Names = LazyLock<Option<Regex>>;
static OPENING: Names = LazyLock::new(|| {
    Regex::new(r"(?i)^\W*(op\s?\d*|opening|intro|open(ing)? (credits|theme|song)|オープニング)\b")
        .ok()
});
static ENDING: Names = LazyLock::new(|| {
    Regex::new(r"(?i)^\W*(ed\s?\d*|ending|outro|end(ing)? (credits|theme|song)|(closing )?credits|closing|エンディング)\b").ok()
});
static RECAP: Names = LazyLock::new(|| Regex::new(r"(?i)^\W*(recap|previously|前回)").ok());

/// A chapter of the file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Chapter {
    /// Empty: it has no name.
    #[serde(default)]
    pub title: String,
    #[serde(rename(serialize = "startS"))]
    pub time: f64,
}

/// `chapter-list` of mpv.
pub(super) fn chapters(list: &str) -> Vec<Chapter> {
    serde_json::from_str(list).unwrap_or_default()
}

pub(super) fn from_chapters(chapters: &[Chapter], duration_s: f64) -> Vec<SkipMark> {
    let is = |names: &Names, title: &str| names.as_ref().is_some_and(|names| names.is_match(title));
    let mut marks: Vec<SkipMark> = Vec::new();
    for (at, chapter) in chapters.iter().enumerate() {
        let kind = if is(&OPENING, &chapter.title) {
            MarkType::Op
        } else if is(&ENDING, &chapter.title) {
            MarkType::Ed
        } else if is(&RECAP, &chapter.title) {
            MarkType::Recap
        } else {
            continue;
        };
        let end_s = chapters.get(at + 1).map_or(duration_s, |next| next.time);
        if LENGTHS.contains(&(end_s - chapter.time)) {
            marks.push(SkipMark {
                kind,
                start_s: chapter.time,
                end_s,
                origin: Origin::Chapters,
                confirmed: true,
                guessed: false,
            });
        }
    }
    marks
}

/// What is known about an episode beside its file. Of each type the first of these: what the user marked on it, what AniSkip
/// says, what was found by its sound, and what the user marked on the last episode before it.
///
/// A mark of another episode comes last, because the opening does not always begin at the same moment.
pub(super) async fn known_of(db: &Db, unit_id: i64) -> Result<Vec<SkipMark>, IpcError> {
    let rows = sqlx::query(
        "SELECT m.type, m.start_s, m.end_s, m.origin, m.unit_id = here.id AS own, \
           (SELECT v.yes FROM skip_verdicts v WHERE v.series_id = here.series_id AND v.type = m.type \
              AND ABS(v.length_s - (m.end_s - m.start_s)) <= CASE v.yes WHEN 1 THEN ?2 ELSE ?3 END \
            ORDER BY ABS(v.length_s - (m.end_s - m.start_s)) LIMIT 1) AS said \
         FROM skip_markers m JOIN units u ON u.id = m.unit_id JOIN units here ON here.id = ?1 \
         WHERE m.unit_id = here.id AND m.origin IN ('user','aniskip','detected') \
            OR m.origin = 'user' AND u.series_id = here.series_id AND u.kind = here.kind AND u.number < here.number \
         ORDER BY CASE WHEN m.unit_id <> here.id THEN 3 WHEN m.origin = 'user' THEN 0 WHEN m.origin = 'aniskip' THEN 1 ELSE 2 END, \
           u.number DESC, m.id DESC",
    )
    .bind(unit_id)
    .bind(YES_WITHIN_S)
    .bind(NO_WITHIN_S)
    .fetch_all(&db.reader)
    .await?;
    let mut marks: Vec<SkipMark> = Vec::new();
    for row in rows {
        let Some(kind) = MarkType::from_label(&row.try_get::<String, _>("type")?) else {
            continue;
        };
        let origin = match row.try_get::<String, _>("origin")?.as_str() {
            "aniskip" => Origin::AniSkip,
            "detected" => Origin::Detected,
            _ => Origin::User,
        };
        let said: Option<bool> = row.try_get("said")?;
        let refused = origin == Origin::Detected && said == Some(false);
        if !refused && marks.iter().all(|mark| mark.kind != kind) {
            marks.push(SkipMark {
                kind,
                start_s: row.try_get("start_s")?,
                end_s: row.try_get("end_s")?,
                origin,
                confirmed: origin != Origin::Detected || said == Some(true),
                guessed: !row.try_get::<bool, _>("own")?,
            });
        }
    }
    Ok(marks)
}

/// The user says whether the part that was found is one. It holds for the whole series. `None` takes the answer back.
pub(super) async fn answer(
    db: &Db,
    unit_id: i64,
    kind: MarkType,
    yes: Option<bool>,
) -> Result<(), IpcError> {
    known(db, unit_id).await?;
    let part: Option<(i64, f64)> = sqlx::query_as(
        "SELECT u.series_id, m.end_s - m.start_s FROM skip_markers m JOIN units u ON u.id = m.unit_id \
         WHERE m.unit_id = ?1 AND m.type = ?2 AND m.origin = 'detected' ORDER BY m.id DESC LIMIT 1",
    )
    .bind(unit_id)
    .bind(kind.as_str())
    .fetch_optional(&db.reader)
    .await?;
    let Some((series_id, length_s)) = part else {
        return Err(IpcError::new("not_found", "nothing was found there"));
    };
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            // The last word counts.
            sqlx::query(
                "DELETE FROM skip_verdicts WHERE series_id = ?1 AND type = ?2 \
                   AND ABS(length_s - ?3) <= CASE yes WHEN 1 THEN ?4 ELSE ?5 END",
            )
            .bind(series_id)
            .bind(kind.as_str())
            .bind(length_s)
            .bind(YES_WITHIN_S)
            .bind(NO_WITHIN_S)
            .execute(&mut *conn)
            .await?;
            if let Some(yes) = yes {
                sqlx::query(
                    "INSERT INTO skip_verdicts (series_id, type, length_s, yes) VALUES (?1, ?2, ?3, ?4)",
                )
                .bind(series_id)
                .bind(kind.as_str())
                .bind(length_s)
                .bind(yes)
                .execute(conn)
                .await?;
            }
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// The marks of the file, with the others for what it does not say. Nothing goes past the end.
pub(super) fn joined(
    chapters: Vec<SkipMark>,
    others: Vec<SkipMark>,
    duration_s: f64,
) -> Vec<SkipMark> {
    let missing = others
        .into_iter()
        .filter(|mark| chapters.iter().all(|known| known.kind != mark.kind))
        .collect::<Vec<_>>();
    let mut marks: Vec<SkipMark> = chapters
        .into_iter()
        .chain(missing)
        .map(|mark| SkipMark {
            end_s: mark.end_s.min(duration_s),
            ..mark
        })
        .filter(|mark| mark.end_s > mark.start_s)
        .collect();
    marks.sort_by(|a, b| a.start_s.total_cmp(&b.start_s));
    marks
}

pub(super) async fn set(
    db: &Db,
    unit_id: i64,
    kind: MarkType,
    start_s: f64,
    end_s: f64,
) -> Result<(), IpcError> {
    let sane = start_s.is_finite() && end_s.is_finite() && start_s >= 0.0 && end_s - start_s >= 1.0;
    if !sane || kind == MarkType::Recap {
        return Err(IpcError::new(
            "invalid_args",
            "that is no part of an episode",
        ));
    }
    known(db, unit_id).await?;
    db.write(Priority::User, move |conn| {
        Box::pin(async move {
            delete(conn, unit_id, kind).await?;
            sqlx::query(
                "INSERT INTO skip_markers (unit_id, type, start_s, end_s, origin, confirmed, fetched_at) \
                 VALUES (?1, ?2, ?3, ?4, 'user', 1, ?5)",
            )
            .bind(unit_id)
            .bind(kind.as_str())
            .bind(start_s)
            .bind(end_s)
            .bind(crate::clock::now_ms())
            .execute(conn)
            .await?;
            Ok(())
        })
    })
    .await?;
    Ok(())
}

/// Takes away the mark that counts for this episode, which can be one set on an earlier episode.
pub(super) async fn clear(db: &Db, unit_id: i64, kind: MarkType) -> Result<(), IpcError> {
    known(db, unit_id).await?;
    db.execute(
        Priority::User,
        sqlx::query(
            "DELETE FROM skip_markers WHERE id = (SELECT m.id FROM skip_markers m JOIN units u ON u.id = m.unit_id \
             JOIN units here ON here.id = ?1 WHERE m.origin = 'user' AND m.type = ?2 AND u.series_id = here.series_id \
             AND u.kind = here.kind AND u.number <= here.number ORDER BY u.number DESC, m.id DESC LIMIT 1)",
        )
        .bind(unit_id)
        .bind(kind.as_str()),
    )
    .await?;
    Ok(())
}

async fn known(db: &Db, unit_id: i64) -> Result<(), IpcError> {
    let there: Option<i64> = sqlx::query_scalar(
        "SELECT u.id FROM units u JOIN series s ON s.id = u.series_id WHERE u.id = ?1 AND s.mode = 'anime'",
    )
    .bind(unit_id)
    .fetch_optional(&db.reader)
    .await?;
    there
        .map(|_| ())
        .ok_or_else(|| IpcError::new("not_found", "that episode is not in the library"))
}

async fn delete(
    conn: &mut sqlx::SqliteConnection,
    unit_id: i64,
    kind: MarkType,
) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM skip_markers WHERE unit_id = ?1 AND type = ?2 AND origin = 'user'")
        .bind(unit_id)
        .bind(kind.as_str())
        .execute(conn)
        .await
        .map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(list: &str) -> Vec<(MarkType, f64, f64)> {
        from_chapters(&chapters(list), 1440.0)
            .iter()
            .map(|mark| (mark.kind, mark.start_s, mark.end_s))
            .collect()
    }

    #[test]
    fn chapters_say_where_the_opening_and_the_ending_are() {
        let list = r#"[{"title":"Prologue","time":0},{"title":"Opening","time":60},{"title":"Part A","time":150},
            {"title":"ED","time":1300},{"title":"Preview","time":1390}]"#;
        assert_eq!(
            found(list),
            [(MarkType::Op, 60.0, 150.0), (MarkType::Ed, 1300.0, 1390.0)]
        );
        let last = r#"[{"title":"Recap","time":0},{"title":"Story","time":40},{"title":"Ending Theme","time":1350}]"#;
        assert_eq!(
            found(last),
            [(MarkType::Recap, 0.0, 40.0), (MarkType::Ed, 1350.0, 1440.0)]
        );
    }

    #[test]
    fn a_chapter_that_only_sounds_like_one_is_left_alone() {
        for list in [
            r#"[{"title":"Opening","time":0},{"title":"Two","time":900}]"#,
            r#"[{"title":"Operation Start","time":0},{"title":"Edge of Night","time":90}]"#,
            r#"[{"time":0},{"time":90}]"#,
            "",
        ] {
            assert_eq!(found(list), [], "{list}");
        }
    }

    #[test]
    fn the_file_goes_first_and_nothing_goes_past_the_end() {
        let mark = |kind, start_s, end_s, origin| SkipMark {
            kind,
            start_s,
            end_s,
            origin,
            confirmed: true,
            guessed: false,
        };
        let file = vec![mark(MarkType::Op, 60.0, 150.0, Origin::Chapters)];
        let user = vec![
            mark(MarkType::Ed, 1300.0, 1500.0, Origin::User),
            mark(MarkType::Op, 0.0, 90.0, Origin::User),
        ];
        let all = joined(file.clone(), user.clone(), 1440.0);
        assert_eq!(
            all,
            [file[0], mark(MarkType::Ed, 1300.0, 1440.0, Origin::User)]
        );
        assert_eq!(
            joined(vec![], user, 80.0),
            [mark(MarkType::Op, 0.0, 80.0, Origin::User)]
        );
    }
}
