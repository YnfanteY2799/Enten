import { dayMark, daysOf, startOfDay, type AgendaDay } from "@/components/pages/Following/utils/agenda.ts";
import { isFinale, itemKey, monthStart, type Found } from "../utils/shown.ts";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import EntryRow from "./EntryRow.tsx";

import type { CalendarItem } from "@/api/Rules/index.ts";
import type { EntryActions } from "./EntryCard.tsx";
import type { Mode } from "@/types/common.ts";

type MonthGridProps = EntryActions & {
	mode: Mode;
	now: number;
	/** Midnight of its first day. */
	start: number;
	items: ReadonlyArray<CalendarItem>;
	found: Found;
};

/** How many covers a day shows, a finale before the others. The rest is counted. */
const COVERS = 3;

/**
 * A month with the covers of each day, Monday first, and the day that was pressed beside it. It begins with today, or with the first day that
 * has something. Give it the month as its `key`, so another one begins anew.
 *
 * @example
 * ```tsx
 * <MonthGrid key={start} mode="anime" now={now} start={start} items={items} found={found} follow={follow} onOpen={open} opening={opening} />
 * ```
 */
export default function MonthGrid({ mode, now, start, items, found, ...actions }: MonthGridProps): ReactNode {
	// State
	const [picked, setPicked] = useState<number | null>(null);

	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const today = startOfDay(now);
	const count = new Date(startOfDay(monthStart(start, 1), -1)).getDate();
	const days = daysOf(items, start, count);
	const before = (new Date(start).getDay() + 6) % 7;
	const first = days.find((day) => day.start === today) ?? days.find((day) => day.items.length > 0) ?? days[0];
	const open = days.find((day) => day.start === picked) ?? first;

	// Functions
	function renderDay({ start: at, items: entries }: AgendaDay, index: number): ReactNode {
		const isToday = at === today;
		const rest = entries.length - COVERS;
		const covers = [...entries].sort((a, b) => Number(isFinale(b)) - Number(isFinale(a))).slice(0, COVERS);
		const name = intl.formatDate(at, { weekday: "long", day: "numeric", month: "long" });
		return (
			<li key={at} aria-current={isToday ? "date" : undefined} style={index === 0 ? { gridColumnStart: before + 1 } : undefined} className="min-w-0">
				<button
					type="button"
					aria-pressed={open?.start === at}
					onClick={(): void => setPicked(at)}
					aria-label={`${name}: ${t("calendar.day.count", { mode, count: entries.length })}`}
					className={cn(
						FOCUS_RING,
						"flex h-full min-h-27 w-full cursor-pointer flex-col gap-1.5 rounded-[14px] p-2 text-left transition-colors ring-inset hover:bg-foreground/5 aria-pressed:ring-2 aria-pressed:ring-primary/60 @max-2xl:min-h-16 @max-2xl:items-center",
						isToday && "bg-primary/8",
					)}
				>
					<span
						className={cn(
							"grid h-5.5 min-w-5.5 place-items-center self-start rounded-full text-[12.5px] font-medium tabular-nums @max-2xl:self-center",
							isToday ? "bg-primary px-1 text-primary-foreground" : entries.length > 0 ? "text-foreground" : "text-muted-foreground",
						)}
					>
						{intl.formatDate(at, { day: "numeric" })}
					</span>
					{entries.length > 0 && (
						<>
							<span aria-hidden className="flex items-end @max-2xl:hidden">
								{covers.map((item) => (
									<ShelfPicture
										item={item.series}
										key={itemKey(item)}
										className={cn("h-16 w-11 shrink-0 rounded-[9px] ring-2 not-first:-ml-6", isFinale(item) ? "z-1 ring-primary" : "ring-card")}
									/>
								))}
								{rest > 0 && <span className="ml-1 text-[12px] font-semibold text-foreground/75 tabular-nums">+{rest}</span>}
							</span>
							<span aria-hidden className="text-[12.5px] font-semibold text-primary tabular-nums @2xl:hidden">
								{entries.length}
							</span>
						</>
					)}
				</button>
			</li>
		);
	}

	return (
		<div data-month className="@container">
			<div className="grid items-start gap-5 @6xl:grid-cols-[minmax(0,1fr)_20rem]">
				<div className="rounded-3xl border border-border/60 bg-card/60 p-2 dark:bg-card/45">
					<div aria-hidden className="grid grid-cols-7 gap-1 px-2 pt-1 pb-2 text-[12.5px] font-semibold text-foreground/75">
						{Array.from({ length: 7 }, (_, index) => startOfDay(start, index - before)).map((at) => (
							<span key={at} className="flex items-baseline gap-1.5 @max-2xl:justify-center">
								<span className="font-heading text-[15px] font-bold">{dayMark(at)}</span>
								<span className="first-letter:uppercase @max-2xl:hidden">{intl.formatDate(at, { weekday: "short" })}</span>
							</span>
						))}
					</div>
					<ol className="m-0 grid list-none grid-cols-7 gap-1 p-0">{days.map(renderDay)}</ol>
					{items.some(isFinale) && (
						<p className="flex items-center gap-2 px-2 pt-2 pb-1 text-[12.5px] text-muted-foreground @max-2xl:hidden">
							<span aria-hidden className="size-2.5 rounded-full ring-2 ring-primary" />
							{t("calendar.finale")}
						</p>
					)}
				</div>
				{open && (
					<section data-month-day aria-live="polite" aria-labelledby="calendar-day" className="min-w-0">
						<h3 id="calendar-day" className="flex items-baseline gap-2.5 font-heading text-[19px] font-bold">
							<span aria-hidden className="text-[22px] leading-none text-primary">
								{dayMark(open.start)}
							</span>
							<span className="first-letter:uppercase">{intl.formatDate(open.start, { weekday: "long", day: "numeric", month: "long" })}</span>
						</h3>
						{open.items.length > 0 ? (
							<ul className="m-0 mt-3 grid list-none grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-2 p-0">
								{open.items.map((item) => (
									<li key={itemKey(item)} className="min-w-0">
										<EntryRow {...actions} mode={mode} now={now} item={item} found={found} />
									</li>
								))}
							</ul>
						) : (
							<p className="mt-3 text-[13.5px] text-muted-foreground">{t("following.week.nothing", { mode })}</p>
						)}
					</section>
				)}
			</div>
		</div>
	);
}
