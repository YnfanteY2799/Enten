import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** How many are here and not watched or read, as a paper flag on the cover. The card says it to screen readers. */
export default function CountFlag({ item, badge }: { item: LibraryItem; badge: boolean }): ReactNode {
	// Constants
	const { waiting } = item;
	if (!badge || waiting === 0) return null;

	return (
		<span data-unwatched={waiting} className="lib-count tabular-nums">
			{waiting > 99 ? "99+" : waiting}
		</span>
	);
}
