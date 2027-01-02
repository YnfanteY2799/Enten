//! F93 VPN guard: bind to a chosen interface and pause transfers when it drops.

use std::collections::HashSet;
use std::net::IpAddr;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{LazyLock, Mutex, PoisonError};
use std::time::{Duration, Instant};

use serde::Serialize;
use tokio::sync::watch;

use crate::clock::now_ms;
use crate::settings::Downloads;
use crate::sources::Bind;

/// One network adapter for the Settings bind picker.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetInterface {
    pub name: String,
    pub label: String,
    pub up: bool,
    pub vpn_likely: bool,
}

/// Snapshot returned by `net_guard_status`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GuardStatus {
    pub enabled: bool,
    pub iface: Option<String>,
    pub up: bool,
    pub holding: bool,
    pub since: i64,
}

/// What the tray says of the guard, in the words of `desktop/words.rs`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GuardSays {
    Off,
    Holding,
    Up,
    Down,
}

/// In-memory guard. Tracks which torrents it paused so user Pause is preserved.
#[derive(Debug, Default)]
pub struct VpnGuard {
    holding: bool,
    /// When the hold began, 0 while there is none.
    since_ms: i64,
    /// Torrent ids the guard paused (backend only; DB state left alone).
    held_ids: HashSet<i64>,
    last_up: bool,
}

impl VpnGuard {
    pub fn status(&self, downloads: &Downloads) -> GuardStatus {
        GuardStatus {
            enabled: downloads.guard_enabled(),
            iface: downloads.bound_interface().map(str::to_owned),
            up: self.last_up,
            holding: self.holding,
            since: self.since_ms,
        }
    }

    pub fn is_holding(&self) -> bool {
        self.holding
    }

    pub fn link_up(&self) -> bool {
        self.last_up
    }

    pub fn held_ids(&self) -> &HashSet<i64> {
        &self.held_ids
    }

    pub fn remember_held(&mut self, id: i64) {
        self.held_ids.insert(id);
    }

    pub fn forget_held(&mut self, id: i64) {
        self.held_ids.remove(&id);
    }

    pub fn take_held(&mut self) -> HashSet<i64> {
        std::mem::take(&mut self.held_ids)
    }

    /// Recomputes hold from settings + whether the bound interface is up.
    /// Returns `Some(holding)` when the hold flag flipped.
    pub fn observe(&mut self, downloads: &Downloads, iface_up: bool) -> Option<bool> {
        self.last_up = iface_up;
        // Missing or down: hold. `guardBlockStart` covers launch; runtime drops always hold.
        let should_hold = downloads.guard_enabled() && !iface_up;
        if should_hold == self.holding {
            return None;
        }
        self.holding = should_hold;
        self.since_ms = if should_hold { now_ms() } else { 0 };
        Some(should_hold)
    }
}

/// Where searches and the looks of the rules leave: through the adapter that downloads are bound to, like them.
pub fn bind_of(downloads: &Downloads) -> Bind {
    match downloads.bound_interface() {
        None => Bind::Free,
        Some(name) => adapter_id(name)
            .and_then(|adapter| Some(Bind::To(adapter.ip()?, adapter.index)))
            .unwrap_or(Bind::Down),
    }
}

/// Whether downloads are bound to an adapter.
static BOUND: LazyLock<watch::Sender<bool>> = LazyLock::new(|| watch::Sender::new(false));

/// Takes over whether the settings bind downloads to an adapter. The guard step says it at every look.
pub fn set_bound(on: bool) {
    BOUND.send_if_modified(|bound| std::mem::replace(bound, on) != on);
}

/// Waits while downloads are bound to no adapter: there is none to lose then, and none to come back. At once when
/// they are bound.
///
/// Trap: only the settings bind one, and whoever saves them runs the guard step. A loop that waits here sees nothing
/// else.
pub async fn bound() {
    until_bound(BOUND.subscribe()).await;
}

async fn until_bound(mut bound: watch::Receiver<bool>) {
    // The sender lives as long as the app.
    let _ = bound.wait_for(|on| *on).await;
}

