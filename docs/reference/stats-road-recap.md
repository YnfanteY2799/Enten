# The road so far and the Recap (F109 · F110 · F111)

> Docs v1.13 · 12 Dec 2026 · design **RC-17** (`design/rc-18/enten-rc18.html` (RC-17 / RC-17.1 screens unchanged; RC-17.1 html archived in `enten-agent-docs-v1.14.zip`, RC-17 in `enten-agent-docs-v1.13.zip`), `#/Stats`, `#/Stats/recap`). Extends **F38** (Statistics + yearly recap) and **F78** (Stats profile). Asked by Yassett (t89u): "can we improve this component and make it more dynamic, has a 'hovered item aware decorations', and even more dynamic variants, also, let's add a 'Recap' functionality on this session, that makes a really well animated 'Spotify Wrapped' like animation/thing". Decision: **D-58**.
>
> The prototype is a **design base and a reference, not a pixel-perfect spec** (D-57). Copy the structure, states, wording and choreography; where it differs from the repo's look, the repo wins.

## 1 · "The road so far" (道), F109 · v1.x

One stop per series the user **finished or touched this year** in the current mode, in the order they were first touched (the month of the first `history` row of the year for that series). The last stop is labelled **Now**. Anime and manga are separate roads.

### 1.1 Stop data

| Field | Source | Shown as |
|---|---|---|
| title, jp title, cover | `series.title_user ?? title_english ?? title_romaji`, `title_native`, `cover_url` | card + chip |
| month | first `history.at` of the year for the series (local time) | month label (`Jan` … `Dec`, last = `Now`) |
| units | count of `history` rows with `event = 'completed'` this year (anime episodes, manga chapters) | "12 of 23 episodes" / "78 of 79 chapters" (`series.total_units` when known) |
| hours | anime: Σ `units.duration_s` of those units (fallback 24 min); manga: chapters × 5.5 min (no reading timer exists; labelled as an estimate in the tooltip) | "4.7 h" |
| score | `library_items.score` (0–10) | "★ 7.9" (hidden when unscored) |
| status | `library_items.list_status` + `series.status` | "Finished in March", "Still airing", "Still watching", "Still reading" |
| ring | not finished (`list_status <> 'completed'`) | primary ring on the cover |
| season | month → Winter (Jan–Mar), Spring (Apr–Jun), Summer (Jul–Sep), Autumn (Oct–Dec) | Seasons ribbon |
| genre | first of the year's top-4 genres the series has (`metadata_json.genres`), else its own first genre | Constellation cluster |

Incognito series (`series.incognito = 1`) and soft-deleted history (`history.deleted_at IS NOT NULL`) are **never** included, in the road, the recap or the share image.

### 1.2 Hover-aware decorations

When a cover is **hovered (mouse), focused (keyboard) or tapped (touch)**, stop *i* becomes the **lit stop**:

1. **The road fills to it.** A second, brighter brush stroke over the base road animates its stroke progress (`pathLength`) from the start to the lit stop (≈ 0.55 s, ease-out). Leaving the stop drains it.
2. **Neighbours react.** Stops *i − 1* and *i + 1* lift 3 px and their dots warm to the mode colour.
3. **The month label lights up** in the mode colour with a short brush underline that draws on.
4. **A detail chip** appears beside the card: title + kanji title, "*n* of *total* episodes · *h* h", "★ score · status". On touch the chip has **Open**.
5. **The rest dims** to ≈ 42 % opacity (not the lit stop, not its neighbours).
6. **An ink ensō** is brushed around the lit stop's dot (SVG stroke through the shared `#enten-ink-u` displacement filter).

The lit cover itself lifts 7 px, tilts ±2.5° and grows to 1.06 (decorative scale; allowed by D-54/D-57(d)). Touch: the **first tap lights** the stop, the **second tap (or Open) opens** the series; tapping empty road clears it. Keyboard: Tab moves stop to stop and lights each; Enter opens. Switching layout clears the lit stop.

