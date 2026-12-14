# M19 — LAN remote ("Remote Control", v1.5)

## Goal

Pair a phone to desktop Enten by QR on the LAN only (Noise or equivalent encrypted channel, no relay server) to browse, queue, pause, and see progress.

## Context

ROADMAP-POLISHED 第六章. Non-negotiable: no Enten server, off by default.

## Scope

**In:** QR pairing, mDNS discovery, encrypted session, remote screens (Up Next, Downloads, Search → Get, Following), per-device revoke, Settings → Network visibility.

**Out:** WAN / relay, account login.

## Tasks

1. Toggle in Settings, default off.
2. Pairing: one-time key exchange; list and revoke devices.
3. Reuse existing IPC conceptually; do not expose a raw SQL or unrestricted FS API on the LAN socket.

## Acceptance criteria

Pairing < 30 s on a local network. Unpaired devices get nothing. Turning off the LAN or the setting drops the session. No traffic is sent to a public relay.

## Tests

Handshake unit tests. Authorization rejection test.

## Verification

Two-device manual test + unit tests.

## Done when

Roadmap 第六章 "Done when" is met.

## Feature numbers (docs v1.0)

Feature number **F41** (docs v1.0). Its protocol is reused by F62's optional headless-engine mode (Polished 1.0).

## RC-19 additions (docs v1.16)

**F151 Watch Party** builds on the F41 LAN channel for same-network parties and adds WebRTC for internet parties (D-68). Contract: `reference/watch-party.md`.
