import { lettersAt } from "./places.ts";
import { useState } from "react";

import type { NovelSpot } from "@/api/Reader/index.ts";
import type { NovelTexts } from "./useTexts.ts";

type WayBack = {
	/** Where a link was pressed. `null`: there is nothing to go back to. */
	cameFrom: NovelSpot | null;
	/** A link was pressed at `spot`, and leads `to`. */
	follow: (spot: NovelSpot, to: NovelSpot) => void;
	forget: () => void;
	/** One is here now. Far past where the link led, the way back is forgotten. */
	readOn: (now: NovelSpot) => void;
};

/** Whoever read on this far after a link does not want to go back. */
const FORGET_LETTERS = 4000;

/**
 * The way back after a link in the text of a novel.
 *
 * @example
 * ```ts
 * const { cameFrom, follow, forget, readOn } = useWayBack(texts, starts);
 * ```
 */
export default function useWayBack(texts: NovelTexts, starts: Parameters<typeof lettersAt>[0]): WayBack {
	// State
	/** Where a link was pressed, and where it led. */
	const [cameFrom, setCameFrom] = useState<{ spot: NovelSpot; to: NovelSpot } | null>(null);

	// Functions
	/** Not known while the text it led to is not here. */
	function isFarPast(led: NovelSpot, now: NovelSpot): boolean {
		const lettersTo = (to: NovelSpot): number => {
			const blocks = texts.have.get(to.part);
			return lettersAt(starts, to, blocks === "broken" ? undefined : blocks);
		};
		return texts.have.has(led.part) && lettersTo(now) - lettersTo(led) > FORGET_LETTERS;
	}

	return {
		cameFrom: cameFrom?.spot ?? null,
		follow: (spot, to) => setCameFrom({ spot, to }),
		forget: () => setCameFrom(null),
		// A link that was pressed just now may already be another one than in this render.
		readOn: (now) => setCameFrom((from) => (from && isFarPast(from.to, now) ? null : from)),
	};
}
