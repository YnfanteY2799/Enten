# M00 — Repo hygiene

## Goal

Make the existing scaffold safe to build on: Rust 1.90+, dependency cleanup, hash router at module scope, window metadata, Biome actually running. CI is deferred until after the MVP. No product features yet.

## Context

- `AGENTS.md` §§3–8
- `docs/reference/globals.css` (copy in M06; do not theme-wire in this milestone)

## Scope

**In:** toolchain, package.json, Cargo.toml metadata, biome, CI, router location, window title / product name, CSP starter, rustfmt/clippy, remove unused deps, add zustand and tanstack query (install only). CI is out of scope until after the MVP.

**Out:** theme FOUC fix (M06), SQLite (M01), any screen UI, rust-analyzer ignored folders only if needed.

## Tasks

1. Add repo-root `rust-toolchain.toml`:
   ```toml
   [toolchain]
   channel = "1.90"
   components = ["clippy", "rustfmt"]
   ```
   If 1.90 cannot be installed, use the newest stable ≥ 1.90 and record it in the PR/commit message.
2. Set `src-tauri/tauri.conf.json`: `productName` to `Enten`, window `title` to `Enten`. Keep `identifier` as `com.enten.app` (settled). Replace `"csp": null` with a tight development CSP that still allows Vite HMR (`http://localhost:1420`, `ws://localhost:1420`, `'unsafe-eval'` only in dev). Production CSP MUST NOT include `unsafe-eval` or remote script sources. Document the two values in a comment or a `csp` section of the conf you can distinguish with Tauri's dev/build.
3. `package.json`:
   - Remove `react-query` and `@loadable/component` (and `@types/loadable__component`).
   - Add `zustand`, `@tanstack/react-query` (v5).
   - Scripts: `"typecheck": "tsc --noEmit"`, `"lint": "biome check ."`, `"format": "biome check --write ."`.
   - The dev script is `"td": "tauri dev"` (run with `bun run td`). Keep Bun as the package manager (`bun install`).
4. Fix `biome.json`: enable the recommended rules (not `"none"`), include `src/**`, exclude `src-tauri/target`, `dist`, `node_modules`. Point CSS at the files that exist (`src/css/**`). Add `@biomejs/biome` as a devDependency.
5. Move the router to module scope. Use `createHashRouter` from `react-router`. Placeholder route elements may remain, but the router object MUST NOT be created inside a component. Prefer `src/router.tsx`.
6. `src-tauri/src/lib.rs`: keep `greet` only if tests still use it; otherwise delete it before M01 lands commands. Add a `src-tauri/src/error.rs` stub (`IpcError`) so later milestones share one type.
7. **Deferred until the MVP is ready** (the app has one user for now). When picked up, add `.github/workflows/ci.yml` that runs on push and pull request: `bun install`, `bun run typecheck`, `bun run lint`, `cargo test --manifest-path src-tauri/Cargo.toml`, `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`. Until then, run the same commands locally.
8. Add `.editorconfig` only if missing. Run `rustfmt`.

## Data contracts

None yet. Do not change `settings.json` keys.

## Acceptance criteria

- `rustc --version` reports 1.90 or newer when the toolchain file is honoured.
- `bun run typecheck` and `bun run lint` exit 0.
- `cargo test` and `cargo clippy -D warnings` exit 0.
- The running window title is `Enten` (verify in `tauri.conf.json`; running `tauri dev` is optional if the runner lacks a display).
- No `react-query` or `@loadable/component` in `package.json` or imports.
- Router is a module-level hash router.

## Tests

- A tiny Rust unit test that `IpcError` serialises to `{ code, message }`.
- Typecheck covers the router file.

## Verification

```bash
bun install
bun run typecheck
bun run lint
cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings
```

## Done when

All acceptance criteria pass. No product UI work has started.
