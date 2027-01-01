import { countTabs, pickUp } from "../utils/shelf.ts";
import { countPicks, countUnscored, filterText, isFiltered } from "../utils/filter.ts";
import ShelfTabs from "./ShelfTabs.tsx";
import useShelfTabs from "../utils/useShelfTabs.ts";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import DrawerStrip from "./drawers/DrawerStrip.tsx";
import useShelfFilter from "../utils/useShelfFilter.ts";
import useOwnShelves from "../utils/useOwnShelves.ts";
import useShelfOrder from "../utils/useShelfOrder.ts";
import { filterName } from "../utils/drawerWords.ts";
import { bringUp } from "../utils/bringUp.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useShallow } from "zustand/react/shallow";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useCategories from "../utils/useCategories.ts";
import useVeil from "../utils/useVeil.ts";
import { catTab, MOST_CATEGORIES, namesOf, withCat } from "../utils/categories.ts";
import ShelfLine from "./line/ShelfLine.tsx";
import LibrarySettingsSheet from "./settings/LibrarySettingsSheet.tsx";
import LookInside from "./LookInside.tsx";
import PickBox from "./pick/PickBox.tsx";
import { usePicked } from "../utils/picked.ts";
import SelectBar from "./several/SelectBar.tsx";
import usePlayKey from "../utils/usePlayKey.ts";
import { AnimatePresence, useReducedMotion } from "motion/react";
import useFranchises from "../utils/useFranchises.ts";
import useShelfItems, { placeOf } from "../utils/useShelfItems.ts";
import { ownCategory, ownShelf } from "../utils/shelfOwn.ts";
import useDeal from "../utils/useDeal.ts";
import ShelfBody from "./ShelfBody.tsx";

import type { LibraryPrefs } from "@/stores/settingsStore.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type ShelfProps = {
	mode: Mode;
	/** The whole library of the mode, in no order. Never empty. */
	items: ReadonlyArray<LibraryItem>;
	prefs: LibraryPrefs;
	onPrefs: (next: Partial<LibraryPrefs>) => void;
	edits: LibraryEdits;
};

/**
 * The Library once it is read (D-80): the filter, the tabs, the line and the shelf.
 *
 * Trap: the counts on the tabs are the ones of the filter, so a tab never promises more than it shows. Which tabs there are does not depend
 * on it, so the bar does not change under the pointer. A shelf of one's own has its own filter, and always counts by that.
 *
 * Trap: *A look inside* walks along the shelf as it is now, so it is in here and not on the page.
 *
 * @example
 * ```tsx
 * <Shelf mode="anime" items={items} prefs={prefs} onPrefs={patch} edits={edits} />
 * ```
 */
