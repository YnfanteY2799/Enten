import { hourText, isLate, tagOf } from "@/components/pages/Following/utils/agenda.ts";
import { isFinale, outOf, wasFound, type Found } from "../utils/shown.ts";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import EntryState from "./EntryState.tsx";
import FollowMark from "./FollowMark.tsx";
import SeriesLink from "./SeriesLink.tsx";

import type { CalendarItem } from "@/api/Rules/index.ts";
import type { EntryActions } from "./EntryCard.tsx";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type EntryRowProps = EntryActions & {
	mode: Mode;
	now: number;
	item: CalendarItem;
	found: Found;
	/** Two lines instead of three, for a day with many. */
	dense?: boolean;
	className?: string;
};

/**
 * A small cover with the title, the hour and how far along it is beside it. *Follow* comes with the pointer or the keyboard, and is always
 * there on a screen that is touched.
 *
 * @example
 * ```tsx
 * <EntryRow mode="anime" now={now} item={item} found={found} follow={follow} onOpen={open} opening={opening} />
 * ```
 */
export default function EntryRow({ mode, now, item, found, dense = false, className, follow, onOpen, opening }: EntryRowProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { t } = words;
	const { series, next, state, followed } = item;
	const isOver = next.at <= now && !isLate(next, now) && state !== "waiting";
	const mark = <EntryState mode={mode} now={now} item={item} found={wasFound(item, found)} bare={dense} />;
	const facts = [isLate(next, now) ? null : hourText(next, words, now), outOf(tagOf(next, mode), item)].filter(Boolean).join(" · ");

	return (
		<article data-entry={series.title} className={cn("group/row relative min-w-0", dense ? "h-10.5" : "h-17", className)}>
			<SeriesLink
				series={series}
				onOpen={onOpen}
				opening={opening}
				className={cn(
					"flex size-full items-center border border-border/70 bg-card transition-colors hover:border-foreground/30",
					dense ? "gap-2 rounded-[12px] px-1" : "gap-2.5 rounded-[16px] px-1.5",
				)}
			>
				<ShelfPicture item={series} className={cn("shrink-0", dense ? "h-8 w-6 rounded-[7px]" : "h-14 w-10 rounded-[11px]", isOver && "opacity-75")} />
				<span className="min-w-0 flex-1 pr-1.5">
					<span className={cn("block truncate leading-tight font-semibold", dense ? "text-[12.5px]" : "text-[13px]")}>{series.title}</span>
					<span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] leading-tight text-foreground/75 tabular-nums">
						<span className="shrink-0">{facts}</span>
						{isFinale(item) && <span className="truncate font-medium text-primary">{t("calendar.finale")}</span>}
						{dense && next.at <= now && mark}
					</span>
					{!dense && <span className="mt-0.5 flex min-w-0 text-[12px] leading-tight text-foreground/75 tabular-nums">{mark}</span>}
				</span>
			</SeriesLink>
			<FollowMark
				series={series}
				followed={followed}
				opening={follow.opening}
				onClick={(): void => follow.edit(series, next)}
				className={cn(
					"absolute top-1/2 right-1.5 -translate-y-1/2 opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
					dense && "size-7",
				)}
			/>
		</article>
	);
}
