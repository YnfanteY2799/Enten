# Sync — agent spec (F15)

Full product rules: SPEC-technical.md §12. Implement in Milestone 11.

## Services

AniList, MyAnimeList, Kitsu. The user may connect one or more. Exactly one is `is_primary`.

OAuth MUST open the **system browser** (`tauri-plugin-opener`), never an embedded webview. Redirect: `http://127.0.0.1:<random port>/cb` on desktop, `enten://auth` on mobile. Tokens go to the OS keychain; `sync_accounts.secret_ref` only in SQLite.

Client IDs are user-supplied configuration (see AGENTS.md open decisions). MUST NOT hard-code a borrowed client ID.

## What syncs

Per mode, per connected service: list status, progress (episode or chapter), score (converted to the service's scale), start/complete dates. Enten is the write authority for progress once the user watches or reads in Enten, subject to conflict rules.

Do not sync incognito series (F30). Do not write to a tracker while incognito is on.

## Conflicts

A conflict is stored in `sync_conflicts` when local and remote values for the same field differ and both changed since the last successful sync, or when the difference is larger than the auto-accept threshold.

Auto-update progress only when the remote is ahead by a small, documented threshold (SPEC: 7 days / one unit — implement exactly what §12.5 says; do not invent a different window). Otherwise open a conflict: Keep local / Keep remote / Dismiss.

UI: `#/Sync` with accounts, mapping, behaviour, activity, conflicts. Series page: tracking chip → popover (`docs/reference/design-system.md`).

## Commands and events

See `ipc.md`: `sync_connect`, `sync_disconnect`, `sync_now`, `sync_resolve`, `sync_accounts`, events `enten:sync-auth`, `enten:sync-event`.

Metadata (search matching, Home, calendar) uses **AniList anonymously** and does not require a Sync account. Cache 24 h in `series.metadata_at`.

A Mihon / Aniyomi `.tachibk` (F34) carries `BackupTracking.syncId` (1=MAL, 2=AniList, 3=Kitsu) and `mediaId`. Import attaches those to the series so F15 writes hit the same remote row. See `mihon-compat.md` §4.

## v1.15 additions (phase 5)

Review / notes sync (F138), MAL tags / priority / comments (F139), tracker categories → collections (F140), episode offset (F141), Kitsu list import (F142), Kotatsu / Komikku import + CSV export (F143), LAN sync PC ↔ Android (F144). Extra sync services are dropped for now (D-63 e).
