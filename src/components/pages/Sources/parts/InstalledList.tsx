import { filterInstalled, matchesSourceQuery, sortInstalled, type InstalledFilter, type InstalledSort } from "../utils/index.ts";
import { GearSixIcon, MagnifyingGlassIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { pathForId } from "@/utils/functions/helpers.ts";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { useMemo, useRef, useState, type ReactNode } from "react";
import EmptyNote from "@/components/ui/EmptyNote.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { Reorder } from "motion/react";
import { useNavigate } from "react-router";
import ShareListDialog from "./ShareListDialog.tsx";
import SourceRow from "./SourceRow.tsx";
import LegalNote from "@/components/ui/LegalNote.tsx";

import type { Source } from "@/api/Sources/index.ts";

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
	onSourcesChanged?: () => void;
	/** Spark history by source id from `sources_health`. */
	healthById: Readonly<Record<string, ReadonlyArray<number>>>;
};

type DragOrder = {
	ids: Array<string>;
	/** Server order this replaces; `null` while a pointer drag is live. */
	base: ReadonlyArray<string> | null;
};

const FILTERS: ReadonlyArray<InstalledFilter> = ["all", "on", "resting", "look"];
const SORTS: ReadonlyArray<InstalledSort> = ["order", "name", "health"];

