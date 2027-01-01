import { useMemo, useRef, useState, type ReactNode } from "react";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import useDropOrder from "@/utils/hooks/useDropOrder.ts";
import { suggestOrder } from "../utils/suggestOrder.ts";
import EmptyNote from "@/components/ui/EmptyNote.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SourceRow, { ROW_GRID } from "./SourceRow.tsx";
import LegalNote from "@/components/ui/LegalNote.tsx";
import InstalledBulkBar from "./InstalledBulkBar.tsx";
import InstalledFilters from "./InstalledFilters.tsx";
import InstalledHead from "./InstalledHead.tsx";
import OrderSuggestion from "./OrderSuggestion.tsx";
import { LANE_SLOTS } from "../utils/healthLane.ts";
import useListKeys from "../utils/useListKeys.ts";
import { showToast } from "@/stores/undoStore.ts";
import { cn } from "@/utils/functions/helpers.ts";
import Key from "@/components/ui/Key.tsx";
import { Reorder } from "motion/react-m";
import {
	isAsked,
	needsALook,
	sortInstalled,
	filterInstalled,
	matchesSourceQuery,
	parseInstalledFilter,
	type InstalledFilter,
	type InstalledSort,
} from "../utils/index.ts";

import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";

type InstalledListProps = {
	busyId: string | null;
	onOpen: (id: string) => void;
	onTest: (id: string) => void;
	sources: ReadonlyArray<Source>;
	checkingIds: ReadonlyArray<string>;
	testNotes: Readonly<Record<string, string>>;
	onMove: (id: string, direction: -1 | 1) => void;
	onReorder: (ids: ReadonlyArray<string>) => void;
	onEnabledChange: (id: string, enabled: boolean) => void;
	onBulkEnable?: (ids: ReadonlyArray<string>, enabled: boolean) => void;
	onBulkCheck?: (ids: ReadonlyArray<string>) => void;
	onBulkRemove?: (ids: ReadonlyArray<string>) => void;
	/** F87: offered when exactly one source is selected. */
	onMoveTitles?: (id: string) => void;
	/** Rows from `sources_health` by source id. */
	healthById: Readonly<Record<string, SourceHealthSnapshot>>;
};

/** The list's keys (`useListKeys`), said once under it. Hidden on narrow windows and touch screens, where a keyboard is less likely. */
function ListKeysHint({ selectMode }: { selectMode: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<p className="mt-3 hidden flex-wrap items-center gap-1.5 px-1 text-[12px] text-muted-foreground md:flex [@media(hover:none)]:hidden">
			<Key>J</Key>
			<Key>K</Key>
			<span className="mr-2">{t("sources.keys.move")}</span>
			<Key>↵</Key>
			<span className="mr-2">{t("sources.keys.open")}</span>
			<Key>{t("sources.keys.space")}</Key>
			<span className="mr-2">{t(selectMode ? "sources.keys.tick" : "sources.keys.toggle")}</span>
			<Key>C</Key>
			<span className="mr-2">{t("sources.keys.check")}</span>
			<Key>/</Key>
			<span>{t("sources.keys.filter")}</span>
		</p>
	);
}

/**
 * Installed tab: toolbar, select/bulk bar, Share dialog, source list.
 */
