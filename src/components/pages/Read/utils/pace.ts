import type { Size } from "./spreads.ts";

/** `s`: seconds for a page, for as much of a strip as it is wide, or for a thousand letters. `turns`: from how many it was learned. */
export type Pace = { s: number; turns: number };

export type Paces = { paged: Pace | null; webtoon: Pace | null; novel: Pace | null };

export const NO_PACES: Paces = { paged: null, webtoon: null, novel: null };

const KEY = "enten.pace";
/** With fewer it is only a guess. */
const ENOUGH = 10;
/** The last ones count the most: one reads another series at another pace. */
const NEWEST = 0.12;
/** Faster is leafing through, and longer is being away. */
const LEAST_S = 1;
const MOST_S = { paged: 180, webtoon: 60 };
/** More pages at once is a jump. */
const MOST_PAGES = 2;
/** For a thousand letters. */
const LETTERS_S = { least: 12, most: 300 };
/** Fewer say little, and more at once is a jump. */
const LETTERS = { least: 500, most: 6000 };

function isPace(value: unknown): value is Pace {
	return typeof value === "object" && value !== null && "s" in value && "turns" in value && Number.isFinite(value.s) && Number.isFinite(value.turns);
}

export function readPaces(): Paces {
	try {
		const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
		const of = (kind: string): Pace | null => {
			const value: unknown = typeof kept === "object" && kept !== null ? Reflect.get(kept, kind) : null;
			return isPace(value) ? value : null;
		};
		return { paged: of("paged"), webtoon: of("webtoon"), novel: of("novel") };
	} catch {
		return NO_PACES;
	}
}

export function forgetPaces(): void {
	try {
		localStorage.removeItem(KEY);
	} catch {
		// Nothing was kept then.
	}
}

/** How much of the reading a page is: one, or in a strip its height for every width. */
export function weightOf(size: Size, webtoon: boolean): number {
	return webtoon ? size.height / size.width : 1;
}

/**
 * Learns from one turn forward. `null`: it says nothing about how fast one reads.
 *
 * @example
 * ```ts
 * learned({ s: 10, turns: 20 }, { seconds: 24, weight: 2, pages: 2 }, false); // { s: 10.24, turns: 21 }
 * ```
 */
export function learned(before: Pace | null, turn: { seconds: number; weight: number; pages: number }, webtoon: boolean): Pace | null {
	if (turn.pages < 1 || turn.pages > MOST_PAGES || turn.weight <= 0) return null;
	const s = turn.seconds / turn.weight;
	if (s < (webtoon ? LEAST_S / 4 : LEAST_S) || s > (webtoon ? MOST_S.webtoon : MOST_S.paged)) return null;
	return withOne(before, s);
}

function withOne(before: Pace | null, s: number): Pace {
	if (before === null) return { s, turns: 1 };
	// At first all of them count the same.
	const part = Math.max(NEWEST, 1 / (before.turns + 1));
	return { s: before.s + (s - before.s) * part, turns: before.turns + 1 };
}

/**
 * Learns from the letters that went by in a novel. `wait`: too few to say anything yet. `skip`: that was no reading.
 *
 * @example
 * ```ts
 * learnedLetters(null, { seconds: 40, letters: 800 }); // { s: 50, turns: 1 }
 * ```
 */
export function learnedLetters(before: Pace | null, { seconds, letters }: { seconds: number; letters: number }): Pace | "wait" | "skip" {
	const s = (seconds * 1000) / Math.max(1, letters);
	if (letters < 0 || letters > LETTERS.most) return "skip";
	if (letters < LETTERS.least) return seconds > (LETTERS_S.most * LETTERS.least) / 1000 ? "skip" : "wait";
	return s < LETTERS_S.least || s > LETTERS_S.most ? "skip" : withOne(before, s);
}

export function keepPace(kind: keyof Paces, pace: Pace): void {
	try {
		localStorage.setItem(KEY, JSON.stringify({ ...readPaces(), [kind]: pace }));
	} catch {
		// It is learned again.
	}
}

/** Minutes for this much, or `null` as long as nobody knows. 0: less than one. */
export function minutesFor(weight: number, pace: Pace | null): number | null {
	if (pace === null || pace.turns < ENOUGH) return null;
	const minutes = (weight * pace.s) / 60;
	return minutes < 1 ? 0 : Math.round(minutes);
}
