import { coversSources, sameSavedFilters, type SearchSort } from "./index.ts";

import type { SearchFilters, SearchHit, SourceAnswer } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

/** A finished search, kept for the session (memory only) so coming back to Search finds it as it was left. */
export type SearchSnapshot = {
	query: string;
	filters: SearchFilters;
	/** The sources it asked, by id. Empty = all. */
	onlySources: ReadonlyArray<string>;
	items: Array<SearchHit>;
	answers: Array<SourceAnswer>;
	/** What else they were asked. */
	also: Array<string>;
	/** `performance.now()` when it started: also the id of its results view. */
	startedAt: number;
	/** `Date.now()` when it finished. */
	savedAt: number;
};

/** Which page each group was on. `view` is the sort and sources the pages belong to. */
export type GroupPages = { view: string; singles: number; batches: number };

/** How the results were being looked at. */
export type ResultsView = { pages: GroupPages | null; expandedKey: string | null; focusKey: string | null; scrollTop: number };

/** What the page shows on top of the search: the order and which sources. */
export type SearchChoices = { sort: SearchSort; sources: Array<string> };

/** Older results are stale (seeders move, new releases land): past this, coming back searches again. */
const FRESH_MS = 30 * 60_000;

const snapshots = new Map<Mode, SearchSnapshot>();
const views = new Map<Mode, ResultsView & { startedAt: number }>();
const choices = new Map<Mode, SearchChoices>();

export function rememberSearch(mode: Mode, snapshot: Omit<SearchSnapshot, "savedAt">): void {
	snapshots.set(mode, { ...snapshot, savedAt: Date.now() });
}

/** A new search, or a cleared box: what was kept no longer describes the page. */
export function forgetSearch(mode: Mode): void {
	snapshots.delete(mode);
	views.delete(mode);
}

/**
 * The search to show again when Search opens. A link with words gets it only for the same words and filters, and only when it has
 * the answers of `picks`; Search opened with no words (the sidebar) gets the last one.
 *
 * @example
 * ```ts
 * const kept = recallSearch("anime", "frieren", filtersFromParams(params), []);
 * ```
 */
export function recallSearch(mode: Mode, query: string, filters: SearchFilters, picks: ReadonlyArray<string>): SearchSnapshot | null {
	const snapshot = snapshots.get(mode);
	if (!snapshot || Date.now() - snapshot.savedAt > FRESH_MS) return null;
	if (query === "") return snapshot;
	const same = query === snapshot.query && sameSavedFilters(filters, snapshot.filters) && coversSources(snapshot.onlySources, snapshot.answers, picks);
	return same ? snapshot : null;
}

export function rememberChoices(mode: Mode, next: SearchChoices): void {
	choices.set(mode, next);
}

export function recallChoices(mode: Mode): SearchChoices | null {
	return choices.get(mode) ?? null;
}

/** The view of one results run, or `null` when it belongs to another run. */
export function readView(mode: Mode, startedAt: number): ResultsView | null {
	const view = views.get(mode);
	return view && view.startedAt === startedAt ? view : null;
}

export function patchView(mode: Mode, startedAt: number, patch: Partial<ResultsView>): void {
	const base = readView(mode, startedAt) ?? { pages: null, expandedKey: null, focusKey: null, scrollTop: 0 };
	views.set(mode, { ...base, ...patch, startedAt });
}
