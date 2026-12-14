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
