import { cn } from "@/utils/functions/helpers.ts";
import ShelfPicture from "../ShelfPicture.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** What a cover is drawn from, and what tells it apart. */
export type PileItem = Pick<LibraryItem, "seriesId" | "title" | "titleNative" | "cover" | "banner" | "coverColor">;

type CoverPileProps = {
	/** The last touched first. Three of them are drawn. */
	items: ReadonlyArray<PileItem>;
	/** One of them that comes to the front. */
	front: PileItem | null;
};

/** The cover in front, and the two that look out behind it. They spread a little under the pointer. */
const PLACES = [
	"z-2 group-hover/stand:-translate-y-1.5",
	"z-1 -translate-x-2.5 translate-y-1 -rotate-7 group-hover/stand:-translate-x-4.5 group-hover/stand:-rotate-12",
	"translate-x-2.5 translate-y-1 rotate-7 group-hover/stand:translate-x-4.5 group-hover/stand:rotate-12",
] as const;

/**
 * Up to three covers as a small pile: as many as there are, so one series is one cover. Decorative.
 *
 * @example
 * ```tsx
 * <CoverPile items={group.items} front={null} />
 * ```
 */
export default function CoverPile({ items, front }: CoverPileProps): ReactNode {
	// Constants
	const shown = (front ? [front, ...items.filter(({ seriesId }) => seriesId !== front.seriesId)] : items).slice(0, PLACES.length);

	return (
		<span className="relative isolate block aspect-2/3 w-15">
			{shown.map((item, index) => (
				<span
					key={item.seriesId}
					className={cn(
						"absolute inset-0 overflow-hidden rounded-[10px] shadow-[0_8px_18px_-8px_rgb(0_0_0/0.8)] ring-1 ring-black/25 transition-transform duration-300 motion-reduce:transition-none",
						PLACES[index],
					)}
				>
					<ShelfPicture item={item} className="size-full" />
				</span>
			))}
		</span>
	);
}
