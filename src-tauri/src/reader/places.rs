//! Where a novel was left, and its bookmarks (`docs/reference/novel.md` §4 and §5). A place is a paragraph, so it stays the same with another size
//! of the text and on another screen.

use serde::Serialize;

use super::novel::Novel;
use super::novel::text::{Block, Spot};
use crate::clock::now_ms;
use crate::db::{Db, Priority};
use crate::error::IpcError;

/// Of the words that a bookmark shows.
const MOST_WORDS: usize = 120;
/// More than anyone puts into one volume.
const MOST_MARKS: i64 = 1000;

/// `NovelMark` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Mark {
    pub id: i64,
    #[serde(flatten)]
    pub spot: Spot,
    /// The first words there.
    pub words: String,
    pub at: i64,
}

#[derive(Debug, sqlx::FromRow)]
pub(super) struct Row {
    id: i64,
    file_id: Option<i64>,
    part: i64,
    block: i64,
    fraction: f64,
    words: String,
    at: i64,
}

fn spot(part: i64, block: i64) -> Spot {
    Spot {
        part: usize::try_from(part).unwrap_or(0),
        block: usize::try_from(block).unwrap_or(0),
    }
}

/// Where this file begins: the paragraph that was at the top, as long as nothing newer says how far the volume is. Another copy of it can have been
/// read since, or the user marked it.
pub(super) async fn left_at(db: &Db, file_id: i64, novel: &Novel) -> Result<Spot, IpcError> {
    type Left = (Option<i64>, Option<i64>, Option<f64>, Option<bool>, bool);
    let left: Option<Left> = sqlx::query_as(
        "SELECT n.part, n.block, p.fraction, p.completed, \
                n.at IS NOT NULL AND (f.unit_id IS NULL OR COALESCE(n.at >= p.updated_at, 0)) AS counts \
         FROM files f LEFT JOIN novel_places n ON n.file_id = f.id LEFT JOIN progress p ON p.unit_id = f.unit_id WHERE f.id = ?1",
    )
    .bind(file_id)
    .fetch_optional(&db.reader)
    .await?;
    let Some((part, block, fraction, completed, counts)) = left else {
        return Ok(Spot::default());
    };
    if counts
        && let (Some(part), Some(block)) = (part, block)
        && novel.has(spot(part, block))
    {
        return Ok(spot(part, block));
    }
    Ok(match fraction.filter(|_| completed != Some(true)) {
        Some(fraction) if fraction > 0.0 => novel.at_fraction(fraction),
        _ => Spot::default(),
    })
}

/// `None`: it begins at the front the next time.
pub(super) async fn keep(db: &Db, file_id: i64, at: Option<Spot>) -> Result<(), IpcError> {
    let query = match at {
        Some(at) => sqlx::query(
            "INSERT INTO novel_places (file_id, part, block, at) SELECT id, ?2, ?3, ?4 FROM files WHERE id = ?1 \
             ON CONFLICT (file_id) DO UPDATE SET part = excluded.part, block = excluded.block, at = excluded.at",
        )
        .bind(file_id)
        .bind(at.part as i64)
        .bind(at.block as i64)
        .bind(now_ms()),
        None => sqlx::query("DELETE FROM novel_places WHERE file_id = ?1").bind(file_id),
    };
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// The bookmarks of a volume. Those that were put into a file that is another volume by now went along with it.
pub(super) async fn rows(db: &Db, unit: i64) -> Result<Vec<Row>, IpcError> {
    Ok(sqlx::query_as(
        "SELECT id, file_id, part, block, fraction, words, at FROM novel_marks \
         WHERE unit_id = ?1 AND (file_id IS NULL OR file_id NOT IN (SELECT id FROM files WHERE unit_id IS NOT ?1)) \
            OR file_id IN (SELECT id FROM files WHERE unit_id = ?1) \
         ORDER BY fraction, part, block, id",
    )
    .bind(unit)
    .fetch_all(&db.reader)
    .await?)
}

/// `open`: the novel that is read, and its file. `text`: one of its parts. In another copy than the one it was put into, a bookmark is where the
/// same words are.
pub(super) fn marks(
    rows: Vec<Row>,
    open: Option<(i64, &Novel)>,
    text: impl Fn(usize) -> Option<Vec<Block>>,
) -> Vec<Mark> {
    let mut found: Vec<Mark> = Vec::new();
    let mut read: Option<(usize, Vec<Block>)> = None;
    for row in rows {
        let own = spot(row.part, row.block);
        let at = match open {
            Some((file, novel)) if row.file_id != Some(file) || !novel.has(own) => {
                let near = novel.at_fraction(row.fraction);
                if read.as_ref().is_none_or(|(part, _)| *part != near.part) {
                    read = text(near.part).map(|blocks| (near.part, blocks));
                }
                let blocks = read.as_ref().map(|(_, blocks)| blocks.iter().enumerate());
                let same = blocks
                    .into_iter()
                    .flatten()
                    .filter(|(_, block)| words_of(block) == row.words);
                let closest = same
                    .map(|(at, _)| at)
                    .min_by_key(|at| at.abs_diff(near.block));
                Spot {
                    block: closest.unwrap_or(near.block),
                    ..near
                }
            }
            _ => own,
        };
        if !found.iter().any(|mark| mark.spot == at) {
            found.push(Mark {
                id: row.id,
                spot: at,
                words: row.words,
                at: row.at,
            });
        }
    }
    found.sort_by_key(|mark| mark.spot);
    found
}

/// Puts a bookmark there.
pub(super) async fn add(
    db: &Db,
    (unit, file): (i64, i64),
    at: Spot,
    fraction: f64,
    words: String,
) -> Result<(), IpcError> {
    let query = sqlx::query(
        "INSERT INTO novel_marks (unit_id, file_id, part, block, fraction, words, at) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 \
         WHERE NOT EXISTS (SELECT 1 FROM novel_marks WHERE file_id = ?2 AND part = ?3 AND block = ?4) \
           AND (SELECT COUNT(*) FROM novel_marks WHERE unit_id = ?1) < ?8",
    )
    .bind(unit)
    .bind(file)
    .bind(at.part as i64)
    .bind(at.block as i64)
    .bind(fraction)
    .bind(words)
    .bind(now_ms())
    .bind(MOST_MARKS);
    db.execute(Priority::User, query).await?;
    Ok(())
}

pub(super) async fn remove(db: &Db, mark: i64) -> Result<(), IpcError> {
    let query = sqlx::query("DELETE FROM novel_marks WHERE id = ?1").bind(mark);
    db.execute(Priority::User, query).await?;
    Ok(())
}

/// What a bookmark is called.
pub(super) fn words_of(block: &Block) -> String {
    let words = block.words();
    let line = words.split_whitespace().collect::<Vec<_>>().join(" ");
    match line.char_indices().nth(MOST_WORDS) {
        Some((end, _)) => format!("{}…", line[..end].trim_end()),
        None => line,
    }
}
