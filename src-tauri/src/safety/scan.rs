use std::fs::File;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::LazyLock;
use std::time::Duration;

use regex::Regex;
use serde::{Deserialize, Serialize};
use tokio::process::Command;

use super::clam;
use super::policy::is_program_name;

/// Recognized file kinds from leading magic bytes (`docs/reference/safety.md`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaKind {
    Matroska,
    Mp4,
    Avi,
    Zip,
    Rar,
    SevenZip,
    Pdf,
    /// Something to run, of any computer: a program, a script, a shortcut or an installer.
    Program,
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
    /// The file in the archive that the reason is about.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub inner: Option<String>,
    /// `None` when it is no archive.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub inside: Option<Inside>,
    pub os_scan: Option<ScanResult>,
}

/// Whether somebody looked into an archive.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Inside {
    Looked,
    /// It is one that Enten has no reader for, or it is broken.
    Unread,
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

/// How everything begins that a computer would run.
const PROGRAMS: &[&[u8]] = &[
    // Windows, and its installers, shortcuts and cabinets.
    b"MZ",
    &[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1],
    &[0x4C, 0x00, 0x00, 0x00, 0x01, 0x14, 0x02, 0x00],
    b"MSCF",
    // Linux, and scripts.
    b"\x7FELF",
    b"#!",
    // macOS: one kind of processor, either way around, and several in one.
    &[0xFE, 0xED, 0xFA, 0xCE],
    &[0xFE, 0xED, 0xFA, 0xCF],
    &[0xCE, 0xFA, 0xED, 0xFE],
    &[0xCF, 0xFA, 0xED, 0xFE],
    &[0xCA, 0xFE, 0xBA, 0xBE],
];

/// As much of a file as [`magic_kind`] looks at.
pub(super) const HEAD: usize = 16;

