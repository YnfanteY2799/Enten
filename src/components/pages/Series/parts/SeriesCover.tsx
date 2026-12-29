import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

import type { SeriesCard } from "@/api/Search/index.ts";

/**
 * A series' cover, or its colour with its first letter when there is none.
 *
 * Trap: decorative. The title stands beside it.
 *
 * @example
 * ```tsx
 * <SeriesCover series={series} className="aspect-2/3 rounded-2xl" />
 * ```
 */
export default function SeriesCover({
	series,
	className,
}: {
	series: Pick<SeriesCard, "cover" | "coverColor" | "title" | "titleNative">;
	className?: string;
}): ReactNode {
	// State
	/** The address that failed: another cover gets its own try. */
	const [broken, setBroken] = useState<string | null>(null);

	// Constants
	const { cover, coverColor, title, titleNative } = series;

	return (
		<span
			aria-hidden
			style={{ backgroundColor: coverColor ? `color-mix(in oklab, ${coverColor} 45%, var(--card))` : undefined }}
			className={cn("relative block shrink-0 overflow-hidden bg-primary/12 shadow-[0_24px_48px_-24px_rgb(0_0_0/0.65)] ring-1 ring-foreground/10", className)}
		>
			{cover && cover !== broken ? (
				<img
					src={cover}
					alt=""
					decoding="async"
					draggable={false}
					referrerPolicy="no-referrer"
					onError={(): void => setBroken(cover)}
					className="size-full object-cover"
				/>
			) : (
				<span className="grid size-full place-items-center font-heading text-[44px] font-bold text-foreground/45">{(titleNative ?? title).slice(0, 1)}</span>
			)}
		</span>
	);
}
