import { findPath, shelfPath } from "./shelf.ts";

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

/** How a series goes on: the next one is here and plays, is here to read, or is looked for. */
export type GoOn = { kind: "play"; target: PlayTarget } | { kind: "find" | "here"; path: string };

/**
 * What *Watch E12*, *Find E12* and the key P do for a series. `null` when nothing comes next.
 *
 * A chapter that is here goes to its Series page until the reader exists (M10).
 *
 * @example
 * ```ts
 * goOnOf(item); // { kind: "find", path: "/Series/12?find=5" }
 * ```
 */
export function goOnOf(item: LibraryItem): GoOn | null {
	if (!item.next) return null;
	const target = targetOfItem(item);
	if (target) return { kind: "play", target };
	return item.next.fileId === null ? { kind: "find", path: findPath(item) } : { kind: "here", path: shelfPath(item) };
}
