//! One line a series, with a header. Read back by the names of its columns, in any order.

use super::{Entry, day_of, moment_of, status_of, unreadable};
use crate::error::IpcError;
use crate::library::items::ListStatus;
use crate::settings::Mode;

const COLUMNS: [&str; 20] = [
    "type",
    "title",
    "my_title",
    "format",
    "year",
    "status",
    "score",
    "progress",
    "total",
    "progress_volumes",
    "total_volumes",
    "started",
    "finished",
    "repeats",
    "favorite",
    "tags",
    "categories",
    "note",
    "anilist_id",
    "mal_id",
];

pub(super) fn write(entries: &[Entry]) -> String {
    // Without the mark at the front, Excel reads UTF-8 as something else.
    let mut out = String::from("\u{feff}");
    out.push_str(&COLUMNS.join(","));
    out.push_str("\r\n");
    for one in entries {
        let number = |value: Option<i64>| value.map(|value| value.to_string()).unwrap_or_default();
        let cells = [
            one.mode.as_str().to_string(),
            one.title.clone(),
            one.title_user.clone().unwrap_or_default(),
            one.format.clone().unwrap_or_default(),
            number(one.year),
            one.status.as_str().to_string(),
            one.score.map(|score| score.to_string()).unwrap_or_default(),
            one.done.to_string(),
            number(one.total),
            one.done_volumes.to_string(),
            number(one.total_volumes),
            day_of(one.started_at).unwrap_or_default(),
            day_of(one.completed_at).unwrap_or_default(),
            one.repeats.to_string(),
            if one.favorite { "yes" } else { "" }.to_string(),
            one.tags.join("; "),
            one.categories.join("; "),
            one.note.clone().unwrap_or_default(),
            number(one.anilist_id),
            number(one.mal_id),
        ];
        let cells: Vec<String> = cells.iter().map(|cell| quoted(cell)).collect();
        out.push_str(&cells.join(","));
        out.push_str("\r\n");
    }
    out
}

/// A cell that begins like a formula would be run by a spreadsheet, and these texts come from anywhere.
fn quoted(cell: &str) -> String {
    let formula =
        cell.starts_with(['=', '+', '-', '@', '\t', '\r']) && cell.parse::<f64>().is_err();
    let cell = if formula {
        format!("'{cell}")
    } else {
        cell.to_string()
    };
    if cell.contains(['"', ',', '\n', '\r', ';']) || cell.trim() != cell {
        format!("\"{}\"", cell.replace('"', "\"\""))
    } else {
        cell
    }
}

pub(super) fn read(text: &str) -> Result<Vec<Entry>, IpcError> {
    let mut rows = rows(text).into_iter();
    let header = rows.next().unwrap_or_default();
    let names: Vec<String> = header
        .iter()
        .map(|name| name.trim().to_lowercase().replace(' ', "_"))
        .collect();
    let at = |name: &str| names.iter().position(|one| one == name);
    if at("title").is_none() || (at("anilist_id").is_none() && at("mal_id").is_none()) {
        return Err(unreadable(
            "a CSV needs a column title, and anilist_id or mal_id",
        ));
    }
    let mut out = Vec::new();
    for row in rows {
        let cell = |name: &str| {
            let text = at(name).and_then(|at| row.get(at)).map(|cell| cell.trim());
            let text = text.map(|cell| match cell.strip_prefix('\'') {
                Some(rest) if rest.starts_with(['=', '+', '-', '@']) => rest,
                _ => cell,
            });
            text.filter(|cell| !cell.is_empty())
        };
        let number = |name: &str| cell(name).and_then(|cell| cell.parse::<i64>().ok());
        let many = |name: &str| -> Vec<String> {
            let parts = cell(name).unwrap_or_default().split(';');
            let parts = parts.map(str::trim).filter(|part| !part.is_empty());
            parts.map(str::to_string).collect()
        };
        let Some(title) = cell("title") else { continue };
        let mode = match cell("type") {
            Some(kind) if kind.eq_ignore_ascii_case("manga") => Mode::Manga,
            _ => Mode::Anime,
        };
        let count = |name: &str| u32::try_from(number(name).unwrap_or(0)).unwrap_or(0);
        let done = count("progress");
        out.push(Entry {
            anilist_id: number("anilist_id").filter(|id| *id > 0),
            mal_id: number("mal_id").filter(|id| *id > 0),
            title: title.to_string(),
            title_user: cell("my_title").map(str::to_string),
            format: cell("format").map(str::to_string),
            year: number("year"),
            total: number("total").filter(|total| *total > 0),
            total_volumes: number("total_volumes").filter(|total| *total > 0),
            status: match cell("status") {
                Some(status) => status_of(&status.to_lowercase()),
                None if done > 0 => ListStatus::Current,
                None => ListStatus::Planning,
            },
            score: cell("score").and_then(|score| score.parse().ok()),
            done,
            done_volumes: count("progress_volumes"),
            started_at: cell("started").and_then(moment_of),
            completed_at: cell("finished").and_then(moment_of),
            repeats: number("repeats").unwrap_or(0).max(0),
            favorite: cell("favorite").is_some(),
            tags: many("tags"),
            categories: many("categories"),
            note: cell("note").map(str::to_string),
            ..Entry::empty(mode)
        });
    }
    Ok(out)
}

/// RFC 4180, and also the `;` that a spreadsheet writes where the comma is for decimals.
fn rows(text: &str) -> Vec<Vec<String>> {
    let first = text.lines().next().unwrap_or_default();
    let mark = if first.matches(';').count() > first.matches(',').count() {
        ';'
    } else {
        ','
    };
    let (mut rows, mut row, mut cell) = (Vec::new(), Vec::new(), String::new());
    let mut quoted = false;
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' if quoted && chars.peek() == Some(&'"') => {
                chars.next();
                cell.push('"');
            }
            '"' if quoted => quoted = false,
            '"' if cell.is_empty() => quoted = true,
            _ if quoted => cell.push(c),
            '\r' => {}
            '\n' => {
                row.push(std::mem::take(&mut cell));
                rows.push(std::mem::take(&mut row));
            }
            _ if c == mark => row.push(std::mem::take(&mut cell)),
            _ => cell.push(c),
        }
    }
    if !cell.is_empty() || !row.is_empty() {
        row.push(cell);
        rows.push(row);
    }
    rows.retain(|row| row.iter().any(|cell| !cell.trim().is_empty()));
    rows
}
