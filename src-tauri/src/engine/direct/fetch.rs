//! One file over HTTPS: what is behind a link, and bringing it here in as many tries as it takes.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;

use reqwest::header::{
    ACCEPT_ENCODING, CONTENT_DISPOSITION, CONTENT_RANGE, CONTENT_TYPE, ETAG, HeaderMap, HeaderName,
    IF_RANGE, LAST_MODIFIED, RANGE, RETRY_AFTER,
};
use reqwest::{Client, Response, StatusCode, redirect};
use tokio::io::AsyncWriteExt;
use tokio::sync::watch;
use url::Url;

use super::link;
use crate::engine::TorrentEngine;
use crate::error::IpcError;
use crate::http_client;
use crate::sources::Bind;

const MAX_REDIRECTS: usize = 5;

/// A host that sends nothing for this long is not going to.
const READ_TIMEOUT: Duration = Duration::from_secs(30);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);

/// The waits between tries that brought nothing. After the last one the download stops on its error, unless it is the
/// connection that is missing.
const BACKOFF: [Duration; 4] = [
    Duration::from_secs(if cfg!(test) { 0 } else { 2 }),
    Duration::from_secs(if cfg!(test) { 0 } else { 5 }),
    Duration::from_secs(if cfg!(test) { 0 } else { 15 }),
    Duration::from_secs(if cfg!(test) { 0 } else { 40 }),
];

/// How often a host that cannot be reached is tried again, once the waits above are used up.
/// ponytail: a fixed wait. Trying at once when Windows says the network is back (`engine/power.rs` hears it) is the
/// upgrade.
const OFFLINE_WAIT: Duration = Duration::from_secs(if cfg!(test) { 0 } else { 60 });

/// The longest a host may ask us to wait before that counts as a refusal.
const MAX_RETRY_AFTER: Duration = Duration::from_secs(120);

/// What one request may take from the speed limit at a time. The limiter refuses more than a second's worth.
const LIMIT_STEP: usize = 16 * 1024;

const WRONG_PART: &str = "host_range";

/// What a host says about a file before it sends it.
#[derive(Debug, Clone)]
pub struct Remote {
    pub name: String,
    pub size: Option<u64>,
    /// The host can send the rest of a file.
    pub resumable: bool,
    /// ETag or Last-Modified.
    pub validator: Option<String>,
}

/// Where a running download is. Written by its task, read by the stats tick.
#[derive(Debug, Default)]
pub struct Live {
    pub done: AtomicU64,
    /// 0 while nobody knows.
    pub total: AtomicU64,
    /// The host cannot be reached, and the next try is waited for.
    pub offline: AtomicBool,
}

impl Live {
    pub fn total(&self) -> Option<i64> {
        match self.total.load(Ordering::Relaxed) {
            0 => None,
            total => Some(total as i64),
        }
    }
}

