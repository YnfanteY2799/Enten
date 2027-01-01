import { calendarFoundOptions, calendarListOptions, rulesListOptions } from "@/api/Rules/index.ts";
import RuleEditor from "@/components/pages/Following/parts/rule/RuleEditor.tsx";
import { MINUTE, startOfDay, weekStart } from "@/components/pages/Following/utils/agenda.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { ipcMessage, isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import { seasonAt, weekIn } from "@/components/pages/Home/utils/season.ts";
import { STEP_BUTTON } from "@/components/pages/Home/utils/looks.ts";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { seriesSeasonOptions } from "@/api/Search/index.ts";
import { libraryListOptions } from "@/api/Library/index.ts";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import FormError from "@/components/ui/FormError.tsx";
import useNow from "@/components/pages/Home/utils/useNow.ts";
import useFollowFrom from "./utils/useFollowFrom.ts";
import { FORMAT_NAMES, foundOf, isOfFormat, LISTS, monthStart, spanText, VIEWS } from "./utils/shown.ts";
import { Link } from "react-router";

import CalendarFilters from "./parts/CalendarFilters.tsx";
import CalendarHeader from "./parts/CalendarHeader.tsx";
import SeasonDays from "./parts/SeasonDays.tsx";
import MonthGrid from "./parts/MonthGrid.tsx";
import TodayHero from "./parts/TodayHero.tsx";
import WeekGrid from "./parts/WeekGrid.tsx";
import Timeline from "./parts/Timeline.tsx";
import UpNext from "./parts/UpNext.tsx";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

/** The hero and *Up next* look this many days ahead. */
const AHEAD = 14;
/** How far the arrows go. Trackers have little to say of what is further away. */
const WEEKS = { back: 4, ahead: 8 } as const;
const REACH = { timeline: WEEKS, week: WEEKS, month: { back: 2, ahead: 2 }, season: { back: 4, ahead: 2 } } as const;

const ACTION = cn(
	FOCUS_RING,
	"inline-flex h-10 items-center rounded-full border border-border px-5 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
);

function stepOf(text: string | null, { back, ahead }: { back: number; ahead: number }): number {
	const step = Number.parseInt(text ?? "", 10);
	return Number.isNaN(step) ? 0 : Math.min(ahead, Math.max(-back, step));
}

/**
 * Calendar (F28, and the timeline and month of F77): today, a week on its hours or in columns, a month, the season by weekday, and how long
 * until the next five. Contract: `docs/reference/trackers-rules.md` §9.
 *
 * Trap: what is shown lives in the address (`?view=`, `?list=`, `?format=`, `?has=`, `?step=`), so Back keeps it. *All*, the season and the
 * formats need a tracker that knows them.
 *
 * @example
 * ```tsx
 * <Route path="/Calendar" element={<CalendarPage />} />
 * ```
 */
