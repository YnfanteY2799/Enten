import { filtersFromParams, parseSort, parseSourceFilter, writeFiltersToParams, type SearchSort } from "./index.ts";
import { recallChoices, recallSearch, rememberChoices, type SearchSnapshot } from "./searchMemory.ts";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { readIds, writeIds } from "@/utils/functions/flags.ts";
import { mergeLeftOut, splitLeftOut } from "./leftOut.ts";
import useSearchGet, { type SearchGet } from "./useSearchGet.ts";
import useSearchRun, { type SearchRun } from "./useSearchRun.ts";
import usePasted, { type PastedRun } from "./usePasted.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";

import type { SavedSearch, SearchFilters } from "@/api/Search/index.ts";
import type { Source } from "@/api/Sources/index.ts";
import type { Mode } from "@/types/common.ts";

type SearchFormProps = { mode: Mode; sources: ReadonlyArray<Source>; onModeChange: (mode: Mode) => void };

type SearchForm = {
	/** The words in the box. */
	query: string;
	sort: SearchSort;
	filters: SearchFilters;
	/** The picked sources that Search can ask. Empty = all. */
	shownSources: Array<string>;
	/** There is a search, running or done. */
	searching: boolean;
	/** The words of that search. */
	searchedQuery: string;
	search: SearchRun;
	get: SearchGet;
	paste: PastedRun;
	/** The search of the last visit, when this one came back to it. */
	kept: SearchSnapshot | null;
	setQuery: (query: string) => void;
	submit: (byUser?: boolean) => void;
	/** Asks for the same words again. */
	retry: () => void;
	clear: () => void;
	changeFilters: (next: SearchFilters) => void;
	changeSort: (next: SearchSort) => void;
	changeSources: (next: Array<string>) => void;
	resetFilters: () => void;
	pickRecent: (value: string) => void;
	runSaved: (entry: SavedSearch) => void;
	searchPasted: () => void;
	lookInOtherMode: () => void;
};

const EMPTY_FILTERS: SearchFilters = {};

/** The picked sources Search can ask in this mode, by id. Empty = all. */
function askable(ids: ReadonlyArray<string>, sources: ReadonlyArray<Source>): Array<string> {
	return ids.filter((id) => sources.some((source) => source.id === id && source.enabled));
}

/**
 * What Search asks: the words, the filters, the order and the sources, kept in step with the address, and the search they start.
 *
 * @example
 * ```ts
 * const { query, setQuery, submit, search } = useSearchForm({ mode, sources, onModeChange });
 * ```
 */
