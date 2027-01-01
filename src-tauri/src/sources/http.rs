use std::collections::{HashMap, VecDeque};
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use reqwest::Client;
use reqwest::header::{
    ETAG, HeaderMap, IF_MODIFIED_SINCE, IF_NONE_MATCH, LAST_MODIFIED, LOCATION, RETRY_AFTER,
};
use tokio::sync::watch;
use url::Url;

use super::redact;
use crate::error::IpcError;
use crate::http_client;

/// Hard cap on a single response body (search/probe/repo index).
const MAX_BODY_BYTES: usize = 16 * 1024 * 1024;
/// The most answers that are kept, and the most memory for all of them. The one that was used longest ago goes first.
const CACHE_MAX_ENTRIES: usize = 256;
const CACHE_MAX_BYTES: usize = 32 * 1024 * 1024;

/// How many `.torrent` links of sources are remembered. The oldest go first.
const LINKS_MAX: usize = 8192;

/// The longest wait that a host may ask for with `Retry-After` and still get a second try. A longer one is an answer:
/// come back later.
const RETRY_WAIT_MOST: Duration = Duration::from_secs(15);

/// An address that no adapter has: it is kept for examples (RFC 5737). A socket cannot be bound to it, so a client
/// that is made with it sends nothing.
const NOWHERE: IpAddr = IpAddr::V4(Ipv4Addr::new(192, 0, 2, 1));

/// Through which network adapter the requests leave this computer (F93). It is the adapter that downloads are bound
/// to, so a search or a look of the rules does not go out beside the VPN that the torrents go through.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Bind {
    /// No adapter is chosen.
    #[default]
    Free,
    /// The address of the chosen adapter, and the number that the system knows the adapter by. With the number, names
    /// are asked over the adapter too (Windows).
    To(IpAddr, Option<u32>),
    /// An adapter is chosen, and it is not connected: nothing leaves.
    Down,
}

impl Bind {
    /// The address that the sockets of a client leave from. `None` is any address.
    pub fn address(self) -> Option<IpAddr> {
        match self {
            Bind::To(address, _) => Some(address),
            Bind::Free | Bind::Down => None,
        }
    }

    /// Lets a client ask for names the way its requests leave: over the adapter, and of nobody while it is down.
    pub fn names(self, builder: reqwest::ClientBuilder) -> reqwest::ClientBuilder {
        match self {
            Bind::Free | Bind::To(_, None) => builder,
            Bind::To(_, Some(_)) | Bind::Down => builder.dns_resolver(Names(self)),
        }
    }

    /// The addresses of `name`. On Windows over the chosen adapter: the system asks the name servers of any adapter
    /// it likes, also of one beside the VPN.
    async fn look_up(self, name: &str) -> std::io::Result<Vec<IpAddr>> {
        match self {
            #[cfg(windows)]
            Bind::To(address, Some(adapter)) => {
                let v6 = address.is_ipv6();
                // This computer is known without a question, also where the adapter has nobody to ask: a proxy
                // that is written as `localhost` is reached.
                if is_localhost(&name.trim_end_matches('.').to_ascii_lowercase()) {
                    let here = if v6 {
                        IpAddr::V6(std::net::Ipv6Addr::LOCALHOST)
                    } else {
                        IpAddr::V4(Ipv4Addr::LOCALHOST)
                    };
                    return Ok(vec![here]);
                }
                super::names::over_adapter(adapter, name.to_owned(), v6).await
            }
            Bind::Free | Bind::To(..) => Ok(tokio::net::lookup_host((name, 0))
                .await?
                .map(|found| found.ip())
                .collect()),
            // The question to the name server would leave beside the adapter.
            Bind::Down => Err(std::io::Error::other(
                "the network adapter that downloads use is not connected",
            )),
        }
    }

    /// A client of its own for one download from `url` that is not of a source, like a blocklist: out through the
    /// adapter, and refused while it is down. What is on this computer is asked without the proxy and the adapter,
    /// and is not followed to another host.
    pub fn builder_for(
        self,
        proxy_url: Option<&str>,
        url: &Url,
    ) -> Result<reqwest::ClientBuilder, IpcError> {
        let address = self.address_for(proxy_url, url)?;
        let here = is_this_computer(url);
        let builder = http_client::builder(proxy_url.filter(|_| !here))
            .map_err(|e| IpcError::new("proxy_failed", e.to_string()))?
            .local_address(address);
        Ok(if here {
            builder.redirect(stays_here())
        } else {
            self.names(builder)
        })
    }

    /// The address that such a client leaves from. `None` is any address.
    fn address_for(self, proxy_url: Option<&str>, url: &Url) -> Result<Option<IpAddr>, IpcError> {
        match self {
            Bind::Free => Ok(None),
            _ if is_this_computer(url) => Ok(None),
            Bind::To(..) if is_here(proxy_url) => Ok(None),
            Bind::To(address, _) => Ok(Some(address)),
            Bind::Down => Err(adapter_down()),
        }
    }
}

/// Follows a redirect only while it stays on this computer.
fn stays_here() -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(|attempt| {
        if !is_this_computer(attempt.url()) {
            attempt.error("this computer sent the request on to another host")
        } else if attempt.previous().len() > 10 {
            attempt.error("too many redirects")
        } else {
            attempt.follow()
        }
    })
}

fn adapter_down() -> IpcError {
    IpcError::new(
        "vpn_down",
        "The network adapter that downloads use is not connected.",
    )
}

/// What the clients are made from.
#[derive(Default)]
struct Route {
    proxy_url: Option<String>,
    bind: Bind,
}

/// A response body. Shared with the cache, so a repeated search does not copy a whole feed.
pub type Body = Arc<Vec<u8>>;

#[derive(Clone)]
pub struct SourceHttp {
    /// Swappable so F100 can change the proxy without rebuilding rate/ETag caches.
    client: Arc<Mutex<Client>>,
    /// For a host on this computer, like a Jackett that runs here: never bound to an adapter. Nothing leaves the
    /// computer, and Windows refuses a connection to `127.0.0.1` from the address of an adapter.
    local: Arc<Mutex<Client>>,
    route: Arc<Mutex<Route>>,
    /// Whether the adapter that everything leaves through is down ([`Bind::Down`]).
    down: Arc<watch::Sender<bool>>,
    pace: Arc<Mutex<HashMap<String, Pace>>>,
    /// What Enten asks by itself. It lets what the user asked go first ([`SourceHttp::behind_the_user`]).
    behind: bool,
    cache: Arc<Mutex<HashMap<String, Cached>>>,
    /// The `.torrent` links that sources gave, for [`SourceHttp::check_link`].
    links: Arc<Mutex<Links>>,
    /// A proxy is set: it is the proxy that looks names up and connects, not this computer.
    proxied: Arc<AtomicBool>,
    /// Test hook: exact URL → canned response (skips live HTTP).
    #[cfg(test)]
    fixtures: Arc<Mutex<HashMap<String, Fixture>>>,
}

