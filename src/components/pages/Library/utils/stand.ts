import { NO_FILTER, STAGES, filterText, stageOf, writeFilter, type ShelfFilter } from "./filter.ts";
import { sortShelf } from "./shelf.ts";

import type { LibraryItem } from "@/api/Library/index.ts";

/** Where a series can stand, from the first to the last. Each one is in exactly one of them, so they add up to the library. */
export const STANDS = ["fresh", "going", "near", "done", "cold"] as const;
export type Stand = (typeof STANDS)[number];

export type StandGroup = { stand: Stand; items: ReadonlyArray<LibraryItem> };

export function standOf(item: LibraryItem): Stand {
	return STAGES.cold(item) ? "cold" : stageOf(item);
}

/** The library by where its series stand, the last touched first in each. */
export function standGroups(items: ReadonlyArray<LibraryItem>): ReadonlyArray<StandGroup> {
	const recent = sortShelf(items, "recent", "all");
	return STANDS.map((stand) => ({ stand, items: recent.filter((item) => standOf(item) === stand) }));
}

/**
 * The filter that leaves exactly one of them. *Started* and *Nearly done* also hold what was left alone, so that is taken out when there is any:
 * the shelf must show as many as the hero says.
 */
export function standFilter(stand: Stand, anyCold: boolean): ShelfFilter {
	const without: ShelfFilter["far"] = anyCold && (stand === "going" || stand === "near") ? { cold: false } : {};
	return { ...NO_FILTER, far: { [stand]: true, ...without } };
}

/** What is on this computer and not watched or read. */
export const READY: ShelfFilter = { ...NO_FILTER, mine: { unwatched: true } };

/** What you watched or read and still have here. */
export const SEEN: ShelfFilter = { ...NO_FILTER, mine: { seen: true } };

/** Whether the shelf shows just this filter, on *All*. `text`: the filter in the address, from `filterText`. */
export function isJust(text: string, filter: ShelfFilter): boolean {
	return text === filterText(filter, null);
}

/** The address of the shelf with just this filter, on *All*. */
export function justThis(filter: ShelfFilter): Record<string, string | null> {
	return { tab: null, ...writeFilter(filter) };
}
