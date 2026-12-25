# The Sources page (F83–F89) · RC-13 · docs v1.8, revised v1.9; look revised 22 Dec 2026 (D-75)

Yassett asked (5 Dec 2026, t60u): "can you also improve the Sources page ? make it feel like Enten, and add things to it, that would make it work better, and be more confortable to use".

This file is the contract for `#/Sources`. Narrative: `docs/human/EXTENSIONS.md`. Source kinds and manifests: `sources.md`; `.enten` packages, the WASM sandbox and install-from-file: `enten-package.md` (v1.9). Mihon-style repositories: `mihon-compat.md`. Storage draft: `schema-v9-sources-page-draft.sql`. Prototype: `design/rc-13/` (`enten-rc13.html`, `src/app/rc13/`).

## 0. Rules this page obeys

1. **Enten ships zero sources.** Every row was added by the user or came from a repository the user chose to trust. The page says so, and ends with the legal note.
2. **Anime and manga never mix.** The page shows the sources of the current mode only; the list, order, health history, repositories' "updates" badge and Move titles are all per mode. Switching mode switches the list. (A repository can hold both; only its current-mode sources appear.)
3. **No secrets leave the machine.** Torznab keys live in the keychain (`secret_ref`). Export never contains them, nor any extension package.
4. **18+ stays hidden unless the user allows it** (§6.5).
5. **Everything destructive has an Undo.** Remove, bulk remove, Update all, bulk turn off, move titles, import, repository add and remove: a 6–8 s toast with *Undo* that restores the exact previous state (sources, repositories, per-source prefs and title moves).
6. **No network on opening the page.** Health comes from checks the user asked for or the schedule (`sources.checkEvery`), never from a search.
7. **Viewer constraints (prototype):** plain buttons, no `<form>`; navigation by `pushState` + `hashchange`; storage never throws (`rc11/safe.ts`); drag is HTML5 drag **plus** ↑/↓ buttons, so it works with a keyboard and in sandboxed iframes.

## 1. Anatomy (desktop, mobile in brackets)

1. **Header:** eyebrow "Anime sources" / "Manga sources", the phase tag (F83–F89), title *Sources 源*, and one primary button **Add source** (opens the existing add dialog: RSS, Torznab, local manifest, and since v1.9 **From a file…**; F34). Since v1.9 the whole page is also a **drop target**: dropping a `.enten`, `.json`, `enten-sources.json` or repo index file opens the same install sheet (§4a).
2. **Hero** (the Koi Ink card with the dithered pond, D-75): a status line on top, *Source health · 4 on · one resting · checked 2m ago* (or *never checked*, or *checking, 2 of 5 answered*), ending in a pill (*All answering* / *One slow* / *One not answering* …) that, when something needs a look, opens Installed filtered to *Needs a look* (`?filter=look`) and scrolls to it. On the left, a sentence that states the situation in words: "Four sources on, all answering." / "…one slow today." / "…one not answering." / "Four sources on, none checked yet." / "Every source is resting. Turn one on to search." / "Nothing here yet. Add a repository to begin." Under it either a paragraph that says Enten ships none, or the **needs a look** panel: up to three sources, failing first, each with what is wrong in words ("missed its last 5 checks · since 4h ago", "slow: about 1.1 s an answer"), its last error, **Check again** and **Rest it** (Undo toast); below them *Check these n again* and, with more than one failing, *Rest the n not answering*. Before the first check it says so instead. On the right, the **health chart**: *Answering now n/m* (Mincho 30 px), *Typical answer* (median of the medians) and *Checks answered* %; then one **lane** per source in the user's order (at most six, "+n more below"): a line with the status dot and name (opens its sheet), its reading ("304 ms", "1.1 s", "no answer", "resting", "—" when never checked) and a Check button shown on hover or focus, over its last 96 checks as a ribbon of dithered ink the width of the chart (§2). Pointing at a check, or stepping through a lane with the keyboard (it is a slider: ←/→, Page Up/Down, Home/End, Esc), shows when it ran and how it went. A caption reads *96 checks ago · taller is faster · slow · no answer · latest*. Along the bottom of the card: the **Search asks** choice (*All at once* / *In order*) with one line on what it means, and **Check all** ("Checking 2 of 5…" while it runs; the primary pill before the first check).
3. **Also here:** repositories and audit (F34), Direct-download sources (F64), Create a source (F58), Permission audit (F14). *Not built yet (25 Dec 2026): it waits for the screens of F64, F58 and F14, since only the Repositories tab exists and it is on this page.*
4. **Start here** (only while there is something left to do, or `?start=1`): three steps, ticked as they happen: *Add a repository*, *Install a source* (or paste a feed), *Check that it answers*. *Hide this* hides it for good (`hintsHidden`).
5. **Tabs** (QuietTabs): *Installed n*, *Available*, *Repositories n*.
6. **Installed:** an updates strip when any installed extension has a newer version (*Review*, *Update all*); one row with the chips *All / On / Resting / Needs a look n* (the chip lives in the address, `?filter=`) and the filter box; then the list in **one card** (D-75) titled *In Search's order 順番*, with the hint sentence about dragging under the title and **Sort** (*My order / Name / Health / Speed*), **Select**, **Share** and the gear (source settings) beside it; column heads *Order · Source · Last 96 checks · Typical answer* (from 48 rem of card); the rows; the legal note under the card, as one quiet line.
7. **Available:** search box, language chips, updates first, then *Not installed*, then *Already yours*; **Install** / **Update** with a spinner and Undo; a quiet 18+ line.
8. **Repositories:** an address box and **Look inside**; the list with signed/unsigned, source count, last update, an **n updates** pill, **Auto-update** and remove; **Check for updates**.
9. **Dialogs:** per-source sheet (F86), *Look before you trust it* (F85), *Move titles* (F87), *Share your list* (F88), *Source settings* (the gear), add source.
10. **Bulk bar** (sticky at the bottom while selecting): *n selected*, All/None, **Turn on**, **Rest**, **Check**, **Move titles…** (one source), **Remove**.

