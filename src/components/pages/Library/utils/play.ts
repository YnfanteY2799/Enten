import { findPath } from "./shelf.ts";
import { unitName } from "./words.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReadTarget } from "@/stores/readerStore.ts";
import type { PlayTarget } from "@/stores/playerStore.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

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
	// Another series that goes in this place has a cover of its own, which is not known here.
	const { of } = next;
	const whose = of ? { seriesId: of.seriesId, series: of.title, cover: null } : { seriesId, series: title, cover };
	return { ...whose, fileId: next.fileId, unit: { kind: next.kind, number: next.number }, name: next.title, path: null };
}

/** How a series goes on: the next one is here and plays, is here and opens in a manga program, or is looked for. */
export type GoOn = { kind: "play"; target: PlayTarget } | { kind: "read"; target: ReadTarget } | { kind: "find"; path: string };

/**
 * What *Watch E12*, *Read Ch. 12*, *Find E12* and the key P do for a series. `null` when nothing comes next.
 *
 * @example
 * ```ts
 * goOnOf(item, t); // { kind: "find", path: "/Series/12?find=5" }
 * ```
 */
export function goOnOf(item: LibraryItem, t: IntlState["t"]): GoOn | null {
	const { next } = item;
	if (!next) return null;
	const target = targetOfItem(item);
	if (target) return { kind: "play", target };
	if (next.fileId === null) return { kind: "find", path: findPath(item) };
	const unit = unitName(next, t);
	return { kind: "read", target: { fileId: next.fileId, name: next.of ? unit : `${item.title} ${unit}` } };
}
