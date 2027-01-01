//! Which game runs now, for Gaming mode on *Auto* (F82).
//!
//! Windows keeps its own list of the games that ran on this computer (Game Bar does), so a program on it counts from the
//! moment it has a window, behind the others or minimized too, until it closes. Anything else counts only while it fills a
//! whole screen.
//!
//! Trap: a video in full screen fills the screen as well. Browsers and players never count (`NEVER`), and the user can say
//! the same of any other program (`bandwidth.notGames`).
//!
//! What runs stays here: it is not logged, saved or sent anywhere.

use std::time::{Duration, Instant};

pub const SUPPORTED: bool = cfg!(windows);

/// A program that is not on the list of Windows has to fill the screen for this long. A picture in full screen does not.
const FILLS_FOR: Duration = Duration::from_secs(10);
/// How long one that only filled the screen may be out of sight before it no longer counts.
const GONE_FOR: Duration = Duration::from_secs(60);

/// Fill the screen without being a game: browsers, players, slides, other computers, editors, and Windows itself.
const NEVER: &[&str] = &[
    "applicationframehost.exe",
    "brave.exe",
    "chrome.exe",
    "code.exe",
    "cursor.exe",
    "devenv.exe",
    "explorer.exe",
    "firefox.exe",
    "kodi.exe",
    "lockapp.exe",
    "logonui.exe",
    "mpc-be64.exe",
    "mpc-hc.exe",
    "mpc-hc64.exe",
    "mpv.exe",
    "mpvnet.exe",
    "msedge.exe",
    "mstsc.exe",
    "obs64.exe",
    "opera.exe",
    "photos.exe",
    "plex.exe",
    "potplayermini64.exe",
    "powerpnt.exe",
    "searchhost.exe",
    "shellexperiencehost.exe",
    "startmenuexperiencehost.exe",
    "stremio.exe",
    "vivaldi.exe",
    "vlc.exe",
    "windowsterminal.exe",
    "wmplayer.exe",
    "zen.exe",
];

/// Why the program in front may be a game.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Sign {
    /// Windows says so.
    Known,
    /// It fills a whole screen.
    Fills,
}

/// The program in front.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Front {
    pid: u32,
    /// The name of its file, such as `witcher3.exe`.
    name: String,
    sign: Sign,
}

struct Followed {
    front: Front,
    since: Instant,
    seen: Instant,
}

impl Followed {
    fn counts(&self) -> bool {
        self.front.sign == Sign::Known || self.seen.duration_since(self.since) >= FILLS_FOR
    }
}

/// The game that is followed from one look to the next.
#[derive(Default)]
struct Watch {
    game: Option<Followed>,
}

impl Watch {
    /// One look. `open` are the games of the list of Windows that have a window, asked only while none is followed.
    /// `lives` says whether that program still runs.
    fn step(
        &mut self,
        front: Option<Front>,
        open: impl FnOnce() -> Vec<Front>,
        lives: impl Fn(&Front) -> bool,
        not_games: &[String],
        now: Instant,
    ) -> Option<&str> {
        let front = front.filter(|front| may_be_game(&front.name, not_games));
        let in_front = front.as_ref().map(|front| front.pid);
        self.game = self.game.take().filter(|game| {
            may_be_game(&game.front.name, not_games)
                && lives(&game.front)
                && match game.front.sign {
                    Sign::Known => true,
                    Sign::Fills if game.counts() => now.duration_since(game.seen) < GONE_FOR,
                    Sign::Fills => in_front == Some(game.front.pid),
                }
        });
        let knows = |one: &Option<Front>| one.as_ref().is_some_and(|one| one.sign == Sign::Known);
        let followed = self
            .game
            .as_ref()
            .is_some_and(|game| game.front.sign == Sign::Known);
        let found = if followed || knows(&front) {
            front
        } else {
            open()
                .into_iter()
                .find(|game| may_be_game(&game.name, not_games) && lives(game))
                .or(front)
        };
        if let Some(front) = found {
            match &mut self.game {
                Some(game) if game.front.pid == front.pid => {
                    game.seen = now;
                    if front.sign == Sign::Known {
                        game.front.sign = Sign::Known;
                    }
                }
                // One that Windows knows stays until it closes, whatever fills the screen meanwhile.
                Some(game) if game.front.sign == Sign::Known => {}
                Some(game) if game.counts() && front.sign == Sign::Fills => {}
                _ => {
                    self.game = Some(Followed {
                        front,
                        since: now,
                        seen: now,
                    });
                }
            }
        }
        self.game
            .as_ref()
            .filter(|game| game.counts())
            .map(|game| game.front.name.as_str())
    }
}

fn may_be_game(name: &str, not_games: &[String]) -> bool {
    !NEVER.iter().any(|other| other.eq_ignore_ascii_case(name))
        && !not_games
            .iter()
            .any(|other| other.eq_ignore_ascii_case(name))
}

