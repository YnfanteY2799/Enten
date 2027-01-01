import Button from "@/components/ui/animated/form/button/index.tsx";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import CalendarEmpty from "./CalendarEmpty.tsx";
import SeasonDays from "./SeasonDays.tsx";
import MonthGrid from "./MonthGrid.tsx";
import WeekGrid from "./WeekGrid.tsx";
import Timeline from "./Timeline.tsx";

import type { CalendarDays as Days } from "../utils/useCalendarDays.ts";
import type { PatchParams } from "@/utils/hooks/useUrlParams.ts";
import type { FollowFrom } from "../utils/useFollowFrom.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { CalendarShown } from "../utils/shown.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type CalendarDaysProps = {
	mode: Mode;
	now: number;
	days: Days;
	shown: CalendarShown;
	/** *All* can be chosen. */
	hasAll: boolean;
	follow: FollowFrom;
	opening: string | null;
	patch: PatchParams;
	onOpen: (series: SeriesCard) => void;
};

function DaysFailed({ query, shown }: { query: Days["query"]; shown: CalendarShown }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const ofTracker = shown.list === "all" || shown.view === "season";

	return (
		<div className="flex min-h-60 flex-wrap items-center justify-center gap-3">
			<FormError>{ofTracker ? t("home.widget.season.failed") : ipcMessage(query.error, t("undo.failed"))}</FormError>
			<Button
				type="button"
				variant="outline"
				disabled={query.isFetching}
				onClick={(): void => void query.refetch()}
				className="h-9 rounded-full px-4 text-[13px]"
			>
				<RefreshIcon busy={query.isFetching} />
				{t("home.retry")}
			</Button>
		</div>
	);
}

/**
 * What is on, drawn the way that is chosen; or why there is nothing to draw.
 *
 * @example
 * ```tsx
 * <CalendarDays mode="anime" now={now} days={days} shown={shown} hasAll follow={follow} opening={opening} patch={patchParams} onOpen={openSeries} />
 * ```
 */
export default function CalendarDays({ mode, now, days, shown, hasAll, follow, opening, patch, onOpen }: CalendarDaysProps): ReactNode {
	// Constants
	const { query, items, found } = days;
	const { from } = shown;

	if (query.isError && !query.data) return <DaysFailed query={query} shown={shown} />;
	if (!days.isReady) return <div aria-hidden className="h-80 rounded-3xl bg-foreground/4" />;
	if (days.isEmpty) return <CalendarEmpty mode={mode} shown={shown} isFiltered={days.isFiltered} hasAll={hasAll} patch={patch} />;

	switch (shown.view) {
		case "season":
			return <SeasonDays now={now} list={days.season} followed={days.followed} follow={follow} onOpen={onOpen} opening={opening} />;
		case "month":
			return <MonthGrid mode={mode} now={now} start={from} items={items} found={found} follow={follow} onOpen={onOpen} opening={opening} key={from} />;
		case "week":
			return <WeekGrid mode={mode} now={now} start={from} items={items} found={found} follow={follow} onOpen={onOpen} opening={opening} />;
		default:
			return <Timeline mode={mode} now={now} start={from} items={items} found={found} follow={follow} onOpen={onOpen} opening={opening} />;
	}
}
