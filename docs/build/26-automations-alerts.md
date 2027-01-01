# M26 — Automations and alerts

> Added in docs v1.52 (31 Dec 2026, D-110). All integrations are strictly opt-in and off by default; Enten never runs a central push server.

## Goal

Let power users hook Enten into their own workflows: run local scripts on events, fire signed/structured webhooks, send push alerts to their own ntfy / Telegram / Discord endpoints, and optionally show what they are watching or reading via Discord Rich Presence.

## Context

- Engine, Safety Check (F31/F121), Follow Rules (M09), Player (M19), Reader (M10), and CLI (M24).
- Security rule (`AGENTS.md` §2.5): all webhook secrets, Telegram bot tokens, Discord webhook URLs, and ntfy auth tokens stay **strictly in the OS keychain** (`secret_ref`), never in SQLite, `settings.json`, or logs.
- Privacy rule: incognito series and locked hidden categories **never** fire external webhooks, push notifications, or Discord Rich Presence.
- Decisions: D-110 (M26 automations & alerts).
- Suggested migration: `0052_care_automations.sql` (or next available `0048+` number).

## Scope

**In:**
1. **Event bus for automations:** structured, mode-scoped events: `download.queued`, `download.completed`, `safety.quarantined`, `rule.matched`, `episode.watched`, `chapter.read`, `official.released` (M29), `backup.failed`.
2. **Local user scripts:** run a user-chosen script/executable on selected events with a JSON payload on stdin or safe environment variables (timeout, non-blocking worker pool, stdout/stderr ring buffer in an *Automation log*, never blocks playback or downloads).
3. **Webhooks:** HTTP POST JSON webhooks to user-configured URLs with optional HMAC-SHA256 signature header, retry with exponential backoff, and a *Send test* button.
4. **Push adapters (user's own endpoints):** built-in templates for **ntfy** (self-hosted or ntfy.sh), **Telegram Bot API**, and **Discord Webhooks** — each configured by the user with credentials stored in OS keychain `secret_ref`, plus per-event toggles and quiet-hours respect (M25).
5. **Discord Rich Presence (opt-in, off by default):** shows currently playing anime (title, episode, elapsed/remaining) or currently read manga (title, chapter) via local Discord IPC socket. Respects incognito mode, hidden categories, hide-18+, and an optional *Hide title (show "Watching anime" / "Reading manga" only)* privacy toggle.

**Out:** An Enten-hosted push notification server; remote script downloading; executing untrusted scripts from sources or `.enten` packages; leaking incognito or hidden-category titles to any external endpoint or Discord.

## Tasks

1. Add migration `0052_care_automations.sql` for `automation_rules` (event filter, mode filter, target kind, `secret_ref`, enabled flag) and `automation_runs` (recent execution log, bounded ring).
2. Implement the async automation dispatcher in `src-tauri/src/automations/` with strict incognito + hidden-category + hide-18+ guards.
3. Implement local script runner (bounded timeout, non-blocking), generic webhook sender (with optional HMAC header), and ntfy / Telegram / Discord webhook formatters.
4. Implement local Discord IPC Rich Presence client (no external telemetry; reconnects quietly when Discord is open, no-op when closed).
5. Add Settings → Automations UI with *Send test*, recent run log, and clear privacy badges.

## Acceptance criteria

- An incognito series or a series in a locked hidden category never triggers Discord Rich Presence, webhooks, or push alerts.
- Webhook/Telegram/Discord/ntfy credentials live only in the OS keychain and are redacted from logs and error messages.
- A slow or failing script or webhook never stalls the torrent engine, UI, or playback.
- *Send test* verifies a webhook or push target and shows the exact HTTP status or error.

## Tests

- Rust unit tests for privacy filtering (incognito, hidden category, hide-18+), HMAC signing, retry backoff, secret redaction, and script timeout enforcement.
- Mock HTTP server integration tests for webhook, ntfy, Telegram, and Discord payload formatting.

## Verification

```bash
cd src-tauri && cargo test automations::
bunx tsc --noEmit && bunx biome check .
```

## Done when

Scripts, webhooks, ntfy/Telegram/Discord alerts, and Discord Rich Presence all work reliably, stay strictly opt-in, and pass all privacy and secret-redaction checks.
