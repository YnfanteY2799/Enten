import { dayLabel, itemKey, itemTime } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { ROW_PAPER } from "../utils/looks.ts";
import { Arrive } from "./Entrance.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

/** Where an item stands against the clock: `next` is the first one still to come. */
export type Moment = { at: number | null; out: boolean; next: boolean };

type TimelineProps = {
	items: ReadonlyArray<HomeBlockItem>;
	/** As a feed reads: the newest on top. Today's hours run the other way. */
	newestFirst?: boolean;
	children: (item: HomeBlockItem, moment: Moment) => ReactNode;
};

/**
 * Items down the hours: what is out already is filled in on the line, what is still to come is a ring. The first of each day names it over
 * its time, unless they are all from today. What has no time comes last.
 *
 * @example
 * ```tsx
 * <Timeline items={items} newestFirst>{(item) => <SeriesMoment mode="anime" item={item} />}</Timeline>
 * ```
 */
export default function Timeline({ items, newestFirst = false, children }: TimelineProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const now = Date.now();
	const today = new Date(now).toDateString();
	const turn = newestFirst ? -1 : 1;
	const dated = items
		.flatMap((item) => {
			const at = itemTime(item);
			return at === null ? [] : [{ item, at }];
		})
		.sort((a, b) => (a.at - b.at) * turn);
	const rows = [...dated, ...items.filter((item) => itemTime(item) === null).map((item) => ({ item, at: null }))];
	const next = dated.reduce<number | null>((soonest, { at }) => (at > now && (soonest === null || at < soonest) ? at : soonest), null);
	const dayOf = (at: number | null | undefined): string | null => (at ? new Date(at).toDateString() : null);
	const named = rows.some(({ at }) => dayOf(at) !== today);

	return (
		<ol className={cn(ROW_PAPER, "m-0 list-none py-2.5")}>
			{rows.map(({ item, at }, index) => {
				const out = at === null || at <= now;
				const opens = named && (index === 0 || dayOf(rows[index - 1]?.at) !== dayOf(at));
				return (
					<Arrive
						key={itemKey(item)}
						className={cn(
							"grid items-stretch gap-x-3 @max-md:gap-x-2",
							named ? "grid-cols-[5rem_0.75rem_minmax(0,1fr)]" : "grid-cols-[4rem_0.75rem_minmax(0,1fr)]",
						)}
					>
						<span className="flex flex-col justify-center text-right whitespace-nowrap">
							{opens && (
								<span className="text-[12.5px] font-semibold text-foreground first-letter:uppercase">
									{at === null ? t("home.timeline.undated") : dayLabel(at, intl, now)}
								</span>
							)}
							{at !== null && (
								<time
									dateTime={new Date(at).toISOString()}
									className={cn(
										"tabular-nums",
										named ? "text-[12.5px]" : "text-[14px] font-semibold",
										out || named ? "text-muted-foreground" : "text-foreground",
									)}
								>
									{intl.formatTime(at, { hour: "2-digit", minute: "2-digit" })}
								</time>
							)}
						</span>
						<span aria-hidden className="relative grid place-items-center">
							<span
								className={cn(
									"absolute inset-x-0 mx-auto w-px bg-border",
									index === 0 ? "top-1/2" : "top-0",
									index === rows.length - 1 ? "bottom-1/2" : "bottom-0",
								)}
							/>
							<span className={cn("relative size-2.5 rounded-full", out ? "bg-primary" : "bg-card ring-2 ring-primary ring-inset")} />
						</span>
						<div className="@container min-w-0">{children(item, { at, out, next: at !== null && at === next })}</div>
					</Arrive>
				);
			})}
		</ol>
	);
}
