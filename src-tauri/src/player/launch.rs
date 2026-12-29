//! Starts a player on a file, with the door Enten follows it through.

use std::net::{Ipv4Addr, TcpListener};
use std::path::Path;
use std::process::Stdio;

use tokio::process::{Child, Command};
use uuid::Uuid;

use super::PlayerKind;
use super::control::{self, Control};
use crate::error::IpcError;

pub(super) struct Launch<'a> {
    pub kind: PlayerKind,
    pub program: &'a Path,
    pub file: &'a Path,
    pub title: &'a str,
    pub start_s: f64,
    /// `player.external.args`, for a player Enten does not know.
    pub template: &'a str,
    /// `player.external.options` of this one.
    pub options: &'a str,
    /// What Enten keeps for players, in its own folder.
    pub dir: &'a Path,
}

fn failed(e: impl std::fmt::Display) -> IpcError {
    IpcError::new("player_failed", format!("the player did not start: {e}"))
}

pub(super) fn start(launch: &Launch<'_>) -> Result<(Child, Control), IpcError> {
    let control = match launch.kind {
        PlayerKind::Vlc => Control::vlc(free_port()?, secret(), launch.dir).map_err(failed)?,
        PlayerKind::Mpv | PlayerKind::Iina => Control::mpv(control::mpv_address(&secret())),
        PlayerKind::MpcHc => Control::mpc().map_err(failed)?,
        // PotPlayer is asked once it runs. Enten itself is no program, and never comes here.
        PlayerKind::Potplayer | PlayerKind::Custom | PlayerKind::Enten => Control::None,
    };
    let mut command = Command::new(launch.program);
    command
        .args(args(launch, &control))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    if let Control::Vlc(vlc) = &control {
        command.current_dir(&vlc.page);
    }
    // It goes on playing when Enten closes.
    let child = command.kill_on_drop(false).spawn().map_err(failed)?;
    Ok(match launch.kind {
        PlayerKind::Potplayer => {
            let control = Control::pot(child.id());
            (child, control)
        }
        _ => (child, control),
    })
}

fn free_port() -> Result<u16, IpcError> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(failed)?;
    Ok(listener.local_addr().map_err(failed)?.port())
}

/// New for every launch, from the system's random numbers.
fn secret() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

fn args(launch: &Launch<'_>, control: &Control) -> Vec<String> {
    let file = launch.file.to_string_lossy().into_owned();
    let start = launch.start_s;
    let begins = start > 0.0;
    // Theirs come first where the last one counts, so nothing in them cuts Enten off.
    let options = || {
        let words = words(launch.options).into_iter();
        words.filter(|word| word != "--")
    };
    let mut args: Vec<String> = Vec::new();
    match (launch.kind, control) {
        // Nothing here changes what the user set in VLC: `--no-qt-recentplay`, for one, empties its list of recent files.
        (_, Control::Vlc(vlc)) => {
            args.extend(options());
            args.extend([
                "--no-one-instance".into(),
                "--extraintf=http".into(),
                "--http-host=127.0.0.1".into(),
                format!("--http-port={}", vlc.port),
                format!("--http-password={}", vlc.password),
                // Relative to where it starts: VLC cannot open its page in a folder with an accent in its path.
                "--http-src=.".into(),
            ]);
            if begins {
                args.push(format!("--start-time={start:.3}"));
            }
            args.push(file);
        }
        (PlayerKind::Iina, Control::Mpv(address)) => {
            args.extend(options());
            args.extend([
                "--keep-running".into(),
                format!("--mpv-input-ipc-server={address}"),
            ]);
            if begins {
                args.push(format!("--mpv-start={start:.3}"));
            }
            args.push(file);
        }
        (_, Control::Mpv(address)) => {
            args.extend(options());
            args.push(format!("--input-ipc-server={address}"));
            if begins {
                args.push(format!("--start={start:.3}"));
            }
            args.extend([
                format!("--force-media-title={}", launch.title),
                "--".into(),
                file,
            ]);
        }
        // Not their web page (`/webport`): it answers the whole network, and shows the folders of the disk.
        #[cfg(windows)]
        (_, Control::Mpc(host)) => {
            args.push(file);
            args.extend(options());
            args.extend(["/new".into(), "/slave".into(), host.number().to_string()]);
            if begins {
                args.extend(["/start".into(), format!("{:.0}", start * 1000.0)]);
            }
        }
        (PlayerKind::Potplayer, Control::None) => {
            args.push(file);
            args.extend(options());
            args.push("/new".into());
            if begins {
                args.push(format!("/seek={}", clock(start)));
            }
        }
        // Enten itself is started another way (`watch`).
        (_, Control::Enten(_)) => {}
        #[cfg(windows)]
        (_, Control::Pot(_)) => {}
        (_, Control::None) => args = fill(launch.template, &file, start, launch.title),
    }
    args
}

/// `01:02:03`.
fn clock(seconds: f64) -> String {
    let whole = seconds.max(0.0) as u64;
    format!(
        "{:02}:{:02}:{:02}",
        whole / 3600,
        whole / 60 % 60,
        whole % 60
    )
}

