//! What a pasted link points at: is it one Enten takes, and what is the file called. Pure.

use url::Url;

use crate::error::IpcError;

/// Long names fail on Windows once the folder is added.
const MAX_NAME_CHARS: usize = 180;

/// Names Windows keeps for devices, with or without an extension.
const DEVICE_NAMES: &[&str] = &["con", "prn", "aux", "nul"];

/// Plain `http` is refused: anyone on the way could swap the file, and a video has no checksum to tell.
pub fn parse(raw: &str) -> Result<Url, IpcError> {
    let url = Url::parse(raw.trim())
        .map_err(|_| IpcError::new("bad_link", "That is not a link to a file."))?;
    if !allowed(&url) {
        return Err(IpcError::new(
            "bad_link",
            "Only links that start with https:// work here.",
        ));
    }
    Ok(url)
}

/// Every hop of a redirect has to pass this too.
pub fn allowed(url: &Url) -> bool {
    // Tests run against a server on this machine, which has no certificate.
    let plain_ok = cfg!(test) && url.scheme() == "http";
    (url.scheme() == "https" || plain_ok) && url.host_str().is_some()
}

/// The name to save the file under: what the host calls it, or the end of the link.
/// A name without an extension gets the one that fits its type, because the Safety Check reads it.
pub fn file_name(disposition: Option<&str>, links: &[&Url], content_type: Option<&str>) -> String {
    let name = disposition
        .and_then(disposition_name)
        .into_iter()
        .chain(links.iter().filter_map(|link| last_segment(link)))
        .map(|name| clean(&name))
        .find(|name| !name.is_empty())
        .unwrap_or_else(|| "download".into());
    match content_type.and_then(extension_for) {
        Some(ext) if !has_extension(&name) => format!("{name}.{ext}"),
        _ => name,
    }
}

/// `attachment; filename*=UTF-8''Frieren%20E29.mkv; filename="Frieren E29.mkv"`. The encoded one wins.
fn disposition_name(header: &str) -> Option<String> {
    let param = |wanted: &str| {
        split_params(header).into_iter().find_map(|part| {
            let (key, value) = part.split_once('=')?;
            key.trim()
                .eq_ignore_ascii_case(wanted)
                .then(|| value.trim().trim_matches('"').to_string())
        })
    };
    if let Some(encoded) = param("filename*")
        && let Some((_, value)) = encoded.split_once("''")
    {
        return Some(percent_decode(value));
    }
    param("filename")
}

/// Splits at `;`, but not inside quotes.
fn split_params(header: &str) -> Vec<String> {
    let mut quoted = false;
    let mut out = vec![String::new()];
    for ch in header.chars() {
        match ch {
            '"' => quoted = !quoted,
            ';' if !quoted => {
                out.push(String::new());
                continue;
            }
            _ => {}
        }
        if let Some(part) = out.last_mut() {
            part.push(ch);
        }
    }
    out
}

fn last_segment(link: &Url) -> Option<String> {
    link.path_segments()?
        .rfind(|part| !part.is_empty())
        .map(percent_decode)
}

fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        let decoded = (bytes[at] == b'%')
            .then(|| text.get(at + 1..at + 3))
            .flatten()
            .and_then(|hex| u8::from_str_radix(hex, 16).ok());
        out.push(decoded.unwrap_or(bytes[at]));
        at += if decoded.is_some() { 3 } else { 1 };
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// One plain file name: no folders, nothing Windows refuses. Extensions stay as they are, also the bad ones,
/// because hiding them from the Safety Check is the last thing this should do.
fn clean(name: &str) -> String {
    let leaf = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let safe: String = leaf
        .chars()
        .map(|ch| match ch {
            '<' | '>' | ':' | '"' | '|' | '?' | '*' => '_',
            ch if ch.is_control() || is_direction_mark(ch) => '_',
            ch => ch,
        })
        .collect();
    let safe = safe.trim().trim_end_matches(['.', ' ']);
    let stem = safe
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let is_port = matches!(
        stem.as_bytes(),
        [b'c', b'o', b'm', b'0'..=b'9'] | [b'l', b'p', b't', b'0'..=b'9']
    );
    if DEVICE_NAMES.contains(&stem.as_str()) || is_port {
        return shorten(&format!("_{safe}"));
    }
    shorten(safe)
}

