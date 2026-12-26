import { cn } from "@/utils/functions/helpers.ts";
import ShelfProgress from "../ShelfProgress.tsx";
import ShelfPicture from "../ShelfPicture.tsx";
import NativeTitle from "../NativeTitle.tsx";
import CardFacts from "../CardFacts.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Banner*: key art with the cover on it. Dark edge and white words in both themes, because they lie on artwork. */
export default function BannerFace({ item, compact, show }: FaceProps): ReactNode {
	return (
		<span className="relative isolate flex aspect-video w-full items-end overflow-hidden rounded-[18px] text-white shadow-[0_18px_36px_-26px_rgb(0_0_0/0.7)] ring-1 ring-foreground/10">
			<ShelfPicture wide item={item} className="absolute inset-0 -z-10" />
			<span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-black/90 via-black/45 to-black/5" />
			<span className={cn("flex w-full min-w-0 items-end gap-3.5", compact ? "p-2.5" : "p-4")}>
				{!compact && item.banner && <ShelfPicture item={item} className="aspect-2/3 w-15 shrink-0 rounded-[9px] ring-1 ring-white/30" />}
				<span className="min-w-0 flex-1">
					<span title={item.title} className={cn("block truncate font-semibold", compact ? "text-[12.5px]" : "text-[16px]")}>
						{item.title}
					</span>
					{show.includes("native") && <NativeTitle item={item} className="text-white/85" />}
					<CardFacts onArt item={item} show={show} className={cn(compact && "text-[11.5px]")} />
					{show.includes("progress") && <ShelfProgress item={item} className="mt-2 h-1 rounded-full bg-white/30" barClassName="bg-white" />}
				</span>
			</span>
		</span>
	);
}
