import { isOrdered } from "../utils/catalog.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { itemPath } from "../utils/words.ts";
import CardCaption from "./CardCaption.tsx";
import CardMarks from "./CardMarks.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem, HomeBlockType } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SeriesCardProps = {
	mode: Mode;
	item: HomeBlockItem;
	type: HomeBlockType;
	/** Its place in the section, from 0. The plan shows it. */
	index: number;
	className?: string;
};

/**
 * A series as a cover, with why it is here under its name. Two sections say more on the cover itself: the plan its place in line, and whole
 * volumes on disk the edges of the ones underneath.
 *
 * @example
 * ```tsx
 * <SeriesCard mode="anime" type="plan_list" item={item} index={0} />
 * ```
 */
export default function SeriesCard({ mode, item, type, index, className }: SeriesCardProps): ReactNode {
	// Constants
	const stacked = type === "unread_volumes";

	return (
		<Link to={itemPath(item)} className={cn(FOCUS_RING, "group/card flex min-w-0 flex-col gap-3 rounded-(--pic,18px)", className)}>
			<span className={cn("relative block", stacked && "mt-2.5")}>
				{stacked && (
					<>
						<span aria-hidden className="absolute inset-x-5 -top-2.5 h-6 rounded-t-[14px] bg-foreground/12" />
						<span aria-hidden className="absolute inset-x-2.5 -top-1.5 h-6 rounded-t-[16px] bg-foreground/20" />
					</>
				)}
				<span className="relative block overflow-hidden rounded-(--pic,18px) shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)] ring-1 ring-foreground/10">
					<Cover
						item={item}
						className="aspect-2/3 w-full transition-transform duration-500 ease-out group-hover/card:scale-[1.035] motion-reduce:transition-none"
					/>
					<CardMarks place={isOrdered(type) ? index + 1 : undefined} progress={item.progress} />
				</span>
			</span>
			<CardCaption mode={mode} type={type} item={item} />
		</Link>
	);
}
