import { seasonPicksOptions, type SeasonChoice } from "@/api/Rules/index.ts";
import { seriesSeasonOptions, type SeasonSeries } from "@/api/Search/index.ts";
import { libraryListOptions, type LibraryItem } from "@/api/Library/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { useQuery } from "@tanstack/react-query";

import type { SeasonName } from "./planner.ts";

/** In the order the recap has them. */
const OUTCOMES = ["finished", "current", "behind", "paused", "dropped", "notStarted", "notAdded"] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** How a series of the season went. `item` is `null` for one that was picked and never came to the library: then `series` is what its tracker says. */
export type RecapRow = { key: string; pick: SeasonChoice | null; outcome: Outcome; behind: number } & (
	| { item: LibraryItem; series: null }
	| { item: null; series: SeasonSeries }
);

export type RecapTally = {
	total: number;
	counts: Record<Outcome, number>;
	episodes: number;
	hours: number;
	/** The one with the highest score, when there is one. */
	best: { title: string; score: number } | null;
	/** Of what was kept, from 0 to 1, how much was finished. `null`: nothing was kept. */
	kept: number | null;
};

/** An episode, in minutes, while nobody has said how long it is. */
const EPISODE = 24;

/** How many are out and not watched. What is over is all out, also what Enten never saw a file of. */
function behindOf({ airing, totalUnits, out, done }: LibraryItem): number {
	return Math.max(0, (airing === "FINISHED" ? Math.max(out, totalUnits ?? 0) : out) - done);
}

function outcomeOf(item: LibraryItem): Outcome {
	const { status, done, totalUnits } = item;
	if (status === "completed" || status === "repeating" || (totalUnits !== null && totalUnits > 0 && done >= totalUnits)) return "finished";
	if (status === "dropped" || status === "paused") return status;
	if (done === 0) return "notStarted";
	return behindOf(item) > 0 ? "behind" : "current";
}

function tallyOf(rows: ReadonlyArray<RecapRow>): RecapTally {
	const items = rows.flatMap(({ item }) => (item ? [item] : []));
	const keeps = rows.filter(({ pick }) => pick === "keep");
	const count = (wanted: Outcome): number => rows.filter(({ outcome }) => outcome === wanted).length;
	const best = items.reduce<RecapTally["best"]>((top, { title, score }) => (score !== null && score > (top?.score ?? 0) ? { title, score } : top), null);
	return {
		best,
		total: rows.length,
		counts: Object.fromEntries(OUTCOMES.map((one) => [one, count(one)])) as Record<Outcome, number>,
		episodes: items.reduce((sum, { done }) => sum + done, 0),
		hours: Math.round(items.reduce((sum, { done, minutes }) => sum + done * (minutes ?? EPISODE), 0) / 60),
		kept: keeps.length === 0 ? null : keeps.filter(({ outcome }) => outcome === "finished").length / keeps.length,
	};
}

/**
 * How a season went (F74): what of it is in the library, and what was kept or maybe and never came there. `undefined` until both are known.
 *
 * Trap: the tracker is asked only when something picked is not in the library, for its name and cover.
 *
 * @example
 * ```ts
 * const recap = useRecap({ season: "fall", year: 2026 });
 * ```
 */
export default function useRecap({ season, year }: SeasonName): { rows: ReadonlyArray<RecapRow>; tally: RecapTally } | undefined {
	// Hooks
	const enabled = isTauriRuntime();
	const { data: library } = useQuery({ ...libraryListOptions("anime"), enabled });
	const { data: said, isPending } = useQuery({ ...seasonPicksOptions(season, year), enabled });

	// Constants
	const picks = new Map((said ?? []).map(({ seriesRef, pick }) => [seriesKey({ seriesRef, seriesId: null }), pick]));
	const shelf = new Map((library ?? []).map((item) => [seriesKey(item), item]));
	const missing = [...picks].filter(([key, pick]) => pick !== "skip" && !shelf.has(key));

	// Dependant Hooks
	const { data: chart } = useQuery({ ...seriesSeasonOptions("anime", season, year), enabled: enabled && library !== undefined && missing.length > 0 });

	if (!library || isPending) return undefined;

	// Constants
	const byKey = new Map((chart ?? []).map((one) => [seriesKey(one), one]));
	const here = [...shelf]
		.filter(([key, item]) => (item.season === season.toUpperCase() && item.year === year) || (picks.has(key) && picks.get(key) !== "skip"))
		.map(([key, item]): RecapRow => ({ key, item, series: null, pick: picks.get(key) ?? null, outcome: outcomeOf(item), behind: behindOf(item) }));
	const gone = missing.flatMap(([key, pick]): Array<RecapRow> => {
		const series = byKey.get(key);
		return series ? [{ key, item: null, series, pick, outcome: "notAdded", behind: 0 }] : [];
	});
	// Not by score: a row would move away under the star that was pressed.
	const rows = [...here, ...gone].sort(
		(a, b) => OUTCOMES.indexOf(a.outcome) - OUTCOMES.indexOf(b.outcome) || (a.item ?? a.series).title.localeCompare((b.item ?? b.series).title),
	);

	return { rows, tally: tallyOf(rows) };
}
