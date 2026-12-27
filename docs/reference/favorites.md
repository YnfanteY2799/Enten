# Favorites (F157 / F158) · docs v1.16

> Decision **D-67**. Design: RC-19 `#/Favorites` (tabs `?tab=series|character|studio|staff|music|author`), Library `?tab=fav` and the Favorites shelf, hearts on series / people / themes.

## Tabs per mode

| Anime | Series · Characters · Studios · Staff · Music |
| Manga | Series · Characters · Authors |

**Music** is the existing *Liked* list of themes (`theme_likes`, F81); no second store.

## Rules

- One heart everywhere (series page, card quick edit, person page, music rows). Toggling shows the undo toast (F170).
- `storage.favourites` (default true): auto-delete, *Free up space* and cleanup (F21) skip hearted series and the files of liked themes. *Duplicates* (F40) lists them and marks nothing by itself.
- Order: drag to reorder inside a tab (`position`).

## Sync (F158)

| Service | Series | Characters | Staff / authors | Studios |
|---|---|---|---|---|
| AniList | ✓ | ✓ | ✓ | ✓ |
| MyAnimeList | ✓ | ✓ | ✓ (people) | — local only |

`favorites.syncAniList` (default true when AniList is connected), `favorites.syncMal` (default false), `favorites.syncDirection` two-way / pull. Conflicts → union. A removal that came from the remote is shown as an inbox item and asked, never applied silently.

## Settings (Rust: `#[serde(default)] favorites: Favorites`)

| Key | Values | Default |
|---|---|---|
| `favorites.syncAniList` | bool | true |
| `favorites.syncMal` | bool | false |
| `favorites.syncDirection` | two-way / pull | two-way |
| `storage.favourites` | bool | true (Rust `Storage.favourites`) |

## IPC

`favorites_list { mode, kind }`, `favorite_set { mode, kind, ref, on }`, `favorites_reorder`, `favorites_sync_now`.
