//! ClamAV on Linux and macOS (F121). Enten ships none: it asks the one that is installed.

use std::path::{Path, PathBuf};
use std::time::Duration;

use tokio::process::Command;

use super::scan::{ScanDecision, ScanResult};

/// `clamscan` reads its whole list first, and then a season on one core.
const PATIENCE: Duration = Duration::from_secs(900);
/// Where they are when `PATH` is the short one of an app that was opened from the desktop.
const FOLDERS: &[&str] = &[
    "/usr/bin",
    "/usr/local/bin",
    "/opt/homebrew/bin",
    "/opt/local/bin",
];

/// The daemon answers at once, so it is asked first. It may be installed and not running.
const TOOLS: &[&str] = &["clamdscan", "clamscan"];

/// The ones on this computer, in the order they are asked.
pub(super) fn installed() -> Vec<PathBuf> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    let folders: Vec<PathBuf> = std::env::split_paths(&path)
        .chain(FOLDERS.iter().map(PathBuf::from))
        .collect();
    let find = |tool: &&str| {
        let mut places = folders.iter().map(|folder| folder.join(tool));
        places.find(|place| place.is_file())
    };
    TOOLS.iter().filter_map(find).collect()
}

/// `None` when none is installed. The first one that gives an answer counts.
pub(super) async fn scan(path: &Path, tools: &[PathBuf]) -> Option<ScanResult> {
    let mut last = None;
    for tool in tools {
        let result = ask(path, tool).await;
        if result.decision != ScanDecision::ScanUnavailable {
            return Some(result);
        }
        last = Some(result);
    }
    last
}

async fn ask(path: &Path, tool: &Path) -> ScanResult {
    let is_daemon = tool.file_stem().is_some_and(|name| name == "clamdscan");
    let mut command = Command::new(tool);
    command
        .kill_on_drop(true)
        .args(["--no-summary", "--infected"]);
    if is_daemon {
        // The daemon is another user, who may not read the folder.
        command.args(["--fdpass", "--multiscan"]);
    } else {
        // It passes over anything larger than 100 MB, and says nothing. 2 GB is the most it takes.
        command.args([
            "--recursive",
            "--max-filesize=2000M",
            "--max-scansize=2000M",
        ]);
    }
    command.arg(path);
    let output = match tokio::time::timeout(PATIENCE, command.output()).await {
        Ok(Ok(output)) => output,
        Ok(Err(_)) => return clam(ScanDecision::ScanUnavailable, Some("clamav_exec_failed")),
        Err(_) => return clam(ScanDecision::ScanUnavailable, Some("clamav_timeout")),
    };
    // 0: nothing found. 1: something found. 2: it could not look.
    match output.status.code() {
        Some(0) => clam(ScanDecision::Pass, None),
        Some(1) => clam(ScanDecision::Fail, Some("antivirus_threat")),
        _ => clam(ScanDecision::ScanUnavailable, Some("clamav_unavailable")),
    }
}

fn clam(decision: ScanDecision, reason: Option<&str>) -> ScanResult {
    ScanResult {
        decision,
        scanner: "clamav".into(),
        reason: reason.map(Into::into),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A stand-in: it ends with this number, and writes down what it was asked.
    fn stand_in(dir: &Path, name: &str, code: i32) -> PathBuf {
        let (file, body) = if cfg!(windows) {
            let body = format!("@echo off\r\necho %* > \"%~dp0{name}.txt\"\r\nexit /b {code}\r\n");
            (format!("{name}.cmd"), body)
        } else {
            let body =
                format!("#!/bin/sh\necho \"$@\" > \"$(dirname \"$0\")/{name}.txt\"\nexit {code}\n");
            (name.to_string(), body)
        };
        let path = dir.join(file);
        std::fs::write(&path, body).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        path
    }

    #[tokio::test]
    async fn the_daemon_is_asked_first_and_the_other_one_when_it_does_not_run() {
        for (daemon, other, decision, asked) in [
            (0, 1, ScanDecision::Pass, false),
            (1, 0, ScanDecision::Fail, false),
            (2, 0, ScanDecision::Pass, true),
            (2, 1, ScanDecision::Fail, true),
            (2, 2, ScanDecision::ScanUnavailable, true),
        ] {
            let dir = tempfile::tempdir().unwrap();
            let tools = [
                stand_in(dir.path(), "clamdscan", daemon),
                stand_in(dir.path(), "clamscan", other),
            ];
            let thing = dir.path().join("a download");
            let result = scan(&thing, &tools).await.unwrap();
            assert_eq!(
                (result.decision, result.scanner.as_str()),
                (decision, "clamav")
            );
            assert_eq!(dir.path().join("clamscan.txt").exists(), asked);
            let said = std::fs::read_to_string(dir.path().join("clamdscan.txt")).unwrap();
            assert!(
                said.contains("--fdpass") && said.contains("a download"),
                "{said}"
            );
        }
    }

    #[tokio::test]
    async fn without_one_nobody_says_that_it_passed() {
        let dir = tempfile::tempdir().unwrap();
        assert!(scan(dir.path(), &[]).await.is_none());
        let gone = [dir.path().join("clamscan")];
        let result = scan(dir.path(), &gone).await.unwrap();
        assert_eq!(result.decision, ScanDecision::ScanUnavailable);
    }
}