### 1.3 Layouts (variants)

Picked with the repo's **Segmented** (sm) above the road: **Road 道 · Mountain path 山 · Seasons 季 · Constellation 星** (short labels on phones: Road / Path / Seasons / Stars). Each variant is a pure layout function `layout(variant, width, stops) → { w, h, pts[], d, … }`, so a change of variant only moves the stops (transform) and crossfades the decorations.

| Variant | Shape | Notes |
|---|---|---|
| **Road** (default on desktop) | the RC-16 wave: stops evenly spaced left → right, covers alternate above / below | min width 820 px, scrolls sideways below that |
| **Mountain path** (default on phones) | a vertical path that climbs: January at the foot, **Now** at the summit; covers alternate left / right; a faint ink ridge behind | fits 360 px; height = stops × ≈ 100–112 px |
| **Seasons ribbon** | four bands 冬 春 夏 秋 with a count each; stops sit in the band of the season they were first touched in; the road runs through all four | anime: by anime season; manga: by calendar quarter ("the season you read it in") |
| **Constellation** | stops grouped by genre; dashed star lines join the shows of one genre; faint star dust; no chronological road. Hover lights the **constellation lines** of that genre up to the stop | scrolls sideways when wide |

**Default:** `stats.roadVariant = "auto"` → Road at ≥ 640 px, Mountain path below. Picking a variant stores it (Settings key below). Deep links in the prototype: `?road=road|path|seasons|stars`, `?hover=<index>`.

### 1.4 Motion

- **Entry:** when the section scrolls into view the base road **draws on** (`pathLength` 0 → 1, 1.4 s), then the stops rise in one by one (opacity + 14 px translate, 80 ms stagger).
- **Variant change:** stops glide to their new places (spring on `x` / `y` transforms); bands, clusters, ridge and road crossfade (opacity 0.35 s); the new road is drawn in place.
- **Hover:** see §1.2. Stroke progress on an SVG path is a decorative drawing, not a screen transition (D-58 c).
- **Reduced motion:** no draw-on (the road is there), no stagger, stops jump to new places, the lit road and chip appear without animation; dimming, rings, chip and labels still work.

## 2 · Recap (F110 · v1.x; share image F111 · Polished)

A full-screen story of **nine cards** for one year and one mode, opened from **Recap 2026** on Stats (`#/Stats/recap`; the RC-16 `?recap=1` link redirects there). It replaces the RC-16 single-card dialog.

### 2.1 Cards

| # | Card | Content (anime wording; manga in brackets) | Choreography |
|---|---|---|---|
| 1 | **Intro** | ensō draws itself, the year, "Your year in anime [manga]", "Tap or press → to step · hold to pause" | ensō stroke, then staggered rise |
| 2 | **Hours** | "This year you watched [read]" · **4,146** episodes [chapters] · "That's **1,638 hours**, spread over **86 days**, with a **23-day** streak." | counters tick up (1.6 s, ease-out), 時 watermark, screentone |
| 3 | **Top show** | "The one that kept you company" · title · "**41 hours**, including two full rewatches" | cover slides in from the right and settles at −4° |
| 4 | **Top genre** | "You kept coming back to" · **Action** · "31 % of your time" · four covers fan up | covers rise in with an 120 ms stagger; genre kana watermark |
| 5 | **Busiest month** | month name · "468 episodes, more than any other month" · twelve bars, the busiest in gold | bars rise from their baseline (translate inside a clipped bar), 60 ms stagger |
| 6 | **Longest binge** | **11** · "episodes of Dandadan" · "one Saturday night in February" · tally marks 正-style | counter + tally strokes drawn one by one; cover tilts in |
| 7 | **Watcher [reader] type** | a hanko stamp (夜舟 *The Night Ferry* / 通勤 *The Commuter*), one line, the reason in numbers | stamp lands (decorative scale), text staggers |
| 8 | **Road montage** | "From *first* in January to *latest* now." · the year's covers along a drawn road · "*n* stops, *N* stories in all" | road draws (2.2 s), covers drop in along it (200 ms stagger) |
| 9 | **Summary** | a paper share card (totals, top show, genre, busiest month, binge, streak, type, six covers) · **Save image** · **Replay** · **Close** | card rises; Save shows the export result |

