use serde::{Deserialize, Serialize};

use crate::engine::TorrentMetadata;
use crate::settings::{Mode, SafetyLevel};

/// Versioned policy table so M13+ can tighten lists without a schema change.
pub const POLICY_VERSION: u32 = 2;

/// Size heuristics (v1 defaults from `docs/reference/safety.md`).
pub const MIN_1080P_EPISODE_BYTES: i64 = 50 * 1024 * 1024;
pub const MAX_1080P_EPISODE_BYTES: i64 = 30 * 1024 * 1024 * 1024;
pub const MAX_SINGLE_CHAPTER_BYTES: i64 = 400 * 1024 * 1024;
const MAX_SMALL_TEXT_BYTES: i64 = 1024 * 1024;

/// Programs, scripts, shortcuts, installers and disk images. Not `.url`: groups add links as adverts.
const DANGEROUS_EXTS: &[&str] = &[
    "exe",
    "scr",
    "bat",
    "cmd",
    "com",
    "msi",
    "lnk",
    "ps1",
    "vbs",
    "js",
    "jse",
    "wsf",
    "jar",
    "apk",
    "dmg",
    "app",
    "sh",
    "deb",
    "rpm",
    "msix",
    "msixbundle",
    "appx",
    "appxbundle",
    "msp",
    "mst",
    "cab",
    "hta",
    "cpl",
    "pif",
    "reg",
    "vb",
    "vbe",
    "wsh",
    "wsc",
    "sct",
    "msc",
    "scf",
    "chm",
    "dll",
    "ocx",
    "sys",
    "psm1",
    "psd1",
    "jnlp",
    "gadget",
    "application",
    "appimage",
    "run",
    "bash",
    "command",
    "desktop",
    "pkg",
    "ipa",
    "iso",
    "img",
    "vhd",
    "vhdx",
];

const ARCHIVE_EXTS: &[&str] = &["zip", "rar", "7z", "iso"];

const ANIME_VIDEO_EXTS: &[&str] = &["mkv", "mp4", "avi", "webm", "m4v", "mov"];
const ANIME_SUB_EXTS: &[&str] = &["srt", "ass", "ssa", "sub", "idx", "mks"];
const ANIME_TEXT_EXTS: &[&str] = &["txt", "nfo"];

const MANGA_BOOK_EXTS: &[&str] = &["cbz", "cbr", "cb7", "pdf", "epub"];
const MANGA_IMAGE_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "avif", "gif"];

const SUSPICIOUS_TOKENS: &[&str] = &[
    "codec", "k-lite", "setup", "install", "crack", "keygen", "autorun",
];

/// Source/caller hints passed into `evaluate`. Hints never allow an executable.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TrustFlags {
    pub trusted: bool,
    pub remake: bool,
    pub auto_download: bool,
}

/// Per-file pre-download decision. Matches `torrent_files.safety_decision` CHECK.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PreDecision {
    Allow,
    Deselect,
    Warn,
    Block,
}

impl PreDecision {
    pub fn as_str(self) -> &'static str {
        match self {
            PreDecision::Allow => "allow",
            PreDecision::Deselect => "deselect",
            PreDecision::Warn => "warn",
            PreDecision::Block => "block",
        }
    }
}

/// Per-file evaluation result inside a `SafetyReport`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileReport {
    pub index: u32,
    pub path: String,
    pub size_bytes: i64,
    pub decision: PreDecision,
    pub selected: bool,
    pub reason: Option<String>,
    /// False for executables and non-media files even when `level == Off`.
    pub library_ready: bool,
}

/// Pre-download (and optionally post-download) safety report.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SafetyReport {
    pub policy_version: u32,
    pub infohash: String,
    pub mode: Mode,
    pub level: SafetyLevel,
    pub blocked: bool,
    pub files: Vec<FileReport>,
    pub warnings: Vec<String>,
    /// It failed before, or the user called it bad (F121).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub held_before: Option<super::known::HeldBefore>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scan: Option<Vec<super::scan::FileScanReport>>,
}