export default function Shelf({ mode, items, prefs, onPrefs, edits }: ShelfProps): ReactNode {
	// Refs
	const rootRef = useRef<HTMLDivElement>(null);

	// State
	const [ordering, setOrdering] = useState<boolean>(false);
	const [picking, setPicking] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());
	const [params, patchParams] = useUrlParams();
	const ownShelves = useOwnShelves(mode, prefs);
	const { own, shelves, full, open, keep } = ownShelves;
	const cats = useCategories(mode);
	const { filter, change, clear } = useShelfFilter(own);
	const { on: selecting, start, stop, lay } = usePicked(useShallow(({ on, start, stop, lay }) => ({ on, start, stop, lay })));
	// *Select* picks series, so each has its card then.
	const franchises = useFranchises(mode, prefs.groupFranchises && !selecting);
	// Typing stays quick while a large shelf follows.
	const settled = useDeferredValue(filter);

	// Constants
	const { tab, category, place, name, favorites } = placeOf(own, cats.categories, params.get("tab"));
	const filtered = isFiltered(filter);

	// Dependant Hooks
	const order = useShelfOrder({ mode, prefs, own, favorites, category, onPrefs, onSort: (one, sort) => void cats.change(one, { sort }) });
	const veil = useVeil(mode, cats.change, () => open("all"));
	const { sort, group } = order;
	const { found, onTabNow, shown, ids, alcove, groups, canOrder } = useShelfItems({
		tab,
		sort,
		items,
		group,
		settled,
		category,
		filtered,
		ordering,
		favorites,
		selecting,
	});

	// Memoized Constants
	const everything = useMemo(() => countTabs(items), [items]);
	const names = useMemo(() => namesOf(cats.categories), [cats.categories]);

	// Constants
	/** The choices of the filter as text, without what is typed. */
	const picks = filterText({ ...settled, query: "" }, null);

	// Dependant Hooks
	usePlayKey(shown);
	const tabs = useShelfTabs({ mode, items, found, tab, own, shelves, categories: cats.categories, everything });
	const deal = useDeal({ place, picks, shown, tabs });

	// Constants
	const sample = pickUp(items);
	const pool = shown.filter((item) => item.next !== null);
	const reordering = canOrder && ordering;
	const label = name ?? t(`library.tab.${tab}`, { mode });

	// Effects
	// Shift picks along the shelf as it is drawn. A series in two genres is on it twice, and counts where it is first.
	useEffect(() => lay([...new Set(groups.flatMap((one) => one.items.map(({ seriesId }) => seriesId)))]), [groups, lay]);

	useEffect(() => stop, [stop]);

	// Functions
	async function newCategory(name: string): Promise<string | null> {
		const made = await cats.create(name);
		if (typeof made === "string") return made;
		open(catTab(made.id));
		return null;
	}

	function choose(): void {
		open("all");
		start();
	}

	function setSettings(on: boolean): void {
		patchParams({ settings: on ? "1" : null });
	}

	return (
		<ShelfTabs
			tab={place}
			tabs={tabs}
			onTab={open}
			onNewCategory={cats.categories.length < MOST_CATEGORIES ? newCategory : null}
			drawers={<DrawerStrip mode={mode} items={onTabNow} filter={filter} names={names} onChange={change} />}
		>
			<div ref={rootRef}>
				<ShelfLine
					key={place}
					mode={mode}
					onClear={clear}
					shown={shown.length}
					filtered={filtered}
					total={onTabNow.length}
					unknown={countUnscored(onTabNow, settled)}
					onPick={pool.length > 0 ? (): void => setPicking(true) : null}
					order={{ sort, onChange: (next): void => order.change({ sort: next }) }}
					keep={
						filtered && !own && !full
							? {
									first: filterName(filter, mode, t, names),
									// A shelf of one's own has no category under it: what narrows it is all in its filter.
									onKeep: (name): void => keep(name, { filter: withCat(filter, category?.id ?? null), tab, group, sort: sort === "mine" ? prefs.sort : sort }),
								}
							: null
					}
					own={own ? ownShelf(own, ownShelves) : category && ownCategory(category, { cats, open, veil })}
					ordering={
						canOrder
							? {
									on: reordering,
									onChange: (on): void => {
										setOrdering(on);
										if (on) stop();
										if (on && sort !== "mine") order.change({ sort: "mine" });
									},
								}
							: null
					}
					onSettings={(): void => setSettings(true)}
					selecting={{
						on: selecting,
						onChange: (on): void => {
							setOrdering(false);
							if (!on) {
								stop();
								return;
							}
							start();
							if (rootRef.current) bringUp(rootRef.current, { duration: reduce ? 0 : 0.36 });
						},
					}}
				/>
				<ShelfBody
					tab={tab}
					ids={ids}
					mode={mode}
					deal={deal}
					items={items}
					shown={shown}
					group={group}
					label={label}
					prefs={prefs}
					edits={edits}
					picks={picks}
					groups={groups}
					alcove={alcove}
					category={category}
					onChoose={choose}
					selecting={selecting}
					franchises={franchises}
					reordering={reordering}
					size={countPicks(settled)}
					onClear={clear}
					filtered={filtered}
				/>
				<AnimatePresence>{selecting && <SelectBar mode={mode} items={items} shown={shown} edits={edits} />}</AnimatePresence>
			</div>
			<PickBox mode={mode} pool={pool} open={picking} onClose={(): void => setPicking(false)} />
			{sample && (
				<LibrarySettingsSheet
					mode={mode}
					group={group}
					sample={sample}
					onOpenChange={setSettings}
					open={params.get("settings") === "1"}
					onGroup={(next): void => order.change({ group: next })}
				/>
			)}
			<LookInside
				edits={edits}
				shelf={shown}
				item={items.find((item) => String(item.seriesId) === params.get("look")) ?? null}
				onLook={(seriesId): void => patchParams({ look: seriesId === null ? null : String(seriesId) })}
			/>
		</ShelfTabs>
	);
}