/// Lists adapters for the bind picker. `vpnLikely` is a name heuristic only.
pub fn list_interfaces() -> Vec<NetInterface> {
    let mut out: Vec<NetInterface> = Vec::new();
    // One row per address: an adapter with two is listed once.
    for iface in if_addrs::get_if_addrs().unwrap_or_default() {
        if iface.is_loopback() || out.iter().any(|row| row.name == iface.name) {
            continue;
        }
        out.push(NetInterface {
            label: iface.name.clone(),
            vpn_likely: vpn_likely(&iface.name),
            name: iface.name,
            up: true,
        });
    }
    out.sort_by_cached_key(|row| row.name.to_ascii_lowercase());
    out
}

/// Whether the named interface is currently present (and thus "up" for the guard).
pub fn interface_up(name: &str) -> bool {
    adapter_id(name).is_some()
}

/// What the session is bound to. A VPN that reconnects often keeps its name but gets a new
/// index or address, and sockets bound to the old ones stay dead.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AdapterId {
    index: Option<u32>,
    addrs: Vec<IpAddr>,
}

impl AdapterId {
    pub fn ip(&self) -> Option<IpAddr> {
        self.addrs.first().copied()
    }
}

/// Two loops ask about the bound adapter, three times a second together, and each answer lists every adapter of the
/// computer. Those who ask in the same moment share one.
const SAME_MOMENT: Duration = Duration::from_millis(300);

/// Counts the route changes Windows told of. One ends the moment at once: a drop is never read from an old answer.
static ROUTES: AtomicU64 = AtomicU64::new(0);

/// The last answer: for which adapter, when, after how many route changes.
type Asked = (String, Instant, u64, Option<AdapterId>);
static ASKED: Mutex<Option<Asked>> = Mutex::new(None);

/// `None` while the adapter is missing, down or still waiting for an address.
pub fn adapter_id(name: &str) -> Option<AdapterId> {
    let routes = ROUTES.load(Ordering::Acquire);
    // Held while the system is asked: who comes meanwhile waits for that answer.
    let mut asked = ASKED.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some((adapter, at, then, found)) = &*asked
        && adapter == name
        && *then == routes
        && at.elapsed() < SAME_MOMENT
    {
        return found.clone();
    }
    let found = read_adapter(name);
    *asked = Some((name.to_string(), Instant::now(), routes, found.clone()));
    found
}

fn read_adapter(name: &str) -> Option<AdapterId> {
    let found: Vec<_> = if_addrs::get_if_addrs()
        .ok()?
        .into_iter()
        .filter(|iface| iface.name == name && !iface.is_link_local())
        .collect();
    let index = found.first()?.index;
    let mut addrs: Vec<IpAddr> = found.iter().map(if_addrs::Interface::ip).collect();
    // Sockets use IPv4 when there is one, and temporary IPv6 addresses change on their own.
    if addrs.iter().any(IpAddr::is_ipv4) {
        addrs.retain(IpAddr::is_ipv4);
    }
    addrs.sort_unstable();
    Some(AdapterId { index, addrs })
}

/// Signalled when Windows adds or drops a network route, which is what a VPN drop does first.
#[cfg(windows)]
pub static ROUTE_CHANGED: tokio::sync::Notify = tokio::sync::Notify::const_new();

/// Starts signalling [`ROUTE_CHANGED`] for the rest of the process. Call once.
#[cfg(windows)]
pub fn watch_routes() -> windows::core::Result<()> {
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::NetworkManagement::IpHelper::{
        MIB_IPFORWARD_ROW2, MIB_NOTIFICATION_TYPE, NotifyRouteChange2,
    };
    use windows::Win32::Networking::WinSock::AF_UNSPEC;

    unsafe extern "system" fn changed(
        _context: *const core::ffi::c_void,
        _row: *const MIB_IPFORWARD_ROW2,
        _kind: MIB_NOTIFICATION_TYPE,
    ) {
        ROUTES.fetch_add(1, Ordering::Release);
        ROUTE_CHANGED.notify_one();
    }

    let mut handle = HANDLE::default();
    // SAFETY: the callback touches only a static, and the watch is never cancelled.
    unsafe {
        NotifyRouteChange2(
            AF_UNSPEC,
            Some(changed),
            std::ptr::null(),
            false,
            &mut handle,
        )
    }
    .ok()
}

