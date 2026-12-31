//! M05 — Safety Check (F31), and the stronger checks of F121.
//!
//! Before a download: what the names say (`policy`), and whether it failed before (`known`). When it is finished: its first
//! bytes (`scan`), a look into its archives (`inside`), the antivirus (`scan`, `clam`) and the mark of Windows (`mark`).
//! What was decided is in `torrent_files` and `safety_events` (`persist`).

mod clam;
mod hints;
mod inside;
mod known;
mod mark;
mod persist;
mod policy;
mod scan;

use std::path::{Path, PathBuf};

use crate::db::Db;
use crate::engine::MetaFile;
use crate::error::IpcError;
use crate::settings::{Mode, Safety, SafetyLevel};

pub use self::hints::ReleaseHints;
pub use self::known::{
    BY_USER, HeldBefore, Known, fingerprint, forget as forget_known, list as list_known, recall,
    remember_file, remember_torrent,
};
pub(crate) use self::mark::carry as carry_mark;
pub use self::persist::{
    SafetyEvent, SafetyEventDraft, list_events, record_decisions, record_events,
    save_file_decisions,
};
pub use self::policy::{
    FileReport, MAX_1080P_EPISODE_BYTES, MAX_SINGLE_CHAPTER_BYTES, MIN_1080P_EPISODE_BYTES,
    POLICY_VERSION, PreDecision, SafetyReport, TrustFlags, evaluate,
};
pub use self::scan::{
    FileScanReport, Inside, MediaKind, Os, ScanDecision, ScanResult, check_file_type,
    contained_path, magic_kind, resolve_mpcmdrun, scan_file, scanner_name,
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
        held_before: None,
        scan: Some(Vec::new()),
    }
}

/// What a post-download scan looks at: a torrent, or one file that came straight from a host.
pub struct ScanTarget<'a> {
    /// What its `safety_events` are found by.
    pub infohash: &'a str,
    pub name: &'a str,
    /// `None` for a direct download, which has no row in `torrents`.
    pub torrent_id: Option<i64>,
    pub files: &'a [MetaFile],
    /// Enten fetched it. What another program had already is not marked.
    pub is_fetched: bool,
}

/// One file, once it was looked at.
struct Checked {
    index: u32,
    path: String,
    decision: ScanDecision,
    reason: Option<String>,
    inner: Option<String>,
    inside: Option<Inside>,
    /// To be remembered: its SHA-256 and size, and why.
    bad: Option<((String, i64), String)>,
}

