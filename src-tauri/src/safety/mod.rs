//! M05 — Safety Check (F31).
//!
//! Pre-download policy evaluation (`evaluate`), post-download magic-byte type
//! check (`magic_kind`, `check_file_type`), OS scanner dispatch (`scan_file`),
//! and SQLite persistence for `torrent_files` and `safety_events`.

mod hints;
mod persist;
mod policy;
mod scan;

use std::path::Path;

use crate::db::Db;
use crate::engine::MetaFile;
use crate::error::IpcError;
use crate::settings::{Mode, Safety, SafetyLevel};

pub use self::hints::ReleaseHints;
pub use self::persist::{
    SafetyEvent, SafetyEventDraft, list_events, record_decisions, record_events,
    save_file_decisions,
};
pub use self::policy::{
    FileReport, MAX_1080P_EPISODE_BYTES, MAX_SINGLE_CHAPTER_BYTES, MIN_1080P_EPISODE_BYTES,
    POLICY_VERSION, PreDecision, SafetyReport, TrustFlags, evaluate,
};
pub fn passed_report(infohash: &str, mode: Mode, level: SafetyLevel) -> SafetyReport {
    SafetyReport {
        policy_version: POLICY_VERSION,
        infohash: infohash.to_string(),
        mode,
        level,
        blocked: false,
        files: Vec::new(),
        warnings: Vec::new(),
        scan: Some(Vec::new()),
    }
}

pub use self::scan::{
    FileScanReport, MediaKind, Os, ScanDecision, ScanResult, check_file_type, contained_path,
    magic_kind, resolve_mpcmdrun, scan_file,
};

/// What a post-download scan looks at: a torrent, or one file that came straight from a host.
pub struct ScanTarget<'a> {
    /// What its `safety_events` are found by.
    pub infohash: &'a str,
    /// `None` for a direct download, which has no row in `torrents`.
    pub torrent_id: Option<i64>,
    pub files: &'a [MetaFile],
}

/// Runs post-download magic-byte type check and optional OS scan on every
/// selected file of `target` under `root_dir`, recording `safety_events`.
/// Returns the first failure reason (`None` when every file passed) and the report.
pub async fn scan_files(
    db: &Db,
    target: &ScanTarget<'_>,
    root_dir: &Path,
    mode: Mode,
    safety: &Safety,
) -> Result<(Option<String>, SafetyReport), IpcError> {
    let mut checked = Vec::new();
    let mut events = Vec::new();
    let mut fail_reason: Option<String> = None;
    let mut any_type_pass = false;

    for f in target.files.iter().filter(|f| f.selected) {
        let (type_decision, type_reason) = match contained_path(root_dir, &f.path) {
            Some(full_path) => check_file_type(&full_path),
            None => (ScanDecision::Fail, Some("path_escape".into())),
        };
        events.push(event_draft(
            target,
            &f.path,
            "type_check",
            type_decision.as_str(),
            type_reason.as_deref(),
            Some("none"),
        ));
        if type_decision == ScanDecision::Pass {
            any_type_pass = true;
        } else {
            fail_reason
                .get_or_insert_with(|| type_reason.clone().unwrap_or_else(|| "type_check".into()));
        }
        checked.push((f.index, f.path.clone(), type_decision, type_reason));
    }

    // One Defender process for the directory. Per-file spawns dominate a season pack.
    let os_scan = if safety.scan_enabled && safety.level != SafetyLevel::Off && any_type_pass {
        let res = scan_file(root_dir, Os::current()).await;
        if res.decision == ScanDecision::Fail
            || (res.decision == ScanDecision::ScanUnavailable
                && safety.level == SafetyLevel::Strict)
        {
            fail_reason
                .get_or_insert_with(|| res.reason.clone().unwrap_or_else(|| "os_scan".into()));
        }
        for (_, path, decision, _) in &checked {
            if *decision != ScanDecision::Pass {
                continue;
            }
            events.push(event_draft(
                target,
                path,
                "os_scan",
                res.decision.as_str(),
                res.reason.as_deref(),
                Some(&res.scanner),
            ));
        }
        Some(res)
    } else {
        None
    };

    record_events(db, events).await?;

    let scan_reports = checked
        .into_iter()
        .map(|(index, path, type_check, type_reason)| FileScanReport {
            index,
            path,
            type_check,
            type_reason,
            os_scan: (type_check == ScanDecision::Pass)
                .then(|| os_scan.clone())
                .flatten(),
        })
        .collect();

    let report = SafetyReport {
        policy_version: POLICY_VERSION,
        infohash: target.infohash.to_string(),
        mode,
        level: safety.level,
        blocked: fail_reason.is_some(),
        files: Vec::new(),
        warnings: Vec::new(),
        scan: Some(scan_reports),
    };

    Ok((fail_reason, report))
}