/// The pace of the requests to one host.
#[derive(Default)]
struct Pace {
    /// When the next request may go out. `None` until the first one.
    next_free: Option<Instant>,
    /// How many requests of the user wait for their turn.
    users: u32,
}

/// For each `.torrent` link of a result, the host lists of the sources that gave it.
#[derive(Default)]
struct Links {
    by_url: HashMap<String, Vec<Arc<[String]>>>,
    order: VecDeque<String>,
}

struct Cached {
    body: Body,
    expires: Instant,
    /// When it was stored or served last.
    used: Instant,
    etag: Option<String>,
    last_modified: Option<String>,
}

#[cfg(test)]
#[derive(Clone)]
enum Fixture {
    Body {
        bytes: Vec<u8>,
        etag: Option<String>,
        last_modified: Option<String>,
    },
    NotModified,
    Broken,
}

impl SourceHttp {
    pub fn new() -> Result<Self, IpcError> {
        Self::with_proxy_url(None)
    }

    /// Builds a client; when `proxy_url` is set (socks5 / socks5h / http), all source traffic uses it.
    pub fn with_proxy_url(proxy_url: Option<&str>) -> Result<Self, IpcError> {
        let route = Route {
            proxy_url: proxy_url.map(str::to_owned),
            bind: Bind::Free,
        };
        let (bound, local) = build_clients(&route)?;
        Ok(Self {
            client: Arc::new(Mutex::new(bound)),
            local: Arc::new(Mutex::new(local)),
            route: Arc::new(Mutex::new(route)),
            down: Arc::new(watch::Sender::new(false)),
            pace: Arc::new(Mutex::new(HashMap::new())),
            behind: false,
            cache: Arc::new(Mutex::new(HashMap::new())),
            links: Arc::new(Mutex::new(Links::default())),
            proxied: Arc::new(AtomicBool::new(proxy_url.is_some())),
            #[cfg(test)]
            fixtures: Arc::new(Mutex::new(HashMap::new())),
        })
    }

    /// The current client, proxy and adapter included (F100, F93). Cheap: a `Client` is a handle. For callers with
    /// their own request shape, like AniList's POST. While the adapter is down it cannot send.
    pub fn client(&self) -> Client {
        self.client.lock().clone()
    }

    /// The client for a request to `url`: the one for this computer, or the one for everything that leaves it.
    pub(super) fn client_for(&self, url: &Url) -> Client {
        if is_this_computer(url) {
            self.local.lock().clone()
        } else {
            self.client()
        }
    }

    /// Refuses a request that would leave this computer while the adapter for it is down.
    pub(super) fn may_leave(&self, url: &Url) -> Result<(), IpcError> {
        if self.is_down() && !is_this_computer(url) {
            return Err(adapter_down());
        }
        Ok(())
    }

    /// Whether an adapter is chosen for everything that leaves, and it is not connected.
    pub fn is_down(&self) -> bool {
        *self.down.borrow()
    }

    /// Waits while the adapter is down. At once when it is up, or none is chosen.
    pub async fn until_up(&self) {
        // The sender lives in `self`.
        let _ = self.down.subscribe().wait_for(|down| !*down).await;
    }

    /// Takes over where requests leave. Called at the start and at every look of the VPN guard: a VPN that comes back
    /// often has a new address.
    pub fn bind(&self, bind: Bind) -> Result<(), IpcError> {
        let mut route = self.route.lock();
        if route.bind == bind {
            return Ok(());
        }
        let next = Route {
            proxy_url: route.proxy_url.clone(),
            bind,
        };
        self.take(&mut route, next)
    }

    fn take(&self, route: &mut Route, next: Route) -> Result<(), IpcError> {
        let (bound, local) = build_clients(&next)?;
        *self.client.lock() = bound;
        *self.local.lock() = local;
        self.proxied
            .store(next.proxy_url.is_some(), Ordering::Relaxed);
        let is_down = next.bind == Bind::Down;
        self.down
            .send_if_modified(|down| std::mem::replace(down, is_down) != is_down);
        *route = next;
        Ok(())
    }

    /// The same client for what Enten asks by itself: the looks of the rules, a swap of a stalled download. Its
    /// requests wait while one of the user waits for the same host.
    pub fn behind_the_user(&self) -> Self {
        Self {
            behind: true,
            ..self.clone()
        }
    }

    /// Swaps the HTTP client for a new proxy (F100). Rate limits and ETag cache stay.
    pub fn apply_proxy(&self, proxy_url: Option<&str>) -> Result<(), IpcError> {
        let mut route = self.route.lock();
        let next = Route {
            proxy_url: proxy_url.map(str::to_owned),
            bind: route.bind,
        };
        self.take(&mut route, next)
    }