**Watcher types** (pick the first that matches; numbers come from the same aggregation): *The Night Ferry* 夜舟 (≥ 50 % of units started 22:00–04:00), *The Weekend Tide* 週末 (≥ 45 % on Sat/Sun), *The Completionist* 完走 (≥ 70 % of touched series finished), *The Sampler* 味見 (≥ 25 series touched, < 40 % finished), *The Steady Hand* 毎日 (streak ≥ 21 days), else *The Wanderer* 旅人. Manga uses *The Commuter* 通勤 (weekday short runs) in place of *The Night Ferry* when weekday sessions average ≤ 3 chapters.

### 2.2 Controls

- **Tap right two-thirds / → / Next** = next card; **tap left third / ← / Previous** = back.
- **Hold** (≥ 220 ms, mouse or touch) pauses; release resumes without stepping. **Space** toggles pause. A "Paused" pill shows.
- **Progress bars** (one per card) fill over 6.5 s per card (transform `translateX`), then it advances; it stops on the last card.
- **Esc / ✕ / Close** returns to Stats. **Replay** restarts at card 1.
- Phones: the story fills the screen and sits above the app's top bar and tab bar. Desktop: a 9 : 16 frame (≈ 86 vh) centred on sumi ink, with ‹ › buttons beside it.

### 2.3 Look

- Card backgrounds are the palette's mode colour mixed into sumi `#0f0d0b` at **8–28 %** (oklab), card 5 uses gold at 26 %; the colour crossfades between cards (two layers, opacity). Text is paper-white at **95 %** (headings, numbers) and **85 %** (everything else) — ≥ 4.5 : 1 on all 17 palettes, light and dark (`design/rc-17/contrast-rc17.md`).
- Type: mincho (Shippori) for the big words and numbers, M PLUS 1 for everything else; tracking-wide caps eyebrows. Ink motifs only (ensō, brush strokes, hanko, kanji watermarks, screentone); no gradients-on-gradients, no glassmorphism, no stock confetti — it should read as Enten, not as a template.
- **Reduced motion:** cards **crossfade** (no slide), counters show their final value, bars, tallies and the road are drawn already, the stamp fades in. Auto-advance and every control stay.

### 2.4 Share image (F111 · Polished)

**Save image** renders the summary card on the device (SVG → PNG via the same renderer as F38) at **1080 × 1920** (story) or **1080 × 1350** (post, the F38 size) into the user's Pictures folder and shows the file name. Nothing is uploaded, no link is made, the image contains no plot text and no incognito titles. In the prototype it is a mock that only shows the confirmation.

### 2.5 Music (note only)

A later hook (with F80 Music) may play an opening from the year's top show under the story; muted by default, never autoplay with sound. **Not in v1.13.**

## 3 · Data and IPC

No new table and **no migration**: everything is computed from tables that exist at `dd1dc2f` (`history`, `units`, `series`, `library_items`) plus the F38 `stats_daily` roll-up when it lands (draft in `schema-v4-polished-draft.sql`). Results are cached in memory per `(year, mode)` and dropped on any `history` write.

### 3.1 Commands (`ipc.md`, Milestone 20)

| Command | Args | Returns |
|---|---|---|
| `stats_road` | `{ year: number; mode: "anime" \| "manga" }` | `RoadStop[]` (§1.1 fields: `seriesId, title, titleNative, cover, month, units, totalUnits, hours, score?, status, ring, season, genre`) ordered by first touch |
| `stats_recap` | `{ year: number; mode: "anime" \| "manga" }` | `Recap` (below) |
| `stats_recap_export` | `{ year; mode; size: "story" \| "post" }` | `{ path: string }` (F111) |

