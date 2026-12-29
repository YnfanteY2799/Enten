//! `player_detect`: the players this computer has. It only looks at paths; nothing is started.

use std::path::{Path, PathBuf};

use serde::Serialize;

use super::PlayerKind;

/// `PlayerFound` in `ipc.md`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PlayerFound {
    pub kind: PlayerKind,
    pub name: String,
    pub path: String,
    /// Enten can read its position.
    pub follows: bool,
}

/// In the order they are offered: the ones that tell where they are come first.
/// Enten's own player is not among them: it is no program (`watch::available`).
pub fn detect() -> Vec<PlayerFound> {
    first_of_each(places(), |path| path.is_file())
}

fn first_of_each(
    places: Vec<(PlayerKind, &'static str, PathBuf)>,
    is_there: impl Fn(&Path) -> bool,
) -> Vec<PlayerFound> {
    let mut found: Vec<PlayerFound> = Vec::new();
    for (kind, name, path) in places {
        if found.iter().any(|one| one.kind == kind) || !is_there(&path) {
            continue;
        }
        found.push(PlayerFound {
            kind,
            name: name.to_owned(),
            path: path.to_string_lossy().into_owned(),
            follows: kind.follows(),
        });
    }
    found
}

/// A program on `PATH`.
#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
fn on_path(file: &str) -> Vec<PathBuf> {
    std::env::var_os("PATH")
        .map(|path| {
            std::env::split_paths(&path)
                .filter(|dir| dir.is_absolute())
                .map(|dir| dir.join(file))
                .collect()
        })
        .unwrap_or_default()
}

#[cfg(target_os = "windows")]
fn places() -> Vec<(PlayerKind, &'static str, PathBuf)> {
    let base = |name: &str| std::env::var_os(name).map(PathBuf::from);
    let programs: Vec<PathBuf> = ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)"]
        .into_iter()
        .filter_map(base)
        .chain(base("LOCALAPPDATA").map(|dir| dir.join("Programs")))
        .collect();
    let mut places = Vec::new();
    let mut add = |kind: PlayerKind, name: &'static str, files: &[&str]| {
        for dir in &programs {
            places.extend(files.iter().map(|file| (kind, name, dir.join(file))));
        }
    };
    add(PlayerKind::Vlc, "VLC", &[r"VideoLAN\VLC\vlc.exe"]);
    add(
        PlayerKind::Mpv,
        "mpv",
        &[r"mpv\mpv.exe", r"MPV Player\mpv.exe"],
    );
    add(
        PlayerKind::MpcHc,
        "MPC-HC",
        &[
            r"MPC-HC\mpc-hc64.exe",
            r"MPC-HC\mpc-hc.exe",
            r"K-Lite Codec Pack\MPC-HC64\mpc-hc64.exe",
            r"K-Lite Codec Pack\MPC-HC\mpc-hc.exe",
        ],
    );
    add(
        PlayerKind::MpcHc,
        "MPC-BE",
        &[r"MPC-BE x64\mpc-be64.exe", r"MPC-BE\mpc-be64.exe"],
    );
    add(
        PlayerKind::Potplayer,
        "PotPlayer",
        &[
            r"DAUM\PotPlayer\PotPlayerMini64.exe",
            r"DAUM\PotPlayer\PotPlayerMini.exe",
            r"PotPlayer\PotPlayerMini64.exe",
        ],
    );
    let scoop = base("USERPROFILE").map(|home| home.join(r"scoop\apps\mpv\current\mpv.exe"));
    let mpv = scoop.into_iter().chain(on_path("mpv.exe"));
    places.extend(mpv.map(|path| (PlayerKind::Mpv, "mpv", path)));
    places.sort_by_key(|(kind, ..)| !kind.follows());
    places
}

#[cfg(target_os = "macos")]
fn places() -> Vec<(PlayerKind, &'static str, PathBuf)> {
    let mut apps = vec![PathBuf::from("/Applications")];
    if let Some(home) = std::env::var_os("HOME") {
        apps.push(PathBuf::from(home).join("Applications"));
    }
    let mut places = Vec::new();
    for dir in &apps {
        places.push((
            PlayerKind::Vlc,
            "VLC",
            dir.join("VLC.app/Contents/MacOS/VLC"),
        ));
        places.push((
            PlayerKind::Iina,
            "IINA",
            dir.join("IINA.app/Contents/MacOS/iina-cli"),
        ));
        places.push((
            PlayerKind::Mpv,
            "mpv",
            dir.join("mpv.app/Contents/MacOS/mpv"),
        ));
    }
    let brewed = ["/opt/homebrew/bin/mpv", "/usr/local/bin/mpv"]
        .into_iter()
        .map(PathBuf::from)
        .chain(on_path("mpv"));
    places.extend(brewed.map(|path| (PlayerKind::Mpv, "mpv", path)));
    places
}

#[cfg(target_os = "linux")]
fn places() -> Vec<(PlayerKind, &'static str, PathBuf)> {
    let of = |kind: PlayerKind, name: &'static str, file: &str| {
        on_path(file)
            .into_iter()
            .chain([PathBuf::from("/usr/bin").join(file)])
            .map(|path| (kind, name, path))
            .collect::<Vec<_>>()
    };
    let mut places = of(PlayerKind::Mpv, "mpv", "mpv");
    places.extend(of(PlayerKind::Vlc, "VLC", "vlc"));
    places
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
fn places() -> Vec<(PlayerKind, &'static str, PathBuf)> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_player_shows_once_and_only_when_it_is_there() {
        let place = |kind, path: &str| (kind, "name", PathBuf::from(path));
        let places = vec![
            place(PlayerKind::Vlc, "/a/vlc"),
            place(PlayerKind::Vlc, "/b/vlc"),
            place(PlayerKind::Vlc, "/c/vlc"),
            place(PlayerKind::Mpv, "/a/mpv"),
            place(PlayerKind::Potplayer, "/a/pot"),
        ];
        let found = first_of_each(places, |path| {
            !path.starts_with("/a") || path.ends_with("pot")
        });
        let found: Vec<_> = found
            .iter()
            .map(|one| (one.kind, one.path.as_str(), one.follows))
            .collect();
        assert_eq!(
            found,
            [
                (PlayerKind::Vlc, "/b/vlc", true),
                (PlayerKind::Potplayer, "/a/pot", false)
            ]
        );
    }
}
