//! libmpv, loaded from its own file the first time something plays, so that anyone can replace it (LGPL).

use std::ffi::{CStr, CString, c_char, c_int, c_void};
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};

use parking_lot::{Mutex, RwLock};
use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender, unbounded_channel};

use crate::error::IpcError;

type Raw = *mut c_void;

/// The functions of `mpv/client.h` that Enten uses.
struct Api {
    create: unsafe extern "C" fn() -> Raw,
    initialize: unsafe extern "C" fn(Raw) -> c_int,
    set_option: unsafe extern "C" fn(Raw, *const c_char, *const c_char) -> c_int,
    set_property: unsafe extern "C" fn(Raw, *const c_char, *const c_char) -> c_int,
    get_property: unsafe extern "C" fn(Raw, *const c_char) -> *mut c_char,
    observe: unsafe extern "C" fn(Raw, u64, *const c_char, c_int) -> c_int,
    command: unsafe extern "C" fn(Raw, *const *const c_char) -> c_int,
    wait_event: unsafe extern "C" fn(Raw, f64) -> *const Event,
    free: unsafe extern "C" fn(*mut c_void),
    error_string: unsafe extern "C" fn(c_int) -> *const c_char,
    serve: unsafe extern "C" fn(Raw, *const c_char, *mut c_void, OpenFn) -> c_int,
    destroy: unsafe extern "C" fn(Raw),
    /// Never unloaded: mpv has threads of its own.
    _file: libloading::Library,
}

/// What libmpv reads instead of a file (F120). Its functions are called on threads of mpv, and may wait.
pub(super) trait Source: Send {
    fn size(&self) -> u64;
    fn go_to(&mut self, at: u64);
    /// 0 at the end.
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize>;
    /// Ends a `read` that waits on another thread, for good.
    fn cut(&self) -> Box<dyn Fn() + Send + Sync>;
}

type Supply = Box<dyn Fn() -> std::io::Result<Box<dyn Source>> + Send + Sync>;

/// One opened [`Source`]. mpv reads on one thread and may cut on another.
struct Opened {
    source: Mutex<Box<dyn Source>>,
    cut: Box<dyn Fn() + Send + Sync>,
}

type OpenFn = unsafe extern "C" fn(*mut c_void, *mut c_char, *mut StreamInfo) -> c_int;

/// `mpv_stream_cb_info`.
#[repr(C)]
struct StreamInfo {
    cookie: *mut c_void,
    read: unsafe extern "C" fn(*mut c_void, *mut c_char, u64) -> i64,
    seek: unsafe extern "C" fn(*mut c_void, i64) -> i64,
    size: unsafe extern "C" fn(*mut c_void) -> i64,
    close: unsafe extern "C" fn(*mut c_void),
    cancel: unsafe extern "C" fn(*mut c_void),
}

/// The address mpv opens a [`Source`] by. It leads nowhere else.
pub(super) const SOURCE: &str = "enten://";
/// `MPV_ERROR_LOADING_FAILED` and `MPV_ERROR_GENERIC`.
const LOADING_FAILED: c_int = -13;
const GENERIC: i64 = -20;

/// Nothing that goes wrong in Enten may unwind into mpv.
fn guarded<T>(otherwise: T, work: impl FnOnce() -> T) -> T {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(work)).unwrap_or(otherwise)
}

// SAFETY, for all six: mpv gives back the pointers it was given. `user` is the box in `Mpv::served`, which lives longer than
// mpv, and `cookie` is an `Opened` from `open_source` until `close_source`, after which mpv does not use it.
unsafe extern "C" fn open_source(
    user: *mut c_void,
    _address: *mut c_char,
    info: *mut StreamInfo,
) -> c_int {
    guarded(LOADING_FAILED, || {
        let supply = unsafe { &*user.cast::<Supply>() };
        match supply() {
            Ok(source) => {
                let cut = source.cut();
                let opened = Box::new(Opened {
                    source: Mutex::new(source),
                    cut,
                });
                let given = StreamInfo {
                    cookie: Box::into_raw(opened).cast(),
                    read: read_source,
                    seek: seek_source,
                    size: size_source,
                    close: close_source,
                    cancel: cut_source,
                };
                unsafe { info.write(given) };
                0
            }
            Err(e) => {
                tracing::warn!(error = %e, "opening a download to watch failed");
                LOADING_FAILED
            }
        }
    })
}

