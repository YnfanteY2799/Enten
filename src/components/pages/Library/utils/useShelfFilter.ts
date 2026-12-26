import { NO_FILTER, readFilter, writeFilter, type ShelfFilter } from "./filter.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";

type UseShelfFilter = {
	filter: ShelfFilter;
	change: (next: Partial<ShelfFilter>) => void;
	clear: () => void;
};

/** The address follows the words once the typing stops for this long. */
const TYPING_MS = 180;

/**
 * What the shelf is filtered by. It lives in the address, so coming back from a series finds the shelf as it was.
 *
 * Trap: the words are kept here while they are typed. The address answers a moment later, and a field that waits for it drops letters.
 *
 * @example
 * ```ts
 * const { filter, change, clear } = useShelfFilter();
 * change({ tags: ["Drama"] });
 * ```
 */
export default function useShelfFilter(): UseShelfFilter {
	// Hooks
	const [params, patchParams] = useUrlParams();

	// Memoized Constants
	const saved = useMemo(() => readFilter(params), [params]);

	// Refs
	const timerRef = useRef<number | undefined>(undefined);
	/** The last words this hook put in the address: others came from a link. */
	const wroteRef = useRef<string>(saved.query);

	// State
	const [query, setQuery] = useState<string>(saved.query);

	// Effects
	useEffect(() => {
		if (saved.query === wroteRef.current) return;
		wroteRef.current = saved.query;
		setQuery(saved.query);
	}, [saved.query]);

	useEffect(() => (): void => window.clearTimeout(timerRef.current), []);

	// Functions
	function change(next: Partial<ShelfFilter>): void {
		window.clearTimeout(timerRef.current);
		if (next.query === undefined) {
			// Words that still wait for the address go along: two patches in one moment do not add up.
			wroteRef.current = query;
			patchParams(writeFilter({ query, ...next }));
			return;
		}
		const words = next.query;
		setQuery(words);
		timerRef.current = window.setTimeout(() => {
			wroteRef.current = words;
			patchParams(writeFilter({ query: words }));
		}, TYPING_MS);
	}

	function clear(): void {
		window.clearTimeout(timerRef.current);
		wroteRef.current = "";
		setQuery("");
		patchParams(writeFilter(NO_FILTER));
	}

	return { filter: { ...saved, query }, change, clear };
}
