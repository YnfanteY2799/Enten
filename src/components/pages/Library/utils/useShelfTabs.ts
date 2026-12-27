import { countTabs, onTab, ownTab, parseTab, tabsOf, type ShelfTab } from "./shelf.ts";
import { filterShelf, readFilter } from "./filter.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { catTab, isIn } from "./categories.ts";
import { useMemo } from "react";

import type { Category, LibraryItem } from "@/api/Library/index.ts";
import type { LibraryShelf } from "@/stores/settingsStore.ts";
import type { TabEntry } from "../parts/ShelfTabs.tsx";
import type { Mode } from "@/types/common.ts";

type ShelfTabsOptions = {
	mode: Mode;
	/** The whole library, and what the filter leaves of it. */
	items: ReadonlyArray<LibraryItem>;
	found: ReadonlyArray<LibraryItem>;
	/** How many there are of each of the seven, whatever is filtered. */
	everything: Record<ShelfTab, number>;
	tab: ShelfTab;
	/** The user's own shelf that is open. */
	own: LibraryShelf | null;
	shelves: ReadonlyArray<LibraryShelf>;
	categories: ReadonlyArray<Category>;
};

/** What is on one of the user's own shelves. */
function onOwn(items: ReadonlyArray<LibraryItem>, { filter }: LibraryShelf): ReadonlyArray<LibraryItem> {
	const params = new URLSearchParams(filter);
	const tab = parseTab(params.get("tab"));
	return filterShelf(items, readFilter(params)).filter((item) => onTab(item, tab));
}

/**
 * What stands on the bar, in its order: the Library's own shelves, the categories, then the user's own. The counts are the ones of the filter,
 * and an own shelf always counts by its own.
 *
 * @example
 * ```ts
 * const tabs = useShelfTabs({ mode, items, found, everything, tab, own, shelves, categories });
 * ```
 */
export default function useShelfTabs({ mode, items, found, everything, tab, own, shelves, categories }: ShelfTabsOptions): ReadonlyArray<TabEntry> {
	// Hooks
	const t = useT();

	// Memoized Constants
	const counted = own ? items : found;
	const counts = useMemo(() => countTabs(counted), [counted]);
	return useMemo(
		() => [
			...tabsOf(everything, tab).map((value): TabEntry => ({ value, label: t(`library.tab.${value}`, { mode }), count: counts[value], kind: "fixed" })),
			...categories.map(
				({ id, name }): TabEntry => ({ value: catTab(id), label: name, count: counted.filter((item) => isIn(item, id)).length, kind: "category" }),
			),
			...shelves.map((shelf): TabEntry => ({ value: ownTab(shelf.id), label: shelf.name, count: onOwn(items, shelf).length, kind: "own" })),
		],
		[everything, tab, t, mode, counts, categories, counted, shelves, items],
	);
}
