import { favoritesOf, onTab, ownTab, parseTab, sortShelf, type ShelfTab } from "./shelf.ts";
import { catIdOf, catTab, inCategory, isIn } from "./categories.ts";
import { IN_ALCOVE } from "../parts/FavoritesAlcove.tsx";
import { groupShelf } from "./grouping.ts";
import { filterShelf, type ShelfFilter } from "./filter.ts";
import { useMemo } from "react";

import type { LibraryGroup, LibraryShelf } from "@/stores/settingsStore.ts";
import type { Category, LibraryItem } from "@/api/Library/index.ts";
import type { ShelfSort } from "./useShelfOrder.ts";

type ShelfPlace = {
	tab: ShelfTab;
	/** The category that is open. */
	category: Category | null;
	/** Which tab is open, as the bar names it. */
	place: string;
	/** What the user called it. `null`: it is none of theirs. */
	name: string | null;
	/** On *Favorites*, and not on an own shelf that is made of them. */
	favorites: boolean;
};

/** Where on the shelf the address is. An own shelf has its tab in its filter. */
export function placeOf(own: LibraryShelf | null, categories: ReadonlyArray<Category>, raw: string | null): ShelfPlace {
	const tab = parseTab(own ? new URLSearchParams(own.filter).get("tab") : raw);
	const category = categories.find(({ id }) => id === catIdOf(raw)) ?? null;
	const favorites = tab === "favorites" && own === null;
	if (own) return { tab, category, favorites, place: ownTab(own.id), name: own.name };
	return { tab, category, favorites, place: category ? catTab(category.id) : tab, name: category?.name ?? null };
}

type ShelfItemsOptions = Omit<ShelfPlace, "place" | "name"> & {
	/** The whole library of the mode. */
	items: ReadonlyArray<LibraryItem>;
	/** The filter, a moment after it is typed. */
	settled: ShelfFilter;
	/** Something is filtered now. */
	filtered: boolean;
	sort: ShelfSort;
	group: LibraryGroup;
	ordering: boolean;
	selecting: boolean;
};

type UseShelfItems = {
	/** What the filter finds, on every tab. */
	found: ReadonlyArray<LibraryItem>;
	/** What is on the open tab, whatever is filtered. */
	onTabNow: ReadonlyArray<LibraryItem>;
	/** What is on the shelf, in order. */
	shown: ReadonlyArray<LibraryItem>;
	ids: ReadonlySet<number>;
	/** The first favorites stand in the alcove, and not on the shelf. */
	alcove: boolean;
	groups: ReturnType<typeof groupShelf>;
	/** There is an order to change. */
	canOrder: boolean;
};

/**
 * What stands on the shelf: the series of the tab that the filter finds, in order and in groups.
 *
 * @example
 * ```ts
 * const { shown, groups } = useShelfItems({ items, settled, filtered, tab, category, favorites, sort, group, ordering, selecting });
 * ```
 */
export default function useShelfItems(options: ShelfItemsOptions): UseShelfItems {
	// Props
	const { items, settled, filtered, tab, category, favorites, sort, group, ordering, selecting } = options;

	// Constants
	const catId = category?.id ?? null;

	// Memoized Constants
	const onTabNow = useMemo(() => items.filter((item) => onTab(item, tab) && (catId === null || isIn(item, catId))), [items, tab, catId]);
	const found = useMemo(() => filterShelf(items, settled), [items, settled]);
	const shown = useMemo(() => {
		const listed = found.filter((item) => onTab(item, tab) && (catId === null || isIn(item, catId)));
		if (sort === "mine") return catId === null ? favoritesOf(listed) : inCategory(listed, catId);
		return sortShelf(listed, sort, tab);
	}, [found, tab, catId, sort]);
	const alcove = favorites && sort === "mine" && group === "none" && !filtered && !ordering && !selecting;
	const groups = useMemo(() => groupShelf(alcove ? shown.slice(IN_ALCOVE) : shown, group), [shown, group, alcove]);
	const ids = useMemo(() => new Set(shown.map(({ seriesId }) => seriesId)), [shown]);

	// Constants
	// Only the whole row can be ordered.
	const canOrder = (favorites || category !== null) && !filtered && onTabNow.length > 1;

	return { found, onTabNow, shown, ids, alcove, groups, canOrder };
}
