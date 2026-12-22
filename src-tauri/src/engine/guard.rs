//! F93 VPN guard: bind to a chosen interface and pause transfers when it drops.

use std::collections::HashSet;
use std::net::IpAddr;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;

use crate::settings::Downloads;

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

/// In-memory guard. Tracks which torrents it paused so user Pause is preserved.
#[derive(Debug, Default)]
pub struct VpnGuard {
    holding: bool,
    since_ms: i64,
    /// Torrent ids the guard paused (backend only; DB state left alone).
    held_ids: HashSet<i64>,
    last_iface: Option<String>,
    last_up: bool,
}

impl VpnGuard {
    pub fn status(&self, downloads: &Downloads) -> GuardStatus {
        let iface = downloads
            .bind_interface
            .as_ref()
            .filter(|name| !name.is_empty())
            .cloned();
        let enabled = downloads.kill_switch && iface.is_some();
        GuardStatus {
            enabled,
            iface: iface.clone(),
            up: self.last_up,
            holding: self.holding,
            since: if self.holding { self.since_ms } else { 0 },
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
        let iface = downloads
            .bind_interface
            .as_ref()
            .filter(|name| !name.is_empty())
            .cloned();
        self.last_iface = iface.clone();
        self.last_up = iface_up;

        let enabled = downloads.kill_switch && iface.is_some();
        let should_hold = if !enabled {
            false
        } else if !iface_up {
            // Missing or down: hold. `guardBlockStart` covers launch; runtime drops always hold.
            true
        } else {
            false
        };

        if should_hold == self.holding {
            return None;
        }
        self.holding = should_hold;
        if should_hold {
            self.since_ms = now_ms();
        } else {
            self.since_ms = 0;
        }
        Some(should_hold)
    }
}

/// Lists adapters for the bind picker. `vpnLikely` is a name heuristic only.
pub fn list_interfaces() -> Vec<NetInterface> {
    match if_addrs::get_if_addrs() {
        Ok(addrs) => {
            let mut out: Vec<NetInterface> = Vec::new();
            for iface in addrs {
                if iface.is_loopback() {
                    continue;
                }
                let name = iface.name.clone();
                if out.iter().any(|row| row.name == name) {
                    continue;
                }
                let vpn_likely = vpn_likely(&name);
                out.push(NetInterface {
                    label: name.clone(),
                    name,
                    up: true,
                    vpn_likely,
                });
            }
            out.sort_by(|a, b| {
                a.name
                    .to_ascii_lowercase()
                    .cmp(&b.name.to_ascii_lowercase())
            });
            out
        }
        Err(_) => Vec::new(),
    }
}

/// Whether the named interface is currently present (and thus "up" for the guard).
pub fn interface_up(name: &str) -> bool {
    if name.is_empty() {
        return true;
    }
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

/// `None` while the adapter is missing, down or still waiting for an address.
pub fn adapter_id(name: &str) -> Option<AdapterId> {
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

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64)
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
            limit_down_kbps: None,
            limit_up_kbps: None,
            kill_switch: kill,
            guard_auto_resume: true,
            guard_block_start: true,
            stop_when_done: false,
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
