# Sync and pluggable trackers — agent spec (F15 · updated v1.52, D-103)

Full product rules: SPEC-technical.md §12. **Pluggable tracker & metadata layer lands in M09** (`docs/build/09-rules-scheduling.md`, D-103); **two-way OAuth write sync & conflict resolution land in M11** (`docs/build/11-sync.md`).

## Services (never hardcoded)

Tracker use **must not be hardcoded** (D-103). The user picks whichever main tracker they want:

- **Launch providers (M09 / M11):** **AniList**, **MyAnimeList (MAL)**, **Kitsu**, and **Local** (offline-only, zero external tracker calls).
- **Planned later providers (same `TrackerProvider` trait):** SIMKL, TMDB/Trakt, Shikimori, MangaUpdates, **MangaBaka**.

The user may connect one or more providers (or choose **Local**). Exactly one active provider is `is_primary`.

OAuth MUST open the **system browser** (`tauri-plugin-opener`), never an embedded webview. Redirect: `http://127.0.0.1:<random port>/cb` on desktop (**open for MyAnimeList:** it wants exactly an address that was registered, so it probably needs a fixed port, `trackers-rules.md` §3), `enten://auth` on mobile. Tokens go strictly to the OS keychain; `sync_accounts.secret_ref` only in SQLite.

Client IDs are configuration (see `AGENTS.md` §10). MyAnimeList's is one of Enten's own, given when the app is built, and already needed for its public data in M09; the user may put in their own instead (D-114, [`trackers-rules.md`](trackers-rules.md) §3). MUST NOT hard-code a borrowed client ID.

## Generic external IDs & metadata (M09, migration `0048_tracker_providers.sql`)

- Series IDs are stored in `series_external_ids (series_id, provider, external_id)` rather than assuming `series.anilist_id`.
- Cross-provider ID matching uses locally cached **Fribb ID maps**, so switching main trackers or sharing shelves in M30 resolves the same series across AniList, MAL, and Kitsu.
- Metadata (search matching, Home, calendar, official links for M28) comes from the user's **chosen active metadata provider** (cached 24 h in `series.metadata_at`), never hardcoded to AniList. In **Local** mode, Enten makes zero external tracker requests and runs cleanly off local files and user-edited metadata.

## What syncs (M11)

Per mode, per connected service: list status, progress (episode or chapter), score (converted to the service's scale), start/complete dates. Enten is the write authority for progress once the user watches or reads in Enten, subject to conflict rules.

Do not sync incognito series (F30) or locked hidden categories. Do not write to a tracker while incognito is on.

## Conflicts

A conflict is stored in `sync_conflicts` when local and remote values for the same field differ and both changed since the last successful sync, or when the difference is larger than the auto-accept threshold.

Auto-update progress only when the remote is ahead by a small, documented threshold (SPEC: 7 days / one unit — implement exactly what §12.5 says; do not invent a different window). Otherwise open a conflict: Keep local / Keep remote / Dismiss.

UI: `#/Sync` with accounts, mapping, behaviour, activity, conflicts. Series page: tracking chip → popover (`docs/reference/design-system.md`).

## Commands and events

See `ipc.md`: `sync_connect`, `sync_disconnect`, `sync_now`, `sync_resolve`, `sync_accounts`, events `enten:sync-auth`, `enten:sync-event`.

A Mihon / Aniyomi `.tachibk` (F34, M17b) carries `BackupTracking.syncId` (1 = MAL, 2 = AniList, 3 = Kitsu) and `mediaId`. Import attaches those into `series_external_ids` so F15 sync and M09 metadata work immediately.
