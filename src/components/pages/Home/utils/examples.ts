import { seriesKey, standInId } from "@/utils/functions/seriesRef.ts";
import { READY_MADE, SECTIONS } from "./catalog.ts";

import type { HomeBlockItem, HomeBlockPayload, HomeBlockType, HomeBuilder, HomeNote } from "@/api/Home/index.ts";
import type { GenreShelf, SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/** Sections that ask something else than the library: nothing here could stand in for their answer. */
const NO_EXAMPLE: ReadonlySet<HomeBlockType> = new Set(["source_latest", "tracker_trending", "tracker_seasonal", "tracker_list"]);

/** Every series of the shelves once: the most popular ones lead several genres. No films, which have no episodes to count. */
export function examplePool(shelves: ReadonlyArray<GenreShelf>): Array<SeriesCard> {
	const pool = new Map<string, SeriesCard>();
	for (const { series } of shelves) for (const one of series) if (one.cover !== null && one.episodes !== 1) pool.set(seriesKey(one), one);
	return [...pool.values()];
}

/** It was asked and has nothing, without anything being wrong: a source that failed, or was not picked, is no reason for examples. */
export function nothingYet(data: HomeBlockPayload | undefined): boolean {
	return data !== undefined && data.items.length === 0 && (data.emptyReason ?? "no_items") === "no_items";
}

/** The library of this mode holds nothing yet. */
export function libraryEmpty(builder: HomeBuilder): boolean {
	return !builder.previews.some((preview) => preview.type === "recently_added" && preview.items.length > 0);
}

/** What a card of this section would say, for the one at `index` of `count`. */
function exampleNote(type: HomeBlockType, series: SeriesCard, index: number, count: number, mode: Mode, now: number): HomeNote {
	const anime = mode === "anime";
	const total = (anime ? series.episodes : series.chapters) ?? (anime ? 12 : 96);
	const latest = Math.min(total, 8 + index * 3);
	switch (type) {
		case "hero":
		case "continue":
			return { kind: "paused", minutes: 9 + index * 4 };
		case "tonight_30": {
			const sittings = index === 0 ? 1 : 2;
			return { kind: "tonight", count: anime ? sittings : sittings * 2, minutes: anime ? sittings * 24 : sittings * 14 };
		}
		case "play_queue":
			return { kind: "queued", minutes: 24, here: true };
		case "almost_done":
			return { kind: "left", count: index + 1 };
		case "finale_soon":
			return { kind: "finale", count: (index % 3) + 1 };
		case "ready_offline":
			return { kind: "on_disk", count: Math.min(total, 6 + index * 5) };
		case "unread_volumes":
			return anime ? { kind: "unread", count: Math.max(6, total), volumes: null } : { kind: "unread", count: (index + 1) * 9, volumes: index + 1 };
		case "followed_new":
		case "followed_week":
			return { kind: "released", unit: latest, at: now - 2 * HOUR - index * DAY };
		case "airing_today":
			return { kind: "airs", unit: latest, at: new Date(now).setHours(8, 0, 0, 0) + Math.round((index * 15 * HOUR) / count), about: false };
		case "recently_added":
			return { kind: "added", at: now - HOUR - index * DAY };
		case "recently_downloaded":
			return { kind: "downloaded", at: now - (index + 1) * 3 * HOUR };
		case "because_you":
			return { kind: "shares", genres: series.genres };
		default:
			return { kind: "length", count: total, year: series.year };
	}
}

/**
 * What a section looks like with something in it, from popular series, while yours has nothing. Each kind starts at another place of the
 * pool, so the cards do not all show the same three.
 *
 * Trap: only the builder shows these, and it says so beside them. Home never does.
 *
 * @example
 * ```ts
 * const items = exampleItems("almost_done", examplePool(shelves), "anime", 3);
 * ```
 */
export function exampleItems(type: HomeBlockType, pool: ReadonlyArray<SeriesCard>, mode: Mode, limit: number, now = Date.now()): Array<HomeBlockItem> {
	if (NO_EXAMPLE.has(type) || pool.length === 0) return [];
	const card = READY_MADE.indexOf(type);
	const start = (card >= 0 ? card : SECTIONS.findIndex((kind) => kind.type === type)) * 3;
	const count = Math.min(limit, pool.length);
	return Array.from({ length: count }, (_, index) => index).flatMap((index) => {
		const series = pool[(start + index) % pool.length];
		if (!series) return [];
		const note = exampleNote(type, series, index, count, mode, now);
		const item: HomeBlockItem = { title: series.title, note };
		if (type === "recently_downloaded") {
			const unit = { start: index + 4, end: index + 4 };
			return {
				...item,
				// Never the id of a real download.
				torrentId: -standInId(series),
				sizeBytes: (mode === "anime" ? 1400 : 60) * 1024 * 1024,
				parsed: {
					kind: mode,
					title: series.title,
					altTitles: [],
					extras: [],
					isBatch: false,
					...(mode === "anime" ? { episodes: unit, resolution: "1080p" } : { chapters: unit }),
				},
			};
		}
		const started = type === "hero" || type === "continue";
		return {
			...item,
			// Never the id of a series in the library.
			seriesId: -standInId(series),
			native: series.titleNative ?? undefined,
			poster: series.cover ?? undefined,
			banner: series.banner ?? undefined,
			color: series.coverColor ?? undefined,
			unit: started || type === "play_queue" ? { kind: mode === "anime" ? ("episode" as const) : ("chapter" as const), number: index * 3 + 5 } : undefined,
			progress: started ? ([0.47, 0.82, 0.15, 0.6][index % 4] ?? 0.5) : type === "almost_done" ? 0.9 - index * 0.06 : undefined,
		};
	});
}
