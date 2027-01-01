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
import type { EntryActions } from "./EntryCard.tsx";
import type { CalendarShown } from "../utils/shown.ts";
import type { ReactNode } from "react";

/** What was found comes with the days. */
type CalendarDaysProps = Omit<EntryActions, "found"> & {
	days: Days;
	shown: CalendarShown;
	/** *All* can be chosen. */
	hasAll: boolean;
	patch: PatchParams;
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
 * <CalendarDays mode="anime" now={now} days={days} shown={shown} hasAll follow={follow} get={get} opening={opening} patch={patchParams} onOpen={openSeries} />
 * ```
 */
export default function CalendarDays({ days, shown, hasAll, patch, ...rest }: CalendarDaysProps): ReactNode {
	// Constants
	const { query, items, found } = days;
	const { from } = shown;
	const actions: EntryActions = { ...rest, found };

	if (query.isError && !query.data) return <DaysFailed query={query} shown={shown} />;
	if (!days.isReady) return <div aria-hidden className="h-80 rounded-3xl bg-foreground/4" />;
	if (days.isEmpty) return <CalendarEmpty mode={rest.mode} shown={shown} isFiltered={days.isFiltered} hasAll={hasAll} patch={patch} />;

	switch (shown.view) {
		case "season":
			return <SeasonDays {...actions} list={days.season} followed={days.followed} />;
		case "month":
			return <MonthGrid {...actions} start={from} items={items} key={from} />;
		case "week":
			return <WeekGrid {...actions} start={from} items={items} />;
		default:
			return <Timeline {...actions} start={from} items={items} />;
	}
}
