import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { decadesOf } from "../../utils/years.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import { useMemo, type ReactNode } from "react";
import Select from "@/components/ui/Select.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ShelfFilter } from "../../utils/filter.ts";

type YearPicksProps = {
	/** What is on the open tab, whatever is filtered: the years to choose from. */
	items: ReadonlyArray<LibraryItem>;
	/** What the other filters leave: the counts. */
	left: ReadonlyArray<LibraryItem>;
	value: ShelfFilter["years"];
	onChange: (years: ShelfFilter["years"]) => void;
};

/** From this many years on, choosing two of them is quicker than pressing each. */
const ENOUGH_FOR_RANGE = 3;

/**
 * The years the library has, each with a cover and how many series, by decade. A press shows that year, or the whole decade; another press takes
 * it off. *From* and *to* are for anything between.
 *
 * With one year there is nothing to choose, and it says so.
 *
 * @example
 * ```tsx
 * <YearPicks items={items} left={filterShelf(items, filter, "years")} value={null} onChange={(years) => onChange({ years })} />
 * ```
 */
export default function YearPicks({ items, left, value, onChange }: YearPicksProps): ReactNode {
	// Hooks
	const t = useT();

	// Memoized Constants
	const decades = useMemo(() => decadesOf(items), [items]);

	// Constants
	const years = decades.flatMap((decade) => decade.years.map(({ year }) => year));
	const last = years[0];
	const first = years[years.length - 1];
	if (first === undefined || last === undefined) return <p className="text-[13.5px] text-muted-foreground">{t("library.facet.noYears")}</p>;
	if (first === last) return <p className="text-[14px] text-muted-foreground">{t("library.year.only", { year: String(first) })}</p>;

	const options = years.map((year) => ({ value: String(year), label: String(year) }));
	// A decade can begin before its first series, so the two lists show the nearest year they have.
	const from = value === null ? first : ([...years].reverse().find((year) => year >= value[0]) ?? last);
	const to = value === null ? last : (years.find((year) => year <= value[1]) ?? first);

	// Functions
	function isExactly(start: number, end: number): boolean {
		return value !== null && value[0] === start && value[1] === end;
	}

	function countOf(start: number, end: number): number {
		return left.filter(({ year }) => year !== null && year >= start && year <= end).length;
	}

	function press(start: number, end: number): void {
		onChange(isExactly(start, end) ? null : [start, end]);
	}

	function between(start: number, end: number): void {
		const ends = [Math.min(start, end), Math.max(start, end)] as const;
		onChange(ends[0] <= first && ends[1] >= last ? null : ends);
	}

	return (
		<div className="flex flex-col gap-3">
			{decades.map(({ from: start, to: end, years: found }) => (
				<div key={start} className="flex items-start gap-3">
					{decades.length > 1 && (
						<button
							type="button"
							data-decade={start}
							onClick={(): void => press(start, end)}
							aria-pressed={isExactly(start, end)}
							aria-label={t("library.year.show", { name: t("library.year.decade", { year: String(start) }), count: countOf(start, end) })}
							className={cn(
								FOCUS_RING,
								"flex h-13 w-24 shrink-0 flex-col justify-center rounded-[14px] px-3 text-left transition-colors",
								isExactly(start, end) ? "bg-primary text-primary-foreground" : "hover:bg-foreground/8",
							)}
						>
							<span className="text-[13.5px] leading-tight font-semibold">{t("library.year.decade", { year: String(start) })}</span>
							<span className={cn("text-[12px] tabular-nums", !isExactly(start, end) && "text-muted-foreground")}>
								{t("library.year.count", { count: countOf(start, end) })}
							</span>
						</button>
					)}
					<div className="flex min-w-0 flex-wrap gap-1.5">
						{found.map(({ year, item }) => {
							const count = countOf(year, year);
							const on = value !== null && year >= value[0] && year <= value[1];
							return (
								<button
									key={year}
									type="button"
									data-year={year}
									aria-pressed={on}
									onClick={(): void => press(year, year)}
									aria-label={t("library.year.show", { name: String(year), count })}
									className={cn(
										FOCUS_RING,
										"flex h-13 items-center gap-2.5 rounded-[14px] border py-1 pr-3.5 pl-1 text-left transition-colors",
										on ? "border-primary bg-primary/12" : "border-border/70 hover:border-foreground/40 hover:bg-foreground/5",
									)}
								>
									<ShelfPicture item={item} className={cn("h-full w-7.5 shrink-0 rounded-[10px]", count === 0 && "opacity-40 grayscale")} />
									<span className="flex flex-col tabular-nums">
										<span className={cn("font-heading text-[17px] leading-tight font-bold", on && "text-primary", count === 0 && "text-muted-foreground")}>
											{year}
										</span>
										<span className="text-[12px] leading-tight text-muted-foreground">{count}</span>
									</span>
								</button>
							);
						})}
					</div>
				</div>
			))}
			{years.length >= ENOUGH_FOR_RANGE && (
				<div className="flex flex-wrap items-center gap-2 text-[13.5px] text-muted-foreground">
					{t("library.year.between")}
					<Select value={String(from)} options={options} ariaLabel={t("library.year.from")} onChange={(year): void => between(Number(year), to)} />
					{t("library.year.and")}
					<Select value={String(to)} options={options} ariaLabel={t("library.year.to")} onChange={(year): void => between(from, Number(year))} />
				</div>
			)}
		</div>
	);
}
