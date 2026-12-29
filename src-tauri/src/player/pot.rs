//! Follows PotPlayer. Its window answers a few numbers with where it is, how long the file is and whether it plays.
//!
//! PotPlayer says nothing official about them: they are what remote controls for it use. When it does not answer, it is
//! as with any program Enten does not know, and the user is asked how far they got.

use std::path::Path;

use parking_lot::Mutex;
use windows_sys::Win32::Foundation::{HWND, LPARAM};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetClassNameW, GetWindowTextW, GetWindowThreadProcessId, SMTO_ABORTIFHUNG,
    SendMessageTimeoutW, WM_USER,
};

/// The names of its main window, in the 64 and the 32 bit program.
const CLASSES: [&str; 2] = ["PotPlayer64", "PotPlayer"];
const LENGTH_MS: usize = 0x5002;
const POSITION_MS: usize = 0x5004;
const STATUS: usize = 0x5006;
const PAUSED: i32 = 1;
const PLAYING: i32 = 2;

/// A player that hangs is not waited for longer than this.
const ANSWERS_WITHIN_MS: u32 = 1000;
/// Two readings of the length of one file are this close.
const SAME_LENGTH_MS: i32 = 1000;

/// What it said.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) struct Told {
    /// It is on the file Enten opened. By itself PotPlayer goes on to the next one of the folder.
    pub ours: bool,
    pub position_s: f64,
    pub duration_s: f64,
    pub paused: bool,
}

/// How the file Enten opened is recognized.
#[derive(Debug, Default)]
struct Known {
    length_ms: Option<i32>,
    /// Its name was in the title of the window.
    named: bool,
}

impl Known {
    /// The title has the name of the file, unless the user changed what the title shows. Then its length has to do.
    fn is_ours(&mut self, name: &str, title: &str, length_ms: i32) -> bool {
        if title.to_lowercase().contains(&name.to_lowercase()) {
            self.named = true;
            return true;
        }
        let first = *self.length_ms.get_or_insert(length_ms);
        !self.named && (first - length_ms).abs() <= SAME_LENGTH_MS
    }
}

/// One PotPlayer that Enten started.
pub(super) struct Pot {
    process: u32,
    known: Mutex<Known>,
}

impl Pot {
    pub fn new(process: u32) -> Self {
        Self {
            process,
            known: Mutex::default(),
        }
    }

    /// `None`: its window is not there yet, or it does not answer. Blocks for a moment.
    pub fn ask(&self, file: &Path) -> Option<Told> {
        let window = window_of(self.process)?;
        let length_ms = number(window, LENGTH_MS)?;
        let status = number(window, STATUS)?;
        let position_ms = number(window, POSITION_MS)?;
        let on = length_ms > 0 && matches!(status, PAUSED | PLAYING);
        let name = file.file_stem()?.to_string_lossy();
        Some(Told {
            ours: on
                && self
                    .known
                    .lock()
                    .is_ours(&name, &title_of(window), length_ms),
            position_s: f64::from(position_ms.max(0)) / 1000.0,
            duration_s: f64::from(length_ms.max(0)) / 1000.0,
            paused: status == PAUSED,
        })
    }
}

fn number(window: HWND, question: usize) -> Option<i32> {
    let mut answer = 0usize;
    // SAFETY: `answer` lives until the call returns. A window that is gone makes it fail.
    let taken = unsafe {
        SendMessageTimeoutW(
            window,
            WM_USER,
            question,
            0,
            SMTO_ABORTIFHUNG,
            ANSWERS_WITHIN_MS,
            &raw mut answer,
        )
    };
    // It answers with 32 bits, and -1 is one of its answers.
    (taken != 0).then_some(answer as i32)
}

struct Search {
    process: u32,
    found: HWND,
}

fn window_of(process: u32) -> Option<HWND> {
    let mut search = Search {
        process,
        found: std::ptr::null_mut(),
    };
    // SAFETY: `search` outlives the call, which hands it to `on_window` and to nobody else.
    unsafe { EnumWindows(Some(on_window), &raw mut search as LPARAM) };
    (!search.found.is_null()).then_some(search.found)
}

/// Goes on (1) until the window is found.
unsafe extern "system" fn on_window(window: HWND, search: LPARAM) -> i32 {
    // SAFETY: `window_of` passes a pointer to its own `Search`, on this thread.
    let search = unsafe { &mut *(search as *mut Search) };
    let mut process = 0;
    // SAFETY: `process` lives until the call returns.
    unsafe { GetWindowThreadProcessId(window, &raw mut process) };
    if process == search.process && CLASSES.contains(&class_of(window).as_str()) {
        search.found = window;
        return 0;
    }
    1
}