fn vpn_likely(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.starts_with("wg")
        || lower.starts_with("tun")
        || lower.starts_with("utun")
        || lower.starts_with("ppp")
        || lower.contains("wireguard")
        || lower.contains("openvpn")
        || lower.contains("tap")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::num::NonZeroU32;

    fn downloads(bind: Option<&str>, kill: bool) -> Downloads {
        Downloads {
            max_active: NonZeroU32::new(3).expect("3"),
            seed_ratio: 1.0,
            seed_hours: 48.0,
            port: None,
            upnp: true,
            bind_interface: bind.map(str::to_owned),
            auto_grab: true,
            limit_down_kbps: None,
            limit_up_kbps: None,
            kill_switch: kill,
            guard_auto_resume: true,
            guard_block_start: true,
            share_when_done: false,
            seed_action: crate::settings::SeedAction::Pause,
            seed_private: true,
            stalled_after_min: 30,
            stalled_action: crate::settings::StalledAction::Offer,
            group_by_series: true,
            auto_priority_next: true,
            queue_order: Default::default(),
            dht: true,
            max_peers: 80,
            per_transfer_limits: true,
            get_from: Default::default(),
        }
    }

    #[test]
    fn searches_leave_through_the_bound_adapter_or_not_at_all() {
        assert_eq!(bind_of(&downloads(None, false)), Bind::Free);
        assert_eq!(bind_of(&downloads(Some(""), true)), Bind::Free);
        // Also without the kill switch: an adapter that is chosen is the only way out.
        let gone = Some("an adapter that is not there");
        assert_eq!(bind_of(&downloads(gone, false)), Bind::Down);
        assert_eq!(bind_of(&downloads(gone, true)), Bind::Down);
        // An adapter that is there gives its address, and its number for the names.
        for adapter in list_interfaces() {
            if let Bind::To(_, number) = bind_of(&downloads(Some(&adapter.name), false)) {
                assert_eq!(number, adapter_id(&adapter.name).unwrap().index);
                assert!(number.is_some() || !cfg!(windows));
            }
        }
    }

    #[tokio::test]
    async fn waits_until_an_adapter_is_bound() {
        let bound = watch::Sender::new(false);
        let mut waits = std::pin::pin!(until_bound(bound.subscribe()));
        let soon = Duration::from_millis(20);
        assert!(tokio::time::timeout(soon, &mut waits).await.is_err());
        bound.send_replace(true);
        waits.await;
        // Bound already: nothing to wait for.
        until_bound(bound.subscribe()).await;
    }

    #[test]
    fn hold_when_bound_interface_drops() {
        let mut guard = VpnGuard::default();
        let cfg = downloads(Some("wg0"), true);
        assert_eq!(guard.observe(&cfg, true), None);
        assert!(!guard.is_holding());
        assert_eq!(guard.observe(&cfg, false), Some(true));
        assert!(guard.is_holding());
        assert_eq!(guard.observe(&cfg, true), Some(false));
        assert!(!guard.is_holding());
    }

    #[test]
    fn kill_switch_off_never_holds() {
        let mut guard = VpnGuard::default();
        let cfg = downloads(Some("wg0"), false);
        assert_eq!(guard.observe(&cfg, false), None);
        assert!(!guard.is_holding());
    }

    #[test]
    fn no_bind_never_holds() {
        let mut guard = VpnGuard::default();
        let cfg = downloads(None, true);
        assert_eq!(guard.observe(&cfg, false), None);
        assert!(!guard.is_holding());
    }

    #[test]
    fn vpn_name_heuristic() {
        assert!(vpn_likely("wg0"));
        assert!(vpn_likely("tun0"));
        assert!(vpn_likely("utun3"));
        assert!(vpn_likely("Wintun TAP"));
        assert!(!vpn_likely("Ethernet"));
        assert!(!vpn_likely("Wi-Fi"));
    }
}
