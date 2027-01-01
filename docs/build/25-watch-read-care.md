# M25 — Watch and read with care

> Added in docs v1.52 (31 Dec 2026, D-110). Approved by Yassett as Option B: gentle, opt-in guardrails for late-night watching and reading.

## Goal

Give the user calm, opt-in controls so late-night anime or manga sessions never accidentally run until 4 AM or blast bright white pages in a dark room: a sleep timer, a binge guard, night dimming / warm tint, and quiet hours.

## Context

- Built-in player (`docs/reference/player.md`, M19) and reader (`docs/reference/reader.md`, M10).
- Desktop notifications and when-done actions (`06c-desktop-integration.md`, `06d-windows-integration.md`).
- Aesthetic: simple, modern, quiet — never preachy, never nagging, always easy to snooze or turn off.
- Motion: `motion/react`, transform/opacity only, reduced-motion fallback.
- Decisions: D-110 (M25 approved).

## Scope

**In:**
1. **Sleep timer:** available in the player and reader (quick presets: *End of this episode / chapter*, *15 min*, *30 min*, *45 min*, *60 min*, or custom). Gently fades audio out over the final 5 seconds, pauses playback, saves exact position, and optionally triggers the M06c *when-done* action (e.g. sleep computer).
2. **Binge guard:** opt-in limit per session or evening (e.g. *Ask after 3 episodes* or *Ask after 5 chapters / 60 minutes*). When reached, shows a calm interstitial card at the end of the episode/chapter instead of auto-advancing — with one-click *Stop for tonight* or *One more*. Never interrupts mid-scene.
3. **Night dimming / warm tint:** opt-in schedule (manual toggle, sunset-to-sunrise via local clock, or custom hours) that applies a gentle warm colour filter and brightness dim in the reader (especially helpful for white manga pages) and optionally dims player chrome / subtitles. Preserves AA readability and respects OS night light.
4. **Quiet hours:** user-defined window (e.g. 23:00–08:00) during which Enten suppresses all non-critical desktop/Android notifications, silences UI sound cues, and optionally shifts downloads to the M09 bandwidth schedule's quiet/limited speed.

**Out:** Mandatory lockouts you cannot bypass; telemetry or "wellness score" gamification; cloud sync of care settings; mixing anime and manga session counters (the binge guard can be configured per mode).

## Tasks

1. Add `care.*` settings keys to `docs/reference/settings.schema.json` and `settings.rs` (all features off by default).
2. Implement the sleep timer controller in the player (M19) and reader (M10) with smooth 5-second audio fade-out and exact position save.
3. Implement the binge guard counter in the player/reader session store and render the calm end-of-unit interstitial card (transform/opacity only, reduced-motion safe).
4. Implement night dimming / warm tint overlay in the reader (and subtle chrome dim in the player) with custom intensity slider and schedule.
5. Wire quiet hours into the notification dispatcher (M06c/M06d) and sound utility (`src/utils/sound.ts`).
6. Add a *Care* section under Settings → General (or Playback & Reading).

## Acceptance criteria

- Setting a sleep timer to *End of this episode* pauses cleanly at the end without auto-playing the next episode and saves progress.
- Binge guard pauses auto-advance at the configured count and lets the user stop or continue in one click.
- Night dimming warms and dims manga pages without breaking reader controls or keyboard shortcuts.
- During quiet hours, non-critical notifications and UI sounds are suppressed (while still visible in the Notifications list).

## Tests

- Unit tests for quiet-hours midnight-wrapping schedules (e.g. 23:00–07:00), binge-guard threshold math, and sleep-timer countdown/cancel state transitions.

## Verification

```bash
cd src-tauri && cargo test settings::
bunx tsc --noEmit && bunx biome check .
```

## Done when

All four care features work in both Anime and Manga modes, respect reduced motion and all palettes, and stay completely out of the way when disabled.
