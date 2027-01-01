import { barsOf, placeIn, seasonAt, weekIn, type SeasonBar, type SeasonSpan } from "../utils/season.ts";
import { CaretLeftIcon, CaretRightIcon, HeartIcon } from "@phosphor-icons/react";
import { seriesKey, standInId } from "@/utils/functions/seriesRef.ts";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import { itemPath, relative, soon, unitTag } from "../utils/words.ts";
import { isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import { EMPTY_ACTION, STEP_BUTTON } from "../utils/looks.ts";
import { seriesSeasonOptions } from "@/api/Search/index.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import useNow from "../utils/useNow.ts";
import WidgetCard from "./WidgetCard.tsx";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlock, HomeBlockItem } from "@/api/Home/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ROWS = 7;
/** Where the bars start while they are asked for. */
const WAITING = [0, 0.01, 0.03, 0.04, 0.05, 0.07, 0.09];
/** How far from this season it goes. AniList has little to say of what is further ahead. */
const REACH = { back: 4, ahead: 2 } as const;
/** A bar shorter than this has its name before it. */
const SHORT = 0.42;

const percent = (share: number): string => `${share * 100}%`;

const itemOf = ({ title, titleRomaji, titleNative, cover, coverColor, ...series }: SeasonBar["series"]): HomeBlockItem => ({
	title,
	seriesId: standInId(series),
	...(titleRomaji !== null && { romaji: titleRomaji }),
	...(titleNative !== null && { native: titleNative }),
	...(cover !== null && { poster: cover }),
	...(coverColor !== null && { color: coverColor }),
});

/** One series from its first episode to its last. What is behind it today is in the stronger ink. */
function Bar({
	bar: { series, start, end },
	span,
	now,
	mode,
	index,
}: {
	bar: SeasonBar;
	span: SeasonSpan;
	now: number;
	mode: HomeBlock["mode"];
	index: number;
}): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const reduced = Boolean(useReducedMotion());

	// Constants
	const { title, coverColor, nextAiring, mine } = series;
	const item = itemOf(series);
	const from = placeIn(span, start);
	const runsOn = end === null || end >= span.end;
	const to = runsOn ? 1 : placeIn(span, end + DAY);
	const width = Math.max(0.09, to - from);
	const done = Math.min(1, Math.max(0, (placeIn(span, now) - from) / width));
	const late = width < SHORT && from > 1 - SHORT;
	const color = coverColor ?? "var(--primary)";
	const day = (at: number): string => intl.formatDate(at, { day: "numeric", month: "long" });
	const next = nextAiring && nextAiring.at > now ? `${unitTag(nextAiring.unit, mode)} · ${soon(nextAiring, { t, intl }, now)}` : null;
	const name = (
		<span className="flex min-w-0 items-center gap-1.5">
			{mine && <HeartIcon weight="fill" aria-label={t("home.widget.season.yours")} className="size-3 shrink-0 text-primary" />}
			<span className="truncate">{title}</span>
		</span>
	);

	return (
		<m.li
			initial={reduced ? { opacity: 0 } : { opacity: 0, x: -18 }}
			animate={{ opacity: 1, x: 0 }}
			transition={{ duration: 0.45, delay: index * 0.045, ease: [0.22, 1, 0.36, 1] }}
			className="relative h-8"
		>
			<Link
				to={itemPath(item)}
				title={
					end === null ? t("home.widget.season.from", { title, from: day(start) }) : t("home.widget.season.span", { title, from: day(start), to: day(end) })
				}
				className={cn(FOCUS_RING, "group/bar absolute inset-0 rounded-(--pic,10px) text-[12.5px] font-semibold text-foreground")}
			>
				<span
					style={{ left: percent(from), width: percent(width), backgroundColor: `color-mix(in oklab, ${color} 24%, var(--card))` }}
					className={cn(
						"absolute inset-y-0 flex items-center overflow-hidden rounded-(--pic,10px) ring-1 ring-foreground/10 transition-shadow group-hover/bar:ring-foreground/40",
						runsOn && "rounded-r-none [mask-image:linear-gradient(to_right,black_85%,transparent)]",
					)}
				>
					<span
						aria-hidden
						style={{ width: percent(done), backgroundColor: `color-mix(in oklab, ${color} 34%, transparent)` }}
						className="absolute inset-y-0 left-0"
					/>
					<Cover item={item} className="relative aspect-square h-full shrink-0" />
					{!late && (
						<span className={cn("relative flex min-w-0 flex-1 items-center gap-3 px-2.5", runsOn && "pr-[15%]")}>
							{name}
							{next !== null && <span className="ml-auto hidden shrink-0 text-[11.5px] font-medium text-foreground/75 tabular-nums @2xl:block">{next}</span>}
						</span>
					)}
				</span>
				{late && (
					<span style={{ right: percent(1 - from) }} className="absolute inset-y-0 left-0 flex items-center justify-end pr-2.5">
						{name}
					</span>
				)}
			</Link>
		</m.li>
	);
}

