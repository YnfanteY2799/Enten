import { calendarListOptions } from "@/api/Rules/index.ts";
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

import CalendarFilters from "./parts/CalendarFilters.tsx";
import CalendarHeader from "./parts/CalendarHeader.tsx";
import TodayHero from "./parts/TodayHero.tsx";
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
	const { mode } = useLayout();
	const now = useNow(MINUTE);
	const follow = useFollowFrom(mode);
	const { open, opening } = useOpenSeries();
	const [params, patchParams] = useUrlParams();
	const { main } = useSettingsSlice("trackers").value;
	useAmbientFocus(null, "calm");

	// Constants
	/** Nobody says what airs in a season of manga, or in Local. */
	const told = mode === "anime" && main !== "local";
	const shown = shownOf(params, now, told);
	const span = seasonAt(now, shown.step);

	// Dependant Hooks
	const { data: ahead } = useQuery({ ...calendarListOptions(mode, startOfDay(now), startOfDay(now, AHEAD), "mine"), enabled: isTauriRuntime() });
	const days = useCalendarDays({ mode, span, shown });

	// Functions
	const openSeries = (series: SeriesCard): void => void open(series, mode);

	return (
		<PageShell data-page="calendar">
			<PageShell.Item>
				<CalendarHeader mode={mode} now={now} />
			</PageShell.Item>
			<PageShell.Item className="flex flex-col gap-8">
				<TodayHero mode={mode} now={now} items={ahead} onOpen={openSeries} opening={opening} />
				<section aria-labelledby="calendar-shown" className="flex flex-col gap-5">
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
					<CalendarDays
						mode={mode}
						now={now}
						days={days}
						shown={shown}
						hasAll={told}
						follow={follow}
						opening={opening}
						patch={patchParams}
						onOpen={openSeries}
					/>
				</section>
				{ahead && <UpNext mode={mode} now={now} items={ahead} onOpen={openSeries} opening={opening} />}
			</PageShell.Item>
			{follow.edited && <RuleEditor mode={mode} open={follow.isOpen} edited={follow.edited} onClose={follow.close} key={follow.edited.seriesId} />}
		</PageShell>
	);
}