export default function useSearchForm({ mode, sources, onModeChange }: SearchFormProps): SearchForm {
	// Hooks — searchParams before state so URL can seed the first paint.
	const [searchParams, patchParams] = useUrlParams();
	// Read once, on arrival: the search kept from the last visit, and whether the URL came without words (then it brings its own).
	const [arrival] = useState(() => {
		const fromUrl = searchParams.get("q")?.trim() ?? "";
		const picks = searchParams.has("src") ? parseSourceFilter(searchParams.get("src")) : readIds(`enten.search.sources.${mode}`);
		const kept = recallSearch(mode, fromUrl, filtersFromParams(searchParams), picks);
		return { kept, picks, bare: kept !== null && fromUrl === "", choices: recallChoices(mode) };
	});
	const { kept } = arrival;
	const search = useSearchRun(mode, kept);
	const get = useSearchGet(mode);

	// State
	const [query, setQuery] = useState<string>(() => kept?.query ?? searchParams.get("q")?.trim() ?? "");
	const [sort, setSort] = useState<SearchSort>(() => (arrival.bare && arrival.choices ? arrival.choices.sort : parseSort(searchParams.get("sort"))));
	const [filters, setFilters] = useState<SearchFilters>(() => (arrival.bare && kept ? kept.filters : filtersFromParams(searchParams)));
	const [sourceFilter, setSourceFilter] = useState<Array<string>>(() => (arrival.bare && arrival.choices ? arrival.choices.sources : arrival.picks));

	// Dependant Hooks
	const paste = usePasted(mode, query, clear);

	// Constants
	const { phase } = search;
	const hasSources = sources.length > 0;
	const searching = phase !== "idle";
	// A kept search that is shown again has its words before the address does: without them its series came in late, above the rows.
	const searchedQuery = searching ? searchParams.get("q")?.trim() || (kept?.query ?? "") : "";

	// Memoized Constants
	// Ids of the other mode (a link), or of a source that is off or gone: Search cannot ask them, so they pick nothing.
	const shownSources = useMemo(() => askable(sourceFilter, sources), [sourceFilter, sources]);

	// Memoized Functions
	const restoreUrl = useEffectEvent((): void => {
		if (arrival.bare && kept) syncUrl(kept.query, filters, sort, sourceFilter);
	});

	const autoRunFromUrl = useEffectEvent((): void => {
		if (phase !== "idle") return;
		const fromUrl = searchParams.get("q")?.trim() ?? "";
		if (fromUrl && query === fromUrl) submit(false);
	});

	// Effects
	// Search opened without words shows the kept search, so the URL says what is on screen (and Back / reload keep it).
	useEffect(() => {
		restoreUrl();
	}, []);

	useEffect(() => {
		rememberChoices(mode, { sort, sources: sourceFilter });
	}, [mode, sort, sourceFilter]);

	// A link with `?q=` searches on arrival, once the sources have loaded. No event marks that moment.
	// react-doctor-disable-next-line react-doctor/no-event-handler
	useEffect(() => {
		if (!hasSources) return;
		autoRunFromUrl();
	}, [hasSources]);

	// Functions
	function syncUrl(q: string, nextFilters: SearchFilters, nextSort: SearchSort, nextSources: ReadonlyArray<string>): void {
		patchParams((params) => {
			if (q) params.set("q", q);
			else params.delete("q");
			writeFiltersToParams(params, nextFilters, nextSort, nextSources);
		});
	}

	function runSearch(text: string, nextFilters: SearchFilters, nextSort: SearchSort = sort, nextSources: ReadonlyArray<string> = sourceFilter): void {
		const q = text.trim();
		if (!q || !hasSources) return;
		syncUrl(q, nextFilters, nextSort, nextSources);
		get.reset();
		void search.run(q, nextFilters, askable(nextSources, sources));
	}

	/** Enter, or the button of the box. `-720p` among the words becomes a chip, and a link is not searched. */
	function submit(byUser = true): void {
		if (paste.pasted !== null) {
			// A link that came with the address waits for a press, as every other.
			if (byUser) paste.act();
			return;
		}
		const { words, leftOut } = splitLeftOut(query);
		const next: SearchFilters = {
			...filters,
			exclude: leftOut.length > 0 ? mergeLeftOut(filters.exclude, leftOut) : filters.exclude,
			// Asking only the typed words was meant for those words.
			exact: byUser && words.trim() !== searchedQuery ? null : filters.exact,
		};
		setQuery(words);
		setFilters(next);
		if (words.trim()) runSearch(words, next);
		else syncUrl("", next, sort, sourceFilter);
	}

	/** What the page searches now: not a link somebody just pasted. */
	function currentWords(): string {
		return paste.pasted === null ? query : searchedQuery;
	}

	function changeFilters(next: SearchFilters): void {
		setFilters(next);
		syncUrl(currentWords().trim(), next, sort, sourceFilter);
		if (searching) runSearch(currentWords(), next);
	}

	/** Searches the sources for the series of a link, in the mode it is of. */
	function searchPasted(): void {
		if (paste.pasted?.kind !== "series" || paste.pasted.name === null) return;
		const { name, mode: there } = paste.pasted;
		if (there === mode) {
			pickRecent(name);
			return;
		}
		patchParams((params) => {
			params.set("q", name);
			params.delete("src");
		});
		onModeChange(there);
	}

	function changeSort(next: SearchSort): void {
		setSort(next);
		syncUrl(currentWords().trim(), filters, next, sourceFilter);
	}

	function changeSources(next: Array<string>): void {
		const words = currentWords().trim() || searchedQuery;
		setSourceFilter(next);
		writeIds(`enten.search.sources.${mode}`, next);
		syncUrl(words, filters, sort, next);
		if (searching && !search.covers(next)) runSearch(words, filters, sort, next);
	}

	function resetFilters(): void {
		setFilters(EMPTY_FILTERS);
		setSort("seeders");
		setSourceFilter([]);
		writeIds(`enten.search.sources.${mode}`, []);
		if (searching) runSearch(currentWords(), EMPTY_FILTERS, "seeders", []);
		else syncUrl(currentWords().trim(), EMPTY_FILTERS, "seeders", []);
	}

	function clear(): void {
		setQuery("");
		syncUrl("", filters, sort, sourceFilter);
		get.reset();
		search.reset();
	}

	function pickRecent(value: string): void {
		setQuery(value);
		runSearch(value, filters);
	}

	function runSaved(entry: SavedSearch): void {
		const { sort: savedSort, sources: savedSources, ...savedFilters } = entry.filters;
		const nextSort = parseSort(savedSort ?? null);
		const nextSources = savedSources ?? [];
		setQuery(entry.query);
		setFilters(savedFilters);
		setSort(nextSort);
		setSourceFilter(nextSources);
		runSearch(entry.query, savedFilters, nextSort, nextSources);
	}

	function lookInOtherMode(): void {
		// Source ids belong to one mode; the query and the filters carry over.
		patchParams((params) => params.delete("src"));
		onModeChange(mode === "anime" ? "manga" : "anime");
	}

	return {
		query,
		sort,
		filters,
		shownSources,
		searching,
		searchedQuery,
		search,
		get,
		paste,
		kept,
		setQuery,
		submit,
		retry: () => runSearch(searchedQuery, filters),
		clear,
		changeFilters,
		changeSort,
		changeSources,
		resetFilters,
		pickRecent,
		runSaved,
		searchPasted,
		lookInOtherMode,
	};
}
