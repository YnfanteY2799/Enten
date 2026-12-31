import { itemPath, noteText, unitTag } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * The *Minimal* card style: no picture, only the names under a line in the cover's colour.
 *
 * @example
 * ```tsx
 * <SeriesMinimal mode="anime" item={item} place={1} />
 * ```
 */
export default function SeriesMinimal({ mode, item, place }: { mode: Mode; item: HomeBlockItem; place?: number }): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const { native, progress, unit } = item;
	const facts = [unit && unitTag(unit.number, mode, unit.kind), noteText(item.note, mode, words)].filter(Boolean).join(" · ");

	return (
		<Link to={itemPath(item)} className={cn(FOCUS_RING, "group/card flex h-full min-w-0 flex-col gap-1.5 rounded-sm")}>
			<span aria-hidden className="relative mb-1.5 block h-0.5 bg-foreground/15">
				<span
					className="absolute inset-0 origin-left bg-primary transition-transform duration-500 ease-out group-hover/card:scale-x-100 motion-reduce:transition-none"
					style={{ backgroundColor: item.color, transform: progress === undefined ? undefined : `scaleX(${progress})` }}
				/>
			</span>
			<span
				title={item.title}
				className="line-clamp-3 font-heading text-[17px] leading-tight font-bold text-foreground underline-offset-4 group-hover/card:underline"
			>
				{place !== undefined && <span className="mr-1.5 text-primary tabular-nums">{place}</span>}
				{item.title}
			</span>
			{native && native !== item.title && <span className="truncate font-heading text-[12px] text-muted-foreground">{native}</span>}
			{facts && <span className="line-clamp-2 text-[12.5px] text-muted-foreground tabular-nums">{facts}</span>}
		</Link>
	);
}
