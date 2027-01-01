# M19 — Built-in player ("Silver Screen", v1.4)

> **Built for Windows, 29 Dec 2026.** The contract is [`../reference/player.md`](../reference/player.md); where it differs from this file, it wins. What is in the code is in [`../STATUS.md`](../STATUS.md).

## Goal

Watch inside Enten via libmpv, with per-series audio/subtitle memory, intro skip, optional Anime4K, same progress pipeline as F20. External players remain supported. **Check libmpv build licensing (LGPL vs GPL) before shipping.**

## Context

ROADMAP-POLISHED 第五章; F20; design-system player (extend, do not copy a streaming-app skin).

## Scope

**In:** embed libmpv on desktop, track memory, skip intro/outro from chapters or user markers, shader presets, Enten-styled controls, incognito/sync compatibility.

**Out:** Removing external player support, debrid, watch parties.

## Tasks

1. Legal/license note in the repo. Do not ship a GPL-incompatible combination.
2. Integrate playback into `#/Series` / a player route. Reuse `progress_set`.
3. Accessibility: keyboard, reduced motion (no decorative shaders if reduced motion).

### RC-15 additions (docs v1.11, D-52)

- **F108 Anime4K.** Ship the Anime4K GLSL shaders (MIT) with the app; presets Off / Fast / Balanced / Quality map to shader chains via libmpv `glsl-shaders`; `player.anime4k.offOnBattery` (uses M04b `power_status`), `offOnDrops` (watch `frame-drop-count`; step down a preset, then off, with a toast), `Ctrl+4` toggle; integrated GPUs offer Fast at most; Android Fast only; skip on HDR / 4K. `player_anime4k`. Design: `#/Settings?g=playback`.
- **F99 player half.** Subscribe to `enten:media-key` (play / pause / next / previous / stop) and push `media_session_update` on play state and episode change (the OS session object is M06c). Incognito sends the generic title, no art.

## Acceptance criteria

A full local episode plays with remembered tracks. Progress matches the external-player pipeline. CPU overhead stays documented vs standalone mpv (target ≤ 10% extra, from the roadmap).

## Tests

Progress integration tests with a tiny generated media file if codecs allow; otherwise manual + mocked mpv IPC.

## Verification

Desktop manual play + `cargo test`.

## Done when

Roadmap 第五章 "Done when" is met and the license decision is written down.

## Feature numbers (docs v1.0)

Feature number **F37** (docs v1.0). This milestone gates the Polished 1.0 on-screen features F42 skip, F43 auto-play, F44 subtitles, F45 capture and F47 watch party (`docs/reference/polished-features.md`); keep the series-prefs table (`series_prefs`) and chapter/marker hooks in mind, but build none of those features here.

## v1.15 follow-ups

Streaming while downloading (F120), formats (F122), player extras (hold for 2×, per-series speed, A-B loop, frame step, PiP, delays, HDR, Discord opt-in; F123) and external players incl. PotPlayer (F124) are phase 2; casting (F146) and volume boost (F147) are phase 7 (last). `ROADMAP-PHASES.md` §7, `polished-features.md` §2.22.

## RC-19 additions (docs v1.16, D-69)

**F152 unified player:** one route, control-bar panels (subs, capture, episodes, party, cast, sound, Anime4K, external, safety, info); streaming chip + safety gate (`player.streamWhileDownloading`, `player.streamSafety`); skip intro on `player.skip.mode`; volume boost (`player.volumeBoostMax`); external players (`player.external`); cast (`player.cast`); **F165** mini-player reparents the same libmpv surface (`player.miniPlayer`).

---

## v1.52 status note (31 Dec 2026, D-104)

- The built-in player is **finished for Windows** (built ahead of turn per D-91, through D-102).
- **The player follow-up M18b is dropped (D-104).** Since D-116, M18b is the Mihon companion (formerly M17b), a different thing. Nearly everything proposed for the player follow-up M18b was built directly inside M19. The only remaining item — **prefetching the next episodes** — has been moved to **M09** (`09-rules-scheduling.md`).
