import { LIBRARY_GROUPS, LIBRARY_SORTS } from "./choices.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";

import type { Category } from "@/api/Library/index.ts";
import type { LibraryGroup, LibraryPrefs, LibraryShelf, LibrarySort } from "@/stores/settingsStore.ts";
import type { Mode } from "@/types/common.ts";

/** `mine`: the order the user gave the favorites or a category. */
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
	/** The category that is open, which has an order of its own too. */
	category: Category | null;
	onSort: (category: Category, sort: ShelfSort) => void;
	onPrefs: (next: Partial<LibraryPrefs>) => void;
};

/**
 * *Order* and *Shelves*. The setting is what the Library opens with, or the user's own shelf or category has its own; the address says what is on now
 * (`?sort= &group=`, and `?fav=sort` for favorites that are not in the user's order), so Back undoes it.
 *
 * Trap: the address says nothing before the first change. The step before it is written down first, else Back would find the new setting.
 *
 * @example
 * ```ts
 * const { sort, group, change } = useShelfOrder({ mode, prefs, own: null, favorites: false, category: null, onSort, onPrefs });
 * change({ sort: "nearest" });
 * ```
 */
export default function useShelfOrder({ mode, prefs, own, favorites, category, onSort, onPrefs }: ShelfOrderOptions): UseShelfOrder {
	// Hooks
	const [params, patchParams] = useUrlParams();

	// Constants
	const saved = own ?? { sort: prefs.sort, group: prefs.group[mode] };
	const asked = params.get("sort");
	const listed = LIBRARY_SORTS.find((one) => one === asked) ?? saved.sort;
	// A category says *mine* in the address too: it is one of its orders, and the one it starts with.
	const kept = category && (asked === "mine" ? "mine" : (LIBRARY_SORTS.find((one) => one === (asked ?? category.sort)) ?? "mine"));
	const group = LIBRARY_GROUPS.find((one) => one === params.get("group")) ?? saved.group;
	const mine = favorites && params.get("fav") !== "sort";

	// Functions
	/** Straight into the history: two changes of the router's address in one moment cancel each other. */
	function pin(): void {
		if (params.has("sort") && params.has("group")) return;
		const before = new URLSearchParams(params);
		before.set("sort", kept ?? listed);
		before.set("group", group);
		const [path = ""] = window.location.hash.split("?");
		window.history.replaceState(window.history.state, "", `${path}?${before.toString()}`);
	}

	function change(next: Partial<Order>): void {
		if (category && kept) {
			pin();
			patchParams({ sort: next.sort ?? kept, group: next.group ?? group }, { push: true });
			if (next.sort !== undefined) onSort(category, next.sort);
			if (next.group !== undefined) onPrefs({ group: { ...prefs.group, [mode]: next.group } });
			return;
		}
		const sort = next.sort === undefined || next.sort === "mine" ? listed : next.sort;
		const now = { sort, group: next.group ?? group };
		pin();
		patchParams({ ...now, ...(next.sort !== undefined && favorites && { fav: next.sort === "mine" ? null : "sort" }) }, { push: true });
		if (own) onPrefs({ shelves: prefs.shelves.map((shelf) => (shelf.id === own.id ? { ...shelf, ...now } : shelf)) });
		else onPrefs({ sort: now.sort, group: { ...prefs.group, [mode]: now.group } });
	}

	return { sort: kept ?? (mine ? "mine" : listed), group, change };
}
