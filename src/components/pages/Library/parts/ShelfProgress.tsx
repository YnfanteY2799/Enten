import { cn } from "@/utils/functions/helpers.ts";
import { shelfProgress } from "../utils/shelf.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type ShelfProgressProps = {
	item: LibraryItem;
	/** The groove: its place, height and colour. */
	className?: string;
	barClassName?: string;
};

/**
 * How far along a series is, as a line. Nothing while its length is not known. Decorative: the count stands beside it.
 *
 * @example
 * ```tsx
 * <ShelfProgress item={item} className="h-1 rounded-full bg-foreground/12" />
 * ```
 */
export default function ShelfProgress({ item, className, barClassName }: ShelfProgressProps): ReactNode {
	// Constants
	const progress = shelfProgress(item);
	if (progress === null) return null;

	return (
		<span aria-hidden className={cn("block overflow-hidden", className)}>
			<span className={cn("block h-full origin-left bg-primary", barClassName)} style={{ transform: `scaleX(${progress})` }} />
		</span>
	);
}
