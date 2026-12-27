export type YearSpan = readonly [from: number, to: number];

/** The most years written under the chart. */
const MOST_TICKS = 8;

/**
 * The decades that have a series, with how many. The newest first: that is where most of a library is.
 *
 * @example
 * ```ts
 * decadesOf([1998, 2026], [1998, 2011, 2023]); // [{ from: 2020, to: 2029, count: 1 }, …]
 * ```
 */
export function decadesOf([first, last]: YearSpan, years: ReadonlyArray<number>): ReadonlyArray<{ from: number; to: number; count: number }> {
	const start = Math.floor(first / 10) * 10;
	return Array.from({ length: Math.floor((last - start) / 10) + 1 }, (_, index) => {
		const from = start + index * 10;
		return { from, to: from + 9, count: years.filter((year) => year >= from && year <= from + 9).length };
	})
		.filter(({ count }) => count > 0)
		.reverse();
}

/** The years to write under the chart: round ones, and the first and the last. */
export function ticksOf([first, last]: YearSpan): ReadonlyArray<number> {
	const step = [1, 2, 5, 10, 20, 50].find((size) => (last - first) / size <= MOST_TICKS) ?? 100;
	const round = Array.from({ length: Math.floor(last / step) - Math.ceil(first / step) + 1 }, (_, index) => (Math.ceil(first / step) + index) * step);
	// One right beside an end would run into it.
	const apart = step * 0.6;
	return [...new Set([first, ...round.filter((year) => year - first >= apart && last - year >= apart), last])];
}
