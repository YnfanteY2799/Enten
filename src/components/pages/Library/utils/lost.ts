import { unitName } from "./words.ts";

import type { LibraryItem, LostFile, UnitKind } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** A series with the files that are not where they were. */
export type LostSeries = { item: LibraryItem; files: ReadonlyArray<LostFile> };

/** What a list of lost files is called: by its unit when all of them have the same one, else files. */
export function lostKind(files: ReadonlyArray<LostFile>): UnitKind | "file" {
	const kind = files[0]?.kind;
	return kind && files.every((one) => one.kind === kind && one.file.unitTo === null) ? kind : "file";
}

/** "E3", "E3 to E4", or the name of a file that is no episode. */
export function lostName({ kind, number, file }: LostFile, t: IntlState["t"]): string {
	if (kind === null || number === null) return t("library.lost.extra");
	const first = unitName({ kind, number }, t);
	return file.unitTo !== null && file.unitTo > number ? t("library.lost.range", { first, last: unitName({ kind, number: file.unitTo }, t) }) : first;
}

/** True when Enten can do something to get it back: a torrent has it, or it has a number to look for. */
export function canReturn({ from, unitId }: LostFile): boolean {
	return from === "torrent" || unitId !== null;
}

/** By series, in the order of the shelf. Those that are not on it now are left out, and so is what waits for its undo. */
export function lostBySeries(files: ReadonlyArray<LostFile>, items: ReadonlyArray<LibraryItem>): ReadonlyArray<LostSeries> {
	const groups = new Map<number, Array<LostFile>>();
	for (const one of files) groups.set(one.seriesId, [...(groups.get(one.seriesId) ?? []), one]);
	return items.flatMap((item) => {
		const own = groups.get(item.seriesId);
		return own ? [{ item, files: own }] : [];
	});
}

/** The address that opens *Get missing* with the numbers left out in the middle only (D-93). */
export function gapsPath(seriesId: number): string {
	return `/Series/${seriesId}?get=gaps`;
}

/** The address of a series that opens *Get missing* with these units only. */
export function findPath(seriesId: number, unitIds: ReadonlyArray<number>): string {
	return `/Series/${seriesId}?get=${unitIds.join(",")}`;
}
