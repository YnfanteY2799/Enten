import { calendarListOptions, rulesListOptions, type CalendarList } from "@/api/Rules/index.ts";
import RuleEditor from "@/components/pages/Following/parts/rule/RuleEditor.tsx";
import { MINUTE, startOfDay, weekStart } from "@/components/pages/Following/utils/agenda.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { ipcMessage, isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import { seasonAt, weekIn } from "@/components/pages/Home/utils/season.ts";
import { STEP_BUTTON } from "@/components/pages/Home/utils/looks.ts";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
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
import { LISTS, spanText, type CalendarView } from "./utils/shown.ts";
import { Link } from "react-router";

import CalendarHeader from "./parts/CalendarHeader.tsx";
import SeasonDays from "./parts/SeasonDays.tsx";
import TodayHero from "./parts/TodayHero.tsx";
import WeekGrid from "./parts/WeekGrid.tsx";
import UpNext from "./parts/UpNext.tsx";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

/** The hero and *Up next* look this many days ahead. */
const AHEAD = 14;
/** How far the arrows go. Trackers have little to say of what is further away. */
const WEEKS = { back: 4, ahead: 8 } as const;
const SEASONS = { back: 4, ahead: 2 } as const;

const ACTION = cn(
	FOCUS_RING,
	"inline-flex h-10 items-center rounded-full border border-border px-5 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
);

function stepOf(text: string | null, { back, ahead }: { back: number; ahead: number }): number {
	const step = Number.parseInt(text ?? "", 10);
	return Number.isNaN(step) ? 0 : Math.min(ahead, Math.max(-back, step));
}

/**
 * Calendar (F28): today, a week of what airs or comes out, the season by weekday, and how long until the next five. Contract:
 * `docs/reference/trackers-rules.md` §9.
 *
 * Trap: what is shown lives in the address (`?view=`, `?list=`, `?step=`), so Back keeps it. *All* and the season need a tracker that knows them.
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
	const view: CalendarView = told && params.get("view") === "season" ? "season" : "week";
	const lists = told ? LISTS : LISTS.filter((one) => one !== "all");
	const list = lists.find((one) => one === params.get("list")) ?? "mine";
	const reach = view === "season" ? SEASONS : WEEKS;
	const step = stepOf(params.get("step"), reach);
	const today = startOfDay(now);
	const [from, to] = [weekStart(now, step), weekStart(now, step + 1)];
	const span = seasonAt(now, step);

	const { data: ahead } = useQuery({ ...calendarListOptions(mode, today, startOfDay(now, AHEAD), "mine"), enabled });
	const week = useQuery({ ...calendarListOptions(mode, from, to, list), enabled: enabled && view === "week" });
	const season = useQuery({ ...seriesSeasonOptions(mode, span.season, span.year), enabled: enabled && view === "season" });
	const { data: library } = useQuery({ ...libraryListOptions(mode), enabled: enabled && view === "season" });
	const { data: rules } = useQuery({ ...rulesListOptions(mode), enabled: enabled && view === "season", placeholderData: keepPreviousData });

	const shown = view === "season" ? season : week;
	const planned = new Set((library ?? []).filter(({ status }) => status === "planning").map(seriesKey));
	const followed = new Set((rules ?? []).filter(({ rule }) => rule.enabled).map(({ series }) => seriesKey(series)));
	const ofSeason = (season.data ?? []).filter((one) => list === "all" || (list === "plan" ? planned.has(seriesKey(one)) : one.mine));
	const isEmpty = view === "season" ? season.data !== undefined && ofSeason.length === 0 : week.data?.length === 0;
	const title = view === "season" ? t(`home.widget.season.${span.season}`, { year: String(span.year) }) : spanText(from, startOfDay(from, 6), intl);
	const aside =
		view === "season"
			? step === 0
				? t("home.widget.season.week", { week: weekIn(span, now) })
				: null
			: Math.abs(step) <= 1
				? intl.formatRelativeTime(step, "week", { numeric: "auto" })
				: null;

	// Functions
	const openSeries = (series: SeriesCard): void => void open(series, mode);

	function renderStep(by: -1 | 1): ReactNode {
		const label = t(`calendar.${view}.${by < 0 ? "back" : "on"}`);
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
					<div className="flex flex-wrap items-center gap-x-4 gap-y-3">
						<div className="flex min-w-0 items-center gap-1">
							{renderStep(-1)}
							<div aria-live="polite" className="min-w-0 px-1.5">
								<h2 id="calendar-shown" className="truncate font-heading text-[21px] leading-tight font-bold">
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
						</div>
						<div className="ml-auto flex flex-wrap items-center gap-2.5">
							{told && (
								<Segmented<CalendarView>
									value={view}
									aria-label={t("calendar.view")}
									options={[
										{ value: "week", label: t("calendar.view.week") },
										{ value: "season", label: t("calendar.view.season") },
									]}
									onValueChange={(next): void => patchParams({ view: next === "week" ? null : next, step: null })}
								/>
							)}
							<Segmented<CalendarList>
								value={list}
								aria-label={t("calendar.list")}
								options={lists.map((value) => ({ value, label: t(`calendar.list.${value}`) }))}
								onValueChange={(next): void => patchParams({ list: next === "mine" ? null : next })}
							/>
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
					) : !shown.data ? (
						<div aria-hidden className="h-80 rounded-3xl bg-foreground/4" />
					) : isEmpty ? (
						<KaomojiEmpty
							kind="calendar"
							mascot="tearing"
							key={`${mode} ${view} ${list}`}
							line={t("calendar.empty", { mode, view, list })}
							hint={t("calendar.empty.hint", { mode, list })}
							action={
								told && list !== "all" ? (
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
						<SeasonDays now={now} list={ofSeason} followed={followed} follow={follow} onOpen={openSeries} opening={opening} />
					) : (
						<WeekGrid mode={mode} now={now} start={from} items={week.data ?? []} follow={follow} onOpen={openSeries} opening={opening} />
					)}
				</section>
				{ahead && <UpNext mode={mode} now={now} items={ahead} onOpen={openSeries} opening={opening} />}
			</PageShell.Item>
			{follow.edited && <RuleEditor mode={mode} open={follow.isOpen} edited={follow.edited} onClose={follow.close} key={follow.edited.seriesId} />}
		</PageShell>
	);
}
