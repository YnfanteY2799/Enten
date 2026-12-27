import { create } from "zustand";

type PointedState = {
	/** The series under the pointer or the focus, or the last one that was. `null` until the user points at one. */
	pointed: number | null;
	/** Picked in the hero itself, so it shows whatever the setting says. */
	held: boolean;
	point: (seriesId: number | null, held?: boolean) => void;
};

/**
 * Which card the hero follows (F155). A store of its own, so that pointing at a card draws the hero again and not the whole shelf.
 *
 * @example
 * ```ts
 * const pointed = usePointed((state) => state.pointed);
 * ```
 */
export const usePointed = create<PointedState>((set) => ({ pointed: null, held: false, point: (pointed, held = false) => set({ pointed, held }) }));
