use std::borrow::Cow;
use std::cmp::Ordering;
use std::path::{Component, Path};

/// Comparison for the `ENTEN_PATH` SQLite collation.
pub(crate) fn cmp(left: &str, right: &str) -> Ordering {
    storage_key(left).cmp(&storage_key(right))
}

/// Key SQLite uses to decide two paths are the same file.
///
/// URIs (`content://`, `file://`) are compared as stored. Filesystem paths drop
/// a `\\?\` prefix, `.` and `..`, and — on Windows and macOS — letter case.
/// ponytail: case fold is Unicode `to_lowercase`, not the NTFS upcase table.
/// Ceiling: a few pairs (`ß` / `SS`) still compare unequal on Windows.
/// Upgrade path: `CompareStringOrdinal` on Windows.
pub(crate) fn storage_key(raw: &str) -> String {
    if raw.contains("://") {
        return raw.to_owned();
    }
    let stripped = strip_verbatim(raw);
    let path = Path::new(stripped.as_ref());
    let mut parts: Vec<Part> = Vec::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => pop_parent(&mut parts),
            Component::RootDir => {
                if !matches!(parts.last(), Some(Part::Root)) {
                    parts.push(Part::Root);
                }
            }
            #[cfg(windows)]
            Component::Prefix(prefix) => {
                parts.push(Part::Prefix(
                    prefix.as_os_str().to_string_lossy().into_owned(),
                ));
            }
            #[cfg(not(windows))]
            Component::Prefix(_) => {}
            Component::Normal(text) => {
                parts.push(Part::Normal(text.to_string_lossy().into_owned()));
            }
        }
    }
    fold_case(join_parts(&parts))
}

fn strip_verbatim(path: &str) -> Cow<'_, str> {
    let Some(rest) = path.strip_prefix(r"\\?\") else {
        return Cow::Borrowed(path);
    };
    match rest.strip_prefix(r"UNC\") {
        Some(unc) => Cow::Owned(format!(r"\\{unc}")),
        None => Cow::Borrowed(rest),
    }
}

enum Part {
    Prefix(String),
    Root,
    Normal(String),
}

fn pop_parent(parts: &mut Vec<Part>) {
    if matches!(parts.last(), Some(Part::Normal(_))) {
        parts.pop();
        return;
    }
    if parts
        .iter()
        .any(|part| matches!(part, Part::Root | Part::Prefix(_)))
    {
        return;
    }
    parts.push(Part::Normal("..".into()));
}

fn join_parts(parts: &[Part]) -> String {
    let mut out = String::new();
    for part in parts {
        match part {
            Part::Prefix(text) => out.push_str(text),
            Part::Root => {
                if !out.ends_with(std::path::MAIN_SEPARATOR) {
                    out.push(std::path::MAIN_SEPARATOR);
                }
            }
            Part::Normal(text) => {
                if !out.is_empty() && !out.ends_with(std::path::MAIN_SEPARATOR) {
                    out.push(std::path::MAIN_SEPARATOR);
                }
                out.push_str(text);
            }
        }
    }
    out
}

fn fold_case(key: String) -> String {
    #[cfg(any(windows, target_os = "macos", target_os = "ios"))]
    {
        key.to_lowercase()
    }
    #[cfg(not(any(windows, target_os = "macos", target_os = "ios")))]
    {
        key
    }
}
