import Dither from "@/components/ui/animated/Icons/loaders/variants/dither.tsx";
import { PresenceContext } from "motion/react";

import type { ReactNode } from "react";

/**
 * The dithered loader, for an icon's place in a button. It is decorative: the words beside it say what is being waited for.
 *
 * Why the presence is cut off: inside an `AnimatePresence initial={false}` (a page's side column, the first page) Motion skips the first
 * animation of all that is in it. For one that repeats, that is all of it: the cells stood still, nearly out.
 * Trap: four cells and three gaps of 1 px. 15 or 19 px gives whole cells, so they stay sharp.
 *
 * @example
 * ```tsx
 * {asking && !reduced ? <DitherLoader /> : <ArrowClockwiseIcon aria-hidden className="size-4" />}
 * ```
 */
export default function DitherLoader({ size = 15 }: { size?: number }): ReactNode {
	return (
		<PresenceContext.Provider value={null}>
			<span aria-hidden>
				<Dither size={size} speed={1.2} reduce={false} />
			</span>
		</PresenceContext.Provider>
	);
}
