import type { LibraryItem } from "@/api/Library/index.ts";
import type { Goal } from "./finish.ts";

export type Arrival = { item: LibraryItem; at: number; unit: number };
/** `goals`: what the user wants to be done with on that day. */
export type WeekDay = { key: string; at: number; arrivals: ReadonlyArray<Arrival>; goals: ReadonlyArray<Goal> };

const DAYS = 7;

/** Every next episode or chapter with a date, the soonest first. */
export function arrivalsOf(items: ReadonlyArray<LibraryItem>): ReadonlyArray<Arrival> {
	return items
		.flatMap((item) => (item.nextAiring && item.nextAiring.at > Date.now() && item.status !== "dropped" ? [{ item, ...item.nextAiring }] : []))
		.sort((a, b) => a.at - b.at);
}

/** Today and the six days after it, with what comes out and what is to be finished on each. By the calendar, so a day with a change of the clock is one day too. */
export function weekOf(arrivals: ReadonlyArray<Arrival>, goals: ReadonlyArray<Goal>): ReadonlyArray<WeekDay> {
	const today = new Date();
	const start = (plus: number): number => new Date(today.getFullYear(), today.getMonth(), today.getDate() + plus).getTime();
	return Array.from({ length: DAYS }, (_, index) => ({
		key: `day-${index}`,
		at: start(index),
		arrivals: arrivals.filter(({ at }) => at >= start(index) && at < start(index + 1)),
		goals: goals.filter(({ by }) => by >= start(index) && by < start(index + 1)),
	}));
}
