import { unitLabel } from "./words.ts";

import type { LibraryFile, SeriesDetail, Unit } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** A file that can be shared, with the name it has in the list. */
export type ShareFile = { file: LibraryFile; label: string };

/** "Episode 5", or "Episode 1–12" for one file that holds them all. */
function labelOf(unit: Unit, file: LibraryFile, t: IntlState["t"]): string {
	const name = unitLabel(unit, t);
	return file.unitTo !== null && file.unitTo > unit.number ? `${name}–${file.unitTo}` : name;
}

/**
 * Every file of a series that is here, once each: the episodes, chapters and volumes in their order, then the extras.
 *
 * @example
 * ```ts
 * const files = shareFiles(detail, t);
 * ```
 */
export function shareFiles({ units, extras }: SeriesDetail, t: IntlState["t"]): ReadonlyArray<ShareFile> {
	const seen = new Map<number, ShareFile>();
	for (const unit of units) {
		const { file } = unit;
		if (file && !file.missing && !seen.has(file.id)) seen.set(file.id, { file, label: labelOf(unit, file, t) });
	}
	for (const file of extras) if (!file.missing && !seen.has(file.id)) seen.set(file.id, { file, label: file.name });
	return [...seen.values()];
}