/// Runs the check of a finished download on every selected file of `target` under `root_dir`: first bytes, inside its
/// archives, what failed before, and the antivirus. Records `safety_events`, and remembers what failed for good.
/// Returns the first failure as `reason` or `reason: file` (`None` when every file passed), and the report.
pub async fn scan_files(
    db: &Db,
    target: &ScanTarget<'_>,
    root_dir: &Path,
    mode: Mode,
    safety: &Safety,
) -> Result<(Option<String>, SafetyReport), IpcError> {
    let known = match safety.hash_list {
        true => known::bad_files(db).await?,
        false => Vec::new(),
    };
    let files: Vec<(u32, String, Option<PathBuf>)> = target
        .files
        .iter()
        .filter(|f| f.selected)
        .map(|f| (f.index, f.path.clone(), contained_path(root_dir, &f.path)))
        .collect();
    let (level, remembers) = (safety.level, safety.hash_list);
    let marks = safety.mark_of_the_web && target.is_fetched;
    let looked = tokio::task::spawn_blocking(move || {
        let one = |(index, path, place): (u32, String, Option<PathBuf>)| {
            if marks && let Some(place) = &place {
                mark::mark(place);
            }
            let mut one = Checked::new(index, path);
            one.look(place.as_deref(), level, &known);
            if remembers && let Some(place) = &place {
                one.keep(place);
            }
            one
        };
        files.into_iter().map(one).collect::<Vec<_>>()
    });
    let mut checked = looked
        .await
        .map_err(|e| IpcError::new("safety_failed", e.to_string()))?;

    let mut events = Vec::new();
    for one in &checked {
        // The details of a download tell from it that somebody looked inside.
        let scanner = match one.inside {
            Some(Inside::Looked) => "archive",
            _ => "none",
        };
        events.push(event_draft(
            target,
            &one.place(),
            "type_check",
            one.decision.as_str(),
            one.reason.as_deref(),
            Some(scanner),
        ));
        if one.inside == Some(Inside::Unread) && one.decision == ScanDecision::Pass {
            let unread = ScanDecision::ScanUnavailable.as_str();
            let why = Some("archive_unread");
            events.push(event_draft(
                target,
                &one.path,
                "type_check",
                unread,
                why,
                Some("none"),
            ));
        }
    }
    let first = checked
        .iter()
        .find(|one| one.decision != ScanDecision::Pass);
    let mut failed = first.map(|one| {
        let reason = one.reason.clone().unwrap_or_else(|| "type_check".into());
        (reason, Some(one.place()))
    });
    // What makes it bad for good may not be what failed first.
    let mut for_good = checked.iter().find_map(|one| {
        let known = one.bad.as_ref().map(|(_, reason)| reason);
        let reason = known.or(one.reason.as_ref())?;
        (known.is_some() || known::is_for_good(reason)).then(|| reason.clone())
    });

    // One Defender process for the directory. Per-file spawns dominate a season pack.
    let any_type_pass = checked.iter().any(|one| one.decision == ScanDecision::Pass);
    let os_scan = if safety.scan_enabled && safety.level != SafetyLevel::Off && any_type_pass {
        let res = scan_file(root_dir, Os::current()).await;
        if res.decision == ScanDecision::Fail
            || (res.decision == ScanDecision::ScanUnavailable
                && safety.level == SafetyLevel::Strict)
        {
            let reason = res.reason.clone().unwrap_or_else(|| "os_scan".into());
            if known::is_for_good(&reason) {
                for_good.get_or_insert_with(|| reason.clone());
                // It looked at the whole folder. Only with one file is it known which one it means.
                if let [one] = &mut checked[..]
                    && remembers
                    && let Some(place) = contained_path(root_dir, &one.path)
                {
                    one.bad = hashed(place).await.map(|bad| (bad, reason.clone()));
                }
            }
            failed.get_or_insert((reason, None));
        }
        for one in checked
            .iter()
            .filter(|one| one.decision == ScanDecision::Pass)
        {
            events.push(event_draft(
                target,
                &one.path,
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
    if remembers && let Some(reason) = for_good {
        remember_torrent(db, target.infohash, target.name, &reason).await?;
        for one in &mut checked {
            if let Some((bad, reason)) = one.bad.take() {
                remember_file(db, bad, name_of(&one.path), &reason).await?;
            }
        }
    }

    let scan_reports = checked
        .into_iter()
        .map(|one| FileScanReport {
            os_scan: (one.decision == ScanDecision::Pass)
                .then(|| os_scan.clone())
                .flatten(),
            index: one.index,
            path: one.path,
            type_check: one.decision,
            type_reason: one.reason,
            inner: one.inner,
            inside: one.inside,
        })
        .collect();

    let report = SafetyReport {
        policy_version: POLICY_VERSION,
        infohash: target.infohash.to_string(),
        mode,
        level: safety.level,
        blocked: failed.is_some(),
        files: Vec::new(),
        warnings: Vec::new(),
        held_before: None,
        scan: Some(scan_reports),
    };
    let failed = failed.map(|(reason, file)| match file {
        Some(file) => format!("{reason}: {file}"),
        None => reason,
    });
    Ok((failed, report))
}

impl Checked {
    fn new(index: u32, path: String) -> Self {
        Self {
            index,
            path,
            decision: ScanDecision::Pass,
            reason: None,
            inner: None,
            inside: None,
            bad: None,
        }
    }

    fn fail(&mut self, reason: &str) {
        self.decision = ScanDecision::Fail;
        self.reason = Some(reason.into());
    }

    fn look(&mut self, place: Option<&Path>, level: SafetyLevel, known: &[known::BadFile]) {
        let Some(place) = place else {
            return self.fail("path_escape");
        };
        (self.decision, self.reason) = check_file_type(place);
        if self.decision != ScanDecision::Pass {
            return;
        }
        if let Some(bad) = known::same_as(place, known) {
            let reason = bad.reason.clone();
            self.bad = Some(((bad.sha256.clone(), bad.size_bytes), reason));
            return self.fail("known_bad");
        }
        let look = match scan::archive_kind(place) {
            None => return,
            Some(MediaKind::Zip) => inside::look(place),
            Some(_) => inside::Look::Unread,
        };
        self.inside = Some(match look {
            inside::Look::Unread => Inside::Unread,
            _ => Inside::Looked,
        });
        match look {
            // Off lets everything pass but what would run.
            inside::Look::Held { reason, .. }
                if level == SafetyLevel::Off && reason != "archive_program" => {}
            inside::Look::Held { reason, name } => {
                self.fail(reason);
                self.inner = name;
            }
            inside::Look::Unread if level == SafetyLevel::Strict => self.fail("archive_unread"),
            inside::Look::Unread | inside::Look::Fine => {}
        }
    }

    /// Takes the hash of a file that failed for good. The same file in another download is then known.
    fn keep(&mut self, place: &Path) {
        let Some(reason) = &self.reason else {
            return;
        };
        if known::is_for_good(reason) {
            self.bad = fingerprint(place).ok().map(|bad| (bad, reason.clone()));
        }
    }

    /// The file, or the one in it that is meant.
    fn place(&self) -> String {
        match &self.inner {
            Some(inner) => format!("{}/{inner}", self.path),
            None => self.path.clone(),
        }
    }
}

async fn hashed(place: PathBuf) -> Option<(String, i64)> {
    let hash = tokio::task::spawn_blocking(move || fingerprint(&place));
    hash.await.ok()?.ok()
}

fn name_of(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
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

    fn judged(mode: Mode, level: SafetyLevel, path: &str) -> FileReport {
        let report = evaluate(
            &meta("Show", vec![(path, 200)]),
            mode,
            level,
            TrustFlags::default(),
        );
        report.files[0].clone()
    }

    #[test]
    fn names_that_trick_the_eye_are_kept_out() {
        for path in [
            "Berserk \u{202E}gpj.cbz",
            "Berserk\u{200B}.cbz",
            "\u{2066}a\u{2069}/b.cbz",
            "a\u{0007}.cbz",
        ] {
            let file = judged(Mode::Manga, SafetyLevel::Balanced, path);
            assert_eq!(file.reason.as_deref(), Some("hidden_signs"), "{path:?}");
            assert!(!file.selected && !file.library_ready);
            let strict = evaluate(
                &meta("Berserk", vec![(path, 200)]),
                Mode::Manga,
                SafetyLevel::Strict,
                TrustFlags::default(),
            );
            assert!(strict.blocked);
            assert!(!judged(Mode::Manga, SafetyLevel::Off, path).selected);
        }
        for path in [
            "\u{0628}\u{0631}\u{0632}\u{0631}\u{0643} 1.cbz",
            "\u{05D1}\u{05E8}\u{05E1}\u{05E8}\u{05E7} \u{200F}1.cbz",
            "\u{0645}\u{06CC}\u{200C}\u{062E}\u{0648}\u{0627}\u{0647}\u{0645}.cbz",
            "\u{1F469}\u{200D}\u{1F3A8} 1.cbz",
            "\u{30D9}\u{30EB}\u{30BB}\u{30EB}\u{30AF} 1.cbz",
        ] {
            let file = judged(Mode::Manga, SafetyLevel::Strict, path);
            assert_eq!(file.decision, PreDecision::Allow, "{path:?}");
        }
    }

    #[test]
    fn more_endings_are_called_a_program() {
        for path in [
            "a.hta",
            "a.CPL",
            "a.msix",
            "a.appimage",
            "a.iso",
            "a.vhd",
            "a.exe.",
            "a.scr. ",
        ] {
            let file = judged(Mode::Anime, SafetyLevel::Balanced, path);
            assert_eq!(
                file.reason.as_deref(),
                Some("dangerous_extension"),
                "{path}"
            );
        }
        let link = judged(Mode::Anime, SafetyLevel::Balanced, "site.url");
        assert_eq!(link.reason.as_deref(), Some("type_mismatch"));
    }

    #[test]
    #[cfg(windows)]
    fn a_name_windows_cannot_keep_stays_out_and_blocks_nothing() {
        for level in [SafetyLevel::Balanced, SafetyLevel::Strict] {
            let files = vec![("Re:Made-up - 01.mkv", 200), ("Made-up - 02.mkv", 200)];
            let r = evaluate(
                &meta("Show", files),
                Mode::Anime,
                level,
                TrustFlags::default(),
            );
            assert!(!r.blocked);
            assert_eq!(r.files[0].reason.as_deref(), Some("windows_name"));
            assert!(!r.files[0].selected && r.files[1].selected);
        }
    }

    #[test]
    fn what_begins_like_a_program_fails_whatever_its_name_says() {
        let dir = tempfile::tempdir().unwrap();
        let starts: [&[u8]; 6] = [
            b"MZ\x90\x00",
            b"\x7FELF\x02\x01\x01",
            b"#!/bin/sh\n",
            &[0xCF, 0xFA, 0xED, 0xFE, 7, 0, 0, 1],
            &[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1],
            &[0x4C, 0, 0, 0, 1, 0x14, 2, 0, 0, 0],
        ];
        for name in ["a.mkv", "a.srt", "a.jpg", "a.avi", "a.cb7", "a.epub"] {
            for start in starts {
                let path = dir.path().join(name);
                std::fs::write(&path, start).unwrap();
                let (decision, reason) = check_file_type(&path);
                assert_eq!(decision, ScanDecision::Fail, "{name} {start:?}");
                assert_eq!(reason.as_deref(), Some("program"), "{name} {start:?}");
            }
        }
    }

    #[test]
    fn first_bytes_are_compared_with_the_ending() {
        let dir = tempfile::tempdir().unwrap();
        let avi: &[u8] = b"RIFF\x10\0\0\0AVI LIST";
        let seven: &[u8] = &[0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C, 0, 4];
        let (zip, rar): (&[u8], &[u8]) = (b"PK\x03\x04....", b"Rar!\x1A\x07\x01\0");
        for (name, start, passes) in [
            ("a.avi", avi, true),
            ("a.avi", b"RIFF\x10\0\0\0WAVEfmt ", false),
            ("a.avi", b"hello, hello, hello", false),
            ("a.cb7", seven, true),
            ("a.cbr", zip, true),
            ("a.cbz", rar, true),
            ("a.cbr", b"%PDF-1.7", false),
            ("a.zip", rar, false),
            ("a.epub", rar, false),
            ("a.jpg", b"\x89PNG\r\n\x1a\n", true),
            ("a.jpg", b"no picture at all", true),
        ] {
            let path = dir.path().join(name);
            std::fs::write(&path, start).unwrap();
            let passed = check_file_type(&path).0 == ScanDecision::Pass;
            assert_eq!(passed, passes, "{name} {start:?}");
        }
    }

    struct Rig {
        db: Db,
        dir: tempfile::TempDir,
    }

    impl Rig {
        async fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let db = crate::db::open(&dir.path().join("enten.db")).await.unwrap();
            Self { db, dir }
        }

        /// The check of one finished download with one file in it.
        async fn scan(
            &self,
            hash: char,
            name: &str,
            body: &[u8],
            safety: &Safety,
        ) -> (Option<String>, SafetyReport) {
            let root = self.dir.path().join(hash.to_string());
            std::fs::create_dir_all(&root).unwrap();
            std::fs::write(root.join(name), body).unwrap();
            let meta = meta("A download", vec![(name, body.len() as i64)]);
            let infohash = hash.to_string().repeat(40);
            let target = ScanTarget {
                infohash: &infohash,
                name: &meta.name,
                torrent_id: None,
                files: &meta.files,
                is_fetched: true,
            };
            scan_files(&self.db, &target, &root, Mode::Manga, safety)
                .await
                .unwrap()
        }

        async fn known(&self) -> Vec<(String, String, bool)> {
            let known = list_known(&self.db).await.unwrap();
            let mut known: Vec<_> = known
                .into_iter()
                .map(|one| (one.name, one.reason, one.size_bytes.is_some()))
                .collect();
            known.sort();
            known
        }
    }

    /// No antivirus: the real one would look at every file of the tests.
    fn checks(level: SafetyLevel) -> Safety {
        Safety {
            level,
            scan_enabled: false,
            blocklist_urls: Vec::new(),
            mark_of_the_web: true,
            hash_list: true,
        }
    }

    fn comic(files: &[(&str, &[u8])]) -> Vec<u8> {
        use std::io::Write;
        let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        for (name, body) in files {
            zip.start_file(*name, zip::write::SimpleFileOptions::default())
                .unwrap();
            zip.write_all(body).unwrap();
        }
        zip.finish().unwrap().into_inner()
    }

    fn some(name: &str, reason: &str, is_file: bool) -> (String, String, bool) {
        (name.into(), reason.into(), is_file)
    }

    #[tokio::test]
    async fn the_same_bad_file_is_held_in_another_download_too() {
        let rig = Rig::new().await;
        let safety = checks(SafetyLevel::Balanced);
        let bad = comic(&[("001.png", b"page"), ("read/setup.exe", b"MZ")]);
        let (failed, report) = rig.scan('a', "Vol 1.cbz", &bad, &safety).await;
        assert_eq!(failed.unwrap(), "archive_program: Vol 1.cbz/read/setup.exe");
        assert!(report.blocked);
        let both = [
            some("A download", "archive_program", false),
            some("Vol 1.cbz", "archive_program", true),
        ];
        assert_eq!(rig.known().await, both);

        let (failed, _) = rig.scan('b', "Volume 1.cbz", &bad, &safety).await;
        assert_eq!(failed.unwrap(), "known_bad: Volume 1.cbz");
        // One of the same size is another file.
        let mut other = comic(&[("001.png", b"page"), ("read/setup.txt", b"MA")]);
        assert_eq!(other.len(), bad.len());
        assert_eq!(rig.scan('c', "Vol 2.cbz", &other, &safety).await.0, None);
        assert_eq!(rig.known().await.len(), 3);

        // Off: nothing is compared, and nothing new is added.
        let off = Safety {
            hash_list: false,
            ..checks(SafetyLevel::Balanced)
        };
        other = comic(&[("a.exe", b"MZ, another one")]);
        let (failed, _) = rig.scan('d', "Vol 3.cbz", &other, &off).await;
        assert_eq!(failed.unwrap(), "archive_program: Vol 3.cbz/a.exe");
        let (failed, _) = rig.scan('e', "Vol 1.cbz", &bad, &off).await;
        assert_eq!(failed.unwrap(), "archive_program: Vol 1.cbz/read/setup.exe");
        assert_eq!(rig.known().await.len(), 3);

        let ids: Vec<i64> = list_known(&rig.db)
            .await
            .unwrap()
            .iter()
            .map(|one| one.id)
            .collect();
        forget_known(&rig.db, &ids).await.unwrap();
        assert!(rig.known().await.is_empty());
    }

    #[tokio::test]
    async fn what_may_be_fine_the_next_time_is_not_remembered() {
        let rig = Rig::new().await;
        let safety = checks(SafetyLevel::Balanced);
        let nested = comic(&[("Vol 2.cbz", &comic(&[("001.png", b"page")]))]);
        let (failed, _) = rig.scan('a', "a.cbz", &nested, &safety).await;
        assert_eq!(failed.unwrap(), "archive_nested: a.cbz/Vol 2.cbz");
        let (failed, _) = rig.scan('b', "b.cbz", b"no archive", &safety).await;
        assert_eq!(failed.unwrap(), "type_mismatch: b.cbz");
        assert!(rig.known().await.is_empty());
    }

    #[tokio::test]
    async fn what_nobody_can_look_into_passes_in_balanced_and_not_in_strict() {
        let rig = Rig::new().await;
        let rar = b"Rar!\x1A\x07\x01\0 and the rest";
        let (failed, report) = rig
            .scan('a', "a.cbr", rar, &checks(SafetyLevel::Balanced))
            .await;
        assert_eq!(failed, None);
        assert_eq!(report.scan.unwrap()[0].inside, Some(Inside::Unread));
        let events = list_events(&rig.db, None, 10).await.unwrap();
        assert!(
            events
                .iter()
                .any(|event| event.reason.as_deref() == Some("archive_unread")
                    && event.decision == "scan_unavailable")
        );
        let (failed, _) = rig
            .scan('b', "a.cbr", rar, &checks(SafetyLevel::Strict))
            .await;
        assert_eq!(failed.unwrap(), "archive_unread: a.cbr");

        // Named after another kind of archive, and looked into all the same.
        let fine = comic(&[("001.png", b"page")]);
        let (failed, report) = rig
            .scan('c', "b.cbr", &fine, &checks(SafetyLevel::Strict))
            .await;
        assert_eq!(failed, None);
        assert_eq!(report.scan.unwrap()[0].inside, Some(Inside::Looked));
        let bad = comic(&[("001.png", b"MZ")]);
        let (failed, _) = rig
            .scan('d', "b.cbr", &bad, &checks(SafetyLevel::Off))
            .await;
        assert_eq!(failed.unwrap(), "archive_program: b.cbr/001.png");
        // Off lets what is only suspicious in.
        let nested = comic(&[("a.zip", b"anything")]);
        let (failed, _) = rig
            .scan('e', "c.cbz", &nested, &checks(SafetyLevel::Off))
            .await;
        assert_eq!(failed, None);
    }

    #[tokio::test]
    async fn a_download_that_was_held_is_told_apart() {
        let rig = Rig::new().await;
        let meta = meta("Berserk", vec![("Vol 1.cbz", 200)]);
        remember_torrent(
            &rig.db,
            &meta.infohash.to_ascii_uppercase(),
            "Berserk",
            "archive_program",
        )
        .await
        .unwrap();
        let judge = async |safety: &Safety, by_itself: bool| {
            let mut report = evaluate(&meta, Mode::Manga, safety.level, TrustFlags::default());
            recall(&rig.db, safety, &mut report, by_itself)
                .await
                .unwrap();
            (
                report.blocked,
                report.held_before.map(|before| before.reason),
            )
        };
        let why = Some("archive_program".to_string());
        let balanced = checks(SafetyLevel::Balanced);
        assert_eq!(judge(&balanced, false).await, (false, why.clone()));
        assert_eq!(judge(&balanced, true).await, (true, why.clone()));
        assert_eq!(
            judge(&checks(SafetyLevel::Strict), false).await,
            (true, why)
        );
        let off = Safety {
            hash_list: false,
            ..balanced
        };
        assert_eq!(judge(&off, true).await, (false, None));
    }

    #[tokio::test]
    #[cfg(windows)]
    async fn a_finished_download_gets_the_mark_unless_it_is_switched_off() {
        let rig = Rig::new().await;
        let fine = comic(&[("001.png", b"page")]);
        let has = |hash: &str| {
            let path = rig.dir.path().join(hash).join("a.cbz:Zone.Identifier");
            std::fs::read_to_string(path).is_ok()
        };
        rig.scan('a', "a.cbz", &fine, &checks(SafetyLevel::Balanced))
            .await;
        assert!(has("a"));
        let off = Safety {
            mark_of_the_web: false,
            ..checks(SafetyLevel::Balanced)
        };
        rig.scan('b', "a.cbz", &fine, &off).await;
        assert!(!has("b"));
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
        assert_eq!(magic_kind(b"MZ\x90\x00"), Some(MediaKind::Program));
        assert_eq!(magic_kind(b"hello world"), None);
    }

    #[test]
    fn mz_named_mkv_fails_type_check() {
        let dir = tempfile::tempdir().unwrap();
        let fake_mkv = dir.path().join("episode.mkv");
        std::fs::write(&fake_mkv, b"MZ\x90\x00\x03\x00\x00\x00").unwrap();
        let (decision, reason) = check_file_type(&fake_mkv);
        assert_eq!(decision, ScanDecision::Fail);
        assert_eq!(reason.as_deref(), Some("program"));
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
