import { itemPath, noteText, unitTag } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import CardMarks from "./CardMarks.tsx";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * The *Obi* card style: a cover in its paper band (帯), as a book stands in a Japanese shop. The band is paper with a little of the cover's
 * colour, and says what a caption would.
 *
 * @example
 * ```tsx
 * <SeriesObi mode="manga" item={item} place={1} />
 * ```
 */
export default function SeriesObi({ mode, item, place }: { mode: Mode; item: HomeBlockItem; place?: number }): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { native, title, color, progress, unit } = item;
	const facts = [unit && unitTag(unit.number, mode, unit.kind), noteText(item.note, mode, words)].filter(Boolean).join(" · ");

	return (
		<Link
			to={itemPath(item)}
			className={cn(
				FOCUS_RING,
				"group/card relative block overflow-hidden rounded-(--pic,10px) shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)] ring-1 ring-foreground/10",
			)}
		>
			<Cover
				item={item}
				className="aspect-2/3 w-full transition-transform duration-500 ease-out group-hover/card:scale-[1.035] motion-reduce:transition-none"
			/>
			<CardMarks place={place} />
			<span
				style={{ backgroundColor: `color-mix(in oklab, ${color ?? "var(--primary)"} 14%, var(--card))` }}
				className="absolute inset-x-0 bottom-0 flex h-[41%] flex-col gap-1 px-3 pt-3 pb-3 shadow-[0_-6px_14px_-8px_rgb(0_0_0/0.6)]"
			>
				<span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-primary" style={{ backgroundColor: color }} />
				{native && native !== title && <span className="truncate font-heading text-[11px] text-foreground/75">{native}</span>}
				<span title={title} className="line-clamp-2 font-heading text-[14.5px] leading-tight font-bold text-foreground">
					{title}
				</span>
				{facts && <span className="mt-auto truncate text-[12px] text-foreground/75 tabular-nums">{facts}</span>}
				{progress !== undefined && progress > 0 && (
					<span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-foreground/12">
						<span className="block h-full origin-left bg-primary" style={{ transform: `scaleX(${progress})` }} />
					</span>
				)}
			</span>
		</Link>
	);
}
