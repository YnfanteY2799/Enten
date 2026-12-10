# Download controls on the Downloads page (F82) · RC-12 · docs v1.7

> Asked by Yassett (4 Dec 2026, t59u): "can we make it so, the Download related settings are tweakable from the same Downloads page ? idk something like Steam in their downloads page". Prototype: `design/rc-11/` is the base; **`design/rc-12/`** is the contract. Phase **MVP** for the controls, the sheet and the queue (they sit on F4 and F29); the *Direct downloads* group arrives with F64/F66 (v1.x) and per-profile values with F63 (Polished). Effort **M**.

## 0. Principle

Enten's Downloads page stays prose-first. The settings are **not** a second Settings app: the page keeps the few things you reach for while something is downloading, and the rest sits behind one gear. **One store, two doors:** every value is the same setting that Settings shows, so a change on either page appears on the other at once, with an Undo toast. Nothing here is new engine behaviour; it is a new door to F3, F4, F21, F25, F29, F31, F33, F61, F64 and F66.

## 1. On the page (desktop)

Inside the "The last minute" card, under the speed brush line (`Downloads10`, `SpeedControls`):

| Control | Behaviour |
|---|---|
| **Download limit** and **Upload limit** | Pills: *No limit · 1 · 2 · 5 · 10* MB/s (per transfer: *None · 1 · 2 · 5*), plus *Custom* (a number box, Enter commits; decimals allowed). Writes `downloads.limitDownKbps` / `limitUpKbps` (the prototype keeps MB/s). `null`/0 means no limit. |
| **Pause all / Resume all** | One button. Pauses the engine and every direct (HTTP) transfer without losing progress. State: `session.pausedAll` (runtime, survives restart as "paused by you" until pressed again). |
| **Schedule line** | The current weekly-grid rule as one sentence, computed from the F29 grid: "Gaming mode until 11 pm", "Daytime limit until 6 pm, 3 MB/s", "Full speed all week". It ends at the next cell whose state differs (wraps the week; "until tomorrow 9 am" or "until Mon 9 am" when it crosses midnight). A switch turns the whole schedule off (`bandwidth.scheduleEnabled`): "Schedule is off. Full speed all week." The word *week* opens Settings → Bandwidth. |
| **Quick override** | Under the line: *Full speed for 1 h* · *until tomorrow* (6 am local). While active the sentence reads "Override: full speed for 1 h", with "Until 11:40 pm." and *Back to schedule*. Stored as `bandwidth.override { kind, until }`; expires on its own; the manual limit still applies. When the rule is already full speed the buttons read *Ignore the schedule for 1 h*. |
| **Only download while idle** | `bandwidth.idleOnly`: downloads run only after N minutes without keyboard or mouse input (spec default 5, `bandwidth.idleAfterMin`; the prototype shows only the switch), and pause again on input. |
| **Gear** | Opens the **Download settings** sheet (§2). `#/Downloads?settings=1&group=<id>` deep-links a group. |

**Effective speed.** The page shows the result of every rule, in this order: *Pause all* → *schedule* (paused cell: transfers wait, the hero says why) → *limited cell* (alt speed, or the manual limit when lower) → *manual limit* → *per-transfer limit*. The override skips only the schedule. The brush line, the big number, every row and the sidebar ring read this same value.

## 2. The Download settings sheet

A right-side sheet (a full-height sheet on phones; the speed controls appear at its top there, and the page keeps a one-line compact bar: "↓ No limit · ↑ 2 MB/s", the rule sentence, *Pause all* and the gear). Nine collapsible groups; each header shows **one sentence** about the current values ("Up to 3 episodes at once, in the order you set."), a scope tag (*This profile* / *This device*), and opens to a few rows. Each group ends with a link to the full page: **All download settings → `#/Settings?g=downloads`** (or network, safety, storage, notifications, Sources → Direct, Following).

