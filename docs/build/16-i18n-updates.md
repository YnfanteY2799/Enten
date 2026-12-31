# M16 — More languages and calmer updates ("Every Language", v1.3)

## Goal

A translation workflow beyond `en`/`es`, plus a beta update channel that never interrupts an active download.

## Context

F23 (already shipped in M13), F22, ROADMAP-POLISHED 第三章.

## Scope

**In:** catalog workflow, contributor guide, pseudo-locale CI, next locales only if translations exist (do not machine-translate by default), locale-aware dates/sizes, updater: beta channel, in-app notes, "remind me later", pause when downloads are active, optional staged rollout via a static signed manifest (no tracking server).

**Out:** An Enten-operated user telemetry channel.

## Tasks

1. Extract all remaining strings. Add a `pseudo` locale in CI that fails on concatenation bugs.
2. Updater UX as above.

## Acceptance criteria

A new locale can be added without code changes (catalog only). An update is not applied mid-download.

## Tests

Pseudo-locale CI. Updater "busy download" guard unit test.

## Verification

`bun run typecheck` and the i18n CI job.

## Done when

Roadmap 第三章 "Done when" is met.

---

## v1.52 addition: Portable mode (small add-on, 31 Dec 2026, D-107)

Add an optional **Portable mode** so Enten can run from a USB drive or self-contained folder without writing to `%APPDATA%` / `~/.local/share`:

- **Activation:** detected at startup if a sentinel file `portable.txt` sits beside the executable OR `--portable` is passed on the command line (also respected by M23 `enten` CLI).
- **Storage layout:** stores `enten.db`, `settings.json`, caches, and logs inside a `data/` folder beside the executable.
- **Secrets:** never writes plaintext tokens into `data/`. Uses OS keychain scoped to the portable install ID when available, or prompts for an optional local encrypted vault passphrase (Argon2id + XChaCha20-Poly1305) when moving between machines.
- **Updater interaction:** in portable mode, F22 notifies about updates and offers a portable zip/download link rather than running an MSIX/system installer overwrite.