unsafe extern "C" fn read_source(cookie: *mut c_void, buf: *mut c_char, bytes: u64) -> i64 {
    guarded(-1, || {
        let opened = unsafe { &*cookie.cast::<Opened>() };
        let Ok(bytes) = usize::try_from(bytes) else {
            return -1;
        };
        // mpv does not say what is in it, so it is written before it is lent out.
        let buf = unsafe {
            buf.write_bytes(0, bytes);
            std::slice::from_raw_parts_mut(buf.cast::<u8>(), bytes)
        };
        match opened.source.lock().read(buf) {
            Ok(read) => i64::try_from(read).unwrap_or(-1),
            Err(_) => -1,
        }
    })
}

unsafe extern "C" fn seek_source(cookie: *mut c_void, at: i64) -> i64 {
    guarded(GENERIC, || {
        let opened = unsafe { &*cookie.cast::<Opened>() };
        let Ok(place) = u64::try_from(at) else {
            return GENERIC;
        };
        opened.source.lock().go_to(place);
        at
    })
}

unsafe extern "C" fn size_source(cookie: *mut c_void) -> i64 {
    guarded(GENERIC, || {
        let opened = unsafe { &*cookie.cast::<Opened>() };
        i64::try_from(opened.source.lock().size()).unwrap_or(GENERIC)
    })
}

unsafe extern "C" fn cut_source(cookie: *mut c_void) {
    guarded((), || {
        let opened = unsafe { &*cookie.cast::<Opened>() };
        (opened.cut)();
    });
}

unsafe extern "C" fn close_source(cookie: *mut c_void) {
    guarded((), || {
        drop(unsafe { Box::from_raw(cookie.cast::<Opened>()) });
    });
}

/// `mpv_event`.
#[repr(C)]
struct Event {
    id: c_int,
    error: c_int,
    reply: u64,
    data: *const c_void,
}

const SHUTDOWN: c_int = 1;
const END_FILE: c_int = 7;
const FILE_LOADED: c_int = 8;
const PROPERTY_CHANGE: c_int = 22;
const QUEUE_OVERFLOW: c_int = 24;
/// `MPV_END_FILE_REASON_ERROR`; what follows it is the error.
const REASON_ERROR: c_int = 4;

#[cfg(windows)]
const FILE: &str = "libmpv-2.dll";
#[cfg(target_os = "macos")]
const FILE: &str = "libmpv.2.dylib";
#[cfg(not(any(windows, target_os = "macos")))]
const FILE: &str = "libmpv.so.2";

static API: OnceLock<Api> = OnceLock::new();

/// Where libmpv is, when it came with this copy of Enten.
pub(super) fn file(resources: &Path) -> Option<PathBuf> {
    let path = resources.join("mpv").join(FILE);
    path.is_file().then_some(path)
}

fn api(file: &Path) -> Result<&'static Api, IpcError> {
    if let Some(api) = API.get() {
        return Ok(api);
    }
    let broken = |e: libloading::Error| IpcError::new("player_missing", format!("libmpv: {e}"));
    // SAFETY: the file is Enten's own libmpv, by its whole path, and the types are those of `mpv/client.h`.
    let api = unsafe {
        let lib = libloading::Library::new(file).map_err(broken)?;
        macro_rules! function {
            ($name:literal) => {
                *lib.get($name).map_err(broken)?
            };
        }
        Api {
            create: function!(b"mpv_create"),
            initialize: function!(b"mpv_initialize"),
            set_option: function!(b"mpv_set_option_string"),
            set_property: function!(b"mpv_set_property_string"),
            get_property: function!(b"mpv_get_property_string"),
            observe: function!(b"mpv_observe_property"),
            command: function!(b"mpv_command"),
            wait_event: function!(b"mpv_wait_event"),
            free: function!(b"mpv_free"),
            error_string: function!(b"mpv_error_string"),
            serve: function!(b"mpv_stream_cb_add_ro"),
            destroy: function!(b"mpv_terminate_destroy"),
            _file: lib,
        }
    };
    Ok(API.get_or_init(|| api))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Signal {
    Loaded,
    /// The file cannot be played.
    Failed(String),
    /// Something the page shows is different.
    Changed,
}

#[derive(Clone, Copy)]
struct Handle(Raw);
// SAFETY: every function of the client API may be called from any thread.
unsafe impl Send for Handle {}
unsafe impl Sync for Handle {}

pub(super) struct Mpv {
    api: &'static Api,
    /// `None` once it is closed. The thread that reads the events is the one that closes it.
    handle: RwLock<Option<Handle>>,
    /// What [`SOURCE`] leads to. mpv has its address, so it stays until mpv is gone.
    served: Mutex<Option<Box<Supply>>>,
}

