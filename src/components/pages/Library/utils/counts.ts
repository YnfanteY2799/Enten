import { filterShelf, hasPick, type PickKey, type ShelfFilter } from "./filter.ts";

import type { LibraryItem } from "@/api/Library/index.ts";

/**
 * How many series each choice would leave, with the other filters as they are. One pass over the shelf for a kind, the first time it is asked.
 *
 * @example
 * ```ts
 * const left = countLeft(items, filter);
 * left("genre", "Drama"); // 12
 * ```
 */
export function countLeft(items: ReadonlyArray<LibraryItem>, filter: ShelfFilter): (key: PickKey, value: string) => number {
	const bases = new Map<PickKey, ReadonlyArray<LibraryItem>>();
	return (key, value) => {
		let base = bases.get(key);
		if (!base) {
			// Genres narrow each other, so a genre counts with the ones that are on. Of a format there is only one: the others do not matter.
			base = filterShelf(items, filter, key === "genre" || key === "tag" || key === "mine" ? undefined : key);
			bases.set(key, base);
		}
		return base.filter((item) => hasPick(item, key, value)).length;
	};
}
