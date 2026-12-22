import { clearRecentSearches, DEMO_HITS, pushRecentSearch, readRecentSearches, removeRecentSearch, type SearchPhase } from "./index.ts";
import { searchCancel, searchQuery, type SearchFilters, type SearchHit, type SearchResultsEvent, type SourceAnswer } from "@/api/Search/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { forgetSearch, rememberSearch, type SearchSnapshot } from "./searchMemory.ts";
import { useEffect, useRef, useState } from "react";

import type { Mode } from "@/types/common.ts";

const DEMO_HANDLE = "demo";

export type SearchRun = {
	phase: SearchPhase;
	error: string | null;
	items: Array<SearchHit>;
	/** Past queries of this mode, newest first. */
	recent: Array<string>;
	/** How each asked source is doing in the current search. Empty before the first search. */
	answers: Array<SourceAnswer>;
	/** `performance.now()` when the current search started. `null` before the first one. */
	startedAt: number | null;
	setError: (message: string) => void;
	run: (query: string, filters: SearchFilters) => Promise<void>;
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
 * Trap: results arrive on `enten:search-results` keyed by handle, so events from an older search are ignored.
 *
 * @example
 * ```ts
 * const search = useSearchRun(mode, recallSearch(mode, query, filters));
 * void search.run("frieren", filters);
 * ```
 */
export default function useSearchRun(mode: Mode, kept: SearchSnapshot | null = null): SearchRun {
	// Refs
	const handleRef = useRef<string | null>(null);
	/** What the current run asked, kept with its rows once it is done. */
	const askedRef = useRef<{ query: string; filters: SearchFilters; startedAt: number } | null>(null);

	// State
	const [phase, setPhase] = useState<SearchPhase>(kept ? "done" : "idle");
	const [error, setError] = useState<string | null>(null);
	const [items, setItems] = useState<Array<SearchHit>>(kept?.items ?? []);
	const [recent, setRecent] = useState<Array<string>>([]);
	const [answers, setAnswers] = useState<Array<SourceAnswer>>(kept?.answers ?? []);
	const [startedAt, setStartedAt] = useState<number | null>(kept?.startedAt ?? null);

	// Hooks
	const t = useT();

	// Memoized Functions
	useTauriEvent<SearchResultsEvent>("enten:search-results", (payload) => {
		if (payload.handle !== handleRef.current) return;
		setItems(payload.items);
		setAnswers(payload.sources ?? []);
		// The opening event only names who is asked: the page stays on "Asking sources" until a row arrives.
		setPhase(payload.status === "partial" && payload.items.length === 0 ? "searching" : payload.status);
		if (payload.status === "done") {
			setError(null);
			if (askedRef.current) rememberSearch(mode, { ...askedRef.current, items: payload.items, answers: payload.sources ?? [] });
		}
		if (payload.status === "error") setError(payload.errors?.[0]?.message ?? t("search.status.error"));
	});

	// Functions
	async function cancelPrevious(): Promise<void> {
		const previous = handleRef.current;
		if (!previous || !isTauriRuntime()) return;
		try {
			await searchCancel(previous);
		} catch {
			/* stale cancel is fine */
		}
	}

	function showDemo(): void {
		handleRef.current = DEMO_HANDLE;
		window.setTimeout(() => {
			if (handleRef.current !== DEMO_HANDLE) return;
			setItems(DEMO_HITS);
			setPhase("done");
		}, 280);
	}

	async function run(query: string, filters: SearchFilters): Promise<void> {
		setRecent(pushRecentSearch(mode, query));
		await cancelPrevious();
		forgetSearch(mode);

		const now = performance.now();
		askedRef.current = { query, filters, startedAt: now };
		setPhase("searching");
		setItems([]);
		setAnswers([]);
		setError(null);
		setStartedAt(now);

		if (!isTauriRuntime()) {
			showDemo();
			return;
		}

		try {
			const { handle } = await searchQuery(mode, query, filters);
			handleRef.current = handle;
		} catch (cause) {
			handleRef.current = null;
			setPhase("error");
			setError(ipcMessage(cause, t("search.status.error")));
		}
	}

	function reset(): void {
		void cancelPrevious();
		forgetSearch(mode);
		askedRef.current = null;
		handleRef.current = null;
		setPhase("idle");
		setItems([]);
		setAnswers([]);
		setError(null);
		setStartedAt(null);
	}

	// Effects
	useEffect(() => {
		setRecent(readRecentSearches(mode));
	}, [mode]);

	useEffect(() => {
		return (): void => {
			const handle = handleRef.current;
			if (handle && handle !== DEMO_HANDLE) void searchCancel(handle).catch(() => undefined);
		};
	}, []);

	return {
		phase,
		error,
		items,
		recent,
		answers,
		startedAt,
		run,
		reset,
		setError,
		forgetRecent: (query): void => setRecent(removeRecentSearch(mode, query)),
		clearRecent: (): void => setRecent(clearRecentSearches(mode)),
	};
}