#[derive(Debug)]
pub struct Job {
    pub url: Url,
    /// Grows while it downloads. What is in it is where the next try continues.
    pub part: PathBuf,
    pub size: Option<u64>,
    pub resumable: bool,
    pub validator: Option<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum End {
    Complete,
    Stopped,
}

/// Why one try ended.
enum Fault {
    /// Another try would end the same way.
    Fatal(IpcError),
    /// Worth another try, after the wait the host asked for.
    Retry(IpcError, Option<Duration>),
    /// No connection to the host. That says nothing about the file, so it is tried for as long as it takes.
    Offline(IpcError),
}

impl From<std::io::Error> for Fault {
    fn from(e: std::io::Error) -> Self {
        Fault::Fatal(IpcError::new("disk_io", e.to_string()))
    }
}

/// `bind` is the adapter that everything has to go through (F33), the questions for the address of a host too.
pub fn client(proxy_url: Option<&str>, bind: Bind) -> Result<Client, IpcError> {
    let http = |e: reqwest::Error| IpcError::new("http", e.without_url().to_string());
    let builder = http_client::builder(proxy_url)
        .map_err(http)?
        // A file that was unpacked on the way has other byte positions than the one on the host.
        .no_gzip()
        .no_brotli()
        .local_address(bind.address())
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(READ_TIMEOUT)
        .redirect(redirect::Policy::custom(|hop| {
            if hop.previous().len() > MAX_REDIRECTS {
                hop.error("too many redirects")
            } else if link::allowed(hop.url()) {
                hop.follow()
            } else {
                hop.error("redirected to a link that is not https")
            }
        }));
    bind.names(builder).build().map_err(http)
}

/// Asks for the first byte only. `HEAD` would be the obvious way, but many hosts refuse it.
pub async fn probe(client: &Client, url: &Url) -> Result<Remote, IpcError> {
    let response =
        send(client, url, Some(0), Some(0), None)
            .await
            .map_err(|fault| match fault {
                Fault::Fatal(e) | Fault::Retry(e, _) | Fault::Offline(e) => e,
            })?;
    let headers = response.headers();
    let partial = response.status() == StatusCode::PARTIAL_CONTENT;
    let content_type = text(headers, CONTENT_TYPE);
    refuse_pages(content_type)?;

    let name = link::file_name(
        text(headers, CONTENT_DISPOSITION),
        &[url, response.url()],
        content_type,
    );
    if name.to_ascii_lowercase().ends_with(".torrent") {
        return Err(IpcError::new(
            "torrent_file",
            "That link is a .torrent file. Save it with your browser, then add it here as a file.",
        ));
    }
    Ok(Remote {
        name,
        size: if partial {
            content_range(headers).and_then(|(_, total)| total)
        } else {
            response.content_length()
        },
        resumable: partial,
        validator: validator(headers),
    })
}

/// Brings the whole file into `job.part`. Returns once it is complete, stopped, or not worth another try.
/// A try that brought something starts the count of failures again. A host that cannot be reached is not counted out:
/// the connection of this computer may be what is missing, and it comes back.
pub async fn download(
    client: &Client,
    job: &Job,
    live: &Live,
    limiter: &TorrentEngine,
    mut stop: watch::Receiver<bool>,
) -> Result<End, IpcError> {
    let mut failures = 0;
    loop {
        let before = live.done.load(Ordering::Relaxed);
        let (error, wait, offline) = match attempt(client, job, live, limiter, &mut stop).await {
            Ok(end) => return Ok(end),
            Err(Fault::Fatal(e)) => return Err(e),
            Err(Fault::Retry(e, wait)) => (e, wait, false),
            Err(Fault::Offline(e)) => (e, None, true),
        };
        if live.done.load(Ordering::Relaxed) > before {
            failures = 0;
        }
        let pause = match BACKOFF.get(failures) {
            Some(pause) => *pause,
            None if offline => OFFLINE_WAIT,
            None => return Err(error),
        };
        failures += 1;
        live.offline.store(offline, Ordering::Relaxed);
        tracing::debug!(error = %error.message, failures, "direct download will try again");
        tokio::select! {
            () = stopped(&mut stop) => return Ok(End::Stopped),
            () = tokio::time::sleep(wait.unwrap_or(pause)) => {}
        }
    }
}

async fn attempt(
    client: &Client,
    job: &Job,
    live: &Live,
    limiter: &TorrentEngine,
    stop: &mut watch::Receiver<bool>,
) -> Result<End, Fault> {
    let mut offset = if job.resumable {
        file_len(&job.part).await
    } else {
        0
    };
    if job.size.is_some_and(|size| offset > size) {
        offset = 0;
    }
    if offset > 0 && job.size == Some(offset) {
        live.done.store(offset, Ordering::Relaxed);
        return Ok(End::Complete);
    }

    let from = (offset > 0).then_some(offset);
    let response = tokio::select! {
        () = stopped(stop) => return Ok(End::Stopped),
        response = send(client, &job.url, from, None, job.validator.as_deref()) => response,
    };
    if let Err(Fault::Retry(e, _)) = &response
        && e.code == WRONG_PART
    {
        // What is here does not belong to the file that is there now.
        let _ = tokio::fs::remove_file(&job.part).await;
    }
    let mut response = response?;
    live.offline.store(false, Ordering::Relaxed);
    refuse_pages(text(response.headers(), CONTENT_TYPE)).map_err(Fault::Fatal)?;

    let total = if response.status() == StatusCode::PARTIAL_CONTENT {
        let range = content_range(response.headers());
        if range.map(|(start, _)| start) != Some(offset) {
            // Not the part that was asked for. Adding it here would break the file.
            let _ = tokio::fs::remove_file(&job.part).await;
            return Err(Fault::Retry(wrong_part(), None));
        }
        let total = range.and_then(|(_, total)| total);
        if let (Some(total), Some(size)) = (total, job.size)
            && total != size
        {
            // The file has another size than when this one was started: it is not the same file any more. A host that
            // gives nothing to tell two versions apart by would have its new end put after the old beginning.
            let _ = tokio::fs::remove_file(&job.part).await;
            return Err(Fault::Retry(wrong_part(), None));
        }
        total
    } else {
        // The whole file: the host cannot continue it, or it is a newer one.
        offset = 0;
        response.content_length()
    };
    live.done.store(offset, Ordering::Relaxed);
    live.total
        .store(total.or(job.size).unwrap_or(0), Ordering::Relaxed);

    let file = tokio::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(offset > 0)
        .truncate(offset == 0)
        .open(&job.part)
        .await?;
    let mut file = tokio::io::BufWriter::with_capacity(256 * 1024, file);
    let received = receive(&mut response, &mut file, live, limiter, stop).await;
    // Also after a lost connection: what came in so far is where the next try continues.
    file.flush().await?;
    if received? == End::Stopped {
        return Ok(End::Stopped);
    }
    file.get_ref().sync_all().await?;
    if total.is_some_and(|total| live.done.load(Ordering::Relaxed) < total) {
        return Err(Fault::Retry(
            IpcError::new("network", "the host ended the connection early"),
            None,
        ));
    }
    Ok(End::Complete)
}

async fn receive(
    response: &mut Response,
    file: &mut tokio::io::BufWriter<tokio::fs::File>,
    live: &Live,
    limiter: &TorrentEngine,
    stop: &mut watch::Receiver<bool>,
) -> Result<End, Fault> {
    loop {
        let chunk = tokio::select! {
            () = stopped(stop) => return Ok(End::Stopped),
            chunk = response.chunk() => chunk.map_err(lost)?,
        };
        let Some(chunk) = chunk else {
            return Ok(End::Complete);
        };
        for part in chunk.chunks(LIMIT_STEP) {
            tokio::select! {
                () = stopped(stop) => return Ok(End::Stopped),
                () = limiter.take_download(part.len()) => {}
            }
            file.write_all(part).await?;
            live.done.fetch_add(part.len() as u64, Ordering::Relaxed);
        }
    }
}

/// One request for the bytes from `from` on, or the whole file. Anything but a file comes back as a fault.
async fn send(
    client: &Client,
    url: &Url,
    from: Option<u64>,
    to: Option<u64>,
    validator: Option<&str>,
) -> Result<Response, Fault> {
    let mut request = client.get(url.clone()).header(ACCEPT_ENCODING, "identity");
    if let Some(from) = from {
        let to = to.map(|to| to.to_string()).unwrap_or_default();
        request = request.header(RANGE, format!("bytes={from}-{to}"));
        if let Some(validator) = validator {
            request = request.header(IF_RANGE, validator);
        }
    }
    let response = request.send().await.map_err(lost)?;
    let status = response.status();
    if matches!(status, StatusCode::OK | StatusCode::PARTIAL_CONTENT) {
        return Ok(response);
    }
    let says = |text: &str| IpcError::new("host_refused", format!("{text} ({})", status.as_u16()));
    Err(match status {
        StatusCode::NOT_FOUND | StatusCode::GONE => {
            Fault::Fatal(says("The file is no longer on the host."))
        }
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
            Fault::Fatal(says("The host does not give this file to everyone."))
        }
        StatusCode::RANGE_NOT_SATISFIABLE => Fault::Retry(wrong_part(), None),
        StatusCode::REQUEST_TIMEOUT | StatusCode::TOO_MANY_REQUESTS => busy(&response, says),
        status if status.is_server_error() => busy(&response, says),
        _ => Fault::Fatal(says("The host refused.")),
    })
}

