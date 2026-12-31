import { readFlag, writeFlag } from "@/utils/functions/flags.ts";
import { useState } from "react";

/** The cards beside the series, in their order. */
export const SIDE_CARDS = ["next", "rule", "releases", "note", "details"] as const;
export type SideCardId = (typeof SIDE_CARDS)[number];

export type SideColumn = {
	/** Shown whole, or put away as a strip of icons. */
	open: boolean;
	setOpen: (open: boolean) => void;
	folded: ReadonlySet<SideCardId>;
	toggle: (id: SideCardId) => void;
	/** Brings a card in sight, for this visit: what the user put away stays put away the next time. */
	reveal: (id: SideCardId) => void;
	/** The same with that card alone: the others fold, for this visit too. */
	only: (id: SideCardId) => void;
	/** The card that was last asked for, a new object each time. */
	wanted: { id: SideCardId } | null;
};

const HIDDEN_KEY = "enten.series.side.hidden";
const FOLDED_KEY = "enten.series.side.folded.";

/**
 * What is folded in the column beside a series: the whole of it, or single cards. Kept on this device, for every series.
 *
 * @example
 * ```ts
 * const side = useSideColumn();
 * side.reveal("releases");
 * ```
 */
export default function useSideColumn(): SideColumn {
	// State
	const [open, setOpen] = useState<boolean>(() => !readFlag(HIDDEN_KEY));
	const [folded, setFolded] = useState<ReadonlySet<SideCardId>>(() => new Set(SIDE_CARDS.filter((id) => readFlag(FOLDED_KEY + id))));

	const [wanted, setWanted] = useState<SideColumn["wanted"]>(null);

	// Functions
	function put(id: SideCardId, away: boolean): void {
		setFolded((prev) => {
			const next = new Set(prev);
			if (away) next.add(id);
			else next.delete(id);
			return next;
		});
	}

	return {
		open,
		folded,
		wanted,
		setOpen: (next) => {
			setOpen(next);
			writeFlag(HIDDEN_KEY, !next);
		},
		toggle: (id) => {
			writeFlag(FOLDED_KEY + id, !folded.has(id));
			put(id, !folded.has(id));
		},
		reveal: (id) => {
			setOpen(true);
			put(id, false);
			setWanted({ id });
		},
		only: (id) => {
			setOpen(true);
			writeFlag(HIDDEN_KEY, false);
			setFolded(new Set(SIDE_CARDS.filter((one) => one !== id)));
			setWanted({ id });
		},
	};
}
