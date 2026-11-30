import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

type CommandPaletteSession = {
	setPresent: Dispatch<SetStateAction<boolean>>;
	setActive: Dispatch<SetStateAction<number>>;
	setQuery: Dispatch<SetStateAction<string>>;
	clipList: boolean;
	present: boolean;
	active: number;
	query: string;
};

/**
 * Per-open palette state: query / highlight reset when opening, `present` keeps the panel mounted until exit finishes,
 * and `clipList` briefly clips the list while rows re-layout after a query change.
 * Derived state is synced during render (no effect) so the reset lands in the same commit as `open`.
 */
export function useCommandPaletteSession(open: boolean, layoutRows: boolean): CommandPaletteSession {
	const [query, setQuery] = useState<string>("");
	const [active, setActive] = useState<number>(0);
	const [wasOpen, setWasOpen] = useState<boolean>(false);
	const [present, setPresent] = useState<boolean>(false);
	const [prevQuery, setPrevQuery] = useState<string>("");
	const [clipList, setClipList] = useState<boolean>(false);

	useEffect(() => {
		if (!clipList) return;
		const timeout = window.setTimeout(() => setClipList(false), 720);
		return () => window.clearTimeout(timeout);
	}, [clipList]);

	if (wasOpen !== open) {
		setWasOpen(open);
		if (open) {
			setQuery("");
			setActive(0);
		}
	}
	if (prevQuery !== query) {
		setPrevQuery(query);
		if (open && layoutRows && !clipList) setClipList(true);
	}
	if ((!open || !layoutRows) && clipList) setClipList(false);
	if (open && !present) setPresent(true);

	return { query, setQuery, active, setActive, present, setPresent, clipList };
}
