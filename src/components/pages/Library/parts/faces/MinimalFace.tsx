import { cn } from "@/utils/functions/helpers.ts";
import ShelfProgress from "../ShelfProgress.tsx";
import NativeTitle from "../NativeTitle.tsx";
import CardFacts from "../CardFacts.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Minimal*: no picture, only the names under a line in the colour of the cover. */
export default function MinimalFace({ item, compact, show }: FaceProps): ReactNode {
	// Constants
	const { title, coverColor } = item;

	return (
		<span style={{ borderColor: coverColor ?? "var(--primary)" }} className="flex w-full flex-col gap-1 rounded-xl border-t-2 px-1 pt-2.5">
			<span title={title} className={cn("line-clamp-2 pr-7 font-heading leading-tight font-bold text-foreground", compact ? "text-[13.5px]" : "text-[17px]")}>
				{title}
			</span>
			{show.includes("native") && <NativeTitle item={item} />}
			<CardFacts item={item} show={show} />
			{show.includes("progress") && <ShelfProgress item={item} className="mt-1 h-1 rounded-full bg-foreground/12" />}
		</span>
	);
}
