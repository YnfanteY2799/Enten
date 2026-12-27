import { NO_FILTER, filterText, readFilter, writeFilter, type ShelfFilter } from "./filter.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";

import type { LibraryShelf } from "@/stores/settingsStore.ts";

type UseShelfFilter = {
	filter: ShelfFilter;
	change: (next: Partial<ShelfFilter>) => void;
	clear: () => void;
};

/** From a shelf of one's own to the tab it is of, in the same order. */
function leave({ filter, sort, group }: LibraryShelf): Record<string, string | null> {
	return { tab: new URLSearchParams(filter).get("tab"), sort, group };
}

/** The address follows the words once the typing stops for this long. */
const TYPING_MS = 180;
/** By now the address has what was pressed, or never will. */
const AHEAD_MS = 1500;

/** A filter that was pressed and is not in the address yet, with what was sent there since. */
type Ahead = { filter: ShelfFilter; sent: ReadonlyArray<string> };

/**
 * What the shelf is filtered by. It lives in the address: coming back from a series finds the shelf as it was, and Back takes the last change
 * away.
 *
 * `own`: the user's own shelf that is open. Changing its filter leaves the shelf, and goes on from what it shows on the tab it is of.
 *
 * Trap: the words are kept here while they are typed, and a choice from its press. The router changes the address when it has time: a field that
 * waits for it drops letters, and a chip lights up late and misses quick presses.
 *
 * @example
 * ```ts
 * const { filter, change, clear } = useShelfFilter(null);
 * change({ genre: { Drama: true } });
 * ```
 */
export default function useShelfFilter(own: LibraryShelf | null): UseShelfFilter {
	// Hooks
	const [params, patchParams] = useUrlParams();

	// Memoized Constants
	// By its text: the address also changes for a tab or a dialog, and the shelf must not be worked out again for that.
	const text = filterText(readFilter(own === null ? params : new URLSearchParams(own.filter)), null);
	const saved = useMemo(() => readFilter(new URLSearchParams(text)), [text]);

	// Refs
	const timerRef = useRef<number | undefined>(undefined);
	/** The last words this hook put in the address: others came from a link. */
	const wroteRef = useRef<string>(saved.query);

	// State
	const [query, setQuery] = useState<string>(saved.query);
	const [ahead, setAhead] = useState<Ahead | null>(null);
	const [seen, setSeen] = useState<string>(text);
	if (seen !== text) {
		setSeen(text);
		// One of ours: wait for the ones after it. The last of its kind, because presses can go around and end where they began. Anything else came
		// from a link, a tab or Back, and holds.
		const at = ahead?.sent.lastIndexOf(text) ?? -1;
		setAhead(ahead && at >= 0 && at < ahead.sent.length - 1 ? { ...ahead, sent: ahead.sent.slice(at + 1) } : null);
	}

	// Memoized Constants
	const filter = useMemo(() => ({ ...(ahead?.filter ?? saved), query }), [ahead, saved, query]);

	// Effects
	useEffect(() => {
		if (saved.query === wroteRef.current) return;
		wroteRef.current = saved.query;
		setQuery(saved.query);
	}, [saved.query]);

	useEffect(() => (): void => window.clearTimeout(timerRef.current), []);

	useEffect(() => {
		if (!ahead) return;
		const timer = window.setTimeout(() => setAhead(null), AHEAD_MS);
		return (): void => window.clearTimeout(timer);
	}, [ahead]);

	// Functions
	function goAhead(next: ShelfFilter): void {
		setAhead((before) => ({ filter: next, sent: [...(before?.sent ?? []), filterText(next, null)] }));
	}

	function write(next: Partial<ShelfFilter>, push: boolean): void {
		patchParams({ ...(own && leave(own)), ...writeFilter(own === null ? next : { ...filter, ...next }) }, { push });
	}

	function change(next: Partial<ShelfFilter>): void {
		window.clearTimeout(timerRef.current);
		if (next.query === undefined) {
			// Words that still wait for the address go along: two patches in one moment do not add up.
			wroteRef.current = query;
			goAhead({ ...filter, ...next });
			write({ query, ...next }, true);
			return;
		}
		const words = next.query;
		setQuery(words);
		timerRef.current = window.setTimeout(() => {
			// One word is one step back, not one for each letter.
			const first = wroteRef.current === "" || own !== null;
			wroteRef.current = words;
			write({ query: words }, first);
		}, TYPING_MS);
	}

	function clear(): void {
		window.clearTimeout(timerRef.current);
		wroteRef.current = "";
		setQuery("");
		goAhead(NO_FILTER);
		patchParams({ ...(own && leave(own)), ...writeFilter(NO_FILTER) }, { push: true });
	}

	return { filter, change, clear };
}
