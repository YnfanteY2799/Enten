# M29 — Your collection, owned and official

> Added in docs v1.52 (31 Dec 2026, D-110). Approved by Yassett as Option A: track physical volumes and Blu-rays you own, spot gaps, and see where a series is officially available.

## Goal

Give collectors a first-class way to track physical manga volumes and anime Blu-rays/DVDs they own, spot missing volumes in a run, keep a wishlist, scan ISBN barcodes on Android, see official/legal streaming and store links via the pluggable tracker layer, and get notified when an official release drops.

## Context

- M08 Library & Series page (`docs/reference/library.md`).
- M09 pluggable tracker & metadata layer (`09-rules-scheduling.md`, D-103): generalizes `externalLinks` (from AniList and other providers that expose official links) without hardcoding AniList.
- Android app (`13-android.md`) for ISBN barcode scanning.
- Decisions: D-110 (M29 approved as Option A), D-61 (no iOS/iPadOS).
- Suggested migration: `0054_owned_collection.sql` (or next available `0048+` number).

## Scope

**In:**
1. **Physical collection tracker (mode-scoped):**
   - Manga mode: track owned physical volumes (volume number, edition/publisher, language, ISBN-13, condition/notes, purchase date/price optional).
   - Anime mode: track owned Blu-ray / DVD box sets and discs (edition, region, volume/episode span, barcode/EAN, notes).
2. **Gaps & wishlist:**
   - Automatic gap detection (*You own vols 1–4, 6–9 — missing vol 5*) shown subtly on the Series page and in a dedicated *Collection* view.
   - Wishlist shelf for volumes/sets you plan to buy, with export (CSV/JSON) for shopping trips.
3. **ISBN / barcode scan on Android:**
   - Camera barcode scanner in the Android app (M13) to scan an ISBN-13 / EAN on a physical manga volume or Blu-ray, match it to a series/volume, and mark it owned in one tap.
4. **Official & legal availability links:**
   - Surface official streaming, digital store, and publisher links from the active tracker provider's `externalLinks` (e.g. AniList `externalLinks` and equivalent fields on other M09 providers) on the Series page under *Official & owned*.
   - Works gracefully in Local-only mode (user can still add their own links or track physical volumes with zero network calls).
5. **Notify when official:**
   - Opt-in per-series toggle (*Notify when officially available*) that checks cached tracker metadata / `externalLinks` on the normal refresh cadence and raises a calm notification (respecting M25 quiet hours) when a new official stream or licensed volume appears.

**Out:** Scraping retail store prices or running an affiliate/shopping engine; mixing anime Blu-rays and manga volumes in one view; requiring AniList (must work through M09's provider abstraction and in Local-only mode).

## Tasks

1. Add migration `0054_owned_collection.sql` for `owned_items` (series_id, mode, kind `volume|bluray|dvd|boxset`, label/number, isbn, edition, status `owned|wishlist`, notes, acquired_at) and `official_alerts` (series_id, last_seen_links_hash, enabled).
2. Implement gap detection and collection summary queries in `src-tauri/src/collection/`.
3. Generalize `externalLinks` ingestion inside M09's metadata providers so official links are cached cleanly regardless of main tracker.
4. Build the *Official & owned* section on the Series page and the *Collection* / *Wishlist* view in Library (respecting anime/manga separation and the Enten aesthetic).
5. Add Android camera ISBN-13 / EAN scanner integration (behind Android feature gate) that resolves to `owned_items`.
6. Wire *Notify when official* into the notification dispatcher (and M26 `official.released` event).

## Acceptance criteria

- Marking volumes 1, 2, 4 owned on a manga series highlights volume 3 as a gap and lets the user add it to the Wishlist in one click.
- Official links from the user's chosen tracker provider render cleanly on the Series page; Local-only mode still lets the user manage physical items and wishlist with zero network errors.
- Scanning a valid ISBN-13 on Android matches or prompts to link the volume cleanly.
- Anime Blu-rays and manga volumes stay strictly separated by mode.

## Tests

- Rust unit tests for volume gap detection (ranges, specials, box sets covering episodes 1–12), ISBN-13 check-digit validation, and `externalLinks` diff detection for *Notify when official*.

## Verification

```bash
cd src-tauri && cargo test collection::
bunx tsc --noEmit && bunx biome check .
```

## Done when

Physical volume/Blu-ray tracking, gap detection, wishlist, Android ISBN scan, official links via the pluggable tracker layer, and *Notify when official* alerts all work cleanly.