export default function CalendarPage(): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const { mode } = useLayout();
	const now = useNow(MINUTE);
	const follow = useFollowFrom(mode);
	const { open, opening } = useOpenSeries();
	const [params, patchParams] = useUrlParams();
	const { main } = useSettingsSlice("trackers").value;
	useAmbientFocus(null, "calm");

	// Constants
	const enabled = isTauriRuntime();
	/** Nobody says what airs in a season of manga, or in Local. */
	const told = mode === "anime" && main !== "local";
	const views = told ? VIEWS : VIEWS.filter((one) => one !== "season");
	const view = views.find((one) => one === params.get("view")) ?? "timeline";
	const lists = told ? LISTS : LISTS.filter((one) => one !== "all");
	const list = lists.find((one) => one === params.get("list")) ?? "mine";
	const format = (told && FORMAT_NAMES.find((one) => one === params.get("format"))) || "any";
	const onSources = params.get("has") === "1";
	const reach = REACH[view];
	const step = stepOf(params.get("step"), reach);
	const today = startOfDay(now);
	const [from, to] = view === "month" ? [monthStart(now, step), monthStart(now, step + 1)] : [weekStart(now, step), weekStart(now, step + 1)];
	const span = seasonAt(now, step);

	const { data: ahead } = useQuery({ ...calendarListOptions(mode, today, startOfDay(now, AHEAD), "mine"), enabled });
	const days = useQuery({ ...calendarListOptions(mode, from, to, list), enabled: enabled && view !== "season" });
	const had = useQuery({ ...calendarFoundOptions(mode), enabled });
	const season = useQuery({ ...seriesSeasonOptions(mode, span.season, span.year), enabled: enabled && view === "season" });
	const { data: library } = useQuery({ ...libraryListOptions(mode), enabled: enabled && view === "season" });
	const { data: rules } = useQuery({ ...rulesListOptions(mode), enabled: enabled && view === "season", placeholderData: keepPreviousData });

	const shown = onSources && had.isError ? had : view === "season" ? season : days;
	const found = foundOf(had.data ?? []);
	const planned = new Set((library ?? []).filter(({ status }) => status === "planning").map(seriesKey));
	const followed = new Set((rules ?? []).filter(({ rule }) => rule.enabled).map(({ series }) => seriesKey(series)));
	const ofSeason = (season.data ?? []).filter((one) => list === "all" || (list === "plan" ? planned.has(seriesKey(one)) : one.mine));
	const fits = (series: SeriesCard): boolean => isOfFormat(series, format) && (!onSources || (series.seriesId !== null && found.has(series.seriesId)));
	const all: ReadonlyArray<SeriesCard> = view === "season" ? ofSeason : (days.data ?? []).map(({ series }) => series);
	const isReady = shown.data !== undefined && (!onSources || had.data !== undefined);
	const isFiltered = all.length > 0;
	const isEmpty = isReady && !all.some(fits);
	const items = (days.data ?? []).filter(({ series }) => fits(series));
	const formats = new Set(isReady ? FORMAT_NAMES.filter((one) => all.some((series) => isOfFormat(series, one))) : FORMAT_NAMES);
	const title =
		view === "season"
			? t(`home.widget.season.${span.season}`, { year: String(span.year) })
			: view === "month"
				? intl.formatDate(from, { month: "long", year: "numeric" })
				: spanText(from, startOfDay(from, 6), intl);
	const aside =
		view === "season"
			? step === 0
				? t("home.widget.season.week", { week: weekIn(span, now) })
				: null
			: Math.abs(step) <= 1
				? intl.formatRelativeTime(step, view === "month" ? "month" : "week", { numeric: "auto" })
				: null;

	// Functions
	const openSeries = (series: SeriesCard): void => void open(series, mode);

	function renderStep(by: -1 | 1): ReactNode {
		const label = t(`calendar.${view === "timeline" ? "week" : view}.${by < 0 ? "back" : "on"}`);
		const next = step + by;
		return (
			<button
				type="button"
				title={label}
				aria-label={label}
				disabled={next < -reach.back || next > reach.ahead}
				onClick={(): void => patchParams({ step: next === 0 ? null : String(next) })}
				className={STEP_BUTTON}
			>
				{by < 0 ? <CaretLeftIcon aria-hidden weight="bold" className="size-4" /> : <CaretRightIcon aria-hidden weight="bold" className="size-4" />}
			</button>
		);
	}

	return (
		<PageShell data-page="calendar">
			<PageShell.Item>
				<CalendarHeader mode={mode} now={now} />
			</PageShell.Item>
			<PageShell.Item className="flex flex-col gap-8">
				<TodayHero mode={mode} now={now} items={ahead} onOpen={openSeries} opening={opening} />
				<section aria-labelledby="calendar-shown" className="flex flex-col gap-5">
					<CalendarFilters view={view} list={list} views={views} lists={lists} format={format} patch={patchParams} formats={told ? formats : null} />
					<div className="flex min-w-0 items-center gap-1">
						{renderStep(-1)}
						<div aria-live="polite" className="min-w-0 px-1.5">
							<h2 id="calendar-shown" className="truncate font-heading text-[21px] leading-tight font-bold first-letter:uppercase">
								{title}
							</h2>
							{aside !== null && <p className="truncate text-[13px] text-muted-foreground tabular-nums first-letter:uppercase">{aside}</p>}
						</div>
						{renderStep(1)}
						{step !== 0 && (
							<Button type="button" variant="ghost" onClick={(): void => patchParams({ step: null })} className="ml-1 h-8 rounded-full px-3.5 text-[13px]">
								{t("calendar.now")}
							</Button>
						)}
						<div title={t("calendar.sources.hint")} className="ml-auto flex h-10 shrink-0 items-center pl-3">
							<Switch size="sm" checked={onSources} label={t("calendar.sources")} onCheckedChange={(next): void => patchParams({ has: next ? "1" : null })} />
						</div>
					</div>
					{shown.isError && !shown.data ? (
						<div className="flex min-h-60 flex-wrap items-center justify-center gap-3">
							<FormError>{list === "all" || view === "season" ? t("home.widget.season.failed") : ipcMessage(shown.error, t("undo.failed"))}</FormError>
							<Button
								type="button"
								variant="outline"
								disabled={shown.isFetching}
								onClick={(): void => void shown.refetch()}
								className="h-9 rounded-full px-4 text-[13px]"
							>
								<RefreshIcon busy={shown.isFetching} />
								{t("home.retry")}
							</Button>
						</div>
					) : !isReady ? (
						<div aria-hidden className="h-80 rounded-3xl bg-foreground/4" />
					) : isEmpty ? (
						<KaomojiEmpty
							kind="calendar"
							mascot="tearing"
							key={`${mode} ${view} ${list} ${String(isFiltered)}`}
							line={isFiltered ? t("calendar.empty.filtered") : t("calendar.empty", { mode, view, list })}
							hint={isFiltered ? (onSources ? t("calendar.sources.hint") : undefined) : t("calendar.empty.hint", { mode, list })}
							action={
								isFiltered ? (
									<button type="button" onClick={(): void => patchParams({ format: null, has: null })} className={ACTION}>
										{t("calendar.empty.clear")}
									</button>
								) : told && list !== "all" ? (
									<button type="button" onClick={(): void => patchParams({ list: "all" })} className={ACTION}>
										{t("calendar.empty.all")}
									</button>
								) : (
									<Link to="/Search" className={ACTION}>
										{t("calendar.empty.search")}
									</Link>
								)
							}
						/>
					) : view === "season" ? (
						<SeasonDays now={now} list={ofSeason.filter(fits)} followed={followed} follow={follow} onOpen={openSeries} opening={opening} />
					) : view === "month" ? (
						<MonthGrid mode={mode} now={now} start={from} items={items} found={found} follow={follow} onOpen={openSeries} opening={opening} key={from} />
					) : view === "week" ? (
						<WeekGrid mode={mode} now={now} start={from} items={items} found={found} follow={follow} onOpen={openSeries} opening={opening} />
					) : (
						<Timeline mode={mode} now={now} start={from} items={items} found={found} follow={follow} onOpen={openSeries} opening={opening} />
					)}
				</section>
				{ahead && <UpNext mode={mode} now={now} items={ahead} onOpen={openSeries} opening={opening} />}
			</PageShell.Item>
			{follow.edited && <RuleEditor mode={mode} open={follow.isOpen} edited={follow.edited} onClose={follow.close} key={follow.edited.seriesId} />}
		</PageShell>
	);
}
