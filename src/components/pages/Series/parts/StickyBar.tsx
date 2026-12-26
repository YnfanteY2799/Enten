import { AnimatePresence, m, useMotionValueEvent, useReducedMotion, type MotionValue } from "motion/react";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { useState, type ReactNode } from "react";
import SeriesCover from "./SeriesCover.tsx";

import type { SeriesCard } from "@/api/Search/index.ts";

/** By here the title has left the screen. */
const SHOW_PX = 430;

/**
 * The title and what to do next, in a slim bar that comes in once the top of the page has scrolled away.
 *
 * Trap: it takes no room of its own, so nothing under it moves when it comes and goes.
 *
 * @example
 * ```tsx
 * <StickyBar series={series} scrollY={scrollY}><PrimaryAction page={page} compact /></StickyBar>
 * ```
 */
export default function StickyBar({ series, scrollY, children }: { series: SeriesCard; scrollY: MotionValue<number>; children: ReactNode }): ReactNode {
	// State
	const [shown, setShown] = useState<boolean>(false);

	// Hooks
	const reduce = Boolean(useReducedMotion());
	useMotionValueEvent(scrollY, "change", (at) => setShown(at > SHOW_PX));

	return (
		<div className="sticky top-2 z-30 h-0">
			<AnimatePresence>
				{shown && (
					<m.div
						data-series-bar
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: reduce ? 0 : -10, transition: { duration: 0.14 } }}
						initial={{ opacity: 0, y: reduce ? 0 : -14 }}
						transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
						className="flex h-14 items-center gap-3 rounded-[20px] border border-border/60 bg-background/92 pr-2.5 pl-2 shadow-[0_16px_36px_-24px_rgb(0_0_0/0.7)] backdrop-blur-md"
					>
						<SeriesCover series={series} className="h-10 w-7 rounded-lg shadow-none" />
						<p aria-hidden className="min-w-0 flex-1 truncate font-heading text-[18px] font-semibold">
							{series.title}
						</p>
						{children}
					</m.div>
				)}
			</AnimatePresence>
		</div>
	);
}
