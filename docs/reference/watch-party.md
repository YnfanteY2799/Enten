# Watch Party (F151, extends F47) · docs v1.16

> Contract for the real app. Decision: **D-68**. Design: RC-19 `#/Watch/frieren?panel=party` (`&party=create|join|live`), Settings → Watch Party (`#/Settings?g=party`), Setup step 7 *Watching & safety*.

## 1. What it is

Two or more people watch the **same episode at the same time, each from their own copy**. Enten shares only *what is playing and where*, plus chat and reactions. It never sends video, audio, subtitles, file paths or library data. Anime only (manga has no shared timeline).

## 2. Flow

1. **Create** (host): player → party button (or `Ctrl+Shift+P`). Choose *Same network* or *Internet* (`party.network`; default `lan`). Enten shows an invite code (`KOI-7K3Q` style, 8 chars, Crockford base32) and a link `enten://party/<code>`.
2. **Join** (guest): paste the code or open the link. Enten resolves the series and episode by AniList id + episode number, then looks for the file locally.
   - Found → joins in sync.
   - Missing → `party.missingEpisode`: **ask** (default) / **stream** (F120 streaming with the D-64 checks, only if a release is already in the user's own sources) / **skip** (join chat only).
3. **Live**: member list with state (*in sync*, *±42 ms*, *buffering*), chat, five reactions that float up (transform / opacity only), host controls: *Pause for everyone*, *Sync all to me*, *Pass host*, *End party*.
4. **End**: the code dies with the party. Chat is not stored unless the user turns on `party.keepChat` (default false; stored in the local journal only).

## 3. Network

| Path | Discovery | Transport | Encryption |
|---|---|---|---|
| Same network | mDNS `_enten-party._udp` | UDP / QUIC on the F41 channel | Noise XX (F41 keys) |
| Internet, direct | invite code → rendezvous on the user's chosen signalling (§3.1) | WebRTC data channel, STUN | DTLS + Noise NK keyed from the code |
| Internet, relayed | same | TURN relay, only after direct fails | same end-to-end; the relay sees ciphertext |

### 3.1 Signalling and relay

- `party.relay`: **ask** (default; the first internet party asks once), **public** (the Enten relay listed in the network ledger), **custom** (`party.customRelayUrl`). The old value **lan** is read as `party.network = lan`.
- Signalling carries only SDP offers / answers and ICE candidates, wrapped in the Noise handshake; nothing about the series.
- Network ledger row: *party relay / STUN* — off until the first internet party; sends SDP + ICE; no media.

## 4. Messages (all inside the encrypted channel)

```
Hello      { v:1, name, client:"enten/<ver>", mode:"anime" }
State      { seq, epKey:"anilist:154587#28", pos_ms, rate, playing, at_mono_ms }
Command    { seq, kind:"play"|"pause"|"seek"|"rate"|"episode", value }   // host only unless guestControl=all
Chat       { seq, text (≤ 500 chars), at }
React      { seq, emoji in 😭 🔥 😂 👏 🙏 }
Presence   { state:"sync"|"buffering"|"missing", drift_ms }
Host       { to }   // pass host
Bye        {}
```

- The host sends `State` every 1 s and on every change. Guests compute drift from `pos_ms + (now_mono − at_mono_ms) × rate`.
- **Drift:** |d| < 80 ms ignore; 80–500 ms nudge rate ±3 % until in sync; > 500 ms seek. Buffering members pause the room only if the host enabled *Wait for everyone* (`party.waitForAll`, default true).

## 5. Settings (`settings.json`; all need typed Rust fields, `Settings` is `deny_unknown_fields`)

| Key | Values | Default | Rust |
|---|---|---|---|
| `party.enabled` | bool | true | `Party.enabled: bool` |
| `party.network` | lan / internet / both | lan | `PartyNetwork` enum |
| `party.relay` | ask / lan / public / custom | ask | existing |
| `party.customRelayUrl` | string | "" | existing |
| `party.displayName` | string | "" (falls back to the OS user name) | existing |
| `party.guestControl` | host / all | **host** (was all) | existing enum, default changed |
| `party.reactions` | bool | true | `Party.reactions` |
| `party.missingEpisode` | ask / stream / skip | ask | `MissingEpisode` enum |
| `party.waitForAll` | bool | true | `Party.wait_for_all` |
| `party.keepChat` | bool | false | `Party.keep_chat` |

All with `#[serde(default)]` on the struct and each field.

## 6. IPC

`party_create { network } → { code, link }` · `party_join { code } → { session, ep, missing }` · `party_command { kind, value }` · `party_chat { text }` · `party_react { emoji }` · `party_leave` · events `party://state`, `party://members`, `party://chat`.

## 7. Safety and privacy

- Opening an invite never downloads anything by itself. *Stream* uses only the user's own sources and the D-64 gate.
- No accounts. Display name only. Invite codes are single-use per party and expire at the end.
- Rate limit chat (5 messages / 5 s) and reactions (10 / 5 s) per member.
- The inbox (F169) gets *Party invite* items only from codes the user opened.

## 8. Tests

- Two clients on loopback reach *in sync* within 2 s; a 3 s offset converges with a seek; a 300 ms offset converges with a rate nudge.
- A guest without the file gets the *ask / stream / skip* prompt; no network call happens before the choice.
- Captured traffic contains no file path, title or library id in clear text.
