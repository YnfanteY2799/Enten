use serde::{Deserialize, Serialize};

use crate::engine::TorrentMetadata;
use crate::settings::{Mode, SafetyLevel};

/// Versioned policy table so M13+ can tighten lists without a schema change.
pub const POLICY_VERSION: u32 = 1;

/// Size heuristics (v1 defaults from `docs/reference/safety.md`).
pub const MIN_1080P_EPISODE_BYTES: i64 = 50 * 1024 * 1024;
pub const MAX_1080P_EPISODE_BYTES: i64 = 30 * 1024 * 1024 * 1024;
pub const MAX_SINGLE_CHAPTER_BYTES: i64 = 400 * 1024 * 1024;
const MAX_SMALL_TEXT_BYTES: i64 = 1024 * 1024;

pub(super) const DANGEROUS_EXTS: &[&str] = &[
    "exe", "scr", "bat", "cmd", "com", "msi", "lnk", "ps1", "vbs", "js", "jse", "wsf", "jar",
    "apk", "dmg", "app", "sh", "deb", "rpm",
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
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scan: Option<Vec<super::scan::FileScanReport>>,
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
        let is_dangerous = DANGEROUS_EXTS.contains(&ext_str);
        let is_double = is_dangerous && has_hidden_inner_ext(&f.path);
        let is_archive = ARCHIVE_EXTS.contains(&ext_str);
        let is_allowed_media = is_mode_media(mode, ext_str, f.size_bytes);
        let is_suspicious_name = has_suspicious_token(&f.path);

        // Even when level is `Off`, never mark a dangerous or non-media file as library-ready.
        let library_ready = !is_dangerous && is_allowed_media;

        if level == SafetyLevel::Off {
            files.push(FileReport {
                index: f.index,
                path: f.path.clone(),
                size_bytes: f.size_bytes,
                decision: PreDecision::Allow,
                // Off does not block the torrent, but a non-media file is still
                // not downloaded, so one exe cannot fail the episode beside it.
                selected: f.selected && library_ready,
                reason: None,
                library_ready,
            });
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
            files.push(FileReport {
                index: f.index,
                path: f.path.clone(),
                size_bytes: f.size_bytes,
                decision,
                selected: false,
                reason: Some(reason.into()),
                library_ready: false,
            });
            continue;
        }

        // 2. Suspicious name tokens.
        if is_suspicious_name {
            let decision = skip_or_block(level, &mut blocked);
            files.push(FileReport {
                index: f.index,
                path: f.path.clone(),
                size_bytes: f.size_bytes,
                decision,
                selected: false,
                reason: Some("suspicious_name".into()),
                library_ready: false,
            });
            continue;
        }

        // 3. Archives in Anime mode.
        if mode == Mode::Anime && is_archive {
            if has_anime_video {
                let decision = warn_or_block(level, &mut blocked);
                if decision == PreDecision::Warn {
                    warnings.push("archive_alongside_video".into());
                }
                files.push(FileReport {
                    index: f.index,
                    path: f.path.clone(),
                    size_bytes: f.size_bytes,
                    decision,
                    selected: false,
                    reason: Some("archive_alongside_video".into()),
                    library_ready: false,
                });
            } else {
                let decision = skip_or_block(level, &mut blocked);
                files.push(FileReport {
                    index: f.index,
                    path: f.path.clone(),
                    size_bytes: f.size_bytes,
                    decision,
                    selected: false,
                    reason: Some("archive_only".into()),
                    library_ready: false,
                });
            }
            continue;
        }

        // 4. Mode type mismatch.
        if !is_allowed_media {
            let decision = skip_or_block(level, &mut blocked);
            files.push(FileReport {
                index: f.index,
                path: f.path.clone(),
                size_bytes: f.size_bytes,
                decision,
                selected: false,
                reason: Some("type_mismatch".into()),
                library_ready: false,
            });
            continue;
        }

        // 5. Size heuristics.
        if let Some(size_reason) =
            check_size_heuristic(mode, ext_str, &f.path, f.size_bytes, torrent_is_1080p)
        {
            if level == SafetyLevel::Balanced && flags.trusted {
                // Trusted hint softens a size warning in balanced.
                files.push(FileReport {
                    index: f.index,
                    path: f.path.clone(),
                    size_bytes: f.size_bytes,
                    decision: PreDecision::Allow,
                    selected: f.selected,
                    reason: None,
                    library_ready: true,
                });
            } else {
                let decision = warn_or_block(level, &mut blocked);
                if decision == PreDecision::Warn {
                    warnings.push(size_reason.into());
                }
                files.push(FileReport {
                    index: f.index,
                    path: f.path.clone(),
                    size_bytes: f.size_bytes,
                    decision,
                    selected: decision != PreDecision::Block && f.selected,
                    reason: Some(size_reason.into()),
                    library_ready: decision != PreDecision::Block,
                });
            }
            continue;
        }

        files.push(FileReport {
            index: f.index,
            path: f.path.clone(),
            size_bytes: f.size_bytes,
            decision: PreDecision::Allow,
            selected: f.selected,
            reason: None,
            library_ready: true,
        });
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

fn file_ext(path: &str) -> Option<String> {
    let name = path.rsplit(['/', '\\']).next().unwrap_or(path);
    let (_, ext) = name.rsplit_once('.')?;
    if ext.is_empty() {
        return None;
    }
    Some(ext.to_ascii_lowercase())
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