/// What the page is told about when it changes.
const WATCHED: [&str; 21] = [
    "pause",
    "volume",
    "mute",
    "speed",
    "audio-delay",
    "sub-delay",
    "ab-loop-a",
    "ab-loop-b",
    "track-list",
    "eof-reached",
    "seeking",
    "video-params",
    "chapter-list",
    "duration",
    "audio-device",
    "current-ao",
    "audio-out-params",
    "audio-params",
    "hwdec-current",
    "paused-for-cache",
    "deinterlace-active",
];

fn text(value: &str) -> Result<CString, IpcError> {
    CString::new(value).map_err(|_| IpcError::new("invalid_args", "that text has a zero in it"))
}

impl Mpv {
    /// Starts mpv with nothing playing. The channel closes when mpv has.
    pub fn new(
        file: &Path,
        options: &[(&str, String)],
    ) -> Result<(Arc<Self>, UnboundedReceiver<Signal>), IpcError> {
        let api = api(file)?;
        // SAFETY: a new handle, used by this thread only until it is given to `Self`.
        let raw = unsafe { (api.create)() };
        if raw.is_null() {
            return Err(IpcError::new("player_failed", "libmpv did not start"));
        }
        let handle = Handle(raw);
        if let Err(e) = Self::prepare(api, raw, options) {
            // SAFETY: nothing else has the handle.
            unsafe { (api.destroy)(raw) };
            return Err(e);
        }
        let mpv = Arc::new(Self {
            api,
            handle: RwLock::new(Some(handle)),
            served: Mutex::new(None),
        });
        let (tell, signals) = unbounded_channel();
        let own = Arc::clone(&mpv);
        std::thread::Builder::new()
            .name("enten-mpv".into())
            .spawn(move || own.listen(handle, &tell))
            .map_err(|e| {
                mpv.destroy();
                IpcError::new("player_failed", e.to_string())
            })?;
        Ok((mpv, signals))
    }

    fn prepare(api: &Api, raw: Raw, options: &[(&str, String)]) -> Result<(), IpcError> {
        // Nothing of the user's own mpv, no scripts, and nothing from the network.
        let closed = [
            ("config", "no"),
            ("load-scripts", "no"),
            // Its built-in ones are not part of that.
            ("load-stats-overlay", "no"),
            ("load-console", "no"),
            ("load-select", "no"),
            ("load-positioning", "no"),
            ("load-commands", "no"),
            ("drag-and-drop", "no"),
            ("ytdl", "no"),
            ("osc", "no"),
            ("terminal", "no"),
            ("access-references", "no"),
            ("load-unsafe-playlists", "no"),
            ("input-default-bindings", "no"),
            ("input-vo-keyboard", "no"),
            ("input-media-keys", "no"),
        ];
        let closed = closed.map(|(name, value)| (name, value.to_owned()));
        for (name, value) in closed.iter().chain(options) {
            let (key, value) = (text(name)?, text(value)?);
            // SAFETY: both strings live through the call.
            let result = unsafe { (api.set_option)(raw, key.as_ptr(), value.as_ptr()) };
            if result < 0 {
                tracing::warn!(option = *name, error = %Self::error(api, result), "mpv refused an option");
            }
        }
        // SAFETY: the handle is valid.
        let result = unsafe { (api.initialize)(raw) };
        if result < 0 {
            return Err(IpcError::new("player_failed", Self::error(api, result)));
        }
        for (at, name) in WATCHED.iter().enumerate() {
            let name = text(name)?;
            // SAFETY: format 0 only says that it changed, with no data.
            unsafe { (api.observe)(raw, at as u64, name.as_ptr(), 0) };
        }
        Ok(())
    }

    fn error(api: &Api, code: c_int) -> String {
        // SAFETY: mpv answers with a text that is always there.
        unsafe { CStr::from_ptr((api.error_string)(code)) }
            .to_string_lossy()
            .into_owned()
    }

    fn listen(&self, handle: Handle, tell: &UnboundedSender<Signal>) {
        loop {
            // SAFETY: only this thread waits, and only it destroys the handle. The event is valid until the next call.
            let event = unsafe { &*(self.api.wait_event)(handle.0, -1.0) };
            let signal = match event.id {
                SHUTDOWN => break,
                FILE_LOADED => Signal::Loaded,
                END_FILE if !event.data.is_null() => {
                    // SAFETY: `mpv_event_end_file` starts with the reason and the error.
                    let [reason, error] = unsafe { *event.data.cast::<[c_int; 2]>() };
                    if reason != REASON_ERROR {
                        continue;
                    }
                    Signal::Failed(Self::error(self.api, error))
                }
                PROPERTY_CHANGE | QUEUE_OVERFLOW => Signal::Changed,
                _ => continue,
            };
            // Nobody listens any more while it closes.
            let _ = tell.send(signal);
        }
        self.destroy();
    }

