# Enten: all phases, in order, with dependencies

> **TL;DR** Yassett approved every feature idea for the polished version. This page orders them. The **MVP** stays lean: it grows by only three small things (open-in-Enten, tracker list import, an accessibility slice). **v1.x ("Season 2")** is unchanged: the player, the phone remote, stats and recap, collections, cleanup. **Polished 1.0** is the approved wave: 6 arcs, **22 new features plus 8 additions to existing ones**, about **17 months** for one developer (about 15.5 with the reader arc in parallel). The detailed contract for every feature is [`docs/reference/polished-features.md`](../reference/polished-features.md).

*Durations are rough and for one developer: S ≈ 1 week, M ≈ 2.5 weeks, L ≈ 6.5 weeks. They are planning aids, not promises. "MVP", "v1.x" and "Polished 1.0" are **phase names**, not version numbers; the real version numbers are decided when each ships.*

**Rules for ordering**
1. **Local-first and no Enten server** never bends (SPEC §20). Every optional network call is in the ledger (`polished-features.md` §3) and off by default.
2. **Nothing in the MVP waits for Polished.** Only the three MVP additions below are pulled in.
3. **Dependencies decide order**, then value. Features that need the built-in player (F37) cannot start before it.
4. **Schema-heavy first.** Household profiles (F63) rewrites per-user queries, so it goes first in Polished, before more per-user tables appear.
5. **Design before code.** F35–F63 have no prototype yet; each arc starts with a design pass (RC-05, in the RC-04 visual language).

---

## 1. Phase overview

