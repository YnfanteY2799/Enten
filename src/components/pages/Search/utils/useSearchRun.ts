import { clearRecentSearches, coversSources, DEMO_HITS, pushRecentSearch, readRecentSearches, removeRecentSearch, type SearchPhase } from "./index.ts";
import { searchCancel, searchQuery, type SearchFilters, type SearchHit, type SearchResultsEvent, type SourceAnswer } from "@/api/Search/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { currentSlice } from "@/stores/settingsStore.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { forgetSearch, rememberSearch, type SearchSnapshot } from "./searchMemory.ts";
import { useEffect, useRef, useState } from "react";

import type { Mode } from "@/types/common.ts";

const DEMO_HANDLE = "demo";

/** Tells the backend to stop. One that already ended is fine. */
function stopSearch(handle: string | null): void {
	if (handle === null || handle === DEMO_HANDLE || !isTauriRuntime()) return;
	void searchCancel(handle).catch(() => undefined);
}

export type SearchRun = {
	phase: SearchPhase;
	error: string | null;
	items: Array<SearchHit>;
	/** Past queries of this mode, newest first. */
	recent: Array<string>;
	/** How each asked source is doing in the current search. Empty before the first search. */
	answers: Array<SourceAnswer>;
	/** What they were asked besides the typed words. */
	also: Array<string>;
	/** The words of the newest run. */
	words: string;
	/** `performance.now()` when the current search started. `null` before the first one. */
	startedAt: number | null;
	setError: (message: string) => void;
	/** Asks `onlySources` (ids), or every source when it is empty. */
	run: (query: string, filters: SearchFilters, onlySources: ReadonlyArray<string>) => Promise<void>;
	/** Whether the current search already has, or is getting, the answers of these sources, so there is nothing to ask. */
	covers: (picks: ReadonlyArray<string>) => boolean;
	/** Stops the current search and goes back to before the first one. */
	reset: () => void;
	forgetRecent: (query: string) => void;
	clearRecent: () => void;
};

/**
 * One search at a time: start it, stream its rows, and cancel it when a new one starts or the page closes.
 *
 * A finished search is kept for the session (`searchMemory.ts`). Given one as `kept`, the hook starts on it, done, without asking again.
 *
 * Trap: results arrive on `enten:search-results` keyed by handle, so events from an older search are ignored. A search can end before
 * `search_query` returns its handle, so events are held until it does. One that was replaced or cleared meanwhile is stopped, not shown.
 *
 * @example
 * ```ts
 * const search = useSearchRun(mode, recallSearch(mode, query, filters, picks));
 * void search.run("frieren", filters, picks);
 * ```
 */
