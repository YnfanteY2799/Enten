import { homeBlockDataOptions, type HomeBlock, type HomeBlockItem, type HomeNote } from "@/api/Home/index.ts";
import { CaretLeftIcon, CaretRightIcon, CheckCircleIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { itemPath, unitPath, unitTag } from "../utils/words.ts";
import { isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useEffect, useState, type ReactNode } from "react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { STEP_BUTTON } from "../utils/looks.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import useNow from "../utils/useNow.ts";
import WidgetCard from "./WidgetCard.tsx";
import { Link } from "react-router";
import Cover from "./Cover.tsx";
import type { IntlState } from "@/utils/i18n/types.ts";

const MINUTE = 60_000;
/** How far it turns. Rust sends these days (`days.rs`). */
const BACK = 7;
const AHEAD = 14;
/** Lines on a page. The rest are counted. */
const LINES = 5;
/** From Sunday, as `getDay` counts. */
const KANJI = ["日", "月", "火", "水", "木", "金", "土"];

type Dated = Extract<HomeNote, { kind: "on_air" | "arrived" }>;
type Entry = { item: HomeBlockItem; note: Dated };

/** Midnight, `days` from the day of `at`. By `setDate`: the days a clock changes are longer or shorter. */
function dayFrom(at: number, days = 0): number {
	const day = new Date(at);
	day.setHours(0, 0, 0, 0);
	day.setDate(day.getDate() + days);
	return day.getTime();
}

/** "E5 · Out", "E5 arrived". */
function stateText(note: Dated, now: number, mode: HomeBlock["mode"], t: IntlState["t"]): string {
	const tag = note.unit === null ? null : unitTag(note.unit, mode);
	if (note.kind === "arrived") {
		return tag === null ? t("home.widget.days.arrived", { mode, count: note.count }) : t("home.widget.days.arrivedOne", { unit: tag });
	}
	if (note.here) return [tag, t("home.widget.days.here")].filter(Boolean).join(" · ");
	if (note.at <= now) return [tag, t("home.widget.days.out")].filter(Boolean).join(" · ");
	return [tag, note.expected && t("home.widget.days.expected")].filter(Boolean).join(" · ");
}

/** One line of the page: the hour, the series, and whether it is out, expected or already here. */
function Line({ entry: { item, note }, now, mode }: { entry: Entry; now: number; mode: HomeBlock["mode"] }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const landed = note.kind === "arrived";
	const here = landed || note.here;
	const out = note.at <= now;
	const state = stateText(note, now, mode, t);
	/** What is out and not here is one search away. */
	const to = !here && out && note.unit !== null ? unitPath(item, note.unit) : itemPath(item);
	const Mark = landed ? DownloadSimpleIcon : CheckCircleIcon;

	return (
		<li>
			<Link to={to} className={cn(FOCUS_RING, "group/line flex min-w-0 items-center gap-3 rounded-lg")}>
				<time
					dateTime={new Date(note.at).toISOString()}
					className="min-w-11 shrink-0 text-right text-[12px] whitespace-nowrap text-muted-foreground tabular-nums"
				>
					{intl.formatTime(note.at, { hour: "2-digit", minute: "2-digit" })}
				</time>
				<Cover item={item} className="aspect-2/3 w-7 shrink-0 rounded-(--pic,6px) ring-1 ring-foreground/10" />
				<span className="min-w-0 flex-1">
					<span title={item.title} className="block truncate text-[13.5px] font-semibold text-foreground underline-offset-4 group-hover/line:underline">
						{item.title}
					</span>
					<span className="block truncate text-[12px] text-muted-foreground tabular-nums">{state}</span>
				</span>
				{here && <Mark aria-hidden weight="duotone" className="size-4.5 shrink-0 text-primary" />}
			</Link>
		</li>
	);
}

/** What is out and what landed, by the day it did. */
function entriesByDay(items: ReadonlyArray<HomeBlockItem>): ReadonlyMap<number, Array<Entry>> {
	const byDay = new Map<number, Array<Entry>>();
	for (const item of items) {
		const { note } = item;
		if (note?.kind !== "on_air" && note?.kind !== "arrived") continue;
		const key = dayFrom(note.at);
		byDay.set(key, [...(byDay.get(key) ?? []), { item, note }]);
	}
	return byDay;
}

const JUMP = cn(FOCUS_RING, "cursor-pointer rounded-sm font-medium text-foreground underline-offset-4 hover:underline");

type DayFootProps = {
	entries: ReadonlyArray<Entry>;
	isToday: boolean;
	/** The next day with something on it. */
	next: number | undefined;
	onToday: () => void;
	onGo: (day: number) => void;
};

/** How many more there are, the way back to today, and from an empty day to the next one that is not. */
function DayFoot({ entries, isToday, next, onToday, onGo }: DayFootProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	return (
		<div data-looks className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground">
			{entries.length > LINES && <span>{t("home.widget.days.more", { count: entries.length - LINES })}</span>}
			{!isToday && (
				<button type="button" onClick={onToday} className={JUMP}>
					{t("home.widget.days.today")}
				</button>
			)}
			{entries.length === 0 && next !== undefined && (
				<button type="button" onClick={(): void => onGo(next)} className={JUMP}>
					{t("home.widget.days.jump", { day: intl.formatDate(next, { weekday: "long", day: "numeric", month: "long" }) })}
				</button>
			)}
		</div>
	);
}

/**
 * A tear-off calendar: one day on each page, with what comes out of your series and what landed on this computer. The week under it shows
 * which days have something, and goes to any of them.
 *
 * AniList only gives the next date, so the days after it are the weekly rhythm and say *Expected* (`days.rs`).
 *
 * @example
 * ```tsx
 * <WidgetDays block={block} />
 * ```
 */
export default function WidgetDays({ block }: { block: HomeBlock }): ReactNode {
	// Props
	const { id, mode } = block;

	// State
	/** The page it is open on. Without one it is today, also after midnight. */
	const [open, setOpen] = useState<number | null>(null);
	const [turned, setTurned] = useState<-1 | 1>(1);

	// Hooks
	const { t, intl } = useIntl();
	const now = useNow(MINUTE);
	const client = useQueryClient();
	const reduced = Boolean(useReducedMotion());
	const options = homeBlockDataOptions(mode, id);
	const { data } = useQuery({ ...options, enabled: isTauriRuntime() });
	const again = (): void => void client.invalidateQueries({ queryKey: options.queryKey });
	useTauriEvent("enten:library-changed", again);
	useTauriEvent("enten:torrent-event", again);

	// Constants
	const today = dayFrom(now);
	const first = dayFrom(now, -BACK);
	const last = dayFrom(now, AHEAD);
	const day = open === null ? today : Math.min(last, Math.max(first, open));
	const date = new Date(day);
	const sunday = date.getDay() === 0;
	const byDay = entriesByDay(data?.items ?? []);
	const entries = byDay.get(day) ?? [];
	/** Seven days with the open one in the middle, without going past either end. */
	const from = Math.max(first, Math.min(dayFrom(day, -3), dayFrom(now, AHEAD - 6)));
	const strip = Array.from({ length: 7 }, (_, index) => dayFrom(from, index));
	const next = [...byDay.keys()].filter((key) => key > day && key <= last).sort((a, b) => a - b)[0];
	const old = data !== undefined && data.fetchedAt < today;

	// Effects
	useEffect(() => {
		// Midnight passed while Home was open: the days it was asked for are not these.
		if (old) void client.invalidateQueries({ queryKey: options.queryKey });
	}, [old, client, options.queryKey]);

	// Functions
	function go(to: number): void {
		if (to === day) return;
		setTurned(to > day ? 1 : -1);
		setOpen(to === today ? null : to);
	}

	const label = (at: number): string => intl.formatDate(at, { weekday: "long", day: "numeric", month: "long" });

	return (
		<WidgetCard block={block} className="gap-4">
			<div className="flex flex-1 flex-col gap-4 @xl:flex-row @xl:gap-7">
				<div data-looks className="flex shrink-0 flex-col gap-3 @xl:w-78">
					<div className="flex items-center gap-2">
						<button
							type="button"
							disabled={day <= first}
							title={t("home.widget.days.back")}
							aria-label={t("home.widget.days.back")}
							onClick={(): void => go(dayFrom(day, -1))}
							className={STEP_BUTTON}
						>
							<CaretLeftIcon aria-hidden weight="bold" className="size-3.5" />
						</button>
						<div className="min-w-0 flex-1 [perspective:900px]">
							{/* Its own: the one around the page keeps what is in it from coming in. */}
							<AnimatePresence initial={false} mode="popLayout">
								<m.div
									key={day}
									// The page before is torn off from the top; going back lays one over it.
									initial={reduced ? { opacity: 0 } : { opacity: 0, rotateX: turned * -38, y: turned * 10 }}
									animate={{ opacity: 1, rotateX: 0, y: 0 }}
									exit={{ opacity: 0, transition: { duration: 0.12 } }}
									transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
									style={{ transformOrigin: "top" }}
									className="flex items-center justify-center gap-4"
								>
									<time
										dateTime={`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`}
										aria-live="polite"
										className={cn("font-heading text-[clamp(4rem,24cqw,5.75rem)] leading-[0.95] font-bold tabular-nums", sunday && "text-primary")}
									>
										<span aria-hidden>{date.getDate()}</span>
										<span className="sr-only">{label(day)}</span>
									</time>
									<span aria-hidden className="flex min-w-0 flex-col gap-0.5">
										<span className={cn("font-heading text-[26px] leading-none font-bold", sunday ? "text-primary" : "text-foreground/85")}>
											{KANJI[date.getDay()]}
										</span>
										<span className="truncate text-[13px] font-semibold text-foreground first-letter:uppercase">
											{intl.formatDate(day, { weekday: "long" })}
										</span>
										<span className="truncate text-[12.5px] text-muted-foreground first-letter:uppercase">{intl.formatDate(day, { month: "long" })}</span>
									</span>
								</m.div>
							</AnimatePresence>
						</div>
						<button
							type="button"
							disabled={day >= last}
							title={t("home.widget.days.on")}
							aria-label={t("home.widget.days.on")}
							onClick={(): void => go(dayFrom(day, 1))}
							className={STEP_BUTTON}
						>
							<CaretRightIcon aria-hidden weight="bold" className="size-3.5" />
						</button>
					</div>
					<ul aria-label={t("home.widget.days.week")} className="m-0 grid list-none grid-cols-7 gap-0.5 border-t border-dashed border-foreground/20 p-0 pt-3">
						{strip.map((one) => {
							const found = byDay.get(one) ?? [];
							const lit = one === day;
							return (
								<li key={one}>
									<button
										type="button"
										aria-current={lit ? "date" : undefined}
										aria-label={t("home.widget.days.count", { day: label(one), count: found.length })}
										onClick={(): void => go(one)}
										className={cn(
											FOCUS_RING,
											"flex w-full cursor-pointer flex-col items-center gap-0.5 rounded-lg pt-1.5 pb-2 tabular-nums transition-colors",
											lit ? "bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-foreground/6 hover:text-foreground",
										)}
									>
										<span aria-hidden className="text-[11px]">
											{intl.formatDate(one, { weekday: "narrow" })}
										</span>
										<span className={cn("text-[13px] font-semibold", one === today && "text-primary")}>{new Date(one).getDate()}</span>
										<span aria-hidden className="flex h-1.5 gap-0.5">
											{found.slice(0, 3).map(({ item, note }) => (
												<span
													key={`${item.seriesId} ${note.kind}`}
													className={cn("size-1.5 rounded-full border border-primary", (note.kind === "arrived" || note.at <= now) && "bg-primary")}
												/>
											))}
										</span>
									</button>
								</li>
							);
						})}
					</ul>
				</div>
				<div className="flex min-w-0 flex-1 flex-col gap-3 @xl:border-l @xl:border-foreground/10 @xl:pl-7">
					{entries.length > 0 ? (
						<ul className="m-0 flex list-none flex-col gap-2.5 p-0">
							{entries.slice(0, LINES).map((entry) => (
								<Line key={`${entry.item.seriesId} ${entry.note.kind} ${entry.note.at}`} entry={entry} now={now} mode={mode} />
							))}
						</ul>
					) : (
						data && <p className="my-auto text-[13.5px] text-pretty text-muted-foreground">{t("home.widget.days.none")}</p>
					)}
					<DayFoot entries={entries} isToday={open === null || day === today} next={next} onToday={(): void => go(today)} onGo={go} />
				</div>
			</div>
		</WidgetCard>
	);
}