Deep links (hash, all combinable): `#/Sources?tab=installed|available|repos`, `&sheet=<sourceId>`, `&migrate=<sourceId>`, `&preview=<repo url or host>`, `&share=export|import`, `&settings=1`, `&select=1`, `&empty=1` (shows the empty state), `&start=1`, `&q=<filter>`, `&filter=on|resting|look` (the Installed chip), `&add=1[&kind=rss|torznab|local][&test=ok|fail]`. Changing the query on the same route updates the open tab and dialogs (no remount needed).

As built (25 Dec 2026): every link above works except `&test=ok|fail`, which only steered the prototype's mocked Test and has no place in the app. `sheet`, `share`, `select`, `q`, `preview`, `settings`, `migrate`, `filter` and `tab` follow the address both ways: a link opens them, and closing the sheet or a dialog, leaving Select, or clearing the filter box takes its parameter out (`q` is written as you type). *Look inside* on Repositories sets `&preview=` itself, and the page moves to `tab=repos` so the tab stays there once the preview closes; a preview that fails leaves its error on the tab and lets go of the parameter. `add=1` (with `kind=rss|torznab|local`) opens Add once and is then taken out, so a reload does not open it again. `start=1` shows *Start here* even when it is done or hidden (*Hide this* also takes the parameter out); `empty=1` shows Installed's empty state whatever is installed. Share (`ShareListDialog`) now lives on the page rather than the Installed list, so `&share=import` works with nothing installed.

## 2. F83 · Source health: how it is doing, and a way to ask

**Per source** (`source_health`, §SQL): the last 96 checks as `{ at, ok, latencyMs, error? }`, newest last (four days at the default hourly check; was 24 until 24 Dec 2026). The lanes draw all 96; the status and the figures below are taken over the newest 24 (the *window*: a day), so a source that recovers reads well again the same day. Derived:

| Value | Rule |
|---|---|
| **Answered %** | ok checks ÷ checks in the window |
| **Median latency** | median of the ok checks |
| **Status** | `ok` (answered, median ≤ 700 ms), `slow` (answered, median > 700 ms), `failing` (the last check did not answer within `sources.timeout`, default 8 s), `off` (disabled) |
| **Status sentence** (sheet) | ok: "Answers in 310 ms · 100% of the last 24 checks." slow: "Slow today: 504 ms · …" failing: "Not answering since 2 h ago: timed out after 8 s." off: "Off, and it wasn't answering." (an *off* source is never checked unless the user presses Check) |
| **Status phrase** (row, D-75) | ok: "Answers when asked" · slow: "Slow today" · failing: "Not answering · timed out after 8 s" (the last error) · off: "Resting: Search skips it." The answer time and when it was checked stand in the row's own *Typical answer* column ("304 ms" / "checked 2m ago"); under 48 rem of card that column folds into the phrase ("Answers when asked · 304 ms"). |

