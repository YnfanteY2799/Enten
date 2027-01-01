import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import StarScore from "@/components/pages/Library/parts/StarScore.tsx";
import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import { BookmarkSimpleIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import SeriesLink from "./SeriesLink.tsx";
import { Link } from "react-router";

import type { Outcome, RecapRow as Row } from "../utils/useRecap.ts";
import type { SeasonSeries, SeriesCard } from "@/api/Search/index.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type RecapRowProps = {
	row: Row;
	onScore: (item: LibraryItem, score: number | null) => void;
	onPlan: (series: SeasonSeries) => void;
	/** It is on its way to the plan. */
	planning: boolean;
	onOpen: (series: SeriesCard) => void;
	opening: string | null;
};

const TONES: Record<Outcome, string> = {
	finished: "bg-emerald-600/14 text-emerald-800 dark:text-emerald-300",
	current: "bg-primary/14 text-foreground",
	behind: "bg-amber-500/14 text-amber-800 dark:text-amber-300",
	paused: "bg-foreground/8 text-foreground",
	dropped: "bg-destructive/12 text-foreground",
	notStarted: "bg-foreground/8 text-foreground",
	notAdded: "bg-foreground/8 text-foreground",
};

const NAME = "truncate text-[14.5px] leading-6 font-semibold hover:underline hover:underline-offset-4";

/**
 * A series of the recap: what was planned, how far it came, and how it ended. What is finished can be rated here, and what was kept and never
 * came to the library can still go to the plan.
 *
 * @example
 * ```tsx
 * <RecapRow row={row} onScore={edits.setScore} onPlan={follow.plan} planning={false} onOpen={open} opening={opening} />
 * ```
 */
export default function RecapRow({ row, onScore, onPlan, planning, onOpen, opening }: RecapRowProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { item, series, pick, outcome, behind } = row;
	const { title } = item ?? series;
	const far = item && item.done > 0 && `${intl.formatNumber(item.done)}${item.totalUnits ? `/${intl.formatNumber(item.totalUnits)}` : ""}`;
	const line = [t("recap.planned", { pick: pick ?? "none" }), far].filter(Boolean).join(" · ");

	return (
		<li data-outcome={outcome} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border/60 py-3 last:border-b-0">
			<ShelfPicture item={item ?? series} className="h-14 w-10 shrink-0 rounded-lg" />
			<div className="grid min-w-36 flex-1 justify-items-start">
				{item ? (
					<Link to={seriesPath(item.seriesId)} title={title} className={cn(FOCUS_RING, NAME, "max-w-full rounded-md")}>
						{title}
					</Link>
				) : (
					<SeriesLink series={series} onOpen={onOpen} opening={opening} className={cn(NAME, "max-w-full rounded-md")}>
						{title}
					</SeriesLink>
				)}
				<p className="mt-0.5 text-[12.5px] text-muted-foreground tabular-nums">{line}</p>
			</div>
			<span className={cn("rounded-full px-2.5 py-1 text-[12.5px] leading-none font-semibold whitespace-nowrap tabular-nums", TONES[outcome])}>
				{t(`recap.outcome.${outcome}`, { behind, done: item?.done ?? 0 })}
			</span>
			<div className="flex w-36 justify-end empty:hidden @3xl:empty:flex">
				{item && outcome === "finished" && (
					<StarScore plain title={title} score={item.score} onChange={(score): void => onScore(item, score)} className="w-full" />
				)}
				{series && (
					<button
						type="button"
						aria-busy={planning}
						onClick={(): void => onPlan(series)}
						className={cn(
							FOCUS_RING,
							"inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border/70 px-3.5 text-[13px] font-semibold transition-colors hover:bg-foreground/5 aria-busy:cursor-progress aria-busy:opacity-70",
						)}
					>
						<BookmarkSimpleIcon aria-hidden weight="bold" className="size-4" />
						{t("recap.plan")}
					</button>
				)}
			</div>
		</li>
	);
}