export default function useSearchRun(mode: Mode, kept: SearchSnapshot | null = null): SearchRun {
	// Refs
	const handleRef = useRef<string | null>(null);
	/** Goes up with every start and every clear: a handle that comes back to another number is for nobody. */
	const turnRef = useRef<number>(0);
	/** The newest event of each handle while a search is starting. `null` while none is. */
	const heldRef = useRef<Map<string, SearchResultsEvent> | null>(null);
	/** What the current run asked, kept with its rows once it is done. */
	const askedRef = useRef<{ query: string; filters: SearchFilters; onlySources: ReadonlyArray<string>; startedAt: number } | null>(null);

	// State
	const [phase, setPhase] = useState<SearchPhase>(kept ? "done" : "idle");
	const [error, setError] = useState<string | null>(null);
	const [items, setItems] = useState<Array<SearchHit>>(kept?.items ?? []);
	const [recent, setRecent] = useState<Array<string>>([]);
	const [answers, setAnswers] = useState<Array<SourceAnswer>>(kept?.answers ?? []);
	const [also, setAlso] = useState<Array<string>>(kept?.also ?? []);
	const [words, setWords] = useState<string>(kept?.query ?? "");
	const [startedAt, setStartedAt] = useState<number | null>(kept?.startedAt ?? null);
	const [asked, setAsked] = useState<ReadonlyArray<string>>(kept?.onlySources ?? []);

	// Hooks
	const t = useT();

	// Memoized Functions
	const listeningRef = useTauriEvent<SearchResultsEvent>("enten:search-results", (payload) => {
		if (heldRef.current !== null) heldRef.current.set(payload.handle, payload);
		else if (payload.handle === handleRef.current) show(payload);
	});

	// Functions
	function show(payload: SearchResultsEvent): void {
		setItems(payload.items);
		setAnswers(payload.sources ?? []);
		setAlso(payload.also ?? []);
		// The opening event only names who is asked: the page stays on "Asking sources" until a row arrives.
		setPhase(payload.status === "partial" && payload.items.length === 0 ? "searching" : payload.status);
		if (payload.status === "done") {
			setError(null);
			if (askedRef.current) rememberSearch(mode, { ...askedRef.current, items: payload.items, answers: payload.sources ?? [], also: payload.also ?? [] });
		}
		if (payload.status === "error") setError(payload.errors?.[0]?.message ?? t("search.status.error"));
	}

	/** Lets go of the current search, also one that is still starting. Returns the new turn. */
	function letGo(): number {
		stopSearch(handleRef.current);
		handleRef.current = null;
		heldRef.current = null;
		turnRef.current += 1;
		return turnRef.current;
	}

	function showDemo(): void {
		handleRef.current = DEMO_HANDLE;
		window.setTimeout(() => {
			if (handleRef.current !== DEMO_HANDLE) return;
			setItems(DEMO_HITS);
			setPhase("done");
		}, 280);
	}

	async function run(query: string, filters: SearchFilters, onlySources: ReadonlyArray<string>): Promise<void> {
		// Switched off (`search.recent`), nothing new is kept; the ones from before stay until they are cleared.
		if (currentSlice("search").recent) setRecent(pushRecentSearch(mode, query));
		const turn = letGo();
		forgetSearch(mode);

		const now = performance.now();
		askedRef.current = { query, filters, onlySources, startedAt: now };
		setAsked(onlySources);
		setWords(query.trim());
		setPhase("searching");
		setItems([]);
		setAnswers([]);
		setAlso([]);
		setError(null);
		setStartedAt(now);

		if (!isTauriRuntime()) {
			showDemo();
			return;
		}

		const held = new Map<string, SearchResultsEvent>();
		heldRef.current = held;
		try {
			await listeningRef.current;
			if (turnRef.current !== turn) return;
			const { handle } = await searchQuery(mode, query, onlySources.length > 0 ? { ...filters, onlySources } : filters);
			if (turnRef.current !== turn) {
				stopSearch(handle);
				return;
			}
			handleRef.current = handle;
			heldRef.current = null;
			const early = held.get(handle);
			if (early) show(early);
		} catch (cause) {
			if (turnRef.current !== turn) return;
			heldRef.current = null;
			setPhase("error");
			setError(ipcMessage(cause, t("search.status.error")));
		}
	}

	function covers(picks: ReadonlyArray<string>): boolean {
		// Still running, only the same sources will do: answers of a search that is let go are lost.
		return coversSources(asked, phase === "done" ? answers : [], picks);
	}

	function reset(): void {
		letGo();
		forgetSearch(mode);
		askedRef.current = null;
		setPhase("idle");
		setItems([]);
		setAnswers([]);
		setAlso([]);
		setError(null);
		setStartedAt(null);
	}

	// Effects
	useEffect(() => {
		setRecent(readRecentSearches(mode));
	}, [mode]);

	useEffect(() => {
		return (): void => {
			stopSearch(handleRef.current);
			turnRef.current += 1;
		};
	}, []);

	return {
		phase,
		error,
		items,
		recent,
		answers,
		also,
		words,
		startedAt,
		run,
		covers,
		reset,
		setError,
		forgetRecent: (query): void => setRecent(removeRecentSearch(mode, query)),
		clearRecent: (): void => setRecent(clearRecentSearches(mode)),
	};
}
