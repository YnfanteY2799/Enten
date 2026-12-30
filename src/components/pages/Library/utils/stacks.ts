import type { Franchise, LibraryItem } from "@/api/Library/index.ts";

/** Series of one story behind one card. `parts` are in order: two or more. */
export type Stack = { id: number; title: string; parts: ReadonlyArray<LibraryItem> };

/** A place on the shelf: a series, or the part that stands for its story. */
export type Slot = { item: LibraryItem; stack: Stack | null };

const isOver = ({ status, done, totalUnits, skipped }: LibraryItem): boolean =>
	status === "completed" || status === "dropped" || (totalUnits !== null && done + skipped >= totalUnits);

/**
 * The part to go on with: the one you are in, else the first that is not over, else the first. Of two you are in, the one touched last.
 *
 * @example
 * ```ts
 * partToShow([season1, film, season2]); // season2
 * ```
 */
export function partToShow(parts: ReadonlyArray<LibraryItem>): LibraryItem | undefined {
	const going = parts.filter((part) => !isOver(part) && (part.status === "current" || part.status === "repeating"));
	const [last] = [...going].sort((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0));
	return last ?? parts.find((part) => !isOver(part)) ?? parts[0];
}

/**
 * Puts the parts of one story on one card (D-88), at the place of the first of them. Only the ones in `items` count, and one alone is a card
 * like any other.
 *
 * @example
 * ```ts
 * foldShelf([season2, other, season1], [{ id: 4, title: "Season 1", seriesIds: [4, 9] }]); // [{ item: season2, stack }, { item: other, stack: null }]
 * ```
 */
export function foldShelf(items: ReadonlyArray<LibraryItem>, franchises: ReadonlyArray<Franchise>): ReadonlyArray<Slot> {
	const here = new Map(items.map((item) => [item.seriesId, item]));
	const stacks = new Map<number, Stack>();
	for (const { id, title, seriesIds } of franchises) {
		const parts = seriesIds.map((seriesId) => here.get(seriesId)).filter((item) => item !== undefined);
		if (parts.length < 2) continue;
		const stack: Stack = { id, title, parts };
		for (const { seriesId } of parts) stacks.set(seriesId, stack);
	}
	const placed = new Set<Stack>();
	return items.flatMap((item): Array<Slot> => {
		const stack = stacks.get(item.seriesId);
		if (!stack) return [{ item, stack: null }];
		if (placed.has(stack)) return [];
		placed.add(stack);
		return [{ item: partToShow(stack.parts) ?? item, stack }];
	});
}

/** The address of the shelf with this story open, or closed again. */
export function stackPath(params: URLSearchParams, id: number | null): string {
	const next = new URLSearchParams(params);
	if (id === null) next.delete("franchise");
	else next.set("franchise", String(id));
	return `?${next.toString()}`;
}

/** The story that is open. The address can name any of its parts. */
export function isOpen({ id, parts }: Stack, open: number | null): boolean {
	return open !== null && (id === open || parts.some(({ seriesId }) => seriesId === open));
}
