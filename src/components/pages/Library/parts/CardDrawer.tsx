import { panelWidth, SIDE_CLASS, type Spot } from "../utils/card.ts";
import { cn } from "@/utils/functions/helpers.ts";
import QuickEdit from "./QuickEdit.tsx";

import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type CardDrawerProps = {
	item: LibraryItem;
	spot: Spot;
	/** It starts behind the card, and not over it. */
	tucked: boolean;
	/** The name, for a card that has none. */
	heading: string | undefined;
	edits: LibraryEdits;
	onListClosed: (from: HTMLElement) => void;
};

/** How far the drawer reaches behind the card, in pixels. */
const TUCK = 18;

/**
 * Quick edit as a drawer that slides out from under a card with no room for it.
 *
 * @example
 * ```tsx
 * <CardDrawer item={item} spot={spot} tucked heading={undefined} edits={edits} onListClosed={settle} />
 * ```
 */
export default function CardDrawer({ item, spot, tucked, heading, edits, onListClosed }: CardDrawerProps): ReactNode {
	return (
		// As wide as the card, or as it needs. It starts behind the card, so there is no gap the pointer could leave through.
		<div style={{ minWidth: panelWidth(item), marginTop: tucked ? -TUCK : -spot.lift }} className={cn("absolute top-full z-20 w-full", SIDE_CLASS[spot.side])}>
			<QuickEdit item={item} edits={edits} onListClosed={onListClosed} heading={heading} style={tucked ? { paddingTop: TUCK + 12 } : undefined} />
		</div>
	);
}
