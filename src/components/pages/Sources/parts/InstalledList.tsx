import {
	filterInstalled,
	matchesSourceQuery,
	sortInstalled,
	type InstalledFilter,
	type InstalledSort,
} from "../utils/index.ts";
import { GearSixIcon, MagnifyingGlassIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import Input from "@/components/ui/animated/form/input/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { pathForId } from "@/components/ui/sidebar/utils/utils.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import SourceRow from "./SourceRow.tsx";
import LegalNote from "./LegalNote.tsx";

import type { Source } from "@/api/Sources/index.ts";

type InstalledListProps = {
	busyId: string | null;
	onOpen: (id: string) => void;
	onTest: (id: string) => void;
	sources: ReadonlyArray<Source>;
	checkingIds: ReadonlyArray<string>;
	testNotes: Readonly<Record<string, string>>;
	onMove: (id: string, direction: -1 | 1) => void;
	onEnabledChange: (id: string, enabled: boolean) => void;
	/** Spark history by source id from `sources_health`. */
	healthById: Readonly<Record<string, ReadonlyArray<number>>>;
};

const FILTERS: ReadonlyArray<InstalledFilter> = ["all", "on", "resting", "look"];

const SORTS: ReadonlyArray<InstalledSort> = ["order", "name", "health"];

/**
 * Installed tab: RC-13 toolbar (filter, chips, sort) and the source list.
 *
 * Trap: Select / Share wait on F88 / bulk IPC. Drag is visual; ↑/↓ reorder when All · My order.
 *
 * @example
 * ```tsx
 * <InstalledList sources={rows} busyId={null} checkingIds={[]} healthById={{}} testNotes={{}} onOpen={open} onTest={test} onMove={move} onEnabledChange={setOn} />
 * ```
 */
export default function InstalledList(props: InstalledListProps): ReactNode {
	// Props
	const { sources, busyId, checkingIds, healthById, testNotes, onOpen, onTest, onMove, onEnabledChange } = props;

	// State
	const [query, setQuery] = useState<string>("");
	const [filter, setFilter] = useState<InstalledFilter>("all");
	const [sort, setSort] = useState<InstalledSort>("order");

	// Hooks
	const t = useT();
	const navigate = useNavigate();

	// Memoized Constants
	const queried = useMemo(() => sources.filter((source) => matchesSourceQuery(source, query)), [sources, query]);
	const rows = useMemo(() => sortInstalled(filterInstalled(queried, filter), sort), [queried, filter, sort]);
	const lookCount = useMemo(() => sources.filter((source) => source.enabled && (source.health === "failing" || source.health === "slow")).length, [sources]);
	const orderIds = useMemo(() => sortInstalled(sources, "order").map((source) => source.id), [sources]);

	// Constants
	const reorderEnabled = sort === "order" && filter === "all" && query.trim() === "";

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

	return (
		<div className="pt-1">
			<div className="mb-4 flex flex-wrap items-center gap-2.5">
				<div className="min-w-[min(100%,280px)] flex-1">
					<Input
						value={query}
						isClearable
						aria-label={t("sources.installed.filterPlaceholder")}
						placeholder={t("sources.installed.filterPlaceholder")}
						startContent={<MagnifyingGlassIcon className="size-4 text-muted-foreground" />}
						onValueChange={setQuery}
						className="[&_input]:h-10"
					/>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					{/* ponytail: bulk select needs F89; Share needs F88 export IPC. */}
					<Button type="button" variant="outline" size="sm" disabled className="h-10 rounded-full bg-transparent px-3.5">
						{t("sources.installed.select")}
					</Button>
					<Button type="button" variant="outline" size="sm" disabled className="h-10 rounded-full bg-transparent px-3.5">
						<ShareNetworkIcon className="size-4" />
						{t("sources.installed.share")}
					</Button>
					<Button
						type="button"
						variant="outline"
						size="sm"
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

			{rows.length === 0 ? (
				<p className="rounded-2xl border border-dashed border-border px-6 py-10 text-center text-[13.5px] text-muted-foreground">
					{t("sources.installed.noMatch", { count: sources.length })}
				</p>
			) : (
				<ul className="mt-1">
					{rows.map((source) => {
						const orderIndex = orderIds.indexOf(source.id);
						return (
							<SourceRow
								key={source.id}
								source={source}
								index={orderIndex >= 0 ? orderIndex + 1 : 0}
								busy={busyId === source.id || checkingIds.includes(source.id)}
								history={healthById[source.id]}
								testNote={testNotes[source.id] ?? null}
								reorderEnabled={reorderEnabled}
								canMoveUp={reorderEnabled && orderIndex > 0}
								canMoveDown={reorderEnabled && orderIndex >= 0 && orderIndex < orderIds.length - 1}
								onOpen={(): void => onOpen(source.id)}
								onTest={(): void => onTest(source.id)}
								onMoveUp={(): void => onMove(source.id, -1)}
								onMoveDown={(): void => onMove(source.id, 1)}
								onEnabledChange={(enabled: boolean): void => onEnabledChange(source.id, enabled)}
							/>
						);
					})}
				</ul>
			)}

			{sources.length > 1 && (
				<p className="mt-3 text-[12.5px] text-muted-foreground">
					{reorderEnabled ? t("sources.installed.reorderHint") : t("sources.installed.reorderLocked")}
				</p>
			)}
			<LegalNote className="mt-6" />
		</div>
	);
}
