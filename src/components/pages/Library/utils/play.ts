import type { LibraryItem } from "@/api/Library/index.ts";
import type { PlayTarget } from "@/stores/playerStore.ts";

/**
 * The next episode of a series, when it is on this computer. Manga has no player: its reader is M10.
 *
 * @example
 * ```ts
 * const target = targetOfItem(item);
 * if (target) play(target);
 * ```
 */
export function targetOfItem({ mode, next, seriesId, title, cover }: LibraryItem): PlayTarget | null {
	if (mode !== "anime" || !next || next.fileId === null) return null;
	return { fileId: next.fileId, seriesId, series: title, cover, unit: { kind: next.kind, number: next.number }, name: next.title, path: null };
}