- **Check** (row button, sheet *Check now*, bulk *Check*, hero *Check all*): one tiny request per source (`HEAD` or the cheapest feed call; for a WASM source one call of its `probe()` export; never a real search). While running the row says "Checking…". Results append to the history and set `sources.health/latency/last_checked`.
- **Schedule** (`sources.checkEvery`: 15 min / 1 h (default) / 6 h / only when I ask): only enabled sources, staggered, never while on battery saver, and checks are app-wide. Never at launch: the first scheduled check comes one period after Enten starts. The loop looks at the setting once a minute, so a change applies without a restart. Battery saver is the OS's own flag: on Windows `SYSTEM_POWER_STATUS.SystemStatusFlag` (battery saver, or Windows 11's energy saver, which can be on while plugged in too); on battery with the saver off, checks run (as built 25 Dec 2026; until then any time on battery counted). macOS and Linux do not report it yet, so there the schedule always runs.
- **Stopped answering** (as built 25 Dec 2026): when a scheduled round of checks tips a source into *failing* (three misses in a row now, not before), the backend sends `enten:sources-stopped` and a toast says so wherever the user is: *Tokyo Toshokan stopped answering* with **See why** (its sheet, `?sheet=`), *Tokyo Toshokan and AniDex stopped answering* or *3 sources stopped answering* with **See them** (Installed's *Needs a look*). When they are all of the other mode it switches mode first. A source that stays down is not reported again; checks the user starts, and searches, never send it.
- **Last error** is shown in plain words in the sheet ("timed out after 8 s", "the server answered 403", "the feed is not valid RSS", "the extension stopped with an error: …"), with the raw text under *Details* (v1.x).

  As built (25 Dec 2026): `sources/fail.rs` sorts the stored text (Enten writes every such message itself) into a kind: *timed out after 8 s*, *the server answered 403*, *the feed is not valid RSS*, *the answer is not valid JSON*, *its server's name could not be found*, *the server could not be reached*, *the secure connection failed*, *it tried to reach a site outside its list*, *the answer was too large to read*, *its source file has a mistake*, *this extension needs a later Enten*, else *it stopped with an error*. The kind travels as `reason` / `lastReason` beside the raw `error`, so the words are translated and checks stored before are sorted too; no column was added. The sheet's sentence, the row's phrase, the hero's *needs a look* line and the lane readout use the words; the sheet folds the raw text under *Details* (*What Enten got back, word for word.*, with *Copy*), and the row and hero show it on hover. A network error now keeps reqwest's causes (`… : dns error: No such host is known`), which its own text left out. The extension error (*the extension stopped with an error: …*) waits for the WASM tier (M17).
- **Try a search here** (sheet): runs the real search for a title the user types against this one source only and lists up to three release names with quality and size, or says "Answered in 120 ms, with nothing for “…”." or shows the error. It uses the same adapter as Search, with `sources.timeout`, and is not stored.
- **Lane** (D-75; was the 24-bar spark, which the sheet still uses): the last 96 checks as one ribbon of dithered ink at the dither's own grain, oldest on the left. It bends through every check, standing taller the faster the answer came, on a log scale from 100 ms (full) to 3 s (the floor), so 200 ms and 1 s look as different as they feel; answers of 600 ms or more (what makes a source *slow*) print amber; a missed check pulls the ribbon down to the bed, where a dotted foot in the fail colour lies (a shape, so it reads in a red palette too); a slot never checked is the dotted groove; a resting source prints in paper. The ribbon has a firm crest and a fill that thins towards the bed, its surface moves a little, a dot sits on the newest check (it breathes while a check runs), and new checks bend it into place over 0.7 s (at once under reduced motion). Pointing at a check marks it with a dot on the ribbon and shows when that check ran and how it went (`sources_health` returns the checks themselves). In the hero a lane is a keyboard slider over its checks; in a row it is `aria-hidden` and the phrase and the *Typical answer* column carry the meaning.

## 3. F84 · Order, "Search asks", and Always ask

- **Order** is the user's drag order per mode (`sources.priority`). Drag a row by its handle, press ↑/↓ on the row, or use **Ask first / ↑ / ↓** in the sheet. Sorting or filtering switches dragging off (the handle greys out and the hint says why); the order itself never changes by sorting.
- **Search asks** (`sources.searchMode`, device scope):
  - `all` (default): every enabled source is asked at once; results are merged and de-duplicated; the order only breaks ties.
  - `ordered`: enabled sources are asked one after another in the user's order; Search stops at the first source that returns **at least one release for the title being searched** (one that passes that source's own rules and the search's filters); a source that is slow or failing counts as "found nothing" after `sources.timeout`. The first enabled source is tagged *asked first* (a small *first* under its order number; the full words for screen readers). On Search, a source whose turn has not come reads *waits its turn*, and one the line never reached reads *not asked, found earlier*; the summary counts only the sources that were asked. The Installed hint says what the order does: "Search asks them top to bottom and stops at the first that has the title."
  - **Always ask** (per source, `source_prefs.pin`): in `ordered` mode a pinned source is asked even when an earlier source already found something (for a source the user always wants compared). In `all` mode it changes nothing. A pinned source is asked at the start, alongside the first in line, not in its place in the line (it is asked either way, so waiting would only make Search slower). In `ordered` mode a pinned, enabled row shows *always* under its order number.
- **A faster order** (as built 25 Dec 2026, `utils/suggestOrder.ts`, `OrderSuggestion`): in `ordered` mode, while the list shows the user's order (no sort, filter or Select), a card above the rows proposes the order the health history says would find titles sooner: *A faster order. Ask Nyaa before AniDex? 3 sources move.*, the two sources' figures (*100% answered · typically 306 ms*), **Use this order** (applied at once via `sources_reorder`, Undo in the toast) and **Not now** (hides that suggestion until the page unmounts; a different one shows again). Only switched-on sources with at least six checks move, ranked by answered share in wide bands (95 % and up, 85, 70, 50, under) then by typical answer (under 400 ms, 600 ms, 1.5 s, slower, none); resting, *Always ask* and new sources keep their places, and ties keep the user's order, so a miss or a few milliseconds never reorder anything.
- Follow rules (F5) use the sources set to *Auto-download* (`use`: *Both / Search / Auto-download*; `follow_rules.source_ids = []` means "all auto-download sources"). *Search* means the source is never used by rules.

## 4. F85 · Repositories: look before you trust

**Add flow (`Look inside`)**, nothing is added until the last step:
1. The user pastes an address (https URL or bare host). Enten fetches `index.min.json` (≤ 2 MB, 8 s, no cookies, no referrer) and validates it against `schema/repo-index.v1.json`. Failure messages are plain: "That doesn't look like an address…", "`host` did not return a source index (Enten looks for index.min.json).", "The index is not valid (line 3)."
2. **Look before you trust it** shows: name and host; **signed** (key fingerprint, first 16 hex in groups of four) or **unsigned** (warning: anyone could have written it); how many sources by mode and language; how many are 18+ (and that they stay hidden unless allowed); the hosts the sources may reach; how many are **scripts** and that they run in the sandbox (64 MB, 10 s per call, no filesystem, no process) and show their permissions before they run; the first eight names; the legal sentence.
3. The user ticks **"I trust this signing key"** (signed) or **"I know who runs this repository and I trust it"** (unsigned). **Add repository** stays disabled until then. If the host is already added it says so and offers nothing.
4. Add pins the key (TOFU) and shows a toast with Undo. A later key change blocks updates and asks again (the audit lists it, F14).

   As built (25 Dec 2026): every refresh that fails is noted on the repository (migration `0014_repo_refresh`: `refresh_kind`, `refresh_error`, `refresh_failed_at`, `offered_key`) and its row says why its updates wait, in red for trust and amber for the network: *Signed with a new key since 3h ago*, *No longer signed since…*, *Its signature hasn’t matched since…* (a signature that verifies with neither the pinned key nor its own), or *Not answering since 5h ago: its server's name could not be found* (plain words as in §2; the raw text on hover). A new key is only offered when it verifies its own index. *Look again* (`&preview=`) opens the preview in its asking form: the pinned fingerprint struck through beside the new one (or *not signed*), *If you didn't expect this, remove it instead: someone else may be answering at its address*, the usual facts, a tick (*I trust the new signing key* / *I know who runs this repository and I trust it*), and *Trust the new key* / *Trust it unsigned* (`repos_trust_key`, which pins only the key the preview showed and then lets auto-update apply what waited). The other two offer *Try again* (that repository only). A good refresh, trusting, and removing and adding again clear the note. *Check for updates* no longer shows the first error's raw text; it says that the rows say why. Not built: the audit entry (F14).

**Available:** lists the sources of added repositories for the current mode (18+ only when allowed), language chips, text search over name and blurb. *Update* rows come first. **Install** and **Update** run with a spinner and show an Undo toast. An extension's update that changes its permissions (new host, new package hash or signing key) is never applied silently, not even by auto-update: it waits in Available with the new permissions listed (F14). The row says *Needs your OK:* with what its index shows (*it may also reach host*, *it now runs as Torznab (was RSS)*), or, when Enten held it back but the index lists no hosts, *it may reach a site the installed version could not*; its button reads **Allow and update**, and that press is the OK.

**Update all** (strip on Installed and Available, `n sources have a newer version`) applies every pending update of the current mode in one go with one Undo. The strip counts an installed source of the mode whose own repository lists a later version (one listed by several repositories counts once), names the first three (an update whose index already shows a new host or another way of running is not offered, as it needs the user's OK), and on Installed has *See them* (opens Available). Like Remove, the work waits for the undo toast ("Updating n sources") to run out, so Undo means nothing was fetched; then a second toast says what came of it ("Updated 2 sources. 1 needs your OK." with *Open Available*). It uses the auto-update rule: an update that may reach a new host or runs another way is left in Available, and the strip stops offering it for the session (it says *n updates need your OK* with only *See them*) until its repository lists a newer version.

**Repositories tab:** each row shows signed/unsigned, URL, source count, last update (*checked 2h ago*, from `fetchedAt`; a local folder says *local folder* instead), an **n updates** pill (current mode, the sources installed from it with a later version listed, opens Available), **Auto-update** (per repository; default from `sources.autoUpdate`; local folders have none), and a remove button. **Check for updates** refreshes all indexes (a local folder's is read from the folder again, and checked against its pinned key like a remote one), then a toast says what came of it for the current mode (*Updated 1 source. 2 more can update.*, *2 sources have a newer version.* or *Everything is up to date.*, with *Open Available* when some are left); it compares the versions before and after and asks `repos_check_updates` for what is left. A repository that updates by itself installs, after each refresh, the newer version its index lists for every source installed from it, unless the new version may reach a host the installed one could not or runs another way (feed, Torznab, WASM): that one waits in Available. The schedule refreshes such a repository once its index is a day old (it looks hourly, not on battery, and a minute after launch at the earliest). *As built (25 Dec 2026):* a later version means its numbers are higher (`1.0.10` after `1.0.9`), so an index behind what is installed (a folder whose manifest was edited and picked up by the watcher before its index) offers nothing; the watcher reads a local folder's index again when it changes. Removing a repository keeps the sources installed from it (they just stop getting updates) and has Undo.

As built (25 Dec 2026): when the daily schedule updates sources by itself (a repository's index a day old, hourly look, not while battery saver is on), the backend sends `enten:sources-updated` and a toast says so wherever the user is (`SourcesUpdatedToast`, beside the other app-wide toasts): *Nyaa (RSS) updated itself*, *Nyaa (RSS) and SubsPlease updated*, *5 sources updated themselves*, adding *· 1 waits for you* when an update was left for the user's OK. Its button is *See them* (Sources; it switches the mode first when every updated source is of the other one) or, with one waiting, *Open Available*. The toast is one line, so it names one or two sources and counts past that. It also refreshes the Sources page's lists. A look that updated nothing stays quiet.

## 4a. Install from a file (v1.9, D-38)

Not in the RC-13 prototype; build it in the RC-13 look using the existing sheet and the repository *Look inside* layout (§4).

1. **Ways in:** *Add source → From a file…* (native file picker filtered to `.enten`, `.json`), or drag a file anywhere on the page (a dashed vermilion outline and "Drop to look inside" while dragging). Dropping several files opens one sheet per file, in order.
2. **The sheet** (`sources_read_file`, reads only): what the file is (*an extension with n sources* / *a source* / *a shared list* / *a repository*), each source's name, mode, language, tier (*reads a feed* / *runs a small sandboxed program*), the hosts it may reach, 18+ flag; who signed it (fingerprint) or **unsigned**. Unsigned shows the strong warning ("Anyone could have written this. Install only if you trust where it came from.") and needs its own tick.
3. **Install n** (`sources_install_package`) adds them disabled-or-enabled per the user's tick, with an Undo toast; nothing touches the network until the user enables or checks a source.
4. **Refusals, in plain words:** invalid file ("This isn't a source file Enten understands" + *Details*), wrong mode (an anime-only extension dropped on Manga sources offers to switch), a WASM extension before Milestone 17 ("This extension needs a later Enten"), a changed signing key ("Signed by someone else than before").
5. Same rules as repositories: an update that adds hosts waits for approval; anime and manga never mix.

As built (24 Dec 2026): `InstallFileDialog`. Add → *Local* → **From a file** (picker for `.enten` and `.json`) → *Look inside*, or a file dropped anywhere on the page (`useFileDrop`; `drop_file` now takes `.json` and `.enten`). The sheet says what the file is, who signed it (fingerprint) or the unsigned warning with *I trust where this file came from*, and each source with mode, language, tier, version, *May reach: …*, 18+ and *Installed vX*. Rows that cannot install say why: *This extension needs a later Enten*, a list row that comes from a repository, a manifest missing next to an index. *Use them in Search now* (on by default) leaves new sources resting when unticked. When every source is for the other mode it says so and offers *Switch to Manga* / *Anime*. *Install n* waits for its undo toast like Remove, then reports. An invalid file shows the plain sentence with *Details*. A signed `.enten` pins its author key on the first install (`sources.signer_fp`, migration 0013); a copy signed by another key shows *Signed by someone else than before*, an unsigned copy of a pinned source says it was signed before, and neither can be ticked until the installed source is removed (removing it forgets the pin). A source installed from a bare manifest or an unsigned `.enten` carries the *Unsigned* chip on its row and sheet (no repository and no pinned signer; feeds added in Enten, ids `user.…`, are not labelled, and a file may not take such an id). Several files dropped at once open one sheet each, in drop order: the title says *File 2 of 3*, *Cancel* reads *Skip* while another file waits, a file dropped while a sheet is open joins the end, and files of another kind are left out with a toast that says how many (`useFileDrop` `multiple`).

## 5. F86 · The per-source sheet

Opened by clicking a row, a bead, or `?sheet=<id>`. Right sheet on desktop (440 px), full-height sheet on phones. Header: monogram, name, chips (type, language, mode, version, 18+). Then:

1. **Status card:** sentence, spark, "x% answered · y ms median", "Checked …", the last error if any, **Check now**.
2. **Try a search here** (F83).
3. **Order and use:** *In the queue* (position, **Ask first / ↑ / ↓**), **Use this source** (enabled), **Always ask** (pin), **Used for** (*Both / Search / Auto-download*).
4. **What it returns:** **Language** (*Any / English / Español / 日本語*: results in other languages sink, nothing is hidden; *Any* follows `sources.lang`), **Quality** (anime: *Any / 720p / 1080p / 4K*; manga: *Any / Digital / Scans*: a preference, not a filter), **release groups to prefer** (chips, anime: SubsPlease, Erai-raws…; manga: scan groups), **Categories**, **Trusted uploaders only**, **Minimum seeders** (0 / 1 / 5 / 25), **Allow 18+ results**.
5. **Be polite:** **Requests per second** for this source (1–10). Empty follows `sources.rate`, which only ever slows a source: never past its manifest's `limits.rps`, the rate its host allows. A number set here is used as is, even past the manifest, as the manifest schema allows when the user raises it.
6. **What it may do** (sandbox permission summary): what runs it (a built-in RSS / JSON / HTML reader / a Torznab client / a WASM extension in the sandbox, signed by …  or unsigned), the network hosts it may reach and nothing else, the resolver hosts it hands links to, files ("No access to your files"), the signature state, and "Logins: none; Enten never asks you to sign in to a source". Links: *Every request is in the permission audit* (F14), *Open it in Direct-download sources* (F64).
7. **Titles:** how many followed titles use this source and **Move titles…** (F87).
8. Footer: **Remove** (with Undo; if titles use it the toast offers **Move titles**) and **Done**.

As built (25 Dec 2026): the header's chips are type, the source's own language (its manifest's, in words: *English*, *Several languages*), mode, version, *18+* and *Unsigned*. *In the queue* (`SourceSheetQueue`) says *2 of 5 in Search's order* and whether Search asks top to bottom or all at once, with **Ask first**, ↑ and ↓ (`sources_reorder`); it shows with two sources or more. **Categories** (in *What it returns*) are chips over the manifest's categories for the source's mode, any number picked; none picked says which one Search asks instead. Search and *Try a search here* ask the picked ones for the current mode (`{category}` takes the first, `{categories}` all of them), and a shared list carries them. *What it may do* (`SourceSheetPermissions`, `sources_permissions`): *Runs as* (Enten's built-in RSS / JSON / HTML reader, Torznab client, or a WASM extension in the sandbox, 64 MB, 10 s a call), *Signature* (*Signed · key …*, *Unsigned: anyone could have written it*, or *Added by you* for a feed), *May reach* (the hosts, *Only these*), *Files* (none) and *Logins* (none). Not built: the resolver hosts line and the links to the permission audit (F14) and Direct-download sources (F64), which have no screen yet. Each Installed row's type chip carries the language (`RSS · EN`, `Torznab · ES-419`, `RSS · Multi`, the full name on hover), and the filter box matches a language code.

**18+ rule (6.5):** the *Allow 18+ results* switch is off and disabled, with the reason, when `security.hide18` is on (the single 18+ switch, D-55). Otherwise it is a per-source opt-in (default off).

## 7. F87 · Move titles to another source

For when a source dies or the user switches. **From** and **To** pickers (sources of the current mode), then the followed titles that currently use *From*, each with a check box and "Found on *To*" / "Not found on *To*". **Found** means a search on *To* (its adapter, `sources.timeout`) returns at least one release for the title's `search_terms` (the latest unit). Not found titles are unticked, disabled, and stay where they are. *To* defaults to the enabled source that finds the most titles. **Move n titles** rewrites `follow_rules.source_ids` for those titles and shows an Undo toast. Nothing already downloaded changes. Removing a source that titles use offers this dialog from the toast.

As built (24 Dec 2026): the search tries the title's first two `search_terms`. *To* by itself is picked among the first four enabled sources in Search's order. The move waits for its undo toast, so Undo means nothing changed, and then reports how many titles moved. `series.preferred_source` does not exist in the schema, so only `follow_rules` changes. A rule with `[]` (every source) does not count as using a source and is never moved. Each source's count comes with `sources_list` (`titleCount`).

## 8. F88 · Share your list (export and import)

**Export** produces one JSON file (`enten-sources.json`) shown in a read-only box with **Copy** and **Save as file**:

```json
{ "format": "enten-sources", "version": 1, "exported": "2026-12-05",
  "repos":   [{ "url": "https://…/index.min.json", "name": "Community Repo", "signed": true }],
  "sources": [{ "id": "nyaa-rss", "name": "Nyaa (RSS)", "mode": "anime", "type": "rss", "lang": "en",
                "url": "https://nyaa.si/?page=rss&c=1_2", "repo": null, "version": null, "order": 0,
                "enabled": true, "pinned": false,
                "prefs": { "use": "both", "lang": "any", "quality": "1080p", "groups": ["SubsPlease"], "rate": 2 },
                "categories": ["English-translated"], "trustedOnly": false, "minSeeders": 1 }] }
```

Never included: API keys, passwords, cookies, extension packages or code, paths, history, health, titles. Torznab keys stay in the keychain; the user types them again on the other machine (the source arrives with a "needs its key" state). WASM extensions arrive as an id plus permissions and must be installed again from their repository or `.enten` file.

**Import** (paste text or choose a file, then **Read it**): the text is validated (`format`, `version`, array shapes; unknown fields ignored; entries carrying a key-like field are skipped and counted). A preview says "n new sources, m already here, k new repositories" and lists each source with a check box (already-here ones are dimmed and only taken in *Replace*). **Add to my list** appends the ticked new ones and adds repositories only after the F85 look; **Replace my list** swaps the whole list for the ticked ones. Always with one Undo: the dialog closes and the change waits for the toast (*Adding 3 sources*, *Replacing your list with 5 sources*) to run out, like Remove, then a second toast says what came of it. Mihon backups are imported by F34, not here.

## 9. F89 · Comfort

- **Filter** (name, address, language, type, repository) and chips *All / On / Resting / Needs a look*; **Sort** by my order, name, health (worst first) or speed. Empty result: "No sources match. Show all n".
- **Select** mode with the bulk bar (§1.10). *Move titles…* is enabled for exactly one source. Everything has Undo.
- **Start here** guide and the **empty state** ("Enten comes empty, on purpose": Add a repository, Paste a feed, or import a list).
- **Source settings** (gear): a right sheet (`?settings=1`) with the `sources.*` settings (§10) in five groups (*How Search asks*: Search asks, Wait for an answer; *Health checks*: Check sources; *What comes back*: Preferred language; *Being polite*: Requests per second; *Updates*: Update sources by themselves), the same rows as Settings → Sources & sync (`ui/settings/SourceSettingRows`), each with an Undo toast. The hero's *Search asks* switch writes the same key.
- The page opens instantly; no source is contacted until the user (or the schedule) asks.

## 10. Settings keys (one registry)

Defined once (`rc12/dlkeys.ts`, group `sources`), shown on the page's gear sheet **and** in Settings → Sources & sync under *Also on the Sources page*; a change in one shows in the other. Schema: `settings.schema.json` → `sources`.

| Key | Type / default | Scope | Feature |
|---|---|---|---|
| `sources.searchMode` | `all` \| `ordered` (`all`) | device | F84 |
| `sources.lang` | `any` \| `en` \| `es` \| `ja` (`any`) | app | F86 |
| `sources.autoUpdate` | boolean (`true`) | device | F85 |
| `sources.checkEvery` | `15m` \| `1h` \| `6h` \| `never` (`1h`) | device | F83 |
| `sources.timeout` | integer seconds 2–30 (`8`) | device | F83 |
| `sources.rate` | integer requests/s 1–10 (`2`) | device | F86 |

Per-source values (`use`, `lang`, `quality`, `groups`, `nsfw`, `rate`, `pin`) live in `source_prefs` (§SQL); a repository's own Auto-update lives in `repo_prefs`.

How the app-wide values reach a source: `sources.rate` caps a source without its own rate at `min(limits.rps, sources.rate)`; `sources.lang` stands in for a source whose *Language* is *Any*; `sources.autoUpdate` stands in for a repository whose Auto-update was never switched. The source engine keeps a copy of `rate` and `lang`, set at launch and on every settings patch that touches `sources`.

## 11. IPC (added to `ipc.md`)

| Command | Args | Returns |
|---|---|---|
| `sources_check` | `{ ids: string[]; timeoutSec?: number }` | `SourceHealth[]` (also emits `source_health`) |
| `sources_try_search` | `{ id: string; query: string }` | `{ ok: boolean; ms: number; total: number; items: { name; group; quality; sizeBytes }[]; error?: string }` |
| `sources_health` | `{ mode: Mode }` | `{ id; history: number[]; lastError?: string; lastReason?: FailReason; checkedAt: number; checkCount; answeredPct; medianMs?; lastLatencyMs?; lastOk; checks: { at; ok; latencyMs?; error?; reason? }[] }[]` (`checks` oldest first, unpadded; full shape in `ipc.md`) |
| `sources_set_prefs` | `{ id: string; prefs: SourcePrefs }` | `SourcePrefs` |
| `sources_move_titles` | `{ mode: Mode; from: string; to: string; seriesIds: number[] }` | `{ moved: number; skipped: number[] }` (`skipped`: rules that no longer name `from`) |
| `sources_read_file` (v1.9) | `{ path: string }` | `InstallPreview` (`enten-package.md` §7) |
| `sources_install_package` (v1.9) | `{ path: string; pick?: string[]; acceptUnsigned?: boolean }` | `Source[]` |
| `sources_match_titles` | `{ mode: Mode; from: string; to: string }` | `{ seriesId: number; title: string; found: boolean }[]` |
| `sources_export` | `{}` | `Exported` |
| `sources_import_read` | `{ text: string }` | `ImportRead` |
| `sources_import_apply` | `{ data: Exported; pick: string[]; replace: boolean }` | `{ added: number; updated: number; skipped: number }` |
| `repos_trust_key` | `{ url: string; publicKey: string \| null }` | `Repo` (pins only the key the preview showed; `null` trusts it unsigned) |
| `repos_preview` | `{ url: string }` | `RepoPreview` (`ok: false` with a plain `error`, or the name, host, signed, key fingerprint, sources by mode/language/18+, hosts, WASM extensions) |
| `repos_add` | `{ url: string; trustKey: boolean }` | `Repo` |
| `repos_set_auto_update` | `{ url: string; auto: boolean }` | `Repo` |
| `sources_available` | `{ mode: Mode }` | `AvailablePlugin[]` (with `newHosts` and `wasType` for a pending update; `ipc.md`) |
| `repos_check_updates` | `{}` | `{ mode: Mode; id: string; from: string; to: string }[]` |
| `sources_update_all` | `{ mode: Mode }` | `{ updated: number; waitingForApproval: string[]; failed: string[] }` |

Event: `enten:source-health` `{ id, ok, latencyMs, error?, reason? }` (`reason`: the error's kind, §2).

## 12. Prototype map (RC-13)

`src/app/rc13/`: `s13.ts` (store `enten-rc13-s13`, health mock, checks, move, preview, export/import), `SrcRow.tsx`, `SrcSheet.tsx`, `SrcDialogs.tsx`, `SrcBrowse.tsx` (Available + Repositories), `Sources13.tsx` (the page). `sources.ts` (installed list, repos, plugins; store `enten-rc13-sources`). Test hooks: `data-src`, `data-state`, `data-test`, `data-handle`, `data-up`, `data-down`, `data-source-sheet`, `data-try-run`, `data-repo-*`, `data-migrate-*`, `data-export-text`, `data-import-*`, `data-bulk-*`. `tools/sources-check.mjs` drives all of it, including inside a sandboxed iframe.

**Mock in the prototype:** health history is generated from each source's state (a Check adds a new point); "Try a search" returns names from the demo catalogue; repository previews are generated from the host name (a host containing `broken` or `fail` errors; `signed`/`community` hosts are signed); which titles "can be found" on a target is a stable hash (about one in five cannot).

## 13. Acceptance checklist

- [ ] Opening Sources makes no request; Check, Check all, the schedule and Try a search are the only ways a source is contacted from this page.
- [ ] Health: sentence, spark, error text and *Needs a look* agree with the stored history; a failed check never leaves "Checking…" on the row.
- [ ] Order: drag, ↑/↓, Ask first and the sheet agree; `ordered` search stops at the first source that has the title and still asks pinned sources.
- [ ] Repositories: nothing is added without the look and the trust tick; an unsigned repository is labelled everywhere; extension updates that change hosts or permissions wait for approval.
- [ ] Per-source prefs apply to Search ranking and to rules; the 18+ switch obeys `security.hide18`.
- [ ] (v1.9) A dropped or picked file always opens the install sheet first; nothing installs without *Install*; unsigned needs its own tick; a WASM extension is refused clearly until Milestone 17.
- [ ] Move titles never moves a title the target can't find; Undo restores `follow_rules.source_ids`.
- [ ] Export contains no secrets; import previews, can add or replace, and is undoable.
- [ ] Settings → Sources & sync and the gear sheet show the same six keys.
- [ ] Anime and manga lists, histories and repository badges never mix; the page works at 390 px and inside a sandboxed iframe.
