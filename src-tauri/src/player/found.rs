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

/// The name of a player whose program the user showed Enten.
pub(super) fn name_of(kind: PlayerKind, path: &str) -> String {
    match kind {
        PlayerKind::Vlc => "VLC".into(),
        PlayerKind::Mpv => "mpv".into(),
        PlayerKind::Potplayer => "PotPlayer".into(),
        PlayerKind::Iina => "IINA".into(),
        // Two programs share one kind, and one's own has the name of its file.
        _ => {
            let name = Path::new(path).file_stem().unwrap_or_default();
            let name = name.to_string_lossy().into_owned();
            match name.to_ascii_lowercase().get(..6) {
                Some("mpc-hc") => "MPC-HC".into(),
                Some("mpc-be") => "MPC-BE".into(),
                _ => name,
            }
        }
    }
}

/// A program on `PATH`.
#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
pub(crate) fn on_path(file: &str) -> Vec<PathBuf> {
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
    places.extend(EXES.into_iter().flat_map(|(kind, name, file)| {
        registered(file)
            .into_iter()
            .map(move |path| (kind, name, path))
    }));
    // In one order, wherever they were found.
    places.sort_by_key(|(kind, ..)| EXES.iter().position(|(one, ..)| one == kind));
    places
}

/// What Windows is asked for, wherever it was installed.
#[cfg(target_os = "windows")]
const EXES: [(PlayerKind, &str, &str); 8] = [
    (PlayerKind::Vlc, "VLC", "vlc.exe"),
    (PlayerKind::Mpv, "mpv", "mpv.exe"),
    (PlayerKind::MpcHc, "MPC-HC", "mpc-hc64.exe"),
    (PlayerKind::MpcHc, "MPC-HC", "mpc-hc.exe"),
    (PlayerKind::MpcHc, "MPC-BE", "mpc-be64.exe"),
    (PlayerKind::MpcHc, "MPC-BE", "mpc-be.exe"),
    (PlayerKind::Potplayer, "PotPlayer", "PotPlayerMini64.exe"),
    (PlayerKind::Potplayer, "PotPlayer", "PotPlayerMini.exe"),
];

/// Where Windows says a program is: what an installer wrote down, and what is behind *Open with*.
#[cfg(target_os = "windows")]
pub(crate) fn registered(file: &str) -> Vec<PathBuf> {
    use windows_registry::{CURRENT_USER, LOCAL_MACHINE};
    let keys = [
        format!(r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{file}"),
        format!(r"SOFTWARE\Classes\Applications\{file}\shell\open\command"),
    ];
    [CURRENT_USER, LOCAL_MACHINE]
        .into_iter()
        .flat_map(|root| keys.iter().filter_map(move |key| root.open(key).ok()))
        .filter_map(|key| program_in(&key.get_string("").ok()?))
        // Only the program that was asked for.
        .filter(|path| {
            path.is_absolute()
                && path
                    .file_name()
                    .is_some_and(|name| name.eq_ignore_ascii_case(file))
        })
        .collect()
}

/// The program at the start of a command: `"C:\Player\p.exe" "%1"`.
#[cfg(target_os = "windows")]
fn program_in(command: &str) -> Option<PathBuf> {
    let command = command.trim();
    let path = match command.strip_prefix('"') {
        Some(rest) => rest.split('"').next()?,
        // Without quotes it goes until the end of its name.
        None => {
            let end = command.to_ascii_lowercase().find(".exe")? + ".exe".len();
            &command[..end]
        }
    };
    (!path.is_empty()).then(|| PathBuf::from(path))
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

    #[cfg(target_os = "windows")]
    #[test]
    fn a_command_begins_with_its_program() {
        let program = |command| program_in(command).map(|path| path.to_string_lossy().into_owned());
        let vlc = r"C:\Program Files\VLC\vlc.exe".to_owned();
        for command in [
            r#""C:\Program Files\VLC\vlc.exe" --started-from-file "%1""#,
            r"C:\Program Files\VLC\vlc.exe %1",
            r"C:\Program Files\VLC\vlc.exe",
        ] {
            assert_eq!(program(command), Some(vlc.clone()));
        }
        assert_eq!(program(""), None);
        assert_eq!(program("\"\""), None);
        assert_eq!(program("notepad"), None);
        assert!(registered("no such player.exe").is_empty());
    }

    #[test]
    fn each_player_shows_once_and_only_when_it_is_there() {
        let place = |kind, path: &str| (kind, "name", PathBuf::from(path));
        let places = vec![
            place(PlayerKind::Vlc, "/a/vlc"),
            place(PlayerKind::Vlc, "/b/vlc"),
            place(PlayerKind::Vlc, "/c/vlc"),
            place(PlayerKind::Mpv, "/a/mpv"),
            place(PlayerKind::Custom, "/a/pot"),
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
                (PlayerKind::Custom, "/a/pot", false)
            ]
        );
    }
}
