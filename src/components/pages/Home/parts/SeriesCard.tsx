import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { itemPath, noteText } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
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

/** The sections whose note is news: a dot marks it. */
const NEWS: ReadonlySet<HomeBlockType> = new Set(["followed_new", "followed_week"]);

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
	// Hooks
	const words = useIntl();

	// Constants
	const note = noteText(item.note, mode, words);
	const stacked = type === "unread_volumes";

	return (
		<Link to={itemPath(item)} className={cn(FOCUS_RING, "group/card flex min-w-0 flex-col gap-3 rounded-[18px]", className)}>
			<span className={cn("relative block", stacked && "mt-2.5")}>
				{stacked && (
					<>
						<span aria-hidden className="absolute inset-x-5 -top-2.5 h-6 rounded-t-[14px] bg-foreground/12" />
						<span aria-hidden className="absolute inset-x-2.5 -top-1.5 h-6 rounded-t-[16px] bg-foreground/20" />
					</>
				)}
				<span className="relative block overflow-hidden rounded-[18px] shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)] ring-1 ring-foreground/10">
					<Cover
						item={item}
						className="aspect-2/3 w-full transition-transform duration-500 ease-out group-hover/card:scale-[1.035] motion-reduce:transition-none"
					/>
					{type === "plan_list" && (
						<span
							aria-hidden
							className="absolute top-0 left-0 grid h-9 min-w-9 place-items-center rounded-br-[14px] bg-card px-2 font-heading text-[17px] leading-none font-bold text-primary tabular-nums"
						>
							{index + 1}
						</span>
					)}
					{item.progress !== undefined && item.progress > 0 && (
						<span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-black/45">
							<span className="block h-full origin-left bg-primary" style={{ transform: `scaleX(${item.progress})` }} />
						</span>
					)}
				</span>
			</span>
			<span className="min-w-0">
				<span title={item.title} className="line-clamp-2 text-[14px] leading-snug font-semibold text-foreground">
					{item.title}
				</span>
				{note && (
					<span className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted-foreground tabular-nums">
						{NEWS.has(type) && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary" />}
						<span className="truncate">{note}</span>
					</span>
				)}
			</span>
		</Link>
	);
}
