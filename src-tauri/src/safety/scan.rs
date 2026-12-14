use std::fs::File;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::process::Command;

use super::policy::DANGEROUS_EXTS;

/// Recognized file kinds from leading magic bytes (`docs/reference/safety.md`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaKind {
    Matroska,
    Mp4,
    Zip,
    Rar,
    Pdf,
    WindowsPe,
}

/// Target OS selector for `scan_file` so tests can exercise every platform path.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Os {
    Windows,
    MacOs,
    Linux,
    Mobile,
}

impl Os {
    pub fn current() -> Self {
        #[cfg(target_os = "windows")]
        {
            Os::Windows
        }
        #[cfg(target_os = "macos")]
        {
            Os::MacOs
        }
        #[cfg(target_os = "linux")]
        {
            Os::Linux
        }
        #[cfg(any(target_os = "android", target_os = "ios"))]
        {
            Os::Mobile
        }
        #[cfg(not(any(
            target_os = "windows",
            target_os = "macos",
            target_os = "linux",
            target_os = "android",
            target_os = "ios"
        )))]
        {
            Os::Linux
        }
    }
}

/// Post-download decision for type check or OS scan. Matches `safety_events.decision`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScanDecision {
    Pass,
    Fail,
    ScanUnavailable,
}

impl ScanDecision {
    pub fn as_str(self) -> &'static str {
        match self {
            ScanDecision::Pass => "pass",
            ScanDecision::Fail => "fail",
            ScanDecision::ScanUnavailable => "scan_unavailable",
        }
    }
}

/// Result of scanning a single file with the OS tool.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub decision: ScanDecision,
    pub scanner: String,
    pub reason: Option<String>,
}

/// Combined post-download report for one file (type check + OS scan).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileScanReport {
    pub index: u32,
    pub path: String,
    pub type_check: ScanDecision,
    pub type_reason: Option<String>,
    pub os_scan: Option<ScanResult>,
}

/// Joins `relative` onto `root` only when the result cannot leave `root`.
/// Absolute paths and `..` are rejected. Torrent names are not a path sandbox.
pub fn contained_path(root: &Path, relative: &str) -> Option<PathBuf> {
    if relative.is_empty() {
        return None;
    }
    let rel = Path::new(relative);
    if rel.is_absolute() {
        return None;
    }
    let mut safe = PathBuf::new();
    for component in rel.components() {
        match component {
            Component::Normal(part) => safe.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => return None,
        }
    }
    if safe.as_os_str().is_empty() {
        return None;
    }
    Some(root.join(safe))
}

/// Inspects the leading bytes of a file and returns its `MediaKind`, if known.
pub fn magic_kind(head: &[u8]) -> Option<MediaKind> {
    if head.len() >= 2 && head[0] == 0x4D && head[1] == 0x5A {
        return Some(MediaKind::WindowsPe);
    }
    if head.len() >= 4 && head[0..4] == [0x1A, 0x45, 0xDF, 0xA3] {
        return Some(MediaKind::Matroska);
    }
    if head.len() >= 8 && &head[4..8] == b"ftyp" {
        return Some(MediaKind::Mp4);
    }
    if head.len() >= 4 && head[0..4] == [0x50, 0x4B, 0x03, 0x04] {
        return Some(MediaKind::Zip);
    }
    if head.len() >= 4 && head[0..4] == [0x52, 0x61, 0x72, 0x21] {
        return Some(MediaKind::Rar);
    }
    if head.len() >= 4 && &head[0..4] == b"%PDF" {
        return Some(MediaKind::Pdf);
    }
    None
}

/// Runs the magic-byte type check on a file on disk.
/// `MZ` (Windows PE) is always `Fail` with reason `"type_mismatch"`.
pub fn check_file_type(path: &Path) -> (ScanDecision, Option<String>) {
    let mut file = match File::open(path) {
        Ok(f) => f,
        Err(_) => return (ScanDecision::Fail, Some("file_missing".into())),
    };
    let mut head = [0u8; 16];
    let n = match file.read(&mut head) {
        Ok(n) => n,
        Err(_) => return (ScanDecision::Fail, Some("read_error".into())),
    };
    let kind = magic_kind(&head[..n]);

    // Windows PE (`MZ`) is always a failure in the media library.
    if kind == Some(MediaKind::WindowsPe) {
        return (ScanDecision::Fail, Some("type_mismatch".into()));
    }

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();

    // Scripts and installers have no magic check, so reject them by extension.
    if DANGEROUS_EXTS.contains(&ext.as_str()) {
        return (ScanDecision::Fail, Some("dangerous_extension".into()));
    }

    let expected = match ext.as_str() {
        "mkv" | "webm" => Some(MediaKind::Matroska),
        "mp4" | "m4v" | "mov" => Some(MediaKind::Mp4),
        "cbz" | "zip" | "epub" => Some(MediaKind::Zip),
        "cbr" | "rar" => Some(MediaKind::Rar),
        "pdf" => Some(MediaKind::Pdf),
        _ => None,
    };

    if let Some(expected_kind) = expected {
        if kind != Some(expected_kind) {
            return (ScanDecision::Fail, Some("type_mismatch".into()));
        }
        if ext == "epub" && !epub_has_mimetype(path) {
            return (ScanDecision::Fail, Some("type_mismatch".into()));
        }
    }

    (ScanDecision::Pass, None)
}