/** "Week 3", "In 12 days", "Over". */
function whereText(span: SeasonSpan, now: number, { t, intl }: Pick<IntlState, "t" | "intl">): string {
	if (now >= span.end) return t("home.widget.season.ended");
	if (now >= span.start) return t("home.widget.season.week", { week: weekIn(span, now) });
	/** In days of the calendar: from the evening of the 26th to the 1st is six, not five and a half. */
	const ahead = Math.round((span.start - new Date(now).setHours(0, 0, 0, 0)) / DAY);
	return t("home.widget.season.starts", { when: ahead < 45 ? intl.formatRelativeTime(ahead, "day", { numeric: "auto" }) : relative(span.start, intl, now) });
}

/** The months along the top, a line for each week, and the bars. `bars`: `undefined` while they are asked for. */
function SeasonChart({ bars, span, now, mode }: { bars: Array<SeasonBar> | undefined; span: SeasonSpan; now: number; mode: HomeBlock["mode"] }): ReactNode {
	// Hooks
	const { intl } = useIntl();

	// Constants
	const live = now >= span.start && now < span.end;
	const months = [0, 1, 2].map((month) => new Date(span.year, new Date(span.start).getMonth() + month, 1).getTime());

	return (
		<div className="relative flex-1">
			<div aria-hidden className="flex text-[11.5px] font-medium text-muted-foreground">
				{months.map((at, index) => (
					<span
						key={at}
						style={{ width: percent(placeIn(span, months[index + 1] ?? span.end) - placeIn(span, at)) }}
						className="truncate pl-1.5 first-letter:uppercase"
					>
						{intl.formatDate(at, { month: "long" })}
					</span>
				))}
			</div>
			<div className="relative mt-1.5 py-2">
				{/* A line for each week. */}
				<div
					aria-hidden
					style={{ backgroundSize: `${percent((7 * DAY) / (span.end - span.start))} 100%` }}
					className="absolute inset-0 border-t border-foreground/12 bg-[linear-gradient(to_right,color-mix(in_oklab,var(--foreground)_9%,transparent)_1px,transparent_1px)]"
				/>
				<ul key={`${span.year} ${span.season} ${bars === undefined}`} className="relative m-0 flex min-h-70 list-none flex-col gap-2 p-0">
					{/* Its own: the one around the page keeps what is in it from coming in. */}
					<AnimatePresence>
						{bars?.map((bar, index) => (
							<Bar key={seriesKey(bar.series)} bar={bar} span={span} now={now} mode={mode} index={index} />
						))}
					</AnimatePresence>
					{!bars && WAITING.map((left) => <li key={left} style={{ marginLeft: percent(left) }} className="h-8 rounded-(--pic,10px) bg-foreground/6" />)}
				</ul>
				{live && (
					<div aria-hidden style={{ left: percent(placeIn(span, now)) }} className="pointer-events-none absolute inset-y-0 w-px bg-primary">
						<span className="absolute -top-1 left-1/2 size-2 -translate-x-1/2 rounded-full bg-primary" />
					</div>
				)}
			</div>
		</div>
	);
}