    /// Remembers that a source with these `hosts` gave these `.torrent` links in its results.
    pub fn note_links<'a>(&self, hosts: &[String], links: impl IntoIterator<Item = &'a str>) {
        let mut links = links
            .into_iter()
            .map(str::trim)
            .filter(|link| !link.is_empty())
            .peekable();
        if links.peek().is_none() {
            return;
        }
        let hosts: Arc<[String]> = hosts.into();
        let mut known = self.links.lock();
        for link in links {
            if let Some(lists) = known.by_url.get_mut(link) {
                if !lists.iter().any(|list| **list == *hosts) {
                    lists.push(Arc::clone(&hosts));
                }
                continue;
            }
            if known.order.len() >= LINKS_MAX
                && let Some(oldest) = known.order.pop_front()
            {
                known.by_url.remove(&oldest);
            }
            known.order.push_back(link.to_string());
            known
                .by_url
                .insert(link.to_string(), vec![Arc::clone(&hosts)]);
        }
    }

    /// Whether the `.torrent` link `raw` may be fetched.
    ///
    /// A link that no source gave was typed or pasted by the user, who may fetch what they like. A link of a source
    /// may lead to the hosts of that source, and to anywhere in the public internet: many feeds keep their files on
    /// another host than the feed. It may not lead into the network of this computer. Every search request is held to
    /// the hosts of its source, and without this a result could still make Enten knock at the router, or at a program
    /// on this PC.
    pub async fn check_link(&self, raw: &str, url: &Url) -> Result<(), IpcError> {
        let Some(lists) = self.links.lock().by_url.get(raw).cloned() else {
            return Ok(());
        };
        if lists.iter().any(|hosts| ensure_allowed(url, hosts).is_ok()) {
            return Ok(());
        }
        // No name is asked for through a proxy, which does that itself. Without one it is asked the way the requests
        // leave: over the adapter, and of nobody while it is down.
        let names = (!self.proxied.load(Ordering::Relaxed)).then(|| self.route.lock().bind);
        if leads_inside(url, names).await {
            return Err(IpcError::new(
                "torrent_url",
                "this link of a source leads into your own network, and the source does not list that host",
            ));
        }
        Ok(())
    }

    #[cfg(test)]
    pub fn set_fixture(&self, url: &str, body: impl Into<Vec<u8>>) {
        self.fixtures.lock().insert(
            url.to_string(),
            Fixture::Body {
                bytes: body.into(),
                etag: None,
                last_modified: None,
            },
        );
    }

    #[cfg(test)]
    pub fn set_fixture_with_validators(
        &self,
        url: &str,
        body: impl Into<Vec<u8>>,
        etag: Option<&str>,
        last_modified: Option<&str>,
    ) {
        self.fixtures.lock().insert(
            url.to_string(),
            Fixture::Body {
                bytes: body.into(),
                etag: etag.map(str::to_string),
                last_modified: last_modified.map(str::to_string),
            },
        );
    }

    #[cfg(test)]
    pub fn set_fixture_broken(&self, url: &str) {
        let broken = Fixture::Broken;
        self.fixtures.lock().insert(url.to_string(), broken);
    }

    #[cfg(test)]
    pub fn set_fixture_not_modified(&self, url: &str) {
        self.fixtures
            .lock()
            .insert(url.to_string(), Fixture::NotModified);
    }

    pub async fn get(
        &self,
        url: &str,
        hosts: &[String],
        rps: f64,
        timeout_ms: u64,
        cache_sec: u64,
    ) -> Result<Body, IpcError> {
        let parsed = Url::parse(url).map_err(|e| IpcError::new("bad_url", e.to_string()))?;
        ensure_allowed(&parsed, hosts)?;
        self.may_leave(&parsed)?;

        #[cfg(test)]
        if let Some(fx) = self.fixtures.lock().get(url).cloned() {
            return self.apply_fixture(url, fx, cache_sec);
        }

        // An answer still in the cache sends nothing, so it neither waits for the rate limit nor uses it up.
        if let Some(body) = self.fresh(url, cache_sec) {
            return Ok(body);
        }
        throttle(&self.pace, &host_key(&parsed), rps, self.behind).await;
        // The same request may have been answered during the wait.
        if let Some(body) = self.fresh(url, cache_sec) {
            return Ok(body);
        }
        let (etag, last_modified, stale_body) = match self.cache.lock().get(url) {
            Some(hit) => (
                hit.etag.clone(),
                hit.last_modified.clone(),
                Some(Arc::clone(&hit.body)),
            ),
            None => (None, None, None),
        };

        let mut current = url.to_string();
        let mut at = parsed.clone();
        let mut redirects = 0u32;
        let mut attempt = 0u32;
        loop {
            attempt += 1;
            // Each hop: a Jackett on this computer can send on to a host that is not.
            self.may_leave(&at)?;
            let mut req = self
                .client_for(&at)
                .get(&current)
                .timeout(Duration::from_millis(timeout_ms.max(1)));
            if let Some(ref tag) = etag {
                req = req.header(IF_NONE_MATCH, tag.as_str());
            }
            if let Some(ref lm) = last_modified {
                req = req.header(IF_MODIFIED_SINCE, lm.as_str());
            }

            let resp = req
                .send()
                .await
                .map_err(|e| IpcError::new("network", redact_reqwest(e)))?;
            let status = resp.status();

            if status.is_redirection() {
                redirects += 1;
                if redirects > 5 {
                    return Err(IpcError::new(
                        "network",
                        format!("too many redirects for {}", redact_url(url)),
                    ));
                }
                let loc = resp
                    .headers()
                    .get(LOCATION)
                    .and_then(|v| v.to_str().ok())
                    .ok_or_else(|| {
                        IpcError::new(
                            "network",
                            format!("redirect without Location for {}", redact_url(&current)),
                        )
                    })?;
                let next = Url::parse(loc)
                    .or_else(|_| Url::parse(&current).and_then(|base| base.join(loc)))
                    .map_err(|e| IpcError::new("bad_url", e.to_string()))?;
                ensure_allowed(&next, hosts)?;
                current = next.to_string();
                at = next;
                attempt = 0;
                continue;
            }

            if status.as_u16() == 304 {
                return self.serve_not_modified(url, stale_body, etag, last_modified, cache_sec);
            }
            if status.as_u16() == 429 || status.is_server_error() {
                if attempt >= 3 {
                    return Err(IpcError::new(
                        "network",
                        format!("HTTP {status} after retries for {}", redact_url(url)),
                    ));
                }
                let backoff = Duration::from_millis(200 * u64::from(attempt) * u64::from(attempt));
                let asked = retry_after(resp.headers());
                if asked.is_some_and(|wait| wait > RETRY_WAIT_MOST) {
                    return Err(IpcError::new(
                        "network",
                        format!(
                            "HTTP {status} for {}: the site asks to wait",
                            redact_url(url)
                        ),
                    ));
                }
                // The second try is a request like any other: it waits for its turn, and so does every other request
                // to this host, which just said that it has too much to do.
                let host =
                    Url::parse(&current).map_or_else(|_| host_key(&parsed), |u| host_key(&u));
                hold(
                    &self.pace,
                    &host,
                    asked.map_or(backoff, |wait| wait.max(backoff)),
                );
                throttle(&self.pace, &host, rps, self.behind).await;
                continue;
            }
            if !status.is_success() {
                return Err(IpcError::new(
                    "network",
                    format!("HTTP {status} for {}", redact_url(url)),
                ));
            }
            ensure_allowed(resp.url(), hosts)?;
            let new_etag = resp
                .headers()
                .get(ETAG)
                .and_then(|v| v.to_str().ok())
                .map(str::to_string);
            let new_lm = resp
                .headers()
                .get(LAST_MODIFIED)
                .and_then(|v| v.to_str().ok())
                .map(str::to_string);
            if let Some(cl) = resp.content_length()
                && cl > MAX_BODY_BYTES as u64
            {
                return Err(IpcError::new(
                    "network",
                    format!(
                        "response larger than {MAX_BODY_BYTES} bytes for {}",
                        redact_url(url)
                    ),
                ));
            }
            let body = Arc::new(read_body_capped(resp).await?);
            self.store_cache(url, Arc::clone(&body), new_etag, new_lm, cache_sec);
            return Ok(body);
        }
    }

    fn fresh(&self, url: &str, cache_sec: u64) -> Option<Body> {
        let now = Instant::now();
        let mut cache = self.cache.lock();
        let hit = cache
            .get_mut(url)
            .filter(|hit| cache_sec > 0 && hit.expires > now)?;
        hit.used = now;
        Some(Arc::clone(&hit.body))
    }

    #[cfg(test)]
    fn apply_fixture(&self, url: &str, fx: Fixture, cache_sec: u64) -> Result<Body, IpcError> {
        match fx {
            Fixture::Body {
                bytes,
                etag,
                last_modified,
            } => {
                let body = Arc::new(bytes);
                self.store_cache(
                    url,
                    Arc::clone(&body),
                    etag,
                    last_modified,
                    cache_sec.max(1),
                );
                Ok(body)
            }
            Fixture::Broken => Err(IpcError::new("network", "HTTP 503")),
            Fixture::NotModified => {
                let (body, etag, lm) = {
                    let cache = self.cache.lock();
                    let hit = cache.get(url).ok_or_else(|| {
                        IpcError::new(
                            "network",
                            format!("HTTP 304 with empty cache for {}", redact_url(url)),
                        )
                    })?;
                    (
                        hit.body.clone(),
                        hit.etag.clone(),
                        hit.last_modified.clone(),
                    )
                };
                self.serve_not_modified(url, Some(body), etag, lm, cache_sec.max(1))
            }
        }
    }

    fn serve_not_modified(
        &self,
        url: &str,
        body: Option<Body>,
        etag: Option<String>,
        last_modified: Option<String>,
        cache_sec: u64,
    ) -> Result<Body, IpcError> {
        let body = body.ok_or_else(|| {
            IpcError::new(
                "network",
                format!("HTTP 304 with empty cache for {}", redact_url(url)),
            )
        })?;
        self.store_cache(
            url,
            Arc::clone(&body),
            etag,
            last_modified,
            cache_sec.max(1),
        );
        Ok(body)
    }

    fn store_cache(
        &self,
        url: &str,
        body: Body,
        etag: Option<String>,
        last_modified: Option<String>,
        cache_sec: u64,
    ) {
        if cache_sec == 0 && etag.is_none() && last_modified.is_none() {
            return;
        }
        let ttl = if cache_sec > 0 { cache_sec } else { 60 };
        let now = Instant::now();
        let mut cache = self.cache.lock();
        cache.remove(url);
        // An answer with an `ETag` stays after its time, to ask "did it change?". So the count alone is no limit on
        // the memory: 256 large pages are hundreds of megabytes.
        let mut bytes: usize = cache.values().map(|kept| kept.body.len()).sum();
        while cache.len() >= CACHE_MAX_ENTRIES || bytes + body.len() > CACHE_MAX_BYTES {
            // ponytail: a look at every entry for each one that goes. Fine for 256; an ordered list is the upgrade.
            let oldest = cache.iter().min_by_key(|(_, kept)| kept.used);
            let Some(key) = oldest.map(|(key, _)| key.clone()) else {
                break;
            };
            if let Some(gone) = cache.remove(&key) {
                bytes -= gone.body.len();
            }
        }
        cache.insert(
            url.to_string(),
            Cached {
                body,
                expires: now + Duration::from_secs(ttl),
                used: now,
                etag,
                last_modified,
            },
        );
    }
}

