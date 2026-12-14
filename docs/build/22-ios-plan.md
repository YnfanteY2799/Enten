# M22 — iOS plan ("Across the Sea") — withdrawn

> **Withdrawn in docs v1.15 (D-61, 13 Dec 2026).** iPhone and iPad are out of scope: Enten is not meant for them (Yassett, t98u). Nothing in this file is planned; it is kept as history.


## Goal

Produce a written plan and any preparatory abstractions — not a rushed App Store binary. Apple policy, background limits, and the ban on loading extra native code all apply. Tier 1 manifests can run; WASM only if an interpreter path is viable; torrents in the background will be constrained.

## Context

- OVERVIEW.md platforms; SPEC platforms / §15
- `docs/human/EXTENSIONS.md` (iOS vs APKs, Play/XProtect limits)
- ROADMAP-POLISHED 第九章

## Scope

**In:** a plan document in the repo (`docs/ios-plan.md`), API gap list (SAF vs Files, background, player URL schemes from F20), what will be cut or desktop-only, legal/App Review risks (honest, not legal advice).

**Out:** Shipping an iOS client in this milestone, JIT WASM, claiming Play Protect / on-device AV exists.

## Tasks

1. Write the plan. List every IPC command that cannot work as-is.
2. Identify shared code that already is mobile-safe vs desktop-only (librqbit background, MpCmdRun, folder paths).
3. Do not implement a store build unless the user explicitly starts a new implementation milestone after accepting the plan.

## Acceptance criteria

The plan is specific enough that a later milestone can be scheduled without rediscovering App Review or background limits. No iOS binary is required.

## Tests

None required.

## Verification

The plan is reviewed by the user.

## Done when

`docs/ios-plan.md` exists in the app repo and the user has accepted or amended the cuts.
