import { DEMO_HITS, pushRecentSearch, readRecentSearches, type SearchPhase } from "./index.ts";
import { searchCancel, searchQuery, type SearchFilters, type SearchHit, type SearchResultsEvent } from "@/api/Search/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useRef, useState } from "react";

import type { Mode } from "@/types/common.ts";

const DEMO_HANDLE = "demo";

export type SearchRun = {
	phase: SearchPhase;
	error: string | null;
	items: Array<SearchHit>;
	/** Past queries of this mode, newest first. */
	recent: Array<string>;
	setError: (message: string) => void;
	run: (query: string, filters: SearchFilters) => Promise<void>;
};

/**
 * One search at a time: start it, stream its rows, and cancel it when a new one starts or the page closes.
 *
 * Trap: results arrive on `enten:search-results` keyed by handle, so events from an older search are ignored.
 *
 * @example
 * ```ts
 * const search = useSearchRun(mode);
 * void search.run("frieren", filters);
 * ```
 */
export default function useSearchRun(mode: Mode): SearchRun {
	// Refs
	const handleRef = useRef<string | null>(null);

	// State
	const [phase, setPhase] = useState<SearchPhase>("idle");
	const [error, setError] = useState<string | null>(null);
	const [items, setItems] = useState<Array<SearchHit>>([]);
	const [recent, setRecent] = useState<Array<string>>([]);

	// Hooks
	const t = useT();

	// Memoized Functions
	useTauriEvent<SearchResultsEvent>("enten:search-results", (payload) => {
		if (payload.handle !== handleRef.current) return;
		setItems(payload.items);
		setPhase(payload.status);
		if (payload.status === "done") setError(null);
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

		setPhase("searching");
		setItems([]);
		setError(null);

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

	return { phase, error, items, recent, run, setError };
}
