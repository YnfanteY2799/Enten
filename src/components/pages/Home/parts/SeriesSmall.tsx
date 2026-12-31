import { itemPath, noteText, unitTag } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * A series as a small card lying on its side, for beside a large one. It fills the height it is given, and its cover grows with it.
 *
 * @example
 * ```tsx
 * <SeriesSmall mode="anime" item={item} />
 * ```
 */
export default function SeriesSmall({ mode, item }: { mode: Mode; item: HomeBlockItem }): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const facts = [item.unit && unitTag(item.unit.number, mode, item.unit.kind), noteText(item.note, mode, words)].filter(Boolean).join(" · ");

	return (
		<Link
			to={itemPath(item)}
			className={cn(
				FOCUS_RING,
				"group/card relative flex h-full min-h-19 min-w-0 items-stretch overflow-hidden rounded-(--pic,18px) border border-border/60 bg-card/75 transition-colors hover:bg-foreground/[0.035] dark:bg-card/60",
			)}
		>
			{/* Laid over its place, so the cover never decides how tall the card is. */}
			<span className="relative block w-13 shrink-0 @3xl:w-[var(--cover,3.25rem)]">
				<Cover item={item} className="absolute inset-0" />
			</span>
			<span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-4 py-2">
				<span title={item.title} className="line-clamp-2 text-[14px] leading-snug font-semibold text-foreground">
					{item.title}
				</span>
				{facts && <span className="truncate text-[12.5px] text-muted-foreground tabular-nums">{facts}</span>}
			</span>
			{item.progress !== undefined && (
				<span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-foreground/10">
					<span className="block h-full origin-left bg-primary" style={{ transform: `scaleX(${item.progress})` }} />
				</span>
			)}
		</Link>
	);
}
