//! Follows MPC-HC and MPC-BE through the messages Windows carries between two programs (their `/slave` way). Nothing
//! listens on the network, as their web page does for every computer near.
//!
//! The commands are those of `MpcApi.h` in MPC-HC. Its texts are UTF-16 and end in a zero.

use std::ffi::c_void;
use std::path::PathBuf;
use std::ptr;
use std::sync::{Arc, mpsc};

use parking_lot::Mutex;
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::System::DataExchange::COPYDATASTRUCT;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GWLP_USERDATA, GetMessageW,
    GetWindowLongPtrW, MSG, PostMessageW, PostQuitMessage, RegisterClassW, SMTO_ABORTIFHUNG,
    SendMessageTimeoutW, SetWindowLongPtrW, WM_CLOSE, WM_COPYDATA, WM_DESTROY, WNDCLASSW,
};

const CONNECT: usize = 0x5000_0000;
const STATE: usize = 0x5000_0001;
const PLAYMODE: usize = 0x5000_0002;
const NOW_PLAYING: usize = 0x5000_0003;
const POSITION: usize = 0x5000_0007;
const DISCONNECT: usize = 0x5000_000B;
const GET_POSITION: usize = 0xA000_3004;

const LOADED: u32 = 2;
const PLAYING: u32 = 0;
const PAUSED: u32 = 1;

/// A player that hangs is not waited for longer than this.
const ANSWERS_WITHIN_MS: u32 = 1500;
/// A message is a path and a few names. Anything longer is not from the player.
const LONGEST: usize = 64 * 1024;
/// A parent for windows that are never shown.
const HWND_MESSAGE: HWND = -3isize as HWND;

/// What the player said last.
#[derive(Debug, Default, Clone, PartialEq)]
pub(super) struct Told {
    /// Its window. It is the only one listened to after it connects.
    player: Option<isize>,
    pub path: Option<PathBuf>,
    pub duration_s: f64,
    pub position_s: Option<f64>,
    pub paused: bool,
    stopped: bool,
}

impl Told {
    fn hear(&mut self, from: isize, command: usize, text: &str) {
        if command == CONNECT {
            // It says its own window. Another program that knocks later is not let in.
            if self.player.is_none() {
                self.player = text.trim().parse().ok().filter(|window| *window != 0);
            }
            return;
        }
        if self.player != Some(from) {
            return;
        }
        let number = || text.trim().parse::<u32>().ok();
        let seconds = |text: &str| text.trim().replace(',', ".").parse::<f64>().ok();
        match command {
            STATE if number() != Some(LOADED) => self.forget(),
            PLAYMODE => {
                self.paused = number() == Some(PAUSED);
                self.stopped = !matches!(number(), Some(PLAYING | PAUSED));
            }
            // title|author|description|file|seconds. A file name has no `|`, a title can.
            NOW_PLAYING => {
                let mut parts = text.rsplitn(3, '|');
                let duration = parts.next().and_then(seconds);
                let file = parts.next().filter(|file| !file.is_empty());
                if let (Some(duration_s), Some(file)) = (duration, file) {
                    self.duration_s = duration_s;
                    self.path = Some(PathBuf::from(file));
                }
            }
            POSITION => self.position_s = seconds(text),
            DISCONNECT => *self = Self::default(),
            _ => {}
        }
    }

    fn forget(&mut self) {
        let player = self.player;
        *self = Self {
            player,
            ..Self::default()
        };
    }
}

/// A window that is never shown, on a thread of its own, for one player to talk to. It goes when this is dropped.
pub(super) struct Host {
    window: isize,
    told: Arc<Mutex<Told>>,
}

impl Host {
    pub fn open() -> std::io::Result<Self> {
        let told = Arc::new(Mutex::new(Told::default()));
        let (tell, hear) = mpsc::channel();
        let shared = Arc::clone(&told);
        std::thread::Builder::new()
            .name("player-window".into())
            .spawn(move || run(shared, &tell))?;
        match hear.recv() {
            Ok(window) if window != 0 => Ok(Self { window, told }),
            _ => Err(std::io::Error::other("no window for the player")),
        }
    }

    /// What `/slave` takes. Windows keeps window numbers within 32 bits.
    pub fn number(&self) -> isize {
        self.window
    }

    /// Asks where it is. `None`: it has not connected yet, or it does not answer. Blocks for a moment.
    pub fn ask(&self) -> Option<Told> {
        let player = {
            let mut told = self.told.lock();
            told.position_s = None;
            told.player?
        };
        if !send(player, self.window, GET_POSITION, "") {
            return None;
        }
        // Its answer came while the question was being sent.
        let told = self.told.lock().clone();
        Some(Told {
            path: told.path.filter(|_| !told.stopped),
            ..told
        })
    }
}

impl Drop for Host {
    fn drop(&mut self) {
        // SAFETY: posting to a window number is safe also when that window is gone.
        unsafe { PostMessageW(self.window as HWND, WM_CLOSE, 0, 0) };
    }
}