/// The file name of the game that runs now, if one does. `not_games` are the names the user took out.
#[cfg(windows)]
pub fn running(not_games: &[String]) -> Option<String> {
    static WATCH: parking_lot::Mutex<Watch> = parking_lot::Mutex::new(Watch { game: None });
    WATCH
        .lock()
        .step(
            windows_only::front(),
            windows_only::open,
            windows_only::lives,
            not_games,
            Instant::now(),
        )
        .map(str::to_owned)
}

#[cfg(not(windows))]
pub fn running(_not_games: &[String]) -> Option<String> {
    // ponytail: macOS and Linux have no such list. GameMode's D-Bus status would be the way on Linux.
    None
}

#[cfg(windows)]
mod windows_only {
    use std::path::Path;

    use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND, LPARAM, RECT, STILL_ACTIVE};
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow,
    };
    use windows::Win32::System::Threading::{
        GetCurrentProcessId, GetExitCodeProcess, OpenProcess, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
    };
    use windows::Win32::UI::Shell::{QUNS_RUNNING_D3D_FULL_SCREEN, SHQueryUserNotificationState};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GWL_STYLE, GetForegroundWindow, GetWindowLongPtrW, GetWindowRect,
        GetWindowThreadProcessId, IsWindowVisible, IsZoomed, WS_CAPTION,
    };
    use windows::core::{BOOL, PWSTR};
    use windows_registry::CURRENT_USER;

    use super::{Front, Sign};

    /// Where Game Bar keeps the games it saw, one key for each.
    const GAMES: &str = r"System\GameConfigStore\Children";

    struct Process(HANDLE);

    impl Process {
        fn open(pid: u32) -> Option<Self> {
            // SAFETY: no pointers. The handle is closed when this is dropped.
            unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }
                .ok()
                .map(Self)
        }

        fn path(&self) -> Option<String> {
            let mut text = [0u16; 1024];
            let mut length = text.len() as u32;
            // SAFETY: the handle is open, and `length` is the size of the buffer.
            unsafe {
                QueryFullProcessImageNameW(
                    self.0,
                    PROCESS_NAME_WIN32,
                    PWSTR(text.as_mut_ptr()),
                    &mut length,
                )
            }
            .ok()?;
            text.get(..length as usize).map(String::from_utf16_lossy)
        }
    }

    impl Drop for Process {
        fn drop(&mut self) {
            // SAFETY: opened by `open`, and closed once.
            let _ = unsafe { CloseHandle(self.0) };
        }
    }

    /// Its name too: Windows gives the number of a closed program to another one.
    pub fn lives(program: &Front) -> bool {
        let Some(process) = Process::open(program.pid) else {
            return false;
        };
        let mut code = 0;
        // SAFETY: the handle is open and `code` is ours.
        unsafe { GetExitCodeProcess(process.0, &mut code) }.is_ok()
            && code == STILL_ACTIVE.0 as u32
            && process
                .path()
                .is_some_and(|path| name_of(&path) == Some(&program.name))
    }

    fn name_of(path: &str) -> Option<&str> {
        Path::new(path).file_name()?.to_str()
    }

    /// The program in front, when something says that it may be a game.
    pub fn front() -> Option<Front> {
        // SAFETY: no arguments. The window may close at any time, and the calls below then fail.
        let window = unsafe { GetForegroundWindow() };
        if window.is_invalid() {
            return None;
        }
        let mut pid = 0;
        // SAFETY: `pid` is ours.
        unsafe { GetWindowThreadProcessId(window, Some(&mut pid)) };
        // SAFETY: no arguments.
        if pid == 0 || pid == unsafe { GetCurrentProcessId() } {
            return None;
        }
        let path = Process::open(pid)?.path()?;
        let name = name_of(&path)?.to_owned();
        let sign = if owns_the_screen() || is_known(&path, &known()) {
            Sign::Known
        } else if fills_a_screen(window) {
            Sign::Fills
        } else {
            return None;
        };
        Some(Front { pid, name, sign })
    }

    /// Direct3D has the screen for itself.
    fn owns_the_screen() -> bool {
        // SAFETY: no arguments.
        unsafe { SHQueryUserNotificationState() }
            .is_ok_and(|state| state == QUNS_RUNNING_D3D_FULL_SCREEN)
    }

    /// The games of the list of Windows that have a window, wherever it is.
    ///
    /// Trap: the list has `java.exe` on many computers, so a program without a window does not count.
    pub fn open() -> Vec<Front> {
        let games = known();
        if games.is_empty() {
            return Vec::new();
        }
        with_a_window()
            .into_iter()
            .filter_map(|pid| {
                let path = Process::open(pid)?.path()?;
                is_known(&path, &games).then_some(Front {
                    pid,
                    name: name_of(&path)?.to_owned(),
                    sign: Sign::Known,
                })
            })
            .collect()
    }

    /// The programs with a window, those in front first. A minimized one counts as well.
    fn with_a_window() -> Vec<u32> {
        unsafe extern "system" fn add(window: HWND, pids: LPARAM) -> BOOL {
            // SAFETY: `EnumWindows` hands over the list below, which outlives the call and nothing else uses.
            let pids = unsafe { &mut *(pids.0 as *mut Vec<u32>) };
            // SAFETY: no pointers.
            if unsafe { IsWindowVisible(window) }.as_bool() {
                let mut pid = 0;
                // SAFETY: `pid` is ours.
                unsafe { GetWindowThreadProcessId(window, Some(&mut pid)) };
                if pid != 0 && !pids.contains(&pid) {
                    pids.push(pid);
                }
            }
            true.into()
        }
        let mut pids: Vec<u32> = Vec::new();
        // SAFETY: `add` runs only during this call, on this thread. What it found before an error still counts.
        let _ = unsafe { EnumWindows(Some(add), LPARAM(&raw mut pids as isize)) };
        pids
    }

    /// The paths on the list of Windows.
    fn known() -> Vec<String> {
        let Ok(games) = CURRENT_USER.open(GAMES) else {
            return Vec::new();
        };
        let Ok(keys) = games.keys() else {
            return Vec::new();
        };
        keys.filter_map(|key| games.open(key).ok()?.get_string("MatchedExeFullPath").ok())
            .collect()
    }

    fn is_known(path: &str, games: &[String]) -> bool {
        games.iter().any(|known| known.eq_ignore_ascii_case(path))
    }

    /// The whole screen, taskbar and all, without a title bar.
    fn fills_a_screen(window: HWND) -> bool {
        let mut area = RECT::default();
        let mut monitor = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        // SAFETY: both structs are ours, and `cbSize` is set as it has to be.
        let read = unsafe {
            GetWindowRect(window, &mut area).is_ok()
                && GetMonitorInfoW(
                    MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST),
                    &mut monitor,
                )
                .as_bool()
        };
        // SAFETY: no pointers.
        let (style, zoomed) = unsafe {
            (
                GetWindowLongPtrW(window, GWL_STYLE) as u32,
                IsZoomed(window).as_bool(),
            )
        };
        let screen = monitor.rcMonitor;
        read && !zoomed
            && style & WS_CAPTION.0 != WS_CAPTION.0
            && area.left <= screen.left
            && area.top <= screen.top
            && area.right >= screen.right
            && area.bottom >= screen.bottom
    }

    #[cfg(test)]
    mod tests {
        use windows::Win32::UI::WindowsAndMessaging::GetShellWindow;

        use super::*;

        #[test]
        fn a_program_lives_until_it_ends() {
            let program = |pid, name: &str| Front {
                pid,
                name: name.into(),
                sign: Sign::Known,
            };
            let own = std::env::current_exe().unwrap();
            let own = own.file_name().unwrap().to_str().unwrap();
            assert!(lives(&program(std::process::id(), own)));
            assert!(!lives(&program(std::process::id(), "other.exe")));
            let mut child = std::process::Command::new("cmd")
                .args(["/c", "exit"])
                .spawn()
                .unwrap();
            let pid = child.id();
            child.wait().unwrap();
            assert!(!lives(&program(pid, "cmd.exe")));
        }

        #[test]
        fn the_desktop_fills_the_screen() {
            // SAFETY: no arguments.
            let desktop = unsafe { GetShellWindow() };
            // A computer without a desktop, such as a build server, has none.
            if !desktop.is_invalid() {
                assert!(fills_a_screen(desktop));
            }
        }

        #[test]
        fn a_game_of_the_list_is_known_in_any_case() {
            let games = [r"C:\Games\Witcher3.exe".to_owned()];
            assert!(is_known(r"c:\games\WITCHER3.EXE", &games));
            assert!(!is_known(r"C:\nowhere\Witcher3.exe", &games));
        }

        #[test]
        fn only_games_of_the_list_are_found_open() {
            let games = known();
            for game in open() {
                // One that closed meanwhile has no path any more.
                if let Some(path) = Process::open(game.pid).and_then(|process| process.path()) {
                    assert!(is_known(&path, &games), "{path}");
                }
            }
        }

        #[test]
        fn the_path_of_a_program_is_read() {
            // SAFETY: no arguments.
            let path = Process::open(unsafe { GetCurrentProcessId() })
                .unwrap()
                .path()
                .unwrap();
            assert!(path.eq_ignore_ascii_case(std::env::current_exe().unwrap().to_str().unwrap()));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn front(pid: u32, name: &str, sign: Sign) -> Option<Front> {
        Some(Front {
            pid,
            name: name.into(),
            sign,
        })
    }

    /// Looks at the given second. Everything runs but `closed`.
    fn look<'a>(
        watch: &'a mut Watch,
        start: Instant,
        second: u64,
        front: Option<Front>,
        closed: &[u32],
    ) -> Option<&'a str> {
        let now = start + Duration::from_secs(second);
        watch.step(
            front,
            Vec::new,
            |game| !closed.contains(&game.pid),
            &[],
            now,
        )
    }

    #[test]
    fn a_game_that_is_open_behind_counts_at_once() {
        let (mut watch, now) = (Watch::default(), Instant::now());
        let open = || {
            vec![
                front(1, "java.exe", Sign::Known).unwrap(),
                front(2, "closing.exe", Sign::Known).unwrap(),
                front(3, "game.exe", Sign::Known).unwrap(),
            ]
        };
        let lives = |one: &Front| one.pid != 2;
        let taken_out = ["java.exe".to_owned()];
        // It wins over what only fills the screen.
        let slides = front(4, "slides.exe", Sign::Fills);
        assert_eq!(
            watch.step(slides, open, lives, &taken_out, now),
            Some("game.exe")
        );
        // Followed now: the windows are not gone through again.
        let never = || panic!("asked for the open windows");
        assert_eq!(
            watch.step(None, never, lives, &taken_out, now),
            Some("game.exe")
        );
        assert_eq!(watch.step(None, Vec::new, |_| false, &taken_out, now), None);
    }

    #[test]
    fn a_known_game_counts_at_once_and_until_it_closes() {
        let (mut watch, start) = (Watch::default(), Instant::now());
        let game = || front(1, "Witcher3.exe", Sign::Known);
        assert_eq!(
            look(&mut watch, start, 0, game(), &[]),
            Some("Witcher3.exe")
        );
        // An hour in another window: it still runs.
        assert_eq!(
            look(&mut watch, start, 3600, None, &[]),
            Some("Witcher3.exe")
        );
        assert_eq!(look(&mut watch, start, 3602, None, &[1]), None);
    }

    #[test]
    fn one_that_only_fills_the_screen_has_to_stay() {
        let (mut watch, start) = (Watch::default(), Instant::now());
        let game = || front(1, "indie.exe", Sign::Fills);
        assert_eq!(look(&mut watch, start, 0, game(), &[]), None);
        assert_eq!(look(&mut watch, start, 8, game(), &[]), None);
        assert_eq!(look(&mut watch, start, 10, game(), &[]), Some("indie.exe"));
        // A short look at something else is fine, a minute is not.
        assert_eq!(look(&mut watch, start, 40, None, &[]), Some("indie.exe"));
        assert_eq!(look(&mut watch, start, 70, None, &[]), None);
        // The time starts again.
        assert_eq!(look(&mut watch, start, 72, game(), &[]), None);
    }

    #[test]
    fn a_short_full_screen_does_not_add_up() {
        let (mut watch, start) = (Watch::default(), Instant::now());
        let picture = || front(1, "viewer.exe", Sign::Fills);
        assert_eq!(look(&mut watch, start, 0, picture(), &[]), None);
        assert_eq!(look(&mut watch, start, 2, None, &[]), None);
        assert_eq!(look(&mut watch, start, 12, picture(), &[]), None);
    }

    #[test]
    fn browsers_players_and_what_the_user_took_out_never_count() {
        let (mut watch, now) = (Watch::default(), Instant::now());
        for name in ["chrome.exe", "VLC.exe"] {
            let one = front(1, name, Sign::Known);
            assert_eq!(
                watch.step(one, Vec::new, |_| true, &[], now),
                None,
                "{name}"
            );
        }
        let one = || front(2, "Studio.exe", Sign::Known);
        assert_eq!(
            watch.step(one(), Vec::new, |_| true, &[], now),
            Some("Studio.exe")
        );
        let taken_out = ["studio.exe".to_owned()];
        assert_eq!(watch.step(one(), Vec::new, |_| true, &taken_out, now), None);
    }

    #[test]
    fn a_known_game_stays_over_what_fills_the_screen() {
        let (mut watch, start) = (Watch::default(), Instant::now());
        look(&mut watch, start, 0, front(1, "game.exe", Sign::Known), &[]);
        let other = || front(2, "slides.exe", Sign::Fills);
        assert_eq!(look(&mut watch, start, 20, other(), &[]), Some("game.exe"));
        // The game closed: now the other one has to stay as long as any.
        assert_eq!(look(&mut watch, start, 22, other(), &[1]), None);
        assert_eq!(
            look(&mut watch, start, 32, other(), &[1]),
            Some("slides.exe")
        );
    }
}
