import type { AnimeSeason, PartialDate, SeasonSeries } from "@/api/Search/index.ts";

const DAY = 24 * 60 * 60_000;
const WEEK = 7 * DAY;

/** By quarter, from January: anime starts in the first weeks of each. */
const SEASONS: ReadonlyArray<{ season: AnimeSeason; mark: string }> = [
	{ season: "winter", mark: "冬" },
	{ season: "spring", mark: "春" },
	{ season: "summer", mark: "夏" },
	{ season: "fall", mark: "秋" },
];

export type SeasonSpan = { season: AnimeSeason; mark: string; year: number; start: number; end: number };

/** The season `at` falls in, or the one `shift` after it. `end` is the start of the next. */
export function seasonAt(at: number, shift = 0): SeasonSpan {
	const day = new Date(at);
	const count = day.getFullYear() * 4 + Math.floor(day.getMonth() / 3) + shift;
	const year = Math.floor(count / 4);
	const quarter = count - year * 4;
	const { season, mark } = SEASONS[quarter] as (typeof SEASONS)[number];
	return { season, mark, year, start: new Date(year, quarter * 3, 1).getTime(), end: new Date(year, quarter * 3 + 3, 1).getTime() };
}

/** A series on the chart. `end` is `null` while nobody has said when it ends. */
export type SeasonBar = { series: SeasonSeries; start: number; end: number | null };

export function timeOf(date: PartialDate | null): number | null {
	if (!date || date.year === null || date.month === null) return null;
	return new Date(date.year, date.month - 1, date.day ?? 1).getTime();
}

/** When its last episode is out: what AniList says, else a week for each one left. */
export function endOf({ ends, episodes, nextAiring }: SeasonSeries, start: number): number | null {
	const known = ends?.day === null ? null : timeOf(ends);
	if (known !== null) return known;
	if (episodes === null) return null;
	return nextAiring ? nextAiring.at + (episodes - nextAiring.unit) * WEEK : start + (episodes - 1) * WEEK;
}

/**
 * The `count` series to draw: yours, then the ones most people wait for, and from top to bottom as they start. One without a month has no
 * place on the chart.
 *
 * @example
 * ```ts
 * const bars = barsOf(series, 7);
 * ```
 */
export function barsOf(series: ReadonlyArray<SeasonSeries>, count: number): Array<SeasonBar> {
	return [...series]
		.sort((a, b) => Number(b.mine) - Number(a.mine))
		.flatMap((one): Array<SeasonBar> => {
			const start = timeOf(one.starts);
			return start === null ? [] : [{ series: one, start, end: endOf(one, start) }];
		})
		.slice(0, count)
		.sort((a, b) => a.start - b.start);
}

/** Where `at` is in the season, from 0 to 1. */
export function placeIn({ start, end }: SeasonSpan, at: number): number {
	return Math.min(1, Math.max(0, (at - start) / (end - start)));
}

/** The week of the season `at` is in, from 1 to 13: the days a season has over thirteen weeks are its last one's. */
export function weekIn({ start }: SeasonSpan, at: number): number {
	return Math.min(13, Math.floor((at - start) / WEEK) + 1);
}
