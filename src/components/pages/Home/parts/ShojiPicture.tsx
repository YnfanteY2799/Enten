import { cn } from "@/utils/functions/helpers.ts";
import { CardFacts } from "./TurnPicture.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ShojiPictureProps = {
	mode: Mode;
	item: HomeBlockItem;
	/** The whole picture. Each door shows its half of it. */
	children: ReactNode;
};

/** How far a door goes: a strip of each stays in sight, or there would be nothing to close. */
const DOOR = cn(
	"absolute inset-y-0 w-1/2 overflow-hidden transition-transform duration-600 ease-[cubic-bezier(0.22,1,0.36,1)]",
	"motion-reduce:transition-opacity motion-reduce:group-hover/card:opacity-0 motion-reduce:group-focus-visible/card:opacity-0",
);

/**
 * The picture of a *Shoji* card: the cover is painted on two sliding doors, which open under the pointer or the focus of the card around
 * it (`group/card`). Behind them, on paper, is why it is here. Under reduced motion the doors fade.
 *
 * Trap: decorative, for the reason in `TurnPicture`.
 *
 * @example
 * ```tsx
 * <ShojiPicture mode="anime" item={item}><Cover item={item} className="size-full" /></ShojiPicture>
 * ```
 */
export default function ShojiPicture({ mode, item, children }: ShojiPictureProps): ReactNode {
	return (
		<span
			aria-hidden
			className="relative block aspect-2/3 w-full overflow-hidden rounded-(--pic,12px) bg-card shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)] ring-1 ring-foreground/15"
		>
			{/* The lattice, faint enough to read over. */}
			<span className="absolute inset-0 bg-[linear-gradient(to_right,var(--foreground)_1px,transparent_1px),linear-gradient(to_bottom,var(--foreground)_1px,transparent_1px)] bg-size-[25%_16.67%] opacity-[0.09]" />
			<span className="absolute inset-0 flex flex-col gap-2 px-[13%] py-5">
				<CardFacts mode={mode} item={item} />
			</span>
			<span
				className={cn(
					DOOR,
					"left-0 border-r border-black/45 motion-safe:group-hover/card:-translate-x-[86%] motion-safe:group-focus-visible/card:-translate-x-[86%]",
				)}
			>
				<span className="absolute inset-y-0 left-0 block w-[200%]">{children}</span>
				<span className="absolute top-1/2 right-1.5 h-7 w-1 -translate-y-1/2 rounded-full bg-black/45 ring-1 ring-white/35" />
			</span>
			<span
				className={cn(
					DOOR,
					"right-0 border-l border-white/30 motion-safe:group-hover/card:translate-x-[86%] motion-safe:group-focus-visible/card:translate-x-[86%]",
				)}
			>
				<span className="absolute inset-y-0 right-0 block w-[200%]">{children}</span>
				<span className="absolute top-1/2 left-1.5 h-7 w-1 -translate-y-1/2 rounded-full bg-black/45 ring-1 ring-white/35" />
			</span>
		</span>
	);
}
