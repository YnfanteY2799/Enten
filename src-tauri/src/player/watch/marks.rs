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
    fn as_str(self) -> &'static str {
        match self {
            Self::Op => "op",
            Self::Ed => "ed",
            Self::Recap => "recap",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Origin {
    Chapters,
    User,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkipMark {
    #[serde(rename = "type")]
    pub kind: MarkType,
    pub start_s: f64,
    pub end_s: f64,
    pub origin: Origin,
}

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
            });
        }
    }
    marks
}

/// What the user marked: on this episode, else on the last one before it.
pub(super) async fn of_user(db: &Db, unit_id: i64) -> Result<Vec<SkipMark>, IpcError> {
    let rows = sqlx::query(
        "SELECT m.type, m.start_s, m.end_s FROM skip_markers m JOIN units u ON u.id = m.unit_id \
         JOIN units here ON here.id = ?1 \
         WHERE m.origin = 'user' AND u.series_id = here.series_id AND u.kind = here.kind AND u.number <= here.number \
         ORDER BY u.number DESC, m.id DESC",
    )
    .bind(unit_id)
    .fetch_all(&db.reader)
    .await?;
    let mut marks: Vec<SkipMark> = Vec::new();
    for row in rows {
        let kind = match row.try_get::<String, _>("type")?.as_str() {
            "op" => MarkType::Op,
            "ed" => MarkType::Ed,
            _ => continue,
        };
        if marks.iter().all(|mark| mark.kind != kind) {
            marks.push(SkipMark {
                kind,
                start_s: row.try_get("start_s")?,
                end_s: row.try_get("end_s")?,
                origin: Origin::User,
            });
        }
    }
    Ok(marks)
}

/// The marks of the file, with the user's for what it does not say. Nothing goes past the end.
pub(super) fn joined(
    chapters: Vec<SkipMark>,
    user: Vec<SkipMark>,
    duration_s: f64,
) -> Vec<SkipMark> {
    let missing = user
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
