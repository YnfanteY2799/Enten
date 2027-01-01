import { cn } from "@/utils/functions/helpers.ts";
import StackMark from "./stacks/StackMark.tsx";
import { turnAsCard } from "../utils/card.ts";
import QuickEdit from "./QuickEdit.tsx";
import CardLink from "./CardLink.tsx";

import type { LibraryCard } from "@/stores/settingsStore.ts";
import type { ComponentProps, ReactNode } from "react";

type CardFrontProps = ComponentProps<typeof CardLink> & {
	/** Quick edit has room on the picture. */
	over: boolean;
	/** The drawer comes out from under it. */
	tucked: boolean;
	onListClosed: (from: HTMLElement) => void;
};

/** The whole card turns, and quick edit on it. */
const TILTING: ReadonlySet<LibraryCard> = new Set(["depth", "foil"]);

/** Quick edit on the foot of the picture. It turns with a card that turns. */
function PictureEdit({ item, look, edits, onListClosed }: Pick<CardFrontProps, "item" | "look" | "edits" | "onListClosed">): ReactNode {
	// Constants
	const tilting = TILTING.has(look);

	return (
		<div
			ref={tilting ? turnAsCard : undefined}
			data-tilt={look}
			className={cn(
				"pointer-events-none absolute inset-x-0 top-0 z-10 flex aspect-2/3 flex-col justify-end",
				tilting && "lib-tilt",
				look === "book" && "right-[-7%] left-[26%]",
			)}
		>
			<QuickEdit onArt item={item} edits={edits} onListClosed={onListClosed} className="pointer-events-auto" />
		</div>
	);
}

/**
 * The card itself: its face, the cards of its story behind it, and quick edit where the picture has room for it.
 *
 * @example
 * ```tsx
 * <CardFront {...link} over tucked={false} onListClosed={settle} />
 * ```
 */
export default function CardFront({ over, tucked, onListClosed, ...link }: CardFrontProps): ReactNode {
	// Constants
	const { item, look, layout, open, stack, stackOpen, edits } = link;
	const row = layout === "list";

	return (
		<div className={cn("relative", stack && "isolate", tucked && "z-30", row && "flex min-w-0 flex-1")}>
			{stack && !row && <StackMark stack={stack} open={stackOpen} look={look} compact={layout === "compact"} />}
			<CardLink {...link} />
			{open && over && <PictureEdit item={item} look={look} edits={edits} onListClosed={onListClosed} />}
		</div>
	);
}
