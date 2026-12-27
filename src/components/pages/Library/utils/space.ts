import { formatSizeBytes } from "@/utils/functions/helpers.ts";

import type { IntlState } from "@/utils/i18n/types.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

/** The parts there is room for. */
const MOST = 5;

/** About how much of a series on this computer is watched or read: its files are taken as equally large. */
export function seenBytes({ bytes, onDisk, waiting }: LibraryItem): number {
	return onDisk > 0 ? (bytes * (onDisk - waiting)) / onDisk : 0;
}

/** How much of it you watched or read, in words. */
export function seenLine(seen: number, all: number, mode: Mode, t: IntlState["t"]): string {
	const key = seen === 0 ? "library.space.unseen" : seen >= all ? "library.space.all" : "library.space.seen";
	return t(key, { mode, size: formatSizeBytes(seen) });
}

export function sizeOf(items: ReadonlyArray<LibraryItem>, size: (item: LibraryItem) => number = ({ bytes }) => bytes): number {
	return items.reduce((sum, item) => sum + size(item), 0);
}

/** The largest series, and all the others together. One left over is shown itself. */
export function bySize(items: ReadonlyArray<LibraryItem>): { large: ReadonlyArray<LibraryItem>; rest: ReadonlyArray<LibraryItem> } {
	const sorted = items.filter(({ bytes }) => bytes > 0).sort((a, b) => b.bytes - a.bytes);
	return sorted.length <= MOST ? { large: sorted, rest: [] } : { large: sorted.slice(0, MOST - 1), rest: sorted.slice(MOST - 1) };
}
