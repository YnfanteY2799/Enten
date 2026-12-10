import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";

import type { Variants } from "motion/react";

/**
 * Page entrance: each block rises 12 px and fades in, 50 ms apart.
 * Opacity and y only. A filter blur would leave `filter: blur(0)` on the node and cut the status card's backdrop blur off from the hero behind it.
 */
export const PAGE_HOST: Variants = { hidden: {}, visible: { transition: { staggerChildren: 0.05, delayChildren: 0.03 } } };

export const PAGE_ITEM: Variants = {
	hidden: { opacity: 0, y: 12 },
	visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: MOTION_EASE_OUT } },
};
