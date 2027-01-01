import { hourText, isLate, tagOf } from "@/components/pages/Following/utils/agenda.ts";
import { isFinale, outOf, wasFound } from "../utils/shown.ts";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import EntryState from "./EntryState.tsx";
import EntryTools from "./EntryTools.tsx";
import SeriesLink from "./SeriesLink.tsx";

import type { CalendarItem } from "@/api/Rules/index.ts";
import type { EntryActions } from "./EntryCard.tsx";
import type { ReactNode } from "react";

type EntryRowProps = EntryActions & {
	item: CalendarItem;
	/** Two lines instead of three, for a day with many. */
	dense?: boolean;
	/**
	 * The buttons stand on the top edge and come with the pointer or the keyboard, for where the cards are close together. On a screen that is
	 * touched they are always there. Without it they are beside the words.
	 */
	floats?: boolean;
};

/**
 * A small cover with the title, the hour and how far along it is beside it, and its buttons.
 *
 * @example
 * ```tsx
 * <EntryRow {...actions} item={item} />
 * ```
 */
export default function EntryRow({ item, dense = false, floats = false, onOpen, opening, ...work }: EntryRowProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { t } = words;
	const { mode, now, found } = work;
	const { series, next, state, followed } = item;
	const isOver = next.at <= now && !isLate(next, now) && state !== "waiting";
	const mark = <EntryState mode={mode} now={now} item={item} found={wasFound(item, found)} bare={dense} />;
	const facts = [isLate(next, now) ? null : hourText(next, words, now), outOf(tagOf(next, mode), item)].filter(Boolean).join(" · ");

	return (
		<article
			data-entry={series.title}
			className={cn(
				"group/row relative flex min-w-0 items-center border border-border/70 bg-card transition-colors hover:border-foreground/30",
				dense ? "h-10.5 rounded-[12px]" : "h-17 rounded-[16px]",
			)}
		>
			<SeriesLink
				series={series}
				onOpen={onOpen}
				opening={opening}
				className={cn("flex h-full min-w-0 flex-1 items-center rounded-[inherit]", dense ? "gap-2 px-1" : "gap-2.5 px-1.5")}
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
			<EntryTools
				{...work}
				series={series}
				item={item}
				followed={followed}
				className={
					floats
						? "pointer-events-none absolute -top-3 right-1.5 opacity-0 transition-opacity group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100"
						: "mr-2 shrink-0 flex-nowrap"
				}
			/>
		</article>
	);
}