/// `false` when it did not take the message in time.
fn send(to: isize, from: isize, command: usize, text: &str) -> bool {
    let text = wide(text);
    let message = COPYDATASTRUCT {
        dwData: command,
        cbData: u32::try_from(size_of_val(text.as_slice())).unwrap_or(0),
        lpData: text.as_ptr() as *mut c_void,
    };
    // SAFETY: `message` and `text` live until the call returns, and WM_COPYDATA only reads them.
    let taken = unsafe {
        SendMessageTimeoutW(
            to as HWND,
            WM_COPYDATA,
            from as WPARAM,
            &raw const message as LPARAM,
            SMTO_ABORTIFHUNG,
            ANSWERS_WITHIN_MS,
            ptr::null_mut(),
        )
    };
    taken != 0
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

unsafe extern "system" fn on_message(
    window: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match message {
        WM_COPYDATA => {
            // SAFETY: `run` puts a pointer to its own `Mutex` here, and keeps it until its loop is over. Zero before that.
            let told = unsafe {
                (GetWindowLongPtrW(window, GWLP_USERDATA) as *const Mutex<Told>).as_ref()
            };
            // SAFETY: for WM_COPYDATA, Windows gives a valid struct that lives until this returns.
            let data = unsafe { (lparam as *const COPYDATASTRUCT).as_ref() };
            if let (Some(told), Some(data)) = (told, data) {
                // SAFETY: the same struct, unchanged.
                let text = unsafe { text_of(data) };
                told.lock().hear(wparam as isize, data.dwData, &text);
            }
            1
        }
        WM_CLOSE => {
            // SAFETY: this runs on the thread that made the window.
            unsafe { DestroyWindow(window) };
            0
        }
        WM_DESTROY => {
            // SAFETY: ends the loop of this thread.
            unsafe { PostQuitMessage(0) };
            0
        }
        // SAFETY: everything else is for the system.
        _ => unsafe { DefWindowProcW(window, message, wparam, lparam) },
    }
}

/// # Safety
/// `data` is what a WM_COPYDATA brought, and that message is still being handled.
unsafe fn text_of(data: &COPYDATASTRUCT) -> String {
    let bytes = data.cbData as usize;
    if data.lpData.is_null() || bytes > LONGEST {
        return String::new();
    }
    // SAFETY: Windows copied `cbData` bytes here. They are read one by one, so they need no alignment.
    let bytes = unsafe { std::slice::from_raw_parts(data.lpData.cast::<u8>(), bytes) };
    let letters: Vec<u16> = bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| u16::from_le_bytes(*pair))
        .take_while(|letter| *letter != 0)
        .collect();
    String::from_utf16_lossy(&letters)
}

/// Makes the window, says its number (0 when there is none) and hands out its messages until it closes.
fn run(told: Arc<Mutex<Told>>, tell: &mpsc::Sender<isize>) {
    let name = wide("EntenPlayer");
    let class = WNDCLASSW {
        style: 0,
        lpfnWndProc: Some(on_message),
        cbClsExtra: 0,
        cbWndExtra: 0,
        hInstance: ptr::null_mut(),
        hIcon: ptr::null_mut(),
        hCursor: ptr::null_mut(),
        hbrBackground: ptr::null_mut(),
        lpszMenuName: ptr::null(),
        lpszClassName: name.as_ptr(),
    };
    // SAFETY: `name` outlives both calls. From the second player on the class is there already, which is fine.
    let window = unsafe {
        RegisterClassW(&class);
        CreateWindowExW(
            0,
            name.as_ptr(),
            ptr::null(),
            0,
            0,
            0,
            0,
            0,
            HWND_MESSAGE,
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null(),
        )
    };
    if !window.is_null() {
        // SAFETY: `told` lives until the end of this function, after the last message.
        unsafe { SetWindowLongPtrW(window, GWLP_USERDATA, Arc::as_ptr(&told) as isize) };
    }
    if tell.send(window as isize).is_err() || window.is_null() {
        return;
    }
    // SAFETY: all zeros is an empty message.
    let mut message: MSG = unsafe { std::mem::zeroed() };
    // SAFETY: the usual loop, on the thread that made the window.
    while unsafe { GetMessageW(&mut message, ptr::null_mut(), 0, 0) } > 0 {
        // SAFETY: `message` was filled by GetMessageW.
        unsafe { DispatchMessageW(&message) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FILE: &str = r"D:\Anime\Ñandú & Co\Show - 01 [1080p].mkv";

    #[test]
    fn it_keeps_what_the_player_says() {
        let mut told = Told::default();
        told.hear(7, NOW_PLAYING, "x|||early.mkv|10");
        assert_eq!(told, Told::default(), "nobody is heard before it connects");
        told.hear(7, CONNECT, "7");
        told.hear(9, CONNECT, "9");
        told.hear(7, STATE, "2");
        told.hear(7, NOW_PLAYING, &format!(r"A \| B|||{FILE}|120.5"));
        told.hear(7, PLAYMODE, "1");
        told.hear(7, POSITION, "61,25");
        told.hear(9, POSITION, "1");
        assert_eq!(told.path.as_deref(), Some(std::path::Path::new(FILE)));
        assert_eq!((told.duration_s, told.position_s), (120.5, Some(61.25)));
        assert!(told.paused && !told.stopped);
        told.hear(7, PLAYMODE, "2");
        assert!(told.stopped);
        // It closed the file, and is still there.
        told.hear(7, STATE, "0");
        assert_eq!((told.path.clone(), told.player), (None, Some(7)));
        told.hear(7, DISCONNECT, "");
        assert_eq!(told, Told::default());
    }

    /// Two windows of this kind: one plays the player.
    #[test]
    fn messages_go_from_one_window_to_the_other() {
        let (ours, player) = (Host::open().unwrap(), Host::open().unwrap());
        assert_eq!(ours.ask(), None, "nobody is there yet");
        let say = |command, text: &str| assert!(send(ours.window, player.window, command, text));
        say(CONNECT, &player.window.to_string());
        say(NOW_PLAYING, &format!("t|a|d|{FILE}|120"));
        let told = ours.ask().unwrap();
        assert_eq!(told.path.as_deref(), Some(std::path::Path::new(FILE)));
        assert_eq!(told.position_s, None, "this one does not know the question");
        drop(player);
        std::thread::sleep(std::time::Duration::from_millis(200));
        assert_eq!(ours.ask(), None);
    }
}
