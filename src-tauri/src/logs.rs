//! The log file: what Enten warns about, kept where it can be read afterwards.
//!
//! `logs/enten.log` in the app data folder, and `enten.old.log` for the one before it. A release build has no console,
//! so without this file every `tracing::warn!` goes nowhere.
//!
//! Only what Enten itself says, from warnings up. The torrent engine has something to say about every peer, and none
//! of that is kept. Logins are taken out of every address before a line is written, whoever wrote it.

use std::fs::{File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};

use regex::{Captures, Regex};
use tracing::Level;
use tracing_subscriber::filter::Targets;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;

use crate::sources::redact;

/// A file that is full becomes the old one, and the old one before it goes. So the log never takes more than twice this.
const MAX_BYTES: u64 = 1024 * 1024;

/// A magnet link, or an address with its scheme.
static ADDRESS: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"magnet:\?[^\s"'<>)]+|[A-Za-z][A-Za-z0-9+.-]*://[^\s"'<>)]+"#)
        .expect("the pattern is fixed")
});

struct LogFile {
    path: PathBuf,
    file: File,
    len: u64,
}

impl LogFile {
    fn open(path: PathBuf) -> io::Result<Self> {
        let file = OpenOptions::new().create(true).append(true).open(&path)?;
        let len = file.metadata()?.len();
        Ok(Self { path, file, len })
    }

    fn turn(&mut self) -> io::Result<()> {
        std::fs::rename(&self.path, self.path.with_extension("old.log"))?;
        *self = Self::open(self.path.clone())?;
        Ok(())
    }
}

impl Write for LogFile {
    /// One call is one line: the formatter hands over a whole event at a time.
    fn write(&mut self, line: &[u8]) -> io::Result<usize> {
        let line_len = line.len();
        let line = String::from_utf8_lossy(line);
        let line = without_logins(&line);
        // A file that cannot be turned goes on growing. That is better than no log.
        if self.len + line.len() as u64 > MAX_BYTES {
            let _ = self.turn();
        }
        self.file.write_all(line.as_bytes())?;
        self.len += line.len() as u64;
        Ok(line_len)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.file.flush()
    }
}

/// A magnet link names its trackers, and a tracker address can be a login. Of an address the logins go, the rest stays.
fn without_logins(line: &str) -> std::borrow::Cow<'_, str> {
    ADDRESS.replace_all(line, |found: &Captures| {
        if found[0].starts_with("magnet:") {
            "magnet:?***".to_owned()
        } else {
            redact::redact_url(&found[0], "***")
        }
    })
}

/// From here on, what Enten warns about is written down. Without a file there is no log, and Enten starts all the same.
pub fn start(app_data: &Path) {
    let dir = app_data.join("logs");
    let file = std::fs::create_dir_all(&dir).and_then(|()| LogFile::open(dir.join("enten.log")));
    let Ok(file) = file else {
        return;
    };
    let ours = Targets::new().with_target(env!("CARGO_CRATE_NAME"), Level::WARN);
    let lines = tracing_subscriber::fmt::layer().with_writer(Mutex::new(file));
    if tracing_subscriber::registry()
        .with(ours)
        .with(lines)
        .try_init()
        .is_err()
    {
        return;
    }
    // A panic in a background task ends that task and says so nowhere else.
    let before = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |panic| {
        tracing::error!(%panic, "a part of Enten stopped with a panic");
        before(panic);
    }));
}
