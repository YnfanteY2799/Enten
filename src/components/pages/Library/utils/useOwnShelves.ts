import { currentSlice, saveSlice, type LibraryPrefs, type LibraryShelf } from "@/stores/settingsStore.ts";
import { filterText, NO_FILTER, writeFilter, type ShelfFilter } from "./filter.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { ownIdOf, ownTab, type ShelfTab } from "./shelf.ts";
import { catIdOf } from "./categories.ts";
import { MOST_SHELVES } from "./choices.ts";

import type { Mode } from "@/types/common.ts";

type UseOwnShelves = {
	/** Of this mode, in the user's order. */
	shelves: ReadonlyArray<LibraryShelf>;
	/** The one that is open. */
	own: LibraryShelf | null;
	/** There is no room for one more. */
	full: boolean;
	/** Opens a shelf: one of the seven (`all`), a category (`cat-3`), or one of the user's (`own-3f2a`). */
	open: (tab: string) => void;
	keep: (name: string, what: { filter: ShelfFilter; tab: ShelfTab } & Pick<LibraryShelf, "sort" | "group">) => void;
	rename: (shelf: LibraryShelf, name: string) => void;
	/** One place to the left (-1) or to the right (1). */
	move: (shelf: LibraryShelf, step: 1 | -1) => void;
	/** At once, with an Undo that puts it back in its place. */
	remove: (shelf: LibraryShelf) => void;
};

const NO_ORDER = { sort: null, group: null, fav: null };

/**
 * The user's own shelves (D-80): filters with a name, in `library.shelves`. They fill themselves.
 *
 * Trap: `library.shelves` has the ones of both modes in one list, so a place among those of this mode is not the place in it.
 *
 * @example
 * ```ts
 * const { own, keep, open } = useOwnShelves(mode, prefs);
 * keep("Short and unopened", { filter, tab: "all", sort: "recent", group: "none" });
 * ```
 */
export default function useOwnShelves(mode: Mode, prefs: LibraryPrefs): UseOwnShelves {
	// Hooks
	const t = useT();
	const [params, patchParams] = useUrlParams();

	// Constants
	const raw = params.get("tab");
	const shelves = prefs.shelves.filter((shelf) => shelf.mode === mode);
	const own = shelves.find(({ id }) => id === ownIdOf(raw)) ?? null;

	// Functions
	function write(change: (all: ReadonlyArray<LibraryShelf>) => ReadonlyArray<LibraryShelf>): void {
		saveSlice("library", { shelves: change(currentSlice("library").shelves) });
	}

	function open(tab: string): void {
		// A shelf of one's own has its filter and its order with it, and takes them along when it closes.
		const fresh = own !== null || ownIdOf(tab) !== null;
		// A category only has its order. The filter narrows it, as it does the others.
		const ordered = fresh || catIdOf(raw) !== null || catIdOf(tab) !== null;
		patchParams({ tab: tab === "all" ? null : tab, ...(fresh && writeFilter(NO_FILTER)), ...(ordered && NO_ORDER) }, { push: true });
	}

	function keep(name: string, { filter, tab, sort, group }: Parameters<UseOwnShelves["keep"]>[1]): void {
		const id = crypto.randomUUID().slice(0, 8);
		write((all) => [...all, { id, mode, name, sort, group, filter: filterText(filter, tab === "all" ? null : tab) }]);
		patchParams({ tab: ownTab(id), ...writeFilter(NO_FILTER), ...NO_ORDER }, { push: true });
	}

	function move(shelf: LibraryShelf, step: 1 | -1): void {
		write((all) => {
			const other = all.filter((one) => one.mode === mode)[shelves.findIndex(({ id }) => id === shelf.id) + step];
			return other ? all.map((one) => (one.id === shelf.id ? other : one.id === other.id ? shelf : one)) : all;
		});
	}

	function remove(shelf: LibraryShelf): void {
		const place = currentSlice("library").shelves.findIndex(({ id }) => id === shelf.id);
		write((all) => all.filter(({ id }) => id !== shelf.id));
		patchParams({ tab: null, ...NO_ORDER });
		showToast({
			key: `shelf-${shelf.id}`,
			text: t("undo.removed", { name: shelf.name }),
			undo: () => write((all) => [...all.slice(0, place), shelf, ...all.slice(place)]),
		});
	}

	return {
		own,
		open,
		keep,
		move,
		remove,
		shelves,
		full: shelves.length >= MOST_SHELVES,
		rename: (shelf, name) => write((all) => all.map((one) => (one.id === shelf.id ? { ...one, name } : one))),
	};
}
