import FindField from "@/components/pages/Library/parts/FindField.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { UnitPages } from "../utils/useUnitPages.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type UnitFilterProps = Pick<UnitPages, "shows" | "show" | "setShow" | "finds" | "query" | "setQuery" | "total"> & { mode: Mode; all: number };

/**
 * Over the episodes or chapters: only the ones to watch, on this computer, missing, watched or still to come, each with its count, and for a long
 * series a field that finds one by number or title. Nothing when neither would change what is there.
 *
 * @example
 * ```tsx
 * <UnitFilter {...pages} mode="anime" all={units.length} />
 * ```
 */
export default function UnitFilter({ shows, show, setShow, finds, query, setQuery, total, mode, all }: UnitFilterProps): ReactNode {
	// Hooks
	const t = useT();

	if (shows.length === 0 && !finds) return null;

	return (
		<div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
			{shows.length > 0 && (
				<fieldset aria-label={t("series.show")} className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0">
					{[{ value: null, count: all }, ...shows].map(({ value, count }) => {
						const on = value === show;
						return (
							<button
								type="button"
								aria-pressed={on}
								key={value ?? "all"}
								// A second press takes it away again.
								onClick={(): void => setShow(on ? null : value)}
								className={cn(
									FOCUS_RING,
									"inline-flex h-8 items-baseline gap-1.5 rounded-full px-3 text-[13px] leading-8 font-medium whitespace-nowrap transition-[background-color,color,scale] active:scale-96 motion-reduce:transition-none",
									on ? "bg-foreground text-background" : "bg-foreground/6 text-foreground/80 hover:bg-foreground/12 hover:text-foreground",
								)}
							>
								{t(`series.show.${value ?? "all"}`, { mode })}
								<span className="text-[12px] tabular-nums opacity-70">{count}</span>
							</button>
						);
					})}
				</fieldset>
			)}
			{finds && (
				<FindField
					value={query}
					onChange={setQuery}
					label={t("series.find", { mode })}
					className="ms-auto h-9 max-w-64 min-w-36 flex-1 gap-2 pr-1 pl-3.5 [&_button]:size-7 [&_input]:text-[13.5px] [&>svg]:size-4"
				/>
			)}
			<span role="status" className="sr-only">
				{query.trim() !== "" && t("series.find.count", { count: total })}
			</span>
		</div>
	);
}
