# People (F149) · docs v1.16

> Decision **D-66**. Design: RC-19 `#/People`, `#/People/mappa`, `#/People/saito-keiichiro`, `#/People/tanezaki-atsumi`, `#/People/c-frieren`, manga `#/People/fujimoto-tatsuki`.

## Kinds per mode

| Mode | Kinds |
|---|---|
| Anime | studio, staff (director, composer, writer…), character, voice actor |
| Manga | author / artist, character |

Anime and manga never mix: a manga author opened in anime mode shows *This profile belongs to manga mode* with a *Switch to manga* button; nothing else.

## Profile page

Header (glyph or image, kind, role, since), **Follow** (with undo), heart (F157), **New-work alerts** switch (per person; default from `people.newWorkAlerts`), *Coming next*, *In your anime / manga*, *Voiced by* (character) or *Characters* (VA), *Worked with*. Links in: series credits (Series → Credits), Following → *People you follow*, Search, Stats makers, Favorites.

## Data (migration 0007)

`people`, `people_credits`, `people_follows` — see `schema-v10-rc19-draft.sql`. Filled from AniList (Staff / Studio / Character queries) when a series is added or refreshed, cached 30 d; MAL ids kept for sync.

## Alerts

The F48 scheduler checks followed studios / staff / authors once a day (AniList, already in the ledger). A new work becomes an inbox item (F169) and, if `people.alertChannels = both`, a push (F10). Characters have no alerts.

## Settings

| Key | Values | Default | Rust |
|---|---|---|---|
| `people.newWorkAlerts` | bool | true | `People.new_work_alerts` |
| `people.alertChannels` | inbox / both | both | `AlertChannels` enum |

## IPC

`people_get { id }`, `people_list { mode, kind, q }`, `people_follows`, `people_follow_set { id, on, alerts }`, `series_credits { seriesId }`.
