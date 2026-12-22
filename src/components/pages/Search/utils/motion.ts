import { MOTION_EASE_EXIT, MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";

import type { Variants } from "motion/react";

/**
 * The one curve the hero folds on between its two states. Every height that changes with the fold uses it, so the title, the recent
 * searches, the chart's figure and the card itself arrive together instead of in a ripple of small jumps.
 */
export const FOLD = { duration: 0.5, ease: MOTION_EASE_SMOOTH } as const;

/** The two states of the page under the hero (open: ways in; searching: results) trade places with this. */
export const STATE_VARIANTS: Variants = {
	hidden: { opacity: 0, y: 14 },
	shown: { opacity: 1, y: 0, transition: { duration: 0.42, ease: MOTION_EASE_SMOOTH, delay: 0.12 } },
	gone: { opacity: 0, y: -8, transition: { duration: 0.18, ease: MOTION_EASE_EXIT } },
};
