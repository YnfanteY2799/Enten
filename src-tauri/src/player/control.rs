//! How Enten asks each player where it is. Every way answers on this computer only.

use std::path::{Path, PathBuf};
#[cfg(windows)]
use std::sync::Arc;
use std::time::Duration;

use serde::Deserialize;
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncWrite, AsyncWriteExt, BufReader};
use url::Url;

use super::watch::Inside;
#[cfg(windows)]
use super::{
    pot::{self, Pot},
    slave::{Host, Told},
};
use crate::db::path_key;

/// A player that does not answer within this is asked again at the next turn.
const PATIENCE: Duration = Duration::from_secs(2);
const PAGE: &str = include_str!("now.json");

pub(super) enum Control {
    Vlc(Vlc),
    /// mpv and IINA: the pipe or socket they listen on.
    Mpv(String),
    /// MPC-HC and MPC-BE: the window they talk to.
    #[cfg(windows)]
    Mpc(Arc<Host>),
    /// PotPlayer: its own window is asked.
    #[cfg(windows)]
    Pot(Arc<Pot>),
    /// Enten's own.
    Enten(Inside),
    /// It cannot be asked.
    None,
}

pub(super) struct Vlc {
    pub port: u16,
    pub password: String,
    /// The folder VLC serves. It holds one page, so nothing else of VLC's own can be asked for.
    pub page: PathBuf,
    client: reqwest::Client,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) struct Now {
    pub position_s: f64,
    pub duration_s: f64,
    pub paused: bool,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Seen {
    /// No answer: it is still starting, or it cannot be asked.
    Silent,
    /// It answers, but it is not on this file: it stopped, or the user opened another.
    Elsewhere,
    At(Now),
}

fn client() -> Result<reqwest::Client, reqwest::Error> {
    // Never through the proxy: this does not leave the computer.
    reqwest::Client::builder()
        .no_proxy()
        .timeout(PATIENCE)
        .build()
}

#[cfg(windows)]
pub(super) fn mpv_address(secret: &str) -> String {
    format!(r"\\.\pipe\enten-mpv-{secret}")
}

#[cfg(not(windows))]
pub(super) fn mpv_address(secret: &str) -> String {
    // A socket's path has room for about a hundred letters.
    let name = format!("enten-{}.sock", &secret[..secret.len().min(24)]);
    std::env::temp_dir()
        .join(name)
        .to_string_lossy()
        .into_owned()
}

impl Control {
    pub fn vlc(port: u16, password: String, dir: &Path) -> anyhow::Result<Self> {
        let page = dir.join("vlc");
        std::fs::create_dir_all(&page)?;
        std::fs::write(page.join("now.json"), PAGE)?;
        Ok(Self::Vlc(Vlc {
            port,
            password,
            page,
            client: client()?,
        }))
    }

    pub fn mpv(address: String) -> Self {
        Self::Mpv(address)
    }

    #[cfg(windows)]
    pub fn mpc() -> std::io::Result<Self> {
        Ok(Self::Mpc(Arc::new(Host::open()?)))
    }

    /// They are only for Windows.
    #[cfg(not(windows))]
    pub fn mpc() -> std::io::Result<Self> {
        Ok(Self::None)
    }

    /// `process`: the one that was started. It is only for Windows.
    pub fn pot(process: Option<u32>) -> Self {
        #[cfg(windows)]
        if let Some(process) = process {
            return Self::Pot(Arc::new(Pot::new(process)));
        }
        let _ = process;
        Self::None
    }

    pub async fn look(&self, file: &Path) -> Seen {
        match self {
            Self::Vlc(vlc) => vlc
                .ask(None)
                .await
                .map_or(Seen::Silent, |now| now.seen(file)),
            Self::Mpv(address) => {
                let ask = async {
                    let line = connect(address).await?;
                    ask_mpv(line, &["path", "time-pos", "duration", "pause"]).await
                };
                match tokio::time::timeout(PATIENCE, ask).await {
                    Ok(Ok(values)) => seen_by_mpv(&values, file),
                    _ => Seen::Silent,
                }
            }
            #[cfg(windows)]
            Self::Mpc(host) => {
                let host = Arc::clone(host);
                let told = tokio::task::spawn_blocking(move || host.ask()).await;
                match told {
                    Ok(Some(told)) => seen_by_mpc(&told, file),
                    _ => Seen::Silent,
                }
            }
            #[cfg(windows)]
            Self::Pot(pot) => {
                let (pot, file) = (Arc::clone(pot), file.to_path_buf());
                let told = tokio::task::spawn_blocking(move || pot.ask(&file)).await;
                match told {
                    Ok(Some(told)) => seen_by_pot(told),
                    _ => Seen::Silent,
                }
            }
            Self::Enten(inside) => inside.look(),
            Self::None => Seen::Silent,
        }
    }

    /// The others are asked for none.
    pub fn takes_pictures(&self) -> bool {
        matches!(self, Self::Vlc(_) | Self::Mpv(_) | Self::Enten(_))
    }

    /// Saves the picture on the screen in `folder`, which holds nothing else.
    pub async fn picture(&self, folder: &Path) -> Option<PathBuf> {
        match self {
            Self::Vlc(vlc) => {
                vlc.ask(Some(folder)).await?;
            }
            Self::Mpv(address) => {
                let path = folder.join("frame.jpg");
                let command = json!({
                    "command": ["no-osd", "screenshot-to-file", path.to_string_lossy(), "video"],
                    "request_id": 1,
                });
                let ask = async {
                    let line = connect(address).await?;
                    tell_mpv(line, vec![command]).await
                };
                tokio::time::timeout(PATIENCE, ask).await.ok()?.ok()?;
            }
            Self::Enten(inside) => inside.picture(folder.join("frame.jpg")).await?,
            #[cfg(windows)]
            Self::Mpc(_) | Self::Pot(_) => return None,
            Self::None => return None,
        }
        let folder = folder.to_path_buf();
        tokio::task::spawn_blocking(move || {
            let mut files = std::fs::read_dir(folder)
                .ok()?
                .flatten()
                .map(|entry| entry.path());
            files.find(|path| path.is_file())
        })
        .await
        .ok()?
    }

    /// What it leaves behind once the player is closed.
    pub fn clean(&self) {
        #[cfg(not(windows))]
        if let Self::Mpv(address) = self {
            let _ = std::fs::remove_file(address);
        }
    }
}

/// What Enten's page in VLC answers.
#[derive(Debug, Deserialize)]
struct VlcNow {
    state: String,
    /// Microseconds.
    time: Option<f64>,
    length: Option<f64>,
    uri: Option<String>,
}

impl VlcNow {
    fn seen(&self, file: &Path) -> Seen {
        let ours = self
            .uri
            .as_deref()
            .and_then(|uri| Url::parse(uri).ok())
            .and_then(|uri| uri.to_file_path().ok())
            .is_some_and(|path| same(&path, file));
        match (self.time, self.length) {
            // While it opens the file it has no length yet.
            (Some(time), Some(length)) if ours && self.state != "stopped" && length > 0.0 => {
                Seen::At(Now {
                    position_s: (time / 1_000_000.0).clamp(0.0, length),
                    duration_s: length,
                    paused: self.state == "paused",
                })
            }
            _ => Seen::Elsewhere,
        }
    }
}

impl Vlc {
    async fn ask(&self, frame: Option<&Path>) -> Option<VlcNow> {
        let mut url = Url::parse(&format!("http://127.0.0.1:{}/now.json", self.port)).ok()?;
        if let Some(folder) = frame {
            url.set_query(Some(&frame_query(folder)));
        }
        let request = self.client.get(url).basic_auth("", Some(&self.password));
        let answer = request.send().await.ok()?.error_for_status().ok()?;
        serde_json::from_str(&answer.text().await.ok()?).ok()
    }
}

/// VLC takes a `+` for a plus, not for a space.
fn frame_query(folder: &Path) -> String {
    url::form_urlencoded::Serializer::new(String::new())
        .append_pair("frame", &folder.to_string_lossy())
        .finish()
        .replace('+', "%20")
}

fn same(a: &Path, b: &Path) -> bool {
    path_key(&a.to_string_lossy()) == path_key(&b.to_string_lossy())
}

#[cfg(windows)]
fn seen_by_mpc(told: &Told, file: &Path) -> Seen {
    let ours = told.path.as_deref().is_some_and(|path| same(path, file));
    match told.position_s {
        Some(position) if ours && told.duration_s > 0.0 => Seen::At(Now {
            position_s: position.clamp(0.0, told.duration_s),
            duration_s: told.duration_s,
            paused: told.paused,
        }),
        _ => Seen::Elsewhere,
    }
}

#[cfg(windows)]
fn seen_by_pot(told: pot::Told) -> Seen {
    if !told.ours || told.duration_s <= 0.0 {
        return Seen::Elsewhere;
    }
    Seen::At(Now {
        position_s: told.position_s.clamp(0.0, told.duration_s),
        duration_s: told.duration_s,
        paused: told.paused,
    })
}

fn seen_by_mpv(values: &[Value], file: &Path) -> Seen {
    let [path, position, duration, paused] = values else {
        return Seen::Silent;
    };
    let ours = path
        .as_str()
        .is_some_and(|path| same(Path::new(path), file));
    match (position.as_f64(), duration.as_f64()) {
        (Some(position), Some(duration)) if ours && duration > 0.0 => Seen::At(Now {
            position_s: position.clamp(0.0, duration),
            duration_s: duration,
            paused: paused.as_bool() == Some(true),
        }),
        _ => Seen::Elsewhere,
    }
}

#[cfg(windows)]
async fn connect(address: &str) -> std::io::Result<impl AsyncRead + AsyncWrite + Unpin + use<>> {
    tokio::net::windows::named_pipe::ClientOptions::new().open(address)
}

#[cfg(not(windows))]
async fn connect(address: &str) -> std::io::Result<impl AsyncRead + AsyncWrite + Unpin + use<>> {
    tokio::net::UnixStream::connect(address).await
}

/// The values of some properties, `null` for one it does not have now.
async fn ask_mpv(
    line: impl AsyncRead + AsyncWrite + Unpin,
    names: &[&str],
) -> std::io::Result<Vec<Value>> {
    let ask = |(id, name): (usize, &&str)| json!({ "command": ["get_property", name], "request_id": id + 1 });
    tell_mpv(line, names.iter().enumerate().map(ask).collect()).await
}

/// Sends commands numbered from 1 and waits for all their answers. mpv also tells what happens meanwhile; that is
/// skipped.
async fn tell_mpv(
    line: impl AsyncRead + AsyncWrite + Unpin,
    commands: Vec<Value>,
) -> std::io::Result<Vec<Value>> {
    let mut line = BufReader::new(line);
    for command in &commands {
        line.write_all(format!("{command}\n").as_bytes()).await?;
    }
    line.flush().await?;
    let mut answers = vec![Value::Null; commands.len()];
    let mut open = commands.len();
    let mut text = String::new();
    while open > 0 {
        text.clear();
        if line.read_line(&mut text).await? == 0 {
            return Err(std::io::ErrorKind::UnexpectedEof.into());
        }
        let Ok(mut answer) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let id = answer.get("request_id").and_then(Value::as_u64);
        let slot = id
            .and_then(|id| usize::try_from(id).ok()?.checked_sub(1))
            .and_then(|at| answers.get_mut(at));
        if answer.get("error").is_some()
            && let Some(slot) = slot
        {
            *slot = answer.get_mut("data").map(Value::take).unwrap_or_default();
            open -= 1;
        }
    }
    Ok(answers)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    const FILE: &str = r"D:\Anime\Ñandú & Co\Show - 01 [1080p].mkv";
    #[cfg(not(windows))]
    const FILE: &str = "/anime/Ñandú & Co/Show - 01 [1080p].mkv";

    fn at(position_s: f64, duration_s: f64, paused: bool) -> Seen {
        Seen::At(Now {
            position_s,
            duration_s,
            paused,
        })
    }

    #[test]
    fn vlc_counts_only_while_it_is_on_the_file() {
        let file = Path::new(FILE);
        let uri = Url::from_file_path(file).unwrap().to_string();
        // VLC writes some signs its own way.
        let uri = uri.replace('[', "%5B").replace(']', "%5D");
        let now = |state: &str, uri: &str, length: f64| VlcNow {
            state: state.into(),
            time: Some(30_693_001.0),
            length: Some(length),
            uri: Some(uri.into()),
        };
        assert_eq!(
            now("playing", &uri, 120.0).seen(file),
            at(30.693001, 120.0, false)
        );
        assert_eq!(
            now("paused", &uri, 120.0).seen(file),
            at(30.693001, 120.0, true)
        );
        assert_eq!(now("playing", &uri, 0.0).seen(file), Seen::Elsewhere);
        assert_eq!(now("stopped", &uri, 120.0).seen(file), Seen::Elsewhere);
        let other = uri.replace("01", "02");
        assert_eq!(now("playing", &other, 120.0).seen(file), Seen::Elsewhere);
        let empty: VlcNow = serde_json::from_str(r#"{"state":"stopped"}"#).unwrap();
        assert_eq!(empty.seen(file), Seen::Elsewhere);
    }

    #[test]
    fn a_folder_reaches_vlc_as_it_is() {
        assert_eq!(frame_query(Path::new("/ñ a+b")), "frame=%2F%C3%B1%20a%2Bb");
    }

    #[cfg(windows)]
    #[test]
    fn mpc_counts_only_while_it_is_on_the_file() {
        let file = Path::new(FILE);
        let told = |path: &str, position_s| {
            let mut told = Told::default();
            told.path = Some(path.into());
            (told.duration_s, told.position_s, told.paused) = (120.0, position_s, true);
            told
        };
        assert_eq!(
            seen_by_mpc(&told(FILE, Some(61.5)), file),
            at(61.5, 120.0, true)
        );
        assert_eq!(seen_by_mpc(&told(FILE, None), file), Seen::Elsewhere);
        assert_eq!(
            seen_by_mpc(&told("other.mkv", Some(1.0)), file),
            Seen::Elsewhere
        );
        assert_eq!(seen_by_mpc(&Told::default(), file), Seen::Elsewhere);
    }

    #[cfg(windows)]
    #[test]
    fn potplayer_counts_only_while_it_is_on_the_file() {
        let told = |ours, position_s, duration_s| pot::Told {
            ours,
            position_s,
            duration_s,
            paused: true,
        };
        assert_eq!(seen_by_pot(told(true, 61.5, 120.0)), at(61.5, 120.0, true));
        assert_eq!(
            seen_by_pot(told(true, 121.0, 120.0)),
            at(120.0, 120.0, true)
        );
        assert_eq!(seen_by_pot(told(false, 61.5, 120.0)), Seen::Elsewhere);
        assert_eq!(seen_by_pot(told(true, 0.0, 0.0)), Seen::Elsewhere);
    }

    /// A stand-in for mpv: it answers out of order, and says other things in between.
    #[tokio::test]
    async fn mpv_is_asked_over_its_line() {
        let (ours, theirs) = tokio::io::duplex(4096);
        let player = tokio::spawn(async move {
            let mut line = BufReader::new(theirs);
            let mut asked = Vec::new();
            for _ in 0..4 {
                let mut text = String::new();
                line.read_line(&mut text).await.unwrap();
                asked.push(serde_json::from_str::<Value>(&text).unwrap());
            }
            let mut out =
                String::from("{\"event\":\"property-change\",\"id\":1,\"data\":9}\nnot json\n");
            for ask in asked.iter().rev() {
                let data = match ask["command"][1].as_str().unwrap() {
                    "path" => json!(FILE),
                    "time-pos" => json!(61.5),
                    "duration" => json!(120.0),
                    _ => json!(true),
                };
                let answer =
                    json!({ "data": data, "request_id": ask["request_id"], "error": "success" });
                out.push_str(&format!("{answer}\n"));
            }
            line.write_all(out.as_bytes()).await.unwrap();
        });
        let values = ask_mpv(ours, &["path", "time-pos", "duration", "pause"])
            .await
            .unwrap();
        player.await.unwrap();
        assert_eq!(seen_by_mpv(&values, Path::new(FILE)), at(61.5, 120.0, true));
        // Nothing is open in it.
        let idle = [Value::Null, Value::Null, Value::Null, json!(false)];
        assert_eq!(seen_by_mpv(&idle, Path::new(FILE)), Seen::Elsewhere);
    }
}
