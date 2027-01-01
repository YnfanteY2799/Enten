import type { CalendarItem } from "@/api/Rules/index.ts";

/** Where a card is in its day: how far from the left, and under how many others. */
export type Placed = { item: CalendarItem; x: number; lane: number };

/** How much of the day is over, from 0 to 1, as the clock on the wall says it. */
export function partOfDay(at: number): number {
	const time = new Date(at);
	return (time.getHours() * 60 + time.getMinutes()) / (24 * 60);
}

/**
 * Puts the cards of a day on its hours, which are `axis` pixels wide. One that would lie on another goes to the next lane that is free there.
 *
 * @example
 * ```ts
 * const placed = placeDay(day.items, 640, 208);
 * ```
 */
export function placeDay(items: ReadonlyArray<CalendarItem>, axis: number, width: number): Array<Placed> {
	const ends: Array<number> = [];
	return [...items]
		.sort((a, b) => partOfDay(a.next.at) - partOfDay(b.next.at))
		.map((item) => {
			const x = partOfDay(item.next.at) * axis;
			const free = ends.findIndex((end) => end <= x);
			const lane = free < 0 ? ends.length : free;
			ends[lane] = x + width;
			return { item, x, lane };
		});
}

export const lanesIn = (placed: ReadonlyArray<Placed>): number => placed.reduce((most, { lane }) => Math.max(most, lane + 1), 1);
