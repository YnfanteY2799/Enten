# M23 — Headless CLI and daemon

> Added in docs v1.52 (31 Dec 2026, D-110). Enables running Enten from a terminal, SSH session, or always-on home box without launching the GUI.

## Goal

Extract Enten's core engine into a reusable `enten-core` Rust crate and ship a fast, low-resource `enten` CLI (built with `clap`) plus an optional headless daemon mode (`enten daemon`). Every core action — search, add download, list library, run follow rules, check status, run safety scan, sync trackers, export backup — works from the command line with both human-readable and `--json` output.

## Context

- Existing backend modules in `src-tauri/src/` (`db/`, `parse/`, `sources/`, `engine/`, `safety/`, `rules/`, `sync/`, `backup.rs`).
- Low-resource goal: the daemon runs without WebView2 / Chromium / GTK, keeping RAM and CPU footprint minimal on a headless Linux box, NAS, or Windows background service.
- Decisions: D-110 (M23 CLI & daemon), D-103 (pluggable trackers), D-55 (single user).

## Scope

**In:**
1. **`enten-core` workspace crate:** move non-UI business logic (DB writer, parser, sources, torrent/HTTP engine, Safety Check F31/F121, follow rules & scheduler, pluggable trackers, backup) into a clean Cargo workspace crate shared by `src-tauri` (GUI) and `enten-cli` (CLI/daemon).
2. **`enten` CLI (`clap`):**
   - Mode-scoped commands (`--mode anime|manga`, defaulting to last mode or config; never mixes modes).
   - Subcommands: `status`, `search <query>`, `add <magnet|file|url>`, `downloads [list|pause|resume|remove]`, `library [list|show|mark]`, `rules [list|dry-run|run]`, `sources [list|check|install]`, `sync [now|status]`, `backup [create|verify]`, `daemon`.
   - `--json` flag on every command for clean scripting and piping (M25 automations can call it directly).
3. **Headless daemon (`enten daemon`):**
   - Runs the torrent engine, Safety Check pipeline, M09 follow-rule poller, and optional LAN/Tailscale sync listener (M26) without opening a window.
   - Single-lock coordination with the GUI: if the daemon is running, the GUI attaches to or cleanly hands off the DB/engine lock instead of corrupting SQLite.
   - Example `systemd` unit (Linux) and Windows service / scheduled-task instructions in docs.

**Out:** A web UI bundled into the daemon (LAN remote lives in M19; Wi-Fi streaming lives in M26); any cloud relay or Enten account; hardcoding AniList in CLI output.

## Tasks

1. Convert `src-tauri` into a Cargo workspace with `crates/enten-core`, `crates/enten-cli`, and `src-tauri`. Keep all existing `cargo test` suites green.
2. Design the `clap` CLI surface with consistent flags (`--mode`, `--json`, `--data-dir`, `--portable`, `--quiet`).
3. Implement SQLite/engine single-writer lock & local IPC socket (Unix domain socket / Windows named pipe) so CLI commands talk to a running daemon (or GUI) cleanly, or run standalone when neither is running.
4. Implement `enten daemon` with graceful `SIGINT`/`SIGTERM` shutdown (flushes torrent resume data and closes DB cleanly).
5. Ensure secrets still come from OS keychain (or encrypted local secret store when running on a headless server without a desktop keyring, documented clearly with fail-closed behavior).

## Acceptance criteria

- `enten search --mode anime "fixture" --json` returns valid JSON matching the GUI's source aggregation.
- `enten daemon` runs on Linux and Windows with zero WebView dependencies, executes M09 follow rules on schedule, runs F31/F121 Safety Checks, and shuts down cleanly on `SIGTERM`.
- Running `enten` CLI commands while the GUI or daemon is open never causes SQLite `SQLITE_BUSY` corruption.
- `src-tauri` compiles and passes all existing tests using `enten-core`.

## Tests

- Workspace unit & integration tests for `enten-core`, CLI argument parsing, `--json` schema snapshots, and daemon start/stop + lock hand-off tests.

## Verification

```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
```

## Done when

`enten-core` powers both the Tauri desktop app and the `enten` CLI/daemon, all workspace tests pass, and headless operation works end-to-end with low resource usage.