/// Inspects the leading bytes of a file and returns its `MediaKind`, if known.
pub fn magic_kind(head: &[u8]) -> Option<MediaKind> {
    if PROGRAMS.iter().any(|start| head.starts_with(start)) {
        return Some(MediaKind::Program);
    }
    if head.len() >= 4 && head[0..4] == [0x1A, 0x45, 0xDF, 0xA3] {
        return Some(MediaKind::Matroska);
    }
    if head.len() >= 8 && &head[4..8] == b"ftyp" {
        return Some(MediaKind::Mp4);
    }
    if head.len() >= 12 && head.starts_with(b"RIFF") && &head[8..12] == b"AVI " {
        return Some(MediaKind::Avi);
    }
    if head.starts_with(&[0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C]) {
        return Some(MediaKind::SevenZip);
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
/// What begins like a program is always `Fail` with the reason `"program"`.
pub fn check_file_type(path: &Path) -> (ScanDecision, Option<String>) {
    let mut file = match File::open(path) {
        Ok(f) => f,
        Err(_) => return (ScanDecision::Fail, Some("file_missing".into())),
    };
    let mut head = [0u8; HEAD];
    let n = match file.read(&mut head) {
        Ok(n) => n,
        Err(_) => return (ScanDecision::Fail, Some("read_error".into())),
    };
    let kind = magic_kind(&head[..n]);

    if kind == Some(MediaKind::Program) {
        return (ScanDecision::Fail, Some("program".into()));
    }

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();

    // Most scripts begin with anything, so they are rejected by extension.
    if is_program_name(&path.to_string_lossy()) {
        return (ScanDecision::Fail, Some("dangerous_extension".into()));
    }

    // A picture that is none is only a broken page.
    let expected: &[MediaKind] = match ext.as_str() {
        "mkv" | "webm" => &[MediaKind::Matroska],
        "mp4" | "m4v" | "mov" => &[MediaKind::Mp4],
        "avi" => &[MediaKind::Avi],
        // Groups often name a comic after another kind of archive.
        "cbz" | "cbr" | "cb7" => &[MediaKind::Zip, MediaKind::Rar, MediaKind::SevenZip],
        "zip" | "epub" => &[MediaKind::Zip],
        "rar" => &[MediaKind::Rar],
        "pdf" => &[MediaKind::Pdf],
        _ => &[],
    };
    let is_other = !expected.is_empty() && !kind.is_some_and(|kind| expected.contains(&kind));
    if is_other || (ext == "epub" && !epub_has_mimetype(path)) {
        return (ScanDecision::Fail, Some("type_mismatch".into()));
    }

    (ScanDecision::Pass, None)
}

/// The kind of a file that is an archive.
pub(super) fn archive_kind(path: &Path) -> Option<MediaKind> {
    let mut head = Vec::with_capacity(HEAD);
    let file = File::open(path).ok()?;
    file.take(HEAD as u64).read_to_end(&mut head).ok()?;
    magic_kind(&head)
        .filter(|kind| matches!(kind, MediaKind::Zip | MediaKind::Rar | MediaKind::SevenZip))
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
        Os::MacOs => {
            let marked = scan_macos_quarantine(path).await;
            clam::scan(path, &clam::installed()).await.unwrap_or(marked)
        }
        Os::Linux => clam::scan(path, &clam::installed())
            .await
            .unwrap_or_else(no_scanner),
        Os::Mobile => no_scanner(),
    }
}

fn no_scanner() -> ScanResult {
    ScanResult {
        decision: ScanDecision::ScanUnavailable,
        scanner: "none".into(),
        reason: Some("no_os_scanner".into()),
    }
}

/// The antivirus that would be asked on this computer.
pub fn scanner_name() -> Option<&'static str> {
    match Os::current() {
        Os::Windows => resolve_mpcmdrun().map(|_| "Microsoft Defender"),
        Os::MacOs | Os::Linux => (!clam::installed().is_empty()).then_some("ClamAV"),
        Os::Mobile => None,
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
        return defender(ScanDecision::ScanUnavailable, Some("defender_missing"));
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

    let at = path.to_path_buf();
    let bytes = tokio::task::spawn_blocking(move || size_below(&at))
        .await
        .unwrap_or(0);
    let output = match tokio::time::timeout(defender_time(bytes), cmd.output()).await {
        Ok(Ok(out)) => out,
        Ok(Err(_)) => {
            return defender(ScanDecision::ScanUnavailable, Some("defender_exec_failed"));
        }
        Err(_) => {
            return defender(ScanDecision::ScanUnavailable, Some("defender_timeout"));
        }
    };

    // If Defender quarantined/deleted the file out from under us, treat as fail.
    if !path.exists() {
        return defender(ScanDecision::Fail, Some("file_quarantined_by_defender"));
    }

    match output.status.code() {
        Some(0) => defender(ScanDecision::Pass, None),
        // Microsoft uses 2 for a threat and for a scan that could not run.
        // A threat removes the file (handled above) or says so in the output.
        // Anything else must stay scan_unavailable, or a locked file becomes a permanent error.
        Some(2) if mentions_threat(&said(&output)) => {
            defender(ScanDecision::Fail, Some("defender_threat"))
        }
        _ => defender(ScanDecision::ScanUnavailable, Some("defender_unavailable")),
    }
}

/// How long Defender gets for what it is given. It reads all of it, so two minutes are enough for an episode and not
/// for a season: the time grows with the size, at a speed that a slow disk reaches too. Without this a large download
/// was never checked, and on *Strict* it failed every time.
fn defender_time(bytes: u64) -> Duration {
    const BASE: Duration = Duration::from_secs(120);
    const BYTES_A_SECOND: u64 = 20 * 1024 * 1024;
    const MOST: Duration = Duration::from_secs(2 * 60 * 60);
    (BASE + Duration::from_secs(bytes / BYTES_A_SECOND)).min(MOST)
}

/// The bytes of a file, or of every file below a folder. A link is not followed.
fn size_below(path: &Path) -> u64 {
    let Ok(meta) = std::fs::symlink_metadata(path) else {
        return 0;
    };
    if meta.is_file() {
        return meta.len();
    }
    if !meta.is_dir() {
        return 0;
    }
    let inside = std::fs::read_dir(path).into_iter().flatten().flatten();
    inside.map(|entry| size_below(&entry.path())).sum()
}

fn defender(decision: ScanDecision, reason: Option<&str>) -> ScanResult {
    ScanResult {
        decision,
        scanner: "defender".into(),
        reason: reason.map(Into::into),
    }
}

fn said(output: &std::process::Output) -> String {
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    format!("{stdout}\n{stderr}")
}

/// Whether what Defender printed names a threat. Its sentences are in the language of Windows, so the English word
/// alone misses a threat everywhere else. The name of a threat is the same in every language, and has a form of its
/// own: kind, platform, family (`Virus:DOS/EICAR_Test_File`, `Trojan:Win32/Wacatac.B!ml`). A path (`C:\…`) and an
/// address (`https://…`) do not have that form.
fn mentions_threat(text: &str) -> bool {
    static NAME: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"\b[A-Za-z]{3,}:[A-Za-z0-9_]{2,}/[A-Za-z0-9_]").ok());
    text.to_ascii_lowercase().contains("threat")
        || NAME.as_ref().is_some_and(|name| name.is_match(text))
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defender_gets_more_time_for_more_bytes() {
        const GB: u64 = 1024 * 1024 * 1024;
        assert_eq!(defender_time(0), Duration::from_secs(120));
        assert_eq!(defender_time(GB), Duration::from_secs(120 + 51));
        assert_eq!(defender_time(40 * GB), Duration::from_secs(120 + 2048));
        assert_eq!(defender_time(u64::MAX), Duration::from_secs(7200));
    }

    #[test]
    fn the_size_of_a_folder_is_that_of_every_file_below_it() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("a").join("b")).unwrap();
        std::fs::write(dir.path().join("one"), [0u8; 10]).unwrap();
        std::fs::write(dir.path().join("a").join("b").join("two"), [0u8; 32]).unwrap();
        assert_eq!(size_below(dir.path()), 42);
        assert_eq!(size_below(&dir.path().join("one")), 10);
        assert_eq!(size_below(&dir.path().join("nothing")), 0);
    }

    /// The second text is in the form Defender prints in German. It was written after that form, not taken from a run.
    #[test]
    fn a_threat_is_known_by_its_name_in_any_language() {
        assert!(mentions_threat("Scanning C:\\q found 1 threats."));
        let german = "Suchvorgang wird gestartet...\nBedrohung                  : Virus:DOS/EICAR_Test_File\nRessourcen                 : 1 insgesamt\n    file                   : C:\\q\\a.exe";
        assert!(mentions_threat(german));
        assert!(mentions_threat("Trojan:Win32/Wacatac.B!ml"));
        // A scan that could not run: a path, a code and an address are not the name of a threat.
        let failed = "CmdTool: Failed with hr = 0x80508023. Check C:\\Users\\a\\AppData\\Local\\Temp\\MpCmdRun.log\nhttps://go.microsoft.com/fwlink/?linkid=1";
        assert!(!mentions_threat(failed));
        assert!(!mentions_threat(
            "Fehler beim Scannen von D:/Anime/Serie: Zugriff verweigert"
        ));
    }
}