async fn read_body_capped(mut resp: reqwest::Response) -> Result<Vec<u8>, IpcError> {
    let mut body = Vec::new();
    loop {
        let chunk = resp
            .chunk()
            .await
            .map_err(|e| IpcError::new("network", redact_reqwest(e)))?;
        let Some(chunk) = chunk else {
            break;
        };
        if body.len().saturating_add(chunk.len()) > MAX_BODY_BYTES {
            return Err(IpcError::new(
                "network",
                format!("response larger than {MAX_BODY_BYTES} bytes"),
            ));
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

/// The client for what leaves this computer, and the one for what stays on it.
fn build_clients(route: &Route) -> Result<(Client, Client), IpcError> {
    let proxy = route.proxy_url.as_deref();
    let address = match route.bind {
        Bind::Free => None,
        Bind::To(..) if is_here(proxy) => None,
        Bind::To(address, _) => Some(address),
        Bind::Down => Some(NOWHERE),
    };
    // What is on this computer is asked without the proxy: one that is elsewhere cannot reach it, and the way to that
    // proxy would be a way out beside the adapter.
    Ok((
        build_client(proxy, address, route.bind)?,
        build_client(None, None, Bind::Free)?,
    ))
}

/// `names` says who is asked for the address of a host.
fn build_client(
    proxy_url: Option<&str>,
    address: Option<IpAddr>,
    names: Bind,
) -> Result<Client, IpcError> {
    // Manual redirects in `get` so every hop is allowlist + scheme checked.
    let builder = http_client::builder(proxy_url)
        .map_err(|e| IpcError::new("proxy_failed", e.to_string()))?
        .local_address(address)
        .redirect(reqwest::redirect::Policy::none());
    names
        .names(builder)
        .build()
        .map_err(|e| IpcError::new("http", e.to_string()))
}

/// Asks for the address of a host the way a [`Bind`] says.
struct Names(Bind);

impl reqwest::dns::Resolve for Names {
    fn resolve(&self, name: reqwest::dns::Name) -> reqwest::dns::Resolving {
        let bind = self.0;
        Box::pin(async move {
            let found = bind.look_up(name.as_str()).await?;
            let found = found.into_iter().map(|ip| SocketAddr::new(ip, 0));
            Ok(Box::new(found) as reqwest::dns::Addrs)
        })
    }
}

/// Whether the proxy is on this computer. It is reached from this computer then, without the adapter: where it sends
/// things on is its own matter.
fn is_here(proxy_url: Option<&str>) -> bool {
    proxy_url
        .and_then(|proxy| Url::parse(proxy).ok())
        .is_some_and(|proxy| is_this_computer(&proxy))
}

/// Whether a request to `url` stays on this computer.
fn is_this_computer(url: &Url) -> bool {
    match url.host() {
        Some(url::Host::Ipv4(address)) => address.is_loopback(),
        Some(url::Host::Ipv6(address)) => address.is_loopback(),
        Some(url::Host::Domain(name)) => {
            let name = name.trim_end_matches('.').to_ascii_lowercase();
            // In an address that is not of the web, like `socks5://127.0.0.1`, the number comes as a name.
            let number = name.parse::<IpAddr>();
            number.is_ok_and(|address| address.is_loopback()) || is_localhost(&name)
        }
        None => false,
    }
}

/// Whether `name`, in small letters and without a dot at its end, is a name of this computer.
fn is_localhost(name: &str) -> bool {
    name == "localhost" || name.ends_with(".localhost")
}

/// The error and every cause under it ("error sending request for url (…): … dns error: No such host is known"):
/// reqwest's own text stops at the first, which says nothing of why. Shown whole under the sheet's *Details*.
fn redact_reqwest(err: reqwest::Error) -> String {
    let mut msg = err.to_string();
    let mut cause = std::error::Error::source(&err);
    while let Some(inner) = cause {
        let text = inner.to_string();
        if !msg.ends_with(&text) {
            msg.push_str(": ");
            msg.push_str(&text);
        }
        cause = inner.source();
    }
    if let Some(url) = err.url() {
        let raw = url.as_str();
        msg = msg.replace(raw, &redact_url(raw));
    }
    msg
}

/// A URL as an error may show it.
fn redact_url(url: &str) -> String {
    redact::redact_url(url, "***")
}

/// The host as allowlists and rate limits name it: with the port when it is not the scheme's own.
pub fn host_key(url: &Url) -> String {
    let host = url.host_str().unwrap_or("");
    match url.port() {
        Some(p) => format!("{host}:{p}"),
        None => host.to_string(),
    }
}

pub fn ensure_allowed(url: &Url, hosts: &[String]) -> Result<(), IpcError> {
    if url.scheme() != "http" && url.scheme() != "https" {
        return Err(IpcError::new(
            "network_denied",
            format!("scheme `{}` is not allowed (http/https only)", url.scheme()),
        ));
    }
    let key = host_key(url);
    let host_only = url.host_str().unwrap_or("");
    let ok = hosts.iter().any(|h| host_matches(h, &key, host_only));
    if ok {
        Ok(())
    } else {
        Err(IpcError::new(
            "network_denied",
            format!("host `{key}` is not on the source allowlist"),
        ))
    }
}

/// Whether an address is in this computer or its own network. With `names`, a name is asked for its addresses, the
/// way that says: a name of the public internet can point at `192.168.1.1` as well.
async fn leads_inside(url: &Url, names: Option<Bind>) -> bool {
    let name = match url.host() {
        Some(url::Host::Ipv4(ip)) => return !is_public(IpAddr::V4(ip)),
        Some(url::Host::Ipv6(ip)) => return !is_public(IpAddr::V6(ip)),
        Some(url::Host::Domain(name)) => name.trim_end_matches('.').to_ascii_lowercase(),
        None => return true,
    };
    let local = [".localhost", ".local", ".lan", ".internal", ".home.arpa"];
    // A name without a dot is one of this network: `localhost`, `router`, `nas`.
    if !name.contains('.') || local.iter().any(|end| name.ends_with(end)) {
        return true;
    }
    let Some(names) = names else {
        return false;
    };
    match tokio::time::timeout(Duration::from_secs(5), names.look_up(&name)).await {
        Ok(Ok(found)) => found.into_iter().any(|ip| !is_public(ip)),
        // A name that nobody knows: the request fails by itself.
        _ => false,
    }
}

/// Not this computer, not a private network, not an address that is only valid on the link.
fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            let [first, second, ..] = ip.octets();
            // 100.64.0.0/10 is shared between a provider and its customers, and what Tailscale gives out.
            let shared = first == 100 && (64..128).contains(&second);
            !(first == 0
                || shared
                || ip.is_private()
                || ip.is_loopback()
                || ip.is_link_local()
                || ip.is_broadcast()
                || ip.is_multicast())
        }
        IpAddr::V6(ip) => match ip.to_ipv4_mapped() {
            Some(inner) => is_public(IpAddr::V4(inner)),
            None => {
                let first = ip.segments()[0];
                let unique_local = first & 0xfe00 == 0xfc00;
                let link_local = first & 0xffc0 == 0xfe80;
                !(unique_local
                    || link_local
                    || ip.is_loopback()
                    || ip.is_unspecified()
                    || ip.is_multicast())
            }
        },
    }
}

