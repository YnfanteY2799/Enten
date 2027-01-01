import { DAY, dayMark, daysOf, hourText, releasesPath, startOfDay, tagOf, weekStart, type AgendaDay } from "../utils/agenda.ts";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { m, useReducedMotion } from "motion/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import StateMark from "./StateMark.tsx";
import { Link } from "react-router";

import type { CalendarItem } from "@/api/Rules/index.ts";
import type { Mode } from "@/types/common.ts";

type WeekInkProps = {
	mode: Mode;
	now: number;
	items: ReadonlyArray<CalendarItem>;
	/** What is new since the last visit, as `<series>:<number>`. */
	fresh: ReadonlySet<string>;
};

/** One stroke across the week, a little uneven like a brush. */
const STROKE = "M0 6 C 120 3, 210 9, 330 6 S 560 3, 690 7 S 880 4, 1000 6";

/** Where `now` is in the week, from 0 to 1. Each day is as wide as the others, whatever the clock does in it. */
function placeOf(now: number, start: number): number {
	const day = Math.round((startOfDay(now) - start) / DAY);
	return Math.min(1, Math.max(0, (day + (now - startOfDay(now)) / (startOfDay(now, 1) - startOfDay(now))) / 7));
}

function Entry({ mode, now, item, isNew }: { mode: Mode; now: number; item: CalendarItem; isNew: boolean }): ReactNode {
	const { series, next, state } = item;

	// Hooks
	const words = useIntl();
	const { t } = words;

	return (
		<Link
			title={series.title}
			to={releasesPath(series, next.number)}
			className={cn(FOCUS_RING, "group/entry block overflow-hidden rounded-[16px] bg-card ring-1 ring-foreground/10 @max-3xl:flex")}
		>
			<span className="relative block h-15 overflow-hidden @max-3xl:h-auto @max-3xl:w-24 @max-3xl:shrink-0">
				<ShelfPicture
					wide
					item={series}
					className="size-full transition-transform duration-500 ease-out group-hover/entry:scale-[1.04] motion-reduce:transition-none @max-3xl:absolute @max-3xl:inset-0"
				/>
				{isNew && (
					<span className="absolute top-1.5 right-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10.5px] leading-none font-bold text-primary-foreground uppercase">
						{t("following.new")}
					</span>
				)}
			</span>
			<span className="block min-w-0 p-2.5 pt-2">
				<span className="block text-[12.5px] font-semibold tabular-nums">{hourText(next, words, now)}</span>
				<span className="line-clamp-2 text-[13.5px] leading-snug font-semibold">{series.title}</span>
				<span className="flex min-w-0 flex-wrap items-center gap-x-2 text-[12.5px] text-foreground/80 tabular-nums">
					{tagOf(next, mode)}
					<StateMark mode={mode} state={state} />
				</span>
			</span>
		</Link>
	);
}

/**
 * *This week, in ink*: Monday to Sunday of what is followed, with a stroke of ink that has come as far as now. Pressing a day dims the others.
 * Where there is no room for columns the days go under each other, and the empty ones are left out.
 *
 * @example
 * ```tsx
 * <WeekInk mode="anime" now={now} items={overview.week} fresh={fresh} />
 * ```
 */
export default function WeekInk({ mode, now, items, fresh }: WeekInkProps): ReactNode {
	// State
	const [focus, setFocus] = useState<number | null>(null);

	// Hooks
	const { t, intl } = useIntl();
	const reduced = Boolean(useReducedMotion());

	// Constants
	const start = weekStart(now);
	const today = startOfDay(now);
	const days = daysOf(items, start);
	const place = placeOf(now, start);
	const drawn = `inset(-4px ${String((1 - place) * 100)}% -4px 0)`;

	// Functions
	function renderDay({ start: at, items: entries }: AgendaDay): ReactNode {
		const isToday = at === today;
		return (
			<li
				key={at}
				aria-current={isToday ? "date" : undefined}
				className={cn(
					"flex min-w-0 flex-col rounded-[20px] p-2 transition-opacity duration-300 motion-reduce:transition-none",
					isToday && "bg-primary/8",
					focus !== null && focus !== at && "opacity-40",
					entries.length === 0 && !isToday && "@max-3xl:hidden",
				)}
			>
				<button
					type="button"
					aria-pressed={focus === at}
					onClick={(): void => setFocus(focus === at ? null : at)}
					className={cn(FOCUS_RING, "flex h-9 items-baseline gap-2 rounded-lg px-1 text-left", isToday && "text-primary")}
				>
					<span aria-hidden className={cn("font-heading text-[21px] leading-none font-bold", !isToday && "text-foreground/75")}>
						{dayMark(at)}
					</span>
					<span className="truncate text-[13px] font-semibold first-letter:uppercase">
						{isToday ? intl.formatRelativeTime(0, "day", { numeric: "auto" }) : intl.formatDate(at, { weekday: "short" })}
					</span>
					<span className={cn("ml-auto text-[13px] tabular-nums", !isToday && "text-muted-foreground")}>{intl.formatDate(at, { day: "numeric" })}</span>
				</button>
				{/* The stroke passes here. */}
				<span aria-hidden className="h-5 shrink-0 @max-3xl:hidden" />
				{entries.length > 0 ? (
					<ul className="m-0 flex list-none flex-col gap-2 p-0">
						{entries.map((item) => (
							<li key={`${String(item.series.seriesId)}-${String(item.next.number)}-${String(item.next.at)}`}>
								<Entry mode={mode} now={now} item={item} isNew={fresh.has(`${String(item.series.seriesId)}:${String(item.next.number)}`)} />
							</li>
						))}
					</ul>
				) : (
					<p className="px-1 text-[13px] text-muted-foreground">{t("following.week.nothing", { mode })}</p>
				)}
			</li>
		);
	}

	return (
		<div data-week-ink className="@container relative rounded-[28px] border border-border/60 bg-card/60 p-3 dark:bg-card/45">
			<div aria-hidden className="pointer-events-none absolute inset-x-4 top-13 h-5 @max-3xl:hidden">
				<svg aria-hidden viewBox="0 0 1000 12" preserveAspectRatio="none" className="absolute inset-x-0 top-1 h-3 w-full text-foreground/15">
					<path d={STROKE} fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
				</svg>
				<m.svg
					viewBox="0 0 1000 12"
					preserveAspectRatio="none"
					animate={{ clipPath: drawn }}
					initial={{ clipPath: reduced ? drawn : "inset(-4px 100% -4px 0)" }}
					transition={{ duration: reduced ? 0 : 0.9, ease: MOTION_EASE_OUT, delay: reduced ? 0 : 0.15 }}
					className="absolute inset-x-0 top-1 h-3 w-full text-primary"
				>
					<path d={STROKE} fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
				</m.svg>
				<span style={{ left: `${String(place * 100)}%` }} className="absolute top-0.5 size-3.5 -translate-x-1/2 rounded-full bg-primary ring-3 ring-card" />
			</div>
			<ol className="relative m-0 grid list-none gap-1 p-0 @3xl:min-h-64 @3xl:grid-cols-7">{days.map(renderDay)}</ol>
		</div>
	);
}
