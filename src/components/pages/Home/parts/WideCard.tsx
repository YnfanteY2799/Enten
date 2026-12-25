import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { itemPath, noteText, unitTag } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type WideCardProps = { mode: Mode; item: HomeBlockItem; className?: string };

/**
 * A series you are in the middle of, on its wide picture: where you are, its name, and how much is left (Continue, Tonight).
 *
 * Why its own dark edge and white words: they lie on artwork, so they cannot follow the theme.
 *
 * @example
 * ```tsx
 * <WideCard mode="anime" item={item} className="w-80" />
 * ```
 */
export default function WideCard({ mode, item, className }: WideCardProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const note = noteText(item.note, mode, words);

	return (
		<Link
			to={itemPath(item)}
			className={cn(
				FOCUS_RING,
				"group/card relative isolate flex aspect-16/9 min-w-0 flex-col justify-end overflow-hidden rounded-[24px] shadow-[0_18px_36px_-24px_rgb(0_0_0/0.6)] ring-1 ring-foreground/10",
				className,
			)}
		>
			<Cover
				wide
				item={item}
				className="absolute inset-0 -z-10 transition-transform duration-500 ease-out group-hover/card:scale-[1.035] motion-reduce:transition-none"
			/>
			<span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-black/85 via-black/35 to-black/5" />
			{item.unit && (
				<span className="absolute top-3 left-3 rounded-full bg-black/70 px-2.5 py-1 font-mono text-[11.5px] leading-none font-semibold text-white tabular-nums">
					{unitTag(item.unit.number, mode)}
				</span>
			)}
			<span className="block px-4 pb-4 text-white">
				<span title={item.title} className="line-clamp-2 font-heading text-[17px] leading-snug font-bold">
					{item.title}
				</span>
				{note && <span className="mt-1 block truncate text-[12.5px] text-white/85 tabular-nums">{note}</span>}
			</span>
			{item.progress !== undefined && (
				<span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
					<span className="block h-full origin-left bg-primary" style={{ transform: `scaleX(${item.progress})` }} />
				</span>
			)}
		</Link>
	);
}
