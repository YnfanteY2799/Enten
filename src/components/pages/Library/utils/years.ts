import { sortShelf } from "./shelf.ts";

import type { LibraryItem } from "@/api/Library/index.ts";

/** A year that has a series, with the one whose cover stands for it. */
export type YearEntry = { year: number; item: LibraryItem };
export type Decade = { from: number; to: number; years: ReadonlyArray<YearEntry> };

/**
 * The years of the shelf by decade, the newest first. Only years and decades that have a series: an empty one is nothing to choose.
 *
 * @example
 * ```ts
 * decadesOf(items); // [{ from: 2020, to: 2029, years: [{ year: 2026, item }, { year: 2023, item }] }]
 * ```
 */
export function decadesOf(items: ReadonlyArray<LibraryItem>): ReadonlyArray<Decade> {
	const found = new Map<number, LibraryItem>();
	for (const item of sortShelf(items, "recent", "all")) if (item.year !== null && !found.has(item.year)) found.set(item.year, item);
	const years = [...found].map(([year, item]) => ({ year, item })).sort((a, b) => b.year - a.year);
	const starts = [...new Set(years.map(({ year }) => Math.floor(year / 10) * 10))];
	return starts.map((from) => ({ from, to: from + 9, years: years.filter(({ year }) => year >= from && year <= from + 9) }));
}
