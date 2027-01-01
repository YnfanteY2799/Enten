# Trackers, following and rules (M09)

> **Contract for Milestone 09. Approved by Yassett on 31 Dec 2026 (D-115).** Steps 1–7 of §12 are built. Step 7, For you (F57), was added on 1 Jan 2027 (D-116, D-118; §15). Trackers can be exchanged (D-103), and MyAnimeList works with one client ID of Enten's own (D-114). Where this file differs from `build/09-rules-scheduling.md`, `sync.md`, `library-following.md` or `people.md`, this one wins (§13). What was chosen where there was a choice is in §14.

**In one sentence:** the user picks who tells Enten about series, follows a series once, and the next episode or chapter is there by itself, checked and filed.

## 1. What was there before

| Part | Before | Here |
|---|---|---|
| Facts about series | AniList only (`series/anilist.rs`) | §2, §3 |
| IDs | `series.anilist_id`, `mal_id` and `kitsu_id` | §4 |
| `follow_rules`, `release_prefs`, `rule_decisions` | In the database since 0001. Nothing fetches by them | §5, §6 |
| Following and Calendar | Empty pages | §9 |
| Speed by the hour | A placeholder in `sessionStore` that no page shows | §8 |
| Which sources may be used automatically | Built: *Use for* on a source (`source_prefs.use_for`) | Used as it is |
| Safety Check for automatic downloads | Built (`safety-more.md`) | §7 |

## 2. Who tells Enten about series

One **main tracker** for the whole app: **AniList**, **MyAnimeList**, **Kitsu** or **Local**. AniList stays the one it begins with, so nothing changes for whoever changes nothing. It is picked in Settings → Sources & sync, and in Setup on the *Sources* step.

| | AniList | MyAnimeList | Kitsu | Local |
|---|---|---|---|---|
| Search, details, other names, cover | Yes | Yes | Yes | From files, sources and the user (below) |
| Season | Yes | Anime only | Anime only | – |
| When the next episode airs | To the minute | *About*, from the weekday and time of the show | The time only for a few long shows. Else *about*, a week after the other from the first day, for 26 weeks | *About*, from the rhythm of earlier releases |
| When the next chapter comes | *About*, from the rhythm of earlier releases | The same | The same | The same |
| Popular series by genre | Yes | Out of its 200 most popular | Yes | – |
| Series in one request | 50 | 1 | 20 | – |
| Relations, recommendations, people | Yes | Not in M09 | Not in M09 | – |

The table was corrected on 31 Dec 2026 after what they really answer. Kitsu's answers were recorded. MyAnimeList answers nothing without a client ID, so its column comes from published descriptions of its API and is looked at again once there is one. The rhythm of earlier releases is built with step 4: a chapter, and an episode in Local, has a date once three releases of it are known. Neither MyAnimeList nor Kitsu says which episode is next. Enten counts it from the first day, and only for 26 weeks.

- **Only the main tracker is asked.** With MyAnimeList as the main one, AniList gets no request at all.
- **People, relations and recommendations stay AniList's.** With another main tracker, what is already known stays on the page and is not refreshed. Where nothing is known, the section is not there.
- **Local** sends nothing to any tracker, not even for a picture. Titles, covers, episodes, chapters and their numbers come only from
  - the user's files and folders: their names, what is written in them, `cover.*` and `folder.*`, `ComicInfo.xml`, and what an EPUB says of itself;
  - what the user's sources list;
  - what the user changed by hand.

  Without a cover, one is drawn from the title. Calendar and Radar show what those sources really released, and what is expected from the rhythm of the series, marked *about*. No date comes from a service outside, also not one that was stored before.
- **Every tracker** keeps to its own pace, goes through the proxy (F100), and is remembered for 24 hours. When it does not answer, Enten shows what it knows and says how old it is.

### Changing it

- Nothing is lost: progress, scores, lists, names the user gave, own covers and files stay.
- Series are not all asked again at once. Each one gets its new facts when it is opened or when its 24 hours are over.
- A series the new tracker does not know, or that Enten cannot match for certain, keeps the facts it has. Its page says so and offers *Pick it*.

## 3. MyAnimeList's client ID

MyAnimeList wants a client ID with each request, also for public facts. Enten has **one of its own** (D-114), as Mihon does. The user never sees it, and needs no account in M09.

- **Yassett registers it once** in the API settings of MyAnimeList, for Enten. IDs of other apps are never used.
- **It comes in when the app is built,** from `ENTEN_MAL_CLIENT_ID`. It is no secret, because anyone can read it out of the app. It stays out of the repository so that a copy of the code does not use Enten's ID by accident.
- **A build without it** shows MyAnimeList as *Not in this version* and keeps everything else. So the work does not wait for the ID: until it is there, tests use answers made after MyAnimeList's documentation, and real recorded ones replace them later.
- ***Use my own client ID*** is in Settings, folded away. It is for the day when Enten's is limited or blocked. It is kept in the keychain (`enten:tracker:mal:client`) and never shown again.
- **When MyAnimeList refuses the ID,** Enten stops asking, says so once, and goes on with what it knows. It does not change to another tracker by itself.
- **M12 uses the same ID** for signing in, with PKCE and without a secret. The address MyAnimeList sends the user back to is registered together with the ID. `sync.md` plans `http://127.0.0.1:<random port>/cb`. By the published descriptions of its API, the address must be exactly one that was registered, so a changing port will probably be refused. Register a fixed one, and settle it in `sync.md` **before** registering.
- **Before registering,** Yassett reads the terms of the API and decides whether Enten fits them.

## 4. IDs

- Each series has at most one ID per tracker, in `series_external_ids`. The three old columns are copied there. During M09 they stay as a copy that only the resolver in `trackers/` writes and nobody reads. A migration after M12 takes them out, once nothing needs them.
- MyAnimeList and Kitsu number anime and manga separately, so an ID only counts together with its mode.
- **From one tracker to another,** the first that answers counts:
  1. an ID the user picked;
  2. what the tracker says itself, such as the MyAnimeList ID that AniList gives, for manga too;
  3. the ID map, **only for anime**;
  4. the same title, the same kind and the same year, at 0.85 or more, as for a search;
  5. otherwise nobody guesses, and the page offers *Pick it*.
