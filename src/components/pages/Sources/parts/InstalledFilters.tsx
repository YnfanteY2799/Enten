import Input from "@/components/ui/animated/form/input/index.tsx";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import HealthDot from "./HealthDot.tsx";

import type { InstalledFilter } from "../utils/index.ts";
import type { ReactNode, RefObject } from "react";

const FILTERS: ReadonlyArray<InstalledFilter> = ["all", "on", "resting", "look"];

type InstalledFiltersProps = {
	query: string;
	filter: InstalledFilter;
	/** How many are installed, and how many of them need a look. */
	total: number;
	lookCount: number;
	onQuery: (next: string) => void;
	onFilter: (next: InstalledFilter) => void;
	/** Around the filter box, for the key that goes to it. */
	boxRef: RefObject<HTMLDivElement | null>;
};

/**
 * Which of the installed sources are listed: the chips, and the box that filters by name.
 *
 * @example
 * ```tsx
 * <InstalledFilters query="" filter="all" total={6} lookCount={1} onQuery={setQuery} onFilter={setFilter} boxRef={filterRef} />
 * ```
 */
export default function InstalledFilters({ query, filter, total, lookCount, onQuery, onFilter, boxRef }: InstalledFiltersProps): ReactNode {
	// Hooks
	const t = useT();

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

	return (
		<div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2.5">
			<fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
				<legend className="sr-only">{t("sources.installed.filterLegend")}</legend>
				{FILTERS.map((chip) => {
					const count = chip === "look" ? lookCount : chip === "all" ? total : undefined;
					const active = filter === chip;
					return (
						<button
							key={chip}
							type="button"
							aria-pressed={active}
							onClick={(): void => onFilter(chip)}
							className={cn(
								"inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[14px] transition-colors",
								active
									? "bg-foreground font-semibold text-background"
									: "font-medium text-foreground/75 ring-1 ring-border hover:bg-foreground/5 hover:text-foreground",
							)}
						>
							{chip === "look" && count !== undefined && count > 0 && <HealthDot tone="failing" />}
							{filterLabel(chip)}
							{count !== undefined && count > 0 && <span className="tabular-nums opacity-75">{count}</span>}
						</button>
					);
				})}
			</fieldset>

			<div ref={boxRef} className="ms-auto w-[min(100%,21rem)] max-md:w-full">
				<Input
					isClearable
					value={query}
					onValueChange={onQuery}
					className="[&_input]:h-10 [&_input]:text-[14px]"
					aria-label={t("sources.installed.filterPlaceholder")}
					placeholder={t("sources.installed.filterPlaceholder")}
					startContent={<MagnifyingGlassIcon className="size-4 text-muted-foreground" />}
				/>
			</div>
		</div>
	);
}
