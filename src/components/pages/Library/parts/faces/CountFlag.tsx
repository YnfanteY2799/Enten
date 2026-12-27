import GoldSeam from "./GoldSeam.tsx";
import NoteSlip from "./NoteSlip.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** What lies on every cover: the gold seam of a favorite, how many are here and not watched or read, and the slip of a note. The card says
 * them to screen readers. */
export default function CountFlag({ item, badge }: { item: LibraryItem; badge: boolean }): ReactNode {
	// Constants
	const { waiting, favorite, note } = item;

	return (
		<>
			<GoldSeam on={favorite !== null} />
			{badge && waiting > 0 && (
				<span data-unwatched={waiting} className="lib-count tabular-nums">
					{waiting > 99 ? "99+" : waiting}
				</span>
			)}
			<NoteSlip note={note} />
		</>
	);
}
