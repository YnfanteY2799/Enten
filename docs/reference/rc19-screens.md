# RC-19 screens contract (F149–F174) · docs v1.16

> Decisions D-65…D-74. Prototype: `design/rc-19/enten-rc19.html` (offline, `file://`). The prototype is a base, not a pixel-perfect spec (D-57). All data is mock. Fonts M PLUS 1 / M PLUS 1 Code. Motion: motion/react, transform and opacity only, reduced motion → fades.

| Area | Route(s) | Hooks (data-*) | F |
|---|---|---|---|
| People index / profile | `#/People`, `#/People/<id>` | person-card, person-page, follow-btn, new-work, person-wrong-mode | F149 |
| Journal | `#/Library/Journal` (`?view=ratings`, `?empty=1`) | journal-entry, journal-stats, journal-ratings, journal-empty-toggle | F150 |
| Watch Party | `#/Watch/<id>?panel=party&party=create|join|live` | party-stage, party-code, party-members, party-chat, party-start | F151 |
| Unified player | `#/Watch/<id>` `?stream=1` `&gate=1` `?panel=subs|capture|episodes|cast|sound|anime4k|external|safety|info` | player19, stream-chip, stream-gate, skip-intro, mini-btn | F152 |
| Reader + novel | `#/Read/<id>`, `?novel=1` | reader-tools19, reading-time, novel-reader | F153 |
| Design switcher | `#/Following?design=original|rc18|flow`. Not on the Library: one design since D-79, `library.md` §6.5 | design-bar, design-switch | F154 |
| Library New | `#/Library` `?focus=` `?tab=fav` `?sort=aired` | flow-hero, flow-card, fav-shelf, quick-edit, unwatched, lib-sort | F155, F167 |
| Following New | `#/Following` `?fresh=1` `?day=3` | flow-stage, ink-week, ink-day, ink-slot, fresh-band, people-entry | F156 |
| Favorites | `#/Favorites` `?tab=` | fav-grid, heart, fav-sync | F157, F158 |
| Setup | `#/Setup?step=6` (Watching & safety), `step=7` (Your screens), `step=8` Done | setup-watch, setup-screens | F159 |
| Home | `#/Home` | continue-row, continue, tonight | F160, F161 |
| Series | `#/Series/<id>` `?compare=1` `?mini=<id>` | previously, mark-upto, release-compare, credits, video-mini | F162–F165 |
| Downloads | `#/Downloads` | dl-extras, ready-at, watchable, dl-group, auto-priority | F166 |
| Search | `#/Search` | recent-searches, library-first | F168 |
| Inbox / undo / drop | bell, `?inbox=1`, `?drop=1` | inbox-bell, inbox, inbox-item, dropzone | F169–F171 |
| Card styles | `#/Library?card=poster|spine|banner|info|minimal&view=grid|list|compact`, `?gallery=1` | card-gallery, card-option, card-style | F172 |
| Settings search | `#/Settings?sq=dark`, `&hl=<title>` | settings-search, settings-result, setting-hl | F173 |
| New settings groups | `#/Settings?g=screens|streaming|party|people|everyday` | settings-screens … | F174 |

## Rules carried into the app

1. Hover state is mirrored by focus (keyboard) and lives in component state; one tab stop per grid, arrows inside.
2. Every new key is in `settings.schema.json` with a typed Rust field and `#[serde(default)]` (root and sections are `deny_unknown_fields`).
3. Every new setting adds a search-index entry (D-72).
4. Deletes and removes go through the undo toast (D-73).
5. No animated width, height, blur or layout properties; the RC-19 check fails on them.
