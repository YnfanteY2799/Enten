# Enten docs — start here

**Docs v1.16 · 13 Dec 2026 (America/Santo_Domingo).** RC-19: People, Journal, Watch Party, unified player, Design switcher, Favorites, daily touches, card styles, Settings search (F149–F174, D-65…D-74). Before that, docs v1.15: RC-18: Library, Following, sidebar sub-menus, kaomoji, blur strength (F113–F119), and the approved backlog F120–F148 in seven phases (D-60…D-64). Enten 淵天 is a local-first Tauri 2 app (Rust + librqbit, React 19 + TypeScript) that finds, downloads, files and opens **anime and manga** from sources the user adds. It ships no sources.

This folder is the repo's `docs/`. Paths written like `docs/reference/ipc.md` are relative to the **repo root**; links are relative to the file.

## Read in this order

**If you are Yassett (human):**

1. [`OVERVIEW.md`](OVERVIEW.md) — the big picture in one page.
2. [`STATUS.md`](STATUS.md) — what is actually built in the repo today.
3. [`DECISIONS.md`](DECISIONS.md) — everything settled, with dates. Newest: D-65…D-74 (RC-19 scope, People, Favorites, Watch Party, player, Design switcher, card styles, Settings search, inbox / undo / drop, setup steps). Then D-60…D-64 (blur strength; iPhone / iPad out of scope; RC-18 screens; the approved backlog in phases; streaming safety). Then D-59 (blur effects), D-58 (Stats road with hover decorations and four layouts, the Recap story). Before that D-55…D-57 (single user, no profiles; passive port check; configurable disk reserve, confirmed shortcuts and Network group). Before that D-48…D-54 (F93–F108 placement and milestones, no blur/scale transitions).
4. [`CHANGELOG.md`](CHANGELOG.md) — what changed in each docs version.
5. Friendly reading in [`human/`](human/): [`SPEC.md`](human/SPEC.md), [`EXTENSIONS.md`](human/EXTENSIONS.md) (sources and safety), the roadmaps.

**If you are a coding agent:**

1. [`AGENTS.md`](AGENTS.md) — rules, stack, how to work, milestone map. Read once per session.
2. [`STATUS.md`](STATUS.md) — start from the real state, not from the milestone list.
3. The one milestone you are on in [`build/`](build/) and only the reference docs it lists.
4. [`DECISIONS.md`](DECISIONS.md) wins over any older paragraph. `reference/` wins over `human/`.

## Map

| Folder / file | What it is |
|---|---|
| `AGENTS.md` | Entry point for agents: non-negotiables, conventions, verification, milestone map |
| `OVERVIEW.md` | Architecture and how the docs fit together (human) |
| `STATUS.md` | What exists in code at a given commit |
| `DECISIONS.md` | Single decisions log |
| `CHANGELOG.md` | Docs versions, newest first |
| `MERGE-NOTES.md` | Detailed per-version notes (history; CHANGELOG is the short form) |
| `build/00…31-*.md` | One file per milestone, in order (00–14 MVP incl. 04b/06b/06c/06d and 11 Music; 15–22 Polished incl. 18b; 23 withdrawn; 24–29 & 31 later; the player follow-up M18b dropped; M30 skipped). Since v1.60 (D-116): Music is M11 and every milestone from the old 11 up is one number higher |
| `human/` | Friendly SPEC, EXTENSIONS (sources + safety), ROADMAP-MVP, ROADMAP-PHASES, ROADMAP-POLISHED |
| `reference/` | Contracts: `SPEC-technical.md`, `ipc.md`, `sources.md`, **`enten-package.md`** (new), `extensions-research.md` (background), `mihon-compat.md`, `safety.md`, `security-lock.md`, `stats-road-recap.md`, `sources-page.md`, `download-controls.md`, `music.md`, `home.md`, **`library.md`** (M08), `sync.md`, `polished-features.md`, `design-system.md`, `globals.css`, `settings.schema.json`, SQL schemas and drafts |
| `reference/schema/` | JSON Schemas (source manifest, repo index) and examples. **The app embeds `source-manifest.v1.json` at build time.** |
| `proposals/` | Closed idea list mapped to feature numbers |

Designs (`design/rc-*`, clickable HTML prototypes, PNGs) are **not** in the repo. They live next to `docs/` in the docs zip; the current one is **RC-19** (People, Journal, Watch Party, one player, Design switcher, Favorites, card styles, Settings search), built on RC-18 (Library, Following, sidebar sub-menus, kaomoji, blur strength), built on RC-17.1 (Settings → Appearance → *Blur effects*) and RC-17 (Stats: a road that reacts to the hovered cover, four layouts, a Recap story), built on RC-16 (single user: no profiles, a PIN lock, Settings → Devices, passive connection check, configurable disk reserve), RC-15 (network, desktop and player features F93–F108) and RC-14 (the lock in Setup, Security settings). The prototype is a design base and reference, not a pixel-perfect spec; the repo's look wins (D-57).

## The source model in 30 seconds (v1.9)

- A **source** is one site. An **extension** is what you install: a signed **`.enten`** zip, or a bare `.json` manifest. One extension can hold several sources.
- **Tier 1:** declarative JSON manifests (`rss`, `torznab`, `json`, `html`), for torrent indexes and simple sites. No code. **Built.**
- **Tier 2:** `type: "wasm"`: a sandboxed WebAssembly component that can only call a few host functions (checked fetch to declared hosts, HTML, regex, JSON, Base64, its settings). For sites like JKAnime. **Planned for v1.x, after torrents work.**
- QuickJS / JavaScript sources are **withdrawn**. Cloudflare / captcha / login sites are **deferred**.
- Install from a repo URL, or **from a file** (pick or drag). Same preview and permission sheet either way.

Contract: [`reference/enten-package.md`](reference/enten-package.md). Why: [`reference/extensions-research.md`](reference/extensions-research.md).

## Commands

From the repo root: `bun install`, `bun run td` (Tauri dev), `bunx tsc --noEmit`, `bunx biome check .`, `cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings`. Details: `AGENTS.md` §8.
