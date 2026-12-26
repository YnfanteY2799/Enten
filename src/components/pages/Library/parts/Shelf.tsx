import { countTabs, favoritesOf, onTab, pickUp, sortShelf, tabsOf, type ShelfTab } from "../utils/shelf.ts";
import { filterShelf, isFiltered } from "../utils/filter.ts";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import useShelfFilter from "../utils/useShelfFilter.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FavoritesShelf from "./FavoritesShelf.tsx";
import FavoritesOrder from "./FavoritesOrder.tsx";
import LibraryHero from "./LibraryHero.tsx";
import FilterLine from "./FilterLine.tsx";
import CardEditor from "./CardEditor.tsx";
import ShelfTools from "./ShelfTools.tsx";
import ShelfEmpty from "./ShelfEmpty.tsx";
import ShelfTabs from "./ShelfTabs.tsx";
import ShelfGrid from "./ShelfGrid.tsx";

import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryPrefs } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type ShelfProps = {
	mode: Mode;
	/** The whole library of the mode, in no order. Never empty. */
	items: ReadonlyArray<LibraryItem>;
	tab: ShelfTab;
	onTab: (tab: ShelfTab) => void;
	prefs: LibraryPrefs;
	onPrefs: (next: Partial<LibraryPrefs>) => void;
	edits: LibraryEdits;
	/** *Edit cards*. */
	editing: boolean;
	onEditing: (open: boolean) => void;
};

/**
 * The Library once it is read (D-79): the hero, the favorites, and the shelf with its tabs, filter, order and card style.
 *
 * Trap: the counts on the tabs are the ones of the filter, so a tab never promises more than it shows. Which tabs there are does not depend
 * on it, so the bar does not change under the pointer.
 *
 * @example
 * ```tsx
 * <Shelf mode="anime" items={items} tab="all" onTab={setTab} prefs={prefs} onPrefs={patch} edits={edits} editing={false} onEditing={setEditing} />
 * ```
 */
export default function Shelf({ mode, items, tab, onTab: setTab, prefs, onPrefs, edits, editing, onEditing }: ShelfProps): ReactNode {
	// State
	/** The favorites are in the user's order until another one is picked. */
	const [own, setOwn] = useState<boolean>(true);
	const [ordering, setOrdering] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const { filter, change, clear } = useShelfFilter();
	// Typing stays quick while a large shelf follows.
	const settled = useDeferredValue(filter);

	// Memoized Constants
	const everything = useMemo(() => countTabs(items), [items]);
	const found = useMemo(() => filterShelf(items, settled), [items, settled]);
	const counts = useMemo(() => countTabs(found), [found]);
	const mine = tab === "favorites" && own;
	const shown = useMemo(() => {
		const listed = found.filter((item) => onTab(item, tab));
		return mine ? favoritesOf(listed) : sortShelf(listed, prefs.sort, tab);
	}, [found, tab, prefs.sort, mine]);

	// Constants
	const { view, cardStyle, cardSize, cardShow, hoverCard, unwatchedBadge } = prefs;
	const filtered = isFiltered(filter);
	const sample = pickUp(items);
	// Only the whole row can be ordered.
	const canOrder = tab === "favorites" && !filtered && everything.favorites > 1;
	const reordering = canOrder && ordering;

	return (
		<div className="flex flex-col gap-7">
			<LibraryHero mode={mode} items={items} edits={edits} follows={hoverCard} />
			{tab !== "favorites" && !filtered && <FavoritesShelf items={items} onSeeAll={(): void => setTab("favorites")} />}
			<ShelfTabs
				tab={tab}
				mode={mode}
				counts={counts}
				onTab={setTab}
				tabs={tabsOf(everything, tab)}
				tools={
					<ShelfTools
						mode={mode}
						items={items}
						prefs={prefs}
						filter={filter}
						onPrefs={onPrefs}
						onFilter={change}
						cards={{ open: editing, onChange: onEditing }}
						own={tab === "favorites" ? { on: own, onChange: setOwn } : null}
						ordering={
							canOrder
								? {
										on: reordering,
										onChange: (on): void => {
											setOrdering(on);
											setOwn(true);
										},
									}
								: null
						}
					/>
				}
			>
				<div className="flex flex-col gap-5">
					{editing && sample && <CardEditor mode={mode} prefs={prefs} sample={sample} onPrefs={onPrefs} onClose={(): void => onEditing(false)} />}
					{filtered && <FilterLine mode={mode} filter={filter} shown={shown.length} total={everything[tab]} onChange={change} onClear={clear} />}
					{reordering ? (
						<FavoritesOrder items={items} onReorder={edits.orderFavorites} />
					) : shown.length > 0 ? (
						<ShelfGrid
							items={shown}
							edits={edits}
							layout={view}
							look={cardStyle[mode]}
							size={cardSize[mode]}
							show={cardShow[mode]}
							badge={unwatchedBadge}
							label={t(`library.tab.${tab}`, { mode })}
						/>
					) : (
						<ShelfEmpty mode={mode} tab={tab} bare={false} onClear={filtered ? clear : undefined} />
					)}
				</div>
			</ShelfTabs>
		</div>
	);
}
