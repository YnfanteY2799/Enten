import { m, useReducedMotion, type Variants } from "motion/react";
import { EASE_OUT_STRONG, FLYOUT_ROW } from "../utils/motion.ts";

import type { ReactNode } from "react";

type FlyoutRowProps = {
	/** Position in the list; the stagger is capped at `FLYOUT_ROW.cap`. */
	index: number;
	/** `li` inside a list, `div` for a single line such as an empty state. */
	as?: "li" | "div";
	className?: string;
	children: ReactNode;
};

const ROW: Variants = {
	hidden: { opacity: 0, x: -6 },
	show: (i: number) => ({
		opacity: 1,
		x: 0,
		transition: { duration: FLYOUT_ROW.duration, ease: EASE_OUT_STRONG, delay: FLYOUT_ROW.lead + Math.min(i, FLYOUT_ROW.cap) * FLYOUT_ROW.step },
	}),
};

const ROW_REDUCED: Variants = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: FLYOUT_ROW.duration } } };

/**
 * One staggered row in a rail flyout. It reads `hidden` / `show` from the flyout
 * content wrapper, so rows replay their short stagger each time the card swaps
 * to another item while the card itself only morphs.
 *
 * Trap: transform and opacity only; reduced motion drops the slide.
 *
 * @example
 * ```tsx
 * <ul>{items.map((item, i) => <FlyoutRow key={item.id} index={i}>{item.title}</FlyoutRow>)}</ul>
 * ```
 */
export default function FlyoutRow({ index, as = "li", className, children }: FlyoutRowProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const variants = reduce ? ROW_REDUCED : ROW;

	return as === "div" ? (
		<m.div custom={index} variants={variants} className={className}>
			{children}
		</m.div>
	) : (
		<m.li custom={index} variants={variants} className={className}>
			{children}
		</m.li>
	);
}