impl SafetyReport {
    /// A program, or a name that hides what the file is. It is left out, and by hand the user is asked about the rest. For
    /// what Enten fetches by itself nobody is there to ask, so such a release does not come at all.
    pub fn has_program(&self) -> bool {
        self.files.iter().any(|file| {
            matches!(
                file.reason.as_deref(),
                Some("dangerous_extension" | "double_extension" | "hidden_signs")
            )
        })
    }
}

/// Evaluates torrent metadata before payload download according to `docs/reference/safety.md`.
pub fn evaluate(
    meta: &TorrentMetadata,
    mode: Mode,
    level: SafetyLevel,
    flags: TrustFlags,
) -> SafetyReport {
    let has_anime_video = mode == Mode::Anime
        && meta.files.iter().any(|f| {
            file_ext(&f.path)
                .map(|ext| ANIME_VIDEO_EXTS.contains(&ext.as_str()))
                .unwrap_or(false)
        });

    let mut blocked = false;
    let mut warnings = Vec::new();
    let mut files = Vec::with_capacity(meta.files.len());

    let torrent_is_1080p = meta.name.to_ascii_lowercase().contains("1080p");

    for f in &meta.files {
        let ext = file_ext(&f.path);
        let ext_str = ext.as_deref().unwrap_or("");
        let is_dangerous = is_program_name(&f.path);
        let hides_name = hides_its_name(&f.path);
        let is_double = is_dangerous && has_hidden_inner_ext(&f.path);
        let is_archive = ARCHIVE_EXTS.contains(&ext_str);
        let is_allowed_media = is_mode_media(mode, ext_str, f.size_bytes);
        let is_suspicious_name = has_suspicious_token(&f.path);

        // Even when level is `Off`, never mark a dangerous or non-media file as library-ready.
        let is_unkeepable = cfg!(windows) && windows_cannot_keep(&f.path);
        let library_ready = !is_dangerous && !hides_name && !is_unkeepable && is_allowed_media;

        let report = |decision, selected, reason: Option<&str>, library_ready| FileReport {
            index: f.index,
            path: f.path.clone(),
            size_bytes: f.size_bytes,
            decision,
            selected,
            reason: reason.map(Into::into),
            library_ready,
        };
        // A file that is not downloaded and never reaches the library.
        let refused = |decision, reason| report(decision, false, Some(reason), false);

        if level == SafetyLevel::Off {
            // Off does not block the torrent, but a non-media file is still
            // not downloaded, so one exe cannot fail the episode beside it.
            let selected = f.selected && library_ready;
            files.push(report(PreDecision::Allow, selected, None, library_ready));
            continue;
        }

        // 0. A name made to be misread. It says more than the ending behind it.
        if hides_name {
            let decision = skip_or_block(level, &mut blocked);
            files.push(refused(decision, "hidden_signs"));
            continue;
        }

        // 1. Dangerous / double extension — never softened by `trusted`.
        if is_dangerous {
            let reason = if is_double {
                "double_extension"
            } else {
                "dangerous_extension"
            };
            let decision = skip_or_block(level, &mut blocked);
            files.push(refused(decision, reason));
            continue;
        }

        // 2. Suspicious name tokens.
        if is_suspicious_name {
            let decision = skip_or_block(level, &mut blocked);
            files.push(refused(decision, "suspicious_name"));
            continue;
        }

        // 3. Archives in Anime mode.
        if mode == Mode::Anime && is_archive {
            if has_anime_video {
                let decision = warn_or_block(level, &mut blocked);
                if decision == PreDecision::Warn {
                    warnings.push("archive_alongside_video".into());
                }
                files.push(refused(decision, "archive_alongside_video"));
            } else {
                let decision = skip_or_block(level, &mut blocked);
                files.push(refused(decision, "archive_only"));
            }
            continue;
        }

        // 4. Mode type mismatch.
        if !is_allowed_media {
            let decision = skip_or_block(level, &mut blocked);
            files.push(refused(decision, "type_mismatch"));
            continue;
        }

        // No danger, so Strict lets the rest of the release come. Windows would make an empty file of it.
        if is_unkeepable {
            files.push(refused(PreDecision::Deselect, "windows_name"));
            continue;
        }

        // 5. Size heuristics.
        if let Some(size_reason) =
            check_size_heuristic(mode, ext_str, &f.path, f.size_bytes, torrent_is_1080p)
        {
            if level == SafetyLevel::Balanced && flags.trusted {
                // Trusted hint softens a size warning in balanced.
                files.push(report(PreDecision::Allow, f.selected, None, true));
            } else {
                let decision = warn_or_block(level, &mut blocked);
                if decision == PreDecision::Warn {
                    warnings.push(size_reason.into());
                }
                let kept = decision != PreDecision::Block;
                files.push(report(
                    decision,
                    kept && f.selected,
                    Some(size_reason),
                    kept,
                ));
            }
            continue;
        }

        files.push(report(PreDecision::Allow, f.selected, None, true));
    }

    // 6. Remake hint on auto-download.
    if level != SafetyLevel::Off && flags.remake && flags.auto_download {
        warnings.push("remake_auto_download".into());
        if level == SafetyLevel::Strict {
            blocked = true;
        }
    }

    SafetyReport {
        policy_version: POLICY_VERSION,
        infohash: meta.infohash.clone(),
        mode,
        level,
        blocked,
        files,
        warnings,
        held_before: None,
        scan: None,
    }
}