```ts
type Recap = {
  year: number; mode: "anime" | "manga";
  units: number; hours: number; stories: number; activeDays: number; longestStreak: number;
  top: { seriesId: number; hours: number; rewatches: number };
  genre: { name: string; share: number; covers: number[] };          // share = % of time
  months: number[];                                                   // 12 unit counts
  busiest: { month: number; units: number };
  binge: { seriesId: number; units: number; startedAt: number };
  first: number; latest: number; road: number[];                      // series ids
  type: { id: "night-ferry" | "weekend-tide" | "completionist" | "sampler" | "steady-hand" | "wanderer" | "commuter"; numbers: Record<string, number> };
  meanScore: number | null;
};
```

### 3.2 Aggregation (Rust, `stats::recap`)

```sql
-- the year's completed units in one mode, without incognito series or deleted history
WITH done AS (
  SELECT h.series_id, h.unit_id, h.at, u.kind, COALESCE(u.duration_s, 1440) AS dur
  FROM history h
  JOIN units u   ON u.id = h.unit_id
  JOIN series s  ON s.id = h.series_id
  WHERE h.event = 'completed' AND h.deleted_at IS NULL
    AND s.mode = :mode AND s.incognito = 0
    AND h.at >= :year_start AND h.at < :year_end
)
SELECT
  (SELECT COUNT(*) FROM done)                                   AS units,
  (SELECT SUM(dur) FROM done)                                   AS seconds,         -- manga: units × 330 s instead
  (SELECT COUNT(DISTINCT series_id) FROM done)                  AS stories,
  (SELECT COUNT(DISTINCT date(at, 'unixepoch', 'localtime')) FROM done) AS active_days;
```

- **months:** `GROUP BY strftime('%m', at, 'unixepoch', 'localtime')`.
- **top:** `GROUP BY series_id ORDER BY SUM(dur) DESC LIMIT 1`; rewatches = `library_items.repeat_count` change in the year (or units completed twice).
- **genre share:** time per genre from `series.metadata_json → genres` (a series counts toward each of its genres; shares are normalised to 100 % over the top four).
- **busiest:** max of `months`.
- **binge:** sessions = consecutive `done` rows of one series with gaps ≤ 45 min; the longest by unit count.
- **streak:** longest run of consecutive local days in the distinct-day list.
- **type:** hour-of-day and weekday histograms of `done.at` plus finish ratio (`library_items.list_status = 'completed'` among touched series).
- **road:** first `history.at` of the year per series (any event), limited to series with ≥ 1 completed unit, ordered by that time.

Target: **< 2 s** on a 5,000-row history fixture (F38 acceptance), computed off the UI thread.

### 3.3 Settings (`settings.schema.json` → `stats`)

| Key | Type | Default | Notes |
|---|---|---|---|
| `stats.roadVariant` | `"auto" \| "road" \| "path" \| "seasons" \| "stars"` | `"auto"` | auto = Road on wide windows, Mountain path on phones. Written when the user picks a layout. |
| `stats.recapAutoplay` | boolean | `true` | off = the story waits for taps (no timer); Reduced motion keeps the timer unless this is off. |

`settings.rs` already has `stats: Map<String, Value>` at `dd1dc2f`, so these keys pass `deny_unknown_fields` without a struct change; type them when M20 is built.

## 4 · Tests

- **Rust:** fixture histories → `stats_recap` totals, months, binge (gap rule), streak (DST day), incognito excluded, deleted history excluded, manga minutes estimate, type selection table; `stats_road` order and status mapping.
- **Frontend:** `layout()` is pure: snapshot the four variants at 360 / 820 / 1280 px (no overlaps between cards of the same side; constellation width grows with stops); the lit fraction is monotonic; the story reducer (next / prev / hold / pause / last card / replay); reduced-motion paths.
- **Prototype checks (RC-17):** `tools/road-check.mjs` and `tools/recap-check.mjs` (anime + manga, 1440 px + 390 px touch, reduced motion).
