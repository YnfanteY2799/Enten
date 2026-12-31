import { seriesKey } from "@/utils/functions/seriesRef.ts";

import type { LibraryItem, StoryPart } from "@/api/Library/index.ts";

/** AniList's words for what stands beside the main line, whatever its format. */
const BESIDE: ReadonlySet<string> = new Set(["SIDE_STORY", "SUMMARY", "COMPILATION", "CONTAINS"]);
const SHORT: ReadonlySet<string> = new Set(["MOVIE", "OVA", "MUSIC"]);
/** The last episodes of a story can be a special. Then they are not beside it. */
const ON_THE_LINE: ReadonlySet<string> = new Set(["PREQUEL", "SEQUEL", "PARENT"]);

/** `out`: not in the library. `kept`: in it, and not begun. */
export type PartState = "done" | "going" | "kept" | "out";

/**
 * A film, an OVA, a side story or a recap: what *Films and extras* hides. The series of the page is always in sight.
 *
 * @example
 * ```ts
 * line.filter((part) => !isExtra(part, seriesKey(here)));
 * ```
 */
export function isExtra({ relation, series }: StoryPart, here: string): boolean {
	if (seriesKey(series) === here) return false;
	return BESIDE.has(relation) || SHORT.has(series.format ?? "") || (series.format === "SPECIAL" && !ON_THE_LINE.has(relation));
}

export function stateOf(item: LibraryItem | undefined): PartState {
	if (!item) return "out";
	if (item.status === "completed" || (item.totalUnits !== null && item.done >= item.totalUnits)) return "done";
	return item.done > 0 || (item.next?.fraction ?? 0) > 0 ? "going" : "kept";
}

/** `count` parts of a long story with the one at `at` among them. */
export function around<T>(parts: ReadonlyArray<T>, at: number, count: number): ReadonlyArray<T> {
	const from = Math.min(Math.max(0, at - Math.floor(count / 3)), Math.max(0, parts.length - count));
	return parts.slice(from, from + count);
}