fn event_draft(
    target: &ScanTarget<'_>,
    path: &str,
    stage: &str,
    decision: &str,
    reason: Option<&str>,
    scanner: Option<&str>,
) -> SafetyEventDraft {
    SafetyEventDraft {
        infohash: Some(target.infohash.to_string()),
        torrent_id: target.torrent_id,
        torrent_file_id: None,
        file_path: Some(path.to_string()),
        stage: stage.to_string(),
        decision: decision.to_string(),
        reason: reason.map(str::to_string),
        scanner: scanner.map(str::to_string),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::{MetaFile, TorrentMetadata};

    fn meta(name: &str, files: Vec<(&str, i64)>) -> TorrentMetadata {
        let total_bytes = files.iter().map(|(_, s)| *s).sum();
        TorrentMetadata {
            infohash: "a".repeat(40),
            name: name.into(),
            total_bytes,
            files: files
                .into_iter()
                .enumerate()
                .map(|(i, (p, s))| MetaFile {
                    index: i as u32,
                    path: p.into(),
                    size_bytes: s,
                    selected: true,
                })
                .collect(),
            private: false,
        }
    }

    #[test]
    fn balanced_deselects_exe_allows_mkv_and_does_not_block() {
        let m = meta(
            "[Sub] Show - 01 [1080p]",
            vec![("episode.mkv", 300 * 1024 * 1024), ("setup.exe", 500_000)],
        );
        let r = evaluate(
            &m,
            Mode::Anime,
            SafetyLevel::Balanced,
            TrustFlags::default(),
        );
        assert!(!r.blocked);
        assert_eq!(r.files[0].decision, PreDecision::Allow);
        assert!(r.files[0].selected);
        assert_eq!(r.files[1].decision, PreDecision::Deselect);
        assert!(!r.files[1].selected);
    }

    #[test]
    fn strict_blocks_torrent_with_exe() {
        let m = meta(
            "[Sub] Show - 01 [1080p]",
            vec![("episode.mkv", 300 * 1024 * 1024), ("setup.exe", 500_000)],
        );
        let r = evaluate(&m, Mode::Anime, SafetyLevel::Strict, TrustFlags::default());
        assert!(r.blocked);
        assert_eq!(r.files[1].decision, PreDecision::Block);
        assert!(!r.files[1].selected);
    }

    #[test]
    fn double_extension_is_flagged_as_executable_not_matroska() {
        let m = meta("Show", vec![("film.mkv.exe", 200 * 1024 * 1024)]);
        let r = evaluate(
            &m,
            Mode::Anime,
            SafetyLevel::Balanced,
            TrustFlags::default(),
        );
        assert_eq!(r.files[0].decision, PreDecision::Deselect);
        assert_eq!(r.files[0].reason.as_deref(), Some("double_extension"));
        assert!(!r.files[0].selected);
        assert!(!r.files[0].library_ready);
    }

    #[test]
    fn off_still_refuses_to_mark_exe_as_library_ready() {
        let m = meta(
            "Show",
            vec![("episode.mkv", 200 * 1024 * 1024), ("setup.exe", 1024)],
        );
        let r = evaluate(&m, Mode::Anime, SafetyLevel::Off, TrustFlags::default());
        assert!(!r.blocked);
        assert!(r.files[0].library_ready);
        assert!(!r.files[1].library_ready);
    }

    #[test]
    fn archive_only_video_torrent_is_skipped_or_blocked() {
        let m = meta("Show", vec![("Show.zip", 500 * 1024 * 1024)]);
        let bal = evaluate(
            &m,
            Mode::Anime,
            SafetyLevel::Balanced,
            TrustFlags::default(),
        );
        assert_eq!(bal.files[0].decision, PreDecision::Deselect);
        assert_eq!(bal.files[0].reason.as_deref(), Some("archive_only"));

        let str_r = evaluate(&m, Mode::Anime, SafetyLevel::Strict, TrustFlags::default());
        assert!(str_r.blocked);
    }

    #[test]
    fn archive_next_to_video_warns_in_balanced_and_blocks_in_strict() {
        let m = meta(
            "Show",
            vec![
                ("ep01.mkv", 300 * 1024 * 1024),
                ("extras.rar", 10 * 1024 * 1024),
            ],
        );
        let bal = evaluate(
            &m,
            Mode::Anime,
            SafetyLevel::Balanced,
            TrustFlags::default(),
        );
        assert!(!bal.blocked);
        assert_eq!(bal.files[1].decision, PreDecision::Warn);
        assert!(!bal.files[1].selected);

        let str_r = evaluate(&m, Mode::Anime, SafetyLevel::Strict, TrustFlags::default());
        assert!(str_r.blocked);
    }

    #[test]
    fn size_heuristic_softened_by_trusted_in_balanced_but_exe_never_allowed() {
        let m = meta(
            "[Sub] Show - 01 [1080p]",
            vec![("ep01.mkv", 10 * 1024 * 1024), ("codec.exe", 1024)],
        );
        let untrusted = evaluate(
            &m,
            Mode::Anime,
            SafetyLevel::Balanced,
            TrustFlags::default(),
        );
        assert_eq!(untrusted.files[0].decision, PreDecision::Warn);

        let trusted = evaluate(
            &m,
            Mode::Anime,
            SafetyLevel::Balanced,
            TrustFlags {
                trusted: true,
                remake: false,
                auto_download: false,
            },
        );
        assert_eq!(trusted.files[0].decision, PreDecision::Allow);
        assert_eq!(trusted.files[1].decision, PreDecision::Deselect);
    }

    #[test]
    fn magic_kind_recognises_all_table_entries() {
        assert_eq!(
            magic_kind(&[0x1A, 0x45, 0xDF, 0xA3]),
            Some(MediaKind::Matroska)
        );
        assert_eq!(
            magic_kind(b"\x00\x00\x00\x20ftypisom"),
            Some(MediaKind::Mp4)
        );
        assert_eq!(magic_kind(&[0x50, 0x4B, 0x03, 0x04]), Some(MediaKind::Zip));
        assert_eq!(magic_kind(&[0x52, 0x61, 0x72, 0x21]), Some(MediaKind::Rar));
        assert_eq!(magic_kind(b"%PDF-1.7"), Some(MediaKind::Pdf));
        assert_eq!(magic_kind(b"MZ\x90\x00"), Some(MediaKind::WindowsPe));
        assert_eq!(magic_kind(b"hello world"), None);
    }

    #[test]
    fn mz_named_mkv_fails_type_check() {
        let dir = tempfile::tempdir().unwrap();
        let fake_mkv = dir.path().join("episode.mkv");
        std::fs::write(&fake_mkv, b"MZ\x90\x00\x03\x00\x00\x00").unwrap();
        let (decision, reason) = check_file_type(&fake_mkv);
        assert_eq!(decision, ScanDecision::Fail);
        assert_eq!(reason.as_deref(), Some("type_mismatch"));
    }

    #[test]
    fn real_mkv_header_passes_type_check() {
        let dir = tempfile::tempdir().unwrap();
        let ok_mkv = dir.path().join("episode.mkv");
        std::fs::write(&ok_mkv, [0x1A, 0x45, 0xDF, 0xA3, 0x00, 0x00]).unwrap();
        let (decision, reason) = check_file_type(&ok_mkv);
        assert_eq!(decision, ScanDecision::Pass);
        assert!(reason.is_none());
    }

    #[tokio::test]
    async fn missing_defender_returns_scan_unavailable_not_pass() {
        let dir = tempfile::tempdir().unwrap();
        let f = dir.path().join("episode.mkv");
        std::fs::write(&f, [0x1A, 0x45, 0xDF, 0xA3]).unwrap();
        let res = scan::scan_windows_defender(&f, None).await;
        assert_eq!(res.decision, ScanDecision::ScanUnavailable);
    }

    #[tokio::test]
    async fn linux_and_mobile_return_scan_unavailable() {
        let dir = tempfile::tempdir().unwrap();
        let f = dir.path().join("episode.mkv");
        std::fs::write(&f, [0x1A, 0x45, 0xDF, 0xA3]).unwrap();
        assert_eq!(
            scan_file(&f, Os::Linux).await.decision,
            ScanDecision::ScanUnavailable
        );
        assert_eq!(
            scan_file(&f, Os::Mobile).await.decision,
            ScanDecision::ScanUnavailable
        );
    }
}