- **The ID map** is the list of [Fribb/anime-lists](https://github.com/Fribb/anime-lists). It has no manga. Enten does not ship it. It is fetched from GitHub (about 6 MB) when the user says yes, which is asked when the main tracker changes, and again only with *Update*. Only the IDs of AniList, MyAnimeList and Kitsu are kept. When one ID leads to several, the map does not decide.
- The list is under the ODbL 1.0. *About* names it, its source and its licence.

## 5. Following a series

***Follow*** is on the Series page, in the Calendar, on a match in Search and in the season. A series that is not in the Library joins it.

- **From now on:** a new rule takes what comes out from now on. When something older is missing, the dialog says how much and offers the existing *Get missing*. Nobody gets 28 episodes by pressing *Follow*.
- **Resting:** the rule stays and takes nothing.
- **Unfollow** has *Undo*. Files and progress stay.

### What a rule says

It reads as a sentence: *When episode 29 comes out, take **SubsPlease** in **1080p**.* A press opens the dialog. What is not set for the series comes from the defaults of the mode.

| | |
|---|---|
| Names | Title and other names, more can be added |
| Sources | All that may be used automatically, or some of them, and which to ask when those fail (§6) |
| Groups | In order, each with how long to wait before it is good enough |
| Quality | Resolution, codec with and without, audio, language of the subtitles |
| Words | That must, or must not, be in the name |
| At least | Seeders, trusted only |
| Whole seasons | Never, when behind, or when it is finished |
| Better versions | A `v2`, a better group, BD |
| Manga | Volumes instead of chapters |

### Groups in order, also for scanlators

`release_prefs.groups` has this since 0001: `[{ name, fallback_after_min }]`. It is used for both modes, and there is no table for scanlators.

- The time counts from when Enten saw the **first** release of that episode or chapter, whoever made it. It goes on over a restart.
- `SubsPlease 0 · Erai-raws 30 · any trusted 360` means: SubsPlease at once, Erai-raws after 30 minutes, any trusted group after 6 hours.
- Without a list, any group is good at once. With a list that does not end in *any*, nobody else ever is.
- While it waits, Following says for whom and until when.

## 6. How it is fetched

- **Every 15 minutes** (5 to 120), while Enten or its tray icon runs. Not when there is no rule, no followed group and nothing to prefetch.
- **One question per source, not per series:** each source is asked for its newest page, and all rules look at that. The titles are only searched when the rule is new, when the page does not reach back to the last look, or when a source has no such page.
- **Which sources:** those that may be used automatically, at their own pace, under the same 18+ rules as Search. A source that rests is not asked.
- **It never guesses.** The name must be one of the names of the rule, and the number must be certain. *Not sure which series* is a reason not to take it.
- **Absolute and per season:** `S4E01` and `60` are the same episode when Enten knows the seasons before it (`series_parts` and relations). When it does not, only the number that the rule knows counts.
- **Never taken:** what is on the disk, already in the queue, marked filler or recap and skipped (view `skipped`), remakes, and what the user took out after a rule had brought it.
- **Once per episode or chapter,** also when Enten closes in the middle. It is written down before the download is added, and given back when adding it fails.
- **More than 5 of one series in one look** are not taken: something is odd, or a whole season was uploaded again. They wait under *Waiting for you*.
- **With `downloads.autoGrab` off** everything waits there.

### Better versions

- A `v2` of the same group, or a better group in the list, within `upgrade_window_h` (6 hours). BD up to 180 days after the last episode, off at first. Once per episode and kind.
- Only files that Enten fetched by itself are replaced, and none that was already watched or read.
- The new one is checked and filed first. Then the old one goes to the recycle bin, unless it is being played or shared; then it goes afterwards. Progress stays.
- **Volumes instead of chapters** works the same way: the chapters go when the volume is filed.

### When a source fails (F178)

A rule with sources of its own can have others behind them. They are asked when **none** of the first ones answered three times in a row, or when all of them are off or gone. When one answers again, it goes back to them. Following says so. A rule that asks all sources needs none behind them.

- *Did not answer* is what the Sources page calls *Not answering*: the newest three checks failed, whoever made them.
- While the others are asked, the first ones are asked too, or nobody would see that they are back. In the look in which one answers, only what the first ones have counts.
- When a rule goes to the others, they are searched once by its names. What came out while nobody answered is no longer on their newest page.
- The dry run, *Get* and the next ones ready do the same.
- *Get* asks all of them at once: the user is waiting.

### Dry run

It asks the sources for the names of the rule and shows what it would have done with everything of the last 14 days, each with its reason. It also works with changes that are not saved yet. It downloads nothing and writes nothing down.

## 7. Safety

- Everything that is fetched automatically goes the same way as by hand: `torrent_inspect`, the check before, the download in quarantine, the check after, filing. There is no second way in.
- **Never less than *Balanced*,** also when the level is *Off*, because nobody looks at the names first.
- **A release with a program beside the video or the pages is not fetched at all.** By hand Enten leaves the program out and asks about the rest; here nobody is there to ask.
- **What was held back before** (`safety_known`) is never fetched again.
- **When a release is refused or held back,** the next best one is tried, at most three for an episode or chapter. After that it waits for the user, with the reasons.
- **Disk reserve, VPN guard, battery and metered** count as always. When there is no room, it waits and tries again with the next look.
- **While Enten is locked** it goes on, and notifications name no titles.

## 8. More that comes by itself

**A group (F25).** Follow a group, per mode, from a release in Search or from Following. What it brings out is in the Radar. Following alone downloads nothing.

- *Also download* is a switch of each group, off at first. It takes series that are in the Library as watching, reading or planned, are not hidden, and have no rule of their own.
- *Grab new series from this group* is a second switch, off at first, and only there when the first is on. A new series joins the Library with the release that came out, not with the older ones. More than 5 new series in one look wait for the user, as in §6.
- *Unfollow* takes what was only shown out of the Radar. What the group fetched or asked stays there.
- A group belongs to one mode and never brings anything of the other.
- While 18+ is hidden, its 18+ releases are neither shown nor fetched.
- Each switch counts from the moment it is turned on. What came out before is only shown.
- A name that Enten cannot tell for certain is shown, and never fetched.

**The next ones ready (F43).** Off at first. Switched on, it keeps the next one on the disk, or up to 3 episodes and 10 chapters, for what is being watched or read, also without a rule. Only what is already out, by the preferences of the series, and with *unmetered only* on. A series whose rule rests, and filler that is skipped, are passed over. Whole seasons only where the preferences allow them. The existing keys `prefetch.*` are used. `prefetch.enabled` begins off instead of on, and `prefetch.minFreeGb` goes: the disk reserve already says it.

**People (F149).** *Follow* on a person, a studio or an author, only with AniList as the main tracker. Once a day Enten looks whether there is a new work. It is shown in Following and as a notification. It never downloads anything. A character cannot be followed: their series have new works, they do not. The first look only learns what is known already, and an old work that AniList sends later is no news.

**Speed by the hour (F29).** A week of 336 half hours: *full*, *slow* or *paused*, each hour as this computer's clock says it. It counts for torrents and direct downloads, down and up.

- It joins what is there in `engine/power.rs`: whatever is stricter counts. *Full speed for 1 h* skips only the week.
- *Paused* stops running downloads within 2 seconds and says until when. *Start now* does not get past it.
- It is edited in Settings → Network and opened from Downloads: its schedule chips and week button are written, but not on the page yet, and take the place of `PowerLine`.

## 9. Pages

They have the frame of every page: `PageHeader`, one Koi Ink hero, quiet tabs. The newest prototype gives the layout (RC-21, `#/Following`).

**Following**

- **Hero:** what comes next, with a countdown and its rule in one line. The primary action is *Run now*.
- **Waiting for you,** only when something does: held back, too many at once, or *autoGrab* off. Each with its reason and *Get* or *No*.
- **New since your last visit,** with *Mark as seen*.
- **Tabs:** *This week* (the week in ink), *Rules* (the sentences), *Radar*, *Groups and people*.
- **Radar:** what is expected, and what came out in the last 14 days from the series and groups that are followed. *Get* searches for it again, because links are not kept.
- **Why not?** Each rule has its log of 14 days in words.

**Calendar**

- *Timeline*, *Week* and *Month* for both modes, *Season* for anime. Filters: *Mine*, *Planned*, *All*; for anime also *TV*, *ONA* and *Movie*; and *On my sources*. All of it is in the address. Times are of this computer. What is only worked out says *about*.
  - **Timeline** is the one it opens with: a row for each day, each card at its hour, and a line where now is. Cards at the same hour go under each other, and get smaller when there are more than three. In a narrow window the days are lists.
  - **Month** has the covers of each day, a ring around a finale, and the day that was pressed beside or under it.
  - ***On my sources*** leaves only series of which Enten knows that a source had something: what a rule saw (`release_dates`), and what was downloaded from a source. The same says *on your sources* on an episode that is not here yet. Of a series that is neither followed nor downloaded nothing is known, so it is left out.
- **Round buttons on every entry** (D-123). On the covers of Week and Season, beside the words in Month and in the lists of a narrow timeline, and on the top edge of a card in the wide timeline, where they come with the pointer or the keyboard (always on a screen that is touched).
  - ***Follow***: a plus, or a lit check once it is followed. One press follows with the defaults of the mode, or wakes a rule that rests, as it was. The notice has *Undo* and *Change the rule*. Pressing the check unfollows, with *Undo*; following again on the same visit brings the same rule back.
  - ***Plan***: only for a series that is neither followed nor in the library. What is planned already has a lit bookmark, which is no button.
  - ***Download***: only when the episode or chapter is out, is not here or on its way, and a source is known to have it. It asks the sources picked on the page of the series, takes single releases that somebody shares, and puts the resolution and the groups of the preferences first; codec, audio and words are not looked at. Safety runs, and asks when it has something to say. When nothing is found the notice leads to the releases.
- For manga, and for what the main tracker gives no date, only series of which at least 3 releases are known, with their usual gap (the median of the last 6). What comes out within half a day is one release. One that is late says *any time now*, and once it is late by a whole gap nobody knows: it is a pause. The days are learned from what the rules look at, so a series that nobody follows has none.
- Before a date that the tracker gives for later, no other episodes are guessed: that is a break.
- *All* and *Season* need a main tracker that knows the season. In Local and for manga they are not there.
- Month and the timeline of F77 came on 1 Jan 2027 (D-117). `.ics` is not in M09.
- **The hero is one slim strip** (D-120), about 100 px: the kanji of the day, how many of today and how long until the next one, at most two of today (one when the window is narrow), and the line of the day with a dot for each. Its height does not depend on how many there are.
- **Under the days** (D-120) are three cards. For manga and in Local there is only the first, in the whole width; with MyAnimeList there is no *Release delay by group*, because its times are worked out.
  - ***Up next***: the next five series, how long until each, and the usual delay of its two fastest groups. A second group shows only when it fits whole.
  - ***Season planner***: how many are *Keep* and *Maybe*, when the season starts, and the way to the planner.
  - ***Release delay by group***: the usual time (the median) from the broadcast to the file at a source, and a bar for each of the last 8 episodes, at most 8 groups. The bars of a group are measured against its own slowest one. It is learned from what the rules look at: weekly episodes with a number, no BD and no batches, that came within 3 days of a date the tracker gave. A group needs 3 of them. When an older episode was on is counted back by weeks, so a break before the next one can leave some out.
- **Each view has an arrangement of its own** (D-122). Timeline and Season: the three cards in a row under the days. Week and Month: the three cards in a column beside the days, under the filters, which stay as wide as both. The day that is pressed in a month is under the month. Where the page is narrower than 68 rem the column is under the days.
- **Every part under the title can be moved** (D-121, D-122): the hero, the days and the three cards. The handle is always there, inside the part, in its top right corner (the days: at the end of the filters). Drag it, or focus it and press the arrow keys. The others stay where they are and a line shows where it lands, as in the preview of Home, whose drag it is (`usePreviewDrag`). A card can go into the column and out of it; while the column is empty it shows as a dashed place when a card is held. The column goes along with the days. Saved in `calendar.layouts` by view, one for both modes; a part that a mode does not have keeps its place.

**The pages of the calendar** (D-124)

- *Schedule* (`#/Calendar`), *Season planner*, *Seasonal chart* and *Season recap*: rows under Calendar in the sidebar and in ⌘K, and one line of tabs under the title of each.
- The planner and the recap are of anime, so in manga only *Schedule* and *Seasonal chart* are listed. One that is open when the mode changes stays open.

**Season planner** (`#/Calendar/Planner`, F74, D-120)

- What starts in this season or the next one. Up to the third week it opens with this season, after that with the next one. *Keep*, *Maybe* and *Skip* on each; pressing the same again takes it back. What is shown is in the address (`?season=`, `?show=`).
- *Send to Plan to Watch* puts what is kept in the plan, in the order it was kept, and follows it with the defaults of the mode. What is followed already is left as it is. When one fails it stops there and says so.
- It needs a main tracker that knows seasons. In Local it says that nobody tells.
- Not built of F74: how well a series fits, the question after three episodes, and a switch for following by itself.

**Seasonal chart** (`#/Calendar/Chart`, F28, D-124)

- What starts in a season, at most 50, from four seasons back to two ahead. By *Most awaited* (the order of the tracker), *Score* or *Start day*; what nobody has said it of comes last. *Score* is off while nothing has one. In the address: `?step=` (seasons from now) and `?sort=`.
- On the cover: the day and the studio, the score, *Yours*, and *Popular* on the first three when there are at least nine. Under it: *Follow* and *Plan*, as on every entry (D-123), and the trailer.
- **The trailer opens in the browser.** Nothing is embedded, and the site that has it hears nothing before the press. Only YouTube and Dailymotion, and only an ID of letters, digits, `-` and `_`. MyAnimeList tells no trailers.
- For manga it has what starts in those three months, which only AniList tells. With another main tracker, and in Local, it says so.
- Not built of F28: the player inside Enten, and `.ics`.

**Season recap** (`#/Calendar/Recap`, F74, D-124)

- It opens with the last season that is over, and from week 12 with the one that is ending. Back to four seasons ago (`?step=`).
- **What is in it:** every anime of that season in the library, picked or not, and what was *Keep* or *Maybe* and never came to the library. What was skipped is in it only when it is in the library.
- **How each one went:** *Finished*, *Up to date*, *n behind*, *Paused*, *Dropped*, *Not started*, *Not in your library*, with what was planned and how far it came. Of a series that is over every episode counts as out, also one that Enten never saw.
- *Finished* can be rated there. What was kept and never added can be planned.
- **In numbers:** how many of them were finished, episodes, hours (24 minutes each when the length is not known), the best score, and how much of what was kept was finished. That last one only once the season is over.
- It works without a tracker and asks one only for the name and cover of what is not in the library.
- Not built of F74: carrying over (what is behind stays in *Watching* by itself), archiving, and the share card, which waits for F38.

**Elsewhere:** *Follow* and the rule on the Series page. The sidebar and Home's sections *New from Following*, *This week* and *Airing today* get real data, with no new kind of section.

**Search**

- **F187:** absolute and seasonal numbers find each other, and other names come from the main tracker.
  - Only when the user searches, and at most three more questions: the number counted the other way first, then other names, with the rest of the words kept. The results say what was asked besides, and *Only what I typed* goes without it until the words change.
  - They go only to the sources that answered the typed words. When one of them does not answer these, nothing is said and it does not count as a check that failed: the typed words were answered.
  - The number is turned with the seasons the main tracker knows, in the order of the story. When one of them has no number of episodes, it is not turned. AniList is asked from one season to the next and only until the number has its place, for at most 8 seconds; what it said is kept for the next search. *The Final Season* is the one after the last. Only AniList tells which seasons a story has (§2), so with another main tracker only a first season is turned (`05` and `S01E05`), unless AniList said it before. A number that is in the title stays part of the title.
- **F188:** `-720p` or `-dub` become chips that leave results out. A pasted magnet, `.torrent` address or a link to a series on AniList, MyAnimeList or Kitsu offers what to do with it. Nothing is opened before a press.
  - The chip is made on Enter, not while typing. `-"two words"` and a group work too. A minus before a number that is no resolution stays (`- 05`), and so does a title with a part between dashes.
  - What is left out is looked for in the names here. Only a source of which it is known is also asked without it.
  - Enter does the first thing that is offered: *Add to Downloads* goes through the Safety Check, *Open in Enten* opens the series. A link of Kitsu with words instead of a number is looked up at Kitsu.
- **F189:** *Matches your rule*, *On disk*, *Watched*, *BD, you have WEB*. No SeaDex sign, because SeaDex is not built.
  - A release with several episodes is on the disk, or watched, only when all of them are. *BD, you have WEB* needs a file whose name says where it is from.
  - *Matches your rule* looks at the release, not at whether the episode is still wanted. A series behind *Hidden*, or 18+ while that is hidden, says nothing.

## 10. Database

`0048_tracker_providers.sql`, with step 1:

```sql
CREATE TABLE series_external_ids (
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  provider    TEXT NOT NULL,                 -- 'anilist' | 'mal' | 'kitsu', later others
  mode        TEXT NOT NULL CHECK (mode IN ('anime','manga')),   -- the one of the series
  external_id TEXT NOT NULL,
  origin      TEXT NOT NULL CHECK (origin IN ('user','provider','map','title')),
  PRIMARY KEY (series_id, provider),
  UNIQUE (provider, mode, external_id)
) STRICT;
-- Filled from series.anilist_id, mal_id and kitsu_id, origin 'provider'.

CREATE TABLE id_map (                        -- anime only. Can be fetched again
  anilist_id INTEGER, mal_id INTEGER, kitsu_id INTEGER
) STRICT;
CREATE INDEX id_map_anilist ON id_map(anilist_id) WHERE anilist_id IS NOT NULL;
CREATE INDEX id_map_mal     ON id_map(mal_id)     WHERE mal_id IS NOT NULL;
CREATE INDEX id_map_kitsu   ON id_map(kitsu_id)   WHERE kitsu_id IS NOT NULL;

ALTER TABLE series ADD COLUMN metadata_from TEXT;   -- who metadata_json is from. Filled with 'anilist' where there is any
```

`0049_follow_rules_v2.sql`, with step 3:

```sql
ALTER TABLE follow_rules ADD COLUMN backup_source_ids TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(backup_source_ids));
-- The trigger follow_rules_revive lists its columns: it is made again with the new one.

ALTER TABLE torrents ADD COLUMN picked_by TEXT CHECK (picked_by IS NULL OR picked_by IN ('rule','group','prefetch'));
-- torrents.rule_id is there since 0001.

CREATE TABLE auto_units (                    -- what was seen and fetched by itself. Kept: it is why nothing comes twice
  series_id     INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('episode','chapter','volume','special')),
  number        REAL NOT NULL,
  first_seen_at INTEGER NOT NULL,            -- the wait for a group counts from here
  state         TEXT NOT NULL CHECK (state IN ('seen','adding','taken','waiting','refused')),
  infohash      TEXT,
  release_group TEXT,
  version       INTEGER,
  tier          TEXT,                        -- 'web' | 'bd'
  tries         INTEGER NOT NULL DEFAULT 0,
  taken_at      INTEGER,
  replaced_at   INTEGER,
  PRIMARY KEY (series_id, kind, number)
) STRICT;

CREATE TABLE followed_groups (
  id INTEGER PRIMARY KEY,
  mode       TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  name       TEXT NOT NULL,
  key        TEXT NOT NULL,                  -- the name as the parser compares it
  download   INTEGER NOT NULL DEFAULT 0 CHECK (download IN (0,1)),
  new_series INTEGER NOT NULL DEFAULT 0 CHECK (new_series IN (0,1)),   -- counts only with download
  created_at INTEGER NOT NULL,
  UNIQUE (mode, key)
) STRICT;

CREATE TABLE people_follows (
  person_id       INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  alerts          INTEGER NOT NULL DEFAULT 1 CHECK (alerts IN (0,1)),
  known           TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(known)),   -- the works that are not new any more
  followed_at     INTEGER NOT NULL,
  last_checked_at INTEGER
) STRICT;
```

`rule_decisions` is made again in 0049, because today it needs a rule and only knows *grab*, *skip* and *upgrade*. Its rows are copied.

```sql
CREATE TABLE rule_decisions (
  id            INTEGER PRIMARY KEY,
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  origin        TEXT NOT NULL CHECK (origin IN ('rule','group','prefetch')),
  rule_id       INTEGER REFERENCES follow_rules(id) ON DELETE CASCADE,
  group_id      INTEGER REFERENCES followed_groups(id) ON DELETE CASCADE,
  series_id     INTEGER REFERENCES series(id) ON DELETE CASCADE,
  kind          TEXT,
  number        REAL,
  source_id     TEXT,
  infohash      TEXT,
  release_group TEXT,
  title         TEXT NOT NULL,
  decision      TEXT NOT NULL CHECK (decision IN ('seen','grab','skip','upgrade','wait','ask','hold')),
  reason        TEXT NOT NULL,               -- a code. The words are in locales/
  published_at  INTEGER,
  at            INTEGER NOT NULL
) STRICT;
-- 14 days. Addresses are not kept: they can carry a token.
```

`0050_release_dates.sql`, with step 4. It was not in the contract as approved: without it there is nothing to learn the rhythm of §9 from, because a release is kept nowhere.

```sql
CREATE TABLE release_dates (                 -- when it first came out at a source. The newest 40 of each kind
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  kind      TEXT NOT NULL CHECK (kind IN ('episode','chapter','volume','special')),
  number    REAL NOT NULL,
  out_at    INTEGER NOT NULL,
  PRIMARY KEY (series_id, kind, number)
) STRICT;
```

`0052_planner_delays.sql` (`schema-v25-planner-delays.sql`), for the cards of the Calendar (D-120):

```sql
-- A series by what its tracker calls it, because most of a coming season has no row here.
CREATE TABLE season_picks (
  season      TEXT NOT NULL CHECK (season IN ('WINTER','SPRING','SUMMER','FALL')),
  year        INTEGER NOT NULL,
  provider    TEXT NOT NULL,                 -- 'anilist' | 'mal' | 'kitsu'
  external_id TEXT NOT NULL,
  pick        TEXT NOT NULL CHECK (pick IN ('keep','maybe','skip')),
  decided_at  INTEGER NOT NULL,              -- the order in which they go to the plan
  PRIMARY KEY (season, year, provider, external_id)
) STRICT;

-- When an episode was on, and when a source first had it from this group. The newest 8 of each series and group are kept.
CREATE TABLE release_delays (
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  key       TEXT NOT NULL,                   -- the name of the group as it is compared
  name      TEXT NOT NULL,
  number    REAL NOT NULL,
  aired_at  INTEGER NOT NULL,
  out_at    INTEGER NOT NULL,
  PRIMARY KEY (series_id, key, number)
) STRICT;
```

**Not needed, although the build doc names them:** `tracker_providers` (settings), `scanlator_priority` (`release_prefs.groups`), `backup_sources` (a column) and `prefetch_state` (`auto_units`).

## 11. Commands

**Series are named by `SeriesRef` instead of `anilistId`,** in step 1: `series_match_pick`, `series_open`, `library_match`, `library_add`, `series_merge`, `series_split`, and in `SeriesCard` and the other types that carry it. The argument and the field are called `seriesRef`. Rust and the pages change together.

```ts
type Provider = "anilist" | "mal" | "kitsu" | "local";
type SeriesRef = { provider: Exclude<Provider, "local">; id: string };
```

| Command | Args | Result |
|---|---|---|
| `trackers_status` | – | `TrackersStatus` |
| `trackers_set_main` | `{ provider: Provider }` | `TrackersStatus`. `tracker_unavailable` |
| `trackers_set_client_id` | `{ clientId: string \| null }` | `TrackersStatus`. The user's own for MyAnimeList; `null` goes back to Enten's |
| `trackers_map_update` | – | `{ entries: number; at: number }` |
| `series_id_set` | `{ seriesId; provider; id: string \| null }` | `null`. `id_taken` with the series that has it |
| `rules_list` | `{ mode }` | `RuleRow[]` |
| `rules_get` | `{ seriesId }` | `FollowRule \| null` |
| `rules_save` | `FollowRule` | `FollowRule`. Also follows |
| `rules_remove` / `rules_restore` | `{ seriesId }` | `null` |
| `rules_dry_run` | `{ rule: FollowRule }` | `RuleDecision[]` |
| `rules_run_now` | `{ mode; seriesId? }` | `{ started: boolean }`. The result comes as an event |
| `rules_log` | `{ mode; seriesId?; before?: number }` | `RuleDecision[]`, 50 at a time |
| `rules_answer` | `{ decisionId: number; take: boolean }` | `null`. For what waits |
| `release_prefs_get` / `release_prefs_save` | `{ mode; seriesId: number \| null }` / `ReleasePrefs` | `ReleasePrefs`. Without a series: the defaults of the mode |
| `following_overview` | `{ mode }` | `FollowingOverview` |
| `following_seen` | `{ mode }` | `null`. Writes `following.lastSeen` |
| `radar_list` | `{ mode; before?: number }` | `RadarItem[]` |
| `calendar_list` | `{ mode; from; to; list: "mine" \| "plan" \| "all" }` | `CalendarItem[]`. At most 62 days, else `bad_range`. The season stays `series_season` |
| `calendar_found` | `{ mode }` | `{ seriesId: number; numbers: number[] }[]`: the episodes or chapters that a source had, as far as Enten knows |
| `release_delays` | – | `GroupDelay[]` (`{ name; medianMin; last: number[]; seriesIds: number[] }`), the fastest first. Anime; empty in Local |
| `season_picks` | `{ season; year }` | `SeasonPick[]` (`{ seriesRef; pick: "keep" \| "maybe" \| "skip" }`), in the order they were made |
| `season_pick_set` | `{ season; year; seriesRef; pick: … \| null }` | `null`. `pick: null` takes it back |
| `groups_followed` / `group_follow_set` | `{ mode }` / `{ mode; name; follow: boolean; download?: boolean; newSeries?: boolean }` | `FollowedGroup[]` |
| `search_signs` | `{ mode; shown: { key: string; hit: SearchHit }[] }` | `ReleaseSigns[]`, only for results of which something is known |
| `people_follows` / `people_follow_set` | `{ mode }` / `{ id; on: boolean; alerts?: boolean; seen?: boolean }` | `PersonFollow[]` / `null`. `seen`: the new works are no news any more. `needs_anilist`, and `not_found` for a character |

```ts
type TrackersStatus = {
  main: Provider;
  providers: { id: Provider; ready: boolean; why: "no_client_id" | "refused" | "resting" | null }[];
  malClient: "enten" | "own" | null;                 // never the ID itself
  map: { entries: number; at: number } | null;
};
type FollowRule = {
  seriesId: number; enabled: boolean; names: string[];
  sourceIds: string[]; backupSourceIds: string[];    // [] = every one that may be used automatically
  startFrom: number | null; prefs: ReleasePrefs | null;   // null: the defaults of the mode
};
type ReleasePrefs = {
  mode: Mode; seriesId: number | null;
  groups: { name: string; afterMin: number }[];      // "*trusted" and "*any" are names too
  resolution: string | null; codecInclude: string | null; codecExclude: string | null;
  audio: "any" | "dual" | "jp" | null; subLang: string | null;
  wordsIn: string[]; wordsOut: string[]; minSeeders: number | null; trustedOnly: boolean | null;
  batches: "never" | "when_behind" | "prefer_finished" | null;
  upgradeV2: boolean; upgradeGroup: boolean; upgradeBd: boolean; upgradeWindowH: number; preferVolumes: boolean | null;
};
type RuleDecision = {
  id: number | null;                                 // null in a dry run
  origin: "rule" | "group" | "prefetch"; seriesId: number | null; unit: { kind: UnitKind; number: number } | null;
  title: string; group: string | null; sourceId: string | null;
  decision: "seen" | "grab" | "skip" | "upgrade" | "wait" | "ask" | "hold";
  reason: string; until: number | null; publishedAt: number | null; at: number;
};
type NextUnit = { kind: UnitKind; number: number | null; at: number; about: boolean };   // null: the tracker says when, and not which one
type RuleRow = { series: SeriesCard; rule: FollowRule; next: NextUnit | null; last: RuleDecision | null; onBackup: boolean };
type CalendarItem = { series: SeriesCard; next: NextUnit; state: "expected" | "waiting" | "downloading" | "ready"; followed: boolean };
type RadarItem = { kind: "expected"; item: CalendarItem } | { kind: "out"; decision: RuleDecision; series: SeriesCard | null };
type FollowingOverview = {
  next: CalendarItem | null; week: CalendarItem[]; fresh: RadarItem[]; waiting: RuleDecision[];
  lastLookAt: number | null; nextLookAt: number | null;
};
type FollowedGroup = { id: number; mode: Mode; name: string; download: boolean; newSeries: boolean; lastDropAt: number | null };
type PersonFollow = {
  id: number; name: string; nameNative: string | null; kind: PersonKind; alerts: boolean; inLibrary: number; followedAt: number;
  fresh: SeriesCard[];                               // new since the user followed them, or since `seen`
};
type ReleaseSigns = { key: string; seriesId: number; rule: boolean; onDisk: boolean; watched: boolean; betterThan: string | null };   // "WEB"
```

**Event `enten:rules`:** `{ mode; state: "looking" | "done"; queued: number; waiting: number }`.

**Settings**

| Key | Begins with |
|---|---|
| `trackers.main` | `"anilist"` |
| `following.checkEveryMin` | 15 (5–120) |
| `bandwidth.week` | 336 letters, Monday 00:00 first: `f` full, `s` slow, `p` paused. All `f` |
| `bandwidth.slowDownKbps` / `slowUpKbps` | 1024 / 256 |
| `prefetch.enabled` | `false` (was `true`, never built) |
| `prefetch.animeNext` / `mangaNext` | 1 / 1 (chapters were 3) |

**What leaves the computer:** requests to the main tracker, its pictures, and the ID map from GitHub after a yes. The picture hosts of MyAnimeList and Kitsu are added to `img-src`. No new crates are planned.

## 12. The order

Each step is finished, tested and committed before the next one. After each, the app is as usable as before.

1. **Trackers and IDs. Built 31 Dec 2026.** `src-tauri/src/trackers/`, 0048, `SeriesRef`. AniList behaves exactly as before, and all existing tests pass. The trait that all trackers share comes with the second one, in step 2.
2. **Local, Kitsu, MyAnimeList,** the ID map, Settings and Setup. **Built 31 Dec 2026.** No migration. MyAnimeList is *Not in this version* until there is a client ID, and its tests use answers made after published descriptions.
3. **Rules.** 0049, the look, groups in order, the Safety Check, dry run, better versions. *Follow* and the rule on the Series page. **Built 31 Dec 2026.** `src-tauri/src/rules/`. Groups that are followed and the next ones ready came with step 5, backup sources with step 6.
4. **Following, Calendar and Radar. Built 31 Dec 2026.** `src-tauri/src/rules/agenda.rs` and `dates.rs`, 0050, `pages/Following/` and `pages/Calendar/`. The sidebar and Home have real data. The tab *Groups and people* comes with step 5, because until then it would be empty.
5. **Groups, people, the next ones ready, speed by the hour. Built 31 Dec 2026.** `rules/groups.rs`, `rules/ahead.rs`, `series/people/follow.rs`, `engine/week.rs`. The tab *Groups and people*, *Follow* on a release in Search and on a profile, Settings → Network → *Speed by the hour*, and the schedule line on Downloads. No migration.
6. **Sources that fail, and Search. Built 1 Jan 2027.** `rules/standby.rs`, `rules/signs.rs`, `series/also.rs`. The second list of sources in the rule and its line on Following and on the Series page; the chips, the pasted links, the other names and the signs in Search. No migration, one new command (`search_signs`).
7. **For you (F57). Built 1 Jan 2027** (D-116, D-118). `src-tauri/src/foryou/`, `series/tips.rs`, 0051, `pages/ForYou/`. Three new commands. §15.

Rust is written in a copy of the tree, as always: the app of `bun td` runs on the real library. Migration 0048 is tried on a copy of a real database first.

**It is done when**

- the four trackers can be exchanged without an error in Search, Home, Calendar and Series, and Local sends no request to a tracker (a test counts them);
- after 0048 every series has the IDs it had before;
- nothing outside `trackers/anilist.rs` has an address of AniList or reads `series.anilist_id`, and nothing expects every series to have an AniList ID;
- in Local, titles, covers and the calendar come only from files, sources and the user;
- a group that was only followed downloads nothing, and never shows 18+ while that is hidden, nor the other mode;
- a followed series gets its next episode once, also after a restart in the middle and after a second look;
- groups in order, the wait and the way back to a source are tested with a clock that stands still;
- a disguised program and an archive with a password are held back without anybody there, with the level *Off* as well;
- a paused half hour stops what is running;
- no test asks a real site;
- a second Enten with its own data has done it from *Follow* to a file in the Library, with a source of its own on the same computer.

## 13. Differences from the older docs

| Older | Here | Why |
|---|---|---|
| D-08, `AGENTS.md` §10: client IDs only at M12 | MyAnimeList's is needed for M09's part of it to be switched on | It wants one for public facts too |
| `sync.md`: client IDs come from the user | One of Enten's, the user's own if they want | D-114 |
| M09: 0049 makes `follow_rules`, `release_prefs` and `rule_decisions` | They are changed | They are there since 0001 |
| M09: `scanlator_priority`, `backup_sources`, `prefetch_state`, `tracker_providers` | Not made | §10 |
| M09: the ID map works across all trackers | Anime only | It has no manga |
| M09: the map may be shipped | Fetched after a yes | It is large, gets old, and has a licence of its own |
| `rules_dry_run { seriesId }` | `{ rule }` | So that changes can be tried before saving |
| `people_follow_set { mode, kind, anilistId, name, follow }` in `ipc.md` | `{ id, on, alerts, seen }` | People have a table since 0018 |
| `following.design`, F154 | One design | §14 |
| `prefetch.enabled` on | Off | D-104 and the build doc: the user switches it on |

**Not in M09:** signing in and syncing lists (M12), other trackers, an inbox (F169), `.ics` (F77), the rest of the season planner and of the recap (F74, §9), SeaDex (F73), noticing games by itself (`bandwidth.onGame`), rules for categories, and direct downloads by a rule.

## 14. Decided

Yassett took every suggestion on 31 Dec 2026 (D-115).

1. **Following has one design,** as the Library does since D-79, without the switch *Original / RC-18 / New*.
2. **Automatic downloads are checked at *Balanced* even when the level is *Off*.** The other way would be to respect *Off*, and then a disguised program gets in unseen.
3. **After a better version arrives, the old file goes to the recycle bin by itself.** SPEC F25 says so. The other way is to keep both and offer it under *Duplicates*.
4. **More than 5 at once wait for the user.** The number is a guess.
5. **Changing to Local keeps the titles and covers that a tracker gave before,** and only stops asking. The other way is to put them away and show only what files, sources and the user say, which is what the build doc says word for word. Dates of a tracker are not used either way.

## 15. Step 7: For you (F57)

> Added in docs v1.60 (1 Jan 2027, D-116). Yassett asked for For you to be part of M09. **Built 1 Jan 2027**; what was chosen is in D-118. The design is RC-09, and `AGENTS.md` §10 rule 12 applies: story first, controls quiet (`polished-features.md` §2.10).

**In one sentence:** one pick for tonight and a few quiet shelves, each card saying why it is there, worked out on this computer from what the user already has.

**Not to be confused with.** `#/Discover` is not For you: it leads to Home. The Series page already has *If you liked this, you would like* (`library.md`), which is about one series and says itself that it is not F57.

### The screen

- **Privacy line** under the title: worked out on this device; no account, no server; incognito series never count.
- **Tonight's pick** hero: banner and cover, the reason in one sentence ("Because you finished Goodnight Punpun."), 3–4 reason chips (shared genres with the seed, share of your time in that genre, length, studio or author), *Watch E1 / Read Ch1*, *Plan to Watch / Read* (the plan of F67, `plan_order` and `list_status = 'planning'`; shows *In your plan* when it is there already) and *Not for me*.
- **Shelves,** each with its kanji mark and a plain heading: 縁 *Because you finished X* (up to two seeds, each card with its reason), 静 / 烈 / 笑 *By mood* (Quiet evenings / Edge of your seat / Something light; moods are groups of genres and tags, not a model), 匠 *The people behind it* (studios or authors: what you have seen, what is next from them), 再 *Worth a rewatch / re-read*, 待 *Waiting in Plan to Watch / Read*, 仕 *How picks are made* (plain words, weights on demand, *Reset "not interested"*).
- **Every card:** Plan and *Not interested*, with Undo. A dismissed pick leaves every shelf at once.
- **Empty state** with fewer than 5 finished series in the mode, saying why and how many are missing. The plan is there too.
- SeaDex never appears (it is not built).

### Where the picks come from

| Main tracker | Candidates |
|---|---|
| AniList | Recommendations and relations of series the user finished or scored, through `trackers/`, cached 7 days, asked in batches and only for the user's own library, at most 50 media a day (F57). Plus genre overlap, weighted by the user's scores. The relations M08 already keeps (`relation_nodes`, `relation_edges`) are used first. |
| MyAnimeList, Kitsu | §2: recommendations and relations stay AniList's, and with another main tracker AniList gets no request. So candidates come from relations and recommendations already stored, from genre overlap of what is known, and from the local signals below. Whether these two may give recommendations of their own is not decided; until it is, they are not asked for them. |
| Local | Zero outbound calls. Only the user's own library, history, favorites, plan, scores, followed people and groups (M09 step 5), the relations already stored, and what the enabled sources list. |

Also used, in every mode: the people and groups the user follows, and what is in the Release Radar, as reasons ("From a studio you follow", "Out this week"), never as a download.

### Rules

- Anime and manga never mix: manga picks come from manga history only.
- Single user (D-55).
- 18+ is left out while `security.hide18` is on.
- Incognito series are never an input and never shown as a pick.
- Left out: what was begun, paused, finished, dropped or dismissed. What is in the library and was not begun can be a pick (D-118).
- A later season waits until the one before it is finished.
- Tonight's pick is the same one until the day is over.
- Nothing about taste is sent anywhere. Requests go only to the main tracker, only for the user's own series, and never in Local.
- Reasons are sentences and small chips, never scores.

### How it is worked out

Each thing that speaks for a series gives points, and the one with the most is the reason on its card (`foryou/points.rs`):

| What | At most |
|---|---|
| It goes on with a finished one | 5 × how much that one was liked |
| People on AniList who liked one of the user's liked it | 4 |
| Its genres, by what was finished, scored, loved and dropped. Genres the user drops count against it | 3 |
| A studio or author the user follows or has a heart for, or finished two or more series of | 2.5 |
| The first episode or chapter is on this computer | 1.5 |
| It is in the plan | 1 |
| Something of it came out this week | 0.5 |

Tonight's pick is one of the best five, those with at least 75 % of the points of the first, and another one each day. Moods are groups of genres in `foryou/arrange.rs`. *Worth a rewatch* leaves out what was finished in the last 30 days, unless more of it comes soon, and what has a score below 7.

### Data and commands

- `reco_dismissals` (`0051`, `schema-v24-reco-dismissals.sql`): the mode, the tracker and its ID; `local` and the number of the series for one that no tracker knows.
- `$.tips` in `series.metadata_json`: what AniList recommends after a series, for 7 days. `app_state`: `foryou.asked` counts the series of a day, `foryou.tonight.<mode>` keeps the pick of the day.
- Settings: `recommendations.enabled` (on) and `recommendations.useScores` (on), both in *How picks are made*.
- Commands: `foryou_get`, `reco_dismiss_set`, `reco_dismiss_clear` (`ipc.md`).
- *Plan to Watch / Read* writes only the local plan.

### Not in step 7

Signing in and writing to a tracker (M12), F134 Discover (browse by season, genre, studio and mood), F135 blended suggestions beyond what F57 already mixes, and the Home block `recommended` and a Library tab of F57 unless Yassett adds them.

### Done when (step 7)

*For you* in the sidebar opens the screen in both modes; every card shows the reason it was ranked by; *Not interested* and its Undo work and survive a restart; with fewer than 5 finished series the empty state explains why; and in Local mode a test counts zero outbound requests.
