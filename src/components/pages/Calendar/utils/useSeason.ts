import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { seriesSeasonOptions, type SeasonSeries } from "@/api/Search/index.ts";
import { libraryListOptions } from "@/api/Library/index.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { rulesListOptions, type CalendarList } from "@/api/Rules/index.ts";

import type { SeasonSpan } from "@/components/pages/Home/utils/season.ts";
import type { Mode } from "@/types/common.ts";

type Season = {
	query: UseQueryResult<Array<SeasonSeries>>;
	/** Those of the list that is chosen. */
	series: Array<SeasonSeries>;
	/** The `seriesKey` of those with a rule that is on. */
	followed: ReadonlySet<string>;
};

/**
 * The series of a season, and which of them are planned and followed. Asks for nothing while another view is shown.
 *
 * @example
 * ```ts
 * const season = useSeason({ mode, span, list, enabled: view === "season" });
 * ```
 */
export default function useSeason({ mode, span, list, enabled }: { mode: Mode; span: SeasonSpan; list: CalendarList; enabled: boolean }): Season {
	// Hooks
	const query = useQuery({ ...seriesSeasonOptions(mode, span.season, span.year), enabled });
	const { data: library } = useQuery({ ...libraryListOptions(mode), enabled });
	const { data: rules } = useQuery({ ...rulesListOptions(mode), enabled, placeholderData: keepPreviousData });

	// Constants
	const planned = new Set((library ?? []).filter(({ status }) => status === "planning").map(seriesKey));
	const followed = new Set((rules ?? []).filter(({ rule }) => rule.enabled).map(({ series }) => seriesKey(series)));
	const series = (query.data ?? []).filter((one) => list === "all" || (list === "plan" ? planned.has(seriesKey(one)) : one.mine));

	return { query, series, followed };
}
