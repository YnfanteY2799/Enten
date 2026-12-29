/**
 * How the cards of a shelf come and go: from the side of the tab you went to, up from below, or out of the wave that a choice of the filter sends.
 */
export type Deal = "left" | "right" | "below" | "wave";

/** Which way a deal goes: -1 left, 1 right, 0 neither. */
export function sideOf(deal: Deal): number {
	return deal === "left" ? -1 : deal === "right" ? 1 : 0;
}

/**
 * Whether two shelves hold the same cards in the same order.
 *
 * Trap: React can read a list twice for one change, and the second one is another array. By identity, a filter would lose its wave to it.
 */
export function isSameShelf<T>(one: ReadonlyArray<T>, other: ReadonlyArray<T>): boolean {
	return one === other || (one.length === other.length && one.every((item, index) => item === other[index]));
}

/** The deal from one place on the bar to another. */
export function dealBetween(from: number, to: number): Deal {
	return to < from ? "left" : to > from ? "right" : "below";
}
