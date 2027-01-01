import { MOTION_EASE_SMOOTH, SPRING_LAYOUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { useEffect, useState } from "react";

import type { Transition, Variants } from "motion/react";

/** How long the panel waits for the list before it opens without it. Reading it takes a few milliseconds, so this is rarely used up. */
const LIST_WAIT_MS = 150;
/** The panel has all but landed (its own spring): from here a second movement no longer reads as part of the first. */
const LAND_MS = 160;
/** Rows further down start with this one, so a long list is not slower than a short one. */
const LAST_IN_LINE = 11;

/** The dialog growing or shrinking to what it shows. */
export const STAGE_SPRING: Transition = SPRING_LAYOUT;

/** One view of the dialog taking the place of another: the old one is gone before the new one comes. */
export const VIEW_FADE: Variants = {
	hidden: { opacity: 0 },
	shown: { opacity: 1, transition: { duration: 0.2, ease: MOTION_EASE_SMOOTH } },
	gone: { opacity: 0, transition: { duration: 0.1 } },
};

/** A row coming in after the ones above it. `custom` is its place in the list, from 0. */
export const ROW_RISE: Variants = {
	hidden: { opacity: 0, y: 10 },
	shown: (place: number) => ({ opacity: 1, y: 0, transition: { duration: 0.3, ease: MOTION_EASE_SMOOTH, delay: Math.min(place, LAST_IN_LINE) * 0.028 } }),
};

/** Where each group's heading stands in the whole list, and last, where the next thing after them does. */
export function groupPlaces(groups: ReadonlyArray<{ rows: ReadonlyArray<unknown> }>): Array<number> {
	const places = [0];
	for (const { rows } of groups) places.push(places[places.length - 1] + rows.length + 1);
	return places;
}

/** `false` until `on` has been true for `ms`. */
function useAfter(on: boolean, ms: number): boolean {
	// State
	const [passed, setPassed] = useState<boolean>(false);

	// Effects
	useEffect(() => {
		if (!on) return;
		const timer = window.setTimeout(() => setPassed(true), ms);
		return (): void => window.clearTimeout(timer);
	}, [on, ms]);

	return passed;
}

/**
 * The order Share opens in: read the list, lift the panel at its full height, then bring the rows in.
 *
 * Why it waits: opened at once, the panel was one line tall and jumped to the list's height while it was still lifting.
 *
 * @example
 * ```ts
 * const { shown, landed } = useShareReveal(open, tab === "export" && list.loading);
 * ```
 */
export function useShareReveal(open: boolean, loading: boolean): { shown: boolean; landed: boolean } {
	// Hooks
	const waited = useAfter(open, LIST_WAIT_MS);

	// State — once it is open, a tab that is still loading must not close it again.
	const [ready, setReady] = useState<boolean>(false);
	if (open && !ready && (!loading || waited)) setReady(true);

	// Constants
	const shown = open && ready;

	return { shown, landed: useAfter(shown, LAND_MS) };
}
