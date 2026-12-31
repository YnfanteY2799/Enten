import type { Unit } from "@/api/Library/index.ts";

/** What the episodes or chapters can be narrowed to, in the order of the buttons. */
export const UNIT_SHOWS = ["todo", "here", "missing", "watched", "soon"] as const;
export type UnitShow = (typeof UNIT_SHOWS)[number];

/** Fewer than this are seen at once, so there is nothing to narrow. */
const LEAST = 6;

const FITS: Record<UnitShow, (unit: Unit) => boolean> = {
	todo: ({ state, skipped }) => state !== "watched" && state !== "upcoming" && !skipped,
	here: ({ file }) => file !== null && !file.missing,
	missing: ({ state }) => state === "missing",
	watched: ({ state }) => state === "watched",
	soon: ({ state }) => state === "upcoming",
};

export type ShowCount = { value: UnitShow; count: number };

/**
 * The buttons that would change what is on the page. One that leaves nothing, or everything, is left out.
 *
 * @example
 * ```ts
 * showsOf(units); // [{ value: "todo", count: 11 }, { value: "missing", count: 9 }]
 * ```
 */
export function showsOf(units: ReadonlyArray<Unit>): ReadonlyArray<ShowCount> {
	if (units.length < LEAST) return [];
	return UNIT_SHOWS.map((value) => ({ value, count: units.filter(FITS[value]).length })).filter(({ count }) => count > 0 && count < units.length);
}

export const fits = (unit: Unit, show: UnitShow | null): boolean => show === null || FITS[show](unit);
