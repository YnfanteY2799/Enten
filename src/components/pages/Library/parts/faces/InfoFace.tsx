import { cn } from "@/utils/functions/helpers.ts";
import ShelfProgress from "../ShelfProgress.tsx";
import ShelfPicture from "../ShelfPicture.tsx";
import NativeTitle from "../NativeTitle.tsx";
import CardFacts from "../CardFacts.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Info*: the cover, and beside it what it is on top and where you are at the foot. */
export default function InfoFace({ item, compact, show }: FaceProps): ReactNode {
	// Constants
	const about = show.filter((one) => one === "facts" || one === "genres" || one === "score");
	const where = show.filter((one) => one === "next" || one === "count");

	return (
		<span className="flex h-full w-full gap-3.5 rounded-[18px] border border-border/70 bg-card/80 p-2.5 transition-colors group-hover/shelf:border-foreground/25">
			<ShelfPicture
				item={item}
				className={cn("aspect-2/3 shrink-0 self-start rounded-[11px] ring-1 ring-foreground/10", compact ? "w-14" : "w-[var(--info-cover,5.75rem)]")}
			/>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5 py-1 pr-1">
				<span title={item.title} className="line-clamp-2 text-[14px] leading-snug font-semibold text-foreground">
					{item.title}
				</span>
				{show.includes("native") && <NativeTitle item={item} />}
				<CardFacts item={item} show={about} />
				<span className="mt-auto block pt-1.5">
					<CardFacts item={item} show={where} className="font-medium text-foreground" />
					{show.includes("progress") && <ShelfProgress item={item} className="mt-1.5 h-1 rounded-full bg-foreground/12" />}
				</span>
			</span>
		</span>
	);
}
