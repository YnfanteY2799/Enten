import { calendarListOptions, releaseDelaysOptions } from "@/api/Rules/index.ts";
import RuleEditor from "@/components/pages/Following/parts/rule/RuleEditor.tsx";
import { MINUTE, startOfDay } from "@/components/pages/Following/utils/agenda.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import { seasonAt } from "@/components/pages/Home/utils/season.ts";
import { useQuery } from "@tanstack/react-query";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import useNow from "@/components/pages/Home/utils/useNow.ts";
import useFollowFrom from "./utils/useFollowFrom.ts";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import useGetNow from "./utils/useGetNow.ts";

import CalendarFilters from "./parts/CalendarFilters.tsx";
import CalendarHeader from "./parts/CalendarHeader.tsx";
import CalendarTabs from "./parts/CalendarTabs.tsx";
import TodayHero from "./parts/TodayHero.tsx";
import CalendarSections from "./parts/CalendarSections.tsx";
import PlannerTeaser from "./parts/PlannerTeaser.tsx";
import GroupDelays from "./parts/GroupDelays.tsx";
import UpNext from "./parts/UpNext.tsx";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";
import useCalendarDays from "./utils/useCalendarDays.ts";
import { shownOf } from "./utils/shown.ts";
import CalendarDays from "./parts/CalendarDays.tsx";
import CalendarSpan from "./parts/CalendarSpan.tsx";

/** The hero and *Up next* look this many days ahead. */
const AHEAD = 14;

/**
 * Calendar (F28, F77): today, a week on its hours or in columns, a month, the season by weekday, and under or beside them what comes next, the
 * planner of the season (F74) and how long each group takes, where the user put them. Contract: `docs/reference/trackers-rules.md` §9.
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
	const { mode } = useLayout();
	const now = useNow(MINUTE);
	const follow = useFollowFrom(mode);
	const get = useGetNow(mode);
	const { open, opening } = useOpenSeries();
	const [params, patchParams] = useUrlParams();
	const { main } = useSettingsSlice("trackers").value;
	useAmbientFocus(null, "calm");

	// Constants
	/** Nobody says what airs in a season of manga, or in Local. */
	const told = mode === "anime" && main !== "local";
	/** Times from MyAnimeList are worked out from its day, so how long after them a file came says nothing. */
	const timed = told && main !== "mal";
	const shown = shownOf(params, now, told);
	const span = seasonAt(now, shown.step);

	// Dependant Hooks
	const { data: ahead } = useQuery({ ...calendarListOptions(mode, startOfDay(now), startOfDay(now, AHEAD), "mine"), enabled: isTauriRuntime() });
	const { data: delays } = useQuery({ ...releaseDelaysOptions, enabled: isTauriRuntime() && timed });
	const days = useCalendarDays({ mode, span, shown });

	// Functions
	const openSeries = (series: SeriesCard): void => void open(series, mode);

	return (
		<PageShell data-page="calendar">
			<PageShell.Item>
				<CalendarHeader mode={mode} now={now} />
				<CalendarTabs mode={mode} />
			</PageShell.Item>
			<PageShell.Item>
				<CalendarSections
					view={shown.view}
					filters={
						<div className="flex flex-col gap-5">
							<CalendarFilters
								view={shown.view}
								list={shown.list}
								views={shown.views}
								lists={shown.lists}
								format={shown.format}
								patch={patchParams}
								formats={told ? days.formats : null}
							/>
							<CalendarSpan shown={shown} span={span} now={now} patch={patchParams} />
						</div>
					}
					sections={{
						today: <TodayHero mode={mode} now={now} items={ahead} onOpen={openSeries} opening={opening} />,
						days: (
							<section aria-labelledby="calendar-shown">
								<CalendarDays
									mode={mode}
									now={now}
									days={days}
									shown={shown}
									hasAll={told}
									get={get}
									follow={follow}
									opening={opening}
									patch={patchParams}
									onOpen={openSeries}
								/>
							</section>
						),
						next: ahead && <UpNext mode={mode} now={now} items={ahead} delays={(timed && delays) || []} onOpen={openSeries} opening={opening} />,
						planner: ahead && told && <PlannerTeaser now={now} />,
						delays: ahead && timed && <GroupDelays delays={delays} />,
					}}
				/>
			</PageShell.Item>
			<GetConfirmDialog pending={get.pending} busy={get.answering} error={get.error} onConfirm={get.confirm} onCancel={get.cancel} />
			{follow.edited && <RuleEditor mode={mode} open={follow.isOpen} edited={follow.edited} onClose={follow.close} key={follow.edited.seriesId} />}
		</PageShell>
	);
}
