import { LIBRARY_GROUPS, LIBRARY_SORTS } from "./choices.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";

import type { LibraryGroup, LibraryPrefs, LibraryShelf, LibrarySort } from "@/stores/settingsStore.ts";
import type { Mode } from "@/types/common.ts";

/** `mine`: the order the user gave the favorites. */
export type ShelfSort = LibrarySort | "mine";
type Order = { sort: ShelfSort; group: LibraryGroup };
type UseShelfOrder = Order & { change: (next: Partial<Order>) => void };

type ShelfOrderOptions = {
	mode: Mode;
	prefs: LibraryPrefs;
	/** The user's own shelf that is open. */
	own: LibraryShelf | null;
	/** On *Favorites*, which have an order of their own. */
	favorites: boolean;
	onPrefs: (next: Partial<LibraryPrefs>) => void;
};

/**
 * *Order* and *Shelves*. The setting is what the Library opens with, or the user's own shelf has its own; the address says what is on now
 * (`?sort= &group=`, and `?fav=sort` for favorites that are not in the user's order), so Back undoes it.
 *
 * Trap: the address says nothing before the first change. The step before it is written down first, else Back would find the new setting.
 *
 * @example
 * ```ts
 * const { sort, group, change } = useShelfOrder({ mode, prefs, own: null, favorites: false, onPrefs });
 * change({ sort: "nearest" });
 * ```
 */
export default function useShelfOrder({ mode, prefs, own, favorites, onPrefs }: ShelfOrderOptions): UseShelfOrder {
	// Hooks
	const [params, patchParams] = useUrlParams();

	// Constants
	const saved = own ?? { sort: prefs.sort, group: prefs.group[mode] };
	const listed = LIBRARY_SORTS.find((one) => one === params.get("sort")) ?? saved.sort;
	const group = LIBRARY_GROUPS.find((one) => one === params.get("group")) ?? saved.group;
	const mine = favorites && params.get("fav") !== "sort";

	// Functions
	/** Straight into the history: two changes of the router's address in one moment cancel each other. */
	function pin(): void {
		if (params.has("sort") && params.has("group")) return;
		const before = new URLSearchParams(params);
		before.set("sort", listed);
		before.set("group", group);
		const [path = ""] = window.location.hash.split("?");
		window.history.replaceState(window.history.state, "", `${path}?${before.toString()}`);
	}

	function change(next: Partial<Order>): void {
		const sort = next.sort === undefined || next.sort === "mine" ? listed : next.sort;
		const now = { sort, group: next.group ?? group };
		pin();
		patchParams({ ...now, ...(next.sort !== undefined && favorites && { fav: next.sort === "mine" ? null : "sort" }) }, { push: true });
		if (own) onPrefs({ shelves: prefs.shelves.map((shelf) => (shelf.id === own.id ? { ...shelf, ...now } : shelf)) });
		else onPrefs({ sort: now.sort, group: { ...prefs.group, [mode]: now.group } });
	}

	return { sort: mine ? "mine" : listed, group, change };
}
