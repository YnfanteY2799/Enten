import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";

import type { ReactNode } from "react";

/** The crack, from the left edge of the picture to its top, and the two that leave it. */
const CRACK = "M-1 47 8 39l6 2 9-13 8-1 5-12 9-5 2-11";
const SPLITS = ["M23 28l-4-9 3-9", "M14 41l6 8-2 9"] as const;

/**
 * *Kintsugi* 金継ぎ: a favorite has a seam of gold over the corner of its picture, as a bowl that was worth mending. It is drawn when you press the
 * heart, and light runs along it when you point at the card.
 *
 * Trap: decorative. The card tells screen readers that it is a favorite.
 *
 * @example
 * ```tsx
 * <GoldSeam on={item.favorite !== null} />
 * ```
 */
export default function GoldSeam({ on }: { on: boolean }): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const drawn = (delay: number, seconds: number): object => ({
		initial: { pathLength: reduce ? 1 : 0 },
		animate: { pathLength: 1 },
		transition: { duration: seconds, delay, ease: MOTION_EASE_OUT },
	});

	return (
		<AnimatePresence initial={false}>
			{on && (
				<m.svg key="seam" aria-hidden data-gold-seam viewBox="0 0 64 64" fill="none" className="lib-gold" exit={{ opacity: 0, transition: { duration: 0.2 } }}>
					<path d="M0 47 8 39l6 2 9-13 8-1 5-12 9-5 2-10H0Z" className="lib-gold-piece" />
					<m.path d={CRACK} className="lib-gold-bed" {...drawn(0, 0.5)} />
					<m.path d={CRACK} className="lib-gold-line" {...drawn(0, 0.5)} />
					{SPLITS.map((split) => (
						<m.path key={split} d={split} className="lib-gold-line lib-gold-thin" {...drawn(0.28, 0.32)} />
					))}
					<path d={CRACK} pathLength={100} className="lib-gold-light" />
				</m.svg>
			)}
		</AnimatePresence>
	);
}
