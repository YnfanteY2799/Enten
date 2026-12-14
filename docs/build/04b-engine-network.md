# M04b — Engine follow-up: VPN guard, blocklists, proxy, laptop awareness, disk guard, seeding rules

## Goal

The torrent engine from M04 learns to protect the user and the machine: it never leaks outside a chosen VPN, filters peers, can go through a proxy, behaves on battery and metered links, never fills the disk, and ends sharing the way the user chose. F93, F96, F100, F101, F102 (extends F21), F103 (extends F82). Added in docs v1.11 (12 Dec 2026, RC-15, D-52). Can run before or alongside M07; the UI lands in Settings → **Network** (new group, D-50) and Settings → Downloads.

## Context

- Start from the repo (D-40): `src-tauri/src/engine/` (librqbit session, queue gate, stats tick, intake), `settings.rs` (RFC 7386 merge), `keychain.rs`. Settings already has `downloads.bindInterface`, `killSwitch`, `port`, `upnp`, `dht`, `encryption`, `maxPeers`, `seedRatio`, `seedHours`, `stopWhenDone`, `storage.alertBelowGb`, `pauseWhenLow` — **extend them, don't duplicate** (D-51).
- Contracts: `reference/polished-features.md` §2.17 (F93, F96, F100–F103), `reference/ipc.md` (*Network, power and seeding*), `reference/settings.schema.json` (`downloads.*`, `network.*`, `power.*`, `storage.*`).
- Design: `design/rc-18/enten-rc18.html` (RC-17 / RC-17.1 screens unchanged; RC-17.1 html archived in `enten-agent-docs-v1.14.zip`, RC-17 in `enten-agent-docs-v1.13.zip`) (RC-16 design, archived in `enten-agent-docs-v1.12.zip`; same routes) → `#/Settings?g=network`, `#/Settings?g=downloads`, `#/Downloads?vpn=down`, `#/Downloads?disk=low`.
- No migration (blocklists are cached files; everything else is settings). `torrents.seed_ratio` / `seed_hours` already exist (0006).

## Scope

**In:** interface enumeration + binding; the guard loop (pause / resume / block start) and its event; blocklist download, parse (P2P, DAT, gz), cache, interval-tree filter, refresh schedule, counts; SOCKS5 for peers/trackers (TCP only while on) and SOCKS5/HTTP for HTTP clients (sources, AniList, trackers' web APIs), remote DNS, fail-closed, keychain password; power and metered detection per OS with throttle / pause and restore; disk reserve + preflight + "waiting for space" state; seeding end action (pause / remove) and the private-tracker exception; Settings → Network UI (VPN guard, Connection, Proxy, Peer blocklists, Laptop & metered — the *Connection check* section is M07) and the Downloads additions (Sharing rules, Disk guard); Downloads alerts for guard and disk.

**Out:** connection check (M07), stalled swap (M07), qBittorrent import (M07), tray status (M06c).

## Tasks

1. **Interfaces + guard (F93).** `net_interfaces` (name, label, up, `vpnLikely` for wg*/tun*/utun*/ppp*/"WireGuard"/"OpenVPN"/"TAP" names). Bind librqbit's listen + outgoing sockets to the chosen interface's address (re-bind when its address changes). A 1 s watcher (plus OS route-change notifications where cheap) sets `holding`; while holding, the queue gate refuses every start and pauses active torrents without touching the user's own *Pause all* flag. Auto-resume and block-at-start per settings. Emit `enten:vpn-guard`. Android: watch `TRANSPORT_VPN` instead of binding.
2. **Blocklists (F96).** `blocklist_*` commands; fetch with the shared HTTP client (respects F100), store `blocklists/<id>.p2p`, parse to sorted ranges, merge into one interval structure, reject a peer before the handshake; count blocked peers per session. Refresh by `refreshDays`; on failure keep the previous file.
3. **Proxy (F100).** `network.proxy` → librqbit peer connections (SOCKS5, TCP only; disable uTP and UDP trackers while `peers` is on) and the reqwest client (`socks5h://` when `remoteDns`). Fail-closed: if the proxy is unreachable, stop transfers and requests with `ProxyFailed`. `proxy_test`. Password in keychain `enten:proxy`.
4. **Power (F101).** `power_status`, `enten:power`; per-OS detection (polished-features §2.17); apply throttle by scaling the existing limiter or pause via the gate; restore exactly the prior state; read old `bandwidth.pauseOnMetered = true` as `power.onMetered = "pause"` when `power` is absent.
5. **Disk guard (F102).** Before `torrent_add`/promotion: `free - remaining_size < reserveGb` → state `waiting_space` (UI word "Waiting for space"; stored as `queued` + a reason, no schema change) or `DiskReserve` on add when `preflight`. Re-check on the stats tick; emit `enten:disk-guard`. Keep the F21 alert and *pause when low* as they are. **`storage.reserveGb` is user-configurable (D-57)**: Settings → Downloads → Disk guard → *Always keep free* (default 15 GB, min 5, max 500, step 5); clamp on write, re-read on the next check without a restart.
6. **Seeding (F103).** On the stats tick, when ratio or hours is reached (per torrent or the defaults) apply `seedAction` (pause, or remove the torrent keeping files). Private torrents (`private` flag in the info dict) skip it when `seedPrivate`.
7. **UI.** Add `network` (接, `GlobeHemisphereEastIcon`) to `SETTINGS_GROUPS` → 11 groups (D-50); build its sections with `SettingSection` / `SettingRow` / `Segmented` / `Switch` / `Button` only. Downloads settings: *Sharing rules*, *Disk guard*. Downloads page: guard pill + red alert while holding, *Waiting for space* alert with *Free up space*. Remove the metered/battery rows from Bandwidth and point to Network. All transitions translate + opacity only (D-54).
8. **i18n** for every string.

## Acceptance criteria

- Guard: with a fake interface taken down, all transfers pause within 1 s and no socket is opened on another interface; resume follows the setting; *Pause all* survives guard cycles.
- Blocklists: a 200 k-range list loads in < 1 s; a listed peer is refused; a corrupt list is rejected with a reason.
- Proxy: with fail-closed and the proxy down, nothing goes direct (asserted with a mock SOCKS server and a direct listener).
- Power: battery/metered rules apply within 5 s and restore the prior state.
- Disk: a download that would cross the reserve waits and says why; seeding is unaffected.
- Seeding: ratio or hours ends sharing per `seedAction`; *remove* keeps files; private torrents keep seeding.
- `bun run check` and `cargo test` green.

## Tests

- Rust: interface watcher state machine (up → down → up, block-at-start, user pause preserved); blocklist parser (P2P, DAT, gz, overlaps, bad lines); interval lookup; proxy config mapping + fail-closed with a mock server; power rule application and restore; disk reserve math (incl. multiple torrents on one volume); seeding end action and the private flag; old `pauseOnMetered` mapping.
- Frontend: the Network group renders from settings; guard pill states; Bandwidth no longer shows metered/battery.

## Verification

```bash
bun run check
cd src-tauri && cargo test
bun run tauri dev   # Settings → Network: pick an adapter, guard on, disable the adapter → Downloads alert; add a blocklist; set a SOCKS5 proxy and test
```

## Done when

The six features work against the real engine, Settings → Network exists, the Downloads alerts are live, and STATUS.md says so.