fn epub_has_mimetype(path: &Path) -> bool {
    let Ok(file) = File::open(path) else {
        return false;
    };
    let Ok(mut archive) = zip::ZipArchive::new(file) else {
        return false;
    };
    archive.by_name("mimetype").is_ok()
}

/// Runs the platform-appropriate OS scanner on `path`.
/// Never fabricates a `Pass` when no scanner ran.
pub async fn scan_file(path: &Path, os: Os) -> ScanResult {
    match os {
        Os::Windows => scan_windows_defender(path, resolve_mpcmdrun()).await,
        Os::MacOs => scan_macos_quarantine(path).await,
        Os::Linux | Os::Mobile => ScanResult {
            decision: ScanDecision::ScanUnavailable,
            scanner: "none".into(),
            reason: Some("no_os_scanner".into()),
        },
    }
}

/// Resolves `MpCmdRun.exe` from `%ProgramData%\Microsoft\Windows Defender\Platform\<latest>\`
/// or `%ProgramFiles%\Windows Defender\`.
pub fn resolve_mpcmdrun() -> Option<PathBuf> {
    if let Ok(program_data) = std::env::var("ProgramData") {
        let platform_dir = PathBuf::from(program_data)
            .join("Microsoft")
            .join("Windows Defender")
            .join("Platform");
        if let Ok(entries) = std::fs::read_dir(&platform_dir) {
            let mut candidates: Vec<PathBuf> = entries
                .filter_map(|e| e.ok())
                .map(|e| e.path().join("MpCmdRun.exe"))
                .filter(|p| p.is_file())
                .collect();
            candidates.sort_by_key(|path| defender_version(path));
            if let Some(latest) = candidates.pop() {
                return Some(latest);
            }
        }
    }

    if let Ok(program_files) = std::env::var("ProgramFiles") {
        let fallback = PathBuf::from(program_files)
            .join("Windows Defender")
            .join("MpCmdRun.exe");
        if fallback.is_file() {
            return Some(fallback);
        }
    }

    None
}

pub(crate) async fn scan_windows_defender(path: &Path, binary: Option<PathBuf>) -> ScanResult {
    let Some(bin) = binary else {
        return ScanResult {
            decision: ScanDecision::ScanUnavailable,
            scanner: "defender".into(),
            reason: Some("defender_missing".into()),
        };
    };

    let mut cmd = Command::new(&bin);
    // Dropping the timed-out `output()` future does not reap the child unless this is set.
    cmd.kill_on_drop(true)
        .arg("-Scan")
        .arg("-ScanType")
        .arg("3")
        .arg("-File")
        .arg(path);

    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output = match tokio::time::timeout(Duration::from_secs(120), cmd.output()).await {
        Ok(Ok(out)) => out,
        Ok(Err(_)) => {
            return ScanResult {
                decision: ScanDecision::ScanUnavailable,
                scanner: "defender".into(),
                reason: Some("defender_exec_failed".into()),
            };
        }
        Err(_) => {
            return ScanResult {
                decision: ScanDecision::ScanUnavailable,
                scanner: "defender".into(),
                reason: Some("defender_timeout".into()),
            };
        }
    };

    // If Defender quarantined/deleted the file out from under us, treat as fail.
    if !path.exists() {
        return ScanResult {
            decision: ScanDecision::Fail,
            scanner: "defender".into(),
            reason: Some("file_quarantined_by_defender".into()),
        };
    }

    match output.status.code() {
        Some(0) => ScanResult {
            decision: ScanDecision::Pass,
            scanner: "defender".into(),
            reason: None,
        },
        // Microsoft uses 2 for a threat and for a scan that could not run.
        // A threat removes the file (handled above) or says so in the output.
        // Anything else must stay scan_unavailable, or a locked file becomes a permanent error.
        Some(2) if output_mentions_threat(&output) => ScanResult {
            decision: ScanDecision::Fail,
            scanner: "defender".into(),
            reason: Some("defender_threat".into()),
        },
        _ => ScanResult {
            decision: ScanDecision::ScanUnavailable,
            scanner: "defender".into(),
            reason: Some("defender_unavailable".into()),
        },
    }
}

fn output_mentions_threat(output: &std::process::Output) -> bool {
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let text = format!("{stdout}\n{stderr}").to_ascii_lowercase();
    text.contains("threat")
}

/// Platform folders are `4.18.24090.11-0`. Lexicographic order picks `.9` over `.11`.
fn defender_version(path: &Path) -> Vec<u32> {
    let Some(name) = path
        .parent()
        .and_then(|dir| dir.file_name())
        .and_then(|n| n.to_str())
    else {
        return Vec::new();
    };
    name.split(|c: char| !c.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .map(|part| part.parse::<u32>().unwrap_or(0))
        .collect()
}

async fn scan_macos_quarantine(path: &Path) -> ScanResult {
    #[cfg(target_os = "macos")]
    {
        let _ = Command::new("xattr")
            .arg("-w")
            .arg("com.apple.quarantine")
            .arg("0081;00000000;Enten;")
            .arg(path)
            .output()
            .await;
    }
    let _ = path;
    // macOS quarantine xattr is not a content scanner; never claim content scanning happened.
    ScanResult {
        decision: ScanDecision::ScanUnavailable,
        scanner: "quarantine-xattr".into(),
        reason: Some("macos_quarantine_only".into()),
    }
}
