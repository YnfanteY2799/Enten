import type { Duplicate, DuplicateFile, LibraryItem } from "@/api/Library/index.ts";

/** What the user marked in a series, by episode. One that is not in it has what Enten proposes. */
export type Marks = ReadonlyMap<number, ReadonlySet<number>>;

export const NO_MARKS: Marks = new Map();

/** A series with the episodes it has more than once. */
export type DuplicateSeries = { item: LibraryItem; units: ReadonlyArray<Duplicate> };

const NONE: ReadonlySet<number> = new Set();

/** It is used by something else, so it only goes when the user marks it. */
export function isInUse({ shared, origin }: DuplicateFile): boolean {
	return shared || origin === "import";
}

/** What Enten marks by itself: every file but the best one. Nothing of a favorite while `storage.favourites` is on: `spared`. */
export function proposed({ files, keep, keepBoth }: Duplicate, spared: boolean): ReadonlySet<number> {
	if (keepBoth || spared) return NONE;
	return new Set(files.filter((file) => file.id !== keep && !isInUse(file)).map(({ id }) => id));
}

/** How many of the files can go: one has to stay, unless a volume has the chapter. */
function mostToGo({ files, within }: Duplicate): number {
	return within === null ? files.length - 1 : files.length;
}

/** The files of an episode that go to the bin. Never all there is of it, also when the list changed since they were marked. */
export function markedOf(unit: Duplicate, marks: Marks, spared: boolean): ReadonlySet<number> {
	const own = marks.get(unit.unitId);
	if (unit.keepBoth || !own) return proposed(unit, spared);
	const there = unit.files.filter(({ id }) => own.has(id));
	return there.length <= mostToGo(unit) ? new Set(there.map(({ id }) => id)) : proposed(unit, spared);
}

/** Marks a file, or takes the mark away. When it was the last one that stays, the best of the others stays instead. */
export function toggleMark(unit: Duplicate, marked: ReadonlySet<number>, fileId: number): ReadonlySet<number> {
	const next = new Set(marked);
	if (next.delete(fileId)) return next;
	next.add(fileId);
	const instead = unit.files.find(({ id }) => id !== fileId);
	if (next.size > mostToGo(unit) && instead) next.delete(instead.id);
	return next;
}

/** What is there more than once, without the best file of each and without what the user keeps. */
export function extraBytes(units: ReadonlyArray<Duplicate>): number {
	return units
		.filter(({ keepBoth }) => !keepBoth)
		.flatMap(({ files, keep }) => files.filter(({ id }) => id !== keep))
		.reduce((sum, { bytes }) => sum + bytes, 0);
}

/** By series, the one with the most to win first, whatever is kept on purpose: *Keep both* must not move it. Those that are not on the shelf now are left out. */
export function bySeries(units: ReadonlyArray<Duplicate>, items: ReadonlyArray<LibraryItem>): ReadonlyArray<DuplicateSeries> {
	const groups = new Map<number, Array<Duplicate>>();
	for (const unit of units) groups.set(unit.seriesId, [...(groups.get(unit.seriesId) ?? []), unit]);
	return items
		.flatMap((item) => {
			const own = groups.get(item.seriesId);
			return own ? [{ item, units: own, size: extraBytes(own.map((unit) => ({ ...unit, keepBoth: false }))) }] : [];
		})
		.sort((a, b) => b.size - a.size);
}
