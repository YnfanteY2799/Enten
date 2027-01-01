import { dealBetween, isSameShelf, type Deal } from "./deal.ts";
import { useState } from "react";

import type { LibraryItem } from "@/api/Library/index.ts";

type DealOptions = {
	/** The tab that is open, and the choices of the filter as text. */
	place: string;
	picks: string;
	shown: ReadonlyArray<LibraryItem>;
	tabs: ReadonlyArray<{ value: string }>;
};

/**
 * How the cards that are new come: from the side of the tab you went to, out of the wave of a filter, or up from below.
 *
 * @example
 * ```ts
 * const deal = useDeal({ place, picks, shown, tabs });
 * ```
 */
export default function useDeal({ place, picks, shown, tabs }: DealOptions): Deal {
	// State
	const [last, setLast] = useState<Omit<DealOptions, "tabs"> & { deal: Deal }>({ place, picks, shown, deal: "below" });

	if (!isSameShelf(last.shown, shown) || last.place !== place || last.picks !== picks) {
		const at = (value: string): number => tabs.findIndex((one) => one.value === value);
		setLast({ place, picks, shown, deal: last.place !== place ? dealBetween(at(last.place), at(place)) : last.picks !== picks ? "wave" : "below" });
	}

	return last.deal;
}
