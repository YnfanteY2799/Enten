import { create } from "zustand";

type PickedState = {
	/** *Select* is on: a press on a card picks it. */
	on: boolean;
	ids: ReadonlySet<number>;
	/** The last one that was pressed: Shift picks from there. */
	from: number | null;
	/** What is on the shelf now, in its order. */
	shelf: ReadonlyArray<number>;
	start: () => void;
	stop: () => void;
	lay: (shelf: ReadonlyArray<number>) => void;
	/** Picks a card or lets go of it. `reach`: everything from the last one up to it. */
	press: (seriesId: number, reach: boolean) => void;
	pick: (ids: ReadonlyArray<number>) => void;
};

const NONE: ReadonlySet<number> = new Set();

/**
 * Which cards are selected (F71). A store of its own, so that a press draws one card again and not the whole shelf.
 *
 * Trap: a card that the filter hides stays picked and comes back picked. Only the ones on the shelf count, so ask `pickedOf`.
 *
 * @example
 * ```ts
 * const picked = usePicked((state) => state.ids.has(seriesId));
 * ```
 */
export const usePicked = create<PickedState>((set) => ({
	on: false,
	ids: NONE,
	from: null,
	shelf: [],
	start: () => set({ on: true, ids: NONE, from: null }),
	stop: () => set({ on: false, ids: NONE, from: null }),
	lay: (shelf) => set({ shelf }),
	press: (seriesId, reach) =>
		set(({ ids, from, shelf }) => {
			const next = new Set(ids);
			const [a, b] = [from === null ? -1 : shelf.indexOf(from), shelf.indexOf(seriesId)];
			if (reach && a >= 0 && b >= 0) for (const id of shelf.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(id);
			else if (!next.delete(seriesId)) next.add(seriesId);
			return { on: true, ids: next, from: seriesId };
		}),
	pick: (ids) => set({ ids: new Set(ids), from: null }),
}));
