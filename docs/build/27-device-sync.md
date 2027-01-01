# M27 — Own devices in sync, no cloud

> Added in docs v1.52 (31 Dec 2026, D-110). Approved by Yassett: own-device sync without any Enten cloud, **plus** streaming the library to a phone or TV on the same Wi-Fi (decided 31 Dec 2026: lives here in M27, not M20), and hosts M31 Phase 3 direct sync later.

## Goal

Keep Yassett's own devices (Windows desktop, Android phone/tablet, headless daemon) in sync with **zero Enten servers**: pair devices with a QR code over LAN or Tailscale, push encrypted backups to the user's own WebDAV / Google Drive / S3 storage, and stream the local library directly to a phone or TV on the same Wi-Fi network.

## Context

- Existing QR pairing prototype & M20 (`20-lan-remote.md`) LAN transport patterns.
- Existing `.enten-backup` format (`src-tauri/src/backup.rs`) and Android app (`13-android.md`).
- M31 (`31-your-circle.md`): Phase 3 (direct peer-to-peer sync with circle friends) is deferred to reuse M27's transport layer.
- Decisions: D-110 (M27 includes Wi-Fi library streaming), D-55 (single user, no profiles), D-61 (no iOS/iPadOS).
- Suggested migration: `0053_device_sync.sql` (or next available `0048+` number).

## Scope

**In:**
1. **QR pairing (PC ↔ Android / PC ↔ PC) over LAN or Tailscale:**
   - Mutual TLS or Noise-encrypted peer channel authenticated via an Ed25519 key pair exchanged by QR code (or short pairing code).
   - Syncs library state, watch/read progress, shelves, categories, follow rules, release prefs, and bookmarks (mode-scoped; never silently overwrites newer progress — deterministic LWW + conflict notice for divergent edits).
   - Optional selective file transfer (push next N unwatched episodes or unread chapters to Android for offline travel).
2. **Encrypted backups to user's own storage (BYO cloud):**
   - Encrypt `.enten-backup` archives locally with a user passphrase / recovery key (Argon2id + XChaCha20-Poly1305) before uploading.
   - Supported destinations: **WebDAV** (Nextcloud, Synology, etc.), **S3-compatible** (R2, Backblaze B2, MinIO, AWS), and user's own **Google Drive** (app-folder scope, OAuth via system browser). Credentials stored only in OS keychain `secret_ref`.
   - Scheduled automatic encrypted backups + 1-click *Restore & verify*.
3. **Stream library to a phone or TV on the same Wi-Fi (decided for M27):**
   - Opt-in local LAN media server (off by default, bound strictly to LAN/Tailscale interface, authenticated via paired device token or local PIN — never exposed to the public internet).
   - Serves anime episodes (direct play over HTTP Range when supported, plus optional on-the-fly remux/HLS or DLNA/Chromecast casting hook for F146) and manga chapters (page images / CBZ) to the user's phone browser, Enten Android, or smart TV on the same Wi-Fi.
   - Respects incognito, hidden categories behind the lock, and anime/manga mode separation.
4. **Transport foundation for M31 Phase 3:** design the paired-peer sync protocol cleanly so M31 Phase 3 (direct circle sync) can later plug into it without a rewrite.

**Out:** An Enten-hosted cloud sync server or user accounts; exposing the LAN streaming server to the public internet without user-managed VPN/Tailscale; iPhone/iPad apps (D-61).

## Tasks

1. Add migration `0053_device_sync.sql` for `paired_devices` (Ed25519 public key, device label, last seen, sync cursor) and `backup_targets` (kind, endpoint, `secret_ref`, schedule, last run).
2. Implement QR pairing handshake + encrypted LAN/Tailscale delta sync protocol in `src-tauri/src/device_sync/`.
3. Implement client-side encrypted backup packer (Argon2id + XChaCha20-Poly1305) and WebDAV / S3 / Google Drive upload/download adapters.
4. Implement the opt-in Wi-Fi library streaming server (`src-tauri/src/device_sync/stream.rs`): HTTP Range direct play, optional remux/HLS for TVs, manga page serving, device-token / PIN gate, and strict exclusion of locked hidden categories.
5. Wire Settings → Devices UI (pair via QR, manage paired devices, toggle Wi-Fi streaming, configure encrypted BYO-cloud backups).

## Acceptance criteria

- Pairing a desktop and Android device via QR over LAN or Tailscale syncs watch/read progress in both directions with no central server.
- An encrypted backup uploaded to a mock WebDAV/S3 server is unreadable without the user's passphrase and restores cleanly on a fresh install.
- With Wi-Fi streaming enabled, a phone or TV on the same LAN can play an anime episode or read a manga chapter; turning it off immediately stops the listener; locked hidden categories return 404/403.
- All credentials live solely in the OS keychain.

## Tests

- Unit tests for sync delta merge/conflict resolution, XChaCha20-Poly1305 backup encrypt/decrypt round-trip, and hidden-category access denial on the streaming server.
- Local loopback integration tests for QR handshake, WebDAV/S3 mock upload/restore, and HTTP Range streaming.

## Verification

```bash
cd src-tauri && cargo test device_sync::
bunx tsc --noEmit && bunx biome check .
```

## Done when

PC↔Android LAN/Tailscale sync, encrypted BYO-cloud backups, and same-Wi-Fi library streaming all pass end-to-end tests with zero Enten server involvement.
