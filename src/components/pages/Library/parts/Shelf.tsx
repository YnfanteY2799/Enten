import { countTabs, favoritesOf, onTab, ownTab, parseTab, pickUp, sortShelf, tabsOf } from "../utils/shelf.ts";
import { countPicks, countUnscored, filterShelf, filterText, isFiltered, readFilter } from "../utils/filter.ts";
import ShelfTabs, { type TabEntry } from "./ShelfTabs.tsx";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import DrawerStrip from "./drawers/DrawerStrip.tsx";
import useShelfFilter from "../utils/useShelfFilter.ts";
import useOwnShelves from "../utils/useOwnShelves.ts";
import useShelfOrder from "../utils/useShelfOrder.ts";
import { filterName } from "../utils/drawerWords.ts";
import { dealBetween, type Deal } from "../utils/deal.ts";
import { bringUp } from "../utils/bringUp.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useShallow } from "zustand/react/shallow";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { groupShelf } from "../utils/grouping.ts";
import FavoritesAlcove, { IN_ALCOVE } from "./FavoritesAlcove.tsx";
import FavoritesOrder from "./FavoritesOrder.tsx";
import ShelfLine from "./line/ShelfLine.tsx";
import LibrarySettingsSheet from "./settings/LibrarySettingsSheet.tsx";
import ShelfEmpty from "./ShelfEmpty.tsx";
import LookInside from "./LookInside.tsx";
import ShelfWave from "./ShelfWave.tsx";
import ShelfGrid from "./ShelfGrid.tsx";
import PickBox from "./pick/PickBox.tsx";
import { usePicked } from "../utils/picked.ts";
import SelectBar from "./several/SelectBar.tsx";
import { AnimatePresence, useReducedMotion } from "motion/react";

import type { LibraryPrefs, LibraryShelf } from "@/stores/settingsStore.ts";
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

/** What is on one of the user's own shelves. */
function onOwn(items: ReadonlyArray<LibraryItem>, { filter }: LibraryShelf): ReadonlyArray<LibraryItem> {
	const params = new URLSearchParams(filter);
	const tab = parseTab(params.get("tab"));
	return filterShelf(items, readFilter(params)).filter((item) => onTab(item, tab));
}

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
	const { filter, change, clear } = useShelfFilter(own);
	const { on: selecting, start, stop, lay } = usePicked(useShallow(({ on, start, stop, lay }) => ({ on, start, stop, lay })));
	// Typing stays quick while a large shelf follows.
	const settled = useDeferredValue(filter);

	// Constants
	const tab = parseTab(own ? new URLSearchParams(own.filter).get("tab") : params.get("tab"));
	const place = own ? ownTab(own.id) : tab;
	const favorites = tab === "favorites" && own === null;

	// Dependant Hooks
	const order = useShelfOrder({ mode, prefs, own, favorites, onPrefs });

	// Memoized Constants
	const everything = useMemo(() => countTabs(items), [items]);
	const onTabNow = useMemo(() => items.filter((item) => onTab(item, tab)), [items, tab]);
	const found = useMemo(() => filterShelf(items, settled), [items, settled]);
	const counts = useMemo(() => countTabs(own ? items : found), [items, found, own]);
	const { sort, group } = order;
	const shown = useMemo(() => {
		const listed = found.filter((item) => onTab(item, tab));
		return sort === "mine" ? favoritesOf(listed) : sortShelf(listed, sort, tab);
	}, [found, tab, sort]);
	const filtered = isFiltered(filter);
	const alcove = favorites && sort === "mine" && group === "none" && !filtered && !ordering && !selecting;
	const groups = useMemo(() => groupShelf(alcove ? shown.slice(IN_ALCOVE) : shown, group), [shown, group, alcove]);
	const ids = useMemo(() => new Set(shown.map(({ seriesId }) => seriesId)), [shown]);
	/** The choices of the filter as text, without what is typed. */
	const picks = filterText({ ...settled, query: "" }, null);
	const tabs = useMemo(
		(): ReadonlyArray<TabEntry> => [
			...tabsOf(everything, tab).map((value) => ({ value, label: t(`library.tab.${value}`, { mode }), count: counts[value], own: false })),
			...shelves.map((shelf) => ({ value: ownTab(shelf.id), label: shelf.name, count: onOwn(items, shelf).length, own: true })),
		],
		[everything, tab, t, mode, counts, shelves, items],
	);

	// State
	/** How the cards that are new come: from the side of the tab you went to, out of the wave of a filter, or up from below. */
	const [last, setLast] = useState<{ place: string; picks: string; shown: ReadonlyArray<LibraryItem>; deal: Deal }>({ place, picks, shown, deal: "below" });
	if (last.shown !== shown || last.place !== place || last.picks !== picks) {
		const at = (value: string): number => tabs.findIndex((one) => one.value === value);
		setLast({ place, picks, shown, deal: last.place !== place ? dealBetween(at(last.place), at(place)) : last.picks !== picks ? "wave" : "below" });
	}

	// Constants
	const { view, cardStyle, cardSize, cardShow, unwatchedBadge } = prefs;
	const sample = pickUp(items);
	const pool = shown.filter((item) => item.next !== null);
	// Only the whole row can be ordered.
	const canOrder = favorites && !filtered && everything.favorites > 1;
	const reordering = canOrder && ordering;
	const label = own?.name ?? t(`library.tab.${tab}`, { mode });

	// Effects
	// Shift picks along the shelf as it is drawn. A series in two genres is on it twice, and counts where it is first.
	useEffect(() => lay([...new Set(groups.flatMap((one) => one.items.map(({ seriesId }) => seriesId)))]), [groups, lay]);

	useEffect(() => stop, [stop]);

	// Functions
	function setSettings(on: boolean): void {
		patchParams({ settings: on ? "1" : null });
	}

	return (
		<ShelfTabs tab={place} tabs={tabs} onTab={open} drawers={<DrawerStrip mode={mode} items={onTabNow} filter={filter} onChange={change} />}>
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
									first: filterName(filter, mode, t),
									onKeep: (name): void => keep(name, { filter, tab, group, sort: sort === "mine" ? prefs.sort : sort }),
								}
							: null
					}
					own={
						own && {
							shelf: own,
							count: shelves.length,
							place: shelves.indexOf(own),
							onMove: (step): void => move(own, step),
							onRemove: (): void => remove(own),
							onRename: (name): void => rename(own, name),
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
							<FavoritesOrder items={items} onReorder={edits.orderFavorites} />
						) : shown.length > (alcove ? IN_ALCOVE : 0) ? (
							<ShelfGrid
								by={group}
								mode={mode}
								edits={edits}
								label={label}
								layout={view}
								groups={groups}
								deal={last.deal}
								look={cardStyle[mode]}
								size={cardSize[mode]}
								show={cardShow[mode]}
								badge={unwatchedBadge}
							/>
						) : shown.length === 0 ? (
							<ShelfEmpty mode={mode} tab={tab} bare={false} onClear={filtered ? clear : undefined} />
						) : null}
					</ShelfWave>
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
