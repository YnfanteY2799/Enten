import type { LibraryItem } from "@/api/Library/index.ts";

export const PLAN_SORTS = ["mine", "priority", "short", "new"] as const;
export type PlanSort = (typeof PLAN_SORTS)[number];

/** Minutes an episode or a chapter takes, when all that is known is how many there are. */
const TYPICAL_MINUTES = { anime: 24, manga: 7 } as const;

/** The user's order. One that has no place yet comes after, the first added first. */
const byPlace = (a: LibraryItem, b: LibraryItem): number =>
	(a.plan?.position ?? Number.MAX_SAFE_INTEGER) - (b.plan?.position ?? Number.MAX_SAFE_INTEGER) || a.addedAt - b.addedAt;

const ORDERS: Record<PlanSort, (a: LibraryItem, b: LibraryItem) => number> = {
	mine: () => 0,
	priority: (a, b) => Number(b.plan?.starred ?? false) - Number(a.plan?.starred ?? false),
	short: (a, b) => (a.totalUnits ?? Number.MAX_SAFE_INTEGER) - (b.totalUnits ?? Number.MAX_SAFE_INTEGER),
	new: (a, b) => (b.year ?? 0) - (a.year ?? 0),
};

/** The planned series, in one of the four orders. What is equal keeps the user's own. */
export function sortPlan(items: ReadonlyArray<LibraryItem>, sort: PlanSort): Array<LibraryItem> {
	return items.filter((item) => item.status === "planning").sort((a, b) => ORDERS[sort](a, b) || byPlace(a, b));
}

/** About how long all of it takes, in hours. A series nobody knows the length of is left out. */
export function planHours(items: ReadonlyArray<LibraryItem>): number {
	const minutes = items.reduce((sum, { totalUnits, done, mode }) => sum + Math.max(0, (totalUnits ?? 0) - done) * TYPICAL_MINUTES[mode], 0);
	return Math.round(minutes / 60);
}

/** `ids` with the one at `from` moved to `to`. */
export function moved(ids: ReadonlyArray<number>, from: number, to: number): Array<number> {
	const next = [...ids];
	const [one] = next.splice(from, 1);
	if (one !== undefined) next.splice(to, 0, one);
	return next;
}
