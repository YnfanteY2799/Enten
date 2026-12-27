import { stageOf, type StageKey } from "./filter.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { LibraryGroup } from "@/stores/settingsStore.ts";

export type ShelfGroup = {
	/** The genre, the first year of the decade, the maker or the stage. `null`: not known, or the only shelf there is. */
	key: string | null;
	items: ReadonlyArray<LibraryItem>;
};

const STAGE_ORDER: ReadonlyArray<StageKey> = ["near", "going", "fresh", "done"];

const KEY: Record<Exclude<LibraryGroup, "none">, (item: LibraryItem) => string | null> = {
	// Its first one: a series stands on one shelf.
	genre: ({ genres }) => genres[0] ?? null,
	decade: ({ year }) => (year === null ? null : String(Math.floor(year / 10) * 10)),
	maker: ({ studio }) => studio,
	stage: stageOf,
};

/** Which shelf comes first: by stage as you would pick them up, the newest decade, else the fullest one. Not known goes last. */
function before(by: LibraryGroup, a: ShelfGroup, b: ShelfGroup): number {
	if (a.key === null || b.key === null) return Number(a.key === null) - Number(b.key === null);
	if (by === "stage") return STAGE_ORDER.indexOf(a.key as StageKey) - STAGE_ORDER.indexOf(b.key as StageKey);
	if (by === "decade") return Number(b.key) - Number(a.key);
	return b.items.length - a.items.length || a.key.localeCompare(b.key);
}

/**
 * The series on one shelf, or on one for each genre, decade, maker or stage. The order within a shelf stays.
 *
 * @example
 * ```ts
 * groupShelf(items, "decade"); // [{ key: "2020", items: […] }, { key: "2010", items: […] }]
 * ```
 */
export function groupShelf(items: ReadonlyArray<LibraryItem>, by: LibraryGroup): ReadonlyArray<ShelfGroup> {
	if (by === "none") return [{ key: null, items }];
	const shelves = new Map<string | null, Array<LibraryItem>>();
	for (const item of items) {
		const key = KEY[by](item);
		const shelf = shelves.get(key);
		if (shelf) shelf.push(item);
		else shelves.set(key, [item]);
	}
	return [...shelves].map(([key, all]) => ({ key, items: all })).sort((a, b) => before(by, a, b));
}
