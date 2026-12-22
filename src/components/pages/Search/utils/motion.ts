import { MOTION_EASE_EXIT, MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";

import type { Variants } from "motion/react";

/**
 * The one curve the hero folds on between its two states. Every height that changes with the fold uses it, so the title, the recent
 * searches, the chart's figure and the card itself arrive together instead of in a ripple of small jumps.
 */
export const FOLD = { duration: 0.5, ease: MOTION_EASE_SMOOTH } as const;

/** How far a page of rows slides when it turns, in pixels. */
const PAGE_SHIFT = 28;

/** Seconds between two rows of a page as it comes in. Twenty rows take about half a second. */
const ROW_STAGGER = 0.028;

/**
 * A page of rows: it slides in from the side it was turned to and leaves towards the other one, then lets its rows in one by one.
 * `custom` is the direction: 1 for the next page, -1 for the previous one, 0 for the first.
 */
export const PAGE_VARIANTS: Variants = {
	hidden: (direction: number) => ({ opacity: 0, x: direction * PAGE_SHIFT }),
	shown: {
		opacity: 1,
		x: 0,
		transition: { duration: 0.32, ease: MOTION_EASE_SMOOTH, staggerChildren: ROW_STAGGER, delayChildren: 0.03 },
	},
	gone: (direction: number) => ({ opacity: 0, x: direction * -PAGE_SHIFT, transition: { duration: 0.16, ease: MOTION_EASE_EXIT } }),
};

/**
 * One row of a page. It takes `hidden` / `shown` from its page, so the page staggers them; a row that streams in later animates on its own
 * at once, with no delay.
 */
export const ROW_VARIANTS: Variants = {
	hidden: { opacity: 0, y: 10 },
	shown: { opacity: 1, y: 0, transition: { duration: 0.34, ease: MOTION_EASE_SMOOTH } },
};

/** The two states of the page under the hero (open: ways in; searching: results) trade places with this. */
export const STATE_VARIANTS: Variants = {
	hidden: { opacity: 0, y: 14 },
	shown: { opacity: 1, y: 0, transition: { duration: 0.42, ease: MOTION_EASE_SMOOTH, delay: 0.12 } },
	gone: { opacity: 0, y: -8, transition: { duration: 0.18, ease: MOTION_EASE_EXIT } },
};
