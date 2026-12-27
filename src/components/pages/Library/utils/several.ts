import { closeToast } from "@/stores/undoStore.ts";
import { create } from "zustand";

import type { LibraryItem, ManyChange } from "@/api/Library/index.ts";

/** A change of several series that shows already and is saved when its undo toast ends. */
export type Waiting = { ids: ReadonlySet<number>; change: ManyChange; toast: number; done: Promise<void> };

/**
 * What waits for its undo toast (F71). The Library lays it over what it was answered, so asking again in the meantime does not show the old state.
 *
 * @example
 * ```ts
 * const waiting = useSeveral((state) => state.waiting);
 * const shown = items.map((item) => withSeveral(item, waiting));
 * ```
 */
export const useSeveral = create<{ waiting: ReadonlyArray<Waiting> }>(() => ({ waiting: [] }));

export function addWaiting(one: Waiting): void {
	useSeveral.setState(({ waiting }) => ({ waiting: [...waiting, one] }));
}

export function dropWaiting(one: Waiting): void {
	useSeveral.setState(({ waiting }) => ({ waiting: waiting.filter((other) => other !== one) }));
}

/** Saves what still waits for this series, or `null` when nothing does. A change of its own has to come after it, or it would be written over. */
export function settle(seriesId: number): Promise<unknown> | null {
	const ones = useSeveral.getState().waiting.filter(({ ids }) => ids.has(seriesId));
	for (const { toast } of ones) closeToast(toast);
	return ones.length > 0 ? Promise.all(ones.map(({ done }) => done)) : null;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** A series as the change leaves it. */
export function changed(item: LibraryItem, { status, addTags = [], removeTags = [], favorite }: ManyChange): LibraryItem {
	const left = item.tags.filter((tag) => !removeTags.some((one) => same(one, tag)));
	return {
		...item,
		status: status ?? item.status,
		tags: [...left, ...addTags.filter((tag) => !left.some((one) => same(one, tag)))],
		favorite: favorite === undefined ? item.favorite : favorite ? (item.favorite ?? Number.MAX_SAFE_INTEGER) : null,
	};
}

export function withSeveral(item: LibraryItem, waiting: ReadonlyArray<Waiting>): LibraryItem {
	return waiting.reduce((now, { ids, change }) => (ids.has(item.seriesId) ? changed(now, change) : now), item);
}
