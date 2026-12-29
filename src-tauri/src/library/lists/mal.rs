//! MyAnimeList's own export, which AniList, Kitsu, Shikimori and Tachiyomi's forks read as well.

use std::collections::HashMap;
use std::fmt::Write;

use quick_xml::escape::{escape, resolve_predefined_entity};
use quick_xml::events::Event;
use quick_xml::reader::Reader;

use super::{Entry, day_of, moment_of, unreadable};
use crate::error::IpcError;
use crate::library::items::ListStatus;
use crate::settings::Mode;

pub(super) fn write(entries: &[Entry]) -> String {
    let manga = entries.first().is_some_and(|one| one.mode == Mode::Manga);
    let (tag, id, title) = if manga {
        ("manga", "manga_mangadb_id", "manga_title")
    } else {
        ("anime", "series_animedb_id", "series_title")
    };
    let mut out = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\" ?>\n<myanimelist>\n");
    let _ = writeln!(
        out,
        "\t<myinfo>\n\t\t<user_export_type>{}</user_export_type>\n\t</myinfo>",
        if manga { 2 } else { 1 }
    );
    for one in entries {
        let mut body = String::new();
        let mut line = |name: &str, value: &str| {
            let _ = writeln!(body, "\t\t<{name}>{}</{name}>", escape(value));
        };
        let number = |value: Option<i64>| value.unwrap_or(0).to_string();
        line(id, &number(one.mal_id));
        line(title, &one.title);
        if manga {
            line("manga_volumes", &number(one.total_volumes));
            line("manga_chapters", &number(one.total));
            line("my_read_volumes", &one.done_volumes.to_string());
            line("my_read_chapters", &one.done.to_string());
        } else {
            line("series_type", one.format.as_deref().unwrap_or_default());
            line("series_episodes", &number(one.total));
            line("my_watched_episodes", &one.done.to_string());
        }
        let day = |at| day_of(at).unwrap_or_else(|| "0000-00-00".into());
        line("my_start_date", &day(one.started_at));
        line("my_finish_date", &day(one.completed_at));
        line(
            "my_score",
            &format!("{:.0}", one.score.unwrap_or(0.0).clamp(0.0, 10.0)),
        );
        line(
            "my_status",
            match one.status {
                ListStatus::Current if manga => "Reading",
                ListStatus::Current => "Watching",
                ListStatus::Completed | ListStatus::Repeating => "Completed",
                ListStatus::Paused => "On-Hold",
                ListStatus::Dropped => "Dropped",
                ListStatus::Planning if manga => "Plan to Read",
                ListStatus::Planning => "Plan to Watch",
            },
        );
        line("my_comments", one.note.as_deref().unwrap_or_default());
        let (times, again) = if manga {
            ("my_times_read", "my_rereading")
        } else {
            ("my_times_watched", "my_rewatching")
        };
        line(times, &one.repeats.to_string());
        line(
            again,
            if one.status == ListStatus::Repeating {
                "1"
            } else {
                "0"
            },
        );
        line("my_tags", &one.tags.join(", "));
        line("update_on_import", "1");
        let _ = writeln!(out, "\t<{tag}>\n{body}\t</{tag}>");
    }
    out.push_str("</myanimelist>\n");
    out
}

pub(super) fn read(text: &str) -> Result<Vec<Entry>, IpcError> {
    let mut reader = Reader::from_str(text);
    let mut out = Vec::new();
    let mut entry: Option<(Mode, HashMap<String, String>)> = None;
    let mut field: Option<(String, String)> = None;
    let mut is_list = false;
    loop {
        let event = reader
            .read_event()
            .map_err(|e| unreadable(&e.to_string()))?;
        match event {
            Event::Start(tag) => {
                let name = tag.name();
                let name: &str = name.as_ref();
                match (name, &entry) {
                    ("myanimelist", _) => is_list = true,
                    ("anime", None) => entry = Some((Mode::Anime, HashMap::new())),
                    ("manga", None) => entry = Some((Mode::Manga, HashMap::new())),
                    (_, Some(_)) => field = Some((name.to_string(), String::new())),
                    _ => {}
                }
            }
            Event::Text(text) => {
                if let Some((_, value)) = &mut field {
                    value.push_str(&text.into_inner());
                }
            }
            Event::CData(text) => {
                if let Some((_, value)) = &mut field {
                    value.push_str(&text.into_inner());
                }
            }
            Event::GeneralRef(name) => {
                if let Some((_, value)) = &mut field {
                    match name.resolve_char_ref() {
                        Ok(Some(c)) => value.push(c),
                        _ => value.push_str(resolve_predefined_entity(&name).unwrap_or_default()),
                    }
                }
            }
            Event::End(tag) => {
                let name = tag.name();
                let name: &str = name.as_ref();
                if let Some((field, value)) = field.take_if(|(field, _)| field == name) {
                    if let Some((_, fields)) = &mut entry {
                        fields.insert(field, value.trim().to_string());
                    }
                } else if matches!(name, "anime" | "manga")
                    && let Some((mode, fields)) = entry.take()
                {
                    out.push(from_fields(mode, &fields));
                }
            }
            Event::Eof => break,
            _ => {}
        }
    }
    if !is_list {
        return Err(unreadable("it is no list of MyAnimeList"));
    }
    Ok(out)
}

fn from_fields(mode: Mode, fields: &HashMap<String, String>) -> Entry {
    let manga = mode == Mode::Manga;
    let text = |name: &str| {
        let value = fields.get(name).map(String::as_str);
        value.filter(|value| !value.is_empty())
    };
    let number = |name: &str| text(name).and_then(|value| value.parse::<i64>().ok());
    let positive = |name: &str| number(name).filter(|value| *value > 0);
    let count = |name: &str| u32::try_from(number(name).unwrap_or(0)).unwrap_or(0);
    let (id, title, total, done, times, again) = if manga {
        (
            "manga_mangadb_id",
            "manga_title",
            "manga_chapters",
            "my_read_chapters",
            "my_times_read",
            "my_rereading",
        )
    } else {
        (
            "series_animedb_id",
            "series_title",
            "series_episodes",
            "my_watched_episodes",
            "my_times_watched",
            "my_rewatching",
        )
    };
    let status = text("my_status").unwrap_or_default().to_lowercase();
    let again = matches!(text(again), Some("1" | "YES" | "yes"));
    Entry {
        mal_id: positive(id),
        title: text(title).unwrap_or_default().to_string(),
        total: positive(total),
        total_volumes: positive("manga_volumes"),
        status: match status.as_str() {
            "completed" | "2" if again => ListStatus::Repeating,
            "completed" | "2" => ListStatus::Completed,
            "on-hold" | "3" => ListStatus::Paused,
            "dropped" | "4" => ListStatus::Dropped,
            "plan to watch" | "plan to read" | "6" => ListStatus::Planning,
            _ => ListStatus::Current,
        },
        score: number("my_score")
            .filter(|score| (1..=10).contains(score))
            .map(|score| score as f64),
        done: count(done),
        done_volumes: count("my_read_volumes"),
        started_at: text("my_start_date").and_then(moment_of),
        completed_at: text("my_finish_date").and_then(moment_of),
        note: text("my_comments").map(str::to_string),
        tags: text("my_tags")
            .unwrap_or_default()
            .split(',')
            .map(str::trim)
            .filter(|tag| !tag.is_empty())
            .map(str::to_string)
            .collect(),
        repeats: number(times).unwrap_or(0).max(0),
        ..Entry::empty(mode)
    }
}
