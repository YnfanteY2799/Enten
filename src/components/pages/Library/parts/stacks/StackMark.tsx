import { cn } from "@/utils/functions/helpers.ts";
import StackCount from "./StackCount.tsx";

import type { LibraryCard } from "@/stores/settingsStore.ts";
import type { Stack } from "../../utils/stacks.ts";
import type { ReactNode } from "react";

type StackMarkProps = {
	stack: Stack;
	open?: boolean;
	look: LibraryCard;
	compact: boolean;
};

/**
 * What makes a card a story: the next parts behind it in their own colours, and *3 parts* on a tab. A line of the list has only the words, in
 * `RowFace`.
 *
 * Trap: it goes in front of the link in the page and behind it by `z-index`, so the card has to be `isolate`.
 *
 * @example
 * ```tsx
 * <StackMark stack={stack} look="poster" compact={false} />
 * ```
 */
export default function StackMark({ stack: { parts }, open = false, look, compact }: StackMarkProps): ReactNode {
	// Constants
	const short = look === "spine" || compact;

	return (
		<>
			<span aria-hidden data-look={look} data-open={open} className="lib-stack">
				{parts.slice(1, 3).map(({ seriesId, coverColor }) => (
					<span key={seriesId} className="lib-sheet" style={{ backgroundColor: `color-mix(in oklab, ${coverColor ?? "var(--primary)"} 62%, var(--card))` }} />
				))}
			</span>
			<StackCount
				short={short}
				count={parts.length}
				// Over a book, not on its title.
				className={cn("pointer-events-none absolute z-10 shadow-sm", look === "spine" ? "-top-5" : "-top-3", short ? "left-1/2 -translate-x-1/2" : "left-2.5")}
			/>
		</>
	);
}