    fn destroy(&self) {
        // Waits until every call that is on its way has its answer.
        let handle = self.handle.write().take();
        if let Some(handle) = handle {
            // SAFETY: it was taken out, so nothing can use it after this.
            unsafe { (self.api.destroy)(handle.0) };
        }
    }

    /// Trap: mpv answers when it can, and never when it hangs. A thread of the async runtime that waits for it can hold up
    /// every timer and download of Enten, so its other work moves to another thread first.
    fn with<T>(&self, use_it: impl FnOnce(Raw) -> T) -> Option<T> {
        let ask = || {
            let handle = self.handle.read();
            handle.as_ref().map(|handle| use_it(handle.0))
        };
        let shared = tokio::runtime::Handle::try_current()
            .is_ok_and(|on| on.runtime_flavor() == tokio::runtime::RuntimeFlavor::MultiThread);
        if shared {
            tokio::task::block_in_place(ask)
        } else {
            ask()
        }
    }

    pub fn command(&self, words: &[&str]) -> Result<(), IpcError> {
        let words = words
            .iter()
            .map(|word| text(word))
            .collect::<Result<Vec<_>, _>>()?;
        let mut list: Vec<*const c_char> = words.iter().map(|word| word.as_ptr()).collect();
        list.push(std::ptr::null());
        // SAFETY: a list that ends with null, of strings that live through the call.
        self.answer(self.with(|raw| unsafe { (self.api.command)(raw, list.as_ptr()) }))
    }

    pub fn set(&self, name: &str, value: &str) -> Result<(), IpcError> {
        let (name, value) = (text(name)?, text(value)?);
        // SAFETY: both strings live through the call.
        self.answer(
            self.with(|raw| unsafe { (self.api.set_property)(raw, name.as_ptr(), value.as_ptr()) }),
        )
    }

    fn answer(&self, result: Option<c_int>) -> Result<(), IpcError> {
        match result {
            None => Err(IpcError::new("not_playing", "nothing plays")),
            Some(code) if code < 0 => {
                Err(IpcError::new("player_failed", Self::error(self.api, code)))
            }
            Some(_) => Ok(()),
        }
    }

    /// From here on [`SOURCE`] opens what `supply` gives. Once.
    pub fn serve(
        &self,
        supply: impl Fn() -> std::io::Result<Box<dyn Source>> + Send + Sync + 'static,
    ) -> Result<(), IpcError> {
        let mut served = self.served.lock();
        if served.is_some() {
            return Err(IpcError::new("internal", "something is served already"));
        }
        let own: Box<Supply> = Box::new(Box::new(supply));
        let user = std::ptr::from_ref::<Supply>(&own).cast_mut().cast();
        let name = text(SOURCE.trim_end_matches("://"))?;
        // SAFETY: the box does not move and stays in `served`, which outlives the handle. The rest is `mpv/stream_cb.h`.
        let result =
            self.with(|raw| unsafe { (self.api.serve)(raw, name.as_ptr(), user, open_source) });
        *served = Some(own);
        self.answer(result)
    }

    /// Text, numbers, `yes` / `no`, and JSON for lists.
    pub fn get(&self, name: &str) -> Option<String> {
        let name = text(name).ok()?;
        self.with(|raw| {
            // SAFETY: mpv gives a text of its own, which is copied and given back.
            unsafe {
                let value = (self.api.get_property)(raw, name.as_ptr());
                if value.is_null() {
                    return None;
                }
                let copy = CStr::from_ptr(value).to_string_lossy().into_owned();
                (self.api.free)(value.cast());
                Some(copy)
            }
        })?
    }

    pub fn number(&self, name: &str) -> Option<f64> {
        self.get(name)?
            .parse()
            .ok()
            .filter(|value: &f64| value.is_finite())
    }

    pub fn is(&self, name: &str) -> bool {
        self.get(name).as_deref() == Some("yes")
    }

    /// Asks it to close. The channel of its signals ends when it has.
    pub fn close(&self) {
        let _ = self.command(&["quit"]);
    }
}