fn skip_or_block(level: SafetyLevel, blocked: &mut bool) -> PreDecision {
    match level {
        SafetyLevel::Strict => {
            *blocked = true;
            PreDecision::Block
        }
        SafetyLevel::Balanced => PreDecision::Deselect,
        SafetyLevel::Off => PreDecision::Allow,
    }
}

fn warn_or_block(level: SafetyLevel, blocked: &mut bool) -> PreDecision {
    match level {
        SafetyLevel::Strict => {
            *blocked = true;
            PreDecision::Block
        }
        SafetyLevel::Balanced => PreDecision::Warn,
        SafetyLevel::Off => PreDecision::Allow,
    }
}

pub(super) fn file_ext(path: &str) -> Option<String> {
    let name = path.rsplit(['/', '\\']).next().unwrap_or(path);
    let (_, ext) = name.rsplit_once('.')?;
    if ext.is_empty() {
        return None;
    }
    Some(ext.to_ascii_lowercase())
}

/// Signs that turn the direction of the letters around, and signs nobody can see. `U+202E` makes `gpj.exe` look like
/// `exe.jpg`. Not in here: what Persian, Hebrew, Arabic and emoji need (`U+200C` to `U+200F`).
pub(super) fn hides_its_name(path: &str) -> bool {
    path.chars().any(|sign| {
        matches!(
            sign,
            '\u{202A}'..='\u{202E}'
                | '\u{2066}'..='\u{2069}'
                | '\u{2060}'..='\u{2064}'
                | '\u{200B}'
                | '\u{FEFF}'
                | '\u{00AD}'
                | '\u{0000}'..='\u{001F}'
                | '\u{007F}'
        )
    })
}

/// After a colon Windows hides the file behind an empty one. With the others it makes none at all.
fn windows_cannot_keep(path: &str) -> bool {
    path.contains([':', '<', '>', '"', '|', '?', '*'])
}

/// Whether the name says that it is something to run. Windows leaves dots and spaces at the end out.
pub(super) fn is_program_name(path: &str) -> bool {
    file_ext(path.trim_end_matches(['.', ' ']))
        .is_some_and(|ext| DANGEROUS_EXTS.contains(&ext.as_str()))
}

fn has_hidden_inner_ext(path: &str) -> bool {
    let name = path.rsplit(['/', '\\']).next().unwrap_or(path);
    let Some((stem, _)) = name.rsplit_once('.') else {
        return false;
    };
    let Some((_, inner)) = stem.rsplit_once('.') else {
        return false;
    };
    let inner = inner.to_ascii_lowercase();
    let inner = inner.as_str();
    ANIME_VIDEO_EXTS.contains(&inner)
        || ANIME_SUB_EXTS.contains(&inner)
        || MANGA_BOOK_EXTS.contains(&inner)
        || MANGA_IMAGE_EXTS.contains(&inner)
        || ARCHIVE_EXTS.contains(&inner)
}