| Group | Rows (setting) | Scope | Feature |
|---|---|---|---|
| **Folders** | Anime folder, Manga folder (`folders.anime`, `folders.manga`), Incomplete folder (`downloads.incompletePath`), Efficient filing copy / move / hardlink / reflink (`filing.linkMode`) | profile (folders, filing), device (incomplete) | F3, F61 |
| **Transfers** | Active at once (`downloads.maxActive`), Queue order mine / newest / smallest (`downloads.queueOrder`), Limits on single transfers (`downloads.perTransferLimits`), Sequential for the next-up one (`downloads.sequentialNext`) | device, profile (order, sequential) | F4 |
| **Seeding** | Share back until ratio (`downloads.seedRatio`), …or this many hours (`downloads.seedHours`), Stop sharing as soon as it finishes (`downloads.stopWhenDone`) | device | F4 |
| **Connection** | Port, UPnP (`downloads.port`, `downloads.upnp`), Encryption prefer / require / off (`downloads.encryption`), Peers per transfer (`downloads.maxPeers`), DHT/PEX/LPD (`downloads.dht`), Bind to interface, VPN kill-switch (`downloads.bindInterface`, `downloads.killSwitch`) | device | F33 (VPN) |
| **Direct downloads** | Connections per file (`directSources.connectionsPerFile`, new, 1–8, default 4; `directSources.maxParallel` stays the files-at-once cap), Files at once per host (`directSources.perHost`, new); host resolvers link to Sources → Direct | device | F64, F66 |
| **Auto-download & rules** | Grab new episodes/chapters automatically (`downloads.autoGrab`; off turns rule matches into Inbox suggestions); link to Following | profile | F5, F25 |
| **Quarantine & safety** | Safety check strict / balanced / off (`safety.level`), Quarantine folder | device | F31 |
| **Storage alerts** | Warn me below N GB free (`storage.alertBelowGb`), Pause the queue when it runs out (`storage.pauseWhenLow`) | device | F21 |
| **When it finishes** | Tell me when an episode/chapter finishes (`notifications.onDownloadFinished`) | profile | F10 |

Wording follows the mode: *episodes* / *chapters*, "the next episode can start playing early" / "the next chapter can be opened while it arrives". Number rows have − / + buttons and a box (Enter or blur commits, clamped to the range); text rows commit on Enter or blur and never save an empty value.

## 3. Queue: Up next and ordering

- The queue is the transfers that are downloading, queued or paused. Drag a row by its handle (also keyboard-reachable ↑ / ↓ buttons and a **Move to top** button, shown on hover and focus; on phones the handle is hidden and *Move to top* stays).
- The first waiting transfer wears an **Up next** tag.
- **Active at once** is a live rule: the first N non-paused transfers run, the rest wait ("Next in line for a free slot"). A queued transfer moved above a running one *jumps the line* and starts; one that stays below keeps its schedule wait ("Waits for Sat 23:00").
- Any manual move switches *Queue order* to **Mine** (and Undo restores the previous order). Newest first / Smallest first re-sort every time.
- Order is stored per profile and mode (`queue_order`).

## 4. Per transfer

The transfer detail sheet gains an **Options** tab, and the Files tab gains check boxes:

| Option | Behaviour |
|---|---|
| **Speed limit** | None · 1 · 2 · 5 · custom MB/s, for this transfer only; shown as "limited to 2 MB/s" under the row. The row is not shown when *Limits on single transfers* is off. |
| **Priority** | High moves it to the top of the queue, Low sends it to the end, Normal leaves it. |
| **Seed until** | Default (global goal) · ratio 1 · ratio 2 · 48 h · no stop. |
| **Files** | A check box per file; unticked files are not downloaded ("2 of 3 files selected"). Files the Safety check skipped stay out either way. |

## 5. Undo, storage and failure

