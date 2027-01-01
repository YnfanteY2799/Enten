# RC-22 / v1.19 Leftovers — Rebased on v1.52 (31 Dec 2026)

> Carried over from the earlier v1.19 draft package (`enten-agent-docs.zip`, originally drafted against `2bb638e`). Re-checked against the real repo at `e44e6faa` (v1.51) on 31 Dec 2026 and renumbered under **D-113**. New migrations start at **`0048`**.

## What is already built in the repo (do NOT rebuild)

When cross-checked against `e44e6faa`, several RC-22 items were already built during M08, M10, and M18:

- **F186 / F193 (core reading formats & EPUB novels):** paged/webtoon auto-detect and EPUB light novels are built in M10 (`reference/reader.md`, `reference/novel.md`, migrations `0041`–`0043`). Only optional comic guided panel zoom and tankōbon `.cbz` splitting remain as future polish.
- **F190 (unmatched local files review & episode copy picker):** built in M08 (`reference/library.md`, *Unsorted* & release options in v1.51).
- **F192 (subtitle voice-fit, dialogue lines & clearer voices):** built in M18 (`reference/player.md`, D-95, D-102).
- **Hidden categories behind lock & merge/split entries** (from the roadmap report): already built in M08 (migration `0028_hidden_categories.sql` and D-93).

## Carried-over items (not yet built)

### 1. Settings → Appearance (M14)
- **F177 — 28 Built-In Palettes + Custom Theme Maker (D-113):**
  - Add the **4 Ghost of Tsushima palettes** (`sakai` 境井, `tsushima` 対馬, `samurai` 侍, `ghost` 冥人) alongside the existing 24 palettes for 28 total (112/112 WCAG AA pass).
  - **Custom Theme Maker** inside Settings → Appearance alongside the Live Preview: fork any of the 28 built-in palettes, token-only editor (no raw CSS injection) for Light & Dark bases (Background/Paper, Card, Ink, Anime accent, Manga accent + OLED dark base toggle; surfaces/borders/muted auto-derived), live WCAG AA contrast badge + one-click *Fix contrast*, persisted in `settings.json` (`customThemes`), and 1-click Share / Import via `enten-theme:v1:<base64url>` or `.enten-theme.json`.

### 2. Optional Debrid Cache (M17)
- **F185 — Optional Debrid Cache (D-113):**
  - Opt-in support for **Real-Debrid**, **TorBox**, **AllDebrid**, and **Premiumize**. Off by default.
  - User API key stored strictly in OS keychain (`secret_ref`, never SQLite, `settings.json`, or logs).
  - When enabled, shows `Cached ⚡` badges on cached releases in Search, Series, and Home, and downloads/streams via Enten's Direct HTTP engine (still routed through F31/F121 Safety Check before filing).

### 3. Sources (M09 / M14 / M17)
- **F178 — Backup Sources per Title (M09 + M17):** link a secondary fallback source per series so missing chapters/episodes or dead domains automatically fail over, keeping series readable/updated when a primary source dies. *Built for rules with M09 step 6 (`trackers-rules.md` §6); the part of M17 is open.*
- **F179 — Custom Mirror / Base URL Override & Version Rollback (M17):** per-source mirror URL override with inline *Save & test*, plus 1-click rollback/pin to the previous working adapter version.
- **F180 — Clickable Health-Ribbon Diagnostics & Coverage Glance (M14):** clicking any dip on the Sources health ribbon shows exact cause (DNS block, TLS timeout, HTTP 503, Cloudflare challenge, parser mismatch, VPN route); coverage glance shows covered vs missing release lanes per mode.

### 4. Downloads (M21)
- **F181 — Move Storage Without Breaking Seeding:** relocate completed downloads between drives (e.g. SSD → archive HDD) while preserving active seeding and ratio.
- **F182 — Live Tracker Status & Dead-Tracker Filter:** live per-transfer torrent tracker status (`Working`, `Unregistered`, `Timeout`, `Dead`) with quick filter chips.
- **F183 — Pre-Add Batch File Picker:** interactive file tree before allocation with one-click presets (*Skip NCOP/NCED & Menus*, *Only unwatched episodes*).
- **F184 — Queue Search & Multi-Select Bulk Bar:** text filter over the active queue plus multi-select bulk actions (Pause, Resume, Move Storage, Clear).

### 5. Search (M09)
- **F187 — Absolute ↔ Seasonal Episode Search & Alias Expansion:** query both `S4E01` and absolute `60`, and expand synonyms via M09's pluggable tracker/metadata layer (never hardcoded to AniList). *Built with M09 step 6.*
- **F188 — Negative Search Chips & Smart Paste:** exclusion chips (`-720p`, `-dub`, custom `-tag`) plus instant detection of pasted `magnet:?`, `.torrent` URLs, or tracker links (AniList / MAL / Kitsu) with 1-click action pills. *Built with M09 step 6.*
- **F189 — Library-Aware & "Best Pick" Row Signals:** inline pills (`Matches rule`, `SeaDex Best`, `On disk`, `Watched`, `BD upgrade over WEB`). *Built with M09 step 6, without SeaDex.*
