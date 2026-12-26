import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitLabel } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { CARD } from "./card.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/** Numbers on the card, and how many of them are behind where you are. */
const SHOWN = 12;
const BEHIND = 6;

/**
 * *Mark watched up to here* (F163): a few numbers around where you are. One press marks it and everything before it, with an undo.
 *
 * @example
 * ```tsx
 * <MarkUpto page={page} />
 * ```
 */
export default function MarkUpto({ page }: { page: SeriesPageModel }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { units, markUpto, detail } = page;
	const { mode } = detail;
	const out = units.filter((unit) => unit.state !== "upcoming");
	const last = out.reduce((found, unit, index) => (unit.state === "watched" ? index : found), -1);
	const start = Math.max(0, Math.min(last + 1 - BEHIND, out.length - SHOWN));
	const shown = out.slice(start, start + SHOWN);
	if (out.length < 2) return null;

	return (
		<section aria-labelledby="series-upto" className={cn(CARD, "@container p-4")}>
			<p className="text-[14px] text-muted-foreground">
				<strong id="series-upto" className="font-semibold text-foreground">
					{t("series.upto", { mode })}
				</strong>
				{" · "}
				{t("series.upto.hint")}
			</p>
			<div className="mt-2.5 grid grid-cols-6 gap-1.5 @lg:grid-cols-12">
				{shown.map((unit) => {
					const watched = unit.state === "watched";
					const label = unitLabel(unit, t);
					return (
						<button
							key={unit.id}
							type="button"
							aria-disabled={watched}
							aria-label={t(watched ? "series.upto.watched" : "series.upto.mark", { mode, unit: label })}
							onClick={(): void => {
								if (!watched) markUpto(unit);
							}}
							className={cn(
								FOCUS_RING,
								"h-9 min-w-0 rounded-[14px] px-1 text-[14px] font-semibold tabular-nums transition-colors",
								watched ? "cursor-default bg-primary text-primary-foreground" : "bg-foreground/8 hover:bg-foreground/15",
							)}
						>
							{unit.number}
						</button>
					);
				})}
			</div>
		</section>
	);
}