fn class_of(window: HWND) -> String {
    let mut name = [0u16; 64];
    // SAFETY: the length is that of the buffer.
    let length = unsafe { GetClassNameW(window, name.as_mut_ptr(), name.len() as i32) };
    text(&name, length)
}

fn title_of(window: HWND) -> String {
    let mut title = [0u16; 1024];
    // SAFETY: the length is that of the buffer. For the window of another program this does not wait for it.
    let length = unsafe { GetWindowTextW(window, title.as_mut_ptr(), title.len() as i32) };
    text(&title, length)
}

fn text(letters: &[u16], length: i32) -> String {
    let length = usize::try_from(length).unwrap_or(0).min(letters.len());
    String::from_utf16_lossy(&letters[..length])
}

#[cfg(test)]
mod tests {
    use std::path::Path;
    use std::ptr;
    use std::sync::mpsc;

    use windows_sys::Win32::Foundation::{LRESULT, WPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, MSG, PostThreadMessageW,
        RegisterClassW, SetWindowTextW, WM_QUIT, WNDCLASSW,
    };

    use super::*;

    const FILE: &str = r"D:\Anime\Ñandú & Co\Show - 01 [1080p].mkv";

    #[test]
    fn another_file_is_not_ours() {
        let mut named = Known::default();
        assert!(named.is_ours("Show - 01", "show - 01.mkv - PotPlayer", 100_000));
        // It went on to the next one, which is just as long.
        assert!(!named.is_ours("Show - 01", "Show - 02.mkv - PotPlayer", 100_000));
        assert!(named.is_ours("Show - 01", "Show - 01.mkv - PotPlayer", 100_000));

        let mut bare = Known::default();
        assert!(bare.is_ours("Show - 01", "PotPlayer", 100_000));
        assert!(bare.is_ours("Show - 01", "PotPlayer", 100_400));
        assert!(!bare.is_ours("Show - 01", "PotPlayer", 140_000));
    }

    /// Answers as PotPlayer does: one minute into two, paused.
    unsafe extern "system" fn answer(
        window: HWND,
        message: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match (message, wparam) {
            (WM_USER, LENGTH_MS) => 120_000,
            (WM_USER, POSITION_MS) => 61_500,
            (WM_USER, STATUS) => PAUSED as LRESULT,
            // SAFETY: everything else is for the system.
            _ => unsafe { DefWindowProcW(window, message, wparam, lparam) },
        }
    }

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    #[test]
    fn its_window_is_found_and_asked() {
        let pot = Pot::new(std::process::id());
        assert_eq!(pot.ask(Path::new(FILE)), None, "there is no window yet");
        let (tell, hear) = mpsc::channel();
        let player = std::thread::spawn(move || {
            let class = wide("PotPlayer64");
            let title = wide("Show - 01 [1080p].mkv - PotPlayer");
            // SAFETY: the names outlive the window, which goes with its thread. All zeros is an empty class and message.
            unsafe {
                let mut kind: WNDCLASSW = std::mem::zeroed();
                kind.lpfnWndProc = Some(answer);
                kind.lpszClassName = class.as_ptr();
                RegisterClassW(&raw const kind);
                let none = ptr::null_mut();
                let window = CreateWindowExW(
                    0,
                    class.as_ptr(),
                    title.as_ptr(),
                    0,
                    0,
                    0,
                    0,
                    0,
                    none,
                    none,
                    none,
                    ptr::null(),
                );
                let thread = windows_sys::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId(
                    window,
                    ptr::null_mut(),
                );
                tell.send((window as isize, thread)).unwrap();
                let mut message: MSG = std::mem::zeroed();
                while GetMessageW(&raw mut message, none, 0, 0) > 0 {
                    DispatchMessageW(&raw const message);
                }
            }
        });
        let (window, thread) = hear.recv().unwrap();
        let told = pot.ask(Path::new(FILE)).unwrap();
        assert_eq!(
            told,
            Told {
                ours: true,
                position_s: 61.5,
                duration_s: 120.0,
                paused: true
            }
        );
        // SAFETY: the text outlives the call, and the thread is there until it gets its message.
        unsafe {
            SetWindowTextW(window as HWND, wide("Show - 02.mkv").as_ptr());
            assert!(!pot.ask(Path::new(FILE)).unwrap().ours);
            PostThreadMessageW(thread, WM_QUIT, 0, 0);
        }
        player.join().unwrap();
        assert_eq!(Pot::new(0).ask(Path::new(FILE)), None);
    }
}
