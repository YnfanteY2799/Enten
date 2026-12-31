import { itemPath, noteText, unitTag } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SeriesInfoProps = {
	mode: Mode;
	item: HomeBlockItem;
	/** Its place in the section, where the order is yours. */
	place?: number;
};

/**
 * The *Info* card style: the cover, and beside it both names, why it is here, and how far you are in numbers.
 *
 * @example
 * ```tsx
 * <SeriesInfo mode="anime" item={item} />
 * ```
 */
export default function SeriesInfo({ mode, item, place }: SeriesInfoProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { intl } = words;

	// Constants
	const { native, progress, unit } = item;
	const facts = [unit && unitTag(unit.number, mode, unit.kind), noteText(item.note, mode, words)].filter(Boolean).join(" · ");

	return (
		<Link
			to={itemPath(item)}
			className={cn(
				FOCUS_RING,
				"group/card flex h-full min-w-0 gap-4 rounded-(--pic,22px) border border-border/60 bg-card/75 p-2.5 transition-colors hover:bg-foreground/[0.035] dark:bg-card/60",
			)}
		>
			<Cover item={item} className="aspect-2/3 w-22 shrink-0 self-start rounded-(--pic,14px) ring-1 ring-foreground/10" />
			<span className="flex min-w-0 flex-1 flex-col gap-1 py-1.5 pr-1.5">
				<span title={item.title} className="line-clamp-2 text-[14.5px] leading-snug font-semibold text-foreground">
					{place !== undefined && <span className="mr-1.5 font-heading font-bold text-primary tabular-nums">{place}</span>}
					{item.title}
				</span>
				{native && native !== item.title && <span className="truncate font-heading text-[12px] text-muted-foreground">{native}</span>}
				<span className="mt-auto flex items-baseline gap-2 text-[12.5px] text-muted-foreground tabular-nums">
					<span className="line-clamp-2 min-w-0 flex-1">{facts}</span>
					{progress !== undefined && (
						<span className="shrink-0 font-medium text-foreground">{intl.formatNumber(Math.floor(progress * 100) / 100, { style: "percent" })}</span>
					)}
				</span>
				{progress !== undefined && (
					<span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-foreground/12">
						<span className="block h-full origin-left bg-primary" style={{ transform: `scaleX(${progress})` }} />
					</span>
				)}
			</span>
		</Link>
	);
}
