import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import { printId } from "../utils/words.ts";
import Print from "./Print.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";

type CoverProps = {
	item: HomeBlockItem;
	/** The wide picture, where there is one. */
	wide?: boolean;
	/** Size of a dot in the print of a download. */
	dot?: number;
	/** Size and shape. */
	className?: string;
};

/**
 * A card's picture: the cover, or where it is wide the picture an episode was left at or the banner, else the series' colour with its first letter. A download has no series yet, so it gets its dithered print.
 *
 * Trap: decorative. The title stands beside it.
 *
 * @example
 * ```tsx
 * <Cover item={item} className="aspect-2/3 rounded-2xl" />
 * ```
 */
export default function Cover({ item, wide = false, dot, className }: CoverProps): ReactNode {
	// State
	const [broken, setBroken] = useState<string | null>(null);

	// Constants
	const src = wide ? (item.frame ?? item.banner ?? item.poster) : item.poster;

	return (
		<span
			aria-hidden
			style={{ backgroundColor: item.color ? `color-mix(in oklab, ${item.color} 45%, var(--card))` : undefined }}
			className={cn("relative block overflow-hidden bg-primary/12", className)}
		>
			{src && src !== broken ? (
				<img
					alt=""
					src={src}
					loading="lazy"
					draggable={false}
					referrerPolicy="no-referrer"
					onError={(): void => setBroken(src)}
					className={cn("size-full object-cover", src !== item.frame && "object-[50%_25%]")}
				/>
			) : item.seriesId === undefined ? (
				<Print id={printId(item)} dot={dot} className="size-full" />
			) : (
				<span className="grid size-full place-items-center font-heading text-[28px] font-bold text-foreground/45">
					{(item.native ?? item.title).slice(0, 1)}
				</span>
			)}
		</span>
	);
}