fn is_mode_media(mode: Mode, ext: &str, size_bytes: i64) -> bool {
    match mode {
        Mode::Anime => {
            ANIME_VIDEO_EXTS.contains(&ext)
                || ANIME_SUB_EXTS.contains(&ext)
                || (ANIME_TEXT_EXTS.contains(&ext) && size_bytes <= MAX_SMALL_TEXT_BYTES)
        }
        Mode::Manga => MANGA_BOOK_EXTS.contains(&ext) || MANGA_IMAGE_EXTS.contains(&ext),
    }
}

fn matches_suspicious(token: &str) -> bool {
    !token.is_empty() && SUSPICIOUS_TOKENS.iter().any(|flag| token.starts_with(flag))
}

fn has_suspicious_token(path: &str) -> bool {
    for segment in path.split(['/', '\\']) {
        let lower = segment.to_ascii_lowercase();
        let stem = lower.rsplit_once('.').map_or(lower.as_str(), |(s, _)| s);
        if matches_suspicious(stem) {
            return true;
        }
        // Whole tokens, then hyphen parts so `k-lite` still matches as one token above.
        for tok in stem.split([' ', '_', '.', '[', ']', '(', ')']) {
            if matches_suspicious(tok) {
                return true;
            }
            for sub in tok.split('-') {
                if matches_suspicious(sub) {
                    return true;
                }
            }
        }
    }
    false
}

const BONUS_TOKENS: &[&str] = &[
    "sample", "nced", "ncop", "credit", "credits", "preview", "trailer", "menu", "extra", "extras",
    "pv",
];

fn is_volume_name(path: &str) -> bool {
    for segment in path.split(['/', '\\']) {
        let lower = segment.to_ascii_lowercase();
        let stem = lower
            .rsplit_once('.')
            .map_or(lower.as_str(), |(stem, _)| stem);
        for tok in stem.split([' ', '_', '.', '[', ']', '(', ')', '-']) {
            if tok == "vol" || tok == "volume" || tok == "omnibus" {
                return true;
            }
            if let Some(rest) = tok.strip_prefix('v')
                && !rest.is_empty()
                && rest.chars().all(|c| c.is_ascii_digit())
            {
                return true;
            }
        }
    }
    false
}

fn is_bonus_video(path: &str) -> bool {
    for segment in path.split(['/', '\\']) {
        let lower = segment.to_ascii_lowercase();
        let stem = lower.rsplit_once('.').map_or(lower.as_str(), |(s, _)| s);
        for tok in stem.split([' ', '_', '.', '[', ']', '(', ')', '-']) {
            if BONUS_TOKENS.contains(&tok) {
                return true;
            }
        }
    }
    false
}

fn check_size_heuristic(
    mode: Mode,
    ext: &str,
    path: &str,
    size_bytes: i64,
    torrent_is_1080p: bool,
) -> Option<&'static str> {
    if size_bytes <= 0 {
        return None;
    }
    let lower = path.to_ascii_lowercase();
    match mode {
        Mode::Anime if ANIME_VIDEO_EXTS.contains(&ext) => {
            let is_1080p = torrent_is_1080p || lower.contains("1080p");
            // A season titled 1080p also carries NCEDs and samples. The floor
            // applies to the episode, not to those extras.
            if is_1080p
                && !is_bonus_video(path)
                && !(MIN_1080P_EPISODE_BYTES..=MAX_1080P_EPISODE_BYTES).contains(&size_bytes)
            {
                return Some("size_heuristic");
            }
        }
        Mode::Manga if MANGA_BOOK_EXTS.contains(&ext) => {
            let is_volume = is_volume_name(path);
            if !is_volume && size_bytes > MAX_SINGLE_CHAPTER_BYTES {
                return Some("size_heuristic");
            }
        }
        _ => {}
    }
    None
}
