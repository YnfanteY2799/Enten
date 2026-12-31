import { itemPath, noteText, unitTag } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { PHOTO_PAPER } from "../utils/looks.ts";
import CardMarks from "./CardMarks.tsx";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * The *Photo* card style: an instant photo, a little crooked, with the name on its white border. It straightens under the pointer.
 *
 * @example
 * ```tsx
 * <SeriesPhoto mode="anime" item={item} index={0} />
 * ```
 */
export default function SeriesPhoto({ mode, item, index, place }: { mode: Mode; item: HomeBlockItem; index: number; place?: number }): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const facts = [item.unit && unitTag(item.unit.number, mode, item.unit.kind), noteText(item.note, mode, words)].filter(Boolean).join(" · ");

	return (
		<Link
			to={itemPath(item)}
			className={cn(
				FOCUS_RING,
				PHOTO_PAPER,
				"group/card flex h-full min-w-0 flex-col p-2.5 pb-3.5 transition-transform duration-300 ease-out hover:rotate-0 focus-visible:rotate-0 motion-reduce:transition-none",
				["-rotate-[1.3deg]", "rotate-[0.9deg]", "-rotate-[0.5deg]", "rotate-[1.4deg]"][index % 4],
			)}
		>
			<span className="relative block shrink-0 overflow-hidden ring-1 ring-black/15">
				<Cover item={item} className="aspect-square w-full" />
				<CardMarks place={place} progress={item.progress} />
			</span>
			<span title={item.title} className="mt-3 line-clamp-2 px-0.5 font-heading text-[15px] leading-tight font-bold">
				{item.title}
			</span>
			{facts && <span className="mt-auto truncate px-0.5 pt-1.5 text-[12px] text-[#5d564b] tabular-nums">{facts}</span>}
		</Link>
	);
}
