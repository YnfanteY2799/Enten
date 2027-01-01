import { lanesIn, partOfDay, placeDay, type Placed } from "../utils/lanes.ts";
import { dayMark, daysOf, startOfDay } from "@/components/pages/Following/utils/agenda.ts";
import { itemKey, type Found } from "../utils/shown.ts";
import useSize from "@/components/pages/Home/utils/useSize.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import EntryRow from "./EntryRow.tsx";

import type { CalendarItem } from "@/api/Rules/index.ts";
import type { EntryActions } from "./EntryCard.tsx";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type TimelineProps = EntryActions & { mode: Mode; now: number; start: number; items: ReadonlyArray<CalendarItem>; found: Found };

/** Pixels. The hours begin after the name of the day, and the last of them leaves room for a card. */
const NAME = 92;
const EDGE = 12;
const GAP = 6;
const CARD = { width: 212, height: 68 } as const;
const DENSE = { width: 184, height: 42 } as const;
/** With more than this under each other the cards get smaller, since a whole season has many at the same hour. */
const LANES = 3;
/** Narrower than this the hours have no room, and the days go under each other. */
const WIDE = 760;

const HOURS = Array.from({ length: 25 }, (_, hour) => hour);

/**
 * A week on the hours of the day: a row for each day, each card where its hour is, and a line where now is.
 *
 * Trap: the place of a card is the clock on the wall, so a day with 23 or 25 hours is as wide as the others.
 *
 * @example
 * ```tsx
 * <Timeline mode="anime" now={now} start={start} items={items} found={found} follow={follow} onOpen={open} opening={opening} />
 * ```
 */
export default function Timeline({ mode, now, start, items, found, ...actions }: TimelineProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const [ref, { width }] = useSize<HTMLDivElement>();

	// Constants
	const today = startOfDay(now);
	const isWide = width >= WIDE;
	const days = daysOf(items, start);
	const roomy = days.map((day) => placeDay(day.items, width - NAME - CARD.width - EDGE, CARD.width + GAP));
	const dense = roomy.some((placed) => lanesIn(placed) > LANES);
	const card = dense ? DENSE : CARD;
	const axis = width - NAME - card.width - EDGE;
	const rows = dense ? days.map((day) => placeDay(day.items, axis, card.width + GAP)) : roomy;
	const every = axis >= 560 ? 3 : 6;

	// Functions
	function renderCard(item: CalendarItem): ReactNode {
		return <EntryRow {...actions} mode={mode} now={now} item={item} found={found} dense={isWide && dense} />;
	}

	function renderPlaced({ item, x, lane }: Placed): ReactNode {
		return (
			<li key={itemKey(item)} style={{ left: NAME + x, top: GAP + lane * (card.height + GAP), width: card.width }} className="absolute">
				{renderCard(item)}
			</li>
		);
	}

	return (
		<div ref={ref} data-timeline className="relative overflow-hidden rounded-3xl border border-border/60 bg-card/60 dark:bg-card/45">
			{isWide && (
				<div aria-hidden>
					<div
						style={{ left: NAME, width: axis + 1, backgroundSize: `${String(axis / 24)}px 100%` }}
						className="pointer-events-none absolute top-9 bottom-0 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px)] opacity-50"
					/>
					<div className="relative h-9 border-b border-border/60 text-[12px] text-muted-foreground tabular-nums">
						{HOURS.filter((hour) => hour % every === 0).map((hour) => (
							<span key={hour} style={{ left: NAME + (hour / 24) * axis }} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2">
								{intl.formatTime(new Date(2000, 0, 1, hour), { hour: "2-digit", minute: "2-digit" })}
							</span>
						))}
					</div>
				</div>
			)}
			<ol className="relative m-0 list-none p-0">
				{days.map(({ start: at, items: entries }, index) => {
					const isToday = at === today;
					const placed = rows[index] ?? [];
					return (
						<li
							key={at}
							aria-current={isToday ? "date" : undefined}
							style={isWide ? { height: GAP + lanesIn(placed) * (card.height + GAP), minHeight: CARD.height + 2 * GAP } : undefined}
							className={cn(
								"relative border-b border-border/60 last:border-b-0",
								isToday && "bg-primary/8",
								!isWide && "flex flex-col gap-3 p-4",
								!isWide && entries.length === 0 && !isToday && "hidden",
							)}
						>
							<h3 className={cn("flex items-center gap-2.5", isWide && "h-20 pl-4", isToday && "text-primary")}>
								<span aria-hidden className={cn("font-heading text-[22px] leading-none font-bold", !isToday && "text-foreground/75")}>
									{dayMark(at)}
								</span>
								<span className={cn("leading-tight", !isWide && "flex items-baseline gap-2")}>
									<span className="block text-[13px] font-semibold first-letter:uppercase">{intl.formatDate(at, { weekday: "short" })}</span>
									<span className={cn("block text-[12.5px] tabular-nums", !isToday && "text-muted-foreground")}>{intl.formatDate(at, { day: "numeric" })}</span>
								</span>
							</h3>
							{isWide && isToday && (
								<span
									aria-hidden
									style={{ left: NAME + partOfDay(now) * axis }}
									className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-primary"
								>
									<span className="absolute top-0 left-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-4 ring-primary/25" />
									<span className="absolute bottom-1 left-1.5 rounded-md bg-primary px-1.5 py-0.5 text-[11px] leading-none font-semibold text-primary-foreground">
										{t("calendar.timeline.now")}
									</span>
								</span>
							)}
							{entries.length === 0 ? (
								<p className={cn(isWide ? "sr-only" : "text-[13px] text-muted-foreground")}>{t("following.week.nothing", { mode })}</p>
							) : (
								<ul className={cn("m-0 list-none p-0", !isWide && "grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-2")}>
									{isWide ? placed.map(renderPlaced) : entries.map((item) => <li key={itemKey(item)}>{renderCard(item)}</li>)}
								</ul>
							)}
						</li>
					);
				})}
			</ol>
		</div>
	);
}
