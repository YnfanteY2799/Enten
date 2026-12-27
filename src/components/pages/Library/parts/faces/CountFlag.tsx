import GoldSeam from "./GoldSeam.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** What lies on every cover: the gold seam of a favorite, and how many are here and not watched or read. The card says both to screen readers. */
export default function CountFlag({ item, badge }: { item: LibraryItem; badge: boolean }): ReactNode {
	// Constants
	const { waiting, favorite } = item;

	return (
		<>
			<GoldSeam on={favorite !== null} />
			{badge && waiting > 0 && (
				<span data-unwatched={waiting} className="lib-count tabular-nums">
					{waiting > 99 ? "99+" : waiting}
				</span>
			)}
		</>
	);
}