/// Characters that turn the text around: `epis\u{202e}vkm.exe` reads as `episexe.mkv`.
fn is_direction_mark(ch: char) -> bool {
    matches!(ch, '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
}

/// Cuts the middle of the name, never the extension.
fn shorten(name: &str) -> String {
    if name.chars().count() <= MAX_NAME_CHARS {
        return name.to_string();
    }
    let (stem, ext) = match name.rsplit_once('.') {
        Some((stem, ext)) if ext.chars().count() <= 10 => (stem, format!(".{ext}")),
        _ => (name, String::new()),
    };
    let room = MAX_NAME_CHARS - ext.chars().count();
    stem.chars().take(room).collect::<String>() + &ext
}

fn has_extension(name: &str) -> bool {
    name.rsplit_once('.').is_some_and(|(stem, ext)| {
        !stem.is_empty()
            && (1..=5).contains(&ext.len())
            && ext.chars().all(|ch| ch.is_ascii_alphanumeric())
    })
}

fn extension_for(content_type: &str) -> Option<&'static str> {
    match mime(content_type).as_str() {
        "video/x-matroska" => Some("mkv"),
        "video/mp4" => Some("mp4"),
        "video/webm" => Some("webm"),
        "application/pdf" => Some("pdf"),
        "application/epub+zip" => Some("epub"),
        "application/vnd.comicbook+zip" | "application/x-cbz" => Some("cbz"),
        "application/zip" => Some("zip"),
        _ => None,
    }
}

/// `text/html; charset=utf-8` → `text/html`.
pub fn mime(content_type: &str) -> String {
    content_type
        .split(';')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn named(disposition: Option<&str>, link: &str, content_type: Option<&str>) -> String {
        file_name(disposition, &[&Url::parse(link).unwrap()], content_type)
    }

    #[test]
    fn only_https_links_are_taken() {
        assert!(parse(" https://files.example/a.mkv ").is_ok());
        for bad in ["ftp://files.example/a.mkv", "a.mkv", "file:///C:/a.mkv", ""] {
            assert_eq!(parse(bad).unwrap_err().code, "bad_link", "{bad}");
        }
    }

    #[test]
    fn the_host_names_the_file_before_the_link_does() {
        let link = "https://files.example/d/8123?name=x";
        assert_eq!(
            named(
                Some("attachment; filename=\"Frieren; E29.mkv\""),
                link,
                None
            ),
            "Frieren; E29.mkv"
        );
        assert_eq!(
            named(
                Some(
                    "attachment; filename=\"a.mkv\"; filename*=UTF-8''%E8%91%AC%E9%80%81%20E29.mkv"
                ),
                link,
                None
            ),
            "葬送 E29.mkv"
        );
        assert_eq!(
            named(None, "https://files.example/x/Frieren%20E30.mkv?t=1", None),
            "Frieren E30.mkv"
        );
    }

    #[test]
    fn a_name_without_an_extension_gets_the_one_of_its_type() {
        let link = "https://files.example/d/8123";
        assert_eq!(named(None, link, Some("video/x-matroska")), "8123.mkv");
        assert_eq!(named(None, link, Some("application/octet-stream")), "8123");
        assert_eq!(named(None, "https://files.example/", None), "download");
    }

    #[test]
    fn a_name_cannot_leave_its_folder_or_hide_what_it_is() {
        let link = "https://files.example/x";
        let name = |given: &str| {
            named(
                Some(&format!("attachment; filename=\"{given}\"")),
                link,
                None,
            )
        };
        assert_eq!(name("..\\..\\Windows\\a.mkv"), "a.mkv");
        assert_eq!(name("../../a.mkv"), "a.mkv");
        assert_eq!(name("nul.mkv"), "_nul.mkv");
        assert_eq!(name("com1.mkv"), "_com1.mkv");
        assert_eq!(name("a\u{202e}vkm.exe"), "a_vkm.exe");
        assert_eq!(name("a?b:c.mkv. "), "a_b_c.mkv");
        assert_eq!(
            named(
                Some("attachment; filename=\"..\""),
                "https://files.example/b.mkv",
                None
            ),
            "b.mkv"
        );
        assert_eq!(
            named(None, "https://files.example/%2e%2e%2fevil.mkv", None),
            "evil.mkv"
        );
    }

    #[test]
    fn a_long_name_keeps_its_extension() {
        let long = format!("https://files.example/{}.mkv", "a".repeat(400));
        let name = named(None, &long, None);
        assert_eq!(name.chars().count(), MAX_NAME_CHARS);
        assert!(name.ends_with(".mkv"));
    }
}