export default function InstalledList(props: InstalledListProps): ReactNode {
	// Props
	const {
		sources,
		busyId,
		checkingIds,
		healthById,
		testNotes,
		onOpen,
		onTest,
		onMove,
		onReorder,
		onEnabledChange,
		onBulkEnable,
		onBulkCheck,
		onBulkRemove,
		onMoveTitles,
	} = props;

	// State
	const [sort, setSort] = useState<InstalledSort>("order");
	const [selected, setSelected] = useState<Set<string>>(new Set());
	/** *Not now* on a suggestion: the order it proposed. Another suggestion shows again.
	 * ponytail: it lasts until the page unmounts, like *Start here*'s Hide this. */
	const [laterIds, setLaterIds] = useState<string | null>(null);

	// Refs
	const listRef = useRef<HTMLDivElement>(null);
	const filterRef = useRef<HTMLDivElement>(null);

	// Hooks
	const t = useT();
	const inOrder = useSettingsSlice("sources").value.searchMode === "ordered";
	// The chip lives in the address (`?filter=look`), so the hero can open the list on the sources that need a look.
	const [searchParams, patchParams] = useUrlParams();
	const filter = parseInstalledFilter(searchParams.get("filter"));
	/** `&q=`: the filter box, so a link can open the list already filtered. */
	const query = searchParams.get("q") ?? "";
	/** `&select=1`: picking sources for the bulk bar. */
	const selectMode = searchParams.get("select") === "1";

	// Memoized Constants
	const queried = useMemo(() => sources.filter((source) => matchesSourceQuery(source, query)), [sources, query]);
	const rows = useMemo(() => sortInstalled(filterInstalled(queried, filter), sort, healthById), [queried, filter, sort, healthById]);
	const orderIds = useMemo(() => sortInstalled(sources, "order").map((source) => source.id), [sources]);
	const sourceById = useMemo(() => new Map(sources.map((source) => [source.id, source])), [sources]);
	// In order, Search asks this one first (F84).
	const firstAskedId = useMemo(() => sortInstalled(sources, "order").find(isAsked)?.id ?? null, [sources]);
	const lookCount = useMemo(() => sources.filter(needsALook).length, [sources]);
	const selectedIds = useMemo(() => [...selected], [selected]);

	// Order
	const order = useDropOrder({ orderIds, onReorder });

	// Keys (F13)
	useListKeys({
		listRef,
		filterRef,
		onCheck: onTest,
		onSpace: (id): void => {
			if (selectMode) toggleId(id, !selected.has(id));
			else {
				const source = sourceById.get(id);
				if (source) onEnabledChange(id, !source.enabled);
			}
		},
	});

	// Constants
	const reorderEnabled = !selectMode && sort === "order" && filter === "all" && query.trim() === "";
	const listIds = reorderEnabled ? order.ids : rows.map((source) => source.id);
	// F84: only where the order decides what Search finds, and only where the list shows that order.
	const suggestion = inOrder && reorderEnabled ? suggestOrder(sources, healthById) : null;
	const shownSuggestion = suggestion && suggestion.ids.join(" ") !== laterIds ? suggestion : null;

	// Functions
	/** *Use this order*: applied at once, with Undo putting the old order back. */
	function applySuggestion(): void {
		if (!shownSuggestion) return;
		const before = orderIds;
		onReorder(shownSuggestion.ids);
		showToast({
			key: "sources-order-suggested",
			tone: "done",
			text: t("sources.suggest.applied", { lead: shownSuggestion.lead.source.name, behind: shownSuggestion.behind.source.name }),
			undo: () => onReorder(before),
		});
	}

	function setFilter(next: InstalledFilter): void {
		patchParams({ filter: next === "all" ? null : next });
	}

	function setQuery(next: string): void {
		patchParams({ q: next === "" ? null : next });
	}

	function toggleSelectMode(): void {
		if (selectMode) clearSelection();
		patchParams({ select: selectMode ? null : "1" });
	}

	function toggleId(id: string, next: boolean): void {
		setSelected((prev) => {
			const copy = new Set(prev);
			if (next) copy.add(id);
			else copy.delete(id);
			return copy;
		});
	}

	function selectAllVisible(): void {
		setSelected(new Set(rows.map((row) => row.id)));
	}

	function clearSelection(): void {
		setSelected(new Set());
	}

	function renderRow(id: string): ReactNode {
		const source = sourceById.get(id);
		if (!source) return null;
		const orderIndex = orderIds.indexOf(source.id);
		const displayIndex = reorderEnabled ? listIds.indexOf(source.id) : orderIndex;
		return (
			<SourceRow
				key={source.id}
				source={source}
				health={healthById[source.id]}
				inOrder={inOrder}
				askedFirst={inOrder && source.id === firstAskedId}
				showFound={sort === "found"}
				reorderEnabled={reorderEnabled}
				selectMode={selectMode}
				selected={selected.has(source.id)}
				onSelectChange={(next): void => toggleId(source.id, next)}
				onOpen={(): void => onOpen(source.id)}
				onTest={(): void => onTest(source.id)}
				testNote={testNotes[source.id] ?? null}
				index={displayIndex >= 0 ? displayIndex + 1 : 0}
				canMoveUp={reorderEnabled && displayIndex > 0}
				onMoveUp={(): void => onMove(source.id, -1)}
				onMoveDown={(): void => onMove(source.id, 1)}
				busy={busyId === source.id || checkingIds.includes(source.id)}
				onEnabledChange={(enabled: boolean): void => onEnabledChange(source.id, enabled)}
				canMoveDown={reorderEnabled && displayIndex >= 0 && displayIndex < listIds.length - 1}
				onDragStart={(): void => order.onDragStart(source.id)}
				onDragEnd={order.onDragEnd}
			/>
		);
	}

	return (
		<div className="pt-3">
			<InstalledFilters query={query} filter={filter} boxRef={filterRef} onQuery={setQuery} onFilter={setFilter} lookCount={lookCount} total={sources.length} />

			<section aria-labelledby="sources-order" className="@container rounded-3xl bg-card/70 p-2 pt-3 ring-1 ring-border/70 sm:p-3 sm:pt-4">
				<InstalledHead
					sort={sort}
					onSort={setSort}
					inOrder={inOrder}
					total={sources.length}
					selectMode={selectMode}
					onSelectMode={toggleSelectMode}
					reorderEnabled={reorderEnabled}
					selectedCount={selectedIds.length}
					onShare={(): void => patchParams({ share: "export" })}
					onSettings={(): void => patchParams({ settings: "1" })}
				/>
				{shownSuggestion && (
					<OrderSuggestion suggestion={shownSuggestion} onUse={applySuggestion} onLater={(): void => setLaterIds(shownSuggestion.ids.join(" "))} />
				)}

				<div aria-hidden className={cn(ROW_GRID, "hidden px-3 pt-1.5 pb-3 text-[13px] font-medium text-foreground/65 @3xl:grid")}>
					<span>{t("sources.installed.col.order")}</span>
					<span>{t("sources.installed.col.source")}</span>
					<span>{t("sources.installed.col.checks", { count: LANE_SLOTS })}</span>
					<span className="text-right">{t("sources.lanes.typical")}</span>
					<span />
				</div>

				<div ref={listRef}>
					{listIds.length === 0 ? (
						<EmptyNote>{t("sources.installed.noMatch", { count: sources.length })}</EmptyNote>
					) : reorderEnabled ? (
						<Reorder.Group axis="y" values={listIds} className="m-0 list-none p-0" {...order.groupProps}>
							{listIds.map((id) => renderRow(id))}
						</Reorder.Group>
					) : (
						<ul className="m-0 list-none p-0">{listIds.map((id) => renderRow(id))}</ul>
					)}
				</div>
			</section>

			{listIds.length > 0 && <ListKeysHint selectMode={selectMode} />}

			<LegalNote tone="plain" className="mt-5 px-1 text-[13px]" />

			{selectMode && selectedIds.length > 0 && (
				<InstalledBulkBar
					ids={selectedIds}
					onAll={selectAllVisible}
					onNone={clearSelection}
					onEnable={onBulkEnable}
					onCheck={onBulkCheck}
					onRemove={onBulkRemove}
					onMoveTitles={onMoveTitles}
				/>
			)}
		</div>
	);
}
