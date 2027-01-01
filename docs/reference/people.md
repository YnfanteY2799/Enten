# People (F149) · docs v1.16

> Decision **D-66**. Design: RC-19 `#/People`, `#/People/mappa`, `#/People/saito-keiichiro`, `#/People/tanezaki-atsumi`, `#/People/c-frieren`, manga `#/People/fujimoto-tatsuki`.

## Kinds per mode

| Mode | Kinds |
|---|---|
| Anime | studio, staff (director, composer, writer…), character, voice actor |
| Manga | author / artist, character |

Anime and manga never mix: a manga author opened in anime mode shows *This profile belongs to manga mode* with a *Switch to manga* button; nothing else.

## Profile page

*Built in M08; **Follow** and its notifications came with M09 step 5 (`trackers-rules.md` §8): `library.md` §6.3. The heart and the *Favorites* tab: §6.17-2.*

Header (glyph or image, kind, role, since), **Follow** (with undo), heart (F157), **New-work alerts** switch (per person; default from `people.newWorkAlerts`), *Coming next*, *In your anime / manga*, *Voiced by* (character) or *Characters* (VA), *Worked with*. Links in: series credits (Series → Credits), Following → *People you follow*, Search, Stats makers, Favorites.

## Data (migration 0018; `people_follows` with M09)

`people` and `people_credits`. Filled from AniList when a series, a profile or the index is opened, and kept for 30 days: `library.md` §6.3 has what is built. MAL ids are not filled yet.

## Alerts

The F48 scheduler checks followed studios / staff / authors once a day (AniList, already in the ledger). A new work becomes an inbox item (F169) and, if `people.alertChannels = both`, a push (F10). Characters have no alerts.

*Built: the look once a day, the notification and the list in Following. The inbox, and the two settings below, wait for F169: each person has a switch of their own.*

## Settings

| Key | Values | Default | Rust |
|---|---|---|---|
| `people.newWorkAlerts` | bool | true | `People.new_work_alerts` |
| `people.alertChannels` | inbox / both | both | `AlertChannels` enum |

## IPC

`people_get { id }`, `people_list { mode, kind, q }`, `people_follows`, `people_follow_set { id, on, alerts, seen }`, `series_credits { seriesId }`.
