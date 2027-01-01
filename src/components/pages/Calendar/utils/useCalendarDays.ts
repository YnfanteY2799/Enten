import { foundOf, FORMAT_NAMES, isOfFormat, type CalendarFormat, type CalendarShown, type Found } from "./shown.ts";
import { calendarFoundOptions, calendarListOptions } from "@/api/Rules/index.ts";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useSeason from "./useSeason.ts";

import type { SeasonSpan } from "@/components/pages/Home/utils/season.ts";
import type { SeasonSeries } from "@/api/Search/index.ts";
import type { CalendarItem } from "@/api/Rules/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

export type CalendarDays = {
	/** The question behind what is shown, for its error and for asking again. */
	query: Pick<UseQueryResult, "data" | "error" | "isError" | "isFetching" | "refetch">;
	isReady: boolean;
	/** There is something, and the filters leave it out. */
	isFiltered: boolean;
	isEmpty: boolean;
	items: Array<CalendarItem>;
	season: Array<SeasonSeries>;
	followed: ReadonlySet<string>;
	found: Found;
	/** Those that something shown is of. */
	formats: ReadonlySet<CalendarFormat>;
};

/**
 * What the Calendar shows: the episodes of some days, or the series of a season, with the filters applied.
 *
 * @example
 * ```ts
 * const days = useCalendarDays({ mode, span, shown });
 * ```
 */
export default function useCalendarDays({ mode, span, shown }: { mode: Mode; span: SeasonSpan; shown: CalendarShown }): CalendarDays {
	// Hooks
	const { view, list, format, onSources, from, to } = shown;
	const enabled = isTauriRuntime();
	const isSeason = view === "season";
	const days = useQuery({ ...calendarListOptions(mode, from, to, list), enabled: enabled && !isSeason });
	const had = useQuery({ ...calendarFoundOptions(mode), enabled });
	const season = useSeason({ mode, span, list, enabled: enabled && isSeason });

	// Constants
	const main = isSeason ? season.query : days;
	const query = onSources && had.isError ? had : main;
	const found = foundOf(had.data ?? []);
	const fits = (series: SeriesCard): boolean => isOfFormat(series, format) && (!onSources || (series.seriesId !== null && found.has(series.seriesId)));
	const items = days.data ?? [];
	const all: ReadonlyArray<SeriesCard> = isSeason ? season.series : items.map(({ series }) => series);
	const isReady = query.data !== undefined && (!onSources || had.data !== undefined);

	return {
		query,
		isReady,
		isFiltered: all.length > 0,
		isEmpty: isReady && !all.some(fits),
		items: items.filter(({ series }) => fits(series)),
		season: season.series.filter(fits),
		followed: season.followed,
		found,
		formats: new Set(isReady ? FORMAT_NAMES.filter((one) => all.some((series) => isOfFormat(series, one))) : FORMAT_NAMES),
	};
}
