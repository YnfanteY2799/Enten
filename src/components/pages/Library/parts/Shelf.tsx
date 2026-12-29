import { countTabs, favoritesOf, onTab, ownTab, parseTab, pickUp, sortShelf } from "../utils/shelf.ts";
import { countPicks, countUnscored, filterShelf, filterText, isFiltered } from "../utils/filter.ts";
import ShelfTabs from "./ShelfTabs.tsx";
import useShelfTabs from "../utils/useShelfTabs.ts";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import DrawerStrip from "./drawers/DrawerStrip.tsx";
import useShelfFilter from "../utils/useShelfFilter.ts";
import useOwnShelves from "../utils/useOwnShelves.ts";
import useShelfOrder from "../utils/useShelfOrder.ts";
import { filterName } from "../utils/drawerWords.ts";
import { dealBetween, isSameShelf, type Deal } from "../utils/deal.ts";
import { bringUp } from "../utils/bringUp.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useShallow } from "zustand/react/shallow";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { groupShelf } from "../utils/grouping.ts";
import FavoritesAlcove, { IN_ALCOVE } from "./FavoritesAlcove.tsx";
import HandOrder from "./HandOrder.tsx";
import useCategories from "../utils/useCategories.ts";
import useVeil from "../utils/useVeil.ts";
import { catIdOf, catTab, inCategory, isIn, MOST_CATEGORIES, namesOf, withCat } from "../utils/categories.ts";
import ShelfLine from "./line/ShelfLine.tsx";
import LibrarySettingsSheet from "./settings/LibrarySettingsSheet.tsx";
import ShelfEmpty from "./ShelfEmpty.tsx";
import LookInside from "./LookInside.tsx";
import ShelfWave from "./ShelfWave.tsx";
import ShelfGrid from "./ShelfGrid.tsx";
import PickBox from "./pick/PickBox.tsx";
import { usePicked } from "../utils/picked.ts";
import SelectBar from "./several/SelectBar.tsx";
import usePlayKey from "../utils/usePlayKey.ts";
import ShelfKeys from "./ShelfKeys.tsx";
import { AnimatePresence, useReducedMotion } from "motion/react";
import useFranchises from "../utils/useFranchises.ts";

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
	const { own, shelves, full, open, keep, rename, move, remove } = useOwnShelves(mode, prefs);
	const cats = useCategories(mode);
	const { filter, change, clear } = useShelfFilter(own);
	const { on: selecting, start, stop, lay } = usePicked(useShallow(({ on, start, stop, lay }) => ({ on, start, stop, lay })));
	// *Select* picks series, so each has its card then.
	const franchises = useFranchises(mode, prefs.groupFranchises && !selecting);
	// Typing stays quick while a large shelf follows.
	const settled = useDeferredValue(filter);

	// Constants
	const tab = parseTab(own ? new URLSearchParams(own.filter).get("tab") : params.get("tab"));
	const category = cats.categories.find(({ id }) => id === catIdOf(params.get("tab"))) ?? null;
	const catId = category?.id ?? null;
	const place = own ? ownTab(own.id) : catId !== null ? catTab(catId) : tab;
	const favorites = tab === "favorites" && own === null;

	// Dependant Hooks
	const order = useShelfOrder({ mode, prefs, own, favorites, category, onPrefs, onSort: (one, sort) => void cats.change(one, { sort }) });
	const veil = useVeil(mode, cats.change, () => open("all"));

	// Memoized Constants
	const everything = useMemo(() => countTabs(items), [items]);
	const names = useMemo(() => namesOf(cats.categories), [cats.categories]);
	const onTabNow = useMemo(() => items.filter((item) => onTab(item, tab) && (catId === null || isIn(item, catId))), [items, tab, catId]);
	const found = useMemo(() => filterShelf(items, settled), [items, settled]);
	const { sort, group } = order;
	const shown = useMemo(() => {
		const listed = found.filter((item) => onTab(item, tab) && (catId === null || isIn(item, catId)));
		if (sort === "mine") return catId === null ? favoritesOf(listed) : inCategory(listed, catId);
		return sortShelf(listed, sort, tab);
	}, [found, tab, catId, sort]);
	const filtered = isFiltered(filter);
	const alcove = favorites && sort === "mine" && group === "none" && !filtered && !ordering && !selecting;
	const groups = useMemo(() => groupShelf(alcove ? shown.slice(IN_ALCOVE) : shown, group), [shown, group, alcove]);
	const ids = useMemo(() => new Set(shown.map(({ seriesId }) => seriesId)), [shown]);
	/** The choices of the filter as text, without what is typed. */
	const picks = filterText({ ...settled, query: "" }, null);

	// Dependant Hooks
	usePlayKey(shown);
	const tabs = useShelfTabs({ mode, items, found, tab, own, shelves, categories: cats.categories, everything });

	// State
	/** How the cards that are new come: from the side of the tab you went to, out of the wave of a filter, or up from below. */
	const [last, setLast] = useState<{ place: string; picks: string; shown: ReadonlyArray<LibraryItem>; deal: Deal }>({ place, picks, shown, deal: "below" });
	if (!isSameShelf(last.shown, shown) || last.place !== place || last.picks !== picks) {
		const at = (value: string): number => tabs.findIndex((one) => one.value === value);
		setLast({ place, picks, shown, deal: last.place !== place ? dealBetween(at(last.place), at(place)) : last.picks !== picks ? "wave" : "below" });
	}

	// Constants
	const { view, cardStyle, cardSize, cardShow, unwatchedBadge } = prefs;
	const sample = pickUp(items);
	const pool = shown.filter((item) => item.next !== null);
	// Only the whole row can be ordered.
	const canOrder = (favorites || category !== null) && !filtered && onTabNow.length > 1;
	const reordering = canOrder && ordering;
	const label = own?.name ?? category?.name ?? t(`library.tab.${tab}`, { mode });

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
									onKeep: (name): void => keep(name, { filter: withCat(filter, catId), tab, group, sort: sort === "mine" ? prefs.sort : sort }),
								}
							: null
					}
					own={
						own
							? {
									id: own.id,
									kind: "own",
									name: own.name,
									takesNew: null,
									hidden: null,
									count: shelves.length,
									place: shelves.indexOf(own),
									onMove: (step): void => move(own, step),
									onRemove: (): void => remove(own),
									onRename: (name) => {
										rename(own, name);
										return null;
									},
								}
							: category && {
									id: place,
									kind: "category",
									name: category.name,
									count: cats.categories.length,
									place: cats.categories.indexOf(category),
									onMove: (step): void => cats.move(category, step),
									onRename: (name) => cats.rename(category, name),
									onRemove: (): void => {
										open("all");
										cats.remove(category);
									},
									takesNew: { on: category.takesNew, onChange: (takesNew): void => void cats.change(category, { takesNew }) },
									hidden: { on: category.hidden, onChange: (on): void => void veil(category, on) },
								}
					}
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
				<div className="pt-6.5">
					{alcove && shown.length > 0 && <FavoritesAlcove items={shown.slice(0, IN_ALCOVE)} edits={edits} />}
					<ShelfWave filter={picks} size={countPicks(settled)} ids={ids} deal={last.deal}>
						{reordering ? (
							<HandOrder
								items={category ? inCategory(items, category.id) : favoritesOf(items)}
								onReorder={category ? (ids): void => edits.arrange(category, ids) : edits.orderFavorites}
							/>
						) : shown.length > (alcove ? IN_ALCOVE : 0) ? (
							<ShelfGrid
								by={group}
								mode={mode}
								edits={edits}
								label={label}
								layout={view}
								groups={groups}
								franchises={franchises}
								deal={last.deal}
								look={cardStyle[mode]}
								size={cardSize[mode]}
								show={cardShow[mode]}
								badge={unwatchedBadge}
							/>
						) : shown.length === 0 ? (
							<ShelfEmpty
								mode={mode}
								tab={tab}
								bare={false}
								category={category && { name: category.name, onChoose: choose }}
								onClear={filtered ? clear : undefined}
							/>
						) : null}
					</ShelfWave>
					{!reordering && shown.length > 0 && <ShelfKeys mode={mode} selecting={selecting} />}
				</div>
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