| Phase | What ships | Features | Rough size |
|---|---|---|---|
| **MVP** | The usable desktop app + Android beta (`ROADMAP-MVP.md`) | F1–F36 (F34's Suwayomi bridge and the finish of F36 are not MVP) | 16.5 wk planned **+ ≈ 4–5 wk** for F3 open-in-Enten (1), F35 (2.5), F36 slice (1.5) |
| **v1.x "Season 2"** | Polish, player, remote, recap, collections (`ROADMAP-POLISHED.md`, arcs 1–9) | F36 (finish), F37, F38, F39, F40, F41 | ≈ 23 wk (unchanged) |
| **Polished 1.0** | The approved feature wave (arcs 10–15 below) | F42–F63 plus the merged extensions to F7, F8, F10, F14, F25, F27, F28, F29 | ≈ 75 wk sequential; ≈ 68 wk with arc 13 in parallel |
| **Later** | Not approved | Suwayomi bridge (F34), light novels, streaming while downloading, debrid, WASM plugins, per-source logins, custom covers, subtitle download, Kitsu list import | n/a |

## 2. Dependency map

```mermaid
flowchart LR
  subgraph MVP
    F3[F3 engine + open-in-Enten]
    F2[F2 matching]:::m
    F6[F6 library]:::m
    F7[F7 series page]:::m
    F8[F8 reader]:::m
    F15[F15 trackers]:::m
    F25[F25 release prefs]:::m
    F26[F26 Up Next]:::m
    F27[F27 filler markers]:::m
    F28[F28 calendar]:::m
    F31[F31 Safety]:::m
    F34[F34 Mihon compat]:::m
    F35[F35 list import]
    F36a[F36 a11y slice]
  end
  subgraph v1x[v1.x]
    F37[F37 player]
    F41[F41 LAN remote]
    F38[F38 stats + recap]
    F39[F39 collections]
    F40[F40 cleanup]
    F36b[F36 a11y finish]
  end
  subgraph P1[Polished 1.0]
    F63[F63 profiles]
    F54[F54 relation map]
    F53[F53 link-up]
    F55[F55 characters]
    F48[F48 alerts]
    F51[F51 estimates + plan]
    F46[F46 spoiler shield]
    F57[F57 recommendations]
    F52[F52 journal]
    F44[F44 subtitles]
    F42[F42 skip]
    F43[F43 next-up]
    F45[F45 capture]
    F56[F56 discover]
    F47[F47 watch party]
    F49[F49 image tools]
    F50[F50 bookmarks]
    F61[F61 hardlink]
    F60[F60 repair]
    F59[F59 travel pack]
    F62[F62 remote engine]
    F58[F58 Create Source]
  end
  F34 --> F35
  F15 --> F35
  F2 --> F54
  F54 --> F53
  F54 --> F57
  F38 --> F57
  F54 --> F48
  F7 --> F55
  F37 --> F44
  F37 --> F42
  F37 --> F43
  F37 --> F45
  F37 --> F47
  F42 --> F43
  F27 --> F43
  F26 --> F43
  F25 --> F43
  F45 --> F56
  F8 --> F49
  F8 --> F50
  F6 --> F60
  F31 --> F60
  F3 --> F61
  F40 --> F61
  F61 --> F59
  F3 --> F62
  F41 --> F62
  F31 --> F62
  F15 --> F52
  F46 -.-> F43
  F46 -.-> F54
  F63 -.->|"profile_id on new tables"| P1
  SDK[source SDK + stable manifests, v1.x arc 4] --> F58
  F14[F14 sources]:::m --> F58
  classDef m fill:#eee,stroke:#999;
```

*Solid arrows are hard dependencies; dotted are "honours" or "should come first".*

## 3. MVP additions (kept deliberately small)

| Feature | Where in the MVP milestones (`SPEC-technical.md` §21) | Effort |
|---|---|---|
| **F3 open-in-Enten + drop folder** | M2 (with Downloads and single-instance); Android intent filters in M6 | S |
| **F35 tracker list import** | Logic in M1 (shares code with F34 and the AniList client); the Setup/Settings entry points in M2 and M7 | M |
| **F36 accessibility slice** | Rules from M2 on (focus, names, tokens); screen-reader audit in M7 | M (spread out) |

Everything else approved is **not** in the MVP.

## 4. v1.x "Season 2" (unchanged arcs, now with feature numbers)

Arc 2 *Feather-light* also **finishes F36**. Arc 5 *Silver Screen* = **F37** (the gate for F42–F47). Arc 6 *Remote Control* = **F41**. Arc 7 *Year in Review* = **F38**. Arc 8 *Shelves & Tidying* = **F39 + F40**. Details in `ROADMAP-POLISHED.md`.

## 5. Polished 1.0 arcs, in order

| Arc | Name | Features | Needs | Size |
|---|---|---|---|---|
| **10 · 第十章** | **Many Hands** | **F63** household profiles | the MVP schema; do it before any other per-user table lands | L ≈ 6.5 wk |
| **11 · 第十一章** | **Know Your Shelf** (metadata and local intelligence; no player needed) | **F54** relation map → **F53** link-up, **F55** characters & voice actors, **F48** season/movie alerts, **F28** chart + trailers + `.ics`, **F46** spoiler shield, **F51** time estimates + catch-up plan, **F52** journal, **F57** recommendations (after F54 and F38) | F2, F7, F15, F38 | 6 M + 3 S + F28 ≈ 18 wk |
| **12 · 第十二章** | **On Screen** | **F44** subtitles, **F42** skip, **F27** canon-only, **F43** next-up (both modes), **F45** capture → **F56** discover, **F47** watch party last | **F37**, F26, F25 | ≈ 20 wk |
| **13 · 第十三章** | **Reader Craft** (can run in parallel with 11 or 12) | **F8** modes/auto-detect, **F7** volume covers, **F49** image tools, **F50** bookmarks | F8 | ≈ 7 wk |
| **14 · 第十四章** | **Plumbing & Power** | **F61** hardlink/reflink, **F60** repair, **F25** group trust, **F29** presets, **F10** phone push, **F14** permission audit, **F59** travel pack, **F62** remote engine (needs F41) | F31, F40, F41 | ≈ 16.5 wk |
| **15 · 第十五章** | **Open Workshop II: Create Source** | **F58** builder | stable manifests, `enten-source validate`, F14 | L ≈ 6.5 wk |

**Why this order**
- Arc 10 first: profiles touch every query; paying that cost once, early, avoids reworking later tables.
- Arc 11 next: biggest value for watchers and readers, needs nothing but AniList and the MVP.
- Arc 12 needs the v1.x player; it is the arc people will feel most.
- Arc 13 is independent and small, so it fills gaps (or runs alongside).
- Arc 14 is plumbing: valuable, but nobody notices until it is missing. F62 waits for F41's protocol.
- Arc 15 last on purpose: the builder is only as good as the manifest types and the test panel under it, and must not delay Search, Safety or backups.

```mermaid
gantt
    title Polished 1.0 (illustrative, starts after Season 2; ≈ 68–75 weeks)
    dateFormat  YYYY-MM-DD
    axisFormat  %b %y
    section Foundations
    10 Many Hands (profiles)        :a10, 2028-01-03, 46d
    section Metadata & intelligence
    11 Know Your Shelf              :a11, after a10, 126d
    section Player features
    12 On Screen                    :a12, after a11, 140d
    section Reader (parallel)
    13 Reader Craft                 :a13, after a10, 49d
    section Plumbing
    14 Plumbing & Power             :a14, after a12, 115d
    section Builder
    15 Create Source                :a15, after a14, 46d
```

## 6. Biggest risks to the schedule

1. **F63** touches every per-user query; if it slips, everything behind it slips.
2. **AniList** is currently degraded to 30 requests/minute and forbids mass collection; arc 11 leans on it (batched, cached, on-demand).
3. **libmpv + FFmpeg licensing** (LGPL builds only) gates arc 12.
4. **F47 watch party** needs relay infrastructure the user must provide or accept (default: ask).
5. **F56 manga half** is unverified; it may ship anime-only.
6. **F62** is large and its surface is two third-party APIs plus path mapping.

*Related: [`polished-features.md`](../reference/polished-features.md) (contracts), [`SPEC.md`](SPEC.md) (plain-language feature list), [`ROADMAP-MVP.md`](ROADMAP-MVP.md), [`ROADMAP-POLISHED.md`](ROADMAP-POLISHED.md).*