fn host_matches(rule: &str, key: &str, host_only: &str) -> bool {
    if rule == key || rule == host_only {
        return true;
    }
    if let Some(rest) = rule.strip_prefix("*.") {
        return host_only == rest
            || host_only
                .strip_suffix(rest)
                .is_some_and(|prefix| prefix.ends_with('.'));
    }
    false
}

/// `Retry-After` in seconds. The form with a date is rare, and is treated as none.
fn retry_after(headers: &HeaderMap) -> Option<Duration> {
    let seconds = headers
        .get(RETRY_AFTER)?
        .to_str()
        .ok()?
        .trim()
        .parse()
        .ok()?;
    Some(Duration::from_secs(seconds))
}

/// No request to `host` goes out for `wait`.
fn hold(map: &Mutex<HashMap<String, Pace>>, host: &str, wait: Duration) {
    let until = Instant::now() + wait;
    let mut paces = map.lock();
    let pace = paces.entry(host.to_string()).or_default();
    pace.next_free = Some(pace.next_free.map_or(until, |free| free.max(until)));
}

/// A request of the user that waits for its turn. It is counted until it goes out or is dropped.
struct Waiting<'a> {
    map: &'a Mutex<HashMap<String, Pace>>,
    host: &'a str,
}

impl<'a> Waiting<'a> {
    fn new(map: &'a Mutex<HashMap<String, Pace>>, host: &'a str) -> Self {
        map.lock().entry(host.to_string()).or_default().users += 1;
        Self { map, host }
    }
}