/**
 * The season as a calendar of thirteen weeks: a bar for each series, from its first episode to its last, with a line where today is. Yours
 * come first, then the ones most people wait for. The arrows go to the seasons around it.
 *
 * Seasons have the names Japan gives them, in either hemisphere. Manga has none on AniList: it shows what starts in the same three months.
 *
 * @example
 * ```tsx
 * <WidgetSeason block={block} />
 * ```
 */
export default function WidgetSeason({ block }: { block: HomeBlock }): ReactNode {
	// Props
	const { mode } = block;

	// State
	const [shift, setShift] = useState<number>(0);

	// Hooks
	const { t, intl } = useIntl();
	const now = useNow(MINUTE);
	const span = seasonAt(now, shift);
	const { main } = useSettingsSlice("trackers").value;
	/** Only AniList has seasons for manga, and in Local nobody is asked. */
	const told = main === "anilist" || (main !== "local" && mode === "anime");
	const { data, isError, isFetching, refetch } = useQuery({
		...seriesSeasonOptions(mode, span.season, span.year),
		enabled: told && isTauriRuntime(),
	});

	// Constants
	const bars = barsOf(data ?? [], ROWS);
	const mine = (data ?? []).filter((one) => one.mine).length;
	const where = whereText(span, now, { t, intl });

	return (
		<WidgetCard block={block} className="gap-3.5">
			<div data-looks className="flex items-center gap-3">
				<span aria-hidden className="font-heading text-[34px] leading-none font-bold text-primary">
					{span.mark}
				</span>
				<div className="min-w-0 flex-1" aria-live="polite">
					<p className="truncate font-heading text-[20px] leading-tight font-bold">{t(`home.widget.season.${span.season}`, { year: String(span.year) })}</p>
					<p className="truncate text-[12.5px] text-muted-foreground tabular-nums">
						{[where, mine > 0 ? t("home.widget.season.mine", { count: mine }) : null].filter(Boolean).join(" · ")}
					</p>
				</div>
				<button
					type="button"
					disabled={shift <= -REACH.back}
					title={t("home.widget.season.back")}
					aria-label={t("home.widget.season.back")}
					onClick={(): void => setShift(shift - 1)}
					className={STEP_BUTTON}
				>
					<CaretLeftIcon aria-hidden weight="bold" className="size-3.5" />
				</button>
				<button
					type="button"
					disabled={shift >= REACH.ahead}
					title={t("home.widget.season.on")}
					aria-label={t("home.widget.season.on")}
					onClick={(): void => setShift(shift + 1)}
					className={STEP_BUTTON}
				>
					<CaretRightIcon aria-hidden weight="bold" className="size-3.5" />
				</button>
			</div>
			{!told ? (
				<p className="my-auto text-[13.5px] text-pretty text-muted-foreground">{t("home.widget.season.untold")}</p>
			) : isError && !data ? (
				<div className="my-auto flex flex-wrap items-center gap-3 text-[13.5px] text-muted-foreground">
					<p>{t("home.widget.season.failed")}</p>
					<button data-looks type="button" disabled={isFetching} onClick={(): void => void refetch()} className={cn(EMPTY_ACTION, "h-8 px-3 text-[12.5px]")}>
						<RefreshIcon busy={isFetching} />
						{t("home.retry")}
					</button>
				</div>
			) : data && bars.length === 0 ? (
				<p className="my-auto text-[13.5px] text-pretty text-muted-foreground">{t("home.widget.season.none")}</p>
			) : (
				<SeasonChart bars={data && bars} span={span} now={now} mode={mode} />
			)}
		</WidgetCard>
	);
}