fn wrong_part() -> IpcError {
    IpcError::new(WRONG_PART, "The file on the host has changed.")
}

fn busy(response: &Response, says: impl Fn(&str) -> IpcError) -> Fault {
    let error = says("The host is busy.");
    // ponytail: only the seconds form. A date in here falls back to our own waits.
    let wait = text(response.headers(), RETRY_AFTER)
        .and_then(|value| value.parse().ok())
        .map(Duration::from_secs);
    match wait {
        Some(wait) if wait > MAX_RETRY_AFTER => Fault::Fatal(error),
        wait => Fault::Retry(error, wait),
    }
}

/// A connection that failed. The address stays out of the message: it can carry a token.
fn lost(e: reqwest::Error) -> Fault {
    let redirect = e.is_redirect();
    let mut cause: &dyn std::error::Error = &e;
    while let Some(next) = cause.source() {
        cause = next;
    }
    let error = IpcError::new("network", format!("No connection to the host: {cause}"));
    if redirect {
        Fault::Fatal(error)
    } else {
        Fault::Offline(error)
    }
}

/// A page with a download button, not the file.
fn refuse_pages(content_type: Option<&str>) -> Result<(), IpcError> {
    let page = content_type.is_some_and(|value| {
        matches!(
            link::mime(value).as_str(),
            "text/html" | "application/xhtml+xml"
        )
    });
    if page {
        return Err(IpcError::new(
            "not_a_file",
            "That link opens a web page, not a file. Use the address of the download button.",
        ));
    }
    Ok(())
}

async fn stopped(stop: &mut watch::Receiver<bool>) {
    // An error means the engine dropped the other end. That is a stop too.
    let _ = stop.wait_for(|stop| *stop).await;
}

pub async fn file_len(path: &Path) -> u64 {
    tokio::fs::metadata(path).await.map_or(0, |meta| meta.len())
}

fn text(headers: &HeaderMap, name: HeaderName) -> Option<&str> {
    headers.get(name).and_then(|value| value.to_str().ok())
}

/// `If-Range` only takes a strong ETag. A weak one says "about the same", which is not enough to continue a file.
fn validator(headers: &HeaderMap) -> Option<String> {
    text(headers, ETAG)
        .filter(|tag| !tag.starts_with("W/"))
        .or_else(|| text(headers, LAST_MODIFIED))
        .map(str::to_string)
}

/// `bytes 500-999/1000` → `(500, Some(1000))`.
fn content_range(headers: &HeaderMap) -> Option<(u64, Option<u64>)> {
    let (range, total) = text(headers, CONTENT_RANGE)?
        .strip_prefix("bytes ")?
        .split_once('/')?;
    let (start, _) = range.split_once('-')?;
    Some((start.trim().parse().ok()?, total.trim().parse().ok()))
}
