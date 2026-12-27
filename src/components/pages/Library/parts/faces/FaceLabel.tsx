import NativeTitle from "../NativeTitle.tsx";
import CardFacts from "../CardFacts.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** What stands under a cover: its name and what is picked in *Edit cards*. `bare`: the picture has the name already. */
export default function FaceLabel({ item, show, bare = false }: Pick<FaceProps, "item" | "show"> & { bare?: boolean }): ReactNode {
	return (
		<span className="block min-w-0 pt-3">
			{!bare && (
				<span title={item.title} className="line-clamp-2 text-[14px] leading-snug font-semibold text-foreground">
					{item.title}
				</span>
			)}
			{show.includes("native") && <NativeTitle item={item} className="mt-0.5" />}
			<CardFacts item={item} show={show} className="mt-0.5" />
		</span>
	);
}
