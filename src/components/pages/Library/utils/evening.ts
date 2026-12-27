import type { LibraryItem } from "@/api/Library/index.ts";

/** The choices of *How long do you have?*, in minutes. `null`: any. */
export const TIMES = [null, 20, 40, 60, 120] as const;
export type Time = (typeof TIMES)[number];

/** What fits of a series, from the next one on. */
export type Fit = { count: number; minutes: number };

/** Nobody counts these. Tonight on Home takes the same. */
const EPISODE = 24;
const CHAPTER = 7;
const VOLUME = 60;

/** How long one of them takes, in minutes. */
export function usualMinutes({ next, mode, minutes }: Pick<LibraryItem, "next" | "mode" | "minutes">): number {
	const kind = next?.kind ?? (mode === "anime" ? "episode" : "chapter");
	return kind === "volume" ? VOLUME : kind === "chapter" ? CHAPTER : (minutes ?? EPISODE);
}

/**
 * How many of the next ones that are here fit in `time` minutes, one after another. `null`: not even the first. One that is begun counts for what
 * is left of it.
 *
 * @example
 * ```ts
 * fitting(item, 60); // { count: 2, minutes: 47 }
 * ```
 */
export function fitting(item: LibraryItem, time: number): Fit | null {
	const { next, ready } = item;
	if (!next || ready === 0) return null;
	const usual = usualMinutes(item);
	const first = (next.durationS ? next.durationS / 60 : usual) * (1 - next.fraction);
	if (first > time) return null;
	const count = 1 + Math.min(ready - 1, Math.floor((time - first) / usual));
	return { count, minutes: Math.max(1, Math.round(first + (count - 1) * usual)) };
}

/** The first longer time that something fits in. `null`: any. */
export function longerTime(pool: ReadonlyArray<LibraryItem>, time: number): Time {
	return TIMES.find((other) => other !== null && other > time && pool.some((item) => fitting(item, other))) ?? null;
}
