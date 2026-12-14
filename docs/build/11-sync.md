# M11 — Tracker sync (F15)

## Goal

Connect AniList, MAL, and/or Kitsu via the system browser, map series, sync list status and progress, and resolve conflicts.

## Context

- `docs/reference/sync.md`
- SPEC-technical.md §12 (conflict rules — implement §12.5 literally)
- design-system Sync PNGs
- ipc.md sync commands
- **Needed at M11, not earlier:** OAuth client IDs for AniList, MAL and Kitsu. Earlier milestones MUST NOT block on them. At this milestone: if the IDs are not in the environment / a local secrets file yet, implement the flow against a mock server, keep the settings keys ready, and skip live sign-in. Do not ship borrowed or invented client IDs.

## Scope

**In:** OAuth loopback, keychain tokens, Sync screen, tracking popover, primary tracker, per-mode mapping, queue, conflicts, incognito skip (even if the toggle UI is M13, the engine MUST honour `series.incognito`).

**Out:** An Enten account, cloud sync.

## Tasks

1. `sync_connect` opens the system browser and listens on a random localhost port. `enten:sync-auth` on success/fail.
2. Store tokens in the keychain only.
3. Implement mapping UI and "Sync now".
4. Conflict list: keep local / keep remote / dismiss.
5. Series `TrackingChip` + popover writes local progress and marks the row dirty for the next sync.
6. Respect the auto-accept threshold in §12.5 only; otherwise conflict.

## Acceptance criteria

- A mock OAuth completes and `sync_accounts` shows the username; no token is in `enten.db` or `settings.json`.
- A local+remote divergence creates one `sync_conflicts` row and appears on the Conflicts tab.
- Incognito series produce no outbound write.
- Disconnect deletes the token from the keychain.

## Tests

Conflict-rule unit tests from §12.5 examples. Token redaction test on logs.

## Verification

```bash
cd src-tauri && cargo test sync::
```

## Done when

The Sync screen matches RC-03 states (connected, disconnected, conflicts) and progress can round-trip through a mock or real sandbox API.

## Home tracker blocks (Polished fill, hook here)

F32 tracker block types (`tracker_trending`, `tracker_seasonal`, `tracker_list`) may appear on Home once this milestone can talk to a tracker. If time is short, land the data providers so `home_block_data` can fill them, and leave richer layouts / sharing to M14. MVP Home must already show the "Needs Sync / Connect a tracker" empty state without this work.

## RC-19 additions (docs v1.16)

**F158 favourites sync** (D-67): AniList two-way incl. studios; MAL without studios; `favorites.syncDirection` two-way / pull; union on conflict; remote removals asked via the inbox. Contract `reference/favorites.md`.
