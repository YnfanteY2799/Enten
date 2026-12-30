import { usualMinutes } from "./evening.ts";

import type { LibraryItem } from "@/api/Library/index.ts";

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

/** What a day takes: so many of them, or one every so many days. */
export type Rate = { perDay: number; every: number };

/** What it takes to be done by the date of a series (part of F51). */
export type Finish = Rate & {
	/** What is left to watch or read by then. */
	left: number;
	/** What comes out only after that day, and is not in `left`. */
	later: number;
	/** Nobody knows where it ends: `left` is what is out so far. */
	open: boolean;
	/** With today and the day itself. 0 or less: it has passed. */
	days: number;
	/** How long one day of it takes. */
	minutes: number;
};

/** The day of a moment here, as a number that goes up by one a day, also when the clock changes. */
function dayNumber(at: number): number {
	const date = new Date(at);
	return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

/** Noon, `plus` days from today. Noon stays on its day when the computer goes to another time zone. */
export function noonIn(plus: number): number {
	const today = new Date();
	return new Date(today.getFullYear(), today.getMonth(), today.getDate() + plus, 12).getTime();
}

/** How many are out at the end of that day. AniList only dates the next one: the others follow a week apart. */
function outBy({ nextAiring }: LibraryItem, day: number): number {
	if (!nextAiring) return Number.POSITIVE_INFINITY;
	const over = day - dayNumber(nextAiring.at);
	return Math.ceil(nextAiring.unit) - 1 + (over < 0 ? 0 : 1 + Math.floor(over / 7));
}

function leftBy(item: LibraryItem, day: number): Pick<Finish, "left" | "later" | "open"> {
	const { totalUnits, out, skipped } = item;
	// What is passed over is behind you, as far as a date goes.
	const done = item.done + skipped;
	const end = totalUnits === null ? out : Math.min(totalUnits, outBy(item, day));
	return { left: Math.max(0, end - done), later: totalUnits === null ? 0 : totalUnits - Math.max(end, done), open: totalUnits === null };
}

function rateOf(left: number, days: number): Rate {
	if (left <= 0 || days <= 0) return { perDay: 0, every: 0 };
	return left >= days ? { perDay: Math.ceil(left / days), every: 1 } : { perDay: 1, every: Math.floor(days / left) };
}

/**
 * What the date of a series takes, counted from what is left today. `null`: it has no date, or there is nothing left of it.
 *
 * @example
 * ```ts
 * finishOf(item); // { left: 12, perDay: 2, every: 1, days: 6, minutes: 48, later: 0, open: false }
 * ```
 */
export function finishOf(item: LibraryItem): Finish | null {
	const { finishBy, status } = item;
	if (finishBy === null || status === "completed") return null;
	const day = dayNumber(finishBy);
	const days = day - dayNumber(Date.now()) + 1;
	// Once it has passed, what is left is what is out by today.
	const rest = leftBy(item, Math.max(day, dayNumber(Date.now())));
	if (rest.left === 0 && rest.later === 0) return null;
	const rate = rateOf(rest.left, days);
	return { ...rest, ...rate, days, minutes: rate.perDay * usualMinutes(item) };
}

/** The date counts: the card, the hero and *With a date* have it. Not while the series is paused or dropped. */
export function runningOf(item: LibraryItem): Finish | null {
	return item.status === "paused" || item.status === "dropped" ? null : finishOf(item);
}

/** Every series whose date counts, the soonest first, and after them the ones whose date has passed. */
export function goalsOf(items: ReadonlyArray<LibraryItem>): ReadonlyArray<{ item: LibraryItem; by: number; finish: Finish }> {
	return items
		.flatMap((item) => {
			const finish = runningOf(item);
			return finish && item.finishBy !== null ? [{ item, by: item.finishBy, finish }] : [];
		})
		.sort((a, b) => Number(a.finish.days <= 0) - Number(b.finish.days <= 0) || a.by - b.by);
}
export type Goal = ReturnType<typeof goalsOf>[number];

/** Whether a date makes sense for it at all. */
export function canFinish(item: LibraryItem): boolean {
	const { status, totalUnits, out, done, skipped } = item;
	return status !== "completed" && (totalUnits ?? out) > done + skipped;
}

export type Offer = { at: number; rate: Rate | null };

const PACES = [1, 2, 3, 5, 10, 20, 50] as const;
/** Nobody plans further ahead than this by the day. */
const FAR_DAYS = 90;
const OFFERS = 3;

/** Dates to pick in one press: at one, two or three a day, or more of them for a long one. While it still airs, only the day it ends. */
export function offersFor(item: LibraryItem): ReadonlyArray<Offer> {
	const { totalUnits, nextAiring, done, out, skipped } = item;
	const left = (totalUnits ?? out) - done - skipped;
	if (left <= 0) return [];
	if (totalUnits !== null && nextAiring) {
		const weeks = Math.max(0, totalUnits - Math.ceil(nextAiring.unit));
		return [{ at: noonIn(dayNumber(nextAiring.at + weeks * WEEK_MS) - dayNumber(Date.now())), rate: null }];
	}
	const found = PACES.findIndex((pace) => left / pace <= FAR_DAYS);
	const first = found < 0 ? PACES.length - 1 : found;
	const offers = PACES.slice(first, first + OFFERS).map((perDay) => ({ days: Math.ceil(left / perDay), perDay }));
	return offers
		.filter(({ days }, index) => days !== offers[index - 1]?.days)
		.map(({ days, perDay }) => ({ at: noonIn(days - 1), rate: { perDay: Math.min(perDay, left), every: 1 } }));
}
