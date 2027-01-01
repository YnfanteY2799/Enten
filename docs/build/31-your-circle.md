# M31 — Your circle

> Added in docs v1.52 (31 Dec 2026, D-111). Scoped to **Phase 1 + Phase 2**. Phase 3 (direct peer-to-peer sync) is intentionally left to **M27** (`27-device-sync.md`). Note: **M30 is intentionally skipped** (D-111 skipped the number M29, and the gap moved up by one with D-116; the earlier "Simple by default" M29 proposal was rejected, and Windows integration became M06d).

## Goal

Let a small, trusted circle of friends share what they love — shelves, recommendations, and optional watch/read progress — with **zero Enten servers**, **zero accounts**, and **zero file or source sharing**. Only series IDs and your own notes ever leave your device.

## Context

- Local-first rule (`AGENTS.md` §2.4): no Enten server, no public directory, no social feed.
- M09 pluggable external-IDs model (`09-rules-scheduling.md`, D-103): shared items reference canonical external IDs (AniList / MAL / Kitsu / Fribb map) so friends using different main trackers still resolve the exact same series.
- M27 (`27-device-sync.md`): hosts Phase 3 direct device-to-device sync later.
- Decisions: D-111 (M31 scoped Phase 1 + Phase 2; M30 skipped), D-55 (single user).
- Suggested migration: `0055_circle.sql` (or next available `0048+` number).

## Hard privacy & legal boundaries (non-negotiable)

- **Never share files, folders, torrent hashes, magnets, or source manifests.** A circle payload contains **only** canonical series IDs, mode (`anime` | `manga`), display shelf/recommendation metadata, optional progress numbers, and the user's own text notes.
- **Strictly opt-in.** Off by default. Nothing is ever published automatically until the user creates/joins a circle and explicitly picks what to share (shelves, recommendations, and/or progress).
- **Incognito, hidden categories behind the lock, and hide-18+ items are never included** in any circle export or DHT publication.

## Identity & invites

- **Identity:** one local **Ed25519 key pair** per Enten install (private key stored only in OS keychain `secret_ref`; public key + user-chosen display name form the member identity).
- **Circle invite:** a **QR code** (or copyable `enten://circle/...` invite link) containing the circle ID, the inviter's public key, and a shared symmetric **circle secret** (used to encrypt Phase 2 payloads). No central invite server.

## Scope

### Phase 1 — Manual & link-based sharing (zero background networking)
1. **Signed `.enten-shelf` files:** export a shelf or recommendation list as a compact, Ed25519-signed JSON file (`.enten-shelf`) that any friend can drop into Enten to import or view.
2. **`enten://` links & QR codes:** share a single recommendation or small shelf as a signed `enten://` link or QR code (handled by M06d OS handlers on Windows and deep links on Android).

### Phase 2 — Automatic circle sharing over the BitTorrent DHT (BEP 44)
1. **BEP 44 DHT mutable records:** each circle member periodically publishes a tiny, signed, **circle-secret-encrypted** BEP 44 mutable item under their Ed25519 public key + circle salt.
2. **Pointer to a small metadata torrent (or inline payload):** if the encrypted JSON snapshot fits inside the BEP 44 1000-byte limit, store it inline; otherwise store a magnet/infohash pointer to a tiny encrypted metadata-only torrent (still strictly IDs + notes only, never media files or source manifests).
3. **Pull on schedule:** Enten quietly fetches circle members' latest BEP 44 records on a gentle interval (respecting offline mode and low-resource goals), verifies each member's Ed25519 signature, decrypts with the circle secret, and updates local circle views.

### Phase 3 (out of scope here → left to M27)
- Direct peer-to-peer sync over LAN/Tailscale without DHT lives in M27.

## Screens (mode-scoped: anime and manga never mix)

1. **Home block — "From your circle":** opt-in Home section (integrates with F68 Home Section Builder) showing recent recommendations and new picks from your circle in the current mode.
2. **Series page strip — "Seen by your circle":** subtle strip on a Series page showing which friends in your circle watched/read it, their score/status (if shared), and their note (spoiler-shielded by default if they are ahead of your progress).
3. **Circle tab (`#/Circle`):** manage your identity, create/join a circle via QR or `enten://`, pick what you share (shelves / recommendations / progress), browse friends' shared shelves, rotate the circle secret, or leave/remove a member.

## Risks & mitigations

| Risk | Mitigation |
|---|---|
| **Privacy & secret rotation** | Payloads are encrypted with the circle secret before touching the DHT; if a member leaves or a key leaks, **Rotate circle secret** generates a new secret + re-invite QR and immediately stops decrypting/publishing under the old salt. |
| **Spoilers** | Progress and notes from friends who are ahead of the user's own progress are blurred behind the existing Spoiler Shield (F46) until clicked. |
| **Legal boundary** | Schema validation in Rust enforces a strict allow-list of fields (series external IDs, mode, shelf title, progress, rating, own note). Magnets, file paths, torrent hashes, and source manifests are structurally impossible to serialize into a circle payload. |
| **Offline members** | BEP 44 records expire after ~2 hours without republishing; Enten caches the last verified snapshot per member locally in SQLite so the UI stays useful when friends are offline, and republishes cleanly when a member comes back online. |

## Tasks

1. Add migration `0055_circle.sql` for `circles`, `circle_members` (Ed25519 pubkey, label, last_seq, last_fetched_at), `circle_shares` (what the user opted into sharing), and `circle_items` (cached verified items from members).
2. Implement Ed25519 identity generation (keychain `secret_ref`), canonical signed `.enten-shelf` encode/decode, and `enten://` + QR invite handling (Phase 1).
3. Implement BEP 44 mutable record publish/fetch + XChaCha20-Poly1305 encryption with circle secret + small metadata-only torrent fallback + secret rotation (Phase 2).
4. Enforce strict Rust allow-list serialization + incognito / hidden-category / hide-18+ exclusion guards.
5. Build `#/Circle`, Series page *"Seen by your circle"* (with Spoiler Shield), and Home *"From your circle"* block.

## Acceptance criteria

- Phase 1: exporting a shelf to `.enten-shelf` or QR and importing on another install verifies the Ed25519 signature, rejects tampered payloads, and resolves series across different main trackers (e.g. AniList ↔ MAL) via M09 external IDs.
- Phase 2: publishing a circle update encrypts it with the circle secret; a node without the secret cannot read it; rotating the secret invalidates the old key cleanly.
- Incognito series, locked hidden categories, and any file/source data can never appear in a serialized circle payload.
- Notes from a friend ahead of the user's episode/chapter are covered by the Spoiler Shield by default.
- Anime and manga circle views stay strictly separated.

## Tests

- Rust unit tests for Ed25519 signing/tamper rejection, XChaCha20-Poly1305 encrypt/decrypt, secret rotation, strict allow-list serialization (asserting no paths/magnets/sources), incognito/hidden-category exclusion, and BEP 44 record encoding/decoding.

## Verification

```bash
cd src-tauri && cargo test circle::
bunx tsc --noEmit && bunx biome check .
```

## Done when

Phase 1 (`.enten-shelf`, `enten://`, QR) and Phase 2 (encrypted BEP 44 DHT sharing) work end-to-end with all three screens, strict legal/privacy guards, and zero Enten servers.
