import { closeToast } from "@/stores/undoStore.ts";
import { create } from "zustand";
import { withDone } from "./shelf.ts";

import type { LibraryChange, LibraryItem, ManyChange, SeriesDetail } from "@/api/Library/index.ts";
import type { OwnCover } from "./picture.ts";

/** What *Edit progress* saves, all of it at once. */
export type ProgressChange = { done: number } & Required<Pick<LibraryChange, "status" | "score" | "startedAt" | "completedAt">>;

/** `cover` and `progress`: only ever for one series (F128). A `cover` of `null` is AniList's. */
type WaitingChange = ManyChange & { cover?: Pick<OwnCover, "url" | "color"> | null; progress?: ProgressChange };

/** A change that shows already and is saved when its undo toast ends. */
export type Waiting = { ids: ReadonlySet<number>; change: WaitingChange; toast: number; done: Promise<void> };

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

/**
 * Saves what still waits for this series, or `null` when nothing does. A change of its own has to come after it, or it would be written over.
 * A cover keeps its undo: nothing else writes it.
 */
export function settle(seriesId: number): Promise<unknown> | null {
	const ones = useSeveral.getState().waiting.filter(({ ids, change }) => ids.has(seriesId) && change.cover === undefined);
	for (const { toast } of ones) closeToast(toast);
	return ones.length > 0 ? Promise.all(ones.map(({ done }) => done)) : null;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** A series as the change leaves it. */
export function changed(before: LibraryItem, { status, addTags = [], removeTags = [], favorite, cover, progress }: WaitingChange): LibraryItem {
	const { done, ...rest } = progress ?? {};
	const item = { ...withDone(before, done), ...rest };
	const left = item.tags.filter((tag) => !removeTags.some((one) => same(one, tag)));
	return {
		...item,
		// AniList's colour is not known until it is saved. The old one stays that long.
		...(cover !== undefined && { cover: cover?.url ?? item.anilistCover, coverColor: cover?.color ?? item.coverColor }),
		status: status ?? item.status,
		tags: [...left, ...addTags.filter((tag) => !left.some((one) => same(one, tag)))],
		favorite: favorite === undefined ? item.favorite : favorite ? (item.favorite ?? Number.MAX_SAFE_INTEGER) : null,
	};
}

export function withSeveral(item: LibraryItem, waiting: ReadonlyArray<Waiting>): LibraryItem {
	return waiting.reduce((now, { ids, change }) => (ids.has(item.seriesId) ? changed(now, change) : now), item);
}

/** The same for the page of a series, which only shows a cover or a progress that waits. */
export function withWaiting(detail: SeriesDetail, waiting: ReadonlyArray<Waiting>): SeriesDetail {
	const { inLibrary, series } = detail;
	const own = waiting.filter(({ ids, change }) => (change.cover !== undefined || change.progress !== undefined) && ids.has(series.seriesId ?? 0));
	if (!inLibrary || own.length === 0) return detail;
	const item = withSeveral(inLibrary, own);
	return { ...detail, inLibrary: item, series: { ...series, cover: item.cover, coverColor: item.coverColor } };
}