/// Splits what the user wrote as a command line does: at spaces, but not between quotes.
fn words(text: &str) -> Vec<String> {
    let mut parts: Vec<String> = Vec::new();
    let (mut part, mut quoted, mut begun) = (String::new(), false, false);
    for letter in text.chars() {
        match letter {
            '"' => {
                quoted = !quoted;
                begun = true;
            }
            _ if letter.is_whitespace() && !quoted => {
                if begun {
                    parts.push(std::mem::take(&mut part));
                    begun = false;
                }
            }
            _ => {
                part.push(letter);
                begun = true;
            }
        }
    }
    if begun {
        parts.push(part);
    }
    parts
}

/// The user's own arguments. They are split first and filled in after, so a name with spaces or quotes stays one argument.
fn fill(template: &str, file: &str, start_s: f64, title: &str) -> Vec<String> {
    let mut parts = words(template);
    if !parts.iter().any(|part| part.contains("{file}")) {
        parts.push("{file}".into());
    }
    parts
        .iter()
        .map(|part| {
            // One pass: a title that says `{file}` stays what it is.
            let mut filled = String::new();
            let mut rest = part.as_str();
            while let Some(at) = rest.find('{') {
                filled.push_str(&rest[..at]);
                rest = &rest[at..];
                let known = [("{file}", file), ("{title}", title)]
                    .into_iter()
                    .find(|(name, _)| rest.starts_with(name));
                if let Some((name, value)) = known {
                    filled.push_str(value);
                    rest = &rest[name.len()..];
                } else if let Some(after) = rest.strip_prefix("{start}") {
                    filled.push_str(&format!("{start_s:.0}"));
                    rest = after;
                } else {
                    filled.push('{');
                    rest = &rest[1..];
                }
            }
            filled.push_str(rest);
            filled
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn launch(kind: PlayerKind, start_s: f64) -> Launch<'static> {
        Launch {
            kind,
            program: Path::new("player"),
            file: Path::new("/anime/Show & Co - 01.mkv"),
            title: "Show & Co - 1",
            start_s,
            template: "",
            options: "",
            dir: Path::new("/data/player"),
        }
    }

    #[test]
    fn a_template_keeps_each_value_in_one_argument() {
        let filled = |template: &str| fill(template, r#"D:\A "b" c.mkv"#, 61.6, "It's {file}");
        assert_eq!(filled("{file}"), [r#"D:\A "b" c.mkv"#]);
        assert_eq!(
            filled(r#"-fs --at={start}  "--name=My {title}" "" {x} {file}"#),
            [
                "-fs",
                "--at=62",
                "--name=My It's {file}",
                "",
                "{x}",
                r#"D:\A "b" c.mkv"#
            ]
        );
        // Without a place for it, the file comes last.
        assert_eq!(filled("--loop"), ["--loop", r#"D:\A "b" c.mkv"#]);
        assert_eq!(filled("  "), [r#"D:\A "b" c.mkv"#]);
    }

    #[test]
    fn mpv_takes_the_file_as_a_file() {
        let control = Control::mpv("pipe".into());
        let list = args(&launch(PlayerKind::Mpv, 0.0), &control);
        assert_eq!(list[list.len() - 2..], ["--", "/anime/Show & Co - 01.mkv"]);
        assert!(!list.iter().any(|arg| arg.starts_with("--start")));
        let list = args(&launch(PlayerKind::Mpv, 12.5), &control);
        assert!(list.contains(&"--start=12.500".to_string()));
        let list = args(&launch(PlayerKind::Iina, 12.5), &control);
        assert_eq!(
            list[1..3],
            ["--mpv-input-ipc-server=pipe", "--mpv-start=12.500"]
        );
    }

    #[test]
    fn the_user_s_options_never_cut_enten_off() {
        let with = |kind, options| Launch {
            options,
            ..launch(kind, 0.0)
        };
        let mpv = args(
            &with(
                PlayerKind::Mpv,
                r#"--fullscreen -- --input-ipc-server=x "--sub-font=My Font""#,
            ),
            &Control::mpv("pipe".into()),
        );
        assert_eq!(
            mpv[..4],
            [
                "--fullscreen",
                "--input-ipc-server=x",
                "--sub-font=My Font",
                "--input-ipc-server=pipe"
            ]
        );
        assert_eq!(mpv[mpv.len() - 2], "--");
        let pot = args(&with(PlayerKind::Potplayer, "/x"), &Control::None);
        assert_eq!(pot[1..], ["/x", "/new"]);
    }

    #[test]
    fn the_others_get_their_own_words_for_the_start() {
        let list = args(&launch(PlayerKind::Potplayer, 3723.9), &Control::None);
        assert_eq!(list[1..], ["/new", "/seek=01:02:03"]);
    }

    #[cfg(windows)]
    #[test]
    fn mpc_is_not_asked_for_its_web_page() {
        let control = Control::mpc().unwrap();
        let list = args(&launch(PlayerKind::MpcHc, 12.5), &control);
        assert_eq!(list[1..3], ["/new", "/slave"]);
        assert!(list[3].parse::<i32>().is_ok_and(|window| window != 0));
        assert_eq!(list[4..], ["/start", "12500"]);
    }

    #[test]
    fn a_secret_is_long_and_new_each_time() {
        assert_eq!(secret().len(), 64);
        assert_ne!(secret(), secret());
    }
}
