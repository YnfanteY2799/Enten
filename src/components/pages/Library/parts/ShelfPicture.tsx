import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

import type { LibraryItem } from "@/api/Library/index.ts";

type ShelfPictureProps = {
	item: Pick<LibraryItem, "title" | "titleNative" | "cover" | "banner" | "coverColor">;
	/** The wide picture, or the cover when there is none. */
	wide?: boolean;
	/** Size and shape. */
	className?: string;
};

/**
 * A series' cover or key art, or its colour with its first letter when there is no picture or it does not load.
 *
 * Trap: decorative. The title stands beside it.
 *
 * @example
 * ```tsx
 * <ShelfPicture item={item} className="aspect-2/3 rounded-xl" />
 * ```
 */
export default function ShelfPicture({ item, wide = false, className }: ShelfPictureProps): ReactNode {
	// State
	const [broken, setBroken] = useState<string | null>(null);

	// Constants
	const { cover, banner, coverColor } = item;
	const src = wide ? (banner ?? cover) : cover;

	return (
		<span
			aria-hidden
			style={{ backgroundColor: coverColor ? `color-mix(in oklab, ${coverColor} 45%, var(--card))` : undefined }}
			className={cn("relative block overflow-hidden bg-primary/12", className)}
		>
			{src && src !== broken ? (
				<img
					src={src}
					alt=""
					loading="lazy"
					decoding="async"
					draggable={false}
					referrerPolicy="no-referrer"
					onError={(): void => setBroken(src)}
					className="size-full object-cover object-[50%_25%]"
				/>
			) : (
				<span className="grid size-full place-items-center font-heading text-[28px] font-bold text-foreground/45">
					{(item.titleNative ?? item.title).slice(0, 1)}
				</span>
			)}
		</span>
	);
}
