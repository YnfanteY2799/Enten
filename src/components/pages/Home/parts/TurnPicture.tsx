import { noteText, unitTag } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type TurnPictureProps = { mode: Mode; item: HomeBlockItem; how: "flip" | "book"; children: ReactNode };

const PLATE = "absolute inset-0 block overflow-hidden ring-1 ring-foreground/10";
const TURNING = "transition-transform duration-600 ease-[cubic-bezier(0.22,1,0.36,1)]";
/** Under reduced motion nothing turns: one side fades into the other. */
const FRONT = "motion-reduce:transition-opacity motion-reduce:group-hover/card:opacity-0 motion-reduce:group-focus-visible/card:opacity-0";

/** What is on the back, on the page or behind the doors: the original name, why it is here, and how far you are. The caption under it has the name. */
export function CardFacts({ mode, item }: { mode: Mode; item: HomeBlockItem }): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { native, title, progress, unit } = item;
	const facts = [unit && unitTag(unit.number, mode, unit.kind), noteText(item.note, mode, words)].filter(Boolean).join(" · ");

	return (
		<>
			<span className="line-clamp-4 font-heading text-[16px] leading-tight font-bold text-foreground">{native ?? title}</span>
			{facts && <span className="line-clamp-4 text-[12.5px] leading-snug text-muted-foreground tabular-nums">{facts}</span>}
			{progress !== undefined && (
				<span className="mt-auto font-heading text-[26px] leading-none font-bold text-primary tabular-nums">
					{words.intl.formatNumber(Math.floor(progress * 100) / 100, { style: "percent" })}
				</span>
			)}
		</>
	);
}

/**
 * The picture of a card with something behind it, seen under the pointer or the focus of the card around it (`group/card`). *Flip* turns it
 * over. *Book* opens its cover, an anime from the left and a manga from the right, as each is read.
 *
 * Trap: decorative. A finger never sees the other side, so nothing may be said only there.
 *
 * @example
 * ```tsx
 * <TurnPicture mode="manga" item={item} how="book"><Cover item={item} className="size-full" /></TurnPicture>
 * ```
 */
export default function TurnPicture({ mode, item, how, children }: TurnPictureProps): ReactNode {
	if (how === "flip") {
		return (
			<span aria-hidden className="block aspect-2/3 w-full perspective-[1000px]">
				<span
					className={cn(
						TURNING,
						"relative block size-full transform-3d motion-safe:group-hover/card:rotate-y-180 motion-safe:group-focus-visible/card:rotate-y-180",
					)}
				>
					<span className={cn(PLATE, FRONT, "rounded-(--pic,18px) shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)] backface-hidden")}>{children}</span>
					<span
						style={{ borderColor: item.color }}
						className={cn(
							PLATE,
							"flex flex-col gap-2 rounded-(--pic,18px) border-t-4 border-primary bg-card p-4 backface-hidden motion-safe:rotate-y-180",
							"motion-reduce:-z-10",
						)}
					>
						<CardFacts mode={mode} item={item} />
					</span>
				</span>
			</span>
		);
	}

	const manga = mode === "manga";
	return (
		<span aria-hidden className="relative block aspect-2/3 w-full perspective-[2200px]">
			<span
				className={cn(
					PLATE,
					"top-[1%] bottom-[1%] flex flex-col gap-2 bg-card py-4",
					manga ? "left-0 rounded-l-[12px] rounded-r-[4px] pr-[34%] pl-4" : "right-0 rounded-l-[4px] rounded-r-[12px] pr-4 pl-[34%]",
				)}
			>
				{/* The other pages, at the edge you turn them by. */}
				<span
					className={cn("absolute inset-y-0 w-1.5 bg-[repeating-linear-gradient(90deg,var(--border)_0_1px,transparent_1px_2px)]", manga ? "left-0" : "right-0")}
				/>
				<CardFacts mode={mode} item={item} />
			</span>
			<span
				className={cn(
					PLATE,
					TURNING,
					FRONT,
					"shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)]",
					manga
						? "left-1.5 origin-right rounded-l-[12px] rounded-r-[4px] motion-safe:group-hover/card:rotate-y-76 motion-safe:group-focus-visible/card:rotate-y-76"
						: "right-1.5 origin-left rounded-l-[4px] rounded-r-[12px] motion-safe:group-hover/card:-rotate-y-76 motion-safe:group-focus-visible/card:-rotate-y-76",
				)}
			>
				{children}
				{/* Where the cover bends. */}
				<span
					className={cn(
						"absolute inset-y-0 w-3.5",
						manga
							? "right-0 bg-[linear-gradient(270deg,rgb(255_255_255/0.22),rgb(0_0_0/0.28)_60%,transparent)]"
							: "left-0 bg-[linear-gradient(90deg,rgb(255_255_255/0.22),rgb(0_0_0/0.28)_60%,transparent)]",
					)}
				/>
			</span>
		</span>
	);
}