/** Local order while it still applies; `null` means follow the server order. */
function liveDragIds(drag: DragOrder | null, orderIds: ReadonlyArray<string>): Array<string> | null {
	return !drag ? null : drag.base === null || drag.base === orderIds ? drag.ids : null;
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
		onSourcesChanged,
	} = props;

	// Refs
	const draggingRef = useRef<boolean>(false);
	const pendingOrderRef = useRef<Array<string> | null>(null);

	// State
	const [query, setQuery] = useState<string>("");
	const [sort, setSort] = useState<InstalledSort>("order");
	const [filter, setFilter] = useState<InstalledFilter>("all");
	const [selectMode, setSelectMode] = useState<boolean>(false);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [shareOpen, setShareOpen] = useState<boolean>(false);
	const [shareEpoch, setShareEpoch] = useState<number>(0);
	/** Local order; applies mid-drag, then until the server order it replaces changes. */
	const [dragOrder, setDragOrder] = useState<DragOrder | null>(null);

	// Hooks
	const t = useT();
	const navigate = useNavigate();

	// Memoized Constants
	const queried = useMemo(() => sources.filter((source) => matchesSourceQuery(source, query)), [sources, query]);
	const rows = useMemo(() => sortInstalled(filterInstalled(queried, filter), sort), [queried, filter, sort]);
	const orderIds = useMemo(() => sortInstalled(sources, "order").map((source) => source.id), [sources]);
	const sourceById = useMemo(() => new Map(sources.map((source) => [source.id, source])), [sources]);
	const lookCount = useMemo(() => sources.filter((source) => source.enabled && (source.health === "failing" || source.health === "slow")).length, [sources]);
	const selectedIds = useMemo(() => [...selected], [selected]);

	// Constants
	const activeDragIds = liveDragIds(dragOrder, orderIds);
	const orderedIds = activeDragIds ?? orderIds;
	const reorderEnabled = !selectMode && sort === "order" && filter === "all" && query.trim() === "";
	const listIds = reorderEnabled ? orderedIds : rows.map((source) => source.id);

	// Functions
	function filterLabel(id: InstalledFilter): string {
		switch (id) {
			case "on":
				return t("sources.installed.filter.on");
			case "resting":
				return t("sources.installed.filter.resting");
			case "look":
				return t("sources.installed.filter.look");
			default:
				return t("sources.installed.filter.all");
		}
	}

	function sortLabel(id: InstalledSort): string {
		switch (id) {
			case "name":
				return t("sources.installed.sort.name");
			case "health":
				return t("sources.installed.sort.health");
			default:
				return t("sources.installed.sort.order");
		}
	}

	function toggleSelectMode(): void {
		setSelectMode((on) => {
			if (on) setSelected(new Set());
			return !on;
		});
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

	function handleLiveReorder(next: Array<string>): void {
		// Keyboard reorders fire no drag start/end, so they take their base here.
		setDragOrder({ ids: next, base: draggingRef.current ? null : orderIds });
		pendingOrderRef.current = next;
	}

	function handleDragStart(): void {
		draggingRef.current = true;
		setDragOrder(activeDragIds && { ids: activeDragIds, base: null });
	}

	function handleDragEnd(): void {
		draggingRef.current = false;
		setDragOrder((prev) => prev && { ...prev, base: orderIds });
		const next = pendingOrderRef.current;
		pendingOrderRef.current = null;
		if (!next || next.length === 0) return;
		const same = next.length === orderIds.length && next.every((id, i) => id === orderIds[i]);
		if (!same) onReorder(next);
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
				history={healthById[source.id]}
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
				onDragStart={handleDragStart}
				onDragEnd={handleDragEnd}
			/>
		);
	}

	return (
		<div className="pt-1">
			<div className="mb-4 flex flex-wrap items-center gap-2.5">
				<div className="min-w-[min(100%,280px)] flex-1">
					<Input
						isClearable
						value={query}
						onValueChange={setQuery}
						className="[&_input]:h-10"
						aria-label={t("sources.installed.filterPlaceholder")}
						placeholder={t("sources.installed.filterPlaceholder")}
						startContent={<MagnifyingGlassIcon className="size-4 text-muted-foreground" />}
					/>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<Button type="button" variant={selectMode ? "default" : "outline"} size="sm" className="h-10 rounded-full px-3.5" onClick={toggleSelectMode}>
						{selectMode ? t("sources.bulk.cancel") : t("sources.installed.select")}
					</Button>
					<Button
						type="button"
						variant="outline"
						size="sm"
						className="h-10 rounded-full bg-transparent px-3.5"
						onClick={(): void => {
							setShareEpoch((epoch) => epoch + 1);
							setShareOpen(true);
						}}
					>
						<ShareNetworkIcon className="size-4" />
						{t("sources.installed.share")}
					</Button>
					<Button
						size="sm"
						type="button"
						variant="outline"
						aria-label={t("sources.installed.settings")}
						className="size-10 rounded-full bg-transparent p-0"
						onClick={(): void => void navigate(pathForId("settings?g=sources"))}
					>
						<GearSixIcon className="size-4.5" />
					</Button>
				</div>
			</div>

			<div className="mb-2 flex flex-wrap items-center justify-between gap-3">
				<fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
					<legend className="sr-only">{t("sources.installed.filterLegend")}</legend>
					{FILTERS.map((chip) => {
						const count = chip === "look" ? lookCount : chip === "all" ? sources.length : undefined;
						const active = filter === chip;
						return (
							<button
								key={chip}
								type="button"
								aria-pressed={active}
								onClick={(): void => setFilter(chip)}
								className={
									active
										? "inline-flex h-8 items-center rounded-full bg-foreground px-3 text-[12.5px] font-semibold text-background"
										: "inline-flex h-8 items-center rounded-full px-3 text-[12.5px] font-medium text-muted-foreground ring-1 ring-border hover:bg-foreground/5 hover:text-foreground"
								}
							>
								{filterLabel(chip)}
								{count !== undefined && count > 0 && <span className="ms-1 tabular-nums opacity-80">{count}</span>}
							</button>
						);
					})}
				</fieldset>
				<label className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
					{t("sources.installed.sort")}
					<select
						value={sort}
						onChange={(event): void => setSort(event.target.value as InstalledSort)}
						className="h-8 rounded-full border border-border bg-transparent px-3 text-[12.5px] text-foreground"
					>
						{SORTS.map((option) => (
							<option key={option} value={option}>
								{sortLabel(option)}
							</option>
						))}
					</select>
				</label>
			</div>

			{listIds.length === 0 ? (
				<EmptyNote>{t("sources.installed.noMatch", { count: sources.length })}</EmptyNote>
			) : reorderEnabled ? (
				<Reorder.Group axis="y" values={orderedIds} onReorder={handleLiveReorder} className="mt-1 list-none p-0">
					{orderedIds.map((id) => renderRow(id))}
				</Reorder.Group>
			) : (
				<ul className="mt-1">{listIds.map((id) => renderRow(id))}</ul>
			)}

			{sources.length > 1 && !selectMode && (
				<p className="mt-3 text-[12.5px] text-muted-foreground">{reorderEnabled ? t("sources.installed.reorderHint") : t("sources.installed.reorderLocked")}</p>
			)}
			<LegalNote className="mt-6" />

			{selectMode && selectedIds.length > 0 && (
				<div className="sticky bottom-4 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-card/95 px-3 py-2.5 shadow-lg backdrop-blur">
					<span className="me-1 text-[12.5px] font-medium">{t("sources.bulk.selected", { n: selectedIds.length })}</span>
					<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={selectAllVisible}>
						{t("sources.bulk.all")}
					</Button>
					<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={clearSelection}>
						{t("sources.bulk.none")}
					</Button>
					<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={(): void => onBulkEnable?.(selectedIds, true)}>
						{t("sources.bulk.turnOn")}
					</Button>
					<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={(): void => onBulkEnable?.(selectedIds, false)}>
						{t("sources.bulk.rest")}
					</Button>
					<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={(): void => onBulkCheck?.(selectedIds)}>
						{t("sources.bulk.check")}
					</Button>
					<Button
						type="button"
						size="sm"
						variant="ghost"
						className="rounded-full text-destructive"
						onClick={(): void => {
							onBulkRemove?.(selectedIds);
							clearSelection();
						}}
					>
						{t("sources.bulk.remove")}
					</Button>
				</div>
			)}

			<ShareListDialog key={shareEpoch} open={shareOpen} onOpenChange={setShareOpen} onApplied={(): void => onSourcesChanged?.()} />
		</div>
	);
}
