import { itemTime } from "./words.ts";

import type { HomeBlockItem } from "@/api/Home/index.ts";

export type WeekItem = { item: HomeBlockItem; at: number };
export type WeekDay = { start: number; today: boolean; items: Array<WeekItem> };

/** Days on each side of today, when something is still to come. */
const AROUND = 3;

/**
 * Items by the day they came out, in the seven days that end today, or with today in the middle when something is still to come. `others` is
 * what falls outside them: a section never leaves out what it was given.
 *
 * Why `setDate` and not 24 hours: the days a clock changes are longer or shorter.
 *
 * @example
 * ```ts
 * const { days, others } = weekOf(items);
 * ```
 */
export function weekOf(items: ReadonlyArray<HomeBlockItem>, now = Date.now()): { days: Array<WeekDay>; others: Array<HomeBlockItem> } {
	const ahead = items.some((item) => (itemTime(item) ?? 0) > now);
	const today = new Date(now).toDateString();
	const days = Array.from({ length: 7 }, (_, index): WeekDay => {
		const day = new Date(now);
		day.setHours(0, 0, 0, 0);
		day.setDate(day.getDate() + index - (ahead ? AROUND : 6));
		return { start: day.getTime(), today: day.toDateString() === today, items: [] };
	});
	const byDay = new Map(days.map((day) => [new Date(day.start).toDateString(), day]));
	const others: Array<HomeBlockItem> = [];
	for (const item of items) {
		const at = itemTime(item);
		const day = at === null ? undefined : byDay.get(new Date(at).toDateString());
		if (at !== null && day) day.items.push({ item, at });
		else others.push(item);
	}
	for (const day of days) day.items.sort((a, b) => a.at - b.at);
	return { days, others };
}