- Every change shows a small toast "*Setting: value*" with **Undo** (5 s; one toast per setting, so typing never stacks them). Undo restores the exact previous value, including a queue order.
- **Prototype storage:** the shared settings store never throws (memory when the viewer blocks Web Storage), all buttons are plain `type="button"` (no forms), so the page works in a sandboxed viewer. The prototype scopes "profile" keys as `key@profileId` (the owner keeps the plain key).
- **Real app:** the engine owns the truth. The UI sends one IPC command per change (below) and re-renders from the settings event, so a failed apply never leaves the toggle lying.

## 6. Rust, IPC and Tauri notes

| Command | Does |
|---|---|
| `downloads_set_limits { down_kbps?, up_kbps? }` | Applies a global limit to the engine. Check what librqbit exposes for rate limiting at implementation time; if it has none, Enten applies a token bucket in its own piece-I/O layer. Per-transfer limits use the same bucket, per torrent. Direct downloads use the same bucket on the HTTP side. |
| `downloads_pause_all` / `downloads_resume_all` | Pauses and resumes every torrent and direct transfer; state is emitted as an event. |
| `bandwidth_set_override { kind, until }` / `bandwidth_clear_override` | Stores the override; a timer in Rust clears it at `until` (not in the UI). |
| `bandwidth_rule_now` | Returns the sentence data (state, end time, limit) so the UI and the tray tooltip agree. |
| `downloads_set_order { ids[] }` | Persists the queue order per profile and mode. |
| `transfer_set_options { id, limit?, priority?, seed_until?, skipped_files? }` | Per-transfer options (`transfer_options`). |
| `settings_set { key, value }` | Everything else, through the existing settings loader (unknown keys tolerated). |

- **Idle detection:** Windows `GetLastInputInfo`, macOS `CGEventSourceSecondsSinceLastEventType`, Linux through the session's idle API (logind `IdleHint` or the idle-inhibit portal, to be verified per desktop); Android uses "device idle" constraints in WorkManager. If idle cannot be detected, the switch is shown disabled with a sentence, never silently off.
- **Priorities and slots** are decided in Rust; the UI only displays the result so two windows never disagree.
- **Profiles:** profile-scoped values live in `profile_settings(profile_id, key, value)` and fall back to the device value; kids profiles hide this sheet's Connection, Direct, Safety and Storage groups (they are hidden from Settings already).

## 7. Settings parity

The prototype keeps one registry (`src/app/rc12/dlkeys.ts`) of every download-related setting with its group, scope, default and range. Both the sheet and Settings render rows from it, so "shows in Settings and vice versa" holds by construction. Settings → Downloads, Network, Storage (and Bandwidth for the two new switches) list the new rows under **Also on the Downloads page**, with a link back. Existing rows (queue size, ratio, folders, port, DHT, bind, quarantine, safety level) are the same keys.

## 8. Acceptance

1. Choose a download limit on the page; Settings → Bandwidth shows it; changing it there changes the pills.
2. With a paused schedule cell now, the page reads "Gaming mode until …"; *Full speed for 1 h* resumes transfers and shows the override; *Back to schedule* undoes it.
3. *Pause all* rests every transfer (including direct ones); *Resume all* restarts them.
4. Change *Active at once* to 1 in the sheet: one transfer runs, the others say "Next in line"; Settings → Downloads shows 1; Undo returns to the old value.
5. Drag a transfer to the top, press ↓ on it, drag another onto the first, Undo; the order survives leaving and returning.
6. A per-transfer limit and *seed until* survive closing the sheet; unticking a file changes "N of M files selected".
7. Change the Anime folder as one profile; another profile with a separate library still has its own.
8. All of it works in a sandboxed viewer and on a phone (compact bar + full-height sheet), in light, dark and OLED, for 17 palettes.

## 9. Schema (draft)

See `schema-v8-download-controls-draft.sql`: `profile_settings`, `transfer_options`, `queue_order`. Settings keys are in `settings.schema.json` (`downloads.*`, `bandwidth.scheduleEnabled`, `bandwidth.idleOnly`, `bandwidth.idleAfterMin`, `bandwidth.override`, `storage`, `notifications.onDownloadFinished`).
