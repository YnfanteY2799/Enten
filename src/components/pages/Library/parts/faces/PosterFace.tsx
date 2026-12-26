import ShelfProgress from "../ShelfProgress.tsx";
import ShelfPicture from "../ShelfPicture.tsx";
import NativeTitle from "../NativeTitle.tsx";
import CardFacts from "../CardFacts.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Poster*: the cover, with its name under it. *Compact* is the cover alone. */
export default function PosterFace({ item, compact, show }: FaceProps): ReactNode {
	return (
		<>
			<span className="relative block overflow-hidden rounded-[14px] shadow-[0_14px_30px_-22px_rgb(0_0_0/0.6)] ring-1 ring-foreground/10">
				<ShelfPicture item={item} className="aspect-2/3 w-full" />
				{show.includes("progress") && <ShelfProgress item={item} className="absolute inset-x-0 bottom-0 h-1 bg-black/45" />}
			</span>
			{!compact && (
				<span className="mt-2.5 block min-w-0">
					<span title={item.title} className="line-clamp-2 text-[14px] leading-snug font-semibold text-foreground">
						{item.title}
					</span>
					{show.includes("native") && <NativeTitle item={item} className="mt-0.5" />}
					<CardFacts item={item} show={show} className="mt-0.5" />
				</span>
			)}
		</>
	);
}