impl Drop for Waiting<'_> {
    fn drop(&mut self) {
        if let Some(pace) = self.map.lock().get_mut(self.host) {
            pace.users = pace.users.saturating_sub(1);
        }
    }
}

/// Waits until a request to `host` may go out, at most `rps` of them in a second.
///
/// Nobody holds a place in a line: who waits looks again when the host is free, and the first one takes the turn. So
/// a request that was dropped meanwhile (the user typed on) costs nothing. A request of Enten itself (`behind`) lets
/// every waiting request of the user go first: after a long pause the rules ask many pages of one site, and a search
/// would be answered after all of them.
async fn throttle(map: &Mutex<HashMap<String, Pace>>, host: &str, rps: f64, behind: bool) {
    let gap = if rps <= 0.0 {
        Duration::from_secs(1)
    } else {
        Duration::from_secs_f64(1.0 / rps)
    };
    let _waiting = (!behind).then(|| Waiting::new(map, host));
    loop {
        let wait = {
            let mut paces = map.lock();
            let pace = paces.entry(host.to_string()).or_default();
            let now = Instant::now();
            let free = pace.next_free.unwrap_or(now);
            if free > now {
                free - now
            } else if behind && pace.users > 0 {
                // The turn is the user's. A short look later: their request takes it at once.
                gap.min(Duration::from_millis(50))
            } else {
                pace.next_free = Some(now + gap);
                return;
            }
        };
        tokio::time::sleep(wait).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn may_fetch(http: &SourceHttp, link: &str) -> bool {
        let url = Url::parse(link).unwrap();
        http.check_link(link, &url).await.is_ok()
    }

    /// Takes one connection, answers it, and says from which address it came.
    async fn one_visitor(listener: tokio::net::TcpListener) -> IpAddr {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let (mut socket, from) = listener.accept().await.unwrap();
        let mut request = vec![0; 4096];
        let _ = socket.read(&mut request).await.unwrap();
        socket
            .write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 0\r\nconnection: close\r\n\r\n")
            .await
            .unwrap();
        from.ip()
    }

    // macOS has only 127.0.0.1 of them.
    #[cfg(not(target_os = "macos"))]
    #[tokio::test]
    async fn requests_leave_from_the_address_of_the_adapter() {
        let http = SourceHttp::new().unwrap();
        // The whole of 127/8 is this computer, so this "adapter" is there on every machine.
        let adapter = IpAddr::V4(Ipv4Addr::new(127, 0, 0, 2));
        http.bind(Bind::To(adapter, None)).unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let asked = http.client().get(&url).send();
        let (from, answer) = tokio::join!(one_visitor(listener), asked);
        answer.unwrap();
        assert_eq!(from, adapter);
    }

    #[tokio::test]
    async fn nothing_leaves_while_the_adapter_is_down() {
        let http = SourceHttp::new().unwrap();
        let hosts = vec!["feed.example".to_string(), "127.0.0.1".to_string()];
        let (feed, jackett) = ("https://feed.example/rss", "http://127.0.0.1/rss");
        http.set_fixture(feed, b"feed");
        http.set_fixture(jackett, b"jackett");
        http.bind(Bind::Down).unwrap();
        assert!(http.is_down());
        let refused = http.get(feed, &hosts, 10.0, 1000, 0).await.unwrap_err();
        assert_eq!(refused.code, "vpn_down");
        // A Jackett on this computer is not outside.
        let here = http.get(jackett, &hosts, 10.0, 1000, 0).await.unwrap();
        assert_eq!(*here, b"jackett");

        // Who takes the client itself cannot send with it: not to a listener that is there, and not to a name,
        // which is not even asked for.
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        assert!(http.client().get(&url).send().await.is_err());
        let named = http.client().get("http://feed.example/").send().await;
        let why = format!("{:?}", named.unwrap_err());
        assert!(why.contains("not connected"), "{why}");

        // The looks of the rules wait here, until the adapter is back or none is chosen.
        let soon = Duration::from_millis(50);
        assert!(tokio::time::timeout(soon, http.until_up()).await.is_err());
        http.bind(Bind::Free).unwrap();
        tokio::time::timeout(soon, http.until_up()).await.unwrap();
        assert!(!http.is_down());
        assert_eq!(
            *http.get(feed, &hosts, 10.0, 1000, 0).await.unwrap(),
            b"feed"
        );
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn names_are_asked_over_the_adapter() {
        let http = SourceHttp::new().unwrap();
        let from = IpAddr::V4(Ipv4Addr::new(127, 0, 0, 2));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!(
            "http://localhost:{}/",
            listener.local_addr().unwrap().port()
        );
        // An adapter that is gone: the system is not asked beside it, which would say that no such host is known.
        http.bind(Bind::To(from, Some(u32::MAX))).unwrap();
        let gone = http.client().get("http://feed.example/").send().await;
        let gone = gone.unwrap_err();
        assert!(format!("{gone:?}").contains("not there"), "{gone:?}");
        // The link of a source that may lead inside is not asked for beside it either.
        let link = Url::parse("https://feed.example/a.torrent").unwrap();
        assert!(!leads_inside(&link, Some(Bind::To(from, Some(u32::MAX)))).await);
        assert!(!leads_inside(&link, Some(Bind::Down)).await);

        // This computer needs no question, so it is found where the adapter has nobody to ask.
        let asked = http.client().get(&url).send();
        let (seen, answer) = tokio::join!(one_visitor(listener), asked);
        answer.unwrap();
        assert_eq!(seen, from);
    }

    #[cfg(windows)]
    #[tokio::test]
    #[ignore = "asks the internet; run by hand"]
    async fn a_page_of_the_internet_is_read_through_the_adapter() {
        let adapter = if_addrs::get_if_addrs()
            .unwrap()
            .into_iter()
            .filter(|adapter| adapter.ip().is_ipv4() && !adapter.is_loopback())
            .find(|adapter| adapter.index == super::super::names::with_name_servers())
            .expect("an adapter with a name server");
        let http = SourceHttp::new().unwrap();
        http.bind(Bind::To(adapter.ip(), adapter.index)).unwrap();
        let answer = http.client().get("https://example.org/").send().await;
        assert!(answer.unwrap().status().is_success());
    }

    #[tokio::test]
    async fn what_is_on_this_computer_is_asked_without_the_proxy() {
        // No proxy is there: through it, the request would not arrive.
        let http = SourceHttp::with_proxy_url(Some("http://192.0.2.7:3128")).unwrap();
        http.bind(Bind::Down).unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = Url::parse(&format!("http://{}/", listener.local_addr().unwrap())).unwrap();
        let asked = http.client_for(&url).get(url.clone()).send();
        let both = async { tokio::join!(one_visitor(listener), asked) };
        let (from, answer) = tokio::time::timeout(Duration::from_secs(5), both)
            .await
            .unwrap();
        answer.unwrap();
        assert!(from.is_loopback());
    }

    #[tokio::test]
    async fn a_proxy_on_this_computer_is_reached_without_the_adapter() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let proxy = format!("http://{}", listener.local_addr().unwrap());
        let http = SourceHttp::with_proxy_url(Some(&proxy)).unwrap();
        // No adapter has this address: bound to it, nothing would arrive.
        let adapter = IpAddr::V4(Ipv4Addr::new(192, 0, 2, 7));
        http.bind(Bind::To(adapter, None)).unwrap();
        let asked = http.client().get("http://feed.example/a").send();
        let (from, answer) = tokio::join!(one_visitor(listener), asked);
        answer.unwrap();
        assert!(from.is_loopback());
    }

    #[test]
    fn a_download_of_its_own_leaves_through_the_adapter_too() {
        let adapter = IpAddr::V4(Ipv4Addr::new(10, 8, 0, 2));
        let (list, here) = (
            Url::parse("https://lists.example/level1.gz").unwrap(),
            Url::parse("http://localhost:8080/mine.p2p").unwrap(),
        );
        let local_proxy = Some("socks5://127.0.0.1:1080");
        assert_eq!(Bind::Free.address_for(None, &list).unwrap(), None);
        assert_eq!(
            Bind::To(adapter, None).address_for(None, &list).unwrap(),
            Some(adapter)
        );
        let far_proxy = Some("http://proxy.example:3128");
        assert_eq!(
            Bind::To(adapter, None)
                .address_for(far_proxy, &list)
                .unwrap(),
            Some(adapter)
        );
        // What stays on this computer, and a proxy on it, are reached without the adapter.
        assert_eq!(
            Bind::To(adapter, None).address_for(None, &here).unwrap(),
            None
        );
        assert_eq!(
            Bind::To(adapter, None)
                .address_for(local_proxy, &list)
                .unwrap(),
            None
        );
        // Down: nothing leaves, also not to a proxy on this computer.
        assert_eq!(
            Bind::Down.address_for(None, &list).unwrap_err().code,
            "vpn_down"
        );
        assert_eq!(
            Bind::Down.address_for(local_proxy, &list).unwrap_err().code,
            "vpn_down"
        );
        assert_eq!(Bind::Down.address_for(None, &here).unwrap(), None);
    }

    #[test]
    fn this_computer_is_known_by_its_addresses_and_its_name() {
        let here = |url: &str| is_this_computer(&Url::parse(url).unwrap());
        assert!(here("http://127.0.0.1:9117/a") && here("http://127.8.8.8/"));
        assert!(here("http://[::1]:8080/") && here("http://localhost:9696/"));
        assert!(here("http://jackett.localhost/") && here("socks5://LOCALHOST.:1080"));
        assert!(!here("http://192.168.1.10/") && !here("https://feed.example/"));
        assert!(!here("http://localhost.example/"));
        // The proxy of a VPN or Tor client on this computer.
        assert!(here("socks5://127.0.0.1:1080") && here("socks5h://me:pw@127.0.0.1:9050"));
        assert!(!here("socks5://10.0.0.1:1080"));
    }

    #[tokio::test]
    async fn a_link_of_a_source_does_not_lead_into_your_network() {
        let http = SourceHttp::new().unwrap();
        let hosts = vec!["feed.example".to_string()];
        let inside = [
            "http://192.168.1.1/admin.torrent",
            "http://127.0.0.1:8080/a.torrent",
            "http://10.0.0.7/a.torrent",
            "http://169.254.169.254/latest",
            "http://100.100.1.2/a.torrent",
            "http://[::1]/a.torrent",
            "http://[fd00::1]/a.torrent",
            "http://[::ffff:192.168.0.1]/a.torrent",
            "http://localhost:9117/a.torrent",
            "http://router/a.torrent",
            "http://nas.local/a.torrent",
        ];
        http.note_links(&hosts, inside);
        for link in inside {
            assert!(!may_fetch(&http, link).await, "{link}");
        }
        // The file of a feed is often on another host of the public internet.
        let outside = "https://8.8.8.8/a.torrent";
        http.note_links(&hosts, [outside]);
        assert!(may_fetch(&http, outside).await);
    }

    #[tokio::test]
    async fn a_source_may_link_to_its_own_hosts_and_you_to_anything() {
        let http = SourceHttp::new().unwrap();
        // Jackett on this computer: its host is in the list that the user saw and accepted.
        let jackett = vec!["127.0.0.1:9117".to_string()];
        let own = "http://127.0.0.1:9117/dl/a.torrent";
        http.note_links(&jackett, [own]);
        assert!(may_fetch(&http, own).await);
        // Another source gave the same link and does not list the host: one that does is enough.
        http.note_links(&["feed.example".to_string()], [own]);
        assert!(may_fetch(&http, own).await);
        // No source gave this one, so the user pasted it.
        assert!(may_fetch(&http, "http://192.168.1.20/mine.torrent").await);
    }

    #[test]
    fn the_oldest_links_are_forgotten_first() {
        let http = SourceHttp::new().unwrap();
        let hosts = vec!["feed.example".to_string()];
        let links: Vec<String> = (0..=LINKS_MAX)
            .map(|n| format!("http://10.0.0.1/{n}.torrent"))
            .collect();
        http.note_links(&hosts, links.iter().map(String::as_str));
        let known = http.links.lock();
        assert_eq!(known.by_url.len(), LINKS_MAX);
        assert_eq!(known.order.len(), LINKS_MAX);
        assert!(!known.by_url.contains_key(&links[0]));
        assert!(known.by_url.contains_key(&links[LINKS_MAX]));
    }

    #[tokio::test]
    async fn a_request_that_was_dropped_holds_no_turn() {
        let paces = Mutex::new(HashMap::new());
        // Five in a second. The first goes out at once.
        throttle(&paces, "example.com", 5.0, false).await;
        // Six searches that the user typed over: each waited a moment and was dropped.
        for _ in 0..6 {
            let dropped = throttle(&paces, "example.com", 5.0, false);
            assert!(
                tokio::time::timeout(Duration::from_millis(5), dropped)
                    .await
                    .is_err()
            );
        }
        assert_eq!(paces.lock()["example.com"].users, 0);
        let began = Instant::now();
        throttle(&paces, "example.com", 5.0, false).await;
        // The next turn, not the seventh.
        assert!(
            began.elapsed() < Duration::from_millis(400),
            "{:?}",
            began.elapsed()
        );
    }

    #[tokio::test]
    async fn the_user_goes_before_what_enten_asks_by_itself() {
        let paces = Arc::new(Mutex::new(HashMap::new()));
        let order = Arc::new(Mutex::new(Vec::new()));
        throttle(&paces, "example.com", 5.0, false).await;
        let mut running = tokio::task::JoinSet::new();
        // Three looks of the rules wait first, then the search comes.
        for who in ["rules", "rules", "rules", "user"] {
            let (paces, order) = (Arc::clone(&paces), Arc::clone(&order));
            running.spawn(async move {
                throttle(&paces, "example.com", 5.0, who == "rules").await;
                order.lock().push(who);
            });
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        while running.join_next().await.is_some() {}
        assert_eq!(*order.lock(), ["user", "rules", "rules", "rules"]);
    }

    #[tokio::test]
    async fn a_host_that_asks_to_wait_is_left_alone_by_everyone() {
        let paces = Mutex::new(HashMap::new());
        hold(&paces, "example.com", Duration::from_millis(300));
        let began = Instant::now();
        throttle(&paces, "example.com", 100.0, false).await;
        assert!(
            began.elapsed() >= Duration::from_millis(290),
            "{:?}",
            began.elapsed()
        );
        // Another host does not wait.
        let began = Instant::now();
        throttle(&paces, "other.example", 100.0, false).await;
        assert!(began.elapsed() < Duration::from_millis(100));

        let mut headers = HeaderMap::new();
        assert_eq!(retry_after(&headers), None);
        headers.insert(RETRY_AFTER, "7".parse().unwrap());
        assert_eq!(retry_after(&headers), Some(Duration::from_secs(7)));
        headers.insert(
            RETRY_AFTER,
            "Wed, 21 Oct 2026 07:28:00 GMT".parse().unwrap(),
        );
        assert_eq!(retry_after(&headers), None);
    }

    #[test]
    fn the_answers_kept_have_a_limit_in_bytes_and_the_one_used_longest_ago_goes() {
        let http = SourceHttp::new().unwrap();
        let large = || Arc::new(vec![0u8; CACHE_MAX_BYTES / 3 + 1]);
        for name in ["a", "b", "c"] {
            // Each with an `ETag`, so it would stay after its time.
            http.store_cache(name, large(), Some("tag".into()), None, 60);
            std::thread::sleep(Duration::from_millis(2));
            // `a` is asked for again, so it is the one in use.
            assert!(http.fresh("a", 60).is_some());
            std::thread::sleep(Duration::from_millis(2));
        }
        let cache = http.cache.lock();
        let kept: usize = cache.values().map(|kept| kept.body.len()).sum();
        assert!(kept <= CACHE_MAX_BYTES);
        assert!(cache.contains_key("a") && cache.contains_key("c"));
        assert!(!cache.contains_key("b"));
    }

    #[test]
    fn no_more_answers_are_kept_than_the_limit() {
        let http = SourceHttp::new().unwrap();
        for n in 0..CACHE_MAX_ENTRIES + 10 {
            http.store_cache(&format!("u{n}"), Arc::new(vec![0u8; 8]), None, None, 60);
        }
        assert_eq!(http.cache.lock().len(), CACHE_MAX_ENTRIES);
    }

    #[tokio::test]
    async fn fixture_304_serves_cached_body() {
        let http = SourceHttp::new().unwrap();
        let url = "https://example.com/feed.xml";
        let hosts = vec!["example.com".into()];
        http.set_fixture_with_validators(
            url,
            b"v1",
            Some("\"abc\""),
            Some("Wed, 01 Jan 2025 00:00:00 GMT"),
        );
        let first = http.get(url, &hosts, 10.0, 1000, 1).await.unwrap();
        assert_eq!(*first, b"v1");
        http.set_fixture_not_modified(url);
        let second = http.get(url, &hosts, 10.0, 1000, 0).await.unwrap();
        assert_eq!(*second, b"v1");
    }

    #[tokio::test]
    async fn a_cached_answer_does_not_wait_for_the_rate_limit() {
        let http = SourceHttp::new().unwrap();
        let url = "https://example.com/feed.xml";
        let hosts = vec!["example.com".into()];
        http.store_cache(url, Arc::new(b"v1".to_vec()), None, None, 60);
        // The next request to this host may go out in ten minutes.
        throttle(&http.pace, "example.com", 1.0 / 600.0, false).await;
        let cached = http.get(url, &hosts, 1.0, 1000, 60);
        let body = tokio::time::timeout(Duration::from_secs(5), cached)
            .await
            .expect("answered from the cache")
            .unwrap();
        assert_eq!(*body, b"v1");
    }

    #[test]
    fn scheme_denied() {
        let url = Url::parse("file:///tmp/x").unwrap();
        let err = ensure_allowed(&url, &["tmp".into()]).unwrap_err();
        assert_eq!(err.code, "network_denied");
    }

    #[test]
    fn private_ip_requires_exact_allowlist_entry() {
        let url = Url::parse("http://192.168.1.20:9696/api").unwrap();
        // Redirect/hop to LAN is denied unless the IP (or host:port) is allowlisted — Torznab LAN stays opt-in.
        assert_eq!(
            ensure_allowed(&url, &["nyaa.si".into()]).unwrap_err().code,
            "network_denied"
        );
        assert!(ensure_allowed(&url, &["192.168.1.20:9696".into()]).is_ok());
    }
}
